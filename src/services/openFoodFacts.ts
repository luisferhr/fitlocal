import type { FoodItem } from '../domain/types';

export interface ExternalFoodResult {
  externalId: string;
  name: string;
  brand?: string;
  barcode?: string;
  source: 'openfoodfacts' | 'usda';
  state: 'raw' | 'cooked' | 'packaged';
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number;
  servingSizeG?: number;
}

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_es?: string;
  brands?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
}

function num(val: unknown): number {
  const parsed = Number(val);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 10) / 10 : 0;
}

function mapOffProduct(p: OffProduct): ExternalFoodResult | null {
  const name = (p.product_name_es || p.product_name || '').trim();
  if (!name) return null;
  const n = p.nutriments ?? {};
  const kcal =
    num(n['energy-kcal_100g']) ||
    (num(n['energy_100g']) > 0 ? Math.round(num(n['energy_100g']) / 4.184) : 0);

  return {
    externalId: p.code || crypto.randomUUID(),
    name,
    brand: p.brands?.split(',')[0]?.trim() || undefined,
    barcode: p.code || undefined,
    source: 'openfoodfacts',
    state: 'packaged',
    kcalPer100g: Math.round(kcal),
    proteinPer100g: num(n.proteins_100g),
    carbsPer100g: num(n.carbohydrates_100g),
    fatPer100g: num(n.fat_100g),
    fiberPer100g: num(n.fiber_100g) || undefined,
    servingSizeG: num(p.serving_quantity) || 100,
  };
}

export async function searchOpenFoodFacts(
  query: string,
): Promise<ExternalFoodResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
    trimmed,
  )}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,product_name_es,brands,serving_quantity,nutriments`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Open Food Facts respondió HTTP ${res.status}`);
  }
  const data = (await res.json()) as { products?: OffProduct[] };
  return (data.products ?? [])
    .map(mapOffProduct)
    .filter((x): x is ExternalFoodResult => x !== null);
}

export async function lookupOpenFoodFactsBarcode(
  barcode: string,
): Promise<ExternalFoodResult | null> {
  const clean = barcode.replace(/\s+/g, '');
  if (!clean) return null;
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
    clean,
  )}.json?fields=code,product_name,product_name_es,brands,serving_quantity,nutriments`;

  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as { status?: number; product?: OffProduct };
  if (data.status !== 1 || !data.product) return null;
  return mapOffProduct({ ...data.product, code: data.product.code || clean });
}

export function externalToLocalFood(item: ExternalFoodResult): FoodItem {
  const now = new Date().toISOString();
  return {
    id: `${item.source}-${item.externalId}`,
    name: item.name,
    brand: item.brand,
    barcode: item.barcode,
    source: item.source,
    externalId: item.externalId,
    state: item.state,
    oilFreeDefault: true,
    kcalPer100g: item.kcalPer100g,
    proteinPer100g: item.proteinPer100g,
    carbsPer100g: item.carbsPer100g,
    fatPer100g: item.fatPer100g,
    fiberPer100g: item.fiberPer100g,
    servingSizeG: item.servingSizeG ?? 100,
    isFavorite: false,
    useCount: 1,
    createdAt: now,
    updatedAt: now,
  };
}
