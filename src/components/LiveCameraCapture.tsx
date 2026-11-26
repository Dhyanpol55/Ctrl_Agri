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
import { compressAndAssessDataUrl, QualityAssessmentResult } from '../lib/offlineQueue.ts';

interface LiveCameraCaptureProps {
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
  ready: boolean;
  label: string;
}

export const LiveCameraCapture: React.FC<LiveCameraCaptureProps> = ({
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
    ready: false,
    label: 'Align crop inside frame...',
  });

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

  // Real-time lightweight frame sharpness & brightness readout (96x96 sample every 700ms)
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
      for (let y = 1; y < 95; y++) {
        for (let x = 1; x < 95; x++) {
          const idx = y * 96 + x;
          const lap = gray[idx - 96] + gray[idx + 96] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
          lapSum += lap;
          lapSq += lap * lap;
          n += 1;
        }
      }
      const meanLap = lapSum / n;
      const sharpness = Math.round(lapSq / n - meanLap * meanLap);

      let label = 'Ready · Good Light & Focus';
      let ready = true;
      if (brightness < 38) {
        label = 'Too Dark · Move to Daylight';
        ready = false;
      } else if (brightness > 232) {
        label = 'Too Bright · Reduce Glare';
        ready = false;
      } else if (sharpness < 24) {
        label = 'Hold Steady · Tap to Focus';
        ready = false;
      }

      setMeter({ brightness, sharpness, ready, label });
    }, 700);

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
          <span>LIVE DEVICE CAMERA · 15–25 CM</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-800 text-xs font-semibold text-stone-100 hover:bg-stone-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SwitchCamera className="w-3.5 h-3.5" />
            Switch Camera
          </button>
          <button
            type="button"
            aria-label="Close live camera"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] rounded-lg border border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Viewfinder */}
      {cameraError ? (
        <div className="p-6 text-center space-y-3 bg-stone-900">
          <AlertTriangle className="w-8 h-8 mx-auto text-amber-400" />
          <p className="text-xs sm:text-sm text-stone-200 max-w-md mx-auto">{cameraError}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-600 bg-stone-800 text-xs font-semibold text-white hover:bg-stone-700 cursor-pointer"
            >
              Retry Camera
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
              Upload Photo Instead
            </button>
          </div>
        </div>
      ) : (
        <div className="relative bg-black flex items-center justify-center min-h-[270px] max-h-[420px] overflow-hidden">
          {starting && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 text-xs text-stone-200 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Starting device camera...</span>
            </div>
          )}

          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full max-h-[420px] object-cover"
          />

          {/* Framing Corner Guides */}
          <div className="pointer-events-none absolute inset-6 sm:inset-8">
            <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-emerald-400" />
            <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-emerald-400" />
            <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-emerald-400" />
            <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-emerald-400" />
          </div>

          {/* Live Light & Sharpness Meter */}
          <div className="pointer-events-none absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-black/70 border border-white/15 text-[11px] font-mono tabular-nums">
            <span className={meter.ready ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
              {meter.label}
            </span>
            <span className="text-stone-300">
              Light {meter.brightness} · Focus {meter.sharpness}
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
            {capturing ? 'Capturing...' : 'Capture & Identify Crop'}
          </button>
          <button
            type="button"
            disabled={starting || capturing}
            onClick={() => void handleSnapFrame(true)}
            className="min-h-[44px] flex-1 px-4 py-2 rounded-xl bg-[#1B4332] text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            {capturing ? 'Scanning...' : 'Capture & Auto-Detect Problem'}
          </button>
        </div>
      )}
    </div>
  );
};
