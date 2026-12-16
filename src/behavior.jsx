import React, { useEffect, useRef, useState } from 'react'
import {
  Play,
  FlaskConical,
  Volume2,
  VolumeX,
  Pause,
  StepBack,
  StepForward,
  RotateCcw,
  Download,
  ZoomIn,
  ZoomOut,
  Focus,
  Layers,
  ArrowLeft,
  ArrowRight,
  Timer,
  MousePointer2,
} from 'lucide-react'
import { rank } from './util.js'
import { useTerrain } from './level-terrain'
import { ActorStage, useBehaviorData, actorClip } from './actor-stage'
import { behaviorAudio } from './behavior-audio.js'
import { LemmingRun, skills, unit } from '../shared/behavior.js'
import './behavior.css'

const clock = (ms) => Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(2).padStart(5, '0')
const num = (n) => Math.round(n * 100) / 100
const idText = (n) => '#' + String(n).padStart(2, '0')
const names = Object.keys(skills)

export default function Behavior({ list, route, openLab }) {
  const levels = list.filter((a) => a.code)
  const level = levels.find((l) => l.code === route.split('/')[1]) ?? levels[0]
  const data = useBehaviorData(list, level)
  const map = useTerrain(level)
  return (
    <section className="behavior">
      <div className="bhHeading">
        <h2>Lemming behavior</h2>
        <select
          aria-label="Behavior level"
          value={level.code}
          onChange={(e) => (location.hash = 'behavior/' + e.target.value)}
        >
          {levels.map((l) => (
            <option key={l.code} value={l.code}>
              {rank(l)} · {l.name}
            </option>
          ))}
        </select>
      </div>
      {map?.error || data?.error ? (
        <p role="alert">Could not load the level or actor data. {data?.error}</p>
      ) : data && map ? (
        <Lab key={level.code} {...{ level, map, data, openLab }} />
      ) : (
        <p>Reading terrain, motion clips and actor settings…</p>
      )}
    </section>
  )
}

