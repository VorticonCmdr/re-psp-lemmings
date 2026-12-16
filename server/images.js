import sharp from 'sharp'

// MOIK string indices and object references use unsigned base-128 encoding.
export function cursor(data, offset) {
  return {
    offset,
    next() {
      let n = 0,
        shift = 0,
        b
      do {
        b = data.readUInt8(this.offset++)
        n |= (b & 127) << shift
        shift += 7
      } while (b & 128)
      return n
    },
  }
}
export function archive(data) {
  const start = data.indexOf('STRS')
  const count = data.readUInt32LE(start + 4),
    pool = start + 12 + count * 4
  const strings = Array.from({ length: count }, (_, i) => {
    const at = pool + data.readUInt32LE(start + 12 + 4 * i)
    return data.toString('utf8', at, data.indexOf(0, at))
  })
  const types = []
  for (let i = 64; data.toString('ascii', i, i + 4) === 'TYPE'; i += 64) {
    const type = data.toString('ascii', i + 32, data.indexOf(0, i + 32))
    for (let n = data.readUInt32LE(i + 8); n > 0; n--) types.push(type)
  }
  const chunks = []
  for (let i = data.indexOf('CTNR', pool + data.readUInt32LE(start + 8)); i >= 0; ) {
    const end = data.indexOf('CTNR', i + 4)
    chunks.push(data.subarray(i, end < 0 ? undefined : end))
    i = end
  }
  // Some records live in the header without a CTNR tag. Remaining IDs are one-based.
  const base = 1 + data.readUInt32LE(28) - chunks.length
  return { strings, chunks, base, types }
}
export function textures(file) {
  const { strings, chunks, types, base } = archive(file.read())
  const out = []
  for (let i = 0; i < chunks.length; i++) {
    if (types[i + base - 1] !== 'XImage') continue
    const b = chunks[i],
      r = cursor(b, 7)
    const source = strings[r.next()]
    const w = b.readUInt16LE(r.offset),
      h = b.readUInt16LE(r.offset + 2)
    r.offset += 22
    const length = r.next(),
      indices = b.subarray(r.offset, r.offset + length)
    r.offset += length
    const pal = chunks[r.next() - base]
    if (!pal || pal.length !== 1039 || length !== w * h) throw Error('Bad palette ' + file.name + ' ' + i)
    out.push({ w, h, source, id: i + base, indices, palette: pal.subarray(15), raw: b })
  }
  return out
}
export function textureImage({ w, h, indices, palette }, swizzle = false) {
  const pixels = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const offset = swizzle ? (y >> 3) * w * 8 + (x >> 4) * 128 + (y % 8) * 16 + (x % 16) : i
      pixels.writeUInt32LE(palette.readUInt32LE(indices[offset] * 4), 4 * i)
    }
  return rgba(pixels, w, h)
}

function rgba(pixels, width, height) {
  return sharp(pixels, { raw: { width, height, channels: 4 } })
}
function draw(pixels, index, value) {
  pixels[index] = ((value & 31) * 255) / 31
  pixels[index + 1] = (((value >> 5) & 31) * 255) / 31
  pixels[index + 2] = (((value >> 10) & 31) * 255) / 31
  pixels[index + 3] = value & 32768 ? 255 : 0
}
export function levelImage(data, width = 0) {
  let w = width,
    h = 0
  for (let p = 0; p < data.length; p += 10240) {
    w = Math.max(w, (1 + data.readUInt16LE(p)) * 64)
    h = Math.max(h, (1 + data.readUInt16LE(p + 2)) * 64)
  }

  const pixels = Buffer.alloc(w * h * 4)
  for (let p = 0; p < data.length; p += 10240) {
    const left = data.readUInt16LE(p) * 64,
      top = data.readUInt16LE(p + 2) * 64
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const i = y * 64 + x
        draw(pixels, ((top + y) * w + left + x) * 4, data.readUInt16LE(p + 4 + i * 2))
      }
  }
  return rgba(pixels, w, h)
}
export function miniature(data) {
  const w = data.readUInt32LE(8),
    h = data.readUInt32LE(12)
  const pixels = Buffer.alloc(w * h * 4)
  for (let i = 0; i < w * h; i++) draw(pixels, 4 * i, data.readUInt16LE(20 + 2 * i))
  return rgba(pixels, w, h)
}

