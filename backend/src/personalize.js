import express from 'express'
import { z } from 'zod'
import { mapGemmaError } from './extract.js'
import { demoProfile, intelligenceSchema } from './gemma/schemas.js'

const MAX_CONCURRENT = 3
let activePersonalizations = 0

const inputErrors = new Map([
  ['Duplicate observation ID', ['duplicate_id', 'Label IDs must be unique. Please analyze the confirmed label again.']],
  ['Stale ingredient analysis', ['stale_analysis', 'The analysis no longer matches the confirmed label. Please analyze it again.']],
  ['Remove contact information', ['contact_information', 'Remove contact information from the label and retry.']],
])

const personalizeRequestSchema = z.strictObject({
  confirmed: z.strictObject({
    ingredients: z.array(z.strictObject({
      id: z.string().regex(/^[\w-]{1,64}$/),
      text: z.string().trim().min(1),
    })).min(1).max(100),
    observations: z.array(z.strictObject({
      id: z.string().regex(/^[\w-]{1,64}$/),
      field: z.string(),
      text: z.string(),
    })).default([]),
  }),
  analysis: intelligenceSchema,
  profiles: z.array(demoProfile).max(20),
})

export function createPersonalizeRouter() {
  const router = express.Router()
  router.use(express.json({ limit: '1mb' }))

  router.post('/api/personalize', async (req, res) => {
    const parsed = personalizeRequestSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'invalid_request',
          message: 'Valid confirmed label, ingredient analysis, and fictional demo profiles are required.',
        },
      })
    }

    if (activePersonalizations >= MAX_CONCURRENT) {
      return res.set('Retry-After', '5').status(503).json({
        error: { code: 'busy', message: 'Server is busy. Please try again shortly.', retryAfterMs: 5000 },
      })
    }

    const controller = new AbortController()
    const onClose = () => {
      if (!res.writableEnded) controller.abort()
    }
    res.on('close', onClose)

    activePersonalizations += 1
    try {
      const { confirmed, analysis, profiles } = parsed.data
      const result = await req.app.locals.gemma.personalize(
        confirmed,
        analysis,
        profiles,
        controller.signal,
      )
      return res.set('Cache-Control', 'no-store').json({
        personalization: result.data,
        meta: { latencyMs: result.latencyMs },
      })
    } catch (error) {
      const invalid = error instanceof TypeError && inputErrors.get(error.message)
      if (invalid) {
        const [code, message] = invalid
        console.warn('[personalize:input]', { code })
        return res.status(400).json({ error: { code, message } })
      }
      const mapped = mapGemmaError(error, 'personalization')
      if (mapped.status === 500) {
        console.warn('[personalize:unexpected]', {
          type: error instanceof z.ZodError ? 'schema' : error instanceof TypeError ? 'type' : 'internal',
          ingredients: parsed.data.confirmed.ingredients.length,
          observations: parsed.data.confirmed.observations.length,
          profiles: parsed.data.profiles.length,
        })
      }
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
      activePersonalizations = Math.max(0, activePersonalizations - 1)
      res.off('close', onClose)
    }
  })

  return router
}
