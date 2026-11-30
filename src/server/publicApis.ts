// Free public API integrations requiring zero paid or private API keys:
// - OpenStreetMap Nominatim (reverse geocoding & agricultural center search)
// - BigDataCloud free reverse-geocode backup
// - Wikipedia public search API (horticulture & plant pathology knowledge backup)

export interface ReverseGeocodeResult {
  displayName: string;
  locality: string;
  district: string;
  state: string;
  country: string;
  source: string;
}

export interface ExtensionPlace {
  title: string;
  uri: string;
  address?: string;
  distanceKm?: number;
  snippets?: string[];
}

const geocodeCache = new Map<string, { expiresAt: number; data: ReverseGeocodeResult }>();
const wikiCache = new Map<string, { expiresAt: number; data: { summary: string; sources: Array<{ title: string; uri: string }> } }>();

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

export async function reverseGeocodeFree(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = geocodeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const osmUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=12&accept-language=en`;
    const resp = await fetch(osmUrl, {
      headers: {
        'User-Agent': 'BloomGuardAI/1.0 (agricultural-field-app)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(2200),
    });
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const addr = json.address || {};
      const locality = addr.village || addr.town || addr.city || addr.suburb || addr.county || '';
      const district = addr.state_district || addr.county || '';
      const state = addr.state || '';
      const country = addr.country || '';
      const parts = [locality, district !== locality ? district : '', state].filter(Boolean);
      const result: ReverseGeocodeResult = {
        displayName: parts.join(', ') || json.display_name || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
        locality,
        district,
        state,
        country,
        source: 'OpenStreetMap Nominatim (Public)',
      };
      geocodeCache.set(key, { expiresAt: Date.now() + 24 * 3600_000, data: result });
      return result;
    }
  } catch {
    // Fall through to BigDataCloud free public client API
  }

  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`;
    const resp = await fetch(bdcUrl, { signal: AbortSignal.timeout(2000) });
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const locality = json.locality || json.city || '';
      const state = json.principalSubdivision || '';
      const country = json.countryName || '';
      const parts = [locality, state].filter(Boolean);
      const result: ReverseGeocodeResult = {
        displayName: parts.join(', ') || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
        locality,
        district: json.localityInfo?.administrative?.[2]?.name || '',
        state,
        country,
        source: 'BigDataCloud Free Geocode API',
      };
      geocodeCache.set(key, { expiresAt: Date.now() + 24 * 3600_000, data: result });
      return result;
    }
  } catch {
    // Ignore public reverse-geocode outage
  }

  return null;
}

const KNOWN_INDIAN_KVK_CENTERS = [
  {
    name: 'ICAR-KVK Belagavi (Tukkanatti / Gokak)',
    lat: 16.1691,
    lng: 74.8239,
    address: 'Tukkanatti, Gokak Taluk, Belagavi District, Karnataka',
    phone: 'ICAR Extension Directory',
  },
  {
    name: 'University of Agricultural Sciences (UAS) Dharwad — Main Campus',
    lat: 15.4912,
    lng: 74.9852,
    address: 'Krishi Nagar, Dharwad, Karnataka 580005',
    phone: 'State Agricultural University',
  },
  {
    name: 'ICAR-IIHR (Indian Institute of Horticultural Research), Bengaluru',
    lat: 13.1369,
    lng: 77.4981,
    address: 'Hesaraghatta Lake Post, Bengaluru, Karnataka 560089',
    phone: 'National Horticulture Helpline',
  },
  {
    name: 'University of Horticultural Sciences (UHS), Bagalkot',
    lat: 16.1695,
    lng: 75.6562,
    address: 'Udyanagiri, Navanagar, Bagalkot, Karnataka 587104',
    phone: 'State Horticulture University',
  },
  {
    name: 'ICAR-KVK Kolhapur (Kaneri Math)',
    lat: 16.6122,
    lng: 74.2654,
    address: 'Kaneri, Karveer Taluk, Kolhapur, Maharashtra',
    phone: 'ICAR Extension Center',
  },
  {
    name: 'ICAR-National Research Centre for Grapes & Horticulture, Pune',
    lat: 18.5018,
    lng: 73.9885,
    address: 'Manjri Farm Post, Pune, Maharashtra 412307',
    phone: 'ICAR Research Center',
  },
  {
    name: 'Tamil Nadu Agricultural University (TNAU), Coimbatore',
    lat: 11.0122,
    lng: 76.9355,
    address: 'Marudhamalai Main Rd, Coimbatore, Tamil Nadu 641003',
    phone: 'State Agricultural University',
  },
  {
    name: 'ICAR-IARI (Pusa Institute), New Delhi',
    lat: 28.6377,
    lng: 77.1571,
    address: 'Pusa Campus, New Delhi 110012',
    phone: 'National Agricultural Extension',
  },
];

