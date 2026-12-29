import { getStoredApiKeys } from './apiKeys';
import type { ExternalFoodResult } from './openFoodFacts';

interface UsdaNutrient {
  nutrientNumber?: string;
  nutrientName?: string;
  unitName?: string;
  value?: number;
}

interface UsdaFood {
  fdcId: number;
  description: string;
  brandName?: string;
  dataType?: string;
  foodNutrients?: UsdaNutrient[];
}

function pickNutrient(nutrients: UsdaNutrient[], numbers: string[]): number {
  for (const n of nutrients) {
    if (n.nutrientNumber && numbers.includes(n.nutrientNumber)) {
      if (n.unitName && n.unitName.toLowerCase() === 'kj') continue;
      return Math.round((n.value ?? 0) * 10) / 10;
    }
  }
  return 0;
}

export async function searchUsdaFoods(
  query: string,
): Promise<ExternalFoodResult[]> {
  const { usdaApiKey } = getStoredApiKeys();
  if (!usdaApiKey.trim()) {
    throw new Error(
      'Configura tu clave de USDA FoodData Central en Ajustes para usar esta búsqueda.',
    );
  }
  const trimmed = query.trim();
  if (!trimmed) return [];

  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(
    trimmed,
  )}&dataType=Foundation,SR%20Legacy,Survey%20(FNDDS)&pageSize=12&api_key=${encodeURIComponent(
    usdaApiKey.trim(),
  )}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`USDA API respondió HTTP ${res.status}`);
  }
  const data = (await res.json()) as { foods?: UsdaFood[] };

  return (data.foods ?? []).map((f) => {
    const nutrients = f.foodNutrients ?? [];
    const descLower = f.description.toLowerCase();
    const state: ExternalFoodResult['state'] = descLower.includes('raw')
      ? 'raw'
      : descLower.includes('cooked') ||
          descLower.includes('boiled') ||
          descLower.includes('roasted') ||
          descLower.includes('grilled')
        ? 'cooked'
        : 'raw';

    return {
      externalId: String(f.fdcId),
      name: f.description,
      brand: f.brandName || f.dataType || 'USDA',
      source: 'usda',
      state,
      kcalPer100g: Math.round(pickNutrient(nutrients, ['208', '957', '958'])),
      proteinPer100g: pickNutrient(nutrients, ['203']),
      carbsPer100g: pickNutrient(nutrients, ['205']),
      fatPer100g: pickNutrient(nutrients, ['204']),
      fiberPer100g: pickNutrient(nutrients, ['291']) || undefined,
      servingSizeG: 100,
    };
  });
}
