import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  User,
  ArrowUpDown,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  Save
} from 'lucide-react';
import { getCharacterRankBadgeClass } from '../utils/constants';
import { compareNullableValues, getCreatedTimestamp, getModifiedTimestamp } from '../utils/dates';
import { stripHtmlToText } from '../utils/html';
import SmartEllipsis from './SmartEllipsis';

const BASE_FONT_SIZE = 13;
const MIN_FONT_SIZE = 8;
const LINE_HEIGHT_RATIO = 1.5;
const BASE_LINE_HEIGHT = BASE_FONT_SIZE * LINE_HEIGHT_RATIO;
const BASE_EXCERPT_MT = 8;
const BASE_FOOTER_PT = 8;
const BASE_DATE_FS = 11;
const BASE_VIEW_FOOTER_H = BASE_FOOTER_PT + 1 + Math.ceil(BASE_DATE_FS * 1.25);
const SCALABLE_VIEW_H =
  2 * BASE_LINE_HEIGHT + BASE_EXCERPT_MT + BASE_FOOTER_PT + BASE_DATE_FS * 1.25;
const BASE_EDIT_BTN_H = 26;
const BASE_EDIT_FOOTER_SCALABLE_H = BASE_FOOTER_PT + BASE_EDIT_BTN_H;

function CharacterCardRightColumn({
  ch,
  idx,
  rank,
  hasLogo,
  excerpt,
  editMode,
  isReordering,
  totalCount,
  onEditCharacter,
  onDeleteCharacter,
  moveDraftItem
}) {
  const columnRef = useRef(null);
  const headerRef = useRef(null);
  const buttonsRef = useRef(null);
  const fullButtonsBaseWidthRef = useRef(null);

  const initialLayout = {
    lines: editMode ? 5 : 6,
    fontSize: BASE_FONT_SIZE,
    scale: 1,
    iconOnly: false
  };
  const [layout, setLayout] = useState(initialLayout);
  const layoutRef = useRef(initialLayout);

  useLayoutEffect(() => {
    const columnEl = columnRef.current;
    const headerEl = headerRef.current;
    if (!columnEl || !headerEl) return;

    const measure = () => {
      const columnH = columnEl.clientHeight;
      const columnW = columnEl.clientWidth;
      const headerH = headerEl.offsetHeight;
      if (columnH <= 0) return;

      const availableBelowHeader = columnH - headerH;
      const viewAvailAtBase = availableBelowHeader - BASE_EXCERPT_MT - BASE_VIEW_FOOTER_H;
      const viewLinesAtBase = Math.floor(viewAvailAtBase / BASE_LINE_HEIGHT);

      let fontSize;
      let scale;
      let viewLines;

      if (viewLinesAtBase > 2) {
        fontSize = BASE_FONT_SIZE;
        scale = 1;
        viewLines = viewLinesAtBase;
      } else {
        viewLines = 2;
        const rawScale = (availableBelowHeader - 2) / SCALABLE_VIEW_H;
        const rawFs = BASE_FONT_SIZE * rawScale;
        fontSize = Math.max(
          MIN_FONT_SIZE,
          Math.min(BASE_FONT_SIZE, Math.floor(rawFs * 2) / 2)
        );
        scale = fontSize / BASE_FONT_SIZE;
      }

      let lines = editMode ? Math.max(1, viewLines - 1) : viewLines;

      if (editMode) {
        const editAvailH =
          availableBelowHeader -
          BASE_EXCERPT_MT * scale -
          (1 + BASE_EDIT_FOOTER_SCALABLE_H * scale);
        if (lines * fontSize * LINE_HEIGHT_RATIO > editAvailH - 0.5) {
          if (lines > 1) {
            lines = Math.max(
              1,
              Math.floor((editAvailH - 0.5) / (fontSize * LINE_HEIGHT_RATIO))
            );
          }
          if (lines === 1 && fontSize * LINE_HEIGHT_RATIO > editAvailH - 0.5) {
            fontSize = Math.max(
              MIN_FONT_SIZE,
              Math.min(
                fontSize,
                Math.floor(((editAvailH - 0.5) / LINE_HEIGHT_RATIO) * 2) / 2
              )
            );
            scale = fontSize / BASE_FONT_SIZE;
          }
        }
      }

      let iconOnly = false;
      if (editMode && !isReordering && buttonsRef.current) {
        if (!layoutRef.current.iconOnly && buttonsRef.current.offsetWidth > 0) {
          fullButtonsBaseWidthRef.current =
            buttonsRef.current.offsetWidth / (layoutRef.current.scale || 1);
        }
        const projectedFullW = (fullButtonsBaseWidthRef.current || 166) * scale;
        iconOnly = columnW > 0 && projectedFullW > columnW * 0.525;
      }

      const prev = layoutRef.current;
      if (
        prev.lines !== lines ||
        prev.fontSize !== fontSize ||
        prev.scale !== scale ||
        prev.iconOnly !== iconOnly
      ) {
        const next = { lines, fontSize, scale, iconOnly };
        layoutRef.current = next;
        setLayout(next);
      }
    };

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(columnEl);
      ro.observe(headerEl);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [editMode, isReordering]);

  const baseEditBtnSize = BASE_EDIT_BTN_H * layout.scale;
  const iconBtnSize = Math.max(19, Math.round(baseEditBtnSize * 1.2));
  const iconSize = layout.iconOnly
    ? Math.max(12, Math.round(iconBtnSize * 0.54))
    : Math.max(9, Math.round(12 * layout.scale));
  const footerPaddingTop = layout.iconOnly
    ? Math.max(1.5, BASE_FOOTER_PT * layout.scale - Math.max(0, iconBtnSize - baseEditBtnSize))
    : BASE_FOOTER_PT * layout.scale;
  const footerStyle = {
    paddingTop: `${footerPaddingTop.toFixed(1)}px`,
    gap: `${(8 * layout.scale).toFixed(1)}px`,
    ...(editMode && !isReordering && layout.iconOnly
      ? { height: `${Math.round(1 + (BASE_FOOTER_PT + BASE_EDIT_BTN_H) * layout.scale)}px` }
      : {})
  };

  return (
    <div ref={columnRef} className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
      <div ref={headerRef} className="flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0 flex-1">
          <SmartEllipsis
            as="h3"
            lines={1}
            text={ch.name}
            className="text-[15px] font-bold text-[#222222] leading-snug"
          />
          {hasLogo ? (
            <img
              src={ch.sourceLogo}
              alt={ch.source || 'Logo de franquicia'}
              title={ch.source || undefined}
              draggable={false}
              className={`h-[22px] w-auto max-w-[180px] object-contain object-left mt-1 block ${
                isReordering ? 'pointer-events-none select-none' : ''
              }`}
            />
          ) : (
            ch.source && (
              <SmartEllipsis
                as="p"
                lines={1}
                text={ch.source}
                className="text-[12px] font-normal text-[#888888] mt-0.5 leading-snug"
              />
            )
          )}
        </div>

        {isReordering ? (
          <span className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[3px] bg-gradient-to-b from-[#F4FAFD] to-[#DCEEF7] border border-[#9EC9DF] shadow-[inset_0_1px_0_#FFFFFF] text-[11px] leading-none font-bold text-[#0084B4] shrink-0">
            <GripVertical size={12} className="shrink-0" />
            <span className="leading-none tabular-nums translate-y-[0.5px]">
              #{idx + 1}
            </span>
          </span>
        ) : (
          <span
            className={`inline-flex items-center justify-center px-2 py-1 rounded-[3px] border text-[11px] leading-none font-bold shrink-0 ${getCharacterRankBadgeClass(
              rank
            )}`}
            title={`Puesto #${rank}`}
          >
            <span className="leading-none tabular-nums translate-y-[0.5px]">
              #{rank}
            </span>
          </span>
        )}
      </div>

      <div
        className="flex-1 min-h-0 overflow-hidden"
        style={{ marginTop: `${(BASE_EXCERPT_MT * layout.scale).toFixed(1)}px` }}
      >
        <SmartEllipsis
          as="p"
          lines={layout.lines}
          text={excerpt || ''}
          className="text-[#555555] leading-[1.5]"
          style={{ fontSize: `${layout.fontSize}px` }}
        />
      </div>

      <div
        className="shrink-0 mt-auto border-t border-[#EDF3F6] flex flex-nowrap items-center justify-between"
        style={footerStyle}
      >
        <SmartEllipsis
          as="span"
          lines={1}
          text={
            ch.hasBeenEdited
              ? `Editado el ${ch.edited_date || ch.created_date || '—'}`
              : `Añadido el ${ch.created_date || ch.edited_date || '—'}`
          }
          className="text-[#999999] leading-tight min-w-0 flex-1"
          style={{ fontSize: `${(BASE_DATE_FS * layout.scale).toFixed(2)}px` }}
        />

        {editMode &&
          (isReordering ? (
            <div
              className="flex items-center shrink-0"
              style={{ gap: `${(6 * layout.scale).toFixed(1)}px` }}
            >
              <button
                type="button"
                disabled={idx === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  moveDraftItem(idx, idx - 1);
                }}
                className="tw-btn-secondary inline-flex items-center font-bold disabled:opacity-40 cursor-pointer"
                style={{
                  padding: `${(4 * layout.scale).toFixed(1)}px ${(8 * layout.scale).toFixed(1)}px`,
                  fontSize: `${(12 * layout.scale).toFixed(2)}px`,
                  gap: `${(2 * layout.scale).toFixed(1)}px`
                }}
                title="Mover antes"
              >
                <ChevronLeft size={Math.max(9, Math.round(13 * layout.scale))} />
                <span>Subir</span>
              </button>
              <button
                type="button"
                disabled={idx === totalCount - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  moveDraftItem(idx, idx + 1);
                }}
                className="tw-btn-secondary inline-flex items-center font-bold disabled:opacity-40 cursor-pointer"
                style={{
                  padding: `${(4 * layout.scale).toFixed(1)}px ${(8 * layout.scale).toFixed(1)}px`,
                  fontSize: `${(12 * layout.scale).toFixed(2)}px`,
                  gap: `${(2 * layout.scale).toFixed(1)}px`
                }}
                title="Mover después"
              >
                <span>Bajar</span>
                <ChevronRight size={Math.max(9, Math.round(13 * layout.scale))} />
              </button>
            </div>
          ) : (
            <div
              ref={buttonsRef}
              className="flex items-center shrink-0"
              style={{ gap: `${(6 * layout.scale).toFixed(1)}px` }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditCharacter(ch);
                }}
                className="tw-btn-secondary inline-flex items-center justify-center font-bold cursor-pointer"
                style={
                  layout.iconOnly
                    ? {
                        width: `${iconBtnSize}px`,
                        height: `${iconBtnSize}px`,
                        padding: 0
                      }
                    : {
                        padding: `${(4 * layout.scale).toFixed(1)}px ${(10 * layout.scale).toFixed(1)}px`,
                        fontSize: `${(12 * layout.scale).toFixed(2)}px`,
                        gap: `${(4 * layout.scale).toFixed(1)}px`
                      }
                }
                title="Editar"
                aria-label="Editar"
              >
                <Pencil size={iconSize} />
                {!layout.iconOnly && <span>Editar</span>}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteCharacter(ch);
                }}
                className="tw-btn-danger inline-flex items-center justify-center font-bold cursor-pointer"
                style={
                  layout.iconOnly
                    ? {
                        width: `${iconBtnSize}px`,
                        height: `${iconBtnSize}px`,
                        padding: 0
                      }
                    : {
                        padding: `${(4 * layout.scale).toFixed(1)}px ${(10 * layout.scale).toFixed(1)}px`,
                        fontSize: `${(12 * layout.scale).toFixed(2)}px`,
                        gap: `${(4 * layout.scale).toFixed(1)}px`
                      }
                }
                title="Eliminar"
                aria-label="Eliminar"
              >
                <Trash2 size={iconSize} />
                {!layout.iconOnly && <span>Eliminar</span>}
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}

export default function CharactersView({
  characters = [],
  editMode = false,
  onSelectCharacter,
  onCreateCharacter,
  onEditCharacter,
  onDeleteCharacter,
  onReorderCharacters
}) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('rank_asc');

  const [isReordering, setIsReordering] = useState(false);
  const [orderDraft, setOrderDraft] = useState([]);
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dropTarget, setDropTarget] = useState(null); // { mode: 'swap', index } | { mode: 'insert', beforeIndex }
  const [savingOrder, setSavingOrder] = useState(false);

  useEffect(() => {
    if ((!editMode || characters.length <= 1) && isReordering) {
      setIsReordering(false);
      setOrderDraft([]);
      setDraggedIndex(null);
      setDropTarget(null);
    }
  }, [editMode, characters.length, isReordering]);

  const rankById = useMemo(() => {
    const map = new Map();
    characters.forEach((ch, idx) => {
      map.set(ch.id, idx + 1);
    });
    return map;
  }, [characters]);

  const filteredCharacters = useMemo(() => {
    if (isReordering) return orderDraft;
    const q = query.trim().toLowerCase();
    const filtered = !q
      ? [...characters]
      : characters.filter((ch) => {
          const plainDesc = stripHtmlToText(ch.description).toLowerCase();
          return (
            (ch.name || '').toLowerCase().includes(q) ||
            (ch.source || '').toLowerCase().includes(q) ||
            plainDesc.includes(q)
          );
        });

    if (sortBy === 'rank_asc') return filtered;
    if (sortBy === 'rank_desc') {
      return filtered.sort((a, b) => (rankById.get(b.id) || 0) - (rankById.get(a.id) || 0));
    }
    if (sortBy === 'alpha_asc') {
      return filtered.sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' })
      );
    }
    if (sortBy === 'created_asc' || sortBy === 'created_desc') {
      return filtered.sort((a, b) =>
        compareNullableValues(
          getCreatedTimestamp(a),
          getCreatedTimestamp(b),
          sortBy === 'created_asc' ? 'asc' : 'desc'
        )
      );
    }
    if (sortBy === 'edited_asc' || sortBy === 'edited_desc') {
      return filtered.sort((a, b) =>
        compareNullableValues(
          getModifiedTimestamp(a),
          getModifiedTimestamp(b),
          sortBy === 'edited_asc' ? 'asc' : 'desc'
        )
      );
    }
    return filtered;
  }, [characters, query, sortBy, rankById, isReordering, orderDraft]);

  const handleStartReorder = () => {
    setQuery('');
    setOrderDraft([...characters]);
    setDraggedIndex(null);
    setDropTarget(null);
    setIsReordering(true);
  };

  const handleDiscardReorder = () => {
    if (savingOrder) return;
    setIsReordering(false);
    setOrderDraft([]);
    setDraggedIndex(null);
    setDropTarget(null);
  };

  const handleSaveReorder = async () => {
    if (!onReorderCharacters || savingOrder) return;
    setSavingOrder(true);
    try {
      await onReorderCharacters(orderDraft);
      setIsReordering(false);
      setOrderDraft([]);
    } finally {
      setSavingOrder(false);
    }
  };

  const swapDraftItems = (indexA, indexB) => {
    if (
      indexA === indexB ||
      indexA < 0 ||
      indexB < 0 ||
      indexA >= orderDraft.length ||
      indexB >= orderDraft.length
    ) {
      return;
    }
    setOrderDraft((prev) => {
      const next = [...prev];
      const temp = next[indexA];
      next[indexA] = next[indexB];
      next[indexB] = temp;
      return next;
    });
  };

  const insertDraftItemBefore = (fromIndex, beforeIndex) => {
    if (fromIndex < 0 || fromIndex >= orderDraft.length) return;
    const rawTarget = fromIndex < beforeIndex ? beforeIndex - 1 : beforeIndex;
    const targetIndex = Math.max(0, Math.min(orderDraft.length - 1, rawTarget));
    if (targetIndex === fromIndex) return;

    setOrderDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const moveDraftItem = (fromIndex, toIndex) => {
    if (
      fromIndex === toIndex ||
      toIndex < 0 ||
      toIndex >= orderDraft.length
    ) {
      return;
    }
    setOrderDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const computeDropTarget = (idx, e) => {
    if (draggedIndex === null) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return null;
    const ratio = (e.clientX - rect.left) / rect.width;

    let candidate;
    if (ratio < 0.22) {
      candidate = { mode: 'insert', beforeIndex: idx };
    } else if (ratio > 0.78) {
      candidate = { mode: 'insert', beforeIndex: idx + 1 };
    } else {
      candidate = { mode: 'swap', index: idx };
    }

    if (candidate.mode === 'swap') {
      if (candidate.index === draggedIndex) return null;
      return candidate;
    }

    const rawTarget =
      draggedIndex < candidate.beforeIndex
        ? candidate.beforeIndex - 1
        : candidate.beforeIndex;
    const targetIndex = Math.max(
      0,
      Math.min(filteredCharacters.length - 1, rawTarget)
    );
    if (targetIndex === draggedIndex) return null;
    return candidate;
  };

  const isSameDropTarget = (a, b) => {
    if (a === b) return true;
    if (!a || !b || a.mode !== b.mode) return false;
    return a.mode === 'swap'
      ? a.index === b.index
      : a.beforeIndex === b.beforeIndex;
  };

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              Mis personajes favoritos ({filteredCharacters.length})
            </h2>
            <p className="text-xs text-[#667788]">
              {isReordering
                ? 'Arrastra sobre un personaje para intercambiar, o entre/a la izquierda para insertar y desplazar; también puedes usar Subir/Bajar'
                : 'Personajes que admiro, me inspiran o con los que me identifico'}
            </p>
          </div>

          {editMode &&
            (isReordering ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingOrder}
                  onClick={handleDiscardReorder}
                  className="tw-btn-secondary px-3 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  disabled={savingOrder}
                  onClick={handleSaveReorder}
                  className="tw-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Save size={13} />
                  <span>{savingOrder ? 'Guardando...' : 'Guardar orden'}</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {characters.length > 1 && (
                  <button
                    type="button"
                    onClick={handleStartReorder}
                    className="tw-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <ArrowUpDown size={13} />
                    <span>Editar orden</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCreateCharacter}
                  className="tw-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Agregar personaje</span>
                </button>
              </div>
            ))}
        </div>

        {characters.length > 0 && !isReordering && (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nombre, videojuego, serie o descripción..."
                className="tw-input w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Ordenar personajes"
              className="tw-input px-3 py-1.5 text-xs font-bold text-[#333333] cursor-pointer"
            >
              <option value="rank_asc">Puesto: 1° a último</option>
              <option value="rank_desc">Puesto: último a 1°</option>
              <option value="alpha_asc">Alfabético (A–Z)</option>
              <option value="created_asc">Creación: ascendente</option>
              <option value="created_desc">Creación: descendente</option>
              <option value="edited_asc">Modificación: ascendente</option>
              <option value="edited_desc">Modificación: descendente</option>
            </select>
          </div>
        )}
      </div>

      {characters.length === 0 ? (
        <div className="p-12 text-center bg-white">
          <div className="w-12 h-12 mx-auto rounded-[5px] bg-[#F0F5F8] border border-[#D5E2E9] flex items-center justify-center text-[#0084B4] mb-3">
            <User size={22} />
          </div>
          <p className="text-sm font-bold text-[#333333]">
            Aún no has agregado personajes favoritos
          </p>
          <p className="text-xs text-[#777777] mt-1">
            {editMode
              ? 'Guarda retratos y reseñas de los personajes que más te marcan.'
              : 'Activa el modo edición desde el encabezado para agregar personajes.'}
          </p>
          {editMode && (
            <button
              type="button"
              onClick={onCreateCharacter}
              className="tw-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus size={14} />
              <span>Agregar primer personaje</span>
            </button>
          )}
        </div>
      ) : filteredCharacters.length === 0 ? (
        <div className="p-12 text-center bg-white">
          <p className="text-sm font-medium text-[#777777]">
            No se encontraron personajes con esa búsqueda.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 p-2 bg-[#EDF5FA]">
          {filteredCharacters.map((ch, idx) => {
            const hasLogo = ch.sourceType === 'image' && Boolean(ch.sourceLogo);
            const excerpt = stripHtmlToText(ch.description);
            const isSwapTarget =
              isReordering &&
              dropTarget?.mode === 'swap' &&
              dropTarget.index === idx;
            const showInsertLeft =
              isReordering &&
              dropTarget?.mode === 'insert' &&
              dropTarget.beforeIndex === idx;
            const showInsertRight =
              isReordering &&
              idx === filteredCharacters.length - 1 &&
              dropTarget?.mode === 'insert' &&
              dropTarget.beforeIndex === filteredCharacters.length;
            const isBeingDragged = isReordering && draggedIndex === idx;

            return (
              <div
                key={ch.id}
                onDragOver={(e) => {
                  if (!isReordering) return;
                  e.preventDefault();
                  const nextTarget = computeDropTarget(idx, e);
                  if (!isSameDropTarget(dropTarget, nextTarget)) {
                    setDropTarget(nextTarget);
                  }
                }}
                onDrop={(e) => {
                  if (!isReordering) return;
                  e.preventDefault();
                  const finalTarget = computeDropTarget(idx, e) || dropTarget;
                  if (draggedIndex !== null && finalTarget) {
                    if (finalTarget.mode === 'swap') {
                      swapDraftItems(draggedIndex, finalTarget.index);
                    } else if (finalTarget.mode === 'insert') {
                      insertDraftItemBefore(draggedIndex, finalTarget.beforeIndex);
                    }
                  }
                  setDraggedIndex(null);
                  setDropTarget(null);
                }}
                className="relative p-2"
              >
                {showInsertLeft && (
                  <div className="absolute left-0 top-2 bottom-2 w-1 rounded-full bg-[#0084B4] shadow-[0_0_8px_#33CCFF] pointer-events-none z-10" />
                )}
                {showInsertRight && (
                  <div className="absolute right-0 top-2 bottom-2 w-1 rounded-full bg-[#0084B4] shadow-[0_0_8px_#33CCFF] pointer-events-none z-10" />
                )}

                <article
                  draggable={isReordering}
                  onClick={() => {
                    if (!isReordering && onSelectCharacter) {
                      onSelectCharacter(ch);
                    }
                  }}
                  onDragStart={() => {
                    if (!isReordering) return;
                    setDraggedIndex(idx);
                    setDropTarget(null);
                  }}
                  onDragEnd={() => {
                    setDraggedIndex(null);
                    setDropTarget(null);
                  }}
                  className={`relative aspect-[20/9] overflow-hidden bg-white rounded-[5px] transition-all shadow-[0_1px_2px_rgba(0,0,0,0.06)] border ${
                    isSwapTarget
                      ? 'border-[#0084B4] ring-2 ring-[#33CCFF]/50 select-none'
                      : isReordering
                      ? 'border-[#A7C7D9] cursor-grab active:cursor-grabbing select-none'
                      : 'border-[#C2D6E2] hover:border-[#7DB8D6] hover:bg-[#F5FAFD] cursor-pointer'
                  } ${isBeingDragged ? 'opacity-55' : ''}`}
                >
                  <div className="absolute inset-0 p-3.5 flex flex-row gap-3.5">
                    <div className="tw-photo-frame h-full aspect-3/4 shrink-0 overflow-hidden">
                      {ch.image ? (
                        <img
                          src={ch.image}
                          alt={ch.name}
                          draggable={false}
                          className={`w-full h-full object-cover rounded-[2px] ${
                            isReordering ? 'pointer-events-none select-none' : ''
                          }`}
                        />
                      ) : (
                        <div className="w-full h-full rounded-[2px] bg-[#F2F6F8] flex flex-col items-center justify-center text-[#99AAB5] gap-1.5">
                          <User size={28} />
                          <span className="text-[11px] font-semibold">Sin foto</span>
                        </div>
                      )}
                    </div>

                    <CharacterCardRightColumn
                      ch={ch}
                      idx={idx}
                      rank={rankById.get(ch.id) || idx + 1}
                      hasLogo={hasLogo}
                      excerpt={excerpt}
                      editMode={editMode}
                      isReordering={isReordering}
                      totalCount={filteredCharacters.length}
                      onEditCharacter={onEditCharacter}
                      onDeleteCharacter={onDeleteCharacter}
                      moveDraftItem={moveDraftItem}
                    />
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
