import test from 'node:test'
import assert from 'node:assert/strict'
import { z } from 'zod'
import { createGemmaClient, GemmaError } from './src/gemma/client.js'
import { createStages } from './src/gemma/stages.js'
import { normalizeBatch } from './src/knowledge.js'
import { mapGemmaError } from './src/extract.js'

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test('ollama provider builds multimodal /api/chat request without Google API key', async () => {
  let capturedUrl = ''
  let capturedBody = null
  const mockFetch = async (url, opts) => {
    capturedUrl = url
    capturedBody = JSON.parse(opts.body)
    return new Response(JSON.stringify({
      message: { content: JSON.stringify({ ok: true }) },
      prompt_eval_count: 100,
      eval_count: 20,
      done_reason: 'stop',
    }), { status: 200 })
  }

  const generate = createGemmaClient({ AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'gemma4:e2b' }, mockFetch)
  const res = await generate({
    prompt: 'Extract label',
    images: [{ mimeType: 'image/png', data: PNG_1X1, side: 'front' }],
    schema: z.strictObject({ ok: z.boolean() }),
  })

  assert.equal(capturedUrl, 'http://127.0.0.1:11434/api/chat')
  assert.equal(capturedBody.model, 'gemma4:e2b')
  assert.equal(capturedBody.stream, false)
  assert.equal(capturedBody.think, false)
  assert.equal(capturedBody.options.temperature, 0)
  assert.equal(capturedBody.options.num_ctx, 8192)
  assert.deepEqual(capturedBody.messages[0].images, [PNG_1X1])
  assert.equal(res.data.ok, true)
  assert.equal(res.attempts[0].total, 120)
})

const label = { ingredients: [{ id: 'ing-1', text: 'Private fixture' }], observations: [] }
const row = {
  id: 'ing-1', identity: 'Private fixture', explanation: 'Example', nature: 'unknown',
  usualSources: [], purpose: 'unknown', dietaryClassification: 'unknown', indicator: 'Insufficient information',
  context: 'Unresolved', references: [], uncertainty: [],
}

test('unmatched rows require uncertainty, scoped retry diagnostics never echo private fields', async t => {
  const calls = []
  const warnings = []
  t.mock.method(console, 'warn', (...args) => warnings.push(args.join(' ')))
  const generate = createGemmaClient({ AI_PROVIDER: 'ollama', OLLAMA_NUM_CTX: '999999' }, async (_, init) => {
    calls.push(JSON.parse(init.body))
    const uncertainty = calls.length === 1 ? [] : ['No match']
    return Response.json({ done_reason: 'stop', message: {
      content: JSON.stringify({ ingredients: [{ ...row, uncertainty }] }),
    } })
  })
  const result = await createStages({}, generate).analyze(label, {
    status: 'available', ingredients: {}, results: [{ id: row.id, status: 'unmatched', candidates: [] }],
  })
  assert.equal(result.attempts.length, 2)
  assert.equal(calls[0].options.num_ctx, 8192)
  const rows = calls[0].format.properties.ingredients
  assert.equal(rows.minItems, 1)
  assert.equal(rows.maxItems, 1)
  const fields = rows.prefixItems[0].properties
  assert.equal(fields.id.const, 'ing-1')
  assert.equal(fields.uncertainty.minItems, 1)
  assert.equal(fields.references.maxItems, 0)
  assert.match(calls[1].messages[0].content, /ingredients.0.uncertainty: missing_uncertainty/)
  assert.match(warnings.join(' '), /missing_uncertainty/)
  assert.doesNotMatch(warnings.join(' '), /Private fixture/)
})

