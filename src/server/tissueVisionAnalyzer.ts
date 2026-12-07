import sharp from 'sharp';
import type { CropProfile } from '../shared/cropRegistry.ts';
import type { PlantDocInferenceResult } from './plantdocModel.ts';
import type { PathogenClassificationResult } from './plantdocPathogenService.ts';
import type { DifferentialDiagnosisItem } from '../shared/ipmEngine.ts';
import type { PhysiologicalRulebookAssessment } from '../shared/cropThresholds.ts';

export interface TissuePixelMetrics {
  healthyGreenPct: number;
  chloroticYellowPct: number;
  necroticDarkPct: number;
  waterSoakedPct: number;
  rustOrangePct: number;
  powderyWhitePct: number;
  stipplingDensity: number;
  affectedPct: number;
  meanLuma: number;
  boundingRegion: {
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
    label: string;
  } | null;
}

export interface LocalDiagnosisOutput {
  visualCondition:
    | 'healthy'
    | 'suspected_fungal'
    | 'suspected_bacterial'
    | 'suspected_viral'
    | 'insect_damage'
    | 'nutrient_stress'
    | 'abiotic_stress'
    | 'uncertain';
  detectedProblemName: string;
  problemCategory: string;
  severityLevel: 'none' | 'low' | 'moderate' | 'critical';
  affectedAreaEstimate: string;
  calibratedConfidence: number;
  visualSymptomsSeen: string;
  evidenceObservations: string[];
  immediateAction: string;
  organicOption: string;
  chemicalOption: string;
  economicThreshold: string;
  culturalOrganicActions: string[];
  differentialDiagnoses: DifferentialDiagnosisItem[];
  boundingRegion: TissuePixelMetrics['boundingRegion'];
  plainExplanationEn: string;
  plainExplanationKn: string;
  undersideShotNeeded: boolean;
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
  return [h, s, max];
}

