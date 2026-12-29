import { z } from 'zod'
import { createGemmaClient } from '../src/gemma/client.js'

// Local-only synthetic probe. No model output, photos or keys returned.
export default {
  async fetch(_request, env) {
    if (env.PROBE === 'metadata') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + env.GEMMA_MODEL, {
        headers: { 'x-goog-api-key': env.GEMMA_API_KEY }, redirect: 'manual',
      })
      const body = await res.text()
      return Response.json({ ok: res.ok, status: res.status, type: res.headers.get('content-type'),
        reason: body.match(/capacity|exhausted|network|certificate|overloaded|internal error|connection|unavailable|DNS|timeout/i)?.[0] })
    }
    try {
      const send = env.PROBE === 'mock' ? async (_, init) => {
        const { contents, generationConfig } = JSON.parse(init.body)
        if (!generationConfig.responseJsonSchema || !contents[0].parts[1].inlineData) return new Response(null, { status: 400 })
        return Response.json({ candidates: [{ finishReason: 'STOP', content: {
          parts: [{ text: '{"left":"red","right":"blue","sum":17}' }],
        } }] })
      } : fetch
      // This is the Google probe even when Wrangler loads a local Ollama .env.
      const google = { AI_PROVIDER: 'google', GEMMA_API_KEY: env.GEMMA_API_KEY, GEMMA_MODEL: env.GEMMA_MODEL }
      const { data, latencyMs, attempts } = await createGemmaClient(google, send)({
        prompt: 'Report left and right colors in lowercase English and the sum of 11 and 6.',
        images: [{ side: 'front', mimeType: 'image/png', data: env.TEST_IMAGE }],
        schema: z.strictObject({ left: z.string(), right: z.string(), sum: z.number() }), maxOutputTokens: 512,
      })
      return Response.json({ ok: data.left === 'red' && data.right === 'blue' && data.sum === 17, latencyMs, attempts })
    } catch (error) {
      return Response.json({ ok: false, code: error.code, status: error.status,
        retryAfterMs: error.retryAfterMs, highDemand: error.highDemand })
    }
  },
}
