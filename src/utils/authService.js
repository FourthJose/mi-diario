import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { isNativeAndroidApp } from './androidApp.js';
import { auth, db, GOOGLE_WEB_CLIENT_ID, googleProvider, OWNER_EMAIL } from './firebase.js';
import { compressImageBlob } from './imageCompression.js';

const NativeGoogleAuth = registerPlugin('NativeGoogleAuth');

export const USERNAME_COOLDOWN_DAYS = 15;
export const USERNAME_COOLDOWN_MS = USERNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export const DEVICE_LIMITS = {
  owner: Infinity,
  admin: 5,
  user: 4
};

const DEVICE_STORAGE_KEY = 'mi_diario_device_id_v1';
const SESSION_TOUCH_INTERVAL_MS = 24 * 60 * 60 * 1000;

let fallbackMemoryDeviceId = '';
let queuedPreferredUsername = '';
const inFlightSyncByUid = new Map();

/** Devuelve el límite máximo de dispositivos permitidos según el rol. */
export function getDeviceLimitForRole(role) {
  if (role === 'owner') return Infinity;
  if (role === 'admin') return DEVICE_LIMITS.admin;
  return DEVICE_LIMITS.user;
}

/** Calcula una etiqueta legible navegador/SO para identificar el dispositivo actual. */
export function getCurrentDeviceLabel() {
  if (typeof navigator === 'undefined') return 'Dispositivo desconocido';
  const ua = navigator.userAgent || '';
  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Web';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} · ${os}`;
}

