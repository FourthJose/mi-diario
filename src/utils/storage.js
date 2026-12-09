import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase.js';
import {
  clearDiaryLocalCache,
  readCachedDiarySnapshot,
  writeCachedDiaryCollections
} from './localCache.js';
import { DEFAULT_OCCURRENCE_CATEGORIES, DEFAULT_GOAL_CATEGORIES } from './constants.js';
import { compareYearMonth, getGoalStatus, hasCrossedMonthMidpoint } from './dates.js';
import { stripHtmlToText } from './html.js';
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
  dailyThoughts: 'dailyThoughts',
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
  COLLECTIONS.agendaEvents,
  COLLECTIONS.dailyThoughts
];

const ALL_DATA_COLLECTIONS = [...ENTITY_COLLECTIONS, COLLECTIONS.media];

const PAYLOAD_KEY_TO_COLLECTION = {
  categories: COLLECTIONS.occurrenceCategories,
  goalCategories: COLLECTIONS.goalCategories,
  ratings: COLLECTIONS.ratings,
  occurrences: COLLECTIONS.occurrences,
  goals: COLLECTIONS.goals,
  characters: COLLECTIONS.characters,
  franchiseLogos: COLLECTIONS.characterFranchises,
  schedules: COLLECTIONS.schedules,
  agendaEvents: COLLECTIONS.agendaEvents,
  dailyThoughts: COLLECTIONS.dailyThoughts
};

const MEDIA_BEARING_COLLECTIONS = new Set([
  COLLECTIONS.occurrences,
  COLLECTIONS.characters,
  COLLECTIONS.characterFranchises
]);

const SYNC_META_REF = doc(db, 'appMeta', 'diarySync');

const mediaRefToDataUrl = new Map();
const dataUrlToMediaRef = new Map();
const knownMediaIds = new Set();
let lastSyncedSnapshot = null;
let lastSyncedRawDocs = null;
let currentSyncMeta = null;
let pendingMediaDirty = false;
let writeQueue = Promise.resolve();

function enqueueWrite(taskFn) {
  const run = writeQueue.then(taskFn, taskFn);
  writeQueue = run.catch(() => {});
  return run;
}

