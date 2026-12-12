import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  CloudSun,
  Compass,
  Flower2,
  Leaf,
  Loader2,
  MapPin,
  Mic,
  Sparkles,
  Sprout,
  Square,
  TrendingUp,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch } from '../lib/api.ts';
import { startAudioNoteRecorder } from '../lib/audioClient.ts';
import { type Language, t } from '../shared/translations.ts';
import { formatDisplayNameWithBotanical, isInvalidPlantScan } from '../shared/detectionTypes.ts';
import { type ProactivePestAlert } from '../shared/pestTrendAlerts.ts';
import { type RealtimeWeatherAlert } from './WeatherAndMaps.tsx';
import { CropHealthDonutChart, WeatherSoilSparkChart } from './OverviewCharts.tsx';

interface DashboardOverviewProps {
  lang: Language;
  farms: any[];
  plots: any[];
  plants: any[];
  observations: any[];
  followUps: any[];
  weatherData: any | null;
  weatherAlerts: RealtimeWeatherAlert[];
  pestAlerts: ProactivePestAlert[];
  acknowledgedPestIds: Record<string, boolean>;
  demoFarmEnabled?: boolean;
  cropDistrictLabel?: string;
  onToggleDemoFarm?: () => void;
  onOpenInvestorModal?: () => void;
  onStartScan: () => void;
  onTrySamplePhoto?: () => void;
  onOpenTab: (tab: 'scan' | 'farms' | 'investigate' | 'weather' | 'followups' | 'agronomist') => void;
  onInspectObservation: (obs: any) => void;
}

