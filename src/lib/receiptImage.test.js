// Run: node --test src/lib/*.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { binarize, dewarp, estimateSkew, fillHoles, inkMask } from './receiptImage.js'

// White page with dark "text" rows (dashes) at `deg` degrees: positive
// when the right end sits lower (estimateSkew returns the same sign).
function page(width, height, deg) {
  const gray = new Uint8ClampedArray(width * height).fill(235)
  const t = (deg * Math.PI) / 180
  for (let row = 40; row < height - 40; row += 24) {
    for (let x = 30; x < width - 30; x++) {
      if (x % 14 > 9) continue // gaps between "letters"
      for (let dy = 0; dy < 5; dy++) {
        const y = Math.round(row + dy + (x - width / 2) * Math.tan(t))
        if (y >= 0 && y < height) gray[y * width + x] = 40
      }
    }
  }
  return gray
}

test('estimateSkew finds the tilt of the text rows', () => {
  for (const deg of [-12, -3, 0, 4.5, 18]) {
    const angle = estimateSkew(page(500, 700, deg), 500, 700)
    assert.ok(Math.abs(angle - deg) <= 0.5, `want ${deg}, got ${angle}`)
  }
})

test('dewarp straightens text rows that climb on the right half only', () => {
  const w = 600
  const h = 500
  const gray = new Uint8ClampedArray(w * h).fill(235)
  // Rows every 30 px; right of x=300 they climb 5 degrees (a crease).
  const yAt = (row, x) => Math.round(row - (x > 300 ? (x - 300) * Math.tan((5 * Math.PI) / 180) : 0))
  for (let row = 60; row < h - 40; row += 30) {
    for (let x = 20; x < w - 20; x++) {
      if (x % 14 > 9) continue
      for (let dy = 0; dy < 6; dy++) {
        const y = yAt(row, x) + dy
        if (y >= 0 && y < h) gray[y * w + x] = 30
      }
    }
  }
  const out = dewarp(gray, inkMask(gray, w, h), w, h)
  // After dewarping, the ink at x=560 sits in the same rows as at x=100.
  const inkRows = (img, x) => {
    const rows = []
    for (let y = 0; y < h; y++) if (img[y * w + x] < 128 || img[y * w + x + 1] < 128 || img[y * w + x + 2] < 128) rows.push(y)
    return new Set(rows)
  }
  const left = inkRows(out, 100)
  const right = [...inkRows(out, 560)]
  const shared = right.filter((y) => left.has(y) || left.has(y - 1) || left.has(y + 1)).length
  assert.ok(shared / right.length > 0.8, `only ${shared} of ${right.length} rows line up`)
})

test('binarize turns ink black and a lighting gradient white', () => {
  const w = 200
  const h = 50
  const gray = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gray[y * w + x] = 120 + x / 2 // shading
  for (let x = 90; x < 110; x++) gray[25 * w + x] = 30 // a stroke
  const out = binarize(gray, w, h, 8, 15)
  assert.equal(out[25 * w + 100], 0)
  assert.equal(out[5 * w + 10], 255)
  assert.equal(out[5 * w + 190], 255)
})

test('fillHoles keeps a dark patch inside the paper, drops background at the edge', () => {
  const w = 7
  const h = 5
  // 0 = not paper. Column 0 is background along the edge; (3,2) is a shadow.
  const rows = ['0111111', '0111111', '0110111', '0111111', '0111111']
  const mask = Uint8Array.from(rows.join(''), (c) => Number(c))
  const out = fillHoles(mask, w, h)
  assert.equal(out[2 * w + 3], 1)
  assert.equal(out[2 * w + 0], 0)
})
