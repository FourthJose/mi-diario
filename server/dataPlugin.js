import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CATEGORIES_DIR = path.join(DATA_DIR, 'categories');
const LEGACY_DATA_FILE = path.join(DATA_DIR, 'happiness-data.json');

const DATA_FILES = {
  happiness: path.join(DATA_DIR, 'happiness.json'),
  characters: path.join(DATA_DIR, 'characters.json'),
  goals: path.join(DATA_DIR, 'goals.json'),
  eventCategories: path.join(CATEGORIES_DIR, 'events.json'),
  characterFranchises: path.join(CATEGORIES_DIR, 'characters.json'),
  goalCategories: path.join(CATEGORIES_DIR, 'goals.json')
};

const DEFAULT_PAYLOADS = {
  happiness: { ratings: [], events: [] },
  characters: { characters: [] },
  goals: { goals: [] },
  eventCategories: { categories: [] },
  characterFranchises: { franchiseLogos: [] },
  goalCategories: { goalCategories: [] }
};

let writeQueue = Promise.resolve();

function enqueueWrite(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}
const UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads');

const MAX_BODY_BYTES = 25 * 1024 * 1024;

const MIME_TO_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif'
};

const EXT_TO_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif'
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('El cuerpo excede el límite de 25 MB'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'imagen'), path.extname(String(name || '')));
  const clean = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'imagen';
}

function compareYearMonth(a, b) {
  return String(a || '').localeCompare(String(b || ''));
}

async function fileExists(filePath) {
  try {
    await fs.promises.access(filePath, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function writeJsonAtomic(filePath, payload) {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fs.promises.writeFile(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    await fs.promises.rename(tmpPath, filePath);
  } catch (err) {
    await fs.promises.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.promises.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return fallback;
    }
    throw err;
  }
}

function extractArray(parsed, key, fallback = []) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed[key])) return parsed[key];
  return fallback;
}

async function ensureDataFiles() {
  const hasHappiness = await fileExists(DATA_FILES.happiness);
  if (!hasHappiness && (await fileExists(LEGACY_DATA_FILE))) {
    const legacy = await readJsonFile(LEGACY_DATA_FILE, {});
    await enqueueWrite(async () => {
      await Promise.all([
        writeJsonAtomic(DATA_FILES.happiness, {
          ratings: Array.isArray(legacy.ratings) ? legacy.ratings : [],
          events: Array.isArray(legacy.events) ? legacy.events : []
        }),
        writeJsonAtomic(DATA_FILES.characters, {
          characters: Array.isArray(legacy.characters) ? legacy.characters : []
        }),
        writeJsonAtomic(DATA_FILES.goals, {
          goals: Array.isArray(legacy.goals) ? legacy.goals : []
        }),
        writeJsonAtomic(DATA_FILES.eventCategories, {
          categories: Array.isArray(legacy.categories) ? legacy.categories : []
        }),
        writeJsonAtomic(DATA_FILES.characterFranchises, {
          franchiseLogos: Array.isArray(legacy.franchiseLogos) ? legacy.franchiseLogos : []
        }),
        writeJsonAtomic(DATA_FILES.goalCategories, {
          goalCategories: Array.isArray(legacy.goalCategories) ? legacy.goalCategories : []
        })
      ]);
    });
    return;
  }

  const missingEntries = [];
  for (const [key, filePath] of Object.entries(DATA_FILES)) {
    if (!(await fileExists(filePath))) {
      missingEntries.push([filePath, DEFAULT_PAYLOADS[key]]);
    }
  }
  if (missingEntries.length > 0) {
    await enqueueWrite(async () => {
      for (const [filePath, defaultPayload] of missingEntries) {
        if (!(await fileExists(filePath))) {
          await writeJsonAtomic(filePath, defaultPayload);
        }
      }
    });
  }
}

