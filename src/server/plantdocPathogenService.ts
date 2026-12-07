import fs from 'node:fs';
import path from 'node:path';
import {
  extractPlantDocMultiViewFeatures,
  loadPlantDocModel,
} from './plantdocModel.ts';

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

export interface PathogenArtifact {
  modelVersion: string;
  architectureVersion?: string;
  trainingMethod?: string;
  datasetName: string;
  datasetSource: string;
  specialization: string;
  featureDim: number;
  hiddenDim?: number;
  groupHiddenDim?: number;
  mlpLogitScale?: number;
  classes: string[];
  classMeta: PathogenClassMeta[];
  groupNames: PathogenGroup[];
  scalerMean: number[];
  scalerStd: number[];
  // Fine-grained pathogen linear + centroid + MLP heads
  weights: number[][];
  bias: number[];
  centroids: number[][];
  subCentroids?: number[][][];
  mlpW1?: number[][];
  mlpB1?: number[];
  mlpW2?: number[][];
  mlpB2?: number[];
  hiddenCentroids?: number[][];
  hiddenSubCentroids?: number[][][];
  deepDim1?: number;
  deepDim2?: number;
  deepW1?: number[][];
  deepB1?: number[];
  deepW2?: number[][];
  deepB2?: number[];
  deepW3?: number[][];
  deepB3?: number[];
  // Specialized 3-way coarse pathogen group head (fungal_infection vs bacterial_infection vs healthy)
  groupWeights: number[][];
  groupBias: number[];
  groupCentroids: number[][];
  groupSubCentroids?: number[][][];
  groupMlpW1?: number[][];
  groupMlpB1?: number[];
  groupMlpW2?: number[][];
  groupMlpB2?: number[];
  groupHiddenCentroids?: number[][];
  groupHiddenSubCentroids?: number[][][];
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
    macroPrecision?: number;
    macroRecall?: number;
    macroF1?: number;
    zeroPredictionClasses?: string[];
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

const FEATURE_DIM = 336;
const GROUP_NAMES: PathogenGroup[] = ['fungal_infection', 'bacterial_infection', 'healthy'];
const PATHOGEN_MODEL_FILE = path.resolve(process.cwd(), 'data', 'plantdoc-pathogen-model.json');
let cachedPathogenArtifact: PathogenArtifact | null = null;

function standardizeAndNormalize(raw: Float64Array, mean: number[], std: number[]): Float64Array {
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

function buildPathogenSmoothTargets(classMeta: PathogenClassMeta[], labelSmoothing = 0.05): number[][] {
  const C = classMeta.length;
  const targets: number[][] = Array.from({ length: C }, () => new Array(C).fill(0));
  for (let y = 0; y < C; y++) {
    const weights = new Array<number>(C).fill(0);
    const metaY = classMeta[y];
    const famY = CROP_TO_FAMILY[metaY.crop] || '';
    for (let c = 0; c < C; c++) {
      if (c === y) continue;
      const metaC = classMeta[c];
      // Strictly never leak target probability mass across fungal <-> bacterial <-> healthy boundaries
      if (metaC.infectionType !== metaY.infectionType) {
        weights[c] = 0;
        continue;
      }
      const famC = CROP_TO_FAMILY[metaC.crop] || '';
      if (metaC.crop === metaY.crop) {
        weights[c] = 3.0;
      } else if (famY && famY === famC) {
        weights[c] = 2.0;
      } else {
        weights[c] = 1.0;
      }
    }
    const wSum = weights.reduce((a, b) => a + b, 0);
    for (let c = 0; c < C; c++) {
      if (wSum <= 0) {
        targets[y][c] = c === y ? 1 : 0;
      } else {
        targets[y][c] = c === y ? 1 - labelSmoothing : (labelSmoothing * weights[c]) / wSum;
      }
    }
  }
  return targets;
}

function buildUniformSmoothTargets(numClasses: number, labelSmoothing = 0.04): number[][] {
  const offDiag = numClasses > 1 ? labelSmoothing / (numClasses - 1) : 0;
  return Array.from({ length: numClasses }, (_, y) =>
    Array.from({ length: numClasses }, (__, c) => (c === y ? 1 - labelSmoothing : offDiag))
  );
}

function computeCentroids(X: Float64Array[], Y: number[], numClasses: number, dim: number): number[][] {
  const centroids: number[][] = Array.from({ length: numClasses }, () => new Array(dim).fill(0));
  for (let i = 0; i < X.length; i++) {
    const c = Y[i];
    const x = X[i];
    for (let j = 0; j < dim; j++) centroids[c][j] += x[j];
  }
  for (let c = 0; c < numClasses; c++) {
    let nSq = 0;
    for (let j = 0; j < dim; j++) nSq += centroids[c][j] * centroids[c][j];
    const inv = nSq > 1e-12 ? 1 / Math.sqrt(nSq) : 1;
    for (let j = 0; j < dim; j++) centroids[c][j] *= inv;
  }
  return centroids;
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

function trainAdamLinearHead(params: {
  X: Float64Array[];
  Y: number[];
  numClasses: number;
  classWeights: number[];
  smoothTargets: number[][];
  epochs: number;
  baseLr: number;
  l2Reg: number;
}) {
  const { X, Y, numClasses, classWeights, smoothTargets, epochs, baseLr, l2Reg } = params;
  const N = X.length;
  const centroids = computeCentroids(X, Y, numClasses, FEATURE_DIM);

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
      const tgt = smoothTargets[y];
      for (let c = 0; c < numClasses; c++) {
        const diff = (probs[c] - tgt[c]) * sw;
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

function trainBalancedMlpHead(params: {
  X: Float64Array[];
  Y: number[];
  numClasses: number;
  hiddenDim: number;
  smoothTargets: number[][];
  epochs: number;
  samplesPerClassPerEpoch: number;
  batchSize: number;
  baseLr: number;
  wd1: number;
  wd2: number;
  mixUpProb?: number;
  subCentroidK?: number;
  seed: number;
}) {
  const {
    X,
    Y,
    numClasses,
    hiddenDim,
    smoothTargets,
    epochs,
    samplesPerClassPerEpoch,
    batchSize,
    baseLr,
    wd1,
    wd2,
    mixUpProb = 0.35,
    subCentroidK = 4,
    seed,
  } = params;

  const classSampleIndices: number[][] = Array.from({ length: numClasses }, () => []);
  for (let i = 0; i < X.length; i++) {
    classSampleIndices[Y[i]].push(i);
  }

  const rng = deterministicMulberry32(seed);
  const scale1 = Math.sqrt(2 / FEATURE_DIM);
  const w1 = Array.from({ length: hiddenDim }, () => {
    const r = new Float64Array(FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) r[j] = (rng() * 2 - 1) * scale1;
    return r;
  });
  const b1 = new Float64Array(hiddenDim);
  const scale2 = Math.sqrt(2 / hiddenDim);
  const w2 = Array.from({ length: numClasses }, () => {
    const r = new Float64Array(hiddenDim);
    for (let j = 0; j < hiddenDim; j++) r[j] = (rng() * 2 - 1) * scale2;
    return r;
  });
  const b2 = new Float64Array(numClasses);

  const mw1 = Array.from({ length: hiddenDim }, () => new Float64Array(FEATURE_DIM));
  const vw1 = Array.from({ length: hiddenDim }, () => new Float64Array(FEATURE_DIM));
  const mb1 = new Float64Array(hiddenDim);
  const vb1 = new Float64Array(hiddenDim);
  const mw2 = Array.from({ length: numClasses }, () => new Float64Array(hiddenDim));
  const vw2 = Array.from({ length: numClasses }, () => new Float64Array(hiddenDim));
  const mb2 = new Float64Array(numClasses);
  const vb2 = new Float64Array(numClasses);

  const gw1 = Array.from({ length: hiddenDim }, () => new Float64Array(FEATURE_DIM));
  const gb1 = new Float64Array(hiddenDim);
  const gw2 = Array.from({ length: numClasses }, () => new Float64Array(hiddenDim));
  const gb2 = new Float64Array(numClasses);

  const augX = new Float64Array(FEATURE_DIM);
  const mixTgt = new Float64Array(numClasses);
  const preH = new Float64Array(hiddenDim);
  const rawH = new Float64Array(hiddenDim);
  const normH = new Float64Array(hiddenDim);
  const mlpLogits = new Float64Array(numClasses);
  const dNormH = new Float64Array(hiddenDim);
  const dRawH = new Float64Array(hiddenDim);
  const logitScale = 6.0;
  const dropoutMasks = Array.from({ length: 128 }, () => {
    const m = new Float64Array(FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) m[j] = rng() < 0.10 ? 0 : 1.111;
    return m;
  });

  let adamStep = 0;

  for (let ep = 1; ep <= epochs; ep++) {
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
      ep <= 6
        ? ep / 6
        : 0.10 + 0.90 * (0.5 * (1 + Math.cos((Math.PI * (ep - 6)) / Math.max(1, epochs - 6))));
    const lr = baseLr * lrFactor;

    for (let start = 0; start < epochIndices.length; start += batchSize) {
      const end = Math.min(epochIndices.length, start + batchSize);
      const bLen = end - start;
      if (bLen === 0) continue;

      for (let i = 0; i < hiddenDim; i++) {
        gb1[i] = 0;
        gw1[i].fill(0);
      }
      for (let c = 0; c < numClasses; c++) {
        gb2[c] = 0;
        gw2[c].fill(0);
      }

      for (let bi = start; bi < end; bi++) {
        const sampleIdx = epochIndices[bi];
        const rawSampleX = X[sampleIdx];
        const tgt1 = smoothTargets[Y[sampleIdx]];

        const doMix = rng() < mixUpProb;
        const mixPartner = doMix ? epochIndices[Math.floor(rng() * epochIndices.length)] : sampleIdx;
        const rawPartnerX = X[mixPartner];
        const tgt2 = smoothTargets[Y[mixPartner]];
        const alpha = doMix ? 0.65 + rng() * 0.30 : 1.0;

        for (let c = 0; c < numClasses; c++) {
          mixTgt[c] = doMix ? alpha * tgt1[c] + (1 - alpha) * tgt2[c] : tgt1[c];
        }

        const dm = dropoutMasks[(bi + ep * 13) & 127];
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
        for (let i = 0; i < hiddenDim; i++) {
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
        for (let i = 0; i < hiddenDim; i++) normH[i] = rawH[i] * invNorm;

        for (let c = 0; c < numClasses; c++) {
          let z = b2[c];
          const w2c = w2[c];
          for (let i = 0; i < hiddenDim; i++) z += w2c[i] * normH[i];
          mlpLogits[c] = z * logitScale;
        }

        const probs = softmax(mlpLogits);

        dNormH.fill(0);
        for (let c = 0; c < numClasses; c++) {
          const dLogit = (probs[c] - mixTgt[c]) * logitScale;
          gb2[c] += dLogit;
          const gw2c = gw2[c];
          const w2c = w2[c];
          for (let i = 0; i < hiddenDim; i++) {
            gw2c[i] += dLogit * normH[i];
            dNormH[i] += dLogit * w2c[i];
          }
        }

        let dot = 0;
        for (let i = 0; i < hiddenDim; i++) dot += dNormH[i] * normH[i];
        for (let i = 0; i < hiddenDim; i++) {
          const dNormScaled = (dNormH[i] - dot * normH[i]) * invNorm;
          const dAct = preH[i] > 0 ? 1 : 0.05;
          dRawH[i] = dNormScaled * dAct;
        }

        for (let i = 0; i < hiddenDim; i++) {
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

      for (let i = 0; i < hiddenDim; i++) {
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
        for (let i = 0; i < hiddenDim; i++) {
          const g = gw2c[i] * invB + wd2 * w2c[i];
          mw2c[i] = 0.9 * mw2c[i] + 0.1 * g;
          vw2c[i] = 0.999 * vw2c[i] + 0.001 * g * g;
          w2c[i] -= (lr * (mw2c[i] / b1c)) / (Math.sqrt(vw2c[i] / b2c) + 1e-8);
        }
      }
    }
  }

  const hiddenX = X.map((x) => forwardMlpHidden(x, w1, b1, hiddenDim));
  const hiddenCentroids = computeCentroids(hiddenX, Y, numClasses, hiddenDim);
  const hiddenSubCentroids = computeKMeansSubCentroids(hiddenX, Y, numClasses, hiddenDim, subCentroidK, seed + 500);

  return {
    w1: w1.map((row) => Array.from(row)),
    b1: Array.from(b1),
    w2: w2.map((row) => Array.from(row)),
    b2: Array.from(b2),
    hiddenCentroids,
    hiddenSubCentroids,
  };
}

function trainDeepBottleneckHead(params: {
  X: Float64Array[];
  Y: number[];
  numClasses: number;
  dim1: number;
  dim2: number;
  smoothTargets: number[][];
  epochs: number;
  samplesPerClassPerEpoch: number;
  batchSize: number;
  baseLr: number;
  seed: number;
}) {
  const { X, Y, numClasses, dim1, dim2, smoothTargets, epochs, samplesPerClassPerEpoch, batchSize, baseLr, seed } = params;
  const classSampleIndices: number[][] = Array.from({ length: numClasses }, () => []);
  for (let i = 0; i < X.length; i++) classSampleIndices[Y[i]].push(i);

  const rngD = deterministicMulberry32(seed);
  const dw1 = Array.from({ length: dim1 }, () => {
    const r = new Float64Array(FEATURE_DIM);
    const sc = Math.sqrt(2 / FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) r[j] = (rngD() * 2 - 1) * sc;
    return r;
  });
  const db1 = new Float64Array(dim1);
  const dw2 = Array.from({ length: dim2 }, () => {
    const r = new Float64Array(dim1);
    const sc = Math.sqrt(2 / dim1);
    for (let j = 0; j < dim1; j++) r[j] = (rngD() * 2 - 1) * sc;
    return r;
  });
  const db2 = new Float64Array(dim2);
  const dw3 = Array.from({ length: numClasses }, () => {
    const r = new Float64Array(dim2);
    const sc = Math.sqrt(2 / dim2);
    for (let j = 0; j < dim2; j++) r[j] = (rngD() * 2 - 1) * sc;
    return r;
  });
  const db3 = new Float64Array(numClasses);

  const mdw1 = Array.from({ length: dim1 }, () => new Float64Array(FEATURE_DIM));
  const vdw1 = Array.from({ length: dim1 }, () => new Float64Array(FEATURE_DIM));
  const mdb1 = new Float64Array(dim1);
  const vdb1 = new Float64Array(dim1);
  const mdw2 = Array.from({ length: dim2 }, () => new Float64Array(dim1));
  const vdw2 = Array.from({ length: dim2 }, () => new Float64Array(dim1));
  const mdb2 = new Float64Array(dim2);
  const vdb2 = new Float64Array(dim2);
  const mdw3 = Array.from({ length: numClasses }, () => new Float64Array(dim2));
  const vdw3 = Array.from({ length: numClasses }, () => new Float64Array(dim2));
  const mdb3 = new Float64Array(numClasses);
  const vdb3 = new Float64Array(numClasses);

  const gdw1 = Array.from({ length: dim1 }, () => new Float64Array(FEATURE_DIM));
  const gdb1 = new Float64Array(dim1);
  const gdw2 = Array.from({ length: dim2 }, () => new Float64Array(dim1));
  const gdb2 = new Float64Array(dim2);
  const gdw3 = Array.from({ length: numClasses }, () => new Float64Array(dim2));
  const gdb3 = new Float64Array(numClasses);

  const augX = new Float64Array(FEATURE_DIM);
  const mixTgt = new Float64Array(numClasses);
  const dPre1 = new Float64Array(dim1);
  const dRaw1 = new Float64Array(dim1);
  const dNorm1 = new Float64Array(dim1);
  const dPre2 = new Float64Array(dim2);
  const dRaw2 = new Float64Array(dim2);
  const dNorm2 = new Float64Array(dim2);
  const mlpLogits = new Float64Array(numClasses);
  const dGradNorm2 = new Float64Array(dim2);
  const dGradRaw2 = new Float64Array(dim2);
  const dGradNorm1 = new Float64Array(dim1);
  const dGradRaw1 = new Float64Array(dim1);

  const logitScale = 6.0;
  const dropoutMasksD = Array.from({ length: 128 }, () => {
    const m = new Float64Array(FEATURE_DIM);
    for (let j = 0; j < FEATURE_DIM; j++) m[j] = rngD() < 0.12 ? 0 : 1.136;
    return m;
  });
  let step = 0;

  for (let ep = 1; ep <= epochs; ep++) {
    const epochIndices: number[] = [];
    for (let c = 0; c < numClasses; c++) {
      const pool = classSampleIndices[c];
      if (!pool.length) continue;
      for (let k = 0; k < samplesPerClassPerEpoch; k++) {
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
      ep <= 6
        ? ep / 6
        : 0.10 + 0.90 * (0.5 * (1 + Math.cos((Math.PI * (ep - 6)) / Math.max(1, epochs - 6))));
    const lr = baseLr * lrFactor;

    for (let start = 0; start < epochIndices.length; start += batchSize) {
      const end = Math.min(epochIndices.length, start + batchSize);
      const bLen = end - start;
      if (bLen === 0) continue;

      for (let i = 0; i < dim1; i++) {
        gdb1[i] = 0;
        gdw1[i].fill(0);
      }
      for (let i = 0; i < dim2; i++) {
        gdb2[i] = 0;
        gdw2[i].fill(0);
      }
      for (let c = 0; c < numClasses; c++) {
        gdb3[c] = 0;
        gdw3[c].fill(0);
      }

      for (let bi = start; bi < end; bi++) {
        const sampleIdx = epochIndices[bi];
        const rawSampleX = X[sampleIdx];
        const tgt1 = smoothTargets[Y[sampleIdx]];

        const doMix = rngD() < 0.35;
        const mixPartner = doMix ? epochIndices[Math.floor(rngD() * epochIndices.length)] : sampleIdx;
        const rawPartnerX = X[mixPartner];
        const tgt2 = smoothTargets[Y[mixPartner]];
        const alpha = doMix ? 0.65 + rngD() * 0.30 : 1.0;

        for (let c = 0; c < numClasses; c++) {
          mixTgt[c] = doMix ? alpha * tgt1[c] + (1 - alpha) * tgt2[c] : tgt1[c];
        }

        const dm = dropoutMasksD[(bi + ep * 19) & 127];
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
        for (let i = 0; i < dim1; i++) {
          let s = db1[i];
          const row = dw1[i];
          for (let j = 0; j < FEATURE_DIM; j++) s += row[j] * augX[j];
          dPre1[i] = s;
          const act = s > 0 ? s : 0.05 * s;
          dRaw1[i] = act;
          n1Sq += act * act;
        }
        const inv1 = 1 / Math.sqrt(n1Sq + 1e-12);
        for (let i = 0; i < dim1; i++) dNorm1[i] = dRaw1[i] * inv1;

        let n2Sq = 0;
        for (let i = 0; i < dim2; i++) {
          let s = db2[i];
          const row = dw2[i];
          for (let j = 0; j < dim1; j++) s += row[j] * dNorm1[j];
          dPre2[i] = s;
          const act = s > 0 ? s : 0.05 * s;
          dRaw2[i] = act;
          n2Sq += act * act;
        }
        const inv2 = 1 / Math.sqrt(n2Sq + 1e-12);
        for (let i = 0; i < dim2; i++) dNorm2[i] = dRaw2[i] * inv2;

        for (let c = 0; c < numClasses; c++) {
          let z = db3[c];
          const row = dw3[c];
          for (let i = 0; i < dim2; i++) z += row[i] * dNorm2[i];
          mlpLogits[c] = z * logitScale;
        }
        const probs = softmax(mlpLogits);

        dGradNorm2.fill(0);
        for (let c = 0; c < numClasses; c++) {
          const dLogit = (probs[c] - mixTgt[c]) * logitScale;
          gdb3[c] += dLogit;
          const gRow = gdw3[c];
          const wRow = dw3[c];
          for (let i = 0; i < dim2; i++) {
            gRow[i] += dLogit * dNorm2[i];
            dGradNorm2[i] += dLogit * wRow[i];
          }
        }

        let dot2 = 0;
        for (let i = 0; i < dim2; i++) dot2 += dGradNorm2[i] * dNorm2[i];
        for (let i = 0; i < dim2; i++) {
          const dNormScaled = (dGradNorm2[i] - dot2 * dNorm2[i]) * inv2;
          dGradRaw2[i] = dNormScaled * (dPre2[i] > 0 ? 1 : 0.05);
        }

        dGradNorm1.fill(0);
        for (let i = 0; i < dim2; i++) {
          const g2 = dGradRaw2[i];
          gdb2[i] += g2;
          const gRow = gdw2[i];
          const wRow = dw2[i];
          for (let j = 0; j < dim1; j++) {
            gRow[j] += g2 * dNorm1[j];
            dGradNorm1[j] += g2 * wRow[j];
          }
        }

        let dot1 = 0;
        for (let i = 0; i < dim1; i++) dot1 += dGradNorm1[i] * dNorm1[i];
        for (let i = 0; i < dim1; i++) {
          const dNormScaled = (dGradNorm1[i] - dot1 * dNorm1[i]) * inv1;
          dGradRaw1[i] = dNormScaled * (dPre1[i] > 0 ? 1 : 0.05);
        }

        for (let i = 0; i < dim1; i++) {
          const g1 = dGradRaw1[i];
          gdb1[i] += g1;
          const gRow = gdw1[i];
          for (let j = 0; j < FEATURE_DIM; j++) gRow[j] += g1 * augX[j];
        }
      }

      step += 1;
      const invB = 1 / bLen;
      const b1c = 1 - Math.pow(0.9, step);
      const b2c = 1 - Math.pow(0.999, step);

      const updateLayer = (
        pMat: Float64Array[],
        pBias: Float64Array,
        gMat: Float64Array[],
        gBias: Float64Array,
        mMat: Float64Array[],
        vMat: Float64Array[],
        mB: Float64Array,
        vB: Float64Array,
        wd: number
      ) => {
        for (let r = 0; r < pMat.length; r++) {
          const gb = gBias[r] * invB;
          mB[r] = 0.9 * mB[r] + 0.1 * gb;
          vB[r] = 0.999 * vB[r] + 0.001 * gb * gb;
          pBias[r] -= (lr * (mB[r] / b1c)) / (Math.sqrt(vB[r] / b2c) + 1e-8);
          const pr = pMat[r];
          const gr = gMat[r];
          const mr = mMat[r];
          const vr = vMat[r];
          for (let c = 0; c < pr.length; c++) {
            const g = gr[c] * invB + wd * pr[c];
            mr[c] = 0.9 * mr[c] + 0.1 * g;
            vr[c] = 0.999 * vr[c] + 0.001 * g * g;
            pr[c] -= (lr * (mr[c] / b1c)) / (Math.sqrt(vr[c] / b2c) + 1e-8);
          }
        }
      };

      updateLayer(dw1, db1, gdw1, gdb1, mdw1, vdw1, mdb1, vdb1, 0.0005);
      updateLayer(dw2, db2, gdw2, gdb2, mdw2, vdw2, mdb2, vdb2, 0.0004);
      updateLayer(dw3, db3, gdw3, gdb3, mdw3, vdw3, mdb3, vdb3, 0.0003);
    }
  }

  return {
    w1: dw1.map((r) => Array.from(r)),
    b1: Array.from(db1),
    w2: dw2.map((r) => Array.from(r)),
    b2: Array.from(db2),
    w3: dw3.map((r) => Array.from(r)),
    b3: Array.from(db3),
  };
}

function collectPathogenSplit(splitDir: string, classes: string[]) {
  const entries: Array<{ filePath: string; classIdx: number; groupIdx: number }> = [];
  for (let ci = 0; ci < classes.length; ci++) {
    const cls = classes[ci];
    const meta = PLANTDOC_PATHOGEN_CLASSES[cls];
    const dir = path.join(splitDir, cls);
    if (!meta || !fs.existsSync(dir)) continue;
    const groupIdx = GROUP_NAMES.indexOf(meta.infectionType);
    const files = fs.readdirSync(dir).sort();
    for (const f of files) {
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

function scoreViewEnsemble(params: {
  x: Float64Array;
  numClasses: number;
  featureDim: number;
  weights: number[][];
  bias: number[];
  centroids: number[][];
  subCentroids?: number[][][];
  hiddenDim?: number;
  mlpW1?: number[][];
  mlpB1?: number[];
  mlpW2?: number[][];
  mlpB2?: number[];
  hiddenCentroids?: number[][];
  hiddenSubCentroids?: number[][][];
  deepDim1?: number;
  deepDim2?: number;
  deepW1?: number[][];
  deepB1?: number[];
  deepW2?: number[][];
  deepB2?: number[];
  deepW3?: number[][];
  deepB3?: number[];
  mlpLogitScale?: number;
  cosScale?: number;
}): Float64Array {
  const {
    x,
    numClasses,
    featureDim,
    weights,
    bias,
    centroids,
    subCentroids,
    hiddenDim,
    mlpW1,
    mlpB1,
    mlpW2,
    mlpB2,
    hiddenCentroids,
    hiddenSubCentroids,
    deepDim1,
    deepDim2,
    deepW1,
    deepB1,
    deepW2,
    deepB2,
    deepW3,
    deepB3,
    mlpLogitScale = 1,
    cosScale = 14,
  } = params;

  const linLogits = new Float64Array(numClasses);
  const cosLogits = new Float64Array(numClasses);
  for (let c = 0; c < numClasses; c++) {
    let z = bias[c];
    let cos = 0;
    const wc = weights[c];
    const cc = centroids[c];
    for (let j = 0; j < featureDim; j++) {
      z += wc[j] * x[j];
      cos += cc[j] * x[j];
    }
    linLogits[c] = z;
    cosLogits[c] = cos * cosScale;
  }
  const linProbs = softmax(linLogits);
  const cosProbs = softmax(cosLogits);

  const out = new Float64Array(numClasses);
  if (mlpW1 && mlpB1 && mlpW2 && mlpB2 && hiddenDim) {
    const h = forwardMlpHidden(x, mlpW1, mlpB1, hiddenDim);
    const mlpLogits = new Float64Array(numClasses);
    const hCosLogits = new Float64Array(numClasses);
    for (let c = 0; c < numClasses; c++) {
      let zm = mlpB2[c];
      let hCos = 0;
      const w2c = mlpW2[c];
      const hcc = hiddenCentroids?.[c];
      for (let i = 0; i < hiddenDim; i++) {
        zm += w2c[i] * h[i];
        if (hcc) hCos += hcc[i] * h[i];
      }
      mlpLogits[c] = zm * mlpLogitScale;
      hCosLogits[c] = hCos * cosScale;
    }
    const pMlp = softmax(mlpLogits);
    const pHCos = hiddenCentroids ? softmax(hCosLogits) : pMlp;

    if (deepW1 && deepB1 && deepW2 && deepB2 && deepW3 && deepB3 && deepDim1 && deepDim2 && subCentroids && hiddenSubCentroids) {
      const deepLogits = forwardDeepMlp(x, deepW1, deepB1, deepW2, deepB2, deepW3, deepB3, deepDim1, deepDim2, numClasses, mlpLogitScale);
      const pDeep = softmax(deepLogits);
      const pHSub = scoreSubCentroids(h, hiddenSubCentroids, cosScale + 2);
      const pSub = scoreSubCentroids(x, subCentroids, cosScale + 4);
      for (let c = 0; c < numClasses; c++) {
        out[c] =
          0.35 * pMlp[c] +
          0.30 * pDeep[c] +
          0.12 * pHSub[c] +
          0.09 * pSub[c] +
          0.06 * pHCos[c] +
          0.05 * linProbs[c] +
          0.03 * cosProbs[c];
      }
    } else if (subCentroids && hiddenSubCentroids) {
      const pHSub = scoreSubCentroids(h, hiddenSubCentroids, cosScale + 2);
      const pSub = scoreSubCentroids(x, subCentroids, cosScale + 4);
      for (let c = 0; c < numClasses; c++) {
        out[c] =
          0.52 * pMlp[c] +
          0.18 * pHSub[c] +
          0.12 * pSub[c] +
          0.08 * pHCos[c] +
          0.06 * linProbs[c] +
          0.04 * cosProbs[c];
      }
    } else {
      for (let c = 0; c < numClasses; c++) {
        out[c] = 0.66 * pMlp[c] + 0.16 * pHCos[c] + 0.10 * linProbs[c] + 0.08 * cosProbs[c];
      }
    }
  } else {
    for (let c = 0; c < numClasses; c++) {
      out[c] = 0.82 * linProbs[c] + 0.18 * cosProbs[c];
    }
  }
  return out;
}

function fusePathogenGroupProbs(
  avgGroupProbs: Float64Array,
  avgFineProbs: Float64Array,
  classMeta: PathogenClassMeta[]
): number[] {
  const marginalSum = [0, 0, 0];
  const marginalMax = [0, 0, 0];
  const groupClassCount = [0, 0, 0];
  for (let c = 0; c < classMeta.length; c++) {
    const gIdx = GROUP_NAMES.indexOf(classMeta[c].infectionType);
    groupClassCount[gIdx] += 1;
    marginalSum[gIdx] += avgFineProbs[c];
    if (avgFineProbs[c] > marginalMax[gIdx]) marginalMax[gIdx] = avgFineProbs[c];
  }
  const marginalBalanced = [0, 1, 2].map((gi) => {
    const denom = Math.max(1, Math.pow(groupClassCount[gi] || 1, 0.35));
    return 0.60 * (marginalSum[gi] / denom) + 0.40 * marginalMax[gi];
  });
  const mbSum = marginalBalanced.reduce((a, b) => a + b, 0) || 1;
  const fusedGroupRaw = [0, 1, 2].map(
    (gi) => 0.62 * avgGroupProbs[gi] + 0.38 * (marginalBalanced[gi] / mbSum)
  );
  const fgSum = fusedGroupRaw.reduce((a, b) => a + b, 0) || 1;
  return fusedGroupRaw.map((v) => v / fgSum);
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

  // Extract 6-view multi-crop features concurrently
  const tExtractStart = Date.now();
  const trainExtracted = await mapConcurrent(trainEntries, 8, async (item) => {
    try {
      const views = await extractPlantDocMultiViewFeatures(item.filePath);
      return { views, y: item.classIdx, g: item.groupIdx };
    } catch {
      return null;
    }
  });

  const trainRaw: Array<{ x: Float64Array; y: number; g: number }> = [];
  const trainClassCounts = new Array<number>(numClasses).fill(0);
  const trainGroupCounts: Record<PathogenGroup, number> = { fungal_infection: 0, bacterial_infection: 0, healthy: 0 };

  for (const row of trainExtracted) {
    if (!row) continue;
    trainClassCounts[row.y] += 1;
    trainGroupCounts[GROUP_NAMES[row.g]] += 1;
    for (const v of row.views) {
      trainRaw.push({ x: v, y: row.y, g: row.g });
    }
  }
  const uniqueTrainCount = trainClassCounts.reduce((a, b) => a + b, 0);

  const testExtracted = await mapConcurrent(testEntries, 8, async (item) => {
    try {
      const views = await extractPlantDocMultiViewFeatures(item.filePath);
      return { views, y: item.classIdx, g: item.groupIdx };
    } catch {
      return null;
    }
  });
  const testViewsRaw = testExtracted.filter(
    (r): r is { views: Float64Array[]; y: number; g: number } => r !== null
  );
  console.log(`[Pathogen] Extracted ${trainRaw.length} train views & ${testViewsRaw.length} test images in ${((Date.now() - tExtractStart) / 1000).toFixed(1)}s`);
  const testGroupCounts: Record<PathogenGroup, number> = { fungal_infection: 0, bacterial_infection: 0, healthy: 0 };
  for (const item of testViewsRaw) {
    testGroupCounts[GROUP_NAMES[item.g]] += 1;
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

  const avgClassCnt = uniqueTrainCount / numClasses;
  const fineClassWeights = trainClassCounts.map((cnt) =>
    cnt > 0 ? Math.min(3.0, Math.max(0.5, Math.sqrt(avgClassCnt / cnt))) : 1
  );

  const avgGroupCnt = uniqueTrainCount / 3;
  const groupCountsArr = GROUP_NAMES.map((gn) => trainGroupCounts[gn]);
  const coarseGroupWeights = groupCountsArr.map((cnt) =>
    cnt > 0 ? Math.min(3.2, Math.max(0.55, Math.pow(avgGroupCnt / cnt, 0.55))) : 1
  );

  const fineSmoothTargets = buildPathogenSmoothTargets(classMeta, 0.05);
  const groupSmoothTargets = buildUniformSmoothTargets(3, 0.03);

  const subCentroids = computeKMeansSubCentroids(trainX, trainY, numClasses, FEATURE_DIM, 5, 101);
  const groupSubCentroids = computeKMeansSubCentroids(trainX, trainG, 3, FEATURE_DIM, 8, 303);

  // Train baseline linear heads + nonlinear BalancedClassSampler MLPs + deep bottleneck head
  const fineHead = trainAdamLinearHead({
    X: trainX,
    Y: trainY,
    numClasses,
    classWeights: fineClassWeights,
    smoothTargets: fineSmoothTargets,
    epochs: 38,
    baseLr: 0.13,
    l2Reg: 0.0009,
  });

  const groupHead = trainAdamLinearHead({
    X: trainX,
    Y: trainG,
    numClasses: 3,
    classWeights: coarseGroupWeights,
    smoothTargets: groupSmoothTargets,
    epochs: 38,
    baseLr: 0.13,
    l2Reg: 0.001,
  });

  const tFineStart = Date.now();
  const FINE_HIDDEN_DIM = 192;
  const fineMlp = trainBalancedMlpHead({
    X: trainX,
    Y: trainY,
    numClasses,
    hiddenDim: FINE_HIDDEN_DIM,
    smoothTargets: fineSmoothTargets,
    epochs: 42,
    samplesPerClassPerEpoch: 68,
    batchSize: 128,
    baseLr: 0.018,
    wd1: 0.00045,
    wd2: 0.0003,
    mixUpProb: 0.35,
    subCentroidK: 4,
    seed: 101,
  });
  console.log(`[Pathogen] Fine MLP trained in ${((Date.now() - tFineStart) / 1000).toFixed(1)}s`);

  const tDeepStart = Date.now();
  const DEEP_DIM1 = 160;
  const DEEP_DIM2 = 80;
  const fineDeep = trainDeepBottleneckHead({
    X: trainX,
    Y: trainY,
    numClasses,
    dim1: DEEP_DIM1,
    dim2: DEEP_DIM2,
    smoothTargets: fineSmoothTargets,
    epochs: 36,
    samplesPerClassPerEpoch: 56,
    batchSize: 128,
    baseLr: 0.016,
    seed: 707,
  });
  console.log(`[Pathogen] Deep MLP trained in ${((Date.now() - tDeepStart) / 1000).toFixed(1)}s`);

  const tGroupStart = Date.now();
  const GROUP_HIDDEN_DIM = 96;
  const groupMlp = trainBalancedMlpHead({
    X: trainX,
    Y: trainG,
    numClasses: 3,
    hiddenDim: GROUP_HIDDEN_DIM,
    smoothTargets: buildUniformSmoothTargets(3, 0.02),
    epochs: 40,
    samplesPerClassPerEpoch: 240,
    batchSize: 128,
    baseLr: 0.016,
    wd1: 0.00045,
    wd2: 0.0003,
    mixUpProb: 0.25,
    subCentroidK: 6,
    seed: 202,
  });
  console.log(`[Pathogen] Group MLP trained in ${((Date.now() - tGroupStart) / 1000).toFixed(1)}s`);

  // Strict held-out evaluation on unseen test split using 6-view Multi-Crop TTA
  let top1Hits = 0;
  let top3Hits = 0;
  let groupHits = 0;
  let fungalHits = 0;
  let fungalTotal = 0;
  let bacterialHits = 0;
  let bacterialTotal = 0;
  let healthyHits = 0;
  let healthyTotal = 0;

  const cm: number[][] = Array.from({ length: numClasses }, () => new Array(numClasses).fill(0));
  const perClassStats = classes.map((cls, ci) => ({
    className: cls,
    infectionType: classMeta[ci].infectionType,
    trainCount: trainClassCounts[ci],
    testCount: 0,
    testTop1Hits: 0,
    testTop3Hits: 0,
  }));

  for (const item of testViewsRaw) {
    const y = item.y;
    const g = item.g;
    perClassStats[y].testCount += 1;

    const avgFineProbs = new Float64Array(numClasses);
    const avgGroupProbs = new Float64Array(3);

    for (const rawView of item.views) {
      const x = standardizeAndNormalize(rawView, mean, std);
      const viewFine = scoreViewEnsemble({
        x,
        numClasses,
        featureDim: FEATURE_DIM,
        weights: fineHead.weights,
        bias: fineHead.bias,
        centroids: fineHead.centroids,
        subCentroids,
        hiddenDim: FINE_HIDDEN_DIM,
        mlpW1: fineMlp.w1,
        mlpB1: fineMlp.b1,
        mlpW2: fineMlp.w2,
        mlpB2: fineMlp.b2,
        hiddenCentroids: fineMlp.hiddenCentroids,
        hiddenSubCentroids: fineMlp.hiddenSubCentroids,
        deepDim1: DEEP_DIM1,
        deepDim2: DEEP_DIM2,
        deepW1: fineDeep.w1,
        deepB1: fineDeep.b1,
        deepW2: fineDeep.w2,
        deepB2: fineDeep.b2,
        deepW3: fineDeep.w3,
        deepB3: fineDeep.b3,
        mlpLogitScale: 6.0,
        cosScale: 14,
      });
      const viewGroup = scoreViewEnsemble({
        x,
        numClasses: 3,
        featureDim: FEATURE_DIM,
        weights: groupHead.weights,
        bias: groupHead.bias,
        centroids: groupHead.centroids,
        subCentroids: groupSubCentroids,
        hiddenDim: GROUP_HIDDEN_DIM,
        mlpW1: groupMlp.w1,
        mlpB1: groupMlp.b1,
        mlpW2: groupMlp.w2,
        mlpB2: groupMlp.b2,
        hiddenCentroids: groupMlp.hiddenCentroids,
        hiddenSubCentroids: groupMlp.hiddenSubCentroids,
        mlpLogitScale: 6.0,
        cosScale: 12,
      });

      for (let c = 0; c < numClasses; c++) avgFineProbs[c] += viewFine[c] / item.views.length;
      for (let gc = 0; gc < 3; gc++) avgGroupProbs[gc] += viewGroup[gc] / item.views.length;
    }

    // Marginalize fine-grained class probabilities into the 3 coarse groups balanced by class count & fuse with dedicated 3-way head
    const normGroup = fusePathogenGroupProbs(avgGroupProbs, avgFineProbs, classMeta);
    const predGroupIdx = normGroup.indexOf(Math.max(...normGroup));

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
        const gIdx = GROUP_NAMES.indexOf(classMeta[c].infectionType);
        return { c, p: 0.85 * avgFineProbs[c] + 0.15 * normGroup[gIdx] };
      })
      .sort((a, b) => b.p - a.p);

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
  const artifact: PathogenArtifact = {
    modelVersion: 'bloomguard-pathogen-fungal-bacterial-v1.0',
    architectureVersion: 'species-classification-pathogen-mlp-v3.0',
    trainingMethod:
      'microsoft/SpeciesClassification: 336-dim Lab*/LBP/GLCM/Lesion-Morphology + Strictly Within-Group Smoothing + MixUp + BalancedClassSampler + 6-View Multi-Crop TTA + Dual MLPs + K-Means Sub-Centroids',
    datasetName: 'PlantDoc Fungal & Bacterial Specialized Subset',
    datasetSource: 'https://github.com/pratikkayal/PlantDoc-Dataset.git',
    specialization: 'Fungal Infections vs. Bacterial Infections vs. Healthy Foliage Baseline',
    featureDim: FEATURE_DIM,
    hiddenDim: FINE_HIDDEN_DIM,
    groupHiddenDim: GROUP_HIDDEN_DIM,
    mlpLogitScale: 6.0,
    classes,
    classMeta,
    groupNames: GROUP_NAMES,
    scalerMean: mean,
    scalerStd: std,
    weights: fineHead.weights.map((row) => row.map((v) => Number(v.toFixed(6)))),
    bias: fineHead.bias.map((v) => Number(v.toFixed(6))),
    centroids: fineHead.centroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    subCentroids,
    mlpW1: fineMlp.w1.map((row) => row.map((v) => Number(v.toFixed(6)))),
    mlpB1: fineMlp.b1.map((v) => Number(v.toFixed(6))),
    mlpW2: fineMlp.w2.map((row) => row.map((v) => Number(v.toFixed(6)))),
    mlpB2: fineMlp.b2.map((v) => Number(v.toFixed(6))),
    hiddenCentroids: fineMlp.hiddenCentroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    hiddenSubCentroids: fineMlp.hiddenSubCentroids,
    deepDim1: DEEP_DIM1,
    deepDim2: DEEP_DIM2,
    deepW1: fineDeep.w1.map((row) => row.map((v) => Number(v.toFixed(6)))),
    deepB1: fineDeep.b1.map((v) => Number(v.toFixed(6))),
    deepW2: fineDeep.w2.map((row) => row.map((v) => Number(v.toFixed(6)))),
    deepB2: fineDeep.b2.map((v) => Number(v.toFixed(6))),
    deepW3: fineDeep.w3.map((row) => row.map((v) => Number(v.toFixed(6)))),
    deepB3: fineDeep.b3.map((v) => Number(v.toFixed(6))),
    groupWeights: groupHead.weights.map((row) => row.map((v) => Number(v.toFixed(6)))),
    groupBias: groupHead.bias.map((v) => Number(v.toFixed(6))),
    groupCentroids: groupHead.centroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    groupSubCentroids,
    groupMlpW1: groupMlp.w1.map((row) => row.map((v) => Number(v.toFixed(6)))),
    groupMlpB1: groupMlp.b1.map((v) => Number(v.toFixed(6))),
    groupMlpW2: groupMlp.w2.map((row) => row.map((v) => Number(v.toFixed(6)))),
    groupMlpB2: groupMlp.b2.map((v) => Number(v.toFixed(6))),
    groupHiddenCentroids: groupMlp.hiddenCentroids.map((row) => row.map((v) => Number(v.toFixed(6)))),
    groupHiddenSubCentroids: groupMlp.hiddenSubCentroids,
    trainSampleCount: uniqueTrainCount,
    testSampleCount: testViewsRaw.length,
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
      macroPrecision: Number((precSum / numClasses).toFixed(4)),
      macroRecall: Number((recSum / numClasses).toFixed(4)),
      macroF1: Number((f1Sum / numClasses).toFixed(4)),
      zeroPredictionClasses,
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
    void loadPlantDocModel();
    return null;
  }

  const views = await extractPlantDocMultiViewFeatures(params.imageBuffer);
  const numClasses = model.classes.length;
  const avgFineProbs = new Float64Array(numClasses);
  const avgGroupProbs = new Float64Array(3);

  for (const rawView of views) {
    const x = standardizeAndNormalize(rawView, model.scalerMean, model.scalerStd);
    const viewFine = scoreViewEnsemble({
      x,
      numClasses,
      featureDim: model.featureDim,
      weights: model.weights,
      bias: model.bias,
      centroids: model.centroids,
      subCentroids: model.subCentroids,
      hiddenDim: model.hiddenDim,
      mlpW1: model.mlpW1,
      mlpB1: model.mlpB1,
      mlpW2: model.mlpW2,
      mlpB2: model.mlpB2,
      hiddenCentroids: model.hiddenCentroids,
      hiddenSubCentroids: model.hiddenSubCentroids,
      deepDim1: model.deepDim1,
      deepDim2: model.deepDim2,
      deepW1: model.deepW1,
      deepB1: model.deepB1,
      deepW2: model.deepW2,
      deepB2: model.deepB2,
      deepW3: model.deepW3,
      deepB3: model.deepB3,
      mlpLogitScale: model.mlpLogitScale || 1,
      cosScale: 14,
    });
    const viewGroup = scoreViewEnsemble({
      x,
      numClasses: 3,
      featureDim: model.featureDim,
      weights: model.groupWeights,
      bias: model.groupBias,
      centroids: model.groupCentroids,
      subCentroids: model.groupSubCentroids,
      hiddenDim: model.groupHiddenDim,
      mlpW1: model.groupMlpW1,
      mlpB1: model.groupMlpB1,
      mlpW2: model.groupMlpW2,
      mlpB2: model.groupMlpB2,
      hiddenCentroids: model.groupHiddenCentroids,
      hiddenSubCentroids: model.groupHiddenSubCentroids,
      mlpLogitScale: model.mlpLogitScale || 1,
      cosScale: 12,
    });
    for (let c = 0; c < numClasses; c++) avgFineProbs[c] += viewFine[c] / views.length;
    for (let gc = 0; gc < 3; gc++) avgGroupProbs[gc] += viewGroup[gc] / views.length;
  }

  const normGroup = fusePathogenGroupProbs(avgGroupProbs, avgFineProbs, model.classMeta);
  const bestGroupIdx = normGroup.indexOf(Math.max(...normGroup));

  const rankedAll: PathogenClassificationMatch[] = model.classes
    .map((cls, c) => {
      const meta = model.classMeta[c];
      const gIdx = GROUP_NAMES.indexOf(meta.infectionType);
      const blended = 0.85 * avgFineProbs[c] + 0.15 * normGroup[gIdx];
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
