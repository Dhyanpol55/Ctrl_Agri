export type DetectionMode =
  | 'identify_plant'
  | 'identify_flower'
  | 'detect_disease'
  | 'complete_analysis';

export type FlowerSubjectClassification =
  | 'flowering_plant'
  | 'individual_flower'
  | 'leaves_and_stems'
  | 'flower_bud'
  | 'multiple_flowers'
  | 'fruit_pod'
  | 'non_flowering_plant'
  | 'non_plant';

export interface NutrientFertilizerGuidance {
  title: string;
  targetIssueType:
    | 'flower_drop_micronutrient'
    | 'nutrient_deficiency'
    | 'pest_or_pathogen_recovery'
    | 'healthy_maintenance'
    | 'hold_pending_retake';
  primaryNutrients: string[];
  avoidExcessNote: string;
  recommendationEn: string;
  applicationTimingEn: string;
  soilTestCaveatEn: string;
  safetyDisclaimerEn: string;
}

export interface InputGateSummary {
  subjectType: 'flower' | 'bud' | 'leaf' | 'fruit_pod' | 'non_plant' | 'unclear';
  subjectLabel: string;
  isFlowerTarget: boolean;
  qualityPassed: boolean;
  retakePrompt: string | null;
  routeSuggestion: 'flower_scan' | 'foliar_scan' | 'fruit_scan' | 'retake_photo';
}

export type IdentificationStatus =
  | 'identified'
  | 'probable'
  | 'inconclusive'
  | 'not_a_plant'
  | 'not_requested';

export type DiseaseAssessmentStatus =
  | 'healthy'
  | 'mild_stress'
  | 'suspected_disease'
  | 'pest_damage'
  | 'nutrient_deficiency'
  | 'abiotic_stress'
  | 'unable_to_assess'
  | 'not_a_plant'
  | 'not_requested';

export interface ImageValidationResult {
  valid: boolean;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  aspectRatio: number;
  meanBrightness: number;
  blurVariance: number;
  issues: string[];
  errorCode?: string;
  reason?: string;
  retakeGuidance?: string;
}

export interface ImagePixelMetrics {
  greenFoliagePct: number;
  diseasedFoliagePct: number;
  floralPetalPct: number;
  palePetalPct: number;
  centerBotanicalPct: number;
  blueSkyWaterPct: number;
  grayNeutralPct: number;
  skinWoodPct: number;
  edgeDensity: number;
  organicTextureRatio: number;
  axisAlignedRatio: number;
  meanSaturation: number;
  meanBrightness: number;
  blurVariance: number;
  colorClusterCount: number;
}

export interface ImagePreprocessingResult {
  visionBuffer: Buffer;
  visionBase64: string;
  visionMimeType: 'image/jpeg';
  classifierBuffer: Buffer;
  origWidth: number;
  origHeight: number;
  processedWidth: number;
  processedHeight: number;
  exifStripped: boolean;
  orientationNormalized: boolean;
  metrics: ImagePixelMetrics;
  durationMs: number;
}

export interface SpeciesAlternativeMatch {
  commonName: string;
  scientificName: string | null;
  family: string | null;
  confidence: number | null;
  reason?: string;
}

export interface PlantSpeciesIdentificationResult {
  status: IdentificationStatus;
  isPlant: boolean;
  inconclusive: boolean;
  commonName: string;
  scientificName: string | null;
  plantFamily: string | null;
  plantCategory: string | null;
  plantPart: string;
  suggestedGrowthStage: string;
  phenologyStageLabel?: string;
  confidence: number | null;
  confidenceLabel: string;
  alternativeMatches: SpeciesAlternativeMatch[];
  identificationExplanation: string;
  visualTraitsObserved: string[];
  modelUsed: string;
  plantnetUsed: boolean;
  plantnetBestMatch: string | null;
  matchedRegistryCrop: string | null;
  durationMs: number;
}

export interface FlowerAlternativeMatch {
  flowerName: string;
  scientificName: string | null;
  family: string | null;
  confidence: number | null;
}

export interface FlowerIdentificationResult {
  status: IdentificationStatus;
  subjectClassification: FlowerSubjectClassification;
  subjectClassificationLabel: string;
  isFloweringSubject: boolean;
  estimatedFlowerCount: number | null;
  flowerName: string;
  broadFlowerCategory: string | null;
  scientificName: string | null;
  family: string | null;
  confidence: number | null;
  confidenceLabel: string;
  inconclusive: boolean;
  visibleCharacteristics: string[];
  alternativeMatches: FlowerAlternativeMatch[];
  explanation: string;
  modelUsed: string;
  durationMs: number;
}

