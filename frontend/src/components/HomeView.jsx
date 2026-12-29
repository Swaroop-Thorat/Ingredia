import { ScanLine, Users } from 'lucide-react'

export function HomeView({ onScan, onFamily }) {
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-md flex-col items-center justify-center px-4 py-12 text-center">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-primary-soft text-primary">
        <ScanLine size={32} aria-hidden="true" />
      </div>
      <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
        Know what you eat.
      </h1>
      <p className="mt-3 text-base leading-relaxed text-muted">
        Understand every ingredient in your packaged food.
      </p>

      <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
        <button
          type="button"
          onClick={onScan}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control bg-primary px-5 py-3 text-base font-semibold text-white hover:bg-green-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ScanLine size={18} aria-hidden="true" />
          <span>Scan product</span>
        </button>

        <button
          type="button"
          onClick={onFamily}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-page px-5 py-3 text-base font-medium text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Users size={18} aria-hidden="true" />
          <span>Family members</span>
        </button>
      </div>

      <p className="mt-8 text-xs text-muted">Powered by Gemma 4</p>
    </section>
  )
}
