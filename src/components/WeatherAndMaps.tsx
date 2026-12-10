import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMapsLibrary,
  type MapCameraChangedEvent,
  type MapCameraProps,
} from '@vis.gl/react-google-maps';
import {
  Bell,
  BellRing,
  CloudRain,
  Compass,
  Droplets,
  ExternalLink,
  LocateFixed,
  MapPin,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Wind,
} from 'lucide-react';
import { type Language, t } from '../shared/translations.ts';
import {
  MAPS_GROUNDING_CATEGORIES,
  type MapsGroundingCategory,
} from '../shared/chatbotConfig.ts';
import { apiFetch, safeExternalUrl } from '../lib/api.ts';
import { isGmpQuotaError, notifyGmpQuotaExceeded } from '../lib/gmpQuota.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

export interface RealtimeWeatherAlert {
  id: string;
  type: 'frost' | 'high_humidity' | 'heat_stress';
  severity: 'warning' | 'watch';
  title: string;
  message: string;
  triggeredValue: string;
  forecastWindow: string;
  recommendedAction: string;
}

interface WeatherAndMapsProps {
  lang: Language;
  farms: any[];
  plots: any[];
  dataResetNonce?: number;
  onAlertsUpdated?: (alerts: RealtimeWeatherAlert[]) => void;
  onAskChat?: (prompt: string) => void;
}

const MAPS_BROWSER_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

interface SelectedMapPin {
  id: string;
  kind: 'current' | 'farm' | 'trend' | 'place';
  title: string;
  subtitle?: string;
  badge?: string;
  uri?: string;
  lat: number;
  lng: number;
}

interface PlaceSearchPin {
  id: string;
  title: string;
  address?: string;
  uri?: string;
  businessStatus?: string;
  lat?: number;
  lng?: number;
  snippets?: string[];
}

interface MarkerWithInfoProps {
  position: google.maps.LatLngLiteral;
  title: string;
  zIndex?: number;
  onSelect: (marker: google.maps.marker.AdvancedMarkerElement) => void;
  children: React.ReactNode;
}

const MarkerWithInfo: React.FC<MarkerWithInfoProps> = ({
  position,
  title,
  zIndex,
  onSelect,
  children,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <AdvancedMarker
      ref={markerRef}
      position={position}
      title={title}
      zIndex={zIndex}
      onClick={() => {
        if (marker) {
          onSelect(marker);
        }
      }}
    >
      {children}
    </AdvancedMarker>
  );
};

interface MapStatusAndPlacesBridgeProps {
  lang: Language;
  searchPlacesRef: React.MutableRefObject<
    ((query: string, centerLat: number, centerLng: number) => Promise<PlaceSearchPin[]>) | null
  >;
}

const MapStatusAndPlacesBridge: React.FC<MapStatusAndPlacesBridgeProps> = ({
  lang,
  searchPlacesRef,
}) => {
  const status = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE) {
      notifyGmpQuotaExceeded();
    }
  }, [status]);

  useEffect(() => {
    if (!placesLib) {
      searchPlacesRef.current = null;
      return;
    }

    searchPlacesRef.current = async (query: string, centerLat: number, centerLng: number) => {
      try {
        const response = await placesLib.Place.searchByText({
          textQuery: query,
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'googleMapsURI', 'businessStatus'],
          locationBias: {
            center: { lat: centerLat, lng: centerLng },
            radius: 50000,
          },
          maxResultCount: 6,
          language: lang,
          region: 'IN',
          internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
        });

        const list = Array.isArray(response?.places) ? response.places : [];
        return list.map((place, idx) => {
          const loc = place.location;
          const placeLat = loc ? (typeof loc.lat === 'function' ? loc.lat() : (loc as any).lat) : undefined;
          const placeLng = loc ? (typeof loc.lng === 'function' ? loc.lng() : (loc as any).lng) : undefined;
          return {
            id: place.id || `gmp-place-${idx}`,
            title: place.displayName || 'Agricultural Center',
            address: place.formattedAddress || undefined,
            uri: place.googleMapsURI || undefined,
            businessStatus: place.businessStatus ? String(place.businessStatus) : undefined,
            lat: typeof placeLat === 'number' && Number.isFinite(placeLat) ? placeLat : undefined,
            lng: typeof placeLng === 'number' && Number.isFinite(placeLng) ? placeLng : undefined,
          };
        });
      } catch (err) {
        if (isGmpQuotaError(err)) {
          notifyGmpQuotaExceeded();
        }
        throw err;
      }
    };

    return () => {
      searchPlacesRef.current = null;
    };
  }, [placesLib, lang, searchPlacesRef]);

  if (status === APILoadingStatus.LOADING) {
    return (
      <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-lg bg-white/95 border border-stone-200 px-3 py-1.5 text-[11px] font-medium text-stone-700 shadow-sm">
        Loading Google Maps...
      </div>
    );
  }
  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 rounded-lg bg-amber-50/95 border border-amber-300 px-3 py-2 text-xs text-amber-950 shadow-sm">
        Interactive Google Map could not load cleanly right now. Nearby agricultural directory and weather tools below remain active.
      </div>
    );
  }
  return null;
};