/** Limpia los cachés locales de media, snapshot y (opcionalmente) IndexedDB al cerrar sesión. */
export function resetStorageCache({ clearPersistent = false } = {}) {
  mediaRefToDataUrl.clear();
  dataUrlToMediaRef.clear();
  knownMediaIds.clear();
  lastSyncedSnapshot = null;
  lastSyncedRawDocs = null;
  currentSyncMeta = null;
  pendingMediaDirty = false;
  if (clearPersistent) {
    clearDiaryLocalCache().catch(() => {});
  }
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

async function persistCompressedMedia(
  compressed,
  { fileName = '', sourceUrl = '', deferredMediaOps = null } = {}
) {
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
    const mediaDoc = stripUndefinedDeep({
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
    });

    if (deferredMediaOps instanceof Map) {
      deferredMediaOps.set(mediaId, mediaDoc);
    } else {
      await setDoc(doc(db, COLLECTIONS.media, mediaId), mediaDoc);
      if (lastSyncedRawDocs?.[COLLECTIONS.media]) {
        lastSyncedRawDocs[COLLECTIONS.media].set(mediaId, mediaDoc);
      }
      pendingMediaDirty = true;
    }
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

async function ensureMediaRef(rawUrl, kind = 'occurrence', deferredMediaOps = null) {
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
    const saved = await persistCompressedMedia(compressed, { deferredMediaOps });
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
        notifyEnabled: Boolean(sub.notifyEnabled),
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
            room: typeof slot?.room === 'string' ? slot.room.trim() : '',
            weekCycle:
              slot?.weekCycle === 'A' || slot?.weekCycle === 'B' ? slot.weekCycle : 'all'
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

function normalizeScheduleOperatingFields(sch) {
  const rawStart = Number(sch?.operatingStartMin);
  const rawEnd = Number(sch?.operatingEndMin);
  const operatingStartMin = Number.isFinite(rawStart)
    ? Math.max(0, Math.min(1380, Math.floor(rawStart / 30) * 30))
    : 360;
  const operatingEndMin = Number.isFinite(rawEnd)
    ? Math.max(operatingStartMin + 60, Math.min(1440, Math.ceil(rawEnd / 30) * 30))
    : Math.max(operatingStartMin + 60, 1080);

  let operatingDays = [];
  if (Array.isArray(sch?.operatingDays)) {
    const seen = new Set();
    for (const d of sch.operatingDays) {
      const n = Math.floor(Number(d));
      if (Number.isFinite(n) && n >= 0 && n <= 6 && !seen.has(n)) {
        seen.add(n);
        operatingDays.push(n);
      }
    }
    operatingDays.sort((a, b) => a - b);
  }
  if (operatingDays.length === 0) {
    operatingDays = [0, 1, 2, 3, 4];
  }

  const freePeriods = Array.isArray(sch?.freePeriods)
    ? sch.freePeriods
        .filter((fp) => fp && typeof fp.startDate === 'string' && typeof fp.endDate === 'string')
        .map((fp, idx) => {
          const s = fp.startDate.trim();
          const e = fp.endDate.trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) return null;
          return {
            id: String(fp.id || `fp-${idx + 1}`),
            name: String(fp.name || 'Periodo libre').trim() || 'Periodo libre',
            startDate: s <= e ? s : e,
            endDate: s <= e ? e : s
          };
        })
        .filter(Boolean)
    : [];

  const rawAltWeeks = sch?.alternatingWeeks && typeof sch.alternatingWeeks === 'object'
    ? sch.alternatingWeeks
    : null;
  const alternatingWeeks = {
    enabled: Boolean(rawAltWeeks?.enabled),
    referenceDate:
      typeof rawAltWeeks?.referenceDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(rawAltWeeks.referenceDate.trim())
        ? rawAltWeeks.referenceDate.trim()
        : '',
    weekAEmpty: Boolean(rawAltWeeks?.weekAEmpty),
    weekBEmpty: Boolean(rawAltWeeks?.weekBEmpty)
  };

  return { operatingStartMin, operatingEndMin, operatingDays, freePeriods, alternatingWeeks };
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

      const opAndCycles = normalizeScheduleOperatingFields(sch);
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
          ...opAndCycles,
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
        ...opAndCycles,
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
      notifyEnabled: Boolean(ev.notifyEnabled),
      recurrence: ev.recurrence || { mode: 'single', date: '' },
      createdAt: ev.createdAt || '',
      updatedAt: ev.updatedAt || ''
    }));
}

function isThoughtContentEmpty(html) {
  const raw = String(html || '');
  return stripHtmlToText(raw).trim().length === 0 && !/<hr\b/i.test(raw);
}

function normalizeDailyThoughts(rawThoughts) {
  if (!Array.isArray(rawThoughts)) return [];
  const byDate = new Map();
  for (const item of rawThoughts) {
    const date = typeof item?.date === 'string' ? item.date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const content = typeof item?.content === 'string' ? item.content : '';
    if (isThoughtContentEmpty(content)) continue;

    const normalized = {
      date,
      content,
      createdAt: item?.createdAt || '',
      updatedAt: item?.updatedAt || ''
    };
    const existing = byDate.get(date);
    if (!existing || String(normalized.updatedAt) >= String(existing.updatedAt)) {
      byDate.set(date, normalized);
    }
  }
  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
}

function createEmptySnapshot(collections = ENTITY_COLLECTIONS) {
  const snap = {};
  for (const colName of collections) {
    snap[colName] = new Map();
  }
  return snap;
}

function mapToPlainDocsRecord(docMap) {
  const obj = {};
  if (!(docMap instanceof Map)) return obj;
  for (const [id, data] of docMap.entries()) {
    obj[id] = data;
  }
  return obj;
}

