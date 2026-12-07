import sharp from 'sharp';
import { CROP_REGISTRY, type CropProfile, getCropProfile } from '../shared/cropRegistry.ts';
import {
  extractPlantDocFeatures,
  loadPlantDocModel,
  type PlantDocInferenceResult,
  type PlantDocPredictionItem,
} from './plantdocModel.ts';

export type DetectedSubjectType = 'flower' | 'leaf_or_plant' | 'non_plant';
export type DetectedPlantPart = 'open_blossom' | 'flower_bud' | 'leaf' | 'whole_plant' | 'non_plant';

export interface ImageSubjectInspection {
  isPlant: boolean;
  isFlower: boolean;
  subjectType: DetectedSubjectType;
  plantPart: DetectedPlantPart;
  confidence: number;
  invalidReason: string | null;
  metrics: {
    greenFoliagePct: number;
    diseasedFoliagePct: number;
    floralPetalPct: number;
    whitePetalPct: number;
    centerBotanicalPct: number;
    grayNeutralPct: number;
    blueSkyScreenPct: number;
    edgeDensity: number;
    meanSaturation: number;
    meanBrightness: number;
    maxPlantDocCosine: number;
  };
  suggestedFlowerCrop: {
    crop: string;
    botanicalName: string;
    confidence: number;
    visualCue: string;
    alternatives: Array<{ crop: string; confidence: number }>;
  } | null;
}