/** Obtiene o genera de forma persistente el identificador único de este dispositivo/navegador. */
export function getOrCreateDeviceId() {
  try {
    if (typeof localStorage !== 'undefined') {
      let existing = localStorage.getItem(DEVICE_STORAGE_KEY);
      if (!existing) {
        existing =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? `dev-${crypto.randomUUID()}`
            : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem(DEVICE_STORAGE_KEY, existing);
      }
      return existing;
    }
  } catch {
    // Usar respaldo en memoria si localStorage no está disponible
  }
  if (!fallbackMemoryDeviceId) {
    fallbackMemoryDeviceId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
  return fallbackMemoryDeviceId;
}

/** Valida y normaliza un nombre de usuario (3-24 caracteres alfanuméricos, ".", "_" o "-"). */
export function validateUsername(raw) {
  const cleaned = String(raw || '').trim().replace(/^@+/, '');
  if (cleaned.length < 3 || cleaned.length > 24) {
    return {
      valid: false,
      username: cleaned,
      usernameLower: cleaned.toLowerCase(),
      error: 'El usuario debe tener entre 3 y 24 caracteres.'
    };
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(cleaned)) {
    return {
      valid: false,
      username: cleaned,
      usernameLower: cleaned.toLowerCase(),
      error: 'Solo se permiten letras, números, puntos (.), guiones (-) y guiones bajos (_).'
    };
  }
  return {
    valid: true,
    username: cleaned,
    usernameLower: cleaned.toLowerCase(),
    error: ''
  };
}

/** Comprueba de forma segura si un Firebase User corresponde a la cuenta del Owner verificada. */
export function isOwnerAccount(firebaseUser) {
  if (!firebaseUser || !firebaseUser.email) return false;
  return (
    firebaseUser.email.trim().toLowerCase() === OWNER_EMAIL &&
    firebaseUser.emailVerified === true
  );
}

/** Indica si el actor puede gestionar la jerarquía de un administrador objetivo. */
export function canActorManageTargetAdmin(actor, target) {
  if (!actor || !target || target.role !== 'admin') return false;
  if (actor.role === 'owner') return true;
  if (actor.role === 'admin') {
    const actorH = Number(actor.hierarchy);
    const targetH = Number(target.hierarchy);
    return Number.isFinite(actorH) && Number.isFinite(targetH) && targetH > actorH;
  }
  return false;
}

/** Indica si el actor puede activar o revocar el permiso de edición del diario en otro usuario. */
export function canActorToggleEditDiary(actor, target) {
  if (!actor || !target || target.role === 'owner') return false;
  if (actor.uid === target.uid && actor.role !== 'owner') return false;
  if (actor.role === 'owner') return true;
  if (actor.role === 'admin' && actor.canEditDiary === true && actor.canGrantEditDiary === true) {
    if (target.role === 'user') return true;
    if (target.role === 'admin') {
      return Number(target.hierarchy) > Number(actor.hierarchy);
    }
  }
  return false;
}

/** Indica si el actor puede activar o revocar el permiso de exportar el diario a PDF en otro usuario/admin. */
export function canActorToggleExportPdf(actor, target) {
  if (!actor || !target || target.role === 'owner') return false;
  if (actor.uid === target.uid && actor.role !== 'owner') return false;
  if (actor.role === 'owner') return true;
  if (actor.role === 'admin' && actor.canExportPdf === true) {
    if (target.role === 'user') return true;
    if (target.role === 'admin') {
      return Number(target.hierarchy) > Number(actor.hierarchy);
    }
  }
  return false;
}

/** Calcula si el usuario normal tiene cooldown activo de 15 días para cambiar username. */
export function getUsernameCooldownInfo(profile, nowMs = Date.now()) {
  if (!profile || profile.role === 'owner' || profile.role === 'admin') {
    return { active: false, remainingMs: 0, remainingDays: 0 };
  }
  const last = Number(profile.lastUsernameChangeAt);
  if (!Number.isFinite(last) || last <= 0) {
    return { active: false, remainingMs: 0, remainingDays: 0 };
  }
  const elapsed = nowMs - last;
  if (elapsed >= USERNAME_COOLDOWN_MS) {
    return { active: false, remainingMs: 0, remainingDays: 0 };
  }
  const remainingMs = USERNAME_COOLDOWN_MS - elapsed;
  return {
    active: true,
    remainingMs,
    remainingDays: Math.ceil(remainingMs / (24 * 60 * 60 * 1000))
  };
}

/** Traduce errores técnicos de Firebase Auth a mensajes claros en español. */
export function translateAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/invalid-email':
      return 'El formato del correo electrónico no es válido.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo electrónico.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Espera un momento antes de volver a intentar.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de inicio de sesión con Google.';
    case 'auth/cancelled-popup-request':
    case 'AUTH_CANCELLED':
      return 'Se canceló la solicitud de inicio de sesión.';
    case 'auth/native-google-not-configured':
      return 'Falta configurar el ID de cliente web de Google (VITE_GOOGLE_WEB_CLIENT_ID) para Android.';
    case 'auth/missing-id-token':
      return 'Google no entregó un token válido para completar el acceso.';
    case 'auth/account-exists-with-different-credential':
      return 'Ya existe una cuenta con ese correo usando otro método de acceso.';
    default:
      return err?.message || 'Ocurrió un error al autenticar la cuenta.';
  }
}

function buildSanitizedBaseUsername(raw, fallback = 'usuario') {
  const cleaned = String(raw || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '')
    .slice(0, 20);
  if (cleaned.length >= 3) return cleaned;
  return `${cleaned || fallback}`.padEnd(3, '0').slice(0, 20);
}

function buildSuffixedUsername(baseName, n) {
  const suffix = `_${n}`;
  const trimmedBase = baseName.slice(0, Math.max(1, 24 - suffix.length));
  return `${trimmedBase}${suffix}`;
}

function makeDeviceRecord(deviceId, label) {
  const now = Date.now();
  return {
    deviceId,
    label,
    createdAt: now,
    lastSeenAt: now
  };
}

function getAuthProviderName(firebaseUser) {
  const providers = firebaseUser?.providerData || [];
  if (providers.some((p) => p?.providerId === 'google.com')) return 'google';
  return 'password';
}

function mergeSessionEntry(sessions, deviceId, label) {
  const list = Array.isArray(sessions) ? sessions.map((s) => ({ ...s })) : [];
  const idx = list.findIndex((s) => s.deviceId === deviceId);
  const now = Date.now();
  if (idx >= 0) {
    const prevSeen = Number(list[idx].lastSeenAt) || 0;
    const needsTouch = now - prevSeen > SESSION_TOUCH_INTERVAL_MS || list[idx].label !== label;
    if (needsTouch) {
      list[idx] = { ...list[idx], label, lastSeenAt: now };
    }
    return { sessions: list, changed: needsTouch };
  }
  list.push(makeDeviceRecord(deviceId, label));
  return { sessions: list, changed: true };
}

