import {
  formatDisplayNameWithBotanical,
  isInvalidPlantSubjectType,
  type DetectionMode,
  type DetectionPipelineStepLog,
  type FlowerIdentificationResult,
  type InputGateSummary,
  type NutrientFertilizerGuidance,
  type PlantDiseaseDetectionResult,
  type PlantSpeciesIdentificationResult,
  type ScanFocusMode,
  type StructuredScanDiagnosis,
  type UnifiedDetectionResult,
} from '../../shared/detectionTypes.ts';
import type { Past72hWeatherSoilMetrics } from '../../shared/cropThresholds.ts';
import { buildTargetedNutrientGuidance, formatPhenologyStageLabel } from '../../shared/ipmEngine.ts';
import {
  analyzeStructuredScanWithGemini,
  hasGeminiApiKey,
  type StructuredScanFieldContext,
} from '../gemini.ts';
import {
  hasPlantNetApiKey,
  identifyWithPlantNet,
  mapBloomGuardPartToPlantNetOrgan,
  type PlantNetIdentifyResult,
} from '../plantnetService.ts';
import { lookupTaxon } from '../../shared/speciesTaxonomy.ts';
import { getCropProfile } from '../../shared/cropRegistry.ts';
import { preprocessImageBuffer } from './imagePreprocessingService.ts';
import { validateDecodedImageBuffer } from './imageValidationService.ts';
import { identifyFlower } from './flowerIdentificationService.ts';
import { identifyPlantSpecies } from './plantSpeciesIdentificationService.ts';
import { detectPlantDisease } from './plantDiseaseDetectionService.ts';

function normalizeScanFocusMode(
  rawScanMode?: string | null,
  detectionMode?: DetectionMode
): ScanFocusMode {
  const s = String(rawScanMode || '').trim().toLowerCase();
  if (s === 'flower' || s === 'crop' || s === 'auto') return s;
  if (detectionMode === 'identify_flower') return 'flower';
  if (detectionMode === 'detect_disease') return 'crop';
  return 'auto';
}

function buildInputGateFromStructured(
  structured: StructuredScanDiagnosis,
  scanMode: ScanFocusMode
): InputGateSummary {
  const isUnclear = structured.subjectType === 'unclear' || structured.subjectType === 'unreadable';
  const isNonPlant = structured.subjectType === 'non_plant';

  if (!structured.isValidPlant || isUnclear || isNonPlant) {
    return {
      subjectType: isNonPlant ? 'non_plant' : 'unclear',
      subjectLabel: isNonPlant ? 'Invalid Plant' : 'Blurry, Dark, or Distant Photo',
      isFlowerTarget: false,
      qualityPassed: !isUnclear,
      retakePrompt:
        structured.qualityNote ||
        'No living plant or flower was detected. Hold 15–20 cm away from a real flower, bud, or leaf in bright daylight and retake.',
      routeSuggestion: 'retake_photo',
    };
  }

  if (structured.subjectType === 'fruit_or_pod' || structured.subjectType === 'fruit') {
    return {
      subjectType: 'fruit_pod',
      subjectLabel: 'Fruit / Pod Detected (No Open Blossom)',
      isFlowerTarget: false,
      qualityPassed: true,
      retakePrompt: scanMode === 'flower' ? structured.qualityNote || null : null,
      routeSuggestion: 'fruit_scan',
    };
  }

  if (structured.subjectType === 'leaf' || structured.subjectType === 'stem') {
    return {
      subjectType: 'leaf',
      subjectLabel:
        structured.subjectType === 'stem'
          ? 'Stem / Shoot Detected (No Open Blossom)'
          : 'Leaves & Stems Detected (No Open Blossom)',
      isFlowerTarget: false,
      qualityPassed: true,
      retakePrompt: scanMode === 'flower' ? structured.qualityNote || null : null,
      routeSuggestion: 'foliar_scan',
    };
  }

  if (structured.subjectType === 'plant') {
    return {
      subjectType: structured.isFlower ? 'flower' : 'leaf',
      subjectLabel: structured.isFlower ? 'Flowering Plant' : 'Plant & Foliage',
      isFlowerTarget: structured.isFlower,
      qualityPassed: true,
      retakePrompt: scanMode === 'flower' && !structured.isFlower ? structured.qualityNote || null : null,
      routeSuggestion: structured.isFlower ? 'flower_scan' : 'foliar_scan',
    };
  }

  if (structured.subjectType === 'bud') {
    return {
      subjectType: 'bud',
      subjectLabel: 'Flower Bud',
      isFlowerTarget: true,
      qualityPassed: true,
      retakePrompt: null,
      routeSuggestion: 'flower_scan',
    };
  }

  return {
    subjectType: 'flower',
    subjectLabel: 'Flower / Blossom',
    isFlowerTarget: true,
    qualityPassed: true,
    retakePrompt: null,
    routeSuggestion: 'flower_scan',
  };
}

function buildInputGateSummary(params: {
  validationValid: boolean;
  retakeGuidance?: string | null;
  flowerIdentification: FlowerIdentificationResult | null;
  plantIdentification: PlantSpeciesIdentificationResult | null;
  diseaseAssessment: PlantDiseaseDetectionResult | null;
  plantPart: string;
}): InputGateSummary {
  const { validationValid, retakeGuidance, flowerIdentification, plantIdentification, diseaseAssessment, plantPart } = params;
  if (!validationValid) {
    return {
      subjectType: 'unclear',
      subjectLabel: 'Blurry, Dark, or Distant Photo',
      isFlowerTarget: false,
      qualityPassed: false,
      retakePrompt:
        retakeGuidance ||
        'Hold 15–20 cm away in daylight so petals and stigma/base are clear, then tap to focus.',
      routeSuggestion: 'retake_photo',
    };
  }

  const fc = flowerIdentification?.subjectClassification;
  const isNonPlant =
    fc === 'non_plant' ||
    plantPart === 'non_plant' ||
    diseaseAssessment?.status === 'not_a_plant' ||
    Boolean(plantIdentification && !plantIdentification.isPlant && !flowerIdentification);

  if (isNonPlant) {
    return {
      subjectType: 'non_plant',
      subjectLabel: 'Not a Plant / Unclear Subject',
      isFlowerTarget: false,
      qualityPassed: true,
      retakePrompt:
        'No crop plant detected. Hold 15–20 cm away from a flower, bud, or leaf in daylight and retake.',
      routeSuggestion: 'retake_photo',
    };
  }

  if (fc === 'fruit_pod' || plantPart === 'fruit_pod' || plantPart === 'fruit') {
    return {
      subjectType: 'fruit_pod',
      subjectLabel: 'Fruit / Pod Detected (No Open Blossom)',
      isFlowerTarget: false,
      qualityPassed: true,
      retakePrompt: null,
      routeSuggestion: 'fruit_scan',
    };
  }

  if (
    fc === 'leaves_and_stems' ||
    fc === 'non_flowering_plant' ||
    plantPart === 'leaf' ||
    plantPart === 'stem'
  ) {
    return {
      subjectType: 'leaf',
      subjectLabel: 'Leaves & Stems Detected (No Open Blossom)',
      isFlowerTarget: false,
      qualityPassed: true,
      retakePrompt: null,
      routeSuggestion: 'foliar_scan',
    };
  }

  if (fc === 'flower_bud' || plantPart === 'flower_bud') {
    return {
      subjectType: 'bud',
      subjectLabel: 'Flower Bud',
      isFlowerTarget: true,
      qualityPassed: true,
      retakePrompt: null,
      routeSuggestion: 'flower_scan',
    };
  }

  return {
    subjectType: 'flower',
    subjectLabel: flowerIdentification?.subjectClassificationLabel || 'Flower / Blossom',
    isFlowerTarget: true,
    qualityPassed: true,
    retakePrompt: null,
    routeSuggestion: 'flower_scan',
  };
}

