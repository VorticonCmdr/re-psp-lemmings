import { archive, cursor } from './images.js'

// XPaperClipLibrary references a shader, texture rectangles, nodes and clips.
// Non-tagged records occur between the node/clip and shader/texture sections.
function array(r, get) {
  return Array.from({ length: r.next() }, get)
}
function node(b, s) {
  const r = cursor(b, 7)
  const name = s[r.next()],
    tile = r.next()
  function float() {
    r.offset += 4
    return b.readFloatLE(r.offset - 4)
  }
  const points = array(r, () => [float(), float(), float()])
  const uv = array(r, () => [float(), float()])
  return { name, tile, points, uv }
}
function motion(b, s) {
  const r = cursor(b, 7),
    name = s[r.next()]
  function int() {
    r.offset += 4
    return b.readUInt32LE(r.offset - 4)
  }
  const frames = int(),
    flags = array(r, int)
  const offsets = array(r, int)
  const stride = int()
  const order = array(r, () => b[r.offset++])
  const length = r.next()
  if (length !== 8 * order.length + (frames - 1) * stride) throw Error('Frame size mismatch')
  const values = Array.from({ length }, (_, i) => b.readInt16LE(r.offset + i * 2))
  return { name, frames, flags, offsets, stride, order, values }
}
export function clips(file) {
  const { strings: s, chunks: c, types, base } = archive(file.read())
  const prefix = types.indexOf('XPaperNode')
  if (prefix < 0) return []
  const result = []
  for (let id = types.indexOf('XPaperClipLibrary'); types[id] === 'XPaperClipLibrary'; id++) {
    const b = c[id - prefix],
      r = cursor(b, 8)
    const shader = c[r.next() - base]
    const map = c[cursor(shader, 8).next() - base]
    const texture = cursor(map, 27).next()
    r.offset += 20
    const fps = Math.round(1 / b.readFloatLE(r.offset))
    r.offset += 4
    const tiles = array(r, () =>
      Array.from({ length: 4 }, () => {
        r.offset += 4
        return b.readFloatLE(r.offset - 4)
      }),
    )
    const nodes = array(r, () => node(c[r.next() - prefix - 1], s))
    const tracks = array(r, () => c[r.next() - prefix - 1])
    r.offset += 20
    const source = s[r.next()]
    for (const raw of tracks) {
      const clip = motion(raw, s)
      result.push({ raw, texture, source, clip, nodes, tiles, fps })
    }
  }
  return result
}
