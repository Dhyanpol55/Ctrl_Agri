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
  mlpLogitScale?: number;
  classes: string[];
  classMeta: PlantDocClassMeta[];
  scalerMean: number[];
  scalerStd: number[];
  weights: number[][]; // [numClasses][featureDim]
  bias: number[];
  centroids: number[][]; // [numClasses][featureDim] L2-normalized
  subCentroids?: number[][][]; // [numClasses][k][featureDim] L2-normalized
  mlpW1?: number[][]; // [hiddenDim][featureDim]
  mlpB1?: number[]; // [hiddenDim]
  mlpW2?: number[][]; // [numClasses][hiddenDim]
  mlpB2?: number[]; // [numClasses]
  hiddenCentroids?: number[][]; // [numClasses][hiddenDim] L2-normalized
  hiddenSubCentroids?: number[][][]; // [numClasses][k][hiddenDim] L2-normalized
  deepDim1?: number;
  deepDim2?: number;
  deepW1?: number[][];
  deepB1?: number[];
  deepW2?: number[][];
  deepB2?: number[];
  deepW3?: number[][];
  deepB3?: number[];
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

const FEATURE_DIM = 336;
const RAW_GRID = 128;
const MODEL_FILE_PATH = path.resolve(process.cwd(), 'data', 'plantdoc-model.json');
let cachedArtifact: PlantDocArtifact | null = null;

// Precompute uniform rotation-invariant LBP lookup table (0..255 -> 0..9)
const LBP_RIU2_LUT = (() => {
  const lut = new Uint8Array(256);
  for (let code = 0; code < 256; code++) {
    let transitions = 0;
    let ones = 0;
    for (let b = 0; b < 8; b++) {
      const bit = (code >> b) & 1;
      const nextBit = (code >> ((b + 1) & 7)) & 1;
      ones += bit;
      if (bit !== nextBit) transitions += 1;
    }
    lut[code] = transitions <= 2 ? ones : 9;
  }
  return lut;
})();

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

const SRGB_LIN_LUT = (() => {
  const lut = new Float64Array(1024);
  for (let i = 0; i < 1024; i++) {
    const cn = i / 1023;
    lut[i] = cn <= 0.04045 ? cn / 12.92 : Math.pow((cn + 0.055) / 1.055, 2.4);
  }
  return lut;
})();

function srgbToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = SRGB_LIN_LUT[Math.min(1023, Math.max(0, (r * 4.01176) | 0))];
  const gl = SRGB_LIN_LUT[Math.min(1023, Math.max(0, (g * 4.01176) | 0))];
  const bl = SRGB_LIN_LUT[Math.min(1023, Math.max(0, (b * 4.01176) | 0))];

  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const y = 0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl;
  const z = (0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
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
  const targetSize = 80;
  const totalPixels = targetSize * targetSize;

  // Step 1: Collect patch RGB + Gray-World illuminant stats over mid-tone pixels
  const rBuf = new Uint8Array(totalPixels);
  const gBuf = new Uint8Array(totalPixels);
  const bBuf = new Uint8Array(totalPixels);
  let midR = 0;
  let midG = 0;
  let midB = 0;
  let midCnt = 0;

  for (let ty = 0; ty < targetSize; ty++) {
    const sy = Math.min(y0 + patchH - 1, y0 + Math.floor((ty * patchH) / targetSize));
    for (let tx = 0; tx < targetSize; tx++) {
      const normX = flipHorizontal ? targetSize - 1 - tx : tx;
      const sx = Math.min(x0 + patchW - 1, x0 + Math.floor((normX * patchW) / targetSize));
      const off = (sy * imgW + sx) * 3;
      const idx = ty * targetSize + tx;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      rBuf[idx] = r;
      gBuf[idx] = g;
      bBuf[idx] = b;
      const lum = (r + g + b) / 3;
      if (lum >= 25 && lum <= 235) {
        midR += r;
        midG += g;
        midB += b;
        midCnt += 1;
      }
    }
  }

  let scaleR = 1;
  let scaleG = 1;
  let scaleB = 1;
  if (midCnt > 40) {
    const mr = midR / midCnt;
    const mg = midG / midCnt;
    const mb = midB / midCnt;
    const avg = (mr + mg + mb) / 3;
    scaleR = 0.65 + 0.35 * clamp(avg / Math.max(12, mr), 0.78, 1.28);
    scaleG = 0.65 + 0.35 * clamp(avg / Math.max(12, mg), 0.78, 1.28);
    scaleB = 0.65 + 0.35 * clamp(avg / Math.max(12, mb), 0.78, 1.28);
  }

  const lGrid = new Float64Array(totalPixels);
  const aGrid = new Float64Array(totalPixels);
  const bLabGrid = new Float64Array(totalPixels);
  const exgGrid = new Float64Array(totalPixels);
  const lumaGrid = new Float64Array(totalPixels);
  const fgWeight = new Float64Array(totalPixels);
  const fgBool = new Uint8Array(totalPixels);

  const healthyMask = new Uint8Array(totalPixels);
  const yellowMask = new Uint8Array(totalPixels);
  const necroticMask = new Uint8Array(totalPixels);
  const whiteMask = new Uint8Array(totalPixels);

  const gridA = new Float64Array(16);
  const gridB = new Float64Array(16);
  const gridL = new Float64Array(16);
  const gridL2 = new Float64Array(16);
  const gridExG = new Float64Array(16);
  const gridCnt = new Float64Array(16);

  const rowA = new Float64Array(4);
  const rowB = new Float64Array(4);
  const rowNec = new Float64Array(4);
  const rowCnt = new Float64Array(4);
  const colA = new Float64Array(4);
  const colB = new Float64Array(4);
  const colNec = new Float64Array(4);
  const colCnt = new Float64Array(4);

  let fgWeightSum = 0;
  let fgCount = 0;
  let fgMinX = targetSize;
  let fgMaxX = -1;
  let fgMinY = targetSize;
  let fgMaxY = -1;
  let fgLumaSum = 0;
  let bgLumaSum = 0;
  let bgCount = 0;

  let healthyGreenCount = 0;
  let fgHealthyGreen = 0;
  let deepEmeraldCount = 0;
  let chloroticYellowCount = 0;
  let brightYellowCount = 0;
  let rustOrangeCount = 0;
  let darkBrownNecCount = 0;
  let nearBlackCount = 0;
  let powderyWhiteCount = 0;
  let oliveMoldCount = 0;
  let waterSoakedCount = 0;

  let centerFg = 0;
  let centerN = 0;
  let borderFg = 0;
  let borderN = 0;
  let centerExGSum = 0;
  let centerYellowSum = 0;
  let centerNecSum = 0;
  let borderExGSum = 0;
  let borderYellowSum = 0;
  let borderNecSum = 0;

  let innerExG = 0;
  let innerYel = 0;
  let innerNec = 0;
  let innerWht = 0;
  let innerN = 0;
  let midExG = 0;
  let midYel = 0;
  let midNec = 0;
  let midWht = 0;
  let midN = 0;
  let outerExG = 0;
  let outerYel = 0;
  let outerNec = 0;
  let outerWht = 0;
  let outerN = 0;

  // Step 2: Color spaces, foreground mask, histograms & spectral counters
  for (let ty = 0; ty < targetSize; ty++) {
    const gy = Math.min(3, Math.floor((ty * 4) / targetSize));
    const isCenterY = ty >= 18 && ty < 62;
    for (let tx = 0; tx < targetSize; tx++) {
      const idx = ty * targetSize + tx;
      const gxCell = Math.min(3, Math.floor((tx * 4) / targetSize));
      const cell = gy * 4 + gxCell;

      const r = clamp(rBuf[idx] * scaleR, 0, 255);
      const g = clamp(gBuf[idx] * scaleG, 0, 255);
      const b = clamp(bBuf[idx] * scaleB, 0, 255);

      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumaGrid[idx] = luma;

      const [L, a, bLab] = srgbToLab(r, g, b);
      lGrid[idx] = L;
      aGrid[idx] = a;
      bLabGrid[idx] = bLab;

      const [h, s, v] = rgbToHsv(r, g, b);
      const exg = (2 * g - r - b) / 255;
      exgGrid[idx] = exg;

      // Global HSV (112..135): 4 H x 3 S x 2 V
      const h4 = Math.min(3, Math.floor(h * 4));
      const s3 = Math.min(2, Math.floor(s * 3));
      const v2 = Math.min(1, Math.floor(v * 2));
      feat[112 + h4 * 6 + s3 * 2 + v2] += 1 / totalPixels;

      const radial = Math.hypot((tx - (targetSize - 1) / 2) / (targetSize / 2), (ty - (targetSize - 1) / 2) / (targetSize / 2));

      const isGreen = exg > 0.035 && g >= r * 0.96 && g >= b * 0.96;
      const isBlueBg = h >= 0.48 && h <= 0.86 && s >= 0.16 && b > g;
      const isVeryBrightBg = luma > 0.87 && s < 0.16;
      const isDarkBorderBg = luma < 0.14 && s < 0.16 && radial > 0.65;

      const isBotanical =
        !isBlueBg &&
        !isVeryBrightBg &&
        !isDarkBorderBg &&
        (isGreen ||
          (s >= 0.16 && h <= 0.46 && v >= 0.12 && v <= 0.90) ||
          (luma < 0.36 && s >= 0.10 && r >= b && radial < 0.78) ||
          radial < 0.50);

      const wFg = isBotanical ? (isGreen || (s >= 0.22 && h <= 0.45) ? 1.0 : 0.75) : 0.06;
      fgWeight[idx] = wFg;
      fgWeightSum += wFg;

      if (isBotanical) {
        fgBool[idx] = 1;
        fgCount += 1;
        fgLumaSum += luma;
        if (tx < fgMinX) fgMinX = tx;
        if (tx > fgMaxX) fgMaxX = tx;
        if (ty < fgMinY) fgMinY = ty;
        if (ty > fgMaxY) fgMaxY = ty;
      } else {
        bgLumaSum += luma;
        bgCount += 1;
      }

      // Foreground Lab* histogram (0..63): 4 L x 4 a x 4 b
      const lBin = clamp(Math.floor((L / 100) * 4), 0, 3);
      const aBin = clamp(Math.floor(((a + 55) / 110) * 4), 0, 3);
      const bBin = clamp(Math.floor(((bLab + 25) / 100) * 4), 0, 3);
      feat[lBin * 16 + aBin * 4 + bBin] += wFg;

      // Foreground HSV histogram (64..111): 8 H x 3 S x 2 V
      const h8 = Math.min(7, Math.floor(h * 8));
      feat[64 + h8 * 6 + s3 * 2 + v2] += wFg;

      // 4x4 grid stats
      gridA[cell] += a / 60;
      gridB[cell] += bLab / 60;
      gridL[cell] += L / 100;
      gridL2[cell] += (L / 100) * (L / 100);
      gridExG[cell] += exg;
      gridCnt[cell] += 1;

      const isHealthyPx = exg > 0.08 && g > r && g > b;
      const isDeepEmerald = isHealthyPx && luma < 0.42 && a < -12;
      const isYellowPx = bLab > 22 && a >= -16 && a <= 18 && L > 45;
      const isBrightHalo = bLab > 32 && L > 55 && s > 0.32;
      const isRustPx = a > 16 && bLab > 18 && L >= 28 && L <= 68;
      const isDarkNec = L < 36 && r >= g * 0.84 && b < g * 1.05 && !isGreen;
      const isNearBlack = L < 20 && s < 0.45 && !isGreen;
      const isWhitePx = L > 76 && Math.abs(a) < 10 && Math.abs(bLab) < 14;
      const isOliveMold = h >= 0.13 && h <= 0.27 && s >= 0.20 && L >= 22 && L <= 54 && !isHealthyPx;
      const isWaterSoaked = L >= 18 && L <= 44 && s >= 0.14 && s <= 0.42 && g >= r * 0.88 && exg < 0.05;

      if (isHealthyPx) {
        healthyMask[idx] = 1;
        healthyGreenCount += 1;
        if (isBotanical) fgHealthyGreen += 1;
      }
      if (isDeepEmerald && isBotanical) deepEmeraldCount += 1;
      if (isYellowPx) {
        yellowMask[idx] = 1;
        if (isBotanical) chloroticYellowCount += 1;
      }
      if (isBrightHalo && isBotanical) brightYellowCount += 1;
      if (isRustPx && isBotanical) rustOrangeCount += 1;
      if (isDarkNec) {
        necroticMask[idx] = 1;
        if (isBotanical) darkBrownNecCount += 1;
      }
      if (isNearBlack && isBotanical) nearBlackCount += 1;
      if (isWhitePx) {
        whiteMask[idx] = 1;
        if (isBotanical) powderyWhiteCount += 1;
      }
      if (isOliveMold && isBotanical) oliveMoldCount += 1;
      if (isWaterSoaked && isBotanical) waterSoakedCount += 1;

      rowA[gy] += (a / 60) * wFg;
      rowB[gy] += (bLab / 60) * wFg;
      rowNec[gy] += isDarkNec ? wFg : 0;
      rowCnt[gy] += wFg;

      colA[gxCell] += (a / 60) * wFg;
      colB[gxCell] += (bLab / 60) * wFg;
      colNec[gxCell] += isDarkNec ? wFg : 0;
      colCnt[gxCell] += wFg;

      if (radial < 0.42) {
        innerExG += exg;
        innerYel += isYellowPx ? 1 : 0;
        innerNec += isDarkNec ? 1 : 0;
        innerWht += isWhitePx ? 1 : 0;
        innerN += 1;
      } else if (radial < 0.78) {
        midExG += exg;
        midYel += isYellowPx ? 1 : 0;
        midNec += isDarkNec ? 1 : 0;
        midWht += isWhitePx ? 1 : 0;
        midN += 1;
      } else {
        outerExG += exg;
        outerYel += isYellowPx ? 1 : 0;
        outerNec += isDarkNec ? 1 : 0;
        outerWht += isWhitePx ? 1 : 0;
        outerN += 1;
      }

      if (isCenterY && tx >= 18 && tx < 62) {
        centerFg += isBotanical ? 1 : 0;
        centerN += 1;
        centerExGSum += exg;
        centerYellowSum += isYellowPx ? 1 : 0;
        centerNecSum += isDarkNec ? 1 : 0;
      } else {
        borderFg += isBotanical ? 1 : 0;
        borderN += 1;
        borderExGSum += exg;
        borderYellowSum += isYellowPx ? 1 : 0;
        borderNecSum += isDarkNec ? 1 : 0;
      }
    }
  }

  // Normalize histograms 0..111
  const invFgW = 1 / Math.max(1e-5, fgWeightSum);
  for (let k = 0; k < 112; k++) feat[k] *= invFgW;

  // Fill 4x4 spatial grid (136..199)
  for (let c = 0; c < 16; c++) {
    const n = Math.max(1, gridCnt[c]);
    const mL = gridL[c] / n;
    const sL = Math.sqrt(Math.max(0, gridL2[c] / n - mL * mL));
    const base = 136 + c * 4;
    feat[base] = gridA[c] / n;
    feat[base + 1] = gridB[c] / n;
    feat[base + 2] = sL;
    feat[base + 3] = gridExG[c] / n;
  }

  // Step 3: Multi-scale LBP, GLCM Texture, Venation Sobel, Lesion Morphology
  const r1Offsets = [
    [-1, -1], [0, -1], [1, -1], [1, 0],
    [1, 1], [0, 1], [-1, 1], [-1, 0],
  ];
  const r3Offsets = [
    [-2, -2], [0, -3], [2, -2], [3, 0],
    [2, 2], [0, 3], [-2, 2], [-3, 0],
  ];

  // Fast integral image for 5x5 & 11x11 local mean L* and ExG
  const intL = new Float64Array((targetSize + 1) * (targetSize + 1));
  const intExG = new Float64Array((targetSize + 1) * (targetSize + 1));
  const W1 = targetSize + 1;
  for (let y = 0; y < targetSize; y++) {
    let rowSumL = 0;
    let rowSumE = 0;
    for (let x = 0; x < targetSize; x++) {
      const idx = y * targetSize + x;
      rowSumL += lGrid[idx];
      rowSumE += exgGrid[idx];
      intL[(y + 1) * W1 + (x + 1)] = intL[y * W1 + (x + 1)] + rowSumL;
      intExG[(y + 1) * W1 + (x + 1)] = intExG[y * W1 + (x + 1)] + rowSumE;
    }
  }
  const boxMean = (intImg: Float64Array, cx: number, cy: number, rad: number) => {
    const x1 = Math.max(0, cx - rad);
    const y1 = Math.max(0, cy - rad);
    const x2 = Math.min(targetSize - 1, cx + rad) + 1;
    const y2 = Math.min(targetSize - 1, cy + rad) + 1;
    const area = Math.max(1, (x2 - x1) * (y2 - y1));
    return (
      (intImg[y2 * W1 + x2] - intImg[y1 * W1 + x2] - intImg[y2 * W1 + x1] + intImg[y1 * W1 + x1]) /
      area
    );
  };

  let innerFgSum = 0;
  let dLx1 = 0;
  let dLy1 = 0;
  let dLx3 = 0;
  let dLy3 = 0;
  let dLDiag = 0;
  let homL = 0;
  let enL = 0;
  let dAx1 = 0;
  let dAx3 = 0;
  let dBx1 = 0;
  let dBx3 = 0;
  let lSumFg = 0;
  let l2SumFg = 0;
  let aSumFg = 0;
  let a2SumFg = 0;
  let bSumFg = 0;
  let b2SumFg = 0;
  let spotC1 = 0;
  let spotC3 = 0;

  const orientBins = new Float64Array(8);
  const quadEdges = new Float64Array(4);
  const quadSpots = new Float64Array(4);
  const quadW = new Float64Array(4);
  const rowEdge = new Float64Array(4);
  const colEdge = new Float64Array(4);

  let totalEdgeW = 0;
  let fgPerimeterEdges = 0;
  let pinpointDarkSpecks = 0;
  let mediumCircularSpots = 0;
  let largeDiffuseBlotches = 0;
  let yellowHaloDark = 0;
  let sharpDarkEdgeSum = 0;
  let darkTransitionCount = 0;
  let grayCenterPycnidia = 0;
  let mosaicGreenVar = 0;
  let mosaicGreenCnt = 0;
  let marginalYellowRim = 0;
  let miteBronzeStipple = 0;
  let powderyEdge = 0;
  let vertEnergy = 0;
  let horizEnergy = 0;

  for (let ty = 3; ty < targetSize - 3; ty++) {
    const qy = ty < targetSize / 2 ? 0 : 1;
    const gy = Math.min(3, Math.floor((ty * 4) / targetSize));
    for (let tx = 3; tx < targetSize - 3; tx++) {
      const gxCell = Math.min(3, Math.floor((tx * 4) / targetSize));
      const q = qy * 2 + (tx < targetSize / 2 ? 0 : 1);
      const idx = ty * targetSize + tx;
      const wf = fgWeight[idx];
      const Lc = lGrid[idx];
      const ac = aGrid[idx];
      const bc = bLabGrid[idx];

      // LBP radius 1 & 3
      let code1 = 0;
      let code3 = 0;
      for (let k = 0; k < 8; k++) {
        const idx1 = (ty + r1Offsets[k][1]) * targetSize + (tx + r1Offsets[k][0]);
        const idx3 = (ty + r3Offsets[k][1]) * targetSize + (tx + r3Offsets[k][0]);
        if (lGrid[idx1] >= Lc - 1.5) code1 |= 1 << k;
        if (lGrid[idx3] >= Lc - 1.5) code3 |= 1 << k;
      }
      feat[200 + LBP_RIU2_LUT[code1]] += wf;
      feat[210 + LBP_RIU2_LUT[code3]] += wf;

      innerFgSum += wf;
      const dlx1 = Math.abs(Lc - lGrid[idx + 1]) / 100;
      const dly1 = Math.abs(Lc - lGrid[idx + targetSize]) / 100;
      const dlx3 = Math.abs(Lc - lGrid[idx + 3]) / 100;
      const dly3 = Math.abs(Lc - lGrid[idx + targetSize * 3]) / 100;
      const dld =
        (Math.abs(Lc - lGrid[idx + targetSize + 1]) + Math.abs(lGrid[idx + 1] - lGrid[idx + targetSize])) / 200;

      dLx1 += dlx1 * wf;
      dLy1 += dly1 * wf;
      dLx3 += dlx3 * wf;
      dLy3 += dly3 * wf;
      dLDiag += dld * wf;
      homL += (1 / (1 + 8 * ((dlx1 + dly1) * 0.5))) * wf;
      enL += Math.pow(Math.abs(Lc - lGrid[idx + 2]) / 100, 2) * wf;

      dAx1 += (Math.abs(ac - aGrid[idx + 1]) / 100) * wf;
      dAx3 += (Math.abs(ac - aGrid[idx + 3]) / 100) * wf;
      dBx1 += (Math.abs(bc - bLabGrid[idx + 1]) / 100) * wf;
      dBx3 += (Math.abs(bc - bLabGrid[idx + 3]) / 100) * wf;

      lSumFg += (Lc / 100) * wf;
      l2SumFg += (Lc / 100) * (Lc / 100) * wf;
      aSumFg += (ac / 60) * wf;
      a2SumFg += (ac / 60) * (ac / 60) * wf;
      bSumFg += (bc / 60) * wf;
      b2SumFg += (bc / 60) * (bc / 60) * wf;

      const meanL2 = boxMean(intL, tx, ty, 2);
      const meanL5 = boxMean(intL, tx, ty, 5);
      spotC1 += (Math.abs(Lc - meanL2) / 100) * wf;
      spotC3 += (Math.abs(meanL2 - meanL5) / 100) * wf;

      // Sobel gradient
      const tl = lumaGrid[idx - targetSize - 1];
      const tc = lumaGrid[idx - targetSize];
      const tr = lumaGrid[idx - targetSize + 1];
      const ml = lumaGrid[idx - 1];
      const mr = lumaGrid[idx + 1];
      const bl = lumaGrid[idx + targetSize - 1];
      const bcc = lumaGrid[idx + targetSize];
      const br = lumaGrid[idx + targetSize + 1];

      const gxS = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gyS = -tl - 2 * tc - tr + bl + 2 * bcc + br;
      const mag = Math.sqrt(gxS * gxS + gyS * gyS);

      totalEdgeW += mag * wf;
      vertEnergy += Math.abs(gxS) * wf;
      horizEnergy += Math.abs(gyS) * wf;
      rowEdge[gy] += mag * wf;
      colEdge[gxCell] += mag * wf;

      const angle = (Math.atan2(gyS, gxS) + Math.PI) / (2 * Math.PI);
      const ob = Math.min(7, Math.floor(angle * 8));
      orientBins[ob] += mag * wf;

      quadEdges[q] += mag * wf;
      quadSpots[q] += (Math.abs(Lc - meanL2) / 100) * wf;
      quadW[q] += wf;

      // Foreground leaf margin / perimeter serration
      if (fgBool[idx] && (!fgBool[idx - 1] || !fgBool[idx + 1] || !fgBool[idx - targetSize] || !fgBool[idx + targetSize])) {
        fgPerimeterEdges += 1;
        if (yellowMask[idx]) marginalYellowRim += 1;
      }

      // Disease Lesion Morphology (strictly inside botanical fg)
      if (fgBool[idx]) {
        // Pinpoint dark specks (bacterial spots & septoria)
        if (Lc < meanL2 - 10 && Lc < 45 && !healthyMask[idx]) {
          pinpointDarkSpecks += 1;
        }
        // Medium circular spots (Early blight, scab)
        if (meanL2 < meanL5 - 5.5 && Lc < 44) {
          mediumCircularSpots += 1;
        }
        // Large diffuse dark necrotic blotch (Late blight / Black rot)
        if (necroticMask[idx] && meanL2 < 34 && meanL5 < 38) {
          largeDiffuseBlotches += 1;
        }
        // Yellow halo surrounding dark lesion
        if (necroticMask[idx]) {
          const hasYellowAdj =
            yellowMask[idx - 1] || yellowMask[idx + 1] || yellowMask[idx - targetSize] || yellowMask[idx + targetSize] ||
            yellowMask[idx - 2] || yellowMask[idx + 2] || yellowMask[idx - 2 * targetSize] || yellowMask[idx + 2 * targetSize];
          if (hasYellowAdj) yellowHaloDark += 1;

          const hasNonDarkAdj =
            !necroticMask[idx - 1] || !necroticMask[idx + 1] || !necroticMask[idx - targetSize] || !necroticMask[idx + targetSize];
          if (hasNonDarkAdj) {
            sharpDarkEdgeSum += mag;
            darkTransitionCount += 1;
          }
        }
        // Pale gray pycnidial center inside darker ring
        if (!necroticMask[idx] && Lc > 48 && meanL2 < Lc - 7 && meanL5 < 46) {
          grayCenterPycnidia += 1;
        }
        // Mosaic mottled green contrast (viral mottling)
        if (healthyMask[idx] || yellowMask[idx]) {
          const exMean5 = boxMean(intExG, tx, ty, 4);
          mosaicGreenVar += Math.abs(exgGrid[idx] - exMean5);
          mosaicGreenCnt += 1;
        }
        // Spider-mite warm bronze micro-stippling
        if (ac > 4 && meanL2 > Lc + 4 && healthyMask[idx - 2] + healthyMask[idx + 2] >= 1) {
          miteBronzeStipple += 1;
        }
        // Powdery white margin inside green leaf
        if (whiteMask[idx] && (healthyMask[idx - 1] || healthyMask[idx + 1] || healthyMask[idx - targetSize] || healthyMask[idx + targetSize])) {
          powderyEdge += 1;
        }
      }
    }
  }

  const invInFg = 1 / Math.max(1e-5, innerFgSum);
  for (let k = 200; k < 220; k++) feat[k] *= invInFg;

  // 220..235 GLCM & color texture
  feat[220] = dLx1 * invInFg;
  feat[221] = dLy1 * invInFg;
  feat[222] = dLx3 * invInFg;
  feat[223] = dLy3 * invInFg;
  feat[224] = homL * invInFg;
  feat[225] = Math.sqrt(enL * invInFg);
  feat[226] = dAx1 * invInFg;
  feat[227] = dAx3 * invInFg;
  feat[228] = dBx1 * invInFg;
  feat[229] = dBx3 * invInFg;
  const mLF = lSumFg * invInFg;
  const mAF = aSumFg * invInFg;
  const mBF = bSumFg * invInFg;
  feat[230] = Math.sqrt(Math.max(0, l2SumFg * invInFg - mLF * mLF));
  feat[231] = Math.sqrt(Math.max(0, a2SumFg * invInFg - mAF * mAF));
  feat[232] = Math.sqrt(Math.max(0, b2SumFg * invInFg - mBF * mBF));
  feat[233] = dLDiag * invInFg;
  feat[234] = Math.abs(dLx1 - dLy1) / Math.max(1e-4, dLx1 + dLy1);
  feat[235] = spotC3 / Math.max(1e-4, spotC1);

  // 236..259 Venation & Geometry
  const edgeNorm = Math.max(1e-5, totalEdgeW);
  let maxOrient = 0;
  let minOrient = 1;
  let orientEnt = 0;
  for (let b = 0; b < 8; b++) {
    const p = orientBins[b] / edgeNorm;
    feat[236 + b] = p;
    if (p > maxOrient) maxOrient = p;
    if (p < minOrient) minOrient = p;
    if (p > 1e-6) orientEnt -= p * Math.log(p);
  }
  for (let q = 0; q < 4; q++) {
    const nq = Math.max(1e-5, quadW[q]);
    feat[244 + q] = quadEdges[q] / nq;
    feat[248 + q] = quadSpots[q] / nq;
  }
  const fgW = fgMaxX >= fgMinX ? fgMaxX - fgMinX + 1 : 0;
  const fgH = fgMaxY >= fgMinY ? fgMaxY - fgMinY + 1 : 0;
  feat[252] = fgCount / totalPixels;
  feat[253] = centerFg / Math.max(1, centerN) - borderFg / Math.max(1, borderN);
  feat[254] = (fgW - fgH) / targetSize;
  feat[255] = fgCount / Math.max(1, fgW * fgH);
  feat[256] = fgPerimeterEdges / Math.max(1, fgCount);
  feat[257] = maxOrient - minOrient;
  feat[258] = orientEnt / Math.log(8);
  feat[259] = fgLumaSum / Math.max(1, fgCount) - bgLumaSum / Math.max(1, bgCount);

  // 260..287 Pathology Indices & Lesion Morphology
  const fgDen = Math.max(1, fgCount);
  feat[260] = healthyGreenCount / totalPixels;
  feat[261] = fgHealthyGreen / fgDen;
  feat[262] = deepEmeraldCount / fgDen;
  feat[263] = chloroticYellowCount / fgDen;
  feat[264] = brightYellowCount / fgDen;
  feat[265] = rustOrangeCount / fgDen;
  feat[266] = darkBrownNecCount / fgDen;
  feat[267] = nearBlackCount / fgDen;
  feat[268] = powderyWhiteCount / fgDen;
  feat[269] = oliveMoldCount / fgDen;
  feat[270] = waterSoakedCount / fgDen;
  feat[271] = (chloroticYellowCount + darkBrownNecCount + rustOrangeCount) / Math.max(1, fgHealthyGreen);

  feat[272] = pinpointDarkSpecks / fgDen;
  feat[273] = mediumCircularSpots / fgDen;
  feat[274] = largeDiffuseBlotches / fgDen;
  feat[275] = yellowHaloDark / Math.max(1, darkBrownNecCount);
  feat[276] = sharpDarkEdgeSum / Math.max(1, darkTransitionCount);
  feat[277] = grayCenterPycnidia / fgDen;
  feat[278] = mosaicGreenVar / Math.max(1, mosaicGreenCnt);
  feat[279] = marginalYellowRim / Math.max(1, fgPerimeterEdges);
  feat[280] = miteBronzeStipple / fgDen;
  feat[281] = powderyEdge / fgDen;
  feat[282] = vertEnergy / edgeNorm;
  feat[283] = horizEnergy / edgeNorm;
  feat[284] = (vertEnergy - horizEnergy) / edgeNorm;
  feat[285] = centerExGSum / Math.max(1, centerN) - borderExGSum / Math.max(1, borderN);
  feat[286] = centerYellowSum / Math.max(1, centerN) - borderYellowSum / Math.max(1, borderN);
  feat[287] = centerNecSum / Math.max(1, centerN) - borderNecSum / Math.max(1, borderN);

  // 288..303 Radial Zone Pathology (inner, mid, outer + diffs)
  feat[288] = innerExG / Math.max(1, innerN);
  feat[289] = innerYel / Math.max(1, innerN);
  feat[290] = innerNec / Math.max(1, innerN);
  feat[291] = innerWht / Math.max(1, innerN);
  feat[292] = midExG / Math.max(1, midN);
  feat[293] = midYel / Math.max(1, midN);
  feat[294] = midNec / Math.max(1, midN);
  feat[295] = midWht / Math.max(1, midN);
  feat[296] = outerExG / Math.max(1, outerN);
  feat[297] = outerYel / Math.max(1, outerN);
  feat[298] = outerNec / Math.max(1, outerN);
  feat[299] = outerWht / Math.max(1, outerN);
  feat[300] = feat[288] - feat[296];
  feat[301] = feat[289] - feat[297];
  feat[302] = feat[290] - feat[298];
  feat[303] = feat[291] - feat[299];

  // 304..335 4 Row Bands & 4 Col Bands
  for (let i = 0; i < 4; i++) {
    const rn = Math.max(1e-5, rowCnt[i]);
    const cn = Math.max(1e-5, colCnt[i]);
    feat[304 + i] = rowA[i] / rn;
    feat[308 + i] = rowB[i] / rn;
    feat[312 + i] = rowEdge[i] / rn;
    feat[316 + i] = rowNec[i] / rn;
    feat[320 + i] = colA[i] / cn;
    feat[324 + i] = colB[i] / cn;
    feat[328 + i] = colEdge[i] / cn;
    feat[332 + i] = colNec[i] / cn;
  }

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
        (exg > 0.05 && g >= b * 0.94) ||
        (s > 0.18 && h <= 0.45 && v > 0.14 && v < 0.88);
      if (isSalient) {
        hits += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (hits < size * size * 0.05 || maxX - minX < 18 || maxY - minY < 18) {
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
 * Extracts 6-view multi-crop PlantDoc features matching microsoft/SpeciesClassification:
 * View 0: Aspect-preserving center crop (128x128)
 * View 1: Horizontal flip of View 0
 * View 2: Foreground botanical bounding-box crop
 * View 3: Horizontal flip of foreground botanical bbox crop
 * View 4: Tight 70% lamina center crop (suppresses pot/soil edge clutter)
 * View 5: Horizontal flip of tight 70% lamina center crop
 */
export async function extractPlantDocMultiViewFeatures(input: Buffer | string): Promise<Float64Array[]> {
  const { data } = await sharp(input)
    .rotate()
    .resize(RAW_GRID, RAW_GRID, { fit: 'cover', position: 'centre' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const centerFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, 0, 0, RAW_GRID, RAW_GRID, false);
  const flipFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, 0, 0, RAW_GRID, RAW_GRID, true);

  const fgBox = detectForegroundBoxInRawGrid(data, RAW_GRID);
  const boxX0 = fgBox ? fgBox.x0 : Math.round(RAW_GRID * 0.09);
  const boxY0 = fgBox ? fgBox.y0 : Math.round(RAW_GRID * 0.09);
  const boxW = fgBox ? fgBox.w : Math.round(RAW_GRID * 0.82);
  const boxH = fgBox ? fgBox.h : Math.round(RAW_GRID * 0.82);

  const focusFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, boxX0, boxY0, boxW, boxH, false);
  const focusFlipFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, boxX0, boxY0, boxW, boxH, true);

  const t0 = Math.round(RAW_GRID * 0.15);
  const tw = Math.round(RAW_GRID * 0.70);
  const tightCenterFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, t0, t0, tw, tw, false);
  const tightFlipFeat = extractFeaturesFromRgbPatch(data, RAW_GRID, t0, t0, tw, tw, true);

  return [centerFeat, flipFeat, focusFeat, focusFlipFeat, tightCenterFeat, tightFlipFeat];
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

function buildTaxonomicTargetMatrix(classMeta: PlantDocClassMeta[], labelSmoothing = 0.08): number[][] {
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
        weights[c] = 3.5;
      } else if (famY && famY === famC) {
        weights[c] = 2.2;
      } else if (metaC.visualCondition === metaY.visualCondition) {
        weights[c] = 1.6;
      } else {
        weights[c] = 0.4;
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
  w1: readonly (number[] | Float64Array)[],
  b1: number[] | Float64Array,
  hiddenDim: number
): Float64Array {
  const h = new Float64Array(hiddenDim);
  let normSq = 0;
  for (let i = 0; i < hiddenDim; i++) {
    let sum = b1[i];
    const row = w1[i];
    for (let j = 0; j < x.length; j++) sum += row[j] * x[j];
    const act = sum > 0 ? sum : 0.05 * sum;
    h[i] = act;
    normSq += act * act;
  }
  const inv = normSq > 1e-12 ? 1 / Math.sqrt(normSq) : 1;
  for (let i = 0; i < hiddenDim; i++) h[i] *= inv;
  return h;
}

function forwardDeepMlp(
  x: Float64Array,
  w1: readonly (number[] | Float64Array)[],
  b1: number[] | Float64Array,
  w2: readonly (number[] | Float64Array)[],
  b2: number[] | Float64Array,
  w3: readonly (number[] | Float64Array)[],
  b3: number[] | Float64Array,
  dim1: number,
  dim2: number,
  numClasses: number,
  logitScale = 6.0
): Float64Array {
  const h1 = new Float64Array(dim1);
  let n1 = 0;
  for (let i = 0; i < dim1; i++) {
    let s = b1[i];
    const row = w1[i];
    for (let j = 0; j < x.length; j++) s += row[j] * x[j];
    const act = s > 0 ? s : 0.05 * s;
    h1[i] = act;
    n1 += act * act;
  }
  const inv1 = n1 > 1e-12 ? 1 / Math.sqrt(n1) : 1;
  for (let i = 0; i < dim1; i++) h1[i] *= inv1;

  const h2 = new Float64Array(dim2);
  let n2 = 0;
  for (let i = 0; i < dim2; i++) {
    let s = b2[i];
    const row = w2[i];
    for (let j = 0; j < dim1; j++) s += row[j] * h1[j];
    const act = s > 0 ? s : 0.05 * s;
    h2[i] = act;
    n2 += act * act;
  }
  const inv2 = n2 > 1e-12 ? 1 / Math.sqrt(n2) : 1;
  for (let i = 0; i < dim2; i++) h2[i] *= inv2;

  const logits = new Float64Array(numClasses);
  for (let c = 0; c < numClasses; c++) {
    let z = b3[c];
    const row = w3[c];
    for (let i = 0; i < dim2; i++) z += row[i] * h2[i];
    logits[c] = z * logitScale;
  }
  return logits;
}

function computeKMeansSubCentroids(
  vectors: Float64Array[],
  labels: number[],
  numClasses: number,
  dim: number,
  kPerClass = 5,
  seed = 1337
): number[][][] {
  const rng = deterministicMulberry32(seed);
  const byClass: Float64Array[][] = Array.from({ length: numClasses }, () => []);
  for (let i = 0; i < vectors.length; i++) byClass[labels[i]].push(vectors[i]);

  return byClass.map((clsVecs) => {
    const k = Math.min(kPerClass, Math.max(1, clsVecs.length));
    if (clsVecs.length === 0) return [new Array(dim).fill(0)];

    // K-means++ deterministic seeding
    const subs: Float64Array[] = [];
    const first = clsVecs[Math.floor(rng() * clsVecs.length)];
    subs.push(new Float64Array(first));

    while (subs.length < k) {
      let bestIdx = 0;
      let bestMinSim = Infinity;
      for (let i = 0; i < clsVecs.length; i++) {
        let maxSim = -1;
        for (const s of subs) {
          let dot = 0;
          for (let d = 0; d < dim; d++) dot += clsVecs[i][d] * s[d];
          if (dot > maxSim) maxSim = dot;
        }
        if (maxSim < bestMinSim) {
          bestMinSim = maxSim;
          bestIdx = i;
        }
      }
      subs.push(new Float64Array(clsVecs[bestIdx]));
    }

    const assign = new Int32Array(clsVecs.length);
    for (let it = 0; it < 12; it++) {
      for (let i = 0; i < clsVecs.length; i++) {
        let bestC = 0;
        let bestDot = -Infinity;
        for (let c = 0; c < k; c++) {
          let dot = 0;
          const sc = subs[c];
          const vc = clsVecs[i];
          for (let d = 0; d < dim; d++) dot += vc[d] * sc[d];
          if (dot > bestDot) {
            bestDot = dot;
            bestC = c;
          }
        }
        assign[i] = bestC;
      }
      const nextSubs = Array.from({ length: k }, () => new Float64Array(dim));
      const cnts = new Int32Array(k);
      for (let i = 0; i < clsVecs.length; i++) {
        const c = assign[i];
        cnts[c] += 1;
        const vc = clsVecs[i];
        const nc = nextSubs[c];
        for (let d = 0; d < dim; d++) nc[d] += vc[d];
      }
      for (let c = 0; c < k; c++) {
        if (cnts[c] === 0) continue;
        let nSq = 0;
        for (let d = 0; d < dim; d++) nSq += nextSubs[c][d] * nextSubs[c][d];
        const inv = nSq > 1e-12 ? 1 / Math.sqrt(nSq) : 1;
        for (let d = 0; d < dim; d++) subs[c][d] = nextSubs[c][d] * inv;
      }
    }

    return subs.map((s) => Array.from(s, (v) => Number(v.toFixed(6))));
  });
}

function scoreSubCentroids(vec: Float64Array | number[], subCentroids: number[][][], temp = 18): Float64Array {
  const numClasses = subCentroids.length;
  const logits = new Float64Array(numClasses);
  const dim = vec.length;
  for (let c = 0; c < numClasses; c++) {
    const subs = subCentroids[c];
    let top1 = -1;
    let top2 = -1;
    for (let s = 0; s < subs.length; s++) {
      const sc = subs[s];
      let dot = 0;
      for (let d = 0; d < dim; d++) dot += sc[d] * vec[d];
      if (dot > top1) {
        top2 = top1;
        top1 = dot;
      } else if (dot > top2) {
        top2 = dot;
      }
    }
    const sim = subs.length > 1 && top2 > -0.5 ? 0.75 * top1 + 0.25 * top2 : top1;
    logits[c] = sim * temp;
  }
  return softmax(logits);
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

  const tExtractStart = Date.now();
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
  console.log(`[PlantDoc] Extracted ${trainRaw.length} train views & ${testViewsRaw.length} test images in ${((Date.now() - tExtractStart) / 1000).toFixed(1)}s`);

  const N = trainRaw.length;
  if (N === 0) {
    throw new Error('No readable training images found in PlantDoc train split.');
  }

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

  const classSampleIndices: number[][] = Array.from({ length: numClasses }, () => []);
  for (let i = 0; i < N; i++) {
    classSampleIndices[trainY[i]].push(i);
  }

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

  // Multi-prototype input sub-centroids
  const subCentroids = computeKMeansSubCentroids(trainX, trainY, numClasses, FEATURE_DIM, 5, 101);

  const smoothTargets = buildTaxonomicTargetMatrix(classMeta, 0.08);

  // Train baseline linear head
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

    const epochs = 38;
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
      const lr = 0.14 * (0.2 + 0.8 * (0.5 * (1 + Math.cos((Math.PI * ep) / epochs))));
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
          const g = gwc[j] * invW + 0.0008 * wc[j];
          mW[c][j] = 0.9 * mW[c][j] + 0.1 * g;
          vW[c][j] = 0.999 * vW[c][j] + 0.001 * g * g;
          wc[j] -= (lr * (mW[c][j] / b1c)) / (Math.sqrt(vW[c][j] / b2c) + 1e-8);
        }
      }
    }
  }

  // Head 1: Temperature-scaled cosine 2-Layer MLP (FEATURE_DIM -> 192 -> numClasses) with MixUp + BalancedClassSampler
  const tHead1Start = Date.now();
  const HIDDEN_DIM = 192;
  const MLP_LOGIT_SCALE = 6.0;
  const rng = deterministicMulberry32(42);
  const scale1 = Math.sqrt(2 / FEATURE_DIM);
  const w1 = Array.from({ length: HIDDEN_DIM }, () => {
    const r = new Float64Array(FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) r[j] = (rng() * 2 - 1) * scale1;
    return r;
  });
  const b1 = new Float64Array(HIDDEN_DIM);
  const scale2 = Math.sqrt(2 / HIDDEN_DIM);
  const w2 = Array.from({ length: numClasses }, () => {
    const r = new Float64Array(HIDDEN_DIM);
    for (let j = 0; j < HIDDEN_DIM; j++) r[j] = (rng() * 2 - 1) * scale2;
    return r;
  });
  const b2 = new Float64Array(numClasses);

  const mw1 = Array.from({ length: HIDDEN_DIM }, () => new Float64Array(FEATURE_DIM));
  const vw1 = Array.from({ length: HIDDEN_DIM }, () => new Float64Array(FEATURE_DIM));
  const mb1 = new Float64Array(HIDDEN_DIM);
  const vb1 = new Float64Array(HIDDEN_DIM);
  const mw2 = Array.from({ length: numClasses }, () => new Float64Array(HIDDEN_DIM));
  const vw2 = Array.from({ length: numClasses }, () => new Float64Array(HIDDEN_DIM));
  const mb2 = new Float64Array(numClasses);
  const vb2 = new Float64Array(numClasses);

  const gw1 = Array.from({ length: HIDDEN_DIM }, () => new Float64Array(FEATURE_DIM));
  const gb1 = new Float64Array(HIDDEN_DIM);
  const gw2 = Array.from({ length: numClasses }, () => new Float64Array(HIDDEN_DIM));
  const gb2 = new Float64Array(numClasses);

  const augX = new Float64Array(FEATURE_DIM);
  const mixTgt = new Float64Array(numClasses);
  const preH = new Float64Array(HIDDEN_DIM);
  const rawH = new Float64Array(HIDDEN_DIM);
  const normH = new Float64Array(HIDDEN_DIM);
  const mlpLogits = new Float64Array(numClasses);
  const dNormH = new Float64Array(HIDDEN_DIM);
  const dRawH = new Float64Array(HIDDEN_DIM);

  // Precompute 128 deterministic dropout masks outside the inner loop to eliminate per-feature RNG calls
  const NUM_DROPOUT_MASKS = 128;
  const dropoutMasks1 = Array.from({ length: NUM_DROPOUT_MASKS }, () => {
    const m = new Float64Array(FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) m[j] = rng() < 0.10 ? 0 : 1.111;
    return m;
  });

  const mlpEpochs = 42;
  const samplesPerClassPerEpoch = 64;
  const batchSize = 128;
  let adamStep = 0;

  for (let ep = 1; ep <= mlpEpochs; ep++) {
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

    const lrFactor =
      ep <= 5
        ? ep / 5
        : 0.12 + 0.88 * (0.5 * (1 + Math.cos((Math.PI * (ep - 5)) / Math.max(1, mlpEpochs - 5))));
    const lr = 0.018 * lrFactor;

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
        const rawSampleX = trainX[sampleIdx];
        const y = trainY[sampleIdx];
        const tgt1 = smoothTargets[y];

        const doMix = rng() < 0.35;
        const mixPartner = doMix ? epochIndices[Math.floor(rng() * epochIndices.length)] : sampleIdx;
        const rawPartnerX = trainX[mixPartner];
        const tgt2 = smoothTargets[trainY[mixPartner]];
        const alpha = doMix ? 0.65 + rng() * 0.30 : 1.0;

        for (let c = 0; c < numClasses; c++) {
          mixTgt[c] = doMix ? alpha * tgt1[c] + (1 - alpha) * tgt2[c] : tgt1[c];
        }

        const dm = dropoutMasks1[(bi + ep * 13) & 127];
        let augNormSq = 0;
        if (doMix) {
          const oneMinusAlpha = 1 - alpha;
          for (let j = 0; j < FEATURE_DIM; j++) {
            const v = (alpha * rawSampleX[j] + oneMinusAlpha * rawPartnerX[j]) * dm[j];
            augX[j] = v;
            augNormSq += v * v;
          }
        } else {
          for (let j = 0; j < FEATURE_DIM; j++) {
            const v = rawSampleX[j] * dm[j];
            augX[j] = v;
            augNormSq += v * v;
          }
        }
        const invAug = augNormSq > 1e-12 ? 1 / Math.sqrt(augNormSq) : 1;
        for (let j = 0; j < FEATURE_DIM; j++) augX[j] *= invAug;

        let normSq = 0;
        for (let i = 0; i < HIDDEN_DIM; i++) {
          let s = b1[i];
          const w1i = w1[i];
          for (let j = 0; j < FEATURE_DIM; j++) s += w1i[j] * augX[j];
          preH[i] = s;
          const act = s > 0 ? s : 0.05 * s;
          rawH[i] = act;
          normSq += act * act;
        }
        const norm = Math.sqrt(normSq + 1e-12);
        const invNorm = 1 / norm;
        for (let i = 0; i < HIDDEN_DIM; i++) normH[i] = rawH[i] * invNorm;

        for (let c = 0; c < numClasses; c++) {
          let z = b2[c];
          const w2c = w2[c];
          for (let i = 0; i < HIDDEN_DIM; i++) z += w2c[i] * normH[i];
          mlpLogits[c] = z * MLP_LOGIT_SCALE;
        }

        const probs = softmax(mlpLogits);

        dNormH.fill(0);
        for (let c = 0; c < numClasses; c++) {
          const dLogit = (probs[c] - mixTgt[c]) * MLP_LOGIT_SCALE;
          gb2[c] += dLogit;
          const gw2c = gw2[c];
          const w2c = w2[c];
          for (let i = 0; i < HIDDEN_DIM; i++) {
            gw2c[i] += dLogit * normH[i];
            dNormH[i] += dLogit * w2c[i];
          }
        }

        let dot = 0;
        for (let i = 0; i < HIDDEN_DIM; i++) dot += dNormH[i] * normH[i];
        for (let i = 0; i < HIDDEN_DIM; i++) {
          const dNormScaled = (dNormH[i] - dot * normH[i]) * invNorm;
          const dAct = preH[i] > 0 ? 1 : 0.05;
          dRawH[i] = dNormScaled * dAct;
        }

        for (let i = 0; i < HIDDEN_DIM; i++) {
          const g1 = dRawH[i];
          gb1[i] += g1;
          const gw1i = gw1[i];
          for (let j = 0; j < FEATURE_DIM; j++) {
            gw1i[j] += g1 * augX[j];
          }
        }
      }

      adamStep += 1;
      const invB = 1 / bLen;
      const b1c = 1 - Math.pow(0.9, adamStep);
      const b2c = 1 - Math.pow(0.999, adamStep);
      const wd1 = 0.00045;
      const wd2 = 0.0003;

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

  console.log(`[PlantDoc] Head 1 trained in ${((Date.now() - tHead1Start) / 1000).toFixed(1)}s`);

  // Head 2: Diverse 3-Layer Bottleneck MLP (336 -> 160 -> 80 -> numClasses)
  const tHead2Start = Date.now();
  const DEEP_DIM1 = 160;
  const DEEP_DIM2 = 80;
  const rngD = deterministicMulberry32(777);
  const dw1 = Array.from({ length: DEEP_DIM1 }, () => {
    const r = new Float64Array(FEATURE_DIM);
    const sc = Math.sqrt(2 / FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) r[j] = (rngD() * 2 - 1) * sc;
    return r;
  });
  const db1 = new Float64Array(DEEP_DIM1);
  const dw2 = Array.from({ length: DEEP_DIM2 }, () => {
    const r = new Float64Array(DEEP_DIM1);
    const sc = Math.sqrt(2 / DEEP_DIM1);
    for (let j = 0; j < DEEP_DIM1; j++) r[j] = (rngD() * 2 - 1) * sc;
    return r;
  });
  const db2 = new Float64Array(DEEP_DIM2);
  const dw3 = Array.from({ length: numClasses }, () => {
    const r = new Float64Array(DEEP_DIM2);
    const sc = Math.sqrt(2 / DEEP_DIM2);
    for (let j = 0; j < DEEP_DIM2; j++) r[j] = (rngD() * 2 - 1) * sc;
    return r;
  });
  const db3 = new Float64Array(numClasses);

  const mdw1 = Array.from({ length: DEEP_DIM1 }, () => new Float64Array(FEATURE_DIM));
  const vdw1 = Array.from({ length: DEEP_DIM1 }, () => new Float64Array(FEATURE_DIM));
  const mdb1 = new Float64Array(DEEP_DIM1);
  const vdb1 = new Float64Array(DEEP_DIM1);
  const mdw2 = Array.from({ length: DEEP_DIM2 }, () => new Float64Array(DEEP_DIM1));
  const vdw2 = Array.from({ length: DEEP_DIM2 }, () => new Float64Array(DEEP_DIM1));
  const mdb2 = new Float64Array(DEEP_DIM2);
  const vdb2 = new Float64Array(DEEP_DIM2);
  const mdw3 = Array.from({ length: numClasses }, () => new Float64Array(DEEP_DIM2));
  const vdw3 = Array.from({ length: numClasses }, () => new Float64Array(DEEP_DIM2));
  const mdb3 = new Float64Array(numClasses);
  const vdb3 = new Float64Array(numClasses);

  const gdw1 = Array.from({ length: DEEP_DIM1 }, () => new Float64Array(FEATURE_DIM));
  const gdb1 = new Float64Array(DEEP_DIM1);
  const gdw2 = Array.from({ length: DEEP_DIM2 }, () => new Float64Array(DEEP_DIM1));
  const gdb2 = new Float64Array(DEEP_DIM2);
  const gdw3 = Array.from({ length: numClasses }, () => new Float64Array(DEEP_DIM2));
  const gdb3 = new Float64Array(numClasses);

  const dPre1 = new Float64Array(DEEP_DIM1);
  const dRaw1 = new Float64Array(DEEP_DIM1);
  const dNorm1 = new Float64Array(DEEP_DIM1);
  const dPre2 = new Float64Array(DEEP_DIM2);
  const dRaw2 = new Float64Array(DEEP_DIM2);
  const dNorm2 = new Float64Array(DEEP_DIM2);
  const dGradNorm2 = new Float64Array(DEEP_DIM2);
  const dGradRaw2 = new Float64Array(DEEP_DIM2);
  const dGradNorm1 = new Float64Array(DEEP_DIM1);
  const dGradRaw1 = new Float64Array(DEEP_DIM1);

  const dropoutMasks2 = Array.from({ length: NUM_DROPOUT_MASKS }, () => {
    const m = new Float64Array(FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) m[j] = rngD() < 0.12 ? 0 : 1.136;
    return m;
  });

  let deepStep = 0;
  const deepEpochs = 36;
  const deepSamplesPerClass = 56;
  for (let ep = 1; ep <= deepEpochs; ep++) {
    const epochIndices: number[] = [];
    for (let c = 0; c < numClasses; c++) {
      const pool = classSampleIndices[c];
      if (!pool.length) continue;
      for (let k = 0; k < deepSamplesPerClass; k++) {
        epochIndices.push(pool[Math.floor(rngD() * pool.length)]);
      }
    }
    for (let i = epochIndices.length - 1; i > 0; i--) {
      const j = Math.floor(rngD() * (i + 1));
      const tmp = epochIndices[i];
      epochIndices[i] = epochIndices[j];
      epochIndices[j] = tmp;
    }

    const lrFactor =
      ep <= 5
        ? ep / 5
        : 0.12 + 0.88 * (0.5 * (1 + Math.cos((Math.PI * (ep - 5)) / Math.max(1, deepEpochs - 5))));
    const lr = 0.016 * lrFactor;

    for (let start = 0; start < epochIndices.length; start += batchSize) {
      const end = Math.min(epochIndices.length, start + batchSize);
      const bLen = end - start;
      if (bLen === 0) continue;

      for (let i = 0; i < DEEP_DIM1; i++) {
        gdb1[i] = 0;
        gdw1[i].fill(0);
      }
      for (let i = 0; i < DEEP_DIM2; i++) {
        gdb2[i] = 0;
        gdw2[i].fill(0);
      }
      for (let c = 0; c < numClasses; c++) {
        gdb3[c] = 0;
        gdw3[c].fill(0);
      }

      for (let bi = start; bi < end; bi++) {
        const sampleIdx = epochIndices[bi];
        const rawSampleX = trainX[sampleIdx];
        const tgt1 = smoothTargets[trainY[sampleIdx]];
        const doMix = rngD() < 0.40;
        const mixPartner = doMix ? epochIndices[Math.floor(rngD() * epochIndices.length)] : sampleIdx;
        const rawPartnerX = trainX[mixPartner];
        const tgt2 = smoothTargets[trainY[mixPartner]];
        const alpha = doMix ? 0.6 + rngD() * 0.35 : 1.0;

        for (let c = 0; c < numClasses; c++) {
          mixTgt[c] = doMix ? alpha * tgt1[c] + (1 - alpha) * tgt2[c] : tgt1[c];
        }

        const dm = dropoutMasks2[(bi + ep * 19) & 127];
        let augNormSq = 0;
        if (doMix) {
          const oneMinusAlpha = 1 - alpha;
          for (let j = 0; j < FEATURE_DIM; j++) {
            const v = (alpha * rawSampleX[j] + oneMinusAlpha * rawPartnerX[j]) * dm[j];
            augX[j] = v;
            augNormSq += v * v;
          }
        } else {
          for (let j = 0; j < FEATURE_DIM; j++) {
            const v = rawSampleX[j] * dm[j];
            augX[j] = v;
            augNormSq += v * v;
          }
        }
        const invAug = augNormSq > 1e-12 ? 1 / Math.sqrt(augNormSq) : 1;
        for (let j = 0; j < FEATURE_DIM; j++) augX[j] *= invAug;

        let n1Sq = 0;
        for (let i = 0; i < DEEP_DIM1; i++) {
          let s = db1[i];
          const row = dw1[i];
          for (let j = 0; j < FEATURE_DIM; j++) s += row[j] * augX[j];
          dPre1[i] = s;
          const act = s > 0 ? s : 0.05 * s;
          dRaw1[i] = act;
          n1Sq += act * act;
        }
        const inv1 = 1 / Math.sqrt(n1Sq + 1e-12);
        for (let i = 0; i < DEEP_DIM1; i++) dNorm1[i] = dRaw1[i] * inv1;

        let n2Sq = 0;
        for (let i = 0; i < DEEP_DIM2; i++) {
          let s = db2[i];
          const row = dw2[i];
          for (let j = 0; j < DEEP_DIM1; j++) s += row[j] * dNorm1[j];
          dPre2[i] = s;
          const act = s > 0 ? s : 0.05 * s;
          dRaw2[i] = act;
          n2Sq += act * act;
        }
        const inv2 = 1 / Math.sqrt(n2Sq + 1e-12);
        for (let i = 0; i < DEEP_DIM2; i++) dNorm2[i] = dRaw2[i] * inv2;

        for (let c = 0; c < numClasses; c++) {
          let z = db3[c];
          const row = dw3[c];
          for (let i = 0; i < DEEP_DIM2; i++) z += row[i] * dNorm2[i];
          mlpLogits[c] = z * MLP_LOGIT_SCALE;
        }
        const probs = softmax(mlpLogits);

        dGradNorm2.fill(0);
        for (let c = 0; c < numClasses; c++) {
          const dLogit = (probs[c] - mixTgt[c]) * MLP_LOGIT_SCALE;
          gdb3[c] += dLogit;
          const gRow = gdw3[c];
          const wRow = dw3[c];
          for (let i = 0; i < DEEP_DIM2; i++) {
            gRow[i] += dLogit * dNorm2[i];
            dGradNorm2[i] += dLogit * wRow[i];
          }
        }

        let dot2 = 0;
        for (let i = 0; i < DEEP_DIM2; i++) dot2 += dGradNorm2[i] * dNorm2[i];
        for (let i = 0; i < DEEP_DIM2; i++) {
          const dNormScaled = (dGradNorm2[i] - dot2 * dNorm2[i]) * inv2;
          dGradRaw2[i] = dNormScaled * (dPre2[i] > 0 ? 1 : 0.05);
        }

        dGradNorm1.fill(0);
        for (let i = 0; i < DEEP_DIM2; i++) {
          const g2 = dGradRaw2[i];
          gdb2[i] += g2;
          const gRow = gdw2[i];
          const wRow = dw2[i];
          for (let j = 0; j < DEEP_DIM1; j++) {
            gRow[j] += g2 * dNorm1[j];
            dGradNorm1[j] += g2 * wRow[j];
          }
        }

        let dot1 = 0;
        for (let i = 0; i < DEEP_DIM1; i++) dot1 += dGradNorm1[i] * dNorm1[i];
        for (let i = 0; i < DEEP_DIM1; i++) {
          const dNormScaled = (dGradNorm1[i] - dot1 * dNorm1[i]) * inv1;
          dGradRaw1[i] = dNormScaled * (dPre1[i] > 0 ? 1 : 0.05);
        }

        for (let i = 0; i < DEEP_DIM1; i++) {
          const g1 = dGradRaw1[i];
          gdb1[i] += g1;
          const gRow = gdw1[i];
          for (let j = 0; j < FEATURE_DIM; j++) gRow[j] += g1 * augX[j];
        }
      }

      deepStep += 1;
      const invB = 1 / bLen;
      const b1c = 1 - Math.pow(0.9, deepStep);
      const b2c = 1 - Math.pow(0.999, deepStep);

      const updateAdam = (
        params: Float64Array[],
        biases: Float64Array,
        gParams: Float64Array[],
        gBiases: Float64Array,
        mP: Float64Array[],
        vP: Float64Array[],
        mB: Float64Array,
        vB: Float64Array,
        wd: number
      ) => {
        for (let r = 0; r < params.length; r++) {
          const gb = gBiases[r] * invB;
          mB[r] = 0.9 * mB[r] + 0.1 * gb;
          vB[r] = 0.999 * vB[r] + 0.001 * gb * gb;
          biases[r] -= (lr * (mB[r] / b1c)) / (Math.sqrt(vB[r] / b2c) + 1e-8);

          const pRow = params[r];
          const gRow = gParams[r];
          const mRow = mP[r];
          const vRow = vP[r];
          for (let c = 0; c < pRow.length; c++) {
            const g = gRow[c] * invB + wd * pRow[c];
            mRow[c] = 0.9 * mRow[c] + 0.1 * g;
            vRow[c] = 0.999 * vRow[c] + 0.001 * g * g;
            pRow[c] -= (lr * (mRow[c] / b1c)) / (Math.sqrt(vRow[c] / b2c) + 1e-8);
          }
        }
      };

      updateAdam(dw1, db1, gdw1, gdb1, mdw1, vdw1, mdb1, vdb1, 0.0005);
      updateAdam(dw2, db2, gdw2, gdb2, mdw2, vdw2, mdb2, vdb2, 0.0004);
      updateAdam(dw3, db3, gdw3, gdb3, mdw3, vdw3, mdb3, vdb3, 0.0003);
    }
  }
  console.log(`[PlantDoc] Head 2 trained in ${((Date.now() - tHead2Start) / 1000).toFixed(1)}s`);

  // Compute hidden-space class centroids + multi-prototype sub-centroids
  const hiddenTrainVecs = trainX.map((x) => forwardMlpHidden(x, w1, b1, HIDDEN_DIM));
  const hiddenCentroids: number[][] = Array.from({ length: numClasses }, () => new Array(HIDDEN_DIM).fill(0));
  for (let i = 0; i < N; i++) {
    const h = hiddenTrainVecs[i];
    const c = trainY[i];
    for (let j = 0; j < HIDDEN_DIM; j++) hiddenCentroids[c][j] += h[j];
  }
  for (let c = 0; c < numClasses; c++) {
    let nSq = 0;
    for (let j = 0; j < HIDDEN_DIM; j++) nSq += hiddenCentroids[c][j] * hiddenCentroids[c][j];
    const inv = nSq > 1e-12 ? 1 / Math.sqrt(nSq) : 1;
    for (let j = 0; j < HIDDEN_DIM; j++) hiddenCentroids[c][j] *= inv;
  }
  const hiddenSubCentroids = computeKMeansSubCentroids(hiddenTrainVecs, trainY, numClasses, HIDDEN_DIM, 4, 202);

  // Evaluate strictly on unseen test split using Multi-Crop TTA averaging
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
        mlpOut[c] = zm * MLP_LOGIT_SCALE;
        hCosLogits[c] = hCos * 14;

        let zl = bias[c];
        let cos = 0;
        const wc = weights[c];
        const cc = centroids[c];
        for (let j = 0; j < FEATURE_DIM; j++) {
          zl += wc[j] * x[j];
          cos += cc[j] * x[j];
        }
        linLogits[c] = zl;
        cosLogits[c] = cos * 14;
      }

      const deepLogits = forwardDeepMlp(
        x,
        dw1,
        db1,
        dw2,
        db2,
        dw3,
        db3,
        DEEP_DIM1,
        DEEP_DIM2,
        numClasses,
        MLP_LOGIT_SCALE
      );

      const pMlp = softmax(mlpOut);
      const pDeep = softmax(deepLogits);
      const pHCos = softmax(hCosLogits);
      const pHSub = scoreSubCentroids(h, hiddenSubCentroids, 16);
      const pSub = scoreSubCentroids(x, subCentroids, 18);
      const pLin = softmax(linLogits);
      const pCos = softmax(cosLogits);

      for (let c = 0; c < numClasses; c++) {
        avgProbs[c] +=
          (0.36 * pMlp[c] +
            0.30 * pDeep[c] +
            0.12 * pHSub[c] +
            0.09 * pSub[c] +
            0.06 * pHCos[c] +
            0.04 * linProbsOrZero(pLin[c]) +
            0.03 * pCos[c]) /
          item.views.length;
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
    architectureVersion: 'species-classification-mlp-v3.0',
    trainingMethod:
      'microsoft/SpeciesClassification: Taxonomic KLDivLabelSmoothing + MixUp + BalancedClassSampler + 6-View Multi-Crop TTA + Dual Residual/Cosine MLPs (336-dim Lab*/LBP/GLCM/Lesion-Morphology) + K-Means Sub-Centroids',
    datasetName: 'PlantDoc-Dataset (pratikkayal/PlantDoc-Dataset)',
    datasetSource: 'https://github.com/pratikkayal/PlantDoc-Dataset.git',
    featureDim: FEATURE_DIM,
    hiddenDim: HIDDEN_DIM,
    mlpLogitScale: MLP_LOGIT_SCALE,
    classes,
    classMeta,
    scalerMean: mean,
    scalerStd: std,
    weights: weights.map((row) => row.map((v) => Number(v.toFixed(6)))),
    bias: bias.map((v) => Number(v.toFixed(6))),
    centroids: centroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    subCentroids,
    mlpW1: w1.map((row) => Array.from(row, (v) => Number(v.toFixed(6)))),
    mlpB1: Array.from(b1, (v) => Number(v.toFixed(6))),
    mlpW2: w2.map((row) => Array.from(row, (v) => Number(v.toFixed(6)))),
    mlpB2: Array.from(b2, (v) => Number(v.toFixed(6))),
    hiddenCentroids: hiddenCentroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    hiddenSubCentroids,
    deepDim1: DEEP_DIM1,
    deepDim2: DEEP_DIM2,
    deepW1: dw1.map((row) => Array.from(row, (v) => Number(v.toFixed(6)))),
    deepB1: Array.from(db1, (v) => Number(v.toFixed(6))),
    deepW2: dw2.map((row) => Array.from(row, (v) => Number(v.toFixed(6)))),
    deepB2: Array.from(db2, (v) => Number(v.toFixed(6))),
    deepW3: dw3.map((row) => Array.from(row, (v) => Number(v.toFixed(6)))),
    deepB3: Array.from(db3, (v) => Number(v.toFixed(6))),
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

function linProbsOrZero(v: number): number {
  return Number.isFinite(v) ? v : 0;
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
  const hasDeep = Boolean(
    model.deepW1 &&
      model.deepB1 &&
      model.deepW2 &&
      model.deepB2 &&
      model.deepW3 &&
      model.deepB3 &&
      model.deepDim1 &&
      model.deepDim2
  );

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
      cosLogits[c] = cos * 14;
    }

    const linProbs = softmax(linLogits);
    const cosProbs = softmax(cosLogits);

    if (hasMlp && model.mlpW1 && model.mlpB1 && model.mlpW2 && model.mlpB2) {
      const h = forwardMlpHidden(x, model.mlpW1, model.mlpB1, hiddenDim);
      const mlpScale = model.mlpLogitScale || 1;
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
        mlpLogits[c] = zm * mlpScale;
        hCosLogits[c] = hCos * 14;
      }
      const pMlp = softmax(mlpLogits);
      const pHCos = model.hiddenCentroids ? softmax(hCosLogits) : pMlp;

      if (hasDeep && model.subCentroids && model.hiddenSubCentroids) {
        const deepLogits = forwardDeepMlp(
          x,
          model.deepW1!,
          model.deepB1!,
          model.deepW2!,
          model.deepB2!,
          model.deepW3!,
          model.deepB3!,
          model.deepDim1!,
          model.deepDim2!,
          numClasses,
          mlpScale
        );
        const pDeep = softmax(deepLogits);
        const pHSub = scoreSubCentroids(h, model.hiddenSubCentroids, 16);
        const pSub = scoreSubCentroids(x, model.subCentroids, 18);
        for (let c = 0; c < numClasses; c++) {
          avgProbs[c] +=
            (0.36 * pMlp[c] +
              0.30 * pDeep[c] +
              0.12 * pHSub[c] +
              0.09 * pSub[c] +
              0.06 * pHCos[c] +
              0.04 * linProbs[c] +
              0.03 * cosProbs[c]) /
            views.length;
        }
      } else {
        for (let c = 0; c < numClasses; c++) {
          avgProbs[c] += (0.66 * pMlp[c] + 0.16 * pHCos[c] + 0.10 * linProbs[c] + 0.08 * cosProbs[c]) / views.length;
        }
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
