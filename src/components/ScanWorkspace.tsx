import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  CloudSun,
  ExternalLink,
  FileWarning,
  Film,
  FlaskConical,
  GitCompare,
  Info,
  Leaf,
  Loader2,
  LocateFixed,
  Mic,
  Pause,
  Play,
  Printer,
  RefreshCw,
  ScanSearch,
  Share2,
  ShieldAlert,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  WifiOff,
  Wind,
} from 'lucide-react';
import { CROP_CATEGORIES, CROP_REGISTRY, getCropProfile } from '../shared/cropRegistry.ts';
import {
  buildOfflineLocalizedSpeechFallback,
  type Language,
  SUPPORTED_LANGUAGES,
  t,
} from '../shared/translations.ts';
import { apiFetch, assignObservationToPlot, deleteAllObservations, deleteObservation, safeExternalUrl, submitObservationFeedback } from '../lib/api.ts';
import { runClientSideFallbackDiagnosis } from '../lib/clientDiagnosisFallback.ts';
import {
  clearAllOfflineQueue,
  enqueueOfflineObservation,
  type OfflineQueueItem,
  removeOfflineQueueItem,
} from '../lib/offlineQueue.ts';
import {
  compressAndAssessImage,
  ensureWebpDataUrl,
  type QualityAssessmentResult,
} from '../lib/imageQuality.ts';
import {
  type AudioPlaybackControls,
  playBase64AudioWithControls,
  primeAudioElement,
  startAudioNoteRecorder,
} from '../lib/audioClient.ts';
import { getVoicesAsync, pickBestVoice } from '../lib/speechClient.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';
import { LiveCameraCapture } from './LiveCameraCapture.tsx';
import { PlantDoctorGuides } from './PlantDoctorGuides.tsx';
import { GrowthStageTimeline } from './GrowthStageTimeline.tsx';
import { ScanResultCard } from './ScanResultCard.tsx';
import {
  formatDisplayNameWithBotanical,
  isInvalidPlantScan,
  isInvalidPlantSubjectType,
  type DetectionMode,
  type InputGateSummary,
  type NutrientFertilizerGuidance,
  type PesticideLink,
  type ScanFocusMode,
  type StructuredScanDiagnosis,
  type UnifiedDetectionResult,
} from '../shared/detectionTypes.ts';
import { formatPhenologyStageLabel } from '../shared/ipmEngine.ts';
import healthyBlossomAssetUrl from '../assets/images/flower_healthy_blossom_1795686637011.jpg';
import sampleLeafAssetUrl from '../assets/images/flower_suspected_blight_1795686638405.jpg';

const QUICK_CROP_OVERRIDES = [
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

interface ScanWorkspaceProps {
  lang: Language;
  lowDataMode: boolean;
  communityConsent: boolean;
  plots: any[];
  plants: any[];
  observations: any[];
  focusedObservation?: { obs: any; nonce: number } | null;
  cameraLaunchNonce?: number;
  sampleLaunchNonce?: number;
  dataResetNonce?: number;
  isOnline?: boolean;
  offlineQueueItems?: OfflineQueueItem[];
  syncingQueue?: boolean;
  onRefreshOfflineQueue?: () => Promise<OfflineQueueItem[]>;
  onTriggerSync?: () => Promise<void>;
  onRefreshData: () => Promise<void>;
  onOpenInvestigation: (obs?: any, symptomContext?: { symptoms: string[]; note?: string }) => void;
  onOpenWeatherTab: () => void;
}

const ANGLE_CHECKLIST = [
  { id: 'cluster', en: 'Whole affected plant part (leaf, fruit, or flower cluster, 15–25 cm)', kn: 'ಪೂರ್ಣ ಬಾಧಿತ ಭಾಗ (ಎಲೆ, ಕಾಯಿ ಅಥವಾ ಹೂವು)' },
  { id: 'closeup', en: 'Close-up of spots, lesions, curling, or insects', kn: 'ಚುಕ್ಕೆ, ಮಚ್ಚೆ ಅಥವಾ ಕೀಟಗಳ ಹತ್ತಿರದ ಚಿತ್ರ' },
  { id: 'underside', en: 'Underside of leaf / bud base', kn: 'ಎಲೆಯ ಕೆಳಭಾಗ / ಮೊಗ್ಗಿನ ಬುಡ' },
  { id: 'healthy_ref', en: 'Healthy comparison on the same plant', kn: 'ಅದೇ ಗಿಡದ ಆರೋಗ್ಯಕರ ಭಾಗ' },
];

const SPEECH_LOCALE_MAP: Record<Language, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  ml: 'ml-IN',
  es: 'es-ES',
  fr: 'fr-FR',
};

const DETECTION_MODE_OPTIONS: Array<{
  id: DetectionMode;
  labelKey: string;
  subKey: string;
}> = [
  {
    id: 'complete_analysis',
    labelKey: 'modeCompleteLabel',
    subKey: 'modeCompleteSub',
  },
  {
    id: 'identify_plant',
    labelKey: 'modeIdentifyPlantLabel',
    subKey: 'modeIdentifyPlantSub',
  },
  {
    id: 'identify_flower',
    labelKey: 'modeIdentifyFlowerLabel',
    subKey: 'modeIdentifyFlowerSub',
  },
  {
    id: 'detect_disease',
    labelKey: 'modeDetectDiseaseLabel',
    subKey: 'modeDetectDiseaseSub',
  },
];

function formatFarmerScanMode(modelVersion?: string): string {
  const v = String(modelVersion || '').toLowerCase();
  if (v.includes('plantnet') && (v.includes('gemini') || v.includes('structured'))) {
    return 'Botanical Field Check + Pl@ntNet';
  }
  if (v.includes('plantnet')) return 'Pl@ntNet Botanical ID';
  if (v.includes('hydrogen') || v.includes('flash') || v.includes('gemini') || v.includes('gemma')) {
    return 'Visual Field Check';
  }
  if (v.includes('plantdoc') || v.includes('pathogen')) return 'Leaf Tissue Screen';
  if (v.includes('quality-gate')) return 'Photo Quality Check';
  if (v.includes('unavailable') || v.includes('deferred')) return 'Saved Safely (Pending Review)';
  return 'BloomGuard Field Check';
}

function sanitizeClientError(err: any, fallback: string): string {
  const msg = String(err?.message || '').trim();
  if (!msg) return fallback;
  if (/\b(gemini|gemma|google\s*ai|llm|plantdoc|openai|anthropic|api[_\s-]*key|quota|model|http\s*5\d\d|500|502|503|504)\b/i.test(msg)) {
    return fallback;
  }
  return msg;
}

function normalizeSeverityRank(level?: string): number {
  const s = String(level || '').toLowerCase();
  if (s === 'critical' || s === 'severe') return 3;
  if (s === 'moderate') return 2;
  if (s === 'low' || s === 'mild') return 1;
  return 0;
}

function formatSeverityLabel(lang: Language, level?: string): { label: string; colorClass: string; segments: number } {
  const s = String(level || '').toLowerCase();
  if (s === 'critical' || s === 'severe') {
    return { label: t(lang, 'sevCritical'), colorClass: 'bg-rose-600 text-rose-950 border-rose-300 bg-rose-50', segments: 3 };
  }
  if (s === 'moderate') {
    return { label: t(lang, 'sevModerate'), colorClass: 'bg-amber-500 text-amber-950 border-amber-300 bg-amber-50', segments: 2 };
  }
  if (s === 'low' || s === 'mild') {
    return { label: t(lang, 'sevLow'), colorClass: 'bg-emerald-600 text-emerald-950 border-emerald-300 bg-emerald-50', segments: 1 };
  }
  return { label: t(lang, 'sevNoneHealthy'), colorClass: 'bg-emerald-600 text-emerald-950 border-emerald-200 bg-emerald-50', segments: 0 };
}

