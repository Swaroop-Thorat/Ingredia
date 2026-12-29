import express from 'express'
import { z } from 'zod'
import { indicators } from '../gemma/schemas.js'
import { createProviders } from './providers.js'

const name = z.string().trim().max(180).regex(/^[^@\x00-\x1f]*$/)
const sections = ['product', 'company', 'productNews', 'ingredientNews']
const schema = z.strictObject({
  product: name.optional(), brand: name.optional(), manufacturer: name.optional(),
  barcode: z.string().regex(/^(?:\d{8}|\d{12,14})$/).optional(),
  quantity: name.optional(), category: name.optional(),
  ingredients: z.array(z.strictObject({ name: name.min(1), indicator: z.enum(indicators) })).max(100),
  sections: z.array(z.enum(sections)).min(1).max(4).default(sections),
})

export function createInsightsRouter(env) {
  const router = express.Router()
  const providers = createProviders(env.GNEWS_API_KEY)
  let active = 0
  let recent = []
  router.post('/api/insights', express.json({ limit: '48kb', inflate: false }), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: { code: 'invalid_request', message: 'Check the confirmed label details.' } })
    recent = recent.filter(t => Date.now() - t < 60000)
    if (active >= 3 || recent.length >= 20) {
      const busy = active >= 3
      const wait = busy ? 5 : 60
      return res.status(busy ? 503 : 429).set('Retry-After', String(wait)).json({
        error: { code: busy ? 'busy' : 'rate_limited', message: 'Please retry later.', retryAfterMs: wait * 1000 },
      })
    }
    active++
    recent.push(Date.now())
    const controller = new AbortController()
    const close = () => controller.abort()
    res.on('close', close)
    try {
      const { sections, ...label } = parsed.data
      const entries = await Promise.all([...new Set(sections)].map(async key => {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8500)])
        try {
          return [key, await providers[key](label, signal)]
        } catch (error) {
          return [key, { status: error.message === 'rate_limited' ? 'rate_limited' : 'unavailable' }]
        }
      }))
      const insights = Object.fromEntries(entries)
      const products = insights.productNews?.data
      const ingredients = insights.ingredientNews?.data
      if (products && ingredients) {
        const unique = ingredients.filter(a => !products.some(b =>
          a.url === b.url || a.title.toLowerCase() === b.title.toLowerCase()))
        insights.ingredientNews = unique.length ? { status: 'ok', data: unique } : { status: 'already_shown' }
      }
      if (!controller.signal.aborted) res.json({ insights })
    } finally {
      active--
      res.off('close', close)
    }
  })
  router.use('/api/insights', (error, req, res, next) => {
    if (res.headersSent) return next(error)
    res.status(error.status === 413 ? 413 : 400).json({ error: { code: 'invalid_request', message: 'Invalid Insights request.' } })
  })
  return router
}