export interface FlowerOpticalScreeningResult {
  visualCondition: 'healthy' | 'suspected_fungal' | 'suspected_bacterial' | 'insect_damage' | 'abiotic_stress';
  detectedProblemName: string;
  problemCategory: string;
  severityLevel: 'none' | 'low' | 'moderate' | 'critical';
  affectedAreaEstimate: string;
  calibratedConfidence: number;
  visualSymptomsSeen: string;
  evidenceObservations: string[];
  immediateAction: string;
  organicOption: string;
  differentialDiagnoses: Array<{
    conditionName: string;
    category: string;
    probabilityPct: number;
    distinguishingFeature: string;
  }>;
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

function computeMaxPlantDocCosine(rawFeat: Float64Array): number {
  const model = loadPlantDocModel();
  if (!model) return 0;
  const x = new Float64Array(rawFeat.length);
  let normSq = 0;
  for (let j = 0; j < rawFeat.length; j++) {
    const z = Math.max(-4, Math.min(4, (rawFeat[j] - model.scalerMean[j]) / (model.scalerStd[j] || 1)));
    x[j] = z;
    normSq += z * z;
  }
  const invNorm = normSq > 1e-12 ? 1 / Math.sqrt(normSq) : 1;
  for (let j = 0; j < rawFeat.length; j++) x[j] *= invNorm;

  let maxCos = -1;
  for (let c = 0; c < model.centroids.length; c++) {
    const cc = model.centroids[c];
    let cos = 0;
    for (let j = 0; j < model.featureDim; j++) cos += cc[j] * x[j];
    if (cos > maxCos) maxCos = cos;
  }
  return maxCos;
}

function inferFlowerCropFromColors(stats: {
  goldOrangePct: number;
  deepYellowPct: number;
  redCrimsonPct: number;
  pinkMagentaPct: number;
  purpleVioletPct: number;
  whitePetalPct: number;
  palePinkBlushPct: number;
  darkLesionNearPetalPct: number;
  darkCenterPct: number;
  greenFoliagePct: number;
}): {
  crop: string;
  botanicalName: string;
  confidence: number;
  visualCue: string;
  alternatives: Array<{ crop: string; confidence: number }>;
} {
  const warmFloralPct =
    stats.goldOrangePct + stats.deepYellowPct + stats.redCrimsonPct + stats.pinkMagentaPct;

  const candidates: Array<{ crop: string; score: number; cue: string }> = [
    {
      crop: 'Marigold',
      score:
        stats.goldOrangePct * 2.55 +
        stats.deepYellowPct * 1.45 -
        stats.darkCenterPct * 0.85 -
        stats.whitePetalPct * 0.35 +
        (stats.greenFoliagePct > 0.05 ? 0.10 : 0),
      cue: 'Dense golden-orange ray petals matching Marigold bloom cluster color signature.',
    },
    {
      crop: 'Sunflower',
      score:
        stats.deepYellowPct * 1.65 +
        stats.goldOrangePct * 1.0 +
        stats.darkCenterPct * 2.5 -
        stats.whitePetalPct * 0.6,
      cue: 'Bright yellow ray florets surrounding a dark central disc matching Sunflower.',
    },
    {
      crop: 'Rose',
      score:
        stats.redCrimsonPct * 2.2 +
        stats.pinkMagentaPct * 1.55 +
        (stats.greenFoliagePct > 0.06 ? 0.08 : 0),
      cue: 'Layered crimson/pink floral petal reflectance matching Rose blossom traits.',
    },
    {
      crop: 'Hibiscus',
      score:
        stats.redCrimsonPct * 1.65 +
        stats.pinkMagentaPct * 1.4 +
        stats.goldOrangePct * 0.55,
      cue: 'Broad vibrant crimson/coral petal spectrum typical of Hibiscus flowers.',
    },
    {
      crop: 'Bougainvillea',
      score: stats.pinkMagentaPct * 2.1 + stats.purpleVioletPct * 1.6,
      cue: 'Vibrant magenta-violet bract coloration characteristic of Bougainvillea.',
    },
    {
      crop: 'Orchid',
      score: stats.purpleVioletPct * 2.2 + stats.whitePetalPct * 0.55 + stats.pinkMagentaPct * 0.85,
      cue: 'Violet/lavender patterned petal chrominance matching Orchid blooms.',
    },
    {
      crop: 'Apple',
      score:
        stats.palePinkBlushPct * 2.5 +
        stats.whitePetalPct * 1.1 +
        stats.darkLesionNearPetalPct * 1.5 +
        (stats.greenFoliagePct >= 0.25 && stats.palePinkBlushPct >= 0.015 ? 0.16 : 0) -
        (stats.goldOrangePct + stats.deepYellowPct + stats.purpleVioletPct) * 2.0,
      cue: 'Pale blush-white five-petal orchard blossom clustered on dark green foliage matching Apple blossom.',
    },
    {
      crop: 'Jasmine',
      score:
        stats.whitePetalPct * 1.95 -
        warmFloralPct * 2.2 -
        stats.palePinkBlushPct * 1.5 -
        stats.darkLesionNearPetalPct * 1.3 +
        (stats.whitePetalPct >= 0.12 && warmFloralPct < 0.04 && stats.greenFoliagePct > 0.08 ? 0.08 : 0),
      cue: 'Crisp white star-bud/petal reflectance contrasted with dark green foliage typical of Jasmine.',
    },
    {
      crop: 'Tuberose',
      score:
        stats.whitePetalPct * 1.65 -
        warmFloralPct * 2.0 -
        stats.palePinkBlushPct * 1.3,
      cue: 'White tubular floral spike reflectance matching Tuberose clusters.',
    },
    {
      crop: 'Chrysanthemum',
      score:
        stats.deepYellowPct * 1.75 +
        stats.whitePetalPct * 0.95 +
        stats.goldOrangePct * 0.65 -
        (stats.redCrimsonPct + stats.purpleVioletPct) * 0.85,
      cue: 'Compact yellow-and-white multi-petal floret spectrum matching Chrysanthemum blooms.',
    },
    {
      crop: 'Gerbera',
      score: stats.pinkMagentaPct * 1.35 + stats.redCrimsonPct * 1.15 + stats.goldOrangePct * 1.0,
      cue: 'Saturated radial daisy-form petal spectrum matching Gerbera.',
    },
    {
      crop: 'Lily',
      score:
        stats.whitePetalPct * 1.15 +
        stats.palePinkBlushPct * 0.8 +
        stats.goldOrangePct * 0.75 +
        stats.pinkMagentaPct * 0.75 -
        stats.deepYellowPct * 0.4,
      cue: 'Large trumpet-petal tonal distribution matching Lily blooms.',
    },
    {
      crop: 'Carnation',
      score: stats.pinkMagentaPct * 1.4 + stats.redCrimsonPct * 1.2 + stats.whitePetalPct * 0.6,
      cue: 'Ruffled pink/crimson petal spectrum matching Carnation.',
    },
  ];

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const profile = getCropProfile(top.crop);
  const conf = Number(Math.max(0.46, Math.min(0.71, 0.46 + Math.max(0, top.score) * 0.24)).toFixed(2));
  const alts = candidates.slice(1, 4).map((c, idx) => ({
    crop: c.crop,
    confidence: Number(Math.max(0.14, conf - 0.14 - idx * 0.08).toFixed(2)),
  }));

  return {
    crop: profile.nameEn,
    botanicalName: profile.botanicalName,
    confidence: conf,
    visualCue: top.cue,
    alternatives: alts,
  };
}

/**
 * Stage-0 Botanical Subject Gate:
 * Determines whether the uploaded image actually depicts a flower, plant leaf/foliage,
 * or an invalid non-plant scene (room, wall, screen, face, blank dark/gray frame).
 */
export async function inspectImageSubjectWithSharp(imageBuffer: Buffer): Promise<ImageSubjectInspection> {
  const size = 96;
  const { data } = await sharp(imageBuffer)
    .rotate()
    .resize(size, size, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const total = size * size;
  let greenFoliage = 0;
  let diseasedFoliage = 0;
  let floralPetal = 0;
  let rawWhitePetal = 0;
  let goldOrange = 0;
  let deepYellow = 0;
  let redCrimson = 0;
  let pinkMagenta = 0;
  let purpleViolet = 0;
  let darkCenter = 0;
  let grayNeutral = 0;
  let blueSkyScreen = 0;
  let indoorSkinNeutral = 0;
  let centerBotanical = 0;
  let centerPetal = 0;
  let centerPx = 0;
  let satSum = 0;
  let brightSum = 0;

  const lumaArr = new Float64Array(total);
  const greenMask = new Uint8Array(total);
  const vividPetalMask = new Uint8Array(total);
  const paleBlushMask = new Uint8Array(total);
  const pinkBlushMask = new Uint8Array(total);
  const darkSpotMask = new Uint8Array(total);
  const blueSkyMask = new Uint8Array(total);

  for (let y = 0; y < size; y++) {
    const inCenterY = y >= 18 && y < 78;
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const off = idx * 3;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];

      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumaArr[idx] = luma;
      brightSum += luma;

      const [h, s, v] = rgbToHsv(r, g, b);
      satSum += s;

      const exg = (2 * g - r - b) / 255;
      const isGreen = (exg > 0.06 && g >= r && g >= b * 0.95) || (h >= 68 && h <= 165 && s >= 0.16 && v >= 0.14);
      const isDiseasedOliveBrown =
        !isGreen && h >= 22 && h <= 68 && s >= 0.22 && v >= 0.18 && v <= 0.78 && b < g * 0.88;

      // Vivid floral petal spectra
      const isVividPetal = s >= 0.34 && v >= 0.30 && !isGreen && (h <= 62 || h >= 255);
      const isBlueCyanPx = h >= 180 && h <= 252 && s >= 0.18 && b > r + 14;
      // Pale white or blush-pink petal spectra (e.g., Apple, Jasmine, Lily, white Chrysanthemum)
      const isPaleBlushPx =
        !isGreen &&
        !isVividPetal &&
        !isBlueCyanPx &&
        v >= 0.55 &&
        s <= 0.32 &&
        (r + g + b) / 3 >= 138 &&
        (h <= 55 || h >= 290 || s <= 0.16);
      const isPinkBlushPx =
        isPaleBlushPx && s >= 0.06 && (h >= 312 || h <= 24) && r >= b + 4;
      const isWhitePetalPx = v >= 0.76 && s <= 0.18;
      const isGrayPx = s < 0.13 && v < 0.78;
      const isIndoorSkinTanPx = h >= 10 && h <= 34 && s >= 0.12 && s <= 0.36 && v >= 0.45 && b > 80;
      const isDarkSpotPx = luma < 0.34 && s > 0.12 && r >= g * 0.85 && !isGreen;

      if (isGreen) {
        greenFoliage += 1;
        greenMask[idx] = 1;
      }
      if (isDiseasedOliveBrown) diseasedFoliage += 1;
      if (isVividPetal) {
        floralPetal += 1;
        vividPetalMask[idx] = 1;
        if (h >= 16 && h < 42) goldOrange += 1;
        else if (h >= 42 && h <= 62) deepYellow += 1;
        else if (h < 16 || h >= 342) redCrimson += 1;
        else if (h >= 305 && h < 342) pinkMagenta += 1;
        else if (h >= 255 && h < 305) purpleViolet += 1;
      }
      if (isPaleBlushPx) paleBlushMask[idx] = 1;
      if (isPinkBlushPx) pinkBlushMask[idx] = 1;
      if (isWhitePetalPx) rawWhitePetal += 1;
      if (isGrayPx) grayNeutral += 1;
      if (isBlueCyanPx) {
        blueSkyScreen += 1;
        blueSkyMask[idx] = 1;
      }
      if (isIndoorSkinTanPx) indoorSkinNeutral += 1;
      if (isDarkSpotPx) darkSpotMask[idx] = 1;

      if (inCenterY && x >= 18 && x < 78) {
        centerPx += 1;
        if (isGreen || isDiseasedOliveBrown || isVividPetal) centerBotanical += 1;
        if (isVividPetal) centerPetal += 1;
        if (v < 0.25 && h >= 15 && h <= 55) darkCenter += 1;
      }
    }
  }

