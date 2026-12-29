import { useState } from 'react'
import { ChevronDown, ChevronUp, Package, ScanLine } from 'lucide-react'
import { PersonalizationTab } from './PersonalizationTab.jsx'

const INDICATOR_ORDER = ['Red', 'Orange', 'Green', 'Insufficient information']

const INDICATOR_META = {
  Red: { label: 'Concern', dot: 'bg-concern', text: 'text-concern', badge: 'bg-red-50 text-concern' },
  Orange: { label: 'Conditional', dot: 'bg-conditional', text: 'text-conditional-text', badge: 'bg-amber-50 text-conditional-text' },
  Green: { label: 'No established concern', dot: 'bg-no-concern', text: 'text-primary', badge: 'bg-primary-soft text-primary' },
  'Insufficient information': { label: 'Insufficient information', dot: 'bg-uncertainty', text: 'text-muted', badge: 'bg-surface text-muted' },
}

export function ResultsView({
  photos,
  confirmedLabel,
  analysis,
  onScanAgain,
  user,
  familyProfiles,
  guestProfile,
  personalization,
  personalLoading,
  personalError,
  onRunGuestPersonalization,
  onRerunFamilyPersonalization,
  onManageFamily,
}) {
  const [activeTab, setActiveTab] = useState('ingredients') // ingredients | personalization | insights
  const [expanded, setExpanded] = useState(() => new Set())

  const items = [...(analysis?.ingredients || [])].sort(
    (a, b) => INDICATOR_ORDER.indexOf(a.indicator) - INDICATOR_ORDER.indexOf(b.indicator),
  )

  const counts = INDICATOR_ORDER.reduce((acc, key) => {
    acc[key] = items.filter(i => i.indicator === key).length
    return acc
  }, {})

  function toggleCard(id) {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <section className="mx-auto max-w-[65rem] px-4 py-6 sm:px-6 lg:px-8">
      {/* Product Identity Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border bg-surface">
            {photos?.front?.previewUrl ? (
              <img src={photos.front.previewUrl} alt="Product front" className="h-full w-full object-cover" />
            ) : (
              <Package size={24} className="text-muted" aria-hidden="true" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink sm:text-2xl">
              {confirmedLabel?.product?.raw || 'Packaged food'}
            </h1>
            <p className="text-sm text-muted">
              {confirmedLabel?.brand?.raw || 'Brand not visible'} · {items.length} ingredients analyzed
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onScanAgain}
          className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border bg-page px-4 py-2 text-sm font-medium text-ink hover:bg-surface"
        >
          <ScanLine size={16} aria-hidden="true" />
          <span>Scan again</span>
        </button>
      </div>

      {/* Shared Tabs */}
      <div role="tablist" className="mb-6 flex border-b border-border">
        {[
          ['ingredients', 'Ingredients'],
          ['personalization', 'Personalization'],
          ['insights', 'Insights'],
        ].map(([id, label]) => {
          const active = activeTab === id
          return (
            <button
              key={id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`min-h-11 flex-1 cursor-pointer border-b-2 px-3 py-2 text-sm font-medium transition-colors sm:flex-none sm:px-6 ${
                active
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      {activeTab === 'ingredients' ? (
        <div>
          {/* Overview Counts */}
          <div className="mb-6 rounded-card border border-border bg-page p-4">
            <h2 className="text-sm font-semibold text-ink">Ingredient overview</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {INDICATOR_ORDER.map(key => {
                if (key === 'Insufficient information' && counts[key] === 0) return null
                const meta = INDICATOR_META[key]
                return (
                  <span
                    key={key}
                    className={`inline-flex items-center gap-1.5 rounded-control px-3 py-1 text-xs font-medium ${meta.badge}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
                    <span>{counts[key]} {meta.label}</span>
                  </span>
                )
              })}
            </div>
            <p className="mt-2.5 text-xs text-muted">
              Counts reflect general ingredient classifications, not a product health rating.
            </p>
          </div>

          {/* Expandable Ingredient Cards */}
          <div className="space-y-3">
            {items.map(item => {
              const meta = INDICATOR_META[item.indicator] || INDICATOR_META['Insufficient information']
              const isOpen = expanded.has(item.id)
              return (
                <article key={item.id} className="rounded-card border border-border bg-page p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-ink">{item.identity}</h3>
                    <span className={`inline-flex items-center gap-1.5 rounded-control px-2.5 py-1 text-xs font-medium ${meta.badge}`}>
                      <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
                      <span>{meta.label}</span>
                    </span>
                  </div>

                  <p className="mt-2 text-sm leading-relaxed text-ink">{item.explanation}</p>
                  {item.context ? (
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.context}</p>
                  ) : null}

                  {isOpen ? (
                    <div className="mt-4 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
                      <div>
                        <span className="text-xs font-medium text-muted">Nature</span>
                        <p className="mt-0.5 text-ink">{item.nature}</p>
                      </div>
                      <div>
                        <span className="text-xs font-medium text-muted">Usual source</span>
                        <p className="mt-0.5 text-ink">{item.usualSources?.join(', ') || 'Not specified'}</p>
                      </div>
                      <div>
                        <span className="text-xs font-medium text-muted">Purpose</span>
                        <p className="mt-0.5 text-ink">{item.purpose}</p>
                      </div>
                      <div>
                        <span className="text-xs font-medium text-muted">Dietary classification</span>
                        <p className="mt-0.5 text-ink">{item.dietaryClassification}</p>
                      </div>
                      {item.uncertainty?.length ? (
                        <div className="sm:col-span-2">
                          <span className="text-xs font-medium text-conditional-text">Uncertainties</span>
                          <ul className="mt-1 list-disc pl-5 text-xs text-muted">
                            {item.uncertainty.map((u, idx) => (
                              <li key={idx}>{u}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => toggleCard(item.id)}
                    aria-expanded={isOpen}
                    className="mt-3 flex min-h-9 cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    <span>{isOpen ? 'Hide details' : 'View details'}</span>
                    {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </article>
              )
            })}
          </div>
        </div>
      ) : activeTab === 'personalization' ? (
        <PersonalizationTab
          user={user}
          familyProfiles={familyProfiles}
          guestProfile={guestProfile}
          personalization={personalization}
          loading={personalLoading}
          error={personalError}
          onRunGuest={onRunGuestPersonalization}
          onRerunFamily={onRerunFamilyPersonalization}
          onManageFamily={onManageFamily}
        />
      ) : (
        <div className="rounded-card border border-border bg-surface p-6 text-center">
          <p className="text-base font-semibold text-ink">Insights pending</p>
          <p className="mt-1 text-sm text-muted">
            Product, company, and news insights will be enabled in an upcoming batch.
          </p>
        </div>
      )}
    </section>
  )
}
