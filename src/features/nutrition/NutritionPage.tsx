import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  Flame,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { db } from '../../db/dexie';
import { CORE_MEAL_BLOCKS } from '../../domain/defaults';
import { shiftDateKey } from '../../domain/logicalDate';
import type {
  FoodState,
  MealBlockId,
  MealEntry,
  UserProfile,
} from '../../domain/types';
import { repositories } from '../../repositories';
import { DarkSelect } from '../../components/ui/DarkSelect';
import { FastingTimerCard } from './FastingTimerCard';
import { FoodPickerModal } from './FoodPickerModal';
import { GeminiMealModal } from './GeminiMealModal';

interface NutritionPageProps {
  date: string;
  profile: UserProfile;
}

const STATE_BADGE: Record<FoodState, string> = {
  raw: 'Crudo',
  cooked: 'Cocido',
  packaged: 'Envasado',
};

export function NutritionPage({ date, profile }: NutritionPageProps) {
  const entries = useLiveQuery(
    () => db.mealEntries.where('date').equals(date).toArray(),
    [date],
  );

  const [extraBlocks, setExtraBlocks] = useState<
    Array<{ id: MealBlockId; label: string }>
  >([]);
  const [expandedBlocks, setExpandedBlocks] = useState<Record<string, boolean>>({});
  const [pickerTarget, setPickerTarget] = useState<{
    blockId: MealBlockId;
    blockLabel: string;
  } | null>(null);
  const [aiTarget, setAiTarget] = useState<{
    blockId: MealBlockId;
    blockLabel: string;
  } | null>(null);
  const [editingEntry, setEditingEntry] = useState<{
    entry: MealEntry;
    baseGrams: number;
    baseKcal: number;
    baseP: number;
    baseC: number;
    baseF: number;
    autoScale: boolean;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  const allBlocks = useMemo(() => {
    const map = new Map<MealBlockId, string>();
    for (const b of CORE_MEAL_BLOCKS) {
      map.set(b.id, b.label);
    }
    for (const b of extraBlocks) {
      map.set(b.id, b.label);
    }
    for (const entry of entries ?? []) {
      if (!map.has(entry.blockId)) {
        map.set(entry.blockId, entry.blockLabel || 'Colación');
      }
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [extraBlocks, entries]);

  const totals = useMemo(() => {
    const list = entries ?? [];
    return {
      kcal: Math.round(list.reduce((s, e) => s + e.kcal, 0)),
      proteinG: Math.round(list.reduce((s, e) => s + e.proteinG, 0) * 10) / 10,
      carbsG: Math.round(list.reduce((s, e) => s + e.carbsG, 0) * 10) / 10,
      fatG: Math.round(list.reduce((s, e) => s + e.fatG, 0) * 10) / 10,
    };
  }, [entries]);

  async function handleCopyFromYesterday(blockId?: MealBlockId, label?: string) {
    const yesterday = shiftDateKey(date, -1);
    const copied = await repositories.meals.copyBlockFromDate(
      yesterday,
      date,
      blockId,
    );
    if (copied.length === 0) {
      showToast(
        label
          ? `No había registros en ${label} ayer.`
          : 'No había comidas registradas ayer.',
      );
    } else {
      showToast(
        `Copiados ${copied.length} alimento(s) desde ayer${label ? ` a ${label}` : ''}.`,
      );
    }
  }

  async function handleSaveBlockAsTemplate(
    blockId: MealBlockId,
    blockLabel: string,
    blockEntries: MealEntry[],
  ) {
    if (blockEntries.length === 0) return;
    const defaultName = `${blockLabel}: ${blockEntries[0].name}${
      blockEntries.length > 1 ? ` +${blockEntries.length - 1}` : ''
    }`;
    const name = window.prompt(
      'Nombre de la plantilla / comida favorita:',
      defaultName,
    );
    if (!name?.trim()) return;

    const now = new Date().toISOString();
    await repositories.meals.saveTemplate({
      id: `tpl-${crypto.randomUUID()}`,
      name: name.trim(),
      defaultBlockId: blockId,
      items: blockEntries.map((e) => ({
        foodId: e.foodId,
        name: e.name,
        grams: e.grams,
        state: e.state,
        oilFree: e.oilFree,
        kcal: e.kcal,
        proteinG: e.proteinG,
        carbsG: e.carbsG,
        fatG: e.fatG,
      })),
      totalKcal: blockEntries.reduce((s, e) => s + e.kcal, 0),
      totalProteinG: blockEntries.reduce((s, e) => s + e.proteinG, 0),
      totalCarbsG: blockEntries.reduce((s, e) => s + e.carbsG, 0),
      totalFatG: blockEntries.reduce((s, e) => s + e.fatG, 0),
      createdAt: now,
      updatedAt: now,
    });
    showToast(`Plantilla "${name.trim()}" guardada.`);
  }

  function handleAddSnackBlock() {
    const num = extraBlocks.length + 1;
    const label = `Colación ${num}`;
    const id = `snack_extra_${Date.now()}`;
    setExtraBlocks((prev) => [...prev, { id, label }]);
    setPickerTarget({ blockId: id, blockLabel: label });
  }

  function openEditEntry(entry: MealEntry) {
    setEditingEntry({
      entry: { ...entry },
      baseGrams: Math.max(1, entry.grams),
      baseKcal: entry.kcal,
      baseP: entry.proteinG,
      baseC: entry.carbsG,
      baseF: entry.fatG,
      autoScale: true,
    });
  }

  async function handleSaveEditedEntry(e: FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    const { entry } = editingEntry;
    await repositories.meals.updateEntry(entry.id, {
      name: entry.name.trim() || 'Alimento',
      grams: Math.max(1, Math.round(entry.grams)),
      state: entry.state,
      oilFree: entry.oilFree,
      kcal: Math.max(0, Math.round(entry.kcal)),
      proteinG: Math.max(0, Math.round(entry.proteinG * 10) / 10),
      carbsG: Math.max(0, Math.round(entry.carbsG * 10) / 10),
      fatG: Math.max(0, Math.round(entry.fatG * 10) / 10),
    });
    setEditingEntry(null);
    showToast('Alimento actualizado.');
  }

  const remainingKcal = profile.targetKcal - totals.kcal;

  return (
    <div className="space-y-3 lg:space-y-5">
      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200">
          {toast}
        </div>
      )}

      {/* Top Row: Fasting Timer + Daily Macros Summary side-by-side on desktop */}
      <div className="space-y-3 lg:grid lg:grid-cols-12 lg:items-start lg:gap-5 lg:space-y-0">
        <div className="lg:order-2 lg:col-span-5">
          {/* Intermittent Fasting Timer Card */}
          <FastingTimerCard />
        </div>

        {/* Daily Macros Header */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 lg:order-1 lg:col-span-7 lg:p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-zinc-400">Resumen nutricional</p>
              <p className="text-lg font-black tabular-nums text-zinc-50 lg:text-xl">
                {totals.kcal}{' '}
                <span className="text-xs font-medium text-zinc-400">
                  / {profile.targetKcal} kcal
                </span>
              </p>
            </div>
            <span
              className={`shrink-0 rounded-xl px-2.5 py-1 text-xs font-bold tabular-nums ${
                remainingKcal >= 0
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {remainingKcal >= 0
                ? `Restan ${remainingKcal}`
                : `+${Math.abs(remainingKcal)} extra`}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-xs lg:gap-2.5">
            <div className="rounded-xl bg-zinc-950 px-1.5 py-1.5 lg:py-2">
              <span className="text-[10px] text-zinc-400">Proteína</span>
              <p className="text-xs font-bold tabular-nums text-emerald-400 lg:text-sm">
                {Math.round(totals.proteinG)}/{profile.targetProteinG}g
              </p>
            </div>
            <div className="rounded-xl bg-zinc-950 px-1.5 py-1.5 lg:py-2">
              <span className="text-[10px] text-zinc-400">Carbos</span>
              <p className="text-xs font-bold tabular-nums text-sky-400 lg:text-sm">
                {Math.round(totals.carbsG)}/{profile.targetCarbsG}g
              </p>
            </div>
            <div className="rounded-xl bg-zinc-950 px-1.5 py-1.5 lg:py-2">
              <span className="text-[10px] text-zinc-400">Grasas</span>
              <p className="text-xs font-bold tabular-nums text-amber-400 lg:text-sm">
                {Math.round(totals.fatG)}/{profile.targetFatG}g
              </p>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5 lg:gap-2">
            <button
              type="button"
              onClick={() => void handleCopyFromYesterday()}
              className="flex h-9 items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 text-[11px] font-bold text-zinc-200 hover:border-zinc-700 active:scale-95"
            >
              <Copy className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span className="truncate">Copiar ayer</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setAiTarget({ blockId: 'lunch', blockLabel: 'Almuerzo' })
              }
              className="flex h-9 items-center justify-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20 active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">IA Gemini</span>
            </button>
            <button
              type="button"
              onClick={handleAddSnackBlock}
              className="flex h-9 items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 text-[11px] font-bold text-zinc-200 hover:border-zinc-700 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate">Colación</span>
            </button>
          </div>
        </section>
      </div>

      {/* Meal Blocks: stacked on mobile, 2-column grid on desktop */}
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
      {allBlocks.map((block) => {
        const blockEntries = (entries ?? []).filter(
          (e) => e.blockId === block.id,
        );
        const blockKcal = Math.round(
          blockEntries.reduce((s, e) => s + e.kcal, 0),
        );
        const blockP =
          Math.round(blockEntries.reduce((s, e) => s + e.proteinG, 0) * 10) / 10;
        const blockC =
          Math.round(blockEntries.reduce((s, e) => s + e.carbsG, 0) * 10) / 10;
        const blockF =
          Math.round(blockEntries.reduce((s, e) => s + e.fatG, 0) * 10) / 10;
        const isExpanded = Boolean(expandedBlocks[block.id]);

        return (
          <section
            key={block.id}
            className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate text-sm font-bold text-zinc-100">
                    {block.label}
                  </h2>
                  {blockEntries.length > 0 && (
                    <span className="shrink-0 rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-400">
                      {blockEntries.length}
                    </span>
                  )}
                </div>
                {blockEntries.length === 0 && (
                  <p className="truncate text-[11px] tabular-nums text-zinc-500">
                    Sin registros aún
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {blockEntries.length > 0 && (
                  <button
                    type="button"
                    title="Guardar bloque como plantilla favorita"
                    onClick={() =>
                      void handleSaveBlockAsTemplate(
                        block.id,
                        block.label,
                        blockEntries,
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-amber-400 hover:border-amber-500/40"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title={`Copiar ${block.label} de ayer`}
                  onClick={() =>
                    void handleCopyFromYesterday(block.id, block.label)
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={`Agregar a ${block.label} con IA`}
                  onClick={() =>
                    setAiTarget({ blockId: block.id, blockLabel: block.label })
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPickerTarget({
                      blockId: block.id,
                      blockLabel: block.label,
                    })
                  }
                  className="flex h-8 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Añadir
                </button>
              </div>
            </div>

            {/* Compact Macro Summary for the block */}
            {blockEntries.length > 0 && (
              <div className="mt-3 space-y-2">
                <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-zinc-950/90 p-2 text-center">
                  <div>
                    <span className="flex items-center justify-center gap-0.5 text-[10px] text-zinc-400">
                      <Flame className="h-2.5 w-2.5 text-amber-400" />
                      Kcal
                    </span>
                    <p className="text-xs font-black tabular-nums text-zinc-50">
                      {blockKcal}
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] text-zinc-400">Prot</span>
                    <p className="text-xs font-bold tabular-nums text-emerald-400">
                      {blockP}g
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] text-zinc-400">Carbs</span>
                    <p className="text-xs font-bold tabular-nums text-sky-400">
                      {blockC}g
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] text-zinc-400">Grasa</span>
                    <p className="text-xs font-bold tabular-nums text-amber-400">
                      {blockF}g
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExpandedBlocks((prev) => ({
                      ...prev,
                      [block.id]: !prev[block.id],
                    }))
                  }
                  className="flex w-full items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-zinc-400 hover:bg-zinc-950/60 hover:text-zinc-200"
                >
                  {isExpanded ? (
                    <>
                      Ocultar alimentos <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      Ver / editar ({blockEntries.length}{' '}
                      {blockEntries.length === 1 ? 'alimento' : 'alimentos'}){' '}
                      <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>

                {isExpanded && (
                  <div className="space-y-2 border-t border-zinc-800/80 pt-2">
                    {blockEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/90 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-zinc-100">
                            {entry.name}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                            <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-semibold tabular-nums text-zinc-200">
                              {entry.grams}g
                            </span>
                            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-400">
                              {STATE_BADGE[entry.state]}
                            </span>
                            {entry.oilFree && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                                Sin aceite
                              </span>
                            )}
                            <span className="tabular-nums text-zinc-400">
                              P {entry.proteinG} · C {entry.carbsG} · G{' '}
                              {entry.fatG}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="mr-1 text-xs font-bold tabular-nums text-zinc-100">
                            {Math.round(entry.kcal)} kcal
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditEntry(entry)}
                            aria-label="Editar alimento"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-emerald-300"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void repositories.meals.deleteEntry(entry.id)
                            }
                            aria-label="Eliminar alimento"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-900 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
      </div>

      {/* Edit Logged Meal Entry Modal */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center">
          <form
            onSubmit={(e) => void handleSaveEditedEntry(e)}
            className="max-h-[88dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4 modal-safe-bottom"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-100">
                Editar alimento registrado
              </h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block">
              <span className="text-[11px] text-zinc-400">Nombre</span>
              <input
                type="text"
                required
                value={editingEntry.entry.name}
                onChange={(e) =>
                  setEditingEntry({
                    ...editingEntry,
                    entry: { ...editingEntry.entry, name: e.target.value },
                  })
                }
                className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100"
              />
            </label>

            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-zinc-400">Gramos</span>
                <input
                  type="number"
                  min={0}
                  value={editingEntry.entry.grams > 0 ? editingEntry.entry.grams : ''}
                  onFocus={(e) => {
                    const el = e.currentTarget;
                    el.select();
                    window.setTimeout(() => {
                      if (document.activeElement === el) el.select();
                    }, 0);
                  }}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const parsed = Number(raw);
                    const nextG =
                      raw.trim() !== '' && Number.isFinite(parsed) && parsed > 0
                        ? parsed
                        : 0;
                    if (nextG > 0 && editingEntry.autoScale && editingEntry.baseGrams > 0) {
                      const ratio = nextG / editingEntry.baseGrams;
                      setEditingEntry({
                        ...editingEntry,
                        entry: {
                          ...editingEntry.entry,
                          grams: nextG,
                          kcal: Math.round(editingEntry.baseKcal * ratio),
                          proteinG:
                            Math.round(editingEntry.baseP * ratio * 10) / 10,
                          carbsG:
                            Math.round(editingEntry.baseC * ratio * 10) / 10,
                          fatG: Math.round(editingEntry.baseF * ratio * 10) / 10,
                        },
                      });
                    } else {
                      setEditingEntry({
                        ...editingEntry,
                        entry: { ...editingEntry.entry, grams: nextG },
                      });
                    }
                  }}
                  className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 text-sm font-bold tabular-nums text-zinc-100"
                />
              </label>

              <div className="block">
                <span className="text-[11px] text-zinc-400">Estado</span>
                <DarkSelect<FoodState>
                  title="Estado del alimento"
                  value={editingEntry.entry.state}
                  onChange={(next) =>
                    setEditingEntry({
                      ...editingEntry,
                      entry: {
                        ...editingEntry.entry,
                        state: next,
                      },
                    })
                  }
                  options={[
                    { value: 'raw', label: 'Crudo' },
                    { value: 'cooked', label: 'Cocido' },
                    { value: 'packaged', label: 'Envasado' },
                  ]}
                  className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100"
                />
              </div>

              <div className="flex flex-col justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setEditingEntry({
                      ...editingEntry,
                      entry: {
                        ...editingEntry.entry,
                        oilFree: !editingEntry.entry.oilFree,
                      },
                    })
                  }
                  className={`h-10 rounded-xl border text-[11px] font-semibold ${
                    editingEntry.entry.oilFree
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {editingEntry.entry.oilFree ? 'Sin aceite' : 'Con aceite'}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-zinc-400">
              <input
                type="checkbox"
                checked={editingEntry.autoScale}
                onChange={(e) =>
                  setEditingEntry({
                    ...editingEntry,
                    autoScale: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-emerald-500"
              />
              Recalcular macros proporcionalmente al cambiar gramos
            </label>

            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { key: 'kcal', label: 'Kcal' },
                  { key: 'proteinG', label: 'Prot g' },
                  { key: 'carbsG', label: 'Carbs g' },
                  { key: 'fatG', label: 'Grasa g' },
                ] as const
              ).map((f) => (
                <label key={f.key} className="block">
                  <span className="text-[10px] text-zinc-400">{f.label}</span>
                  <input
                    type="number"
                    step="0.1"
                    value={editingEntry.entry[f.key]}
                    onChange={(e) =>
                      setEditingEntry({
                        ...editingEntry,
                        entry: {
                          ...editingEntry.entry,
                          [f.key]: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                    className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-2 text-xs font-bold tabular-nums text-zinc-100"
                  />
                </label>
              ))}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="h-11 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-bold text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-11 flex-1 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {pickerTarget && (
        <FoodPickerModal
          date={date}
          blockId={pickerTarget.blockId}
          blockLabel={pickerTarget.blockLabel}
          onClose={() => setPickerTarget(null)}
        />
      )}

      {aiTarget && (
        <GeminiMealModal
          date={date}
          blockId={aiTarget.blockId}
          blockLabel={aiTarget.blockLabel}
          onClose={() => setAiTarget(null)}
        />
      )}
    </div>
  );
}
