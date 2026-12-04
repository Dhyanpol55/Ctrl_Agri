import React, { useMemo } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { type Language } from '../shared/translations.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

export interface GrowthStageOption {
  id: string;
  labelEn: string;
  labelKn: string;
}

interface GrowthStageTimelineProps {
  stages: GrowthStageOption[];
  value: string;
  manualMode: boolean;
  isAutoCropMode: boolean;
  aiSuggestedStage?: string;
  lang: Language;
  cropName?: string;
  onChange: (stageId: string) => void;
  onResetAuto?: () => void;
}

const STAGE_SHORT_META: Record<
  string,
  { shortEn: string; hintEn: string }
> = {
  seedling: {
    shortEn: 'Seedling',
    hintEn: 'Tender roots & cotyledons — sensitive to damping-off and excess moisture.',
  },
  vegetative: {
    shortEn: 'Vegetative',
    hintEn: 'Active leaf & stem expansion — watch foliar spots, sucking pests, and nitrogen balance.',
  },
  bud_initiation: {
    shortEn: 'Budding',
    hintEn: 'Early floral bud formation — thrips, borers, and micronutrient gaps show up here first.',
  },
  flowering: {
    shortEn: 'Flowering',
    hintEn: 'Peak pollination window — high sensitivity to >35°C heat, >85% humidity, and blossom drop.',
  },
  fruit_set: {
    shortEn: 'Fruit / Pod',
    hintEn: 'Post-pollination fruit or pod fill — check blossom-end rot, borers, and calcium uptake.',
  },
  maturity: {
    shortEn: 'Maturity',
    hintEn: 'Pre-harvest ripening — observe pre-harvest spray intervals (PHI) and storage rot risks.',
  },
};

function StageBotanicalIcon({ stageId, active }: { stageId: string; active: boolean }) {
  const stroke = active ? '#FFFFFF' : '#1B4332';
  const fillSoft = active ? 'rgba(255,255,255,0.22)' : 'rgba(45,106,79,0.12)';
  switch (stageId) {
    case 'seedling':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path d="M12 20V11" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 12C8.5 12 6.5 9.5 6.5 7C9.5 7 11.5 9 12 12Z" fill={fillSoft} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M12 11C15 11 17 8.8 17 6.5C14.3 6.5 12.4 8.4 12 11Z" fill={fillSoft} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M8 20H16" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'vegetative':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path d="M12 20V5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 14C7.5 14 5 11 5.5 7.5C9.5 7.5 11.5 10 12 14Z" fill={fillSoft} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M12 10.5C16.2 10.5 18.5 7.8 18 4.5C14.2 4.5 12.4 7 12 10.5Z" fill={fillSoft} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'bud_initiation':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path d="M12 20V12" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 12C9 12 7.5 9 12 4.5C16.5 9 15 12 12 12Z" fill={fillSoft} stroke={stroke} strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M9 15C10.5 13.5 13.5 13.5 15 15" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'flowering':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path d="M12 21V14" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="8.5" r="2.2" fill={active ? '#FCD34D' : '#B45309'} />
          <path d="M12 3.5C13.4 3.5 14.2 5 13.4 6.3C14.8 6 16.4 7 16 8.6C16.8 9.8 15.8 11.5 14.2 11.2C14.2 12.7 12.8 13.7 12 12.8C11.2 13.7 9.8 12.7 9.8 11.2C8.2 11.5 7.2 9.8 8 8.6C7.6 7 9.2 6 10.6 6.3C9.8 5 10.6 3.5 12 3.5Z" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case 'fruit_set':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path d="M12 6V4M12 6C10.2 6 9 7.2 9 7.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M12 7.5C8.2 7.5 6 10.5 6.3 14.2C6.6 17.6 9 20 12 20C15 20 17.4 17.6 17.7 14.2C18 10.5 15.8 7.5 12 7.5Z" fill={fillSoft} stroke={stroke} strokeWidth="1.7" />
        </svg>
      );
    case 'maturity':
    default:
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path d="M6 15.5C6 11.5 9 8.5 13 8.5H18V12.5C18 16.5 15 19.5 11 19.5H6V15.5Z" fill={fillSoft} stroke={stroke} strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M10 15.5L15 10.5M9 5.5L11 7M15 4.5L14.5 6.5" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
}

