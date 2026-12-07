import { Capacitor } from '@capacitor/core';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import pkg from '../../package.json';
import { db } from './firebase';

export const APP_VERSION = pkg.version || '2.2.3';

export const DEFAULT_ANDROID_APK_URL =
  (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_ANDROID_APK_URL
    ? String(import.meta.env.VITE_ANDROID_APK_URL).trim()
    : '') ||
  'https://github.com/FourthJose/mi-diario/releases/download/android-latest/Mi-Diario.apk';

/** Indica si la aplicación se está ejecutando dentro del contenedor nativo Capacitor en Android. */
export function isNativeAndroidApp() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/** Compara dos versiones semver (a > b => 1, a < b => -1, iguales => 0). */
export function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '0.0.0')
      .replace(/^v/i, '')
      .split('.')
      .slice(0, 3)
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff > 0) return 1;
    if (diff < 0) return -1;
  }
  return 0;
}

/**
 * Obtiene los metadatos de la última versión disponible del APK Android
 * desde Firestore (`appMeta/android`), con respaldo opcional local `/downloads/android-release.json`.
 */
export async function fetchAndroidReleaseMeta() {
  const base = {
    version: APP_VERSION,
    apkUrl: DEFAULT_ANDROID_APK_URL,
    releaseNotes: '',
    updatedAt: '',
    source: 'default'
  };

  let resolved = { ...base };

  try {
    const snap = await getDoc(doc(db, 'appMeta', 'android'));
    if (snap.exists()) {
      const data = snap.data() || {};
      resolved = {
        version: String(data.version || base.version).trim() || base.version,
        apkUrl: String(data.apkUrl || base.apkUrl).trim() || base.apkUrl,
        releaseNotes: typeof data.releaseNotes === 'string' ? data.releaseNotes.trim() : '',
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
        source: 'firestore'
      };
      if (data.apkUrl) {
        return resolved;
      }
    }
  } catch {
    // Si Firestore no tiene el doc aún o está offline, seguir con respaldo local/default
  }

  try {
    if (typeof fetch === 'function') {
      const res = await fetch('/downloads/android-release.json', { cache: 'no-cache' });
      if (res.ok) {
        const json = await res.json();
        if (json?.apkUrl) {
          resolved = {
            version: String(json.version || resolved.version).trim() || resolved.version,
            apkUrl: String(json.apkUrl).trim(),
            releaseNotes:
              typeof json.releaseNotes === 'string'
                ? json.releaseNotes.trim()
                : resolved.releaseNotes,
            updatedAt: typeof json.updatedAt === 'string' ? json.updatedAt : resolved.updatedAt,
            source: 'local-json'
          };
        }
      }
    }
  } catch {
    // Ignorar si no existe el manifiesto local
  }

  return resolved;
}

/** Guarda la configuración de versión y enlace de descarga del APK Android en Firestore (solo Owner). */
export async function saveAndroidReleaseMeta({ version, apkUrl, releaseNotes = '' }) {
  const cleanUrl = String(apkUrl || '').trim();
  const validUrl =
    cleanUrl.startsWith('https://') ||
    cleanUrl.startsWith('http://') ||
    cleanUrl.startsWith('/');
  if (!validUrl) {
    throw new Error('La URL del APK debe comenzar por https://, http:// o /');
  }

  const cleanVersion = String(version || APP_VERSION).trim().replace(/^v/i, '') || APP_VERSION;
  const cleanNotes = String(releaseNotes || '').trim();
  const updatedAt = new Date().toISOString();

  await setDoc(
    doc(db, 'appMeta', 'android'),
    {
      version: cleanVersion,
      apkUrl: cleanUrl,
      releaseNotes: cleanNotes,
      updatedAt
    },
    { merge: true }
  );

  return {
    version: cleanVersion,
    apkUrl: cleanUrl,
    releaseNotes: cleanNotes,
    updatedAt,
    source: 'firestore'
  };
}
