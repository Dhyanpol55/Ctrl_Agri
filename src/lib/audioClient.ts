import { getFreshIdToken } from './firebase.ts';
import { API_BASE_URL, getCustomerSessionId } from './api.ts';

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
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.start();

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: mimeType });
          const reader = new FileReader();
          reader.onloadend = () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.split(',')[1] || '';
            resolve({ base64, mimeType });
          };
          reader.onerror = () => reject(new Error('Audio encoding failed.'));
          reader.readAsDataURL(blob);
        };
        recorder.stop();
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
    params.onStatus('Connecting to Gemini Live (gemini-4-live)...');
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
  setMuted: (muted: boolean) => void;
  close: () => void;
}

export async function connectLiveTranslationSession(params: {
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
    targetLang: params.targetLanguage,
    echoTarget: params.echoTargetLanguage ? 'true' : 'false',
    ...(params.voiceName ? { voice: params.voiceName } : {}),
  });
  const wsUrl = `${wsBase}/ws/live-translate?${authParam}&${qs.toString()}`;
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
    params.onStatus('Connecting to Gemini Live Translator...');
  };

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'ready') {
        params.onStatus(`Live translation active -> ${params.targetLanguage.toUpperCase()}`);
      } else if (msg.type === 'audio' && msg.data) {
        if (outputAudioCtx.state === 'suspended') {
          void outputAudioCtx.resume().catch(() => {});
        }
        schedulePcm24kChunk(outputAudioCtx, msg.data, nextStartRef, activeSources);
      } else if (msg.type === 'inputTranscript' && msg.text) {
        params.onInputTranscript(msg.text);
      } else if (msg.type === 'outputTranscript' && msg.text) {
        params.onOutputTranscript(msg.text);
      } else if (msg.type === 'interrupted') {
        clearScheduledAudio();
      } else if (msg.type === 'error') {
        params.onError(msg.message || 'Live translation error');
      } else if (msg.type === 'closed') {
        params.onStatus('Translation session ended');
      }
    } catch {
      // Ignore parse error
    }
  };

  ws.onerror = () => {
    params.onError('WebSocket connection error during Live Translation session.');
  };

  ws.onclose = () => {
    if (!closedManually) {
      params.onStatus('Translation session ended');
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
