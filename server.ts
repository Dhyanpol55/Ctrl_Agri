import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { URL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { type LiveServerMessage, Modality } from '@google/genai';

import { adminAuth } from './src/lib/firebase-admin.ts';
import { checkDatabaseConnectivity, isPostgresConfigured } from './src/db/index.ts';
import { type AuthRequest, requireAuth, requireRole } from './src/middleware/auth.ts';
import { store } from './src/server/store.ts';
import { isSupabaseAdminConfigured } from './src/server/supabaseAdmin.ts';
import {
  ai,
  analyzeFieldVideo,
  analyzeFlowerMultiStage,
  findExtensionCenters,
  formatChatGeminiError,
  formatGeminiError,
  generateSpeechTts,
  hasGeminiApiKey,
  identifyCropFromImage,
  investigateFlowerDrop,
  liveAi,
  quickFieldAssist,
  runGeminiAgronomyChat,
  sanitizeUntrustedText,
  searchVerifiedKnowledge,
  transcribeFieldAudio,
  translateBatchWithGemini,
  translateGuidanceForSpeech,
} from './src/server/gemini.ts';
import { runMultimodalSemanticSearch } from './src/server/semanticSearch.ts';
import {
  analyzeFlowerWithGemma4Local,
  getGemma4EndpointConfig,
  getGemma4LocalStatus,
  identifyCropWithGemma4Local,
  quickFieldAssistWithGemma4Local,
} from './src/server/gemma4Local.ts';
import {
  fetchNasaPowerAgroClim,
  generateFreeMultilingualTtsAudio,
  getCachedTranslation,
  queryFreeOpenAiCompatibleFallback,
  reverseGeocodeFree,
  searchLocationsFree,
  searchPublicExtensionCenters,
  searchWikipediaAgriKnowledge,
  setCachedTranslation,
  transcribeGroqWhisperFallback,
  translateBatchFree,
  translateSpeechTextFree,
  translateTextFree,
} from './src/server/publicApis.ts';
import {
  evaluatePhysiologicalFlowerDropRisk,
  getCropPhysiologicalThresholds,
  loadCropThresholdsRulebook,
} from './src/server/cropThresholdsService.ts';
import type { Past72hWeatherSoilMetrics } from './src/shared/cropThresholds.ts';
import { analyzeTissuePathology } from './src/server/tissueVisionAnalyzer.ts';
import {
  loadPlantDocModel,
  type PlantDocInferenceResult,
  predictPlantDocFromBuffer,
  trainAndEvaluatePlantDocModel,
} from './src/server/plantdocModel.ts';
import {
  classifyFungalBacterialFromBuffer,
  inspectPlantDocPathogenDataset,
  loadPathogenModel,
  type PathogenClassificationResult,
  trainPathogenClassificationModel,
} from './src/server/plantdocPathogenService.ts';
import {
  getSscPddModelStatus,
  isSscPddConfigured,
} from './src/server/sscPlantsDiseaseService.ts';
import { CROP_REGISTRY, evaluateEnvironmentalContext, getCropProfile } from './src/shared/cropRegistry.ts';
import {
  buildSafeNextSteps,
  type ChemicalControlGuardrails,
  type DifferentialDiagnosisItem,
  evaluateScanWeatherAdvisory,
  formatPhenologyStageLabel,
} from './src/shared/ipmEngine.ts';
import { evaluateFarmEarlyWarning, evaluatePlotEarlyWarning } from './src/shared/earlyWarning.ts';
import {
  buildFlowerPipelineResult,
  buildSeparatedModelSources,
  getFlowerModelHealthStatus,
  isFlowerTissuePart,
  isPlantDocApplicable,
  normalizeBoundingRegion,
} from './src/server/flowerVisionService.ts';
import {
  analyzeConfusionMatrix,
  type PredictMode,
  predictSpeciesWithDetectionPipeline,
} from './src/server/speciesClassificationEngine.ts';
import { selectBestLeafCropFromPlantDoc } from './src/server/plantSubjectVision.ts';
import {
  hasPlantNetApiKey,
  identifyWithPlantNet,
  mapBloomGuardPartToPlantNetOrgan,
  mapPlantNetOrganToBloomGuardPart,
  type PlantNetIdentifyResult,
} from './src/server/plantnetService.ts';
import {
  commonToLatin,
  getTaxonomicLineage,
  latinToCommon,
  listTaxonomyEntries,
  lookupTaxon,
} from './src/shared/speciesTaxonomy.ts';
import { inspectFlowerDatasetStatus, prepareCuratedFlowerDataset } from './src/lib/flowerDatasetPipeline.ts';
import { evaluateProactivePestAlerts } from './src/shared/pestTrendAlerts.ts';
import {
  buildRegionalBaselineClimate,
  computePlantingAndHarvestPlan,
  type ForecastDay,
  type HistoricalClimateSummary,
  type MonthlyClimateNormal,
} from './src/shared/cropCalendar.ts';
import { LANGUAGE_CODES, SUPPORTED_LANGUAGES } from './src/shared/translations.ts';
import {
  formatDisplayNameWithBotanical,
  type DetectionMode,
  type InputGateSummary,
  type ScanFocusMode,
  type UnifiedDetectionResult,
} from './src/shared/detectionTypes.ts';
import { decodeAndVerifyImagePayload } from './src/server/detection/imageValidationService.ts';
import { runUnifiedDetectionPipeline } from './src/server/detection/detectionResultService.ts';
import { preprocessImageBuffer } from './src/server/detection/imagePreprocessingService.ts';

const NODE_ENV = process.env.NODE_ENV || 'development';
const PORT = NODE_ENV === 'production' ? Number(process.env.PORT || 3000) : 3000;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_IMAGE_DECODED_BYTES = 5 * 1024 * 1024; // 5 MB

function parsePositiveInt(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || !Number.isSafeInteger(n)) return null;
  return n;
}

function hasValidImageMagicBytes(buf: Buffer, mime: string): boolean {
  const normalized = mime.toLowerCase();
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (normalized === 'image/png') {
    return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (normalized === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function validateImagePayload(
  body: any,
  required = false
):
  | { ok: true; hasImage: boolean; base64Data: string; mimeType: string; imageDataUrl: string; buffer: Buffer | null }
  | { ok: false; status: number; error: string } {
  const rawUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
  const rawB64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  let mimeType = typeof body?.mimeType === 'string' && body.mimeType.trim() ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
  let base64Data = rawB64;

  if (!rawUrl && !rawB64) {
    if (required) {
      return { ok: false, status: 400, error: 'imageDataUrl or imageBase64 is required.' };
    }
    return { ok: true, hasImage: false, base64Data: '', mimeType: 'image/jpeg', imageDataUrl: '', buffer: null };
  }

  if (rawUrl) {
    if (!rawUrl.startsWith('data:')) {
      return { ok: false, status: 400, error: 'Invalid imageDataUrl format. Expected base64 data URL (JPEG, PNG, or WebP).' };
    }
    const match = rawUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
      return { ok: false, status: 400, error: 'Malformed or unsupported image data URL.' };
    }
    mimeType = match[1].toLowerCase();
    if (!base64Data) {
      base64Data = match[2].replace(/\s+/g, '');
    }
  }

  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported image MIME type (${mimeType}). Only JPEG, PNG, and WebP images are permitted.`,
    };
  }

  const cleanB64 = base64Data.replace(/\s+/g, '');
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) {
    return { ok: false, status: 400, error: 'Image payload is empty or invalid base64.' };
  }
  if (buf.length > MAX_IMAGE_DECODED_BYTES) {
    return { ok: false, status: 413, error: 'Image exceeds the 5 MB upload limit.' };
  }
  if (!hasValidImageMagicBytes(buf, mimeType)) {
    return { ok: false, status: 400, error: 'Invalid or corrupted image file signature.' };
  }

  const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
  const canonicalDataUrl = rawUrl || `data:${normalizedMime};base64,${cleanB64}`;
  return {
    ok: true,
    hasImage: true,
    base64Data: cleanB64,
    mimeType: normalizedMime,
    imageDataUrl: canonicalDataUrl,
    buffer: buf,
  };
}

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);
const MAX_VIDEO_DECODED_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_VIDEO_DURATION_SEC = 45;

function validateVideoPayload(
  body: any
):
  | { ok: true; base64Data: string; mimeType: string }
  | { ok: false; status: number; error: string } {
  const rawB64 = typeof body?.videoBase64 === 'string' ? body.videoBase64.trim() : '';
  const rawMime = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'video/mp4';
  const baseMime = rawMime.split(';')[0].trim();

  if (!rawB64) {
    return { ok: false, status: 400, error: 'videoBase64 is required.' };
  }
  if (!ALLOWED_VIDEO_MIMES.has(baseMime)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported video MIME type (${baseMime || 'unknown'}). Only MP4 and WebM clips are permitted.`,
    };
  }
  if (body?.durationSec !== undefined && body?.durationSec !== null) {
    const dur = Number(body.durationSec);
    if (!Number.isFinite(dur) || dur <= 0) {
      return { ok: false, status: 400, error: 'Invalid video duration.' };
    }
    if (dur > MAX_VIDEO_DURATION_SEC) {
      return { ok: false, status: 400, error: `Video clip exceeds the ${MAX_VIDEO_DURATION_SEC}-second limit.` };
    }
  }
  const cleanB64 = rawB64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    return { ok: false, status: 400, error: 'Invalid base64 encoding in video payload.' };
  }
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) {
    return { ok: false, status: 400, error: 'Video payload is empty.' };
  }
  if (buf.length > MAX_VIDEO_DECODED_BYTES) {
    return { ok: false, status: 413, error: 'Video clip exceeds the 12 MB upload limit.' };
  }
  return { ok: true, base64Data: cleanB64, mimeType: baseMime };
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/ogg',
]);
const MAX_AUDIO_DECODED_BYTES = 8 * 1024 * 1024; // 8 MB

function validateAudioPayload(
  body: any
):
  | { ok: true; base64Data: string; mimeType: string }
  | { ok: false; status: number; error: string } {
  const rawB64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const rawMime = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'audio/webm';
  const baseMime = rawMime.split(';')[0].trim();
  if (!rawB64) {
    return { ok: false, status: 400, error: 'audioBase64 is required.' };
  }
  if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported audio MIME type (${baseMime || 'unknown'}).`,
    };
  }
  const cleanB64 = rawB64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    return { ok: false, status: 400, error: 'Invalid base64 encoding in audio payload.' };
  }
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) {
    return { ok: false, status: 400, error: 'Audio payload is empty.' };
  }
  if (buf.length > MAX_AUDIO_DECODED_BYTES) {
    return { ok: false, status: 413, error: 'Audio clip exceeds the 8 MB upload limit.' };
  }
  return { ok: true, base64Data: cleanB64, mimeType: baseMime };
}

// Simple in-memory sliding-window rate limiter scoped per middleware instance
function rateLimit(maxPerMin = 120) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const ipCeilings = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rawClient = String(req.headers['x-bloomguard-client'] || '').trim().slice(0, 64);
    const key = rawClient ? `${ip}:${rawClient}` : ip;
    const now = Date.now();
    if (buckets.size > 1000) {
      for (const [k, v] of buckets.entries()) {
        if (now > v.resetAt) buckets.delete(k);
      }
    }
    if (ipCeilings.size > 1000) {
      for (const [k, v] of ipCeilings.entries()) {
        if (now > v.resetAt) ipCeilings.delete(k);
      }
    }

    const ipBucket = ipCeilings.get(ip);
    const ipCap = maxPerMin * 5;
    if (!ipBucket || now > ipBucket.resetAt) {
      ipCeilings.set(ip, { count: 1, resetAt: now + 60_000 });
    } else {
      ipBucket.count += 1;
      if (ipBucket.count > ipCap) {
        return res.status(429).json({ error: 'Too many requests from this network. Please slow down and try again shortly.' });
      }
    }

    const bucket = buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxPerMin) {
      return res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
    }
    return next();
  };
}

// Estimate leaf wetness duration conservatively from Open-Meteo hourly RH & rain
function estimateLeafWetnessHours(hourlyRh: number[], hourlyRain: number[]): number {
  let hours = 0;
  const len = Math.min(24, hourlyRh.length, hourlyRain.length);
  for (let i = 0; i < len; i++) {
    if ((hourlyRh[i] ?? 0) >= 88 || (hourlyRain[i] ?? 0) > 0.1) {
      hours += 1;
    }
  }
  return hours;
}

const weatherCache = new Map<string, { expiresAt: number; payload: any }>();

async function fetchOpenMeteoWeather(lat: number, lng: number) {
  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m` +
    `&hourly=temperature_2m,relative_humidity_2m,rain,wind_speed_10m,uv_index,et0_fao_evapotranspiration,soil_temperature_6cm,soil_moisture_0_to_7cm` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,uv_index_max,et0_fao_evapotranspiration` +
    `&past_days=7&forecast_days=3&timezone=auto`;

  const resp = await fetch(url, { signal: AbortSignal.timeout(2800) });
  if (!resp.ok) {
    throw new Error(`Open-Meteo returned HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as any;
  const current = data.current || {};
  const hourlyTime: string[] = data.hourly?.time || [];
  const hourlyTemp: number[] = data.hourly?.temperature_2m || [];
  const hourlyRh: number[] = data.hourly?.relative_humidity_2m || [];
  const hourlyRain: number[] = data.hourly?.rain || [];
  const hourlyWind: number[] = data.hourly?.wind_speed_10m || [];
  const hourlyUv: number[] = data.hourly?.uv_index || [];
  const hourlySoilTemp: number[] = data.hourly?.soil_temperature_6cm || [];
  const hourlySoilMoist: number[] = data.hourly?.soil_moisture_0_to_7cm || [];

  // Open-Meteo with past_days=7 & forecast_days=3 has ~168 past hours (7*24) followed by 72 forecast hours
  const pastEndIdx = Math.min(168, hourlyRh.length);
  const currentHourIdx = Math.max(0, pastEndIdx - 1);
  const recent24Rh = hourlyRh.slice(Math.max(0, pastEndIdx - 24), pastEndIdx);
  const recent24Rain = hourlyRain.slice(Math.max(0, pastEndIdx - 24), pastEndIdx);
  const estimatedLeafWetnessHours = estimateLeafWetnessHours(
    recent24Rh.length ? recent24Rh : hourlyRh.slice(0, 24),
    recent24Rain.length ? recent24Rain : hourlyRain.slice(0, 24)
  );

  // Upcoming 24h & 48h forecast windows
  const next24Temp = hourlyTemp.slice(pastEndIdx, pastEndIdx + 24).filter((v) => typeof v === 'number');
  const next24Rh = hourlyRh.slice(pastEndIdx, pastEndIdx + 24).filter((v) => typeof v === 'number');
  const next48Temp = hourlyTemp.slice(pastEndIdx, pastEndIdx + 48).filter((v) => typeof v === 'number');
  const next48Rh = hourlyRh.slice(pastEndIdx, pastEndIdx + 48).filter((v) => typeof v === 'number');
  const next48Rain = hourlyRain.slice(pastEndIdx, pastEndIdx + 48).filter((v) => typeof v === 'number');
  const next48Wind = hourlyWind.slice(pastEndIdx, pastEndIdx + 48).filter((v) => typeof v === 'number');

  const next24hMinTempC = next24Temp.length ? Math.min(...next24Temp) : current.temperature_2m ?? null;
  const next24hMaxTempC = next24Temp.length ? Math.max(...next24Temp) : current.temperature_2m ?? null;
  const next24hMaxRh = next24Rh.length ? Math.max(...next24Rh) : current.relative_humidity_2m ?? null;

  const next48hMaxTempC = next48Temp.length ? Math.max(...next48Temp) : next24hMaxTempC;
  const next48hMaxRh = next48Rh.length ? Math.max(...next48Rh) : next24hMaxRh;
  const next48hRainMm = next48Rain.length
    ? Number(next48Rain.reduce((acc, r) => acc + r, 0).toFixed(1))
    : current.rain ?? 0;
  const next48hMaxWindKmh = next48Wind.length ? Math.max(...next48Wind) : current.wind_speed_10m ?? null;

  const dailyDates: string[] = data.daily?.time || [];
  const dailyMax: number[] = data.daily?.temperature_2m_max || [];
  const dailyMin: number[] = data.daily?.temperature_2m_min || [];
  const dailyRain: number[] = data.daily?.precipitation_sum || [];
  const dailyUvMax: number[] = data.daily?.uv_index_max || [];
  const dailyEt0: number[] = data.daily?.et0_fao_evapotranspiration || [];

  const daily = dailyDates.map((date, idx) => ({
    date,
    tempMaxC: dailyMax[idx] ?? null,
    tempMinC: dailyMin[idx] ?? null,
    precipitationMm: dailyRain[idx] ?? 0,
    uvIndexMax: dailyUvMax[idx] ?? null,
    et0Mm: dailyEt0[idx] ?? null,
  }));

  const past7Rain = daily.slice(0, 7).reduce((acc, d) => acc + (d.precipitationMm || 0), 0);
  const last24Rain = daily[6]?.precipitationMm ?? (current.rain || 0);
  const todayDayIdx = Math.min(7, Math.max(0, daily.length - 1));
  const rawSoilMoist = hourlySoilMoist[currentHourIdx];

  // Past 72h physiological window (hours [pastEndIdx - 72, pastEndIdx))
  const past72StartIdx = Math.max(0, pastEndIdx - 72);
  const past72DayTemps: number[] = [];
  const past72NightTemps: number[] = [];
  const past72AllTemps: number[] = [];
  const past72RhVals: number[] = [];
  let past72RainSum = 0;
  const past72SoilVals: number[] = [];

  for (let i = past72StartIdx; i < pastEndIdx; i++) {
    const tempVal = hourlyTemp[i];
    const rhVal = hourlyRh[i];
    const rainVal = hourlyRain[i];
    const moistVal = hourlySoilMoist[i];
    const isoTime = hourlyTime[i] || '';
    const hourMatch = isoTime.match(/T(\d{2}):/);
    const hourNum = hourMatch ? Number(hourMatch[1]) : null;

    if (typeof tempVal === 'number' && Number.isFinite(tempVal)) {
      past72AllTemps.push(tempVal);
      if (hourNum !== null) {
        if (hourNum >= 6 && hourNum < 18) past72DayTemps.push(tempVal);
        else past72NightTemps.push(tempVal);
      }
    }
    if (typeof rhVal === 'number' && Number.isFinite(rhVal)) {
      past72RhVals.push(rhVal);
    }
    if (typeof rainVal === 'number' && Number.isFinite(rainVal)) {
      past72RainSum += rainVal;
    }
    if (typeof moistVal === 'number' && Number.isFinite(moistVal)) {
      past72SoilVals.push(moistVal * 100);
    }
  }

  const past72WetHours = estimateLeafWetnessHours(
    hourlyRh.slice(past72StartIdx, pastEndIdx),
    hourlyRain.slice(past72StartIdx, pastEndIdx)
  );

  const past72hSummary: Past72hWeatherSoilMetrics = {
    windowHours: 72,
    maxDayTempC: past72DayTemps.length
      ? Number(Math.max(...past72DayTemps).toFixed(1))
      : past72AllTemps.length
        ? Number(Math.max(...past72AllTemps).toFixed(1))
        : null,
    minNightTempC: past72NightTemps.length
      ? Number(Math.min(...past72NightTemps).toFixed(1))
      : past72AllTemps.length
        ? Number(Math.min(...past72AllTemps).toFixed(1))
        : null,
    minRhPct: past72RhVals.length ? Math.round(Math.min(...past72RhVals)) : null,
    maxRhPct: past72RhVals.length ? Math.round(Math.max(...past72RhVals)) : null,
    avgRhPct: past72RhVals.length
      ? Math.round(past72RhVals.reduce((a, b) => a + b, 0) / past72RhVals.length)
      : null,
    totalRainMm: Number(past72RainSum.toFixed(1)),
    avgSoilMoisturePct: past72SoilVals.length
      ? Number((past72SoilVals.reduce((a, b) => a + b, 0) / past72SoilVals.length).toFixed(1))
      : null,
    nasaRootZoneWetnessPct: null,
    leafWetnessHours: past72WetHours,
    source: 'Open-Meteo 72h Hourly Weather & Soil (0-7cm)',
  };

  const result = {
    source: 'Open-Meteo Live Weather API (Public)',
    fetchedAt: new Date().toISOString(),
    latitude: data.latitude ?? lat,
    longitude: data.longitude ?? lng,
    current: {
      temperatureC: current.temperature_2m ?? null,
      relativeHumidity: current.relative_humidity_2m ?? null,
      rainfallMm: last24Rain,
      windSpeedKmh: current.wind_speed_10m ?? null,
      uvIndex: typeof hourlyUv[currentHourIdx] === 'number' ? Number(hourlyUv[currentHourIdx].toFixed(1)) : null,
      soilTempC:
        typeof hourlySoilTemp[currentHourIdx] === 'number'
          ? Number(hourlySoilTemp[currentHourIdx].toFixed(1))
          : null,
      soilMoisturePct:
        typeof rawSoilMoist === 'number' ? Math.round(rawSoilMoist * 100) : null,
      estimatedLeafWetnessHours,
      leafWetnessEstimated: true,
    },
    past72hSummary,
    forecastSummary: {
      next24hMinTempC,
      next24hMaxTempC,
      next24hMaxRh,
      next48hMaxTempC,
      next48hMaxRh,
      next48hRainMm,
      next48hMaxWindKmh,
      todayEt0Mm: daily[todayDayIdx]?.et0Mm ?? null,
      todayUvMax: daily[todayDayIdx]?.uvIndexMax ?? null,
      next24hStartIso: hourlyTime[pastEndIdx] || null,
    },
    past7DayRainfallMm: Number(past7Rain.toFixed(1)),
    daily,
  };
  weatherCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000, payload: result });
  return result;
}

