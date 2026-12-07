import React, { useState, useEffect } from 'react';
import { X, Pencil, Trash2, User, Download } from 'lucide-react';
import { getCharacterRankBadgeClass } from '../utils/constants';
import { sanitizeHtml, stripHtmlToText, ensureHtml } from '../utils/html';
import { downloadImageAsPng } from '../utils/imageCompression';

export default function CharacterDetailModal({
  character,
  rank = null,
  editMode = false,
  suspended = false,
  onClose,
  onEditCharacter,
  onDeleteCharacter
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setLightboxOpen(false);
  }, [character?.id]);

  useEffect(() => {
    if (!character || suspended) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (lightboxOpen) {
          setLightboxOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [character, suspended, lightboxOpen, onClose]);

  if (!character) return null;

  const hasLogo = character.sourceType === 'image' && Boolean(character.sourceLogo);
  const hasDescription = Boolean(stripHtmlToText(character.description));

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-3 sm:p-5">
        <div className="tw-modal max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
          <div className="tw-modal-header px-5 py-3.5 flex flex-wrap items-stretch justify-between gap-3 shrink-0">
            <div className="min-w-0 flex-1 flex flex-col justify-center">
              <h2 className="tw-emboss text-[18px] font-bold text-[#222222] leading-snug">
                {character.name}
              </h2>
              {hasLogo ? (
                <img
                  src={character.sourceLogo}
                  alt={character.source || 'Logo de franquicia'}
                  title={character.source || undefined}
                  className="h-[22px] w-auto max-w-[180px] object-contain object-left mt-1 block"
                />
              ) : (
                character.source && (
                  <p className="text-[12px] font-normal text-[#888888] mt-0.5 leading-snug">
                    {character.source}
                  </p>
                )
              )}
            </div>

            <div className="flex items-stretch gap-2 shrink-0">
              {typeof rank === 'number' && rank > 0 && (
                <span
                  className={`inline-flex items-center justify-center self-stretch min-w-[48px] px-3 rounded-[4px] border text-[20px] leading-none font-bold tabular-nums ${getCharacterRankBadgeClass(
                    rank
                  )}`}
                  title={`Puesto #${rank}`}
                >
                  <span className="leading-none translate-y-[0.5px]">#{rank}</span>
                </span>
              )}

              <div className="flex items-center gap-1.5 shrink-0">
                {editMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEditCharacter(character)}
                      className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <Pencil size={12} />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCharacter(character)}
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
          </div>

          <div className="tw-subbar px-5 py-2 shrink-0">
            <span className="text-[11px] font-semibold text-[#667788]">
              Añadido el {character.created_date || character.edited_date || '—'}
              {character.hasBeenEdited && character.edited_date && ` · Editado el ${character.edited_date}`}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-white">
            <div className="flex flex-col sm:flex-row gap-6 items-start">
              <div className="tw-photo-frame w-full sm:w-[220px] md:w-[250px] aspect-3/4 shrink-0 overflow-hidden">
                {character.image ? (
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="w-full h-full block overflow-hidden rounded-[2px] cursor-pointer group"
                    title="Clic para ampliar la foto"
                  >
                    <img
                      src={character.image}
                      alt={character.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                ) : (
                  <div className="w-full h-full rounded-[2px] bg-[#F2F6F8] flex flex-col items-center justify-center text-[#99AAB5] gap-2">
                    <User size={40} />
                    <span className="text-xs font-semibold">Sin foto</span>
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                {hasDescription ? (
                  <div
                    className="rich-content text-[14px] leading-relaxed text-[#333333]"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeHtml(ensureHtml(character.description))
                    }}
                  />
                ) : (
                  <p className="text-sm text-[#888888]">
                    Sin descripción registrada.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {lightboxOpen && character.image && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadImageAsPng(character.image, character.name || 'personaje')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] bg-white/15 text-white hover:bg-white/25 transition-colors text-xs font-bold cursor-pointer"
              title="Descargar imagen en formato PNG"
            >
              <Download size={15} />
              <span>Descargar PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="p-2 rounded-[4px] bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
              aria-label="Cerrar vista ampliada"
            >
              <X size={20} />
            </button>
          </div>

          <div className="max-w-4xl max-h-[88vh] flex flex-col items-center gap-2.5">
            <img
              src={character.image}
              alt={character.name}
              className="max-h-[78vh] max-w-full rounded-[4px] object-contain shadow-2xl border border-white/15"
            />
            <div className="text-center bg-black/75 px-4 py-1.5 rounded-[4px]">
              <p className="text-xs font-bold text-white">{character.name}</p>
              {hasLogo ? (
                <img
                  src={character.sourceLogo}
                  alt={character.source || 'Logo de franquicia'}
                  className="h-[20px] w-auto max-w-[160px] object-contain mx-auto mt-1"
                />
              ) : (
                character.source && (
                  <p className="text-[11px] text-[#BBBBBB]">{character.source}</p>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
