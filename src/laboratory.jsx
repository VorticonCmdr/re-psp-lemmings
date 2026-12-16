import React, { useEffect, useRef, useState } from 'react'
import {
  Play,
  Pause,
  StepForward,
  StepBack,
  ZoomIn,
  ZoomOut,
  Focus,
  Layers,
  Route,
  Save,
  FolderOpen,
  Upload,
  Download,
  Undo2,
  Redo2,
  MousePointer2,
  SquareDashed,
  SquarePlus,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Timer,
  RotateCcw,
} from 'lucide-react'
import { rank, url } from './util'
import { decodeTerrain, materialAt, solidAt } from '../shared/terrain'
import { LemmingRun, skills } from '../shared/behavior'
import { Experiment, emptyPlan, format, readExperiment } from '../shared/lab'
import { useTerrain } from './level-terrain'
import { ActorStage, useBehaviorData } from './actor-stage'
import { Library, Notebook, clock, describe } from './lab-panels'
import './laboratory.css'

function setup(level, map, rules, example) {
  const lab = example === 'bridge' || example === 'manual'
  const opening = new LemmingRun(level, map, rules, { lab })
  opening.firstLanding()
  const raw = {
    format,
    level: level.code,
    time: opening.time,
    lab,
    reference: emptyPlan(),
    trial: emptyPlan(),
    name: level.name,
  }
  if (example === 'dig' && level.code === 'fun001') {
    raw.name = 'One digger'
    raw.trial.commands.push({ type: 'skill', id: 1, skill: 'Digger', ms: opening.time })
    raw.time = 35500
  }
  if (example === 'float' && level.code === 'fun002') {
    raw.name = 'The long fall'
    raw.trial.commands.push({ type: 'skill', id: 1, skill: 'Floater', ms: opening.time })
    raw.time = 19140
  }
  if (example === 'bridge' && level.code === 'fun001') {
    raw.name = 'Two builders'
    raw.reference.commands = raw.trial.commands = [
      { type: 'drop', x: 736, y: 220, dir: 1, ms: 0 },
      { type: 'skill', id: 1, skill: 'Builder', ms: 20 },
    ]
    raw.trial.builder = 'Draft 1'
    raw.time = 7000
  }
  return raw
}

export default function Laboratory({ list, route, input, open }) {
  const [, code, example] = route.split('/')
  const levels = list.filter((a) => a.code)
  const level = levels.find((l) => l.code === code) ?? levels[0]
  const data = useBehaviorData(list, level)
  const map = useTerrain(level)
  const [serial, reset] = useState(0)
  const initial = example === 'trial' && input?.level === code ? input : null

  const go = (value) => {
    const hash = '#lab/' + value
    if (location.hash === hash) reset((n) => n + 1)
    else location.hash = hash
  }
  async function load(raw) {
    const l = levels.find((a) => a.code === raw?.level)
    if (!l) throw Error('Unknown level. Choose an experiment or Behavior trace from this disc.')
    const terrain =
      l === level ? map : decodeTerrain(new Uint8Array(await (await fetch(url(l, 'raw'))).arrayBuffer()), l)
    const sim = new LemmingRun(l, terrain, data.rules, { lab: raw.lab })
    const checked = readExperiment(raw, l, terrain, sim.limit)
    reset((n) => n + 1)
    open(checked)
  }
  return (
    <section className="lx">
      {map?.error || data?.error ? (
        <p role="alert">Could not load the ISO data. {data?.error}</p>
      ) : !map || !data ? (
        <p>Loading terrain and lemming animations…</p>
      ) : (
        <Bench
          key={route + ':' + serial}
          {...{ level, levels, map, data, go, load, initial }}
          example={code ? example : 'dig'}
        />
      )}
    </section>
  )
}

