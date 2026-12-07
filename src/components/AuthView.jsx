import React, { useState } from 'react';
import { Smile, Mail, Lock, User, LogIn, UserPlus, KeyRound, ArrowLeft } from 'lucide-react';
import {
  loginWithEmail,
  loginWithGoogle,
  registerWithEmail,
  sendResetPassword,
  translateAuthError,
  validateUsername
} from '../utils/authService';

function GoogleLogoIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export default function AuthView() {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'reset'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busyAction, setBusyAction] = useState(null); // 'email' | 'google' | 'reset' | null
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const isBusy = busyAction !== null;

  const switchMode = (nextMode) => {
    if (isBusy) return;
    setMode(nextMode);
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setError('');
    setNotice('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Ingresa tu correo electrónico.');
      return;
    }

    if (mode === 'reset') {
      setBusyAction('reset');
      try {
        await sendResetPassword(trimmedEmail);
        setNotice(
          'Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.'
        );
      } catch (err) {
        setError(translateAuthError(err));
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (!password) {
      setError('Ingresa tu contraseña.');
      return;
    }

    if (mode === 'register') {
      if (username.trim()) {
        const check = validateUsername(username);
        if (!check.valid) {
          setError(check.error);
          return;
        }
      }
      if (password.length < 6) {
        setError('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
    }

    setBusyAction('email');
    try {
      if (mode === 'login') {
        await loginWithEmail(trimmedEmail, password);
      } else {
        await registerWithEmail({
          email: trimmedEmail,
          password,
          username: username.trim()
        });
      }
    } catch (err) {
      setError(translateAuthError(err));
      setBusyAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isBusy) return;
    setError('');
    setNotice('');
    setBusyAction('google');
    try {
      await loginWithGoogle();
    } catch (err) {
      if (err?.code !== 'AUTH_CANCELLED') {
        setError(translateAuthError(err));
      }
      setBusyAction(null);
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
              <div className="flex items-baseline gap-2">
                <span className="text-[16px] font-bold tracking-tight text-white [text-shadow:0_-1px_0_rgba(0,0,0,0.75)]">
                  Mi diario
                </span>
                <span className="text-[11px] font-medium text-[#9DC2D6] [text-shadow:0_-1px_0_rgba(0,0,0,0.6)]">
                  desde 2016
                </span>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-[#BDBDBD] [text-shadow:0_-1px_0_rgba(0,0,0,0.75)]">
              Acceso privado
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-3 sm:px-5 py-8">
        <div className="tw-shell max-w-md w-full">
          <div className="tw-card overflow-hidden">
            <div className="tw-panel-header px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h1 className="tw-emboss text-[17px] font-bold text-[#222222] leading-tight">
                  {mode === 'login'
                    ? 'Iniciar sesión en Mi diario'
                    : mode === 'register'
                    ? 'Solicitar acceso al diario'
                    : 'Recuperar contraseña'}
                </h1>
                <p className="text-xs text-[#667788] mt-0.5">
                  {mode === 'login'
                    ? 'Ingresa con tu cuenta autorizada o con Google.'
                    : mode === 'register'
                    ? 'Crea tu cuenta; un administrador aprobará tu entrada.'
                    : 'Te enviaremos un correo para elegir una clave nueva.'}
                </p>
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="tw-subbar px-5 py-2.5 flex items-center justify-between gap-2">
                <div className="tw-segmented w-full">
                  {[
                    { id: 'login', label: 'Iniciar sesión' },
                    { id: 'register', label: 'Crear cuenta' }
                  ].map((tab, idx) => {
                    const active = mode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        disabled={isBusy}
                        onClick={() => switchMode(tab.id)}
                        className={`flex-1 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                          idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                        } ${active ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="p-5 space-y-4 bg-white">
              {error && (
                <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
                  {error}
                </div>
              )}

              {notice && (
                <div className="p-3 rounded-[4px] bg-[#EDF6FA] border border-[#A9CFE2] text-xs font-semibold text-[#1A5878]">
                  {notice}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-bold text-[#444444] mb-1">
                      Nombre de usuario (@usuario)
                    </label>
                    <div className="relative">
                      <User
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
                      />
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Ej. maria_2026 (opcional)"
                        maxLength={24}
                        className="tw-input w-full pl-8 pr-3 py-2 text-sm"
                      />
                    </div>
                    <p className="text-[11px] text-[#777777] mt-1">
                      Exclusivo de tu cuenta. Letras, números, puntos y guiones.
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[#444444] mb-1">
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <Mail
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="correo@ejemplo.com"
                      required
                      className="tw-input w-full pl-8 pr-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-[#444444]">
                        Contraseña
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-[11px] font-semibold text-[#0084B4] hover:underline cursor-pointer"
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
                      />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                        className="tw-input w-full pl-8 pr-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-bold text-[#444444] mb-1">
                      Confirmar contraseña
                    </label>
                    <div className="relative">
                      <Lock
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]"
                      />
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repite tu contraseña"
                        required
                        className="tw-input w-full pl-8 pr-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="tw-btn-primary w-full py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {mode === 'login' ? (
                    <>
                      <LogIn size={14} />
                      <span>{busyAction === 'email' ? 'Entrando...' : 'Entrar al diario'}</span>
                    </>
                  ) : mode === 'register' ? (
                    <>
                      <UserPlus size={14} />
                      <span>{busyAction === 'email' ? 'Registrando...' : 'Crear cuenta'}</span>
                    </>
                  ) : (
                    <>
                      <KeyRound size={14} />
                      <span>{busyAction === 'reset' ? 'Enviando...' : 'Enviar enlace de recuperación'}</span>
                    </>
                  )}
                </button>
              </form>

              {mode === 'reset' ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => switchMode('login')}
                  className="tw-btn-secondary w-full py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft size={13} />
                  <span>Volver a iniciar sesión</span>
                </button>
              ) : (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-1 border-t border-[#DCE7EE]" />
                    <span className="px-2.5 text-[11px] font-semibold text-[#8899A6] uppercase">
                      o también
                    </span>
                    <div className="flex-1 border-t border-[#DCE7EE]" />
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleGoogleSignIn}
                    className="tw-btn-secondary w-full py-2 text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <GoogleLogoIcon />
                    <span>
                      {busyAction === 'google' ? 'Conectando con Google...' : 'Continuar con Google'}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
