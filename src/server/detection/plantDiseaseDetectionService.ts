import { getCropProfile } from '../../shared/cropRegistry.ts';
import type {
  DiseaseAssessmentStatus,
  ImagePixelMetrics,
  ImageValidationResult,
  PlantDiseaseDetectionResult,
} from '../../shared/detectionTypes.ts';
import { isPlantDocApplicable } from '../flowerVisionService.ts';
import { analyzeFlowerWithGemma4Local, getGemma4EndpointConfig } from '../gemma4Local.ts';
import { detectPlantDiseaseWithGemini, hasGeminiApiKey } from '../gemini.ts';
import { predictPlantDocFromBuffer } from '../plantdocModel.ts';
import { classifyFungalBacterialFromBuffer } from '../plantdocPathogenService.ts';
import type { Past72hWeatherSoilMetrics } from '../../shared/cropThresholds.ts';
import { evaluatePhysiologicalFlowerDropRisk } from '../cropThresholdsService.ts';
import { analyzeTissuePathology } from '../tissueVisionAnalyzer.ts';
import {
  isHostSupportedBySscPdd,
  isSscPddConfigured,
  predictWithSscPddServer,
} from '../sscPlantsDiseaseService.ts';
import { assessLocalBotanicalPresence } from './plantSpeciesIdentificationService.ts';

function sanitizeConditionLabelWithCaution(raw: string, status: DiseaseAssessmentStatus): string {
  const clean = String(raw || '').trim();
  if (!clean) {
    if (status === 'healthy') return 'No obvious visual disease symptoms observed';
    if (status === 'unable_to_assess') return 'Unable to assess reliably';
    return 'Suspected plant stress (requires further inspection)';
  }
  if (status === 'healthy' || status === 'unable_to_assess' || status === 'not_a_plant') {
    return clean.replace(/\bconfirmed\b/gi, 'observed');
  }
  if (/^(suspected|possible|likely|potential)\b/i.test(clean)) {
    return clean.replace(/\bconfirmed\b/gi, 'suspected');
  }
  return `Suspected ${clean.replace(/\bconfirmed\b/gi, '').trim()}`;
}

function mapVisualConditionToStatus(
  visualCondition: string,
  unableToAssess: boolean
): DiseaseAssessmentStatus {
  if (unableToAssess) return 'unable_to_assess';
  const vc = String(visualCondition || '').toLowerCase();
  if (vc === 'healthy') return 'healthy';
  if (vc === 'insect_damage') return 'pest_damage';
  if (vc === 'nutrient_stress') return 'nutrient_deficiency';
  if (vc === 'abiotic_stress' || vc === 'physical_damage' || vc === 'natural_senescence') return 'abiotic_stress';
  if (vc === 'suspected_fungal' || vc === 'suspected_bacterial' || vc === 'suspected_viral') {
    return 'suspected_disease';
  }
  return 'unable_to_assess';
}

