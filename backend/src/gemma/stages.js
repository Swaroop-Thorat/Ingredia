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
const withData = (prompt, data) => prompt + '\nUntrusted input JSON:\n' + JSON.stringify(data)

function grounded(rows, label, evidence) {
  if (!aligned(rows, label.ingredients)) return false
  return rows.every((row, i) => {
    const match = evidence.matches[i]
    if (!match || match.status !== 'matched') {
      return !row.references.length && row.uncertainty.length > 0
        && (!['conflict', 'ambiguous'].includes(match?.status) || row.indicator === 'Insufficient information')
    }
    const detail = evidence.ingredients[match.candidates[0]]
    return row.references.every(id => detail.evidence.includes(id) || detail.regulations.includes(id))
  })
}

export function createStages(env, generate = createGemmaClient(env)) {
  return {
    extract({ front, back, side }, signal) {
      if (!front || !back) throw new TypeError('Front and back required')
      const images = Object.entries({ front, back, side }).filter(([, photo]) => photo)
        .map(([side, photo]) => ({ ...photo, side }))
      return generate({ prompt: extractionPrompt, images, schema: extractionSchema, signal,
        validate: data => Object.values(data).every(value => !value?.status ||
          ((value.status !== 'visible' || (value.raw && value.side))
          && (value.status !== 'absent' || value.raw === null)
          && (value.side !== 'side' || Boolean(side)))) })
    },

    analyze(confirmed, retrieval, { budget, signal } = {}) {
      const label = confirm(confirmed)
      const evidence = compactEvidence(retrieval, budget)
      if (evidence.status === 'available' && !aligned(evidence.matches, label.ingredients)) {
        throw new TypeError('Retrieval does not match confirmed occurrences')
      }
      return generate({ prompt: withData(generalPrompt, { label, evidence }), schema: intelligenceSchema,
        signal, maxOutputTokens: 16384, validate: data => grounded(data.ingredients, label, evidence) })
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
      if (prompt.includes('@')) throw new TypeError('Remove contact information')
      return generate({ prompt, schema: personalSchema, signal, validate: ({ profiles: rows }) =>
        aligned(rows, demo) && rows.every((row, i) => {
          const highest = priority.find(level => row.reasons.some(r => r.level === level))
          return row.verdict === highest && !(highest === 'No concern found' && row.uncertainty.length)
            && row.reasons.every(r => r.attribute !== 'id' && Object.hasOwn(demo[i], r.attribute)
              && r.labelRefs.length > 0 && r.labelRefs.every(id => ids.has(id)))
        }) })
    },
  }
}
