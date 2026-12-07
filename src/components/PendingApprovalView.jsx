import React, { useState } from 'react';
import { Smile, Clock, RefreshCw, LogOut, ShieldCheck } from 'lucide-react';

export default function PendingApprovalView({ profile, onRecheckStatus, onLogout }) {
  const [checking, setChecking] = useState(false);

  const handleRecheck = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await onRecheckStatus();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="tw-sky-bg min-h-screen text-[#333333] flex flex-col">
      <header className="tw-topbar sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-5">
          <div className="flex items-center justify-between min-h-[44px]">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-[4px] bg-gradient-to-b from-[#55CEF7] via-[#22B0E6] to-[#0284BA] border border-[#056DA1] text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_1px_2px_rgba(0,0,0,0.4)]">
                <Smile size={16} />
              </div>
              <span className="text-[16px] font-bold tracking-tight text-white [text-shadow:0_-1px_0_rgba(0,0,0,0.75)]">
                Mi diario
              </span>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="tw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold cursor-pointer"
            >
              <LogOut size={13} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-3 sm:px-5 py-8">
        <div className="tw-shell max-w-lg w-full">
          <div className="tw-card overflow-hidden">
            <div className="tw-panel-header px-5 py-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-[4px] bg-gradient-to-b from-[#FFF3D1] to-[#F9DF9B] border border-[#D8B45A] text-[#8F650E] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_#FFFFFF]">
                <Clock size={20} />
              </div>
              <div className="min-w-0">
                <h1 className="tw-emboss text-[17px] font-bold text-[#222222] leading-tight">
                  ¡Bienvenido a Mi diario, @{profile?.username || 'visitante'}!
                </h1>
                <p className="text-xs text-[#667788] truncate">
                  {profile?.email || ''}
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4 bg-white">
              <div className="rounded-[5px] border border-[#C6DCE8] bg-[#F4FAFD] p-4 space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00668C]">
                  <ShieldCheck size={15} />
                  <span>Cuenta pendiente de autorización</span>
                </div>
                <p className="text-xs sm:text-[13px] leading-relaxed text-[#445566]">
                  Tu registro se completó correctamente. Como este es un diario privado, un administrador (o el propietario) debe autorizar tu cuenta antes de poder ver el contenido.
                </p>
                <p className="text-[11px] text-[#667788]">
                  Cuando te aprueben, pulsa <strong>Comprobar estado</strong> para entrar de inmediato.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onLogout}
                  className="tw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  <LogOut size={14} />
                  <span>Cerrar sesión</span>
                </button>
                <button
                  type="button"
                  disabled={checking}
                  onClick={handleRecheck}
                  className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
                  <span>{checking ? 'Comprobando...' : 'Comprobar estado'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
