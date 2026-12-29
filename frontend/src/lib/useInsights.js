import { useEffect, useRef, useState } from 'react'
import { fetchInsights } from './api.js'

const keys = ['product', 'company', 'productNews', 'ingredientNews']
const term = raw => raw?.replace(/\s+/g, ' ').trim()
const valid = text => text && text.length <= 180 && !text.includes('@')

function requestFor(label, analysis) {
  const payload = {}
  for (const key of ['product', 'brand', 'manufacturer', 'quantity', 'category']) {
    const text = term(label[key]?.raw)
    if (valid(text)) payload[key] = text
  }
  const barcode = label.barcode?.raw?.replace(/[\s-]/g, '')
  if (/^(?:\d{8}|\d{12,14})$/.test(barcode)) payload.barcode = barcode
  payload.ingredients = analysis.ingredients.map(i => ({ name: term(i.identity), indicator: i.indicator }))
    .filter(i => valid(i.name)).slice(0, 100)
  return payload
}

export function useInsights(label, analysis) {
  const [results, setResults] = useState(null)
  const [pending, setPending] = useState([])
  const request = useRef(null)

  useEffect(() => {
    setResults(null)
    setPending([])
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [label, analysis])

  async function load(section) {
    if (request.current || (!section && results)) return
    const controller = new AbortController()
    request.current = controller
    const sections = section ? [section] : keys
    setPending(sections)
    const timeout = setTimeout(() => controller.abort(), 12000)
    let updates
    try {
      const data = await fetchInsights({ ...requestFor(label, analysis), sections }, controller.signal)
      updates = Object.fromEntries(sections.map(key => [key, data?.[key] ?? { status: 'unavailable' }]))
    } catch (error) {
      const status = error.status === 429 ? 'rate_limited' : 'unavailable'
      updates = Object.fromEntries(sections.map(key => [key, { status }]))
    } finally {
      clearTimeout(timeout)
      if (request.current === controller) {
        request.current = null
        setResults(old => ({ ...old, ...updates }))
        setPending([])
      }
    }
  }
  return { results, pending, load }
}
