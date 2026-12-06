import { DEFAULT_EVENT_CATEGORIES, DEFAULT_GOAL_CATEGORIES } from './constants';
import { getGoalStatus, hasCrossedMonthMidpoint } from './dates';

const STORAGE_FALLBACK_KEY = 'calculadora_felicidad_data_v1';

function normalizeEvents(rawEvents) {
  if (!Array.isArray(rawEvents)) {
    return { events: [], autoDeactivatedCount: 0 };
  }
  let autoDeactivatedCount = 0;
  const events = rawEvents.map((ev) => {
    const rawFuture = Boolean(ev?.isFuture);
    const crossed = rawFuture && hasCrossedMonthMidpoint(ev?.date);
    if (crossed) {
      autoDeactivatedCount += 1;
    }
    return {
      ...ev,
      isFuture: rawFuture && !crossed,
      futureDescription:
        typeof ev?.futureDescription === 'string' ? ev.futureDescription : '<p></p>',
      hasBeenEdited: Boolean(ev?.hasBeenEdited)
    };
  });
  return { events, autoDeactivatedCount };
}

function normalizeCharacters(rawCharacters) {
  if (!Array.isArray(rawCharacters)) return [];
  return rawCharacters.map((ch) => ({
    ...ch,
    hasBeenEdited: Boolean(ch?.hasBeenEdited)
  }));
}

function normalizeCategories(rawCategories, fallback = DEFAULT_EVENT_CATEGORIES, idPrefix = 'cat') {
  if (!Array.isArray(rawCategories) || rawCategories.length === 0) {
    return fallback.map((c) => ({ ...c }));
  }
  return rawCategories
    .filter((c) => c && typeof c.name === 'string' && c.name.trim())
    .map((c, idx) => ({
      id: c.id || `${idPrefix}-${idx}-${Date.now()}`,
      name: c.name.trim(),
      color: c.color || '#0084B4'
    }));
}

function normalizeGoalCategories(rawCategories) {
  return normalizeCategories(rawCategories, DEFAULT_GOAL_CATEGORIES, 'gcat');
}

function normalizeGoals(rawGoals) {
  if (!Array.isArray(rawGoals)) return [];
  return rawGoals.map((g) => {
    const status = getGoalStatus(g);
    return {
      ...g,
      status,
      completed: status === 'completed',
      isSpecial: Boolean(g?.isSpecial),
      dueDate: typeof g?.dueDate === 'string' ? g.dueDate.trim() : '',
      eventIds: Array.isArray(g?.eventIds)
        ? Array.from(new Set(g.eventIds.filter(Boolean))).slice(0, 5)
        : [],
      description: typeof g?.description === 'string' ? g.description : '<p></p>',
      hasBeenEdited: Boolean(g?.hasBeenEdited)
    };
  });
}

function normalizeFranchiseLogos(rawLogos, characters = [], backfillFromCharacters = false) {
  const result = [];
  const seenUrls = new Set();

  if (Array.isArray(rawLogos)) {
    for (const item of rawLogos) {
      if (!item || typeof item.url !== 'string' || !item.url.trim()) continue;
      const url = item.url.trim();
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      result.push({
        id: item.id || `logo-${result.length + 1}-${Date.now().toString(36)}`,
        name: String(item.name || 'Sin nombre').trim() || 'Sin nombre',
        url
      });
    }
  }

  if (backfillFromCharacters && Array.isArray(characters)) {
    for (const ch of characters) {
      if (ch?.sourceType === 'image' && ch?.sourceLogo) {
        const url = String(ch.sourceLogo).trim();
        if (!url || seenUrls.has(url)) continue;
        seenUrls.add(url);
        result.push({
          id: `logo-${result.length + 1}-${Date.now().toString(36)}`,
          name: String(ch.source || 'Sin nombre').trim() || 'Sin nombre',
          url
        });
      }
    }
  }

  return result;
}

export async function loadData() {
  try {
    const res = await fetch('/api/data', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Error ${res.status} al cargar datos`);
    }
    const data = await res.json();
    const characters = normalizeCharacters(data.characters);
    const shouldBackfill = !Array.isArray(data.franchiseLogos) || data.franchiseLogos.length === 0;
    const { events, autoDeactivatedCount } = normalizeEvents(data.events);
    const payload = {
      categories: normalizeCategories(data.categories),
      goalCategories: normalizeGoalCategories(data.goalCategories),
      ratings: Array.isArray(data.ratings) ? data.ratings : [],
      events,
      goals: normalizeGoals(data.goals),
      characters,
      franchiseLogos: normalizeFranchiseLogos(data.franchiseLogos, characters, shouldBackfill)
    };
    try {
      localStorage.setItem(STORAGE_FALLBACK_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar si localStorage no está disponible o está lleno
    }
    return {
      ...payload,
      _autoDeactivatedFutureEvents: autoDeactivatedCount > 0
    };
  } catch (err) {
    try {
      const cached = localStorage.getItem(STORAGE_FALLBACK_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        const characters = normalizeCharacters(parsed.characters);
        const shouldBackfill = !Array.isArray(parsed.franchiseLogos) || parsed.franchiseLogos.length === 0;
        const { events, autoDeactivatedCount } = normalizeEvents(parsed.events);
        return {
          categories: normalizeCategories(parsed.categories),
          goalCategories: normalizeGoalCategories(parsed.goalCategories),
          ratings: Array.isArray(parsed.ratings) ? parsed.ratings : [],
          events,
          goals: normalizeGoals(parsed.goals),
          characters,
          franchiseLogos: normalizeFranchiseLogos(parsed.franchiseLogos, characters, shouldBackfill),
          _autoDeactivatedFutureEvents: autoDeactivatedCount > 0
        };
      }
    } catch {
      // Ignorar error de parseo
    }
    throw err;
  }
}

export async function saveData(payload) {
  const characters = normalizeCharacters(payload.characters);
  const { events } = normalizeEvents(payload.events || []);
  const body = {
    categories: normalizeCategories(payload.categories),
    goalCategories: normalizeGoalCategories(payload.goalCategories),
    ratings: payload.ratings || [],
    events,
    goals: normalizeGoals(payload.goals),
    characters,
    franchiseLogos: normalizeFranchiseLogos(payload.franchiseLogos, characters, false)
  };
  const res = await fetch('/api/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    let message = 'No se pudo guardar en los archivos JSON';
    try {
      const errData = await res.json();
      if (errData?.error) message = errData.error;
    } catch {
      // Usar mensaje por defecto
    }
    throw new Error(message);
  }

  try {
    localStorage.setItem(STORAGE_FALLBACK_KEY, JSON.stringify(body));
  } catch {
    // Ignorar errores de cuota
  }

  return res.json();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export async function uploadImage(file) {
  const dataUrl = await readFileAsDataUrl(file);
  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        dataUrl
      })
    });
    if (!res.ok) {
      throw new Error('Error en la subida');
    }
    return await res.json();
  } catch {
    return { url: dataUrl };
  }
}
