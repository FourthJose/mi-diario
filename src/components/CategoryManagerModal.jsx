import React, { useState, useEffect, useMemo } from 'react';
import { X, Save, Plus, Trash2 } from 'lucide-react';

export default function CategoryManagerModal({
  open,
  categories = [],
  occurrences = [],
  items = null,
  itemLabelSingular = 'acontecimiento',
  itemLabelPlural = 'acontecimientos',
  title = 'Gestionar categorías',
  onSave,
  onDiscard
}) {
  const usageItems = items ?? occurrences;
  const [drafts, setDrafts] = useState([]);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#0084B4');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setDrafts(
      categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        color: cat.color,
        originalName: cat.name,
        originalColor: cat.color
      }))
    );
    setNewName('');
    setNewColor('#0084B4');
    setError('');
    setSaving(false);
  }, [open, categories]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onDiscard();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onDiscard]);

  const usageByOriginalName = useMemo(() => {
    const map = new Map();
    usageItems.forEach((item) => {
      if (item?.category) {
        map.set(item.category, (map.get(item.category) || 0) + 1);
      }
    });
    return map;
  }, [usageItems]);

  if (!open) return null;

  const handleAddCategory = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Escribe un nombre para la nueva categoría.');
      return;
    }
    const duplicate = drafts.some(
      (d) => d.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setError(`Ya existe una categoría llamada "${trimmed}".`);
      return;
    }

    setError('');
    setDrafts((prev) => [
      ...prev,
      {
        id: `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        color: newColor,
        originalName: null,
        originalColor: null
      }
    ]);
    setNewName('');
    setNewColor('#0084B4');
  };

  const handleUpdateDraft = (id, patch) => {
    setError('');
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleRemoveDraft = (draft) => {
    const count = draft.originalName ? usageByOriginalName.get(draft.originalName) || 0 : 0;
    if (count > 0 || drafts.length <= 1) return;
    setError('');
    setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = drafts.map((d) => ({ ...d, name: d.name.trim() }));

    if (cleaned.some((d) => !d.name)) {
      setError('Ninguna categoría puede tener el nombre vacío.');
      return;
    }

    const seen = new Set();
    for (const d of cleaned) {
      const key = d.name.toLowerCase();
      if (seen.has(key)) {
        setError(`Nombre de categoría duplicado: "${d.name}".`);
        return;
      }
      seen.add(key);
    }

    setSaving(true);
    setError('');
    try {
      await onSave(cleaned);
    } catch (err) {
      setError(err.message || 'No se pudieron guardar las categorías.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="tw-modal max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {title}
            </h2>
            <p className="text-[11px] text-[#666666] mt-0.5">
              Crea, renombra o cambia el color de las categorías. Se guardan al pulsar Guardar.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onDiscard}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 bg-white">
          {error && (
            <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
              {error}
            </div>
          )}

          <div className="p-3.5 rounded-[5px] bg-[#F5FAFC] border border-[#D5E2E9] space-y-2">
            <p className="text-xs font-bold text-[#333333]">Nueva categoría</p>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                title="Color de la categoría"
                className="w-9 h-9 rounded-[4px] border border-[#CCCCCC] bg-white p-0.5 cursor-pointer shrink-0"
              />
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCategory();
                  }
                }}
                placeholder="Ej. Viajes, Logros académicos..."
                className="tw-input flex-1 px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="tw-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold cursor-pointer shrink-0"
              >
                <Plus size={14} />
                <span>Agregar</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#E8EEF2] border border-[#D5E2E9] rounded-[5px] overflow-hidden">
            {drafts.map((cat) => {
              const count = cat.originalName
                ? usageByOriginalName.get(cat.originalName) || 0
                : 0;
              const canDelete = count === 0 && drafts.length > 1;
              const deleteTitle =
                drafts.length <= 1
                  ? 'Debe existir al menos una categoría'
                  : count > 0
                  ? `En uso por ${count} ${count === 1 ? itemLabelSingular : itemLabelPlural}`
                  : 'Eliminar categoría';

              return (
                <div
                  key={cat.id}
                  className="px-3.5 py-2.5 flex items-center gap-2.5 bg-white hover:bg-[#FAFCFD]"
                >
                  <input
                    type="color"
                    value={cat.color}
                    onChange={(e) => handleUpdateDraft(cat.id, { color: e.target.value })}
                    title="Cambiar color"
                    className="w-8 h-8 rounded-[4px] border border-[#CCCCCC] bg-white p-0.5 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={cat.name}
                    onChange={(e) => handleUpdateDraft(cat.id, { name: e.target.value })}
                    className="tw-input flex-1 px-2.5 py-1.5 text-xs sm:text-sm font-medium"
                  />
                  <span className="text-[11px] font-semibold text-[#777777] w-24 text-right shrink-0">
                    {count} {count === 1 ? itemLabelSingular : itemLabelPlural}
                  </span>
                  <button
                    type="button"
                    disabled={!canDelete}
                    onClick={() => handleRemoveDraft(cat)}
                    title={deleteTitle}
                    className={`p-1.5 rounded-[4px] border transition-colors shrink-0 ${
                      canDelete
                        ? 'tw-btn-danger cursor-pointer'
                        : 'border-[#E5E5E5] bg-[#F5F5F5] text-[#BBBBBB] cursor-not-allowed'
                    }`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onDiscard}
            className="tw-btn-secondary px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            Descartar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Save size={14} />
            <span>{saving ? 'Guardando...' : 'Guardar'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
