import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookmarkPlus,
  Camera,
  Check,
  Database,
  Edit3,
  Globe,
  Plus,
  ScanBarcode,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { calculateMacrosForGrams } from '../../domain/calculations';
import type {
  FoodItem,
  FoodState,
  MealBlockId,
  MealEntry,
  MealTemplate,
} from '../../domain/types';
import { repositories } from '../../repositories';
import { DarkSelect } from '../../components/ui/DarkSelect';
import {
  externalToLocalFood,
  lookupOpenFoodFactsBarcode,
  searchOpenFoodFacts,
  type ExternalFoodResult,
} from '../../services/openFoodFacts';
import { searchUsdaFoods } from '../../services/usdaFoodData';

type PickerTab = 'local' | 'off' | 'usda' | 'templates';

interface FoodPickerModalProps {
  date: string;
  blockId: MealBlockId;
  blockLabel: string;
  onClose: () => void;
}

const STATE_LABELS: Record<FoodState, string> = {
  raw: 'Crudo',
  cooked: 'Cocido',
  packaged: 'Envasado',
};

export function FoodPickerModal({
  date,
  blockId,
  blockLabel,
  onClose,
}: FoodPickerModalProps) {
  const [tab, setTab] = useState<PickerTab>('local');
  const [query, setQuery] = useState('');
  const [barcode, setBarcode] = useState('');
  const [extResults, setExtResults] = useState<ExternalFoodResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Camera barcode scanner state
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Create or edit custom local food form
  const [showCreateCustom, setShowCreateCustom] = useState(false);
  const [editingLocalFood, setEditingLocalFood] = useState<FoodItem | null>(null);
  const [customFood, setCustomFood] = useState({
    name: '',
    state: 'raw' as FoodState,
    oilFreeDefault: true,
    kcalPer100g: 150,
    proteinPer100g: 20,
    carbsPer100g: 10,
    fatPer100g: 3,
    servingSizeG: 100,
  });

  // Selected food portion editor
  const [selectedFood, setSelectedFood] = useState<{
    foodId?: string;
    name: string;
    source: MealEntry['source'];
    state: FoodState;
    oilFree: boolean;
    grams: number;
    qtyText: string;
    inputMode: 'grams' | 'units';
    unitGrams: number;
    unitGramsText: string;
    unitLabel: string;
    per100g: { kcal: number; proteinG: number; carbsG: number; fatG: number };
    externalRaw?: ExternalFoodResult;
    saveExternalToLibrary: boolean;
  } | null>(null);

  const localFoods = useLiveQuery(
    () => repositories.foods.searchLocal(query, 40),
    [query],
  );
  const templates = useLiveQuery(() => repositories.meals.getTemplates(), []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }

  async function startBarcodeCamera() {
    setError(null);
    const hasDetector = 'BarcodeDetector' in window;
    if (!hasDetector || !navigator.mediaDevices?.getUserMedia) {
      setError(
        'Este navegador no soporta escaneo por cámara directo. Ingresa el código de barras manualmente abajo.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);

      requestAnimationFrame(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector: new (opts: { formats: string[] }) => {
              detect: (
                src: HTMLVideoElement,
              ) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;
        const detector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
        });

        const loop = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes[0]?.rawValue;
            if (value) {
              stopCamera();
              setBarcode(value);
              await handleBarcodeSearch(value);
              return;
            }
          } catch {
            // Keep scanning
          }
          if (streamRef.current) {
            setTimeout(() => void loop(), 350);
          }
        };
        void loop();
      });
    } catch {
      stopCamera();
      setError('No se pudo acceder a la cámara. Usa el ingreso manual de código.');
    }
  }

  async function handleExternalSearch(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const results =
        tab === 'off'
          ? await searchOpenFoodFacts(query)
          : await searchUsdaFoods(query);
      setExtResults(results);
      if (results.length === 0) {
        setError('Sin resultados para esa búsqueda.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al consultar API.');
    } finally {
      setLoading(false);
    }
  }

  async function handleBarcodeSearch(codeOverride?: string) {
    const code = (codeOverride ?? barcode).trim();
    if (!code) return;
    setError(null);
    setLoading(true);
    try {
      // Check local library first!
      const localMatch = await repositories.foods.getByBarcode(code);
      if (localMatch) {
        selectLocalFood(localMatch);
        return;
      }
      const found = await lookupOpenFoodFactsBarcode(code);
      if (!found) {
        setError(`No se encontró ningún producto con el código ${code}.`);
        return;
      }
      setExtResults([found]);
      selectExternalFood(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error consultando código.');
    } finally {
      setLoading(false);
    }
  }

  function inferUnitDefaults(
    name: string,
    servingSizeG?: number,
    servingLabel?: string,
  ): {
    defaultMode: 'grams' | 'units';
    unitGrams: number;
    unitLabel: string;
    initialGrams: number;
  } {
    const lower = name.toLowerCase();
    const labelLower = (servingLabel ?? '').toLowerCase();
    const isCountable =
      /\b(huevo|eggs?|scoop|whey|rebanada|pan|pl[aá]tano|banana|manzana|naranja|tortilla|galleta|yogur|barra)\b/.test(
        lower,
      ) ||
      /\b(huevo|unidad|scoop|rebanada|pieza|barra)\b/.test(labelLower);

    let unitGrams = servingSizeG && servingSizeG > 0 ? servingSizeG : 100;
    if (!servingSizeG) {
      if (/\bhuevo|egg\b/.test(lower)) unitGrams = 60;
      else if (/\bscoop|whey\b/.test(lower)) unitGrams = 30;
      else if (/\bpan|rebanada\b/.test(lower)) unitGrams = 30;
      else if (/\bpl[aá]tano|banana\b/.test(lower)) unitGrams = 120;
      else if (/\bmanzana|naranja\b/.test(lower)) unitGrams = 150;
      else if (/\btortilla\b/.test(lower)) unitGrams = 40;
    }

    const unitLabel = /\bscoop|whey\b/.test(lower) ? 'scoop' : 'unidad';
    if (isCountable) {
      return {
        defaultMode: 'units',
        unitGrams,
        unitLabel,
        initialGrams: unitGrams,
      };
    }

    return {
      defaultMode: 'grams',
      unitGrams,
      unitLabel: 'unidad',
      initialGrams: servingSizeG ?? 100,
    };
  }

  function selectLocalFood(food: FoodItem) {
    const u = inferUnitDefaults(food.name, food.servingSizeG, food.servingLabel);
    setSelectedFood({
      foodId: food.id,
      name: food.brand ? `${food.name} (${food.brand})` : food.name,
      source: food.source,
      state: food.state,
      oilFree: food.oilFreeDefault,
      grams: u.initialGrams,
      qtyText: u.defaultMode === 'units' ? '1' : String(u.initialGrams),
      inputMode: u.defaultMode,
      unitGrams: u.unitGrams,
      unitGramsText: String(u.unitGrams),
      unitLabel: u.unitLabel,
      per100g: {
        kcal: food.kcalPer100g,
        proteinG: food.proteinPer100g,
        carbsG: food.carbsPer100g,
        fatG: food.fatPer100g,
      },
      saveExternalToLibrary: false,
    });
  }

  function selectExternalFood(item: ExternalFoodResult) {
    const u = inferUnitDefaults(item.name, item.servingSizeG);
    setSelectedFood({
      name: item.brand ? `${item.name} (${item.brand})` : item.name,
      source: item.source,
      state: item.state,
      oilFree: true,
      grams: u.initialGrams,
      qtyText: u.defaultMode === 'units' ? '1' : String(u.initialGrams),
      inputMode: u.defaultMode,
      unitGrams: u.unitGrams,
      unitGramsText: String(u.unitGrams),
      unitLabel: u.unitLabel,
      per100g: {
        kcal: item.kcalPer100g,
        proteinG: item.proteinPer100g,
        carbsG: item.carbsPer100g,
        fatG: item.fatPer100g,
      },
      externalRaw: item,
      saveExternalToLibrary: true,
    });
  }

  async function saveExternalOnly(item: ExternalFoodResult) {
    await repositories.foods.upsert(externalToLocalFood(item));
    setSavedNotice(`"${item.name}" guardado en tu biblioteca local.`);
    setTimeout(() => setSavedNotice(null), 2500);
  }

  async function confirmAddSelected() {
    if (!selectedFood || selectedFood.grams <= 0) return;
    let foodId = selectedFood.foodId;

    if (selectedFood.externalRaw && selectedFood.saveExternalToLibrary) {
      const localFood = externalToLocalFood({
        ...selectedFood.externalRaw,
        state: selectedFood.state,
      });
      localFood.oilFreeDefault = selectedFood.oilFree;
      await repositories.foods.upsert(localFood);
      foodId = localFood.id;
    } else if (foodId) {
      await repositories.foods.incrementUseCount(foodId);
    }

    const grams = Math.max(1, Math.round(selectedFood.grams));
    const macros = calculateMacrosForGrams(selectedFood.per100g, grams);
    await repositories.meals.addEntry({
      id: crypto.randomUUID(),
      date,
      blockId,
      blockLabel,
      foodId,
      name: selectedFood.name,
      grams,
      state: selectedFood.state,
      oilFree: selectedFood.oilFree,
      kcal: macros.kcal,
      proteinG: macros.proteinG,
      carbsG: macros.carbsG,
      fatG: macros.fatG,
      source: selectedFood.source,
      createdAt: new Date().toISOString(),
    });
    onClose();
  }

  function startEditingLocalFood(food: FoodItem) {
    setEditingLocalFood(food);
    setCustomFood({
      name: food.name,
      state: food.state,
      oilFreeDefault: food.oilFreeDefault,
      kcalPer100g: food.kcalPer100g,
      proteinPer100g: food.proteinPer100g,
      carbsPer100g: food.carbsPer100g,
      fatPer100g: food.fatPer100g,
      servingSizeG: food.servingSizeG ?? 100,
    });
    setShowCreateCustom(true);
  }

  async function handleCreateCustomFood(e: FormEvent) {
    e.preventDefault();
    if (!customFood.name.trim()) return;
    const now = new Date().toISOString();
    const savedFood: FoodItem = editingLocalFood
      ? {
          ...editingLocalFood,
          name: customFood.name.trim(),
          state: customFood.state,
          oilFreeDefault: customFood.oilFreeDefault,
          kcalPer100g: Number(customFood.kcalPer100g) || 0,
          proteinPer100g: Number(customFood.proteinPer100g) || 0,
          carbsPer100g: Number(customFood.carbsPer100g) || 0,
          fatPer100g: Number(customFood.fatPer100g) || 0,
          servingSizeG: Number(customFood.servingSizeG) || 100,
          updatedAt: now,
        }
      : {
          id: `local-${crypto.randomUUID()}`,
          name: customFood.name.trim(),
          source: 'local',
          state: customFood.state,
          oilFreeDefault: customFood.oilFreeDefault,
          kcalPer100g: Number(customFood.kcalPer100g) || 0,
          proteinPer100g: Number(customFood.proteinPer100g) || 0,
          carbsPer100g: Number(customFood.carbsPer100g) || 0,
          fatPer100g: Number(customFood.fatPer100g) || 0,
          servingSizeG: Number(customFood.servingSizeG) || 100,
          isFavorite: true,
          useCount: 1,
          createdAt: now,
          updatedAt: now,
        };
    await repositories.foods.upsert(savedFood);
    const wasEditing = Boolean(editingLocalFood);
    setEditingLocalFood(null);
    setShowCreateCustom(false);
    if (wasEditing) {
      setSavedNotice(`"${savedFood.name}" actualizado en tu biblioteca local.`);
      setTimeout(() => setSavedNotice(null), 2500);
    } else {
      selectLocalFood(savedFood);
    }
  }

  async function applyTemplate(tpl: MealTemplate) {
    const nowIso = new Date().toISOString();
    const entries: MealEntry[] = tpl.items.map((item) => ({
      id: crypto.randomUUID(),
      date,
      blockId,
      blockLabel,
      foodId: item.foodId,
      name: item.name,
      grams: item.grams,
      state: item.state,
      oilFree: item.oilFree,
      kcal: item.kcal,
      proteinG: item.proteinG,
      carbsG: item.carbsG,
      fatG: item.fatG,
      source: 'template',
      createdAt: nowIso,
    }));
    await repositories.meals.addEntriesBulk(entries);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center">
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 sm:rounded-3xl lg:max-w-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-100">
              Agregar a {blockLabel}
            </h3>
            <p className="text-[11px] text-zinc-400">
              Prioridad local · Open Food Facts · USDA · Plantillas
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* If a food is selected, show Portion & State Configurator */}
        {selectedFood ? (
          <div className="space-y-4 overflow-y-auto p-4 modal-safe-bottom">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
              <p className="text-sm font-bold text-zinc-100">{selectedFood.name}</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Por 100g: {selectedFood.per100g.kcal} kcal · P{' '}
                {selectedFood.per100g.proteinG}g · C {selectedFood.per100g.carbsG}g · G{' '}
                {selectedFood.per100g.fatG}g
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-zinc-300">
                  {selectedFood.inputMode === 'grams'
                    ? 'Cantidad (gramos)'
                    : `Cantidad (${selectedFood.unitLabel}es)`}
                </label>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedFood({
                        ...selectedFood,
                        inputMode: 'grams',
                        qtyText:
                          selectedFood.grams > 0
                            ? String(Math.round(selectedFood.grams))
                            : '',
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 transition-colors ${
                      selectedFood.inputMode === 'grams'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    Gramos (g)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const units =
                        selectedFood.unitGrams > 0
                          ? Math.max(
                              0.5,
                              Math.round(
                                (selectedFood.grams / selectedFood.unitGrams) * 10,
                              ) / 10,
                            )
                          : 1;
                      setSelectedFood({
                        ...selectedFood,
                        inputMode: 'units',
                        qtyText: String(units),
                        grams: Math.round(units * selectedFood.unitGrams),
                      });
                    }}
                    className={`rounded-lg px-2.5 py-1 transition-colors ${
                      selectedFood.inputMode === 'units'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    Por {selectedFood.unitLabel}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  inputMode={selectedFood.inputMode === 'grams' ? 'numeric' : 'decimal'}
                  min={0}
                  step={selectedFood.inputMode === 'grams' ? 'any' : '0.5'}
                  value={selectedFood.qtyText}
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
                    const nextGrams =
                      raw.trim() !== '' && Number.isFinite(parsed) && parsed > 0
                        ? selectedFood.inputMode === 'grams'
                          ? Math.round(parsed)
                          : Math.round(parsed * selectedFood.unitGrams)
                        : 0;
                    setSelectedFood({
                      ...selectedFood,
                      qtyText: raw,
                      grams: nextGrams,
                    });
                  }}
                  placeholder={selectedFood.inputMode === 'grams' ? 'Ej. 20' : 'Ej. 2'}
                  className="h-12 min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-lg font-bold tabular-nums text-zinc-50 outline-none focus:border-emerald-500"
                />
                {selectedFood.inputMode === 'units' && (
                  <label className="flex shrink-0 items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-400">
                    <span>c/u</span>
                    <input
                      type="number"
                      min={1}
                      value={selectedFood.unitGramsText}
                      onFocus={(e) => {
                        const el = e.currentTarget;
                        el.select();
                        window.setTimeout(() => {
                          if (document.activeElement === el) el.select();
                        }, 0);
                      }}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const ug = Number(raw);
                        const qty = Number(selectedFood.qtyText);
                        const validUg =
                          raw.trim() !== '' && Number.isFinite(ug) && ug > 0 ? ug : 0;
                        const validQty =
                          selectedFood.qtyText.trim() !== '' &&
                          Number.isFinite(qty) &&
                          qty > 0
                            ? qty
                            : 0;
                        setSelectedFood({
                          ...selectedFood,
                          unitGramsText: raw,
                          unitGrams: validUg > 0 ? validUg : selectedFood.unitGrams,
                          grams:
                            validUg > 0 && validQty > 0
                              ? Math.round(validQty * validUg)
                              : selectedFood.grams,
                        });
                      }}
                      className="h-8 w-12 rounded-lg border border-zinc-700 bg-zinc-950 text-center text-xs font-bold tabular-nums text-zinc-100"
                    />
                    <span>g</span>
                  </label>
                )}
              </div>

              {selectedFood.inputMode === 'units' && (
                <p className="text-[11px] tabular-nums text-emerald-300">
                  Total: <strong>{selectedFood.grams} g</strong>
                </p>
              )}

              {selectedFood.inputMode === 'grams' ? (
                <div className="grid grid-cols-5 gap-1.5">
                  {[20, 50, 100, 150, 200].map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() =>
                        setSelectedFood({
                          ...selectedFood,
                          grams: g,
                          qtyText: String(g),
                        })
                      }
                      className={`h-10 rounded-xl border text-xs font-semibold ${
                        selectedFood.grams === g
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-emerald-500/40'
                      }`}
                    >
                      {g}g
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((u) => {
                    const g = Math.round(u * selectedFood.unitGrams);
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() =>
                          setSelectedFood({
                            ...selectedFood,
                            qtyText: String(u),
                            grams: g,
                          })
                        }
                        className={`h-10 rounded-xl border text-xs font-semibold ${
                          Number(selectedFood.qtyText) === u
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-emerald-500/40'
                        }`}
                      >
                        {u} {u === 1 ? selectedFood.unitLabel : `${selectedFood.unitLabel}es`}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold text-zinc-300">
                Estado del alimento
              </p>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(['raw', 'cooked', 'packaged'] as FoodState[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSelectedFood({ ...selectedFood, state: st })}
                    className={`h-10 rounded-xl border text-xs font-semibold ${
                      selectedFood.state === st
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {STATE_LABELS[st]}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setSelectedFood({
                  ...selectedFood,
                  oilFree: !selectedFood.oilFree,
                })
              }
              className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-3 text-xs font-semibold ${
                selectedFood.oilFree
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400'
              }`}
            >
              <span>Cocción sin aceite agregado (airfryer / hervido)</span>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                  selectedFood.oilFree
                    ? 'border-emerald-400 bg-emerald-400 text-zinc-950'
                    : 'border-zinc-700'
                }`}
              >
                {selectedFood.oilFree && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
            </button>

            {selectedFood.externalRaw && (
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={selectedFood.saveExternalToLibrary}
                  onChange={(e) =>
                    setSelectedFood({
                      ...selectedFood,
                      saveExternalToLibrary: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-emerald-500"
                />
                Guardar en mi biblioteca local (sin volver a gastar API)
              </label>
            )}

            {/* Calculated Macros Preview */}
            {(() => {
              const m = calculateMacrosForGrams(
                selectedFood.per100g,
                selectedFood.grams,
              );
              return (
                <div className="grid grid-cols-4 gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-center">
                  <div>
                    <span className="block text-[10px] text-zinc-400">Kcal</span>
                    <span className="text-base font-black tabular-nums text-zinc-50">
                      {m.kcal}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-zinc-400">Prot</span>
                    <span className="text-base font-bold tabular-nums text-emerald-400">
                      {m.proteinG}g
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-zinc-400">Carbs</span>
                    <span className="text-base font-bold tabular-nums text-sky-400">
                      {m.carbsG}g
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-zinc-400">Grasa</span>
                    <span className="text-base font-bold tabular-nums text-amber-400">
                      {m.fatG}g
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelectedFood(null)}
                className="h-12 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-bold text-zinc-300"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={selectedFood.grams <= 0}
                onClick={() => void confirmAddSelected()}
                className="h-12 flex-1 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                Añadir a {blockLabel}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Source Tabs */}
            <div className="grid grid-cols-4 gap-1 border-b border-zinc-800 bg-zinc-900/50 p-2">
              {(
                [
                  { id: 'local', label: 'Local', icon: Database },
                  { id: 'off', label: 'OFF / EAN', icon: ScanBarcode },
                  { id: 'usda', label: 'USDA', icon: Globe },
                  { id: 'templates', label: 'Plantillas', icon: Star },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setTab(t.id);
                      setError(null);
                      setExtResults([]);
                    }}
                    className={`flex h-9 items-center justify-center gap-1 rounded-xl text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 modal-safe-bottom">
              {savedNotice && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                  {savedNotice}
                </div>
              )}
              {error && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}

              {/* LOCAL TAB */}
              {tab === 'local' && (
                <>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-zinc-500" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar en mi biblioteca local…"
                        className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900 pr-3 pl-9 text-sm text-zinc-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCreateCustom((v) => !v)}
                      className="flex h-11 items-center gap-1 rounded-xl bg-emerald-500/15 px-3 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30"
                    >
                      <Plus className="h-4 w-4" />
                      Nuevo
                    </button>
                  </div>

                  {showCreateCustom && (
                    <form
                      onSubmit={(e) => void handleCreateCustomFood(e)}
                      className="space-y-2.5 rounded-2xl border border-emerald-500/30 bg-zinc-900 p-3"
                    >
                      <p className="text-xs font-bold text-emerald-300">
                        Crear alimento en biblioteca local (valores por 100g)
                      </p>
                      <input
                        type="text"
                        required
                        value={customFood.name}
                        onChange={(e) =>
                          setCustomFood({ ...customFood, name: e.target.value })
                        }
                        placeholder="Ej. Pechuga de pavo cruda"
                        className="h-10 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                      />
                      <div className="grid grid-cols-4 gap-1.5">
                        <MiniNum
                          label="Kcal"
                          value={customFood.kcalPer100g}
                          onChange={(v) =>
                            setCustomFood({ ...customFood, kcalPer100g: v })
                          }
                        />
                        <MiniNum
                          label="Prot g"
                          value={customFood.proteinPer100g}
                          onChange={(v) =>
                            setCustomFood({ ...customFood, proteinPer100g: v })
                          }
                        />
                        <MiniNum
                          label="Carb g"
                          value={customFood.carbsPer100g}
                          onChange={(v) =>
                            setCustomFood({ ...customFood, carbsPer100g: v })
                          }
                        />
                        <MiniNum
                          label="Grasa g"
                          value={customFood.fatPer100g}
                          onChange={(v) =>
                            setCustomFood({ ...customFood, fatPer100g: v })
                          }
                        />
                      </div>
                      <div className="flex gap-2">
                        <DarkSelect<FoodState>
                          title="Estado del alimento"
                          value={customFood.state}
                          onChange={(next) =>
                            setCustomFood({ ...customFood, state: next })
                          }
                          options={[
                            { value: 'raw', label: 'Crudo' },
                            { value: 'cooked', label: 'Cocido' },
                            { value: 'packaged', label: 'Envasado' },
                          ]}
                          className="h-10 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
                        />
                        <button
                          type="submit"
                          className="h-10 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-zinc-950"
                        >
                          Guardar y usar
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="space-y-2">
                    {(localFoods ?? []).map((food) => (
                      <div
                        key={food.id}
                        className="flex items-center justify-between gap-1.5 rounded-xl border border-zinc-800/80 bg-zinc-900/70 p-3"
                      >
                        <button
                          type="button"
                          onClick={() => selectLocalFood(food)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-zinc-100">
                              {food.name}
                            </span>
                            <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                              {STATE_LABELS[food.state]}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
                            {food.kcalPer100g} kcal · P {food.proteinPer100g}g · C{' '}
                            {food.carbsPer100g}g · G {food.fatPer100g}g{' '}
                            <span className="text-zinc-500">/100g</span>
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingLocalFood(food)}
                          aria-label="Editar alimento local"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-emerald-300"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void repositories.foods.toggleFavorite(food.id)
                          }
                          aria-label="Favorito"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              food.isFavorite
                                ? 'fill-amber-400 text-amber-400'
                                : ''
                            }`}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* OPEN FOOD FACTS & BARCODE TAB */}
              {tab === 'off' && (
                <>
                  <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3">
                    <p className="text-xs font-semibold text-zinc-300">
                      Código de barras (cámara o manual)
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={barcode}
                        onChange={(e) => setBarcode(e.target.value)}
                        placeholder="Ej. 7802900001234"
                        className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm tabular-nums text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => void handleBarcodeSearch()}
                        className="h-10 shrink-0 rounded-xl bg-zinc-800 px-3 text-xs font-bold text-zinc-100"
                      >
                        Buscar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          scanning ? stopCamera() : void startBarcodeCamera()
                        }
                        aria-label="Escanear código de barras"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300"
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                    </div>
                    {scanning && (
                      <div className="overflow-hidden rounded-xl border border-emerald-500/40 bg-black">
                        <video
                          ref={videoRef}
                          playsInline
                          muted
                          className="h-44 w-full object-cover"
                        />
                        <p className="py-1 text-center text-[11px] text-emerald-300">
                          Apunta al código de barras…
                        </p>
                      </div>
                    )}
                  </div>

                  <form onSubmit={(e) => void handleExternalSearch(e)} className="flex gap-2">
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Buscar producto envasado (ej. yogurt griego)…"
                      className="h-11 min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="h-11 shrink-0 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 disabled:opacity-50"
                    >
                      {loading ? '…' : 'Buscar'}
                    </button>
                  </form>

                  <ExternalResultsList
                    results={extResults}
                    onSelect={selectExternalFood}
                    onSaveOnly={(item) => void saveExternalOnly(item)}
                  />
                </>
              )}

              {/* USDA TAB */}
              {tab === 'usda' && (
                <>
                  <form onSubmit={(e) => void handleExternalSearch(e)} className="flex gap-2">
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Ej. chicken breast raw, white rice cooked…"
                      className="h-11 min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="h-11 shrink-0 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 disabled:opacity-50"
                    >
                      {loading ? '…' : 'Buscar'}
                    </button>
                  </form>
                  <p className="text-[11px] text-zinc-500">
                    Ideal para carnes, huevos y granos pesados en crudo (inglés funciona mejor en USDA).
                  </p>
                  <ExternalResultsList
                    results={extResults}
                    onSelect={selectExternalFood}
                    onSaveOnly={(item) => void saveExternalOnly(item)}
                  />
                </>
              )}

              {/* TEMPLATES TAB */}
              {tab === 'templates' && (
                <div className="space-y-2">
                  {(templates ?? []).length === 0 ? (
                    <p className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
                      Aún no guardas plantillas. Agrega alimentos a un bloque y toca{' '}
                      <strong>Guardar plantilla</strong> para cargarla en un toque.
                    </p>
                  ) : (
                    (templates ?? []).map((tpl) => (
                      <div
                        key={tpl.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3"
                      >
                        <button
                          type="button"
                          onClick={() => void applyTemplate(tpl)}
                          className="flex-1 text-left"
                        >
                          <p className="text-sm font-bold text-zinc-100">
                            {tpl.name}
                          </p>
                          <p className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
                            {tpl.items.length} ítems · {Math.round(tpl.totalKcal)}{' '}
                            kcal · P {Math.round(tpl.totalProteinG)}g · C{' '}
                            {Math.round(tpl.totalCarbsG)}g · G{' '}
                            {Math.round(tpl.totalFatG)}g
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void repositories.meals.deleteTemplate(tpl.id)
                          }
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ExternalResultsList({
  results,
  onSelect,
  onSaveOnly,
}: {
  results: ExternalFoodResult[];
  onSelect: (item: ExternalFoodResult) => void;
  onSaveOnly: (item: ExternalFoodResult) => void;
}) {
  return (
    <div className="space-y-2">
      {results.map((item) => (
        <div
          key={`${item.source}-${item.externalId}`}
          className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 p-3"
        >
          <button
            type="button"
            onClick={() => onSelect(item)}
            className="flex-1 text-left"
          >
            <p className="text-sm font-semibold text-zinc-100">{item.name}</p>
            <p className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
              {item.kcalPer100g} kcal · P {item.proteinPer100g}g · C{' '}
              {item.carbsPer100g}g · G {item.fatPer100g}g /100g
              {item.brand ? ` · ${item.brand}` : ''}
            </p>
          </button>
          <button
            type="button"
            title="Guardar en biblioteca local"
            onClick={() => onSaveOnly(item)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-emerald-400 hover:bg-emerald-500/15"
          >
            <BookmarkPlus className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

function MiniNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-[10px] text-zinc-400">{label}</span>
      <input
        type="number"
        step="0.1"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-0.5 h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs tabular-nums text-zinc-100"
      />
    </label>
  );
}
