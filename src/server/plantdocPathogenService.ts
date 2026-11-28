import fs from 'node:fs';
import path from 'node:path';
import { extractPlantDocFeatures, loadPlantDocModel } from './plantdocModel.ts';

export type PathogenGroup = 'fungal_infection' | 'bacterial_infection' | 'healthy';

export interface PathogenClassMeta {
  folderName: string;
  crop: string;
  diseaseName: string;
  pathogenAgent: string;
  infectionType: PathogenGroup;
  earliestIndicators: string;
  favorableWeather: string;
}

/**
 * Specialized PlantDoc subset focused on fungal infections, bacterial infections,
 * and healthy leaf baselines (excluding purely viral/mite classes so fungal vs.
 * bacterial symptom differentiation stays sharp).
 */
export const PLANTDOC_PATHOGEN_CLASSES: Record<string, PathogenClassMeta> = {
  'Apple Scab Leaf': {
    folderName: 'Apple Scab Leaf',
    crop: 'Apple',
    diseaseName: 'Apple Scab',
    pathogenAgent: 'Venturia inaequalis (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Olive-green to dark velvety circular lesions on upper/lower leaf blade.',
    favorableWeather: 'Cool wet springs (16–24°C) with >9h leaf wetness.',
  },
  'Apple rust leaf': {
    folderName: 'Apple rust leaf',
    crop: 'Apple',
    diseaseName: 'Cedar Apple Rust',
    pathogenAgent: 'Gymnosporangium juniperi-virginianae (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Bright yellow-orange pinpoint spots expanding with dark pycnial centers.',
    favorableWeather: 'Warm spring rains (18–26°C) during bud/leaf expansion.',
  },
  'Bell_pepper leaf spot': {
    folderName: 'Bell_pepper leaf spot',
    crop: 'Bell Pepper',
    diseaseName: 'Bacterial Leaf Spot',
    pathogenAgent: 'Xanthomonas campestris pv. vesicatoria (Bacterial)',
    infectionType: 'bacterial_infection',
    earliestIndicators: 'Small water-soaked translucent spots turning dark brown-black with greasy margins.',
    favorableWeather: 'Warm humid weather (24–30°C) with splashing rain or overhead irrigation.',
  },
  'Corn Gray leaf spot': {
    folderName: 'Corn Gray leaf spot',
    crop: 'Maize (Corn)',
    diseaseName: 'Corn Gray Leaf Spot',
    pathogenAgent: 'Cercospora zeae-maydis (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Narrow tan-gray rectangular lesions bounded by parallel leaf veins.',
    favorableWeather: 'Extended warm humidity (>90% RH) and heavy morning dew.',
  },
  'Corn leaf blight': {
    folderName: 'Corn leaf blight',
    crop: 'Maize (Corn)',
    diseaseName: 'Northern Corn Leaf Blight',
    pathogenAgent: 'Exserohilum turcicum (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Elongated grayish-green cigar-shaped necrotic lesions along leaf blades.',
    favorableWeather: 'Moderate temperatures (18–27°C) with heavy dew periods.',
  },
  'Corn rust leaf': {
    folderName: 'Corn rust leaf',
    crop: 'Maize (Corn)',
    diseaseName: 'Common Corn Rust',
    pathogenAgent: 'Puccinia sorghi (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Cinnamon-brown powdery pustules erupting through both leaf surfaces.',
    favorableWeather: 'Cool nights (16–23°C) with >6h continuous surface moisture.',
  },
  'grape leaf black rot': {
    folderName: 'grape leaf black rot',
    crop: 'Grape',
    diseaseName: 'Grape Black Rot',
    pathogenAgent: 'Guignardia bidwellii (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Reddish-brown circular spots bordered by dark margins containing black pycnidia.',
    favorableWeather: 'Warm wet weather (20–27°C) and prolonged rain.',
  },
  'Potato leaf early blight': {
    folderName: 'Potato leaf early blight',
    crop: 'Potato',
    diseaseName: 'Potato Early Blight',
    pathogenAgent: 'Alternaria solani (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Dark brown lesions with concentric target-board rings and yellow chlorotic halo.',
    favorableWeather: 'Alternating wet/dry periods (24–29°C) on lower older foliage.',
  },
  'Potato leaf late blight': {
    folderName: 'Potato leaf late blight',
    crop: 'Potato',
    diseaseName: 'Potato Late Blight',
    pathogenAgent: 'Phytophthora infestans (Oomycete/Fungal-like)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Pale green water-soaked blotches rapidly turning dark necrotic with white underside ring.',
    favorableWeather: 'Cool wet weather (12–22°C) with >=90% RH.',
  },
  'Squash Powdery mildew leaf': {
    folderName: 'Squash Powdery mildew leaf',
    crop: 'Cucumber / Gourds',
    diseaseName: 'Powdery Mildew',
    pathogenAgent: 'Podosphaera xanthii (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Circular talcum-white powdery fungal colonies on upper/lower leaf faces.',
    favorableWeather: 'High canopy humidity with dry leaf surfaces (22–30°C).',
  },
  'Tomato Early blight leaf': {
    folderName: 'Tomato Early blight leaf',
    crop: 'Tomato',
    diseaseName: 'Tomato Early Blight',
    pathogenAgent: 'Alternaria solani (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Dark concentric target-ring spots with yellow halo starting on lower leaves.',
    favorableWeather: 'Warm humid spells (24–30°C) with morning dew or splash.',
  },
  'Tomato leaf bacterial spot': {
    folderName: 'Tomato leaf bacterial spot',
    crop: 'Tomato',
    diseaseName: 'Tomato Bacterial Leaf Spot',
    pathogenAgent: 'Xanthomonas spp. (Bacterial)',
    infectionType: 'bacterial_infection',
    earliestIndicators: 'Small greasy water-soaked specks (<3mm) turning dark brown with faint yellow halo.',
    favorableWeather: 'Warm wet rainstorms (24–30°C) dispersing bacteria via splash.',
  },
  'Tomato leaf late blight': {
    folderName: 'Tomato leaf late blight',
    crop: 'Tomato',
    diseaseName: 'Tomato Late Blight',
    pathogenAgent: 'Phytophthora infestans (Oomycete/Fungal-like)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Irregular dark water-soaked patches spreading from leaf margins with pale fuzz underneath.',
    favorableWeather: 'Cool rainy/foggy weather (12–22°C, RH >=88%).',
  },
  'Tomato mold leaf': {
    folderName: 'Tomato mold leaf',
    crop: 'Tomato',
    diseaseName: 'Tomato Leaf Mold',
    pathogenAgent: 'Passalora fulva (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Pale yellow spots on upper surface with olive-gray velvety mold directly underneath.',
    favorableWeather: 'High humidity (>85% RH) inside dense canopies or polyhouses.',
  },
  'Tomato Septoria leaf spot': {
    folderName: 'Tomato Septoria leaf spot',
    crop: 'Tomato',
    diseaseName: 'Tomato Septoria Leaf Spot',
    pathogenAgent: 'Septoria lycopersici (Fungal)',
    infectionType: 'fungal_infection',
    earliestIndicators: 'Numerous tiny circular spots with light gray centers and dark brown borders.',
    favorableWeather: 'Extended warm wet weather (20–25°C) with lower-leaf splash.',
  },
  'Apple leaf': {
    folderName: 'Apple leaf',
    crop: 'Apple',
    diseaseName: 'Healthy Apple Leaf',
    pathogenAgent: 'None (Healthy Tissue)',
    infectionType: 'healthy',
    earliestIndicators: 'Uniform green lamina without lesions or water-soaking.',
    favorableWeather: 'Normal growth baseline.',
  },
  'Bell_pepper leaf': {
    folderName: 'Bell_pepper leaf',
    crop: 'Bell Pepper',
    diseaseName: 'Healthy Bell Pepper Leaf',
    pathogenAgent: 'None (Healthy Tissue)',
    infectionType: 'healthy',
    earliestIndicators: 'Smooth glossy dark green leaf without greasy bacterial specks.',
    favorableWeather: 'Normal growth baseline.',
  },
  'Cherry leaf': {
    folderName: 'Cherry leaf',
    crop: 'Cherry',
    diseaseName: 'Healthy Cherry Leaf',
    pathogenAgent: 'None (Healthy Tissue)',
    infectionType: 'healthy',
    earliestIndicators: 'Intact green foliage free of necrotic spots.',
    favorableWeather: 'Normal growth baseline.',
  },
  'grape leaf': {
    folderName: 'grape leaf',
    crop: 'Grape',
    diseaseName: 'Healthy Grape Leaf',
    pathogenAgent: 'None (Healthy Tissue)',
    infectionType: 'healthy',
    earliestIndicators: 'Clean green palmate leaf free of rot margins.',
    favorableWeather: 'Normal growth baseline.',
  },
  'Peach leaf': {
    folderName: 'Peach leaf',
    crop: 'Peach',
    diseaseName: 'Healthy Peach Leaf',
    pathogenAgent: 'None (Healthy Tissue)',
    infectionType: 'healthy',
    earliestIndicators: 'Uniform healthy foliage without chlorotic lesions.',
    favorableWeather: 'Normal growth baseline.',
  },
  'Strawberry leaf': {
    folderName: 'Strawberry leaf',
    crop: 'Strawberry',
    diseaseName: 'Healthy Strawberry Leaf',
    pathogenAgent: 'None (Healthy Tissue)',
    infectionType: 'healthy',
    earliestIndicators: 'Vibrant green trifoliate leaves without leaf blight.',
    favorableWeather: 'Normal growth baseline.',
  },
  'Tomato leaf': {
    folderName: 'Tomato leaf',
    crop: 'Tomato',
    diseaseName: 'Healthy Tomato Leaf',
    pathogenAgent: 'None (Healthy Tissue)',
    infectionType: 'healthy',
    earliestIndicators: 'Uniform green compound leaflets with crisp serrated edges.',
    favorableWeather: 'Normal growth baseline.',
  },
};

