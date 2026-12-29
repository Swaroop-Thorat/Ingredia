import test from 'node:test'
import assert from 'node:assert/strict'
import { createKnowledgeService, normalizeBatch } from './src/knowledge.js'

test('NFKC, case folding, subcodes and duplicate occurrences', () => {
  const items = [{ id: '1', name: '  Straße  Ａ ', identifier: 'INS 322(I)' }]
  assert.deepEqual(normalizeBatch(items), [{ id: '1', name: 'strasse a', kind: 'ins', value: '322(i)' }])
  assert.equal(normalizeBatch(Array(100).fill(items[0])).length, 100)
})

test('invalid batches fail before any client is created', async () => {
  let calls = 0
  const retrieve = createKnowledgeService({}, () => calls++)
  for (const items of [null, [], Array(101).fill({ id: '1', name: 'salt' }), [{}],
    [{ id: '1', identifier: 'wrong' }], [{ id: '1', name: ' ' }]]) {
    await assert.rejects(retrieve(items), /Invalid|Expected/)
  }
  assert.equal(calls, 0)
})

test('timeouts and invalid responses cannot become unmatched results', async () => {
  const items = [{ id: '1', name: 'salt' }]
  const simulate = retry => createKnowledgeService({}, () => ({
    rpc: () => ({ abortSignal: signal => ({ retry: () => retry(signal) }) }),
  }), 20)(items)
  const timed = await simulate(signal => new Promise(resolve =>
    signal.addEventListener('abort', () => resolve({ error: true }))))
  assert.equal(timed.reason, 'timeout')
  for (const response of [{ error: true }, { data: { results: [], ingredients: {} } },
    { data: { results: [{ id: '1', status: 'matched', candidates: [] }], ingredients: {} } }]) {
    assert.equal((await simulate(() => response)).status, 'source_unavailable')
  }
})