test('wrong occurrence IDs and unlinked records cannot pass validation', () => {
  const stage = createStages({}, options => options)
  const result = stage.analyze(label, { status: 'available',
    results: [{ id: row.id, status: 'matched', candidates: [{ ingredient_id: 'ING_1' }] }],
    ingredients: { ING_1: { name: 'test', source_refs: [], additives: [], evidence: [],
      regulations: [{ id: 'REG_1', source_refs: [] }] } },
  })
  const issues = []
  assert.equal(result.validate({ ingredients: [{ ...row, id: 'wrong' }] }, issues), false)
  assert.equal(issues[0].code, 'missing_id')
  assert.equal(result.validate({ ingredients: [{ ...row, references: ['ING_1'] }] }), false)
  assert.equal(result.validate({ ingredients: [{ ...row, references: ['REG_2'] }] }), false)
  assert.equal(result.validate({ ingredients: [{ ...row, references: ['REG_1'] }] }), true)
})

test('explicit suffixes preserve canonical names and INS subcodes', () => {
  const normalize = name => normalizeBatch([{ id: 'x', name }])[0]
  assert.deepEqual(normalize('Tartrazine (INS 102)'), { id: 'x', name: 'tartrazine', kind: 'ins', value: '102' })
  assert.deepEqual(normalize('Lecithin (INS 322(i))'), { id: 'x', name: 'lecithin', kind: 'ins', value: '322(i)' })
  assert.equal(normalize('Chocolate (milk, sugar)').name, 'chocolate (milk, sugar)')
})

test('only extraction suggests clearer photos for malformed results', () => {
  const error = new GemmaError('malformed_response')
  assert.match(mapGemmaError(error).message, /photos/)
  for (const stage of ['analysis', 'personalization']) {
    const mapped = mapGemmaError(error, stage)
    assert.equal(mapped.status, 502)
    assert.ok(mapped.message.toLowerCase().includes(stage))
    assert.doesNotMatch(mapped.message, /photo|extraction/i)
  }
})

test('Ollama profile schema limits reasons to label IDs and profile field names', async () => {
  let body
  const client = createGemmaClient({ AI_PROVIDER: 'ollama', OLLAMA_NUM_CTX: '16384' }, async (_, init) => {
    body = JSON.parse(init.body)
    return Response.json({ done_reason: 'length' })
  })
  const profile = { fictional: true, age: 22, dietaryPreference: 'none', allergies: [], conditions: [], intolerances: [] }
  await assert.rejects(createStages({}, client).personalize(label, { ingredients: [row] }, [profile]), { code: 'output_limit' })
  assert.equal(body.options.num_ctx, 16384)
  const profileSchema = body.format.properties.profiles.prefixItems[0].properties
  assert.equal(profileSchema.id.const, 'p0')
  const reason = profileSchema.reasons.items.properties
  assert.deepEqual(reason.labelRefs.items.enum, ['ing-1'])
  assert.equal(reason.labelRefs.minItems, 1)
  assert.ok(reason.attribute.enum.includes('allergies'))
  assert.ok(!reason.attribute.enum.includes('id'))
})

test('ollama provider maps connection failure to unavailable', async () => {
  const mockFetch = async () => {
    throw new Error('ECONNREFUSED')
  }
  const generate = createGemmaClient({ AI_PROVIDER: 'ollama' }, mockFetch)
  await assert.rejects(
    () => generate({ prompt: 'Hello' }),
    err => err instanceof GemmaError && err.code === 'unavailable',
  )
})

test('ollama provider retries once on invalid JSON and respects cancellation', async () => {
  let calls = 0
  const mockFetch = async () => {
    calls += 1
    return new Response(JSON.stringify({
      message: { content: calls === 1 ? 'not-json' : '{"ok":true}' },
      done_reason: 'stop',
    }), { status: 200 })
  }

  const generate = createGemmaClient({ AI_PROVIDER: 'ollama' }, mockFetch)
  const res = await generate({
    prompt: 'Test',
    schema: z.strictObject({ ok: z.boolean() }),
  })
  assert.equal(calls, 2)
  assert.equal(res.data.ok, true)

  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    () => generate({ prompt: 'Test', signal: controller.signal }),
    err => err instanceof GemmaError && err.code === 'cancelled',
  )
})
