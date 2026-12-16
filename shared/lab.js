import { LemmingRun, skills } from './behavior.js'

// Ranges for experiments, independent of the original PSP configuration.
export const parameters = {
  WalkSpeed: ['Walk speed', 0.005, 0.12, 0.001],
  ClimbSpeed: ['Climb speed', 0.005, 0.08, 0.001],
  Gravity: ['Gravity', -0.22, -0.05, 0.001],
  AirResistance: ['Air resistance', 0, 0.049, 0.001],
  TurnAroundHeight: ['Step height', 0.05, 3, 0.01],
  UmbrellaHeight: ['Umbrella opens', 0.1, 20, 0.1],
  MaxFallingHeight: ['Fatal drop', 0.5, 30, 0.1],
  fuseMs: ['Fuse (ms)', 100, 15000, 20],
  BuildSpeed: ['Builder speed', 0.1, 4, 0.01],
  BurrowSpeed: ['Basher speed', 0.1, 4, 0.01],
  PickSpeed: ['Miner speed', 0.1, 4, 0.01],
  DigSpeed: ['Digger speed', 0.1, 4, 0.01],
}
export const format = 'UCES-00109/lab/1'
export const emptyPlan = () => ({ commands: [], overrides: {}, builder: 'Release' })
export const snap = (ms) => Math.round(ms / 20) * 20
const requireValue = (ok, message) => {
  if (!ok) throw Error(message)
}
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
function input(c, lab, level, limit) {
  requireValue(c && integer(c.ms, 0, limit) && c.ms % 20 === 0, 'Expected a time on the 20 ms grid.')
  const { ms, type, x, y, dir, rate, id, skill, rect, solid } = c
  if (type === 'skill' && integer(id, 1, 100) && typeof skill === 'string' && Object.hasOwn(skills, skill))
    return { type, ms, id, skill }
  if (type === 'rate' && !lab && integer(rate, +level.data.MinSpawnRate, 99)) return { type, ms, rate }
  if (type === 'nuke') return { type, ms }
  if (
    type === 'drop' &&
    lab &&
    integer(x, 0, level.width - 1) &&
    integer(y, 0, level.height - 1) &&
    [1, -1].includes(dir)
  )
    return { type, ms, x, y, dir }
  if (type === 'terrain' && Array.isArray(rect) && rect.length === 4 && typeof solid === 'boolean') {
    const [l, t, r, b] = rect
    if (
      integer(l, 0, level.width - 1) &&
      integer(t, 0, level.height - 1) &&
      integer(r, l + 1, level.width) &&
      integer(b, t + 1, level.height)
    )
      return { type, ms, rect, solid }
  }
  throw Error('Invalid ' + String(type).slice(0, 20) + ' input at ' + ms + ' ms.')
}
function validatePlan(plan, lab, level, limit) {
  requireValue(
    plan && Array.isArray(plan.commands) && plan.commands.length <= 2000,
    'Use at most 2,000 inputs per run.',
  )
  const { builder, overrides } = plan
  requireValue(['Release', 'Draft 1', 'Draft 2'].includes(builder), 'Unknown Builder program.')
  requireValue(
    overrides && typeof overrides === 'object' && !Array.isArray(overrides),
    'Invalid physics settings.',
  )
  for (const [key, n] of Object.entries(overrides)) {
    const spec = Object.hasOwn(parameters, key) && parameters[key]
    requireValue(
      spec && Number.isFinite(n) && n >= spec[1] && n <= spec[2],
      'Invalid physics value for ' + key + '.',
    )
  }
  const commands = plan.commands.map((c) => input(c, lab, level, limit)).sort((a, b) => a.ms - b.ms)
  let pixels = 0
  for (const c of commands)
    if (c.type === 'terrain') {
      const [x, y, r, b] = c.rect
      pixels += (r - x) * (b - y)
    }
  requireValue(pixels <= 32000000, 'Terrain edits exceed the experiment limit.')
  return { commands, overrides: { ...overrides }, builder }
}
export function readExperiment(raw, level, map, limit) {
  requireValue(raw?.level === level.code && typeof raw.lab === 'boolean', 'Wrong level or mode.')
  const { lab, selected, time } = raw
  requireValue(integer(time, 0, limit) && time % 20 === 0, 'Invalid playhead time.')
  const legacy = raw.format === undefined && raw.tickMs === 20 && Array.isArray(raw.commands)
  requireValue(legacy || raw.format === format, 'Expected a lab experiment or a Behavior trace.')
  const plan = legacy ? { ...emptyPlan(), commands: raw.commands } : raw.trial
  const validate = (p) => validatePlan(p, lab, { ...level, width: map.width, height: map.height }, limit)
  return {
    format,
    level: level.code,
    lab,
    time,
    selected: integer(selected, 1, 100) ? selected : 1,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 80) : level.name,
    reference: validate(legacy ? plan : raw.reference),
    trial: validate(plan),
  }
}

