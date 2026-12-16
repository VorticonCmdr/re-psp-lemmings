import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Plus, Trash2, FlipHorizontal2, Copy, MousePointer2 } from 'lucide-react'
import { objectsFor, clipScale } from '../shared/objects'
import { materialAt } from '../shared/terrain'
import { paintPose } from './clip'
import { loadModel, renderModel } from './model.js'
import { url } from './util'
import './level-scene.css'

const tint = ['#77eb9c', '#92baff', '#ffd17a', '#ffd17a']
const label = ['Diggable', 'Steel', 'One-way ←', 'One-way →']
function metadata(image, level, objects, layers) {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = image.naturalWidth),
    h = (canvas.height = image.naturalHeight)
  const g = canvas.getContext('2d')
  g.drawImage(image, 0, 0)
  const pixels = g.getImageData(0, 0, w, h).data
  g.clearRect(0, 0, w, h)
  function box([x, y, r, b], color, text) {
    if (x > r || y > b) return
    g.fillStyle = color + '33'
    g.strokeStyle = color
    g.lineWidth = 2
    g.fillRect(x, y, r - x + 1, b - y + 1)
    g.strokeRect(x, y, r - x + 1, b - y + 1)
    if (!text) return
    g.font = 'bold 22px sans-serif'
    const size = g.measureText(text).width + 14
    const left = Math.max(0, Math.min(w - size, (x + r - size) / 2)),
      top = Math.max(0, Math.min(h - 28, (y + b) / 2 - 14))
    g.fillStyle = '#111522e6'
    g.fillRect(left, top, size, 28)
    g.fillStyle = color
    g.fillText(text, left + 7, top + 22)
  }
  if (layers.materials) {
    g.fillStyle = tint[0] + '69'
    g.fillRect(0, 0, w, h)
    // Draw in reverse, so the first matching definition wins.
    for (const [type, l, t, r, b] of [...level.materials].reverse()) {
      if (l > r || t > b) continue
      g.clearRect(l, t, r - l + 1, b - t + 1)
      g.fillStyle = tint[type] + 'af'
      g.fillRect(l, t, r - l + 1, b - t + 1)
    }
    g.globalCompositeOperation = 'destination-in'
    g.drawImage(image, 0, 0)
    g.globalCompositeOperation = 'source-over'
    for (const [type, l, t, r, b] of level.materials) {
      if (l > r || t > b) continue
      g.strokeStyle = tint[type]
      g.lineWidth = 2
      g.strokeRect(l, t, r - l + 1, b - t + 1)
      if (type !== 1) {
        g.font = 'bold 40px sans-serif'
        g.fillStyle = '#161821'
        g.fillText(type === 2 ? '←' : '→', (l + r) / 2 - 20, (t + b) / 2 + 12)
      }
    }
  }
  if (layers.hazards)
    for (const obj of objects) {
      if (!obj.bounds) continue
      const color = obj.kind === 'ExitPoint' ? '#6ce5ff' : '#ff836c'
      box(obj.bounds, color, obj.clip ? null : obj.name)
      if (obj.clip) {
        g.strokeStyle = color
        g.lineWidth = 2
        g.beginPath()
        g.arc(obj.x, obj.y, 5, 0, Math.PI * 2)
        g.stroke()
      }
    }
  if (layers.camera) {
    const l = Number(level.data.CameraMinX),
      r = Number(level.data.CameraMaxX)
    g.fillStyle = '#06081199'
    g.fillRect(0, 0, l, h)
    g.fillRect(r, 0, w - r, h)
    g.strokeStyle = '#da9cff'
    g.lineWidth = 4
    g.setLineDash([12, 10])
    g.strokeRect(l, 0, r - l, h)
    g.setLineDash([])
    const [x, y] = level.data.CamThroughLand.match(/-?\d+(?:\.\d+)?/g).map(Number)
    g.beginPath()
    g.arc(x, y, 18, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = '#da9cff'
    g.fillRect(x - 25, y - 1, 50, 3)
    g.fillRect(x - 1, y - 25, 3, 50)
  }
  return { canvas, pixels }
}

export async function loadAsset(a, signal) {
  if (a.group === 'Models') return { mesh: await loadModel(a, signal) }
  const img = new Image()
  img.src = url({ id: a.sheet }, 'image')
  const [, r] = await Promise.all([img.decode(), fetch(url(a, 'motion'), { signal })])
  if (!r.ok) throw Error('Missing motion')
  const data = await r.json()
  data.xy = a.category === 'Permanent'
  return { img, data }
}

