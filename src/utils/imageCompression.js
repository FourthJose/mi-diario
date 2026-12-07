import {
  MEDIA_REF_PREFIX,
  computeTargetDimensions,
  getCompressionProfile
} from './imageCompressionConfig.js';
import { resolveCropSourceUrl } from './cropImage.js';

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen comprimida.'));
    reader.readAsDataURL(blob);
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`No se pudo codificar la imagen en formato ${mimeType}.`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function loadImageElement(src, { crossOrigin } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen.'));
    img.src = src;
  });
}

async function computeSha256Hex(arrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function renderToCanvas(imageEl, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de compresión.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imageEl, 0, 0, width, height);
  return canvas;
}

/**
 * Comprime cualquier Blob o File de imagen a WebP usando el perfil adaptativo compartido.
 * Devuelve metadatos listos para guardar en Firestore (`media/{mediaId}`).
 */
export async function compressImageBlob(blobOrFile, kind = 'occurrence') {
  if (!blobOrFile) {
    throw new Error('Archivo de imagen inválido.');
  }

  const objectUrl = URL.createObjectURL(blobOrFile);
  try {
    const imageEl = await loadImageElement(objectUrl);
    const srcW = imageEl.naturalWidth || 1;
    const srcH = imageEl.naturalHeight || 1;
    const profile = getCompressionProfile(kind);
    let { width, height } = computeTargetDimensions(srcW, srcH, profile.maxWidth, profile.maxHeight);

    let quality = profile.initialQuality;
    let canvas = renderToCanvas(imageEl, width, height);
    let bestBlob = await canvasToBlob(canvas, 'image/webp', quality);

    while (bestBlob.size > profile.targetMaxBytes && quality > profile.minQuality + 1e-6) {
      quality = Math.max(
        profile.minQuality,
        Number((quality - profile.qualityStep).toFixed(2))
      );
      bestBlob = await canvasToBlob(canvas, 'image/webp', quality);
    }

    let downscales = 0;
    while (bestBlob.size > profile.hardMaxBytes && downscales < 3) {
      downscales += 1;
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
      canvas = renderToCanvas(imageEl, width, height);
      bestBlob = await canvasToBlob(canvas, 'image/webp', profile.minQuality);
      quality = profile.minQuality;
    }

    const buffer = await bestBlob.arrayBuffer();
    const hashHex = await computeSha256Hex(buffer);
    const mediaId = `med-${hashHex.slice(0, 16)}`;
    const dataUrl = await blobToDataUrl(bestBlob);

    return {
      mediaId,
      mediaRef: `${MEDIA_REF_PREFIX}${mediaId}`,
      mimeType: 'image/webp',
      dataUrl,
      blob: bestBlob,
      width,
      height,
      originalBytes: blobOrFile.size || buffer.byteLength,
      compressedBytes: bestBlob.size,
      quality
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function fetchImageBlob(url) {
  const candidates = [];
  const raw = String(url || '').trim();
  if (!raw) throw new Error('URL vacía');

  if (raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('/')) {
    candidates.push(raw);
  } else {
    candidates.push(raw);
    const proxied = resolveCropSourceUrl(raw);
    if (proxied && proxied !== raw) {
      candidates.push(proxied);
    }
  }

  let lastError = null;
  for (const target of candidates) {
    try {
      const res = await fetch(target);
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        lastError = new Error('Imagen vacía');
        continue;
      }
      if (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') {
        lastError = new Error(`Tipo no válido: ${blob.type}`);
        continue;
      }
      return blob;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('No se pudo descargar la imagen');
}

/** Descarga una imagen desde URL (o data URL) y la comprime a WebP con el algoritmo unificado. */
export async function fetchAndCompressImageUrl(url, kind = 'occurrence') {
  const blob = await fetchImageBlob(url);
  return compressImageBlob(blob, kind);
}

function sanitizeDownloadFilename(name) {
  const clean = String(name || 'imagen')
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${clean || 'imagen'}.png`;
}

/**
 * Convierte cualquier imagen mostrada (WebP, URL o data URL) a PNG al vuelo en el navegador y la descarga.
 */
export async function downloadImageAsPng(src, fileName = 'imagen') {
  const raw = String(src || '').trim();
  if (!raw) return;

  let objectUrl = null;
  try {
    let imageEl;
    if (raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('/')) {
      imageEl = await loadImageElement(raw);
    } else {
      try {
        imageEl = await loadImageElement(raw, { crossOrigin: 'anonymous' });
      } catch {
        const blob = await fetchImageBlob(raw);
        objectUrl = URL.createObjectURL(blob);
        imageEl = await loadImageElement(objectUrl);
      }
    }

    const w = imageEl.naturalWidth || 1;
    const h = imageEl.naturalHeight || 1;
    const canvas = renderToCanvas(imageEl, w, h);
    const pngBlob = await canvasToBlob(canvas, 'image/png');
    const downloadUrl = URL.createObjectURL(pngBlob);

    try {
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = sanitizeDownloadFilename(fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);
    }
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
