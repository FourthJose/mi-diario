import { collection, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { DEFAULT_EVENT_CATEGORIES, DEFAULT_GOAL_CATEGORIES } from './constants.js';
import { compareYearMonth, getGoalStatus, hasCrossedMonthMidpoint } from './dates.js';
import { MEDIA_REF_PREFIX } from './imageCompressionConfig.js';
import { compressImageBlob, fetchAndCompressImageUrl } from './imageCompression.js';

const COLLECTIONS = {
  ratings: 'ratings',
  events: 'events',
  characters: 'characters',
  goals: 'goals',
  eventCategories: 'eventCategories',
  goalCategories: 'goalCategories',
  characterFranchises: 'characterFranchises',
  media: 'media'
};

const ENTITY_COLLECTIONS = [
  COLLECTIONS.ratings,
  COLLECTIONS.events,
  COLLECTIONS.characters,
  COLLECTIONS.goals,
  COLLECTIONS.eventCategories,
  COLLECTIONS.goalCategories,
  COLLECTIONS.characterFranchises
];

const mediaRefToDataUrl = new Map();
const dataUrlToMediaRef = new Map();
const knownMediaIds = new Set();
let lastSyncedSnapshot = null;

/** Limpia los cachés locales de media y snapshot al cerrar sesión o cambiar de usuario. */
export function resetStorageCache() {
  mediaRefToDataUrl.clear();
  dataUrlToMediaRef.clear();
  knownMediaIds.clear();
  lastSyncedSnapshot = null;
}

function registerMediaPair(mediaId, dataUrl) {
  if (!mediaId || typeof dataUrl !== 'string' || !dataUrl) return;
  const mediaRef = `${MEDIA_REF_PREFIX}${mediaId}`;
  mediaRefToDataUrl.set(mediaRef, dataUrl);
  dataUrlToMediaRef.set(dataUrl, mediaRef);
  knownMediaIds.add(mediaId);
}

function hydrateMediaValue(value) {
  if (typeof value !== 'string') return '';
  if (value.startsWith(MEDIA_REF_PREFIX)) {
    return mediaRefToDataUrl.get(value) || value;
  }
  return value;
}

function stripUndefinedDeep(value) {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out;
  }
  return value;
}

async function persistCompressedMedia(compressed, { fileName = '', sourceUrl = '' } = {}) {
  const {
    mediaId,
    mediaRef,
    mimeType,
    dataUrl,
    width,
    height,
    originalBytes,
    compressedBytes,
    quality
  } = compressed;

  if (!knownMediaIds.has(mediaId)) {
    await setDoc(
      doc(db, COLLECTIONS.media, mediaId),
      stripUndefinedDeep({
        id: mediaId,
        kind: compressed.kind || 'event',
        mimeType,
        dataUrl,
        width,
        height,
        originalBytes,
        compressedBytes,
        quality,
        fileName: fileName || `${mediaId}.webp`,
        sourceUrl: sourceUrl || '',
        createdAt: new Date().toISOString()
      })
    );
  }

  registerMediaPair(mediaId, dataUrl);
  return {
    url: dataUrl,
    mediaId,
    mediaRef,
    width,
    height,
    originalBytes,
    compressedBytes
  };
}

async function ensureMediaRef(rawUrl, kind = 'event') {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return '';
  if (trimmed.startsWith(MEDIA_REF_PREFIX)) return trimmed;

  const existingRef = dataUrlToMediaRef.get(trimmed);
  if (existingRef) return existingRef;

  if (trimmed.startsWith('data:image/')) {
    const res = await fetch(trimmed);
    const blob = await res.blob();
    const compressed = await compressImageBlob(blob, kind);
    compressed.kind = kind;
    const saved = await persistCompressedMedia(compressed);
    return saved.mediaRef;
  }

  return trimmed;
}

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
      hasBeenEdited: Boolean(ev?.hasBeenEdited),
      edited_date: ev?.edited_date || '',
      images: Array.isArray(ev?.images)
        ? ev.images.map((img, idx) =>
            typeof img === 'string'
              ? { id: `img-${idx}`, url: img, caption: '' }
              : {
                  id: img.id || `img-${idx}`,
                  url: img.url || '',
                  caption: img.caption || ''
                }
          )
        : []
    };
  });
  return { events, autoDeactivatedCount };
}