export async function extractTissuePixelMetrics(imageBuffer: Buffer): Promise<TissuePixelMetrics> {
  const size = 96;
  const { data } = await sharp(imageBuffer)
    .rotate()
    .resize(size, size, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPx = size * size;
  const lumaGrid = new Float64Array(totalPx);
  const pxAnomaly = new Float64Array(totalPx);

  const greenMask = new Uint8Array(totalPx);
  const floralMask = new Uint8Array(totalPx);
  const yellowMask = new Uint8Array(totalPx);
  const rustMask = new Uint8Array(totalPx);
  const darkMask = new Uint8Array(totalPx);
  const waterMask = new Uint8Array(totalPx);
  const whiteMask = new Uint8Array(totalPx);

  let healthyGreen = 0;
  let chloroticYellow = 0;
  let necroticDark = 0;
  let waterSoaked = 0;
  let rustOrange = 0;
  let powderyWhite = 0;
  let lumaSum = 0;

  const gridCols = 8;
  const gridRows = 8;
  const cellAnomaly = new Float64Array(gridRows * gridCols);
  const cellCount = new Float64Array(gridRows * gridCols);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const off = idx * 3;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];

      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumaGrid[idx] = luma;
      lumaSum += luma;

      const [h, s, v] = rgbToHsv(r, g, b);
      const exg = (2 * g - r - b) / 255;

      const isGreen = exg > 0.08 && g > r && g > b && h >= 0.18 && h <= 0.48;
      const isBlueCyan = h >= 0.50 && h <= 0.70 && s >= 0.18 && b > r + 14;
      const isFloralPetal =
        (!isGreen && s >= 0.34 && v >= 0.30 && (h <= 0.172 || h >= 0.708)) ||
        (!isGreen && !isBlueCyan && v >= 0.56 && s <= 0.30 && (r + g + b) / 3 >= 140 && x >= 12 && x < size - 12 && y >= 12 && y < size - 12);
      const isYellow = r > 130 && g > 118 && b < 105 && h >= 0.09 && h <= 0.19 && s > 0.2;
      const isRust = r > 130 && g >= 48 && g <= 150 && b < 78 && r - g > 26 && h < 0.11;
      const isDarkNecrotic = luma < 0.34 && s > 0.12 && r >= g * 0.85 && !isGreen;
      const isWaterSoaked = luma >= 0.16 && luma <= 0.42 && s > 0.18 && g >= r * 0.9 && b < g * 0.95 && exg < 0.06;
      const isWhitePowdery = luma > 0.72 && s < 0.18;

      if (isGreen) {
        healthyGreen += 1;
        greenMask[idx] = 1;
      }
      if (isFloralPetal) floralMask[idx] = 1;
      if (isYellow) yellowMask[idx] = 1;
      if (isRust) rustMask[idx] = 1;
      if (isDarkNecrotic) darkMask[idx] = 1;
      if (isWaterSoaked) waterMask[idx] = 1;
      if (isWhitePowdery) whiteMask[idx] = 1;
    }
  }

  // Pass 2: verify dark/water/white anomalies sit inside or bordered by botanical leaf/petal tissue (rejects bare soil walkways & top-edge sky glare)
  const hasBotanicalBackgroundOnly = healthyGreen / totalPx < 0.12;
  let topDarkRaw = 0;
  let botDarkRaw = 0;
  const halfY = size >> 1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (darkMask[y * size + x]) {
        if (y < halfY) topDarkRaw += 1;
        else botDarkRaw += 1;
      }
    }
  }
  const hasLowerGroundSoilZone = !hasBotanicalBackgroundOnly && botDarkRaw > topDarkRaw * 2.1 && topDarkRaw < totalPx * 0.045;

  for (let y = 0; y < size; y++) {
    const gr = Math.min(gridRows - 1, Math.floor((y * gridRows) / size));
    for (let x = 0; x < size; x++) {
      const gc = Math.min(gridCols - 1, Math.floor((x * gridCols) / size));
      const idx = y * size + x;
      const isY = yellowMask[idx] === 1;
      const isR = rustMask[idx] === 1;
      let isD = darkMask[idx] === 1 && !(hasLowerGroundSoilZone && y >= halfY);
      let isW = waterMask[idx] === 1 && !(hasLowerGroundSoilZone && y >= halfY);
      let isP = whiteMask[idx] === 1;

      if ((isD || isW) && !hasBotanicalBackgroundOnly) {
        // Check 4 cardinal rays up to 22px for botanical enclosure (foliage, yellow halo, or petal tissue)
        let dirs = 0;
        let stepHit = false;
        for (let k = 1; k <= 22; k += 2) {
          if (x - k >= 0) {
            const ni = y * size + (x - k);
            if (greenMask[ni] || floralMask[ni] || yellowMask[ni]) {
              stepHit = true;
              break;
            }
          }
        }
        if (stepHit) dirs += 1;
        stepHit = false;
        for (let k = 1; k <= 22; k += 2) {
          if (x + k < size) {
            const ni = y * size + (x + k);
            if (greenMask[ni] || floralMask[ni] || yellowMask[ni]) {
              stepHit = true;
              break;
            }
          }
        }
        if (stepHit) dirs += 1;
        stepHit = false;
        for (let k = 1; k <= 22; k += 2) {
          if (y - k >= 0) {
            const ni = (y - k) * size + x;
            if (greenMask[ni] || floralMask[ni] || yellowMask[ni]) {
              stepHit = true;
              break;
            }
          }
        }
        if (stepHit) dirs += 1;
        stepHit = false;
        for (let k = 1; k <= 22; k += 2) {
          if (y + k < size) {
            const ni = (y + k) * size + x;
            if (greenMask[ni] || floralMask[ni] || yellowMask[ni]) {
              stepHit = true;
              break;
            }
          }
        }
        if (stepHit) dirs += 1;
        if (dirs < 3) {
          isD = false;
          isW = false;
        }
      }

      if (isP && !hasBotanicalBackgroundOnly) {
        // Require white powdery patch to have green leaf nearby (within 8px on >=2 sides) so sky bokeh isn't counted as mildew
        let greenSides = 0;
        for (const [dx, dy] of [[-4, 0], [4, 0], [0, -4], [0, 4], [-8, 0], [8, 0], [0, -8], [0, 8]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < size && ny >= 0 && ny < size && greenMask[ny * size + nx]) {
            greenSides += 1;
          }
        }
        if (greenSides < 2) {
          isP = false;
        }
      }

      let anomaly = 0;
      if (isY) {
        chloroticYellow += 1;
        anomaly = Math.max(anomaly, 0.8);
      }
      if (isR) {
        rustOrange += 1;
        anomaly = Math.max(anomaly, 1.0);
      }
      if (isD) {
        necroticDark += 1;
        anomaly = Math.max(anomaly, 1.0);
      }
      if (isW) {
        waterSoaked += 1;
        anomaly = Math.max(anomaly, 0.85);
      }
      if (isP) {
        powderyWhite += 1;
        anomaly = Math.max(anomaly, 0.7);
      }

      pxAnomaly[idx] = anomaly;
      const cellIdx = gr * gridCols + gc;
      cellAnomaly[cellIdx] += anomaly;
      cellCount[cellIdx] += 1;
    }
  }

  // Compute high-frequency stippling / speckling density (fine mite/thrips/bacterial specks)
  let stippleHits = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      const neighborAvg =
        (lumaGrid[idx - 1] + lumaGrid[idx + 1] + lumaGrid[idx - size] + lumaGrid[idx + size]) / 4;
      if (Math.abs(lumaGrid[idx] - neighborAvg) > 0.075) {
        stippleHits += 1;
      }
    }
  }

  const healthyGreenPct = Math.round((healthyGreen / totalPx) * 100);
  const chloroticYellowPct = Math.round((chloroticYellow / totalPx) * 100);
  const necroticDarkPct = Math.round((necroticDark / totalPx) * 100);
  const waterSoakedPct = Math.round((waterSoaked / totalPx) * 100);
  const rustOrangePct = Math.round((rustOrange / totalPx) * 100);
  const powderyWhitePct = Math.round((powderyWhite / totalPx) * 100);
  const stipplingDensity = Number((stippleHits / ((size - 2) * (size - 2))).toFixed(3));

  const rawAffected = Math.min(
    88,
    Math.round(
      necroticDarkPct * 1.15 +
        rustOrangePct * 1.2 +
        waterSoakedPct * 1.0 +
        chloroticYellowPct * 0.75 +
        (powderyWhitePct > 8 ? powderyWhitePct * 0.7 : 0) +
        (stipplingDensity > 0.14 ? Math.min(28, stipplingDensity * 35) : 0)
    )
  );

  // Locate peak anomaly cluster in the 8x8 grid for boundingRegion
  let bestCell = -1;
  let bestScore = 0;
  for (let i = 0; i < gridRows * gridCols; i++) {
    const score = cellAnomaly[i] / Math.max(1, cellCount[i]);
    if (score > bestScore) {
      bestScore = score;
      bestCell = i;
    }
  }

  let boundingRegion: TissuePixelMetrics['boundingRegion'] = null;
  if (bestCell >= 0 && bestScore >= 0.14 && rawAffected >= 4) {
    const peakR = Math.floor(bestCell / gridCols);
    const peakC = bestCell % gridCols;
    let minR = peakR;
    let maxR = peakR;
    let minC = peakC;
    let maxC = peakC;
    const thresh = Math.max(0.11, bestScore * 0.45);
    for (let r = Math.max(0, peakR - 2); r <= Math.min(gridRows - 1, peakR + 2); r++) {
      for (let c = Math.max(0, peakC - 2); c <= Math.min(gridCols - 1, peakC + 2); c++) {
        const s = cellAnomaly[r * gridCols + c] / Math.max(1, cellCount[r * gridCols + c]);
        if (s >= thresh) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
        }
      }
    }
    const labelParts: string[] = [];
    if (necroticDarkPct >= 6) labelParts.push('necrotic lesion cluster');
    else if (rustOrangePct >= 5) labelParts.push('rust pustule zone');
    else if (powderyWhitePct >= 10) labelParts.push('white mildew patch');
    else if (waterSoakedPct >= 6) labelParts.push('water-soaked blotch');
    else labelParts.push('chlorotic stress zone');

    boundingRegion = {
      ymin: Math.max(40, Math.round((minR / gridRows) * 1000)),
      xmin: Math.max(40, Math.round((minC / gridCols) * 1000)),
      ymax: Math.min(960, Math.round(((maxR + 1) / gridRows) * 1000)),
      xmax: Math.min(960, Math.round(((maxC + 1) / gridCols) * 1000)),
      label: `Detected ${labelParts[0]} (~${Math.max(4, rawAffected)}% area)`,
    };
  }

  return {
    healthyGreenPct,
    chloroticYellowPct,
    necroticDarkPct,
    waterSoakedPct,
    rustOrangePct,
    powderyWhitePct,
    stipplingDensity,
    affectedPct: rawAffected,
    meanLuma: Number((lumaSum / totalPx).toFixed(2)),
    boundingRegion,
  };
}

