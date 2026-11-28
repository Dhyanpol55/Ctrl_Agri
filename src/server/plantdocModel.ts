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

export interface PlantDocArtifact {
  modelVersion: string;
  datasetName: string;
  datasetSource: string;
  featureDim: number;
  classes: string[];
  classMeta: PlantDocClassMeta[];
  scalerMean: number[];
  scalerStd: number[];
  weights: number[][]; // [numClasses][featureDim]
  bias: number[];
  centroids: number[][]; // [numClasses][featureDim] L2-normalized
  trainSampleCount: number;
  testSampleCount: number;
  evaluation: {
    top1Accuracy: number;
    top3Accuracy: number;
    top5Accuracy: number;
    cropAccuracy: number;
    conditionAccuracy: number;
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

const FEATURE_DIM = 170;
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

export async function extractPlantDocFeatures(input: Buffer | string): Promise<Float64Array> {
  const size = 64;
  const { data } = await sharp(input)
    .rotate()
    .resize(size, size, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPixels = size * size;
  const feat = new Float64Array(FEATURE_DIM);

  // 1) 0..71: Global HSV Histogram (6 H x 4 S x 3 V = 72 bins)
  const hBins = 6;
  const sBins = 4;
  const vBins = 3;

  // 2) 72..125: 3x3 spatial grid (9 cells x 6 stats = 54 dims: mean/std of ExG, R-G, Luma)
  const gridExG = new Float64Array(9);
  const gridExG2 = new Float64Array(9);
  const gridRG = new Float64Array(9);
  const gridRG2 = new Float64Array(9);
  const gridLuma = new Float64Array(9);
  const gridLuma2 = new Float64Array(9);
  const gridCount = new Float64Array(9);

  // 3) 126..137: Pathology spectral indices (12 dims)
  let healthyGreenCount = 0;
  let yellowChlorosisCount = 0;
  let darkNecroticCount = 0;
  let rustOrangeCount = 0;
  let powderyWhiteCount = 0;
  let centerExGSum = 0;
  let centerYellowSum = 0;
  let centerNecroticSum = 0;
  let centerPixels = 0;
  let borderExGSum = 0;
  let borderYellowSum = 0;
  let borderNecroticSum = 0;
  let borderPixels = 0;

  const lumaGrid = new Float64Array(totalPixels);

  for (let y = 0; y < size; y++) {
    const gy = Math.min(2, Math.floor((y * 3) / size));
    const isCenter = y >= 14 && y < 50;
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const off = idx * 3;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];

      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumaGrid[idx] = luma;

      const [h, s, v] = rgbToHsv(r, g, b);
      const hb = Math.min(hBins - 1, Math.floor(h * hBins));
      const sb = Math.min(sBins - 1, Math.floor(s * sBins));
      const vb = Math.min(vBins - 1, Math.floor(v * vBins));
      feat[hb * (sBins * vBins) + sb * vBins + vb] += 1 / totalPixels;

      const exg = (2 * g - r - b) / 255;
      const rg = (r - g) / 255;
      const gx = Math.min(2, Math.floor((x * 3) / size));
      const cell = gy * 3 + gx;
      gridExG[cell] += exg;
      gridExG2[cell] += exg * exg;
      gridRG[cell] += rg;
      gridRG2[cell] += rg * rg;
      gridLuma[cell] += luma;
      gridLuma2[cell] += luma * luma;
      gridCount[cell] += 1;

      const isHealthyPx = exg > 0.1 && g > r && g > b;
      const isYellowPx = r > 135 && g > 125 && b < 95 && Math.abs(r - g) < 48;
      const isNecroticPx = luma < 0.34 && r >= g * 0.9 && s > 0.14;
      const isRustPx = r > 135 && g >= 55 && g <= 155 && b < 75 && r - g > 28;
      const isWhitePx = luma > 0.72 && s < 0.22;

      if (isHealthyPx) healthyGreenCount += 1;
      if (isYellowPx) yellowChlorosisCount += 1;
      if (isNecroticPx) darkNecroticCount += 1;
      if (isRustPx) rustOrangeCount += 1;
      if (isWhitePx) powderyWhiteCount += 1;

      if (isCenter && x >= 14 && x < 50) {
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

  for (let c = 0; c < 9; c++) {
    const n = Math.max(1, gridCount[c]);
    const mExG = gridExG[c] / n;
    const sExG = Math.sqrt(Math.max(0, gridExG2[c] / n - mExG * mExG));
    const mRG = gridRG[c] / n;
    const sRG = Math.sqrt(Math.max(0, gridRG2[c] / n - mRG * mRG));
    const mL = gridLuma[c] / n;
    const sL = Math.sqrt(Math.max(0, gridLuma2[c] / n - mL * mL));
    const base = 72 + c * 6;
    feat[base] = mExG;
    feat[base + 1] = sExG;
    feat[base + 2] = mRG;
    feat[base + 3] = sRG;
    feat[base + 4] = mL;
    feat[base + 5] = sL;
  }

  // Pathology spectral indices (126..137)
  feat[126] = healthyGreenCount / totalPixels;
  feat[127] = yellowChlorosisCount / totalPixels;
  feat[128] = darkNecroticCount / totalPixels;
  feat[129] = rustOrangeCount / totalPixels;
  feat[130] = powderyWhiteCount / totalPixels;
  feat[131] = centerExGSum / Math.max(1, centerPixels) - borderExGSum / Math.max(1, borderPixels);
  feat[132] = centerYellowSum / Math.max(1, centerPixels) - borderYellowSum / Math.max(1, borderPixels);
  feat[133] = centerNecroticSum / Math.max(1, centerPixels) - borderNecroticSum / Math.max(1, borderPixels);

  // 4) 138..169: 2x2 Quadrant Sobel Gradient Orientation + High-Frequency Spot Energy (32 dims)
  let totalEdgeSum = 0;
  let spotCount = 0;
  let gxAbsSum = 0;
  let gyAbsSum = 0;
  const quadBins = new Float64Array(32); // 4 quadrants x 8 features
  const quadPx = new Float64Array(4);

  for (let y = 1; y < size - 1; y++) {
    const qy = y < size / 2 ? 0 : 1;
    for (let x = 1; x < size - 1; x++) {
      const qx = x < size / 2 ? 0 : 1;
      const q = qy * 2 + qx;
      const idx = y * size + x;
      const tl = lumaGrid[idx - size - 1];
      const tc = lumaGrid[idx - size];
      const tr = lumaGrid[idx - size + 1];
      const ml = lumaGrid[idx - 1];
      const mc = lumaGrid[idx];
      const mr = lumaGrid[idx + 1];
      const bl = lumaGrid[idx + size - 1];
      const bc = lumaGrid[idx + size];
      const br = lumaGrid[idx + size + 1];

      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.sqrt(gx * gx + gy * gy);
      totalEdgeSum += mag;
      gxAbsSum += Math.abs(gx);
      gyAbsSum += Math.abs(gy);

      const neighborMean = (tl + tc + tr + ml + mr + bl + bc + br) / 8;
      const localDiff = Math.abs(mc - neighborMean);
      if (localDiff > 0.08) spotCount += 1;

      const angle = (Math.atan2(gy, gx) + Math.PI) / (2 * Math.PI); // 0..1
      const ob = Math.min(3, Math.floor(angle * 4));
      const qBase = q * 8;
      quadBins[qBase + ob] += mag;
      quadBins[qBase + 4] += mag;
      quadBins[qBase + 5] += mag * mag;
      quadBins[qBase + 6] += localDiff;
      quadBins[qBase + 7] += localDiff > 0.08 ? 1 : 0;
      quadPx[q] += 1;
    }
  }

  const innerPx = Math.max(1, (size - 2) * (size - 2));
  feat[134] = totalEdgeSum / innerPx;
  feat[135] = spotCount / innerPx;
  feat[136] = gxAbsSum / Math.max(1e-5, gxAbsSum + gyAbsSum);
  feat[137] = feat[126] > 0.01 ? (feat[127] + feat[128]) / feat[126] : feat[127] + feat[128];

  for (let q = 0; q < 4; q++) {
    const n = Math.max(1, quadPx[q]);
    const qBase = q * 8;
    const dst = 138 + qBase;
    for (let k = 0; k < 4; k++) feat[dst + k] = quadBins[qBase + k] / n;
    const meanM = quadBins[qBase + 4] / n;
    const stdM = Math.sqrt(Math.max(0, quadBins[qBase + 5] / n - meanM * meanM));
    feat[dst + 4] = meanM;
    feat[dst + 5] = stdM;
    feat[dst + 6] = quadBins[qBase + 6] / n;
    feat[dst + 7] = quadBins[qBase + 7] / n;
  }

  return feat;
}

function standardizeAndNormalize(
  raw: Float64Array,
  mean: number[],
  std: number[]
): Float64Array {
  const out = new Float64Array(raw.length);
  let normSq = 0;
  for (let j = 0; j < raw.length; j++) {
    const z = Math.max(-4, Math.min(4, (raw[j] - mean[j]) / (std[j] || 1)));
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

function collectSplitSamples(splitDir: string, validClasses: string[]): Array<{ filePath: string; classIdx: number }> {
  const samples: Array<{ filePath: string; classIdx: number }> = [];
  for (let ci = 0; ci < validClasses.length; ci++) {
    const cls = validClasses[ci];
    const dir = path.join(splitDir, cls);
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir);
    for (const f of files) {
      if (/\.(jpe?g|png|webp)$/i.test(f)) {
        samples.push({ filePath: path.join(dir, f), classIdx: ci });
      }
    }
  }
  return samples;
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

  // Extract features for train and test images
  const trainRaw: Array<{ x: Float64Array; y: number }> = [];
  const trainCounts = new Array<number>(numClasses).fill(0);
  for (const item of trainEntries) {
    try {
      const x = await extractPlantDocFeatures(item.filePath);
      trainRaw.push({ x, y: item.classIdx });
      trainCounts[item.classIdx] += 1;
    } catch {
      // Skip unreadable file cleanly
    }
  }

  const testRaw: Array<{ x: Float64Array; y: number }> = [];
  for (const item of testEntries) {
    try {
      const x = await extractPlantDocFeatures(item.filePath);
      testRaw.push({ x, y: item.classIdx });
    } catch {
      // Skip unreadable file cleanly
    }
  }

  const N = trainRaw.length;
  if (N === 0) {
    throw new Error('No readable training images found in PlantDoc train split.');
  }

  // Compute feature mean & std on training set only (zero data leakage)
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
  const testX = testRaw.map((s) => standardizeAndNormalize(s.x, mean, std));
  const testY = testRaw.map((s) => s.y);

  // Compute class-balanced weights (smooth inverse sqrt frequency)
  const avgCount = N / numClasses;
  const classWeights = trainCounts.map((cnt) =>
    cnt > 0 ? Math.min(2.5, Math.max(0.5, Math.sqrt(avgCount / cnt))) : 1
  );

  // Compute L2-normalized class centroids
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

  // Train multi-class softmax linear head via Adam optimizer
  const weights: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const bias = new Array<number>(numClasses).fill(0);

  const mW: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const vW: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const mB = new Array<number>(numClasses).fill(0);
  const vB = new Array<number>(numClasses).fill(0);

  const epochs = 150;
  const baseLr = 0.08;
  const l2Reg = 0.0012;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;

  const gradW: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const gradB = new Array<number>(numClasses).fill(0);
  const logits = new Float64Array(numClasses);

  for (let ep = 1; ep <= epochs; ep++) {
    for (let c = 0; c < numClasses; c++) {
      gradB[c] = 0;
      gradW[c].fill(0);
    }

    let totalWeight = 0;
    for (let i = 0; i < N; i++) {
      const x = trainX[i];
      const y = trainY[i];
      const sw = classWeights[y];
      totalWeight += sw;

      for (let c = 0; c < numClasses; c++) {
        let z = bias[c];
        const wc = weights[c];
        for (let j = 0; j < FEATURE_DIM; j++) z += wc[j] * x[j];
        logits[c] = z;
      }

      const probs = softmax(logits);
      for (let c = 0; c < numClasses; c++) {
        const diff = (probs[c] - (c === y ? 1 : 0)) * sw;
        gradB[c] += diff;
        const gwc = gradW[c];
        for (let j = 0; j < FEATURE_DIM; j++) {
          gwc[j] += diff * x[j];
        }
      }
    }

    const lr = baseLr * (0.2 + 0.8 * (0.5 * (1 + Math.cos((Math.PI * ep) / epochs))));
    const invW = 1 / Math.max(1, totalWeight);
    const b1Corr = 1 - Math.pow(beta1, ep);
    const b2Corr = 1 - Math.pow(beta2, ep);

    for (let c = 0; c < numClasses; c++) {
      const gb = gradB[c] * invW;
      mB[c] = beta1 * mB[c] + (1 - beta1) * gb;
      vB[c] = beta2 * vB[c] + (1 - beta2) * gb * gb;
      bias[c] -= (lr * (mB[c] / b1Corr)) / (Math.sqrt(vB[c] / b2Corr) + eps);

      const wc = weights[c];
      const gwc = gradW[c];
      const mwc = mW[c];
      const vwc = vW[c];
      for (let j = 0; j < FEATURE_DIM; j++) {
        const g = gwc[j] * invW + l2Reg * wc[j];
        mwc[j] = beta1 * mwc[j] + (1 - beta1) * g;
        vwc[j] = beta2 * vwc[j] + (1 - beta2) * g * g;
        wc[j] -= (lr * (mwc[j] / b1Corr)) / (Math.sqrt(vwc[j] / b2Corr) + eps);
      }
    }
  }

  // Evaluate strictly on unseen test split
  let top1Hits = 0;
  let top3Hits = 0;
  let top5Hits = 0;
  let cropHits = 0;
  let conditionHits = 0;

  const perClassStats = classes.map((cls, ci) => ({
    className: cls,
    trainCount: trainCounts[ci],
    testCount: 0,
    testTop1Hits: 0,
    testTop3Hits: 0,
  }));

  for (let i = 0; i < testX.length; i++) {
    const x = testX[i];
    const y = testY[i];
    perClassStats[y].testCount += 1;

    const linLogits = new Float64Array(numClasses);
    const cosLogits = new Float64Array(numClasses);
    for (let c = 0; c < numClasses; c++) {
      let z = bias[c];
      let cos = 0;
      const wc = weights[c];
      const cc = centroids[c];
      for (let j = 0; j < FEATURE_DIM; j++) {
        z += wc[j] * x[j];
        cos += cc[j] * x[j];
      }
      linLogits[c] = z;
      cosLogits[c] = cos * 12;
    }
    const linProbs = softmax(linLogits);
    const cosProbs = softmax(cosLogits);

    const ranked = classes
      .map((_, c) => ({ c, p: 0.82 * linProbs[c] + 0.18 * cosProbs[c] }))
      .sort((a, b) => b.p - a.p);

    if (ranked[0].c === y) {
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
    if (classMeta[ranked[0].c].crop === classMeta[y].crop) cropHits += 1;
    if (classMeta[ranked[0].c].visualCondition === classMeta[y].visualCondition) conditionHits += 1;
  }

  const testN = Math.max(1, testX.length);
  const artifact: PlantDocArtifact = {
    modelVersion: 'bloomguard-plantdoc-v1.0',
    datasetName: 'PlantDoc-Dataset (pratikkayal/PlantDoc-Dataset)',
    datasetSource: 'https://github.com/pratikkayal/PlantDoc-Dataset.git',
    featureDim: FEATURE_DIM,
    classes,
    classMeta,
    scalerMean: mean,
    scalerStd: std,
    weights: weights.map((row) => row.map((v) => Number(v.toFixed(6)))),
    bias: bias.map((v) => Number(v.toFixed(6))),
    centroids: centroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    trainSampleCount: N,
    testSampleCount: testX.length,
    evaluation: {
      top1Accuracy: Number((top1Hits / testN).toFixed(4)),
      top3Accuracy: Number((top3Hits / testN).toFixed(4)),
      top5Accuracy: Number((top5Hits / testN).toFixed(4)),
      cropAccuracy: Number((cropHits / testN).toFixed(4)),
      conditionAccuracy: Number((conditionHits / testN).toFixed(4)),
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

  const rawFeat = await extractPlantDocFeatures(params.imageBuffer);
  const x = standardizeAndNormalize(rawFeat, model.scalerMean, model.scalerStd);

  const numClasses = model.classes.length;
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

  const allPredictions: PlantDocPredictionItem[] = model.classes
    .map((cls, c) => {
      const meta = model.classMeta[c];
      const p = 0.82 * linProbs[c] + 0.18 * cosProbs[c];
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