function experimentRules(base, plan) {
  const settings = { ...base.settings, ...plan.overrides }
  const programs = {}
  for (const [key, original] of Object.entries(base.programs)) {
    const p = key === 'Builder' ? base.builders.find((s) => s.version === plan.builder) : original
    programs[key] = { ...p, gravity: settings.Gravity, speed: settings[skills[key] + 'Speed'] }
  }
  return { ...base, programs, settings, fuseMs: plan.overrides.fuseMs ?? base.fuseMs }
}

// The lab keeps later commands after a change. Failed attempts are visible in
// the input list, so an earlier edit cannot silently erase an experiment.
class Trial extends LemmingRun {
  reset() {
    super.reset()
    this.failures = new Map()
    this.paths = []
  }
  apply(c) {
    if (c.type !== 'terrain') return super.apply(c)
    this.write(c.rect, c.solid, null)
    this.event(null, c.solid ? 'Added terrain' : 'Removed terrain')
  }
  replayInputs() {
    while (this.commands[this.cursor]?.ms === this.time) {
      const index = this.cursor++
      const error = this.finished ? 'Run finished' : this.apply(this.commands[index])
      if (error) this.failures.set(index, error)
    }
    // A circular buffer retains 30 seconds for every actor, including #100.
    if (this.time % 100 === 0) {
      const slot = (this.time / 100) % 300
      for (const a of this.actors) {
        if (a.out) continue
        const path = (this.paths[a.id] ??= new Float32Array(900).fill(-1))
        path[slot * 3] = this.time
        path[slot * 3 + 1] = a.x
        path[slot * 3 + 2] = a.y
      }
    }
  }
  path(id) {
    const path = this.paths[id],
      points = []
    if (path) {
      for (let ms = Math.max(0, Math.floor(this.time / 100) * 100 - 29900); ms <= this.time; ms += 100) {
        const i = ((ms / 100) % 300) * 3
        if (path[i] === ms) points.push([path[i + 1], path[i + 2]])
      }
    }
    const a = this.actors[id - 1]
    if (a) points.push([a.x, a.y])
    return points
  }
}

function count(n) {
  n -= (n >>> 1) & 0x55555555
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333)
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

