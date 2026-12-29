import { z } from 'zod'
import { GoogleGenAI } from '@google/genai'

export class GemmaError extends Error {
  constructor(code, metadata = {}) {
    super(code)
    this.name = 'GemmaError'
    this.code = code
    Object.assign(this, metadata)
  }
}

function imagePart({ mimeType, data }) {
  const prefix = { 'image/png': 'iVBORw0KGgo', 'image/jpeg': '/9j/', 'image/webp': 'UklGR' }
  if (!Object.hasOwn(prefix, mimeType) || typeof data !== 'string' || !data.startsWith(prefix[mimeType])
    || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
    || (mimeType === 'image/webp' && atob(data.slice(0, 16)).slice(8) !== 'WEBP')) {
    throw new GemmaError('invalid_image')
  }
  return { inlineData: { mimeType, data } }
}

function httpError(response, body) {
  const status = response.status
  const retry = response.headers.get('retry-after')
  const delay = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()
  const retryAfterMs = Number.isFinite(delay) ? Math.max(0, delay) : null
  const auth = status === 401 || status === 403 ||
    body?.error?.details?.some?.(d => d.reason === 'API_KEY_INVALID')
  const code = auth ? 'authentication' : status === 429 || status === 402 ? 'quota'
    : status === 404 ? 'model_unavailable' : [408, 504].includes(status) ? 'timeout'
    : status >= 500 ? 'unavailable' : 'request_rejected'
  const highDemand = status === 503 && /high demand|overloaded|capacity/i.test(body?.error?.message)
  return new GemmaError(code, { status, retryAfterMs, highDemand })
}

export function createGemmaClient(env, send = fetch, nativeJson = env.GEMMA_MODEL !== 'gemma-4-31b-it') {
  const { GEMMA_MODEL: model, GEMMA_API_KEY: key } = env
  const ai = key && send === fetch ? new GoogleGenAI({ apiKey: key }) : null
  return async function generate({ prompt, images = [], schema, validate = () => true,
    maxOutputTokens = 4096, signal, timeoutMs = 75000 }) {
    if (!key) throw new GemmaError('authentication')
    if (!model || typeof model !== 'string') throw new GemmaError('model_unavailable')
    if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > 32768
      || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000
      || !prompt?.trim() || images.length > 3 || images.reduce((n, i) => n + i.data?.length, 0) > 18000000) {
      throw new GemmaError('invalid_request')
    }
    const parts = images.flatMap(image => [{ text: image.side ?? 'image' }, imagePart(image)])
    const generationConfig = { maxOutputTokens }
    if (schema) {
      const json = z.toJSONSchema(schema)
      delete json.$schema
      if (nativeJson) {
        Object.assign(generationConfig, { responseMimeType: 'application/json', responseJsonSchema: json })
      } else {
        prompt += '\nOnly JSON, no markdown. Required schema: ' + JSON.stringify(json)
      }
    }
    const controller = new AbortController()
    const cancel = () => controller.abort()
    if (signal?.aborted) throw new GemmaError('cancelled')
    signal?.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(cancel, timeoutMs)
    const attempts = []
    const start = performance.now()
    try {
      for (let i = 0; i < 2; i++) {
        const text = i ? prompt + '\nReturn a single complete valid JSON value matching all constraints.' : prompt
        let body
        if (ai) {
          try {
            body = await ai.models.generateContent({
              model,
              contents: [{ role: 'user', parts: [...parts, { text }] }],
              config: { ...generationConfig, abortSignal: controller.signal },
            })
          } catch (sdkErr) {
            if (controller.signal.aborted) throw new GemmaError('timeout')
            const status = sdkErr?.status ?? 503
            const auth = status === 401 || status === 403
            const code = auth ? 'authentication' : status === 429 || status === 402 ? 'quota'
              : status === 404 ? 'model_unavailable' : [408, 504].includes(status) ? 'timeout'
              : status >= 500 ? 'unavailable' : 'request_rejected'
            throw new GemmaError(code, { status, retryAfterMs: null, highDemand: status === 503 })
          }
        } else {
          const response = await send('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
            method: 'POST', redirect: 'manual', signal: controller.signal,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({ contents: [{ role: 'user', parts: [...parts, { text }] }], generationConfig }),
          })
          body = await response.json().catch(() => null)
          if (controller.signal.aborted) throw new GemmaError('timeout')
          if (!response.ok) throw httpError(response, body)
        }
        const usage = body?.usageMetadata
        attempts.push({ input: usage?.promptTokenCount, output: usage?.candidatesTokenCount,
          total: usage?.totalTokenCount, thinking: usage?.thoughtsTokenCount })
        const candidate = body?.candidates?.[0]
        if (body?.promptFeedback?.blockReason || ['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT'].includes(candidate?.finishReason)) {
          throw new GemmaError('blocked')
        }
        if (candidate?.finishReason === 'MAX_TOKENS') throw new GemmaError('output_limit')
        const content = candidate?.content?.parts
        if (candidate?.finishReason !== 'STOP' || !Array.isArray(content)) {
          console.warn('[ai:finish]', JSON.stringify({ model, finishReason: candidate?.finishReason ?? null }))
          throw new GemmaError('malformed_response')
        }
        const raw = content.filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('').trim()
        if (!raw) {
          console.warn('[ai:empty]', JSON.stringify({ model, finishReason: candidate?.finishReason ?? null }))
          throw new GemmaError('malformed_response')
        }
        let data = raw
        if (schema) {
          let parsed
          try {
            parsed = schema.safeParse(JSON.parse(raw))
          } catch {
            console.warn('[ai:json_parse_err]', JSON.stringify({ model, attempt: i + 1, rawLength: raw.length }))
            continue
          }
          if (!parsed.success) {
            console.warn('[ai:schema_err]', JSON.stringify({
              model,
              attempt: i + 1,
              rawLength: raw.length,
              paths: parsed.error.issues.slice(0, 5).map(iss => iss.path.join('.')),
            }))
            continue
          }
          if (!validate(parsed.data)) {
            console.warn('[ai:validate_err]', JSON.stringify({ model, attempt: i + 1, rawLength: raw.length }))
            continue
          }
          data = parsed.data
        }
        const latencyMs = Math.round(performance.now() - start)
        console.info('[ai:ok]', JSON.stringify({
          model,
          imageCount: images.length,
          imageChars: images.reduce((n, img) => n + (img.data?.length || 0), 0),
          latencyMs,
          attempts,
        }))
        return { data, attempts, latencyMs }
      }
      throw new GemmaError('malformed_response')
    } catch (error) {
      const latencyMs = Math.round(performance.now() - start)
      const code = signal?.aborted ? 'cancelled'
        : controller.signal.aborted ? 'timeout'
        : error instanceof GemmaError ? error.code : 'unavailable'
      console.warn('[ai:err]', JSON.stringify({
        model,
        imageCount: images.length,
        imageChars: images.reduce((n, img) => n + (img.data?.length || 0), 0),
        latencyMs,
        code,
        status: error?.status ?? null,
      }))
      if (signal?.aborted) throw new GemmaError('cancelled')
      if (controller.signal.aborted) throw new GemmaError('timeout')
      if (error instanceof GemmaError) throw error
      throw new GemmaError('unavailable')
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
  }
}