type StatusCategory = 'all' | 'healthy' | 'needs_care' | 'flower_drop';

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  lang,
  farms,
  plots,
  plants,
  observations,
  followUps,
  weatherData,
  weatherAlerts,
  pestAlerts,
  acknowledgedPestIds,
  demoFarmEnabled = false,
  cropDistrictLabel,
  onOpenInvestorModal,
  onStartScan,
  onTrySamplePhoto,
  onOpenTab,
  onInspectObservation,
}) => {
  const [selectedPlotFilter, setSelectedPlotFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusCategory>('all');
  const [doctorQuery, setDoctorQuery] = useState<string>('');
  const [doctorReply, setDoctorReply] = useState<string | null>(null);
  const [doctorLoading, setDoctorLoading] = useState<boolean>(false);
  const [voiceRecording, setVoiceRecording] = useState<boolean>(false);
  const [voiceBusy, setVoiceBusy] = useState<boolean>(false);
  const [voiceStatus, setVoiceStatus] = useState<string>('');
  const voiceRecorderRef = useRef<{ stop: () => Promise<{ base64: string; mimeType: string }> } | null>(null);

  useEffect(() => {
    return () => {
      if (voiceRecorderRef.current) {
        void voiceRecorderRef.current.stop().catch(() => {});
        voiceRecorderRef.current = null;
      }
    };
  }, []);

  const analyzeDoctorPrompt = async (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt) return;
    setDoctorLoading(true);
    try {
      const res = await apiFetch('/api/v1/ai/quick-assist', {
        method: 'POST',
        body: JSON.stringify({ prompt, language: lang }),
      });
      setDoctorReply(res?.text || t(lang, 'scanPromptHint'));
    } catch (err: any) {
      setDoctorReply(
        err?.message ||
          'Plant doctor analysis is temporarily unavailable right now. Please try again in a moment.'
      );
    } finally {
      setDoctorLoading(false);
    }
  };

  const handleAskPlantDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorQuery.trim() || doctorLoading || voiceBusy) return;
    await analyzeDoctorPrompt(doctorQuery);
  };

  const handleToggleVoiceAsk = async () => {
    if (voiceBusy || doctorLoading) return;
    setVoiceStatus('');

    if (voiceRecording && voiceRecorderRef.current) {
      setVoiceRecording(false);
      setVoiceBusy(true);
      setVoiceStatus('Analyzing voice...');
      try {
        const { base64, mimeType } = await voiceRecorderRef.current.stop();
        voiceRecorderRef.current = null;
        const res = await apiFetch('/api/v1/audio/transcribe', {
          method: 'POST',
          body: JSON.stringify({
            audioBase64: base64,
            mimeType,
            languageHint: lang,
          }),
        });
        const spoken = String(res?.transcript || '').trim();
        if (!spoken) {
          setVoiceStatus('');
          setDoctorReply('No speech detected. Tap the mic and speak clearly near your microphone.');
          return;
        }
        setDoctorQuery(spoken);
        setVoiceStatus('');
        await analyzeDoctorPrompt(spoken);
      } catch (err: any) {
        setVoiceStatus('');
        setDoctorReply(err?.message || 'Could not analyze voice recording right now.');
      } finally {
        setVoiceBusy(false);
      }
      return;
    }

    try {
      voiceRecorderRef.current = await startAudioNoteRecorder();
      setVoiceRecording(true);
      setVoiceStatus('Listening... tap mic again to analyze');
    } catch (err: any) {
      setVoiceRecording(false);
      setVoiceStatus('');
      setDoctorReply(err?.message || 'Microphone access is required to ask by voice.');
    }
  };

  const pendingFollowUps = followUps.filter((f) => f.status !== 'completed');
  const activePestAlerts = pestAlerts.filter((a) => !acknowledgedPestIds[a.id]);
  const totalAlertCount = weatherAlerts.length + activePestAlerts.length;

  const currentWeather = weatherData?.current || null;
  const dailyWeather = Array.isArray(weatherData?.daily) ? weatherData.daily : [];

  const validObservations = useMemo(
    () => observations.filter((obs) => !isInvalidPlantScan(obs)),
    [observations]
  );

  // Categorize each observation cleanly for the donut chart & filter
  const classifyObservation = (obs: any): 'healthy' | 'needs_care' | 'flower_drop' => {
    const isHealthy = String(obs.visualCondition || '').toLowerCase() === 'healthy';
    if (isHealthy) return 'healthy';
    const dropRisk = String(
      obs?.fusionBreakdown?.stage3VisualAssessment?.flowerDropRiskLevel || ''
    ).toLowerCase();
    const problemName = String(
      obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName || ''
    );
    if (dropRisk === 'high' || dropRisk === 'moderate' || /flower drop|blossom|blight/i.test(problemName)) {
      return 'flower_drop';
    }
    return 'needs_care';
  };

  const scanStats = useMemo(() => {
    let healthy = 0;
    let needsCare = 0;
    let flowerDrop = 0;
    const cropMap = new Map<string, { crop: string; total: number; healthy: number }>();

    for (const obs of validObservations) {
      const cat = classifyObservation(obs);
      if (cat === 'healthy') healthy += 1;
      else if (cat === 'flower_drop') flowerDrop += 1;
      else needsCare += 1;

      const cropName = String(obs.crop || 'Field Crop').trim() || 'Field Crop';
      const prev = cropMap.get(cropName) || { crop: cropName, total: 0, healthy: 0 };
      prev.total += 1;
      if (cat === 'healthy') prev.healthy += 1;
      cropMap.set(cropName, prev);
    }

    const topCrops = Array.from(cropMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);

    return { healthy, needsCare, flowerDrop, topCrops };
  }, [validObservations]);

  const priorityObservation =
    validObservations.find(
      (o) => o.visualCondition && String(o.visualCondition).toLowerCase() !== 'healthy'
    ) ||
    validObservations[0] ||
    null;
  const topPendingFollowUp = pendingFollowUps[0] || null;
  const topPestAlert = activePestAlerts[0] || null;
  const topWeatherAlert = weatherAlerts[0] || null;

  const hasAnyCheckedData = validObservations.length > 0;
  const hasFlowerDropSignal =
    scanStats.flowerDrop > 0 ||
    weatherAlerts.some((a) => a.type === 'frost' || a.type === 'heat_stress') ||
    activePestAlerts.length > 0;
  const needsCareSignal = Boolean(
    topPendingFollowUp || topPestAlert || topWeatherAlert || scanStats.needsCare > 0 || scanStats.flowerDrop > 0
  );

  const honestStatus: {
    label: string;
    tone: 'neutral' | 'healthy' | 'warning' | 'danger';
  } =
    !hasAnyCheckedData && !topWeatherAlert && !topPestAlert && !topPendingFollowUp
      ? { label: t(lang, 'statusNotCheckedYet'), tone: 'neutral' }
      : hasFlowerDropSignal
        ? { label: t(lang, 'statusFlowerDropRisk'), tone: 'danger' }
        : needsCareSignal
          ? { label: t(lang, 'statusNeedsCare'), tone: 'warning' }
          : { label: t(lang, 'statusHealthyShort'), tone: 'healthy' };

  const plotFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string }> = [{ key: 'all', label: t(lang, 'allWord') }];
    const seen = new Set<string>();
    for (const plot of plots) {
      const key = `plot:${plot.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        chips.push({ key, label: plot.name });
      }
      if (chips.length >= 4) break;
    }
    if (chips.length < 3) {
      for (const obs of validObservations) {
        const cropName = String(obs.crop || '').trim();
        if (!cropName) continue;
        const key = `crop:${cropName.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          chips.push({ key, label: cropName });
        }
        if (chips.length >= 4) break;
      }
    }
    return chips;
  }, [plots, validObservations, lang]);

  const filteredObservations = useMemo(() => {
    let list = validObservations;
    if (statusFilter !== 'all') {
      list = list.filter((o) => classifyObservation(o) === statusFilter);
    }
    if (selectedPlotFilter.startsWith('plot:')) {
      const pid = selectedPlotFilter.slice(5);
      list = list.filter((o) => String(o.plotId) === pid);
    } else if (selectedPlotFilter.startsWith('crop:')) {
      const cropLower = selectedPlotFilter.slice(5);
      list = list.filter((o) => String(o.crop || '').toLowerCase() === cropLower);
    }
    return list.slice(0, 3);
  }, [validObservations, selectedPlotFilter, statusFilter]);

  const getStatusMeta = (obs: any): { label: string; textClass: string; chipClass: string; icon: React.ReactNode } => {
    const cat = classifyObservation(obs);
    if (cat === 'healthy') {
      return {
        label: t(lang, 'statusHealthyShort'),
        textClass: 'text-[#143626]',
        chipClass: 'bg-[#EBF2E8] border-[#CDE0C8] text-[#143626]',
        icon: <CheckCircle2 className="w-3 h-3 shrink-0" />,
      };
    }
    if (cat === 'flower_drop') {
      return {
        label: t(lang, 'statusFlowerDropRisk'),
        textClass: 'text-[#933A23]',
        chipClass: 'bg-[#F9ECE7] border-[#ECCBC0] text-[#933A23]',
        icon: <AlertTriangle className="w-3 h-3 shrink-0" />,
      };
    }
    return {
      label: t(lang, 'statusNeedsCare'),
      textClass: 'text-[#9A5B13]',
      chipClass: 'bg-[#FDF4E2] border-[#EBD6AE] text-[#9A5B13]',
      icon: <AlertTriangle className="w-3 h-3 shrink-0" />,
    };
  };

  const renderStatusIndicator = (tone: 'neutral' | 'healthy' | 'warning' | 'danger', label: string) => {
    const chipStyle =
      tone === 'healthy'
        ? 'bg-[#EBF2E8] border-[#CDE0C8] text-[#143626]'
        : tone === 'danger'
          ? 'bg-[#F9ECE7] border-[#ECCBC0] text-[#933A23]'
          : tone === 'warning'
            ? 'bg-[#FDF4E2] border-[#EBD6AE] text-[#9A5B13]'
            : 'bg-[#F3EFE6] border-[#E4DFD3] text-[#5B6359]';
    const pulseToneClass =
      tone === 'healthy'
        ? 'bloom-badge-pulse-healthy'
        : tone === 'danger'
          ? 'bloom-badge-pulse-danger'
          : tone === 'warning'
            ? 'bloom-badge-pulse-warning'
            : 'bloom-badge-pulse-neutral';
    const Icon = tone === 'healthy' ? CheckCircle2 : tone === 'neutral' ? Clock : AlertTriangle;
    return (
      <span
        className={`bloom-badge-pulse ${pulseToneClass} inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 leading-none ${chipStyle}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  };

  const renderCompactObservationRow = (obs: any) => {
    const problemLabel =
      obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
      String(obs.visualCondition || 'field_check').replace(/_/g, ' ');
    const recommendedAction =
      obs?.safeNextSteps?.immediateActionsEn?.[0] ||
      obs?.fusionBreakdown?.stage3VisualAssessment?.immediateAction ||
      problemLabel;
    const structScan = obs?.fusionBreakdown?.structuredScan;
    const botanicalName =
      structScan?.speciesScientific ||
      obs?.fusionBreakdown?.detectedCropDetails?.botanicalName ||
      obs?.fusionBreakdown?.stage2PlantIdentity?.botanicalName ||
      '';
    const displaySpeciesLabel =
      structScan?.displayNameWithBotanical ||
      obs?.fusionBreakdown?.detectedCropDetails?.displayNameWithBotanical ||
      formatDisplayNameWithBotanical(structScan?.speciesCommon || obs.crop || 'Field Crop', botanicalName);
    const confPct = Math.round((obs.confidence || 0) * 100);
    const dateLabel = String(obs.capturedAt || obs.createdAt || '').slice(5, 10);
    const status = getStatusMeta(obs);
    const plotMatch = plots.find((p) => String(p.id) === String(obs.plotId));

    return (
      <motion.button
        key={obs.id}
        type="button"
        onClick={() => onInspectObservation(obs)}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ x: 2 }}
        whileTap={{ scale: 0.99 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="btn-secondary w-full justify-start text-left gap-3 min-h-[64px]"
      >
        {obs.imageDataUrl ? (
          <img
            src={obs.imageDataUrl}
            alt={`${displaySpeciesLabel} scan`}
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-xl object-cover border border-[#E4DFD3] shrink-0 bg-[#EFECE3]"
          />
        ) : (
          <div className="w-11 h-11 rounded-xl border border-[#CDE0C8] bg-[#EBF2E8] flex items-center justify-center shrink-0">
            <Leaf className="w-4 h-4 text-[#143626]" />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-baseline gap-1.5">
              <span className="font-display text-[13.5px] font-bold text-[#17271E] truncate">
                {displaySpeciesLabel}
              </span>
            </div>
            <span
              className={`bloom-badge-pulse ${
                classifyObservation(obs) === 'healthy'
                  ? 'bloom-badge-pulse-healthy'
                  : classifyObservation(obs) === 'flower_drop'
                    ? 'bloom-badge-pulse-danger'
                    : 'bloom-badge-pulse-warning'
              } inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold whitespace-nowrap shrink-0 tabular-nums leading-none ${status.chipClass}`}
            >
              {status.icon}
              <span>{status.label}</span>
              {confPct > 0 ? <span className="opacity-80">· {confPct}%</span> : null}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#4C564D]">
            <span className="truncate font-medium">{recommendedAction}</span>
            <span className="font-mono text-[10.5px] text-[#6B7368] tabular-nums whitespace-nowrap shrink-0">
              {plotMatch?.name ? `${plotMatch.name}` : ''}
              {plotMatch?.name && dateLabel ? ' · ' : ''}
              {dateLabel || ''}
            </span>
          </div>
        </div>
      </motion.button>
    );
  };

  return (
    <>
      {/* =================================================================== */}
      {/* MOBILE HOME (< 768px) — Modern Botanical Field Journal              */}
      {/* =================================================================== */}
      <div className="md:hidden flex flex-col gap-4 pb-24">
        {/* 1. Farm Summary & Weather Telemetry */}
        <section aria-label="Farm location and weather" className="flex items-center justify-between gap-3 pt-0.5">
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-[17px] font-bold text-[#17271E] leading-tight tracking-[-0.015em] truncate">
              {cropDistrictLabel || `${plots[0]?.crop || t(lang, 'allCropsLabel')} · ${farms[0]?.district || 'Belagavi'}`}
            </h2>
            <p className="text-xs font-medium text-[#5B6359] truncate">
              {t(lang, 'tagline')}
              {demoFarmEnabled ? ` · ${t(lang, 'demoShort')}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenTab('weather')}
            aria-label="Open local weather and forecast"
            className="btn-secondary bloom-weather-pill-pulse shrink-0"
          >
            <CloudSun className="w-4 h-4 text-[#A6651B] shrink-0 bloom-weather-icon-pulse" />
            <span className="text-xs font-mono font-semibold tabular-nums whitespace-nowrap">
              {currentWeather?.temperatureC != null
                ? `${Math.round(currentWeather.temperatureC)}°C${
                    currentWeather?.soilMoisturePct != null
                      ? ` · ${Math.round(currentWeather.soilMoisturePct)}%`
                      : ''
                  }`
                : t(lang, 'shortWeather')}
            </span>
          </button>
        </section>

        {/* 2. "Ask Plant Doctor or scan..." Bar (with Voice & Camera Actions) */}
        <section aria-label="Ask Plant Doctor or scan" className="space-y-2">
          <form
            onSubmit={handleAskPlantDoctor}
            className="flex items-center gap-1.5 min-h-[52px] pl-3.5 pr-1.5 py-1.5 rounded-2xl bg-[#FFFDF9] border border-[#E4DFD3] shadow-[0_1px_2px_rgba(20,54,38,0.04),0_6px_16px_-10px_rgba(20,54,38,0.08)] focus-within:border-[#143626] smooth-transition"
          >
            <Sprout className="w-4 h-4 text-[#2E5A44] shrink-0" />
            <input
              type="text"
              value={doctorQuery}
              onChange={(e) => setDoctorQuery(e.target.value)}
              placeholder={t(lang, 'askPlantDoctorPlaceholder')}
              aria-label={t(lang, 'askPlantDoctorPlaceholder')}
              className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[#17271E] placeholder:text-[#737B70] focus:outline-none py-1.5"
            />
            <button
              type="button"
              disabled={voiceBusy || doctorLoading}
              onClick={() => void handleToggleVoiceAsk()}
              aria-label={voiceRecording ? t(lang, 'stopBtn') : t(lang, 'voiceNotesTitle')}
              title={voiceRecording ? t(lang, 'stopBtn') : t(lang, 'voiceNotesTitle')}
              className={`min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center shrink-0 smooth-transition cursor-pointer disabled:opacity-60 ${
                voiceRecording
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'btn-soft'
              }`}
            >
              {voiceBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : voiceRecording ? (
                <Square className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onStartScan}
              aria-label={t(lang, 'startFirstScanBtn')}
              title={t(lang, 'startFirstScanBtn')}
              className="btn-primary min-w-[44px] shrink-0"
            >
              <Camera className="w-4 h-4" />
            </button>
          </form>

          {voiceStatus && (
            <div className="px-2 text-[11px] font-semibold text-[#143626] flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${voiceRecording ? 'bg-rose-600 animate-ping' : 'bg-[#2D6A4F]'}`}
                aria-hidden="true"
              />
              <span>{voiceStatus}</span>
            </div>
          )}

          <AnimatePresence>
            {(doctorLoading || doctorReply) && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.985 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl bg-[#FFFDF9] border border-[#E4DFD3] px-4 py-3 text-xs text-[#17271E] space-y-2 shadow-[0_1px_2px_rgba(20,54,38,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="leading-relaxed text-[#36423A]">
                    {doctorLoading ? t(lang, 'askPlantDoctorSending') : doctorReply}
                  </p>
                  <button
                    type="button"
                    onClick={() => setDoctorReply(null)}
                    aria-label={t(lang, 'closeBtn')}
                    className="btn-ghost min-w-[44px] shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {!doctorLoading && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={onStartScan}
                      className="btn-ghost whitespace-nowrap"
                    >
                      {t(lang, 'startFirstScanBtn')}
                    </button>
                    <span aria-hidden="true" className="text-[#D0C9B8]">·</span>
                    <button
                      type="button"
                      onClick={() => onOpenTab('followups')}
                      className="btn-ghost whitespace-nowrap"
                    >
                      {t(lang, 'shortGuide')}
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* 3. 4 Harmonious Quick Action Tiles + Summary Bar */}
        <section aria-label="Quick field actions and farm summary" className="space-y-2.5">
          <div className="grid grid-cols-4 gap-2">
            <motion.button
              type="button"
              onClick={onStartScan}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.94 }}
              className="btn-secondary min-h-[80px] flex-col gap-1.5 w-full group"
            >
              <span className="w-10 h-10 rounded-xl bg-[#EBF2E8] text-[#143626] flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-110">
                <Camera className="w-[18px] h-[18px]" strokeWidth={1.9} />
              </span>
              <span className="text-[11.5px] font-semibold text-[#17271E] whitespace-nowrap truncate max-w-full">
                {t(lang, 'tileScan')}
              </span>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => onOpenTab('investigate')}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.07, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.94 }}
              className="btn-secondary min-h-[80px] flex-col gap-1.5 w-full group"
            >
              <span className="w-10 h-10 rounded-xl bg-[#F9ECE7] text-[#B25238] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:rotate-12 group-hover:scale-105">
                <Flower2 className="w-[18px] h-[18px]" strokeWidth={1.9} />
              </span>
              <span className="text-[11.5px] font-semibold text-[#17271E] whitespace-nowrap truncate max-w-full">
                {t(lang, 'tileBlossoms')}
              </span>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => onOpenTab('farms')}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.11, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.94 }}
              className="btn-secondary min-h-[80px] flex-col gap-1.5 w-full group"
            >
              <span className="w-10 h-10 rounded-xl bg-[#FDF4E2] text-[#A6651B] flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:scale-105">
                <Sprout className="w-[18px] h-[18px]" strokeWidth={1.9} />
              </span>
              <span className="text-[11.5px] font-semibold text-[#17271E] whitespace-nowrap truncate max-w-full">
                {t(lang, 'tileMyPlots')}
              </span>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => onOpenTab('weather')}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.94 }}
              className="btn-secondary min-h-[80px] flex-col gap-1.5 w-full group"
            >
              <span className="w-10 h-10 rounded-xl bg-[#EAF1EE] text-[#2E5A44] flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:scale-110">
                <MapPin className="w-[18px] h-[18px]" strokeWidth={1.9} />
              </span>
              <span className="text-[11.5px] font-semibold text-[#17271E] whitespace-nowrap truncate max-w-full">
                {t(lang, 'tileKvkMap')}
              </span>
            </motion.button>
          </div>

          {/* Summary Bar: "0 Farms · 0 Plots · 0 Scans" */}
          <div className="rounded-2xl bg-[#FFFDF9] border border-[#E4DFD3] shadow-[0_1px_2px_rgba(20,54,38,0.03)] px-3.5 py-2 flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-semibold text-[#17271E] tabular-nums whitespace-nowrap">
              {farms.length} {t(lang, 'farmsWord')} · {plots.length} {t(lang, 'plotsWord')} · {observations.length} {t(lang, 'scansWord')}
            </span>
            {onOpenInvestorModal ? (
              <button
                type="button"
                onClick={onOpenInvestorModal}
                className="btn-ghost whitespace-nowrap shrink-0"
              >
                <TrendingUp className="w-3.5 h-3.5 text-[#2E5A44]" />
                <span>{t(lang, 'forInvestorsLabel')}</span>
              </button>
            ) : null}
          </div>
        </section>

        {/* 4. Field Check Card — Honest "Not Checked Yet" & Single Primary CTA */}
        <section
          aria-labelledby="mobile-field-check-heading"
          className="card-surface rounded-3xl p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE3]">
            <h2
              id="mobile-field-check-heading"
              className="font-display text-[15px] font-bold text-[#17271E]"
            >
              {t(lang, 'fieldCheckTitle')}
            </h2>
            {renderStatusIndicator(
              observations.length === 0 ? 'neutral' : honestStatus.tone,
              observations.length === 0 ? t(lang, 'statusNotCheckedYet') : honestStatus.label
            )}
          </div>

          <CropHealthDonutChart
            compact
            healthyCount={scanStats.healthy}
            needsCareCount={scanStats.needsCare}
            flowerDropRiskCount={scanStats.flowerDrop}
            totalScans={observations.length}
            healthyLabel={t(lang, 'statusHealthyShort')}
            needsCareLabel={t(lang, 'statusNeedsCare')}
            flowerDropLabel={t(lang, 'statusFlowerDropRisk')}
            notCheckedLabel={t(lang, 'statusNotCheckedYet')}
            activeFilter={statusFilter}
            onFilterChange={setStatusFilter}
          />

          {observations.length === 0 ? (
            <button
              type="button"
              onClick={onStartScan}
              className="btn-primary w-full"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'startFirstScanBtn')}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onStartScan}
                className="btn-primary flex-1"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>{t(lang, 'startFirstScanBtn')}</span>
              </button>
              <button
                type="button"
                onClick={onStartScan}
                className="btn-secondary whitespace-nowrap shrink-0"
              >
                <span>{t(lang, 'rescanBtn')}</span>
              </button>
            </div>
          )}
        </section>

        {/* 5. Weather & Soil Moisture Telemetry Card */}
        <section
          aria-label="Field weather and soil moisture chart"
          onClick={() => onOpenTab('weather')}
          className="card-surface rounded-3xl p-4 space-y-2.5 cursor-pointer hover:bg-[#FAF7F0]/70 active:scale-[0.99] smooth-transition"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFECE3]">
            <span className="font-display text-[15px] font-bold text-[#17271E] inline-flex items-center gap-2">
              <CloudSun className="w-4 h-4 text-[#2E5A44] shrink-0" />
              <span>{t(lang, 'weatherSoilCardTitle')}</span>
            </span>
            <span className="text-xs font-semibold text-[#143626] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
              <span>{t(lang, 'forecastShort')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <WeatherSoilSparkChart
            lang={lang}
            compact
            daily={dailyWeather}
            currentTempC={currentWeather?.temperatureC}
            currentHumidity={currentWeather?.relativeHumidity}
            soilMoisturePct={currentWeather?.soilMoisturePct}
            notCheckedLabel={t(lang, 'statusNotCheckedYet')}
          />
        </section>

        {/* 6. Recent Scans — Compact, Well-Proportioned Card Without Empty Void */}
        <section aria-labelledby="mobile-observations-heading" className="card-surface rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="mobile-observations-heading" className="font-display text-[15px] font-bold text-[#17271E]">
              {t(lang, 'recentScansTitle')}
            </h2>
            {statusFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="btn-ghost whitespace-nowrap shrink-0"
              >
                {t(lang, 'showAllBtn')}
              </button>
            ) : validObservations.length > 0 ? (
              <button
                type="button"
                onClick={() => onOpenTab('scan')}
                className="btn-ghost tabular-nums whitespace-nowrap shrink-0"
              >
                {t(lang, 'allScansLink')} ({validObservations.length})
              </button>
            ) : null}
          </div>

          {plotFilterChips.length > 1 && validObservations.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {plotFilterChips.map((chip) => {
                const active = selectedPlotFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setSelectedPlotFilter(chip.key)}
                    className={`shrink-0 whitespace-nowrap ${
                      active ? 'btn-primary' : 'btn-secondary'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}

          {filteredObservations.length === 0 ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-[#F4F1EA]/85 border border-[#E4DFD3] p-3.5 flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#EBF2E8] border border-[#CDE0C8] flex items-center justify-center text-[#143626] shrink-0">
                  <Flower2 className="w-5 h-5 bloom-leaf-sway" strokeWidth={1.8} />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-[13.5px] font-semibold text-[#17271E] leading-snug">
                    {statusFilter !== 'all'
                      ? t(lang, 'noScansMatchFilter')
                      : t(lang, 'noObservationsRecorded')}
                  </p>
                  {statusFilter === 'all' && (
                    <p className="text-xs text-[#5B6359] leading-snug">
                      {t(lang, 'recentScansEmptyMobile')}
                    </p>
                  )}
                </div>
              </div>
              {statusFilter === 'all' && (
                <button
                  type="button"
                  onClick={onStartScan}
                  className="btn-primary w-full"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'startFirstScanBtn')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredObservations.map((obs) => renderCompactObservationRow(obs))}
            </div>
          )}
        </section>
      </div>

      {/* =================================================================== */}
      {/* TABLET & DESKTOP OVERVIEW (>= 768px) — Compact Chart-First Grid     */}
      {/* =================================================================== */}
      <div className="hidden md:flex flex-col gap-4 pb-4">
        {/* 1. Single Compact Command & Farm Pulse Strip */}
        <section
          aria-label="Farm pulse and quick actions"
          className="card-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#515C54] tabular-nums">
            <span className="font-mono font-semibold text-[#14241C]">
              {farms.length} {t(lang, 'farmsWord')} · {plots.length} {t(lang, 'plotsWord')} · {plants.length} {t(lang, 'plantsWord')} · {validObservations.length} {t(lang, 'scansWord')}
            </span>
            <span aria-hidden="true" className="text-[#CDD2C5]">|</span>
            {renderStatusIndicator(honestStatus.tone, honestStatus.label)}
            {totalAlertCount > 0 && (
              <>
                <span aria-hidden="true" className="text-[#CDD2C5]">|</span>
                <button
                  type="button"
                  onClick={() => onOpenTab(activePestAlerts.length > 0 ? 'followups' : 'weather')}
                  className="btn-danger whitespace-nowrap shrink-0"
                >
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono">{t(lang, 'activeAlertsLabel', { count: totalAlertCount })}</span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onStartScan}
              className="btn-primary whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'scanFlowerCropBtn')}</span>
            </button>
            {onTrySamplePhoto && (
              <button
                type="button"
                onClick={onTrySamplePhoto}
                className="btn-secondary whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                <span>{t(lang, 'trySamplePhotoBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenTab('investigate')}
              className="btn-secondary whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
              <span>{t(lang, 'ctaInvestigate')}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('farms')}
              className="btn-secondary whitespace-nowrap shrink-0"
            >
              <Sprout className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
              <span>{t(lang, 'manageFarmsBtn')}</span>
            </button>
          </div>
        </section>

        {/* 2. Visual Analytics Row: Crop Health Donut + Weather/Soil Chart */}
        <section className="grid grid-cols-12 gap-4 items-stretch">
          {/* Left: Crop Health Donut & Top Crops Mini-Bars */}
          <article className="col-span-6 card-surface bloom-card-lift rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#14241C]">
                {t(lang, 'cropHealthOverviewTitle')}
              </h2>
              {statusFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="btn-ghost whitespace-nowrap shrink-0"
                >
                  {t(lang, 'clearFilterBtn')}
                </button>
              ) : (
                <span className="text-xs font-mono text-[#515C54] tabular-nums">
                  {validObservations.length} {t(lang, 'totalWord')}
                </span>
              )}
            </div>

            <CropHealthDonutChart
              healthyCount={scanStats.healthy}
              needsCareCount={scanStats.needsCare}
              flowerDropRiskCount={scanStats.flowerDrop}
              totalScans={validObservations.length}
              healthyLabel={t(lang, 'statusHealthyShort')}
              needsCareLabel={t(lang, 'statusNeedsCare')}
              flowerDropLabel={t(lang, 'statusFlowerDropRisk')}
              notCheckedLabel={t(lang, 'statusNotCheckedYet')}
              activeFilter={statusFilter}
              onFilterChange={setStatusFilter}
            />

            {/* Top Crops Horizontal Mini Bars (or honest prompt when empty) */}
            {scanStats.topCrops.length > 0 ? (
              <div className="pt-3 border-t border-[#ECEEE7] space-y-2">
                {scanStats.topCrops.map((item) => {
                  const pct = Math.round((item.total / Math.max(1, validObservations.length)) * 100);
                  const healthyRatio = Math.round((item.healthy / Math.max(1, item.total)) * 100);
                  return (
                    <div key={item.crop} className="flex items-center gap-3 text-xs">
                      <span className="w-24 font-semibold text-[#14241C] truncate shrink-0">
                        {item.crop}
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-[#ECEEE7] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#2D6A4F] bloom-grow-x"
                          style={{ width: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px] text-[#515C54] tabular-nums shrink-0">
                        {item.total} ({t(lang, 'healthyOkSuffix', { pct: healthyRatio })})
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="pt-3 border-t border-[#ECEEE7] flex items-center justify-between gap-2 text-xs text-[#515C54]">
                <span>{t(lang, 'scanPromptHint')}</span>
                {onTrySamplePhoto && (
                  <button
                    type="button"
                    onClick={onTrySamplePhoto}
                    className="btn-ghost whitespace-nowrap shrink-0"
                  >
                    {t(lang, 'trySampleShort')}
                  </button>
                )}
              </div>
            )}
          </article>

          {/* Right: 7-Day Temp/Rain SVG Chart + Soil Moisture Optimal Band */}
          <article className="col-span-6 card-surface bloom-card-lift rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-[#14241C] flex items-center gap-1.5">
                  <CloudSun className="w-4 h-4 text-[#1B4332] shrink-0 bloom-weather-icon-pulse" />
                  <span className="truncate">{t(lang, 'weatherSoilCardTitle')}</span>
                </h2>
                {weatherData?.locationName && (
                  <p className="text-[11px] text-[#515C54] flex items-center gap-1 mt-0.5 truncate">
                    <MapPin className="w-3 h-3 text-[#2D6A4F] shrink-0" />
                    <span className="truncate">{weatherData.locationName}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenTab('weather')}
                className="btn-ghost whitespace-nowrap shrink-0"
              >
                <span>{t(lang, 'forecastMapLink')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <WeatherSoilSparkChart
              lang={lang}
              daily={dailyWeather}
              currentTempC={currentWeather?.temperatureC}
              currentHumidity={currentWeather?.relativeHumidity}
              soilMoisturePct={currentWeather?.soilMoisturePct}
              notCheckedLabel={t(lang, 'statusNotCheckedYet')}
            />

            {/* Unboxed Tabular Weather Strip */}
            <div className="pt-2.5 border-t border-[#ECEEE7] grid grid-cols-3 gap-2 text-xs">
              <div>
                <div className="text-[11px] text-[#515C54]">{t(lang, 'tempLabel')}</div>
                <div className="font-mono font-bold tabular-nums text-[#14241C]">
                  {currentWeather?.temperatureC != null ? `${currentWeather.temperatureC}°C` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#515C54]">{t(lang, 'humidityLabel')}</div>
                <div className="font-mono font-bold tabular-nums text-[#14241C]">
                  {currentWeather?.relativeHumidity != null ? `${currentWeather.relativeHumidity}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#515C54]">{t(lang, 'windLabel')}</div>
                <div className="font-mono font-bold tabular-nums text-[#14241C]">
                  {currentWeather?.windSpeedKmh != null ? `${currentWeather.windSpeedKmh} km/h` : '—'}
                </div>
              </div>
            </div>
          </article>
        </section>

        {/* 3. Compact Lower Row: Recent Scans (3 rows) + Merged Alerts & Next Follow-Up */}
        <section className="grid grid-cols-12 gap-4 items-stretch">
          {/* Recent Scans */}
          <article className="col-span-7 card-surface bloom-card-lift rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#ECEEE7]">
              <h2 className="font-display text-sm font-bold text-[#14241C]">
                {t(lang, 'recentScansTitle')}
                {statusFilter !== 'all'
                  ? ` · ${
                      statusFilter === 'healthy'
                        ? t(lang, 'statusHealthyShort')
                        : statusFilter === 'flower_drop'
                          ? t(lang, 'statusFlowerDropRisk')
                          : t(lang, 'statusNeedsCare')
                    }`
                  : ''}
              </h2>
              <button
                type="button"
                onClick={() => onOpenTab('scan')}
                className="btn-ghost whitespace-nowrap shrink-0"
              >
                <span>{t(lang, 'allScansLink')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {filteredObservations.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-4 text-center gap-2.5">
                <Leaf className="w-6 h-6 text-[#2D6A4F] bloom-leaf-sway" />
                <p className="text-xs text-[#515C54] max-w-sm">
                  {statusFilter !== 'all'
                    ? t(lang, 'noScansMatchFilter')
                    : t(lang, 'noObservationsRecorded')}
                </p>
                <button
                  type="button"
                  onClick={statusFilter !== 'all' ? () => setStatusFilter('all') : onStartScan}
                  className="btn-primary whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{statusFilter !== 'all' ? t(lang, 'showAllBtn') : t(lang, 'startFirstScanBtn')}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredObservations.map((obs) => renderCompactObservationRow(obs))}
              </div>
            )}
          </article>

          {/* Merged Alerts & Next Follow-Up */}
          <article className="col-span-5 card-surface bloom-card-lift rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#ECEEE7]">
                <h2 className="font-display text-sm font-bold text-[#14241C]">
                  {t(lang, 'alertsNextFollowupTitle')}
                </h2>
                {totalAlertCount > 0 && (
                  <span className="font-mono text-xs font-bold tabular-nums text-[#9A3412]">
                    {totalAlertCount}
                  </span>
                )}
              </div>

              {/* Active Weather/Pest Alert Summary */}
              {topPestAlert || topWeatherAlert ? (
                <div className="space-y-2">
                  {topPestAlert && (
                    <button
                      type="button"
                      onClick={() => onOpenTab('followups')}
                      className="btn-ghost w-full justify-start text-left items-start"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#9A3412]" />
                      <div className="min-w-0">
                        <div className="font-bold text-[#9A3412] truncate">{topPestAlert.title}</div>
                        <p className="text-[11px] font-normal text-[#515C54] line-clamp-1">{topPestAlert.message}</p>
                      </div>
                    </button>
                  )}
                  {topWeatherAlert && (
                    <button
                      type="button"
                      onClick={() => onOpenTab('weather')}
                      className="btn-ghost w-full justify-start text-left items-start"
                    >
                      <CloudSun className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#6E3900]" />
                      <div className="min-w-0">
                        <div className="font-bold text-[#6E3900] truncate">{topWeatherAlert.title}</div>
                        <p className="text-[11px] font-normal text-[#515C54] line-clamp-1">{topWeatherAlert.message}</p>
                      </div>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#515C54]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                  <span>{t(lang, 'noAlertsShort')}</span>
                </div>
              )}

              {/* Next Follow-Up */}
              <div className="pt-2.5 border-t border-[#ECEEE7] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#14241C]">
                    <CalendarClock className="w-3.5 h-3.5 text-[#1B4332]" />
                    <span>{t(lang, 'nextFollowupLabel')}</span>
                  </span>
                  {topPendingFollowUp?.dueDate && (
                    <span className="font-mono text-[11px] tabular-nums text-[#9A3412]">
                      {t(lang, 'dueWord')} {String(topPendingFollowUp.dueDate).slice(5, 10)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#515C54] line-clamp-2">
                  {topPendingFollowUp
                    ? topPendingFollowUp.title
                    : t(lang, 'allFollowupsComplete')}
                </p>
              </div>
            </div>

            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  priorityObservation
                    ? onInspectObservation(priorityObservation)
                    : onOpenTab('followups')
                }
                className="btn-soft flex-1 whitespace-nowrap"
              >
                <span>{priorityObservation ? t(lang, 'openCareGuideBtn') : t(lang, 'tabFollowups')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('followups')}
                className="btn-secondary whitespace-nowrap shrink-0"
              >
                {t(lang, 'tabFollowups')}
              </button>
            </div>
          </article>
        </section>
      </div>
    </>
  );
};
