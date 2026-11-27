import { type CropCategory, getCropProfile } from './cropRegistry.ts';

export interface MonthlyClimateNormal {
  monthIndex: number; // 0..11 (Jan..Dec)
  monthLabel: string;
  avgTempMinC: number;
  avgTempMaxC: number;
  avgTempMeanC: number;
  totalRainfallMm: number;
  avgHumidityPct: number;
  frostDays: number;
  heatStressDays: number;
  sampleDays: number;
}

export interface ForecastDay {
  date: string;
  tempMinC: number | null;
  tempMaxC: number | null;
  precipitationMm: number;
  relativeHumidityMean?: number | null;
}

export interface HistoricalClimateSummary {
  source: string;
  isFallback: boolean;
  latitude: number;
  longitude: number;
  periodStart: string;
  periodEnd: string;
  fetchedAt: string;
  monthlyNormals: MonthlyClimateNormal[];
  recent7dAvgTempC: number | null;
  recent7dTotalRainMm: number;
  recent7dAvgHumidityPct: number | null;
  next7dForecast: ForecastDay[];
}

export interface CropLifecycleSpec {
  daysToMaturityMin: number;
  daysToMaturityMax: number;
  harvestWindowDays: number;
  optimalTempMinC: number;
  optimalTempMaxC: number;
  frostSensitive: boolean;
  idealMonthlyRainMinMm: number;
  idealMonthlyRainMaxMm: number;
  fungalHumidityRiskPct: number;
  recommendedSeasons: string;
  cropRotationFamily: string;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CROP_LIFECYCLE_MAP: Record<string, CropLifecycleSpec> = {
  tomato: {
    daysToMaturityMin: 95,
    daysToMaturityMax: 120,
    harvestWindowDays: 28,
    optimalTempMinC: 18,
    optimalTempMaxC: 31,
    frostSensitive: true,
    idealMonthlyRainMinMm: 35,
    idealMonthlyRainMaxMm: 140,
    fungalHumidityRiskPct: 84,
    recommendedSeasons: 'Kharif (Jun–Jul), Rabi (Oct–Nov), Summer (Jan–Feb)',
    cropRotationFamily: 'Solanaceae',
  },
  chilli: {
    daysToMaturityMin: 110,
    daysToMaturityMax: 145,
    harvestWindowDays: 35,
    optimalTempMinC: 20,
    optimalTempMaxC: 33,
    frostSensitive: true,
    idealMonthlyRainMinMm: 40,
    idealMonthlyRainMaxMm: 150,
    fungalHumidityRiskPct: 84,
    recommendedSeasons: 'Kharif (Jun–Jul), Rabi (Sep–Oct), Summer (Jan)',
    cropRotationFamily: 'Solanaceae',
  },
  brinjal: {
    daysToMaturityMin: 105,
    daysToMaturityMax: 135,
    harvestWindowDays: 30,
    optimalTempMinC: 20,
    optimalTempMaxC: 33,
    frostSensitive: true,
    idealMonthlyRainMinMm: 40,
    idealMonthlyRainMaxMm: 145,
    fungalHumidityRiskPct: 85,
    recommendedSeasons: 'Kharif (Jun–Jul), Rabi (Oct–Nov), Summer (Jan–Feb)',
    cropRotationFamily: 'Solanaceae',
  },
  potato: {
    daysToMaturityMin: 85,
    daysToMaturityMax: 110,
    harvestWindowDays: 14,
    optimalTempMinC: 14,
    optimalTempMaxC: 25,
    frostSensitive: true,
    idealMonthlyRainMinMm: 30,
    idealMonthlyRainMaxMm: 120,
    fungalHumidityRiskPct: 82,
    recommendedSeasons: 'Rabi / Cool Season (Oct–Nov) or Kharif Hills (Jun)',
    cropRotationFamily: 'Solanaceae',
  },
  onion: {
    daysToMaturityMin: 105,
    daysToMaturityMax: 130,
    harvestWindowDays: 14,
    optimalTempMinC: 15,
    optimalTempMaxC: 29,
    frostSensitive: false,
    idealMonthlyRainMinMm: 20,
    idealMonthlyRainMaxMm: 100,
    fungalHumidityRiskPct: 80,
    recommendedSeasons: 'Kharif (Jun–Jul), Late Kharif (Aug–Sep), Rabi (Nov–Dec)',
    cropRotationFamily: 'Amaryllidaceae',
  },
  rice: {
    daysToMaturityMin: 115,
    daysToMaturityMax: 140,
    harvestWindowDays: 12,
    optimalTempMinC: 22,
    optimalTempMaxC: 35,
    frostSensitive: true,
    idealMonthlyRainMinMm: 120,
    idealMonthlyRainMaxMm: 340,
    fungalHumidityRiskPct: 88,
    recommendedSeasons: 'Kharif (Jun–Jul) & Rabi / Summer Paddy (Dec–Jan)',
    cropRotationFamily: 'Poaceae',
  },
  cotton: {
    daysToMaturityMin: 150,
    daysToMaturityMax: 175,
    harvestWindowDays: 30,
    optimalTempMinC: 21,
    optimalTempMaxC: 35,
    frostSensitive: true,
    idealMonthlyRainMinMm: 60,
    idealMonthlyRainMaxMm: 180,
    fungalHumidityRiskPct: 85,
    recommendedSeasons: 'Kharif Rainfed / Irrigated (May–Jul)',
    cropRotationFamily: 'Malvaceae',
  },
  marigold: {
    daysToMaturityMin: 65,
    daysToMaturityMax: 85,
    harvestWindowDays: 30,
    optimalTempMinC: 16,
    optimalTempMaxC: 30,
    frostSensitive: true,
    idealMonthlyRainMinMm: 30,
    idealMonthlyRainMaxMm: 130,
    fungalHumidityRiskPct: 83,
    recommendedSeasons: 'Monsoon (Jun–Jul), Winter (Sep–Oct), Summer (Jan–Feb)',
    cropRotationFamily: 'Asteraceae',
  },
  jasmine: {
    daysToMaturityMin: 150,
    daysToMaturityMax: 190,
    harvestWindowDays: 45,
    optimalTempMinC: 19,
    optimalTempMaxC: 34,
    frostSensitive: true,
    idealMonthlyRainMinMm: 45,
    idealMonthlyRainMaxMm: 170,
    fungalHumidityRiskPct: 85,
    recommendedSeasons: 'Monsoon Planting (Jun–Aug) or Spring (Feb–Mar)',
    cropRotationFamily: 'Oleaceae',
  },
  rose: {
    daysToMaturityMin: 90,
    daysToMaturityMax: 120,
    harvestWindowDays: 35,
    optimalTempMinC: 15,
    optimalTempMaxC: 28,
    frostSensitive: false,
    idealMonthlyRainMinMm: 30,
    idealMonthlyRainMaxMm: 120,
    fungalHumidityRiskPct: 82,
    recommendedSeasons: 'Post-Monsoon (Sep–Nov) or Early Spring (Jan–Feb)',
    cropRotationFamily: 'Rosaceae',
  },
  maize: {
    daysToMaturityMin: 95,
    daysToMaturityMax: 115,
    harvestWindowDays: 14,
    optimalTempMinC: 19,
    optimalTempMaxC: 33,
    frostSensitive: true,
    idealMonthlyRainMinMm: 60,
    idealMonthlyRainMaxMm: 180,
    fungalHumidityRiskPct: 85,
    recommendedSeasons: 'Kharif (Jun–Jul) & Rabi (Oct–Nov)',
    cropRotationFamily: 'Poaceae',
  },
  soybean: {
    daysToMaturityMin: 90,
    daysToMaturityMax: 110,
    harvestWindowDays: 12,
    optimalTempMinC: 20,
    optimalTempMaxC: 32,
    frostSensitive: true,
    idealMonthlyRainMinMm: 70,
    idealMonthlyRainMaxMm: 200,
    fungalHumidityRiskPct: 85,
    recommendedSeasons: 'Kharif (Jun–Jul)',
    cropRotationFamily: 'Fabaceae',
  },
  groundnut: {
    daysToMaturityMin: 105,
    daysToMaturityMax: 125,
    harvestWindowDays: 12,
    optimalTempMinC: 21,
    optimalTempMaxC: 34,
    frostSensitive: true,
    idealMonthlyRainMinMm: 50,
    idealMonthlyRainMaxMm: 175,
    fungalHumidityRiskPct: 85,
    recommendedSeasons: 'Kharif (Jun–Jul) & Summer (Jan–Feb)',
    cropRotationFamily: 'Fabaceae',
  },
  pomegranate: {
    daysToMaturityMin: 150,
    daysToMaturityMax: 180,
    harvestWindowDays: 25,
    optimalTempMinC: 18,
    optimalTempMaxC: 35,
    frostSensitive: false,
    idealMonthlyRainMinMm: 25,
    idealMonthlyRainMaxMm: 115,
    fungalHumidityRiskPct: 80,
    recommendedSeasons: 'Mrig Bahar (Jun–Jul), Hasta Bahar (Sep–Oct), Ambe Bahar (Jan–Feb)',
    cropRotationFamily: 'Lythraceae',
  },
  turmeric: {
    daysToMaturityMin: 210,
    daysToMaturityMax: 245,
    harvestWindowDays: 21,
    optimalTempMinC: 20,
    optimalTempMaxC: 33,
    frostSensitive: true,
    idealMonthlyRainMinMm: 90,
    idealMonthlyRainMaxMm: 260,
    fungalHumidityRiskPct: 88,
    recommendedSeasons: 'Pre-Monsoon / Kharif (May–Jun)',
    cropRotationFamily: 'Zingiberaceae',
  },
};

const CATEGORY_DEFAULTS: Record<CropCategory, CropLifecycleSpec> = {
  Vegetables: {
    daysToMaturityMin: 75,
    daysToMaturityMax: 105,
    harvestWindowDays: 20,
    optimalTempMinC: 18,
    optimalTempMaxC: 31,
    frostSensitive: true,
    idealMonthlyRainMinMm: 35,
    idealMonthlyRainMaxMm: 145,
    fungalHumidityRiskPct: 84,
    recommendedSeasons: 'Kharif (Jun–Jul), Rabi (Oct–Nov), Summer (Jan–Feb)',
    cropRotationFamily: 'Vegetables',
  },
  'Fruits & Orchards': {
    daysToMaturityMin: 135,
    daysToMaturityMax: 175,
    harvestWindowDays: 25,
    optimalTempMinC: 18,
    optimalTempMaxC: 34,
    frostSensitive: true,
    idealMonthlyRainMinMm: 40,
    idealMonthlyRainMaxMm: 165,
    fungalHumidityRiskPct: 84,
    recommendedSeasons: 'Monsoon (Jun–Aug) or Post-Monsoon Bahar (Oct–Nov)',
    cropRotationFamily: 'Orchard Perennial',
  },
  'Flowers & Ornamentals': {
    daysToMaturityMin: 70,
    daysToMaturityMax: 95,
    harvestWindowDays: 30,
    optimalTempMinC: 16,
    optimalTempMaxC: 30,
    frostSensitive: true,
    idealMonthlyRainMinMm: 30,
    idealMonthlyRainMaxMm: 135,
    fungalHumidityRiskPct: 82,
    recommendedSeasons: 'Monsoon (Jun–Jul), Post-Monsoon (Sep–Oct), Winter (Jan)',
    cropRotationFamily: 'Ornamentals',
  },
  'Cereals & Millets': {
    daysToMaturityMin: 100,
    daysToMaturityMax: 125,
    harvestWindowDays: 14,
    optimalTempMinC: 20,
    optimalTempMaxC: 34,
    frostSensitive: true,
    idealMonthlyRainMinMm: 60,
    idealMonthlyRainMaxMm: 220,
    fungalHumidityRiskPct: 86,
    recommendedSeasons: 'Kharif (Jun–Jul) & Rabi (Oct–Nov)',
    cropRotationFamily: 'Poaceae',
  },
  'Pulses & Oilseeds': {
    daysToMaturityMin: 95,
    daysToMaturityMax: 120,
    harvestWindowDays: 14,
    optimalTempMinC: 19,
    optimalTempMaxC: 33,
    frostSensitive: true,
    idealMonthlyRainMinMm: 45,
    idealMonthlyRainMaxMm: 175,
    fungalHumidityRiskPct: 84,
    recommendedSeasons: 'Kharif (Jun–Jul) & Rabi (Oct–Nov)',
    cropRotationFamily: 'Fabaceae',
  },
  'Cash & Plantation Crops': {
    daysToMaturityMin: 150,
    daysToMaturityMax: 190,
    harvestWindowDays: 28,
    optimalTempMinC: 20,
    optimalTempMaxC: 34,
    frostSensitive: true,
    idealMonthlyRainMinMm: 60,
    idealMonthlyRainMaxMm: 220,
    fungalHumidityRiskPct: 86,
    recommendedSeasons: 'Monsoon (Jun–Jul) & Spring (Feb–Mar)',
    cropRotationFamily: 'Plantation',
  },
  Spices: {
    daysToMaturityMin: 180,
    daysToMaturityMax: 225,
    harvestWindowDays: 21,
    optimalTempMinC: 20,
    optimalTempMaxC: 32,
    frostSensitive: true,
    idealMonthlyRainMinMm: 80,
    idealMonthlyRainMaxMm: 250,
    fungalHumidityRiskPct: 87,
    recommendedSeasons: 'Pre-Monsoon / Early Kharif (May–Jun)',
    cropRotationFamily: 'Spices',
  },
};

export function getCropLifecycleSpec(cropName: string): CropLifecycleSpec {
  const profile = getCropProfile(cropName);
  return CROP_LIFECYCLE_MAP[profile.id] || CATEGORY_DEFAULTS[profile.category] || CATEGORY_DEFAULTS.Vegetables;
}

function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime() + days * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

const STAGE_PROGRESS_RATIO: Record<string, number> = {
  seedling: 0.14,
  vegetative: 0.34,
  bud_initiation: 0.56,
  flowering: 0.72,
  fruit_set: 0.86,
  maturity: 0.98,
};

export function buildRegionalBaselineClimate(lat: number, lng: number, reason: string): HistoricalClimateSummary {
  const now = new Date();
  const start = new Date(now.getTime() - 365 * 86400 * 1000);
  // Tropical/subtropical Deccan/Indian monsoon baseline curve adjusted smoothly by latitude
  const absLat = Math.abs(lat);
  const latCoolOffset = Math.max(0, (absLat - 15) * 0.25);
  const monthlyNormals: MonthlyClimateNormal[] = [
    { monthIndex: 0, monthLabel: 'Jan', avgTempMinC: 14.5 - latCoolOffset, avgTempMaxC: 28.5 - latCoolOffset, avgTempMeanC: 21.5 - latCoolOffset, totalRainfallMm: 6, avgHumidityPct: 58, frostDays: absLat > 26 ? 1 : 0, heatStressDays: 0, sampleDays: 31 },
    { monthIndex: 1, monthLabel: 'Feb', avgTempMinC: 16.0 - latCoolOffset, avgTempMaxC: 31.0 - latCoolOffset, avgTempMeanC: 23.5 - latCoolOffset, totalRainfallMm: 8, avgHumidityPct: 52, frostDays: 0, heatStressDays: 1, sampleDays: 28 },
    { monthIndex: 2, monthLabel: 'Mar', avgTempMinC: 19.0 - latCoolOffset * 0.6, avgTempMaxC: 34.5 - latCoolOffset * 0.4, avgTempMeanC: 26.8 - latCoolOffset * 0.5, totalRainfallMm: 14, avgHumidityPct: 48, frostDays: 0, heatStressDays: 8, sampleDays: 31 },
    { monthIndex: 3, monthLabel: 'Apr', avgTempMinC: 21.5, avgTempMaxC: 36.0, avgTempMeanC: 28.8, totalRainfallMm: 36, avgHumidityPct: 55, frostDays: 0, heatStressDays: 16, sampleDays: 30 },
    { monthIndex: 4, monthLabel: 'May', avgTempMinC: 22.0, avgTempMaxC: 34.8, avgTempMeanC: 28.4, totalRainfallMm: 78, avgHumidityPct: 64, frostDays: 0, heatStressDays: 12, sampleDays: 31 },
    { monthIndex: 5, monthLabel: 'Jun', avgTempMinC: 21.0, avgTempMaxC: 29.0, avgTempMeanC: 25.0, totalRainfallMm: 185, avgHumidityPct: 82, frostDays: 0, heatStressDays: 0, sampleDays: 30 },
    { monthIndex: 6, monthLabel: 'Jul', avgTempMinC: 20.5, avgTempMaxC: 27.2, avgTempMeanC: 23.9, totalRainfallMm: 245, avgHumidityPct: 88, frostDays: 0, heatStressDays: 0, sampleDays: 31 },
    { monthIndex: 7, monthLabel: 'Aug', avgTempMinC: 20.3, avgTempMaxC: 27.4, avgTempMeanC: 23.9, totalRainfallMm: 190, avgHumidityPct: 86, frostDays: 0, heatStressDays: 0, sampleDays: 31 },
    { monthIndex: 8, monthLabel: 'Sep', avgTempMinC: 20.1, avgTempMaxC: 28.6, avgTempMeanC: 24.4, totalRainfallMm: 142, avgHumidityPct: 81, frostDays: 0, heatStressDays: 0, sampleDays: 30 },
    { monthIndex: 9, monthLabel: 'Oct', avgTempMinC: 19.2, avgTempMaxC: 29.5, avgTempMeanC: 24.4, totalRainfallMm: 108, avgHumidityPct: 74, frostDays: 0, heatStressDays: 0, sampleDays: 31 },
    { monthIndex: 10, monthLabel: 'Nov', avgTempMinC: 16.8 - latCoolOffset * 0.6, avgTempMaxC: 28.8 - latCoolOffset * 0.5, avgTempMeanC: 22.8 - latCoolOffset * 0.5, totalRainfallMm: 32, avgHumidityPct: 66, frostDays: 0, heatStressDays: 0, sampleDays: 30 },
    { monthIndex: 11, monthLabel: 'Dec', avgTempMinC: 14.8 - latCoolOffset, avgTempMaxC: 28.0 - latCoolOffset, avgTempMeanC: 21.4 - latCoolOffset, totalRainfallMm: 12, avgHumidityPct: 61, frostDays: absLat > 26 ? 1 : 0, heatStressDays: 0, sampleDays: 31 },
  ];

  return {
    source: `Regional Climate Baseline (${reason})`,
    isFallback: true,
    latitude: lat,
    longitude: lng,
    periodStart: start.toISOString().slice(0, 10),
    periodEnd: now.toISOString().slice(0, 10),
    fetchedAt: now.toISOString(),
    monthlyNormals,
    recent7dAvgTempC: 23.5,
    recent7dTotalRainMm: 18,
    recent7dAvgHumidityPct: 68,
    next7dForecast: [],
  };
}

export interface PlantingWindowRecommendation {
  monthIndex: number;
  monthLabel: string;
  year: number;
  recommendedStartDate: string;
  recommendedEndDate: string;
  suitabilityScore: number; // 0..100
  rating: 'ideal' | 'good' | 'caution' | 'avoid';
  avgTempRangeC: string;
  expectedRainfallMm: number;
  avgHumidityPct: number;
  rationale: string;
}

export interface HarvestWindowRecommendation {
  das: number | null;
  currentWeek: number | null;
  progressPct: number;
  estimatedMaturityDays: string;
  baseHarvestStart: string;
  baseHarvestEnd: string;
  recommendedHarvestStart: string;
  recommendedHarvestEnd: string;
  status: 'on_schedule' | 'recovery_buffer_added' | 'early_salvage_advised' | 'ready_now';
  healthAdjustmentDays: number;
  healthImpactNote: string;
  weatherTimingNote: string;
  actionChecklist: string[];
}

export interface PlantingAndHarvestPlan {
  crop: string;
  variety: string;
  growthStage: string;
  irrigationMethod: string;
  plantingDateUsed: string | null;
  plantingDateEstimated: boolean;
  lifecycleSpec: CropLifecycleSpec;
  observationSummary: {
    totalObservations: number;
    healthyCount: number;
    stressedOrInfectedCount: number;
    recentActiveIssues: string[];
    healthScorePct: number;
    latestCondition: string;
    latestObservedAt: string | null;
  };
  harvestPlan: HarvestWindowRecommendation;
  monthlySuitability: PlantingWindowRecommendation[];
  topPlantingWindows: PlantingWindowRecommendation[];
  diseaseCarryoverGapDays: number;
  diseaseCarryoverNote: string;
}

export function computePlantingAndHarvestPlan(params: {
  crop: string;
  variety?: string;
  plantingDate?: string | null;
  growthStage?: string;
  areaAcres?: number | null;
  irrigationMethod?: string;
  climate: HistoricalClimateSummary;
  observations: Array<{
    id?: number;
    crop?: string;
    visualCondition?: string;
    confidence?: number;
    capturedAt?: string;
    createdAt?: string;
    fusionBreakdown?: any;
  }>;
  referenceDate?: Date;
}): PlantingAndHarvestPlan {
  const refDate = params.referenceDate ? new Date(params.referenceDate) : new Date();
  const profile = getCropProfile(params.crop);
  const spec = getCropLifecycleSpec(params.crop);
  const growthStage = params.growthStage || 'flowering';
  const irrigation = (params.irrigationMethod || 'drip').toLowerCase();
  const hasSupplementalIrrigation = irrigation === 'drip' || irrigation === 'sprinkler' || irrigation === 'furrow';

  // 1. Analyze current recorded crop health observations
  const obsList = [...(params.observations || [])].sort((a, b) =>
    String(b.capturedAt || b.createdAt || '').localeCompare(String(a.capturedAt || a.createdAt || ''))
  );
  const totalObservations = obsList.length;
  let healthyCount = 0;
  let stressedOrInfectedCount = 0;
  let fungalOrBacterialCount = 0;
  let severeCount = 0;
  const issueSet = new Set<string>();

  for (const obs of obsList) {
    const cond = String(obs.visualCondition || 'uncertain').toLowerCase();
    const stage3 = obs.fusionBreakdown?.stage3VisualAssessment;
    const severity = String(stage3?.severityLevel || '').toLowerCase();
    const problemName = stage3?.detectedProblemName || cond.replace(/_/g, ' ');

    if (cond === 'healthy') {
      healthyCount += 1;
    } else if (cond !== 'uncertain' && cond !== 'natural_senescence') {
      stressedOrInfectedCount += 1;
      issueSet.add(problemName);
      if (cond === 'suspected_fungal' || cond === 'suspected_bacterial') {
        fungalOrBacterialCount += 1;
      }
      if (severity === 'severe' || severity === 'high') {
        severeCount += 1;
      }
    }
  }

  const healthScorePct =
    totalObservations === 0
      ? 100
      : Math.max(15, Math.round(((healthyCount + 0.35 * (totalObservations - healthyCount - stressedOrInfectedCount)) / totalObservations) * 100));

  const latestObs = obsList[0] || null;
  const latestCondition = latestObs
    ? String(latestObs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName || latestObs.visualCondition || 'No recent scans').replace(/_/g, ' ')
    : 'No scans recorded yet';

  // 2. Compute DAS & Harvest Window
  const avgMaturityDays = Math.round((spec.daysToMaturityMin + spec.daysToMaturityMax) / 2);
  let effectivePlantingDate: Date;
  let plantingDateEstimated = false;
  let plantingDateUsed: string | null = null;

  if (params.plantingDate && /^\d{4}-\d{2}-\d{2}/.test(params.plantingDate)) {
    const parsed = new Date(`${params.plantingDate.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      effectivePlantingDate = parsed;
      plantingDateUsed = params.plantingDate.slice(0, 10);
    } else {
      plantingDateEstimated = true;
      const ratio = STAGE_PROGRESS_RATIO[growthStage] ?? 0.55;
      effectivePlantingDate = new Date(refDate.getTime() - Math.round(avgMaturityDays * ratio) * 86400 * 1000);
    }
  } else {
    plantingDateEstimated = true;
    const ratio = STAGE_PROGRESS_RATIO[growthStage] ?? 0.55;
    effectivePlantingDate = new Date(refDate.getTime() - Math.round(avgMaturityDays * ratio) * 86400 * 1000);
  }

  const das = Math.max(0, Math.round((refDate.getTime() - effectivePlantingDate.getTime()) / 86400000));
  const currentWeek = Math.max(1, Math.ceil((das + 1) / 7));
  const progressPct = Math.min(100, Math.max(4, Math.round((das / avgMaturityDays) * 100)));

  const baseHarvestStart = addDaysIso(effectivePlantingDate, spec.daysToMaturityMin);
  const baseHarvestEnd = addDaysIso(effectivePlantingDate, spec.daysToMaturityMax + spec.harvestWindowDays);

  // Upcoming 7-day weather & forecast risk
  const forecastRainSum = params.climate.next7dForecast.reduce((acc, d) => acc + (d.precipitationMm || 0), 0);
  const forecastMaxRh = params.climate.next7dForecast.reduce(
    (max, d) => Math.max(max, d.relativeHumidityMean ?? 0),
    params.climate.recent7dAvgHumidityPct ?? 65
  );
  const dryForecastDay = params.climate.next7dForecast.find((d) => (d.precipitationMm || 0) < 3);

  let healthAdjustmentDays = 0;
  let harvestStatus: HarvestWindowRecommendation['status'] = das >= spec.daysToMaturityMin ? 'ready_now' : 'on_schedule';
  let healthImpactNote = 'Recorded scans show healthy crop vigor; harvest window tracks standard crop maturity.';
  const actionChecklist: string[] = [];

  if (stressedOrInfectedCount > 0) {
    if ((growthStage === 'maturity' || growthStage === 'fruit_set' || das >= spec.daysToMaturityMin - 10) && (fungalOrBacterialCount > 0 || severeCount > 0)) {
      // Crop is near harvest and has active blight/bacterial/severe issue -> advise selective early harvest before spread
      healthAdjustmentDays = -5;
      harvestStatus = 'early_salvage_advised';
      healthImpactNote = `Active plant stress (${Array.from(issueSet).slice(0, 2).join(', ')}) detected near maturity. Pick healthy, marketable produce 4–5 days earlier than scheduled and cull infected tissue to prevent spread.`;
      actionChecklist.push('Harvest mature, symptom-free produce early in dry morning hours before lesions spread.');
      actionChecklist.push('Separate affected pods/fruits/flowers and sanitize crates between field zones.');
    } else {
      // Earlier growth stage with infection/stress -> recovery buffer + pause heavy nitrogen
      healthAdjustmentDays = severeCount > 0 ? 10 : 6;
      harvestStatus = 'recovery_buffer_added';
      healthImpactNote = `${stressedOrInfectedCount} scan(s) flagged ${Array.from(issueSet).slice(0, 2).join(', ')}. Added a +${healthAdjustmentDays}-day recovery & pre-harvest safety buffer; pause heavy nitrogen/urea top-dressing during active stress.`;
      actionChecklist.push('Pause high-nitrogen urea top-dressing until new foliage emerges symptom-free.');
      actionChecklist.push('Re-scan 5–6 tagged plants across field zones after 5–7 days to confirm recovery.');
    }
  } else {
    actionChecklist.push('Continue weekly 5-zone scouting to verify uniform ripening before peak harvest.');
  }

  let recommendedStartObj = new Date(effectivePlantingDate.getTime() + (spec.daysToMaturityMin + healthAdjustmentDays) * 86400 * 1000);
  if (recommendedStartObj.getTime() < refDate.getTime()) {
    recommendedStartObj = new Date(refDate);
  }
  const recommendedEndObj = new Date(
    Math.max(
      recommendedStartObj.getTime() + spec.harvestWindowDays * 86400 * 1000,
      effectivePlantingDate.getTime() + (spec.daysToMaturityMax + healthAdjustmentDays + spec.harvestWindowDays) * 86400 * 1000
    )
  );

  let weatherTimingNote = `Historical 7-day temp averaged ${params.climate.recent7dAvgTempC ?? '—'}°C with ${params.climate.recent7dTotalRainMm} mm rain.`;
  if (forecastRainSum > 20 || forecastMaxRh >= spec.fungalHumidityRiskPct) {
    weatherTimingNote = `Upcoming 7-day forecast shows ${forecastRainSum.toFixed(0)} mm rain / peak ${Math.round(forecastMaxRh)}% RH. ${
      dryForecastDay
        ? `Target dry harvest window around ${dryForecastDay.date} and postpone foliar sprays right before rain.`
        : 'Harvest during dry morning breaks to minimize post-harvest rot.'
    }`;
    actionChecklist.push('Avoid harvesting wet foliage/flowers; allow morning dew to dry first.');
  } else if (dryForecastDay) {
    weatherTimingNote = `Favorable dry conditions ahead (${forecastRainSum.toFixed(1)} mm 7-day rain). Ideal picking window starts around ${dryForecastDay.date}.`;
  }

  // 3. Evaluate disease carryover gap before next planting
  let diseaseCarryoverGapDays = 0;
  let diseaseCarryoverNote = 'No active crop infection recorded—standard land preparation applies before the next planting cycle.';
  if (fungalOrBacterialCount > 0 || severeCount > 0) {
    diseaseCarryoverGapDays = severeCount > 0 ? 21 : 14;
    diseaseCarryoverNote = `Recent scans recorded ${Array.from(issueSet).slice(0, 2).join(', ')}. Allow a ${diseaseCarryoverGapDays}-day field sanitation, residue removal, and solarization gap—or rotate out of ${spec.cropRotationFamily} before replanting.`;
  } else if (stressedOrInfectedCount > 0) {
    diseaseCarryoverGapDays = 7;
    diseaseCarryoverNote = `Minor pest/nutrient stress recorded (${Array.from(issueSet).slice(0, 2).join(', ')}). Incorporate balanced compost/soil test correction and allow a 7-day bed rest before next sowing.`;
  }

  // 4. Score upcoming 12 months based on real historical climate normals
  const curMonth = refDate.getUTCMonth();
  const curYear = refDate.getUTCFullYear();
  const monthlySuitability: PlantingWindowRecommendation[] = [];

  for (let offset = 0; offset < 12; offset++) {
    const mIdx = (curMonth + offset) % 12;
    const year = curYear + Math.floor((curMonth + offset) / 12);
    const normal = params.climate.monthlyNormals.find((n) => n.monthIndex === mIdx) || params.climate.monthlyNormals[mIdx];

    let score = 100;
    const reasons: string[] = [];

    // Thermal fit
    if (normal.avgTempMaxC > spec.optimalTempMaxC + 2) {
      const penalty = Math.min(40, Math.round((normal.avgTempMaxC - spec.optimalTempMaxC) * 6));
      score -= penalty;
      reasons.push(`high daytime heat (${normal.avgTempMaxC.toFixed(1)}°C avg max)`);
    }
    if (normal.avgTempMinC < spec.optimalTempMinC - 2) {
      const penalty = Math.min(35, Math.round((spec.optimalTempMinC - normal.avgTempMinC) * 6));
      score -= penalty;
      reasons.push(`cool nights (${normal.avgTempMinC.toFixed(1)}°C avg min)`);
    }
    if (spec.frostSensitive && normal.frostDays > 0) {
      score -= Math.min(45, normal.frostDays * 15);
      reasons.push(`${normal.frostDays} historical frost day(s)`);
    }

    // Rainfall / moisture fit
    if (normal.totalRainfallMm > spec.idealMonthlyRainMaxMm) {
      const excessPenalty = Math.min(32, Math.round((normal.totalRainfallMm - spec.idealMonthlyRainMaxMm) / 5));
      score -= excessPenalty;
      reasons.push(`heavy rain (${Math.round(normal.totalRainfallMm)} mm) increases blight/rot risk`);
    } else if (normal.totalRainfallMm < spec.idealMonthlyRainMinMm) {
      const dryPenalty = hasSupplementalIrrigation
        ? Math.min(10, Math.round((spec.idealMonthlyRainMinMm - normal.totalRainfallMm) / 4))
        : Math.min(35, Math.round((spec.idealMonthlyRainMinMm - normal.totalRainfallMm) / 1.5));
      score -= dryPenalty;
      reasons.push(
        hasSupplementalIrrigation
          ? `low rain (${Math.round(normal.totalRainfallMm)} mm, covered by ${irrigation} irrigation)`
          : `dry conditions (${Math.round(normal.totalRainfallMm)} mm rain)`
      );
    }

    // Humidity disease pressure
    if (normal.avgHumidityPct >= spec.fungalHumidityRiskPct) {
      score -= 10;
      reasons.push(`humid (${Math.round(normal.avgHumidityPct)}% RH)`);
    }

    // Carryover sanitation penalty for current immediate month
    if (offset === 0 && diseaseCarryoverGapDays >= 14) {
      score -= 15;
      reasons.push(`${diseaseCarryoverGapDays}-day sanitation gap needed`);
    }

    score = Math.max(5, Math.min(99, Math.round(score)));
    const rating: PlantingWindowRecommendation['rating'] =
      score >= 82 ? 'ideal' : score >= 65 ? 'good' : score >= 45 ? 'caution' : 'avoid';

    const monthStart = new Date(Date.UTC(year, mIdx, 5));
    const earliestValid = new Date(refDate.getTime() + diseaseCarryoverGapDays * 86400 * 1000);
    const startObj = offset === 0 && monthStart.getTime() < earliestValid.getTime() ? earliestValid : monthStart;
    const endObj = new Date(Date.UTC(year, mIdx, 22));
    const finalEndObj = endObj.getTime() <= startObj.getTime() ? new Date(startObj.getTime() + 12 * 86400 * 1000) : endObj;

    monthlySuitability.push({
      monthIndex: mIdx,
      monthLabel: MONTH_NAMES[mIdx],
      year,
      recommendedStartDate: startObj.toISOString().slice(0, 10),
      recommendedEndDate: finalEndObj.toISOString().slice(0, 10),
      suitabilityScore: score,
      rating,
      avgTempRangeC: `${normal.avgTempMinC.toFixed(0)}–${normal.avgTempMaxC.toFixed(0)}°C`,
      expectedRainfallMm: Math.round(normal.totalRainfallMm),
      avgHumidityPct: Math.round(normal.avgHumidityPct),
      rationale:
        reasons.length > 0
          ? `${rating === 'ideal' || rating === 'good' ? 'Favorable overall; watch ' : 'Risk factors: '}${reasons.join(', ')}.`
          : `Optimal temperature (${normal.avgTempMinC.toFixed(0)}–${normal.avgTempMaxC.toFixed(0)}°C) and balanced moisture for ${profile.nameEn}.`,
    });
  }

  const topPlantingWindows = [...monthlySuitability]
    .sort((a, b) => b.suitabilityScore - a.suitabilityScore)
    .slice(0, 3);

  return {
    crop: profile.nameEn,
    variety: params.variety || 'Standard Variety',
    growthStage,
    irrigationMethod: irrigation,
    plantingDateUsed,
    plantingDateEstimated,
    lifecycleSpec: spec,
    observationSummary: {
      totalObservations,
      healthyCount,
      stressedOrInfectedCount,
      recentActiveIssues: Array.from(issueSet).slice(0, 4),
      healthScorePct,
      latestCondition,
      latestObservedAt: latestObs ? String(latestObs.capturedAt || latestObs.createdAt) : null,
    },
    harvestPlan: {
      das,
      currentWeek,
      progressPct,
      estimatedMaturityDays: `${spec.daysToMaturityMin}–${spec.daysToMaturityMax} days`,
      baseHarvestStart,
      baseHarvestEnd,
      recommendedHarvestStart: recommendedStartObj.toISOString().slice(0, 10),
      recommendedHarvestEnd: recommendedEndObj.toISOString().slice(0, 10),
      status: harvestStatus,
      healthAdjustmentDays,
      healthImpactNote,
      weatherTimingNote,
      actionChecklist,
    },
    monthlySuitability,
    topPlantingWindows,
    diseaseCarryoverGapDays,
    diseaseCarryoverNote,
  };
}
