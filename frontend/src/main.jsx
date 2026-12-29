import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CircleCheck, CircleAlert, Leaf, LoaderCircle, RefreshCw } from 'lucide-react'
import './styles.css'

const base = import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8787' : '')

function App() {
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState('checking')
  const checking = status === 'checking'
  const connected = status === 'connected'
  const Icon = checking ? LoaderCircle : connected ? CircleCheck : CircleAlert

  useEffect(() => {
    const controller = new AbortController()
    async function check() {
      try {
        const url = new URL('/api/health', base)
        const response = await fetch(url, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        })
        if (!response.ok || (await response.json()).status !== 'ok') throw new Error()
        setStatus('connected')
      } catch {
        if (!controller.signal.aborted) setStatus('failed')
      }
    }
    check()
    return () => controller.abort()
  }, [attempt])

  return (
    <main className="grid min-h-dvh place-items-center bg-page px-4 py-8 text-ink sm:px-6 lg:px-8">
      <section className="w-full max-w-sm text-center">
        <h1 className="flex items-center justify-center gap-2 text-3xl font-bold text-primary lg:text-4xl">
          <Leaf aria-hidden="true" size={32} />Ingredia
        </h1>
        <div className="mt-8 rounded-card border border-border p-4 sm:p-6">
          <p role="status" className="flex items-center justify-center gap-2 font-medium">
            <Icon aria-hidden="true" size={20} className={checking ? 'motion-safe:animate-spin' : connected ? 'text-primary' : 'text-concern'} />
            {checking ? 'Checking API…' : connected ? 'API connected' : base ? 'API unreachable' : 'API URL missing'}
          </p>
          <button disabled={checking} onClick={() => {
            setStatus('checking')
            setAttempt(value => value + 1)
          }} className="mt-5 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control bg-primary font-semibold text-white hover:bg-green-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60">
            <RefreshCw aria-hidden="true" size={18} />Check again
          </button>
        </div>
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<App />)
