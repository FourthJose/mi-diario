export function resolveCropSourceUrl(src) {
  const raw = String(src || '').trim();
  if (!raw) return '';
  if (
    raw.startsWith('blob:') ||
    raw.startsWith('data:') ||
    raw.startsWith('/')
  ) {
    return raw;
  }
  if (/^https?:\/\//i.test(raw)) {
    try {
      if (typeof window !== 'undefined') {
        const parsed = new URL(raw, window.location.href);
        if (parsed.origin === window.location.origin) {
          return raw;
        }
      }
      return `/api/image-proxy?url=${encodeURIComponent(raw)}`;
    } catch {
      return raw;
    }
  }
  return raw;
}

function buildOutputFilename(fileName, mimeType) {
  const base = String(fileName || 'imagen')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'imagen';
  const ext = mimeType === 'image/png' ? 'png' : 'jpg';
  return `${base}-recorte.${ext}`;
}

export function cropImageToFile({ imageEl, crop, fileName, preserveAlpha = false }) {
  return new Promise((resolve, reject) => {
    if (!imageEl || !imageEl.naturalWidth || !imageEl.naturalHeight) {
      reject(new Error('La imagen aún no ha terminado de cargar.'));
      return;
    }

    const natW = imageEl.naturalWidth;
    const natH = imageEl.naturalHeight;

    const sx = Math.max(0, Math.min(natW - 1, Math.round(crop.x * natW)));
    const sy = Math.max(0, Math.min(natH - 1, Math.round(crop.y * natH)));
    const sw = Math.max(1, Math.min(natW - sx, Math.round(crop.w * natW)));
    const sh = Math.max(1, Math.min(natH - sy, Math.round(crop.h * natH)));

    const maxSide = 2400;
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const outW = Math.max(1, Math.round(sw * scale));
    const outH = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('No se pudo inicializar el lienzo de recorte.'));
      return;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imageEl, sx, sy, sw, sh, 0, 0, outW, outH);

    const hasAlphaExt = /\.(png|webp|gif|avif|svg)(\?|$)/i.test(String(fileName || '')) ||
      String(imageEl.src || '').startsWith('data:image/png') ||
      String(imageEl.src || '').startsWith('data:image/webp');
    const mimeType = preserveAlpha || hasAlphaExt ? 'image/png' : 'image/jpeg';
    const quality = mimeType === 'image/jpeg' ? 0.92 : undefined;

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo exportar la imagen recortada.'));
          return;
        }
        const outFile = new File([blob], buildOutputFilename(fileName, mimeType), {
          type: mimeType
        });
        resolve(outFile);
      },
      mimeType,
      quality
    );
  });
}