export const GrowthStageTimeline: React.FC<GrowthStageTimelineProps> = ({
  stages,
  value,
  manualMode,
  isAutoCropMode,
  aiSuggestedStage,
  lang,
  cropName,
  onChange,
  onResetAuto,
}) => {
  const safeStages = stages.length > 0 ? stages : [];
  const activeIdx = Math.max(
    0,
    safeStages.findIndex((s) => s.id === value)
  );
  const currentStage = safeStages[activeIdx] || safeStages[0];
  const progressPct =
    safeStages.length > 1 ? (activeIdx / (safeStages.length - 1)) * 100 : 0;

  const activeMeta = STAGE_SHORT_META[currentStage?.id || 'flowering'] || {
    shortEn: currentStage?.labelEn || 'Flowering',
    hintEn: 'Selected plant stage is attached as structured metadata to guide AI diagnosis and weather thresholds.',
  };

  const stageShortLabels = useMemo(
    () =>
      safeStages.map((s) =>
        lang === 'kn'
          ? s.labelKn.split('/')[0].trim()
          : STAGE_SHORT_META[s.id]?.shortEn || s.labelEn.split('/')[0].trim()
      ),
    [safeStages, lang]
  );

  const [
    trTitle,
    trSubtitle,
    trManualLabel,
    trAutoLabel,
    trUseAutoBtn,
    trAiDetectedHint,
    trActiveLabel,
    trActiveHint,
    ...trShortLabels
  ] = useTranslatedTexts(
    [
      'Plant Growth Stage',
      'Slide or tap a stage so diagnosis and weather risk checks match your crop phase',
      'Manual stage locked for AI metadata',
      isAutoCropMode ? 'Auto-detects from photo' : 'Plot / stage active',
      'Reset to Auto',
      aiSuggestedStage
        ? `Photo suggests: ${STAGE_SHORT_META[aiSuggestedStage]?.shortEn || aiSuggestedStage.replace(/_/g, ' ')}`
        : '',
      currentStage ? (lang === 'kn' ? currentStage.labelKn : currentStage.labelEn) : '',
      activeMeta.hintEn,
      ...stageShortLabels,
    ],
    lang
  );

  if (safeStages.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[#DCE1D6] bg-[#FAF9F5] p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="growth-stage-range-slider"
              className="text-sm font-bold text-[#14241C]"
            >
              {trTitle || 'Plant Growth Stage'}
            </label>
            {cropName && cropName !== 'Auto-Detect' && (
              <span className="text-xs font-medium text-[#515C54]">
                · {cropName}
              </span>
            )}
          </div>
          <p className="text-xs text-[#515C54]">
            {trSubtitle ||
              'Slide or tap a stage so diagnosis and weather risk checks match your crop phase'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-[11px] font-semibold inline-flex items-center gap-1.5 ${
              manualMode ? 'text-[#1B4332]' : 'text-[#515C54]'
            }`}
          >
            {manualMode ? (
              <Check className="w-3.5 h-3.5 text-[#1B4332]" />
            ) : null}
            <span>
              {manualMode
                ? trManualLabel || 'Manual stage locked for AI metadata'
                : trAutoLabel || 'Auto-detects from photo'}
            </span>
          </span>
          {manualMode && onResetAuto && (
            <button
              type="button"
              onClick={onResetAuto}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D4D8CD] bg-white text-[11px] font-semibold text-[#14241C] hover:bg-[#EFF4EE] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap smooth-transition"
            >
              <RotateCcw className="w-3 h-3 text-[#1B4332]" />
              <span>{trUseAutoBtn || 'Reset to Auto'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Continuous Visual Slider + Connected Track */}
      <div className="relative pt-1 pb-1">
        <div className="relative flex items-center h-11">
          {/* Background Track */}
          <div
            className="absolute inset-x-3 h-1.5 rounded-full bg-[#E2E4DC] pointer-events-none"
            aria-hidden="true"
          />
          {/* Filled Botanical Track */}
          <div
            className="absolute left-3 h-1.5 rounded-full bg-[#1B4332] pointer-events-none smooth-transition"
            style={{ width: `calc((100% - 24px) * ${progressPct / 100})` }}
            aria-hidden="true"
          />
          {/* Step Tick Markers */}
          <div
            className="absolute inset-x-3 flex items-center justify-between pointer-events-none"
            aria-hidden="true"
          >
            {safeStages.map((stage, idx) => {
              const reached = idx <= activeIdx;
              const isCurrent = idx === activeIdx;
              return (
                <span
                  key={stage.id}
                  className={`w-2.5 h-2.5 rounded-full border-2 smooth-transition ${
                    isCurrent
                      ? 'scale-0 opacity-0'
                      : reached
                        ? 'bg-[#1B4332] border-[#FFFFFF]'
                        : 'bg-[#FFFFFF] border-[#C8CEC0]'
                  }`}
                />
              );
            })}
          </div>
          {/* Native Accessible Range Slider */}
          <input
            id="growth-stage-range-slider"
            type="range"
            min={0}
            max={safeStages.length - 1}
            step={1}
            value={activeIdx}
            aria-label={trTitle || 'Plant Growth Stage'}
            aria-valuetext={trActiveLabel || currentStage?.labelEn || value}
            onChange={(e) => {
              const nextIdx = Number(e.target.value);
              const nextStage = safeStages[nextIdx];
              if (nextStage) onChange(nextStage.id);
            }}
            className="bloom-stage-slider relative z-10"
          />
        </div>

        {/* Interactive Milestone Buttons */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
          {safeStages.map((stage, idx) => {
            const isSelected = idx === activeIdx;
            const isSuggested = aiSuggestedStage === stage.id && aiSuggestedStage !== value;
            const shortLabel =
              trShortLabels[idx] || stageShortLabels[idx] || stage.labelEn;

            return (
              <button
                key={stage.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onChange(stage.id)}
                className={`min-h-[58px] px-2 py-2 rounded-xl border text-left flex flex-col justify-between gap-1.5 cursor-pointer smooth-transition ${
                  isSelected
                    ? 'border-[#1B4332] bg-[#1B4332] text-white shadow-xs'
                    : isSuggested
                      ? 'border-[#B45309] bg-[#FEF8F0] text-[#14241C] hover:bg-[#FDF1E0]'
                      : 'border-[#E2E4DC] bg-white text-[#14241C] hover:border-[#BFC6B6] hover:bg-[#F3F6F1]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                      isSelected ? 'bg-white/15' : 'bg-[#EFF4EE]'
                    }`}
                  >
                    <StageBotanicalIcon stageId={stage.id} active={isSelected} />
                  </span>
                  <span
                    className={`font-mono text-[10px] font-semibold tabular-nums ${
                      isSelected ? 'text-white/75' : 'text-[#6A756C]'
                    }`}
                  >
                    0{idx + 1}
                  </span>
                </div>
                <span className="text-[11px] font-semibold leading-tight line-clamp-2">
                  {shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Stage Agronomic Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E4DC] bg-white px-3.5 py-2.5 text-xs">
        <div className="space-y-0.5 min-w-0">
          <div className="font-bold text-[#14241C]">
            {trActiveLabel || currentStage?.labelEn}
          </div>
          <p className="text-[11.5px] text-[#515C54] leading-snug">
            {trActiveHint || activeMeta.hintEn}
          </p>
        </div>
        {aiSuggestedStage && aiSuggestedStage !== value && (
          <button
            type="button"
            onClick={() => onChange(aiSuggestedStage)}
            className="min-h-[34px] px-3 py-1 rounded-lg border border-[#B45309]/40 bg-[#FEF8F0] text-[#9A3412] text-[11px] font-semibold hover:bg-[#FDF1E0] cursor-pointer whitespace-nowrap shrink-0"
          >
            {trAiDetectedHint || `Match Photo (${aiSuggestedStage.replace(/_/g, ' ')})`}
          </button>
        )}
      </div>
    </div>
  );
};
