import fs from 'node:fs';
import path from 'node:path';
import type { CropProfile, SupportDimensionStatus } from '../shared/cropRegistry';

export const FLOWER_PLANT_PARTS = new Set([
  'flower_bud',
  'open_blossom',
  'flower_cluster',
  'pedicel',
]);

export interface FlowerModelHealthStatus {
  status: 'loaded' | 'model_not_loaded';
  modelVersion: string | null;
  architecture: string | null;
  supportedCrops: string[];
  manifestPath: string;
  reason: string;
}

let cachedFlowerModelStatus: FlowerModelHealthStatus | null = null;

export function getFlowerModelHealthStatus(forceRefresh = false): FlowerModelHealthStatus {
  if (cachedFlowerModelStatus && !forceRefresh) {
    return cachedFlowerModelStatus;
  }
  const manifestRel = 'models/flower/model_manifest.json';
  const manifestAbs = path.resolve(process.cwd(), manifestRel);
  if (!fs.existsSync(manifestAbs)) {
    cachedFlowerModelStatus = {
      status: 'model_not_loaded',
      modelVersion: null,
      architecture: null,
      supportedCrops: [],
      manifestPath: manifestRel,
      reason:
        'No approved trained flower-pathology checkpoint manifest found in models/flower/model_manifest.json. Run python -m training.discover_datasets, prepare_dataset, train, and evaluate before deploying.',
    };
    return cachedFlowerModelStatus;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(manifestAbs, 'utf-8'));
    const artifactRel = String(raw?.checkpointPath || '');
    const artifactAbs = artifactRel ? path.resolve(process.cwd(), artifactRel) : '';
    const hasArtifact = Boolean(artifactAbs && fs.existsSync(artifactAbs));
    if (!hasArtifact || raw?.approvedForProduction !== true) {
      cachedFlowerModelStatus = {
        status: 'model_not_loaded',
        modelVersion: raw?.modelVersion || null,
        architecture: raw?.architecture || null,
        supportedCrops: Array.isArray(raw?.supportedCrops) ? raw.supportedCrops : [],
        manifestPath: manifestRel,
        reason: !hasArtifact
          ? 'Model manifest exists but checkpoint weight file is not present on disk.'
          : 'Model checkpoint has not passed evaluation acceptance gates (approvedForProduction !== true).',
      };
      return cachedFlowerModelStatus;
    }
    cachedFlowerModelStatus = {
      status: 'loaded',
      modelVersion: String(raw.modelVersion),
      architecture: String(raw.architecture || 'unknown'),
      supportedCrops: Array.isArray(raw.supportedCrops) ? raw.supportedCrops : [],
      manifestPath: manifestRel,
      reason: 'Approved flower pathology model manifest and artifact verified.',
    };
    return cachedFlowerModelStatus;
  } catch (err) {
    cachedFlowerModelStatus = {
      status: 'model_not_loaded',
      modelVersion: null,
      architecture: null,
      supportedCrops: [],
      manifestPath: manifestRel,
      reason: `Failed to read flower model manifest: ${err instanceof Error ? err.message : 'invalid JSON'}`,
    };
    return cachedFlowerModelStatus;
  }
}

export interface FlowerPipelineStageSummary {
  qualityGate: {
    passed: boolean;
    qualityScore: number;
    issues: string[];
    retakeInstruction: string | null;
  };
  flowerPartDetection: {
    detectedPart: string;
    isFlowerTissue: boolean;
    partDetectionConfidence: number;
  };
  flowerConditionClassification: {
    conditionClass: string;
    label: string;
    validationStatus: 'experimental_unverified' | 'leaf_model_inapplicable' | 'not_run';
    calibratedConfidence: number;
  };
  lesionLocalization: {
    localized: boolean;
    boundingRegion: {
      ymin: number;
      xmin: number;
      ymax: number;
      xmax: number;
      label: string;
    } | null;
  };
  uncertaintyCalibration: {
    confidenceCapped: boolean;
    capReason: string | null;
    calibratedScorePct: number;
  };
  cropSupportValidation: {
    cropId: string;
    cropRegistered: boolean;
    leafModelApplicable: boolean;
    flowerClassificationStatus: SupportDimensionStatus;
    inapplicabilityNotice: string | null;
  };
  plainLanguageExplanation: {
    en: string;
    kn: string;
    limitationsNotice: string;
  };
}