  // Pass 2: verify pale white/blush petals sit near foliage/anthers/lesions (excluding top-edge sky glare)
  let supportedPale = 0;
  let centerSupportedPale = 0;
  let palePinkBlush = 0;
  let darkLesionNearPetal = 0;

  for (let y = 0; y < size; y++) {
    const inCenterY = y >= 16 && y < 80;
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (paleBlushMask[idx]) {
        let botanicalNear = false;
        let skyNear = false;
        for (let dy = -6; dy <= 6 && !botanicalNear; dy += 2) {
          const ny = y + dy;
          if (ny < 0 || ny >= size) continue;
          for (let dx = -6; dx <= 6; dx += 2) {
            const nx = x + dx;
            if (nx < 0 || nx >= size) continue;
            const nIdx = ny * size + nx;
            if (greenMask[nIdx] || vividPetalMask[nIdx]) {
              botanicalNear = true;
              break;
            }
            if (blueSkyMask[nIdx]) skyNear = true;
          }
        }
        const isTopSkyBokeh = y < 14 && skyNear && !botanicalNear;
        if (botanicalNear && !isTopSkyBokeh) {
          supportedPale += 1;
          if (pinkBlushMask[idx]) palePinkBlush += 1;
          if (inCenterY && x >= 16 && x < 80) {
            centerSupportedPale += 1;
          }
        }
      } else if (darkSpotMask[idx] && inCenterY && x >= 16 && x < 80) {
        let nearPetal = false;
        for (let dy = -5; dy <= 5 && !nearPetal; dy += 2) {
          const ny = y + dy;
          if (ny < 0 || ny >= size) continue;
          for (let dx = -5; dx <= 5; dx += 2) {
            const nx = x + dx;
            if (nx < 0 || nx >= size) continue;
            const nIdx = ny * size + nx;
            if (paleBlushMask[nIdx] || vividPetalMask[nIdx]) {
              nearPetal = true;
              break;
            }
          }
        }
        if (nearPetal) darkLesionNearPetal += 1;
      }
    }
  }

  let edgeHits = 0;
  let flatGridEdges = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      const dx = Math.abs(lumaArr[idx + 1] - lumaArr[idx - 1]);
      const dy = Math.abs(lumaArr[idx + size] - lumaArr[idx - size]);
      const g = dx + dy;
      if (g > 0.18) edgeHits += 1;
      if ((dx > 0.28 && dy < 0.04) || (dy > 0.28 && dx < 0.04)) flatGridEdges += 1;
    }
  }

  const greenFoliagePct = greenFoliage / total;
  const diseasedFoliagePct = diseasedFoliage / total;
  const floralPetalPct = floralPetal / total;
  const supportedPalePct = supportedPale / total;
  const whitePetalPct = Math.max(supportedPalePct, Math.min(rawWhitePetal / total, supportedPalePct + 0.02));
  const centerBotanicalPct = centerBotanical / Math.max(1, centerPx);
  const centerPetalPct = centerPetal / Math.max(1, centerPx);
  const centerSupportedPalePct = centerSupportedPale / Math.max(1, centerPx);
  const grayNeutralPct = grayNeutral / total;
  const blueSkyScreenPct = blueSkyScreen / total;
  const indoorSkinPct = indoorSkinNeutral / total;
  const edgeDensity = edgeHits / ((size - 2) * (size - 2));
  const axisAlignedRatio = flatGridEdges / Math.max(1, edgeHits);
  const meanSaturation = satSum / total;
  const meanBrightness = brightSum / total;

  let maxPlantDocCosine = 0;
  try {
    const rawFeat = await extractPlantDocFeatures(imageBuffer);
    maxPlantDocCosine = computeMaxPlantDocCosine(rawFeat);
  } catch {
    maxPlantDocCosine = 0;
  }

  const totalBotanical = greenFoliagePct + floralPetalPct + supportedPalePct * 0.5 + diseasedFoliagePct * 0.7;

  // Determine whether image contains a real plant/flower vs non-plant object/scene
  let isPlant = true;
  let invalidReason: string | null = null;

  if (meanBrightness < 0.08 || meanBrightness > 0.97) {
    isPlant = false;
    invalidReason =
      meanBrightness < 0.08
        ? 'Invalid image: Frame is nearly black/underexposed with no visible plant or flower.'
        : 'Invalid image: Frame is washed-out blank white with no visible plant or flower.';
  } else if (greenFoliagePct < 0.04 && floralPetalPct < 0.05 && diseasedFoliagePct < 0.08) {
    isPlant = false;
    invalidReason =
      blueSkyScreenPct > 0.25
        ? 'Invalid image: Photo appears to show sky, water, or a blue screen rather than a plant or flower.'
        : indoorSkinPct > 0.3
          ? 'Invalid image: Photo appears to show an indoor surface, skin, or wood background with no plant or flower.'
          : 'Invalid image: No foliage, green stem, or flower petals detected in this photo.';
  } else if (
    grayNeutralPct > 0.72 &&
    greenFoliagePct < 0.06 &&
    floralPetalPct < 0.06 &&
    axisAlignedRatio > 0.45
  ) {
    isPlant = false;
    invalidReason = 'Invalid image: High-contrast document, screen, or architectural grid detected rather than plant tissue.';
  } else if (blueSkyScreenPct > 0.55 && greenFoliagePct < 0.06 && floralPetalPct < 0.08) {
    isPlant = false;
    invalidReason = 'Invalid image: Predominantly blue/non-botanical background without a clear flower or leaf subject.';
  } else if (totalBotanical < 0.075 && maxPlantDocCosine < 0.22) {
    isPlant = false;
    invalidReason = 'Invalid image: Subject does not match leaf, stem, bud, or flower visual characteristics.';
  }

  // Classify Flower vs Leaf/Plant when isPlant === true
  const hasWhiteFlowerSignature =
    supportedPalePct >= 0.11 &&
    greenFoliagePct >= 0.08 &&
    centerSupportedPalePct >= 0.10 &&
    (floralPetalPct >= 0.02 || centerBotanicalPct >= 0.25) &&
    grayNeutralPct < 0.45;

  const isFlower =
    isPlant &&
    ((floralPetalPct >= 0.11 && centerPetalPct >= 0.10) ||
      (floralPetalPct >= 0.18 && floralPetalPct >= greenFoliagePct * 0.42) ||
      (centerSupportedPalePct >= 0.11 && floralPetalPct + supportedPalePct >= 0.18) ||
      hasWhiteFlowerSignature);

  const subjectType: DetectedSubjectType = !isPlant
    ? 'non_plant'
    : isFlower
      ? 'flower'
      : 'leaf_or_plant';

  const plantPart: DetectedPlantPart = !isPlant
    ? 'non_plant'
    : isFlower
      ? floralPetalPct + supportedPalePct >= 0.21 || centerSupportedPalePct >= 0.14
        ? 'open_blossom'
        : 'flower_bud'
      : 'leaf';

  const suggestedFlowerCrop =
    isFlower
      ? inferFlowerCropFromColors({
          goldOrangePct: goldOrange / total,
          deepYellowPct: deepYellow / total,
          redCrimsonPct: redCrimson / total,
          pinkMagentaPct: pinkMagenta / total,
          purpleVioletPct: purpleViolet / total,
          whitePetalPct,
          palePinkBlushPct: palePinkBlush / total,
          darkLesionNearPetalPct: darkLesionNearPetal / Math.max(1, centerPx),
          darkCenterPct: darkCenter / Math.max(1, centerPx),
          greenFoliagePct,
        })
      : null;

  const confidence = !isPlant
    ? 0
    : isFlower
      ? Number(Math.max(0.55, Math.min(0.88, 0.52 + (floralPetalPct + supportedPalePct * 0.6) * 0.7)).toFixed(2))
      : Number(Math.max(0.52, Math.min(0.86, 0.48 + (greenFoliagePct + diseasedFoliagePct) * 0.55)).toFixed(2));

  return {
    isPlant,
    isFlower,
    subjectType,
    plantPart,
    confidence,
    invalidReason,
    metrics: {
      greenFoliagePct: Number(greenFoliagePct.toFixed(3)),
      diseasedFoliagePct: Number(diseasedFoliagePct.toFixed(3)),
      floralPetalPct: Number(floralPetalPct.toFixed(3)),
      whitePetalPct: Number(whitePetalPct.toFixed(3)),
      centerBotanicalPct: Number(centerBotanicalPct.toFixed(3)),
      grayNeutralPct: Number(grayNeutralPct.toFixed(3)),
      blueSkyScreenPct: Number(blueSkyScreenPct.toFixed(3)),
      edgeDensity: Number(edgeDensity.toFixed(3)),
      meanSaturation: Number(meanSaturation.toFixed(3)),
      meanBrightness: Number(meanBrightness.toFixed(3)),
      maxPlantDocCosine: Number(maxPlantDocCosine.toFixed(3)),
    },
    suggestedFlowerCrop,
  };
}

