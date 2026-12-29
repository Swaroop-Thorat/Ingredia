import { caseFold } from 'unicode-case-folding'
import { createServerClient } from './supabase.js'

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const codePattern = /^(ins|e)\s*([0-9]{1,4}[a-z]?(?:\([ivx]{1,6}\))?)$/
const casPattern = /^(?:cas\s*)?(\d{2,7}-\d{2}-\d)$/

function normalize(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 256 || text.includes('\0')) {
    throw new TypeError('Invalid ingredient text')
  }
  const value = caseFold(text.normalize('NFKC')).trim().replace(/\s+/gu, ' ')
  if (value.length > 256) throw new RangeError('Normalized ingredient too long')
  return value
}

function parseCode(text) {
  const cas = casPattern.exec(text)
  if (cas) return { kind: 'cas', value: cas[1] }
  const match = codePattern.exec(text)
  if (!match) return null
  return match[1] === 'e'
    ? { kind: 'e_number', value: 'E' + match[2] }
    : { kind: 'ins', value: match[2] }
}

// Each occurrence accepts { id, name?, identifier? }. Codes can stand alone.
export function normalizeBatch(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
    throw new RangeError('Expected 1 to 100 ingredient occurrences')
  }
  return Array.from(items, item => {
    if (!isObject(item) || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(item.id)
      || Object.keys(item).some(key => !['id', 'name', 'identifier'].includes(key))) {
      throw new TypeError('Invalid ingredient occurrence')
    }
    const name = item.name === undefined ? undefined : normalize(item.name)
    if (item.identifier === undefined) {
      if (!name) throw new TypeError('Missing ingredient')
      // Split only an explicit trailing identifier, retaining compound names
      // and the original confirmed text outside the retrieval request.
      const suffix = /^(.+?)\s*\(((?:ins|e|cas)\s*\d[^()]*(?:\([ivx]+\))?)\)$/.exec(name)
      const code = suffix && parseCode(suffix[2])
      if (code) return { id: item.id, name: suffix[1].trim(), ...code }
      return { id: item.id, ...(parseCode(name) ?? { name }) }
    }
    const code = parseCode(normalize(item.identifier))
    if (!code || (name && parseCode(name))) throw new TypeError('Expected one declared identifier')
    return { id: item.id, ...(name && { name }), ...code }
  })
}

function validDetail(detail) {
  const hasRefs = row => isObject(row) && Array.isArray(row.source_refs)
    && row.source_refs.every(ref => typeof ref?.source_id === 'string')
  const bounded = rows => Array.isArray(rows) && rows.length <= 3
    && rows.every(row => hasRefs(row) && typeof row.id === 'string' && typeof row.truncated === 'boolean')
  return hasRefs(detail) && typeof detail.name === 'string'
    && Array.isArray(detail.additives) && detail.additives.every(a => hasRefs(a) && typeof a.name === 'string')
    && bounded(detail.evidence) && detail.evidence.every(e => isObject(e.reference_value)
      && Array.isArray(e.limitations))
    && bounded(detail.regulations) && detail.regulations.every(r =>
      ['effective', 'future', 'superseded', 'unknown'].includes(r.state))
}

function validResponse(data, inputs) {
  if (!isObject(data?.ingredients) || !Array.isArray(data.results)
    || data.results.length !== inputs.length) return false
  const seen = new Set()
  for (const [index, row] of data.results.entries()) {
    if (row?.id !== inputs[index].id || !Array.isArray(row.candidates)) return false
    const n = row.candidates.length
    if (!((row.status === 'matched' && n === 1) || (row.status === 'unmatched' && n === 0)
      || (row.status === 'ambiguous' && n >= 1) || (row.status === 'conflict' && n >= 2))) return false
    for (const candidate of row.candidates) {
      if (!/^ING_\d+$/.test(candidate?.ingredient_id) || !Array.isArray(candidate.methods)
        || !candidate.methods.length || !candidate.methods.every(method =>
          ['canonical', 'alias', 'identifier'].includes(method))) return false
      if (!seen.has(candidate.ingredient_id) && !validDetail(data.ingredients[candidate.ingredient_id])) return false
      seen.add(candidate.ingredient_id)
    }
  }
  return seen.size === Object.keys(data.ingredients).length
}

export function createKnowledgeService(env, getClient = createServerClient, timeoutMs = 8000) {
  let client
  return async function retrieve(items) {
    const inputs = normalizeBatch(items)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      client ??= getClient(env)
      const { data, error } = await client.rpc('retrieve_ingredient_knowledge', { inputs })
        .abortSignal(controller.signal).retry(false)
      if (!error && validResponse(data, inputs)) return { status: 'available', ...data }
    } catch {
      // Never propagate provider errors or request headers to consumers.
    } finally {
      clearTimeout(timer)
    }
    return { status: 'source_unavailable', reason: controller.signal.aborted ? 'timeout' : 'retrieval_failed' }
  }
}
