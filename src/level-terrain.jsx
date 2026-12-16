import React, { useEffect, useRef, useState } from 'react'
import { decodeTerrain, surface } from '../shared/terrain'
import { rank, url } from './util'

export function useTerrain(level) {
  const [loaded, setLoaded] = useState(null)
  useEffect(() => {
    if (!level) {
      setLoaded(null)
      return
    }
    const ctrl = new AbortController()
    async function read() {
      const r = await fetch(url(level, 'raw'), { signal: ctrl.signal })
      if (!r.ok) throw Error('PAW unavailable')
      const data = new Uint8Array(await r.arrayBuffer())
      const { rgba, ...map } = decodeTerrain(data, level, true)
      const canvas = document.createElement('canvas')
      canvas.width = map.width
      canvas.height = map.height
      canvas.getContext('2d').putImageData(new ImageData(rgba, map.width, map.height), 0, 0)
      setLoaded({ ...map, canvas })
    }
    read().catch(() => {
      if (!ctrl.signal.aborted) setLoaded({ code: level.code, error: true })
    })
    return () => ctrl.abort()
  }, [level])
  return loaded?.code === level?.code ? loaded : null
}

const colors = ['', '#97baff', '#ffd277', '#ffd277']
export function drawRegions(ctx, map, overview) {
  ctx.save()
  const scale = overview ? 3 : 0.3
  ctx.lineWidth = scale
  for (const [type, l, t, r, b] of map.regions) {
    if (l > r || t > b) continue
    ctx.strokeStyle = colors[type]
    ctx.fillStyle = colors[type] + '38'
    ctx.fillRect(l, t, r - l + 1, b - t + 1)
    ctx.strokeRect(l, t, r - l + 1, b - t + 1)
    if (type !== 1) {
      ctx.fillStyle = colors[type]
      ctx.font = 'bold ' + (overview ? 40 : 10) + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(type === 2 ? '←' : '→', (l + r) / 2, (t + b) / 2)
    }
  }
  ctx.restore()
}

function Position({ start, place, map }) {
  const [xy, set] = useState(start)
  useEffect(() => set(start), [start])
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        place(xy.map(Number))
      }}
    >
      {['X', 'Y'].map((axis, i) => (
        <label key={axis}>
          {axis}
          <input
            type="number"
            aria-label={'Start ' + axis}
            required
            min="0"
            max={(i ? map.height : map.width) - 1}
            value={xy[i]}
            onChange={(e) => set(xy.map((v, k) => (i === k ? e.target.value : v)))}
          />
        </label>
      ))}
      <button type="submit">Set start</button>
    </form>
  )
}

export function LevelTerrain({
  levels,
  level,
  change,
  map,
  start,
  place,
  state,
  showRegions,
  toggleRegions,
  error,
}) {
  const ref = useRef()
  const [snap, setSnap] = useState(true)
  const [entry, setEntry] = useState(0)
  useEffect(() => {
    if (!map) return
    const c = ref.current,
      g = c.getContext('2d')
    const [x, y] = start
    g.clearRect(0, 0, map.width, map.height)
    g.drawImage(map.canvas, 0, 0)
    g.fillStyle = '#ffae52'
    for (const {
      rect: [l, t, r, b],
      solid,
    } of state.edits) {
      if (solid) g.fillRect(x + l, y + t, r - l, b - t)
      else g.clearRect(x + l, y + t, r - l, b - t)
    }
    if (showRegions) drawRegions(g, map, true)
    const u = x + state.x,
      v = y - state.y
    g.lineWidth = 4
    g.strokeStyle = '#acff54'
    g.strokeRect(x + state.origin[0] - (state.dir === 1 ? 52 : 76), y - state.origin[1] - 40, 128, 60)
    g.beginPath()
    g.arc(u, v, 11, 0, Math.PI * 2)
    g.fillStyle = '#acff54'
    g.fill()
    g.strokeStyle = '#141820'
    g.stroke()
  }, [map, state.edits, start, state.x, state.y, showRegions])
  function click(e) {
    const bounds = ref.current.getBoundingClientRect()
    const x = Math.min(
      map.width - 1,
      Math.max(0, Math.floor(((e.clientX - bounds.left) * map.width) / bounds.width)),
    )
    const y = Math.min(
      map.height - 1,
      Math.max(0, Math.floor(((e.clientY - bounds.top) * map.height) / bounds.height)),
    )
    place(snap ? surface(map, x, y) : [x, y])
  }
  return (
    <div className="scriptPanel levelTerrain">
      <div className="terrainPicker">
        <select aria-label="ISO level" value={level.code} onChange={(e) => change(e.target.value)}>
          {levels.map((l) => (
            <option key={l.code} value={l.code}>
              {rank(l)} · {l.name}
            </option>
          ))}
        </select>
        {map && (
          <>
            <Position {...{ map, start, place }} />
            <div>
              <button onClick={() => place(surface(map, ...map.entrances[entry], true))}>
                Entrance {entry + 1}
              </button>
              {map.entrances.length > 1 && (
                <button
                  onClick={() => {
                    const i = (entry + 1) % map.entrances.length
                    setEntry(i)
                    place(surface(map, ...map.entrances[i], true))
                  }}
                >
                  Next entrance
                </button>
              )}
              <label>
                <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Snap to
                ground
              </label>
            </div>
            <div>
              <label>
                <input type="checkbox" checked={showRegions} onChange={toggleRegions} /> Materials
              </label>
              <span className="steelKey">Steel</span>
              <span className="directionKey">← One-way →</span>
            </div>
          </>
        )}
      </div>
      {map ? (
        <div className="mapOverview">
          <canvas
            ref={ref}
            width={map.width}
            height={map.height}
            onClick={click}
            aria-label="Level terrain"
            title="Click to place the lemming"
          />
          <div>
            <span>Click the map to set the start</span>
            <code>
              {map.width} × {map.height} · {map.regions.length} regions
            </code>
          </div>
        </div>
      ) : (
        <p>{error ? 'Unable to read terrain. Choose another level.' : 'Reading PAW terrain…'}</p>
      )}
    </div>
  )
}