function classifyProblemSignature(problemName: string): LocalDiagnosisOutput['visualCondition'] {
  const s = problemName.toLowerCase();
  if (s.includes('healthy')) return 'healthy';
  if (s.includes('virus') || s.includes('mosaic') || s.includes('leaf curl') || s.includes('little leaf')) {
    return s.includes('thrips') || s.includes('mite') ? 'insect_damage' : 'suspected_viral';
  }
  if (s.includes('bacterial') || s.includes('telya') || s.includes('canker') || s.includes('black rot')) {
    return 'suspected_bacterial';
  }
  if (
    s.includes('thrips') ||
    s.includes('mite') ||
    s.includes('aphid') ||
    s.includes('whitefl') ||
    s.includes('borer') ||
    s.includes('moth') ||
    s.includes('fly') ||
    s.includes('jassid') ||
    s.includes('hopper') ||
    s.includes('psyllid') ||
    s.includes('beetle') ||
    s.includes('budworm') ||
    s.includes('bug')
  ) {
    return 'insect_damage';
  }
  if (s.includes('boron') || s.includes('molybdenum') || s.includes('deficien') || s.includes('blossom end rot') || s.includes('chlorosis')) {
    return 'nutrient_stress';
  }
  if (s.includes('heat') || s.includes('flower drop') || s.includes('fruit drop') || s.includes('sunburn') || s.includes('moisture')) {
    return 'abiotic_stress';
  }
  return 'suspected_fungal';
}

