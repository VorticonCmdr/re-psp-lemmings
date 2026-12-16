import { archive, cursor } from './images.js'
import { records } from './records.js'
import { scenes } from './scenes.js'

// Only follow graph sets whose mesh descriptor points to a 3D hierarchy.
// The paper libraries use the same descriptor class but a different payload.
export function worlds(file, resolve, only) {
  const rows = records(file),
    data = file.read()
  const roots = rows.filter(
    (r) =>
      r.type === 'XMeshDescriptor' && (!only || r.name === only) && rows[r.refs[1]].type === 'XInteriorNode',
  )
  if (!roots.length) return []
  const { strings } = archive(data)
  const animations = scenes(file)
  const bytes = (id) => data.subarray(rows[id].at, rows[id].at + rows[id].size)
  const floats = (b, at, n) => Array.from({ length: n }, (_, i) => b.readFloatLE(at + 4 * i))
  function transform(id) {
    const b = bytes(id),
      type = rows[id].type
    if (type === 'XMatrix') return { id, type, matrix: floats(b, 7, 12) }
    const joint = type === 'XJointTransform'
    if (!joint && type !== 'XTransform') throw Error('Unknown transform ' + type)
    const start = joint ? 31 : 7
    return {
      id,
      type,
      orientation: joint ? floats(b, 19, 3) : undefined,
      position: floats(b, start, 3),
      rotation: floats(b, start + 12, 3),
      scale: floats(b, start + 24, 3),
      matrix: floats(b, start + 40, 12),
    }
  }
  function surface(shader) {
    const r = cursor(bytes(shader), 7)
    for (let i = r.next(); i > 0; i--) r.next()
    const states = Array.from({ length: r.next() }, () => r.next())
    const state = (type) => states.find((id) => rows[id].type === type)
    const blend = state('XBlendModeGL'),
      z = state('XZBufferWriteEnable')
    return {
      states,
      blend: blend ? [bytes(blend).readUInt32LE(7), bytes(blend).readUInt32LE(11)] : null,
      depthWrite: !z || !!bytes(z)[7],
      alphaTest: !!state('XAlphaTest'),
    }
  }
  return roots.map(({ name, refs: [graph, root], id: descriptor }) => {
    const links = rows[graph].links
    const nodes = []
    function visit(id, parent, path) {
      if (nodes.some((n) => n.id === id)) throw Error('Repeated node ' + file.name + ' ' + id)
      const type = rows[id].type,
        b = bytes(id)
      const r = cursor(b, 7)
      const node = { id, type, parent }
      nodes.push(node)
      if (type === 'XShape' || type === 'XSkinShape') {
        if (type === 'XSkinShape') node.bones = Array.from({ length: r.next() }, () => r.next())
        r.offset += 4
        const shader = r.next(),
          geometry = r.next()
        const asset = resolve(geometry)
        if (!asset) throw Error('Missing model ' + file.name + ' ' + geometry)
        Object.assign(node, {
          asset: asset.id,
          variant: asset.variant,
          shader,
          geometry,
          name: asset.material.name,
          ...surface(shader),
        })
      } else if (type === 'XBone') {
        node.inverseBind = floats(b, 7, 16)
        node.name = strings[cursor(b, 157).next()]
      } else {
        if (type === 'XBinModifier') r.offset += 2
        if (type !== 'XInteriorNode') {
          const tr = r.next()
          if (type === 'XSkin') node.skeleton = tr
          else if (tr) node.transform = transform(tr)
        }
        node.children = Array.from({ length: r.next() }, () => r.next())
        if (node.skeleton) node.children.unshift(node.skeleton)
        r.offset += 20
        node.name = strings[r.next()]
        if (r.offset !== b.length || node.name == null)
          throw Error('Invalid graph node ' + file.name + ' ' + id)
      }
      node.path = parent ? [...path, node.name].join('|') : ''
      for (const child of node.children ?? []) visit(child, id, parent ? [...path, node.name] : [])
    }
    visit(root, null, [])
    const clips = animations
      .filter((a) => links.some((l) => l.id === a.libraryId))
      .map(({ library, name, duration, tracks }) => ({
        library,
        name,
        duration,
        tracks: tracks.map((t) => {
          const matches = nodes.filter((n) => n.path.endsWith('|' + t.target))
          const target = nodes.find((n) => n.path === t.target) ?? (matches.length === 1 ? matches[0] : null)
          if (!target) throw Error('Missing track target ' + t.target)
          return { ...t, node: target.id }
        }),
      }))
    return { name, descriptor, graph, root, source: nodes[0].name, nodes, clips }
  })
}
