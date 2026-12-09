import fs from 'node:fs';
import path from 'node:path';

export interface SscPddLabelCatalog {
  sourceRepository: string;
  releaseTag: string;
  architecture: string;
  inputSize: number;
  numClasses: number;
  validationSamples: number;
  validationTop1Pct: number;
  validationTop2Pct: number;
  validationLoss: number;
  checkpointUrl: string;
  labelsUrl: string;
  labels: Record<string, { id: number; name: string }>;
}

export interface ParsedSscPddClass {
  classId: number | null;
  rawLabel: string;
  host: string;
  condition: string;
  cautiousLabel: string;
  isHealthy: boolean;
  isHostOnly: boolean;
  visualCondition:
    | 'healthy'
    | 'suspected_fungal'
    | 'suspected_bacterial'
    | 'suspected_viral'
    | 'insect_damage'
    | 'uncertain';
  status: 'healthy' | 'suspected_disease' | 'pest_damage' | 'unable_to_assess';
}

export interface SscPddTopMatch {
  classId: number | null;
  rawLabel: string;
  score: number;
  parsed: ParsedSscPddClass;
}

export interface SscPddPredictionResult {
  used: boolean;
  reason?: string;
  modelName: string;
  releaseTag: string;
  endpointMode: 'rest_json' | 'gradio' | 'none';
  topPrediction: SscPddTopMatch | null;
  topMatches: SscPddTopMatch[];
  entropyNormalized: number;
  marginTop1Top2: number;
  confident: boolean;
  durationMs: number;
}

const LABELS_PATH = path.resolve(process.cwd(), 'data/ssc-pdd-labels.json');

let cachedCatalog: SscPddLabelCatalog | null = null;
let cachedHosts: string[] | null = null;

export function loadSscPddCatalog(): SscPddLabelCatalog | null {
  if (cachedCatalog) return cachedCatalog;
  try {
    if (!fs.existsSync(LABELS_PATH)) return null;
    const raw = JSON.parse(fs.readFileSync(LABELS_PATH, 'utf8')) as SscPddLabelCatalog;
    cachedCatalog = raw;
    return raw;
  } catch {
    return null;
  }
}

