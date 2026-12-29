import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './src/app.js'
import { createStages } from './src/gemma/stages.js'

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

const demo = { fictional: true, age: 30, dietaryPreference: 'Vegetarian', conditions: [], allergies: ['Wheat'], intolerances: [] }

test('packaging contact details are removed only from the personalization prompt', async () => {
  const stages = createStages({}, options => options)
  const warning = { id: 'obs-warnings', field: 'warnings', text: 'Contains wheat. Contact care@example.invalid' }
  const confirmed = { ...CONFIRMED, observations: [...CONFIRMED.observations, warning] }
  const { prompt } = await stages.personalize(confirmed, ANALYSIS, [{ ...demo, name: 'PrivateName' }])
  assert.doesNotMatch(prompt, /@|PrivateName/)
  assert.match(prompt, /Contains wheat\. Contact \[email removed\]/)
  assert.match(warning.text, /care@example.invalid/)
  await assert.rejects(stages.personalize(confirmed, ANALYSIS, [{ ...demo, allergies: ['user@example.invalid'] }]))
})

test('pre-inference contact, order and ID errors return safe actionable 400 responses', async () => {
  const app = createApp()
  app.locals.gemma = createStages({}, () => assert.fail('must reject before inference'))
  await withServer(app, async base => {
    for (const [confirmed, code] of [
      [{ ...CONFIRMED, observations: [{ ...CONFIRMED.observations[0], text: '@private' }] }, 'contact_information'],
      [{ ...CONFIRMED, ingredients: [{ id: 'ing-2', text: 'Other' }] }, 'stale_analysis'],
      [{ ...CONFIRMED, observations: [{ ...CONFIRMED.observations[0], id: 'ing-1' }] }, 'duplicate_id'],
    ]) {
      const response = await fetch(base + '/api/personalize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed, analysis: ANALYSIS, profiles: [demo] }),
      })
      assert.equal(response.status, 400)
      const body = await response.json()
      assert.equal(body.error.code, code)
      assert.doesNotMatch(body.error.message, /private/)
    }
  })
})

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
