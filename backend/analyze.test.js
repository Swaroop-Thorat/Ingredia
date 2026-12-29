import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './src/app.js'
import { createStages } from './src/gemma/stages.js'

test('analysis redacts packaging contacts without changing confirmed text', async () => {
  const stages = createStages({}, options => options)
  const warning = 'Contains wheat. Contact fixture@example.invalid or +91 12345 67890'
  const label = {
    ingredients: [{ id: 'ing-1', text: 'Wheat flour' }],
    observations: [{ id: 'obs-warnings', field: 'warnings', text: warning }],
  }
  const { prompt } = await stages.analyze(label, { status: 'unavailable' })
  assert.equal(prompt.includes('fixture@example.invalid'), false)
  assert.equal(prompt.includes('12345 67890'), false)
  assert.match(prompt, /Contains wheat/)
  assert.equal(label.observations[0].text, warning)
})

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
    assert.deepEqual(body.analysis.ingredients[0].uncertainty, ['Knowledge retrieval was unavailable.'])
    assert.equal(body.meta.retrievalStatus, 'unavailable')
  })
})

test('analysis distinguishes no match from retrieval failure and keeps model uncertainty', async () => {
  const app = createApp()
  app.locals.retrieveKnowledge = async () => ({
    status: 'available', results: [{ id: 'ing-1', status: 'unmatched', candidates: [] }], ingredients: {},
  })
  app.locals.gemma.analyze = async () => ({
    data: { ingredients: [{ ...SAMPLE_ANALYSIS.ingredients[0], uncertainty: ['Amount unknown.'] }] },
  })
  await withServer(app, async base => {
    const res = await fetch(base + '/api/analyze', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredients: [{ id: 'ing-1', text: 'Wheat flour' }] }),
    })
    assert.equal(res.status, 200)
    assert.deepEqual((await res.json()).analysis.ingredients[0].uncertainty,
      ['No matching knowledge record was found.', 'Amount unknown.'])
  })
})
