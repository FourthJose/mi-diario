import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { BarChart3, CalendarDays, Gauge, TrendingUp } from 'lucide-react';
import Header from './components/Header';
import StatsBar from './components/StatsBar';
import HappinessChart from './components/HappinessChart';
import OccurrencesView from './components/OccurrencesView';
import RatingsView from './components/RatingsView';
import CharactersView from './components/CharactersView';
import GoalsView from './components/GoalsView';
import OccurrenceDetailModal from './components/OccurrenceDetailModal';
import OccurrenceEditorModal from './components/OccurrenceEditorModal';
import RatingEditorModal from './components/RatingEditorModal';
import CategoryManagerModal from './components/CategoryManagerModal';
import CharacterEditorModal from './components/CharacterEditorModal';
import CharacterDetailModal from './components/CharacterDetailModal';
import GoalEditorModal from './components/GoalEditorModal';
import GoalDetailModal from './components/GoalDetailModal';
import AgendaView from './components/AgendaView';
import ThoughtsView from './components/ThoughtsView';
import AccountSettingsModal from './components/AccountSettingsModal';
import AuthView from './components/AuthView';
import PendingApprovalView from './components/PendingApprovalView';
import DeviceLimitView from './components/DeviceLimitView';
import ConfirmDialog from './components/ConfirmDialog';
import Toast from './components/Toast';
import { auth } from './utils/firebase';
import {
  completeGoogleRedirectIfAny,
  getCachedAgendaDefaultView,
  getCachedAgendaWeekStart,
  logoutCurrentDevice,
  revokeDeviceSession,
  syncUserProfileAndSession
} from './utils/authService';
import { loadData, resetStorageCache, saveData } from './utils/storage';
import { clearScheduleWidget, syncScheduleWidget } from './utils/widgetBridge';
import { clearAgendaNotifications, syncAgendaNotifications } from './utils/notificationBridge';
import { exportDiaryToPdf } from './utils/pdfExport';
import { DEFAULT_OCCURRENCE_CATEGORIES, DEFAULT_GOAL_CATEGORIES } from './utils/constants';
import { compareYearMonth, formatMonthLong, getGoalStatus, normalizeYearMonth } from './utils/dates';
import { formatFullDateSpanish, getTodayIso } from './utils/agenda';
import { stripHtmlToText } from './utils/html';

const ACTIVE_TAB_STORAGE_KEY = 'mi_diario_active_tab_v1';
const TRAYECTORIA_SUBTAB_STORAGE_KEY = 'mi_diario_trayectoria_subtab_v1';
const VALID_MAIN_TABS = new Set([
  'pensamientos',
  'objetivos',
  'agenda',
  'trayectoria',
  'personajes'
]);
const VALID_TRAYECTORIA_SUBTABS = new Set(['grafica', 'acontecimientos', 'ratings']);