export function drawItem(g, art, item, elapsed) {
  g.save()
  g.translate(item.x, item.y)
  const scale = item.scale ?? 1
  g.scale(item.flip ? -scale : scale, scale)
  if (art.mesh) {
    const yaw = item.yaw ?? -0.32,
      pitch = item.pitch ?? 0.18
    // Reuse a projection when only the level position changes.
    art.projections ??= new Map()
    const view = yaw + ',' + pitch
    if (!art.projections.has(view)) {
      const c = document.createElement('canvas')
      c.width = c.height = 480
      renderModel(c, art.mesh, { yaw, pitch })
      if (art.projections.size >= 8) art.projections.delete(art.projections.keys().next().value)
      art.projections.set(view, c)
    }
    g.drawImage(art.projections.get(view), -80, -80, 160, 160)
  } else {
    const frames = item.asset.frames
    const frame =
      item.frame ??
      (item.kind === 'EntrancePoint' && elapsed === 0
        ? frames - 1
        : Math.floor((elapsed * item.asset.fps) / 1000) % frames)
    const factor = clipScale(item.kind ?? (item.asset.name.startsWith('Exit ') ? 'ExitPoint' : null))
    g.scale(factor, factor)
    paintPose(g, art, frame)
  }
  g.restore()
}

function save(data, name) {
  const link = document.createElement('a')
  link.download = name
  link.href = data
  link.click()
}

const title = (a) => (a.material ? a.name + ' · ' + a.material.name : a.name)
function stored(key, list) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]').filter((item) => list[item.id]?.name === item.name)
  } catch {
    return []
  }
}