const historicalClimateCache = new Map<string, { expiresAt: number; summary: HistoricalClimateSummary }>();
const CLIMATE_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function fetchHistoricalClimateSummary(lat: number, lng: number): Promise<HistoricalClimateSummary> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = historicalClimateCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.summary;
  }

  const endDate = new Date(Date.now() - 5 * 86400 * 1000);
  const startDate = new Date(endDate.getTime() - 365 * 86400 * 1000);
  const startIso = startDate.toISOString().slice(0, 10);
  const endIso = endDate.toISOString().slice(0, 10);

  try {
    const archiveUrl =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
      `&start_date=${startIso}&end_date=${endIso}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean&timezone=auto`;

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean&past_days=7&forecast_days=7&timezone=auto`;

    const [archiveResp, forecastResp] = await Promise.all([
      fetch(archiveUrl, { signal: AbortSignal.timeout(3500) }),
      fetch(forecastUrl, { signal: AbortSignal.timeout(3000) }).catch(() => null),
    ]);

    if (!archiveResp.ok) {
      throw new Error(`Archive HTTP ${archiveResp.status}`);
    }

    const archiveData = (await archiveResp.json()) as any;
    const dates: string[] = archiveData.daily?.time || [];
    const maxTemps: Array<number | null> = archiveData.daily?.temperature_2m_max || [];
    const minTemps: Array<number | null> = archiveData.daily?.temperature_2m_min || [];
    const precip: Array<number | null> = archiveData.daily?.precipitation_sum || [];
    const rhMean: Array<number | null> = archiveData.daily?.relative_humidity_2m_mean || [];

    const buckets = Array.from({ length: 12 }, (_, idx) => ({
      monthIndex: idx,
      minSum: 0,
      maxSum: 0,
      rainSum: 0,
      rhSum: 0,
      rhCount: 0,
      tempCount: 0,
      frostDays: 0,
      heatStressDays: 0,
    }));

    for (let i = 0; i < dates.length; i++) {
      const monthIdx = Number(dates[i]?.slice(5, 7)) - 1;
      if (monthIdx < 0 || monthIdx > 11) continue;
      const b = buckets[monthIdx];
      const tMax = maxTemps[i];
      const tMin = minTemps[i];
      const rain = precip[i] ?? 0;
      const rh = rhMean[i];
      if (typeof tMax === 'number' && typeof tMin === 'number') {
        b.maxSum += tMax;
        b.minSum += tMin;
        b.tempCount += 1;
        if (tMin <= 4) b.frostDays += 1;
        if (tMax >= 35) b.heatStressDays += 1;
      }
      b.rainSum += typeof rain === 'number' ? rain : 0;
      if (typeof rh === 'number') {
        b.rhSum += rh;
        b.rhCount += 1;
      }
    }

    const fallbackNormals = buildRegionalBaselineClimate(lat, lng, 'partial').monthlyNormals;
    const monthlyNormals: MonthlyClimateNormal[] = buckets.map((b, idx) => {
      if (b.tempCount === 0) return fallbackNormals[idx];
      const avgTempMinC = Number((b.minSum / b.tempCount).toFixed(1));
      const avgTempMaxC = Number((b.maxSum / b.tempCount).toFixed(1));
      const avgTempMeanC = Number(((avgTempMinC + avgTempMaxC) / 2).toFixed(1));
      const avgHumidityPct = b.rhCount > 0 ? Math.round(b.rhSum / b.rhCount) : fallbackNormals[idx].avgHumidityPct;
      return {
        monthIndex: idx,
        monthLabel: CLIMATE_MONTH_NAMES[idx],
        avgTempMinC,
        avgTempMaxC,
        avgTempMeanC,
        totalRainfallMm: Number(b.rainSum.toFixed(1)),
        avgHumidityPct,
        frostDays: b.frostDays,
        heatStressDays: b.heatStressDays,
        sampleDays: b.tempCount,
      };
    });

    let recent7dAvgTempC: number | null = null;
    let recent7dTotalRainMm = 0;
    let recent7dAvgHumidityPct: number | null = null;
    let next7dForecast: ForecastDay[] = [];

    if (forecastResp && forecastResp.ok) {
      const fData = (await forecastResp.json()) as any;
      const fDates: string[] = fData.daily?.time || [];
      const fMax: Array<number | null> = fData.daily?.temperature_2m_max || [];
      const fMin: Array<number | null> = fData.daily?.temperature_2m_min || [];
      const fRain: Array<number | null> = fData.daily?.precipitation_sum || [];
      const fRh: Array<number | null> = fData.daily?.relative_humidity_2m_mean || [];

      const pastSliceCount = Math.min(7, fDates.length);
      let tempSum = 0;
      let tempN = 0;
      let rhSum = 0;
      let rhN = 0;
      for (let i = 0; i < pastSliceCount; i++) {
        if (typeof fMax[i] === 'number' && typeof fMin[i] === 'number') {
          tempSum += (fMax[i]! + fMin[i]!) / 2;
          tempN += 1;
        }
        recent7dTotalRainMm += fRain[i] ?? 0;
        if (typeof fRh[i] === 'number') {
          rhSum += fRh[i]!;
          rhN += 1;
        }
      }
      recent7dAvgTempC = tempN > 0 ? Number((tempSum / tempN).toFixed(1)) : null;
      recent7dTotalRainMm = Number(recent7dTotalRainMm.toFixed(1));
      recent7dAvgHumidityPct = rhN > 0 ? Math.round(rhSum / rhN) : null;

      next7dForecast = fDates.slice(pastSliceCount).map((d, offset) => {
        const idx = pastSliceCount + offset;
        return {
          date: d,
          tempMinC: fMin[idx] ?? null,
          tempMaxC: fMax[idx] ?? null,
          precipitationMm: Number((fRain[idx] ?? 0).toFixed(1)),
          relativeHumidityMean: fRh[idx] ?? null,
        };
      });
    }

    const summary: HistoricalClimateSummary = {
      source: 'Open-Meteo 365-Day Historical Archive & Forecast',
      isFallback: false,
      latitude: archiveData.latitude ?? lat,
      longitude: archiveData.longitude ?? lng,
      periodStart: startIso,
      periodEnd: endIso,
      fetchedAt: new Date().toISOString(),
      monthlyNormals,
      recent7dAvgTempC,
      recent7dTotalRainMm,
      recent7dAvgHumidityPct,
      next7dForecast,
    };

    historicalClimateCache.set(key, { expiresAt: Date.now() + 30 * 60_000, summary });
    return summary;
  } catch (err: any) {
    return buildRegionalBaselineClimate(lat, lng, err?.message || 'Historical API unreachable');
  }
}

export function evaluateRealtimeWeatherAlerts(
  weather: Awaited<ReturnType<typeof fetchOpenMeteoWeather>>,
  thresholds: {
    frostThresholdC?: number;
    humidityThresholdPct?: number;
    soilMoistureMinPct?: number;
    soilMoistureMaxPct?: number;
    sensorSoilMoisturePct?: number | null;
  } = {}
) {
  const frostLimit = thresholds.frostThresholdC ?? 4;
  const rhLimit = thresholds.humidityThresholdPct ?? 85;
  const soilMinLimit = thresholds.soilMoistureMinPct ?? 20;
  const soilMaxLimit = thresholds.soilMoistureMaxPct ?? 45;
  const alerts: Array<{
    id: string;
    type: 'frost' | 'high_humidity' | 'heat_stress' | 'soil_moisture_low' | 'soil_moisture_high';
    severity: 'warning' | 'watch';
    title: string;
    message: string;
    triggeredValue: string;
    forecastWindow: string;
    recommendedAction: string;
  }> = [];

  const curTemp = weather.current.temperatureC;
  const min24Temp = weather.forecastSummary?.next24hMinTempC;
  const lowestTemp =
    typeof curTemp === 'number' && typeof min24Temp === 'number'
      ? Math.min(curTemp, min24Temp)
      : curTemp ?? min24Temp;

  if (typeof lowestTemp === 'number' && lowestTemp <= frostLimit) {
    const isCritical = lowestTemp <= 2;
    alerts.push({
      id: `frost_${lowestTemp}`,
      type: 'frost',
      severity: isCritical ? 'warning' : 'watch',
      title: isCritical ? 'Frost Risk Warning (<= 2°C)' : `Cold / Frost Watch (<= ${frostLimit}°C)`,
      message: `Local temperature is ${curTemp ?? '—'}°C now and forecast to dip to ${lowestTemp.toFixed(1)}°C within 24 hours, which can injure open blossoms and flower buds.`,
      triggeredValue: `${lowestTemp.toFixed(1)}°C`,
      forecastWindow: typeof curTemp === 'number' && curTemp <= frostLimit ? 'Current & Next 24h' : 'Next 24h Forecast',
      recommendedAction:
        'Cover sensitive nursery/flower beds before dusk or provide light evening root-zone irrigation where locally advised.',
    });
  }

  const curRh = weather.current.relativeHumidity;
  const max24Rh = weather.forecastSummary?.next24hMaxRh;
  const peakRh =
    typeof curRh === 'number' && typeof max24Rh === 'number'
      ? Math.max(curRh, max24Rh)
      : curRh ?? max24Rh;

  if (typeof peakRh === 'number' && peakRh >= rhLimit) {
    const isCritical = typeof curRh === 'number' && curRh >= rhLimit;
    alerts.push({
      id: `humidity_${peakRh}`,
      type: 'high_humidity',
      severity: isCritical ? 'warning' : 'watch',
      title: isCritical ? `High Humidity Risk Active (>= ${rhLimit}% RH)` : `High Humidity Forecast Watch (>= ${rhLimit}% RH)`,
      message: `Relative humidity is ${curRh ?? '—'}% now (24h peak ${peakRh}% RH; ~${weather.current.estimatedLeafWetnessHours}h estimated surface moisture), increasing petal blight & fungal spore risk.`,
      triggeredValue: `${peakRh}% RH`,
      forecastWindow: isCritical ? 'Active Now' : 'Next 24h Forecast',
      recommendedAction:
        'Avoid late-afternoon overhead watering, improve airflow between rows, and inspect morning blossoms for water-soaked petal spots.',
    });
  }

  if (typeof curTemp === 'number' && curTemp >= 35) {
    alerts.push({
      id: `heat_${curTemp}`,
      type: 'heat_stress',
      severity: 'watch',
      title: 'High Heat Blossom-Drop Watch (>= 35°C)',
      message: `Current temperature (${curTemp}°C) can reduce pollen viability and trigger physiological flower drop.`,
      triggeredValue: `${curTemp}°C`,
      forecastWindow: 'Active Now',
      recommendedAction: 'Maintain steady morning drip moisture and inspect buds for heat-induced shedding.',
    });
  }

  const liveSoilPct =
    typeof thresholds.sensorSoilMoisturePct === 'number' && Number.isFinite(thresholds.sensorSoilMoisturePct)
      ? thresholds.sensorSoilMoisturePct
      : typeof (weather.current as any)?.soilMoisturePct === 'number' &&
          Number.isFinite((weather.current as any).soilMoisturePct)
        ? Number((weather.current as any).soilMoisturePct)
        : typeof (weather as any).past72hSummary?.avgSoilMoisturePct === 'number' &&
            Number.isFinite((weather as any).past72hSummary.avgSoilMoisturePct)
          ? Number((weather as any).past72hSummary.avgSoilMoisturePct)
          : null;

  if (liveSoilPct !== null) {
    if (liveSoilPct < soilMinLimit) {
      const severeDry = liveSoilPct <= Math.max(10, soilMinLimit - 5);
      alerts.push({
        id: `soil_low_${Math.round(liveSoilPct)}`,
        type: 'soil_moisture_low',
        severity: severeDry ? 'warning' : 'watch',
        title: severeDry
          ? `Dry Soil — Irrigate Now (${liveSoilPct}% < ${soilMinLimit}%)`
          : `Low Soil Moisture Watch (${liveSoilPct}% < ${soilMinLimit}%)`,
        message: `Root-zone soil moisture (${liveSoilPct}%) is below your irrigation threshold (${soilMinLimit}%). Moisture stress during flowering accelerates bud and blossom drop.`,
        triggeredValue: `${liveSoilPct}% VWC`,
        forecastWindow: 'Active Root-Zone Reading',
        recommendedAction:
          'Run targeted morning root-zone / drip irrigation to bring moisture back into the optimal band without wetting open flowers.',
      });
    } else if (liveSoilPct > soilMaxLimit) {
      const severeWet = liveSoilPct >= soilMaxLimit + 8;
      alerts.push({
        id: `soil_high_${Math.round(liveSoilPct)}`,
        type: 'soil_moisture_high',
        severity: severeWet ? 'warning' : 'watch',
        title: severeWet
          ? `Waterlogging Risk — Pause Irrigation (${liveSoilPct}% > ${soilMaxLimit}%)`
          : `High Soil Wetness Watch (${liveSoilPct}% > ${soilMaxLimit}%)`,
        message: `Soil moisture (${liveSoilPct}%) exceeds your upper drainage limit (${soilMaxLimit}%). Excess root-zone water reduces oxygen and triggers flower shedding and root rot.`,
        triggeredValue: `${liveSoilPct}% VWC`,
        forecastWindow: 'Active Root-Zone Reading',
        recommendedAction:
          'Pause scheduled irrigation, check furrow/bed drainage channels, and allow topsoil aeration before next watering.',
      });
    }
  }

  return alerts;
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatPlantDocPriors(
  pred: PlantDocInferenceResult | null,
  pathogenPred?: PathogenClassificationResult | null
): string | undefined {
  const parts: string[] = [];
  if (pred) {
    const candidatePool =
      pred.cropFilteredMatches.length > 0 ? pred.cropFilteredMatches : pred.topMatches;
    const formatted = candidatePool
      .slice(0, 3)
      .map((m) => `${m.diseaseName} [${m.crop}] (${m.probabilityPct}%)`)
      .join('; ');
    if (formatted) {
      parts.push(`General PlantDoc (${pred.trainSamples} imgs): ${formatted}`);
    }
  }
  if (pathogenPred) {
    const pool =
      pathogenPred.cropFilteredMatches.length > 0
        ? pathogenPred.cropFilteredMatches
        : pathogenPred.topMatches;
    const topStr = pool
      .slice(0, 3)
      .map((m) => `${m.diseaseName} [${m.infectionType.replace(/_/g, ' ')}] (${m.probabilityPct}%)`)
      .join('; ');
    parts.push(
      `Specialized Fungal/Bacterial Classifier (Fungal ${pathogenPred.groupProbabilities.fungalPct}%, Bacterial ${pathogenPred.groupProbabilities.bacterialPct}%, Healthy ${pathogenPred.groupProbabilities.healthyPct}%): ${topStr}`
    );
  }
  return parts.length > 0 ? parts.join(' | ') : undefined;
}

function resolveCropAndTaxonomy(input: {
  rawSuggested?: string;
  botanicalName?: string;
  genus?: string | null;
  family?: string | null;
  fallbackCropName?: string;
}) {
  let cleanSuggested = String(input.rawSuggested || '').trim();
  let extractedLatin = String(input.botanicalName || '').trim();

  // Handle "Apple (Malus domestica)" or "Marigold — Tagetes erecta"
  const parenMatch = cleanSuggested.match(/^(.+?)\s*\(([A-Z][a-z]+(?:\s+[a-z\-x]+)+)\)\s*$/);
  if (parenMatch) {
    cleanSuggested = parenMatch[1].trim();
    if (!extractedLatin) extractedLatin = parenMatch[2].trim();
  } else {
    const dashMatch = cleanSuggested.match(/^(.+?)\s*[—–-]\s*([A-Z][a-z]+(?:\s+[a-z\-x]+)+)\s*$/);
    if (dashMatch) {
      cleanSuggested = dashMatch[1].trim();
      if (!extractedLatin) extractedLatin = dashMatch[2].trim();
    }
  }

  const lowerCrop = cleanSuggested.toLowerCase();
  const lowerLatin = extractedLatin.toLowerCase();

  const matched =
    CROP_REGISTRY.find(
      (c) =>
        (lowerCrop && (c.nameEn.toLowerCase() === lowerCrop || c.id === lowerCrop)) ||
        (lowerLatin && c.botanicalName.toLowerCase() === lowerLatin)
    ) ||
    CROP_REGISTRY.find(
      (c) =>
        lowerCrop.length >= 3 &&
        (c.nameEn.toLowerCase().includes(lowerCrop) || lowerCrop.includes(c.nameEn.toLowerCase()) || lowerCrop.includes(c.id))
    ) ||
    null;

  const lineage =
    (extractedLatin ? getTaxonomicLineage(extractedLatin) : null) ||
    (matched?.botanicalName ? getTaxonomicLineage(matched.botanicalName) : null) ||
    (cleanSuggested ? getTaxonomicLineage(cleanSuggested) : null);

  const cropName = matched ? matched.nameEn : cleanSuggested || input.fallbackCropName || 'Unknown';
  const botanicalName = extractedLatin || matched?.botanicalName || lineage?.taxon.scientificName || '';
  const cleanGenus = String(input.genus || '').trim() || lineage?.genus?.scientificName || (botanicalName ? botanicalName.split(/\s+/)[0] : '');
  const cleanFamily = String(input.family || '').trim() || lineage?.family?.scientificName || '';

  const taxonomy =
    lineage || botanicalName || cleanGenus || cleanFamily
      ? {
          taxonID: lineage?.taxon.taxonID || null,
          scientificName: lineage?.taxon.scientificName || botanicalName || cropName,
          commonName: lineage?.taxon.vernacularName || cropName,
          genus: cleanGenus || null,
          family: cleanFamily || null,
          wikipediaUrl: lineage?.taxon.wikipediaUrl || null,
        }
      : null;

  return {
    cropName,
    matchedRegistryCrop: matched ? matched.nameEn : null,
    matchedProfile: matched,
    botanicalName,
    taxonomy,
  };
}

export async function processObservationPipeline(params: {
  userId: number;
  userUid: string;
  body: any;
}) {
  const { userId, userUid, body } = params;
  const clientUuid = String(body.clientUuid || `obs_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const rawCropInput = String(body.crop || '').trim();
  const shouldAutoDetectCrop =
    Boolean(body.autoDetectCrop) ||
    !rawCropInput ||
    ['auto', 'auto_detect', 'unknown', 'field crop', 'unspecified'].includes(rawCropInput.toLowerCase());
  let cropName = rawCropInput || 'Unknown';
  let cropProfile = getCropProfile(cropName);
  const rawGrowthStageInput = String(body.growthStage || '').trim();
  let growthStage = rawGrowthStageInput && rawGrowthStageInput.toLowerCase() !== 'auto'
    ? rawGrowthStageInput
    : cropProfile.stages[0]?.id || 'flowering';
  const notes = String(body.notes || '').slice(0, 2000);
  const consentForCommunity = Boolean(body.consentForCommunity);
  const lightingCondition = String(body.lightingCondition || 'natural_daylight');
  const cameraType = String(body.cameraType || 'mobile_web');
  let plotId: number | null = body.plotId ? parsePositiveInt(body.plotId) : null;
  let plantId: number | null = body.plantId ? parsePositiveInt(body.plantId) : null;

  if (body.plotId !== undefined && body.plotId !== null && body.plotId !== '' && plotId === null) {
    const err: any = new Error('Invalid plotId.');
    err.statusCode = 400;
    throw err;
  }

  let districtHint: string | null = typeof body.district === 'string' ? body.district : null;
  let stateHint: string | null = typeof body.state === 'string' ? body.state : null;
  if (plotId) {
    const plot = await store.getPlot(plotId, userId);
    if (!plot) {
      if (body.syncStatus === 'waiting_for_internet') {
        plotId = null;
        plantId = null;
      } else {
        const err: any = new Error('Plot not found for current user.');
        err.statusCode = 404;
        throw err;
      }
    } else {
      if (!districtHint || !stateHint) {
        const userFarms = await store.listFarms(userId).catch(() => []);
        const farm = userFarms.find((f: any) => f.id === plot.farmId);
        if (farm) {
          districtHint = districtHint || farm.district || null;
          stateHint = stateHint || farm.state || null;
        }
      }
      if (!plantId && body.plantCode) {
        const plant = await store.createOrGetPlant(
          userId,
          plotId,
          String(body.plantCode),
          String(body.clusterCode || 'C1'),
          ''
        );
        plantId = plant.id;
      }
    }
  }

  const imageCheck = validateImagePayload(body, false);
  if (!imageCheck.ok) {
    const err: any = new Error(imageCheck.error);
    err.statusCode = imageCheck.status;
    throw err;
  }
  const { base64Data, mimeType, imageDataUrl, buffer: validatedBuf } = imageCheck;

  const clientQualityScore = typeof body.clientQualityScore === 'number' ? body.clientQualityScore : 1;
  const clientQualityIssues: string[] = Array.isArray(body.clientQualityIssues) ? body.clientQualityIssues : [];
  const clientQualityFailed = clientQualityScore < 0.35 || Boolean(body.clientQualityRejected);
  const preferredLanguage = typeof body.language === 'string' && LANGUAGE_CODES.has(body.language) ? body.language : 'en';

  const hasCoords = typeof body.latitude === 'number' && typeof body.longitude === 'number';
  const imgBuf = validatedBuf && !clientQualityFailed ? validatedBuf : null;

  let autoDetectedCropInfo: {
    cropName: string;
    botanicalName: string;
    taxonomy: ReturnType<typeof resolveCropAndTaxonomy>['taxonomy'];
    plantPart: string;
    confidence: number;
    detectedBy: string;
    visualCue?: string;
    alternatives?: Array<{ crop: string; confidence: number }>;
  } | null = null;
  let cachedPlantdocNoHint: PlantDocInferenceResult | null = null;
  let cachedPathogenNoHint: PathogenClassificationResult | null = null;
  let plantnetRes: PlantNetIdentifyResult | null = null;
  const plantnetHintOrgan = mapBloomGuardPartToPlantNetOrgan(typeof body.plantPart === 'string' ? body.plantPart : undefined);
  const plantnetPromise: Promise<PlantNetIdentifyResult | null> =
    !clientQualityFailed && imgBuf && hasPlantNetApiKey()
      ? identifyWithPlantNet({
          imageBuffer: imgBuf,
          organ: plantnetHintOrgan,
          language: preferredLanguage,
          topK: 5,
        }).catch(() => null)
      : Promise.resolve(null);

  if (shouldAutoDetectCrop && !clientQualityFailed && base64Data) {
    const [spRes, pdRes, pathRes, pnRes] = imgBuf
      ? await Promise.all([
          predictSpeciesWithDetectionPipeline({ imageBuffer: imgBuf, topK: 5, predictMode: 'classifyUsingDetect' }).catch(() => null),
          predictPlantDocFromBuffer({ imageBuffer: imgBuf }).catch(() => null),
          classifyFungalBacterialFromBuffer({ imageBuffer: imgBuf }).catch(() => null),
          plantnetPromise,
        ])
      : [null, null, null, null];
    cachedPlantdocNoHint = pdRes;
    cachedPathogenNoHint = pathRes;
    plantnetRes = pnRes;

    const availableCrops = CROP_REGISTRY.map((c) => c.nameEn);
    const priors = spRes?.subjectType === 'flower' ? undefined : formatPlantDocPriors(pdRes, pathRes);
    let aiCropRes: { modelUsed: string; result: any } | null = null;

    if (hasGeminiApiKey()) {
      try {
        aiCropRes = await Promise.race([
          identifyCropFromImage({
            imageBase64: base64Data,
            mimeType,
            availableCrops,
            plantdocPriors: priors,
            language: preferredLanguage,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Auto crop ID timed out')), 12_000)),
        ]);
      } catch {
        aiCropRes = null;
      }
    }
    if (!aiCropRes && getGemma4EndpointConfig()) {
      try {
        aiCropRes = await identifyCropWithGemma4Local({
          imageBase64: base64Data,
          mimeType,
          availableCrops,
          plantdocPriors: priors,
          language: preferredLanguage,
        });
      } catch {
        aiCropRes = null;
      }
    }

    const topPn = plantnetRes?.isPlant && plantnetRes.results.length > 0 ? plantnetRes.results[0] : null;
    const pnOrganPart = mapPlantNetOrganToBloomGuardPart(plantnetRes?.predictedOrgans?.[0]?.organ);

    if (aiCropRes?.result?.isPlant) {
      const r = aiCropRes.result;
      const aiGenericOrUnknown = !r.suggestedCrop || /^(unknown|field crop|ornamental flower|other)$/i.test(String(r.suggestedCrop).trim());
      const resolved = resolveCropAndTaxonomy({
        rawSuggested: aiGenericOrUnknown && topPn ? (topPn.commonNames[0] || topPn.scientificNameWithoutAuthor) : r.suggestedCrop,
        botanicalName: r.botanicalName || (topPn && topPn.score >= 0.25 ? topPn.scientificNameWithoutAuthor : ''),
        genus: r.genus || (topPn && topPn.score >= 0.25 ? topPn.genus : null),
        family: r.family || (topPn && topPn.score >= 0.25 ? topPn.family : null),
      });
      cropName = resolved.cropName;
      cropProfile = getCropProfile(cropName);
      if (!rawGrowthStageInput || rawGrowthStageInput.toLowerCase() === 'auto') {
        const sugStage = String(r.suggestedGrowthStage || '');
        if (['seedling', 'vegetative', 'bud_initiation', 'flowering', 'fruit_set', 'maturity'].includes(sugStage)) {
          growthStage = sugStage;
        }
      }
      const aiAlts = Array.isArray(r.alternatives) ? r.alternatives.slice(0, 3) : [];
      const pnAlts =
        plantnetRes?.results
          .slice(0, 3)
          .map((m) => ({ crop: m.commonNames[0] || m.scientificNameWithoutAuthor, confidence: m.score })) || [];
      autoDetectedCropInfo = {
        cropName: resolved.cropName,
        botanicalName: resolved.botanicalName,
        taxonomy: resolved.taxonomy,
        plantPart: String(r.plantPart || pnOrganPart || spRes?.plantPart || 'whole_plant'),
        confidence: Math.max(0, Math.min(1, Number(r.confidence || topPn?.score || 0.75))),
        detectedBy: topPn ? `${aiCropRes.modelUsed} + ${plantnetRes?.modelVersion || 'plantnet-v2'}` : aiCropRes.modelUsed,
        visualCue: String(r.visualCue || ''),
        alternatives: aiAlts.length > 0 ? aiAlts : pnAlts,
      };
    } else if (aiCropRes?.result && aiCropRes.result.isPlant === false && !(topPn && topPn.score >= 0.55)) {
      cropName = 'Unknown';
      cropProfile = getCropProfile('Field Crop');
      autoDetectedCropInfo = {
        cropName: 'Unknown',
        botanicalName: '',
        taxonomy: null,
        plantPart: 'non_plant',
        confidence: 0,
        detectedBy: aiCropRes.modelUsed,
        visualCue: String(aiCropRes.result.visualCue || 'No plant or crop subject detected in frame.'),
        alternatives: [],
      };
    } else if (topPn) {
      const pnCommon = topPn.commonNames[0] || topPn.scientificNameWithoutAuthor;
      const resolved = resolveCropAndTaxonomy({
        rawSuggested: pnCommon,
        botanicalName: topPn.scientificNameWithoutAuthor,
        genus: topPn.genus,
        family: topPn.family,
      });
      cropName = resolved.cropName;
      cropProfile = getCropProfile(cropName);
      const inferredPart = pnOrganPart || spRes?.plantPart || 'whole_plant';
      if (!rawGrowthStageInput || rawGrowthStageInput.toLowerCase() === 'auto') {
        growthStage = inferredPart === 'open_blossom' ? 'flowering' : inferredPart === 'fruit' ? 'fruit_set' : 'vegetative';
      }
      autoDetectedCropInfo = {
        cropName: resolved.cropName,
        botanicalName: resolved.botanicalName || topPn.scientificNameWithoutAuthor,
        taxonomy: resolved.taxonomy,
        plantPart: inferredPart,
        confidence: Math.max(0.4, Math.min(0.96, topPn.score)),
        detectedBy: plantnetRes?.modelVersion || 'plantnet-v2',
        visualCue: `Botanical match via Pl@ntNet: ${resolved.cropName} (${topPn.scientificNameWithoutAuthor}${topPn.family ? `, family ${topPn.family}` : ''}).`,
        alternatives: (plantnetRes?.results || [])
          .slice(1, 4)
          .map((m) => ({ crop: m.commonNames[0] || m.scientificNameWithoutAuthor, confidence: m.score })),
      };
    } else if (spRes && !spRes.isPlant) {
      cropName = 'Unknown';
      cropProfile = getCropProfile('Field Crop');
      autoDetectedCropInfo = {
        cropName: 'Unknown',
        botanicalName: '',
        taxonomy: null,
        plantPart: 'non_plant',
        confidence: 0,
        detectedBy: 'bloomguard-species-ood-gate-v1',
        visualCue: spRes.oodRejectionReason || 'No plant or flower tissue detected in frame.',
        alternatives: [],
      };
    } else if (imgBuf) {
      // Cloud vision unavailable and Pl@ntNet unavailable/unmatched:
      // NEVER fabricate "Tomato" from 13-class PlantDoc or "Marigold" from color alone.
      const pre = await preprocessImageBuffer(imgBuf).catch(() => null);
      const isFlowerSubject = Boolean(spRes?.subjectType === 'flower' || (pre && pre.metrics.floralPetalPct >= 0.12));
      const leafAlts = !isFlowerSubject && pdRes
        ? selectBestLeafCropFromPlantDoc(pdRes).alternatives.map((a) => ({
            crop: `${a.crop} (unconfirmed leaf match)`,
            confidence: Number(Math.min(0.32, a.confidence * 0.5).toFixed(2)),
          }))
        : [];
      cropName = 'Species identification inconclusive';
      cropProfile = getCropProfile('Field Crop');
      if (!rawGrowthStageInput || rawGrowthStageInput.toLowerCase() === 'auto') {
        growthStage = isFlowerSubject ? 'flowering' : 'vegetative';
      }
      autoDetectedCropInfo = {
        cropName: 'Species identification inconclusive',
        botanicalName: '',
        taxonomy: null,
        plantPart: isFlowerSubject ? spRes?.plantPart || 'open_blossom' : 'leaf',
        confidence: 0,
        detectedBy: 'bloomguard-botanical-gate-v2',
        visualCue: isFlowerSubject
          ? 'Flowering plant structure detected, but species identification could not be confirmed from this photo.'
          : 'Plant foliage detected, but species identification could not be confirmed from this photo.',
        alternatives: leafAlts,
      };
    }
  }

  // Only invoke PlantDoc leaf models upfront if crop is in the 13 PlantDoc leaf species
  const canRunLeafPriors = Boolean(imgBuf && cropProfile.plantDocLeafSupported);

  const [weatherRes, userObsList, models, initialPlantdocPred, initialPathogenPred, resolvedPlantnet] = await Promise.all([
    hasCoords ? fetchOpenMeteoWeather(body.latitude, body.longitude).catch(() => null) : Promise.resolve(null),
    plantId ? store.listObservations(userId).catch(() => []) : Promise.resolve([]),
    store.listModels(),
    canRunLeafPriors && imgBuf
      ? predictPlantDocFromBuffer({ imageBuffer: imgBuf, cropHint: cropProfile.nameEn }).catch(() => cachedPlantdocNoHint)
      : Promise.resolve(cachedPlantdocNoHint),
    canRunLeafPriors && imgBuf
      ? classifyFungalBacterialFromBuffer({ imageBuffer: imgBuf, cropHint: cropProfile.nameEn }).catch(() => cachedPathogenNoHint)
      : Promise.resolve(cachedPathogenNoHint),
    plantnetRes ? Promise.resolve(plantnetRes) : plantnetPromise,
  ]);
  plantnetRes = resolvedPlantnet;

  let weatherSummary = hasCoords ? 'Weather API unreachable; visual assessment only' : 'Weather data unavailable';
  let weatherSnapshot: any = null;
  let fullWeatherPayload: Awaited<ReturnType<typeof fetchOpenMeteoWeather>> | null = weatherRes;
  let envContext: any = evaluateEnvironmentalContext(cropProfile.nameEn, growthStage, null);
  let past72hForRulebook: Past72hWeatherSoilMetrics | null = weatherRes?.past72hSummary || null;
  if (hasCoords && past72hForRulebook && past72hForRulebook.avgSoilMoisturePct == null) {
    const nasaBackup = await fetchNasaPowerAgroClim(body.latitude, body.longitude).catch(() => null);
    if (nasaBackup && nasaBackup.avgRootZoneSoilWetnessPct !== null) {
      past72hForRulebook = {
        ...past72hForRulebook,
        nasaRootZoneWetnessPct: nasaBackup.avgRootZoneSoilWetnessPct,
      };
    }
  }
  const physiologicalRulebook = evaluatePhysiologicalFlowerDropRisk({
    cropName: cropProfile.nameEn,
    growthStage,
    past72h: past72hForRulebook,
    districtHint,
    stateHint,
  });

  if (weatherRes) {
    weatherSnapshot = weatherRes.current;
    envContext = evaluateEnvironmentalContext(cropProfile.nameEn, growthStage, weatherRes.current);
    weatherSummary = `Temp ${weatherRes.current.temperatureC}°C (72h day peak ${past72hForRulebook?.maxDayTempC ?? '—'}°C, night min ${past72hForRulebook?.minNightTempC ?? '—'}°C), RH ${weatherRes.current.relativeHumidity}% (72h range ${past72hForRulebook?.minRhPct ?? '—'}–${past72hForRulebook?.maxRhPct ?? '—'}%), Wind ${weatherRes.current.windSpeedKmh ?? '—'} km/h, Rain 24h ${weatherRes.current.rainfallMm}mm (72h ${past72hForRulebook?.totalRainMm ?? 0}mm), Est. leaf wetness ${weatherRes.current.estimatedLeafWetnessHours}h. Rulebook: ${physiologicalRulebook.diagnosticGuidanceBeforeFungicideEn}`;
  } else if (physiologicalRulebook.triggeredThresholds.length > 0) {
    weatherSummary = `${weatherSummary}. ${physiologicalRulebook.diagnosticGuidanceBeforeFungicideEn}`;
  }
  const weatherAdvisory = evaluateScanWeatherAdvisory({
    crop: cropProfile.nameEn,
    growthStage,
    weather: fullWeatherPayload,
  });

  // Previous longitudinal context if plantId exists
  let previousObsSummary = 'First observation for this plant/cluster.';
  if (plantId && userObsList.length > 0) {
    const prev = userObsList.find((o: any) => o.plantId === plantId);
    if (prev) {
      previousObsSummary = `Previous capture on ${String(prev.capturedAt).slice(0, 10)}: visualCondition=${prev.visualCondition}, confidence=${prev.confidence}`;
    }
  }

  // Check active model availability
  const activeModel = models.find((m: any) => m.isActive) || models[0];
  const anyAvailableModel = models.some((m: any) => m.isAvailable);
  const checkpointUnavailable = !activeModel?.isAvailable && !anyAvailableModel;

  let visualCondition = 'uncertain';
  let plantPart =
    autoDetectedCropInfo?.plantPart ||
    (typeof body.plantPart === 'string' && body.plantPart ? body.plantPart : '') ||
    (growthStage === 'flowering' || growthStage === 'bud_initiation' ? 'open_blossom' : 'leaf');
  let detectedProblemName = '';
  let problemCategory = 'uncertain';
  let severityLevel = 'none';
  let affectedAreaEstimate = '';
  let economicThreshold = '';
  let calibratedConfidence = 0;
  let visualSymptomsSeen = '';
  let immediateAction = '';
  let organicOption = '';
  let chemicalOption = '';
  let isBlurryOrUnclear = false;
  let undersideShotNeeded = false;
  let differentialDiagnoses: DifferentialDiagnosisItem[] = [];
  let uncertaintyReason = '';
  let imageQualityScore = clientQualityScore;
  let imageQualityIssues = [...clientQualityIssues];
  let boundingRegion: any = null;
  let modelVersion = activeModel?.version || 'unavailable';
  let evidenceObservations: string[] = [];
  let realWorldRemedies: string[] = [];
  let culturalOrganicActions: string[] = [];
  let chemicalControlGuardrails: Partial<ChemicalControlGuardrails> | null = null;
  let plainExplanationEn = '';
  let plainExplanationKn = '';
  let plainExplanationLocal = '';
  let retakeInstructions = '';
  let rawDiagnosisCategory = '';
  let rawFlowerDropRiskLevel = '';
  let qualityOk = !clientQualityFailed;
  let aiWarning: string | null = null;
  let geminiUsed = false;
  let geminiModelUsed: string | null = null;
  let plantdocPred: PlantDocInferenceResult | null = null;
  let pathogenPred: PathogenClassificationResult | null = null;
  let leafApplicability = isPlantDocApplicable({
    cropProfile,
    plantPart,
    growthStage,
    isBlurryOrUnclear: clientQualityFailed,
  });

  if (clientQualityFailed) {
    visualCondition = 'uncertain';
    detectedProblemName = 'Image Quality Retake Needed';
    isBlurryOrUnclear = true;
    calibratedConfidence = 0;
    uncertaintyReason = `Photo too blurry or dark (${clientQualityIssues.join(', ') || 'low clarity'}) — move 15 cm closer, tap to focus, and retake.`;
    visualSymptomsSeen = uncertaintyReason;
    immediateAction = 'Move 15 cm closer in clear daylight, tap to lock focus, and retake.';
    plainExplanationEn = uncertaintyReason;
    plainExplanationKn = 'ಫೋಟೋ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲದ ಕಾರಣ ವಿಶ್ಲೇಷಣೆ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಉತ್ತಮ ಬೆಳಕಿನಲ್ಲಿ ಮತ್ತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ.';
    plainExplanationLocal = plainExplanationEn;
    retakeInstructions = 'Photo too blurry to give an accurate reading—move 15 cm closer and tap to focus.';
    modelVersion = 'quality-gate-rejected';
  } else if (checkpointUnavailable) {
    visualCondition = 'uncertain';
    detectedProblemName = 'Model Checkpoint Unavailable';
    calibratedConfidence = 0;
    modelVersion = 'unavailable';
    uncertaintyReason = 'Model checkpoint is currently unavailable. Observation saved safely for field tracking or agronomist review.';
    plainExplanationEn = uncertaintyReason;
    plainExplanationKn = 'AI ಮಾದರಿ ಸದ್ಯಕ್ಕೆ ಲಭ್ಯವಿಲ್ಲ. ನಿಮ್ಮ ವೀಕ್ಷಣೆಯನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಲಾಗಿದೆ.';
    plainExplanationLocal = plainExplanationEn;
  } else if (!base64Data) {
    visualCondition = 'uncertain';
    detectedProblemName = 'Field Log Only (No Photo)';
    calibratedConfidence = 0;
    uncertaintyReason = 'No image payload attached; observation logged with field metadata only.';
    plainExplanationEn = uncertaintyReason;
    plainExplanationKn = 'ಚಿತ್ರ ಲಗತ್ತಿಸಲಾಗಿಲ್ಲ; ಕ್ಷೇತ್ರ ಮಾಹಿತಿ ಮಾತ್ರ ದಾಖಲಾಗಿದೆ.';
    plainExplanationLocal = plainExplanationEn;
  } else if (autoDetectedCropInfo?.plantPart === 'non_plant') {
    visualCondition = 'uncertain';
    detectedProblemName = 'No Plant / Crop Detected';
    problemCategory = 'uncertain';
    severityLevel = 'none';
    calibratedConfidence = 0;
    modelVersion = autoDetectedCropInfo.detectedBy || 'bloomguard-species-ood-gate-v1';
    uncertaintyReason =
      autoDetectedCropInfo.visualCue ||
      'No plant leaf, stem, flower, or fruit tissue detected in this photo. Please frame a crop plant closely and retake.';
    visualSymptomsSeen = uncertaintyReason;
    immediateAction = 'Point the camera 15–20 cm from a crop leaf, flower, bud, or fruit in clear daylight and retake.';
    retakeInstructions = immediateAction;
    plainExplanationEn = uncertaintyReason;
    plainExplanationKn = 'ಈ ಫೋಟೋದಲ್ಲಿ ಯಾವುದೇ ಬೆಳೆ ಅಥವಾ ಹೂವಿನ ಭಾಗ ಕಂಡುಬಂದಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೆಳೆಯ ಎಲೆ ಅಥವಾ ಹೂವಿನ ಹತ್ತಿರದ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.';
    plainExplanationLocal =
      preferredLanguage === 'kn'
        ? plainExplanationKn
        : preferredLanguage === 'en'
          ? plainExplanationEn
          : (await translateTextFree(plainExplanationEn, preferredLanguage)) || plainExplanationEn;
  } else {
    try {
      const timeoutMs = 24_000;
      const priorsText = leafApplicability.applicable
        ? formatPlantDocPriors(initialPlantdocPred, initialPathogenPred)
        : undefined;

      let aiRes: { modelUsed: string; result: any } | null = null;
      if (hasGeminiApiKey()) {
        try {
          aiRes = await Promise.race([
            analyzeFlowerMultiStage({
              imageBase64: base64Data,
              mimeType,
              crop: cropProfile.nameEn,
              supportLevel: cropProfile.supportLevel,
              growthStage,
              lightingCondition,
              cropKnownProblems: cropProfile.commonRealWorldProblems,
              notes,
              weatherSummary,
              previousObservationSummary: previousObsSummary,
              plantdocPriors: priorsText,
              useHighAccuracyModel: false,
              language: preferredLanguage,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Cloud vision timed out')), timeoutMs)
            ),
          ]);
        } catch (geminiErr) {
          if (!getGemma4EndpointConfig()) throw geminiErr;
        }
      }

      if (!aiRes && getGemma4EndpointConfig()) {
        aiRes = await analyzeFlowerWithGemma4Local({
          imageBase64: base64Data,
          mimeType,
          crop: cropProfile.nameEn,
          growthStage,
          lightingCondition,
          cropKnownProblems: cropProfile.commonRealWorldProblems,
          notes,
          weatherSummary,
          previousObservationSummary: previousObsSummary,
          plantdocPriors: priorsText,
          language: preferredLanguage,
        });
      }

      if (!aiRes) {
        throw new Error('GEMINI_API_KEY not configured — cloud multimodal vision unavailable');
      }

      geminiUsed = true;
      geminiModelUsed = aiRes.modelUsed;
      modelVersion = aiRes.modelUsed;
      const r: any = aiRes.result;
      isBlurryOrUnclear = Boolean(r.is_blurry_or_unclear);
      undersideShotNeeded = Boolean(r.underside_shot_needed);
      qualityOk = Boolean(r.stage1QualityOk) && !isBlurryOrUnclear;
      imageQualityScore = typeof r.stage1QualityScore === 'number' ? r.stage1QualityScore : clientQualityScore;
      imageQualityIssues = Array.isArray(r.stage1QualityIssues) ? r.stage1QualityIssues : [];
      plantPart = String(r.stage2PlantPart || plantPart);
      const isNonPlant = plantPart === 'non_plant' || plantPart === 'non_flower';

      leafApplicability = isPlantDocApplicable({
        cropProfile,
        plantPart,
        growthStage,
        isBlurryOrUnclear: !qualityOk,
      });
      if (leafApplicability.applicable) {
        plantdocPred = initialPlantdocPred;
        pathogenPred = initialPathogenPred;
      }

      visualCondition = qualityOk && !isNonPlant ? String(r.stage3VisualCondition || 'uncertain') : 'uncertain';
      detectedProblemName = String(r.issue_name || r.detectedProblemName || visualCondition.replace(/_/g, ' '));
      problemCategory = String(r.problemCategory || 'uncertain');
      const rawSeverity = String(r.severity_level || r.severityLevel || 'none').toLowerCase();
      severityLevel =
        rawSeverity === 'severe'
          ? 'critical'
          : rawSeverity === 'mild'
            ? 'low'
            : ['none', 'low', 'moderate', 'critical'].includes(rawSeverity)
              ? rawSeverity
              : 'moderate';
      affectedAreaEstimate = String(r.affected_area_estimate || '');
      economicThreshold = String(r.economicThreshold || '');
      const rawConf =
        typeof r.calibratedConfidence === 'number'
          ? r.calibratedConfidence
          : typeof r.confidence_score === 'number'
            ? r.confidence_score / 100
            : 0;
      calibratedConfidence = qualityOk && !isNonPlant ? Math.max(0, Math.min(1, Number(rawConf || 0))) : 0;
      if (qualityOk && !isNonPlant && isFlowerTissuePart(plantPart) && calibratedConfidence > 0.72) {
        calibratedConfidence = 0.72;
      }
      visualSymptomsSeen = String(r.visual_symptoms_seen || '');
      immediateAction = String(r.immediate_action || '');
      organicOption = String(r.organic_option || '');
      chemicalOption = String(r.chemical_option || '');
      differentialDiagnoses = Array.isArray(r.differentialDiagnoses)
        ? r.differentialDiagnoses.slice(0, 3).map((d: any) => ({
            conditionName: String(d.conditionName || ''),
            category: String(d.category || 'uncertain'),
            probabilityPct: Math.max(0, Math.min(100, Math.round(Number(d.probabilityPct || 0)))),
            distinguishingFeature: String(d.distinguishingFeature || ''),
          }))
        : [];
      uncertaintyReason = String(r.uncertaintyReason || '');
      evidenceObservations = Array.isArray(r.evidenceObservations) ? r.evidenceObservations : [];
      realWorldRemedies = Array.isArray(r.realWorldRemedies) ? r.realWorldRemedies : [];
      culturalOrganicActions = Array.isArray(r.culturalOrganicActions) ? r.culturalOrganicActions : [];
      chemicalControlGuardrails =
        r.chemicalControlGuardrails && typeof r.chemicalControlGuardrails === 'object'
          ? r.chemicalControlGuardrails
          : null;
      boundingRegion = qualityOk && !isNonPlant ? normalizeBoundingRegion(r.boundingRegion) : null;
      plainExplanationEn = String(r.plainExplanationEn || '');
      plainExplanationKn = String(r.plainExplanationKn || '');
      plainExplanationLocal = String(r.plainExplanationLocal || plainExplanationEn);
      retakeInstructions = String(r.retakeInstructions || '');
      rawDiagnosisCategory = String(r.diagnosisCategory || '');
      rawFlowerDropRiskLevel = String(r.flowerDropRiskLevel || '');
    } catch (err) {
      const formatted = formatGeminiError(err);
      aiWarning = formatted.message;
      const requestedPlantPart = typeof body.plantPart === 'string' ? body.plantPart : plantPart;
      leafApplicability = isPlantDocApplicable({
        cropProfile,
        plantPart: requestedPlantPart,
        growthStage,
        isBlurryOrUnclear: false,
      });

      if (validatedBuf) {
        plantdocPred = leafApplicability.applicable ? initialPlantdocPred : null;
        pathogenPred = leafApplicability.applicable ? initialPathogenPred : null;
        plantPart = leafApplicability.applicable ? 'leaf' : requestedPlantPart || plantPart;

        const localDx = await analyzeTissuePathology({
          imageBuffer: validatedBuf,
          cropProfile,
          growthStage,
          plantPart,
          notes,
          weatherSummary,
          plantdocPred,
          pathogenPred,
          leafApplicability,
          physiologicalRulebook,
        });

        visualCondition = localDx.visualCondition;
        detectedProblemName = localDx.detectedProblemName;
        problemCategory = localDx.problemCategory;
        severityLevel = localDx.severityLevel;
        affectedAreaEstimate = localDx.affectedAreaEstimate;
        calibratedConfidence = localDx.calibratedConfidence;
        visualSymptomsSeen = localDx.visualSymptomsSeen;
        evidenceObservations = localDx.evidenceObservations;
        immediateAction = localDx.immediateAction;
        organicOption = localDx.organicOption;
        chemicalOption = localDx.chemicalOption;
        economicThreshold = localDx.economicThreshold;
        culturalOrganicActions = localDx.culturalOrganicActions;
        differentialDiagnoses = localDx.differentialDiagnoses;
        boundingRegion = localDx.boundingRegion;
        plainExplanationEn = localDx.plainExplanationEn;
        plainExplanationKn = localDx.plainExplanationKn;
        undersideShotNeeded = localDx.undersideShotNeeded;
        plainExplanationLocal =
          preferredLanguage === 'kn'
            ? plainExplanationKn
            : preferredLanguage === 'en'
              ? plainExplanationEn
              : (await translateTextFree(plainExplanationEn, preferredLanguage)) || plainExplanationEn;
        modelVersion = leafApplicability.applicable
          ? pathogenPred?.modelVersion || plantdocPred?.modelVersion || 'bloomguard-tissue-pathology-v1.0'
          : 'bloomguard-tissue-pathology-experimental-v1.0';
        uncertaintyReason = leafApplicability.applicable
          ? `Diagnosed via calibrated tissue pathology & crop-filtered PlantDoc screening (${formatted.code} cloud vision bypass).`
          : leafApplicability.reason ||
            `Assessed via calibrated crop-specific tissue pathology (${formatted.code} cloud vision bypass; leaf-only PlantDoc model suppressed).`;
      } else {
        visualCondition = 'uncertain';
        detectedProblemName = 'Analysis Deferred (Saved Safely)';
        calibratedConfidence = 0;
        modelVersion = 'cloud-vision-unavailable-safe-fallback';
        uncertaintyReason =
          leafApplicability.reason ||
          `Cloud vision was unavailable (${formatted.code}). Photo saved safely for retry or agronomist review.`;
        immediateAction = 'Retry scan when internet/vision service is active, or submit this photo to the Expert Desk.';
        plainExplanationEn = uncertaintyReason;
        plainExplanationKn = 'ಕ್ಲೌಡ್ ವಿಶ್ಲೇಷಣೆ ಲಭ್ಯವಿಲ್ಲದ ಕಾರಣ ಫೋಟೋವನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಲಾಗಿದೆ.';
        plainExplanationLocal = plainExplanationEn;
      }
    }
  }

  const heatDrynessStress = Boolean(
    weatherAdvisory?.heatBlossomDrop48hRisk ||
      physiologicalRulebook.triggeredThresholds.length > 0 ||
      (weatherSnapshot?.temperatureC != null &&
        weatherSnapshot.temperatureC >= 34 &&
        (weatherSnapshot.relativeHumidity == null || weatherSnapshot.relativeHumidity < 45))
  );

  const safeNextSteps = buildSafeNextSteps({
    crop: cropProfile.nameEn,
    supportLevel: cropProfile.supportLevel,
    visualCondition,
    growthStage,
    imageQualityOk: qualityOk,
    detectedProblemName,
    plantPart,
    heatDrynessStress,
    realWorldRemedies,
    culturalOrganicActions,
    chemicalControlGuardrails,
    economicThreshold,
  });

  const phenologyStageLabel = formatPhenologyStageLabel(growthStage);
  const isNonPlantSubject = plantPart === 'non_plant' || autoDetectedCropInfo?.plantPart === 'non_plant';
  const resolvedFlowerDropRiskLevel: 'none' | 'low' | 'moderate' | 'high' =
    !qualityOk || isBlurryOrUnclear || isNonPlantSubject
      ? 'none'
      : rawFlowerDropRiskLevel === 'none' ||
          rawFlowerDropRiskLevel === 'low' ||
          rawFlowerDropRiskLevel === 'moderate' ||
          rawFlowerDropRiskLevel === 'high'
        ? rawFlowerDropRiskLevel
        : visualCondition === 'healthy' && !heatDrynessStress
          ? 'none'
          : severityLevel === 'critical' || (heatDrynessStress && severityLevel === 'moderate')
            ? 'high'
            : isFlowerTissuePart(plantPart) ||
                growthStage === 'flowering' ||
                growthStage === 'bud_initiation' ||
                growthStage === 'fruit_set' ||
                heatDrynessStress
              ? severityLevel === 'low' && !heatDrynessStress
                ? 'low'
                : 'moderate'
              : 'none';

  const resolvedDiagnosisCategory =
    rawDiagnosisCategory ||
    (!qualityOk || isBlurryOrUnclear
      ? 'Image Quality Retake Needed'
      : isNonPlantSubject
        ? 'Not a Plant / Unclear Subject'
        : visualCondition === 'healthy'
          ? 'Healthy / Normal'
          : resolvedFlowerDropRiskLevel === 'high' || resolvedFlowerDropRiskLevel === 'moderate'
            ? 'Flower Drop Risk (Moderate / High)'
            : visualCondition === 'nutrient_stress'
              ? 'Nutrient Deficiency'
              : visualCondition === 'insect_damage'
                ? 'Pest Damage'
                : visualCondition === 'suspected_fungal' ||
                    visualCondition === 'suspected_bacterial' ||
                    visualCondition === 'suspected_viral'
                  ? 'Fungal / Bacterial Stress'
                  : 'Abiotic / Heat Stress');

  const obsInputGate: InputGateSummary = !qualityOk || isBlurryOrUnclear
    ? {
        subjectType: 'unclear',
        subjectLabel: 'Blurry, Dark, or Distant Photo',
        isFlowerTarget: false,
        qualityPassed: false,
        retakePrompt:
          retakeInstructions ||
          'Hold 15–20 cm away in daylight so petals and stigma/base are clear, then tap to focus.',
        routeSuggestion: 'retake_photo',
      }
    : isNonPlantSubject
      ? {
          subjectType: 'non_plant',
          subjectLabel: 'Not a Plant / Unclear Subject',
          isFlowerTarget: false,
          qualityPassed: true,
          retakePrompt:
            'No crop plant detected. Hold 15–20 cm from a flower, bud, or leaf in daylight and retake.',
          routeSuggestion: 'retake_photo',
        }
      : plantPart === 'fruit_pod' || plantPart === 'fruit'
        ? {
            subjectType: 'fruit_pod',
            subjectLabel: 'Fruit / Pod Detected (No Open Blossom)',
            isFlowerTarget: false,
            qualityPassed: true,
            retakePrompt: null,
            routeSuggestion: 'fruit_scan',
          }
        : plantPart === 'leaf' || plantPart === 'stem'
          ? {
              subjectType: 'leaf',
              subjectLabel: 'Leaves & Stems Detected (No Open Blossom)',
              isFlowerTarget: false,
              qualityPassed: true,
              retakePrompt: null,
              routeSuggestion: 'foliar_scan',
            }
          : plantPart === 'flower_bud'
            ? {
                subjectType: 'bud',
                subjectLabel: 'Flower Bud',
                isFlowerTarget: true,
                qualityPassed: true,
                retakePrompt: null,
                routeSuggestion: 'flower_scan',
              }
            : {
                subjectType: 'flower',
                subjectLabel: 'Flower / Blossom',
                isFlowerTarget: true,
                qualityPassed: true,
                retakePrompt: null,
                routeSuggestion: 'flower_scan',
              };

  const flowerPipelineSummary = buildFlowerPipelineResult({
    cropProfile,
    qualityOk,
    qualityScore: imageQualityScore,
    qualityIssues: imageQualityIssues,
    retakeInstruction: retakeInstructions || null,
    plantPart,
    visualCondition,
    detectedProblemName,
    rawConfidence: calibratedConfidence,
    boundingRegion,
    explanationEn: plainExplanationEn,
    explanationKn: plainExplanationKn,
    leafApplicability,
  });

  const topPlantNetMatch = plantnetRes?.isPlant && plantnetRes.results.length > 0 ? plantnetRes.results[0] : null;
  const modelSources = buildSeparatedModelSources({
    geminiUsed,
    geminiModel: geminiModelUsed,
    plantdocLeafApplicable: Boolean(plantdocPred && leafApplicability.applicable),
    plantdocLeafVersion: plantdocPred?.modelVersion || 'bloomguard-plantdoc-v1.0',
    plantdocPathogenVersion: pathogenPred?.modelVersion || 'bloomguard-pathogen-fungal-bacterial-v1.0',
    applicabilityReason: leafApplicability.reason,
    isFlowerCapture: isFlowerTissuePart(plantPart),
    weatherUsed: Boolean(weatherRes),
    expertStatus: 'none',
    plantnetMatch: topPlantNetMatch
      ? {
          used: true,
          bestMatch: plantnetRes?.bestMatch || topPlantNetMatch.scientificNameWithoutAuthor,
          scientificName: topPlantNetMatch.scientificNameWithoutAuthor,
          family: topPlantNetMatch.family,
          confidence: Number(topPlantNetMatch.score.toFixed(3)),
        }
      : null,
  });

  const clientTaxonomy = body.detectedTaxonomy && typeof body.detectedTaxonomy === 'object' ? body.detectedTaxonomy : null;
  const resolvedTax = autoDetectedCropInfo
    ? {
        cropName: autoDetectedCropInfo.cropName,
        botanicalName: autoDetectedCropInfo.botanicalName,
        taxonomy: autoDetectedCropInfo.taxonomy,
      }
    : resolveCropAndTaxonomy({
        rawSuggested: cropProfile.nameEn,
        botanicalName:
          (typeof body.botanicalName === 'string' && body.botanicalName.trim()) ||
          clientTaxonomy?.scientificName ||
          cropProfile.botanicalName,
        genus: clientTaxonomy?.genus || null,
        family: clientTaxonomy?.family || null,
        fallbackCropName: cropProfile.nameEn,
      });

  const fusionBreakdown = {
    inputGate: obsInputGate,
    stage1Quality: {
      ok: qualityOk,
      score: imageQualityScore,
      issues: imageQualityIssues,
      retakeInstructions,
      isBlurryOrUnclear,
    },
    stage2PlantPart: plantPart,
    detectedTaxonomy: resolvedTax.taxonomy,
    detectedCropDetails: {
      crop: cropProfile.nameEn,
      botanicalName: resolvedTax.botanicalName || cropProfile.botanicalName,
      autoDetected: Boolean(autoDetectedCropInfo || body.autoDetectedCrop),
      detectedBy: autoDetectedCropInfo?.detectedBy || (body.autoDetectedCrop ? 'pre_scan_auto_identify' : 'user_or_plot'),
      confidence: autoDetectedCropInfo?.confidence ?? (typeof body.detectedCropConfidence === 'number' ? body.detectedCropConfidence : null),
      plantPart,
      phenologyStageLabel,
      taxonomy: resolvedTax.taxonomy,
      visualCue: autoDetectedCropInfo?.visualCue || null,
      alternatives: autoDetectedCropInfo?.alternatives || [],
    },
    stage3VisualAssessment: {
      visualCondition,
      detectedProblemName,
      issueName: detectedProblemName,
      problemCategory,
      diagnosisCategory: resolvedDiagnosisCategory,
      flowerDropRiskLevel: resolvedFlowerDropRiskLevel,
      phenologyStage: growthStage,
      phenologyStageLabel,
      severityLevel,
      affectedAreaEstimate,
      economicThreshold: safeNextSteps.economicThresholdEn,
      calibratedConfidence,
      visualSymptomsSeen,
      immediateAction,
      organicOption,
      chemicalOption,
      undersideShotNeeded,
      isBlurryOrUnclear,
      lowConfidenceFallback:
        !qualityOk || isBlurryOrUnclear || visualCondition === 'uncertain' || (calibratedConfidence > 0 && calibratedConfidence < 0.55),
      differentialDiagnoses,
      uncertaintyReason,
      evidenceObservations,
      realWorldRemedies,
      culturalOrganicActions: safeNextSteps.culturalOrganicEn,
      chemicalControlGuardrails: safeNextSteps.chemicalControlGuardrails,
      nutrientFertilizerGuidance: safeNextSteps.nutrientFertilizerGuidance,
    },
    stage4EnvironmentalContext: envContext,
    weatherAdvisory,
    physiologicalRulebook,
    stage5LongitudinalContext: previousObsSummary,
    flowerPipelineSummary,
    modelSources,
    cropCapabilities: cropProfile.capabilities,
    plantdocModelPrediction: plantdocPred && leafApplicability.applicable
      ? (() => {
          const preferredPd = plantdocPred.cropFilteredMatches?.[0] || plantdocPred.topPrediction;
          return {
            modelVersion: plantdocPred.modelVersion,
            topClass: preferredPd.className,
            diseaseName: preferredPd.diseaseName,
            crop: preferredPd.crop,
            probabilityPct: preferredPd.probabilityPct,
            topMatches: plantdocPred.topMatches,
            cropFilteredMatches: plantdocPred.cropFilteredMatches,
            evaluatedTestTop1Pct: plantdocPred.evaluatedTestTop1Pct,
            evaluatedTestTop3Pct: plantdocPred.evaluatedTestTop3Pct,
            trainSamples: plantdocPred.trainSamples,
          };
        })()
      : null,
    plantdocPathogenPrediction: pathogenPred && leafApplicability.applicable
      ? {
          modelVersion: pathogenPred.modelVersion,
          predictedGroup: pathogenPred.predictedGroup,
          groupProbabilities: pathogenPred.groupProbabilities,
          topPathogen: pathogenPred.cropFilteredMatches?.[0] || pathogenPred.topPathogen,
          topMatches: pathogenPred.topMatches,
          cropFilteredMatches: pathogenPred.cropFilteredMatches,
          evaluatedGroupAccuracyPct: pathogenPred.evaluatedGroupAccuracyPct,
          evaluatedTop3Pct: pathogenPred.evaluatedTop3Pct,
          trainSamples: pathogenPred.trainSamples,
        }
      : null,
    plantnetIdentification: plantnetRes?.used
      ? {
          modelVersion: plantnetRes.modelVersion,
          isPlant: plantnetRes.isPlant,
          speciesNotFound: plantnetRes.speciesNotFound,
          bestMatch: plantnetRes.bestMatch,
          topScore: plantnetRes.topScore,
          predictedOrgans: plantnetRes.predictedOrgans.slice(0, 3),
          topResults: plantnetRes.results.slice(0, 3),
        }
      : null,
    plainExplanationEn,
    plainExplanationKn,
    plainExplanationLocal,
    aiWarning,
    weatherSnapshot,
    detectionReport:
      body?.detectionReport && typeof body.detectionReport === 'object'
        ? body.detectionReport
        : {
            mode: (['identify_plant', 'identify_flower', 'detect_disease', 'complete_analysis'].includes(String(body?.detectionMode || ''))
              ? String(body.detectionMode)
              : 'complete_analysis') as DetectionMode,
            inputGate: obsInputGate,
            plantIdentification: {
              status:
                autoDetectedCropInfo?.plantPart === 'non_plant'
                  ? 'not_a_plant'
                  : /inconclusive|unknown/i.test(cropName)
                    ? 'inconclusive'
                    : autoDetectedCropInfo || geminiUsed || topPlantNetMatch
                      ? 'identified'
                      : 'probable',
              isPlant: autoDetectedCropInfo?.plantPart !== 'non_plant' && plantPart !== 'non_plant',
              inconclusive: /inconclusive|unknown/i.test(cropName),
              commonName:
                autoDetectedCropInfo?.plantPart === 'non_plant'
                  ? 'No plant detected'
                  : /inconclusive|unknown/i.test(cropName)
                    ? 'Species identification inconclusive'
                    : cropName === 'Field Crop'
                      ? 'Species identification inconclusive'
                      : cropName,
              scientificName:
                /inconclusive|unknown/i.test(cropName) || cropName === 'Field Crop'
                  ? null
                  : resolvedTax.botanicalName || resolvedTax.taxonomy?.scientificName || null,
              plantFamily: resolvedTax.taxonomy?.family || null,
              plantCategory: cropProfile.id === 'field_crop' ? null : cropProfile.category,
              plantPart,
              suggestedGrowthStage: growthStage,
              confidence:
                /inconclusive|unknown/i.test(cropName)
                  ? null
                  : autoDetectedCropInfo?.confidence ?? (calibratedConfidence > 0 ? calibratedConfidence : null),
              confidenceLabel:
                autoDetectedCropInfo?.plantPart === 'non_plant'
                  ? 'Not a plant'
                  : /inconclusive|unknown/i.test(cropName)
                    ? 'Inconclusive'
                    : `${Math.round((autoDetectedCropInfo?.confidence ?? calibratedConfidence) * 100)}%`,
              alternativeMatches: (autoDetectedCropInfo?.alternatives || []).map((a) => ({
                commonName: a.crop,
                scientificName: null,
                family: null,
                confidence: a.confidence,
              })),
              identificationExplanation:
                autoDetectedCropInfo?.visualCue ||
                plainExplanationEn ||
                'Plant identification evaluated from submitted photograph and context.',
              visualTraitsObserved: evidenceObservations.slice(0, 3),
              modelUsed: autoDetectedCropInfo?.detectedBy || modelVersion,
              plantnetUsed: Boolean(plantnetRes?.used),
              plantnetBestMatch: topPlantNetMatch?.scientificNameWithoutAuthor || null,
              matchedRegistryCrop: cropProfile.id === 'field_crop' ? null : cropProfile.nameEn,
              durationMs: 0,
            },
            flowerIdentification:
              isFlowerTissuePart(plantPart) || growthStage === 'flowering' || growthStage === 'bud_initiation'
                ? {
                    status: !geminiUsed && !topPlantNetMatch ? 'inconclusive' : 'identified',
                    subjectClassification:
                      plantPart === 'flower_bud'
                        ? 'flower_bud'
                        : isFlowerTissuePart(plantPart)
                          ? 'individual_flower'
                          : 'flowering_plant',
                    subjectClassificationLabel:
                      plantPart === 'flower_bud'
                        ? 'Flower Bud'
                        : isFlowerTissuePart(plantPart)
                          ? 'Flowering Subject'
                          : 'Flowering / Shoot Context',
                    isFloweringSubject: isFlowerTissuePart(plantPart),
                    estimatedFlowerCount: null,
                    flowerName:
                      !geminiUsed && !topPlantNetMatch
                        ? 'Flower identification inconclusive'
                        : cropName,
                    broadFlowerCategory:
                      cropProfile.category === 'Flowers & Ornamentals'
                        ? `${cropName} (${cropProfile.category})`
                        : 'Flowering botanical specimen',
                    scientificName:
                      !geminiUsed && !topPlantNetMatch
                        ? null
                        : resolvedTax.botanicalName || resolvedTax.taxonomy?.scientificName || null,
                    family: resolvedTax.taxonomy?.family || null,
                    confidence:
                      !geminiUsed && !topPlantNetMatch
                        ? null
                        : calibratedConfidence > 0
                          ? calibratedConfidence
                          : null,
                    confidenceLabel:
                      !geminiUsed && !topPlantNetMatch
                        ? 'Inconclusive — cloud floral vision unavailable'
                        : `${Math.round(calibratedConfidence * 100)}%`,
                    inconclusive: !geminiUsed && !topPlantNetMatch,
                    visibleCharacteristics: evidenceObservations.slice(0, 3),
                    alternativeMatches: [],
                    explanation:
                      !geminiUsed && !topPlantNetMatch
                        ? 'Floral structure assessed without color-only variety guessing; connect GEMINI_API_KEY or PLANTNET_API_KEY for exact floral taxonomy.'
                        : plainExplanationEn,
                    modelUsed: geminiModelUsed || plantnetRes?.modelVersion || modelVersion,
                    durationMs: 0,
                  }
                : null,
            diseaseAssessment: {
              status:
                !qualityOk || isBlurryOrUnclear
                  ? 'unable_to_assess'
                  : autoDetectedCropInfo?.plantPart === 'non_plant'
                    ? 'not_a_plant'
                    : visualCondition === 'healthy'
                      ? 'healthy'
                      : visualCondition === 'insect_damage'
                        ? 'pest_damage'
                        : visualCondition === 'nutrient_stress'
                          ? 'nutrient_deficiency'
                          : visualCondition === 'abiotic_stress' || visualCondition === 'physical_damage'
                            ? 'abiotic_stress'
                            : visualCondition === 'uncertain'
                              ? 'unable_to_assess'
                              : 'suspected_disease',
              unableToAssess: !qualityOk || isBlurryOrUnclear || autoDetectedCropInfo?.plantPart === 'non_plant',
              plantName: cropProfile.nameEn === 'Field Crop' ? 'Species identification inconclusive' : cropProfile.nameEn,
              plantPart,
              healthStatusLabel:
                !qualityOk || isBlurryOrUnclear
                  ? 'Unable to assess reliably'
                  : visualCondition === 'healthy'
                    ? 'No obvious visual disease symptoms'
                    : 'Possible disease / stress symptoms',
              suspectedCondition:
                !qualityOk || isBlurryOrUnclear
                  ? 'Unable to assess reliably'
                  : visualCondition === 'healthy'
                    ? detectedProblemName
                    : /^(suspected|possible|unable|no plant|image quality)/i.test(detectedProblemName)
                      ? detectedProblemName
                      : `Suspected ${detectedProblemName}`,
              visualCondition,
              severityLevel: (['none', 'low', 'moderate', 'critical'].includes(severityLevel) ? severityLevel : 'moderate') as any,
              affectedAreaEstimate,
              symptomsDetected: evidenceObservations.length > 0 ? evidenceObservations : [visualSymptomsSeen].filter(Boolean),
              confidence: calibratedConfidence,
              confidenceLabel:
                !qualityOk || isBlurryOrUnclear ? 'Unable to assess' : `${Math.round(calibratedConfidence * 100)}%`,
              uncertaintyNote: uncertaintyReason || 'Visual photo assessment cannot confirm a diagnosis without physical/lab verification.',
              possibleCauses: differentialDiagnoses.map((d) => `${d.conditionName} (${d.distinguishingFeature})`),
              recommendedActions: [immediateAction].filter(Boolean),
              culturalOrganicCare: safeNextSteps.culturalOrganicEn || [],
              preventionSuggestions: [
                'Scout surrounding plants and check leaf undersides physically in clear daylight.',
              ],
              furtherInspectionRequired: true,
              furtherInspectionReasons: [uncertaintyReason || 'Confirm visual patterns across multiple leaves/clusters before spraying.'],
              undersideShotNeeded,
              differentialDiagnoses,
              boundingRegion,
              diagnosisCategory: resolvedDiagnosisCategory,
              flowerDropRiskLevel: resolvedFlowerDropRiskLevel,
              phenologyStage: growthStage,
              phenologyStageLabel,
              nutrientFertilizerGuidance: safeNextSteps.nutrientFertilizerGuidance,
              modelUsed: modelVersion,
              plantdocLeafApplied: Boolean(plantdocPred && leafApplicability.applicable),
              durationMs: 0,
            },
            recommendedActions: {
              immediateActions: [immediateAction].filter(Boolean),
              culturalOrganicCare: safeNextSteps.culturalOrganicEn || [],
              preventionSuggestions: [
                'Scout surrounding plants and check leaf undersides physically in clear daylight.',
              ],
              furtherInspectionRequired: true,
              furtherInspectionReasons: [uncertaintyReason || 'Confirm visual patterns across multiple leaves/clusters before spraying.'],
              chemicalControlNote: safeNextSteps.safetyDisclaimerEn,
              nutrientFertilizerGuidance: safeNextSteps.nutrientFertilizerGuidance,
            },
          },
  };

  const { observation, deduplicated } = await store.createObservation({
    clientUuid,
    userId,
    plotId,
    plantId,
    crop: cropName === 'Species identification inconclusive' ? 'Species identification inconclusive' : cropProfile.nameEn,
    supportLevel: cropProfile.supportLevel,
    growthStage,
    plantPart,
    visualCondition,
    confidence: calibratedConfidence,
    uncertaintyReason,
    imageQualityScore,
    imageQualityIssues,
    boundingRegion,
    imageDataUrl,
    extraImageUrls: Array.isArray(body.extraImageUrls) ? body.extraImageUrls.slice(0, 4) : [],
    notes,
    environmentalContext: envContext,
    fusionBreakdown,
    safeNextSteps,
    modelVersion,
    syncStatus: 'completed',
    expertStatus: 'none',
    consentForCommunity,
    lightingCondition,
    cameraType,
  });

  // Enqueue into Active Learning if uncertain or low confidence
  if (!deduplicated && (calibratedConfidence < 0.65 || visualCondition === 'uncertain')) {
    const priorityScore = visualCondition === 'uncertain' ? 0.9 : Number((1 - calibratedConfidence).toFixed(2));
    await store.enqueueActiveLearning({
      observationId: observation.id,
      priorityReason:
        visualCondition === 'uncertain'
          ? 'Uncertain / quality-borderline visual sample'
          : 'Low calibrated confidence sample',
      priorityScore,
      crop: cropProfile.nameEn,
      lightingCondition,
      status: 'pending_expert_label',
    });
  }

  await store.logAudit(userUid, 'create_observation', 'observation', String(observation.id), {
    crop: cropProfile.nameEn,
    visualCondition,
    modelVersion,
    deduplicated,
  });

  return { observation, deduplicated, aiWarning };
}

export async function computeCommunityTrends(params: {
  cropFilter?: string;
  talukFilter?: string;
}) {
  const consentedObs = await store.listAllConsentCommunityObservations();
  const allFarms = await store.listAllFarmsForCommunityAggregate();
  const allPlots = await store.listAllPlotsForCommunityAggregate();

  const plotMap = new Map<number, any>();
  for (const p of allPlots) plotMap.set(p.id, p);
  const farmMap = new Map<number, any>();
  for (const f of allFarms) farmMap.set(f.id, f);

  type Bucket = {
    village: string;
    taluk: string;
    district: string;
    crop: string;
    totalReports: number;
    aiSuspiciousCount: number;
    expertConfirmedCount: number;
    farmIds: Set<number>;
    approxLatSum: number;
    approxLngSum: number;
    coordCount: number;
    lastReportedAt: string;
  };

  const buckets = new Map<string, Bucket>();

  for (const obs of consentedObs) {
    if (params.cropFilter && !String(obs.crop).toLowerCase().includes(params.cropFilter.toLowerCase())) {
      continue;
    }
    const plot = obs.plotId ? plotMap.get(obs.plotId) : null;
    const farm = plot?.farmId ? farmMap.get(plot.farmId) : null;
    const village = farm?.village || 'Unspecified Locality';
    const taluk = farm?.taluk || 'Unspecified';
    const district = farm?.district || 'Unspecified';

    if (params.talukFilter && !taluk.toLowerCase().includes(params.talukFilter.toLowerCase())) {
      continue;
    }

    const key = `${taluk}::${village}::${obs.crop}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        village,
        taluk,
        district,
        crop: obs.crop,
        totalReports: 0,
        aiSuspiciousCount: 0,
        expertConfirmedCount: 0,
        farmIds: new Set<number>(),
        approxLatSum: 0,
        approxLngSum: 0,
        coordCount: 0,
        lastReportedAt: String(obs.capturedAt || obs.createdAt),
      };
      buckets.set(key, b);
    }

    b.totalReports += 1;
    // Distinct farm identifier (or fallback to distinct userId so farms are never conflated)
    const distinctFarmKey = farm?.id ?? -Number(obs.userId || 0);
    b.farmIds.add(distinctFarmKey);

    const isSuspicious = ['suspected_fungal', 'suspected_bacterial', 'insect_damage'].includes(obs.visualCondition);
    if (isSuspicious) b.aiSuspiciousCount += 1;
    if (obs.expertStatus === 'expert_reviewed' || obs.expertStatus === 'lab_confirmed') {
      b.expertConfirmedCount += 1;
    }

    if (typeof farm?.latitude === 'number' && typeof farm?.longitude === 'number') {
      // Coarsen to village centroid (~2km) — never return exact coordinates
      b.approxLatSum += Math.round(farm.latitude * 100) / 100;
      b.approxLngSum += Math.round(farm.longitude * 100) / 100;
      b.coordCount += 1;
    }
  }

  const MIN_FARMS_THRESHOLD = 3;
  const trends: any[] = [];
  let suppressedBuckets = 0;

  for (const b of buckets.values()) {
    if (b.farmIds.size < MIN_FARMS_THRESHOLD) {
      suppressedBuckets += 1;
      continue;
    }
    trends.push({
      village: b.village,
      taluk: b.taluk,
      district: b.district,
      crop: b.crop,
      label: b.expertConfirmedCount > 0 ? 'Potential local symptom trend (includes expert-verified reports)' : 'Potential local symptom trend (AI/field observations only)',
      distinctFarmCount: b.farmIds.size,
      totalReports: b.totalReports,
      aiSuspiciousCount: b.aiSuspiciousCount,
      expertConfirmedCount: b.expertConfirmedCount,
      // Coarsened centroid only (null if farm coordinates were never recorded)
      approxLat: b.coordCount > 0 ? Number((b.approxLatSum / b.coordCount).toFixed(2)) : null,
      approxLng: b.coordCount > 0 ? Number((b.approxLngSum / b.coordCount).toFixed(2)) : null,
      lastReportedAt: b.lastReportedAt,
    });
  }

  return {
    minimumFarmThreshold: MIN_FARMS_THRESHOLD,
    suppressedBelowThresholdCount: suppressedBuckets,
    trends,
    privacyNotice:
      'Farmer identities, phone numbers, and exact farm coordinates are never disclosed. Village/taluk trends appear only when at least 3 distinct consenting farms contribute reports.',
  };
}

export async function createBloomGuardServer(options: { skipVite?: boolean } = {}) {
  const app = express();

  const rawCorsOrigins = process.env.CORS_ALLOW_ORIGINS?.trim();
  const allowedOriginsEnv =
    rawCorsOrigins ||
    (process.env.NODE_ENV === 'production' ? 'https://techagri.vercel.app' : '*');
  const parsedOrigins = allowedOriginsEnv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowVercelPreviews = parsedOrigins.includes('https://techagri.vercel.app');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const origin = req.headers.origin;
    if (allowedOriginsEnv === '*') {
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
      } else {
        res.setHeader('Access-Control-Allow-Origin', '*');
      }
    } else if (
      origin &&
      (parsedOrigins.includes(origin) ||
        (allowVercelPreviews && /^https:\/\/techagri(?:-[a-z0-9-]+)?\.vercel\.app$/.test(origin)))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    }
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-BloomGuard-Client');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  app.use(express.json({ limit: '18mb' }));
  app.use('/api', rateLimit(180));
  const aiUploadLimiter = rateLimit(35);

  // Public health & crop metadata endpoints
  app.get('/api/v1/health', async (req, res) => {
    const flowerModel = getFlowerModelHealthStatus();
    const shouldPingDb = String(req.query.pingDb || '') === '1';
    const dbReachable = shouldPingDb ? await checkDatabaseConnectivity() : undefined;
    res.json({
      status: 'ok',
      service: 'bloomguard-ai',
      flowerModelStatus: flowerModel.status,
      supabaseConfigured: isSupabaseAdminConfigured(),
      postgresConfigured: isPostgresConfigured(),
      ...(dbReachable !== undefined ? { dbReachable } : {}),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/capabilities', (_req, res) => {
    const gemma4Status = getGemma4LocalStatus();
    res.json({
      geminiFreeTierConfigured: hasGeminiApiKey(),
      plantnetConfigured: hasPlantNetApiKey(),
      supabaseConfigured: isSupabaseAdminConfigured(),
      postgresConfigured: isPostgresConfigured(),
      gemma4E4BLocal: {
        modelId: gemma4Status.modelId,
        license: gemma4Status.license,
        gated: gemma4Status.gated,
        configMirrored: gemma4Status.configMirrored,
        weightsPresent: gemma4Status.weightsPresent,
        keylessInferenceReady: gemma4Status.keylessInferenceReady,
      },
      freeModels: [
        'gemini-4-hydrogen',
        'gemini-3.1-flash-lite',
        'gemini-3.5-transcribe',
        'gemini-3.8-flash-tts',
        'gemini-4-live',
        'gemini-4-live-translate',
        'gemini-embedding-2',
      ],
      freePublicApis: {
        openMeteoWeatherAndSoil: true,
        openStreetMapNominatim: true,
        wikipediaAgriSearch: true,
        browserWebSpeech: true,
        localPlantDocModels: true,
        plantnetBotanicalApi: hasPlantNetApiKey(),
        sscConvNext117Api: isSscPddConfigured(),
      },
      sscPlantDiseaseModel: {
        configured: isSscPddConfigured(),
        architecture: 'convnext_small',
        releaseTag: 'convnext-small-filtered-v0.1',
        numClasses: 117,
        validationTop1Pct: 95.4564,
        validationTop2Pct: 98.0703,
        foliarOnlyScope: true,
      },
      detectionModes: ['identify_plant', 'identify_flower', 'detect_disease', 'complete_analysis'],
    });
  });

  app.get('/api/v1/crops', (_req, res) => {
    res.json({ crops: CROP_REGISTRY });
  });

  const handleIdentifyCrop = async (req: AuthRequest, res: Response) => {
    const b = req.body || {};
    const imageCheck = validateImagePayload(b, true);
    if (!imageCheck.ok) {
      return res.status(imageCheck.status).json({ error: imageCheck.error });
    }
    const { base64Data, mimeType, buffer } = imageCheck;
    const language = typeof b.language === 'string' && LANGUAGE_CODES.has(b.language) ? b.language : 'en';
    const rawPredictMode = String(b.predictMode || 'classifyUsingDetect');
    const predictMode: PredictMode =
      rawPredictMode === 'classifyOnly' || rawPredictMode === 'classifyAndDetect'
        ? rawPredictMode
        : 'classifyUsingDetect';
    const multiCrop = Boolean(b.multiCrop);
    const topK = Math.max(1, Math.min(10, Number(b.topK || 5) || 5));

    let plantdocPred: PlantDocInferenceResult | null = null;
    let pathogenPred: PathogenClassificationResult | null = null;
    let speciesPipeline: Awaited<ReturnType<typeof predictSpeciesWithDetectionPipeline>> | null = null;
    let plantnetRes: PlantNetIdentifyResult | null = null;
    const requestedOrgan = typeof b.organ === 'string' ? b.organ : typeof b.plantPart === 'string' ? b.plantPart : undefined;
    try {
      if (buffer) {
        [plantdocPred, pathogenPred, speciesPipeline, plantnetRes] = await Promise.all([
          predictPlantDocFromBuffer({ imageBuffer: buffer }).catch(() => null),
          classifyFungalBacterialFromBuffer({ imageBuffer: buffer }).catch(() => null),
          predictSpeciesWithDetectionPipeline({
            imageBuffer: buffer,
            topK,
            multiCrop,
            predictMode,
          }).catch(() => null),
          hasPlantNetApiKey()
            ? identifyWithPlantNet({
                imageBuffer: buffer,
                organ: requestedOrgan,
                language,
                topK,
              }).catch(() => null)
            : Promise.resolve(null),
        ]);
      }
    } catch {
      plantdocPred = null;
      pathogenPred = null;
      speciesPipeline = null;
      plantnetRes = null;
    }

    const plantnetSummary = plantnetRes
      ? {
          configured: plantnetRes.configured,
          used: plantnetRes.used,
          modelVersion: plantnetRes.modelVersion,
          isPlant: plantnetRes.isPlant,
          speciesNotFound: plantnetRes.speciesNotFound,
          bestMatch: plantnetRes.bestMatch,
          topScore: plantnetRes.topScore,
          predictedOrgans: plantnetRes.predictedOrgans.slice(0, 3),
          remainingRequests: plantnetRes.remainingRequests,
          results: plantnetRes.results.slice(0, topK),
          ...(plantnetRes.error ? { error: plantnetRes.error } : {}),
        }
      : {
          configured: hasPlantNetApiKey(),
          used: false,
          modelVersion: 'plantnet-v2',
          isPlant: false,
          speciesNotFound: false,
          bestMatch: null,
          topScore: 0,
          predictedOrgans: [],
          remainingRequests: null,
          results: [],
        };
    const topPn = plantnetRes?.isPlant && plantnetRes.results.length > 0 ? plantnetRes.results[0] : null;
    const pnOrganPart = mapPlantNetOrganToBloomGuardPart(plantnetRes?.predictedOrgans?.[0]?.organ);

    try {
      const availableCrops = CROP_REGISTRY.map((c) => c.nameEn);
      const priors = formatPlantDocPriors(plantdocPred, pathogenPred);
      let aiRes: { modelUsed: string; result: any } | null = null;
      if (hasGeminiApiKey()) {
        try {
          aiRes = await Promise.race([
            identifyCropFromImage({
              imageBase64: base64Data,
              mimeType,
              availableCrops,
              plantdocPriors: priors,
              language,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Cloud crop ID timed out')), 16_000)
            ),
          ]);
        } catch (geminiErr) {
          if (!getGemma4EndpointConfig()) throw geminiErr;
        }
      }
      if (!aiRes && getGemma4EndpointConfig()) {
        aiRes = await identifyCropWithGemma4Local({
          imageBase64: base64Data,
          mimeType,
          availableCrops,
          plantdocPriors: priors,
          language,
        });
      }
      if (!aiRes) {
        throw new Error('GEMINI_API_KEY not configured — using leaf prior check');
      }
      const r = aiRes.result;
      const aiGenericOrUnknown = !r.suggestedCrop || /^(unknown|field crop|ornamental flower|other)$/i.test(String(r.suggestedCrop).trim());
      const resolved = resolveCropAndTaxonomy({
        rawSuggested: aiGenericOrUnknown && topPn ? (topPn.commonNames[0] || topPn.scientificNameWithoutAuthor) : r.suggestedCrop,
        botanicalName: r.botanicalName || (topPn && topPn.score >= 0.25 ? topPn.scientificNameWithoutAuthor : ''),
        genus: r.genus || (topPn && topPn.score >= 0.25 ? topPn.genus : null),
        family: r.family || (topPn && topPn.score >= 0.25 ? topPn.family : null),
      });
      const resolvedPlantPart = String(r.plantPart || pnOrganPart || 'whole_plant');
      const isLeafEligible = Boolean(resolved.matchedProfile?.plantDocLeafSupported && resolvedPlantPart === 'leaf');
      const aiAlts = Array.isArray(r.alternatives) ? r.alternatives.slice(0, 3) : [];
      const pnAlts = (plantnetRes?.results || [])
        .slice(0, 3)
        .map((m) => ({ crop: m.commonNames[0] || m.scientificNameWithoutAuthor, confidence: m.score }));
      return res.json({
        modelUsed: topPn ? `${aiRes.modelUsed} + ${plantnetSummary.modelVersion}` : aiRes.modelUsed,
        plantdocMatches: isLeafEligible ? plantdocPred?.topMatches || [] : [],
        pathogenPrediction: isLeafEligible ? pathogenPred : null,
        speciesPipeline,
        plantnet: plantnetSummary,
        identification: {
          isPlant: Boolean(r.isPlant || (topPn && topPn.score >= 0.5)),
          suggestedCrop: resolved.cropName,
          matchedRegistryCrop: resolved.matchedRegistryCrop,
          botanicalName: resolved.botanicalName || topPn?.scientificNameWithoutAuthor || '',
          taxonomy: Boolean(r.isPlant || topPn) ? resolved.taxonomy : null,
          bboxes: speciesPipeline?.bboxes || [],
          plantPart: resolvedPlantPart,
          suggestedGrowthStage: ['seedling', 'vegetative', 'bud_initiation', 'flowering', 'fruit_set', 'maturity'].includes(
            String(r.suggestedGrowthStage || '')
          )
            ? String(r.suggestedGrowthStage)
            : resolvedPlantPart === 'open_blossom'
              ? 'flowering'
              : 'vegetative',
          confidence: Math.max(0, Math.min(1, Number(r.confidence || topPn?.score || 0))),
          visualCue: String(r.visualCue || ''),
          alternatives: aiAlts.length > 0 ? aiAlts : pnAlts,
          plantdocLeafScopeNote: isLeafEligible
            ? null
            : 'PlantDoc leaf classifier applies only to leaf captures of 13 supported crops.',
        },
      });
    } catch (err) {
      if (topPn) {
        const pnCommon = topPn.commonNames[0] || topPn.scientificNameWithoutAuthor;
        const resolved = resolveCropAndTaxonomy({
          rawSuggested: pnCommon,
          botanicalName: topPn.scientificNameWithoutAuthor,
          genus: topPn.genus,
          family: topPn.family,
        });
        const detectedPart = pnOrganPart || speciesPipeline?.plantPart || 'whole_plant';
        const isLeafEligible = Boolean(resolved.matchedProfile?.plantDocLeafSupported && detectedPart === 'leaf');
        return res.json({
          modelUsed: plantnetSummary.modelVersion,
          plantdocMatches: isLeafEligible ? plantdocPred?.topMatches || [] : [],
          pathogenPrediction: isLeafEligible ? pathogenPred : null,
          speciesPipeline,
          plantnet: plantnetSummary,
          identification: {
            isPlant: true,
            suggestedCrop: resolved.cropName,
            matchedRegistryCrop: resolved.matchedRegistryCrop,
            botanicalName: resolved.botanicalName || topPn.scientificNameWithoutAuthor,
            taxonomy: resolved.taxonomy,
            bboxes: speciesPipeline?.bboxes || [],
            plantPart: detectedPart,
            suggestedGrowthStage:
              detectedPart === 'open_blossom' ? 'flowering' : detectedPart === 'fruit' ? 'fruit_set' : 'vegetative',
            confidence: Math.max(0.4, Math.min(0.96, topPn.score)),
            visualCue: `Identified via Pl@ntNet botanical vision (${topPn.scientificNameWithoutAuthor}${topPn.family ? `, ${topPn.family}` : ''}).`,
            alternatives: (plantnetRes?.results || [])
              .slice(1, 4)
              .map((m) => ({ crop: m.commonNames[0] || m.scientificNameWithoutAuthor, confidence: m.score })),
            plantdocLeafScopeNote: isLeafEligible
              ? null
              : 'Botanical species identified via Pl@ntNet API v2; PlantDoc leaf screening applies only to supported crop leaves.',
          },
        });
      }
      if (speciesPipeline && !speciesPipeline.isPlant) {
        return res.json({
          modelUsed: plantnetRes?.speciesNotFound ? `${plantnetSummary.modelVersion} + ood-gate` : 'bloomguard-species-ood-gate-v1',
          plantdocMatches: [],
          pathogenPrediction: null,
          speciesPipeline,
          plantnet: plantnetSummary,
          identification: {
            isPlant: false,
            suggestedCrop: 'Non-plant frame',
            matchedRegistryCrop: null,
            botanicalName: '',
            taxonomy: null,
            bboxes: [],
            plantPart: 'non_plant',
            suggestedGrowthStage: 'vegetative',
            confidence: 0,
            visualCue: speciesPipeline.oodRejectionReason || 'No plant or flower detected.',
            alternatives: [],
            plantdocLeafScopeNote: 'Stage-0 OOD rejection gate flagged non-botanical scene.',
          },
        });
      }
      if (speciesPipeline && speciesPipeline.isPlant && speciesPipeline.predictions.length > 0 && speciesPipeline.subjectType === 'flower') {
        const topSp = speciesPipeline.predictions[0];
        const resolved = resolveCropAndTaxonomy({
          rawSuggested: topSp.commonName,
          botanicalName: topSp.scientificName,
          genus: topSp.genus,
          family: topSp.family,
        });
        return res.json({
          modelUsed: topSp.sourceModel,
          plantdocMatches: [],
          pathogenPrediction: null,
          speciesPipeline,
          plantnet: plantnetSummary,
          identification: {
            isPlant: true,
            suggestedCrop: resolved.cropName,
            matchedRegistryCrop: resolved.matchedRegistryCrop,
            botanicalName: resolved.botanicalName || topSp.scientificName,
            taxonomy: resolved.taxonomy,
            bboxes: speciesPipeline.bboxes,
            plantPart: speciesPipeline.plantPart,
            suggestedGrowthStage: 'flowering',
            confidence: Math.min(0.75, Math.max(0.4, topSp.score)),
            visualCue: `Floral detection+classification pipeline matched ${resolved.cropName} (${resolved.botanicalName || topSp.scientificName}).`,
            alternatives: speciesPipeline.predictions.slice(1, 3).map((p) => ({
              crop: p.commonName,
              confidence: p.score,
            })),
            plantdocLeafScopeNote: 'Floral classification used Detection+Classification bbox & taxonomy pipeline.',
          },
        });
      }
      if ((speciesPipeline && speciesPipeline.isPlant && speciesPipeline.predictions.length > 0) || plantdocPred) {
        const topSp = speciesPipeline?.predictions?.[0] || null;
        const isFlowerSubj = speciesPipeline?.subjectType === 'flower';
        return res.json({
          modelUsed: 'bloomguard-botanical-gate-v2',
          plantdocMatches: !isFlowerSubj ? plantdocPred?.topMatches || [] : [],
          pathogenPrediction: !isFlowerSubj ? pathogenPred : null,
          speciesPipeline,
          plantnet: plantnetSummary,
          identification: {
            isPlant: true,
            inconclusive: true,
            suggestedCrop: isFlowerSubj ? 'Flower identification inconclusive' : 'Species identification inconclusive',
            matchedRegistryCrop: null,
            botanicalName: '',
            taxonomy: null,
            bboxes: speciesPipeline?.bboxes || [],
            plantPart: speciesPipeline?.plantPart || 'leaf',
            suggestedGrowthStage: isFlowerSubj ? 'flowering' : 'vegetative',
            confidence: 0.25,
            visualCue: isFlowerSubj
              ? 'Floral tissue detected, but flower species cannot be confirmed without GEMINI_API_KEY or PLANTNET_API_KEY.'
              : 'Living plant foliage detected, but exact species identification is inconclusive without GEMINI_API_KEY or PLANTNET_API_KEY.',
            alternatives: !isFlowerSubj && plantdocPred
              ? plantdocPred.topMatches.slice(0, 3).map((m) => ({
                  crop: `${m.crop} (unconfirmed leaf similarity)`,
                  confidence: Number((m.probability * 0.5).toFixed(2)),
                }))
              : [],
            plantdocLeafScopeNote:
              'Unconfirmed local screening only — open-world species recognition requires cloud botanical vision or Pl@ntNet.',
          },
        });
      }
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  };

  app.post('/api/v1/crops/identify', requireAuth, aiUploadLimiter, handleIdentifyCrop);
  app.post('/api/v1/crop-identify', requireAuth, aiUploadLimiter, handleIdentifyCrop);
  app.post('/api/crop-identify', requireAuth, aiUploadLimiter, handleIdentifyCrop);
  app.post('/api/identify', requireAuth, aiUploadLimiter, handleIdentifyCrop);

  const parseOptionalFiniteNumber = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const multipartDetectParser = [
    express.raw({ type: 'multipart/form-data', limit: '8mb' }),
    (req: Request, _res: Response, next: () => void) => {
      const ct = String(req.headers['content-type'] || '');
      if (!ct.toLowerCase().includes('multipart/form-data') || !Buffer.isBuffer(req.body)) {
        return next();
      }
      const boundaryMatch = ct.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
      if (!boundaryMatch) return next();
      const boundary = `--${boundaryMatch[1] || boundaryMatch[2]}`;
      const rawBuf = req.body as Buffer;
      const boundaryBuf = Buffer.from(boundary);
      const parsedFields: Record<string, any> = {};

      let pos = rawBuf.indexOf(boundaryBuf);
      while (pos !== -1) {
        const partStart = pos + boundaryBuf.length;
        if (rawBuf.subarray(partStart, partStart + 2).equals(Buffer.from('--'))) break;
        const headerStart = rawBuf.subarray(partStart, partStart + 2).equals(Buffer.from('\r\n'))
          ? partStart + 2
          : partStart;
        const headerEnd = rawBuf.indexOf(Buffer.from('\r\n\r\n'), headerStart);
        if (headerEnd === -1) break;
        const headersText = rawBuf.subarray(headerStart, headerEnd).toString('utf8');
        const nextBoundary = rawBuf.indexOf(boundaryBuf, headerEnd + 4);
        if (nextBoundary === -1) break;
        let contentEnd = nextBoundary;
        if (rawBuf.subarray(contentEnd - 2, contentEnd).equals(Buffer.from('\r\n'))) {
          contentEnd -= 2;
        }
        const contentBuf = rawBuf.subarray(headerEnd + 4, contentEnd);
        const nameMatch = headersText.match(/name="([^"]+)"/i);
        const filenameMatch = headersText.match(/filename="([^"]*)"/i);
        const partMimeMatch = headersText.match(/content-type:\s*([^\r\n;]+)/i);

        if (nameMatch) {
          const fieldName = nameMatch[1];
          if (filenameMatch) {
            const mime = (partMimeMatch?.[1] || 'image/jpeg').trim().toLowerCase();
            parsedFields.imageBase64 = contentBuf.toString('base64');
            parsedFields.mimeType = mime;
            parsedFields.imageDataUrl = `data:${mime};base64,${parsedFields.imageBase64}`;
          } else {
            const valStr = contentBuf.toString('utf8');
            if (valStr === 'true') parsedFields[fieldName] = true;
            else if (valStr === 'false') parsedFields[fieldName] = false;
            else parsedFields[fieldName] = valStr;
          }
        }
        pos = nextBoundary;
      }
      req.body = parsedFields;
      next();
    },
  ];

  // Unified multi-mode botanical, flower, and plant disease detection endpoint
  const handleUnifiedDetect = async (req: AuthRequest, res: Response) => {
    try {
      const b = req.body || {};
      const check = decodeAndVerifyImagePayload(b);
      if (!check.ok) {
        return res.status(check.status).json({ error: check.error, code: check.errorCode });
      }

      const rawMode = String(b.mode || b.detectionMode || 'complete_analysis').trim().toLowerCase();
      const rawScanMode = String(b.scanMode || '').trim().toLowerCase();
      const scanMode: ScanFocusMode =
        rawScanMode === 'flower' || rawScanMode === 'crop' || rawScanMode === 'auto'
          ? rawScanMode
          : rawMode === 'identify_flower'
            ? 'flower'
            : rawMode === 'detect_disease'
              ? 'crop'
              : 'auto';

      const mode: DetectionMode =
        rawMode === 'identify_plant' ||
        rawMode === 'identify_flower' ||
        rawMode === 'detect_disease' ||
        rawMode === 'complete_analysis'
          ? rawMode
          : scanMode === 'flower'
            ? 'identify_flower'
            : scanMode === 'crop'
              ? 'detect_disease'
              : 'complete_analysis';

      const language = typeof b.language === 'string' && LANGUAGE_CODES.has(b.language) ? b.language : 'en';
      const latNum = parseOptionalFiniteNumber(b.latitude);
      const lngNum = parseOptionalFiniteNumber(b.longitude);
      const hasCoords = latNum !== null && lngNum !== null;

      let weatherRes: Awaited<ReturnType<typeof fetchOpenMeteoWeather>> | null = null;
      let weatherSummary: string | undefined;
      let past72h: Past72hWeatherSoilMetrics | null = null;
      if (hasCoords && latNum !== null && lngNum !== null) {
        weatherRes = await fetchOpenMeteoWeather(latNum, lngNum).catch(() => null);
        if (weatherRes) {
          past72h = weatherRes.past72hSummary || null;
          weatherSummary = `Temp ${weatherRes.current.temperatureC}°C, RH ${weatherRes.current.relativeHumidity}%, Rain 24h ${weatherRes.current.rainfallMm}mm`;
        }
      }

      const reqTemp = parseOptionalFiniteNumber(b.temperature ?? b.temperatureC);
      const reqHumidity = parseOptionalFiniteNumber(b.humidity ?? b.humidityPct);
      const reqSoil = parseOptionalFiniteNumber(b.soilMoisture ?? b.soilMoisturePct);
      const reqLocation =
        typeof b.location === 'string' && b.location.trim()
          ? b.location.trim()
          : [b.district, b.state].filter((x) => typeof x === 'string' && x.trim()).join(', ') || null;

      const resolvedTemp = reqTemp ?? weatherRes?.current?.temperatureC ?? null;
      const resolvedHumidity = reqHumidity ?? weatherRes?.current?.relativeHumidity ?? null;
      const resolvedSoil = reqSoil ?? weatherRes?.current?.soilMoisturePct ?? past72h?.avgSoilMoisturePct ?? null;

      if (!weatherSummary && (resolvedTemp !== null || resolvedHumidity !== null || resolvedSoil !== null)) {
        weatherSummary = [
          resolvedTemp !== null ? `Temp ${resolvedTemp}°C` : '',
          resolvedHumidity !== null ? `RH ${resolvedHumidity}%` : '',
          resolvedSoil !== null ? `Soil moisture ${resolvedSoil}%` : '',
        ]
          .filter(Boolean)
          .join(', ');
      }

      let clientIssuesList: string[] | undefined;
      if (Array.isArray(b.clientQualityIssues)) {
        clientIssuesList = b.clientQualityIssues;
      } else if (typeof b.clientQualityIssues === 'string' && b.clientQualityIssues.trim()) {
        try {
          const parsedIssues = JSON.parse(b.clientQualityIssues);
          if (Array.isArray(parsedIssues)) clientIssuesList = parsedIssues;
        } catch {
          clientIssuesList = [b.clientQualityIssues];
        }
      }

      const result: UnifiedDetectionResult = await runUnifiedDetectionPipeline({
        imageBuffer: check.buffer,
        mimeType: check.mimeType,
        mode,
        scanMode,
        cropHint: typeof b.crop === 'string' ? b.crop : typeof b.cropHint === 'string' ? b.cropHint : null,
        growthStageHint: typeof b.growthStage === 'string' ? b.growthStage : null,
        organHint: typeof b.plantPart === 'string' ? b.plantPart : typeof b.organ === 'string' ? b.organ : null,
        notes: typeof b.notes === 'string' ? b.notes : undefined,
        weatherSummary,
        fieldContext: {
          temperatureC: resolvedTemp,
          humidityPct: resolvedHumidity,
          soilMoisturePct: resolvedSoil,
          locationName: reqLocation,
          weatherSummary: weatherSummary || null,
        },
        past72h,
        districtHint: typeof b.district === 'string' ? b.district : null,
        stateHint: typeof b.state === 'string' ? b.state : null,
        language,
        clientQualityScore: parseOptionalFiniteNumber(b.clientQualityScore) ?? undefined,
        clientQualityIssues: clientIssuesList,
        clientQualityRejected: Boolean(b.clientQualityRejected),
      });

      if (!result.validation.valid && b.rejectInvalidWith400) {
        return res.status(400).json({
          error: result.validation.reason || 'Image validation failed.',
          code: result.validation.errorCode || 'VALIDATION_FAILED',
          result,
          structuredScan: result.structuredScan || null,
        });
      }

      let observation: any = null;
      let proactivePestAlerts: any[] = [];
      const sanitizedWarnings = result.warnings.map((w) =>
        String(w)
          .replace(/GEMINI_API_KEY|PLANTNET_API_KEY/gi, 'service configuration')
          .replace(/cloud floral vision|active models/gi, 'automated verification')
      );
      const aiWarning =
        sanitizedWarnings.find((w) => /inconclusive|unconfirmed|unavailable/i.test(w)) || null;

      const isValidPlant =
        result.isValidPlant !== false &&
        result.structuredScan?.isValidPlant !== false &&
        result.inputGate?.subjectType !== 'non_plant' &&
        result.inputGate?.subjectType !== 'unclear';

      if (b.saveObservation && req.dbUser?.id && isValidPlant) {
        try {
          const plantId = result.plantIdentification;
          const flowerId = result.flowerIdentification;
          const dis = result.diseaseAssessment;
          const struct = result.structuredScan;
          const explicitCropHint =
            typeof b.crop === 'string' && b.crop.trim() && !/^(auto|field crop)$/i.test(b.crop.trim())
              ? b.crop.trim()
              : '';
          const resolvedCrop =
            struct?.subjectType === 'non_plant' || (plantId && !plantId.isPlant)
              ? 'Unknown'
              : struct?.speciesCommon && struct.subjectType !== 'unclear' && struct.subjectType !== 'unreadable'
                ? struct.speciesCommon
                : plantId && !plantId.inconclusive && plantId.isPlant
                  ? plantId.commonName
                  : flowerId && !flowerId.inconclusive && flowerId.isFloweringSubject
                    ? flowerId.flowerName
                    : explicitCropHint || 'Species identification inconclusive';
          const resolvedStage =
            plantId?.suggestedGrowthStage ||
            (flowerId?.isFloweringSubject ? 'flowering' : typeof b.growthStage === 'string' && b.growthStage !== 'auto' ? b.growthStage : 'vegetative');
          const cropProf = getCropProfile(resolvedCrop);
          const weatherAdvisory = evaluateScanWeatherAdvisory({
            crop: cropProf.nameEn,
            growthStage: resolvedStage,
            weather: weatherRes,
          });
          const envContext = evaluateEnvironmentalContext(cropProf.nameEn, resolvedStage, weatherRes?.current || null);
          const saved = await store.createObservation({
            clientUuid: String(b.clientUuid || `detect_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
            userId: req.dbUser.id,
            plotId: b.plotId ? parsePositiveInt(b.plotId) : null,
            plantId: null,
            crop: resolvedCrop,
            supportLevel: cropProf.supportLevel,
            growthStage: resolvedStage,
            plantPart: dis?.plantPart || plantId?.plantPart || 'unknown',
            visualCondition: dis?.visualCondition || 'uncertain',
            confidence: dis?.confidence ?? plantId?.confidence ?? flowerId?.confidence ?? 0,
            uncertaintyReason: dis?.uncertaintyNote || sanitizedWarnings[0] || '',
            imageQualityScore: result.validation.valid && typeof b.clientQualityScore === 'number' ? b.clientQualityScore : result.validation.valid ? 0.9 : 0.2,
            imageQualityIssues: result.validation.issues,
            boundingRegion: dis?.boundingRegion || null,
            imageDataUrl: check.imageDataUrl,
            extraImageUrls: [],
            notes: typeof b.notes === 'string' ? b.notes.slice(0, 2000) : '',
            environmentalContext: envContext,
            fusionBreakdown: {
              structuredScan: struct || null,
              scanMode,
              inputGate: result.inputGate || null,
              stage1Quality: {
                ok: result.validation.valid,
                score: result.validation.valid ? 0.9 : 0.2,
                issues: result.validation.issues,
                retakeInstructions: result.validation.retakeGuidance || '',
                isBlurryOrUnclear: !result.validation.valid,
              },
              stage2PlantPart: dis?.plantPart || plantId?.plantPart || 'unknown',
              detectedCropDetails: {
                crop: resolvedCrop,
                botanicalName: struct?.speciesScientific || plantId?.scientificName || flowerId?.scientificName || '',
                displayNameWithBotanical:
                  struct?.displayNameWithBotanical ||
                  formatDisplayNameWithBotanical(
                    struct?.speciesCommon || resolvedCrop,
                    struct?.speciesScientific || plantId?.scientificName || flowerId?.scientificName || ''
                  ),
                autoDetected: !explicitCropHint,
                detectedBy: result.modelsUsed.join(' + '),
                confidence: plantId?.confidence ?? flowerId?.confidence ?? null,
                plantPart: dis?.plantPart || plantId?.plantPart || 'unknown',
                visualCue: plantId?.identificationExplanation || flowerId?.explanation || '',
                alternatives: (plantId?.alternativeMatches || []).map((a) => ({
                  crop: a.commonName,
                  confidence: a.confidence ?? 0,
                })),
              },
              stage3VisualAssessment: {
                visualCondition: dis?.visualCondition || 'uncertain',
                detectedProblemName:
                  dis?.suspectedCondition ||
                  (mode === 'identify_plant'
                    ? plantId?.commonName || 'Species Identification'
                    : mode === 'identify_flower'
                      ? flowerId?.flowerName || 'Flower Identification'
                      : 'Unable to assess reliably'),
                severityLevel: dis?.severityLevel || 'none',
                affectedAreaEstimate: dis?.affectedAreaEstimate || '',
                calibratedConfidence: dis?.confidence ?? plantId?.confidence ?? flowerId?.confidence ?? 0,
                visualSymptomsSeen: dis?.symptomsDetected?.join('; ') || plantId?.identificationExplanation || flowerId?.explanation || '',
                immediateAction: result.recommendedActions.immediateActions[0] || '',
                organicOption: result.recommendedActions.culturalOrganicCare[0] || '',
                chemicalOption: '',
                undersideShotNeeded: Boolean(dis?.undersideShotNeeded),
                isBlurryOrUnclear: Boolean(dis?.unableToAssess),
                lowConfidenceFallback: Boolean(dis?.unableToAssess || plantId?.inconclusive || flowerId?.inconclusive),
                differentialDiagnoses: dis?.differentialDiagnoses || [],
                uncertaintyReason: dis?.uncertaintyNote || sanitizedWarnings[0] || '',
                evidenceObservations: struct?.observations || dis?.symptomsDetected || plantId?.visualTraitsObserved || flowerId?.visibleCharacteristics || [],
                culturalOrganicActions: result.recommendedActions.culturalOrganicCare,
                diagnosisCategory: dis?.diagnosisCategory,
                flowerDropRiskLevel: dis?.flowerDropRiskLevel,
                phenologyStage: dis?.phenologyStage,
                phenologyStageLabel: dis?.phenologyStageLabel,
                nutrientFertilizerGuidance: result.recommendedActions.nutrientFertilizerGuidance,
                pesticideLinks: struct?.pesticideLinks || result.pesticideLinks || [],
              },
              stage4EnvironmentalContext: envContext,
              weatherAdvisory,
              weatherSnapshot: weatherRes?.current || {
                temperatureC: resolvedTemp,
                relativeHumidity: resolvedHumidity,
                soilMoisturePct: resolvedSoil,
              },
              plainExplanationEn:
                struct?.qualityNote ||
                dis?.uncertaintyNote ||
                plantId?.identificationExplanation ||
                flowerId?.explanation ||
                'Detection complete.',
              plainExplanationKn: '',
              plainExplanationLocal:
                struct?.qualityNote ||
                dis?.uncertaintyNote ||
                plantId?.identificationExplanation ||
                flowerId?.explanation ||
                'Detection complete.',
              aiWarning,
              detectionReport: result,
            },
            safeNextSteps: buildSafeNextSteps({
              crop: cropProf.nameEn,
              supportLevel: cropProf.supportLevel,
              visualCondition: dis?.visualCondition || 'uncertain',
              growthStage: resolvedStage,
              imageQualityOk: result.validation.valid,
              detectedProblemName: dis?.suspectedCondition || resolvedCrop,
              realWorldRemedies: result.recommendedActions.immediateActions,
              culturalOrganicActions: result.recommendedActions.culturalOrganicCare,
              nutrientFertilizerGuidance: result.recommendedActions.nutrientFertilizerGuidance || undefined,
            }),
            modelVersion: result.modelsUsed.join(' + ') || 'bloomguard-detection-v2',
            syncStatus: 'completed',
            expertStatus: 'none',
            consentForCommunity: Boolean(b.consentForCommunity),
            lightingCondition: String(b.lightingCondition || 'natural_daylight'),
            cameraType: String(b.cameraType || 'mobile_web'),
          });
          observation = saved.observation;
          const [allObs, allPlots] = await Promise.all([
            store.listObservations(req.dbUser.id),
            store.listPlots(req.dbUser.id),
          ]);
          const pestEvaluation = evaluateProactivePestAlerts({
            observations: allObs,
            plots: allPlots,
            weather: weatherRes || null,
          });
          proactivePestAlerts = pestEvaluation.alerts || [];
        } catch {
          result.warnings.push('Could not save this scan to observation history right now.');
        }
      }

      return res.json({
        isValidPlant,
        displayNameWithBotanical: isValidPlant
          ? result.structuredScan?.displayNameWithBotanical || result.displayNameWithBotanical || null
          : null,
        pesticideLinks: isValidPlant
          ? result.structuredScan?.pesticideLinks || result.pesticideLinks || []
          : [],
        structuredScan: result.structuredScan || null,
        detection: result,
        ...(observation ? { observation, proactivePestAlerts } : {}),
        ...(aiWarning ? { aiWarning } : {}),
      });
    } catch {
      return res.status(500).json({
        error: 'Unable to complete photo inspection right now. Please try again.',
        code: 'DETECTION_PIPELINE_ERROR',
      });
    }
  };

  app.post('/api/v1/detect', requireAuth, aiUploadLimiter, ...multipartDetectParser, handleUnifiedDetect);
  app.post('/api/detect', requireAuth, aiUploadLimiter, ...multipartDetectParser, handleUnifiedDetect);
  app.post('/api/v1/scan/detect', requireAuth, aiUploadLimiter, ...multipartDetectParser, handleUnifiedDetect);
  app.post('/api/scan/detect', requireAuth, aiUploadLimiter, ...multipartDetectParser, handleUnifiedDetect);

  app.get('/api/v1/knowledge-base', async (req, res) => {
    const articles = await store.listKnowledgeArticles();
    const crop = typeof req.query.crop === 'string' ? req.query.crop.toLowerCase() : '';
    const lang = typeof req.query.language === 'string' ? req.query.language.toLowerCase() : '';
    const filtered = articles.filter((a: any) => {
      const okCrop = !crop || a.crop.toLowerCase().includes(crop) || a.crop === 'All Supported Crops';
      const okLang = !lang || a.language === lang;
      return okCrop && okLang;
    });
    res.json({ articles: filtered });
  });

  app.post('/api/v1/search/semantic', requireAuth, aiUploadLimiter, async (req: AuthRequest, res) => {
    const b = req.body || {};
    const queryText = typeof b.queryText === 'string' ? b.queryText : typeof b.query === 'string' ? b.query : '';
    const scope =
      b.scope === 'observations' || b.scope === 'knowledge' ? b.scope : 'all';
    const limit = Math.max(1, Math.min(20, Number(b.limit || 8) || 8));
    const excludeObservationId = b.excludeObservationId ? parsePositiveInt(b.excludeObservationId) : null;

    const imageCheck = validateImagePayload(b, false);
    if (!imageCheck.ok) {
      return res.status(imageCheck.status).json({ error: imageCheck.error });
    }

    let audioBase64: string | undefined;
    let audioMimeType: string | undefined;
    if (typeof b.audioBase64 === 'string' && b.audioBase64.trim()) {
      const audioCheck = validateAudioPayload(b);
      if (!audioCheck.ok) {
        return res.status(audioCheck.status).json({ error: audioCheck.error });
      }
      audioBase64 = audioCheck.base64Data;
      audioMimeType = audioCheck.mimeType;
    }

    if (!queryText.trim() && !imageCheck.hasImage && !audioBase64) {
      return res.status(400).json({
        error: 'Provide a search query, plant photo, or voice recording to run semantic matching.',
      });
    }

    try {
      const userId = req.dbUser!.id;
      const [articles, observations] = await Promise.all([
        scope === 'observations' ? Promise.resolve([]) : store.listKnowledgeArticles(),
        scope === 'knowledge' ? Promise.resolve([]) : store.listObservations(userId),
      ]);

      const result = await runMultimodalSemanticSearch({
        queryText,
        imageBase64: imageCheck.hasImage ? imageCheck.base64Data : undefined,
        imageMimeType: imageCheck.hasImage ? imageCheck.mimeType : undefined,
        audioBase64,
        audioMimeType,
        articles,
        observations,
        excludeObservationId,
        limit,
        scope,
      });

      return res.json(result);
    } catch (err: any) {
      const formatted = formatGeminiError(err);
      return res.status(err?.statusCode || formatted.status).json({
        error: formatted.message,
        code: err?.code || formatted.code,
      });
    }
  });

  app.post('/api/v1/knowledge-base/search', requireAuth, aiUploadLimiter, async (req: AuthRequest, res) => {
    const query = sanitizeUntrustedText(req.body?.query || '', 300);
    const rawLang = typeof req.body?.language === 'string' ? req.body.language : 'en';
    const langCode = LANGUAGE_CODES.has(rawLang) ? rawLang : 'en';
    if (!query) return res.status(400).json({ error: 'Search query is required.' });
    try {
      if (!hasGeminiApiKey()) {
        throw new Error('GEMINI_API_KEY not configured');
      }
      const result = await Promise.race([
        searchVerifiedKnowledge(query, langCode),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Knowledge search timed out')), 6500)),
      ]);
      return res.json(result);
    } catch {
      const freeLlm = await queryFreeOpenAiCompatibleFallback(
        `Summarize verified ICAR, State Agricultural University, or KVK pest & disease management best practices for: ${query}. Do not prescribe chemical dosages or commercial brand names.`,
        undefined,
        langCode
      ).catch(() => null);

      const [articles, wiki] = await Promise.all([
        store.listKnowledgeArticles(),
        searchWikipediaAgriKnowledge(query).catch(() => ({ summary: '', sources: [] })),
      ]);
      const q = query.toLowerCase();
      const matched = articles.filter(
        (a: any) =>
          String(a.title || '').toLowerCase().includes(q) ||
          String(a.crop || '').toLowerCase().includes(q) ||
          String(a.topic || '').toLowerCase().includes(q) ||
          String(a.description || '').toLowerCase().includes(q)
      );
      const top = (matched.length > 0 ? matched : articles).slice(0, 3);
      const localSummary = top.map((a: any) => `${a.title}: ${a.description || ''}`).join('\n\n');
      let combinedSummary = freeLlm?.text
        ? `${freeLlm.text}${wiki.summary ? `\n\nPublic Reference Notes:\n${wiki.summary}` : ''}`
        : wiki.summary
          ? `${localSummary}\n\nPublic Reference Results:\n${wiki.summary}`
          : localSummary;
      if (!freeLlm?.text && langCode !== 'en' && combinedSummary) {
        const translated = await translateTextFree(combinedSummary.slice(0, 1200), langCode);
        if (translated) combinedSummary = translated;
      }
      const combinedSources = [
        ...top.map((a: any) => ({ title: a.institution || a.title, uri: a.sourceUrl || '' })),
        ...wiki.sources,
      ];
      return res.json({
        modelUsed: freeLlm?.modelUsed || (wiki.sources.length > 0 ? 'bloomguard-kb-and-wikipedia-public' : 'bloomguard-local-kb-v1'),
        summary: combinedSummary,
        sources: combinedSources,
      });
    }
  });

  // Current User Profile & Preferences
  app.get('/api/v1/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.dbUser });
  });

  app.patch('/api/v1/me', requireAuth, async (req: AuthRequest, res) => {
    if (!req.dbUser) return res.status(401).json({ error: 'Unauthorized.' });
    const updates: any = {};
    if (typeof req.body.preferredLanguage === 'string' && LANGUAGE_CODES.has(req.body.preferredLanguage)) {
      updates.preferredLanguage = req.body.preferredLanguage;
    }
    if (typeof req.body.lowDataMode === 'boolean') {
      updates.lowDataMode = req.body.lowDataMode;
    }
    if (typeof req.body.communityConsent === 'boolean') {
      updates.communityConsent = req.body.communityConsent;
    }
    const updated = await store.updateUserPreferences(req.dbUser.id, updates);
    await store.logAudit(req.dbUser.uid, 'update_preferences', 'user', String(req.dbUser.id), updates);
    res.json({ user: updated });
  });

  app.delete('/api/v1/me/data', requireAuth, async (req: AuthRequest, res) => {
    if (!req.dbUser) return res.status(401).json({ error: 'Unauthorized.' });
    const summary = await store.deleteAllUserData(req.dbUser.id);
    await store.logAudit(req.dbUser.uid, 'delete_all_user_data', 'user', String(req.dbUser.id), summary);
    res.json({ deleted: true, summary });
  });

  // Farms
  app.get('/api/v1/farms', requireAuth, async (req: AuthRequest, res) => {
    const farms = await store.listFarms(req.dbUser!.id);
    res.json({ farms });
  });

  app.get('/api/v1/farms/early-warning', requireAuth, async (req: AuthRequest, res) => {
    const [farms, plots, allObs] = await Promise.all([
      store.listFarms(req.dbUser!.id),
      store.listPlots(req.dbUser!.id),
      store.listObservations(req.dbUser!.id),
    ]);
    const farmAlerts = farms.map((farm: any) => {
      const farmPlots = plots.filter((p: any) => p.farmId === farm.id);
      const plotAlerts = farmPlots.map((plot: any) => {
        const plotObs = allObs.filter((o: any) => o.plotId === plot.id);
        return evaluatePlotEarlyWarning({
          plotId: plot.id,
          plotName: plot.name,
          crop: plot.crop,
          observations: plotObs.map((o: any) => ({
            id: o.id,
            plantId: o.plantId,
            crop: o.crop,
            supportLevel: o.supportLevel,
            growthStage: o.growthStage,
            visualCondition: o.visualCondition,
            confidence: o.confidence,
            expertStatus: o.expertStatus,
            capturedAt: String(o.capturedAt || o.createdAt),
          })),
          environmentalTriggeredCount: 0,
        });
      });
      return evaluateFarmEarlyWarning({ farmId: farm.id, farmName: farm.name, plotAlerts });
    });
    res.json({ farmAlerts });
  });

  app.post('/api/v1/farms', requireAuth, async (req: AuthRequest, res) => {
    const { name, village, taluk, district, state, latitude, longitude, isPilotFarm, pilotConsent } = req.body || {};
    if (!name || !village || !taluk) {
      return res.status(400).json({ error: 'Farm name, village, and taluk are required.' });
    }
    const farm = await store.createFarm(req.dbUser!.id, {
      name: String(name).slice(0, 120),
      village: String(village).slice(0, 120),
      taluk: String(taluk).slice(0, 120),
      district: String(district || 'Belagavi').slice(0, 120),
      state: String(state || 'Karnataka').slice(0, 120),
      latitude: typeof latitude === 'number' ? latitude : null,
      longitude: typeof longitude === 'number' ? longitude : null,
      isPilotFarm: Boolean(isPilotFarm),
      pilotConsent: Boolean(pilotConsent),
    });
    await store.logAudit(req.dbUser!.uid, 'create_farm', 'farm', String(farm.id), { taluk, village });
    res.status(201).json({ farm });
  });

  app.delete('/api/v1/farms/:id', requireAuth, async (req: AuthRequest, res) => {
    const farmId = parsePositiveInt(req.params.id);
    if (!farmId) return res.status(400).json({ error: 'Invalid farm id.' });
    const deleted = await store.deleteFarm(farmId, req.dbUser!.id);
    if (!deleted) return res.status(404).json({ error: 'Farm not found.' });
    await store.logAudit(req.dbUser!.uid, 'delete_farm', 'farm', String(farmId), {});
    res.json({ deleted: true, id: farmId });
  });

  // Plots & Plant Tracking
  app.get('/api/v1/plots', requireAuth, async (req: AuthRequest, res) => {
    const plots = await store.listPlots(req.dbUser!.id);
    res.json({ plots });
  });

  app.post('/api/v1/plots', requireAuth, async (req: AuthRequest, res) => {
    const { farmId, name, crop, variety, plantingDate, floweringStartDate, growthStage, areaAcres, irrigationMethod, latitude, longitude, notes } =
      req.body || {};
    if (!farmId || !name || !crop) {
      return res.status(400).json({ error: 'farmId, plot name, and crop are required.' });
    }
    const userFarms = await store.listFarms(req.dbUser!.id);
    if (!userFarms.some((f: any) => f.id === Number(farmId))) {
      return res.status(404).json({ error: 'Farm not found for current user.' });
    }
    const cropProfile = getCropProfile(String(crop));
    const plot = await store.createPlot(req.dbUser!.id, {
      farmId: Number(farmId),
      name: String(name).slice(0, 120),
      crop: cropProfile.nameEn,
      variety: String(variety || '').slice(0, 120),
      supportLevel: cropProfile.supportLevel,
      plantingDate: String(plantingDate || ''),
      floweringStartDate: String(floweringStartDate || ''),
      growthStage: String(growthStage || cropProfile.stages[0]?.id || 'flowering'),
      areaAcres: typeof areaAcres === 'number' ? areaAcres : null,
      irrigationMethod: String(irrigationMethod || 'drip'),
      latitude: typeof latitude === 'number' ? latitude : null,
      longitude: typeof longitude === 'number' ? longitude : null,
      notes: String(notes || '').slice(0, 1000),
    });
    res.status(201).json({ plot });
  });

  app.get('/api/v1/plots/:plot_id', requireAuth, async (req: AuthRequest, res) => {
    const plotId = parsePositiveInt(req.params.plot_id);
    if (!plotId) return res.status(400).json({ error: 'Invalid plot_id.' });
    const plot = await store.getPlot(plotId, req.dbUser!.id);
    if (!plot) return res.status(404).json({ error: 'Plot not found.' });
    const plants = await store.listPlants(req.dbUser!.id, plot.id);
    const allObs = await store.listObservations(req.dbUser!.id);
    const observations = allObs.filter((o: any) => o.plotId === plot.id);
    res.json({ plot, plants, observations });
  });

  app.get('/api/v1/plots/:plot_id/health-summary', requireAuth, async (req: AuthRequest, res) => {
    const plotId = parsePositiveInt(req.params.plot_id);
    if (!plotId) return res.status(400).json({ error: 'Invalid plot_id.' });
    const plot = await store.getPlot(plotId, req.dbUser!.id);
    if (!plot) return res.status(404).json({ error: 'Plot not found.' });
    const allObs = await store.listObservations(req.dbUser!.id);
    const plotObs = allObs.filter((o: any) => o.plotId === plot.id);
    let envTriggered = 0;
    if (typeof plot.latitude === 'number' && typeof plot.longitude === 'number') {
      try {
        const w = await fetchOpenMeteoWeather(plot.latitude, plot.longitude);
        const env = evaluateEnvironmentalContext(plot.crop, plot.growthStage, w.current);
        envTriggered = env.triggeredRules.length;
      } catch {
        envTriggered = 0;
      }
    }
    const alert = evaluatePlotEarlyWarning({
      plotId: plot.id,
      plotName: plot.name,
      crop: plot.crop,
      observations: plotObs.map((o: any) => ({
        id: o.id,
        plantId: o.plantId,
        crop: o.crop,
        supportLevel: o.supportLevel,
        growthStage: o.growthStage,
        visualCondition: o.visualCondition,
        confidence: o.confidence,
        expertStatus: o.expertStatus,
        capturedAt: String(o.capturedAt || o.createdAt),
      })),
      environmentalTriggeredCount: envTriggered,
    });
    res.json({ alert, observationCount: plotObs.length });
  });

  app.get('/api/v1/plots/:plot_id/risk-history', requireAuth, async (req: AuthRequest, res) => {
    const plotId = parsePositiveInt(req.params.plot_id);
    if (!plotId) return res.status(400).json({ error: 'Invalid plot_id.' });
    const plot = await store.getPlot(plotId, req.dbUser!.id);
    if (!plot) return res.status(404).json({ error: 'Plot not found.' });
    const allObs = await store.listObservations(req.dbUser!.id);
    const plotObs = allObs.filter((o: any) => o.plotId === plot.id);
    const history = plotObs.map((o: any) => ({
      observationId: o.id,
      plantId: o.plantId,
      capturedAt: o.capturedAt || o.createdAt,
      visualCondition: o.visualCondition,
      confidence: o.confidence,
      environmentalStatus: o.environmentalContext?.status || 'unavailable',
      expertStatus: o.expertStatus,
    }));
    res.json({ plotId: plot.id, history });
  });

  app.patch('/api/v1/plots/:plot_id', requireAuth, async (req: AuthRequest, res) => {
    const plotId = parsePositiveInt(req.params.plot_id);
    if (!plotId) return res.status(400).json({ error: 'Invalid plot_id.' });
    const plot = await store.getPlot(plotId, req.dbUser!.id);
    if (!plot) return res.status(404).json({ error: 'Plot not found.' });
    const b = req.body || {};
    const patch: Record<string, any> = {};
    if (typeof b.plantingDate === 'string') patch.plantingDate = b.plantingDate.slice(0, 20);
    if (typeof b.floweringStartDate === 'string') patch.floweringStartDate = b.floweringStartDate.slice(0, 20);
    if (typeof b.growthStage === 'string' && b.growthStage.trim()) patch.growthStage = b.growthStage.slice(0, 60);
    if (typeof b.irrigationMethod === 'string' && b.irrigationMethod.trim()) patch.irrigationMethod = b.irrigationMethod.slice(0, 60);
    if (typeof b.variety === 'string') patch.variety = b.variety.slice(0, 120);
    if (typeof b.areaAcres === 'number' && Number.isFinite(b.areaAcres)) patch.areaAcres = b.areaAcres;

    const updated = await store.updatePlot(plot.id, req.dbUser!.id, patch);
    res.json({ plot: updated });
  });

  app.delete('/api/v1/plots/:plot_id', requireAuth, async (req: AuthRequest, res) => {
    const plotId = parsePositiveInt(req.params.plot_id);
    if (!plotId) return res.status(400).json({ error: 'Invalid plot_id.' });
    const deleted = await store.deletePlot(plotId, req.dbUser!.id);
    if (!deleted) return res.status(404).json({ error: 'Plot not found.' });
    await store.logAudit(req.dbUser!.uid, 'delete_plot', 'plot', String(plotId), {});
    res.json({ deleted: true, id: plotId });
  });

  app.get('/api/v1/plots/:plot_id/planting-harvest-plan', requireAuth, async (req: AuthRequest, res) => {
    const plotId = parsePositiveInt(req.params.plot_id);
    if (!plotId) return res.status(400).json({ error: 'Invalid plot_id.' });
    const plot = await store.getPlot(plotId, req.dbUser!.id);
    if (!plot) return res.status(404).json({ error: 'Plot not found.' });

    const userFarms = await store.listFarms(req.dbUser!.id);
    const parentFarm = userFarms.find((f: any) => f.id === plot.farmId) || null;
    const lat = Number(plot.latitude ?? parentFarm?.latitude ?? 15.8497);
    const lng = Number(plot.longitude ?? parentFarm?.longitude ?? 74.4977);

    const allObs = await store.listObservations(req.dbUser!.id);
    const plotObs = allObs.filter((o: any) => o.plotId === plot.id);
    const matchingCropObs =
      plotObs.length > 0
        ? plotObs
        : allObs.filter((o: any) => String(o.crop || '').toLowerCase() === String(plot.crop || '').toLowerCase());

    const overridePlantingDate =
      typeof req.query.plantingDate === 'string' && req.query.plantingDate.trim()
        ? req.query.plantingDate.trim()
        : plot.plantingDate || null;
    const overrideStage =
      typeof req.query.growthStage === 'string' && req.query.growthStage.trim()
        ? req.query.growthStage.trim()
        : plot.growthStage || 'flowering';

    const climate = await fetchHistoricalClimateSummary(lat, lng);
    const plan = computePlantingAndHarvestPlan({
      crop: plot.crop,
      variety: plot.variety,
      plantingDate: overridePlantingDate,
      growthStage: overrideStage,
      areaAcres: plot.areaAcres,
      irrigationMethod: plot.irrigationMethod,
      climate,
      observations: matchingCropObs,
    });

    res.json({
      plot,
      observationScope: plotObs.length > 0 ? 'plot_specific' : matchingCropObs.length > 0 ? 'crop_wide_fallback' : 'none',
      climate,
      plan,
    });
  });

  app.get('/api/v1/climate/schedule-preview', requireAuth, async (req: AuthRequest, res) => {
    const crop = String(req.query.crop || 'Tomato');
    const lat = Number(req.query.lat || 15.8497);
    const lng = Number(req.query.lng || 74.4977);
    const plantingDate = typeof req.query.plantingDate === 'string' && req.query.plantingDate.trim() ? req.query.plantingDate.trim() : null;
    const growthStage = String(req.query.growthStage || 'flowering');
    const irrigationMethod = String(req.query.irrigationMethod || 'drip');

    const allObs = await store.listObservations(req.dbUser!.id);
    const cropObs = allObs.filter((o: any) => String(o.crop || '').toLowerCase() === crop.toLowerCase());

    const climate = await fetchHistoricalClimateSummary(lat, lng);
    const plan = computePlantingAndHarvestPlan({
      crop,
      plantingDate,
      growthStage,
      irrigationMethod,
      climate,
      observations: cropObs,
    });

    res.json({
      observationScope: cropObs.length > 0 ? 'crop_wide' : 'none',
      climate,
      plan,
    });
  });

  app.get('/api/v1/plants', requireAuth, async (req: AuthRequest, res) => {
    const plotId = req.query.plotId ? Number(req.query.plotId) : undefined;
    const plants = await store.listPlants(req.dbUser!.id, plotId);
    res.json({ plants });
  });

  app.post('/api/v1/plants', requireAuth, async (req: AuthRequest, res) => {
    const { plotId, plantCode, clusterCode, notes } = req.body || {};
    if (!plotId || !plantCode) {
      return res.status(400).json({ error: 'plotId and plantCode are required.' });
    }
    const plot = await store.getPlot(Number(plotId), req.dbUser!.id);
    if (!plot) return res.status(404).json({ error: 'Plot not found.' });
    const plant = await store.createOrGetPlant(
      req.dbUser!.id,
      plot.id,
      String(plantCode).slice(0, 40),
      String(clusterCode || 'C1').slice(0, 40),
      String(notes || '').slice(0, 500)
    );
    res.status(201).json({ plant });
  });

  app.delete('/api/v1/plants/:id', requireAuth, async (req: AuthRequest, res) => {
    const plantId = parsePositiveInt(req.params.id);
    if (!plantId) return res.status(400).json({ error: 'Invalid plant id.' });
    const deleted = await store.deletePlant(plantId, req.dbUser!.id);
    if (!deleted) return res.status(404).json({ error: 'Plant not found.' });
    await store.logAudit(req.dbUser!.uid, 'delete_plant', 'plant', String(plantId), {});
    res.json({ deleted: true, id: plantId });
  });

  // Observations
  const handleListObservations = async (req: AuthRequest, res: express.Response) => {
    const observations = await store.listObservations(req.dbUser!.id);
    res.json({ observations });
  };
  app.get('/api/v1/observations', requireAuth, handleListObservations);
  app.get('/api/observations', requireAuth, handleListObservations);

  app.get('/api/v1/observations/:id', requireAuth, async (req: AuthRequest, res) => {
    const obsId = parsePositiveInt(req.params.id);
    if (!obsId) return res.status(400).json({ error: 'Invalid observation id.' });
    const obs = await store.getObservation(obsId);
    if (!obs) return res.status(404).json({ error: 'Observation not found.' });
    const isStaff = req.dbUser!.role === 'agronomist' || req.dbUser!.role === 'admin';
    if (obs.userId !== req.dbUser!.id && !isStaff) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    res.json({ observation: obs });
  });

  app.patch('/api/v1/observations/:id/feedback', requireAuth, async (req: AuthRequest, res) => {
    const obsId = parsePositiveInt(req.params.id);
    if (!obsId) return res.status(400).json({ error: 'Invalid observation id.' });
    const obs = await store.getObservation(obsId);
    if (!obs) return res.status(404).json({ error: 'Observation not found.' });
    if (obs.userId !== req.dbUser!.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    const rating = String(req.body?.rating || '').trim();
    if (rating !== 'accurate' && rating !== 'partially_right' && rating !== 'wrong') {
      return res.status(400).json({ error: 'rating must be accurate, partially_right, or wrong.' });
    }
    const comment = sanitizeUntrustedText(req.body?.comment || '', 400);
    const updated = await store.updateObservationFeedback(
      obsId,
      req.dbUser!.id,
      rating as 'accurate' | 'partially_right' | 'wrong',
      comment
    );
    const queuedForReview = rating === 'wrong';
    if (queuedForReview) {
      try {
        const existingCases = await store.listExpertCases(req.dbUser!);
        const alreadyQueued = existingCases.some((c: any) => Number(c.observationId) === obsId);
        if (!alreadyQueued) {
          await store.createExpertCase({
            observationId: obsId,
            farmerUserId: req.dbUser!.id,
            plotId: obs.plotId ?? null,
            crop: obs.crop || 'Unknown crop',
            variety: obs.variety || '',
            growthStage: obs.growthStage || 'flowering',
            region: obs.region || 'Unspecified',
            visibleSymptoms: comment || obs.visibleSymptoms || 'Farmer flagged AI diagnosis as inaccurate.',
            environmentalInfo: null,
            aiSummary: {
              source: 'farmer_feedback_flag',
              detectedProblemName: obs.detectedProblemName,
              confidence: obs.confidence,
            },
            imageDataUrl: '',
            status: 'awaiting_review',
            urgency: 'medium',
            labConfirmed: false,
          });
        }
      } catch {
        // Non-fatal: feedback is still saved on the observation
      }
    }
    await store.logAudit(req.dbUser!.uid, 'feedback_observation', 'observation', String(obsId), { rating, queuedForReview });
    res.json({ observation: updated, queuedForReview });
  });

  app.patch('/api/v1/observations/:id/plot', requireAuth, async (req: AuthRequest, res) => {
    const obsId = parsePositiveInt(req.params.id);
    const plotId = parsePositiveInt(req.body?.plotId);
    if (!obsId || !plotId) {
      return res.status(400).json({ error: 'Valid observation id and plotId are required.' });
    }
    const obs = await store.getObservation(obsId);
    if (!obs) return res.status(404).json({ error: 'Observation not found.' });
    if (obs.userId !== req.dbUser!.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    const updated = await store.updateObservationPlot(obsId, req.dbUser!.id, plotId);
    if (!updated) {
      return res.status(404).json({ error: 'Plot not found for this account.' });
    }
    await store.logAudit(req.dbUser!.uid, 'assign_observation_plot', 'observation', String(obsId), { plotId });
    res.json({ observation: updated });
  });

  app.delete('/api/v1/observations/:id', requireAuth, async (req: AuthRequest, res) => {
    const obsId = parsePositiveInt(req.params.id);
    if (!obsId) return res.status(400).json({ error: 'Invalid observation id.' });
    const obs = await store.getObservation(obsId);
    if (!obs) return res.status(404).json({ error: 'Observation not found.' });
    if (obs.userId !== req.dbUser!.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    await store.deleteObservation(obsId, req.dbUser!.id);
    await store.logAudit(req.dbUser!.uid, 'delete_observation', 'observation', String(obsId), {});
    res.json({ deleted: true, id: obsId });
  });

  app.delete('/api/v1/observations', requireAuth, async (req: AuthRequest, res) => {
    const deletedCount = await store.deleteAllObservations(req.dbUser!.id);
    await store.logAudit(req.dbUser!.uid, 'delete_all_observations', 'observation', 'all', { deletedCount });
    res.json({ deleted: true, deletedCount });
  });

  app.get('/api/v1/alerts/pest-trends', requireAuth, async (req: AuthRequest, res) => {
    const windowDays = Math.min(90, Math.max(7, Number(req.query.windowDays || 21)));
    const [observations, plots, farms] = await Promise.all([
      store.listObservations(req.dbUser!.id),
      store.listPlots(req.dbUser!.id),
      store.listFarms(req.dbUser!.id),
    ]);

    const latParam = Number(req.query.lat);
    const lngParam = Number(req.query.lng);
    const fallbackPlot = plots.find((p: any) => typeof p.latitude === 'number' && typeof p.longitude === 'number');
    const fallbackFarm = farms.find((f: any) => typeof f.latitude === 'number' && typeof f.longitude === 'number');
    const lat = Number.isFinite(latParam) ? latParam : fallbackPlot?.latitude ?? fallbackFarm?.latitude ?? null;
    const lng = Number.isFinite(lngParam) ? lngParam : fallbackPlot?.longitude ?? fallbackFarm?.longitude ?? null;

    let currentWeather: { temperatureC?: number | null; relativeHumidity?: number | null; rainfallMm?: number | null } | null = null;
    if (typeof lat === 'number' && typeof lng === 'number') {
      try {
        const w = await fetchOpenMeteoWeather(lat, lng);
        currentWeather = w.current;
      } catch {
        currentWeather = null;
      }
    }

    const evaluation = evaluateProactivePestAlerts({
      observations,
      plots,
      weather: currentWeather,
      windowDays,
    });

    res.json({
      ...evaluation,
      weatherChecked: Boolean(currentWeather),
    });
  });

  const handleCreateObservation = async (req: AuthRequest, res: Response) => {
    try {
      const result = await processObservationPipeline({
        userId: req.dbUser!.id,
        userUid: req.dbUser!.uid,
        body: req.body || {},
      });
      const [allObs, allPlots] = await Promise.all([
        store.listObservations(req.dbUser!.id),
        store.listPlots(req.dbUser!.id),
      ]);
      const pestEvaluation = evaluateProactivePestAlerts({
        observations: allObs,
        plots: allPlots,
        weather: result.observation?.weatherSnapshot || null,
      });
      return res.status(result.deduplicated ? 200 : 201).json({
        ...result,
        proactivePestAlerts: pestEvaluation.alerts,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ error: err?.message || 'Observation processing failed.' });
    }
  };

  app.post('/api/v1/observations', requireAuth, aiUploadLimiter, handleCreateObservation);
  app.post('/api/observations', requireAuth, aiUploadLimiter, handleCreateObservation);
  app.post('/api/v1/scan', requireAuth, aiUploadLimiter, handleCreateObservation);
  app.post('/api/scan', requireAuth, aiUploadLimiter, handleCreateObservation);

  // Flower-Drop Investigations (gemini-4-hydrogen)
  app.get('/api/v1/investigations', requireAuth, async (req: AuthRequest, res) => {
    const investigations = await store.listInvestigations(req.dbUser!.id);
    res.json({ investigations });
  });

  app.get('/api/v1/investigations/:id', requireAuth, async (req: AuthRequest, res) => {
    const invId = parsePositiveInt(req.params.id);
    if (!invId) return res.status(400).json({ error: 'Invalid investigation id.' });
    const inv = await store.getInvestigation(invId);
    if (!inv || (inv.userId !== req.dbUser!.id && req.dbUser!.role === 'farmer')) {
      return res.status(404).json({ error: 'Investigation not found.' });
    }
    res.json({ investigation: inv });
  });

  app.delete('/api/v1/investigations/:id', requireAuth, async (req: AuthRequest, res) => {
    const invId = parsePositiveInt(req.params.id);
    if (!invId) return res.status(400).json({ error: 'Invalid investigation id.' });
    const deleted = await store.deleteInvestigation(invId, req.dbUser!.id);
    if (!deleted) return res.status(404).json({ error: 'Investigation not found.' });
    await store.logAudit(req.dbUser!.uid, 'delete_investigation', 'investigation', String(invId), {});
    res.json({ deleted: true, id: invId });
  });

  app.delete('/api/v1/investigations', requireAuth, async (req: AuthRequest, res) => {
    const deletedCount = await store.deleteAllInvestigations(req.dbUser!.id);
    await store.logAudit(req.dbUser!.uid, 'delete_all_investigations', 'investigation', 'all', { deletedCount });
    res.json({ deleted: true, deletedCount });
  });

  app.post('/api/v1/investigations', requireAuth, aiUploadLimiter, async (req: AuthRequest, res) => {
    const b = req.body || {};
    if (!b.crop || !Array.isArray(b.symptoms) || b.symptoms.length === 0) {
      return res.status(400).json({ error: 'crop and at least one symptom are required.' });
    }
    let validatedPlotId: number | null = null;
    if (b.plotId !== undefined && b.plotId !== null && b.plotId !== '') {
      validatedPlotId = parsePositiveInt(b.plotId);
      if (!validatedPlotId) return res.status(400).json({ error: 'Invalid plotId.' });
      const plot = await store.getPlot(validatedPlotId, req.dbUser!.id);
      if (!plot) return res.status(404).json({ error: 'Plot not found for current user.' });
    }
    let validatedObsId: number | null = null;
    if (b.observationId !== undefined && b.observationId !== null && b.observationId !== '') {
      validatedObsId = parsePositiveInt(b.observationId);
      if (!validatedObsId) return res.status(400).json({ error: 'Invalid observationId.' });
      const obs = await store.getObservation(validatedObsId);
      if (!obs || obs.userId !== req.dbUser!.id) {
        return res.status(404).json({ error: 'Observation not found for current user.' });
      }
    }

    const imgCheck = validateImagePayload(b, false);
    if (!imgCheck.ok) {
      return res.status(imgCheck.status).json({ error: imgCheck.error });
    }
    const base64Image = imgCheck.hasImage ? imgCheck.base64Data : undefined;
    const imageMimeType = imgCheck.hasImage ? imgCheck.mimeType : undefined;

    const affectedPlantsCount =
      b.affectedPlantsCount !== undefined && b.affectedPlantsCount !== null && b.affectedPlantsCount !== ''
        ? Math.max(0, Number(b.affectedPlantsCount))
        : null;
    const affectedFlowersCount =
      b.affectedFlowersCount !== undefined && b.affectedFlowersCount !== null && b.affectedFlowersCount !== ''
        ? Math.max(0, Number(b.affectedFlowersCount))
        : null;

    const rawLang = typeof b.language === 'string' ? b.language : 'en';
    const langCode = LANGUAGE_CODES.has(rawLang) ? rawLang : 'en';

    // Check past 72h weather & soil physiological thresholds before blaming a fungus
    let invLat: number | null = typeof b.latitude === 'number' && Number.isFinite(b.latitude) ? b.latitude : null;
    let invLng: number | null = typeof b.longitude === 'number' && Number.isFinite(b.longitude) ? b.longitude : null;
    let invDistrict: string | null = typeof b.district === 'string' ? b.district : null;
    let invState: string | null = typeof b.state === 'string' ? b.state : null;
    if (validatedPlotId) {
      const plot = await store.getPlot(validatedPlotId, req.dbUser!.id).catch(() => null);
      if (plot) {
        const farms = await store.listFarms(req.dbUser!.id).catch(() => []);
        const farm = farms.find((f: any) => f.id === plot.farmId);
        if (farm) {
          if (invLat === null && typeof farm.latitude === 'number') invLat = farm.latitude;
          if (invLng === null && typeof farm.longitude === 'number') invLng = farm.longitude;
          invDistrict = invDistrict || farm.district || null;
          invState = invState || farm.state || null;
        }
      }
    }

    const invWeatherRes =
      invLat !== null && invLng !== null ? await fetchOpenMeteoWeather(invLat, invLng).catch(() => null) : null;
    let invPast72h: Past72hWeatherSoilMetrics | null = invWeatherRes?.past72hSummary || null;
    if (invLat !== null && invLng !== null && invPast72h && invPast72h.avgSoilMoisturePct == null) {
      const nasaSoil = await fetchNasaPowerAgroClim(invLat, invLng).catch(() => null);
      if (nasaSoil && nasaSoil.avgRootZoneSoilWetnessPct !== null) {
        invPast72h = { ...invPast72h, nasaRootZoneWetnessPct: nasaSoil.avgRootZoneSoilWetnessPct };
      }
    }
    const physiologicalRulebook = evaluatePhysiologicalFlowerDropRisk({
      cropName: String(b.crop),
      growthStage: String(b.growthStage || 'flowering'),
      past72h: invPast72h,
      districtHint: invDistrict,
      stateHint: invState,
      irrigationRegular: String(b.irrigationRegular || 'unknown'),
    });

    let modelUsed = 'bloomguard-flower-drop-heuristic-v1';
    let aiResultData: any = null;
    try {
      if (!hasGeminiApiKey()) {
        throw new Error('GEMINI_API_KEY not configured');
      }
      const rulebookWeatherContext =
        physiologicalRulebook.triggeredThresholds.length > 0
          ? `${String(b.weatherEvents || 'none_reported')} | 72h Rulebook: ${physiologicalRulebook.diagnosticGuidanceBeforeFungicideEn}`
          : String(b.weatherEvents || 'none_reported');
      const aiRes = await Promise.race([
        investigateFlowerDrop({
          crop: String(b.crop),
          variety: b.variety ? String(b.variety).slice(0, 120) : undefined,
          growthStage: String(b.growthStage || 'flowering'),
          symptoms: b.symptoms.map((s: unknown) => String(s)),
          scope: String(b.scope || 'few_plants'),
          affectedPlantsCount,
          affectedFlowersCount,
          onsetTime: String(b.onsetTime || 'within_48h'),
          firstObservedDate: b.firstObservedDate ? String(b.firstObservedDate).slice(0, 30) : undefined,
          weatherEvents: rulebookWeatherContext,
          recentRainfall: b.recentRainfall ? String(b.recentRainfall).slice(0, 120) : undefined,
          irrigationRegular: String(b.irrigationRegular || 'unknown'),
          irrigationTiming: b.irrigationTiming ? String(b.irrigationTiming).slice(0, 80) : undefined,
          insectsVisible: String(b.insectsVisible || 'unsure'),
          nearbySimilar: String(b.nearbySimilar || 'unsure'),
          changesSinceLastObservation: b.changesSinceLastObservation
            ? String(b.changesSinceLastObservation).slice(0, 500)
            : undefined,
          imageBase64: base64Image,
          imageMimeType,
          useCarbonThinking: false,
          language: langCode,
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Investigation timed out')), 12_000)),
      ]);
      modelUsed = aiRes.modelUsed;
      aiResultData = aiRes.result;
    } catch {
      const symptomList = b.symptoms.map((s: unknown) => String(s));
      const symptomText = symptomList.join(', ').toLowerCase();
      const weatherStr = String(b.weatherEvents || '').toLowerCase();
      const irrigationStr = String(b.irrigationRegular || '').toLowerCase();
      const insectsStr = String(b.insectsVisible || '').toLowerCase();
      const factors: Array<{ factor: string; likelihood: string; rationale: string }> = [];

      // Prioritize past-72h crop physiological & soil moisture triggers BEFORE blaming a fungus
      for (const trig of physiologicalRulebook.triggeredThresholds) {
        if (trig.category === 'abiotic_weather' || trig.category === 'soil_moisture') {
          factors.push({
            factor: trig.title,
            likelihood: 'high',
            rationale: trig.explanationEn,
          });
        }
      }

      if (/heat|hot|dry/.test(weatherStr) && !factors.some((f) => /temp|heat|dry/i.test(f.factor))) {
        factors.push({
          factor: 'Heat stress',
          likelihood: 'plausible',
          rationale: 'Recent high-temperature weather can abort buds and cause rapid blossom shedding.',
        });
      }
      if (
        (/rain|storm|waterlog|excess/.test(weatherStr) || /irregular|excess/.test(irrigationStr)) &&
        !factors.some((f) => /moisture|waterlog|irrigation/i.test(f.factor))
      ) {
        factors.push({
          factor: 'Excess moisture or water stress',
          likelihood: 'moderate',
          rationale: 'Sudden soil moisture swings or standing water often trigger protective flower drop.',
        });
      }
      if (physiologicalRulebook.triggeredThresholds.some((t) => t.category === 'nutrient_context')) {
        factors.push({
          factor: `Micronutrient watch (${physiologicalRulebook.thresholdsApplied.key_micronutrients.join(' & ')})`,
          likelihood: 'moderate',
          rationale: physiologicalRulebook.micronutrientAdvisoryEn,
        });
      }
      if (/yes|thrips|mite|aphid|beetle|chew/.test(insectsStr) || /chew|hole|curl/.test(symptomText)) {
        factors.push({
          factor: 'Insect damage',
          likelihood: 'plausible',
          rationale: 'Visible pests or feeding marks on buds/petals weaken flower attachment.',
        });
      }
      if (/spot|rot|blight|mold|wilting|ooze|dark/.test(symptomText) || physiologicalRulebook.fungalClumpingFavorability) {
        factors.push({
          factor: 'Suspected fungal or bacterial petal blight',
          likelihood: physiologicalRulebook.nonFungalAbioticPrimary ? 'low' : 'plausible',
          rationale: physiologicalRulebook.nonFungalAbioticPrimary
            ? `Check if lesions or mold are physically visible on petals; past 72h weather already favors non-fungal drop.`
            : `Reported symptoms (${symptomList.join(', ')}) commonly appear during humid or wet blossom periods.`,
        });
      }
      if (factors.length === 0) {
        factors.push(
          {
            factor: 'Natural flower shedding or pollination stress',
            likelihood: 'moderate',
            rationale: 'Plants naturally shed unpollinated or shaded blooms under changing field conditions.',
          },
          {
            factor: 'Suspected early fungal symptoms',
            likelihood: 'low',
            rationale: 'Check fallen petals and bud bases for dark necrotic lesions or spore growth.',
          }
        );
      }

      let recommendedNextInspection =
        physiologicalRulebook.nonFungalAbioticPrimary
          ? `${physiologicalRulebook.diagnosticGuidanceBeforeFungicideEn} ${physiologicalRulebook.micronutrientAdvisoryEn}`
          : 'Inspect 5 nearby flower clusters tomorrow morning for bud-base lesions, thrips inside petals, and root-zone drainage before taking action.';
      let observedSymptomsSummary = `${String(b.crop)} (${String(b.growthStage || 'flowering')}): ${symptomList.join(', ')} affecting ${String(b.scope || 'few_plants')}.`;
      if (langCode !== 'en') {
        const [trSummary, trNext] = await Promise.all([
          translateTextFree(observedSymptomsSummary, langCode),
          translateTextFree(recommendedNextInspection, langCode),
        ]);
        if (trSummary) observedSymptomsSummary = trSummary;
        if (trNext) recommendedNextInspection = trNext;
      }

      aiResultData = {
        observedSymptomsSummary,
        possibleFactors: factors,
        supportingObservations: [
          `Onset: ${String(b.onsetTime || 'recent')}`,
          `Weather context: ${String(b.weatherEvents || 'none reported')}`,
          `Irrigation regularity: ${String(b.irrigationRegular || 'unknown')}`,
          physiologicalRulebook.diagnosticGuidanceBeforeFungicideEn,
          physiologicalRulebook.micronutrientAdvisoryEn,
        ],
        missingInformation: [
          'Check morning vs. midday soil moisture at 5 cm root depth',
          'Inspect 5 neighboring plants and bud bases with a sharp close-up photo',
        ],
        recommendedNextInspection,
        recommendedNextInspectionKn: physiologicalRulebook.diagnosticGuidanceBeforeFungicideKn,
        expertVerificationAdvisable: String(b.scope || '').includes('many') || String(b.scope || '').includes('entire'),
        expertAdviceReason: 'Verify with local KVK / horticulture advisor if shedding affects multiple rows.',
      };
    }

    aiResultData.physiologicalRulebook = physiologicalRulebook;

    const inv = await store.createInvestigation({
      userId: req.dbUser!.id,
      plotId: validatedPlotId,
      observationId: validatedObsId,
      crop: String(b.crop),
      growthStage: String(b.growthStage || 'flowering'),
      symptoms: b.symptoms.map((s: unknown) => String(s)),
      scope: String(b.scope || 'few_plants'),
      onsetTime: String(b.onsetTime || 'within_48h'),
      weatherEvents: String(b.weatherEvents || 'none_reported'),
      irrigationRegular: String(b.irrigationRegular || 'unknown'),
      insectsVisible: String(b.insectsVisible || 'unsure'),
      nearbySimilar: String(b.nearbySimilar || 'unsure'),
      possibleFactors: aiResultData.possibleFactors || [],
      supportingObservations: [
        ...(Array.isArray(aiResultData.supportingObservations) ? aiResultData.supportingObservations : []),
        ...(b.variety ? [`Variety: ${String(b.variety).slice(0, 120)}`] : []),
        ...(affectedPlantsCount != null ? [`Affected plants: ${affectedPlantsCount}`] : []),
        ...(affectedFlowersCount != null ? [`Affected flowers: ${affectedFlowersCount}`] : []),
        ...(b.firstObservedDate ? [`First observed: ${String(b.firstObservedDate).slice(0, 30)}`] : []),
        ...(b.recentRainfall ? [`Recent rainfall: ${String(b.recentRainfall).slice(0, 120)}`] : []),
        ...(b.irrigationTiming ? [`Irrigation timing: ${String(b.irrigationTiming).slice(0, 80)}`] : []),
        ...(b.changesSinceLastObservation ? [`Changes since last observation: ${String(b.changesSinceLastObservation).slice(0, 300)}`] : []),
      ],
      missingInfo: aiResultData.missingInformation || [],
      recommendedInspection: String(aiResultData.recommendedNextInspection || ''),
      expertAdvisable: Boolean(aiResultData.expertVerificationAdvisable),
      modelVersion: modelUsed,
    });

    return res.status(201).json({ investigation: inv, details: aiResultData, physiologicalRulebook });
  });

  // Follow-ups & Outcomes
  app.get('/api/v1/follow-ups', requireAuth, async (req: AuthRequest, res) => {
    const followUps = await store.listFollowUps(req.dbUser!.id);
    res.json({ followUps });
  });

  app.post('/api/v1/follow-ups', requireAuth, async (req: AuthRequest, res) => {
    const b = req.body || {};
    if (!b.title || !b.dueDate) {
      return res.status(400).json({ error: 'title and dueDate are required.' });
    }
    let validatedPlotId: number | null = null;
    if (b.plotId !== undefined && b.plotId !== null && b.plotId !== '') {
      validatedPlotId = parsePositiveInt(b.plotId);
      if (!validatedPlotId) return res.status(400).json({ error: 'Invalid plotId.' });
      const plot = await store.getPlot(validatedPlotId, req.dbUser!.id);
      if (!plot) return res.status(404).json({ error: 'Plot not found for current user.' });
    }
    let validatedObsId: number | null = null;
    if (b.observationId !== undefined && b.observationId !== null && b.observationId !== '') {
      validatedObsId = parsePositiveInt(b.observationId);
      if (!validatedObsId) return res.status(400).json({ error: 'Invalid observationId.' });
      const obs = await store.getObservation(validatedObsId);
      if (!obs || obs.userId !== req.dbUser!.id) {
        return res.status(404).json({ error: 'Observation not found for current user.' });
      }
    }

    const followUp = await store.createFollowUp({
      userId: req.dbUser!.id,
      observationId: validatedObsId,
      plotId: validatedPlotId,
      title: String(b.title).slice(0, 200),
      dueDate: String(b.dueDate).slice(0, 40),
      reminderType: String(b.reminderType || 'reinspect_cluster'),
      actionTaken: String(b.actionTaken || ''),
      outcome: String(b.outcome || 'unknown'),
      expertContacted: Boolean(b.expertContacted),
      notes: String(b.notes || '').slice(0, 1000),
      googleTaskId: String(b.googleTaskId || ''),
      googleCalendarEventId: String(b.googleCalendarEventId || ''),
      completed: Boolean(b.completed),
    });
    res.status(201).json({ followUp });
  });

  app.patch('/api/v1/follow-ups/:id', requireAuth, async (req: AuthRequest, res) => {
    const followUpId = parsePositiveInt(req.params.id);
    if (!followUpId) return res.status(400).json({ error: 'Invalid follow-up id.' });
    const allowedOutcomes = new Set(['improved', 'unchanged', 'worsened', 'flower_dropped', 'recovered', 'unknown']);
    const updates: any = {};
    if (typeof req.body?.actionTaken === 'string') updates.actionTaken = req.body.actionTaken.slice(0, 1000);
    if (typeof req.body?.outcome === 'string' && allowedOutcomes.has(req.body.outcome)) {
      updates.outcome = req.body.outcome;
    }
    if (typeof req.body?.expertContacted === 'boolean') updates.expertContacted = req.body.expertContacted;
    if (typeof req.body?.notes === 'string') updates.notes = req.body.notes.slice(0, 1000);
    if (typeof req.body?.completed === 'boolean') updates.completed = req.body.completed;
    if (typeof req.body?.googleTaskId === 'string') updates.googleTaskId = req.body.googleTaskId;
    if (typeof req.body?.googleCalendarEventId === 'string') updates.googleCalendarEventId = req.body.googleCalendarEventId;

    const updated = await store.updateFollowUp(followUpId, req.dbUser!.id, updates);
    if (!updated) return res.status(404).json({ error: 'Follow-up not found.' });
    res.json({ followUp: updated });
  });

  app.delete('/api/v1/follow-ups/:id', requireAuth, async (req: AuthRequest, res) => {
    const followUpId = parsePositiveInt(req.params.id);
    if (!followUpId) return res.status(400).json({ error: 'Invalid follow-up id.' });
    const deleted = await store.deleteFollowUp(followUpId, req.dbUser!.id);
    if (!deleted) return res.status(404).json({ error: 'Follow-up not found.' });
    await store.logAudit(req.dbUser!.uid, 'delete_follow_up', 'follow_up', String(followUpId), {});
    res.json({ deleted: true, id: followUpId });
  });

  app.delete('/api/v1/follow-ups', requireAuth, async (req: AuthRequest, res) => {
    const deletedCount = await store.deleteAllFollowUps(req.dbUser!.id);
    await store.logAudit(req.dbUser!.uid, 'delete_all_follow_ups', 'follow_up', 'all', { deletedCount });
    res.json({ deleted: true, deletedCount });
  });

  // Guided Field Scouting Sessions
  app.get('/api/v1/scouting-sessions', requireAuth, async (req: AuthRequest, res) => {
    const sessions = await store.listScoutingSessions(req.dbUser!.id);
    res.json({ sessions });
  });

  app.get('/api/v1/scouting-sessions/:id', requireAuth, async (req: AuthRequest, res) => {
    const sessionId = parsePositiveInt(req.params.id);
    if (!sessionId) return res.status(400).json({ error: 'Invalid scouting session id.' });
    const session = await store.getScoutingSession(sessionId);
    if (!session || (session.userId !== req.dbUser!.id && req.dbUser!.role === 'farmer')) {
      return res.status(404).json({ error: 'Scouting session not found.' });
    }
    res.json({ session });
  });

  app.delete('/api/v1/scouting-sessions/:id', requireAuth, async (req: AuthRequest, res) => {
    const sessionId = parsePositiveInt(req.params.id);
    if (!sessionId) return res.status(400).json({ error: 'Invalid scouting session id.' });
    const deleted = await store.deleteScoutingSession(sessionId, req.dbUser!.id);
    if (!deleted) return res.status(404).json({ error: 'Scouting session not found.' });
    await store.logAudit(req.dbUser!.uid, 'delete_scouting_session', 'scouting_session', String(sessionId), {});
    res.json({ deleted: true, id: sessionId });
  });

  app.delete('/api/v1/scouting-sessions', requireAuth, async (req: AuthRequest, res) => {
    const deletedCount = await store.deleteAllScoutingSessions(req.dbUser!.id);
    await store.logAudit(req.dbUser!.uid, 'delete_all_scouting_sessions', 'scouting_session', 'all', { deletedCount });
    res.json({ deleted: true, deletedCount });
  });

  app.post('/api/v1/scouting-sessions', requireAuth, async (req: AuthRequest, res) => {
    const b = req.body || {};
    const plantsInspected = Number(b.plantsInspected || 0);
    const clustersInspected = Number(b.clustersInspected || 0);
    if (!b.crop || plantsInspected < 1) {
      return res.status(400).json({ error: 'crop and at least 1 inspected plant are required.' });
    }
    let validatedPlotId: number | null = null;
    if (b.plotId !== undefined && b.plotId !== null && b.plotId !== '') {
      validatedPlotId = parsePositiveInt(b.plotId);
      if (!validatedPlotId) return res.status(400).json({ error: 'Invalid plotId.' });
      const plot = await store.getPlot(validatedPlotId, req.dbUser!.id);
      if (!plot) return res.status(404).json({ error: 'Plot not found for current user.' });
    }
    const suspiciousCount = Number(b.suspiciousCount || 0);
    const healthyCount = Math.max(0, clustersInspected - suspiciousCount);
    const affectedProportion = clustersInspected > 0 ? Number((suspiciousCount / clustersInspected).toFixed(3)) : 0;

    const { session, deduplicated } = await store.createScoutingSession({
      clientUuid: String(b.clientUuid || `scout_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
      userId: req.dbUser!.id,
      plotId: validatedPlotId,
      crop: String(b.crop),
      protocolName: String(b.protocolName || '5-Plant Pilot Protocol (Configurable)'),
      plantsInspected,
      clustersInspected,
      healthyCount,
      suspiciousCount,
      affectedProportion,
      symptomsSummary: Array.isArray(b.symptomsSummary) ? b.symptomsSummary.map(String) : [],
      plantRecords: Array.isArray(b.plantRecords) ? b.plantRecords : [],
      nextInspectionDate: String(b.nextInspectionDate || ''),
      syncStatus: 'completed',
    });
    res.status(deduplicated ? 200 : 201).json({ session, deduplicated });
  });

  // Expert Case Management & Agronomist RBAC Queue
  app.get('/api/v1/expert-cases', requireAuth, async (req: AuthRequest, res) => {
    const cases = await store.listExpertCases(req.dbUser!);
    res.json({ cases });
  });

  app.get('/api/v1/expert-cases/export.csv', requireAuth, requireRole(['agronomist', 'admin']), async (req: AuthRequest, res) => {
    const cases = await store.listExpertCases(req.dbUser!);
    const headers = [
      'id',
      'crop',
      'variety',
      'growthStage',
      'region',
      'status',
      'urgency',
      'visibleSymptoms',
      'expertLabel',
      'labConfirmed',
      'createdAt',
    ];
    const rows = cases.map((c: any) =>
      [
        c.id,
        c.crop,
        c.variety,
        c.growthStage,
        c.region,
        c.status,
        c.urgency,
        c.visibleSymptoms,
        c.expertLabel,
        c.labConfirmed,
        c.createdAt,
      ]
        .map(csvEscape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bloomguard-expert-cases.csv"');
    res.send(csv);
  });

  app.post('/api/v1/expert-cases', requireAuth, async (req: AuthRequest, res) => {
    const b = req.body || {};
    if (!b.crop || !b.visibleSymptoms) {
      return res.status(400).json({ error: 'crop and visibleSymptoms are required.' });
    }
    let validatedObsId: number | null = null;
    if (b.observationId !== undefined && b.observationId !== null && b.observationId !== '') {
      validatedObsId = parsePositiveInt(b.observationId);
      if (!validatedObsId) return res.status(400).json({ error: 'Invalid observationId.' });
      const obs = await store.getObservation(validatedObsId);
      if (!obs) return res.status(404).json({ error: 'Observation not found.' });
      if (obs.userId !== req.dbUser!.id) {
        return res.status(403).json({ error: 'Cannot create an expert case for another farmer observation.' });
      }
    }
    let validatedPlotId: number | null = null;
    if (b.plotId !== undefined && b.plotId !== null && b.plotId !== '') {
      validatedPlotId = parsePositiveInt(b.plotId);
      if (!validatedPlotId) return res.status(400).json({ error: 'Invalid plotId.' });
      const plot = await store.getPlot(validatedPlotId, req.dbUser!.id);
      if (!plot) return res.status(404).json({ error: 'Plot not found for current user.' });
    }
    const imgCheck = validateImagePayload(b, false);
    if (!imgCheck.ok) {
      return res.status(imgCheck.status).json({ error: imgCheck.error });
    }

    const created = await store.createExpertCase({
      observationId: validatedObsId,
      farmerUserId: req.dbUser!.id,
      plotId: validatedPlotId,
      crop: String(b.crop),
      variety: String(b.variety || ''),
      growthStage: String(b.growthStage || 'flowering'),
      region: String(b.region || 'Unspecified'),
      visibleSymptoms: String(b.visibleSymptoms).slice(0, 1500),
      environmentalInfo: b.environmentalInfo || null,
      aiSummary: b.aiSummary || null,
      imageDataUrl: imgCheck.hasImage ? imgCheck.imageDataUrl : '',
      status: 'awaiting_review',
      urgency: b.urgency === 'high' || b.urgency === 'low' ? b.urgency : 'medium',
      labConfirmed: false,
    });
    await store.logAudit(req.dbUser!.uid, 'create_expert_case', 'expert_case', String(created.id), {
      crop: created.crop,
      urgency: created.urgency,
    });
    res.status(201).json({ expertCase: created });
  });

  app.get('/api/v1/expert-cases/:id', requireAuth, async (req: AuthRequest, res) => {
    const caseId = parsePositiveInt(req.params.id);
    if (!caseId) return res.status(400).json({ error: 'Invalid expert case id.' });
    const existing = await store.getExpertCase(caseId);
    if (!existing) return res.status(404).json({ error: 'Expert case not found.' });
    const isStaff = req.dbUser!.role === 'agronomist' || req.dbUser!.role === 'admin';
    if (!isStaff && existing.farmerUserId !== req.dbUser!.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const observation = existing.observationId ? await store.getObservation(existing.observationId) : null;
    const ownerId = existing.farmerUserId;
    const ownerPlots = await store.listPlots(ownerId);
    const plot = existing.plotId ? ownerPlots.find((p: any) => p.id === existing.plotId) || null : null;
    const ownerObs = await store.listObservations(ownerId);
    const plantHistory = observation?.plantId
      ? ownerObs.filter((o: any) => o.plantId === observation.plantId).slice(0, 8)
      : existing.plotId
        ? ownerObs.filter((o: any) => o.plotId === existing.plotId).slice(0, 8)
        : [];

    res.json({
      expertCase: existing,
      observation,
      plot,
      plantHistory: plantHistory.map((o: any) => ({
        id: o.id,
        capturedAt: o.capturedAt || o.createdAt,
        crop: o.crop,
        plantPart: o.plantPart,
        visualCondition: o.visualCondition,
        confidence: o.confidence,
        modelVersion: o.modelVersion,
        expertStatus: o.expertStatus,
      })),
    });
  });

  app.patch('/api/v1/expert-cases/:id', requireAuth, async (req: AuthRequest, res) => {
    const caseId = parsePositiveInt(req.params.id);
    if (!caseId) return res.status(400).json({ error: 'Invalid expert case id.' });
    const existing = await store.getExpertCase(caseId);
    if (!existing) return res.status(404).json({ error: 'Expert case not found.' });
    const isStaff = req.dbUser!.role === 'agronomist' || req.dbUser!.role === 'admin';
    if (!isStaff && existing.farmerUserId !== req.dbUser!.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    const updates: any = {};
    if (typeof req.body?.farmerFeedbackHelpful === 'boolean') {
      updates.farmerFeedbackHelpful = req.body.farmerFeedbackHelpful;
    }
    if (isStaff && typeof req.body?.urgency === 'string') {
      updates.urgency = req.body.urgency;
    }
    const updated = await store.updateExpertCase(existing.id, updates);
    res.json({ expertCase: updated });
  });

  app.delete('/api/v1/expert-cases/:id', requireAuth, async (req: AuthRequest, res) => {
    const caseId = parsePositiveInt(req.params.id);
    if (!caseId) return res.status(400).json({ error: 'Invalid expert case id.' });
    const isStaff = req.dbUser!.role === 'agronomist' || req.dbUser!.role === 'admin';
    const outcome = await store.deleteExpertCase(caseId, req.dbUser!.id, isStaff);
    if (outcome === 'not_found') return res.status(404).json({ error: 'Expert case not found.' });
    if (outcome === 'forbidden') return res.status(403).json({ error: 'Forbidden.' });
    await store.logAudit(req.dbUser!.uid, 'delete_expert_case', 'expert_case', String(caseId), {});
    res.json({ deleted: true, id: caseId });
  });

  app.post('/api/v1/expert-cases/:id/review', requireAuth, requireRole(['agronomist', 'admin']), async (req: AuthRequest, res) => {
    const caseId = parsePositiveInt(req.params.id);
    if (!caseId) return res.status(400).json({ error: 'Invalid expert case id.' });
    const existing = await store.getExpertCase(caseId);
    if (!existing) return res.status(404).json({ error: 'Expert case not found.' });
    const allowedStatuses = new Set([
      'under_review',
      'more_info_required',
      'expert_reviewed',
      'lab_confirmed',
      'inconclusive',
    ]);
    const status = allowedStatuses.has(req.body?.status) ? req.body.status : 'expert_reviewed';
    const updated = await store.updateExpertCase(existing.id, {
      status,
      assignedExpertUid: req.dbUser!.uid,
      expertReviewerEmail: req.dbUser!.email,
      expertLabel: String(req.body?.expertLabel || '').slice(0, 120),
      expertComments: String(req.body?.expertComments || '').slice(0, 1500),
      annotatedRegion: req.body?.annotatedRegion || null,
      labConfirmed: Boolean(req.body?.labConfirmed || status === 'lab_confirmed'),
      reviewedAt: new Date().toISOString(),
    });
    await store.logAudit(req.dbUser!.uid, 'review_expert_case', 'expert_case', String(existing.id), {
      status,
      expertLabel: req.body?.expertLabel,
    });
    res.json({ expertCase: updated });
  });

  // Active Learning Queue (Agronomist/Admin only)
  app.get('/api/v1/active-learning', requireAuth, requireRole(['agronomist', 'admin']), async (_req, res) => {
    const items = await store.listActiveLearningQueue();
    res.json({ items });
  });

  app.post('/api/v1/active-learning/:id/verify', requireAuth, requireRole(['agronomist', 'admin']), async (req: AuthRequest, res) => {
    const itemId = parsePositiveInt(req.params.id);
    if (!itemId) return res.status(400).json({ error: 'Invalid queue item id.' });
    const verifiedLabel = String(req.body?.verifiedLabel || '').trim();
    if (!verifiedLabel) return res.status(400).json({ error: 'verifiedLabel is required.' });
    const updated = await store.verifyActiveLearningItem(
      itemId,
      req.dbUser!.uid,
      verifiedLabel,
      String(req.body?.annotationNotes || '')
    );
    if (!updated) return res.status(404).json({ error: 'Queue item not found.' });
    await store.logAudit(req.dbUser!.uid, 'verify_active_learning', 'active_learning', String(updated.id), { verifiedLabel });
    res.json({ item: updated });
  });

  // Model Registry & Rollback (Read authenticated; Toggle/Rollback Admin/Agronomist)
  app.get('/api/v1/models', requireAuth, async (_req, res) => {
    const models = await store.listModels();
    res.json({ models });
  });

  const handleGetPlantDoc = (_req: AuthRequest, res: Response) => {
    const artifact = loadPlantDocModel();
    if (!artifact) {
      return res.json({ available: false, artifact: null });
    }
    return res.json({
      available: true,
      modelVersion: artifact.modelVersion,
      architectureVersion: artifact.architectureVersion || null,
      trainingMethod: artifact.trainingMethod || null,
      datasetName: artifact.datasetName,
      datasetSource: artifact.datasetSource,
      featureDim: artifact.featureDim,
      hiddenDim: artifact.hiddenDim || null,
      classes: artifact.classes,
      classMeta: artifact.classMeta,
      trainSampleCount: artifact.trainSampleCount,
      testSampleCount: artifact.testSampleCount,
      evaluation: artifact.evaluation,
      trainedAt: artifact.trainedAt,
    });
  };
  app.get('/api/v1/models/plantdoc', requireAuth, handleGetPlantDoc);
  app.get('/api/models/plantdoc', requireAuth, handleGetPlantDoc);

  app.post('/api/v1/models/plantdoc/train', requireAuth, requireRole(['agronomist', 'admin']), async (req: AuthRequest, res) => {
    const datasetRoot = path.resolve(process.cwd(), 'data', 'plantdoc-dataset');
    if (!fs.existsSync(path.join(datasetRoot, 'train'))) {
      return res.status(400).json({
        error: 'PlantDoc dataset directory (data/plantdoc-dataset) is not present on this server.',
      });
    }
    try {
      const artifact = await trainAndEvaluatePlantDocModel(datasetRoot);
      await store.logAudit(req.dbUser!.uid, 'train_plantdoc_model', 'model_registry', artifact.modelVersion, {
        trainSampleCount: artifact.trainSampleCount,
        testSampleCount: artifact.testSampleCount,
        top1Accuracy: artifact.evaluation.top1Accuracy,
        top3Accuracy: artifact.evaluation.top3Accuracy,
      });
      return res.json({
        available: true,
        modelVersion: artifact.modelVersion,
        architectureVersion: artifact.architectureVersion || null,
        trainingMethod: artifact.trainingMethod || null,
        datasetName: artifact.datasetName,
        datasetSource: artifact.datasetSource,
        featureDim: artifact.featureDim,
        hiddenDim: artifact.hiddenDim || null,
        classes: artifact.classes,
        classMeta: artifact.classMeta,
        trainSampleCount: artifact.trainSampleCount,
        testSampleCount: artifact.testSampleCount,
        evaluation: artifact.evaluation,
        trainedAt: artifact.trainedAt,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'PlantDoc model training failed.' });
    }
  });

  const handleGetPathogenModel = (_req: AuthRequest, res: Response) => {
    const datasetSummary = inspectPlantDocPathogenDataset();
    const artifact = loadPathogenModel();
    if (!artifact) {
      return res.json({ available: false, datasetSummary, artifact: null });
    }
    return res.json({
      available: true,
      datasetSummary,
      modelVersion: artifact.modelVersion,
      architectureVersion: artifact.architectureVersion || null,
      trainingMethod: artifact.trainingMethod || null,
      datasetName: artifact.datasetName,
      datasetSource: artifact.datasetSource,
      specialization: artifact.specialization,
      featureDim: artifact.featureDim,
      hiddenDim: artifact.hiddenDim || null,
      classes: artifact.classes,
      classMeta: artifact.classMeta,
      groupNames: artifact.groupNames,
      groupCounts: artifact.groupCounts,
      trainSampleCount: artifact.trainSampleCount,
      testSampleCount: artifact.testSampleCount,
      evaluation: artifact.evaluation,
      trainedAt: artifact.trainedAt,
    });
  };
  app.get('/api/v1/models/plantdoc/pathogens', requireAuth, handleGetPathogenModel);
  app.get('/api/models/plantdoc/pathogens', requireAuth, handleGetPathogenModel);

  app.post('/api/v1/models/plantdoc/pathogens/train', requireAuth, requireRole(['agronomist', 'admin']), async (req: AuthRequest, res) => {
    const datasetRoot = path.resolve(process.cwd(), 'data', 'plantdoc-dataset');
    if (!fs.existsSync(path.join(datasetRoot, 'train'))) {
      return res.status(400).json({
        error: 'PlantDoc dataset directory (data/plantdoc-dataset) is not present on this server.',
      });
    }
    try {
      const artifact = await trainPathogenClassificationModel(datasetRoot);
      await store.logAudit(req.dbUser!.uid, 'train_plantdoc_pathogen_model', 'model_registry', artifact.modelVersion, {
        trainSampleCount: artifact.trainSampleCount,
        testSampleCount: artifact.testSampleCount,
        groupAccuracy: artifact.evaluation.groupAccuracy,
        top1Accuracy: artifact.evaluation.top1Accuracy,
        top3Accuracy: artifact.evaluation.top3Accuracy,
      });
      return res.json({
        available: true,
        datasetSummary: inspectPlantDocPathogenDataset(datasetRoot),
        modelVersion: artifact.modelVersion,
        architectureVersion: artifact.architectureVersion || null,
        trainingMethod: artifact.trainingMethod || null,
        datasetName: artifact.datasetName,
        datasetSource: artifact.datasetSource,
        specialization: artifact.specialization,
        featureDim: artifact.featureDim,
        hiddenDim: artifact.hiddenDim || null,
        classes: artifact.classes,
        classMeta: artifact.classMeta,
        groupNames: artifact.groupNames,
        groupCounts: artifact.groupCounts,
        trainSampleCount: artifact.trainSampleCount,
        testSampleCount: artifact.testSampleCount,
        evaluation: artifact.evaluation,
        trainedAt: artifact.trainedAt,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Specialized PlantDoc pathogen training failed.' });
    }
  });

  app.post('/api/v1/models/plantdoc/pathogens/predict', requireAuth, async (req, res) => {
    const b = req.body || {};
    const imgCheck = validateImagePayload(b, true);
    if (!imgCheck.ok) {
      return res.status(imgCheck.status).json({ error: imgCheck.error });
    }
    const cropHint = typeof b.crop === 'string' ? b.crop : undefined;
    const plantPartHint = typeof b.plantPart === 'string' ? b.plantPart : 'leaf';
    if (cropHint) {
      const profile = getCropProfile(cropHint);
      const appCheck = isPlantDocApplicable({ cropProfile: profile, plantPart: plantPartHint });
      if (!appCheck.applicable) {
        return res.status(422).json({
          error: appCheck.reason,
          applicable: false,
          datasetScope: 'PlantDoc-Dataset (13 crop leaf classes only; 0 flower classes)',
        });
      }
    }
    try {
      const prediction = await classifyFungalBacterialFromBuffer({
        imageBuffer: imgCheck.buffer!,
        cropHint,
      });
      if (!prediction) {
        return res.status(503).json({ error: 'Specialized fungal/bacterial PlantDoc model is not trained yet.' });
      }
      return res.json({ prediction });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Could not classify image.' });
    }
  });

  app.get('/api/v1/flower-dataset/status', requireAuth, (_req, res) => {
    res.json(inspectFlowerDatasetStatus());
  });

  app.post('/api/v1/flower-dataset/prepare', requireAuth, requireRole(['agronomist', 'admin']), (req: AuthRequest, res) => {
    const result = prepareCuratedFlowerDataset();
    res.json(result);
  });

  // Microsoft SpeciesClassification Detection + Classification Pipeline, Taxonomy & Evaluation APIs
  const handleSpeciesPredict = async (req: AuthRequest, res: Response) => {
    const b = req.body || {};
    const imageCheck = validateImagePayload(b, true);
    if (!imageCheck.ok) {
      return res.status(imageCheck.status).json({ error: imageCheck.error });
    }
    if (!imageCheck.buffer) {
      return res.status(400).json({ error: 'Valid image buffer is required.' });
    }
    const rawMode = String(req.query.predictMode || b.predictMode || 'classifyUsingDetect');
    const predictMode: PredictMode =
      rawMode === 'classifyOnly' || rawMode === 'classifyAndDetect'
        ? rawMode
        : 'classifyUsingDetect';
    const topK = Math.max(1, Math.min(10, Number(req.query.topK || b.topK || 5) || 5));
    const multiCrop =
      req.query.multiCrop === 'true' || req.query.multiCrop === '1' || Boolean(b.multiCrop);
    const noCrop = req.query.noCrop === 'true' || Boolean(b.noCrop);

    try {
      const includePlantNet = b.includePlantNet !== false && req.query.includePlantNet !== 'false' && !noCrop && hasPlantNetApiKey();
      const [result, plantnetRes] = await Promise.all([
        predictSpeciesWithDetectionPipeline({
          imageBuffer: imageCheck.buffer,
          topK,
          multiCrop,
          predictMode,
          noCrop,
        }),
        includePlantNet
          ? identifyWithPlantNet({
              imageBuffer: imageCheck.buffer,
              organ: typeof b.organ === 'string' ? b.organ : typeof b.plantPart === 'string' ? b.plantPart : 'auto',
              language: typeof b.language === 'string' ? b.language : 'en',
              topK,
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (plantnetRes?.used && plantnetRes.isPlant && plantnetRes.results.length > 0) {
        const pnPreds = plantnetRes.results.map((m) => {
          const lineage = getTaxonomicLineage(m.scientificNameWithoutAuthor);
          return {
            scientificName: m.scientificNameWithoutAuthor || m.scientificName,
            commonName: m.commonNames[0] || lineage?.taxon.vernacularName || m.scientificNameWithoutAuthor,
            score: Number(m.score.toFixed(4)),
            taxonID: lineage?.taxon.taxonID || (m.gbifId ? `GBIF:${m.gbifId}` : null),
            family: m.family || lineage?.family?.scientificName || null,
            genus: m.genus || lineage?.genus?.scientificName || null,
            wikipediaUrl: lineage?.taxon.wikipediaUrl || null,
            sourceModel: plantnetRes.modelVersion,
          };
        });
        const seenScientific = new Set(pnPreds.map((p) => p.scientificName.toLowerCase()));
        const mergedPreds = [
          ...pnPreds,
          ...result.predictions.filter((p) => !seenScientific.has(p.scientificName.toLowerCase())),
        ].slice(0, topK);

        const pnOrganPart = mapPlantNetOrganToBloomGuardPart(plantnetRes.predictedOrgans[0]?.organ);
        return res.json({
          ...result,
          isPlant: true,
          plantPart: pnOrganPart || result.plantPart,
          oodRejectionReason: null,
          predictions: mergedPreds,
          species: mergedPreds.map((p) => p.scientificName),
          species_scores: mergedPreds.map((p) => p.score),
          common_names: mergedPreds.map((p) => p.commonName),
          plantnet: {
            configured: true,
            used: true,
            modelVersion: plantnetRes.modelVersion,
            bestMatch: plantnetRes.bestMatch,
            topScore: plantnetRes.topScore,
            predictedOrgans: plantnetRes.predictedOrgans.slice(0, 3),
            remainingRequests: plantnetRes.remainingRequests,
          },
        });
      }

      return res.json({
        ...result,
        ...(plantnetRes
          ? {
              plantnet: {
                configured: plantnetRes.configured,
                used: plantnetRes.used,
                modelVersion: plantnetRes.modelVersion,
                speciesNotFound: plantnetRes.speciesNotFound,
                ...(plantnetRes.error ? { error: plantnetRes.error } : {}),
              },
            }
          : {}),
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Species classification inference failed.' });
    }
  };
  app.post('/api/v1/species-recognition/predict', requireAuth, handleSpeciesPredict);
  app.post('/api/v1/species-recognition/v1/predict', requireAuth, handleSpeciesPredict);

  app.get('/api/v1/taxonomy', requireAuth, (req, res) => {
    const q = String(req.query.q || req.query.latin || req.query.common || '').trim();
    if (q) {
      const match = lookupTaxon(q);
      const lineage = getTaxonomicLineage(q);
      return res.json({
        query: q,
        found: Boolean(match),
        latinToCommon: latinToCommon(q),
        commonToLatin: commonToLatin(q),
        taxon: match,
        lineage,
      });
    }
    const entries = listTaxonomyEntries();
    return res.json({ count: entries.length, entries });
  });

  app.get('/api/v1/datasets/registry', requireAuth, (_req, res) => {
    try {
      const regPath = path.resolve(process.cwd(), 'datasets', 'metadata', 'dataset_registry.json');
      const raw = JSON.parse(fs.readFileSync(regPath, 'utf-8'));
      return res.json(raw);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Could not load dataset registry.' });
    }
  });

  app.post('/api/v1/models/evaluate-cm', requireAuth, (req, res) => {
    const b = req.body || {};
    if (!Array.isArray(b.confusionMatrix) || !Array.isArray(b.classNames)) {
      return res.status(400).json({ error: 'confusionMatrix (2D number array) and classNames (string array) are required.' });
    }
    try {
      const analysis = analyzeConfusionMatrix(
        b.confusionMatrix,
        b.classNames,
        Array.isArray(b.trainImageCounts) ? b.trainImageCounts : undefined
      );
      return res.json(analysis);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid confusion matrix payload.' });
    }
  });

  app.get('/api/v1/models/gemma4/health', requireAuth, (_req, res) => {
    res.json(getGemma4LocalStatus());
  });

  app.get('/api/v1/models/ssc-plant-disease', requireAuth, (_req, res) => {
    res.json(getSscPddModelStatus());
  });

  app.get('/api/models/ssc-plant-disease', requireAuth, (_req, res) => {
    res.json(getSscPddModelStatus());
  });

  app.get('/api/v1/models/flower/health', requireAuth, (_req, res) => {
    res.json(getFlowerModelHealthStatus());
  });

  app.post('/api/v1/models/flower/predict', requireAuth, (req, res) => {
    const health = getFlowerModelHealthStatus();
    if (health.status !== 'loaded') {
      return res.status(503).json({
        status: 'model_not_loaded',
        modelVersion: health.modelVersion,
        reason: health.reason,
      });
    }
    const { crop } = req.body || {};
    if (crop && health.supportedCrops.length > 0 && !health.supportedCrops.includes(String(crop).toLowerCase())) {
      return res.status(400).json({
        status: 'unsupported_crop_or_plant_part',
        modelVersion: health.modelVersion,
        reason: `Crop "${crop}" is not included in the validated flower model checkpoint.`,
      });
    }
    return res.status(503).json({
      status: 'model_not_loaded',
      modelVersion: health.modelVersion,
      reason: 'Dedicated Python PyTorch flower inference microservice URL is not configured.',
    });
  });

  app.post('/api/v1/models/toggle', requireAuth, requireRole(['agronomist', 'admin']), async (req: AuthRequest, res) => {
    const { version, isActive, isAvailable } = req.body || {};
    if (!version) return res.status(400).json({ error: 'version is required.' });
    const updated = await store.updateModelAvailability(String(version), {
      ...(typeof isActive === 'boolean' ? { isActive } : {}),
      ...(typeof isAvailable === 'boolean' ? { isAvailable } : {}),
    });
    if (!updated) return res.status(404).json({ error: 'Model version not found.' });
    await store.logAudit(req.dbUser!.uid, 'toggle_model_registry', 'model_registry', String(version), { isActive, isAvailable });
    res.json({ model: updated });
  });

  // Community Trends (Privacy-preserving village/taluk aggregation)
  app.get('/api/v1/community/trends', requireAuth, async (req, res) => {
    const cropFilter = typeof req.query.crop === 'string' ? req.query.crop : undefined;
    const talukFilter = typeof req.query.taluk === 'string' ? req.query.taluk : undefined;
    const summary = await computeCommunityTrends({ cropFilter, talukFilter });
    res.json(summary);
  });

  // Batch Observation Ingestion
  app.get('/api/v1/sync/status', requireAuth, async (req: AuthRequest, res) => {
    const obs = await store.listObservations(req.dbUser!.id);
    const scouts = await store.listScoutingSessions(req.dbUser!.id);
    res.json({
      syncedObservationsCount: obs.length,
      syncedScoutingSessionsCount: scouts.length,
      serverTime: new Date().toISOString(),
    });
  });

  app.post('/api/v1/sync', requireAuth, async (req: AuthRequest, res) => {
    const obsQueue = Array.isArray(req.body?.observations) ? req.body.observations : [];
    const scoutQueue = Array.isArray(req.body?.scoutingSessions) ? req.body.scoutingSessions : [];
    const syncedObservations: any[] = [];
    const failedObservations: any[] = [];

    const SYNC_CONCURRENCY = 4;
    for (let i = 0; i < obsQueue.length; i += SYNC_CONCURRENCY) {
      const chunk = obsQueue.slice(i, i + SYNC_CONCURRENCY);
      await Promise.all(
        chunk.map(async (item: any) => {
          try {
            const resObs = await processObservationPipeline({
              userId: req.dbUser!.id,
              userUid: req.dbUser!.uid,
              body: item,
            });
            syncedObservations.push({
              clientUuid: item.clientUuid,
              id: resObs.observation.id,
              deduplicated: resObs.deduplicated,
              observation: resObs.observation,
            });
          } catch (err: any) {
            failedObservations.push({
              clientUuid: item.clientUuid,
              error: err?.message || 'Sync failed',
            });
          }
        })
      );
    }

    const syncedScouts = await Promise.all(
      scoutQueue.map(async (s: any) => {
        const resScout = await store.createScoutingSession({
          clientUuid: String(s.clientUuid),
          userId: req.dbUser!.id,
          plotId: s.plotId ? Number(s.plotId) : null,
          crop: String(s.crop || 'Marigold'),
          protocolName: String(s.protocolName || '5-Plant Pilot Protocol'),
          plantsInspected: Number(s.plantsInspected || 5),
          clustersInspected: Number(s.clustersInspected || 15),
          healthyCount: Number(s.healthyCount || 0),
          suspiciousCount: Number(s.suspiciousCount || 0),
          affectedProportion: Number(s.affectedProportion || 0),
          symptomsSummary: Array.isArray(s.symptomsSummary) ? s.symptomsSummary : [],
          plantRecords: Array.isArray(s.plantRecords) ? s.plantRecords : [],
          nextInspectionDate: String(s.nextInspectionDate || ''),
          syncStatus: 'completed',
        });
        return { clientUuid: s.clientUuid, id: resScout.session.id, deduplicated: resScout.deduplicated };
      })
    );

    res.json({ syncedObservations, failedObservations, syncedScouts });
  });

  // Crop Physiological & Flower Drop Thresholds Lookup (+ optional live 72h check)
  app.get('/api/v1/crop-thresholds', async (req, res) => {
    const cropQuery = typeof req.query.crop === 'string' && req.query.crop.trim() ? req.query.crop.trim() : null;
    const growthStage = typeof req.query.growthStage === 'string' && req.query.growthStage.trim()
      ? req.query.growthStage.trim()
      : 'flowering';
    const districtHint = typeof req.query.district === 'string' ? req.query.district : null;
    const rulebook = loadCropThresholdsRulebook();

    const latRaw = req.query.lat !== undefined ? Number(req.query.lat) : null;
    const lngRaw = req.query.lng !== undefined ? Number(req.query.lng) : null;
    const hasCoords = latRaw !== null && lngRaw !== null && Number.isFinite(latRaw) && Number.isFinite(lngRaw);

    let past72h: Past72hWeatherSoilMetrics | null = null;
    if (hasCoords) {
      const weather = await fetchOpenMeteoWeather(latRaw!, lngRaw!).catch(() => null);
      past72h = weather?.past72hSummary || null;
      if (past72h && past72h.avgSoilMoisturePct == null) {
        const nasaSoil = await fetchNasaPowerAgroClim(latRaw!, lngRaw!).catch(() => null);
        if (nasaSoil && nasaSoil.avgRootZoneSoilWetnessPct !== null) {
          past72h = { ...past72h, nasaRootZoneWetnessPct: nasaSoil.avgRootZoneSoilWetnessPct };
        }
      }
    }

    if (cropQuery) {
      const cropThresholds = getCropPhysiologicalThresholds(cropQuery);
      const assessment = evaluatePhysiologicalFlowerDropRisk({
        cropName: cropQuery,
        growthStage,
        past72h,
        districtHint,
      });
      return res.json({
        version: rulebook.version,
        lookbackWindowHours: rulebook.lookbackWindowHours,
        cropThresholds,
        assessment,
      });
    }

    return res.json({
      version: rulebook.version,
      description: rulebook.description,
      lookbackWindowHours: rulebook.lookbackWindowHours,
      crops: rulebook.crops,
    });
  });

  // Search towns, villages, districts, or cities for Weather & Field Forecast location switching
  app.get('/api/v1/weather/locations', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.json({ locations: [] });
    }
    try {
      const locations = await searchLocationsFree(q);
      res.json({ locations });
    } catch {
      res.json({ locations: [] });
    }
  });

  // Real-Time Weather & Frost/Humidity/Soil Moisture Risk Notification endpoint
  app.get('/api/v1/weather', async (req, res) => {
    const lat = Number(req.query.lat ?? 15.8497);
    const lng = Number(req.query.lng ?? 74.4977);
    const crop = String(req.query.crop || 'tomato');
    const growthStage = String(req.query.growthStage || 'flowering');
    const districtHint = typeof req.query.district === 'string' ? req.query.district : null;
    const frostThresholdC = req.query.frostThresholdC !== undefined ? Number(req.query.frostThresholdC) : 4;
    const humidityThresholdPct = req.query.humidityThresholdPct !== undefined ? Number(req.query.humidityThresholdPct) : 85;
    const cropThresholdSpec = getCropPhysiologicalThresholds(crop);
    const defaultSoilMin = cropThresholdSpec.soil_moisture_optimal_range_pct[0];
    const defaultSoilMax = cropThresholdSpec.soil_moisture_optimal_range_pct[1];
    const soilMoistureMinPct =
      req.query.soilMoistureMinPct !== undefined ? Number(req.query.soilMoistureMinPct) : defaultSoilMin;
    const soilMoistureMaxPct =
      req.query.soilMoistureMaxPct !== undefined ? Number(req.query.soilMoistureMaxPct) : defaultSoilMax;
    const sensorSoilMoisturePct =
      req.query.sensorSoilMoisturePct !== undefined && req.query.sensorSoilMoisturePct !== ''
        ? Number(req.query.sensorSoilMoisturePct)
        : null;
    try {
      const [weather, locationInfo] = await Promise.all([
        fetchOpenMeteoWeather(lat, lng),
        Promise.race([
          reverseGeocodeFree(lat, lng),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
        ]),
      ]);
      let past72h: Past72hWeatherSoilMetrics | null = weather.past72hSummary || null;
      if (past72h && past72h.avgSoilMoisturePct == null) {
        const nasaSoil = await fetchNasaPowerAgroClim(lat, lng).catch(() => null);
        if (nasaSoil && nasaSoil.avgRootZoneSoilWetnessPct !== null) {
          past72h = { ...past72h, nasaRootZoneWetnessPct: nasaSoil.avgRootZoneSoilWetnessPct };
        }
      }
      const enrichedWeather = {
        ...weather,
        past72hSummary: past72h,
        locationName: locationInfo?.displayName || null,
        locationSource: locationInfo?.source || null,
      };
      const environmentalRisk = evaluateEnvironmentalContext(crop, growthStage, weather.current);
      const physiologicalRulebook = evaluatePhysiologicalFlowerDropRisk({
        cropName: crop,
        growthStage,
        past72h,
        districtHint: districtHint || locationInfo?.displayName || null,
      });
      const realtimeAlerts = evaluateRealtimeWeatherAlerts(weather, {
        frostThresholdC: Number.isFinite(frostThresholdC) ? frostThresholdC : 4,
        humidityThresholdPct: Number.isFinite(humidityThresholdPct) ? humidityThresholdPct : 85,
        soilMoistureMinPct: Number.isFinite(soilMoistureMinPct) ? soilMoistureMinPct : defaultSoilMin,
        soilMoistureMaxPct: Number.isFinite(soilMoistureMaxPct) ? soilMoistureMaxPct : defaultSoilMax,
        sensorSoilMoisturePct:
          sensorSoilMoisturePct !== null && Number.isFinite(sensorSoilMoisturePct)
            ? sensorSoilMoisturePct
            : null,
      });
      res.json({
        weather: enrichedWeather,
        environmentalRisk,
        physiologicalRulebook,
        realtimeAlerts,
        soilMoistureThresholds: {
          minPct: Number.isFinite(soilMoistureMinPct) ? soilMoistureMinPct : defaultSoilMin,
          maxPct: Number.isFinite(soilMoistureMaxPct) ? soilMoistureMaxPct : defaultSoilMax,
          cropOptimalRange: cropThresholdSpec.soil_moisture_optimal_range_pct,
          cropName: cropThresholdSpec.cropName,
        },
      });
    } catch (err: any) {
      res.status(503).json({
        error: 'Live weather data unavailable right now.',
        details: err?.message || 'Network error',
        weather: null,
        environmentalRisk: evaluateEnvironmentalContext(crop, growthStage, null),
        physiologicalRulebook: evaluatePhysiologicalFlowerDropRisk({
          cropName: crop,
          growthStage,
          past72h: null,
          districtHint,
        }),
        realtimeAlerts: [],
        soilMoistureThresholds: {
          minPct: Number.isFinite(soilMoistureMinPct) ? soilMoistureMinPct : defaultSoilMin,
          maxPct: Number.isFinite(soilMoistureMaxPct) ? soilMoistureMaxPct : defaultSoilMax,
          cropOptimalRange: cropThresholdSpec.soil_moisture_optimal_range_pct,
          cropName: cropThresholdSpec.cropName,
        },
      });
    }
  });

  app.get('/api/v1/sensors', requireAuth, async (req: AuthRequest, res) => {
    const plotId = req.query.plotId ? Number(req.query.plotId) : undefined;
    const readings = await store.listSensorReadings(req.dbUser!.id, plotId);
    res.json({ readings });
  });

  app.post('/api/v1/sensors', requireAuth, async (req: AuthRequest, res) => {
    const b = req.body || {};
    let validatedPlotId: number | null = null;
    if (b.plotId !== undefined && b.plotId !== null && b.plotId !== '') {
      validatedPlotId = parsePositiveInt(b.plotId);
      if (!validatedPlotId) return res.status(400).json({ error: 'Invalid plotId.' });
      const plot = await store.getPlot(validatedPlotId, req.dbUser!.id);
      if (!plot) return res.status(404).json({ error: 'Plot not found for current user.' });
    }
    const reading = await store.createSensorReading({
      userId: req.dbUser!.id,
      plotId: validatedPlotId,
      sourceType: b.sourceType === 'iot_esp32' || b.sourceType === 'estimated' ? b.sourceType : 'manual',
      deviceId: String(b.deviceId || ''),
      temperatureC: typeof b.temperatureC === 'number' ? b.temperatureC : null,
      relativeHumidity: typeof b.relativeHumidity === 'number' ? b.relativeHumidity : null,
      rainfallMm: typeof b.rainfallMm === 'number' ? b.rainfallMm : null,
      leafWetnessEstimated: b.sourceType !== 'iot_esp32',
      leafWetnessHours: typeof b.leafWetnessHours === 'number' ? b.leafWetnessHours : null,
      soilMoisturePct: typeof b.soilMoisturePct === 'number' ? b.soilMoisturePct : null,
    });
    res.status(201).json({ reading });
  });

  // Belagavi Field Pilot Metrics (honest counts only; raw rows scoped to current user unless staff)
  app.get('/api/v1/pilot-metrics', requireAuth, async (req: AuthRequest, res) => {
    const allMetrics = await store.listPilotMetrics();
    const isStaff = req.dbUser!.role === 'agronomist' || req.dbUser!.role === 'admin';
    const scopedMetrics = isStaff ? allMetrics : allMetrics.filter((m: any) => m.userId === req.dbUser!.id);
    const obsCount = (await store.listAllConsentCommunityObservations()).length;
    const total = allMetrics.length;
    const avgDuration =
      total > 0 ? Math.round(allMetrics.reduce((acc: number, m: any) => acc + Number(m.captureDurationSec || 0), 0) / total) : null;
    const rejectedCount = allMetrics.filter((m: any) => m.imageRejected).length;
    const usefulCount = allMetrics.filter((m: any) => m.usefulResult).length;
    res.json({
      pilotRegion: 'Belagavi District, Karnataka',
      sampleCount: total,
      consentedCommunitySamples: obsCount,
      averageCaptureDurationSec: avgDuration,
      imageRejectionRate: total > 0 ? Number((rejectedCount / total).toFixed(2)) : null,
      usefulResultRate: total > 0 ? Number((usefulCount / total).toFixed(2)) : null,
      metrics: scopedMetrics,
      honestyDisclaimer:
        'Metrics reflect only actual recorded pilot sessions in this deployment. No accuracy claims or yield gains are extrapolated.',
    });
  });

  app.post('/api/v1/pilot-metrics', requireAuth, async (req: AuthRequest, res) => {
    const b = req.body || {};
    const entry = await store.recordPilotMetric({
      userId: req.dbUser!.id,
      farmId: b.farmId ? Number(b.farmId) : null,
      captureDurationSec: Math.max(1, Number(b.captureDurationSec || 30)),
      imageRejected: Boolean(b.imageRejected),
      usefulResult: b.usefulResult !== false,
      farmerUnderstandingRating: b.farmerUnderstandingRating ? Number(b.farmerUnderstandingRating) : null,
      recommendationUsefulnessRating: b.recommendationUsefulnessRating ? Number(b.recommendationUsefulnessRating) : null,
    });
    res.status(201).json({ entry });
  });

  // Gemini Multimodal Media & Free Public API Endpoints (with seamless free fallbacks)
  app.post('/api/v1/audio/transcribe', requireAuth, aiUploadLimiter, async (req, res) => {
    const audioCheck = validateAudioPayload(req.body);
    if (!audioCheck.ok) {
      return res.status(audioCheck.status).json({ error: audioCheck.error });
    }
    const languageHint = sanitizeUntrustedText(req.body?.languageHint || 'English and Kannada', 60);
    try {
      if (hasGeminiApiKey()) {
        const transcript = await transcribeFieldAudio(audioCheck.base64Data, audioCheck.mimeType, languageHint);
        return res.json({ modelUsed: 'gemini-3.5-transcribe', transcript });
      }
      const groqRes = await transcribeGroqWhisperFallback(audioCheck.base64Data, audioCheck.mimeType);
      if (groqRes) {
        return res.json({ modelUsed: groqRes.modelUsed, transcript: groqRes.transcript });
      }
      return res.json({ modelUsed: 'browser-web-speech-api', fallback: 'browser_speech', transcript: '' });
    } catch {
      const groqRes = await transcribeGroqWhisperFallback(audioCheck.base64Data, audioCheck.mimeType).catch(() => null);
      if (groqRes) {
        return res.json({ modelUsed: groqRes.modelUsed, transcript: groqRes.transcript });
      }
      return res.json({ modelUsed: 'browser-web-speech-api', fallback: 'browser_speech', transcript: '' });
    }
  });

  app.post('/api/v1/translate', requireAuth, async (req, res) => {
    const textsRaw = Array.isArray(req.body?.texts) ? req.body.texts : [];
    const rawLang = typeof req.body?.targetLang === 'string' ? req.body.targetLang : typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage : 'en';
    const langCode = LANGUAGE_CODES.has(rawLang) ? rawLang : 'en';
    const texts: string[] = textsRaw.slice(0, 40).map((item: unknown) => String(item ?? '').slice(0, 800));
    if (langCode === 'en' || texts.length === 0) {
      return res.json({ targetLang: langCode, translations: texts });
    }

    const results = new Array<string>(texts.length);
    const uncachedIndices: number[] = [];
    const uncachedTexts: string[] = [];

    texts.forEach((txt: string, idx: number) => {
      const clean = txt.trim();
      if (!clean) {
        results[idx] = txt;
        return;
      }
      const cached = getCachedTranslation(clean, langCode);
      if (cached) {
        results[idx] = cached;
      } else {
        uncachedIndices.push(idx);
        uncachedTexts.push(clean);
      }
    });

    if (uncachedTexts.length > 0) {
      let translatedBatch: string[] | null = null;
      if (hasGeminiApiKey()) {
        translatedBatch = await translateBatchWithGemini(uncachedTexts, langCode);
      }
      if (!translatedBatch) {
        translatedBatch = await translateBatchFree(uncachedTexts, langCode);
      }
      uncachedIndices.forEach((origIdx, batchIdx) => {
        const out = translatedBatch![batchIdx] || uncachedTexts[batchIdx];
        if (out !== uncachedTexts[batchIdx]) {
          setCachedTranslation(uncachedTexts[batchIdx], langCode, out);
        }
        results[origIdx] = out;
      });
    }

    return res.json({ targetLang: langCode, translations: results });
  });

  app.post('/api/v1/audio/tts', requireAuth, async (req, res) => {
    const { text, language } = req.body || {};
    if (!text) return res.status(400).json({ error: 'text is required.' });
    const langCode = typeof language === 'string' && LANGUAGE_CODES.has(language) ? language : 'en';
    const rawText = sanitizeUntrustedText(text, 1200);
    if (!rawText) return res.status(400).json({ error: 'text is required.' });
    let spokenText = rawText;

    try {
      if (!hasGeminiApiKey()) {
        if (langCode !== 'en') {
          spokenText = (await translateTextFree(rawText, langCode)) || rawText;
        }
        const freeAudio = await generateFreeMultilingualTtsAudio(spokenText, langCode);
        if (freeAudio) {
          return res.json({
            modelUsed: freeAudio.modelUsed,
            base64Audio: freeAudio.base64Audio,
            mimeType: freeAudio.mimeType,
            text: spokenText,
            language: langCode,
          });
        }
        return res.json({
          modelUsed: langCode === 'en' ? 'browser-web-speech-api' : 'browser-web-speech-api+free-translate',
          fallback: 'speechSynthesis',
          text: spokenText,
          language: langCode,
        });
      }
      spokenText = await Promise.race([
        translateGuidanceForSpeech(rawText, langCode),
        new Promise<string>((resolve) => setTimeout(() => resolve(rawText), 5000)),
      ]);
      if (langCode !== 'en' && spokenText.trim() === rawText.trim()) {
        spokenText = (await translateTextFree(rawText, langCode)) || spokenText;
      }
      const audio = await Promise.race([
        generateSpeechTts(spokenText, langCode),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Gemini TTS timed out')), 8000)),
      ]);
      return res.json({
        modelUsed: audio.modelUsed,
        base64Audio: audio.base64Audio,
        mimeType: audio.mimeType,
        text: spokenText,
        language: langCode,
      });
    } catch {
      if (spokenText === rawText && langCode !== 'en') {
        spokenText = (await translateTextFree(rawText, langCode)) || rawText;
      }
      const freeAudio = await generateFreeMultilingualTtsAudio(spokenText, langCode);
      if (freeAudio) {
        return res.json({
          modelUsed: freeAudio.modelUsed,
          base64Audio: freeAudio.base64Audio,
          mimeType: freeAudio.mimeType,
          text: spokenText,
          language: langCode,
        });
      }
      return res.json({
        modelUsed: 'browser-web-speech-api',
        fallback: 'speechSynthesis',
        text: spokenText,
        language: langCode,
      });
    }
  });

  app.post('/api/v1/translate-speech', requireAuth, async (req, res) => {
    const rawText = sanitizeUntrustedText(String(req.body?.text || ''), 800);
    if (!rawText) {
      return res.status(400).json({ error: 'text is required.' });
    }
    const rawTarget = String(req.body?.targetLang || req.body?.targetLanguage || 'en');
    const targetLangCode = LANGUAGE_CODES.has(rawTarget) ? rawTarget : 'en';
    const rawSource = String(req.body?.sourceLang || req.body?.sourceLanguage || 'auto');
    const sourceLangCode = LANGUAGE_CODES.has(rawSource) ? rawSource : 'auto';

    let translatedText = rawText;
    try {
      if (hasGeminiApiKey()) {
        const batch = await translateBatchWithGemini([rawText], targetLangCode);
        if (batch && batch[0]) translatedText = batch[0];
      }
      if (!translatedText || translatedText === rawText) {
        translatedText = await translateSpeechTextFree(rawText, targetLangCode, sourceLangCode);
      }
    } catch {
      translatedText = await translateSpeechTextFree(rawText, targetLangCode, sourceLangCode);
    }

    let base64Audio: string | undefined;
    let mimeType: string | undefined;
    let modelUsed = 'bloomguard-live-translate-bridge';

    try {
      if (hasGeminiApiKey()) {
        const gAudio = await Promise.race([
          generateSpeechTts(translatedText, targetLangCode),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Gemini TTS timed out')), 7000)),
        ]);
        base64Audio = gAudio.base64Audio;
        mimeType = gAudio.mimeType;
        modelUsed = gAudio.modelUsed;
      }
    } catch {
      // Fall through to free multilingual TTS
    }

    if (!base64Audio) {
      const freeAudio = await generateFreeMultilingualTtsAudio(translatedText, targetLangCode);
      if (freeAudio) {
        base64Audio = freeAudio.base64Audio;
        mimeType = freeAudio.mimeType;
        modelUsed = freeAudio.modelUsed;
      }
    }

    return res.json({
      inputTranscript: rawText,
      outputTranscript: translatedText,
      targetLang: targetLangCode,
      sourceLang: sourceLangCode,
      base64Audio,
      mimeType,
      modelUsed,
    });
  });

  app.post('/api/v1/media/analyze-video', requireAuth, aiUploadLimiter, async (req, res) => {
    const videoCheck = validateVideoPayload(req.body);
    if (!videoCheck.ok) {
      return res.status(videoCheck.status).json({ error: videoCheck.error });
    }
    const { crop, language } = req.body || {};
    const langCode = typeof language === 'string' && LANGUAGE_CODES.has(language) ? language : 'en';
    const safeCrop = sanitizeUntrustedText(crop || 'flower crop', 80);
    try {
      if (!hasGeminiApiKey()) {
        throw new Error('GEMINI_API_KEY not configured');
      }
      const result = await analyzeFieldVideo(videoCheck.base64Data, videoCheck.mimeType, safeCrop, langCode);
      return res.json(result);
    } catch {
      let analysis = `Field video received for ${safeCrop}. Snap 1 clear close-up photo (15–20 cm from an affected leaf or bud) in the Scan workspace for instant lesion screening.\n\nChecklist while reviewing your clip:\n1. Look for dark concentric spots, white powdery patches, or curled new shoots.\n2. Check flower bud bases for thrips/mites or heat scorch.\n3. Run Differential Crop Stress Investigation to narrow environmental, pest, or fungal factors.`;
      if (langCode !== 'en') {
        analysis = (await translateTextFree(analysis, langCode)) || analysis;
      }
      return res.json({
        modelUsed: 'bloomguard-field-video-checklist',
        analysis,
      });
    }
  });

  const handleMapsGrounding = async (req: AuthRequest, res: Response) => {
    const rawLat = req.body?.lat;
    const rawLng = req.body?.lng;
    const lat = Number.isFinite(Number(rawLat)) ? Number(rawLat) : 15.8497;
    const lng = Number.isFinite(Number(rawLng)) ? Number(rawLng) : 74.4977;
    const query = sanitizeUntrustedText(req.body?.query || '', 240);
    const category = sanitizeUntrustedText(req.body?.category || 'kvk', 40);
    const rawLang = typeof req.body?.language === 'string' ? req.body.language : 'en';
    const language = LANGUAGE_CODES.has(rawLang) ? rawLang : 'en';

    try {
      if (!hasGeminiApiKey()) {
        throw new Error('GEMINI_API_KEY not configured');
      }
      const result = await Promise.race([
        findExtensionCenters({ lat, lng, query, category, language }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Extension center lookup timed out')), 10_000)
        ),
      ]);
      if (result.places && result.places.length > 0) {
        return res.json(result);
      }
      const publicFallback = await searchPublicExtensionCenters(lat, lng, query || category);
      return res.json({
        ...result,
        modelUsed: `${result.modelUsed}+${publicFallback.modelUsed}`,
        markdown: result.markdown ? `${result.markdown}\n\n${publicFallback.markdown}` : publicFallback.markdown,
        places: publicFallback.places,
        groundingSource: 'gemini-google-maps+public-directory',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      const publicResult = await searchPublicExtensionCenters(lat, lng, query || category);
      return res.json({
        ...publicResult,
        category,
        groundingSource: 'public-directory',
        groundingNotice: formatted.message,
      });
    }
  };

  app.post('/api/v1/maps/extension-centers', requireAuth, handleMapsGrounding);
  app.post('/api/v1/maps/ground', requireAuth, handleMapsGrounding);

  const handleAgronomyChat = async (req: AuthRequest, res: Response) => {
    const message = sanitizeUntrustedText(req.body?.message || '', 2000);
    if (!message) {
      return res.status(400).json({ error: 'message is required.' });
    }
    const rawLang = typeof req.body?.language === 'string' ? req.body.language : 'en';
    const language = LANGUAGE_CODES.has(rawLang) ? rawLang : 'en';
    const roleId = typeof req.body?.roleId === 'string' ? req.body.roleId : 'plant_doctor';
    const mode = typeof req.body?.mode === 'string' ? req.body.mode : 'general';
    const enableMapsGrounding = Boolean(req.body?.enableMapsGrounding);
    const lat = Number.isFinite(Number(req.body?.lat)) ? Number(req.body?.lat) : undefined;
    const lng = Number.isFinite(Number(req.body?.lng)) ? Number(req.body?.lng) : undefined;
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-20)
          .map((item: any) => ({
            role: item?.role === 'model' ? ('model' as const) : ('user' as const),
            text: sanitizeUntrustedText(item?.text || '', 2000),
          }))
          .filter((item: any) => item.text.length > 0)
      : [];
    const fieldContext =
      req.body?.fieldContext && typeof req.body.fieldContext === 'object'
        ? {
            activeCrop: sanitizeUntrustedText(req.body.fieldContext.activeCrop || '', 80) || undefined,
            plotName: sanitizeUntrustedText(req.body.fieldContext.plotName || '', 80) || undefined,
            latestDiagnosis:
              sanitizeUntrustedText(req.body.fieldContext.latestDiagnosis || '', 280) || undefined,
            weatherSummary:
              sanitizeUntrustedText(req.body.fieldContext.weatherSummary || '', 220) || undefined,
          }
        : undefined;

    if (!hasGeminiApiKey()) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets for Gemini multi-turn chat.',
        code: 'GEMINI_API_KEY_NOT_CONFIGURED',
      });
    }

    const predictedRouting = (await import('./src/shared/chatbotConfig.ts')).selectChatModelAndMode({
      requestedMode: mode,
      roleId,
      message,
      historyLength: history.length,
      allowPaidModels: true,
    });

    try {
      const chatRes = await runGeminiAgronomyChat({
        message,
        history,
        roleId,
        mode,
        language,
        enableMapsGrounding,
        lat,
        lng,
        fieldContext,
      });
      return res.json(chatRes);
    } catch (err) {
      const formatted = formatChatGeminiError(err, predictedRouting.model);
      return res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        attemptedModel: predictedRouting.model,
        fallbackSuggestion: formatted.fallbackSuggestion || null,
      });
    }
  };

  app.post('/api/v1/chat', requireAuth, aiUploadLimiter, handleAgronomyChat);
  app.post('/api/v1/ai/chat', requireAuth, aiUploadLimiter, handleAgronomyChat);

  app.post('/api/v1/ai/quick-assist', requireAuth, aiUploadLimiter, async (req, res) => {
    const prompt = sanitizeUntrustedText(req.body?.prompt || '', 1000);
    const rawLang = typeof req.body?.language === 'string' ? req.body.language : 'en';
    const langCode = LANGUAGE_CODES.has(rawLang) ? rawLang : 'en';
    if (!prompt) return res.status(400).json({ error: 'prompt is required.' });
    try {
      if (hasGeminiApiKey()) {
        try {
          const result = await Promise.race([
            quickFieldAssist(prompt, langCode),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Quick assist timed out')), 6000)),
          ]);
          return res.json(result);
        } catch (geminiErr) {
          if (!getGemma4EndpointConfig()) throw geminiErr;
        }
      }
      if (getGemma4EndpointConfig()) {
        const localRes = await quickFieldAssistWithGemma4Local(prompt, langCode);
        return res.json({ ...localRes, language: langCode });
      }
      const freeLlm = await queryFreeOpenAiCompatibleFallback(prompt, undefined, langCode);
      if (freeLlm) {
        return res.json({ ...freeLlm, language: langCode });
      }
      throw new Error('GEMINI_API_KEY not configured');
    } catch {
      const q = prompt.toLowerCase();
      const matchedCrop = CROP_REGISTRY.find(
        (c) => q.includes(c.nameEn.toLowerCase()) || q.includes(c.id)
      );
      const articles = await store.listKnowledgeArticles();
      const matchedArticle = articles.find(
        (a: any) =>
          String(a.title || '').toLowerCase().includes(q) ||
          (matchedCrop && String(a.crop || '').toLowerCase().includes(matchedCrop.nameEn.toLowerCase()))
      );
      let text = matchedCrop
        ? `${matchedCrop.nameEn} (${matchedCrop.botanicalName}): Watch for ${matchedCrop.commonRealWorldProblems.slice(0, 3).join(', ')}. Inspect lower leaves and flower buds in morning daylight, avoid overhead watering, and remove heavily affected tissue safely.`
        : matchedArticle
          ? `${matchedArticle.title}: ${matchedArticle.description || ''}`
          : 'Inspect 5 representative plants in morning daylight, check both leaf undersides and flower bud bases, avoid overhead irrigation during humid evenings, and consult a local KVK extension specialist before any targeted intervention.';
      if (langCode !== 'en') {
        text = (await translateTextFree(text, langCode)) || text;
      }
      return res.json({ modelUsed: 'bloomguard-local-assist-v1', text, language: langCode });
    }
  });

  // Explicit JSON 404 for unknown /api/* paths so API clients never receive SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const server = http.createServer(app);

  // Frontend Vite / Static Middleware
  if (!options.skipVite) {
    if (NODE_ENV !== 'production') {
      const hmrDisabled = process.env.DISABLE_HMR === 'true';
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          ws: hmrDisabled ? false : { server },
          hmr: hmrDisabled ? false : { server },
        },
        appType: 'spa',
      });
      if (hmrDisabled) {
        app.get('/@vite-plugin-pwa/pwa-entry-point-loaded', (_req, res) => {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          return res.send('export default function registerDevSW() {}\n');
        });
        app.get('/@vite/client', async (_req, res, next) => {
          try {
            const transformed = await vite.transformRequest('/@vite/client');
            if (!transformed?.code) return next();
            const safeCode = transformed.code
              .replace(
                /transport\.connect\(createHMRHandler\(handleMessage\)\);/g,
                '/* HMR disabled (DISABLE_HMR=true): WebSocket skipped */'
              )
              .replace(
                /setupForwardConsoleHandler\(transport,\s*forwardConsole\);/g,
                '/* HMR disabled (DISABLE_HMR=true) */'
              )
              .replace(
                /else throw new SendBeforeConnectError\("send was called before connect"\);/g,
                'else return;'
              )
              .replace(
                /else throw new SendBeforeConnectError\("invoke was called before connect"\);/g,
                'else return undefined;'
              );
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            return res.send(safeCode);
          } catch {
            return next();
          }
        });
      }
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      if (fs.existsSync(distDir)) {
        app.use(express.static(distDir));
        app.get('*', (req, res, next) => {
          if (req.path.startsWith('/api/')) return next();
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    }
  }

  // Live API WebSocket bridges at /ws/live and /ws/live-translate (16kHz PCM in / 24kHz PCM out)
  const wss = new WebSocketServer({ noServer: true });
  const translateWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname !== '/ws/live' && reqUrl.pathname !== '/ws/live-translate') {
        return; // Let Vite or others ignore/handle
      }
      const token = reqUrl.searchParams.get('token') || '';
      const clientId = reqUrl.searchParams.get('clientId') || '';
      if (token) {
        await adminAuth.verifyIdToken(token);
      } else if (!/^[a-zA-Z0-9_-]{8,80}$/.test(clientId)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      const targetServer = reqUrl.pathname === '/ws/live-translate' ? translateWss : wss;
      targetServer.handleUpgrade(request, socket, head, (ws) => {
        targetServer.emit('connection', ws, reqUrl);
      });
    } catch {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
    }
  });

  const ALLOWED_LIVE_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir', 'Aoede', 'Leda', 'Orus']);

  wss.on('connection', async (clientWs: WebSocket, reqUrl: URL) => {
    const rawLang = reqUrl.searchParams.get('lang') || 'en';
    const langCode = LANGUAGE_CODES.has(rawLang) ? rawLang : 'en';
    const langName = SUPPORTED_LANGUAGES.find((l) => l.code === langCode)?.label || 'English';
    const rawVoice = reqUrl.searchParams.get('voice') || 'Zephyr';
    const voiceName = ALLOWED_LIVE_VOICES.has(rawVoice) ? rawVoice : 'Zephyr';
    const rawContext = sanitizeUntrustedText(reqUrl.searchParams.get('context') || '', 400);

    if (!hasGeminiApiKey()) {
      let msg =
        'Live two-way Gemini voice streaming requires GEMINI_API_KEY in Settings > Secrets.';
      if (langCode !== 'en') {
        msg = (await translateTextFree(msg, langCode)) || msg;
      }
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            code: 'GEMINI_API_KEY_NOT_CONFIGURED',
            message: msg,
          })
        );
        clientWs.send(JSON.stringify({ type: 'closed' }));
        clientWs.close();
      }
      return;
    }

    const systemInstruction = [
      `You are BloomGuard AI voice scouting advisor powered by Gemini Live. Speak and reply ONLY in ${langName} (${langCode}) using natural, clear agricultural terms farmers understand.`,
      'Help farmers inspect flower buds, leaves, and crop health in real time, check weather stress, and ask concise clarifying questions. Never prescribe commercial chemical brand names or numeric dosages.',
      rawContext ? `Active field context from farmer's workspace: ${rawContext}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    let liveSession: any = null;
    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready', model: 'gemini-4-live', voice: voiceName }));
            }
          },
          onmessage: (msg: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = msg?.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                })
              );
            }
            const parts = content?.modelTurn?.parts || [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                  })
                );
              }
              if (part.text) {
                clientWs.send(JSON.stringify({ type: 'text', text: part.text }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turnComplete' }));
            }
          },
          onerror: (err: any) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              const formatted = formatGeminiError(err);
              clientWs.send(JSON.stringify({ type: 'error', message: formatted.message, code: formatted.code }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', message: formatted.message, code: formatted.code }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());
        if (msg.type === 'audio' && msg.data && liveSession) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'video' && msg.data && liveSession) {
          liveSession.sendRealtimeInput({
            video: {
              data: msg.data,
              mimeType: msg.mimeType || 'image/jpeg',
            },
          });
        } else if (msg.type === 'text' && msg.text && liveSession) {
          liveSession.sendRealtimeInput({
            text: String(msg.text),
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  // Dedicated Live Speech-to-Speech Translation bridge (Gemini Live when configured + automatic keyless Speech Bridge fallback)
  translateWss.on('connection', async (clientWs: WebSocket, reqUrl: URL) => {
    const rawTarget = reqUrl.searchParams.get('targetLang') || 'es';
    const targetLangCode = LANGUAGE_CODES.has(rawTarget) ? rawTarget : 'es';
    const rawSource = reqUrl.searchParams.get('sourceLang') || 'auto';
    const defaultSourceLang = LANGUAGE_CODES.has(rawSource) ? rawSource : 'auto';
    const echoTargetLanguage = reqUrl.searchParams.get('echoTarget') === 'true';
    const rawVoice = reqUrl.searchParams.get('voice') || '';
    const presetVoice = ALLOWED_LIVE_VOICES.has(rawVoice) ? rawVoice : '';

    let translateSession: any = null;
    let bridgeModeActive = false;

    const handleBridgeUtterance = async (rawText: string, sourceHint?: string) => {
      const clean = sanitizeUntrustedText(rawText, 800);
      if (!clean || clientWs.readyState !== WebSocket.OPEN) return;
      const src = sourceHint && LANGUAGE_CODES.has(sourceHint) ? sourceHint : defaultSourceLang;

      clientWs.send(JSON.stringify({ type: 'inputTranscript', text: clean }));

      let translatedText = clean;
      try {
        if (hasGeminiApiKey()) {
          const batch = await translateBatchWithGemini([clean], targetLangCode);
          if (batch && batch[0]) translatedText = batch[0];
        }
        if (!translatedText || translatedText === clean) {
          translatedText = await translateSpeechTextFree(clean, targetLangCode, src);
        }
      } catch {
        translatedText = await translateSpeechTextFree(clean, targetLangCode, src);
      }

      if (clientWs.readyState !== WebSocket.OPEN) return;
      clientWs.send(JSON.stringify({ type: 'outputTranscript', text: translatedText }));

      try {
        const freeAudio = await generateFreeMultilingualTtsAudio(translatedText, targetLangCode);
        if (clientWs.readyState !== WebSocket.OPEN) return;
        if (freeAudio) {
          clientWs.send(
            JSON.stringify({
              type: 'ttsAudio',
              data: freeAudio.base64Audio,
              mimeType: freeAudio.mimeType,
            })
          );
        } else {
          clientWs.send(
            JSON.stringify({
              type: 'speakFallback',
              text: translatedText,
              language: targetLangCode,
            })
          );
        }
      } catch {
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(
            JSON.stringify({
              type: 'speakFallback',
              text: translatedText,
              language: targetLangCode,
            })
          );
        }
      }

      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'turnComplete' }));
      }
    };

    const activateKeylessBridge = () => {
      if (bridgeModeActive) return;
      bridgeModeActive = true;
      try {
        translateSession?.close?.();
      } catch {
        // Ignore close errors
      }
      translateSession = null;
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'ready',
            model: 'bloomguard-live-translate-bridge',
            mode: 'speech_bridge',
            targetLang: targetLangCode,
            sourceLang: defaultSourceLang,
          })
        );
      }
    };

    clientWs.on('message', (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());
        if ((msg.type === 'translate_text' || msg.type === 'text') && msg.text) {
          void handleBridgeUtterance(String(msg.text), typeof msg.sourceLang === 'string' ? msg.sourceLang : undefined);
        } else if (msg.type === 'audio' && msg.data && translateSession && !bridgeModeActive) {
          translateSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      try {
        translateSession?.close();
      } catch {
        // Ignore close errors
      }
    });

    if (!hasGeminiApiKey()) {
      activateKeylessBridge();
      return;
    }

    try {
      translateSession = await liveAi.live.connect({
        model: 'gemini-4-live-translate',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode: targetLangCode,
            echoTargetLanguage,
          },
          ...(presetVoice
            ? {
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: presetVoice } },
                },
              }
            : {}),
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN && !bridgeModeActive) {
              clientWs.send(JSON.stringify({ type: 'ready', model: 'gemini-4-live-translate', mode: 'gemini_live' }));
            }
          },
          onmessage: (msg: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN || bridgeModeActive) return;
            const content = msg?.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                })
              );
            }
            const parts = content?.modelTurn?.parts || [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                  })
                );
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turnComplete' }));
            }
          },
          onerror: () => {
            // Gracefully switch to keyless speech bridge instead of failing on quota/key errors
            activateKeylessBridge();
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN && !bridgeModeActive) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });
    } catch {
      activateKeylessBridge();
    }
  });

  return { app, server };
}

// Start server when run directly
const isDirectEntry =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === path.resolve('server.ts') ||
    path.resolve(process.argv[1]).endsWith('/server.ts'));

if (isDirectEntry) {
  createBloomGuardServer()
    .then(({ server }) => {
      server.listen(PORT, '0.0.0.0', () => {
        console.log(`BloomGuard AI server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start BloomGuard server:', err);
      process.exit(1);
    });
}
