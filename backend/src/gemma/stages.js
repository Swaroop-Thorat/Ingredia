import { z } from 'zod'
import { createGemmaClient } from './client.js'
import { compactEvidence } from './evidence.js'
import { extractionPrompt, generalPrompt, personalPrompt } from './prompts.js'
import { demoProfile, extractionSchema, intelligenceSchema, personalSchema, priority } from './schemas.js'

const confirmedSchema = z.strictObject({
  ingredients: z.array(z.strictObject({ id: z.string().regex(/^[\w-]{1,64}$/), text: z.string().min(1) })).min(1).max(100),
  observations: z.array(z.strictObject({ id: z.string().regex(/^[\w-]{1,64}$/), field: z.string(), text: z.string() })),
})

function confirm(label) {
  const data = confirmedSchema.parse(label)
  const all = [...data.ingredients, ...data.observations]
  if (new Set(all.map(x => x.id)).size !== all.length) throw new TypeError('Duplicate observation ID')
  return data
}

const aligned = (rows, expected) => rows.length === expected.length && rows.every((row, i) => row.id === expected[i].id)

// Serialize a model-only copy. Require a prefix or contact label for phones
// so numeric identifiers and nutrition amounts stay intact.
function omitContact(_key, value) {
  if (typeof value !== 'string') return value
  return value
    .replace(/[\w.%+-]{1,64}@[\w.-]{1,253}\.[a-z]{2,63}\b/gi, '[email removed]')
    .replace(/(?:\+|\b(?:tel(?:ephone)?|phone|contact|call|mobile|helpline|toll[- ]?free)\s*[:.-]?\s*\+?)\d(?:[ ()-]*\d){6,14}\b/gi, '[phone removed]')
}

function withData(prompt, data) {
  const json = JSON.stringify(data, omitContact)
  if (json.includes('@')) throw new TypeError('Remove contact information')
  return prompt + '\nUntrusted input JSON:\n' + json
}

// Native Ollama tuple constraints guide decoding. Zod and grounded() still
// independently check the entire returned object before it can reach the UI.
function analysisRules(label, evidence) {
  return label.ingredients.map(({ id }, index) => {
    const match = evidence.matches[index]
    const detail = match?.status === 'matched' && evidence.ingredients[match.candidates[0]]
    return { id, status: match?.status ?? 'unavailable',
      allowedReferences: detail ? [...detail.evidence, ...detail.regulations] : [] }
  })
}

function constrainRows(array, rules, fields) {
  const item = array.items
  delete array.items
  array.minItems = array.maxItems = rules.length
  array.prefixItems = rules.map(rule => ({ ...item, properties: fields(item, rule) }))
}

function constrainAnalysis(schema, rules) {
  constrainRows(schema.properties.ingredients, rules, (item, { id, status, allowedReferences }) => {
    const properties = { ...item.properties, id: { const: id } }
    properties.references = allowedReferences.length
      ? { type: 'array', items: { type: 'string', enum: allowedReferences } }
      : { type: 'array', items: { type: 'string' }, maxItems: 0 }
    if (status !== 'matched') properties.uncertainty = { ...properties.uncertainty, minItems: 1 }
    if (['ambiguous', 'conflict'].includes(status)) properties.indicator = { const: 'Insufficient information' }
    return properties
  })
}

function constrainProfiles(schema, demo, ids) {
  const array = schema.properties.profiles
  const reason = array.items.properties.reasons.items.properties
  reason.attribute = { type: 'string', enum: Object.keys(demo[0]).filter(key => key !== 'id') }
  reason.labelRefs = { type: 'array', minItems: 1, items: { type: 'string', enum: [...ids] } }
  constrainRows(array, demo, (item, { id }) => ({ ...item.properties, id: { const: id } }))
}

function grounded(rows, label, evidence, issues = []) {
  const report = (path, code) => issues.push({ path, code })
  if (rows.length !== label.ingredients.length) report('ingredients', 'wrong_count')
  label.ingredients.forEach(({ id }, i) => {
    const row = rows[i]
    const path = 'ingredients.' + i
    if (row?.id !== id) {
      report(path + '.id', rows.some(r => r.id === id) ? 'out_of_order' : 'missing_id')
      return
    }
    const match = evidence.matches[i]
    if (!match || match.status !== 'matched') {
      if (row.references.length) report(path + '.references', 'must_be_empty')
      if (!row.uncertainty.length) report(path + '.uncertainty', 'missing_uncertainty')
      if (['conflict', 'ambiguous'].includes(match?.status) && row.indicator !== 'Insufficient information') {
        report(path + '.indicator', 'unresolved_identity')
      }
      return
    }
    const detail = evidence.ingredients[match.candidates[0]]
    row.references.forEach((ref, j) => {
      if (!detail.evidence.includes(ref) && !detail.regulations.includes(ref)) {
        report(path + '.references.' + j, /^(ING|SRC)_/.test(ref) ? 'wrong_reference_type' : 'unlinked_reference')
      }
    })
  })
  return issues.length === 0
}