export interface PlantDiseaseDetectionResult {
  status: DiseaseAssessmentStatus;
  unableToAssess: boolean;
  plantName: string;
  plantPart: string;
  healthStatusLabel: string;
  diagnosisCategory?: string;
  flowerDropRiskLevel?: 'none' | 'low' | 'moderate' | 'high';
  phenologyStage?: string;
  phenologyStageLabel?: string;
  suspectedCondition: string;
  visualCondition: string;
  severityLevel: 'none' | 'low' | 'moderate' | 'critical';
  affectedAreaEstimate: string;
  symptomsDetected: string[];
  confidence: number | null;
  confidenceLabel: string;
  uncertaintyNote: string;
  possibleCauses: string[];
  recommendedActions: string[];
  culturalOrganicCare: string[];
  preventionSuggestions: string[];
  furtherInspectionRequired: boolean;
  furtherInspectionReasons: string[];
  undersideShotNeeded: boolean;
  differentialDiagnoses: Array<{
    conditionName: string;
    category: string;
    probabilityPct: number;
    distinguishingFeature: string;
  }>;
  boundingRegion: {
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
    label?: string;
  } | null;
  chemicalGuardrailSummary?: string | null;
  nutrientFertilizerGuidance?: NutrientFertilizerGuidance | null;
  modelUsed: string;
  plantdocLeafApplied: boolean;
  durationMs: number;
}

export type ScanFocusMode = 'flower' | 'crop' | 'auto';

export type StructuredSubjectType =
  | 'flower'
  | 'bud'
  | 'leaf'
  | 'stem'
  | 'fruit_or_pod'
  | 'plant'
  | 'non_plant'
  | 'unreadable'
  | 'fruit'
  | 'unclear';

export type StructuredStatusCategory =
  | 'Healthy'
  | 'Flower Drop Risk'
  | 'Nutrient Stress'
  | 'Pest / Disease Watch'
  | 'Unclear / Retake';

export interface StructuredFertilizerAdvice {
  summary: string;
  nutrientsToFavor: string[];
  avoidOrCaution: string[];
  timingAndKvkNote: string;
}

export interface StructuredPestAndDiseaseGuidance {
  identifiedIssues: string[];
  immediateSteps: string[];
  controlOptions: string[];
  safetyNote: string;
}

export interface PesticideLink {
  title: string;
  forIssue: string;
  url: string;
}

export function formatDisplayNameWithBotanical(
  commonName?: string | null,
  scientificName?: string | null
): string {
  const rawCommon = String(commonName || '').trim();
  const rawSci = String(scientificName || '').trim();
  if (!rawCommon && !rawSci) return 'Field Crop';
  if (!rawSci) return rawCommon;
  if (!rawCommon) return rawSci;
  const escapedSci = rawSci.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cleanedCommon = rawCommon
    .replace(new RegExp(`\\s*\\(${escapedSci}\\)\\s*$`, 'i'), '')
    .trim();
  if (!cleanedCommon) return rawSci;
  if (cleanedCommon.toLowerCase() === rawSci.toLowerCase()) return cleanedCommon;
  return `${cleanedCommon} (${rawSci})`;
}

export type PlantDoctorHealthStatus = 'healthy' | 'needs_care' | 'critical' | 'unknown';

export type PrimaryIssueCategory =
  | 'healthy'
  | 'fungal'
  | 'bacterial'
  | 'viral'
  | 'pest'
  | 'nutrient_deficiency'
  | 'environmental_stress'
  | 'flower_drop_risk'
  | 'unknown';

export interface StructuredDifferentialDiagnosis {
  conditionName: string;
  category: string;
  probabilityPct: number;
  distinguishingFeature: string;
}

export interface PlantDoctorExplanation {
  visibleSymptoms: string;
  rootCausePlain: string;
}

export interface PlantDoctorCareAdjustments {
  watering: string;
  sunlight: string;
  soilAndNutrition: string;
  flowerDropPrevention?: string;
}

export interface PlantDoctorTreatmentPlan {
  immediateActions: string[];
  organicRemedies: string[];
  targetedChemicalInputs: string[];
  careAdjustments: PlantDoctorCareAdjustments;
}

export interface PlantDoctorRecoveryTimeline {
  improvementSigns: string;
  expectedRecoveryDays: string;
  beforeAfterScanGuidance: string;
  consultKvkUrgent: boolean;
  kvkAdviceNote: string;
}