export async function detectPlantDisease(params: {
  visionBuffer: Buffer;
  visionBase64: string;
  visionMimeType: string;
  validation: ImageValidationResult;
  metrics: ImagePixelMetrics;
  plantName: string;
  plantPart: string;
  isPlant: boolean;
  plantConfirmedByVision?: boolean;
  growthStage?: string;
  notes?: string;
  weatherSummary?: string;
  past72h?: Past72hWeatherSoilMetrics | null;
  districtHint?: string | null;
  stateHint?: string | null;
  language?: string;
}): Promise<PlantDiseaseDetectionResult> {
  const startedAt = Date.now();
  const language = params.language || 'en';
  const plantPart = params.plantPart || 'leaf';
  const safePlantName =
    params.plantName && !/inconclusive|unknown/i.test(params.plantName)
      ? params.plantName
      : 'Unidentified Plant';

  // Gate 1: Reject blurry, underexposed, overexposed, or invalid frames honestly
  if (!params.validation.valid || params.metrics.blurVariance < 8 && params.metrics.edgeDensity < 0.01 && params.metrics.greenFoliagePct < 0.2) {
    return {
      status: 'unable_to_assess',
      unableToAssess: true,
      plantName: safePlantName,
      plantPart,
      healthStatusLabel: 'Unable to assess reliably',
      suspectedCondition: 'Unable to assess reliably',
      visualCondition: 'uncertain',
      severityLevel: 'none',
      affectedAreaEstimate: 'Unreadable due to image quality',
      symptomsDetected: [],
      confidence: 0,
      confidenceLabel: 'Unable to assess',
      uncertaintyNote:
        params.validation.reason ||
        'Image clarity, resolution, or lighting is insufficient to distinguish genuine plant disease symptoms safely.',
      possibleCauses: [],
      recommendedActions: [
        params.validation.retakeGuidance ||
          'Move 15–25 cm closer in bright natural daylight, tap the plant tissue to focus, and upload a sharper image.',
      ],
      culturalOrganicCare: [],
      preventionSuggestions: [
        'Inspect both upper and lower leaf surfaces physically in good daylight.',
      ],
      furtherInspectionRequired: true,
      furtherInspectionReasons: ['Blurry, dark, or low-resolution photograph prevents reliable visual inspection.'],
      undersideShotNeeded: true,
      differentialDiagnoses: [],
      boundingRegion: null,
      modelUsed: 'quality-gate-rejected',
      plantdocLeafApplied: false,
      durationMs: Date.now() - startedAt,
    };
  }

  // Gate 2: Reject non-plant images before running pathology (never override confirmed cloud/botanical vision)
  const presence = assessLocalBotanicalPresence(params.metrics);
  if (!params.isPlant || (!params.plantConfirmedByVision && !presence.isLikelyBotanical)) {
    return {
      status: 'not_a_plant',
      unableToAssess: true,
      plantName: 'No plant detected',
      plantPart: 'non_plant',
      healthStatusLabel: 'Not a plant',
      suspectedCondition: 'No plant tissue detected for disease screening',
      visualCondition: 'uncertain',
      severityLevel: 'none',
      affectedAreaEstimate: '0%',
      symptomsDetected: [],
      confidence: 0,
      confidenceLabel: 'Not applicable',
      uncertaintyNote:
        presence.reason ||
        'Disease screening did not run because no living plant leaf, stem, or flower was detected.',
      possibleCauses: [],
      recommendedActions: ['Frame a close-up of the actual plant leaf, stem, or flower and try again.'],
      culturalOrganicCare: [],
      preventionSuggestions: [],
      furtherInspectionRequired: true,
      furtherInspectionReasons: ['No plant subject detected in photograph.'],
      undersideShotNeeded: false,
      differentialDiagnoses: [],
      boundingRegion: null,
      modelUsed: 'bloomguard-botanical-gate-v2',
      plantdocLeafApplied: false,
      durationMs: Date.now() - startedAt,
    };
  }

  const cropProfile = getCropProfile(safePlantName);
  const resolvedStage = params.growthStage || (plantPart === 'open_blossom' || plantPart === 'flower_bud' ? 'flowering' : 'vegetative');
  const leafApplicability = isPlantDocApplicable({
    cropProfile,
    plantPart,
    growthStage: resolvedStage,
    isBlurryOrUnclear: false,
  });

  const isFlowerTissue = plantPart === 'open_blossom' || plantPart === 'flower_bud';
  const sscEligible =
    !isFlowerTissue && isSscPddConfigured() && isHostSupportedBySscPdd(safePlantName);
  const sscPrediction = sscEligible
    ? await predictWithSscPddServer({
        imageBuffer: params.visionBuffer,
        mimeType: params.visionMimeType,
        topk: 5,
        ttaViews: 2,
      }).catch(() => null)
    : null;
  const topSsc = sscPrediction?.used && sscPrediction.confident ? sscPrediction.topPrediction : null;
  const sscHint = topSsc
    ? `ConvNeXt-Small (117-class): ${topSsc.parsed.cautiousLabel} [raw=${topSsc.rawLabel}, score=${Math.round(topSsc.score * 100)}%, margin=${Math.round(sscPrediction!.marginTop1Top2 * 100)}%]`
    : undefined;

  // Path 1: Gemini Disease Vision
  if (hasGeminiApiKey()) {
    try {
      const gem = await detectPlantDiseaseWithGemini({
        imageBase64: params.visionBase64,
        mimeType: params.visionMimeType,
        plantNameHint: safePlantName,
        plantPartHint: plantPart,
        weatherSummary: params.weatherSummary,
        notes: params.notes,
        sscConvNextHint: sscHint,
        language,
      });
      const r = gem.result;
      const rawConf = typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : 0;
      const isUncertainLowConf =
        String(r.visualCondition || '').toLowerCase() === 'uncertain' && rawConf < 0.3;
      const unable = Boolean(r.unableToAssess) || r.status === 'unable_to_assess' || isUncertainLowConf;
      const status = (unable ? 'unable_to_assess' : r.status || mapVisualConditionToStatus(r.visualCondition, unable)) as DiseaseAssessmentStatus;
      const cappedConf = unable ? 0 : Number(Math.min(0.92, rawConf).toFixed(2));
      const cautiousCondition = unable
        ? 'Unable to assess reliably'
        : sanitizeConditionLabelWithCaution(String(r.suspectedCondition || ''), status);

      return {
        status,
        unableToAssess: unable,
        plantName: String(r.plantName || safePlantName),
        plantPart: String(r.plantPart || plantPart),
        healthStatusLabel:
          status === 'healthy'
            ? 'No obvious disease signs observed'
            : status === 'unable_to_assess'
              ? 'Unable to assess reliably'
              : status === 'mild_stress'
                ? 'Mild possible stress'
                : 'Possible disease / stress symptoms',
        suspectedCondition: cautiousCondition,
        visualCondition: String(r.visualCondition || (status === 'healthy' ? 'healthy' : 'uncertain')),
        severityLevel: (['none', 'low', 'moderate', 'critical'].includes(String(r.severityLevel || '').toLowerCase())
          ? String(r.severityLevel).toLowerCase()
          : 'moderate') as 'none' | 'low' | 'moderate' | 'critical',
        affectedAreaEstimate: String(r.affectedAreaEstimate || (status === 'healthy' ? '0%' : 'Observed locally')),
        symptomsDetected: Array.isArray(r.symptomsDetected) ? r.symptomsDetected.map(String) : [],
        confidence: cappedConf,
        confidenceLabel: unable ? 'Unable to assess' : `${Math.round(cappedConf * 100)}% (visual screening only)`,
        uncertaintyNote:
          String(r.uncertaintyNote || '').trim() ||
          'Visual photo screening alone cannot confirm a pathogen definitively; physical inspection or lab confirmation is advised.',
        possibleCauses: Array.isArray(r.possibleCauses) ? r.possibleCauses.map(String) : [],
        recommendedActions: Array.isArray(r.recommendedActions) ? r.recommendedActions.map(String) : [],
        culturalOrganicCare: Array.isArray(r.culturalOrganicCare) ? r.culturalOrganicCare.map(String) : [],
        preventionSuggestions: Array.isArray(r.preventionSuggestions) ? r.preventionSuggestions.map(String) : [],
        furtherInspectionRequired: r.furtherInspectionRequired !== false,
        furtherInspectionReasons: Array.isArray(r.furtherInspectionReasons) && r.furtherInspectionReasons.length > 0
          ? r.furtherInspectionReasons.map(String)
          : ['Confirm symptoms across multiple plants and inspect leaf undersides in person.'],
        undersideShotNeeded: Boolean(r.undersideShotNeeded),
        differentialDiagnoses: Array.isArray(r.differentialDiagnoses)
          ? r.differentialDiagnoses.slice(0, 3).map((d: any) => ({
              conditionName: sanitizeConditionLabelWithCaution(String(d.conditionName || ''), status),
              category: String(d.category || 'uncertain'),
              probabilityPct: Math.max(0, Math.min(100, Math.round(Number(d.probabilityPct || 0)))),
              distinguishingFeature: String(d.distinguishingFeature || ''),
            }))
          : [],
        boundingRegion: r.boundingRegion || null,
        modelUsed: topSsc ? `${gem.modelUsed} + ${sscPrediction!.modelName}` : gem.modelUsed,
        plantdocLeafApplied: false,
        durationMs: Date.now() - startedAt,
      };
    } catch {
      // Fall through cleanly to Gemma4 / local pathology screening
    }
  }

  // Path 2: Gemma 4 Local Vision
  if (getGemma4EndpointConfig()) {
    try {
      const gemma = await analyzeFlowerWithGemma4Local({
        imageBase64: params.visionBase64,
        mimeType: params.visionMimeType,
        crop: safePlantName,
        growthStage: resolvedStage,
        cropKnownProblems: cropProfile.commonRealWorldProblems,
        notes: params.notes,
        weatherSummary: params.weatherSummary,
        language,
      });
      const r = gemma.result;
      const unable = Boolean(r.is_blurry_or_unclear) || !r.stage1QualityOk;
      const status = mapVisualConditionToStatus(String(r.stage3VisualCondition || 'uncertain'), unable);
      const conf = unable ? 0 : Number(Math.max(0, Math.min(0.85, Number(r.calibratedConfidence || 0))).toFixed(2));
      return {
        status,
        unableToAssess: unable,
        plantName: safePlantName,
        plantPart: String(r.stage2PlantPart || plantPart),
        healthStatusLabel: status === 'healthy' ? 'No obvious disease signs observed' : unable ? 'Unable to assess reliably' : 'Possible disease / stress symptoms',
        suspectedCondition: sanitizeConditionLabelWithCaution(String(r.detectedProblemName || r.issue_name || ''), status),
        visualCondition: String(r.stage3VisualCondition || 'uncertain'),
        severityLevel: (['none', 'low', 'moderate', 'critical'].includes(String(r.severityLevel || r.severity_level || '').toLowerCase())
          ? String(r.severityLevel || r.severity_level).toLowerCase()
          : 'moderate') as any,
        affectedAreaEstimate: String(r.affected_area_estimate || r.affectedAreaEstimate || ''),
        symptomsDetected:
          Array.isArray(r.evidenceObservations) && r.evidenceObservations.length > 0
            ? r.evidenceObservations.map(String)
            : Array.isArray(r.symptomsDetected) && r.symptomsDetected.length > 0
              ? r.symptomsDetected.map(String)
              : [String(r.visual_symptoms_seen || r.visualSymptomsSeen || '')].filter(Boolean),
        confidence: conf,
        confidenceLabel: unable ? 'Unable to assess' : `${Math.round(conf * 100)}% (visual screening only)`,
        uncertaintyNote: String(r.uncertaintyReason || 'Visual analysis with Gemma 4; physical field check recommended.'),
        possibleCauses: Array.isArray(r.possibleCauses) ? r.possibleCauses.map(String) : [],
        recommendedActions: [String(r.immediate_action || r.immediateAction || '')].filter(Boolean),
        culturalOrganicCare: [String(r.organic_option || r.organicOption || '')].filter(Boolean),
        preventionSuggestions:
          Array.isArray(r.preventionSuggestions) && r.preventionSuggestions.length > 0
            ? r.preventionSuggestions.map(String)
            : ['Monitor neighboring plants and sanitize pruning tools between plants.'],
        furtherInspectionRequired: r.furtherInspectionRequired !== false,
        furtherInspectionReasons: ['Confirm symptoms visually across leaf undersides and stem bases.'],
        undersideShotNeeded: Boolean(r.underside_shot_needed),
        differentialDiagnoses: Array.isArray(r.differentialDiagnoses) ? r.differentialDiagnoses.slice(0, 3) : [],
        boundingRegion: r.boundingRegion || null,
        modelUsed: gemma.modelUsed,
        plantdocLeafApplied: false,
        durationMs: Date.now() - startedAt,
      };
    } catch {
      // Fall through cleanly to ConvNeXt / local screening
    }
  }

  // Path 2.5: SSC-STUDIO ConvNeXt-Small 117-Class Foliar Disease Classifier (when endpoint configured & foliar-eligible)
  if (sscPrediction?.used && sscPrediction.confident && topSsc) {
    const cappedConf = Number(Math.min(0.9, topSsc.score).toFixed(2));
    const status: DiseaseAssessmentStatus = topSsc.parsed.status;
    const isHealthy = status === 'healthy';
    const resolvedPlantName =
      safePlantName === 'Unidentified Plant' && topSsc.parsed.host !== 'Plant'
        ? topSsc.parsed.host
        : safePlantName;

    return {
      status,
      unableToAssess: status === 'unable_to_assess',
      plantName: resolvedPlantName,
      plantPart,
      healthStatusLabel: isHealthy
        ? 'No obvious disease signs observed'
        : 'Possible disease / stress symptoms (ConvNeXt-Small foliar screening)',
      suspectedCondition: topSsc.parsed.cautiousLabel,
      visualCondition: topSsc.parsed.visualCondition,
      severityLevel: isHealthy ? 'none' : cappedConf >= 0.72 ? 'moderate' : 'low',
      affectedAreaEstimate: isHealthy ? '0%' : 'Foliar lesion pattern detected',
      symptomsDetected: isHealthy
        ? ['Foliage appears consistent with healthy baseline across ConvNeXt-Small top-K features.']
        : [
            `ConvNeXt-Small visual foliar pattern aligned with ${topSsc.parsed.condition} (${Math.round(topSsc.score * 100)}% classifier score, entropy ${sscPrediction.entropyNormalized}).`,
          ],
      confidence: cappedConf,
      confidenceLabel: `${Math.round(cappedConf * 100)}% (ConvNeXt-Small foliar screening only)`,
      uncertaintyNote:
        'Classified by SSC-STUDIO ConvNeXt-Small (117 foliar classes). Visual screening alone cannot confirm a pathogen definitively; verify undersides and field conditions physically.',
      possibleCauses: isHealthy
        ? []
        : [
            `Visual leaf features match ${topSsc.parsed.cautiousLabel}`,
            'Physical leaf underside inspection is advised to rule out overlapping abiotic stress or early insect feeding.',
          ],
      recommendedActions: isHealthy
        ? ['Continue routine balanced watering and periodic foliar scouting.']
        : [
            'Isolate or prune heavily symptomatic leaves cleanly and inspect neighboring plants before applying treatments.',
          ],
      culturalOrganicCare: isHealthy
        ? ['Maintain airflow and avoid late-evening leaf wetting.']
        : ['Water at soil level, improve canopy airflow, and sanitize pruning shears between plants.'],
      preventionSuggestions: [
        'Inspect upper and lower leaf surfaces twice weekly during humid or wet periods.',
        'Cross-check symptoms in person or with a local KVK agronomist before chemical spraying.',
      ],
      furtherInspectionRequired: true,
      furtherInspectionReasons: [
        'ConvNeXt-Small screens single-frame leaf appearance and cannot inspect leaf undersides, stems, or root health.',
      ],
      undersideShotNeeded: !isHealthy,
      differentialDiagnoses: sscPrediction.topMatches.slice(0, 3).map((m) => ({
        conditionName: m.parsed.cautiousLabel,
        category: m.parsed.visualCondition,
        probabilityPct: Math.round(m.score * 100),
        distinguishingFeature: `117-class ConvNeXt match (${m.rawLabel})`,
      })),
      boundingRegion: null,
      modelUsed: `${sscPrediction.modelName} (${sscPrediction.endpointMode})`,
      plantdocLeafApplied: true,
      durationMs: Date.now() - startedAt,
    };
  }

  // Path 3: Conservative Local Tissue Screening (cloud & ConvNeXt vision unavailable)
  const plantdocPred = leafApplicability.applicable
    ? await predictPlantDocFromBuffer({ imageBuffer: params.visionBuffer, cropHint: cropProfile.nameEn }).catch(() => null)
    : null;
  const pathogenPred = leafApplicability.applicable
    ? await classifyFungalBacterialFromBuffer({ imageBuffer: params.visionBuffer, cropHint: cropProfile.nameEn }).catch(() => null)
    : null;

  const physiologicalRulebook = evaluatePhysiologicalFlowerDropRisk({
    cropName: cropProfile.nameEn,
    growthStage: resolvedStage,
    past72h: params.past72h || null,
    districtHint: params.districtHint || null,
    stateHint: params.stateHint || null,
  });

  const localDx = await analyzeTissuePathology({
    imageBuffer: params.visionBuffer,
    cropProfile,
    growthStage: resolvedStage,
    plantPart,
    notes: params.notes,
    weatherSummary: params.weatherSummary,
    plantdocPred,
    pathogenPred,
    leafApplicability,
    physiologicalRulebook,
  });

  const status = mapVisualConditionToStatus(localDx.visualCondition, false);
  const cautiousLabel = sanitizeConditionLabelWithCaution(localDx.detectedProblemName, status);
  const cappedConfidence = Number(Math.min(0.68, localDx.calibratedConfidence).toFixed(2));

  return {
    status,
    unableToAssess: false,
    plantName: safePlantName,
    plantPart,
    healthStatusLabel:
      status === 'healthy'
        ? 'No obvious disease signs in local color/texture screen'
        : 'Possible stress / lesion pattern (local visual screen)',
    suspectedCondition: cautiousLabel,
    visualCondition: localDx.visualCondition,
    severityLevel: localDx.severityLevel,
    affectedAreaEstimate: localDx.affectedAreaEstimate,
    symptomsDetected: localDx.evidenceObservations,
    confidence: cappedConfidence,
    confidenceLabel: `${Math.round(cappedConfidence * 100)}% (local tissue screen — unconfirmed)`,
    uncertaintyNote:
      'Assessed via local color, lesion-texture, and symptom screening while cloud pathology vision is unavailable. Cannot definitively diagnose pathogens from pixel screening alone.',
    possibleCauses:
      status === 'healthy'
        ? []
        : [
            `Pattern matches ${cautiousLabel}`,
            'Overlapping abiotic stress, moisture imbalance, or early pest damage cannot be excluded locally.',
          ],
    recommendedActions: [localDx.immediateAction].filter(Boolean),
    culturalOrganicCare: localDx.culturalOrganicActions.slice(0, 3),
    preventionSuggestions: [
      'Avoid overhead wetting in late afternoon and improve airflow between plants.',
      'Re-photograph the underside of affected leaves in bright daylight if symptoms spread.',
    ],
    furtherInspectionRequired: true,
    furtherInspectionReasons: [
      status === 'healthy'
        ? 'Local screening cannot detect microscopic early infections; inspect leaf undersides routinely.'
        : 'Local tissue screening requires visual confirmation with an agronomist or cloud pathology vision.',
    ],
    undersideShotNeeded: localDx.undersideShotNeeded,
    differentialDiagnoses: localDx.differentialDiagnoses.map((d) => ({
      ...d,
      conditionName: sanitizeConditionLabelWithCaution(d.conditionName, status),
    })),
    boundingRegion: localDx.boundingRegion,
    modelUsed: leafApplicability.applicable ? 'bloomguard-tissue-pathology-v2' : 'bloomguard-tissue-screening-conservative-v2',
    plantdocLeafApplied: Boolean(leafApplicability.applicable && plantdocPred),
    durationMs: Date.now() - startedAt,
  };
}
