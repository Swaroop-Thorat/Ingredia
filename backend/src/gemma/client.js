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
  const provider = env.AI_PROVIDER === 'ollama' ? 'ollama' : 'google'
  const model = provider === 'ollama'
    ? (env.OLLAMA_MODEL || 'gemma4:e2b')
    : (env.GEMMA_MODEL || 'gemma-4-26b-a4b-it')
  const key = env.GEMMA_API_KEY
  const requested = Number(env.OLLAMA_NUM_CTX)
  const numCtx = Number.isInteger(requested) && requested >= 4096 && requested <= 16384 ? requested : 8192
  const ollamaBase = (env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '')
  const ai = provider === 'google' && key && send === fetch ? new GoogleGenAI({ apiKey: key }) : null

  return async function generate({ prompt, images = [], schema, validate = () => true, evidenceBytes, constrain,
    maxOutputTokens = 4096, signal, timeoutMs = provider === 'ollama' ? 120000 : 75000 }) {
    if (provider === 'google' && !key) throw new GemmaError('authentication')
    if (!model || typeof model !== 'string') throw new GemmaError('model_unavailable')
    if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > 32768
      || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000
      || !prompt?.trim() || images.length > 3 || images.reduce((n, i) => n + i.data?.length, 0) > 18000000) {
      throw new GemmaError('invalid_request')
    }

    const parts = images.flatMap(image => [{ text: image.side ?? 'image' }, imagePart(image)])
    const generationConfig = { maxOutputTokens }
    let jsonSchema = null
    if (schema) {
      jsonSchema = z.toJSONSchema(schema)
      delete jsonSchema.$schema
      if (provider === 'ollama') constrain?.(jsonSchema)
      if (provider === 'google' && nativeJson) {
        Object.assign(generationConfig, { responseMimeType: 'application/json', responseJsonSchema: jsonSchema })
      } else if (provider === 'google') {
        prompt += '\nOnly JSON, no markdown. Required schema: ' + JSON.stringify(jsonSchema)
      }
    }

    const controller = new AbortController()
    const cancel = () => controller.abort()
    if (signal?.aborted) throw new GemmaError('cancelled')
    signal?.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(cancel, timeoutMs)
    const attempts = []
    let correction = ''
    const start = performance.now()

    try {
      for (let i = 0; i < 2; i++) {
        const text = i ? prompt + '\nRegenerate the entire JSON. Correct these failures (zero-based paths): ' + correction : prompt
        let raw = ''

        if (provider === 'ollama') {
          const response = await send(`${ollamaBase}/api/chat`, {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model,
              stream: false,
              ...(jsonSchema ? { format: jsonSchema } : {}),
              think: false,
              options: { num_ctx: numCtx, num_predict: Math.min(numCtx, maxOutputTokens), temperature: 0 },
              messages: [{
                role: 'user',
                content: text,
                ...(images.length ? { images: images.map(img => img.data) } : {}),
              }],
            }),
          })
          const body = await response.json().catch(() => null)
          if (controller.signal.aborted) throw new GemmaError('timeout')
          if (!response.ok) throw httpError(response, body)
          const input = body?.prompt_eval_count
          const output = body?.eval_count
          attempts.push({ input, output, total: (input || 0) + (output || 0) })
          console.info('[ai:usage]', JSON.stringify({ attempt: i + 1, input, output, evidenceBytes, numCtx,
            promptChars: text.length, finish: body?.done_reason, thinkingChars: body?.message?.thinking?.length ?? 0 }))
          if (body?.done_reason === 'length') throw new GemmaError('output_limit')
          raw = String(body?.message?.content || '').trim()
          if (!raw) {
            console.warn('[ai:empty]', JSON.stringify({ provider, model, doneReason: body?.done_reason ?? null }))
            throw new GemmaError('malformed_response')
          }
        } else {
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
          attempts.push({
            input: usage?.promptTokenCount,
            output: usage?.candidatesTokenCount,
            total: usage?.totalTokenCount,
            thinking: usage?.thoughtsTokenCount,
          })
          const candidate = body?.candidates?.[0]
          if (body?.promptFeedback?.blockReason || ['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT'].includes(candidate?.finishReason)) {
            throw new GemmaError('blocked')
          }
          if (candidate?.finishReason === 'MAX_TOKENS') throw new GemmaError('output_limit')
          const content = candidate?.content?.parts
          if (candidate?.finishReason !== 'STOP' || !Array.isArray(content)) {
            console.warn('[ai:finish]', JSON.stringify({ provider, model, finishReason: candidate?.finishReason ?? null }))
            throw new GemmaError('malformed_response')
          }
          raw = content.filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('').trim()
          if (!raw) {
            console.warn('[ai:empty]', JSON.stringify({ provider, model, finishReason: candidate?.finishReason ?? null }))
            throw new GemmaError('malformed_response')
          }
        }

        let data = raw
        if (schema) {
          let parsed
          try {
            parsed = schema.safeParse(JSON.parse(raw))
          } catch {
            correction = 'Invalid JSON. Output one complete object without markdown.'
            console.warn('[ai:json_parse_err]', JSON.stringify({ provider, model, attempt: i + 1, rawLength: raw.length }))
            continue
          }
          if (!parsed.success) {
            correction = parsed.error.issues.slice(0, 8).map(issue =>
              issue.path.join('.') + ': ' + issue.code).join('; ')
            console.warn('[ai:schema_err]', JSON.stringify({
              provider,
              model,
              attempt: i + 1,
              rawLength: raw.length,
              issues: parsed.error.issues.slice(0, 8).map(iss => ({ path: iss.path.join('.'), code: iss.code })),
            }))
            continue
          }
          const issues = []
          if (!validate(parsed.data, issues)) {
            correction = issues.slice(0, 12).map(({ path, code }) => path + ': ' + code).join('; ')
              || 'Recheck field statuses, supplied IDs and evidence links.'
            console.warn('[ai:validate_err]', JSON.stringify({ provider, model, attempt: i + 1, rawLength: raw.length, issues: issues.slice(0, 12) }))
            continue
          }
          data = parsed.data
        }

        const latencyMs = Math.round(performance.now() - start)
        console.info('[ai:ok]', JSON.stringify({
          provider,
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
        provider,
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
