import React, { useEffect, useRef, useState, useMemo } from 'react'
import { RotateCcw, Box, Rotate3D, Download, Layers } from 'lucide-react'
import { loadModel, renderModel } from './model.js'

const radians = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
const initial = { yaw: -0.32, pitch: 0.18, zoom: 1 }
export function Mesh({ asset: a, large = false, related, list, placeModel }) {
  const canvas = useRef(),
    drag = useRef()
  const levels = useMemo(
    () =>
      list
        ?.filter((l) => l.code)
        .map((l) => (
          <option key={l.id} value={l.id}>
            {l.rank} {l.number} · {l.name}
          </option>
        )),
    [list],
  )
  const [level, setLevel] = useState(0)
  const [pose, setPose] = useState(initial)
  const [data, setData] = useState(null)
  const [mode, choose] = useState('original'),
    [wire, edges] = useState(false),
    [spin, turn] = useState(false)
  const [failed, fail] = useState(false)
  useEffect(() => {
    const ctrl = new AbortController()
    loadModel(a, ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) setData(result)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true)
      })
    return () => ctrl.abort()
  }, [a])
  useEffect(() => {
    if (!spin) return
    let frame,
      last = performance.now()
    const tick = (now) => {
      const delta = Math.min(80, now - last)
      last = now
      setPose((p) => ({ ...p, yaw: radians(p.yaw + delta * 0.00065) }))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [spin])
  useEffect(() => {
    if (!data) return
    renderModel(canvas.current, data, { ...pose, wire, mode })
    canvas.current.dataset.ready = 'true'
  }, [data, pose, wire, mode])
  if (failed) return <p>Could not load mesh or material.</p>
  const view = (
    <canvas
      aria-label={a.material.name}
      ref={canvas}
      width={large ? 1280 : 480}
      height={large ? 620 : 220}
      onPointerDown={(e) => {
        if (!large) return
        turn(false)
        drag.current = [e.clientX, e.clientY, pose]
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!drag.current || !e.buttons) return
        const [x, y, p] = drag.current
        setPose({
          ...p,
          yaw: radians(p.yaw + (e.clientX - x) * 0.01),
          pitch: radians(p.pitch + (e.clientY - y) * 0.01),
        })
      }}
      onLostPointerCapture={() => (drag.current = null)}
    />
  )
  if (!large) return view
  const m = a.material
  return (
    <>
      <div className="stage modelStage">{view}</div>
      <div className="tools modelTools">
        <select aria-label="Surface" value={mode} onChange={(e) => choose(e.target.value)}>
          <option value="original">Original colors</option>
          <option value="color">Vertex colors</option>
          <option value="studio">Studio light</option>
        </select>
        <button
          className={'control ' + (wire ? 'chosen' : '')}
          aria-pressed={wire}
          onClick={() => edges(!wire)}
        >
          <Box />
          Wireframe
        </button>
        <button
          className={'control ' + (spin ? 'chosen' : '')}
          aria-pressed={spin}
          onClick={() => turn(!spin)}
        >
          <Rotate3D />
          Rotate
        </button>
        <input
          type="range"
          min=".25"
          max="4"
          step=".05"
          aria-label="Model zoom"
          value={pose.zoom}
          onChange={(e) => setPose({ ...pose, zoom: +e.target.value })}
        />
        <button
          className="icon"
          title="Reset model"
          onClick={() => {
            turn(false)
            setPose(initial)
          }}
        >
          <RotateCcw />
        </button>
        <button
          className="control"
          disabled={!data}
          onClick={() => {
            const l = document.createElement('a')
            l.href = canvas.current.toDataURL()
            l.download = m.name + '.png'
            l.click()
          }}
        >
          <Download />
          PNG
        </button>
      </div>
      <div className="modelInfo">
        <div>
          <strong>{m.name}</strong>
          <p>
            {a.vertices} vertices · {a.faces} faces · {a.primitive}
            {m.skinned ? ' · Bind pose' : ''}
          </p>
          <p>
            Shape #{m.shapeId} · Shader #{m.shader} {m.shaderName}
            {m.map ? ' · Map #' + m.map + ' · Image #' + m.texture : ' · Vertex color only'}
          </p>
        </div>
        {m.image != null && (
          <button className="control" onClick={() => related(m.image)}>
            <Layers />
            View texture
          </button>
        )}
      </div>
      <div className="objectRow">
        <select aria-label="Destination level" value={level} onChange={(e) => setLevel(+e.target.value)}>
          {levels}
        </select>
        <button
          className="control primary"
          onClick={() => placeModel(level, { id: a.id, yaw: pose.yaw, pitch: pose.pitch })}
        >
          Place on level
        </button>
      </div>
      <p>Drag to orbit. Placement keeps the current angle and original material.</p>
    </>
  )
}
