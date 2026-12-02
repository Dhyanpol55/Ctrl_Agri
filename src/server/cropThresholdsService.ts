import fs from 'node:fs';
import path from 'node:path';
import type {
  CropPhysiologicalThresholdSpec,
  Past72hWeatherSoilMetrics,
  PhysiologicalRulebookAssessment,
  ShcDistrictBaseline,
  TriggeredPhysiologicalThreshold,
} from '../shared/cropThresholds.ts';

interface CropThresholdsFile {
  version: string;
  description: string;
  lookbackWindowHours: number;
  crops: Record<string, CropPhysiologicalThresholdSpec>;
}

interface ShcBaselinesFile {
  version: string;
  disclaimer: string;
  districts: Record<string, ShcDistrictBaseline>;
}

let cachedThresholdsFile: CropThresholdsFile | null = null;
let cachedShcFile: ShcBaselinesFile | null = null;

export function loadCropThresholdsRulebook(): CropThresholdsFile {
  if (cachedThresholdsFile) return cachedThresholdsFile;
  const filePath = path.resolve(process.cwd(), 'data', 'crop_thresholds.json');
  const raw = fs.readFileSync(filePath, 'utf-8');
  cachedThresholdsFile = JSON.parse(raw) as CropThresholdsFile;
  return cachedThresholdsFile;
}

export function loadShcDistrictBaselines(): ShcBaselinesFile {
  if (cachedShcFile) return cachedShcFile;
  const filePath = path.resolve(process.cwd(), 'data', 'shc_district_baselines.json');
  const raw = fs.readFileSync(filePath, 'utf-8');
  cachedShcFile = JSON.parse(raw) as ShcBaselinesFile;
  return cachedShcFile;
}

export function getCropPhysiologicalThresholds(cropName: string): CropPhysiologicalThresholdSpec {
  const book = loadCropThresholdsRulebook();
  const normalized = cropName.trim().toLowerCase();
  if (book.crops[normalized]) return book.crops[normalized];

  // Handle common spelling/synonym variants
  if (normalized.includes('chili') || normalized.includes('chilli') || normalized.includes('capsicum')) {
    return book.crops.chilli || book.crops.default;
  }
  if (normalized.includes('eggplant') || normalized.includes('brinjal')) {
    return book.crops.brinjal || book.crops.default;
  }
  if (normalized.includes('bhindi') || normalized.includes('okra')) {
    return book.crops.okra || book.crops.default;
  }

  for (const [key, spec] of Object.entries(book.crops)) {
    if (key === 'default') continue;
    if (
      normalized.includes(key) ||
      spec.cropName.toLowerCase().includes(normalized) ||
      normalized.includes(spec.cropName.toLowerCase())
    ) {
      return spec;
    }
  }
  return book.crops.default;
}

export function getShcDistrictBaseline(districtHint?: string | null, stateHint?: string | null): ShcDistrictBaseline {
  const shc = loadShcDistrictBaselines();
  const dLower = String(districtHint || '').trim().toLowerCase();
  const sLower = String(stateHint || '').trim().toLowerCase();

  if (dLower) {
    for (const [key, entry] of Object.entries(shc.districts)) {
      if (key === 'default') continue;
      if (dLower.includes(key) || entry.district.toLowerCase().includes(dLower)) {
        return entry;
      }
    }
  }
  if (sLower) {
    for (const entry of Object.values(shc.districts)) {
      if (entry.state.toLowerCase() === sLower) {
        return entry;
      }
    }
  }
  return shc.districts.default;
}