function buildNutrientGuidanceFromStructured(
  structured: StructuredScanDiagnosis,
  crop: string,
  growthStage: string
): NutrientFertilizerGuidance {
  const targetIssueType: NutrientFertilizerGuidance['targetIssueType'] =
    structured.statusCategory === 'Unclear / Retake'
      ? 'hold_pending_retake'
      : structured.statusCategory === 'Flower Drop Risk'
        ? 'flower_drop_micronutrient'
        : structured.statusCategory === 'Nutrient Stress'
          ? 'nutrient_deficiency'
          : structured.statusCategory === 'Pest / Disease Watch'
            ? 'pest_or_pathogen_recovery'
            : 'healthy_maintenance';

  return {
    title:
      structured.statusCategory === 'Flower Drop Risk'
        ? 'Blossom Retention & Micronutrient Support'
        : structured.statusCategory === 'Nutrient Stress'
          ? 'Targeted Micronutrient Correction'
          : structured.statusCategory === 'Pest / Disease Watch'
            ? 'Stress-Safe Nutrition During Recovery'
            : structured.statusCategory === 'Unclear / Retake'
              ? 'Hold Spray Until Subject Confirmed'
              : `${crop} (${formatPhenologyStageLabel(growthStage)}) Maintenance`,
    targetIssueType,
    primaryNutrients: structured.fertilizerAdvice.nutrientsToFavor,
    avoidExcessNote: structured.fertilizerAdvice.avoidOrCaution.join(' '),
    recommendationEn: structured.fertilizerAdvice.summary,
    applicationTimingEn: structured.fertilizerAdvice.timingAndKvkNote,
    soilTestCaveatEn: 'Verify exact rates via a soil test or local KVK advisory before applying.',
    safetyDisclaimerEn: structured.pestAndDiseaseGuidance.safetyNote,
  };
}

