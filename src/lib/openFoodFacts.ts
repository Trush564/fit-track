export type OffHit = {
  name: string
  brand: string | null
  kcalPer100g: number | null
  proteinPer100g: number | null
  fatPer100g: number | null
  carbsPer100g: number | null
}

function asNumber(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

export async function lookupBarcode(code: string): Promise<OffHit | null> {
  const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('Open Food Facts зараз не відповідає.')
  const payload = (await response.json()) as {
    status?: number
    product?: {
      product_name?: string
      product_name_uk?: string
      product_name_en?: string
      brands?: string
      nutriments?: Record<string, unknown>
    }
  }
  if (payload.status !== 1 || !payload.product) return null
  const product = payload.product
  const nutriments = product.nutriments ?? {}
  const name =
    product.product_name_uk?.trim() ||
    product.product_name?.trim() ||
    product.product_name_en?.trim() ||
    ''
  return {
    name,
    brand: product.brands?.split(',')[0]?.trim() || null,
    kcalPer100g: asNumber(nutriments['energy-kcal_100g']),
    proteinPer100g: asNumber(nutriments.proteins_100g),
    fatPer100g: asNumber(nutriments.fat_100g),
    carbsPer100g: asNumber(nutriments.carbohydrates_100g),
  }
}
