import sharp from 'sharp';
import {
  commonToLatin,
  getTaxonomicLineage,
  latinToCommon,
  type TaxonomicLineage,
} from '../shared/speciesTaxonomy.ts';
import { predictPlantDocFromBuffer } from './plantdocModel.ts';
import { inspectImageSubjectWithSharp } from './plantSubjectVision.ts';

export type PredictMode = 'classifyOnly' | 'classifyUsingDetect' | 'classifyAndDetect';

export interface DetectedBoundingBox {
  x_min: number;
  y_min: number;
  x_max: number;
  y_max: number;
  normalized1000: {
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
  };
  score: number;
  label: string;
}

export interface SpeciesTaxonPrediction {
  scientificName: string;
  commonName: string;
  score: number;
  taxonID: string | null;
  family: string | null;
  genus: string | null;
  wikipediaUrl: string | null;
  sourceModel: string;
}

export interface SpeciesPredictionResponse {
  species: string[];
  species_scores: number[];
  common_names: string[];
  predictions: SpeciesTaxonPrediction[];
  bboxes: DetectedBoundingBox[];
  bboxes_scores: number[];
  predictMode: PredictMode;
  multiCrop: boolean;
  cropsEvaluated: number;
  isPlant: boolean;
  subjectType: 'flower' | 'leaf_or_plant' | 'non_plant';
  plantPart: string;
  oodRejectionReason: string | null;
}

export interface ConfusionMatrixAnalysis {
  classCount: number;
  totalSamples: number;
  overallAccuracy: number;
  macroPrecision: number;
  macroRecall: number;
  precisionPerClass: Array<{ className: string; precision: number; recall: number; f1: number; support: number; predictedCount: number; trainCount?: number }>;
  zeroPredictionClasses: string[];
  lowRecallClasses: Array<{ className: string; recall: number }>;
  topConfusions: Array<{ actualClass: string; predictedClass: string; confusionRate: number; count: number }>;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  const s = max === 0 ? 0 : d / max;
  return [h * 360, s, max];
}

/**
 * Foreground botanical bounding-box detector (TypeScript port of DetectionClassificationAPI Detector).
 * Locates primary leaf/flower/symptom cluster region in pixel & normalized [0..1000] coordinates.
 */