async function ensureOwnerProfile(firebaseUser, deviceId, deviceLabel) {
  const uid = firebaseUser.uid;
  const userRef = doc(db, 'users', uid);
  const email = (firebaseUser.email || OWNER_EMAIL).trim().toLowerCase();
  const provider = getAuthProviderName(firebaseUser);

  // Vía rápida sin transacción cuando la cuenta Owner ya está inicializada
  const fastSnap = await getDoc(userRef);
  if (fastSnap.exists()) {
    const existingFast = fastSnap.data();
    if (
      existingFast &&
      existingFast.role === 'owner' &&
      existingFast.approved === true &&
      existingFast.canEditDiary === true &&
      existingFast.canGrantEditDiary === true &&
      existingFast.canExportPdf === true &&
      existingFast.hierarchy === 0 &&
      existingFast.username
    ) {
      const merged = mergeSessionEntry(existingFast.activeSessions, deviceId, deviceLabel);
      if (!merged.changed) {
        return { status: 'ready', profile: existingFast, deviceId };
      }
      const nextFast = {
        ...existingFast,
        email,
        provider,
        activeSessions: merged.sessions,
        updatedAt: new Date().toISOString()
      };
      await updateDoc(userRef, {
        email,
        provider,
        activeSessions: merged.sessions,
        updatedAt: nextFast.updatedAt
      });
      return { status: 'ready', profile: nextFast, deviceId };
    }
  }

  const profile = await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    const existing = userSnap.exists() ? userSnap.data() : null;

    if (
      existing &&
      existing.role === 'owner' &&
      existing.approved === true &&
      existing.canEditDiary === true &&
      existing.canGrantEditDiary === true &&
      existing.canExportPdf === true &&
      existing.hierarchy === 0 &&
      existing.username
    ) {
      const merged = mergeSessionEntry(existing.activeSessions, deviceId, deviceLabel);
      if (!merged.changed) {
        return existing;
      }
      const next = {
        ...existing,
        email,
        provider,
        activeSessions: merged.sessions,
        updatedAt: new Date().toISOString()
      };
      tx.update(userRef, {
        email,
        provider,
        activeSessions: merged.sessions,
        updatedAt: next.updatedAt
      });
      return next;
    }

    // Reservar 'Jose' (si es creación inicial o aún no tenía username)
    const desiredName = existing?.username || 'Jose';
    const desiredLower = desiredName.toLowerCase();
    const desiredRef = doc(db, 'usernames', desiredLower);
    const desiredSnap = await tx.get(desiredRef);

    let otherUid = null;
    let otherData = null;
    let fallbackUsername = '';
    let fallbackLower = '';

    if (desiredSnap.exists() && desiredSnap.data().uid !== uid) {
      otherUid = desiredSnap.data().uid;
      const otherSnap = await tx.get(doc(db, 'users', otherUid));
      otherData = otherSnap.exists() ? otherSnap.data() : null;
      const otherBase = buildSanitizedBaseUsername(otherData?.username || desiredName, 'user');
      for (let n = 1; n <= 99; n++) {
        const cand = buildSuffixedUsername(otherBase, n);
        const candLower = cand.toLowerCase();
        const candSnap = await tx.get(doc(db, 'usernames', candLower));
        if (!candSnap.exists()) {
          fallbackUsername = cand;
          fallbackLower = candLower;
          break;
        }
      }
      if (!fallbackLower) {
        fallbackUsername = buildSuffixedUsername(otherBase, Date.now().toString(36).slice(-4));
        fallbackLower = fallbackUsername.toLowerCase();
      }
    }

    const merged = mergeSessionEntry(existing?.activeSessions, deviceId, deviceLabel);
    const nowIso = new Date().toISOString();
    const nextOwner = {
      uid,
      email,
      provider,
      username: desiredName,
      usernameLower: desiredLower,
      photoUrl: existing?.photoUrl || '',
      role: 'owner',
      hierarchy: 0,
      approved: true,
      canEditDiary: true,
      canGrantEditDiary: true,
      canExportPdf: true,
      lastUsernameChangeAt: existing?.lastUsernameChangeAt ?? null,
      activeSessions: merged.sessions,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };

    if (otherUid && fallbackLower) {
      tx.set(doc(db, 'usernames', fallbackLower), {
        uid: otherUid,
        username: fallbackUsername
      });
      if (otherData) {
        tx.update(doc(db, 'users', otherUid), {
          username: fallbackUsername,
          usernameLower: fallbackLower,
          updatedAt: nowIso
        });
      }
    }

    tx.set(desiredRef, { uid, username: desiredName });
    tx.set(userRef, nextOwner);
    return nextOwner;
  });

  return { status: 'ready', profile, deviceId };
}

