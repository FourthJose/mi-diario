import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Save,
  Star,
  Trash2
} from 'lucide-react';
import RichTextEditor from './RichTextEditor';
import { formatFullDateSpanish, getTodayIso, shiftIsoDate } from '../utils/agenda';
import { sanitizeHtml, stripHtmlToText } from '../utils/html';

function isHtmlBlank(html) {
  const raw = String(html || '');
  return stripHtmlToText(raw).trim().length === 0 && !/<hr\b/i.test(raw);
}

function FivePointStar({ size = 15, className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      style={{ transform: 'rotate(-18deg)' }}
      aria-hidden="true"
    >
      <path
        d="M12 2.2l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.1l-5.84 3.08 1.12-6.5L2.55 9.07l6.53-.95L12 2.2z"
        fill="#FFD43B"
        stroke="#B77900"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function ThoughtsView({
  dailyThoughts = [],
  selectedDate,
  onSelectDate,
  editMode = false,
  onSaveThought,
  onDeleteThought
}) {
  const todayIso = getTodayIso();
  const activeDate = selectedDate || todayIso;

  const thoughtByDate = useMemo(() => {
    const map = new Map();
    for (const item of dailyThoughts) {
      if (item?.date) {
        map.set(item.date, item);
      }
    }
    return map;
  }, [dailyThoughts]);

  const currentEntry = thoughtByDate.get(activeDate) || null;
  const savedHtml = currentEntry?.content || '<p></p>';

  const [draftHtml, setDraftHtml] = useState(savedHtml);
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'dirty' | 'saving' | 'saved'
  const [entriesOpen, setEntriesOpen] = useState(false);
  const [entriesPopoverStyle, setEntriesPopoverStyle] = useState(null);

  const dirtyRef = useRef(false);
  const lastLoadedKeyRef = useRef('');
  const latestDraftRef = useRef({ date: activeDate, html: savedHtml, savedHtml });
  const debounceTimerRef = useRef(null);
  const entriesDropdownRef = useRef(null);

  latestDraftRef.current = { date: activeDate, html: draftHtml, savedHtml };

  const flushPendingSave = (silent = true) => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const { date, html, savedHtml: baseline } = latestDraftRef.current;
    if (!dirtyRef.current || html === baseline) {
      dirtyRef.current = false;
      return;
    }
    dirtyRef.current = false;
    setSaveState('saving');
    Promise.resolve(onSaveThought(date, html, { silent }))
      .then(() => {
        setSaveState('saved');
      })
      .catch(() => {
        setSaveState('dirty');
      });
  };

  // Sincronizar el borrador al cambiar de fecha o cuando llega actualización externa
  useEffect(() => {
    const entryKey = `${activeDate}::${currentEntry?.updatedAt || ''}`;
    if (!dirtyRef.current || lastLoadedKeyRef.current !== entryKey) {
      if (lastLoadedKeyRef.current && lastLoadedKeyRef.current.split('::')[0] !== activeDate) {
        dirtyRef.current = false;
      }
      if (!dirtyRef.current) {
        setDraftHtml(savedHtml);
        setSaveState(currentEntry ? 'saved' : 'idle');
        lastLoadedKeyRef.current = entryKey;
      }
    }
  }, [activeDate, savedHtml, currentEntry]);

  // Guardar cualquier cambio pendiente al salir de modo edición o desmontar
  useEffect(() => {
    if (!editMode && dirtyRef.current) {
      flushPendingSave(true);
    }
  }, [editMode]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (dirtyRef.current) {
        const { date, html, savedHtml: baseline } = latestDraftRef.current;
        if (html !== baseline) {
          Promise.resolve(onSaveThought(date, html, { silent: true })).catch(() => {});
        }
      }
    };
  }, []);

  // Cerrar el menú de entradas al hacer clic/tap fuera
  useEffect(() => {
    if (!entriesOpen) return;
    const onPointerDown = (e) => {
      if (entriesDropdownRef.current && !entriesDropdownRef.current.contains(e.target)) {
        setEntriesOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [entriesOpen]);

  useLayoutEffect(() => {
    if (!entriesOpen) {
      setEntriesPopoverStyle(null);
      return;
    }
    const updatePosition = () => {
      const el = entriesDropdownRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewportW = window.innerWidth || 360;
      const margin = 12;
      const popoverW = Math.min(320, Math.max(200, viewportW - margin * 2));

      if (rect.right - popoverW >= margin) {
        setEntriesPopoverStyle({ width: `${popoverW}px`, right: '0px', left: 'auto' });
      } else if (rect.left + popoverW <= viewportW - margin) {
        setEntriesPopoverStyle({ width: `${popoverW}px`, left: '0px', right: 'auto' });
      } else {
        const clampedLeft = Math.round(margin - rect.left);
        setEntriesPopoverStyle({ width: `${popoverW}px`, left: `${clampedLeft}px`, right: 'auto' });
      }
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [entriesOpen]);

  // Atajo Ctrl+S / Cmd+S para guardar con confirmación visual
  useEffect(() => {
    if (!editMode) return;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (debounceTimerRef.current) {
          window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        const { date, html } = latestDraftRef.current;
        dirtyRef.current = false;
        setSaveState('saving');
        Promise.resolve(onSaveThought(date, html, { silent: false }))
          .then(() => setSaveState('saved'))
          .catch(() => setSaveState('dirty'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, onSaveThought]);

  const handleDraftChange = (nextHtml) => {
    setDraftHtml(nextHtml);
    if (nextHtml === savedHtml) {
      dirtyRef.current = false;
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setSaveState(currentEntry ? 'saved' : 'idle');
      return;
    }

    dirtyRef.current = true;
    setSaveState('dirty');
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }
    const targetDate = activeDate;
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      if (!dirtyRef.current || latestDraftRef.current.date !== targetDate) return;
      dirtyRef.current = false;
      setSaveState('saving');
      Promise.resolve(onSaveThought(targetDate, latestDraftRef.current.html, { silent: true }))
        .then(() => setSaveState('saved'))
        .catch(() => setSaveState('dirty'));
    }, 1500);
  };

  const handleChangeDate = (nextIso) => {
    if (!nextIso || nextIso === activeDate) return;
    if (dirtyRef.current) {
      flushPendingSave(true);
    }
    setEntriesOpen(false);
    onSelectDate(nextIso);
  };

  const handleManualSave = () => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    dirtyRef.current = false;
    setSaveState('saving');
    Promise.resolve(onSaveThought(activeDate, draftHtml, { silent: false }))
      .then(() => setSaveState('saved'))
      .catch(() => setSaveState('dirty'));
  };

  const displayedHtml = editMode ? draftHtml : savedHtml;
  const plainText = useMemo(() => stripHtmlToText(displayedHtml), [displayedHtml]);
  const wordCount = useMemo(
    () => (plainText ? plainText.split(/\s+/).filter(Boolean).length : 0),
    [plainText]
  );
  const charCount = plainText.length;

  const isCurrentBlank = isHtmlBlank(savedHtml);
  const isToday = activeDate === todayIso;

  return (
    <section className="tw-card">
      <div className="tw-panel-header rounded-t-[4px] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-[4px] bg-gradient-to-b from-[#FFFDF2] to-[#F7E8B5] border border-[#D8B656] flex items-center justify-center shadow-[inset_0_1px_0_#FFFFFF] shrink-0">
            <Star size={16} className="text-[#B77900] fill-[#FFD43B]" />
          </div>
          <div className="min-w-0">
            <h2 className="tw-emboss text-[17px] font-bold text-[#222222] leading-tight">
              Mis pensamientos
            </h2>
            <p className="text-xs text-[#667788] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {isToday && (
                <>
                  <span className="inline-flex items-center gap-1 font-bold text-[#0084B4] [text-shadow:0_1px_0_#FFFFFF]">
                    <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-b from-[#55CEF7] to-[#0284BA] ring-1 ring-[#006A91]/35 shrink-0" />
                    <span>Hoy</span>
                  </span>
                  <span aria-hidden="true" className="text-[#99B2C2]">·</span>
                </>
              )}
              <span className="truncate">{formatFullDateSpanish(activeDate)}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="tw-segmented">
            <button
              type="button"
              onClick={() => handleChangeDate(shiftIsoDate(activeDate, -1))}
              className="tw-seg-btn p-1.5 cursor-pointer"
              title="Día anterior"
              aria-label="Día anterior"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => handleChangeDate(todayIso)}
              className={`px-2.5 py-1 text-xs font-bold border-l border-[#B8C4CC] cursor-pointer ${
                isToday ? 'tw-seg-btn-active' : 'tw-seg-btn'
              }`}
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => handleChangeDate(shiftIsoDate(activeDate, 1))}
              className="tw-seg-btn p-1.5 border-l border-[#B8C4CC] cursor-pointer"
              title="Día siguiente"
              aria-label="Día siguiente"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="relative flex items-center">
            <Calendar
              size={13}
              className="pointer-events-none absolute left-2.5 text-[#667788]"
            />
            <input
              type="date"
              value={activeDate}
              onChange={(e) => {
                if (e.target.value) handleChangeDate(e.target.value);
              }}
              aria-label="Seleccionar fecha"
              className="tw-input text-xs font-semibold pl-7 pr-2 py-1.5 cursor-pointer"
            />
          </div>

          <div ref={entriesDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setEntriesOpen((prev) => !prev)}
              className="tw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold cursor-pointer"
            >
              <BookOpen size={13} />
              <span>Entradas ({dailyThoughts.length})</span>
            </button>

            {entriesOpen && (
              <div
                style={entriesPopoverStyle || undefined}
                className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-72 sm:w-80 max-w-[calc(100vw-24px)] rounded-[5px] border border-[#9BB7C7] bg-white shadow-[0_8px_24px_rgba(0,0,0,0.18)] z-30 overflow-hidden"
              >
                <div className="tw-subbar px-3 py-2 border-b border-[#C6D9E3] flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#334455] uppercase tracking-wider">
                    Entradas guardadas
                  </span>
                  <span className="text-[11px] text-[#667788] tabular-nums">
                    {dailyThoughts.length}
                  </span>
                </div>

                {dailyThoughts.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[#778899]">
                    Todavía no hay entradas escritas en ningún día.
                  </div>
                ) : (
                  <div className="max-h-[min(17rem,50vh)] overflow-y-auto overscroll-contain divide-y divide-[#EDF3F6]">
                    {dailyThoughts.map((entry) => {
                      const rawSnippet = stripHtmlToText(entry.content).replace(/\s+/g, ' ').trim();
                      const snippet =
                        rawSnippet.length > 120 ? `${rawSnippet.slice(0, 120)}…` : rawSnippet;
                      const isSelected = entry.date === activeDate;
                      return (
                        <button
                          key={entry.date}
                          type="button"
                          onClick={() => handleChangeDate(entry.date)}
                          className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                            isSelected ? 'bg-[#E8F6FC]' : 'hover:bg-[#F5FAFD]'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            <FivePointStar size={14} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-xs font-bold truncate ${
                                  isSelected ? 'text-[#056DA1]' : 'text-[#222222]'
                                }`}
                              >
                                {formatFullDateSpanish(entry.date)}
                              </span>
                              {entry.date === todayIso && (
                                <span className="text-[10px] font-bold text-[#056DA1] shrink-0">
                                  Hoy
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#667788] truncate mt-0.5">
                              {snippet || '(Contenido vacío)'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="tw-subbar px-4 sm:px-5 py-2 border-b border-[#C6D9E3] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[#556677]">
          {editMode ? (
            saveState === 'saving' ? (
              <span className="font-bold text-[#0084B4]">Guardando cambios...</span>
            ) : saveState === 'dirty' ? (
              <span className="font-bold text-[#B77900]">Cambios sin guardar...</span>
            ) : currentEntry || saveState === 'saved' ? (
              <span className="inline-flex items-center gap-1 font-bold text-[#2D7A3E]">
                <Check size={12} />
                Guardado
              </span>
            ) : (
              <span>Documento nuevo para este día</span>
            )
          ) : currentEntry ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#334455]">
              <FivePointStar size={13} />
              Entrada registrada
            </span>
          ) : (
            <span>Sin entrada para este día</span>
          )}

          <span className="text-[#BAC8D2]">·</span>
          <span className="tabular-nums">
            {wordCount} {wordCount === 1 ? 'palabra' : 'palabras'} · {charCount}{' '}
            {charCount === 1 ? 'carácter' : 'caracteres'}
          </span>
        </div>

        {editMode && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleManualSave}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold cursor-pointer"
              title="Guardar entrada (Ctrl+S)"
            >
              <Save size={13} />
              <span>Guardar</span>
            </button>
            {currentEntry && (
              <button
                type="button"
                onClick={() => {
                  if (debounceTimerRef.current) {
                    window.clearTimeout(debounceTimerRef.current);
                    debounceTimerRef.current = null;
                  }
                  dirtyRef.current = false;
                  onDeleteThought(activeDate);
                }}
                className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
              >
                <Trash2 size={12} />
                <span>Eliminar</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="bg-[#EDF5FA] p-3 sm:p-5 rounded-b-[4px]">
        {editMode ? (
          <RichTextEditor
            key={activeDate}
            mode="document"
            stickyToolbar
            value={draftHtml}
            onChange={handleDraftChange}
            placeholder="Escribe tus pensamientos, reflexiones o lo que pasó en este día..."
          />
        ) : !isCurrentBlank ? (
          <article className="bg-white rounded-[4px] border border-[#B9C8D1] shadow-[0_1px_2px_rgba(0,0,0,0.06)] px-5 sm:px-9 py-6 sm:py-8 min-h-[480px] sm:min-h-[580px]">
            <div
              className="rich-content"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(savedHtml) }}
            />
          </article>
        ) : (
          <div className="bg-white rounded-[4px] border border-[#B9C8D1] shadow-[0_1px_2px_rgba(0,0,0,0.06)] px-5 sm:px-9 py-12 min-h-[440px] sm:min-h-[540px] flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-full bg-[#FFFDF0] border border-[#E6CA73] flex items-center justify-center shadow-xs mb-3">
              <FivePointStar size={24} />
            </div>
            <p className="text-sm font-bold text-[#334455]">
              Aún no has escrito pensamientos para este día.
            </p>
            <p className="text-xs text-[#778899] mt-1 max-w-sm">
              {isToday
                ? 'Esta hoja corresponde al día de hoy y crece todo lo que necesites.'
                : 'Puedes seleccionar otra fecha o activar el modo edición para escribir.'}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
