import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Focus,
  ScanSearch,
  Sun,
  X,
} from 'lucide-react';
import { type Language, t } from '../shared/translations.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';
import healthyBlossomAssetUrl from '../assets/images/flower_healthy_blossom_1795686637011.jpg';

interface QuickStartTourModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onStartCapture: () => void;
}

type DistancePreset = 'ideal' | 'too_close' | 'too_far';
type LightingPreset = 'optimal' | 'backlit' | 'shadow';

const TOUR_STORAGE_KEY = 'bloomguard_quickstart_completed_v1';

const DISTANCE_SCENARIOS: Record<
  DistancePreset,
  {
    label: string;
    range: string;
    status: string;
    statusTone: string;
    scale: number;
    blurPx: number;
    tip: string;
  }
> = {
  ideal: {
    label: 'Ideal Distance',
    range: '15–25 cm',
    status: 'Sharp Focus · Crop & Symptoms Clear',
    statusTone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    scale: 1,
    blurPx: 0,
    tip: 'Fill 60–80% of the frame with the affected leaf, bud, flower, or fruit and tap to focus.',
  },
  too_close: {
    label: 'Too Close',
    range: '< 8 cm',
    status: 'Soft Macro Blur · Edges Cut Off',
    statusTone: 'text-amber-900 bg-amber-50 border-amber-200',
    scale: 1.48,
    blurPx: 2.2,
    tip: 'Phone lenses lose focus under 8 cm and hide surrounding stem and healthy tissue needed for crop ID.',
  },
  too_far: {
    label: 'Too Far',
    range: '> 60 cm',
    status: 'Low Detail · Background Clutter',
    statusTone: 'text-rose-900 bg-rose-50 border-rose-200',
    scale: 0.48,
    blurPx: 0.6,
    tip: 'From far away, soil and neighboring weeds dominate the frame, hiding mites, lesions, and fungal spots.',
  },
};

const LIGHTING_SCENARIOS: Record<
  LightingPreset,
  {
    label: string;
    brightnessScore: number;
    precheckLabel: string;
    statusTone: string;
    filterStyle: string;
    sunPosition: 'behind_user' | 'facing_camera' | 'blocked';
    tip: string;
  }
> = {
  optimal: {
    label: 'Sun Behind You',
    brightnessScore: 142,
    precheckLabel: 'Quality Check Passed',
    statusTone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    filterStyle: 'brightness(1.04) contrast(1.05)',
    sunPosition: 'behind_user',
    tip: 'Stand with the sun at your back or in bright open shade so leaf veins and flower colors look natural.',
  },
  backlit: {
    label: 'Facing the Sun',
    brightnessScore: 198,
    precheckLabel: 'Glare / Dark Silhouette Risk',
    statusTone: 'text-amber-900 bg-amber-50 border-amber-200',
    filterStyle: 'brightness(0.68) contrast(1.22)',
    sunPosition: 'facing_camera',
    tip: 'Pointing the lens toward the sun washes out the sky and turns leaves into dark silhouettes.',
  },
  shadow: {
    label: 'Hand Shadow / Dusk',
    brightnessScore: 38,
    precheckLabel: 'Rejected (Too Dark)',
    statusTone: 'text-rose-900 bg-rose-50 border-rose-200',
    filterStyle: 'brightness(0.42) contrast(0.92)',
    sunPosition: 'blocked',
    tip: 'Angle slightly sideways so your body and phone do not cast a dark shadow across the specimen.',
  },
};

