import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'happiness-data.json');
const TEMP_FILE = path.resolve(process.cwd(), 'data', 'happiness-data.json.tmp');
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

async function ensureDataFile() {
  try {
    await fs.promises.access(DATA_FILE, fs.constants.F_OK);
  } catch {
    await fs.promises.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.promises.writeFile(
      DATA_FILE,
      JSON.stringify({ ratings: [], events: [] }, null, 2) + '\n',
      'utf8'
    );
  }
}

function attachMiddleware(middlewares) {
  middlewares.use(async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];

    if (urlPath === '/api/data' && req.method === 'GET') {
      try {
        await ensureDataFile();
        const raw = await fs.promises.readFile(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        sendJson(res, 200, {
          categories: Array.isArray(parsed.categories) ? parsed.categories : null,
          ratings: Array.isArray(parsed.ratings) ? parsed.ratings : [],
          events: Array.isArray(parsed.events) ? parsed.events : [],
          characters: Array.isArray(parsed.characters) ? parsed.characters : [],
          franchiseLogos: Array.isArray(parsed.franchiseLogos) ? parsed.franchiseLogos : []
        });
      } catch (err) {
        sendJson(res, 500, { error: err.message || 'No se pudo leer el archivo JSON' });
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
        const normalized = {
          ...(Array.isArray(body.categories) ? { categories: body.categories } : {}),
          ratings: sortedRatings,
          events: body.events,
          characters: Array.isArray(body.characters) ? body.characters : [],
          franchiseLogos: Array.isArray(body.franchiseLogos) ? body.franchiseLogos : []
        };

        await fs.promises.mkdir(path.dirname(DATA_FILE), { recursive: true });
        await fs.promises.writeFile(TEMP_FILE, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
        await fs.promises.rename(TEMP_FILE, DATA_FILE);

        sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
      } catch (err) {
        sendJson(res, 500, { error: err.message || 'No se pudo guardar el archivo JSON' });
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
