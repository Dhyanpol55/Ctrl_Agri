import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Bug,
  CalendarCheck,
  Camera,
  CheckCircle2,
  Clock,
  Droplets,
  ExternalLink,
  FlaskConical,
  Flower2,
  GitCompare,
  Leaf,
  Loader2,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sprout,
  ThermometerSun,
  Volume2,
} from 'lucide-react';
import { CROP_REGISTRY } from '../shared/cropRegistry.ts';
import {
  formatDisplayNameWithBotanical,
  isInvalidPlantScan,
  isInvalidPlantSubjectType,
  type InputGateSummary,
  type NutrientFertilizerGuidance,
  type PesticideLink,
  type ScanFocusMode,
  type StructuredScanDiagnosis,
  type StructuredStatusCategory,
} from '../shared/detectionTypes.ts';
import { type Language, t } from '../shared/translations.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';
import healthyBlossomAssetUrl from '../assets/images/flower_healthy_blossom_1795686637011.jpg';

const QUICK_CROP_OPTIONS = [
  'Tomato',
  'Chilli',
  'Cotton',
  'Mango',
  'Pomegranate',
  'Marigold',
  'Rose',
  'Hibiscus',
  'Jasmine',
];

export interface ScanResultCardProps {
  lang: Language;
  observation: any;
  structuredScan?: StructuredScanDiagnosis | null;
  pesticideLinks?: PesticideLink[];
  scanMode?: ScanFocusMode;
  inputGate?: InputGateSummary | null;
  nutrientGuidance?: NutrientFertilizerGuidance | null;
  detectedProblemName: string;
  phenologyLabel?: string;
  flowerDropRiskLevel?: 'none' | 'low' | 'moderate' | 'high';
  diagnosisCategory?: string;
  visualObservations: string[];
  confidencePct: number;
  isBlurry: boolean;
  isHealthy: boolean;
  ambientTempC?: number | null;
  ambientHumidityPct?: number | null;
  soilMoisturePct?: number | null;
  plots: any[];
  submittingOverride?: boolean;
  ttsLoading?: boolean;
  ttsState?: 'idle' | 'playing' | 'paused';
  onSpeakGuidance?: () => void;
  onRetakePhoto: () => void;
  onSwitchToFoliarScan?: () => void;
  onSwitchScanMode?: () => void;
  onChangeCrop: (newCrop: string, newStage?: string) => void;
  onSaveToPlot: (plotId: number) => Promise<void> | void;
  onSetFollowUp: () => Promise<void> | void;
  onOpenWeatherTab?: () => void;
}

type InputGateBadgeKind = 'flower' | 'leaf_bud_fruit' | 'unclear';
type RiskBadgeKind =
  | 'retake'
  | 'healthy'
  | 'high_flower_drop'
  | 'moderate_flower_drop'
  | 'nutrient_stress'
  | 'pest_disease';

