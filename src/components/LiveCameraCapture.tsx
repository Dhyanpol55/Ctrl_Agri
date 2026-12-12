import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ChevronDown,
  Image as ImageIcon,
  Loader2,
  Mic,
  ScanSearch,
  Sparkles,
  Square,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { startAudioNoteRecorder } from '../lib/audioClient.ts';
import { compressAndAssessCanvas, type QualityAssessmentResult } from '../lib/imageQuality.ts';
import { type Language, t } from '../shared/translations.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

interface LiveCameraCaptureProps {
  lang?: Language;
  lowDataMode: boolean;
  activePlotLabel?: string;
  plots?: Array<{ id: number | string; name: string; crop?: string }>;
  selectedPlotId?: string;
  onSelectPlot?: (plotId: string) => void;
  latestObsSummary?: {
    crop: string;
    problemName: string;
    confPct: number;
    explanation: string;
    isHealthy: boolean;
  } | null;
  onViewReport?: () => void;
  onCapture: (result: {
    dataUrl: string;
    byteSize: number;
    mimeType?: 'image/webp' | 'image/jpeg';
    quality: QualityAssessmentResult;
    autoDetect: boolean;
    queryNote?: string;
  }) => void;
  onClose: () => void;
  onFallbackUpload: () => void;
}

interface LiveMeterState {
  brightness: number;
  sharpness: number;
  centerDetail: number;
  ready: boolean;
  label: string;
  hint: string;
}