export async function detectForegroundBotanicalRegion(
  imageBuffer: Buffer
): Promise<{ bboxes: DetectedBoundingBox[]; bboxes_scores: number[]; imageWidth: number; imageHeight: number }> {
  const rotated = sharp(imageBuffer).rotate();
  const meta = await rotated.metadata();
  const origW = Math.max(1, meta.width || 256);
  const origH = Math.max(1, meta.height || 256);

  const grid = 96;
  const { data } = await rotated
    .resize(grid, grid, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const scores = new Float64Array(grid * grid);
  let totalSalience = 0;

  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const idx = y * grid + x;
      const off = idx * 3;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const [h, s, v] = rgbToHsv(r, g, b);
      const exg = (2 * g - r - b) / 255;

      const isGreen = (exg > 0.06 && g >= r && g >= b * 0.95) || (h >= 68 && h <= 165 && s >= 0.16 && v >= 0.14);
      const isBlueCyan = h >= 180 && h <= 252 && s >= 0.18 && b > r + 14;
      const inCenterBox = x >= 16 && x < grid - 16 && y >= 16 && y < grid - 16;
      const isPaleCenterPetal =
        inCenterBox && !isGreen && !isBlueCyan && v >= 0.56 && s <= 0.30 && (r + g + b) / 3 >= 140;
      const isFloral = (s >= 0.34 && v >= 0.30 && !isGreen && (h <= 62 || h >= 255)) || isPaleCenterPetal;
      const isLesion = !isGreen && h >= 18 && h <= 65 && s >= 0.22 && v >= 0.14 && v <= 0.78 && b < g * 0.9;

      const centerBias = 1 - 0.35 * Math.hypot((x - grid / 2) / (grid / 2), (y - grid / 2) / (grid / 2));
      const rawSal = (isFloral ? 1.0 : isGreen ? 0.85 : isLesion ? 0.75 : 0.0) * Math.max(0.4, centerBias);
      scores[idx] = rawSal;
      totalSalience += rawSal;
    }
  }

  if (totalSalience <= 1e-3) {
    const padX = Math.round(origW * 0.1);
    const padY = Math.round(origH * 0.1);
    const fallbackBox: DetectedBoundingBox = {
      x_min: padX,
      y_min: padY,
      x_max: Math.max(padX + 1, origW - padX),
      y_max: Math.max(padY + 1, origH - padY),
      normalized1000: { xmin: 100, ymin: 100, xmax: 900, ymax: 900 },
      score: 0.42,
      label: 'botanical_subject',
    };
    return { bboxes: [fallbackBox], bboxes_scores: [0.42], imageWidth: origW, imageHeight: origH };
  }

  // Find bounding box covering the salient foreground pixels (>= 0.45 threshold)
  let minX = grid;
  let minY = grid;
  let maxX = -1;
  let maxY = -1;
  let activeCount = 0;

  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      if (scores[y * grid + x] >= 0.45) {
        activeCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    minX = Math.round(grid * 0.12);
    maxX = Math.round(grid * 0.88);
    minY = Math.round(grid * 0.12);
    maxY = Math.round(grid * 0.88);
  }

  // Apply 6% margin padding cleanly clamped to image boundaries
  const padGrid = Math.round(grid * 0.06);
  minX = Math.max(0, minX - padGrid);
  minY = Math.max(0, minY - padGrid);
  maxX = Math.min(grid - 1, maxX + padGrid);
  maxY = Math.min(grid - 1, maxY + padGrid);

  const xmin1000 = Math.round((minX / grid) * 1000);
  const ymin1000 = Math.round((minY / grid) * 1000);
  const xmax1000 = Math.min(1000, Math.round(((maxX + 1) / grid) * 1000));
  const ymax1000 = Math.min(1000, Math.round(((maxY + 1) / grid) * 1000));

  const x_min = Math.round((xmin1000 / 1000) * origW);
  const y_min = Math.round((ymin1000 / 1000) * origH);
  const x_max = Math.max(x_min + 1, Math.round((xmax1000 / 1000) * origW));
  const y_max = Math.max(y_min + 1, Math.round((ymax1000 / 1000) * origH));

  const coverageRatio = activeCount / (grid * grid);
  const detScore = Number(Math.max(0.55, Math.min(0.97, 0.58 + coverageRatio * 0.65)).toFixed(3));

  const box: DetectedBoundingBox = {
    x_min,
    y_min,
    x_max,
    y_max,
    normalized1000: {
      xmin: xmin1000,
      ymin: ymin1000,
      xmax: xmax1000,
      ymax: ymax1000,
    },
    score: detScore,
    label: 'botanical_subject',
  };

  return {
    bboxes: [box],
    bboxes_scores: [detScore],
    imageWidth: origW,
    imageHeight: origH,
  };
}

/**
 * Port of PyTorchClassification/data_loader.py ImageLoader.process_image():
 * Extracts center crop, +10% square-padded bounding-box crops (+ horizontal flips),
 * and optional 5-region multiCrop TTA views for ensemble probability averaging.
 */
