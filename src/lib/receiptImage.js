// Image clean-up before OCR, on plain grey pixel arrays (no DOM, so it
// runs in tests). See receiptImage.test.js.
//
// Phone photos of receipts are tilted, and long receipts bend: the top
// and bottom can slope differently. Tesseract reads a line wrong as soon
// as the amount on the right sits half a line off its product. So:
//   1. estimateSkew: one angle for the whole receipt, rotated away first;
//   2. dewarp: follow each text line across the receipt and pull it
//      straight (bends and creases);
//   3. binarize: black text on white, with a local threshold, because a
//      photo is lighter in one corner than in another.

/** Grey values (0-255) from RGBA pixels. */
export function toGray(rgba, width, height) {
  const gray = new Uint8ClampedArray(width * height)
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    gray[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8
  }
  return gray
}

/** Mean over a (2r+1) square around each pixel, from an integral image. */
export function boxBlur(gray, width, height, r) {
  const w1 = width + 1
  const sum = new Float64Array(w1 * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x]
      sum[(y + 1) * w1 + x + 1] = sum[y * w1 + x + 1] + row
    }
  }
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r)
    const y1 = Math.min(height, y + r + 1)
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(width, x + r + 1)
      const s = sum[y1 * w1 + x1] - sum[y0 * w1 + x1] - sum[y1 * w1 + x0] + sum[y0 * w1 + x0]
      out[y * width + x] = s / ((x1 - x0) * (y1 - y0))
    }
  }
  return out
}

/**
 * Ink on paper: pixels clearly darker than their surroundings, where the
 * surroundings are light. A dark table or a cable next to the receipt is
 * not counted, so it does not decide the angle.
 */
export function paperMask(gray, width, height) {
  // Judged over a wide area so dense text still counts as paper. When the
  // photo has no dark background, everything is paper.
  const wide = boxBlur(gray, width, height, Math.max(8, Math.round(width / 15)))
  const sorted = Float32Array.from(wide).sort()
  const lo = sorted[Math.floor(sorted.length * 0.05)]
  const hi = sorted[Math.floor(sorted.length * 0.95)]
  // Closer to the dark end: a block of dense print is darker than bare
  // paper but far lighter than a table or a cable.
  const paper = hi - lo < 40 ? -1 : lo + (hi - lo) * 0.35
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i++) mask[i] = wide[i] > paper ? 1 : 0
  return fillHoles(mask, width, height)
}

/**
 * Background (table, cable, hand) reaches the edge of the photo. A dark
 * patch with paper all around is a shadow or a crease on the receipt, so
 * it counts as paper: else its print would be wiped out.
 */
export function fillHoles(mask, width, height) {
  const outside = new Uint8Array(width * height)
  const stack = []
  const push = (i) => {
    if (!mask[i] && !outside[i]) {
      outside[i] = 1
      stack.push(i)
    }
  }
  for (let x = 0; x < width; x++) {
    push(x)
    push((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    push(y * width)
    push(y * width + width - 1)
  }
  while (stack.length) {
    const i = stack.pop()
    const x = i % width
    if (x > 0) push(i - 1)
    if (x < width - 1) push(i + 1)
    if (i >= width) push(i - width)
    if (i < width * (height - 1)) push(i + width)
  }
  const out = new Uint8Array(width * height)
  for (let i = 0; i < out.length; i++) out[i] = outside[i] ? 0 : 1
  return out
}

export function inkMask(gray, width, height, paper = paperMask(gray, width, height)) {
  const blur = boxBlur(gray, width, height, Math.max(3, Math.round(width / 100)))
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i++) mask[i] = gray[i] < blur[i] - 30 && paper[i] ? 1 : 0
  return mask
}

/**
 * The part of the image with the receipt's text: columns and rows with a
 * fair share of ink, so a table edge or a hand at the side is left out.
 * { x0, y0, x1, y1 } with a small margin.
 */
export function textBox(mask, width, height) {
  const cols = new Float64Array(width)
  const rows = new Float64Array(height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = mask[y * width + x]
      cols[x] += v
      rows[y] += v
    }
  }
  const span = (counts, size, window) => {
    // Smoothed counts; keep the longest run above a tenth of the peak.
    const sm = new Float64Array(size)
    let acc = 0
    for (let i = 0; i < size + window; i++) {
      if (i < size) acc += counts[i]
      if (i - 2 * window - 1 >= 0) acc -= counts[i - 2 * window - 1]
      const c = i - window
      if (c >= 0 && c < size) sm[c] = acc
    }
    const peak = Math.max(...sm)
    let best = [0, size]
    let bestLen = 0
    let start = -1
    for (let i = 0; i <= size; i++) {
      const on = i < size && sm[i] > peak * 0.1
      if (on && start < 0) start = i
      if (!on && start >= 0) {
        if (i - start > bestLen) {
          bestLen = i - start
          best = [start, i]
        }
        start = -1
      }
    }
    const margin = Math.round(size * 0.02)
    return [Math.max(0, best[0] - margin), Math.min(size, best[1] + margin)]
  }
  const [x0, x1] = span(cols, width, Math.round(width / 50))
  const [y0, y1] = span(rows, height, Math.round(height / 30))
  return { x0, y0, x1, y1 }
}

