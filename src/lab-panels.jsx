import React, { useEffect, useRef, useState } from 'react'
import { Trash2, ArrowRight, Undo2, Pin, Copy, MoveLeft, MoveRight, X, Save, FolderOpen } from 'lucide-react'
import { actorClip } from './actor-stage'
import { parameters, snap } from '../shared/lab.js'

export const clock = (ms) => Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(2).padStart(5, '0')
export const number = (id) => '#' + String(id).padStart(2, '0')
const state = (a) => a?.out ?? a?.state ?? '—'
export function describe(c) {
  if (c.type === 'skill') return number(c.id) + ' · ' + c.skill
  if (c.type === 'rate') return 'Release ' + c.rate
  if (c.type === 'drop') return 'Drop ' + (c.dir === 1 ? '→' : '←') + ' ' + c.x + ', ' + c.y
  if (c.type === 'terrain') {
    const [x, y, r, b] = c.rect
    return (c.solid ? 'Add ' : 'Cut ') + (r - x) + ' × ' + (b - y) + ' at ' + x + ', ' + y
  }
  return 'Group countdown'
}
const pos = (a) => (a ? Math.round(a.x) + ', ' + Math.round(a.y) : '—')

export function Comparison({ sim, act, select }) {
  const { a, b, selected, delta } = sim
  const left = a.actors[selected - 1],
    right = b.actors[selected - 1]
  const total = Math.max(selected, a.actors.length, b.actors.length)
  return (
    <>
      <div className="lxRow lxTitle">
        <strong>Compare runs</strong>
        <button
          className="lxPush"
          title="Copy trial B into reference A at all times"
          onClick={() => act(() => sim.change(sim.trial, sim.trial), 'Reference A now matches B.')}
        >
          <Pin />
          Pin B as A
        </button>
      </div>
      <div className="lxCompare">
        <select aria-label="Lab lemming" value={selected} onChange={(e) => select(+e.target.value)}>
          {Array.from({ length: total }, (_, i) => (
            <option key={i} value={i + 1}>
              {number(i + 1)}
            </option>
          ))}
        </select>
        <b className="lxBlue">A · Reference</b>
        <b className="lxGreen">B · Trial</b>
        <span>State</span>
        <strong>{state(left)}</strong>
        <strong>{state(right)}</strong>
        <span>Feet (px)</span>
        <output>{pos(left)}</output>
        <output>{pos(right)}</output>
        <span>Active</span>
        <output>{a.active.length}</output>
        <output>{b.active.length}</output>
        <span>Saved / lost</span>
        <output>
          {a.saved} / {a.lost}
        </output>
        <output>
          {b.saved} / {b.lost}
        </output>
        <span>Inputs</span>
        <output>
          {a.cursor} / {a.commands.length}
        </output>
        <output>
          {b.cursor} / {b.commands.length}
        </output>
      </div>
      <div className="lxDelta">
        Terrain change <span className="lxGreen">+{delta.added.toLocaleString()}</span>
        <span className="lxPeach">−{delta.removed.toLocaleString()}</span> px
      </div>
    </>
  )
}