export const QuickStartTourModal: React.FC<QuickStartTourModalProps> = ({
  open,
  lang,
  onClose,
  onStartCapture,
}) => {
  const [step, setStep] = useState<number>(0);
  const [distancePreset, setDistancePreset] = useState<DistancePreset>('ideal');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('optimal');
  const [completedBefore, setCompletedBefore] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(TOUR_STORAGE_KEY));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!open) return;
    setStep(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const markCompleted = () => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, new Date().toISOString());
      setCompletedBefore(true);
    } catch {
      // Ignore storage errors
    }
  };

  const handleDone = () => {
    markCompleted();
    onClose();
  };

  const handleTakePhotoNow = () => {
    markCompleted();
    onClose();
    onStartCapture();
  };

  const activeDistance = DISTANCE_SCENARIOS[distancePreset];
  const activeLighting = LIGHTING_SCENARIOS[lightingPreset];

  const [
    trDistLabel,
    trDistStatus,
    trDistTip,
    trLightLabel,
    trLightPrecheck,
    trLightTip,
    trStep0Title,
    trStep0Desc,
    trStep1Title,
    trStep1Desc,
    trLightChecklistTitle,
    trLightCheck1,
    trLightCheck2,
    trLightCheck3,
    trStep2Title,
    trStep2Desc,
    trCard1Title,
    trCard1Desc,
    trCard2Title,
    trCard2Desc,
    trCard3Title,
    trCard3Desc,
    trIdealLabel,
    trTooCloseLabel,
    trTooFarLabel,
    trSunBehindLabel,
    trFacingSunLabel,
    trShadowLabel,
  ] = useTranslatedTexts(
    [
      activeDistance.label,
      activeDistance.status,
      activeDistance.tip,
      activeLighting.label,
      activeLighting.precheckLabel,
      activeLighting.tip,
      'Position Your Camera 15–25 cm from the Crop',
      'Hold your phone steady about one hand-span (15–25 cm) away so the leaf, flower, or fruit fills the center frame. Test each distance below to see how clarity changes:',
      'Ensure Even Daylight & Avoid Glare or Shadows',
      'ScanWorkspace checks image brightness automatically before analyzing your crop. Compare lighting angles to see what produces the cleanest crop match:',
      'Field Checklist for Best Lighting',
      'Keep the sun behind your shoulder, shining onto the plant.',
      'Under harsh noon sun, shade the leaf slightly with your hand without blocking light completely.',
      'Keep fingers off the lens and away from petals or buds.',
      'Automatic Crop Identification & Real-World Problem Scan',
      'Once your photo is framed and lit clearly, ScanWorkspace runs three steps automatically so you get accurate results on any crop:',
      'Instant Blur & Brightness Check',
      'Verifies clarity right on your device before upload so you know immediately if a retake is needed.',
      'Pre-Diagnosis ML Crop Suggestion',
      'Suggests the likely crop species, botanical name, and plant part before diagnosis—tap any alternative match if needed.',
      'Real-World Disease, Pest & Stress Diagnosis',
      'Tap Detect Crop Problem Now to inspect blight, mildew, thrips, mites, nutrient deficiency, or weather stress with safe action steps.',
      DISTANCE_SCENARIOS.ideal.label,
      DISTANCE_SCENARIOS.too_close.label,
      DISTANCE_SCENARIOS.too_far.label,
      LIGHTING_SCENARIOS.optimal.label,
      LIGHTING_SCENARIOS.backlit.label,
      LIGHTING_SCENARIOS.shadow.label,
    ],
    lang
  );

  const distBtnLabels: Record<DistancePreset, string> = {
    ideal: trIdealLabel,
    too_close: trTooCloseLabel,
    too_far: trTooFarLabel,
  };
  const lightBtnLabels: Record<LightingPreset, string> = {
    optimal: trSunBehindLabel,
    backlit: trFacingSunLabel,
    shadow: trShadowLabel,
  };

  const stepsMeta = [
    { id: 0, title: t(lang, 'tourStep1Tab'), icon: Focus },
    { id: 1, title: t(lang, 'tourStep2Tab'), icon: Sun },
    { id: 2, title: t(lang, 'tourStep3Tab'), icon: ScanSearch },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quickstart-tour-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-stone-200 bg-[#FAF9F5]">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-800">
              {t(lang, 'quickStartTour')} ·{' '}
              <span className="tabular-nums">{step + 1} / 3</span>
              {completedBefore ? ' · ✓' : ''}
            </div>
            <h2 id="quickstart-tour-title" className="text-lg sm:text-xl font-bold text-[#13261E] mt-0.5">
              {t(lang, 'tourTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Start Tour"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-stone-200 bg-white text-stone-600 hover:text-stone-900 hover:bg-stone-50 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Navigation Tabs */}
        <div className="grid grid-cols-3 border-b border-stone-200 bg-white">
          {stepsMeta.map((item) => {
            const Icon = item.icon;
            const active = step === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                className={`min-h-[44px] px-2 sm:px-3 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1B4332] text-[#13261E] bg-emerald-50/40'
                    : 'border-transparent text-stone-600 hover:text-stone-800 hover:bg-stone-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.title}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {step === 0 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#13261E]">
                  {trStep0Title}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {trStep0Desc}
                </p>
              </div>

              {/* Interactive Distance Switcher */}
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(DISTANCE_SCENARIOS) as DistancePreset[]).map((presetKey) => {
                  const item = DISTANCE_SCENARIOS[presetKey];
                  const selected = distancePreset === presetKey;
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() => setDistancePreset(presetKey)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#1B4332] bg-[#1B4332] text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <div className="text-xs font-semibold">{distBtnLabels[presetKey]}</div>
                      <div className={`text-[11px] font-mono tabular-nums ${selected ? 'text-emerald-100' : 'text-stone-600'}`}>
                        {item.range}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Interactive SVG Viewfinder Preview */}
              <div className="rounded-2xl border border-stone-200 bg-stone-950 p-4 text-white">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-[11px] font-mono">
                  <span className="text-stone-300">{activeDistance.range}</span>
                  <span className={`px-2 py-0.5 rounded-md border font-sans font-semibold ${activeDistance.statusTone}`}>
                    {trDistStatus}
                  </span>
                </div>

                <div className="relative h-48 rounded-xl bg-gradient-to-b from-stone-900 to-stone-800 border border-stone-700 overflow-hidden flex items-center justify-center">
                  {/* Viewfinder Corner Reticle */}
                  <div className="pointer-events-none absolute inset-5">
                    <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-emerald-400" />
                    <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-emerald-400" />
                    <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-emerald-400" />
                    <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-emerald-400" />
                  </div>

                  {/* Crop Specimen Vector */}
                  <svg
                    viewBox="0 0 180 140"
                    className="w-44 h-36 transition-all duration-300"
                    style={{
                      transform: `scale(${activeDistance.scale})`,
                      filter: activeDistance.blurPx ? `blur(${activeDistance.blurPx}px)` : 'none',
                    }}
                    aria-hidden="true"
                  >
                    {/* Stem */}
                    <path d="M90 132 C90 105, 88 85, 90 60" stroke="#3f8f4d" strokeWidth="5" fill="none" strokeLinecap="round" />
                    {/* Left Leaf */}
                    <path d="M88 94 C55 88, 34 68, 38 52 C58 50, 80 68, 88 94 Z" fill="#2d7a47" stroke="#6ee7b7" strokeWidth="1.2" />
                    <path d="M84 90 L46 58" stroke="#86efac" strokeWidth="1" opacity="0.7" />
                    {/* Right Leaf */}
                    <path d="M92 88 C124 80, 144 62, 138 46 C118 46, 98 64, 92 88 Z" fill="#256d3d" stroke="#6ee7b7" strokeWidth="1.2" />
                    <path d="M95 84 L132 52" stroke="#86efac" strokeWidth="1" opacity="0.7" />
                    {/* Flower / Blossom */}
                    <circle cx="90" cy="48" r="16" fill="#f59e0b" />
                    <circle cx="76" cy="44" r="10" fill="#fbbf24" />
                    <circle cx="104" cy="44" r="10" fill="#fbbf24" />
                    <circle cx="90" cy="34" r="10" fill="#fcd34d" />
                    <circle cx="90" cy="48" r="7" fill="#78350f" />
                    {/* Subtle Leaf Spot Marker */}
                    <circle cx="62" cy="68" r="3.5" fill="#92400e" stroke="#fde68a" strokeWidth="0.8" />
                  </svg>

                  {/* Center Focus Ring */}
                  <div
                    className={`pointer-events-none w-14 h-14 rounded-full border-2 ${
                      distancePreset === 'ideal' ? 'border-emerald-400' : 'border-amber-400/70 border-dashed'
                    }`}
                  />
                </div>

                <p className="mt-3 text-xs text-stone-200 leading-relaxed">{trDistTip}</p>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#13261E]">
                  {trStep1Title}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {trStep1Desc}
                </p>
              </div>

              {/* Interactive Lighting Switcher */}
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(LIGHTING_SCENARIOS) as LightingPreset[]).map((presetKey) => {
                  const item = LIGHTING_SCENARIOS[presetKey];
                  const selected = lightingPreset === presetKey;
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() => setLightingPreset(presetKey)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#1B4332] bg-[#1B4332] text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <div className="text-xs font-semibold">{lightBtnLabels[presetKey]}</div>
                      <div className={`text-[11px] font-mono tabular-nums ${selected ? 'text-emerald-100' : 'text-stone-600'}`}>
                        {item.brightnessScore} / 255
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Lighting Comparison Card */}
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-stone-700 tabular-nums">
                    <strong>{activeLighting.brightnessScore}</strong> / 255
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-md border font-semibold ${activeLighting.statusTone}`}>
                    {trLightPrecheck}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div className="relative h-40 rounded-xl overflow-hidden border border-stone-200 bg-stone-900 flex items-center justify-center">
                    <img
                      src={healthyBlossomAssetUrl}
                      alt="Crop lighting preview"
                      className="w-full h-full object-cover transition-all duration-300"
                      style={{ filter: activeLighting.filterStyle }}
                    />
                    {activeLighting.sunPosition === 'facing_camera' && (
                      <div className="absolute top-2 right-2 w-12 h-12 rounded-full bg-amber-200/80 blur-md pointer-events-none" />
                    )}
                    {activeLighting.sunPosition === 'blocked' && (
                      <div className="absolute inset-0 bg-gradient-to-tr from-black/75 via-black/45 to-transparent pointer-events-none" />
                    )}
                  </div>

                  <div className="space-y-2.5 text-xs text-stone-700">
                    <div className="font-semibold text-[#13261E]">{trLightChecklistTitle}</div>
                    <ul className="space-y-1.5">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>{trLightCheck1}</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>{trLightCheck2}</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>{trLightCheck3}</span>
                      </li>
                    </ul>
                  </div>
                </div>

                <p className="text-xs text-stone-700 bg-white border border-stone-200 rounded-xl px-3 py-2.5 leading-relaxed">
                  {trLightTip}
                </p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#13261E]">
                  {trStep2Title}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {trStep2Desc}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-[#1B4332] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#13261E]">{trCard1Title}</div>
                    <p className="text-xs text-stone-600 mt-0.5">
                      {trCard1Desc}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-[#1B4332] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#13261E]">{trCard2Title}</div>
                    <p className="text-xs text-stone-600 mt-0.5">
                      {trCard2Desc}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-[#1B4332] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#13261E]">{trCard3Title}</div>
                    <p className="text-xs text-stone-600 mt-0.5">
                      {trCard3Desc}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-4 border-t border-stone-200 bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (step > 0 ? setStep((s) => s - 1) : onClose())}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {step > 0 ? (
              <>
                <ArrowLeft className="w-4 h-4" />
                {t(lang, 'tourBack')}
              </>
            ) : (
              t(lang, 'tourSkip')
            )}
          </button>

          <div className="flex items-center gap-2">
            {step < 2 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(2, s + 1))}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#13261E] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {t(lang, 'tourNext')}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleDone}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#13261E] hover:bg-stone-50 cursor-pointer"
                >
                  {t(lang, 'tourDone')}
                </button>
                <button
                  type="button"
                  onClick={handleTakePhotoNow}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#13261E] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  {t(lang, 'tourTakeNow')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
