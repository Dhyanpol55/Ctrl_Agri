import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileWarning,
  Film,
  HelpCircle,
  Info,
  Loader2,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Upload,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { CROP_CATEGORIES, CROP_REGISTRY, getCropProfile } from '../shared/cropRegistry.ts';
import { Language, t } from '../shared/translations.ts';
import { apiFetch } from '../lib/api.ts';
import {
  compressAndAssessImage,
  enqueueOfflineObservation,
  QualityAssessmentResult,
} from '../lib/offlineQueue.ts';
import { playBase64WavAudio } from '../lib/audioClient.ts';
import { QuickStartTourModal } from './QuickStartTourModal.tsx';
import { LiveCameraCapture } from './LiveCameraCapture.tsx';

interface ScanWorkspaceProps {
  lang: Language;
  lowDataMode: boolean;
  communityConsent: boolean;
  isOnline: boolean;
  plots: any[];
  plants: any[];
  observations: any[];
  onRefreshData: () => Promise<void>;
  onOpenInvestigation: (obs?: any) => void;
}

const ANGLE_CHECKLIST = [
  { id: 'cluster', en: 'Whole affected plant part (leaf, fruit, or flower cluster, 15–25 cm)', kn: 'ಪೂರ್ಣ ಬಾಧಿತ ಭಾಗ (ಎಲೆ, ಕಾಯಿ ಅಥವಾ ಹೂವು)' },
  { id: 'closeup', en: 'Close-up of spots, lesions, curling, or insects', kn: 'ಚುಕ್ಕೆ, ಮಚ್ಚೆ ಅಥವಾ ಕೀಟಗಳ ಹತ್ತಿರದ ಚಿತ್ರ' },
  { id: 'underside', en: 'Underside of leaf / bud base', kn: 'ಎಲೆಯ ಕೆಳಭಾಗ / ಮೊಗ್ಗಿನ ಬುಡ' },
  { id: 'healthy_ref', en: 'Healthy comparison on the same plant', kn: 'ಅದೇ ಗಿಡದ ಆರೋಗ್ಯಕರ ಭಾಗ' },
];