function Inputs({ sim, act, seek }) {
  const { b, trial } = sim
  return (
    <>
      <div className="lxRow lxTight">
        <span>
          {trial.commands.length} trial input{trial.commands.length === 1 ? '' : 's'}
        </span>
        <button
          className="lxPush"
          onClick={() => act(() => sim.change(sim.reference), 'Trial restored from A.')}
        >
          <Copy />
          Restore A
        </button>
      </div>
      <div className="lxList">
        {!trial.commands.length && <p>Assign a skill or draw terrain to record an input at the playhead.</p>}
        {trial.commands.map((c, i) => {
          const error = b.failures.get(i) ?? (b.finished && i >= b.cursor ? 'Run ended' : null)
          const shift = (ms) => act(() => sim.edit({ ...c, ms }, i))
          return (
            <div key={i} className={'lxInput' + (c.ms > sim.time ? ' future' : '')}>
              <button className="lxGo" onClick={() => seek(c.ms, c.id)}>
                <time>{clock(c.ms)}</time>
                {describe(c)}
                <ArrowRight />
              </button>
              {error && <small className="lxPeach">Skipped · {error}</small>}
              <div className="lxRow">
                <button title="Move one tick earlier" disabled={!c.ms} onClick={() => shift(c.ms - 20)}>
                  <MoveLeft />
                </button>
                <input
                  key={c.ms}
                  type="number"
                  step={20}
                  min={0}
                  max={sim.limit}
                  defaultValue={c.ms}
                  aria-label={'Input ' + (i + 1) + ' time in ms'}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.target.blur()
                  }}
                  onBlur={(e) => {
                    const value = e.target.valueAsNumber
                    e.target.value = c.ms
                    if (Number.isFinite(value) && value >= 0 && value <= sim.limit && snap(value) !== c.ms)
                      shift(snap(value))
                  }}
                />{' '}
                ms
                <button
                  title="Move one tick later"
                  disabled={c.ms >= sim.limit}
                  onClick={() => shift(c.ms + 20)}
                >
                  <MoveRight />
                </button>
                <button title="Delete input" className="lxPush" onClick={() => act(() => sim.edit(null, i))}>
                  <Trash2 />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
function Physics({ sim, act, pause }) {
  const { trial, reference, rules } = sim
  const defaults = { ...rules.settings, fuseMs: rules.fuseMs }
  function change(key, n) {
    const overrides = { ...trial.overrides }
    if (n === defaults[key]) delete overrides[key]
    else overrides[key] = n
    act(() => sim.change({ ...trial, overrides }))
  }
  return (
    <>
      <div className="lxRow lxTight">
        Replays B from start
        <button
          className="lxPush"
          onClick={() => act(() => sim.change({ ...trial, overrides: {}, builder: 'Release' }))}
        >
          <Undo2 />
          ISO values
        </button>
      </div>
      <div className="lxList lxPhysics">
        <label>
          Builder
          <select
            aria-label="Builder version"
            value={trial.builder}
            onChange={(e) => act(() => sim.change({ ...trial, builder: e.target.value }))}
          >
            {rules.builders.map((p) => (
              <option key={p.version}>{p.version}</option>
            ))}
          </select>
        </label>
        <small>A uses {reference.builder}. Drafts were commented out on disc.</small>
        <div className="lxFields">
          <span>Parameter</span>
          <span>A</span>
          <span>B</span>
        </div>
        {Object.entries(parameters).map(([key, [label, min, max, step]]) => {
          const v = trial.overrides[key] ?? defaults[key]
          return (
            <label className="lxFields" key={key}>
              {label}
              <output>{reference.overrides[key] ?? defaults[key]}</output>
              <input
                type="number"
                aria-label={label}
                title={label + ' · ' + min + ' to ' + max}
                key={v}
                min={min}
                max={max}
                step={step}
                defaultValue={v}
                className={trial.overrides[key] != null ? 'lxGreen' : ''}
                onFocus={pause}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.target.blur()
                }}
                onBlur={(e) => {
                  const n = e.target.valueAsNumber
                  e.target.value = v
                  if (Number.isFinite(n) && n !== v) change(key, n)
                }}
              />
            </label>
          )
        })}
        <p>
          Distances use world units. Walking, climbing and gravity are per 20 ms tick. Tool speeds multiply
          script time.
        </p>
      </div>
    </>
  )
}
function Events({ sim, seek }) {
  const [only, setOnly] = useState(true),
    [side, setSide] = useState('b')
  const r = sim[side]
  const entries = []
  for (let i = r.events.length - 1; i >= 0 && entries.length < 120; i--) {
    const e = r.events[i]
    if (!only || e.id === sim.selected) entries.push(e)
  }
  return (
    <>
      <div className="lxRow lxTight">
        <select aria-label="Events run" value={side} onChange={(e) => setSide(e.target.value)}>
          <option value="a">A · Reference</option>
          <option value="b">B · Trial</option>
        </select>
        <button className="lxPush" aria-pressed={only} onClick={() => setOnly(!only)}>
          {number(sim.selected)} only
        </button>
      </div>
      <div className="lxList">
        {!entries.length && <p>No events yet at this time.</p>}
        {entries.map((e, i) => (
          <button key={i} className="lxGo" onClick={() => seek(e.ms, e.id)}>
            <time>{clock(e.ms)}</time>
            {e.id && number(e.id)} {e.reason}
            <ArrowRight />
          </button>
        ))}
      </div>
    </>
  )
}
function Actor({ sim, seek }) {
  const [side, setSide] = useState('b')
  const r = sim[side],
    a = r.actors[sim.selected - 1]
  const script = r.scripts.findLast((s) => s.id === sim.selected)
  const last = script?.checks.at(-1)
  return (
    <>
      <div className="lxRow lxTight">
        <select aria-label="Inspect run" value={side} onChange={(e) => setSide(e.target.value)}>
          <option value="a">A · Reference</option>
          <option value="b">B · Trial</option>
        </select>
        <strong className="lxPush">
          {number(sim.selected)} · {state(a)}
        </strong>
      </div>
      <div className="lxList">
        {!a ? (
          <p>This lemming has not appeared yet.</p>
        ) : (
          <>
            <dl className="lxReadout">
              <dt>Direction</dt>
              <dd>{a.dir === 1 ? 'Right' : 'Left'}</dd>
              <dt>Feet</dt>
              <dd>
                {a.x.toFixed(2)}, {a.y.toFixed(2)}
              </dd>
              <dt>Motion clip</dt>
              <dd>{actorClip(a) ?? '—'}</dd>
              <dt>Abilities</dt>
              <dd>{[a.climber && 'Climb', a.floater && 'Float'].filter(Boolean).join(' + ') || 'None'}</dd>
              {a.bombAt && !a.out && (
                <>
                  <dt>Fuse</dt>
                  <dd>{a.bombAt - r.time} ms</dd>
                </>
              )}
              {a.vm && (
                <>
                  <dt>Cycle</dt>
                  <dd>
                    {a.vm.state.cycle} · {Math.round(a.vm.state.time * 100)}%
                  </dd>
                </>
              )}
              {last && (
                <>
                  <dt>Last check</dt>
                  <dd>{last.reason ?? 'Pass'}</dd>
                  <dt>Hit pixel</dt>
                  <dd>{last.contact?.join(', ') ?? 'None'}</dd>
                </>
              )}
            </dl>
            {script && (
              <>
                <p>{script.skill} · recent operations in utilityscripts.txt</p>
                {script.trace
                  .slice(-40)
                  .reverse()
                  .map((op, i) => (
                    <button key={i} className="lxGo" onClick={() => seek(op.ms)}>
                      <time>{clock(op.ms)}</time> L{op.line} · {op.command}
                      <ArrowRight />
                    </button>
                  ))}
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}
export function Notebook({ tab, setTab, ...props }) {
  return (
    <aside className="lxCard">
      <Comparison {...props} />
      <div className="lxTabs">
        {['Inputs', 'Physics', 'Actor', 'Events'].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Inputs' ? (
        <Inputs {...props} />
      ) : tab === 'Physics' ? (
        <Physics {...props} />
      ) : tab === 'Actor' ? (
        <Actor {...props} />
      ) : (
        <Events {...props} />
      )}
    </aside>
  )
}

const bucket = 'UCES-00109:experiments:1'
export function Library({ sim, mode, close, load }) {
  const modal = useRef()
  const [name, setName] = useState(sim.name)
  const [error, warn] = useState('')
  const [files, update] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(bucket) || '[]')
      return Array.isArray(saved)
        ? saved.filter(
            (f) => typeof f?.name === 'string' && typeof f?.level === 'string' && Number.isInteger(f?.time),
          )
        : []
    } catch {
      return []
    }
  })
  useEffect(() => {
    modal.current.showModal()
  }, [])
  function store(next) {
    try {
      localStorage.setItem(bucket, JSON.stringify(next))
      update(next)
      return true
    } catch {
      warn('Browser storage is full or unavailable. Download JSON instead.')
    }
  }
  return (
    <dialog className="lxDialog" ref={modal} onCancel={() => close()}>
      <div className="lxTitle lxRow">
        <strong>{mode === 'save' ? 'Save experiment' : 'Saved experiments'}</strong>
        <button className="lxPush" title="Close" onClick={() => close()}>
          <X />
        </button>
      </div>
      {mode === 'save' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (store([{ ...sim.save(), name: name.trim() }, ...files])) {
              sim.name = name.trim()
              close('Experiment saved in this browser.')
            }
          }}
        >
          <label>
            Experiment name
            <input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <p>Save both runs, inputs, physics and playhead in this browser. Each save creates a new copy.</p>
          <button className="lxAction" disabled={!name.trim()}>
            <Save />
            Save copy
          </button>
        </form>
      ) : (
        <div className="lxFiles">
          {!files.length && <p>No saved experiments yet. Choose Save to keep a copy in this browser.</p>}
          {files.map((f, i) => (
            <div className="lxRow" key={i}>
              <button onClick={() => load(f)}>
                <FolderOpen />
                {f.name} · {f.level} · {clock(f.time)}
              </button>
              <button
                className="lxPush"
                title="Delete saved experiment"
                onClick={() => {
                  if (confirm('Delete this saved copy?')) store(files.filter((_, index) => index !== i))
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  )
}
