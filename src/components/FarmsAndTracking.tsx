import React, { useCallback, useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  type MapCameraChangedEvent,
  type MapCameraProps,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import { Activity, AlertCircle, CheckCircle2, LocateFixed, MapPin, Plus, Sprout, Trash2 } from 'lucide-react';
import { CROP_CATEGORIES, CROP_REGISTRY } from '../shared/cropRegistry.ts';
import { isInvalidPlantScan } from '../shared/detectionTypes.ts';
import { type Language, t } from '../shared/translations.ts';
import { apiFetch, deleteFarm, deletePlant, deletePlot, getFarmEarlyWarnings } from '../lib/api.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';
import { PlantingHarvestPlanner } from './PlantingHarvestPlanner.tsx';

const MAPS_BROWSER_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

interface FarmsAndTrackingProps {
  lang: Language;
  farms: any[];
  plots: any[];
  plants: any[];
  observations: any[];
  dataResetNonce?: number;
  onRefreshData: () => Promise<void>;
}

export const FarmsAndTracking: React.FC<FarmsAndTrackingProps> = ({
  lang,
  farms,
  plots,
  plants,
  observations,
  dataResetNonce = 0,
  onRefreshData,
}) => {
  const validObservations = React.useMemo(
    () => observations.filter((o) => !isInvalidPlantScan(o)),
    [observations]
  );
  const [farmForm, setFarmForm] = useState({
    name: '',
    village: '',
    taluk: '',
    district: '',
    latitude: '',
    longitude: '',
    isPilotFarm: false,
    pilotConsent: false,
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
    areaAcres: '',
  });

  const [selectedPlotId, setSelectedPlotId] = useState<string>('');
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');
  const [confirmSamePlant, setConfirmSamePlant] = useState<boolean>(false);
  const [earlyWarning, setEarlyWarning] = useState<any | null>(null);
  const [farmWarnings, setFarmWarnings] = useState<any[]>([]);
  const [loadingWarning, setLoadingWarning] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [showFarmMapPicker, setShowFarmMapPicker] = useState<boolean>(false);

  const parsedFarmLat = Number.isFinite(Number(farmForm.latitude)) && farmForm.latitude.trim() !== ''
    ? Number(farmForm.latitude)
    : 15.8497;
  const parsedFarmLng = Number.isFinite(Number(farmForm.longitude)) && farmForm.longitude.trim() !== ''
    ? Number(farmForm.longitude)
    : 74.4977;

  const [farmPickerCamera, setFarmPickerCamera] = useState<MapCameraProps>({
    center: { lat: parsedFarmLat, lng: parsedFarmLng },
    zoom: 12,
  });

  const handleFarmPickerCameraChange = useCallback((ev: MapCameraChangedEvent) => {
    setFarmPickerCamera(ev.detail);
  }, []);

  const handleDetectFarmGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('GPS is not supported by this browser. Enter coordinates or pick on the map.');
      return;
    }
    setErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(4));
        const nextLng = Number(pos.coords.longitude.toFixed(4));
        setFarmForm((p) => ({
          ...p,
          latitude: String(nextLat),
          longitude: String(nextLng),
        }));
        setFarmPickerCamera((prev) => ({
          ...prev,
          center: { lat: nextLat, lng: nextLng },
        }));
        setFeedback(`Detected GPS coordinates (${nextLat}, ${nextLng}).`);
      },
      () => {
        setErrorMsg('Location access was not granted. You can enter coordinates manually or pick on the map.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  useEffect(() => {
    if (!dataResetNonce) return;
    setSelectedPlotId('');
    setSelectedPlantId('');
    setConfirmSamePlant(false);
    setEarlyWarning(null);
    setFarmWarnings([]);
    setConfirmDeleteKey(null);
    setDeletingKey(null);
    setFeedback('');
    setErrorMsg('');
    setPlotForm((prev) => ({ ...prev, farmId: '' }));
  }, [dataResetNonce]);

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
  }, [selectedPlotId, validObservations.length]);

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

  const handleDeleteFarm = async (id: number) => {
    const key = `farm-${id}`;
    setDeletingKey(key);
    setErrorMsg('');
    setFeedback('');
    try {
      await deleteFarm(id);
      if (plotForm.farmId === String(id)) {
        setPlotForm((p) => ({ ...p, farmId: '' }));
      }
      setConfirmDeleteKey(null);
      setFeedback('Farm and its child plots/plants deleted.');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete farm.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeletePlot = async (id: number) => {
    const key = `plot-${id}`;
    setDeletingKey(key);
    setErrorMsg('');
    setFeedback('');
    try {
      await deletePlot(id);
      if (selectedPlotId === String(id)) {
        setSelectedPlotId('');
        setSelectedPlantId('');
        setEarlyWarning(null);
      }
      setConfirmDeleteKey(null);
      setFeedback('Plot deleted cleanly.');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete plot.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeletePlant = async (id: number) => {
    const key = `plant-${id}`;
    setDeletingKey(key);
    setErrorMsg('');
    setFeedback('');
    try {
      await deletePlant(id);
      if (selectedPlantId === String(id)) {
        setSelectedPlantId('');
        setConfirmSamePlant(false);
      }
      setConfirmDeleteKey(null);
      setFeedback('Tagged plant deleted.');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete tagged plant.');
    } finally {
      setDeletingKey(null);
    }
  };

  const plotPlants = plants.filter((p) => String(p.plotId) === selectedPlotId);
  const plantHistory = validObservations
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
      <section className="card-surface rounded-2xl p-4 sm:px-6 sm:py-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base sm:text-lg font-bold text-[#14241C]">{t(lang, 'farmsTitle')}</h2>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[#515C54]">
          <span>{farms.length} farms</span>
          <span aria-hidden="true">·</span>
          <span>{plots.length} plots</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-[#1B4332]">{validObservations.length} {t(lang, 'savedCount')}</span>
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
        <form onSubmit={handleCreateFarm} className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#1B4332]" />
            <h2 className="text-base font-bold text-[#14241C]">{t(lang, 'registerFarmTitle')}</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              aria-label="Farm name"
              required
              type="text"
              placeholder={t(lang, 'farmNamePlaceholder')}
              value={farmForm.name}
              onChange={(e) => setFarmForm((p) => ({ ...p, name: e.target.value }))}
              className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <input
              aria-label="Village name"
              required
              type="text"
              placeholder={t(lang, 'villagePlaceholder')}
              value={farmForm.village}
              onChange={(e) => setFarmForm((p) => ({ ...p, village: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <input
              aria-label="Taluk or sub-district"
              required
              type="text"
              placeholder={t(lang, 'talukPlaceholder')}
              value={farmForm.taluk}
              onChange={(e) => setFarmForm((p) => ({ ...p, taluk: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <input
              aria-label={t(lang, 'latitudeOptional')}
              type="text"
              placeholder={t(lang, 'latitudeOptional')}
              value={farmForm.latitude}
              onChange={(e) => setFarmForm((p) => ({ ...p, latitude: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
            />
            <input
              aria-label={t(lang, 'longitudeOptional')}
              type="text"
              placeholder={t(lang, 'longitudeOptional')}
              value={farmForm.longitude}
              onChange={(e) => setFarmForm((p) => ({ ...p, longitude: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDetectFarmGps}
              className="min-h-[42px] px-3 py-1.5 rounded-xl border border-[#D8DBD2] bg-white hover:bg-stone-50 text-xs font-semibold text-[#13261E] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
              <span>{t(lang, 'useCurrentGpsBtn')}</span>
            </button>
            {MAPS_BROWSER_KEY && (
              <button
                type="button"
                onClick={() => {
                  setFarmPickerCamera((prev) => ({
                    ...prev,
                    center: { lat: parsedFarmLat, lng: parsedFarmLng },
                  }));
                  setShowFarmMapPicker((v) => !v);
                }}
                className="min-h-[42px] px-3 py-1.5 rounded-xl border border-[#D8DBD2] bg-white hover:bg-stone-50 text-xs font-semibold text-[#13261E] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                <span>{showFarmMapPicker ? t(lang, 'hideMapPickerBtn') : t(lang, 'pickOnMapBtn')}</span>
              </button>
            )}
          </div>
          {showFarmMapPicker && MAPS_BROWSER_KEY && (
            <div className="space-y-1.5">
              <div className="w-full h-[240px] rounded-xl overflow-hidden border border-stone-200">
                <APIProvider
                  apiKey={MAPS_BROWSER_KEY}
                  language={lang}
                  region="IN"
                  libraries={['marker', 'places']}
                >
                  <GoogleMap
                    {...farmPickerCamera}
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
                    gestureHandling="greedy"
                    onCameraChanged={handleFarmPickerCameraChange}
                    onClick={(ev: MapMouseEvent) => {
                      const pt = ev.detail.latLng;
                      if (pt) {
                        setFarmForm((p) => ({
                          ...p,
                          latitude: pt.lat.toFixed(4),
                          longitude: pt.lng.toFixed(4),
                        }));
                      }
                    }}
                    className="w-full h-full"
                  >
                    <AdvancedMarker
                      position={{ lat: parsedFarmLat, lng: parsedFarmLng }}
                      title="Selected Farm Location"
                    >
                      <Pin background="#1B4332" borderColor="#13261E" glyphColor="#FFFFFF" />
                    </AdvancedMarker>
                  </GoogleMap>
                </APIProvider>
              </div>
              <p className="text-[11px] text-stone-600">
                Click anywhere on the map to set your farm&apos;s exact latitude and longitude.
              </p>
            </div>
          )}
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t(lang, 'addFarmBtn')}
          </button>
        </form>

        <form onSubmit={handleCreatePlot} className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sprout className="w-4 h-4 text-[#1B4332]" />
              <h2 className="text-base font-bold text-[#14241C]">{t(lang, 'addPlotTitle')}</h2>
            </div>
            {farms.length === 0 && (
              <span className="text-[11px] font-medium text-amber-800">{t(lang, 'registerFarmFirst')}</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              aria-label="Select parent farm"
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
              aria-label="Plot name"
              required
              type="text"
              placeholder={t(lang, 'plotNamePlaceholder')}
              value={plotForm.name}
              onChange={(e) => setPlotForm((p) => ({ ...p, name: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <select
              aria-label="Select crop type"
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
                aria-label="Custom crop name"
                type="text"
                required
                placeholder={t(lang, 'enterCropName')}
                value={plotForm.customCrop}
                onChange={(e) => setPlotForm((p) => ({ ...p, customCrop: e.target.value }))}
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
              />
            )}
            <input
              aria-label="Crop variety"
              type="text"
              placeholder={t(lang, 'varietyPlaceholder')}
              value={plotForm.variety}
              onChange={(e) => setPlotForm((p) => ({ ...p, variety: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <select
              aria-label="Select growth stage"
              value={plotForm.growthStage}
              onChange={(e) => setPlotForm((p) => ({ ...p, growthStage: e.target.value }))}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            >
              <option value="seedling">{t(lang, 'stageSeedling')}</option>
              <option value="vegetative">{t(lang, 'stageVegetative')}</option>
              <option value="bud_initiation">{t(lang, 'stageBud')}</option>
              <option value="flowering">{t(lang, 'stageFlowering')}</option>
              <option value="fruit_set">{t(lang, 'stageFruitSet')}</option>
              <option value="maturity">Harvest / Maturity</option>
            </select>
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">{t(lang, 'sowingDateOptional')}</label>
              <input
                aria-label={t(lang, 'sowingDateOptional')}
                type="date"
                value={plotForm.plantingDate}
                onChange={(e) => setPlotForm((p) => ({ ...p, plantingDate: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">{t(lang, 'plotAreaAcres')}</label>
              <input
                aria-label={t(lang, 'plotAreaAcres')}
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

      {/* Manage & Delete Saved Farms, Plots & Tagged Plants */}
      {(farms.length > 0 || plots.length > 0 || plants.length > 0) && (
        <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#13261E]">Saved Farms, Plots &amp; Tagged Plants</h2>
            <span className="text-xs font-mono text-stone-600 tabular-nums">
              {farms.length} {t(lang, 'farmsWord')} · {plots.length} {t(lang, 'plotsWord')} · {plants.length} {t(lang, 'plantsWord')}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {farms.map((f) => {
              const fKey = `farm-${f.id}`;
              const childPlots = plots.filter((p) => p.farmId === f.id);
              return (
                <div key={f.id} className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#13261E] truncate">{f.name}</div>
                      <div className="text-[11px] text-stone-600 truncate">
                        {f.village}, {f.taluk}
                      </div>
                    </div>
                    {confirmDeleteKey === fKey ? (
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={deletingKey === fKey}
                          onClick={() => void handleDeleteFarm(f.id)}
                          className="px-2 py-1 rounded-md bg-rose-700 text-white font-semibold cursor-pointer"
                        >
                          {deletingKey === fKey ? '...' : t(lang, 'confirmDeleteBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          className="px-2 py-1 rounded-md border border-stone-300 bg-white font-semibold cursor-pointer"
                        >
                          {t(lang, 'cancelBtn')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(fKey)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-rose-200 bg-white text-rose-800 hover:bg-rose-50 inline-flex items-center gap-1 font-semibold cursor-pointer shrink-0"
                        title={`Delete ${f.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t(lang, 'deleteBtn')}</span>
                      </button>
                    )}
                  </div>

                  {childPlots.length > 0 && (
                    <div className="border-t border-[#E4E6DF] pt-2 space-y-1.5">
                      {childPlots.map((p) => {
                        const pKey = `plot-${p.id}`;
                        const plotTagPlants = plants.filter((pl) => pl.plotId === p.id);
                        return (
                          <div key={p.id} className="rounded-lg border border-[#E4E6DF] bg-white px-2.5 py-2 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-semibold text-[#13261E] block truncate">
                                  {p.name} · {p.crop}
                                </span>
                                <span className="text-[10px] font-mono text-stone-600 capitalize">
                                  {String(p.growthStage || '').replace(/_/g, ' ')}
                                </span>
                              </div>
                              {confirmDeleteKey === pKey ? (
                                <div className="inline-flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={deletingKey === pKey}
                                    onClick={() => void handleDeletePlot(p.id)}
                                    className="px-2 py-0.5 rounded bg-rose-700 text-white font-semibold cursor-pointer"
                                  >
                                    {deletingKey === pKey ? '...' : t(lang, 'confirmDeleteBtn')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="px-1.5 py-0.5 rounded border border-stone-300 bg-white cursor-pointer"
                                  >
                                    {t(lang, 'cancelBtn')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(pKey)}
                                  className="p-1.5 rounded-md border border-rose-200 text-rose-800 hover:bg-rose-50 cursor-pointer shrink-0"
                                  title={`Delete plot ${p.name}`}
                                  aria-label={`Delete plot ${p.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            {plotTagPlants.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-stone-100">
                                {plotTagPlants.map((pl) => {
                                  const plKey = `plant-${pl.id}`;
                                  return confirmDeleteKey === plKey ? (
                                    <span key={pl.id} className="inline-flex items-center gap-1 rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-mono">
                                      <button
                                        type="button"
                                        disabled={deletingKey === plKey}
                                        onClick={() => void handleDeletePlant(pl.id)}
                                        className="font-bold text-rose-800 underline cursor-pointer"
                                      >
                                        Del {pl.plantCode}?
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(null)}
                                        className="text-stone-600 cursor-pointer"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      key={pl.id}
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(plKey)}
                                      className="inline-flex items-center gap-1 rounded bg-stone-100 hover:bg-rose-50 border border-stone-200 hover:border-rose-200 px-2 py-0.5 text-[10px] font-mono text-stone-700 hover:text-rose-800 cursor-pointer"
                                      title={`Delete tagged plant ${pl.plantCode}/${pl.clusterCode}`}
                                    >
                                      <span>
                                        {pl.plantCode}/{pl.clusterCode}
                                      </span>
                                      <Trash2 className="w-2.5 h-2.5" />
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Optimal Planting & Harvesting Date Module */}
      <PlantingHarvestPlanner
        lang={lang}
        selectedPlot={plots.find((p) => String(p.id) === selectedPlotId) || null}
        farms={farms}
        plots={plots}
        observationsCount={validObservations.length}
        onSelectPlot={(id) => {
          setSelectedPlotId(id);
          setSelectedPlantId('');
          setConfirmSamePlant(false);
        }}
        onRefreshData={onRefreshData}
      />

      {/* Farm Early Warning Centre */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#1B4332]" />
            <h2 className="text-base font-bold text-[#14241C]">{t(lang, 'plotEarlyWarningTitle')}</h2>
          </div>
          <select
            aria-label="Select plot for early warning inspection"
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
          <p className="text-sm text-stone-600">{t(lang, 'loadingBtn')}</p>
        ) : earlyWarning ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4">
              <div className="text-xs font-mono text-stone-600 uppercase">Status</div>
              <div className="text-sm font-bold text-[#13261E] mt-1 capitalize">
                {String(earlyWarning.status).replace(/_/g, ' ')}
              </div>
              <div className="text-xs text-stone-600 mt-1 tabular-nums">
                {earlyWarning.observationCount} · {earlyWarning.suspiciousCount} · {earlyWarning.affectedPlantCount}
              </div>
            </div>
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4">
              <div className="text-xs font-mono text-stone-600 uppercase">{t(lang, 'diagOverviewTitle')}</div>
              <p className="text-xs text-stone-700 mt-1">{trEwVis || earlyWarning.visualEvidenceSummary}</p>
            </div>
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-4">
              <div className="text-xs font-mono text-stone-600 uppercase">{t(lang, 'shortWeather')}</div>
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
            Select a plot to view health summary.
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
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#13261E]">{t(lang, 'plantLongitudinalTitle')}</h2>
          </div>
          <select
            aria-label="Select tagged plant for longitudinal history"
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
                  <div className="flex items-center justify-between text-xs font-mono text-stone-600">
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
