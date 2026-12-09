import React, { useEffect, useRef, useState } from 'react';
import { ClipboardCheck, HelpCircle, Languages, Mic, MicOff, PhoneCall, Send, Sparkles, Square, Trash2, Volume2 } from 'lucide-react';
import { CROP_CATEGORIES, CROP_REGISTRY } from '../shared/cropRegistry.ts';
import { type Language, SPEECH_LOCALE_MAP, SUPPORTED_LANGUAGES, t } from '../shared/translations.ts';
import {
  apiFetch,
  deleteAllInvestigations,
  deleteAllScoutingSessions,
  deleteInvestigation,
  deleteScoutingSession,
} from '../lib/api.ts';
import {
  connectLiveTranslationSession,
  connectLiveVoiceSession,
  type LiveTranslationSessionHandle,
  type LiveVoiceSessionHandle,
  startAudioNoteRecorder,
} from '../lib/audioClient.ts';
import {
  speakTextInLanguage,
  type SpeechController,
  startBrowserSpeechRecognition,
} from '../lib/speechClient.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

interface InvestigationAndScoutingProps {
  lang: Language;
  plots: any[];
  prefillObs?: any | null;
  prefillSymptomContext?: { symptoms: string[]; note?: string; nonce: number } | null;
  dataResetNonce?: number;
  onRefreshData: () => Promise<void>;
}

const SYMPTOM_OPTIONS = [
  'Flowers or buds falling early',
  'Leaf spots, blight rings, or rust',
  'Leaves curling, puckering, or yellowing',
  'Powdery white or downy mold coating',
  'Holes, borers, or chewing on leaves/fruits',
  'Sudden wilting or stem rot',
];

