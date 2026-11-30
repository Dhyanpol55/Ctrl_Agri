import React, { useRef, useState } from 'react';
import { ClipboardCheck, HelpCircle, Mic, MicOff, PhoneCall, Send, Sparkles } from 'lucide-react';
import { CROP_CATEGORIES, CROP_REGISTRY } from '../shared/cropRegistry.ts';
import { Language, SUPPORTED_LANGUAGES } from '../shared/translations.ts';
import { apiFetch } from '../lib/api.ts';
import { connectLiveVoiceSession, LiveVoiceSessionHandle, startAudioNoteRecorder } from '../lib/audioClient.ts';

interface InvestigationAndScoutingProps {
  lang: Language;
  plots: any[];
  prefillObs?: any | null;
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
  const liveHandleRef = useRef<LiveVoiceSessionHandle | null>(null);
  const [isRecordingNote, setIsRecordingNote] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>('');
  const [liveStatus, setLiveStatus] = useState<string>('Idle');
  const [liveMessages, setLiveMessages] = useState<string[]>([]);
  const [liveActive, setLiveActive] = useState<boolean>(false);
  const [quickPrompt, setQuickPrompt] = useState<string>('');
  const [quickReply, setQuickReply] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string>('');

  const activeLangLabel = SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.label || 'English';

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
          useCarbonThinking: false,
        }),
      });
      setInvResult(res);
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
      await onRefreshData();
    } catch (err: any) {
      setScoutStatus(`Could not save scouting session (${err?.message || 'Server error'}). Tap Save again to retry.`);
    }
  };

  const toggleVoiceNote = async () => {
    setVoiceError('');
    if (!isRecordingNote) {
      try {
        recorderRef.current = await startAudioNoteRecorder();
        setIsRecordingNote(true);
      } catch (err: any) {
        setVoiceError(err?.message || 'Microphone permission denied.');
      }
    } else if (recorderRef.current) {
      setIsRecordingNote(false);
      try {
        const audio = await recorderRef.current.stop();
        const res = await apiFetch('/api/v1/audio/transcribe', {
          method: 'POST',
          body: JSON.stringify({
            audioBase64: audio.base64,
            mimeType: audio.mimeType,
            languageHint: activeLangLabel,
          }),
        });
        if (res.transcript) {
          setTranscript(res.transcript);
        } else if (res.fallback === 'browser_speech') {
          setVoiceError('Audio captured. Cloud transcription uses GEMINI_API_KEY (free tier); you can type your scouting question directly below.');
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
    try {
      setLiveActive(true);
      liveHandleRef.current = await connectLiveVoiceSession({
        language: lang,
        onStatus: (s) => setLiveStatus(s),
        onText: (txt) => setLiveMessages((prev) => [...prev, txt]),
        onError: (msg) => setVoiceError(msg),
      });
    } catch (err: any) {
      setLiveActive(false);
      setVoiceError(err?.message || 'Could not start Gemini Live voice session.');
    }
  };

  const handleQuickAssist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim()) return;
    setVoiceError('');
    try {
      const res = await apiFetch('/api/v1/ai/quick-assist', {
        method: 'POST',
        body: JSON.stringify({ prompt: `${quickPrompt}\n(Reply in ${activeLangLabel})` }),
      });
      setQuickReply(res.text);
    } catch (err: any) {
      setVoiceError(err?.message || 'Quick assist failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Differential Crop Stress & Flower-Drop Investigator */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-amber-800 uppercase">
              Differential Investigation · Standard Free AI Mode
            </div>
            <h2 className="text-xl font-bold text-[#13261E] mt-0.5">Crop Problem & Flower-Drop Investigator</h2>
            <p className="text-xs text-stone-600 mt-1">
              Investigates fungal/bacterial/viral diseases, pests, heat/frost stress, moisture issues, and nutrient indicators across all crops.
            </p>
          </div>
        </div>

        <form onSubmit={handleRunInvestigation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Crop</label>
              <select
                value={invCrop}
                onChange={(e) => setInvCrop(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                {CROP_CATEGORIES.map((category) => (
                  <optgroup key={category} label={category}>
                    {CROP_REGISTRY.filter((c) => c.category === category).map((c) => (
                      <option key={c.id} value={c.nameEn}>
                        {c.nameEn}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Growth Stage</label>
              <select
                value={invStage}
                onChange={(e) => setInvStage(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="seedling">Seedling / Nursery</option>
                <option value="vegetative">Vegetative / Leaf & Stem</option>
                <option value="bud_initiation">Bud / Panicle Initiation</option>
                <option value="flowering">Full Flowering</option>
                <option value="fruit_set">Fruit / Pod / Grain Set</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Affected Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="single_flower">Single plant / shoot</option>
                <option value="few_plants">Few scattered plants</option>
                <option value="entire_plot_patch">Larger plot patch</option>
              </select>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-stone-700 mb-2">Observed Symptoms</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SYMPTOM_OPTIONS.map((sym) => (
                <label
                  key={sym}
                  className="flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-xs cursor-pointer hover:bg-stone-50"
                >
                  <input
                    type="checkbox"
                    checked={selectedSymptoms.includes(sym)}
                    onChange={() => toggleSymptom(sym)}
                    className="rounded border-stone-300 text-emerald-800"
                  />
                  <span>{sym}</span>
                </label>
              ))}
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
            <strong>Non-Diagnostic Scope:</strong> Flower drop has up to 11 distinct causes (heat stress, moisture deficit/excess, pollination gaps, thrips/mites, nutrient imbalance, fungal/bacterial rot, or natural senescence). Use this checklist to narrow missing field evidence rather than treat any single hypothesis as final.
          </div>

          {invError && <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{invError}</div>}

          <button
            type="submit"
            disabled={invBusy}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {invBusy ? 'Investigating Contributing Factors...' : 'Run Differential Investigation'}
          </button>
        </form>

        {invResult?.details && (
          <div className="border-t border-stone-200 pt-5 space-y-4">
            <div className="text-sm font-bold text-[#13261E]">{invResult.details.observedSymptomsSummary}</div>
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
                  Missing Information Needed Before Conclusions
                </div>
                <ul className="list-disc pl-4 space-y-1 text-amber-950">
                  {(invResult.details.missingInformation || []).map((m: string, i: number) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="font-bold text-emerald-950 mb-1">Recommended Next Inspection</div>
                <p className="text-emerald-950">
                  {lang === 'kn'
                    ? invResult.details.recommendedNextInspectionKn || invResult.details.recommendedNextInspection
                    : invResult.details.recommendedNextInspection}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. 5-Plant Field Scouting Assistant */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-emerald-800" />
              <h3 className="text-lg font-bold text-[#13261E]">Guided 5-Plant Field Scouting</h3>
            </div>
            <p className="text-xs text-stone-500">
              Walk diagonally across your plot and log 5 representative plants across any crop.
            </p>
          </div>
          <div className="flex gap-2">
            <select
              value={scoutPlotId}
              onChange={(e) => setScoutPlotId(e.target.value)}
              className="min-h-[40px] rounded-xl border border-stone-300 bg-white px-3 text-xs"
            >
              <option value="">Unassigned Plot</option>
              {plots.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.crop})
                </option>
              ))}
            </select>
            <select
              value={scoutCrop}
              onChange={(e) => setScoutCrop(e.target.value)}
              className="min-h-[40px] rounded-xl border border-stone-300 bg-white px-3 text-xs"
            >
              {CROP_CATEGORIES.map((category) => (
                <optgroup key={category} label={category}>
                  {CROP_REGISTRY.filter((c) => c.category === category).map((c) => (
                    <option key={c.id} value={c.nameEn}>
                      {c.nameEn}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                <th className="py-2 pr-3">Plant</th>
                <th className="py-2 px-3">Parts Checked</th>
                <th className="py-2 px-3">Affected Parts</th>
                <th className="py-2 pl-3">Field Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {plantRecords.map((rec, idx) => (
                <tr key={rec.plantCode}>
                  <td className="py-2 pr-3 font-mono font-bold text-[#13261E]">{rec.plantCode}</td>
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={rec.clustersChecked}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPlantRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, clustersChecked: val } : r)));
                      }}
                      className="w-20 rounded-lg border border-stone-300 px-2 py-1.5 font-mono"
                    />
                  </td>
                  <td className="py-2 px-3">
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
                      className="w-20 rounded-lg border border-stone-300 px-2 py-1.5 font-mono"
                    />
                  </td>
                  <td className="py-2 pl-3">
                    <input
                      type="text"
                      placeholder="Leaf spots, curling, insects, wilt..."
                      value={rec.notes}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPlantRecords((prev) => prev.map((r, i) => (i === idx ? { ...r, notes: val } : r)));
                      }}
                      className="w-full min-w-[180px] rounded-lg border border-stone-300 px-2.5 py-1.5"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {scoutStatus && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
            {scoutStatus}
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveScouting}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-semibold cursor-pointer"
        >
          Save Scouting Session
        </button>
      </section>

      {/* 3. Voice Field Notes, Live Voice & Quick Assist */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-[#13261E]">Voice Field Notes & Live Scouting Advisor ({activeLangLabel})</h3>
          {voiceError && <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">{voiceError}</div>}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={toggleVoiceNote}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                isRecordingNote ? 'bg-rose-700 text-white' : 'border border-stone-300 text-[#13261E] hover:bg-stone-50'
              }`}
            >
              {isRecordingNote ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-emerald-700" />}
              {isRecordingNote ? 'Stop & Transcribe' : 'Record Voice Note'}
            </button>

            <button
              type="button"
              onClick={toggleLiveVoice}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                liveActive ? 'bg-rose-700 text-white' : 'bg-[#1B4332] text-white'
              }`}
            >
              <PhoneCall className="w-4 h-4" />
              {liveActive ? 'End Live Voice' : 'Start Live Voice Advisor'}
            </button>
          </div>

          <div className="text-xs font-mono text-stone-500">Live Voice Status: {liveStatus}</div>

          {transcript && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-800">
              <div className="font-semibold mb-1">Transcribed Field Note:</div>
              <p>{transcript}</p>
            </div>
          )}

          {liveMessages.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-800 max-h-36 overflow-y-auto space-y-1">
              {liveMessages.map((m, i) => (
                <p key={i}>{m}</p>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleQuickAssist} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-[#13261E]">Quick Crop Question ({activeLangLabel})</h3>
          <p className="text-xs text-stone-500">Ask quick real-world scouting questions for any crop in your selected language.</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="e.g., How do I check chilli leaves for thrips or mites?"
              className="flex-1 min-h-[44px] rounded-xl border border-stone-300 px-3 text-sm"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#1B4332] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Ask
            </button>
          </div>
          {quickReply && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700 whitespace-pre-wrap">
              {quickReply}
            </div>
          )}
        </form>
      </section>
    </div>
  );
};
