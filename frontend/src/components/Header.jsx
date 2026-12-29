import { ArrowLeft, Leaf, LogOut, User } from 'lucide-react'

export function Header({ title, user, onBack, onHome, onAccount, onSignOut }) {
  return (
    <header className="border-b border-border bg-page">
      <div className="mx-auto flex h-14 max-w-[var(--container-shell)] items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-control text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onHome}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control px-1 text-lg font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Leaf size={22} aria-hidden="true" />
            <span>Ingredia</span>
          </button>
          {title ? (
            <span className="hidden text-sm font-medium text-muted sm:inline">
              / {title}
            </span>
          ) : null}
        </div>

        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control px-3 text-sm font-medium text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onAccount}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control px-3 text-sm font-medium text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <User size={16} aria-hidden="true" />
            <span>Sign in</span>
          </button>
        )}
      </div>
    </header>
  )
}
