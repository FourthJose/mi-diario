import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  Tags,
  Check,
  X,
  CheckSquare,
  Star,
  AlertCircle,
  CalendarClock
} from 'lucide-react';
import { DEFAULT_GOAL_CATEGORIES, getCategoryBadgeStyle } from '../utils/constants';
import {
  compareNullableValues,
  formatFullDateShort,
  getCreatedTimestamp,
  getGoalStatus,
  getModifiedTimestamp,
  isOccurrenceFuture,
  isGoalOverdue
} from '../utils/dates';
import { stripHtmlToText } from '../utils/html';
import SmartEllipsis from './SmartEllipsis';

export default function GoalsView({
  goals = [],
  goalCategories = DEFAULT_GOAL_CATEGORIES,
  occurrences = [],
  editMode = false,
  onManageCategories,
  onCycleStatus,
  onToggleCompleted,
  onViewGoal,
  onCreateGoal,
  onEditGoal,
  onDeleteGoal
}) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'completed' | 'failed'
  const [sortBy, setSortBy] = useState('due_desc');

  const handleCycle = onCycleStatus || onToggleCompleted;

  const occurrencesMap = useMemo(() => {
    const map = new Map();
    occurrences.forEach((occ) => {
      map.set(occ.id, occ);
    });
    return map;
  }, [occurrences]);

  const progressStats = useMemo(() => {
    let generalTotal = 0;
    let generalCompleted = 0;
    let generalFailed = 0;
    let specialTotal = 0;
    let specialCompleted = 0;
    let specialFailed = 0;

    goals.forEach((g) => {
      const st = getGoalStatus(g);
      if (g.isSpecial) {
        specialTotal += 1;
        if (st === 'completed') specialCompleted += 1;
        else if (st === 'failed') specialFailed += 1;
      } else {
        generalTotal += 1;
        if (st === 'completed') generalCompleted += 1;
        else if (st === 'failed') generalFailed += 1;
      }
    });

    const total = goals.length;
    const totalCompleted = generalCompleted + specialCompleted;
    const totalFailed = generalFailed + specialFailed;
    const completionPct = total > 0 ? Math.round((totalCompleted / total) * 100) : 0;

    return {
      total,
      totalCompleted,
      totalFailed,
      completionPct,
      generalTotal,
      generalCompleted,
      generalFailed,
      specialTotal,
      specialCompleted,
      specialFailed
    };
  }, [goals]);

  const filteredGoals = useMemo(() => {
    const q = query.trim().toLowerCase();
    return goals
      .filter((g) => {
        if (categoryFilter !== 'all' && g.category !== categoryFilter) return false;
        const st = getGoalStatus(g);
        if (statusFilter !== 'all' && st !== statusFilter) return false;
        if (!q) return true;
        const plain = stripHtmlToText(g.description).toLowerCase();
        const linkedTitles = (Array.isArray(g.occurrenceIds) ? g.occurrenceIds : [])
          .map((id) => occurrencesMap.get(id)?.title || '')
          .join(' ')
          .toLowerCase();
        return (
          (g.title || '').toLowerCase().includes(q) ||
          plain.includes(q) ||
          (g.category || '').toLowerCase().includes(q) ||
          linkedTitles.includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'due_desc' || sortBy === 'due_asc') {
          return compareNullableValues(
            a.dueDate || null,
            b.dueDate || null,
            sortBy === 'due_asc' ? 'asc' : 'desc',
            (x, y) => x.localeCompare(y)
          );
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
  }, [goals, query, categoryFilter, statusFilter, sortBy, occurrencesMap]);

  const generalGoals = useMemo(
    () => filteredGoals.filter((g) => !g.isSpecial),
    [filteredGoals]
  );

  const specialGoals = useMemo(
    () => filteredGoals.filter((g) => Boolean(g.isSpecial)),
    [filteredGoals]
  );

  const renderGoalCard = (goal) => {
    const excerpt = stripHtmlToText(goal.description);
    const linkedOccurrences = (Array.isArray(goal.occurrenceIds) ? goal.occurrenceIds : [])
      .map((id) => occurrencesMap.get(id))
      .filter(Boolean)
      .slice(0, 5);
    const dateText = goal.hasBeenEdited
      ? goal.edited_date || goal.created_date
      : goal.created_date || goal.edited_date;
    const special = Boolean(goal.isSpecial);
    const status = getGoalStatus(goal);
    const overdue = isGoalOverdue(goal);

    return (
      <article
        key={goal.id}
        className={`flex transition-colors ${
          status === 'completed'
            ? 'bg-[#FAFDFB] hover:bg-[#F2F9F5]'
            : status === 'failed' || overdue
            ? 'bg-[#FFF9F9] hover:bg-[#FEF2F2]'
            : special
            ? 'bg-[#FFFEFA] hover:bg-[#FFF9E6]'
            : 'bg-white hover:bg-[#F2F9FC]'
        }`}
      >
        <div
          className="w-1.5 shrink-0"
          style={{ backgroundColor: goal.color || '#0084B4' }}
        />

        <div className="flex-1 px-3.5 sm:px-4 py-3.5 flex flex-col min-w-0">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                disabled={!editMode}
                onClick={() => {
                  if (editMode && handleCycle) {
                    handleCycle(goal);
                  }
                }}
                title={
                  editMode
                    ? status === 'pending'
                      ? 'Marcar como completado'
                      : status === 'completed'
                      ? 'Marcar como fallido'
                      : 'Volver a pendiente'
                    : status === 'completed'
                    ? 'Objetivo completado'
                    : status === 'failed'
                    ? 'Objetivo fallido'
                    : 'Objetivo pendiente'
                }
                aria-label={
                  status === 'completed'
                    ? 'Objetivo completado'
                    : status === 'failed'
                    ? 'Objetivo fallido'
                    : 'Objetivo pendiente'
                }
                className={`mt-0.5 w-5 h-5 rounded-[3px] border flex items-center justify-center shrink-0 transition-colors ${
                  status === 'completed'
                    ? 'bg-gradient-to-b from-[#34D399] to-[#059669] border-[#047857] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]'
                    : status === 'failed'
                    ? 'bg-gradient-to-b from-[#F26B66] to-[#C9302C] border-[#96221D] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                    : 'bg-gradient-to-b from-white to-[#EDF3F7] border-[#B4C6D1] text-transparent shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)]'
                } ${
                  editMode ? 'cursor-pointer hover:brightness-95' : 'cursor-default'
                }`}
              >
                {status === 'failed' ? (
                  <X size={13} strokeWidth={3} />
                ) : (
                  <Check size={13} strokeWidth={3} />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  {goal.category && (
                    <span
                      style={getCategoryBadgeStyle(goal.color || '#0084B4')}
                      className="inline-flex items-center px-2 py-1 rounded-[3px] text-[10px] leading-none font-bold border"
                    >
                      {goal.category}
                    </span>
                  )}
                  {special && (
                    <span className="tw-soon-badge inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-[3px] text-[10px] leading-none font-bold">
                      <Star size={10} className="fill-current shrink-0" />
                      <span className="leading-none translate-y-[0.5px]">Especial</span>
                    </span>
                  )}
                  {status === 'completed' && (
                    <span className="inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-[3px] text-[10px] leading-none font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
                      <Check size={10} className="shrink-0" />
                      <span className="leading-none translate-y-[0.5px]">Completado</span>
                    </span>
                  )}
                  {status === 'failed' && (
                    <span className="tw-overdue-badge inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-[3px] text-[10px] leading-none font-bold">
                      <X size={10} className="shrink-0" />
                      <span className="leading-none translate-y-[0.5px]">Fallido</span>
                    </span>
                  )}
                  {overdue && (
                    <span className="tw-overdue-badge inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-[3px] text-[10px] leading-none font-bold">
                      <AlertCircle size={10} className="shrink-0" />
                      <span className="leading-none translate-y-[0.5px]">Retrasado</span>
                    </span>
                  )}
                  {(goal.dueDate || dateText) && (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      {goal.dueDate && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            status === 'failed' || overdue ? 'text-[#922B21]' : 'text-[#00668C]'
                          }`}
                        >
                          <CalendarClock size={11} className="shrink-0" />
                          <span>Para el {formatFullDateShort(goal.dueDate)}</span>
                        </span>
                      )}
                      {dateText && (
                        <span className="text-[11px] text-[#999999]">
                          · {goal.hasBeenEdited ? `Editado el ${dateText}` : `Creado el ${dateText}`}
                        </span>
                      )}
                    </span>
                  )}
                </div>

                <h4
                  className={`text-[14px] font-bold leading-snug ${
                    status === 'completed'
                      ? 'line-through text-[#6E808C]'
                      : status === 'failed'
                      ? 'line-through text-[#9E5250]'
                      : 'text-[#222222]'
                  }`}
                >
                  {goal.title}
                </h4>

                <SmartEllipsis
                  as="p"
                  lines={2}
                  text={excerpt || 'Sin descripción.'}
                  className="text-[12.5px] text-[#555555] mt-1 leading-relaxed"
                />
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onViewGoal(goal)}
                className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-[#0084B4] cursor-pointer"
                title="Ver objetivo"
              >
                <Eye size={12} />
                <span>Ver</span>
              </button>
              {editMode && (
                <>
                  <button
                    type="button"
                    onClick={() => onEditGoal(goal)}
                    className="tw-btn-secondary inline-flex items-center justify-center p-1.5 cursor-pointer"
                    title="Editar objetivo"
                    aria-label="Editar objetivo"
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteGoal(goal)}
                    className="tw-btn-danger inline-flex items-center justify-center p-1.5 cursor-pointer"
                    title="Eliminar objetivo"
                    aria-label="Eliminar objetivo"
                  >
                    <Trash2 size={12} />
                  </button>
                </>
              )}
            </div>
          </div>

          {linkedOccurrences.length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-[#E6EFF3]">
              <div className="flex flex-nowrap items-center justify-start gap-1.5">
                {linkedOccurrences.map((occ) => {
                  const future = isOccurrenceFuture(occ);
                  return (
                    <div
                      key={occ.id}
                      className={`flex-1 min-w-0 h-[28px] max-w-[168px] rounded-[3px] overflow-hidden flex border ${
                        future
                          ? 'border-dashed border-[#8BBFD9] bg-[#F6FBFE]'
                          : 'border-[#D5E2E9] bg-white'
                      }`}
                    >
                      <div
                        className={`w-1.5 shrink-0 ${future ? 'tw-future-stripe' : ''}`}
                        style={{ backgroundColor: occ.color || '#0084B4' }}
                      />
                      <div className="px-2 min-w-0 flex-1 flex items-center">
                        <SmartEllipsis
                          as="span"
                          lines={1}
                          text={occ.title}
                          title={occ.title}
                          className="text-[11px] font-bold text-[#222222] leading-tight w-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              Objetivos ({filteredGoals.length})
            </h2>
            <p className="text-xs text-[#667788]">
              {progressStats.total > 0 ? (
                <>
                  <span>
                    {progressStats.totalCompleted} de {progressStats.total} completados ({progressStats.completionPct}%)
                  </span>
                  {progressStats.totalFailed > 0 && (
                    <span className="text-[#922B21] font-semibold">
                      {' '}· {progressStats.totalFailed} {progressStats.totalFailed === 1 ? 'fallido' : 'fallidos'}
                    </span>
                  )}
                </>
              ) : editMode ? (
                'Checklist de metas personales · Crea objetivos y asóciales acontecimientos'
              ) : (
                'Checklist de metas personales'
              )}
            </p>
            {progressStats.total > 0 && (
              <div className="tw-progress-track h-2 max-w-sm mt-1.5 flex">
                {progressStats.specialCompleted > 0 && (
                  <div
                    className="tw-progress-fill h-full transition-all duration-200"
                    style={{
                      width: `${(progressStats.specialCompleted / progressStats.total) * 100}%`,
                      backgroundColor: '#E5AE2B'
                    }}
                    title={`Especiales completados: ${progressStats.specialCompleted}`}
                  />
                )}
                {progressStats.generalCompleted > 0 && (
                  <div
                    className="tw-progress-fill h-full transition-all duration-200"
                    style={{
                      width: `${(progressStats.generalCompleted / progressStats.total) * 100}%`,
                      backgroundColor: '#10b981'
                    }}
                    title={`Generales completados: ${progressStats.generalCompleted}`}
                  />
                )}
                {progressStats.totalFailed > 0 && (
                  <div
                    className="tw-progress-fill h-full transition-all duration-200"
                    style={{
                      width: `${(progressStats.totalFailed / progressStats.total) * 100}%`,
                      backgroundColor: '#DC2626'
                    }}
                    title={`Fallidos: ${progressStats.totalFailed}`}
                  />
                )}
              </div>
            )}
          </div>

          {editMode && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                onClick={onCreateGoal}
                className="tw-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Plus size={14} />
                <span>Crear objetivo</span>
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
              placeholder="Buscar objetivos por título, descripción o acontecimientos asociados..."
              className="tw-input w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar objetivos por categoría"
              className="tw-input px-3 py-1.5 text-xs font-bold text-[#333333] cursor-pointer"
            >
              <option value="all">Todas las categorías</option>
              {goalCategories.map((cat) => (
                <option key={cat.id || cat.name} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Ordenar objetivos"
              className="tw-input px-3 py-1.5 text-xs font-bold text-[#333333] cursor-pointer"
            >
              <option value="due_desc">Cumplimiento: más reciente</option>
              <option value="due_asc">Cumplimiento: más antiguo</option>
              <option value="alpha_asc">Alfabético (A–Z)</option>
              <option value="created_asc">Creación: ascendente</option>
              <option value="created_desc">Creación: descendente</option>
              <option value="edited_asc">Modificación: ascendente</option>
              <option value="edited_desc">Modificación: descendente</option>
            </select>

            <div className="tw-segmented">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'pending', label: 'Pendientes' },
                { id: 'completed', label: 'Completados' },
                { id: 'failed', label: 'Fallidos' }
              ].map((opt, idx) => {
                const active = statusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                    } ${active ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {goals.length === 0 ? (
        <div className="p-12 text-center bg-white">
          <div className="w-12 h-12 mx-auto rounded-[5px] bg-[#F0F5F8] border border-[#D5E2E9] flex items-center justify-center text-[#0084B4] mb-3">
            <CheckSquare size={22} />
          </div>
          <p className="text-sm font-bold text-[#333333]">
            Aún no has creado objetivos
          </p>
          <p className="text-xs text-[#777777] mt-1">
            {editMode
              ? 'Crea metas, organízalas por categoría y asocia hasta 5 acontecimientos a cada una.'
              : 'Activa el modo edición desde el encabezado para crear objetivos.'}
          </p>
          {editMode && (
            <button
              type="button"
              onClick={onCreateGoal}
              className="tw-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus size={14} />
              <span>Crear primer objetivo</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#C8DCE7] bg-white">
          {/* Columna izquierda: Objetivos generales */}
          <div className="flex flex-col min-w-0">
            <div className="tw-subbar px-4 py-2.5 min-h-[58px] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="tw-emboss text-[13px] font-bold text-[#222222] leading-tight flex items-center gap-1.5">
                  <span>Objetivos generales ({generalGoals.length})</span>
                </h3>
                <p className="text-[11px] text-[#667788] leading-tight mt-0.5">
                  Metas cotidianas y seguimiento general
                </p>
              </div>

              {progressStats.generalTotal > 0 && (
                <div className="w-28 sm:w-36 shrink-0">
                  <div className="flex items-center justify-end gap-1 text-[10px] font-bold text-[#556677] mb-1 tabular-nums">
                    <span>
                      {progressStats.generalCompleted}/{progressStats.generalTotal}
                    </span>
                    {progressStats.generalFailed > 0 && (
                      <span className="text-[#922B21]">
                        · {progressStats.generalFailed} fall.
                      </span>
                    )}
                  </div>
                  <div className="tw-progress-track h-2 w-full flex">
                    {progressStats.generalCompleted > 0 && (
                      <div
                        className="tw-progress-fill h-full transition-all duration-200"
                        style={{
                          width: `${(progressStats.generalCompleted / progressStats.generalTotal) * 100}%`,
                          backgroundColor: '#10b981'
                        }}
                      />
                    )}
                    {progressStats.generalFailed > 0 && (
                      <div
                        className="tw-progress-fill h-full transition-all duration-200"
                        style={{
                          width: `${(progressStats.generalFailed / progressStats.generalTotal) * 100}%`,
                          backgroundColor: '#DC2626'
                        }}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="max-h-[580px] overflow-y-auto tw-column-scroll divide-y divide-[#DDE9F0] bg-white flex-1">
              {generalGoals.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-xs font-medium text-[#777777]">
                    No hay objetivos generales con los filtros actuales.
                  </p>
                </div>
              ) : (
                generalGoals.map(renderGoalCard)
              )}
            </div>
          </div>

          {/* Columna derecha: Objetivos especiales */}
          <div className="flex flex-col min-w-0">
            <div className="px-4 py-2.5 min-h-[58px] flex items-center justify-between gap-3 shrink-0 bg-gradient-to-b from-[#FFFDF4] to-[#FEF5D6] border-b border-[#E3C572] shadow-[inset_0_1px_0_#FFFFFF]">
              <div className="min-w-0">
                <h3 className="tw-emboss text-[13px] font-bold text-[#6E4700] leading-tight flex items-center gap-1.5">
                  <Star size={13} className="text-[#C78B00] fill-[#F5C542] shrink-0" />
                  <span>Objetivos especiales ({specialGoals.length})</span>
                </h3>
                <p className="text-[11px] text-[#8A6218] leading-tight mt-0.5">
                  Hitos destacados y metas principales
                </p>
              </div>

              {progressStats.specialTotal > 0 && (
                <div className="w-28 sm:w-36 shrink-0">
                  <div className="flex items-center justify-end gap-1 text-[10px] font-bold text-[#7A5410] mb-1 tabular-nums">
                    <span>
                      {progressStats.specialCompleted}/{progressStats.specialTotal}
                    </span>
                    {progressStats.specialFailed > 0 && (
                      <span className="text-[#922B21]">
                        · {progressStats.specialFailed} fall.
                      </span>
                    )}
                  </div>
                  <div className="tw-progress-track h-2 w-full flex">
                    {progressStats.specialCompleted > 0 && (
                      <div
                        className="tw-progress-fill h-full transition-all duration-200"
                        style={{
                          width: `${(progressStats.specialCompleted / progressStats.specialTotal) * 100}%`,
                          backgroundColor: '#E5AE2B'
                        }}
                      />
                    )}
                    {progressStats.specialFailed > 0 && (
                      <div
                        className="tw-progress-fill h-full transition-all duration-200"
                        style={{
                          width: `${(progressStats.specialFailed / progressStats.specialTotal) * 100}%`,
                          backgroundColor: '#DC2626'
                        }}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="max-h-[580px] overflow-y-auto tw-column-scroll divide-y divide-[#EDE4C8] bg-[#FFFEFA] flex-1">
              {specialGoals.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-xs font-medium text-[#8A7548]">
                    No hay objetivos especiales con los filtros actuales.
                  </p>
                </div>
              ) : (
                specialGoals.map(renderGoalCard)
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