export interface PathogenArtifact {
  modelVersion: string;
  datasetName: string;
  datasetSource: string;
  specialization: string;
  featureDim: number;
  classes: string[];
  classMeta: PathogenClassMeta[];
  groupNames: PathogenGroup[];
  scalerMean: number[];
  scalerStd: number[];
  // Fine-grained pathogen linear + centroid head
  weights: number[][];
  bias: number[];
  centroids: number[][];
  // Specialized 3-way coarse pathogen group head (fungal_infection vs bacterial_infection vs healthy)
  groupWeights: number[][];
  groupBias: number[];
  groupCentroids: number[][];
  trainSampleCount: number;
  testSampleCount: number;
  groupCounts: {
    train: Record<PathogenGroup, number>;
    test: Record<PathogenGroup, number>;
  };
  evaluation: {
    groupAccuracy: number;
    top1Accuracy: number;
    top3Accuracy: number;
    fungalDetectionAccuracy: number;
    bacterialDetectionAccuracy: number;
    healthyDetectionAccuracy: number;
    perClassMetrics: Array<{
      className: string;
      infectionType: PathogenGroup;
      trainCount: number;
      testCount: number;
      testTop1Hits: number;
      testTop3Hits: number;
    }>;
  };
  trainedAt: string;
}

export interface PathogenClassificationMatch {
  className: string;
  diseaseName: string;
  crop: string;
  pathogenAgent: string;
  infectionType: PathogenGroup;
  earliestIndicators: string;
  favorableWeather: string;
  probability: number;
  probabilityPct: number;
}

