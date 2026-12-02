import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  Image as ImageIcon,
  ArrowUpDown,
  Tags
} from 'lucide-react';
import { DEFAULT_EVENT_CATEGORIES, getCategoryBadgeStyle, getHappinessMeta } from '../utils/constants';
import { compareYearMonth, formatMonthLong, normalizeYearMonth } from '../utils/dates';
import { stripHtmlToText } from '../utils/html';
import SmartEllipsis from './SmartEllipsis';

export default function EventsView({
  events = [],
  ratings = [],
  categories = DEFAULT_EVENT_CATEGORIES,
  editMode = false,
  onManageCategories,
  onViewDate,
  onCreateEvent,
  onEditEvent,
  onDeleteEvent
}) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState('desc');

  const ratingsMap = useMemo(() => {
    const map = new Map();
    ratings.forEach((r) => {
      map.set(normalizeYearMonth(r.date), Number(r.happiness));
    });
    return map;
  }, [ratings]);

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events
      .filter((ev) => {
        if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
        if (!q) return true;
        const plain = stripHtmlToText(ev.description).toLowerCase();
        return (
          ev.title.toLowerCase().includes(q) ||
          plain.includes(q) ||
          normalizeYearMonth(ev.date).includes(q) ||
          formatMonthLong(ev.date).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const cmp = compareYearMonth(a.date, b.date);
        return sortOrder === 'desc' ? -cmp : cmp;
      });
  }, [events, query, categoryFilter, sortOrder]);

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              Eventos ({filteredEvents.length})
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
                onClick={onCreateEvent}
                className="tw-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Plus size={14} />
                <span>Crear evento</span>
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

            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              className="tw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <ArrowUpDown size={13} className="text-[#666666]" />
              <span>{sortOrder === 'desc' ? 'Más recientes' : 'Más antiguos'}</span>
            </button>
          </div>
        </div>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="p-12 text-center bg-white">
          <p className="text-sm font-medium text-[#777777]">
            No se encontraron eventos con los filtros actuales.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#DDE9F0] bg-white">
          {filteredEvents.map((ev) => {
            const normDate = normalizeYearMonth(ev.date);
            const monthRating = ratingsMap.get(normDate);
            const meta = monthRating !== undefined ? getHappinessMeta(monthRating) : null;
            const excerpt = stripHtmlToText(ev.description);
            const imgs = Array.isArray(ev.images) ? ev.images : [];

            return (
              <article
                key={ev.id}
                className="flex hover:bg-[#F2F9FC] transition-colors"
              >
                <div
                  className="w-1.5 shrink-0"
                  style={{ backgroundColor: ev.color || '#0084B4' }}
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
                      {ev.category && (
                        <span
                          style={getCategoryBadgeStyle(ev.color || '#0084B4')}
                          className="inline-flex items-center px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold border"
                        >
                          {ev.category}
                        </span>
                      )}
                      {meta && (
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-[3px] border ${meta.bgClass}`}>
                          {monthRating.toFixed(2)} / 10
                        </span>
                      )}
                      {ev.edited_date && (
                        <span className="text-[11px] text-[#999999]">
                          · Editado el {ev.edited_date}
                        </span>
                      )}
                    </div>

                    <h3 className="text-[15px] font-bold text-[#222222] leading-snug">
                      {ev.title}
                    </h3>

                    <SmartEllipsis
                      as="p"
                      lines={2}
                      text={excerpt || 'Sin descripción.'}
                      className="text-[13px] text-[#555555] mt-1.5 leading-relaxed"
                    />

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
                          onClick={() => onEditEvent(ev)}
                          className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
                        >
                          <Pencil size={12} />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev)}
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