function createInitialSyncMeta(baseVersion = 1) {
  const collections = {};
  for (const col of ALL_DATA_COLLECTIONS) {
    collections[col] = baseVersion;
  }
  return {
    version: baseVersion,
    collections,
    updatedAt: new Date().toISOString()
  };
}

function buildRawDocsState(rawDocsByCol) {
  const snapshot = createEmptySnapshot(ENTITY_COLLECTIONS);
  const rawStore = createEmptySnapshot(ALL_DATA_COLLECTIONS);

  for (const colName of ALL_DATA_COLLECTIONS) {
    const source = rawDocsByCol[colName];
    if (source instanceof Map) {
      for (const [id, docData] of source.entries()) {
        rawStore[colName].set(id, docData);
        if (colName !== COLLECTIONS.media) {
          snapshot[colName].set(id, JSON.stringify(docData));
        }
      }
    } else if (source && typeof source === 'object') {
      for (const [id, docData] of Object.entries(source)) {
        rawStore[colName].set(id, docData);
        if (colName !== COLLECTIONS.media) {
          snapshot[colName].set(id, JSON.stringify(docData));
        }
      }
    }
  }

  return { snapshot, rawStore };
}

function buildAppDataFromRawDocs(rawDocsByCol) {
  mediaRefToDataUrl.clear();
  dataUrlToMediaRef.clear();
  knownMediaIds.clear();

  const { snapshot, rawStore } = buildRawDocsState(rawDocsByCol);

  for (const [docId, data] of rawStore[COLLECTIONS.media].entries()) {
    const id = String(data?.id || docId);
    if (typeof data?.dataUrl === 'string' && data.dataUrl) {
      registerMediaPair(id, data.dataUrl);
    }
  }

  const rawRatings = Array.from(rawStore[COLLECTIONS.ratings].values()).sort((a, b) =>
    compareYearMonth(a.date, b.date)
  );
  const rawOccurrences = Array.from(rawStore[COLLECTIONS.occurrences].values());
  const rawCharacters = Array.from(rawStore[COLLECTIONS.characters].values()).sort(
    (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
  );
  const rawGoals = Array.from(rawStore[COLLECTIONS.goals].values());
  const rawOccurrenceCats = Array.from(
    rawStore[COLLECTIONS.occurrenceCategories].values()
  ).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const rawGoalCats = Array.from(rawStore[COLLECTIONS.goalCategories].values()).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawFranchises = Array.from(rawStore[COLLECTIONS.characterFranchises].values()).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawSchedules = Array.from(rawStore[COLLECTIONS.schedules].values()).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const rawAgendaEvents = Array.from(rawStore[COLLECTIONS.agendaEvents].values());
  const rawDailyThoughts = Array.from(rawStore[COLLECTIONS.dailyThoughts].values());

  lastSyncedSnapshot = snapshot;
  lastSyncedRawDocs = rawStore;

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
    dailyThoughts: normalizeDailyThoughts(rawDailyThoughts),
    _autoDeactivatedFutureOccurrences: autoDeactivatedCount > 0
  };
}

async function fetchExistingSnapshotFromFirestore() {
  const snaps = await Promise.all(
    ALL_DATA_COLLECTIONS.map((colName) => getDocs(collection(db, colName)))
  );
  const snapshot = createEmptySnapshot(ENTITY_COLLECTIONS);
  const rawStore = createEmptySnapshot(ALL_DATA_COLLECTIONS);
  ALL_DATA_COLLECTIONS.forEach((colName, idx) => {
    for (const docSnap of snaps[idx].docs) {
      const data = docSnap.data();
      rawStore[colName].set(docSnap.id, data);
      if (colName !== COLLECTIONS.media) {
        snapshot[colName].set(docSnap.id, JSON.stringify(data));
      }
    }
  });
  lastSyncedSnapshot = snapshot;
  lastSyncedRawDocs = rawStore;
  return snapshot;
}

