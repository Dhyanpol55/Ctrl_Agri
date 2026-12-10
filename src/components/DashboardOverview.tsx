import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  Camera,
  CloudSun,
  Compass,
  Droplets,
  Flower2,
  Leaf,
  Map as MapIcon,
  MapPin,
  Mic,
  Plus,
  ScanSearch,
  Sparkles,
  Sprout,
  Thermometer,
  Wind,
} from 'lucide-react';
import { type Language, t } from '../shared/translations.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';
import { type ProactivePestAlert } from '../shared/pestTrendAlerts.ts';
import { type RealtimeWeatherAlert } from './WeatherAndMaps.tsx';
import heroMarigoldAssetUrl from '../assets/images/hero_marigold_field_1795686636784.jpg';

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
  onStartScan: () => void;
  onOpenTab: (tab: 'scan' | 'farms' | 'investigate' | 'weather' | 'followups' | 'agronomist') => void;
  onInspectObservation: (obs: any) => void;
  onOpenChat?: (prompt?: string) => void;
  onOpenIntroGuide?: () => void;
}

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
  onStartScan,
  onOpenTab,
  onInspectObservation,
  onOpenChat,
}) => {
  const [selectedPlotFilter, setSelectedPlotFilter] = useState<string>('all');
  const [askQuery, setAskQuery] = useState<string>('');

  const pendingFollowUps = followUps.filter((f) => f.status !== 'completed');
  const activePestAlerts = pestAlerts.filter((a) => !acknowledgedPestIds[a.id]);
  const recentObservations = observations.slice(0, 4);
  const totalAlertCount = weatherAlerts.length + activePestAlerts.length;

  const currentHour = new Date().getHours();
  const timeGreetingRaw =
    currentHour < 12 ? 'Good morning' : currentHour < 17 ? 'Good afternoon' : 'Good evening';

  const [
    trOverviewEyebrow,
    trOverviewTitle,
    trOverviewSub,
    trQuickActions,
    trFarmSummaryTitle,
    trFarmsLabel,
    trPlotsLabel,
    trPlantsLabel,
    trScansLabel,
    trRecentObsTitle,
    trViewAllScans,
    trNoObsYet,
    trAlertsTitle,
    trNoAlerts,
    trFollowupsTitle,
    trNoFollowups,
    trWeatherTitle,
    trOpenWeather,
    trManageFarms,
    trDueLabel,
    trTimeGreeting,
    trAskPlaceholder,
    trRecentScansShort,
    trNewScanLabel,
  ] = useTranslatedTexts(
    [
      'BloomGuard Field Intelligence',
      'Monitor crop & flower health across every plot',
      'Capture crisp field photos for early stress screening, track weather risks, and keep follow-up care on schedule.',
      'Quick Actions',
      'Farm & Monitoring Summary',
      'Registered Farms',
      'Active Plots',
      'Tracked Plants',
      'Recorded Scans',
      'Recent Observations',
      'Open Scan Workspace',
      'No crop scans recorded yet. Capture or upload your first leaf or blossom photo to begin tracking.',
      'Important Alerts',
      'No active weather or pest warnings right now.',
      'Pending Follow-Ups',
      'All scheduled field follow-ups are complete.',
      'Field Weather Context',
      'Forecast & Map',
      'Manage Farms',
      'Due',
      timeGreetingRaw,
      'Ask Plant Doctor or scan...',
      'Recent Scans',
      'New Scan',
    ],
    lang
  );

  const currentWeather = weatherData?.current;

  const healthyCount = observations.filter(
    (o) => String(o.visualCondition || '').toLowerCase() === 'healthy'
  ).length;
  const farmHealthPct =
    observations.length > 0 ? Math.round((healthyCount / observations.length) * 100) : 100;

  // Determine real priority item for Mobile Priority Card & Tablet Field Context
  const priorityObservation =
    observations.find(
      (o) => o.visualCondition && String(o.visualCondition).toLowerCase() !== 'healthy'
    ) || observations[0] || null;
  const topPendingFollowUp = pendingFollowUps[0] || null;
  const topPestAlert = activePestAlerts[0] || null;
  const topWeatherAlert = weatherAlerts[0] || null;

  const priorityTitle = topPendingFollowUp
    ? topPendingFollowUp.title
    : topPestAlert
      ? topPestAlert.title
      : priorityObservation
        ? `${priorityObservation.crop || 'Field Crop'} · ${
            priorityObservation?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
            String(priorityObservation.visualCondition || 'field_check').replace(/_/g, ' ')
          }`
        : 'Ready for Morning Field Check';

  const priorityBadge = topPendingFollowUp?.dueDate
    ? `${trDueLabel || 'Due'} ${String(topPendingFollowUp.dueDate).slice(5, 10)}`
    : topPestAlert
      ? 'Alert'
      : priorityObservation && String(priorityObservation.visualCondition || '').toLowerCase() !== 'healthy'
        ? 'Action Needed'
        : 'All Clear';

  const priorityIsWarning = Boolean(
    topPendingFollowUp ||
      topPestAlert ||
      topWeatherAlert ||
      (priorityObservation && String(priorityObservation.visualCondition || '').toLowerCase() !== 'healthy')
  );

  const priorityDescription = topPendingFollowUp?.notes
    ? topPendingFollowUp.notes
    : topPestAlert?.message
      ? topPestAlert.message
      : topWeatherAlert?.message
        ? topWeatherAlert.message
        : priorityObservation?.fusionBreakdown?.stage3VisualAssessment?.immediateAction
          ? priorityObservation.fusionBreakdown.stage3VisualAssessment.immediateAction
          : priorityObservation?.fusionBreakdown?.plainExplanationEn ||
            'Capture crisp blossom or leaf photos to detect early stress before flowers drop.';

  // Build real filter chips from plots or observation crops
  const plotFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string }> = [{ key: 'all', label: 'All Plots' }];
    const seen = new Set<string>();
    for (const plot of plots) {
      const key = `plot:${plot.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        chips.push({ key, label: `${plot.name}${plot.crop ? ` · ${plot.crop}` : ''}` });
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
  }, [plots, observations]);

  const filteredMobileObservations = useMemo(() => {
    if (selectedPlotFilter === 'all') return observations.slice(0, 5);
    if (selectedPlotFilter.startsWith('plot:')) {
      const pid = selectedPlotFilter.slice(5);
      return observations.filter((o) => String(o.plotId) === pid).slice(0, 5);
    }
    if (selectedPlotFilter.startsWith('crop:')) {
      const cropLower = selectedPlotFilter.slice(5);
      return observations
        .filter((o) => String(o.crop || '').toLowerCase() === cropLower)
        .slice(0, 5);
    }
    return observations.slice(0, 5);
  }, [observations, selectedPlotFilter]);

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = askQuery.trim();
    if (onOpenChat) {
      onOpenChat(trimmed || undefined);
      setAskQuery('');
    } else {
      onStartScan();
    }
  };

  const handleOpenPriorityAction = () => {
    if (priorityObservation) {
      onInspectObservation(priorityObservation);
    } else if (topPendingFollowUp || topPestAlert) {
      onOpenTab('followups');
    } else {
      onStartScan();
    }
  };

  const renderObservationCard = (obs: any, compact = false) => {
    const problemLabel =
      obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
      String(obs.visualCondition || 'field_check').replace(/_/g, ' ');
    const confPct = Math.round((obs.confidence || 0) * 100);
    const dateLabel = String(obs.capturedAt || obs.createdAt || '').slice(0, 10);
    const isHealthy = String(obs.visualCondition || '').toLowerCase() === 'healthy';
    const plotMatch = plots.find((p) => String(p.id) === String(obs.plotId));

    return (
      <button
        key={obs.id}
        type="button"
        onClick={() => onInspectObservation(obs)}
        className={`w-full rounded-xl bg-white border border-[#C1C8C2]/55 shadow-xs ${
          compact ? 'p-3' : 'p-3.5'
        } flex items-center gap-3 text-left hover:bg-[#F3F4F0] smooth-transition cursor-pointer`}
      >
        {obs.imageDataUrl ? (
          <img
            src={obs.imageDataUrl}
            alt={`${obs.crop || 'Crop'} scan`}
            referrerPolicy="no-referrer"
            className={`${compact ? 'w-14 h-14' : 'w-16 h-16'} rounded-xl object-cover border border-[#E2E4DC] shrink-0 bg-[#EAECE6]`}
          />
        ) : (
          <div
            className={`${compact ? 'w-14 h-14' : 'w-16 h-16'} rounded-xl border border-[#E2E4DC] bg-[#EFF4EE] flex items-center justify-center shrink-0`}
          >
            <Leaf className="w-5 h-5 text-[#16422F]" />
          </div>
        )}

        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-[15px] font-semibold text-[#1A1C1A] truncate">
              {obs.crop || 'Field Crop'}
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 capitalize ${
                isHealthy
                  ? 'bg-[#CAECBC] text-[#1C3716]'
                  : 'bg-[#FFEDE3] text-[#6E3900]'
              }`}
            >
              {isHealthy
                ? `Healthy${confPct > 0 ? ` · ${confPct}%` : ''}`
                : problemLabel}
            </span>
          </div>
          <p className="text-xs text-[#414943] truncate tabular-nums">
            {plotMatch?.name || String(obs.growthStage || 'flowering').replace(/_/g, ' ')}
            {confPct > 0 ? ` · ${confPct}% match` : ''}
            {dateLabel ? ` · ${dateLabel}` : ''}
          </p>
        </div>
      </button>
    );
  };

  return (
    <>
      {/* =================================================================== */}
      {/* MOBILE HOME OVERVIEW (< 768px) — Matches Mobile Prototype           */}
      {/* =================================================================== */}
      <div className="md:hidden flex flex-col gap-5 pb-4">
        {/* Native App Greeting + Live Weather Pill */}
        <section aria-label="Greeting and weather" className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-xs font-semibold text-[#002B1B]">
              {trOverviewEyebrow || 'BloomGuard Field AI'}
            </span>
            <h2 className="font-display text-2xl font-bold text-[#1A1C1A] tracking-[-0.02em] truncate">
              {trTimeGreeting || timeGreetingRaw}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('weather')}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full bg-[#CAECBC] text-[#1C3716] shrink-0 cursor-pointer hover:brightness-95 smooth-transition"
          >
            <CloudSun className="w-4 h-4 shrink-0" />
            <span className="text-xs font-semibold tabular-nums whitespace-nowrap">
              {currentWeather?.temperatureC != null
                ? `${Math.round(currentWeather.temperatureC)}°C · ${weatherAlerts.length > 0 ? 'Alert' : 'Clear'}`
                : 'Weather'}
            </span>
          </button>
        </section>

        {/* Gemini-Style Ask & Scan Launcher */}
        <section aria-label="AI Ask and Scan Launcher">
          <form
            onSubmit={handleAskSubmit}
            className="rounded-full bg-white p-1.5 pl-4 shadow-md border border-[#C1C8C2]/60 flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-[#002B1B] shrink-0" />
            <input
              type="text"
              value={askQuery}
              onChange={(e) => setAskQuery(e.target.value)}
              placeholder={trAskPlaceholder || 'Ask Plant Doctor or scan...'}
              aria-label="Ask Plant Doctor"
              className="flex-1 min-w-0 bg-transparent text-sm text-[#1A1C1A] placeholder:text-[#414943] py-1.5 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => (onOpenChat ? onOpenChat() : onOpenTab('investigate'))}
              aria-label="Open Plant Doctor Chat"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full text-[#414943] hover:bg-[#F3F4F0] shrink-0 cursor-pointer"
            >
              <Mic className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onStartScan}
              aria-label="Open AI Scanner"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#002B1B] text-white hover:bg-[#16422F] shrink-0 cursor-pointer"
            >
              <Camera className="w-5 h-5" />
            </button>
          </form>
        </section>

        {/* Native App Quick-Action Shortcuts */}
        <section aria-label="Quick actions" className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onStartScan}
            className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F3F4F0] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#002B1B] text-white flex items-center justify-center shadow-sm">
              <ScanSearch className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold text-[#1A1C1A] text-center">{t(lang, 'shortScan')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('investigate')}
            className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F3F4F0] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FFEDE3] text-[#6E3900] flex items-center justify-center">
              <Flower2 className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold text-[#1A1C1A] text-center">Blossoms</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('farms')}
            className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F3F4F0] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#CAECBC] text-[#1C3716] flex items-center justify-center">
              <Sprout className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold text-[#1A1C1A] text-center">My Plots</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('weather')}
            className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F3F4F0] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-white shadow-sm border border-[#E2E4DC] text-[#1A1C1A] flex items-center justify-center">
              <MapIcon className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold text-[#1A1C1A] text-center">KVK Map</span>
          </button>
        </section>

        {/* Priority Field Action Card (with Hero Visual) */}
        <section aria-labelledby="mobile-priority-heading">
          <article className="rounded-2xl bg-white shadow-sm border border-[#E2E4DC] overflow-hidden flex flex-col">
            <div className="relative h-36 w-full bg-[#16422F]">
              <img
                src={heroMarigoldAssetUrl}
                alt="Healthy flowering crop field in morning sunlight"
                referrerPolicy="no-referrer"
                fetchPriority="high"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#002B1B] to-transparent opacity-90" />
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-white shadow-sm flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    farmHealthPct >= 75 ? 'bg-[#2E7D32]' : 'bg-[#D97707]'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-[#1A1C1A] tabular-nums">
                  {observations.length > 0 ? `${farmHealthPct}% Farm Health` : 'Field Ready'}
                </span>
              </div>
              <div className="absolute inset-x-0 bottom-0 px-4 py-2.5 flex items-center justify-between gap-2 text-white">
                <span className="text-xs font-semibold tabular-nums">
                  {farms.length} Farms · {plots.length} Plots · {observations.length} Scans
                </span>
                <span className="font-mono text-[11px] text-[#CCFCE0]">All Crops</span>
              </div>
            </div>

            <div className="p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <BellRing
                    className={`w-4 h-4 shrink-0 ${priorityIsWarning ? 'text-[#D97707]' : 'text-[#2E7D32]'}`}
                  />
                  <h2
                    id="mobile-priority-heading"
                    className="font-display text-[15px] font-bold text-[#1A1C1A] truncate"
                  >
                    {priorityTitle}
                  </h2>
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    priorityIsWarning
                      ? 'bg-[#FFEDE3] text-[#6E3900]'
                      : 'bg-[#CAECBC] text-[#1C3716]'
                  }`}
                >
                  {priorityBadge}
                </span>
              </div>

              <p className="text-sm text-[#414943] leading-snug line-clamp-2">
                {priorityDescription}
              </p>

              <footer className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleOpenPriorityAction}
                  className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-full bg-[#002B1B] text-white text-sm font-semibold hover:bg-[#16422F] smooth-transition cursor-pointer"
                >
                  {priorityObservation ? 'Open Care Guide' : t(lang, 'startCropScan')}
                </button>
                <button
                  type="button"
                  onClick={onStartScan}
                  className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-full bg-white text-[#1A1C1A] border border-[#C1C8C2] text-sm font-semibold hover:bg-[#F3F4F0] smooth-transition cursor-pointer"
                >
                  Re-scan
                </button>
              </footer>
            </div>
          </article>
        </section>

        {/* Recent Scans with Interactive Plot Filter Chips */}
        <section aria-labelledby="mobile-observations-heading" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="mobile-observations-heading"
              className="font-display text-lg font-bold text-[#1A1C1A]"
            >
              {trRecentScansShort || 'Recent Scans'}
            </h2>
            <button
              type="button"
              onClick={onStartScan}
              className="inline-flex items-center gap-1 text-[#002B1B] text-sm font-semibold cursor-pointer"
            >
              <span>{trNewScanLabel || 'New Scan'}</span>
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {plotFilterChips.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {plotFilterChips.map((chip) => {
                const active = selectedPlotFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setSelectedPlotFilter(chip.key)}
                    className={`shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold smooth-transition cursor-pointer ${
                      active
                        ? 'bg-[#002B1B] text-white'
                        : 'bg-white border border-[#E2E4DC] text-[#1A1C1A] shadow-2xs'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}

          {filteredMobileObservations.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E4DC] bg-white p-5 text-center space-y-3">
              <Leaf className="w-6 h-6 mx-auto text-[#16422F]" />
              <p className="text-xs text-[#414943]">
                {trNoObsYet ||
                  'No crop scans recorded yet. Capture or upload your first leaf or blossom photo to begin tracking.'}
              </p>
              <button
                type="button"
                onClick={onStartScan}
                className="min-h-[42px] px-4 py-2 rounded-full bg-[#002B1B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{t(lang, 'startCropScan')}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredMobileObservations.map((obs) => renderObservationCard(obs, true))}
            </div>
          )}
        </section>
      </div>

      {/* =================================================================== */}
      {/* TABLET HOME OVERVIEW (768px – 1023px) — Matches Tablet Prototype    */}
      {/* =================================================================== */}
      <div className="hidden md:flex lg:hidden flex-col gap-5 pb-4">
        {/* Gemini-Style Ask & Scan Bar */}
        <section aria-label="AI Ask and Scan Launcher">
          <form
            onSubmit={handleAskSubmit}
            className="rounded-full bg-white p-1.5 pl-5 shadow-sm border border-[#C1C8C2] flex items-center gap-2.5"
          >
            <Sparkles className="w-4 h-4 text-[#002B1B] shrink-0" />
            <input
              type="text"
              value={askQuery}
              onChange={(e) => setAskQuery(e.target.value)}
              placeholder="Ask Plant Doctor or scan a crop..."
              aria-label="Ask Plant Doctor or scan a crop"
              className="flex-1 min-w-0 bg-transparent text-sm text-[#1A1C1A] placeholder:text-[#414943] py-1.5 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => (onOpenChat ? onOpenChat() : onOpenTab('investigate'))}
              aria-label="Open Plant Doctor Chat"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full text-[#414943] hover:bg-[#F3F4F0] shrink-0 cursor-pointer"
            >
              <Mic className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onStartScan}
              aria-label="Open Gemini AI Scanner"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#002B1B] text-white hover:bg-[#16422F] shrink-0 cursor-pointer"
            >
              <Camera className="w-5 h-5" />
            </button>
          </form>
        </section>

        {/* Hero Card (2-column Tablet Split) */}
        <article className="rounded-2xl bg-white shadow-sm border border-[#E2E4DC] overflow-hidden grid grid-cols-12">
          <div className="col-span-7 p-6 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-[#002B1B]">
                {trOverviewEyebrow || 'BloomGuard Field Intelligence'}
              </span>
              <h2 className="font-display text-2xl font-bold text-[#1A1C1A] leading-tight">
                {trOverviewTitle || 'Monitor crop & flower health across every plot'}
              </h2>
              <p className="text-sm text-[#414943] leading-relaxed">
                {trOverviewSub ||
                  'Capture crisp field photos for early stress screening, track weather risks, and keep follow-up care on schedule.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onStartScan}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-full bg-[#002B1B] text-white text-sm font-semibold hover:bg-[#16422F] smooth-transition cursor-pointer"
              >
                <ScanSearch className="w-4 h-4" />
                <span>{t(lang, 'startCropScan')}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('investigate')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2 rounded-full bg-[#F3F4F0] text-[#1A1C1A] text-sm font-semibold hover:bg-[#EDEEEB] smooth-transition cursor-pointer"
              >
                <span>{t(lang, 'ctaInvestigate')}</span>
              </button>
            </div>
          </div>

          <div className="col-span-5 relative min-h-[240px] bg-[#16422F]">
            <img
              src={heroMarigoldAssetUrl}
              alt="Healthy flowering crop field in natural morning light"
              referrerPolicy="no-referrer"
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#002B1B] to-transparent opacity-90" />
            <div className="absolute inset-x-0 bottom-0 px-4 py-2.5">
              <span className="text-xs font-semibold text-white">Vegetables · Fruits · Flowers</span>
            </div>
          </div>
        </article>

        {/* 4-Column Farm Summary Strip */}
        <section aria-label="Farm and Monitoring Summary" className="grid grid-cols-4 gap-3">
          <article className="rounded-2xl bg-white border border-[#E2E4DC] shadow-xs p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-[#414943]">
              {trFarmsLabel || 'Registered Farms'}
            </span>
            <span className="font-display text-2xl font-bold text-[#1A1C1A] tabular-nums">
              {farms.length}
            </span>
          </article>
          <article className="rounded-2xl bg-white border border-[#E2E4DC] shadow-xs p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-[#414943]">
              {trPlotsLabel || 'Active Plots'}
            </span>
            <span className="font-display text-2xl font-bold text-[#1A1C1A] tabular-nums">
              {plots.length}
            </span>
          </article>
          <article className="rounded-2xl bg-white border border-[#E2E4DC] shadow-xs p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-[#414943]">
              {trPlantsLabel || 'Tracked Plants'}
            </span>
            <span className="font-display text-2xl font-bold text-[#1A1C1A] tabular-nums">
              {plants.length}
            </span>
          </article>
          <article className="rounded-2xl bg-[#CAECBC] p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-[#1C3716]">
              {trScansLabel || 'Recorded Scans'}
            </span>
            <span className="font-display text-2xl font-bold text-[#1C3716] tabular-nums">
              {observations.length}
            </span>
          </article>
        </section>

        {/* 2-Column Lower Split */}
        <section className="grid grid-cols-12 gap-5 items-start">
          {/* Left: Recent Observations */}
          <div className="col-span-7 flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#1A1C1A]">
                {trRecentObsTitle || 'Recent Observations'}
              </h2>
              <button
                type="button"
                onClick={onStartScan}
                className="text-sm font-semibold text-[#002B1B] hover:underline shrink-0 cursor-pointer"
              >
                {trNewScanLabel || 'New Scan'}
              </button>
            </div>

            {recentObservations.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E4DC] bg-white p-6 text-center space-y-3">
                <Leaf className="w-7 h-7 mx-auto text-[#16422F]" />
                <p className="text-xs text-[#414943]">
                  {trNoObsYet ||
                    'No crop scans recorded yet. Capture or upload your first leaf or blossom photo to begin tracking.'}
                </p>
                <button
                  type="button"
                  onClick={onStartScan}
                  className="min-h-[42px] px-4 py-2 rounded-full bg-[#002B1B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>{t(lang, 'startCropScan')}</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {recentObservations.map((obs) => renderObservationCard(obs, false))}
              </div>
            )}
          </div>

          {/* Right: Field Context (Weather & Pending Follow-Up) */}
          <div className="col-span-5 flex flex-col gap-3 min-w-0">
            <h2 className="font-display text-lg font-bold text-[#1A1C1A]">Field Context</h2>

            <article
              onClick={() => onOpenTab('weather')}
              className="rounded-2xl bg-white border border-[#C1C8C2]/70 p-4 flex flex-col gap-1.5 cursor-pointer hover:bg-[#F3F4F0] smooth-transition"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-[#1A1C1A]">
                  {weatherAlerts.length > 0 ? weatherAlerts[0].title : 'Weather Normal'}
                </span>
                <span className="text-xs font-semibold text-[#002B1B] tabular-nums shrink-0">
                  {currentWeather?.temperatureC != null
                    ? `${Math.round(currentWeather.temperatureC)}°C · ${currentWeather.relativeHumidity ?? '—'}% RH`
                    : 'View Forecast'}
                </span>
              </div>
              <p className="text-xs text-[#414943] leading-relaxed">
                {weatherAlerts.length > 0
                  ? weatherAlerts[0].message
                  : `Monitoring conditions across ${plots.length} active ${plots.length === 1 ? 'plot' : 'plots'}.`}
              </p>
            </article>

            <article className="rounded-2xl bg-white border border-[#C1C8C2]/70 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-[#1A1C1A]">
                  {trFollowupsTitle || 'Pending Follow-Up'}
                </span>
                {pendingFollowUps.length > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#BA1A1A] text-white text-[11px] font-bold tabular-nums shrink-0">
                    {pendingFollowUps.length}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#414943] leading-relaxed">
                {topPendingFollowUp
                  ? `${topPendingFollowUp.title}${topPendingFollowUp.dueDate ? ` (Due ${String(topPendingFollowUp.dueDate).slice(0, 10)})` : ''}`
                  : trNoFollowups || 'All scheduled field follow-ups are complete.'}
              </p>
              <button
                type="button"
                onClick={() =>
                  priorityObservation
                    ? onInspectObservation(priorityObservation)
                    : onOpenTab('followups')
                }
                className="inline-flex items-center justify-center min-h-[44px] px-5 py-2 rounded-full bg-[#002B1B] text-white text-sm font-semibold hover:bg-[#16422F] smooth-transition cursor-pointer"
              >
                <span>{priorityObservation ? 'Open Care Guide' : t(lang, 'tabFollowups')}</span>
              </button>
            </article>
          </div>
        </section>
      </div>

      {/* =================================================================== */}
      {/* DESKTOP HOME OVERVIEW (>= 1024px) — Preserved Unchanged             */}
      {/* =================================================================== */}
      <div className="hidden lg:block space-y-6">
        {/* Editorial Hero & Primary Actions */}
        <section className="card-surface rounded-2xl overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-[#2D6A4F]">
                  {trOverviewEyebrow || 'BloomGuard Field Intelligence'}
                </div>
                <h2 className="text-2xl sm:text-[32px] font-bold text-[#14241C] leading-[1.16] tracking-[-0.02em]">
                  {trOverviewTitle || 'Monitor crop & flower health across every plot'}
                </h2>
                <p className="text-sm text-[#515C54] max-w-xl leading-relaxed">
                  {trOverviewSub ||
                    'Capture crisp field photos for early stress screening, track weather risks, and keep follow-up care on schedule.'}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-[#515C54]">
                  {trQuickActions || 'Quick Actions'}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onStartScan}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white text-sm font-semibold inline-flex items-center gap-2 smooth-transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{t(lang, 'startCropScan')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTab('investigate')}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#CDD2C5] bg-white hover:bg-[#EFF4EE] text-[#14241C] text-sm font-semibold inline-flex items-center gap-2 smooth-transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Compass className="w-4 h-4 text-[#B45309]" />
                    <span>{t(lang, 'ctaInvestigate')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTab('farms')}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] hover:bg-[#EFF4EE] text-[#14241C] text-sm font-semibold inline-flex items-center gap-2 smooth-transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Sprout className="w-4 h-4 text-[#1B4332]" />
                    <span>{trManageFarms || 'Manage Farms'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[200px] sm:min-h-[240px] bg-[#E8ECE4]">
              <img
                src={heroMarigoldAssetUrl}
                alt="Healthy flowering crop field in natural morning light"
                referrerPolicy="no-referrer"
                fetchPriority="high"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-[#11221A] border-t border-white/15 px-5 py-3.5 text-white">
                <div className="text-xs font-semibold text-white">{t(lang, 'heroBadgeReady')}</div>
                <div className="text-[11px] text-stone-100 mt-0.5">{t(lang, 'heroBadgeSub')}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Farm & Monitoring Summary (Strictly Real State Counts) */}
        <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#14241C]">
              {trFarmSummaryTitle || 'Farm & Monitoring Summary'}
            </h2>
            <button
              type="button"
              onClick={() => onOpenTab('farms')}
              className="text-xs font-semibold text-[#1B4332] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>{trManageFarms || 'Manage Farms'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 space-y-1">
              <div className="text-xs text-[#515C54] font-medium">{trFarmsLabel || 'Registered Farms'}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#14241C]">{farms.length}</div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 space-y-1">
              <div className="text-xs text-[#515C54] font-medium">{trPlotsLabel || 'Active Plots'}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#14241C]">{plots.length}</div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 space-y-1">
              <div className="text-xs text-[#515C54] font-medium">{trPlantsLabel || 'Tracked Plants'}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#14241C]">{plants.length}</div>
            </div>
            <div className="rounded-xl border border-[#D3E0D4] bg-[#EFF4EE] p-4 space-y-1">
              <div className="text-xs text-[#1B4332] font-medium">{trScansLabel || 'Recorded Scans'}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#14241C]">{observations.length}</div>
            </div>
          </div>
        </section>

        {/* Main Content Grid: Recent Observations + Alerts & Weather & Follow-Ups */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Recent Observations */}
          <section className="lg:col-span-7 card-surface rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEE7] pb-3.5">
              <h2 className="text-base font-bold text-[#14241C]">
                {trRecentObsTitle || 'Recent Observations'}
              </h2>
              <button
                type="button"
                onClick={() => onOpenTab('scan')}
                className="text-xs font-semibold text-[#1B4332] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>{trViewAllScans || 'Open Scan Workspace'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentObservations.length === 0 ? (
              <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-6 text-center space-y-3">
                <Leaf className="w-7 h-7 mx-auto text-[#2D6A4F]" />
                <p className="text-xs sm:text-sm text-[#515C54] max-w-md mx-auto">
                  {trNoObsYet ||
                    'No crop scans recorded yet. Capture or upload your first leaf or blossom photo to begin tracking.'}
                </p>
                <button
                  type="button"
                  onClick={onStartScan}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#14241C] cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>{t(lang, 'startCropScan')}</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECEEE7]">
                {recentObservations.map((obs) => {
                  const problemLabel =
                    obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName ||
                    String(obs.visualCondition || 'field_check').replace(/_/g, ' ');
                  const confPct = Math.round((obs.confidence || 0) * 100);
                  const dateLabel = String(obs.capturedAt || obs.createdAt || '').slice(0, 10);
                  const isHealthy = String(obs.visualCondition || '').toLowerCase() === 'healthy';

                  return (
                    <button
                      key={obs.id}
                      type="button"
                      onClick={() => onInspectObservation(obs)}
                      className="w-full py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-left hover:bg-[#FAF9F5] rounded-xl px-2 -mx-2 smooth-transition cursor-pointer min-h-[60px]"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        {obs.imageDataUrl ? (
                          <img
                            src={obs.imageDataUrl}
                            alt={`${obs.crop || 'Crop'} scan`}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-cover border border-[#E2E4DC] shrink-0 bg-[#EAECE6]"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl border border-[#E2E4DC] bg-[#EFF4EE] flex items-center justify-center shrink-0">
                            <Leaf className="w-5 h-5 text-[#1B4332]" />
                          </div>
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-bold text-[#14241C] capitalize truncate">
                            {problemLabel}
                          </div>
                          <div className="text-xs text-[#515C54] truncate">
                            <span className="font-semibold text-[#14241C]">{obs.crop || 'Field Crop'}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="capitalize">{String(obs.growthStage || 'flowering').replace(/_/g, ' ')}</span>
                            {dateLabel ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono tabular-nums">{dateLabel}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-mono font-semibold tabular-nums ${
                            isHealthy ? 'text-[#1B4332]' : 'text-[#9A3412]'
                          }`}
                        >
                          {confPct > 0 ? `${confPct}%` : 'Saved'}
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#515C54]" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right Column: Weather Summary + Alerts + Pending Follow-Ups */}
          <div className="lg:col-span-5 space-y-5">
            {/* Weather Summary */}
            <section className="card-surface rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CloudSun className="w-4 h-4 text-[#1B4332]" />
                  <h2 className="text-sm font-bold text-[#14241C]">
                    {trWeatherTitle || 'Field Weather Context'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTab('weather')}
                  className="text-xs font-semibold text-[#1B4332] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {trOpenWeather || 'Forecast & Map'}
                </button>
              </div>

              {currentWeather ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 text-xs text-[#515C54]">
                    <MapPin className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0" />
                    <span className="truncate">{weatherData.locationName || 'Regional Reference'}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3">
                      <div className="text-[#515C54] flex items-center gap-1">
                        <Thermometer className="w-3.5 h-3.5" />
                        <span>Temp</span>
                      </div>
                      <div className="text-base font-bold font-mono tabular-nums text-[#14241C] mt-1">
                        {currentWeather.temperatureC ?? '—'}°C
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3">
                      <div className="text-[#515C54] flex items-center gap-1">
                        <Droplets className="w-3.5 h-3.5" />
                        <span>Humidity</span>
                      </div>
                      <div className="text-base font-bold font-mono tabular-nums text-[#14241C] mt-1">
                        {currentWeather.relativeHumidity ?? '—'}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3">
                      <div className="text-[#515C54] flex items-center gap-1">
                        <Wind className="w-3.5 h-3.5" />
                        <span>Wind</span>
                      </div>
                      <div className="text-base font-bold font-mono tabular-nums text-[#14241C] mt-1">
                        {currentWeather.windSpeedKmh ?? '—'} <span className="text-[10px] font-normal">km/h</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#515C54]">
                  {t(lang, 'weatherNormalTitle')}
                </p>
              )}
            </section>

            {/* Important Alerts */}
            <section className="card-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-[#B45309]" />
                  <h2 className="text-sm font-bold text-[#14241C]">
                    {trAlertsTitle || 'Important Alerts'}
                  </h2>
                </div>
                {totalAlertCount > 0 && (
                  <span className="text-xs font-mono font-bold tabular-nums text-[#9A3412]">
                    {totalAlertCount}
                  </span>
                )}
              </div>

              {totalAlertCount === 0 ? (
                <p className="text-xs text-[#515C54] rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3">
                  {trNoAlerts || 'No active weather or pest warnings right now.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {activePestAlerts.slice(0, 2).map((alert) => (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => onOpenTab('followups')}
                      className="w-full text-left rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 hover:bg-amber-50 smooth-transition cursor-pointer space-y-0.5"
                    >
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                        <span className="truncate">{alert.title}</span>
                      </div>
                      <p className="text-[11.5px] text-amber-900 line-clamp-2">{alert.message}</p>
                    </button>
                  ))}
                  {weatherAlerts.slice(0, 2).map((alert, idx) => (
                    <button
                      key={`${alert.type}-${idx}`}
                      type="button"
                      onClick={() => onOpenTab('weather')}
                      className="w-full text-left rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3 text-xs text-[#14241C] hover:bg-[#EFF4EE] smooth-transition cursor-pointer space-y-0.5"
                    >
                      <div className="font-bold truncate">{alert.title}</div>
                      <p className="text-[11.5px] text-[#515C54] line-clamp-2">{alert.message}</p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Pending Follow-Ups */}
            <section className="card-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#1B4332]" />
                  <h2 className="text-sm font-bold text-[#14241C]">
                    {trFollowupsTitle || 'Pending Follow-Ups'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTab('followups')}
                  className="text-xs font-semibold text-[#1B4332] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {t(lang, 'tabFollowups')}
                </button>
              </div>

              {pendingFollowUps.length === 0 ? (
                <p className="text-xs text-[#515C54] rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3">
                  {trNoFollowups || 'All scheduled field follow-ups are complete.'}
                </p>
              ) : (
                <div className="divide-y divide-[#ECEEE7]">
                  {pendingFollowUps.slice(0, 3).map((fu) => (
                    <button
                      key={fu.id}
                      type="button"
                      onClick={() => onOpenTab('followups')}
                      className="w-full py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-2 text-left hover:bg-[#FAF9F5] rounded-lg px-2 -mx-2 cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-[#14241C] truncate">{fu.title}</span>
                      <span className="text-[11px] font-mono tabular-nums text-[#515C54] shrink-0">
                        {trDueLabel || 'Due'} {String(fu.dueDate || '').slice(0, 10)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  );
};
