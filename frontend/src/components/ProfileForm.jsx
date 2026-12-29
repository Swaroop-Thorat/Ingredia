import { useId, useState } from 'react'
import { Plus, X } from 'lucide-react'

const DIETARY_OPTIONS = ['No preference', 'Vegetarian', 'Non-vegetarian', 'Vegan']
const SUGGESTED_CONDITIONS = ['Diabetes', 'Hypertension', 'High cholesterol', 'Kidney disease', 'Celiac disease']
const SUGGESTED_ALLERGIES = ['Peanuts', 'Tree nuts', 'Milk', 'Eggs', 'Wheat', 'Soy', 'Fish', 'Shellfish', 'Sesame']
const SUGGESTED_INTOLERANCES = ['Lactose', 'Gluten', 'Fructose', 'Caffeine', 'Sulfites']

function TagSelector({ label, value, suggestions, onChange }) {
  const inputId = useId()
  const [query, setQuery] = useState('')
  const filtered = suggestions.filter(
    s => s.toLowerCase().includes(query.trim().toLowerCase()) && !value.includes(s),
  )

  function addTag(tag) {
    const clean = tag.trim()
    if (!clean || value.includes(clean)) return
    onChange([...value, clean])
    setQuery('')
  }

  return (
    <div>
      <label htmlFor={inputId} className="block text-xs font-medium text-muted">{label}</label>
      <div className="mt-1 flex gap-2">
        <input
          id={inputId}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addTag(query)
            }
          }}
          placeholder="Search or add custom..."
          className="w-full rounded-control border border-border px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
        />
        {query.trim() ? (
          <button
            type="button"
            onClick={() => addTag(query)}
            className="flex min-h-10 shrink-0 cursor-pointer items-center gap-1 rounded-control bg-primary px-3 text-xs font-medium text-white hover:bg-green-900"
          >
            <Plus size={14} />
            <span>Add</span>
          </button>
        ) : null}
      </div>

      {filtered.length > 0 && query.trim() ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {filtered.slice(0, 5).map(item => (
            <button
              key={item}
              type="button"
              onClick={() => addTag(item)}
              className="cursor-pointer rounded-control border border-border bg-surface px-2.5 py-1 text-xs text-ink hover:bg-gray-200"
            >
              + {item}
            </button>
          ))}
        </div>
      ) : null}

      {value.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {value.map(item => (
            <span
              key={item}
              className="inline-flex items-center gap-1 rounded-control bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary"
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => onChange(value.filter(v => v !== item))}
                aria-label={`Remove ${item}`}
                className="cursor-pointer hover:text-concern"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function ProfileForm({
  initial,
  requireName = false,
  submitLabel = 'Save profile',
  onCancel,
  onSubmit,
  saving = false,
}) {
  const [name, setName] = useState(initial?.name || '')
  const [age, setAge] = useState(initial?.age ?? 30)
  const [dietaryPreference, setDietaryPreference] = useState(
    initial?.dietaryPreference || initial?.dietary_preference || 'No preference',
  )
  const [conditions, setConditions] = useState(initial?.conditions || initial?.health_conditions || [])
  const [allergies, setAllergies] = useState(initial?.allergies || [])
  const [intolerances, setIntolerances] = useState(initial?.intolerances || [])
  const [error, setError] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    setError('')
    const numAge = Number(age)
    if (!Number.isInteger(numAge) || numAge < 0 || numAge > 125) {
      setError('Age must be a whole number between 0 and 125.')
      return
    }
    if (requireName && !name.trim()) {
      setError('Please enter a profile name.')
      return
    }
    onSubmit({
      ...(requireName ? { name: name.trim() } : {}),
      fictional: true,
      age: numAge,
      dietaryPreference,
      conditions,
      allergies,
      intolerances,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-card border border-border bg-page p-5">
      {error ? (
        <p role="alert" className="rounded-control bg-red-50 px-3 py-2 text-sm text-concern">
          {error}
        </p>
      ) : null}

      {requireName ? (
        <div>
          <label htmlFor="profile-name" className="block text-xs font-medium text-muted">Profile name</label>
          <input
            id="profile-name"
            type="text"
            required
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. Person A"
            className="mt-1 w-full rounded-control border border-border px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
          />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="profile-age" className="block text-xs font-medium text-muted">Age</label>
          <input
            id="profile-age"
            type="number"
            min={0}
            max={125}
            required
            value={age}
            onChange={e => setAge(e.target.value)}
            className="mt-1 w-full rounded-control border border-border px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="profile-diet" className="block text-xs font-medium text-muted">Dietary preference</label>
          <select
            id="profile-diet"
            value={dietaryPreference}
            onChange={e => setDietaryPreference(e.target.value)}
            className="mt-1 w-full rounded-control border border-border bg-page px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
          >
            {DIETARY_OPTIONS.map(opt => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </div>
      </div>

      <TagSelector label="Health conditions" value={conditions} suggestions={SUGGESTED_CONDITIONS} onChange={setConditions} />
      <TagSelector label="Allergies" value={allergies} suggestions={SUGGESTED_ALLERGIES} onChange={setAllergies} />
      <TagSelector label="Intolerances" value={intolerances} suggestions={SUGGESTED_INTOLERANCES} onChange={setIntolerances} />

      <div className="rounded-control bg-surface px-3 py-2 text-xs text-muted">
        Demo only: use fictional health details. Do not enter real personal or medical information.
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 cursor-pointer rounded-control border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-surface"
          >
            Cancel
          </button>
        ) : null}
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 cursor-pointer rounded-control bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:opacity-50"
        >
          {saving ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  )
}
