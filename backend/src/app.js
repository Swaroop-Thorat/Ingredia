import express from 'express'
import cors from 'cors'
import { createKnowledgeService } from './knowledge.js'

export function createApp(origins = '', env = {}) {
  const app = express()
  app.locals.retrieveKnowledge = createKnowledgeService(env)
  const allowed = origins.split(',').map(value => value.trim()).filter(Boolean)

  app.disable('x-powered-by')
  app.use(cors({ origin: allowed, methods: ['GET'] }))
  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok' })
  })
  return app
}