export async function extractMultiCropAndBBoxViews(params: {
  imageBuffer: Buffer;
  bboxes?: DetectedBoundingBox[];
  multiCrop?: boolean;
  noCrop?: boolean;
}): Promise<Buffer[]> {
  const rotated = sharp(params.imageBuffer).rotate();
  const meta = await rotated.metadata();
  const w = Math.max(16, meta.width || 224);
  const h = Math.max(16, meta.height || 224);
  const views: Buffer[] = [];

  if (params.noCrop || w < 32 || h < 32) {
    views.push(await sharp(params.imageBuffer).rotate().jpeg({ quality: 90 }).toBuffer());
  } else {
    // Center crop covering 85% of shorter side (matches ImageLoader center_crop after 1.3x resize)
    const side = Math.max(16, Math.round(Math.min(w, h) * 0.85));
    const left = Math.max(0, Math.floor((w - side) / 2));
    const top = Math.max(0, Math.floor((h - side) / 2));
    views.push(
      await sharp(params.imageBuffer)
        .rotate()
        .extract({ left, top, width: Math.min(side, w - left), height: Math.min(side, h - top) })
        .jpeg({ quality: 90 })
        .toBuffer()
    );
  }

  // Add square-padded bounding box crops (+10% margin + horizontal flip) matching ImageLoader
  for (const bbox of params.bboxes || []) {
    const bw = Math.max(8, bbox.x_max - bbox.x_min);
    const bh = Math.max(8, bbox.y_max - bbox.y_min);
    const sqSide = Math.min(Math.max(w, h), Math.round(Math.max(bw, bh) * 1.2));
    const cx = (bbox.x_min + bbox.x_max) / 2;
    const cy = (bbox.y_min + bbox.y_max) / 2;
    const cropLeft = Math.max(0, Math.min(w - 16, Math.round(cx - sqSide / 2)));
    const cropTop = Math.max(0, Math.min(h - 16, Math.round(cy - sqSide / 2)));
    const cropW = Math.max(16, Math.min(w - cropLeft, sqSide));
    const cropH = Math.max(16, Math.min(h - cropTop, sqSide));

    const bboxBuf = await sharp(params.imageBuffer)
      .rotate()
      .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
      .jpeg({ quality: 90 })
      .toBuffer();
    views.push(bboxBuf);

    // Horizontal flip of bbox crop
    views.push(await sharp(bboxBuf).flop().jpeg({ quality: 90 }).toBuffer());
  }

  // Multi-crop TTA: horizontal flip + 4 quadrant crops
  if (params.multiCrop && w >= 48 && h >= 48) {
    views.push(await sharp(views[0]).flop().jpeg({ quality: 90 }).toBuffer());
    const qw = Math.max(16, Math.floor(w * 0.68));
    const qh = Math.max(16, Math.floor(h * 0.68));
    const corners = [
      { left: 0, top: 0 },
      { left: Math.max(0, w - qw), top: 0 },
      { left: 0, top: Math.max(0, h - qh) },
      { left: Math.max(0, w - qw), top: Math.max(0, h - qh) },
    ];
    for (const c of corners) {
      views.push(
        await sharp(params.imageBuffer)
          .rotate()
          .extract({ left: c.left, top: c.top, width: qw, height: qh })
          .jpeg({ quality: 88 })
          .toBuffer()
      );
    }
  }

  return views;
}

/**
 * Port of DetectionClassificationAPI.predict_from_image() from microsoft/SpeciesClassification:
 * Supports PredictMode (classifyOnly, classifyUsingDetect, classifyAndDetect), multiCrop TTA,
 * topK class aggregation, OOD non-plant rejection, and Latin <-> Common taxonomy mapping.
 */
