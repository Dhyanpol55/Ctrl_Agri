import { CROP_REGISTRY } from '../shared/cropRegistry.ts';
import {
  embedMultimodalContent,
  hasGeminiApiKey,
  type MultimodalEmbedPart,
  sanitizeUntrustedText,
} from './gemini.ts';

export type SemanticMatchSourceType = 'knowledge_article' | 'crop_profile' | 'past_observation';

export interface SemanticSearchCandidate {
  id: string;
  sourceType: SemanticMatchSourceType;
  title: string;
  subtitle: string;
  snippet: string;
  crop: string;
  url?: string;
  observationId?: number;
  imageDataUrl?: string;
  severity?: string;
  createdAt?: string;
  embedText: string;
  inlineImage?: { data: string; mimeType: string } | null;
}

export interface SemanticSearchMatch {
  id: string;
  sourceType: SemanticMatchSourceType;
  title: string;
  subtitle: string;
  snippet: string;
  crop: string;
  similarityScore: number;
  similarityPct: number;
  url?: string;
  observationId?: number;
  imageDataUrl?: string;
  severity?: string;
  createdAt?: string;
}

// Cache document embeddings by content signature so repeated searches are fast and quota-light
const embeddingCache = new Map<string, { sig: string; vector: number[]; updatedAt: number }>();

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function parseDataUrlInline(dataUrl?: string | null): { data: string; mimeType: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const data = match[2].replace(/\s+/g, '');
  if (!data || data.length > 4_000_000) return null;
  return { data, mimeType };
}

function buildContentSignature(candidate: SemanticSearchCandidate): string {
  const imgLen = candidate.inlineImage?.data?.length || 0;
  return `${candidate.embedText.length}:${candidate.embedText.slice(0, 120)}:${imgLen}`;
}

async function getOrComputeCandidateEmbedding(
  candidate: SemanticSearchCandidate
): Promise<number[] | null> {
  const sig = buildContentSignature(candidate);
  const cached = embeddingCache.get(candidate.id);
  if (cached && cached.sig === sig && Date.now() - cached.updatedAt < 60 * 60_000) {
    return cached.vector;
  }

  const parts: MultimodalEmbedPart[] = [candidate.embedText];
  if (candidate.inlineImage) {
    parts.push({ inlineData: candidate.inlineImage });
  }
  const vector = await embedMultimodalContent(parts);
  if (embeddingCache.size >= 400) {
    const oldestKey = embeddingCache.keys().next().value;
    if (oldestKey) embeddingCache.delete(oldestKey);
  }
  embeddingCache.set(candidate.id, { sig, vector, updatedAt: Date.now() });
  return vector;
}