function titleCaseWords(input: string): string {
  return input
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const KNOWN_HOSTS: Array<{ prefix: string; canonical: string }> = [
  { prefix: 'cherry_(including_sour)', canonical: 'Cherry' },
  { prefix: 'corn_(maize)', canonical: 'Corn (Maize)' },
  { prefix: 'pepper,_bell', canonical: 'Bell Pepper' },
  { prefix: 'strawberry', canonical: 'Strawberry' },
  { prefix: 'cauliflower', canonical: 'Cauliflower' },
  { prefix: 'blueberry', canonical: 'Blueberry' },
  { prefix: 'raspberry', canonical: 'Raspberry' },
  { prefix: 'soybean', canonical: 'Soybean' },
  { prefix: 'broccoli', canonical: 'Broccoli' },
  { prefix: 'cassava', canonical: 'Cassava' },
  { prefix: 'cabbage', canonical: 'Cabbage' },
  { prefix: 'tomato', canonical: 'Tomato' },
  { prefix: 'potato', canonical: 'Potato' },
  { prefix: 'orange', canonical: 'Orange' },
  { prefix: 'banana', canonical: 'Banana' },
  { prefix: 'carrot', canonical: 'Carrot' },
  { prefix: 'celery', canonical: 'Celery' },
  { prefix: 'cherry', canonical: 'Cherry' },
  { prefix: 'citrus', canonical: 'Citrus' },
  { prefix: 'coffee', canonical: 'Coffee' },
  { prefix: 'squash', canonical: 'Squash' },
  { prefix: 'apple', canonical: 'Apple' },
  { prefix: 'basil', canonical: 'Basil' },
  { prefix: 'grape', canonical: 'Grape' },
  { prefix: 'peach', canonical: 'Peach' },
  { prefix: 'bean', canonical: 'Bean' },
];

export function parseSscPddLabel(rawLabel: string, classId: number | null = null): ParsedSscPddClass {
  const cleanRaw = String(rawLabel || '').trim();
  const lowerRaw = cleanRaw.toLowerCase();

  let host = 'Plant';
  let conditionRaw = cleanRaw;

  if (cleanRaw.includes('___')) {
    const [h, c] = cleanRaw.split('___');
    const matched = KNOWN_HOSTS.find((k) => h.toLowerCase().startsWith(k.prefix));
    host = matched ? matched.canonical : titleCaseWords(h.replace(/\([^)]*\)/g, ''));
    conditionRaw = c || '';
  } else {
    const matched = KNOWN_HOSTS.find((k) => lowerRaw === k.prefix || lowerRaw.startsWith(`${k.prefix}_`));
    if (matched) {
      host = matched.canonical;
      conditionRaw = cleanRaw.slice(matched.prefix.length).replace(/^_+/, '');
      // Handle duplicated host prefix e.g. banana_banana_anthracnose -> anthracnose
      const dupHost = matched.canonical.split(' ')[0].toLowerCase();
      while (conditionRaw.toLowerCase().startsWith(`${dupHost}_`)) {
        conditionRaw = conditionRaw.slice(dupHost.length + 1);
      }
    }
  }

  conditionRaw = conditionRaw
    .replace(/_bing_-_copy/gi, '')
    .replace(/_bing\b/gi, '')
    .replace(/\(\)/g, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const isHostOnly = conditionRaw.length === 0;
  const isHealthy = /^healthy$/i.test(conditionRaw);
  const condLower = conditionRaw.toLowerCase();

  let visualCondition: ParsedSscPddClass['visualCondition'] = 'suspected_fungal';
  let status: ParsedSscPddClass['status'] = 'suspected_disease';

  if (isHostOnly) {
    visualCondition = 'uncertain';
    status = 'unable_to_assess';
  } else if (isHealthy) {
    visualCondition = 'healthy';
    status = 'healthy';
  } else if (/spider[_\s-]*mites?|mites?\b|thrips|aphid|borer/.test(condLower)) {
    visualCondition = 'insect_damage';
    status = 'pest_damage';
  } else if (/virus|mosaic|curl|bunchy[_\s-]*top|green[_\s-]*mottle/.test(condLower)) {
    visualCondition = 'suspected_viral';
  } else if (/bacterial|canker|black[_\s-]*rot|halo[_\s-]*blight|haunglongbing|huanglongbing|greening|soft[_\s-]*rot/.test(condLower)) {
    visualCondition = 'suspected_bacterial';
  }

  const formattedCondition = isHostOnly
    ? `${host} foliage (condition unspecified)`
    : isHealthy
      ? 'Healthy'
      : titleCaseWords(conditionRaw);

  const cautiousLabel = isHostOnly
    ? `Unable to assess reliably (${host} baseline class)`
    : isHealthy
      ? `No obvious disease signs observed (${host})`
      : `Suspected ${host} ${formattedCondition}`;

  return {
    classId,
    rawLabel: cleanRaw,
    host,
    condition: formattedCondition,
    cautiousLabel,
    isHealthy,
    isHostOnly,
    visualCondition,
    status,
  };
}

export function getSscPddSupportedHosts(): string[] {
  if (cachedHosts) return cachedHosts;
  const catalog = loadSscPddCatalog();
  const hostSet = new Set<string>();
  if (catalog?.labels) {
    for (const entry of Object.values(catalog.labels)) {
      const parsed = parseSscPddLabel(entry.name, entry.id);
      if (parsed.host && parsed.host !== 'Plant') hostSet.add(parsed.host);
    }
  } else {
    for (const h of KNOWN_HOSTS) hostSet.add(h.canonical);
  }
  cachedHosts = Array.from(hostSet).sort();
  return cachedHosts;
}

export function isHostSupportedBySscPdd(plantName: string): boolean {
  const norm = String(plantName || '').toLowerCase().trim();
  if (!norm || /unidentified|inconclusive|unknown|non-plant|no plant/.test(norm)) {
    return true; // Unidentified foliar crops can still be screened by ConvNeXt-Small
  }
  const hosts = getSscPddSupportedHosts();
  return hosts.some((h) => {
    const hl = h.toLowerCase();
    const base = hl.split(' ')[0];
    return norm.includes(hl) || hl.includes(norm) || (base.length >= 4 && norm.includes(base));
  });
}

export function getSscPddEndpointUrl(): string | null {
  const url = String(process.env.PLANT_DISEASE_MODEL_API_URL || process.env.SSC_PDD_SERVER_URL || '').trim();
  return url ? url.replace(/\/+$/, '') : null;
}

export function isSscPddConfigured(): boolean {
  return Boolean(getSscPddEndpointUrl());
}

export function getSscPddModelStatus() {
  const catalog = loadSscPddCatalog();
  const endpointUrl = getSscPddEndpointUrl();
  return {
    configured: Boolean(endpointUrl),
    endpointUrl: endpointUrl ? '[configured]' : null,
    sourceRepository: catalog?.sourceRepository || 'https://github.com/SSC-STUDIO/Plants-Disease-Detection',
    releaseTag: catalog?.releaseTag || 'convnext-small-filtered-v0.1',
    architecture: catalog?.architecture || 'convnext_small',
    inputSize: catalog?.inputSize || 384,
    numClasses: catalog?.numClasses || 117,
    validationSamples: catalog?.validationSamples || 7307,
    validationTop1Pct: catalog?.validationTop1Pct || 95.4564,
    validationTop2Pct: catalog?.validationTop2Pct || 98.0703,
    checkpointUrl:
      catalog?.checkpointUrl ||
      'https://github.com/SSC-STUDIO/Plants-Disease-Detection/releases/download/convnext-small-filtered-v0.1/best_model.pth.tar',
    labelsLoaded: Boolean(catalog && Object.keys(catalog.labels || {}).length > 0),
    supportedHosts: getSscPddSupportedHosts(),
    foliarOnlyScope: true,
    flowerPathologyNote:
      'ConvNeXt-Small (convnext-small-filtered-v0.1) covers 117 foliar & agricultural crop classes and is intentionally suppressed on ornamental flower blossoms.',
  };
}

function computeNormalizedEntropy(probs: number[]): number {
  const positive = probs.filter((p) => p > 1e-6);
  if (positive.length <= 1) return 0;
  const sum = positive.reduce((acc, p) => acc + p, 0);
  if (sum <= 0) return 1;
  const norm = positive.map((p) => p / sum);
  const h = -norm.reduce((acc, p) => acc + p * Math.log(p), 0);
  const maxH = Math.log(Math.max(2, norm.length));
  return maxH > 0 ? Number((h / maxH).toFixed(4)) : 0;
}

function normalizeMatchesFromPayload(rawItems: Array<{ label: string; score: number; classId?: number | null }>): SscPddTopMatch[] {
  const catalog = loadSscPddCatalog();
  const labelEntries = catalog?.labels ? Object.values(catalog.labels) : [];
  const labelIdByName = new Map<string, number>();
  for (const e of labelEntries) {
    labelIdByName.set(e.name.toLowerCase(), e.id);
  }

  return rawItems
    .filter((item) => item && item.label && Number.isFinite(item.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => {
      const resolvedId =
        typeof item.classId === 'number'
          ? item.classId
          : labelIdByName.get(String(item.label).toLowerCase()) ?? null;
      return {
        classId: resolvedId,
        rawLabel: item.label,
        score: Number(Math.max(0, Math.min(1, item.score)).toFixed(4)),
        parsed: parseSscPddLabel(item.label, resolvedId),
      };
    });
}

async function callRestPredictEndpoint(
  baseUrl: string,
  params: { imageBuffer: Buffer; mimeType: string; topk: number; ttaViews: number; timeoutMs: number }
): Promise<Array<{ label: string; score: number; classId?: number | null }> | null> {
  const targetUrl = baseUrl.endsWith('/predict') ? baseUrl : `${baseUrl}/predict`;
  const resp = await fetch(targetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image_base64: params.imageBuffer.toString('base64'),
      mime_type: params.mimeType || 'image/jpeg',
      topk: params.topk,
      tta_views: params.ttaViews,
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as any;
  if (Array.isArray(json?.topk)) {
    return json.topk.map((item: any) => ({
      label: String(item.label || item.name || ''),
      score: Number(item.score ?? item.confidence ?? 0),
      classId: typeof item.class_id === 'number' ? item.class_id : typeof item.classId === 'number' ? item.classId : null,
    }));
  }
  if (json?.predictions && typeof json.predictions === 'object') {
    return Object.entries(json.predictions).map(([label, score]) => ({
      label,
      score: Number(score || 0),
    }));
  }
  if (Array.isArray(json?.confidences)) {
    return json.confidences.map((c: any) => ({
      label: String(c.label || ''),
      score: Number(c.confidence || 0),
    }));
  }
  return null;
}

async function callGradioPredictEndpoint(
  baseUrl: string,
  params: { imageBuffer: Buffer; mimeType: string; topk: number; ttaViews: number; timeoutMs: number }
): Promise<Array<{ label: string; score: number; classId?: number | null }> | null> {
  // Gradio 4/5 REST queue protocol or legacy /api/predict fallback
  const dataUrl = `data:${params.mimeType || 'image/jpeg'};base64,${params.imageBuffer.toString('base64')}`;
  const callUrl = `${baseUrl}/gradio_api/call/predict`;
  try {
    const initResp = await fetch(callUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [{ url: dataUrl }, params.ttaViews, params.topk],
      }),
      signal: AbortSignal.timeout(params.timeoutMs),
    });
    if (initResp.ok) {
      const initJson = (await initResp.json()) as any;
      if (initJson?.event_id) {
        const sseResp = await fetch(`${callUrl}/${initJson.event_id}`, {
          signal: AbortSignal.timeout(params.timeoutMs),
        });
        if (sseResp.ok) {
          const sseText = await sseResp.text();
          const dataLines = sseText
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          for (let i = dataLines.length - 1; i >= 0; i--) {
            try {
              const parsed = JSON.parse(dataLines[i]);
              const first = Array.isArray(parsed) ? parsed[0] : parsed;
              if (Array.isArray(first?.confidences)) {
                return first.confidences.map((c: any) => ({
                  label: String(c.label || ''),
                  score: Number(c.confidence || 0),
                }));
              }
              if (first && typeof first === 'object') {
                return Object.entries(first).map(([label, score]) => ({
                  label,
                  score: Number(score || 0),
                }));
              }
            } catch {
              // continue scanning SSE data frames
            }
          }
        }
      }
    }
  } catch {
    // Try legacy /api/predict
  }

  try {
    const legacyResp = await fetch(`${baseUrl}/api/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [dataUrl, params.ttaViews, params.topk],
      }),
      signal: AbortSignal.timeout(params.timeoutMs),
    });
    if (!legacyResp.ok) return null;
    const legacyJson = (await legacyResp.json()) as any;
    const first = Array.isArray(legacyJson?.data) ? legacyJson.data[0] : null;
    if (Array.isArray(first?.confidences)) {
      return first.confidences.map((c: any) => ({
        label: String(c.label || ''),
        score: Number(c.confidence || 0),
      }));
    }
    if (first && typeof first === 'object') {
      return Object.entries(first).map(([label, score]) => ({
        label,
        score: Number(score || 0),
      }));
    }
  } catch {
    return null;
  }

  return null;
}

export async function predictWithSscPddServer(params: {
  imageBuffer: Buffer;
  mimeType?: string;
  topk?: number;
  ttaViews?: number;
  timeoutMs?: number;
}): Promise<SscPddPredictionResult> {
  const startedAt = Date.now();
  const baseUrl = getSscPddEndpointUrl();
  const baseMeta = {
    modelName: 'ssc-pdd/convnext_small-v0.1',
    releaseTag: 'convnext-small-filtered-v0.1',
  };

  if (!baseUrl) {
    return {
      ...baseMeta,
      used: false,
      reason: 'PLANT_DISEASE_MODEL_API_URL / SSC_PDD_SERVER_URL not configured',
      endpointMode: 'none',
      topPrediction: null,
      topMatches: [],
      entropyNormalized: 1,
      marginTop1Top2: 0,
      confident: false,
      durationMs: Date.now() - startedAt,
    };
  }

  const topk = Math.max(1, Math.min(10, params.topk ?? 5));
  const ttaViews = Math.max(1, Math.min(4, params.ttaViews ?? 2));
  const timeoutMs = params.timeoutMs ?? 12_000;
  const mimeType = params.mimeType || 'image/jpeg';

  try {
    let endpointMode: 'rest_json' | 'gradio' = 'rest_json';
    let rawItems = await callRestPredictEndpoint(baseUrl, {
      imageBuffer: params.imageBuffer,
      mimeType,
      topk,
      ttaViews,
      timeoutMs,
    }).catch(() => null);

    if (!rawItems || rawItems.length === 0) {
      endpointMode = 'gradio';
      rawItems = await callGradioPredictEndpoint(baseUrl, {
        imageBuffer: params.imageBuffer,
        mimeType,
        topk,
        ttaViews,
        timeoutMs,
      }).catch(() => null);
    }

    if (!rawItems || rawItems.length === 0) {
      return {
        ...baseMeta,
        used: false,
        reason: 'Configured ConvNeXt-Small inference endpoint returned no predictions or was unreachable.',
        endpointMode: 'none',
        topPrediction: null,
        topMatches: [],
        entropyNormalized: 1,
        marginTop1Top2: 0,
        confident: false,
        durationMs: Date.now() - startedAt,
      };
    }

    const topMatches = normalizeMatchesFromPayload(rawItems);
    const top1 = topMatches[0] || null;
    const top2 = topMatches[1] || null;
    const margin = top1 ? Number((top1.score - (top2?.score || 0)).toFixed(4)) : 0;
    const entropy = computeNormalizedEntropy(topMatches.map((m) => m.score));

    // Calibrated OOD/uncertainty check: require top score >= 0.35, non-host-only class, and non-flat distribution
    const confident = Boolean(
      top1 &&
        !top1.parsed.isHostOnly &&
        top1.score >= 0.35 &&
        (top1.score >= 0.55 || margin >= 0.1) &&
        entropy <= 0.82
    );

    return {
      ...baseMeta,
      used: true,
      endpointMode,
      topPrediction: top1,
      topMatches,
      entropyNormalized: entropy,
      marginTop1Top2: margin,
      confident,
      durationMs: Date.now() - startedAt,
    };
  } catch (err: any) {
    return {
      ...baseMeta,
      used: false,
      reason: err?.message || 'ConvNeXt-Small inference request failed.',
      endpointMode: 'none',
      topPrediction: null,
      topMatches: [],
      entropyNormalized: 1,
      marginTop1Top2: 0,
      confident: false,
      durationMs: Date.now() - startedAt,
    };
  }
}
