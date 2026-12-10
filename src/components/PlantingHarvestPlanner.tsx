import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  CloudRain,
  Compass,
  HeartPulse,
  Loader2,
  RefreshCw,
  Save,
  Sprout,
  Sun,
} from 'lucide-react';
import { CROP_CATEGORIES, CROP_REGISTRY } from '../shared/cropRegistry.ts';
import { type HistoricalClimateSummary, type PlantingAndHarvestPlan } from '../shared/cropCalendar.ts';
import { type Language, t } from '../shared/translations.ts';
import { apiFetch } from '../lib/api.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

interface PlantingHarvestPlannerProps {
  lang?: Language;
  selectedPlot: any | null;
  farms: any[];
  plots: any[];
  observationsCount: number;
  onSelectPlot: (plotId: string) => void;
  onRefreshData: () => Promise<void>;
}

interface PlannerApiResponse {
  observationScope: string;
  climate: HistoricalClimateSummary;
  plan: PlantingAndHarvestPlan;
}

const RATING_STYLES: Record<string, string> = {
  ideal: 'border-emerald-300 bg-emerald-50/80 text-emerald-950',
  good: 'border-sky-200 bg-sky-50/70 text-sky-950',
  caution: 'border-amber-200 bg-amber-50/70 text-amber-950',
  avoid: 'border-rose-200 bg-rose-50/70 text-rose-950',
};

