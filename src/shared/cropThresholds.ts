export interface CropPhysiologicalThresholdSpec {
  cropId: string;
  cropName: string;
  botanicalName: string;
  max_day_temp_c: number;
  min_night_temp_c: number;
  optimal_rh_range: [number, number];
  critical_low_rh_pct: number;
  critical_high_rh_pct: number;
  soil_moisture_optimal_range_pct: [number, number];
  flower_drop_triggers: {
    heat_sterility: string;
    cold_night_drop: string;
    low_rh_stigma_dryness: string;
    high_rh_pollen_clumping_fungal: string;
    moisture_shock: string;
  };
  key_micronutrients: {
    primary: string[];
    flowering_deficiency_note: string;
    kvk_non_dosage_advisory: string;
  };
  sources: string[];
}

export interface ShcDistrictBaseline {
  district: string;
  state: string;
  typicalSoilPhRange: [number, number];
  boronDeficiencyRisk: string;
  calciumAvailabilityRisk: string;
  zincDeficiencyRisk: string;
  advisoryNote: string;
}

export interface Past72hWeatherSoilMetrics {
  windowHours: number;
  maxDayTempC: number | null;
  minNightTempC: number | null;
  minRhPct: number | null;
  maxRhPct: number | null;
  avgRhPct: number | null;
  totalRainMm: number | null;
  avgSoilMoisturePct: number | null;
  nasaRootZoneWetnessPct?: number | null;
  leafWetnessHours: number | null;
  source: string;
}

export interface TriggeredPhysiologicalThreshold {
  code:
    | 'heat_sterility'
    | 'cold_night_drop'
    | 'low_rh_stigma_dryness'
    | 'high_rh_pollen_clumping_fungal'
    | 'soil_moisture_deficit'
    | 'soil_waterlogging'
    | 'micronutrient_shc_risk';
  title: string;
  observedValue: string;
  thresholdValue: string;
  category: 'abiotic_weather' | 'soil_moisture' | 'nutrient_context' | 'fungal_predisposition';
  explanationEn: string;
}

export interface PhysiologicalRulebookAssessment {
  available: boolean;
  cropId: string;
  cropName: string;
  growthStage: string;
  lookbackHours: number;
  nonFungalAbioticPrimary: boolean;
  fungalClumpingFavorability: boolean;
  rulebookSummaryStatus: 'abiotic_drop_risk' | 'fungal_predisposition' | 'within_optimal_range' | 'weather_unavailable';
  thresholdsApplied: {
    max_day_temp_c: number;
    min_night_temp_c: number;
    optimal_rh_range: [number, number];
    critical_low_rh_pct: number;
    critical_high_rh_pct: number;
    key_micronutrients: string[];
  };
  past72hObserved: Past72hWeatherSoilMetrics | null;
  shcSoilBaseline: ShcDistrictBaseline | null;
  triggeredThresholds: TriggeredPhysiologicalThreshold[];
  diagnosticGuidanceBeforeFungicideEn: string;
  diagnosticGuidanceBeforeFungicideKn: string;
  micronutrientAdvisoryEn: string;
}
