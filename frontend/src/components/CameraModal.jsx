import { useEffect, useRef, useState } from 'react'
import { Camera, Check, RotateCcw, X } from 'lucide-react'
import { processImageFile } from '../lib/imageUtils.js'

export function CameraModal({ title, onCapture, onClose }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [error, setError] = useState('')
  const [capturedBlob, setCapturedBlob] = useState(null)
  const [capturedUrl, setCapturedUrl] = useState('')
  const [saving, setSaving] = useState(false)

  function stopStream() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
  }

  useEffect(() => {
    let active = true
    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera is not supported in this browser. Please use Gallery upload.')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (!active) {
          stream.getTracks().forEach(t => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      } catch (err) {
        if (!active) return
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setError('Camera permission was denied. Allow camera access or use Gallery upload.')
        } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
          setError('No camera was found on this device. Please use Gallery upload.')
        } else {
          setError('Could not start camera. Please use Gallery upload.')
        }
      }
    }
    startCamera()
    return () => {
      active = false
      stopStream()
    }
  }, [])

  useEffect(() => {
    return () => {
      if (capturedUrl) URL.revokeObjectURL(capturedUrl)
    }
  }, [capturedUrl])

  function handleSnap() {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d').drawImage(video, 0, 0)
    canvas.toBlob(
      blob => {
        if (!blob) return
        if (capturedUrl) URL.revokeObjectURL(capturedUrl)
        setCapturedBlob(blob)
        setCapturedUrl(URL.createObjectURL(blob))
      },
      'image/jpeg',
      0.9,
    )
  }

  function handleRetake() {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl)
    setCapturedBlob(null)
    setCapturedUrl('')
  }

  async function handleConfirm() {
    if (!capturedBlob) return
    setSaving(true)
    try {
      const file = new File([capturedBlob], 'camera-capture.jpg', { type: 'image/jpeg' })
      const processed = await processImageFile(file)
      stopStream()
      onCapture(processed)
    } catch (err) {
      setError(err.message || 'Failed to process captured photo.')
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Camera for ${title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-card bg-page text-ink shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            onClick={() => {
              stopStream()
              onClose()
            }}
            aria-label="Close camera"
            className="flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-control hover:bg-surface"
          >
            <X size={20} />
          </button>
        </div>

        <div className="aspect-[4/3] w-full bg-black">
          {error ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-white">
              {error}
            </div>
          ) : capturedUrl ? (
            <img src={capturedUrl} alt="Captured preview" className="h-full w-full object-contain" />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          )}
        </div>

        <div className="flex items-center justify-center gap-3 p-4">
          {error ? (
            <button
              type="button"
              onClick={() => {
                stopStream()
                onClose()
              }}
              className="min-h-11 cursor-pointer rounded-control border border-border px-5 py-2 text-sm font-medium text-ink hover:bg-surface"
            >
              Close
            </button>
          ) : capturedUrl ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={handleRetake}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border px-5 py-2 text-sm font-medium text-ink hover:bg-surface"
              >
                <RotateCcw size={16} />
                <span>Retake</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirm}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:opacity-50"
              >
                <Check size={16} />
                <span>{saving ? 'Saving…' : 'Use photo'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleSnap}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-green-900"
            >
              <Camera size={18} />
              <span>Capture photo</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