function buildSpecificRemedies(
  crop: string,
  problemName: string,
  visualCondition: LocalDiagnosisOutput['visualCondition'],
  growthStage: string,
  affectedPct: number
): {
  immediateAction: string;
  organicOption: string;
  chemicalOption: string;
  economicThreshold: string;
  culturalOrganicActions: string[];
} {
  const p = problemName.toLowerCase();

  if (visualCondition === 'healthy') {
    return {
      immediateAction: `Continue morning canopy inspection on ${crop} (${growthStage.replace(/_/g, ' ')}) every 3–4 days.`,
      organicOption: 'Maintain early-morning root-zone drip irrigation and clean row airflow.',
      chemicalOption: 'No protective spray needed while tissue remains symptom-free.',
      economicThreshold: `0% threshold reached on ${crop} — maintain preventive scouting only.`,
      culturalOrganicActions: [
        `Inspect new ${crop} shoots and flower buds twice weekly for early spotting.`,
        'Keep lower foliage clear of soil splash and irrigate before 9 AM.',
      ],
    };
  }

  if (p.includes('powdery mildew')) {
    return {
      immediateAction: 'Remove heavily white-dusted lower leaves carefully into a bag without shaking spores across rows.',
      organicOption: 'Spray Potassium Bicarbonate or biological Ampelomyces quisqualis / diluted Neem extract in cool morning hours.',
      chemicalOption: 'Elemental Wettable Sulfur class (FRAC M02) — verify KVK label and skip spraying if temperature exceeds 32°C.',
      economicThreshold: `Intervene when powdery white patches appear on >5–10% of young ${crop} leaves or buds.`,
      culturalOrganicActions: [
        'Prune overcrowded inner shoots so sunlight and air reach shaded leaf surfaces.',
        'Apply Wettable Sulfur (FRAC M02) or Potassium Bicarbonate early morning—never above 32°C.',
      ],
    };
  }

  if (p.includes('late blight') || p.includes('downy mildew') || p.includes('phytophthora')) {
    return {
      immediateAction: `Immediately rogue severely water-soaked ${crop} leaves/stems and halt overhead sprinklers.`,
      organicOption: 'Apply Trichoderma viride or Pseudomonas fluorescens bio-antagonist before humid evening dew sets in.',
      chemicalOption: 'Copper Hydroxide/Oxychloride protectant class (FRAC M01) — verify KVK label and ensure a 4–6h rain-free window.',
      economicThreshold: `Immediate action at first water-soaked lesion (>=1% plants) during cool humid spells (>85% RH).`,
      culturalOrganicActions: [
        'Destroy infected foliage away from the field immediately; do not compost blighted tissue.',
        'Switch strictly to morning root-zone irrigation and space plants to dry foliage before dusk.',
      ],
    };
  }

  if (p.includes('rust')) {
    return {
      immediateAction: `Clip leaves carrying orange-brown rust pustules and avoid brushing wet ${crop} rows.`,
      organicOption: 'Spray Bacillus amyloliquefaciens bio-fungicide or neem-based botanical protectant on both leaf faces.',
      chemicalOption: 'Wettable Sulfur protectant class (FRAC M02) — verify crop safety and PHI with your local KVK officer.',
      economicThreshold: `Treat when >10% of middle/lower ${crop} leaves show active rust pustules.`,
      culturalOrganicActions: [
        'Remove volunteer weed hosts along field bunds that harbor rust spores.',
        'Avoid late-afternoon irrigation and nitrogen excess that creates soft succulent growth.',
      ],
    };
  }

  if (visualCondition === 'suspected_bacterial' || p.includes('bacterial') || p.includes('telya') || p.includes('canker')) {
    return {
      immediateAction: `Prune spotted shoots with shears dipped in 70% rubbing alcohol between every ${crop} plant.`,
      organicOption: 'Apply antagonistic Pseudomonas fluorescens / Bacillus subtilis bio-bactericide in calm morning hours.',
      chemicalOption: 'Fixed Copper bactericide class (FRAC M01) — check local KVK registration and Pre-Harvest Interval.',
      economicThreshold: `Act at >5% water-soaked leaf/fruit lesions before rainstorms spread bacteria by splash.`,
      culturalOrganicActions: [
        'Never work in the field when foliage is wet with dew or rain.',
        'Sterilize pruning tools between plants and keep fruit/lower stems mulched off bare soil.',
      ],
    };
  }

  if (visualCondition === 'suspected_viral' || p.includes('virus') || p.includes('mosaic') || p.includes('leaf curl')) {
    return {
      immediateAction: `Isolate or rogue severely curled/mosaic ${crop} plants and check undersides for whiteflies or aphids.`,
      organicOption: 'Hang yellow sticky traps (10–12/acre) and spray botanical Azadirachtin to suppress vector insects.',
      chemicalOption: 'No fungicide or bactericide cures plant viruses — manage insect vectors only per KVK guidance.',
      economicThreshold: `Act at first vector appearance (2–3 whiteflies or aphids per leaf) to prevent virus spread.`,
      culturalOrganicActions: [
        'Install yellow sticky traps at canopy height to trap virus-carrying whiteflies and aphids.',
        'Control weeds around field borders and wash hands/tools after handling mosaic-affected plants.',
      ],
    };
  }

  if (p.includes('mite') || p.includes('spider mite')) {
    return {
      immediateAction: `Inspect leaf undersides with a hand lens for fine webbing or bronze stippling (~${affectedPct}% area).`,
      organicOption: 'Direct high-volume water jet + Neem Azadirachtin or Verticillium lecanii bio-acaricide onto leaf undersides.',
      chemicalOption: 'Botanical Azadirachtin + Wettable Sulfur acaricide class — avoid broad-spectrum sprays that kill predatory mites.',
      economicThreshold: `Intervene when >5 mites per leaf or bronzing appears on >10% of ${crop} shoots.`,
      culturalOrganicActions: [
        'Spray specifically upward onto leaf undersides where spider mites colonies feed.',
        'Avoid dusty road edges and water-stressed dry soils that accelerate mite outbreaks.',
      ],
    };
  }

  if (visualCondition === 'insect_damage' && (p.includes('thrips') || p.includes('aphid') || p.includes('whitefl') || p.includes('jassid') || p.includes('hopper'))) {
    return {
      immediateAction: `Tap flowers/shoots over white paper to count thrips/aphids and set up sticky traps in ${crop}.`,
      organicOption: 'Deploy blue sticky traps (thrips) or yellow traps (aphids/whiteflies) + spray Neem Azadirachtin at dusk.',
      chemicalOption: 'Azadirachtin (1500 ppm neem class) or Lecanicillium lecanii bio-insecticide — spray at dusk to protect bees.',
      economicThreshold: `Treat if >5–8 sucking pests per shoot/blossom or >10% curled tips appear on ${crop}.`,
      culturalOrganicActions: [
        'Hang blue/yellow sticky traps just above the crop canopy and inspect twice weekly.',
        'Spray botanical or bio-insecticide at dusk after honeybee foraging finishes.',
      ],
    };
  }

  if (visualCondition === 'insect_damage') {
    return {
      immediateAction: `Hand-collect damaged buds/fruits with entry holes and install pheromone traps for ${crop} borers.`,
      organicOption: 'Spray Bacillus thuringiensis (Bt var. kurstaki) biological larvicide in late evening when caterpillars feed.',
      chemicalOption: 'Bt bio-larvicide or Neem Kernel Extract (Azadirachtin class) — confirm selective KVK option if threshold exceeded.',
      economicThreshold: `Intervene when >5% of ${crop} buds, shoots, or pods show fresh borer entry holes.`,
      culturalOrganicActions: [
        'Destroy bored buds/fruits by burying or submerging in soapy water to break the pupal cycle.',
        'Set up species-specific pheromone traps (4–5/acre) and bird perches across the plot.',
      ],
    };
  }

  if (visualCondition === 'nutrient_stress' || p.includes('blossom end rot') || p.includes('deficien')) {
    return {
      immediateAction: `Check root-zone moisture uniformity before adding fertilizers; uneven watering blocks Calcium/micronutrient uptake in ${crop}.`,
      organicOption: 'Apply compost tea/mulch to stabilize soil moisture and prevent rapid root dry-down.',
      chemicalOption: 'No synthetic pesticide needed — use KVK soil-test-guided Calcium/Boron/Magnesium foliar nutrition only.',
      economicThreshold: `Correct irrigation scheduling immediately if >5% of developing ${crop} fruits or young leaves show deficiency.`,
      culturalOrganicActions: [
        'Mulch soil surface 5 cm deep to stabilize root moisture and nutrient transport.',
        'Submit a soil/water sample to your local KVK before applying corrective micronutrients.',
      ],
    };
  }

  if (visualCondition === 'abiotic_stress' || p.includes('heat') || p.includes('flower drop')) {
    return {
      immediateAction: `Irrigate at root zone early morning and check shade/airflow around ${crop} flower clusters.`,
      organicOption: 'Apply organic straw mulch to lower root-zone soil temperature and reduce midday blossom shedding.',
      chemicalOption: 'No fungicide or insecticide needed for heat/moisture stress; avoid foliar spraying in midday sun.',
      economicThreshold: `Adjust irrigation immediately if daytime temperatures exceed 35°C during ${growthStage.replace(/_/g, ' ')}.`,
      culturalOrganicActions: [
        'Shift watering strictly to cool early morning hours so pollen viability stays intact.',
        'Use light shade net or intercrop windbreak if hot dry winds exceed 20 km/h.',
      ],
    };
  }

  // Specific fungal leaf/blossom spots (Early Blight, Septoria, Anthracnose, Black Rot, Botrytis, Scab)
  return {
    immediateAction: `Trim heavily spotted lower ${crop} leaves/petals (~${affectedPct}% affected area) and discard away from rows.`,
    organicOption: 'Apply Bacillus subtilis (FRAC BM02) or Trichoderma harzianum bio-fungicide rotated with neem oil.',
    chemicalOption: 'Bio-fungicide Bacillus subtilis (FRAC BM02) or Copper protectant class (FRAC M01) rotated — verify KVK label & PHI.',
    economicThreshold: `Treat if >10% of lower ${crop} leaves or buds develop expanding spots across 5 scouted plants.`,
    culturalOrganicActions: [
      'Water strictly at the root zone in morning hours so leaves/blossoms dry rapidly.',
      'Rotate biological protectants rather than repeating a single chemical mode of action.',
    ],
  };
}

