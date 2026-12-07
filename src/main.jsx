import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';

// Desregistrar cualquier Service Worker previo de PWA para no servir caché obsoleto
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => regs.forEach((r) => r.unregister()))
    .catch(() => {});
}

function BootErrorCard({ error }) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : 'Error inesperado al iniciar la aplicación.';

  return (
    <div className="tw-sky-bg min-h-screen text-[#333333] flex items-center justify-center p-4">
      <div className="tw-shell max-w-md w-full">
        <div className="tw-card overflow-hidden">
          <div className="tw-panel-header px-5 py-3.5">
            <h1 className="tw-emboss text-[16px] font-bold text-[#222222]">
              No se pudo iniciar Mi diario
            </h1>
          </div>
          <div className="p-5 space-y-3 bg-white">
            <p className="text-xs font-bold text-[#9F3A38] bg-[#FDF2F2] border border-[#E0B4B4] rounded-[4px] p-3 break-words">
              {message}
            </p>
            <p className="text-[11px] text-[#667788]">
              Si compilaste el APK desde GitHub Actions, verifica que los Secrets de Firebase estén configurados en el repositorio.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="tw-btn-primary px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <BootErrorCard error={this.state.error} />;
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
const root = ReactDOM.createRoot(rootEl);

import('./App.jsx')
  .then(({ default: App }) => {
    root.render(
      <React.StrictMode>
        <AppErrorBoundary>
          <App />
        </AppErrorBoundary>
      </React.StrictMode>
    );
  })
  .catch((err) => {
    root.render(<BootErrorCard error={err} />);
  });
