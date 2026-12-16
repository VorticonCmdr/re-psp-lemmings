import { Euler, Matrix4, Vector3, Quaternion, Object3D, Box3 } from 'three'

// Interpret each row as two Maya tangent vectors, time and value. Fall
// back to the secant for vertical handles. For a repeated time, choose
// the later key so a looping effect jumps to its new starting point.
export function sample(keys, time) {
  if (time <= keys[0][4]) return keys[0][5]
  const end = keys.length - 1
  if (time >= keys[end][4]) return keys[end][5]
  let l = 0,
    r = end
  while (l + 1 < r) {
    const mid = (l + r) >> 1
    if (keys[mid][4] <= time) l = mid
    else r = mid
  }
  const a = keys[l],
    b = keys[r],
    span = b[4] - a[4],
    u = (time - a[4]) / span
  const delta = b[5] - a[5]
  const start = a[2] ? (span * a[3]) / a[2] : delta,
    finish = b[0] ? (span * b[1]) / b[0] : delta
  return a[5] + u * (start + u * (3 * delta - 2 * start - finish + u * (start + finish - 2 * delta)))
}

function matrix([a, b, c, d, e, f, g, h, i, x, y, z]) {
  return new Matrix4().set(a, d, g, x, b, e, h, y, c, f, i, z, 0, 0, 0, 1)
}
export function localPose(t) {
  const q = new Quaternion().setFromEuler(new Euler(...t.rotation, 'ZYX'))
  if (t.orientation) q.premultiply(new Quaternion().setFromEuler(new Euler(...t.orientation, 'ZYX')))
  return new Matrix4().compose(new Vector3(...t.position), q, new Vector3(...t.scale))
}

export function hierarchy({ nodes, clips, root }) {
  const objects = new Map()
  for (const node of nodes) {
    const o = new Object3D()
    o.name = node.name
    o.userData.node = node
    o.matrixAutoUpdate = false
    o.userData.rest = node.transform ? matrix(node.transform.matrix) : new Matrix4()
    objects.set(node.id, o)
    if (node.parent) objects.get(node.parent).add(o)
  }
  const intro = clips.find((c) => c.name === 'INTRO')
  const idle = clips.filter((c) => c.name.startsWith('Idle'))
  const choices = [
    ...(idle.length > 1
      ? [{ name: 'All idle tracks', duration: Math.max(...idle.map((c) => c.duration)), items: idle }]
      : []),
    ...clips.map((c) => ({ name: c.name, duration: c.duration, items: [c] })),
    { name: 'Stored pose', duration: 0, items: [] },
  ]
  const initial = choices.find((c) => c.items[0]?.name.startsWith('Idle')) ?? choices[0]
  function animate(choice, time) {
    for (const o of objects.values()) {
      o.matrix.copy(o.userData.rest)
      if (o.userData.uv) o.userData.uv.set(0, 0)
    }
    const animated = new Map()
    const channels = [null, 'uv', 'position', 'rotation', 'scale']
    for (const c of choice.items) {
      const seconds = choice.items.length === 1 ? time : time % c.duration
      for (const { node, attribute, channel, keys } of c.tracks) {
        const o = objects.get(node)
        const value = sample(keys, seconds)
        if (attribute === 1) {
          o.userData.uv?.setComponent(channel, value)
          continue
        }
        if (!animated.has(o)) {
          const t = o.userData.node.transform
          animated.set(o, { ...t, position: [...t.position], rotation: [...t.rotation], scale: [...t.scale] })
        }
        animated.get(o)[channels[attribute]][channel] = value
      }
    }
    for (const [o, t] of animated) o.matrix.copy(localPose(t))
    objects.get(root).updateMatrixWorld(true)
  }
  function camera(choice, time) {
    if (!intro) return null
    const at = choice.items.includes(intro) ? time : intro.duration
    const eye = new Vector3(),
      target = new Vector3()
    for (const t of intro.tracks) {
      if (t.target === 'CAMPOS' || t.target === 'TARGPOS')
        (t.target === 'CAMPOS' ? eye : target).setComponent(t.channel, sample(t.keys, at))
    }
    return { eye, target }
  }
  animate(initial, 0)
  return { objects, root: objects.get(root), initial, choices, animate, camera, intro }
}

// The flag stores a dense palette of five weights per vertex. Apply all
// influences in the space of the skin's parent, including the rig locator.
export function skinning(objects, node, { weights, v }, position) {
  const bones = node.bones.map((id) => objects.get(id))
  const inverse = bones.map((o) => new Matrix4().fromArray(o.userData.node.inverseBind))
  const matrices = bones.map(() => new Matrix4())
  const local = new Matrix4(),
    point = new Vector3(),
    sum = new Vector3()
  return () => {
    local.copy(objects.get(node.id).matrixWorld).invert()
    bones.forEach((b, i) => matrices[i].multiplyMatrices(local, b.matrixWorld).multiply(inverse[i]))
    weights.forEach((row, i) => {
      sum.set(0, 0, 0)
      row.forEach((w, j) => {
        if (w) sum.addScaledVector(point.fromArray(v[i]).applyMatrix4(matrices[j]), w)
      })
      position.setXYZ(i, sum.x, sum.y, sum.z)
    })
    position.needsUpdate = true
  }
}

export function boxFor(object) {
  const box = new Box3().setFromObject(object)
  if (box.isEmpty())
    object.traverse((o) => box.expandByPoint(new Vector3().setFromMatrixPosition(o.matrixWorld)))
  return box
}
