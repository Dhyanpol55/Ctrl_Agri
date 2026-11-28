import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { Language, SUPPORTED_LANGUAGES, t } from '../shared/translations.ts';
import { apiFetch, downloadIcsReminder } from '../lib/api.ts';
import {
  clearAllOfflineQueue,
  listOfflineObservations,
  listOfflineScouting,
  OfflineObservationItem,
  OfflineScoutingItem,
  removeOfflineObservation,
  removeOfflineScouting,
  updateOfflineObservationStatus,
} from '../lib/offlineQueue.ts';
import { PestTrendAnalysisSummary, ProactivePestAlert } from '../shared/pestTrendAlerts.ts';
import { ProactivePestAlertCenter } from './ProactivePestAlertCenter.tsx';

interface FollowUpsAndKnowledgeProps {
  lang: Language;
  lowDataMode: boolean;
  communityConsent: boolean;
  isOnline: boolean;
  followUps: any[];
  pestAlerts: ProactivePestAlert[];
  pestSummary: PestTrendAnalysisSummary | null;
  pestWindowDays: number;
  pestLoading: boolean;
  acknowledgedPestIds: Record<string, boolean>;
  browserPushEnabled: boolean;
  onChangePestWindowDays: (days: number) => void;
  onRefreshPestAlerts: () => Promise<void>;
  onEnablePush: () => Promise<void>;
  onAcknowledgePestAlert: (id: string) => void;
  onResetAcknowledgedPestAlerts: () => void;
  onChangeLanguage: (lang: Language) => void;
  onUpdatePreferences: (updates: { preferredLanguage?: Language; lowDataMode?: boolean; communityConsent?: boolean }) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onSyncOfflineQueue?: () => Promise<void>;
}

