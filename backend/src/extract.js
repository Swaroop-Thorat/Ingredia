import express from 'express'
import { GemmaError } from './gemma/client.js'

const MAX_CONCURRENT = 2
const RATE_WINDOW_MS = 60_000
const RATE_LIMIT = 10
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_IMAGE_CHARS = 6_000_000

// In-memory concurrency and rate-limit state is per-process / per-Worker-isolate;
// distributed Cloudflare Workers do not share this state across isolates.
let activeExtractions = 0
const ipHits = new Map()

function isRateLimited(ip) {
  const now = Date.now()
  const hits = (ipHits.get(ip) || []).filter(ts => now - ts < RATE_WINDOW_MS)
  if (hits.length >= RATE_LIMIT) {
    ipHits.set(ip, hits)
    return Math.ceil((RATE_WINDOW_MS - (now - hits[0])) / 1000)
  }
  hits.push(now)
  ipHits.set(ip, hits)
  if (ipHits.size > 500) {
    for (const [k, v] of ipHits) {
      if (!v.some(ts => now - ts < RATE_WINDOW_MS)) ipHits.delete(k)
    }
  }
  return 0
}

function validatePhoto(photo, label, required) {
  if (!photo) {
    if (required) return `${label} photo is required.`
    return null
  }
  if (typeof photo !== 'object' || Array.isArray(photo)) {
    return `${label} photo must be an object with mimeType and data.`
  }
  if (!ALLOWED_MIME.has(photo.mimeType)) {
    return `${label} photo must be JPEG, PNG, or WebP.`
  }
  if (typeof photo.data !== 'string' || photo.data.length === 0 || photo.data.length > MAX_IMAGE_CHARS) {
    return `${label} photo data is missing or exceeds size limit.`
  }
  return null
}

export function mapGemmaError(error, stage = 'extraction') {
  const title = stage === 'analysis' ? 'Ingredient analysis' : stage === 'personalization' ? 'Personalization' : 'Label extraction'
  if (!(error instanceof GemmaError)) {
    return { status: 500, code: 'internal_error', message: 'Unexpected ' + stage + ' error.' }
  }
  switch (error.code) {
    case 'invalid_image':
      return { status: 400, code: 'invalid_image', message: 'One or more images are invalid or corrupted.' }
    case 'invalid_request':
      return { status: 400, code: 'invalid_request', message: 'Invalid ' + stage + ' request.' }
    case 'quota':
      return {
        status: 429,
        code: 'rate_limited',
        message: 'AI service rate limit reached. Please try again shortly.',
        retryAfterMs: error.retryAfterMs ?? 15000,
      }
    case 'timeout':
      return { status: 504, code: 'timeout', message: title + ' timed out. Please try again.' }
    case 'unavailable':
    case 'model_unavailable':
      return {
        status: 503,
        code: 'service_unavailable',
        message: error.highDemand
          ? 'AI service is currently experiencing high demand. Please try again shortly.'
          : 'AI service is temporarily unavailable. Please try again shortly.',
        retryAfterMs: error.retryAfterMs ?? null,
      }
    case 'malformed_response':
      if (stage !== 'extraction') return { status: 502, code: error.code, message: title + ' returned an invalid result. Please retry.' }
      return { status: 502, code: 'malformed_response', message: 'Could not read structured label data. Please retry or use clearer photos.' }
    case 'blocked':
      if (stage !== 'extraction') return { status: 422, code: error.code, message: title + ' could not be completed.' }
      return { status: 422, code: 'blocked', message: 'The image could not be processed. Please try a clearer packaging photo.' }
    case 'output_limit':
      return { status: 422, code: 'output_limit', message: title + ' exceeded the model output limit.' }
    case 'authentication':
      return { status: 502, code: 'provider_auth_error', message: 'AI service configuration error.' }
    case 'cancelled':
      return { status: 499, code: 'cancelled', message: title + ' was cancelled.' }
    default:
      return { status: 500, code: 'internal_error', message: 'Unexpected ' + stage + ' error.' }
  }
}

export function createExtractRouter() {
  const router = express.Router()
  router.use(express.json({ limit: '15mb' }))

  router.post('/api/extract', async (req, res) => {
    const retrySec = isRateLimited(req.ip || 'unknown')
    if (retrySec > 0) {
      return res.set('Retry-After', String(retrySec)).status(429).json({
        error: { code: 'rate_limited', message: 'Too many extraction requests. Please wait.', retryAfterMs: retrySec * 1000 },
      })
    }

    const { front, back, side } = req.body || {}
    const validationError =
      validatePhoto(front, 'Front', true) ||
      validatePhoto(back, 'Back', true) ||
      validatePhoto(side, 'Side', false)

    if (validationError) {
      return res.status(400).json({ error: { code: 'invalid_request', message: validationError } })
    }

    if (activeExtractions >= MAX_CONCURRENT) {
      return res.set('Retry-After', '5').status(503).json({
        error: { code: 'busy', message: 'Server is busy processing other labels. Please try again in a few seconds.', retryAfterMs: 5000 },
      })
    }

    const controller = new AbortController()
    const onClose = () => {
      if (!res.writableEnded) controller.abort()
    }
    res.on('close', onClose)

    activeExtractions += 1
    try {
      const result = await req.app.locals.gemma.extract(
        { front, back, ...(side ? { side } : {}) },
        controller.signal,
      )
      return res.set('Cache-Control', 'no-store').json({
        extraction: result.data,
        meta: { latencyMs: result.latencyMs },
      })
    } catch (error) {
      const mapped = mapGemmaError(error)
      if (mapped.retryAfterMs) {
        res.set('Retry-After', String(Math.ceil(mapped.retryAfterMs / 1000)))
      }
      return res.status(mapped.status).json({
        error: {
          code: mapped.code,
          message: mapped.message,
          ...(mapped.retryAfterMs != null ? { retryAfterMs: mapped.retryAfterMs } : {}),
        },
      })
    } finally {
      activeExtractions = Math.max(0, activeExtractions - 1)
      res.off('close', onClose)
    }
  })

  return router
}
