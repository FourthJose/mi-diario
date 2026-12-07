const DB_NAME = 'mi_diario_cache_v1';
const DB_VERSION = 1;
const COLLECTIONS_STORE = 'collections';
const META_STORE = 'meta';
const SYNC_META_KEY = 'diarySync';

let dbPromise = null;

function isIndexedDbAvailable() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openCacheDb() {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(COLLECTIONS_STORE)) {
          db.createObjectStore(COLLECTIONS_STORE, { keyPath: 'collectionName' });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

/**
 * Lee todas las colecciones cacheadas y el manifiesto de versión local desde IndexedDB.
 * Devuelve `null` si IndexedDB no está disponible o ocurre un error.
 */
export async function readCachedDiarySnapshot() {
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([COLLECTIONS_STORE, META_STORE], 'readonly');
      const colStore = tx.objectStore(COLLECTIONS_STORE);
      const metaStore = tx.objectStore(META_STORE);

      const allColsReq = colStore.getAll();
      const syncReq = metaStore.get(SYNC_META_KEY);

      tx.oncomplete = () => {
        const collections = {};
        const rows = Array.isArray(allColsReq.result) ? allColsReq.result : [];
        for (const row of rows) {
          if (row && row.collectionName) {
            collections[row.collectionName] = {
              revision: Number(row.revision) || 0,
              docs: row.docs && typeof row.docs === 'object' ? row.docs : {}
            };
          }
        }
        const syncRecord = syncReq.result;
        resolve({
          collections,
          syncMeta: syncRecord && syncRecord.value ? syncRecord.value : null
        });
      };
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Escribe de forma atómica únicamente las colecciones modificadas y el manifiesto actualizado en IndexedDB.
 */
export async function writeCachedDiaryCollections(entries = [], syncMeta = null) {
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([COLLECTIONS_STORE, META_STORE], 'readwrite');
      const colStore = tx.objectStore(COLLECTIONS_STORE);
      const metaStore = tx.objectStore(META_STORE);

      for (const entry of entries) {
        if (!entry || !entry.collectionName) continue;
        colStore.put({
          collectionName: String(entry.collectionName),
          revision: Number(entry.revision) || 0,
          docs: entry.docs && typeof entry.docs === 'object' ? entry.docs : {}
        });
      }

      if (syncMeta) {
        metaStore.put({
          key: SYNC_META_KEY,
          value: syncMeta
        });
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Limpia por completo los datos cacheados del diario (ej. al cerrar sesión). */
export async function clearDiaryLocalCache() {
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([COLLECTIONS_STORE, META_STORE], 'readwrite');
      tx.objectStore(COLLECTIONS_STORE).clear();
      tx.objectStore(META_STORE).delete(SYNC_META_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readCachedMeta(key) {
  const db = await openCacheDb();
  if (!db || !key) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([META_STORE], 'readonly');
      const req = tx.objectStore(META_STORE).get(String(key));
      tx.oncomplete = () => resolve(req.result ? req.result.value ?? null : null);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCachedMeta(key, value) {
  const db = await openCacheDb();
  if (!db || !key) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([META_STORE], 'readwrite');
      tx.objectStore(META_STORE).put({ key: String(key), value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
