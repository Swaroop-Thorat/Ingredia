import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createApp } from './src/app.js'
import { createProviders } from './src/insights/providers.js'

const label = { product: 'Oat bars', brand: 'Example', barcode: '0123456789012', ingredients: [] }
const product = { product_name: 'Oat bars', brands: 'Example', code: label.barcode, quantity: '50g' }
const signal = new AbortController().signal

test('exact barcode preserves leading zero and reports quantity differences', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async (url, config) => {
    assert.match(url.pathname, /0123456789012/)
    assert.match(config.headers['User-Agent'], /Ingredia/)
    return Response.json({ status: 1, product })
  })
  const result = await createProviders().product({ ...label, quantity: '20g' }, signal)
  assert.equal(result.data.barcode, label.barcode)
  assert.deepEqual(result.data.discrepancies, ['quantity'])
  assert.equal(calls.mock.callCount(), 1)
})

test('name/brand fallback rejects mismatches and ambiguous variants', async t => {
  let products = [product]
  t.mock.method(globalThis, 'fetch', async url => Response.json(
    url.pathname.startsWith('/api/') ? { status: 0 } : { products }))
  const api = createProviders()
  assert.equal((await api.product(label, signal)).status, 'ok')
  products = [{ ...product, brands: 'Unrelated' }]
  assert.equal((await api.product(label, signal)).status, 'not_found')
  products = [product, { ...product, code: '0123456789013' }]
  assert.equal((await api.product({ ...label, barcode: undefined }, signal)).status, 'ambiguous')
  products = [products[1]]
  assert.equal((await api.product(label, signal)).status, 'ambiguous')
})

test('manufacturer takes priority and unrelated redirects are rejected', async t => {
  const page = { title: 'Example Foods', pageid: 12, extract: 'Example Foods is a company founded in 1990.' }
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url.searchParams.get('titles'), 'Example Foods')
    return Response.json({ query: { pages: [page] } })
  })
  const api = createProviders()
  const input = { ...label, manufacturer: page.title }
  assert.equal((await api.company(input, signal)).data.year, 1990)
  page.extract = 'Example Foods is a brand of another company founded in 1900.'
  assert.equal((await api.company(input, signal)).status, 'ambiguous')
  page.title = 'Example'
  assert.equal((await api.company(input, signal)).status, 'ambiguous')
  page.missing = true
  assert.equal((await api.company(input, signal)).status, 'not_found')
})

test('provider throttling pauses subsequent news searches', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }))
  const api = createProviders('fixture')
  await assert.rejects(api.productNews(label, signal), /rate_limited/)
  await assert.rejects(api.ingredientNews({ ingredients: [{ name: 'Sugar', indicator: 'Orange' }] }, signal), /rate_limited/)
  assert.equal(calls.mock.callCount(), 1)
})

test('bounded ingredient search prioritizes red, filters unrelated and unsafe news, caches results', async t => {
  const row = { title: 'Sugar consumption', description: 'Food industry report', source: { name: 'Test' },
    url: 'https://example.org/report', publishedAt: '2026-12-15T12:00:00Z' }
  const calls = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.hostname, 'gnews.io')
    assert.equal(url.searchParams.get('q'), '"sugar" OR "salt"')
    assert.equal(init.headers['X-Api-Key'], 'fixture')
    assert.ok(!url.href.includes('fixture'))
    return Response.json({ articles: [row, row, { ...row, title: 'Sugar production', url: 'javascript:alert(1)' },
      { ...row, title: 'Stocks', url: 'https://example.org/market' }] })
  })
  const input = { ingredients: [{ name: 'salt', indicator: 'Orange' }, { name: 'water', indicator: 'Green' },
    { name: 'sugar', indicator: 'Red' }] }
  const api = createProviders('fixture')
  for (let i = 0; i < 2; i++) assert.equal((await api.ingredientNews(input, signal)).data.length, 1)
  assert.equal(calls.mock.callCount(), 1)
})

test('partial provider errors preserve product news and reject unrelated inputs', async t => {
  const server = createApp('', { GNEWS_API_KEY: 'fixture' }).listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const send = fetch
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.hostname === 'gnews.io') return Response.json({ articles: [{ title: 'Example oat bars recalled',
      description: 'A food recall', source: { name: 'Publisher' }, url: 'https://example.org/item',
      publishedAt: '2026-12-20T00:00:00Z' }] })
    return new Response(null, { status: 503 })
  })
  const post = body => send('http://127.0.0.1:' + server.address().port + '/api/insights', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  assert.equal((await post({ ...label, profiles: [] })).status, 400)
  assert.equal((await post({ ...label, product: 'x'.repeat(200) })).status, 400)
  const { insights } = await (await post(label)).json()
  assert.equal(insights.product.status, 'unavailable')
  assert.equal(insights.company.status, 'unavailable')
  assert.equal(insights.productNews.data[0].publisher, 'Publisher')
  assert.equal(insights.ingredientNews.status, 'not_applicable')
  assert.deepEqual(Object.keys((await (await post({ ...label, sections: ['company'] })).json()).insights), ['company'])
})
