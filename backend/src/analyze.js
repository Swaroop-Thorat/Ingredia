import express from 'express'
import { z } from 'zod'
import { mapGemmaError } from './extract.js'

const MAX_CONCURRENT = 3
let activeAnalyses = 0

const analyzeRequestSchema = z.strictObject({
  ingredients: z.array(z.strictObject({
    id: z.string().regex(/^[\w-]{1,64}$/),
    text: z.string().trim().min(1),
  })).min(1).max(100),
  observations: z.array(z.strictObject({
    id: z.string().regex(/^[\w-]{1,64}$/),
    field: z.string(),
    text: z.string(),
  })).default([]),
})

export function createAnalyzeRouter() {
  const router = express.Router()
  router.use(express.json({ limit: '1mb' }))

  router.post('/api/analyze', async (req, res) => {
    const parsed = analyzeRequestSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'invalid_request', message: 'Confirmed label must include at least one ingredient.' },
      })
    }

    if (activeAnalyses >= MAX_CONCURRENT) {
      return res.set('Retry-After', '5').status(503).json({
        error: { code: 'busy', message: 'Server is busy analyzing other labels. Please try again shortly.', retryAfterMs: 5000 },
      })
    }

    const controller = new AbortController()
    const onClose = () => {
      if (!res.writableEnded) controller.abort()
    }
    res.on('close', onClose)

    activeAnalyses += 1
    try {
      const confirmed = parsed.data
      let retrieval
      try {
        retrieval = await req.app.locals.retrieveKnowledge(
          confirmed.ingredients.map(i => ({ id: i.id, name: i.text })),
        )
      } catch {
        retrieval = { status: 'unavailable', matches: [], ingredients: {} }
      }

      const result = await req.app.locals.gemma.analyze(confirmed, retrieval, {
        signal: controller.signal,
      })

      // The model may describe a quantity gap without mentioning the lookup gap.
      // Preserve its validated uncertainty and disclose the actual retrieval outcome.
      const ingredients = result.data.ingredients.map((row, index) => {
        const note = retrieval.status !== 'available'
          ? 'Knowledge retrieval was unavailable.'
          : retrieval.results[index].status === 'unmatched'
            ? 'No matching knowledge record was found.'
            : null
        return note ? { ...row, uncertainty: [note, ...row.uncertainty] } : row
      })
      return res.set('Cache-Control', 'no-store').json({
        analysis: { ...result.data, ingredients },
        meta: {
          latencyMs: result.latencyMs,
          retrievalStatus: retrieval?.status || 'unavailable',
        },
      })
    } catch (error) {
      if (error instanceof TypeError && error.message === 'Remove contact information') {
        return res.status(400).json({
          error: { code: 'contact_information', message: 'Remove contact information from the label and retry.' },
        })
      }
      const mapped = mapGemmaError(error, 'analysis')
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
      activeAnalyses = Math.max(0, activeAnalyses - 1)
      res.off('close', onClose)
    }
  })

  return router
}
