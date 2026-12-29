import { useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, HelpCircle, LoaderCircle, RefreshCw, Users } from 'lucide-react'
import { ProfileForm } from './ProfileForm.jsx'

const VERDICT_META = {
  Avoid: { icon: AlertCircle, badge: 'bg-red-50 text-concern', border: 'border-concern/30' },
  Limit: { icon: AlertTriangle, badge: 'bg-amber-50 text-conditional-text', border: 'border-amber-200' },
  "Can't tell": { icon: HelpCircle, badge: 'bg-surface text-muted', border: 'border-border' },
  'No concern found': { icon: CheckCircle2, badge: 'bg-primary-soft text-primary', border: 'border-border' },
}

export function PersonalizationTab({
  user,
  familyProfiles,
  guestProfile,
  personalization,
  loading,
  error,
  onRunGuest,
  onRerunFamily,
  onManageFamily,
}) {
  const [editingGuest, setEditingGuest] = useState(false)
  const [expandedEvidence, setExpandedEvidence] = useState(() => new Set())

  function toggleEvidence(id) {
    setExpandedEvidence(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <LoaderCircle size={32} className="text-primary motion-safe:animate-spin" aria-hidden="true" />
        <p className="mt-3 text-sm font-medium text-ink">Personalizing analysis…</p>
        <p className="mt-1 text-xs text-muted">Evaluating confirmed label against profiles.</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-card border border-concern/30 bg-red-50 p-5 text-center">
        <p className="text-sm font-semibold text-concern">Could not personalize analysis</p>
        <p className="mt-1 text-xs text-muted">{error.message}</p>
        <button
          type="button"
          onClick={user ? onRerunFamily : () => guestProfile && onRunGuest(guestProfile)}
          className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-control bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-green-900"
        >
          <RefreshCw size={14} />
          <span>Try again</span>
        </button>
      </div>
    )
  }

  if (user && familyProfiles.length === 0) {
    return (
      <div className="rounded-card border border-border bg-surface p-6 text-center">
        <p className="text-sm font-medium text-ink">No details provided for personalization.</p>
        <p className="mt-1 text-xs text-muted">Add a fictional family profile to see personalized verdicts.</p>
        <button
          type="button"
          onClick={onManageFamily}
          className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-control bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-green-900"
        >
          <Users size={14} />
          <span>Add family member</span>
        </button>
      </div>
    )
  }

  if (!user && (!guestProfile || editingGuest)) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-ink">Tell us about yourself</h2>
          <p className="text-sm text-muted">
            Understand how this label relates to your dietary and health needs. Guest details are not saved permanently.
          </p>
        </div>
        <ProfileForm
          initial={guestProfile}
          requireName={false}
          submitLabel="Personalize analysis"
          onCancel={guestProfile ? () => setEditingGuest(false) : null}
          onSubmit={profile => {
            setEditingGuest(false)
            onRunGuest(profile)
          }}
        />
      </div>
    )
  }

  const results = personalization?.profiles || []
  if (!results.length) {
    return (
      <div className="rounded-card border border-border bg-surface p-6 text-center">
        <p className="text-sm font-medium text-ink">No details provided for personalization.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted">
          Personalization · {results.length} {results.length === 1 ? 'profile' : 'profiles'}
        </p>
        {user ? (
          <button
            type="button"
            onClick={onManageFamily}
            className="text-xs font-medium text-primary hover:underline"
          >
            Manage family
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setEditingGuest(true)}
            className="text-xs font-medium text-primary hover:underline"
          >
            Edit temporary profile
          </button>
        )}
      </div>

      {results.map((item, idx) => {
        const meta = VERDICT_META[item.verdict] || VERDICT_META["Can't tell"]
        const Icon = meta.icon
        const displayName = user ? (familyProfiles[idx]?.name || `Member ${idx + 1}`) : 'Your profile'
        const isOpen = expandedEvidence.has(item.id)

        return (
          <article key={item.id} className={`rounded-card border ${meta.border} bg-page p-4 sm:p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-ink">
                {displayName} <span className="text-xs font-normal text-muted">· fictional demo</span>
              </h3>
              <span className={`inline-flex items-center gap-1.5 rounded-control px-2.5 py-1 text-xs font-semibold ${meta.badge}`}>
                <Icon size={14} aria-hidden="true" />
                <span>{item.verdict}</span>
              </span>
            </div>

            <div className="mt-3">
              <p className="text-xs font-semibold text-muted">Why?</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
                {item.reasons.map((r, rIdx) => (
                  <li key={rIdx}>{r.explanation}</li>
                ))}
              </ul>
            </div>

            {item.uncertainty?.length ? (
              <p className="mt-3 text-xs text-conditional-text">
                Uncertainties: {item.uncertainty.join(' ')}
              </p>
            ) : null}

            <button
              type="button"
              onClick={() => toggleEvidence(item.id)}
              aria-expanded={isOpen}
              className="mt-3 flex min-h-9 cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <span>{isOpen ? 'Hide supporting label evidence' : 'View supporting label evidence'}</span>
              {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {isOpen ? (
              <div className="mt-2 rounded-control bg-surface p-3 text-xs text-muted">
                {item.reasons.map((r, rIdx) => (
                  <p key={rIdx}>
                    <span className="font-medium text-ink">{r.attribute}:</span> refs [{r.labelRefs.join(', ')}]
                    {r.limitations?.length ? ` · ${r.limitations.join('; ')}` : ''}
                  </p>
                ))}
              </div>
            ) : null}
          </article>
        )
      })}

      <p className="text-xs text-muted">
        Educational information only, not medical advice. &ldquo;No concern found&rdquo; does not mean safe.
      </p>
    </div>
  )
}
