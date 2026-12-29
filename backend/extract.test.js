import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './src/app.js'
import { GemmaError } from './src/gemma/client.js'

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

const SAMPLE_EXTRACTION = {
  product: { raw: 'Demo Biscuits', side: 'front', status: 'visible' },
  brand: { raw: 'Demo Brand', side: 'front', status: 'visible' },
  manufacturer: { raw: null, side: null, status: 'absent' },
  ingredientText: { raw: 'Wheat flour, Sugar, Palm oil', side: 'back', status: 'visible' },
  ingredients: ['Wheat flour', 'Sugar', 'Palm oil'],
  additives: [],
  nutritionText: { raw: 'Energy 450 kcal per 100g', side: 'back', status: 'visible' },
  nutrition: [{ raw: 'Energy 450 kcal', nutrient: 'Energy', amount: '450', unit: 'kcal', basis: 'per_100_g' }],
  allergens: { raw: 'Contains wheat', side: 'back', status: 'visible' },
  crossContact: { raw: null, side: null, status: 'absent' },
  dietarySymbols: { raw: 'Vegetarian', side: 'front', status: 'visible' },
  declarations: { raw: null, side: null, status: 'absent' },
  warnings: { raw: null, side: null, status: 'absent' },
  barcode: { raw: null, side: null, status: 'absent' },
  review: [],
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

test('POST /api/extract rejects missing back photo', async () => {
  const app = createApp('http://127.0.0.1:5173', {})
  await withServer(app, async base => {
    const res = await fetch(`${base}/api/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ front: { mimeType: 'image/png', data: PNG_1X1 } }),
    })
    assert.equal(res.status, 400)
    const body = await res.json()
    assert.equal(body.error.code, 'invalid_request')
  })
})

test('POST /api/extract returns structured extraction from fixture without premature abort', async () => {
  const app = createApp('http://127.0.0.1:5173', {})
  app.locals.gemma.extract = async (_photos, signal) => {
    await new Promise(resolve => setTimeout(resolve, 30))
    assert.equal(signal?.aborted, false)
    return { data: SAMPLE_EXTRACTION, latencyMs: 42 }
  }
  await withServer(app, async base => {
    const res = await fetch(`${base}/api/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        front: { mimeType: 'image/png', data: PNG_1X1 },
        back: { mimeType: 'image/png', data: PNG_1X1 },
      }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.extraction.product.raw, 'Demo Biscuits')
    assert.deepEqual(body.extraction.ingredients, ['Wheat flour', 'Sugar', 'Palm oil'])
  })
})

test('POST /api/extract maps 429 quota and 503 unavailable errors', async () => {
  const app = createApp('http://127.0.0.1:5173', {})
  app.locals.gemma.extract = async () => {
    throw new GemmaError('quota', { status: 429, retryAfterMs: 12000 })
  }
  await withServer(app, async base => {
    const res429 = await fetch(`${base}/api/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        front: { mimeType: 'image/png', data: PNG_1X1 },
        back: { mimeType: 'image/png', data: PNG_1X1 },
      }),
    })
    assert.equal(res429.status, 429)
    assert.equal(res429.headers.get('retry-after'), '12')

    app.locals.gemma.extract = async () => {
      throw new GemmaError('unavailable', { status: 503, highDemand: true })
    }
    const res503 = await fetch(`${base}/api/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        front: { mimeType: 'image/png', data: PNG_1X1 },
        back: { mimeType: 'image/png', data: PNG_1X1 },
      }),
    })
    assert.equal(res503.status, 503)
    const body503 = await res503.json()
    assert.equal(body503.error.code, 'service_unavailable')
  })
})