export async function searchPublicExtensionCenters(lat: number, lng: number, query: string): Promise<{
  modelUsed: string;
  markdown: string;
  places: ExtensionPlace[];
}> {
  const geo = await reverseGeocodeFree(lat, lng).catch(() => null);
  const regionHint = geo?.district || geo?.state || geo?.locality || '';
  const searchTerms = [
    regionHint ? `Krishi Vigyan Kendra ${regionHint}` : 'Krishi Vigyan Kendra',
    regionHint ? `Agriculture office ${regionHint}` : 'Horticulture department',
  ];

  const osmPlaces: ExtensionPlace[] = [];
  for (const term of searchTerms) {
    if (osmPlaces.length >= 4) break;
    try {
      const box = `${(lng - 1.2).toFixed(3)},${(lat + 1.2).toFixed(3)},${(lng + 1.2).toFixed(3)},${(lat - 1.2).toFixed(3)}`;
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(term)}&viewbox=${box}&limit=4`;
      const resp = await fetch(url, {
        headers: {
          'User-Agent': 'BloomGuardAI/1.0 (agricultural-field-app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(2500),
      });
      if (resp.ok) {
        const items = (await resp.json()) as any[];
        for (const item of items) {
          const pLat = Number(item.lat);
          const pLng = Number(item.lon);
          const dist = Number.isFinite(pLat) && Number.isFinite(pLng) ? haversineKm(lat, lng, pLat, pLng) : undefined;
          const title = String(item.name || item.display_name?.split(',')[0] || 'Agricultural Office');
          if (!osmPlaces.some((p) => p.title === title)) {
            osmPlaces.push({
              title: dist !== undefined ? `${title} (~${dist} km)` : title,
              uri: `https://www.openstreetmap.org/?mlat=${pLat}&mlon=${pLng}#map=14/${pLat}/${pLng}`,
              address: item.display_name,
              distanceKm: dist,
              snippets: [item.type ? `Category: ${item.type}` : 'OpenStreetMap Public Directory'],
            });
          }
        }
      }
    } catch {
      // Ignore Nominatim timeout and rely on KVK directory
    }
  }

  const nearestKvks: ExtensionPlace[] = KNOWN_INDIAN_KVK_CENTERS.map((k) => {
    const dist = haversineKm(lat, lng, k.lat, k.lng);
    return {
      title: `${k.name} (~${dist} km)`,
      uri: `https://www.openstreetmap.org/?mlat=${k.lat}&mlon=${k.lng}#map=14/${k.lat}/${k.lng}`,
      address: k.address,
      distanceKm: dist,
      snippets: [k.phone],
    };
  })
    .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999))
    .slice(0, 4);

  const combined = [...osmPlaces, ...nearestKvks].slice(0, 6);
  const locationLine = geo?.displayName ? ` near ${geo.displayName}` : ` near (${lat.toFixed(3)}, ${lng.toFixed(3)})`;
  const lines = combined.map((p, idx) => `${idx + 1}. ${p.title}${p.address ? ` — ${p.address}` : ''}`);
  const markdown = [
    `Public Agricultural & KVK Extension Directory${locationLine} (query: "${query || 'KVK & Horticulture Centers'}"):`,
    ...lines,
    '',
    'National Toll-Free Farmer Helpline (India): Kisan Call Centre 1800-180-1551 (6 AM – 10 PM).',
  ].join('\n');

  return {
    modelUsed: 'openstreetmap-nominatim-and-icar-kvk-directory',
    markdown,
    places: combined,
  };
}