export interface SeparatedModelSources {
  geminiAssistant: {
    used: boolean;
    model: string | null;
    role: string;
    status: 'completed' | 'unavailable';
  };
  plantdocLeafClassifier: {
    used: boolean;
    applicable: boolean;
    modelVersion: string;
    datasetScope: 'PlantDoc-Dataset (13 crop leaf classes only; 0 flower/bud classes)';
    reasonNotApplicable: string | null;
  };
  plantdocPathogenClassifier: {
    used: boolean;
    applicable: boolean;
    modelVersion: string;
    reasonNotApplicable: string | null;
  };
  flowerPipeline: {
    executed: boolean;
    validationStatus: 'experimental_unverified' | 'not_applicable_non_flower';
    stagesExecuted: number;
    limitationNote: string;
  };
  weatherEngine: {
    used: boolean;
    independentFromVisual: true;
  };
  ipmEngine: {
    used: boolean;
    prescribesDosages: false;
  };
  expertVerification: {
    status: string;
    verifiedByHuman: boolean;
  };
  plantnetBotanicalVerifier?: {
    used: boolean;
    bestMatch: string | null;
    scientificName: string | null;
    family: string | null;
    confidence: number | null;
  };
}

export function isFlowerTissuePart(plantPart?: string | null): boolean {
  const normalized = String(plantPart || '').trim().toLowerCase();
  return FLOWER_PLANT_PARTS.has(normalized) || normalized.includes('flower') || normalized.includes('blossom') || normalized.includes('bud');
}

export function isPlantDocApplicable(params: {
  cropProfile: CropProfile;
  plantPart?: string | null;
  growthStage?: string | null;
  isBlurryOrUnclear?: boolean;
}): { applicable: boolean; reason: string | null } {
  const { cropProfile, plantPart, isBlurryOrUnclear } = params;

  if (isBlurryOrUnclear) {
    return {
      applicable: false,
      reason: 'Image failed clarity/subject quality gate; PlantDoc leaf priors suppressed.',
    };
  }

  const normalizedPart = String(plantPart || '').trim().toLowerCase();
  if (normalizedPart === 'non_plant') {
    return {
      applicable: false,
      reason: 'Subject does not appear to be plant tissue.',
    };
  }

  if (isFlowerTissuePart(normalizedPart)) {
    return {
      applicable: false,
      reason: `PlantDoc is trained solely on crop leaves and cannot diagnose ${normalizedPart.replace(/_/g, ' ')} tissues.`,
    };
  }

  if (!cropProfile.plantDocLeafSupported) {
    return {
      applicable: false,
      reason: `${cropProfile.nameEn} is not included in the 13-species PlantDoc leaf dataset; leaf-classifier predictions suppressed.`,
    };
  }

  if (normalizedPart && normalizedPart !== 'leaf' && normalizedPart !== 'whole_plant') {
    return {
      applicable: false,
      reason: `PlantDoc leaf classifier only applies to leaf tissue (detected part: ${normalizedPart}).`,
    };
  }

  if (!normalizedPart && (params.growthStage === 'flowering' || params.growthStage === 'bud_initiation')) {
    return {
      applicable: false,
      reason: 'Target crop is in flowering/bud stage without confirmed leaf-only capture; PlantDoc leaf predictions held back to avoid false flower readings.',
    };
  }

  return { applicable: true, reason: null };
}

export function normalizeBoundingRegion(raw: any): {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
  label: string;
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const ymin = Number(raw.ymin);
  const xmin = Number(raw.xmin);
  const ymax = Number(raw.ymax);
  const xmax = Number(raw.xmax);
  if ([ymin, xmin, ymax, xmax].some((v) => !Number.isFinite(v))) return null;
  const clampedYmin = Math.max(0, Math.min(999, Math.round(ymin)));
  const clampedXmin = Math.max(0, Math.min(999, Math.round(xmin)));
  const clampedYmax = Math.max(clampedYmin + 1, Math.min(1000, Math.round(ymax)));
  const clampedXmax = Math.max(clampedXmin + 1, Math.min(1000, Math.round(xmax)));
  return {
    ymin: clampedYmin,
    xmin: clampedXmin,
    ymax: clampedYmax,
    xmax: clampedXmax,
    label: String(raw.label || 'Observed symptom zone').slice(0, 120),
  };
}

