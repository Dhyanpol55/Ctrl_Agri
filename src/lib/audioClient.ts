import { getFreshIdToken } from './firebase.ts';
import { API_BASE_URL, getCustomerSessionId } from './api.ts';

const SILENT_WAV_DATA_URL = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export function primeAudioElement(): HTMLAudioElement | null {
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
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        })
        .catch(() => {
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

export async function playBase64WavAudio(
  base64: string,
  mimeType = 'audio/wav',
  primedAudio?: HTMLAudioElement | null
): Promise<HTMLAudioElement> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const audio = primedAudio || new Audio();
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

function playPcm24kChunk(ctx: AudioContext, base64: string, nextStartRef: { time: number }) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pcm16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(pcm16.length);
  for (let i = 0; i < pcm16.length; i++) {
    float32[i] = pcm16[i] / 32768;
  }
  const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
  audioBuffer.copyToChannel(float32, 0);
  const src = ctx.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(ctx.destination);
  const startAt = Math.max(ctx.currentTime + 0.03, nextStartRef.time);
  src.start(startAt);
  nextStartRef.time = startAt + audioBuffer.duration;
}

export async function connectLiveVoiceSession(params: {
  language: string;
  onStatus: (status: string) => void;
  onText: (text: string) => void;
  onError: (message: string) => void;
}): Promise<LiveVoiceSessionHandle> {
  const idToken = await getFreshIdToken().catch(() => null);
  const clientId = getCustomerSessionId();

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const audioCtx = new AudioContext();
  const nextStartRef = { time: audioCtx.currentTime };

  const authParam = idToken ? `token=${encodeURIComponent(idToken)}` : `clientId=${encodeURIComponent(clientId)}`;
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
  const wsUrl = `${wsBase}/ws/live?${authParam}&lang=${params.language}`;
  const ws = new WebSocket(wsUrl);

  const source = audioCtx.createMediaStreamSource(stream);
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);

  ws.onopen = () => {
    params.onStatus('Connecting to Gemini Live...');
  };

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'ready') {
        params.onStatus('Live microphone active — speak naturally');
      } else if (msg.type === 'audio' && msg.data) {
        playPcm24kChunk(audioCtx, msg.data, nextStartRef);
      } else if (msg.type === 'text' && msg.text) {
        params.onText(msg.text);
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

  processor.onaudioprocess = (ev) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    const input = ev.inputBuffer.getChannelData(0);
    const pcm16 = downsampleTo16k(input, audioCtx.sampleRate);
    ws.send(JSON.stringify({ type: 'audio', data: int16ToBase64(pcm16) }));
  };

  source.connect(processor);
  processor.connect(audioCtx.destination);

  return {
    sendText: (text: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'text', text }));
      }
    },
    close: () => {
      try {
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        audioCtx.close();
        ws.close();
      } catch {
        // Ignore cleanup errors
      }
    },
  };
}
