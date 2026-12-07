export const DEFAULT_OCCURRENCE_CATEGORIES = [
  { id: 'cat-primes', name: 'Primes', color: '#0076c5' },
  { id: 'cat-etapas', name: 'Cambio de etapas', color: '#d891ef' },
  { id: 'cat-sociales', name: 'Eventos sociales', color: '#ef4444' },
  { id: 'cat-globales', name: 'Eventos globales', color: '#000000' },
  { id: 'cat-crecimiento', name: 'Crecimiento personal', color: '#0ea5e9' },
  { id: 'cat-romanticos', name: 'Intereses románticos', color: '#22c55e' },
  { id: 'cat-rechazos', name: 'Rechazos', color: '#fb923c' }
];

export const OCCURRENCE_CATEGORIES = DEFAULT_OCCURRENCE_CATEGORIES;

export const DEFAULT_GOAL_CATEGORIES = [
  { id: 'gcat-personal', name: 'Personal', color: '#0084B4' },
  { id: 'gcat-academico', name: 'Académico / Profesional', color: '#6366f1' },
  { id: 'gcat-salud', name: 'Salud y hábitos', color: '#22c55e' },
  { id: 'gcat-proyectos', name: 'Proyectos', color: '#f59e0b' },
  { id: 'gcat-experiencias', name: 'Experiencias', color: '#ec4899' }
];

export function getCategoryColor(categoryName, categories = DEFAULT_OCCURRENCE_CATEGORIES) {
  const found = categories.find((c) => c.name === categoryName);
  return found ? found.color : '#0084B4';
}

function parseColorToRgb(color) {
  const fallback = { r: 0, g: 132, b: 180 };
  if (typeof color !== 'string') return fallback;
  const trimmed = color.trim();

  const hex3 = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (hex3) {
    const [r, g, b] = hex3[1].split('').map((ch) => parseInt(ch + ch, 16));
    return { r, g, b };
  }

  const hex6 = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex6) {
    const val = hex6[1];
    return {
      r: parseInt(val.slice(0, 2), 16),
      g: parseInt(val.slice(2, 4), 16),
      b: parseInt(val.slice(4, 6), 16)
    };
  }

  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(trimmed);
  if (rgbMatch) {
    return {
      r: Math.max(0, Math.min(255, Number(rgbMatch[1]))),
      g: Math.max(0, Math.min(255, Number(rgbMatch[2]))),
      b: Math.max(0, Math.min(255, Number(rgbMatch[3])))
    };
  }

  return fallback;
}

/**
 * Detector unificado de luminancia (mismo umbral > 0.68 que el widget nativo)
 * para decidir fuente oscura o blanca sobre un color de fondo.
 */
export function isLightColor(color) {
  const { r, g, b } = parseColorToRgb(color);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.68;
}

export function getCategoryBadgeStyle(color, { selected = false } = {}) {
  const bg = color || '#0084B4';
  const light = isLightColor(bg);

  return {
    backgroundColor: bg,
    color: light ? '#1F2428' : '#FFFFFF',
    borderColor: light ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 0, 0, 0.30)',
    textShadow: light
      ? '0 1px 0 rgba(255, 255, 255, 0.4)'
      : '0 -1px 0 rgba(0, 0, 0, 0.28)',
    backgroundImage:
      'linear-gradient(to bottom, rgba(255, 255, 255, 0.2) 0%, rgba(255, 255, 255, 0) 55%, rgba(0, 0, 0, 0.08) 100%)',
    boxShadow: selected
      ? '0 0 0 2px #FFFFFF, 0 0 0 4px #1E293B, inset 0 1px 0 rgba(255, 255, 255, 0.32)'
      : 'inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 1px 1px rgba(0, 0, 0, 0.08)'
  };
}

export function getHappinessMeta(value) {
  const num = Number(value);
  if (Number.isNaN(num)) {
    return {
      label: 'Sin dato',
      color: '#94a3b8',
      bgClass: 'bg-slate-100 text-slate-600 border-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]',
      barColor: '#94a3b8'
    };
  }
  if (num < 2.5) {
    return {
      label: 'Crítico',
      color: '#dc2626',
      bgClass: 'bg-red-50 text-red-700 border-red-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]',
      barColor: '#dc2626'
    };
  }
  if (num < 4.5) {
    return {
      label: 'Bajo',
      color: '#ea580c',
      bgClass: 'bg-orange-50 text-orange-700 border-orange-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]',
      barColor: '#ea580c'
    };
  }
  if (num < 6.5) {
    return {
      label: 'Regular',
      color: '#d97706',
      bgClass: 'bg-amber-50 text-amber-700 border-amber-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]',
      barColor: '#f59e0b'
    };
  }
  if (num < 8.0) {
    return {
      label: 'Bueno',
      color: '#65a30d',
      bgClass: 'bg-lime-50 text-lime-700 border-lime-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]',
      barColor: '#84cc16'
    };
  }
  if (num < 9.0) {
    return {
      label: 'Alto',
      color: '#10b981',
      bgClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]',
      barColor: '#10b981'
    };
  }
  return {
    label: 'Pleno',
    color: '#059669',
    bgClass: 'bg-teal-50 text-teal-800 border-teal-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]',
    barColor: '#059669'
  };
}

export function getCharacterRankBadgeClass(rank) {
  if (rank === 1) {
    return 'bg-[#F5C542]/25 border-[#D4A017]/80 text-[#8A6100] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]';
  }
  if (rank === 2) {
    return 'bg-[#B8C4CE]/30 border-[#8E9BA8]/80 text-[#46515D] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]';
  }
  if (rank === 3) {
    return 'bg-[#F5923E]/24 border-[#D96B16]/80 text-[#9C4406] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]';
  }
  return 'bg-[#8B5A3C]/18 border-[#7A4E33]/70 text-[#5C3822] shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]';
}