export async function analyzeTissuePathology(params: {
  imageBuffer: Buffer;
  cropProfile: CropProfile;
  growthStage: string;
  plantPart: string;
  notes?: string;
  weatherSummary?: string;
  plantdocPred?: PlantDocInferenceResult | null;
  pathogenPred?: PathogenClassificationResult | null;
  leafApplicability: { applicable: boolean; reason: string | null };
  physiologicalRulebook?: PhysiologicalRulebookAssessment | null;
}): Promise<LocalDiagnosisOutput> {
  const { cropProfile, growthStage, plantPart, notes, plantdocPred, pathogenPred, leafApplicability, physiologicalRulebook } = params;
  const metrics = await extractTissuePixelMetrics(params.imageBuffer);
  const problems = cropProfile.commonRealWorldProblems || [];
  const notesLower = String(notes || '').toLowerCase();

  // Check if PlantDoc has crop-specific matches (NEVER pick unrelated crops like Apple for Tomato!)
  const cropMatches = plantdocPred?.cropFilteredMatches || [];
  const pathogenCropMatches = pathogenPred?.cropFilteredMatches || [];
  const isFlower =
    plantPart.includes('flower') ||
    plantPart.includes('blossom') ||
    plantPart.includes('bud') ||
    growthStage === 'flowering' ||
    growthStage === 'bud_initiation';

  const isWarmBlossomCrop = /marigold|sunflower|chrysanthemum|hibiscus|gerbera|tomato|rose|cucumber|melon|squash/i.test(
    cropProfile.nameEn
  );
  const isWhiteBlossomCrop = /jasmine|tuberose|lily|apple|chrysanthemum|rose|carnation|orchid/i.test(
    cropProfile.nameEn
  );

  // On flower captures, subtract natural bloom petal tones from raw foliar chlorosis/rust/mildew before scoring severity
  const effectiveYellowPct =
    isFlower && isWarmBlossomCrop ? Math.max(0, metrics.chloroticYellowPct - 18) : metrics.chloroticYellowPct;
  const effectiveRustPct =
    isFlower && isWarmBlossomCrop ? Math.max(0, metrics.rustOrangePct - 14) : metrics.rustOrangePct;
  const effectiveWhitePct =
    isFlower && isWhiteBlossomCrop ? Math.max(0, metrics.powderyWhitePct - 18) : metrics.powderyWhitePct;
  const effectiveAffectedPct = isFlower
    ? Math.min(
        88,
        Math.round(
          metrics.necroticDarkPct * 1.2 +
            effectiveRustPct * 1.15 +
            metrics.waterSoakedPct * 1.0 +
            effectiveYellowPct * 0.7 +
            (effectiveWhitePct > 8 ? effectiveWhitePct * 0.65 : 0)
        )
      )
    : metrics.affectedPct;

  // Determine severity strictly from measured pathology area
  let severityLevel: LocalDiagnosisOutput['severityLevel'] = 'none';
  if (effectiveAffectedPct >= 28) severityLevel = 'critical';
  else if (effectiveAffectedPct >= 12 || metrics.necroticDarkPct >= 7) severityLevel = 'moderate';
  else if (effectiveAffectedPct >= 4) severityLevel = 'low';

  const affectedAreaEstimate =
    effectiveAffectedPct < 4
      ? '<3% — healthy uniform tissue'
      : `~${effectiveAffectedPct}% ${isFlower ? 'petal/bud' : 'leaf'} area with visual symptoms`;

  // Score each crop-specific problem against actual pixel signatures + notes + crop-filtered PlantDoc priors
  interface ScoredCandidate {
    name: string;
    score: number;
    featureCue: string;
  }

  const candidates: ScoredCandidate[] = [];

  // Healthy baseline candidate (account for natural yellow/orange/white blossom petals on healthy flowers)
  const isHealthyFlowerBlossom =
    isFlower &&
    !physiologicalRulebook?.nonFungalAbioticPrimary &&
    metrics.healthyGreenPct >= 25 &&
    metrics.necroticDarkPct < 5 &&
    metrics.waterSoakedPct < 4 &&
    effectiveRustPct < 4 &&
    effectiveWhitePct < 8 &&
    effectiveAffectedPct < 10;

  const healthyScore =
    isHealthyFlowerBlossom
      ? 0.86
      : metrics.healthyGreenPct >= 52 && metrics.necroticDarkPct < 5 && effectiveRustPct < 4 && effectiveAffectedPct < 6
        ? 0.78
        : metrics.healthyGreenPct >= 38 && effectiveAffectedPct < 4
          ? 0.65
          : 0.12;
  candidates.push({
    name: `Healthy ${cropProfile.nameEn} ${isFlower ? 'Blossom & Foliage' : 'Foliage'}`,
    score: healthyScore,
    featureCue: isHealthyFlowerBlossom
      ? `${metrics.healthyGreenPct}% uniform healthy foliage with clean blossom petals and ${metrics.necroticDarkPct}% necrotic lesions.`
      : `${metrics.healthyGreenPct}% uniform healthy green tissue with <4% stress marks.`,
  });

  for (const prob of problems) {
    const p = prob.toLowerCase();
    let score = 0.22;
    let cue = `Visual symptom check against ${cropProfile.nameEn} (${growthStage.replace(/_/g, ' ')}).`;

    if (p.includes('powdery mildew')) {
      score += effectiveWhitePct * 0.04 + (metrics.necroticDarkPct < 8 ? 0.06 : 0);
      cue = `${effectiveWhitePct}% pale powdery surface coverage across visible foliage.`;
    } else if (p.includes('rust')) {
      score += effectiveRustPct * 0.065 + effectiveYellowPct * 0.015;
      cue = `${effectiveRustPct}% orange-brown pustule coloration with ${effectiveYellowPct}% chlorosis.`;
    } else if (p.includes('late blight') || p.includes('downy mildew') || p.includes('rot') || p.includes('phytophthora')) {
      score += metrics.waterSoakedPct * 0.045 + metrics.necroticDarkPct * 0.025;
      cue = `${metrics.waterSoakedPct}% dark water-soaked margin areas and ${metrics.necroticDarkPct}% necrotic blotches.`;
    } else if (p.includes('mite') || p.includes('thrips') || p.includes('aphid') || p.includes('whitefl') || p.includes('jassid')) {
      const stippleBoost = isFlower && metrics.necroticDarkPct < 5 && effectiveAffectedPct < 8 ? 0.65 : 1.85;
      score += metrics.stipplingDensity * stippleBoost + effectiveYellowPct * 0.02;
      cue = `${Math.round(metrics.stipplingDensity * 100)}% high-frequency feeding stippling & bronzing patterns.`;
    } else if (p.includes('wilt') || p.includes('heat') || p.includes('drop') || p.includes('boron') || p.includes('end rot')) {
      score += effectiveYellowPct * 0.016 + (isFlower ? 0.14 : 0.04);
      cue = `${effectiveYellowPct}% physiological/vascular stress during ${growthStage.replace(/_/g, ' ')}.`;
    } else if (p.includes('bacterial') || p.includes('telya') || p.includes('spot') || p.includes('scab')) {
      const stippleWeight = isFlower && metrics.necroticDarkPct < 5 ? 0.35 : 0.9;
      score += metrics.necroticDarkPct * 0.036 + metrics.stipplingDensity * stippleWeight + effectiveYellowPct * 0.015;
      cue = `${metrics.necroticDarkPct}% dark spots with ${Math.round(metrics.stipplingDensity * 100)}% fine lesion speckling.`;
    } else if (p.includes('early blight') || p.includes('anthracnose') || p.includes('blight') || p.includes('mold')) {
      score += metrics.necroticDarkPct * 0.042 + metrics.waterSoakedPct * 0.02 + effectiveYellowPct * 0.018;
      cue = `${metrics.necroticDarkPct}% brown-black necrotic spots bordered by ${effectiveYellowPct}% chlorotic margin tissue.`;
    } else if (p.includes('virus') || p.includes('mosaic') || p.includes('leaf curl')) {
      const yellowWeight = isFlower ? 0.004 : 0.028;
      score += effectiveYellowPct * yellowWeight + (!isFlower && metrics.necroticDarkPct < 6 ? 0.12 : 0);
      cue = `${effectiveYellowPct}% ${isFlower ? 'petal/calyx yellowing' : 'mottled yellow chlorosis'} with low necrotic tissue (${metrics.necroticDarkPct}%).`;
    }

    // Add crop-filtered PlantDoc evidence ONLY when PlantDoc is applicable
    if (leafApplicability.applicable) {
      const pdMatch = cropMatches.find((m) =>
        m.diseaseName.toLowerCase().includes(p.split(' ')[0]) || p.includes(m.diseaseName.toLowerCase().split(' ')[0])
      );
      if (pdMatch) score += pdMatch.probability * 0.65;
      const pathMatch = pathogenCropMatches.find((m) =>
        m.diseaseName.toLowerCase().includes(p.split(' ')[0]) || p.includes(m.diseaseName.toLowerCase().split(' ')[0])
      );
      if (pathMatch) score += pathMatch.probability * 0.55;
    }

    // Growth-stage relevance so vegetative foliage scans don't falsely pick fruit-only rots
    if (
      (growthStage === 'seedling' || growthStage === 'vegetative') &&
      (p.includes('fruit borer') || p.includes('blossom end rot') || p.includes('flower drop') || p.includes('heat blossom'))
    ) {
      score -= 0.14;
    } else if (
      (growthStage === 'flowering' || growthStage === 'fruit_set' || growthStage === 'bud_initiation') &&
      (p.includes('bud') || p.includes('blossom') || p.includes('flower') || p.includes('borer') || p.includes('fruit'))
    ) {
      score += 0.08;
    }

    // Honor farmer's field notes if mentioned
    const keywords = p.split(/[\s/()-]+/).filter((w) => w.length >= 4);
    if (keywords.some((kw) => notesLower.includes(kw))) {
      score += 0.35;
    }

    // Rulebook check: boost abiotic/heat/drop candidates when past 72h weather/soil crossed physiological drop thresholds
    if (
      physiologicalRulebook?.nonFungalAbioticPrimary &&
      metrics.necroticDarkPct < 10 &&
      metrics.rustOrangePct < 5 &&
      metrics.powderyWhitePct < 12 &&
      metrics.waterSoakedPct < 10 &&
      (p.includes('heat') || p.includes('drop') || p.includes('blossom') || p.includes('end rot'))
    ) {
      score += 0.42;
      cue = `${cue} Confirmed 72h abiotic stress (${physiologicalRulebook.triggeredThresholds.map((t) => t.title).slice(0, 2).join('; ')}).`;
    }

    candidates.push({ name: prob, score, featureCue: cue });
  }

  // If 72h physiological thresholds triggered cleanly without heavy fungal lesions, ensure explicit abiotic/flower-drop candidate is evaluated before blaming fungus
  if (
    physiologicalRulebook?.nonFungalAbioticPrimary &&
    (isFlower || metrics.affectedPct < 16) &&
    metrics.necroticDarkPct < 10 &&
    metrics.rustOrangePct < 5 &&
    metrics.powderyWhitePct < 12 &&
    metrics.waterSoakedPct < 10
  ) {
    const abioticSummary = physiologicalRulebook.triggeredThresholds
      .filter((t) => t.category === 'abiotic_weather' || t.category === 'soil_moisture')
      .map((t) => t.title)
      .slice(0, 2)
      .join(' & ');
    candidates.push({
      name: `Abiotic / Physiological Flower Drop (${abioticSummary || '72h Weather/Soil Stress'})`,
      score: 0.95,
      featureCue: physiologicalRulebook.diagnosticGuidanceBeforeFungicideEn,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const visualCondition = classifyProblemSignature(top.name);

  if (visualCondition === 'healthy') {
    severityLevel = 'none';
  } else if (severityLevel === 'none') {
    severityLevel = 'low';
  }

  // Calibrate probability distribution across top 3 differentials
  const top3 = candidates.slice(0, 3);
  const scoreSum = top3.reduce((acc, c) => acc + Math.max(0.05, c.score), 0) || 1;
  const differentialDiagnoses: DifferentialDiagnosisItem[] = top3.map((c) => ({
    conditionName: c.name,
    category: classifyProblemSignature(c.name),
    probabilityPct: Math.max(5, Math.min(92, Math.round((Math.max(0.05, c.score) / scoreSum) * 100))),
    distinguishingFeature: c.featureCue,
  }));

  // Honest calibrated confidence (never artificially >0.72 on flowers per Test #20)
  let rawConf = Math.max(0.46, Math.min(0.84, 0.44 + top.score * 0.42));
  if (isFlower && rawConf > 0.72) rawConf = 0.72;
  if (!leafApplicability.applicable && rawConf > 0.72) rawConf = 0.72;
  const calibratedConfidence = Number(rawConf.toFixed(2));

  const remedies = buildSpecificRemedies(
    cropProfile.nameEn,
    top.name,
    visualCondition,
    growthStage,
    effectiveAffectedPct
  );

  const undersideShotNeeded =
    visualCondition === 'insect_damage' ||
    top.name.toLowerCase().includes('downy') ||
    top.name.toLowerCase().includes('mold') ||
    (effectiveAffectedPct >= 4 && effectiveAffectedPct < 14);

  const evidenceObservations = [
    top.featureCue,
    `Tissue breakdown: ${metrics.healthyGreenPct}% green foliage, ${metrics.chloroticYellowPct}% chlorotic yellow, ${metrics.necroticDarkPct}% dark necrotic spots${metrics.rustOrangePct > 2 ? `, ${metrics.rustOrangePct}% rust-orange tones` : ''}${metrics.powderyWhitePct > 4 ? `, ${metrics.powderyWhitePct}% pale surface patches` : ''}.`,
    ...(physiologicalRulebook && physiologicalRulebook.triggeredThresholds.length > 0
      ? [physiologicalRulebook.diagnosticGuidanceBeforeFungicideEn, physiologicalRulebook.micronutrientAdvisoryEn]
      : []),
    undersideShotNeeded
      ? 'Recommended next capture: photograph the leaf underside or bud base at 15 cm to confirm hidden mites, thrips, or fungal fuzz.'
      : cropProfile.scoutingNoteEn,
  ];

  const visualSymptomsSeen =
    visualCondition === 'healthy'
      ? `Uniform green ${cropProfile.nameEn} tissue (${metrics.healthyGreenPct}% healthy foliage area, minimal spots).`
      : `${top.featureCue} Estimated affected tissue: ${affectedAreaEstimate}.`;

  const plainExplanationEn =
    visualCondition === 'healthy'
      ? `${cropProfile.nameEn} appears healthy (${Math.round(calibratedConfidence * 100)}% visual match) with uniform green tissue and no active lesions.`
      : `${cropProfile.nameEn} shows signs matching ${top.name} (${Math.round(calibratedConfidence * 100)}% tissue-pattern match, ${severityLevel} severity). ${remedies.immediateAction}`;

  const plainExplanationKn =
    visualCondition === 'healthy'
      ? `${cropProfile.nameEn} ಗಿಡವು ಆರೋಗ್ಯಕರವಾಗಿ ಕಾಣುತ್ತಿದೆ. ನಿಯಮಿತ ಬೆಳಗಿನ ಪರಿಶೀಲನೆ ಮುಂದುವರಿಸಿ.`
      : `${cropProfile.nameEn} ಬೆಳೆಯಲ್ಲಿ ${top.name} ಲಕ್ಷಣಗಳು (${severityLevel} ತೀವ್ರತೆ) ಕಂಡುಬಂದಿವೆ. ${remedies.immediateAction}`;

  return {
    visualCondition,
    detectedProblemName: top.name,
    problemCategory:
      visualCondition === 'healthy'
        ? 'healthy'
        : visualCondition === 'suspected_bacterial'
          ? 'bacterial_disease'
          : visualCondition === 'suspected_viral'
            ? 'viral_disease'
            : visualCondition === 'insect_damage'
              ? 'pest_insect'
              : visualCondition === 'nutrient_stress'
                ? 'nutrient_deficiency'
                : visualCondition === 'abiotic_stress'
                  ? 'water_or_heat_stress'
                  : 'fungal_disease',
    severityLevel,
    affectedAreaEstimate,
    calibratedConfidence,
    visualSymptomsSeen,
    evidenceObservations,
    immediateAction: remedies.immediateAction,
    organicOption: remedies.organicOption,
    chemicalOption: remedies.chemicalOption,
    economicThreshold: remedies.economicThreshold,
    culturalOrganicActions: remedies.culturalOrganicActions,
    differentialDiagnoses,
    boundingRegion: visualCondition === 'healthy' ? null : metrics.boundingRegion,
    plainExplanationEn,
    plainExplanationKn,
    undersideShotNeeded,
  };
}