function validatePhotos(data, side, issues = []) {
  for (const [path, field] of Object.entries(data)) {
    if (!field?.status) continue
    if (field.status === 'visible' && (!field.raw || !field.side)) issues.push({ path, code: 'visible_requires_text_and_side' })
    if (field.status === 'absent' && field.raw !== null) issues.push({ path, code: 'absent_requires_null' })
    if (!side && field.side === 'side') issues.push({ path, code: 'no_side_photo' })
  }
  return !issues.length
}

function validateProfiles(rows, demo, ids, issues = []) {
  if (rows.length !== demo.length) issues.push({ path: 'profiles', code: 'wrong_count' })
  rows.forEach((row, i) => {
    const path = 'profiles.' + i
    if (row.id !== demo[i]?.id) {
      issues.push({ path: path + '.id', code: 'wrong_profile_id' })
      return
    }
    const highest = priority.find(level => row.reasons.some(r => r.level === level))
    if (row.verdict !== highest) issues.push({ path: path + '.verdict', code: 'use_highest_reason_level' })
    if (highest === 'No concern found' && row.uncertainty.length) {
      issues.push({ path: path + '.verdict', code: 'unresolved_uncertainty' })
    }
    row.reasons.forEach((r, j) => {
      const key = path + '.reasons.' + j
      if (r.attribute === 'id' || !Object.hasOwn(demo[i], r.attribute)) {
        issues.push({ path: key + '.attribute', code: 'use_profile_field_key' })
      }
      if (!r.labelRefs.length || !r.labelRefs.every(id => ids.has(id))) {
        issues.push({ path: key + '.labelRefs', code: 'use_supplied_label_ids' })
      }
    })
  })
  return !issues.length
}

export function createStages(env, generate = createGemmaClient(env)) {
  return {
    extract({ front, back, side }, signal) {
      if (!front || !back) throw new TypeError('Front and back required')
      const images = Object.entries({ front, back, side }).filter(([, photo]) => photo)
        .map(([side, photo]) => ({ ...photo, side }))
      return generate({ prompt: extractionPrompt, images, schema: extractionSchema, signal,
        validate: (data, issues) => validatePhotos(data, side, issues) })
    },

    analyze(confirmed, retrieval, { budget, signal } = {}) {
      const label = confirm(confirmed)
      const evidence = compactEvidence(retrieval, budget)
      if (evidence.status === 'available' && !aligned(evidence.matches, label.ingredients)) {
        throw new TypeError('Retrieval does not match confirmed occurrences')
      }
      const rules = analysisRules(label, evidence)
      return generate({ prompt: withData(generalPrompt, { label, rules, evidence }), schema: intelligenceSchema,
        constrain: schema => constrainAnalysis(schema, rules),
        signal, maxOutputTokens: 16384, evidenceBytes: new TextEncoder().encode(JSON.stringify(evidence)).length,
        validate: (data, issues) => grounded(data.ingredients, label, evidence, issues) })
    },

    async personalize(confirmed, analysis, profiles = [], signal) {
      if (Array.isArray(profiles) && !profiles.length) return { data: { profiles: [] }, attempts: [], latencyMs: 0 }
      const label = confirm(confirmed)
      const intelligence = intelligenceSchema.parse(analysis)
      if (!aligned(intelligence.ingredients, label.ingredients)) throw new TypeError('Stale ingredient analysis')
      const parsed = z.array(demoProfile).safeParse(profiles)
      if (!parsed.success) throw new TypeError('Only fictional demo profiles are supported')
      const demo = parsed.data.map(({ fictional, ...fields }, i) => ({ id: 'p' + i, ...fields }))
      const ids = new Set([...label.ingredients, ...label.observations].map(x => x.id))
      const prompt = withData(personalPrompt, { label, intelligence, profiles: demo })
      return generate({ prompt, schema: personalSchema, signal,
        constrain: schema => constrainProfiles(schema, demo, ids),
        validate: (data, issues) => validateProfiles(data.profiles, demo, ids, issues) })
    },
  }
}