function Bench({ level, levels, map, data, initial, example, go, load }) {
  const [sim] = useState(
    () => new Experiment(level, map, data.rules, initial ?? setup(level, map, data.rules, example)),
  )
  const [refresh, render] = useState(0)
  const [playing, play] = useState(false),
    [rate, speed] = useState(1),
    [stop, breakpoint] = useState('')
  const [tool, choose] = useState(sim.lab && sim.b.actors.length === 0 ? 'drop' : 'select')
  const [dir, face] = useState(1),
    [zoom, magnify] = useState(1),
    [follow, track] = useState(false)
  const [overlay, show] = useState(false),
    [paths, trail] = useState(true),
    [view, compare] = useState('Both')
  const [tab, setTab] = useState('Inputs'),
    [message, tell] = useState(''),
    [modal, dialog] = useState('')
  const probe = useRef(),
    file = useRef()
  const { a, b, selected, time, limit } = sim
  const readOnly = view === 'A',
    visible = readOnly ? a : b
  const actor = b.actors[selected - 1]
  const update = () => render((n) => n + 1)
  const pause = () => play(false)
  function act(fn, note = '') {
    pause()
    try {
      fn()
      tell(note)
    } catch (e) {
      tell(e.message)
    }
    update()
  }
  const seek = (ms, id) =>
    act(() => {
      if (id) sim.selected = id
      sim.seek(ms)
    })
  function submit(c) {
    if (readOnly) return tell('Choose B or Both to change the trial.')
    act(() => {
      if (sim.time > b.time || b.finished) throw Error('Trial ended. Rewind to an earlier tick.')
      sim.edit(c)
      if (c.type === 'drop') sim.selected = sim.b.actors.length
      setTab('Inputs')
    })
  }
  function select(id) {
    sim.selected = id
    tell('')
    update()
  }
  function place(x, y, scale) {
    if (tool === 'drop' && !readOnly) return submit({ type: 'drop', x: Math.floor(x), y: Math.floor(y), dir })
    const nearest = visible.active
      .map((o) => [o.id, Math.hypot(x - o.x, y - o.y + 13)])
      .sort((a, b) => a[1] - b[1])[0]
    if (nearest && nearest[1] < Math.max(26, 24 / scale)) select(nearest[0])
    else tell('Click a lemming or choose its number under Compare runs.')
  }
  function inspect(x, y) {
    if (!probe.current) return
    const inside = x >= 0 && y >= 0 && x < map.width && y < map.height
    const kind = ['Terrain', 'Steel', 'One-way ←', 'One-way →'][materialAt(visible.map, x, y)]
    const label = (run) => (solidAt(run.map, x, y) ? kind : 'Air')
    const material =
      view === 'Both' && label(a) !== label(b) ? 'A ' + label(a) + ' · B ' + label(b) : label(visible)
    probe.current.textContent = inside ? x + ', ' + y + ' · ' + material : ''
  }
  function toggle() {
    if (!playing && (sim.time >= limit || (sim.a.finished && sim.b.finished))) sim.seek(0)
    tell('')
    play(!playing)
  }
  useEffect(() => {
    if (!playing) return
    let last = performance.now(),
      carry = 0,
      frame
    const tick = (now) => {
      carry += Math.min(200, now - last) * rate
      last = now
      if (carry >= 20) {
        const hit = sim.advance(Math.floor(carry / 20) * 20, stop)
        carry %= 20
        update()
        if (hit) {
          pause()
          if (stop === 'operation') setTab('Actor')
          tell(
            sim.time === limit
              ? 'Time limit reached.'
              : stop === 'difference' && sim.different
                ? 'The selected actors differ at ' + clock(sim.time) + '.'
                : (sim.b.finished ?? 'Paused at the next matching tick.'),
          )
          return
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, rate, stop, sim])
  useEffect(() => {
    function key(e) {
      if (
        modal ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.target.closest('input,select,textarea,[contenteditable]')
      )
        return
      if (e.code === 'Space' && !e.target.closest('button')) toggle()
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
        seek(sim.time + (e.shiftKey ? 1000 : 20) * (e.key === 'ArrowRight' ? 1 : -1))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(sim.save(), null, 2)], { type: 'application/json' }),
    )
    link.download = level.code + '-experiment.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  async function upload(f) {
    if (!f) return
    pause()
    try {
      if (f.size > 16 * 1024 * 1024) throw Error('Choose a JSON file smaller than 16 MB.')
      await load(JSON.parse(await f.text()))
    } catch (e) {
      tell('Import failed. ' + e.message)
    }
  }
  const lab = {
    tool: readOnly ? 'select' : tool,
    pause,
    paths,
    probe: inspect,
    color: readOnly ? '#56dcff' : '#b8ff6d',
    ghost: view === 'Both' ? a : null,
    draw: (rect) => submit({ type: 'terrain', rect, solid: tool === 'add' }),
  }
  const hint =
    stop === 'difference' && sim.different
      ? 'The selected actors already differ. Rewind to Start and play to find their first difference.'
      : readOnly
        ? 'Viewing reference A. Switch to Both or B to edit the trial.'
        : tool === 'drop'
          ? 'Click in the air to drop a lemming into trial B.'
          : tool === 'add' || tool === 'cut'
            ? 'Drag a rectangle to ' +
              (tool === 'add' ? 'add solid terrain' : 'remove terrain') +
              ' in trial B. This overrides material protection.'
            : view === 'Both'
              ? 'Cyan shows the selected lemming in A. The green marker and terrain show trial B.'
              : 'Select a lemming, then assign a skill. Drag to pan when zoomed.'
  return (
    <>
      <div className="lxBar lxRow">
        <h2>Simulation lab</h2>
        <select aria-label="Lab level" value={level.code} onChange={(e) => go(e.target.value)}>
          {levels.map((l) => (
            <option key={l.code} value={l.code}>
              {rank(l)} · {l.name}
            </option>
          ))}
        </select>
        <select value="" aria-label="Load example" onChange={(e) => go(e.target.value)}>
          <option disabled value="">
            Examples
          </option>
          <option value="fun001/dig">One digger</option>
          <option value="fun002/float">The long fall</option>
          <option value="fun001/bridge">Two builders</option>
        </select>
        <button
          className="lxPush"
          onClick={() => {
            pause()
            dialog('files')
          }}
        >
          <FolderOpen />
          Library
        </button>
        <button
          onClick={() => {
            pause()
            dialog('save')
          }}
          className="lxAction"
        >
          <Save />
          Save
        </button>
        <button title="Export experiment JSON" aria-label="Export experiment JSON" onClick={download}>
          <Download />
        </button>
        <button
          title="Import experiment or Behavior trace"
          aria-label="Import JSON"
          onClick={() => file.current.click()}
        >
          <Upload />
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            upload(e.target.files[0])
            e.target.value = ''
          }}
        />
      </div>
      <div className="lxGrid">
        <div className="lxCard">
          <div className="lxRow lxTools">
            <div className="lxGroup">
              {['Both', 'A', 'B'].map((v) => (
                <button
                  key={v}
                  title={
                    v === 'Both' ? 'Overlay reference on trial' : v === 'A' ? 'View reference' : 'View trial'
                  }
                  aria-pressed={view === v}
                  onClick={() => {
                    compare(v)
                    tell('')
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
            <button aria-pressed={paths} onClick={() => trail(!paths)}>
              <Route />
              Paths
            </button>
            <button aria-pressed={overlay} onClick={() => show(!overlay)}>
              <Layers />
              Collisions
            </button>
            <button
              className="lxPush"
              aria-pressed={follow}
              onClick={() => {
                track(!follow)
                if (!follow) magnify(Math.max(zoom, 4))
              }}
            >
              <Focus />
              Follow
            </button>
            <button title="Zoom out" disabled={zoom === 1} onClick={() => magnify(zoom / 2)}>
              <ZoomOut />
            </button>
            <button title="Zoom in" disabled={zoom === 8} onClick={() => magnify(zoom * 2)}>
              <ZoomIn />
            </button>
          </div>
          <div className="lxStage" data-tool={lab.tool}>
            <ActorStage
              run={visible}
              art={data.art}
              {...{ selected, overlay, follow, place, zoom, refresh, lab }}
            />
            <span className="lxBadge">
              <i className={playing ? 'live' : ''} />
              {playing ? 'Running' : (visible.finished ?? 'Paused')} · {sim.name}
            </span>
            <output ref={probe} />
          </div>
          <div className="lxTime">
            <div className="lxRow">
              <button className="lxAction" aria-label={playing ? 'Pause lab' : 'Play lab'} onClick={toggle}>
                {playing ? <Pause /> : <Play />}
              </button>
              <button title="Back 20 ms" disabled={!time} onClick={() => seek(time - 20)}>
                <StepBack />
              </button>
              <button title="Forward 20 ms" disabled={time >= limit} onClick={() => seek(time + 20)}>
                <StepForward />
              </button>
              <output>
                {clock(time)} <small>/ {clock(limit)}</small>
              </output>
              <select aria-label="Lab speed" value={rate} onChange={(e) => speed(+e.target.value)}>
                {[0.25, 0.5, 1, 2, 4, 8, 16].map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
              <select
                className="lxPush"
                aria-label="Pause on"
                value={stop}
                onChange={(e) => breakpoint(e.target.value)}
              >
                <option value="">Pause on…</option>
                <option value="difference">A / B difference</option>
                <option value="selected">Actor event</option>
                <option value="operation">Script operation</option>
                <option value="terrain">Terrain edit</option>
                <option value="input">Trial input</option>
                <option value="outcome">Rescue or loss</option>
              </select>
            </div>
            <div className="lxRail" style={{ '--progress': (100 * time) / limit + '%' }}>
              <input
                aria-label="Lab timeline"
                type="range"
                min={0}
                step={20}
                max={limit}
                value={time}
                onChange={(e) => seek(+e.target.value)}
              />
              {sim.trial.commands.map((c, i) => (
                <button
                  key={i}
                  style={{ left: (100 * c.ms) / limit + '%' }}
                  title={clock(c.ms) + ' · ' + describe(c)}
                  onClick={() => seek(c.ms, c.id)}
                />
              ))}
            </div>
            <div className="lxRow lxJumps">
              <button onClick={() => seek(0)}>Start</button>
              {!sim.lab && <button onClick={() => act(() => sim.firstLanding())}>First landing</button>}
              <button disabled={!time} onClick={() => seek(time - 1000)}>
                −1 s
              </button>
              <button onClick={() => seek(time + 1000)}>+1 s</button>
              <button onClick={() => seek(time + 10000)}>+10 s</button>
              <button
                className="lxPush"
                title="Undo trial edit"
                disabled={!sim.history.length}
                onClick={() => act(() => sim.undo())}
              >
                <Undo2 />
                Undo
              </button>
              <button
                title="Redo trial edit"
                disabled={!sim.future.length}
                onClick={() => act(() => sim.undo(true))}
              >
                <Redo2 />
                Redo
              </button>
            </div>
          </div>
          <div className="lxRow lxEdit">
            <select
              aria-label="Experiment mode"
              value={sim.lab ? 'manual' : 'level'}
              onChange={(e) => go(level.code + (e.target.value === 'manual' ? '/manual' : ''))}
            >
              <option value="level">Level run</option>
              <option value="manual">Manual drops</option>
            </select>
            {['select', ...(sim.lab ? ['drop'] : []), 'add', 'cut'].map((t, i) => {
              const [Icon, label] = {
                select: [MousePointer2, 'Select'],
                drop: [ArrowDownToLine, 'Drop'],
                add: [SquarePlus, 'Add'],
                cut: [SquareDashed, 'Cut'],
              }[t]
              return (
                <button
                  key={t}
                  aria-pressed={lab.tool === t}
                  disabled={readOnly && i > 0}
                  onClick={() => {
                    choose(t)
                    tell('')
                  }}
                >
                  <Icon />
                  {label}
                </button>
              )
            })}
            {sim.lab ? (
              <button title="Reverse drop direction" onClick={() => face(-dir)}>
                {dir === 1 ? <ArrowRight /> : <ArrowLeft />}
              </button>
            ) : (
              <label className="lxRow">
                Release{' '}
                <input
                  aria-label="Trial release rate"
                  type="number"
                  key={b.rate}
                  min={+level.data.MinSpawnRate}
                  max={99}
                  disabled={readOnly || +level.data.MinSpawnRate === 99}
                  defaultValue={b.rate}
                  onFocus={pause}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.target.blur()
                  }}
                  onBlur={(e) => {
                    const n = e.target.valueAsNumber
                    e.target.value = b.rate
                    if (n !== b.rate) submit({ type: 'rate', rate: n })
                  }}
                />
              </label>
            )}
            <button
              className="lxPush"
              title="Group countdown"
              aria-label="Group countdown"
              disabled={readOnly || b.finished != null || b.nuking || !b.active.length}
              onClick={() => submit({ type: 'nuke' })}
            >
              <Timer />
            </button>
            <button
              title="New experiment on this level"
              onClick={() => go(level.code + (sim.lab ? '/manual' : ''))}
            >
              <RotateCcw />
              New
            </button>
          </div>
          <div className="lxSkills">
            {Object.keys(skills).map((skill) => (
              <button
                aria-label={skill}
                key={skill}
                disabled={readOnly || !actor || !!actor.out || !!b.finished || (!sim.lab && !b.stock[skill])}
                onClick={() => submit({ type: 'skill', id: selected, skill })}
              >
                {skill}
                <strong>{sim.lab ? '∞' : b.stock[skill]}</strong>
              </button>
            ))}
          </div>
          <p role="status" className={message ? 'lxNotice' : ''}>
            {message || hint}
          </p>
        </div>
        <Notebook {...{ sim, act, seek, select, tab, setTab, pause }} />
      </div>
      <p className="lxFoot">
        50 Hz reconstruction · UCES-00109 · Arrow keys step one tick, Shift steps one second. Space plays or
        pauses outside controls. New, changing mode or loading another run replaces unsaved work.
      </p>
      {modal && (
        <Library
          mode={modal}
          sim={sim}
          close={(msg) => {
            dialog('')
            tell(msg ?? '')
          }}
          load={async (f) => {
            try {
              await load(f)
            } catch (e) {
              dialog('')
              tell(e.message)
            }
          }}
        />
      )}
    </>
  )
}