async function createPendingUserProfile(firebaseUser, preferredUsername, deviceId, deviceLabel) {
  const uid = firebaseUser.uid;
  const userRef = doc(db, 'users', uid);
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const provider = getAuthProviderName(firebaseUser);
  const emailPrefix = email.split('@')[0] || 'usuario';
  const baseName = buildSanitizedBaseUsername(
    preferredUsername || firebaseUser.displayName || emailPrefix,
    'usuario'
  );

  const profile = await runTransaction(db, async (tx) => {
    const existingSnap = await tx.get(userRef);
    if (existingSnap.exists()) {
      return existingSnap.data();
    }

    let chosenUsername = '';
    let chosenLower = '';

    for (let attempt = 0; attempt <= 60; attempt++) {
      const cand = attempt === 0 ? baseName : buildSuffixedUsername(baseName, attempt);
      const candLower = cand.toLowerCase();
      const nameSnap = await tx.get(doc(db, 'usernames', candLower));
      if (!nameSnap.exists()) {
        chosenUsername = cand;
        chosenLower = candLower;
        break;
      }
    }

    if (!chosenLower) {
      chosenUsername = buildSuffixedUsername(baseName, Date.now().toString(36).slice(-4));
      chosenLower = chosenUsername.toLowerCase();
    }

    const nowIso = new Date().toISOString();
    const docData = {
      uid,
      email,
      provider,
      username: chosenUsername,
      usernameLower: chosenLower,
      photoUrl: '',
      role: 'user',
      hierarchy: null,
      approved: false,
      canEditDiary: false,
      canGrantEditDiary: false,
      canExportPdf: false,
      lastUsernameChangeAt: null,
      activeSessions: [makeDeviceRecord(deviceId, deviceLabel)],
      createdAt: nowIso,
      updatedAt: nowIso
    };

    tx.set(doc(db, 'usernames', chosenLower), {
      uid,
      username: chosenUsername
    });
    tx.set(userRef, docData);
    return docData;
  });

  return {
    status: profile.approved ? 'ready' : 'pending',
    profile,
    deviceId
  };
}

/**
 * Sincroniza el perfil del usuario autenticado desde Firestore y verifica aprobación + límite de dispositivos.
 */