export async function searchWikipediaAgriKnowledge(query: string): Promise<{
  summary: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const normalized = query.trim().toLowerCase();
  const cached = wikiCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
      `&srlimit=3&utf8=1&format=json`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'BloomGuardAI/1.0 (agricultural-field-app)' },
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) {
      return { summary: '', sources: [] };
    }
    const json = (await resp.json()) as any;
    const hits: any[] = json?.query?.search || [];
    if (hits.length === 0) {
      return { summary: '', sources: [] };
    }
    const sources = hits.map((h) => ({
      title: `Wikipedia: ${h.title}`,
      uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(h.title || '').replace(/\s+/g, '_'))}`,
    }));
    const cleanSnippets = hits
      .map((h) => {
        const clean = String(h.snippet || '').replace(/<[^>]+>/g, '').trim();
        return `• ${h.title}: ${clean}...`;
      })
      .join('\n');

    const result = { summary: cleanSnippets, sources };
    wikiCache.set(normalized, { expiresAt: Date.now() + 60 * 60_000, data: result });
    return result;
  } catch {
    return { summary: '', sources: [] };
  }
}

const translationCache = new Map<string, string>();

async function translateSingleChunkMyMemory(chunk: string, targetLang: string): Promise<string | null> {
  const clean = chunk.trim();
  if (!clean || !targetLang || targetLang === 'en') return null;
  const cacheKey = `${targetLang}:${clean}`;
  const cached = translationCache.get(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean.slice(0, 480))}&langpair=${encodeURIComponent(`en|${targetLang}`)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'BloomGuardAI/1.0' },
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as any;
    const translated = String(json?.responseData?.translatedText || '').trim();
    if (!translated || translated.toLowerCase().includes('mymemory warning')) return null;
    if (translationCache.size >= 1500) {
      const oldest = translationCache.keys().next().value;
      if (oldest) translationCache.delete(oldest);
    }
    translationCache.set(cacheKey, translated);
    return translated;
  } catch {
    return null;
  }
}

function splitIntoChunks(text: string, maxLen = 420): string[] {
  if (text.length <= maxLen) return [text];
  const sentences = text.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (!s) continue;
    if ((current ? `${current} ${s}` : s).length <= maxLen) {
      current = current ? `${current} ${s}` : s;
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxLen) {
        current = s;
      } else {
        for (let i = 0; i < s.length; i += maxLen) {
          chunks.push(s.slice(i, i + maxLen));
        }
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [text.slice(0, maxLen)];
}

const FREE_TTS_LANG_MAP: Record<string, string> = {
  en: 'en',
  kn: 'kn',
  hi: 'hi',
  mr: 'mr',
  ta: 'ta',
  te: 'te',
  ml: 'ml',
  es: 'es',
  fr: 'fr',
};

async function translateSingleChunkGoogleFree(chunk: string, targetLang: string): Promise<string | null> {
  const clean = chunk.trim();
  if (!clean || !targetLang || targetLang === 'en') return null;
  const tl = FREE_TTS_LANG_MAP[targetLang] || targetLang;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(clean.slice(0, 900))}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as any;
    const segments: unknown[] = Array.isArray(json?.[0]) ? json[0] : [];
    const translated = segments
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
      .join('')
      .trim();
    if (!translated || translated === clean) return null;
    return translated;
  } catch {
    return null;
  }
}

// Zero-auth free translation API (Google Translate GTX primary + MyMemory fallback)
export async function translateTextFree(text: string, targetLang: string): Promise<string | null> {
  const clean = text.trim();
  if (!clean || !targetLang || targetLang === 'en') return null;
  const fullKey = `${targetLang}:${clean}`;
  const fullCached = translationCache.get(fullKey);
  if (fullCached) return fullCached;

  const chunks = splitIntoChunks(clean, 420);
  const translatedChunks = await Promise.all(
    chunks.slice(0, 6).map(async (chunk) => {
      const gOut = await translateSingleChunkGoogleFree(chunk, targetLang);
      if (gOut) return gOut;
      const mOut = await translateSingleChunkMyMemory(chunk, targetLang);
      return mOut || chunk;
    })
  );
  const joined = translatedChunks.join(' ').trim();
  if (!joined || joined === clean) return null;
  if (translationCache.size >= 1500) {
    const oldest = translationCache.keys().next().value;
    if (oldest) translationCache.delete(oldest);
  }
  translationCache.set(fullKey, joined);
  return joined;
}

const freeTtsAudioCache = new Map<string, string>();

function splitSpeechChunks(text: string, maxLen = 170): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const sentences = normalized.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';

  const pushWordSplit = (longStr: string) => {
    const words = longStr.split(/\s+/);
    let buf = '';
    for (const w of words) {
      if (!w) continue;
      if ((buf ? `${buf} ${w}` : w).length <= maxLen) {
        buf = buf ? `${buf} ${w}` : w;
      } else {
        if (buf) chunks.push(buf);
        if (w.length <= maxLen) {
          buf = w;
        } else {
          for (let i = 0; i < w.length; i += maxLen) {
            chunks.push(w.slice(i, i + maxLen));
          }
          buf = '';
        }
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const s of sentences) {
    if (!s) continue;
    if ((current ? `${current} ${s}` : s).length <= maxLen) {
      current = current ? `${current} ${s}` : s;
    } else {
      if (current) {
        chunks.push(current);
        current = '';
      }
      if (s.length <= maxLen) {
        current = s;
      } else {
        pushWordSplit(s);
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 6);
}

export async function generateFreeMultilingualTtsAudio(
  text: string,
  targetLang: string
): Promise<{ base64Audio: string; mimeType: string; modelUsed: string } | null> {
  const clean = text.trim().slice(0, 1000);
  if (!clean) return null;
  const tl = FREE_TTS_LANG_MAP[targetLang] || 'en';
  const cacheKey = `${tl}:${clean}`;
  const cached = freeTtsAudioCache.get(cacheKey);
  if (cached) {
    return { base64Audio: cached, mimeType: 'audio/mpeg', modelUsed: 'bloomguard-multilingual-tts' };
  }

  const chunks = splitSpeechChunks(clean, 170);
  if (chunks.length === 0) return null;

  try {
    const buffers = await Promise.all(
      chunks.map(async (chunk) => {
        const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}`;
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(3500),
        });
        if (!resp.ok) throw new Error(`TTS HTTP ${resp.status}`);
        const arr = await resp.arrayBuffer();
        return Buffer.from(arr);
      })
    );
    const merged = Buffer.concat(buffers);
    if (merged.length < 128) return null;
    const base64Audio = merged.toString('base64');
    if (freeTtsAudioCache.size >= 250) {
      const oldest = freeTtsAudioCache.keys().next().value;
      if (oldest) freeTtsAudioCache.delete(oldest);
    }
    freeTtsAudioCache.set(cacheKey, base64Audio);
    return { base64Audio, mimeType: 'audio/mpeg', modelUsed: 'bloomguard-multilingual-tts' };
  } catch {
    return null;
  }
}