async function commitBatchOperations(operations) {
  if (!operations.length) return;
  const BATCH_LIMIT = 400;
  const chunks = [];
  for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
    chunks.push(operations.slice(i, i + BATCH_LIMIT));
  }

  await Promise.all(
    chunks.map((chunk) => {
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, op.collectionName, op.docId);
        if (op.type === 'delete') {
          batch.delete(ref);
        } else {
          batch.set(ref, stripUndefinedDeep(op.data));
        }
      }
      return batch.commit();
    })
  );
}

function collectMediaRefIfPresent(val, set) {
  if (typeof val === 'string' && val.startsWith(MEDIA_REF_PREFIX)) {
    set.add(val.slice(MEDIA_REF_PREFIX.length));
  }
}

function collectMediaIdsFromRawCollectionDocs(colName, docMap, set) {
  if (!(docMap instanceof Map)) return;
  if (colName === COLLECTIONS.occurrences) {
    for (const occ of docMap.values()) {
      if (Array.isArray(occ?.images)) {
        for (const img of occ.images) {
          collectMediaRefIfPresent(typeof img === 'string' ? img : img?.url, set);
        }
      }
    }
  } else if (colName === COLLECTIONS.characters) {
    for (const ch of docMap.values()) {
      collectMediaRefIfPresent(ch?.image, set);
      if (ch?.sourceType === 'image') {
        collectMediaRefIfPresent(ch?.sourceLogo, set);
      }
    }
  } else if (colName === COLLECTIONS.characterFranchises) {
    for (const logo of docMap.values()) {
      collectMediaRefIfPresent(logo?.url, set);
    }
  }
}

async function fetchRemoteSyncManifest() {
  try {
    const snap = await getDocFromServer(SYNC_META_REF);
    return {
      exists: snap.exists(),
      data: snap.exists() ? snap.data() || null : null,
      networkError: false
    };
  } catch {
    try {
      const snap = await getDoc(SYNC_META_REF);
      return {
        exists: snap.exists(),
        data: snap.exists() ? snap.data() || null : null,
        networkError: false
      };
    } catch {
      return { exists: false, data: null, networkError: true };
    }
  }
}

/**
 * Carga las colecciones usando caché local en IndexedDB + verificación por manifiesto único (1 lectura):
 * - Si el caché local está al día con `appMeta/diarySync`: 0 lecturas de colecciones (solo 1 lectura total).
 * - Si cambiaron colecciones puntuales: descarga únicamente esas colecciones modificadas.
 * - `onCacheHit(cachedData)` se invoca de inmediato para hidratar la UI sin esperar a la red.
 */
