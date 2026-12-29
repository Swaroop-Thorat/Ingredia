import { useState } from 'react'
import { AlertTriangle, Check, Edit2, Maximize2, Plus, Trash2, X } from 'lucide-react'

const STATUS_LABELS = {
  visible: 'Visible',
  absent: 'Not visible',
  uncertain: 'Needs review',
  unreadable: 'Unreadable',
  conflicting: 'Conflicting',
}

function StatusBadge({ status }) {
  if (!status || status === 'visible') return null
  const isWarn = status === 'unreadable' || status === 'conflicting'
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
        isWarn ? 'bg-red-50 text-concern' : 'bg-amber-50 text-conditional-text'
      }`}
    >
      {STATUS_LABELS[status] || status}
    </span>
  )
}

function FieldRow({ label, field }) {
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        <StatusBadge status={field?.status} />
      </div>
      <p className="mt-0.5 text-sm text-ink">
        {field?.raw || <span className="italic text-muted">{STATUS_LABELS[field?.status] || 'Not visible'}</span>}
      </p>
    </div>
  )
}

export function VerifyView({ photos, original, onReplacePhotos, onConfirm }) {
  const [draft, setDraft] = useState(() => structuredClone(original))
  const [activePhoto, setActivePhoto] = useState('front')
  const [zoomOpen, setZoomOpen] = useState(false)
  const [editing, setEditing] = useState(null) // 'product' | 'ingredients' | 'nutrition' | 'allergens'
  const [newIngredient, setNewIngredient] = useState('')

  const photoKeys = ['front', 'back', ...(photos.side ? ['side'] : [])]
  const currentPhoto = photos[activePhoto] || photos.front

  const hasIngredients = Array.isArray(draft.ingredients) && draft.ingredients.some(i => i.trim().length > 0)

  function updateFieldRaw(key, value) {
    setDraft(prev => ({
      ...prev,
      ...(key === 'nutritionText' ? { nutrition: [] } : {}),
      [key]: {
        ...prev[key],
        raw: value.trim() ? value : null,
        status: value.trim() ? 'visible' : 'absent',
      },
    }))
  }

  function updateIngredient(index, value) {
    setDraft(prev => {
      const next = [...prev.ingredients]
      next[index] = value
      return { ...prev, ingredients: next }
    })
  }

  function removeIngredient(index) {
    setDraft(prev => ({
      ...prev,
      ingredients: prev.ingredients.filter((_, i) => i !== index),
    }))
  }

  function addIngredient() {
    const val = newIngredient.trim()
    if (!val) return
    setDraft(prev => ({
      ...prev,
      ingredients: [...prev.ingredients, val],
    }))
    setNewIngredient('')
  }

  function handleConfirm() {
    if (!hasIngredients) return
    onConfirm({
      ...draft,
      ingredients: draft.ingredients.map(i => i.trim()).filter(Boolean),
    })
  }

  return (
    <section className="mx-auto max-w-[var(--container-shell)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-ink">Verify label</h1>
        <p className="mt-1 text-sm text-muted">
          Compare extracted information with your original photos before analysis.
        </p>
      </div>

      {!hasIngredients ? (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-card border border-concern/30 bg-red-50 p-4 text-sm text-concern">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Essential ingredient list is missing or unreadable.</p>
            <p className="mt-1">Add ingredients below or replace the back photo with a clearer image.</p>
          </div>
        </div>
      ) : null}

      {draft.review?.length ? (
        <div className="mb-6 rounded-card border border-amber-200 bg-amber-50 p-4 text-sm text-conditional-text">
          <p className="font-semibold">Items flagged for review:</p>
          <ul className="mt-1 list-disc pl-5">
            {draft.review.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Original Photos */}
        <div className="lg:sticky lg:top-6 lg:col-span-5 lg:self-start">
          <div className="rounded-card border border-border bg-page p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Original photos</span>
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-control px-2.5 text-xs font-medium text-primary hover:bg-primary-soft"
              >
                <Maximize2 size={14} aria-hidden="true" />
                <span>Full size</span>
              </button>
            </div>

            <div className="mb-3 flex gap-2">
              {photoKeys.map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setActivePhoto(k)}
                  className={`min-h-9 cursor-pointer rounded-control px-3 py-1 text-xs font-medium capitalize ${
                    activePhoto === k ? 'bg-primary text-white' : 'bg-surface text-ink hover:bg-gray-200'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            <div className="aspect-[4/3] w-full overflow-hidden rounded-control border border-border bg-surface">
              {currentPhoto ? (
                <img
                  src={currentPhoto.previewUrl}
                  alt={`Original ${activePhoto} package`}
                  className="h-full w-full object-contain"
                />
              ) : null}
            </div>

            <button
              type="button"
              onClick={onReplacePhotos}
              className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-control border border-border bg-page px-4 py-2 text-sm font-medium text-ink hover:bg-surface"
            >
              Replace photos
            </button>
          </div>
        </div>

        {/* Right: Review Sections */}
        <div className="space-y-4 lg:col-span-7">
          {/* Product Details */}
          <div className="rounded-card border border-border bg-page p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <h2 className="text-base font-semibold text-ink">Product details</h2>
              <button
                type="button"
                onClick={() => setEditing(editing === 'product' ? null : 'product')}
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-control px-2.5 text-xs font-medium text-primary hover:bg-primary-soft"
              >
                {editing === 'product' ? <Check size={14} /> : <Edit2 size={14} />}
                <span>{editing === 'product' ? 'Done' : 'Edit'}</span>
              </button>
            </div>
            {editing === 'product' ? (
              <div className="space-y-3">
                {[
                  ['product', 'Product name'],
                  ['brand', 'Brand'],
                  ['manufacturer', 'Manufacturer'],
                  ['barcode', 'Barcode'],
                ].map(([key, label]) => (
                  <label key={key} className="block">
                    <span className="text-xs font-medium text-muted">{label}</span>
                    <input
                      type="text"
                      value={draft[key]?.raw || ''}
                      onChange={e => updateFieldRaw(key, e.target.value)}
                      className="mt-1 w-full rounded-control border border-border px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                <FieldRow label="Product name" field={draft.product} />
                <FieldRow label="Brand" field={draft.brand} />
                <FieldRow label="Manufacturer" field={draft.manufacturer} />
                <FieldRow label="Barcode" field={draft.barcode} />
              </div>
            )}
          </div>

          {/* Ingredients */}
          <div className="rounded-card border border-border bg-page p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <h2 className="text-base font-semibold text-ink">
                Ingredients ({draft.ingredients?.length || 0})
              </h2>
              <button
                type="button"
                onClick={() => setEditing(editing === 'ingredients' ? null : 'ingredients')}
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-control px-2.5 text-xs font-medium text-primary hover:bg-primary-soft"
              >
                {editing === 'ingredients' ? <Check size={14} /> : <Edit2 size={14} />}
                <span>{editing === 'ingredients' ? 'Done' : 'Edit'}</span>
              </button>
            </div>
            {editing === 'ingredients' ? (
              <div className="space-y-2">
                {draft.ingredients.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Ingredient ${idx + 1}`}
                      value={item}
                      onChange={e => updateIngredient(idx, e.target.value)}
                      className="w-full rounded-control border border-border px-3 py-1.5 text-sm text-ink focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => removeIngredient(idx)}
                      aria-label={`Remove ${item}`}
                      className="flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-control text-concern hover:bg-red-50"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="text"
                    placeholder="Add ingredient..."
                    aria-label="New ingredient"
                    value={newIngredient}
                    onChange={e => setNewIngredient(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addIngredient())}
                    className="w-full rounded-control border border-border px-3 py-1.5 text-sm text-ink focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addIngredient}
                    className="flex min-h-9 cursor-pointer items-center gap-1 rounded-control bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-green-900"
                  >
                    <Plus size={14} />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            ) : (
              <div>
                {draft.ingredients?.length ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                    {draft.ingredients.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm italic text-muted">No ingredients extracted.</p>
                )}
              </div>
            )}
          </div>

          {/* Nutrition */}
          <div className="rounded-card border border-border bg-page p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <h2 className="text-base font-semibold text-ink">Nutrition</h2>
              <button
                type="button"
                onClick={() => setEditing(editing === 'nutrition' ? null : 'nutrition')}
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-control px-2.5 text-xs font-medium text-primary hover:bg-primary-soft"
              >
                {editing === 'nutrition' ? <Check size={14} /> : <Edit2 size={14} />}
                <span>{editing === 'nutrition' ? 'Done' : 'Edit'}</span>
              </button>
            </div>
            {editing === 'nutrition' ? (
              <textarea
                rows={4}
                aria-label="Nutrition declaration"
                value={draft.nutritionText?.raw || ''}
                onChange={e => updateFieldRaw('nutritionText', e.target.value)}
                placeholder="Nutrition text..."
                className="w-full rounded-control border border-border px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            ) : draft.nutrition?.length ? (
              <div className="divide-y divide-border/60 text-sm">
                {draft.nutrition.map((n, idx) => (
                  <div key={idx} className="flex items-center justify-between py-1.5">
                    <span className="font-medium text-ink">{n.nutrient}</span>
                    <span className="text-muted">
                      {[n.amount, n.unit, n.basis].filter(Boolean).join(' ') || n.raw}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <FieldRow label="Nutrition declaration" field={draft.nutritionText} />
            )}
          </div>

          {/* Allergens & Warnings */}
          <div className="rounded-card border border-border bg-page p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <h2 className="text-base font-semibold text-ink">Allergens, dietary & warnings</h2>
              <button
                type="button"
                onClick={() => setEditing(editing === 'allergens' ? null : 'allergens')}
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-control px-2.5 text-xs font-medium text-primary hover:bg-primary-soft"
              >
                {editing === 'allergens' ? <Check size={14} /> : <Edit2 size={14} />}
                <span>{editing === 'allergens' ? 'Done' : 'Edit'}</span>
              </button>
            </div>
            {editing === 'allergens' ? (
              <div className="space-y-3">
                {[
                  ['allergens', 'Allergens'],
                  ['crossContact', 'Cross-contact / May contain'],
                  ['dietarySymbols', 'Dietary symbols'],
                  ['warnings', 'Warnings'],
                ].map(([key, label]) => (
                  <label key={key} className="block">
                    <span className="text-xs font-medium text-muted">{label}</span>
                    <input
                      type="text"
                      value={draft[key]?.raw || ''}
                      onChange={e => updateFieldRaw(key, e.target.value)}
                      className="mt-1 w-full rounded-control border border-border px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                <FieldRow label="Allergens" field={draft.allergens} />
                <FieldRow label="Cross-contact" field={draft.crossContact} />
                <FieldRow label="Dietary symbols" field={draft.dietarySymbols} />
                <FieldRow label="Warnings" field={draft.warnings} />
              </div>
            )}
          </div>

          <div className="pt-2">
            <button
              type="button"
              disabled={!hasIngredients}
              onClick={handleConfirm}
              className="flex min-h-11 w-full cursor-pointer items-center justify-center rounded-control bg-primary px-6 py-3 text-base font-semibold text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Confirm & analyze
            </button>
          </div>
        </div>
      </div>

      {zoomOpen && currentPhoto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full size package photo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close photo viewer"
            className="absolute top-4 right-4 flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full bg-white text-ink"
          >
            <X size={20} />
          </button>
          <img
            src={currentPhoto.previewUrl}
            alt={`Full size ${activePhoto} package`}
            className="max-h-[90dvh] max-w-full rounded-control object-contain"
          />
        </div>
      ) : null}
    </section>
  )
}
