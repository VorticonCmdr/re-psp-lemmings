import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Play,
  Pause,
  StepBack,
  StepForward,
  SkipBack,
  SkipForward,
  RotateCcw,
  Repeat2,
  Volume2,
  VolumeX,
  GitCompareArrows,
  Download,
  Check,
  Scan,
  Grid2X2,
  Layers,
  FileCode2,
  ListOrdered,
  ArrowRight,
} from 'lucide-react'
import { replay, instructions, editProgram } from '../shared/utility'
import { SkillStage, useSkillArt, poseFrame } from './skill-stage'
import { LevelTerrain, useTerrain } from './level-terrain'
import { surface } from '../shared/terrain'
import { url } from './util'
import './scripts.css'

const skills = ['Builder', 'Basher', 'Digger', 'Miner']
const labels = {
  anim: 'Animation',
  removeland: 'Cut terrain',
  graphicaloffset: 'Graphic offset',
  particlefx: 'Particles',
  soundfx: 'Sound',
  movelemming: 'Move',
}
const operations = { PLACE_BRICK: 'Place brick', CHECK_HOTSPOT: 'Check hotspot', CHECK_BRICK: 'Check brick' }
const hasCheck = (p) => p.events.some((e) => e.ops.some((o) => o.value === 'CHECK_HOTSPOT'))
function saveTrace(program, state, options) {
  const data = JSON.stringify(
    {
      skill: program.skill,
      version: program.version,
      source: program.edited ? 'Local edit' : 'Common/utilityscripts.txt',
      editedScript: program.edited ? program.source : undefined,
      firstLine: program.first,
      byteOffset: program.edited ? undefined : program.start,
      hotspot: program.hotspot,
      stop: program.stop,
      mode: options.mode,
      facing: options.facing,
      speed: program.speed,
      cycle: state.cycle,
      reason: state.reason,
      checks: state.checks,
      terrain: { level: state.level, base: state.base, edits: state.edits },
      effects: state.effects,
      sounds: state.sounds,
      cycleTime: state.time,
      commands: state.trace,
    },
    null,
    2,
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  a.download = revision(program) + '-trace.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const percent = (t) => Number((t * 100).toFixed(2)) + '%'
const number = (n) => Number(n.toFixed(5))
const revision = (p) => (p.version === 'Release' ? p.skill.toLowerCase() : 'builder-' + p.version.slice(-1))
const timesFor = (group) =>
  [...new Set(group.flatMap((p) => p.events.map((e) => e.at)))].sort((a, b) => a - b)

function Editor({ program, apply }) {
  const [text, setText] = useState(() =>
    program.version === 'Release' || program.edited ? program.source : program.source.replace(/^\/\//gm, ''),
  )
  const [error, setError] = useState('')
  return (
    <div className="scriptEditor">
      <p>Local copy · Changes last until you leave Scripts.</p>
      <textarea
        aria-label="Script editor"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        maxLength={16384}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setError('')
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div>
        <button onClick={() => apply(null)}>Restore original</button>
        <button
          className="scriptPlay"
          onClick={() => {
            try {
              apply(editProgram(program, text))
            } catch (e) {
              setError(e.message)
            }
          }}
        >
          Apply &amp; run
        </button>
      </div>
    </div>
  )
}

function Trace({ program, state, seek, mode, changeMode, apply }) {
  const ref = useRef()
  const active = program.events[state.index]
  const lines = program.source.split(/\r?\n/)
  const opLines = new Map(state.trace.filter((x) => x.cycle === state.cycle).map((x) => [x.line, x]))
  useEffect(() => {
    if (mode === 'edit') return
    const el = ref.current,
      target = el.querySelector('[aria-current=true]')
    if (!target) {
      el.scrollTop = 0
      return
    }
    const y = target.offsetTop
    if (y < el.scrollTop + 16 || y + target.offsetHeight > el.scrollTop + el.clientHeight - 32)
      el.scrollTop = Math.max(0, y - el.clientHeight * 0.28)
  }, [mode, state.index, state.cycle, program])
  return (
    <aside className="scriptTrace scriptPanel">
      <div className="traceTabs">
        <button aria-pressed={mode === 'trace'} onClick={() => changeMode('trace')}>
          <ListOrdered />
          Execution trace
        </button>
        <button aria-pressed={mode === 'source'} onClick={() => changeMode('source')}>
          <FileCode2 />
          Source
        </button>
        <button aria-pressed={mode === 'edit'} onClick={() => changeMode('edit')}>
          Edit
        </button>
      </div>
      {mode === 'edit' ? (
        <Editor key={revision(program)} program={program} apply={apply} />
      ) : (
        <>
          <div className="traceRows" ref={ref}>
            {mode === 'trace' ? (
              program.events.map((ev, i) => {
                const done = i <= state.index,
                  active = i === state.index
                return (
                  <button
                    key={i}
                    className={'traceEvent ' + (done ? 'done' : '')}
                    aria-current={active}
                    onClick={() => seek(ev.at)}
                  >
                    <span className="traceTime">{percent(ev.at)}</span>
                    <span>
                      {instructions(ev).map((o) => (
                        <span
                          className={'command ' + (done && !opLines.has(o.line) ? 'skipped' : '')}
                          key={o.line}
                        >
                          {o.key === 'operation' ? (
                            operations[o.value]
                          ) : (
                            <>
                              {labels[o.key]} <code>{o.value}</code>
                            </>
                          )}
                          {done &&
                            o.key === 'operation' &&
                            o.value.startsWith('CHECK') &&
                            opLines.has(o.line) && <small>{opLines.get(o.line).reason || 'Passed'}</small>}
                        </span>
                      ))}
                      <small>
                        Line {ev.line}
                        {ev.sourceAt !== ev.at ? ' · Source ' + percent(ev.sourceAt) : ''}
                        {active && state.halted ? ' · Stopped' : ''}
                      </small>
                    </span>
                    {done && (active ? <ArrowRight /> : <Check />)}
                  </button>
                )
              })
            ) : (
              <div className="scriptCode">
                {lines.map((raw, i) => {
                  const line = i + program.first
                  const content =
                    program.version === 'Release' || program.edited ? raw : raw.replace(/^\/\//, '')
                  const comment = content.trim().startsWith('//')
                  const ev = program.events.findLast((e) => e.line <= line)
                  return (
                    <button
                      key={line}
                      className={
                        comment
                          ? 'comment'
                          : line === active?.line ||
                              active?.ops.some((o) => o.line === line && opLines.has(line))
                            ? 'atLine'
                            : ''
                      }
                      aria-current={line === active?.line}
                      onClick={() => seek(ev?.at ?? 0)}
                    >
                      <span>{line}</span>
                      <code>{raw || ' '}</code>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <div className="traceFoot">
            {mode === 'trace' ? (
              <>
                <span>
                  {state.trace.length} {state.trace.length === 1 ? 'command' : 'commands'} run
                </span>
                <span>Cycle {state.cycle}</span>
              </>
            ) : (
              <>
                <span>
                  Lines {program.first}–{program.first + lines.length - 1}
                </span>
                <span>Click a line to seek</span>
              </>
            )}
          </div>
        </>
      )}{' '}
    </aside>
  )
}

function Transport({
  restart,
  times,
  frameCount,
  clock,
  seek,
  end,
  playing,
  setPlaying,
  loop,
  setLoop,
  speed,
  setSpeed,
}) {
  const prev = times.findLast((t) => t < clock - 1e-7),
    next = times.find((t) => t > clock + 1e-7)
  const frame = Math.floor(clock * (frameCount - 1) + 1e-7)
  return (
    <div className="transport">
      <div className="scrubber">
        <div className="scriptTicks">
          {times.map((t) => (
            <i key={t} className={t <= clock ? 'passed' : ''} style={{ left: percent(t) }} />
          ))}
        </div>
        <input
          type="range"
          min="0"
          max="1"
          step=".0001"
          value={clock}
          aria-label="Script progress"
          aria-valuetext={percent(clock)}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      <div className="playRow">
        <button title="Restart" onClick={restart}>
          <RotateCcw />
        </button>
        <button title="Previous event" disabled={prev == null} onClick={() => seek(prev)}>
          <SkipBack />
        </button>
        <button title="Previous frame" disabled={!clock} onClick={() => seek((frame - 1) / (frameCount - 1))}>
          <StepBack />
        </button>
        <button
          className="scriptPlay"
          disabled={end === 0}
          title={playing ? 'Pause script' : 'Play script'}
          onClick={() => {
            if (clock >= end) restart()
            setPlaying(!playing)
          }}
        >
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button
          title="Next frame"
          disabled={clock >= end}
          onClick={() => seek((frame + 1) / (frameCount - 1))}
        >
          <StepForward />
        </button>
        <button title="Next event" disabled={next == null || clock >= end} onClick={() => seek(next)}>
          <SkipForward />
        </button>
        <output>{percent(clock)}</output>
        <button title="Continue across cycles" aria-pressed={loop} onClick={() => setLoop(!loop)}>
          <Repeat2 />
        </button>
        <select aria-label="Script speed" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
          {[0.1, 0.25, 0.5, 1, 2].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
function Comparison({ variants, active, pick, seek, clock }) {
  const times = timesFor(variants)
  const latest = times.findLast((t) => t <= clock)
  return (
    <div className="scriptPanel differences">
      <h3>Builder changes</h3>
      <p>
        Draft numbers follow file order. Both drafts are commented out. Select any time to inspect all three.
      </p>
      <table>
        <thead>
          <tr>
            <th>Cycle</th>
            {variants.map((p) => (
              <th key={p.version}>
                <button aria-pressed={p === active} onClick={() => pick(p)}>
                  {p.version}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Hotspot</th>
            {variants.map((p) => (
              <td key={p.version}>{p.hotspot.join(', ')}</td>
            ))}
          </tr>
          {times.map((t) => (
            <tr key={t} aria-current={t === latest}>
              <th>
                <button onClick={() => seek(t)}>{percent(t)}</button>
              </th>
              {variants.map((p) => {
                const ev = p.events.find((e) => e.at === t)
                return (
                  <td key={p.version}>
                    {ev ? (
                      <button
                        onClick={() => {
                          pick(p)
                          seek(t)
                        }}
                      >
                        {ev.ops
                          .map((op) => operations[op.value] || labels[op.key] + ' ' + op.value)
                          .join(' · ')}
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ScriptInspector({ list, initial, open }) {
  const originals = useMemo(() => list.flatMap((a) => a.programs || []), [list])
  const [copies, setCopies] = useState({})
  const programs = useMemo(() => originals.map((p) => copies[revision(p)] ?? p), [originals, copies])
  const builder = useMemo(() => programs.filter((p) => p.skill === 'Builder'), [programs])
  const [program, pick] = useState(() => programs.find((p) => revision(p) === initial) || builder[0])
  const [compare, compareAll] = useState(initial === 'compare')
  const [clock, setClock] = useState(0),
    [playing, setPlaying] = useState(false),
    [loop, setLoop] = useState(true),
    [speed, setSpeed] = useState(0.5)
  const levels = useMemo(() => list.filter((a) => a.group === 'Levels'), [list])
  const [, , initialCode, initialX, initialY, initialFacing] = location.hash.split('/')
  const [code, setCode] = useState(() => levels.find((l) => l.code === initialCode)?.code)
  const [position, setPosition] = useState(() =>
    /^\d+$/.test(initialX) && /^\d+$/.test(initialY) ? [+initialX, +initialY] : null,
  )
  const [controls, toggle] = useState({
    hotspot: true,
    changes: true,
    grid: false,
    showRegions: true,
    mode: code ? 'level' : 'terrain',
    facing: initialFacing === 'left' ? 'left' : 'right',
    audio: false,
  })
  const [requestedCycle, setCycle] = useState(1)
  const [mode, changeMode] = useState('trace')
  function apply(copy) {
    const id = revision(program)
    setCopies({ ...copies, [id]: copy })
    pick(copy ?? originals.find((p) => revision(p) === id))
    changeMode('trace')
    restart()
    setPlaying(!!copy)
  }
  const level = controls.mode === 'level' ? (levels.find((l) => l.code === code) ?? levels[0]) : null
  const loaded = useTerrain(level)
  const map = loaded?.error ? null : loaded
  const start = useMemo(
    () =>
      map
        ? position && position[0] < map.width && position[1] < map.height
          ? position
          : surface(map, ...map.entrances[0], true)
        : null,
    [map, position],
  )
  const options = { ...controls, map, start }
  const art = useSkillArt(list, level?.theme)
  useEffect(() => {
    const suffix = level
      ? '/' + level.code + (start ? '/' + start.join('/') + '/' + controls.facing : '')
      : ''
    history.replaceState(null, '', '#scripts/' + (compare ? 'compare' : revision(program)) + suffix)
  }, [level, start, controls.facing, program, compare])

  const original = list.find((a) => a.group === 'Data' && a.name === 'utilityscripts.txt')
  const group = useMemo(() => (compare ? builder : [program]), [compare, builder, program])
  const run = useMemo(
    () => ({ map, start, mode: controls.mode, facing: controls.facing }),
    [map, start, controls.mode, controls.facing],
  )
  // Cover the full width or depth of the map at the original stride.
  const limit = useMemo(() => {
    const cycles =
      map && program.skill !== 'Builder'
        ? Math.ceil(program.skill === 'Basher' ? map.width / 34 : map.height / 6) + 1
        : 13
    return Math.max(...group.map((p) => replay(p, 1, { ...run, cycle: cycles }).cycle))
  }, [group, run, program.skill])
  const cycle = Math.min(requestedCycle, limit)
  const end = useMemo(
    () =>
      Math.max(
        ...group.map((p) => {
          const s = replay(p, 1, { ...run, cycle })
          return s.cycle < cycle ? 0 : s.time
        }),
      ),
    [group, run, cycle],
  )
  const times = timesFor(group)
  const phase = Math.min(end, clock)
  const eventTime = times.findLast((t) => t <= phase) ?? 0
  // Terrain changes only at event boundaries. Reuse the snapshot between
  // events so late-cycle scrubbing does not rescan the entire run per frame.
  const snapshots = useMemo(
    () => group.map((p) => replay(p, eventTime, { ...run, cycle })),
    [group, eventTime, run, cycle],
  )
  const states = snapshots.map((s) => (s.halted ? s : { ...s, time: phase }))
  const state = states[group.indexOf(program)]
  const probe = state.checks.at(-1)
  const sound = useRef(null)
  const lastCue = useRef(0)
  useEffect(() => {
    const cue = state.sounds.length
    if (playing && options.audio && cue > lastCue.current && sound.current) {
      sound.current.currentTime = 0
      sound.current.play().catch(() => {})
    }
    lastCue.current = cue
  }, [state.sounds.length, playing, options.audio])
  useEffect(() => {
    if (requestedCycle > limit) setCycle(limit)
  }, [requestedCycle, limit])
  const anim = art?.[state.anim]?.asset
  const frames = anim?.frames || 2
  const seek = (t) => {
    setPlaying(false)
    setClock(Math.min(end, Math.max(0, t)))
  }
  function restart() {
    setCycle(1)
    seek(0)
  }
  function choose(p, all = false) {
    if (p.skill !== program.skill) {
      setCycle(1)
      if (['wall', 'gap'].includes(options.mode) || (!hasCheck(p) && options.mode === 'fail'))
        toggle({ ...controls, mode: 'terrain' })
    }
    pick(p)
    compareAll(all)
  }
  useEffect(() => {
    if (!playing || !art || art.error) return
    let last = performance.now(),
      id
    function tick(now) {
      const dt = Math.min(now - last, 100)
      last = now
      const seconds = frames / (anim?.fps || 30) - (program.anim ? 0.25 : 0)
      setClock((t) => Math.min(end, t + (dt * speed * program.speed) / (1000 * seconds)))
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, frames, speed, anim, end, art, program])
  useEffect(() => {
    if (clock > end) setClock(end)
    if (clock >= end && playing) {
      if (loop && cycle < limit) {
        setClock(0)
        setCycle(cycle + 1)
      } else setPlaying(false)
    }
  }, [clock, playing, loop, end, cycle, limit])
  useEffect(() => {
    function key(e) {
      if (
        document.querySelector('dialog[open]') ||
        e.target.closest('input,select,textarea') ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return
      if (e.code === 'Space' && !e.target.closest('button,a')) {
        e.preventDefault()
        if (clock >= end) restart()
        setPlaying(!playing)
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        seek(
          e.key === 'ArrowRight'
            ? (times.find((t) => t > clock + 1e-7) ?? 1)
            : (times.findLast((t) => t < clock - 1e-7) ?? 0),
        )
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!art || art.error)
    return (
      <div className="empty">
        {art?.error
          ? 'Could not load original animation clips. Reload to try again.'
          : 'Reading utility scripts and animation clips…'}
      </div>
    )
  const building = program.skill === 'Builder'
  const status = state.halted
    ? state.index < 0
      ? 'Cannot start'
      : 'Stopped at ' + percent(state.time)
    : 'Event ' + (state.index + 1) + ' / ' + program.count
  return (
    <section className="lab">
      <div className="labHeading">
        <h2>Script inspector</h2>
        <div className="skillChoice">
          {skills.map((name) => (
            <button
              key={name}
              aria-pressed={program.skill === name}
              onClick={() => {
                if (program.skill !== name) {
                  seek(0)
                  choose(programs.find((p) => p.skill === name && p.version === 'Release'))
                }
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          className="scriptFile"
          onClick={() => {
            setPlaying(false)
            open(original)
          }}
        >
          <FileCode2 />
          utilityscripts.txt
        </button>
      </div>
      <div className="labActions">
        {building ? (
          <>
            <div className="versions">
              {builder.map((p) => (
                <button key={p.version} aria-pressed={program === p} onClick={() => choose(p, compare)}>
                  {p.version}
                </button>
              ))}
            </div>
            <button
              className="compareButton"
              aria-pressed={compare}
              onClick={() => choose(program, !compare)}
            >
              <GitCompareArrows />
              {compare ? 'Single view' : 'Compare all'}
            </button>
          </>
        ) : (
          <span className="labSkill">
            {program.count} events · {program.skill} / Release
          </span>
        )}
        {program.edited && <span className="localEdit">Local edit</span>}
        <div className="overlays">
          {[
            ['hotspot', 'Hotspot', Scan],
            ['changes', 'Terrain edits', Layers],
            ['grid', 'Grid', Grid2X2],
          ].map(([k, label, Icon]) => (
            <button
              aria-pressed={options[k]}
              key={k}
              onClick={() => toggle({ ...controls, [k]: !options[k] })}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="simulation">
        <label>
          Terrain
          <select
            aria-label="Collision checks"
            value={options.mode}
            onChange={(e) => {
              if (level || e.target.value === 'level') restart()
              toggle({ ...controls, mode: e.target.value })
            }}
          >
            <option value="level">ISO level</option>
            <option value="terrain">Test ground</option>
            {building ? <option value="wall">Wall ahead</option> : <option value="gap">Short ground</option>}
            <option value="pass">Assume pass</option>
            <option value="fail" disabled={!group.some(hasCheck)}>
              Fail first hotspot
            </option>
          </select>
        </label>
        <label>
          Facing
          <select
            aria-label="Facing"
            value={options.facing}
            onChange={(e) => toggle({ ...controls, facing: e.target.value })}
          >
            <option value="right">Right</option>
            <option value="left">Left</option>
          </select>
        </label>
        <label>
          Cycle
          <select
            aria-label="Cycle"
            value={cycle}
            onChange={(e) => {
              setPlaying(false)
              setCycle(+e.target.value)
            }}
          >
            {Array.from({ length: limit }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} / {limit}
              </option>
            ))}
          </select>
        </label>
        {building && (
          <>
            <button
              title="Brick warnings"
              aria-pressed={options.audio}
              onClick={() => toggle({ ...controls, audio: !options.audio })}
            >
              {options.audio ? <Volume2 /> : <VolumeX />} Sound
            </button>
            <audio
              ref={sound}
              preload="none"
              src={url(
                list.find((a) => a.group === 'Sounds' && a.name === 'CHINK'),
                'audio',
              )}
            />
          </>
        )}
        <span className={state.halted ? 'stopped' : ''}>
          {state.halted
            ? state.reason + (state.dir !== (options.facing === 'left' ? -1 : 1) ? ' · Turned around' : '')
            : state.anim === 'BuildEnd'
              ? 'Last brick'
              : state.sounds.at(-1)?.cycle === cycle
                ? 'Brick warning · CHINK'
                : program.speed + '× skill speed'}
        </span>
      </div>
      {level && (
        <LevelTerrain
          key={level.code}
          {...{ levels, level, start, map, state }}
          error={loaded?.error}
          showRegions={controls.showRegions}
          toggleRegions={() => toggle({ ...controls, showRegions: !controls.showRegions })}
          change={(id) => {
            restart()
            setCode(id)
            setPosition(null)
          }}
          place={(xy) => {
            restart()
            setPosition(xy)
          }}
        />
      )}
      {(!level || map) && (
        <div className={'scriptLayout ' + (compare ? 'comparing' : '')}>
          <div className="scriptPanel playback">
            <div className="stages">
              {group.map((p, i) => {
                const s = states[i]
                const preview = (
                  <>
                    <SkillStage art={art} script={p} state={s} options={options} />
                    <span className="stageTitle">
                      {compare
                        ? p.version
                        : s.anim + ' · ' + (poseFrame(art, s) + 1) + ' / ' + art[s.anim].asset.frames}
                    </span>
                    {compare ? (
                      <span className="compareStatus">
                        {s.halted ? 'Stopped' : s.bricks.length ? 'Brick placed' : 'No brick'} · {number(s.x)}
                        , {number(s.y)}
                      </span>
                    ) : (
                      <span className="stageStatus">{status}</span>
                    )}
                  </>
                )
                return compare ? (
                  <button
                    key={p.version}
                    className="skillViewport"
                    aria-pressed={p === program}
                    onClick={() => choose(p, true)}
                  >
                    {preview}
                  </button>
                ) : (
                  <div className="skillViewport" key={p.version}>
                    {preview}
                  </div>
                )
              })}
            </div>
            {compare && (
              <div className="versionLanes">
                {builder.map((p, i) => (
                  <div key={p.version} className="versionLane">
                    <button onClick={() => choose(p, true)} aria-pressed={p === program}>
                      {p.version}
                    </button>
                    <div>
                      {p.events.map((ev) => {
                        const next = p.events.find((e) => e.at > ev.at)?.at ?? 1
                        const title =
                          percent(ev.at) +
                          ' · ' +
                          ev.ops.map((o) => operations[o.value] || labels[o.key]).join(', ')
                        return (
                          <button
                            key={ev.line}
                            className={ev.at <= states[i].time ? 'passed' : ''}
                            title={title}
                            aria-label={p.version + ' at ' + title}
                            onClick={() => {
                              choose(p, true)
                              seek(ev.at)
                            }}
                            style={{
                              left: percent(ev.at),
                              width: 'min(16px, max(4px, ' + percent(next - ev.at) + '))',
                            }}
                          />
                        )
                      })}
                      <i style={{ left: percent(clock) }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <Transport
              {...{
                times,
                restart,
                frameCount: frames,
                clock,
                seek,
                end,
                playing,
                setPlaying,
                loop,
                setLoop,
                speed,
                setSpeed,
              }}
            />
            {map && (
              <div className="probeRow">
                <span>
                  Last check ·{' '}
                  {probe.kind === 'start'
                    ? 'Start'
                    : probe.kind === 'repeat'
                      ? 'Cycle end'
                      : percent(probe.at)}
                </span>
                <span>
                  Contact <b>{probe.contact?.join(', ') ?? 'None'}</b>
                </span>
                <span>
                  Support <b>{probe.support?.join(', ') ?? 'None'}</b>
                </span>
              </div>
            )}
            <div className="readouts">
              <span>
                {map ? 'Map position' : 'Position'}
                <b>
                  {map ? number(start[0] + state.x) : number(state.x)},{' '}
                  {map ? number(start[1] - state.y) : number(state.y)}
                </b>
              </span>
              <span>
                Graphic offset<b>{state.offset.join(', ')}</b>
              </span>
              <span>
                Hotspot<b>{program.hotspot.join(', ')}</b>
              </span>
              <span>
                {building ? 'Bricks' : 'Regions cut'}
                <b>{building ? state.bricks.length : state.cuts.length}</b>
              </span>
            </div>
          </div>
          {compare && (
            <Comparison
              clock={clock}
              variants={builder}
              active={program}
              pick={(p) => choose(p, true)}
              seek={seek}
            />
          )}
          <Trace
            {...{
              program,
              state,
              seek,
              mode,
              changeMode: (m) => {
                if (m === 'edit') setPlaying(false)
                changeMode(m)
              },
              apply,
            }}
          />
        </div>
      )}
      {(!level || map) && (
        <div className="labBottom">
          <div>
            <strong>
              {program.skill} · {program.version}
            </strong>{' '}
            <span>
              Line {program.first} · {program.count} events
            </span>
            <p>
              {program.edited
                ? 'You are running a local copy. Open Edit to restore the disc version. '
                : program.version !== 'Release'
                  ? 'Commented out on disc. Playback restores the outer comment layer only. '
                  : ''}
              {!program.edited &&
                (building
                  ? 'The developer note recommends 3.50001 to avoid getting stuck in a brick. The release actually moves 3.501 pixels up, compared with 3.5 in both drafts.'
                  : 'Each cut follows a RemoveLand command. Select an event to see the original coordinates.')}
            </p>
          </div>
          <div className="scriptExports">
            <button
              className="control"
              title="Download the selected execution trace through the current event"
              onClick={() => saveTrace(program, state, options)}
            >
              <Download />
              Trace JSON
            </button>
            <a
              className="control"
              href={'data:text/plain;charset=utf-8,' + encodeURIComponent(program.source)}
              download={revision(program) + '.txt'}
            >
              <Download />
              Script
            </a>
          </div>
        </div>
      )}
      <details>
        <summary>How the interpreter works</summary>
        <p>
          Last check reports the first solid pixel in the hotspot and the first supporting pixel below the
          actor. These coordinates refer to the level at the time of the check.
        </p>
        <p>
          Choose ISO level under Terrain to use the original PAW pixels. The initial start is the first
          surface below the selected entrance. Click the map to move, or enter exact X and Y coordinates from
          the top left. The green marker follows the lemming. Blue regions mark indestructible material. Gold
          arrows show the permitted horizontal direction. Skills can be tested even if the level supplies
          none.
        </p>
        <p>
          Click a trace row or source line to seek. Left and right arrows step through events. Cycle jumps to
          the same phase of another cycle. The repeat button carries terrain and position forward for up to 13
          cycles on test ground and farther on ISO terrain. Restart returns to the first cycle. Trace JSON
          includes previous cycles.
        </p>
        <p>
          The PSP loader truncates times to whole percentages. The interpreter moves, removes land, checks the
          terrain and then dispatches effects and animation. The cross shows position. The box shows the
          hotspot with the event’s graphic offset. Grid spacing is five pixels. Orange marks edits.
        </p>
        <p>
          The test ground uses a Fun 01 texture. The test surface shape, pose alignment and wall-clock timing
          are approximations. The viewer simulates terrain checks, without other lemmings, traps or subsequent
          walking and falling states. Assume pass and Fail first hotspot override terrain checks. Brick limits
          still apply. The selected Builder plays warning sounds on bricks 10–12 when sound is enabled.
        </p>
        <a href={url(original, 'raw')} download>
          Download the complete original file <Download />
        </a>
      </details>
    </section>
  )
}
