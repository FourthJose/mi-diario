import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  Image as ImageIcon,
  Tags,
  Clock
} from 'lucide-react';
import {
  DEFAULT_OCCURRENCE_CATEGORIES,
  getCategoryBadgeStyle,
  getHappinessMeta
} from '../utils/constants';
import {
  compareNullableValues,
  compareYearMonth,
  formatMonthLong,
  getCreatedTimestamp,
  getModifiedTimestamp,
  isOccurrenceFuture,
  isOccurrenceUpcomingSoon,
  matchesFutureOccurrenceFilter,
  normalizeYearMonth
} from '../utils/dates';
import { stripHtmlToText } from '../utils/html';
import SmartEllipsis from './SmartEllipsis';

export default function OccurrencesView({
  occurrences = [],
  ratings = [],
  categories = DEFAULT_OCCURRENCE_CATEGORIES,
  editMode = false,
  onManageCategories,
  onViewDate,
  onCreateOccurrence,
  onEditOccurrence,
  onDeleteOccurrence
}) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [futureFilter, setFutureFilter] = useState('upcoming');
  const [sortBy, setSortBy] = useState('date_desc');

  const ratingsMap = useMemo(() => {
    const map = new Map();
    ratings.forEach((r) => {
      map.set(normalizeYearMonth(r.date), Number(r.happiness));
    });
    return map;
  }, [ratings]);

  const upcomingSoonOccurrences = useMemo(
    () =>
      occurrences
        .filter((occ) => isOccurrenceUpcomingSoon(occ))
        .sort((a, b) => compareYearMonth(a.date, b.date)),
    [occurrences]
  );

  const filteredOccurrences = useMemo(() => {
    const q = query.trim().toLowerCase();
    return occurrences
      .filter((occ) => {
        if (categoryFilter !== 'all' && occ.category !== categoryFilter) return false;
        if (!matchesFutureOccurrenceFilter(occ, futureFilter)) return false;
        if (!q) return true;
        const activeDesc = isOccurrenceFuture(occ) ? occ.futureDescription : occ.description;
        const plain = stripHtmlToText(activeDesc).toLowerCase();
        return (
          occ.title.toLowerCase().includes(q) ||
          plain.includes(q) ||
          normalizeYearMonth(occ.date).includes(q) ||
          formatMonthLong(occ.date).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'date_desc' || sortBy === 'date_asc') {
          const cmp = compareYearMonth(a.date, b.date);
          return sortBy === 'date_desc' ? -cmp : cmp;
        }
        if (sortBy === 'alpha_asc') {
          return (a.title || '').localeCompare(b.title || '', 'es', { sensitivity: 'base' });
        }
        if (sortBy === 'created_asc' || sortBy === 'created_desc') {
          return compareNullableValues(
            getCreatedTimestamp(a),
            getCreatedTimestamp(b),
            sortBy === 'created_asc' ? 'asc' : 'desc'
          );
        }
        if (sortBy === 'edited_asc' || sortBy === 'edited_desc') {
          return compareNullableValues(
            getModifiedTimestamp(a),
            getModifiedTimestamp(b),
            sortBy === 'edited_asc' ? 'asc' : 'desc'
          );
        }
        return 0;
      });
  }, [occurrences, query, categoryFilter, futureFilter, sortBy]);

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              Acontecimientos ({filteredOccurrences.length})
            </h2>
            <p className="text-xs text-[#667788]">
              {editMode
                ? 'Cronología de momentos clave · Crea, edita o consulta cualquier entrada'
                : 'Cronología de momentos clave'}
            </p>
          </div>
          {editMode && (
            <div className="flex flex-wrap items-center gap-2">
              {onManageCategories && (
                <button
                  type="button"
                  onClick={onManageCategories}
                  className="tw-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <Tags size={13} />
                  <span>Editar categorías</span>
                </button>
              )}
              <button
                type="button"
                onClick={onCreateOccurrence}
                className="tw-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Plus size={14} />
                <span>Crear acontecimiento</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por título, contenido o fecha (ej. 2024-07)..."
              className="tw-input w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoría"
              className="tw-input px-3 py-1.5 text-xs font-bold text-[#333333] cursor-pointer"
            >
              <option value="all">Todas las categorías</option>
              {categories.map((cat) => (
                <option key={cat.id || cat.name} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={futureFilter}
              onChange={(e) => setFutureFilter(e.target.value)}
              aria-label="Filtrar acontecimientos futuros"
              className="tw-input px-3 py-1.5 text-xs font-bold text-[#333333] cursor-pointer"
            >
              <option value="none">Sin acontecimientos futuros</option>
              <option value="upcoming">Acontecimientos próximos</option>
              <option value="12m">Próximos 12 meses</option>
              <option value="this_year">Este año</option>
              <option value="next_year">Próximo año</option>
              <option value="this_decade">Esta década</option>
              <option value="all">Todos los acontecimientos futuros</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Ordenar acontecimientos"
              className="tw-input px-3 py-1.5 text-xs font-bold text-[#333333] cursor-pointer"
            >
              <option value="date_desc">Más reciente a más antiguo</option>
              <option value="date_asc">Más antiguo a más reciente</option>
              <option value="alpha_asc">Alfabético (A–Z)</option>
              <option value="created_asc">Creación: ascendente</option>
              <option value="created_desc">Creación: descendente</option>
              <option value="edited_asc">Modificación: ascendente</option>
              <option value="edited_desc">Modificación: descendente</option>
            </select>
          </div>
        </div>
      </div>

      {upcomingSoonOccurrences.length > 0 && (
        <div className="tw-soon-banner px-4 sm:px-5 py-2.5 flex flex-wrap items-center gap-2 text-xs text-[#6B4300]">
          <span className="inline-flex items-center gap-1.5 font-bold leading-none">
            <Clock size={14} className="text-[#9E6500] shrink-0" />
            <span className="leading-none translate-y-[0.5px]">Próximo a suceder:</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {upcomingSoonOccurrences.map((occ) => {
              const norm = normalizeYearMonth(occ.date);
              return (
                <button
                  key={occ.id}
                  type="button"
                  onClick={() => onViewDate(norm)}
                  className="tw-soon-badge inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold hover:brightness-95 cursor-pointer"
                >
                  <span className="leading-none translate-y-[0.5px]">
                    {occ.title}{' '}
                    <span className="opacity-75">({formatMonthLong(norm)})</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {filteredOccurrences.length === 0 ? (
        <div className="p-12 text-center bg-white">
          <p className="text-sm font-medium text-[#777777]">
            No se encontraron acontecimientos con los filtros actuales.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#DDE9F0] bg-white">
          {filteredOccurrences.map((occ) => {
            const normDate = normalizeYearMonth(occ.date);
            const monthRating = ratingsMap.get(normDate);
            const meta = monthRating !== undefined ? getHappinessMeta(monthRating) : null;
            const future = isOccurrenceFuture(occ);
            const upcomingSoon = isOccurrenceUpcomingSoon(occ);
            const excerpt = stripHtmlToText(future ? occ.futureDescription : occ.description);
            const imgs = Array.isArray(occ.images) ? occ.images : [];

            return (
              <article
                key={occ.id}
                className={`flex transition-colors ${
                  future ? 'bg-[#F6FBFE] hover:bg-[#ECF6FC]' : 'hover:bg-[#F2F9FC]'
                }`}
              >
                <div
                  className={`w-1.5 shrink-0 ${future ? 'tw-future-stripe' : ''}`}
                  style={{ backgroundColor: occ.color || '#0084B4' }}
                />
                <div className="flex-1 px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <button
                        type="button"
                        onClick={() => onViewDate(normDate)}
                        className="text-xs font-bold text-[#0084B4] hover:underline cursor-pointer"
                      >
                        {formatMonthLong(normDate)}
                      </button>
                      {occ.category && (
                        <span
                          style={getCategoryBadgeStyle(occ.color || '#0084B4')}
                          className="inline-flex items-center px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold border"
                        >
                          {occ.category}
                        </span>
                      )}
                      {future && (
                        <span className="tw-future-badge inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold">
                          <Clock size={11} className="shrink-0" />
                          <span className="leading-none translate-y-[0.5px]">Acontecimiento futuro</span>
                        </span>
                      )}
                      {upcomingSoon && (
                        <span className="tw-soon-badge inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold">
                          <Clock size={11} className="shrink-0" />
                          <span className="leading-none translate-y-[0.5px]">Próximo a suceder</span>
                        </span>
                      )}
                      {meta && (
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-[3px] border ${meta.bgClass}`}>
                          {monthRating.toFixed(2)} / 10
                        </span>
                      )}
                      {(occ.hasBeenEdited
                        ? occ.edited_date || occ.created_date
                        : occ.created_date || occ.edited_date) && (
                        <span className="text-[11px] text-[#999999]">
                          ·{' '}
                          {occ.hasBeenEdited
                            ? `Editado el ${occ.edited_date || occ.created_date}`
                            : `Creado el ${occ.created_date || occ.edited_date}`}
                        </span>
                      )}
                    </div>

                    <h3 className="text-[15px] font-bold text-[#222222] leading-snug">
                      {occ.title}
                    </h3>

                    {future ? (
                      <SmartEllipsis
                        as="p"
                        lines={2}
                        text={excerpt || 'Sin descripción futura.'}
                        className={`tw-future-prose text-[13px] mt-1.5 pl-2.5 border-l-2 border-dashed border-[#8EC1DA] leading-relaxed ${
                          excerpt ? 'text-[#35556B]' : 'italic text-[#6B8FA3]'
                        }`}
                      />
                    ) : (
                      <SmartEllipsis
                        as="p"
                        lines={2}
                        text={excerpt || ''}
                        className="text-[13px] text-[#555555] mt-1.5 leading-relaxed"
                      />
                    )}

                    {imgs.length > 0 && (
                      <div className="mt-2.5 flex items-center gap-2">
                        <div className="flex -space-x-1.5">
                          {imgs.slice(0, 3).map((img, idx) => (
                            <img
                              key={img.id || idx}
                              src={img.url}
                              alt=""
                              className="w-8 h-8 rounded-[3px] object-cover bg-white p-0.5 border border-[#BFCCD4] shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
                            />
                          ))}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#667788]">
                          <ImageIcon size={12} />
                          {imgs.length} {imgs.length === 1 ? 'imagen' : 'imágenes'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 sm:pt-0.5">
                    <button
                      type="button"
                      onClick={() => onViewDate(normDate)}
                      className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-[#0084B4] cursor-pointer"
                    >
                      <Eye size={12} />
                      <span>Ver</span>
                    </button>
                    {editMode && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditOccurrence(occ)}
                          className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
                        >
                          <Pencil size={12} />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteOccurrence(occ)}
                          className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
                        >
                          <Trash2 size={12} />
                          <span>Eliminar</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