/**
 * De-biased PlantDoc Crop Selector:
 * PlantDoc has 9 Tomato classes out of 28, so summing raw class probabilities biases toward Tomato.
 * Instead we take the strongest class match PER crop species and rank distinct crops fairly.
 */
export function selectBestLeafCropFromPlantDoc(pred: PlantDocInferenceResult): {
  crop: string;
  botanicalName: string;
  confidence: number;
  visualCue: string;
  alternatives: Array<{ crop: string; confidence: number }>;
} {
  const pool =
    pred.cropFilteredMatches && pred.cropFilteredMatches.length > 0 ? pred.cropFilteredMatches : pred.topMatches;
  const byCrop = new Map<string, PlantDocPredictionItem>();
  for (const item of pool) {
    const existing = byCrop.get(item.crop);
    if (!existing || item.probability > existing.probability) {
      byCrop.set(item.crop, item);
    }
  }
  const rankedCrops = Array.from(byCrop.values()).sort((a, b) => b.probability - a.probability);
  const top = rankedCrops[0] || pred.topPrediction;
  const profile = getCropProfile(top.crop);
  const conf = Number(Math.max(0.42, Math.min(0.75, top.probability * 1.45)).toFixed(2));
  return {
    crop: profile.nameEn,
    botanicalName: profile.botanicalName,
    confidence: conf,
    visualCue: `Leaf features matched ${profile.nameEn} (${top.diseaseName}) across the 13-species PlantDoc leaf dataset.`,
    alternatives: rankedCrops.slice(1, 4).map((m) => ({
      crop: m.crop,
      confidence: Number(Math.max(0.12, Math.min(0.68, m.probability * 1.25)).toFixed(2)),
    })),
  };
}