export const LiveCameraCapture: React.FC<LiveCameraCaptureProps> = ({
  lang = 'en',
  lowDataMode,
  activePlotLabel = 'Auto-Detect Crop',
  plots = [],
  selectedPlotId = '',
  onSelectPlot,
  latestObsSummary,
  onViewReport,
  onCapture,
  onClose,
  onFallbackUpload,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const voiceRecorderRef = useRef<{ stop: () => Promise<{ base64: string; mimeType: string }> } | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState<boolean>(true);
  const [capturing, setCapturing] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [queryText, setQueryText] = useState<string>('');
  const [listeningVoice, setListeningVoice] = useState<boolean>(false);
  const [transcribingVoice, setTranscribingVoice] = useState<boolean>(false);
  const [plotMenuOpen, setPlotMenuOpen] = useState<boolean>(false);
  const [meter, setMeter] = useState<LiveMeterState>({
    brightness: 0,
    sharpness: 0,
    centerDetail: 0,
    ready: false,
    label: 'Center leaf or flower inside target box...',
    hint: 'Hold phone 15–25 cm away',
  });
  const [trMeterLabel, trMeterHint, trCameraError] = useTranslatedTexts(
    [meter.label, meter.hint, cameraError],
    lang
  );

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setStarting(true);
      setCameraError('');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStarting(false);
        setCameraError('Live camera access is unavailable in this browser. Please upload a photo instead.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err: any) {
        const msg =
          err?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser bar or upload a photo.'
            : err?.name === 'NotFoundError'
              ? 'No device camera found. Use photo upload instead.'
              : err?.message || 'Could not start device camera.';
        setCameraError(msg);
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    void startCamera(facingMode);
    return () => {
      stopStream();
      if (voiceRecorderRef.current) {
        void voiceRecorderRef.current.stop().catch(() => {});
        voiceRecorderRef.current = null;
      }
    };
  }, [facingMode, startCamera, stopStream]);

  // Real-time lightweight frame sharpness, brightness & center-target detail readout (96x96 sample every 600ms)
  useEffect(() => {
    if (starting || cameraError) return;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 96;
    sampleCanvas.height = 96;
    const ctx = sampleCanvas.getContext('2d');
    if (!ctx) return;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) return;

      ctx.drawImage(video, 0, 0, 96, 96);
      const pixels = ctx.getImageData(0, 0, 96, 96).data;
      const gray = new Float32Array(96 * 96);
      let brightSum = 0;

      for (let i = 0; i < 96 * 96; i++) {
        const luma = 0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2];
        gray[i] = luma;
        brightSum += luma;
      }

      const brightness = Math.round(brightSum / (96 * 96));
      let lapSum = 0;
      let lapSq = 0;
      let n = 0;
      let centerLapSq = 0;
      let centerLapSum = 0;
      let centerN = 0;

      for (let y = 1; y < 95; y++) {
        for (let x = 1; x < 95; x++) {
          const idx = y * 96 + x;
          const lap = gray[idx - 96] + gray[idx + 96] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
          lapSum += lap;
          lapSq += lap * lap;
          n += 1;
          if (x >= 24 && x <= 72 && y >= 24 && y <= 72) {
            centerLapSum += lap;
            centerLapSq += lap * lap;
            centerN += 1;
          }
        }
      }
      const meanLap = lapSum / n;
      const sharpness = Math.round(lapSq / n - meanLap * meanLap);
      const centerMeanLap = centerLapSum / Math.max(1, centerN);
      const centerDetail = Math.round(centerLapSq / Math.max(1, centerN) - centerMeanLap * centerMeanLap);

      let label = 'Framing & light ideal · Tap Capture';
      let hint = '15–25 cm distance looks crisp';
      let ready = true;
      if (brightness < 40) {
        label = 'Too dark — move to daylight';
        hint = 'Step out of shade or turn plant toward sun';
        ready = false;
      } else if (brightness > 230) {
        label = 'Too bright — reduce glare';
        hint = 'Shade harsh midday sun slightly with your body';
        ready = false;
      } else if (sharpness < 22) {
        label = 'Focus blurry — hold steady';
        hint = 'Wait 1 second for autofocus to lock';
        ready = false;
      } else if (centerDetail < 16) {
        label = 'Move closer — subject too small';
        hint = 'Bring leaf or flower inside center target ring';
        ready = false;
      }

      setMeter({ brightness, sharpness, centerDetail, ready, label, hint });
    }, 600);

    return () => window.clearInterval(timer);
  }, [starting, cameraError]);

  const handleSnapFrame = async (autoDetect: boolean) => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) return;
    setCapturing(true);
    try {
      const capCanvas = document.createElement('canvas');
      capCanvas.width = video.videoWidth;
      capCanvas.height = video.videoHeight;
      const ctx = capCanvas.getContext('2d');
      if (!ctx) throw new Error('Could not capture camera frame.');
      ctx.drawImage(video, 0, 0, capCanvas.width, capCanvas.height);

      const processed = await compressAndAssessCanvas(capCanvas, lowDataMode);
      stopStream();
      onCapture({
        ...processed,
        autoDetect,
        queryNote: queryText.trim() || undefined,
      });
    } catch (err: any) {
      setCameraError(err?.message || 'Failed to capture photo from camera.');
    } finally {
      setCapturing(false);
    }
  };

  const handleToggleVoiceQuery = async () => {
    if (transcribingVoice) return;
    if (listeningVoice && voiceRecorderRef.current) {
      setListeningVoice(false);
      setTranscribingVoice(true);
      try {
        const { base64, mimeType } = await voiceRecorderRef.current.stop();
        voiceRecorderRef.current = null;
        const res = await apiFetch('/api/v1/audio/transcribe', {
          method: 'POST',
          body: JSON.stringify({
            audioBase64: base64,
            mimeType,
            languageHint: lang,
          }),
        });
        const spoken = String(res?.transcript || '').trim();
        if (spoken) {
          setQueryText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
        }
      } catch {
        // Ignore transcription interruption
      } finally {
        setTranscribingVoice(false);
      }
      return;
    }

    try {
      voiceRecorderRef.current = await startAudioNoteRecorder();
      setListeningVoice(true);
    } catch {
      setListeningVoice(false);
    }
  };

  const quickPromptChips = [
    'How to treat boron?',
    'Check for pests',
    'Check early flower drop',
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#111412] text-[#E2E3DF] flex flex-col justify-between overflow-hidden lg:static lg:inset-auto lg:z-auto lg:rounded-2xl lg:border lg:border-stone-300 lg:bg-stone-950 lg:text-white lg:block lg:space-y-0">
      {/* MOBILE & TABLET TOP OVERLAY CONTROLS (< 1024px) */}
      <header className="lg:hidden relative z-30 px-4 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Close scanner"
          onClick={() => {
            stopStream();
            onClose();
          }}
          className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#282B29]/90 text-[#E2E3DF] hover:bg-[#373A38] smooth-transition cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Active Plot / Crop Selector Pill */}
        <div className="relative">
          <button
            type="button"
            onClick={() => plots.length > 0 && setPlotMenuOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#282B29]/90 text-[#E2E3DF] border border-[#414943] text-xs font-semibold cursor-pointer max-w-[210px]"
          >
            <span className="w-2 h-2 rounded-full bg-[#A3D1B7] shrink-0" aria-hidden="true" />
            <span className="truncate">{activePlotLabel}</span>
            {plots.length > 0 && <ChevronDown className="w-3.5 h-3.5 text-[#C1C8C2] shrink-0" />}
          </button>

          {plotMenuOpen && plots.length > 0 && onSelectPlot && (
            <div className="absolute left-1/2 -translate-x-1/2 top-11 w-56 rounded-2xl bg-[#1E201E] border border-[#414943] shadow-xl p-1.5 z-40">
              <button
                type="button"
                onClick={() => {
                  onSelectPlot('');
                  setPlotMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  !selectedPlotId
                    ? 'bg-[#16422F] text-[#CCFCE0]'
                    : 'text-[#E2E3DF] hover:bg-[#282B29]'
                }`}
              >
                Auto-Detect Crop
              </button>
              {plots.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelectPlot(String(p.id));
                    setPlotMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold truncate cursor-pointer ${
                    String(selectedPlotId) === String(p.id)
                      ? 'bg-[#16422F] text-[#CCFCE0]'
                      : 'text-[#E2E3DF] hover:bg-[#282B29]'
                  }`}
                >
                  {p.name}
                  {p.crop ? ` · ${p.crop}` : ''}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label={t(lang, 'switchCamera')}
          onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
          className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#282B29]/90 text-[#E2E3DF] hover:bg-[#373A38] smooth-transition cursor-pointer shrink-0"
        >
          <SwitchCamera className="w-5 h-5" />
        </button>
      </header>

      {/* DESKTOP TOP BAR (>= 1024px) — Preserved Unchanged */}
      <div className="hidden lg:flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-stone-900 border-b border-stone-800">
        <div className="flex items-center gap-2 text-xs font-mono">
          <Camera className="w-4 h-4 text-emerald-400" />
          <span>{t(lang, 'smartFieldCamera')}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-700 bg-stone-800 text-xs font-semibold text-stone-100 hover:bg-stone-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SwitchCamera className="w-4 h-4" />
            {t(lang, 'switchCamera')}
          </button>
          <button
            type="button"
            aria-label="Close live camera"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* VIEWFINDER (Full-bleed background on Mobile/Tablet, inline card stage on Desktop) */}
      {cameraError ? (
        <div className="relative z-20 flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 bg-[#111412] lg:bg-stone-900 lg:flex-none">
          <AlertTriangle className="w-10 h-10 mx-auto text-amber-400" />
          <p className="text-sm text-stone-200 max-w-md mx-auto">{trCameraError || cameraError}</p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              className="min-h-[44px] px-5 py-2 rounded-full lg:rounded-xl border border-stone-600 bg-stone-800 text-xs font-semibold text-white hover:bg-stone-700 cursor-pointer"
            >
              {t(lang, 'retryCamera')}
            </button>
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
                onFallbackUpload();
              }}
              className="min-h-[44px] px-5 py-2 rounded-full lg:rounded-xl bg-[#A3D1B7] text-[#093825] lg:bg-[#1B4332] lg:text-white text-xs font-semibold hover:brightness-95 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              {t(lang, 'uploadPhotoInstead')}
            </button>
          </div>
        </div>
      ) : (
        <div className="absolute inset-0 z-0 bg-black flex items-center justify-center overflow-hidden lg:relative lg:inset-auto lg:min-h-[290px] lg:max-h-[430px]">
          {starting && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/75 text-xs text-stone-200 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#A3D1B7]" />
              <span>{t(lang, 'startingCamera')}</span>
            </div>
          )}

          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover lg:max-h-[430px]"
          />

          {/* Mobile & Tablet Top/Bottom Gradient Scrims */}
          <div className="lg:hidden pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#0C0F0D] to-transparent opacity-80" />
          <div className="lg:hidden pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-[#0C0F0D] via-[#0C0F0D] to-transparent opacity-90" />

          {/* Desktop Smart Live Framing Feedback HUD */}
          <div className="hidden lg:flex pointer-events-none absolute top-3 inset-x-3 justify-center">
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold shadow-md backdrop-blur-sm text-center ${
                meter.ready
                  ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
                  : 'bg-amber-950/85 border-amber-400/70 text-amber-200'
              }`}
            >
              <div>{trMeterLabel || meter.label}</div>
              <div className="text-[10px] font-normal opacity-90">{trMeterHint || meter.hint}</div>
            </div>
          </div>

          {/* Desktop Center Target Reticle */}
          <div className="hidden lg:flex pointer-events-none absolute inset-10 items-center justify-center">
            <div
              className={`w-48 h-48 rounded-2xl border-2 border-dashed transition-colors ${
                meter.ready ? 'border-emerald-400/80' : 'border-amber-400/80'
              }`}
            />
            <div className={`absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
            <div className={`absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
            <div className={`absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
            <div className={`absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
          </div>

          {/* Desktop Live Light & Sharpness Meter */}
          <div className="hidden lg:flex pointer-events-none absolute bottom-3 inset-x-3 flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-black/75 border border-white/15 text-[11px] font-mono tabular-nums">
            <span className={meter.ready ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
              {meter.ready ? t(lang, 'readyToCapture') : t(lang, 'adjustFraming')}
            </span>
            <span className="text-stone-300">
              {meter.brightness} · {meter.sharpness} · {meter.centerDetail}
            </span>
          </div>
        </div>
      )}

      {/* MOBILE & TABLET CENTER SCANNER RETICLE FRAME (< 1024px) */}
      {!cameraError && (
        <div className="lg:hidden relative z-10 flex-1 flex items-center justify-center px-6 py-4 pointer-events-none">
          <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
            <span
              className={`absolute top-0 left-0 w-9 h-9 border-t-4 border-l-4 rounded-tl-xl transition-colors ${
                meter.ready ? 'border-[#A3D1B7]' : 'border-amber-300'
              }`}
            />
            <span
              className={`absolute top-0 right-0 w-9 h-9 border-t-4 border-r-4 rounded-tr-xl transition-colors ${
                meter.ready ? 'border-[#A3D1B7]' : 'border-amber-300'
              }`}
            />
            <span
              className={`absolute bottom-0 left-0 w-9 h-9 border-b-4 border-l-4 rounded-bl-xl transition-colors ${
                meter.ready ? 'border-[#A3D1B7]' : 'border-amber-300'
              }`}
            />
            <span
              className={`absolute bottom-0 right-0 w-9 h-9 border-b-4 border-r-4 rounded-br-xl transition-colors ${
                meter.ready ? 'border-[#A3D1B7]' : 'border-amber-300'
              }`}
            />

            <div className="px-3 py-1.5 rounded-full bg-[#0C0F0D]/85 border border-[#414943] flex items-center gap-1.5 max-w-[90%]">
              <Sparkles className="w-3.5 h-3.5 text-[#A3D1B7] shrink-0" />
              <span className="text-xs font-semibold text-[#E2E3DF] truncate">
                {trMeterLabel || meter.label}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE & TABLET BOTTOM FLOATING SCAN DOCK (< 1024px) */}
      <section
        aria-label="Scanner Quick Controls"
        className="lg:hidden relative z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-3 max-w-md w-full mx-auto"
      >
        {/* Optional Floating Summary Card when an existing observation exists */}
        {latestObsSummary && onViewReport && (
          <article className="rounded-2xl bg-white text-[#1A1C1A] border border-[#C1C8C2] p-3.5 shadow-lg flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#002B1B]">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>BloomGuard Vision</span>
                  <span className="font-mono text-[#414943] tabular-nums">{latestObsSummary.confPct}%</span>
                </div>
                <h2 className="font-display text-base font-bold text-[#1A1C1A] truncate capitalize mt-0.5">
                  {latestObsSummary.problemName}
                </h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                  latestObsSummary.isHealthy
                    ? 'bg-[#CAECBC] text-[#1C3716]'
                    : 'bg-[#FFEDE3] text-[#6E3900]'
                }`}
              >
                {latestObsSummary.isHealthy ? 'Healthy' : 'Action Needed'}
              </span>
            </div>
            {latestObsSummary.explanation && (
              <p className="text-xs text-[#414943] line-clamp-2">{latestObsSummary.explanation}</p>
            )}
            <button
              type="button"
              onClick={() => {
                stopStream();
                onViewReport();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full bg-[#002B1B] text-white text-xs font-semibold hover:bg-[#16422F] cursor-pointer"
            >
              <span>View Full Report</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </article>
        )}

        {/* Quick Prompt Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {quickPromptChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setQueryText(chip)}
              className="shrink-0 inline-flex items-center min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#282B29] text-[#E2E3DF] border border-[#414943] text-xs font-semibold hover:bg-[#373A38] cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Search & Capture Bar */}
        <div className="rounded-full bg-[#282B29] border border-[#414943] p-1.5 pl-2.5 flex items-center gap-1.5 shadow-xl">
          <button
            type="button"
            aria-label="Upload photo from gallery"
            onClick={() => {
              stopStream();
              onClose();
              onFallbackUpload();
            }}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full text-[#C1C8C2] hover:bg-[#373A38] hover:text-[#E2E3DF] shrink-0 cursor-pointer"
          >
            <ImageIcon className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Ask BloomGuard about this plant..."
            aria-label="Ask BloomGuard about this plant"
            className="flex-1 min-w-0 bg-transparent border-0 text-sm text-[#E2E3DF] placeholder:text-[#C1C8C2] focus:outline-none px-1"
          />

          <button
            type="button"
            disabled={transcribingVoice}
            aria-label={listeningVoice ? 'Stop voice search' : 'Voice search'}
            onClick={() => void handleToggleVoiceQuery()}
            className={`inline-flex items-center justify-center w-10 h-10 rounded-full shrink-0 cursor-pointer disabled:opacity-60 ${
              listeningVoice
                ? 'bg-rose-600 text-white animate-pulse'
                : 'text-[#A3D1B7] hover:bg-[#373A38]'
            }`}
          >
            {transcribingVoice ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : listeningVoice ? (
              <Square className="w-4 h-4" />
            ) : (
              <Mic className="w-5 h-5" />
            )}
          </button>

          <button
            type="button"
            disabled={starting || capturing || Boolean(cameraError)}
            aria-label="Capture and scan"
            onClick={() => void handleSnapFrame(true)}
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#A3D1B7] text-[#093825] hover:brightness-95 active:scale-95 disabled:opacity-50 smooth-transition shrink-0 cursor-pointer"
          >
            {capturing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <ScanSearch className="w-5 h-5" />
            )}
          </button>
        </div>
      </section>

      {/* DESKTOP ACTION CONTROLS (>= 1024px) — Preserved Unchanged */}
      {!cameraError && (
        <div className="hidden lg:flex px-4 py-3 bg-stone-900 border-t border-stone-800 flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={starting || capturing}
            onClick={() => void handleSnapFrame(false)}
            className="min-h-[44px] flex-1 px-4 py-2 rounded-xl border border-stone-600 bg-stone-800 text-xs font-semibold text-white hover:bg-stone-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            {capturing ? t(lang, 'capturingBtn') : t(lang, 'captureIdentifyCrop')}
          </button>
          <button
            type="button"
            disabled={starting || capturing}
            onClick={() => void handleSnapFrame(true)}
            className="min-h-[44px] flex-1 px-4 py-2 rounded-xl bg-[#1B4332] text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            {capturing ? t(lang, 'scanningBtn') : t(lang, 'captureAutoDetect')}
          </button>
        </div>
      )}
    </div>
  );
};
