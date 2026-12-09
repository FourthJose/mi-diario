import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  User,
  Camera,
  Crop,
  Trash2,
  Save,
  Shield,
  Crown,
  Users,
  Check,
  UserX,
  ArrowUp,
  ArrowDown,
  Lock,
  GripVertical,
  Laptop,
  LogOut,
  RefreshCw,
  Pencil,
  UserPlus,
  UserMinus,
  CalendarClock,
  Smartphone,
  Download,
  ExternalLink,
  FileText,
  Loader2
} from 'lucide-react';
import ImageCropperModal from './ImageCropperModal';
import {
  approveUser,
  canActorManageTargetAdmin,
  canActorToggleEditDiary,
  canActorToggleExportPdf,
  changeUsername,
  demoteAdminToUser,
  fetchAllUsersForManagement,
  getCachedAgendaDefaultView,
  getCachedAgendaWeekStart,
  getDeviceLimitForRole,
  getUsernameCooldownInfo,
  promoteUserToAdmin,
  rejectPendingUser,
  revokeDeviceSession,
  revokeUserApproval,
  saveAdminHierarchyOrder,
  updateAgendaDefaultView,
  updateAgendaWeekStart,
  updateProfilePhoto,
  updateUserEditFlags
} from '../utils/authService';
import { WEEKDAY_LABELS_LONG } from '../utils/agenda';
import {
  APP_VERSION,
  compareSemver,
  fetchAndroidReleaseMeta,
  isNativeAndroidApp,
  saveAndroidReleaseMeta
} from '../utils/androidApp';