export class Experiment {
  constructor(level, map, rules, raw) {
    this.level = level
    this.map = map
    this.rules = rules
    this.lab = raw.lab
    this.limit = new LemmingRun(level, map, rules, { lab: this.lab }).limit
    const saved = readExperiment(raw, level, map, this.limit)
    this.time = saved.time
    this.selected = saved.selected
    this.name = saved.name
    this.history = []
    this.future = []
    this.setPlans(saved.reference, saved.trial)
  }
  run(plan) {
    const r = new Trial(this.level, this.map, experimentRules(this.rules, plan), { lab: this.lab })
    r.commands = plan.commands
    r.replayInputs()
    r.seek(this.time)
    return r
  }
  setPlans(reference, trial, candidate) {
    if (reference !== this.reference) this.a = this.run(reference)
    if (trial !== this.trial) this.b = candidate ?? this.run(trial)
    this.reference = reference
    this.trial = trial
    this.diff = null
  }
  save() {
    return {
      format,
      name: this.name,
      level: this.level.code,
      lab: this.lab,
      time: this.time,
      selected: this.selected,
      reference: this.reference,
      trial: this.trial,
    }
  }
  change(trial, reference = this.reference, check = false) {
    const next = readExperiment({ ...this.save(), trial, reference }, this.level, this.map, this.limit)
    const candidate = check ? this.run(next.trial) : null
    if (candidate) {
      const error = candidate.failures.get(candidate.cursor - 1)
      if (error) throw Error(error)
    }
    this.history.push([this.reference, this.trial])
    this.setPlans(reference === this.reference ? reference : next.reference, next.trial, candidate)
    if (this.history.length > 100) this.history.shift()
    this.future = []
  }
  undo(redo = false) {
    const stack = redo ? this.future : this.history
    if (!stack.length) return
    const destination = redo ? this.history : this.future
    destination.push([this.reference, this.trial])
    this.setPlans(...stack.pop())
  }
  edit(command, index = -1) {
    const commands = this.trial.commands.slice()
    if (index < 0) commands.push({ ...command, ms: command.ms ?? this.time })
    else if (command) commands[index] = command
    else commands.splice(index, 1)
    this.change({ ...this.trial, commands }, this.reference, index < 0 && command.ms == null)
  }
  get delta() {
    const a = this.a,
      b = this.b
    if (!this.diff || this.diff.ca !== a.edits.length || this.diff.cb !== b.edits.length) {
      let added = 0,
        removed = 0
      for (let i = 0; i < a.map.mask.length; i++) {
        const x = a.map.mask[i],
          y = b.map.mask[i]
        if (x !== y) {
          added += count(y & ~x)
          removed += count(x & ~y)
        }
      }
      this.diff = { added, removed, ca: a.edits.length, cb: b.edits.length }
    }
    return this.diff
  }
  seek(ms) {
    const target = Math.min(this.limit, Math.max(0, snap(ms)))
    if (target < this.time) this.diff = null
    this.a.seek(target)
    this.b.seek(target)
    this.time = target
  }
  firstLanding() {
    if (this.lab) return
    this.diff = null
    this.b.firstLanding()
    while (!this.b.finished && this.b.actors[0]?.state === 'Float' && !this.b.actors[0]?.out) this.b.tick()
    this.seek(this.b.time)
    this.selected = 1
  }
  get different() {
    const a = this.a.actors[this.selected - 1],
      b = this.b.actors[this.selected - 1]
    return ['x', 'y', 'state', 'dir', 'out', 'climber', 'floater', 'bombAt'].some(
      (key) => a?.[key] !== b?.[key],
    )
  }
  // Inspect each tick, even when a fast frame covers multiple simulation ticks.
  advance(ms, stop) {
    const end = Math.min(this.limit, this.time + snap(ms))
    const b = this.b
    while (this.time < end) {
      const e = b.events.length,
        c = b.edits.length,
        s = b.saved,
        l = b.lost,
        i = b.cursor
      const trace = stop === 'operation' ? b.actors[this.selected - 1]?.vm?.state.trace : null
      const ops = trace?.length
      this.time += b.dt
      if (!b.finished) b.tick()
      if (!this.a.finished) this.a.tick()
      const hit =
        (stop === 'operation' && (trace?.length !== ops || (!trace && b.actors[this.selected - 1]?.vm))) ||
        (stop === 'difference' && this.different) ||
        (stop === 'selected' && b.events.slice(e).some((v) => v.id === this.selected)) ||
        (stop === 'terrain' && b.edits.length > c) ||
        (stop === 'input' && b.cursor > i) ||
        (stop === 'outcome' && (b.saved > s || b.lost > l))
      if (hit || this.time === this.limit || (this.a.finished && b.finished)) {
        return true
      }
    }
    return this.time === this.limit
  }
}
