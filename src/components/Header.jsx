import React from 'react';
import {
  BarChart3,
  CalendarDays,
  Gauge,
  Users,
  CheckSquare,
  Plus,
  Smile,
  Paintbrush,
  Eye,
  Crown,
  Shield
} from 'lucide-react';

export default function Header({
  activeTab,
  onTabChange,
  eventsCount,
  ratingsCount,
  charactersCount,
  goalsCount,
  editMode = false,
  canEditDiary = false,
  userProfile = null,
  onOpenAccount,
  onToggleEditMode,
  onNewEvent,
  onNewRating
}) {
  const tabs = [
    { id: 'grafica', label: 'Gráfica', icon: BarChart3 },
    { id: 'eventos', label: 'Eventos', icon: CalendarDays, count: eventsCount },
    { id: 'ratings', label: 'Ratings', icon: Gauge, count: ratingsCount },
    { id: 'personajes', label: 'Mis personajes', icon: Users, count: charactersCount },
    { id: 'objetivos', label: 'Objetivos', icon: CheckSquare, count: goalsCount }
  ];

  const renderTabs = () =>
    tabs.map((tab) => {
      const Icon = tab.icon;
      const active = activeTab === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onTabChange(tab.id)}
          className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-2 lg:py-3 text-[12px] font-bold whitespace-nowrap cursor-pointer focus:outline-none focus-visible:outline-none ${
            active ? 'tw-nav-tab-active' : 'tw-nav-tab'
          }`}
        >
          <Icon size={13} className={`shrink-0 ${active ? 'text-[#55CEF7]' : 'text-[#9A9A9A]'}`} />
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
    });

  return (
    <header className="tw-topbar sticky top-0 z-30">
      <div className="max-w-[1360px] mx-auto px-3 sm:px-5">
        <div className="flex items-center justify-between gap-2 min-h-[44px] lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-stretch">
          <div className="flex items-center gap-2.5 shrink-0 lg:justify-self-start">
            <div className="w-7 h-7 rounded-[4px] bg-gradient-to-b from-[#55CEF7] via-[#22B0E6] to-[#0284BA] border border-[#056DA1] text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_1px_2px_rgba(0,0,0,0.4)] shrink-0">
              <Smile size={16} />
            </div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-[16px] font-bold tracking-tight text-white whitespace-nowrap [text-shadow:0_-1px_0_rgba(0,0,0,0.75)]">
                Mi diario
              </h1>
              <span className="hidden sm:inline lg:hidden xl:inline text-[11px] font-medium text-[#9DC2D6] whitespace-nowrap [text-shadow:0_-1px_0_rgba(0,0,0,0.6)]">
                desde 2016
              </span>
            </div>
          </div>

          <div className="hidden lg:flex items-stretch shrink-0 lg:justify-self-center">
            <div className="tw-topbar-divider mx-1" />
            <nav className="flex items-stretch">{renderTabs()}</nav>
            <div className="tw-topbar-divider mx-1" />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 py-1 lg:py-0 shrink-0 lg:justify-self-end">
            {canEditDiary && editMode && (
              <>
                <button
                  type="button"
                  onClick={onNewRating}
                  className="tw-btn-secondary inline-flex items-center gap-1 px-2 xl:px-2.5 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer focus:outline-none focus-visible:outline-none"
                >
                  <Plus size={14} className="shrink-0" />
                  <span className="sm:hidden">Rating</span>
                  <span className="hidden sm:inline">Nuevo rating</span>
                </button>
                <button
                  type="button"
                  onClick={onNewEvent}
                  className="tw-btn-primary inline-flex items-center gap-1 px-2 xl:px-2.5 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer focus:outline-none focus-visible:outline-none"
                >
                  <Plus size={14} className="shrink-0" />
                  <span className="sm:hidden">Evento</span>
                  <span className="hidden sm:inline">Nuevo evento</span>
                </button>
              </>
            )}

            {canEditDiary && (
              <button
                type="button"
                onClick={onToggleEditMode}
                title={editMode ? 'Cambiar a modo visualización' : 'Activar modo edición'}
                aria-label={editMode ? 'Cambiar a modo visualización' : 'Activar modo edición'}
                className="tw-btn-primary w-8 h-8 flex items-center justify-center p-0 cursor-pointer shrink-0 focus:outline-none focus-visible:outline-none"
              >
                {editMode ? <Eye size={15} /> : <Paintbrush size={15} />}
              </button>
            )}

            {userProfile && (
              <button
                type="button"
                onClick={onOpenAccount}
                title={`Ajustes de cuenta (@${userProfile.username})`}
                aria-label="Ajustes de cuenta"
                className="inline-flex items-center gap-1.5 h-8 px-1.5 xl:px-2.5 rounded-[4px] border border-black/70 bg-gradient-to-b from-[#3E3E3E] to-[#242424] hover:from-[#4A4A4A] hover:to-[#2C2C2C] text-white text-xs font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(0,0,0,0.4)] cursor-pointer shrink-0 focus:outline-none focus-visible:outline-none"
              >
                {userProfile.photoUrl ? (
                  <img
                    src={userProfile.photoUrl}
                    alt={userProfile.username}
                    className="w-5 h-5 rounded-[3px] object-cover border border-white/25 shrink-0"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-[3px] bg-gradient-to-b from-[#55CEF7] to-[#0284BA] text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                    {(userProfile.username || 'U').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden xl:inline max-w-[96px] truncate [text-shadow:0_-1px_0_rgba(0,0,0,0.7)]">
                  @{userProfile.username}
                </span>
                {userProfile.role === 'owner' ? (
                  <Crown size={12} className="text-[#FFD86B] shrink-0" />
                ) : userProfile.role === 'admin' ? (
                  <Shield size={12} className="text-[#55CEF7] shrink-0" />
                ) : null}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="lg:hidden border-t border-black/60 bg-black/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]">
        <div className="max-w-[1360px] mx-auto px-2 sm:px-4 overflow-x-auto tw-no-scrollbar">
          <nav className="flex items-stretch min-w-max sm:justify-center">
            {renderTabs()}
          </nav>
        </div>
      </div>
    </header>
  );
}