export async function loadData({ onCacheHit = null, forceRefresh = false } = {}) {
  let localCache = null;
  let hasCompleteCache = false;
  let cachedAppData = null;

  if (!forceRefresh) {
    localCache = await readCachedDiarySnapshot();
    if (
      localCache?.collections &&
      ALL_DATA_COLLECTIONS.every((col) => Boolean(localCache.collections[col]?.docs))
    ) {
      hasCompleteCache = true;
      currentSyncMeta = localCache.syncMeta || null;
      const cachedRaw = {};
      for (const col of ALL_DATA_COLLECTIONS) {
        cachedRaw[col] = localCache.collections[col].docs;
      }
      cachedAppData = buildAppDataFromRawDocs(cachedRaw);
      if (typeof onCacheHit === 'function') {
        onCacheHit(cachedAppData);
      }
    }
  }

  const remoteManifest = await fetchRemoteSyncManifest();

  if (remoteManifest.networkError && hasCompleteCache && cachedAppData) {
    return { ...cachedAppData, _fromCacheUnchanged: true };
  }

  const remoteSync = remoteManifest.data;
  const localSync = localCache?.syncMeta || null;

  if (hasCompleteCache && remoteSync && !forceRefresh) {
    const sameGlobalVersion =
      Number(remoteSync.version) > 0 && Number(remoteSync.version) === Number(localSync?.version);

    if (sameGlobalVersion) {
      return { ...cachedAppData, _fromCacheUnchanged: true };
    }

    const staleCollections = ALL_DATA_COLLECTIONS.filter((col) => {
      const remoteColRev = Number(remoteSync.collections?.[col] ?? -1);
      const localColRev = Number(
        localSync?.collections?.[col] ?? localCache?.collections?.[col]?.revision ?? -2
      );
      return remoteColRev !== localColRev;
    });

    if (staleCollections.length === 0) {
      currentSyncMeta = remoteSync;
      writeCachedDiaryCollections([], remoteSync).catch(() => {});
      return { ...cachedAppData, _fromCacheUnchanged: true };
    }

    const staleSnaps = await Promise.all(
      staleCollections.map((col) => getDocsFromServer(collection(db, col)))
    );

    const mergedRaw = {};
    for (const col of ALL_DATA_COLLECTIONS) {
      mergedRaw[col] = { ...localCache.collections[col].docs };
    }

    const cacheEntriesToUpdate = [];
    staleCollections.forEach((col, idx) => {
      const nextColDocs = {};
      for (const docSnap of staleSnaps[idx].docs) {
        nextColDocs[docSnap.id] = docSnap.data();
      }
      mergedRaw[col] = nextColDocs;
      cacheEntriesToUpdate.push({
        collectionName: col,
        revision: Number(remoteSync.collections?.[col]) || Number(remoteSync.version) || 1,
        docs: nextColDocs
      });
    });

    currentSyncMeta = remoteSync;
    writeCachedDiaryCollections(cacheEntriesToUpdate, remoteSync).catch(() => {});
    return buildAppDataFromRawDocs(mergedRaw);
  }

  // Primera carga sin caché completo, actualización forzada o manifiesto remoto inexistente
  const fetchFn = forceRefresh ? getDocsFromServer : getDocs;
  const snaps = await Promise.all(ALL_DATA_COLLECTIONS.map((col) => fetchFn(collection(db, col))));

  const rawByCol = {};
  const fallbackRev = Number(remoteSync?.version) || Date.now();
  const resolvedSyncMeta = remoteSync
    ? {
        version: Number(remoteSync.version) || fallbackRev,
        collections: {
          ...createInitialSyncMeta(fallbackRev).collections,
          ...(remoteSync.collections || {})
        },
        updatedAt: remoteSync.updatedAt || new Date().toISOString()
      }
    : createInitialSyncMeta(fallbackRev);

  const cacheEntries = [];
  ALL_DATA_COLLECTIONS.forEach((col, idx) => {
    const colDocs = {};
    for (const docSnap of snaps[idx].docs) {
      colDocs[docSnap.id] = docSnap.data();
    }
    rawByCol[col] = colDocs;
    cacheEntries.push({
      collectionName: col,
      revision: Number(resolvedSyncMeta.collections?.[col]) || resolvedSyncMeta.version,
      docs: colDocs
    });
  });

  currentSyncMeta = resolvedSyncMeta;
  pendingMediaDirty = false;
  writeCachedDiaryCollections(cacheEntries, resolvedSyncMeta).catch(() => {});

  if (!remoteManifest.exists && !remoteManifest.networkError) {
    setDoc(SYNC_META_REF, resolvedSyncMeta).catch(() => {});
  }

  return buildAppDataFromRawDocs(rawByCol);
}

/**
 * Obtiene toda la estructura del diario para exportar a PDF realizando
 * una sola lectura a Firestore (`appMeta/diarySync`) y leyendo el resto desde caché local.
 */