export function evaluatePhysiologicalFlowerDropRisk(params: {
  cropName: string;
  growthStage?: string;
  past72h: Past72hWeatherSoilMetrics | null;
  districtHint?: string | null;
  stateHint?: string | null;
  irrigationRegular?: string | null;
}): PhysiologicalRulebookAssessment {
  const spec = getCropPhysiologicalThresholds(params.cropName);
  const shcBaseline = getShcDistrictBaseline(params.districtHint, params.stateHint);
  const growthStage = params.growthStage || 'flowering';
  const past72h = params.past72h;

  const triggered: TriggeredPhysiologicalThreshold[] = [];

  if (past72h) {
    if (past72h.maxDayTempC !== null && past72h.maxDayTempC > spec.max_day_temp_c) {
      triggered.push({
        code: 'heat_sterility',
        title: `72h Peak Day Temp Exceeded (${past72h.maxDayTempC}°C > ${spec.max_day_temp_c}°C)`,
        observedValue: `${past72h.maxDayTempC}°C max`,
        thresholdValue: `> ${spec.max_day_temp_c}°C`,
        category: 'abiotic_weather',
        explanationEn: spec.flower_drop_triggers.heat_sterility,
      });
    }

    if (past72h.minNightTempC !== null && past72h.minNightTempC < spec.min_night_temp_c) {
      triggered.push({
        code: 'cold_night_drop',
        title: `72h Night Chill Below Threshold (${past72h.minNightTempC}°C < ${spec.min_night_temp_c}°C)`,
        observedValue: `${past72h.minNightTempC}°C min`,
        thresholdValue: `< ${spec.min_night_temp_c}°C`,
        category: 'abiotic_weather',
        explanationEn: spec.flower_drop_triggers.cold_night_drop,
      });
    }

    if (past72h.minRhPct !== null && past72h.minRhPct < spec.critical_low_rh_pct) {
      triggered.push({
        code: 'low_rh_stigma_dryness',
        title: `72h Dry Air / Stigma Desiccation (${past72h.minRhPct}% RH < ${spec.critical_low_rh_pct}%)`,
        observedValue: `${past72h.minRhPct}% min RH`,
        thresholdValue: `< ${spec.critical_low_rh_pct}% RH (optimal ${spec.optimal_rh_range[0]}–${spec.optimal_rh_range[1]}%)`,
        category: 'abiotic_weather',
        explanationEn: spec.flower_drop_triggers.low_rh_stigma_dryness,
      });
    }

    if (past72h.maxRhPct !== null && past72h.maxRhPct >= spec.critical_high_rh_pct) {
      triggered.push({
        code: 'high_rh_pollen_clumping_fungal',
        title: `72h High Humidity / Pollen Clumping & Fungal Risk (${past72h.maxRhPct}% RH >= ${spec.critical_high_rh_pct}%)`,
        observedValue: `${past72h.maxRhPct}% max RH`,
        thresholdValue: `>= ${spec.critical_high_rh_pct}% RH`,
        category: 'fungal_predisposition',
        explanationEn: spec.flower_drop_triggers.high_rh_pollen_clumping_fungal,
      });
    }

    const effectiveSoilPct = past72h.avgSoilMoisturePct ?? past72h.nasaRootZoneWetnessPct ?? null;
    if (effectiveSoilPct !== null) {
      if (effectiveSoilPct < spec.soil_moisture_optimal_range_pct[0]) {
        triggered.push({
          code: 'soil_moisture_deficit',
          title: `72h Root-Zone Moisture Deficit (${effectiveSoilPct}% < ${spec.soil_moisture_optimal_range_pct[0]}%)`,
          observedValue: `${effectiveSoilPct}% soil moisture`,
          thresholdValue: `Optimal ${spec.soil_moisture_optimal_range_pct[0]}–${spec.soil_moisture_optimal_range_pct[1]}%`,
          category: 'soil_moisture',
          explanationEn: spec.flower_drop_triggers.moisture_shock,
        });
      } else if (effectiveSoilPct > spec.soil_moisture_optimal_range_pct[1] + 10) {
        triggered.push({
          code: 'soil_waterlogging',
          title: `72h High Soil Wetness / Root Hypoxia (${effectiveSoilPct}%)`,
          observedValue: `${effectiveSoilPct}% soil moisture`,
          thresholdValue: `Optimal ${spec.soil_moisture_optimal_range_pct[0]}–${spec.soil_moisture_optimal_range_pct[1]}%`,
          category: 'soil_moisture',
          explanationEn: spec.flower_drop_triggers.moisture_shock,
        });
      }
    }
  }

  const irr = String(params.irrigationRegular || '').toLowerCase();
  if ((irr.includes('irregular') || irr.includes('missed') || irr.includes('excess')) && !triggered.some((t) => t.category === 'soil_moisture')) {
    triggered.push({
      code: 'soil_moisture_deficit',
      title: 'Reported Irregular / Excess Irrigation Moisture Shock',
      observedValue: irr,
      thresholdValue: `Steady ${spec.soil_moisture_optimal_range_pct[0]}–${spec.soil_moisture_optimal_range_pct[1]}% moisture`,
      category: 'soil_moisture',
      explanationEn: spec.flower_drop_triggers.moisture_shock,
    });
  }

  const isFloweringPhase = growthStage === 'flowering' || growthStage === 'bud_initiation' || growthStage === 'fruit_set';
  if (
    isFloweringPhase &&
    (shcBaseline.boronDeficiencyRisk.includes('high') || shcBaseline.calciumAvailabilityRisk.includes('high'))
  ) {
    triggered.push({
      code: 'micronutrient_shc_risk',
      title: `SHC Baseline Micronutrient Watch (${spec.key_micronutrients.primary.join(' / ')} — ${shcBaseline.district})`,
      observedValue: `Boron: ${shcBaseline.boronDeficiencyRisk}, Calcium: ${shcBaseline.calciumAvailabilityRisk}`,
      thresholdValue: `Flowering ${spec.key_micronutrients.primary.join(' & ')} sufficiency`,
      category: 'nutrient_context',
      explanationEn: `${spec.key_micronutrients.flowering_deficiency_note} ${shcBaseline.advisoryNote}`,
    });
  }

  const hasAbioticWeatherOrSoil = triggered.some(
    (t) => t.category === 'abiotic_weather' || t.category === 'soil_moisture'
  );
  const fungalClumpingFavorability = triggered.some((t) => t.category === 'fungal_predisposition');
  const nonFungalAbioticPrimary = hasAbioticWeatherOrSoil && !fungalClumpingFavorability;

  const rulebookSummaryStatus: PhysiologicalRulebookAssessment['rulebookSummaryStatus'] = !past72h
    ? 'weather_unavailable'
    : nonFungalAbioticPrimary
      ? 'abiotic_drop_risk'
      : fungalClumpingFavorability
        ? 'fungal_predisposition'
        : hasAbioticWeatherOrSoil
          ? 'abiotic_drop_risk'
          : 'within_optimal_range';

  const micronutrientAdvisoryEn = `Key flowering micronutrients for ${spec.cropName}: ${spec.key_micronutrients.primary.join(', ')}. ${spec.key_micronutrients.flowering_deficiency_note} ${spec.key_micronutrients.kvk_non_dosage_advisory}`;

  let diagnosticGuidanceBeforeFungicideEn =
    'Past 72-hour local weather falls within optimal physiological flower-retention ranges; evaluate visible lesions carefully.';
  let diagnosticGuidanceBeforeFungicideKn =
    'ಕಳೆದ 72 ಗಂಟೆಗಳ ಹವಾಮಾನವು ಹೂವು ಉಳಿಯಲು ಸಾಮಾನ್ಯ ಮಿತಿಯಲ್ಲಿದೆ; ದೃಶ್ಯ ರೋಗ ಲಕ್ಷಣಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.';

  if (!past72h) {
    diagnosticGuidanceBeforeFungicideEn =
      'Past 72-hour local weather coordinates were not available; verify daytime heat (> ' +
      `${spec.max_day_temp_c}°C), cold nights (< ${spec.min_night_temp_c}°C), and soil moisture before blaming a fungus.`;
    diagnosticGuidanceBeforeFungicideKn =
      'ಕಳೆದ 72 ಗಂಟೆಗಳ ಸ್ಥಳೀಯ ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ; ಶಿಲೀಂಧ್ರ ಸೋಂಕು ಎಂದು ನಿರ್ಧರಿಸುವ ಮೊದಲು ಬಿಸಿಲು, ರಾತ್ರಿ ತಂಪು ಮತ್ತು ಮಣ್ಣಿನ ತೇವಾಂಶ ಪರಿಶೀಲಿಸಿ.';
  } else if (nonFungalAbioticPrimary) {
    diagnosticGuidanceBeforeFungicideEn = `Before blaming a fungus: past 72h local weather/soil crossed non-fungal ${spec.cropName} flower-drop thresholds (${triggered
      .filter((t) => t.category === 'abiotic_weather' || t.category === 'soil_moisture')
      .map((t) => t.title)
      .join('; ')}). Address irrigation, heat/cold buffering, and SHC ${spec.key_micronutrients.primary.join('/')} checks first unless distinct leaf/petal spores are confirmed.`;
    diagnosticGuidanceBeforeFungicideKn = `ಶಿಲೀಂಧ್ರ ರೋಗ ಎಂದು ದೂಷಿಸುವ ಮೊದಲು ಗಮನಿಸಿ: ಕಳೆದ 72 ಗಂಟೆಗಳ ಹವಾಮಾನ/ಮಣ್ಣು ${spec.cropName} ಹೂವು ಉದುರುವ ತಾಪಮಾನ/ತೇವಾಂಶ ಮಿತಿಯನ್ನು ದಾಟಿದೆ. ಎಲೆ ಅಥವಾ ದಳಗಳ ಮೇಲೆ ಸ್ಪಷ್ಟ ಶಿಲೀಂಧ್ರ ಕಲೆಗಳಿಲ್ಲದಿದ್ದರೆ ನೀರಾವರಿ ಮತ್ತು ಬಿಸಿಲು/ತಂಪು ನಿರ್ವಹಣೆಗೆ ಆದ್ಯತೆ ನೀಡಿ.`;
  } else if (fungalClumpingFavorability) {
    diagnosticGuidanceBeforeFungicideEn = `Past 72h humidity reached >= ${spec.critical_high_rh_pct}% RH, which causes both pollen clumping and elevated fungal spore germination on ${spec.cropName} blooms.`;
    diagnosticGuidanceBeforeFungicideKn = `ಕಳೆದ 72 ಗಂಟೆಗಳಲ್ಲಿ ತೇವಾಂಶವು ${spec.critical_high_rh_pct}% RH ಮೀರಿದ್ದು, ಪರಾಗ ಅಂಟಿಕೊಳ್ಳುವಿಕೆ ಮತ್ತು ಹೂವಿನ ಶಿಲೀಂಧ್ರ ರೋಗಗಳ ಅಪಾಯವನ್ನು ಹೆಚ್ಚಿಸಿದೆ.`;
  }

  return {
    available: Boolean(past72h),
    cropId: spec.cropId,
    cropName: spec.cropName,
    growthStage,
    lookbackHours: 72,
    nonFungalAbioticPrimary,
    fungalClumpingFavorability,
    rulebookSummaryStatus,
    thresholdsApplied: {
      max_day_temp_c: spec.max_day_temp_c,
      min_night_temp_c: spec.min_night_temp_c,
      optimal_rh_range: spec.optimal_rh_range,
      critical_low_rh_pct: spec.critical_low_rh_pct,
      critical_high_rh_pct: spec.critical_high_rh_pct,
      key_micronutrients: spec.key_micronutrients.primary,
    },
    past72hObserved: past72h,
    shcSoilBaseline: shcBaseline,
    triggeredThresholds: triggered,
    diagnosticGuidanceBeforeFungicideEn,
    diagnosticGuidanceBeforeFungicideKn,
    micronutrientAdvisoryEn,
  };
}