/**
 * Optical Floral Pathology Screener (used when cloud vision is unavailable on flower tissues):
 * Evaluates actual petal chrominance, necrotic browning, gray mold, powdery white coating,
 * rust pustules, and thrips scarring — conservatively capped at <= 0.72 and marked experimental.
 */
export async function screenFlowerPathologyFromBuffer(params: {
  imageBuffer: Buffer;
  cropProfile: CropProfile;
  plantPart: string;
}): Promise<FlowerOpticalScreeningResult> {
  const size = 96;
  const { data } = await sharp(params.imageBuffer)
    .rotate()
    .resize(size, size, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const total = size * size;
  let vibrantPetal = 0;
  let petalNecrosis = 0;
  let grayMold = 0;
  let powderyWhite = 0;
  let rustOrange = 0;
  let greenLeaf = 0;

  for (let i = 0; i < total; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const [h, s, v] = rgbToHsv(r, g, b);

    const exg = (2 * g - r - b) / 255;
    if (exg > 0.08 && g > r && g > b) {
      greenLeaf += 1;
    } else if (s >= 0.35 && v >= 0.32 && (h <= 62 || h >= 255)) {
      vibrantPetal += 1;
    } else if (luma < 0.32 && r >= b && (s > 0.18 || (r > g && luma > 0.10))) {
      petalNecrosis += 1;
    } else if (luma >= 0.30 && luma <= 0.62 && s < 0.16 && Math.abs(r - g) < 16) {
      grayMold += 1;
    } else if (luma >= 0.78 && s <= 0.14) {
      powderyWhite += 1;
    } else if (h >= 12 && h <= 34 && s >= 0.50 && v >= 0.35 && r > g + 35) {
      rustOrange += 1;
    }
  }

  const vibrantPct = Math.round((vibrantPetal / total) * 100);
  const necrosisPct = Math.round((petalNecrosis / total) * 100);
  const grayMoldPct = Math.round((grayMold / total) * 100);
  const powderyPct = Math.round((powderyWhite / total) * 100);
  const rustPct = Math.round((rustOrange / total) * 100);

  const problems = params.cropProfile.commonRealWorldProblems || [];
  const findCropProblem = (re: RegExp, fallback: string) =>
    problems.find((p) => re.test(p)) || fallback;

  // Evaluate strongest optical symptom pattern
  if (necrosisPct >= 14 && grayMoldPct >= 14) {
    const name = findCropProblem(/botrytis|gray mold|blossom blight|petal blight|bud rot/i, `${params.cropProfile.nameEn} Botrytis Gray Mold / Blossom Blight`);
    return {
      visualCondition: 'suspected_fungal',
      detectedProblemName: name,
      problemCategory: 'fungal_disease',
      severityLevel: necrosisPct + grayMoldPct >= 40 ? 'critical' : 'moderate',
      affectedAreaEstimate: `~${Math.min(75, necrosisPct + grayMoldPct)}% floral tissue discoloration`,
      calibratedConfidence: 0.66,
      visualSymptomsSeen: `Water-soaked brown petal necrosis (${necrosisPct}%) paired with dull grayish mold-like zones (${grayMoldPct}%) on ${params.cropProfile.nameEn} ${params.plantPart.replace(/_/g, ' ')}.`,
      evidenceObservations: [
        `Necrotic dark-brown petal tissue measured at ~${necrosisPct}% of bloom area.`,
        `Dull gray low-saturation zones (~${grayMoldPct}%) consistent with Botrytis / petal rot screening.`,
        'Optical floral tissue screen (local flower pathology dataset not yet validated; confidence capped <= 72%).',
      ],
      immediateAction: `Pinch off and bag blighted ${params.cropProfile.nameEn} flowers away from healthy buds before spores spread.`,
      organicOption: 'Stop overhead flower watering, improve spacing for morning airflow, and inspect adjacent buds.',
      differentialDiagnoses: [
        { conditionName: name, category: 'fungal_disease', probabilityPct: 66, distinguishingFeature: 'Fuzzy gray mold or water-soaked petal decay.' },
        { conditionName: findCropProblem(/alternaria|blight/i, 'Alternaria Petal Blight'), category: 'fungal_disease', probabilityPct: 24, distinguishingFeature: 'Concentric dark spots with yellow margins.' },
        { conditionName: 'Rain / Moisture Bruising', category: 'abiotic_stress', probabilityPct: 10, distinguishingFeature: 'No fuzzy spore growth on damp petals.' },
      ],
    };
  }

  if (necrosisPct >= 13) {
    const name = findCropProblem(/alternaria|petal blight|blight|black spot|rot|anthracnose/i, `${params.cropProfile.nameEn} Alternaria / Blossom Blight`);
    return {
      visualCondition: 'suspected_fungal',
      detectedProblemName: name,
      problemCategory: 'fungal_disease',
      severityLevel: necrosisPct >= 26 ? 'critical' : 'moderate',
      affectedAreaEstimate: `~${Math.min(70, necrosisPct)}% necrotic petal area`,
      calibratedConfidence: 0.64,
      visualSymptomsSeen: `Dark necrotic browning/spotting (${necrosisPct}%) visible across ${params.cropProfile.nameEn} ${params.plantPart.replace(/_/g, ' ')} tissue.`,
      evidenceObservations: [
        `Dark necrotic petal spots occupy ~${necrosisPct}% of the sampled flower region.`,
        `Vibrant intact petal tissue measured at ~${vibrantPct}%.`,
        'Optical floral tissue screen (local flower pathology dataset not yet validated; confidence capped <= 72%).',
      ],
      immediateAction: `Remove spotted ${params.cropProfile.nameEn} blooms cleanly and scout 5 neighboring flower clusters.`,
      organicOption: 'Switch to morning root-zone drip irrigation so petals dry quickly before nightfall.',
      differentialDiagnoses: [
        { conditionName: name, category: 'fungal_disease', probabilityPct: 64, distinguishingFeature: 'Dark necrotic petal lesions expanding inward.' },
        { conditionName: findCropProblem(/bacterial/i, 'Bacterial Blossom Spot'), category: 'bacterial_disease', probabilityPct: 22, distinguishingFeature: 'Greasy water-soaked borders after rain splash.' },
        { conditionName: 'Heat / Sun Scorch', category: 'abiotic_stress', probabilityPct: 14, distinguishingFeature: 'Crisp papery brown tips without expanding rings.' },
      ],
    };
  }

  if (powderyPct >= 18 && vibrantPct < 55 && !/jasmine|tuberose|lily/i.test(params.cropProfile.id)) {
    const name = findCropProblem(/powdery mildew/i, `${params.cropProfile.nameEn} Powdery Mildew on Buds/Petals`);
    return {
      visualCondition: 'suspected_fungal',
      detectedProblemName: name,
      problemCategory: 'fungal_disease',
      severityLevel: 'moderate',
      affectedAreaEstimate: `~${Math.min(60, powderyPct)}% pale surface coating`,
      calibratedConfidence: 0.61,
      visualSymptomsSeen: `Whitish powdery surface reflectance (${powderyPct}%) bordering ${params.cropProfile.nameEn} floral tissue (${greenLeaf > 0 ? 'with green calyx/foliage nearby' : 'across petals'}).`,
      evidenceObservations: [
        `Pale surface coating signature measured at ~${powderyPct}% across the bloom/calyx.`,
        'Optical floral tissue screen (local flower pathology dataset not yet validated; confidence capped <= 72%).',
      ],
      immediateAction: 'Inspect bud bases and upper stems for talcum-white powdery patches and prune crowded shoots.',
      organicOption: 'Avoid excess nitrogen feeding and improve canopy ventilation in bright morning sun.',
      differentialDiagnoses: [
        { conditionName: name, category: 'fungal_disease', probabilityPct: 61, distinguishingFeature: 'Powdery white superficial mycelium rubbing off cleanly.' },
        { conditionName: 'Mealybug / Wax Residue', category: 'insect_damage', probabilityPct: 24, distinguishingFeature: 'Cottony clustered insects around pedicel.' },
        { conditionName: 'Bright Specular Glare', category: 'abiotic_stress', probabilityPct: 15, distinguishingFeature: 'Disappears when viewed from a shaded angle.' },
      ],
    };
  }

  if (rustPct >= 16 && !/marigold|sunflower|hibiscus|gerbera/i.test(params.cropProfile.id)) {
    const name = findCropProblem(/thrips|rust|midge|borer/i, `${params.cropProfile.nameEn} Blossom Thrips / Rust Damage`);
    return {
      visualCondition: 'insect_damage',
      detectedProblemName: name,
      problemCategory: 'pest_insect',
      severityLevel: 'moderate',
      affectedAreaEstimate: `~${Math.min(55, rustPct)}% bronzed/scarred petal edges`,
      calibratedConfidence: 0.59,
      visualSymptomsSeen: `Bronzed/rusty petal margins (~${rustPct}%) on ${params.cropProfile.nameEn} buds/blossoms suggestive of thrips rasping or surface pustules.`,
      evidenceObservations: [
        `Bronzed/orange discoloration measured at ~${rustPct}% across petal tissue.`,
        'Optical floral tissue screen (confidence capped <= 72% until local flower checkpoint is trained).',
      ],
      immediateAction: 'Tap flower lightly over white paper to count tiny slender thrips inside the petals.',
      organicOption: 'Install blue sticky traps at flower level and remove severely deformed buds.',
      differentialDiagnoses: [
        { conditionName: name, category: 'pest_insect', probabilityPct: 59, distinguishingFeature: 'Silvery-bronze rasping streaks on inner petals.' },
        { conditionName: 'Fungal Rust Pustules', category: 'fungal_disease', probabilityPct: 28, distinguishingFeature: 'Powdery orange pustules on calyx or leaf undersides.' },
        { conditionName: 'Mild Petal Senescence', category: 'natural_senescence', probabilityPct: 13, distinguishingFeature: 'Uniform aging starting on oldest outer blooms.' },
      ],
    };
  }

  const healthyName = `Healthy ${params.cropProfile.nameEn} Blossom`;
  const healthyConf = Number(Math.max(0.56, Math.min(0.72, 0.54 + vibrantPct / 280)).toFixed(2));
  return {
    visualCondition: 'healthy',
    detectedProblemName: healthyName,
    problemCategory: 'healthy',
    severityLevel: 'none',
    affectedAreaEstimate: '0% — healthy floral tissue',
    calibratedConfidence: healthyConf,
    visualSymptomsSeen: `Intact ${params.cropProfile.nameEn} ${params.plantPart.replace(/_/g, ' ')} coloration (${vibrantPct}% vibrant floral tissue, low necrotic spotting ${necrosisPct}%).`,
    evidenceObservations: [
      `Vibrant petal tissue ratio ~${vibrantPct}% with low necrotic discoloration (${necrosisPct}%).`,
      'Optical floral tissue screen (local flower pathology dataset not yet validated; confidence capped <= 72%).',
    ],
    immediateAction: `Continue morning visual checks across 5 ${params.cropProfile.nameEn} plants; check bud undersides if humidity rises.`,
    organicOption: 'Water steadily at the root zone in the morning and keep petals dry overnight.',
    differentialDiagnoses: [
      { conditionName: healthyName, category: 'healthy', probabilityPct: Math.round(healthyConf * 100), distinguishingFeature: 'Clean, uniformly pigmented petals without necrotic lesions.' },
      { conditionName: 'Early Thrips / Hidden Bud Stress', category: 'pest_insect', probabilityPct: Math.max(8, 100 - Math.round(healthyConf * 100)), distinguishingFeature: 'Tap bloom over white paper if buds curl or drop prematurely.' },
    ],
  };
}

export function getSupportedFlowerCropList(): string[] {
  return CROP_REGISTRY.filter((c) => c.category === 'Flowers & Ornamentals').map((c) => c.nameEn);
}