function normalizeCharacters(rawCharacters) {
  if (!Array.isArray(rawCharacters)) return [];
  return rawCharacters.map((ch) => {
    const { rank: _rank, ...rest } = ch || {};
    return {
      ...rest,
      hasBeenEdited: Boolean(ch?.hasBeenEdited),
      edited_date: ch?.edited_date || ''
    };
  });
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
      hasBeenEdited: Boolean(g?.hasBeenEdited),
      edited_date: g?.edited_date || ''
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

function createEmptySnapshot() {
  const snap = {};
  for (const colName of ENTITY_COLLECTIONS) {
    snap[colName] = new Map();
  }
  return snap;
}

async function fetchExistingSnapshotFromFirestore() {
  const snaps = await Promise.all(
    ENTITY_COLLECTIONS.map((colName) => getDocs(collection(db, colName)))
  );
  const snapshot = createEmptySnapshot();
  ENTITY_COLLECTIONS.forEach((colName, idx) => {
    for (const docSnap of snaps[idx].docs) {
      snapshot[colName].set(docSnap.id, JSON.stringify(docSnap.data()));
    }
  });
  return snapshot;
}

async function commitBatchOperations(operations) {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
    const chunk = operations.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, op.collectionName, op.docId);
      if (op.type === 'delete') {
        batch.delete(ref);
      } else {
        batch.set(ref, stripUndefinedDeep(op.data));
      }
    }
    await batch.commit();
  }
}

function collectMediaRefIfPresent(val, set) {
  if (typeof val === 'string' && val.startsWith(MEDIA_REF_PREFIX)) {
    set.add(val.slice(MEDIA_REF_PREFIX.length));
  }
}

/** Carga todas las colecciones desde Cloud Firestore e hidrata las imágenes comprimidas. */
export async function loadData() {
  const [
    snapRatings,
    snapEvents,
    snapCharacters,
    snapGoals,
    snapEventCats,
    snapGoalCats,
    snapFranchises,
    snapMedia
  ] = await Promise.all([
    getDocs(collection(db, COLLECTIONS.ratings)),
    getDocs(collection(db, COLLECTIONS.events)),
    getDocs(collection(db, COLLECTIONS.characters)),
    getDocs(collection(db, COLLECTIONS.goals)),
    getDocs(collection(db, COLLECTIONS.eventCategories)),
    getDocs(collection(db, COLLECTIONS.goalCategories)),
    getDocs(collection(db, COLLECTIONS.characterFranchises)),
    getDocs(collection(db, COLLECTIONS.media))
  ]);

  mediaRefToDataUrl.clear();
  dataUrlToMediaRef.clear();
  knownMediaIds.clear();

  for (const mediaDoc of snapMedia.docs) {
    const data = mediaDoc.data();
    const id = String(data?.id || mediaDoc.id);
    if (typeof data?.dataUrl === 'string' && data.dataUrl) {
      registerMediaPair(id, data.dataUrl);
    }
  }

  const snapshot = createEmptySnapshot();
  const recordDocs = (colName, docsSnap) => {
    const list = [];
    for (const d of docsSnap.docs) {
      const docData = d.data();
      snapshot[colName].set(d.id, JSON.stringify(docData));
      list.push(docData);
    }
    return list;
  };

  const rawRatings = recordDocs(COLLECTIONS.ratings, snapRatings).sort((a, b) =>
    compareYearMonth(a.date, b.date)
  );
  const rawEvents = recordDocs(COLLECTIONS.events, snapEvents);
  const rawCharacters = recordDocs(COLLECTIONS.characters, snapCharacters).sort(
    (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
  );
  const rawGoals = recordDocs(COLLECTIONS.goals, snapGoals);
  const rawEventCats = recordDocs(COLLECTIONS.eventCategories, snapEventCats).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawGoalCats = recordDocs(COLLECTIONS.goalCategories, snapGoalCats).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawFranchises = recordDocs(COLLECTIONS.characterFranchises, snapFranchises).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );

  lastSyncedSnapshot = snapshot;

  const hydratedEvents = rawEvents.map((ev) => ({
    ...ev,
    images: Array.isArray(ev.images)
      ? ev.images.map((img, idx) =>
          typeof img === 'string'
            ? { id: `img-${idx}`, url: hydrateMediaValue(img), caption: '' }
            : { ...img, url: hydrateMediaValue(img.url) }
        )
      : []
  }));

  const hydratedCharacters = rawCharacters.map((ch) => ({
    ...ch,
    image: hydrateMediaValue(ch.image),
    sourceLogo: ch.sourceType === 'image' ? hydrateMediaValue(ch.sourceLogo) : ''
  }));

  const hydratedFranchises = rawFranchises.map((logo) => ({
    id: logo.id,
    name: logo.name,
    url: hydrateMediaValue(logo.url)
  }));

  const characters = normalizeCharacters(hydratedCharacters);
  const shouldBackfill = hydratedFranchises.length === 0;
  const { events, autoDeactivatedCount } = normalizeEvents(hydratedEvents);

  return {
    categories: normalizeCategories(rawEventCats),
    goalCategories: normalizeGoalCategories(rawGoalCats),
    ratings: rawRatings.map((r) => ({ date: String(r.date), happiness: Number(r.happiness) })),
    events,
    goals: normalizeGoals(rawGoals),
    characters,
    franchiseLogos: normalizeFranchiseLogos(hydratedFranchises, characters, shouldBackfill),
    _autoDeactivatedFutureEvents: autoDeactivatedCount > 0
  };
}

