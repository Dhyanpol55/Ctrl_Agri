import crypto from 'node:crypto';
import sharp from 'sharp';

export type PlantNetOrgan = 'leaf' | 'flower' | 'fruit' | 'bark' | 'auto';

export interface PlantNetSpeciesMatch {
  score: number;
  scientificNameWithoutAuthor: string;
  scientificName: string;
  genus: string | null;
  family: string | null;
  commonNames: string[];
  gbifId: string | null;
  powoId: string | null;
}

export interface PlantNetPredictedOrgan {
  organ: string;
  score: number;
}

export interface PlantNetIdentifyResult {
  configured: boolean;
  used: boolean;
  modelVersion: string;
  project: string;
  isPlant: boolean;
  speciesNotFound: boolean;
  bestMatch: string | null;
  topScore: number;
  results: PlantNetSpeciesMatch[];
  predictedOrgans: PlantNetPredictedOrgan[];
  remainingRequests: number | null;
  cached: boolean;
  error?: string;
}

const PLANTNET_BASE_URL = 'https://my-api.plantnet.org/v2/identify';
const PLANTNET_SUPPORTED_LANGS = new Set([
  'en', 'fr', 'es', 'pt', 'de', 'it', 'nl', 'ar', 'hi', 'ja', 'ko', 'zh', 'ru', 'pl', 'tr', 'vi', 'id',
]);
const VALID_ORGANS = new Set<PlantNetOrgan>(['leaf', 'flower', 'fruit', 'bark', 'auto']);

const CACHE_TTL_MS = 20 * 60 * 1000;
const MAX_CACHE_ENTRIES = 128;
const responseCache = new Map<string, { expiresAt: number; value: PlantNetIdentifyResult }>();

function getPlantNetApiKey(): string {
  return String(process.env.PLANTNET_API_KEY || '').trim();
}

export function hasPlantNetApiKey(): boolean {
  return getPlantNetApiKey().length > 0;
}

function getSafeProject(overrideProject?: string): string {
  const candidate = String(overrideProject || process.env.PLANTNET_PROJECT || 'all').trim().toLowerCase();
  return /^[a-z0-9_-]{1,32}$/.test(candidate) ? candidate : 'all';
}

function normalizePlantNetLanguage(lang?: string | null): string {
  const short = String(lang || 'en').trim().toLowerCase().split(/[-_]/)[0];
  return PLANTNET_SUPPORTED_LANGS.has(short) ? short : 'en';
}

export function mapBloomGuardPartToPlantNetOrgan(part?: string | null): PlantNetOrgan {
  const p = String(part || '').trim().toLowerCase();
  if (!p || p === 'unknown' || p === 'whole_plant' || p === 'auto') return 'auto';
  if (p === 'leaf' || p.includes('leaf') || p.includes('foliage')) return 'leaf';
  if (p === 'flower' || p === 'open_blossom' || p === 'flower_bud' || p === 'flower_cluster' || p.includes('blossom') || p.includes('petal') || p.includes('bud')) {
    return 'flower';
  }
  if (p === 'fruit' || p.includes('fruit') || p.includes('pod') || p.includes('berry')) return 'fruit';
  if (p === 'bark' || p === 'stem' || p === 'pedicel' || p.includes('trunk')) return 'bark';
  return 'auto';
}

export function mapPlantNetOrganToBloomGuardPart(organ?: string | null): string | null {
  const normalized = String(organ || '').trim().toLowerCase();
  if (normalized === 'flower') return 'open_blossom';
  if (normalized === 'leaf') return 'leaf';
  if (normalized === 'fruit') return 'fruit';
  if (normalized === 'bark') return 'stem';
  return null;
}

function getCached(cacheKey: string): PlantNetIdentifyResult | null {
  const entry = responseCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(cacheKey);
    return null;
  }
  return { ...entry.value, cached: true };
}

function setCached(cacheKey: string, value: PlantNetIdentifyResult): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: { ...value, cached: false },
  });
}