export interface StructuredScanDiagnosis {
  isValidPlant: boolean;
  subjectType: StructuredSubjectType;
  isFlower: boolean;
  qualityNote: string;
  retakeGuidance?: string;
  displayNameWithBotanical: string;
  speciesCommon: string;
  speciesScientific: string;
  confidencePercent: number;
  statusCategory: StructuredStatusCategory;
  healthStatus?: PlantDoctorHealthStatus;
  primaryIssueCategory?: PrimaryIssueCategory;
  riskScore: number | null;
  observations: string[];
  plantDoctorExplanation?: PlantDoctorExplanation;
  differentialDiagnoses?: StructuredDifferentialDiagnosis[];
  treatmentPlan?: PlantDoctorTreatmentPlan;
  recoveryTimeline?: PlantDoctorRecoveryTimeline;
  fertilizerAdvice: StructuredFertilizerAdvice;
  pestAndDiseaseGuidance: StructuredPestAndDiseaseGuidance;
  pesticideLinks: PesticideLink[];
}

export function isInvalidPlantSubjectType(subjectType?: unknown): boolean {
  const s = String(subjectType || '').trim().toLowerCase();
  return s === 'non_plant' || s === 'unreadable' || s === 'unclear' || s === 'not_a_plant';
}

export function isInvalidPlantScan(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  if (item.isValidPlant === false || item.isEphemeralInvalid === true) return true;

  const struct = item.structuredScan || item.fusionBreakdown?.structuredScan;
  if (struct) {
    if (struct.isValidPlant === false) return true;
    if (isInvalidPlantSubjectType(struct.subjectType)) return true;
  }

  const gate =
    item.inputGate ||
    item.fusionBreakdown?.inputGate ||
    item.fusionBreakdown?.detectionReport?.inputGate;
  if (gate && isInvalidPlantSubjectType(gate.subjectType)) return true;

  const detectionReport = item.detectionReport || item.fusionBreakdown?.detectionReport;
  if (detectionReport) {
    if (detectionReport.isValidPlant === false) return true;
    if (detectionReport.validation?.valid === false) return true;
    if (
      detectionReport.plantIdentification &&
      detectionReport.plantIdentification.isPlant === false &&
      (!detectionReport.flowerIdentification ||
        detectionReport.flowerIdentification.subjectClassification === 'non_plant')
    ) {
      return true;
    }
    if (detectionReport.diseaseAssessment?.status === 'not_a_plant') return true;
  }

  if (item.validation && item.validation.valid === false) return true;
  if (
    item.plantIdentification &&
    item.plantIdentification.isPlant === false &&
    (!item.flowerIdentification || item.flowerIdentification.subjectClassification === 'non_plant')
  ) {
    return true;
  }
  if (item.diseaseAssessment?.status === 'not_a_plant') return true;

  const part = String(item.plantPart || '').trim().toLowerCase();
  if (part === 'non_plant' || part === 'unreadable') return true;

  const cropStr = String(item.crop || '').trim();
  if (/^(invalid plant|no plant detected|non[-_\s]?plant)$/i.test(cropStr)) return true;

  return false;
}

export interface DetectionPipelineStepLog {
  id: string;
  label: string;
  status: 'completed' | 'skipped' | 'rejected';
  durationMs: number;
  detail?: string;
}

export interface UnifiedDetectionResult {
  mode: DetectionMode;
  scanMode?: ScanFocusMode;
  isValidPlant?: boolean;
  displayNameWithBotanical?: string;
  pesticideLinks?: PesticideLink[];
  structuredScan?: StructuredScanDiagnosis | null;
  inputGate?: InputGateSummary;
  validation: ImageValidationResult;
  preprocessing: {
    origWidth: number;
    origHeight: number;
    processedWidth: number;
    processedHeight: number;
    exifStripped: boolean;
    orientationNormalized: boolean;
    durationMs: number;
    metrics: ImagePixelMetrics;
  } | null;
  plantIdentification: PlantSpeciesIdentificationResult | null;
  flowerIdentification: FlowerIdentificationResult | null;
  diseaseAssessment: PlantDiseaseDetectionResult | null;
  healthObservations: {
    plantName: string;
    plantPart: string;
    phenologyStageLabel?: string;
    diagnosisCategory?: string;
    flowerDropRiskLevel?: 'none' | 'low' | 'moderate' | 'high';
    symptomsDetected: string[];
    affectedAreaEstimate: string;
    imageClaritySummary: string;
    environmentalNotes: string[];
  };
  recommendedActions: {
    immediateActions: string[];
    culturalOrganicCare: string[];
    preventionSuggestions: string[];
    furtherInspectionRequired: boolean;
    furtherInspectionNotes: string[];
    retakeGuidance: string | null;
    chemicalControlNote?: string;
    nutrientFertilizerGuidance?: NutrientFertilizerGuidance | null;
  };
  processingSteps: DetectionPipelineStepLog[];
  totalDurationMs: number;
  modelsUsed: string[];
  warnings: string[];
}