export const InvestigationAndScouting: React.FC<InvestigationAndScoutingProps> = ({
  lang,
  plots,
  prefillObs,
  prefillSymptomContext,
  dataResetNonce = 0,
  onRefreshData,
}) => {
  const [invCrop, setInvCrop] = useState<string>(prefillObs?.crop || 'Chilli');
  const [invVariety, setInvVariety] = useState<string>('');
  const [invStage, setInvStage] = useState<string>(prefillObs?.growthStage || 'flowering');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>(['Flowers or buds falling early']);
  const [scope, setScope] = useState<string>('few_plants');
  const [affectedPlantsCount, setAffectedPlantsCount] = useState<string>('5');
  const [affectedFlowersCount, setAffectedFlowersCount] = useState<string>('18');
  const [firstObservedDate, setFirstObservedDate] = useState<string>('');
  const [onsetTime, setOnsetTime] = useState<string>('last_2_to_3_days');
  const [changesSinceLastObservation, setChangesSinceLastObservation] = useState<string>('More buds yellowing after midday heat');
  const [weatherEvents, setWeatherEvents] = useState<string>('afternoon_heat_above_35C');
  const [recentRainfall, setRecentRainfall] = useState<string>('None in past 5 days');
  const [irrigationRegular, setIrrigationRegular] = useState<string>('irregular_or_delayed');
  const [irrigationTiming, setIrrigationTiming] = useState<string>('Morning every 3 days');
  const [insectsVisible, setInsectsVisible] = useState<string>('small_thrips_on_white_paper');
  const [nearbySimilar, setNearbySimilar] = useState<string>('yes_several_plants');
  const [invBusy, setInvBusy] = useState<boolean>(false);
  const [invResult, setInvResult] = useState<any | null>(null);
  const [invError, setInvError] = useState<string>('');

  const [scoutPlotId, setScoutPlotId] = useState<string>(plots[0]?.id ? String(plots[0].id) : '');
  const [scoutCrop, setScoutCrop] = useState<string>('Tomato');
  const [plantRecords, setPlantRecords] = useState(
    Array.from({ length: 5 }, (_, idx) => ({
      plantCode: `P${idx + 1}`,
      clustersChecked: 3,
      suspiciousClusters: 0,
      symptoms: [] as string[],
      notes: '',
    }))
  );
  const [scoutStatus, setScoutStatus] = useState<string>('');

  const recorderRef = useRef<{ stop: () => Promise<{ base64: string; mimeType: string }> } | null>(null);
  const speechStopRef = useRef<(() => void) | null>(null);
  const liveHandleRef = useRef<LiveVoiceSessionHandle | null>(null);
  const liveTranslateHandleRef = useRef<LiveTranslationSessionHandle | null>(null);
  const ttsHandleRef = useRef<SpeechController | null>(null);
  const ttsSessionRef = useRef<number>(0);
  const [isRecordingNote, setIsRecordingNote] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>('');
  const [liveStatus, setLiveStatus] = useState<string>('Idle');
  const [liveMessages, setLiveMessages] = useState<string[]>([]);
  const [liveVoiceUserText, setLiveVoiceUserText] = useState<string>('');
  const [liveVoiceModelText, setLiveVoiceModelText] = useState<string>('');
  const [liveActive, setLiveActive] = useState<boolean>(false);
  const [translateTargetLang, setTranslateTargetLang] = useState<Language>(lang === 'en' ? 'kn' : lang);
  const [echoTargetLanguage, setEchoTargetLanguage] = useState<boolean>(false);
  const [translateVoiceName, setTranslateVoiceName] = useState<string>('');
  const [liveTranslateActive, setLiveTranslateActive] = useState<boolean>(false);
  const [liveTranslateStatus, setLiveTranslateStatus] = useState<string>('Idle');
  const [liveTranslateError, setLiveTranslateError] = useState<string>('');
  const [liveInputTranscript, setLiveInputTranscript] = useState<string>('');
  const [liveOutputTranscript, setLiveOutputTranscript] = useState<string>('');
  const [quickPrompt, setQuickPrompt] = useState<string>('');
  const [quickReply, setQuickReply] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string>('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [savedInvestigations, setSavedInvestigations] = useState<any[]>([]);
  const [savedScoutingSessions, setSavedScoutingSessions] = useState<any[]>([]);
  const [deletingHistoryKey, setDeletingHistoryKey] = useState<string | null>(null);
  const activeLangNative = SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || 'English';

  const loadHistory = async () => {
    try {
      const [invRes, scoutRes] = await Promise.all([
        apiFetch('/api/v1/investigations').catch(() => ({ investigations: [] })),
        apiFetch('/api/v1/scouting-sessions').catch(() => ({ sessions: [] })),
      ]);
      setSavedInvestigations(Array.isArray(invRes.investigations) ? invRes.investigations : []);
      setSavedScoutingSessions(Array.isArray(scoutRes.sessions) ? scoutRes.sessions : []);
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  useEffect(() => {
    if (!dataResetNonce) return;
    setInvResult(null);
    setInvError('');
    setScoutStatus('');
    setTranscript('');
    setQuickPrompt('');
    setQuickReply('');
    setLiveMessages([]);
    setSavedInvestigations([]);
    setSavedScoutingSessions([]);
  }, [dataResetNonce]);

  // Reset active Live Voice or TTS playback when language changes so voice assistant reconnects in the chosen language
  useEffect(() => {
    ttsSessionRef.current += 1;
    ttsHandleRef.current?.stop();
    ttsHandleRef.current = null;
    setSpeakingId(null);
    if (liveActive && liveHandleRef.current) {
      liveHandleRef.current.close();
      liveHandleRef.current = null;
      setLiveActive(false);
      setLiveStatus('Idle');
    }
  }, [lang]);

  useEffect(() => {
    if (prefillSymptomContext && prefillSymptomContext.symptoms.length > 0) {
      setSelectedSymptoms(prefillSymptomContext.symptoms);
      if (prefillSymptomContext.note) {
        setChangesSinceLastObservation(prefillSymptomContext.note);
      }
    }
  }, [prefillSymptomContext]);

  useEffect(() => {
    return () => {
      liveHandleRef.current?.close();
      liveTranslateHandleRef.current?.close();
    };
  }, []);

  const handleToggleSpeak = (id: string, text: string) => {
    if (speakingId === id) {
      ttsSessionRef.current += 1;
      ttsHandleRef.current?.stop();
      ttsHandleRef.current = null;
      setSpeakingId(null);
      return;
    }
    ttsSessionRef.current += 1;
    const sessionId = ttsSessionRef.current;
    ttsHandleRef.current?.stop();
    ttsHandleRef.current = null;
    setSpeakingId(id);

    void speakTextInLanguage({
      text,
      language: lang,
      isCancelled: () => ttsSessionRef.current !== sessionId,
      onPlaying: (ctrl) => {
        if (ttsSessionRef.current !== sessionId) {
          ctrl.stop();
          return;
        }
        ttsHandleRef.current = ctrl;
        setSpeakingId(id);
      },
      onEnded: () => {
        if (ttsSessionRef.current !== sessionId) return;
        ttsHandleRef.current = null;
        setSpeakingId(null);
      },
    }).catch((err: unknown) => {
      if (ttsSessionRef.current !== sessionId) return;
      ttsHandleRef.current = null;
      setSpeakingId(null);
      setVoiceError(err instanceof Error ? err.message : 'Unable to play speech.');
    });
  };

  const toggleSymptom = (s: string) => {
    setSelectedSymptoms((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const handleRunInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSymptoms.length === 0) {
      setInvError('Please select at least one observed symptom.');
      return;
    }
    setInvBusy(true);
    setInvError('');
    try {
      const res = await apiFetch('/api/v1/investigations', {
        method: 'POST',
        body: JSON.stringify({
          plotId: scoutPlotId ? Number(scoutPlotId) : null,
          observationId: prefillObs?.id ?? null,
          crop: invCrop,
          variety: invVariety.trim() || undefined,
          growthStage: invStage,
          symptoms: selectedSymptoms,
          scope,
          affectedPlantsCount: affectedPlantsCount ? Number(affectedPlantsCount) : undefined,
          affectedFlowersCount: affectedFlowersCount ? Number(affectedFlowersCount) : undefined,
          firstObservedDate: firstObservedDate || undefined,
          onsetTime,
          changesSinceLastObservation: changesSinceLastObservation.trim() || undefined,
          weatherEvents,
          recentRainfall: recentRainfall.trim() || undefined,
          irrigationRegular,
          irrigationTiming: irrigationTiming.trim() || undefined,
          insectsVisible,
          nearbySimilar,
          imageDataUrl: prefillObs?.imageDataUrl || undefined,
          language: lang,
          useCarbonThinking: false,
        }),
      });
      setInvResult(res);
      await loadHistory();
      await onRefreshData();
    } catch (err: any) {
      setInvError(err?.message || 'Crop problem investigation failed.');
    } finally {
      setInvBusy(false);
    }
  };

  const handleSaveScouting = async () => {
    setScoutStatus('');
    const totalClusters = plantRecords.reduce((acc, p) => acc + Number(p.clustersChecked || 0), 0);
    const totalSuspicious = plantRecords.reduce((acc, p) => acc + Number(p.suspiciousClusters || 0), 0);
    const clientUuid = `scout_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nextDate = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString().slice(0, 10);

    const payload = {
      clientUuid,
      plotId: scoutPlotId ? Number(scoutPlotId) : null,
      crop: scoutCrop,
      protocolName: '5-Plant Field Scouting Protocol',
      plantsInspected: plantRecords.length,
      clustersInspected: totalClusters,
      healthyCount: Math.max(0, totalClusters - totalSuspicious),
      suspiciousCount: totalSuspicious,
      affectedProportion: totalClusters > 0 ? Number((totalSuspicious / totalClusters).toFixed(3)) : 0,
      symptomsSummary: Array.from(new Set(plantRecords.flatMap((p) => p.symptoms))),
      plantRecords,
      nextInspectionDate: nextDate,
    };

    try {
      await apiFetch('/api/v1/scouting-sessions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setScoutStatus(
        `Scouting saved (${totalSuspicious} of ${totalClusters} clusters flagged across 5 plants). Next inspection: ${nextDate}.`
      );
      await loadHistory();
      await onRefreshData();
    } catch (err: any) {
      setScoutStatus(`Could not save scouting session (${err?.message || 'Server error'}). Tap Save again to retry.`);
    }
  };

  const toggleVoiceNote = async () => {
    setVoiceError('');
    if (!isRecordingNote) {
      // First try browser Web Speech API directly in selected language for instant localized dictation
      const speechRec = startBrowserSpeechRecognition({
        language: lang,
        onResult: (spoken: string) => {
          setTranscript(spoken);
        },
        onError: () => {
          setIsRecordingNote(false);
          speechStopRef.current = null;
        },
        onEnd: () => {
          setIsRecordingNote(false);
          speechStopRef.current = null;
        },
      });
      if (speechRec) {
        speechStopRef.current = speechRec.stop;
        setIsRecordingNote(true);
        return;
      }

      try {
        recorderRef.current = await startAudioNoteRecorder();
        setIsRecordingNote(true);
      } catch (err: any) {
        setVoiceError(err?.message || 'Microphone permission denied.');
      }
    } else if (speechStopRef.current) {
      speechStopRef.current();
      speechStopRef.current = null;
      setIsRecordingNote(false);
    } else if (recorderRef.current) {
      setIsRecordingNote(false);
      try {
        const audio = await recorderRef.current.stop();
        const res = await apiFetch('/api/v1/audio/transcribe', {
          method: 'POST',
          body: JSON.stringify({
            audioBase64: audio.base64,
            mimeType: audio.mimeType,
            languageHint: lang,
          }),
        });
        if (res.transcript) {
          setTranscript(res.transcript);
        } else if (res.fallback === 'browser_speech') {
          setVoiceError('Audio captured. Type or speak using Chrome voice input below.');
        }
      } catch (err: any) {
        setVoiceError(err?.message || 'Audio transcription failed.');
      }
    }
  };

  const toggleLiveVoice = async () => {
    setVoiceError('');
    if (liveActive && liveHandleRef.current) {
      liveHandleRef.current.close();
      liveHandleRef.current = null;
      setLiveActive(false);
      setLiveStatus('Closed');
      return;
    }
    setLiveVoiceUserText('');
    setLiveVoiceModelText('');
    try {
      setLiveActive(true);
      liveHandleRef.current = await connectLiveVoiceSession({
        language: lang,
        contextSummary: `Crop: ${invCrop}, Stage: ${invStage}`,
        onStatus: (s) => {
          setLiveStatus(s);
          if (s.toLowerCase().includes('ended')) {
            setLiveActive(false);
          }
        },
        onInputTranscript: (txt) =>
          setLiveVoiceUserText((prev) => (prev ? `${prev} ${txt}`.trim() : txt)),
        onOutputTranscript: (txt) =>
          setLiveVoiceModelText((prev) => (prev ? `${prev} ${txt}`.trim() : txt)),
        onText: (txt) => setLiveMessages((prev) => [...prev, txt]),
        onError: (msg) => {
          setVoiceError(msg);
          setLiveActive(false);
          liveHandleRef.current?.close();
          liveHandleRef.current = null;
        },
      });
    } catch (err: any) {
      setLiveActive(false);
      setVoiceError(err?.message || 'Could not start live voice session.');
    }
  };

  const toggleLiveTranslation = async () => {
    setLiveTranslateError('');
    if (liveTranslateActive && liveTranslateHandleRef.current) {
      liveTranslateHandleRef.current.close();
      liveTranslateHandleRef.current = null;
      setLiveTranslateActive(false);
      setLiveTranslateStatus('Closed');
      return;
    }
    setLiveInputTranscript('');
    setLiveOutputTranscript('');
    try {
      setLiveTranslateActive(true);
      liveTranslateHandleRef.current = await connectLiveTranslationSession({
        targetLanguage: translateTargetLang,
        echoTargetLanguage,
        voiceName: translateVoiceName || undefined,
        onStatus: (s) => {
          setLiveTranslateStatus(s);
          if (s.toLowerCase().includes('ended')) {
            setLiveTranslateActive(false);
          }
        },
        onInputTranscript: (txt) =>
          setLiveInputTranscript((prev) => (prev ? `${prev} ${txt}`.trim() : txt)),
        onOutputTranscript: (txt) =>
          setLiveOutputTranscript((prev) => (prev ? `${prev} ${txt}`.trim() : txt)),
        onError: (msg) => {
          setLiveTranslateError(msg);
          setLiveTranslateActive(false);
          liveTranslateHandleRef.current?.close();
          liveTranslateHandleRef.current = null;
        },
      });
    } catch (err: any) {
      setLiveTranslateActive(false);
      setLiveTranslateError(err?.message || 'Could not start live translation session.');
    }
  };

  const handleQuickAssist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim()) return;
    setVoiceError('');
    try {
      const res = await apiFetch('/api/v1/ai/quick-assist', {
        method: 'POST',
        body: JSON.stringify({ prompt: quickPrompt, language: lang }),
      });
      setQuickReply(res.text);
    } catch (err: any) {
      setVoiceError(err?.message || 'Quick assist failed.');
    }
  };

  const nextInspRaw =
    lang === 'kn'
      ? invResult?.details?.recommendedNextInspectionKn || invResult?.details?.recommendedNextInspection
      : invResult?.details?.recommendedNextInspection;

  const [
    trSym0,
    trSym1,
    trSym2,
    trSym3,
    trSym4,
    trSym5,
    trInvError,
    trScoutStatus,
    trVoiceError,
    trLiveStatus,
    trInvSummary,
    trNextInspection,
    trMiss0,
    trMiss1,
    trMiss2,
    trQuickReply,
    trNonDiagScope,
  ] = useTranslatedTexts(
    [
      SYMPTOM_OPTIONS[0],
      SYMPTOM_OPTIONS[1],
      SYMPTOM_OPTIONS[2],
      SYMPTOM_OPTIONS[3],
      SYMPTOM_OPTIONS[4],
      SYMPTOM_OPTIONS[5],
      invError,
      scoutStatus,
      voiceError,
      liveStatus,
      invResult?.details?.observedSymptomsSummary,
      nextInspRaw,
      invResult?.details?.missingInformation?.[0],
      invResult?.details?.missingInformation?.[1],
      invResult?.details?.missingInformation?.[2],
      quickReply,
      'Non-Diagnostic Scope: Flower drop has up to 11 distinct causes (heat stress, moisture deficit/excess, pollination gaps, thrips/mites, nutrient imbalance, fungal/bacterial rot, or natural senescence). Use this checklist to narrow missing field evidence rather than treat any single hypothesis as final.',
    ],
    lang
  );
  const trSymptoms = [trSym0, trSym1, trSym2, trSym3, trSym4, trSym5];
  const trMissingInfo = [trMiss0, trMiss1, trMiss2].filter(Boolean);

  return (
    <div className="space-y-6">
      {/* 1. Differential Crop Stress & Flower-Drop Investigator */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECEEE7] pb-4">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#14241C]">{t(lang, 'invTitle')}</h1>
            <p className="text-xs sm:text-sm text-[#515C54] mt-1">
              {t(lang, 'invSubtitle')}
            </p>
          </div>
        </div>

        <form onSubmit={handleRunInvestigation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'invCropLabel')}</label>
              <select
                value={invCrop}
                onChange={(e) => setInvCrop(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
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
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'invStageLabel')}</label>
              <select
                value={invStage}
                onChange={(e) => setInvStage(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
              >
                <option value="seedling">Seedling / Nursery</option>
                <option value="vegetative">Vegetative / Leaf &amp; Stem</option>
                <option value="bud_initiation">Bud / Panicle Initiation</option>
                <option value="flowering">Full Flowering</option>
                <option value="fruit_set">Fruit / Pod / Grain Set</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">{t(lang, 'invScopeLabel')}</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
              >
                <option value="single_flower">Single plant / shoot</option>
                <option value="few_plants">Few scattered plants</option>
                <option value="entire_plot_patch">Larger plot patch</option>
              </select>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-stone-700 mb-2">{t(lang, 'invSymptomsLabel')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SYMPTOM_OPTIONS.map((sym, idx) => {
                const checked = selectedSymptoms.includes(sym);
                return (
                  <label
                    key={sym}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs cursor-pointer smooth-transition ${
                      checked
                        ? 'border-[#1B4332] bg-emerald-50/70 text-[#13261E] font-semibold'
                        : 'border-[#E4E6DF] bg-white text-stone-700 hover:bg-[#FAFAF7]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSymptom(sym)}
                      className="rounded border-[#D8DBD2] text-[#1B4332]"
                    />
                    <span>{trSymptoms[idx] || sym}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Symptom Onset</label>
              <input
                type="text"
                value={onsetTime}
                onChange={(e) => setOnsetTime(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Recent Weather (Heat / Frost / Rain)</label>
              <input
                type="text"
                value={weatherEvents}
                onChange={(e) => setWeatherEvents(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Irrigation Regularity</label>
              <input
                type="text"
                value={irrigationRegular}
                onChange={(e) => setIrrigationRegular(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Insects / Nearby Plants</label>
              <input
                type="text"
                value={insectsVisible}
                onChange={(e) => setInsectsVisible(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Variety / Cultivar (Optional)</label>
              <input
                type="text"
                placeholder="e.g., Byadgi / Arka Rakshak"
                value={invVariety}
                onChange={(e) => setInvVariety(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Affected Plants</label>
                <input
                  type="number"
                  min={0}
                  value={affectedPlantsCount}
                  onChange={(e) => setAffectedPlantsCount(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Dropped Flowers</label>
                <input
                  type="number"
                  min={0}
                  value={affectedFlowersCount}
                  onChange={(e) => setAffectedFlowersCount(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">First Observed Date</label>
              <input
                type="date"
                value={firstObservedDate}
                onChange={(e) => setFirstObservedDate(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Recent Rainfall</label>
              <input
                type="text"
                value={recentRainfall}
                onChange={(e) => setRecentRainfall(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Irrigation Schedule / Timing</label>
              <input
                type="text"
                value={irrigationTiming}
                onChange={(e) => setIrrigationTiming(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Changes Since Last Check</label>
              <input
                type="text"
                value={changesSinceLastObservation}
                onChange={(e) => setChangesSinceLastObservation(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-stone-300 px-3 text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700">
            {trNonDiagScope}
          </div>

          {invError && <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{trInvError || invError}</div>}

          <button
            type="submit"
            disabled={invBusy}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {invBusy ? t(lang, 'invRunningBtn') : t(lang, 'invRunBtn')}
          </button>
        </form>

        {invResult?.details && (
          <div className="border-t border-stone-200 pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#13261E]">{trInvSummary || invResult.details.observedSymptomsSummary}</div>
              <button
                type="button"
                onClick={() =>
                  handleToggleSpeak(
                    'inv-result',
                    `${trInvSummary || invResult.details.observedSymptomsSummary}. ${trNextInspection || nextInspRaw || ''}`
                  )
                }
                className="min-h-[44px] px-3.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#13261E] inline-flex items-center gap-1.5 hover:bg-stone-50 cursor-pointer"
              >
                {speakingId === 'inv-result' ? <Square className="w-4 h-4 fill-current text-rose-700" /> : <Volume2 className="w-4 h-4 text-[#1B4332]" />}
                <span>{speakingId === 'inv-result' ? t(lang, 'stopBtn') : t(lang, 'listenBtn')}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(invResult.details.possibleFactors || []).map((f: any, idx: number) => (
                <div key={idx} className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#13261E]">{f.factor}</span>
                    <span className="text-xs font-mono uppercase text-amber-900">{f.likelihood}</span>
                  </div>
                  <p className="text-xs text-stone-600">{f.rationale}</p>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="font-bold text-amber-950 mb-1 flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4" />
                  {t(lang, 'invMissingInfo')}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-amber-950">
                  {(trMissingInfo.length > 0 ? trMissingInfo : invResult.details.missingInformation || []).map((m: string, i: number) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="font-bold text-emerald-950 mb-1">{t(lang, 'invNextInspection')}</div>
                <p className="text-emerald-950">
                  {trNextInspection || nextInspRaw}
                </p>
              </div>
            </div>
          </div>
        )}

        {savedInvestigations.length > 0 && (
          <div className="border-t border-stone-200 pt-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#13261E]">Saved Investigations ({savedInvestigations.length})</div>
              <button
                type="button"
                disabled={deletingHistoryKey === 'inv-all'}
                onClick={async () => {
                  setDeletingHistoryKey('inv-all');
                  try {
                    await deleteAllInvestigations();
                    setInvResult(null);
                    setSavedInvestigations([]);
                    await onRefreshData();
                  } catch (err: any) {
                    setInvError(err?.message || 'Could not clear investigations.');
                  } finally {
                    setDeletingHistoryKey(null);
                  }
                }}
                className="min-h-[32px] px-2.5 rounded-lg border border-rose-200 bg-white text-rose-800 font-semibold hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete All</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {savedInvestigations.map((inv) => (
                <div key={inv.id} className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#13261E] truncate">
                      {inv.crop} · {String(inv.growthStage || '').replace(/_/g, ' ')}
                    </div>
                    <div className="text-[11px] font-mono text-stone-600">
                      #{inv.id} · {String(inv.createdAt || '').slice(0, 10)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingHistoryKey === `inv-${inv.id}`}
                    onClick={async () => {
                      setDeletingHistoryKey(`inv-${inv.id}`);
                      try {
                        await deleteInvestigation(inv.id);
                        setSavedInvestigations((prev) => prev.filter((item) => item.id !== inv.id));
                        if (invResult?.investigation?.id === inv.id) setInvResult(null);
                        await onRefreshData();
                      } catch (err: any) {
                        setInvError(err?.message || 'Could not delete investigation.');
                      } finally {
                        setDeletingHistoryKey(null);
                      }
                    }}
                    aria-label={`Delete investigation #${inv.id}`}
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-rose-200 bg-white text-rose-800 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. 5-Plant Field Scouting Assistant */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-[#1B4332]" />
              <h3 className="text-lg font-bold text-[#13261E]">{t(lang, 'scoutingTitle')}</h3>
            </div>
            <p className="text-xs text-stone-600">
              {t(lang, 'scoutingSub')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={scoutPlotId}
              onChange={(e) => setScoutPlotId(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs"
            >
              <option value="">{t(lang, 'quickScanNoPlot')}</option>
              {plots.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.crop})
                </option>
              ))}
            </select>
            <select
              value={scoutCrop}
              onChange={(e) => setScoutCrop(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-xs"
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
            </select>
          </div>
        </div>

        {/* Mobile Touch Cards (< sm) */}
        <div className="sm:hidden space-y-3">
          {plantRecords.map((rec, idx) => (
            <div key={rec.plantCode} className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-sm text-[#14241C]">{rec.plantCode}</span>
                <span className="text-[11px] text-[#515C54] font-mono tabular-nums">
                  {rec.suspiciousClusters}/{rec.clustersChecked} flagged
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#515C54] mb-1">Clusters Checked</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={rec.clustersChecked}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPlantRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, clustersChecked: val } : r)));
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-[#D8DDD4] bg-white px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#515C54] mb-1">Flagged Clusters</label>
                  <input
                    type="number"
                    min={0}
                    max={rec.clustersChecked}
                    value={rec.suspiciousClusters}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPlantRecords((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, suspiciousClusters: val } : r))
                      );
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-[#D8DDD4] bg-white px-3 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#515C54] mb-1">{t(lang, 'fieldNotesLabel')}</label>
                <input
                  type="text"
                  placeholder={t(lang, 'fieldNotesPlaceholder')}
                  value={rec.notes}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPlantRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, notes: val } : r)));
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[#D8DDD4] bg-white px-3"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Tablet & Desktop Table (>= sm) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E4DC] text-[#515C54]">
                <th className="py-2 pr-3">{t(lang, 'plantIdLabel')}</th>
                <th className="py-2 px-3">Clusters Checked</th>
                <th className="py-2 px-3">Flagged</th>
                <th className="py-2 pl-3">{t(lang, 'fieldNotesLabel')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEE7]">
              {plantRecords.map((rec, idx) => (
                <tr key={rec.plantCode}>
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#14241C]">{rec.plantCode}</td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={rec.clustersChecked}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPlantRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, clustersChecked: val } : r)));
                      }}
                      className="w-20 min-h-[40px] rounded-lg border border-[#D8DDD4] bg-white px-2.5 py-1.5 font-mono"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min={0}
                      max={rec.clustersChecked}
                      value={rec.suspiciousClusters}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPlantRecords((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, suspiciousClusters: val } : r))
                        );
                      }}
                      className="w-20 min-h-[40px] rounded-lg border border-[#D8DDD4] bg-white px-2.5 py-1.5 font-mono"
                    />
                  </td>
                  <td className="py-2.5 pl-3">
                    <input
                      type="text"
                      placeholder={t(lang, 'fieldNotesPlaceholder')}
                      value={rec.notes}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPlantRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, notes: val } : r)));
                      }}
                      className="w-full min-w-[140px] min-h-[44px] rounded-lg border border-[#D8DDD4] bg-white px-2.5 py-1.5"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {scoutStatus && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
            {trScoutStatus || scoutStatus}
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveScouting}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap"
        >
          {t(lang, 'saveScoutingBtn')}
        </button>

        {savedScoutingSessions.length > 0 && (
          <div className="border-t border-stone-200 pt-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#13261E]">Saved Scouting Sessions ({savedScoutingSessions.length})</div>
              <button
                type="button"
                disabled={deletingHistoryKey === 'scout-all'}
                onClick={async () => {
                  setDeletingHistoryKey('scout-all');
                  try {
                    await deleteAllScoutingSessions();
                    setSavedScoutingSessions([]);
                    setScoutStatus('All scouting sessions deleted.');
                    await onRefreshData();
                  } catch (err: any) {
                    setScoutStatus(err?.message || 'Could not clear scouting sessions.');
                  } finally {
                    setDeletingHistoryKey(null);
                  }
                }}
                className="min-h-[32px] px-2.5 rounded-lg border border-rose-200 bg-white text-rose-800 font-semibold hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete All</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {savedScoutingSessions.map((sess) => (
                <div key={sess.id} className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#13261E] truncate">
                      {sess.crop} · {sess.suspiciousCount}/{sess.clustersInspected} flagged
                    </div>
                    <div className="text-[11px] font-mono text-stone-600">
                      #{sess.id} · Next: {sess.nextInspectionDate || '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingHistoryKey === `scout-${sess.id}`}
                    onClick={async () => {
                      setDeletingHistoryKey(`scout-${sess.id}`);
                      try {
                        await deleteScoutingSession(sess.id);
                        setSavedScoutingSessions((prev) => prev.filter((item) => item.id !== sess.id));
                        await onRefreshData();
                      } catch (err: any) {
                        setScoutStatus(err?.message || 'Could not delete scouting session.');
                      } finally {
                        setDeletingHistoryKey(null);
                      }
                    }}
                    aria-label={`Delete scouting session #${sess.id}`}
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-rose-200 bg-white text-rose-800 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Voice Field Notes, Live Voice & Quick Assist */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface rounded-2xl p-5 space-y-4 shadow-xs">
          <h3 className="text-base font-bold text-[#13261E]">{t(lang, 'voiceNotesTitle')} ({activeLangNative})</h3>
          {voiceError && <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">{trVoiceError || voiceError}</div>}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={toggleVoiceNote}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 smooth-transition cursor-pointer whitespace-nowrap ${
                isRecordingNote ? 'bg-rose-700 text-white' : 'border border-[#D8DBD2] bg-white text-[#13261E] hover:bg-stone-50'
              }`}
            >
              {isRecordingNote ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[#1B4332]" />}
              {isRecordingNote ? t(lang, 'stopTranscribe') : t(lang, 'recordVoiceNote')}
            </button>

            <button
              type="button"
              onClick={toggleLiveVoice}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 smooth-transition cursor-pointer whitespace-nowrap ${
                liveActive ? 'bg-rose-700 text-white' : 'bg-[#1B4332] text-white hover:bg-[#13261E]'
              }`}
            >
              <PhoneCall className="w-4 h-4" />
              {liveActive ? t(lang, 'endLiveVoice') : t(lang, 'startLiveVoice')}
            </button>
          </div>

          <div className="text-xs font-mono text-stone-600">
            {t(lang, 'liveVoiceStatus')} {trLiveStatus || liveStatus} ({SPEECH_LOCALE_MAP[lang] || 'en-IN'})
          </div>

          {transcript && (
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3 text-xs text-stone-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">{t(lang, 'transcribedNoteLabel')}</div>
                <button
                  type="button"
                  onClick={() => handleToggleSpeak('transcript-note', transcript)}
                  className="px-2 py-1 rounded-md border border-stone-300 bg-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {speakingId === 'transcript-note' ? <Square className="w-3 h-3 fill-current text-rose-700" /> : <Volume2 className="w-3 h-3 text-[#1B4332]" />}
                  <span>{speakingId === 'transcript-note' ? t(lang, 'stopBtn') : t(lang, 'listenBtn')}</span>
                </button>
              </div>
              <p>{transcript}</p>
            </div>
          )}

          {(liveVoiceUserText || liveVoiceModelText) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3">
                <div className="font-semibold text-stone-600 mb-1">You (Live Voice)</div>
                <p className="text-[#13261E]">{liveVoiceUserText || '...'}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <div className="font-semibold text-[#1B4332] mb-1">BloomGuard Advisor (gemini-4-live)</div>
                <p className="text-[#13261E]">{liveVoiceModelText || '...'}</p>
              </div>
            </div>
          )}

          {liveMessages.length > 0 && (
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3 text-xs text-stone-800 max-h-36 overflow-y-auto space-y-1">
              {liveMessages.map((m, i) => (
                <p key={i}>{m}</p>
              ))}
            </div>
          )}

          {/* Real-time Speech-to-Speech Live Translation (gemini-4-live-translate) */}
          <div className="pt-4 border-t border-[#E4E6DF] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Languages className="w-4 h-4 text-[#1B4332]" />
                <span className="text-sm font-bold text-[#13261E]">Live Speech-to-Speech Translation</span>
              </div>
              <span className="text-[11px] font-mono text-stone-600">{liveTranslateStatus}</span>
            </div>
            <p className="text-xs text-stone-600">
              Speak naturally in the field and hear instant translated voice output via gemini-4-live-translate for agronomists or multilingual crews.
            </p>
            {liveTranslateError && (
              <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                {liveTranslateError}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-semibold text-stone-700 inline-flex items-center gap-2">
                <span>Translate to</span>
                <select
                  value={translateTargetLang}
                  onChange={(e) => {
                    const next = e.target.value as Language;
                    setTranslateTargetLang(next);
                    if (liveTranslateActive && liveTranslateHandleRef.current) {
                      liveTranslateHandleRef.current.close();
                      liveTranslateHandleRef.current = null;
                      setLiveTranslateActive(false);
                      setLiveTranslateStatus('Idle');
                    }
                  }}
                  className="min-h-[40px] rounded-xl border border-[#D8DBD2] bg-white px-2.5 text-xs font-semibold"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeLabel} ({l.label})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-stone-700 inline-flex items-center gap-2">
                <span>Voice</span>
                <select
                  value={translateVoiceName}
                  disabled={liveTranslateActive}
                  onChange={(e) => setTranslateVoiceName(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[#D8DBD2] bg-white px-2.5 text-xs font-semibold disabled:opacity-60"
                >
                  <option value="">Mirror Speaker</option>
                  <option value="Kore">Kore (Preset)</option>
                  <option value="Zephyr">Zephyr (Preset)</option>
                  <option value="Puck">Puck (Preset)</option>
                  <option value="Charon">Charon (Preset)</option>
                  <option value="Fenrir">Fenrir (Preset)</option>
                </select>
              </label>
              <label className="text-xs text-stone-700 inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={echoTargetLanguage}
                  onChange={(e) => setEchoTargetLanguage(e.target.checked)}
                  disabled={liveTranslateActive}
                  className="rounded border-[#D8DBD2] text-[#1B4332]"
                />
                <span>Echo target language</span>
              </label>
              <button
                type="button"
                onClick={toggleLiveTranslation}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 smooth-transition cursor-pointer whitespace-nowrap ${
                  liveTranslateActive ? 'bg-rose-700 text-white' : 'bg-[#1B4332] text-white hover:bg-[#13261E]'
                }`}
              >
                <Languages className="w-4 h-4" />
                {liveTranslateActive ? 'Stop Live Translation' : 'Start Live Translation'}
              </button>
            </div>
            {(liveInputTranscript || liveOutputTranscript) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3">
                  <div className="font-semibold text-stone-600 mb-1">Spoken Input</div>
                  <p className="text-[#13261E]">{liveInputTranscript || '...'}</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="font-semibold text-[#1B4332] mb-1">Translated Output ({translateTargetLang.toUpperCase()})</div>
                  <p className="text-[#13261E]">{liveOutputTranscript || '...'}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleQuickAssist} className="card-surface rounded-2xl p-5 space-y-3 shadow-xs">
          <h3 className="text-base font-bold text-[#13261E]">{t(lang, 'quickCropQuestionTitle')} ({activeLangNative})</h3>
          <p className="text-xs text-stone-600">{t(lang, 'quickCropQuestionSub')}</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder={t(lang, 'quickCropPlaceholder')}
              className="flex-1 min-h-[44px] rounded-xl border border-[#D8DBD2] bg-white px-3 text-sm"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#1B4332] text-white text-sm font-semibold hover:bg-[#13261E] smooth-transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              {t(lang, 'askBtn')}
            </button>
          </div>
          {quickReply && (
            <div className="rounded-xl border border-[#E4E6DF] bg-[#FAFAF7] p-3 text-xs text-stone-700 space-y-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => handleToggleSpeak('quick-reply', trQuickReply || quickReply)}
                  className="px-2.5 py-1 rounded-md border border-stone-300 bg-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-stone-50"
                >
                  {speakingId === 'quick-reply' ? <Square className="w-3 h-3 fill-current text-rose-700" /> : <Volume2 className="w-3 h-3 text-[#1B4332]" />}
                  <span>{speakingId === 'quick-reply' ? t(lang, 'stopBtn') : t(lang, 'listenBtn')}</span>
                </button>
              </div>
              <div className="whitespace-pre-wrap">{trQuickReply || quickReply}</div>
            </div>
          )}
        </form>
      </section>
    </div>
  );
};
