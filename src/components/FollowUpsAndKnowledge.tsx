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
  type Language,
  SPEECH_LOCALE_MAP,
  SUPPORTED_LANGUAGES,
  t,
} from '../shared/translations.ts';
import { apiFetch, deleteAllFollowUps, deleteFollowUp, deleteMyData, downloadIcsReminder, safeExternalUrl } from '../lib/api.ts';
import { getVoicesAsync, pickBestVoice, speakTextInLanguage, type SpeechController } from '../lib/speechClient.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';
import { type PestTrendAnalysisSummary, type ProactivePestAlert } from '../shared/pestTrendAlerts.ts';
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
  onDeleteAllUserData?: () => Promise<void>;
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
  onDeleteAllUserData,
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

  // Multilingual voice readout (server TTS WAV + async Web Speech API with dynamic voice detection)
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [speechError, setSpeechError] = useState<string>('');
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const playbackRef = useRef<SpeechController | null>(null);
  const speechSessionRef = useRef<number>(0);
  const speechSupported = true;
  const detectedVoice = pickBestVoice(availableVoices, lang) || null;

  // Dynamically detect browser voices as they load or change
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
    let active = true;
    const syncVoices = () => {
      if (!active) return;
      const list = window.speechSynthesis.getVoices?.() || [];
      if (list.length > 0) {
        setAvailableVoices(list);
      }
    };
    syncVoices();
    void getVoicesAsync(600).then((list) => {
      if (active && list.length > 0) {
        setAvailableVoices(list);
      }
    });
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    } catch {
      // Ignore unsupported listener
    }
    return () => {
      active = false;
      try {
        window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [lang]);

  const pauseAndResetSpeech = useCallback(() => {
    speechSessionRef.current += 1;
    playbackRef.current?.stop();
    playbackRef.current = null;
    if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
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

      if (activeSpeechId === speechId && speechState === 'playing') {
        playbackRef.current?.pause();
        setSpeechState('paused');
        return;
      }

      if (activeSpeechId === speechId && speechState === 'paused') {
        void playbackRef.current?.resume();
        setSpeechState('playing');
        return;
      }

      const cleanText = text.trim();
      if (!cleanText) return;

      pauseAndResetSpeech();
      const sessionId = speechSessionRef.current;
      setActiveSpeechId(speechId);
      setSpeechState('playing');

      const latestVoices =
        availableVoices.length > 0
          ? availableVoices
          : typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined'
            ? window.speechSynthesis.getVoices?.() || []
            : [];
      const activeVoice = pickBestVoice(latestVoices, lang) || detectedVoice;

      void speakTextInLanguage({
        text: cleanText,
        language: lang,
        preferredVoice: activeVoice,
        isCancelled: () => speechSessionRef.current !== sessionId,
        onPlaying: (ctrl) => {
          if (speechSessionRef.current !== sessionId) {
            ctrl.stop();
            return;
          }
          playbackRef.current = ctrl;
          setSpeechState('playing');
        },
        onEnded: () => {
          if (speechSessionRef.current !== sessionId) return;
          playbackRef.current = null;
          setSpeechState('idle');
          setActiveSpeechId(null);
        },
      }).catch((err: unknown) => {
        if (speechSessionRef.current !== sessionId) return;
        playbackRef.current = null;
        setSpeechState('idle');
        setActiveSpeechId(null);
        setSpeechError(err instanceof Error ? err.message : 'Unable to play speech.');
      });
    },
    [activeSpeechId, availableVoices, detectedVoice, lang, pauseAndResetSpeech, speechState]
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

  const [deletedFollowUpIds, setDeletedFollowUpIds] = useState<number[]>([]);
  const [deletingFollowUpId, setDeletingFollowUpId] = useState<number | null>(null);
  const [confirmDeleteAllFollowUps, setConfirmDeleteAllFollowUps] = useState<boolean>(false);
  const [deletingAllFollowUps, setDeletingAllFollowUps] = useState<boolean>(false);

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

  const handleDeleteFollowUp = async (id: number) => {
    setDeletingFollowUpId(id);
    setErrorMsg('');
    setNotice('');
    setDeletedFollowUpIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    try {
      await deleteFollowUp(id);
      setNotice('Task deleted.');
      await onRefreshData();
    } catch (err: any) {
      setDeletedFollowUpIds((prev) => prev.filter((item) => item !== id));
      setErrorMsg(err?.message || 'Could not delete task.');
    } finally {
      setDeletingFollowUpId(null);
    }
  };

  const handleDeleteAllFollowUps = async () => {
    setDeletingAllFollowUps(true);
    setErrorMsg('');
    setNotice('');
    try {
      await deleteAllFollowUps();
      setDeletedFollowUpIds([]);
      setConfirmDeleteAllFollowUps(false);
      setNotice('All follow-up reminders deleted.');
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete all reminders.');
    } finally {
      setDeletingAllFollowUps(false);
    }
  };

  const visibleFollowUps = followUps
    .filter((fu) => !deletedFollowUpIds.includes(fu.id))
    .slice(0, 5);

  const handleKnowledgeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchBusy(true);
    setErrorMsg('');
    try {
      const res = await apiFetch('/api/v1/knowledge-base/search', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery, language: lang }),
      });
      setSearchResult(res);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Search grounding error.');
    } finally {
      setSearchBusy(false);
    }
  };

  const [
    trSearchSummary,
    trNotice,
    trErrorMsg,
    trSpeechErr,
    trArt0Title,
    trArt0Desc,
    trArt1Title,
    trArt1Desc,
    trArt2Title,
    trArt2Desc,
    trArt3Title,
    trArt3Desc,
    trDraftNote,
  ] = useTranslatedTexts(
    [
      searchResult?.summary,
      notice,
      errorMsg,
      speechError,
      articles[0]?.title,
      articles[0]?.description,
      articles[1]?.title,
      articles[1]?.description,
      articles[2]?.title,
      articles[2]?.description,
      articles[3]?.title,
      articles[3]?.description,
      'Unreviewed Reference Draft — verify with your local KVK specialist before field application.',
    ],
    lang
  );
  const trArticles = [
    { title: trArt0Title, desc: trArt0Desc },
    { title: trArt1Title, desc: trArt1Desc },
    { title: trArt2Title, desc: trArt2Desc },
    { title: trArt3Title, desc: trArt3Desc },
  ];

  const speechLabels = getFindingsSpeechLabels(lang);
  const pendingFollowUpsCount = followUps.filter((f) => !f.completed).length;
  const activeAlertsForSpeech = pestAlerts.filter((a) => !acknowledgedPestIds[a.id]);
  const findingsSpeechText = buildLocalizedFindingsAnnouncement({
    lang,
    alerts: activeAlertsForSpeech,
    pendingFollowUpsCount,
    searchSummary: trSearchSummary || searchResult?.summary,
  });

  return (
    <div className="space-y-6">
      {/* Voice Findings Summary Bar (Web Speech API in selected language) */}
      <div className="rounded-2xl border border-[#E4E6DF] bg-white px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 text-xs">
          <Volume2 className="w-4 h-4 text-[#1B4332] shrink-0" />
          <div>
            <div className="font-bold text-[#13261E]">
              {speechLabels.btnSpeak} ({SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || lang.toUpperCase()})
            </div>
            <div className="text-stone-600">
              {t(lang, 'pestAlertsTitle')} · {t(lang, 'followUpsTitle')} ·{' '}
              <span className="font-mono text-[11px] text-emerald-900">
                {detectedVoice
                  ? `${detectedVoice.name} (${detectedVoice.lang})`
                  : `${SPEECH_LOCALE_MAP[lang] || lang}`}
              </span>
            </div>
            {speechError && <div className="text-rose-700 font-semibold mt-0.5">{trSpeechErr || speechError}</div>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!speechSupported}
            aria-pressed={activeSpeechId === 'findings-summary' && speechState === 'playing'}
            onClick={() => handleSpeakText('findings-summary', findingsSpeechText)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 smooth-transition disabled:opacity-50 ${
              activeSpeechId === 'findings-summary' && speechState === 'playing'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                : activeSpeechId === 'findings-summary' && speechState === 'paused'
                  ? 'border-amber-500 bg-amber-50 text-amber-950'
                  : 'border-[#D8DBD2] bg-white text-[#13261E] hover:bg-stone-50'
            }`}
          >
            {activeSpeechId === 'findings-summary' && speechState === 'playing' ? (
              <Pause className="w-4 h-4 text-emerald-700" />
            ) : activeSpeechId === 'findings-summary' && speechState === 'paused' ? (
              <Play className="w-4 h-4 text-amber-700" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-700" />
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
              className="min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-xl border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 inline-flex items-center justify-center cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          )}
        </div>
      </div>

      <ProactivePestAlertCenter
        lang={lang}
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
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex items-center gap-2">
          <Settings className="w-4 h-4 text-[#1B4332]" />
          <h3 className="text-base font-bold text-[#13261E]">{t(lang, 'langSettingsTitle')}</h3>
        </div>
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5">
              <div>
                <div className="font-semibold text-[#13261E]">{t(lang, 'appLangLabel')}</div>
                <div className="text-stone-600">{t(lang, 'appLangSub')}</div>
              </div>
              <select
                value={lang}
                onChange={(e) => {
                  const chosen = e.target.value as Language;
                  onChangeLanguage(chosen);
                  onUpdatePreferences({ preferredLanguage: chosen });
                }}
                className="min-h-[40px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs font-semibold text-[#13261E]"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeLabel} — {l.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5 cursor-pointer">
              <div>
                <div className="font-semibold text-[#13261E]">{t(lang, 'lowDataMode')}</div>
                <div className="text-stone-600">{t(lang, 'lowDataSub')}</div>
              </div>
              <input
                type="checkbox"
                checked={lowDataMode}
                onChange={(e) => onUpdatePreferences({ lowDataMode: e.target.checked })}
                className="rounded border-[#D8DBD2] text-[#1B4332]"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5 cursor-pointer">
              <div>
                <div className="font-semibold text-[#13261E]">{t(lang, 'communityShareTitle')}</div>
                <div className="text-stone-600">{t(lang, 'communityShareSub')}</div>
              </div>
              <input
                type="checkbox"
                checked={communityConsent}
                onChange={(e) => onUpdatePreferences({ communityConsent: e.target.checked })}
                className="rounded border-[#D8DBD2] text-[#1B4332]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/40 p-3.5">
              <div>
                <div className="font-semibold text-rose-950">{t(lang, 'deleteMyAccountTitle')}</div>
                <div className="text-stone-600">
                  {t(lang, 'deleteMyAccountSub')}
                </div>
              </div>
              {!confirmDeleteAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-rose-300 bg-white text-rose-900 font-semibold inline-flex items-center gap-1.5 hover:bg-rose-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t(lang, 'deleteMyDataBtn')}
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
                        if (onDeleteAllUserData) {
                          await onDeleteAllUserData();
                        } else {
                          await deleteMyData();
                          await onRefreshData();
                        }
                        setDeletedFollowUpIds([]);
                        setSearchResult(null);
                        setConfirmDeleteAll(false);
                        setNotice('All your farms, plots, scans, investigations, reminders, and offline cache were deleted.');
                      } catch (err: any) {
                        setErrorMsg(err?.message || 'Could not delete your data.');
                      } finally {
                        setDeletingAll(false);
                      }
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-rose-700 text-white font-semibold hover:bg-rose-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {deletingAll ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(false)}
                    className="min-h-[40px] px-3 rounded-xl border border-[#D8DBD2] bg-white font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {t(lang, 'cancelBtn')}
                  </button>
                </div>
              )}
            </div>
          </div>
      </section>

      {/* 2. Follow-Up Calendar & Outcome Log (stores max 5 recent tasks) */}
      <section className="card-surface rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#1B4332] shrink-0" />
            <div>
              <h1 className="text-lg font-bold text-[#13261E]">{t(lang, 'followUpsTitle')}</h1>
              <p className="text-xs text-stone-600">
                {t(lang, 'followUpsSub')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono tabular-nums text-stone-600">
              {visibleFollowUps.length}/5 {t(lang, 'savedCount')}
            </span>
            {visibleFollowUps.length > 0 && (
              confirmDeleteAllFollowUps ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deletingAllFollowUps}
                    onClick={() => void handleDeleteAllFollowUps()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                  >
                    {deletingAllFollowUps ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAllFollowUps(false)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold cursor-pointer"
                  >
                    {t(lang, 'cancelBtn')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAllFollowUps(true)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-rose-200 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All</span>
                </button>
              )
            )}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1B4332]" />
            <span>{trNotice || notice}</span>
          </div>
        )}
        {errorMsg && <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">{trErrorMsg || errorMsg}</div>}

        <form onSubmit={handleCreateFollowUp} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            required
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="sm:col-span-2 min-h-[44px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
          />
          <input
            required
            type="date"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm font-mono"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#1B4332] text-white text-sm font-semibold hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap"
          >
            {t(lang, 'addReminderBtn')}
          </button>
        </form>

        <div className="space-y-3">
          {visibleFollowUps.length === 0 ? (
            <div className="rounded-xl border border-[#EFEFEF] bg-[#FAFAF7] p-4 text-xs text-stone-600">
              {t(lang, 'followUpsSub')}
            </div>
          ) : (
            visibleFollowUps.map((fu) => (
              <div key={fu.id} className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="font-bold text-sm text-[#13261E] break-words">{fu.title}</div>
                  <div className="text-xs text-stone-600 font-mono">
                    Due: {fu.dueDate} · Outcome: <span className="uppercase font-semibold text-stone-800">{fu.outcome}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={fu.outcome}
                    onChange={(e) => handleOutcomeUpdate(fu.id, e.target.value, fu.actionTaken || 'Field re-inspection logged')}
                    className="min-h-[44px] flex-1 sm:flex-initial rounded-xl border border-[#D8DBD2] bg-white px-2.5 text-xs"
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
                    className="min-h-[44px] px-3 rounded-xl border border-[#D8DBD2] bg-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-stone-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    {t(lang, 'saveCalendarIcs')}
                  </button>
                  <button
                    type="button"
                    disabled={deletingFollowUpId === fu.id}
                    onClick={() => void handleDeleteFollowUp(fu.id)}
                    aria-label={`${t(lang, 'deleteBtn')} ${fu.title}`}
                    title={t(lang, 'deleteBtn')}
                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-rose-200 bg-white text-rose-800 hover:bg-rose-50 inline-flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span className="sr-only sm:not-sr-only">{t(lang, 'deleteBtn')}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 3. Agricultural Knowledge Centre + Search Grounding */}
      <section className="card-surface rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-[#1B4332]" />
          <h3 className="text-lg font-bold text-[#13261E]">{t(lang, 'kbTitle')}</h3>
        </div>

        <form onSubmit={handleKnowledgeSearch} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(lang, 'kbPlaceholder')}
            className="w-full sm:flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
          />
          <button
            type="submit"
            disabled={searchBusy}
            className="min-h-[44px] px-4 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4" />
            {searchBusy ? t(lang, 'searchingBtn') : t(lang, 'searchVerifiedBtn')}
          </button>
        </form>

        {searchResult && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-[11px] text-emerald-900">{t(lang, 'kbTitle')}</div>
              <button
                type="button"
                disabled={!speechSupported}
                onClick={() =>
                  handleSpeakText(
                    'search-finding',
                    `${speechLabels.searchPrefix} ${trSearchSummary || searchResult.summary}`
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
            <p className="text-stone-800 whitespace-pre-wrap">{trSearchSummary || searchResult.summary}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {(searchResult.sources || []).map((s: any, idx: number) => {
                const safeUri = safeExternalUrl(s.uri);
                return safeUri ? (
                  <a
                    key={idx}
                    href={safeUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-900 underline"
                  >
                    {s.title} <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span key={idx} className="text-stone-700 font-medium">
                    {s.title}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((art, idx) => {
            const artSpeechId = `article-${art.id}`;
            const isPlayingArt = activeSpeechId === artSpeechId && speechState === 'playing';
            const isPausedArt = activeSpeechId === artSpeechId && speechState === 'paused';
            const artTitle = trArticles[idx]?.title || art.title;
            const artDesc = trArticles[idx]?.desc || art.description;
            return (
              <div key={art.id} className="rounded-xl border border-stone-200 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-bold text-sm text-[#13261E]">{artTitle}</h4>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!speechSupported}
                      onClick={() =>
                        handleSpeakText(
                          artSpeechId,
                          `${speechLabels.articlePrefix} ${artTitle}. ${artDesc || ''}`
                        )
                      }
                      aria-label={`Read ${artTitle}`}
                      className="min-h-[44px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-[#13261E] inline-flex items-center gap-1.5 hover:bg-stone-50 cursor-pointer"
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
                            : t(lang, 'listenBtn')}
                      </span>
                    </button>
                    <span
                      className={`text-[10px] font-mono uppercase shrink-0 px-2 py-0.5 rounded ${
                        art.reviewStatus === 'reviewed' ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
                      }`}
                    >
                      {art.reviewStatus}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">{artDesc}</p>
                {art.reviewStatus !== 'reviewed' && (
                  <div className="text-[11px] text-amber-900 bg-amber-50/80 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    {trDraftNote}
                  </div>
                )}
                <div className="text-[11px] text-stone-600 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-100">
                  <span>
                    {art.institution} · {art.regionApplicability} · {art.publicationDate}
                  </span>
                  {safeExternalUrl(art.sourceUrl) ? (
                    <a
                      href={safeExternalUrl(art.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-800 underline"
                    >
                      Source
                    </a>
                  ) : (
                    <span className="text-stone-500">Reference</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