export async function syncUserProfileAndSession(firebaseUser, { preferredUsername = '' } = {}) {
  if (!firebaseUser) {
    return { status: 'unauthenticated', profile: null, deviceId: getOrCreateDeviceId() };
  }

  const uid = firebaseUser.uid;
  const effectivePreferred = preferredUsername || queuedPreferredUsername;
  if (queuedPreferredUsername) {
    queuedPreferredUsername = '';
  }

  if (inFlightSyncByUid.has(uid)) {
    return inFlightSyncByUid.get(uid);
  }

  const task = (async () => {
    const deviceId = getOrCreateDeviceId();
    const deviceLabel = getCurrentDeviceLabel();

    if (isOwnerAccount(firebaseUser)) {
      return ensureOwnerProfile(firebaseUser, deviceId, deviceLabel);
    }

    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      return createPendingUserProfile(firebaseUser, effectivePreferred, deviceId, deviceLabel);
    }

    const profile = snap.data();

    if (profile.approved !== true) {
      return { status: 'pending', profile, deviceId };
    }

    const limit = getDeviceLimitForRole(profile.role);
    const currentSessions = Array.isArray(profile.activeSessions) ? profile.activeSessions : [];
    const alreadyPresent = currentSessions.some((s) => s.deviceId === deviceId);

    if (!alreadyPresent && Number.isFinite(limit) && currentSessions.length >= limit) {
      return {
        status: 'device_limit',
        profile,
        deviceId,
        limit
      };
    }

    const merged = mergeSessionEntry(currentSessions, deviceId, deviceLabel);
    if (merged.changed) {
      const updatedAt = new Date().toISOString();
      await updateDoc(userRef, {
        activeSessions: merged.sessions,
        updatedAt
      });
      return {
        status: 'ready',
        profile: { ...profile, activeSessions: merged.sessions, updatedAt },
        deviceId
      };
    }

    return { status: 'ready', profile, deviceId };
  })().finally(() => {
    inFlightSyncByUid.delete(uid);
  });

  inFlightSyncByUid.set(uid, task);
  return task;
}

/** Inicia sesión con correo y contraseña. */
export async function loginWithEmail(email, password) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

/** Registra una cuenta nueva con correo/contraseña y crea su perfil en espera de aprobación. */
export async function registerWithEmail({ email, password, username }) {
  queuedPreferredUsername = username || '';
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await syncUserProfileAndSession(cred.user, { preferredUsername: username });
    return cred;
  } catch (err) {
    queuedPreferredUsername = '';
    throw err;
  }
}

/** Inicia sesión con Google (nativo vía Credential Manager en Android o popup/redirect en web). */
export async function loginWithGoogle() {
  if (isNativeAndroidApp()) {
    const webClientId = String(GOOGLE_WEB_CLIENT_ID || '').trim();
    if (!webClientId) {
      const configError = new Error(
        'Falta configurar VITE_GOOGLE_WEB_CLIENT_ID para iniciar sesión con Google en Android.'
      );
      configError.code = 'auth/native-google-not-configured';
      throw configError;
    }

    const nativeRes = await NativeGoogleAuth.signIn({ webClientId });
    if (!nativeRes?.idToken) {
      const tokenError = new Error('Google no entregó un token válido.');
      tokenError.code = 'auth/missing-id-token';
      throw tokenError;
    }

    const credential = GoogleAuthProvider.credential(nativeRes.idToken);
    return await signInWithCredential(auth, credential);
  }

  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    if (err?.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

/** Completa un eventual inicio de sesión por redirección de Google en web. */
export async function completeGoogleRedirectIfAny() {
  if (isNativeAndroidApp()) return null;
  try {
    return await getRedirectResult(auth);
  } catch {
    return null;
  }
}

/** Envía correo de restablecimiento de contraseña. */
export async function sendResetPassword(email) {
  return sendPasswordResetEmail(auth, email.trim());
}

/** Elimina el dispositivo actual de `activeSessions` (si aplica) y cierra sesión en Firebase Auth. */
export async function logoutCurrentDevice(uid) {
  const deviceId = getOrCreateDeviceId();
  if (uid) {
    try {
      const userRef = doc(db, 'users', uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data();
        const currentSessions = Array.isArray(data.activeSessions) ? data.activeSessions : [];
        const filtered = currentSessions.filter((s) => s.deviceId !== deviceId);
        if (filtered.length !== currentSessions.length) {
          await updateDoc(userRef, {
            activeSessions: filtered,
            updatedAt: new Date().toISOString()
          });
        }
      }
    } catch {
      // Ignorar si no tiene permisos para limpiar sesión (ej. usuario pendiente o sesión expirada)
    }
  }
  await signOut(auth);
  if (isNativeAndroidApp() && Capacitor.isPluginAvailable('NativeGoogleAuth')) {
    await NativeGoogleAuth.signOut().catch(() => {});
  }
}

/** Desconecta un dispositivo específico y opcionalmente registra el dispositivo actual. */
export async function revokeDeviceSession(uid, targetDeviceId, { alsoRegisterCurrent = false } = {}) {
  const userRef = doc(db, 'users', uid);
  const currentDeviceId = getOrCreateDeviceId();
  const currentLabel = getCurrentDeviceLabel();

  const updatedProfile = await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) {
      throw new Error('No se encontró el perfil del usuario.');
    }
    const data = snap.data();
    let sessions = (Array.isArray(data.activeSessions) ? data.activeSessions : []).filter(
      (s) => s.deviceId !== targetDeviceId
    );
    if (alsoRegisterCurrent) {
      const merged = mergeSessionEntry(sessions, currentDeviceId, currentLabel);
      sessions = merged.sessions;
    }
    const updatedAt = new Date().toISOString();
    tx.update(userRef, { activeSessions: sessions, updatedAt });
    return { ...data, activeSessions: sessions, updatedAt };
  });

  return updatedProfile;
}

