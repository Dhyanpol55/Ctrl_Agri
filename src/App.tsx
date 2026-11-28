import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Calendar,
  Camera,
  CheckCircle2,
  CloudSun,
  Compass,
  Globe,
  HelpCircle,
  Microscope,
  RefreshCw,
  Sprout,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { apiFetch } from './lib/api.ts';
import { StoreUser } from './server/store.ts';
import { LANGUAGE_CODES, Language, SUPPORTED_LANGUAGES, t } from './shared/translations.ts';
import { PestTrendAnalysisSummary, ProactivePestAlert } from './shared/pestTrendAlerts.ts';
import {
  OfflineObservationItem,
  OfflineScoutingItem,
  getOfflineQueueCount,
  listOfflineObservations,
  listOfflineScouting,
  pruneStaleHttpErrorQueueItems,
  removeOfflineObservation,
  removeOfflineScouting,
  updateOfflineObservationStatus,
} from './lib/offlineQueue.ts';
import { ScanWorkspace } from './components/ScanWorkspace.tsx';
import { FarmsAndTracking } from './components/FarmsAndTracking.tsx';
import { InvestigationAndScouting } from './components/InvestigationAndScouting.tsx';
import { RealtimeWeatherAlert, WeatherAndMaps } from './components/WeatherAndMaps.tsx';
import { FollowUpsAndKnowledge } from './components/FollowUpsAndKnowledge.tsx';
import { AgronomistDashboard } from './components/AgronomistDashboard.tsx';
import { QuickStartTourModal } from './components/QuickStartTourModal.tsx';

type TabKey = 'scan' | 'farms' | 'investigate' | 'weather' | 'followups' | 'agronomist';

const LANG_STORAGE_KEY = 'bloomguard_lang_v1';
const ACK_PEST_STORAGE_KEY = 'bloomguard_ack_pest_alerts_v1';
const SYNC_BATCH_MAX_BYTES = 4 * 1024 * 1024; // 4 MB cap per optimized request
const SYNC_BATCH_MAX_ITEMS = 12; // Group up to 12 small offline observations per request
const AUTO_SYNC_COALESCE_MS = 350;

interface SyncBatchPayload {
  observations: OfflineObservationItem[];
  scoutingSessions: OfflineScoutingItem[];
  estimatedBytes: number;
}

function estimateObservationBytes(item: OfflineObservationItem): number {
  const extraBytes = Array.isArray(item.extraImageUrls)
    ? item.extraImageUrls.reduce((sum, img) => sum + (img?.dataUrl?.length || 0) + 64, 0)
    : 0;
  return (item.imageDataUrl?.length || 0) + (item.notes?.length || 0) + extraBytes + 768;
}

/**
 * Groups multiple small offline observations into the fewest byte- and count-bounded
 * API request batches (first-fit bin packing) to minimize HTTP round-trips.
 */
