import React from 'react';
import { BarChart3, CalendarDays, Gauge, Users, Plus, Smile, Paintbrush, Eye } from 'lucide-react';

export default function Header({
  activeTab,
  onTabChange,
  eventsCount,
  ratingsCount,
  charactersCount,
  editMode = false,
  onToggleEditMode,
  onNewEvent,
  onNewRating
}) {
  const tabs = [
    { id: 'grafica', label: 'Gráfica', icon: BarChart3 },
    { id: 'eventos', label: 'Eventos', icon: CalendarDays, count: eventsCount },
    { id: 'ratings', label: 'Ratings', icon: Gauge, count: ratingsCount },
    { id: 'personajes', label: 'Mis personajes', icon: Users, count: charactersCount }
  ];

  return (
    <header className="tw-topbar sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 py-2 lg:py-0 lg:min-h-[44px]">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-[4px] bg-gradient-to-b from-[#55CEF7] via-[#22B0E6] to-[#0284BA] border border-[#056DA1] text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_1px_2px_rgba(0,0,0,0.4)] shrink-0">
                <Smile size={16} />
              </div>
              <div className="flex items-baseline gap-2 flex-wrap">
                <h1 className="text-[16px] font-bold tracking-tight text-white [text-shadow:0_-1px_0_rgba(0,0,0,0.75)]">
                  Mi diario
                </h1>
                <span className="text-[11px] font-medium text-[#9DC2D6] [text-shadow:0_-1px_0_rgba(0,0,0,0.6)]">
                  desde 2016
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
            <div className="hidden lg:block tw-topbar-divider mx-1" />
            <nav className="flex flex-wrap items-center self-stretch">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 lg:py-3 text-[12px] font-bold cursor-pointer ${
                      active ? 'tw-nav-tab-active' : 'tw-nav-tab'
                    }`}
                  >
                    <Icon size={13} className={active ? 'text-[#55CEF7]' : 'text-[#9A9A9A]'} />
                    <span>{tab.label}</span>
                    {typeof tab.count === 'number' && (
                      <span
                        className={`inline-flex items-center justify-center min-w-[18px] h-[16px] px-1.5 rounded-full text-[10px] leading-none font-bold tabular-nums shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] ${
                          active
                            ? 'bg-[#0084B4] text-white'
                            : 'bg-black/35 text-[#CFCFCF]'
                        }`}
                      >
                        <span className="leading-none translate-y-[0.5px]">
                          {tab.count}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="hidden lg:block tw-topbar-divider mx-1" />
            <div className="flex items-center gap-2 py-1 lg:py-0">
              {editMode && (
                <>
                  <button
                    type="button"
                    onClick={onNewRating}
                    className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Nuevo rating</span>
                  </button>
                  <button
                    type="button"
                    onClick={onNewEvent}
                    className="tw-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Nuevo evento</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onToggleEditMode}
                title={editMode ? 'Cambiar a modo visualización' : 'Activar modo edición'}
                aria-label={editMode ? 'Cambiar a modo visualización' : 'Activar modo edición'}
                className="tw-btn-primary w-8 h-8 flex items-center justify-center p-0 cursor-pointer shrink-0"
              >
                {editMode ? <Eye size={15} /> : <Paintbrush size={15} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
