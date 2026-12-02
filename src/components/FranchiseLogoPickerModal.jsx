import React, { useState, useMemo, useEffect } from 'react';
import { X, Search, Trash2, Check } from 'lucide-react';
import SmartEllipsis from './SmartEllipsis';

export default function FranchiseLogoPickerModal({
  open,
  logos = [],
  onSelect,
  onDeleteLogo,
  onClose
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onClose]);

  const filteredLogos = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logos;
    return logos.filter(
      (l) =>
        (l.name || '').toLowerCase().includes(q) ||
        (l.url || '').toLowerCase().includes(q)
    );
  }, [logos, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-60 bg-black/55 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              Logos de franquicias guardados ({logos.length})
            </h2>
            <p className="text-[11px] text-[#666666] mt-0.5">
              Busca una franquicia existente para reutilizar su logo en este personaje
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="tw-subbar px-5 py-3 shrink-0">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar franquicia por nombre..."
              className="tw-input w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm"
              autoFocus
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-[#F7FAFC]">
          {logos.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-[5px] border border-dashed border-[#C6D9E3]">
              <p className="text-sm font-bold text-[#555555]">
                Aún no hay logos guardados
              </p>
              <p className="text-xs text-[#888888] mt-1">
                Cuando guardes un personaje con logo de franquicia, aparecerá aquí automáticamente.
              </p>
            </div>
          ) : filteredLogos.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-[5px] border border-[#D5E2E9]">
              <p className="text-sm font-medium text-[#777777]">
                No se encontraron logos que coincidan con "{query}".
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredLogos.map((logo) => (
                <div
                  key={logo.id}
                  className="bg-white border border-[#D5E2E9] rounded-[5px] p-3 flex flex-col justify-between gap-2.5 hover:border-[#8EC1DA] transition-colors"
                >
                  <div className="h-12 px-2 rounded-[4px] bg-[#FAFCFD] border border-[#E6EFF3] flex items-center justify-center overflow-hidden">
                    <img
                      src={logo.url}
                      alt={logo.name}
                      className="h-[28px] w-auto max-w-[180px] object-contain"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <SmartEllipsis
                      as="span"
                      lines={1}
                      text={logo.name}
                      title={logo.name}
                      className="text-xs font-bold text-[#222222] min-w-0 flex-1"
                    />

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelect(logo)}
                        className="tw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                      >
                        <Check size={12} />
                        <span>Usar</span>
                      </button>
                      {onDeleteLogo && (
                        <button
                          type="button"
                          onClick={() => onDeleteLogo(logo.id)}
                          className="tw-btn-danger p-1 cursor-pointer"
                          title="Eliminar de logos guardados"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="tw-btn-secondary px-4 py-1.5 text-xs font-bold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
