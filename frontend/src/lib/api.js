const API_BASE = import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8787' : '')

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'error', retryAfterMs = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryAfterMs = retryAfterMs
  }
}

export async function fetchInsights(payload, signal) {
  if (!API_BASE) throw new ApiError('API base URL is not configured.')
  const response = await fetch(new URL('/api/insights', API_BASE), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal,
  })
  if (!response.ok) throw new ApiError('Insights unavailable.', { status: response.status })
  return (await response.json()).insights
}

// The server shares 120s across Ollama attempts. Allow another 8s for
// retrieval plus transport and upload overhead without losing user cancellation.
async function requestInference(url, options) {
  const deadline = AbortSignal.timeout(150_000)
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
  try {
    return await fetch(url, { ...options, signal })
  } catch (error) {
    if (deadline.aborted && !options.signal?.aborted) {
      throw new ApiError('The AI request timed out. Please retry.', { status: 504, code: 'timeout' })
    }
    throw error
  }
}

export async function extractLabel({ front, back, side }, signal) {
  if (!API_BASE) {
    throw new ApiError('API base URL is not configured.', { status: 500, code: 'config_error' })
  }

  const payload = {
    front: { mimeType: front.mimeType, data: front.data },
    back: { mimeType: back.mimeType, data: back.data },
    ...(side ? { side: { mimeType: side.mimeType, data: side.data } } : {}),
  }

  const response = await requestInference(new URL('/api/extract', API_BASE), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const err = body?.error || {}
    const retryHeader = response.headers.get('retry-after')
    const headerMs = /^\d+$/.test(retryHeader) ? Number(retryHeader) * 1000 : null
    throw new ApiError(err.message || 'Label extraction failed.', {
      status: response.status,
      code: err.code || 'extraction_failed',
      retryAfterMs: err.retryAfterMs ?? headerMs,
    })
  }

  return body
}

export async function analyzeLabel(confirmed, signal) {
  if (!API_BASE) {
    throw new ApiError('API base URL is not configured.', { status: 500, code: 'config_error' })
  }

  const ingredients = (confirmed.ingredients || []).map((text, idx) => ({
    id: `ing-${idx + 1}`,
    text,
  }))

  const observations = []
  if (confirmed.product?.raw) observations.push({ id: 'obs-product', field: 'product', text: confirmed.product.raw })
  if (confirmed.brand?.raw) observations.push({ id: 'obs-brand', field: 'brand', text: confirmed.brand.raw })
  if (confirmed.allergens?.raw) observations.push({ id: 'obs-allergens', field: 'allergens', text: confirmed.allergens.raw })
  if (confirmed.crossContact?.raw) observations.push({ id: 'obs-cross', field: 'crossContact', text: confirmed.crossContact.raw })
  if (confirmed.dietarySymbols?.raw) observations.push({ id: 'obs-dietary', field: 'dietarySymbols', text: confirmed.dietarySymbols.raw })
  if (confirmed.warnings?.raw) observations.push({ id: 'obs-warnings', field: 'warnings', text: confirmed.warnings.raw })

  const response = await requestInference(new URL('/api/analyze', API_BASE), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ingredients, observations }),
    signal,
  })

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const err = body?.error || {}
    const retryHeader = response.headers.get('retry-after')
    const headerMs = /^\d+$/.test(retryHeader) ? Number(retryHeader) * 1000 : null
    throw new ApiError(err.message || 'Ingredient analysis failed.', {
      status: response.status,
      code: err.code || 'analysis_failed',
      retryAfterMs: err.retryAfterMs ?? headerMs,
    })
  }

  return body
}

export async function personalizeLabel(confirmed, analysis, profiles, signal) {
  if (!API_BASE) {
    throw new ApiError('API base URL is not configured.', { status: 500, code: 'config_error' })
  }

  const ingredients = (confirmed.ingredients || []).map((text, idx) => ({
    id: `ing-${idx + 1}`,
    text,
  }))

  const observations = []
  if (confirmed.product?.raw) observations.push({ id: 'obs-product', field: 'product', text: confirmed.product.raw })
  if (confirmed.brand?.raw) observations.push({ id: 'obs-brand', field: 'brand', text: confirmed.brand.raw })
  if (confirmed.allergens?.raw) observations.push({ id: 'obs-allergens', field: 'allergens', text: confirmed.allergens.raw })
  if (confirmed.crossContact?.raw) observations.push({ id: 'obs-cross', field: 'crossContact', text: confirmed.crossContact.raw })
  if (confirmed.dietarySymbols?.raw) observations.push({ id: 'obs-dietary', field: 'dietarySymbols', text: confirmed.dietarySymbols.raw })
  if (confirmed.warnings?.raw) observations.push({ id: 'obs-warnings', field: 'warnings', text: confirmed.warnings.raw })

  const response = await requestInference(new URL('/api/personalize', API_BASE), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      confirmed: { ingredients, observations },
      analysis,
      profiles: profiles.map(p => ({
        fictional: true,
        age: Number(p.age),
        dietaryPreference: p.dietaryPreference || p.dietary_preference || 'No preference',
        conditions: p.conditions || p.health_conditions || [],
        allergies: p.allergies || [],
        intolerances: p.intolerances || [],
      })),
    }),
    signal,
  })

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const err = body?.error || {}
    const retryHeader = response.headers.get('retry-after')
    const headerMs = /^\d+$/.test(retryHeader) ? Number(retryHeader) * 1000 : null
    throw new ApiError(err.message || 'Personalization failed.', {
      status: response.status,
      code: err.code || 'personalization_failed',
      retryAfterMs: err.retryAfterMs ?? headerMs,
    })
  }

  return body
}
