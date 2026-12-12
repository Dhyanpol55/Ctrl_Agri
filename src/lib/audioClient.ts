import { getFreshIdToken } from './firebase.ts';
import { API_BASE_URL, apiFetch, getCustomerSessionId } from './api.ts';

const SILENT_WAV_DATA_URL = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const claimedAudioElements = new WeakSet<HTMLAudioElement>();
let sharedAudioContext: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new Ctx();
  }
  return sharedAudioContext;
}

function unlockSharedAudioContextSync(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore AudioContext unlock errors in restricted environments
  }
}

export function primeAudioElement(): HTMLAudioElement | null {
  unlockSharedAudioContextSync();
  if (typeof Audio === 'undefined') return null;
  try {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = SILENT_WAV_DATA_URL;
    audio.muted = true;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      void p
        .then(() => {
          if (claimedAudioElements.has(audio)) return;
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        })
        .catch(() => {
          if (claimedAudioElements.has(audio)) return;
          audio.muted = false;
        });
    } else {
      audio.muted = false;
    }
    return audio;
  } catch {
    return null;
  }
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface AudioPlaybackControls {
  pause: () => void;
  resume: () => Promise<void>;
  stop: () => void;
  onEnded: (cb: () => void) => void;
  onError: (cb: () => void) => void;
}

async function playViaAudioContext(bytes: Uint8Array): Promise<AudioPlaybackControls> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) {
    throw new Error('AudioContext unavailable');
  }
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }
  const copy = bytes.slice().buffer;
  const decoded = await ctx.decodeAudioData(copy);

  let source: AudioBufferSourceNode | null = null;
  let startedAt = 0;
  let offsetSec = 0;
  let paused = false;
  let stopped = false;
  const endedListeners: Array<() => void> = [];

  const fireEnded = () => {
    for (const cb of endedListeners) cb();
  };

  const startFromOffset = (offset: number) => {
    if (stopped) return;
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    src.connect(ctx.destination);
    startedAt = ctx.currentTime - offset;
    src.onended = () => {
      if (source === src && !paused && !stopped) {
        source = null;
        fireEnded();
      }
    };
    source = src;
    src.start(0, Math.max(0, Math.min(offset, decoded.duration)));
  };

  startFromOffset(0);

  return {
    pause: () => {
      if (stopped || paused || !source) return;
      paused = true;
      offsetSec = Math.max(0, ctx.currentTime - startedAt);
      const current = source;
      source = null;
      try {
        current.onended = null;
        current.stop();
      } catch {
        // ignore
      }
    },
    resume: async () => {
      if (stopped || !paused) return;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      paused = false;
      startFromOffset(offsetSec);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      paused = false;
      const current = source;
      source = null;
      if (current) {
        try {
          current.onended = null;
          current.stop();
        } catch {
          // ignore
        }
      }
    },
    onEnded: (cb) => {
      endedListeners.push(cb);
    },
    onError: () => {
      // Errors throw synchronously during decode/resume above
    },
  };
}

export async function playBase64AudioWithControls(
  base64: string,
  mimeType = 'audio/wav',
  primedAudio?: HTMLAudioElement | null
): Promise<AudioPlaybackControls> {
  const bytes = base64ToUint8Array(base64);
  const normalizedMime = mimeType || 'audio/mpeg';

  const tryHtmlAudio = async (srcUrl: string, revokeOnCleanup: boolean): Promise<AudioPlaybackControls> => {
    const audio = primedAudio || new Audio();
    claimedAudioElements.add(audio);
    audio.muted = false;
    audio.src = srcUrl;
    audio.load();
    const cleanup = () => {
      if (revokeOnCleanup) {
        try {
          URL.revokeObjectURL(srcUrl);
        } catch {
          // ignore
        }
      }
    };
    audio.addEventListener('ended', cleanup, { once: true });
    audio.addEventListener('error', cleanup, { once: true });
    try {
      await audio.play();
    } catch (err) {
      cleanup();
      throw err;
    }
    return {
      pause: () => {
        try {
          audio.pause();
        } catch {
          // ignore
        }
      },
      resume: async () => {
        await audio.play();
      },
      stop: () => {
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // ignore
        }
        cleanup();
      },
      onEnded: (cb) => audio.addEventListener('ended', cb),
      onError: (cb) => audio.addEventListener('error', cb),
    };
  };

  const blob = new Blob([bytes], { type: normalizedMime });
  const blobUrl = URL.createObjectURL(blob);
  try {
    return await tryHtmlAudio(blobUrl, true);
  } catch (blobErr: any) {
    // Fallback 1: unlocked Web AudioContext (survives >1s async fetch in iframes & mobile browsers)
    try {
      return await playViaAudioContext(bytes);
    } catch {
      // Fallback 2: direct data URL on a fresh Audio element
      if (blobErr?.name !== 'NotAllowedError') {
        const dataUrl = `data:${normalizedMime};base64,${base64}`;
        return await tryHtmlAudio(dataUrl, false);
      }
      throw blobErr;
    }
  }
}

