import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './src/app.js'

const SAMPLE_ANALYSIS = {
  ingredients: [
    {
      id: 'ing-1',
      identity: 'Wheat flour',
      explanation: 'Refined or whole grain flour milled from wheat.',
      nature: 'Plant-derived grain',
      usualSources: ['Wheat'],
      purpose: 'Base structure',
      dietaryClassification: 'Vegetarian, Vegan',
      indicator: 'Green',
      context: 'Common staple grain; contains gluten.',
      uncertainty: [],
      references: [],
    },
  ],
}

async function withServer(app, fn) {
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  try {
    const { port } = server.address()
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

test('POST /api/analyze rejects empty ingredients', async () => {
  const app = createApp('http://127.0.0.1:5173', {})
  await withServer(app, async base => {
    const res = await fetch(`${base}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredients: [], observations: [] }),
    })
    assert.equal(res.status, 400)
  })
})

test('POST /api/analyze returns structured analysis and handles retrieval fallback', async () => {
  const app = createApp('http://127.0.0.1:5173', {})
  app.locals.retrieveKnowledge = async () => {
    throw new Error('DB offline')
  }
  app.locals.gemma.analyze = async (confirmed, retrieval, { signal }) => {
    assert.equal(signal.aborted, false)
    assert.equal(retrieval.status, 'unavailable')
    assert.equal(confirmed.ingredients[0].text, 'Wheat flour')
    return { data: SAMPLE_ANALYSIS, latencyMs: 55 }
  }

  await withServer(app, async base => {
    const res = await fetch(`${base}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ingredients: [{ id: 'ing-1', text: 'Wheat flour' }],
        observations: [],
      }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.analysis.ingredients[0].indicator, 'Green')
    assert.equal(body.meta.retrievalStatus, 'unavailable')
  })
})