function attachMiddleware(middlewares) {
  middlewares.use(async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];

    if (urlPath === '/api/data' && req.method === 'GET') {
      try {
        await ensureDataFiles();
        const [
          happinessJson,
          charactersJson,
          goalsJson,
          eventCategoriesJson,
          characterFranchisesJson,
          goalCategoriesJson
        ] = await Promise.all([
          readJsonFile(DATA_FILES.happiness, DEFAULT_PAYLOADS.happiness),
          readJsonFile(DATA_FILES.characters, DEFAULT_PAYLOADS.characters),
          readJsonFile(DATA_FILES.goals, DEFAULT_PAYLOADS.goals),
          readJsonFile(DATA_FILES.eventCategories, DEFAULT_PAYLOADS.eventCategories),
          readJsonFile(DATA_FILES.characterFranchises, DEFAULT_PAYLOADS.characterFranchises),
          readJsonFile(DATA_FILES.goalCategories, DEFAULT_PAYLOADS.goalCategories)
        ]);

        const eventCategories = extractArray(eventCategoriesJson, 'categories', null);
        const goalCategories = extractArray(goalCategoriesJson, 'goalCategories', null);

        sendJson(res, 200, {
          categories: eventCategories && eventCategories.length > 0 ? eventCategories : null,
          goalCategories: goalCategories && goalCategories.length > 0 ? goalCategories : null,
          ratings: extractArray(happinessJson, 'ratings', []),
          events: extractArray(happinessJson, 'events', []),
          goals: extractArray(goalsJson, 'goals', []),
          characters: extractArray(charactersJson, 'characters', []),
          franchiseLogos: extractArray(characterFranchisesJson, 'franchiseLogos', [])
        });
      } catch (err) {
        sendJson(res, 500, { error: err.message || 'No se pudieron leer los archivos JSON' });
      }
      return;
    }

    if (urlPath === '/api/data' && req.method === 'PUT') {
      try {
        const body = await readJsonBody(req);
        if (!Array.isArray(body.ratings) || !Array.isArray(body.events)) {
          sendJson(res, 400, { error: 'ratings y events deben ser arreglos' });
          return;
        }
        const sortedRatings = [...body.ratings].sort((a, b) => compareYearMonth(a.date, b.date));

        await enqueueWrite(async () => {
          const writes = [
            writeJsonAtomic(DATA_FILES.happiness, {
              ratings: sortedRatings,
              events: body.events
            }),
            writeJsonAtomic(DATA_FILES.characters, {
              characters: Array.isArray(body.characters) ? body.characters : []
            }),
            writeJsonAtomic(DATA_FILES.goals, {
              goals: Array.isArray(body.goals) ? body.goals : []
            }),
            writeJsonAtomic(DATA_FILES.characterFranchises, {
              franchiseLogos: Array.isArray(body.franchiseLogos) ? body.franchiseLogos : []
            })
          ];

          if (Array.isArray(body.categories)) {
            writes.push(
              writeJsonAtomic(DATA_FILES.eventCategories, {
                categories: body.categories
              })
            );
          }

          if (Array.isArray(body.goalCategories)) {
            writes.push(
              writeJsonAtomic(DATA_FILES.goalCategories, {
                goalCategories: body.goalCategories
              })
            );
          }

          await Promise.all(writes);
        });

        sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
      } catch (err) {
        sendJson(res, 500, { error: err.message || 'No se pudieron guardar los archivos JSON' });
      }
      return;
    }

    if (urlPath === '/api/upload' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const { filename, dataUrl } = body || {};
        if (typeof dataUrl !== 'string') {
          sendJson(res, 400, { error: 'dataUrl requerido' });
          return;
        }
        const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (!match) {
          sendJson(res, 400, { error: 'Formato de imagen inválido' });
          return;
        }
        const mime = match[1].toLowerCase();
        const ext = MIME_TO_EXT[mime];
        if (!ext) {
          sendJson(res, 400, { error: `Tipo de imagen no soportado: ${mime}` });
          return;
        }

        const buffer = Buffer.from(match[2], 'base64');
        await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
        const safeName = sanitizeFilename(filename);
        const randomHex = crypto.randomBytes(4).toString('hex');
        const finalName = `${Date.now()}-${randomHex}-${safeName}.${ext}`;
        const destPath = path.join(UPLOADS_DIR, finalName);

        await fs.promises.writeFile(destPath, buffer);
        sendJson(res, 200, { url: `/uploads/${finalName}` });
      } catch (err) {
        sendJson(res, 500, { error: err.message || 'Error al subir imagen' });
      }
      return;
    }

    if (urlPath.startsWith('/uploads/') && req.method === 'GET') {
      try {
        const fileName = path.basename(decodeURIComponent(urlPath.slice('/uploads/'.length)));
        const filePath = path.resolve(UPLOADS_DIR, fileName);
        if (!filePath.startsWith(UPLOADS_DIR + path.sep)) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        const stat = await fs.promises.stat(filePath);
        if (!stat.isFile()) {
          next();
          return;
        }
        const ext = path.extname(fileName).toLowerCase();
        res.statusCode = 200;
        res.setHeader('Content-Type', EXT_TO_MIME[ext] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        fs.createReadStream(filePath).pipe(res);
      } catch {
        next();
      }
      return;
    }

    if (urlPath === '/api/image-proxy' && req.method === 'GET') {
      try {
        const reqUrl = new URL(req.url || '', 'http://localhost');
        const target = reqUrl.searchParams.get('url');
        if (!target) {
          sendJson(res, 400, { error: 'Parámetro url requerido' });
          return;
        }
        let parsedTarget;
        try {
          parsedTarget = new URL(target);
        } catch {
          sendJson(res, 400, { error: 'URL inválida' });
          return;
        }
        if (parsedTarget.protocol !== 'http:' && parsedTarget.protocol !== 'https:') {
          sendJson(res, 400, { error: 'Solo se permiten URLs http o https' });
          return;
        }

        const upstream = await fetch(parsedTarget.toString());
        if (!upstream.ok) {
          sendJson(res, 502, { error: `No se pudo descargar la imagen (${upstream.status})` });
          return;
        }
        const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
        if (!contentType.startsWith('image/')) {
          sendJson(res, 400, { error: 'La URL no apunta a una imagen válida' });
          return;
        }
        const arrBuf = await upstream.arrayBuffer();
        const maxProxyBytes = 15 * 1024 * 1024;
        if (arrBuf.byteLength > maxProxyBytes) {
          sendJson(res, 413, { error: 'La imagen excede el límite de 15 MB' });
          return;
        }

        res.statusCode = 200;
        res.setHeader('Content-Type', contentType.split(';')[0]);
        res.setHeader('Cache-Control', 'no-store');
        res.end(Buffer.from(arrBuf));
      } catch (err) {
        sendJson(res, 500, { error: err.message || 'Error al obtener la imagen externa' });
      }
      return;
    }

    next();
  });
}

export function happinessDataPlugin() {
  return {
    name: 'happiness-data-plugin',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    }
  };
}