/**
 * Cambia el username exclusivo del usuario actual.
 * - Usuarios normales tienen cooldown de 15 días.
 * - Admins y Owner no tienen cooldown.
 * - El Owner puede reclamar un username ocupado desplazando al otro usuario a `<nombre>_<n>` libre.
 */
export async function changeUsername(actorProfile, desiredUsername) {
  const validation = validateUsername(desiredUsername);
  if (!validation.valid) {
    throw new Error(validation.error);
  }
  const { username, usernameLower } = validation;

  if (username === actorProfile.username) {
    return { profile: actorProfile, reassigned: null };
  }

  const cooldown = getUsernameCooldownInfo(actorProfile);
  if (cooldown.active) {
    throw new Error(
      `Debes esperar ${cooldown.remainingDays} día(s) para volver a cambiar tu nombre de usuario.`
    );
  }

  const actorRef = doc(db, 'users', actorProfile.uid);
  const targetNameRef = doc(db, 'usernames', usernameLower);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const result = await runTransaction(db, async (tx) => {
    const actorSnap = await tx.get(actorRef);
    if (!actorSnap.exists()) {
      throw new Error('No se encontró tu perfil.');
    }
    const actorData = actorSnap.data();

    const freshCooldown = getUsernameCooldownInfo(actorData, nowMs);
    if (freshCooldown.active) {
      throw new Error(
        `Debes esperar ${freshCooldown.remainingDays} día(s) para volver a cambiar tu nombre de usuario.`
      );
    }

    const targetNameSnap = await tx.get(targetNameRef);
    let displaced = null;

    if (targetNameSnap.exists() && targetNameSnap.data().uid !== actorProfile.uid) {
      if (actorData.role !== 'owner') {
        throw new Error(`El usuario "@${username}" ya está en uso.`);
      }

      const otherUid = targetNameSnap.data().uid;
      const otherUserRef = doc(db, 'users', otherUid);
      const otherUserSnap = await tx.get(otherUserRef);
      const otherData = otherUserSnap.exists() ? otherUserSnap.data() : null;
      const otherBase = buildSanitizedBaseUsername(
        otherData?.username || targetNameSnap.data().username || username,
        'user'
      );

      let fallbackUsername = '';
      let fallbackLower = '';
      for (let n = 1; n <= 200; n++) {
        const cand = buildSuffixedUsername(otherBase, n);
        const candLower = cand.toLowerCase();
        const candSnap = await tx.get(doc(db, 'usernames', candLower));
        if (!candSnap.exists()) {
          fallbackUsername = cand;
          fallbackLower = candLower;
          break;
        }
      }
      if (!fallbackLower) {
        fallbackUsername = buildSuffixedUsername(otherBase, Date.now().toString(36).slice(-4));
        fallbackLower = fallbackUsername.toLowerCase();
      }

      displaced = {
        uid: otherUid,
        otherUserRef,
        hasUserDoc: Boolean(otherData),
        oldName: otherData?.username || targetNameSnap.data().username || username,
        newName: fallbackUsername,
        newLower: fallbackLower
      };
    }

    if (displaced) {
      tx.set(doc(db, 'usernames', displaced.newLower), {
        uid: displaced.uid,
        username: displaced.newName
      });
      if (displaced.hasUserDoc) {
        tx.update(displaced.otherUserRef, {
          username: displaced.newName,
          usernameLower: displaced.newLower,
          updatedAt: nowIso
        });
      }
    }

    const oldLower = (actorData.usernameLower || '').toLowerCase();
    if (oldLower && oldLower !== usernameLower) {
      tx.delete(doc(db, 'usernames', oldLower));
    }

    tx.set(targetNameRef, {
      uid: actorProfile.uid,
      username
    });

    const nextProfile = {
      ...actorData,
      username,
      usernameLower,
      lastUsernameChangeAt: nowMs,
      updatedAt: nowIso
    };

    tx.update(actorRef, {
      username,
      usernameLower,
      lastUsernameChangeAt: nowMs,
      updatedAt: nowIso
    });

    return {
      profile: nextProfile,
      reassigned: displaced
        ? { oldName: displaced.oldName, newName: displaced.newName }
        : null
    };
  });

  return result;
}