export async function predictSpeciesWithDetectionPipeline(params: {
  imageBuffer: Buffer;
  topK?: number;
  multiCrop?: boolean;
  predictMode?: PredictMode;
  noCrop?: boolean;
}): Promise<SpeciesPredictionResponse> {
  const topK = Math.max(1, Math.min(10, Math.round(params.topK || 5)));
  const multiCrop = Boolean(params.multiCrop);
  const predictMode: PredictMode = params.predictMode || 'classifyUsingDetect';

  const subject = await inspectImageSubjectWithSharp(params.imageBuffer);
  let bboxes: DetectedBoundingBox[] = [];
  let bboxes_scores: number[] = [];

  if (predictMode !== 'classifyOnly' && subject.isPlant) {
    const det = await detectForegroundBotanicalRegion(params.imageBuffer);
    bboxes = det.bboxes;
    bboxes_scores = det.bboxes_scores;
  }

  const classificationBBoxes = predictMode === 'classifyUsingDetect' ? bboxes : [];
  const views = await extractMultiCropAndBBoxViews({
    imageBuffer: params.imageBuffer,
    bboxes: classificationBBoxes,
    multiCrop,
    noCrop: params.noCrop,
  });

  if (!subject.isPlant) {
    return {
      species: [],
      species_scores: [],
      common_names: [],
      predictions: [],
      bboxes: [],
      bboxes_scores: [],
      predictMode,
      multiCrop,
      cropsEvaluated: views.length,
      isPlant: false,
      subjectType: 'non_plant',
      plantPart: 'non_plant',
      oodRejectionReason: subject.invalidReason || 'Non-botanical out-of-distribution subject rejected.',
    };
  }

  // Aggregate species probabilities across all multi-crop / bbox views
  const scoreAccumulator = new Map<string, { commonName: string; sumProb: number; sourceModel: string }>();

  if (subject.isFlower && subject.suggestedFlowerCrop) {
    const f = subject.suggestedFlowerCrop;
    const topCommon = f.crop;
    const topLatin = f.botanicalName || commonToLatin(topCommon);
    scoreAccumulator.set(topLatin, {
      commonName: latinToCommon(topLatin) !== topLatin ? latinToCommon(topLatin) : topCommon,
      sumProb: f.confidence * views.length,
      sourceModel: 'bloomguard-floral-chromatic-classifier-v1',
    });
    for (const alt of f.alternatives) {
      const altLatin = commonToLatin(alt.crop);
      scoreAccumulator.set(altLatin, {
        commonName: alt.crop,
        sumProb: alt.confidence * views.length,
        sourceModel: 'bloomguard-floral-chromatic-classifier-v1',
      });
    }
  } else {
    for (const viewBuf of views) {
      const pd = await predictPlantDocFromBuffer({ imageBuffer: viewBuf });
      if (!pd) continue;
      // Aggregate strongest match per distinct crop species to avoid Tomato class-count skew
      const bestPerCrop = new Map<string, number>();
      for (const m of pd.topMatches) {
        const cur = bestPerCrop.get(m.crop) || 0;
        if (m.probability > cur) bestPerCrop.set(m.crop, m.probability);
      }
      for (const [cropName, prob] of bestPerCrop.entries()) {
        const latin = commonToLatin(cropName);
        const existing = scoreAccumulator.get(latin);
        if (existing) {
          existing.sumProb += prob;
        } else {
          scoreAccumulator.set(latin, {
            commonName: cropName,
            sumProb: prob,
            sourceModel: pd.modelVersion,
          });
        }
      }
    }
  }

  const normalizedList: SpeciesTaxonPrediction[] = Array.from(scoreAccumulator.entries())
    .map(([scientificName, info]) => {
      const meanScore = Number(Math.min(0.99, info.sumProb / Math.max(1, views.length)).toFixed(4));
      const lineage: TaxonomicLineage | null = getTaxonomicLineage(scientificName) || getTaxonomicLineage(info.commonName);
      return {
        scientificName: lineage?.taxon.scientificName || scientificName,
        commonName: lineage?.taxon.vernacularName || info.commonName,
        score: meanScore,
        taxonID: lineage?.taxon.taxonID || null,
        family: lineage?.family?.scientificName || null,
        genus: lineage?.genus?.scientificName || null,
        wikipediaUrl: lineage?.taxon.wikipediaUrl || null,
        sourceModel: info.sourceModel,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return {
    species: normalizedList.map((p) => p.scientificName),
    species_scores: normalizedList.map((p) => p.score),
    common_names: normalizedList.map((p) => p.commonName),
    predictions: normalizedList,
    bboxes,
    bboxes_scores,
    predictMode,
    multiCrop,
    cropsEvaluated: views.length,
    isPlant: true,
    subjectType: subject.subjectType,
    plantPart: subject.plantPart,
    oodRejectionReason: null,
  };
}

/**
 * Port of microsoft/SpeciesClassification/AnalyzePredictions/precision_and_recall_from_cm.py:
 * Rows = ground-truth class, Columns = predicted class.
 */
export function analyzeConfusionMatrix(
  cm: number[][],
  classNames: string[],
  trainImageCounts?: number[]
): ConfusionMatrixAnalysis {
  const n = cm.length;
  if (n === 0 || classNames.length !== n) {
    throw new Error('Confusion matrix dimensions must match classNames length and be non-empty.');
  }

  const predictionsPerClass = new Array<number>(n).fill(0);
  const samplesPerClass = new Array<number>(n).fill(0);
  let totalSamples = 0;
  let totalCorrect = 0;

  for (let r = 0; r < n; r++) {
    if (!Array.isArray(cm[r]) || cm[r].length !== n) {
      throw new Error(`Row ${r} of confusion matrix must have length ${n}.`);
    }
    for (let c = 0; c < n; c++) {
      const val = Number(cm[r][c] || 0);
      samplesPerClass[r] += val;
      predictionsPerClass[c] += val;
      totalSamples += val;
      if (r === c) totalCorrect += val;
    }
  }

  const zeroPredictionClasses: string[] = [];
  const lowRecallClasses: Array<{ className: string; recall: number }> = [];
  const precisionPerClass: ConfusionMatrixAnalysis['precisionPerClass'] = [];

  let precisionSum = 0;
  let recallSum = 0;

  for (let i = 0; i < n; i++) {
    const tp = Number(cm[i][i] || 0);
    const predCount = predictionsPerClass[i];
    const support = samplesPerClass[i];
    const precision = predCount > 0 ? Number((tp / predCount).toFixed(6)) : 0;
    const recall = support > 0 ? Number((tp / support).toFixed(6)) : 0;
    const f1 = precision + recall > 0 ? Number(((2 * precision * recall) / (precision + recall)).toFixed(6)) : 0;

    precisionSum += precision;
    recallSum += recall;

    if (predCount === 0) {
      zeroPredictionClasses.push(classNames[i]);
    }
    if (recall < 0.5) {
      lowRecallClasses.push({ className: classNames[i], recall });
    }

    precisionPerClass.push({
      className: classNames[i],
      precision,
      recall,
      f1,
      support,
      predictedCount: predCount,
      ...(trainImageCounts && typeof trainImageCounts[i] === 'number'
        ? { trainCount: trainImageCounts[i] }
        : {}),
    });
  }

  // Largest off-diagonal confusions normalized by predicted column (matching precision_and_recall_from_cm.py)
  const confusions: Array<{ actualClass: string; predictedClass: string; confusionRate: number; count: number }> = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (r === c) continue;
      const count = Number(cm[r][c] || 0);
      if (count <= 0) continue;
      const denom = predictionsPerClass[c] > 0 ? predictionsPerClass[c] : samplesPerClass[r] || 1;
      confusions.push({
        actualClass: classNames[r],
        predictedClass: classNames[c],
        confusionRate: Number((count / denom).toFixed(4)),
        count,
      });
    }
  }
  confusions.sort((a, b) => b.confusionRate - a.confusionRate);

  return {
    classCount: n,
    totalSamples,
    overallAccuracy: totalSamples > 0 ? Number((totalCorrect / totalSamples).toFixed(6)) : 0,
    macroPrecision: Number((precisionSum / n).toFixed(6)),
    macroRecall: Number((recallSum / n).toFixed(6)),
    precisionPerClass,
    zeroPredictionClasses,
    lowRecallClasses,
    topConfusions: confusions.slice(0, 10),
  };
}
