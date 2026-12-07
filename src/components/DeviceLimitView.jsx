import React, { useState } from 'react';
import { Smile, Laptop, LogOut, Trash2, AlertTriangle } from 'lucide-react';

function formatDeviceTimestamp(ms) {
  const num = Number(ms);
  if (!Number.isFinite(num) || num <= 0) return 'Fecha desconocida';
  try {
    return new Date(num).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return 'Fecha desconocida';
  }
}

export default function DeviceLimitView({ profile, limit, onReplaceDevice, onLogout }) {
  const [busyDeviceId, setBusyDeviceId] = useState(null);
  const [error, setError] = useState('');

  const sessions = Array.isArray(profile?.activeSessions) ? profile.activeSessions : [];

  const handleReplace = async (targetDeviceId) => {
    if (busyDeviceId) return;
    setBusyDeviceId(targetDeviceId);
    setError('');
    try {
      await onReplaceDevice(targetDeviceId);
    } catch (err) {
      setError(err.message || 'No se pudo desconectar ese dispositivo.');
      setBusyDeviceId(null);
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
              <div className="w-10 h-10 rounded-[4px] bg-gradient-to-b from-[#FCE9D4] to-[#F3C89B] border border-[#C98A49] text-[#8F4A08] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_#FFFFFF]">
                <AlertTriangle size={20} />
              </div>
              <div className="min-w-0">
                <h1 className="tw-emboss text-[17px] font-bold text-[#222222] leading-tight">
                  Límite de dispositivos alcanzado ({sessions.length}/{limit})
                </h1>
                <p className="text-xs text-[#667788] truncate">
                  @{profile?.username} · {profile?.role === 'admin' ? 'Administrador (máx. 5)' : 'Usuario (máx. 4)'}
                </p>
              </div>
            </div>

            <div className="p-5 space-y-4 bg-white">
              {error && (
                <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
                  {error}
                </div>
              )}

              <p className="text-xs text-[#556677] leading-relaxed">
                Tu cuenta ya tiene sesiones abiertas en el máximo de dispositivos permitidos. Desconecta uno de los siguientes para continuar en este navegador:
              </p>

              <div className="space-y-2">
                {sessions.map((s) => (
                  <div
                    key={s.deviceId}
                    className="flex items-center justify-between gap-3 p-3 rounded-[4px] border border-[#D5E2E9] bg-[#FAFCFD]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Laptop size={16} className="text-[#0084B4] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#222222] truncate">
                          {s.label || 'Dispositivo'}
                        </p>
                        <p className="text-[11px] text-[#778899]">
                          Última actividad: {formatDeviceTimestamp(s.lastSeenAt)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(busyDeviceId)}
                      onClick={() => handleReplace(s.deviceId)}
                      className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Trash2 size={12} />
                      <span>
                        {busyDeviceId === s.deviceId ? 'Desconectando...' : 'Desconectar y entrar'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={onLogout}
                  className="tw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