export function getCachedTranslation(text: string, targetLang: string): string | null {
  return translationCache.get(`${targetLang}:${text.trim()}`) || null;
}

export function setCachedTranslation(text: string, targetLang: string, translated: string): void {
  if (!text.trim() || !translated.trim()) return;
  if (translationCache.size >= 1500) {
    const oldest = translationCache.keys().next().value;
    if (oldest) translationCache.delete(oldest);
  }
  translationCache.set(`${targetLang}:${text.trim()}`, translated.trim());
}

// Optional free-tier LLM fallbacks from free-ai-apis directory (only used if corresponding free env key exists)
export async function queryFreeOpenAiCompatibleFallback(
  prompt: string,
  systemPrompt = 'You are a concise horticultural field assistant. Never prescribe chemical fungicides or dosages.'
): Promise<{ modelUsed: string; text: string } | null> {
  const providers: Array<{ name: string; key: string | undefined; url: string; model: string }> = [
    {
      name: 'groq',
      key: process.env.GROQ_API_KEY,
      url: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'llama-3.1-8b-instant',
    },
    {
      name: 'cerebras',
      key: process.env.CEREBRAS_API_KEY,
      url: 'https://api.cerebras.ai/v1/chat/completions',
      model: 'llama3.1-8b',
    },
    {
      name: 'openrouter',
      key: process.env.OPENROUTER_API_KEY,
      url: 'https://openrouter.ai/api/v1/chat/completions',
      model: 'meta-llama/llama-3.2-3b-instruct:free',
    },
  ];

  for (const p of providers) {
    if (!p.key) continue;
    try {
      const resp = await fetch(p.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p.key}`,
        },
        body: JSON.stringify({
          model: p.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt },
          ],
          temperature: 0.3,
          max_tokens: 350,
        }),
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as any;
      const text = String(json?.choices?.[0]?.message?.content || '').trim();
      if (text) {
        return { modelUsed: `${p.name}:${p.model}`, text };
      }
    } catch {
      // Try next configured free-tier provider
    }
  }
  return null;
}

export async function transcribeGroqWhisperFallback(
  audioBase64: string,
  mimeType: string
): Promise<{ modelUsed: string; transcript: string } | null> {
  if (!process.env.GROQ_API_KEY) return null;
  try {
    const buf = Buffer.from(audioBase64, 'base64');
    const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('wav') ? 'wav' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([buf], { type: mimeType || 'audio/webm' }), `field_note.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');

    const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as any;
    const transcript = String(json?.text || '').trim();
    return transcript ? { modelUsed: 'groq:whisper-large-v3-turbo', transcript } : null;
  } catch {
    return null;
  }
}

