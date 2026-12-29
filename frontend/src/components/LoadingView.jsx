import { useEffect, useState } from 'react'
import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react'

export function LoadingView({ status, error, onCancel, onRetry, onBack, analyzing = false }) {
  const [countdown, setCountdown] = useState(0)

  useEffect(() => {
    if (!error?.retryAfterMs) {
      setCountdown(0)
      return
    }
    const initial = Math.ceil(error.retryAfterMs / 1000)
    setCountdown(initial)
    const timer = setInterval(() => {
      setCountdown(prev => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [error])

  if (status === 'error' && error) {
    return (
      <section className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-md flex-col items-center justify-center px-4 py-12 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-concern">
          <AlertCircle size={24} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold text-ink">{analyzing ? 'Could not analyze ingredients' : 'Could not extract label'}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{error.message}</p>

        {countdown > 0 ? (
          <p className="mt-3 text-sm font-medium text-conditional-text">
            Try again in {countdown}s
          </p>
        ) : null}

        <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
          <button
            type="button"
            disabled={countdown > 0}
            onClick={onRetry}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{countdown > 0 ? `Wait ${countdown}s` : 'Try again'}</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center rounded-control border border-border bg-page px-5 py-2.5 text-sm font-medium text-ink hover:bg-surface"
          >
            {analyzing ? 'Back to verified label' : 'Back to photos'}
          </button>
        </div>
      </section>
    )
  }

  return (
    <section
      aria-live="polite"
      className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-md flex-col items-center justify-center px-4 py-12 text-center"
    >
      <LoaderCircle
        size={40}
        className="text-primary motion-safe:animate-spin"
        aria-hidden="true"
      />
      <h1 className="mt-5 text-xl font-semibold text-ink">{analyzing ? 'Analyzing ingredients' : 'Reading your label'}</h1>
      <p className="mt-2 text-sm text-muted">
        {analyzing ? 'Reviewing your confirmed ingredient list.' : 'Extracting information from your photos.'}
      </p>
      <p className="mt-4 text-xs text-muted">Powered by Gemma 4</p>
      <button
        type="button"
        onClick={onCancel}
        className="mt-6 flex min-h-11 cursor-pointer items-center justify-center rounded-control border border-border px-5 py-2 text-sm font-medium text-ink hover:bg-surface"
      >
        Cancel
      </button>
    </section>
  )
}