export function LevelScene({ level, list, host, image, size, scale, hidden }) {
  const key = 'scene:UCES-00109:' + level.code
  const [layers, setLayers] = useState({ objects: true, materials: false, hazards: false, camera: false })
  const [placed, setPlaced] = useState(() => stored(key, list))
  const [chosen, select] = useState(-1)
  const [placing, arm] = useState(!!level.pending)
  const [picked, pick] = useState(
    level.pending?.id ?? list.find((a) => a.name === 'Entrance ' + level.theme + ' · Open').id,
  )
  const [moving, animate] = useState(false)
  const [pointer, point] = useState(null)
  const [notice, warning] = useState('')
  const [art, loaded] = useState({})
  const elapsed = useRef(0),
    drag = useRef(),
    scene = useRef(),
    meta = useRef()
  const options = useMemo(
    () =>
      ['Clips', 'Models'].map((group) => (
        <optgroup key={group} label={group}>
          {list
            .filter((a) => a.group === group)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {title(a)}
              </option>
            ))}
        </optgroup>
      )),
    [list],
  )
  const original = useMemo(
    () =>
      objectsFor(level).map((o) => ({
        ...o,
        asset: list.find((a) => a.group === 'Clips' && a.name === o.clip),
      })),
    [list, level],
  )
  const surface = useMemo(
    () => (size && !hidden ? metadata(image.current, level, original, layers) : null),
    [image, size, hidden, level, original, layers],
  )
  const objects = useMemo(
    () => [
      ...(layers.objects ? original.filter((o) => o.asset) : []),
      ...placed.map((o) => ({ ...o, asset: list[o.id] })),
    ],
    [layers.objects, original, placed, list],
  )
  const ids = [...new Set(objects.map((o) => o.asset.id))].sort().join(',')
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(placed))
    } catch {
      warning('Local storage unavailable. Export your layout to keep it.')
    }
  }, [key, placed])
  useEffect(() => {
    const controller = new AbortController()
    async function read() {
      const entries = await Promise.all(
        (ids ? ids.split(',') : []).map(async (id) => [
          id,
          art[id] ?? (await loadAsset(list[id], controller.signal)),
        ]),
      )
      if (!controller.signal.aborted) loaded(Object.fromEntries(entries))
    }
    read().catch(() => {
      if (!controller.signal.aborted) warning('Unable to load an object.')
    })
    return () => controller.abort()
  }, [ids, list])
  useEffect(() => {
    if (!surface) return
    const g = meta.current.getContext('2d')
    g.clearRect(0, 0, ...size)
    g.drawImage(surface.canvas, 0, 0)
  }, [surface, size])
  useEffect(() => {
    if (!surface) return
    const g = scene.current.getContext('2d')
    let last = performance.now()
    function draw() {
      const now = performance.now()
      if (moving) elapsed.current += now - last
      last = now
      g.clearRect(0, 0, ...size)
      for (const obj of objects) if (art[obj.asset.id]) drawItem(g, art[obj.asset.id], obj, elapsed.current)
    }
    draw()
    if (!moving) return
    const timer = setInterval(draw, 1000 / 30)
    return () => clearInterval(timer)
  }, [objects, art, surface, size, moving])
  if (!surface) return null
  const [width, height] = size
  function xy(e) {
    const rect = scene.current.getBoundingClientRect()
    return [
      Math.floor(((e.clientX - rect.left) * width) / rect.width),
      Math.floor(((e.clientY - rect.top) * height) / rect.height),
    ]
  }
  const clamp = (n, max) => Math.round(Math.max(0, Math.min(n, max - 1)))
  const selected = placed[chosen]
  function update(values, index = chosen) {
    setPlaced((prev) => prev.map((o, i) => (index === i ? { ...o, ...values } : o)))
  }
  function add(item) {
    select(placed.length)
    setPlaced([...placed, item])
    arm(false)
  }
  function down(e) {
    const [x, y] = xy(e)
    if (placing) {
      e.stopPropagation()
      const pose = level.pending?.id === picked ? level.pending : {}
      add({
        id: picked,
        name: list[picked].name,
        x,
        y,
        scale: 1,
        flip: false,
        yaw: pose.yaw ?? -0.32,
        pitch: pose.pitch ?? 0.18,
      })
    } else {
      const index = placed.findLastIndex((o) => Math.hypot(x - o.x, y - o.y) < Math.max(14, 48 * o.scale))
      if (index === -1) return
      e.stopPropagation()
      select(index)
      drag.current = { index, dx: placed[index].x - x, dy: placed[index].y - y }
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }
  function move(e) {
    const [x, y] = xy(e)
    if (drag.current && e.buttons) {
      e.stopPropagation()
      const { index, dx, dy } = drag.current
      update({ x: clamp(x + dx, width), y: clamp(y + dy, height) }, index)
    }
    const solid = surface.pixels[(y * width + x) * 4 + 3]
    const hits = layers.hazards
      ? original
          .filter(
            ({ bounds }) =>
              bounds &&
              x >= Math.floor(bounds[0]) &&
              y >= Math.floor(bounds[1]) &&
              x <= Math.ceil(bounds[2]) &&
              y <= Math.ceil(bounds[3]),
          )
          .map((o) => o.name)
      : []
    point([x, y, solid ? label[materialAt({ regions: level.materials }, x, y)] : 'Air', ...hits])
  }
  function png() {
    const c = document.createElement('canvas')
    c.width = width
    c.height = height
    const g = c.getContext('2d')
    for (const layer of [image.current, scene.current, meta.current]) g.drawImage(layer, 0, 0)
    save(c.toDataURL(), level.code + '-scene.png')
  }
  const text = () =>
    save(
      'data:application/json;charset=utf-8,' +
        encodeURIComponent(
          JSON.stringify(
            {
              code: level.code,
              width,
              height,
              original: objectsFor(level),
              materials: level.materials,
              definition: level.data,
              placed,
            },
            null,
            2,
          ),
        ),
      level.code + '-layout.json',
    )
  return (
    <>
      {createPortal(
        <>
          <canvas
            className={'sceneLayer ' + (placing ? 'placing' : '')}
            aria-label="Level objects"
            ref={scene}
            width={width}
            height={height}
            onPointerDown={down}
            onPointerMove={move}
            onLostPointerCapture={() => (drag.current = null)}
            onPointerLeave={() => point(null)}
          />
          <canvas
            className="sceneLayer metadata"
            aria-label="Level metadata"
            ref={meta}
            width={width}
            height={height}
          />
          {selected && (
            <i
              className="objectHandle"
              style={{
                left: (selected.x / width) * 100 + '%',
                top: (selected.y / height) * 100 + '%',
                transform: 'translate(-50%,-50%) scale(' + 1 / scale + ')',
              }}
            />
          )}
        </>,
        host.current,
      )}
      <div className="sceneControls">
        <div className="layerToggles">
          {Object.entries({
            objects: 'Original art',
            materials: 'Materials',
            hazards: 'Hazards',
            camera: 'Camera',
          }).map(([k, name]) => (
            <button
              key={k}
              className="control"
              aria-pressed={layers[k]}
              onClick={() => setLayers({ ...layers, [k]: !layers[k] })}
            >
              {name}
            </button>
          ))}
          <button className="control" aria-pressed={moving} onClick={() => animate(!moving)}>
            {moving ? 'Pause clips' : 'Play clips'}
          </button>
          <output>{pointer ? pointer.join(' · ') : 'Point at terrain to inspect'}</output>
        </div>
        {(layers.materials || layers.camera || layers.hazards) && (
          <div className="mapLegend">
            {layers.materials && (
              <>
                {label.map((name, i) => (
                  <span key={name} style={{ color: tint[i] }}>
                    {name}
                  </span>
                ))}
                <span>{level.materials.length} material regions</span>
              </>
            )}
            {layers.camera && (
              <span style={{ color: '#da9cff' }}>
                Camera X {level.data.CameraMinX}–{level.data.CameraMaxX} · CamThroughLand{' '}
                {level.data.CamThroughLand}
              </span>
            )}
            {layers.hazards && (
              <span style={{ color: '#ff957f' }}>
                {original.filter((o) => o.kind === 'Trap').length} traps · Reconstructed bounds{' '}
                <span style={{ color: '#6ce5ff' }}> · Exits</span>
              </span>
            )}
          </div>
        )}
        <div className="objectRow">
          <select
            aria-label="Object to place"
            value={picked}
            onChange={(e) => {
              pick(+e.target.value)
              arm(true)
            }}
          >
            {options}
          </select>
          <button className="control primary" aria-pressed={placing} onClick={() => arm(!placing)}>
            {placing ? <MousePointer2 /> : <Plus />}
            {placing ? 'Cancel placement' : 'Place object'}
          </button>
          <button className="control" onClick={png} disabled={objects.some((o) => !art[o.asset.id])}>
            <Download />
            Scene PNG
          </button>
          <button className="control" onClick={text}>
            <Download />
            Layout JSON
          </button>
        </div>
        {placed.length > 0 && (
          <div className="objectRow edits">
            <select aria-label="Placed object" value={chosen} onChange={(e) => select(+e.target.value)}>
              {chosen < 0 && <option value="-1">Select a placement</option>}
              {placed.map((o, i) => (
                <option key={i} value={i}>
                  {i + 1} · {o.name}
                </option>
              ))}
            </select>
            {selected && (
              <>
                {['x', 'y'].map((k, i) => (
                  <label key={k}>
                    {k.toUpperCase()}
                    <input
                      type="number"
                      aria-label={'Object ' + k.toUpperCase()}
                      min="0"
                      max={size[i] - 1}
                      value={selected[k]}
                      onChange={(e) => update({ [k]: clamp(+e.target.value, size[i]) })}
                    />
                  </label>
                ))}
                <label>
                  Size
                  <input
                    type="range"
                    min=".1"
                    max="5"
                    step=".05"
                    value={selected.scale}
                    onChange={(e) => update({ scale: +e.target.value })}
                  />
                </label>
                {list[selected.id].material && (
                  <label>
                    Orbit
                    <input
                      type="range"
                      min="-3.15"
                      max="3.15"
                      step=".01"
                      value={selected.yaw}
                      onChange={(e) => update({ yaw: +e.target.value })}
                    />
                  </label>
                )}
                {list[selected.id].frames > 1 && (
                  <label>
                    Frame
                    <input
                      type="range"
                      min="-1"
                      max={list[selected.id].frames - 1}
                      value={selected.frame ?? -1}
                      onChange={(e) => update({ frame: +e.target.value < 0 ? null : +e.target.value })}
                    />
                    {selected.frame == null ? 'Auto' : selected.frame + 1}
                  </label>
                )}
                <button
                  className="icon"
                  title="Flip placement"
                  onClick={() => update({ flip: !selected.flip })}
                >
                  <FlipHorizontal2 />
                </button>
                <button
                  className="icon"
                  title="Duplicate placement"
                  onClick={() => add({ ...selected, x: clamp(selected.x + 60, width) })}
                >
                  <Copy />
                </button>
                <button
                  className="icon"
                  title="Remove placement"
                  onClick={() => {
                    setPlaced(placed.filter((_, i) => i !== chosen))
                    select(placed.length - 2)
                  }}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        )}
        <p>
          {notice ||
            (placing
              ? 'Click the level to place ' + title(list[picked]) + '.'
              : placed.length
                ? 'Drag a placement to move it. Placements are saved in this browser and do not change collisions.'
                : 'Original object coordinates come from AllLevels.txt. Clip size and orientation are reconstructed.')}
        </p>
      </div>
    </>
  )
}
