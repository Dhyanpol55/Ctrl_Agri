import { useEffect, useState } from 'react';
import { apiFetch } from './api.ts';
import type { Language } from '../shared/translations.ts';

const STORAGE_KEY = 'bloomguard_tr_cache_v1';
const MAX_CACHE_ENTRIES = 800;

const memCache = new Map<string, string>();
let storageLoaded = false;

function ensureCacheLoaded() {
  if (storageLoaded || typeof window === 'undefined') return;
  storageLoaded = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim()) {
          memCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore corrupted storage
  }
}

function persistCache() {
  if (typeof window === 'undefined') return;
  try {
    while (memCache.size > MAX_CACHE_ENTRIES) {
      const oldest = memCache.keys().next().value;
      if (!oldest) break;
      memCache.delete(oldest);
    }
    const obj: Record<string, string> = {};
    for (const [k, v] of memCache.entries()) {
      obj[k] = v;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota errors
  }
}

function needsTranslation(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length < 2) return false;
  // Skip pure numbers / punctuation / metric values
  if (/^[\d\s.,:%°/+()-]+$/.test(clean)) return false;
  return true;
}

interface PendingJob {
  text: string;
  targetLang: Language;
  resolve: (translated: string) => void;
}

let pendingJobs: PendingJob[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const inflightRequests = new Map<string, Promise<string>>();

async function flushTranslationQueue() {
  flushTimer = null;
  const jobs = pendingJobs;
  pendingJobs = [];
  if (jobs.length === 0) return;

  // Group by targetLang
  const byLang = new Map<Language, PendingJob[]>();
  for (const job of jobs) {
    const list = byLang.get(job.targetLang) || [];
    list.push(job);
    byLang.set(job.targetLang, list);
  }

  for (const [targetLang, langJobs] of byLang.entries()) {
    const uniqueTexts = Array.from(new Set(langJobs.map((j) => j.text)));
    const chunkSize = 35;

    for (let i = 0; i < uniqueTexts.length; i += chunkSize) {
      const chunk = uniqueTexts.slice(i, i + chunkSize);
      try {
        const res = await apiFetch<{ translations: string[] }>('/api/v1/translate', {
          method: 'POST',
          body: JSON.stringify({
            texts: chunk,
            targetLang,
          }),
        });
        const outputs = Array.isArray(res?.translations) ? res.translations : [];
        chunk.forEach((orig, idx) => {
          const translated = typeof outputs[idx] === 'string' && outputs[idx].trim() ? outputs[idx].trim() : orig;
          const cacheKey = `${targetLang}::${orig}`;
          if (translated !== orig) {
            memCache.set(cacheKey, translated);
          }
          for (const j of langJobs) {
            if (j.text === orig) {
              j.resolve(translated);
            }
          }
        });
        persistCache();
      } catch {
        // Non-blocking: fall back to original English text on error
        for (const orig of chunk) {
          for (const j of langJobs) {
            if (j.text === orig) {
              j.resolve(orig);
            }
          }
        }
      }
    }
  }
}

export function translateSingleText(text: string, targetLang: Language): Promise<string> {
  const clean = String(text || '');
  if (targetLang === 'en' || !needsTranslation(clean)) {
    return Promise.resolve(clean);
  }
  ensureCacheLoaded();
  const cacheKey = `${targetLang}::${clean}`;
  const cached = memCache.get(cacheKey);
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = inflightRequests.get(cacheKey);
  if (existing) {
    return existing;
  }

  const p = new Promise<string>((resolve) => {
    pendingJobs.push({ text: clean, targetLang, resolve });
    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        void flushTranslationQueue();
      }, 18);
    }
  }).finally(() => {
    inflightRequests.delete(cacheKey);
  });

  inflightRequests.set(cacheKey, p);
  return p;
}

export async function translateDynamicTexts(texts: string[], targetLang: Language): Promise<string[]> {
  if (targetLang === 'en' || texts.length === 0) {
    return texts;
  }
  return Promise.all(texts.map((txt) => translateSingleText(txt, targetLang)));
}

export function useTranslatedTexts(texts: Array<string | undefined | null>, lang: Language): string[] {
  const normalized = texts.map((x) => (typeof x === 'string' ? x : ''));
  const sig = `${lang}\u0000${normalized.join('\u0001')}`;

  const [translated, setTranslated] = useState<string[]>(() => {
    if (lang === 'en') return normalized;
    ensureCacheLoaded();
    return normalized.map((txt) => memCache.get(`${lang}::${txt}`) || txt);
  });

  useEffect(() => {
    const base = texts.map((x) => (typeof x === 'string' ? x : ''));
    if (lang === 'en') {
      setTranslated((prev) =>
        prev.length === base.length && prev.every((v, i) => v === base[i]) ? prev : base
      );
      return;
    }

    ensureCacheLoaded();
    const initial = base.map((txt) => (needsTranslation(txt) ? memCache.get(`${lang}::${txt}`) || txt : txt));
    setTranslated((prev) =>
      prev.length === initial.length && prev.every((v, i) => v === initial[i]) ? prev : initial
    );

    const hasUncached = base.some((txt) => needsTranslation(txt) && !memCache.has(`${lang}::${txt}`));
    if (!hasUncached) return;

    let cancelled = false;
    void translateDynamicTexts(base, lang).then((resolved) => {
      if (cancelled) return;
      setTranslated((prev) =>
        prev.length === resolved.length && prev.every((v, i) => v === resolved[i]) ? prev : resolved
      );
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  return translated;
}

export function useTranslatedText(text: string | undefined | null, lang: Language): string {
  const [out] = useTranslatedTexts([text], lang);
  return out || '';
}