export function buildSyncBatches(
  obsQueue: OfflineObservationItem[],
  scoutQueue: OfflineScoutingItem[]
): SyncBatchPayload[] {
  const pendingObs = obsQueue.filter((item) => item.syncStatus !== 'completed');
  const pendingScouts = scoutQueue.filter((item) => item.syncStatus !== 'completed');

  const batches: SyncBatchPayload[] = [];
  const sizedObs = pendingObs
    .map((item) => ({ item, bytes: estimateObservationBytes(item) }))
    .sort((a, b) => a.bytes - b.bytes);

  for (const { item, bytes } of sizedObs) {
    let targetBatch = batches.find(
      (b) =>
        b.observations.length < SYNC_BATCH_MAX_ITEMS &&
        (b.observations.length === 0 || b.estimatedBytes + bytes <= SYNC_BATCH_MAX_BYTES)
    );
    if (!targetBatch) {
      targetBatch = { observations: [], scoutingSessions: [], estimatedBytes: 0 };
      batches.push(targetBatch);
    }
    targetBatch.observations.push(item);
    targetBatch.estimatedBytes += bytes;
  }

  if (pendingScouts.length > 0) {
    if (batches.length === 0) {
      batches.push({ observations: [], scoutingSessions: pendingScouts, estimatedBytes: 0 });
    } else {
      batches[0].scoutingSessions = pendingScouts;
    }
  }

  return batches;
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
  return 'en';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('scan');
  const [dbUser, setDbUser] = useState<StoreUser | null>(null);
  const [lang, setLang] = useState<Language>(getInitialLanguage);
  const [lowDataMode, setLowDataMode] = useState<boolean>(false);
  const [communityConsent, setCommunityConsent] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState<boolean>(false);
  const [prefillObs, setPrefillObs] = useState<any | null>(null);
  const [showQuickStartTour, setShowQuickStartTour] = useState<boolean>(false);
  const [cameraLaunchNonce, setCameraLaunchNonce] = useState<number>(0);

  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(0);
  const [autoSyncBusy, setAutoSyncBusy] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string>('');

  const [farms, setFarms] = useState<any[]>([]);
  const [plots, setPlots] = useState<any[]>([]);
  const [plants, setPlants] = useState<any[]>([]);
  const [observations, setObservations] = useState<any[]>([]);
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [weatherAlerts, setWeatherAlerts] = useState<RealtimeWeatherAlert[]>([]);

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
  const autoSyncLockRef = React.useRef<boolean>(false);

  // Clear any legacy outdoor/dark contrast preference
  useEffect(() => {
    try {
      window.localStorage.removeItem('bloomguard_outdoor_mode_v1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Google Maps Demo Key Quota listener
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Online/offline listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Track offline queue count reactively and auto-prune stale HTTP-error items when online
  useEffect(() => {
    const refreshCount = async () => {
      if (isOnline) {
        await pruneStaleHttpErrorQueueItems();
      }
      const count = await getOfflineQueueCount();
      setPendingOfflineCount(count);
    };
    void refreshCount();
    window.addEventListener('bloomguard-queue-updated', refreshCount);
    return () => window.removeEventListener('bloomguard-queue-updated', refreshCount);
  }, [isOnline]);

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
        if (!stored) {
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
      // Non-blocking if temporarily offline
    }
  }, []);

  // Immediately load customer data on mount with zero login friction
  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Background check for initial live frost / high humidity alerts
  useEffect(() => {
    let cancelled = false;
    const fetchInitialAlerts = async (lat: number, lng: number) => {
      try {
        const res = await apiFetch(`/api/v1/weather?lat=${lat}&lng=${lng}`);
        if (!cancelled && Array.isArray(res.realtimeAlerts)) {
          setWeatherAlerts(res.realtimeAlerts);
        }
      } catch {
        // Non-blocking
      }
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => fetchInitialAlerts(Number(pos.coords.latitude.toFixed(4)), Number(pos.coords.longitude.toFixed(4))),
        () => fetchInitialAlerts(15.8497, 74.4977),
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
      );
    } else {
      fetchInitialAlerts(15.8497, 74.4977);
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshPestAlerts = useCallback(async () => {
    if (!isOnline) return;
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
  }, [isOnline, pestWindowDays, browserPushEnabled]);

  useEffect(() => {
    void refreshPestAlerts();
  }, [refreshPestAlerts, observations.length]);

  useEffect(() => {
    if (!isOnline) return;
    const interval = window.setInterval(() => {
      void refreshPestAlerts();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [isOnline, refreshPestAlerts]);

  // Batched Background Offline Queue Sync whenever internet returns
  const runAutoSyncOfflineQueue = useCallback(async () => {
    if (!isOnline || autoSyncLockRef.current) return;
    const [obsQueue, scoutQueue] = await Promise.all([listOfflineObservations(), listOfflineScouting()]);
    const batches = buildSyncBatches(obsQueue, scoutQueue);
    if (batches.length === 0) return;

    autoSyncLockRef.current = true;
    setAutoSyncBusy(true);
    let totalSyncedObs = 0;
    let totalSyncedScouts = 0;

    try {
      for (const batch of batches) {
        if (batch.observations.length > 0) {
          await Promise.all(
            batch.observations.map((item) => updateOfflineObservationStatus(item.clientUuid, 'uploading'))
          );
        }

        const res = await apiFetch('/api/v1/sync', {
          method: 'POST',
          body: JSON.stringify({
            observations: batch.observations,
            scoutingSessions: batch.scoutingSessions,
          }),
        });

        const okObsList = res.syncedObservations || [];
        const failObsList = res.failedObservations || [];
        const okScoutList = res.syncedScouts || [];

        await Promise.all([
          ...okObsList.map((okObs: any) => removeOfflineObservation(okObs.clientUuid)),
          ...failObsList.map((failObs: any) =>
            updateOfflineObservationStatus(failObs.clientUuid, 'failed', failObs.error)
          ),
          ...okScoutList.map((okScout: any) => removeOfflineScouting(okScout.clientUuid)),
        ]);

        totalSyncedObs += okObsList.length;
        totalSyncedScouts += okScoutList.length;
      }

      if (totalSyncedObs > 0 || totalSyncedScouts > 0) {
        setSyncNotice(
          `Network restored — batch-synced ${totalSyncedObs} crop scan(s) and ${totalSyncedScouts} scouting record(s) across ${batches.length} optimized request${batches.length === 1 ? '' : 's'}.`
        );
        void refreshData();
        void refreshPestAlerts();
        if (browserPushEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('BloomGuard Offline Scans Synced', {
              body: `${totalSyncedObs} offline scan(s) have been processed and added to your farm history.`,
            });
          } catch {
            // Ignore restricted notification context
          }
        }
      }
    } catch {
      // Keep remaining items safely in local IndexedDB queue for next retry
    } finally {
      autoSyncLockRef.current = false;
      setAutoSyncBusy(false);
    }
  }, [isOnline, refreshData, refreshPestAlerts, browserPushEnabled]);

  useEffect(() => {
    if (!isOnline || pendingOfflineCount <= 0) return;
    const timer = window.setTimeout(() => {
      void runAutoSyncOfflineQueue();
    }, AUTO_SYNC_COALESCE_MS);
    return () => window.clearTimeout(timer);
  }, [isOnline, pendingOfflineCount, runAutoSyncOfflineQueue]);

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
      // Ignore if offline
    }
  };

  const navItems: Array<{ key: TabKey; label: string; shortLabel: string; icon: React.ReactNode; badge?: number }> = [
    { key: 'scan', label: t(lang, 'tabScan'), shortLabel: 'Scan', icon: <Camera className="w-4 h-4" /> },
    { key: 'farms', label: t(lang, 'tabFarms'), shortLabel: 'Farms', icon: <Sprout className="w-4 h-4" /> },
    { key: 'investigate', label: t(lang, 'tabInvestigate'), shortLabel: 'Drop', icon: <Compass className="w-4 h-4" /> },
    {
      key: 'weather',
      label: t(lang, 'tabWeather'),
      shortLabel: 'Weather',
      icon: <CloudSun className="w-4 h-4" />,
      badge: weatherAlerts.length > 0 ? weatherAlerts.length : undefined,
    },
    {
      key: 'followups',
      label: t(lang, 'tabFollowups'),
      shortLabel: 'Guide',
      icon: <Calendar className="w-4 h-4" />,
      badge: (() => {
        const urgentPestCount = pestAlerts.filter(
          (a) => !acknowledgedPestIds[a.id] && (a.severity === 'pre_critical' || a.severity === 'elevated')
        ).length;
        return urgentPestCount > 0 ? urgentPestCount : undefined;
      })(),
    },
    { key: 'agronomist', label: t(lang, 'tabAgronomist'), shortLabel: 'Expert', icon: <Microscope className="w-4 h-4" /> },
  ];

  return (
    <div
      className={`min-h-screen bg-[#F7F8F5] text-[#13261E] pb-20 md:pb-8 ${lowDataMode ? 'low-data-mode' : ''}`}
    >
      {/* Mandatory Google Maps Demo Key Quota Defense Sticky Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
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

      {/* Clean 3-Zone Top Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Brand Mark */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-[#1B4332] text-white flex items-center justify-center font-bold text-sm">
              BG
            </div>
            <div>
              <div className="font-bold text-sm sm:text-base tracking-tight text-[#13261E] leading-tight">
                {t(lang, 'brand')}
              </div>
              <div className="text-[11px] text-stone-500 hidden md:block">{t(lang, 'tagline')}</div>
            </div>
          </div>

          {/* Zone 2: Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`px-2.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === item.key
                    ? 'bg-[#1B4332] text-white'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-[#13261E]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge ? (
                  <span
                    className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold leading-none tabular-nums ${
                      activeTab === item.key ? 'bg-amber-400 text-[#13261E]' : 'bg-amber-600 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>

          {/* Zone 3: Network/Sync Status + Quick Start Tour + High-Contrast Outdoor Toggle + Language Selector */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {autoSyncBusy ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-950 bg-emerald-50 border border-emerald-300 px-2 py-1.5 rounded-lg">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span className="hidden sm:inline">Syncing</span>
              </span>
            ) : !isOnline ? (
              <button
                type="button"
                onClick={() => setActiveTab('followups')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-950 bg-amber-50 border border-amber-300 px-2 py-1.5 rounded-lg cursor-pointer tabular-nums"
                title="Offline mode — scans saved locally until connectivity returns"
              >
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline{pendingOfflineCount > 0 ? ` (${pendingOfflineCount})` : ''}</span>
              </button>
            ) : pendingOfflineCount > 0 ? (
              <div className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-950 tabular-nums">
                <Wifi className="w-3 h-3 text-emerald-700 shrink-0" />
                <span className="hidden sm:inline">
                  Online · {pendingOfflineCount} pending scan{pendingOfflineCount === 1 ? '' : 's'}
                </span>
                <span className="sm:hidden">{pendingOfflineCount} pending</span>
                <button
                  type="button"
                  onClick={() => void runAutoSyncOfflineQueue()}
                  className="ml-1 px-1.5 py-0.5 rounded bg-[#1B4332] text-white text-[10px] font-semibold hover:bg-[#13261E] cursor-pointer"
                >
                  Sync
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('followups')}
                  className="px-1.5 py-0.5 rounded border border-amber-300 bg-white text-amber-950 text-[10px] font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  Queue
                </button>
              </div>
            ) : (
              <span
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-2 py-1.5 rounded-lg"
                title="Connected to server"
              >
                <Wifi className="w-3 h-3" />
                Online
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowQuickStartTour(true)}
              className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#13261E] hover:bg-stone-50 inline-flex items-center gap-1.5 cursor-pointer"
              title={t(lang, 'quickStartTour')}
            >
              <HelpCircle className="w-4 h-4 text-emerald-800 shrink-0" />
              <span className="hidden xl:inline">{t(lang, 'quickStartTour')}</span>
            </button>

            <div className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-2 min-h-[40px]">
              <Globe className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
              <select
                aria-label="Select application language"
                value={lang}
                onChange={(e) => handleUpdatePreferences({ preferredLanguage: e.target.value as Language })}
                className="bg-transparent text-xs font-semibold text-[#13261E] focus:outline-none cursor-pointer pr-0.5 max-w-[92px] sm:max-w-none"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeLabel} ({l.code.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {syncNotice && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-950 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{syncNotice}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss sync notification"
              onClick={() => setSyncNotice('')}
              className="min-h-[34px] min-w-[34px] rounded-lg border border-emerald-300 bg-white text-emerald-900 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!pestBannerDismissed &&
          (() => {
            const urgentAlert = pestAlerts.find(
              (a) => !acknowledgedPestIds[a.id] && (a.severity === 'pre_critical' || a.severity === 'elevated')
            );
            if (!urgentAlert) return null;
            const isCritical = urgentAlert.severity === 'pre_critical';
            return (
              <div
                className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                  isCritical
                    ? 'border-rose-300 bg-rose-50 text-rose-950'
                    : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-2.5 text-xs sm:text-sm">
                  <BellRing className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-bold">{urgentAlert.title}: </span>
                    <span>{urgentAlert.message}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('followups')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#13261E] cursor-pointer"
                  >
                    Inspect Trend &amp; Actions
                  </button>
                  <button
                    type="button"
                    aria-label="Dismiss pest trend alert banner"
                    onClick={() => setPestBannerDismissed(true)}
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-stone-300 bg-white text-stone-600 hover:text-stone-900 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}

        {activeTab === 'scan' && (
          <ScanWorkspace
            lang={lang}
            lowDataMode={lowDataMode}
            communityConsent={communityConsent}
            isOnline={isOnline}
            plots={plots}
            plants={plants}
            observations={observations}
            pendingOfflineCount={pendingOfflineCount}
            cameraLaunchNonce={cameraLaunchNonce}
            onRefreshData={refreshData}
            onOpenInvestigation={(obs) => {
              setPrefillObs(obs || null);
              setActiveTab('investigate');
            }}
            onOpenWeatherTab={() => setActiveTab('weather')}
            onOpenQueueTab={() => setActiveTab('followups')}
          />
        )}

        {activeTab === 'farms' && (
          <FarmsAndTracking
            lang={lang}
            farms={farms}
            plots={plots}
            plants={plants}
            observations={observations}
            onRefreshData={refreshData}
          />
        )}

        {activeTab === 'investigate' && (
          <InvestigationAndScouting
            lang={lang}
            isOnline={isOnline}
            plots={plots}
            prefillObs={prefillObs}
            onRefreshData={refreshData}
          />
        )}

        {activeTab === 'weather' && (
          <WeatherAndMaps
            lang={lang}
            farms={farms}
            plots={plots}
            onAlertsUpdated={setWeatherAlerts}
          />
        )}

        {activeTab === 'followups' && (
          <FollowUpsAndKnowledge
            lang={lang}
            lowDataMode={lowDataMode}
            communityConsent={communityConsent}
            isOnline={isOnline}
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
            onRefreshData={refreshData}
            onSyncOfflineQueue={runAutoSyncOfflineQueue}
          />
        )}

        {activeTab === 'agronomist' && (
          <AgronomistDashboard dbUser={dbUser} onRefreshData={refreshData} />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar — tightened 1-2 word labels for clean spacing */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-stone-200 px-1 py-1 grid grid-cols-6 gap-0.5">
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setActiveTab(item.key)}
            className={`relative min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              activeTab === item.key ? 'text-[#1B4332] bg-emerald-50' : 'text-stone-600'
            }`}
          >
            {item.icon}
            <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
            {item.badge ? (
              <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-amber-600 text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                {item.badge}
              </span>
            ) : null}
          </button>
        ))}
      </nav>

      <QuickStartTourModal
        open={showQuickStartTour}
        lang={lang}
        onClose={() => setShowQuickStartTour(false)}
        onStartCapture={() => {
          setShowQuickStartTour(false);
          setActiveTab('scan');
          setCameraLaunchNonce((n) => n + 1);
        }}
      />
    </div>
  );
}
