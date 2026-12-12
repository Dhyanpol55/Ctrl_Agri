import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  CloudSun,
  Compass,
  FlaskConical,
  Globe,
  Home,
  Menu,
  Microscope,
  PanelLeftClose,
  PanelLeftOpen,
  Sprout,
  TrendingUp,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { apiFetch, deleteMyData, warmUpBackend } from './lib/api.ts';
import {
  clearAllOfflineQueue,
  listOfflineQueue,
  type OfflineQueueItem,
  syncOfflineQueue,
} from './lib/offlineQueue.ts';
import { type StoreUser } from './server/store.ts';
import { type Language, LANGUAGE_CODES, SUPPORTED_LANGUAGES, t } from './shared/translations.ts';
import { LanguageProvider } from './lib/i18n.tsx';
import { useTranslatedTexts } from './lib/translateClient.ts';
import { primeAudioElement } from './lib/audioClient.ts';
import { type PestTrendAnalysisSummary, type ProactivePestAlert } from './shared/pestTrendAlerts.ts';
import { DashboardOverview } from './components/DashboardOverview.tsx';
import { type RealtimeWeatherAlert } from './components/WeatherAndMaps.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import healthyBlossomAssetUrl from './assets/images/flower_healthy_blossom_1795686637011.jpg';
import sampleLeafAssetUrl from './assets/images/flower_suspected_blight_1795686638405.jpg';

const ScanWorkspace = lazy(() =>
  import('./components/ScanWorkspace.tsx').then((m) => ({ default: m.ScanWorkspace }))
);
const FarmsAndTracking = lazy(() =>
  import('./components/FarmsAndTracking.tsx').then((m) => ({ default: m.FarmsAndTracking }))
);
const InvestigationAndScouting = lazy(() =>
  import('./components/InvestigationAndScouting.tsx').then((m) => ({
    default: m.InvestigationAndScouting,
  }))
);
const WeatherAndMaps = lazy(() =>
  import('./components/WeatherAndMaps.tsx').then((m) => ({ default: m.WeatherAndMaps }))
);
const FollowUpsAndKnowledge = lazy(() =>
  import('./components/FollowUpsAndKnowledge.tsx').then((m) => ({
    default: m.FollowUpsAndKnowledge,
  }))
);
const AgronomistDashboard = lazy(() =>
  import('./components/AgronomistDashboard.tsx').then((m) => ({ default: m.AgronomistDashboard }))
);

type TabKey = 'overview' | 'scan' | 'farms' | 'investigate' | 'weather' | 'followups' | 'agronomist';

const LANG_STORAGE_KEY = 'bloomguard_lang_v1';
const ACK_PEST_STORAGE_KEY = 'bloomguard_ack_pest_alerts_v1';
const SIDEBAR_COLLAPSE_KEY = 'bloomguard_sidebar_collapsed_v1';

function detectBrowserLanguage(): Language {
  if (typeof navigator === 'undefined') return 'en';
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
  for (const raw of candidates) {
    if (!raw) continue;
    const base = raw.toLowerCase().split(/[-_]/)[0];
    if (LANGUAGE_CODES.has(base)) {
      return base as Language;
    }
  }
  return 'en';
}

function getInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && LANGUAGE_CODES.has(saved)) {
      return saved as Language;
    }
  } catch {
    // Ignore storage read errors
  }
  return detectBrowserLanguage();
}

