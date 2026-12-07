import React, { useState, useMemo, useCallback } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import { Eye, EyeOff, RotateCcw, Tags } from 'lucide-react';
import { DEFAULT_OCCURRENCE_CATEGORIES, getCategoryBadgeStyle, getHappinessMeta } from '../utils/constants';
import {
  compareYearMonth,
  formatMonthShort,
  getYearsSinceJan2016,
  isOccurrenceFuture,
  isOccurrenceUpcomingSoon,
  normalizeYearMonth
} from '../utils/dates';
import SmartEllipsis from './SmartEllipsis';

function getOccurrenceDotPosition(idx, total) {
  const orbitRadius = 5;
  const biRadius = 3.5;
  if (total === 1) return { x: 0, y: 0 };
  if (total === 2) {
    return idx === 0
      ? { x: -biRadius * 0.8, y: -biRadius * 0.8 }
      : { x: biRadius * 0.8, y: biRadius * 0.8 };
  }
  const angle = (idx * 2 * Math.PI) / total - Math.PI / 2;
  return {
    x: Math.cos(angle + Math.PI / 4) * orbitRadius,
    y: Math.sin(angle + Math.PI / 4) * orbitRadius
  };
}

export default function HappinessChart({
  ratings = [],
  occurrences = [],
  categories = DEFAULT_OCCURRENCE_CATEGORIES,
  editMode = false,
  rangeFilter = { type: 'all' },
  onRangeChange,
  onManageCategories,
  onSelectDate
}) {
  const [showDots, setShowDots] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState(null);

  const sortedAllRatings = useMemo(() => {
    return [...ratings]
      .map((r) => ({
        date: normalizeYearMonth(r.date),
        happiness: Number(r.happiness)
      }))
      .sort((a, b) => compareYearMonth(a.date, b.date));
  }, [ratings]);

  const minAvailableDate = sortedAllRatings[0]?.date || '2016-01';
  const maxAvailableDate =
    sortedAllRatings[sortedAllRatings.length - 1]?.date || '2026-12';

  const ratingDateSet = useMemo(
    () => new Set(sortedAllRatings.map((r) => r.date)),
    [sortedAllRatings]
  );

  const years = useMemo(() => {
    const set = new Set();
    ratings.forEach((r) => set.add(normalizeYearMonth(r.date).slice(0, 4)));
    occurrences.forEach((occ) => {
      const ym = normalizeYearMonth(occ.date);
      if (!isOccurrenceFuture(occ) || ratingDateSet.has(ym)) {
        set.add(ym.slice(0, 4));
      }
    });
    return Array.from(set).sort().reverse();
  }, [ratings, occurrences, ratingDateSet]);

  const filteredOccurrences = useMemo(() => {
    if (!selectedCategory) return occurrences;
    return occurrences.filter((occ) => occ.category === selectedCategory);
  }, [occurrences, selectedCategory]);

  const occurrencesByDate = useMemo(() => {
    const map = new Map();
    filteredOccurrences.forEach((occ) => {
      const key = normalizeYearMonth(occ.date);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(occ);
    });
    return map;
  }, [filteredOccurrences]);

  const chartData = useMemo(() => {
    if (!sortedAllRatings.length) return [];

    if (rangeFilter?.type === '1y') {
      return sortedAllRatings.slice(-12);
    }
    if (rangeFilter?.type === '3y') {
      return sortedAllRatings.slice(-36);
    }
    if (rangeFilter?.type === 'year' && rangeFilter.year) {
      return sortedAllRatings.filter((item) =>
        item.date.startsWith(`${rangeFilter.year}-`)
      );
    }
    if (rangeFilter?.type === 'custom') {
      const a = rangeFilter.start ? normalizeYearMonth(rangeFilter.start) : '';
      const b = rangeFilter.end ? normalizeYearMonth(rangeFilter.end) : '';
      const low = a && b ? (a <= b ? a : b) : a || b;
      const high = a && b ? (a <= b ? b : a) : a || b;
      return sortedAllRatings.filter((item) => {
        if (low && item.date < low) return false;
        if (high && item.date > high) return false;
        return true;
      });
    }
    return sortedAllRatings;
  }, [sortedAllRatings, rangeFilter]);

  const xAxisTicks = useMemo(() => {
    if (!chartData.length) return [];
    if (chartData.length <= 14) return chartData.map((d) => d.date);
    const step = chartData.length <= 36 ? 3 : 6;
    const ticks = [chartData[0].date];
    for (let i = step; i < chartData.length - 1; i += step) {
      ticks.push(chartData[i].date);
    }
    const last = chartData[chartData.length - 1].date;
    if (ticks[ticks.length - 1] !== last) {
      ticks.push(last);
    }
    return ticks;
  }, [chartData]);

  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const point = payload[0].payload;
    const dateOccurrences = occurrencesByDate.get(point.date) || [];
    const meta = getHappinessMeta(point.happiness);

    return (
      <div className="bg-white/95 p-3 rounded-[5px] border border-[#8EC1DA] shadow-[0_3px_12px_rgba(0,0,0,0.22),inset_0_1px_0_#FFFFFF] max-w-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#667788]">
            {formatMonthShort(point.date)}
          </span>
          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-[3px] border ${meta.bgClass}`}>
            {meta.label}
          </span>
        </div>
        <p className="text-base font-bold text-[#333333] mt-1">
          Felicidad: <span className="text-[#0084B4]">{point.happiness.toFixed(2)}</span>
          <span className="text-xs font-normal text-[#888888]"> / 10</span>
        </p>

        {dateOccurrences.length > 0 && (
          <div className="mt-2 pt-2 border-t border-[#E6EFF3] space-y-1">
            {dateOccurrences.map((occ) => {
              const future = isOccurrenceFuture(occ);
              const soon = isOccurrenceUpcomingSoon(occ);
              return (
                <div key={occ.id} className="flex items-center gap-2 text-xs text-[#333333]">
                  {future ? (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border-2 border-dashed bg-white"
                      style={{ borderColor: occ.color || '#0084B4' }}
                    />
                  ) : (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: occ.color || '#0084B4' }}
                    />
                  )}
                  <SmartEllipsis
                    as="span"
                    lines={1}
                    text={occ.title}
                    className="font-semibold min-w-0 flex-1"
                  />
                  {soon ? (
                    <span className="tw-soon-badge text-[9px] leading-none font-bold px-1.5 py-0.5 rounded-[3px] shrink-0">
                      Próximo a suceder
                    </span>
                  ) : future ? (
                    <span className="tw-future-badge text-[9px] leading-none font-bold px-1.5 py-0.5 rounded-[3px] shrink-0">
                      Futuro
                    </span>
                  ) : null}
                </div>
              );
            })}
            <p className="text-[11px] text-[#0084B4] font-semibold pt-0.5">
              {editMode ? 'Clic para ver o editar detalles' : 'Clic para ver detalles'}
            </p>
          </div>
        )}
      </div>
    );
  };

  const snapChartToPoint = useCallback(
    (e, cx, cy, index, happiness) => {
      const wrapper = e.currentTarget.closest('.recharts-wrapper');
      const svg = e.currentTarget.ownerSVGElement;
      if (!wrapper || !svg) return;

      const svgRect = svg.getBoundingClientRect();
      const svgWidth = svg.viewBox?.baseVal?.width || svg.clientWidth || svgRect.width;
      const svgHeight = svg.viewBox?.baseVal?.height || svg.clientHeight || svgRect.height;
      const scaleX = svgWidth > 0 ? svgRect.width / svgWidth : 1;
      const scaleY = svgHeight > 0 ? svgRect.height / svgHeight : 1;

      const targetX =
        index === 0 ? Math.ceil(cx) : index === chartData.length - 1 ? Math.floor(cx) : cx;
      const targetY = happiness >= 9.8 ? cy + 2 : happiness <= 0.2 ? cy - 2 : cy;

      const clientX = svgRect.left + targetX * scaleX;
      const clientY = svgRect.top + targetY * scaleY;

      wrapper.dispatchEvent(
        new MouseEvent('mousemove', {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX,
          clientY
        })
      );
    },
    [chartData.length]
  );

  const renderDot = useCallback(
    (props) => {
      const { cx, cy, payload, index } = props;
      if (!showDots || !payload || cx == null || cy == null) return null;

      const dateOccurrences = occurrencesByDate.get(payload.date) || [];
      if (!dateOccurrences.length) return null;

      const baseRadius = 6;

      return (
        <g
          key={`dot-${payload.date}`}
          className="tw-occurrence-dot outline-none select-none"
          onMouseEnter={(e) => snapChartToPoint(e, cx, cy, index, payload.happiness)}
          onMouseMove={(e) => {
            e.stopPropagation();
            snapChartToPoint(e, cx, cy, index, payload.happiness);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onSelectDate(payload.date);
          }}
        >
          {dateOccurrences.map((occ, idx) => {
            const pos = getOccurrenceDotPosition(idx, dateOccurrences.length);
            const future = isOccurrenceFuture(occ);
            const soon = isOccurrenceUpcomingSoon(occ);
            const occColor = occ.color || '#0084B4';
            return (
              <g key={occ.id || idx}>
                <circle
                  cx={cx + pos.x}
                  cy={cy + pos.y}
                  r={10}
                  fill="transparent"
                />
                {future ? (
                  <>
                    {soon && (
                      <circle
                        cx={cx + pos.x}
                        cy={cy + pos.y}
                        r={9.5}
                        fill="none"
                        stroke="#D99B26"
                        strokeWidth={1.5}
                        strokeDasharray="2.5 2"
                        style={{ pointerEvents: 'none' }}
                      />
                    )}
                    <circle
                      cx={cx + pos.x}
                      cy={cy + pos.y}
                      r={baseRadius}
                      fill="#ffffff"
                      stroke={occColor}
                      strokeWidth={2.5}
                      strokeDasharray="3 2"
                      style={{ pointerEvents: 'none' }}
                    />
                    <circle
                      cx={cx + pos.x}
                      cy={cy + pos.y}
                      r={2}
                      fill={occColor}
                      style={{ pointerEvents: 'none' }}
                    />
                  </>
                ) : (
                  <circle
                    cx={cx + pos.x}
                    cy={cy + pos.y}
                    r={baseRadius}
                    fill={occColor}
                    stroke="#ffffff"
                    strokeWidth={2}
                    style={{ pointerEvents: 'none' }}
                  />
                )}
              </g>
            );
          })}
        </g>
      );
    },
    [showDots, occurrencesByDate, onSelectDate, snapChartToPoint]
  );

  const renderActiveDot = useCallback(
    (props) => {
      if (!props || props.cx == null || props.cy == null) return null;
      const dateOccurrences = showDots ? occurrencesByDate.get(props.payload?.date) || [] : [];
      if (dateOccurrences.length > 0) {
        return (
          <g style={{ pointerEvents: 'none' }}>
            {dateOccurrences.map((occ, idx) => {
              const pos = getOccurrenceDotPosition(idx, dateOccurrences.length);
              const future = isOccurrenceFuture(occ);
              const soon = isOccurrenceUpcomingSoon(occ);
              const occColor = occ.color || '#0084B4';
              return (
                <g key={occ.id || idx}>
                  <circle
                    cx={props.cx + pos.x}
                    cy={props.cy + pos.y}
                    r={15}
                    fill={soon ? '#F59E0B' : occColor}
                    opacity={future ? 0.22 : 0.25}
                  />
                  {future ? (
                    <>
                      {soon && (
                        <circle
                          cx={props.cx + pos.x}
                          cy={props.cy + pos.y}
                          r={11.5}
                          fill="none"
                          stroke="#D99B26"
                          strokeWidth={1.75}
                          strokeDasharray="3 2"
                        />
                      )}
                      <circle
                        cx={props.cx + pos.x}
                        cy={props.cy + pos.y}
                        r={8.5}
                        fill="#ffffff"
                        stroke={occColor}
                        strokeWidth={2.75}
                        strokeDasharray="4 2.5"
                      />
                      <circle
                        cx={props.cx + pos.x}
                        cy={props.cy + pos.y}
                        r={2.75}
                        fill={occColor}
                      />
                    </>
                  ) : (
                    <circle
                      cx={props.cx + pos.x}
                      cy={props.cy + pos.y}
                      r={8.5}
                      fill={occColor}
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                  )}
                </g>
              );
            })}
          </g>
        );
      }
      return (
        <circle
          cx={props.cx}
          cy={props.cy}
          r={5}
          fill="#0084B4"
          stroke="#ffffff"
          strokeWidth={2}
          style={{ pointerEvents: 'none' }}
        />
      );
    },
    [showDots, occurrencesByDate]
  );

  const handleChartClick = (state) => {
    if (state?.activeLabel) {
      onSelectDate(state.activeLabel);
    }
  };

  const handleOpenCustom = () => {
    const start =
      rangeFilter?.type === 'custom' && rangeFilter.start
        ? rangeFilter.start
        : minAvailableDate;
    const end =
      rangeFilter?.type === 'custom' && rangeFilter.end
        ? rangeFilter.end
        : maxAvailableDate;
    onRangeChange({ type: 'custom', start, end });
  };

  const presetButtons = [
    { id: 'all', label: 'Todo' },
    { id: '3y', label: '3 años' },
    { id: '1y', label: '1 año' },
    { id: 'custom', label: 'Personalizado' }
  ];

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              Gráfica de mi vida
            </h2>
            <p className="text-xs text-[#667788] mt-0.5">
              La trayectoria de mi vida a lo largo de estos {getYearsSinceJan2016()} años
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="tw-segmented">
              {presetButtons.map((opt, idx) => {
                const active = rangeFilter?.type === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (opt.id === 'custom') {
                        handleOpenCustom();
                      } else {
                        onRangeChange({ type: opt.id });
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                    } ${active ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <select
              value={rangeFilter?.type === 'year' ? rangeFilter.year : ''}
              onChange={(e) => {
                const y = e.target.value;
                onRangeChange(y ? { type: 'year', year: y } : { type: 'all' });
              }}
              aria-label="Filtrar por año"
              className="tw-input px-2.5 py-1.5 text-xs font-bold text-[#333333] cursor-pointer"
            >
              <option value="">Por año...</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  Año {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowDots((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] text-xs font-bold border transition-colors cursor-pointer ${
                showDots
                  ? 'bg-[#DCEFF9] text-[#006A91] border-[#8EC1DA] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
                  : 'tw-btn-secondary'
              }`}
            >
              {showDots ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>Acontecimientos</span>
            </button>
          </div>
        </div>

        {rangeFilter?.type === 'custom' && (
          <div className="pt-2.5 border-t border-[#D5E2E9] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#444444]">
                <span>Desde:</span>
                <input
                  type="month"
                  value={rangeFilter.start || minAvailableDate}
                  onChange={(e) =>
                    onRangeChange({
                      type: 'custom',
                      start: e.target.value,
                      end: rangeFilter.end || maxAvailableDate
                    })
                  }
                  className="tw-input px-2.5 py-1 text-xs font-semibold"
                />
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#444444]">
                <span>Hasta:</span>
                <input
                  type="month"
                  value={rangeFilter.end || maxAvailableDate}
                  onChange={(e) =>
                    onRangeChange({
                      type: 'custom',
                      start: rangeFilter.start || minAvailableDate,
                      end: e.target.value
                    })
                  }
                  className="tw-input px-2.5 py-1 text-xs font-semibold"
                />
              </label>

              <span className="text-xs font-semibold text-[#667788]">
                ({chartData.length} {chartData.length === 1 ? 'mes' : 'meses'} en este periodo)
              </span>
            </div>

            <button
              type="button"
              onClick={() => onRangeChange({ type: 'all' })}
              className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Restablecer</span>
            </button>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 bg-white">
        {chartData.length === 0 ? (
          <div className="h-80 flex items-center justify-center rounded-[5px] border border-dashed border-[#C6D9E3] text-sm text-[#777777]">
            No hay ratings registrados en el rango seleccionado.
          </div>
        ) : (
          <div className="w-full h-[420px] sm:h-[465px] select-none outline-none">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 14, right: 18, left: -12, bottom: 36 }}
                onClick={handleChartClick}
                accessibilityLayer={false}
              >
                <defs>
                  <linearGradient id="happinessFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#33CCFF" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#33CCFF" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6EFF3" vertical={false} />
                <XAxis
                  dataKey="date"
                  ticks={xAxisTicks}
                  tickFormatter={formatMonthShort}
                  angle={-35}
                  textAnchor="end"
                  height={62}
                  tick={{ fontSize: 11, fill: '#667788' }}
                  axisLine={{ stroke: '#C6D9E3' }}
                  tickLine={{ stroke: '#C6D9E3' }}
                />
                <YAxis
                  domain={[0, 10]}
                  ticks={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
                  tick={{ fontSize: 11, fill: '#667788' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<CustomTooltip />} wrapperStyle={{ pointerEvents: 'none' }} />
                <Area
                  type="linear"
                  dataKey="happiness"
                  stroke="#0084B4"
                  strokeWidth={2.25}
                  fill="url(#happinessFill)"
                  dot={renderDot}
                  activeDot={renderActiveDot}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="mt-4 pt-3.5 border-t border-[#E6EFF3] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => {
              const active = selectedCategory === cat.name;
              return (
                <button
                  key={cat.id || cat.name}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((prev) => (prev === cat.name ? null : cat.name))
                  }
                  style={getCategoryBadgeStyle(cat.color, { selected: active })}
                  className={`inline-flex items-center px-2.5 py-1 rounded-[3px] text-xs leading-none font-bold border transition-all cursor-pointer ${
                    active
                      ? 'opacity-100'
                      : selectedCategory
                      ? 'opacity-45 hover:opacity-85'
                      : 'opacity-100 hover:brightness-105'
                  }`}
                >
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            {selectedCategory && (
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0084B4] hover:underline cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Mostrar todas</span>
              </button>
            )}

            {editMode && onManageCategories && (
              <button
                type="button"
                onClick={onManageCategories}
                className="tw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold cursor-pointer"
              >
                <Tags size={13} />
                <span>Gestionar categorías</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
