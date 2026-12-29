import assert from 'node:assert/strict'
import test from 'node:test'
import { z } from 'zod'
import { createGemmaClient } from './src/gemma/client.js'
import { createStages } from './src/gemma/stages.js'
import { compactEvidence } from './src/gemma/evidence.js'
import { extractionSchema, intelligenceSchema, personalSchema } from './src/gemma/schemas.js'

const env = { GEMMA_MODEL: 'gemma-4-26b-a4b-it', GEMMA_API_KEY: 'mock-only' }
const input = { prompt: 'test', schema: z.strictObject({ ok: z.boolean() }) }
const response = text => Response.json({
  candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }],
  usageMetadata: { totalTokenCount: 12 },
})

test('no HTTP retries or provider message leakage', async () => {
  for (const [status, code] of [[429, 'quota'], [401, 'authentication'], [403, 'authentication'],
    [404, 'model_unavailable'], [503, 'unavailable'], [400, 'authentication']]) {
    let calls = 0
    const generate = createGemmaClient(env, async () => {
      calls++
      return Response.json({ error: { message: 'private', details: status === 400 ? [{ reason: 'API_KEY_INVALID' }] : [] } },
        { status, headers: { 'Retry-After': '7' } })
    })
    await assert.rejects(generate(input), e => e.code === code && e.retryAfterMs === 7000 && !JSON.stringify(e).includes('private'))
    assert.equal(calls, 1)
  }
})

test('timeout and caller cancellation are distinct', async () => {
  const generate = createGemmaClient(env, (_, { signal }) => new Promise((resolve, reject) =>
    signal.addEventListener('abort', () => reject(new Error()))))
  await assert.rejects(generate({ ...input, timeoutMs: 10 }), { code: 'timeout' })
  const controller = new AbortController()
  const operation = generate({ ...input, signal: controller.signal })
  controller.abort()
  await assert.rejects(operation, { code: 'cancelled' })
})

test('one JSON retry with strict validation, usage and fallback prompt', async () => {
  for (const model of [env.GEMMA_MODEL, 'gemma-4-31b-it']) {
    let calls = 0
    const generate = createGemmaClient({ ...env, GEMMA_MODEL: model }, async (_, init) => {
      const body = JSON.parse(init.body)
      if (model === env.GEMMA_MODEL) assert.ok(body.generationConfig.responseJsonSchema)
      else assert.match(body.contents[0].parts[0].text, /Required schema/)
      return response(calls++ ? '{"ok":true}' : 'invalid')
    })
    const result = await generate(input)
    assert.equal(result.attempts.length, 2)
    assert.equal(result.attempts[1].total, 12)
  }
  let count = 0
  await assert.rejects(createGemmaClient(env, () => {
    count++
    return response('{"ok":true,"extra":1}')
  })(input), { code: 'malformed_response' })
  assert.equal(count, 2)
})

test('image ordering, MIME checks and all stage schemas serialize', async () => {
  const front = { mimeType: 'image/jpeg', data: '/9j/AAAA' }
  const stages = createStages(env, createGemmaClient(env, async (_, init) => {
    const parts = JSON.parse(init.body).contents[0].parts
    assert.deepEqual(parts.slice(0, 4), [{ text: 'front' }, { inlineData: front }, { text: 'back' }, { inlineData: front }])
    return response('{}')
  }))
  assert.throws(() => stages.extract({ front }), /required/)
  await assert.rejects(stages.extract({ front, back: { ...front, mimeType: 'image/png' } }), { code: 'invalid_image' })
  await assert.rejects(stages.extract({ front, back: front }), { code: 'malformed_response' })
  for (const schema of [extractionSchema, intelligenceSchema, personalSchema]) {
    assert.equal(z.toJSONSchema(schema).additionalProperties, false)
  }
})

const label = { ingredients: [{ id: 'a', text: 'Test ingredient' }], observations: [] }
const ingredient = { id: 'a', identity: 'test', explanation: 'example', nature: 'unknown', usualSources: [],
  purpose: 'unknown', dietaryClassification: 'unknown', indicator: 'Insufficient information',
  context: 'unknown', uncertainty: ['unresolved'], references: [] }

test('unavailable retrieval stays explicit and invented references fail', () => {
  const stages = createStages(env, options => options)
  const { validate, prompt } = stages.analyze(label, { status: 'source_unavailable' })
  assert.match(prompt, /source_unavailable/)
  assert.ok(validate({ ingredients: [ingredient] }))
  assert.ok(!validate({ ingredients: [{ ...ingredient, references: ['fake'] }] }))
  assert.ok(!validate({ ingredients: [] }))
})

test('fictional profiles only, opaque identity, priority and label grounding', async () => {
  const stages = createStages(env, options => options)
  const analysis = { ingredients: [ingredient] }
  const profile = { age: 22, name: 'ExampleName', email: 'test@example.invalid', accountId: 'secretId',
    conditions: [], allergies: ['fictional'], intolerances: [], dietaryPreference: 'none' }
  assert.deepEqual((await stages.personalize(label, analysis)).attempts, [])
  await assert.rejects(stages.personalize(label, analysis, [profile]))
  const { prompt, validate } = await stages.personalize(label, analysis, [{ ...profile, fictional: true }])
  assert.doesNotMatch(prompt, /ExampleName|secretId|example.invalid/)
  const reason = { attribute: 'allergies', labelRefs: ['a'], level: 'Avoid' }
  const row = { id: 'p0', verdict: 'Avoid', reasons: [reason, { ...reason, level: 'Limit' }], uncertainty: [] }
  assert.ok(validate({ profiles: [row] }))
  assert.ok(!validate({ profiles: [{ ...row, verdict: 'Limit' }] }))
  reason.labelRefs = ['missing']
  assert.ok(!validate({ profiles: [row] }))
})

test('shared evidence, limitations, applicability and omission counts survive compaction', () => {
  const record = { id: 'e1', source_refs: [{ source_id: 's1' }], truncated: true, finding: 'x'.repeat(2000),
    limitations: ['limited'], reference_value: { value: 1, unit: 'mg' } }
  const detail = { name: 'test', source_refs: [], additives: [], evidence: [record],
    regulations: [{ id: 'r1', source_refs: [], state: 'future' }] }
  const retrieval = { status: 'available', results: [], ingredients: { a: detail, b: detail } }
  const data = compactEvidence(retrieval)
  assert.deepEqual(Object.keys(data.evidence), ['e1'])
  assert.equal(data.evidence.e1.truncated, true)
  assert.equal(data.evidence.e1.reference_value.unit, 'mg')
  assert.deepEqual(data.evidence.e1.sources, ['s1'])
  assert.deepEqual(data.evidence.e1.limitations, ['limited'])
  assert.equal(data.regulations.r1.state, 'future')
  assert.equal(compactEvidence(retrieval, 800).omitted.evidence, 2)
  assert.throws(() => compactEvidence(retrieval, 10), RangeError)
})
