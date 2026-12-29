import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { supabase } from '../lib/supabase.js'

export function AuthView({ onSuccess, onGuest }) {
  const [tab, setTab] = useState('signin') // signin | register
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!supabase) {
      setError('Supabase authentication is not configured.')
      return
    }
    setError('')
    setLoading(true)
    try {
      const result = tab === 'signin'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password })

      if (result.error) {
        setError(result.error.message || 'Authentication failed.')
      } else if (result.data?.user) {
        onSuccess(result.data.user)
      }
    } catch {
      setError('Unable to reach authentication service.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-[28rem] flex-col justify-center px-4 py-10">
      <div className="rounded-card border border-border bg-page p-6">
        <h1 className="text-xl font-bold text-ink">Your account</h1>
        <p className="mt-1 text-sm text-muted">Save fictional family profiles for personalized analysis.</p>

        <div role="tablist" className="mt-5 grid grid-cols-2 rounded-control bg-surface p-1">
          {[
            ['signin', 'Sign in'],
            ['register', 'Register'],
          ].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              type="button"
              onClick={() => {
                setTab(id)
                setError('')
              }}
              className={`min-h-10 cursor-pointer rounded-control text-sm font-medium transition-colors ${
                tab === id ? 'bg-page text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error ? (
            <p role="alert" className="rounded-control bg-red-50 px-3 py-2 text-sm text-concern">
              {error}
            </p>
          ) : null}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-muted">Email address</label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="mt-1 w-full rounded-control border border-border px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-muted">Password</label>
            <div className="relative mt-1">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded-control border border-border py-2 pr-10 pl-3 text-sm text-ink focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center text-muted hover:text-ink"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center rounded-control bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-900 disabled:opacity-50"
          >
            {loading ? 'Please wait…' : tab === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          onClick={onGuest}
          className="mt-4 flex min-h-10 w-full cursor-pointer items-center justify-center text-sm font-medium text-muted hover:text-ink"
        >
          Continue as guest
        </button>
      </div>
    </section>
  )
}