export const ScanWorkspace: React.FC<ScanWorkspaceProps> = ({
  lang,
  lowDataMode,
  communityConsent,
  isOnline,
  plots,
  observations,
  onRefreshData,
  onOpenInvestigation,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedPlotId, setSelectedPlotId] = useState<string>('');
  const [cropInput, setCropInput] = useState<string>('Tomato');
  const [customCrop, setCustomCrop] = useState<string>('');
  const [growthStage, setGrowthStage] = useState<string>('flowering');
  const [plantCode, setPlantCode] = useState<string>('P1');
  const [clusterCode, setClusterCode] = useState<string>('C1');
  const [notes, setNotes] = useState<string>('');
  const [lightingCondition, setLightingCondition] = useState<string>('natural_daylight');
  const [shareToCommunity, setShareToCommunity] = useState<boolean>(communityConsent);
  const [useHighAccuracyModel, setUseHighAccuracyModel] = useState<boolean>(true);
  const [checkedAngles, setCheckedAngles] = useState<Record<string, boolean>>({ cluster: true });

  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [compressedBytes, setCompressedBytes] = useState<number>(0);
  const [quality, setQuality] = useState<QualityAssessmentResult | null>(null);
  const [identifyingCrop, setIdentifyingCrop] = useState<boolean>(false);
  const [cropSuggestion, setCropSuggestion] = useState<{
    isPlant: boolean;
    suggestedCrop: string;
    matchedRegistryCrop: string | null;
    botanicalName: string;
    plantPart: string;
    confidence: number;
    visualCue: string;
    alternatives: Array<{ crop: string; confidence: number }>;
  } | null>(null);
  const [identifyError, setIdentifyError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [latestResult, setLatestResult] = useState<any | null>(observations[0] || null);

  // Audio TTS state
  const [ttsLoading, setTtsLoading] = useState<boolean>(false);
  const [showQuickStartTour, setShowQuickStartTour] = useState<boolean>(false);
  const [liveCameraOpen, setLiveCameraOpen] = useState<boolean>(false);
  const [cameraSource, setCameraSource] = useState<'device_camera_live' | 'mobile_web'>('mobile_web');

  // Video analysis & training video generation
  const [videoAnalysis, setVideoAnalysis] = useState<{ modelUsed: string; analysis: string } | null>(null);
  const [videoBusy, setVideoBusy] = useState<boolean>(false);
  const [genPrompt, setGenPrompt] = useState<string>(
    'Farmer holding a phone 20 cm from tomato and marigold leaves in morning daylight demonstrating steady focus for scouting'
  );
  const [genAspect, setGenAspect] = useState<'16:9' | '9:16'>('16:9');
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string>('');

  const activeCropName = cropInput === 'Custom' ? customCrop.trim() || 'Field Crop' : cropInput;
  const cropProfile = useMemo(() => getCropProfile(activeCropName), [activeCropName]);
  const selectedPlot = useMemo(
    () => plots.find((p) => String(p.id) === selectedPlotId) || null,
    [plots, selectedPlotId]
  );

  const applyCropSelection = (cropName: string) => {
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
  };

  const handlePlotChange = (plotIdStr: string) => {
    setSelectedPlotId(plotIdStr);
    const p = plots.find((x) => String(x.id) === plotIdStr);
    if (p) {
      applyCropSelection(p.crop);
      setGrowthStage(p.growthStage || 'flowering');
    }
  };

  const runAutoCropIdentification = async (dataUrl: string) => {
    if (!isOnline || !dataUrl) return;
    setIdentifyingCrop(true);
    setIdentifyError('');
    try {
      const res = await apiFetch('/api/v1/crops/identify', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: dataUrl, language: lang }),
      });
      if (res?.identification) {
        setCropSuggestion(res.identification);
        if (res.identification.isPlant && res.identification.confidence >= 0.45) {
          applyCropSelection(res.identification.suggestedCrop);
        }
      }
    } catch (err: any) {
      setIdentifyError(err?.message || 'Automatic crop identification unavailable right now.');
    } finally {
      setIdentifyingCrop(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorBanner('');
    setStatusBanner('');
    setCropSuggestion(null);
    setIdentifyError('');
    setLatestResult(null);
    setLiveCameraOpen(false);
    setCameraSource('mobile_web');
    try {
      const processed = await compressAndAssessImage(file, lowDataMode);
      setImageDataUrl(processed.dataUrl);
      setCompressedBytes(processed.byteSize);
      setQuality(processed.quality);
      // Immediately run ML crop identification before showing diagnostic results
      void runAutoCropIdentification(processed.dataUrl);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not process selected photo.');
    }
  };

  const executeScanSubmission = async (params: {
    dataUrl: string;
    qualityResult: QualityAssessmentResult | null;
    source: 'device_camera_live' | 'mobile_web';
    cropOverride?: string;
    forceSaveRejected?: boolean;
  }) => {
    setErrorBanner('');
    setStatusBanner('');
    if (!params.dataUrl) {
      setErrorBanner('Please capture or choose a crop photo first.');
      return;
    }

    const clientUuid = `obs_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      clientUuid,
      plotId: selectedPlot?.id ?? null,
      plantCode: plantCode.trim() || 'P1',
      clusterCode: clusterCode.trim() || 'C1',
      crop: params.cropOverride || activeCropName,
      growthStage,
      language: lang,
      imageDataUrl: params.dataUrl,
      notes,
      consentForCommunity: shareToCommunity,
      lightingCondition,
      cameraType: params.source,
      latitude: selectedPlot?.latitude ?? 15.8497,
      longitude: selectedPlot?.longitude ?? 74.4977,
      clientQualityScore: params.qualityResult?.score ?? 1,
      clientQualityIssues: params.qualityResult?.issues ?? [],
      clientQualityRejected: params.qualityResult ? !params.qualityResult.ok && !params.forceSaveRejected : false,
      useHighAccuracyModel,
    };

    if (!isOnline) {
      await enqueueOfflineObservation({
        ...payload,
        syncStatus: 'waiting_for_internet',
        capturedAt: new Date().toISOString(),
      });
      setStatusBanner(t(lang, 'offlineNotice'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/v1/observations', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setLatestResult(res.observation);
      if (res.aiWarning) {
        setErrorBanner(
          `Saved safely with AI notice: ${res.aiWarning} You can retry in Standard (gemini-4-hydrogen) mode or submit directly for Expert Review.`
        );
      } else {
        setStatusBanner('Crop health scan complete and saved.');
      }
      await onRefreshData();
    } catch (err: any) {
      await enqueueOfflineObservation({
        ...payload,
        syncStatus: 'failed',
        errorMessage: err?.message,
        capturedAt: new Date().toISOString(),
      });
      setErrorBanner(`Upload failed (${err?.message}). Photo was preserved safely in your local offline queue.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunScan = async (forceSaveRejected = false) => {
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
    quality: QualityAssessmentResult;
    autoDetect: boolean;
  }) => {
    setErrorBanner('');
    setStatusBanner('');
    setCropSuggestion(null);
    setIdentifyError('');
    setLatestResult(null);
    setLiveCameraOpen(false);
    setCameraSource('device_camera_live');
    setImageDataUrl(captured.dataUrl);
    setCompressedBytes(captured.byteSize);
    setQuality(captured.quality);

    // Run ML crop identification immediately
    let detectedCrop = activeCropName;
    if (isOnline && captured.dataUrl) {
      setIdentifyingCrop(true);
      try {
        const res = await apiFetch('/api/v1/crops/identify', {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: captured.dataUrl, language: lang }),
        });
        if (res?.identification) {
          setCropSuggestion(res.identification);
          if (res.identification.isPlant && res.identification.confidence >= 0.45) {
            applyCropSelection(res.identification.suggestedCrop);
            detectedCrop = res.identification.suggestedCrop;
          }
        }
      } catch (err: any) {
        setIdentifyError(err?.message || 'Automatic crop identification unavailable right now.');
      } finally {
        setIdentifyingCrop(false);
      }
    }

    if (captured.autoDetect && captured.quality.ok) {
      await executeScanSubmission({
        dataUrl: captured.dataUrl,
        qualityResult: captured.quality,
        source: 'device_camera_live',
        cropOverride: detectedCrop,
      });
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
      setErrorBanner(err?.message || 'Could not submit expert case.');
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
      setStatusBanner(`48-hour follow-up scheduled for ${due}. Visit Reminders & Guide to export (.ics) to your phone calendar.`);
      await onRefreshData();
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not create follow-up.');
    }
  };

  const handleSpeakGuidance = async (obs: any, targetLang: Language) => {
    const steps = obs?.safeNextSteps;
    const fb = obs?.fusionBreakdown;
    const problemName = fb?.stage3VisualAssessment?.detectedProblemName || '';
    const text =
      targetLang === 'kn'
        ? `${problemName ? `${problemName}. ` : ''}${fb?.plainExplanationKn || obs.uncertaintyReason || ''}. ${(steps?.immediateInspectionKn || []).join('. ')}`
        : `${problemName ? `${problemName}. ` : ''}${fb?.plainExplanationLocal || fb?.plainExplanationEn || obs.uncertaintyReason || ''}. ${(steps?.immediateInspectionEn || []).join('. ')}`;
    if (!text.trim()) return;
    setTtsLoading(true);
    setErrorBanner('');
    try {
      const res = await apiFetch('/api/v1/audio/tts', {
        method: 'POST',
        body: JSON.stringify({ text: text.slice(0, 1000), language: targetLang }),
      });
      await playBase64WavAudio(res.base64Audio, res.mimeType);
    } catch (err: any) {
      setErrorBanner(`Voice guidance unavailable: ${err?.message}`);
    } finally {
      setTtsLoading(false);
    }
  };

  const handleVideoAnalyze = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 12_000_000) {
      setErrorBanner('Please select a short field video clip under 12 MB.');
      return;
    }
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
        body: JSON.stringify({ videoBase64: base64, mimeType: file.type || 'video/mp4', crop: activeCropName }),
      });
      setVideoAnalysis(res);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Video analysis failed.');
    } finally {
      setVideoBusy(false);
    }
  };

  const handleGenerateTrainingVideo = async () => {
    setVideoBusy(true);
    setErrorBanner('');
    try {
      const res = await apiFetch('/api/v1/media/generate-video', {
        method: 'POST',
        body: JSON.stringify({ prompt: genPrompt, aspectRatio: genAspect }),
      });
      if (res.videoBase64) {
        setGeneratedVideoUrl(`data:${res.mimeType};base64,${res.videoBase64}`);
      } else if (res.videoUri) {
        setGeneratedVideoUrl(res.videoUri);
      }
    } catch (err: any) {
      setErrorBanner(err?.message || 'Training video generation failed.');
    } finally {
      setVideoBusy(false);
    }
  };

  const displayObs = latestResult || observations[0] || null;
  const bbox = displayObs?.boundingRegion;
  const stage3 = displayObs?.fusionBreakdown?.stage3VisualAssessment;
  const detectedProblemName =
    stage3?.detectedProblemName ||
    String(displayObs?.visualCondition || 'uncertain').replace(/_/g, ' ');
  const evidenceObservations: string[] = stage3?.evidenceObservations || [];

  return (
    <div className="space-y-6">
      {/* Field Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="p-6 sm:p-8 lg:col-span-7 flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-mono uppercase tracking-wider text-emerald-800">
                Real-World Crop Diagnostics · All Crops Supported · {isOnline ? 'Online' : 'Offline Mode'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#13261E]">
                {t(lang, 'heroTitle')}
              </h2>
              <p className="text-sm text-stone-600 max-w-2xl leading-relaxed">
                {t(lang, 'heroSubtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setLiveCameraOpen(true)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] text-white font-semibold text-sm inline-flex items-center gap-2 hover:bg-[#13261E] transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Use Device Camera
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-stone-300 bg-white text-[#13261E] font-semibold text-sm inline-flex items-center gap-2 hover:bg-stone-50 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 text-emerald-800" />
                Upload Photo
              </button>
              <button
                type="button"
                onClick={() => onOpenInvestigation(displayObs)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-stone-300 bg-white text-[#13261E] font-semibold text-sm inline-flex items-center gap-2 hover:bg-stone-50 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-600" />
                {t(lang, 'ctaInvestigate')}
              </button>
              <button
                type="button"
                onClick={() => setShowQuickStartTour(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50/70 text-[#13261E] font-semibold text-sm inline-flex items-center gap-2 hover:bg-emerald-100/70 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-emerald-800" />
                {t(lang, 'quickStartTour')}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[210px] bg-stone-100">
            <img
              src="/src/assets/images/hero_marigold_field_1795686636784.jpg"
              alt="Agricultural crop field in morning daylight"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-4 text-white text-xs">
              <div className="font-semibold">All Major Crops Ready: Vegetables · Fruits · Flowers</div>
              <div className="text-stone-200">Cereals · Pulses · Spices · Cash Crops · Any Custom Crop</div>
            </div>
          </div>
        </div>
      </section>

      {statusBanner && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
          <span>{statusBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Main Capture & Guided Collection Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Capture & Crop Selector */}
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-[#13261E]">
                1. Crop Photo Capture & Real-World Problem Check
              </h3>
              <p className="text-xs text-stone-500">
                {lowDataMode
                  ? 'Low-Data Mode ON: auto-compressed under ~180 KB JPEG'
                  : 'Standard compression under ~580 KB JPEG · Works for leaves, fruits, stems & flowers'}
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={useHighAccuracyModel}
                onChange={(e) => setUseHighAccuracyModel(e.target.checked)}
                className="rounded border-stone-300 text-emerald-800"
              />
              <span>High-Accuracy Vision (gemini-4-neon)</span>
            </label>
          </div>

          {/* Plot & Crop selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Plot (Optional)</label>
              <select
                value={selectedPlotId}
                onChange={(e) => handlePlotChange(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Quick Scan (No Plot Assigned)</option>
                {plots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.crop})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Crop Type (All Crops)</label>
              <select
                value={cropInput}
                onChange={(e) => setCropInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                {CROP_CATEGORIES.map((category) => (
                  <optgroup key={category} label={category}>
                    {CROP_REGISTRY.filter((c) => c.category === category).map((c) => (
                      <option key={c.id} value={c.nameEn}>
                        {lang === 'kn' ? c.nameKn : c.nameEn}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="Custom">Other Crop (Enter Any Crop Name)</option>
              </select>
            </div>

            {cropInput === 'Custom' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-700 mb-1">Enter Crop Name</label>
                <input
                  type="text"
                  value={customCrop}
                  onChange={(e) => setCustomCrop(e.target.value)}
                  placeholder="e.g., Strawberry, Dragon Fruit, Sesame, Coriander"
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 px-3 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Growth Stage</label>
              <select
                value={growthStage}
                onChange={(e) => setGrowthStage(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                {cropProfile.stages.map((st) => (
                  <option key={st.id} value={st.id}>
                    {lang === 'kn' ? st.labelKn : st.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Plant ID</label>
                <input
                  type="text"
                  value={plantCode}
                  onChange={(e) => setPlantCode(e.target.value)}
                  placeholder="P1"
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Cluster / Zone ID</label>
                <input
                  type="text"
                  value={clusterCode}
                  onChange={(e) => setClusterCode(e.target.value)}
                  placeholder="C1"
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 px-3 text-sm font-mono"
                />
              </div>
            </div>
          </div>

          {/* Crop Diagnostic Coverage Card (Never Experimental) */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs leading-relaxed text-emerald-950 space-y-1">
            <div className="font-bold uppercase tracking-wide flex flex-wrap items-center justify-between gap-2">
              <span>
                {cropProfile.nameEn} ({cropProfile.botanicalName})
              </span>
              <span className="font-mono text-[11px] text-emerald-800">{cropProfile.category} · Full Detection</span>
            </div>
            <p>{lang === 'kn' ? cropProfile.scoutingNoteKn : cropProfile.scoutingNoteEn}</p>
            <div className="text-[11px] text-emerald-900">
              <strong>Checks for:</strong> {cropProfile.commonRealWorldProblems.join(' · ')}
            </div>
          </div>

          {/* Image File Input & Preview */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileSelected}
            className="hidden"
          />

          {liveCameraOpen ? (
            <LiveCameraCapture
              lowDataMode={lowDataMode}
              onCapture={handleLiveCameraCapture}
              onClose={() => setLiveCameraOpen(false)}
              onFallbackUpload={() => fileInputRef.current?.click()}
            />
          ) : (
            <div className="border-2 border-dashed border-stone-300 rounded-2xl p-4 bg-stone-50/60">
              {!imageDataUrl ? (
                <div className="text-center py-6 space-y-3">
                  <Camera className="w-8 h-8 mx-auto text-emerald-800" />
                  <div className="text-sm font-semibold text-[#13261E]">
                    {lang === 'kn' ? 'ಬೆಳೆಯ ಫೋಟೋ ತೆಗೆಯಿರಿ ಅಥವಾ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ' : 'Detect with Your Device Camera or Upload a Crop Photo'}
                  </div>
                  <p className="text-xs text-stone-500 max-w-md mx-auto">
                    Open your live camera for real-time focus &amp; light checks before crop identification and pest/disease detection.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setLiveCameraOpen(true)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      Use Device Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 bg-white text-[#13261E] text-sm font-semibold inline-flex items-center gap-2 hover:bg-stone-50 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Upload Photo
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-xl overflow-hidden bg-black/5 max-h-[320px] flex items-center justify-center">
                    <img src={imageDataUrl} alt="Captured crop preview" className="max-h-[320px] object-contain" />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 font-mono">
                    <span>
                      Size: {Math.round(compressedBytes / 1024)} KB · {quality?.width}×{quality?.height}px
                    </span>
                    <span>
                      Clarity: {quality ? `${Math.round(quality.score * 100)}%` : '—'} · Brightness: {quality?.meanBrightness}
                    </span>
                    <div className="flex items-center gap-3 font-sans">
                      <button
                        type="button"
                        onClick={() => setLiveCameraOpen(true)}
                        className="text-emerald-800 font-semibold underline cursor-pointer"
                      >
                        Retake with Camera
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-stone-700 font-semibold underline cursor-pointer"
                      >
                        Upload Different
                      </button>
                    </div>
                  </div>

                {quality && !quality.ok && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 space-y-2">
                    <div className="font-bold flex items-center gap-1.5">
                      <FileWarning className="w-4 h-4" />
                      Image Quality Pre-Check Rejected ({quality.issues.join(', ')})
                    </div>
                    <p>{lang === 'kn' ? quality.guidanceKn : quality.guidanceEn}</p>
                  </div>
                )}

                {/* Instant ML Crop Identification Card (Runs Before Diagnostic Results) */}
                {identifyingCrop && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-800 shrink-0" />
                    <span>Identifying likely crop species from your photo before diagnosis...</span>
                  </div>
                )}

                {!identifyingCrop && cropSuggestion && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3.5 text-xs text-emerald-950 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <ScanSearch className="w-4 h-4 text-emerald-800 shrink-0" />
                        <span>
                          {cropSuggestion.isPlant
                            ? `Auto-Detected Crop: ${cropSuggestion.suggestedCrop}`
                            : 'No Plant / Crop Detected in Photo'}
                        </span>
                        {cropSuggestion.botanicalName && cropSuggestion.isPlant ? (
                          <span className="font-normal text-emerald-800">({cropSuggestion.botanicalName})</span>
                        ) : null}
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-emerald-900">
                        {Math.round(cropSuggestion.confidence * 100)}% match · {String(cropSuggestion.plantPart).replace(/_/g, ' ')}
                      </span>
                    </div>
                    {cropSuggestion.visualCue && (
                      <p className="text-stone-700 leading-relaxed">{cropSuggestion.visualCue}</p>
                    )}
                    {cropSuggestion.isPlant && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => applyCropSelection(cropSuggestion.suggestedCrop)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            activeCropName.toLowerCase() === cropSuggestion.suggestedCrop.toLowerCase()
                              ? 'bg-[#1B4332] text-white border-[#1B4332]'
                              : 'bg-white text-[#13261E] border-stone-300 hover:bg-stone-50'
                          }`}
                        >
                          Use {cropSuggestion.suggestedCrop}
                        </button>
                        {(cropSuggestion.alternatives || [])
                          .filter((alt) => alt.crop.toLowerCase() !== cropSuggestion.suggestedCrop.toLowerCase())
                          .map((alt, idx) => (
                            <button
                              key={`${alt.crop}-${idx}`}
                              type="button"
                              onClick={() => applyCropSelection(alt.crop)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                                activeCropName.toLowerCase() === alt.crop.toLowerCase()
                                  ? 'bg-[#1B4332] text-white border-[#1B4332]'
                                  : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                              }`}
                            >
                              {alt.crop} ({Math.round(alt.confidence * 100)}%)
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {!identifyingCrop && identifyError && (
                  <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-[11px] text-stone-600 flex items-center justify-between gap-2">
                    <span>Auto crop suggestion skipped: {identifyError}</span>
                    <button
                      type="button"
                      onClick={() => runAutoCropIdentification(imageDataUrl)}
                      className="text-emerald-800 font-semibold underline cursor-pointer shrink-0"
                    >
                      Retry Identify
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* Notes & Lighting */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Field Lighting</label>
              <select
                value={lightingCondition}
                onChange={(e) => setLightingCondition(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="natural_daylight">Natural Morning / Afternoon Daylight</option>
                <option value="harsh_noon_sun">Harsh Midday Sun</option>
                <option value="overcast_shade">Overcast / Canopy Shade</option>
                <option value="low_light_dusk">Low Light / Dusk</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareToCommunity}
                  onChange={(e) => setShareToCommunity(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-800"
                />
                <span>Opt-in anonymized village trend aggregation</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Field Notes (Any Language)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Leaves curling upward on new shoots, brown rings on lower leaves..."
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={submitting || !imageDataUrl}
              onClick={() => handleRunScan(false)}
              className="min-h-[46px] flex-1 px-5 py-2.5 rounded-xl bg-[#1B4332] text-white font-semibold text-sm disabled:opacity-50 hover:bg-[#13261E] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {!isOnline ? <WifiOff className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
              {submitting
                ? 'Detecting Real-World Crop Problem...'
                : !isOnline
                  ? 'Save Offline to Queue'
                  : 'Detect Crop Problem Now'}
            </button>
            {quality && !quality.ok && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRunScan(true)}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
              >
                Save Anyway (No Diagnosis)
              </button>
            )}
          </div>
        </div>

        {/* Right: Guided Field Image Collection Assistant */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#13261E]">{t(lang, 'captureGuideTitle')}</h3>
              <button
                type="button"
                onClick={() => setShowQuickStartTour(true)}
                className="min-h-[44px] px-3 py-1.5 rounded-lg border border-stone-200 bg-stone-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {t(lang, 'quickStartTour')}
              </button>
            </div>
            <ul className="space-y-2 text-xs text-stone-700">
              <li className="flex items-start gap-2">
                <ChevronRight className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{t(lang, 'captureTip1')}</span>
              </li>
              <li className="flex items-start gap-2">
                <ChevronRight className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{t(lang, 'captureTip2')}</span>
              </li>
              <li className="flex items-start gap-2">
                <ChevronRight className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{t(lang, 'captureTip3')}</span>
              </li>
              <li className="flex items-start gap-2">
                <ChevronRight className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{t(lang, 'captureTip4')}</span>
              </li>
            </ul>

            <div className="pt-2 border-t border-stone-100 space-y-2">
              <div className="text-xs font-semibold text-stone-700">Recommended Angle Checklist</div>
              <div className="grid grid-cols-1 gap-1.5">
                {ANGLE_CHECKLIST.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(checkedAngles[a.id])}
                      onChange={(e) => setCheckedAngles((prev) => ({ ...prev, [a.id]: e.target.checked }))}
                      className="rounded border-stone-300 text-emerald-800"
                    />
                    <span>{lang === 'kn' ? a.kn : a.en}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-xl overflow-hidden border border-stone-200 bg-stone-50">
                <img
                  src="/src/assets/images/flower_healthy_blossom_1795686637011.jpg"
                  alt="Healthy specimen reference"
                  className="w-full h-24 object-cover"
                />
                <div className="p-2 text-[11px] font-medium text-emerald-900">Reference: Clear healthy crop</div>
              </div>
              <div className="rounded-xl overflow-hidden border border-stone-200 bg-stone-50">
                <img
                  src="/src/assets/images/flower_suspected_blight_1795686638405.jpg"
                  alt="Detected symptom reference"
                  className="w-full h-24 object-cover"
                />
                <div className="p-2 text-[11px] font-medium text-amber-900">Reference: Clear symptom close-up</div>
              </div>
            </div>
          </div>

          {/* Field Video Walk-Through & Farmer Training Video */}
          <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-emerald-800" />
              <h3 className="text-base font-bold text-[#13261E]">Field Video Analysis & Training Clip</h3>
            </div>
            <input ref={videoInputRef} type="file" accept="video/*" onChange={handleVideoAnalyze} className="hidden" />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={videoBusy}
                onClick={() => videoInputRef.current?.click()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-[#13261E] hover:bg-stone-50 cursor-pointer"
              >
                {videoBusy ? 'Processing Video...' : 'Analyze Field Video (gemini-4-neon)'}
              </button>
            </div>
            {videoAnalysis && (
              <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 text-xs text-stone-700 whitespace-pre-wrap">
                <div className="font-mono text-[11px] text-emerald-800 mb-1">Model: {videoAnalysis.modelUsed}</div>
                {videoAnalysis.analysis}
              </div>
            )}

            <div className="pt-3 border-t border-stone-100 space-y-2">
              <div className="text-xs font-semibold text-stone-700">Generate 5s Scouting Training Clip (gemini-omni-1.2-flash)</div>
              <input
                type="text"
                value={genPrompt}
                onChange={(e) => setGenPrompt(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <div className="flex items-center gap-2">
                <select
                  value={genAspect}
                  onChange={(e) => setGenAspect(e.target.value as '16:9' | '9:16')}
                  className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Mobile Portrait</option>
                </select>
                <button
                  type="button"
                  disabled={videoBusy}
                  onClick={handleGenerateTrainingVideo}
                  className="px-3.5 py-1.5 rounded-lg bg-stone-800 text-white text-xs font-semibold hover:bg-stone-900 cursor-pointer"
                >
                  Generate Training Video
                </button>
              </div>
              {generatedVideoUrl && (
                <video src={generatedVideoUrl} controls className="w-full rounded-xl border border-stone-200 mt-2 max-h-48" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Analysis Results View (Real-World Problem Diagnosis + Evidence + Safe IPM + Multi-Language TTS) */}
      {displayObs && (
        <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4">
            <div>
              <div className="text-xs font-mono text-stone-500">
                Scan #{displayObs.id} · {displayObs.crop} · Stage: {displayObs.growthStage} · Part:{' '}
                {String(displayObs.plantPart || 'crop').replace(/_/g, ' ')} · Model: {displayObs.modelVersion}
              </div>
              <h3 className="text-xl font-bold text-[#13261E] mt-1">
                Detected Problem: <span className="capitalize">{detectedProblemName}</span>
              </h3>
              <p className="text-sm text-stone-600 mt-1">
                Category:{' '}
                <span className="font-semibold capitalize">
                  {String(stage3?.problemCategory || displayObs.visualCondition || 'uncertain').replace(/_/g, ' ')}
                </span>
                {stage3?.severityLevel && stage3.severityLevel !== 'none' ? (
                  <>
                    {' '}
                    · Severity: <span className="font-semibold capitalize">{stage3.severityLevel}</span>
                  </>
                ) : null}{' '}
                · Confidence:{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {Math.round((displayObs.confidence || 0) * 100)}%
                </span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={ttsLoading}
                onClick={() => handleSpeakGuidance(displayObs, lang)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#13261E] inline-flex items-center gap-1.5 hover:bg-stone-50 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-emerald-700" />
                {t(lang, 'listenGuidance')}
              </button>
              <button
                type="button"
                onClick={() => handleSubmitExpertCase(displayObs)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 cursor-pointer"
              >
                Submit to Expert Review
              </button>
              <button
                type="button"
                onClick={() => handleQuickFollowUp(displayObs)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-emerald-700 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-50 cursor-pointer"
              >
                <Clock className="w-4 h-4" />
                48h Follow-Up
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Image with Bounding Region Overlay */}
            <div className="lg:col-span-5 space-y-3">
              {displayObs.imageDataUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-stone-200 bg-stone-950">
                  <img
                    src={displayObs.imageDataUrl}
                    alt="Analyzed crop specimen"
                    className="w-full max-h-[340px] object-contain"
                  />
                  {bbox && (
                    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                      <rect
                        x={bbox.xmin}
                        y={bbox.ymin}
                        width={Math.max(10, bbox.xmax - bbox.xmin)}
                        height={Math.max(10, bbox.ymax - bbox.ymin)}
                        fill="rgba(217, 119, 6, 0.14)"
                        stroke="#F59E0B"
                        strokeWidth="6"
                        rx="12"
                      />
                    </svg>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-8 text-center text-xs text-stone-500">
                  No preview photo stored on this observation record.
                </div>
              )}

              {bbox?.label && (
                <div className="text-xs font-mono text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Affected area: {bbox.label} [{bbox.ymin}, {bbox.xmin}, {bbox.ymax}, {bbox.xmax}]
                </div>
              )}

              {(displayObs.fusionBreakdown?.plainExplanationLocal ||
                displayObs.fusionBreakdown?.plainExplanationEn ||
                displayObs.uncertaintyReason) && (
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 leading-relaxed space-y-1.5">
                  <div className="font-semibold text-[#13261E] flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-emerald-700" />
                    Diagnosis Summary & Notes
                  </div>
                  <p>
                    {lang === 'kn'
                      ? displayObs.fusionBreakdown?.plainExplanationKn || displayObs.fusionBreakdown?.plainExplanationEn
                      : displayObs.fusionBreakdown?.plainExplanationLocal ||
                        displayObs.fusionBreakdown?.plainExplanationEn ||
                        displayObs.uncertaintyReason}
                  </p>
                  {evidenceObservations.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-stone-600 pt-1">
                      {evidenceObservations.map((ev, idx) => (
                        <li key={idx}>{ev}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Multimodal Evidence Separation & Safe IPM Next Steps */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-stone-200 p-3.5 bg-stone-50/70">
                  <div className="text-[11px] font-mono uppercase text-stone-500">1. Visual Diagnosis</div>
                  <div className="text-sm font-bold text-[#13261E] mt-1 capitalize">
                    {detectedProblemName}
                  </div>
                  <div className="text-xs text-stone-600 mt-1">
                    Part: {String(displayObs.plantPart || '').replace(/_/g, ' ')} · Clarity: {Math.round((displayObs.imageQualityScore || 0) * 100)}%
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 p-3.5 bg-stone-50/70">
                  <div className="text-[11px] font-mono uppercase text-stone-500">2. Weather Context</div>
                  <div className="text-sm font-bold text-[#13261E] mt-1">
                    {displayObs.environmentalContext?.status || 'unavailable'}
                  </div>
                  <div className="text-xs text-stone-600 mt-1">
                    {displayObs.environmentalContext?.noteEn || 'Evaluated separately from photo.'}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 p-3.5 bg-stone-50/70">
                  <div className="text-[11px] font-mono uppercase text-stone-500">3. Plant History</div>
                  <div className="text-sm font-bold text-[#13261E] mt-1">
                    {displayObs.plantId ? `Plant #${displayObs.plantId}` : 'Single Snapshot'}
                  </div>
                  <div className="text-xs text-stone-600 mt-1">
                    {displayObs.fusionBreakdown?.stage5LongitudinalContext || 'First recorded capture'}
                  </div>
                </div>
              </div>

              {/* Safe IPM Next Steps */}
              {displayObs.safeNextSteps && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="font-bold text-sm text-emerald-950">
                    {lang === 'kn' ? 'ಸುರಕ್ಷಿತ ಮುಂದಿನ ಕ್ರಮಗಳು (ರಾಸಾಯನಿಕ ರಹಿತ)' : 'Recommended Field Actions & Safe Management'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-stone-700">
                    <div>
                      <div className="font-semibold text-[#13261E] mb-1">Immediate Action</div>
                      <ul className="list-disc pl-4 space-y-1">
                        {(lang === 'kn'
                          ? displayObs.safeNextSteps.immediateInspectionKn
                          : displayObs.safeNextSteps.immediateInspectionEn
                        )?.map((step: string, idx: number) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-[#13261E] mb-1">Monitoring & KVK Support</div>
                      <ul className="list-disc pl-4 space-y-1">
                        {(lang === 'kn'
                          ? displayObs.safeNextSteps.monitoringKn
                          : displayObs.safeNextSteps.monitoringEn
                        )?.map((step: string, idx: number) => (
                          <li key={idx}>{step}</li>
                        ))}
                        {(lang === 'kn'
                          ? displayObs.safeNextSteps.expertConsultationKn
                          : displayObs.safeNextSteps.expertConsultationEn
                        )?.map((step: string, idx: number) => (
                          <li key={`ex-${idx}`}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2 text-[11px] text-stone-600 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" />
                    <span>
                      {lang === 'kn'
                        ? displayObs.safeNextSteps.safetyDisclaimerKn
                        : displayObs.safeNextSteps.safetyDisclaimerEn}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <QuickStartTourModal
        open={showQuickStartTour}
        lang={lang}
        onClose={() => setShowQuickStartTour(false)}
        onStartCapture={() => setLiveCameraOpen(true)}
      />
    </div>
  );
};