export async function fetchDiaryForPdfExport(fallbackData = null) {
  const remoteManifest = await fetchRemoteSyncManifest();
  const remoteVersion = Number(remoteManifest?.data?.version) || 0;
  const localCache = await readCachedDiarySnapshot().catch(() => null);

  if (
    localCache?.collections &&
    ALL_DATA_COLLECTIONS.every((col) => Boolean(localCache.collections[col]?.docs))
  ) {
    const cachedRaw = {};
    for (const col of ALL_DATA_COLLECTIONS) {
      cachedRaw[col] = localCache.collections[col].docs;
    }
    const cachedAppData = buildAppDataFromRawDocs(cachedRaw);
    const localVersion = Number(localCache?.syncMeta?.version) || 0;
    if (
      remoteManifest.networkError ||
      !remoteVersion ||
      remoteVersion === localVersion ||
      fallbackData
    ) {
      return cachedAppData;
    }
  }

  if (fallbackData && typeof fallbackData === 'object') {
    return fallbackData;
  }

  return loadData();
}

/**
 * Guarda cambios de forma diferencial y serializada:
 * - Solo normaliza y compara las colecciones indicadas en `changedKeys` (o todas si no se indica).
 * - Agrupa nuevas imágenes inline y borrado de media huérfana en los mismos lotes paralelos.
 * - Actualiza `appMeta/diarySync` e IndexedDB únicamente con las colecciones que cambiaron.
 */
