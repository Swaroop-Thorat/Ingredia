const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_RAW_BYTES = 15 * 1024 * 1024
const TARGET_BYTES = 1.5 * 1024 * 1024
const MAX_DIMENSION = 1600

export function revokePhoto(photo) {
  if (photo?.previewUrl) {
    URL.revokeObjectURL(photo.previewUrl)
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(new Error('Failed to read image data.'))
    reader.readAsDataURL(blob)
  })
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The selected file could not be decoded as an image.'))
    img.src = url
  })
}

export async function processImageFile(file) {
  if (!file) throw new Error('No file selected.')
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Unsupported format. Please use a JPEG, PNG, or WebP image.')
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Image is too large (max 15 MB).')
  }

  const previewUrl = URL.createObjectURL(file)
  try {
    const img = await loadImage(previewUrl)
    const needsResize = img.width > MAX_DIMENSION || img.height > MAX_DIMENSION || file.size > TARGET_BYTES

    if (!needsResize) {
      const data = await blobToBase64(file)
      return { mimeType: file.type, data, previewUrl, sizeBytes: file.size }
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height))
    const width = Math.max(1, Math.round(img.width * scale))
    const height = Math.max(1, Math.round(img.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, width, height)

    const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        b => (b ? resolve(b) : reject(new Error('Image compression failed.'))),
        outMime,
        0.86,
      )
    })

    const data = await blobToBase64(blob)
    return { mimeType: outMime, data, previewUrl, sizeBytes: blob.size }
  } catch (err) {
    URL.revokeObjectURL(previewUrl)
    throw err
  }
}