export async function playBase64WavAudio(
  base64: string,
  mimeType = 'audio/wav',
  primedAudio?: HTMLAudioElement | null
): Promise<HTMLAudioElement> {
  const bytes = base64ToUint8Array(base64);
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const audio = primedAudio || new Audio();
  claimedAudioElements.add(audio);
  audio.muted = false;
  audio.src = url;
  const cleanup = () => URL.revokeObjectURL(url);
  audio.addEventListener('ended', cleanup, { once: true });
  audio.addEventListener('error', cleanup, { once: true });
  await audio.play();
  return audio;
}

export async function startAudioNoteRecorder(): Promise<{
  stop: () => Promise<{ base64: string; mimeType: string }>;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new Error('Voice recording requires microphone access in a supported browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const candidateMimes = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  const selectedMime =
    candidateMimes.find((m) => {
      try {
        return typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    }) || '';

  let recorder: MediaRecorder;
  try {
    recorder = selectedMime ? new MediaRecorder(stream, { mimeType: selectedMime }) : new MediaRecorder(stream);
  } catch {
    recorder = new MediaRecorder(stream);
  }

  const effectiveMime = (recorder.mimeType || selectedMime || 'audio/webm').split(';')[0].trim().toLowerCase();
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  recorder.start(250);

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        if (recorder.state === 'inactive') {
          stream.getTracks().forEach((t) => t.stop());
          reject(new Error('Audio recorder was already stopped.'));
          return;
        }
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: effectiveMime });
          if (blob.size === 0) {
            reject(new Error('No audio captured. Please speak closer to the microphone and try again.'));
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.split(',')[1] || '';
            resolve({ base64, mimeType: effectiveMime });
          };
          reader.onerror = () => reject(new Error('Audio encoding failed.'));
          reader.readAsDataURL(blob);
        };
        try {
          recorder.stop();
        } catch (err) {
          stream.getTracks().forEach((t) => t.stop());
          reject(err instanceof Error ? err : new Error('Failed to stop audio recorder.'));
        }
      }),
  };
}

export interface LiveVoiceSessionHandle {
  sendText: (text: string) => void;
  sendVideoFrame: (base64Jpeg: string, mimeType?: string) => void;
  setMuted: (muted: boolean) => void;
  close: () => void;
}