const HARVEST_STATUS_LABELS: Record<string, { label: string; style: string }> = {
  on_schedule: { label: 'On Schedule', style: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  ready_now: { label: 'Ready to Harvest', style: 'border-emerald-400 bg-emerald-100 text-emerald-950' },
  recovery_buffer_added: { label: 'Recovery Buffer Added', style: 'border-amber-300 bg-amber-50 text-amber-950' },
  early_salvage_advised: { label: 'Early Selective Harvest Advised', style: 'border-rose-300 bg-rose-50 text-rose-950' },
};

export const PlantingHarvestPlanner: React.FC<PlantingHarvestPlannerProps> = ({
  lang = 'en',
  selectedPlot,
  farms,
  plots,
  observationsCount,
  onSelectPlot,
  onRefreshData,
}) => {
  const [previewCrop, setPreviewCrop] = useState<string>('Tomato');
  const [sowingDateInput, setSowingDateInput] = useState<string>('');
  const [stageInput, setStageInput] = useState<string>('flowering');
  const [data, setData] = useState<PlannerApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [savingDate, setSavingDate] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (selectedPlot) {
      setSowingDateInput(selectedPlot.plantingDate ? String(selectedPlot.plantingDate).slice(0, 10) : '');
      setStageInput(selectedPlot.growthStage || 'flowering');
      setSaveMessage('');
    }
  }, [selectedPlot?.id, selectedPlot?.plantingDate, selectedPlot?.growthStage]);

  const fetchPlan = async (customSowing?: string, customStage?: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      if (selectedPlot) {
        const params = new URLSearchParams();
        const dt = customSowing !== undefined ? customSowing : sowingDateInput;
        const st = customStage !== undefined ? customStage : stageInput;
        if (dt) params.set('plantingDate', dt);
        if (st) params.set('growthStage', st);
        const res = await apiFetch(`/api/v1/plots/${selectedPlot.id}/planting-harvest-plan?${params.toString()}`);
        setData(res);
      } else {
        const fallbackFarm = farms[0];
        const params = new URLSearchParams({
          crop: previewCrop,
          lat: String(fallbackFarm?.latitude ?? 15.8497),
          lng: String(fallbackFarm?.longitude ?? 74.4977),
          growthStage: customStage ?? stageInput,
        });
        if (customSowing ?? sowingDateInput) {
          params.set('plantingDate', customSowing ?? sowingDateInput);
        }
        const res = await apiFetch(`/api/v1/climate/schedule-preview?${params.toString()}`);
        setData(res);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to compute planting and harvesting calendar right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchPlan();
  }, [selectedPlot?.id, previewCrop, observationsCount]);

  const handleSaveSowingDate = async () => {
    if (!selectedPlot) return;
    setSavingDate(true);
    setSaveMessage('');
    setErrorMsg('');
    try {
      await apiFetch(`/api/v1/plots/${selectedPlot.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          plantingDate: sowingDateInput,
          growthStage: stageInput,
        }),
      });
      setSaveMessage('Sowing date & stage saved to plot.');
      await onRefreshData();
      await fetchPlan(sowingDateInput, stageInput);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save sowing date.');
    } finally {
      setSavingDate(false);
    }
  };

  const plan = data?.plan;
  const climate = data?.climate;
  const harvestBadge = plan ? HARVEST_STATUS_LABELS[plan.harvestPlan.status] || HARVEST_STATUS_LABELS.on_schedule : null;

  const [
    trSaveMessage,
    trErrorMsg,
    trHarvestBadgeLabel,
    trHealthImpactNote,
    trWeatherTimingNote,
    trChecklist0,
    trChecklist1,
    trChecklist2,
    trWin0Rationale,
    trWin1Rationale,
    trWin2Rationale,
    trCarryoverNote,
  ] = useTranslatedTexts(
    [
      saveMessage,
      errorMsg,
      harvestBadge?.label,
      plan?.harvestPlan.healthImpactNote,
      plan?.harvestPlan.weatherTimingNote,
      plan?.harvestPlan.actionChecklist?.[0],
      plan?.harvestPlan.actionChecklist?.[1],
      plan?.harvestPlan.actionChecklist?.[2],
      plan?.topPlantingWindows?.[0]?.rationale,
      plan?.topPlantingWindows?.[1]?.rationale,
      plan?.topPlantingWindows?.[2]?.rationale,
      plan?.diseaseCarryoverNote,
    ],
    lang
  );
  const trChecklist = [trChecklist0, trChecklist1, trChecklist2];
  const trWinRationales = [trWin0Rationale, trWin1Rationale, trWin2Rationale];

  return (
    <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Header & Plot/Sowing Date Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E4DC] pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-[#14241C] flex items-center gap-2 tracking-tight">
            <Calendar className="w-5 h-5 text-[#1B4332] shrink-0" />
            {t(lang, 'plannerTitle')}
          </h2>
          <p className="text-xs text-[#515C54] max-w-2xl leading-relaxed">
            {t(lang, 'plannerSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          {plots.length > 0 ? (
            <div>
              <label className="block text-[11px] font-semibold text-[#515C54] mb-1">{t(lang, 'activePlotLabel')}</label>
              <select
                aria-label={t(lang, 'activePlotLabel')}
                value={selectedPlot ? String(selectedPlot.id) : ''}
                onChange={(e) => onSelectPlot(e.target.value)}
                className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-sm text-[#14241C]"
              >
                {plots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.crop}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-[#515C54] mb-1">{t(lang, 'previewCropLabel')}</label>
              <select
                aria-label={t(lang, 'previewCropLabel')}
                value={previewCrop}
                onChange={(e) => setPreviewCrop(e.target.value)}
                className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-sm text-[#14241C]"
              >
                {CROP_CATEGORIES.map((cat) => (
                  <optgroup key={cat} label={cat}>
                    {CROP_REGISTRY.filter((c) => c.category === cat).map((c) => (
                      <option key={c.id} value={c.nameEn}>
                        {lang === 'kn' ? c.nameKn : c.nameEn}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#515C54] mb-1">{t(lang, 'sowingDateLabel')}</label>
            <input
              aria-label={t(lang, 'sowingDateLabel')}
              type="date"
              value={sowingDateInput}
              onChange={(e) => setSowingDateInput(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-sm font-mono tabular-nums text-[#14241C]"
            />
          </div>

          <button
            type="button"
            onClick={() => void fetchPlan(sowingDateInput, stageInput)}
            disabled={loading}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] hover:bg-[#FAF9F5] inline-flex items-center gap-1.5 cursor-pointer smooth-transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t(lang, 'recalculateBtn')}
          </button>

          {selectedPlot && (
            <button
              type="button"
              onClick={handleSaveSowingDate}
              disabled={savingDate}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#14241C] inline-flex items-center gap-1.5 cursor-pointer smooth-transition"
            >
              <Save className="w-3.5 h-3.5" />
              {savingDate ? t(lang, 'savingBtn') : t(lang, 'saveToPlotBtn')}
            </button>
          )}
        </div>
      </div>

      {saveMessage && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{trSaveMessage || saveMessage}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
          {trErrorMsg || errorMsg}
        </div>
      )}

      {loading && !plan && (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-6 flex items-center gap-3 text-sm text-stone-600">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-800 shrink-0" />
          <span>{t(lang, 'loadingBtn')}</span>
        </div>
      )}

      {plan && climate && (
        <div className="space-y-5">
          {/* Recorded Observations & Climate Source Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5">
              <div className="text-[11px] font-mono uppercase text-stone-600">Crop Lifecycle (DAS)</div>
              <div className="text-lg font-bold text-[#13261E] font-mono tabular-nums mt-0.5">
                {plan.harvestPlan.das !== null ? `${plan.harvestPlan.das} days` : '—'}
                <span className="text-xs font-normal text-stone-600 ml-1.5">
                  (Week {plan.harvestPlan.currentWeek})
                </span>
              </div>
              <div className="text-[11px] text-stone-600 mt-1">
                {plan.plantingDateEstimated
                  ? `Estimated from "${plan.growthStage.replace(/_/g, ' ')}" stage`
                  : `Sown ${plan.plantingDateUsed}`}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5">
              <div className="text-[11px] font-mono uppercase text-stone-600 flex items-center gap-1">
                <HeartPulse className="w-3.5 h-3.5 text-emerald-800" />
                Observed Health Score
              </div>
              <div className="text-lg font-bold text-[#13261E] font-mono tabular-nums mt-0.5">
                {plan.observationSummary.healthScorePct}%
                <span className="text-xs font-normal text-stone-600 ml-1.5">
                  ({plan.observationSummary.totalObservations} scans)
                </span>
              </div>
              <div className="text-[11px] text-stone-600 mt-1 truncate">
                Latest: {plan.observationSummary.latestCondition}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5">
              <div className="text-[11px] font-mono uppercase text-stone-600 flex items-center gap-1">
                <Sun className="w-3.5 h-3.5 text-amber-700" />
                Recent 7-Day Climate
              </div>
              <div className="text-lg font-bold text-[#13261E] font-mono tabular-nums mt-0.5">
                {climate.recent7dAvgTempC ?? '—'}°C · {climate.recent7dTotalRainMm} mm
              </div>
              <div className="text-[11px] text-stone-600 mt-1 tabular-nums">
                Avg Humidity: {climate.recent7dAvgHumidityPct ?? '—'}% RH
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5">
              <div className="text-[11px] font-mono uppercase text-stone-600 flex items-center gap-1">
                <Compass className="w-3.5 h-3.5 text-emerald-800" />
                Climate Data Source
              </div>
              <div className="text-xs font-semibold text-[#13261E] mt-1">
                {climate.source}
              </div>
              <div className="text-[11px] font-mono text-stone-600 mt-1 tabular-nums">
                {climate.periodStart} to {climate.periodEnd}
              </div>
            </div>
          </div>

          {/* Primary Recommendations: Optimal Harvest & Optimal Next Planting */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Optimal Harvest Window Card */}
            <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono uppercase tracking-wide text-stone-600">
                  1. Optimal Harvest Window ({plan.crop})
                </div>
                {harvestBadge && (
                  <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${harvestBadge.style}`}>
                    {trHarvestBadgeLabel || harvestBadge.label}
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                <div className="text-xs text-emerald-900 font-medium">{t(lang, 'plannerTitle')}</div>
                <div className="text-xl font-bold text-[#13261E] font-mono tabular-nums mt-0.5">
                  {plan.harvestPlan.recommendedHarvestStart} → {plan.harvestPlan.recommendedHarvestEnd}
                </div>
                <div className="mt-2 h-2 w-full rounded-full bg-stone-200 overflow-hidden">
                  <div
                    className="h-full bg-[#1B4332] transition-all"
                    style={{ width: `${plan.harvestPlan.progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-stone-600 mt-1 tabular-nums">
                  <span>{plan.harvestPlan.progressPct}%</span>
                  <span>{plan.harvestPlan.estimatedMaturityDays}</span>
                </div>
              </div>

              <div className="space-y-2 text-xs text-stone-700 leading-relaxed">
                <div>{trHealthImpactNote || plan.harvestPlan.healthImpactNote}</div>
                <div>{trWeatherTimingNote || plan.harvestPlan.weatherTimingNote}</div>
              </div>

              <ul className="space-y-1.5 pt-2 border-t border-stone-100 text-xs text-stone-700">
                {plan.harvestPlan.actionChecklist.map((step, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{trChecklist[i] || step}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Next Optimal Planting Windows Card */}
            <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono uppercase tracking-wide text-stone-600 flex items-center gap-1.5">
                  <Sprout className="w-3.5 h-3.5 text-emerald-800" />
                  {t(lang, 'sowingDateLabel')}
                </div>
                <span className="text-[11px] font-mono text-stone-600">
                  {plan.lifecycleSpec.cropRotationFamily}
                </span>
              </div>

              <div className="space-y-2.5">
                {plan.topPlantingWindows.map((win, idx) => (
                  <div
                    key={`${win.monthIndex}-${win.year}`}
                    className={`rounded-xl border p-3 ${RATING_STYLES[win.rating] || 'border-stone-200 bg-stone-50'}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-sm">
                        #{idx + 1} · {win.monthLabel} {win.year}{' '}
                        <span className="font-mono text-xs font-normal tabular-nums ml-1">
                          ({win.recommendedStartDate} → {win.recommendedEndDate})
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold tabular-nums">
                        {win.suitabilityScore}/100 ({win.rating.toUpperCase()})
                      </span>
                    </div>
                    <div className="text-[11px] font-mono mt-1 opacity-85 tabular-nums">
                      {win.avgTempRangeC} · {win.expectedRainfallMm} mm · RH {win.avgHumidityPct}%
                    </div>
                    <p className="text-xs mt-1 leading-relaxed">{trWinRationales[idx] || win.rationale}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3 text-xs text-stone-700 space-y-1">
                <div className="font-semibold text-[#13261E]">
                  {plan.diseaseCarryoverGapDays}d
                </div>
                <p>{trCarryoverNote || plan.diseaseCarryoverNote}</p>
              </div>
            </div>
          </div>

          {/* 12-Month Historical Climate & Planting Suitability Matrix */}
          <div className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#13261E] flex items-center gap-1.5">
                <CloudRain className="w-4 h-4 text-emerald-800" />
                12-Month Historical Climate Normals & Planting Suitability ({plan.crop})
              </div>
              <div className="text-[11px] text-stone-600">
                Standard Seasons: {plan.lifecycleSpec.recommendedSeasons}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {plan.monthlySuitability.map((m) => (
                <div
                  key={`${m.monthIndex}-${m.year}`}
                  title={m.rationale}
                  className={`rounded-xl border p-2.5 text-xs space-y-1 ${RATING_STYLES[m.rating] || 'border-stone-200 bg-stone-50'}`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>
                      {m.monthLabel} {String(m.year).slice(-2)}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">{m.suitabilityScore}%</span>
                  </div>
                  <div className="font-mono text-[11px] tabular-nums">
                    {m.avgTempRangeC} · {m.expectedRainfallMm}mm
                  </div>
                  <div className="text-[10px] uppercase tracking-wide font-semibold opacity-80">
                    {m.rating} · RH {m.avgHumidityPct}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