export async function identifyWithPlantNet(params: {
  imageBuffer: Buffer;
  organ?: string | null;
  language?: string | null;
  project?: string;
  topK?: number;
  timeoutMs?: number;
}): Promise<PlantNetIdentifyResult> {
  const apiKey = getPlantNetApiKey();
  const project = getSafeProject(params.project);
  const topK = Math.max(1, Math.min(10, Number(params.topK || 5) || 5));

  if (!apiKey) {
    return {
      configured: false,
      used: false,
      modelVersion: 'plantnet-v2',
      project,
      isPlant: false,
      speciesNotFound: false,
      bestMatch: null,
      topScore: 0,
      results: [],
      predictedOrgans: [],
      remainingRequests: null,
      cached: false,
    };
  }

  const mappedOrgan = mapBloomGuardPartToPlantNetOrgan(params.organ);
  const organ: PlantNetOrgan = VALID_ORGANS.has(mappedOrgan) ? mappedOrgan : 'auto';
  const lang = normalizePlantNetLanguage(params.language);

  const imgHash = crypto.createHash('sha256').update(params.imageBuffer).digest('hex');
  const keyScope = crypto.createHash('sha256').update(apiKey).digest('hex').slice(0, 8);
  const cacheKey = `${keyScope}:${imgHash}:${project}:${organ}:${lang}`;
  const cachedHit = getCached(cacheKey);
  if (cachedHit) {
    return {
      ...cachedHit,
      results: cachedHit.results.slice(0, topK),
    };
  }

  let jpegBuffer: Buffer;
  try {
    jpegBuffer = await sharp(params.imageBuffer)
      .rotate()
      .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    return {
      configured: true,
      used: false,
      modelVersion: 'plantnet-v2',
      project,
      isPlant: false,
      speciesNotFound: false,
      bestMatch: null,
      topScore: 0,
      results: [],
      predictedOrgans: [],
      remainingRequests: null,
      cached: false,
      error: 'Unable to encode image for botanical species verification.',
    };
  }

  const query = new URLSearchParams({
    'api-key': apiKey,
    lang,
    'include-related-images': 'false',
    'no-reject': 'false',
  });
  const endpointUrl = `${PLANTNET_BASE_URL}/${encodeURIComponent(project)}?${query.toString()}`;

  const form = new FormData();
  form.append('images', new Blob([new Uint8Array(jpegBuffer)], { type: 'image/jpeg' }), 'crop.jpg');
  form.append('organs', organ);

  const timeoutMs = Math.max(2000, Math.min(20000, Number(params.timeoutMs || 9000)));

  try {
    const response = await fetch(endpointUrl, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status === 404) {
      const notFoundResult: PlantNetIdentifyResult = {
        configured: true,
        used: true,
        modelVersion: 'plantnet-v2',
        project,
        isPlant: false,
        speciesNotFound: true,
        bestMatch: null,
        topScore: 0,
        results: [],
        predictedOrgans: [],
        remainingRequests: null,
        cached: false,
      };
      setCached(cacheKey, notFoundResult);
      return notFoundResult;
    }

    if (!response.ok) {
      let safeReason = `Pl@ntNet request failed (HTTP ${response.status}).`;
      let apiMsg = '';
      try {
        const errBody: any = await response.json();
        apiMsg = String(errBody?.message || '');
      } catch {
        // Ignore non-JSON error bodies
      }
      if (response.status === 403 && /remote\s+ip/i.test(apiMsg)) {
        safeReason =
          'Pl@ntNet rejected this server IP ("remote IP not allowed"). Update authorized IPs or enable unrestricted server IP access in your Pl@ntNet dashboard.';
      } else if (response.status === 401 || response.status === 403) {
        safeReason = 'Pl@ntNet authentication failed; verify PLANTNET_API_KEY configuration.';
      } else if (response.status === 429) {
        safeReason = 'Pl@ntNet daily identification quota exceeded.';
      }
      return {
        configured: true,
        used: false,
        modelVersion: 'plantnet-v2',
        project,
        isPlant: false,
        speciesNotFound: false,
        bestMatch: null,
        topScore: 0,
        results: [],
        predictedOrgans: [],
        remainingRequests: null,
        cached: false,
        error: safeReason,
      };
    }

    const payload: any = await response.json();
    const rawResults: any[] = Array.isArray(payload?.results) ? payload.results : [];
    const results: PlantNetSpeciesMatch[] = rawResults.map((item) => {
      const sp = item?.species || {};
      const scientificWithoutAuthor = String(sp.scientificNameWithoutAuthor || sp.scientificName || '').trim();
      return {
        score: Math.max(0, Math.min(1, Number(item?.score || 0))),
        scientificNameWithoutAuthor: scientificWithoutAuthor,
        scientificName: String(sp.scientificName || scientificWithoutAuthor).trim(),
        genus: sp.genus?.scientificNameWithoutAuthor ? String(sp.genus.scientificNameWithoutAuthor).trim() : null,
        family: sp.family?.scientificNameWithoutAuthor ? String(sp.family.scientificNameWithoutAuthor).trim() : null,
        commonNames: Array.isArray(sp.commonNames)
          ? sp.commonNames.map((n: unknown) => String(n || '').trim()).filter(Boolean).slice(0, 6)
          : [],
        gbifId: item?.gbif?.id ? String(item.gbif.id) : null,
        powoId: item?.powo?.id ? String(item.powo.id) : null,
      };
    });

    const predictedOrgans: PlantNetPredictedOrgan[] = Array.isArray(payload?.predictedOrgans)
      ? payload.predictedOrgans
          .map((o: any) => ({
            organ: String(o?.organ || '').trim(),
            score: Math.max(0, Math.min(1, Number(o?.score || 0))),
          }))
          .filter((o: PlantNetPredictedOrgan) => Boolean(o.organ))
      : [];

    const versionTag = payload?.version ? `plantnet-v2/${String(payload.version)}` : 'plantnet-v2';
    const remainingRequests =
      typeof payload?.remainingIdentificationRequests === 'number'
        ? payload.remainingIdentificationRequests
        : null;

    const identified: PlantNetIdentifyResult = {
      configured: true,
      used: true,
      modelVersion: versionTag,
      project,
      isPlant: results.length > 0,
      speciesNotFound: results.length === 0,
      bestMatch: payload?.bestMatch ? String(payload.bestMatch) : results[0]?.scientificNameWithoutAuthor || null,
      topScore: results[0]?.score || 0,
      results,
      predictedOrgans,
      remainingRequests,
      cached: false,
    };

    setCached(cacheKey, identified);
    return {
      ...identified,
      results: identified.results.slice(0, topK),
    };
  } catch (err: any) {
    // Never include URL or raw request config in error strings (contains api-key query param)
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      configured: true,
      used: false,
      modelVersion: 'plantnet-v2',
      project,
      isPlant: false,
      speciesNotFound: false,
      bestMatch: null,
      topScore: 0,
      results: [],
      predictedOrgans: [],
      remainingRequests: null,
      cached: false,
      error: isTimeout
        ? 'Pl@ntNet identification request timed out.'
        : 'Pl@ntNet service temporarily unreachable.',
    };
  }
}