const DEMO_FARM_SEED = {
  farms: [
    {
      id: 9001,
      name: 'Belagavi Demo Farm',
      district: 'Belagavi, Karnataka',
      cropFocus: 'Tomato · Marigold',
      totalAreaAcres: 3.5,
      isDemo: true,
    },
  ],
  plots: [
    {
      id: 9101,
      farmId: 9001,
      name: 'Plot A · Polyhouse East',
      crop: 'Tomato',
      growthStage: 'flowering',
      irrigationMethod: 'drip',
      areaAcres: 1.5,
      latitude: 15.8497,
      longitude: 74.4977,
      isDemo: true,
    },
    {
      id: 9102,
      farmId: 9001,
      name: 'Plot B · Open Ridge',
      crop: 'Marigold',
      growthStage: 'bud_initiation',
      irrigationMethod: 'sprinkler',
      areaAcres: 2.0,
      latitude: 15.852,
      longitude: 74.501,
      isDemo: true,
    },
  ],
  plants: [
    { id: 9151, plotId: 9101, plantCode: 'P1', crop: 'Tomato', isDemo: true },
    { id: 9152, plotId: 9102, plantCode: 'P2', crop: 'Marigold', isDemo: true },
  ],
  observations: [
    {
      id: 9201,
      plotId: 9101,
      plantCode: 'P1',
      clusterCode: 'C1',
      crop: 'Tomato',
      plantPart: 'flower',
      growthStage: 'flowering',
      visualCondition: 'suspected_blight',
      confidence: 0.87,
      imageDataUrl: sampleLeafAssetUrl,
      capturedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
      modelVersion: 'bloomguard-demo-vision-v1',
      isDemo: true,
      fusionBreakdown: {
        plainExplanationEn:
          'Early blossom browning and petal-tip spotting detected. High humidity can increase flower drop if lower buds remain damp.',
        stage3VisualAssessment: {
          detectedProblemName: 'Early Blossom Blight',
          diagnosisCategory: 'Flower Drop Risk · Fungal Stress',
          flowerDropRiskLevel: 'high',
          severityLevel: 'moderate',
          visualSymptomsSeen: 'Brown necrotic edges on open petals with mild base yellowing.',
          immediateAction: 'Remove affected lower blossoms and switch to morning-only drip irrigation.',
          nutrientFertilizerGuidance: {
            title: 'Flowering Retention Nutrient Care',
            primaryNutrients: ['Boron (0.1% foliar)', 'Calcium Nitrate', 'Potash (SOP)'],
            recommendationEn:
              'Apply morning Boron + Calcium foliar support after pruning affected flowers to strengthen bud stalks.',
            avoidExcessNote: 'Avoid excess nitrogen (urea) during active flowering.',
            applicationTimingEn: 'Spray early morning (6:30–9:00 AM) before heat peaks.',
            soilTestCaveatEn: 'Check soil moisture before fertigation; consult KVK before fungicide sprays.',
          },
        },
        weatherSnapshot: {
          temperatureC: 27,
          relativeHumidity: 74,
          soilMoisturePct: 26,
        },
      },
      safeNextSteps: {
        immediateActionsEn: [
          'Prune spotted lower flowers and dispose away from Plot A rows.',
          'Water at soil root zone in the morning only; keep petals dry.',
          'Apply Boron + Calcium flower-retention support and re-check in 48 hours.',
        ],
        safetyDisclaimerEn:
          'Confirm fungicide active ingredients and pre-harvest interval (PHI) with your local KVK officer before spraying.',
      },
    },
    {
      id: 9202,
      plotId: 9102,
      plantCode: 'P2',
      clusterCode: 'C1',
      crop: 'Marigold',
      plantPart: 'flower',
      growthStage: 'bud_initiation',
      visualCondition: 'healthy',
      confidence: 0.94,
      imageDataUrl: healthyBlossomAssetUrl,
      capturedAt: new Date(Date.now() - 26 * 3600_000).toISOString(),
      modelVersion: 'bloomguard-demo-vision-v1',
      isDemo: true,
      fusionBreakdown: {
        plainExplanationEn:
          'Healthy marigold blossom cluster with uniform petal color, clean sepals, and zero visible blight or thrips scarring.',
        stage3VisualAssessment: {
          detectedProblemName: 'Healthy Blossom Cluster',
          diagnosisCategory: 'Healthy / Normal',
          flowerDropRiskLevel: 'none',
          severityLevel: 'none',
          visualSymptomsSeen: 'Vibrant intact petals with healthy green calyx and firm stem.',
          immediateAction: 'Keep morning drip schedule steady and check buds again in 3 days.',
        },
        weatherSnapshot: {
          temperatureC: 27,
          relativeHumidity: 66,
          soilMoisturePct: 28,
        },
      },
      safeNextSteps: {
        immediateActionsEn: [
          'Maintain steady root-zone soil moisture (22–38%) during bud opening.',
          'Continue weekly morning flower checks for thrips or petal spotting.',
        ],
        safetyDisclaimerEn: 'No chemical treatment needed for healthy blossoms.',
      },
    },
  ],
  followUps: [
    {
      id: 9301,
      title: 'Re-check Tomato Plot A blossom retention',
      dueDate: new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10),
      status: 'pending',
      notes: 'Inspect morning flower set after pruning lower spotted blossoms.',
      isDemo: true,
    },
  ],
};

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);

  const [dbUser, setDbUser] = useState<StoreUser | null>(null);
  const [lang, setLang] = useState<Language>(getInitialLanguage);
  const [lowDataMode, setLowDataMode] = useState<boolean>(false);
  const [communityConsent, setCommunityConsent] = useState<boolean>(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState<boolean>(false);
  const [prefillObs, setPrefillObs] = useState<any | null>(null);
  const [focusedScanObs, setFocusedScanObs] = useState<{ obs: any; nonce: number } | null>(null);
  const [prefillSymptomContext, setPrefillSymptomContext] = useState<{
    symptoms: string[];
    note?: string;
    nonce: number;
  } | null>(null);
  const [cameraLaunchNonce, setCameraLaunchNonce] = useState<number>(0);
  const [sampleLaunchNonce, setSampleLaunchNonce] = useState<number>(0);
  const [dataResetNonce, setDataResetNonce] = useState<number>(0);
  const [mobileLangMenuOpen, setMobileLangMenuOpen] = useState<boolean>(false);
  const [demoFarmEnabled, setDemoFarmEnabled] = useState<boolean>(false);
  const [investorModalOpen, setInvestorModalOpen] = useState<boolean>(false);

  const [farms, setFarms] = useState<any[]>([]);
  const [plots, setPlots] = useState<any[]>([]);
  const [plants, setPlants] = useState<any[]>([]);
  const [observations, setObservations] = useState<any[]>([]);
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [weatherSnapshot, setWeatherSnapshot] = useState<any | null>(null);
  const [weatherAlerts, setWeatherAlerts] = useState<RealtimeWeatherAlert[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueueItems, setOfflineQueueItems] = useState<OfflineQueueItem[]>([]);
  const [syncingQueue, setSyncingQueue] = useState<boolean>(false);

  const [pestAlerts, setPestAlerts] = useState<ProactivePestAlert[]>([]);
  const [pestSummary, setPestSummary] = useState<PestTrendAnalysisSummary | null>(null);
  const [pestWindowDays, setPestWindowDays] = useState<number>(21);
  const [pestAlertsLoading, setPestAlertsLoading] = useState<boolean>(false);
  const [pestBannerDismissed, setPestBannerDismissed] = useState<boolean>(false);
  const [browserPushEnabled, setBrowserPushEnabled] = useState<boolean>(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [acknowledgedPestIds, setAcknowledgedPestIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(ACK_PEST_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const notifiedPestRef = React.useRef<Record<string, boolean>>({});

  useEffect(() => {
    void warmUpBackend();
    try {
      window.localStorage.removeItem('bloomguard_outdoor_mode_v1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.title = t(lang, 'pageTitle');
    }
  }, [lang]);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const refreshData = useCallback(async () => {
    try {
      const [meRes, farmsRes, plotsRes, plantsRes, obsRes, fuRes] = await Promise.all([
        apiFetch('/api/v1/me'),
        apiFetch('/api/v1/farms'),
        apiFetch('/api/v1/plots'),
        apiFetch('/api/v1/plants'),
        apiFetch('/api/v1/observations'),
        apiFetch('/api/v1/follow-ups'),
      ]);
      setDbUser(meRes.user);
      if (meRes.user?.preferredLanguage && LANGUAGE_CODES.has(meRes.user.preferredLanguage)) {
        const stored = typeof window !== 'undefined' ? window.localStorage.getItem(LANG_STORAGE_KEY) : null;
        if (!stored && meRes.user.preferredLanguage !== 'en') {
          setLang(meRes.user.preferredLanguage as Language);
        }
      }
      if (typeof meRes.user?.lowDataMode === 'boolean') setLowDataMode(meRes.user.lowDataMode);
      if (typeof meRes.user?.communityConsent === 'boolean') setCommunityConsent(meRes.user.communityConsent);
      setFarms(farmsRes.farms || []);
      setPlots(plotsRes.plots || []);
      setPlants(plantsRes.plants || []);
      setObservations(obsRes.observations || []);
      setFollowUps(fuRes.followUps || []);
    } catch {
      // Non-blocking on transient network error
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const refreshOfflineQueue = useCallback(async () => {
    const items = await listOfflineQueue();
    setOfflineQueueItems(items);
    return items;
  }, []);

  const runOfflineQueueSync = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    setSyncingQueue(true);
    try {
      const result = await syncOfflineQueue(
        async (payload) =>
          apiFetch('/api/v1/observations', {
            method: 'POST',
            body: JSON.stringify({
              clientUuid: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              plotId: payload.plotId ?? null,
              plantCode: payload.plantTag || 'P1',
              clusterCode: 'C1',
              crop: payload.crop,
              autoDetectCrop:
                String(payload.crop || '').toLowerCase() === 'auto' || !payload.autoMatched,
              plantPart: payload.plantPart,
              growthStage: payload.growthStage,
              lightingCondition: payload.lightingCondition,
              imageDataUrl: payload.imageBase64,
              notes: payload.farmerNotes || '',
              language: payload.language || lang,
              cameraType: 'offline_queue',
            }),
          }),
        (items) => setOfflineQueueItems(items)
      );
      setOfflineQueueItems(result.items);
      if (result.synced > 0) {
        await refreshData();
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [lang, refreshData]);

  useEffect(() => {
    void refreshOfflineQueue().then((items) => {
      if (
        (typeof navigator === 'undefined' || navigator.onLine) &&
        items.some((i) => i.status === 'saved_locally' || i.status === 'waiting_for_internet')
      ) {
        void runOfflineQueueSync();
      }
    });

    const handleOnline = () => {
      setIsOnline(true);
      void runOfflineQueueSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshOfflineQueue, runOfflineQueueSync]);

  useEffect(() => {
    let cancelled = false;
    const fetchInitialAlerts = async (lat: number, lng: number) => {
      try {
        const res = await apiFetch(`/api/v1/weather?lat=${lat}&lng=${lng}`);
        if (!cancelled) {
          if (res.weather) setWeatherSnapshot(res.weather);
          if (Array.isArray(res.realtimeAlerts)) setWeatherAlerts(res.realtimeAlerts);
        }
      } catch {
        // Non-blocking
      }
    };

    void fetchInitialAlerts(15.8497, 74.4977);
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshPestAlerts = useCallback(async () => {
    setPestAlertsLoading(true);
    try {
      const res = await apiFetch(`/api/v1/alerts/pest-trends?windowDays=${pestWindowDays}`);
      const nextAlerts: ProactivePestAlert[] = res.alerts || [];
      setPestAlerts(nextAlerts);
      setPestSummary(res.summary || null);

      for (const al of nextAlerts) {
        if ((al.severity === 'pre_critical' || al.severity === 'elevated') && !notifiedPestRef.current[al.id]) {
          notifiedPestRef.current[al.id] = true;
          if (browserPushEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification(`BloomGuard Proactive Pest Alert: ${al.crop}`, {
                body: `${al.message} ${al.estimatedEscalationWindow}`,
              });
            } catch {
              // Ignore restricted notification contexts
            }
          }
        }
      }
    } catch {
      // Non-blocking
    } finally {
      setPestAlertsLoading(false);
    }
  }, [pestWindowDays, browserPushEnabled]);

  useEffect(() => {
    void refreshPestAlerts();
  }, [refreshPestAlerts, observations.length]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshPestAlerts();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [refreshPestAlerts]);

  const handleEnableBrowserPush = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setBrowserPushEnabled(perm === 'granted');
  };

  const handleAcknowledgePestAlert = (id: string) => {
    setAcknowledgedPestIds((prev) => {
      const next = { ...prev, [id]: true };
      try {
        window.localStorage.setItem(ACK_PEST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleResetAcknowledgedPestAlerts = () => {
    setAcknowledgedPestIds({});
    try {
      window.localStorage.removeItem(ACK_PEST_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleLanguageSelect = (chosen: Language) => {
    setLang(chosen);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, chosen);
    } catch {
      // Ignore storage errors
    }
  };

  const handleDeleteAllUserData = useCallback(async () => {
    await deleteMyData();
    await clearAllOfflineQueue();
    try {
      window.localStorage.removeItem(ACK_PEST_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setAcknowledgedPestIds({});
    setFarms([]);
    setPlots([]);
    setPlants([]);
    setObservations([]);
    setFollowUps([]);
    setWeatherAlerts([]);
    setPestAlerts([]);
    setPestSummary(null);
    setPrefillObs(null);
    setFocusedScanObs(null);
    setPrefillSymptomContext(null);
    setOfflineQueueItems([]);
    setDataResetNonce((n) => n + 1);
    await refreshData();
  }, [refreshData]);

  const handleUpdatePreferences = async (updates: {
    preferredLanguage?: Language;
    lowDataMode?: boolean;
    communityConsent?: boolean;
  }) => {
    if (updates.preferredLanguage) handleLanguageSelect(updates.preferredLanguage);
    if (typeof updates.lowDataMode === 'boolean') setLowDataMode(updates.lowDataMode);
    if (typeof updates.communityConsent === 'boolean') setCommunityConsent(updates.communityConsent);
    try {
      const res = await apiFetch('/api/v1/me', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      setDbUser(res.user);
    } catch {
      // Non-blocking on transient network error
    }
  };

  const effectiveFarms = demoFarmEnabled
    ? farms.length > 0
      ? farms
      : DEMO_FARM_SEED.farms
    : farms;
  const effectivePlots = demoFarmEnabled
    ? plots.length > 0
      ? plots
      : DEMO_FARM_SEED.plots
    : plots;
  const effectivePlants = demoFarmEnabled
    ? plants.length > 0
      ? plants
      : DEMO_FARM_SEED.plants
    : plants;
  const effectiveObservations = demoFarmEnabled
    ? observations.length > 0
      ? observations
      : DEMO_FARM_SEED.observations
    : observations;
  const effectiveFollowUps = demoFarmEnabled
    ? followUps.length > 0
      ? followUps
      : DEMO_FARM_SEED.followUps
    : followUps;
  const effectiveWeather = demoFarmEnabled
    ? {
        ...(weatherSnapshot || {
          locationName: 'Belagavi Demo Farm',
          current: {
            temperatureC: 27,
            relativeHumidity: 68,
            windSpeedKmh: 9,
            soilMoisturePct: 26,
            rainfallMm: 0,
          },
        }),
        locationName: weatherSnapshot?.locationName || 'Belagavi Demo Farm',
        current: {
          temperatureC: 27,
          relativeHumidity: 68,
          windSpeedKmh: 9,
          rainfallMm: 0,
          ...(weatherSnapshot?.current || {}),
          soilMoisturePct: weatherSnapshot?.current?.soilMoisturePct ?? 26,
        },
      }
    : weatherSnapshot;

  const urgentPestAlert = pestAlerts.find(
    (a) => !acknowledgedPestIds[a.id] && (a.severity === 'pre_critical' || a.severity === 'elevated')
  );
  const urgentPestCount = pestAlerts.filter(
    (a) => !acknowledgedPestIds[a.id] && (a.severity === 'pre_critical' || a.severity === 'elevated')
  ).length;
  const totalAlertsCount = weatherAlerts.length + urgentPestCount;

  const currentHour = new Date().getHours();
  const greetingText = t(
    lang,
    currentHour < 12 ? 'greetingMorning' : currentHour < 17 ? 'greetingAfternoon' : 'greetingEvening'
  );
  const primaryCropLabel =
    effectivePlots[0]?.crop || effectiveObservations[0]?.crop || t(lang, 'allCropsLabel');
  const primaryDistrictLabel =
    effectiveFarms[0]?.district ||
    (effectiveWeather?.locationName ? String(effectiveWeather.locationName).split(',')[0] : 'Belagavi');
  const cropDistrictSummary = `${primaryCropLabel} · ${primaryDistrictLabel}`;

  const [trUrgentTitle, trUrgentMessage, trCropDistrict] = useTranslatedTexts(
    [urgentPestAlert?.title, urgentPestAlert?.message, cropDistrictSummary],
    lang
  );

  const navItems: Array<{
    key: TabKey;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      key: 'overview',
      label: t(lang, 'navHome'),
      shortLabel: t(lang, 'navHome'),
      icon: <Home className="w-[18px] h-[18px]" strokeWidth={1.9} />,
    },
    {
      key: 'scan',
      label: t(lang, 'navCropScan'),
      shortLabel: t(lang, 'shortScan'),
      icon: <Camera className="w-[18px] h-[18px]" strokeWidth={1.9} />,
    },
    {
      key: 'farms',
      label: t(lang, 'tabFarms'),
      shortLabel: t(lang, 'shortFarms'),
      icon: <Sprout className="w-[18px] h-[18px]" strokeWidth={1.9} />,
    },
    {
      key: 'investigate',
      label: t(lang, 'navFlowerDrop'),
      shortLabel: t(lang, 'shortDrop'),
      icon: <Compass className="w-[18px] h-[18px]" strokeWidth={1.9} />,
    },
    {
      key: 'weather',
      label: t(lang, 'tabWeather'),
      shortLabel: t(lang, 'shortWeather'),
      icon: <CloudSun className="w-[18px] h-[18px]" strokeWidth={1.9} />,
      badge: weatherAlerts.length > 0 ? weatherAlerts.length : undefined,
    },
    {
      key: 'followups',
      label: t(lang, 'tabFollowups'),
      shortLabel: t(lang, 'shortGuide'),
      icon: <Calendar className="w-[18px] h-[18px]" strokeWidth={1.9} />,
      badge: urgentPestCount > 0 ? urgentPestCount : undefined,
    },
    {
      key: 'agronomist',
      label: t(lang, 'tabAgronomist'),
      shortLabel: t(lang, 'shortExpert'),
      icon: <Microscope className="w-[18px] h-[18px]" strokeWidth={1.9} />,
    },
  ];

  const activeNavItem = navItems.find((n) => n.key === activeTab) || navItems[0];
  const pendingOfflineCount = offlineQueueItems.filter((i) => i.status !== 'completed').length;

  const navigateToTab = (tab: TabKey) => {
    setActiveTab(tab);
    setMobileDrawerOpen(false);
    setMobileLangMenuOpen(false);
  };

  return (
    <LanguageProvider
      lang={lang}
      setLang={(chosen) => {
        primeAudioElement();
        void handleUpdatePreferences({ preferredLanguage: chosen });
      }}
    >
      <MotionConfig reducedMotion={lowDataMode ? 'always' : 'user'}>
      <div
        className={`min-h-screen flex bg-[#F9FAF6] lg:bg-[#F7F6F2] text-[#1A1C1A] lg:text-[#14241C] pb-24 md:pb-0 ${
          lowDataMode ? 'low-data-mode' : ''
        }`}
      >
        {/* Tablet Navigation Rail (768px - 1023px) */}
        <aside
          aria-label="Tablet navigation rail"
          className="hidden md:flex lg:hidden w-20 shrink-0 min-h-screen bg-white border-r border-[#C1C8C2] py-4 flex-col items-center justify-between z-30 print:hidden"
        >
          <div className="flex flex-col items-center gap-5 w-full">
            <button
              type="button"
              onClick={() => navigateToTab('overview')}
              title={t(lang, 'brand')}
              className="w-11 h-11 rounded-xl bg-[#16422F] text-[#CCFCE0] flex items-center justify-center shrink-0 cursor-pointer hover:bg-[#002B1B] smooth-transition"
            >
              <Sprout className="w-5 h-5" />
            </button>

            <nav className="flex flex-col items-center gap-2 w-full px-1.5">
              {navItems.map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigateToTab(item.key)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative w-full py-2 rounded-xl flex flex-col items-center gap-1 smooth-transition cursor-pointer ${
                      active
                        ? 'bg-[#CAECBC] text-[#1C3716] font-semibold'
                        : 'text-[#414943] hover:bg-[#F3F4F0]'
                    }`}
                  >
                    {item.icon}
                    <span className="text-[11px] font-semibold truncate max-w-full px-1">
                      {item.shortLabel}
                    </span>
                    {item.badge ? (
                      <span className="absolute top-1 right-1.5 font-mono text-[10px] font-bold text-[#9A3412] tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-col items-center gap-1">
            <div
              className="w-10 h-10 rounded-full bg-[#F3F4F0] flex items-center justify-center relative"
              title={dbUser?.displayName || 'Grower Workspace'}
            >
              <UserCheck className="w-4 h-4 text-[#1A1C1A]" />
              <span
                className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white ${
                  isOnline ? 'bg-[#2E7D32]' : 'bg-[#D97707]'
                }`}
              />
            </div>
            <span className="text-[11px] font-semibold text-[#414943]">
              {isOnline ? t(lang, 'statusOnline') : t(lang, 'statusOffline')}
            </span>
          </div>
        </aside>

        {/* Desktop Left Sidebar Navigation (>= 1024px) — Preserved Unchanged */}
        <aside
          aria-label="Workspace navigation"
          className={`hidden lg:flex flex-col shrink-0 min-h-screen bg-white border-r border-[#E2E4DC] smooth-transition z-30 print:hidden ${
            sidebarCollapsed ? 'w-[76px]' : 'w-[248px]'
          }`}
        >
          {/* Compact Brand Identity */}
          <div className="w-[210px] h-16 px-4 border-b border-[#ECEEE7] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigateToTab('overview')}
              className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer group min-h-[44px]"
              title={t(lang, 'brand')}
            >
              <span className="w-9 h-9 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0 smooth-transition group-hover:bg-[#14241C]">
                <Sprout className="w-[18px] h-[18px]" />
              </span>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="font-bold text-[15px] tracking-[-0.02em] text-[#14241C] truncate">
                    {t(lang, 'brand')}
                  </div>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="w-8 h-8 rounded-lg text-[#515C54] hover:text-[#14241C] hover:bg-[#EFF4EE] flex items-center justify-center shrink-0 cursor-pointer smooth-transition"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Primary Navigation Links */}
          <nav className="w-[210px] flex-1 px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateToTab(item.key)}
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[44px] rounded-xl flex items-center gap-3 smooth-transition cursor-pointer ${
                    sidebarCollapsed ? 'justify-center px-2' : 'px-3 justify-between'
                  } ${
                    active
                      ? 'bg-[#1B4332] text-white font-semibold shadow-2xs'
                      : 'text-[#3F4A42] hover:bg-[#EFF4EE] hover:text-[#14241C] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    {!sidebarCollapsed && (
                      <span className="text-[13.5px] truncate whitespace-nowrap">{item.label}</span>
                    )}
                  </span>
                  {item.badge && !sidebarCollapsed ? (
                    <span
                      className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                        active ? 'text-amber-200' : 'text-[#9A3412]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Session & Workspace Footer */}
          <div className="p-3 border-t border-[#ECEEE7] space-y-2.5">
            {!sidebarCollapsed ? (
              <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] px-3 py-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#14241C] truncate inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                    <span className="truncate">{dbUser?.displayName || 'Grower Workspace'}</span>
                  </span>
                </div>
                <div className="text-[11px] text-[#515C54] flex items-center justify-between gap-2">
                  <span className="capitalize">{dbUser?.role || 'farmer'}</span>
                  <span className="font-mono tabular-nums">
                    {isOnline ? t(lang, 'statusOnline') : t(lang, 'statusOffline')}
                  </span>
                </div>
              </div>
            ) : (
              <div
                className="w-full flex justify-center py-1 text-[#1B4332]"
                title={dbUser?.displayName || 'Grower Workspace'}
              >
                <UserCheck className="w-4 h-4" />
              </div>
            )}
          </div>
        </aside>

        {/* Mobile Navigation Slide-Over Drawer */}
        <AnimatePresence>
          {mobileDrawerOpen && (
            <div className="fixed inset-0 z-50 md:hidden print:hidden" role="dialog" aria-modal="true">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 bg-[#14241C]/45 backdrop-blur-xs"
                onClick={() => setMobileDrawerOpen(false)}
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="relative w-72 max-w-[85vw] h-full bg-white border-r border-[#E2E4DC] flex flex-col shadow-xl"
              >
                <div className="h-14 px-4 border-b border-[#ECEEE7] flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-[#1B4332] text-white flex items-center justify-center">
                      <Sprout className="w-4 h-4" />
                    </span>
                    <span className="font-bold text-sm text-[#14241C]">{t(lang, 'brand')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    aria-label="Close navigation menu"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#515C54] hover:bg-[#EFF4EE] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                  {navItems.map((item) => {
                    const active = activeTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => navigateToTab(item.key)}
                        className={`w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between gap-3 text-sm font-semibold smooth-transition cursor-pointer ${
                          active
                            ? 'bg-[#1B4332] text-white'
                            : 'text-[#14241C] hover:bg-[#EFF4EE]'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge ? (
                          <span
                            className={`font-mono text-xs font-bold tabular-nums ${
                              active ? 'text-amber-200' : 'text-[#9A3412]'
                            }`}
                          >
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </nav>

                <div className="p-4 border-t border-[#ECEEE7] space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      setInvestorModalOpen(true);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8DDD4] bg-[#FAF9F5] text-xs font-semibold text-[#1B4332] flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <TrendingUp className="w-4 h-4" />
                      <span>{t(lang, 'forInvestorsLabel')}</span>
                    </span>
                    <span className="text-[11px] text-[#515C54]">{t(lang, 'summaryWord')}</span>
                  </button>
                  <div className="text-xs text-[#515C54] flex items-center justify-between">
                    <span className="font-semibold text-[#14241C] truncate">
                      {dbUser?.displayName || 'Grower Workspace'}
                    </span>
                    <span className="capitalize">{dbUser?.role || 'farmer'}</span>
                  </div>
                  <PWAInstallButton language={lang} />
                </div>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Mandatory Google Maps Demo Key Quota Defense Banner */}
          {gmpQuotaExceeded && (
            <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs md:text-sm text-center sticky top-0 z-50">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}

          {/* Sticky Mobile App Top Bar (< 768px) — Greeting, Crop/District, Language, Demo Farm & Investor Link */}
          <header className="md:hidden sticky top-0 z-30 bg-[#F9FAF6]/95 backdrop-blur-sm border-b border-[#C1C8C2] px-3.5 py-2 flex flex-col gap-2 print:hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="Open navigation menu"
                  className="min-w-[44px] min-h-[44px] -ml-1.5 rounded-xl flex items-center justify-center text-[#1A1C1A] hover:bg-[#F3F4F0] cursor-pointer shrink-0"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => navigateToTab('overview')}
                  className="flex items-center gap-2 text-left min-w-0 cursor-pointer min-h-[44px]"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#16422F] text-[#CCFCE0] flex items-center justify-center shrink-0">
                    <Sprout className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-display text-sm font-bold text-[#1A1C1A] truncate">
                        {greetingText}
                      </span>
                      <span
                        role="status"
                        aria-label={isOnline ? t(lang, 'statusOnline') : t(lang, 'statusOffline')}
                        className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                          isOnline ? 'bg-[#2E7D32]' : 'bg-[#D97707]'
                        }`}
                      />
                    </div>
                    <div className="text-[11px] font-semibold text-[#414943] truncate">
                      {trCropDistrict || cropDistrictSummary}
                    </div>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={mobileLangMenuOpen}
                    aria-haspopup="listbox"
                    onClick={() => setMobileLangMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1 min-h-[44px] px-3 py-1.5 rounded-full bg-white border border-[#C1C8C2] text-[#1A1C1A] hover:bg-[#F3F4F0] cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#002B1B]" />
                    <span className="text-xs font-semibold">{lang.toUpperCase()}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-[#414943]" />
                  </button>
                  {mobileLangMenuOpen && (
                    <div className="absolute right-0 top-12 w-48 rounded-2xl bg-white border border-[#C1C8C2] p-1.5 z-40 shadow-lg">
                      {SUPPORTED_LANGUAGES.map((l) => {
                        const activeLang = l.code === lang;
                        return (
                          <button
                            key={l.code}
                            type="button"
                            onClick={() => {
                              primeAudioElement();
                              void handleUpdatePreferences({ preferredLanguage: l.code });
                              setMobileLangMenuOpen(false);
                            }}
                            className={`w-full text-left min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                              activeLang
                                ? 'bg-[#CAECBC] text-[#1C3716]'
                                : 'text-[#1A1C1A] hover:bg-[#F3F4F0]'
                            }`}
                          >
                            {l.nativeLabel} ({l.code.toUpperCase()})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Compact Demo Farm Toggle + For Investors Trigger Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                aria-pressed={demoFarmEnabled}
                onClick={() => setDemoFarmEnabled((v) => !v)}
                className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 leading-snug text-left smooth-transition cursor-pointer ${
                  demoFarmEnabled
                    ? 'bg-[#CAECBC] border-[#96C789] text-[#1C3716]'
                    : 'bg-white border-[#C1C8C2] text-[#1A1C1A] hover:bg-[#F3F4F0]'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t(lang, 'demoFarmLabel')}: {demoFarmEnabled ? t(lang, 'demoOn') : t(lang, 'demoOff')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setInvestorModalOpen(true)}
                className="min-h-[44px] px-3 py-1.5 rounded-xl border border-[#DCE0D5] bg-white text-xs font-semibold text-[#1B4332] hover:bg-[#EFF4EE] inline-flex items-center gap-1.5 leading-snug text-left smooth-transition cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span>{t(lang, 'forInvestorsLabel')}</span>
              </button>
            </div>
          </header>

          {/* Tablet Top Header (768px - 1023px) */}
          <header className="hidden md:flex lg:hidden sticky top-0 z-20 bg-[#F9FAF6] border-b border-[#C1C8C2] px-6 py-3 items-center justify-between gap-3 print:hidden">
            <div className="flex flex-col min-w-0">
              <div className="font-display text-lg font-bold text-[#1A1C1A] truncate">
                {activeNavItem.label}
              </div>
              <span className="text-xs font-semibold text-[#414943]">{t(lang, 'brand')}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {totalAlertsCount > 0 && (
                <button
                  type="button"
                  onClick={() => navigateToTab(urgentPestCount > 0 ? 'followups' : 'weather')}
                  className="min-h-[40px] px-3 rounded-full border border-[#C1C8C2] bg-[#FFEDE3] text-[#6E3900] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  title="View active field alerts"
                >
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono tabular-nums font-bold">{totalAlertsCount}</span>
                </button>
              )}

              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#C1C8C2] bg-white px-3 min-h-[40px] hover:bg-[#F3F4F0] smooth-transition">
                <Globe className="w-4 h-4 text-[#002B1B] shrink-0" />
                <select
                  aria-label="Select application language"
                  value={lang}
                  onChange={(e) => {
                    primeAudioElement();
                    void handleUpdatePreferences({ preferredLanguage: e.target.value as Language });
                  }}
                  className="bg-transparent text-xs font-semibold text-[#1A1C1A] focus:outline-none cursor-pointer pr-1"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code.toUpperCase()} · {l.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>

              {activeTab !== 'scan' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('scan');
                    setCameraLaunchNonce((n) => n + 1);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full bg-[#002B1B] text-white text-sm font-semibold hover:bg-[#16422F] smooth-transition cursor-pointer shrink-0"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'openScannerBtn')}</span>
                </button>
              )}
            </div>
          </header>

          {/* Desktop Contextual Top Bar (>= 1024px) — Preserved Unchanged */}
          <header className="hidden lg:block relative z-20 bg-[#F7F6F2]/92 backdrop-blur-md border-b border-[#E2E4DC] print:hidden">
            <div className="max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
              {/* Left: Mobile Drawer Trigger + Active Page Title */}
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="Open navigation menu"
                  className="md:hidden min-h-[44px] min-w-[44px] -ml-1.5 rounded-xl flex items-center justify-center text-[#14241C] hover:bg-[#EFF4EE] cursor-pointer shrink-0"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <div className="font-bold text-sm sm:text-base text-[#14241C] truncate">
                    {activeNavItem.label}
                  </div>
                </div>
              </div>

              {/* Right: Alerts Shortcut + Language Switcher + Quick Scan CTA */}
              <div className="flex items-center gap-2 shrink-0">
                {totalAlertsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => navigateToTab(urgentPestCount > 0 ? 'followups' : 'weather')}
                    className="min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-[#E2D5C0] bg-[#FEF8F0] text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#FDF1E0] smooth-transition cursor-pointer whitespace-nowrap shrink-0"
                    title="View active field alerts"
                  >
                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono tabular-nums font-bold">{totalAlertsCount}</span>
                  </button>
                )}

                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8DDD4] bg-white px-2.5 min-h-[44px] hover:border-[#BFC6B6] smooth-transition">
                  <Globe className="w-4 h-4 text-[#1B4332] shrink-0" />
                  <select
                    aria-label="Select application language"
                    value={lang}
                    onChange={(e) => {
                      primeAudioElement();
                      void handleUpdatePreferences({ preferredLanguage: e.target.value as Language });
                    }}
                    className="bg-transparent text-xs font-semibold text-[#14241C] focus:outline-none cursor-pointer pr-1 max-w-[82px] sm:max-w-none"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeLabel} ({l.code.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                {activeTab !== 'scan' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('scan');
                      setCameraLaunchNonce((n) => n + 1);
                    }}
                    className="min-h-[44px] px-3 sm:px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#14241C] smooth-transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">{t(lang, 'newScan')}</span>
                    <span className="sm:hidden">{t(lang, 'shortScan')}</span>
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Main Workspace Container */}
          <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-7 space-y-5 sm:space-y-6">
            <h1 className="sr-only">{activeNavItem.label}</h1>
            {/* Offline Sync Strip */}
            {(!isOnline || pendingOfflineCount > 0) && (
              <div className="rounded-xl border border-[#E2E4DC] bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
                <div className="flex items-center gap-2 text-[#3F4A42]">
                  {!isOnline ? (
                    <WifiOff className="w-4 h-4 text-[#B45309] shrink-0" />
                  ) : (
                    <Wifi className="w-4 h-4 text-[#1B4332] shrink-0" />
                  )}
                  <span className="font-medium">
                    {!isOnline
                      ? `${t(lang, 'offlineWorking')} · ${pendingOfflineCount}`
                      : `${pendingOfflineCount} ${t(lang, 'offlineReadyToSync')}`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => (isOnline ? void runOfflineQueueSync() : navigateToTab('scan'))}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1B4332] text-white font-semibold hover:bg-[#14241C] smooth-transition cursor-pointer whitespace-nowrap"
                  >
                    {!isOnline ? t(lang, 'viewQueue') : syncingQueue ? t(lang, 'syncing') : t(lang, 'syncNow')}
                  </button>
                  <PWAInstallButton language={lang} />
                </div>
              </div>
            )}

            {/* Active Urgent Pest Alert Banner */}
            {!pestBannerDismissed &&
              urgentPestAlert &&
              (() => {
                const isCritical = urgentPestAlert.severity === 'pre_critical';
                return (
                  <div
                    className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden ${
                      isCritical
                        ? 'border-rose-200 bg-rose-50/90 text-rose-950'
                        : 'border-amber-200 bg-amber-50/90 text-amber-950'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 text-xs sm:text-sm min-w-0">
                      <BellRing className="w-4 h-4 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <span className="font-semibold">{trUrgentTitle || urgentPestAlert.title}: </span>
                        <span>{trUrgentMessage || urgentPestAlert.message}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigateToTab('followups')}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#14241C] smooth-transition cursor-pointer whitespace-nowrap"
                      >
                        {t(lang, 'inspectTrend')}
                      </button>
                      <button
                        type="button"
                        aria-label="Dismiss pest trend alert banner"
                        onClick={() => setPestBannerDismissed(true)}
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-stone-300 bg-white text-stone-600 hover:text-stone-900 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })()}

            {/* Active Module View with Smooth Reduced-Motion-Safe Transition */}
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'overview' && (
                  <DashboardOverview
                    lang={lang}
                    farms={effectiveFarms}
                    plots={effectivePlots}
                    plants={effectivePlants}
                    observations={effectiveObservations}
                    followUps={effectiveFollowUps}
                    weatherData={effectiveWeather}
                    weatherAlerts={weatherAlerts}
                    pestAlerts={pestAlerts}
                    acknowledgedPestIds={acknowledgedPestIds}
                    demoFarmEnabled={demoFarmEnabled}
                    cropDistrictLabel={trCropDistrict || cropDistrictSummary}
                    onToggleDemoFarm={() => setDemoFarmEnabled((v) => !v)}
                    onOpenInvestorModal={() => setInvestorModalOpen(true)}
                    onStartScan={() => {
                      setActiveTab('scan');
                      setCameraLaunchNonce((n) => n + 1);
                    }}
                    onTrySamplePhoto={() => {
                      setActiveTab('scan');
                      setSampleLaunchNonce((n) => n + 1);
                    }}
                    onOpenTab={(tab) => navigateToTab(tab)}
                    onInspectObservation={(obs) => {
                      setFocusedScanObs({ obs, nonce: Date.now() });
                      navigateToTab('scan');
                    }}
                  />
                )}

                {activeTab !== 'overview' && (
                  <Suspense
                    fallback={
                      <div className="card-surface rounded-2xl p-6 text-sm text-[#515C54]">
                        {t(lang, 'loadingWorkspace')}
                      </div>
                    }
                  >
                    {activeTab === 'scan' && (
                      <ScanWorkspace
                        lang={lang}
                        lowDataMode={lowDataMode}
                        communityConsent={communityConsent}
                        plots={effectivePlots}
                        plants={effectivePlants}
                        observations={effectiveObservations}
                        focusedObservation={focusedScanObs}
                        cameraLaunchNonce={cameraLaunchNonce}
                        sampleLaunchNonce={sampleLaunchNonce}
                        dataResetNonce={dataResetNonce}
                        isOnline={isOnline}
                        offlineQueueItems={offlineQueueItems}
                        syncingQueue={syncingQueue}
                        onRefreshOfflineQueue={refreshOfflineQueue}
                        onTriggerSync={runOfflineQueueSync}
                        onRefreshData={refreshData}
                        onOpenInvestigation={(obs, symptomContext) => {
                          setPrefillObs(obs || null);
                          if (symptomContext) {
                            setPrefillSymptomContext({ ...symptomContext, nonce: Date.now() });
                          }
                          navigateToTab('investigate');
                        }}
                        onOpenWeatherTab={() => navigateToTab('weather')}
                      />
                    )}

                    {activeTab === 'farms' && (
                      <FarmsAndTracking
                        lang={lang}
                        farms={effectiveFarms}
                        plots={effectivePlots}
                        plants={effectivePlants}
                        observations={effectiveObservations}
                        dataResetNonce={dataResetNonce}
                        onRefreshData={refreshData}
                      />
                    )}

                    {activeTab === 'investigate' && (
                      <InvestigationAndScouting
                        lang={lang}
                        plots={effectivePlots}
                        prefillObs={prefillObs}
                        prefillSymptomContext={prefillSymptomContext}
                        dataResetNonce={dataResetNonce}
                        onRefreshData={refreshData}
                      />
                    )}

                    {activeTab === 'weather' && (
                      <WeatherAndMaps
                        lang={lang}
                        farms={effectiveFarms}
                        plots={effectivePlots}
                        dataResetNonce={dataResetNonce}
                        onAlertsUpdated={setWeatherAlerts}
                      />
                    )}

                    {activeTab === 'followups' && (
                      <FollowUpsAndKnowledge
                        isActive={activeTab === 'followups'}
                        lang={lang}
                        lowDataMode={lowDataMode}
                        communityConsent={communityConsent}
                        followUps={followUps}
                        pestAlerts={pestAlerts}
                        pestSummary={pestSummary}
                        pestWindowDays={pestWindowDays}
                        pestLoading={pestAlertsLoading}
                        acknowledgedPestIds={acknowledgedPestIds}
                        browserPushEnabled={browserPushEnabled}
                        onChangePestWindowDays={setPestWindowDays}
                        onRefreshPestAlerts={refreshPestAlerts}
                        onEnablePush={handleEnableBrowserPush}
                        onAcknowledgePestAlert={handleAcknowledgePestAlert}
                        onResetAcknowledgedPestAlerts={handleResetAcknowledgedPestAlerts}
                        onChangeLanguage={handleLanguageSelect}
                        onUpdatePreferences={handleUpdatePreferences}
                        onDeleteAllUserData={handleDeleteAllUserData}
                        onRefreshData={refreshData}
                      />
                    )}

                    {activeTab === 'agronomist' && (
                      <AgronomistDashboard
                        lang={lang}
                        dbUser={dbUser}
                        dataResetNonce={dataResetNonce}
                        onRefreshData={refreshData}
                      />
                    )}
                  </Suspense>
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          {/* Clean Footer */}
          <footer className="hidden md:block border-t border-[#E2E4DC] bg-white/75 mt-8 print:hidden">
            <div className="max-w-6xl mx-auto px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#515C54]">
              <div className="flex items-center gap-2.5">
                <span className="font-semibold text-[#14241C]">{t(lang, 'brand')}</span>
              </div>
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => navigateToTab('scan')}
                  className="hover:text-[#14241C] smooth-transition cursor-pointer"
                >
                  {t(lang, 'footerCropScan')}
                </button>
                <button
                  type="button"
                  onClick={() => navigateToTab('farms')}
                  className="hover:text-[#14241C] smooth-transition cursor-pointer"
                >
                  {t(lang, 'footerFarmsPlots')}
                </button>
                <button
                  type="button"
                  onClick={() => navigateToTab('weather')}
                  className="hover:text-[#14241C] smooth-transition cursor-pointer"
                >
                  {t(lang, 'footerWeatherMap')}
                </button>
                <PWAInstallButton language={lang} />
              </div>
            </div>
          </footer>
        </div>

        {/* Investor Summary Modal (Accessible on demand without cluttering farmer screen) */}
        <AnimatePresence>
          {investorModalOpen && (
            <div
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-6 print:hidden"
              role="dialog"
              aria-modal="true"
              aria-labelledby="investor-modal-title"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-[#14241C]/50 backdrop-blur-xs"
                onClick={() => setInvestorModalOpen(false)}
              />
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                className="relative w-full max-w-lg rounded-2xl bg-white border border-[#C1C8C2] shadow-xl p-5 sm:p-6 space-y-4 max-h-[88vh] overflow-y-auto"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#1B4332] uppercase tracking-wide">
                      {t(lang, 'investorEyebrow')}
                    </div>
                    <h2 id="investor-modal-title" className="font-display text-lg font-bold text-[#14241C]">
                      {t(lang, 'investorTitle')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInvestorModalOpen(false)}
                    aria-label={t(lang, 'closeBtn')}
                    className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 rounded-xl flex items-center justify-center text-[#515C54] hover:bg-[#EFF4EE] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3 text-xs sm:text-sm text-[#3F4A42] leading-relaxed">
                  <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 space-y-1">
                    <div className="font-bold text-[#14241C]">{t(lang, 'investorPainTitle')}</div>
                    <p>{t(lang, 'investorPainBody')}</p>
                  </div>

                  <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 space-y-1">
                    <div className="font-bold text-[#14241C]">{t(lang, 'investorMoatTitle')}</div>
                    <p>{t(lang, 'investorMoatBody')}</p>
                  </div>

                  <div className="rounded-xl border border-[#D3E0D4] bg-[#EFF4EE] p-3.5 space-y-1">
                    <div className="font-bold text-[#1B4332]">{t(lang, 'investorPilotTitle')}</div>
                    <p className="text-[#14241C]">{t(lang, 'investorPilotBody')}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDemoFarmEnabled(true);
                      setInvestorModalOpen(false);
                      navigateToTab('overview');
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#14241C] cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{t(lang, 'investorExploreDemoBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvestorModalOpen(false)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#C1C8C2] bg-white text-[#14241C] text-xs font-semibold hover:bg-[#F3F4F0] cursor-pointer"
                  >
                    {t(lang, 'closeBtn')}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Clean Flush Mobile Bottom Navigation Bar (< 768px) — No Oversized Overlapping FAB */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#C1C8C2] px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] print:hidden"
        >
          <div className="max-w-2xl mx-auto grid grid-cols-5 gap-1 items-center">
            {(['overview', 'scan', 'farms', 'weather', 'followups'] as TabKey[]).map((tabKey) => {
              const item = navItems.find((n) => n.key === tabKey)!;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    tabKey === 'scan'
                      ? navigateToTab('scan')
                      : navigateToTab(item.key)
                  }
                  aria-current={active ? 'page' : undefined}
                  className={`relative min-h-[54px] py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold smooth-transition cursor-pointer ${
                    active
                      ? 'bg-[#EFF4EE] text-[#1B4332]'
                      : 'text-[#414943] hover:text-[#1A1C1A]'
                  }`}
                >
                  {item.icon}
                  <span className="leading-tight text-center line-clamp-2 max-w-full px-0.5 break-words">
                    {item.shortLabel}
                  </span>
                  {item.badge ? (
                    <span className="absolute top-1 right-2 font-mono text-[10px] font-bold text-[#9A3412] tabular-nums">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
      </MotionConfig>
    </LanguageProvider>
  );
}
