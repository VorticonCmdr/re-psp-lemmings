import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Play,
  Pause,
  Eye,
  EyeOff,
  RotateCcw,
  Download,
  ChevronRight,
  ChevronDown,
  Box,
  LocateFixed,
  Camera,
  Focus,
  Orbit,
  Maximize2,
  Minimize2,
  Search,
  Waypoints,
} from 'lucide-react'
import { readWorld, viewport } from './world-renderer.js'
import { url, rank } from './util.js'
import { objectsFor } from '../shared/objects.js'
import { loadAsset, drawItem } from './level-scene.jsx'
import './scenes.css'

const toggle = (set, id) => {
  const next = new Set(set)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}
const label = (s) => s.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
const vec = (a) => a.map((v) => +v.toFixed(3)).join('  ·  ')
function save(name, href) {
  const a = document.createElement('a')
  a.download = name
  a.href = href
  a.click()
}

export default function SceneExplorer({ list, route, open }) {
  const worlds = useMemo(
    () =>
      list
        .flatMap((a) =>
          (a.worlds ?? []).map((w, index) => {
            const pack = a.name.split('.')[0]
            const key = pack === 'MainGame' || w.name === 'Loader' ? w.name : pack
            return {
              asset: a,
              index,
              key,
              title: label(w.name === 'Background' ? pack : w.name === 'Lem_FE' ? pack : w.name),
              ...w,
            }
          }),
        )
        .sort((a, b) => Number(b.name === 'Background') - Number(a.name === 'Background')),
    [list],
  )
  const [, key, level] = route.split('/')
  if (!worlds.length) return <p>Scene index unavailable. Reload the viewer to refresh the ISO catalog.</p>
  const current = worlds.find((w) => w.key === key) ?? worlds[0]
  return (
    <section className="worldView">
      <div className="worldHeading">
        <div>
          <h2>Scene explorer</h2>
          <small>
            {current.asset.name} · {current.source}
          </small>
        </div>
        <select
          aria-label="3D scene"
          value={current.key}
          onChange={(e) => (location.hash = 'scenes/' + e.target.value)}
        >
          {['Backgrounds', 'Interface & props'].map((group, i) => (
            <optgroup key={group} label={group}>
              {worlds
                .filter((w) => (i ? w.name !== 'Background' : w.name === 'Background'))
                .map((w) => (
                  <option key={w.key} value={w.key}>
                    {w.title}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      <Viewer key={current.key + level} {...{ current, list, open, level }} />
    </section>
  )
}

// The foreground is independent of the reconstructed 3D camera. Keep
// its native coordinates and crop the same visible area for export.
function Foreground({ terrain, list, pan, seconds, art }) {
  const ref = useRef()
  const [failed, fail] = useState(false)
  useEffect(() => {
    const ctrl = new AbortController(),
      signal = ctrl.signal
    let timer
    async function load() {
      const img = new Image()
      img.src = url(terrain, 'image')
      const items = art
        ? objectsFor(terrain)
            .filter((o) => o.clip)
            .map((o) => ({ ...o, asset: list.find((a) => a.group === 'Clips' && a.name === o.clip) }))
        : []
      const assets = new Map()
      for (const item of items)
        if (!assets.has(item.asset.id)) assets.set(item.asset.id, loadAsset(item.asset, signal))
      const [, ...parts] = await Promise.all([
        img.decode(),
        ...items.map((item) => assets.get(item.asset.id)),
      ])
      if (signal.aborted) return
      const c = ref.current
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const g = c.getContext('2d')
      let last = -1
      function paint() {
        const time = Math.floor(seconds.current * 30)
        if (last === time) return
        last = time
        g.clearRect(0, 0, c.width, c.height)
        g.drawImage(img, 0, 0)
        items.forEach((item, i) =>
          drawItem(g, parts[i], item, item.kind === 'EntrancePoint' ? 0 : (time * 1000) / 30),
        )
      }
      paint()
      c.dataset.ready = 'true'
      if (items.length) timer = setInterval(paint, 1000 / 30)
    }
    load().catch(() => {
      if (!signal.aborted) fail(true)
    })
    return () => {
      ctrl.abort()
      clearInterval(timer)
    }
  }, [terrain, list, seconds, art])
  if (failed) return <span>Could not load the level overlay.</span>
  return (
    <canvas
      ref={ref}
      aria-label="Level foreground"
      className="worldTerrain"
      style={{ left: (pan + 1) * 50 + '%', transform: 'translateX(' + -(pan + 1) * 50 + '%)' }}
    />
  )
}

function Viewer({ current, list, open, level }) {
  const canvas = useRef(),
    stage = useRef()
  const [view, setView] = useState(null),
    [error, fail] = useState('')
  const [selected, select] = useState(null),
    [expanded, expand] = useState(new Set())
  const [hidden, hide] = useState(new Set()),
    [query, filter] = useState('')
  const [choice, choose] = useState(null),
    [running, play] = useState(false),
    [rate, speed] = useState(1)
  const [free, release] = useState(false),
    [markers, mark] = useState(false),
    [mode, style] = useState('Original')
  const [pan, scroll] = useState(0),
    [fov, lens] = useState(45),
    [code, overlay] = useState(level ?? '')
  const [big, maximize] = useState(false),
    [art, showArt] = useState(true)
  const timeline = useRef(),
    counter = useRef(),
    seconds = useRef(0),
    clock = useRef(),
    inspect = useRef()
  const levels = useMemo(() => list.filter((a) => a.code && a.theme === current.key), [list, current])
  const terrain = levels.find((l) => l.code === code)
  useEffect(() => {
    let result
    const ctrl = new AbortController()
    readWorld(current.asset, current.index, list, ctrl.signal)
      .then((graph) => {
        if (ctrl.signal.aborted) return
        if (!canvas.current.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }))
          throw Error('WebGL 2 is unavailable. Enable browser hardware acceleration to view this scene.')
        result = viewport(canvas.current, graph, select)
        const { initial, intro } = result.rig
        const nodes = graph.nodes,
          count = nodes.filter((n) => n.asset != null).length
        setView({ ...result, graph, count })
        expand(new Set([graph.root]))
        release(!intro)
        mark(count === 0)
        choose(initial)
        play(!!initial.duration && !level)
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) fail(e.message)
      })
    return () => {
      ctrl.abort()
      result?.dispose()
    }
  }, [current, list, level])
  const graph = view?.graph,
    rig = view?.rig
  const node = rig?.objects.get(selected)?.userData.node
  useEffect(() => {
    if (!node) return
    expand((old) => {
      const next = new Set(old)
      for (let id = node.parent; id; id = rig.objects.get(id).userData.node.parent) next.add(id)
      return next
    })
    const frame = requestAnimationFrame(() =>
      stage.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [node, rig])
  useEffect(() => {
    if (!view || !choice) return
    view.update({ free, pan, hidden, markers, mode, choice, fov, selected })
    view.draw(seconds.current, true)
  }, [view, free, pan, hidden, markers, mode, choice, fov, selected])
  useEffect(() => {
    if (!view || !choice) return
    let id,
      last = performance.now(),
      stamp = -Infinity
    const tick = (now) => {
      if (running)
        seconds.current = (seconds.current + Math.min(0.1, (now - last) / 1000) * rate) % choice.duration
      last = now
      view.draw(seconds.current, running)
      if (now - stamp > 60) {
        stamp = now
        if (timeline.current) timeline.current.value = seconds.current
        if (counter.current)
          counter.current.textContent = seconds.current.toFixed(2) + ' / ' + choice.duration.toFixed(2) + ' s'
        if (node && inspect.current) {
          const a = rig.objects.get(node.id).matrixWorld.elements
          inspect.current.textContent = vec(a.slice(12, 15))
        }
      }
      id = requestAnimationFrame(tick)
    }
    clock.current = (t) => {
      seconds.current = t
      stamp = -Infinity
      view.draw(t, true)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [view, choice, running, rate, node, rig])
  function reset() {
    scroll(0)
    lens(45)
    release(!rig.intro)
    if (!rig.intro) view.frame(graph.root, 45)
  }
  function focus(id) {
    release(true)
    view.frame(id)
  }
  function sequence(i) {
    const next = rig.choices[i]
    seconds.current = 0
    choose(next)
    play(!!next.duration)
    if (next.name === 'INTRO') {
      release(false)
      scroll(0)
    }
  }
  function solo(id) {
    const off = new Set()
    for (let n = rig.objects.get(id).userData.node; n.parent; n = rig.objects.get(n.parent).userData.node) {
      for (const sibling of rig.objects.get(n.parent).userData.node.children)
        if (sibling !== n.id) off.add(sibling)
    }
    hide(off)
  }
  function tree(id, depth = 0) {
    const n = rig.objects.get(id).userData.node,
      children = n.children?.length
    const match = query.trim().toLowerCase()
    if (match && !n.path.toLowerCase().includes(match) && !String(id).includes(match)) return null
    const Icon = children
      ? expanded.has(id)
        ? ChevronDown
        : ChevronRight
      : n.asset != null
        ? Box
        : Waypoints
    return (
      <React.Fragment key={id}>
        <div className="worldNode" style={{ paddingLeft: depth * 13 }} aria-current={id === selected}>
          <button
            aria-label={(hidden.has(id) ? 'Show ' : 'Hide ') + n.name}
            onClick={() => hide(toggle(hidden, id))}
          >
            {hidden.has(id) ? <EyeOff /> : <Eye />}
          </button>
          <button
            aria-label={'Expand ' + n.name}
            disabled={!children || !!match}
            aria-expanded={expanded.has(id)}
            onClick={() => expand(toggle(expanded, id))}
          >
            <Icon />
          </button>
          <button className="nodeName" title={n.path || n.name} onClick={() => select(id)}>
            {id === graph.root ? 'World' : n.name}
          </button>
          {animated.has(id) && <i className="trackMark" title="Animated in this sequence" />}
          <small>#{id}</small>
        </div>
        {!match && expanded.has(id) && n.children?.map((child) => tree(child, depth + 1))}
      </React.Fragment>
    )
  }
  const tracks = choice?.items.flatMap((c) => c.tracks) ?? []
  const model = node?.asset != null ? list[node.asset] : null
  const bindings = tracks.filter((t) => t.node === selected)
  const animated = new Set(tracks.map((t) => t.node))
  const texture = node?.variant?.image ?? model?.material.image
  return (
    <div ref={stage} className={'worldGrid' + (big ? ' wideWorld' : '')}>
      <div className="worldMain">
        {view && (
          <div className="worldBar">
            {rig.intro && (
              <button aria-pressed={!free} onClick={() => release(false)}>
                <Camera />
                Scene camera
              </button>
            )}
            <button aria-pressed={free} onClick={() => release(true)}>
              <Orbit />
              Free orbit
            </button>
            <button title="Frame entire scene" onClick={() => focus(graph.root)}>
              <Focus />
            </button>
            <button title="Reset camera" onClick={reset}>
              <RotateCcw />
            </button>
            <select aria-label="Scene shading" value={mode} onChange={(e) => style(e.target.value)}>
              {['Original', 'Normals', 'Wireframe'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button aria-pressed={markers} onClick={() => mark(!markers)}>
              <Waypoints />
              Locators
            </button>
            <button
              title="Save scene PNG"
              onClick={() => {
                const c = document.createElement('canvas'),
                  source = canvas.current
                c.width = source.width
                c.height = source.height
                const g = c.getContext('2d')
                g.drawImage(source, 0, 0)
                const image = stage.current.querySelector('.worldTerrain')
                if (image?.dataset.ready) {
                  const scale = c.height / image.height
                  g.drawImage(
                    image,
                    ((c.width - image.width * scale) * (pan + 1)) / 2,
                    0,
                    image.width * scale,
                    c.height,
                  )
                }
                save(current.key + '.png', c.toDataURL())
              }}
            >
              <Download />
            </button>
            <button title={big ? 'Restore inspector' : 'Enlarge viewport'} onClick={() => maximize(!big)}>
              {big ? <Minimize2 /> : <Maximize2 />}
            </button>
          </div>
        )}
        <div className="worldStage">
          <canvas aria-label="3D scene viewport" ref={canvas} />
          {terrain && !free && (
            <Foreground key={terrain.code + art} {...{ terrain, list, pan, seconds, art }} />
          )}
          {!view && <span>{error || 'Reading the scene graph…'}</span>}
        </div>
        {view && choice && (
          <>
            <div className="worldBar sequence">
              <button
                className="worldPlay"
                disabled={!choice.duration}
                aria-label={running ? 'Pause scene' : 'Play scene'}
                onClick={() => play(!running)}
              >
                {running ? <Pause /> : <Play />}
              </button>
              <select
                aria-label="Animation sequence"
                value={rig.choices.indexOf(choice)}
                onChange={(e) => sequence(+e.target.value)}
              >
                {rig.choices.map((c, i) => (
                  <option value={i} key={i}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                aria-label="Scene timeline"
                type="range"
                min="0"
                max={choice.duration}
                step=".001"
                disabled={!choice.duration}
                ref={timeline}
                onInput={(e) => {
                  play(false)
                  clock.current(+e.target.value)
                }}
              />
              <output ref={counter} />
              <select aria-label="Playback speed" value={rate} onChange={(e) => speed(+e.target.value)}>
                {[0.25, 0.5, 1, 2, 4].map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </div>
            <div className="worldBar settings">
              <label>
                FOV {fov}°
                <input type="range" min="15" max="90" value={fov} onChange={(e) => lens(+e.target.value)} />
              </label>
              {!free && (
                <label>
                  Pan
                  <input
                    aria-label="Parallax"
                    type="range"
                    min="-1"
                    max="1"
                    step=".001"
                    value={pan}
                    onChange={(e) => scroll(+e.target.value)}
                  />
                </label>
              )}
              {!!levels.length && (
                <select
                  aria-label="Terrain overlay"
                  value={code}
                  onChange={(e) => {
                    overlay(e.target.value)
                    release(false)
                  }}
                >
                  <option value="">Background only</option>
                  {levels.map((l) => (
                    <option key={l.id} value={l.code}>
                      {rank(l)} · {l.name}
                    </option>
                  ))}
                </select>
              )}
              {terrain && !free && (
                <button aria-pressed={art} onClick={() => showArt(!art)}>
                  Objects
                </button>
              )}
            </div>
            <p>
              {free
                ? 'Drag to orbit, right-drag to pan and scroll to zoom. Click a mesh to inspect it.'
                : 'Camera position and target come from INTRO. Lens, pan and terrain alignment are estimated.'}
            </p>
            <div className="worldStats">
              <span>{graph.nodes.length} nodes</span>
              <span>
                {view.count} {view.count === 1 ? 'mesh' : 'meshes'}
              </span>
              <span>{tracks.length} active channels</span>
              <button
                onClick={() =>
                  save(
                    current.key + '.json',
                    'data:application/json;charset=utf-8,' +
                      encodeURIComponent(
                        JSON.stringify(graph, (k, v) => (['img', 'data'].includes(k) ? undefined : v), 2),
                      ),
                  )
                }
              >
                <Download />
                Graph JSON
              </button>
            </div>
          </>
        )}
      </div>
      {view && !big && (
        <aside className="worldSide">
          <div className="worldBar">
            <strong>Hierarchy</strong>
            <button onClick={() => hide(new Set())}>Show all</button>
          </div>
          <label className="worldFilter">
            <Search />
            <input
              placeholder="Find node or record ID"
              aria-label="Find scene node"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
          {animated.size > 0 && (
            <select
              className="trackTargets"
              aria-label="Animated node"
              value={animated.has(selected) ? selected : ''}
              onChange={(e) => {
                filter('')
                select(+e.target.value || null)
              }}
            >
              <option value="">Animated nodes · {animated.size}</option>
              {[...animated].map((id) => (
                <option key={id} value={id}>
                  {rig.objects.get(id).name} · #{id}
                </option>
              ))}
            </select>
          )}
          <div className="worldTree">
            {query.trim() ? graph.nodes.map((n) => tree(n.id)) : tree(graph.root)}
          </div>
          {node ? (
            <div className="worldInspect">
              <strong>{node.name}</strong>
              <small>
                {node.type} #{node.id}
                {node.transform ? ' · ' + node.transform.type + ' #' + node.transform.id : ''}
              </small>
              <div>
                World XYZ <output ref={inspect} />
              </div>
              {bindings.length > 0 && (
                <details className="worldKeys" key={selected + choice.name}>
                  <summary>
                    {bindings.length} channels · {bindings.reduce((n, t) => n + t.keys.length, 0)} keys
                  </summary>
                  <div>
                    {bindings.map((t, i) => (
                      <React.Fragment key={i}>
                        <strong>
                          {['', 'UV', 'Position', 'Rotation', 'Scale'][t.attribute]}{' '}
                          {(t.attribute === 1 ? 'UV' : 'XYZ')[t.channel]}
                        </strong>
                        {t.keys.map((k, j) => (
                          <button
                            key={j}
                            disabled={k[4] > choice.duration}
                            title={
                              k[4] > choice.duration
                                ? 'Beyond the recorded clip duration'
                                : 'Seek to this key'
                            }
                            onClick={() => {
                              play(false)
                              clock.current(k[4])
                            }}
                          >
                            <span>{+k[4].toFixed(5)} s</span>
                            <span>{+k[5].toFixed(5)}</span>
                          </button>
                        ))}
                      </React.Fragment>
                    ))}
                  </div>
                </details>
              )}
              {model && (
                <div>
                  Shader #{node.shader} · Geometry #{node.geometry}
                </div>
              )}
              {node.transform?.position && (
                <details>
                  <summary>Stored transform</summary>
                  {['position', 'rotation', 'scale'].map((k) => (
                    <div key={k}>
                      {k} · {vec(node.transform[k])}
                    </div>
                  ))}
                </details>
              )}
              <div className="worldBar">
                <button onClick={() => focus(node.id)}>
                  <LocateFixed />
                  Frame
                </button>
                <button onClick={() => solo(node.id)}>
                  <Focus />
                  Solo
                </button>
                <button onClick={() => select(null)}>Clear</button>
                {texture != null && <button onClick={() => open(list[texture])}>Texture</button>}
                {model && (
                  <button onClick={() => open(model)}>
                    <Box />
                    {node.variant ? 'Geometry' : 'Model'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p>
              {view.count
                ? 'Select a node or click the scene to inspect a mesh.'
                : 'This layout contains locators only. Select a point to inspect its coordinates.'}
            </p>
          )}
        </aside>
      )}
    </div>
  )
}
