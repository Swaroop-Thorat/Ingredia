const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length
const sources = refs => [...new Set(refs.map(ref => ref.source_id))]

// A byte budget for the evidence section only. Keep every match and candidate
// even when there is no space for individual scientific or legal records.
export function compactEvidence(retrieval, budget = 16000) {
  const available = retrieval.status === 'available'
  const out = { status: retrieval.status, partial: true, matches: [], ingredients: {},
    evidence: {}, regulations: {}, omitted: { evidence: 0, regulations: 0 } }
  const pending = []
  if (available) {
    out.matches = retrieval.results.map(({ id, status, candidates }) => ({
      id, status, candidates: candidates.map(c => c.ingredient_id),
    }))
    for (const [id, item] of Object.entries(retrieval.ingredients)) {
      const detail = { name: item.name, sources: sources(item.source_refs), functions: item.functions,
        nature: item.nature, origins: item.sources, additives: item.additives.map(a => ({
          ins: a.ins, name: a.name, classes: a.classes, sources: sources(a.source_refs),
        })), evidence: [], regulations: [] }
      out.ingredients[id] = detail
      for (const kind of ['evidence', 'regulations']) {
        item[kind].forEach(({ id: recordId, source_refs, title, url, ...record }, rank) => {
          pending.push({ kind, rank, detail, recordId, record: { ...record, sources: sources(source_refs) } })
          out.omitted[kind]++
        })
      }
    }
  }
  if (!Number.isSafeInteger(budget) || bytes(out) > budget) throw new RangeError('Evidence budget cannot fit identities')
  // Round-robin across ingredients before including lower-ranked examples.
  for (const { kind, detail, recordId, record } of pending.sort((a, b) => a.rank - b.rank)) {
    const shared = Object.hasOwn(out[kind], recordId)
    if (!shared) out[kind][recordId] = record
    detail[kind].push(recordId)
    out.omitted[kind]--
    if (bytes(out) > budget) {
      detail[kind].pop()
      if (!shared) delete out[kind][recordId]
      out.omitted[kind]++
    }
  }
  return out
}
