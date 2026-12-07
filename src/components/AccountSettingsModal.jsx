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
  ExternalLink
} from 'lucide-react';
import ImageCropperModal from './ImageCropperModal';
import {
  approveUser,
  canActorManageTargetAdmin,
  canActorToggleEditDiary,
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
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-bold border bg-[#FFF4CC] border-[#E0B84C] text-[#7A5200]">
        <Crown size={11} />
        <span>Owner · #0</span>
      </span>
    );
  }
  if (user.role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-bold border bg-[#E8F4FA] border-[#9EC8DE] text-[#056DA1]">
        <Shield size={11} />
        <span>Admin · #{user.hierarchy ?? '?'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] text-[10px] font-bold border bg-[#F4F7F9] border-[#CBD7DF] text-[#556677]">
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
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
        <div className="tw-modal max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
          <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <AvatarThumb profile={profile} size="sm" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="tw-emboss text-[16px] font-bold text-[#222222] truncate">
                    @{profile.username}
                  </h2>
                  <RoleBadge user={profile} />
                </div>
                <p className="text-[11px] text-[#667788] truncate">{profile.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer"
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>
          </div>

          <div className="tw-subbar px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="tw-segmented">
              <button
                type="button"
                onClick={() => handleSelectTab('account')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold cursor-pointer ${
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold border-l border-[#B8C4CC] cursor-pointer ${
                      activeTab === 'approvals' ? 'tw-seg-btn-active' : 'tw-seg-btn'
                    }`}
                  >
                    <Users size={13} />
                    <span>Autorizaciones</span>
                    {usersLoaded && pendingUsers.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-[#CA3731] text-white text-[10px] leading-tight">
                        {pendingUsers.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTab('admins')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold border-l border-[#B8C4CC] cursor-pointer ${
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

          <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-white">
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
                  className="rounded-[5px] border border-[#D5E2E9] bg-white p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#222222]">
                      Nombre de usuario exclusivo
                    </label>
                    {isOwner ? (
                      <span className="text-[11px] font-bold text-[#8F650E] bg-[#FFF4CC] border border-[#E0B84C] px-2 py-0.5 rounded-[3px]">
                        Owner · Sin cooldown · Puede reclamar usuarios
                      </span>
                    ) : profile.role === 'admin' ? (
                      <span className="text-[11px] font-bold text-[#056DA1] bg-[#E8F4FA] border border-[#9EC8DE] px-2 py-0.5 rounded-[3px]">
                        Admin · Sin cooldown
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#667788]">
                        Cooldown de 15 días entre cambios
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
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
                      className="tw-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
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

                {/* App Android (Capacitor · APK) */}
                <div className="rounded-[5px] border border-[#D5E2E9] bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Smartphone size={14} className="text-[#0084B4] shrink-0" />
                        <h3 className="text-xs font-bold text-[#222222]">
                          App Android (Capacitor · APK)
                        </h3>
                        <span className="px-1.5 py-0.5 rounded-[3px] border border-[#CBD7DF] bg-[#F4F7F9] text-[10px] font-bold text-[#556677] tabular-nums">
                          v{APP_VERSION}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-[3px] border text-[10px] font-bold ${
                            isNativeAndroid
                              ? 'bg-[#EBF7E8] border-[#A7D39C] text-[#2F6B21]'
                              : 'bg-[#E8F4FA] border-[#9EC8DE] text-[#056DA1]'
                          }`}
                        >
                          {isNativeAndroid ? 'En app Android' : 'Navegador web'}
                        </span>
                        {compareSemver(androidRelease.version, APP_VERSION) > 0 && (
                          <span className="px-1.5 py-0.5 rounded-[3px] border border-[#E0B84C] bg-[#FFF4CC] text-[10px] font-bold text-[#7A5200]">
                            Nueva versión v{androidRelease.version} disponible
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#667788] mt-1">
                        Descarga e instala el APK nativo (compatible con futuros Widgets en Android). Cuando haya mejoras nuevas, descarga la última versión directamente desde aquí.
                      </p>
                      {androidRelease.releaseNotes && (
                        <p className="text-[11px] text-[#334455] mt-1 bg-[#F7FAFC] border border-[#DCE7EE] rounded-[4px] px-2.5 py-1.5">
                          <strong>Novedades v{androidRelease.version}:</strong>{' '}
                          {androidRelease.releaseNotes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => setEditingApkConfig((v) => !v)}
                          className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                        >
                          <Pencil size={11} />
                          <span>{editingApkConfig ? 'Ocultar config' : 'Configurar enlace APK'}</span>
                        </button>
                      )}
                      {androidRelease.apkUrl && (
                        <a
                          href={androidRelease.apkUrl}
                          download="Mi-Diario.apk"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
                        >
                          <Download size={13} />
                          <span>
                            {compareSemver(androidRelease.version, APP_VERSION) > 0
                              ? `Actualizar APK (v${androidRelease.version})`
                              : 'Descargar APK'}
                          </span>
                          <ExternalLink size={11} className="opacity-80" />
                        </a>
                      )}
                    </div>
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
                <div className="rounded-[5px] border border-[#D5E2E9] bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E7EFF4]">
                    <div>
                      <h3 className="text-xs font-bold text-[#222222]">
                        Dispositivos conectados ({activeSessions.length} /{' '}
                        {Number.isFinite(deviceLimit) ? deviceLimit : 'Ilimitados'})
                      </h3>
                      <p className="text-[11px] text-[#667788]">
                        {isOwner
                          ? 'Como Owner puedes iniciar sesión en todos los dispositivos que necesites.'
                          : profile.role === 'admin'
                          ? 'Los administradores pueden tener hasta 5 dispositivos activos.'
                          : 'Puedes tener hasta 4 dispositivos conectados simultáneamente.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                      <span
                        className={`px-2 py-0.5 rounded-[3px] border ${
                          isOwner || profile.canEditDiary
                            ? 'bg-[#EBF7E8] border-[#A7D39C] text-[#2F6B21]'
                            : 'bg-[#F4F7F9] border-[#CBD7DF] text-[#667788]'
                        }`}
                      >
                        Editar diario: {isOwner || profile.canEditDiary ? 'Sí' : 'Solo lectura'}
                      </span>
                      {isPrivileged && (
                        <span
                          className={`px-2 py-0.5 rounded-[3px] border ${
                            isOwner || profile.canGrantEditDiary
                              ? 'bg-[#FFF7DC] border-[#E0C26C] text-[#7A5908]'
                              : 'bg-[#F4F7F9] border-[#CBD7DF] text-[#667788]'
                          }`}
                        >
                          Delegar edición: {isOwner || profile.canGrantEditDiary ? 'Sí' : 'No'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {activeSessions.map((s) => {
                      const isCurrent = s.deviceId === currentDeviceId;
                      return (
                        <div
                          key={s.deviceId}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-[4px] border border-[#E1EBF1] bg-[#FAFCFD]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Laptop size={15} className="text-[#0084B4] shrink-0" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-[#222222] truncate">
                                  {s.label || 'Dispositivo'}
                                </span>
                                {isCurrent && (
                                  <span className="px-1.5 py-0.2 rounded-[3px] bg-[#E8F4FA] border border-[#9EC8DE] text-[10px] font-bold text-[#056DA1]">
                                    Este equipo
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#778899]">
                                Última actividad: {formatShortDate(s.lastSeenAt)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyActionUid === s.deviceId}
                            onClick={() => handleDisconnectSession(s.deviceId)}
                            className="tw-btn-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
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
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-[#222222] truncate">
                                      @{u.username}
                                    </span>
                                    <span className="text-[10px] font-bold text-[#8A6212] bg-[#FCEFC7] px-1.5 py-0.5 rounded-[3px]">
                                      Esperando aprobación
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
                      <div className="p-3 rounded-[5px] border border-[#E0B84C] bg-gradient-to-b from-[#FFFDF2] to-[#FFF7DA] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="inline-flex items-center justify-center w-8 h-8 rounded-[4px] bg-[#D9A726]/20 border border-[#C69214] text-xs font-bold text-[#6E4D00] shrink-0">
                            #0
                          </span>
                          <AvatarThumb profile={ownerUser} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[#222222]">
                                @{ownerUser.username}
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
                                  className={`inline-flex items-center justify-center w-8 h-8 rounded-[4px] border text-xs font-bold tabular-nums shrink-0 ${
                                    previewHierarchy === 1
                                      ? 'bg-[#D9ECF7] border-[#7AB6D9] text-[#056DA1]'
                                      : 'bg-[#EEF3F6] border-[#C5D2DA] text-[#445566]'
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
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-bold text-[#222222]">
                                      @{adm.username}
                                    </span>
                                    {adm.uid === profile.uid && (
                                      <span className="px-1.5 py-0.2 rounded-[3px] bg-[#E8F4FA] border border-[#9EC8DE] text-[10px] font-bold text-[#056DA1]">
                                        Tú
                                      </span>
                                    )}
                                    <span className="text-[10px] text-[#778899]">
                                      {(adm.activeSessions || []).length}/5 disp.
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
                                    <span className="px-2 py-1 rounded-[3px] border bg-[#FFF7DC] border-[#E0C26C] text-[10px] font-bold text-[#7A5908]">
                                      Delega edición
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

          <div className="tw-modal-footer px-5 py-3 flex items-center justify-between gap-2 shrink-0">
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
