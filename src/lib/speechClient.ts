import { apiFetch } from './api.ts';
import { playBase64WavAudio, primeAudioElement } from './audioClient.ts';
import { Language, SPEECH_LOCALE_MAP } from '../shared/translations.ts';

const LANGUAGE_VOICE_KEYWORDS: Record<Language, string[]> = {
  en: ['english', 'en-in', 'en-us', 'en-gb'],
  kn: ['kannada', 'kn-in', 'ಕನ್ನಡ'],
  hi: ['hindi', 'hi-in', 'हिन्दी'],
  mr: ['marathi', 'mr-in', 'मराठी'],
  ta: ['tamil', 'ta-in', 'தமிழ்'],
  te: ['telugu', 'te-in', 'తెలుగు'],
  ml: ['malayalam', 'ml-in', 'മലയാളം'],
  es: ['spanish', 'español', 'es-es', 'es-mx', 'es-419'],
  fr: ['french', 'français', 'fr-fr', 'fr-ca'],
};

export async function getVoicesAsync(timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
    return [];
  }
  const existing = window.speechSynthesis.getVoices?.() || [];
  if (existing.length > 0) return existing;

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        window.speechSynthesis.removeEventListener?.('voiceschanged', onVoicesChanged);
      } catch {
        // Ignore cleanup errors
      }
      resolve(window.speechSynthesis.getVoices?.() || []);
    };
    const onVoicesChanged = () => finish();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', onVoicesChanged);
    } catch {
      // Ignore if addEventListener unsupported
    }
    setTimeout(finish, timeoutMs);
  });
}

export function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: Language
): SpeechSynthesisVoice | undefined {
  const locale = (SPEECH_LOCALE_MAP[targetLang] || 'en-IN').toLowerCase();
  const shortCode = targetLang.toLowerCase();
  const keywords = LANGUAGE_VOICE_KEYWORDS[targetLang] || [shortCode];

  return (
    voices.find((v) => v.lang.toLowerCase() === locale) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(`${shortCode}-`) || v.lang.toLowerCase() === shortCode) ||
    voices.find((v) => {
      const name = v.name.toLowerCase();
      return keywords.some((kw) => name.includes(kw));
    })
  );
}

export interface SpeechController {
  pause: () => void;
  resume: () => Promise<void>;
  stop: () => void;
}

export async function speakTextInLanguage(params: {
  text: string;
  language: Language;
  fallbackText?: string;
  autoTriggered?: boolean;
  isCancelled?: () => boolean;
  onPlaying?: (ctrl: SpeechController) => void;
  onEnded?: () => void;
}): Promise<void> {
  const { text, language, fallbackText, autoTriggered, isCancelled, onPlaying, onEnded } = params;
  const cleanText = text.trim();
  if (!cleanText) return;

  const primedAudio = autoTriggered ? null : primeAudioElement();
  let spokenText = fallbackText || cleanText;

  try {
    const res = await apiFetch('/api/v1/audio/tts', {
      method: 'POST',
      body: JSON.stringify({
        text: cleanText.slice(0, 1000),
        language,
      }),
    });
    if (isCancelled?.()) return;

    if (res?.base64Audio) {
      try {
        const audio = await playBase64WavAudio(res.base64Audio, res.mimeType, primedAudio);
        if (isCancelled?.()) {
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch {
            // ignore
          }
          return;
        }
        const ctrl: SpeechController = {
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
          },
        };
        audio.addEventListener('ended', () => onEnded?.());
        audio.addEventListener('error', () => onEnded?.());
        onPlaying?.(ctrl);
        return;
      } catch (playErr: any) {
        if (autoTriggered && playErr?.name === 'NotAllowedError') {
          onEnded?.();
          return;
        }
        // Fall through to browser SpeechSynthesis
      }
    } else if (typeof res?.text === 'string' && res.text.trim()) {
      spokenText = res.text.trim();
    }
  } catch {
    if (isCancelled?.()) return;
    // Use fallbackText/cleanText with browser SpeechSynthesis
  }

  if (isCancelled?.()) return;
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
    throw new Error('Speech synthesis is unavailable in this browser.');
  }

  const voices = await getVoicesAsync();
  if (isCancelled?.()) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(spokenText);
  const locale = SPEECH_LOCALE_MAP[language] || 'en-IN';
  utterance.lang = locale;
  utterance.rate = 0.95;

  const matchedVoice = pickBestVoice(voices, language);
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }

  utterance.onend = () => onEnded?.();
  utterance.onerror = () => onEnded?.();

  const ctrl: SpeechController = {
    pause: () => {
      try {
        window.speechSynthesis.pause();
      } catch {
        // ignore
      }
    },
    resume: async () => {
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    },
    stop: () => {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    },
  };

  onPlaying?.(ctrl);
  window.speechSynthesis.speak(utterance);
}

export function startBrowserSpeechRecognition(params: {
  language: Language;
  onResult: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): { stop: () => void } | null {
  const SpeechRec =
    typeof window !== 'undefined'
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;

  if (!SpeechRec) return null;

  const rec = new SpeechRec();
  rec.lang = SPEECH_LOCALE_MAP[params.language] || 'en-IN';
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  rec.onresult = (ev: any) => {
    const spoken = ev?.results?.[0]?.[0]?.transcript || '';
    if (spoken) {
      params.onResult(spoken.trim());
    }
  };
  rec.onerror = (ev: any) => {
    params.onError(ev?.error || 'Speech recognition error');
  };
  rec.onend = () => {
    params.onEnd();
  };

  rec.start();
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    },
  };
}