/** Comprime (en WebP 256×256) y guarda o elimina la foto de perfil en `users/{uid}.photoUrl`. */
export async function updateProfilePhoto(uid, fileOrEmpty) {
  const userRef = doc(db, 'users', uid);
  const updatedAt = new Date().toISOString();

  if (!fileOrEmpty) {
    await updateDoc(userRef, { photoUrl: '', updatedAt });
    return { photoUrl: '', updatedAt };
  }

  const compressed = await compressImageBlob(fileOrEmpty, 'avatar');
  await updateDoc(userRef, {
    photoUrl: compressed.dataUrl,
    updatedAt
  });
  return { photoUrl: compressed.dataUrl, updatedAt };
}

/** Carga bajo demanda todos los usuarios para la gestión de autorizaciones y jerarquía. */
export async function fetchAllUsersForManagement() {
  const snap = await getDocs(collection(db, 'users'));
  const list = snap.docs.map((d) => d.data());
  return list.sort((a, b) => {
    const weight = (u) => {
      if (u.role === 'owner') return 0;
      if (u.role === 'admin') return 1;
      if (u.approved) return 2;
      return 3;
    };
    const wa = weight(a);
    const wb = weight(b);
    if (wa !== wb) return wa - wb;
    if (a.role === 'admin' && b.role === 'admin') {
      return (a.hierarchy ?? 999) - (b.hierarchy ?? 999);
    }
    return String(a.username || '').localeCompare(String(b.username || ''), 'es');
  });
}

/** Aprueba el acceso al diario para un usuario recién registrado. */
export async function approveUser(targetUid) {
  const updatedAt = new Date().toISOString();
  await updateDoc(doc(db, 'users', targetUid), {
    approved: true,
    updatedAt
  });
}

/** Revoca el acceso al diario y cierra sus sesiones activas. */
export async function revokeUserApproval(targetUid) {
  const updatedAt = new Date().toISOString();
  await updateDoc(doc(db, 'users', targetUid), {
    approved: false,
    canEditDiary: false,
    canExportPdf: false,
    activeSessions: [],
    updatedAt
  });
}

/** Rechaza y elimina el perfil pendiente y su reserva de username. */
export async function rejectPendingUser(targetUser) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', targetUser.uid));
  if (targetUser.usernameLower) {
    batch.delete(doc(db, 'usernames', targetUser.usernameLower));
  }
  await batch.commit();
}

/** Actualiza las flags de edición/delegación permitidas para el usuario objetivo. */
export async function updateUserEditFlags(targetUid, flags) {
  const payload = { updatedAt: new Date().toISOString() };
  if (typeof flags.canEditDiary === 'boolean') {
    payload.canEditDiary = flags.canEditDiary;
  }
  if (typeof flags.canGrantEditDiary === 'boolean') {
    payload.canGrantEditDiary = flags.canGrantEditDiary;
  }
  if (typeof flags.canExportPdf === 'boolean') {
    payload.canExportPdf = flags.canExportPdf;
  }
  await updateDoc(doc(db, 'users', targetUid), payload);
}

