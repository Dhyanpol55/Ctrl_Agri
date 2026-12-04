import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  Camera,
  CloudSun,
  Compass,
  Droplets,
  Leaf,
  MapPin,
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
}) => {
  const pendingFollowUps = followUps.filter((f) => f.status !== 'completed');
  const activePestAlerts = pestAlerts.filter((a) => !acknowledgedPestIds[a.id]);
  const recentObservations = observations.slice(0, 4);
  const totalAlertCount = weatherAlerts.length + activePestAlerts.length;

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
    ],
    lang
  );

  const currentWeather = weatherData?.current;

  return (
    <div className="space-y-6">
      {/* Editorial Hero & Primary Actions */}
      <section className="card-surface rounded-2xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#2D6A4F]">
                {trOverviewEyebrow || 'BloomGuard Field Intelligence'}
              </div>
              <h1 className="text-2xl sm:text-[32px] font-bold text-[#14241C] leading-[1.16] tracking-[-0.02em]">
                {trOverviewTitle || 'Monitor crop & flower health across every plot'}
              </h1>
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
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-[#11221A]/90 border-t border-white/15 px-5 py-3.5 text-white">
              <div className="text-xs font-semibold">{t(lang, 'heroBadgeReady')}</div>
              <div className="text-[11px] text-stone-200 mt-0.5">{t(lang, 'heroBadgeSub')}</div>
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
  );
};
