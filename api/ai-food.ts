import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'

type ApiRequest = IncomingMessage & {
  body?: unknown
  headers: IncomingHttpHeaders
}

type ApiResponse = ServerResponse & {
  status: (code: number) => ApiResponse
  json: (body: unknown) => void
}

type AiFood = {
  name: string
  grams: number
  calories: number
  protein: number
  fat: number
  carbs: number
}

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } }

function respond(res: ApiResponse, status: number, body: unknown) {
  res.status(status).json(body)
}

function parseItems(value: unknown): AiFood[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 30) return null
  const items: AiFood[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null
    const row = entry as Record<string, unknown>
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    const gramsValue = row.grams
    const caloriesValue = row.calories
    const proteinValue = row.protein
    const fatValue = row.fat
    const carbsValue = row.carbs
    if (
      typeof gramsValue !== 'number' ||
      typeof caloriesValue !== 'number' ||
      typeof proteinValue !== 'number' ||
      typeof fatValue !== 'number' ||
      typeof carbsValue !== 'number'
    ) return null
    const grams = gramsValue
    const calories = caloriesValue
    const protein = proteinValue
    const fat = fatValue
    const carbs = carbsValue
    if (
      !name || name.length > 120 ||
      !Number.isFinite(grams) || grams <= 0 || grams > 10000 ||
      ![calories, protein, fat, carbs].every((number) => Number.isFinite(number) && number >= 0 && number <= 10000)
    ) return null
    items.push({ name, grams, calories, protein, fat, carbs })
  }
  return items
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    respond(res, 405, { error: 'Дозволено лише POST-запити.' })
    return
  }

  const authHeader = req.headers.authorization
  const token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : ''
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!token || !supabaseUrl || !supabaseAnonKey) {
    respond(res, 401, { error: 'Увійдіть у застосунок, щоб скористатися розпізнаванням.' })
    return
  }

  try {
    const auth = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` },
    })
    if (!auth.ok) {
      respond(res, 401, { error: 'Сесія завершилася. Увійдіть знову.' })
      return
    }
  } catch {
    respond(res, 503, { error: 'Не вдалося перевірити сесію. Спробуйте пізніше.' })
    return
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    respond(res, 503, { error: 'AI-помічник ще не налаштований на сервері.' })
    return
  }

  const body = req.body && typeof req.body === 'object'
    ? req.body as Record<string, unknown>
    : null
  if (!body || Buffer.byteLength(JSON.stringify(body), 'utf8') > 4_000_000) {
    respond(res, 413, { error: 'Запит завеликий. Скоротіть опис або зменште фото.' })
    return
  }

  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const image = body.image && typeof body.image === 'object'
    ? body.image as Record<string, unknown>
    : null
  const mimeType = image?.mimeType
  const imageData = image?.data
  const validImage = (mimeType === 'image/jpeg' || mimeType === 'image/png') &&
    typeof imageData === 'string' &&
    imageData.length > 0 &&
    imageData.length <= 3_500_000 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(imageData)

  if (description.length > 5000 || (!description && !validImage)) {
    respond(res, 400, { error: 'Опишіть їжу або надішліть JPEG/PNG-зображення.' })
    return
  }
  if (image && !validImage) {
    respond(res, 400, { error: 'Фото має бути JPEG або PNG і не перевищувати 3.5 МБ.' })
    return
  }

  const parts: Array<Record<string, unknown>> = [{
    text: [
      'Estimate nutrition for each food item in the meal.',
      'Return only a JSON array, no markdown or extra text.',
      'Each object must have exactly: name (string), grams (number), calories (number), protein (number), fat (number), carbs (number).',
      'Nutrition values are totals for the estimated grams of that item, not per 100 g.',
      'Use reasonable estimates and do not invent non-food items.',
      description ? `Meal description: ${description}` : '',
    ].filter(Boolean).join('\n'),
  }]
  if (validImage) {
    parts.push({ inline_data: { mime_type: mimeType, data: imageData } })
  }

  let upstream: Response
  try {
    upstream = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      },
    )
  } catch {
    respond(res, 503, { error: 'AI-сервіс тимчасово недоступний. Спробуйте пізніше.' })
    return
  }

  if (upstream.status === 429) {
    respond(res, 429, { error: 'Перевищено ліміт AI-запитів. Спробуйте трохи пізніше.' })
    return
  }
  if (!upstream.ok) {
    respond(res, 502, { error: 'AI не зміг обробити цей запит. Перевірте опис і спробуйте ще раз.' })
    return
  }

  try {
    const payload = await upstream.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const generated = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim()
    if (!generated) throw new Error('Empty AI response')
    const items = parseItems(JSON.parse(generated))
    if (!items) throw new Error('Invalid nutrition JSON')
    respond(res, 200, items)
  } catch {
    respond(res, 502, { error: 'AI повернув некоректні дані. Спробуйте переформулювати опис.' })
  }
}