export const ScanResultCard: React.FC<ScanResultCardProps> = ({
  lang,
  observation,
  structuredScan,
  pesticideLinks,
  scanMode = 'auto',
  inputGate,
  nutrientGuidance,
  detectedProblemName,
  phenologyLabel,
  flowerDropRiskLevel = 'none',
  diagnosisCategory,
  visualObservations,
  confidencePct,
  isBlurry,
  isHealthy,
  ambientTempC,
  ambientHumidityPct,
  soilMoisturePct,
  plots,
  submittingOverride = false,
  ttsLoading = false,
  ttsState = 'idle',
  onSpeakGuidance,
  onRetakePhoto,
  onSwitchToFoliarScan,
  onSwitchScanMode,
  onChangeCrop,
  onSaveToPlot,
  onSetFollowUp,
  onOpenWeatherTab,
}) => {
  const [cropPickerOpen, setCropPickerOpen] = useState(false);
  const [plotPickerOpen, setPlotPickerOpen] = useState(false);
  const [savingPlot, setSavingPlot] = useState(false);
  const [savedPlotFeedback, setSavedPlotFeedback] = useState<string>('');
  const [savingFollowUp, setSavingFollowUp] = useState(false);
  const [followUpSaved, setFollowUpSaved] = useState(false);

  const rawPart = String(
    structuredScan?.subjectType || inputGate?.subjectType || observation?.plantPart || ''
  ).toLowerCase();

  const isNonPlant = Boolean(
    structuredScan?.isValidPlant === false ||
      isInvalidPlantSubjectType(structuredScan?.subjectType) ||
      isInvalidPlantSubjectType(inputGate?.subjectType) ||
      rawPart === 'non_plant' ||
      rawPart === 'unreadable' ||
      observation?.isValidPlant === false ||
      observation?.isEphemeralInvalid === true ||
      isInvalidPlantScan(observation) ||
      String(observation?.crop || '').toLowerCase() === 'unknown'
  );

  const isInvalidPlant = Boolean(
    isNonPlant ||
      isBlurry ||
      structuredScan?.statusCategory === 'Unclear / Retake' ||
      inputGate?.qualityPassed === false
  );

  const isUnclear = isInvalidPlant;

  const gateKind: InputGateBadgeKind = useMemo(() => {
    if (isUnclear) return 'unclear';
    if (
      structuredScan
        ? structuredScan.isFlower || structuredScan.subjectType === 'flower' || structuredScan.subjectType === 'bud'
        : inputGate?.isFlowerTarget ||
          rawPart === 'flower' ||
          rawPart === 'open_blossom' ||
          rawPart === 'flowering_plant' ||
          rawPart === 'individual_flower' ||
          rawPart === 'multiple_flowers'
    ) {
      return 'flower';
    }
    if (
      rawPart === 'leaf' ||
      rawPart === 'bud' ||
      rawPart === 'fruit' ||
      rawPart === 'fruit_pod' ||
      rawPart === 'leaves_and_stems' ||
      rawPart === 'flower_bud' ||
      rawPart === 'non_flowering_plant'
    ) {
      return 'leaf_bud_fruit';
    }
    if (String(observation?.growthStage || '').toLowerCase() === 'flowering') {
      return 'flower';
    }
    return 'leaf_bud_fruit';
  }, [isUnclear, structuredScan, inputGate?.isFlowerTarget, rawPart, observation?.growthStage]);

  const isNonFlowerDuringFlowerMode = Boolean(
    !isUnclear &&
      scanMode === 'flower' &&
      (structuredScan ? !structuredScan.isFlower : gateKind === 'leaf_bud_fruit' && inputGate && !inputGate.isFlowerTarget)
  );
  const isNonFlowerRoute =
    isNonFlowerDuringFlowerMode ||
    (gateKind === 'leaf_bud_fruit' && Boolean(inputGate && !inputGate.isFlowerTarget));

  const effectiveRiskScore: number | null =
    isUnclear || isNonFlowerDuringFlowerMode
      ? null
      : typeof structuredScan?.riskScore === 'number'
        ? structuredScan.riskScore
        : null;

  const withholdRiskAndFlowerDrop = isUnclear || (isNonFlowerDuringFlowerMode && effectiveRiskScore === null);

  const effectiveConfidencePct =
    isUnclear
      ? 0
      : typeof structuredScan?.confidencePercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(structuredScan.confidencePercent)))
        : confidencePct;

  const riskKind: RiskBadgeKind = useMemo(() => {
    if (gateKind === 'unclear') return 'retake';
    const scStatus: StructuredStatusCategory | undefined = structuredScan?.statusCategory;
    if (scStatus === 'Unclear / Retake') return 'retake';
    if (scStatus === 'Healthy') return 'healthy';
    if (scStatus === 'Flower Drop Risk') {
      return (effectiveRiskScore !== null && effectiveRiskScore >= 65) || flowerDropRiskLevel === 'high'
        ? 'high_flower_drop'
        : 'moderate_flower_drop';
    }
    if (scStatus === 'Nutrient Stress') return 'nutrient_stress';
    if (scStatus === 'Pest / Disease Watch') return 'pest_disease';

    const cond = String(observation?.visualCondition || '').toLowerCase();
    const cat = String(diagnosisCategory || '').toLowerCase();
    const problemLower = String(detectedProblemName || '').toLowerCase();

    if (
      flowerDropRiskLevel === 'high' ||
      (!withholdRiskAndFlowerDrop &&
        (cond.includes('drop') || cond.includes('abscission') || cond.includes('frost')) &&
        flowerDropRiskLevel !== 'moderate')
    ) {
      if (flowerDropRiskLevel === 'high' || cond.includes('severe') || cond.includes('frost')) {
        return 'high_flower_drop';
      }
    }
    if (flowerDropRiskLevel === 'moderate') {
      return 'moderate_flower_drop';
    }
    if (
      cat.includes('nutrient') ||
      cond.includes('nutrient') ||
      cond.includes('chlorosis') ||
      cond.includes('deficiency') ||
      problemLower.includes('deficiency') ||
      problemLower.includes('boron') ||
      problemLower.includes('calcium') ||
      problemLower.includes('nitrogen')
    ) {
      return 'nutrient_stress';
    }
    if (isHealthy && flowerDropRiskLevel === 'none') {
      return 'healthy';
    }
    if (flowerDropRiskLevel === 'low' && (cond.includes('drop') || problemLower.includes('flower drop'))) {
      return 'moderate_flower_drop';
    }
    return 'pest_disease';
  }, [
    gateKind,
    structuredScan?.statusCategory,
    effectiveRiskScore,
    flowerDropRiskLevel,
    observation?.visualCondition,
    diagnosisCategory,
    detectedProblemName,
    withholdRiskAndFlowerDrop,
    isHealthy,
  ]);

  const gateMeta = useMemo(() => {
    if (gateKind === 'flower') {
      return {
        label: t(lang, 'verifiedFlowerBadge'),
        cls: 'bg-[#EBF2E8] border-[#CDE0C8] text-[#143626]',
        Icon: Flower2,
      };
    }
    if (gateKind === 'leaf_bud_fruit') {
      return {
        label: t(lang, 'leafBudFruitBadge'),
        cls: 'bg-[#FDF4E2] border-[#EBD6AE] text-[#9A5B13]',
        Icon: Leaf,
      };
    }
    return {
      label: t(lang, 'invalidPlantTitle'),
      cls: 'bg-[#F9ECE7] border-[#ECCBC0] text-[#933A23]',
      Icon: AlertTriangle,
    };
  }, [gateKind, lang]);

  const riskMeta = useMemo(() => {
    switch (riskKind) {
      case 'healthy':
        return {
          label: t(lang, 'statusHealthyShort'),
          cls: 'bg-[#EBF2E8] border-[#CDE0C8] text-[#143626]',
          Icon: CheckCircle2,
        };
      case 'high_flower_drop':
        return {
          label: t(lang, 'highFlowerDropRisk'),
          cls: 'bg-[#F9ECE7] border-[#ECCBC0] text-[#933A23]',
          Icon: AlertTriangle,
        };
      case 'moderate_flower_drop':
        return {
          label: t(lang, 'modFlowerDropRisk'),
          cls: 'bg-[#FDF4E2] border-[#EBD6AE] text-[#9A5B13]',
          Icon: AlertTriangle,
        };
      case 'nutrient_stress':
        return {
          label: t(lang, 'nutrientStressBadge'),
          cls: 'bg-[#FDF4E2] border-[#EBD6AE] text-[#9A5B13]',
          Icon: Sprout,
        };
      case 'retake':
        return {
          label: t(lang, 'retakePhotoShortBtn'),
          cls: 'bg-[#F9ECE7] border-[#ECCBC0] text-[#933A23]',
          Icon: Camera,
        };
      case 'pest_disease':
      default:
        return {
          label: t(lang, 'pestDiseaseWatchBadge'),
          cls: 'bg-[#F9ECE7] border-[#ECCBC0] text-[#933A23]',
          Icon: Bug,
        };
    }
  }, [riskKind, lang]);

  // Practical stress-aware fertilizer guidance from structuredScan or fallback
  const resolvedFertilizer = useMemo(() => {
    if (structuredScan?.fertilizerAdvice) {
      return {
        title: t(lang, 'fertilizerCareTitle'),
        summary: structuredScan.fertilizerAdvice.summary,
        nutrientsToFavor: structuredScan.fertilizerAdvice.nutrientsToFavor || [],
        avoidOrCaution: structuredScan.fertilizerAdvice.avoidOrCaution || [],
        timingAndKvkNote: structuredScan.fertilizerAdvice.timingAndKvkNote,
      };
    }
    if (nutrientGuidance) {
      return {
        title: nutrientGuidance.title || t(lang, 'fertilizerCareTitle'),
        summary: nutrientGuidance.recommendationEn,
        nutrientsToFavor: nutrientGuidance.primaryNutrients || [],
        avoidOrCaution: nutrientGuidance.avoidExcessNote ? [nutrientGuidance.avoidExcessNote] : [],
        timingAndKvkNote: nutrientGuidance.applicationTimingEn || t(lang, 'soilTestKvkVerifyNote'),
      };
    }
    if (gateKind === 'unclear') {
      return {
        title: t(lang, 'fertilizerCareTitle'),
        summary:
          'Capture a sharp, well-lit close-up of the flower, bud, or leaf first so nutrient and spray steps match the real issue.',
        nutrientsToFavor: ['Hold spray / fertilizer until verified'],
        avoidOrCaution: ['Do not apply foliar sprays or fertilizers based on an unclear photo.'],
        timingAndKvkNote: 'Best inspected and sprayed in cool morning light (6:30–9:30 AM).',
      };
    }
    if (riskKind === 'high_flower_drop' || riskKind === 'moderate_flower_drop') {
      return {
        title: 'Blossom Retention & Micronutrient Support',
        summary:
          'Support pollination and pedicel strength with a light Boron + Calcium foliar check if soil moisture is even.',
        nutrientsToFavor: ['Boron (B)', 'Calcium (Ca)', 'Potassium (K)'],
        avoidOrCaution: [
          'Avoid excess Nitrogen (urea) during active flowering or drop—it drives soft shoots over blossom retention.',
        ],
        timingAndKvkNote: 'Apply early morning or late evening outside peak midday heat (>32°C).',
      };
    }
    if (riskKind === 'nutrient_stress') {
      return {
        title: 'Targeted Micronutrient Correction',
        summary:
          'Correct suspected deficiency gradually with balanced micronutrients and consistent root-zone moisture.',
        nutrientsToFavor: ['Chelated Micronutrients (Zn / Fe / Mg)', 'Potassium (K)'],
        avoidOrCaution: ['Avoid blanket high-Nitrogen top-dressing until leaf/bud symptoms stabilize.'],
        timingAndKvkNote: 'Apply outside peak afternoon heat and never on wilted plants.',
      };
    }
    if (riskKind === 'pest_disease') {
      return {
        title: 'Stress-Safe Nutrition During Recovery',
        summary:
          'Prioritize sanitation and targeted crop protection first, paired with steady potassium/calcium cell-wall support.',
        nutrientsToFavor: ['Potassium (K)', 'Calcium (Ca)'],
        avoidOrCaution: [
          'Hold back extra Nitrogen during active pest/fungal watch; lush growth attracts sap-feeders and blights.',
        ],
        timingAndKvkNote: 'Keep foliage dry overnight; apply care early morning with calm wind.',
      };
    }
    return {
      title: 'Flowering Stage Maintenance',
      summary:
        'Continue steady drip scheduling and balanced reproductive nutrition to protect upcoming fruit/pod set.',
      nutrientsToFavor: ['Balanced NPK', 'Boron (B) trace'],
      avoidOrCaution: ['Avoid over-applying Nitrogen once flower buds begin opening.'],
      timingAndKvkNote: 'Irrigate and feed during cool morning hours.',
    };
  }, [structuredScan?.fertilizerAdvice, nutrientGuidance, gateKind, riskKind, lang]);

  const resolvedPestGuidance = useMemo(() => {
    if (structuredScan?.pestAndDiseaseGuidance) {
      return structuredScan.pestAndDiseaseGuidance;
    }
    const immediate: string[] = [];
    const immediateAct = observation?.fusionBreakdown?.stage3VisualAssessment?.immediateAction;
    const organicAct = observation?.fusionBreakdown?.stage3VisualAssessment?.organicOption;
    if (immediateAct) immediate.push(String(immediateAct));
    const controlOpts: string[] = [];
    if (organicAct) controlOpts.push(String(organicAct));
    return {
      identifiedIssues:
        isUnclear || riskKind === 'healthy'
          ? []
          : [detectedProblemName].filter((s) => s && !/healthy/i.test(s)),
      immediateSteps: immediate,
      controlOptions: controlOpts,
      safetyNote:
        observation?.safeNextSteps?.safetyDisclaimerEn ||
        'Confirm registered active ingredients and pre-harvest intervals (PHI) with your local KVK officer before spraying.',
    };
  }, [structuredScan?.pestAndDiseaseGuidance, observation, isUnclear, riskKind, detectedProblemName]);

  const rawObsList =
    structuredScan?.observations && structuredScan.observations.length > 0
      ? structuredScan.observations
      : visualObservations;

  const qualityNoteRaw = structuredScan?.retakeGuidance || structuredScan?.qualityNote || inputGate?.retakePrompt || '';

  const resolvedDoctorExplanation = useMemo(() => {
    if (isInvalidPlant) return null;
    const expl = structuredScan?.plantDoctorExplanation;
    if (expl && (expl.visibleSymptoms || expl.rootCausePlain)) {
      return expl;
    }
    const sym = rawObsList[0] || '';
    const cause = observation?.fusionBreakdown?.plainExplanationEn || '';
    if (!sym && !cause) return null;
    return {
      visibleSymptoms: sym,
      rootCausePlain: cause,
    };
  }, [isInvalidPlant, structuredScan?.plantDoctorExplanation, rawObsList, observation?.fusionBreakdown?.plainExplanationEn]);

  const resolvedDifferentials = useMemo(() => {
    if (isInvalidPlant || riskKind === 'healthy') return [];
    const list =
      (structuredScan?.differentialDiagnoses && structuredScan.differentialDiagnoses.length > 0
        ? structuredScan.differentialDiagnoses
        : observation?.fusionBreakdown?.stage3VisualAssessment?.differentialDiagnoses) || [];
    return Array.isArray(list) ? list.filter((d: any) => d?.conditionName).slice(0, 2) : [];
  }, [
    isInvalidPlant,
    riskKind,
    structuredScan?.differentialDiagnoses,
    observation?.fusionBreakdown?.stage3VisualAssessment?.differentialDiagnoses,
  ]);

  const resolvedTreatmentPlan = useMemo(() => {
    if (isInvalidPlant) return null;
    if (structuredScan?.treatmentPlan) {
      return structuredScan.treatmentPlan;
    }
    if (
      resolvedPestGuidance.immediateSteps.length === 0 &&
      resolvedPestGuidance.controlOptions.length === 0
    ) {
      return null;
    }
    return {
      immediateActions: resolvedPestGuidance.immediateSteps,
      organicRemedies: resolvedPestGuidance.controlOptions,
      targetedChemicalInputs: [],
      careAdjustments: {
        watering: '',
        sunlight: '',
        soilAndNutrition: resolvedFertilizer.summary || '',
        flowerDropPrevention: '',
      },
    };
  }, [isInvalidPlant, structuredScan?.treatmentPlan, resolvedPestGuidance, resolvedFertilizer.summary]);

  const resolvedRecoveryTimeline = useMemo(() => {
    if (isInvalidPlant) return null;
    return structuredScan?.recoveryTimeline || null;
  }, [isInvalidPlant, structuredScan?.recoveryTimeline]);

  const [
    trProblem,
    trPhenology,
    trQualityNote,
    trFertTitle,
    trFertSummary,
    trFertAvoid0,
    trFertTiming,
    trObs0,
    trObs1,
    trObs2,
    trObs3,
    trIssue0,
    trStep0,
    trStep1,
    trCtrl0,
    trPestSafety,
    trVisibleSym,
    trRootCause,
    trOrganic0,
    trOrganic1,
    trChem0,
    trWaterCare,
    trSunCare,
    trSoilCare,
    trDropCare,
    trImpSigns,
    trRecDays,
    trBeforeAfter,
    trKvkAdvice,
  ] = useTranslatedTexts(
    [
      detectedProblemName,
      phenologyLabel,
      qualityNoteRaw || undefined,
      resolvedFertilizer.title,
      resolvedFertilizer.summary,
      resolvedFertilizer.avoidOrCaution[0],
      resolvedFertilizer.timingAndKvkNote,
      rawObsList[0],
      rawObsList[1],
      rawObsList[2],
      rawObsList[3],
      resolvedPestGuidance.identifiedIssues[0],
      (resolvedTreatmentPlan?.immediateActions || resolvedPestGuidance.immediateSteps)[0],
      (resolvedTreatmentPlan?.immediateActions || resolvedPestGuidance.immediateSteps)[1],
      resolvedPestGuidance.controlOptions[0],
      resolvedPestGuidance.safetyNote,
      resolvedDoctorExplanation?.visibleSymptoms,
      resolvedDoctorExplanation?.rootCausePlain,
      resolvedTreatmentPlan?.organicRemedies?.[0],
      resolvedTreatmentPlan?.organicRemedies?.[1],
      resolvedTreatmentPlan?.targetedChemicalInputs?.[0],
      resolvedTreatmentPlan?.careAdjustments?.watering,
      resolvedTreatmentPlan?.careAdjustments?.sunlight,
      resolvedTreatmentPlan?.careAdjustments?.soilAndNutrition,
      resolvedTreatmentPlan?.careAdjustments?.flowerDropPrevention,
      resolvedRecoveryTimeline?.improvementSigns,
      resolvedRecoveryTimeline?.expectedRecoveryDays,
      resolvedRecoveryTimeline?.beforeAfterScanGuidance,
      resolvedRecoveryTimeline?.kvkAdviceNote,
    ],
    lang
  );

  const translatedObs = [
    trObs0 || rawObsList[0],
    trObs1 || rawObsList[1],
    trObs2 || rawObsList[2],
    trObs3 || rawObsList[3],
  ]
    .filter((line): line is string => Boolean(line && line.trim()))
    .slice(0, 4);

  const cropName =
    String(structuredScan?.speciesCommon || observation?.crop || '').trim() || 'Field Crop';
  const botanicalName =
    structuredScan?.speciesScientific ||
    observation?.fusionBreakdown?.detectedCropDetails?.botanicalName ||
    observation?.fusionBreakdown?.detectionReport?.plantIdentification?.scientificName ||
    '';
  const rawDisplayWithBotanical =
    structuredScan?.displayNameWithBotanical ||
    observation?.fusionBreakdown?.detectedCropDetails?.displayNameWithBotanical ||
    observation?.fusionBreakdown?.detectionReport?.displayNameWithBotanical ||
    '';
  const displaySpeciesTitle = isInvalidPlant
    ? ''
    : rawDisplayWithBotanical || formatDisplayNameWithBotanical(cropName, botanicalName);

  const resolvedPesticideLinks: PesticideLink[] = useMemo(() => {
    if (isInvalidPlant || riskKind === 'healthy') return [];
    const candidates =
      (pesticideLinks && pesticideLinks.length > 0 ? pesticideLinks : null) ||
      structuredScan?.pesticideLinks ||
      observation?.fusionBreakdown?.structuredScan?.pesticideLinks ||
      observation?.fusionBreakdown?.stage3VisualAssessment?.pesticideLinks ||
      observation?.fusionBreakdown?.detectionReport?.pesticideLinks ||
      [];
    const out: PesticideLink[] = [];
    const seen = new Set<string>();
    for (const item of candidates) {
      const url = typeof item?.url === 'string' ? item.url.trim() : '';
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      out.push({
        title: String(item?.title || 'Crop Protection Guide').trim(),
        forIssue: String(item?.forIssue || detectedProblemName || '').trim(),
        url,
      });
      if (out.length >= 4) break;
    }
    return out;
  }, [isUnclear, riskKind, pesticideLinks, structuredScan?.pesticideLinks, observation, detectedProblemName]);

  const formatCleanUrlDisplay = (rawUrl: string): string => {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.replace(/^www\./, '');
      if (/(google|vertexaisearch|gemini|gstatic)/i.test(host)) {
        return t(lang, 'openProductGuideBtn');
      }
      const pathPart = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.slice(0, 32) : '';
      return `${host}${pathPart}${parsed.pathname.length > 32 ? '…' : ''}`;
    } catch {
      return t(lang, 'openProductGuideBtn');
    }
  };

  const linkedPlot = useMemo(
    () => plots.find((p) => String(p.id) === String(observation?.plotId || '')) || null,
    [plots, observation?.plotId]
  );

  const bbox = observation?.boundingRegion;

  const ambientReading = useMemo(() => {
    if (typeof ambientTempC === 'number' && typeof ambientHumidityPct === 'number') {
      return `${Math.round(ambientTempC)}°C · ${Math.round(ambientHumidityPct)}%`;
    }
    if (typeof ambientTempC === 'number') return `${Math.round(ambientTempC)}°C`;
    if (typeof ambientHumidityPct === 'number') return `${Math.round(ambientHumidityPct)}% RH`;
    return '—';
  }, [ambientTempC, ambientHumidityPct]);

  const soilReading = useMemo(() => {
    if (typeof soilMoisturePct === 'number') {
      return `${Math.round(soilMoisturePct)}%`;
    }
    return '—';
  }, [soilMoisturePct]);

  const confidenceReading = isUnclear || effectiveConfidencePct <= 0 ? '—' : `${effectiveConfidencePct}%`;

  const handleSaveToPlotClick = async () => {
    if (savingPlot) return;
    if (plots.length === 1 && !linkedPlot) {
      setSavingPlot(true);
      try {
        await onSaveToPlot(Number(plots[0].id));
        setSavedPlotFeedback(plots[0].name || 'Plot');
      } finally {
        setSavingPlot(false);
      }
      return;
    }
    setPlotPickerOpen((prev) => !prev);
  };

  const handlePickPlot = async (plot: any) => {
    setSavingPlot(true);
    try {
      await onSaveToPlot(Number(plot.id));
      setSavedPlotFeedback(plot.name || 'Plot');
      setPlotPickerOpen(false);
    } finally {
      setSavingPlot(false);
    }
  };

  const handleFollowUpClick = async () => {
    if (savingFollowUp) return;
    setSavingFollowUp(true);
    try {
      await onSetFollowUp();
      setFollowUpSaved(true);
    } finally {
      setSavingFollowUp(false);
    }
  };

  const handleModeSwitchClick = () => {
    if (onSwitchScanMode) {
      onSwitchScanMode();
    } else if (onSwitchToFoliarScan) {
      onSwitchToFoliarScan();
    }
  };

  const GateIcon = gateMeta.Icon;
  const RiskIcon = riskMeta.Icon;
  const displayPlotName = savedPlotFeedback || linkedPlot?.name || '';
  const hasPestContent = Boolean(
    resolvedPestGuidance.identifiedIssues.length > 0 ||
      resolvedPestGuidance.immediateSteps.length > 0 ||
      resolvedPestGuidance.controlOptions.length > 0
  );

  return (
    <article
      aria-label={t(lang, 'scanDiagnosisTitle')}
      className="w-full max-w-full rounded-3xl bg-[#FFFDF9] border border-[#E4DFD3] shadow-[0_1px_2px_rgba(20,54,38,0.04),0_8px_24px_-12px_rgba(20,54,38,0.1)] overflow-hidden flex flex-col"
    >
      {/* 1. Photo Frame + Input Gate Badge */}
      <div className="relative w-full h-48 bg-[#1B2B22] overflow-hidden">
        <img
          src={observation?.imageDataUrl || healthyBlossomAssetUrl}
          alt={isInvalidPlant ? t(lang, 'invalidPlantTitle') : `${cropName} scan`}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        {!isInvalidPlant && bbox && observation?.imageDataUrl && (
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <rect
              x={bbox.xmin}
              y={bbox.ymin}
              width={Math.max(18, bbox.xmax - bbox.xmin)}
              height={Math.max(18, bbox.ymax - bbox.ymin)}
              fill="none"
              stroke="#F59E0B"
              strokeWidth="7"
              strokeDasharray="18 10"
              rx="14"
            />
          </svg>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#101C15]/85 via-[#101C15]/35 to-transparent" />

        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <span
            role="status"
            className={`bloom-badge-pulse ${
              gateKind === 'flower'
                ? 'bloom-badge-pulse-healthy'
                : gateKind === 'leaf_bud_fruit'
                  ? 'bloom-badge-pulse-warning'
                  : 'bloom-badge-pulse-danger'
            } inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 shadow-xs ${gateMeta.cls}`}
          >
            <GateIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{gateMeta.label}</span>
          </span>

          {!isInvalidPlant && displayPlotName && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF9]/92 border border-[#E4DFD3] text-[11px] font-semibold text-[#17271E] max-w-[140px] truncate">
              <MapPin className="w-3 h-3 text-[#2E5A44] shrink-0" />
              <span className="truncate">{displayPlotName}</span>
            </span>
          )}
        </div>

        {!isInvalidPlant && (
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium text-[#F4F1EA] truncate">
              {trPhenology || phenologyLabel || ''}
            </span>
            {onSpeakGuidance && (
              <button
                type="button"
                disabled={ttsLoading}
                aria-pressed={ttsState === 'playing'}
                onClick={onSpeakGuidance}
                className="btn-secondary whitespace-nowrap shrink-0"
              >
                {ttsLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#143626] shrink-0" />
                ) : ttsState === 'playing' ? (
                  <Pause className="w-3.5 h-3.5 text-[#143626] shrink-0" />
                ) : ttsState === 'paused' ? (
                  <Play className="w-3.5 h-3.5 text-[#9A5B13] shrink-0" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#143626] shrink-0" />
                )}
                <span>
                  {ttsLoading
                    ? t(lang, 'loadingBtn')
                    : ttsState === 'playing'
                      ? t(lang, 'pauseBtn')
                      : ttsState === 'paused'
                        ? t(lang, 'resumeBtn')
                        : t(lang, 'listenBtn')}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Card Body */}
      {isInvalidPlant ? (
        <div className="p-4">
          <div
            role="alert"
            className="rounded-2xl bg-[#F9ECE7] border border-[#ECCBC0] p-4 space-y-3 text-[#6B2614]"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#933A23] shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1.5">
                <h3 className="font-display text-base font-bold text-[#6B2614] leading-snug">
                  {t(lang, 'invalidPlantTitle')}
                </h3>
                <p className="text-xs leading-relaxed text-[#7A301D] break-words">
                  {t(lang, 'invalidPlantMessage')}
                </p>
                {(trQualityNote || qualityNoteRaw) &&
                  (trQualityNote || qualityNoteRaw) !== t(lang, 'invalidPlantMessage') && (
                    <p className="text-xs leading-relaxed text-[#6B2614]/90 break-words">
                      {trQualityNote || qualityNoteRaw}
                    </p>
                  )}
                <p className="text-[11px] font-medium text-[#933A23] break-words">
                  {t(lang, 'invalidPlantNotCountedNote')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRetakePhoto}
              className="btn-primary w-full whitespace-nowrap"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'retakePhotoShortBtn')}</span>
            </button>
          </div>
        </div>
      ) : (
      <div className="p-4 space-y-4">
        {/* Input Gate Switch Scan Mode Banner (when valid leaf/fruit shown in flower mode) */}
        {isNonFlowerRoute && (
          <div className="rounded-2xl bg-[#FDF4E2] border border-[#EBD6AE] p-3.5 space-y-2.5 text-xs text-[#6B420F]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#9A5B13] shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <p className="font-bold text-[13px] text-[#563309] leading-snug">
                  {t(lang, 'notFlowerRouteTitle')}
                </p>
                <p className="leading-relaxed text-[#6B420F] break-words">
                  {trQualityNote || qualityNoteRaw || t(lang, 'notFlowerRouteDesc')}
                </p>
                {withholdRiskAndFlowerDrop && (
                  <p className="text-[11px] font-medium text-[#8B5716]">
                    {t(lang, 'withheldScoreNote')}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onRetakePhoto}
                className="btn-primary whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span>{t(lang, 'retakePhotoShortBtn')}</span>
              </button>
              {(onSwitchScanMode || onSwitchToFoliarScan) && (
                <button
                  type="button"
                  onClick={handleModeSwitchClick}
                  className="btn-secondary whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>{t(lang, 'switchLeafDiseaseBtn')}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* 2. Species Classification & Risk Reading */}
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-baseline gap-1.5 min-w-0 flex-wrap">
                <h3 className="font-display text-lg font-bold text-[#17271E] leading-snug break-words max-w-full">
                  {displaySpeciesTitle}
                </h3>
                {!isUnclear && effectiveConfidencePct > 0 && (
                  <span className="font-mono text-xs font-semibold text-[#2E5A44] tabular-nums whitespace-nowrap shrink-0">
                    {effectiveConfidencePct}%
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCropPickerOpen((v) => !v)}
              className="btn-secondary whitespace-nowrap shrink-0"
            >
              {cropPickerOpen ? t(lang, 'closeBtn') : t(lang, 'changeCropBtn')}
            </button>
          </div>

          {cropPickerOpen && (
            <div className="rounded-2xl bg-[#F4F1EA] border border-[#E4DFD3] p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CROP_OPTIONS.map((cropOpt) => {
                  const selected = cropName.toLowerCase() === cropOpt.toLowerCase();
                  return (
                    <button
                      key={cropOpt}
                      type="button"
                      disabled={submittingOverride}
                      onClick={() => {
                        setCropPickerOpen(false);
                        onChangeCrop(cropOpt);
                      }}
                      className={`whitespace-nowrap ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    >
                      {cropOpt}
                    </button>
                  );
                })}
              </div>
              <select
                aria-label={t(lang, 'changeCropBtn')}
                disabled={submittingOverride}
                value={CROP_REGISTRY.some((c) => c.nameEn === cropName) ? cropName : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    setCropPickerOpen(false);
                    onChangeCrop(e.target.value);
                  }
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#D0C9B8] bg-[#FFFDF9] px-3 py-2 text-xs text-[#17271E] focus:outline-none focus:border-[#143626]"
              >
                <option value="">{t(lang, 'moreCropsRegistry')}</option>
                {CROP_REGISTRY.map((c) => (
                  <option key={c.id} value={c.nameEn}>
                    {c.nameEn} ({c.botanicalName})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Status / Risk Badge + Optional Risk Score */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span
              className={`bloom-badge-pulse ${
                riskKind === 'healthy'
                  ? 'bloom-badge-pulse-healthy'
                  : riskKind === 'moderate_flower_drop' || riskKind === 'nutrient_stress'
                    ? 'bloom-badge-pulse-warning'
                    : 'bloom-badge-pulse-danger'
              } inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap shrink-0 leading-none ${riskMeta.cls}`}
            >
              <RiskIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{riskMeta.label}</span>
            </span>
            {effectiveRiskScore !== null && !withholdRiskAndFlowerDrop && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F1EA] border border-[#E4DFD3] text-[11px] font-mono font-semibold text-[#17271E] tabular-nums whitespace-nowrap shrink-0">
                <span>{t(lang, 'riskScoreLabel')}:</span>
                <span>{effectiveRiskScore}/100</span>
              </span>
            )}
            {diagnosisCategory && !withholdRiskAndFlowerDrop && (
              <span className="text-xs font-medium text-[#5B6359] truncate">
                {diagnosisCategory}
              </span>
            )}
          </div>

          <p className="font-display text-[15px] font-bold text-[#17271E] leading-snug capitalize break-words">
            {trProblem || detectedProblemName}
          </p>

          {/* Concise Visual & Field Observations */}
          {translatedObs.length > 0 && (
            <ul className="space-y-1.5 text-xs text-[#3D4940] leading-relaxed pt-0.5">
              {translatedObs.map((line, idx) => (
                <li key={idx} className="flex items-start gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#2E5A44] shrink-0 mt-1.5"
                  />
                  <span className="min-w-0 break-words">{line}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 3. Compact 3-Column Readings Strip */}
        <div aria-label="Key field readings" className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-[#F4F1EA]/85 border border-[#E4DFD3] p-2.5 min-w-0 flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold text-[#5B6359] truncate inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#2E5A44] shrink-0" />
              <span className="truncate">{t(lang, 'confidenceShortLabel')}</span>
            </span>
            <span className="font-mono text-[15px] font-bold text-[#143626] tabular-nums truncate">
              {confidenceReading}
            </span>
          </div>

          <div className="rounded-2xl bg-[#F4F1EA]/85 border border-[#E4DFD3] p-2.5 min-w-0 flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold text-[#5B6359] truncate inline-flex items-center gap-1">
              <ThermometerSun className="w-3 h-3 text-[#A6651B] shrink-0" />
              <span className="truncate">{t(lang, 'ambientWeatherLabel')}</span>
            </span>
            <span className="font-mono text-[13.5px] font-bold text-[#17271E] tabular-nums truncate">
              {ambientReading}
            </span>
          </div>

          <div className="rounded-2xl bg-[#F4F1EA]/85 border border-[#E4DFD3] p-2.5 min-w-0 flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold text-[#5B6359] truncate inline-flex items-center gap-1">
              <Droplets className="w-3 h-3 text-[#2E5A44] shrink-0" />
              <span className="truncate">{t(lang, 'soilShortLabel')}</span>
            </span>
            <span
              className={`font-mono text-[15px] font-bold tabular-nums truncate ${
                typeof soilMoisturePct === 'number' && soilMoisturePct < 22
                  ? 'text-[#9A5B13]'
                  : 'text-[#143626]'
              }`}
            >
              {soilReading}
            </span>
          </div>
        </div>

        {/* 3b. Plain-Language Plant Doctor Explanation */}
        {resolvedDoctorExplanation &&
          (resolvedDoctorExplanation.visibleSymptoms || resolvedDoctorExplanation.rootCausePlain) && (
            <section
              aria-label={t(lang, 'plantDoctorTitle')}
              className="rounded-2xl bg-[#F4F1EA]/90 border border-[#E4DFD3] p-3.5 space-y-2.5"
            >
              <div className="flex items-center gap-1.5">
                <Sprout className="w-4 h-4 text-[#143626] shrink-0" />
                <h4 className="font-display text-[13.5px] font-bold text-[#143626] leading-snug">
                  {t(lang, 'plantDoctorTitle')}
                </h4>
              </div>
              {(trVisibleSym || resolvedDoctorExplanation.visibleSymptoms) && (
                <div className="space-y-0.5">
                  <span className="text-[11px] font-bold text-[#17271E]">
                    {t(lang, 'visibleSymptomsLabel')}
                  </span>
                  <p className="text-xs text-[#2D3C32] leading-relaxed break-words">
                    {trVisibleSym || resolvedDoctorExplanation.visibleSymptoms}
                  </p>
                </div>
              )}
              {(trRootCause || resolvedDoctorExplanation.rootCausePlain) && (
                <div className="space-y-0.5 border-t border-[#E4DFD3] pt-2">
                  <span className="text-[11px] font-bold text-[#17271E]">
                    {t(lang, 'rootCauseLabel')}
                  </span>
                  <p className="text-xs text-[#3D4940] leading-relaxed break-words">
                    {trRootCause || resolvedDoctorExplanation.rootCausePlain}
                  </p>
                </div>
              )}
            </section>
          )}

        {/* 3c. Differential Possibilities (up to 2 overlapping conditions) */}
        {resolvedDifferentials.length > 0 && (
          <section
            aria-label={t(lang, 'differentialTitle')}
            className="rounded-2xl bg-[#FFFDF9] border border-[#E4DFD3] p-3.5 space-y-2"
          >
            <div className="flex items-center gap-1.5">
              <GitCompare className="w-4 h-4 text-[#9A5B13] shrink-0" />
              <h4 className="font-display text-[13px] font-bold text-[#17271E] leading-snug">
                {t(lang, 'differentialTitle')}
              </h4>
            </div>
            <div className="space-y-2">
              {resolvedDifferentials.map((diff: any, idx: number) => (
                <div
                  key={`${diff.conditionName}-${idx}`}
                  className="rounded-xl bg-[#F4F1EA]/65 border border-[#E4DFD3] px-3 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#17271E] break-words">{diff.conditionName}</span>
                    {typeof diff.probabilityPct === 'number' && diff.probabilityPct > 0 && (
                      <span className="font-mono text-[11px] font-semibold text-[#2E5A44] tabular-nums shrink-0">
                        {diff.probabilityPct}%
                      </span>
                    )}
                  </div>
                  {diff.distinguishingFeature && (
                    <p className="text-[11px] text-[#415145] leading-snug break-words">
                      {diff.distinguishingFeature}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4. Targeted Fertilizer & Care Advice */}
        <section
          aria-label={t(lang, 'fertilizerCareTitle')}
          className="rounded-2xl bg-[#EBF2E8]/65 border border-[#CDE0C8] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-[13.5px] font-bold text-[#143626] leading-snug">
              {trFertTitle || resolvedFertilizer.title}
            </h4>
            {onOpenWeatherTab && (
              <button
                type="button"
                onClick={onOpenWeatherTab}
                className="btn-ghost whitespace-nowrap shrink-0"
              >
                {t(lang, 'tileKvkMap')}
              </button>
            )}
          </div>

          {resolvedFertilizer.nutrientsToFavor.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {resolvedFertilizer.nutrientsToFavor.map((nut, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-lg bg-[#FFFDF9] border border-[#CDE0C8] text-[11px] font-semibold text-[#143626]"
                >
                  {nut}
                </span>
              ))}
            </div>
          )}

          <p className="text-xs text-[#1F3126] leading-relaxed break-words">
            {trFertSummary || resolvedFertilizer.summary}
          </p>

          {resolvedFertilizer.avoidOrCaution.length > 0 && (
            <div className="rounded-xl bg-[#FDF4E2] border border-[#EBD6AE] px-2.5 py-2 text-[11.5px] font-medium text-[#6B420F] leading-snug break-words space-y-1">
              {resolvedFertilizer.avoidOrCaution.map((caution, idx) => (
                <p key={idx}>{idx === 0 ? trFertAvoid0 || caution : caution}</p>
              ))}
            </div>
          )}

          <div className="space-y-1 text-[11px] text-[#415145] leading-relaxed">
            {(trFertTiming || resolvedFertilizer.timingAndKvkNote) && (
              <p className="break-words">{trFertTiming || resolvedFertilizer.timingAndKvkNote}</p>
            )}
            <p className="flex items-start gap-1.5 font-medium text-[#2D4032]">
              <ShieldAlert className="w-3.5 h-3.5 text-[#9A5B13] shrink-0 mt-0.5" />
              <span className="break-words">{t(lang, 'soilTestKvkVerifyNote')}</span>
            </p>
          </div>
        </section>

        {/* 5. Phased Treatment Plan & Pest/Disease Guidance */}
        {(hasPestContent || resolvedTreatmentPlan || !isUnclear) && (
          <section
            aria-label={t(lang, 'phasedTreatmentTitle')}
            className="rounded-2xl bg-[#F4F1EA]/85 border border-[#E4DFD3] p-3.5 space-y-3"
          >
            <div className="flex items-center gap-1.5">
              <Bug className="w-4 h-4 text-[#143626] shrink-0" />
              <h4 className="font-display text-[13.5px] font-bold text-[#17271E] leading-snug">
                {resolvedTreatmentPlan ? t(lang, 'phasedTreatmentTitle') : t(lang, 'pestDiseaseGuidanceTitle')}
              </h4>
            </div>

            {resolvedPestGuidance.identifiedIssues.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {resolvedPestGuidance.identifiedIssues.map((issue, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-lg bg-[#F9ECE7] border border-[#ECCBC0] text-[11px] font-semibold text-[#933A23]"
                  >
                    {idx === 0 ? trIssue0 || issue : issue}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#415145] leading-relaxed">
                {t(lang, 'noActivePestIssuesNote')}
              </p>
            )}

            {(resolvedTreatmentPlan?.immediateActions?.length || resolvedPestGuidance.immediateSteps.length) > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-[#17271E]">
                  {t(lang, 'immediateStepsLabel')}
                </span>
                <ul className="space-y-1 text-xs text-[#3D4940] leading-relaxed">
                  {(resolvedTreatmentPlan?.immediateActions?.length
                    ? resolvedTreatmentPlan.immediateActions
                    : resolvedPestGuidance.immediateSteps
                  )
                    .slice(0, 4)
                    .map((step, idx) => (
                      <li key={idx} className="flex items-start gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[#9A5B13] shrink-0 mt-1.5"
                        />
                        <span className="min-w-0 break-words">
                          {idx === 0 ? trStep0 || step : idx === 1 ? trStep1 || step : step}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {(resolvedTreatmentPlan?.organicRemedies?.length || resolvedPestGuidance.controlOptions.length) > 0 && (
              <div className="rounded-xl bg-[#EBF2E8]/75 border border-[#CDE0C8] p-2.5 space-y-1.5">
                <span className="text-[11px] font-bold text-[#143626] flex items-center gap-1.5">
                  <Leaf className="w-3.5 h-3.5 text-[#143626] shrink-0" />
                  <span>{t(lang, 'organicRemediesLabel')}</span>
                </span>
                <ul className="space-y-1 text-xs text-[#1F3126] leading-relaxed">
                  {(resolvedTreatmentPlan?.organicRemedies?.length
                    ? resolvedTreatmentPlan.organicRemedies
                    : resolvedPestGuidance.controlOptions
                  )
                    .slice(0, 4)
                    .map((opt, idx) => (
                      <li key={idx} className="flex items-start gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[#2E5A44] shrink-0 mt-1.5"
                        />
                        <span className="min-w-0 break-words">
                          {idx === 0 ? trOrganic0 || trCtrl0 || opt : idx === 1 ? trOrganic1 || opt : opt}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {resolvedTreatmentPlan?.targetedChemicalInputs &&
              resolvedTreatmentPlan.targetedChemicalInputs.length > 0 && (
                <div className="rounded-xl bg-[#FDF4E2]/90 border border-[#EBD6AE] p-2.5 space-y-1.5">
                  <span className="text-[11px] font-bold text-[#6B420F] flex items-center gap-1.5">
                    <FlaskConical className="w-3.5 h-3.5 text-[#9A5B13] shrink-0" />
                    <span>{t(lang, 'targetedInputsLabel')}</span>
                  </span>
                  <ul className="space-y-1 text-xs text-[#563309] leading-relaxed">
                    {resolvedTreatmentPlan.targetedChemicalInputs.slice(0, 3).map((inp, idx) => (
                      <li key={idx} className="flex items-start gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[#9A5B13] shrink-0 mt-1.5"
                        />
                        <span className="min-w-0 break-words">{idx === 0 ? trChem0 || inp : inp}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {resolvedTreatmentPlan?.careAdjustments &&
              (resolvedTreatmentPlan.careAdjustments.watering ||
                resolvedTreatmentPlan.careAdjustments.sunlight ||
                resolvedTreatmentPlan.careAdjustments.soilAndNutrition ||
                resolvedTreatmentPlan.careAdjustments.flowerDropPrevention) && (
                <div className="space-y-1.5 pt-0.5">
                  <span className="text-[11px] font-bold text-[#17271E]">
                    {t(lang, 'careAdjustmentsLabel')}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(trWaterCare || resolvedTreatmentPlan.careAdjustments.watering) && (
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4DFD3] px-2.5 py-2 space-y-0.5">
                        <span className="text-[10.5px] font-bold text-[#143626] flex items-center gap-1">
                          <Droplets className="w-3 h-3 shrink-0" />
                          <span>{t(lang, 'wateringLabel')}</span>
                        </span>
                        <p className="text-[11.5px] text-[#3D4940] leading-snug break-words">
                          {trWaterCare || resolvedTreatmentPlan.careAdjustments.watering}
                        </p>
                      </div>
                    )}
                    {(trSunCare || resolvedTreatmentPlan.careAdjustments.sunlight) && (
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4DFD3] px-2.5 py-2 space-y-0.5">
                        <span className="text-[10.5px] font-bold text-[#9A5B13] flex items-center gap-1">
                          <ThermometerSun className="w-3 h-3 shrink-0" />
                          <span>{t(lang, 'sunlightLabel')}</span>
                        </span>
                        <p className="text-[11.5px] text-[#3D4940] leading-snug break-words">
                          {trSunCare || resolvedTreatmentPlan.careAdjustments.sunlight}
                        </p>
                      </div>
                    )}
                    {(trSoilCare || resolvedTreatmentPlan.careAdjustments.soilAndNutrition) && (
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4DFD3] px-2.5 py-2 space-y-0.5">
                        <span className="text-[10.5px] font-bold text-[#143626] flex items-center gap-1">
                          <Sprout className="w-3 h-3 shrink-0" />
                          <span>{t(lang, 'soilNutritionLabel')}</span>
                        </span>
                        <p className="text-[11.5px] text-[#3D4940] leading-snug break-words">
                          {trSoilCare || resolvedTreatmentPlan.careAdjustments.soilAndNutrition}
                        </p>
                      </div>
                    )}
                    {(trDropCare || resolvedTreatmentPlan.careAdjustments.flowerDropPrevention) && (
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4DFD3] px-2.5 py-2 space-y-0.5">
                        <span className="text-[10.5px] font-bold text-[#9A5B13] flex items-center gap-1">
                          <Flower2 className="w-3 h-3 shrink-0" />
                          <span>{t(lang, 'flowerDropPreventionLabel')}</span>
                        </span>
                        <p className="text-[11.5px] text-[#3D4940] leading-snug break-words">
                          {trDropCare || resolvedTreatmentPlan.careAdjustments.flowerDropPrevention}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

            {(trPestSafety || resolvedPestGuidance.safetyNote) && (
              <p className="text-[11px] text-[#415145] leading-relaxed border-t border-[#E4DFD3] pt-2 break-words">
                {trPestSafety || resolvedPestGuidance.safetyNote}
              </p>
            )}
          </section>
        )}

        {/* 5b. Recovery & Monitoring Timeline */}
        {resolvedRecoveryTimeline &&
          (resolvedRecoveryTimeline.improvementSigns ||
            resolvedRecoveryTimeline.expectedRecoveryDays ||
            resolvedRecoveryTimeline.beforeAfterScanGuidance) && (
            <section
              aria-label={t(lang, 'recoveryTimelineTitle')}
              className="rounded-2xl bg-[#FFFDF9] border border-[#D6E1D3] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#143626] shrink-0" />
                  <h4 className="font-display text-[13.5px] font-bold text-[#143626] leading-snug">
                    {t(lang, 'recoveryTimelineTitle')}
                  </h4>
                </div>
                {(trRecDays || resolvedRecoveryTimeline.expectedRecoveryDays) && (
                  <span className="px-2 py-0.5 rounded-lg bg-[#EBF2E8] border border-[#CDE0C8] text-[10.5px] font-mono font-semibold text-[#143626]">
                    {trRecDays || resolvedRecoveryTimeline.expectedRecoveryDays}
                  </span>
                )}
              </div>

              {(trImpSigns || resolvedRecoveryTimeline.improvementSigns) && (
                <div className="space-y-0.5">
                  <span className="text-[11px] font-bold text-[#17271E]">
                    {t(lang, 'improvementSignsLabel')}
                  </span>
                  <p className="text-xs text-[#3D4940] leading-relaxed break-words">
                    {trImpSigns || resolvedRecoveryTimeline.improvementSigns}
                  </p>
                </div>
              )}

              {(trBeforeAfter || resolvedRecoveryTimeline.beforeAfterScanGuidance) && (
                <div className="rounded-xl bg-[#F4F1EA]/75 border border-[#E4DFD3] px-3 py-2 space-y-0.5">
                  <span className="text-[11px] font-bold text-[#143626]">
                    {t(lang, 'beforeAfterScanLabel')}
                  </span>
                  <p className="text-[11.5px] text-[#3D4940] leading-snug break-words">
                    {trBeforeAfter || resolvedRecoveryTimeline.beforeAfterScanGuidance}
                  </p>
                </div>
              )}

              {(resolvedRecoveryTimeline.consultKvkUrgent || trKvkAdvice || resolvedRecoveryTimeline.kvkAdviceNote) && (
                <div
                  className={`rounded-xl border px-3 py-2 text-[11px] leading-snug flex items-start gap-2 ${
                    resolvedRecoveryTimeline.consultKvkUrgent
                      ? 'bg-[#F9ECE7] border-[#ECCBC0] text-[#6B2614] font-semibold'
                      : 'bg-[#FDF4E2]/70 border-[#EBD6AE] text-[#6B420F] font-medium'
                  }`}
                >
                  <ShieldAlert
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      resolvedRecoveryTimeline.consultKvkUrgent ? 'text-[#933A23]' : 'text-[#9A5B13]'
                    }`}
                  />
                  <div className="space-y-0.5 min-w-0">
                    {resolvedRecoveryTimeline.consultKvkUrgent && (
                      <div className="font-bold text-[#933A23]">{t(lang, 'urgentKvkBanner')}</div>
                    )}
                    <p className="break-words">
                      {trKvkAdvice || resolvedRecoveryTimeline.kvkAdviceNote}
                    </p>
                  </div>
                </div>
              )}
            </section>
          )}

        {/* 6. Recommended Pesticides & Protection (Grounded Product Links) */}
        {!isUnclear && (resolvedPesticideLinks.length > 0 || (riskKind !== 'healthy' && hasPestContent)) && (
          <section
            aria-label={t(lang, 'recommendedPesticidesTitle')}
            className="rounded-2xl bg-[#FFFDF9] border border-[#D6E1D3] p-3.5 space-y-2.5"
          >
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#143626] shrink-0" />
              <h4 className="font-display text-[13.5px] font-bold text-[#143626] leading-snug">
                {t(lang, 'recommendedPesticidesTitle')}
              </h4>
            </div>

            {resolvedPesticideLinks.length > 0 ? (
              <ul className="space-y-2">
                {resolvedPesticideLinks.map((item, idx) => (
                  <li key={`${item.url}-${idx}`}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] rounded-xl border border-[#E4DFD3] bg-[#F4F1EA]/70 hover:bg-[#EBF2E8] px-3 py-2.5 flex items-center justify-between gap-2.5 smooth-transition group"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-bold text-[#17271E] leading-snug break-words group-hover:text-[#143626]">
                          {item.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#415145]">
                          {item.forIssue ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#F9ECE7] border border-[#ECCBC0] text-[10.5px] font-semibold text-[#933A23]">
                              {t(lang, 'forIssueLabel')}: {item.forIssue}
                            </span>
                          ) : null}
                          <span className="truncate text-[#2E5A44] underline underline-offset-2">
                            {formatCleanUrlDisplay(item.url)}
                          </span>
                        </div>
                      </div>
                      <ExternalLink className="w-4 h-4 text-[#143626] shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#415145] leading-relaxed">
                {t(lang, 'noPesticideLinksNote')}
              </p>
            )}

            <p className="flex items-start gap-1.5 text-[11px] font-medium text-[#6B420F] bg-[#FDF4E2] border border-[#EBD6AE] rounded-xl px-2.5 py-2 leading-snug">
              <ShieldAlert className="w-3.5 h-3.5 text-[#9A5B13] shrink-0 mt-0.5" />
              <span className="break-words">{t(lang, 'pesticideLabelKvkReminder')}</span>
            </p>
          </section>
        )}

        {/* Inline Plot Selector when Save to Plot is tapped */}
        {plotPickerOpen && (
          <div className="rounded-2xl bg-[#F4F1EA] border border-[#E4DFD3] p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#17271E]">
                {plots.length > 0 ? t(lang, 'selectPlotToSave') : t(lang, 'noPlotsSavedYetNote')}
              </span>
              <button
                type="button"
                onClick={() => setPlotPickerOpen(false)}
                className="btn-ghost whitespace-nowrap shrink-0"
              >
                {t(lang, 'closeBtn')}
              </button>
            </div>
            {plots.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {plots.map((plot) => {
                  const isCurrent = String(plot.id) === String(observation?.plotId || '');
                  return (
                    <button
                      key={plot.id}
                      type="button"
                      disabled={savingPlot}
                      onClick={() => void handlePickPlot(plot)}
                      className={`whitespace-nowrap ${isCurrent ? 'btn-primary' : 'btn-secondary'}`}
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate max-w-[140px]">{plot.name}</span>
                      {plot.crop ? (
                        <span className="opacity-75 text-[10.5px]">· {plot.crop}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Primary Action Buttons: Save to Plot & Set Follow-Up */}
        <div className="grid grid-cols-2 gap-2.5 pt-0.5">
          <button
            type="button"
            disabled={savingPlot}
            onClick={() => void handleSaveToPlotClick()}
            className="btn-primary w-full"
          >
            {savingPlot ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <BookmarkCheck className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">
              {displayPlotName
                ? t(lang, 'savedToPlotLabel', { plot: displayPlotName })
                : t(lang, 'saveToPlotBtn')}
            </span>
          </button>

          <button
            type="button"
            disabled={savingFollowUp}
            onClick={() => void handleFollowUpClick()}
            className={`w-full ${followUpSaved ? 'btn-soft' : 'btn-secondary'}`}
          >
            {savingFollowUp ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : followUpSaved ? (
              <CheckCircle2 className="w-4 h-4 text-[#143626] shrink-0" />
            ) : (
              <CalendarCheck className="w-4 h-4 text-[#143626] shrink-0" />
            )}
            <span className="truncate">
              {followUpSaved ? t(lang, 'followUpScheduledShort') : t(lang, 'setFollowUpBtn')}
            </span>
          </button>
        </div>
      </div>
      )}
    </article>
  );
};
