import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './src/app.js'

const CONFIRMED = {
  ingredients: [{ id: 'ing-1', text: 'Wheat flour' }],
  observations: [{ id: 'obs-allergens', field: 'allergens', text: 'Contains wheat' }],
}

const ANALYSIS = {
  ingredients: [{
    id: 'ing-1',
    identity: 'Wheat flour',
    explanation: 'Milled wheat grain.',
    nature: 'Plant-derived',
    usualSources: ['Wheat'],
    purpose: 'Base',
    dietaryClassification: 'Vegetarian, Vegan',
    indicator: 'Green',
    context: 'Contains gluten.',
    uncertainty: [],
    references: [],
  }],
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

test('POST /api/personalize rejects non-fictional profiles', async () => {
  const app = createApp('http://127.0.0.1:5173', {})
  await withServer(app, async base => {
    const res = await fetch(`${base}/api/personalize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        confirmed: CONFIRMED,
        analysis: ANALYSIS,
        profiles: [{ fictional: false, age: 30, dietaryPreference: 'Vegan', conditions: [], allergies: [], intolerances: [] }],
      }),
    })
    assert.equal(res.status, 400)
  })
})

test('POST /api/personalize returns verdicts for multiple fictional profiles', async () => {
  const app = createApp('http://127.0.0.1:5173', {})
  app.locals.gemma.personalize = async (_c, _a, profiles) => ({
    data: {
      profiles: profiles.map((_, i) => ({
        id: `p${i}`,
        verdict: i === 0 ? 'Avoid' : 'No concern found',
        uncertainty: [],
        reasons: [{
          attribute: 'allergies',
          explanation: i === 0 ? 'Contains wheat allergen.' : 'No conflict found.',
          level: i === 0 ? 'Avoid' : 'No concern found',
          labelRefs: ['obs-allergens'],
          limitations: [],
        }],
      })),
    },
    latencyMs: 40,
  })

  await withServer(app, async base => {
    const res = await fetch(`${base}/api/personalize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        confirmed: CONFIRMED,
        analysis: ANALYSIS,
        profiles: [
          { fictional: true, age: 25, dietaryPreference: 'No preference', conditions: [], allergies: ['Wheat'], intolerances: [] },
          { fictional: true, age: 40, dietaryPreference: 'Vegetarian', conditions: [], allergies: [], intolerances: [] },
        ],
      }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.personalization.profiles.length, 2)
    assert.equal(body.personalization.profiles[0].verdict, 'Avoid')
    assert.equal(body.personalization.profiles[1].verdict, 'No concern found')
  })
})
