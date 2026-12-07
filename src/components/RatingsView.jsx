import React, { useState, useMemo } from 'react';
import { Plus, Pencil, Trash2, CalendarDays, ArrowUpDown } from 'lucide-react';
import { getHappinessMeta } from '../utils/constants';
import { compareYearMonth, formatMonthLong, normalizeYearMonth } from '../utils/dates';

export default function RatingsView({
  ratings = [],
  occurrences = [],
  editMode = false,
  yearFilter = 'all',
  onYearFilterChange,
  onCreateRating,
  onEditRating,
  onDeleteRating,
  onViewDate
}) {
  const [sortOrder, setSortOrder] = useState('desc');

  const years = useMemo(() => {
    const set = new Set();
    ratings.forEach((r) => set.add(normalizeYearMonth(r.date).slice(0, 4)));
    return Array.from(set).sort().reverse();
  }, [ratings]);

  const occurrenceCountByDate = useMemo(() => {
    const map = new Map();
    occurrences.forEach((occ) => {
      const key = normalizeYearMonth(occ.date);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [occurrences]);

  const filteredRatings = useMemo(() => {
    return ratings
      .map((r) => ({
        date: normalizeYearMonth(r.date),
        happiness: Number(r.happiness)
      }))
      .filter((r) => yearFilter === 'all' || r.date.startsWith(`${yearFilter}-`))
      .sort((a, b) => {
        const cmp = compareYearMonth(a.date, b.date);
        return sortOrder === 'desc' ? -cmp : cmp;
      });
  }, [ratings, yearFilter, sortOrder]);

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              Ratings mensuales de felicidad ({filteredRatings.length})
            </h2>
            <p className="text-xs text-[#667788]">
              {editMode
                ? 'Consulta, crea o ajusta el nivel de felicidad de cada mes'
                : 'Historial mensual de felicidad'}
            </p>
          </div>
          {editMode && (
            <button
              type="button"
              onClick={onCreateRating}
              className="tw-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus size={14} />
              <span>Nuevo rating</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => onYearFilterChange('all')}
              className={`px-2.5 py-1 rounded-[4px] text-xs font-bold cursor-pointer ${
                yearFilter === 'all'
                  ? 'tw-btn-primary'
                  : 'tw-btn-secondary'
              }`}
            >
              Todos
            </button>
            {years.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => onYearFilterChange(y)}
                className={`px-2.5 py-1 rounded-[4px] text-xs font-bold cursor-pointer ${
                  yearFilter === y
                    ? 'tw-btn-primary'
                    : 'tw-btn-secondary'
                }`}
              >
                {y}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="tw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold cursor-pointer"
          >
            <ArrowUpDown size={13} className="text-[#666666]" />
            <span>{sortOrder === 'desc' ? 'Más recientes' : 'Más antiguos'}</span>
          </button>
        </div>
      </div>

      {filteredRatings.length === 0 ? (
        <div className="p-12 text-center bg-white">
          <p className="text-sm font-medium text-[#777777]">
            No hay ratings registrados para este filtro.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#DDE9F0] bg-white">
          {filteredRatings.map((item) => {
            const meta = getHappinessMeta(item.happiness);
            const occCount = occurrenceCountByDate.get(item.date) || 0;

            return (
              <div
                key={item.date}
                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 hover:bg-[#F2F9FC] transition-colors"
              >
                <div className="sm:w-44 shrink-0">
                  <p className="text-sm font-bold text-[#222222]">
                    {formatMonthLong(item.date)}
                  </p>
                  <p className="text-[11px] text-[#888888]">{item.date}</p>
                </div>

                <div className="flex-1 flex items-center gap-4">
                  <div className="w-20 shrink-0">
                    <span className="text-sm font-bold text-[#222222]">
                      {item.happiness.toFixed(2)}
                    </span>
                    <span className="text-xs text-[#888888]"> / 10</span>
                  </div>

                  <div className="tw-progress-track flex-1 h-2.5">
                    <div
                      className="tw-progress-fill h-full transition-all duration-200"
                      style={{
                        width: `${Math.min(100, Math.max(0, (item.happiness / 10) * 100))}%`,
                        backgroundColor: meta.barColor
                      }}
                    />
                  </div>

                  <span className={`hidden md:inline-flex text-[11px] font-bold px-2 py-0.5 rounded-[3px] border shrink-0 ${meta.bgClass}`}>
                    {meta.label}
                  </span>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onViewDate(item.date)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] text-xs font-bold border transition-colors cursor-pointer ${
                      occCount > 0
                        ? 'bg-[#DCEFF9] text-[#006A91] border-[#8EC1DA] hover:bg-[#CBE5F5]'
                        : 'bg-[#F7F9FA] text-[#777777] border-[#D5E2E9] hover:bg-[#EDF3F6]'
                    }`}
                  >
                    <CalendarDays size={12} />
                    <span>
                      {occCount} {occCount === 1 ? 'acontecimiento' : 'acontecimientos'}
                    </span>
                  </button>

                  {editMode && (
                    <>
                      <button
                        type="button"
                        onClick={() => onEditRating(item)}
                        className="tw-btn-secondary p-1.5 text-[#444444] cursor-pointer"
                        title="Editar rating"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRating(item)}
                        className="tw-btn-danger p-1.5 cursor-pointer"
                        title="Eliminar rating"
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
