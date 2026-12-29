import { ExternalLink, RefreshCw } from 'lucide-react'

function Source({ href, children }) {
  if (!/^https:\/\/[a-z0-9.-]+(?:[/?#]|$)/i.test(href)) return null
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline">
      {children}<ExternalLink size={14} aria-hidden="true" />
    </a>
  )
}

function Section({ title, id, state, empty, children }) {
  const status = state.results?.[id]?.status
  const loading = state.pending.includes(id)
  const failed = ['unavailable', 'rate_limited'].includes(status)
  return (
    <section aria-busy={loading} className="space-y-3">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      {children}
      <div role="status" className="text-sm text-muted">
        {loading ? 'Loading…' : failed ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-control bg-surface px-3 py-1">
            <span>{status === 'rate_limited' ? 'Request limit reached. Try again later.' : 'Temporarily unavailable.'}</span>
            <button type="button" disabled={state.pending.length > 0} onClick={() => state.load(id)}
              className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-primary disabled:opacity-50">
              <RefreshCw size={15} aria-hidden="true" />Retry
            </button>
          </div>
        ) : status === 'ambiguous' ? 'The online record could not be matched reliably.'
          : status === 'already_shown' ? 'Matching articles are shown above.'
          : status === 'not_applicable' ? 'No eligible topics for a news search.'
          : status === 'not_found' ? empty : null}
      </div>
    </section>
  )
}

function Facts({ values }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {Object.entries(values).filter(([, value]) => value).map(([key, value]) => (
        <div key={key}>
          <dt className="text-muted">{key}</dt>
          <dd className="mt-1 font-medium text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function News({ articles }) {
  if (!articles?.length) return null
  return (
    <div className="divide-y divide-border border-y border-border">
      {articles.map(article => (
        <article key={article.url} className="py-4">
          <p className="text-sm text-muted">{article.publisher} · {new Date(article.publishedAt).toLocaleDateString('en-IN',
            { day: 'numeric', month: 'short', year: 'numeric' })} · {article.topic}</p>
          <h3 className="my-1 font-semibold text-ink">{article.title}</h3>
          <p className="text-sm leading-relaxed text-muted">{article.description}</p>
          <Source href={article.url}>Read article</Source>
        </article>
      ))}
      <p className="py-2 text-xs text-muted">Via GNews · Coverage may be delayed</p>
    </div>
  )
}

export function InsightsTab({ label, state }) {
  const product = state.results?.product?.data
  const company = state.results?.company?.data
  const productNews = state.results?.productNews?.data || []
  const ingredientNews = (state.results?.ingredientNews?.data || []).filter(item =>
    !productNews.some(other => other.url === item.url || other.title.toLowerCase() === item.title.toLowerCase()))
  return (
    <div className="space-y-7 [overflow-wrap:anywhere]">
      <Section title="Product information" id="product" state={state} empty="No matching Open Food Facts record found.">
        <div className="space-y-4 rounded-card border border-border p-4 sm:p-5">
          <h3 className="font-medium text-primary">Confirmed packaging</h3>
          <Facts values={{ Product: label.product?.raw || 'Not visible', Brand: label.brand?.raw,
            Manufacturer: label.manufacturer?.raw, Barcode: label.barcode?.raw,
            Category: label.category?.raw, Quantity: label.quantity?.raw }} />
          {product && (
            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="font-medium">Open Food Facts</h3>
              <Facts values={{ Product: product.product, Brand: product.brand, Category: product.category, Quantity: product.quantity }} />
              {product.discrepancies.length > 0 && <p className="text-sm text-conditional-text">
                Online details differ for {product.discrepancies.join(', ')}. Your confirmed label takes priority.
              </p>}
              <Source href={product.url}>Open Food Facts · ODbL</Source>
            </div>
          )}
        </div>
      </Section>

      <Section title="About the company" id="company" state={state} empty="No verified company information found.">
        {company && (
          <div className="rounded-card border border-border p-4 sm:p-5">
            <h3 className="font-semibold">{company.name}</h3>
            <p className="text-sm text-muted">Matched by {company.matchedBy}</p>
            <p className="my-3 leading-relaxed">{company.description}</p>
            {company.year && <p className="text-sm font-medium">Founded {company.year} · {company.approximate && 'About '}{company.age} years old</p>}
            <Source href={company.url}>Wikipedia contributors · CC BY-SA</Source>
          </div>
        )}
      </Section>

      <Section title="Product and brand news" id="productNews" state={state} empty="No relevant recent articles found.">
        <News articles={productNews} />
      </Section>
      <Section title="Ingredient news" id="ingredientNews" state={state} empty="No relevant recent ingredient articles found.">
        <p className="text-sm text-muted">Ingredient coverage may concern other products. It does not change your analysis.</p>
        <News articles={ingredientNews} />
        {!ingredientNews.length && state.results?.ingredientNews?.data?.length > 0 &&
          <p className="text-sm text-muted">Matching articles are shown above.</p>}
      </Section>
    </div>
  )
}
