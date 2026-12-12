import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Droplets } from 'lucide-react';
import { type Language, t } from '../shared/translations.ts';

const DATE_LOCALE_MAP: Record<Language, string> = {
  en: 'en-US',
  kn: 'kn-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  ml: 'ml-IN',
  es: 'es-ES',
  fr: 'fr-FR',
};

export interface CropHealthDonutProps {
  healthyCount: number;
  needsCareCount: number;
  flowerDropRiskCount: number;
  totalScans: number;
  healthyLabel: string;
  needsCareLabel: string;
  flowerDropLabel: string;
  notCheckedLabel: string;
  compact?: boolean;
  activeFilter?: 'all' | 'healthy' | 'needs_care' | 'flower_drop';
  onFilterChange?: (next: 'all' | 'healthy' | 'needs_care' | 'flower_drop') => void;
}

export const CropHealthDonutChart: React.FC<CropHealthDonutProps> = ({
  healthyCount,
  needsCareCount,
  flowerDropRiskCount,
  totalScans,
  healthyLabel,
  needsCareLabel,
  flowerDropLabel,
  notCheckedLabel,
  compact = false,
  activeFilter = 'all',
  onFilterChange,
}) => {
  const [hoveredKey, setHoveredKey] = useState<'healthy' | 'needs_care' | 'flower_drop' | null>(null);

  const size = compact ? 104 : 132;
  const strokeWidth = compact ? 12 : 14;
  const center = size / 2;
  const radius = center - strokeWidth / 2 - 2;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    const items: Array<{
      key: 'healthy' | 'needs_care' | 'flower_drop';
      label: string;
      count: number;
      color: string;
      textColor: string;
    }> = [
      {
        key: 'healthy',
        label: healthyLabel,
        count: healthyCount,
        color: '#1B4332',
        textColor: 'text-[#1B4332]',
      },
      {
        key: 'needs_care',
        label: needsCareLabel,
        count: needsCareCount,
        color: '#D97706',
        textColor: 'text-[#9A3412]',
      },
      {
        key: 'flower_drop',
        label: flowerDropLabel,
        count: flowerDropRiskCount,
        color: '#BA1A1A',
        textColor: 'text-[#93000A]',
      },
    ];

    if (totalScans <= 0) {
      return items.map((item) => ({ ...item, pct: 0, length: 0, offset: 0 }));
    }

    let runningOffset = 0;
    return items.map((item) => {
      const ratio = item.count / totalScans;
      const pct = Math.round(ratio * 100);
      const length = ratio * circumference;
      const offset = runningOffset;
      runningOffset += length;
      return { ...item, pct, length, offset };
    });
  }, [
    healthyCount,
    needsCareCount,
    flowerDropRiskCount,
    totalScans,
    healthyLabel,
    needsCareLabel,
    flowerDropLabel,
    circumference,
  ]);

  const focusedSegment =
    segments.find((s) => s.key === hoveredKey) ||
    (activeFilter !== 'all' ? segments.find((s) => s.key === activeFilter) : null);

  const healthyPct = totalScans > 0 ? Math.round((healthyCount / totalScans) * 100) : 0;

  return (
    <div className={`flex items-center ${compact ? 'gap-4' : 'gap-5 sm:gap-6'}`}>
      {/* SVG Donut Ring */}
      <div
        className="relative shrink-0 flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          role="img"
          aria-label={
            totalScans > 0
              ? `Scan health chart: ${healthyPct}% ${healthyLabel}, ${totalScans} total scans`
              : `Scan health chart: ${notCheckedLabel}`
          }
        >
          {/* Base Track */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={totalScans > 0 ? '#ECEEE7' : '#D8DDD4'}
            strokeWidth={strokeWidth}
            strokeDasharray={totalScans > 0 ? undefined : '5 5'}
          />

          {/* Data Arcs */}
          {totalScans > 0 &&
            segments.map((seg) => {
              if (seg.count <= 0) return null;
              const isDimmed =
                (hoveredKey && hoveredKey !== seg.key) ||
                (!hoveredKey && activeFilter !== 'all' && activeFilter !== seg.key);
              const gapAdjust = segments.filter((s) => s.count > 0).length > 1 ? 2 : 0;
              const visibleLength = Math.max(2, seg.length - gapAdjust);

              return (
                <circle
                  key={seg.key}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={hoveredKey === seg.key ? strokeWidth + 2 : strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={`${visibleLength} ${circumference}`}
                  strokeDashoffset={-seg.offset}
                  opacity={isDimmed ? 0.28 : 1}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() =>
                    onFilterChange?.(activeFilter === seg.key ? 'all' : seg.key)
                  }
                />
              );
            })}
        </svg>

        {/* Center KPI */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2 pointer-events-none">
          {totalScans === 0 ? (
            <>
              <span className="font-mono text-lg font-bold tabular-nums text-[#414943] leading-none">
                0
              </span>
              <span className="text-[10px] font-semibold text-[#515C54] mt-1 leading-tight">
                {notCheckedLabel}
              </span>
            </>
          ) : focusedSegment ? (
            <>
              <span
                className={`font-mono ${compact ? 'text-lg' : 'text-xl'} font-bold tabular-nums leading-none ${focusedSegment.textColor}`}
              >
                {focusedSegment.pct}%
              </span>
              <span className="text-[10px] font-semibold text-[#414943] mt-0.5 truncate max-w-[78px]">
                {focusedSegment.label}
              </span>
            </>
          ) : (
            <>
              <span
                className={`font-mono ${compact ? 'text-lg' : 'text-2xl'} font-bold tabular-nums text-[#14241C] leading-none`}
              >
                {healthyPct}%
              </span>
              <span className="text-[10px] font-semibold text-[#515C54] mt-1">
                {healthyLabel}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Interactive Breakdown Legend (Clean Unboxed Rows, Tabular Counts) */}
      <div className="flex-1 min-w-0 divide-y divide-[#ECEEE7]">
        {segments.map((seg) => {
          const isSelected = activeFilter === seg.key;
          const Tag = onFilterChange ? 'button' : 'div';
          return (
            <Tag
              key={seg.key}
              {...(onFilterChange
                ? {
                    type: 'button' as const,
                    onClick: () => onFilterChange(isSelected ? 'all' : seg.key),
                    onMouseEnter: () => setHoveredKey(seg.key),
                    onMouseLeave: () => setHoveredKey(null),
                  }
                : {})}
              className={`w-full py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2 text-left transition-opacity ${
                onFilterChange ? 'cursor-pointer hover:opacity-85 min-h-[36px]' : ''
              } ${
                activeFilter !== 'all' && !isSelected ? 'opacity-45' : 'opacity-100'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span
                  className={`text-xs font-semibold truncate ${
                    isSelected ? 'text-[#14241C] underline underline-offset-2' : 'text-[#3F4A42]'
                  }`}
                >
                  {seg.label}
                </span>
              </span>
              <span className="font-mono text-xs font-bold tabular-nums text-[#14241C] shrink-0">
                {seg.count}
                {totalScans > 0 ? (
                  <span className="text-[#515C54] font-medium ml-1">({seg.pct}%)</span>
                ) : null}
              </span>
            </Tag>
          );
        })}
      </div>
    </div>
  );
};

export interface DailyWeatherPoint {
  date: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  precipitationMm: number;
}

export interface WeatherSoilSparkChartProps {
  lang?: Language;
  daily?: DailyWeatherPoint[];
  currentTempC?: number | null;
  currentHumidity?: number | null;
  soilMoisturePct?: number | null;
  soilMinPct?: number;
  soilMaxPct?: number;
  compact?: boolean;
  notCheckedLabel: string;
}

function formatShortDay(isoDate: string, lang: Language = 'en'): string {
  if (!isoDate) return '';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate.slice(5, 10);
  const locale = DATE_LOCALE_MAP[lang] || 'en-US';
  if (lang === 'en' || lang === 'es' || lang === 'fr') {
    return parsed.toLocaleDateString(locale, { weekday: 'short' }).slice(0, 2);
  }
  return parsed.toLocaleDateString(locale, { weekday: 'narrow' });
}

export const WeatherSoilSparkChart: React.FC<WeatherSoilSparkChartProps> = ({
  lang = 'en',
  daily = [],
  currentTempC,
  currentHumidity,
  soilMoisturePct,
  soilMinPct = 22,
  soilMaxPct = 38,
  compact = false,
  notCheckedLabel,
}) => {
  // Show up to last 7 recent + forecast days for clean visual clarity
  const series = useMemo(() => {
    const valid = (Array.isArray(daily) ? daily : []).filter(
      (d) => typeof d?.tempMaxC === 'number' || typeof d?.tempMinC === 'number'
    );
    return valid.slice(-7);
  }, [daily]);

  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const chartStats = useMemo(() => {
    if (series.length === 0) return null;
    const highs = series.map((d) => Number(d.tempMaxC ?? d.tempMinC ?? 28));
    const lows = series.map((d) => Number(d.tempMinC ?? d.tempMaxC ?? 18));
    const rains = series.map((d) => Math.max(0, Number(d.precipitationMm || 0)));
    const minT = Math.min(...lows) - 2;
    const maxT = Math.max(...highs) + 2;
    const maxRain = Math.max(10, ...rains);
    return { highs, lows, rains, minT, maxT, maxRain };
  }, [series]);

  const width = 320;
  const height = compact ? 76 : 96;
  const padX = 14;
  const padTop = 10;
  const padBottom = 18;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const activeIndex =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < series.length
      ? selectedIdx
      : series.length > 0
        ? series.length - 1
        : null;
  const activeDay = activeIndex !== null ? series[activeIndex] : null;

  const soilValue =
    typeof soilMoisturePct === 'number' && Number.isFinite(soilMoisturePct)
      ? Math.max(0, Math.min(60, Math.round(soilMoisturePct)))
      : null;

  const soilState: {
    label: string;
    textColor: string;
    barColor: string;
    icon: React.ReactNode;
  } =
    soilValue === null
      ? {
          label: notCheckedLabel,
          textColor: 'text-[#515C54]',
          barColor: '#9CA3AF',
          icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
        }
      : soilValue < soilMinPct
        ? {
            label: t(lang, 'soilDryIrrigate'),
            textColor: 'text-[#9A3412]',
            barColor: '#D97706',
            icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
          }
        : soilValue > soilMaxPct
          ? {
              label: t(lang, 'soilTooWet'),
              textColor: 'text-[#93000A]',
              barColor: '#BA1A1A',
              icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
            }
          : {
              label: t(lang, 'soilOptimal'),
              textColor: 'text-[#1B4332]',
              barColor: '#1B4332',
              icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
            };

  return (
    <div className="space-y-3">
      {/* 7-Day Temp & Rain Trend SVG */}
      {series.length >= 2 && chartStats ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#515C54]">
            <span className="font-semibold text-[#3F4A42]">
              {activeDay
                ? `${activeDay.date.slice(5, 10)} · ${Math.round(
                    activeDay.tempMaxC ?? currentTempC ?? 0
                  )}° / ${Math.round(activeDay.tempMinC ?? 0)}°C`
                : t(lang, 'dayForecastLabel')}
            </span>
            <span className="font-mono tabular-nums flex items-center gap-2">
              <span>
                {t(lang, 'rainLabel')} {activeDay ? Number(activeDay.precipitationMm || 0).toFixed(1) : '0.0'} mm
              </span>
            </span>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto overflow-visible select-none"
            role="img"
            aria-label="7-day temperature and rainfall trend chart"
          >
            <defs>
              <linearGradient id="bloomTempFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2D6A4F" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#2D6A4F" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal guide */}
            <line
              x1={padX}
              y1={padTop + plotH}
              x2={width - padX}
              y2={padTop + plotH}
              stroke="#E2E4DC"
              strokeWidth="1"
            />

            {/* Rain bars */}
            {series.map((d, idx) => {
              const x =
                padX + (series.length > 1 ? (idx / (series.length - 1)) * plotW : plotW / 2);
              const rainMm = chartStats.rains[idx];
              const rainH = rainMm > 0 ? Math.max(4, (rainMm / chartStats.maxRain) * (plotH * 0.55)) : 0;
              return rainH > 0 ? (
                <rect
                  key={`rain-${d.date}-${idx}`}
                  x={x - 5}
                  y={padTop + plotH - rainH}
                  width={10}
                  height={rainH}
                  rx={2}
                  fill="#0284C7"
                  opacity={activeIndex === idx ? 0.72 : 0.35}
                />
              ) : null;
            })}

            {/* Temperature band polygon + high line */}
            {(() => {
              const span = Math.max(1, chartStats.maxT - chartStats.minT);
              const toY = (val: number) => padTop + plotH - ((val - chartStats.minT) / span) * plotH;
              const toX = (idx: number) =>
                padX + (series.length > 1 ? (idx / (series.length - 1)) * plotW : plotW / 2);

              const highPts = chartStats.highs.map((v, idx) => `${toX(idx)},${toY(v)}`).join(' ');
              const areaPts = [
                ...chartStats.highs.map((v, idx) => `${toX(idx)},${toY(v)}`),
                ...[...chartStats.highs]
                  .reverse()
                  .map((_, rIdx) => `${toX(series.length - 1 - rIdx)},${padTop + plotH}`),
              ].join(' ');
              const lowPts = chartStats.lows.map((v, idx) => `${toX(idx)},${toY(v)}`).join(' ');

              return (
                <>
                  <polygon points={areaPts} fill="url(#bloomTempFill)" />
                  <polyline
                    fill="none"
                    stroke="#A3B18A"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                    points={lowPts}
                  />
                  <polyline
                    fill="none"
                    stroke="#1B4332"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={highPts}
                  />
                  {series.map((d, idx) => {
                    const cx = toX(idx);
                    const cy = toY(chartStats.highs[idx]);
                    const isFocused = activeIndex === idx;
                    return (
                      <g
                        key={`pt-${d.date}-${idx}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setSelectedIdx(idx)}
                        onClick={() => setSelectedIdx(idx)}
                      >
                        <rect
                          x={cx - 16}
                          y={0}
                          width={32}
                          height={height}
                          fill="transparent"
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isFocused ? 4.2 : 2.6}
                          fill={isFocused ? '#1B4332' : '#FFFFFF'}
                          stroke="#1B4332"
                          strokeWidth="1.8"
                        />
                        <text
                          x={cx}
                          y={height - 3}
                          textAnchor="middle"
                          fontSize="9.5"
                          fontWeight={isFocused ? '700' : '500'}
                          fill={isFocused ? '#14241C' : '#515C54'}
                        >
                          {formatShortDay(d.date, lang)}
                        </text>
                      </g>
                    );
                  })}
                </>
              );
            })()}
          </svg>
        </div>
      ) : (
        <div className="rounded-xl bg-[#FAF9F5] border border-[#E2E4DC] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#515C54]">
          <span>
            {currentTempC != null
              ? `${Math.round(currentTempC)}°C · ${currentHumidity ?? '—'}% ${t(lang, 'humidityLabel')}`
              : notCheckedLabel}
          </span>
          <span className="font-mono text-[11px] tabular-nums">{t(lang, 'dayForecastLabel')}</span>
        </div>
      )}

      {/* Soil Moisture Optimal Zone Gauge (0% - 60%) */}
      <div className="space-y-1.5 pt-1 border-t border-[#ECEEE7]">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#3F4A42]">
            <Droplets className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
            <span>{t(lang, 'soilMoistureLabel')}</span>
          </span>
          <span
            className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums leading-snug ${soilState.textColor}`}
          >
            {soilState.icon}
            <span>
              {soilValue !== null ? `${soilValue}% · ${soilState.label}` : soilState.label}
            </span>
          </span>
        </div>

        <div className="relative h-2.5 w-full rounded-full bg-[#ECEEE7] overflow-hidden">
          {/* Optimal band highlight (mapped onto 0..60% scale) */}
          <div
            className="absolute inset-y-0 bg-[#CAECBC]"
            style={{
              left: `${(soilMinPct / 60) * 100}%`,
              width: `${((soilMaxPct - soilMinPct) / 60) * 100}%`,
            }}
            title={t(lang, 'soilOptimalZone', { min: soilMinPct, max: soilMaxPct })}
          />
          {soilValue !== null && (
            <div
              className="absolute top-0 bottom-0 w-2.5 -ml-1.25 rounded-full border border-white shadow-xs transition-all duration-200"
              style={{
                left: `${(soilValue / 60) * 100}%`,
                backgroundColor: soilState.barColor,
              }}
            />
          )}
        </div>

        <div className="flex items-center justify-between text-[10.5px] text-[#515C54] font-mono tabular-nums">
          <span>0%</span>
          <span>{t(lang, 'soilOptimalZone', { min: soilMinPct, max: soilMaxPct })}</span>
          <span>60%</span>
        </div>
      </div>
    </div>
  );
};
