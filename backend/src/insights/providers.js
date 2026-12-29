const agent = 'Ingredia/1.0 (https://github.com/Swaroop-Thorat/Ingredia)'
const fields = 'code,product_name,brands,quantity,categories'
const clean = (v, limit = 180) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, limit) : ''
const norm = v => clean(v, 1000).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const contains = (text, term) => norm(term) && (' ' + norm(text) + ' ').includes(' ' + norm(term) + ' ')
const missing = { status: 'not_found' }
const ambiguous = { status: 'ambiguous' }
const ok = data => ({ status: 'ok', data })

async function read(url, signal, headers = {}) {
  const response = await fetch(url, { signal, redirect: 'error', headers: { 'User-Agent': agent, ...headers } })
  if (response.status === 429) throw new Error('rate_limited')
  if (response.status === 404 && url.pathname.startsWith('/api/v2/product/')) return { status: 0 }
  if (!response.ok || !response.body) throw new Error('unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 256000) {
      await reader.cancel()
      throw new Error('oversized')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

function productMatch(row, label, direct) {
  const barcode = String(row.code ?? '')
  if (!/^\d{8,14}$/.test(barcode) || (direct && barcode !== label.barcode)) return false
  const brand = norm(label.brand)
  const product = norm(label.product)
  const name = norm(row.product_name)
  if (!name || (!direct && (!brand || !product))) return false
  if (brand && !clean(row.brands).split(',').some(b => norm(b) === brand)) return false
  const strip = s => brand && s.startsWith(brand + ' ') ? s.slice(brand.length + 1) : s
  return !product || strip(product) === strip(name)
}

function external(row, label) {
  return ok({
    product: clean(row.product_name), brand: clean(row.brands), barcode: String(row.code),
    category: clean(row.categories), quantity: clean(row.quantity, 60),
    discrepancies: ['quantity', 'category'].filter(key => {
      const value = key === 'category' ? row.categories : row.quantity
      return label[key] && value && !contains(value, label[key])
    }),
    url: 'https://world.openfoodfacts.org/product/' + row.code,
  })
}

async function product(label, signal, spend) {
  const base = 'https://world.openfoodfacts.org'
  let mismatch = false
  if (label.barcode) {
    spend('barcode', 90)
    const url = new URL(base + '/api/v2/product/' + label.barcode + '.json')
    url.searchParams.set('fields', fields)
    const result = await read(url, signal)
    if (result.status === 1 && result.product) {
      if (productMatch(result.product, label, true)) return external(result.product, label)
      mismatch = true
    } else if (result.status !== 0) throw new Error('invalid')
  }
  if (!label.product || !label.brand) return mismatch ? ambiguous : missing
  spend('search', 9)
  const url = new URL(base + '/cgi/search.pl')
  url.search = new URLSearchParams({ search_terms: label.brand + ' ' + label.product, search_simple: '1',
    action: 'process', json: '1', fields, page_size: '10' })
  const result = await read(url, signal)
  const matches = result.products.filter(row => productMatch(row, label, false))
  if (mismatch || matches.length > 1 || (matches.length && Number(result.count) > result.products.length)) return ambiguous
  if (!matches.length) return mismatch ? ambiguous : missing
  if (label.barcode && label.barcode !== String(matches[0].code)) return ambiguous
  return external(matches[0], label)
}

const companyKey = name => norm(name).replace(/ (?:private limited|pvt ltd|limited|ltd|inc|incorporated|corporation|company|plc|sa|s a)$/, '')
async function company(label, signal) {
  const name = label.manufacturer || label.brand
  if (!name || /[|#<>{}]/.test(name)) return missing
  const url = new URL('https://en.wikipedia.org/w/api.php')
  url.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1',
    prop: 'extracts|pageprops', exintro: '1', explaintext: '1', exchars: '1200', titles: name })
  const result = await read(url, signal)
  const page = result.query.pages[0]
  if (page?.missing) return missing
  const intro = clean(page.extract, 1200)
  const first = intro.split(/(?<=\.)\s/)[0]
  if (page.pageprops?.disambiguation != null || companyKey(page.title) !== companyKey(name)
    || !/\b(company|corporation|manufacturer|multinational|business|cooperative|conglomerate)\b/i.test(first)
    || /\b(brand of|owned by|made by|manufactured by|produced by)\b/i.test(first)
    || !Number.isSafeInteger(page.pageid)) return ambiguous
  const years = [...intro.matchAll(/\b(?:founded|established|incorporated|formed)\s+(?:in|on)\s+((?:\d{1,2} )?[A-Za-z]+(?: \d{1,2},?)? )?(\d{4})\b/gi)]
  const year = Number(years[0]?.[2])
  const now = new Date()
  const founded = years.length === 1 && year > 0 && year <= now.getUTCFullYear()
    && !/predecessor|merger|originally founded/i.test(intro)
    && (first.includes(years[0][0]) || /(?:^|\. )(?:It|The company) was (?:founded|established|incorporated|formed) /i.test(intro))
  const date = years[0]?.[1]
  const start = date && /\d/.test(date) ? new Date(date + year + ' UTC') : null
  const complete = start && Number.isFinite(start.getTime()) && start <= now
  const anniversary = complete && Date.UTC(now.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
  const age = now.getUTCFullYear() - year - (complete && anniversary > now.getTime() ? 1 : 0)
  return ok({ name: clean(page.title), description: intro.slice(0, 350) + (intro.length > 350 ? '…' : ''),
    ...(founded && { year, age, approximate: !complete }), matchedBy: label.manufacturer ? 'manufacturer' : 'brand',
    url: 'https://en.wikipedia.org/?curid=' + page.pageid })
}

function articleUrl(raw) {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > 2048
      || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) || url.hostname.endsWith('.local')) return null
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key)
    return url.href
  } catch { return null }
}

