import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';

const readNodeEnv = (key) =>
  typeof globalThis.process !== 'undefined' && globalThis.process?.env
    ? globalThis.process.env[key]
    : undefined;

const resolveEnv = (viteValue, key) => viteValue || readNodeEnv(key);

export const firebaseConfig = {
  apiKey: resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_FIREBASE_API_KEY : undefined,
    'VITE_FIREBASE_API_KEY'
  ),
  authDomain: resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_FIREBASE_AUTH_DOMAIN : undefined,
    'VITE_FIREBASE_AUTH_DOMAIN'
  ),
  projectId: resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_FIREBASE_PROJECT_ID : undefined,
    'VITE_FIREBASE_PROJECT_ID'
  ),
  storageBucket: resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_FIREBASE_STORAGE_BUCKET : undefined,
    'VITE_FIREBASE_STORAGE_BUCKET'
  ),
  messagingSenderId: resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID : undefined,
    'VITE_FIREBASE_MESSAGING_SENDER_ID'
  ),
  appId: resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_FIREBASE_APP_ID : undefined,
    'VITE_FIREBASE_APP_ID'
  ),
  measurementId: resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_FIREBASE_MEASUREMENT_ID : undefined,
    'VITE_FIREBASE_MEASUREMENT_ID'
  )
};

export const OWNER_EMAIL = (
  resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_OWNER_EMAIL : undefined,
    'VITE_OWNER_EMAIL'
  ) || 'josedavidcuartasyepes@gmail.com'
)
  .trim()
  .toLowerCase();

export const GOOGLE_WEB_CLIENT_ID = String(
  resolveEnv(
    typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID : undefined,
    'VITE_GOOGLE_WEB_CLIENT_ID'
  ) || ''
).trim();

const REQUIRED_KEYS = ['apiKey', 'projectId', 'appId'];
const missingKeys = REQUIRED_KEYS.filter((key) => !firebaseConfig[key]);
if (missingKeys.length > 0) {
  throw new Error(
    `Faltan variables de entorno de Firebase (${missingKeys.join(', ')}). Revisa tu archivo .env.local.`
  );
}

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
function createFirestoreInstance(firebaseApp) {
  try {
    return initializeFirestore(firebaseApp, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    });
  } catch {
    try {
      return initializeFirestore(firebaseApp, {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager()
        })
      });
    } catch {
      return getFirestore(firebaseApp);
    }
  }
}

export const db = createFirestoreInstance(app);
export const storage = getStorage(app);

let analyticsInstance = null;

export const analyticsReady =
  typeof window !== 'undefined'
    ? isAnalyticsSupported()
        .then((supported) => {
          if (supported) {
            analyticsInstance = getAnalytics(app);
          }
          return analyticsInstance;
        })
        .catch(() => null)
    : Promise.resolve(null);

/** Devuelve la instancia de Firebase Analytics cuando está inicializada en el navegador. */
export function getFirebaseAnalytics() {
  return analyticsInstance;
}