export const WeatherAndMaps: React.FC<WeatherAndMapsProps> = ({
  lang,
  farms,
  plots,
  dataResetNonce = 0,
  onAlertsUpdated,
  onAskChat,
}) => {
  const [selectedPlotId, setSelectedPlotId] = useState<string>(plots[0]?.id ? String(plots[0].id) : '');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [locationMode, setLocationMode] = useState<'gps' | 'plot' | 'reference'>('reference');
  const [gpsStatus, setGpsStatus] = useState<string>('');

  const [frostThresholdC, setFrostThresholdC] = useState<number>(4);
  const [humidityThresholdPct, setHumidityThresholdPct] = useState<number>(85);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(true);
  const [browserPushEnabled, setBrowserPushEnabled] = useState<boolean>(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const [weatherData, setWeatherData] = useState<any | null>(null);
  const [envRisk, setEnvRisk] = useState<any | null>(null);
  const [realtimeAlerts, setRealtimeAlerts] = useState<RealtimeWeatherAlert[]>([]);
  const [alertLog, setAlertLog] = useState<Array<{ id: string; time: string; title: string; message: string; type: string }>>([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>('');
  const [weatherErr, setWeatherErr] = useState<string>('');
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);

  // Manual / IoT sensor entry
  const [sensorType, setSensorType] = useState<'manual' | 'estimated' | 'iot_esp32'>('manual');
  const [sensorTemp, setSensorTemp] = useState<string>('29.5');
  const [sensorRh, setSensorRh] = useState<string>('78');
  const [sensorSoil, setSensorSoil] = useState<string>('46');
  const [sensorSaved, setSensorSaved] = useState<string>('');
  const [sensorReadings, setSensorReadings] = useState<any[]>([]);

  // Community Trends
  const [community, setCommunity] = useState<any | null>(null);
  const [cropFilter, setCropFilter] = useState<string>('');
  const [selectedTrendIdx, setSelectedTrendIdx] = useState<number | null>(null);

  // Google Maps Grounding KVK & Extension Locator
  const [kvkCategory, setKvkCategory] = useState<MapsGroundingCategory>('kvk');
  const [kvkQuery, setKvkQuery] = useState<string>('');
  const [kvkResult, setKvkResult] = useState<{
    markdown: string;
    places: any[];
    modelUsed: string;
    groundingSource?: string;
    groundingNotice?: string;
  } | null>(null);
  const [kvkLoading, setKvkLoading] = useState<boolean>(false);
  const [kvkErr, setKvkErr] = useState<string>('');

  const notifiedAlertIdsRef = useRef<Record<string, boolean>>({});
  const searchPlacesRef = useRef<
    ((query: string, centerLat: number, centerLng: number) => Promise<PlaceSearchPin[]>) | null
  >(null);

  const activePlot = plots.find((p) => String(p.id) === selectedPlotId) || null;
  const activeFarm = activePlot ? farms.find((f) => f.id === activePlot.farmId) : farms[0] || null;
  const lat =
    locationMode === 'gps' && gpsCoords
      ? gpsCoords.lat
      : activePlot?.latitude ?? activeFarm?.latitude ?? 15.8497;
  const lng =
    locationMode === 'gps' && gpsCoords
      ? gpsCoords.lng
      : activePlot?.longitude ?? activeFarm?.longitude ?? 74.4977;

  const [cameraProps, setCameraProps] = useState<MapCameraProps>({
    center: { lat, lng },
    zoom: 10,
  });
  const [selectedPin, setSelectedPin] = useState<SelectedMapPin | null>(null);
  const [selectedAnchor, setSelectedAnchor] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  useEffect(() => {
    setCameraProps((prev) => ({
      ...prev,
      center: { lat, lng },
    }));
  }, [lat, lng]);

  const handleCameraChange = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  const handleSelectPin = useCallback(
    (pin: SelectedMapPin, marker: google.maps.marker.AdvancedMarkerElement) => {
      setSelectedPin(pin);
      setSelectedAnchor(marker);
      if (pin.kind === 'trend') {
        const idxMatch = /^trend-(\d+)$/.exec(pin.id);
        if (idxMatch) {
          setSelectedTrendIdx(Number(idxMatch[1]));
        }
      }
    },
    []
  );

  const handleCloseInfoWindow = useCallback(() => {
    setSelectedPin(null);
    setSelectedAnchor(null);
  }, []);

  const detectCurrentLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('GPS is not supported by this browser; using plot/reference location.');
      return;
    }
    setGpsStatus('Detecting your current location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(4)),
          lng: Number(pos.coords.longitude.toFixed(4)),
          accuracy: Math.round(pos.coords.accuracy),
        });
        setLocationMode('gps');
        setGpsStatus(`Live GPS active (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`);
      },
      () => {
        setGpsStatus('Location access not granted; showing selected plot or regional weather.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  // Reset transient weather/location state when user wipes account data
  useEffect(() => {
    if (!dataResetNonce) return;
    setSelectedPlotId('');
    setGpsCoords(null);
    setLocationMode('reference');
    setGpsStatus('');
    setAlertLog([]);
    setSensorSaved('');
    setSensorReadings([]);
    setSelectedTrendIdx(null);
    setKvkResult(null);
    setKvkErr('');
  }, [dataResetNonce]);

  const loadWeatherAndSensors = useCallback(async () => {
    setWeatherLoading(true);
    setWeatherErr('');
    try {
      const cropParam = encodeURIComponent(activePlot?.crop || 'tomato');
      const stageParam = encodeURIComponent(activePlot?.growthStage || 'flowering');
      const [wRes, sRes] = await Promise.all([
        apiFetch(
          `/api/v1/weather?lat=${lat}&lng=${lng}&crop=${cropParam}&growthStage=${stageParam}&frostThresholdC=${frostThresholdC}&humidityThresholdPct=${humidityThresholdPct}`
        ),
        apiFetch(`/api/v1/sensors${activePlot ? `?plotId=${activePlot.id}` : ''}`).catch(() => ({ readings: [] })),
      ]);

      setWeatherData(wRes.weather);
      setEnvRisk(wRes.environmentalRisk);
      const alerts: RealtimeWeatherAlert[] = wRes.realtimeAlerts || [];
      setRealtimeAlerts(alerts);
      onAlertsUpdated?.(alerts);
      setSensorReadings(sRes.readings || []);
      const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastUpdatedAt(nowLabel);

      // Push newly triggered frost / high humidity alerts to history log + browser Notification API
      for (const al of alerts) {
        if (!notifiedAlertIdsRef.current[al.id]) {
          notifiedAlertIdsRef.current[al.id] = true;
          setAlertLog((prev) => [
            { id: `${al.id}_${Date.now()}`, time: nowLabel, title: al.title, message: al.message, type: al.type },
            ...prev.slice(0, 9),
          ]);
          if (browserPushEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification(`BloomGuard Weather Alert: ${al.title}`, {
                body: `${al.message} ${al.recommendedAction}`,
              });
            } catch {
              // Ignore notification block in restricted iframe
            }
          }
        }
      }
    } catch (err: any) {
      setWeatherErr(err?.message || 'Weather data unavailable.');
    } finally {
      setWeatherLoading(false);
    }
  }, [lat, lng, activePlot, frostThresholdC, humidityThresholdPct, browserPushEnabled, onAlertsUpdated]);

  const loadCommunity = useCallback(async () => {
    try {
      const q = cropFilter ? `?crop=${encodeURIComponent(cropFilter)}` : '';
      const res = await apiFetch(`/api/v1/community/trends${q}`);
      setCommunity(res);
    } catch {
      // Non-blocking network fallback
    }
  }, [cropFilter]);

  useEffect(() => {
    loadWeatherAndSensors();
  }, [loadWeatherAndSensors]);

  useEffect(() => {
    loadCommunity();
  }, [loadCommunity]);

  // Real-time 60-second weather polling
  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const timer = window.setInterval(() => {
      loadWeatherAndSensors();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [autoRefreshEnabled, loadWeatherAndSensors]);

  const handleEnableBrowserAlerts = async () => {
    if (typeof Notification === 'undefined') {
      setGpsStatus('Desktop notifications are not supported on this device; live in-app banners remain active.');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserPushEnabled(perm === 'granted');
    if (perm !== 'granted') {
      setGpsStatus('Browser notification permission was not granted; in-app weather alerts remain active.');
    }
  };

  const handleSaveSensor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSensorSaved('');
    try {
      await apiFetch('/api/v1/sensors', {
        method: 'POST',
        body: JSON.stringify({
          plotId: activePlot?.id ?? null,
          sourceType: sensorType,
          temperatureC: Number(sensorTemp) || null,
          relativeHumidity: Number(sensorRh) || null,
          soilMoisturePct: Number(sensorSoil) || null,
        }),
      });
      setSensorSaved('Reading logged cleanly.');
      await loadWeatherAndSensors();
    } catch (err: any) {
      setWeatherErr(err?.message || 'Failed to log reading.');
    }
  };

  const handleFindKvk = async (categoryOverride?: MapsGroundingCategory, customQueryOverride?: string) => {
    const activeCat = categoryOverride || kvkCategory;
    const catSpec =
      MAPS_GROUNDING_CATEGORIES.find((c) => c.id === activeCat) || MAPS_GROUNDING_CATEGORIES[0];
    const queryToSend = (customQueryOverride ?? kvkQuery).trim() || catSpec.defaultQuery;
    setKvkLoading(true);
    setKvkErr('');
    setSelectedPin(null);
    setSelectedAnchor(null);

    try {
      const [backendSettled, placesSettled] = await Promise.allSettled([
        apiFetch('/api/v1/maps/extension-centers', {
          method: 'POST',
          body: JSON.stringify({
            lat,
            lng,
            language: lang,
            category: activeCat,
            query: queryToSend,
          }),
        }),
        searchPlacesRef.current
          ? searchPlacesRef.current(queryToSend, lat, lng)
          : Promise.resolve([] as PlaceSearchPin[]),
      ]);

      if (backendSettled.status === 'rejected' && isGmpQuotaError(backendSettled.reason)) {
        notifyGmpQuotaExceeded();
      }
      if (placesSettled.status === 'rejected' && isGmpQuotaError(placesSettled.reason)) {
        notifyGmpQuotaExceeded();
      }

      const backendRes = backendSettled.status === 'fulfilled' ? backendSettled.value : null;
      const sdkPlaces = placesSettled.status === 'fulfilled' ? placesSettled.value : [];

      if (!backendRes && sdkPlaces.length === 0) {
        const err =
          (backendSettled.status === 'rejected' && backendSettled.reason) ||
          (placesSettled.status === 'rejected' && placesSettled.reason);
        throw err || new Error('Could not query nearby agricultural centers.');
      }

      const combinedPlaces: PlaceSearchPin[] = [];
      const seenTitles: Record<string, boolean> = {};

      for (const sp of sdkPlaces) {
        const key = sp.title.trim().toLowerCase();
        if (!key || seenTitles[key]) continue;
        seenTitles[key] = true;
        combinedPlaces.push(sp);
      }
      for (const bp of backendRes?.places || []) {
        const title = String(bp?.title || '').trim();
        const key = title.toLowerCase();
        if (!key || seenTitles[key]) continue;
        seenTitles[key] = true;
        combinedPlaces.push({
          id: bp.placeId || `dir-${combinedPlaces.length}`,
          title,
          address: bp.address,
          uri: bp.uri,
          lat: typeof bp.lat === 'number' ? bp.lat : undefined,
          lng: typeof bp.lng === 'number' ? bp.lng : undefined,
          snippets: Array.isArray(bp.snippets) ? bp.snippets : undefined,
        });
      }

      setKvkResult({
        markdown:
          backendRes?.markdown ||
          `Found ${combinedPlaces.length} verified agricultural extension & service centers via Google Maps near (${lat.toFixed(3)}, ${lng.toFixed(3)}).`,
        places: combinedPlaces,
        modelUsed: sdkPlaces.length > 0
          ? `${backendRes?.modelUsed ? `${backendRes.modelUsed}+` : ''}places-js-sdk`
          : backendRes?.modelUsed || 'google-maps-directory',
        groundingSource:
          sdkPlaces.length > 0
            ? 'google-maps-places'
            : backendRes?.groundingSource,
        groundingNotice: backendRes?.groundingNotice,
      });

      const firstWithCoords = combinedPlaces.find(
        (p) => typeof p.lat === 'number' && typeof p.lng === 'number'
      );
      if (firstWithCoords && firstWithCoords.lat !== undefined && firstWithCoords.lng !== undefined) {
        setCameraProps({
          center: { lat: firstWithCoords.lat, lng: firstWithCoords.lng },
          zoom: 11,
        });
      }
    } catch (err: any) {
      if (isGmpQuotaError(err)) {
        notifyGmpQuotaExceeded();
      }
      setKvkErr(err?.message || 'Could not query nearby agricultural centers.');
    } finally {
      setKvkLoading(false);
    }
  };

  const [
    trGpsStatus,
    trWeatherErr,
    trSensorSaved,
    trEnvNote,
    trPrivacyNotice,
    trKvkMarkdown,
    trKvkErr,
    trAl0Title,
    trAl0Msg,
    trAl0Act,
    trAl1Title,
    trAl1Msg,
    trAl1Act,
    trWeatherNormalDesc,
  ] = useTranslatedTexts(
    [
      gpsStatus,
      weatherErr,
      sensorSaved,
      envRisk?.noteEn,
      community?.privacyNotice,
      kvkResult?.markdown,
      kvkErr,
      realtimeAlerts[0]?.title,
      realtimeAlerts[0]?.message,
      realtimeAlerts[0]?.recommendedAction,
      realtimeAlerts[1]?.title,
      realtimeAlerts[1]?.message,
      realtimeAlerts[1]?.recommendedAction,
      `No frost (<= ${frostThresholdC}°C) or high humidity (>= ${humidityThresholdPct}% RH) risk detected right now or in the next 24h forecast.`,
    ],
    lang
  );
  const trAlerts = [
    { title: trAl0Title, message: trAl0Msg, action: trAl0Act },
    { title: trAl1Title, message: trAl1Msg, action: trAl1Act },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Real-Time Weather Notification System */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECEEE7] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <BellRing className="w-5 h-5 text-[#1B4332]" />
              <h2 className="text-lg sm:text-xl font-bold text-[#14241C]">{t(lang, 'weatherTitle')}</h2>
            </div>
            <p className="text-xs text-stone-600 mt-1">
              <span className="font-semibold text-[#13261E]">
                {weatherData?.locationName ? `${weatherData.locationName} (` : ''}
              </span>
              <span className="font-mono font-semibold text-stone-700 tabular-nums">
                {lat.toFixed(3)}, {lng.toFixed(3)}
              </span>
              <span className="font-semibold text-[#13261E]">{weatherData?.locationName ? ')' : ''}</span>
              {activePlot ? ` · ${activePlot.name}` : ''}
              {lastUpdatedAt ? ` · ${lastUpdatedAt}` : ''}
            </p>
            {gpsStatus && <p className="text-[11px] text-[#1B4332] mt-0.5">{trGpsStatus || gpsStatus}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={detectCurrentLocation}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {t(lang, 'useCurrentLocation')}
            </button>
            <select
              aria-label="Select plot for weather forecast"
              value={selectedPlotId}
              onChange={(e) => {
                setSelectedPlotId(e.target.value);
                setLocationMode(e.target.value ? 'plot' : 'reference');
              }}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs"
            >
              <option value="">{t(lang, 'useCurrentLocation')}</option>
              {plots.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.crop})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadWeatherAndSensors}
              className="min-h-[42px] px-3 rounded-xl border border-[#D8DBD2] bg-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-stone-50 smooth-transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
              {t(lang, 'refreshBtn')}
            </button>
          </div>
        </div>

        {/* Active Real-Time Frost / High Humidity Notification Cards */}
        {realtimeAlerts.length > 0 ? (
          <div className="space-y-3">
            {realtimeAlerts.map((al, idx) => {
              const isFrost = al.type === 'frost';
              const isHumidity = al.type === 'high_humidity';
              return (
                <div
                  key={al.id}
                  className={`rounded-xl border p-4 flex items-start gap-3 ${
                    isFrost
                      ? 'border-sky-300 bg-sky-50 text-sky-950'
                      : isHumidity
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-orange-300 bg-orange-50 text-orange-950'
                  }`}
                >
                  {isFrost ? (
                    <Snowflake className="w-5 h-5 shrink-0 mt-0.5 text-sky-700" />
                  ) : isHumidity ? (
                    <Droplets className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                  ) : (
                    <Thermometer className="w-5 h-5 shrink-0 mt-0.5 text-orange-700" />
                  )}
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sm">
                        {isFrost ? `${t(lang, 'frostAlertTitle')}: ` : isHumidity ? `${t(lang, 'humidityAlertTitle')}: ` : ''}
                        {trAlerts[idx]?.title || al.title}
                      </span>
                      <span className="font-mono text-xs font-semibold">
                        {al.triggeredValue} · {al.forecastWindow}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed">{trAlerts[idx]?.message || al.message}</p>
                    <p className="text-xs font-semibold">{trAlerts[idx]?.action || al.recommendedAction}</p>
                  </div>
                </div>
              );
            })}
          </div>
        ) : weatherData ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-emerald-700" />
              <span>
                <strong>{t(lang, 'weatherNormalTitle')}</strong> — {trWeatherNormalDesc}
              </span>
            </div>
          </div>
        ) : null}

        {/* Notification Controls & Custom Thresholds */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5 text-xs">
          <div>
            <label className="block font-semibold text-stone-700 mb-1">{t(lang, 'frostThresholdLabel')}</label>
            <input
              aria-label={t(lang, 'frostThresholdLabel')}
              type="number"
              min={-5}
              max={15}
              value={frostThresholdC}
              onChange={(e) => {
                notifiedAlertIdsRef.current = {};
                setFrostThresholdC(Number(e.target.value));
              }}
              className="w-full min-h-[40px] rounded-lg border border-[#D8DBD2] bg-white px-2.5 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-stone-700 mb-1">{t(lang, 'humidityThresholdLabel')}</label>
            <input
              aria-label={t(lang, 'humidityThresholdLabel')}
              type="number"
              min={50}
              max={100}
              value={humidityThresholdPct}
              onChange={(e) => {
                notifiedAlertIdsRef.current = {};
                setHumidityThresholdPct(Number(e.target.value));
              }}
              className="w-full min-h-[40px] rounded-lg border border-[#D8DBD2] bg-white px-2.5 font-mono"
            />
          </div>
          <label className="flex items-center gap-2 font-medium text-stone-700 cursor-pointer pt-4">
            <input
              type="checkbox"
              checked={autoRefreshEnabled}
              onChange={(e) => setAutoRefreshEnabled(e.target.checked)}
              className="rounded border-[#D8DBD2] text-[#1B4332]"
            />
            <span>{t(lang, 'autoRefreshLabel')}</span>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleEnableBrowserAlerts}
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#D8DBD2] bg-white font-semibold hover:bg-stone-50 cursor-pointer whitespace-nowrap"
            >
              {browserPushEnabled ? t(lang, 'pushEnabledBtn') : t(lang, 'enablePushBtn')}
            </button>
          </div>
        </div>

        {weatherErr && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">{trWeatherErr || weatherErr}</div>
        )}

        {weatherLoading && !weatherData ? (
          <p className="text-sm text-stone-600">{t(lang, 'loadingBtn')}</p>
        ) : weatherData ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5">
                <div className="text-xs text-stone-600 flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-amber-700" /> Current / 24h Min
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#13261E] mt-1">
                  {weatherData.current.temperatureC ?? '—'}°C
                  <span className="text-xs font-normal text-stone-600 ml-1">
                    (min {weatherData.forecastSummary?.next24hMinTempC ?? '—'}°C)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5">
                <div className="text-xs text-stone-600 flex items-center gap-1">
                  <Wind className="w-3.5 h-3.5 text-[#1B4332]" /> Humidity / 24h Peak
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#13261E] mt-1">
                  {weatherData.current.relativeHumidity ?? '—'}%
                  <span className="text-xs font-normal text-stone-600 ml-1">
                    (peak {weatherData.forecastSummary?.next24hMaxRh ?? '—'}%)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5">
                <div className="text-xs text-stone-600 flex items-center gap-1">
                  <CloudRain className="w-3.5 h-3.5 text-sky-700" /> 7-Day Rain / 24h
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#13261E] mt-1">
                  {weatherData.past7DayRainfallMm} / {weatherData.current.rainfallMm} mm
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="text-xs text-amber-900 font-semibold">Leaf Wetness (Estimated)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-950 mt-1">
                  {weatherData.current.estimatedLeafWetnessHours}h / 24h
                </div>
                <div className="text-[11px] text-amber-800">Estimated from hourly RH &gt;= 88% or rain</div>
              </div>
            </div>

            {(weatherData.current.soilMoisturePct != null ||
              weatherData.current.soilTempC != null ||
              weatherData.current.uvIndex != null ||
              weatherData.forecastSummary?.todayEt0Mm != null) && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">Soil Moisture (0–7cm)</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.current.soilMoisturePct ?? '—'}%
                  </span>
                </div>
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">Soil Temp (6cm)</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.current.soilTempC ?? '—'}°C
                  </span>
                </div>
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">UV Index</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.current.uvIndex ?? '—'}
                  </span>
                </div>
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">Evapotranspiration (ET₀)</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.forecastSummary?.todayEt0Mm ?? '—'} mm/day
                  </span>
                </div>
              </div>
            )}

            {alertLog.length > 0 && (
              <div className="rounded-xl border border-[#E4E6DF] p-3.5 space-y-2">
                <div className="text-xs font-bold text-[#13261E]">Recent Location Alert Log</div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto text-xs">
                  {alertLog.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-2 border-b border-[#EFEFEF] pb-1 last:border-0">
                      <span>
                        <strong>{item.title}:</strong> {item.message}
                      </span>
                      <span className="font-mono text-[11px] text-stone-600 shrink-0">{item.time}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {envRisk && (
              <div className="rounded-xl border border-[#E4E6DF] p-4 space-y-2 bg-[#FAFAF7]">
                <div className="text-xs font-bold uppercase tracking-wide text-[#13261E]">
                  {envRisk.status}
                </div>
                <p className="text-xs text-stone-700">{trEnvNote || envRisk.noteEn}</p>
                {(envRisk.triggeredRules || []).map((rule: any) => (
                  <div key={rule.id} className="rounded-lg border border-amber-200 bg-white p-3 text-xs space-y-1">
                    <div className="font-semibold text-amber-950">{rule.advisoryEn}</div>
                    <div className="text-[11px] text-stone-600">
                      {rule.source} ({rule.publicationDate}) · {rule.validationStatus}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* Manual & IoT Sensor Interface */}
        <form onSubmit={handleSaveSensor} className="border-t border-[#EFEFEF] pt-4 space-y-3">
          <div className="text-sm font-bold text-[#13261E]">{t(lang, 'fieldGaugeTitle')}</div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <select
              aria-label="Select field gauge source"
              value={sensorType}
              onChange={(e) => setSensorType(e.target.value as any)}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-2.5 text-xs"
            >
              <option value="manual">Manual Field Gauge</option>
              <option value="estimated">Estimated</option>
              <option value="iot_esp32">ESP32 / IoT Sensor</option>
            </select>
            <input
              aria-label="Field temperature in Celsius"
              type="text"
              value={sensorTemp}
              onChange={(e) => setSensorTemp(e.target.value)}
              placeholder="Temp °C"
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs font-mono"
            />
            <input
              aria-label="Relative humidity percentage"
              type="text"
              value={sensorRh}
              onChange={(e) => setSensorRh(e.target.value)}
              placeholder="RH %"
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs font-mono"
            />
            <input
              aria-label="Soil moisture percentage"
              type="text"
              value={sensorSoil}
              onChange={(e) => setSensorSoil(e.target.value)}
              placeholder="Soil Moisture %"
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs font-mono"
            />
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap"
            >
              {t(lang, 'saveReadingBtn')}
            </button>
          </div>
          {sensorSaved && <div className="text-xs text-[#1B4332] font-medium">{trSensorSaved || sensorSaved}</div>}
          {sensorReadings.length > 0 && (
            <div className="text-xs text-stone-600 font-mono">
              {sensorReadings[0].sourceType} · {sensorReadings[0].temperatureC}°C · {sensorReadings[0].relativeHumidity}% RH
            </div>
          )}
        </form>
      </section>

      {/* 2. Privacy-Preserving Community Trend Map */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEEE7] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#1B4332]" />
              <h2 className="text-lg font-bold text-[#14241C]">{t(lang, 'villageTrendMapTitle')}</h2>
            </div>
            <p className="text-xs sm:text-sm text-[#515C54] mt-0.5">
              {t(lang, 'villageTrendMapSub')}
            </p>
          </div>
          <input
            aria-label="Filter community trend map by crop"
            type="text"
            placeholder={t(lang, 'filterByCrop')}
            value={cropFilter}
            onChange={(e) => setCropFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#D8DDD4] bg-white px-3.5 text-xs"
          />
        </div>

        {/* Interactive Map Container: uses Google Maps when VITE_GOOGLE_MAPS_API_KEY is configured, otherwise free public OpenStreetMap */}
        {MAPS_BROWSER_KEY ? (
          <div className="space-y-2">
            <div className="relative w-full h-[400px] rounded-xl overflow-hidden border border-stone-200">
              <APIProvider
                apiKey={MAPS_BROWSER_KEY}
                language={lang}
                region="IN"
                libraries={['marker', 'places']}
              >
                <MapStatusAndPlacesBridge lang={lang} searchPlacesRef={searchPlacesRef} />
                <GoogleMap
                  {...cameraProps}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
                  gestureHandling="greedy"
                  onCameraChanged={handleCameraChange}
                  onClick={handleCloseInfoWindow}
                  className="w-full h-full"
                >
                  <MarkerWithInfo
                    position={{ lat, lng }}
                    title="Active Weather Monitoring Location"
                    zIndex={100}
                    onSelect={(marker) =>
                      handleSelectPin(
                        {
                          id: 'current-location',
                          kind: 'current',
                          title: weatherData?.locationName || 'Monitoring Location',
                          subtitle: activePlot ? `Plot: ${activePlot.name} (${activePlot.crop})` : undefined,
                          badge:
                            weatherData?.current?.temperatureC != null
                              ? `${weatherData.current.temperatureC}°C · ${weatherData.current.relativeHumidity ?? '—'}% RH`
                              : `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
                          lat,
                          lng,
                        },
                        marker
                      )
                    }
                  >
                    <Pin background="#1B4332" borderColor="#13261E" glyphColor="#FFFFFF" />
                  </MarkerWithInfo>

                  {farms
                    .filter((f: any) => typeof f.latitude === 'number' && typeof f.longitude === 'number')
                    .map((f: any) => (
                      <MarkerWithInfo
                        key={`farm-${f.id}`}
                        position={{ lat: f.latitude, lng: f.longitude }}
                        title={`${f.name} (${f.village})`}
                        zIndex={60}
                        onSelect={(marker) =>
                          handleSelectPin(
                            {
                              id: `farm-${f.id}`,
                              kind: 'farm',
                              title: f.name,
                              subtitle: `${f.village}, ${f.taluk}`,
                              badge: 'Registered Farm',
                              lat: f.latitude,
                              lng: f.longitude,
                            },
                            marker
                          )
                        }
                      >
                        <Pin background="#047857" borderColor="#064E3B" glyphColor="#FFFFFF" />
                      </MarkerWithInfo>
                    ))}

                  {(community?.trends || [])
                    .filter((tr: any) => typeof tr.approxLat === 'number' && typeof tr.approxLng === 'number')
                    .map((tr: any, idx: number) => (
                      <MarkerWithInfo
                        key={`trend-${tr.taluk}-${tr.village}-${idx}`}
                        position={{ lat: tr.approxLat, lng: tr.approxLng }}
                        title={`${tr.village} (${tr.crop})`}
                        zIndex={80}
                        onSelect={(marker) =>
                          handleSelectPin(
                            {
                              id: `trend-${idx}`,
                              kind: 'trend',
                              title: `${tr.village}, ${tr.taluk}`,
                              subtitle: `${tr.crop} · ${tr.label}`,
                              badge: `${tr.distinctFarmCount} farms`,
                              lat: tr.approxLat,
                              lng: tr.approxLng,
                            },
                            marker
                          )
                        }
                      >
                        <Pin background="#D97706" borderColor="#78350F" glyphColor="#FFFFFF" />
                      </MarkerWithInfo>
                    ))}

                  {(kvkResult?.places || [])
                    .filter((p: PlaceSearchPin) => typeof p.lat === 'number' && typeof p.lng === 'number')
                    .map((p: PlaceSearchPin, idx: number) => (
                      <MarkerWithInfo
                        key={`place-${p.id || idx}`}
                        position={{ lat: p.lat!, lng: p.lng! }}
                        title={p.title}
                        zIndex={90}
                        onSelect={(marker) =>
                          handleSelectPin(
                            {
                              id: `place-${p.id || idx}`,
                              kind: 'place',
                              title: p.title,
                              subtitle: p.address,
                              badge: p.businessStatus === 'OPERATIONAL' ? 'Open / Operational' : 'Agricultural Center',
                              uri: p.uri,
                              lat: p.lat!,
                              lng: p.lng!,
                            },
                            marker
                          )
                        }
                      >
                        <Pin background="#0369A1" borderColor="#0C4A6E" glyphColor="#FFFFFF" />
                      </MarkerWithInfo>
                    ))}

                  {selectedPin && selectedAnchor && (
                    <InfoWindow
                      anchor={selectedAnchor}
                      maxWidth={260}
                      onCloseClick={handleCloseInfoWindow}
                    >
                      <div className="space-y-1 text-xs text-[#13261E] pr-1">
                        <div className="font-bold text-sm leading-snug">{selectedPin.title}</div>
                        {selectedPin.badge && (
                          <div className="text-[11px] font-semibold text-[#1B4332]">{selectedPin.badge}</div>
                        )}
                        {selectedPin.subtitle && (
                          <div className="text-[11px] text-stone-600 leading-snug">{selectedPin.subtitle}</div>
                        )}
                        <div className="text-[11px] font-mono text-stone-500">
                          {selectedPin.lat.toFixed(4)}, {selectedPin.lng.toFixed(4)}
                        </div>
                        {safeExternalUrl(selectedPin.uri) && (
                          <a
                            href={safeExternalUrl(selectedPin.uri)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-[#0369A1] underline"
                          >
                            Open in Google Maps <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </InfoWindow>
                  )}
                </GoogleMap>
              </APIProvider>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 px-1">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1B4332]" aria-hidden="true" />
                  Monitoring Location
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#047857]" aria-hidden="true" />
                  Registered Farms
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" aria-hidden="true" />
                  Community Trends
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0369A1]" aria-hidden="true" />
                  KVK &amp; Labs
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCameraProps({ center: { lat, lng }, zoom: 11 });
                  handleCloseInfoWindow();
                }}
                className="text-xs font-semibold text-[#1B4332] hover:underline cursor-pointer"
              >
                Recenter Map
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="w-full h-[360px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
              <iframe
                title="OpenStreetMap Field & Weather Location"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${(lng - 0.12).toFixed(4)}%2C${(lat - 0.08).toFixed(4)}%2C${(lng + 0.12).toFixed(4)}%2C${(lat + 0.08).toFixed(4)}&layer=mapnik&marker=${lat.toFixed(4)}%2C${lng.toFixed(4)}`}
                className="w-full h-full border-0"
                loading="lazy"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 px-1">
              <span>
                Live public map via OpenStreetMap ({weatherData?.locationName || `${lat.toFixed(3)}, ${lng.toFixed(3)}`}) — zero API key required.
              </span>
              <a
                href={`https://www.openstreetmap.org/?mlat=${lat.toFixed(4)}&mlon=${lng.toFixed(4)}#map=13/${lat.toFixed(4)}/${lng.toFixed(4)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-900 font-semibold underline inline-flex items-center gap-1"
              >
                {t(lang, 'openFullMap')} <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        {community && (
          <div className="space-y-3">
            <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5">
              {trPrivacyNotice || community.privacyNotice} ({community.suppressedBelowThresholdCount})
            </div>

            {community.trends.length === 0 ? (
              <div className="rounded-xl border border-stone-200 p-4 text-xs text-stone-600">
                {t(lang, 'villageTrendMapSub')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {community.trends.map((tr: any, idx: number) => (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3.5 space-y-1 text-xs ${
                      selectedTrendIdx === idx ? 'border-amber-500 bg-amber-50/50' : 'border-stone-200 bg-white'
                    }`}
                  >
                    <div className="font-bold text-[#13261E]">
                      {tr.village}, {tr.taluk} · {tr.crop}
                    </div>
                    <div className="text-amber-900 font-semibold">{tr.label}</div>
                    <div className="text-stone-600 font-mono tabular-nums">
                      {tr.distinctFarmCount} · {tr.aiSuspiciousCount} · {tr.expertConfirmedCount}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* KVK & Horticulture Extension Center Grounding (gemini-4-hydrogen + Google Maps) */}
        <div className="border-t border-stone-200 pt-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#13261E]">{t(lang, 'nearbyKvkTitle')}</h3>
              <p className="text-xs text-stone-600">{t(lang, 'nearbyKvkSub')}</p>
            </div>
            {onAskChat && (
              <button
                type="button"
                onClick={() =>
                  onAskChat(
                    `Find nearby ${MAPS_GROUNDING_CATEGORIES.find((c) => c.id === kvkCategory)?.label || 'KVK & soil testing labs'} near my location (${lat.toFixed(3)}, ${lng.toFixed(3)}).`
                  )
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-[#13261E] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#1B4332]" />
                <span>Ask Plant Doctor Chat</span>
              </button>
            )}
          </div>

          {/* Category quick-selectors */}
          <div className="flex flex-wrap gap-1.5">
            {MAPS_GROUNDING_CATEGORIES.map((cat) => {
              const active = kvkCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setKvkCategory(cat.id);
                    void handleFindKvk(cat.id, '');
                  }}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold smooth-transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Custom Google Maps Grounding Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleFindKvk(kvkCategory, kvkQuery);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                aria-label="Search nearby KVKs, soil testing labs, seed nurseries, or plant clinics"
                type="text"
                value={kvkQuery}
                onChange={(e) => setKvkQuery(e.target.value)}
                placeholder="Search nearby KVKs, soil testing labs, seed nurseries, or plant clinics..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#13261E] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <button
              type="submit"
              disabled={kvkLoading}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#13261E] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>{kvkLoading ? t(lang, 'searchingKvkBtn') : t(lang, 'findKvkBtn')}</span>
            </button>
          </form>

          {kvkErr && <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5">{trKvkErr || kvkErr}</div>}
          {kvkResult && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 border-b border-stone-200 pb-2">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>
                    {kvkResult.groundingSource === 'public-directory'
                      ? 'Public KVK & OpenStreetMap Directory'
                      : 'Google Maps Grounded'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{kvkResult.modelUsed}</span>
                </div>
                {kvkResult.groundingNotice && (
                  <span className="text-amber-900">{kvkResult.groundingNotice}</span>
                )}
              </div>

              <div className="text-stone-800 whitespace-pre-wrap leading-relaxed">
                {trKvkMarkdown || kvkResult.markdown}
              </div>

              {(kvkResult.places || []).length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {kvkResult.places.map((p: any, i: number) => {
                    const validUri = safeExternalUrl(p.uri);
                    const snippets = Array.isArray(p.snippets) ? p.snippets.filter(Boolean) : [];
                    return validUri ? (
                      <a
                        key={i}
                        href={validUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-stone-200 bg-white p-3 flex items-start justify-between gap-2 hover:border-emerald-700 smooth-transition"
                      >
                        <div className="space-y-1 min-w-0">
                          <span className="font-semibold text-[#13261E] block">{p.title}</span>
                          {p.address && <span className="text-[11px] text-stone-600 block">{p.address}</span>}
                          {snippets.slice(0, 2).map((snip: string, sIdx: number) => (
                            <span key={sIdx} className="text-[11px] text-stone-600 block">
                              “{snip}”
                            </span>
                          ))}
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      </a>
                    ) : (
                      <div
                        key={i}
                        className="rounded-lg border border-stone-200 bg-white p-3 flex items-start justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <span className="font-semibold text-[#13261E] block">{p.title}</span>
                          {p.address && <span className="text-[11px] text-stone-600 block">{p.address}</span>}
                          {snippets.slice(0, 2).map((snip: string, sIdx: number) => (
                            <span key={sIdx} className="text-[11px] text-stone-600 block">
                              “{snip}”
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