function buildStructuredScanFromFallback(params: {
  scanMode: ScanFocusMode;
  inputGate: InputGateSummary;
  plantIdentification: PlantSpeciesIdentificationResult | null;
  flowerIdentification: FlowerIdentificationResult | null;
  diseaseAssessment: PlantDiseaseDetectionResult | null;
  nutrientGuidance: NutrientFertilizerGuidance;
  weatherSummary?: string;
}): StructuredScanDiagnosis {
  const { scanMode, inputGate, plantIdentification, flowerIdentification, diseaseAssessment, nutrientGuidance } = params;

  const subjectType: StructuredScanDiagnosis['subjectType'] =
    inputGate.subjectType === 'fruit_pod'
      ? 'fruit_or_pod'
      : inputGate.subjectType === 'unclear'
        ? 'unreadable'
        : inputGate.subjectType;
  const isFlower = subjectType === 'flower' || subjectType === 'bud';
  const isInvalidOrUnclear =
    isInvalidPlantSubjectType(subjectType) ||
    Boolean(plantIdentification && !plantIdentification.isPlant && (!flowerIdentification || flowerIdentification.subjectClassification === 'non_plant')) ||
    diseaseAssessment?.status === 'not_a_plant';
  const isValidPlant = !isInvalidOrUnclear;
  const wrongPartForFlower = isValidPlant && scanMode === 'flower' && !isFlower;

  const statusCategory: StructuredScanDiagnosis['statusCategory'] = !isValidPlant
    ? 'Unclear / Retake'
    : diseaseAssessment?.status === 'healthy'
      ? 'Healthy'
      : (diseaseAssessment?.flowerDropRiskLevel === 'high' || diseaseAssessment?.flowerDropRiskLevel === 'moderate') && !wrongPartForFlower
        ? 'Flower Drop Risk'
        : diseaseAssessment?.status === 'nutrient_deficiency'
          ? 'Nutrient Stress'
          : diseaseAssessment?.unableToAssess
            ? 'Unclear / Retake'
            : 'Pest / Disease Watch';

  const rawConf =
    diseaseAssessment?.confidence ??
    plantIdentification?.confidence ??
    flowerIdentification?.confidence ??
    0;
  const confidencePercent = !isValidPlant ? 0 : Math.max(0, Math.min(100, Math.round(rawConf * 100)));

  let riskScore: number | null = null;
  if (isValidPlant && !wrongPartForFlower && statusCategory !== 'Unclear / Retake') {
    if (statusCategory === 'Healthy') {
      riskScore = 10;
    } else if (diseaseAssessment?.severityLevel === 'critical') {
      riskScore = 84;
    } else if (diseaseAssessment?.severityLevel === 'moderate' || diseaseAssessment?.flowerDropRiskLevel === 'high') {
      riskScore = 68;
    } else {
      riskScore = 42;
    }
  }

  const speciesCommon = !isValidPlant
    ? ''
    : (plantIdentification && !plantIdentification.inconclusive ? plantIdentification.commonName : null) ||
      (flowerIdentification && !flowerIdentification.inconclusive ? flowerIdentification.flowerName : null) ||
      diseaseAssessment?.plantName ||
      'Field Crop';

  const speciesScientific = !isValidPlant
    ? ''
    : plantIdentification?.scientificName || flowerIdentification?.scientificName || '';

  const observations = !isValidPlant
    ? []
    : [
        ...(diseaseAssessment?.symptomsDetected || []),
        ...(plantIdentification?.visualTraitsObserved || []),
        ...(flowerIdentification?.visibleCharacteristics || []),
      ]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 4);

  const qualityNote = !isValidPlant
    ? inputGate.retakePrompt ||
      (subjectType === 'non_plant'
        ? 'No plant, flower, bud, or leaf was detected in this image. Frame a living plant part 15–20 cm away in daylight and retake.'
        : 'Photo is too unclear or dark to confirm a plant. Hold 15–20 cm away in bright daylight and retake.')
    : inputGate.retakePrompt ||
      (wrongPartForFlower
        ? 'This photo shows leaves or fruit rather than an open blossom. Switch to Crop / Leaf Scan Mode or retake a flower close-up.'
        : '');

  const displayNameWithBotanical = !isValidPlant
    ? ''
    : formatDisplayNameWithBotanical(speciesCommon, speciesScientific);

  const healthStatus = !isValidPlant
    ? ('unknown' as const)
    : statusCategory === 'Healthy'
      ? ('healthy' as const)
      : diseaseAssessment?.severityLevel === 'critical'
        ? ('critical' as const)
        : ('needs_care' as const);

  const primaryIssueCategory = !isValidPlant
    ? ('unknown' as const)
    : statusCategory === 'Healthy'
      ? ('healthy' as const)
      : statusCategory === 'Flower Drop Risk'
        ? ('flower_drop_risk' as const)
        : statusCategory === 'Nutrient Stress'
          ? ('nutrient_deficiency' as const)
          : diseaseAssessment?.status === 'pest_damage'
            ? ('pest' as const)
            : diseaseAssessment?.visualCondition === 'suspected_bacterial'
              ? ('bacterial' as const)
              : diseaseAssessment?.visualCondition === 'suspected_viral'
                ? ('viral' as const)
                : ('fungal' as const);

  const differentialDiagnoses = !isValidPlant
    ? []
    : (diseaseAssessment?.differentialDiagnoses || []).slice(0, 2);

  const consultKvkUrgent =
    isValidPlant &&
    (diseaseAssessment?.severityLevel === 'critical' ||
      diseaseAssessment?.flowerDropRiskLevel === 'high' ||
      healthStatus === 'critical');

  return {
    isValidPlant,
    subjectType,
    isFlower: isValidPlant && isFlower,
    qualityNote,
    retakeGuidance: !isValidPlant || wrongPartForFlower ? qualityNote : '',
    displayNameWithBotanical,
    speciesCommon,
    speciesScientific,
    confidencePercent,
    statusCategory,
    healthStatus,
    primaryIssueCategory,
    riskScore,
    observations,
    plantDoctorExplanation: !isValidPlant
      ? { visibleSymptoms: '', rootCausePlain: '' }
      : {
          visibleSymptoms:
            observations[0] ||
            (statusCategory === 'Healthy'
              ? 'Petals and foliage appear firm, evenly colored, and free of visible lesions.'
              : 'Localized visual stress detected on the inspected plant tissue.'),
          rootCausePlain:
            diseaseAssessment?.uncertaintyNote ||
            (statusCategory === 'Healthy'
              ? 'Balanced light, watering, and airflow are supporting normal growth.'
              : 'Moisture swings, surface humidity, sap-feeding pests, or localized pathogens may be stressing buds and foliage.'),
        },
    differentialDiagnoses,
    treatmentPlan: !isValidPlant
      ? {
          immediateActions: [],
          organicRemedies: [],
          targetedChemicalInputs: [],
          careAdjustments: {
            watering: '',
            sunlight: '',
            soilAndNutrition: '',
            flowerDropPrevention: '',
          },
        }
      : {
          immediateActions: diseaseAssessment?.recommendedActions || [],
          organicRemedies: diseaseAssessment?.culturalOrganicCare || [],
          targetedChemicalInputs:
            statusCategory === 'Healthy'
              ? []
              : [
                  diseaseAssessment?.chemicalGuardrailSummary ||
                    'Consult your local KVK officer for registered active-ingredient options, PPE, and pre-harvest interval (PHI) verification.',
                ],
          careAdjustments: {
            watering:
              'Irrigate at the root zone in the early morning and keep blossoms and foliage dry overnight.',
            sunlight:
              'Ensure clear morning light and gentle shade or cooling airflow if afternoon temperatures exceed 33°C.',
            soilAndNutrition: nutrientGuidance.recommendationEn,
            flowerDropPrevention:
              isFlower || statusCategory === 'Flower Drop Risk'
                ? 'Avoid sudden soil dry-down or excess nitrogen during active bud opening and flowering.'
                : '',
          },
        },
    recoveryTimeline: !isValidPlant
      ? {
          improvementSigns: '',
          expectedRecoveryDays: '',
          beforeAfterScanGuidance: '',
          consultKvkUrgent: false,
          kvkAdviceNote: '',
        }
      : {
          improvementSigns:
            statusCategory === 'Healthy'
              ? 'New leaves and flower buds continue opening cleanly with firm tissue.'
              : 'Existing spots stop spreading and fresh buds or young leaves emerge clean.',
          expectedRecoveryDays:
            statusCategory === 'Healthy' ? 'Ongoing maintenance' : '5–10 days for early stabilization',
          beforeAfterScanGuidance:
            'Take a Before & After follow-up scan of the same branch in 48–72 hours in morning light to track recovery.',
          consultKvkUrgent,
          kvkAdviceNote: consultKvkUrgent
            ? 'High or critical stress detected — consult your nearest Krishi Vigyan Kendra (KVK) or agronomist with a fresh sample promptly.'
            : 'Verify soil nutrient balance and local crop advisories with your KVK if symptoms worsen.',
        },
    fertilizerAdvice: !isValidPlant
      ? {
          summary: '',
          nutrientsToFavor: [],
          avoidOrCaution: [],
          timingAndKvkNote: '',
        }
      : {
          summary: nutrientGuidance.recommendationEn,
          nutrientsToFavor: nutrientGuidance.primaryNutrients || [],
          avoidOrCaution: nutrientGuidance.avoidExcessNote ? [nutrientGuidance.avoidExcessNote] : [],
          timingAndKvkNote: [nutrientGuidance.applicationTimingEn, nutrientGuidance.soilTestCaveatEn]
            .filter(Boolean)
            .join(' '),
        },
    pestAndDiseaseGuidance: !isValidPlant
      ? {
          identifiedIssues: [],
          immediateSteps: [],
          controlOptions: [],
          safetyNote: '',
        }
      : {
          identifiedIssues:
            statusCategory === 'Healthy'
              ? []
              : [diseaseAssessment?.suspectedCondition || 'Possible crop stress requiring closer check'],
          immediateSteps: diseaseAssessment?.recommendedActions || [],
          controlOptions: diseaseAssessment?.culturalOrganicCare || [],
          safetyNote:
            diseaseAssessment?.chemicalGuardrailSummary ||
            'Confirm registered active ingredients and pre-harvest intervals (PHI) with your local KVK officer before spraying.',
        },
    pesticideLinks: [],
  };
}