function downsampleTo16k(float32: Float32Array, inputSampleRate: number): Int16Array {
  if (inputSampleRate === 16000) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / 16000;
  const newLength = Math.round(float32.length / ratio);
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const idx = Math.min(float32.length - 1, Math.round(i * ratio));
    const s = Math.max(-1, Math.min(1, float32[idx]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildLiveWsBaseUrl(): string {
  let wsBase = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  if (API_BASE_URL) {
    try {
      const parsed = new URL(API_BASE_URL);
      if (parsed.origin !== window.location.origin) {
        wsBase = `${parsed.protocol === 'https:' ? 'wss:' : 'ws:'}//${parsed.host}`;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return wsBase;
}

function schedulePcm24kChunk(
  outputAudioCtx: AudioContext,
  base64: string,
  nextStartRef: { time: number },
  activeSources: Set<AudioBufferSourceNode>
) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pcm16 = new Int16Array(bytes.buffer);
  if (pcm16.length === 0) return;
  const float32 = new Float32Array(pcm16.length);
  for (let i = 0; i < pcm16.length; i++) {
    float32[i] = pcm16[i] / 32768;
  }
  const audioBuffer = outputAudioCtx.createBuffer(1, float32.length, 24000);
  audioBuffer.copyToChannel(float32, 0);
  const srcNode = outputAudioCtx.createBufferSource();
  srcNode.buffer = audioBuffer;
  srcNode.connect(outputAudioCtx.destination);
  activeSources.add(srcNode);
  srcNode.onended = () => {
    activeSources.delete(srcNode);
  };
  const startAt = Math.max(outputAudioCtx.currentTime + 0.03, nextStartRef.time);
  srcNode.start(startAt);
  nextStartRef.time = startAt + audioBuffer.duration;
}

export async function connectLiveVoiceSession(params: {
  language: string;
  voiceName?: string;
  contextSummary?: string;
  onStatus: (status: string) => void;
  onText?: (text: string) => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onError: (message: string) => void;
}): Promise<LiveVoiceSessionHandle> {
  const idToken = await getFreshIdToken().catch(() => null);
  const clientId = getCustomerSessionId();

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const inputAudioCtx = new AudioContext({ sampleRate: 16000 });
  const outputAudioCtx = new AudioContext({ sampleRate: 24000 });
  await inputAudioCtx.resume().catch(() => {});
  await outputAudioCtx.resume().catch(() => {});
  const nextStartRef = { time: outputAudioCtx.currentTime };
  const activeSources = new Set<AudioBufferSourceNode>();
  let isMuted = false;
  let closedManually = false;

  const authParam = idToken ? `token=${encodeURIComponent(idToken)}` : `clientId=${encodeURIComponent(clientId)}`;
  const wsBase = buildLiveWsBaseUrl();
  const qs = new URLSearchParams({
    lang: params.language,
    ...(params.voiceName ? { voice: params.voiceName } : {}),
    ...(params.contextSummary ? { context: params.contextSummary.slice(0, 350) } : {}),
  });
  const wsUrl = `${wsBase}/ws/live?${authParam}&${qs.toString()}`;
  const ws = new WebSocket(wsUrl);

  const source = inputAudioCtx.createMediaStreamSource(stream);
  const processor = inputAudioCtx.createScriptProcessor(4096, 1, 1);

  const clearScheduledAudio = () => {
    for (const s of activeSources) {
      try {
        s.stop();
      } catch {
        // Ignore already-stopped source
      }
    }
    activeSources.clear();
    nextStartRef.time = outputAudioCtx.currentTime;
  };

  ws.onopen = () => {
    params.onStatus('Connecting to live voice guidance...');
  };

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'ready') {
        params.onStatus('Live microphone active — speak naturally');
      } else if (msg.type === 'audio' && msg.data) {
        if (outputAudioCtx.state === 'suspended') {
          void outputAudioCtx.resume().catch(() => {});
        }
        schedulePcm24kChunk(outputAudioCtx, msg.data, nextStartRef, activeSources);
      } else if (msg.type === 'inputTranscript' && msg.text) {
        params.onInputTranscript?.(msg.text);
      } else if (msg.type === 'outputTranscript' && msg.text) {
        params.onOutputTranscript?.(msg.text);
      } else if (msg.type === 'text' && msg.text) {
        params.onText?.(msg.text);
      } else if (msg.type === 'interrupted') {
        clearScheduledAudio();
      } else if (msg.type === 'turnComplete') {
        params.onTurnComplete?.();
      } else if (msg.type === 'error') {
        params.onError(msg.message || 'Live voice error');
      } else if (msg.type === 'closed') {
        params.onStatus('Session ended');
      }
    } catch {
      // Ignore parse error
    }
  };

  ws.onerror = () => {
    params.onError('WebSocket connection error during Live Voice session.');
  };

  ws.onclose = () => {
    if (!closedManually) {
      params.onStatus('Session ended');
    }
  };

  processor.onaudioprocess = (ev) => {
    if (isMuted || ws.readyState !== WebSocket.OPEN) return;
    const input = ev.inputBuffer.getChannelData(0);
    const pcm16 = downsampleTo16k(input, inputAudioCtx.sampleRate);
    ws.send(JSON.stringify({ type: 'audio', data: int16ToBase64(pcm16) }));
  };

  source.connect(processor);
  processor.connect(inputAudioCtx.destination);

  return {
    sendText: (text: string) => {
      if (ws.readyState === WebSocket.OPEN && text.trim()) {
        ws.send(JSON.stringify({ type: 'text', text: text.trim() }));
      }
    },
    sendVideoFrame: (base64Jpeg: string, mimeType = 'image/jpeg') => {
      if (ws.readyState === WebSocket.OPEN && base64Jpeg) {
        const clean = base64Jpeg.replace(/^data:[^;]+;base64,/, '');
        ws.send(JSON.stringify({ type: 'video', data: clean, mimeType }));
      }
    },
    setMuted: (muted: boolean) => {
      isMuted = muted;
      for (const track of stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    },
    close: () => {
      closedManually = true;
      try {
        clearScheduledAudio();
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        void inputAudioCtx.close().catch(() => {});
        void outputAudioCtx.close().catch(() => {});
        ws.close();
      } catch {
        // Ignore cleanup errors
      }
    },
  };
}

export interface LiveTranslationSessionHandle {
  sendText: (text: string) => Promise<void>;
  setMuted: (muted: boolean) => void;
  close: () => void;
}

const SPEECH_RECOGNITION_LOCALES: Record<string, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  ml: 'ml-IN',
  es: 'es-ES',
  fr: 'fr-FR',
};

export async function connectLiveTranslationSession(params: {
  sourceLanguage?: string;
  targetLanguage: string;
  echoTargetLanguage?: boolean;
  voiceName?: string;
  onStatus: (status: string) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onError: (message: string) => void;
}): Promise<LiveTranslationSessionHandle> {
  const idToken = await getFreshIdToken().catch(() => null);
  const clientId = getCustomerSessionId();
  const sourceLang = params.sourceLanguage || 'auto';

  let stream: MediaStream | null = null;
  try {
    if (navigator.mediaDevices?.getUserMedia) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
  } catch {
    // Allow text/speech-fallback bridge even if hardware mic is denied or unavailable
    stream = null;
  }

  let inputAudioCtx: AudioContext | null = null;
  let outputAudioCtx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  if (stream && typeof AudioContext !== 'undefined') {
    inputAudioCtx = new AudioContext({ sampleRate: 16000 });
    outputAudioCtx = new AudioContext({ sampleRate: 24000 });
    await inputAudioCtx.resume().catch(() => {});
    await outputAudioCtx.resume().catch(() => {});
  }

  const nextStartRef = { time: outputAudioCtx ? outputAudioCtx.currentTime : 0 };
  const activeSources = new Set<AudioBufferSourceNode>();
  let activeTtsAudio: AudioPlaybackControls | null = null;
  let speechRecognition: any = null;
  let bridgeMode = false;
  let httpFallbackMode = false;
  let isMuted = false;
  let closedManually = false;

  const authParam = idToken ? `token=${encodeURIComponent(idToken)}` : `clientId=${encodeURIComponent(clientId)}`;
  const wsBase = buildLiveWsBaseUrl();
  const qs = new URLSearchParams({
    targetLang: params.targetLanguage,
    sourceLang,
    echoTarget: params.echoTargetLanguage ? 'true' : 'false',
    ...(params.voiceName ? { voice: params.voiceName } : {}),
  });
  const wsUrl = `${wsBase}/ws/live-translate?${authParam}&${qs.toString()}`;
  const ws = new WebSocket(wsUrl);

  const clearScheduledAudio = () => {
    for (const s of activeSources) {
      try {
        s.stop();
      } catch {
        // Ignore already-stopped source
      }
    }
    activeSources.clear();
    if (outputAudioCtx) {
      nextStartRef.time = outputAudioCtx.currentTime;
    }
    try {
      activeTtsAudio?.stop();
    } catch {
      // Ignore
    }
    activeTtsAudio = null;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore
    }
  };

  const speakFallbackBrowser = (text: string, langCode: string) => {
    if (!text.trim() || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = SPEECH_RECOGNITION_LOCALES[langCode] || langCode || 'en-US';
      utter.rate = 0.96;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore browser TTS restriction
    }
  };

  const translateViaHttpBridge = async (text: string) => {
    const clean = text.trim();
    if (!clean || closedManually) return;
    params.onInputTranscript(clean);
    try {
      const data = await apiFetch('/api/v1/translate-speech', {
        method: 'POST',
        body: JSON.stringify({
          text: clean,
          sourceLang,
          targetLang: params.targetLanguage,
        }),
      });
      if (closedManually) return;
      const outText = String(data.outputTranscript || clean);
      params.onOutputTranscript(outText);
      if (data.base64Audio) {
        try {
          activeTtsAudio?.stop();
          activeTtsAudio = await playBase64AudioWithControls(data.base64Audio, data.mimeType || 'audio/mpeg');
          return;
        } catch {
          // Fallback to browser TTS below
        }
      }
      speakFallbackBrowser(outText, params.targetLanguage);
    } catch {
      params.onOutputTranscript(clean);
      speakFallbackBrowser(clean, params.targetLanguage);
    }
  };

  const sendUtteranceForTranslation = async (text: string) => {
    const clean = text.trim();
    if (!clean || closedManually) return;
    if (!httpFallbackMode && ws.readyState === WebSocket.OPEN && bridgeMode) {
      ws.send(JSON.stringify({ type: 'translate_text', text: clean, sourceLang }));
      return;
    }
    await translateViaHttpBridge(clean);
  };

  const startContinuousSpeechRecognizer = () => {
    if (closedManually || speechRecognition) return;
    const SpeechRec =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    if (!SpeechRec || !stream) {
      params.onStatus(
        `Live Translation ready -> ${params.targetLanguage.toUpperCase()} (type or dictate phrase below)`
      );
      return;
    }

    const startRec = () => {
      if (closedManually) return;
      const rec = new SpeechRec();
      speechRecognition = rec;
      rec.lang =
        sourceLang !== 'auto'
          ? SPEECH_RECOGNITION_LOCALES[sourceLang] || 'en-IN'
          : SPEECH_RECOGNITION_LOCALES[params.targetLanguage === 'en' ? 'kn' : 'en'] || 'en-IN';
      rec.continuous = true;
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onresult = (ev: any) => {
        if (isMuted || closedManually) return;
        for (let i = ev.resultIndex || 0; i < (ev.results?.length || 0); i++) {
          const res = ev.results[i];
          if (res?.isFinal && res[0]?.transcript) {
            void sendUtteranceForTranslation(String(res[0].transcript));
          }
        }
      };
      rec.onerror = (ev: any) => {
        const errCode = String(ev?.error || '');
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          params.onStatus(
            `Live Translation ready -> ${params.targetLanguage.toUpperCase()} (type phrase below to hear voice)`
          );
          speechRecognition = null;
        }
      };
      rec.onend = () => {
        speechRecognition = null;
        if (!closedManually && !isMuted) {
          setTimeout(() => startRec(), 250);
        }
      };
      try {
        rec.start();
      } catch {
        speechRecognition = null;
      }
    };

    startRec();
  };

  ws.onopen = () => {
    params.onStatus('Connecting live speech translator...');
  };

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'ready') {
        if (msg.mode === 'speech_bridge') {
          bridgeMode = true;
          params.onStatus(
            `Live speech translator active -> ${params.targetLanguage.toUpperCase()} (speak or type phrase)`
          );
          startContinuousSpeechRecognizer();
        } else {
          params.onStatus(`Live translation active -> ${params.targetLanguage.toUpperCase()}`);
        }
      } else if (msg.type === 'audio' && msg.data && outputAudioCtx) {
        if (outputAudioCtx.state === 'suspended') {
          void outputAudioCtx.resume().catch(() => {});
        }
        schedulePcm24kChunk(outputAudioCtx, msg.data, nextStartRef, activeSources);
      } else if (msg.type === 'ttsAudio' && msg.data) {
        void (async () => {
          try {
            activeTtsAudio?.stop();
            activeTtsAudio = await playBase64AudioWithControls(msg.data, msg.mimeType || 'audio/mpeg');
          } catch {
            // Browser speech fallback handled if needed
          }
        })();
      } else if (msg.type === 'speakFallback' && msg.text) {
        speakFallbackBrowser(String(msg.text), String(msg.language || params.targetLanguage));
      } else if (msg.type === 'inputTranscript' && msg.text) {
        params.onInputTranscript(msg.text);
      } else if (msg.type === 'outputTranscript' && msg.text) {
        params.onOutputTranscript(msg.text);
      } else if (msg.type === 'interrupted') {
        clearScheduledAudio();
      } else if (msg.type === 'error') {
        // Automatic recovery into HTTP/speech bridge instead of blocking with an error banner
        bridgeMode = true;
        httpFallbackMode = true;
        params.onStatus(
          `Live speech translator ready -> ${params.targetLanguage.toUpperCase()}`
        );
        startContinuousSpeechRecognizer();
      } else if (msg.type === 'closed') {
        if (!closedManually && !bridgeMode) {
          params.onStatus('Translation session ended');
        }
      }
    } catch {
      // Ignore parse error
    }
  };

  ws.onerror = () => {
    if (!closedManually) {
      bridgeMode = true;
      httpFallbackMode = true;
      params.onStatus(`Live speech translator active -> ${params.targetLanguage.toUpperCase()}`);
      startContinuousSpeechRecognizer();
    }
  };

  ws.onclose = () => {
    if (!closedManually && !bridgeMode) {
      bridgeMode = true;
      httpFallbackMode = true;
      params.onStatus(`Live speech translator active -> ${params.targetLanguage.toUpperCase()}`);
      startContinuousSpeechRecognizer();
    }
  };

  if (stream && inputAudioCtx) {
    source = inputAudioCtx.createMediaStreamSource(stream);
    processor = inputAudioCtx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (ev) => {
      if (isMuted || bridgeMode || httpFallbackMode || ws.readyState !== WebSocket.OPEN) return;
      const input = ev.inputBuffer.getChannelData(0);
      const pcm16 = downsampleTo16k(input, inputAudioCtx!.sampleRate);
      ws.send(JSON.stringify({ type: 'audio', data: int16ToBase64(pcm16) }));
    };
    source.connect(processor);
    processor.connect(inputAudioCtx.destination);
  }

  return {
    sendText: async (text: string) => {
      await sendUtteranceForTranslation(text);
    },
    setMuted: (muted: boolean) => {
      isMuted = muted;
      if (stream) {
        for (const track of stream.getAudioTracks()) {
          track.enabled = !muted;
        }
      }
      if (muted && speechRecognition) {
        try {
          speechRecognition.stop();
        } catch {
          // Ignore
        }
      } else if (!muted && (bridgeMode || httpFallbackMode)) {
        startContinuousSpeechRecognizer();
      }
    },
    close: () => {
      closedManually = true;
      try {
        clearScheduledAudio();
        if (speechRecognition) {
          try {
            speechRecognition.stop();
          } catch {
            // Ignore
          }
          speechRecognition = null;
        }
        processor?.disconnect();
        source?.disconnect();
        stream?.getTracks().forEach((t) => t.stop());
        void inputAudioCtx?.close().catch(() => {});
        void outputAudioCtx?.close().catch(() => {});
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {
        // Ignore cleanup errors
      }
    },
  };
}
