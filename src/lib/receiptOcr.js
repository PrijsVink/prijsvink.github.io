// Reading a receipt photo in the browser (tesseract.js) and matching
// product names with the PrijsVink API. Shared by /bon/ and /route/.
import { API_BASE } from '../supermarkets'
import { checkReceipt, detectShop } from './receipt'
import { binarize, dewarp, estimateSkew, inkMask, linePitch, paperMask, textBox, toGray } from './receiptImage'

// Most names the API accepts in one request.
export const BATCH_SIZE = 60

// Most pixels on the canvas. iOS Safari draws nothing on a canvas over
// ~16.7 M pixels, and a long receipt photo gets there quickly.
const MAX_PIXELS = 12_000_000
// Width the receipt is read at: receipt print is small, Tesseract reads
// it better larger.
const READ_WIDTH = 2000

const grayOf = (canvas) => {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return toGray(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
}

const scaledCopy = (source, maxSide) => {
  const s = Math.min(1, maxSide / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * s))
  canvas.height = Math.max(1, Math.round(source.height * s))
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

const putGray = (canvas, gray) => {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const image = ctx.createImageData(canvas.width, canvas.height)
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    image.data[j] = image.data[j + 1] = image.data[j + 2] = gray[i]
    image.data[j + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
}

// Straighten the photo and make the text black on white (see
// lib/receiptImage.js). Returns the clean image and the plain grey photo.
async function prepareImage(file) {
  // createImageBitmap applies the EXIF rotation of phone photos.
  const bitmap = await createImageBitmap(file)
  const small = scaledCopy(bitmap, 1200)
  const skew = estimateSkew(grayOf(small), small.width, small.height)

  const t = (skew * Math.PI) / 180
  const rotW = bitmap.width * Math.abs(Math.cos(t)) + bitmap.height * Math.abs(Math.sin(t))
  const rotH = bitmap.width * Math.abs(Math.sin(t)) + bitmap.height * Math.abs(Math.cos(t))
  const scale = Math.min(2.5, READ_WIDTH / rotW, Math.sqrt(MAX_PIXELS / (rotW * rotH)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(rotW * scale)
  canvas.height = Math.round(rotH * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(-t)
  ctx.scale(scale, scale)
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  const { width, height } = canvas

  const gray = grayOf(canvas)
  const plain = plainImage(bitmap)
  bitmap.close?.()
  // What is not paper (table, cable, hand) is made white. On a crumpled,
  // shaded receipt that can wipe out print too, so a version without it is
  // made when the first readings find little.
  const paper = paperMask(gray, width, height)
  return {
    clean: cleanImage(gray, width, height, paper),
    plain,
    unmasked: () => cleanImage(gray, width, height, null),
  }
}

// Text black on white, lines pulled straight, cropped to the text and
// scaled so lines are ~50 px apart: Tesseract reads small receipt print
// much better larger.
function cleanImage(gray, width, height, paper) {
  const ink = paper ? inkMask(gray, width, height, paper) : inkMask(gray, width, height, new Uint8Array(width * height).fill(1))
  const clean = binarize(gray, width, height)
  if (paper) for (let i = 0; i < clean.length; i++) if (!paper[i]) clean[i] = 255
  const full = document.createElement('canvas')
  full.width = width
  full.height = height
  putGray(full, dewarp(clean, ink, width, height))

  const box = paper ? textBox(ink, width, height) : { x0: 0, y0: 0, x1: width, y1: height }
  const pitch = linePitch(ink, width, height)
  const boxW = box.x1 - box.x0
  const boxH = box.y1 - box.y0
  const zoom = Math.min(2.5, Math.max(1, 50 / pitch), Math.sqrt(MAX_PIXELS / (boxW * boxH)))
  const out = document.createElement('canvas')
  out.width = Math.round(boxW * zoom)
  out.height = Math.round(boxH * zoom)
  const ctx = out.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(full, box.x0, box.y0, boxW, boxH, 0, 0, out.width, out.height)
  return out
}

// The photo as it is, larger and grey: reads some clear photos better
// than the cleaned image.
function plainImage(bitmap) {
  const widthScale = Math.min(2.5, Math.max(1, 1800 / bitmap.width))
  const scale = Math.min(widthScale, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.filter = 'grayscale(1) contrast(1.4)'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas
}

// A reading whose prices add up to the printed total wins; then the
// reading with the most products with a price.
const readingScore = (text) => {
  const { items, ok } = checkReceipt(text)
  // A guessed amount makes the total match by construction: less proof.
  const proof = ok ? (items.some((item) => item.guessed) ? 500 : 1000) : 0
  return proof + items.filter((item) => item.paid > 0).length
}
const MATCHES_TOTAL = 1000

// messages: { reading(percent), loading } in the language of the page.
export async function readReceipt(file, onProgress, messages) {
  // Loaded only when someone reads a receipt: tesseract.js and its Dutch
  // language data are several MB.
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker('nld', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress(messages.reading(Math.round(m.progress * 100)))
      else if (m.status) onProgress(messages.loading)
    },
  })
  try {
    const { clean, plain, unmasked } = await prepareImage(file)
    // Single column of text with lines of different sizes fits receipts.
    // The clean and the plain image are both read: neither is better for
    // every photo. When both find almost nothing, try the clean image
    // without the paper mask, then automatic layout. Those also run when
    // no reading adds up to the printed total yet.
    const tries = [
      () => [clean, PSM.SINGLE_COLUMN],
      () => [plain, PSM.SINGLE_COLUMN],
      () => [unmasked(), PSM.SINGLE_COLUMN],
      () => [clean, PSM.AUTO],
    ]
    let best = { text: '', score: -1 }
    const texts = []
    for (const [i, next] of tries.entries()) {
      if (best.score >= MATCHES_TOTAL) break
      if (i >= 2 && best.score >= 3 && checkReceipt(best.text).total == null) break
      const [image, mode] = next()
      await worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' })
      const { data } = await worker.recognize(image)
      const score = readingScore(data.text)
      if (score > best.score) best = { text: data.text, score }
      texts.push(data.text)
    }
    // The shop name can be in a reading that lost the products (the logo
    // is often cut off in the cropped image).
    return { text: best.text, texts, shop: detectShop(best.text) ?? texts.map(detectShop).find(Boolean) ?? null }
  } finally {
    await worker.terminate()
  }
}

// One request for many receipt lines. Only the names are sent: amounts
// paid stay in the browser. `source` ("bon" or "route") and `part` (batch
// number, 0 first) only feed the API's daily usage counts.
export async function matchNames(names, { source = 'bon', part = 0 } = {}) {
  const response = await fetch(`${API_BASE}/receipt/match`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: names.map((name) => ({ name })), source, part }),
  })
  // The page shows the message for the status in its own language.
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
  return (await response.json()).data ?? []
}
