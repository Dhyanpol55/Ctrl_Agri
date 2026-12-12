import React, { useMemo, useState } from 'react';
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
  MapPin,
  Sparkles,
  Sprout,
} from 'lucide-react';
import { type Language, t } from '../shared/translations.ts';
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
  onStartScan,
  onTrySamplePhoto,
  onOpenTab,
  onInspectObservation,
}) => {
  const [selectedPlotFilter, setSelectedPlotFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusCategory>('all');

  const pendingFollowUps = followUps.filter((f) => f.status !== 'completed');
  const activePestAlerts = pestAlerts.filter((a) => !acknowledgedPestIds[a.id]);
  const totalAlertCount = weatherAlerts.length + activePestAlerts.length;

  const currentHour = new Date().getHours();
  const timeGreeting = t(
    lang,
    currentHour < 12 ? 'greetingMorning' : currentHour < 17 ? 'greetingAfternoon' : 'greetingEvening'
  );

  const currentWeather = weatherData?.current || null;
  const dailyWeather = Array.isArray(weatherData?.daily) ? weatherData.daily : [];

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

    for (const obs of observations) {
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
  }, [observations]);

  const priorityObservation =
    observations.find(
      (o) => o.visualCondition && String(o.visualCondition).toLowerCase() !== 'healthy'
    ) ||
    observations[0] ||
    null;
  const topPendingFollowUp = pendingFollowUps[0] || null;
  const topPestAlert = activePestAlerts[0] || null;
  const topWeatherAlert = weatherAlerts[0] || null;

  const hasAnyCheckedData = observations.length > 0;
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
      for (const obs of observations) {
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
  }, [plots, observations, lang]);

  const filteredObservations = useMemo(() => {
    let list = observations;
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
  }, [observations, selectedPlotFilter, statusFilter]);

  const getStatusMeta = (obs: any): { label: string; textClass: string; icon: React.ReactNode } => {
    const cat = classifyObservation(obs);
    if (cat === 'healthy') {
      return {
        label: t(lang, 'statusHealthyShort'),
        textClass: 'text-[#1B4332]',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (cat === 'flower_drop') {
      return {
        label: t(lang, 'statusFlowerDropRisk'),
        textClass: 'text-[#93000A]',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    return {
      label: t(lang, 'statusNeedsCare'),
      textClass: 'text-[#9A3412]',
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
    };
  };

  const renderStatusIndicator = (tone: 'neutral' | 'healthy' | 'warning' | 'danger', label: string) => {
    const colorClass =
      tone === 'healthy'
        ? 'text-[#1B4332]'
        : tone === 'danger'
          ? 'text-[#93000A]'
          : tone === 'warning'
            ? 'text-[#9A3412]'
            : 'text-[#515C54]';
    const Icon = tone === 'healthy' ? CheckCircle2 : tone === 'neutral' ? Clock : AlertTriangle;
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${colorClass}`}>
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  };

  const renderCompactObservationRow = (obs: any) => {
    const problemLabel =
      obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
      obs?.safeNextSteps?.immediateActionsEn?.[0] ||
      String(obs.visualCondition || 'field_check').replace(/_/g, ' ');
    const confPct = Math.round((obs.confidence || 0) * 100);
    const dateLabel = String(obs.capturedAt || obs.createdAt || '').slice(5, 10);
    const status = getStatusMeta(obs);
    const plotMatch = plots.find((p) => String(p.id) === String(obs.plotId));

    return (
      <button
        key={obs.id}
        type="button"
        onClick={() => onInspectObservation(obs)}
        className="w-full py-2.5 px-2 -mx-2 rounded-xl flex items-center gap-3 text-left hover:bg-[#FAF9F5] smooth-transition cursor-pointer min-h-[58px]"
      >
        {obs.imageDataUrl ? (
          <img
            src={obs.imageDataUrl}
            alt={`${obs.crop || 'Crop'} scan`}
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-lg object-cover border border-[#E2E4DC] shrink-0 bg-[#EAECE6]"
          />
        ) : (
          <div className="w-11 h-11 rounded-lg border border-[#E2E4DC] bg-[#EFF4EE] flex items-center justify-center shrink-0">
            <Leaf className="w-4 h-4 text-[#16422F]" />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-bold text-[#14241C] truncate">
              {obs.crop || 'Field Crop'}
            </span>
            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 ${status.textClass}`}>
              {status.icon}
              <span>{status.label}</span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-[#515C54]">
            <span className="truncate">{problemLabel}</span>
            <span className="font-mono text-[11px] tabular-nums shrink-0">
              {plotMatch?.name ? `${plotMatch.name} · ` : ''}
              {confPct > 0 ? `${confPct}%` : ''}
              {dateLabel ? ` · ${dateLabel}` : ''}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <>
      {/* =================================================================== */}
      {/* MOBILE HOME (< 768px) — Short, Visual, Chart-Led Farmer Overview    */}
      {/* =================================================================== */}
      <div className="md:hidden flex flex-col gap-4 pb-24">
        {/* 1. Compact Context Strip + Weather Trigger */}
        <section aria-label="Farm context and weather" className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#1A1C1A] leading-snug">
              {timeGreeting}
            </h2>
            <p className="text-xs font-medium text-[#515C54] truncate">
              {cropDistrictLabel || `${plots[0]?.crop || t(lang, 'allCropsLabel')} · ${farms[0]?.district || 'Belagavi'}`}
              {demoFarmEnabled ? ` · ${t(lang, 'demoShort')}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('weather')}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-xl bg-white border border-[#E2E4DC] text-[#14241C] hover:bg-[#FAF9F5] shrink-0 cursor-pointer smooth-transition"
          >
            <CloudSun className="w-4 h-4 text-[#1B4332] shrink-0" />
            <span className="text-xs font-mono font-semibold tabular-nums leading-tight text-right">
              {currentWeather?.temperatureC != null
                ? `${Math.round(currentWeather.temperatureC)}°C${
                    currentWeather?.soilMoisturePct != null
                      ? ` · ${Math.round(currentWeather.soilMoisturePct)}%`
                      : ''
                  }`
                : t(lang, 'statusNotCheckedYet')}
            </span>
          </button>
        </section>

        {/* 2. Visual Health Chart + Primary Action Card */}
        <section aria-labelledby="mobile-action-status-heading" className="card-surface rounded-2xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#ECEEE7]">
            <span id="mobile-action-status-heading" className="text-xs font-mono font-semibold text-[#515C54] tabular-nums">
              {farms.length} {t(lang, 'farmsWord')} · {plots.length} {t(lang, 'plotsWord')} · {observations.length} {t(lang, 'scansWord')}
            </span>
            {renderStatusIndicator(honestStatus.tone, honestStatus.label)}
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

          <button
            type="button"
            onClick={onStartScan}
            className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white text-sm font-bold inline-flex items-center justify-center gap-2 text-center leading-snug shadow-xs smooth-transition cursor-pointer"
          >
            <Camera className="w-5 h-5 shrink-0" />
            <span>{t(lang, 'scanFlowerCropBtn')}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => (onTrySamplePhoto ? onTrySamplePhoto() : onStartScan())}
              className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E2E4DC] text-[#14241C] text-xs font-semibold hover:bg-[#EFF4EE] inline-flex items-center justify-center gap-1.5 leading-snug text-center smooth-transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
              <span>{t(lang, 'trySamplePhotoBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('investigate')}
              className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E2E4DC] text-[#6E3900] text-xs font-semibold hover:bg-[#FFEDE3] inline-flex items-center justify-center gap-1.5 leading-snug text-center smooth-transition cursor-pointer"
            >
              <Flower2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t(lang, 'navFlowerDrop')}</span>
            </button>
          </div>
        </section>

        {/* 3. Visual Weather & Soil Spark-Chart */}
        <section
          aria-label="Field weather and soil moisture chart"
          onClick={() => onOpenTab('weather')}
          className="card-surface rounded-2xl p-4 space-y-2.5 cursor-pointer hover:bg-[#FAF9F5]/60 smooth-transition"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-sm font-bold text-[#14241C] inline-flex items-center gap-1.5">
              <CloudSun className="w-4 h-4 text-[#1B4332] shrink-0" />
              <span>{t(lang, 'weatherSoilCardTitle')}</span>
            </span>
            <span className="text-xs font-semibold text-[#1B4332] inline-flex items-center gap-1">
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

        {/* 4. Compact Recent Scans (max 3) */}
        <section aria-labelledby="mobile-observations-heading" className="card-surface rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="mobile-observations-heading" className="font-display text-sm font-bold text-[#14241C]">
              {t(lang, 'recentScansTitle')}
            </h2>
            {statusFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="text-xs font-semibold text-[#1B4332] underline cursor-pointer min-h-[32px]"
              >
                {t(lang, 'showAllBtn')}
              </button>
            ) : observations.length > 0 ? (
              <button
                type="button"
                onClick={() => onOpenTab('scan')}
                className="text-xs font-semibold text-[#1B4332] hover:underline cursor-pointer"
              >
                {t(lang, 'allScansLink')} ({observations.length})
              </button>
            ) : null}
          </div>

          {plotFilterChips.length > 1 && observations.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {plotFilterChips.map((chip) => {
                const active = selectedPlotFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setSelectedPlotFilter(chip.key)}
                    className={`shrink-0 min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold smooth-transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#1B4332] text-white'
                        : 'bg-[#F4F2EC] text-[#3F4A42] hover:bg-[#ECEEE7]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}

          {filteredObservations.length === 0 ? (
            <div className="py-3 text-center space-y-2.5">
              <p className="text-xs text-[#515C54]">
                {statusFilter !== 'all'
                  ? t(lang, 'noScansMatchFilter')
                  : t(lang, 'noObservationsRecorded')}
              </p>
              {statusFilter === 'all' && (
                <button
                  type="button"
                  onClick={onStartScan}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'startFirstScanBtn')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#ECEEE7]">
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
              {farms.length} {t(lang, 'farmsWord')} · {plots.length} {t(lang, 'plotsWord')} · {plants.length} {t(lang, 'plantsWord')} · {observations.length} {t(lang, 'scansWord')}
            </span>
            <span aria-hidden="true" className="text-[#CDD2C5]">|</span>
            {renderStatusIndicator(honestStatus.tone, honestStatus.label)}
            {totalAlertCount > 0 && (
              <>
                <span aria-hidden="true" className="text-[#CDD2C5]">|</span>
                <button
                  type="button"
                  onClick={() => onOpenTab(activePestAlerts.length > 0 ? 'followups' : 'weather')}
                  className="inline-flex items-center gap-1 font-semibold text-[#9A3412] hover:underline cursor-pointer"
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
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white text-xs font-semibold inline-flex items-center gap-2 smooth-transition cursor-pointer shrink-0"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'scanFlowerCropBtn')}</span>
            </button>
            {onTrySamplePhoto && (
              <button
                type="button"
                onClick={onTrySamplePhoto}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D8DDD4] bg-white hover:bg-[#EFF4EE] text-[#14241C] text-xs font-semibold inline-flex items-center gap-1.5 smooth-transition cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                <span>{t(lang, 'trySamplePhotoBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenTab('investigate')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D8DDD4] bg-white hover:bg-[#FFEDE3] text-[#14241C] text-xs font-semibold inline-flex items-center gap-1.5 smooth-transition cursor-pointer shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
              <span>{t(lang, 'ctaInvestigate')}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('farms')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] hover:bg-[#EFF4EE] text-[#14241C] text-xs font-semibold inline-flex items-center gap-1.5 smooth-transition cursor-pointer shrink-0"
            >
              <Sprout className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
              <span>{t(lang, 'manageFarmsBtn')}</span>
            </button>
          </div>
        </section>

        {/* 2. Visual Analytics Row: Crop Health Donut + Weather/Soil Chart */}
        <section className="grid grid-cols-12 gap-4 items-stretch">
          {/* Left: Crop Health Donut & Top Crops Mini-Bars */}
          <article className="col-span-6 card-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#14241C]">
                {t(lang, 'cropHealthOverviewTitle')}
              </h2>
              {statusFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="text-xs font-semibold text-[#1B4332] hover:underline cursor-pointer"
                >
                  {t(lang, 'clearFilterBtn')}
                </button>
              ) : (
                <span className="text-xs font-mono text-[#515C54] tabular-nums">
                  {observations.length} {t(lang, 'totalWord')}
                </span>
              )}
            </div>

            <CropHealthDonutChart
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

            {/* Top Crops Horizontal Mini Bars (or honest prompt when empty) */}
            {scanStats.topCrops.length > 0 ? (
              <div className="pt-3 border-t border-[#ECEEE7] space-y-2">
                {scanStats.topCrops.map((item) => {
                  const pct = Math.round((item.total / Math.max(1, observations.length)) * 100);
                  const healthyRatio = Math.round((item.healthy / Math.max(1, item.total)) * 100);
                  return (
                    <div key={item.crop} className="flex items-center gap-3 text-xs">
                      <span className="w-24 font-semibold text-[#14241C] truncate shrink-0">
                        {item.crop}
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-[#ECEEE7] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#2D6A4F]"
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
                    className="font-semibold text-[#1B4332] hover:underline whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {t(lang, 'trySampleShort')}
                  </button>
                )}
              </div>
            )}
          </article>

          {/* Right: 7-Day Temp/Rain SVG Chart + Soil Moisture Optimal Band */}
          <article className="col-span-6 card-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-[#14241C] flex items-center gap-1.5">
                  <CloudSun className="w-4 h-4 text-[#1B4332] shrink-0" />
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
                className="text-xs font-semibold text-[#1B4332] hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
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
          <article className="col-span-7 card-surface rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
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
                className="text-xs font-semibold text-[#1B4332] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>{t(lang, 'allScansLink')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {filteredObservations.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-4 text-center gap-2.5">
                <Leaf className="w-6 h-6 text-[#2D6A4F]" />
                <p className="text-xs text-[#515C54] max-w-sm">
                  {statusFilter !== 'all'
                    ? t(lang, 'noScansMatchFilter')
                    : t(lang, 'noObservationsRecorded')}
                </p>
                <button
                  type="button"
                  onClick={statusFilter !== 'all' ? () => setStatusFilter('all') : onStartScan}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#14241C] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{statusFilter !== 'all' ? t(lang, 'showAllBtn') : t(lang, 'startFirstScanBtn')}</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECEEE7]">
                {filteredObservations.map((obs) => renderCompactObservationRow(obs))}
              </div>
            )}
          </article>

          {/* Merged Alerts & Next Follow-Up */}
          <article className="col-span-5 card-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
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
                      className="w-full text-left flex items-start gap-2 text-xs text-[#9A3412] hover:opacity-80 cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold truncate">{topPestAlert.title}</div>
                        <p className="text-[11px] text-[#515C54] line-clamp-1">{topPestAlert.message}</p>
                      </div>
                    </button>
                  )}
                  {topWeatherAlert && (
                    <button
                      type="button"
                      onClick={() => onOpenTab('weather')}
                      className="w-full text-left flex items-start gap-2 text-xs text-[#6E3900] hover:opacity-80 cursor-pointer"
                    >
                      <CloudSun className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold truncate">{topWeatherAlert.title}</div>
                        <p className="text-[11px] text-[#515C54] line-clamp-1">{topWeatherAlert.message}</p>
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
                className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EFF4EE] hover:bg-[#DDF0D8] text-[#1B4332] text-xs font-semibold inline-flex items-center justify-center gap-1.5 smooth-transition cursor-pointer"
              >
                <span>{priorityObservation ? t(lang, 'openCareGuideBtn') : t(lang, 'tabFollowups')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('followups')}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E4DC] bg-white hover:bg-[#FAF9F5] text-[#14241C] text-xs font-semibold smooth-transition cursor-pointer whitespace-nowrap"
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