function getInitialTabState() {
  let tab = 'pensamientos';
  let subTab = 'grafica';
  try {
    if (typeof localStorage !== 'undefined') {
      const savedSub = localStorage.getItem(TRAYECTORIA_SUBTAB_STORAGE_KEY);
      if (VALID_TRAYECTORIA_SUBTABS.has(savedSub)) {
        subTab = savedSub;
      }
      const savedTab = localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
      if (VALID_MAIN_TABS.has(savedTab)) {
        tab = savedTab;
      } else if (VALID_TRAYECTORIA_SUBTABS.has(savedTab)) {
        tab = 'trayectoria';
        subTab = savedTab;
      }
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
  return { tab, subTab };
}

const EMPTY_DATA = {
  categories: DEFAULT_OCCURRENCE_CATEGORIES,
  goalCategories: DEFAULT_GOAL_CATEGORIES,
  ratings: [],
  occurrences: [],
  goals: [],
  characters: [],
  franchiseLogos: [],
  schedules: [],
  agendaEvents: [],
  dailyThoughts: []
};

export default function App() {
  const [authState, setAuthState] = useState({
    status: 'loading', // 'loading' | 'unauthenticated' | 'pending' | 'device_limit' | 'ready' | 'error'
    firebaseUser: null,
    profile: null,
    deviceId: '',
    limit: 4,
    error: ''
  });
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const [data, setData] = useState(EMPTY_DATA);
  const dataRef = useRef(EMPTY_DATA);
  const confirmedDataRef = useRef(EMPTY_DATA);
  const saveSeqRef = useRef(0);
  const pendingSavesRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState(() => getInitialTabState().tab);
  const [trayectoriaSubTab, setTrayectoriaSubTab] = useState(() => getInitialTabState().subTab);
  const [editMode, setEditMode] = useState(false);
  const [chartRange, setChartRange] = useState({ type: 'all' });
  const [ratingsYearFilter, setRatingsYearFilter] = useState('all');
  const [selectedThoughtDate, setSelectedThoughtDate] = useState(() => getTodayIso());

  const [detailDate, setDetailDate] = useState(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState(null);
  const [selectedGoalId, setSelectedGoalId] = useState(null);
  const [occurrenceEditor, setOccurrenceEditor] = useState({
    open: false,
    occurrence: null,
    defaultDate: null
  });
  const [ratingEditor, setRatingEditor] = useState({
    open: false,
    rating: null,
    defaultDate: null
  });
  const [characterEditor, setCharacterEditor] = useState({
    open: false,
    character: null
  });
  const [goalEditor, setGoalEditor] = useState({
    open: false,
    goal: null
  });
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [goalCategoryModalOpen, setGoalCategoryModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfExportStage, setPdfExportStage] = useState('');
  const [confirmState, setConfirmState] = useState({
    open: false,
    kind: null,
    target: null,
    busy: false
  });
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
        localStorage.setItem(TRAYECTORIA_SUBTAB_STORAGE_KEY, trayectoriaSubTab);
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, [activeTab, trayectoriaSubTab]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const agendaWeekStart = Number.isInteger(authState.profile?.agendaWeekStart)
    ? authState.profile.agendaWeekStart
    : getCachedAgendaWeekStart();

  useEffect(() => {
    if (authState.status === 'ready' && authState.profile) {
      if (!loading) {
        syncScheduleWidget({
          profile: authState.profile,
          schedules: data.schedules,
          weekStartDay: agendaWeekStart
        });
        syncAgendaNotifications({
          profile: authState.profile,
          schedules: data.schedules,
          agendaEvents: data.agendaEvents,
          weekStartDay: agendaWeekStart
        });
      }
      return;
    }

    if (
      authState.status === 'unauthenticated' ||
      authState.status === 'pending' ||
      authState.status === 'device_limit'
    ) {
      clearScheduleWidget(authState.status);
      clearAgendaNotifications();
    }
  }, [
    authState.status,
    authState.profile,
    loading,
    data.schedules,
    data.agendaEvents,
    agendaWeekStart
  ]);

  const canEditDiary = Boolean(
    authState.status === 'ready' &&
      (authState.profile?.role === 'owner' || authState.profile?.canEditDiary === true)
  );
  const canEditDiaryRef = useRef(canEditDiary);
  canEditDiaryRef.current = canEditDiary;

  const canExportPdf = Boolean(
    authState.status === 'ready' &&
      (authState.profile?.role === 'owner' ||
        (authState.profile?.approved === true && authState.profile?.canExportPdf === true))
  );

  const fetchInitialData = useCallback(async () => {
    setLoadError('');
    let hydratedFromCache = false;
    setLoading(true);
    try {
      const loaded = await loadData({
        onCacheHit: (cached) => {
          hydratedFromCache = true;
          const { _autoDeactivatedFutureOccurrences: _cachedAuto, ...cleanCached } = cached;
          dataRef.current = cleanCached;
          confirmedDataRef.current = cleanCached;
          setData(cleanCached);
          setLoading(false);
        }
      });
      const {
        _autoDeactivatedFutureOccurrences,
        _fromCacheUnchanged,
        ...cleanPayload
      } = loaded;

      if (!_fromCacheUnchanged || !hydratedFromCache) {
        dataRef.current = cleanPayload;
        confirmedDataRef.current = cleanPayload;
        setData(cleanPayload);
      }

      if (_autoDeactivatedFutureOccurrences && canEditDiaryRef.current) {
        saveData(cleanPayload, { changedKeys: ['occurrences'] }).catch(() => {});
      }
    } catch (err) {
      if (!hydratedFromCache) {
        setLoadError(err.message || 'No se pudieron cargar los datos de felicidad.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAuthSession = useCallback(async (firebaseUser) => {
    if (!firebaseUser) {
      resetStorageCache({ clearPersistent: true });
      dataRef.current = EMPTY_DATA;
      confirmedDataRef.current = EMPTY_DATA;
      setData(EMPTY_DATA);
      setEditMode(false);
      setAccountModalOpen(false);
      setAuthState({
        status: 'unauthenticated',
        firebaseUser: null,
        profile: null,
        deviceId: '',
        limit: 4,
        error: ''
      });
      return;
    }

    try {
      const synced = await syncUserProfileAndSession(firebaseUser);
      setAuthState({
        status: synced.status,
        firebaseUser,
        profile: synced.profile,
        deviceId: synced.deviceId,
        limit: synced.limit || 4,
        error: ''
      });
    } catch (err) {
      setAuthState({
        status: 'error',
        firebaseUser,
        profile: null,
        deviceId: '',
        limit: 4,
        error: err?.message || 'No se pudo verificar tu cuenta en Firebase.'
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    completeGoogleRedirectIfAny();
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      await refreshAuthSession(fbUser);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [refreshAuthSession]);

  useEffect(() => {
    if (authState.status === 'ready') {
      fetchInitialData();
    }
  }, [authState.status, authState.profile?.uid, fetchInitialData]);

  useEffect(() => {
    if (!canEditDiary && editMode) {
      setEditMode(false);
      setOccurrenceEditor({ open: false, occurrence: null, defaultDate: null });
      setRatingEditor({ open: false, rating: null, defaultDate: null });
      setCharacterEditor({ open: false, character: null });
      setGoalEditor({ open: false, goal: null });
      setCategoryModalOpen(false);
      setGoalCategoryModalOpen(false);
      setConfirmState({ open: false, kind: null, target: null, busy: false });
    }
  }, [canEditDiary, editMode]);

  const handleToggleEditMode = () => {
    if (!canEditDiary) return;
    setEditMode((prev) => {
      const next = !prev;
      if (!next) {
        setOccurrenceEditor({ open: false, occurrence: null, defaultDate: null });
        setRatingEditor({ open: false, rating: null, defaultDate: null });
        setCharacterEditor({ open: false, character: null });
        setGoalEditor({ open: false, goal: null });
        setCategoryModalOpen(false);
        setGoalCategoryModalOpen(false);
        setConfirmState({ open: false, kind: null, target: null, busy: false });
      }
      return next;
    });
  };

  const handleLogout = async () => {
    const uid = authState.profile?.uid || authState.firebaseUser?.uid;
    setAccountModalOpen(false);
    setEditMode(false);
    setDetailDate(null);
    setSelectedCharacterId(null);
    setSelectedGoalId(null);
    resetStorageCache({ clearPersistent: true });
    dataRef.current = EMPTY_DATA;
    confirmedDataRef.current = EMPTY_DATA;
    setData(EMPTY_DATA);
    await logoutCurrentDevice(uid);
  };

  const handleReplaceDevice = async (targetDeviceId) => {
    if (!authState.profile?.uid) return;
    const updated = await revokeDeviceSession(authState.profile.uid, targetDeviceId, {
      alsoRegisterCurrent: true
    });
    setAuthState((prev) => ({
      ...prev,
      status: 'ready',
      profile: updated
    }));
  };

  const activeRangeForStats = useMemo(() => {
    if (activeTab === 'trayectoria' && trayectoriaSubTab === 'grafica') return chartRange;
    if (activeTab === 'trayectoria' && trayectoriaSubTab === 'ratings') {
      return ratingsYearFilter === 'all'
        ? { type: 'all' }
        : { type: 'year', year: ratingsYearFilter };
    }
    return { type: 'all' };
  }, [activeTab, trayectoriaSubTab, chartRange, ratingsYearFilter]);

  const detailOccurrences = useMemo(() => {
    if (!detailDate) return [];
    const norm = normalizeYearMonth(detailDate);
    return data.occurrences.filter((occ) => normalizeYearMonth(occ.date) === norm);
  }, [data.occurrences, detailDate]);

  const detailRating = useMemo(() => {
    if (!detailDate) return null;
    const norm = normalizeYearMonth(detailDate);
    return data.ratings.find((r) => normalizeYearMonth(r.date) === norm) || null;
  }, [data.ratings, detailDate]);

  const selectedCharacter = useMemo(() => {
    if (!selectedCharacterId) return null;
    return data.characters.find((ch) => ch.id === selectedCharacterId) || null;
  }, [data.characters, selectedCharacterId]);

  const selectedCharacterRank = useMemo(() => {
    if (!selectedCharacterId) return null;
    const idx = data.characters.findIndex((ch) => ch.id === selectedCharacterId);
    return idx >= 0 ? idx + 1 : null;
  }, [data.characters, selectedCharacterId]);

  const selectedGoal = useMemo(() => {
    if (!selectedGoalId) return null;
    return data.goals.find((g) => g.id === selectedGoalId) || null;
  }, [data.goals, selectedGoalId]);

  const persistNextData = async (nextData, successMsg) => {
    if (!canEditDiaryRef.current) {
      throw new Error('No tienes permisos para editar el diario.');
    }
    const prevBase = dataRef.current;
    const changedKeys = Object.keys(nextData);
    const payload = {
      categories: nextData.categories ?? prevBase.categories,
      goalCategories: nextData.goalCategories ?? prevBase.goalCategories,
      ratings: nextData.ratings ?? prevBase.ratings,
      occurrences: nextData.occurrences ?? prevBase.occurrences,
      goals: nextData.goals ?? prevBase.goals,
      characters: nextData.characters ?? prevBase.characters,
      franchiseLogos: nextData.franchiseLogos ?? prevBase.franchiseLogos,
      schedules: nextData.schedules ?? prevBase.schedules,
      agendaEvents: nextData.agendaEvents ?? prevBase.agendaEvents,
      dailyThoughts: nextData.dailyThoughts ?? prevBase.dailyThoughts
    };

    const seq = ++saveSeqRef.current;
    pendingSavesRef.current += 1;

    // Actualización optimista inmediata para cero latencia percibida
    dataRef.current = payload;
    setData(payload);
    if (successMsg) {
      showToast(successMsg, 'success');
    }

    saveData(payload, { changedKeys })
      .then(() => {
        pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
        confirmedDataRef.current = payload;
      })
      .catch((err) => {
        pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
        if (seq === saveSeqRef.current || pendingSavesRef.current === 0) {
          dataRef.current = confirmedDataRef.current;
          setData(confirmedDataRef.current);
          showToast(
            err?.message || 'No se pudieron guardar los cambios en la nube.',
            'error'
          );
        }
      });
  };
  const persistNextDataRef = useRef(persistNextData);
  persistNextDataRef.current = persistNextData;

  const handleSaveOccurrence = async ({ occurrence, ratingUpdate }) => {
    const exists = data.occurrences.some((occ) => occ.id === occurrence.id);
    const nextOccurrences = exists
      ? data.occurrences.map((occ) => (occ.id === occurrence.id ? occurrence : occ))
      : [...data.occurrences, occurrence];

    let nextRatings = null;
    if (ratingUpdate) {
      nextRatings = [...data.ratings];
      const norm = normalizeYearMonth(ratingUpdate.date);
      const idx = nextRatings.findIndex((r) => normalizeYearMonth(r.date) === norm);
      if (idx >= 0) {
        nextRatings[idx] = { date: norm, happiness: ratingUpdate.happiness };
      } else {
        nextRatings.push({ date: norm, happiness: ratingUpdate.happiness });
      }
      nextRatings.sort((a, b) => compareYearMonth(a.date, b.date));
    }

    await persistNextData(
      {
        occurrences: nextOccurrences,
        ...(nextRatings ? { ratings: nextRatings } : {})
      },
      exists ? 'Acontecimiento actualizado y guardado' : 'Acontecimiento creado y guardado'
    );
    setOccurrenceEditor({ open: false, occurrence: null, defaultDate: null });
  };

  const handleSaveRating = async ({ originalDate, date, happiness }) => {
    const norm = normalizeYearMonth(date);
    let nextRatings = data.ratings.filter((r) => {
      const rDate = normalizeYearMonth(r.date);
      if (originalDate && rDate === originalDate) return false;
      if (rDate === norm) return false;
      return true;
    });
    nextRatings.push({ date: norm, happiness });
    nextRatings.sort((a, b) => compareYearMonth(a.date, b.date));

    await persistNextData(
      {
        ratings: nextRatings
      },
      'Rating de felicidad guardado'
    );
    setRatingEditor({ open: false, rating: null, defaultDate: null });
  };

  const handleSaveCategories = async (draftCategories) => {
    const renameByOldName = new Map();
    draftCategories.forEach((cat) => {
      if (cat.originalName) {
        renameByOldName.set(cat.originalName, {
          newName: cat.name,
          newColor: cat.color,
          oldColor: cat.originalColor
        });
      }
    });

    const nextOccurrences = data.occurrences.map((occ) => {
      const mapping = occ.category ? renameByOldName.get(occ.category) : null;
      if (!mapping) return occ;

      const updatedCategory = mapping.newName;
      const shouldUpdateColor =
        mapping.oldColor &&
        occ.color &&
        occ.color.toLowerCase() === mapping.oldColor.toLowerCase();

      return {
        ...occ,
        category: updatedCategory,
        color: shouldUpdateColor ? mapping.newColor : occ.color
      };
    });

    const cleanCategories = draftCategories.map(({ id, name, color }) => ({
      id,
      name,
      color
    }));

    await persistNextData(
      {
        categories: cleanCategories,
        occurrences: nextOccurrences
      },
      'Categorías actualizadas y guardadas'
    );
    setCategoryModalOpen(false);
  };

  const handleSaveCharacter = async (characterPayload) => {
    const exists = data.characters.some((ch) => ch.id === characterPayload.id);
    const nextCharacters = exists
      ? data.characters.map((ch) =>
          ch.id === characterPayload.id ? characterPayload : ch
        )
      : [...data.characters, characterPayload];

    let nextLogos = [...data.franchiseLogos];
    let logosChanged = false;
    if (characterPayload.sourceType === 'image' && characterPayload.sourceLogo) {
      const logoUrl = characterPayload.sourceLogo.trim();
      const logoName = (characterPayload.source || '').trim() || 'Sin nombre';
      const existingIdx = nextLogos.findIndex((l) => l.url === logoUrl);
      if (existingIdx >= 0) {
        if (
          logoName !== 'Sin nombre' &&
          (!nextLogos[existingIdx].name || nextLogos[existingIdx].name === 'Sin nombre')
        ) {
          nextLogos[existingIdx] = { ...nextLogos[existingIdx], name: logoName };
          logosChanged = true;
        }
      } else {
        nextLogos.push({
          id: `logo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: logoName,
          url: logoUrl
        });
        logosChanged = true;
      }
    }

    await persistNextData(
      {
        characters: nextCharacters,
        ...(logosChanged ? { franchiseLogos: nextLogos } : {})
      },
      exists ? 'Personaje actualizado y guardado' : 'Personaje agregado y guardado'
    );
    setCharacterEditor({ open: false, character: null });
  };

  const handleDeleteFranchiseLogo = async (logoId) => {
    const nextLogos = data.franchiseLogos.filter((l) => l.id !== logoId);
    await persistNextData(
      {
        franchiseLogos: nextLogos
      },
      'Logo eliminado de guardados'
    );
  };

  const handleReorderCharacters = async (nextCharacters) => {
    await persistNextData(
      {
        characters: nextCharacters
      },
      'Orden de personajes guardado'
    );
  };

  const handleSaveGoal = async (goalPayload) => {
    const exists = data.goals.some((g) => g.id === goalPayload.id);
    const nextGoals = exists
      ? data.goals.map((g) => (g.id === goalPayload.id ? goalPayload : g))
      : [...data.goals, goalPayload];

    await persistNextData(
      {
        goals: nextGoals
      },
      exists ? 'Objetivo actualizado y guardado' : 'Objetivo creado y guardado'
    );
    setGoalEditor({ open: false, goal: null });
  };

  const handleChangeGoalStatus = async (goal, explicitStatus) => {
    const current = getGoalStatus(goal);
    const nextStatus =
      explicitStatus === 'pending' || explicitStatus === 'completed' || explicitStatus === 'failed'
        ? explicitStatus
        : current === 'pending'
        ? 'completed'
        : current === 'completed'
        ? 'failed'
        : 'pending';

    const nextGoals = data.goals.map((g) =>
      g.id === goal.id
        ? { ...g, status: nextStatus, completed: nextStatus === 'completed' }
        : g
    );
    const toastMsg =
      nextStatus === 'completed'
        ? 'Objetivo marcado como completado'
        : nextStatus === 'failed'
        ? 'Objetivo marcado como fallido'
        : 'Objetivo marcado como pendiente';

    await persistNextData(
      {
        goals: nextGoals
      },
      toastMsg
    );
  };

  const handleSaveGoalCategories = async (draftCategories) => {
    const renameByOldName = new Map();
    draftCategories.forEach((cat) => {
      if (cat.originalName) {
        renameByOldName.set(cat.originalName, {
          newName: cat.name,
          newColor: cat.color,
          oldColor: cat.originalColor
        });
      }
    });

    const nextGoals = data.goals.map((g) => {
      const mapping = g.category ? renameByOldName.get(g.category) : null;
      if (!mapping) return g;

      const updatedCategory = mapping.newName;
      const shouldUpdateColor =
        mapping.oldColor &&
        g.color &&
        g.color.toLowerCase() === mapping.oldColor.toLowerCase();

      return {
        ...g,
        category: updatedCategory,
        color: shouldUpdateColor ? mapping.newColor : g.color
      };
    });

    const cleanCategories = draftCategories.map(({ id, name, color }) => ({
      id,
      name,
      color
    }));

    await persistNextData(
      {
        goalCategories: cleanCategories,
        goals: nextGoals
      },
      'Categorías de objetivos actualizadas'
    );
    setGoalCategoryModalOpen(false);
  };

  const handleSaveSchedules = async (nextSchedules, toastMsg) => {
    await persistNextData({ schedules: nextSchedules }, toastMsg);
  };

  const handleSaveAgendaEvents = async (nextAgendaEvents, toastMsg) => {
    await persistNextData({ agendaEvents: nextAgendaEvents }, toastMsg);
  };

  const handleExportDiaryPdf = async () => {
    if (exportingPdf || !canExportPdf) return;
    setExportingPdf(true);
    setPdfExportStage('Preparando exportación...');
    try {
      const res = await exportDiaryToPdf({
        currentData: data,
        profile: authState.profile,
        onProgress: (stage) => setPdfExportStage(stage || '')
      });
      showToast(
        res?.platform === 'native'
          ? res.savedLocation
            ? `PDF guardado en ${res.savedLocation} (${res.fileName})`
            : `PDF listo (${res.fileName})`
          : `Diario exportado a ${res?.fileName || 'PDF'}`,
        'success'
      );
    } catch (err) {
      showToast(err?.message || 'No se pudo exportar el diario a PDF.', 'error');
    } finally {
      setExportingPdf(false);
      setPdfExportStage('');
    }
  };

  const handleSaveDailyThought = useCallback(
    async (dateIso, htmlContent, { silent = false } = {}) => {
      if (!dateIso || !canEditDiaryRef.current) return;
      const currentThoughts = dataRef.current.dailyThoughts || [];
      const existing = currentThoughts.find((t) => t.date === dateIso) || null;
      const rawHtml = String(htmlContent || '');
      const isEmpty = stripHtmlToText(rawHtml).trim().length === 0 && !/<hr\b/i.test(rawHtml);

      if (isEmpty) {
        if (!existing) return;
        const nextThoughts = currentThoughts.filter((t) => t.date !== dateIso);
        await persistNextDataRef.current(
          { dailyThoughts: nextThoughts },
          silent ? '' : 'Entrada eliminada'
        );
        return;
      }

      if (existing && existing.content === rawHtml) {
        return;
      }

      const nowIso = new Date().toISOString();
      const nextEntry = {
        date: dateIso,
        content: rawHtml,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const nextThoughts = existing
        ? currentThoughts.map((t) => (t.date === dateIso ? nextEntry : t))
        : [nextEntry, ...currentThoughts].sort((a, b) => b.date.localeCompare(a.date));

      await persistNextDataRef.current(
        { dailyThoughts: nextThoughts },
        silent ? '' : 'Entrada guardada'
      );
    },
    []
  );

  const handleRequestDeleteDailyThought = (dateIso) => {
    setConfirmState({ open: true, kind: 'thought', target: { date: dateIso }, busy: false });
  };

  const handleConfirmDelete = async () => {
    if (!confirmState.target) return;
    setConfirmState((prev) => ({ ...prev, busy: true }));

    try {
      if (confirmState.kind === 'occurrence') {
        const deletedId = confirmState.target.id;
        const nextOccurrences = data.occurrences.filter((occ) => occ.id !== deletedId);
        let goalsChanged = false;
        const nextGoals = data.goals.map((g) => {
          if (Array.isArray(g.occurrenceIds) && g.occurrenceIds.includes(deletedId)) {
            goalsChanged = true;
            return { ...g, occurrenceIds: g.occurrenceIds.filter((id) => id !== deletedId) };
          }
          return g;
        });
        await persistNextData(
          {
            occurrences: nextOccurrences,
            ...(goalsChanged ? { goals: nextGoals } : {})
          },
          'Acontecimiento eliminado'
        );
      } else if (confirmState.kind === 'rating') {
        const targetDate = normalizeYearMonth(confirmState.target.date);
        const nextRatings = data.ratings.filter(
          (r) => normalizeYearMonth(r.date) !== targetDate
        );
        await persistNextData(
          {
            ratings: nextRatings
          },
          'Rating eliminado'
        );
      } else if (confirmState.kind === 'character') {
        const nextCharacters = data.characters.filter(
          (ch) => ch.id !== confirmState.target.id
        );
        await persistNextData(
          {
            characters: nextCharacters
          },
          'Personaje eliminado'
        );
      } else if (confirmState.kind === 'goal') {
        const deletedGoalId = confirmState.target.id;
        const nextGoals = data.goals.filter((g) => g.id !== deletedGoalId);
        await persistNextData(
          {
            goals: nextGoals
          },
          'Objetivo eliminado'
        );
        if (selectedGoalId === deletedGoalId) {
          setSelectedGoalId(null);
        }
      } else if (confirmState.kind === 'thought') {
        const targetDate = confirmState.target.date;
        const nextThoughts = (dataRef.current.dailyThoughts || []).filter(
          (t) => t.date !== targetDate
        );
        await persistNextData(
          {
            dailyThoughts: nextThoughts
          },
          'Entrada eliminada'
        );
      }
      setConfirmState({ open: false, kind: null, target: null, busy: false });
    } catch (err) {
      showToast(err.message || 'No se pudo eliminar el registro', 'error');
      setConfirmState((prev) => ({ ...prev, busy: false }));
    }
  };

  if (authState.status === 'loading') {
    return (
      <div className="tw-sky-bg min-h-screen text-[#333333] flex items-center justify-center p-4">
        <div className="tw-shell max-w-sm w-full">
          <div className="tw-card p-8 text-center text-sm font-semibold text-[#556677]">
            Verificando sesión...
          </div>
        </div>
      </div>
    );
  }

  if (authState.status === 'error') {
    return (
      <div className="tw-sky-bg min-h-screen text-[#333333] flex items-center justify-center p-4">
        <div className="tw-shell max-w-md w-full">
          <div className="tw-card p-6 text-center space-y-3">
            <p className="text-sm font-bold text-[#9F3A38]">{authState.error}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => refreshAuthSession(authState.firebaseUser)}
                className="tw-btn-primary px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="tw-btn-secondary px-4 py-1.5 text-xs font-bold cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (authState.status === 'unauthenticated') {
    return <AuthView />;
  }

  if (authState.status === 'pending') {
    return (
      <PendingApprovalView
        profile={authState.profile}
        onRecheckStatus={() => refreshAuthSession(authState.firebaseUser)}
        onLogout={handleLogout}
      />
    );
  }

  if (authState.status === 'device_limit') {
    return (
      <DeviceLimitView
        profile={authState.profile}
        limit={authState.limit}
        onReplaceDevice={handleReplaceDevice}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div className="tw-sky-bg min-h-screen text-[#333333] flex flex-col">
      <Header
        activeTab={activeTab}
        onTabChange={(nextTab) => {
          if (nextTab === 'pensamientos') {
            setSelectedThoughtDate(getTodayIso());
          }
          setActiveTab(nextTab);
        }}
        charactersCount={data.characters.length}
        goalsCount={data.goals.length}
        thoughtsCount={data.dailyThoughts.length}
        editMode={editMode && canEditDiary}
        canEditDiary={canEditDiary}
        canExportPdf={canExportPdf}
        exportingPdf={exportingPdf}
        pdfExportStage={pdfExportStage}
        userProfile={authState.profile}
        onOpenAccount={() => setAccountModalOpen(true)}
        onToggleEditMode={handleToggleEditMode}
        onExportPdf={handleExportDiaryPdf}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-5 py-4 sm:py-5">
        <div className="tw-shell space-y-3">
          {loading ? (
            <div className="tw-card p-16 text-center text-sm text-[#666666]">
              Cargando datos de mi diario...
            </div>
          ) : loadError ? (
            <div className="tw-card p-10 text-center space-y-3">
              <p className="text-sm font-bold text-[#BD362F]">{loadError}</p>
              <button
                type="button"
                onClick={fetchInitialData}
                className="tw-btn-primary px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'trayectoria' && (
                <>
                  <section className="tw-card overflow-hidden">
                    <div className="tw-panel-header px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-[4px] bg-gradient-to-b from-[#EAF6FC] to-[#D1EAF7] border border-[#96CBE4] text-[#056DA1] flex items-center justify-center shadow-[inset_0_1px_0_#FFFFFF] shrink-0">
                          <TrendingUp size={16} />
                        </div>
                        <div className="min-w-0">
                          <h2 className="tw-emboss text-[16px] font-bold text-[#222222] leading-tight">
                            Mi trayectoria
                          </h2>
                          <p className="text-[11px] text-[#667788] truncate">
                            Gráfica de felicidad, acontecimientos y ratings
                          </p>
                        </div>
                      </div>

                      <div className="tw-segmented">
                        {[
                          { id: 'grafica', label: 'Gráfica', icon: BarChart3 },
                          {
                            id: 'acontecimientos',
                            label: 'Acontecimientos',
                            icon: CalendarDays,
                            count: data.occurrences.length
                          },
                          {
                            id: 'ratings',
                            label: 'Ratings',
                            icon: Gauge,
                            count: data.ratings.length
                          }
                        ].map((sub, idx) => {
                          const SubIcon = sub.icon;
                          const isSubActive = trayectoriaSubTab === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => setTrayectoriaSubTab(sub.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold cursor-pointer ${
                                idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                              } ${isSubActive ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                            >
                              <SubIcon size={13} className="shrink-0" />
                              <span>{sub.label}</span>
                              {typeof sub.count === 'number' && (
                                <span
                                  className={`text-[11px] leading-none font-semibold tabular-nums ${
                                    isSubActive ? 'text-white/85' : 'text-[#5C7080]'
                                  }`}
                                >
                                  ({sub.count})
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  <StatsBar ratings={data.ratings} activeRange={activeRangeForStats} />

                  {trayectoriaSubTab === 'grafica' && (
                    <HappinessChart
                      ratings={data.ratings}
                      occurrences={data.occurrences}
                      categories={data.categories}
                      editMode={editMode}
                      rangeFilter={chartRange}
                      onRangeChange={setChartRange}
                      onManageCategories={() => setCategoryModalOpen(true)}
                      onSelectDate={(date) => setDetailDate(normalizeYearMonth(date))}
                    />
                  )}

                  {trayectoriaSubTab === 'acontecimientos' && (
                    <OccurrencesView
                      occurrences={data.occurrences}
                      ratings={data.ratings}
                      categories={data.categories}
                      editMode={editMode}
                      onManageCategories={() => setCategoryModalOpen(true)}
                      onViewDate={(date) => setDetailDate(normalizeYearMonth(date))}
                      onCreateOccurrence={() =>
                        setOccurrenceEditor({ open: true, occurrence: null, defaultDate: null })
                      }
                      onEditOccurrence={(occ) =>
                        setOccurrenceEditor({ open: true, occurrence: occ, defaultDate: null })
                      }
                      onDeleteOccurrence={(occ) =>
                        setConfirmState({ open: true, kind: 'occurrence', target: occ, busy: false })
                      }
                    />
                  )}

                  {trayectoriaSubTab === 'ratings' && (
                    <RatingsView
                      ratings={data.ratings}
                      occurrences={data.occurrences}
                      editMode={editMode}
                      yearFilter={ratingsYearFilter}
                      onYearFilterChange={setRatingsYearFilter}
                      onViewDate={(date) => setDetailDate(normalizeYearMonth(date))}
                      onCreateRating={() =>
                        setRatingEditor({ open: true, rating: null, defaultDate: null })
                      }
                      onEditRating={(rating) =>
                        setRatingEditor({ open: true, rating, defaultDate: null })
                      }
                      onDeleteRating={(rating) =>
                        setConfirmState({ open: true, kind: 'rating', target: rating, busy: false })
                      }
                    />
                  )}
                </>
              )}

              {activeTab === 'personajes' && (
                <CharactersView
                  characters={data.characters}
                  editMode={editMode}
                  onSelectCharacter={(ch) => setSelectedCharacterId(ch.id)}
                  onCreateCharacter={() =>
                    setCharacterEditor({ open: true, character: null })
                  }
                  onEditCharacter={(ch) =>
                    setCharacterEditor({ open: true, character: ch })
                  }
                  onDeleteCharacter={(ch) =>
                    setConfirmState({ open: true, kind: 'character', target: ch, busy: false })
                  }
                  onReorderCharacters={handleReorderCharacters}
                />
              )}

              {activeTab === 'objetivos' && (
                <GoalsView
                  goals={data.goals}
                  goalCategories={data.goalCategories}
                  occurrences={data.occurrences}
                  editMode={editMode}
                  onManageCategories={() => setGoalCategoryModalOpen(true)}
                  onCycleStatus={(g) => handleChangeGoalStatus(g)}
                  onViewGoal={(g) => setSelectedGoalId(g.id)}
                  onCreateGoal={() => setGoalEditor({ open: true, goal: null })}
                  onEditGoal={(g) => setGoalEditor({ open: true, goal: g })}
                  onDeleteGoal={(g) =>
                    setConfirmState({ open: true, kind: 'goal', target: g, busy: false })
                  }
                />
              )}

              {activeTab === 'agenda' && (
                <AgendaView
                  schedules={data.schedules}
                  agendaEvents={data.agendaEvents}
                  dailyThoughts={data.dailyThoughts}
                  editMode={editMode && canEditDiary}
                  canEditDiary={canEditDiary}
                  defaultView={
                    authState.profile?.agendaDefaultView || getCachedAgendaDefaultView()
                  }
                  weekStartDay={agendaWeekStart}
                  onSaveSchedules={handleSaveSchedules}
                  onSaveAgendaEvents={handleSaveAgendaEvents}
                  onOpenThoughtDate={(isoDate) => {
                    setSelectedThoughtDate(isoDate);
                    setActiveTab('pensamientos');
                  }}
                  onShowToast={showToast}
                />
              )}

              {activeTab === 'pensamientos' && (
                <ThoughtsView
                  dailyThoughts={data.dailyThoughts}
                  selectedDate={selectedThoughtDate}
                  onSelectDate={setSelectedThoughtDate}
                  editMode={editMode && canEditDiary}
                  onSaveThought={handleSaveDailyThought}
                  onDeleteThought={handleRequestDeleteDailyThought}
                />
              )}
            </>
          )}
        </div>
      </main>

      <GoalDetailModal
        goal={selectedGoal}
        occurrences={data.occurrences}
        editMode={editMode}
        suspended={Boolean(detailDate) || goalEditor.open || confirmState.open}
        onClose={() => setSelectedGoalId(null)}
        onChangeStatus={handleChangeGoalStatus}
        onEditGoal={(g) => setGoalEditor({ open: true, goal: g })}
        onDeleteGoal={(g) =>
          setConfirmState({ open: true, kind: 'goal', target: g, busy: false })
        }
        onViewOccurrenceDate={(date) => setDetailDate(normalizeYearMonth(date))}
      />

      <OccurrenceDetailModal
        selectedDate={detailDate}
        occurrences={detailOccurrences}
        rating={detailRating}
        editMode={editMode}
        onClose={() => setDetailDate(null)}
        onAddOccurrence={(date) =>
          setOccurrenceEditor({ open: true, occurrence: null, defaultDate: date })
        }
        onEditOccurrence={(occ) =>
          setOccurrenceEditor({ open: true, occurrence: occ, defaultDate: null })
        }
        onDeleteOccurrence={(occ) =>
          setConfirmState({ open: true, kind: 'occurrence', target: occ, busy: false })
        }
        onEditRating={(date, rating) =>
          setRatingEditor({ open: true, rating: rating || null, defaultDate: date })
        }
      />

      <OccurrenceEditorModal
        open={occurrenceEditor.open}
        initialOccurrence={occurrenceEditor.occurrence}
        defaultDate={occurrenceEditor.defaultDate}
        ratings={data.ratings}
        categories={data.categories}
        onManageCategories={() => setCategoryModalOpen(true)}
        onSave={handleSaveOccurrence}
        onDiscard={() =>
          setOccurrenceEditor({ open: false, occurrence: null, defaultDate: null })
        }
      />

      <RatingEditorModal
        open={ratingEditor.open}
        initialRating={ratingEditor.rating}
        defaultDate={ratingEditor.defaultDate}
        existingRatings={data.ratings}
        onSave={handleSaveRating}
        onDiscard={() =>
          setRatingEditor({ open: false, rating: null, defaultDate: null })
        }
      />

      <CharacterEditorModal
        open={characterEditor.open}
        initialCharacter={characterEditor.character}
        franchiseLogos={data.franchiseLogos}
        onDeleteFranchiseLogo={handleDeleteFranchiseLogo}
        onSave={handleSaveCharacter}
        onDiscard={() => setCharacterEditor({ open: false, character: null })}
      />

      <CharacterDetailModal
        character={selectedCharacter}
        rank={selectedCharacterRank}
        editMode={editMode}
        suspended={characterEditor.open || confirmState.open}
        onClose={() => setSelectedCharacterId(null)}
        onEditCharacter={(ch) =>
          setCharacterEditor({ open: true, character: ch })
        }
        onDeleteCharacter={(ch) =>
          setConfirmState({ open: true, kind: 'character', target: ch, busy: false })
        }
      />

      <CategoryManagerModal
        open={categoryModalOpen}
        categories={data.categories}
        occurrences={data.occurrences}
        itemLabelSingular="acontecimiento"
        itemLabelPlural="acontecimientos"
        title="Gestionar categorías de acontecimientos"
        onSave={handleSaveCategories}
        onDiscard={() => setCategoryModalOpen(false)}
      />

      <GoalEditorModal
        open={goalEditor.open}
        initialGoal={goalEditor.goal}
        categories={data.goalCategories}
        occurrences={data.occurrences}
        onManageCategories={() => setGoalCategoryModalOpen(true)}
        onSave={handleSaveGoal}
        onDiscard={() => setGoalEditor({ open: false, goal: null })}
      />

      <CategoryManagerModal
        open={goalCategoryModalOpen}
        categories={data.goalCategories}
        items={data.goals}
        itemLabelSingular="objetivo"
        itemLabelPlural="objetivos"
        title="Gestionar categorías de objetivos"
        onSave={handleSaveGoalCategories}
        onDiscard={() => setGoalCategoryModalOpen(false)}
      />

      <ConfirmDialog
        open={confirmState.open}
        busy={confirmState.busy}
        title={
          confirmState.kind === 'occurrence'
            ? '¿Eliminar este acontecimiento?'
            : confirmState.kind === 'character'
            ? '¿Eliminar este personaje?'
            : confirmState.kind === 'goal'
            ? '¿Eliminar este objetivo?'
            : confirmState.kind === 'thought'
            ? '¿Eliminar esta entrada de Mis pensamientos?'
            : '¿Eliminar este rating?'
        }
        message={
          confirmState.kind === 'occurrence'
            ? `Se eliminará "${confirmState.target?.title}" de forma inmediata y permanente.`
            : confirmState.kind === 'character'
            ? `Se eliminará "${confirmState.target?.name}" de tus personajes favoritos de forma inmediata.`
            : confirmState.kind === 'goal'
            ? `Se eliminará el objetivo "${confirmState.target?.title}" de forma inmediata y permanente.`
            : confirmState.kind === 'thought'
            ? `Se eliminará la entrada del ${formatFullDateSpanish(
                confirmState.target?.date
              )} de forma inmediata y permanente.`
            : `Se eliminará el rating de felicidad de ${formatMonthLong(
                confirmState.target?.date
              )}.`
        }
        onConfirm={handleConfirmDelete}
        onCancel={() =>
          setConfirmState({ open: false, kind: null, target: null, busy: false })
        }
      />

      <AccountSettingsModal
        open={accountModalOpen}
        profile={authState.profile}
        currentDeviceId={authState.deviceId}
        canExportPdf={canExportPdf}
        exportingPdf={exportingPdf}
        pdfExportStage={pdfExportStage}
        onExportDiaryPdf={handleExportDiaryPdf}
        onClose={() => setAccountModalOpen(false)}
        onProfileUpdated={(nextProfile) =>
          setAuthState((prev) => ({ ...prev, profile: nextProfile }))
        }
        onLogout={handleLogout}
        onShowToast={showToast}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