export const ScanWorkspace: React.FC<ScanWorkspaceProps> = ({
  lang,
  lowDataMode,
  communityConsent,
  plots,
  observations,
  focusedObservation,
  cameraLaunchNonce,
  sampleLaunchNonce,
  dataResetNonce = 0,
  isOnline = true,
  offlineQueueItems = [],
  syncingQueue = false,
  onRefreshOfflineQueue,
  onTriggerSync,
  onRefreshData,
  onOpenInvestigation,
  onOpenWeatherTab,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const topResultRef = useRef<HTMLDivElement | null>(null);
  const captureSectionRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<{ stop: () => Promise<{ base64: string; mimeType: string }> } | null>(null);

  const [selectedPlotId, setSelectedPlotId] = useState<string>('');
  const [cropInput, setCropInput] = useState<string>('Auto');
  const [customCrop, setCustomCrop] = useState<string>('');
  const [growthStage, setGrowthStage] = useState<string>('flowering');
  const [stageManuallySet, setStageManuallySet] = useState<boolean>(false);
  const [plantCode, setPlantCode] = useState<string>('P1');
  const [clusterCode, setClusterCode] = useState<string>('C1');
  const [notes, setNotes] = useState<string>('');
  const [lightingCondition, setLightingCondition] = useState<string>('natural_daylight');
  const [shareToCommunity, setShareToCommunity] = useState<boolean>(communityConsent);
  const [showDetailsDrawer, setShowDetailsDrawer] = useState<boolean>(false);
  const [checkedAngles, setCheckedAngles] = useState<Record<string, boolean>>({ cluster: true });

  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [compressedBytes, setCompressedBytes] = useState<number>(0);
  const [compressedFormat, setCompressedFormat] = useState<'WebP' | 'JPEG'>('WebP');
  const [quality, setQuality] = useState<QualityAssessmentResult | null>(null);
  const [identifyingCrop, setIdentifyingCrop] = useState<boolean>(false);
  const [cropSuggestion, setCropSuggestion] = useState<{
    isPlant: boolean;
    suggestedCrop: string;
    matchedRegistryCrop: string | null;
    botanicalName: string;
    plantPart: string;
    suggestedGrowthStage?: string;
    confidence: number;
    visualCue: string;
    alternatives: Array<{ crop: string; confidence: number }>;
    plantnetMatch?: { bestMatch: string; score: number; family?: string | null } | null;
  } | null>(null);
  const [identifyError, setIdentifyError] = useState<string>('');
  const [detectionMode, setDetectionMode] = useState<DetectionMode>('complete_analysis');
  const [analysisPhase, setAnalysisPhase] = useState<
    'idle' | 'validating' | 'preprocessing' | 'uploading' | 'analyzing' | 'complete'
  >('idle');
  const [latestDetectionReport, setLatestDetectionReport] = useState<UnifiedDetectionResult | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [runningSample, setRunningSample] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [retryScanParams, setRetryScanParams] = useState<{
    dataUrl: string;
    qualityResult: QualityAssessmentResult | null;
    source: 'device_camera_live' | 'mobile_web';
    cropOverride?: string;
    stageOverride?: string;
    notesOverride?: string;
    forceSaveRejected?: boolean;
  } | null>(null);
  const [showPhotoTips, setShowPhotoTips] = useState<boolean>(false);
  const [showVideoTools, setShowVideoTools] = useState<boolean>(false);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [latestResult, setLatestResult] = useState<any | null>(observations[0] || null);
  const [compareObsId, setCompareObsId] = useState<number | null>(null);
  const [confirmDeleteScanId, setConfirmDeleteScanId] = useState<number | null>(null);
  const [deletingScan, setDeletingScan] = useState<boolean>(false);
  const [confirmDeleteAllScans, setConfirmDeleteAllScans] = useState<boolean>(false);
  const [deletingAllScans, setDeletingAllScans] = useState<boolean>(false);
  const [cropMismatch, setCropMismatch] = useState<{
    suggestedCrop: string;
    suggestedGrowthStage?: string;
    confidence: number;
  } | null>(null);
  const [showInlineCropOverride, setShowInlineCropOverride] = useState<boolean>(false);
  const [feedbackByObsId, setFeedbackByObsId] = useState<Record<number, 'accurate' | 'partially_right' | 'wrong'>>({});
  const [feedbackBusyId, setFeedbackBusyId] = useState<number | null>(null);

  // Voice-first field notes state
  const [voiceRecording, setVoiceRecording] = useState<boolean>(false);
  const [voiceBusy, setVoiceBusy] = useState<boolean>(false);
  const [voiceHint, setVoiceHint] = useState<string>('');

  // Local weather strip (explicit opt-in GPS or regional reference)
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number }>({ lat: 15.8497, lng: 74.4977 });
  const [gpsLabel, setGpsLabel] = useState<string>('Regional Reference');
  const [liveWeather, setLiveWeather] = useState<any | null>(null);
  const [liveWeatherAlerts, setLiveWeatherAlerts] = useState<any[]>([]);

  // Audio TTS & Auto-Tell state
  const [ttsLoading, setTtsLoading] = useState<boolean>(false);
  const [ttsState, setTtsState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [ttsObsId, setTtsObsId] = useState<number | null>(null);
  const [autoSpeakEnabled, setAutoSpeakEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('bloomguard_autospeak_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const ttsAudioRef = useRef<AudioPlaybackControls | null>(null);
  const ttsUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsModeRef = useRef<'audio' | 'speech' | null>(null);
  const ttsRequestIdRef = useRef<number>(0);
  const lastSpokenObsRef = useRef<any>(null);
  const langRef = useRef<Language>(lang);
  const prevLangRef = useRef<Language>(lang);
  const [deletedScanIds, setDeletedScanIds] = useState<number[]>([]);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  const [liveCameraOpen, setLiveCameraOpen] = useState<boolean>(false);
  const [cameraSource, setCameraSource] = useState<'device_camera_live' | 'mobile_web'>('mobile_web');

  // Video clip analysis
  const [videoAnalysis, setVideoAnalysis] = useState<{ modelUsed: string; analysis: string } | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string>('');
  const [videoFileName, setVideoFileName] = useState<string>('');
  const [videoBusy, setVideoBusy] = useState<boolean>(false);

  const isAutoCropMode = cropInput === 'Auto';
  const manualCropName = isAutoCropMode
    ? ''
    : cropInput === 'Custom'
      ? customCrop.trim() || 'Field Crop'
      : cropInput;
  const detectedOrLastCrop =
    cropSuggestion?.isPlant && cropSuggestion.suggestedCrop && cropSuggestion.suggestedCrop !== 'Unknown'
      ? cropSuggestion.suggestedCrop
      : latestResult?.crop && latestResult.crop !== 'Auto' && latestResult.crop !== 'Unknown'
        ? latestResult.crop
        : '';
  const activeCropName = manualCropName || detectedOrLastCrop || 'Auto-Detect';
  const cropProfile = useMemo(
    () => getCropProfile(manualCropName || detectedOrLastCrop || 'Field Crop'),
    [manualCropName, detectedOrLastCrop]
  );
  const selectedPlot = useMemo(
    () => plots.find((p) => String(p.id) === selectedPlotId) || null,
    [plots, selectedPlotId]
  );

  // Clear stale selectedPlotId if the user switched sessions or plot is no longer present
  useEffect(() => {
    if (selectedPlotId && !plots.some((p) => String(p.id) === selectedPlotId)) {
      setSelectedPlotId('');
    }
  }, [plots, selectedPlotId]);

  // Reset scan workspace cleanly when user triggers full account deletion
  useEffect(() => {
    if (!dataResetNonce) return;
    setImageDataUrl('');
    setCompressedBytes(0);
    setCropInput('Auto');
    setCustomCrop('');
    setStageManuallySet(false);
    setQuality(null);
    setCropSuggestion(null);
    setCropMismatch(null);
    setShowInlineCropOverride(false);
    setIdentifyError('');
    setLatestDetectionReport(null);
    setAnalysisPhase('idle');
    setLatestResult(null);
    setCompareObsId(null);
    setSimilarMatches([]);
    setSimilarMatchesObsId(null);
    setSimilarSearchError('');
    setDeletedScanIds([]);
    setConfirmDeleteScanId(null);
    setConfirmDeleteAllScans(false);
    setVideoAnalysis(null);
    setVideoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setVideoFileName('');
    setNotes('');
    setRetryScanParams(null);
    setFeedbackByObsId({});
    setStatusBanner('');
    setErrorBanner('');
    setGpsCoords({ lat: 15.8497, lng: 74.4977 });
    setGpsLabel('Regional Reference');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
  }, [dataResetNonce]);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  // Trigger camera if launched from header New Scan action
  useEffect(() => {
    if (cameraLaunchNonce && cameraLaunchNonce > 0) {
      setLiveCameraOpen(true);
      captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [cameraLaunchNonce]);

  // Focus specific observation when clicked from Dashboard Overview
  useEffect(() => {
    if (focusedObservation?.obs) {
      setLatestResult(focusedObservation.obs);
      setConfirmDeleteScanId(null);
      topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [focusedObservation]);

  const handleUseGpsLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorBanner('GPS is not supported by this browser; using regional weather reference.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(4)),
          lng: Number(pos.coords.longitude.toFixed(4)),
        });
        setGpsLabel('GPS Opt-In Active');
      },
      () => {
        setErrorBanner('Location permission was not granted; using regional weather reference.');
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 }
    );
  }, []);

  // Auto-fill local weather & pre-compute heat/humidity/wind stress risks
  const activeLat = selectedPlot?.latitude ?? gpsCoords.lat;
  const activeLng = selectedPlot?.longitude ?? gpsCoords.lng;

  useEffect(() => {
    let cancelled = false;
    const weatherCrop = manualCropName || detectedOrLastCrop || 'Field Crop';
    apiFetch(
      `/api/v1/weather?lat=${activeLat}&lng=${activeLng}&crop=${encodeURIComponent(weatherCrop)}&growthStage=${encodeURIComponent(growthStage)}`
    )
      .then((res) => {
        if (cancelled) return;
        setLiveWeather(res.weather || null);
        setLiveWeatherAlerts(res.realtimeAlerts || []);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [activeLat, activeLng, manualCropName, detectedOrLastCrop, growthStage]);

  const applyCropSelection = useCallback((cropName: string) => {
    const clean = cropName.trim();
    if (!clean || clean.toLowerCase() === 'unknown') return;
    const matched = CROP_REGISTRY.find(
      (c) =>
        c.nameEn.toLowerCase() === clean.toLowerCase() ||
        c.id === clean.toLowerCase() ||
        c.nameEn.toLowerCase().includes(clean.toLowerCase())
    );
    if (matched) {
      setCropInput(matched.nameEn);
    } else {
      setCropInput('Custom');
      setCustomCrop(clean);
    }
  }, []);

  const handleManualCropOverride = (newCrop: string, newStage?: string) => {
    if (!newCrop || newCrop === 'Auto') return;
    applyCropSelection(newCrop);
    if (newStage) {
      setGrowthStage(newStage);
      setStageManuallySet(true);
    }
    setCropMismatch(null);
    setShowInlineCropOverride(false);
    const activeDataUrl = imageDataUrl || displayObs?.imageDataUrl;
    if (activeDataUrl) {
      void executeScanSubmission({
        dataUrl: activeDataUrl,
        qualityResult: quality,
        source: cameraSource,
        cropOverride: newCrop,
        stageOverride: newStage || growthStage,
      });
    }
  };

  const handlePlotChange = (plotIdStr: string) => {
    setSelectedPlotId(plotIdStr);
    const p = plots.find((x) => String(x.id) === plotIdStr);
    if (p) {
      applyCropSelection(p.crop);
      setGrowthStage(p.growthStage || 'flowering');
      setStageManuallySet(true);
      setCropMismatch(null);
    } else {
      setCropInput('Auto');
      setStageManuallySet(false);
      setCropMismatch(null);
    }
  };

  const runAutoCropIdentification = async (dataUrl: string) => {
    if (!dataUrl) return null;
    setIdentifyingCrop(true);
    setIdentifyError('');
    setCropMismatch(null);
    try {
      const prepared = await ensureWebpDataUrl(dataUrl, lowDataMode);
      const res = await apiFetch('/api/v1/crops/identify', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: prepared.dataUrl, language: lang }),
      });
      if (res?.identification) {
        const pnTop =
          res?.plantnet?.used && res?.plantnet?.isPlant && res?.plantnet?.bestMatch
            ? {
                bestMatch: String(res.plantnet.bestMatch),
                score: Number(res.plantnet.topScore || res.plantnet.results?.[0]?.score || 0),
                family: res.plantnet.results?.[0]?.family || null,
              }
            : null;
        setCropSuggestion({ ...res.identification, plantnetMatch: pnTop });
        const isInconclusiveId = Boolean(
          res.identification.inconclusive ||
            /inconclusive|non-plant|unknown/i.test(String(res.identification.suggestedCrop || ''))
        );
        if (res.identification.isPlant && !isInconclusiveId && res.identification.confidence >= 0.5) {
          const detectedCrop = String(res.identification.suggestedCrop || '').trim();
          const detectedStage = String(res.identification.suggestedGrowthStage || '').trim();
          if (isAutoCropMode) {
            if (detectedStage && !stageManuallySet) {
              setGrowthStage(detectedStage);
            }
            setCropMismatch(null);
          } else {
            const cropDiffers =
              detectedCrop && detectedCrop.toLowerCase() !== manualCropName.toLowerCase();
            const stageDiffers =
              detectedStage && detectedStage !== growthStage;
            if (cropDiffers || stageDiffers) {
              setCropMismatch({
                suggestedCrop: detectedCrop || activeCropName,
                suggestedGrowthStage: detectedStage || undefined,
                confidence: Number(res.identification.confidence || 0),
              });
            } else {
              setCropMismatch(null);
            }
          }
        }
        return res.identification;
      }
    } catch (err: any) {
      if (err?.isEndpointNotFound || err?.status === 404 || err?.status === 405) {
        setIdentifyError('');
      } else {
        setIdentifyError(sanitizeClientError(err, 'Automatic crop identification unavailable right now.'));
      }
    } finally {
      setIdentifyingCrop(false);
    }
    return null;
  };

  const handleClearSelectedPhoto = () => {
    setImageDataUrl('');
    setCompressedBytes(0);
    setQuality(null);
    setCropSuggestion(null);
    setCropMismatch(null);
    setIdentifyError('');
    setLatestDetectionReport(null);
    setAnalysisPhase('idle');
    setLatestResult(null);
    setRetryScanParams(null);
    setErrorBanner('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processSelectedImageFile = async (file: File) => {
    if (!file) return;
    setErrorBanner('');
    setStatusBanner('');
    setRetryScanParams(null);
    setCropSuggestion(null);
    setCropMismatch(null);
    setIdentifyError('');
    setLatestDetectionReport(null);
    setLatestResult(null);
    setLiveCameraOpen(false);
    setCameraSource('mobile_web');
    setAnalysisPhase('validating');
    try {
      setAnalysisPhase('preprocessing');
      const processed = await compressAndAssessImage(file, lowDataMode);
      setImageDataUrl(processed.dataUrl);
      setCompressedBytes(processed.byteSize);
      setCompressedFormat(processed.mimeType === 'image/webp' ? 'WebP' : 'JPEG');
      setQuality(processed.quality);

      if (processed.quality.ok) {
        await executeScanSubmission({
          dataUrl: processed.dataUrl,
          qualityResult: processed.quality,
          source: 'mobile_web',
        });
      } else {
        setAnalysisPhase('idle');
        void runAutoCropIdentification(processed.dataUrl);
      }
    } catch (err: any) {
      setAnalysisPhase('idle');
      setErrorBanner(err?.message || 'Could not process selected photo.');
    }
  };

  const handleTrySamplePhoto = async () => {
    if (runningSample || submitting) return;
    setRunningSample(true);
    setErrorBanner('');
    setStatusBanner('');
    try {
      const resp = await fetch(sampleLeafAssetUrl);
      if (!resp.ok) {
        throw new Error('Could not load sample blossom photo.');
      }
      const blob = await resp.blob();
      const sampleFile = new File([blob], 'sample-flower-blossom.jpg', {
        type: blob.type || 'image/jpeg',
      });
      await processSelectedImageFile(sampleFile);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not run sample photo right now.');
    } finally {
      setRunningSample(false);
    }
  };

  const lastHandledSampleNonceRef = useRef<number>(0);
  useEffect(() => {
    if (sampleLaunchNonce && sampleLaunchNonce > lastHandledSampleNonceRef.current) {
      lastHandledSampleNonceRef.current = sampleLaunchNonce;
      void handleTrySamplePhoto();
    }
  }, [sampleLaunchNonce]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processSelectedImageFile(file);
  };

  const handleDropImage = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const droppedMime = String(file.type || '').toLowerCase();
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(droppedMime) && !/\.(jpe?g|png|webp)$/i.test(file.name || '')) {
      setErrorBanner('Unsupported file format. Please drop a JPG, PNG, or WebP plant photo.');
      return;
    }
    await processSelectedImageFile(file);
  };

  const executeScanSubmission = async (params: {
    dataUrl: string;
    qualityResult: QualityAssessmentResult | null;
    source: 'device_camera_live' | 'mobile_web';
    cropOverride?: string;
    stageOverride?: string;
    notesOverride?: string;
    modeOverride?: DetectionMode;
    forceSaveRejected?: boolean;
  }) => {
    const activeDetectionMode = params.modeOverride || detectionMode;
    const activeScanModeValue: ScanFocusMode =
      activeDetectionMode === 'identify_flower'
        ? 'flower'
        : activeDetectionMode === 'detect_disease'
          ? 'crop'
          : 'auto';
    setErrorBanner('');
    setStatusBanner('');
    setRetryScanParams(null);
    if (!params.dataUrl) {
      setErrorBanner('Please capture or choose a crop photo first.');
      return;
    }

    const useAutoCrop = !params.cropOverride && cropInput === 'Auto' && !selectedPlot;
    const targetCrop = params.cropOverride || (useAutoCrop ? 'auto' : manualCropName || 'Field Crop');
    const targetStage =
      params.stageOverride || (useAutoCrop && !stageManuallySet ? 'auto' : growthStage);
    const targetNotes = params.notesOverride !== undefined ? params.notesOverride : notes;

    const prepared = await ensureWebpDataUrl(params.dataUrl, lowDataMode);
    if (prepared.dataUrl !== imageDataUrl) {
      setImageDataUrl(prepared.dataUrl);
      setCompressedBytes(prepared.byteSize);
      setCompressedFormat(prepared.mimeType === 'image/webp' ? 'WebP' : 'JPEG');
    }

    const currentlyOffline = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
    if (currentlyOffline) {
      await enqueueOfflineObservation(
        {
          plotId: selectedPlot?.id ?? null,
          crop: useAutoCrop ? 'auto' : targetCrop,
          plantPart: cropSuggestion?.plantPart || 'unknown',
          growthStage: targetStage === 'auto' ? growthStage : targetStage,
          lightingCondition,
          imageBase64: prepared.dataUrl,
          farmerNotes: targetNotes,
          temperatureC: liveWeather?.current?.temperatureC ?? null,
          humidityPct: liveWeather?.current?.relativeHumidity ?? null,
          rainfallMm: liveWeather?.current?.rainfallMm ?? null,
          autoMatched: Boolean(!useAutoCrop && cropSuggestion?.isPlant),
          plantTag: plantCode.trim() || 'P1',
          language: lang,
        },
        'waiting_for_internet'
      );
      if (onRefreshOfflineQueue) await onRefreshOfflineQueue();
      setStatusBanner(
        `Saved locally offline (${useAutoCrop ? 'Auto-Detect pending sync' : targetCrop}). Photo and field notes will upload and analyze automatically when internet returns.`
      );
      topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const clientUuid = `obs_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      clientUuid,
      plotId: selectedPlot?.id ?? null,
      plantCode: plantCode.trim() || 'P1',
      clusterCode: clusterCode.trim() || 'C1',
      crop: targetCrop,
      autoDetectCrop: useAutoCrop,
      plantPart: useAutoCrop ? undefined : cropSuggestion?.plantPart || undefined,
      growthStage: targetStage,
      language: lang,
      imageDataUrl: prepared.dataUrl,
      notes: targetNotes,
      consentForCommunity: shareToCommunity,
      lightingCondition,
      cameraType: params.source,
      latitude: activeLat,
      longitude: activeLng,
      clientQualityScore: params.qualityResult?.score ?? 1,
      clientQualityIssues: params.qualityResult?.issues ?? [],
      clientQualityRejected: params.qualityResult ? !params.qualityResult.ok && !params.forceSaveRejected : false,
      useHighAccuracyModel: false,
    };

    setSubmitting(true);
    setAnalysisPhase('uploading');
    topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      setAnalysisPhase('analyzing');
      let res: any = null;
      let usedBackupEndpoint = false;
      try {
        res = await apiFetch('/api/v1/detect', {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            mode: activeDetectionMode,
            scanMode: activeScanModeValue,
            temperature: liveWeather?.current?.temperatureC ?? null,
            humidity: liveWeather?.current?.relativeHumidity ?? null,
            soilMoisture: liveWeather?.current?.soilMoisturePct ?? null,
            location: liveWeather?.locationName || selectedPlot?.name || gpsLabel,
            saveObservation: true,
          }),
        });
      } catch (detectErr: any) {
        const isRouteMissingOrServerDown =
          detectErr?.isEndpointNotFound ||
          detectErr?.status === 404 ||
          detectErr?.status === 405 ||
          detectErr?.status === 501 ||
          detectErr?.status === 502 ||
          detectErr?.status === 503 ||
          detectErr?.status === 504;
        if (!isRouteMissingOrServerDown) {
          throw detectErr;
        }
        // Fallback to classic /api/v1/observations endpoint if backend has not exposed /api/v1/detect
        try {
          res = await apiFetch('/api/v1/observations', {
            method: 'POST',
            body: JSON.stringify({
              ...payload,
              detectionMode: activeDetectionMode,
              scanMode: activeScanModeValue,
            }),
          });
          usedBackupEndpoint = true;
        } catch (obsErr: any) {
          const obsRouteOrServerFail =
            obsErr?.isEndpointNotFound ||
            obsErr?.isNetworkError ||
            obsErr?.status === 404 ||
            obsErr?.status === 405 ||
            obsErr?.status >= 500;
          if (!obsRouteOrServerFail) {
            throw obsErr;
          }
          // Seamless on-device fallback if backend endpoints are unreachable or missing
          res = await runClientSideFallbackDiagnosis({
            clientUuid,
            plotId: payload.plotId,
            crop: targetCrop,
            growthStage: targetStage,
            language: lang,
            imageDataUrl: prepared.dataUrl,
            notes: targetNotes,
            consentForCommunity: shareToCommunity,
            lightingCondition,
            cameraType: params.source,
            latitude: activeLat,
            longitude: activeLng,
            clientQualityScore: payload.clientQualityScore,
            clientQualityIssues: payload.clientQualityIssues,
            clientQualityRejected: payload.clientQualityRejected,
          });
          usedBackupEndpoint = true;
        }
      }

      const detection: UnifiedDetectionResult | null =
        res.detection || res.observation?.fusionBreakdown?.detectionReport || null;
      const isValidPlant =
        res?.isValidPlant !== false &&
        detection?.isValidPlant !== false &&
        detection?.structuredScan?.isValidPlant !== false &&
        !isInvalidPlantScan(res?.observation);

      if (!isValidPlant) {
        const invalidSubject =
          detection?.structuredScan?.subjectType ||
          detection?.inputGate?.subjectType ||
          res?.observation?.plantPart ||
          'non_plant';
        const invalidNote =
          detection?.structuredScan?.qualityNote ||
          detection?.inputGate?.retakePrompt ||
          t(langRef.current, 'invalidPlantMessage');
        const invalidStructuredScan: StructuredScanDiagnosis = detection?.structuredScan
          ? {
              ...detection.structuredScan,
              isValidPlant: false,
              displayNameWithBotanical: '',
              speciesCommon: '',
              speciesScientific: '',
              confidencePercent: 0,
              statusCategory: 'Unclear / Retake',
              healthStatus: 'unknown',
              primaryIssueCategory: 'unknown',
              retakeGuidance: invalidNote,
              riskScore: null,
              observations: [],
              plantDoctorExplanation: { visibleSymptoms: '', rootCausePlain: '' },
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
            }
          : {
              isValidPlant: false,
              subjectType: isInvalidPlantSubjectType(invalidSubject) ? invalidSubject : 'non_plant',
              isFlower: false,
              qualityNote: invalidNote,
              retakeGuidance: invalidNote,
              displayNameWithBotanical: '',
              speciesCommon: '',
              speciesScientific: '',
              confidencePercent: 0,
              statusCategory: 'Unclear / Retake',
              healthStatus: 'unknown',
              primaryIssueCategory: 'unknown',
              riskScore: null,
              observations: [],
              plantDoctorExplanation: { visibleSymptoms: '', rootCausePlain: '' },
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
        const ephemeralInvalidObs = {
          ...(res?.observation && typeof res.observation === 'object' ? res.observation : {}),
          id: -Date.now(),
          isValidPlant: false,
          isEphemeralInvalid: true,
          crop: '',
          plantPart: invalidStructuredScan.subjectType,
          growthStage: '',
          visualCondition: 'uncertain',
          confidence: 0,
          imageDataUrl: prepared.dataUrl,
          capturedAt: new Date().toISOString(),
          boundingRegion: null,
          safeNextSteps: null,
          fusionBreakdown: {
            structuredScan: invalidStructuredScan,
            inputGate: detection?.inputGate || null,
            detectionReport: detection,
          },
        };

        setLatestDetectionReport(detection);
        setLatestResult(ephemeralInvalidObs);
        setCompareObsId(null);
        setAnalysisPhase('complete');
        setCropSuggestion({
          isPlant: false,
          suggestedCrop: '',
          matchedRegistryCrop: null,
          botanicalName: '',
          plantPart: String(invalidStructuredScan.subjectType || 'non_plant'),
          suggestedGrowthStage: '',
          confidence: 0,
          visualCue: invalidNote,
          alternatives: [],
        });
        setCropMismatch(null);
        setStatusBanner('');
        topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      const obs = res.observation;
      setLatestDetectionReport(detection);
      setLatestResult(obs);
      setCompareObsId(null);
      setAnalysisPhase('complete');

      const plantId = detection?.plantIdentification;
      const flowerId = detection?.flowerIdentification;
      const detectedDetails = obs?.fusionBreakdown?.detectedCropDetails;
      if (obs && (detectedDetails?.autoDetected || useAutoCrop || plantId || flowerId)) {
        const isNonPlant =
          plantId?.status === 'not_a_plant' || obs.plantPart === 'non_plant' || obs.crop === 'Unknown';
        const isInconclusive = Boolean(plantId?.inconclusive && (!flowerId || flowerId.inconclusive));
        setCropSuggestion({
          isPlant: !isNonPlant,
          suggestedCrop: plantId?.commonName || obs.crop || 'Species identification inconclusive',
          matchedRegistryCrop: plantId?.matchedRegistryCrop || (obs.crop && !/inconclusive|unknown/i.test(obs.crop) ? obs.crop : null),
          botanicalName: plantId?.scientificName || flowerId?.scientificName || detectedDetails?.botanicalName || '',
          plantPart: detectedDetails?.plantPart || obs.plantPart || 'whole_plant',
          suggestedGrowthStage: plantId?.suggestedGrowthStage || obs.growthStage || 'flowering',
          confidence:
            typeof plantId?.confidence === 'number'
              ? plantId.confidence
              : typeof detectedDetails?.confidence === 'number'
                ? detectedDetails.confidence
                : obs.confidence || 0,
          visualCue:
            plantId?.identificationExplanation ||
            flowerId?.explanation ||
            detectedDetails?.visualCue ||
            (isNonPlant
              ? 'No plant or crop detected in photo.'
              : isInconclusive
                ? 'Species identification inconclusive from photo alone.'
                : `Identified ${obs.crop} (${String(obs.growthStage || '').replace(/_/g, ' ')}) from this photo.`),
          alternatives: Array.isArray(plantId?.alternativeMatches)
            ? plantId.alternativeMatches.map((a) => ({ crop: a.commonName, confidence: a.confidence ?? 0 }))
            : Array.isArray(detectedDetails?.alternatives)
              ? detectedDetails.alternatives
              : [],
        });
        if (!stageManuallySet && obs.growthStage) {
          setGrowthStage(obs.growthStage);
        }
        setCropMismatch(null);
      }

      const activeModeOpt = DETECTION_MODE_OPTIONS.find((m) => m.id === activeDetectionMode);
      const activeModeLabel = activeModeOpt
        ? t(langRef.current, activeModeOpt.labelKey)
        : t(langRef.current, 'detectionModeLabel');
      const detectedCropText =
        plantId?.status === 'not_a_plant'
          ? t(langRef.current, 'notPlantOrFlowerBadge')
          : obs?.crop && !/inconclusive|unknown/i.test(obs.crop)
            ? `${t(langRef.current, 'detectedCropLabel')}: ${obs.crop} (${String(obs.growthStage || '').replace(/_/g, ' ')})`
            : activeModeLabel;
      const cleanWarning =
        res.aiWarning &&
        !/\b(gemini|gemma|google\s*ai|llm|plantdoc|api[_\s-]*key|model|quota)\b/i.test(String(res.aiWarning))
          ? String(res.aiWarning)
          : '';
      if (cleanWarning) {
        setStatusBanner(`${detectedCropText} — ${cleanWarning}`);
      } else if (usedBackupEndpoint && obs?.modelVersion === 'bloomguard-ondevice-screen-v1.0') {
        setStatusBanner(`${detectedCropText} — Completed using on-device preliminary screening.`);
      } else {
        setStatusBanner(`${detectedCropText} — ${activeModeLabel} complete and saved.`);
      }
      topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (autoSpeakEnabled && obs) {
        void handleSpeakGuidance(obs, langRef.current, {
          autoTriggered: true,
          forceRestart: true,
        });
      }
      void onRefreshData();
    } catch (err: any) {
      const isGenuineNetworkFailure =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        Boolean(err?.isNetworkError && !err?.isHttpError);

      if (isGenuineNetworkFailure) {
        await enqueueOfflineObservation(
          {
            plotId: selectedPlot?.id ?? null,
            crop: useAutoCrop ? 'auto' : targetCrop,
            plantPart: cropSuggestion?.plantPart || 'unknown',
            growthStage: targetStage === 'auto' ? growthStage : targetStage,
            lightingCondition,
            imageBase64: prepared.dataUrl,
            farmerNotes: targetNotes,
            temperatureC: liveWeather?.current?.temperatureC ?? null,
            humidityPct: liveWeather?.current?.relativeHumidity ?? null,
            rainfallMm: liveWeather?.current?.rainfallMm ?? null,
            autoMatched: Boolean(!useAutoCrop && cropSuggestion?.isPlant),
            plantTag: plantCode.trim() || 'P1',
            language: lang,
          },
          'waiting_for_internet'
        );
        if (onRefreshOfflineQueue) await onRefreshOfflineQueue();
        setStatusBanner(
          `Network interrupted — scan saved safely to your offline queue (${useAutoCrop ? 'Auto-Detect pending sync' : targetCrop}) and will sync automatically when connected.`
        );
      } else {
        setRetryScanParams(params);
        setErrorBanner(t(langRef.current, 'scanErrorRetryGeneric'));
      }
      topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setSubmitting(false);
      setAnalysisPhase('idle');
    }
  };

  const handleRunScan = async (forceSaveRejected = false) => {
    primeAudioElement();
    await executeScanSubmission({
      dataUrl: imageDataUrl,
      qualityResult: quality,
      source: cameraSource,
      forceSaveRejected,
    });
  };

  const handleLiveCameraCapture = async (captured: {
    dataUrl: string;
    byteSize: number;
    mimeType?: 'image/webp' | 'image/jpeg';
    quality: QualityAssessmentResult;
    autoDetect: boolean;
    queryNote?: string;
  }) => {
    setErrorBanner('');
    setStatusBanner('');
    setRetryScanParams(null);
    setCropSuggestion(null);
    setCropMismatch(null);
    setIdentifyError('');
    setLatestResult(null);
    setLiveCameraOpen(false);
    setCameraSource('device_camera_live');
    setImageDataUrl(captured.dataUrl);
    setCompressedBytes(captured.byteSize);
    setCompressedFormat(captured.mimeType === 'image/jpeg' ? 'JPEG' : 'WebP');
    setQuality(captured.quality);
    if (captured.queryNote) {
      setNotes(captured.queryNote);
    }

    if (captured.quality.ok) {
      await executeScanSubmission({
        dataUrl: captured.dataUrl,
        qualityResult: captured.quality,
        source: 'device_camera_live',
        notesOverride: captured.queryNote,
      });
    } else {
      void runAutoCropIdentification(captured.dataUrl);
    }
  };

  // Voice-First Field Notes toggle (Google audio transcription)
  const handleToggleVoiceNote = async () => {
    setVoiceHint('');
    if (voiceRecording) {
      setVoiceRecording(false);
      if (recorderRef.current) {
        setVoiceBusy(true);
        try {
          const { base64, mimeType } = await recorderRef.current.stop();
          recorderRef.current = null;
          const activeLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === lang);
          const res = await apiFetch('/api/v1/audio/transcribe', {
            method: 'POST',
            body: JSON.stringify({
              audioBase64: base64,
              mimeType,
              languageHint: `${activeLangObj?.label || 'English'} agricultural field note`,
            }),
          });
          if (res?.transcript) {
            setNotes((prev) => (prev.trim() ? `${prev.trim()} ${res.transcript.trim()}` : res.transcript.trim()));
            setVoiceHint('Voice note added.');
          } else {
            setVoiceHint('No clear speech detected. Tap Speak and try again.');
          }
        } catch (err: any) {
          setVoiceHint(sanitizeClientError(err, 'Could not transcribe audio right now.'));
        } finally {
          setVoiceBusy(false);
        }
      }
      return;
    }

    try {
      recorderRef.current = await startAudioNoteRecorder();
      setVoiceRecording(true);
      setVoiceHint('Listening... Tap Stop when finished speaking.');
    } catch (err: any) {
      setVoiceRecording(false);
      setVoiceHint(err?.message || 'Microphone unavailable or permission denied.');
    }
  };

  const handleSubmitExpertCase = async (obs: any) => {
    try {
      const stage3 = obs?.fusionBreakdown?.stage3VisualAssessment;
      await apiFetch('/api/v1/expert-cases', {
        method: 'POST',
        body: JSON.stringify({
          observationId: obs.id,
          plotId: obs.plotId,
          crop: obs.crop,
          growthStage: obs.growthStage,
          region: 'Field Observation',
          visibleSymptoms: `${stage3?.detectedProblemName || obs.visualCondition} (confidence ${Math.round((obs.confidence || 0) * 100)}%). ${obs.uncertaintyReason || ''} ${obs.notes || ''}`,
          environmentalInfo: obs.environmentalContext,
          aiSummary: obs.fusionBreakdown,
          imageDataUrl: obs.imageDataUrl,
          urgency: obs.visualCondition === 'healthy' ? 'low' : 'medium',
        }),
      });
      setStatusBanner('Submitted to Agronomist Review Queue. Status: Awaiting review.');
      await onRefreshData();
    } catch (err: any) {
      setErrorBanner(sanitizeClientError(err, 'Could not submit expert case.'));
    }
  };

  const handleQuickFollowUp = async (obs: any) => {
    const due = new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 10);
    const problemLabel = obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName || obs.visualCondition;
    try {
      await apiFetch('/api/v1/follow-ups', {
        method: 'POST',
        body: JSON.stringify({
          observationId: obs.id,
          plotId: obs.plotId,
          title: `Re-inspect ${obs.crop} (${problemLabel})`,
          dueDate: due,
          reminderType: 'reinspect_cluster',
          notes: '48-hour follow-up check created from crop health scan.',
        }),
      });
      setStatusBanner(`48-hour follow-up scheduled for ${due}. Visit Guide to export (.ics) to your phone calendar.`);
      await onRefreshData();
    } catch (err: any) {
      setErrorBanner(sanitizeClientError(err, 'Could not create follow-up.'));
    }
  };

  const handleSaveScanToPlot = async (obs: any, plotId: number) => {
    if (!obs?.id || !plotId) return;
    try {
      const res = await assignObservationToPlot(Number(obs.id), Number(plotId));
      const updated = res?.observation;
      if (updated) {
        setLatestResult((prev: any) => (prev?.id === obs.id ? { ...prev, ...updated } : prev));
      }
      setSelectedPlotId(String(plotId));
      const matchedPlot = plots.find((p) => Number(p.id) === Number(plotId));
      setStatusBanner(
        matchedPlot
          ? `Scan saved to plot ${matchedPlot.name}.`
          : 'Scan linked to selected plot.'
      );
      await onRefreshData();
    } catch (err: any) {
      setErrorBanner(sanitizeClientError(err, 'Could not link scan to plot.'));
    }
  };

  const stopTtsPlayback = useCallback(() => {
    ttsRequestIdRef.current += 1;
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.stop();
      } catch {
        // Ignore audio cleanup errors
      }
      ttsAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis cleanup errors
      }
    }
    ttsUtteranceRef.current = null;
    ttsModeRef.current = null;
    setTtsLoading(false);
    setTtsState('idle');
    setTtsObsId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopTtsPlayback();
    };
  }, [stopTtsPlayback]);

  const handleToggleAutoSpeak = () => {
    setAutoSpeakEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bloomguard_autospeak_v1', String(next));
      } catch {
        // Ignore storage error
      }
      if (!next && ttsState !== 'idle') {
        stopTtsPlayback();
      }
      return next;
    });
  };

  const handleSpeakGuidance = useCallback(
    async (obs: any, targetLang: Language, opts?: { autoTriggered?: boolean; forceRestart?: boolean }) => {
      if (!obs) return;

      if (!opts?.forceRestart && ttsObsId === obs.id && ttsState === 'playing') {
        if (ttsModeRef.current === 'audio' && ttsAudioRef.current) {
          ttsAudioRef.current.pause();
          setTtsState('paused');
          return;
        }
        if (ttsModeRef.current === 'speech' && typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
          if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
            window.speechSynthesis.pause();
            setTtsState('paused');
            return;
          }
        }
      }

      if (!opts?.forceRestart && ttsObsId === obs.id && ttsState === 'paused') {
        if (ttsModeRef.current === 'audio' && ttsAudioRef.current) {
          try {
            await ttsAudioRef.current.resume();
            setTtsState('playing');
            return;
          } catch {
            // Fall through to replay cleanly if resume fails
          }
        }
        if (ttsModeRef.current === 'speech' && typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
            setTtsState('playing');
            return;
          }
        }
      }

      const steps = obs?.safeNextSteps;
      const fb = obs?.fusionBreakdown;
      const structDoc = fb?.structuredScan;
      const stage3Info = fb?.stage3VisualAssessment;
      const problemName =
        structDoc?.pestAndDiseaseGuidance?.identifiedIssues?.[0] ||
        stage3Info?.detectedProblemName ||
        String(obs.visualCondition || '').replace(/_/g, ' ');
      const confPct = Math.round((obs.confidence || 0) * 100);
      const sevLabel = stage3Info?.severityLevel ? `${stage3Info.severityLevel} severity` : '';
      const actionsEn = [
        ...(structDoc?.treatmentPlan?.immediateActions || []),
        ...(structDoc?.treatmentPlan?.organicRemedies || []).slice(0, 1),
        stage3Info?.immediateAction,
        stage3Info?.organicOption,
        ...(steps?.culturalOrganicEn || steps?.immediateInspectionEn || []),
      ]
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      const uniqueActionsEn = Array.from(new Set(actionsEn)).slice(0, 2);

      const isAutoDetectedCrop = Boolean(fb?.detectedCropDetails?.autoDetected);
      const explanationEn =
        [
          structDoc?.plantDoctorExplanation?.visibleSymptoms,
          structDoc?.plantDoctorExplanation?.rootCausePlain,
        ]
          .filter(Boolean)
          .join(' ') ||
        fb?.plainExplanationEn ||
        stage3Info?.visualSymptomsSeen ||
        obs.uncertaintyReason ||
        '';
      const timelineNoteEn = structDoc?.recoveryTimeline?.expectedRecoveryDays
        ? `Expected recovery: ${structDoc.recoveryTimeline.expectedRecoveryDays}. ${structDoc.recoveryTimeline.beforeAfterScanGuidance || ''}`.trim()
        : '';
      const rawSourceText = [
        obs.crop
          ? isAutoDetectedCrop
            ? `${t(lang, 'detectedCropLabel')}: ${obs.crop}. ${problemName}`
            : `${obs.crop}: ${problemName}`
          : problemName,
        confPct > 0 ? `${confPct}% match${sevLabel ? `, ${sevLabel}` : ''}.` : '',
        explanationEn,
        uniqueActionsEn.join(' '),
        timelineNoteEn,
      ]
        .filter(Boolean)
        .join(' ')
        .trim();

      if (!rawSourceText) return;

      const offlineLocalizedText = buildOfflineLocalizedSpeechFallback({
        language: targetLang,
        crop: obs.crop || 'Crop',
        problemName,
        visualCondition: obs.visualCondition || 'uncertain',
        confidencePct: confPct,
        autoDetected: isAutoDetectedCrop,
        explanationEn,
        explanationKn: fb?.plainExplanationKn,
        actionsEn: uniqueActionsEn,
        actionsKn: steps?.culturalOrganicKn || steps?.immediateInspectionKn || [],
      });

      stopTtsPlayback();
      lastSpokenObsRef.current = obs;
      const primedAudio = opts?.autoTriggered ? null : primeAudioElement();
      const requestId = ttsRequestIdRef.current;
      setTtsLoading(true);
      if (!opts?.autoTriggered) {
        setErrorBanner('');
      }

      const speakWithBrowserSpeech = async (spokenText: string) => {
        if (requestId !== ttsRequestIdRef.current) return;
        if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
          throw new Error('Speech synthesis is unavailable in this browser.');
        }
        const voices = await getVoicesAsync();
        if (requestId !== ttsRequestIdRef.current) return;

        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(spokenText);
        const locale = SPEECH_LOCALE_MAP[targetLang] || 'en-IN';
        utterance.lang = locale;
        utterance.rate = 0.95;
        const matchedVoice = pickBestVoice(voices, targetLang);
        if (!matchedVoice && voices.length > 0 && targetLang !== 'en') {
          throw new Error(
            `No offline browser voice installed for ${targetLang.toUpperCase()}. Please connect to internet for studio voice playback.`
          );
        }
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
        utterance.onend = () => {
          if (ttsUtteranceRef.current === utterance) {
            ttsUtteranceRef.current = null;
            ttsModeRef.current = null;
            setTtsState('idle');
            setTtsObsId(null);
          }
        };
        utterance.onerror = () => {
          if (ttsUtteranceRef.current === utterance) {
            ttsUtteranceRef.current = null;
            ttsModeRef.current = null;
            setTtsState('idle');
            setTtsObsId(null);
          }
        };
        ttsUtteranceRef.current = utterance;
        ttsModeRef.current = 'speech';
        setTtsObsId(obs.id);
        setTtsState('playing');
        window.speechSynthesis.speak(utterance);
      };

      try {
        const res = await apiFetch('/api/v1/audio/tts', {
          method: 'POST',
          body: JSON.stringify({
            text: rawSourceText.slice(0, 1000),
            language: targetLang,
          }),
        });
        if (requestId !== ttsRequestIdRef.current) return;
        if (res?.base64Audio) {
          try {
            const audioCtrl = await playBase64AudioWithControls(res.base64Audio, res.mimeType, primedAudio);
            if (requestId !== ttsRequestIdRef.current) {
              audioCtrl.stop();
              return;
            }
            ttsAudioRef.current = audioCtrl;
            ttsModeRef.current = 'audio';
            setTtsObsId(obs.id);
            setTtsState('playing');
            const clearIfCurrent = () => {
              if (ttsAudioRef.current === audioCtrl) {
                ttsAudioRef.current = null;
                ttsModeRef.current = null;
                setTtsState('idle');
                setTtsObsId(null);
              }
            };
            audioCtrl.onEnded(clearIfCurrent);
            audioCtrl.onError(clearIfCurrent);
          } catch (playErr: any) {
            if (opts?.autoTriggered && playErr?.name === 'NotAllowedError') {
              stopTtsPlayback();
              return;
            }
            throw playErr;
          }
        } else {
          const translatedOrFallback =
            res?.text && res.text.trim() !== rawSourceText.slice(0, 1000).trim()
              ? res.text
              : offlineLocalizedText;
          await speakWithBrowserSpeech(translatedOrFallback);
        }
      } catch {
        if (requestId !== ttsRequestIdRef.current) return;
        try {
          await speakWithBrowserSpeech(offlineLocalizedText);
        } catch (err: any) {
          stopTtsPlayback();
          if (!opts?.autoTriggered) {
            setErrorBanner(`Voice guidance unavailable: ${err?.message || 'Speech unavailable'}`);
          }
        }
      } finally {
        if (requestId === ttsRequestIdRef.current) {
          setTtsLoading(false);
        }
      }
    },
    [stopTtsPlayback, ttsObsId, ttsState]
  );

  // When user changes the app language, switch spoken guidance immediately to the new language
  useEffect(() => {
    if (prevLangRef.current === lang) return;
    prevLangRef.current = lang;
    const activeTargetObs =
      (ttsObsId
        ? observations.find((o) => o.id === ttsObsId) ||
          (latestResult?.id === ttsObsId ? latestResult : null) ||
          (lastSpokenObsRef.current?.id === ttsObsId ? lastSpokenObsRef.current : null)
        : null) || latestResult;
    const wasActive = ttsState !== 'idle';
    stopTtsPlayback();
    if (activeTargetObs && (wasActive || autoSpeakEnabled)) {
      void handleSpeakGuidance(activeTargetObs, lang, {
        autoTriggered: true,
        forceRestart: true,
      });
    }
  }, [lang, autoSpeakEnabled, latestResult, observations, ttsObsId, ttsState, stopTtsPlayback, handleSpeakGuidance]);

  const handleClearSelectedVideo = useCallback(() => {
    setVideoAnalysis(null);
    setVideoFileName('');
    setVideoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    if (videoInputRef.current) videoInputRef.current.value = '';
  }, []);

  const handleVideoAnalyze = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rawMime = String(file.type || 'video/mp4').split(';')[0].trim().toLowerCase();
    if (rawMime !== 'video/mp4' && rawMime !== 'video/webm') {
      setErrorBanner('Please select an MP4 or WebM video clip.');
      if (videoInputRef.current) videoInputRef.current.value = '';
      return;
    }
    if (file.size > 12_000_000) {
      setErrorBanner('Please select a short field video clip under 12 MB.');
      if (videoInputRef.current) videoInputRef.current.value = '';
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const measuredDurationSec = await new Promise<number | undefined>((resolve) => {
      const vid = document.createElement('video');
      vid.preload = 'metadata';
      const done = (val: number | undefined) => {
        vid.onloadedmetadata = null;
        vid.onerror = null;
        resolve(val);
      };
      vid.onloadedmetadata = () => {
        const d = Number(vid.duration);
        done(Number.isFinite(d) && d > 0 ? Number(d.toFixed(1)) : undefined);
      };
      vid.onerror = () => done(undefined);
      vid.src = previewUrl;
    });

    if (measuredDurationSec !== undefined && measuredDurationSec > 45) {
      URL.revokeObjectURL(previewUrl);
      setErrorBanner('Field video clip must be 45 seconds or shorter.');
      if (videoInputRef.current) videoInputRef.current.value = '';
      return;
    }

    setVideoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return previewUrl;
    });
    setVideoFileName(file.name);
    setVideoBusy(true);
    setErrorBanner('');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = () => reject(new Error('Failed to read video file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch('/api/v1/media/analyze-video', {
        method: 'POST',
        body: JSON.stringify({
          videoBase64: base64,
          mimeType: rawMime,
          durationSec: measuredDurationSec,
          crop: manualCropName || detectedOrLastCrop || 'Field Crop',
          language: lang,
        }),
      });
      setVideoAnalysis(res);
    } catch (err: any) {
      setErrorBanner(sanitizeClientError(err, 'Video check could not be completed right now.'));
    } finally {
      setVideoBusy(false);
    }
  };

  const visibleRecentObservations = useMemo(
    () =>
      observations
        .filter((o) => !deletedScanIds.includes(o.id) && !isInvalidPlantScan(o))
        .slice(0, 5),
    [observations, deletedScanIds]
  );

  const handleDeleteScan = useCallback(
    async (id: number) => {
      setDeletingScan(true);
      setErrorBanner('');
      setDeletedScanIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      if (latestResult?.id === id) setLatestResult(null);
      if (ttsObsId === id) stopTtsPlayback();
      setConfirmDeleteScanId(null);
      try {
        await deleteObservation(id);
        setStatusBanner(`Scan #${id} deleted.`);
        await onRefreshData();
      } catch (err: any) {
        setDeletedScanIds((prev) => prev.filter((item) => item !== id));
        setErrorBanner(err?.message || 'Could not delete scan.');
      } finally {
        setDeletingScan(false);
      }
    },
    [latestResult, ttsObsId, stopTtsPlayback, onRefreshData]
  );

  const handleDeleteAllScans = useCallback(async () => {
    setDeletingAllScans(true);
    setErrorBanner('');
    try {
      await deleteAllObservations();
      stopTtsPlayback();
      setLatestResult(null);
      setDeletedScanIds([]);
      setConfirmDeleteAllScans(false);
      setStatusBanner('All saved scans deleted.');
      await onRefreshData();
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not delete all scans.');
    } finally {
      setDeletingAllScans(false);
    }
  }, [stopTtsPlayback, onRefreshData]);

  const handleObservationFeedback = useCallback(
    async (obsId: number, rating: 'accurate' | 'partially_right' | 'wrong') => {
      setFeedbackBusyId(obsId);
      setErrorBanner('');
      try {
        const res = await submitObservationFeedback(obsId, rating);
        setFeedbackByObsId((prev) => ({ ...prev, [obsId]: rating }));
        if (latestResult?.id === obsId && res?.observation) {
          setLatestResult(res.observation);
        }
        setStatusBanner(
          rating === 'wrong'
            ? 'Feedback saved — flagged for agronomist review.'
            : 'Thank you — feedback recorded.'
        );
        void onRefreshData();
      } catch (err: any) {
        setErrorBanner(err?.message || 'Could not save feedback.');
      } finally {
        setFeedbackBusyId(null);
      }
    },
    [latestResult, onRefreshData]
  );

  const activeLatestResult =
    latestResult && !deletedScanIds.includes(latestResult.id) ? latestResult : null;
  const displayObs = activeLatestResult || visibleRecentObservations[0] || null;
  const bbox = displayObs?.boundingRegion;
  const stage3 = displayObs?.fusionBreakdown?.stage3VisualAssessment;
  const weatherAdvisory = displayObs?.fusionBreakdown?.weatherAdvisory;
  const detectedProblemName =
    stage3?.detectedProblemName ||
    String(displayObs?.visualCondition || 'uncertain').replace(/_/g, ' ');
  const evidenceObservations: string[] = stage3?.evidenceObservations || [];
  const differentialDiagnoses: Array<{
    conditionName: string;
    category: string;
    probabilityPct: number;
    distinguishingFeature: string;
  }> = useMemo(() => {
    if (Array.isArray(stage3?.differentialDiagnoses) && stage3.differentialDiagnoses.length > 0) {
      return stage3.differentialDiagnoses;
    }
    if (!displayObs) return [];
    const primaryPct = Math.round((displayObs.confidence || 0) * 100);
    if (primaryPct <= 0) return [];
    const list = [
      {
        conditionName: detectedProblemName,
        category: String(stage3?.problemCategory || displayObs.visualCondition || 'primary').replace(/_/g, ' '),
        probabilityPct: primaryPct,
        distinguishingFeature: evidenceObservations[0] || 'Primary symptom visual match.',
      },
    ];
    if (primaryPct < 96 && displayObs.visualCondition !== 'healthy') {
      list.push({
        conditionName: 'Early Nutrient or Moisture Stress',
        category: 'abiotic_stress',
        probabilityPct: Math.max(2, 100 - primaryPct),
        distinguishingFeature: 'Check soil drainage and older vs. younger leaf yellowing.',
      });
    }
    return list;
  }, [displayObs, stage3, detectedProblemName, evidenceObservations]);

  const severityMeta = formatSeverityLabel(lang, stage3?.severityLevel);
  const economicThresholdText =
    stage3?.economicThreshold ||
    displayObs?.safeNextSteps?.economicThresholdEn ||
    'Action needed if >10% of buds or lower leaves show active spots across 5 scouted plants.';

  // Matching plant/plot historical scans for Progression Comparison
  const priorPlantScans = useMemo(() => {
    if (!displayObs || isInvalidPlantScan(displayObs)) return [];
    return observations
      .filter((o) => {
        if (o.id === displayObs.id || isInvalidPlantScan(o)) return false;
        if (displayObs.plantId && o.plantId === displayObs.plantId) return true;
        if (displayObs.plotId && o.plotId === displayObs.plotId && o.crop === displayObs.crop) return true;
        return o.crop === displayObs.crop;
      })
      .slice(0, 6);
  }, [displayObs, observations]);

  const comparedPriorObs = useMemo(() => {
    if (priorPlantScans.length === 0) return null;
    if (compareObsId) {
      return priorPlantScans.find((o) => o.id === compareObsId) || priorPlantScans[0];
    }
    return priorPlantScans[0];
  }, [priorPlantScans, compareObsId]);

  const progressionStatus = useMemo(() => {
    if (!displayObs || !comparedPriorObs) return null;
    const currRank = normalizeSeverityRank(displayObs?.fusionBreakdown?.stage3VisualAssessment?.severityLevel);
    const prevRank = normalizeSeverityRank(comparedPriorObs?.fusionBreakdown?.stage3VisualAssessment?.severityLevel);
    const currHealthy = displayObs.visualCondition === 'healthy';
    const prevHealthy = comparedPriorObs.visualCondition === 'healthy';
    if (currHealthy && !prevHealthy) return { label: 'Recovered / Improving', badge: 'bg-emerald-100 text-emerald-950 border-emerald-300' };
    if (currRank < prevRank) return { label: 'Improving', badge: 'bg-emerald-100 text-emerald-950 border-emerald-300' };
    if (currRank > prevRank || (!currHealthy && prevHealthy)) return { label: 'Worsening / Spreading', badge: 'bg-rose-100 text-rose-950 border-rose-300' };
    return { label: 'Stable / Unchanged', badge: 'bg-amber-100 text-amber-950 border-amber-300' };
  }, [displayObs, comparedPriorObs]);

  const [showFullReport, setShowFullReport] = useState<boolean>(false);
  const [showDeepFindings, setShowDeepFindings] = useState<boolean>(false);
  const [mobileDiagTab, setMobileDiagTab] = useState<'overview' | 'care' | 'history'>('overview');
  const [careCheckedMap, setCareCheckedMap] = useState<Record<string, boolean>>({});
  const [similarSearchBusy, setSimilarSearchBusy] = useState<boolean>(false);
  const [similarSearchError, setSimilarSearchError] = useState<string>('');
  const [similarMatchesObsId, setSimilarMatchesObsId] = useState<number | null>(null);
  const [similarMatches, setSimilarMatches] = useState<
    Array<{
      id: string;
      sourceType: 'knowledge_article' | 'crop_profile' | 'past_observation';
      title: string;
      subtitle: string;
      snippet: string;
      crop?: string;
      similarityScore: number;
      similarityPct: number;
      url?: string;
      observationId?: number;
      imageDataUrl?: string;
      createdAt?: string;
    }>
  >([]);

  useEffect(() => {
    setCareCheckedMap({});
    setShowInlineCropOverride(false);
    setShowDeepFindings(false);
    setMobileDiagTab('overview');
    setSimilarSearchError('');
    setSimilarMatches([]);
    setSimilarMatchesObsId(null);
  }, [displayObs?.id]);

  const handleFindSimilarCases = useCallback(
    async (obs: any) => {
      if (!obs) return;
      setSimilarSearchBusy(true);
      setSimilarSearchError('');
      try {
        const queryText = [
          obs.crop,
          detectedProblemName,
          obs.fusionBreakdown?.plainExplanationEn || obs.uncertaintyReason,
        ]
          .filter(Boolean)
          .join(' — ');
        const res = await apiFetch('/api/v1/search/semantic', {
          method: 'POST',
          body: JSON.stringify({
            queryText: queryText || undefined,
            imageDataUrl: obs.imageDataUrl || undefined,
            excludeObservationId: obs.id,
            scope: 'all',
            limit: 5,
          }),
        });
        setSimilarMatches(Array.isArray(res.matches) ? res.matches : []);
        setSimilarMatchesObsId(obs.id);
      } catch (err: any) {
        setSimilarMatches([]);
        setSimilarMatchesObsId(obs.id);
        setSimilarSearchError(sanitizeClientError(err, 'Could not match similar cases right now.'));
      } finally {
        setSimilarSearchBusy(false);
      }
    },
    [detectedProblemName]
  );

  const instantVerdict = useMemo(() => {
    if (!displayObs) return null;
    const confPct = Math.round((displayObs.confidence || 0) * 100);
    const isBlurry = Boolean(
      stage3?.isBlurryOrUnclear ||
        displayObs?.fusionBreakdown?.stage1Quality?.ok === false ||
        displayObs?.modelVersion === 'quality-gate-rejected'
    );
    const isHealthy = !isBlurry && displayObs.visualCondition === 'healthy';
    const sevStr = String(stage3?.severityLevel || '').toLowerCase();
    const isCritical = !isBlurry && !isHealthy && (sevStr === 'critical' || sevStr === 'severe');

    const statusBadge = isBlurry
      ? { label: t(lang, 'statusRetake'), cls: 'bg-[#9F1239] text-white', border: 'border-rose-300' }
      : isHealthy
        ? { label: t(lang, 'statusHealthy'), cls: 'bg-[#166534] text-white', border: 'border-emerald-300' }
        : isCritical
          ? { label: t(lang, 'statusCritical'), cls: 'bg-[#9F1239] text-white', border: 'border-rose-300' }
          : { label: t(lang, 'statusEarlyStress'), cls: 'bg-[#92400E] text-white', border: 'border-amber-300' };

    const affectedArea = stage3?.affectedAreaEstimate ? ` (${stage3.affectedAreaEstimate})` : '';
    const metricLine = isBlurry
      ? displayObs?.fusionBreakdown?.stage1Quality?.retakeInstructions ||
        'Photo too blurry to give an accurate reading—move 15 cm closer and tap to focus.'
      : isHealthy
        ? `${confPct}% Match · Healthy Tissue${affectedArea}`
        : `${confPct}% Match · ${severityMeta.label} Severity${affectedArea}`;

    const visualProofText =
      stage3?.visualSymptomsSeen ||
      evidenceObservations[0] ||
      (lang === 'kn' ? displayObs.fusionBreakdown?.plainExplanationKn : displayObs.fusionBreakdown?.plainExplanationLocal) ||
      displayObs.fusionBreakdown?.plainExplanationEn ||
      displayObs.uncertaintyReason ||
      '';

    const culturalList: string[] =
      (lang === 'kn'
        ? displayObs.safeNextSteps?.culturalOrganicKn || displayObs.safeNextSteps?.immediateInspectionKn
        : displayObs.safeNextSteps?.culturalOrganicEn || displayObs.safeNextSteps?.immediateInspectionEn) || [];

    const cg = displayObs.safeNextSteps?.chemicalControlGuardrails || stage3?.chemicalControlGuardrails;
    const rawBullets = isBlurry
      ? [
          displayObs?.fusionBreakdown?.stage1Quality?.retakeInstructions ||
            'Move 15 cm closer to the affected leaf or bud and tap the screen to lock focus.',
          'Step into bright, diffused daylight so spots and leaf edges show clearly.',
        ]
      : [
          stage3?.immediateAction || culturalList[0],
          stage3?.organicOption || culturalList[1],
          stage3?.chemicalOption ||
            (displayObs.visualCondition !== 'healthy' && cg?.activeIngredientClass
              ? `${cg.activeIngredientClass} (${cg.preHarvestInterval || 'Check PHI'})`
              : ''),
        ];

    const todayBullets: string[] = [];
    for (const item of rawBullets) {
      const clean = String(item || '').trim();
      if (clean && !todayBullets.some((b) => b.toLowerCase() === clean.toLowerCase())) {
        todayBullets.push(clean);
      }
      if (todayBullets.length >= 3) break;
    }

    const secondOption = differentialDiagnoses[1] || null;
    const primaryName = detectedProblemName || String(displayObs.visualCondition || 'Crop stress').replace(/_/g, ' ');
    const differentialComparison =
      confPct < 85 && secondOption
        ? `Looks like ${primaryName}, or possibly ${secondOption.conditionName} (${secondOption.probabilityPct}%) — ${secondOption.distinguishingFeature}`
        : secondOption
          ? `Strong primary match (${confPct}%). Secondary check: rule out ${secondOption.conditionName} (${secondOption.distinguishingFeature}).`
          : isHealthy
            ? 'Clear visual match — no overlapping pathogen patterns detected.'
            : 'Single primary visual pattern detected; submit to Expert Desk if symptoms spread.';

    const pathogenPred = displayObs?.fusionBreakdown?.plantdocPathogenPrediction || null;
    const rawCueCandidates = [
      stage3?.visualSymptomsSeen,
      ...evidenceObservations,
      pathogenPred?.topPathogen?.earliestIndicators
        ? `Pathogen match cue (${pathogenPred.topPathogen.diseaseName}): ${pathogenPred.topPathogen.earliestIndicators}`
        : '',
      bbox?.label ? `Highlighted lesion zone: ${bbox.label}` : '',
    ];
    const visualCueBullets: string[] = [];
    for (const cue of rawCueCandidates) {
      const clean = String(cue || '').trim();
      if (clean && !visualCueBullets.some((x) => x.toLowerCase() === clean.toLowerCase())) {
        visualCueBullets.push(clean);
      }
      if (visualCueBullets.length >= 3) break;
    }

    return {
      confPct,
      isBlurry,
      isHealthy,
      statusBadge,
      metricLine,
      visualProofText,
      visualCueBullets,
      pathogenPred,
      todayBullets,
      secondOption,
      differentialComparison,
      undersideNeeded: Boolean(stage3?.undersideShotNeeded),
    };
  }, [displayObs, stage3, severityMeta.label, evidenceObservations, lang, differentialDiagnoses, detectedProblemName, bbox]);

  const activeCg = displayObs?.safeNextSteps?.chemicalControlGuardrails || stage3?.chemicalControlGuardrails;
  const [
    trProblemName,
    trMetricLine,
    trVisualProof,
    trBboxLabel,
    trBullet0,
    trBullet1,
    trBullet2,
    trCue0,
    trCue1,
    trCue2,
    trDiffComp,
    trSprayMsg,
    trHeatMsg,
    trEconThresh,
    trStatusBanner,
    trErrorBanner,
    trVoiceHint,
    trCropSugCue,
    trVideoAnalysis,
    trAngle0,
    trAngle1,
    trAngle2,
    trAngle3,
    trAlertTitle,
    trProgressionLabel,
    trSafetyDisc,
    trCgIngredient,
    trCgPhi,
    trCgDilution,
    trCgNote,
  ] = useTranslatedTexts(
    [
      detectedProblemName,
      instantVerdict?.metricLine,
      instantVerdict?.visualProofText,
      bbox?.label,
      instantVerdict?.todayBullets?.[0],
      instantVerdict?.todayBullets?.[1],
      instantVerdict?.todayBullets?.[2],
      instantVerdict?.visualCueBullets?.[0],
      instantVerdict?.visualCueBullets?.[1],
      instantVerdict?.visualCueBullets?.[2],
      instantVerdict?.differentialComparison,
      weatherAdvisory?.sprayWindowMessage,
      weatherAdvisory?.heatBlossomDropMessage,
      economicThresholdText,
      statusBanner,
      errorBanner,
      voiceHint,
      cropSuggestion?.visualCue,
      videoAnalysis?.analysis,
      ANGLE_CHECKLIST[0].en,
      ANGLE_CHECKLIST[1].en,
      ANGLE_CHECKLIST[2].en,
      ANGLE_CHECKLIST[3].en,
      liveWeatherAlerts[0]?.title,
      progressionStatus?.label,
      lang === 'kn'
        ? displayObs?.safeNextSteps?.safetyDisclaimerKn || displayObs?.safeNextSteps?.safetyDisclaimerEn
        : displayObs?.safeNextSteps?.safetyDisclaimerEn,
      activeCg?.activeIngredientClass,
      activeCg?.preHarvestInterval,
      activeCg?.dilutionPerLiterRule,
      activeCg?.safetyNote,
    ],
    lang
  );
  const trBullets = [trBullet0, trBullet1, trBullet2].filter(Boolean);
  const trCues = [trCue0, trCue1, trCue2].filter(Boolean);
  const trAngles = [trAngle0, trAngle1, trAngle2, trAngle3];
  const [trQualityGuidance, trIdentifyError, trCropMismatchBanner] = useTranslatedTexts(
    [
      lang === 'kn' ? quality?.guidanceKn || quality?.guidanceEn : quality?.guidanceEn,
      identifyError,
      cropMismatch && !isAutoCropMode
        ? `Detected ${cropMismatch.suggestedCrop}${cropMismatch.suggestedGrowthStage ? ` (${cropMismatch.suggestedGrowthStage.replace(/_/g, ' ')})` : ''}, currently set to ${activeCropName} (${growthStage.replace(/_/g, ' ')}).`
        : '',
    ],
    lang
  );

  const isLowConfidenceResult = Boolean(
    instantVerdict &&
      (instantVerdict.isBlurry ||
        instantVerdict.confPct < 55 ||
        stage3?.lowConfidenceFallback)
  );
  const activeStructuredScan: StructuredScanDiagnosis | null =
    displayObs?.fusionBreakdown?.structuredScan ||
    displayObs?.fusionBreakdown?.detectionReport?.structuredScan ||
    (displayObs?.id === latestResult?.id ? latestDetectionReport?.structuredScan : null) ||
    null;
  const activePesticideLinks: PesticideLink[] = (() => {
    const rawLinks =
      activeStructuredScan?.pesticideLinks ||
      displayObs?.fusionBreakdown?.stage3VisualAssessment?.pesticideLinks ||
      displayObs?.fusionBreakdown?.detectionReport?.pesticideLinks ||
      (displayObs?.id === latestResult?.id ? latestDetectionReport?.pesticideLinks : null) ||
      [];
    return Array.isArray(rawLinks)
      ? rawLinks.filter((l: any) => typeof l?.url === 'string' && /^https?:\/\//i.test(l.url.trim()))
      : [];
  })();
  const activeDisplayNameWithBotanical = (() => {
    const explicit =
      activeStructuredScan?.displayNameWithBotanical ||
      displayObs?.fusionBreakdown?.detectedCropDetails?.displayNameWithBotanical ||
      displayObs?.fusionBreakdown?.detectionReport?.displayNameWithBotanical ||
      (displayObs?.id === latestResult?.id ? latestDetectionReport?.displayNameWithBotanical : '');
    if (explicit) return explicit;
    const common = activeStructuredScan?.speciesCommon || displayObs?.crop || '';
    const sci =
      activeStructuredScan?.speciesScientific ||
      displayObs?.fusionBreakdown?.detectedCropDetails?.botanicalName ||
      displayObs?.fusionBreakdown?.detectionReport?.plantIdentification?.scientificName ||
      '';
    return formatDisplayNameWithBotanical(common, sci);
  })();
  const activeScanMode: ScanFocusMode =
    (displayObs?.id === latestResult?.id ? latestDetectionReport?.scanMode : undefined) ||
    (detectionMode === 'identify_flower'
      ? 'flower'
      : detectionMode === 'detect_disease'
        ? 'crop'
        : 'auto');
  const activeInputGate: InputGateSummary | null =
    displayObs?.fusionBreakdown?.inputGate ||
    displayObs?.fusionBreakdown?.detectionReport?.inputGate ||
    (displayObs?.id === latestResult?.id ? latestDetectionReport?.inputGate : null) ||
    null;
  const activeNutrientGuidance: NutrientFertilizerGuidance | null =
    displayObs?.safeNextSteps?.nutrientFertilizerGuidance ||
    stage3?.nutrientFertilizerGuidance ||
    displayObs?.fusionBreakdown?.detectionReport?.recommendedActions?.nutrientFertilizerGuidance ||
    (displayObs?.id === latestResult?.id ? latestDetectionReport?.recommendedActions?.nutrientFertilizerGuidance : null) ||
    null;
  const activePhenologyLabel =
    stage3?.phenologyStageLabel ||
    displayObs?.fusionBreakdown?.detectedCropDetails?.phenologyStageLabel ||
    formatPhenologyStageLabel(displayObs?.growthStage || growthStage);
  const activeDiagnosisCategory =
    activeStructuredScan?.statusCategory ||
    stage3?.diagnosisCategory ||
    displayObs?.fusionBreakdown?.detectionReport?.diseaseAssessment?.diagnosisCategory ||
    (instantVerdict?.isHealthy ? 'Healthy / Normal' : '');
  const activeFlowerDropRisk = (stage3?.flowerDropRiskLevel ||
    displayObs?.fusionBreakdown?.detectionReport?.diseaseAssessment?.flowerDropRiskLevel ||
    'none') as 'none' | 'low' | 'moderate' | 'high';
  const isNonPlantResult = Boolean(
    isInvalidPlantScan(displayObs) ||
      activeStructuredScan?.isValidPlant === false ||
      isInvalidPlantSubjectType(activeStructuredScan?.subjectType) ||
      isInvalidPlantSubjectType(activeInputGate?.subjectType) ||
      displayObs?.plantPart === 'non_plant' ||
      displayObs?.plantPart === 'unreadable'
  );
  const isInvalidPlantResult = Boolean(isNonPlantResult || instantVerdict?.isBlurry);
  const isNonFlowerRoute = Boolean(
    !isInvalidPlantResult &&
      ((activeScanMode === 'flower' && activeStructuredScan && !activeStructuredScan.isFlower) ||
        (activeInputGate && !activeInputGate.isFlowerTarget && activeInputGate.qualityPassed))
  );
  const activeEnvTempC =
    liveWeather?.current?.temperatureC ?? displayObs?.fusionBreakdown?.weatherSnapshot?.temperatureC ?? null;
  const activeEnvHumidity =
    liveWeather?.current?.relativeHumidity ?? displayObs?.fusionBreakdown?.weatherSnapshot?.relativeHumidity ?? null;
  const activeEnvSoilPct =
    liveWeather?.current?.soilMoisturePct ?? displayObs?.fusionBreakdown?.weatherSnapshot?.soilMoisturePct ?? null;
  const hasHeatDrynessFlag = Boolean(
    weatherAdvisory?.heatBlossomDrop48hRisk ||
      (typeof activeEnvTempC === 'number' && activeEnvTempC >= 34) ||
      (typeof activeEnvHumidity === 'number' && activeEnvHumidity < 40)
  );
  const currentObsFeedback = displayObs
    ? feedbackByObsId[displayObs.id] ||
      (displayObs?.fusionBreakdown?.farmerFeedback?.rating as
        | 'accurate'
        | 'partially_right'
        | 'wrong'
        | undefined)
    : undefined;

  const mobileCareItems = useMemo(() => {
    if (!displayObs || !instantVerdict) return [];
    const baseBullets = (trBullets.length > 0 ? trBullets : instantVerdict.todayBullets) || [];
    const items = baseBullets.map((text, idx) => ({
      id: `step-${idx}`,
      title: idx === 0 ? t(lang, 'priorityMoveToday') : `${t(lang, 'careChecklistTitle')} #${idx + 1}`,
      detail: text,
    }));
    if (items.length < 3 && !instantVerdict.isBlurry && observations.length > 0) {
      items.push({
        id: 'step-check-again',
        title: `${t(lang, 'followUp48h')} · ${displayObs.crop || ''}`.trim(),
        detail: t(lang, 'scanPromptHint'),
      });
    }
    return items;
  }, [displayObs, instantVerdict, trBullets, lang, observations.length]);

  const findingNotePoints = useMemo(() => {
    if (!instantVerdict) return [];
    const cuePool = (trCues.length > 0 ? trCues : instantVerdict.visualCueBullets) || [];
    const fallbackSentences = String(trVisualProof || instantVerdict.visualProofText || '')
      .split(/(?<=[.!?।])\s+|;\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 3);
    const sourcePoints = cuePool.length > 0 ? cuePool : fallbackSentences;
    const deduped: string[] = [];
    for (const raw of sourcePoints) {
      const clean = String(raw || '').trim();
      if (clean && !deduped.some((d) => d.toLowerCase() === clean.toLowerCase())) {
        deduped.push(clean);
      }
      if (deduped.length >= 3) break;
    }
    return deduped;
  }, [instantVerdict, trCues, trVisualProof]);

  const mobileCareDoneCount = mobileCareItems.filter((item) => Boolean(careCheckedMap[item.id])).length;

  const mobileDiagnosisSection = displayObs && instantVerdict ? (
    <section
      aria-label="Mobile and Tablet Diagnosis Report"
      className="lg:hidden space-y-4 pb-2"
    >
      {/* Contextual Detail Header */}
      <div className="rounded-2xl bg-[#F9FAF6] border border-[#C1C8C2]/70 px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label="Back to scan capture"
            onClick={() => {
              if (latestResult) {
                setLatestResult(null);
              } else {
                setLiveCameraOpen(true);
              }
            }}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full bg-[#F3F4F0] text-[#1A1C1A] hover:bg-[#E8E8E5] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex flex-col min-w-0">
            <h2 className="font-display text-base font-bold text-[#1A1C1A] truncate">
              {isInvalidPlantResult ? t(lang, 'invalidPlantTitle') : t(lang, 'scanDiagnosisTitle')}
            </h2>
            <span className="font-mono text-[11px] text-[#414943] tabular-nums truncate">
              {isInvalidPlantResult
                ? t(lang, 'invalidPlantNotCountedNote')
                : `${selectedPlot?.name || displayObs.crop || t(lang, 'quickScanLabel')} · ${String(displayObs.capturedAt || displayObs.createdAt || new Date().toISOString()).slice(0, 10)}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label={observations.length > 0 ? 'Scan another photo' : 'Open camera'}
            onClick={() => setLiveCameraOpen(true)}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full bg-[#F3F4F0] text-[#1A1C1A] hover:bg-[#E8E8E5] cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>
          {!isInvalidPlantResult && (
            <button
              type="button"
              aria-label="Print or save PDF report"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full bg-[#F3F4F0] text-[#1A1C1A] hover:bg-[#E8E8E5] cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Crisp Mobile Scan Result Card */}
      <ScanResultCard
        lang={lang}
        observation={displayObs}
        structuredScan={activeStructuredScan}
        pesticideLinks={activePesticideLinks}
        scanMode={activeScanMode}
        inputGate={activeInputGate}
        nutrientGuidance={activeNutrientGuidance}
        detectedProblemName={detectedProblemName}
        phenologyLabel={activePhenologyLabel}
        flowerDropRiskLevel={activeFlowerDropRisk}
        diagnosisCategory={activeDiagnosisCategory}
        visualObservations={
          activeStructuredScan?.observations?.length
            ? activeStructuredScan.observations
            : findingNotePoints.length > 0
              ? findingNotePoints
              : [trVisualProof || instantVerdict.visualProofText].filter(Boolean)
        }
        confidencePct={instantVerdict.confPct}
        isBlurry={instantVerdict.isBlurry}
        isHealthy={instantVerdict.isHealthy}
        ambientTempC={activeEnvTempC}
        ambientHumidityPct={activeEnvHumidity}
        soilMoisturePct={activeEnvSoilPct}
        plots={plots}
        submittingOverride={submitting}
        ttsLoading={ttsLoading}
        ttsState={ttsObsId === displayObs.id ? ttsState : 'idle'}
        onSpeakGuidance={() => void handleSpeakGuidance(displayObs, lang)}
        onRetakePhoto={() => setLiveCameraOpen(true)}
        onSwitchToFoliarScan={() => {
          setDetectionMode('detect_disease');
          if (displayObs?.imageDataUrl) {
            void executeScanSubmission({
              dataUrl: displayObs.imageDataUrl,
              qualityResult: quality,
              source: cameraSource,
              modeOverride: 'detect_disease',
            });
          }
        }}
        onSwitchScanMode={() => {
          const nextMode: DetectionMode =
            detectionMode === 'identify_flower' ? 'complete_analysis' : 'detect_disease';
          setDetectionMode(nextMode);
          if (displayObs?.imageDataUrl) {
            void executeScanSubmission({
              dataUrl: displayObs.imageDataUrl,
              qualityResult: quality,
              source: cameraSource,
              modeOverride: nextMode,
            });
          }
        }}
        onChangeCrop={(newCrop, newStage) => handleManualCropOverride(newCrop, newStage)}
        onSaveToPlot={(plotId) => handleSaveScanToPlot(displayObs, plotId)}
        onSetFollowUp={() => handleQuickFollowUp(displayObs)}
        onOpenWeatherTab={onOpenWeatherTab}
      />

      {!isInvalidPlantResult && (
        <>
          {isLowConfidenceResult && !instantVerdict.isBlurry && !isNonPlantResult && !isNonFlowerRoute && (
        <div className="rounded-2xl border border-[#ECCBC0] bg-[#F9ECE7] p-3.5 text-xs text-[#6B2614] space-y-2.5">
          <div className="font-semibold">
            {t(lang, 'lowConfBannerText')}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLiveCameraOpen(true)}
              className="btn-danger px-4"
            >
              {t(lang, 'retakeCamera')}
            </button>
            <button
              type="button"
              onClick={onOpenWeatherTab}
              className="btn-secondary px-4 border-[#ECCBC0] text-[#6B2614]"
            >
              {t(lang, 'weatherKvkCheckBtn')}
            </button>
          </div>
        </div>
      )}

      {/* 3 Segmented Tabs for Deep Findings, Full Checklist & Scan History */}
      <div
        role="tablist"
        aria-label={t(lang, 'scanDiagnosisTitle')}
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#EAE5D9]"
      >
        {(
          [
            { key: 'overview', label: t(lang, 'tabOverviewLabel') },
            { key: 'care', label: t(lang, 'tabCareFertilizerLabel') },
            { key: 'history', label: t(lang, 'tabHistoryLabel') },
          ] as const
        ).map((tab) => {
          const active = mobileDiagTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileDiagTab(tab.key)}
              className={`min-h-[44px] px-1.5 py-1.5 rounded-xl text-xs font-semibold leading-tight text-center smooth-transition cursor-pointer ${
                active
                  ? 'bg-[#FFFDF9] text-[#17271E] shadow-xs'
                  : 'text-[#5B6359] hover:text-[#17271E]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Panel 1: Deep Details & Feedback */}
      {mobileDiagTab === 'overview' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <article className="rounded-2xl bg-[#FFFDF9] border border-[#E4DFD3] shadow-2xs p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles className="w-4 h-4 text-[#143626] shrink-0" />
                <h4 className="font-display text-sm font-bold text-[#17271E]">{t(lang, 'diagVisualFindingsTitle')}</h4>
              </div>
              <button
                type="button"
                aria-expanded={showDeepFindings}
                onClick={() => setShowDeepFindings((v) => !v)}
                className="min-h-[38px] px-3 py-1 rounded-xl border border-[#E4DFD3] bg-[#F4F1EA] text-xs font-semibold text-[#143626] hover:bg-[#EAE5D9] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>{showDeepFindings ? t(lang, 'hideDeepDetailsBtn') : t(lang, 'viewDeepDetailsBtn')}</span>
                {showDeepFindings ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
              </button>
            </div>
            <p className="text-xs text-[#4C564D] leading-relaxed">
              {trVisualProof || instantVerdict.visualProofText}
            </p>
          </article>

          {showDeepFindings && (
            <div className="space-y-3">
              {(trVisualProof || instantVerdict.visualProofText) && (
                <div className="rounded-2xl bg-white border border-[#E2E4DC] p-3.5 text-xs text-[#414943] leading-relaxed">
                  {trVisualProof || instantVerdict.visualProofText}
                </div>
              )}

              {displayObs?.fusionBreakdown?.detectionReport && (
                <div className="rounded-2xl bg-white border border-[#E2E4DC] p-3.5 text-xs space-y-2.5">
                  {displayObs.fusionBreakdown.detectionReport.plantIdentification && (
                    <div>
                      <div className="text-[10px] font-mono uppercase text-[#515C54]">{t(lang, 'plantIdHeading')}</div>
                      <div className="font-bold text-[#1A1C1A]">
                        {displayObs.fusionBreakdown.detectionReport.plantIdentification.commonName}
                        {displayObs.fusionBreakdown.detectionReport.plantIdentification.scientificName ? (
                          <span className="italic font-normal text-[#414943]">
                            {' '}
                            ({displayObs.fusionBreakdown.detectionReport.plantIdentification.scientificName})
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )}
                  {displayObs.fusionBreakdown.detectionReport.flowerIdentification && (
                    <div className="pt-2 border-t border-[#ECEEE7]">
                      <div className="text-[10px] font-mono uppercase text-[#515C54]">
                        {t(lang, 'flowerClassHeading')} ·{' '}
                        {displayObs.fusionBreakdown.detectionReport.flowerIdentification.subjectClassificationLabel}
                      </div>
                      <div className="font-bold text-[#1A1C1A]">
                        {displayObs.fusionBreakdown.detectionReport.flowerIdentification.flowerName}
                      </div>
                    </div>
                  )}
                  {displayObs.fusionBreakdown.detectionReport.diseaseAssessment && (
                    <div className="pt-2 border-t border-[#ECEEE7]">
                      <div className="text-[10px] font-mono uppercase text-[#515C54]">{t(lang, 'diseaseAssessHeading')}</div>
                      <div className="font-bold text-[#1A1C1A]">
                        {displayObs.fusionBreakdown.detectionReport.diseaseAssessment.suspectedCondition}
                      </div>
                      <p className="text-[11px] text-[#414943] mt-0.5">
                        {displayObs.fusionBreakdown.detectionReport.diseaseAssessment.healthStatusLabel}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Differential & Safe Input Boundary */}
              <div className="rounded-2xl bg-white border border-[#E2E4DC] p-3.5 text-xs text-[#414943] space-y-2">
                <div>
                  <span className="font-semibold text-[#1A1C1A]">{t(lang, 'couldBeElseTitle')}: </span>
                  <span>{trDiffComp || instantVerdict.differentialComparison}</span>
                </div>
                <div className="flex items-start gap-1.5 pt-1 border-t border-[#ECEEE7] text-[11px]">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-800 shrink-0 mt-0.5" />
                  <span>{t(lang, 'safeInputNote')}</span>
                </div>
              </div>
            </div>
          )}

          {/* Compact Farmer Feedback */}
          <div className="rounded-2xl bg-white border border-[#E2E4DC] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#414943]">{t(lang, 'wasThisHelpfulLabel')}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'accurate', label: t(lang, 'feedbackAccurate'), icon: <ThumbsUp className="w-3.5 h-3.5" /> },
                  { key: 'wrong', label: t(lang, 'feedbackWrong'), icon: <ThumbsDown className="w-3.5 h-3.5" /> },
                ] as const
              ).map((opt) => {
                const active = currentObsFeedback === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={feedbackBusyId === displayObs.id}
                    onClick={() => void handleObservationFeedback(displayObs.id, opt.key)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      active
                        ? 'bg-[#002B1B] text-white border-[#002B1B]'
                        : 'bg-[#F3F4F0] text-[#1A1C1A] border-[#E2E4DC]'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab Panel 2: Care Plan (Interactive Checklist) */}
      {mobileDiagTab === 'care' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <h4 className="font-display text-base font-bold text-[#1A1C1A]">{t(lang, 'careChecklistTitle')}</h4>
            <span className="text-xs font-semibold text-[#002B1B] tabular-nums">
              {t(lang, 'careDoneCount', { done: mobileCareDoneCount, total: mobileCareItems.length })}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {mobileCareItems.map((item) => {
              const checked = Boolean(careCheckedMap[item.id]);
              return (
                <label
                  key={item.id}
                  className="rounded-xl bg-white border border-[#E2E4DC] shadow-xs p-3.5 flex items-start gap-3 cursor-pointer hover:bg-[#F3F4F0]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setCareCheckedMap((prev) => ({
                        ...prev,
                        [item.id]: e.target.checked,
                      }))
                    }
                    className="w-5 h-5 mt-0.5 rounded border-[#717973] text-[#002B1B] focus:ring-[#002B1B] shrink-0"
                  />
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span
                      className={`font-display text-sm font-semibold ${
                        checked ? 'line-through text-[#717973]' : 'text-[#1A1C1A]'
                      }`}
                    >
                      {item.title}
                    </span>
                    <span className="text-xs text-[#414943] leading-relaxed">{item.detail}</span>
                  </div>
                </label>
              );
            })}
          </div>

          {weatherAdvisory?.available && (
            <div className="rounded-xl border border-[#E2E4DC] bg-[#F3F4F0] p-3 text-xs text-[#414943]">
              <span className="font-semibold text-[#1A1C1A]">{t(lang, 'weatherWindowLabel')} </span>
              <span>{trSprayMsg || weatherAdvisory.sprayWindowMessage}</span>
            </div>
          )}

          {activeNutrientGuidance && (
            <div className="rounded-xl border border-[#BFD5C4] bg-[#F2F7F3] p-3.5 text-xs space-y-2">
              <div className="font-bold text-[#1B4332]">{activeNutrientGuidance.title}</div>
              <div className="flex flex-wrap gap-1.5">
                {activeNutrientGuidance.primaryNutrients.map((nut, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md bg-white border border-[#CFE0D4] text-[11px] font-semibold text-[#13261E]"
                  >
                    {nut}
                  </span>
                ))}
              </div>
              <p className="text-[#1A1C1A] leading-relaxed">{activeNutrientGuidance.recommendationEn}</p>
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                {activeNutrientGuidance.avoidExcessNote}
              </div>
              <div className="text-[11px] text-[#414943] space-y-1">
                <p>{activeNutrientGuidance.applicationTimingEn}</p>
                <p>{activeNutrientGuidance.soilTestCaveatEn}</p>
              </div>
              <button
                type="button"
                onClick={onOpenWeatherTab}
                className="text-[11px] font-semibold text-[#1B4332] underline cursor-pointer text-left"
              >
                {t(lang, 'openWeatherKvkAdvisories')}
              </button>
            </div>
          )}

          {activeCg && (
            <div className="rounded-xl border border-amber-200 bg-[#FFEDE3]/50 p-3 text-xs text-[#6E3900] space-y-1">
              <div className="font-semibold">
                {trCgIngredient || activeCg.activeIngredientClass} · {trCgPhi || activeCg.preHarvestInterval}
              </div>
              <div>{trCgDilution || activeCg.dilutionPerLiterRule}</div>
            </div>
          )}
        </div>
      )}

      {/* Tab Panel 3: History */}
      {mobileDiagTab === 'history' && (
        <div role="tabpanel" className="flex flex-col gap-2.5">
          <article className="rounded-xl bg-white border border-[#E2E4DC] shadow-xs p-3.5 flex items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="font-display text-sm font-bold text-[#1A1C1A] capitalize truncate">
                {trProblemName || detectedProblemName}
              </span>
              <span className="text-xs text-[#414943] tabular-nums">
                {String(displayObs.capturedAt || displayObs.createdAt || '').slice(0, 10)} ·{' '}
                {instantVerdict.confPct}%
              </span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#FFEDE3] text-[#6E3900] text-[11px] font-semibold shrink-0">
              {t(lang, 'latestBadge')}
            </span>
          </article>

          {priorPlantScans.map((p) => {
            const pName =
              p?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
              String(p.visualCondition || 'field_check').replace(/_/g, ' ');
            const pStruct = p?.fusionBreakdown?.structuredScan;
            const pSpeciesTitle =
              pStruct?.displayNameWithBotanical ||
              p?.fusionBreakdown?.detectedCropDetails?.displayNameWithBotanical ||
              formatDisplayNameWithBotanical(
                pStruct?.speciesCommon || p.crop,
                pStruct?.speciesScientific || p?.fusionBreakdown?.detectedCropDetails?.botanicalName
              );
            const pHealthy = String(p.visualCondition || '').toLowerCase() === 'healthy';
            const pConf = Math.round((p.confidence || 0) * 100);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setLatestResult(p)}
                className="w-full text-left rounded-xl bg-white border border-[#E2E4DC] shadow-xs p-3.5 flex items-center justify-between gap-2 hover:bg-[#F3F4F0] cursor-pointer"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-display text-sm font-semibold text-[#1A1C1A] capitalize truncate">
                    {pName}
                  </span>
                  <span className="text-xs text-[#414943] tabular-nums truncate">
                    {pSpeciesTitle} · {String(p.capturedAt || p.createdAt || '').slice(0, 10)} · {pConf}%
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    pHealthy
                      ? 'bg-[#CAECBC] text-[#1C3716]'
                      : 'bg-[#F3F4F0] text-[#414943]'
                  }`}
                >
                  {pHealthy ? t(lang, 'normalBadge') : t(lang, 'compareBadge')}
                </span>
              </button>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={similarSearchBusy}
              onClick={() => void handleFindSimilarCases(displayObs)}
              className="btn-soft px-3.5"
            >
              {similarSearchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Sparkles className="w-3.5 h-3.5 shrink-0" />}
              <span>{similarSearchBusy ? t(lang, 'matchingBtn') : t(lang, 'findSimilarCasesBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSubmitExpertCase(displayObs)}
              className="btn-secondary flex-1 px-3.5"
            >
              {t(lang, 'expertReviewBtn')}
            </button>
            {confirmDeleteScanId === displayObs.id ? (
              <button
                type="button"
                disabled={deletingScan}
                onClick={() => void handleDeleteScan(displayObs.id)}
                className="btn-danger px-3.5"
              >
                {deletingScan ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteScanId(displayObs.id)}
                className="btn-secondary border-rose-200 text-rose-800 px-3.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t(lang, 'deleteBtn')}</span>
              </button>
            )}
          </div>

          {(similarSearchError || (similarMatchesObsId === displayObs.id && similarMatches.length > 0)) && (
            <div className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE]/70 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 font-semibold text-[#1B4332]">
                <span>Similar Field Cases &amp; Guides</span>
                {similarSearchError && <span className="text-[#9A3412] font-normal">{similarSearchError}</span>}
              </div>
              {similarMatches.map((m) => {
                const matchedObs = m.observationId ? observations.find((o) => o.id === m.observationId) : null;
                const safeUri = safeExternalUrl(m.url);
                return (
                  <div key={m.id} className="rounded-lg border border-[#D3E0D4] bg-white p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#14241C] truncate">{m.title}</span>
                      <span className="font-mono font-bold text-[#1B4332] shrink-0">{m.similarityPct}%</span>
                    </div>
                    <p className="text-[11px] text-[#515C54] line-clamp-2">{m.snippet}</p>
                    {matchedObs ? (
                      <button
                        type="button"
                        onClick={() => {
                          setLatestResult(matchedObs);
                          setCompareObsId(matchedObs.id);
                        }}
                        className="text-[11px] font-semibold text-[#1B4332] underline cursor-pointer"
                      >
                        Inspect Scan #{matchedObs.id}
                      </button>
                    ) : safeUri ? (
                      <a
                        href={safeUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] underline"
                      >
                        Open Guide <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Secondary Expert Review Action */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void handleSubmitExpertCase(displayObs)}
          className="btn-secondary w-full"
        >
          <ShieldAlert className="w-4 h-4 text-[#143626] shrink-0" />
          <span>{t(lang, 'expertReviewBtn')}</span>
        </button>
      </div>
        </>
      )}
    </section>
  ) : null;

  const instantDeckSection = displayObs && instantVerdict ? (
    isInvalidPlantResult ? (
      <section
        aria-label={t(lang, 'invalidPlantTitle')}
        className="hidden lg:block rounded-2xl border border-amber-300 bg-amber-50/70 p-6 lg:p-7 space-y-5"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-amber-200 bg-[#EAECE6]">
            {displayObs.imageDataUrl ? (
              <img
                src={displayObs.imageDataUrl}
                alt={t(lang, 'invalidPlantTitle')}
                className="w-full h-64 object-cover"
              />
            ) : (
              <div className="w-full h-64 flex items-center justify-center text-amber-800">
                <AlertTriangle className="w-10 h-10" />
              </div>
            )}
            <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#92400E] text-white text-xs font-semibold">
              {t(lang, 'invalidPlantTitle')}
            </span>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 border border-amber-300 text-amber-900 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-bold text-[#17271E]">
                  {t(lang, 'invalidPlantTitle')}
                </h2>
                <p className="text-sm text-[#4C564D] leading-relaxed">
                  {t(lang, 'invalidPlantMessage')}
                </p>
                {(activeStructuredScan?.qualityNote || activeInputGate?.retakePrompt) && (
                  <p className="text-xs text-amber-950 font-medium">
                    {activeStructuredScan?.qualityNote || activeInputGate?.retakePrompt}
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-white/80 px-4 py-2.5 text-xs font-semibold text-amber-950">
              {t(lang, 'invalidPlantNotCountedNote')}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setLiveCameraOpen(true);
                  captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="btn-primary px-5 min-h-[46px] inline-flex items-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>{t(lang, 'retakePhotoShortBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary px-4 min-h-[46px] inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4" />
                <span>{t(lang, 'uploadCropImage')}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    ) : (
      <section
        aria-label="Direct Instant Diagnostic Result"
        className="hidden lg:block space-y-5 sm:space-y-6 rounded-2xl card-surface p-4 sm:p-6 lg:p-7"
      >
      <div className="hidden print:flex items-center justify-between border-b-2 border-[#13261E] pb-3">
        <div>
          <div className="text-base font-bold text-[#13261E]">
            {t(lang, 'printReportTitle')}
          </div>
          <div className="text-xs text-stone-600">
            {displayObs.crop} · #{displayObs.id}
          </div>
        </div>
        <div className="text-xs font-mono text-stone-600">
          {String(displayObs.capturedAt || displayObs.createdAt || new Date().toISOString()).slice(0, 10)}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEEE7] pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-stone-600 tabular-nums">
          <span className="font-semibold text-[#13261E]">Scan #{displayObs.id}</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-[#1B4332]">{displayObs.crop}</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{String(displayObs.growthStage || '').replace(/_/g, ' ')}</span>
          <span aria-hidden="true">·</span>
          <span>{formatFarmerScanMode(displayObs.modelVersion)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              disabled={ttsLoading}
              aria-pressed={ttsObsId === displayObs.id && ttsState === 'playing'}
              onClick={() => void handleSpeakGuidance(displayObs, lang)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                ttsObsId === displayObs.id && ttsState === 'playing'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
                  : ttsObsId === displayObs.id && ttsState === 'paused'
                    ? 'border-amber-500 bg-amber-50 text-amber-950 hover:bg-amber-100'
                    : 'border-[#D8DBD2] bg-white text-[#13261E] hover:bg-stone-50'
              }`}
            >
              {ttsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
              ) : ttsObsId === displayObs.id && ttsState === 'playing' ? (
                <Pause className="w-4 h-4 text-emerald-700" />
              ) : ttsObsId === displayObs.id && ttsState === 'paused' ? (
                <Play className="w-4 h-4 text-amber-700" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-700" />
              )}
              {ttsLoading
                ? t(lang, 'loadingBtn')
                : ttsObsId === displayObs.id && ttsState === 'playing'
                  ? t(lang, 'pauseBtn')
                  : ttsObsId === displayObs.id && ttsState === 'paused'
                    ? t(lang, 'resumeBtn')
                    : t(lang, 'listenBtn')}
            </button>
            {ttsObsId === displayObs.id && ttsState !== 'idle' && (
              <button
                type="button"
                onClick={stopTtsPlayback}
                title={t(lang, 'stopBtn')}
                aria-label={t(lang, 'stopBtn')}
                className="min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-xl border border-[#D8DBD2] bg-white text-stone-700 hover:bg-stone-100 inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            )}
            <button
              type="button"
              aria-pressed={autoSpeakEnabled}
              onClick={handleToggleAutoSpeak}
              className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                autoSpeakEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : 'border-[#D8DBD2] bg-white text-stone-600 hover:bg-stone-50'
              }`}
            >
              {autoSpeakEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-700" />
              ) : (
                <VolumeX className="w-4 h-4 text-stone-600" />
              )}
              <span className="hidden sm:inline">{autoSpeakEnabled ? t(lang, 'autoTellOn') : t(lang, 'autoTellOff')}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-secondary px-3.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4 text-[#143626]" />
            {t(lang, 'printReportBtn')}
          </button>
          <button
            type="button"
            onClick={() => void handleQuickFollowUp(displayObs)}
            className="btn-soft px-3.5 whitespace-nowrap shrink-0"
          >
            <Clock className="w-4 h-4" />
            {t(lang, 'followUp48h')}
          </button>
          <button
            type="button"
            disabled={similarSearchBusy}
            onClick={() => void handleFindSimilarCases(displayObs)}
            className="btn-soft px-3.5 whitespace-nowrap shrink-0"
          >
            {similarSearchBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{similarSearchBusy ? t(lang, 'matchingBtn') : t(lang, 'findSimilarCasesBtn')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSubmitExpertCase(displayObs)}
            className="btn-secondary px-4 border-[#EBD6AE] bg-[#FDF4E2] text-[#9A5B13] hover:bg-[#F8EAD0] whitespace-nowrap shrink-0"
          >
            {t(lang, 'expertReviewBtn')}
          </button>
          {confirmDeleteScanId === displayObs.id ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={deletingScan}
                onClick={() => void handleDeleteScan(displayObs.id)}
                className="btn-danger px-3.5 whitespace-nowrap shrink-0"
              >
                {deletingScan ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteScanId(null)}
                className="btn-secondary px-3 whitespace-nowrap shrink-0"
              >
                {t(lang, 'cancelBtn')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={deletingScan}
              onClick={() => setConfirmDeleteScanId(displayObs.id)}
              className="btn-secondary px-3 text-rose-900 hover:bg-rose-50 whitespace-nowrap shrink-0"
              title={t(lang, 'deleteBtn')}
            >
              <Trash2 className="w-4 h-4" />
              {t(lang, 'deleteBtn')}
            </button>
          )}
          {latestResult && (
            <button
              type="button"
              onClick={() => captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="btn-primary px-3.5 whitespace-nowrap shrink-0"
            >
              {t(lang, 'scanAnotherBtn')}
            </button>
          )}
        </div>
      </div>

      {/* 3-Part Direct & Instant Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Card 1: The Verdict (1-Second Read + Visual Proof Overlay) */}
        <div className={`lg:col-span-5 rounded-2xl border ${instantVerdict.statusBadge.border} bg-[#F9FAF7] p-5 flex flex-col justify-between gap-4`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-stone-600">
                {t(lang, 'diagOverviewTitle')}
              </span>
              <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold tracking-tight whitespace-nowrap shrink-0 ${instantVerdict.statusBadge.cls}`}>
                {instantVerdict.statusBadge.label}
              </span>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#13261E]">
                  <Leaf className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                  <span>{t(lang, 'detectedCropLabel')}:</span>
                  <span className="text-[#1B4332] font-bold">{activeDisplayNameWithBotanical}</span>
                  {!isNonPlantResult && (
                    <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 font-mono text-[10px] text-emerald-900 tabular-nums">
                      {Math.round(
                        ((displayObs?.fusionBreakdown?.detectedCropDetails?.confidence ??
                          displayObs.confidence ??
                          0) as number) * 100
                      )}
                      % match
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] font-semibold text-[#1B4332]">
                    {activePhenologyLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowInlineCropOverride((v) => !v)}
                    className="text-[11px] font-semibold text-[#1B4332] underline underline-offset-2 hover:text-[#13261E] cursor-pointer"
                  >
                    {showInlineCropOverride ? t(lang, 'closeBtn') : t(lang, 'wrongCropSelectBtn')}
                  </button>
                </div>
              </div>
              {showInlineCropOverride && (
                <div className="pt-2 border-t border-emerald-200/80 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_CROP_OVERRIDES.map((cropOpt) => (
                      <button
                        key={cropOpt}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleManualCropOverride(cropOpt)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          String(displayObs.crop || '').toLowerCase() === cropOpt.toLowerCase()
                            ? 'bg-[#1B4332] text-white border-[#1B4332]'
                            : 'bg-white text-[#13261E] border-[#CBD5CB] hover:bg-emerald-50'
                        }`}
                      >
                        {cropOpt}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={t(lang, 'wrongCropSelectBtn')}
                      value={CROP_REGISTRY.some((c) => c.nameEn === displayObs.crop) ? displayObs.crop : ''}
                      onChange={(e) => {
                        if (e.target.value) handleManualCropOverride(e.target.value);
                      }}
                      className="flex-1 min-w-[160px] rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs text-[#13261E]"
                    >
                      <option value="">{t(lang, 'moreCropsRegistry')}</option>
                      {CROP_REGISTRY.map((c) => (
                        <option key={c.id} value={c.nameEn}>
                          {c.nameEn} ({c.botanicalName})
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t(lang, 'growthStageLabel')}
                      value={displayObs.growthStage || growthStage}
                      onChange={(e) => handleManualCropOverride(displayObs.crop || activeCropName, e.target.value)}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs text-[#13261E]"
                    >
                      <option value="bud_initiation">{t(lang, 'stageBud')}</option>
                      <option value="flowering">{t(lang, 'stageFlowering')}</option>
                      <option value="fruit_set">{t(lang, 'stageFruitSet')}</option>
                      <option value="maturity">{t(lang, 'stageFruitSet')}</option>
                      <option value="vegetative">{t(lang, 'stageVegetative')}</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {activeDiagnosisCategory && (
                <span className="px-2 py-0.5 rounded-md bg-white border border-[#D4D8CD] text-[11px] font-semibold text-[#13261E]">
                  {activeDiagnosisCategory}
                </span>
              )}
              {!instantVerdict.isBlurry && !isNonPlantResult && activeFlowerDropRisk !== 'none' && (
                <span
                  className={`bloom-badge-pulse px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                    activeFlowerDropRisk === 'high'
                      ? 'bloom-badge-pulse-danger bg-rose-100 text-rose-950 border border-rose-300'
                      : activeFlowerDropRisk === 'moderate'
                        ? 'bloom-badge-pulse-warning bg-amber-100 text-amber-950 border border-amber-300'
                        : 'bloom-badge-pulse-neutral bg-stone-100 text-stone-800 border border-stone-200'
                  }`}
                >
                  {t(lang, 'statusFlowerDropRisk')}: {activeFlowerDropRisk.toUpperCase()}
                </span>
              )}
              {(activeEnvTempC != null || activeEnvHumidity != null || hasHeatDrynessFlag) && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums ${
                    hasHeatDrynessFlag
                      ? 'bg-amber-50 border border-amber-300 text-amber-950 font-semibold'
                      : 'bg-white border border-[#D4D8CD] text-stone-700'
                  }`}
                >
                  {activeEnvTempC != null ? `${Math.round(activeEnvTempC)}°C` : '—'} ·{' '}
                  {activeEnvHumidity != null ? `${Math.round(activeEnvHumidity)}% RH` : '—'}
                  {hasHeatDrynessFlag ? ' · Heat/Dry Stress' : ''}
                </span>
              )}
            </div>

            <h2 className="text-lg sm:text-xl font-bold text-[#13261E] leading-snug capitalize">
              {trProblemName || detectedProblemName}
            </h2>
            <div className="text-xs font-semibold font-mono tabular-nums text-stone-700">
              {trMetricLine || instantVerdict.metricLine}
            </div>

            {(instantVerdict.isBlurry || isNonPlantResult || isNonFlowerRoute) && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 space-y-2">
                <div className="font-bold">
                  {activeInputGate?.subjectLabel ||
                    (instantVerdict.isBlurry ? t(lang, 'blurryPhotoTitle') : t(lang, 'notFlowerRouteTitle'))}
                </div>
                <p className="leading-relaxed">
                  {activeStructuredScan?.qualityNote ||
                    activeInputGate?.retakePrompt ||
                    (isNonFlowerRoute
                      ? t(lang, 'notFlowerRouteDesc')
                      : t(lang, 'blurryRetakeDesc'))}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLiveCameraOpen(true);
                      captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="btn-danger px-3 py-1.5 min-h-[38px] text-[11px]"
                  >
                    {t(lang, 'retake15_20Btn')}
                  </button>
                  {isNonFlowerRoute && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetectionMode('detect_disease');
                        if (displayObs?.imageDataUrl) {
                          void executeScanSubmission({
                            dataUrl: displayObs.imageDataUrl,
                            qualityResult: quality,
                            source: cameraSource,
                            modeOverride: 'detect_disease',
                          });
                        }
                      }}
                      className="btn-secondary px-3 py-1.5 min-h-[38px] text-[11px]"
                    >
                      {t(lang, 'switchLeafDiseaseBtn')}
                    </button>
                  )}
                </div>
              </div>
            )}

            {isLowConfidenceResult && !instantVerdict.isBlurry && !isNonPlantResult && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-950 font-semibold flex flex-wrap items-center justify-between gap-2">
                <span>{t(lang, 'lowConfBannerText')}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLiveCameraOpen(true);
                      captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    {t(lang, 'retakeCamera')}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenWeatherTab}
                    className="px-2.5 py-1 rounded-lg border border-rose-300 bg-white text-rose-900 text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    {t(lang, 'weatherKvkCheckBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {displayObs.imageDataUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-[#DFE3D8] bg-[#18241D]">
              <img
                src={displayObs.imageDataUrl}
                alt="Analyzed crop visual proof"
                referrerPolicy="no-referrer"
                className="w-full h-52 object-contain"
              />
              {bbox && (
                <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                  <defs>
                    <radialGradient id={`heatmap-${displayObs.id}`} cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="rgba(239, 68, 68, 0.42)" />
                      <stop offset="60%" stopColor="rgba(245, 158, 11, 0.24)" />
                      <stop offset="100%" stopColor="rgba(245, 158, 11, 0)" />
                    </radialGradient>
                  </defs>
                  <ellipse
                    cx={(bbox.xmin + bbox.xmax) / 2}
                    cy={(bbox.ymin + bbox.ymax) / 2}
                    rx={Math.max(45, (bbox.xmax - bbox.xmin) * 0.65)}
                    ry={Math.max(45, (bbox.ymax - bbox.ymin) * 0.65)}
                    fill={`url(#heatmap-${displayObs.id})`}
                  />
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
                  <circle
                    cx={(bbox.xmin + bbox.xmax) / 2}
                    cy={(bbox.ymin + bbox.ymax) / 2}
                    r={Math.max(24, Math.min(bbox.xmax - bbox.xmin, bbox.ymax - bbox.ymin) * 0.25)}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="4"
                  />
                </svg>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-[#111916] border-t border-white/15 px-3.5 py-2.5 text-[11px] text-white">
                {trBboxLabel || trVisualProof || instantVerdict.visualProofText}
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5 border-t border-[#E6E9DF] pt-3 text-xs">
            <div className="font-semibold text-[#13261E]">{t(lang, 'diagVisualFindingsTitle')}</div>
            {findingNotePoints.length > 0 ? (
              <ul className="space-y-1 text-stone-700 leading-snug">
                {findingNotePoints.map((cue, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1B4332] shrink-0 mt-1.5" aria-hidden="true" />
                    <span>{cue}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-stone-700 leading-relaxed">{trVisualProof || instantVerdict.visualProofText}</p>
            )}

            {activeStructuredScan?.plantDoctorExplanation &&
              (activeStructuredScan.plantDoctorExplanation.visibleSymptoms ||
                activeStructuredScan.plantDoctorExplanation.rootCausePlain) && (
                <div className="mt-2 rounded-xl border border-[#DCE4D9] bg-white p-3 space-y-1.5">
                  <div className="font-bold text-[#1B4332]">{t(lang, 'plantDoctorTitle')}</div>
                  {activeStructuredScan.plantDoctorExplanation.visibleSymptoms && (
                    <p className="text-stone-800 leading-relaxed">
                      <span className="font-semibold">{t(lang, 'visibleSymptomsLabel')}: </span>
                      {activeStructuredScan.plantDoctorExplanation.visibleSymptoms}
                    </p>
                  )}
                  {activeStructuredScan.plantDoctorExplanation.rootCausePlain && (
                    <p className="text-stone-700 leading-relaxed">
                      <span className="font-semibold text-[#13261E]">{t(lang, 'rootCauseLabel')}: </span>
                      {activeStructuredScan.plantDoctorExplanation.rootCausePlain}
                    </p>
                  )}
                </div>
              )}

            <button
              type="button"
              aria-expanded={showDeepFindings}
              onClick={() => setShowDeepFindings((v) => !v)}
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] hover:underline cursor-pointer print:hidden"
            >
              <span>{showDeepFindings ? t(lang, 'hideDeepDetailsBtn') : t(lang, 'viewDeepDetailsBtn')}</span>
              {showDeepFindings ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
            </button>
          </div>

          {showDeepFindings && instantVerdict.pathogenPred?.groupProbabilities && (
            <div className="border-t border-[#E6E9DF] pt-3 text-[11px] space-y-1.5">
              <div className="flex items-center justify-between gap-2 font-semibold text-[#13261E]">
                <span>{t(lang, 'pathogenScreenTitle')}</span>
                <span className="font-mono text-stone-600 capitalize">
                  {String(instantVerdict.pathogenPred.predictedGroup || '').replace(/_/g, ' ')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px] text-stone-700">
                <div className="rounded-lg bg-amber-50/80 border border-amber-200/80 px-2 py-1.5 text-center">
                  {t(lang, 'fungalLabel')} {instantVerdict.pathogenPred.groupProbabilities.fungalPct}%
                </div>
                <div className="rounded-lg bg-sky-50/80 border border-sky-200/80 px-2 py-1.5 text-center">
                  {t(lang, 'bacterialLabel')} {instantVerdict.pathogenPred.groupProbabilities.bacterialPct}%
                </div>
                <div className="rounded-lg bg-emerald-50/80 border border-emerald-200/80 px-2 py-1.5 text-center">
                  {t(lang, 'healthyLabel')} {instantVerdict.pathogenPred.groupProbabilities.healthyPct}%
                </div>
              </div>
            </div>
          )}

          {instantVerdict.undersideNeeded && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
              {t(lang, 'undersideAdvice')}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setLiveCameraOpen(true);
              captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4D8CD] bg-white text-xs font-semibold text-[#13261E] hover:bg-[#F3F5EF] smooth-transition inline-flex items-center justify-center gap-1.5 cursor-pointer print:hidden"
          >
            <Camera className="w-3.5 h-3.5 text-emerald-800" />
            {t(lang, 'retakeCloseUpBtn')}
          </button>
        </div>

        {/* Card 2: "Do This Today" + Phased Plant Doctor Treatment Plan */}
        <div className="lg:col-span-4 rounded-2xl border border-[#CFE0D4] bg-[#F2F7F3] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1B4332]">
                {activeStructuredScan?.treatmentPlan ? t(lang, 'phasedTreatmentTitle') : t(lang, 'doThisTodayTitle')}
              </span>
              <span className="text-[11px] font-mono text-stone-600">{t(lang, 'oneClearMove')}</span>
            </div>

            <ol className="space-y-2.5 text-xs sm:text-[13px] text-[#13261E]">
              {(activeStructuredScan?.treatmentPlan?.immediateActions?.length
                ? activeStructuredScan.treatmentPlan.immediateActions.slice(0, 3)
                : trBullets.length > 0
                  ? trBullets
                  : instantVerdict.todayBullets
              ).map((step, idx) => (
                <li
                  key={idx}
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${
                    idx === 0
                      ? 'border-emerald-400 bg-white shadow-2xs'
                      : 'border-emerald-200/70 bg-white/80'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white text-[11px] font-bold font-mono flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <div className="space-y-0.5">
                    {idx === 0 && (
                      <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                        {t(lang, 'priorityMoveToday')}
                      </div>
                    )}
                    <span className="leading-snug font-medium block">{step}</span>
                  </div>
                </li>
              ))}
            </ol>

            {activeStructuredScan?.treatmentPlan?.organicRemedies &&
              activeStructuredScan.treatmentPlan.organicRemedies.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-white p-3 text-xs space-y-1.5">
                  <div className="font-bold text-[#1B4332]">{t(lang, 'organicRemediesLabel')}</div>
                  <ul className="space-y-1 text-stone-700 leading-snug">
                    {activeStructuredScan.treatmentPlan.organicRemedies.slice(0, 3).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#1B4332] shrink-0 mt-1.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {activeStructuredScan?.treatmentPlan?.targetedChemicalInputs &&
              activeStructuredScan.treatmentPlan.targetedChemicalInputs.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-amber-950">{t(lang, 'targetedInputsLabel')}</div>
                  <ul className="space-y-1 text-amber-950/90 leading-snug">
                    {activeStructuredScan.treatmentPlan.targetedChemicalInputs.slice(0, 2).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-700 shrink-0 mt-1.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {activeStructuredScan?.treatmentPlan?.careAdjustments && (
              <div className="rounded-xl border border-[#BFD5C4] bg-white p-3 text-[11px] space-y-1.5">
                <div className="font-bold text-[#1B4332]">{t(lang, 'careAdjustmentsLabel')}</div>
                {activeStructuredScan.treatmentPlan.careAdjustments.watering && (
                  <p className="text-stone-700">
                    <span className="font-semibold text-[#13261E]">{t(lang, 'wateringLabel')}: </span>
                    {activeStructuredScan.treatmentPlan.careAdjustments.watering}
                  </p>
                )}
                {activeStructuredScan.treatmentPlan.careAdjustments.sunlight && (
                  <p className="text-stone-700">
                    <span className="font-semibold text-[#13261E]">{t(lang, 'sunlightLabel')}: </span>
                    {activeStructuredScan.treatmentPlan.careAdjustments.sunlight}
                  </p>
                )}
                {activeStructuredScan.treatmentPlan.careAdjustments.flowerDropPrevention && (
                  <p className="text-amber-950 font-medium">
                    <span className="font-semibold">{t(lang, 'flowerDropPreventionLabel')}: </span>
                    {activeStructuredScan.treatmentPlan.careAdjustments.flowerDropPrevention}
                  </p>
                )}
              </div>
            )}
          </div>

          {weatherAdvisory?.available && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                weatherAdvisory.heatBlossomDrop48hRisk || weatherAdvisory.sprayWindowStatus === 'avoid_wind' || weatherAdvisory.sprayWindowStatus === 'avoid_rain'
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-stone-200 bg-white text-stone-700'
              }`}
            >
              <span className="font-semibold">{t(lang, 'weatherWindowLabel')} </span>
              <span>{trSprayMsg || weatherAdvisory.sprayWindowMessage}</span>
            </div>
          )}

          {activeNutrientGuidance && (
            <div className="rounded-xl border border-[#BFD5C4] bg-white p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-bold text-[#1B4332]">{activeNutrientGuidance.title}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeNutrientGuidance.primaryNutrients.map((nut, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md bg-[#F2F7F3] border border-[#CFE0D4] text-[11px] font-semibold text-[#13261E]"
                  >
                    {nut}
                  </span>
                ))}
              </div>
              <p className="text-stone-700 leading-relaxed">{activeNutrientGuidance.recommendationEn}</p>
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                {activeNutrientGuidance.avoidExcessNote}
              </div>
              <div className="text-[11px] text-stone-600 space-y-1 leading-relaxed">
                <p>{activeNutrientGuidance.applicationTimingEn}</p>
                <p>{activeNutrientGuidance.soilTestCaveatEn}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#ECEEE7]">
                <span className="text-[10px] text-stone-600 leading-snug flex-1">
                  {activeNutrientGuidance.safetyDisclaimerEn}
                </span>
                <button
                  type="button"
                  onClick={onOpenWeatherTab}
                  className="text-[11px] font-semibold text-[#1B4332] underline cursor-pointer shrink-0"
                >
                  {t(lang, 'openWeatherMapBtn')}
                </button>
              </div>
            </div>
          )}

          {!instantVerdict.isBlurry && !instantVerdict.isHealthy && activePesticideLinks.length > 0 && (
            <div className="rounded-xl border border-[#BFD5C4] bg-white p-3.5 text-xs space-y-2">
              <div className="font-bold text-[#143626]">{t(lang, 'recommendedPesticidesTitle')}</div>
              <ul className="space-y-1.5">
                {activePesticideLinks.map((item, idx) => (
                  <li key={`${item.url}-${idx}`}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-[#E3E6DD] bg-[#F8F9F5] hover:bg-[#EDF5EE] px-2.5 py-2 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#13261E] truncate">{item.title}</div>
                        {item.forIssue ? (
                          <div className="text-[11px] text-[#933A23] truncate">
                            {t(lang, 'forIssueLabel')}: {item.forIssue}
                          </div>
                        ) : null}
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="text-[10.5px] text-[#6B420F] leading-snug">
                {t(lang, 'pesticideLabelKvkReminder')}
              </p>
            </div>
          )}
        </div>

        {/* Card 3: Differential Check + Recovery & Monitoring Timeline */}
        <div className="lg:col-span-3 rounded-2xl border border-[#E3E6DD] bg-white p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-600">
                {t(lang, 'couldBeElseTitle')}
              </span>
              <span className="text-xs font-mono font-semibold tabular-nums text-[#1B4332]">
                {instantVerdict.confPct}%
              </span>
            </div>

            <div
              className={`rounded-xl border p-3 text-xs leading-relaxed ${
                instantVerdict.confPct < 85 && !instantVerdict.isHealthy && !instantVerdict.isBlurry
                  ? 'border-amber-200 bg-amber-50/70 text-amber-950 font-medium'
                  : 'border-[#E6E9DF] bg-[#F9FAF7] text-stone-700'
              }`}
            >
              {trDiffComp || instantVerdict.differentialComparison}
            </div>

            {(activeStructuredScan?.differentialDiagnoses?.length
              ? activeStructuredScan.differentialDiagnoses
              : differentialDiagnoses
            ).length > 0 && (
              <div className="space-y-2.5 pt-1">
                {(activeStructuredScan?.differentialDiagnoses?.length
                  ? activeStructuredScan.differentialDiagnoses
                  : differentialDiagnoses
                )
                  .slice(0, 2)
                  .map((d, idx) => (
                    <div key={`${d.conditionName}-${idx}`} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#13261E] truncate pr-2">{d.conditionName}</span>
                        <span className="font-mono font-bold tabular-nums text-[#1B4332]">{d.probabilityPct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EEF0EA] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${idx === 0 ? 'bg-[#1B4332]' : 'bg-stone-400'}`}
                          style={{ width: `${Math.max(4, Math.min(100, d.probabilityPct))}%` }}
                        />
                      </div>
                      {d.distinguishingFeature && (
                        <p className="text-[10.5px] text-stone-600 leading-snug">{d.distinguishingFeature}</p>
                      )}
                    </div>
                  ))}
              </div>
            )}

            {activeStructuredScan?.recoveryTimeline &&
              (activeStructuredScan.recoveryTimeline.improvementSigns ||
                activeStructuredScan.recoveryTimeline.expectedRecoveryDays) && (
                <div className="rounded-xl border border-[#DCE4D9] bg-[#F9FAF7] p-3 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#13261E]">{t(lang, 'recoveryTimelineTitle')}</span>
                    {activeStructuredScan.recoveryTimeline.expectedRecoveryDays && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-mono text-[10px] font-semibold text-[#1B4332]">
                        {activeStructuredScan.recoveryTimeline.expectedRecoveryDays}
                      </span>
                    )}
                  </div>
                  {activeStructuredScan.recoveryTimeline.improvementSigns && (
                    <p className="text-stone-700 leading-snug">
                      {activeStructuredScan.recoveryTimeline.improvementSigns}
                    </p>
                  )}
                  {activeStructuredScan.recoveryTimeline.beforeAfterScanGuidance && (
                    <p className="text-[#1B4332] font-medium leading-snug border-t border-[#E6E9DF] pt-1.5">
                      {activeStructuredScan.recoveryTimeline.beforeAfterScanGuidance}
                    </p>
                  )}
                  {activeStructuredScan.recoveryTimeline.consultKvkUrgent && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-rose-950 font-semibold leading-snug">
                      {activeStructuredScan.recoveryTimeline.kvkAdviceNote || t(lang, 'urgentKvkBanner')}
                    </div>
                  )}
                </div>
              )}

            {displayObs?.fusionBreakdown?.modelSources?.plantnetBotanicalVerifier?.used &&
              displayObs?.fusionBreakdown?.modelSources?.plantnetBotanicalVerifier?.scientificName && (
                <div className="border-t border-[#ECEEE7] pt-3 text-[11px] text-stone-600">
                  <span className="font-semibold text-[#13261E]">Pl@ntNet: </span>
                  <span>
                    {displayObs.fusionBreakdown.modelSources.plantnetBotanicalVerifier.scientificName}
                    {typeof displayObs.fusionBreakdown.modelSources.plantnetBotanicalVerifier.confidence === 'number'
                      ? ` (${Math.round(displayObs.fusionBreakdown.modelSources.plantnetBotanicalVerifier.confidence * 100)}%)`
                      : ''}
                  </span>
                </div>
              )}
          </div>

          <div className="rounded-xl border border-stone-200 bg-[#FAFAF7] px-3 py-2 text-[11px] text-stone-700 flex items-start gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-800 shrink-0 mt-0.5" />
            <span>{t(lang, 'safeInputNote')}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowFullReport((v) => !v)}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4D8CD] text-xs font-semibold text-[#13261E] hover:bg-[#F3F5EF] smooth-transition inline-flex items-center justify-center gap-1.5 cursor-pointer print:hidden"
          >
            {showFullReport ? t(lang, 'hideFullDetailsBtn') : t(lang, 'thresholdsBtn')}
            {showFullReport ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Structured 4-Section Botanical, Flower, Pathology & Action Report (only shown when expanded in deep) */}
      {showDeepFindings && (() => {
        const report: UnifiedDetectionResult | null =
          displayObs?.fusionBreakdown?.detectionReport ||
          (displayObs?.id === latestResult?.id ? latestDetectionReport : null);
        if (!report) return null;
        const pId = report.plantIdentification;
        const fId = report.flowerIdentification;
        const dId = report.diseaseAssessment;
        const actions = report.recommendedActions;
        return (
          <div className="space-y-4 border-t border-[#ECEEE7] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-bold text-[#13261E] flex items-center gap-1.5">
                <ScanSearch className="w-4 h-4 text-[#1B4332]" />
                <span>
                  {t(lang, 'diagVisualFindingsTitle')} ·{' '}
                  {(() => {
                    const mOpt = DETECTION_MODE_OPTIONS.find((m) => m.id === report.mode);
                    return mOpt ? t(lang, mOpt.labelKey) : report.mode;
                  })()}
                </span>
              </div>
              {report.processingSteps?.length > 0 && (
                <div className="font-mono text-[11px] text-stone-600">
                  {report.processingSteps
                    .filter((s) => s.status === 'completed')
                    .map((s) => `${s.label} (${s.durationMs ?? 0}ms)`)
                    .join(' · ')}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {pId && (
                <article className="rounded-xl border border-[#DCE4D9] bg-[#F9FAF7] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#13261E] text-sm">1. {t(lang, 'plantIdHeading')}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold text-[11px] ${
                        pId.status === 'identified'
                          ? 'bg-emerald-100 text-emerald-950'
                          : pId.status === 'not_a_plant'
                            ? 'bg-rose-100 text-rose-950'
                            : 'bg-amber-100 text-amber-950'
                      }`}
                    >
                      {pId.confidenceLabel}
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Common Name</dt>
                      <dd className="font-bold text-[#13261E]">{pId.commonName}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Scientific Name</dt>
                      <dd className="italic text-stone-800">{pId.scientificName || 'Not confirmed'}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Plant Family</dt>
                      <dd className="text-stone-800">{pId.plantFamily || 'Not specified'}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Category / Part</dt>
                      <dd className="text-stone-800 capitalize">
                        {[pId.plantCategory, pId.plantPart?.replace(/_/g, ' ')].filter(Boolean).join(' · ') || '—'}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-stone-700 leading-relaxed">{pId.identificationExplanation}</p>
                  {pId.alternativeMatches?.length > 0 && (
                    <div className="pt-1 border-t border-[#E6EAE1]">
                      <span className="font-semibold text-[#13261E]">Alternative Matches: </span>
                      <span className="text-stone-700">
                        {pId.alternativeMatches
                          .map(
                            (a) =>
                              `${a.commonName}${a.scientificName ? ` (${a.scientificName})` : ''}${
                                typeof a.confidence === 'number' ? ` ${Math.round(a.confidence * 100)}%` : ''
                              }`
                          )
                          .join(', ')}
                      </span>
                    </div>
                  )}
                </article>
              )}

              {fId && (
                <article className="rounded-xl border border-[#DCE4D9] bg-[#F9FAF7] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#13261E] text-sm">2. {t(lang, 'flowerClassHeading')}</span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#D4DDD1] font-semibold text-[11px] text-[#1B4332]">
                      {fId.subjectClassificationLabel}
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Flower Type / Name</dt>
                      <dd className="font-bold text-[#13261E]">{fId.flowerName}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Broad Category</dt>
                      <dd className="text-stone-800">{fId.broadFlowerCategory || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Scientific Name</dt>
                      <dd className="italic text-stone-800">{fId.scientificName || 'Not confirmed'}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Confidence / Status</dt>
                      <dd className="text-stone-800">{fId.confidenceLabel}</dd>
                    </div>
                  </dl>
                  <p className="text-stone-700 leading-relaxed">{fId.explanation}</p>
                  {fId.visibleCharacteristics?.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-stone-700">
                      {fId.visibleCharacteristics.slice(0, 3).map((ch, idx) => (
                        <li key={idx}>{ch}</li>
                      ))}
                    </ul>
                  )}
                </article>
              )}

              {dId && (
                <article className="rounded-xl border border-[#DCE4D9] bg-[#F9FAF7] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#13261E] text-sm">3. {t(lang, 'diseaseAssessHeading')}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold text-[11px] ${
                        dId.status === 'healthy'
                          ? 'bg-emerald-100 text-emerald-950'
                          : dId.unableToAssess
                            ? 'bg-rose-100 text-rose-950'
                            : 'bg-amber-100 text-amber-950'
                      }`}
                    >
                      {dId.confidenceLabel}
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Plant &amp; Part</dt>
                      <dd className="font-semibold text-[#13261E] capitalize">
                        {dId.plantName || 'Plant'} · {(dId.plantPart || 'unknown').replace(/_/g, ' ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Health Status</dt>
                      <dd className="font-semibold text-[#13261E]">{dId.healthStatusLabel}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[10px] font-mono uppercase text-stone-500">Suspected Condition</dt>
                      <dd className="font-bold text-[#13261E]">{dId.suspectedCondition}</dd>
                    </div>
                  </dl>
                  {dId.symptomsDetected?.length > 0 && (
                    <div>
                      <div className="font-semibold text-[#13261E] mb-1">Symptoms Detected</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-stone-700">
                        {dId.symptomsDetected.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {dId.possibleCauses?.length > 0 && (
                    <div>
                      <span className="font-semibold text-[#13261E]">Possible Causes: </span>
                      <span className="text-stone-700">{dId.possibleCauses.join('; ')}</span>
                    </div>
                  )}
                  <div className="text-stone-700">{dId.uncertaintyNote}</div>
                  {dId.furtherInspectionRequired && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-950">
                      Further physical inspection recommended before treatment (check leaf undersides and stems).
                    </div>
                  )}
                </article>
              )}

              {actions && (
                <article className="rounded-xl border border-[#CFE0D4] bg-[#F2F7F3] p-4 space-y-2.5 text-xs">
                  <div className="font-bold text-[#1B4332] text-sm">{t(lang, 'recommendedActionsTitle')}</div>
                  {actions.immediateActions?.length > 0 && (
                    <div>
                      <div className="font-semibold text-[#13261E] mb-1">{t(lang, 'immediateActionsHeading')}</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-stone-700">
                        {actions.immediateActions.map((a, idx) => (
                          <li key={idx}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {actions.preventionSuggestions?.length > 0 && (
                    <div>
                      <div className="font-semibold text-[#13261E] mb-1">{t(lang, 'preventionSuggestionsHeading')}</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-stone-700">
                        {actions.preventionSuggestions.map((p, idx) => (
                          <li key={idx}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {actions.chemicalControlNote && (
                    <div className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] text-stone-700">
                      {actions.chemicalControlNote}
                    </div>
                  )}
                </article>
              )}
            </div>
          </div>
        );
      })()}

      {(similarSearchBusy || similarSearchError || similarMatchesObsId === displayObs.id) && (
        <div className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE]/70 p-4 space-y-3 text-xs print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-[#14241C]">
              <Sparkles className="w-4 h-4 text-[#1B4332]" />
              <span>Similar Field Cases &amp; Knowledge Guides</span>
            </div>
            {similarMatchesObsId === displayObs.id && similarMatches.length > 0 && (
              <span className="font-mono text-[11px] text-[#515C54]">{similarMatches.length} matches ranked</span>
            )}
          </div>
          {similarSearchBusy && (
            <div className="flex items-center gap-2 text-[#1B4332] font-semibold">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Comparing scan photo and symptoms across prior observations and guides...</span>
            </div>
          )}
          {similarSearchError && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 font-medium">
              {similarSearchError}
            </div>
          )}
          {!similarSearchBusy && similarMatchesObsId === displayObs.id && similarMatches.length === 0 && !similarSearchError && (
            <div className="text-[#515C54]">No other close matches found yet.</div>
          )}
          {similarMatches.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {similarMatches.map((m) => {
                const matchedObs = m.observationId ? observations.find((o) => o.id === m.observationId) : null;
                const safeUri = safeExternalUrl(m.url);
                const sourceLabel =
                  m.sourceType === 'past_observation'
                    ? 'Past Scan'
                    : m.sourceType === 'crop_profile'
                      ? 'Crop Guide'
                      : 'Knowledge Article';
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[#D3E0D4] bg-white p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start gap-2.5">
                      {m.imageDataUrl && (
                        <img
                          src={m.imageDataUrl}
                          alt={m.title}
                          className="w-12 h-12 rounded-lg object-cover border border-[#E2E4DC] shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-semibold text-[#1B4332] uppercase tracking-wide">
                            {sourceLabel}
                          </span>
                          <span className="font-mono font-bold text-[#1B4332] tabular-nums">{m.similarityPct}%</span>
                        </div>
                        <div className="font-bold text-[#14241C] leading-snug">{m.title}</div>
                        <div className="text-[11px] text-[#515C54]">{m.subtitle}</div>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#414943] leading-relaxed line-clamp-3">{m.snippet}</p>
                    <div className="pt-1.5 border-t border-[#ECEEE7] flex items-center justify-between gap-2">
                      {matchedObs ? (
                        <button
                          type="button"
                          onClick={() => {
                            setLatestResult(matchedObs);
                            setCompareObsId(matchedObs.id);
                          }}
                          className="font-semibold text-[#1B4332] hover:underline cursor-pointer"
                        >
                          Inspect Scan #{matchedObs.id}
                        </button>
                      ) : safeUri ? (
                        <a
                          href={safeUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#1B4332] hover:underline"
                        >
                          Open Guide <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-[#515C54]">{m.crop || 'Reference'}</span>
                      )}
                      {m.createdAt && (
                        <span className="font-mono text-[10px] text-[#515C54]">
                          {String(m.createdAt).slice(0, 10)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Farmer Feedback Bar */}
      <div className="border-t border-[#ECEEE7] pt-3.5 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
        <span className="font-semibold text-stone-700">
          {t(lang, 'wasThisHelpfulLabel')}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'accurate', label: t(lang, 'feedbackAccurate'), icon: <ThumbsUp className="w-3.5 h-3.5" /> },
              { key: 'partially_right', label: t(lang, 'feedbackPartiallyRight'), icon: null },
              { key: 'wrong', label: t(lang, 'feedbackWrong'), icon: <ThumbsDown className="w-3.5 h-3.5" /> },
            ] as const
          ).map((opt) => {
            const active = currentObsFeedback === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                disabled={feedbackBusyId === displayObs.id}
                onClick={() => void handleObservationFeedback(displayObs.id, opt.key)}
                aria-pressed={active}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                  active
                    ? opt.key === 'wrong'
                      ? 'border-rose-600 bg-rose-50 text-rose-950'
                      : 'border-[#1B4332] bg-[#EDF5EE] text-[#13261E]'
                    : 'border-[#D8DBD2] bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
    )
  ) : null;

  return (
    <div ref={topResultRef} className="space-y-6 pb-24 lg:pb-6">
      {/* Top-pinned live analysis progress bar tied to genuine execution phases */}
      {(submitting || analysisPhase !== 'idle') && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3.5 space-y-2 text-sm text-emerald-950 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 font-semibold">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-800 shrink-0" />
              <span>
                {analysisPhase === 'validating'
                  ? 'Validating image format, size, and sharpness...'
                  : analysisPhase === 'preprocessing'
                    ? 'Preprocessing photo & stripping EXIF metadata...'
                    : analysisPhase === 'uploading'
                      ? 'Submitting photo to BloomGuard detection service...'
                      : (() => {
                          const mOpt = DETECTION_MODE_OPTIONS.find((m) => m.id === detectionMode);
                          return `${t(lang, 'analyzingCrop')} (${mOpt ? t(lang, mOpt.labelKey) : detectionMode})`;
                        })()}
              </span>
            </div>
            <span className="text-xs font-mono text-emerald-800 hidden sm:inline">
              {(() => {
                const mOpt = DETECTION_MODE_OPTIONS.find((m) => m.id === detectionMode);
                return mOpt ? t(lang, mOpt.labelKey) : t(lang, 'liveScanTag');
              })()}
            </span>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] font-mono text-emerald-900">
            {[
              { id: 'validating', label: '1. Validate Image' },
              { id: 'preprocessing', label: '2. Preprocess' },
              { id: 'analyzing', label: '3. Visual Field Check' },
              { id: 'complete', label: '4. Build Assessment' },
            ].map((step) => {
              const order = ['validating', 'preprocessing', 'uploading', 'analyzing', 'complete'];
              const currIdx = order.indexOf(analysisPhase);
              const stepIdx = order.indexOf(step.id);
              const done = currIdx > stepIdx;
              const active = currIdx === stepIdx || (analysisPhase === 'uploading' && step.id === 'analyzing');
              return (
                <span
                  key={step.id}
                  className={
                    done
                      ? 'font-bold text-emerald-900'
                      : active
                        ? 'font-bold underline underline-offset-2 text-[#13261E]'
                        : 'opacity-50'
                  }
                >
                  {done ? '✓ ' : active ? '● ' : '○ '}
                  {step.label}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* When a fresh scan completes, show the 3-Part Instant Verdict Deck (Desktop) and Diagnosis Report (Mobile/Tablet) */}
      {latestResult && mobileDiagnosisSection}
      {latestResult && instantDeckSection}

      {statusBanner && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
          <span>{trStatusBanner || statusBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
            <span>{trErrorBanner || errorBanner}</span>
          </div>
          {retryScanParams && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void executeScanSubmission(retryScanParams)}
              className="btn-primary px-3.5 min-h-[38px] text-xs shrink-0"
            >
              {t(lang, 'retryDiagnosis')}
            </button>
          )}
        </div>
      )}

      {/* Offline Queue Panel (only shown when offline captures or queued scans exist) */}
      {offlineQueueItems.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                {t(lang, 'offlineQueueTitle')} ({offlineQueueItems.length})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!isOnline || syncingQueue}
                onClick={() => onTriggerSync && void onTriggerSync()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                {syncingQueue
                  ? t(lang, 'syncingQueue')
                  : isOnline
                    ? t(lang, 'syncPendingScans')
                    : t(lang, 'waitingInternet')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await clearAllOfflineQueue();
                  if (onRefreshOfflineQueue) await onRefreshOfflineQueue();
                  setStatusBanner('Offline scan queue cleared.');
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t(lang, 'clearQueueBtn')}</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {offlineQueueItems.map((item) => (
              <div key={item.localId} className="rounded-xl border border-amber-200 bg-white p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[#13261E] truncate">
                    {item.payload.crop} · {item.payload.growthStage.replace(/_/g, ' ')}
                  </div>
                  <div className="text-[11px] font-mono text-stone-600">
                    {item.status.replace(/_/g, ' ')} · {String(item.createdAt).slice(0, 16).replace('T', ' ')}
                  </div>
                  {item.lastError && <div className="text-[11px] text-rose-800 truncate">{item.lastError}</div>}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await removeOfflineQueueItem(item.localId);
                    if (onRefreshOfflineQueue) await onRefreshOfflineQueue();
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg border border-stone-300 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 shrink-0 cursor-pointer"
                >
                  {t(lang, 'removeBtn')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Capture & Guided Collection Grid */}
      <div ref={captureSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start print:hidden">
        {/* Left: Streamlined Photo-First Capture Workspace */}
        <div className="lg:col-span-7 card-surface rounded-2xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#13261E]">
                {t(lang, 'captureStepHeading')}
              </h2>
              <p className="text-xs text-stone-600 mt-0.5">
                {lowDataMode
                  ? t(lang, 'captureLowDataNote')
                  : t(lang, 'captureAutoDetectNote')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenInvestigation(displayObs)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E2D5C0] bg-[#FEF8F0] hover:bg-[#FDF1E0] text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 smooth-transition cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#B45309]" />
              <span>{t(lang, 'ctaInvestigate')}</span>
            </button>
          </div>

          {/* Local GPS Weather Auto-Fill Risk Strip */}
          {liveWeather?.current && (
            <div className="rounded-xl border border-[#E5E8DF] bg-[#F8F9F5] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-[#13261E]">
                <CloudSun className="w-4 h-4 text-[#1B4332] shrink-0" />
                <span className="font-semibold">
                  {liveWeather.locationName || gpsLabel}:
                </span>
                <span className="font-mono tabular-nums text-stone-700">
                  {liveWeather.current.temperatureC}°C · {liveWeather.current.relativeHumidity}% RH ·{' '}
                  {liveWeather.current.windSpeedKmh ?? '—'} km/h
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {liveWeatherAlerts.length > 0 ? (
                  <span className="font-semibold text-amber-900">
                    {trAlertTitle || liveWeatherAlerts[0].title}
                  </span>
                ) : (
                  <span className="text-[#1B4332] font-medium">{t(lang, 'favorableConditions')}</span>
                )}
                <button
                  type="button"
                  onClick={handleUseGpsLocation}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#D4D8CD] bg-white text-[#13261E] font-semibold hover:bg-stone-50 cursor-pointer"
                >
                  <LocateFixed className="w-3 h-3 text-[#1B4332] shrink-0" />
                  <span>{t(lang, 'useCurrentGpsBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenWeatherTab}
                  className="text-[#1B4332] underline underline-offset-2 font-semibold cursor-pointer"
                >
                  {t(lang, 'forecastLink')}
                </button>
              </div>
            </div>
          )}

          {/* Detection Mode Selector */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#13261E]">{t(lang, 'detectionModeLabel')}</span>
              <span className="text-[11px] text-stone-600">{t(lang, 'detectionModeHint')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DETECTION_MODE_OPTIONS.map((opt) => {
                const active = detectionMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDetectionMode(opt.id)}
                    className={`text-left rounded-xl border px-3 py-2.5 min-h-[44px] transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1B4332] bg-[#EFF4EE] text-[#13261E]'
                        : 'border-[#DCE0D5] bg-white text-stone-700 hover:bg-[#F7F8F4]'
                    }`}
                  >
                    <div className="text-xs font-bold leading-snug">{t(lang, opt.labelKey)}</div>
                    <div className="text-[11px] text-stone-600 mt-0.5 leading-snug">{t(lang, opt.subKey)}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hidden Image File Input */}
          <input
            aria-label="Upload crop photo for disease diagnosis"
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp"
            capture="environment"
            onChange={handleFileSelected}
            className="hidden"
          />

          {/* Single Primary Capture Action Card with Drag-and-Drop Support */}
          {liveCameraOpen ? (
            <LiveCameraCapture
              lang={lang}
              lowDataMode={lowDataMode}
              activePlotLabel={
                selectedPlot
                  ? `${selectedPlot.name}${selectedPlot.crop ? ` · ${selectedPlot.crop}` : ''}`
                  : activeCropName
              }
              plots={plots}
              selectedPlotId={selectedPlotId}
              onSelectPlot={handlePlotChange}
              latestObsSummary={
                displayObs && instantVerdict
                  ? {
                      crop: displayObs.crop || 'Field Crop',
                      problemName: trProblemName || detectedProblemName,
                      confPct: instantVerdict.confPct,
                      explanation: trVisualProof || instantVerdict.visualProofText,
                      isHealthy: instantVerdict.isHealthy,
                    }
                  : null
              }
              onViewReport={() => {
                setLiveCameraOpen(false);
                if (displayObs) setLatestResult(displayObs);
                topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              onCapture={handleLiveCameraCapture}
              onClose={() => setLiveCameraOpen(false)}
              onFallbackUpload={() => fileInputRef.current?.click()}
            />
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isDraggingOver) setIsDraggingOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingOver(false);
              }}
              onDrop={(e) => void handleDropImage(e)}
              className={`border-2 border-dashed rounded-2xl p-5 sm:p-7 smooth-transition ${
                isDraggingOver
                  ? 'border-[#1B4332] bg-[#EFF4EE]'
                  : 'border-[#CDD2C5] bg-[#FAF9F5] hover:border-[#2D6A4F]/60'
              }`}
            >
              {!imageDataUrl ? (
                <div className="text-center py-5 sm:py-7 space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-white border border-[#E2E4DC] shadow-2xs flex items-center justify-center">
                    <Camera className="w-6 h-6 text-[#1B4332]" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-base font-bold text-[#14241C]">
                      {isDraggingOver
                        ? t(lang, 'dropToDiagnose')
                        : t(lang, 'pointAtSubject')}
                    </div>
                    <p className="text-xs sm:text-[13px] text-[#515C54] max-w-md mx-auto">
                      {t(lang, 'captureSubHint')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setLiveCameraOpen(true)}
                      className="btn-primary min-h-[48px] px-4 text-xs sm:text-sm"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>{t(lang, 'useDeviceCamera')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={runningSample || submitting}
                      onClick={() => void handleTrySamplePhoto()}
                      className="btn-soft min-h-[46px] px-4 text-xs sm:text-sm"
                    >
                      {runningSample ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Sparkles className="w-4 h-4 shrink-0" />}
                      <span>{runningSample ? t(lang, 'runningSample') : t(lang, 'trySamplePhotoBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-secondary min-h-[46px] px-4 text-xs sm:text-sm"
                    >
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>{t(lang, 'uploadPhoto')}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#515C54] pt-1">
                    {t(lang, 'dropzoneMetaNote')}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-xl overflow-hidden bg-[#EAECE6] border border-[#E4E6DF] max-h-[320px] flex items-center justify-center">
                    <img
                      src={imageDataUrl}
                      alt="Captured crop preview"
                      referrerPolicy="no-referrer"
                      className="max-h-[320px] object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 font-mono tabular-nums">
                    <span>
                      {Math.round(compressedBytes / 1024)} KB {compressedFormat} · {quality?.width}×{quality?.height}px
                    </span>
                    <span>
                      {quality ? `${Math.round(quality.score * 100)}%` : '—'} · {quality?.meanBrightness}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-sans">
                      <button
                        type="button"
                        onClick={() => setLiveCameraOpen(true)}
                        className="text-[#1B4332] font-semibold underline cursor-pointer whitespace-nowrap"
                      >
                        {t(lang, 'retakeCamera')}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-stone-700 font-semibold underline cursor-pointer whitespace-nowrap"
                      >
                        {t(lang, 'uploadDifferent')}
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSelectedPhoto}
                        className="text-rose-800 font-semibold inline-flex items-center gap-1 underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{t(lang, 'deletePhotoBtn')}</span>
                      </button>
                    </div>
                  </div>

                  {quality && !quality.ok && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 space-y-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <FileWarning className="w-4 h-4" />
                        {quality.issues.join(', ')}
                      </div>
                      <p>{trQualityGuidance || (lang === 'kn' ? quality.guidanceKn : quality.guidanceEn)}</p>
                    </div>
                  )}

                  {/* Auto-Detected Crop & Growth Stage Card */}
                  {(identifyingCrop || (submitting && isAutoCropMode && !selectedPlot)) && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#1B4332] shrink-0" />
                      <span>{t(lang, 'autoDetectingCrop')}</span>
                    </div>
                  )}

                  {!identifyingCrop && !(submitting && isAutoCropMode && !selectedPlot) && cropSuggestion && (
                    cropSuggestion.isPlant ? (
                      <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3.5 text-xs text-emerald-950 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold flex flex-wrap items-center gap-1.5">
                            <ScanSearch className="w-4 h-4 text-[#1B4332] shrink-0" />
                            <span>
                              {`${t(lang, 'detectedCropLabel')}: ${cropSuggestion.suggestedCrop} · ${formatPhenologyStageLabel(cropSuggestion.suggestedGrowthStage || growthStage)}`}
                            </span>
                            {cropSuggestion.botanicalName ? (
                              <span className="font-normal text-emerald-800">({cropSuggestion.botanicalName})</span>
                            ) : null}
                            {cropSuggestion.plantnetMatch ? (
                              <span className="font-medium text-emerald-900 bg-white/80 border border-emerald-200 rounded-md px-1.5 py-0.5 text-[10px]">
                                Pl@ntNet {Math.round(cropSuggestion.plantnetMatch.score * 100)}%
                                {cropSuggestion.plantnetMatch.family ? ` · ${cropSuggestion.plantnetMatch.family}` : ''}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold tabular-nums text-emerald-900">
                              {`${Math.round(cropSuggestion.confidence * 100)}% match · `}
                              {String(cropSuggestion.plantPart).replace(/_/g, ' ')}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowInlineCropOverride((v) => !v)}
                              className="font-semibold text-[#1B4332] underline cursor-pointer"
                            >
                              {showInlineCropOverride ? t(lang, 'closeBtn') : t(lang, 'wrongCropSelectBtn')}
                            </button>
                          </div>
                        </div>
                        {(trCropSugCue || cropSuggestion.visualCue) && (
                          <p className="text-stone-700 leading-relaxed">{trCropSugCue || cropSuggestion.visualCue}</p>
                        )}
                      {cropSuggestion.isPlant &&
                        ['leaf', 'stem', 'fruit', 'fruit_pod'].includes(String(cropSuggestion.plantPart || '').toLowerCase()) &&
                        detectionMode !== 'detect_disease' && (
                          <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-950 flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {t(lang, 'notFlowerRouteTitle')}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetectionMode('detect_disease')}
                                className="px-2.5 py-1 rounded-lg bg-[#1B4332] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {t(lang, 'switchLeafDiseaseBtn')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setLiveCameraOpen(true)}
                                className="px-2.5 py-1 rounded-lg border border-amber-400 bg-white text-amber-950 text-[11px] font-semibold cursor-pointer"
                              >
                                {t(lang, 'retake15_20Btn')}
                              </button>
                            </div>
                          </div>
                        )}
                      {cropSuggestion.isPlant && showInlineCropOverride && (
                        <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-2">
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_CROP_OVERRIDES.map((cropOpt) => (
                              <button
                                key={cropOpt}
                                type="button"
                                disabled={submitting}
                                onClick={() => handleManualCropOverride(cropOpt)}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  manualCropName.toLowerCase() === cropOpt.toLowerCase()
                                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                                    : 'bg-white text-[#13261E] border-[#CBD5CB] hover:bg-emerald-50'
                                }`}
                              >
                                {cropOpt}
                              </button>
                            ))}
                          </div>
                          <select
                            aria-label={t(lang, 'wrongCropSelectBtn')}
                            value={CROP_REGISTRY.some((c) => c.nameEn === manualCropName) ? manualCropName : ''}
                            onChange={(e) => {
                              if (e.target.value) handleManualCropOverride(e.target.value);
                            }}
                            className="w-full rounded-lg border border-[#D4DCD4] bg-white px-2.5 py-1.5 text-xs text-[#13261E]"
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
                      {cropSuggestion.isPlant && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="px-2.5 py-1 rounded-lg bg-[#1B4332] text-white text-[11px] font-semibold whitespace-nowrap">
                            {t(lang, 'autoDetectedLabel')}: {cropSuggestion.suggestedCrop}
                          </span>
                          {(cropSuggestion.alternatives || [])
                            .filter((alt) => alt.crop.toLowerCase() !== cropSuggestion.suggestedCrop.toLowerCase())
                            .map((alt, idx) => (
                              <button
                                key={`${alt.crop}-${idx}`}
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  applyCropSelection(alt.crop);
                                  setCropMismatch(null);
                                  if (imageDataUrl) {
                                    void executeScanSubmission({
                                      dataUrl: imageDataUrl,
                                      qualityResult: quality,
                                      source: cameraSource,
                                      cropOverride: alt.crop,
                                    });
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                                  manualCropName.toLowerCase() === alt.crop.toLowerCase()
                                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                                    : 'bg-white text-stone-700 border-[#D8DBD2] hover:bg-stone-50'
                                }`}
                              >
                                {alt.crop} ({Math.round(alt.confidence * 100)}%)
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                    ) : (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
                        <div className="font-bold flex items-center gap-1.5 text-[#92400E]">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{t(lang, 'invalidPlantTitle')}</span>
                        </div>
                        <p className="leading-relaxed text-[#4C564D]">{t(lang, 'invalidPlantMessage')}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="font-semibold text-amber-900">{t(lang, 'invalidPlantNotCountedNote')}</span>
                          <button
                            type="button"
                            onClick={() => setLiveCameraOpen(true)}
                            className="px-3 py-1.5 rounded-lg bg-[#92400E] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {t(lang, 'retakePhotoShortBtn')}
                          </button>
                        </div>
                      </div>
                    )
                  )}

                  {!identifyingCrop && !isAutoCropMode && cropMismatch && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                      <div className="font-semibold">
                        {trCropMismatchBanner ||
                          `Detected ${cropMismatch.suggestedCrop}${cropMismatch.suggestedGrowthStage ? ` (${cropMismatch.suggestedGrowthStage.replace(/_/g, ' ')})` : ''}, currently set to ${activeCropName} (${growthStage.replace(/_/g, ' ')}).`}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            applyCropSelection(cropMismatch.suggestedCrop);
                            if (cropMismatch.suggestedGrowthStage) {
                              setGrowthStage(cropMismatch.suggestedGrowthStage);
                            }
                            setCropMismatch(null);
                            if (imageDataUrl) {
                              void executeScanSubmission({
                                dataUrl: imageDataUrl,
                                qualityResult: quality,
                                source: cameraSource,
                                cropOverride: cropMismatch.suggestedCrop,
                                stageOverride: cropMismatch.suggestedGrowthStage,
                              });
                            }
                          }}
                          className="btn-primary px-3 py-1.5 min-h-[38px] text-xs"
                        >
                          Use Detected ({cropMismatch.suggestedCrop})
                        </button>
                        <button
                          type="button"
                          onClick={() => setCropMismatch(null)}
                          className="btn-secondary px-3 py-1.5 min-h-[38px] text-xs border-amber-400 text-amber-950"
                        >
                          Keep Selected ({activeCropName})
                        </button>
                      </div>
                    </div>
                  )}

                  {!identifyingCrop && identifyError && !latestResult && (
                    <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2 text-[11px] text-stone-600 flex items-center justify-between gap-2">
                      <span>{trIdentifyError || identifyError}</span>
                      <button
                        type="button"
                        onClick={() => void runAutoCropIdentification(imageDataUrl)}
                        className="text-[#1B4332] font-semibold underline cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        {t(lang, 'retryIdentify')}
                      </button>
                    </div>
                  )}

                  {/* Sticky/immediate diagnosis trigger directly below image preview */}
                  <div className="pt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting || !imageDataUrl}
                      onClick={() => void handleRunScan(false)}
                      className="btn-primary flex-1 text-sm whitespace-nowrap"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      {submitting
                        ? t(lang, 'analyzingCrop')
                        : latestResult && observations.length > 0
                          ? t(lang, 'rerunDiagnosis')
                          : t(lang, 'detectCropProblemNow')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Visual Growth Stage Slider & Timeline */}
          <GrowthStageTimeline
            stages={cropProfile.stages}
            value={growthStage}
            manualMode={stageManuallySet}
            isAutoCropMode={isAutoCropMode}
            aiSuggestedStage={cropSuggestion?.isPlant ? cropSuggestion.suggestedGrowthStage : undefined}
            lang={lang}
            cropName={activeCropName}
            onChange={(stageId) => {
              setGrowthStage(stageId);
              setStageManuallySet(true);
              setCropMismatch(null);
            }}
            onResetAuto={() => {
              setStageManuallySet(false);
              if (cropSuggestion?.suggestedGrowthStage) {
                setGrowthStage(cropSuggestion.suggestedGrowthStage);
              }
            }}
          />

          {/* Voice-First Field Notes Box */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-stone-700">
                {t(lang, 'fieldNotesLabel')} ({SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || lang.toUpperCase()})
              </label>
              {voiceHint && <span className="text-[11px] font-medium text-[#1B4332]">{trVoiceHint || voiceHint}</span>}
            </div>
            <div className="relative flex items-stretch rounded-xl border border-[#D8DBD2] bg-white focus-within:border-[#1B4332] smooth-transition">
              <textarea
                aria-label={t(lang, 'fieldNotesLabel')}
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t(lang, 'fieldNotesPlaceholder')}
                className="flex-1 rounded-l-xl px-3 py-2.5 text-sm bg-transparent focus:outline-none resize-none"
              />
              <button
                type="button"
                disabled={voiceBusy}
                onClick={() => void handleToggleVoiceNote()}
                aria-label={voiceRecording ? t(lang, 'stopBtn') : t(lang, 'speakBtn')}
                className={`min-w-[56px] px-3 m-1.5 rounded-lg font-semibold text-xs inline-flex flex-col items-center justify-center gap-0.5 smooth-transition cursor-pointer shrink-0 ${
                  voiceRecording
                    ? 'bg-rose-700 text-white'
                    : 'bg-emerald-50 border border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                }`}
              >
                {voiceBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : voiceRecording ? (
                  <Square className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
                <span className="text-[10px]">
                  {voiceBusy ? t(lang, 'waitBtn') : voiceRecording ? t(lang, 'stopBtn') : t(lang, 'speakBtn')}
                </span>
              </button>
            </div>
          </div>

          {/* Progressive Disclosure: Compact Crop & Plot Details Drawer */}
          <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7]">
            <button
              type="button"
              onClick={() => setShowDetailsDrawer((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-xs cursor-pointer"
            >
              <div>
                <span className="font-bold text-[#13261E]">{t(lang, 'cropPlotDetailsTitle')} </span>
                <span className="text-stone-700">
                  {isAutoCropMode
                    ? detectedOrLastCrop
                      ? `${t(lang, 'autoDetectedLabel')}: ${detectedOrLastCrop}`
                      : t(lang, 'autoDetectCropOption')
                    : activeCropName}{' '}
                  · {growthStage.replace(/_/g, ' ')} · {selectedPlot ? selectedPlot.name : t(lang, 'quickScanLabel')} ·{' '}
                  {plantCode}/{clusterCode}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 font-semibold text-[#1B4332] shrink-0 whitespace-nowrap">
                {showDetailsDrawer ? t(lang, 'hideDetails') : t(lang, 'customizeTagPlot')}
                {showDetailsDrawer ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>

            {showDetailsDrawer && (
              <div className="px-4 pb-4 pt-2 border-t border-[#E4E6DF] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'plotOptional')}</label>
                    <select
                      aria-label={t(lang, 'plotOptional')}
                      value={selectedPlotId}
                      onChange={(e) => handlePlotChange(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
                    >
                      <option value="">{t(lang, 'quickScanNoPlot')}</option>
                      {plots.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.crop})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-stone-700">{t(lang, 'cropTypeAll')}</label>
                      {cropInput !== 'Auto' && !selectedPlot && (
                        <button
                          type="button"
                          onClick={() => {
                            setCropInput('Auto');
                            setStageManuallySet(false);
                            setCropMismatch(null);
                          }}
                          className="text-[11px] font-semibold text-[#1B4332] underline cursor-pointer"
                        >
                          {t(lang, 'autoDetectCropOption').split('(')[0].trim()}
                        </button>
                      )}
                    </div>
                    <select
                      aria-label={t(lang, 'cropTypeAll')}
                      value={cropInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCropInput(val);
                        if (val === 'Auto') {
                          setStageManuallySet(false);
                          setCropMismatch(null);
                        }
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
                    >
                      <option value="Auto">{t(lang, 'autoDetectCropOption')}</option>
                      {CROP_CATEGORIES.map((category) => (
                        <optgroup key={category} label={category}>
                          {CROP_REGISTRY.filter((c) => c.category === category).map((c) => (
                            <option key={c.id} value={c.nameEn}>
                              {lang === 'kn' ? c.nameKn : c.nameEn}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      <option value="Custom">{t(lang, 'otherCropOption')}</option>
                    </select>
                  </div>

                  {cropInput === 'Custom' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'enterCropName')}</label>
                      <input
                        aria-label={t(lang, 'enterCropName')}
                        type="text"
                        value={customCrop}
                        onChange={(e) => setCustomCrop(e.target.value)}
                        placeholder="e.g., Strawberry, Dragon Fruit, Sesame, Coriander"
                        className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2 rounded-xl border border-[#E2E4DC] bg-white px-3.5 py-2.5 text-xs text-[#515C54] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong className="text-[#14241C]">{t(lang, 'growthStageLabel')}:</strong>{' '}
                      <span className="capitalize">
                        {cropProfile.stages.find((s) => s.id === growthStage)?.[lang === 'kn' ? 'labelKn' : 'labelEn'] ||
                          growthStage.replace(/_/g, ' ')}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-[#1B4332]">
                      {stageManuallySet ? 'Manual Metadata' : 'Auto / Plot'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'plantIdLabel')}</label>
                      <input
                        aria-label={t(lang, 'plantIdLabel')}
                        type="text"
                        value={plantCode}
                        onChange={(e) => setPlantCode(e.target.value)}
                        placeholder="P1"
                        className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'clusterIdLabel')}</label>
                      <input
                        aria-label={t(lang, 'clusterIdLabel')}
                        type="text"
                        value={clusterCode}
                        onChange={(e) => setClusterCode(e.target.value)}
                        placeholder="C1"
                        className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'fieldLightingLabel')}</label>
                    <select
                      aria-label={t(lang, 'fieldLightingLabel')}
                      value={lightingCondition}
                      onChange={(e) => setLightingCondition(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
                    >
                      <option value="natural_daylight">Natural Morning / Afternoon Daylight</option>
                      <option value="harsh_noon_sun">Harsh Midday Sun</option>
                      <option value="overcast_shade">Overcast / Canopy Shade</option>
                      <option value="low_light_dusk">Low Light / Dusk</option>
                    </select>
                  </div>

                  <div className="flex items-end pb-1">
                    <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={shareToCommunity}
                        onChange={(e) => setShareToCommunity(e.target.checked)}
                        className="rounded border-[#D8DBD2] text-[#1B4332]"
                      />
                      <span>{t(lang, 'optInCommunity')}</span>
                    </label>
                  </div>
                </div>

                {/* Crop Diagnostic Coverage Info */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950 space-y-1">
                  <div className="font-bold flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {cropProfile.nameEn} ({cropProfile.botanicalName})
                    </span>
                    <span className="font-mono text-[11px] text-[#1B4332]">{cropProfile.category}</span>
                  </div>
                  <p className="text-[11px]">
                    <strong>{t(lang, 'checksFor')}</strong> {cropProfile.commonRealWorldProblems.join(' · ')}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={submitting || !imageDataUrl}
              onClick={() => void handleRunScan(false)}
              className="btn-primary min-h-[46px] flex-1 px-5 text-sm whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              {submitting ? t(lang, 'analyzingCrop') : t(lang, 'detectCropProblemNow')}
            </button>
            {quality && !quality.ok && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRunScan(true)}
                className="btn-secondary min-h-[46px] px-4 whitespace-nowrap shrink-0"
              >
                {t(lang, 'saveAnywayNoDiag')}
              </button>
            )}
          </div>
        </div>

        {/* Right: Recent Scans Switcher, Photo Tips & Field Video Tools */}
        <div className="lg:col-span-5 space-y-5">
          {/* Recent Scans Quick Switcher (stores max 5 recent) */}
          <div className="card-surface rounded-2xl p-4 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#13261E]">{t(lang, 'recentCropScans')}</h2>
                <p className="text-[11px] text-stone-600">
                  {t(lang, 'recentStorageNote')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono tabular-nums text-stone-600">
                  {visibleRecentObservations.length}/5 {t(lang, 'savedCount')}
                </span>
                {visibleRecentObservations.length > 0 && (
                  confirmDeleteAllScans ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deletingAllScans}
                        onClick={() => void handleDeleteAllScans()}
                        className="px-2 py-1 rounded-lg bg-rose-700 text-white text-[11px] font-semibold hover:bg-rose-800 cursor-pointer"
                      >
                        {deletingAllScans ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAllScans(false)}
                        className="px-2 py-1 rounded-lg border border-stone-300 bg-white text-[11px] font-semibold cursor-pointer"
                      >
                        {t(lang, 'cancelBtn')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAllScans(true)}
                      className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white text-rose-800 text-[11px] font-semibold hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete All</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {visibleRecentObservations.length === 0 ? (
              <div className="rounded-xl border border-[#ECEEE7] bg-[#F8F9F5] p-4 text-xs text-stone-600">
                {t(lang, 'recentScansEmpty')}
              </div>
            ) : (
              <div className="divide-y divide-[#ECEEE7]">
                {visibleRecentObservations.map((obs) => {
                  const isActive = displayObs?.id === obs.id;
                  const obsName =
                    obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
                    String(obs.visualCondition || 'field_check').replace(/_/g, ' ');
                  const obsStruct = obs?.fusionBreakdown?.structuredScan;
                  const obsSpeciesWithBotanical =
                    obsStruct?.displayNameWithBotanical ||
                    obs?.fusionBreakdown?.detectedCropDetails?.displayNameWithBotanical ||
                    formatDisplayNameWithBotanical(
                      obsStruct?.speciesCommon || obs.crop,
                      obsStruct?.speciesScientific || obs?.fusionBreakdown?.detectedCropDetails?.botanicalName
                    );
                  const obsConf = Math.round((obs.confidence || 0) * 100);
                  return (
                    <div
                      key={obs.id}
                      className={`py-2.5 first:pt-1.5 last:pb-1.5 flex items-center justify-between gap-2 smooth-transition rounded-xl px-2 -mx-2 ${
                        isActive ? 'bg-[#EDF5EE]' : 'hover:bg-[#F7F8F4]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setLatestResult(obs);
                          setConfirmDeleteScanId(null);
                          topResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {obs.imageDataUrl ? (
                            <img
                              src={obs.imageDataUrl}
                              alt={`${obsSpeciesWithBotanical} scan thumbnail`}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-xl object-cover border border-[#E3E6DD] shrink-0 bg-[#EAECE6]"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl border border-[#E3E6DD] bg-[#EAECE6] flex items-center justify-center shrink-0">
                              <Leaf className="w-4 h-4 text-[#1B4332]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#13261E] truncate">
                              {obsSpeciesWithBotanical}
                            </div>
                            <div className="text-[11px] text-stone-600 truncate capitalize">
                              {obsName} · #{obs.id}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-mono font-semibold tabular-nums text-[#1B4332]">
                            {obsConf > 0 ? `${obsConf}%` : t(lang, 'savedCount')}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-stone-600" />
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={deletingScan}
                        onClick={() => void handleDeleteScan(obs.id)}
                        aria-label={`${t(lang, 'deleteBtn')} ${obs.crop} #${obs.id}`}
                        title={t(lang, 'deleteBtn')}
                        className="min-h-[44px] min-w-[44px] rounded-xl border border-transparent hover:border-rose-200 hover:bg-rose-50 text-rose-800 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Compact Photo Tips Accordion */}
          <div className="card-surface rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPhotoTips((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F8F9F5] smooth-transition cursor-pointer"
            >
              <div>
                <div className="text-sm font-bold text-[#13261E]">
                  {t(lang, 'photoTipsTitle')}
                </div>
                <div className="text-xs text-stone-600 mt-0.5">
                  {t(lang, 'photoTipsSub')}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] shrink-0 whitespace-nowrap">
                {showPhotoTips ? t(lang, 'hideBtn') : t(lang, 'showTips')}
                {showPhotoTips ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>

            {showPhotoTips && (
              <div className="px-5 pb-5 pt-2 border-t border-[#ECEEE7] space-y-4">
                <ul className="space-y-2 text-xs text-stone-700">
                  <li className="flex items-start gap-2">
                    <ChevronRight className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                    <span>{t(lang, 'captureTip1')}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ChevronRight className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                    <span>{t(lang, 'captureTip2')}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ChevronRight className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                    <span>{t(lang, 'captureTip3')}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ChevronRight className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                    <span>{t(lang, 'captureTip4')}</span>
                  </li>
                </ul>

                <div className="pt-2 border-t border-[#ECEEE7] space-y-2">
                  <div className="text-xs font-semibold text-stone-700">{t(lang, 'angleChecklistTitle')}</div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {ANGLE_CHECKLIST.map((a, idx) => (
                      <label key={a.id} className="flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(checkedAngles[a.id])}
                          onChange={(e) => setCheckedAngles((prev) => ({ ...prev, [a.id]: e.target.checked }))}
                          className="rounded border-[#D8DBD2] text-[#1B4332]"
                        />
                        <span>{lang === 'kn' ? a.kn : trAngles[idx] || a.en}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="rounded-xl overflow-hidden border border-[#E3E6DD] bg-[#F8F9F5]">
                    <img
                      src={healthyBlossomAssetUrl}
                      alt="Healthy specimen reference"
                      referrerPolicy="no-referrer"
                      className="w-full h-24 object-cover"
                    />
                    <div className="p-2 text-[11px] font-medium text-emerald-900">{t(lang, 'refHealthy')}</div>
                  </div>
                  <div className="rounded-xl overflow-hidden border border-[#E3E6DD] bg-[#F8F9F5]">
                    <img
                      src={sampleLeafAssetUrl}
                      alt="Detected symptom reference"
                      referrerPolicy="no-referrer"
                      className="w-full h-24 object-cover"
                    />
                    <div className="p-2 text-[11px] font-medium text-amber-900">{t(lang, 'refSymptom')}</div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Field Video Walk-Through */}
          <div className="card-surface rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowVideoTools((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F8F9F5] smooth-transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Film className="w-4 h-4 text-[#1B4332] shrink-0" />
                <div>
                  <div className="text-sm font-bold text-[#13261E]">
                    {t(lang, 'fieldVideoTitle')}
                  </div>
                  <div className="text-xs text-stone-600 mt-0.5">
                    {t(lang, 'fieldVideoSub')}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] shrink-0 whitespace-nowrap">
                {showVideoTools ? t(lang, 'hideBtn') : t(lang, 'openBtn')}
                {showVideoTools ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>

            {showVideoTools && (
              <div className="px-5 pb-5 pt-3 border-t border-[#EFEFEF] space-y-3">
                <input aria-label="Upload field walk-through video" ref={videoInputRef} type="file" accept="video/mp4,video/webm" onChange={handleVideoAnalyze} className="hidden" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={videoBusy}
                    onClick={() => videoInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D8DBD2] text-xs font-semibold text-[#13261E] hover:bg-stone-50 cursor-pointer whitespace-nowrap"
                  >
                    {videoBusy ? t(lang, 'processingVideo') : t(lang, 'analyzeFieldVideo')}
                  </button>
                  {(videoPreviewUrl || videoAnalysis) && (
                    <button
                      type="button"
                      onClick={handleClearSelectedVideo}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-rose-200 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Video</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-stone-600">MP4 or WebM · max 45 seconds · max 12 MB</p>
                {videoPreviewUrl && (
                  <div className="space-y-1.5">
                    {videoFileName && <div className="text-[11px] font-mono text-stone-600 truncate">{videoFileName}</div>}
                    <video
                      src={videoPreviewUrl}
                      controls
                      className="w-full max-h-48 rounded-xl border border-[#E4E6DF] bg-black"
                    />
                  </div>
                )}
                {videoAnalysis && (
                  <div className="rounded-xl bg-[#FAFAF7] border border-[#E4E6DF] p-3 text-xs text-stone-700 whitespace-pre-wrap">
                    {trVideoAnalysis || videoAnalysis.analysis}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Show 3-Part Instant Verdict Deck / Mobile Diagnosis Report below capture card when viewing previous scan */}
      {!latestResult && mobileDiagnosisSection}
      {!latestResult && instantDeckSection}

      {/* Expandable Deeper Agronomy Report (Weather, Severity Meter, Chemical Guardrails, History Progression) */}
      {displayObs && !isInvalidPlantResult && showFullReport && (
        <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Severity Meter + Threshold */}
            <div className="lg:col-span-5 space-y-4">
              {/* Severity Meter & Actionable Economic Threshold */}
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#13261E]">{t(lang, 'severityMeterTitle')}</span>
                  <span className="text-xs font-bold text-[#13261E]">{severityMeta.label}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { idx: 1, title: t(lang, 'sevLow') },
                    { idx: 2, title: t(lang, 'sevModerate') },
                    { idx: 3, title: t(lang, 'sevCritical') },
                  ].map((seg) => {
                    const active = severityMeta.segments >= seg.idx;
                    const fill =
                      !active
                        ? 'bg-stone-200'
                        : severityMeta.segments === 3
                          ? 'bg-rose-600'
                          : severityMeta.segments === 2
                            ? 'bg-amber-500'
                            : 'bg-emerald-600';
                    return (
                      <div key={seg.idx} className="space-y-1">
                        <div className={`h-2.5 rounded-sm ${fill}`} />
                        <div className="text-[10px] font-mono text-stone-600 text-center">{seg.title}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-[#13261E]">
                  <strong>{t(lang, 'economicThresholdLabel')} </strong>
                  <span>{trEconThresh || economicThresholdText}</span>
                </div>
              </div>

              {(trCues.length > 0 || evidenceObservations.length > 0) && (
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 space-y-1.5">
                  <div className="font-semibold text-[#13261E] flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-emerald-700" />
                    {t(lang, 'observedTissueMarkers')}
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-stone-600">
                    {(trCues.length > 0 ? trCues : evidenceObservations).map((ev, idx) => (
                      <li key={idx}>{ev}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Right Column: Weather Risk Advisory + Safe Organic & Chemical Guardrails + History Progression */}
            <div className="lg:col-span-7 space-y-4">
              {weatherAdvisory?.available && (
                <div
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    weatherAdvisory.heatBlossomDrop48hRisk || weatherAdvisory.sprayWindowStatus === 'avoid_wind' || weatherAdvisory.sprayWindowStatus === 'avoid_rain'
                      ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                      : 'border-emerald-200 bg-emerald-50/50 text-emerald-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm flex items-center gap-2">
                      <Wind className="w-4 h-4 shrink-0" />
                      <span>{t(lang, 'weatherLinkedAlertTitle')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenWeatherTab}
                      className="text-xs font-semibold underline cursor-pointer"
                    >
                      {t(lang, 'openWeatherMapBtn')}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    <div className="rounded-lg bg-white/80 border border-black/10 px-2.5 py-1.5">
                      <div className="text-[10px] text-stone-600 uppercase">Wind</div>
                      <div className="font-bold">{weatherAdvisory.currentWindKmh ?? '—'} km/h</div>
                    </div>
                    <div className="rounded-lg bg-white/80 border border-black/10 px-2.5 py-1.5">
                      <div className="text-[10px] text-stone-600 uppercase">48h Max</div>
                      <div className="font-bold">{weatherAdvisory.next48hMaxTempC ?? '—'}°C</div>
                    </div>
                    <div className="rounded-lg bg-white/80 border border-black/10 px-2.5 py-1.5">
                      <div className="text-[10px] text-stone-600 uppercase">48h Rain</div>
                      <div className="font-bold">{weatherAdvisory.next48hRainMm ?? 0} mm</div>
                    </div>
                  </div>
                  <p className="text-xs font-medium leading-relaxed">{trSprayMsg || weatherAdvisory.sprayWindowMessage}</p>
                  {weatherAdvisory.heatBlossomDrop48hRisk && (
                    <div className="rounded-lg bg-rose-50 border border-rose-300 px-3 py-2 text-xs text-rose-950 font-semibold">
                      {trHeatMsg || weatherAdvisory.heatBlossomDropMessage}
                    </div>
                  )}
                </div>
              )}

              {/* Chemical Control Options & Safety Guardrails */}
              {displayObs.safeNextSteps && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                  {(displayObs.safeNextSteps.chemicalControlGuardrails || stage3?.chemicalControlGuardrails) && (
                    <div className="rounded-xl border border-amber-200 bg-white p-3.5 space-y-2 text-xs text-stone-700">
                      <div className="font-bold text-[#13261E] flex items-center gap-1.5">
                        <FlaskConical className="w-4 h-4 text-amber-700" />
                        <span>{t(lang, 'chemGuardrailsTitle')}</span>
                      </div>
                      {(() => {
                        const cg =
                          displayObs.safeNextSteps.chemicalControlGuardrails || stage3?.chemicalControlGuardrails;
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            <div className="rounded-lg bg-stone-50 border border-stone-200 p-2.5">
                              <div className="text-[10px] font-mono uppercase text-stone-600">{t(lang, 'activeIngredientClass')}</div>
                              <div className="font-semibold text-[#13261E] mt-0.5">{trCgIngredient || cg.activeIngredientClass}</div>
                            </div>
                            <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5">
                              <div className="text-[10px] font-mono uppercase text-amber-900">{t(lang, 'preHarvestInterval')}</div>
                              <div className="font-semibold text-amber-950 mt-0.5">{trCgPhi || cg.preHarvestInterval}</div>
                            </div>
                            <div className="rounded-lg bg-stone-50 border border-stone-200 p-2.5 sm:col-span-2">
                              <div className="text-[10px] font-mono uppercase text-stone-600">{t(lang, 'perLiterRule')}</div>
                              <div className="text-[#13261E] mt-0.5">{trCgDilution || cg.dilutionPerLiterRule}</div>
                            </div>
                            <div className="text-[11px] text-stone-600 sm:col-span-2">{trCgNote || cg.safetyNote}</div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2 text-[11px] text-stone-600 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" />
                    <span>
                      {trSafetyDisc ||
                        (lang === 'kn'
                          ? displayObs.safeNextSteps.safetyDisclaimerKn
                          : displayObs.safeNextSteps.safetyDisclaimerEn)}
                    </span>
                  </div>
                </div>
              )}

              {/* Scan History & Progression Tracking (Compare Today vs Earlier Scan) */}
              {comparedPriorObs && progressionStatus && (
                <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm text-[#13261E] flex items-center gap-1.5">
                      <GitCompare className="w-4 h-4 text-emerald-800" />
                      <span>
                        {t(lang, 'scanHistoryTitle')} ({displayObs.crop})
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${progressionStatus.badge}`}>
                      {trProgressionLabel || progressionStatus.label}
                    </span>
                  </div>

                  {priorPlantScans.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {priorPlantScans.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setCompareObsId(p.id)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-mono cursor-pointer ${
                            comparedPriorObs.id === p.id
                              ? 'bg-[#1B4332] text-white border-[#1B4332]'
                              : 'bg-white text-stone-700 border-stone-300'
                          }`}
                        >
                          {String(p.capturedAt || p.createdAt).slice(0, 10)} (#{p.id})
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl border border-stone-200 bg-white p-3 space-y-2">
                      <div className="font-mono text-[11px] text-stone-600">
                        {String(comparedPriorObs.capturedAt || comparedPriorObs.createdAt).slice(0, 10)}
                      </div>
                      {comparedPriorObs.imageDataUrl && (
                        <img
                          src={comparedPriorObs.imageDataUrl}
                          alt="Previous scan"
                          className="w-full h-28 object-cover rounded-lg border border-stone-200"
                        />
                      )}
                      <div className="font-bold text-[#13261E] capitalize">
                        {comparedPriorObs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
                          String(comparedPriorObs.visualCondition || 'uncertain').replace(/_/g, ' ')}
                      </div>
                      <div className="text-stone-600 font-mono tabular-nums">
                        {Math.round((comparedPriorObs.confidence || 0) * 100)}% ·{' '}
                        {comparedPriorObs?.fusionBreakdown?.stage3VisualAssessment?.severityLevel || 'n/a'}
                      </div>
                    </div>

                    <div className="rounded-xl border border-emerald-300 bg-white p-3 space-y-2">
                      <div className="font-mono text-[11px] text-emerald-800 font-semibold">
                        {String(displayObs.capturedAt || displayObs.createdAt).slice(0, 10)}
                      </div>
                      {displayObs.imageDataUrl && (
                        <img
                          src={displayObs.imageDataUrl}
                          alt="Current scan"
                          className="w-full h-28 object-cover rounded-lg border border-stone-200"
                        />
                      )}
                      <div className="font-bold text-[#13261E] capitalize">{trProblemName || detectedProblemName}</div>
                      <div className="text-stone-600 font-mono tabular-nums">
                        {Math.round((displayObs.confidence || 0) * 100)}% · {severityMeta.label}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Plant Doctor Reference Guides: Common Symptoms, When to Worry Triage & FAQ */}
      <PlantDoctorGuides
        lang={lang}
        onStartScan={() => {
          captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          setLiveCameraOpen(true);
        }}
        onJumpToInvestigation={(symptoms, note) =>
          onOpenInvestigation(displayObs, { symptoms, note })
        }
      />
    </div>
  );
};
