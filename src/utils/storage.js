import { DEFAULT_EVENT_CATEGORIES } from './constants';

const STORAGE_FALLBACK_KEY = 'calculadora_felicidad_data_v1';

function normalizeCategories(rawCategories) {
  if (!Array.isArray(rawCategories) || rawCategories.length === 0) {
    return DEFAULT_EVENT_CATEGORIES.map((c) => ({ ...c }));
  }
  return rawCategories
    .filter((c) => c && typeof c.name === 'string' && c.name.trim())
    .map((c, idx) => ({
      id: c.id || `cat-${idx}-${Date.now()}`,
      name: c.name.trim(),
      color: c.color || '#0084B4'
    }));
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
    const characters = Array.isArray(data.characters) ? data.characters : [];
    const shouldBackfill = !Array.isArray(data.franchiseLogos) || data.franchiseLogos.length === 0;
    const payload = {
      categories: normalizeCategories(data.categories),
      ratings: Array.isArray(data.ratings) ? data.ratings : [],
      events: Array.isArray(data.events) ? data.events : [],
      characters,
      franchiseLogos: normalizeFranchiseLogos(data.franchiseLogos, characters, shouldBackfill)
    };
    try {
      localStorage.setItem(STORAGE_FALLBACK_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar si localStorage no está disponible o está lleno
    }
    return payload;
  } catch (err) {
    try {
      const cached = localStorage.getItem(STORAGE_FALLBACK_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        const characters = Array.isArray(parsed.characters) ? parsed.characters : [];
        const shouldBackfill = !Array.isArray(parsed.franchiseLogos) || parsed.franchiseLogos.length === 0;
        return {
          categories: normalizeCategories(parsed.categories),
          ratings: Array.isArray(parsed.ratings) ? parsed.ratings : [],
          events: Array.isArray(parsed.events) ? parsed.events : [],
          characters,
          franchiseLogos: normalizeFranchiseLogos(parsed.franchiseLogos, characters, shouldBackfill)
        };
      }
    } catch {
      // Ignorar error de parseo
    }
    throw err;
  }
}

export async function saveData(payload) {
  const characters = Array.isArray(payload.characters) ? payload.characters : [];
  const body = {
    categories: normalizeCategories(payload.categories),
    ratings: payload.ratings || [],
    events: payload.events || [],
    characters,
    franchiseLogos: normalizeFranchiseLogos(payload.franchiseLogos, characters, false)
  };
  const res = await fetch('/api/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    let message = 'No se pudo guardar en el archivo JSON';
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
