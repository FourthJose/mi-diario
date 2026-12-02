import React from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export default function Toast({ toast, onDismiss }) {
  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm w-full sm:w-auto px-4 sm:px-0">
      <div
        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-[5px] shadow-[0_4px_14px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.16)] border text-xs font-bold ${
          isError
            ? 'bg-gradient-to-b from-[#FDF5F5] to-[#F9E3E3] border-[#D99B9B] text-[#9F3A38]'
            : 'bg-gradient-to-b from-[#3A3A3A] to-[#1D1D1D] border-[#0E0E0E] text-white'
        }`}
      >
        {isError ? (
          <AlertCircle size={16} className="text-[#BD362F] shrink-0" />
        ) : (
          <CheckCircle2 size={16} className="text-[#33CCFF] shrink-0" />
        )}
        <span className="flex-1">{toast.message}</span>
        <button
          type="button"
          onClick={onDismiss}
          className="p-0.5 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
          aria-label="Cerrar notificación"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
