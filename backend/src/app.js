import express from 'express'
import cors from 'cors'
import { createKnowledgeService } from './knowledge.js'
import { createStages } from './gemma/stages.js'
import { createExtractRouter } from './extract.js'
import { createAnalyzeRouter } from './analyze.js'
import { createPersonalizeRouter } from './personalize.js'
import { createInsightsRouter } from './insights/router.js'

export function createApp(origins = '', env = {}) {
  const app = express()
  app.locals.retrieveKnowledge = createKnowledgeService(env)
  app.locals.gemma = createStages(env)
  const allowed = origins.split(',').map(value => value.trim()).filter(Boolean)

  app.disable('x-powered-by')
  app.use(cors({ origin: allowed, methods: ['GET', 'POST'] }))
  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok' })
  })
  app.use(createInsightsRouter(env))
  app.use(createExtractRouter())
  app.use(createAnalyzeRouter())
  app.use(createPersonalizeRouter())
  return app
}