function Lab({ level, map, data, openLab }) {
  const { rules, art } = data
  const create = (lab = false) => {
    const sim = new LemmingRun(level, map, rules, { lab })
    if (!lab) sim.firstLanding()
    return sim
  }
  const [run, setRun] = useState(() => create()),
    [selected, select] = useState(1)
  const [playing, play] = useState(false),
    [rate, speed] = useState(1),
    [overlay, show] = useState(false)
  const [follow, track] = useState(false),
    [zoom, magnify] = useState(1),
    [dir, face] = useState(1)
  const [message, tell] = useState(''),
    [only, filter] = useState(false),
    [refresh, render] = useState(0)
  const [tool, choose] = useState('drop')
  const max = useRef(run.time)
  const audio = useRef()
  const [audible, setAudible] = useState(false)
  useEffect(() => () => audio.current?.close(), [])
  function toggleAudio() {
    if (audio.current) {
      audio.current.close()
      audio.current = null
    } else {
      const error = () => tell('Unable to play the disc sound effects.')
      try {
        audio.current = behaviorAudio(data.sounds, error)
      } catch {
        error()
      }
    }
    setAudible(!!audio.current)
  }
  function playCues(index) {
    if (!audio.current) return
    for (const cue of run.cues.slice(index)) audio.current.play(cue.bank)
  }
  const a = run.actors[selected - 1]
  const update = () => {
    max.current = Math.max(max.current, run.time)
    render((n) => n + 1)
  }
  useEffect(() => {
    if (!playing) return
    let last = performance.now(),
      carry = 0,
      frame
    const tick = (now) => {
      carry += Math.min(200, now - last) * rate
      last = now
      if (carry >= run.dt) {
        const start = run.cues.length
        run.seek(run.time + Math.floor(carry / run.dt) * run.dt)
        playCues(start)
        carry %= run.dt
        update()
      }
      if (run.finished) play(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, rate, run])
  function reset(lab) {
    audio.current?.stop()
    const next = create(lab)
    max.current = next.time
    play(false)
    setRun(next)
    select(1)
    tell('')
    track(false)
    magnify(1)
    filter(false)
    choose('drop')
  }
  function seek(time) {
    play(false)
    audio.current?.stop()
    run.seek(time)
    tell('')
    update()
  }
  function command(input) {
    const start = run.cues.length
    const msg = run.command(input)
    if (msg && input.type === 'skill') audio.current?.play(7)
    playCues(start)
    tell(msg ?? '')
    if (!msg) max.current = run.time
    update()
    return !msg
  }
  function place(x, y, scale) {
    if (run.lab && tool === 'drop') {
      if (command({ type: 'drop', x: Math.floor(x), y: Math.floor(y), dir })) select(run.actors.length)
      return
    }
    const nearest = run.active
      .map((o) => [o.id, Math.hypot(x - o.x, y - o.y + 13)])
      .sort((a, b) => a[1] - b[1])[0]
    if (nearest && nearest[1] < Math.max(28, 26 / scale)) {
      select(nearest[0])
      tell('')
    } else tell('Click a lemming or choose its number in the inspector.')
  }
  function first() {
    seek(0)
    run.firstLanding()
    select(1)
    update()
  }
  const events = (only ? run.events.filter((e) => e.id === selected) : run.events).slice(-80).reverse()
  const trace = () => {
    const blob = new Blob([JSON.stringify(run.trace(), null, 2)], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = level.code + '-behavior.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return (
    <>
      <div className="bhGrid">
        <div className="bhScreen">
          <div className="bhStatus">
            <strong>{run.finished ?? (playing ? 'Running' : 'Paused')}</strong>
            <span>
              Active <b>{run.active.length}</b>
            </span>
            <span>
              Saved{' '}
              <b>
                {run.saved}
                {run.lab ? '' : ' / ' + level.save}
              </b>
            </span>
            <span>
              Lost <b>{run.lost}</b>
            </span>
            {!run.lab && (
              <span>
                Released{' '}
                <b>
                  {run.released} / {level.total}
                </b>
              </span>
            )}
            <output>{clock(run.time)}</output>
          </div>
          <ActorStage {...{ run, art, selected, overlay, follow, place, zoom, refresh }} />
          <div className="bhRow bhTransport">
            <button
              className="bhPlay"
              aria-label={playing ? 'Pause behavior' : 'Play behavior'}
              disabled={!!run.finished}
              onClick={() => play(!playing)}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <button title="Previous 20 ms" disabled={!run.time} onClick={() => seek(run.time - run.dt)}>
              <StepBack />
            </button>
            <button title="Next 20 ms" disabled={!!run.finished} onClick={() => seek(run.time + run.dt)}>
              <StepForward />
            </button>
            <input
              type="range"
              aria-label="Behavior timeline"
              min={0}
              step={run.dt}
              max={run.limit}
              value={run.time}
              onChange={(e) => seek(+e.target.value)}
            />
            <span>{clock(run.limit)}</span>
            <button
              aria-pressed={audible}
              aria-label="Disc sound effects"
              title="Disc sound effects"
              onClick={toggleAudio}
            >
              {audible ? <Volume2 /> : <VolumeX />}
            </button>
            <select aria-label="Behavior speed" value={rate} onChange={(e) => speed(+e.target.value)}>
              {[0.25, 0.5, 1, 2, 4, 8].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </div>
          <div className="bhRow">
            <button onClick={() => seek(0)}>Start</button>
            {!run.lab && (
              <>
                <button
                  onClick={() => {
                    seek(run.firstAt)
                    select(1)
                  }}
                >
                  First release
                </button>
                <button onClick={first}>First landing</button>
              </>
            )}
            <button onClick={() => seek(run.time + 1000)} disabled={!!run.finished}>
              +1 s
            </button>
            <button onClick={() => seek(run.time + 10000)} disabled={!!run.finished}>
              +10 s
            </button>
            <button className="bhGap" aria-pressed={overlay} onClick={() => show(!overlay)}>
              <Layers />
              Collisions
            </button>
            <button title="Zoom out" disabled={zoom === 1} onClick={() => magnify(Math.max(1, zoom / 2))}>
              <ZoomOut />
            </button>
            <button title="Zoom in" disabled={zoom === 8} onClick={() => magnify(Math.min(8, zoom * 2))}>
              <ZoomIn />
            </button>
            <button
              aria-pressed={follow}
              onClick={() => {
                track(!follow)
                if (!follow) magnify(Math.max(zoom, 4))
              }}
            >
              <Focus />
              Follow
            </button>
          </div>
          <div className="bhSkills">
            {names.map((skill) => (
              <button
                key={skill}
                aria-label={skill}
                disabled={!a || !!a.out || !!run.finished || (!run.lab && !run.stock[skill])}
                onClick={() => command({ skill, id: selected, type: 'skill' })}
              >
                {skill}
                <b>{run.lab ? '∞' : run.stock[skill]}</b>
              </button>
            ))}
          </div>
          <p role="status">
            {message ||
              (!run.lab && a?.out === 'Splat' && run.stock.Floater
                ? 'Rewind to First release and assign Floater before impact.'
                : run.time < max.current
                  ? 'Replaying recorded inputs. A new action replaces later inputs.'
                  : run.lab && tool === 'drop'
                    ? 'Click in the air to add a lemming. Switch to Select to inspect a different one.'
                    : 'Select a lemming, then assign a skill. Drag to pan when zoomed. Follow locks the view to the selected lemming.')}
          </p>
          {overlay && (
            <p className="bhLegend">
              <span>Exit</span>
              <span>Hazard</span>
              <span>Steel</span>
              <span>One-way</span>
              <span>Blocker</span>
              <span>Script probe</span>
            </p>
          )}
          <div className="bhRow bhConfig">
            <button
              aria-pressed={!run.lab}
              onClick={() => {
                if (run.lab) reset(false)
              }}
            >
              Level run
            </button>
            <button
              aria-pressed={run.lab}
              onClick={() => {
                if (!run.lab) reset(true)
              }}
            >
              Sandbox
            </button>
            {run.lab ? (
              <>
                <button aria-pressed={tool === 'drop'} onClick={() => choose('drop')}>
                  Drop
                </button>
                <button aria-pressed={tool === 'select'} onClick={() => choose('select')}>
                  <MousePointer2 />
                  Select
                </button>
                <button title="Change drop direction" onClick={() => face(-dir)}>
                  {dir === 1 ? <ArrowRight /> : <ArrowLeft />}
                </button>
              </>
            ) : (
              <label>
                Release {run.rate}
                <input
                  aria-label="Release rate"
                  type="range"
                  min={+level.data.MinSpawnRate}
                  max="99"
                  disabled={+level.data.MinSpawnRate === 99 || !!run.finished}
                  value={run.rate}
                  onChange={(e) => command({ type: 'rate', rate: +e.target.value })}
                />
              </label>
            )}
            <button
              disabled={!!run.finished || run.nuking || !run.active.length}
              onClick={() => command({ type: 'nuke' })}
            >
              <Timer />
              Nuke
            </button>
            <button
              title="Reset run and clear recorded inputs"
              className="bhGap"
              onClick={() => reset(run.lab)}
            >
              <RotateCcw />
              Reset
            </button>
          </div>
          {!run.lab &&
            !run.nuking &&
            !run.finished &&
            run.released < level.total &&
            (run.lastRelease ?? run.firstAt) + (level.total - Math.max(1, run.released)) * run.interval >
              run.limit && (
              <p className="bhWarning">
                At this release rate, time will run out before all {level.total} lemmings emerge.
              </p>
            )}
        </div>
        <aside className="bhSide">
          <div className="bhRow">
            <strong>Inspector</strong>
            <button
              onClick={() =>
                openLab({
                  level: level.code,
                  time: run.time,
                  selected,
                  lab: run.lab,
                  tickMs: run.dt,
                  commands: run.commands,
                })
              }
            >
              <FlaskConical />
              Open in lab
            </button>
            <button className="bhGap" onClick={trace}>
              <Download />
              Trace JSON
            </button>
          </div>
          <select
            value={a?.id ?? ''}
            aria-label="Selected lemming"
            onChange={(e) => {
              select(+e.target.value)
              tell('')
            }}
          >
            {!a && <option value="">No lemming selected</option>}
            {run.actors.map((o) => (
              <option value={o.id} key={o.id}>
                {idText(o.id)} · {o.out ?? o.state} · {o.dir === 1 ? 'Right' : 'Left'}
              </option>
            ))}
          </select>
          {a ? (
            <dl>
              <dt>State</dt>
              <dd>
                {a.out ?? a.state}
                {!a.out && ' · ' + a.native}
              </dd>
              <dt>Feet X, Y</dt>
              <dd>
                {num(a.x)}, {num(a.y)}
              </dd>
              {!a.out && ['Fall', 'Float'].includes(a.state) && (
                <>
                  <dt>Drop</dt>
                  <dd>{num(a.y - a.fallY)} px</dd>
                  <dt>{a.floater ? 'Umbrella' : 'Fatal above'}</dt>
                  <dd>{num((a.floater ? run.cfg.UmbrellaHeight : run.cfg.MaxFallingHeight) / unit)} px</dd>
                </>
              )}
              <dt>Animation</dt>
              <dd>{actorClip(a)?.split(' · ').at(-1) ?? '—'}</dd>
              <dt>Abilities</dt>
              <dd>{[a.climber && 'Climb', a.floater && 'Float'].filter(Boolean).join(' + ') || 'None'}</dd>
              {a.bombAt && !a.out && (
                <>
                  <dt>Fuse</dt>
                  <dd>{clock(a.bombAt - run.time)}</dd>
                </>
              )}
              {a.vm && (
                <>
                  <dt>Script</dt>
                  <dd>
                    Cycle {a.vm.state.cycle} · {Math.round(a.vm.state.time * 100)}%
                  </dd>
                </>
              )}
            </dl>
          ) : (
            <p>
              {run.lab
                ? 'Drop a test lemming to begin.'
                : 'The first lemming will emerge after the entrance opens.'}
            </p>
          )}
          <div className="bhRow bhEvents">
            <strong>Transitions</strong>
            <button className="bhGap" aria-pressed={only} onClick={() => filter(!only)}>
              Selected only
            </button>
          </div>
          <div className="bhLog">
            {!events.length && <p>No transitions yet.</p>}
            {events.map((e, i) => (
              <button
                key={i}
                onClick={() => {
                  seek(e.ms)
                  if (e.id) select(e.id)
                }}
              >
                <time>{clock(e.ms)}</time>
                <b>{e.id ? idText(e.id) : '—'}</b>
                <span>
                  {e.reason}
                  <small>{e.state}</small>
                </span>
              </button>
            ))}
          </div>
        </aside>
      </div>
      <p>
        Reconstructed at {1000 / run.dt} Hz from UCES-00109. Clip timing, trap resets and edge contacts are
        estimates. Level runs open at the first landing. Sandbox uses unlimited skills and manual drops. Reset
        or switching modes clears the trace.
      </p>
    </>
  )
}
