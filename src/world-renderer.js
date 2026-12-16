import {
  WebGLRenderer,
  Scene,
  Mesh,
  BufferGeometry,
  Float32BufferAttribute,
  MeshBasicMaterial,
  MeshNormalMaterial,
  Texture,
  RepeatWrapping,
  DoubleSide,
  LinearSRGBColorSpace,
  PerspectiveCamera,
  Vector3,
  Raycaster,
  Box3Helper,
  Points,
  PointsMaterial,
  AdditiveBlending,
  NormalBlending,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { hierarchy, skinning, boxFor } from './world.js'
import { url } from './util.js'

export async function readWorld(asset, index, list, signal) {
  async function json(path) {
    const res = await fetch(path, { signal })
    if (!res.ok) throw Error('Missing scene record')
    return res.json()
  }
  const graph = await json(url(asset, 'world') + '?start=' + index)
  const images = new Map()
  const shapes = graph.nodes.filter((n) => n.asset != null)
  await Promise.all(
    shapes.map(async (node) => {
      const a = list[node.asset],
        id = node.variant?.image ?? a.material.image
      if (id != null && !images.has(id)) {
        const image = new Image()
        image.src = url(list[id], 'image')
        images.set(
          id,
          image.decode().then(() => image),
        )
      }
      const [data, img] = await Promise.all([json(url(a, 'mesh')), images.get(id)])
      node.data = node.variant ? { ...data, ...node.variant } : data
      node.img = img
    }),
  )
  signal.throwIfAborted()
  return graph
}

export function viewport(canvas, graph, pick) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.outputColorSpace = LinearSRGBColorSpace
  renderer.setClearColor(0x555869)
  const scene = new Scene()
  const rig = hierarchy(graph)
  const { objects, root } = rig
  scene.add(root)
  const camera = new PerspectiveCamera(45, 480 / 272, 0.1, 50000)
  const controls = new OrbitControls(camera, canvas)
  controls.screenSpacePanning = true
  controls.enabled = !rig.intro
  const meshes = [],
    updates = [],
    resources = []
  const keep = (obj) => {
    resources.push(obj)
    return obj
  }
  const normals = keep(new MeshNormalMaterial({ side: DoubleSide }))
  const wire = keep(new MeshBasicMaterial({ wireframe: true, color: 0x9fe366 }))
  for (const node of graph.nodes) {
    if (!node.data) continue
    const { v, t, colors, uv, weights } = node.data
    const geo = keep(new BufferGeometry())
    const attr = (name, data, n) => geo.setAttribute(name, new Float32BufferAttribute(data, n))
    attr('position', v.flat(), 3)
    attr(
      'color',
      colors.flat().map((n) => n / 255),
      4,
    )
    if (uv.length) attr('uv', uv.flat(), 2)
    geo.setIndex(t.flat())
    geo.computeVertexNormals()
    const o = objects.get(node.id)
    let map = null
    if (node.img) {
      map = keep(new Texture(node.img))
      map.wrapS = map.wrapT = RepeatWrapping
      map.needsUpdate = true
      o.userData.uv = map.offset
    }
    const material = keep(
      new MeshBasicMaterial({
        map,
        vertexColors: true,
        side: DoubleSide,
        transparent: !!node.blend,
        depthWrite: node.depthWrite,
        alphaTest: node.alphaTest ? 0.001 : 0,
        blending: node.blend?.[1] === 1 ? AdditiveBlending : NormalBlending,
      }),
    )
    const mesh = new Mesh(geo, material)
    mesh.userData = { node, material }
    o.add(mesh)
    meshes.push(mesh)
    if (weights) {
      const update = skinning(objects, node, node.data, geo.attributes.position)
      updates.push(() => {
        update()
        geo.computeBoundingSphere()
        geo.computeBoundingBox()
        geo.computeVertexNormals()
      })
    }
  }
  const dots = graph.nodes.filter((n) => n.transform || n.type === 'XBone')
  const points = keep(new BufferGeometry())
  const coords = new Float32BufferAttribute(new Float32Array(dots.length * 3), 3)
  points.setAttribute('position', coords)
  const markers = new Points(
    points,
    keep(
      new PointsMaterial({
        size: 7,
        sizeAttenuation: false,
        color: 0xb5ff60,
        depthTest: false,
        transparent: true,
      }),
    ),
  )
  markers.frustumCulled = false
  markers.renderOrder = 999
  scene.add(markers)
  const outline = new Box3Helper(boxFor(root), 0xacff67)
  keep(outline.material)
  keep(outline.geometry)
  scene.add(outline)
  let state,
    dirty = true,
    press
  const ray = new Raycaster()
  const position = new Vector3()
  function pointerDown(e) {
    press = [e.clientX, e.clientY]
  }
  function pointerUp(e) {
    if (!press || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 4) return
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(
      {
        x: (2 * (e.clientX - rect.left)) / rect.width - 1,
        y: 1 - (2 * (e.clientY - rect.top)) / rect.height,
      },
      camera,
    )
    if (markers.visible) {
      let nearest = Infinity,
        found
      dots.forEach((n, i) => {
        if (!visible(objects.get(n.id))) return
        position.fromBufferAttribute(coords, i).project(camera)
        const dist = Math.hypot(
          ((position.x + 1) * rect.width) / 2 + rect.left - e.clientX,
          ((1 - position.y) * rect.height) / 2 + rect.top - e.clientY,
        )
        if (dist < 10 && position.z < nearest) {
          nearest = position.z
          found = n
        }
      })
      if (found) {
        pick(found.id)
        return
      }
    }
    const hit = ray.intersectObjects(meshes.filter(visible), false)[0]
    pick(hit?.object.userData.node.id ?? null)
  }
  function visible(o) {
    return !o || (o.visible && visible(o.parent))
  }
  canvas.addEventListener('pointerdown', pointerDown)
  canvas.addEventListener('pointerup', pointerUp)
  const resize = new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    renderer.setSize(w, h, false)
    dirty = true
  })
  resize.observe(canvas)
  controls.addEventListener('change', () => (dirty = true))
  function frame(id = graph.root, fov = camera.fov) {
    const bounds = boxFor(objects.get(id))
    // Letter locators travel well outside their first pose.
    if (id === graph.root && graph.name.endsWith('Letters')) {
      for (const c of graph.clips)
        for (const t of c.tracks)
          if (t.attribute === 2) {
            for (const key of t.keys) {
              const p = new Vector3()
              p.setComponent(t.channel, key[5])
              bounds.expandByPoint(p)
            }
          }
    }
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const side = graph.name === 'Loader'
    const halfAngle = (fov * Math.PI) / 360
    const distance =
      (Math.max(size.y, (side ? size.z : size.x) / camera.aspect, 0.1) * 0.55) / Math.tan(halfAngle) +
      (side ? size.x : size.z) / 2
    controls.target.copy(center)
    const axis = side ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1)
    camera.position.copy(center).addScaledVector(axis, distance)
    camera.near = distance / 10000
    camera.far = Math.max(50000, distance * 20)
    camera.updateProjectionMatrix()
    controls.update()
    dirty = true
  }
  function update(settings) {
    state = settings
    controls.enabled = state.free
    if (!state.free) {
      camera.near = 0.1
      camera.far = 50000
    }
    camera.fov = state.fov
    camera.updateProjectionMatrix()
    for (const o of objects.values()) o.visible = !state.hidden.has(o.userData.node.id)
    for (const m of meshes)
      m.material =
        state.mode === 'Wireframe' ? wire : state.mode === 'Normals' ? normals : m.userData.material
    markers.visible = state.markers
    dirty = true
  }
  function draw(time, force = false) {
    if (!state || (!dirty && !force)) return
    dirty = false
    const { choice, free, pan, selected } = state
    rig.animate(choice, time)
    for (const fn of updates) fn()
    if (!free) {
      const { eye, target } = rig.camera(choice, time)
      const dx = pan * eye.distanceTo(target) * 0.68
      eye.x += dx
      target.x += dx
      camera.position.copy(eye)
      controls.target.copy(target)
      camera.lookAt(target)
      controls.update()
    }
    if (markers.visible) {
      dots.forEach((n, i) => {
        const o = objects.get(n.id)
        position.setFromMatrixPosition(o.matrixWorld)
        if (visible(o)) coords.setXYZ(i, position.x, position.y, position.z)
        else coords.setXYZ(i, 1e10, 1e10, 1e10)
      })
      coords.needsUpdate = true
    }
    outline.visible = !!selected && visible(objects.get(selected))
    if (outline.visible) {
      outline.box.copy(boxFor(objects.get(selected)))
      if (outline.box.getSize(position).length() < 0.001)
        outline.box.expandByScalar(camera.position.distanceTo(outline.box.min) * 0.008)
    }
    renderer.render(scene, camera)
    canvas.dataset.ready = 'true'
  }
  if (!rig.intro) frame()
  return {
    rig,
    update,
    frame,
    draw,
    dispose() {
      canvas.removeEventListener('pointerdown', pointerDown)
      canvas.removeEventListener('pointerup', pointerUp)
      resize.disconnect()
      controls.dispose()
      for (const resource of resources) resource.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