/** Guarda cambios de forma diferencial en Cloud Firestore y elimina media huérfana. */
export async function saveData(payload) {
  const prevSnapshot = lastSyncedSnapshot || (await fetchExistingSnapshotFromFirestore());

  const cleanCategories = normalizeCategories(payload.categories);
  const cleanGoalCategories = normalizeGoalCategories(payload.goalCategories);
  const cleanRatings = [...(payload.ratings || [])]
    .map((r) => ({ date: String(r.date), happiness: Number(r.happiness) }))
    .sort((a, b) => compareYearMonth(a.date, b.date));
  const { events: cleanEvents } = normalizeEvents(payload.events || []);
  const cleanGoals = normalizeGoals(payload.goals || []);
  const cleanCharacters = normalizeCharacters(payload.characters || []);
  const cleanFranchises = normalizeFranchiseLogos(payload.franchiseLogos, cleanCharacters, false);

  const referencedMediaIds = new Set();

  const dehydratedEvents = await Promise.all(
    cleanEvents.map(async (ev) => {
      const nextImages = await Promise.all(
        (ev.images || []).map(async (img, idx) => {
          const refUrl = await ensureMediaRef(img.url, 'event');
          collectMediaRefIfPresent(refUrl, referencedMediaIds);
          return {
            id: img.id || `img-${idx}`,
            url: refUrl,
            caption: img.caption || ''
          };
        })
      );
      return stripUndefinedDeep({
        ...ev,
        images: nextImages
      });
    })
  );

  const dehydratedCharacters = await Promise.all(
    cleanCharacters.map(async (ch, index) => {
      const imgRef = await ensureMediaRef(ch.image, 'photo');
      collectMediaRefIfPresent(imgRef, referencedMediaIds);
      const hasLogo = ch.sourceType === 'image' && Boolean(ch.sourceLogo);
      const logoRef = hasLogo ? await ensureMediaRef(ch.sourceLogo, 'logo') : '';
      collectMediaRefIfPresent(logoRef, referencedMediaIds);
      return stripUndefinedDeep({
        ...ch,
        rank: index + 1,
        image: imgRef,
        sourceType: hasLogo && logoRef ? 'image' : 'text',
        sourceLogo: hasLogo ? logoRef : ''
      });
    })
  );

  const dehydratedFranchises = await Promise.all(
    cleanFranchises.map(async (logo, index) => {
      const refUrl = await ensureMediaRef(logo.url, 'logo');
      collectMediaRefIfPresent(refUrl, referencedMediaIds);
      return stripUndefinedDeep({
        id: String(logo.id),
        order: index,
        name: logo.name || 'Sin nombre',
        url: refUrl
      });
    })
  );

  const desiredByCollection = {
    [COLLECTIONS.ratings]: new Map(
      cleanRatings.map((r) => [String(r.date), stripUndefinedDeep(r)])
    ),
    [COLLECTIONS.events]: new Map(
      dehydratedEvents.map((ev) => [String(ev.id), ev])
    ),
    [COLLECTIONS.characters]: new Map(
      dehydratedCharacters.map((ch) => [String(ch.id), ch])
    ),
    [COLLECTIONS.goals]: new Map(
      cleanGoals.map((g) => [String(g.id), stripUndefinedDeep(g)])
    ),
    [COLLECTIONS.eventCategories]: new Map(
      cleanCategories.map((cat, index) => [
        String(cat.id),
        stripUndefinedDeep({ id: String(cat.id), order: index, name: cat.name, color: cat.color })
      ])
    ),
    [COLLECTIONS.goalCategories]: new Map(
      cleanGoalCategories.map((cat, index) => [
        String(cat.id),
        stripUndefinedDeep({ id: String(cat.id), order: index, name: cat.name, color: cat.color })
      ])
    ),
    [COLLECTIONS.characterFranchises]: new Map(
      dehydratedFranchises.map((logo) => [String(logo.id), logo])
    )
  };

  const operations = [];
  const nextSnapshot = createEmptySnapshot();

  for (const colName of ENTITY_COLLECTIONS) {
    const prevMap = prevSnapshot[colName] || new Map();
    const desiredMap = desiredByCollection[colName];

    for (const [docId, docData] of desiredMap.entries()) {
      const serialized = JSON.stringify(docData);
      nextSnapshot[colName].set(docId, serialized);
      if (prevMap.get(docId) !== serialized) {
        operations.push({ type: 'set', collectionName: colName, docId, data: docData });
      }
    }

    for (const prevDocId of prevMap.keys()) {
      if (!desiredMap.has(prevDocId)) {
        operations.push({ type: 'delete', collectionName: colName, docId: prevDocId });
      }
    }
  }

  for (const mediaId of Array.from(knownMediaIds)) {
    if (!referencedMediaIds.has(mediaId)) {
      operations.push({ type: 'delete', collectionName: COLLECTIONS.media, docId: mediaId });
      const refKey = `${MEDIA_REF_PREFIX}${mediaId}`;
      const oldDataUrl = mediaRefToDataUrl.get(refKey);
      mediaRefToDataUrl.delete(refKey);
      if (oldDataUrl) {
        dataUrlToMediaRef.delete(oldDataUrl);
      }
      knownMediaIds.delete(mediaId);
    }
  }

  if (operations.length > 0) {
    await commitBatchOperations(operations);
  }

  lastSyncedSnapshot = nextSnapshot;
  return { ok: true, savedAt: new Date().toISOString() };
}

