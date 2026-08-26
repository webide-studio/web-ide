// Regenerates every raster icon from the vector source of truth below.
// Zero-dependency: draws the glyph into an RGBA buffer (3x3 supersampling)
// and encodes PNG with node:zlib. Run via `npm run generate:icons`.
//
// Outputs (public/icons/):
//   pwa-192x192.png / pwa-512x512.png            purpose: any
//   pwa-maskable-192x192.png / pwa-maskable-512x512.png  purpose: maskable
//   apple-touch-icon.png                          180x180 for iOS
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public', 'icons')

// Source geometry mirrors public/icons/pwa-512x512.svg (viewBox 0 0 32 32).
const background = [11, 14, 19]
const foreground = [114, 167, 255]
const viewBox = 32
const diamonds = [
  [
    [13.1, 9.04],
    [17.74, 16],
    [13.1, 22.96],
    [8.46, 16],
  ],
  [
    [18.9, 9.04],
    [23.54, 16],
    [18.9, 22.96],
    [14.26, 16],
  ],
]

let crcTable
function crc32(buffer) {
  crcTable ??= Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c
  })
  let crc = -1
  for (const byte of buffer) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]
  return (crc ^ -1) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(size, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // color type: RGBA
  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0 // filter: none
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function inPolygon(x, y, points) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]
    const [xj, yj] = points[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Renders one icon. `glyphScale` enlarges the diamonds around the canvas
 * center for maskable icons so they fill circular crops while the glyph
 * stays well inside the 80% safe zone. */
function renderIcon(size, { glyphScale = 1 } = {}) {
  const polys = diamonds.map((points) =>
    points.map(([x, y]) => [viewBox / 2 + (x - viewBox / 2) * glyphScale, viewBox / 2 + (y - viewBox / 2) * glyphScale]),
  )
  const rgba = Buffer.alloc(size * size * 4)
  const samples = 3
  const pixelToViewBox = size / viewBox
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let coverage = 0
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const x = (px + (sx + 0.5) / samples) / pixelToViewBox
          const y = (py + (sy + 0.5) / samples) / pixelToViewBox
          if (polys.some((points) => inPolygon(x, y, points))) coverage += 1
        }
      }
      const alpha = coverage / (samples * samples)
      const offset = (py * size + px) * 4
      for (let channel = 0; channel < 3; channel += 1)
        rgba[offset + channel] = Math.round(background[channel] * (1 - alpha) + foreground[channel] * alpha)
      rgba[offset + 3] = 255
    }
  }
  return encodePng(size, rgba)
}

mkdirSync(outDir, { recursive: true })
const outputs = [
  ['pwa-192x192.png', 192, {}],
  ['pwa-512x512.png', 512, {}],
  ['pwa-maskable-192x192.png', 192, { glyphScale: 1.15 }],
  ['pwa-maskable-512x512.png', 512, { glyphScale: 1.15 }],
  ['apple-touch-icon.png', 180, {}],
]
for (const [name, size, options] of outputs) {
  writeFileSync(join(outDir, name), renderIcon(size, options))
  console.log(`generated ${name} (${size}x${size})`)
}
