import { archive, cursor } from './images.js'

// XAnimClipLibrary objects precede the tagged CTNR records. The target
// table belongs to the library, and tracks address it by zero-based index.
export function scenes(file, spans = []) {
  const b = file.read()
  const { types, strings, chunks } = archive(b)
  const count = types.filter((t) => t === 'XAnimClipLibrary').length
  if (!count) return []
  const i = b.indexOf('STRS')
  const begin = i + 12 + 4 * b.readUInt32LE(i + 4) + b.readUInt32LE(i + 8)
  const end = chunks[0].byteOffset - b.byteOffset
  const r = cursor(b, begin)
  function integer() {
    r.offset += 4
    return b.readUInt32LE(r.offset - 4)
  }
  function float() {
    r.offset += 4
    return b.readFloatLE(r.offset - 4)
  }
  const result = []
  for (let j = 0; j < count; j++) {
    const at = r.offset
    const library = strings[r.next()]
    const targets = Array.from({ length: integer() }, () => {
      const attribute = integer()
      return {
        attribute: attribute & 255,
        channel: attribute >>> 24,
        target: strings[r.next()],
        code: attribute,
      }
    })
    const total = integer()
    for (let k = 0; k < total; k++) {
      const offset = r.offset
      const duration = float(),
        name = strings[r.next()]
      const tracks = Array.from({ length: integer() }, () => {
        const mode = integer(),
          id = b.readUInt16LE(r.offset)
        r.offset += 10
        const keys = Array.from({ length: integer() }, () => [
          float(),
          float(),
          float(),
          float(),
          float(),
          float(),
        ])
        if (!targets[id] || keys.some((row) => !row.every(Number.isFinite)))
          throw Error('Invalid scene track in ' + file.name + ' ' + id)
        return { ...targets[id], mode, id, keys }
      })
      result.push({
        libraryId: j + 1,
        library,
        name,
        duration,
        tracks,
        offset,
        raw: b.subarray(offset, r.offset),
      })
    }
    spans.push({ at, end: r.offset, name: library })
  }
  if (r.offset !== end) throw Error('Incomplete scene library in ' + file.name)
  return result
}

// Multi-page font UVs address the flipped, display-oriented atlas.
// Other XTexFont records subdivide a texture into sprite rectangles.
export function regions(file) {
  const { types, chunks, base } = archive(file.read())
  const pages = new Map()
  for (let i = 0; i < chunks.length; i++) {
    const type = types[i + base - 1],
      font = type === 'XMultiTexFontPage'
    if (!font && type !== 'XTexFont') continue
    const b = chunks[i],
      r = cursor(b, 7)
    let map = font ? r.next() : null
    const codes = font
      ? Array.from({ length: r.next() }, () => {
          r.offset += 2
          return b.readUInt16LE(r.offset - 2)
        })
      : []
    function pairs() {
      const count = r.next(),
        start = r.offset
      r.offset += count * 8
      return { count, at: (j) => [b.readFloatLE(start + j * 8), b.readFloatLE(start + j * 8 + 4)] }
    }
    const positions = pairs(),
      sizes = pairs()
    if (!font) {
      r.next()
      map = r.next()
    }
    if (positions.count !== sizes.count || (font && positions.count !== codes.length))
      throw Error('Invalid region count')
    const texture = cursor(chunks[map - base], 27).next()
    const count = positions.count
    if (count <= 1) continue
    const boxes = []
    if (count <= 256)
      for (let j = 0; j < count; j++) {
        const [u, v] = positions.at(j),
          [w, h] = sizes.at(j)
        boxes.push({ u, v, w, h, code: codes[j] })
      }
    pages.set(texture, { font, count, boxes })
  }
  return pages
}
