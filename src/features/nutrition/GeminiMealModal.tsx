import { Camera, Check, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import type { FoodState, MealBlockId, MealEntry } from '../../domain/types';
import { repositories } from '../../repositories';
import { DarkSelect } from '../../components/ui/DarkSelect';
import {
  analyzeMealWithGemini,
  type AiDetectedFood,
} from '../../services/geminiNutrition';

interface GeminiMealModalProps {
  date: string;
  blockId: MealBlockId;
  blockLabel: string;
  onClose: () => void;
}

export function GeminiMealModal({
  date,
  blockId,
  blockLabel,
  onClose,
}: GeminiMealModalProps) {
  const [promptText, setPromptText] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mandatory human-validation step before saving!
  const [draftItems, setDraftItems] = useState<AiDetectedFood[] | null>(null);
  const [saveToLibrary, setSaveToLibrary] = useState(false);

  function handleImageSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setImageFile(file);
    if (file) {
      const url = URL.createObjectURL(file);
      setImagePreviewUrl(url);
    } else {
      setImagePreviewUrl(null);
    }
  }

  async function handleAnalyze() {
    if (!promptText.trim() && !imageFile) {
      setError('Escribe tu comida o sube la foto de una etiqueta nutricional.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const detected = await analyzeMealWithGemini({
        text: promptText,
        imageFile,
      });
      setDraftItems(detected);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al analizar con Gemini.',
      );
    } finally {
      setLoading(false);
    }
  }

  function updateItem(id: string, patch: Partial<AiDetectedFood>) {
    setDraftItems((prev) =>
      prev ? prev.map((it) => (it.id === id ? { ...it, ...patch } : it)) : prev,
    );
  }

  function removeItem(id: string) {
    setDraftItems((prev) => (prev ? prev.filter((it) => it.id !== id) : prev));
  }

  async function handleConfirmAndSave() {
    if (!draftItems || draftItems.length === 0) return;
    const nowIso = new Date().toISOString();

    const entries: MealEntry[] = draftItems.map((it) => ({
      id: crypto.randomUUID(),
      date,
      blockId,
      blockLabel,
      name: it.name,
      grams: it.grams,
      state: it.state,
      oilFree: it.oilFree,
      kcal: it.kcal,
      proteinG: it.proteinG,
      carbsG: it.carbsG,
      fatG: it.fatG,
      source: 'ai',
      createdAt: nowIso,
    }));

    await repositories.meals.addEntriesBulk(entries);

    if (saveToLibrary) {
      for (const it of draftItems) {
        const factor = it.grams > 0 ? 100 / it.grams : 1;
        await repositories.foods.upsert({
          id: `ai-${crypto.randomUUID()}`,
          name: it.name,
          source: 'ai',
          state: it.state,
          oilFreeDefault: it.oilFree,
          kcalPer100g: Math.round(it.kcal * factor),
          proteinPer100g: Math.round(it.proteinG * factor * 10) / 10,
          carbsPer100g: Math.round(it.carbsG * factor * 10) / 10,
          fatPer100g: Math.round(it.fatG * factor * 10) / 10,
          servingSizeG: it.grams,
          isFavorite: false,
          useCount: 1,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
    onClose();
  }

  const totalKcal = (draftItems ?? []).reduce((s, i) => s + i.kcal, 0);
  const totalP = (draftItems ?? []).reduce((s, i) => s + i.proteinG, 0);
  const totalC = (draftItems ?? []).reduce((s, i) => s + i.carbsG, 0);
  const totalF = (draftItems ?? []).reduce((s, i) => s + i.fatG, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center">
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 sm:rounded-3xl lg:max-w-xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Asistente IA → {blockLabel}
              </h3>
              <p className="text-[11px] text-zinc-400">
                JSON estricto + validación humana obligatoria
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 modal-safe-bottom">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {!draftItems ? (
            <>
              <label className="block">
                <span className="text-xs font-semibold text-zinc-300">
                  Describe tu comida (texto libre)
                </span>
                <textarea
                  rows={4}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder='Ej. "almorcé 300 g de pechuga cruda en airfryer sin aceite, 180 g de arroz blanco cocido y lechuga"'
                  className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                />
              </label>

              <div>
                <span className="block text-xs font-semibold text-zinc-300">
                  O sube / toma foto de una etiqueta nutricional
                </span>
                <label className="mt-1.5 flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 text-xs font-semibold text-zinc-300 hover:border-emerald-500/50">
                  <Camera className="h-4 w-4 text-emerald-400" />
                  {imageFile ? imageFile.name : 'Tomar o elegir foto de etiqueta'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                </label>
                {imagePreviewUrl && (
                  <img
                    src={imagePreviewUrl}
                    alt="Vista previa etiqueta"
                    className="mt-2 max-h-40 w-full rounded-xl border border-zinc-800 object-contain"
                  />
                )}
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleAnalyze()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Analizando con Gemini…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Detectar alimentos y macros
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <strong>Validación obligatoria:</strong> revisa y corrige gramos,
                estado o macros antes de confirmar el guardado.
              </div>

              <div className="space-y-2.5">
                {draftItems.map((it) => (
                  <div
                    key={it.id}
                    className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={it.name}
                        onChange={(e) =>
                          updateItem(it.id, { name: e.target.value })
                        }
                        className="h-9 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-sm font-semibold text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(it.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[10px] text-zinc-400">Gramos</span>
                        <input
                          type="number"
                          min={0}
                          value={it.grams > 0 ? it.grams : ''}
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
                            updateItem(it.id, {
                              grams:
                                raw.trim() !== '' && Number.isFinite(parsed) && parsed > 0
                                  ? parsed
                                  : 0,
                            });
                          }}
                          className="mt-0.5 h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs font-bold tabular-nums text-zinc-100"
                        />
                      </label>
                      <div className="block">
                        <span className="text-[10px] text-zinc-400">Estado</span>
                        <DarkSelect<FoodState>
                          title="Estado del alimento"
                          value={it.state}
                          onChange={(next) =>
                            updateItem(it.id, { state: next })
                          }
                          options={[
                            { value: 'raw', label: 'Crudo' },
                            { value: 'cooked', label: 'Cocido' },
                            { value: 'packaged', label: 'Envasado' },
                          ]}
                          className="mt-0.5 h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-100"
                        />
                      </div>
                      <label className="flex flex-col justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(it.id, { oilFree: !it.oilFree })
                          }
                          className={`h-9 rounded-lg border text-[11px] font-semibold ${
                            it.oilFree
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                          }`}
                        >
                          {it.oilFree ? 'Sin aceite' : 'Con aceite'}
                        </button>
                      </label>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { k: 'kcal', label: 'Kcal' },
                          { k: 'proteinG', label: 'Prot g' },
                          { k: 'carbsG', label: 'Carb g' },
                          { k: 'fatG', label: 'Grasa g' },
                        ] as const
                      ).map((f) => (
                        <label key={f.k} className="block">
                          <span className="text-[10px] text-zinc-400">
                            {f.label}
                          </span>
                          <input
                            type="number"
                            step="0.1"
                            value={it[f.k]}
                            onChange={(e) =>
                              updateItem(it.id, {
                                [f.k]: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="mt-0.5 h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs tabular-nums text-zinc-100"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-zinc-900 px-3 py-2 text-xs font-bold tabular-nums">
                <span className="text-zinc-300">Total validado</span>
                <span className="text-emerald-400">
                  {Math.round(totalKcal)} kcal · P {Math.round(totalP)}g · C{' '}
                  {Math.round(totalC)}g · G {Math.round(totalF)}g
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={saveToLibrary}
                  onChange={(e) => setSaveToLibrary(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                Guardar alimentos nuevos en mi biblioteca local
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDraftItems(null)}
                  className="h-12 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-bold text-zinc-300"
                >
                  Reintentar
                </button>
                <button
                  type="button"
                  disabled={draftItems.length === 0}
                  onClick={() => void handleConfirmAndSave()}
                  className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Confirmar y guardar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
