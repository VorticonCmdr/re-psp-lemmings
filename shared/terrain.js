// Coordinates in a PAW and AllLevels.txt are raster pixels, measured from
// the upper left. Keep the whole PAW even when the STE preview is cropped.
export function decodeTerrain(bytes, level, withColor = false) {
  const tileSize = 10240
  if (!bytes.length || bytes.length % tileSize) throw Error('Incomplete PAW terrain')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const word = (i) => view.getUint16(i, true)
  let width = level.width,
    height = level.height
  for (let i = 0; i < bytes.length; i += tileSize) {
    width = Math.max(width, (word(i) + 1) * 64)
    height = Math.max(height, (word(i + 2) + 1) * 64)
  }
  const stride = Math.ceil(width / 32)
  const mask = new Uint32Array(stride * height)
  const rgba = withColor ? new Uint8ClampedArray(width * height * 4) : null
  for (let p = 0; p < bytes.length; p += tileSize) {
    const left = word(p) * 64,
      top = word(p + 2) * 64
    for (let i = 0; i < 4096; i++) {
      const v = word(p + 4 + i * 2)
      if (!(v & 0x8000)) continue
      const x = left + (i & 63),
        y = top + (i >> 6)
      mask[y * stride + (x >> 5)] |= 1 << (x & 31)
      if (!rgba) continue
      const j = (y * width + x) * 4
      rgba[j] = Math.floor(((v & 31) * 255) / 31)
      rgba[j + 1] = Math.floor((((v >> 5) & 31) * 255) / 31)
      rgba[j + 2] = Math.floor((((v >> 10) & 31) * 255) / 31)
      rgba[j + 3] = 255
    }
  }
  return {
    code: level.code,
    width,
    height,
    stride,
    mask,
    rgba,
    regions: level.materials,
    entrances: level.points
      .filter(([k]) => k === 'EntrancePoint')
      .map(([, v]) =>
        v
          .match(/-?\d+(?:\.\d+)?/g)
          .slice(0, 2)
          .map(Number),
      ),
  }
}

export function solidAt(map, x, y) {
  return (
    x >= 0 &&
    y >= 0 &&
    x < map.width &&
    y < map.height &&
    !!(map.mask[y * map.stride + (x >> 5)] & (1 << (x & 31)))
  )
}

// The material lookup uses the first matching rectangle, inclusive at
// both ends. Preserve the inverted rectangle in tri023 as an empty range.
export function materialAt(map, x, y) {
  for (const [type, l, t, r, b] of map.regions) if (x >= l && x <= r && y >= t && y <= b) return type
  return 0
}

export function surface(map, x, y, belowOnly = false) {
  x = Math.max(0, Math.min(map.width - 1, Math.round(x)))
  y = Math.max(0, Math.min(map.height - 1, Math.round(y)))
  for (let d = 0; d < map.height; d++) {
    const down = y + d
    if (solidAt(map, x, down) && !solidAt(map, x, down - 1)) return [x, down]
    const up = y - d
    if (!belowOnly && solidAt(map, x, up) && !solidAt(map, x, up - 1)) return [x, up]
  }
  return [x, y]
}