function AvatarThumb({ profile, size = 'md' }) {
  const dim = size === 'lg' ? 'w-20 h-20 text-2xl' : 'w-9 h-9 text-xs';
  const initial = (profile?.username || profile?.email || '?').charAt(0).toUpperCase();
  if (profile?.photoUrl) {
    return (
      <img
        src={profile.photoUrl}
        alt={profile.username || 'Avatar'}
        className={`${dim} rounded-[4px] object-cover border border-[#BFCCD4] bg-white shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dim} rounded-[4px] bg-gradient-to-b from-[#EDF6FA] to-[#D4E8F4] border border-[#AAC6D8] text-[#0573B0] font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}

function RoleBadge({ user }) {
  if (user.role === 'owner') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8A5E00]">
        <Crown size={11} className="shrink-0" />
        <span>Owner · #0</span>
      </span>
    );
  }
  if (user.role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#056DA1]">
        <Shield size={11} className="shrink-0" />
        <span>Admin · #{user.hierarchy ?? '?'}</span>
      </span>
    );
  }
  return (
    <span
      className={`text-[11px] font-semibold ${
        user.approved ? 'text-[#556677]' : 'text-[#9A6B10]'
      }`}
    >
      {user.approved ? 'Usuario' : 'Pendiente'}
    </span>
  );
}

function formatShortDate(val) {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return '—';
  }
}

export default function AccountSettingsModal({
  open,
  profile,
  currentDeviceId,
  canExportPdf = false,
  exportingPdf = false,
  pdfExportStage = '',
  onExportDiaryPdf,
  onClose,
  onProfileUpdated,
  onLogout,
  onShowToast
}) {
  const fileInputRef = useRef(null);
  const cropUrlRef = useRef(null);

  const [activeTab, setActiveTab] = useState('account'); // 'account' | 'approvals' | 'admins'
  const [usernameInput, setUsernameInput] = useState('');
  const [savingUsername, setSavingUsername] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [cropTarget, setCropTarget] = useState(null); // { url, fileName, isObjectUrl }
  const [error, setError] = useState('');

  // Datos de gestión (lazy-loaded solo para Owner/Admin)
  const [usersList, setUsersList] = useState([]);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [adminDraft, setAdminDraft] = useState([]);
  const [dragAdminUid, setDragAdminUid] = useState(null);
  const [busyActionUid, setBusyActionUid] = useState(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const isNativeAndroid = useMemo(() => isNativeAndroidApp(), []);
  const [androidRelease, setAndroidRelease] = useState(() => ({
    version: APP_VERSION,
    apkUrl: '',
    releaseNotes: '',
    updatedAt: '',
    source: 'default'
  }));
  const [editingApkConfig, setEditingApkConfig] = useState(false);
  const [apkVersionDraft, setApkVersionDraft] = useState(APP_VERSION);
  const [apkUrlDraft, setApkUrlDraft] = useState('');
  const [apkNotesDraft, setApkNotesDraft] = useState('');
  const [savingApkConfig, setSavingApkConfig] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setEditingApkConfig(false);
    fetchAndroidReleaseMeta().then((meta) => {
      if (cancelled) return;
      setAndroidRelease(meta);
      setApkVersionDraft(meta.version || APP_VERSION);
      setApkUrlDraft(meta.apkUrl || '');
      setApkNotesDraft(meta.releaseNotes || '');
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const isPrivileged = profile?.role === 'owner' || profile?.role === 'admin';
  const isOwner = profile?.role === 'owner';

  const cleanupCropUrl = () => {
    if (cropUrlRef.current) {
      URL.revokeObjectURL(cropUrlRef.current);
      cropUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!open || !profile) return;
    setActiveTab('account');
    setUsernameInput(profile.username || '');
    setError('');
    setUsersLoaded(false);
    setUsersList([]);
    setAdminDraft([]);
    setCropTarget(null);
    cleanupCropUrl();
  }, [open, profile?.uid]);

  useEffect(() => {
    return () => cleanupCropUrl();
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !cropTarget) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, cropTarget, onClose]);

  const loadManagementUsers = async (force = false) => {
    if (!isPrivileged) return;
    if (usersLoaded && !force) return;
    setLoadingUsers(true);
    setError('');
    try {
      const list = await fetchAllUsersForManagement();
      setUsersList(list);
      const admins = list
        .filter((u) => u.role === 'admin')
        .sort((a, b) => (a.hierarchy ?? 999) - (b.hierarchy ?? 999));
      setAdminDraft(admins);
      setUsersLoaded(true);
    } catch (err) {
      setError(err.message || 'No se pudo cargar la lista de usuarios.');
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setError('');
    if ((tabId === 'approvals' || tabId === 'admins') && isPrivileged) {
      loadManagementUsers(false);
    }
  };

  const cooldownInfo = useMemo(() => getUsernameCooldownInfo(profile), [profile]);

  const pendingUsers = useMemo(
    () => usersList.filter((u) => u.role === 'user' && u.approved !== true),
    [usersList]
  );

  const approvedNormalUsers = useMemo(
    () => usersList.filter((u) => u.role === 'user' && u.approved === true),
    [usersList]
  );

  const ownerUser = useMemo(
    () => usersList.find((u) => u.role === 'owner') || null,
    [usersList]
  );

  const adminOrderDirty = useMemo(() => {
    const original = usersList
      .filter((u) => u.role === 'admin')
      .sort((a, b) => (a.hierarchy ?? 999) - (b.hierarchy ?? 999));
    if (original.length !== adminDraft.length) return false;
    return original.some((adm, idx) => adminDraft[idx]?.uid !== adm.uid);
  }, [usersList, adminDraft]);

  if (!open || !profile) return null;

  const hasExportPdf = Boolean(
    canExportPdf || isOwner || (profile.approved === true && profile.canExportPdf === true)
  );
  const deviceLimit = getDeviceLimitForRole(profile.role);
  const activeSessions = Array.isArray(profile.activeSessions) ? profile.activeSessions : [];

  const handleSaveUsername = async (e) => {
    e.preventDefault();
    if (savingUsername) return;
    setSavingUsername(true);
    setError('');
    try {
      const { profile: updated, reassigned } = await changeUsername(profile, usernameInput);
      onProfileUpdated(updated);
      setUsernameInput(updated.username);
      if (reassigned) {
        onShowToast?.(
          `Usuario actualizado a @${updated.username}. El usuario anterior pasó a @${reassigned.newName}.`,
          'success'
        );
      } else {
        onShowToast?.(`Usuario actualizado a @${updated.username}`, 'success');
      }
      if (usersLoaded) {
        loadManagementUsers(true);
      }
    } catch (err) {
      setError(err.message || 'No se pudo cambiar el nombre de usuario.');
    } finally {
      setSavingUsername(false);
    }
  };

  const handlePhotoFileSelected = async (fileList) => {
    const file = Array.from(fileList || []).find((f) => f.type.startsWith('image/'));
    if (!file || savingPhoto) return;
    setSavingPhoto(true);
    setError('');
    try {
      const { photoUrl, updatedAt } = await updateProfilePhoto(profile.uid, file);
      onProfileUpdated({ ...profile, photoUrl, updatedAt });
      onShowToast?.('Foto de perfil comprimida y guardada', 'success');
    } catch (err) {
      setError(err.message || 'No se pudo guardar la foto de perfil.');
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleApplyAvatarCrop = async (croppedFile) => {
    setCropTarget(null);
    cleanupCropUrl();
    await handlePhotoFileSelected([croppedFile]);
  };

  const handleRemovePhoto = async () => {
    if (!profile.photoUrl || savingPhoto) return;
    setSavingPhoto(true);
    setError('');
    try {
      const { updatedAt } = await updateProfilePhoto(profile.uid, '');
      onProfileUpdated({ ...profile, photoUrl: '', updatedAt });
      onShowToast?.('Foto de perfil eliminada', 'success');
    } catch (err) {
      setError(err.message || 'No se pudo quitar la foto.');
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleDisconnectSession = async (targetDeviceId) => {
    if (targetDeviceId === currentDeviceId) {
      await onLogout();
      return;
    }
    setBusyActionUid(targetDeviceId);
    setError('');
    try {
      const updated = await revokeDeviceSession(profile.uid, targetDeviceId);
      onProfileUpdated(updated);
      onShowToast?.('Dispositivo desconectado', 'success');
    } catch (err) {
      setError(err.message || 'No se pudo desconectar el dispositivo.');
    } finally {
      setBusyActionUid(null);
    }
  };

  const handleApproveUser = async (u) => {
    setBusyActionUid(u.uid);
    setError('');
    try {
      await approveUser(u.uid);
      await loadManagementUsers(true);
      onShowToast?.(`@${u.username} aprobado`, 'success');
    } catch (err) {
      setError(err.message || 'No se pudo aprobar la cuenta.');
    } finally {
      setBusyActionUid(null);
    }
  };

  const handleRejectPending = async (u) => {
    setBusyActionUid(u.uid);
    setError('');
    try {
      await rejectPendingUser(u);
      await loadManagementUsers(true);
      onShowToast?.(`Solicitud de @${u.username} rechazada`, 'success');
    } catch (err) {
      setError(err.message || 'No se pudo rechazar la solicitud.');
    } finally {
      setBusyActionUid(null);
    }
  };

  const handleRevokeUser = async (u) => {
    setBusyActionUid(u.uid);
    setError('');
    try {
      await revokeUserApproval(u.uid);
      await loadManagementUsers(true);
      onShowToast?.(`Acceso revocado para @${u.username}`, 'success');
    } catch (err) {
      setError(err.message || 'No se pudo revocar el acceso.');
    } finally {
      setBusyActionUid(null);
    }
  };

  const handleToggleFlag = async (targetUser, field) => {
    setBusyActionUid(targetUser.uid);
    setError('');
    try {
      const nextValue = !targetUser[field];
      await updateUserEditFlags(targetUser.uid, { [field]: nextValue });
      await loadManagementUsers(true);
      if (targetUser.uid === profile.uid) {
        onProfileUpdated({ ...profile, [field]: nextValue });
      }
      onShowToast?.('Permisos actualizados', 'success');
    } catch (err) {
      setError(err.message || 'No se pudieron actualizar los permisos.');
    } finally {
      setBusyActionUid(null);
    }
  };

  const handlePromoteToAdmin = async (u) => {
    setBusyActionUid(u.uid);
    setError('');
    try {
      const currentAdmins = usersList.filter((x) => x.role === 'admin');
      const maxH = currentAdmins.reduce((m, x) => Math.max(m, Number(x.hierarchy) || 0), 0);
      await promoteUserToAdmin(u.uid, maxH + 1);
      await loadManagementUsers(true);
      onShowToast?.(`@${u.username} ahora es Admin (#${maxH + 1})`, 'success');
    } catch (err) {
      setError(err.message || 'No se pudo promover a administrador.');
    } finally {
      setBusyActionUid(null);
    }
  };

  const handleDemoteAdmin = async (adm) => {
    setBusyActionUid(adm.uid);
    setError('');
    try {
      const remaining = adminDraft.filter((a) => a.uid !== adm.uid);
      await demoteAdminToUser(adm.uid, remaining);
      await loadManagementUsers(true);
      onShowToast?.(`@${adm.username} pasó a usuario normal`, 'success');
    } catch (err) {
      setError(err.message || 'No se pudo quitar el rol de administrador.');
    } finally {
      setBusyActionUid(null);
    }
  };

  const moveAdminInDraft = (fromIdx, toIdx) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= adminDraft.length) return;
    const moving = adminDraft[fromIdx];
    const target = adminDraft[toIdx];
    if (!canActorManageTargetAdmin(profile, moving) || !canActorManageTargetAdmin(profile, target)) {
      return;
    }
    const next = [...adminDraft];
    const [removed] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, removed);
    setAdminDraft(next);
  };

  const handleSaveAdminOrder = async () => {
    if (savingOrder || !adminOrderDirty) return;
    setSavingOrder(true);
    setError('');
    try {
      await saveAdminHierarchyOrder(adminDraft, profile);
      await loadManagementUsers(true);
      onShowToast?.('Jerarquía de administradores guardada', 'success');
    } catch (err) {
      setError(err.message || 'No se pudo guardar el orden jerárquico.');
    } finally {
      setSavingOrder(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-2 sm:p-5">
        <div className="tw-modal max-w-3xl w-full max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden">
          <div className="tw-modal-header px-3.5 sm:px-5 py-3 sm:py-3.5 flex items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <AvatarThumb profile={profile} size="sm" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h2 className="tw-emboss text-[15px] sm:text-[16px] font-bold text-[#222222] truncate">
                    @{profile.username}
                  </h2>
                  <span className="text-[#B8C6CE] text-xs select-none" aria-hidden="true">
                    ·
                  </span>
                  <RoleBadge user={profile} />
                </div>
                <p className="text-[11px] text-[#667788] truncate">{profile.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer shrink-0"
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>
          </div>

          <div className="tw-subbar px-3.5 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="tw-segmented max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => handleSelectTab('account')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-bold whitespace-nowrap cursor-pointer ${
                  activeTab === 'account' ? 'tw-seg-btn-active' : 'tw-seg-btn'
                }`}
              >
                <User size={13} />
                <span>Mi cuenta</span>
              </button>

              {isPrivileged && (
                <>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('approvals')}
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-bold border-l border-[#B8C4CC] whitespace-nowrap cursor-pointer ${
                      activeTab === 'approvals' ? 'tw-seg-btn-active' : 'tw-seg-btn'
                    }`}
                  >
                    <Users size={13} />
                    <span>Autorizaciones</span>
                    {usersLoaded && pendingUsers.length > 0 && (
                      <span className="text-[10px] font-bold text-[#CA3731] tabular-nums">
                        ({pendingUsers.length})
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTab('admins')}
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-bold border-l border-[#B8C4CC] whitespace-nowrap cursor-pointer ${
                      activeTab === 'admins' ? 'tw-seg-btn-active' : 'tw-seg-btn'
                    }`}
                  >
                    <Shield size={13} />
                    <span>Administradores</span>
                  </button>
                </>
              )}
            </div>

            {isPrivileged && activeTab !== 'account' && (
              <button
                type="button"
                disabled={loadingUsers}
                onClick={() => loadManagementUsers(true)}
                className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={12} className={loadingUsers ? 'animate-spin' : ''} />
                <span>Actualizar</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 sm:space-y-5 bg-white">
            {error && (
              <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
                {error}
              </div>
            )}

            {activeTab === 'account' && (
              <>
                {/* Foto de perfil */}
                <div className="rounded-[5px] border border-[#D5E2E9] bg-[#FAFCFD] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <AvatarThumb profile={profile} size="lg" />
                    <div>
                      <h3 className="text-xs font-bold text-[#222222]">Foto de perfil</h3>
                      <p className="text-[11px] text-[#667788] mt-0.5">
                        Se optimiza automáticamente en WebP (256×256).
                      </p>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          handlePhotoFileSelected(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                        <button
                          type="button"
                          disabled={savingPhoto}
                          onClick={() => fileInputRef.current?.click()}
                          className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Camera size={13} />
                          <span>{savingPhoto ? 'Guardando...' : profile.photoUrl ? 'Cambiar foto' : 'Subir foto'}</span>
                        </button>
                        {profile.photoUrl && (
                          <>
                            <button
                              type="button"
                              disabled={savingPhoto}
                              onClick={() =>
                                setCropTarget({
                                  url: profile.photoUrl,
                                  fileName: `${profile.username || 'avatar'}.webp`
                                })
                              }
                              className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Crop size={13} />
                              <span>Recortar</span>
                            </button>
                            <button
                              type="button"
                              disabled={savingPhoto}
                              onClick={handleRemovePhoto}
                              className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 size={13} />
                              <span>Quitar</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Nombre de usuario exclusivo */}
                <form
                  onSubmit={handleSaveUsername}
                  className="rounded-[5px] border border-[#D5E2E9] bg-white p-3.5 sm:p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <label className="text-xs font-bold text-[#222222]">
                      Nombre de usuario exclusivo
                    </label>
                    {isOwner ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8A5E00]">
                        <Crown size={11} className="shrink-0" />
                        <span>Sin cooldown · Puede reclamar usuarios</span>
                      </span>
                    ) : profile.role === 'admin' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#056DA1]">
                        <Shield size={11} className="shrink-0" />
                        <span>Sin cooldown</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#667788]">
                        Cooldown de 15 días entre cambios
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#888888]">
                        @
                      </span>
                      <input
                        type="text"
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        maxLength={24}
                        disabled={savingUsername || cooldownInfo.active}
                        className="tw-input w-full pl-7 pr-3 py-1.5 text-sm font-semibold disabled:bg-[#F3F6F8] disabled:text-[#888888]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={
                        savingUsername ||
                        cooldownInfo.active ||
                        usernameInput.trim() === profile.username
                      }
                      className="tw-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0 w-full sm:w-auto"
                    >
                      <Save size={13} />
                      <span>{savingUsername ? 'Guardando...' : 'Guardar usuario'}</span>
                    </button>
                  </div>

                  {cooldownInfo.active && (
                    <p className="text-[11px] font-semibold text-[#9A5B13]">
                      Ya cambiaste tu usuario recientemente. Podrás cambiarlo otra vez en{' '}
                      <strong>{cooldownInfo.remainingDays} día(s)</strong>.
                    </p>
                  )}
                  {isOwner && (
                    <p className="text-[11px] text-[#667788]">
                      Si eliges un usuario ocupado por otra persona, se le asignará automáticamente ese mismo nombre con <code>_número</code> disponible.
                    </p>
                  )}
                </form>

                {/* Preferencias de Agenda */}
                <div className="rounded-[5px] border border-[#D5E2E9] bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <CalendarClock size={14} className="text-[#0084B4]" />
                        <h3 className="text-xs font-bold text-[#222222]">
                          Vista predeterminada de Agenda
                        </h3>
                      </div>
                      <p className="text-[11px] text-[#667788] mt-0.5">
                        Elige qué pantalla abrir al entrar al módulo de Agenda.
                      </p>
                    </div>

                    <div className="tw-segmented">
                      {[
                        { id: 'schedule', label: 'Modo Horario' },
                        { id: 'calendar', label: 'Modo Calendario' }
                      ].map((opt, idx) => {
                        const currentView =
                          profile.agendaDefaultView || getCachedAgendaDefaultView();
                        const active = currentView === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={busyActionUid === 'agenda-view'}
                            onClick={async () => {
                              if (active) return;
                              setBusyActionUid('agenda-view');
                              setError('');
                              try {
                                const { agendaDefaultView, updatedAt } =
                                  await updateAgendaDefaultView(profile.uid, opt.id);
                                onProfileUpdated({
                                  ...profile,
                                  agendaDefaultView,
                                  updatedAt
                                });
                                onShowToast?.(
                                  `Vista predeterminada de Agenda: ${opt.label}`,
                                  'success'
                                );
                              } catch (err) {
                                setError(
                                  err.message || 'No se pudo guardar la preferencia de Agenda.'
                                );
                              } finally {
                                setBusyActionUid(null);
                              }
                            }}
                            className={`px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                              idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                            } ${active ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EFF4] pt-3">
                    <div>
                      <h3 className="text-xs font-bold text-[#222222]">
                        Inicio de la semana
                      </h3>
                      <p className="text-[11px] text-[#667788] mt-0.5">
                        Define con qué día empiezan las semanas en el calendario, el horario y el conteo de semanas del mes.
                      </p>
                    </div>

                    <select
                      value={
                        Number.isInteger(profile.agendaWeekStart)
                          ? profile.agendaWeekStart
                          : getCachedAgendaWeekStart()
                      }
                      disabled={busyActionUid === 'agenda-week-start'}
                      onChange={async (e) => {
                        const nextVal = Number(e.target.value);
                        setBusyActionUid('agenda-week-start');
                        setError('');
                        try {
                          const { agendaWeekStart, updatedAt } =
                            await updateAgendaWeekStart(profile.uid, nextVal);
                          onProfileUpdated({
                            ...profile,
                            agendaWeekStart,
                            updatedAt
                          });
                          onShowToast?.(
                            `Inicio de la semana: ${WEEKDAY_LABELS_LONG[agendaWeekStart]}`,
                            'success'
                          );
                        } catch (err) {
                          setError(
                            err.message || 'No se pudo guardar el inicio de la semana.'
                          );
                        } finally {
                          setBusyActionUid(null);
                        }
                      }}
                      className="tw-input px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {WEEKDAY_LABELS_LONG.map((label, idx) => (
                        <option key={label} value={idx}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Exportar diario completo a PDF */}
                {hasExportPdf && onExportDiaryPdf && (
                  <div className="rounded-[5px] border border-[#D5E2E9] bg-white p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <FileText size={14} className="text-[#0084B4] shrink-0" />
                          <h3 className="text-xs font-bold text-[#222222]">
                            Exportar diario completo a PDF
                          </h3>
                        </div>
                        <p className="text-[11px] text-[#667788] leading-relaxed">
                          Compila todas las secciones del diario con LaTeX.
                        </p>
                        {exportingPdf && pdfExportStage && (
                          <p className="text-[11px] font-bold text-[#056DA1] pt-0.5">
                            {pdfExportStage}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={onExportDiaryPdf}
                        className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        {exportingPdf ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <FileText size={13} />
                        )}
                        <span>{exportingPdf ? 'Generando PDF...' : 'Exportar PDF'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* App Android (Capacitor · APK) */}
                <div className="rounded-[5px] border border-[#D5E2E9] bg-white p-3.5 sm:p-4 space-y-2.5 overflow-hidden">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Smartphone size={14} className="text-[#0084B4] shrink-0" />
                      <h3 className="text-xs font-bold text-[#222222]">
                        App Android (Capacitor · APK)
                      </h3>
                    </div>

                    <div className="text-[11px] text-[#556677] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-bold text-[#334455] tabular-nums">
                        Versión v{APP_VERSION}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isNativeAndroid ? 'text-[#2B661E]' : 'text-[#056DA1]'
                        }`}
                      >
                        {isNativeAndroid && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#389E28] shrink-0" />
                        )}
                        <span>{isNativeAndroid ? 'App Android instalada' : 'Navegador web'}</span>
                      </span>
                      {compareSemver(androidRelease.version, APP_VERSION) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-[#8A5E00]">
                            Nueva versión v{androidRelease.version} disponible
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-[11px] text-[#667788] pt-0.5 leading-relaxed">
                      Descarga e instala el APK nativo (compatible con el Widget de horario en Android). Cuando haya mejoras nuevas, descarga la última versión directamente desde aquí.
                    </p>
                    {androidRelease.releaseNotes && (
                      <p className="text-[11px] text-[#334455] pt-1 border-t border-[#ECF3F7]">
                        <strong className="text-[#222222]">Novedades v{androidRelease.version}:</strong>{' '}
                        {androidRelease.releaseNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => setEditingApkConfig((v) => !v)}
                        className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer max-w-full whitespace-nowrap"
                      >
                        <Pencil size={11} className="shrink-0" />
                        <span>{editingApkConfig ? 'Ocultar config' : 'Configurar enlace APK'}</span>
                      </button>
                    )}
                    {androidRelease.apkUrl && (
                      <a
                        href={androidRelease.apkUrl}
                        download="Mi-Diario.apk"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer max-w-full whitespace-nowrap"
                      >
                        <Download size={13} className="shrink-0" />
                        <span>
                          {compareSemver(androidRelease.version, APP_VERSION) > 0
                            ? `Actualizar APK (v${androidRelease.version})`
                            : 'Descargar APK'}
                        </span>
                        <ExternalLink size={11} className="opacity-80 shrink-0" />
                      </a>
                    )}
                  </div>

                  {isOwner && editingApkConfig && (
                    <div className="pt-3 border-t border-[#E7EFF4] space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-[#445566] mb-1">
                            Versión publicada
                          </label>
                          <input
                            type="text"
                            value={apkVersionDraft}
                            onChange={(e) => setApkVersionDraft(e.target.value)}
                            placeholder="Ej. 2.2.4"
                            className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-[#445566] mb-1">
                            Enlace directo de descarga (.apk)
                          </label>
                          <input
                            type="text"
                            value={apkUrlDraft}
                            onChange={(e) => setApkUrlDraft(e.target.value)}
                            placeholder="https://github.com/.../Mi-Diario.apk"
                            className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[#445566] mb-1">
                          Notas de la versión (opcional)
                        </label>
                        <input
                          type="text"
                          value={apkNotesDraft}
                          onChange={(e) => setApkNotesDraft(e.target.value)}
                          placeholder="Ej. Widget de agenda diaria e icono actualizado"
                          className="tw-input w-full px-2.5 py-1.5 text-xs"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={savingApkConfig}
                          onClick={async () => {
                            setSavingApkConfig(true);
                            setError('');
                            try {
                              const saved = await saveAndroidReleaseMeta({
                                version: apkVersionDraft,
                                apkUrl: apkUrlDraft,
                                releaseNotes: apkNotesDraft
                              });
                              setAndroidRelease(saved);
                              setEditingApkConfig(false);
                              onShowToast?.('Configuración de descarga APK guardada', 'success');
                            } catch (err) {
                              setError(err.message || 'No se pudo guardar el enlace del APK.');
                            } finally {
                              setSavingApkConfig(false);
                            }
                          }}
                          className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Save size={12} />
                          <span>{savingApkConfig ? 'Guardando...' : 'Guardar enlace APK'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Permisos y dispositivos conectados */}
                <div className="rounded-[5px] border border-[#D5E2E9] bg-white p-3.5 sm:p-4 space-y-3">
                  <div className="space-y-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#222222]">
                        Dispositivos conectados ({activeSessions.length} /{' '}
                        {Number.isFinite(deviceLimit) ? deviceLimit : 'Ilimitados'})
                      </h3>
                      <p className="text-[11px] text-[#667788] mt-0.5">
                        {isOwner
                          ? 'Como Owner puedes iniciar sesión en todos los dispositivos que necesites.'
                          : profile.role === 'admin'
                          ? 'Los administradores pueden tener hasta 5 dispositivos activos.'
                          : 'Puedes tener hasta 4 dispositivos conectados simultáneamente.'}
                      </p>
                    </div>

                    {/* Franja retro 2010 de permisos (sin bloques ni pastillas) */}
                    <div className="px-2.5 py-1.5 rounded-[3px] bg-[#F4F9FC] border border-[#DCE8F0] text-[11px] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isOwner || profile.canEditDiary ? 'text-[#2B661E]' : 'text-[#667788]'
                        }`}
                      >
                        <Check size={11} className="shrink-0" />
                        <span>
                          {isOwner || profile.canEditDiary
                            ? 'Puede editar el diario'
                            : 'Solo lectura en el diario'}
                        </span>
                      </span>
                      <span className="text-[#C2D4DF] select-none" aria-hidden="true">
                        |
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          hasExportPdf ? 'text-[#056DA1]' : 'text-[#667788]'
                        }`}
                      >
                        <FileText size={11} className="shrink-0" />
                        <span>
                          {hasExportPdf ? 'Puede exportar a PDF' : 'Sin exportación a PDF'}
                        </span>
                      </span>
                      {isPrivileged && (
                        <>
                          <span className="text-[#C2D4DF] select-none" aria-hidden="true">
                            |
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              isOwner || profile.canGrantEditDiary
                                ? 'text-[#7A5908]'
                                : 'text-[#667788]'
                            }`}
                          >
                            <Shield size={11} className="shrink-0" />
                            <span>
                              {isOwner || profile.canGrantEditDiary
                                ? 'Puede delegar edición'
                                : 'Sin permiso de delegación'}
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="rounded-[4px] border border-[#D5E2E9] divide-y divide-[#E4EEF3] overflow-hidden bg-white">
                    {activeSessions.map((s) => {
                      const isCurrent = s.deviceId === currentDeviceId;
                      return (
                        <div
                          key={s.deviceId}
                          className={`flex items-center justify-between gap-2.5 px-3 py-2.5 ${
                            isCurrent
                              ? 'bg-[#EEF7FC] border-l-[3px] border-l-[#0084B4]'
                              : 'bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <Laptop size={15} className="text-[#0084B4] shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {isCurrent && (
                                  <span
                                    className="w-2 h-2 rounded-full bg-[#389E28] shrink-0"
                                    title="Sesión actual"
                                  />
                                )}
                                <span className="text-xs font-bold text-[#222222] truncate">
                                  {s.label || 'Dispositivo'}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#778899] truncate">
                                {isCurrent ? (
                                  <>
                                    <span className="font-semibold text-[#056DA1]">
                                      Sesión actual
                                    </span>
                                    {' · '}
                                  </>
                                ) : null}
                                Última actividad: {formatShortDate(s.lastSeenAt)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyActionUid === s.deviceId}
                            onClick={() => handleDisconnectSession(s.deviceId)}
                            className={`tw-btn-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
                              isCurrent ? 'text-[#9F3A38]' : ''
                            }`}
                          >
                            {isCurrent ? 'Cerrar sesión' : 'Desconectar'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'approvals' && isPrivileged && (
              <div className="space-y-5">
                {loadingUsers && !usersLoaded ? (
                  <div className="py-10 text-center text-xs text-[#667788]">
                    Cargando cuentas...
                  </div>
                ) : (
                  <>
                    {/* Solicitudes pendientes */}
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-bold text-[#222222] uppercase tracking-wider">
                        Solicitudes pendientes de autorización ({pendingUsers.length})
                      </h3>
                      {pendingUsers.length === 0 ? (
                        <div className="p-4 rounded-[5px] border border-dashed border-[#C6D9E3] bg-[#FAFCFD] text-xs text-[#667788] text-center">
                          No hay usuarios esperando aprobación en este momento.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {pendingUsers.map((u) => (
                            <div
                              key={u.uid}
                              className="p-3 rounded-[5px] border border-[#E5C97B] bg-[#FFFDF5] flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <AvatarThumb profile={u} size="sm" />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                    <span className="text-xs font-bold text-[#222222] truncate">
                                      @{u.username}
                                    </span>
                                    <span className="text-[11px] font-semibold text-[#8A6212]">
                                      · Esperando aprobación
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[#667788] truncate">
                                    {u.email} · Registrado el {formatShortDate(u.createdAt)}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyActionUid === u.uid}
                                  onClick={() => handleApproveUser(u)}
                                  className="tw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <Check size={13} />
                                  <span>Aprobar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyActionUid === u.uid}
                                  onClick={() => handleRejectPending(u)}
                                  className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <UserX size={13} />
                                  <span>Rechazar</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Usuarios aprobados */}
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-bold text-[#222222] uppercase tracking-wider">
                        Usuarios autorizados ({approvedNormalUsers.length})
                      </h3>
                      {approvedNormalUsers.length === 0 ? (
                        <div className="p-4 rounded-[5px] border border-dashed border-[#C6D9E3] bg-[#FAFCFD] text-xs text-[#667788] text-center">
                          Aún no hay usuarios normales autorizados.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {approvedNormalUsers.map((u) => {
                            const canToggleEdit = canActorToggleEditDiary(profile, u);
                            const canTogglePdf = canActorToggleExportPdf(profile, u);
                            return (
                              <div
                                key={u.uid}
                                className="p-3 rounded-[5px] border border-[#D5E2E9] bg-[#FAFCFD] flex flex-wrap items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <AvatarThumb profile={u} size="sm" />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-bold text-[#222222]">
                                        @{u.username}
                                      </span>
                                      <RoleBadge user={u} />
                                      <span className="text-[10px] text-[#778899]">
                                        {(u.activeSessions || []).length}/4 disp.
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-[#667788] truncate">
                                      {u.email}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={!canToggleEdit || busyActionUid === u.uid}
                                    onClick={() => handleToggleFlag(u, 'canEditDiary')}
                                    title={
                                      canToggleEdit
                                        ? 'Permitir o quitar edición del diario'
                                        : 'Necesitas permiso de editor y de delegación otorgado por el Owner'
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border text-[11px] font-bold transition-colors disabled:opacity-45 ${
                                      u.canEditDiary
                                        ? 'bg-[#EBF7E8] border-[#96C78A] text-[#2B661E]'
                                        : 'tw-btn-secondary'
                                    } ${canToggleEdit ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                                  >
                                    <Pencil size={11} />
                                    <span>{u.canEditDiary ? 'Puede editar' : 'Solo lectura'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={!canTogglePdf || busyActionUid === u.uid}
                                    onClick={() => handleToggleFlag(u, 'canExportPdf')}
                                    title={
                                      canTogglePdf
                                        ? 'Permitir o quitar exportación del diario a PDF'
                                        : 'Necesitas tener permiso de exportar a PDF para otorgarlo'
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border text-[11px] font-bold transition-colors disabled:opacity-45 ${
                                      u.canExportPdf
                                        ? 'bg-[#E8F4FA] border-[#9ACCE3] text-[#05638F]'
                                        : 'tw-btn-secondary'
                                    } ${canTogglePdf ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                                  >
                                    <FileText size={11} />
                                    <span>{u.canExportPdf ? 'Exporta PDF' : 'Sin PDF'}</span>
                                  </button>

                                  {isOwner && (
                                    <button
                                      type="button"
                                      disabled={busyActionUid === u.uid}
                                      onClick={() => handlePromoteToAdmin(u)}
                                      className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      <UserPlus size={11} />
                                      <span>Hacer admin</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={busyActionUid === u.uid}
                                    onClick={() => handleRevokeUser(u)}
                                    className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    <UserX size={11} />
                                    <span>Revocar</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'admins' && isPrivileged && (
              <div className="space-y-4">
                <div className="rounded-[5px] border border-[#D5E2E9] bg-[#F4FAFD] p-3 text-xs text-[#445566] leading-relaxed">
                  <strong>Jerarquía de prioridades:</strong> El nivel <strong>#0</strong> pertenece de forma fija al Owner. Los administradores se ordenan desde <strong>#1</strong> (mayor jerarquía) hacia abajo. Solo puedes reordenar o editar administradores con un número mayor (menor jerarquía) que el tuyo.
                </div>

                {loadingUsers && !usersLoaded ? (
                  <div className="py-10 text-center text-xs text-[#667788]">
                    Cargando administradores...
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {ownerUser && (
                      <div className="p-3 rounded-[5px] border border-[#E0B84C] bg-gradient-to-b from-[#FFFDF2] to-[#FFF7DA] flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-xs font-bold text-[#6E4D00] tabular-nums w-6 text-center shrink-0">
                            #0
                          </span>
                          <AvatarThumb profile={ownerUser} size="sm" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="text-xs font-bold text-[#222222]">
                                @{ownerUser.username}
                              </span>
                              <span className="text-[#C8B272] text-xs" aria-hidden="true">
                                ·
                              </span>
                              <RoleBadge user={ownerUser} />
                            </div>
                            <p className="text-[11px] text-[#667788] truncate">
                              {ownerUser.email} · Dispositivos ilimitados
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7A5200]">
                          <Lock size={12} />
                          <span>Fijo en la cima</span>
                        </span>
                      </div>
                    )}

                    {adminDraft.length === 0 ? (
                      <div className="p-5 rounded-[5px] border border-dashed border-[#C6D9E3] bg-[#FAFCFD] text-center text-xs text-[#667788]">
                        {isOwner
                          ? 'Aún no has asignado otros administradores. Puedes promover usuarios autorizados desde la pestaña Autorizaciones.'
                          : 'No hay otros administradores registrados.'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {adminDraft.map((adm, idx) => {
                          const canManage = canActorManageTargetAdmin(profile, adm);
                          const canToggleEdit = canActorToggleEditDiary(profile, adm);
                          const canTogglePdf = canActorToggleExportPdf(profile, adm);
                          const canMoveUp =
                            canManage &&
                            idx > 0 &&
                            canActorManageTargetAdmin(profile, adminDraft[idx - 1]);
                          const canMoveDown =
                            canManage &&
                            idx < adminDraft.length - 1 &&
                            canActorManageTargetAdmin(profile, adminDraft[idx + 1]);
                          const previewHierarchy = idx + 1;

                          return (
                            <div
                              key={adm.uid}
                              draggable={canManage}
                              onDragStart={() => {
                                if (canManage) setDragAdminUid(adm.uid);
                              }}
                              onDragOver={(e) => {
                                if (!dragAdminUid || !canManage) return;
                                e.preventDefault();
                                const fromIdx = adminDraft.findIndex((a) => a.uid === dragAdminUid);
                                if (fromIdx >= 0 && fromIdx !== idx) {
                                  moveAdminInDraft(fromIdx, idx);
                                }
                              }}
                              onDragEnd={() => setDragAdminUid(null)}
                              className={`p-3 rounded-[5px] border transition-colors flex flex-wrap items-center justify-between gap-3 ${
                                canManage
                                  ? 'border-[#C6D9E3] bg-white hover:border-[#8EC1DA]'
                                  : 'border-[#E1E8ED] bg-[#F7FAFC] opacity-85'
                              } ${dragAdminUid === adm.uid ? 'ring-2 ring-[#4EB1E8]' : ''}`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`text-xs font-bold tabular-nums w-6 text-center shrink-0 ${
                                    previewHierarchy === 1 ? 'text-[#056DA1]' : 'text-[#556677]'
                                  }`}
                                >
                                  #{previewHierarchy}
                                </span>

                                {canManage ? (
                                  <GripVertical
                                    size={15}
                                    className="text-[#99AAB5] cursor-grab shrink-0"
                                  />
                                ) : (
                                  <Lock size={14} className="text-[#99AAB5] shrink-0" />
                                )}

                                <AvatarThumb profile={adm} size="sm" />

                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                    <span className="text-xs font-bold text-[#222222]">
                                      @{adm.username}
                                    </span>
                                    {adm.uid === profile.uid && (
                                      <span className="text-[11px] font-bold text-[#056DA1]">
                                        (tú)
                                      </span>
                                    )}
                                    <span className="text-[10px] text-[#778899]">
                                      · {(adm.activeSessions || []).length}/5 disp.
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[#667788] truncate">
                                    {adm.email}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {canManage && (
                                  <div className="tw-segmented">
                                    <button
                                      type="button"
                                      disabled={!canMoveUp}
                                      onClick={() => moveAdminInDraft(idx, idx - 1)}
                                      className="tw-seg-btn p-1 disabled:opacity-35 cursor-pointer"
                                      title="Subir prioridad"
                                    >
                                      <ArrowUp size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!canMoveDown}
                                      onClick={() => moveAdminInDraft(idx, idx + 1)}
                                      className="tw-seg-btn p-1 border-l border-[#B8C4CC] disabled:opacity-35 cursor-pointer"
                                      title="Bajar prioridad"
                                    >
                                      <ArrowDown size={13} />
                                    </button>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  disabled={!canToggleEdit || busyActionUid === adm.uid}
                                  onClick={() => handleToggleFlag(adm, 'canEditDiary')}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border text-[11px] font-bold disabled:opacity-45 ${
                                    adm.canEditDiary
                                      ? 'bg-[#EBF7E8] border-[#96C78A] text-[#2B661E]'
                                      : 'tw-btn-secondary'
                                  } ${canToggleEdit ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                                  title="Permiso para editar el diario"
                                >
                                  <Pencil size={11} />
                                  <span>{adm.canEditDiary ? 'Edita diario' : 'Sin edición'}</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={!canTogglePdf || busyActionUid === adm.uid}
                                  onClick={() => handleToggleFlag(adm, 'canExportPdf')}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border text-[11px] font-bold disabled:opacity-45 ${
                                    adm.canExportPdf
                                      ? 'bg-[#E8F4FA] border-[#9ACCE3] text-[#05638F]'
                                      : 'tw-btn-secondary'
                                  } ${canTogglePdf ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                                  title={
                                    canTogglePdf
                                      ? 'Permiso para exportar el diario a PDF (también permite otorgarlo a jerarquías menores)'
                                      : 'Solo el Owner o un Admin con permiso y mayor jerarquía puede cambiarlo'
                                  }
                                >
                                  <FileText size={11} />
                                  <span>{adm.canExportPdf ? 'Exporta PDF' : 'Sin PDF'}</span>
                                </button>

                                {isOwner ? (
                                  <button
                                    type="button"
                                    disabled={busyActionUid === adm.uid}
                                    onClick={() => handleToggleFlag(adm, 'canGrantEditDiary')}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border text-[11px] font-bold cursor-pointer disabled:opacity-45 ${
                                      adm.canGrantEditDiary
                                        ? 'bg-[#FFF7DC] border-[#E0C26C] text-[#7A5908]'
                                        : 'tw-btn-secondary'
                                    }`}
                                    title="Permiso para otorgar/quitar edición del diario a otros"
                                  >
                                    <Shield size={11} />
                                    <span>{adm.canGrantEditDiary ? 'Delega edición' : 'No delega'}</span>
                                  </button>
                                ) : (
                                  adm.canGrantEditDiary && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7A5908]">
                                      <Check size={11} />
                                      <span>Delega edición</span>
                                    </span>
                                  )
                                )}

                                {isOwner && (
                                  <button
                                    type="button"
                                    disabled={busyActionUid === adm.uid}
                                    onClick={() => handleDemoteAdmin(adm)}
                                    className="tw-btn-danger inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                    title="Quitar rol de administrador"
                                  >
                                    <UserMinus size={11} />
                                    <span>Quitar</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {adminOrderDirty && (
                      <div className="p-3 rounded-[5px] border border-[#9EC8DE] bg-[#EDF6FA] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1A5878]">
                          Hay cambios pendientes en el orden jerárquico.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingOrder}
                            onClick={() => {
                              const original = usersList
                                .filter((u) => u.role === 'admin')
                                .sort((a, b) => (a.hierarchy ?? 999) - (b.hierarchy ?? 999));
                              setAdminDraft(original);
                            }}
                            className="tw-btn-secondary px-3 py-1 text-xs font-bold cursor-pointer"
                          >
                            Descartar
                          </button>
                          <button
                            type="button"
                            disabled={savingOrder}
                            onClick={handleSaveAdminOrder}
                            className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            <Save size={13} />
                            <span>{savingOrder ? 'Guardando...' : 'Guardar jerarquía'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="tw-modal-footer px-3.5 sm:px-5 py-3 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={onLogout}
              className="tw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#9F3A38] cursor-pointer"
            >
              <LogOut size={13} />
              <span>Cerrar sesión</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="tw-btn-primary px-4 py-1.5 text-xs font-bold cursor-pointer"
            >
              Listo
            </button>
          </div>
        </div>
      </div>

      <ImageCropperModal
        open={Boolean(cropTarget)}
        imageSrc={cropTarget?.url || ''}
        fileName={cropTarget?.fileName || 'avatar.webp'}
        defaultAspect={1}
        preserveAlpha={true}
        title="Recortar foto de perfil"
        onApply={handleApplyAvatarCrop}
        onCancel={() => {
          setCropTarget(null);
          cleanupCropUrl();
        }}
      />
    </>
  );
}
