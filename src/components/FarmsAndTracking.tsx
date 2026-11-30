import React, { useEffect, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, MapPin, Plus, Sprout } from 'lucide-react';
import { CROP_CATEGORIES, CROP_REGISTRY } from '../shared/cropRegistry.ts';
import { Language, t } from '../shared/translations.ts';
import { apiFetch, getFarmEarlyWarnings } from '../lib/api.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';
import { PlantingHarvestPlanner } from './PlantingHarvestPlanner.tsx';

interface FarmsAndTrackingProps {
  lang: Language;
  farms: any[];
  plots: any[];
  plants: any[];
  observations: any[];
  onRefreshData: () => Promise<void>;
}

export const FarmsAndTracking: React.FC<FarmsAndTrackingProps> = ({
  lang,
  farms,
  plots,
  plants,
  observations,
  onRefreshData,
}) => {
  const [farmForm, setFarmForm] = useState({
    name: '',
    village: 'Sambra',
    taluk: 'Belagavi',
    district: 'Belagavi',
    latitude: '15.8497',
    longitude: '74.4977',
    isPilotFarm: true,
    pilotConsent: true,
  });

  const [plotForm, setPlotForm] = useState({
    farmId: '',
    name: '',
    crop: 'Tomato',
    customCrop: '',
    variety: '',
    plantingDate: '',
    growthStage: 'flowering',
    irrigationMethod: 'drip',
    areaAcres: '1.5',
  });

  const [selectedPlotId, setSelectedPlotId] = useState<string>('');
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');
  const [confirmSamePlant, setConfirmSamePlant] = useState<boolean>(false);
  const [earlyWarning, setEarlyWarning] = useState<any | null>(null);
  const [farmWarnings, setFarmWarnings] = useState<any[]>([]);
  const [loadingWarning, setLoadingWarning] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!plotForm.farmId && farms.length > 0) {
      setPlotForm((prev) => ({ ...prev, farmId: String(farms[0].id) }));
    }
  }, [farms, plotForm.farmId]);

  useEffect(() => {
    if (!selectedPlotId && plots.length > 0) {
      setSelectedPlotId(String(plots[0].id));
    }
  }, [plots, selectedPlotId]);

  const loadPlotWarning = async (plotIdStr: string) => {
    if (!plotIdStr) return;
    setLoadingWarning(true);
    try {
      const res = await apiFetch(`/api/v1/plots/${plotIdStr}/health-summary`);
      setEarlyWarning(res.alert);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not evaluate plot early warning.');
    } finally {
      setLoadingWarning(false);
    }
  };

  useEffect(() => {
    if (selectedPlotId) {
      loadPlotWarning(selectedPlotId);
    }
    getFarmEarlyWarnings()
      .then((res) => setFarmWarnings(Array.isArray(res?.alerts) ? res.alerts : []))
      .catch(() => setFarmWarnings([]));
  }, [selectedPlotId, observations.length]);

  const handleCreateFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    try {
      await apiFetch('/api/v1/farms', {
        method: 'POST',
        body: JSON.stringify({
          name: farmForm.name,
          village: farmForm.village,
          taluk: farmForm.taluk,
          district: farmForm.district,
          latitude: Number(farmForm.latitude) || null,
          longitude: Number(farmForm.longitude) || null,
          isPilotFarm: farmForm.isPilotFarm,
          pilotConsent: farmForm.pilotConsent,
        }),
      });
      setFarmForm((prev) => ({ ...prev, name: '' }));
      setFeedback('Farm registered successfully.');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create farm.');
    }
  };

  const handleCreatePlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    const chosenCrop = plotForm.crop === 'Custom' ? plotForm.customCrop.trim() || 'Field Crop' : plotForm.crop;
    try {
      const parentFarm = farms.find((f) => String(f.id) === plotForm.farmId);
      await apiFetch('/api/v1/plots', {
        method: 'POST',
        body: JSON.stringify({
          farmId: Number(plotForm.farmId),
          name: plotForm.name,
          crop: chosenCrop,
          variety: plotForm.variety,
          plantingDate: plotForm.plantingDate,
          growthStage: plotForm.growthStage,
          irrigationMethod: plotForm.irrigationMethod,
          areaAcres: Number(plotForm.areaAcres) || null,
          latitude: parentFarm?.latitude ?? null,
          longitude: parentFarm?.longitude ?? null,
        }),
      });
      setPlotForm((prev) => ({ ...prev, name: '', variety: '', plantingDate: '', customCrop: '' }));
      setFeedback('Plot added cleanly with crop tracking.');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create plot.');
    }
  };

  const plotPlants = plants.filter((p) => String(p.plotId) === selectedPlotId);
  const plantHistory = observations
    .filter((o) => String(o.plantId) === selectedPlantId)
    .sort((a, b) => String(a.capturedAt || a.createdAt).localeCompare(String(b.capturedAt || b.createdAt)));

  const [
    trFeedback,
    trErrorMsg,
    trEwVis,
    trEwEnv,
    trEwAct,
    trEwLim,
    trFw0Vis,
    trFw0Env,
    trFw0Lim,
    trFw1Vis,
    trFw1Env,
    trFw1Lim,
    trSamePlantConfirm,
    trPlantHistEmpty,
  ] = useTranslatedTexts(
    [
      feedback,
      errorMsg,
      earlyWarning?.visualEvidenceSummary,
      earlyWarning?.environmentalRiskSummary,
      earlyWarning?.recommendedAction,
      earlyWarning?.evidenceLimitations,
      farmWarnings[0]?.visualEvidenceSummary,
      farmWarnings[0]?.environmentalRiskSummary,
      farmWarnings[0]?.evidenceLimitations,
      farmWarnings[1]?.visualEvidenceSummary,
      farmWarnings[1]?.environmentalRiskSummary,
      farmWarnings[1]?.evidenceLimitations,
      'I confirm these photos belong to the exact same tagged plant before comparing progression.',
      `Only ${plantHistory.length} observation recorded for this plant so far. Capture a follow-up photo after 48 hours under similar light to track progression.`,
    ],
    lang
  );
  const fwTranslated = [
    { vis: trFw0Vis, env: trFw0Env, lim: trFw0Lim },
    { vis: trFw1Vis, env: trFw1Env, lim: trFw1Lim },
  ];

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <section className="rounded-2xl border border-[#E4E6DF] bg-white px-5 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[#13261E]">{t(lang, 'farmsTitle')}</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            {t(lang, 'farmsSubtitle')}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-stone-600">
          <span>{farms.length}</span>
          <span aria-hidden="true">·</span>
          <span>{plots.length}</span>
          <span aria-hidden="true">·</span>
          <span>{observations.length} {t(lang, 'savedCount')}</span>
        </div>
      </section>

      {feedback && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1B4332] shrink-0" />
          <span>{trFeedback || feedback}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>{trErrorMsg || errorMsg}</span>
        </div>
      )}

      {/* Farm & Plot Registration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleCreateFarm} className="bg-white border border-[#E4E6DF] rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#1B4332]" />
            <h3 className="text-base font-bold text-[#13261E]">{t(lang, 'registerFarmTitle')}</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              type="text"
              placeholder={t(lang, 'farmNamePlaceholder')}
              value={farmForm.name}
              onChange={(e) => setFarmForm((p) => ({ ...p, name: e.target.value }))}
              className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <input
              required
              type="text"
              placeholder={t(lang, 'villagePlaceholder')}
              value={farmForm.village}
              onChange={(e) => setFarmForm((p) => ({ ...p, village: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <input
              required
              type="text"
              placeholder={t(lang, 'talukPlaceholder')}
              value={farmForm.taluk}
              onChange={(e) => setFarmForm((p) => ({ ...p, taluk: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <input
              type="text"
              placeholder="Latitude (optional)"
              value={farmForm.latitude}
              onChange={(e) => setFarmForm((p) => ({ ...p, latitude: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
            />
            <input
              type="text"
              placeholder="Longitude (optional)"
              value={farmForm.longitude}
              onChange={(e) => setFarmForm((p) => ({ ...p, longitude: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t(lang, 'addFarmBtn')}
          </button>
        </form>

        <form onSubmit={handleCreatePlot} className="bg-white border border-[#E4E6DF] rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sprout className="w-4 h-4 text-[#1B4332]" />
              <h3 className="text-base font-bold text-[#13261E]">{t(lang, 'addPlotTitle')}</h3>
            </div>
            {farms.length === 0 && (
              <span className="text-[11px] font-medium text-amber-800">{t(lang, 'registerFarmFirst')}</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              required
              value={plotForm.farmId}
              onChange={(e) => setPlotForm((p) => ({ ...p, farmId: e.target.value }))}
              className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            >
              <option value="">{t(lang, 'selectParentFarm')}</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.village}, {f.taluk})
                </option>
              ))}
            </select>
            <input
              required
              type="text"
              placeholder={t(lang, 'plotNamePlaceholder')}
              value={plotForm.name}
              onChange={(e) => setPlotForm((p) => ({ ...p, name: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <select
              value={plotForm.crop}
              onChange={(e) => setPlotForm((p) => ({ ...p, crop: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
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
              <option value="Custom">{t(lang, 'otherCropOption')}</option>
            </select>
            {plotForm.crop === 'Custom' && (
              <input
                type="text"
                required
                placeholder={t(lang, 'enterCropName')}
                value={plotForm.customCrop}
                onChange={(e) => setPlotForm((p) => ({ ...p, customCrop: e.target.value }))}
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
              />
            )}
            <input
              type="text"
              placeholder={t(lang, 'varietyPlaceholder')}
              value={plotForm.variety}
              onChange={(e) => setPlotForm((p) => ({ ...p, variety: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <select
              value={plotForm.growthStage}
              onChange={(e) => setPlotForm((p) => ({ ...p, growthStage: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            >
              <option value="seedling">Seedling / Nursery</option>
              <option value="vegetative">Vegetative / Leaf &amp; Stem</option>
              <option value="bud_initiation">Bud / Panicle Initiation</option>
              <option value="flowering">Flowering / Pollination</option>
              <option value="fruit_set">Fruit / Pod / Grain Development</option>
              <option value="maturity">Harvest / Maturity</option>
            </select>
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">{t(lang, 'sowingDateOptional')}</label>
              <input
                type="date"
                value={plotForm.plantingDate}
                onChange={(e) => setPlotForm((p) => ({ ...p, plantingDate: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">{t(lang, 'plotAreaAcres')}</label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={plotForm.areaAcres}
                onChange={(e) => setPlotForm((p) => ({ ...p, areaAcres: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={farms.length === 0}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold disabled:opacity-50 hover:bg-[#13261E] smooth-transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t(lang, 'addPlotBtn')}
          </button>
        </form>
      </div>

      {/* Optimal Planting & Harvesting Date Module */}
      <PlantingHarvestPlanner
        lang={lang}
        selectedPlot={plots.find((p) => String(p.id) === selectedPlotId) || null}
        farms={farms}
        plots={plots}
        observationsCount={observations.length}
        onSelectPlot={(id) => {
          setSelectedPlotId(id);
          setSelectedPlantId('');
          setConfirmSamePlant(false);
        }}
        onRefreshData={onRefreshData}
      />

      {/* Farm Early Warning Centre */}
      <section className="bg-white border border-[#E4E6DF] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#1B4332]" />
            <h3 className="text-lg font-bold text-[#13261E]">{t(lang, 'plotEarlyWarningTitle')}</h3>
          </div>
          <select
            value={selectedPlotId}
            onChange={(e) => {
              setSelectedPlotId(e.target.value);
              setSelectedPlantId('');
              setConfirmSamePlant(false);
            }}
            className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
          >
            <option value="">{t(lang, 'selectPlotInspect')}</option>
            {plots.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.crop}
              </option>
            ))}
          </select>
        </div>

        {loadingWarning ? (
          <p className="text-sm text-stone-500">{t(lang, 'loadingBtn')}</p>
        ) : earlyWarning ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4">
              <div className="text-xs font-mono text-stone-500 uppercase">Status</div>
              <div className="text-sm font-bold text-[#13261E] mt-1 capitalize">
                {String(earlyWarning.status).replace(/_/g, ' ')}
              </div>
              <div className="text-xs text-stone-600 mt-1 tabular-nums">
                {earlyWarning.observationCount} · {earlyWarning.suspiciousCount} · {earlyWarning.affectedPlantCount}
              </div>
            </div>
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4">
              <div className="text-xs font-mono text-stone-500 uppercase">{t(lang, 'diagOverviewTitle')}</div>
              <p className="text-xs text-stone-700 mt-1">{trEwVis || earlyWarning.visualEvidenceSummary}</p>
            </div>
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4">
              <div className="text-xs font-mono text-stone-500 uppercase">{t(lang, 'shortWeather')}</div>
              <p className="text-xs text-stone-700 mt-1">{trEwEnv || earlyWarning.environmentalRiskSummary}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="text-xs font-mono text-amber-900 uppercase">{t(lang, 'doThisTodayTitle')}</div>
              <p className="text-xs text-amber-950 mt-1">{trEwAct || earlyWarning.recommendedAction}</p>
              <p className="text-[11px] text-stone-600 mt-1">{trEwLim || earlyWarning.evidenceLimitations}</p>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#EFEFEF] bg-[#FAFAF7] p-4 text-xs text-stone-600">
            {t(lang, 'farmsSubtitle')}
          </div>
        )}

        {farmWarnings.length > 0 && (
          <div className="border-t border-[#EFEFEF] pt-4 space-y-3">
            <div className="text-sm font-bold text-[#13261E]">{t(lang, 'plotEarlyWarningTitle')}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {farmWarnings.map((fw, idx) => (
                <div key={fw.farmId} className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#13261E]">{fw.farmName}</span>
                    <span className="font-mono uppercase text-amber-900">{String(fw.status || '').replace(/_/g, ' ')}</span>
                  </div>
                  <div className="font-mono tabular-nums text-stone-600">
                    {fw.plotCount} · {fw.flaggedPlotCount} · {fw.totalObservations}
                  </div>
                  <p className="text-stone-700">{fwTranslated[idx]?.vis || fw.visualEvidenceSummary}</p>
                  <p className="text-stone-600">{fwTranslated[idx]?.env || fw.environmentalRiskSummary}</p>
                  <p className="text-[11px] text-amber-900 font-medium">{fwTranslated[idx]?.lim || fw.evidenceLimitations}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Plant / Cluster Longitudinal Tracking */}
      <section className="bg-white border border-[#E4E6DF] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#13261E]">{t(lang, 'plantLongitudinalTitle')}</h3>
            <p className="text-xs text-stone-500">
              {t(lang, 'plantLongitudinalSub')}
            </p>
          </div>
          <select
            value={selectedPlantId}
            onChange={(e) => {
              setSelectedPlantId(e.target.value);
              setConfirmSamePlant(false);
            }}
            className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
          >
            <option value="">{t(lang, 'selectTaggedPlant')}</option>
            {plotPlants.map((pl) => (
              <option key={pl.id} value={pl.id}>
                {pl.plantCode} · {pl.clusterCode}
              </option>
            ))}
          </select>
        </div>

        {!selectedPlantId && plotPlants.length === 0 && (
          <div className="rounded-xl border border-[#EFEFEF] bg-[#FAFAF7] p-4 text-xs text-stone-600">
            {t(lang, 'plantLongitudinalSub')}
          </div>
        )}

        {selectedPlantId && (
          <label className="flex items-center gap-2 text-xs font-medium text-emerald-950 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmSamePlant}
              onChange={(e) => setConfirmSamePlant(e.target.checked)}
              className="rounded border-[#D8DBD2] text-[#1B4332]"
            />
            <span>{trSamePlantConfirm || 'I confirm these photos belong to the exact same tagged plant before comparing progression.'}</span>
          </label>
        )}

        {selectedPlantId && confirmSamePlant && (
          plantHistory.length < 2 ? (
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4 text-xs text-stone-600">
              {trPlantHistEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {plantHistory.map((obs, idx) => (
                <div key={obs.id} className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                    <span>Visit #{idx + 1}</span>
                    <span>{String(obs.capturedAt || obs.createdAt).slice(0, 10)}</span>
                  </div>
                  {obs.imageDataUrl && (
                    <img
                      src={obs.imageDataUrl}
                      alt={`Visit ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-36 object-cover rounded-lg border border-[#E4E6DF]"
                    />
                  )}
                  <div className="text-xs font-semibold text-[#13261E] capitalize">
                    {obs?.fusionBreakdown?.stage3VisualAssessment?.detectedProblemName || String(obs.visualCondition).replace(/_/g, ' ')} ({Math.round((obs.confidence || 0) * 100)}%)
                  </div>
                  <div className="text-[11px] text-stone-600">{obs.uncertaintyReason || obs.notes || 'No extra notes'}</div>
                </div>
              ))}
            </div>
          )
        )}
      </section>
    </div>
  );
};