export const FollowUpsAndKnowledge: React.FC<FollowUpsAndKnowledgeProps> = ({
  lang,
  lowDataMode,
  communityConsent,
  isOnline,
  followUps,
  pestAlerts,
  pestSummary,
  pestWindowDays,
  pestLoading,
  acknowledgedPestIds,
  browserPushEnabled,
  onChangePestWindowDays,
  onRefreshPestAlerts,
  onEnablePush,
  onAcknowledgePestAlert,
  onResetAcknowledgedPestAlerts,
  onChangeLanguage,
  onUpdatePreferences,
  onRefreshData,
  onSyncOfflineQueue,
}) => {
  const [newTitle, setNewTitle] = useState<string>('Re-check flower cluster after morning watering');
  const [newDue, setNewDue] = useState<string>(new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString().slice(0, 10));
  const [notice, setNotice] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Knowledge base state
  const [articles, setArticles] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('tomato blossom drop temperature ICAR');
  const [searchResult, setSearchResult] = useState<{ summary: string; sources: any[]; modelUsed: string } | null>(null);
  const [searchBusy, setSearchBusy] = useState<boolean>(false);

  // Offline Sync Queue state
  const [queuedObs, setQueuedObs] = useState<OfflineObservationItem[]>([]);
  const [queuedScouts, setQueuedScouts] = useState<OfflineScoutingItem[]>([]);
  const [syncBusy, setSyncBusy] = useState<boolean>(false);
  const [syncReport, setSyncReport] = useState<string>('');

  const loadOfflineQueue = async () => {
    const [obs, scouts] = await Promise.all([listOfflineObservations(), listOfflineScouting()]);
    setQueuedObs(obs);
    setQueuedScouts(scouts);
  };

  useEffect(() => {
    void loadOfflineQueue();
    const onQueueUpdated = () => {
      void loadOfflineQueue();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('bloomguard-queue-updated', onQueueUpdated);
    }
    apiFetch('/api/v1/knowledge-base')
      .then((d) => setArticles(d.articles || []))
      .catch(() => {});
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('bloomguard-queue-updated', onQueueUpdated);
      }
    };
  }, []);

  const handleCreateFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNotice('');
    try {
      await apiFetch('/api/v1/follow-ups', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle, dueDate: newDue, reminderType: 'reinspect_cluster' }),
      });
      await onRefreshData();
      setNotice('Follow-up reminder saved.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to add follow-up.');
    }
  };

  const handleOutcomeUpdate = async (id: number, outcome: string, actionTaken: string) => {
    try {
      await apiFetch(`/api/v1/follow-ups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ outcome, actionTaken, completed: outcome !== 'unknown' }),
      });
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update outcome.');
    }
  };

  const handleKnowledgeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchBusy(true);
    setErrorMsg('');
    try {
      const res = await apiFetch('/api/v1/knowledge-base/search', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery }),
      });
      setSearchResult(res);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Search grounding error.');
    } finally {
      setSearchBusy(false);
    }
  };

  const handleSyncQueueNow = async () => {
    if (!isOnline) {
      setSyncReport('Still offline. Connect to the internet to upload queued observations.');
      return;
    }
    setSyncBusy(true);
    setSyncReport('');
    try {
      if (onSyncOfflineQueue) {
        await onSyncOfflineQueue();
        await loadOfflineQueue();
        setSyncReport('Batch sync complete. Remaining failed items (if any) stay safely in the local queue.');
        return;
      }

      await Promise.all(queuedObs.map((item) => updateOfflineObservationStatus(item.clientUuid, 'uploading')));
      await loadOfflineQueue();

      const res = await apiFetch('/api/v1/sync', {
        method: 'POST',
        body: JSON.stringify({ observations: queuedObs, scoutingSessions: queuedScouts }),
      });

      await Promise.all([
        ...(res.syncedObservations || []).map((okObs: any) => removeOfflineObservation(okObs.clientUuid)),
        ...(res.failedObservations || []).map((failObs: any) =>
          updateOfflineObservationStatus(failObs.clientUuid, 'failed', failObs.error)
        ),
        ...(res.syncedScouts || []).map((okScout: any) => removeOfflineScouting(okScout.clientUuid)),
      ]);

      await loadOfflineQueue();
      await onRefreshData();
      setSyncReport(
        `Sync complete: ${(res.syncedObservations || []).length} observation(s) and ${(res.syncedScouts || []).length} scouting session(s) uploaded cleanly.`
      );
    } catch (err: any) {
      setSyncReport(`Sync paused: ${err?.message}`);
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 0. Automated Historical Pest Trend Notification Center */}
      <ProactivePestAlertCenter
        alerts={pestAlerts}
        summary={pestSummary}
        windowDays={pestWindowDays}
        loading={pestLoading}
        acknowledgedIds={acknowledgedPestIds}
        browserPushEnabled={browserPushEnabled}
        onChangeWindowDays={onChangePestWindowDays}
        onRefreshAlerts={onRefreshPestAlerts}
        onEnablePush={onEnablePush}
        onAcknowledgeAlert={onAcknowledgePestAlert}
        onResetAcknowledged={onResetAcknowledgedPestAlerts}
        onRefreshFollowUps={onRefreshData}
      />

      {/* 1. Offline Sync Centre & Accessibility / Language Settings */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#13261E]">Offline Queue & Sync</h3>
              <p className="text-xs text-stone-500">
                Photos saved offline stay safe on your device until internet returns.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {(queuedObs.length > 0 || queuedScouts.length > 0) && (
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={async () => {
                    await clearAllOfflineQueue();
                    await loadOfflineQueue();
                    setSyncReport('Cleared local pending queue.');
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={syncBusy || (queuedObs.length === 0 && queuedScouts.length === 0)}
                onClick={handleSyncQueueNow}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                Sync Now ({queuedObs.length + queuedScouts.length})
              </button>
            </div>
          </div>

          {!isOnline && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'offlineNotice')}</span>
            </div>
          )}

          {syncReport && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">{syncReport}</div>
          )}

          {queuedObs.length === 0 && queuedScouts.length === 0 ? (
            <p className="text-xs text-stone-500">All local captures and scouting records are synced.</p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {queuedObs.map((o) => (
                <div key={o.clientUuid} className="rounded-xl border border-stone-200 p-2.5 text-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#13261E]">{o.crop} capture</div>
                    <div className="font-mono text-[11px] text-stone-500">{o.capturedAt.slice(0, 16)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase text-amber-900">{o.syncStatus.replace(/_/g, ' ')}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await removeOfflineObservation(o.clientUuid);
                        await loadOfflineQueue();
                      }}
                      className="text-[11px] text-rose-700 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {queuedScouts.map((s) => (
                <div key={s.clientUuid} className="rounded-xl border border-stone-200 p-2.5 text-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#13261E]">{s.crop} 5-plant scouting</div>
                    <div className="font-mono text-[11px] text-stone-500">{s.capturedAt.slice(0, 16)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase text-amber-900">{s.syncStatus.replace(/_/g, ' ')}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await removeOfflineScouting(s.clientUuid);
                        await loadOfflineQueue();
                      }}
                      className="text-[11px] text-rose-700 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Settings */}
        <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-emerald-800" />
            <h3 className="text-base font-bold text-[#13261E]">Language, Data & Privacy Settings</h3>
          </div>
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 p-3">
              <div>
                <div className="font-semibold text-[#13261E]">App Language (English Default)</div>
                <div className="text-stone-500">Choose any supported regional or international language.</div>
              </div>
              <select
                value={lang}
                onChange={(e) => {
                  const chosen = e.target.value as Language;
                  onChangeLanguage(chosen);
                  onUpdatePreferences({ preferredLanguage: chosen });
                }}
                className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-[#13261E]"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeLabel} — {l.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-stone-200 p-3 cursor-pointer">
              <div>
                <div className="font-semibold text-[#13261E]">{t(lang, 'lowDataMode')}</div>
                <div className="text-stone-500">Compresses uploaded photos (&lt;=180 KB) for rural mobile networks.</div>
              </div>
              <input
                type="checkbox"
                checked={lowDataMode}
                onChange={(e) => onUpdatePreferences({ lowDataMode: e.target.checked })}
                className="rounded border-stone-300 text-emerald-800"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-stone-200 p-3 cursor-pointer">
              <div>
                <div className="font-semibold text-[#13261E]">Share Anonymous Local Symptom Trends</div>
                <div className="text-stone-500">Helps warn neighbouring farms at village level (&gt;= 3 farms required).</div>
              </div>
              <input
                type="checkbox"
                checked={communityConsent}
                onChange={(e) => onUpdatePreferences({ communityConsent: e.target.checked })}
                className="rounded border-stone-300 text-emerald-800"
              />
            </label>
          </div>
        </div>
      </section>

      {/* 2. Follow-Up Calendar & Outcome Log (No Google Sign-In needed; one-click .ics export) */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Calendar className="w-5 h-5 text-emerald-800" />
          <div>
            <h3 className="text-lg font-bold text-[#13261E]">Follow-Up Reminders & Recovery Log</h3>
            <p className="text-xs text-stone-500">
              Track whether flowers recovered or dropped, and download a universal calendar reminder (.ics) for your phone.
            </p>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>{notice}</span>
          </div>
        )}
        {errorMsg && <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">{errorMsg}</div>}

        <form onSubmit={handleCreateFollowUp} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            required
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="sm:col-span-2 min-h-[42px] rounded-xl border border-stone-300 px-3 text-sm"
          />
          <input
            required
            type="date"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
            className="min-h-[42px] rounded-xl border border-stone-300 px-3 text-sm font-mono"
          />
          <button type="submit" className="min-h-[42px] rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer">
            Add Reminder
          </button>
        </form>

        <div className="space-y-3">
          {followUps.map((fu) => (
            <div key={fu.id} className="rounded-xl border border-stone-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-sm text-[#13261E]">{fu.title}</div>
                <div className="text-xs text-stone-500 font-mono">
                  Due: {fu.dueDate} · Outcome: <span className="uppercase font-semibold text-stone-800">{fu.outcome}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={fu.outcome}
                  onChange={(e) => handleOutcomeUpdate(fu.id, e.target.value, fu.actionTaken || 'Field re-inspection logged')}
                  className="min-h-[38px] rounded-lg border border-stone-300 bg-white px-2.5 text-xs"
                >
                  <option value="unknown">Outcome: Pending / Unknown</option>
                  <option value="improved">Improved</option>
                  <option value="unchanged">Unchanged</option>
                  <option value="worsened">Worsened</option>
                  <option value="flower_dropped">Flower dropped</option>
                  <option value="recovered">Recovered</option>
                </select>
                <button
                  type="button"
                  onClick={() => downloadIcsReminder({ title: fu.title, notes: fu.notes, dueDate: fu.dueDate })}
                  className="min-h-[38px] px-3 rounded-lg border border-stone-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-stone-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save to Phone Calendar (.ics)
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Agricultural Knowledge Centre + Search Grounding */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-emerald-800" />
          <h3 className="text-lg font-bold text-[#13261E]">Agricultural Knowledge Centre (ICAR / UAS / KVK)</h3>
        </div>

        <form onSubmit={handleKnowledgeSearch} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ICAR / KVK horticulture references..."
            className="flex-1 min-w-[240px] min-h-[42px] rounded-xl border border-stone-300 px-3 text-sm"
          />
          <button
            type="submit"
            disabled={searchBusy}
            className="min-h-[42px] px-4 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Search className="w-4 h-4" />
            {searchBusy ? 'Searching...' : 'Search Verified Sources'}
          </button>
        </form>

        {searchResult && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2 text-xs">
            <div className="font-mono text-[11px] text-emerald-900">Verified Agricultural Web Sources</div>
            <p className="text-stone-800 whitespace-pre-wrap">{searchResult.summary}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {(searchResult.sources || []).map((s: any, idx: number) => (
                <a
                  key={idx}
                  href={s.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-900 underline"
                >
                  {s.title} <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((art) => (
            <div key={art.id} className="rounded-xl border border-stone-200 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h4 className="font-bold text-sm text-[#13261E]">{art.title}</h4>
                <span
                  className={`text-[10px] font-mono uppercase shrink-0 px-2 py-0.5 rounded ${
                    art.reviewStatus === 'reviewed' ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
                  }`}
                >
                  {art.reviewStatus === 'reviewed' ? 'Reviewed' : 'Unreviewed Draft'}
                </span>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">{art.description}</p>
              <div className="text-[11px] text-stone-500 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-100">
                <span>
                  {art.institution} · {art.regionApplicability} · {art.publicationDate}
                </span>
                <a href={art.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-800 underline">
                  Source
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
