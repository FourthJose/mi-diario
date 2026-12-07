import React, { useState, useEffect, useMemo } from 'react';
import { X, Save, Search, Check, CalendarDays, Star, AlertCircle } from 'lucide-react';
import RichTextEditor from './RichTextEditor';
import { DEFAULT_GOAL_CATEGORIES, getCategoryBadgeStyle } from '../utils/constants';
import {
  compareYearMonth,
  formatEditedDate,
  formatMonthShort,
  getGoalStatus,
  isOccurrenceFuture,
  isGoalOverdue,
  normalizeYearMonth
} from '../utils/dates';
import { ensureHtml } from '../utils/html';
import SmartEllipsis from './SmartEllipsis';

const MAX_GOAL_OCCURRENCES = 5;

export default function GoalEditorModal({
  open,
  initialGoal,
  categories = DEFAULT_GOAL_CATEGORIES,
  occurrences = [],
  onManageCategories,
  onSave,
  onDiscard
}) {
  const isEditing = Boolean(initialGoal);
  const fallbackCat = categories[0] || DEFAULT_GOAL_CATEGORIES[0];

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState('pending');
  const [isSpecial, setIsSpecial] = useState(false);
  const [category, setCategory] = useState(fallbackCat.name);
  const [color, setColor] = useState(fallbackCat.color);
  const [description, setDescription] = useState('<p></p>');
  const [occurrenceIds, setOccurrenceIds] = useState([]);
  const [occurrenceQuery, setOccurrenceQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(initialGoal?.title || '');
    setDueDate(initialGoal?.dueDate || '');
    setStatus(initialGoal ? getGoalStatus(initialGoal) : 'pending');
    setIsSpecial(Boolean(initialGoal?.isSpecial));
    setCategory(initialGoal?.category || fallbackCat.name);
    setColor(initialGoal?.color || fallbackCat.color);
    setDescription(ensureHtml(initialGoal?.description || ''));
    setOccurrenceIds(
      Array.isArray(initialGoal?.occurrenceIds)
        ? Array.from(new Set(initialGoal.occurrenceIds.filter(Boolean))).slice(0, MAX_GOAL_OCCURRENCES)
        : []
    );
    setOccurrenceQuery('');
    setSaving(false);
    setError('');
  }, [open, initialGoal]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onDiscard();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onDiscard]);

  const sortedOccurrences = useMemo(() => {
    return [...occurrences].sort((a, b) => -compareYearMonth(a.date, b.date));
  }, [occurrences]);

  const occurrencesMap = useMemo(() => {
    const map = new Map();
    occurrences.forEach((occ) => map.set(occ.id, occ));
    return map;
  }, [occurrences]);

  const filteredOccurrences = useMemo(() => {
    const q = occurrenceQuery.trim().toLowerCase();
    if (!q) return sortedOccurrences;
    return sortedOccurrences.filter((occ) => {
      const norm = normalizeYearMonth(occ.date);
      return (
        (occ.title || '').toLowerCase().includes(q) ||
        (occ.category || '').toLowerCase().includes(q) ||
        norm.includes(q) ||
        formatMonthShort(norm).toLowerCase().includes(q)
      );
    });
  }, [sortedOccurrences, occurrenceQuery]);

  if (!open) return null;

  const handleSelectCategory = (cat) => {
    setCategory(cat.name);
    setColor(cat.color);
  };

  const toggleOccurrenceId = (occId) => {
    setError('');
    setOccurrenceIds((prev) => {
      if (prev.includes(occId)) {
        return prev.filter((id) => id !== occId);
      }
      if (prev.length >= MAX_GOAL_OCCURRENCES) {
        return prev;
      }
      return [...prev, occId];
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('El título del objetivo es obligatorio.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const todayFormatted = formatEditedDate(new Date());
      const goalPayload = {
        id:
          initialGoal?.id ||
          `goal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmedTitle,
        dueDate: dueDate.trim(),
        status,
        completed: status === 'completed',
        isSpecial: Boolean(isSpecial),
        category,
        color,
        description: description || '<p></p>',
        occurrenceIds: occurrenceIds.slice(0, MAX_GOAL_OCCURRENCES),
        hasBeenEdited: Boolean(initialGoal),
        created_date: initialGoal
          ? initialGoal.created_date || initialGoal.edited_date || todayFormatted
          : todayFormatted,
        edited_date: initialGoal ? todayFormatted : ''
      };

      await onSave(goalPayload);
    } catch (err) {
      setError(err.message || 'No se pudo guardar el objetivo.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditing ? 'Editar objetivo' : 'Crear nuevo objetivo'}
            </h2>
            <p className="text-[11px] text-[#666666] mt-0.5">
              Los cambios se guardan de inmediato al pulsar Guardar. Si descartas, no cambia nada.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onDiscard}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5 bg-white">
          {error && (
            <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
              <div className="md:col-span-8">
                <label className="block text-xs font-bold text-[#444444] mb-1">
                  Título del objetivo
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Terminar la carrera, correr un maratón..."
                  required
                  className="tw-input w-full px-3 py-2 text-sm font-medium"
                />
              </div>

              <div className="md:col-span-4">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-[#444444]">
                    Fecha de cumplimiento
                  </label>
                  {dueDate && (
                    <button
                      type="button"
                      onClick={() => setDueDate('')}
                      className="text-[11px] font-bold text-[#0084B4] hover:underline cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="tw-input w-full px-3 py-2 text-sm font-medium"
                />
                {isGoalOverdue({ dueDate, status }) && (
                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#922B21]">
                    <AlertCircle size={11} className="shrink-0" />
                    <span>Esta fecha ya pasó: se marcará como retrasado.</span>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-[4px] border border-[#D5E2E9] bg-[#F7FAFC]">
                <span className="text-xs font-bold text-[#444444]">Estado</span>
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
                        onClick={() => setStatus(opt.id)}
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
              </div>

              <label
                className={`flex items-center gap-2.5 px-3 py-2 rounded-[4px] border cursor-pointer select-none transition-colors ${
                  isSpecial
                    ? 'border-[#D6A134] bg-[#FFF8DC]'
                    : 'border-[#D5E2E9] bg-[#F7FAFC]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isSpecial}
                  onChange={(e) => setIsSpecial(e.target.checked)}
                  className="w-4 h-4 accent-[#D6A134] rounded cursor-pointer"
                />
                <Star
                  size={13}
                  className={isSpecial ? 'text-[#C78B00] fill-[#F5C542] shrink-0' : 'text-[#888888] shrink-0'}
                />
                <span className="text-xs font-bold text-[#222222]">
                  Objetivo especial
                </span>
              </label>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2.5">
                <label className="text-xs font-bold text-[#444444]">
                  Categoría y color
                </label>
                {onManageCategories && (
                  <button
                    type="button"
                    onClick={onManageCategories}
                    className="text-[11px] font-bold text-[#0084B4] hover:underline cursor-pointer"
                  >
                    Editar categorías
                  </button>
                )}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#666666] cursor-pointer">
                <span>Color personalizado</span>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-6 h-6 rounded-[3px] border border-[#CCCCCC] cursor-pointer bg-transparent p-0.5"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const selected = category === cat.name;
                return (
                  <button
                    key={cat.id || cat.name}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    style={getCategoryBadgeStyle(cat.color, { selected })}
                    className={`inline-flex items-center px-2.5 py-1 rounded-[3px] text-xs leading-none font-bold border transition-all cursor-pointer ${
                      selected ? 'opacity-100' : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              Descripción
            </label>
            <RichTextEditor
              value={description}
              onChange={setDescription}
              placeholder="Describe en qué consiste este objetivo, qué significa para ti o qué pasos implica..."
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#444444]">
                Acontecimientos asociados ({occurrenceIds.length}/{MAX_GOAL_OCCURRENCES})
              </label>
              <span className="text-[11px] text-[#888888]">
                Puedes vincular hasta {MAX_GOAL_OCCURRENCES} acontecimientos relacionados
              </span>
            </div>

            {occurrenceIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 p-2.5 rounded-[4px] bg-[#F5FAFC] border border-[#D5E2E9]">
                {occurrenceIds.map((id) => {
                  const occ = occurrencesMap.get(id);
                  if (!occ) return null;
                  const future = isOccurrenceFuture(occ);
                  return (
                    <span
                      key={id}
                      className={`inline-flex items-center rounded-[3px] overflow-hidden border text-[11px] font-bold ${
                        future
                          ? 'border-dashed border-[#8BBFD9] bg-white'
                          : 'border-[#C2D6E2] bg-white'
                      }`}
                    >
                      <span
                        className={`w-1.5 self-stretch shrink-0 ${future ? 'tw-future-stripe' : ''}`}
                        style={{ backgroundColor: occ.color || '#0084B4' }}
                      />
                      <span className="px-2 py-1 text-[#222222] max-w-[200px] truncate">
                        {occ.title}
                      </span>
                      <span className="text-[10px] text-[#778899] pr-1.5">
                        ({formatMonthShort(normalizeYearMonth(occ.date))})
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleOccurrenceId(id)}
                        className="px-1.5 py-1 text-[#888888] hover:text-[#BD362F] hover:bg-[#FDF2F2] transition-colors cursor-pointer"
                        title="Quitar acontecimiento"
                        aria-label={`Quitar ${occ.title}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="rounded-[4px] border border-[#C6D9E3] bg-[#FAFCFD] overflow-hidden">
              <div className="p-2 border-b border-[#D5E2E9] bg-[#F4FAFD]">
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#888888]"
                  />
                  <input
                    type="text"
                    value={occurrenceQuery}
                    onChange={(e) => setOccurrenceQuery(e.target.value)}
                    placeholder="Buscar acontecimientos por título, categoría o fecha..."
                    className="tw-input w-full pl-8 pr-3 py-1 text-xs"
                  />
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-[#E8EEF2] bg-white">
                {filteredOccurrences.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[#888888]">
                    {occurrences.length === 0
                      ? 'Aún no hay acontecimientos creados para asociar.'
                      : 'No se encontraron acontecimientos con esa búsqueda.'}
                  </div>
                ) : (
                  filteredOccurrences.map((occ) => {
                    const selected = occurrenceIds.includes(occ.id);
                    const limitReached = occurrenceIds.length >= MAX_GOAL_OCCURRENCES && !selected;
                    const future = isOccurrenceFuture(occ);

                    return (
                      <button
                        key={occ.id}
                        type="button"
                        disabled={limitReached}
                        onClick={() => toggleOccurrenceId(occ.id)}
                        className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
                          selected
                            ? 'bg-[#EDF6FA] hover:bg-[#E2F1F8]'
                            : limitReached
                            ? 'opacity-45 cursor-not-allowed'
                            : 'hover:bg-[#F5FAFC] cursor-pointer'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[#0084B4] border-[#0573B0] text-white'
                              : 'bg-white border-[#B9C8D1] text-transparent'
                          }`}
                        >
                          <Check size={11} strokeWidth={3} />
                        </span>
                        <span
                          className={`w-1.5 h-4 rounded-[1px] shrink-0 ${
                            future ? 'tw-future-stripe' : ''
                          }`}
                          style={{ backgroundColor: occ.color || '#0084B4' }}
                        />
                        <SmartEllipsis
                          as="span"
                          lines={1}
                          text={occ.title}
                          className="text-xs font-bold text-[#222222] min-w-0 flex-1"
                        />
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#667788] shrink-0">
                          <CalendarDays size={11} />
                          <span>{formatMonthShort(normalizeYearMonth(occ.date))}</span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onDiscard}
            className="tw-btn-secondary px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            Descartar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Save size={14} />
            <span>{saving ? 'Guardando...' : 'Guardar'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
