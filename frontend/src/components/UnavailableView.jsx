import { ArrowLeft, Info } from 'lucide-react'

export function UnavailableView({ title, description, onBack }) {
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-md flex-col items-center justify-center px-4 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface text-muted">
        <Info size={24} aria-hidden="true" />
      </div>
      <h1 className="text-xl font-semibold text-ink">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
      <button
        type="button"
        onClick={onBack}
        className="mt-6 flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border bg-page px-5 py-2.5 text-sm font-medium text-ink hover:bg-surface"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back to home</span>
      </button>
    </section>
  )
}
