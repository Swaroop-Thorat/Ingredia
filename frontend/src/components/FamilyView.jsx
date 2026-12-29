import { useState } from 'react'
import { Edit2, LogIn, Plus, Trash2, Users } from 'lucide-react'
import { ProfileForm } from './ProfileForm.jsx'

export function FamilyView({
  user,
  profiles,
  loading,
  onSignIn,
  onCreate,
  onUpdate,
  onDelete,
}) {
  const [editing, setEditing] = useState(null) // null | 'new' | profile object
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [saving, setSaving] = useState(false)

  if (!user) {
    return (
      <section className="mx-auto max-w-md px-4 py-12 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface text-muted">
          <Users size={24} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-ink">Family members</h1>
        <p className="mt-2 text-sm text-muted">
          Sign in to save and manage fictional family profiles for personalized food analysis.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-900"
        >
          <LogIn size={16} />
          <span>Sign in</span>
        </button>
      </section>
    )
  }

  if (editing) {
    const isNew = editing === 'new'
    return (
      <section className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <h1 className="mb-4 text-xl font-bold text-ink">
          {isNew ? 'Add family member' : `Edit ${editing.name}`}
        </h1>
        <ProfileForm
          initial={isNew ? null : editing}
          requireName
          saving={saving}
          submitLabel={isNew ? 'Save profile' : 'Update profile'}
          onCancel={() => setEditing(null)}
          onSubmit={async data => {
            setSaving(true)
            try {
              if (isNew) await onCreate(data)
              else await onUpdate(editing.id, data)
              setEditing(null)
            } finally {
              setSaving(false)
            }
          }}
        />
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Your family</h1>
          <p className="text-sm text-muted">Manage fictional profiles for personalized food analysis.</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-green-900"
        >
          <Plus size={16} />
          <span>Add family member</span>
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading profiles…</p>
      ) : profiles.length === 0 ? (
        <div className="rounded-card border border-border bg-surface p-8 text-center">
          <p className="text-sm font-medium text-ink">No saved family profiles yet.</p>
          <p className="mt-1 text-xs text-muted">Add a fictional profile to automatically personalize your scans.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted">
            {profiles.length} saved {profiles.length === 1 ? 'profile' : 'profiles'}
          </p>
          {profiles.map(p => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-page p-4">
              <div>
                <p className="text-base font-semibold text-ink">{p.name}</p>
                <p className="text-sm text-muted">
                  Age {p.age} · {p.dietary_preference || p.dietaryPreference || 'No preference'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {confirmDeleteId === p.id ? (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDelete(p.id)
                        setConfirmDeleteId(null)
                      }}
                      className="min-h-9 cursor-pointer rounded-control bg-concern px-3 text-xs font-semibold text-white"
                    >
                      Confirm delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-9 cursor-pointer rounded-control border border-border px-3 text-xs font-medium text-ink"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      aria-label={`Edit ${p.name}`}
                      className="flex min-h-10 cursor-pointer items-center gap-1 rounded-control border border-border px-3 text-xs font-medium text-ink hover:bg-surface"
                    >
                      <Edit2 size={14} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      aria-label={`Delete ${p.name}`}
                      className="flex min-h-10 cursor-pointer items-center gap-1 rounded-control border border-border px-3 text-xs font-medium text-concern hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
