import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export interface PlantDocClassMeta {
  folderName: string;
  crop: string;
  diseaseName: string;
  visualCondition:
    | 'healthy'
    | 'suspected_fungal'
    | 'suspected_bacterial'
    | 'suspected_viral'
    | 'insect_damage';
  problemCategory: string;
  isHealthy: boolean;
}

export const PLANTDOC_CLASS_METADATA: Record<string, PlantDocClassMeta> = {
  'Apple leaf': {
    folderName: 'Apple leaf',
    crop: 'Apple',
    diseaseName: 'Healthy Apple Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Apple rust leaf': {
    folderName: 'Apple rust leaf',
    crop: 'Apple',
    diseaseName: 'Cedar Apple Rust (Gymnosporangium)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Apple Scab Leaf': {
    folderName: 'Apple Scab Leaf',
    crop: 'Apple',
    diseaseName: 'Apple Scab (Venturia inaequalis)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Bell_pepper leaf': {
    folderName: 'Bell_pepper leaf',
    crop: 'Bell Pepper',
    diseaseName: 'Healthy Bell Pepper Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Bell_pepper leaf spot': {
    folderName: 'Bell_pepper leaf spot',
    crop: 'Bell Pepper',
    diseaseName: 'Bell Pepper Bacterial Leaf Spot',
    visualCondition: 'suspected_bacterial',
    problemCategory: 'bacterial_disease',
    isHealthy: false,
  },
  'Blueberry leaf': {
    folderName: 'Blueberry leaf',
    crop: 'Blueberry',
    diseaseName: 'Healthy Blueberry Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Cherry leaf': {
    folderName: 'Cherry leaf',
    crop: 'Cherry',
    diseaseName: 'Healthy Cherry Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Corn Gray leaf spot': {
    folderName: 'Corn Gray leaf spot',
    crop: 'Maize (Corn)',
    diseaseName: 'Corn Gray Leaf Spot (Cercospora)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Corn leaf blight': {
    folderName: 'Corn leaf blight',
    crop: 'Maize (Corn)',
    diseaseName: 'Northern Corn Leaf Blight',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Corn rust leaf': {
    folderName: 'Corn rust leaf',
    crop: 'Maize (Corn)',
    diseaseName: 'Common Corn Rust (Puccinia sorghi)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'grape leaf': {
    folderName: 'grape leaf',
    crop: 'Grape',
    diseaseName: 'Healthy Grape Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'grape leaf black rot': {
    folderName: 'grape leaf black rot',
    crop: 'Grape',
    diseaseName: 'Grape Black Rot (Guignardia bidwellii)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Peach leaf': {
    folderName: 'Peach leaf',
    crop: 'Peach',
    diseaseName: 'Healthy Peach Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Potato leaf early blight': {
    folderName: 'Potato leaf early blight',
    crop: 'Potato',
    diseaseName: 'Potato Early Blight (Alternaria solani)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Potato leaf late blight': {
    folderName: 'Potato leaf late blight',
    crop: 'Potato',
    diseaseName: 'Potato Late Blight (Phytophthora infestans)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Raspberry leaf': {
    folderName: 'Raspberry leaf',
    crop: 'Raspberry',
    diseaseName: 'Healthy Raspberry Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Soyabean leaf': {
    folderName: 'Soyabean leaf',
    crop: 'Soybean',
    diseaseName: 'Healthy Soybean Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Squash Powdery mildew leaf': {
    folderName: 'Squash Powdery mildew leaf',
    crop: 'Cucumber / Gourds',
    diseaseName: 'Squash Powdery Mildew (Podosphaera xanthii)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Strawberry leaf': {
    folderName: 'Strawberry leaf',
    crop: 'Strawberry',
    diseaseName: 'Healthy Strawberry Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Tomato Early blight leaf': {
    folderName: 'Tomato Early blight leaf',
    crop: 'Tomato',
    diseaseName: 'Early Blight (Alternaria solani)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Tomato leaf': {
    folderName: 'Tomato leaf',
    crop: 'Tomato',
    diseaseName: 'Healthy Tomato Leaf',
    visualCondition: 'healthy',
    problemCategory: 'healthy',
    isHealthy: true,
  },
  'Tomato leaf bacterial spot': {
    folderName: 'Tomato leaf bacterial spot',
    crop: 'Tomato',
    diseaseName: 'Bacterial Leaf Spot (Xanthomonas)',
    visualCondition: 'suspected_bacterial',
    problemCategory: 'bacterial_disease',
    isHealthy: false,
  },
  'Tomato leaf late blight': {
    folderName: 'Tomato leaf late blight',
    crop: 'Tomato',
    diseaseName: 'Late Blight (Phytophthora infestans)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Tomato leaf mosaic virus': {
    folderName: 'Tomato leaf mosaic virus',
    crop: 'Tomato',
    diseaseName: 'Tomato Mosaic Virus (ToMV)',
    visualCondition: 'suspected_viral',
    problemCategory: 'viral_disease',
    isHealthy: false,
  },
  'Tomato leaf yellow virus': {
    folderName: 'Tomato leaf yellow virus',
    crop: 'Tomato',
    diseaseName: 'Tomato Yellow Leaf Curl Virus (TYLCV)',
    visualCondition: 'suspected_viral',
    problemCategory: 'viral_disease',
    isHealthy: false,
  },
  'Tomato mold leaf': {
    folderName: 'Tomato mold leaf',
    crop: 'Tomato',
    diseaseName: 'Tomato Leaf Mold (Passalora fulva)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Tomato Septoria leaf spot': {
    folderName: 'Tomato Septoria leaf spot',
    crop: 'Tomato',
    diseaseName: 'Septoria Leaf Spot (Septoria lycopersici)',
    visualCondition: 'suspected_fungal',
    problemCategory: 'fungal_disease',
    isHealthy: false,
  },
  'Tomato two spotted spider mites leaf': {
    folderName: 'Tomato two spotted spider mites leaf',
    crop: 'Tomato',
    diseaseName: 'Two-Spotted Spider Mite Damage',
    visualCondition: 'insect_damage',
    problemCategory: 'mite_damage',
    isHealthy: false,
  },
};

const CROP_TO_FAMILY: Record<string, string> = {
  Apple: 'Rosaceae',
  Cherry: 'Rosaceae',
  Peach: 'Rosaceae',
  Raspberry: 'Rosaceae',
  Strawberry: 'Rosaceae',
  Tomato: 'Solanaceae',
  Potato: 'Solanaceae',
  'Bell Pepper': 'Solanaceae',
  'Maize (Corn)': 'Poaceae',
  Grape: 'Vitaceae',
  Blueberry: 'Ericaceae',
  Soybean: 'Fabaceae',
  'Cucumber / Gourds': 'Cucurbitaceae',
};

export interface PlantDocArtifact {
  modelVersion: string;
  architectureVersion?: string;
  trainingMethod?: string;
  datasetName: string;
  datasetSource: string;
  featureDim: number;
  hiddenDim?: number;
  classes: string[];
  classMeta: PlantDocClassMeta[];
  scalerMean: number[];
  scalerStd: number[];
  weights: number[][]; // [numClasses][featureDim]
  bias: number[];
  centroids: number[][]; // [numClasses][featureDim] L2-normalized
  mlpW1?: number[][]; // [hiddenDim][featureDim]
  mlpB1?: number[]; // [hiddenDim]
  mlpW2?: number[][]; // [numClasses][hiddenDim]
  mlpB2?: number[]; // [numClasses]
  hiddenCentroids?: number[][]; // [numClasses][hiddenDim] L2-normalized
  trainSampleCount: number;
  testSampleCount: number;
  evaluation: {
    top1Accuracy: number;
    top3Accuracy: number;
    top5Accuracy: number;
    cropAccuracy: number;
    conditionAccuracy: number;
    macroPrecision?: number;
    macroRecall?: number;
    macroF1?: number;
    zeroPredictionClasses?: string[];
    perClassMetrics: Array<{
      className: string;
      trainCount: number;
      testCount: number;
      testTop1Hits: number;
      testTop3Hits: number;
    }>;
  };
  trainedAt: string;
}

export interface PlantDocPredictionItem {
  className: string;
  crop: string;
  diseaseName: string;
  visualCondition: PlantDocClassMeta['visualCondition'];
  problemCategory: string;
  probability: number;
  probabilityPct: number;
}

export interface PlantDocInferenceResult {
  modelVersion: string;
  topPrediction: PlantDocPredictionItem;
  topMatches: PlantDocPredictionItem[];
  cropFilteredMatches: PlantDocPredictionItem[];
  evaluatedTestTop1Pct: number;
  evaluatedTestTop3Pct: number;
  trainSamples: number;
}

const FEATURE_DIM = 240;
const RAW_GRID = 96;
const MODEL_FILE_PATH = path.resolve(process.cwd(), 'data', 'plantdoc-model.json');
let cachedArtifact: PlantDocArtifact | null = null;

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
  const v = max;
  return [h, s, v];
}

function extractFeaturesFromRgbPatch(
  data: Buffer,
  imgW: number,
  x0: number,
  y0: number,
  patchW: number,
  patchH: number,
  flipHorizontal = false
): Float64Array {
  const feat = new Float64Array(FEATURE_DIM);
  const targetSize = 64;
  const totalPixels = targetSize * targetSize;

  // Layout (240 dims total):
  // 0..95    : Global HSV Histogram (8 H x 4 S x 3 V = 96 dims)
  // 96..143  : Foreground-Botanical-Masked HSV Histogram (8 H x 3 S x 2 V = 48 dims)
  // 144..207 : 4x4 spatial grid (16 cells x 4 stats = 64 dims: mean/std ExG, mean R-G, mean Luma)
  // 208..221 : Spectral & Pathology Indices + Foreground/Center Contrast (14 dims)
  // 222..239 : Venation / Serration Gradient Orientation (8 bins) + Quadrant Edge/Spot Texture (10 dims)

  const gridExG = new Float64Array(16);
  const gridExG2 = new Float64Array(16);
  const gridRG = new Float64Array(16);
  const gridLuma = new Float64Array(16);
  const gridCount = new Float64Array(16);

  const lumaGrid = new Float64Array(totalPixels);
  let fgCount = 0;
  let healthyGreenCount = 0;
  let yellowChlorosisCount = 0;
  let darkNecroticCount = 0;
  let rustOrangeCount = 0;
  let powderyWhiteCount = 0;
  let oliveMoldCount = 0;
  let fgGreen = 0;
  let fgYellow = 0;
  let fgNecrotic = 0;

  let centerExGSum = 0;
  let centerYellowSum = 0;
  let centerNecroticSum = 0;
  let centerPixels = 0;
  let borderExGSum = 0;
  let borderYellowSum = 0;
  let borderNecroticSum = 0;
  let borderPixels = 0;

  for (let ty = 0; ty < targetSize; ty++) {
    const sy = Math.min(y0 + patchH - 1, y0 + Math.floor((ty * patchH) / targetSize));
    const gy = Math.min(3, Math.floor((ty * 4) / targetSize));
    const isCenterY = ty >= 14 && ty < 50;

    for (let tx = 0; tx < targetSize; tx++) {
      const normX = flipHorizontal ? targetSize - 1 - tx : tx;
      const sx = Math.min(x0 + patchW - 1, x0 + Math.floor((normX * patchW) / targetSize));
      const off = (sy * imgW + sx) * 3;

      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];

      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumaGrid[ty * targetSize + tx] = luma;

      const [h, s, v] = rgbToHsv(r, g, b);
      const hb8 = Math.min(7, Math.floor(h * 8));
      const sb4 = Math.min(3, Math.floor(s * 4));
      const vb3 = Math.min(2, Math.floor(v * 3));
      feat[hb8 * 12 + sb4 * 3 + vb3] += 1 / totalPixels;

      const exg = (2 * g - r - b) / 255;
      const rg = (r - g) / 255;

      const isBotanicalFg =
        (exg > 0.03 && g >= b * 0.92) ||
        (s > 0.16 && h <= 0.45 && v > 0.1 && v < 0.92) ||
        (luma < 0.35 && s > 0.12 && r >= b);

      if (isBotanicalFg) {
        fgCount += 1;
        const sb3 = Math.min(2, Math.floor(s * 3));
        const vb2 = Math.min(1, Math.floor(v * 2));
        feat[96 + hb8 * 6 + sb3 * 2 + vb2] += 1;
      }

      const gxCell = Math.min(3, Math.floor((tx * 4) / targetSize));
      const cell = gy * 4 + gxCell;
      gridExG[cell] += exg;
      gridExG2[cell] += exg * exg;
      gridRG[cell] += rg;
      gridLuma[cell] += luma;
      gridCount[cell] += 1;

      const isHealthyPx = exg > 0.09 && g > r && g > b;
      const isYellowPx = r > 128 && g > 118 && b < 95 && Math.abs(r - g) < 50;
      const isNecroticPx = luma < 0.34 && r >= g * 0.88 && s > 0.13;
      const isRustPx = r > 130 && g >= 50 && g <= 155 && b < 78 && r - g > 26;
      const isWhitePx = luma > 0.72 && s < 0.22;
      const isOlivePx = h >= 0.14 && h <= 0.28 && s >= 0.2 && luma >= 0.22 && luma <= 0.52;

      if (isHealthyPx) healthyGreenCount += 1;
      if (isYellowPx) yellowChlorosisCount += 1;
      if (isNecroticPx) darkNecroticCount += 1;
      if (isRustPx) rustOrangeCount += 1;
      if (isWhitePx) powderyWhiteCount += 1;
      if (isOlivePx) oliveMoldCount += 1;

      if (isBotanicalFg) {
        if (isHealthyPx) fgGreen += 1;
        if (isYellowPx) fgYellow += 1;
        if (isNecroticPx) fgNecrotic += 1;
      }

      if (isCenterY && tx >= 14 && tx < 50) {
        centerExGSum += exg;
        centerYellowSum += isYellowPx ? 1 : 0;
        centerNecroticSum += isNecroticPx ? 1 : 0;
        centerPixels += 1;
      } else {
        borderExGSum += exg;
        borderYellowSum += isYellowPx ? 1 : 0;
        borderNecroticSum += isNecroticPx ? 1 : 0;
        borderPixels += 1;
      }
    }
  }

  // Normalize foreground HSV histogram by foreground pixel count
  if (fgCount > 0) {
    const invFg = 1 / fgCount;
    for (let k = 96; k < 144; k++) feat[k] *= invFg;
  }

  // 4x4 Spatial Grid stats (144..207)
  for (let c = 0; c < 16; c++) {
    const n = Math.max(1, gridCount[c]);
    const mExG = gridExG[c] / n;
    const sExG = Math.sqrt(Math.max(0, gridExG2[c] / n - mExG * mExG));
    const base = 144 + c * 4;
    feat[base] = mExG;
    feat[base + 1] = sExG;
    feat[base + 2] = gridRG[c] / n;
    feat[base + 3] = gridLuma[c] / n;
  }

  // Pathology spectral indices (208..221)
  const fgDenom = Math.max(1, fgCount);
  feat[208] = healthyGreenCount / totalPixels;
  feat[209] = yellowChlorosisCount / totalPixels;
  feat[210] = darkNecroticCount / totalPixels;
  feat[211] = rustOrangeCount / totalPixels;
  feat[212] = powderyWhiteCount / totalPixels;
  feat[213] = oliveMoldCount / totalPixels;
  feat[214] = fgCount / totalPixels;
  feat[215] = fgGreen / fgDenom;
  feat[216] = fgYellow / fgDenom;
  feat[217] = fgNecrotic / fgDenom;
  feat[218] = centerExGSum / Math.max(1, centerPixels) - borderExGSum / Math.max(1, borderPixels);
  feat[219] = centerYellowSum / Math.max(1, centerPixels) - borderYellowSum / Math.max(1, borderPixels);
  feat[220] = centerNecroticSum / Math.max(1, centerPixels) - borderNecroticSum / Math.max(1, borderPixels);
  feat[221] = feat[208] > 0.01 ? (feat[209] + feat[210]) / feat[208] : feat[209] + feat[210];

  // Sobel 8-bin venation/edge orientation + micro-spot + ring contrast (222..239)
  const orientBins = new Float64Array(8);
  const quadEdges = new Float64Array(4);
  const quadSpots = new Float64Array(4);
  const quadCounts = new Float64Array(4);
  let totalEdge = 0;
  let spotFine = 0;
  let spotMedium = 0;

  for (let y = 1; y < targetSize - 1; y++) {
    const qy = y < targetSize / 2 ? 0 : 1;
    for (let x = 1; x < targetSize - 1; x++) {
      const qx = x < targetSize / 2 ? 0 : 1;
      const q = qy * 2 + qx;
      const idx = y * targetSize + x;
      const tl = lumaGrid[idx - targetSize - 1];
      const tc = lumaGrid[idx - targetSize];
      const tr = lumaGrid[idx - targetSize + 1];
      const ml = lumaGrid[idx - 1];
      const mc = lumaGrid[idx];
      const mr = lumaGrid[idx + 1];
      const bl = lumaGrid[idx + targetSize - 1];
      const bc = lumaGrid[idx + targetSize];
      const br = lumaGrid[idx + targetSize + 1];

      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.sqrt(gx * gx + gy * gy);
      totalEdge += mag;

      const angle = (Math.atan2(gy, gx) + Math.PI) / (2 * Math.PI);
      const ob = Math.min(7, Math.floor(angle * 8));
      orientBins[ob] += mag;

      const neighborMean = (tl + tc + tr + ml + mr + bl + bc + br) / 8;
      const localDiff = Math.abs(mc - neighborMean);
      if (localDiff > 0.05) spotFine += 1;
      if (localDiff > 0.12) spotMedium += 1;

      quadEdges[q] += mag;
      quadSpots[q] += localDiff;
      quadCounts[q] += 1;
    }
  }

  const innerPx = Math.max(1, (targetSize - 2) * (targetSize - 2));
  const edgeNorm = Math.max(1e-5, totalEdge);
  for (let b = 0; b < 8; b++) {
    feat[222 + b] = orientBins[b] / edgeNorm;
  }
  feat[230] = totalEdge / innerPx;
  feat[231] = spotFine / innerPx;
  feat[232] = spotMedium / innerPx;
  for (let q = 0; q < 4; q++) {
    const nq = Math.max(1, quadCounts[q]);
    feat[233 + q] = quadEdges[q] / nq;
  }
  feat[237] = quadSpots[0] / Math.max(1, quadCounts[0]);
  feat[238] = quadSpots[1] / Math.max(1, quadCounts[1]);
  feat[239] = (quadSpots[2] + quadSpots[3]) / Math.max(1, quadCounts[2] + quadCounts[3]);

  return feat;
}

function detectForegroundBoxInRawGrid(data: Buffer, size: number): { x0: number; y0: number; w: number; h: number } | null {
  let minX = size;
  let minY = size;
  let maxX = -1;
  let maxY = -1;
  let hits = 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const off = (y * size + x) * 3;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const [h, s, v] = rgbToHsv(r, g, b);
      const exg = (2 * g - r - b) / 255;
      const isSalient =
        (exg > 0.06 && g >= b * 0.94) ||
        (s > 0.2 && h <= 0.45 && v > 0.14 && v < 0.88);
      if (isSalient) {
        hits += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (hits < size * size * 0.05 || maxX - minX < 16 || maxY - minY < 16) {
    return null;
  }
  const pad = Math.round(size * 0.06);
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(size, maxX + 1 + pad);
  const y1 = Math.min(size, maxY + 1 + pad);
  if (x1 - x0 >= size * 0.92 && y1 - y0 >= size * 0.92) {
    return null;
  }
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Extracts multi-view PlantDoc features matching microsoft/SpeciesClassification:
 * View 0: Aspect-preserving center crop (after 1.14x resize -> 96x96)
 * View 1: Horizontal flip of View 0
 * View 2: Foreground botanical bounding-box crop (if distinct from full frame, else zoomed 78% center crop)
 */
export async function extractPlantDocMultiViewFeatures(input: Buffer | string): Promise<Float64Array[]> {
  // Resize with aspect-preserving cover crop so wild leaf aspect ratios are not distorted
  const { data } = await sharp(input)
    .rotate()
    .resize(RAW_GRID, RAW_GRID, { fit: 'cover', position: 'centre' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const centerFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, 0, 0, RAW_GRID, RAW_GRID, false);
  const flipFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, 0, 0, RAW_GRID, RAW_GRID, true);

  const fgBox = detectForegroundBoxInRawGrid(data, RAW_GRID);
  const focusFeat = fgBox
    ? extractFeaturesFromRgbPatch(data, RAW_GRID, fgBox.x0, fgBox.y0, fgBox.w, fgBox.h, false)
    : extractFeaturesFromRgbPatch(
        data,
        RAW_GRID,
        Math.round(RAW_GRID * 0.11),
        Math.round(RAW_GRID * 0.11),
        Math.round(RAW_GRID * 0.78),
        Math.round(RAW_GRID * 0.78),
        false
      );

  return [centerFeat, flipFeat, focusFeat];
}

export async function extractPlantDocFeatures(input: Buffer | string): Promise<Float64Array> {
  const { data } = await sharp(input)
    .rotate()
    .resize(RAW_GRID, RAW_GRID, { fit: 'cover', position: 'centre' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return extractFeaturesFromRgbPatch(data, RAW_GRID, 0, 0, RAW_GRID, RAW_GRID, false);
}

function standardizeAndNormalize(
  raw: Float64Array,
  mean: number[],
  std: number[]
): Float64Array {
  const out = new Float64Array(raw.length);
  let normSq = 0;
  for (let j = 0; j < raw.length; j++) {
    const z = Math.max(-4.5, Math.min(4.5, (raw[j] - mean[j]) / (std[j] || 1)));
    out[j] = z;
    normSq += z * z;
  }
  const invNorm = normSq > 1e-12 ? 1 / Math.sqrt(normSq) : 1;
  for (let j = 0; j < raw.length; j++) {
    out[j] *= invNorm;
  }
  return out;
}

function softmax(logits: Float64Array): Float64Array {
  let maxVal = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > maxVal) maxVal = logits[i];
  }
  const exps = new Float64Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp(Math.max(-40, Math.min(40, logits[i] - maxVal)));
    exps[i] = e;
    sum += e;
  }
  const inv = sum > 0 ? 1 / sum : 1 / logits.length;
  for (let i = 0; i < logits.length; i++) exps[i] *= inv;
  return exps;
}

/**
 * Builds microsoft/SpeciesClassification taxonomic label smoothing target matrix:
 * 1 - eps on true class; distributes eps preferentially to classes sharing crop, botanical family, or condition.
 */
function buildTaxonomicTargetMatrix(classMeta: PlantDocClassMeta[], labelSmoothing = 0.12): number[][] {
  const C = classMeta.length;
  const targets: number[][] = Array.from({ length: C }, () => new Array(C).fill(0));
  for (let y = 0; y < C; y++) {
    const weights = new Array<number>(C).fill(0);
    const metaY = classMeta[y];
    const famY = CROP_TO_FAMILY[metaY.crop] || '';
    for (let c = 0; c < C; c++) {
      if (c === y) continue;
      const metaC = classMeta[c];
      const famC = CROP_TO_FAMILY[metaC.crop] || '';
      if (metaC.crop === metaY.crop) {
        weights[c] = 4.0;
      } else if (famY && famY === famC) {
        weights[c] = 2.5;
      } else if (metaC.visualCondition === metaY.visualCondition) {
        weights[c] = 1.5;
      } else {
        weights[c] = 0.5;
      }
    }
    const wSum = weights.reduce((a, b) => a + b, 0) || 1;
    for (let c = 0; c < C; c++) {
      targets[y][c] = c === y ? 1 - labelSmoothing : (labelSmoothing * weights[c]) / wSum;
    }
  }
  return targets;
}

function deterministicMulberry32(seed: number) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function collectSplitSamples(splitDir: string, validClasses: string[]): Array<{ filePath: string; classIdx: number }> {
  const samples: Array<{ filePath: string; classIdx: number }> = [];
  for (let ci = 0; ci < validClasses.length; ci++) {
    const cls = validClasses[ci];
    const dir = path.join(splitDir, cls);
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).sort();
    for (const f of files) {
      if (/\.(jpe?g|png|webp)$/i.test(f)) {
        samples.push({ filePath: path.join(dir, f), classIdx: ci });
      }
    }
  }
  return samples;
}

async function mapConcurrent<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i]);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function forwardMlpHidden(
  x: Float64Array,
  w1: number[][],
  b1: number[],
  hiddenDim: number
): Float64Array {
  const h = new Float64Array(hiddenDim);
  let normSq = 0;
  for (let i = 0; i < hiddenDim; i++) {
    let sum = b1[i];
    const row = w1[i];
    for (let j = 0; j < x.length; j++) sum += row[j] * x[j];
    const act = sum > 0 ? sum : 0.05 * sum; // LeakyReLU prevents dead units
    h[i] = act;
    normSq += act * act;
  }
  const inv = normSq > 1e-12 ? 1 / Math.sqrt(normSq) : 1;
  for (let i = 0; i < hiddenDim; i++) h[i] *= inv;
  return h;
}

export async function trainAndEvaluatePlantDocModel(datasetRoot?: string): Promise<PlantDocArtifact> {
  const rootDir = datasetRoot || path.resolve(process.cwd(), 'data', 'plantdoc-dataset');
  const trainDir = path.join(rootDir, 'train');
  const testDir = path.join(rootDir, 'test');

  if (!fs.existsSync(trainDir) || !fs.existsSync(testDir)) {
    throw new Error(`PlantDoc dataset directories not found at ${rootDir}`);
  }

  const classes = fs
    .readdirSync(trainDir)
    .filter((d) => fs.statSync(path.join(trainDir, d)).isDirectory() && Boolean(PLANTDOC_CLASS_METADATA[d]))
    .sort();

  const numClasses = classes.length;
  const classMeta = classes.map((c) => PLANTDOC_CLASS_METADATA[c]);

  const trainEntries = collectSplitSamples(trainDir, classes);
  const testEntries = collectSplitSamples(testDir, classes);

  // Extract 3-view PlantDoc features concurrently (matching SpeciesClassification multi-crop + flip + bbox)
  const trainExtracted = await mapConcurrent(trainEntries, 8, async (item) => {
    try {
      const views = await extractPlantDocMultiViewFeatures(item.filePath);
      return { views, y: item.classIdx };
    } catch {
      return null;
    }
  });

  const trainRaw: Array<{ x: Float64Array; y: number; viewIdx: number }> = [];
  const trainCounts = new Array<number>(numClasses).fill(0);
  for (const row of trainExtracted) {
    if (!row) continue;
    trainCounts[row.y] += 1;
    for (let v = 0; v < row.views.length; v++) {
      trainRaw.push({ x: row.views[v], y: row.y, viewIdx: v });
    }
  }
  const uniqueTrainCount = trainCounts.reduce((a, b) => a + b, 0);

  const testExtracted = await mapConcurrent(testEntries, 8, async (item) => {
    try {
      const views = await extractPlantDocMultiViewFeatures(item.filePath);
      return { views, y: item.classIdx };
    } catch {
      return null;
    }
  });
  const testViewsRaw = testExtracted.filter((r): r is { views: Float64Array[]; y: number } => r !== null);

  const N = trainRaw.length;
  if (N === 0) {
    throw new Error('No readable training images found in PlantDoc train split.');
  }

  // Compute feature mean & std strictly on training set (zero test leakage)
  const mean = new Array<number>(FEATURE_DIM).fill(0);
  const std = new Array<number>(FEATURE_DIM).fill(0);
  for (const s of trainRaw) {
    for (let j = 0; j < FEATURE_DIM; j++) mean[j] += s.x[j];
  }
  for (let j = 0; j < FEATURE_DIM; j++) mean[j] /= N;
  for (const s of trainRaw) {
    for (let j = 0; j < FEATURE_DIM; j++) {
      const diff = s.x[j] - mean[j];
      std[j] += diff * diff;
    }
  }
  for (let j = 0; j < FEATURE_DIM; j++) {
    std[j] = Math.sqrt(std[j] / N);
    if (std[j] < 1e-6) std[j] = 1;
  }

  const trainX = trainRaw.map((s) => standardizeAndNormalize(s.x, mean, std));
  const trainY = trainRaw.map((s) => s.y);

  // Build per-class sample index lists for BalancedClassSampler (SpeciesClassification)
  const classSampleIndices: number[][] = Array.from({ length: numClasses }, () => []);
  for (let i = 0; i < N; i++) {
    classSampleIndices[trainY[i]].push(i);
  }

  // Compute L2-normalized raw-feature class centroids (used by PlantSubjectVision OOD gate & ensemble)
  const centroids: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  for (let i = 0; i < N; i++) {
    const c = trainY[i];
    const x = trainX[i];
    for (let j = 0; j < FEATURE_DIM; j++) centroids[c][j] += x[j];
  }
  for (let c = 0; c < numClasses; c++) {
    let nSq = 0;
    for (let j = 0; j < FEATURE_DIM; j++) nSq += centroids[c][j] * centroids[c][j];
    const inv = nSq > 1e-12 ? 1 / Math.sqrt(nSq) : 1;
    for (let j = 0; j < FEATURE_DIM; j++) centroids[c][j] *= inv;
  }

  // Taxonomic Label Smoothing target distributions (SpeciesClassification KLDivLoss2)
  const smoothTargets = buildTaxonomicTargetMatrix(classMeta, 0.12);

  // Train baseline linear head (preserved in artifact.weights/bias)
  const avgCount = uniqueTrainCount / numClasses;
  const classWeights = trainCounts.map((cnt) =>
    cnt > 0 ? Math.min(2.5, Math.max(0.5, Math.sqrt(avgCount / cnt))) : 1
  );

  const weights: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const bias = new Array<number>(numClasses).fill(0);
  {
    const mW = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
    const vW = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
    const mB = new Array<number>(numClasses).fill(0);
    const vB = new Array<number>(numClasses).fill(0);
    const gradW = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
    const gradB = new Array<number>(numClasses).fill(0);
    const logits = new Float64Array(numClasses);

    const epochs = 90;
    for (let ep = 1; ep <= epochs; ep++) {
      for (let c = 0; c < numClasses; c++) {
        gradB[c] = 0;
        gradW[c].fill(0);
      }
      let totalW = 0;
      for (let i = 0; i < N; i++) {
        const x = trainX[i];
        const y = trainY[i];
        const sw = classWeights[y];
        totalW += sw;
        for (let c = 0; c < numClasses; c++) {
          let z = bias[c];
          const wc = weights[c];
          for (let j = 0; j < FEATURE_DIM; j++) z += wc[j] * x[j];
          logits[c] = z;
        }
        const probs = softmax(logits);
        const tgt = smoothTargets[y];
        for (let c = 0; c < numClasses; c++) {
          const diff = (probs[c] - tgt[c]) * sw;
          gradB[c] += diff;
          const gwc = gradW[c];
          for (let j = 0; j < FEATURE_DIM; j++) gwc[j] += diff * x[j];
        }
      }
      const lr = 0.09 * (0.2 + 0.8 * (0.5 * (1 + Math.cos((Math.PI * ep) / epochs))));
      const invW = 1 / Math.max(1, totalW);
      const b1c = 1 - Math.pow(0.9, ep);
      const b2c = 1 - Math.pow(0.999, ep);
      for (let c = 0; c < numClasses; c++) {
        const gb = gradB[c] * invW;
        mB[c] = 0.9 * mB[c] + 0.1 * gb;
        vB[c] = 0.999 * vB[c] + 0.001 * gb * gb;
        bias[c] -= (lr * (mB[c] / b1c)) / (Math.sqrt(vB[c] / b2c) + 1e-8);
        const wc = weights[c];
        const gwc = gradW[c];
        for (let j = 0; j < FEATURE_DIM; j++) {
          const g = gwc[j] * invW + 0.001 * wc[j];
          mW[c][j] = 0.9 * mW[c][j] + 0.1 * g;
          vW[c][j] = 0.999 * vW[c][j] + 0.001 * g * g;
          wc[j] -= (lr * (mW[c][j] / b1c)) / (Math.sqrt(vW[c][j] / b2c) + 1e-8);
        }
      }
    }
  }

  // Train nonlinear 2-Layer MLP (FEATURE_DIM -> HIDDEN_DIM -> numClasses) with Balanced Class Sampling + KLDivLoss2
  const HIDDEN_DIM = 192;
  const rng = deterministicMulberry32(42);
  const scale1 = Math.sqrt(2 / FEATURE_DIM);
  const w1: number[][] = Array.from({ length: HIDDEN_DIM }, () =>
    Array.from({ length: FEATURE_DIM }, () => (rng() * 2 - 1) * scale1)
  );
  const b1 = new Array<number>(HIDDEN_DIM).fill(0);
  const scale2 = Math.sqrt(2 / HIDDEN_DIM);
  const w2: number[][] = Array.from({ length: numClasses }, () =>
    Array.from({ length: HIDDEN_DIM }, () => (rng() * 2 - 1) * scale2)
  );
  const b2 = new Array<number>(numClasses).fill(0);

  const mw1 = Array.from({ length: HIDDEN_DIM }, () => new Array(FEATURE_DIM).fill(0));
  const vw1 = Array.from({ length: HIDDEN_DIM }, () => new Array(FEATURE_DIM).fill(0));
  const mb1 = new Array<number>(HIDDEN_DIM).fill(0);
  const vb1 = new Array<number>(HIDDEN_DIM).fill(0);
  const mw2 = Array.from({ length: numClasses }, () => new Array(HIDDEN_DIM).fill(0));
  const vw2 = Array.from({ length: numClasses }, () => new Array(HIDDEN_DIM).fill(0));
  const mb2 = new Array<number>(numClasses).fill(0);
  const vb2 = new Array<number>(numClasses).fill(0);

  const gw1 = Array.from({ length: HIDDEN_DIM }, () => new Array(FEATURE_DIM).fill(0));
  const gb1 = new Array<number>(HIDDEN_DIM).fill(0);
  const gw2 = Array.from({ length: numClasses }, () => new Array(HIDDEN_DIM).fill(0));
  const gb2 = new Array<number>(numClasses).fill(0);

  const preH = new Float64Array(HIDDEN_DIM);
  const rawH = new Float64Array(HIDDEN_DIM);
  const normH = new Float64Array(HIDDEN_DIM);
  const mlpLogits = new Float64Array(numClasses);
  const dNormH = new Float64Array(HIDDEN_DIM);
  const dRawH = new Float64Array(HIDDEN_DIM);

  const mlpEpochs = 140;
  const samplesPerClassPerEpoch = Math.max(120, Math.round(N / numClasses));
  const batchSize = 96;
  let adamStep = 0;

  for (let ep = 1; ep <= mlpEpochs; ep++) {
    // BalancedClassSampler: equal representation per class per epoch
    const epochIndices: number[] = [];
    for (let c = 0; c < numClasses; c++) {
      const pool = classSampleIndices[c];
      if (!pool.length) continue;
      for (let k = 0; k < samplesPerClassPerEpoch; k++) {
        epochIndices.push(pool[Math.floor(rng() * pool.length)]);
      }
    }
    for (let i = epochIndices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = epochIndices[i];
      epochIndices[i] = epochIndices[j];
      epochIndices[j] = tmp;
    }

    // Warmup + cosine decay LR matching SpeciesClassification train.py
    const lrFactor =
      ep <= 8
        ? ep / 8
        : 0.15 + 0.85 * (0.5 * (1 + Math.cos((Math.PI * (ep - 8)) / Math.max(1, mlpEpochs - 8))));
    const lr = 0.014 * lrFactor;

    for (let start = 0; start < epochIndices.length; start += batchSize) {
      const end = Math.min(epochIndices.length, start + batchSize);
      const bLen = end - start;
      if (bLen === 0) continue;

      for (let i = 0; i < HIDDEN_DIM; i++) {
        gb1[i] = 0;
        gw1[i].fill(0);
      }
      for (let c = 0; c < numClasses; c++) {
        gb2[c] = 0;
        gw2[c].fill(0);
      }

      for (let bi = start; bi < end; bi++) {
        const sampleIdx = epochIndices[bi];
        const x = trainX[sampleIdx];
        const y = trainY[sampleIdx];
        const tgt = smoothTargets[y];

        // Forward: x -> preH -> LeakyReLU(rawH) -> L2-norm(normH)
        let normSq = 0;
        for (let i = 0; i < HIDDEN_DIM; i++) {
          let s = b1[i];
          const w1i = w1[i];
          for (let j = 0; j < FEATURE_DIM; j++) s += w1i[j] * x[j];
          preH[i] = s;
          const act = s > 0 ? s : 0.05 * s;
          rawH[i] = act;
          normSq += act * act;
        }
        const norm = Math.sqrt(normSq + 1e-12);
        const invNorm = 1 / norm;
        for (let i = 0; i < HIDDEN_DIM; i++) normH[i] = rawH[i] * invNorm;

        // Output logits
        for (let c = 0; c < numClasses; c++) {
          let z = b2[c];
          const w2c = w2[c];
          for (let i = 0; i < HIDDEN_DIM; i++) z += w2c[i] * normH[i];
          mlpLogits[c] = z;
        }

        const probs = softmax(mlpLogits);

        // Backprop output layer & compute dNormH
        dNormH.fill(0);
        for (let c = 0; c < numClasses; c++) {
          const dLogit = probs[c] - tgt[c];
          gb2[c] += dLogit;
          const gw2c = gw2[c];
          const w2c = w2[c];
          for (let i = 0; i < HIDDEN_DIM; i++) {
            gw2c[i] += dLogit * normH[i];
            dNormH[i] += dLogit * w2c[i];
          }
        }

        // Backprop through L2 normalization: d(x/||x||)/dx = (dNormH - (dNormH·normH)*normH) / ||x||
        let dot = 0;
        for (let i = 0; i < HIDDEN_DIM; i++) dot += dNormH[i] * normH[i];
        for (let i = 0; i < HIDDEN_DIM; i++) {
          const dNormScaled = (dNormH[i] - dot * normH[i]) * invNorm;
          const dAct = preH[i] > 0 ? 1 : 0.05;
          dRawH[i] = dNormScaled * dAct;
        }

        // Accumulate Layer 1 gradients
        for (let i = 0; i < HIDDEN_DIM; i++) {
          const g1 = dRawH[i];
          gb1[i] += g1;
          const gw1i = gw1[i];
          for (let j = 0; j < FEATURE_DIM; j++) {
            gw1i[j] += g1 * x[j];
          }
        }
      }

      // AdamW step
      adamStep += 1;
      const invB = 1 / bLen;
      const b1c = 1 - Math.pow(0.9, adamStep);
      const b2c = 1 - Math.pow(0.999, adamStep);
      const wd1 = 0.0008;
      const wd2 = 0.0015;

      for (let i = 0; i < HIDDEN_DIM; i++) {
        const gbi = gb1[i] * invB;
        mb1[i] = 0.9 * mb1[i] + 0.1 * gbi;
        vb1[i] = 0.999 * vb1[i] + 0.001 * gbi * gbi;
        b1[i] -= (lr * (mb1[i] / b1c)) / (Math.sqrt(vb1[i] / b2c) + 1e-8);

        const w1i = w1[i];
        const gw1i = gw1[i];
        const mw1i = mw1[i];
        const vw1i = vw1[i];
        for (let j = 0; j < FEATURE_DIM; j++) {
          const g = gw1i[j] * invB + wd1 * w1i[j];
          mw1i[j] = 0.9 * mw1i[j] + 0.1 * g;
          vw1i[j] = 0.999 * vw1i[j] + 0.001 * g * g;
          w1i[j] -= (lr * (mw1i[j] / b1c)) / (Math.sqrt(vw1i[j] / b2c) + 1e-8);
        }
      }

      for (let c = 0; c < numClasses; c++) {
        const gbc = gb2[c] * invB;
        mb2[c] = 0.9 * mb2[c] + 0.1 * gbc;
        vb2[c] = 0.999 * vb2[c] + 0.001 * gbc * gbc;
        b2[c] -= (lr * (mb2[c] / b1c)) / (Math.sqrt(vb2[c] / b2c) + 1e-8);

        const w2c = w2[c];
        const gw2c = gw2[c];
        const mw2c = mw2[c];
        const vw2c = vw2[c];
        for (let i = 0; i < HIDDEN_DIM; i++) {
          const g = gw2c[i] * invB + wd2 * w2c[i];
          mw2c[i] = 0.9 * mw2c[i] + 0.1 * g;
          vw2c[i] = 0.999 * vw2c[i] + 0.001 * g * g;
          w2c[i] -= (lr * (mw2c[i] / b1c)) / (Math.sqrt(vw2c[i] / b2c) + 1e-8);
        }
      }
    }
  }

  // Compute hidden-space class prototypes
  const hiddenCentroids: number[][] = Array.from({ length: numClasses }, () => new Array(HIDDEN_DIM).fill(0));
  for (let i = 0; i < N; i++) {
    const h = forwardMlpHidden(trainX[i], w1, b1, HIDDEN_DIM);
    const c = trainY[i];
    for (let j = 0; j < HIDDEN_DIM; j++) hiddenCentroids[c][j] += h[j];
  }
  for (let c = 0; c < numClasses; c++) {
    let nSq = 0;
    for (let j = 0; j < HIDDEN_DIM; j++) nSq += hiddenCentroids[c][j] * hiddenCentroids[c][j];
    const inv = nSq > 1e-12 ? 1 / Math.sqrt(nSq) : 1;
    for (let j = 0; j < HIDDEN_DIM; j++) hiddenCentroids[c][j] *= inv;
  }

  // Evaluate strictly on unseen test split using Multi-Crop TTA averaging (matching SpeciesClassification)
  let top1Hits = 0;
  let top3Hits = 0;
  let top5Hits = 0;
  let cropHits = 0;
  let conditionHits = 0;

  const cm: number[][] = Array.from({ length: numClasses }, () => new Array(numClasses).fill(0));
  const perClassStats = classes.map((cls, ci) => ({
    className: cls,
    trainCount: trainCounts[ci],
    testCount: 0,
    testTop1Hits: 0,
    testTop3Hits: 0,
  }));

  for (const item of testViewsRaw) {
    const y = item.y;
    perClassStats[y].testCount += 1;

    const avgProbs = new Float64Array(numClasses);
    for (const rawView of item.views) {
      const x = standardizeAndNormalize(rawView, mean, std);
      const h = forwardMlpHidden(x, w1, b1, HIDDEN_DIM);

      const mlpOut = new Float64Array(numClasses);
      const hCosLogits = new Float64Array(numClasses);
      const linLogits = new Float64Array(numClasses);
      const cosLogits = new Float64Array(numClasses);

      for (let c = 0; c < numClasses; c++) {
        let zm = b2[c];
        let hCos = 0;
        const w2c = w2[c];
        const hcc = hiddenCentroids[c];
        for (let i = 0; i < HIDDEN_DIM; i++) {
          zm += w2c[i] * h[i];
          hCos += hcc[i] * h[i];
        }
        mlpOut[c] = zm;
        hCosLogits[c] = hCos * 12;

        let zl = bias[c];
        let cos = 0;
        const wc = weights[c];
        const cc = centroids[c];
        for (let j = 0; j < FEATURE_DIM; j++) {
          zl += wc[j] * x[j];
          cos += cc[j] * x[j];
        }
        linLogits[c] = zl;
        cosLogits[c] = cos * 12;
      }

      const pMlp = softmax(mlpOut);
      const pHCos = softmax(hCosLogits);
      const pLin = softmax(linLogits);
      const pCos = softmax(cosLogits);

      for (let c = 0; c < numClasses; c++) {
        avgProbs[c] += (0.62 * pMlp[c] + 0.16 * pHCos[c] + 0.14 * pLin[c] + 0.08 * pCos[c]) / item.views.length;
      }
    }

    const ranked = classes.map((_, c) => ({ c, p: avgProbs[c] })).sort((a, b) => b.p - a.p);
    const predC = ranked[0].c;
    cm[y][predC] += 1;

    if (predC === y) {
      top1Hits += 1;
      perClassStats[y].testTop1Hits += 1;
    }
    if (ranked.slice(0, 3).some((r) => r.c === y)) {
      top3Hits += 1;
      perClassStats[y].testTop3Hits += 1;
    }
    if (ranked.slice(0, 5).some((r) => r.c === y)) {
      top5Hits += 1;
    }
    if (classMeta[predC].crop === classMeta[y].crop) cropHits += 1;
    if (classMeta[predC].visualCondition === classMeta[y].visualCondition) conditionHits += 1;
  }

  // Compute precision/recall/F1 from confusion matrix (AnalyzePredictions/precision_and_recall_from_cm.py)
  let precSum = 0;
  let recSum = 0;
  let f1Sum = 0;
  const zeroPredictionClasses: string[] = [];
  for (let c = 0; c < numClasses; c++) {
    let support = 0;
    let predTotal = 0;
    for (let k = 0; k < numClasses; k++) {
      support += cm[c][k];
      predTotal += cm[k][c];
    }
    if (predTotal === 0) zeroPredictionClasses.push(classes[c]);
    const p = predTotal > 0 ? cm[c][c] / predTotal : 0;
    const r = support > 0 ? cm[c][c] / support : 0;
    const f1 = p + r > 0 ? (2 * p * r) / (p + r) : 0;
    precSum += p;
    recSum += r;
    f1Sum += f1;
  }

  const testN = Math.max(1, testViewsRaw.length);
  const artifact: PlantDocArtifact = {
    modelVersion: 'bloomguard-plantdoc-v1.0',
    architectureVersion: 'species-classification-mlp-v2.0',
    trainingMethod:
      'microsoft/SpeciesClassification: Taxonomic KLDivLabelSmoothing + BalancedClassSampler + 3-View Multi-Crop Augmentation/TTA + Nonlinear LeakyReLU MLP + Cosine Prototypes',
    datasetName: 'PlantDoc-Dataset (pratikkayal/PlantDoc-Dataset)',
    datasetSource: 'https://github.com/pratikkayal/PlantDoc-Dataset.git',
    featureDim: FEATURE_DIM,
    hiddenDim: HIDDEN_DIM,
    classes,
    classMeta,
    scalerMean: mean,
    scalerStd: std,
    weights: weights.map((row) => row.map((v) => Number(v.toFixed(6)))),
    bias: bias.map((v) => Number(v.toFixed(6))),
    centroids: centroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    mlpW1: w1.map((row) => row.map((v) => Number(v.toFixed(6)))),
    mlpB1: b1.map((v) => Number(v.toFixed(6))),
    mlpW2: w2.map((row) => row.map((v) => Number(v.toFixed(6)))),
    mlpB2: b2.map((v) => Number(v.toFixed(6))),
    hiddenCentroids: hiddenCentroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    trainSampleCount: uniqueTrainCount,
    testSampleCount: testViewsRaw.length,
    evaluation: {
      top1Accuracy: Number((top1Hits / testN).toFixed(4)),
      top3Accuracy: Number((top3Hits / testN).toFixed(4)),
      top5Accuracy: Number((top5Hits / testN).toFixed(4)),
      cropAccuracy: Number((cropHits / testN).toFixed(4)),
      conditionAccuracy: Number((conditionHits / testN).toFixed(4)),
      macroPrecision: Number((precSum / numClasses).toFixed(4)),
      macroRecall: Number((recSum / numClasses).toFixed(4)),
      macroF1: Number((f1Sum / numClasses).toFixed(4)),
      zeroPredictionClasses,
      perClassMetrics: perClassStats,
    },
    trainedAt: new Date().toISOString(),
  };

  fs.mkdirSync(path.dirname(MODEL_FILE_PATH), { recursive: true });
  fs.writeFileSync(MODEL_FILE_PATH, JSON.stringify(artifact));
  cachedArtifact = artifact;
  return artifact;
}

export function loadPlantDocModel(): PlantDocArtifact | null {
  if (cachedArtifact) return cachedArtifact;
  try {
    if (!fs.existsSync(MODEL_FILE_PATH)) return null;
    const raw = fs.readFileSync(MODEL_FILE_PATH, 'utf8');
    cachedArtifact = JSON.parse(raw) as PlantDocArtifact;
    return cachedArtifact;
  } catch {
    return null;
  }
}

export async function predictPlantDocFromBuffer(params: {
  imageBuffer: Buffer;
  cropHint?: string;
}): Promise<PlantDocInferenceResult | null> {
  const model = loadPlantDocModel();
  if (!model) return null;

  const views = await extractPlantDocMultiViewFeatures(params.imageBuffer);
  const numClasses = model.classes.length;
  const avgProbs = new Float64Array(numClasses);

  const hasMlp = Boolean(model.mlpW1 && model.mlpB1 && model.mlpW2 && model.mlpB2 && model.hiddenDim);
  const hiddenDim = model.hiddenDim || 0;

  for (const rawFeat of views) {
    const x = standardizeAndNormalize(rawFeat, model.scalerMean, model.scalerStd);
    const linLogits = new Float64Array(numClasses);
    const cosLogits = new Float64Array(numClasses);

    for (let c = 0; c < numClasses; c++) {
      let z = model.bias[c];
      let cos = 0;
      const wc = model.weights[c];
      const cc = model.centroids[c];
      for (let j = 0; j < model.featureDim; j++) {
        z += wc[j] * x[j];
        cos += cc[j] * x[j];
      }
      linLogits[c] = z;
      cosLogits[c] = cos * 12;
    }

    const linProbs = softmax(linLogits);
    const cosProbs = softmax(cosLogits);

    if (hasMlp && model.mlpW1 && model.mlpB1 && model.mlpW2 && model.mlpB2) {
      const h = forwardMlpHidden(x, model.mlpW1, model.mlpB1, hiddenDim);
      const mlpLogits = new Float64Array(numClasses);
      const hCosLogits = new Float64Array(numClasses);
      for (let c = 0; c < numClasses; c++) {
        let zm = model.mlpB2[c];
        let hCos = 0;
        const w2c = model.mlpW2[c];
        const hcc = model.hiddenCentroids?.[c];
        for (let i = 0; i < hiddenDim; i++) {
          zm += w2c[i] * h[i];
          if (hcc) hCos += hcc[i] * h[i];
        }
        mlpLogits[c] = zm;
        hCosLogits[c] = hCos * 12;
      }
      const pMlp = softmax(mlpLogits);
      const pHCos = model.hiddenCentroids ? softmax(hCosLogits) : pMlp;
      for (let c = 0; c < numClasses; c++) {
        avgProbs[c] += (0.62 * pMlp[c] + 0.16 * pHCos[c] + 0.14 * linProbs[c] + 0.08 * cosProbs[c]) / views.length;
      }
    } else {
      for (let c = 0; c < numClasses; c++) {
        avgProbs[c] += (0.82 * linProbs[c] + 0.18 * cosProbs[c]) / views.length;
      }
    }
  }

  const allPredictions: PlantDocPredictionItem[] = model.classes
    .map((cls, c) => {
      const meta = model.classMeta[c];
      const p = avgProbs[c];
      return {
        className: cls,
        crop: meta.crop,
        diseaseName: meta.diseaseName,
        visualCondition: meta.visualCondition,
        problemCategory: meta.problemCategory,
        probability: Number(p.toFixed(4)),
        probabilityPct: Math.max(1, Math.round(p * 100)),
      };
    })
    .sort((a, b) => b.probability - a.probability);

  const hintLower = String(params.cropHint || '').trim().toLowerCase();
  const cropFiltered = hintLower
    ? allPredictions.filter(
        (p) =>
          p.crop.toLowerCase() === hintLower ||
          p.crop.toLowerCase().includes(hintLower) ||
          hintLower.includes(p.crop.toLowerCase())
      )
    : [];

  return {
    modelVersion: model.modelVersion,
    topPrediction: allPredictions[0],
    topMatches: allPredictions.slice(0, 4),
    cropFilteredMatches: cropFiltered.slice(0, 3),
    evaluatedTestTop1Pct: Math.round(model.evaluation.top1Accuracy * 1000) / 10,
    evaluatedTestTop3Pct: Math.round(model.evaluation.top3Accuracy * 1000) / 10,
    trainSamples: model.trainSampleCount,
  };
}
