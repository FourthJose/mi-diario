import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Eliminar',
  cancelLabel = 'Cancelar',
  busy = false,
  onConfirm,
  onCancel
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    >
      <div
        className="tw-modal max-w-md w-full overflow-hidden"
      >
        <div className="p-5 bg-white flex items-start gap-3.5">
          <div className="w-9 h-9 rounded-[4px] bg-gradient-to-b from-[#FDF5F5] to-[#F7DCDC] border border-[#DCAAAA] text-[#BD362F] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_#FFFFFF]">
            <AlertTriangle size={18} />
          </div>
          <div className="flex-1">
            <h3 className="tw-emboss text-[15px] font-bold text-[#222222]">{title}</h3>
            <p className="text-xs text-[#555555] mt-1 leading-relaxed">{message}</p>
          </div>
        </div>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="tw-btn-secondary px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="tw-btn-danger px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Eliminando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
