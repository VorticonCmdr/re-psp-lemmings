import React, { useEffect, useRef, useState } from 'react'
import { Play, Pause, StepBack, StepForward } from 'lucide-react'
import { url } from './util'

// First pose contains eight words per node. Later poses store only the
// channels flagged for that node. The menu uses the XY plane instead of YZ.
function project({ clip, nodes, xy }, frame) {
  const { order, values, flags, stride, offsets } = clip
  return order.map((index) => {
    const start = index * 8,
      node = nodes[index]
    let [a, b, c, d, tx, ty, tz, tile] = values.slice(start, start + 8)
    if (frame) {
      let at = order.length * 8 + (frame - 1) * stride + offsets[index]
      if (flags[index] & 2) {
        ;[a, b, c, d] = values.slice(at, at + 4)
        at += 4
      }
      if (flags[index] & 1) {
        tx = values[at]
        ty = values[at + 1]
        tz = values[at + 2]
      }
    }
    const coords = node.points.map(([x, y, z]) =>
      xy ? [tx + a * x + b * y, -ty - c * x - d * y] : [-tz - c * y - d * z, -ty - a * y - b * z],
    )
    return { index, coords, uv: node.uv, tile }
  })
}
function prepare(data) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    best = 0,
    area = 0
  for (let f = 0; f < data.clip.frames; f++) {
    let weight = 0
    for (const { coords } of project(data, f)) {
      if (!coords.length) continue
      const x = coords.map((p) => p[0]),
        y = coords.map((p) => p[1])
      const w = Math.max(...x) - Math.min(...x),
        h = Math.max(...y) - Math.min(...y)
      if (!w || !h) continue
      x0 = Math.min(x0, ...x)
      y0 = Math.min(y0, ...y)
      x1 = Math.max(x1, ...x)
      y1 = Math.max(y1, ...y)
      weight += w * h
    }
    if (weight > area) {
      area = weight
      best = f
    }
  }
  return { x0, y0, x1, y1, best }
}
function triangle(ctx, img, points, uv) {
  const [[u, v], [p, q], [m, n]] = uv
  const [[x, y], [a, b], [c, d]] = points
  const det = (p - u) * (n - v) - (m - u) * (q - v)
  if (Math.abs(det) < 0.001) return
  const xx = ((a - x) * (n - v) - (c - x) * (q - v)) / det
  const xy = ((c - x) * (p - u) - (a - x) * (m - u)) / det
  const yx = ((b - y) * (n - v) - (d - y) * (q - v)) / det
  const yy = ((d - y) * (p - u) - (b - y) * (m - u)) / det
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(a, b)
  ctx.lineTo(c, d)
  ctx.closePath()
  ctx.clip()
  ctx.transform(xx, yx, xy, yy, x - xx * u - xy * v, y - yx * u - yy * v)
  ctx.drawImage(img, 0, 0)
  ctx.restore()
}
function draw(el, { data, bounds, img }, frame, part) {
  const { x0, x1, y0, y1 } = bounds
  const ctx = el.getContext('2d')
  const scale = Math.min(el.width / (x1 - x0), el.height / (y1 - y0)) * 0.83
  ctx.resetTransform()
  ctx.clearRect(0, 0, el.width, el.height)
  if (!Number.isFinite(scale)) return
  ctx.translate(el.width / 2, el.height / 2)
  ctx.scale(scale, scale)
  ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2)
  paintPose(ctx, { data, img }, frame, part)
}

export function paintPose(ctx, { data, img }, frame, part = -1, visible = () => true) {
  for (const { index, coords, uv, tile } of project(data, frame)) {
    if (!visible(data.nodes[index].name)) continue
    if (!coords.length || (part >= 0 && part !== index)) continue
    const [x, y, w, h] = data.tiles[tile]
    const tex = uv.map(([u, v]) => [(x + w * u) * img.width, (1 - y - h * v) * img.height])
    for (let i = 0; i < coords.length; i += 3) triangle(ctx, img, coords.slice(i, i + 3), tex.slice(i, i + 3))
  }
}

export function Clip({ asset: a, large }) {
  const ref = useRef()
  const [art, ready] = useState(null),
    [frame, seek] = useState(0),
    [running, play] = useState(Boolean(large)),
    [rate, speed] = useState(1),
    [part, isolate] = useState(-1)
  useEffect(() => {
    const img = new Image(),
      controller = new AbortController()
    img.src = url({ id: a.sheet }, 'image')
    Promise.all([img.decode(), fetch(url(a, 'motion'), { signal: controller.signal }).then((r) => r.json())])
      .then(([, data]) => {
        data.xy = a.category === 'Permanent'
        const bounds = prepare(data)
        ready({ img, data, bounds })
        if (!large) seek(bounds.best)
      })
      .catch((e) => {
        if (e.name !== 'AbortError') console.error(e)
      })
    return () => controller.abort()
  }, [a, large])
  useEffect(() => {
    if (art) draw(ref.current, art, frame, part)
  }, [art, frame, part])
  useEffect(() => {
    if (!running || !art) return
    const timer = setInterval(() => seek((f) => (f + 1) % a.frames), 1000 / a.fps / rate)
    return () => clearInterval(timer)
  }, [running, rate, art, a])
  function step(n) {
    play(false)
    seek((frame + a.frames + n) % a.frames)
  }
  const canvas = <canvas ref={ref} width={large ? 1440 : 600} height={large ? 640 : 270} />
  if (!large) return canvas
  return (
    <>
      <div className="stage checker">{canvas}</div>
      <div className="tools clipTools">
        <button className="icon" title="Previous frame" onClick={() => step(-1)}>
          <StepBack />
        </button>
        <button className="icon" title={running ? 'Pause' : 'Play'} onClick={() => play(!running)}>
          {running ? <Pause /> : <Play />}
        </button>
        <button className="icon" title="Next frame" onClick={() => step(1)}>
          <StepForward />
        </button>
        <input
          type="range"
          aria-label="Frame"
          min="0"
          max={a.frames - 1}
          value={frame}
          onChange={(e) => {
            play(false)
            seek(+e.target.value)
          }}
        />
        <span>
          {frame + 1} / {a.frames}
        </span>
        <select aria-label="Playback speed" value={rate} onChange={(e) => speed(+e.target.value)}>
          {[0.25, 0.5, 1, 2].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
      <label className="pick">
        Isolate part
        <select value={part} onChange={(e) => isolate(+e.target.value)}>
          <option value="-1">All parts · {a.fps} fps</option>
          {art?.data.nodes.map((n, i) => (
            <option key={i} value={i}>
              {i + 1} · {n.name}
              {!n.points.length ? ' (no geometry)' : ''}
            </option>
          ))}
        </select>
      </label>
      {part >= 0 && !art.data.nodes[part].points.length && <p>This node has no visible geometry.</p>}
    </>
  )
}