function articles(rows, topics, ingredient) {
  const seen = new Set()
  const list = []
  for (const row of rows.slice(0, 10)) {
    const title = clean(row.title, 230)
    const description = clean(row.description, 300)
    const publisher = clean(row.source?.name)
    const text = title + ' ' + description
    const topic = topics.find(t => contains(text, t))
    const url = articleUrl(row.url)
    if (!topic || !url || !title || !publisher || !description || !Number.isFinite(Date.parse(row.publishedAt))
      || seen.has(url) || seen.has(norm(title))) continue
    const foodContext = /\b(foods?|ingredients?|additives?|nutrition|diet|beverages?|snacks?|drinks?|recalls?|dietary|consumption|chocolate|packaged|dairy|soda|cereal|biscuits?|confectionery)\b/i.test(text)
    if (!foodContext && (ingredient || !contains(title, topic) || topic.split(' ').length === 1)) continue
    seen.add(url)
    seen.add(norm(title))
    list.push({ title, description, publisher, url, publishedAt: new Date(row.publishedAt).toISOString(), topic })
  }
  return list.length ? ok(list.slice(0, 4)) : missing
}

export function createProviders(apiKey) {
  const budgets = new Map()
  const cache = new Map()
  let nextNews = 0
  let blockedUntil = 0

  function spend(key, limit, period = 60000) {
    const now = Date.now()
    const recent = (budgets.get(key) || []).filter(time => now - time < period)
    if (recent.length >= limit) throw new Error('rate_limited')
    budgets.set(key, [...recent, now])
  }

  async function news(names, ingredient, signal) {
    const topics = [...new Set(names.map(norm).filter(t => t.length >= 3 && t.length <= 55))].slice(0, ingredient ? 3 : 2)
    if (!topics.length) return { status: 'not_applicable' }
    if (!apiKey) throw new Error('unavailable')
    const query = topics.map(t => '"' + t + '"').join(' OR ')
    const key = JSON.stringify([ingredient, query])
    const cached = cache.get(key)
    if (cached?.until > Date.now()) return cached.result
    const delay = Math.max(0, nextNews - Date.now())
    if (delay > 3000 || Date.now() < blockedUntil) throw new Error('rate_limited')
    nextNews = Date.now() + delay + 2100
    if (delay) await new Promise(resolve => setTimeout(resolve, delay))
    signal.throwIfAborted()
    if (Date.now() < blockedUntil) throw new Error('rate_limited')
    spend('news', 100, 86400000)
    const url = new URL('https://gnews.io/api/v4/search')
    url.search = new URLSearchParams({ q: query, lang: 'en', max: '10', in: 'title,description' })
    try {
      const body = await read(url, signal, { 'X-Api-Key': apiKey })
      const result = articles(body.articles, topics, ingredient)
      if (cache.size >= 64) cache.delete(cache.keys().next().value)
      cache.set(key, { result, until: Date.now() + 900000 })
      return result
    } catch (error) {
      if (error.message === 'rate_limited') blockedUntil = Date.now() + 60000
      throw error
    }
  }

  return {
    product: (label, signal) => product(label, signal, spend),
    company,
    productNews: (label, signal) => news([label.brand, label.product], false, signal),
    ingredientNews: (label, signal) => news(label.ingredients
      .filter(i => ['Red', 'Orange'].includes(i.indicator))
      .sort((a, b) => Number(b.indicator === 'Red') - Number(a.indicator === 'Red'))
      .map(i => i.name), true, signal),
  }
}
