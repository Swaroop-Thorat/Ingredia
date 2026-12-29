import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { unstable_dev } from 'wrangler'
import { createApp } from './src/app.js'

const origin = 'http://127.0.0.1:5173'

async function checkHealth(base) {
  const url = new URL('/api/health', base)
  const response = await fetch(url, { headers: { Origin: origin } })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), origin)
  assert.deepEqual(await response.json(), { status: 'ok' })

  const other = await fetch(url, { headers: { Origin: 'https://other.invalid' } })
  assert.equal(other.headers.get('access-control-allow-origin'), null)
}

test('Express health and restricted CORS', async t => {
  const server = createApp(origin).listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  await checkHealth('http://127.0.0.1:' + server.address().port)
})

test('local Worker health and restricted CORS', async t => {
  const worker = await unstable_dev('backend/src/worker.js', {
    config: 'backend/wrangler.jsonc',
    local: true,
    env: 'local',
    experimental: { disableExperimentalWarning: true },
  })
  t.after(() => worker.stop())
  await checkHealth('http://' + worker.address + ':' + worker.port)
})
