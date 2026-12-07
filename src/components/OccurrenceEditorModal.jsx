import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, Save, ImagePlus, Link2, Trash2, Plus, Crop, Clock } from 'lucide-react';
import RichTextEditor from './RichTextEditor';
import ImageCropperModal from './ImageCropperModal';
import { DEFAULT_OCCURRENCE_CATEGORIES, getCategoryBadgeStyle } from '../utils/constants';
import {
  formatEditedDate,
  getCurrentYearMonth,
  hasCrossedMonthMidpoint,
  isOccurrenceFuture,
  isOccurrenceUpcomingSoon,
  normalizeYearMonth
} from '../utils/dates';
import { ensureHtml } from '../utils/html';
import { uploadImage, ingestImageUrl } from '../utils/storage';

export default function OccurrenceEditorModal({
  open,
  initialOccurrence,
  defaultDate,
  ratings = [],
  categories = DEFAULT_OCCURRENCE_CATEGORIES,
  onManageCategories,
  onSave,
  onDiscard
}) {
  const isEditing = Boolean(initialOccurrence);
  const fileInputRef = useRef(null);
  const objectUrlsRef = useRef([]);

  const fallbackCat = categories[4] || categories[0] || DEFAULT_OCCURRENCE_CATEGORIES[0];

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(getCurrentYearMonth());
  const [category, setCategory] = useState(fallbackCat.name);
  const [color, setColor] = useState(fallbackCat.color);
  const [isFuture, setIsFuture] = useState(false);
  const [description, setDescription] = useState('<p></p>');
  const [futureDescription, setFutureDescription] = useState('<p></p>');
  const [ratingInput, setRatingInput] = useState('');
  const [images, setImages] = useState([]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [cropTarget, setCropTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const revokeDraftObjectUrls = () => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
  };

  useEffect(() => {
    if (!open) return;
    revokeDraftObjectUrls();

    const targetDate = initialOccurrence
      ? normalizeYearMonth(initialOccurrence.date)
      : normalizeYearMonth(defaultDate || getCurrentYearMonth());

    setTitle(initialOccurrence?.title || '');
    setDate(targetDate);
    setCategory(initialOccurrence?.category || fallbackCat.name);
    setColor(initialOccurrence?.color || fallbackCat.color);
    setIsFuture(initialOccurrence ? isOccurrenceFuture(initialOccurrence) : false);
    setDescription(ensureHtml(initialOccurrence?.description || ''));
    setFutureDescription(ensureHtml(initialOccurrence?.futureDescription || ''));
    setImages(
      Array.isArray(initialOccurrence?.images)
        ? initialOccurrence.images.map((img, idx) => ({
            id: img.id || `img-${Date.now()}-${idx}`,
            url: img.url,
            caption: img.caption || '',
            file: null
          }))
        : []
    );
    setImageUrlInput('');
    setCropTarget(null);
    setError('');
    setSaving(false);

    const existingMonthRating = ratings.find(
      (r) => normalizeYearMonth(r.date) === targetDate
    );
    setRatingInput(
      existingMonthRating ? String(Number(existingMonthRating.happiness).toFixed(2)) : ''
    );
  }, [open, initialOccurrence, defaultDate, ratings]);

  useEffect(() => {
    return () => revokeDraftObjectUrls();
  }, []);

  const handleSafeDiscard = () => {
    if (saving) return;
    revokeDraftObjectUrls();
    onDiscard();
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving && !cropTarget) {
        revokeDraftObjectUrls();
        onDiscard();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, cropTarget, onDiscard]);

  const monthRatingMatch = useMemo(() => {
    const norm = normalizeYearMonth(date);
    return ratings.find((r) => normalizeYearMonth(r.date) === norm) || null;
  }, [date, ratings]);

  const dateCrossedMidpoint = useMemo(() => hasCrossedMonthMidpoint(date), [date]);
  const effectiveIsFuture = isFuture && !dateCrossedMidpoint;
  const willBeUpcomingSoon = useMemo(
    () => effectiveIsFuture && isOccurrenceUpcomingSoon({ date, isFuture: true }),
    [effectiveIsFuture, date]
  );

  const handleDateChange = (newDate) => {
    setDate(newDate);
    if (hasCrossedMonthMidpoint(newDate)) {
      setIsFuture(false);
    }
    const norm = normalizeYearMonth(newDate);
    const found = ratings.find((r) => normalizeYearMonth(r.date) === norm);
    if (found) {
      setRatingInput(String(Number(found.happiness).toFixed(2)));
    } else if (!isEditing) {
      setRatingInput('');
    }
  };

  const handleSelectCategory = (cat) => {
    setCategory(cat.name);
    setColor(cat.color);
  };

  const addLocalFiles = (fileList) => {
    const validFiles = Array.from(fileList || []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (!validFiles.length) return;

    const newDrafts = validFiles.map((file, idx) => {
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.push(previewUrl);
      return {
        id: `draft-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        url: previewUrl,
        caption: '',
        file
      };
    });

    setImages((prev) => [...prev, ...newDrafts]);
  };

  const handleAddImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    setImages((prev) => [
      ...prev,
      {
        id: `url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        url: trimmed,
        caption: '',
        file: null
      }
    ]);
    setImageUrlInput('');
  };

  const handleRemoveImage = (imgId) => {
    setImages((prev) => prev.filter((img) => img.id !== imgId));
  };

  const handleCaptionChange = (imgId, caption) => {
    setImages((prev) =>
      prev.map((img) => (img.id === imgId ? { ...img, caption } : img))
    );
  };

  const handleApplyCrop = (croppedFile) => {
    if (!cropTarget) return;
    const previewUrl = URL.createObjectURL(croppedFile);
    objectUrlsRef.current.push(previewUrl);
    setImages((prev) =>
      prev.map((img) =>
        img.id === cropTarget.id
          ? { ...img, url: previewUrl, file: croppedFile }
          : img
      )
    );
    setCropTarget(null);
  };

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('El título del acontecimiento es obligatorio.');
      return;
    }

    const normDate = normalizeYearMonth(date);
    if (!/^\d{4}-\d{2}$/.test(normDate)) {
      setError('Selecciona un mes y año válidos.');
      return;
    }

    let parsedRating = null;
    if (ratingInput.trim() !== '') {
      const val = parseFloat(ratingInput);
      if (Number.isNaN(val) || val < 0 || val > 10) {
        setError('El rating de felicidad del mes debe estar entre 0 y 10.');
        return;
      }
      parsedRating = Number(val.toFixed(2));
    }

    setSaving(true);
    setError('');

    try {
      const resolvedImages = [];
      for (const img of images) {
        if (img.file) {
          const uploaded = await uploadImage(img.file, { kind: 'occurrence' });
          resolvedImages.push({
            id: img.id,
            url: uploaded.url,
            caption: img.caption.trim()
          });
        } else if (img.url) {
          const ingested = await ingestImageUrl(img.url, { kind: 'occurrence' });
          resolvedImages.push({
            id: img.id,
            url: ingested.url,
            caption: img.caption.trim()
          });
        }
      }

      const todayFormatted = formatEditedDate(new Date());
      const occurrencePayload = {
        id: initialOccurrence?.id || `occ-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        date: normDate,
        title: trimmedTitle,
        category,
        color,
        isFuture: isFuture && !hasCrossedMonthMidpoint(normDate),
        hasBeenEdited: Boolean(initialOccurrence),
        created_date: initialOccurrence
          ? initialOccurrence.created_date || initialOccurrence.edited_date || todayFormatted
          : todayFormatted,
        edited_date: initialOccurrence ? todayFormatted : '',
        description: description || '<p></p>',
        futureDescription: futureDescription || '<p></p>',
        images: resolvedImages
      };

      await onSave({
        occurrence: occurrencePayload,
        ratingUpdate: parsedRating !== null ? { date: normDate, happiness: parsedRating } : null
      });

      revokeDraftObjectUrls();
    } catch (err) {
      setError(err.message || 'No se pudo guardar el acontecimiento.');
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5"
    >
      <div
        className="tw-modal max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditing ? 'Editar acontecimiento' : 'Crear nuevo acontecimiento'}
            </h2>
            <p className="text-[11px] text-[#666666] mt-0.5">
              Los cambios se guardan de inmediato al pulsar Guardar. Si descartas, no cambia nada.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSafeDiscard}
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

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-6">
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Título del acontecimiento
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Un momento inolvidable"
                required
                className="tw-input w-full px-3 py-2 text-sm font-medium"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Mes y año
              </label>
              <input
                type="month"
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                required
                className="tw-input w-full px-3 py-2 text-sm font-medium"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Felicidad del mes
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.01"
                  value={ratingInput}
                  onChange={(e) => setRatingInput(e.target.value)}
                  placeholder={monthRatingMatch ? String(monthRatingMatch.happiness) : 'Opcional'}
                  className="tw-input w-full px-3 py-2 pr-9 text-sm font-bold"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#888888] font-bold">
                  /10
                </span>
              </div>
            </div>
          </div>

          <div
            className={`rounded-[4px] border px-3.5 py-2.5 transition-colors ${
              effectiveIsFuture
                ? 'border-dashed border-[#74B1D3] bg-[#F2F9FD]'
                : 'border-[#D5E2E9] bg-[#F7FAFC]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                className={`inline-flex items-center gap-2 select-none ${
                  dateCrossedMidpoint ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  checked={effectiveIsFuture}
                  disabled={dateCrossedMidpoint}
                  onChange={(e) => setIsFuture(e.target.checked)}
                  className="w-4 h-4 accent-[#0084B4] rounded cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="text-xs font-bold text-[#222222]">
                  Acontecimiento futuro
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                {effectiveIsFuture && (
                  <span className="tw-future-badge inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[11px] font-bold">
                    <Clock size={11} />
                    <span>Acontecimiento futuro</span>
                  </span>
                )}
                {willBeUpcomingSoon && (
                  <span className="tw-soon-badge inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[11px] font-bold">
                    <Clock size={11} />
                    <span>Próximo a suceder</span>
                  </span>
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#667788] mt-1">
              {dateCrossedMidpoint
                ? 'Este mes ya cruzó su mitad, así que el acontecimiento se trata como pasado/presente automáticamente.'
                : effectiveIsFuture
                ? 'Se mostrará su descripción futura con estilo propio; al cruzar la mitad del mes pasará a acontecimiento normal.'
                : 'Actívalo si este acontecimiento aún no ocurre para redactar una descripción futura alternativa.'}
            </p>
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
                    key={cat.name}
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

          {effectiveIsFuture ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold text-[#00668C] inline-flex items-center gap-1.5">
                  <Clock size={13} />
                  <span>Descripción futura</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="tw-future-badge inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-bold">
                    Solo visible en modo futuro
                  </span>
                  {willBeUpcomingSoon && (
                    <span className="tw-soon-badge inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-bold">
                      Próximo a suceder
                    </span>
                  )}
                </div>
              </div>
              <RichTextEditor
                key="future-desc"
                variant="future"
                value={futureDescription}
                onChange={setFutureDescription}
                placeholder="Describe tus planes, expectativas o cómo imaginas este acontecimiento futuro..."
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Historia / Descripción
              </label>
              <RichTextEditor
                key="present-desc"
                variant="default"
                value={description}
                onChange={setDescription}
              />
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#444444]">
                Imágenes ({images.length})
              </label>
              <span className="text-[11px] text-[#888888]">
                Se suben solo al pulsar Guardar
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                addLocalFiles(e.dataTransfer.files);
              }}
              className={`rounded-[5px] border-2 border-dashed p-4 text-center transition-colors ${
                isDragging
                  ? 'border-[#0084B4] bg-[#EDF6FA]'
                  : 'border-[#C6D9E3] bg-[#FAFCFD] hover:border-[#8EC1DA]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  addLocalFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-1.5">
                <div className="w-9 h-9 rounded-[4px] bg-white border border-[#C6D9E3] flex items-center justify-center text-[#0084B4] shadow-2xs">
                  <ImagePlus size={18} />
                </div>
                <p className="text-xs sm:text-sm text-[#555555]">
                  Arrastra imágenes aquí o{' '}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="font-bold text-[#0084B4] hover:underline cursor-pointer"
                  >
                    selecciona desde tu equipo
                  </button>
                </p>
                <p className="text-[11px] text-[#888888]">PNG, JPG, WEBP, GIF o AVIF</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
                />
                <input
                  type="url"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddImageUrl();
                    }
                  }}
                  placeholder="O pega la URL de una imagen..."
                  className="tw-input w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm"
                />
              </div>
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="tw-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Plus size={14} />
                Agregar
              </button>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="rounded-[4px] border border-[#BFCCD4] bg-white overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  >
                    <div className="relative h-36 bg-[#F2F6F8]">
                      <img
                        src={img.url}
                        alt={img.caption || 'Vista previa'}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-2 right-2 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCropTarget({
                              id: img.id,
                              url: img.url,
                              fileName: img.file?.name || `acontecimiento-${img.id}.webp`
                            })
                          }
                          className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold cursor-pointer"
                          title="Recortar o ajustar imagen"
                        >
                          <Crop size={12} />
                          <span>Recortar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(img.id)}
                          className="tw-btn-danger p-1.5 cursor-pointer"
                          title="Quitar imagen"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="p-2 bg-[#FAFCFD] border-t border-[#E6EFF3]">
                      <input
                        type="text"
                        value={img.caption}
                        onChange={(e) => handleCaptionChange(img.id, e.target.value)}
                        placeholder="Pie de foto opcional..."
                        className="tw-input w-full text-xs px-2.5 py-1.5"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleSafeDiscard}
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

      <ImageCropperModal
        open={Boolean(cropTarget)}
        imageSrc={cropTarget?.url || ''}
        fileName={cropTarget?.fileName || 'acontecimiento.webp'}
        defaultAspect={null}
        preserveAlpha={false}
        title="Recortar imagen del acontecimiento"
        onApply={handleApplyCrop}
        onCancel={() => setCropTarget(null)}
      />
    </div>
  );
}