/** Comprime un archivo a WebP con el algoritmo unificado y lo guarda en Firestore `media`. */
export async function uploadImage(file, { kind = 'event' } = {}) {
  const compressed = await compressImageBlob(file, kind);
  compressed.kind = kind;
  return persistCompressedMedia(compressed, { fileName: file?.name || '' });
}

/** Descarga y comprime a WebP una imagen externa; si el servidor remoto la bloquea, mantiene la URL. */
export async function ingestImageUrl(url, { kind = 'event' } = {}) {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed) return { url: '', compressed: false };
  if (trimmed.startsWith(MEDIA_REF_PREFIX)) {
    return { url: hydrateMediaValue(trimmed), compressed: true };
  }
  if (dataUrlToMediaRef.has(trimmed)) {
    return { url: trimmed, mediaRef: dataUrlToMediaRef.get(trimmed), compressed: true };
  }
  if (trimmed.startsWith('data:image/')) {
    const res = await fetch(trimmed);
    const blob = await res.blob();
    const compressed = await compressImageBlob(blob, kind);
    compressed.kind = kind;
    const saved = await persistCompressedMedia(compressed);
    return { ...saved, compressed: true };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { url: trimmed, compressed: false };
  }

  try {
    const compressed = await fetchAndCompressImageUrl(trimmed, kind);
    compressed.kind = kind;
    let fileName = '';
    try {
      fileName = new URL(trimmed).pathname.split('/').pop() || '';
    } catch {
      fileName = '';
    }
    const saved = await persistCompressedMedia(compressed, {
      fileName,
      sourceUrl: trimmed
    });
    return { ...saved, compressed: true };
  } catch {
    return { url: trimmed, compressed: false };
  }
}