/** Promueve un usuario a Administrador en la jerarquía indicada (solo Owner). */
export async function promoteUserToAdmin(targetUid, nextHierarchy) {
  await updateDoc(doc(db, 'users', targetUid), {
    role: 'admin',
    hierarchy: Math.max(1, Number(nextHierarchy) || 1),
    approved: true,
    canGrantEditDiary: false,
    updatedAt: new Date().toISOString()
  });
}

/** Degrada un administrador a usuario normal y renumera jerarquía 1..N en un batch (solo Owner). */
export async function demoteAdminToUser(targetUid, remainingAdminsOrdered) {
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();
  batch.update(doc(db, 'users', targetUid), {
    role: 'user',
    hierarchy: null,
    canGrantEditDiary: false,
    updatedAt: nowIso
  });

  remainingAdminsOrdered.forEach((adm, index) => {
    const nextH = index + 1;
    if (adm.hierarchy !== nextH) {
      batch.update(doc(db, 'users', adm.uid), {
        hierarchy: nextH,
        updatedAt: nowIso
      });
    }
  });

  await batch.commit();
}

/** Guarda el nuevo orden jerárquico de administradores modificando solo los que cambiaron. */
export async function saveAdminHierarchyOrder(orderedAdmins, actor) {
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();
  let updates = 0;

  orderedAdmins.forEach((adm, index) => {
    const nextH = index + 1;
    if (adm.hierarchy === nextH) return;
    if (!canActorManageTargetAdmin(actor, adm)) {
      throw new Error('No tienes jerarquía suficiente para modificar ese administrador.');
    }
    if (actor.role === 'admin' && nextH <= Number(actor.hierarchy)) {
      throw new Error('No puedes mover a un administrador a tu nivel o por encima de ti.');
    }
    batch.update(doc(db, 'users', adm.uid), {
      hierarchy: nextH,
      updatedAt: nowIso
    });
    updates += 1;
  });

  if (updates > 0) {
    await batch.commit();
  }
}

const AGENDA_VIEW_STORAGE_KEY = 'mi_diario_agenda_default_view_v1';
const AGENDA_WEEK_START_STORAGE_KEY = 'mi_diario_agenda_week_start_v1';

/** Lee la vista predeterminada de Agenda desde localStorage como respaldo rápido ('schedule' | 'calendar'). */
export function getCachedAgendaDefaultView() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(AGENDA_VIEW_STORAGE_KEY);
      if (saved === 'calendar' || saved === 'schedule') return saved;
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
  return 'schedule';
}

/** Actualiza la vista predeterminada de Agenda ('schedule' | 'calendar') en el perfil de Firestore. */
export async function updateAgendaDefaultView(uid, view) {
  const normalized = view === 'calendar' ? 'calendar' : 'schedule';
  const updatedAt = new Date().toISOString();
  await updateDoc(doc(db, 'users', uid), {
    agendaDefaultView: normalized,
    updatedAt
  });
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
  return { agendaDefaultView: normalized, updatedAt };
}

function normalizeAgendaWeekStart(val) {
  const n = Number(val);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 0;
}

/** Lee el día de inicio de la semana de Agenda desde localStorage como respaldo rápido (0=Lunes .. 6=Domingo). */
export function getCachedAgendaWeekStart() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(AGENDA_WEEK_START_STORAGE_KEY);
      if (saved !== null) return normalizeAgendaWeekStart(saved);
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
  return 0;
}

/** Actualiza el día de inicio de la semana (0=Lunes .. 6=Domingo) en el perfil de Firestore. */
export async function updateAgendaWeekStart(uid, weekStart) {
  const normalized = normalizeAgendaWeekStart(weekStart);
  const updatedAt = new Date().toISOString();
  await updateDoc(doc(db, 'users', uid), {
    agendaWeekStart: normalized,
    updatedAt
  });
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AGENDA_WEEK_START_STORAGE_KEY, String(normalized));
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
  return { agendaWeekStart: normalized, updatedAt };
}