export function saveData(payload, { changedKeys = null } = {}) {
  return enqueueWrite(async () => {
    const prevSnapshot = lastSyncedSnapshot || (await fetchExistingSnapshotFromFirestore());
    if (!lastSyncedRawDocs) {
      await fetchExistingSnapshotFromFirestore();
    }

    let targetCollections;
    if (Array.isArray(changedKeys) && changedKeys.length > 0) {
      const resolved = changedKeys
        .map((k) => PAYLOAD_KEY_TO_COLLECTION[k])
        .filter(Boolean);
      targetCollections =
        resolved.length > 0 ? Array.from(new Set(resolved)) : [...ENTITY_COLLECTIONS];
    } else {
      targetCollections = [...ENTITY_COLLECTIONS];
    }

    const targetSet = new Set(targetCollections);
    const desiredByCollection = {};
    const deferredMediaOps = new Map();

    if (targetSet.has(COLLECTIONS.occurrenceCategories)) {
      const cleanCategories = normalizeCategories(payload.categories);
      desiredByCollection[COLLECTIONS.occurrenceCategories] = new Map(
        cleanCategories.map((cat, index) => [
          String(cat.id),
          stripUndefinedDeep({ id: String(cat.id), order: index, name: cat.name, color: cat.color })
        ])
      );
    }

    if (targetSet.has(COLLECTIONS.goalCategories)) {
      const cleanGoalCategories = normalizeGoalCategories(payload.goalCategories);
      desiredByCollection[COLLECTIONS.goalCategories] = new Map(
        cleanGoalCategories.map((cat, index) => [
          String(cat.id),
          stripUndefinedDeep({ id: String(cat.id), order: index, name: cat.name, color: cat.color })
        ])
      );
    }

    if (targetSet.has(COLLECTIONS.ratings)) {
      const cleanRatings = [...(payload.ratings || [])]
        .map((r) => ({ date: String(r.date), happiness: Number(r.happiness) }))
        .sort((a, b) => compareYearMonth(a.date, b.date));
      desiredByCollection[COLLECTIONS.ratings] = new Map(
        cleanRatings.map((r) => [String(r.date), stripUndefinedDeep(r)])
      );
    }

    if (targetSet.has(COLLECTIONS.occurrences)) {
      const { occurrences: cleanOccurrences } = normalizeOccurrences(payload.occurrences || []);
      const dehydratedOccurrences = await Promise.all(
        cleanOccurrences.map(async (occ) => {
          const nextImages = await Promise.all(
            (occ.images || []).map(async (img, idx) => {
              const refUrl = await ensureMediaRef(img.url, 'occurrence', deferredMediaOps);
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
      desiredByCollection[COLLECTIONS.occurrences] = new Map(
        dehydratedOccurrences.map((occ) => [String(occ.id), occ])
      );
    }

    if (targetSet.has(COLLECTIONS.goals)) {
      const cleanGoals = normalizeGoals(payload.goals || []);
      desiredByCollection[COLLECTIONS.goals] = new Map(
        cleanGoals.map((g) => [String(g.id), stripUndefinedDeep(g)])
      );
    }

    if (targetSet.has(COLLECTIONS.characters)) {
      const cleanCharacters = normalizeCharacters(payload.characters || []);
      const dehydratedCharacters = await Promise.all(
        cleanCharacters.map(async (ch, index) => {
          const imgRef = await ensureMediaRef(ch.image, 'photo', deferredMediaOps);
          const hasLogo = ch.sourceType === 'image' && Boolean(ch.sourceLogo);
          const logoRef = hasLogo
            ? await ensureMediaRef(ch.sourceLogo, 'logo', deferredMediaOps)
            : '';
          return stripUndefinedDeep({
            ...ch,
            rank: index + 1,
            image: imgRef,
            sourceType: hasLogo && logoRef ? 'image' : 'text',
            sourceLogo: hasLogo ? logoRef : ''
          });
        })
      );
      desiredByCollection[COLLECTIONS.characters] = new Map(
        dehydratedCharacters.map((ch) => [String(ch.id), ch])
      );
    }

    if (targetSet.has(COLLECTIONS.characterFranchises)) {
      const cleanFranchises = normalizeFranchiseLogos(payload.franchiseLogos, [], false);
      const dehydratedFranchises = await Promise.all(
        cleanFranchises.map(async (logo, index) => {
          const refUrl = await ensureMediaRef(logo.url, 'logo', deferredMediaOps);
          return stripUndefinedDeep({
            id: String(logo.id),
            order: index,
            name: logo.name || 'Sin nombre',
            url: refUrl
          });
        })
      );
      desiredByCollection[COLLECTIONS.characterFranchises] = new Map(
        dehydratedFranchises.map((logo) => [String(logo.id), logo])
      );
    }

    if (targetSet.has(COLLECTIONS.schedules)) {
      const cleanSchedules = normalizeSchedules(payload.schedules || []);
      desiredByCollection[COLLECTIONS.schedules] = new Map(
        cleanSchedules.map((sch, index) => [
          String(sch.id),
          stripUndefinedDeep({ ...sch, order: index })
        ])
      );
    }

    if (targetSet.has(COLLECTIONS.agendaEvents)) {
      const cleanAgendaEvents = normalizeAgendaEvents(payload.agendaEvents || []);
      desiredByCollection[COLLECTIONS.agendaEvents] = new Map(
        cleanAgendaEvents.map((ev) => [String(ev.id), stripUndefinedDeep(ev)])
      );
    }

    if (targetSet.has(COLLECTIONS.dailyThoughts)) {
      const cleanThoughts = normalizeDailyThoughts(payload.dailyThoughts || []);
      desiredByCollection[COLLECTIONS.dailyThoughts] = new Map(
        cleanThoughts.map((t) => [String(t.date), stripUndefinedDeep(t)])
      );
    }

    const operations = [];
    const modifiedCollections = new Set();

    for (const [mediaId, mediaDoc] of deferredMediaOps.entries()) {
      operations.push({
        type: 'set',
        collectionName: COLLECTIONS.media,
        docId: mediaId,
        data: mediaDoc
      });
      modifiedCollections.add(COLLECTIONS.media);
    }

    for (const colName of targetCollections) {
      const prevMap = prevSnapshot[colName] || new Map();
      const desiredMap = desiredByCollection[colName] || new Map();
      let colChanged = false;

      for (const [docId, docData] of desiredMap.entries()) {
        const serialized = JSON.stringify(docData);
        if (prevMap.get(docId) !== serialized) {
          operations.push({ type: 'set', collectionName: colName, docId, data: docData });
          colChanged = true;
        }
      }

      for (const prevDocId of prevMap.keys()) {
        if (!desiredMap.has(prevDocId)) {
          operations.push({ type: 'delete', collectionName: colName, docId: prevDocId });
          colChanged = true;
        }
      }

      if (colChanged) {
        modifiedCollections.add(colName);
      }
    }

    // Limpiar media huérfana solo cuando se modificó o guardó alguna colección que referencia imágenes
    const touchesMediaBearing = targetCollections.some((c) => MEDIA_BEARING_COLLECTIONS.has(c));
    const deletedMediaIds = [];
    if (touchesMediaBearing && knownMediaIds.size > 0) {
      const referencedMediaIds = new Set();
      for (const mCol of MEDIA_BEARING_COLLECTIONS) {
        const docMap = targetSet.has(mCol)
          ? desiredByCollection[mCol]
          : lastSyncedRawDocs?.[mCol];
        collectMediaIdsFromRawCollectionDocs(mCol, docMap, referencedMediaIds);
      }

      for (const mediaId of Array.from(knownMediaIds)) {
        if (!referencedMediaIds.has(mediaId)) {
          operations.push({ type: 'delete', collectionName: COLLECTIONS.media, docId: mediaId });
          deletedMediaIds.push(mediaId);
          modifiedCollections.add(COLLECTIONS.media);
        }
      }
    }

    if (operations.length === 0 && !pendingMediaDirty) {
      return { ok: true, noop: true, savedAt: new Date().toISOString() };
    }

    if (operations.length > 0) {
      await commitBatchOperations(operations);
    }

    // Actualizar snapshots en memoria solo después de confirmar el commit en Firestore
    for (const colName of targetCollections) {
      if (!modifiedCollections.has(colName)) continue;
      const desiredMap = desiredByCollection[colName] || new Map();
      const nextColSnap = new Map();
      const nextColRaw = new Map();
      for (const [docId, docData] of desiredMap.entries()) {
        nextColSnap.set(docId, JSON.stringify(docData));
        nextColRaw.set(docId, docData);
      }
      prevSnapshot[colName] = nextColSnap;
      lastSyncedRawDocs[colName] = nextColRaw;
    }

    for (const [mediaId, mediaDoc] of deferredMediaOps.entries()) {
      lastSyncedRawDocs[COLLECTIONS.media].set(mediaId, mediaDoc);
    }

    for (const mediaId of deletedMediaIds) {
      const refKey = `${MEDIA_REF_PREFIX}${mediaId}`;
      const oldDataUrl = mediaRefToDataUrl.get(refKey);
      mediaRefToDataUrl.delete(refKey);
      if (oldDataUrl) {
        dataUrlToMediaRef.delete(oldDataUrl);
      }
      knownMediaIds.delete(mediaId);
      lastSyncedRawDocs[COLLECTIONS.media].delete(mediaId);
    }

    if (pendingMediaDirty) {
      modifiedCollections.add(COLLECTIONS.media);
      pendingMediaDirty = false;
    }

    lastSyncedSnapshot = prevSnapshot;

    const prevVersion = Number(currentSyncMeta?.version) || 0;
    const nextRev = Math.max(prevVersion + 1, Date.now());
    const baseCols =
      currentSyncMeta?.collections || createInitialSyncMeta(prevVersion || nextRev).collections;
    const nextColsMeta = { ...baseCols };
    const cacheEntriesToUpdate = [];

    for (const colName of modifiedCollections) {
      nextColsMeta[colName] = nextRev;
      cacheEntriesToUpdate.push({
        collectionName: colName,
        revision: nextRev,
        docs: mapToPlainDocsRecord(lastSyncedRawDocs[colName])
      });
    }

    const nextSyncMeta = {
      version: nextRev,
      collections: nextColsMeta,
      updatedAt: new Date().toISOString()
    };
    currentSyncMeta = nextSyncMeta;

    await Promise.all([
      setDoc(SYNC_META_REF, nextSyncMeta).catch(() => {}),
      writeCachedDiaryCollections(cacheEntriesToUpdate, nextSyncMeta)
    ]);

    return { ok: true, savedAt: nextSyncMeta.updatedAt };
  });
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