// A shape owns the shader reference and the geometry reference. The one
// skinned flag has a bone list before the otherwise identical shape fields.
function bindings({ types, chunks, base, strings }) {
  const result = new Map()
  const record = (id) => chunks[id - base]
  for (let i = 0; i < chunks.length; i++) {
    const shapeId = i + base,
      type = types[shapeId - 1]
    if (type !== 'XShape' && type !== 'XSkinShape') continue
    const r = cursor(chunks[i], 7)
    if (type === 'XSkinShape') for (let n = r.next(); n > 0; n--) r.next()
    r.offset += 4
    const shader = r.next(),
      geometry = r.next()
    if (types[geometry - 1] !== 'XInterleavedGeoSet') continue
    if (types[shader - 1] !== 'XSimpleShader') throw Error('Missing mesh shader')
    r.offset += 25
    const name = strings[r.next()]
    const sr = cursor(record(shader), 7)
    const layers = sr.next()
    if (layers > 1) throw Error('Unexpected mesh layers')
    const map = layers ? sr.next() : null
    for (let n = sr.next(); n > 0; n--) sr.next()
    sr.offset += 4
    const shaderName = strings[sr.next()]
    const texture = map ? cursor(record(map), 27).next() : null
    if (map && (types[map - 1] !== 'XOglTextureMap' || types[texture - 1] !== 'XImage'))
      throw Error('Bad mesh texture')
    result.set(geometry, { shapeId, name, shader, shaderName, map, texture, skinned: type === 'XSkinShape' })
  }
  return result
}

export function meshes(file) {
  const bundle = archive(file.read())
  const { chunks, types, base } = bundle
  const materials = bindings(bundle)
  const out = []
  chunks.forEach((b, i) => {
    const id = i + base
    if (types[id - 1] !== 'XInterleavedGeoSet') return
    const count = b.readUInt32LE(31),
      r = cursor(b, 35)
    const length = r.next(),
      tail = r.offset + length
    const stride = b[tail + 20],
      pos = b[tail + 24],
      color = b[tail + 22],
      material = materials.get(id)
    if (!material || count * stride !== length || !!material.texture !== !!b[19])
      throw Error('Unknown geometry layout in ' + file.name + ' #' + id)
    const weights = material.skinned ? [] : undefined
    const vertices = [],
      colors = [],
      uv = []
    for (let j = 0; j < count; j++) {
      const at = r.offset + j * stride
      if (weights) weights.push(Array.from({ length: 5 }, (_, i) => b.readFloatLE(at + 4 * i)))
      vertices.push(
        [0, 1, 2].map((axis) =>
          b[7] === 1
            ? b.readFloatLE(at + pos + axis * 4)
            : (b.readInt16LE(at + pos + axis * 2) * b.readFloatLE(tail + 4 + axis * 4)) / 32767,
        ),
      )
      if (material.texture) {
        const p = at + b[tail + 21]
        uv.push([b.readFloatLE(p), b.readFloatLE(p + 4)])
      }
      if (b[15] === 3) {
        const v = b.readUInt16LE(at + color)
        colors.push([0, 4, 8, 12].map((shift) => ((v >> shift) & 15) * 17))
      } else if (b[15] === 1) colors.push([...b.subarray(at + color, at + color + 4)])
      else if (b[15] === 4) colors.push([255, 255, 255, 255])
      else throw Error('Unknown mesh color')
    }
    const triangles = []
    const strip = b[27] === 1
    if (!strip && b.readUInt32LE(tail + 29) * 3 !== count) throw Error('Unexpected triangle count')
    for (let n = 2; n < count; n += strip ? 1 : 3) {
      const ids = strip && n % 2 ? [n - 1, n - 2, n] : [n - 2, n - 1, n]
      const [a, c, d] = ids.map((idx) => vertices[idx].join())
      if (a !== c && a !== d && c !== d) triangles.push(ids)
    }
    out.push({ raw: b, id, vertices, triangles, material, colors, uv, strip, weights })
  })
  return out
}

export function meshView(m, image) {
  if (m.material.texture && !image) throw Error('Unresolved XImage ' + m.material.texture)
  return {
    details: {
      material: { ...m.material, image: image?.id, source: image?.source },
      keywords: [m.material.name, m.material.shaderName, image?.source].join(' '),
      primitive: m.strip ? 'Triangle strip' : 'Triangle list',
    },
    mesh: () =>
      JSON.stringify({ v: m.vertices, t: m.triangles, colors: m.colors, uv: m.uv, weights: m.weights }),
  }
}

// PSP tiles are 16 bytes wide and eight rows high. A direct RGBA tile
// therefore holds four pixels across, while indexed textures hold 16.
export function batteryImage(raw) {
  const pixels = Buffer.alloc(32 * 72 * 4)
  for (let y = 0; y < 72; y++)
    for (let x = 0; x < 32; x++) {
      const src = (y >> 3) * 256 + (x >> 2) * 32 + (y % 8) * 4 + (x % 4)
      pixels.writeUInt32LE(raw.readUInt32LE(src * 4), 4 * (x + y * 32))
    }
  return rgba(pixels, 32, 72)
}
