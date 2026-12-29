import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera, ImagePlus, RotateCcw, Sparkles } from 'lucide-react'
import { processImageFile } from '../lib/imageUtils.js'
import { CameraModal } from './CameraModal.jsx'

const STEPS = [
  {
    key: 'front',
    label: '1 Front',
    title: 'Front of package',
    description: 'Capture the product name, brand, and front packaging.',
    required: true,
  },
  {
    key: 'back',
    label: '2 Back',
    title: 'Back of package',
    description: 'Include the full ingredient list, nutrition table, and allergen statements.',
    required: true,
  },
  {
    key: 'side',
    label: '3 Side (optional)',
    title: 'Side of package',
    description: 'Optional: capture any remaining warnings, barcode, or manufacturer details.',
    required: false,
  },
]

export function CaptureView({ photos, onSetPhoto, onBackHome, onExtract }) {
  const [stepIndex, setStepIndex] = useState(0)
  const [error, setError] = useState('')
  const [processing, setProcessing] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const galleryRef = useRef(null)

  const step = STEPS[stepIndex]
  const currentPhoto = photos[step.key]

  async function handleFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setProcessing(true)
    try {
      const processed = await processImageFile(file)
      onSetPhoto(step.key, processed)
    } catch (err) {
      setError(err.message || 'Could not process the selected image.')
    } finally {
      setProcessing(false)
    }
  }

  function handleBack() {
    setError('')
    if (stepIndex > 0) {
      setStepIndex(stepIndex - 1)
    } else {
      onBackHome()
    }
  }

  function handleNext() {
    setError('')
    if (stepIndex < STEPS.length - 1) {
      setStepIndex(stepIndex + 1)
    } else {
      onExtract()
    }
  }

  return (
    <section className="mx-auto max-w-[var(--container-shell)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
        {STEPS.map((s, idx) => {
          const active = idx === stepIndex
          const done = Boolean(photos[s.key])
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => {
                if (idx <= stepIndex || (idx === 1 && photos.front) || (idx === 2 && photos.front && photos.back)) {
                  setError('')
                  setStepIndex(idx)
                }
              }}
              className={`min-h-11 cursor-pointer rounded-control px-3 py-1.5 font-medium transition-colors ${
                active
                  ? 'bg-primary text-white'
                  : done
                    ? 'bg-primary-soft text-primary'
                    : 'bg-surface text-muted'
              }`}
            >
              {s.label}
            </button>
          )
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-card border border-border bg-surface">
            {currentPhoto ? (
              <img
                src={currentPhoto.previewUrl}
                alt={`${step.title} preview`}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="px-6 text-center text-muted">
                <Camera size={36} className="mx-auto mb-2 opacity-60" aria-hidden="true" />
                <p className="text-sm font-medium">No photo selected yet</p>
                <p className="mt-1 text-xs">JPEG, PNG, or WebP · Ensure text is sharp and readable</p>
              </div>
            )}
          </div>

          <div className="mt-3 flex gap-3">
            {STEPS.map((s, idx) => {
              const p = photos[s.key]
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    if (idx <= stepIndex || (idx === 1 && photos.front) || (idx === 2 && photos.front && photos.back)) {
                      setStepIndex(idx)
                    }
                  }}
                  className={`flex h-16 w-20 cursor-pointer items-center justify-center overflow-hidden rounded-control border text-xs ${
                    idx === stepIndex ? 'border-primary ring-2 ring-primary/20' : 'border-border'
                  } bg-surface`}
                >
                  {p ? (
                    <img src={p.previewUrl} alt={`${s.key} thumbnail`} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-muted">{s.key}</span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-card border border-border bg-page p-5 lg:col-span-5">
          <div>
            <h1 className="text-xl font-semibold text-ink">{step.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{step.description}</p>

            {error ? (
              <p role="alert" className="mt-4 rounded-control border border-concern/30 bg-red-50 px-3 py-2 text-sm text-concern">
                {error}
              </p>
            ) : null}

            <input
              ref={galleryRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={processing}
                onClick={() => setCameraOpen(true)}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-page px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface disabled:opacity-50"
              >
                <Camera size={16} aria-hidden="true" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => galleryRef.current?.click()}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-page px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface disabled:opacity-50"
              >
                <ImagePlus size={16} aria-hidden="true" />
                <span>Gallery</span>
              </button>
            </div>

            {currentPhoto ? (
              <button
                type="button"
                onClick={() => onSetPhoto(step.key, null)}
                className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-gray-200"
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Retake / remove {step.key} photo</span>
              </button>
            ) : null}
          </div>

          <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={handleBack}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control px-4 py-2 text-sm font-medium text-ink hover:bg-surface"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back</span>
            </button>

            {step.required ? (
              <button
                type="button"
                disabled={!currentPhoto || processing}
                onClick={handleNext}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>Continue</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={processing}
                onClick={onExtract}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:opacity-50"
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>{currentPhoto ? 'Extract label' : 'Skip & extract'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
      {cameraOpen ? (
        <CameraModal
          title={step.title}
          onCapture={photo => {
            setCameraOpen(false)
            onSetPhoto(step.key, photo)
          }}
          onClose={() => setCameraOpen(false)}
        />
      ) : null}
    </section>
  )
}
