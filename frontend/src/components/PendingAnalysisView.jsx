import { CheckCircle2, ScanLine } from 'lucide-react'

export function PendingAnalysisView({ confirmedLabel, onNewScan, onEditLabel }) {
  return (
    <section className="mx-auto max-w-lg px-4 py-12 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
        <CheckCircle2 size={24} aria-hidden="true" />
      </div>
      <h1 className="text-2xl font-bold text-ink">Label confirmed</h1>
      <p className="mt-2 text-sm text-muted">
        {confirmedLabel?.product?.raw || 'Packaged food'} ({confirmedLabel?.ingredients?.length || 0} ingredients) is saved in session memory.
      </p>
      <div className="mt-6 rounded-card border border-border bg-surface p-4 text-left text-sm text-muted">
        <p className="font-medium text-ink">Analysis pending</p>
        <p className="mt-1">
          Ingredient intelligence and personalization will be enabled in the next implementation batch.
        </p>
      </div>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <button
          type="button"
          onClick={onEditLabel}
          className="flex min-h-11 cursor-pointer items-center justify-center rounded-control border border-border bg-page px-5 py-2.5 text-sm font-medium text-ink hover:bg-surface"
        >
          Back to verification
        </button>
        <button
          type="button"
          onClick={onNewScan}
          className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-900"
        >
          <ScanLine size={16} aria-hidden="true" />
          <span>Start new scan</span>
        </button>
      </div>
    </section>
  )
}