export function buildFlowerPipelineResult(params: {
  cropProfile: CropProfile;
  qualityOk: boolean;
  qualityScore: number;
  qualityIssues: string[];
  retakeInstruction: string | null;
  plantPart: string;
  visualCondition: string;
  detectedProblemName: string;
  rawConfidence: number;
  boundingRegion: any;
  explanationEn: string;
  explanationKn: string;
  leafApplicability: { applicable: boolean; reason: string | null };
}): FlowerPipelineStageSummary {
  const isFlower = isFlowerTissuePart(params.plantPart);
  const normalizedBox = params.qualityOk ? normalizeBoundingRegion(params.boundingRegion) : null;

  let calibrated = Math.max(0, Math.min(1, Number(params.rawConfidence || 0)));
  let confidenceCapped = false;
  let capReason: string | null = null;

  if (!params.qualityOk) {
    calibrated = 0;
    confidenceCapped = true;
    capReason = 'Confidence zeroed by image quality gate.';
  } else if (isFlower && calibrated > 0.72) {
    calibrated = 0.72;
    confidenceCapped = true;
    capReason = 'Flower-part classification is currently experimental without a locally validated curated flower pathology dataset; confidence conservatively capped at 72%.';
  }

  const limitationsNotice = isFlower
    ? 'Flower health screening uses visual LLM inspection with conservative confidence calibration. Curated flower pathology datasets are not yet validated locally, so confirm severe flower symptoms with an agronomist or KVK.'
    : params.leafApplicability.reason ||
      'PlantDoc leaf priors apply only to the 13 supported crop leaf species and should be verified visually.';

  return {
    qualityGate: {
      passed: params.qualityOk,
      qualityScore: Number(params.qualityScore || 0),
      issues: params.qualityIssues,
      retakeInstruction: params.retakeInstruction,
    },
    flowerPartDetection: {
      detectedPart: params.plantPart || 'unknown',
      isFlowerTissue: isFlower,
      partDetectionConfidence: params.qualityOk ? Number(Math.max(0.45, Math.min(0.95, calibrated || 0.6)).toFixed(2)) : 0,
    },
    flowerConditionClassification: {
      conditionClass: params.visualCondition,
      label: params.detectedProblemName,
      validationStatus: !params.qualityOk ? 'not_run' : isFlower ? 'experimental_unverified' : 'leaf_model_inapplicable',
      calibratedConfidence: Number(calibrated.toFixed(2)),
    },
    lesionLocalization: {
      localized: normalizedBox !== null,
      boundingRegion: normalizedBox,
    },
    uncertaintyCalibration: {
      confidenceCapped,
      capReason,
      calibratedScorePct: Math.round(calibrated * 100),
    },
    cropSupportValidation: {
      cropId: params.cropProfile.id,
      cropRegistered: params.cropProfile.capabilities.cropRegistered,
      leafModelApplicable: params.leafApplicability.applicable,
      flowerClassificationStatus: params.cropProfile.capabilities.flowerHealthClassification,
      inapplicabilityNotice: params.leafApplicability.reason,
    },
    plainLanguageExplanation: {
      en: params.explanationEn,
      kn: params.explanationKn,
      limitationsNotice,
    },
  };
}

export function buildSeparatedModelSources(params: {
  geminiUsed: boolean;
  geminiModel: string | null;
  plantdocLeafApplicable: boolean;
  plantdocLeafVersion: string;
  plantdocPathogenVersion: string;
  applicabilityReason: string | null;
  isFlowerCapture: boolean;
  weatherUsed: boolean;
  expertStatus: string;
  plantnetMatch?: {
    used: boolean;
    bestMatch: string | null;
    scientificName: string | null;
    family: string | null;
    confidence: number | null;
  } | null;
}): SeparatedModelSources {
  return {
    geminiAssistant: {
      used: params.geminiUsed,
      model: params.geminiUsed ? params.geminiModel : null,
      role: 'Multimodal visual symptom interpretation & bilingual farmer explanation',
      status: params.geminiUsed ? 'completed' : 'unavailable',
    },
    plantdocLeafClassifier: {
      used: params.plantdocLeafApplicable,
      applicable: params.plantdocLeafApplicable,
      modelVersion: params.plantdocLeafApplicable ? params.plantdocLeafVersion : 'suppressed_for_scope',
      datasetScope: 'PlantDoc-Dataset (13 crop leaf classes only; 0 flower/bud classes)',
      reasonNotApplicable: params.applicabilityReason,
    },
    plantdocPathogenClassifier: {
      used: params.plantdocLeafApplicable,
      applicable: params.plantdocLeafApplicable,
      modelVersion: params.plantdocLeafApplicable ? params.plantdocPathogenVersion : 'suppressed_for_scope',
      reasonNotApplicable: params.applicabilityReason,
    },
    flowerPipeline: {
      executed: params.isFlowerCapture,
      validationStatus: params.isFlowerCapture ? 'experimental_unverified' : 'not_applicable_non_flower',
      stagesExecuted: params.isFlowerCapture ? 7 : 0,
      limitationNote:
        'Experimental 7-stage flower pipeline; no locally trained flower pathology classifier dataset is bundled yet.',
    },
    weatherEngine: {
      used: params.weatherUsed,
      independentFromVisual: true,
    },
    ipmEngine: {
      used: true,
      prescribesDosages: false,
    },
    expertVerification: {
      status: params.expertStatus,
      verifiedByHuman: params.expertStatus === 'expert_reviewed' || params.expertStatus === 'lab_confirmed',
    },
    ...(params.plantnetMatch?.used
      ? {
          plantnetBotanicalVerifier: {
            used: true,
            bestMatch: params.plantnetMatch.bestMatch,
            scientificName: params.plantnetMatch.scientificName,
            family: params.plantnetMatch.family,
            confidence: params.plantnetMatch.confidence,
          },
        }
      : {}),
  };
}
