import { collection, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { DEFAULT_OCCURRENCE_CATEGORIES, DEFAULT_GOAL_CATEGORIES } from './constants.js';
import { compareYearMonth, getGoalStatus, hasCrossedMonthMidpoint } from './dates.js';
import { MEDIA_REF_PREFIX } from './imageCompressionConfig.js';
import { compressImageBlob, fetchAndCompressImageUrl } from './imageCompression.js';

const COLLECTIONS = {
  ratings: 'ratings',
  occurrences: 'occurrences',
  characters: 'characters',
  goals: 'goals',
  occurrenceCategories: 'occurrenceCategories',
  goalCategories: 'goalCategories',
  characterFranchises: 'characterFranchises',
  schedules: 'schedules',
  agendaEvents: 'agendaEvents',
  media: 'media'
};

const ENTITY_COLLECTIONS = [
  COLLECTIONS.ratings,
  COLLECTIONS.occurrences,
  COLLECTIONS.characters,
  COLLECTIONS.goals,
  COLLECTIONS.occurrenceCategories,
  COLLECTIONS.goalCategories,
  COLLECTIONS.characterFranchises,
  COLLECTIONS.schedules,
  COLLECTIONS.agendaEvents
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
        kind: compressed.kind || 'occurrence',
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

async function ensureMediaRef(rawUrl, kind = 'occurrence') {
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

function normalizeOccurrences(rawOccurrences) {
  if (!Array.isArray(rawOccurrences)) {
    return { occurrences: [], autoDeactivatedCount: 0 };
  }
  let autoDeactivatedCount = 0;
  const occurrences = rawOccurrences.map((occ) => {
    const rawFuture = Boolean(occ?.isFuture);
    const crossed = rawFuture && hasCrossedMonthMidpoint(occ?.date);
    if (crossed) {
      autoDeactivatedCount += 1;
    }
    return {
      ...occ,
      isFuture: rawFuture && !crossed,
      futureDescription:
        typeof occ?.futureDescription === 'string' ? occ.futureDescription : '<p></p>',
      hasBeenEdited: Boolean(occ?.hasBeenEdited),
      edited_date: occ?.edited_date || '',
      images: Array.isArray(occ?.images)
        ? occ.images.map((img, idx) =>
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
  return { occurrences, autoDeactivatedCount };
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

function normalizeCategories(rawCategories, fallback = DEFAULT_OCCURRENCE_CATEGORIES, idPrefix = 'cat') {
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
      occurrenceIds: Array.isArray(g?.occurrenceIds)
        ? Array.from(new Set(g.occurrenceIds.filter(Boolean))).slice(0, 5)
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

const MAX_SCHEDULE_VARIANTS = 5;
const VALID_ALTERNATION_MODES = new Set(['interleaved', 'specific_weeks', 'overlap']);

function normalizeSlotAlternation(rawAlt) {
  if (!rawAlt || typeof rawAlt !== 'object') return null;
  const mode = String(rawAlt.mode || '').trim();
  if (!VALID_ALTERNATION_MODES.has(mode)) return null;

  const rawSec = rawAlt.secondary && typeof rawAlt.secondary === 'object' ? rawAlt.secondary : {};
  const secStart = Math.max(0, Math.min(1410, Number(rawSec.startMin) || 480));
  const secEnd = Math.max(secStart + 30, Math.min(1440, Number(rawSec.endMin) || secStart + 60));

  const weekSet = new Set();
  if (Array.isArray(rawAlt.overrideWeeks)) {
    for (const w of rawAlt.overrideWeeks) {
      const n = Math.floor(Number(w));
      if (Number.isFinite(n) && n >= 1) {
        weekSet.add(n);
      }
    }
  }

  return {
    mode,
    secondary: {
      dayOfWeek: Math.max(0, Math.min(6, Number(rawSec.dayOfWeek) || 0)),
      startMin: secStart,
      endMin: secEnd,
      room: typeof rawSec.room === 'string' ? rawSec.room.trim() : ''
    },
    overrideWeeks: mode === 'specific_weeks' ? Array.from(weekSet).sort((a, b) => a - b) : []
  };
}

function normalizeSubjectsList(rawSubjects, legacyBlocks) {
  if (Array.isArray(rawSubjects)) {
    return rawSubjects
      .filter((sub) => sub && typeof sub === 'object')
      .map((sub, sIdx) => ({
        id: String(sub.id || `sub-${sIdx}`),
        title: String(sub.title || 'Asignatura').trim() || 'Asignatura',
        group: typeof sub.group === 'string' ? sub.group.trim() : '',
        color: sub.color || '#0084B4',
        details: typeof sub.details === 'string' ? sub.details.trim() : '',
        slots: (Array.isArray(sub.slots) ? sub.slots : []).map((slot, slotIdx) => {
          const startMin = Math.max(0, Math.min(1410, Number(slot?.startMin) || 480));
          const endMin = Math.max(
            startMin + 30,
            Math.min(1440, Number(slot?.endMin) || startMin + 60)
          );
          const alternation = normalizeSlotAlternation(slot?.alternation);
          const cleanSlot = {
            id: String(slot?.id || `slt-${sIdx}-${slotIdx}`),
            dayOfWeek: Math.max(0, Math.min(6, Number(slot?.dayOfWeek) || 0)),
            startMin,
            endMin,
            room: typeof slot?.room === 'string' ? slot.room.trim() : ''
          };
          if (alternation) {
            cleanSlot.alternation = alternation;
          }
          return cleanSlot;
        })
      }))
      .filter((sub) => sub.slots.length > 0);
  }

  if (Array.isArray(legacyBlocks) && legacyBlocks.length > 0) {
    const grouped = new Map();
    legacyBlocks.forEach((blk, idx) => {
      if (!blk) return;
      const title = String(blk.title || 'Bloque').trim() || 'Bloque';
      const group = typeof blk.group === 'string' ? blk.group.trim() : '';
      const color = blk.color || '#0084B4';
      const details = typeof blk.details === 'string' ? blk.details.trim() : '';
      const key = `${title.toLowerCase()}||${group.toLowerCase()}||${color.toLowerCase()}||${details}`;

      const startMin = Math.max(0, Math.min(1410, Number(blk.startMin) || 480));
      const endMin = Math.max(
        startMin + 30,
        Math.min(1440, Number(blk.endMin) || startMin + 60)
      );
      const slot = {
        id: String(blk.id || `slt-mig-${idx}`),
        dayOfWeek: Math.max(0, Math.min(6, Number(blk.dayOfWeek) || 0)),
        startMin,
        endMin,
        room: typeof blk.room === 'string' ? blk.room.trim() : ''
      };

      if (!grouped.has(key)) {
        grouped.set(key, {
          id: String(blk.subjectId || `sub-mig-${grouped.size}-${idx}`),
          title,
          group,
          color,
          details,
          slots: [slot]
        });
      } else {
        grouped.get(key).slots.push(slot);
      }
    });
    return Array.from(grouped.values());
  }

  return [];
}

function normalizeSchedules(rawSchedules) {
  if (!Array.isArray(rawSchedules)) return [];
  return rawSchedules
    .filter((sch) => sch && sch.id)
    .map((sch) => {
      const {
        order: _order,
        blocks: legacyBlocks,
        subjects: rawSubjects,
        variants: rawVariants,
        activeVariantId: rawActiveVariantId,
        ...rest
      } = sch;

      const normalizedVariants = Array.isArray(rawVariants)
        ? rawVariants
            .filter((v) => v && typeof v === 'object')
            .slice(0, MAX_SCHEDULE_VARIANTS)
            .map((v, vIdx) => ({
              id: String(v.id || `var-${vIdx + 1}`),
              name: String(v.name || `Variante ${vIdx + 1}`).trim() || `Variante ${vIdx + 1}`,
              subjects: normalizeSubjectsList(v.subjects, null)
            }))
        : [];

      if (normalizedVariants.length > 1) {
        const matchedActive = normalizedVariants.find(
          (v) => v.id === String(rawActiveVariantId || '')
        );
        const activeVariant = matchedActive || normalizedVariants[0];
        return {
          ...rest,
          id: String(sch.id),
          name: String(sch.name || 'Horario').trim() || 'Horario',
          startMode: sch.startMode === 'week' ? 'week' : 'date',
          startDate: typeof sch.startDate === 'string' ? sch.startDate : '',
          startWeek: sch.startWeek || null,
          endMode: sch.endMode === 'week' ? 'week' : 'date',
          endDate: typeof sch.endDate === 'string' ? sch.endDate : '',
          endWeek: sch.endWeek || null,
          variants: normalizedVariants,
          activeVariantId: activeVariant.id,
          subjects: activeVariant.subjects,
          createdAt: sch.createdAt || '',
          updatedAt: sch.updatedAt || ''
        };
      }

      const singleSubjects = Array.isArray(rawSubjects)
        ? normalizeSubjectsList(rawSubjects, legacyBlocks)
        : normalizedVariants.length === 1
        ? normalizedVariants[0].subjects
        : normalizeSubjectsList(rawSubjects, legacyBlocks);

      return {
        ...rest,
        id: String(sch.id),
        name: String(sch.name || 'Horario').trim() || 'Horario',
        startMode: sch.startMode === 'week' ? 'week' : 'date',
        startDate: typeof sch.startDate === 'string' ? sch.startDate : '',
        startWeek: sch.startWeek || null,
        endMode: sch.endMode === 'week' ? 'week' : 'date',
        endDate: typeof sch.endDate === 'string' ? sch.endDate : '',
        endWeek: sch.endWeek || null,
        variants: [],
        activeVariantId: '',
        subjects: singleSubjects,
        createdAt: sch.createdAt || '',
        updatedAt: sch.updatedAt || ''
      };
    });
}

function normalizeAgendaEvents(rawEvents) {
  if (!Array.isArray(rawEvents)) return [];
  return rawEvents
    .filter((ev) => ev && ev.id)
    .map((ev) => ({
      ...ev,
      id: String(ev.id),
      title: String(ev.title || 'Evento').trim() || 'Evento',
      details: typeof ev.details === 'string' ? ev.details : '',
      color: ev.color || '#0084B4',
      allDay: Boolean(ev.allDay),
      startMin: Number.isFinite(Number(ev.startMin)) ? Number(ev.startMin) : 540,
      endMin: Number.isFinite(Number(ev.endMin)) ? Number(ev.endMin) : 600,
      recurrence: ev.recurrence || { mode: 'single', date: '' },
      createdAt: ev.createdAt || '',
      updatedAt: ev.updatedAt || ''
    }));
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
    snapOccurrences,
    snapCharacters,
    snapGoals,
    snapOccurrenceCats,
    snapGoalCats,
    snapFranchises,
    snapSchedules,
    snapAgendaEvents,
    snapMedia
  ] = await Promise.all([
    getDocs(collection(db, COLLECTIONS.ratings)),
    getDocs(collection(db, COLLECTIONS.occurrences)),
    getDocs(collection(db, COLLECTIONS.characters)),
    getDocs(collection(db, COLLECTIONS.goals)),
    getDocs(collection(db, COLLECTIONS.occurrenceCategories)),
    getDocs(collection(db, COLLECTIONS.goalCategories)),
    getDocs(collection(db, COLLECTIONS.characterFranchises)),
    getDocs(collection(db, COLLECTIONS.schedules)),
    getDocs(collection(db, COLLECTIONS.agendaEvents)),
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
  const rawOccurrences = recordDocs(COLLECTIONS.occurrences, snapOccurrences);
  const rawCharacters = recordDocs(COLLECTIONS.characters, snapCharacters).sort(
    (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
  );
  const rawGoals = recordDocs(COLLECTIONS.goals, snapGoals);
  const rawOccurrenceCats = recordDocs(COLLECTIONS.occurrenceCategories, snapOccurrenceCats).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawGoalCats = recordDocs(COLLECTIONS.goalCategories, snapGoalCats).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawFranchises = recordDocs(COLLECTIONS.characterFranchises, snapFranchises).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawSchedules = recordDocs(COLLECTIONS.schedules, snapSchedules).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawAgendaEvents = recordDocs(COLLECTIONS.agendaEvents, snapAgendaEvents);

  lastSyncedSnapshot = snapshot;

  const hydratedOccurrences = rawOccurrences.map((occ) => ({
    ...occ,
    images: Array.isArray(occ.images)
      ? occ.images.map((img, idx) =>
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
  const { occurrences, autoDeactivatedCount } = normalizeOccurrences(hydratedOccurrences);

  return {
    categories: normalizeCategories(rawOccurrenceCats),
    goalCategories: normalizeGoalCategories(rawGoalCats),
    ratings: rawRatings.map((r) => ({ date: String(r.date), happiness: Number(r.happiness) })),
    occurrences,
    goals: normalizeGoals(rawGoals),
    characters,
    franchiseLogos: normalizeFranchiseLogos(hydratedFranchises, characters, shouldBackfill),
    schedules: normalizeSchedules(rawSchedules),
    agendaEvents: normalizeAgendaEvents(rawAgendaEvents),
    _autoDeactivatedFutureOccurrences: autoDeactivatedCount > 0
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
  const { occurrences: cleanOccurrences } = normalizeOccurrences(payload.occurrences || []);
  const cleanGoals = normalizeGoals(payload.goals || []);
  const cleanCharacters = normalizeCharacters(payload.characters || []);
  const cleanFranchises = normalizeFranchiseLogos(payload.franchiseLogos, cleanCharacters, false);
  const cleanSchedules = normalizeSchedules(payload.schedules || []);
  const cleanAgendaEvents = normalizeAgendaEvents(payload.agendaEvents || []);

  const referencedMediaIds = new Set();

  const dehydratedOccurrences = await Promise.all(
    cleanOccurrences.map(async (occ) => {
      const nextImages = await Promise.all(
        (occ.images || []).map(async (img, idx) => {
          const refUrl = await ensureMediaRef(img.url, 'occurrence');
          collectMediaRefIfPresent(refUrl, referencedMediaIds);
          return {
            id: img.id || `img-${idx}`,
            url: refUrl,
            caption: img.caption || ''
          };
        })
      );
      return stripUndefinedDeep({
        ...occ,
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
    [COLLECTIONS.occurrences]: new Map(
      dehydratedOccurrences.map((occ) => [String(occ.id), occ])
    ),
    [COLLECTIONS.characters]: new Map(
      dehydratedCharacters.map((ch) => [String(ch.id), ch])
    ),
    [COLLECTIONS.goals]: new Map(
      cleanGoals.map((g) => [String(g.id), stripUndefinedDeep(g)])
    ),
    [COLLECTIONS.occurrenceCategories]: new Map(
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
    ),
    [COLLECTIONS.schedules]: new Map(
      cleanSchedules.map((sch, index) => [
        String(sch.id),
        stripUndefinedDeep({ ...sch, order: index })
      ])
    ),
    [COLLECTIONS.agendaEvents]: new Map(
      cleanAgendaEvents.map((ev) => [String(ev.id), stripUndefinedDeep(ev)])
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
export async function uploadImage(file, { kind = 'occurrence' } = {}) {
  const compressed = await compressImageBlob(file, kind);
  compressed.kind = kind;
  return persistCompressedMedia(compressed, { fileName: file?.name || '' });
}

/** Descarga y comprime a WebP una imagen externa; si el servidor remoto la bloquea, mantiene la URL. */
export async function ingestImageUrl(url, { kind = 'occurrence' } = {}) {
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
