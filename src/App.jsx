import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Header from './components/Header';
import StatsBar from './components/StatsBar';
import HappinessChart from './components/HappinessChart';
import EventsView from './components/EventsView';
import RatingsView from './components/RatingsView';
import CharactersView from './components/CharactersView';
import EventDetailModal from './components/EventDetailModal';
import EventEditorModal from './components/EventEditorModal';
import RatingEditorModal from './components/RatingEditorModal';
import CategoryManagerModal from './components/CategoryManagerModal';
import CharacterEditorModal from './components/CharacterEditorModal';
import CharacterDetailModal from './components/CharacterDetailModal';
import ConfirmDialog from './components/ConfirmDialog';
import Toast from './components/Toast';
import { loadData, saveData } from './utils/storage';
import { DEFAULT_EVENT_CATEGORIES } from './utils/constants';
import { compareYearMonth, formatMonthLong, normalizeYearMonth } from './utils/dates';

export default function App() {
  const [data, setData] = useState({
    categories: DEFAULT_EVENT_CATEGORIES,
    ratings: [],
    events: [],
    characters: [],
    franchiseLogos: []
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState('grafica');
  const [editMode, setEditMode] = useState(false);
  const [chartRange, setChartRange] = useState({ type: 'all' });
  const [ratingsYearFilter, setRatingsYearFilter] = useState('all');

  const [detailDate, setDetailDate] = useState(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState(null);
  const [eventEditor, setEventEditor] = useState({
    open: false,
    event: null,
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
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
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
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const fetchInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const loaded = await loadData();
      setData(loaded);
    } catch (err) {
      setLoadError(err.message || 'No se pudieron cargar los datos de felicidad.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const handleToggleEditMode = () => {
    setEditMode((prev) => {
      const next = !prev;
      if (!next) {
        setEventEditor({ open: false, event: null, defaultDate: null });
        setRatingEditor({ open: false, rating: null, defaultDate: null });
        setCharacterEditor({ open: false, character: null });
        setCategoryModalOpen(false);
        setConfirmState({ open: false, kind: null, target: null, busy: false });
      }
      return next;
    });
  };

  const activeRangeForStats = useMemo(() => {
    if (activeTab === 'grafica') return chartRange;
    if (activeTab === 'ratings') {
      return ratingsYearFilter === 'all'
        ? { type: 'all' }
        : { type: 'year', year: ratingsYearFilter };
    }
    return { type: 'all' };
  }, [activeTab, chartRange, ratingsYearFilter]);

  const detailEvents = useMemo(() => {
    if (!detailDate) return [];
    const norm = normalizeYearMonth(detailDate);
    return data.events.filter((ev) => normalizeYearMonth(ev.date) === norm);
  }, [data.events, detailDate]);

  const detailRating = useMemo(() => {
    if (!detailDate) return null;
    const norm = normalizeYearMonth(detailDate);
    return data.ratings.find((r) => normalizeYearMonth(r.date) === norm) || null;
  }, [data.ratings, detailDate]);

  const selectedCharacter = useMemo(() => {
    if (!selectedCharacterId) return null;
    return data.characters.find((ch) => ch.id === selectedCharacterId) || null;
  }, [data.characters, selectedCharacterId]);

  const persistNextData = async (nextData, successMsg) => {
    const payload = {
      categories: nextData.categories ?? data.categories,
      ratings: nextData.ratings ?? data.ratings,
      events: nextData.events ?? data.events,
      characters: nextData.characters ?? data.characters,
      franchiseLogos: nextData.franchiseLogos ?? data.franchiseLogos
    };
    await saveData(payload);
    setData(payload);
    if (successMsg) {
      showToast(successMsg, 'success');
    }
  };

  const handleSaveEvent = async ({ event, ratingUpdate }) => {
    const exists = data.events.some((ev) => ev.id === event.id);
    const nextEvents = exists
      ? data.events.map((ev) => (ev.id === event.id ? event : ev))
      : [...data.events, event];

    let nextRatings = [...data.ratings];
    if (ratingUpdate) {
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
        categories: data.categories,
        ratings: nextRatings,
        events: nextEvents,
        characters: data.characters,
        franchiseLogos: data.franchiseLogos
      },
      exists ? 'Evento actualizado y guardado' : 'Evento creado y guardado'
    );
    setEventEditor({ open: false, event: null, defaultDate: null });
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
        categories: data.categories,
        ratings: nextRatings,
        events: data.events,
        characters: data.characters,
        franchiseLogos: data.franchiseLogos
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

    const nextEvents = data.events.map((ev) => {
      const mapping = ev.category ? renameByOldName.get(ev.category) : null;
      if (!mapping) return ev;

      const updatedCategory = mapping.newName;
      const shouldUpdateColor =
        mapping.oldColor &&
        ev.color &&
        ev.color.toLowerCase() === mapping.oldColor.toLowerCase();

      return {
        ...ev,
        category: updatedCategory,
        color: shouldUpdateColor ? mapping.newColor : ev.color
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
        ratings: data.ratings,
        events: nextEvents,
        characters: data.characters,
        franchiseLogos: data.franchiseLogos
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
        }
      } else {
        nextLogos.push({
          id: `logo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: logoName,
          url: logoUrl
        });
      }
    }

    await persistNextData(
      {
        categories: data.categories,
        ratings: data.ratings,
        events: data.events,
        characters: nextCharacters,
        franchiseLogos: nextLogos
      },
      exists ? 'Personaje actualizado y guardado' : 'Personaje agregado y guardado'
    );
    setCharacterEditor({ open: false, character: null });
  };

  const handleDeleteFranchiseLogo = async (logoId) => {
    const nextLogos = data.franchiseLogos.filter((l) => l.id !== logoId);
    await persistNextData(
      {
        categories: data.categories,
        ratings: data.ratings,
        events: data.events,
        characters: data.characters,
        franchiseLogos: nextLogos
      },
      'Logo eliminado de guardados'
    );
  };

  const handleReorderCharacters = async (nextCharacters) => {
    await persistNextData(
      {
        categories: data.categories,
        ratings: data.ratings,
        events: data.events,
        characters: nextCharacters,
        franchiseLogos: data.franchiseLogos
      },
      'Orden de personajes guardado'
    );
  };

  const handleConfirmDelete = async () => {
    if (!confirmState.target) return;
    setConfirmState((prev) => ({ ...prev, busy: true }));

    try {
      if (confirmState.kind === 'event') {
        const nextEvents = data.events.filter((ev) => ev.id !== confirmState.target.id);
        await persistNextData(
          {
            categories: data.categories,
            ratings: data.ratings,
            events: nextEvents,
            characters: data.characters,
            franchiseLogos: data.franchiseLogos
          },
          'Evento eliminado'
        );
      } else if (confirmState.kind === 'rating') {
        const targetDate = normalizeYearMonth(confirmState.target.date);
        const nextRatings = data.ratings.filter(
          (r) => normalizeYearMonth(r.date) !== targetDate
        );
        await persistNextData(
          {
            categories: data.categories,
            ratings: nextRatings,
            events: data.events,
            characters: data.characters,
            franchiseLogos: data.franchiseLogos
          },
          'Rating eliminado'
        );
      } else if (confirmState.kind === 'character') {
        const nextCharacters = data.characters.filter(
          (ch) => ch.id !== confirmState.target.id
        );
        await persistNextData(
          {
            categories: data.categories,
            ratings: data.ratings,
            events: data.events,
            characters: nextCharacters,
            franchiseLogos: data.franchiseLogos
          },
          'Personaje eliminado'
        );
      }
      setConfirmState({ open: false, kind: null, target: null, busy: false });
    } catch (err) {
      showToast(err.message || 'No se pudo eliminar el registro', 'error');
      setConfirmState((prev) => ({ ...prev, busy: false }));
    }
  };

  return (
    <div className="tw-sky-bg min-h-screen text-[#333333] flex flex-col">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        eventsCount={data.events.length}
        ratingsCount={data.ratings.length}
        charactersCount={data.characters.length}
        editMode={editMode}
        onToggleEditMode={handleToggleEditMode}
        onNewEvent={() =>
          setEventEditor({ open: true, event: null, defaultDate: null })
        }
        onNewRating={() =>
          setRatingEditor({ open: true, rating: null, defaultDate: null })
        }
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
              {activeTab !== 'personajes' && (
                <StatsBar ratings={data.ratings} activeRange={activeRangeForStats} />
              )}

              {activeTab === 'grafica' && (
                <HappinessChart
                  ratings={data.ratings}
                  events={data.events}
                  categories={data.categories}
                  editMode={editMode}
                  rangeFilter={chartRange}
                  onRangeChange={setChartRange}
                  onManageCategories={() => setCategoryModalOpen(true)}
                  onSelectDate={(date) => setDetailDate(normalizeYearMonth(date))}
                />
              )}

              {activeTab === 'eventos' && (
                <EventsView
                  events={data.events}
                  ratings={data.ratings}
                  categories={data.categories}
                  editMode={editMode}
                  onManageCategories={() => setCategoryModalOpen(true)}
                  onViewDate={(date) => setDetailDate(normalizeYearMonth(date))}
                  onCreateEvent={() =>
                    setEventEditor({ open: true, event: null, defaultDate: null })
                  }
                  onEditEvent={(ev) =>
                    setEventEditor({ open: true, event: ev, defaultDate: null })
                  }
                  onDeleteEvent={(ev) =>
                    setConfirmState({ open: true, kind: 'event', target: ev, busy: false })
                  }
                />
              )}

              {activeTab === 'ratings' && (
                <RatingsView
                  ratings={data.ratings}
                  events={data.events}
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
            </>
          )}
        </div>
      </main>

      <EventDetailModal
        selectedDate={detailDate}
        events={detailEvents}
        rating={detailRating}
        editMode={editMode}
        onClose={() => setDetailDate(null)}
        onAddEvent={(date) =>
          setEventEditor({ open: true, event: null, defaultDate: date })
        }
        onEditEvent={(ev) =>
          setEventEditor({ open: true, event: ev, defaultDate: null })
        }
        onDeleteEvent={(ev) =>
          setConfirmState({ open: true, kind: 'event', target: ev, busy: false })
        }
        onEditRating={(date, rating) =>
          setRatingEditor({ open: true, rating: rating || null, defaultDate: date })
        }
      />

      <EventEditorModal
        open={eventEditor.open}
        initialEvent={eventEditor.event}
        defaultDate={eventEditor.defaultDate}
        ratings={data.ratings}
        categories={data.categories}
        onManageCategories={() => setCategoryModalOpen(true)}
        onSave={handleSaveEvent}
        onDiscard={() =>
          setEventEditor({ open: false, event: null, defaultDate: null })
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
        events={data.events}
        onSave={handleSaveCategories}
        onDiscard={() => setCategoryModalOpen(false)}
      />

      <ConfirmDialog
        open={confirmState.open}
        busy={confirmState.busy}
        title={
          confirmState.kind === 'event'
            ? '¿Eliminar este evento?'
            : confirmState.kind === 'character'
            ? '¿Eliminar este personaje?'
            : '¿Eliminar este rating?'
        }
        message={
          confirmState.kind === 'event'
            ? `Se eliminará "${confirmState.target?.title}" de forma inmediata y permanente.`
            : confirmState.kind === 'character'
            ? `Se eliminará "${confirmState.target?.name}" de tus personajes favoritos de forma inmediata.`
            : `Se eliminará el rating de felicidad de ${formatMonthLong(
                confirmState.target?.date
              )}.`
        }
        onConfirm={handleConfirmDelete}
        onCancel={() =>
          setConfirmState({ open: false, kind: null, target: null, busy: false })
        }
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
