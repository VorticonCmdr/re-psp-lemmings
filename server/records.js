import { archive, cursor } from './images.js'
import { scenes } from './scenes.js'

// CTNR tags omit whole classes of records. Walk the type table in
// serialization order, including records between two tagged sections.
export function records(file) {
  const b = file.read(),
    { types, chunks, strings } = archive(b)
  const start = b.indexOf('STRS')
  const begin = start + 12 + 4 * b.readUInt32LE(start + 4) + b.readUInt32LE(start + 8)
  const r = cursor(b, begin)
  const spans = []
  scenes(file, spans)
  let chunk = 0
  const offset = () => (chunks[chunk] ? chunks[chunk].byteOffset - b.byteOffset : b.length)
  const rows = [{ id: 0, type: 'Header and strings', at: 0, size: begin }]
  function graph() {
    const n = r.next()
    if (n < 0 || n > types.length) throw Error('Invalid graph size')
    return Array.from({ length: n }, () => {
      r.offset += 16
      const id = r.next(),
        name = strings[r.next()]
      if (!types[id - 1] || name == null) throw Error('Invalid graph link')
      return { id, name }
    })
  }
  for (let i = 0; i < types.length; i++) {
    const at = r.offset,
      type = types[i]
    let name,
      refs = [],
      links
    if (type === 'XAnimClipLibrary') {
      const span = spans.shift()
      name = span.name
      r.offset = span.end
    } else if (type === 'XGraphSet') {
      links = graph()
      name = links.map((x) => x.name).join(' · ')
    } else if (type.endsWith('Descriptor')) {
      name = strings[r.next()]
      r.next()
      if (type === 'XBitmapDescriptor') {
        refs.push(r.next())
        r.offset += 17
      } else if (type === 'XMeshDescriptor') {
        refs.push(r.next())
        r.offset += 8
        refs.push(r.next())
      } else if (type === 'XSpriteSetDescriptor') {
        refs.push(r.next(), r.next())
        r.offset += 13
      } else if (type === 'XCustomDescriptor') r.offset += 15
      else if (type === 'XTextDescriptor') {
        // Locate the following graph sets by checking every link and
        // requiring the final graph to end exactly at the first CTNR.
        const end = offset()
        for (let p = r.offset; p < end; p++) {
          r.offset = p
          try {
            for (let j = i + 1; types[j] === 'XGraphSet'; j++) graph()
            if (r.offset === end) {
              r.offset = p
              break
            }
          } catch {}
        }
      } else throw Error(type)
    } else {
      if (r.offset !== offset()) throw Error(file.name + ' ' + type + ' at ' + r.offset + ' vs ' + offset())
      chunk++
      if (type === 'XExpandedAnimInfo') r.offset += 11
      else if (type === 'XBundleStringTables') {
        r.offset += 7
        for (let j = 0; j < 4; j++) for (let n = r.next(); n > 0; n--) r.next()
        r.offset += 22
      } else if (type === 'XPaperClipLibrary') {
        r.offset += 8
        refs.push(r.next())
        r.offset += 24
        const tiles = r.next()
        r.offset += tiles * 16
        for (let j = 0; j < 2; j++) for (let n = r.next(); n > 0; n--) refs.push(r.next())
        r.offset += 20
        name = strings[r.next()]
      } else {
        if (type === 'XOglTextureMap') refs.push(cursor(b, at + 27).next())
        if (type === 'XTexFont') {
          const key = cursor(b, at + 7)
          for (let j = 0; j < 2; j++) {
            const count = key.next()
            key.offset += count * 8
          }
          key.next()
          refs.push(key.next())
        }
        if (type === 'XMultiTexFontPage') refs.push(cursor(b, at + 7).next())
        if (['XImage', 'XPaperClip', 'XPaperNode', 'XStringResourceDetails'].includes(type)) {
          const key = cursor(b, at + 7)
          name = strings[key.next()]
          if (type === 'XStringResourceDetails') name = strings[key.next()]
        }
        r.offset = offset()
      }
    }
    if (!refs.every((x) => types[x - 1]) || r.offset <= at)
      throw Error(file.name + ' ' + type + ' ' + at + ' ' + name + ' ' + refs)
    rows.push({ id: i + 1, type, at, size: r.offset - at, name, refs: refs.length ? refs : undefined, links })
  }
  if (chunk !== chunks.length || r.offset !== b.length) throw Error('Invalid record coverage in ' + file.name)
  return rows
}

// Keep the large record tables off the initial catalog response.
export function recordIndex(sources) {
  const parts = sources.map((f) => ({ name: f.name, offset: f.at || 0, rows: records(f) }))
  let base = 0
  for (const part of parts) {
    part.start = base
    base += part.rows.length
  }
  return {
    records: () => JSON.stringify(parts),
    record(index) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= base) throw Error('Unknown record')
      const i = parts.findLastIndex((p) => p.start <= index)
      const { at, size } = parts[i].rows[index - parts[i].start]
      return sources[i].read().subarray(at, at + size)
    },
  }
}