export function inkPoints(gray, width, height) {
  const mask = inkMask(gray, width, height)
  const xs = []
  const ys = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) {
        xs.push(x)
        ys.push(y)
      }
    }
  }
  return { xs, ys }
}

/**
 * The angle (degrees) that lines the points up in rows best: rotated by
 * it, the row histogram has the sharpest peaks. Null with too few points.
 */
export function bestAngle(xs, ys, cx, lo, hi, from = 0, to = xs.length) {
  if (to - from < 300) return null
  const score = (deg) => {
    const t = (deg * Math.PI) / 180
    const sin = Math.sin(t)
    const cos = Math.cos(t)
    const rows = new Map()
    for (let i = from; i < to; i++) {
      const r = Math.round(-(xs[i] - cx) * sin + ys[i] * cos)
      rows.set(r, (rows.get(r) ?? 0) + 1)
    }
    let s = 0
    for (const n of rows.values()) s += n * n
    return s
  }
  const search = (start, end, step) => {
    let best = start
    let bestScore = -1
    for (let d = start; d <= end + 1e-9; d += step) {
      const s = score(d)
      if (s > bestScore) {
        bestScore = s
        best = d
      }
    }
    return best
  }
  const coarse = search(lo, hi, 1)
  return Math.round(search(coarse - 1, coarse + 1, 0.1) * 10) / 10
}

/** Tilt of the whole receipt in degrees (0 when unclear). */
export function estimateSkew(gray, width, height) {
  const { xs, ys } = inkPoints(gray, width, height)
  return bestAngle(xs, ys, width / 2, -25, 25) ?? 0
}

/** Distance between text lines in pixels, from the rows of ink. */
export function linePitch(mask, width, height) {
  const rows = new Float64Array(height)
  for (let y = 0; y < height; y++) {
    let n = 0
    for (let x = 0; x < width; x++) n += mask[y * width + x]
    rows[y] = n
  }
  const mean = rows.reduce((a, b) => a + b, 0) / height
  for (let y = 0; y < height; y++) rows[y] -= mean
  const ac = (k) => {
    let s = 0
    for (let y = 0; y + k < height; y++) s += rows[y] * rows[y + k]
    return s
  }
  const maxK = Math.min(150, Math.floor(height / 3))
  const values = []
  for (let k = 1; k <= maxK; k++) values.push(ac(k))
  // First peak after the first dip: the dip skips the height of one line.
  let k = 1
  while (k < values.length - 1 && !(values[k] < values[k - 1] && values[k] <= values[k + 1])) k++
  let best = k
  for (let j = k; j < values.length; j++) if (values[j] > values[best]) best = j
  return best + 1
}

/**
 * Follow the text lines across the receipt and pull them straight. A bent
 * or creased receipt is not one angle: here the left half can be flat
 * while the right half climbs. Per band of a few lines, the receipt is cut
 * into narrow strips; walking out from the densest strip, each strip is
 * shifted up or down to line up with the strips before it, within a third
 * of a line of where the slope so far predicts. Shifts are then smoothed
 * between bands and applied to every pixel.
 *
 * gray: the image to move (0-255); mask: its ink (1) from inkMask.
 */
