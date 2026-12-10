import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Mic,
  Pause,
  Play,
  Search,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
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
import { startAudioNoteRecorder } from '../lib/audioClient.ts';
import { compressAndAssessImage } from '../lib/imageQuality.ts';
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

  // Knowledge base & Smart Semantic Search (gemini-embedding-2) state
  const [articles, setArticles] = useState<any[]>([]);
  const [kbMode, setKbMode] = useState<'semantic' | 'web'>('semantic');
  const [searchQuery, setSearchQuery] = useState<string>('tomato blossom drop temperature ICAR');
  const [searchResult, setSearchResult] = useState<{ summary: string; sources: any[]; modelUsed: string } | null>(null);
  const [searchBusy, setSearchBusy] = useState<boolean>(false);

  const [semanticQuery, setSemanticQuery] = useState<string>('');
  const [semanticScope, setSemanticScope] = useState<'all' | 'observations' | 'knowledge'>('all');
  const [semanticImageUrl, setSemanticImageUrl] = useState<string>('');
  const [semanticAudio, setSemanticAudio] = useState<{ base64: string; mimeType: string } | null>(null);
  const [semanticRecording, setSemanticRecording] = useState<boolean>(false);
  const semanticRecorderRef = useRef<{ stop: () => Promise<{ base64: string; mimeType: string }> } | null>(null);
  const semanticImageInputRef = useRef<HTMLInputElement | null>(null);
  const [semanticBusy, setSemanticBusy] = useState<boolean>(false);
  const [semanticError, setSemanticError] = useState<string>('');
  const [semanticMatches, setSemanticMatches] = useState<
    Array<{
      id: string;
      sourceType: 'knowledge_article' | 'crop_profile' | 'past_observation';
      title: string;
      subtitle: string;
      snippet: string;
      crop?: string;
      similarityScore: number;
      similarityPct: number;
      url?: string;
      observationId?: number;
      imageDataUrl?: string;
      severity?: string;
      createdAt?: string;
    }>
  >([]);
  const [semanticMeta, setSemanticMeta] = useState<{
    modelUsed: string;
    queryModalities: string[];
    totalIndexed: number;
  } | null>(null);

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

  const handleSemanticImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSemanticError('');
    try {
      const compressed = await compressAndAssessImage(file, lowDataMode);
      setSemanticImageUrl(compressed.dataUrl);
    } catch (err: any) {
      setSemanticError(err?.message || 'Could not attach image for semantic match.');
    } finally {
      if (semanticImageInputRef.current) semanticImageInputRef.current.value = '';
    }
  };

  const handleToggleSemanticVoice = async () => {
    setSemanticError('');
    if (semanticRecording && semanticRecorderRef.current) {
      try {
        const recorded = await semanticRecorderRef.current.stop();
        semanticRecorderRef.current = null;
        setSemanticRecording(false);
        setSemanticAudio(recorded);
      } catch (err: any) {
        semanticRecorderRef.current = null;
        setSemanticRecording(false);
        setSemanticError(err?.message || 'Could not stop voice recording.');
      }
      return;
    }

    try {
      const rec = await startAudioNoteRecorder();
      semanticRecorderRef.current = rec;
      setSemanticRecording(true);
    } catch (err: any) {
      setSemanticRecording(false);
      setSemanticError(err?.message || 'Microphone access is required for voice search.');
    }
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semanticQuery.trim() && !semanticImageUrl && !semanticAudio) {
      setSemanticError('Enter text, attach a plant photo, or record a voice clip to search.');
      return;
    }
    setSemanticBusy(true);
    setSemanticError('');
    try {
      const res = await apiFetch('/api/v1/search/semantic', {
        method: 'POST',
        body: JSON.stringify({
          queryText: semanticQuery.trim() || undefined,
          imageDataUrl: semanticImageUrl || undefined,
          audioBase64: semanticAudio?.base64 || undefined,
          mimeType: semanticAudio?.mimeType || undefined,
          scope: semanticScope,
          limit: 8,
        }),
      });
      setSemanticMatches(Array.isArray(res.matches) ? res.matches : []);
      setSemanticMeta({
        modelUsed: res.modelUsed || 'gemini-embedding-2',
        queryModalities: Array.isArray(res.queryModalities) ? res.queryModalities : [],
        totalIndexed: Number(res.totalIndexed || 0),
      });
    } catch (err: any) {
      setSemanticMatches([]);
      setSemanticMeta(null);
      setSemanticError(err?.message || 'Smart semantic search failed.');
    } finally {
      setSemanticBusy(false);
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
      <div className="card-surface rounded-2xl px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          <div className="w-9 h-9 rounded-xl bg-[#EFF4EE] border border-[#D3E0D4] flex items-center justify-center shrink-0">
            <Volume2 className="w-4 h-4 text-[#1B4332]" />
          </div>
          <div>
            <div className="font-bold text-[#14241C]">
              {speechLabels.btnSpeak} ({SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || lang.toUpperCase()})
            </div>
            <div className="text-[#515C54]">
              {t(lang, 'pestAlertsTitle')} · {t(lang, 'followUpsTitle')} ·{' '}
              <span className="font-mono text-[11px] text-[#1B4332]">
                {detectedVoice
                  ? `${detectedVoice.name} (${detectedVoice.lang})`
                  : `${SPEECH_LOCALE_MAP[lang] || lang}`}
              </span>
            </div>
            {speechError && <div className="text-[#9A3412] font-semibold mt-0.5">{trSpeechErr || speechError}</div>}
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
                ? 'border-[#1B4332] bg-[#EFF4EE] text-[#14241C]'
                : activeSpeechId === 'findings-summary' && speechState === 'paused'
                  ? 'border-[#D97706] bg-[#FEF8EC] text-[#78350F]'
                  : 'border-[#CDD2C5] bg-white text-[#14241C] hover:bg-[#FAF9F5]'
            }`}
          >
            {activeSpeechId === 'findings-summary' && speechState === 'playing' ? (
              <Pause className="w-4 h-4 text-[#1B4332]" />
            ) : activeSpeechId === 'findings-summary' && speechState === 'paused' ? (
              <Play className="w-4 h-4 text-[#B45309]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#1B4332]" />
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
              className="min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-xl border border-[#CDD2C5] bg-white text-[#515C54] hover:bg-[#FAF9F5] inline-flex items-center justify-center cursor-pointer"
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
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#E2E4DC] pb-3.5">
          <Settings className="w-4 h-4 text-[#1B4332]" />
          <h2 className="font-display text-base font-bold text-[#14241C]">{t(lang, 'langSettingsTitle')}</h2>
        </div>
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
            <div>
              <div className="font-semibold text-[#14241C]">{t(lang, 'appLangLabel')}</div>
              <div className="text-[#515C54]">{t(lang, 'appLangSub')}</div>
            </div>
            <select
              aria-label="Select application language"
              value={lang}
              onChange={(e) => {
                const chosen = e.target.value as Language;
                onChangeLanguage(chosen);
                onUpdatePreferences({ preferredLanguage: chosen });
              }}
              className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-xs font-semibold text-[#14241C]"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel} — {l.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 cursor-pointer">
            <div>
              <div className="font-semibold text-[#14241C]">{t(lang, 'lowDataMode')}</div>
              <div className="text-[#515C54]">{t(lang, 'lowDataSub')}</div>
            </div>
            <input
              type="checkbox"
              checked={lowDataMode}
              onChange={(e) => onUpdatePreferences({ lowDataMode: e.target.checked })}
              className="w-5 h-5 rounded border-[#CDD2C5] accent-[#1B4332] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 cursor-pointer">
            <div>
              <div className="font-semibold text-[#14241C]">{t(lang, 'communityShareTitle')}</div>
              <div className="text-[#515C54]">{t(lang, 'communityShareSub')}</div>
            </div>
            <input
              type="checkbox"
              checked={communityConsent}
              onChange={(e) => onUpdatePreferences({ communityConsent: e.target.checked })}
              className="w-5 h-5 rounded border-[#CDD2C5] accent-[#1B4332] shrink-0"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6B8A8] bg-[#FDF5F2] p-3.5">
            <div>
              <div className="font-semibold text-[#7C2D12]">{t(lang, 'deleteMyAccountTitle')}</div>
              <div className="text-[#515C54]">
                {t(lang, 'deleteMyAccountSub')}
              </div>
            </div>
            {!confirmDeleteAll ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#E6B8A8] bg-white text-[#9A3412] font-semibold inline-flex items-center gap-1.5 hover:bg-[#FDF5F2] cursor-pointer whitespace-nowrap shrink-0"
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
                      setSemanticMatches([]);
                      setSemanticMeta(null);
                      setSemanticImageUrl('');
                      setSemanticAudio(null);
                      setConfirmDeleteAll(false);
                      setNotice('All your farms, plots, scans, investigations, reminders, and offline cache were deleted.');
                    } catch (err: any) {
                      setErrorMsg(err?.message || 'Could not delete your data.');
                    } finally {
                      setDeletingAll(false);
                    }
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#9A3412] text-white font-semibold hover:bg-[#7C2D12] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {deletingAll ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="min-h-[44px] px-3 rounded-xl border border-[#CDD2C5] bg-white font-semibold text-[#14241C] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t(lang, 'cancelBtn')}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Follow-Up Calendar & Outcome Log (stores max 5 recent tasks) */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E4DC] pb-3.5">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-5 h-5 text-[#1B4332] shrink-0" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#14241C] tracking-tight">{t(lang, 'followUpsTitle')}</h2>
              <p className="text-xs text-[#515C54]">
                {t(lang, 'followUpsSub')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono tabular-nums text-[#515C54]">
              {visibleFollowUps.length}/5 {t(lang, 'savedCount')}
            </span>
            {visibleFollowUps.length > 0 && (
              confirmDeleteAllFollowUps ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deletingAllFollowUps}
                    onClick={() => void handleDeleteAllFollowUps()}
                    className="min-h-[40px] px-3 rounded-lg bg-[#9A3412] text-white text-xs font-semibold hover:bg-[#7C2D12] disabled:opacity-50 cursor-pointer"
                  >
                    {deletingAllFollowUps ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAllFollowUps(false)}
                    className="min-h-[40px] px-3 rounded-lg border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] cursor-pointer"
                  >
                    {t(lang, 'cancelBtn')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAllFollowUps(true)}
                  className="min-h-[40px] px-3 rounded-lg border border-[#E6B8A8] bg-white text-xs font-semibold text-[#9A3412] hover:bg-[#FDF5F2] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All</span>
                </button>
              )
            )}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE] px-3.5 py-2.5 text-xs text-[#14241C] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1B4332]" />
            <span>{trNotice || notice}</span>
          </div>
        )}
        {errorMsg && <div className="rounded-xl border border-[#E9D19B] bg-[#FEF8EC] px-3.5 py-2.5 text-xs text-[#78350F]">{trErrorMsg || errorMsg}</div>}

        <form onSubmit={handleCreateFollowUp} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            aria-label="Follow-up reminder title"
            required
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="sm:col-span-2 min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-sm text-[#14241C]"
          />
          <input
            aria-label="Follow-up due date"
            required
            type="date"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-sm font-mono text-[#14241C]"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#1B4332] text-white text-sm font-semibold hover:bg-[#14241C] smooth-transition cursor-pointer whitespace-nowrap"
          >
            {t(lang, 'addReminderBtn')}
          </button>
        </form>

        <div className="space-y-3">
          {visibleFollowUps.length === 0 ? (
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 text-xs text-[#515C54]">
              {t(lang, 'followUpsSub')}
            </div>
          ) : (
            visibleFollowUps.map((fu) => (
              <div key={fu.id} className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="font-bold text-sm text-[#14241C] break-words">{fu.title}</div>
                  <div className="text-xs text-[#515C54] font-mono">
                    Due: {fu.dueDate} · Outcome: <span className="uppercase font-semibold text-[#14241C]">{fu.outcome}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Update follow-up outcome"
                    value={fu.outcome}
                    onChange={(e) => handleOutcomeUpdate(fu.id, e.target.value, fu.actionTaken || 'Field re-inspection logged')}
                    className="min-h-[44px] flex-1 sm:flex-initial rounded-xl border border-[#CDD2C5] bg-white px-2.5 text-xs text-[#14241C]"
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
                    className="min-h-[44px] px-3 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] inline-flex items-center gap-1.5 hover:bg-[#EFF4EE] cursor-pointer whitespace-nowrap shrink-0 smooth-transition"
                  >
                    <Download className="w-4 h-4 text-[#1B4332]" />
                    {t(lang, 'saveCalendarIcs')}
                  </button>
                  <button
                    type="button"
                    disabled={deletingFollowUpId === fu.id}
                    onClick={() => void handleDeleteFollowUp(fu.id)}
                    aria-label={`${t(lang, 'deleteBtn')} ${fu.title}`}
                    title={t(lang, 'deleteBtn')}
                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-[#E6B8A8] bg-white text-[#9A3412] hover:bg-[#FDF5F2] inline-flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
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

      {/* 3. Agricultural Knowledge Centre + Smart Semantic Match (gemini-embedding-2) + Web Search Grounding */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E4DC] pb-3.5">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#1B4332]" />
            <h2 className="font-display text-lg font-bold text-[#14241C] tracking-tight">{t(lang, 'kbTitle')}</h2>
          </div>
          <div className="inline-flex items-center rounded-xl border border-[#CDD2C5] bg-[#FAF9F5] p-1 text-xs">
            <button
              type="button"
              onClick={() => setKbMode('semantic')}
              className={`min-h-[34px] px-3 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer smooth-transition ${
                kbMode === 'semantic'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-[#515C54] hover:text-[#14241C]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Smart Semantic Match</span>
            </button>
            <button
              type="button"
              onClick={() => setKbMode('web')}
              className={`min-h-[34px] px-3 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer smooth-transition ${
                kbMode === 'web'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-[#515C54] hover:text-[#14241C]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Web Grounding</span>
            </button>
          </div>
        </div>

        {kbMode === 'semantic' ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#D3E0D4] bg-[#EFF4EE]/70 px-3.5 py-2.5 text-xs text-[#14241C] flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                Search across past field scans, crop profiles, and extension guides using text, a symptom photo, or a voice description (<span className="font-mono font-semibold">gemini-embedding-2</span>).
              </span>
              <select
                value={semanticScope}
                onChange={(e) => setSemanticScope(e.target.value as 'all' | 'observations' | 'knowledge')}
                aria-label="Semantic search scope"
                className="min-h-[34px] rounded-lg border border-[#CDD2C5] bg-white px-2.5 text-xs font-semibold text-[#14241C]"
              >
                <option value="all">All Sources</option>
                <option value="observations">Past Scans Only</option>
                <option value="knowledge">Knowledge &amp; Crop Guides</option>
              </select>
            </div>

            <form onSubmit={handleSemanticSearch} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  aria-label="Smart semantic search across scans and guides"
                  type="text"
                  value={semanticQuery}
                  onChange={(e) => setSemanticQuery(e.target.value)}
                  placeholder="Describe symptoms, heat stress, thrips, bud rot, or combine with a photo/voice clip..."
                  className="w-full sm:flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-sm text-[#14241C]"
                />
                <input
                  aria-label="Attach symptom photo for semantic search"
                  ref={semanticImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleSemanticImageChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => semanticImageInputRef.current?.click()}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] hover:bg-[#FAF9F5] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ImageIcon className="w-4 h-4 text-[#1B4332]" />
                  <span>{semanticImageUrl ? 'Change Photo' : 'Attach Photo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleSemanticVoice()}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    semanticRecording
                      ? 'border-rose-600 bg-rose-50 text-rose-900'
                      : 'border-[#CDD2C5] bg-white text-[#14241C] hover:bg-[#FAF9F5]'
                  }`}
                >
                  <Mic className={`w-4 h-4 ${semanticRecording ? 'text-rose-700 animate-pulse' : 'text-[#1B4332]'}`} />
                  <span>{semanticRecording ? 'Stop Voice' : semanticAudio ? 'Re-record Voice' : 'Voice Query'}</span>
                </button>
                <button
                  type="submit"
                  disabled={semanticBusy || semanticRecording}
                  className="min-h-[44px] px-4 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#14241C] smooth-transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {semanticBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{semanticBusy ? 'Matching...' : 'Smart Match'}</span>
                </button>
              </div>

              {(semanticImageUrl || semanticAudio) && (
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  {semanticImageUrl && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-[#CDD2C5] bg-[#FAF9F5] p-1.5 pr-2.5">
                      <img
                        src={semanticImageUrl}
                        alt="Semantic query attachment"
                        className="w-9 h-9 rounded-lg object-cover border border-[#E2E4DC]"
                      />
                      <span className="font-semibold text-[#14241C]">Photo attached</span>
                      <button
                        type="button"
                        onClick={() => setSemanticImageUrl('')}
                        aria-label="Remove attached photo"
                        className="p-1 rounded-md hover:bg-[#E2E4DC] text-[#515C54] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {semanticAudio && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-[#CDD2C5] bg-[#FAF9F5] px-3 py-2">
                      <Mic className="w-3.5 h-3.5 text-[#1B4332]" />
                      <span className="font-semibold text-[#14241C]">Voice query ready ({semanticAudio.mimeType})</span>
                      <button
                        type="button"
                        onClick={() => setSemanticAudio(null)}
                        aria-label="Remove recorded voice query"
                        className="p-0.5 rounded-md hover:bg-[#E2E4DC] text-[#515C54] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </form>

            {semanticError && (
              <div className="rounded-xl border border-[#E9D19B] bg-[#FEF8EC] px-3.5 py-2.5 text-xs text-[#78350F]">
                {semanticError}
              </div>
            )}

            {semanticMeta && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#515C54] font-mono">
                  <span>
                    Indexed {semanticMeta.totalIndexed} items · Modalities: {semanticMeta.queryModalities.join(' + ') || 'text'}
                  </span>
                  <span>Model: {semanticMeta.modelUsed}</span>
                </div>

                {semanticMatches.length === 0 ? (
                  <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 text-xs text-[#515C54]">
                    No semantic matches found for this query. Try broadening the scope or adding more descriptive symptoms.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {semanticMatches.map((m) => {
                      const safeUri = safeExternalUrl(m.url);
                      const sourceLabel =
                        m.sourceType === 'past_observation'
                          ? 'Past Scan'
                          : m.sourceType === 'crop_profile'
                            ? 'Crop Guide'
                            : 'Knowledge Article';
                      const matchSpeechId = `semantic-match-${m.id}`;
                      const isPlayingMatch = activeSpeechId === matchSpeechId && speechState === 'playing';
                      const isPausedMatch = activeSpeechId === matchSpeechId && speechState === 'paused';
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE]/60 p-3.5 flex flex-col justify-between gap-2.5 text-xs"
                        >
                          <div className="flex items-start gap-3">
                            {m.imageDataUrl && (
                              <img
                                src={m.imageDataUrl}
                                alt={m.title}
                                className="w-16 h-16 rounded-lg object-cover border border-[#D3E0D4] shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="px-2 py-0.5 rounded-md bg-white border border-[#C8DAC8] text-[10px] font-semibold text-[#1B4332]">
                                  {sourceLabel}
                                  {m.crop ? ` · ${m.crop}` : ''}
                                </span>
                                <span className="font-mono font-bold text-[#1B4332] tabular-nums">
                                  {m.similarityPct}% match
                                </span>
                              </div>
                              <div className="font-bold text-sm text-[#14241C] leading-snug">{m.title}</div>
                              <div className="text-[11px] text-[#515C54]">{m.subtitle}</div>
                            </div>
                          </div>
                          <p className="text-xs text-[#14241C] leading-relaxed">{m.snippet}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#D3E0D4]">
                            <button
                              type="button"
                              onClick={() => handleSpeakText(matchSpeechId, `${m.title}. ${m.snippet}`)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#B6CEB7] bg-white text-[#14241C] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#FAF9F5]"
                            >
                              {isPlayingMatch ? (
                                <Pause className="w-3.5 h-3.5 text-[#1B4332]" />
                              ) : isPausedMatch ? (
                                <Play className="w-3.5 h-3.5 text-[#B45309]" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5 text-[#1B4332]" />
                              )}
                              <span>
                                {isPlayingMatch
                                  ? speechLabels.btnPause
                                  : isPausedMatch
                                    ? speechLabels.btnResume
                                    : t(lang, 'listenBtn')}
                              </span>
                            </button>
                            {safeUri ? (
                              <a
                                href={safeUri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#1B4332] font-semibold underline"
                              >
                                Source <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : m.createdAt ? (
                              <span className="font-mono text-[11px] text-[#515C54]">
                                {String(m.createdAt).slice(0, 10)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            <form onSubmit={handleKnowledgeSearch} className="flex flex-col sm:flex-row gap-2">
              <input
                aria-label="Search agricultural knowledge base"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(lang, 'kbPlaceholder')}
                className="w-full sm:flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-sm text-[#14241C]"
              />
              <button
                type="submit"
                disabled={searchBusy}
                className="min-h-[44px] px-4 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#14241C] smooth-transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                {searchBusy ? t(lang, 'searchingBtn') : t(lang, 'searchVerifiedBtn')}
              </button>
            </form>

            {searchResult && (
              <div className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE] p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-[#1B4332]">{t(lang, 'kbTitle')}</div>
                  <button
                    type="button"
                    disabled={!speechSupported}
                    onClick={() =>
                      handleSpeakText(
                        'search-finding',
                        `${speechLabels.searchPrefix} ${trSearchSummary || searchResult.summary}`
                      )
                    }
                    className="min-h-[38px] px-3 py-1 rounded-lg border border-[#B6CEB7] bg-white text-[#14241C] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#FAF9F5]"
                  >
                    {activeSpeechId === 'search-finding' && speechState === 'playing' ? (
                      <Pause className="w-3.5 h-3.5 text-[#1B4332]" />
                    ) : activeSpeechId === 'search-finding' && speechState === 'paused' ? (
                      <Play className="w-3.5 h-3.5 text-[#B45309]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#1B4332]" />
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
                <p className="text-[#14241C] leading-relaxed whitespace-pre-wrap">{trSearchSummary || searchResult.summary}</p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {(searchResult.sources || []).map((s: any, idx: number) => {
                    const safeUri = safeExternalUrl(s.uri);
                    return safeUri ? (
                      <a
                        key={idx}
                        href={safeUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#1B4332] font-semibold underline"
                      >
                        {s.title} <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span key={idx} className="text-[#515C54] font-medium">
                        {s.title}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((art, idx) => {
            const artSpeechId = `article-${art.id}`;
            const isPlayingArt = activeSpeechId === artSpeechId && speechState === 'playing';
            const isPausedArt = activeSpeechId === artSpeechId && speechState === 'paused';
            const artTitle = trArticles[idx]?.title || art.title;
            const artDesc = trArticles[idx]?.desc || art.description;
            return (
              <div key={art.id} className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-sm text-[#14241C] leading-snug">{artTitle}</h3>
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
                      className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] inline-flex items-center gap-1.5 hover:bg-[#EFF4EE] cursor-pointer shrink-0 smooth-transition"
                    >
                      {isPlayingArt ? (
                        <Pause className="w-3.5 h-3.5 text-[#1B4332]" />
                      ) : isPausedArt ? (
                        <Play className="w-3.5 h-3.5 text-[#B45309]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#1B4332]" />
                      )}
                      <span>
                        {isPlayingArt
                          ? speechLabels.btnPause
                          : isPausedArt
                            ? speechLabels.btnResume
                            : t(lang, 'listenBtn')}
                      </span>
                    </button>
                  </div>
                  <p className="text-xs text-[#515C54] leading-relaxed">{artDesc}</p>
                  {art.reviewStatus !== 'reviewed' && (
                    <div className="text-[11px] text-[#78350F] bg-[#FEF8EC] border border-[#E9D19B] rounded-lg px-2.5 py-1.5">
                      {trDraftNote}
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-[#515C54] flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#E2E4DC]">
                  <span>
                    {art.institution} · {art.regionApplicability} · {art.publicationDate} ·{' '}
                    <span className={art.reviewStatus === 'reviewed' ? 'font-semibold text-[#1B4332]' : 'font-semibold text-[#B45309]'}>
                      {art.reviewStatus}
                    </span>
                  </span>
                  {safeExternalUrl(art.sourceUrl) ? (
                    <a
                      href={safeExternalUrl(art.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#1B4332] font-semibold underline"
                    >
                      Source
                    </a>
                  ) : (
                    <span className="text-[#6B766E]">Reference</span>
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
