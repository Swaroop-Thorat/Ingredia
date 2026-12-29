import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import assert from 'node:assert/strict'
import { unstable_dev } from 'wrangler'
import { createApp } from '../src/app.js'
import { createServerClient } from '../src/supabase.js'
import { compactEvidence } from '../src/gemma/evidence.js'

const env = process.env
const rpc = 'retrieve_ingredient_knowledge'
const batch = [
  { name: 'Tartrazine' }, { name: 'Vitamin C' }, { identifier: 'INS 322(i)' },
  { name: 'E102' }, { identifier: 'CAS 50-81-7' }, { name: 'alum' },
  { name: 'fictional-ingredia-unknown' }, { name: 'Lecithin', identifier: 'E102' },
  { name: 'Tartrazine' }, ...['sugar', 'salt', 'water', 'citric acid', 'caffeine',
    'E300', 'sodium chloride', 'pectin', 'glycerol', 'glucose', 'sorbitol'].map(name => ({ name })),
].map((item, index) => ({ id: String(index), ...item }))

test('Express internal service, 20 ordered occurrences in one request', async t => {
  const app = createApp('', env)
  const send = globalThis.fetch
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (...args) => {
    requests++
    const start = performance.now()
    const response = await send(...args)
    const bytes = (await response.clone().arrayBuffer()).byteLength
    console.log('RPC', response.status, Math.round(performance.now() - start), 'ms', bytes, 'bytes')
    return response
  })
  const data = await app.locals.retrieveKnowledge(batch)
  assert.equal(requests, 1)
  assert.equal(data.status, 'available')
  const compact = compactEvidence(data)
  const size = Buffer.byteLength(JSON.stringify(compact))
  assert.ok(size <= 16000)
  assert.equal(compact.matches.length, batch.length)
  console.log('Compact evidence bytes', size, 'omitted links', compact.omitted)
  assert.deepEqual(data.results.map(row => row.id), batch.map(item => item.id))
  const rows = data.results.slice(0, 9)
  for (const row of rows) console.log(row.id, row.status, row.candidates.map(c =>
    [data.ingredients[c.ingredient_id].name, c.methods]))
  assert.deepEqual(rows.map(row => row.status), [
    'matched', 'matched', 'matched', 'matched', 'matched', 'ambiguous', 'unmatched', 'conflict', 'matched',
  ])
  assert.deepEqual(rows[0].candidates, rows[8].candidates)
  assert.equal(rows[5].candidates.length, 2)
  for (const [i, method] of ['canonical', 'alias', 'identifier', 'identifier', 'identifier'].entries()) {
    assert.deepEqual(rows[i].candidates[0].methods, [method])
  }
  assert.equal(rows[0].candidates[0].ingredient_id, rows[3].candidates[0].ingredient_id)
  assert.equal(rows[1].candidates[0].ingredient_id, rows[4].candidates[0].ingredient_id)
  const details = Object.values(data.ingredients)
  const evidence = details.flatMap(d => d.evidence)
  assert.ok(evidence.some(e => e.truncated && e.source_refs.length))
  assert.ok(evidence.some(e => e.reference_value.value != null && e.reference_value.unit))
  assert.ok(details.some(d => d.regulations.some(r => r.state === 'effective')))
  assert.ok(details.some(d => d.additives.some(a => a.ins === '322(i)')))
})

test('SQL validates batch limits and identifier shape', async () => {
  const client = createServerClient(env)
  for (const inputs of [[], Array(101).fill({ id: 'x', name: 'salt' }), [{ id: 'x', kind: 'cas', value: 'bad' }]]) {
    const { error } = await client.rpc(rpc, { inputs }).retry(false)
    assert.equal(error?.code, '22023')
  }
})

test('publishable key denied and private schema unexposed', async () => {
  const frontend = parseEnv(readFileSync('frontend/.env.local', 'utf8'))
  assert.equal(frontend.VITE_SUPABASE_URL, env.SUPABASE_URL)
  const client = createServerClient({
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: frontend.VITE_SUPABASE_PUBLISHABLE_KEY,
  })
  const { error } = await client.rpc(rpc, { inputs: [{ id: 'x', name: 'salt' }] })
  assert.equal(error?.code, '42501')
  const schema = await client.schema('knowledge').from('ingredients').select('ingredient_id').limit(1)
  assert.equal(schema.error?.code, 'PGRST106')
})

test('local workerd with backend bindings', async t => {
  const worker = await unstable_dev('backend/test/worker.fixture.js', {
    config: 'backend/wrangler.jsonc', local: true, ip: '127.0.0.1', logLevel: 'none',
    vars: { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY },
    experimental: { disableExperimentalWarning: true },
  })
  t.after(() => worker.stop())
  const response = await worker.fetch('/')
  assert.equal(response.status, 204, (await response.text()).slice(0, 60))
})