export function dewarp(gray, mask, width, height) {
  const pitch = linePitch(mask, width, height)
  const SW = 40
  const strips = Math.floor(width / SW)
  if (strips < 3 || pitch < 6) return gray
  const bandHeight = pitch * 6
  const step = pitch * 3
  const search = Math.max(3, Math.floor(pitch / 3))
  const maxSlope = SW * 0.08 // about 4.5 degrees per strip
  const centers = []
  const offsets = []
  for (let y0 = 0; y0 < height - bandHeight / 2; y0 += step) {
    const y1 = Math.min(height, y0 + bandHeight)
    const len = y1 - y0
    const prof = []
    const mass = []
    for (let j = 0; j < strips; j++) {
      const p = new Float32Array(len)
      let m = 0
      for (let y = y0; y < y1; y++) {
        let n = 0
        const row = y * width + j * SW
        for (let x = 0; x < SW; x++) n += mask[row + x]
        p[y - y0] = n
        m += n
      }
      prof.push(p)
      mass.push(m)
    }
    if (Math.max(...mass) < 50) continue
    let ref = 0
    let refMass = -1
    for (let j = 0; j < strips; j++) {
      let m = 0
      for (let d = -2; d <= 2; d++) m += mass[j + d] ?? 0
      if (m > refMass) {
        refMass = m
        ref = j
      }
    }
    const off = new Float32Array(strips)
    for (const dir of [1, -1]) {
      const template = Float32Array.from(prof[ref])
      const hist = [[ref, 0]]
      for (let j = ref + dir; j >= 0 && j < strips; j += dir) {
        const [jb, ob] = hist[hist.length - 1]
        let slope = 0
        if (hist.length >= 2) {
          const [ja, oa] = hist[hist.length - 2]
          slope = (ob - oa) / (jb - ja)
        }
        slope = Math.max(-maxSlope, Math.min(maxSlope, slope))
        const pred = ob + slope * Math.min(Math.abs(j - jb), 6)
        if (mass[j] < 30) {
          off[j] = pred
          continue
        }
        const p = prof[j]
        let bestShift = Math.round(pred)
        let bestScore = -1
        for (let sft = Math.round(pred) - search; sft <= Math.round(pred) + search; sft++) {
          let sc = 0
          for (let t = 0; t < len; t++) {
            const u = t + sft
            if (u >= 0 && u < len) sc += template[t] * p[u]
          }
          if (sc > bestScore) {
            bestScore = sc
            bestShift = sft
          }
        }
        off[j] = bestShift
        hist.push([j, bestShift])
        for (let t = 0; t < len; t++) {
          const u = t + bestShift
          template[t] = 0.7 * template[t] + 0.3 * (u >= 0 && u < len ? p[u] : 0)
        }
      }
    }
    centers.push((y0 + y1) / 2)
    offsets.push(off)
  }
  if (centers.length === 0) return gray
  // Median of three neighbouring bands per strip: one bad band does not
  // tear the image.
  const smooth = offsets.map((_, i) => {
    const out = new Float32Array(strips)
    for (let j = 0; j < strips; j++) {
      const w = offsets.slice(Math.max(0, i - 1), i + 2).map((o) => o[j]).sort((a, b) => a - b)
      out[j] = w[Math.floor(w.length / 2)]
    }
    return out
  })
  // Offset per band for every x (linear between strip centres).
  const perX = smooth.map((o) => {
    const row = new Float32Array(width)
    for (let x = 0; x < width; x++) {
      const f = x / SW - 0.5
      const j = Math.max(0, Math.min(strips - 2, Math.floor(f)))
      const tt = Math.max(0, Math.min(1, f - j))
      row[x] = o[j] * (1 - tt) + o[j + 1] * tt
    }
    return row
  })
  const out = new Uint8ClampedArray(width * height)
  let band = 0
  for (let y = 0; y < height; y++) {
    while (band < centers.length - 2 && y > centers[band + 1]) band++
    const c0 = centers[band]
    const c1 = centers[Math.min(band + 1, centers.length - 1)]
    const tt = c1 > c0 ? Math.max(0, Math.min(1, (y - c0) / (c1 - c0))) : 0
    const a = perX[band]
    const b = perX[Math.min(band + 1, perX.length - 1)]
    for (let x = 0; x < width; x++) {
      const sy = Math.round(y + a[x] * (1 - tt) + b[x] * tt)
      out[y * width + x] = sy >= 0 && sy < height ? gray[sy * width + x] : 255
    }
  }
  return out
}

/** Black (0) where a pixel is darker than its surroundings, else white. */
export function binarize(gray, width, height, r = Math.round(width / 80), c = 15) {
  const blur = boxBlur(gray, width, height, r)
  const out = new Uint8ClampedArray(width * height)
  for (let i = 0; i < out.length; i++) out[i] = gray[i] < blur[i] - c ? 0 : 255
  return out
}
