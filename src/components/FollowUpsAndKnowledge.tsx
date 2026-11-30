import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  Pause,
  Play,
  Search,
  Settings,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  buildLocalizedFindingsAnnouncement,
  getFindingsSpeechLabels,
  Language,
  SPEECH_LOCALE_MAP,
  SUPPORTED_LANGUAGES,
  t,
} from '../shared/translations.ts';
import { apiFetch, deleteMyData, downloadIcsReminder } from '../lib/api.ts';
import { PestTrendAnalysisSummary, ProactivePestAlert } from '../shared/pestTrendAlerts.ts';
import { ProactivePestAlertCenter } from './ProactivePestAlertCenter.tsx';

interface FollowUpsAndKnowledgeProps {
  isActive?: boolean;
  lang: Language;
  lowDataMode: boolean;
  communityConsent: boolean;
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
}

export const FollowUpsAndKnowledge: React.FC<FollowUpsAndKnowledgeProps> = ({
  isActive = true,
  lang,
  lowDataMode,
  communityConsent,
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
  const [confirmDeleteAll, setConfirmDeleteAll] = useState<boolean>(false);
  const [deletingAll, setDeletingAll] = useState<boolean>(false);

  // Web Speech API state for announcing findings in user's selected language
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [speechError, setSpeechError] = useState<string>('');
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechSupported =
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const pauseAndResetSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        if (window.speechSynthesis.speaking) {
          window.speechSynthesis.pause();
        }
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser Web Speech cleanup errors
      }
    }
    utteranceRef.current = null;
    setSpeechState('idle');
    setActiveSpeechId(null);
  }, []);

  // Pause and reset speech when switching away from tab or unmounting
  useEffect(() => {
    if (!isActive) {
      pauseAndResetSpeech();
    }
  }, [isActive, pauseAndResetSpeech]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        pauseAndResetSpeech();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      pauseAndResetSpeech();
    };
  }, [pauseAndResetSpeech]);

  // Pause and reset speech whenever the selected language changes
  useEffect(() => {
    pauseAndResetSpeech();
  }, [lang, pauseAndResetSpeech]);

  const handleSpeakText = useCallback(
    (speechId: string, text: string) => {
      setSpeechError('');
      if (!speechSupported) {
        setSpeechError('Web Speech API is unavailable in this browser.');
        return;
      }

      if (activeSpeechId === speechId && speechState === 'playing') {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause();
          setSpeechState('paused');
          return;
        }
      }

      if (activeSpeechId === speechId && speechState === 'paused') {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          setSpeechState('playing');
          return;
        }
      }

      const cleanText = text.trim();
      if (!cleanText) return;

      pauseAndResetSpeech();

      const utterance = new SpeechSynthesisUtterance(cleanText);
      const locale = SPEECH_LOCALE_MAP[lang] || 'en-IN';
      utterance.lang = locale;
      utterance.rate = 0.96;

      const voices = window.speechSynthesis.getVoices?.() || [];
      const matchingVoice =
        voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
      if (matchingVoice) {
        utterance.voice = matchingVoice;
      }

      utterance.onend = () => {
        if (utteranceRef.current === utterance) {
          utteranceRef.current = null;
          setSpeechState('idle');
          setActiveSpeechId(null);
        }
      };
      utterance.onerror = () => {
        if (utteranceRef.current === utterance) {
          utteranceRef.current = null;
          setSpeechState('idle');
          setActiveSpeechId(null);
        }
      };

      utteranceRef.current = utterance;
      setActiveSpeechId(speechId);
      setSpeechState('playing');
      window.speechSynthesis.speak(utterance);
    },
    [activeSpeechId, lang, pauseAndResetSpeech, speechState, speechSupported]
  );

  useEffect(() => {
    apiFetch('/api/v1/knowledge-base')
      .then((d) => setArticles(d.articles || []))
      .catch(() => {});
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

  const speechLabels = getFindingsSpeechLabels(lang);
  const pendingFollowUpsCount = followUps.filter((f) => !f.completed).length;
  const activeAlertsForSpeech = pestAlerts.filter((a) => !acknowledgedPestIds[a.id]);
  const findingsSpeechText = buildLocalizedFindingsAnnouncement({
    lang,
    alerts: activeAlertsForSpeech,
    pendingFollowUpsCount,
    searchSummary: searchResult?.summary,
  });

  return (
    <div className="space-y-6">
      {/* Voice Findings Summary Bar (Web Speech API in selected language) */}
      <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <Volume2 className="w-4 h-4 text-emerald-800 shrink-0" />
          <div>
            <div className="font-bold text-[#13261E]">
              {speechLabels.btnSpeak} ({SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || lang.toUpperCase()})
            </div>
            <div className="text-stone-500">
              Web Speech API readout of pest trend findings, reminders, and verified search guidance.
            </div>
            {speechError && <div className="text-rose-700 font-semibold mt-0.5">{speechError}</div>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!speechSupported}
            aria-pressed={activeSpeechId === 'findings-summary' && speechState === 'playing'}
            onClick={() => handleSpeakText('findings-summary', findingsSpeechText)}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              activeSpeechId === 'findings-summary' && speechState === 'playing'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                : activeSpeechId === 'findings-summary' && speechState === 'paused'
                  ? 'border-amber-500 bg-amber-50 text-amber-950'
                  : 'border-stone-300 bg-white text-[#13261E] hover:bg-stone-50'
            }`}
          >
            {activeSpeechId === 'findings-summary' && speechState === 'playing' ? (
              <Pause className="w-3.5 h-3.5 text-emerald-700" />
            ) : activeSpeechId === 'findings-summary' && speechState === 'paused' ? (
              <Play className="w-3.5 h-3.5 text-amber-700" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-emerald-700" />
            )}
            <span>
              {activeSpeechId === 'findings-summary' && speechState === 'playing'
                ? speechLabels.btnPause
                : activeSpeechId === 'findings-summary' && speechState === 'paused'
                  ? speechLabels.btnResume
                  : speechLabels.btnSpeak}
            </span>
          </button>
          {speechState !== 'idle' && (
            <button
              type="button"
              onClick={pauseAndResetSpeech}
              title={speechLabels.btnStop}
              aria-label={speechLabels.btnStop}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 inline-flex items-center justify-center cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
            </button>
          )}
        </div>
      </div>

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

      {/* 1. Accessibility, Language & Privacy Settings */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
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

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/40 p-3">
              <div>
                <div className="font-semibold text-rose-950">Delete My Account &amp; Field Data</div>
                <div className="text-stone-600">
                  Permanently removes your farms, plots, scans, follow-ups, and sensor logs from this server.
                </div>
              </div>
              {!confirmDeleteAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="min-h-[40px] px-3.5 rounded-lg border border-rose-300 bg-white text-rose-900 font-semibold inline-flex items-center gap-1.5 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete My Data
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deletingAll}
                    onClick={async () => {
                      setDeletingAll(true);
                      setErrorMsg('');
                      try {
                        await deleteMyData();
                        setConfirmDeleteAll(false);
                        setNotice('All your farms, plots, observations, and reminders were deleted.');
                        await onRefreshData();
                      } catch (err: any) {
                        setErrorMsg(err?.message || 'Could not delete your data.');
                      } finally {
                        setDeletingAll(false);
                      }
                    }}
                    className="min-h-[40px] px-3.5 rounded-lg bg-rose-700 text-white font-semibold hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                  >
                    {deletingAll ? 'Deleting...' : 'Confirm Permanent Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(false)}
                    className="min-h-[40px] px-3 rounded-lg border border-stone-300 bg-white font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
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
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-[11px] text-emerald-900">Verified Agricultural Web Sources</div>
              <button
                type="button"
                disabled={!speechSupported}
                onClick={() =>
                  handleSpeakText(
                    'search-finding',
                    `${speechLabels.searchPrefix} ${searchResult.summary}`
                  )
                }
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-emerald-950 font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-emerald-50"
              >
                {activeSpeechId === 'search-finding' && speechState === 'playing' ? (
                  <Pause className="w-3 h-3" />
                ) : activeSpeechId === 'search-finding' && speechState === 'paused' ? (
                  <Play className="w-3 h-3" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
                <span>
                  {activeSpeechId === 'search-finding' && speechState === 'playing'
                    ? speechLabels.btnPause
                    : activeSpeechId === 'search-finding' && speechState === 'paused'
                      ? speechLabels.btnResume
                      : speechLabels.btnSpeak}
                </span>
              </button>
            </div>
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
          {articles.map((art) => {
            const artSpeechId = `article-${art.id}`;
            const isPlayingArt = activeSpeechId === artSpeechId && speechState === 'playing';
            const isPausedArt = activeSpeechId === artSpeechId && speechState === 'paused';
            return (
              <div key={art.id} className="rounded-xl border border-stone-200 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-bold text-sm text-[#13261E]">{art.title}</h4>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!speechSupported}
                      onClick={() =>
                        handleSpeakText(
                          artSpeechId,
                          `${speechLabels.articlePrefix} ${art.title}. ${art.description || ''}`
                        )
                      }
                      aria-label={`Read ${art.title}`}
                      className="min-h-[30px] px-2 py-1 rounded-md border border-stone-300 bg-white text-[11px] font-semibold text-[#13261E] inline-flex items-center gap-1 hover:bg-stone-50 cursor-pointer"
                    >
                      {isPlayingArt ? (
                        <Pause className="w-3 h-3 text-emerald-700" />
                      ) : isPausedArt ? (
                        <Play className="w-3 h-3 text-amber-700" />
                      ) : (
                        <Volume2 className="w-3 h-3 text-emerald-700" />
                      )}
                      <span>
                        {isPlayingArt
                          ? speechLabels.btnPause
                          : isPausedArt
                            ? speechLabels.btnResume
                            : 'Listen'}
                      </span>
                    </button>
                    <span
                      className={`text-[10px] font-mono uppercase shrink-0 px-2 py-0.5 rounded ${
                        art.reviewStatus === 'reviewed' ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
                      }`}
                    >
                      {art.reviewStatus === 'reviewed' ? 'Reviewed' : 'Unreviewed Draft'}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">{art.description}</p>
                {art.reviewStatus !== 'reviewed' && (
                  <div className="text-[11px] text-amber-900 bg-amber-50/80 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Unreviewed Reference Draft — verify with your local KVK specialist before field application.
                  </div>
                )}
                <div className="text-[11px] text-stone-500 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-100">
                  <span>
                    {art.institution} · {art.regionApplicability} · {art.publicationDate}
                  </span>
                  <a href={art.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-800 underline">
                    Source
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