export interface PathogenClassificationResult {
  modelVersion: string;
  predictedGroup: PathogenGroup;
  groupProbabilities: {
    fungalPct: number;
    bacterialPct: number;
    healthyPct: number;
  };
  topPathogen: PathogenClassificationMatch;
  topMatches: PathogenClassificationMatch[];
  cropFilteredMatches: PathogenClassificationMatch[];
  evaluatedGroupAccuracyPct: number;
  evaluatedTop3Pct: number;
  trainSamples: number;
}

const FEATURE_DIM = 170;
const GROUP_NAMES: PathogenGroup[] = ['fungal_infection', 'bacterial_infection', 'healthy'];
const PATHOGEN_MODEL_FILE = path.resolve(process.cwd(), 'data', 'plantdoc-pathogen-model.json');
let cachedPathogenArtifact: PathogenArtifact | null = null;

function standardizeAndNormalize(raw: Float64Array, mean: number[], std: number[]): Float64Array {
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

function trainAdamLinearHead(params: {
  X: Float64Array[];
  Y: number[];
  numClasses: number;
  classWeights: number[];
  epochs: number;
  baseLr: number;
  l2Reg: number;
}) {
  const { X, Y, numClasses, classWeights, epochs, baseLr, l2Reg } = params;
  const N = X.length;

  const centroids: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  for (let i = 0; i < N; i++) {
    const c = Y[i];
    const x = X[i];
    for (let j = 0; j < FEATURE_DIM; j++) centroids[c][j] += x[j];
  }
  for (let c = 0; c < numClasses; c++) {
    let nSq = 0;
    for (let j = 0; j < FEATURE_DIM; j++) nSq += centroids[c][j] * centroids[c][j];
    const inv = nSq > 1e-12 ? 1 / Math.sqrt(nSq) : 1;
    for (let j = 0; j < FEATURE_DIM; j++) centroids[c][j] *= inv;
  }

  const weights: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const bias = new Array<number>(numClasses).fill(0);
  const mW: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const vW: number[][] = Array.from({ length: numClasses }, () => new Array(FEATURE_DIM).fill(0));
  const mB = new Array<number>(numClasses).fill(0);
  const vB = new Array<number>(numClasses).fill(0);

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
      const x = X[i];
      const y = Y[i];
      const sw = classWeights[y] ?? 1;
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
        for (let j = 0; j < FEATURE_DIM; j++) gwc[j] += diff * x[j];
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

  return { weights, bias, centroids };
}

function collectPathogenSplit(splitDir: string, classes: string[]) {
  const entries: Array<{ filePath: string; classIdx: number; groupIdx: number }> = [];
  for (let ci = 0; ci < classes.length; ci++) {
    const cls = classes[ci];
    const meta = PLANTDOC_PATHOGEN_CLASSES[cls];
    const dir = path.join(splitDir, cls);
    if (!meta || !fs.existsSync(dir)) continue;
    const groupIdx = GROUP_NAMES.indexOf(meta.infectionType);
    for (const f of fs.readdirSync(dir)) {
      if (/\.(jpe?g|png|webp)$/i.test(f)) {
        entries.push({ filePath: path.join(dir, f), classIdx: ci, groupIdx });
      }
    }
  }
  return entries;
}

export function inspectPlantDocPathogenDataset(datasetRoot?: string) {
  const rootDir = datasetRoot || path.resolve(process.cwd(), 'data', 'plantdoc-dataset');
  const trainDir = path.join(rootDir, 'train');
  const testDir = path.join(rootDir, 'test');
  const exists = fs.existsSync(trainDir) && fs.existsSync(testDir);
  if (!exists) {
    return {
      datasetPresent: false,
      rootDir,
      classes: Object.keys(PLANTDOC_PATHOGEN_CLASSES),
      trainCountsByGroup: { fungal_infection: 0, bacterial_infection: 0, healthy: 0 },
      testCountsByGroup: { fungal_infection: 0, bacterial_infection: 0, healthy: 0 },
    };
  }

  const classes = Object.keys(PLANTDOC_PATHOGEN_CLASSES).filter((c) => fs.existsSync(path.join(trainDir, c)));
  const trainEntries = collectPathogenSplit(trainDir, classes);
  const testEntries = collectPathogenSplit(testDir, classes);

  const countGroups = (rows: typeof trainEntries) => {
    const counts: Record<PathogenGroup, number> = { fungal_infection: 0, bacterial_infection: 0, healthy: 0 };
    for (const r of rows) counts[GROUP_NAMES[r.groupIdx]] += 1;
    return counts;
  };

  return {
    datasetPresent: true,
    rootDir,
    classes,
    trainTotal: trainEntries.length,
    testTotal: testEntries.length,
    trainCountsByGroup: countGroups(trainEntries),
    testCountsByGroup: countGroups(testEntries),
  };
}

export async function trainPathogenClassificationModel(datasetRoot?: string): Promise<PathogenArtifact> {
  const rootDir = datasetRoot || path.resolve(process.cwd(), 'data', 'plantdoc-dataset');
  const trainDir = path.join(rootDir, 'train');
  const testDir = path.join(rootDir, 'test');
  if (!fs.existsSync(trainDir) || !fs.existsSync(testDir)) {
    throw new Error(`PlantDoc dataset directories not found at ${rootDir}`);
  }

  const classes = Object.keys(PLANTDOC_PATHOGEN_CLASSES)
    .filter((c) => fs.existsSync(path.join(trainDir, c)) && fs.statSync(path.join(trainDir, c)).isDirectory())
    .sort();
  const numClasses = classes.length;
  const classMeta = classes.map((c) => PLANTDOC_PATHOGEN_CLASSES[c]);

  const trainEntries = collectPathogenSplit(trainDir, classes);
  const testEntries = collectPathogenSplit(testDir, classes);

  const trainRaw: Array<{ x: Float64Array; y: number; g: number }> = [];
  const trainClassCounts = new Array<number>(numClasses).fill(0);
  const trainGroupCounts: Record<PathogenGroup, number> = { fungal_infection: 0, bacterial_infection: 0, healthy: 0 };

  for (const item of trainEntries) {
    try {
      const x = await extractPlantDocFeatures(item.filePath);
      trainRaw.push({ x, y: item.classIdx, g: item.groupIdx });
      trainClassCounts[item.classIdx] += 1;
      trainGroupCounts[GROUP_NAMES[item.groupIdx]] += 1;
    } catch {
      // Skip unreadable file cleanly
    }
  }

  const testRaw: Array<{ x: Float64Array; y: number; g: number }> = [];
  const testGroupCounts: Record<PathogenGroup, number> = { fungal_infection: 0, bacterial_infection: 0, healthy: 0 };
  for (const item of testEntries) {
    try {
      const x = await extractPlantDocFeatures(item.filePath);
      testRaw.push({ x, y: item.classIdx, g: item.groupIdx });
      testGroupCounts[GROUP_NAMES[item.groupIdx]] += 1;
    } catch {
      // Skip unreadable file cleanly
    }
  }

  const N = trainRaw.length;
  if (N === 0) throw new Error('No readable training images found for fungal/bacterial classification.');

  // Fit z-score scaler strictly on training split
  const mean = new Array<number>(FEATURE_DIM).fill(0);
  const std = new Array<number>(FEATURE_DIM).fill(0);
  for (const s of trainRaw) for (let j = 0; j < FEATURE_DIM; j++) mean[j] += s.x[j];
  for (let j = 0; j < FEATURE_DIM; j++) mean[j] /= N;
  for (const s of trainRaw) {
    for (let j = 0; j < FEATURE_DIM; j++) {
      const d = s.x[j] - mean[j];
      std[j] += d * d;
    }
  }
  for (let j = 0; j < FEATURE_DIM; j++) {
    std[j] = Math.sqrt(std[j] / N);
    if (std[j] < 1e-6) std[j] = 1;
  }

  const trainX = trainRaw.map((s) => standardizeAndNormalize(s.x, mean, std));
  const trainY = trainRaw.map((s) => s.y);
  const trainG = trainRaw.map((s) => s.g);
  const testX = testRaw.map((s) => standardizeAndNormalize(s.x, mean, std));
  const testY = testRaw.map((s) => s.y);
  const testG = testRaw.map((s) => s.g);

  const avgClassCnt = N / numClasses;
  const fineClassWeights = trainClassCounts.map((cnt) =>
    cnt > 0 ? Math.min(3.5, Math.max(0.5, Math.pow(avgClassCnt / cnt, 0.65))) : 1
  );

  const avgGroupCnt = N / 3;
  const groupCountsArr = GROUP_NAMES.map((gn) => trainGroupCounts[gn]);
  const coarseGroupWeights = groupCountsArr.map((cnt) =>
    cnt > 0 ? Math.min(4.5, Math.max(0.55, Math.pow(avgGroupCnt / cnt, 0.75))) : 1
  );

  // Train specialized fine-grained pathogen head + coarse 3-group infection head
  const fineHead = trainAdamLinearHead({
    X: trainX,
    Y: trainY,
    numClasses,
    classWeights: fineClassWeights,
    epochs: 220,
    baseLr: 0.08,
    l2Reg: 0.001,
  });

  const groupHead = trainAdamLinearHead({
    X: trainX,
    Y: trainG,
    numClasses: 3,
    classWeights: coarseGroupWeights,
    epochs: 220,
    baseLr: 0.08,
    l2Reg: 0.001,
  });

  // Strict held-out evaluation on unseen test split
  let top1Hits = 0;
  let top3Hits = 0;
  let groupHits = 0;
  let fungalHits = 0;
  let fungalTotal = 0;
  let bacterialHits = 0;
  let bacterialTotal = 0;
  let healthyHits = 0;
  let healthyTotal = 0;

  const perClassStats = classes.map((cls, ci) => ({
    className: cls,
    infectionType: classMeta[ci].infectionType,
    trainCount: trainClassCounts[ci],
    testCount: 0,
    testTop1Hits: 0,
    testTop3Hits: 0,
  }));

  for (let i = 0; i < testX.length; i++) {
    const x = testX[i];
    const y = testY[i];
    const g = testG[i];
    perClassStats[y].testCount += 1;

    // Fine-grained score
    const linLogits = new Float64Array(numClasses);
    const cosLogits = new Float64Array(numClasses);
    for (let c = 0; c < numClasses; c++) {
      let z = fineHead.bias[c];
      let cos = 0;
      const wc = fineHead.weights[c];
      const cc = fineHead.centroids[c];
      for (let j = 0; j < FEATURE_DIM; j++) {
        z += wc[j] * x[j];
        cos += cc[j] * x[j];
      }
      linLogits[c] = z;
      cosLogits[c] = cos * 12;
    }
    const linProbs = softmax(linLogits);
    const cosProbs = softmax(cosLogits);

    // Coarse 3-group infection score
    const gLin = new Float64Array(3);
    const gCos = new Float64Array(3);
    for (let gc = 0; gc < 3; gc++) {
      let z = groupHead.bias[gc];
      let cos = 0;
      const wc = groupHead.weights[gc];
      const cc = groupHead.centroids[gc];
      for (let j = 0; j < FEATURE_DIM; j++) {
        z += wc[j] * x[j];
        cos += cc[j] * x[j];
      }
      gLin[gc] = z;
      gCos[gc] = cos * 10;
    }
    const gLinP = softmax(gLin);
    const gCosP = softmax(gCos);
    const groupProbs = [0, 1, 2].map((gc) => 0.82 * gLinP[gc] + 0.18 * gCosP[gc]);
    const predGroupIdx = groupProbs.indexOf(Math.max(...groupProbs));

    if (predGroupIdx === g) groupHits += 1;
    if (GROUP_NAMES[g] === 'fungal_infection') {
      fungalTotal += 1;
      if (predGroupIdx === g) fungalHits += 1;
    } else if (GROUP_NAMES[g] === 'bacterial_infection') {
      bacterialTotal += 1;
      if (predGroupIdx === g) bacterialHits += 1;
    } else {
      healthyTotal += 1;
      if (predGroupIdx === g) healthyHits += 1;
    }

    const ranked = classes
      .map((_, c) => {
        const fineP = 0.82 * linProbs[c] + 0.18 * cosProbs[c];
        const gIdx = GROUP_NAMES.indexOf(classMeta[c].infectionType);
        return { c, p: 0.78 * fineP + 0.22 * groupProbs[gIdx] };
      })
      .sort((a, b) => b.p - a.p);

    if (ranked[0].c === y) {
      top1Hits += 1;
      perClassStats[y].testTop1Hits += 1;
    }
    if (ranked.slice(0, 3).some((r) => r.c === y)) {
      top3Hits += 1;
      perClassStats[y].testTop3Hits += 1;
    }
  }

  const testN = Math.max(1, testX.length);
  const artifact: PathogenArtifact = {
    modelVersion: 'bloomguard-pathogen-fungal-bacterial-v1.0',
    datasetName: 'PlantDoc Fungal & Bacterial Specialized Subset',
    datasetSource: 'https://github.com/pratikkayal/PlantDoc-Dataset.git',
    specialization: 'Fungal Infections vs. Bacterial Infections vs. Healthy Foliage Baseline',
    featureDim: FEATURE_DIM,
    classes,
    classMeta,
    groupNames: GROUP_NAMES,
    scalerMean: mean,
    scalerStd: std,
    weights: fineHead.weights.map((row) => row.map((v) => Number(v.toFixed(6)))),
    bias: fineHead.bias.map((v) => Number(v.toFixed(6))),
    centroids: fineHead.centroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    groupWeights: groupHead.weights.map((row) => row.map((v) => Number(v.toFixed(6)))),
    groupBias: groupHead.bias.map((v) => Number(v.toFixed(6))),
    groupCentroids: groupHead.centroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    trainSampleCount: N,
    testSampleCount: testX.length,
    groupCounts: {
      train: trainGroupCounts,
      test: testGroupCounts,
    },
    evaluation: {
      groupAccuracy: Number((groupHits / testN).toFixed(4)),
      top1Accuracy: Number((top1Hits / testN).toFixed(4)),
      top3Accuracy: Number((top3Hits / testN).toFixed(4)),
      fungalDetectionAccuracy: Number((fungalHits / Math.max(1, fungalTotal)).toFixed(4)),
      bacterialDetectionAccuracy: Number((bacterialHits / Math.max(1, bacterialTotal)).toFixed(4)),
      healthyDetectionAccuracy: Number((healthyHits / Math.max(1, healthyTotal)).toFixed(4)),
      perClassMetrics: perClassStats,
    },
    trainedAt: new Date().toISOString(),
  };

  fs.mkdirSync(path.dirname(PATHOGEN_MODEL_FILE), { recursive: true });
  fs.writeFileSync(PATHOGEN_MODEL_FILE, JSON.stringify(artifact));
  cachedPathogenArtifact = artifact;
  return artifact;
}

export function loadPathogenModel(): PathogenArtifact | null {
  if (cachedPathogenArtifact) return cachedPathogenArtifact;
  try {
    if (!fs.existsSync(PATHOGEN_MODEL_FILE)) return null;
    const raw = fs.readFileSync(PATHOGEN_MODEL_FILE, 'utf8');
    cachedPathogenArtifact = JSON.parse(raw) as PathogenArtifact;
    return cachedPathogenArtifact;
  } catch {
    return null;
  }
}

export async function classifyFungalBacterialFromBuffer(params: {
  imageBuffer: Buffer;
  cropHint?: string;
}): Promise<PathogenClassificationResult | null> {
  const model = loadPathogenModel();
  if (!model) {
    // Graceful check if only general PlantDoc artifact exists
    void loadPlantDocModel();
    return null;
  }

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

  const gLin = new Float64Array(3);
  const gCos = new Float64Array(3);
  for (let gc = 0; gc < 3; gc++) {
    let z = model.groupBias[gc];
    let cos = 0;
    const wc = model.groupWeights[gc];
    const cc = model.groupCentroids[gc];
    for (let j = 0; j < model.featureDim; j++) {
      z += wc[j] * x[j];
      cos += cc[j] * x[j];
    }
    gLin[gc] = z;
    gCos[gc] = cos * 10;
  }
  const gLinP = softmax(gLin);
  const gCosP = softmax(gCos);
  const groupProbs = [0, 1, 2].map((gc) => 0.82 * gLinP[gc] + 0.18 * gCosP[gc]);
  const gSum = groupProbs.reduce((a, b) => a + b, 0) || 1;
  const normGroup = groupProbs.map((v) => v / gSum);
  const bestGroupIdx = normGroup.indexOf(Math.max(...normGroup));

  const rankedAll: PathogenClassificationMatch[] = model.classes
    .map((cls, c) => {
      const meta = model.classMeta[c];
      const fineP = 0.82 * linProbs[c] + 0.18 * cosProbs[c];
      const gIdx = GROUP_NAMES.indexOf(meta.infectionType);
      const blended = 0.78 * fineP + 0.22 * normGroup[gIdx];
      return {
        className: cls,
        diseaseName: meta.diseaseName,
        crop: meta.crop,
        pathogenAgent: meta.pathogenAgent,
        infectionType: meta.infectionType,
        earliestIndicators: meta.earliestIndicators,
        favorableWeather: meta.favorableWeather,
        probability: Number(blended.toFixed(4)),
        probabilityPct: Math.max(1, Math.round(blended * 100)),
      };
    })
    .sort((a, b) => b.probability - a.probability);

  const hintLower = String(params.cropHint || '').trim().toLowerCase();
  const cropFiltered = hintLower
    ? rankedAll.filter(
        (m) =>
          m.crop.toLowerCase() === hintLower ||
          m.crop.toLowerCase().includes(hintLower) ||
          hintLower.includes(m.crop.toLowerCase())
      )
    : [];

  return {
    modelVersion: model.modelVersion,
    predictedGroup: GROUP_NAMES[bestGroupIdx],
    groupProbabilities: {
      fungalPct: Math.round(normGroup[0] * 100),
      bacterialPct: Math.round(normGroup[1] * 100),
      healthyPct: Math.round(normGroup[2] * 100),
    },
    topPathogen: rankedAll[0],
    topMatches: rankedAll.slice(0, 4),
    cropFilteredMatches: cropFiltered.slice(0, 3),
    evaluatedGroupAccuracyPct: Math.round(model.evaluation.groupAccuracy * 1000) / 10,
    evaluatedTop3Pct: Math.round(model.evaluation.top3Accuracy * 1000) / 10,
    trainSamples: model.trainSampleCount,
  };
}