export async function runMultimodalSemanticSearch(params: {
  queryText?: string;
  imageBase64?: string;
  imageMimeType?: string;
  audioBase64?: string;
  audioMimeType?: string;
  articles: any[];
  observations: any[];
  excludeObservationId?: number | null;
  limit?: number;
  scope?: 'all' | 'observations' | 'knowledge';
}): Promise<{
  modelUsed: string;
  queryModalities: string[];
  totalIndexed: number;
  matches: SemanticSearchMatch[];
}> {
  if (!hasGeminiApiKey()) {
    const err: any = new Error('GEMINI_API_KEY is not configured in Settings > Secrets for gemini-embedding-2 semantic matching.');
    err.statusCode = 503;
    err.code = 'GEMINI_API_KEY_NOT_CONFIGURED';
    throw err;
  }

  const queryParts: MultimodalEmbedPart[] = [];
  const queryModalities: string[] = [];

  const cleanText = sanitizeUntrustedText(params.queryText || '', 1500);
  if (cleanText) {
    queryParts.push(cleanText);
    queryModalities.push('text');
  }
  if (params.imageBase64 && params.imageMimeType) {
    queryParts.push({
      inlineData: {
        data: params.imageBase64,
        mimeType: params.imageMimeType,
      },
    });
    queryModalities.push('image');
  }
  if (params.audioBase64 && params.audioMimeType) {
    queryParts.push({
      inlineData: {
        data: params.audioBase64,
        mimeType: params.audioMimeType,
      },
    });
    queryModalities.push('audio');
  }

  if (queryParts.length === 0) {
    const err: any = new Error('Provide a text query, plant image, or voice recording for semantic search.');
    err.statusCode = 400;
    throw err;
  }

  const scope = params.scope || 'all';
  const candidates: SemanticSearchCandidate[] = [];

  if (scope === 'all' || scope === 'knowledge') {
    for (const art of params.articles || []) {
      const title = String(art.title || '').trim();
      const desc = String(art.description || '').trim();
      const crop = String(art.crop || 'All Supported Crops').trim();
      const topic = String(art.topic || '').trim();
      const inst = String(art.institution || 'ICAR / KVK Reference').trim();
      if (!title && !desc) continue;
      candidates.push({
        id: `kb_${art.id}`,
        sourceType: 'knowledge_article',
        title,
        subtitle: `${crop} · ${topic || inst}`,
        snippet: desc.slice(0, 260),
        crop,
        url: typeof art.sourceUrl === 'string' ? art.sourceUrl : undefined,
        embedText: `${title}. Crop: ${crop}. Topic: ${topic}. Institution: ${inst}. ${desc}`,
      });
    }

    for (const crop of CROP_REGISTRY) {
      const problems = crop.commonRealWorldProblems.join('; ');
      const scoutingNote = String(crop.scoutingNoteEn || '').trim();
      candidates.push({
        id: `crop_${crop.id}`,
        sourceType: 'crop_profile',
        title: `${crop.nameEn} (${crop.botanicalName})`,
        subtitle: `${crop.category} · ${crop.supportLevel} crop guide`,
        snippet: `Common problems: ${problems}. Scouting guidance: ${scoutingNote}`.slice(0, 260),
        crop: crop.nameEn,
        embedText: `Crop: ${crop.nameEn} (${crop.nameKn}, ${crop.botanicalName}, category ${crop.category}). Common flower and leaf problems: ${problems}. Field scouting guidance: ${scoutingNote}`,
      });
    }
  }

  if (scope === 'all' || scope === 'observations') {
    const recentObs = (params.observations || [])
      .filter((o) => o && o.id !== params.excludeObservationId)
      .slice(0, 20);
    for (const obs of recentObs) {
      const problem = String(obs.detectedProblemName || obs.stage3VisualCondition || 'Field scan').trim();
      const crop = String(obs.crop || 'Unknown').trim();
      const stage = String(obs.growthStage || '').replace(/_/g, ' ');
      const part = String(obs.stage2PlantPart || '').replace(/_/g, ' ');
      const evidence = Array.isArray(obs.evidenceObservations) ? obs.evidenceObservations.join('; ') : '';
      const notes = String(obs.notes || '').trim();
      const explanation = String(obs.plainExplanationEn || '').trim();
      const inlineImage = parseDataUrlInline(obs.imageDataUrl);
      candidates.push({
        id: `obs_${obs.id}`,
        sourceType: 'past_observation',
        title: `${crop} — ${problem}`,
        subtitle: `Scan #${obs.id} · ${stage || 'field'} · ${part || 'plant'}`,
        snippet: (explanation || evidence || notes || `${crop} observation (${obs.severityLevel || 'unknown'} severity)`).slice(0, 240),
        crop,
        observationId: obs.id,
        imageDataUrl: typeof obs.imageDataUrl === 'string' ? obs.imageDataUrl : undefined,
        severity: obs.severityLevel,
        createdAt: obs.createdAt,
        embedText: `Saved field scan #${obs.id}: Crop ${crop}, stage ${stage}, plant part ${part}, condition ${obs.stage3VisualCondition || ''}, problem ${problem}, severity ${obs.severityLevel || ''}. Observations: ${evidence}. Notes: ${notes}. Summary: ${explanation}`,
        inlineImage,
      });
    }
  }

  // Embed query and candidates in bounded concurrency batches
  const queryVector = await embedMultimodalContent(queryParts);
  const scored: SemanticSearchMatch[] = [];
  const batchSize = 6;

  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const vectors = await Promise.all(
      batch.map((cand) => getOrComputeCandidateEmbedding(cand).catch(() => null))
    );
    for (let j = 0; j < batch.length; j++) {
      const vec = vectors[j];
      const cand = batch[j];
      if (!vec) continue;
      const sim = cosineSimilarity(queryVector, vec);
      scored.push({
        id: cand.id,
        sourceType: cand.sourceType,
        title: cand.title,
        subtitle: cand.subtitle,
        snippet: cand.snippet,
        crop: cand.crop,
        similarityScore: Number(sim.toFixed(4)),
        similarityPct: Math.max(0, Math.min(100, Math.round(sim * 100))),
        url: cand.url,
        observationId: cand.observationId,
        imageDataUrl: cand.imageDataUrl,
        severity: cand.severity,
        createdAt: cand.createdAt,
      });
    }
  }

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  const limit = Math.max(1, Math.min(20, Number(params.limit || 8)));

  return {
    modelUsed: 'gemini-embedding-2',
    queryModalities,
    totalIndexed: candidates.length,
    matches: scored.slice(0, limit),
  };
}
