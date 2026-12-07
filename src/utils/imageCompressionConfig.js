export const MEDIA_REF_PREFIX = 'media://';

export const IMAGE_COMPRESSION_PROFILES = {
  photo: {
    maxWidth: 900,
    maxHeight: 1200,
    initialQuality: 0.82,
    minQuality: 0.55,
    qualityStep: 0.06,
    targetMaxBytes: 180 * 1024,
    hardMaxBytes: 550 * 1024
  },
  logo: {
    maxWidth: 640,
    maxHeight: 320,
    initialQuality: 0.88,
    minQuality: 0.62,
    qualityStep: 0.06,
    targetMaxBytes: 90 * 1024,
    hardMaxBytes: 350 * 1024
  },
  occurrence: {
    maxWidth: 1440,
    maxHeight: 1440,
    initialQuality: 0.82,
    minQuality: 0.55,
    qualityStep: 0.06,
    targetMaxBytes: 280 * 1024,
    hardMaxBytes: 600 * 1024
  },
  avatar: {
    maxWidth: 256,
    maxHeight: 256,
    initialQuality: 0.82,
    minQuality: 0.58,
    qualityStep: 0.06,
    targetMaxBytes: 45 * 1024,
    hardMaxBytes: 120 * 1024
  }
};

/** Devuelve el perfil de compresión WebP según el tipo de imagen ('photo' | 'logo' | 'occurrence' | 'avatar'). */
export function getCompressionProfile(kind = 'occurrence') {
  return IMAGE_COMPRESSION_PROFILES[kind] || IMAGE_COMPRESSION_PROFILES.occurrence;
}

/** Calcula las dimensiones destino manteniendo la proporción y sin ampliar la imagen original. */
export function computeTargetDimensions(srcW, srcH, maxW, maxH) {
  const safeW = Math.max(1, Number(srcW) || 1);
  const safeH = Math.max(1, Number(srcH) || 1);
  const scale = Math.min(1, maxW / safeW, maxH / safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale))
  };
}
