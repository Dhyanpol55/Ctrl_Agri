import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Loader2,
  Sparkles,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import { compressAndAssessDataUrl, type QualityAssessmentResult } from '../lib/imageQuality.ts';
import { type Language, t } from '../shared/translations.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

interface LiveCameraCaptureProps {
  lang?: Language;
  lowDataMode: boolean;
  onCapture: (result: {
    dataUrl: string;
    byteSize: number;
    quality: QualityAssessmentResult;
    autoDetect: boolean;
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
  onCapture,
  onClose,
  onFallbackUpload,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState<boolean>(true);
  const [capturing, setCapturing] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');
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

      const rawDataUrl = capCanvas.toDataURL('image/jpeg', 0.92);
      const processed = await compressAndAssessDataUrl(rawDataUrl, lowDataMode);
      stopStream();
      onCapture({ ...processed, autoDetect });
    } catch (err: any) {
      setCameraError(err?.message || 'Failed to capture photo from camera.');
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="rounded-2xl border border-stone-300 bg-stone-950 text-white overflow-hidden space-y-0">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-stone-900 border-b border-stone-800">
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

      {/* Viewfinder */}
      {cameraError ? (
        <div className="p-6 text-center space-y-3 bg-stone-900">
          <AlertTriangle className="w-8 h-8 mx-auto text-amber-400" />
          <p className="text-xs sm:text-sm text-stone-200 max-w-md mx-auto">{trCameraError || cameraError}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-600 bg-stone-800 text-xs font-semibold text-white hover:bg-stone-700 cursor-pointer"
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
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-xs font-semibold text-white hover:bg-emerald-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              {t(lang, 'uploadPhotoInstead')}
            </button>
          </div>
        </div>
      ) : (
        <div className="relative bg-black flex items-center justify-center min-h-[290px] max-h-[430px] overflow-hidden">
          {starting && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 text-xs text-stone-200 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>{t(lang, 'startingCamera')}</span>
            </div>
          )}

          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full max-h-[430px] object-cover"
          />

          {/* Smart Live Framing Feedback HUD (Top Overlay) */}
          <div className="pointer-events-none absolute top-3 inset-x-3 flex justify-center">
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

          {/* Center Target Reticle + Corner Framing Guides */}
          <div className="pointer-events-none absolute inset-8 sm:inset-10 flex items-center justify-center">
            <div
              className={`w-40 h-40 sm:w-48 sm:h-48 rounded-2xl border-2 border-dashed transition-colors ${
                meter.ready ? 'border-emerald-400/80' : 'border-amber-400/80'
              }`}
            />
            <div className={`absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
            <div className={`absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
            <div className={`absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
            <div className={`absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 ${meter.ready ? 'border-emerald-400' : 'border-amber-400'}`} />
          </div>

          {/* Live Light & Sharpness Meter */}
          <div className="pointer-events-none absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-black/75 border border-white/15 text-[11px] font-mono tabular-nums">
            <span className={meter.ready ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
              {meter.ready ? t(lang, 'readyToCapture') : t(lang, 'adjustFraming')}
            </span>
            <span className="text-stone-300">
              {meter.brightness} · {meter.sharpness} · {meter.centerDetail}
            </span>
          </div>
        </div>
      )}

      {/* Action Controls */}
      {!cameraError && (
        <div className="px-4 py-3 bg-stone-900 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2">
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
