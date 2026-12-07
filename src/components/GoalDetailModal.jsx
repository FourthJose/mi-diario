import React, { useEffect, useMemo } from 'react';
import { X, Pencil, Trash2, Eye, Check, Clock, CheckSquare, Star, AlertCircle, CalendarClock } from 'lucide-react';
import { getCategoryBadgeStyle } from '../utils/constants';
import {
  formatFullDateLong,
  formatMonthShort,
  getGoalStatus,
  isOccurrenceFuture,
  isOccurrenceUpcomingSoon,
  isGoalOverdue,
  normalizeYearMonth
} from '../utils/dates';
import { sanitizeHtml, ensureHtml, stripHtmlToText } from '../utils/html';
import SmartEllipsis from './SmartEllipsis';

export default function GoalDetailModal({
  goal,
  occurrences = [],
  editMode = false,
  suspended = false,
  onClose,
  onChangeStatus,
  onEditGoal,
  onDeleteGoal,
  onViewOccurrenceDate
}) {
  useEffect(() => {
    if (!goal || suspended) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goal, suspended, onClose]);

  const linkedOccurrences = useMemo(() => {
    if (!goal) return [];
    const map = new Map();
    occurrences.forEach((occ) => map.set(occ.id, occ));
    return (Array.isArray(goal.occurrenceIds) ? goal.occurrenceIds : [])
      .map((id) => map.get(id))
      .filter(Boolean)
      .slice(0, 5);
  }, [goal, occurrences]);

  if (!goal) return null;

  const hasDescription = Boolean(stripHtmlToText(goal.description));
  const status = getGoalStatus(goal);
  const overdue = isGoalOverdue(goal);

  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-[4px] bg-gradient-to-b from-[#EDF7FC] to-[#D2E9F5] border border-[#9EC8DE] text-[#0084B4] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_#FFFFFF]">
              <CheckSquare size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                {goal.category && (
                  <span
                    style={getCategoryBadgeStyle(goal.color || '#0084B4')}
                    className="inline-flex items-center text-[11px] leading-none font-bold px-2 py-1 rounded-[3px] border"
                  >
                    {goal.category}
                  </span>
                )}
                {goal.isSpecial && (
                  <span className="tw-soon-badge inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold">
                    <Star size={11} className="fill-current shrink-0" />
                    <span className="leading-none translate-y-[0.5px]">Especial</span>
                  </span>
                )}
                {status === 'completed' ? (
                  <span className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
                    <Check size={11} className="shrink-0" />
                    <span className="leading-none translate-y-[0.5px]">Completado</span>
                  </span>
                ) : status === 'failed' ? (
                  <span className="tw-overdue-badge inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold">
                    <X size={11} className="shrink-0" />
                    <span className="leading-none translate-y-[0.5px]">Fallido</span>
                  </span>
                ) : overdue ? (
                  <span className="tw-overdue-badge inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold">
                    <AlertCircle size={11} className="shrink-0" />
                    <span className="leading-none translate-y-[0.5px]">Retrasado</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center justify-center px-2 py-1 rounded-[3px] text-[11px] leading-none font-bold bg-slate-100 text-slate-600 border border-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
                    <span className="leading-none translate-y-[0.5px]">Pendiente</span>
                  </span>
                )}
              </div>
              <h2 className="tw-emboss text-[17px] font-bold text-[#222222] leading-snug">
                {goal.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {editMode && (
              <>
                <button
                  type="button"
                  onClick={() => onEditGoal(goal)}
                  className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <Pencil size={12} />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteGoal(goal)}
                  className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>Eliminar</span>
                </button>
              </>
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

        <div className="tw-subbar px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-[#667788]">
            <span>
              Creado el {goal.created_date || goal.edited_date || '—'}
              {goal.hasBeenEdited && goal.edited_date && ` · Editado el ${goal.edited_date}`}
            </span>
            {goal.dueDate && (
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  overdue ? 'text-[#922B21]' : 'text-[#00668C]'
                }`}
              >
                <CalendarClock size={12} className="shrink-0" />
                <span>Fecha de cumplimiento: {formatFullDateLong(goal.dueDate)}</span>
              </span>
            )}
          </div>

          {editMode && onChangeStatus && (
            <div className="tw-segmented">
              {[
                { id: 'pending', label: 'Pendiente' },
                { id: 'completed', label: 'Completado' },
                { id: 'failed', label: 'Fallido' }
              ].map((opt, idx) => {
                const active = status === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeStatus(goal, opt.id)}
                    className={`px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                    } ${
                      active
                        ? opt.id === 'completed'
                          ? 'bg-[#059669] text-white [text-shadow:0_-1px_0_rgba(0,0,0,0.3)]'
                          : opt.id === 'failed'
                          ? 'bg-[#C9302C] text-white [text-shadow:0_-1px_0_rgba(0,0,0,0.3)]'
                          : 'tw-seg-btn-active'
                        : 'tw-seg-btn'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-white flex flex-col gap-5">
          <div>
            {hasDescription ? (
              <div
                className="rich-content text-[14px] leading-relaxed text-[#333333]"
                dangerouslySetInnerHTML={{
                  __html: sanitizeHtml(ensureHtml(goal.description))
                }}
              />
            ) : (
              <p className="text-sm text-[#888888] italic">
                Sin descripción registrada para este objetivo.
              </p>
            )}
          </div>

          <div className="mt-auto pt-4 border-t border-[#DDE9F0]">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#667788] mb-3">
              Acontecimientos asociados ({linkedOccurrences.length}/5)
            </h3>

            {linkedOccurrences.length === 0 ? (
              <div className="p-5 rounded-[4px] border border-dashed border-[#C6D9E3] bg-[#FAFCFD] text-center">
                <p className="text-xs text-[#777777]">
                  Este objetivo aún no tiene acontecimientos asociados.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                {linkedOccurrences.map((occ) => {
                  const normDate = normalizeYearMonth(occ.date);
                  const future = isOccurrenceFuture(occ);
                  const upcomingSoon = isOccurrenceUpcomingSoon(occ);
                  const activeDesc = stripHtmlToText(
                    future ? occ.futureDescription : occ.description
                  );

                  return (
                    <article
                      key={occ.id}
                      className={`relative aspect-[5/4] overflow-hidden rounded-[4px] border shadow-[0_1px_2px_rgba(0,0,0,0.05)] ${
                        future
                          ? 'border-dashed border-[#7FB5D4] bg-gradient-to-b from-[#FAFDFE] to-[#F3F9FC]'
                          : 'border-[#C2D6E2] bg-white'
                      }`}
                    >
                      <div className="absolute inset-0 flex">
                        <div
                          className={`w-1.5 shrink-0 ${future ? 'tw-future-stripe' : ''}`}
                          style={{ backgroundColor: occ.color || '#0084B4' }}
                        />

                        <div className="flex-1 min-w-0 h-full p-2.5 flex flex-col overflow-hidden">
                          <div className="shrink-0 flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-bold text-[#0084B4]">
                              {formatMonthShort(normDate)}
                            </span>
                            {occ.category && (
                              <span
                                style={getCategoryBadgeStyle(occ.color || '#0084B4')}
                                className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] text-[9px] leading-none font-bold border max-w-full truncate"
                              >
                                {occ.category}
                              </span>
                            )}
                            {upcomingSoon ? (
                              <span className="tw-soon-badge inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] text-[9px] leading-none font-bold">
                                <Clock size={9} className="shrink-0" />
                                <span>Próximo</span>
                              </span>
                            ) : future ? (
                              <span className="tw-future-badge inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] text-[9px] leading-none font-bold">
                                <Clock size={9} className="shrink-0" />
                                <span>Futuro</span>
                              </span>
                            ) : null}
                          </div>

                          <SmartEllipsis
                            as="h4"
                            lines={2}
                            text={occ.title}
                            title={occ.title}
                            className="shrink-0 mt-1 text-[12px] font-bold text-[#222222] leading-snug"
                          />

                          <div className="flex-1 min-h-0 overflow-hidden mt-1">
                            <SmartEllipsis
                              as="p"
                              lines={3}
                              text={
                                activeDesc ||
                                (future ? 'Sin descripción futura.' : '')
                              }
                              className={`text-[11px] leading-snug ${
                                future
                                  ? `tw-future-prose ${
                                      activeDesc ? 'text-[#35556B]' : 'italic text-[#6B8FA3]'
                                    }`
                                  : 'text-[#555555]'
                              }`}
                            />
                          </div>

                          <div className="shrink-0 mt-auto pt-1.5 border-t border-[#EDF3F6] flex justify-end">
                            <button
                              type="button"
                              onClick={() => onViewOccurrenceDate(normDate)}
                              className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-[#0084B4] cursor-pointer"
                            >
                              <Eye size={11} />
                              <span>Ver</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
