function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function attachMiddleware(middlewares) {
  middlewares.use(async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];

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

        const upstream = await fetch(parsedTarget.toString(), {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
          },
          redirect: 'follow'
        });
        if (!upstream.ok) {
          sendJson(res, 502, { error: `No se pudo descargar la imagen (${upstream.status})` });
          return;
        }
        const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
        if (!contentType.startsWith('image/') && contentType !== 'application/octet-stream') {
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
        res.setHeader('Content-Type', contentType.split(';')[0] || 'image/webp');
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