export async function runUnifiedDetectionPipeline(params: {
  imageBuffer: Buffer;
  mimeType: string;
  mode?: DetectionMode;
  scanMode?: ScanFocusMode;
  cropHint?: string | null;
  growthStageHint?: string | null;
  organHint?: string | null;
  notes?: string;
  weatherSummary?: string;
  fieldContext?: StructuredScanFieldContext | null;
  past72h?: Past72hWeatherSoilMetrics | null;
  districtHint?: string | null;
  stateHint?: string | null;
  language?: string;
  clientQualityScore?: number;
  clientQualityIssues?: string[];
  clientQualityRejected?: boolean;
}): Promise<UnifiedDetectionResult> {
  const pipelineStart = Date.now();
  const mode: DetectionMode =
    params.mode === 'identify_plant' ||
    params.mode === 'identify_flower' ||
    params.mode === 'detect_disease' ||
    params.mode === 'complete_analysis'
      ? params.mode
      : 'complete_analysis';
  const scanMode = normalizeScanFocusMode(params.scanMode, mode);

  const steps: DetectionPipelineStepLog[] = [];
  const warnings: string[] = [];
  const modelsUsed = new Set<string>();

  // Step 1: Validate image integrity, format, resolution, brightness, sharpness
  const valStart = Date.now();
  const validation = await validateDecodedImageBuffer({
    buffer: params.imageBuffer,
    mimeType: params.mimeType,
    clientQualityScore: params.clientQualityScore,
    clientQualityIssues: params.clientQualityIssues,
    clientQualityRejected: params.clientQualityRejected,
  });
  steps.push({
    id: 'validate_image',
    label: 'Validating image',
    status: validation.valid ? 'completed' : 'rejected',
    durationMs: Date.now() - valStart,
    detail: validation.valid
      ? `${validation.width}x${validation.height} ${validation.mimeType}`
      : validation.reason,
  });

  if (!validation.valid) {
    const fallbackCrop = params.cropHint && params.cropHint !== 'Auto' ? params.cropHint : 'Crop';
    const fallbackStage = params.growthStageHint || 'flowering';
    const retakeNutrientGuidance = buildTargetedNutrientGuidance({
      crop: fallbackCrop,
      growthStage: fallbackStage,
      visualCondition: 'uncertain',
      detectedProblemName: 'Unable to assess reliably',
      imageQualityOk: false,
      plantPart: 'unknown',
    });
    const invalidInputGate = buildInputGateSummary({
      validationValid: false,
      retakeGuidance: validation.retakeGuidance,
      flowerIdentification: null,
      plantIdentification: null,
      diseaseAssessment: null,
      plantPart: 'unknown',
    });
    const invalidStructured: StructuredScanDiagnosis = {
      isValidPlant: false,
      subjectType: 'unreadable',
      isFlower: false,
      qualityNote:
        validation.retakeGuidance ||
        validation.reason ||
        'Hold 15–20 cm away in bright daylight so petals and leaves are clear, then retake.',
      retakeGuidance:
        validation.retakeGuidance ||
        validation.reason ||
        'Hold 15–20 cm away in bright daylight so petals and leaves are clear, then retake.',
      displayNameWithBotanical: '',
      speciesCommon: '',
      speciesScientific: '',
      confidencePercent: 0,
      statusCategory: 'Unclear / Retake',
      healthStatus: 'unknown',
      primaryIssueCategory: 'unknown',
      riskScore: null,
      observations: [],
      plantDoctorExplanation: {
        visibleSymptoms: '',
        rootCausePlain: '',
      },
      differentialDiagnoses: [],
      treatmentPlan: {
        immediateActions: [],
        organicRemedies: [],
        targetedChemicalInputs: [],
        careAdjustments: {
          watering: '',
          sunlight: '',
          soilAndNutrition: '',
          flowerDropPrevention: '',
        },
      },
      recoveryTimeline: {
        improvementSigns: '',
        expectedRecoveryDays: '',
        beforeAfterScanGuidance: '',
        consultKvkUrgent: false,
        kvkAdviceNote: '',
      },
      fertilizerAdvice: {
        summary: '',
        nutrientsToFavor: [],
        avoidOrCaution: [],
        timingAndKvkNote: '',
      },
      pestAndDiseaseGuidance: {
        identifiedIssues: [],
        immediateSteps: [],
        controlOptions: [],
        safetyNote: '',
      },
      pesticideLinks: [],
    };
    return {
      mode,
      scanMode,
      isValidPlant: false,
      displayNameWithBotanical: '',
      pesticideLinks: [],
      structuredScan: invalidStructured,
      inputGate: invalidInputGate,
      validation,
      preprocessing: null,
      plantIdentification: null,
      flowerIdentification: null,
      diseaseAssessment:
        mode === 'detect_disease' || mode === 'complete_analysis'
          ? {
              status: 'unable_to_assess',
              unableToAssess: true,
              plantName: params.cropHint && params.cropHint !== 'Auto' ? params.cropHint : 'Unknown',
              plantPart: 'unknown',
              healthStatusLabel: 'Unable to assess reliably',
              diagnosisCategory: 'Image Quality Retake Needed',
              flowerDropRiskLevel: 'none',
              phenologyStage: fallbackStage,
              phenologyStageLabel: formatPhenologyStageLabel(fallbackStage),
              suspectedCondition: 'Unable to assess reliably',
              visualCondition: 'uncertain',
              severityLevel: 'none',
              affectedAreaEstimate: 'Unreadable image',
              symptomsDetected: [],
              confidence: 0,
              confidenceLabel: 'Unable to assess',
              uncertaintyNote: validation.reason || 'Image failed clarity or format validation.',
              possibleCauses: [],
              recommendedActions: [validation.retakeGuidance || 'Hold 15–20 cm away in daylight so petals and stigma/base are clear, and retry.'],
              culturalOrganicCare: [],
              preventionSuggestions: [],
              furtherInspectionRequired: true,
              furtherInspectionReasons: [validation.reason || 'Image quality check rejected photo.'],
              undersideShotNeeded: true,
              differentialDiagnoses: [],
              boundingRegion: null,
              nutrientFertilizerGuidance: retakeNutrientGuidance,
              modelUsed: 'quality-gate-rejected',
              plantdocLeafApplied: false,
              durationMs: 0,
            }
          : null,
      healthObservations: {
        plantName: params.cropHint && params.cropHint !== 'Auto' ? params.cropHint : 'Unknown',
        plantPart: 'unknown',
        phenologyStageLabel: formatPhenologyStageLabel(fallbackStage),
        diagnosisCategory: 'Image Quality Retake Needed',
        flowerDropRiskLevel: 'none',
        symptomsDetected: [],
        affectedAreaEstimate: 'Unable to assess',
        imageClaritySummary: validation.reason || 'Image failed quality validation.',
        environmentalNotes: params.weatherSummary ? [params.weatherSummary] : [],
      },
      recommendedActions: {
        immediateActions: [validation.retakeGuidance || 'Hold 15–20 cm away in bright, diffused daylight and retake.'],
        culturalOrganicCare: [],
        preventionSuggestions: [],
        furtherInspectionRequired: true,
        furtherInspectionNotes: [validation.reason || 'Clear photograph required.'],
        retakeGuidance: validation.retakeGuidance || null,
        nutrientFertilizerGuidance: retakeNutrientGuidance,
      },
      processingSteps: steps,
      totalDurationMs: Date.now() - pipelineStart,
      modelsUsed: ['quality-gate-rejected'],
      warnings: validation.reason ? [validation.reason] : [],
    };
  }

  // Step 2: Preprocess image + parallel Pl@ntNet cross-reference when available
  const pnPromise: Promise<PlantNetIdentifyResult | null> = hasPlantNetApiKey()
    ? identifyWithPlantNet({
        imageBuffer: params.imageBuffer,
        organ: mapBloomGuardPartToPlantNetOrgan(params.organHint || undefined),
        language: params.language,
        topK: 4,
      }).catch(() => null)
    : Promise.resolve(null);

  const [preprocessed, pnRes] = await Promise.all([
    preprocessImageBuffer(params.imageBuffer),
    pnPromise,
  ]);
  steps.push({
    id: 'preprocess_image',
    label: 'Preprocessing image',
    status: 'completed',
    durationMs: preprocessed.durationMs,
    detail: `Normalized ${preprocessed.processedWidth}x${preprocessed.processedHeight} · EXIF stripped`,
  });

  const topPn = pnRes?.isPlant && pnRes.results.length > 0 ? pnRes.results[0] : null;
  if (pnRes?.modelVersion) {
    modelsUsed.add(pnRes.modelVersion);
  }
  const plantnetHintText = topPn
    ? `${topPn.commonNames[0] || topPn.scientificNameWithoutAuthor} (${topPn.scientificNameWithoutAuthor}, score ${Math.round(topPn.score * 100)}%${topPn.family ? `, family ${topPn.family}` : ''})`
    : null;

  // Step 3 (Fast Structured Primary Path via Server-Side Gemini Structured Schema)
  if (hasGeminiApiKey()) {
    const gemStart = Date.now();
    try {
      const mergedFieldContext: StructuredScanFieldContext = {
        temperatureC: params.fieldContext?.temperatureC ?? null,
        humidityPct: params.fieldContext?.humidityPct ?? null,
        soilMoisturePct: params.fieldContext?.soilMoisturePct ?? params.past72h?.avgSoilMoisturePct ?? null,
        locationName:
          params.fieldContext?.locationName ||
          [params.districtHint, params.stateHint].filter(Boolean).join(', ') ||
          null,
        weatherSummary: params.weatherSummary || params.fieldContext?.weatherSummary || null,
      };

      const { modelUsed: gemModel, structured, extras } = await analyzeStructuredScanWithGemini({
        imageBase64: preprocessed.visionBase64,
        mimeType: preprocessed.visionMimeType,
        scanMode,
        selectedCrop: params.cropHint,
        growthStageHint: params.growthStageHint,
        fieldContext: mergedFieldContext,
        plantnetHint: plantnetHintText,
        notes: params.notes,
        language: params.language,
      });
      modelsUsed.add(gemModel);

      const isValidPlant =
        structured.isValidPlant !== false && !isInvalidPlantSubjectType(structured.subjectType);

      // Enrich species name with Pl@ntNet match ONLY when subject is confirmed to be a real plant
      if (isValidPlant && topPn && topPn.score >= 0.3) {
        if (!structured.speciesScientific) {
          structured.speciesScientific = topPn.scientificNameWithoutAuthor;
        }
        if (/^(field crop|unknown|unconfirmed plant|unidentified plant)$/i.test(structured.speciesCommon)) {
          structured.speciesCommon = topPn.commonNames[0] || topPn.scientificNameWithoutAuthor;
        }
      }

      const isPlant = isValidPlant;
      const cleanCommon = isPlant ? structured.speciesCommon?.trim() || '' : '';
      const cleanSci = isPlant ? structured.speciesScientific?.trim() || '' : '';
      const matchedTaxon = isPlant
        ? (cleanSci ? lookupTaxon(cleanSci) : null) ||
          (cleanCommon && !/^(field crop|unknown|unconfirmed plant|unidentified plant)$/i.test(cleanCommon)
            ? lookupTaxon(cleanCommon)
            : null)
        : null;
      const matchedRegistry =
        isPlant &&
        cleanCommon &&
        !/^(field crop|unknown|unconfirmed plant|unidentified plant)$/i.test(cleanCommon)
          ? getCropProfile(cleanCommon)
          : null;
      const isRealRegistry = Boolean(matchedRegistry && matchedRegistry.id !== 'field_crop');

      const resolvedCropName = !isPlant
        ? ''
        : (isRealRegistry ? matchedRegistry!.nameEn : null) ||
          structured.speciesCommon ||
          matchedTaxon?.vernacularName ||
          'Field Crop';

      const resolvedScientific = !isPlant
        ? ''
        : structured.speciesScientific ||
          (matchedTaxon?.taxonRank === 'species' ? matchedTaxon.scientificName : '') ||
          topPn?.scientificNameWithoutAuthor ||
          '';

      const resolvedDisplayCommon = !isPlant
        ? ''
        : structured.speciesCommon &&
            !/^(field crop|unknown|unconfirmed plant|unidentified plant)$/i.test(structured.speciesCommon)
          ? structured.speciesCommon
          : resolvedCropName;

      structured.isValidPlant = isPlant;
      structured.speciesCommon = resolvedDisplayCommon;
      structured.speciesScientific = resolvedScientific;
      structured.displayNameWithBotanical = isPlant
        ? formatDisplayNameWithBotanical(resolvedDisplayCommon, resolvedScientific)
        : '';
      if (!isPlant) {
        structured.isFlower = false;
        structured.confidencePercent = 0;
        structured.statusCategory = 'Unclear / Retake';
        structured.healthStatus = 'unknown';
        structured.primaryIssueCategory = 'unknown';
        structured.retakeGuidance = structured.retakeGuidance || structured.qualityNote;
        structured.riskScore = null;
        structured.observations = [];
        structured.plantDoctorExplanation = {
          visibleSymptoms: '',
          rootCausePlain: '',
        };
        structured.differentialDiagnoses = [];
        structured.treatmentPlan = {
          immediateActions: [],
          organicRemedies: [],
          targetedChemicalInputs: [],
          careAdjustments: {
            watering: '',
            sunlight: '',
            soilAndNutrition: '',
            flowerDropPrevention: '',
          },
        };
        structured.recoveryTimeline = {
          improvementSigns: '',
          expectedRecoveryDays: '',
          beforeAfterScanGuidance: '',
          consultKvkUrgent: false,
          kvkAdviceNote: '',
        };
        structured.fertilizerAdvice = {
          summary: '',
          nutrientsToFavor: [],
          avoidOrCaution: [],
          timingAndKvkNote: '',
        };
        structured.pestAndDiseaseGuidance = {
          identifiedIssues: [],
          immediateSteps: [],
          controlOptions: [],
          safetyNote: '',
        };
        structured.pesticideLinks = [];
      }

      const durationMs = Date.now() - gemStart;
      const confNorm = Number((structured.confidencePercent / 100).toFixed(2));
      const growthStage = isPlant
        ? extras.suggestedGrowthStage || (structured.isFlower ? 'flowering' : 'vegetative')
        : 'vegetative';
      const phenologyLabel = isPlant ? formatPhenologyStageLabel(growthStage) : 'Not applicable';
      const inputGate = buildInputGateFromStructured(structured, scanMode);
      const nutrientGuidance = isPlant
        ? buildNutrientGuidanceFromStructured(structured, resolvedCropName, growthStage)
        : null;

      const plantIdentification: PlantSpeciesIdentificationResult = {
        status: !isPlant
          ? structured.subjectType === 'non_plant'
            ? 'not_a_plant'
            : 'inconclusive'
          : structured.confidencePercent >= 65
            ? 'identified'
            : 'probable',
        isPlant,
        inconclusive: !isPlant || structured.confidencePercent < 30,
        commonName: isPlant ? resolvedCropName : 'No plant detected',
        scientificName: isPlant ? resolvedScientific || null : null,
        plantFamily: isPlant ? extras.plantFamily || topPn?.family || null : null,
        plantCategory: isPlant
          ? extras.plantCategory || (structured.isFlower ? 'Flowers & Ornamentals' : 'Field Crop')
          : 'Non-plant',
        plantPart: isPlant ? extras.plantPart : structured.subjectType,
        suggestedGrowthStage: growthStage,
        phenologyStageLabel: phenologyLabel,
        confidence: isPlant ? confNorm : 0,
        confidenceLabel: isPlant ? `${structured.confidencePercent}%` : 'Invalid Plant',
        alternativeMatches: isPlant
          ? extras.alternativeMatches.map((a) => ({
              commonName: a.commonName,
              scientificName: a.scientificName || null,
              family: a.family || null,
              confidence: typeof a.confidence === 'number' ? a.confidence : null,
            }))
          : [],
        identificationExplanation: isPlant
          ? structured.observations[0] || structured.qualityNote || ''
          : structured.qualityNote || 'No living plant, flower, bud, or leaf was detected.',
        visualTraitsObserved: isPlant ? structured.observations : [],
        modelUsed: gemModel,
        plantnetUsed: isPlant && Boolean(topPn),
        plantnetBestMatch:
          isPlant && topPn
            ? `${topPn.commonNames[0] || topPn.scientificNameWithoutAuthor} (${Math.round(topPn.score * 100)}%)`
            : null,
        matchedRegistryCrop: isPlant && isRealRegistry ? matchedRegistry!.nameEn : null,
        durationMs,
      };

      const flowerSubjectClass: FlowerIdentificationResult['subjectClassification'] = !isPlant
        ? 'non_plant'
        : structured.subjectType === 'flower'
          ? 'individual_flower'
          : structured.subjectType === 'bud'
            ? 'flower_bud'
            : structured.subjectType === 'fruit_or_pod' || structured.subjectType === 'fruit'
              ? 'fruit_pod'
              : 'leaves_and_stems';

      const flowerIdentification: FlowerIdentificationResult = {
        status: !isPlant
          ? structured.subjectType === 'non_plant'
            ? 'not_a_plant'
            : 'inconclusive'
          : structured.isFlower
            ? 'identified'
            : 'inconclusive',
        subjectClassification: flowerSubjectClass,
        subjectClassificationLabel: inputGate.subjectLabel,
        isFloweringSubject: isPlant && structured.isFlower,
        estimatedFlowerCount: isPlant && structured.isFlower ? 1 : 0,
        flowerName: !isPlant ? 'Invalid Plant' : structured.isFlower ? resolvedCropName : inputGate.subjectLabel,
        broadFlowerCategory: isPlant ? extras.plantCategory || null : null,
        scientificName: isPlant ? resolvedScientific || null : null,
        family: isPlant ? extras.plantFamily || topPn?.family || null : null,
        confidence: isPlant && structured.isFlower ? confNorm : 0,
        confidenceLabel: !isPlant
          ? 'Invalid Plant'
          : structured.isFlower
            ? `${structured.confidencePercent}%`
            : 'Not a flower',
        inconclusive: !isPlant || !structured.isFlower,
        visibleCharacteristics: isPlant ? structured.observations : [],
        alternativeMatches: [],
        explanation: structured.qualityNote || structured.observations[0] || '',
        modelUsed: gemModel,
        durationMs,
      };

      const diseaseStatus: PlantDiseaseDetectionResult['status'] =
        !isPlant
          ? structured.subjectType === 'non_plant'
            ? 'not_a_plant'
            : 'unable_to_assess'
          : structured.statusCategory === 'Healthy'
            ? 'healthy'
            : structured.statusCategory === 'Nutrient Stress'
              ? 'nutrient_deficiency'
              : structured.statusCategory === 'Flower Drop Risk'
                ? 'abiotic_stress'
                : 'suspected_disease';

      const visualCondition =
        !isPlant
          ? 'uncertain'
          : structured.statusCategory === 'Healthy'
            ? 'healthy'
            : structured.statusCategory === 'Nutrient Stress'
              ? 'nutrient_stress'
              : structured.statusCategory === 'Flower Drop Risk'
                ? 'abiotic_stress'
                : 'suspected_fungal';

      const suspectedCondition = !isPlant
        ? 'Invalid Plant'
        : structured.statusCategory === 'Healthy'
          ? 'Healthy Tissue — No Active Disease or Pest Signs'
          : structured.statusCategory === 'Unclear / Retake'
            ? 'Unable to assess reliably'
            : structured.pestAndDiseaseGuidance.identifiedIssues[0] || structured.statusCategory;

      const diseaseAssessment: PlantDiseaseDetectionResult = {
        status: diseaseStatus,
        unableToAssess: !isPlant,
        plantName: isPlant ? resolvedCropName : '',
        plantPart: isPlant ? extras.plantPart : structured.subjectType,
        healthStatusLabel: isPlant ? structured.statusCategory : 'Invalid Plant',
        diagnosisCategory: isPlant ? extras.diagnosisCategory || structured.statusCategory : 'Invalid Plant',
        flowerDropRiskLevel: isPlant ? extras.flowerDropRiskLevel : 'none',
        phenologyStage: growthStage,
        phenologyStageLabel: phenologyLabel,
        suspectedCondition,
        visualCondition,
        severityLevel: isPlant ? extras.severityLevel : 'none',
        affectedAreaEstimate: !isPlant
          ? ''
          : extras.affectedAreaEstimate || (structured.statusCategory === 'Healthy' ? 'None visible' : 'Localized visual check'),
        symptomsDetected: isPlant ? structured.observations : [],
        confidence: isPlant ? confNorm : 0,
        confidenceLabel: isPlant ? `${structured.confidencePercent}%` : 'Invalid Plant',
        uncertaintyNote: structured.qualityNote || structured.observations[0] || '',
        possibleCauses: isPlant ? structured.pestAndDiseaseGuidance.identifiedIssues : [],
        recommendedActions: isPlant ? structured.pestAndDiseaseGuidance.immediateSteps : [],
        culturalOrganicCare: isPlant ? structured.pestAndDiseaseGuidance.controlOptions : [],
        preventionSuggestions: isPlant ? [structured.fertilizerAdvice.timingAndKvkNote].filter(Boolean) : [],
        furtherInspectionRequired: !isPlant || structured.statusCategory !== 'Healthy',
        furtherInspectionReasons: structured.qualityNote ? [structured.qualityNote] : [],
        undersideShotNeeded: isPlant ? extras.undersideShotNeeded : false,
        differentialDiagnoses: isPlant ? extras.differentialDiagnoses : [],
        boundingRegion: isPlant ? extras.boundingRegion : null,
        chemicalGuardrailSummary: isPlant ? structured.pestAndDiseaseGuidance.safetyNote : null,
        nutrientFertilizerGuidance: nutrientGuidance,
        modelUsed: gemModel,
        plantdocLeafApplied: false,
        durationMs,
      };

      steps.push({
        id: 'structured_visual_analysis',
        label: 'Analyzing subject, species & health',
        status: isPlant ? 'completed' : 'rejected',
        durationMs,
        detail: `${structured.subjectType} · ${isPlant ? resolvedCropName : 'Invalid Plant'} · ${structured.statusCategory}`,
      });

      return {
        mode,
        scanMode,
        isValidPlant: isPlant,
        displayNameWithBotanical: isPlant ? structured.displayNameWithBotanical : '',
        pesticideLinks: isPlant ? structured.pesticideLinks : [],
        structuredScan: structured,
        inputGate,
        validation,
        preprocessing: {
          origWidth: preprocessed.origWidth,
          origHeight: preprocessed.origHeight,
          processedWidth: preprocessed.processedWidth,
          processedHeight: preprocessed.processedHeight,
          exifStripped: preprocessed.exifStripped,
          orientationNormalized: preprocessed.orientationNormalized,
          durationMs: preprocessed.durationMs,
          metrics: preprocessed.metrics,
        },
        plantIdentification,
        flowerIdentification,
        diseaseAssessment,
        healthObservations: {
          plantName: isPlant ? resolvedCropName : '',
          plantPart: isPlant ? extras.plantPart : structured.subjectType,
          phenologyStageLabel: phenologyLabel,
          diagnosisCategory: isPlant ? extras.diagnosisCategory || structured.statusCategory : 'Invalid Plant',
          flowerDropRiskLevel: isPlant ? extras.flowerDropRiskLevel : 'none',
          symptomsDetected: isPlant ? structured.observations : [],
          affectedAreaEstimate: diseaseAssessment.affectedAreaEstimate,
          imageClaritySummary: `${validation.width}x${validation.height} · brightness ${validation.meanBrightness}/255 · sharpness variance ${validation.blurVariance}`,
          environmentalNotes: isPlant && params.weatherSummary ? [params.weatherSummary] : [],
        },
        recommendedActions: {
          immediateActions: !isPlant
            ? []
            : structured.pestAndDiseaseGuidance.immediateSteps.length > 0
              ? structured.pestAndDiseaseGuidance.immediateSteps
              : [structured.fertilizerAdvice.summary],
          culturalOrganicCare: isPlant ? structured.pestAndDiseaseGuidance.controlOptions : [],
          preventionSuggestions: isPlant ? [structured.fertilizerAdvice.timingAndKvkNote].filter(Boolean) : [],
          furtherInspectionRequired: !isPlant || structured.statusCategory !== 'Healthy',
          furtherInspectionNotes: structured.qualityNote ? [structured.qualityNote] : [],
          retakeGuidance: structured.qualityNote || null,
          chemicalControlNote: isPlant ? structured.pestAndDiseaseGuidance.safetyNote : '',
          nutrientFertilizerGuidance: nutrientGuidance,
        },
        processingSteps: steps,
        totalDurationMs: Date.now() - pipelineStart,
        modelsUsed: Array.from(modelsUsed),
        warnings,
      };
    } catch {
      // Fall through cleanly to local + Pl@ntNet screening if upstream call fails
    }
  }

  // Fallback path (offline / key unset / transient upstream interruption)
  let plantIdentification: PlantSpeciesIdentificationResult | null = null;
  let flowerIdentification: FlowerIdentificationResult | null = null;
  let diseaseAssessment: PlantDiseaseDetectionResult | null = null;

  if (mode === 'identify_plant' || mode === 'complete_analysis' || mode === 'detect_disease') {
    plantIdentification = await identifyPlantSpecies({
      visionBuffer: preprocessed.visionBuffer,
      visionBase64: preprocessed.visionBase64,
      visionMimeType: preprocessed.visionMimeType,
      metrics: preprocessed.metrics,
      language: params.language,
      organHint: params.organHint,
      cropHint: params.cropHint,
    });
    modelsUsed.add(plantIdentification.modelUsed);
    steps.push({
      id: 'identify_plant',
      label: 'Identifying plant',
      status: plantIdentification.isPlant ? 'completed' : 'rejected',
      durationMs: plantIdentification.durationMs,
      detail: plantIdentification.commonName,
    });
  } else {
    steps.push({
      id: 'identify_plant',
      label: 'Identifying plant',
      status: 'skipped',
      durationMs: 0,
    });
  }

  const localOnlyNonPlant =
    plantIdentification?.modelUsed === 'bloomguard-botanical-gate-v2' && !plantIdentification.isPlant;
  const confirmedNonPlant = Boolean(
    plantIdentification && !plantIdentification.isPlant && !localOnlyNonPlant
  );

  if (mode === 'identify_flower' || (mode === 'complete_analysis' && !confirmedNonPlant)) {
    flowerIdentification = await identifyFlower({
      visionBuffer: preprocessed.visionBuffer,
      visionBase64: preprocessed.visionBase64,
      visionMimeType: preprocessed.visionMimeType,
      metrics: preprocessed.metrics,
      language: params.language,
    });
    modelsUsed.add(flowerIdentification.modelUsed);
    steps.push({
      id: 'identify_flower',
      label: 'Identifying flower',
      status: flowerIdentification.subjectClassification === 'non_plant' ? 'rejected' : 'completed',
      durationMs: flowerIdentification.durationMs,
      detail: `${flowerIdentification.subjectClassificationLabel} · ${flowerIdentification.flowerName}`,
    });

    if (
      plantIdentification &&
      (plantIdentification.inconclusive || localOnlyNonPlant) &&
      !flowerIdentification.inconclusive &&
      flowerIdentification.isFloweringSubject &&
      flowerIdentification.flowerName &&
      !/inconclusive|no flower/i.test(flowerIdentification.flowerName)
    ) {
      plantIdentification = {
        ...plantIdentification,
        isPlant: true,
        status: flowerIdentification.status,
        inconclusive: false,
        commonName: flowerIdentification.flowerName,
        scientificName: flowerIdentification.scientificName,
        plantFamily: flowerIdentification.family,
        plantCategory: 'Flowers & Ornamentals',
        plantPart:
          flowerIdentification.subjectClassification === 'flower_bud' ? 'flower_bud' : 'open_blossom',
        suggestedGrowthStage: 'flowering',
        confidence: flowerIdentification.confidence,
        confidenceLabel: flowerIdentification.confidenceLabel,
      };
    }
  } else {
    steps.push({
      id: 'identify_flower',
      label: 'Identifying flower',
      status: 'skipped',
      durationMs: 0,
      detail: confirmedNonPlant ? 'Skipped (no plant detected)' : undefined,
    });
  }

  const finalNonPlant = Boolean(
    plantIdentification && !plantIdentification.isPlant &&
      (!flowerIdentification || flowerIdentification.subjectClassification === 'non_plant')
  );

  if ((mode === 'detect_disease' || mode === 'complete_analysis') && !finalNonPlant) {
    const resolvedPlantName =
      (params.cropHint && !['auto', 'auto_detect', 'unknown', 'field crop', 'unspecified'].includes(params.cropHint.trim().toLowerCase())
        ? params.cropHint
        : null) ||
      (plantIdentification && !plantIdentification.inconclusive ? plantIdentification.commonName : null) ||
      (flowerIdentification && !flowerIdentification.inconclusive ? flowerIdentification.flowerName : null) ||
      'Unidentified Plant';

    const resolvedPart =
      flowerIdentification?.subjectClassification === 'individual_flower' ||
      flowerIdentification?.subjectClassification === 'multiple_flowers'
        ? 'open_blossom'
        : flowerIdentification?.subjectClassification === 'flower_bud'
          ? 'flower_bud'
          : plantIdentification?.plantPart || params.organHint || 'leaf';

    const resolvedIsPlant =
      (plantIdentification ? plantIdentification.isPlant : true) ||
      Boolean(flowerIdentification && flowerIdentification.subjectClassification !== 'non_plant');

    const plantConfirmedByVision = Boolean(
      (plantIdentification &&
        plantIdentification.isPlant &&
        plantIdentification.modelUsed !== 'bloomguard-botanical-gate-v2') ||
        (flowerIdentification &&
          flowerIdentification.isFloweringSubject &&
          flowerIdentification.modelUsed !== 'bloomguard-flower-structure-gate-v2')
    );

    diseaseAssessment = await detectPlantDisease({
      visionBuffer: preprocessed.visionBuffer,
      visionBase64: preprocessed.visionBase64,
      visionMimeType: preprocessed.visionMimeType,
      validation,
      metrics: preprocessed.metrics,
      plantName: resolvedPlantName,
      plantPart: resolvedPart,
      isPlant: resolvedIsPlant,
      plantConfirmedByVision,
      growthStage: params.growthStageHint || plantIdentification?.suggestedGrowthStage,
      notes: params.notes,
      weatherSummary: params.weatherSummary,
      past72h: params.past72h,
      districtHint: params.districtHint,
      stateHint: params.stateHint,
      language: params.language,
    });
    modelsUsed.add(diseaseAssessment.modelUsed);
    steps.push({
      id: 'detect_disease',
      label: 'Examining symptoms',
      status: diseaseAssessment.unableToAssess ? 'rejected' : 'completed',
      durationMs: diseaseAssessment.durationMs,
      detail: diseaseAssessment.suspectedCondition,
    });
  } else {
    steps.push({
      id: 'detect_disease',
      label: 'Examining symptoms',
      status: 'skipped',
      durationMs: 0,
      detail: confirmedNonPlant ? 'Skipped (no plant detected)' : undefined,
    });
  }

  const prepStart = Date.now();
  const displayPlantName =
    diseaseAssessment?.plantName ||
    (plantIdentification && !plantIdentification.inconclusive ? plantIdentification.commonName : null) ||
    (flowerIdentification && !flowerIdentification.inconclusive ? flowerIdentification.flowerName : null) ||
    plantIdentification?.commonName ||
    flowerIdentification?.flowerName ||
    'Unidentified Plant';

  const displayPlantPart =
    diseaseAssessment?.plantPart ||
    plantIdentification?.plantPart ||
    (flowerIdentification?.isFloweringSubject ? 'open_blossom' : 'leaf');

  const symptomsDetected = diseaseAssessment?.symptomsDetected || [];
  const environmentalNotes = params.weatherSummary ? [params.weatherSummary] : [];

  const immediateActions =
    diseaseAssessment?.recommendedActions && diseaseAssessment.recommendedActions.length > 0
      ? diseaseAssessment.recommendedActions
      : confirmedNonPlant || flowerIdentification?.subjectClassification === 'non_plant'
        ? ['Point the camera closely at a living plant leaf, flower, or stem in daylight and retry.']
        : ['Inspect both sides of leaves and flower buds physically in clear daylight.'];

  const furtherInspectionReasons = diseaseAssessment?.furtherInspectionReasons || [];
  if (plantIdentification?.inconclusive) {
    warnings.push('Plant species identification could not be confirmed from this photo alone.');
  }
  if (flowerIdentification?.inconclusive && flowerIdentification.isFloweringSubject) {
    warnings.push('Exact flower variety could not be confirmed from this photo alone.');
  }

  steps.push({
    id: 'prepare_assessment',
    label: 'Preparing assessment',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - prepStart),
  });

  const resolvedPhenologyStage =
    diseaseAssessment?.phenologyStage ||
    params.growthStageHint ||
    plantIdentification?.suggestedGrowthStage ||
    (flowerIdentification?.isFloweringSubject ? 'flowering' : 'vegetative');
  const resolvedPhenologyLabel =
    diseaseAssessment?.phenologyStageLabel ||
    plantIdentification?.phenologyStageLabel ||
    formatPhenologyStageLabel(resolvedPhenologyStage);
  const inputGate = buildInputGateSummary({
    validationValid: validation.valid,
    retakeGuidance: validation.retakeGuidance,
    flowerIdentification,
    plantIdentification,
    diseaseAssessment,
    plantPart: displayPlantPart,
  });
  const nutrientGuidance =
    diseaseAssessment?.nutrientFertilizerGuidance ||
    buildTargetedNutrientGuidance({
      crop: displayPlantName,
      growthStage: resolvedPhenologyStage,
      visualCondition: diseaseAssessment?.visualCondition || 'healthy',
      detectedProblemName: diseaseAssessment?.suspectedCondition || '',
      imageQualityOk: validation.valid && !diseaseAssessment?.unableToAssess,
      plantPart: displayPlantPart,
      heatDrynessStress: /heat|dryness|3[5-9]°C|4\d°C/i.test(params.weatherSummary || ''),
    });

  const structuredScan = buildStructuredScanFromFallback({
    scanMode,
    inputGate,
    plantIdentification,
    flowerIdentification,
    diseaseAssessment,
    nutrientGuidance,
    weatherSummary: params.weatherSummary,
  });

  const isFallbackValidPlant = structuredScan.isValidPlant;

  if (!isFallbackValidPlant && diseaseAssessment) {
    diseaseAssessment = {
      ...diseaseAssessment,
      unableToAssess: true,
      plantName: '',
      healthStatusLabel: 'Invalid Plant',
      diagnosisCategory: 'Invalid Plant',
      flowerDropRiskLevel: 'none',
      severityLevel: 'none',
      symptomsDetected: [],
      confidence: 0,
      confidenceLabel: 'Invalid Plant',
      possibleCauses: [],
      recommendedActions: [],
      culturalOrganicCare: [],
      preventionSuggestions: [],
      differentialDiagnoses: [],
      boundingRegion: null,
      chemicalGuardrailSummary: null,
      nutrientFertilizerGuidance: null,
    };
  }

  return {
    mode,
    scanMode,
    isValidPlant: isFallbackValidPlant,
    displayNameWithBotanical: isFallbackValidPlant ? structuredScan.displayNameWithBotanical : '',
    pesticideLinks: isFallbackValidPlant ? structuredScan.pesticideLinks : [],
    structuredScan,
    inputGate,
    validation,
    preprocessing: {
      origWidth: preprocessed.origWidth,
      origHeight: preprocessed.origHeight,
      processedWidth: preprocessed.processedWidth,
      processedHeight: preprocessed.processedHeight,
      exifStripped: preprocessed.exifStripped,
      orientationNormalized: preprocessed.orientationNormalized,
      durationMs: preprocessed.durationMs,
      metrics: preprocessed.metrics,
    },
    plantIdentification,
    flowerIdentification,
    diseaseAssessment,
    healthObservations: {
      plantName: isFallbackValidPlant ? displayPlantName : '',
      plantPart: isFallbackValidPlant ? displayPlantPart : structuredScan.subjectType,
      phenologyStageLabel: isFallbackValidPlant ? resolvedPhenologyLabel : 'Not applicable',
      diagnosisCategory: isFallbackValidPlant ? diseaseAssessment?.diagnosisCategory : 'Invalid Plant',
      flowerDropRiskLevel: isFallbackValidPlant ? diseaseAssessment?.flowerDropRiskLevel || 'none' : 'none',
      symptomsDetected: isFallbackValidPlant ? symptomsDetected : [],
      affectedAreaEstimate: isFallbackValidPlant ? diseaseAssessment?.affectedAreaEstimate || 'Not assessed' : '',
      imageClaritySummary: `${validation.width}x${validation.height} · brightness ${validation.meanBrightness}/255 · sharpness variance ${validation.blurVariance}`,
      environmentalNotes: isFallbackValidPlant ? environmentalNotes : [],
    },
    recommendedActions: {
      immediateActions: isFallbackValidPlant ? immediateActions : [],
      culturalOrganicCare: isFallbackValidPlant ? diseaseAssessment?.culturalOrganicCare || [] : [],
      preventionSuggestions: isFallbackValidPlant ? diseaseAssessment?.preventionSuggestions || [] : [],
      furtherInspectionRequired: !isFallbackValidPlant || (diseaseAssessment ? diseaseAssessment.furtherInspectionRequired : true),
      furtherInspectionNotes: isFallbackValidPlant ? furtherInspectionReasons : structuredScan.qualityNote ? [structuredScan.qualityNote] : [],
      retakeGuidance: isFallbackValidPlant
        ? validation.retakeGuidance || null
        : structuredScan.qualityNote || inputGate.retakePrompt || validation.retakeGuidance || null,
      chemicalControlNote: isFallbackValidPlant
        ? diseaseAssessment?.chemicalGuardrailSummary ||
          'Confirm registered active ingredient class and pre-harvest interval (PHI) with your local KVK officer before spraying.'
        : '',
      nutrientFertilizerGuidance: isFallbackValidPlant ? nutrientGuidance : null,
    },
    processingSteps: steps,
    totalDurationMs: Date.now() - pipelineStart,
    modelsUsed: Array.from(modelsUsed),
    warnings,
  };
}
