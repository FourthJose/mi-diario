import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Clock,
  Download
} from 'lucide-react';
import {
  formatMonthLong,
  isOccurrenceFuture,
  isOccurrenceUpcomingSoon,
  normalizeYearMonth
} from '../utils/dates';
import { getCategoryBadgeStyle, getHappinessMeta } from '../utils/constants';
import { sanitizeHtml, ensureHtml, stripHtmlToText } from '../utils/html';
import { downloadImageAsPng } from '../utils/imageCompression';
import SmartEllipsis from './SmartEllipsis';

export default function OccurrenceDetailModal({
  selectedDate,
  occurrences = [],
  rating,
  editMode = false,
  onClose,
  onAddOccurrence,
  onEditOccurrence,
  onDeleteOccurrence,
  onEditRating
}) {
  const [lightbox, setLightbox] = useState(null);

  useEffect(() => {
    setLightbox(null);
  }, [selectedDate]);

  useEffect(() => {
    if (!selectedDate) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (lightbox) {
          setLightbox(null);
        } else {
          onClose();
        }
      } else if (lightbox && e.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
        );
      } else if (lightbox && e.key === 'ArrowLeft') {
        setLightbox((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index - 1 + prev.images.length) % prev.images.length
              }
            : null
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedDate, lightbox, onClose]);

  if (!selectedDate) return null;

  const normDate = normalizeYearMonth(selectedDate);
  const happinessVal = rating ? Number(rating.happiness) : null;
  const meta = getHappinessMeta(happinessVal);

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-3 sm:p-5"
      >
        <div
          className="tw-modal max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden"
        >
          <div className="tw-modal-header px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[4px] bg-gradient-to-b from-[#EDF7FC] to-[#D2E9F5] border border-[#9EC8DE] text-[#0084B4] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_#FFFFFF]">
                <Calendar size={17} />
              </div>
              <div>
                <h2 className="tw-emboss text-[16px] font-bold text-[#222222] leading-tight">
                  {formatMonthLong(normDate)}
                </h2>
                <p className="text-[11px] text-[#667788]">{normDate}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {editMode && (
                <button
                  type="button"
                  onClick={() => onAddOccurrence(normDate)}
                  className="tw-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Agregar acontecimiento</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="tw-subbar px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#555555]">Felicidad del mes:</span>
              {happinessVal !== null ? (
                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] text-xs font-bold border ${meta.bgClass}`}>
                  {happinessVal.toFixed(2)} / 10 · {meta.label}
                </span>
              ) : (
                <span className="text-xs text-[#888888]">Sin rating registrado</span>
              )}
            </div>
            {editMode && (
              <button
                type="button"
                onClick={() => onEditRating(normDate, rating)}
                className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
              >
                <Pencil size={12} />
                <span>{rating ? 'Editar rating' : 'Asignar rating'}</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-white">
            {occurrences.length === 0 ? (
              <div className="text-center py-10 px-4 border border-dashed border-[#C6D9E3] rounded-[5px] bg-[#FAFCFD]">
                <p className="text-sm font-medium text-[#666666]">
                  No hay acontecimientos registrados en {formatMonthLong(normDate)}.
                </p>
                {editMode && (
                  <button
                    type="button"
                    onClick={() => onAddOccurrence(normDate)}
                    className="tw-btn-primary mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Crear primer acontecimiento de este mes</span>
                  </button>
                )}
              </div>
            ) : (
              occurrences.map((occurrence) => {
                const imgs = Array.isArray(occurrence.images) ? occurrence.images : [];
                const future = isOccurrenceFuture(occurrence);
                const upcomingSoon = isOccurrenceUpcomingSoon(occurrence);
                const hasFutureText = Boolean(stripHtmlToText(occurrence.futureDescription));

                return (
                  <article
                    key={occurrence.id}
                    className={`rounded-[5px] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.05)] ${
                      future
                        ? 'border border-dashed border-[#7FB5D4] bg-gradient-to-b from-[#FAFDFE] to-[#F3F9FC]'
                        : 'border border-[#C2D6E2] bg-white'
                    }`}
                  >
                    <div className="flex">
                      <div
                        className={`w-1.5 shrink-0 ${future ? 'tw-future-stripe' : ''}`}
                        style={{ backgroundColor: occurrence.color || '#0084B4' }}
                      />
                      <div className="flex-1 p-4 sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                              {occurrence.category && (
                                <span
                                  style={getCategoryBadgeStyle(occurrence.color || '#0084B4')}
                                  className="inline-flex items-center text-[11px] leading-none font-bold px-2 py-1 rounded-[3px] border"
                                >
                                  {occurrence.category}
                                </span>
                              )}
                              {future && (
                                <span className="tw-future-badge inline-flex items-center justify-center gap-1 text-[11px] leading-none font-bold px-2 py-1 rounded-[3px]">
                                  <Clock size={11} className="shrink-0" />
                                  <span className="leading-none translate-y-[0.5px]">Acontecimiento futuro</span>
                                </span>
                              )}
                              {upcomingSoon && (
                                <span className="tw-soon-badge inline-flex items-center justify-center gap-1 text-[11px] leading-none font-bold px-2 py-1 rounded-[3px]">
                                  <Clock size={11} className="shrink-0" />
                                  <span className="leading-none translate-y-[0.5px]">Próximo a suceder</span>
                                </span>
                              )}
                              {(occurrence.created_date || occurrence.edited_date) && (
                                <span className="text-[11px] text-[#888888]">
                                  Creado el {occurrence.created_date || occurrence.edited_date}
                                  {occurrence.hasBeenEdited && occurrence.edited_date && ` · Editado el ${occurrence.edited_date}`}
                                </span>
                              )}
                            </div>
                            <h3 className="text-[16px] font-bold text-[#222222]">
                              {occurrence.title}
                            </h3>
                          </div>

                          {editMode && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onEditOccurrence(occurrence)}
                                className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
                              >
                                <Pencil size={12} />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteOccurrence(occurrence)}
                                className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
                              >
                                <Trash2 size={12} />
                                <span>Eliminar</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {future ? (
                          <div className="tw-future-box p-3.5 mt-3.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#00668C] mb-1.5 inline-flex items-center gap-1">
                              <Clock size={11} />
                              <span>Descripción futura</span>
                            </p>
                            {hasFutureText ? (
                              <div
                                className="rich-content tw-future-prose"
                                dangerouslySetInnerHTML={{
                                  __html: sanitizeHtml(ensureHtml(occurrence.futureDescription))
                                }}
                              />
                            ) : (
                              <p className="tw-future-prose italic text-xs text-[#6B8FA3]">
                                Sin descripción futura registrada.
                              </p>
                            )}
                          </div>
                        ) : (
                          <div
                            className="rich-content mt-3.5"
                            dangerouslySetInnerHTML={{
                              __html: sanitizeHtml(ensureHtml(occurrence.description))
                            }}
                          />
                        )}

                        {imgs.length > 0 && (
                          <div className="mt-4 pt-3.5 border-t border-[#E8EEF2]">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#888888] mb-2.5">
                              Imágenes ({imgs.length})
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                              {imgs.map((img, idx) => (
                                <button
                                  key={img.id || idx}
                                  type="button"
                                  onClick={() => setLightbox({ images: imgs, index: idx })}
                                  className="tw-photo-frame group relative overflow-hidden aspect-4/3 text-left cursor-pointer"
                                >
                                  <div className="relative w-full h-full overflow-hidden rounded-[2px] bg-[#F5F8FA]">
                                    <img
                                      src={img.url}
                                      alt={img.caption || occurrence.title}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                    {img.caption && (
                                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1.5">
                                        <SmartEllipsis
                                          as="p"
                                          lines={1}
                                          text={img.caption}
                                          className="text-[11px] text-white"
                                        />
                                      </div>
                                    )}
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>

      {lightbox && lightbox.images[lightbox.index] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadImageAsPng(
                  lightbox.images[lightbox.index].url,
                  lightbox.images[lightbox.index].caption || 'acontecimiento'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] bg-white/15 text-white hover:bg-white/25 transition-colors text-xs font-bold cursor-pointer"
              title="Descargar imagen en formato PNG"
            >
              <Download size={15} />
              <span>Descargar PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="p-2 rounded-[4px] bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
              aria-label="Cerrar vista ampliada"
            >
              <X size={20} />
            </button>
          </div>

          {lightbox.images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) => ({
                    ...prev,
                    index: (prev.index - 1 + prev.images.length) % prev.images.length
                  }));
                }}
                className="absolute left-4 p-2.5 rounded-[4px] bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
                aria-label="Imagen anterior"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) => ({
                    ...prev,
                    index: (prev.index + 1) % prev.images.length
                  }));
                }}
                className="absolute right-4 p-2.5 rounded-[4px] bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
                aria-label="Siguiente imagen"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}

          <div
            className="max-w-5xl max-h-[88vh] flex flex-col items-center gap-3"
          >
            <img
              src={lightbox.images[lightbox.index].url}
              alt={lightbox.images[lightbox.index].caption || 'Imagen del acontecimiento'}
              className="max-h-[78vh] max-w-full rounded-[4px] object-contain shadow-2xl border border-white/15"
            />
            {lightbox.images[lightbox.index].caption && (
              <p className="text-xs font-medium text-white bg-black/70 px-3.5 py-1.5 rounded-[4px]">
                {lightbox.images[lightbox.index].caption}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
