import React, { useState, useEffect, useRef } from 'react';
import { X, Save, ImagePlus, Link2, Trash2, User, Crop, FolderOpen } from 'lucide-react';
import RichTextEditor from './RichTextEditor';
import ImageCropperModal from './ImageCropperModal';
import FranchiseLogoPickerModal from './FranchiseLogoPickerModal';
import { formatEditedDate } from '../utils/dates';
import { ensureHtml } from '../utils/html';
import { uploadImage, ingestImageUrl } from '../utils/storage';

export default function CharacterEditorModal({
  open,
  initialCharacter,
  franchiseLogos = [],
  onDeleteFranchiseLogo,
  onSave,
  onDiscard
}) {
  const isEditing = Boolean(initialCharacter);
  const fileInputRef = useRef(null);
  const logoFileInputRef = useRef(null);
  const objectUrlRef = useRef(null);
  const logoObjectUrlRef = useRef(null);

  const [name, setName] = useState('');
  const [source, setSource] = useState('');
  const [sourceType, setSourceType] = useState('text'); // 'text' | 'image'
  const [sourceLogo, setSourceLogo] = useState(null); // { url, file }
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [description, setDescription] = useState('<p></p>');
  const [image, setImage] = useState(null); // { url, file }
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [cropTarget, setCropTarget] = useState(null); // { kind: 'photo' | 'logo', url, fileName }
  const [logoPickerOpen, setLogoPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const revokeDraftUrls = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (logoObjectUrlRef.current) {
      URL.revokeObjectURL(logoObjectUrlRef.current);
      logoObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) return;
    revokeDraftUrls();
    setName(initialCharacter?.name || '');
    setSource(initialCharacter?.source || '');
    const hasLogo =
      initialCharacter?.sourceType === 'image' && Boolean(initialCharacter?.sourceLogo);
    setSourceType(hasLogo ? 'image' : 'text');
    setSourceLogo(
      initialCharacter?.sourceLogo ? { url: initialCharacter.sourceLogo, file: null } : null
    );
    setLogoUrlInput('');
    setDescription(ensureHtml(initialCharacter?.description || ''));
    setImage(initialCharacter?.image ? { url: initialCharacter.image, file: null } : null);
    setImageUrlInput('');
    setIsDragging(false);
    setCropTarget(null);
    setLogoPickerOpen(false);
    setSaving(false);
    setError('');
  }, [open, initialCharacter]);

  useEffect(() => {
    return () => revokeDraftUrls();
  }, []);

  const handleSafeDiscard = () => {
    if (saving) return;
    revokeDraftUrls();
    onDiscard();
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving && !cropTarget && !logoPickerOpen) {
        revokeDraftUrls();
        onDiscard();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, cropTarget, logoPickerOpen, onDiscard]);

  const setLocalFile = (fileList) => {
    const file = Array.from(fileList || []).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const previewUrl = URL.createObjectURL(file);
    objectUrlRef.current = previewUrl;
    setImage({ url: previewUrl, file });
  };

  const handleApplyUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setImage({ url: trimmed, file: null });
    setImageUrlInput('');
  };

  const handleRemoveImage = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setImage(null);
  };

  const setLocalLogoFile = (fileList) => {
    const file = Array.from(fileList || []).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    if (logoObjectUrlRef.current) {
      URL.revokeObjectURL(logoObjectUrlRef.current);
    }
    const previewUrl = URL.createObjectURL(file);
    logoObjectUrlRef.current = previewUrl;
    setSourceLogo({ url: previewUrl, file });
  };

  const handleApplyLogoUrl = () => {
    const trimmed = logoUrlInput.trim();
    if (!trimmed) return;
    if (logoObjectUrlRef.current) {
      URL.revokeObjectURL(logoObjectUrlRef.current);
      logoObjectUrlRef.current = null;
    }
    setSourceLogo({ url: trimmed, file: null });
    setLogoUrlInput('');
  };

  const handleRemoveLogo = () => {
    if (logoObjectUrlRef.current) {
      URL.revokeObjectURL(logoObjectUrlRef.current);
      logoObjectUrlRef.current = null;
    }
    setSourceLogo(null);
  };

  const handleApplyCrop = (croppedFile) => {
    if (!cropTarget) return;
    const previewUrl = URL.createObjectURL(croppedFile);

    if (cropTarget.kind === 'photo') {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = previewUrl;
      setImage({ url: previewUrl, file: croppedFile });
    } else if (cropTarget.kind === 'logo') {
      if (logoObjectUrlRef.current) {
        URL.revokeObjectURL(logoObjectUrlRef.current);
      }
      logoObjectUrlRef.current = previewUrl;
      setSourceLogo({ url: previewUrl, file: croppedFile });
    }

    setCropTarget(null);
  };

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('El nombre del personaje es obligatorio.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      let resolvedImage = '';
      if (image?.file) {
        const uploaded = await uploadImage(image.file, { kind: 'photo' });
        resolvedImage = uploaded.url;
      } else if (image?.url) {
        const ingested = await ingestImageUrl(image.url, { kind: 'photo' });
        resolvedImage = ingested.url;
      }

      let resolvedLogo = '';
      if (sourceType === 'image' && sourceLogo) {
        if (sourceLogo.file) {
          const uploadedLogo = await uploadImage(sourceLogo.file, { kind: 'logo' });
          resolvedLogo = uploadedLogo.url;
        } else if (sourceLogo.url) {
          const ingestedLogo = await ingestImageUrl(sourceLogo.url, { kind: 'logo' });
          resolvedLogo = ingestedLogo.url;
        }
      }

      const todayFormatted = formatEditedDate(new Date());
      const characterPayload = {
        id:
          initialCharacter?.id ||
          `char-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        source: source.trim(),
        sourceType: sourceType === 'image' && resolvedLogo ? 'image' : 'text',
        sourceLogo: sourceType === 'image' && resolvedLogo ? resolvedLogo : '',
        image: resolvedImage,
        description: description || '<p></p>',
        hasBeenEdited: Boolean(initialCharacter),
        created_date: initialCharacter
          ? initialCharacter.created_date || initialCharacter.edited_date || todayFormatted
          : todayFormatted,
        edited_date: initialCharacter ? todayFormatted : ''
      };

      await onSave(characterPayload);
      revokeDraftUrls();
    } catch (err) {
      setError(err.message || 'No se pudo guardar el personaje.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditing ? 'Editar personaje' : 'Agregar personaje favorito'}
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 bg-white">
          {error && (
            <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-4 space-y-2">
              <label className="block text-xs font-bold text-[#444444]">
                Foto del personaje
              </label>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  setLocalFile(e.dataTransfer.files);
                }}
                className={`relative aspect-3/4 rounded-[4px] border p-1 bg-white overflow-hidden flex items-center justify-center transition-colors ${
                  isDragging
                    ? 'border-[#0084B4] bg-[#EDF6FA]'
                    : 'border-[#CCCCCC] bg-[#F7FAFC]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    setLocalFile(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                {image?.url ? (
                  <>
                    <img
                      src={image.url}
                      alt={name || 'Foto del personaje'}
                      className="w-full h-full object-cover rounded-[2px]"
                    />
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="tw-btn-danger absolute top-2 right-2 p-1.5 cursor-pointer"
                      title="Quitar foto"
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-full flex flex-col items-center justify-center gap-2 text-center p-3 text-[#667788] hover:text-[#0084B4] cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-[4px] bg-white border border-[#C6D9E3] flex items-center justify-center">
                      <User size={20} />
                    </div>
                    <span className="text-xs font-bold leading-snug">
                      Subir o arrastrar foto vertical
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="tw-btn-secondary flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <ImagePlus size={13} />
                  <span>{image?.url ? 'Cambiar' : 'Seleccionar archivo'}</span>
                </button>
                {image?.url && (
                  <button
                    type="button"
                    onClick={() =>
                      setCropTarget({
                        kind: 'photo',
                        url: image.url,
                        fileName: image.file?.name || `${name || 'personaje'}.jpg`
                      })
                    }
                    className="tw-btn-secondary inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                    title="Recortar foto"
                  >
                    <Crop size={13} />
                    <span>Recortar</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                <div className="relative flex-1">
                  <Link2
                    size={12}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#888888]"
                  />
                  <input
                    type="url"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyUrl();
                      }
                    }}
                    placeholder="O URL..."
                    className="tw-input w-full pl-7 pr-2 py-1 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="tw-btn-secondary px-2 py-1 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Usar
                </button>
              </div>
            </div>

            <div className="sm:col-span-8 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#444444] mb-1">
                  Nombre del personaje
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Wall-E, Samus Aran, Link..."
                  required
                  className="tw-input w-full px-3 py-2 text-sm font-medium"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-[#444444]">
                    Videojuego / serie de donde viene
                  </label>
                  <div className="tw-segmented">
                    {[
                      { id: 'text', label: 'Texto' },
                      { id: 'image', label: 'Logo (imagen)' }
                    ].map((opt, idx) => {
                      const active = sourceType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSourceType(opt.id)}
                          className={`px-2.5 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                            idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                          } ${active ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {sourceType === 'text' ? (
                  <input
                    type="text"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="Ej. The Legend of Zelda: Breath of the Wild"
                    className="tw-input w-full px-3 py-2 text-sm"
                  />
                ) : (
                  <div className="p-3 rounded-[4px] border border-[#D5E2E9] bg-[#F7FAFC] space-y-2.5">
                    <input
                      ref={logoFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        setLocalLogoFile(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {sourceLogo?.url ? (
                        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] bg-white border border-[#CCCCCC]">
                          <img
                            src={sourceLogo.url}
                            alt={source || 'Vista previa del logo'}
                            className="h-[22px] w-auto max-w-[160px] object-contain"
                          />
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            className="text-[#BD362F] hover:text-[#9F3A38] p-0.5 cursor-pointer"
                            title="Quitar logo"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#777777]">
                          Sin logo seleccionado
                        </span>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLogoPickerOpen(true)}
                          className="tw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold cursor-pointer"
                          title="Elegir de logos ya guardados"
                        >
                          <FolderOpen size={13} />
                          <span>Logos guardados ({franchiseLogos.length})</span>
                        </button>
                        {sourceLogo?.url && (
                          <button
                            type="button"
                            onClick={() =>
                              setCropTarget({
                                kind: 'logo',
                                url: sourceLogo.url,
                                fileName: sourceLogo.file?.name || 'logo.png'
                              })
                            }
                            className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
                            title="Recortar logo"
                          >
                            <Crop size={12} />
                            <span>Recortar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => logoFileInputRef.current?.click()}
                          className="tw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold cursor-pointer"
                        >
                          <ImagePlus size={13} />
                          <span>{sourceLogo?.url ? 'Cambiar' : 'Subir logo'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Link2
                          size={12}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#888888]"
                        />
                        <input
                          type="url"
                          value={logoUrlInput}
                          onChange={(e) => setLogoUrlInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyLogoUrl();
                            }
                          }}
                          placeholder="O pega la URL del logo..."
                          className="tw-input w-full pl-7 pr-2 py-1 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyLogoUrl}
                        className="tw-btn-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0"
                      >
                        Usar
                      </button>
                    </div>

                    <input
                      type="text"
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                      placeholder="Nombre de la franquicia (para guardar y buscar este logo)"
                      className="tw-input w-full px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#444444] mb-1">
                  Descripción
                </label>
                <RichTextEditor
                  value={description}
                  onChange={setDescription}
                  placeholder="Describe por qué te gusta, te identificas con él/ella, etc."
                />
              </div>
            </div>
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
        fileName={cropTarget?.fileName || 'imagen.png'}
        defaultAspect={cropTarget?.kind === 'photo' ? 3 / 4 : null}
        preserveAlpha={cropTarget?.kind === 'logo'}
        title={
          cropTarget?.kind === 'logo'
            ? 'Recortar logo de franquicia'
            : 'Recortar foto del personaje'
        }
        onApply={handleApplyCrop}
        onCancel={() => setCropTarget(null)}
      />

      <FranchiseLogoPickerModal
        open={logoPickerOpen}
        logos={franchiseLogos}
        onSelect={(logo) => {
          if (logoObjectUrlRef.current) {
            URL.revokeObjectURL(logoObjectUrlRef.current);
            logoObjectUrlRef.current = null;
          }
          setSourceType('image');
          setSourceLogo({ url: logo.url, file: null });
          if (logo.name && logo.name !== 'Sin nombre') {
            setSource(logo.name);
          }
          setLogoPickerOpen(false);
        }}
        onDeleteLogo={onDeleteFranchiseLogo}
        onClose={() => setLogoPickerOpen(false)}
      />
    </div>
  );
}
