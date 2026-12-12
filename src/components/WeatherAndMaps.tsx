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
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  CloudRain,
  Compass,
  Droplets,
  ExternalLink,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Sprout,
  Thermometer,
  Waves,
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
  type: 'frost' | 'high_humidity' | 'heat_stress' | 'soil_moisture_low' | 'soil_moisture_high';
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
}

const MAPS_BROWSER_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

const REGIONAL_AGRI_HUBS: Array<{ id: string; label: string; lat: number; lng: number }> = [
  { id: 'belagavi', label: 'Belagavi, KA', lat: 15.8497, lng: 74.4977 },
  { id: 'bengaluru', label: 'Bengaluru, KA', lat: 12.9716, lng: 77.5946 },
  { id: 'kolar', label: 'Kolar, KA', lat: 13.1367, lng: 78.1292 },
  { id: 'nashik', label: 'Nashik, MH', lat: 19.9975, lng: 73.7898 },
  { id: 'pune', label: 'Pune, MH', lat: 18.5204, lng: 73.8567 },
  { id: 'coimbatore', label: 'Coimbatore, TN', lat: 11.0168, lng: 76.9558 },
  { id: 'guntur', label: 'Guntur, AP', lat: 16.3067, lng: 80.4365 },
  { id: 'indore', label: 'Indore, MP', lat: 22.7196, lng: 75.8577 },
];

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
}) => {
  const [selectedPlotId, setSelectedPlotId] = useState<string>(plots[0]?.id ? String(plots[0].id) : '');
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [customLocation, setCustomLocation] = useState<{ label: string; lat: number; lng: number } | null>(null);
  const [locationMode, setLocationMode] = useState<'gps' | 'plot' | 'farm' | 'custom' | 'reference'>(
    plots[0]?.id ? 'plot' : 'reference'
  );
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [showLocationPicker, setShowLocationPicker] = useState<boolean>(false);
  const [locationSearchQuery, setLocationSearchQuery] = useState<string>('');
  const [locationResults, setLocationResults] = useState<
    Array<{ id: string; name: string; region: string; country: string; label: string; lat: number; lng: number }>
  >([]);
  const [locationSearchBusy, setLocationSearchBusy] = useState<boolean>(false);
  const [locationSearchEmpty, setLocationSearchEmpty] = useState<boolean>(false);
  const [manualLatInput, setManualLatInput] = useState<string>('15.8497');
  const [manualLngInput, setManualLngInput] = useState<string>('74.4977');

  const [frostThresholdC, setFrostThresholdC] = useState<number>(4);
  const [humidityThresholdPct, setHumidityThresholdPct] = useState<number>(85);
  const [soilMinThresholdPct, setSoilMinThresholdPct] = useState<number>(22);
  const [soilMaxThresholdPct, setSoilMaxThresholdPct] = useState<number>(40);
  const [cropOptimalSoilRange, setCropOptimalSoilRange] = useState<[number, number] | null>(null);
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
  const [sensorTemp, setSensorTemp] = useState<string>('');
  const [sensorRh, setSensorRh] = useState<string>('');
  const [sensorSoil, setSensorSoil] = useState<string>('');
  const [sensorSaved, setSensorSaved] = useState<string>('');
  const [sensorReadings, setSensorReadings] = useState<any[]>([]);
  const soilInputRef = useRef<HTMLInputElement | null>(null);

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
  const selectedFarm = farms.find((f) => String(f.id) === selectedFarmId) || null;
  const activeFarm =
    locationMode === 'farm' && selectedFarm
      ? selectedFarm
      : activePlot
        ? farms.find((f) => f.id === activePlot.farmId)
        : farms[0] || null;
  const lat =
    locationMode === 'gps' && gpsCoords
      ? gpsCoords.lat
      : locationMode === 'custom' && customLocation
        ? customLocation.lat
        : locationMode === 'farm' && selectedFarm?.latitude != null
          ? Number(selectedFarm.latitude)
          : activePlot?.latitude ?? activeFarm?.latitude ?? 15.8497;
  const lng =
    locationMode === 'gps' && gpsCoords
      ? gpsCoords.lng
      : locationMode === 'custom' && customLocation
        ? customLocation.lng
        : locationMode === 'farm' && selectedFarm?.longitude != null
          ? Number(selectedFarm.longitude)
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

  const applyCustomLocation = useCallback((nextLat: number, nextLng: number, label?: string) => {
    if (!Number.isFinite(nextLat) || !Number.isFinite(nextLng)) return;
    const roundedLat = Number(nextLat.toFixed(4));
    const roundedLng = Number(nextLng.toFixed(4));
    notifiedAlertIdsRef.current = {};
    setSelectedPlotId('');
    setSelectedFarmId('');
    setCustomLocation({
      label: label || `${roundedLat.toFixed(3)}, ${roundedLng.toFixed(3)}`,
      lat: roundedLat,
      lng: roundedLng,
    });
    setManualLatInput(String(roundedLat));
    setManualLngInput(String(roundedLng));
    setLocationMode('custom');
    setGpsStatus(label ? `${label} (${roundedLat.toFixed(3)}, ${roundedLng.toFixed(3)})` : '');
  }, []);

  const handleSearchLocations = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = locationSearchQuery.trim();
    if (q.length < 2) return;
    setLocationSearchBusy(true);
    setLocationSearchEmpty(false);
    try {
      const res = await apiFetch(`/api/v1/weather/locations?q=${encodeURIComponent(q)}`);
      const list = Array.isArray(res?.locations) ? res.locations : [];
      setLocationResults(list);
      setLocationSearchEmpty(list.length === 0);
    } catch {
      setLocationResults([]);
      setLocationSearchEmpty(true);
    } finally {
      setLocationSearchBusy(false);
    }
  }, [locationSearchQuery]);

  // Reset transient weather/location state when user wipes account data
  useEffect(() => {
    if (!dataResetNonce) return;
    setSelectedPlotId('');
    setSelectedFarmId('');
    setGpsCoords(null);
    setCustomLocation(null);
    setLocationMode('reference');
    setGpsStatus('');
    setShowLocationPicker(false);
    setLocationResults([]);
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
      const sRes = await apiFetch(`/api/v1/sensors${activePlot ? `?plotId=${activePlot.id}` : ''}`).catch(() => ({
        readings: [],
      }));
      const readingsList = sRes.readings || [];
      setSensorReadings(readingsList);
      const latestSensorSoil =
        typeof readingsList[0]?.soilMoisturePct === 'number' && Number.isFinite(readingsList[0].soilMoisturePct)
          ? readingsList[0].soilMoisturePct
          : null;

      const sensorSoilParam =
        latestSensorSoil !== null ? `&sensorSoilMoisturePct=${encodeURIComponent(latestSensorSoil)}` : '';
      const wRes = await apiFetch(
        `/api/v1/weather?lat=${lat}&lng=${lng}&crop=${cropParam}&growthStage=${stageParam}&frostThresholdC=${frostThresholdC}&humidityThresholdPct=${humidityThresholdPct}&soilMoistureMinPct=${soilMinThresholdPct}&soilMoistureMaxPct=${soilMaxThresholdPct}${sensorSoilParam}`
      );

      setWeatherData(wRes.weather);
      setEnvRisk(wRes.environmentalRisk);
      if (Array.isArray(wRes.soilMoistureThresholds?.cropOptimalRange)) {
        setCropOptimalSoilRange(wRes.soilMoistureThresholds.cropOptimalRange as [number, number]);
      }
      const alerts: RealtimeWeatherAlert[] = wRes.realtimeAlerts || [];
      setRealtimeAlerts(alerts);
      onAlertsUpdated?.(alerts);
      const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastUpdatedAt(nowLabel);

      // Push newly triggered frost / high humidity / soil irrigation alerts to history log + browser Notification API
      for (const al of alerts) {
        if (!notifiedAlertIdsRef.current[al.id]) {
          notifiedAlertIdsRef.current[al.id] = true;
          setAlertLog((prev) => [
            { id: `${al.id}_${Date.now()}`, time: nowLabel, title: al.title, message: al.message, type: al.type },
            ...prev.slice(0, 9),
          ]);
          if (browserPushEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification(`BloomGuard Field Alert: ${al.title}`, {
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
  }, [
    lat,
    lng,
    activePlot,
    frostThresholdC,
    humidityThresholdPct,
    soilMinThresholdPct,
    soilMaxThresholdPct,
    browserPushEnabled,
    onAlertsUpdated,
  ]);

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

  const latestLoggedSoilPct =
    typeof sensorReadings[0]?.soilMoisturePct === 'number' && Number.isFinite(sensorReadings[0].soilMoisturePct)
      ? Number(sensorReadings[0].soilMoisturePct)
      : null;
  const satelliteSoilPct =
    typeof weatherData?.current?.soilMoisturePct === 'number' &&
    Number.isFinite(weatherData.current.soilMoisturePct)
      ? Number(weatherData.current.soilMoisturePct)
      : null;
  const past72SoilAvgPct =
    typeof weatherData?.past72hSummary?.avgSoilMoisturePct === 'number' &&
    Number.isFinite(weatherData.past72hSummary.avgSoilMoisturePct)
      ? Number(weatherData.past72hSummary.avgSoilMoisturePct)
      : null;
  const nasaRootWetnessPct =
    typeof weatherData?.past72hSummary?.nasaRootZoneWetnessPct === 'number' &&
    Number.isFinite(weatherData.past72hSummary.nasaRootZoneWetnessPct)
      ? Number(weatherData.past72hSummary.nasaRootZoneWetnessPct)
      : null;
  const effectiveSoilPct = latestLoggedSoilPct ?? satelliteSoilPct ?? past72SoilAvgPct;
  const effectiveSoilSource =
    latestLoggedSoilPct !== null
      ? `Field Gauge (${sensorReadings[0]?.sourceType || 'manual'})`
      : satelliteSoilPct !== null
        ? 'Open-Meteo 0–7cm Live Soil'
        : past72SoilAvgPct !== null
          ? 'Open-Meteo 72h Avg Soil'
          : 'Not measured yet';

  const safeSoilMin = Math.min(soilMinThresholdPct, soilMaxThresholdPct - 2);
  const safeSoilMax = Math.max(soilMaxThresholdPct, safeSoilMin + 2);
  const soilBadge = (() => {
    if (effectiveSoilPct === null) {
      return {
        label: t(lang, 'statusNotCheckedYet'),
        tone: 'border-stone-300 bg-stone-100 text-stone-700',
        advice: t(lang, 'soilAdvicePending'),
      };
    }
    if (effectiveSoilPct < safeSoilMin) {
      const urgent = effectiveSoilPct <= Math.max(10, safeSoilMin - 5);
      return {
        label: t(lang, 'soilStatusDry'),
        tone: urgent
          ? 'border-rose-300 bg-rose-100 text-rose-950'
          : 'border-amber-300 bg-amber-100 text-amber-950',
        advice: t(lang, 'soilAdviceDry'),
      };
    }
    if (effectiveSoilPct > safeSoilMax) {
      return {
        label: t(lang, 'soilStatusWet'),
        tone: 'border-sky-300 bg-sky-100 text-sky-950',
        advice: t(lang, 'soilAdviceWet'),
      };
    }
    return {
      label: t(lang, 'soilStatusOptimal'),
      tone: 'border-emerald-300 bg-emerald-100 text-emerald-950',
      advice: t(lang, 'soilAdviceOptimal', {
        min: safeSoilMin,
        max: safeSoilMax,
        crop: activePlot?.crop || t(lang, 'allCropsLabel'),
      }),
    };
  })();

  const soilNeedlePct =
    effectiveSoilPct !== null ? Math.max(2, Math.min(98, (effectiveSoilPct / 70) * 100)) : 0;
  const optimalZoneLeftPct = Math.max(0, Math.min(96, (safeSoilMin / 70) * 100));
  const optimalZoneWidthPct = Math.max(4, Math.min(100 - optimalZoneLeftPct, ((safeSoilMax - safeSoilMin) / 70) * 100));

  return (
    <div className="space-y-6 pb-24 md:pb-6">
      {/* 1. Real-Time Weather Notification System */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECEEE7] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#1B4332]" />
              <h2 className="text-base sm:text-lg font-bold text-[#14241C]">{t(lang, 'weatherTitle')}</h2>
            </div>
            <p className="text-xs text-stone-600 mt-1">
              <span className="font-semibold text-[#13261E]">
                {locationMode === 'custom' && customLocation?.label
                  ? `${customLocation.label} (`
                  : weatherData?.locationName
                    ? `${weatherData.locationName} (`
                    : ''}
              </span>
              <span className="font-mono font-semibold text-stone-700 tabular-nums">
                {lat.toFixed(3)}, {lng.toFixed(3)}
              </span>
              <span className="font-semibold text-[#13261E]">
                {(locationMode === 'custom' && customLocation?.label) || weatherData?.locationName ? ')' : ''}
              </span>
              {locationMode === 'plot' && activePlot ? ` · ${activePlot.name}` : ''}
              {locationMode === 'farm' && selectedFarm ? ` · ${selectedFarm.name}` : ''}
              {lastUpdatedAt ? ` · ${lastUpdatedAt}` : ''}
            </p>
            {gpsStatus && <p className="text-[11px] text-[#1B4332] mt-0.5">{trGpsStatus || gpsStatus}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={detectCurrentLocation}
              className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#13261E] smooth-transition leading-snug text-center cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5 shrink-0" />
              <span>{t(lang, 'useCurrentLocation')}</span>
            </button>
            <select
              aria-label={t(lang, 'changeLocationBtn')}
              value={
                locationMode === 'custom'
                  ? '__custom__'
                  : locationMode === 'farm' && selectedFarmId
                    ? `farm:${selectedFarmId}`
                    : selectedPlotId
                      ? `plot:${selectedPlotId}`
                      : ''
              }
              onChange={(e) => {
                const val = e.target.value;
                notifiedAlertIdsRef.current = {};
                if (val === '__custom__') {
                  setShowLocationPicker(true);
                  return;
                }
                if (val.startsWith('plot:')) {
                  const id = val.slice(5);
                  setSelectedPlotId(id);
                  setSelectedFarmId('');
                  setLocationMode('plot');
                  setGpsStatus('');
                } else if (val.startsWith('farm:')) {
                  const id = val.slice(5);
                  setSelectedFarmId(id);
                  setSelectedPlotId('');
                  setLocationMode('farm');
                  setGpsStatus('');
                } else {
                  setSelectedPlotId('');
                  setSelectedFarmId('');
                  setLocationMode(gpsCoords ? 'gps' : 'reference');
                }
              }}
              className="min-h-[42px] max-w-full rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs"
            >
              <option value="">{t(lang, 'useCurrentLocation')}</option>
              {plots.length > 0 && (
                <optgroup label={t(lang, 'savedPlotsGroup')}>
                  {plots.map((p) => (
                    <option key={`plot-${p.id}`} value={`plot:${p.id}`}>
                      {p.name} ({p.crop})
                    </option>
                  ))}
                </optgroup>
              )}
              {farms.some((f) => typeof f.latitude === 'number' && typeof f.longitude === 'number') && (
                <optgroup label={t(lang, 'savedFarmsGroup')}>
                  {farms
                    .filter((f) => typeof f.latitude === 'number' && typeof f.longitude === 'number')
                    .map((f) => (
                      <option key={`farm-${f.id}`} value={`farm:${f.id}`}>
                        {f.name} ({f.village || f.taluk})
                      </option>
                    ))}
                </optgroup>
              )}
              <option value="__custom__">
                {customLocation?.label ? `📍 ${customLocation.label}` : `+ ${t(lang, 'changeLocationBtn')}...`}
              </option>
            </select>
            <button
              type="button"
              aria-expanded={showLocationPicker}
              onClick={() => setShowLocationPicker((v) => !v)}
              className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 smooth-transition leading-snug text-center cursor-pointer ${
                showLocationPicker || locationMode === 'custom'
                  ? 'border-[#1B4332] bg-[#EFF4EE] text-[#1B4332]'
                  : 'border-[#D8DBD2] bg-white text-[#13261E] hover:bg-stone-50'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>{t(lang, 'changeLocationBtn')}</span>
            </button>
            <button
              type="button"
              onClick={loadWeatherAndSensors}
              className="min-h-[42px] px-3 py-1.5 rounded-xl border border-[#D8DBD2] bg-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-stone-50 smooth-transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${weatherLoading ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'refreshBtn')}</span>
            </button>
          </div>
        </div>

        {/* Choose Other Location Drawer (Search city/village, Popular Agri Hubs, or Custom Coordinates) */}
        {showLocationPicker && (
          <div className="rounded-2xl border border-[#C8DAC8] bg-[#F7FAF6] p-4 space-y-3 text-xs">
            <form onSubmit={(e) => void handleSearchLocations(e)} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  aria-label={t(lang, 'searchLocationPlaceholder')}
                  type="text"
                  value={locationSearchQuery}
                  onChange={(e) => setLocationSearchQuery(e.target.value)}
                  placeholder={t(lang, 'searchLocationPlaceholder')}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#CBD5CB] bg-white text-xs text-[#13261E] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <button
                type="submit"
                disabled={locationSearchBusy || locationSearchQuery.trim().length < 2}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#13261E] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>{locationSearchBusy ? t(lang, 'searchingLocations') : t(lang, 'searchBtn')}</span>
              </button>
            </form>

            {locationResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {locationResults.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      applyCustomLocation(loc.lat, loc.lng, loc.label);
                      setShowLocationPicker(false);
                    }}
                    className="text-left rounded-xl border border-[#D4DCD4] bg-white hover:border-[#1B4332] hover:bg-[#EFF4EE] px-3 py-2 transition-colors cursor-pointer"
                  >
                    <div className="font-bold text-[#13261E] truncate">{loc.name}</div>
                    <div className="text-[11px] text-[#515C54] truncate">
                      {[loc.region, loc.country].filter(Boolean).join(', ') || loc.label}
                    </div>
                    <div className="text-[10px] font-mono text-[#1B4332] mt-0.5 tabular-nums">
                      {loc.lat.toFixed(3)}, {loc.lng.toFixed(3)}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {locationSearchEmpty && (
              <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {t(lang, 'noLocationsFound')}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#515C54]">{t(lang, 'popularRegionsLabel')}</div>
              <div className="flex flex-wrap gap-1.5">
                {REGIONAL_AGRI_HUBS.map((hub) => {
                  const isActive =
                    locationMode === 'custom' &&
                    customLocation &&
                    Math.abs(customLocation.lat - hub.lat) < 0.01 &&
                    Math.abs(customLocation.lng - hub.lng) < 0.01;
                  return (
                    <button
                      key={hub.id}
                      type="button"
                      onClick={() => {
                        applyCustomLocation(hub.lat, hub.lng, hub.label);
                        setShowLocationPicker(false);
                      }}
                      className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-white text-[#13261E] border-[#D4DCD4] hover:bg-[#EFF4EE]'
                      }`}
                    >
                      {hub.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-[#DCE4DC] flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[110px]">
                <label className="block text-[11px] font-semibold text-[#515C54] mb-1">
                  {t(lang, 'customCoordsLabel')} (Lat)
                </label>
                <input
                  aria-label="Custom Latitude"
                  type="number"
                  step="0.0001"
                  value={manualLatInput}
                  onChange={(e) => setManualLatInput(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#CBD5CB] bg-white px-2.5 text-xs font-mono"
                />
              </div>
              <div className="flex-1 min-w-[110px]">
                <label className="block text-[11px] font-semibold text-[#515C54] mb-1">
                  {t(lang, 'customCoordsLabel')} (Lng)
                </label>
                <input
                  aria-label="Custom Longitude"
                  type="number"
                  step="0.0001"
                  value={manualLngInput}
                  onChange={(e) => setManualLngInput(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#CBD5CB] bg-white px-2.5 text-xs font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const nLat = Number(manualLatInput);
                  const nLng = Number(manualLngInput);
                  if (Number.isFinite(nLat) && Number.isFinite(nLng) && nLat >= -90 && nLat <= 90 && nLng >= -180 && nLng <= 180) {
                    applyCustomLocation(nLat, nLng);
                    setShowLocationPicker(false);
                  }
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#1B4332] bg-white text-[#1B4332] font-semibold hover:bg-[#EFF4EE] cursor-pointer"
              >
                {t(lang, 'applyCoordsBtn')}
              </button>
            </div>
          </div>
        )}

        {/* Active Real-Time Frost / High Humidity / Soil Irrigation Notification Cards */}
        {realtimeAlerts.length > 0 ? (
          <div className="space-y-3">
            {realtimeAlerts.map((al, idx) => {
              const isFrost = al.type === 'frost';
              const isHumidity = al.type === 'high_humidity';
              const isSoilLow = al.type === 'soil_moisture_low';
              const isSoilHigh = al.type === 'soil_moisture_high';
              return (
                <div
                  key={al.id}
                  className={`rounded-xl border p-4 flex items-start gap-3 ${
                    isFrost || isSoilHigh
                      ? 'border-sky-300 bg-sky-50 text-sky-950'
                      : isHumidity || isSoilLow
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-orange-300 bg-orange-50 text-orange-950'
                  }`}
                >
                  {isFrost ? (
                    <Snowflake className="w-5 h-5 shrink-0 mt-0.5 text-sky-700" />
                  ) : isHumidity ? (
                    <Droplets className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                  ) : isSoilLow ? (
                    <Sprout className="w-5 h-5 shrink-0 mt-0.5 text-amber-800" />
                  ) : isSoilHigh ? (
                    <Waves className="w-5 h-5 shrink-0 mt-0.5 text-sky-800" />
                  ) : (
                    <Thermometer className="w-5 h-5 shrink-0 mt-0.5 text-orange-700" />
                  )}
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sm">
                        {isFrost
                          ? `${t(lang, 'frostAlertTitle')}: `
                          : isHumidity
                            ? `${t(lang, 'humidityAlertTitle')}: `
                            : ''}
                        {trAlerts[idx]?.title || al.title}
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums">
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
              <Bell className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                <strong>{t(lang, 'weatherNormalTitle')}</strong> — {trWeatherNormalDesc}
              </span>
            </div>
          </div>
        ) : null}

        {/* Real-Time Soil Moisture & Irrigation Threshold Tracker */}
        <div className="rounded-2xl border border-[#D4DCD4] bg-[#F6F9F5] p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Droplets className="w-4 h-4 text-[#1B4332] shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-[#14241C]">
                  {t(lang, 'soilThresholdsTitle')}
                </h3>
                <p className="text-[11px] text-[#515C54]">
                  {effectiveSoilSource}
                  {activePlot?.irrigationMethod ? ` · ${activePlot.irrigationMethod}` : ''}
                  {cropOptimalSoilRange
                    ? ` · ${activePlot?.crop || t(lang, 'allCropsLabel')} ${cropOptimalSoilRange[0]}–${cropOptimalSoilRange[1]}%`
                    : ''}
                </p>
              </div>
            </div>
            <span
              role="status"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold shrink-0 ${soilBadge.tone}`}
            >
              {effectiveSoilPct === null ? (
                <Droplets className="w-3.5 h-3.5 shrink-0" />
              ) : effectiveSoilPct >= safeSoilMin && effectiveSoilPct <= safeSoilMax ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{soilBadge.label}</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl border border-[#DCE4DA] bg-white px-3 py-2.5">
              <span className="text-[11px] text-[#515C54] block">{t(lang, 'liveSoilMoistureLabel')}</span>
              <span className="text-lg font-bold font-mono tabular-nums text-[#14241C]">
                {effectiveSoilPct !== null ? `${effectiveSoilPct}%` : '—'}
              </span>
            </div>
            <div className="rounded-xl border border-[#DCE4DA] bg-white px-3 py-2.5">
              <span className="text-[11px] text-[#515C54] block">{t(lang, 'targetBandLabel')}</span>
              <span className="text-base font-bold font-mono tabular-nums text-[#1B4332]">
                {safeSoilMin}–{safeSoilMax}%
              </span>
            </div>
            <div className="rounded-xl border border-[#DCE4DA] bg-white px-3 py-2.5">
              <span className="text-[11px] text-[#515C54] block">{t(lang, 'avg72hMoistureLabel')}</span>
              <span className="text-base font-bold font-mono tabular-nums text-[#14241C]">
                {past72SoilAvgPct !== null ? `${past72SoilAvgPct}%` : '—'}
              </span>
            </div>
            <div className="rounded-xl border border-[#DCE4DA] bg-white px-3 py-2.5">
              <span className="text-[11px] text-[#515C54] block">{t(lang, 'dailyWaterLossLabel')}</span>
              <span className="text-base font-bold font-mono tabular-nums text-[#14241C]">
                {weatherData?.forecastSummary?.todayEt0Mm != null
                  ? `${weatherData.forecastSummary.todayEt0Mm} mm`
                  : nasaRootWetnessPct !== null
                    ? `${nasaRootWetnessPct}%`
                    : '—'}
              </span>
            </div>
          </div>

          {/* Visual Threshold Bar (0–70% VWC) */}
          <div className="space-y-1.5">
            <div className="relative h-3 w-full rounded-full bg-[#E5E8DF] overflow-hidden">
              <div
                className="absolute inset-y-0 bg-[#A7D7B8] rounded-full"
                style={{ left: `${optimalZoneLeftPct}%`, width: `${optimalZoneWidthPct}%` }}
                aria-hidden="true"
              />
              {effectiveSoilPct !== null && (
                <div
                  className="absolute top-0 bottom-0 w-1.5 bg-[#14241C] rounded-full shadow-xs"
                  style={{ left: `calc(${soilNeedlePct}% - 3px)` }}
                  aria-label={`Current soil moisture ${effectiveSoilPct}%`}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#515C54] tabular-nums">
              <span>&lt;{safeSoilMin}%</span>
              <span className="font-semibold text-[#1B4332]">
                {t(lang, 'soilOptimalZone', { min: safeSoilMin, max: safeSoilMax })}
              </span>
              <span>&gt;{safeSoilMax}%</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
            <p className="text-[#14241C] leading-snug flex-1 min-w-[200px]">{soilBadge.advice}</p>
            <button
              type="button"
              onClick={() => soilInputRef.current?.focus()}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#B8C6B8] bg-white text-[#1B4332] font-semibold hover:bg-[#EFF4EE] smooth-transition cursor-pointer shrink-0"
            >
              {t(lang, 'logSoilReadingBtn')}
            </button>
          </div>
        </div>

        {/* Notification Controls & Custom Thresholds */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5 text-xs">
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
              className="w-full min-h-[44px] rounded-lg border border-[#D8DBD2] bg-white px-2.5 font-mono"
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
              className="w-full min-h-[44px] rounded-lg border border-[#D8DBD2] bg-white px-2.5 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-stone-700 mb-1">{t(lang, 'irrigateBelowLabel')}</label>
            <input
              aria-label={t(lang, 'irrigateBelowLabel')}
              type="number"
              min={5}
              max={50}
              value={soilMinThresholdPct}
              onChange={(e) => {
                notifiedAlertIdsRef.current = {};
                setSoilMinThresholdPct(Number(e.target.value));
              }}
              className="w-full min-h-[44px] rounded-lg border border-[#D8DBD2] bg-white px-2.5 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-stone-700 mb-1">{t(lang, 'overWaterAboveLabel')}</label>
            <input
              aria-label={t(lang, 'overWaterAboveLabel')}
              type="number"
              min={20}
              max={80}
              value={soilMaxThresholdPct}
              onChange={(e) => {
                notifiedAlertIdsRef.current = {};
                setSoilMaxThresholdPct(Number(e.target.value));
              }}
              className="w-full min-h-[44px] rounded-lg border border-[#D8DBD2] bg-white px-2.5 font-mono"
            />
          </div>
          <label className="flex items-center gap-2 font-medium text-stone-700 cursor-pointer pt-2 lg:pt-5">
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
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#D8DBD2] bg-white font-semibold hover:bg-stone-50 cursor-pointer whitespace-nowrap"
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
                  <Thermometer className="w-3.5 h-3.5 text-amber-700 shrink-0" /> {t(lang, 'currentMinTempLabel')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#13261E] mt-1">
                  {weatherData.current.temperatureC ?? '—'}°C
                  <span className="text-xs font-normal text-stone-600 ml-1">
                    ({weatherData.forecastSummary?.next24hMinTempC ?? '—'}°C)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5">
                <div className="text-xs text-stone-600 flex items-center gap-1">
                  <Wind className="w-3.5 h-3.5 text-[#1B4332] shrink-0" /> {t(lang, 'humidityPeakLabel')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#13261E] mt-1">
                  {weatherData.current.relativeHumidity ?? '—'}%
                  <span className="text-xs font-normal text-stone-600 ml-1">
                    ({weatherData.forecastSummary?.next24hMaxRh ?? '—'}%)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5">
                <div className="text-xs text-stone-600 flex items-center gap-1">
                  <CloudRain className="w-3.5 h-3.5 text-sky-700 shrink-0" /> {t(lang, 'rain7d24hLabel')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#13261E] mt-1">
                  {weatherData.past7DayRainfallMm} / {weatherData.current.rainfallMm} mm
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="text-xs text-amber-900 font-semibold">{t(lang, 'leafWetnessEstLabel')}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-950 mt-1">
                  {weatherData.current.estimatedLeafWetnessHours}h / 24h
                </div>
                <div className="text-[11px] text-amber-800">{t(lang, 'leafWetnessHint')}</div>
              </div>
            </div>

            {(weatherData.current.soilMoisturePct != null ||
              weatherData.current.soilTempC != null ||
              weatherData.current.uvIndex != null ||
              weatherData.forecastSummary?.todayEt0Mm != null) && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">{t(lang, 'soilMoistureDepthLabel')}</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.current.soilMoisturePct ?? '—'}%
                  </span>
                </div>
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">{t(lang, 'soilTempDepthLabel')}</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.current.soilTempC ?? '—'}°C
                  </span>
                </div>
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">{t(lang, 'uvIndexLabel')}</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.current.uvIndex ?? '—'}
                  </span>
                </div>
                <div className="rounded-xl border border-[#E4E6DF] bg-white px-3 py-2">
                  <span className="text-stone-600 block text-[11px]">{t(lang, 'et0Label')}</span>
                  <span className="font-mono font-bold tabular-nums text-[#13261E]">
                    {weatherData.forecastSummary?.todayEt0Mm ?? '—'} mm/day
                  </span>
                </div>
              </div>
            )}

            {alertLog.length > 0 && (
              <div className="rounded-xl border border-[#E4E6DF] p-3.5 space-y-2">
                <div className="text-xs font-bold text-[#13261E]">{t(lang, 'recentAlertLogTitle')}</div>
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
              <option value="manual">{t(lang, 'manualGaugeOption')}</option>
              <option value="estimated">{t(lang, 'estimatedOption')}</option>
              <option value="iot_esp32">{t(lang, 'iotSensorOption')}</option>
            </select>
            <input
              aria-label={t(lang, 'tempLabel')}
              type="text"
              value={sensorTemp}
              onChange={(e) => setSensorTemp(e.target.value)}
              placeholder={`${t(lang, 'tempLabel')} °C`}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs font-mono"
            />
            <input
              aria-label={t(lang, 'humidityLabel')}
              type="text"
              value={sensorRh}
              onChange={(e) => setSensorRh(e.target.value)}
              placeholder={`${t(lang, 'humidityLabel')} %`}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs font-mono"
            />
            <input
              ref={soilInputRef}
              aria-label={t(lang, 'soilMoistureLabel')}
              type="text"
              value={sensorSoil}
              onChange={(e) => setSensorSoil(e.target.value)}
              placeholder={`${t(lang, 'soilMoistureLabel')} %`}
              className="min-h-[44px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs font-mono"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap"
            >
              {t(lang, 'saveReadingBtn')}
            </button>
          </div>
          {sensorSaved && <div className="text-xs text-[#1B4332] font-medium">{trSensorSaved || sensorSaved}</div>}
          {sensorReadings.length > 0 && (
            <div className="text-xs text-stone-600 font-mono tabular-nums">
              {sensorReadings[0].sourceType} · {sensorReadings[0].temperatureC ?? '—'}°C ·{' '}
              {sensorReadings[0].relativeHumidity ?? '—'}% RH ·{' '}
              {sensorReadings[0].soilMoisturePct != null ? `${sensorReadings[0].soilMoisturePct}% soil` : 'soil —'}
            </div>
          )}
        </form>
      </section>

      {/* 2. Privacy-Preserving Community Trend Map */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEEE7] pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1B4332]" />
            <h2 className="text-base font-bold text-[#14241C]">{t(lang, 'villageTrendMapTitle')}</h2>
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
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {selectedPin.kind !== 'current' && (
                            <button
                              type="button"
                              onClick={() => {
                                applyCustomLocation(selectedPin.lat, selectedPin.lng, selectedPin.title);
                                handleCloseInfoWindow();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#1B4332] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {t(lang, 'checkWeatherHereBtn')}
                            </button>
                          )}
                          {safeExternalUrl(selectedPin.uri) && (
                            <a
                              href={safeExternalUrl(selectedPin.uri)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0369A1] underline"
                            >
                              Open in Google Maps <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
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
                  {t(lang, 'monitoringLocationLegend')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#047857]" aria-hidden="true" />
                  {t(lang, 'registeredFarmsLegend')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" aria-hidden="true" />
                  {t(lang, 'communityTrendsLegend')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0369A1]" aria-hidden="true" />
                  {t(lang, 'kvkLabsLegend')}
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
                {t(lang, 'recenterMapBtn')}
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
                {t(lang, 'requires3FarmsNotice')}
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
            </div>
          </div>

          {/* Category quick-selectors */}
          <div className="flex flex-wrap gap-1.5">
            {MAPS_GROUNDING_CATEGORIES.map((cat) => {
              const active = kvkCategory === cat.id;
              const catKey =
                cat.id === 'kvk'
                  ? 'kvkCatKvk'
                  : cat.id === 'soil_lab'
                    ? 'kvkCatSoil'
                    : cat.id === 'nursery_bio'
                      ? 'kvkCatNursery'
                      : 'kvkCatClinic';
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setKvkCategory(cat.id);
                    void handleFindKvk(cat.id, '');
                  }}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold leading-snug text-center smooth-transition cursor-pointer ${
                    active
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {t(lang, catKey)}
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
                aria-label={t(lang, 'searchKvkPlaceholder')}
                type="text"
                value={kvkQuery}
                onChange={(e) => setKvkQuery(e.target.value)}
                placeholder={t(lang, 'searchKvkPlaceholder')}
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#13261E] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <button
              type="submit"
              disabled={kvkLoading}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#13261E] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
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
                      ? t(lang, 'publicKvkDirectoryLabel')
                      : t(lang, 'googleMapsGroundedLabel')}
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
