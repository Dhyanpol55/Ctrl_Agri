import type {
  DetectionMode,
  DetectionPipelineStepLog,
  FlowerIdentificationResult,
  PlantDiseaseDetectionResult,
  PlantSpeciesIdentificationResult,
  UnifiedDetectionResult,
} from '../../shared/detectionTypes.ts';
import type { Past72hWeatherSoilMetrics } from '../../shared/cropThresholds.ts';
import { preprocessImageBuffer } from './imagePreprocessingService.ts';
import { validateDecodedImageBuffer } from './imageValidationService.ts';
import { identifyFlower } from './flowerIdentificationService.ts';
import { identifyPlantSpecies } from './plantSpeciesIdentificationService.ts';
import { detectPlantDisease } from './plantDiseaseDetectionService.ts';

export async function runUnifiedDetectionPipeline(params: {
  imageBuffer: Buffer;
  mimeType: string;
  mode?: DetectionMode;
  cropHint?: string | null;
  growthStageHint?: string | null;
  organHint?: string | null;
  notes?: string;
  weatherSummary?: string;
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
    return {
      mode,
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
              suspectedCondition: 'Unable to assess reliably',
              visualCondition: 'uncertain',
              severityLevel: 'none',
              affectedAreaEstimate: 'Unreadable image',
              symptomsDetected: [],
              confidence: 0,
              confidenceLabel: 'Unable to assess',
              uncertaintyNote: validation.reason || 'Image failed clarity or format validation.',
              possibleCauses: [],
              recommendedActions: [validation.retakeGuidance || 'Capture a clearer photo and retry.'],
              culturalOrganicCare: [],
              preventionSuggestions: [],
              furtherInspectionRequired: true,
              furtherInspectionReasons: [validation.reason || 'Image quality check rejected photo.'],
              undersideShotNeeded: true,
              differentialDiagnoses: [],
              boundingRegion: null,
              modelUsed: 'quality-gate-rejected',
              plantdocLeafApplied: false,
              durationMs: 0,
            }
          : null,
      healthObservations: {
        plantName: params.cropHint && params.cropHint !== 'Auto' ? params.cropHint : 'Unknown',
        plantPart: 'unknown',
        symptomsDetected: [],
        affectedAreaEstimate: 'Unable to assess',
        imageClaritySummary: validation.reason || 'Image failed quality validation.',
        environmentalNotes: params.weatherSummary ? [params.weatherSummary] : [],
      },
      recommendedActions: {
        immediateActions: [validation.retakeGuidance || 'Retake photo in bright, diffused daylight at 15–25 cm distance.'],
        culturalOrganicCare: [],
        preventionSuggestions: [],
        furtherInspectionRequired: true,
        furtherInspectionNotes: [validation.reason || 'Clear photograph required.'],
        retakeGuidance: validation.retakeGuidance || null,
      },
      processingSteps: steps,
      totalDurationMs: Date.now() - pipelineStart,
      modelsUsed: ['quality-gate-rejected'],
      warnings: validation.reason ? [validation.reason] : [],
    };
  }

  // Step 2: Preprocess image (orientation, EXIF strip, resized buffers, pixel metrics)
  const preprocessed = await preprocessImageBuffer(params.imageBuffer);
  steps.push({
    id: 'preprocess_image',
    label: 'Preprocessing image',
    status: 'completed',
    durationMs: preprocessed.durationMs,
    detail: `Normalized ${preprocessed.processedWidth}x${preprocessed.processedHeight} · EXIF stripped`,
  });

  let plantIdentification: PlantSpeciesIdentificationResult | null = null;
  let flowerIdentification: FlowerIdentificationResult | null = null;
  let diseaseAssessment: PlantDiseaseDetectionResult | null = null;

  // Step 3: Plant Species Identification (needed for identify_plant, complete_analysis, and plant-context in detect_disease)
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

  // Cross-check non-plant consistency before flower / disease stages.
  // If plant ID only ran the local pixel heuristic, still allow flower vision models to check white/pale flowers.
  const localOnlyNonPlant =
    plantIdentification?.modelUsed === 'bloomguard-botanical-gate-v2' && !plantIdentification.isPlant;
  const confirmedNonPlant = Boolean(
    plantIdentification && !plantIdentification.isPlant && !localOnlyNonPlant
  );

  // Step 4: Flower Identification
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

    // Consistency guard: if flower ID positively detects flower on a plant, synchronize plant context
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
    (plantIdentification && !plantIdentification.isPlant) &&
      (!flowerIdentification || flowerIdentification.subjectClassification === 'non_plant')
  );

  // Step 5: Disease Detection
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

  // Step 6: Prepare structured assessment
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
    warnings.push('Plant species identification was inconclusive with currently active models.');
  }
  if (flowerIdentification?.inconclusive && flowerIdentification.isFloweringSubject) {
    warnings.push('Flower variety could not be definitively confirmed without cloud floral vision.');
  }

  steps.push({
    id: 'prepare_assessment',
    label: 'Preparing assessment',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - prepStart),
  });

  return {
    mode,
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
      plantName: displayPlantName,
      plantPart: displayPlantPart,
      symptomsDetected,
      affectedAreaEstimate: diseaseAssessment?.affectedAreaEstimate || 'Not assessed',
      imageClaritySummary: `${validation.width}x${validation.height} · brightness ${validation.meanBrightness}/255 · sharpness variance ${validation.blurVariance}`,
      environmentalNotes,
    },
    recommendedActions: {
      immediateActions,
      culturalOrganicCare: diseaseAssessment?.culturalOrganicCare || [],
      preventionSuggestions: diseaseAssessment?.preventionSuggestions || [],
      furtherInspectionRequired: diseaseAssessment ? diseaseAssessment.furtherInspectionRequired : true,
      furtherInspectionNotes: furtherInspectionReasons,
      retakeGuidance: validation.retakeGuidance || null,
      chemicalControlNote:
        diseaseAssessment?.chemicalGuardrailSummary ||
        'Confirm registered active ingredient class and pre-harvest interval (PHI) with your local KVK officer before spraying.',
    },
    processingSteps: steps,
    totalDurationMs: Date.now() - pipelineStart,
    modelsUsed: Array.from(modelsUsed),
    warnings,
  };
}
