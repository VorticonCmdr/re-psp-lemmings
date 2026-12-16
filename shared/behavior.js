import { solidAt, materialAt } from './terrain.js'
import { objectsFor } from './objects.js'
import { UtilityInterpreter } from './utility.js'

// Units in commondata.txt are world units per logic update. Actors retain
// subpixel coordinates while the landscape and object records use PAW pixels.
export const unit = 0.0489
export const skills = {
  Climber: 'Climb',
  Floater: 'Float',
  Bomber: 'Explode',
  Blocker: 'Block',
  Builder: 'Build',
  Basher: 'Burrow',
  Digger: 'Dig',
  Miner: 'Pick',
}
const modes = [
  'Inactive',
  'Walk',
  'Fall',
  'Climb',
  'Float',
  'Explode',
  'Block',
  'Builder',
  'Basher',
  'Digger',
  'Miner',
  'Shrug',
]
const causes = {
  2: 'Noosed',
  3: 'Shocked',
  4: 'Chopped',
  5: 'Crushed',
  6: 'Minced',
  7: 'Burned',
  8: 'Zapped',
  9: 'Crushed',
  10: 'Impaled',
  11: 'Burned',
  12: 'Crushed',
  13: 'Drowned',
  14: 'Liquid boundary',
  15: 'Impaled',
  16: 'Burned',
}
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
export function rulesFrom(data, list) {
  const programs = Object.fromEntries(
    list
      .flatMap((a) => a.programs ?? [])
      .filter((p) => p.version === 'Release')
      .map((p) => [p.skill, p]),
  )
  const clips = Object.fromEntries(
    list.filter((a) => a.group === 'Clips').map((a) => [a.name, { fps: a.fps, frames: a.frames }]),
  )
  const sounds = list.filter((a) => a.group === 'Sounds').map((a) => a.name)
  const builders = list.flatMap((a) => a.programs ?? []).filter((p) => p.skill === 'Builder')
  return { ...data, programs, builders, clips, sounds }
}
export function triggerBounds(object, ms, rules) {
  if (object.type !== 11 && object.type !== 16) return object.bounds
  const bounds = object.bounds.slice()
  // 0x24ce4 uses the current idle animation time for the curve index.
  const phase = ms % duration(rules.clips[object.clip])
  const frame = Math.min(rules.flame.length - 1, Math.floor((phase * rules.flameHz) / 1000))
  const extent = (rules.flame[frame] * 1.6) / unit
  if (object.type === 16) bounds[0] += extent
  else bounds[2] -= extent
  return bounds
}
export function triggerClip(o) {
  const name = o.name.split(' ')[0]
  if (!o.clip || o.kind !== 'Trap') return null
  return 'Trap ' + name + ' · Triggered' + (o.type === 2 ? '1' : '')
}
function duration(clip) {
  return (clip.frames * 1000) / clip.fps
}

export class LemmingRun {
  constructor(level, terrain, rules, { lab = false } = {}) {
    this.level = level
    this.base = terrain
    this.rules = rules
    this.cfg = rules.settings
    this.dt = rules.tickMs
    this.lab = lab
    this.openAt = (this.cfg.StartLevelDelay + 2) * 1000
    const opening = duration(rules.clips['Entrance ' + level.theme + ' · Open'])
    this.startAt = this.openAt + Math.ceil(opening / this.dt) * this.dt
    // 0x1cf68 starts the level clock. On the next tick the preloaded
    // counter equals its threshold, and must exceed it before releasing.
    this.firstAt = this.startAt + 2 * this.dt
    this.limit = (lab ? 0 : this.startAt) + level.time * 1000
    this.commands = []
    this.reset()
  }
  reset() {
    this.time = 0
    this.actors = []
    this.blockers = []
    this.events = []
    this.edits = []
    this.effects = []
    this.scripts = []
    this.cues = []
    this.endAt = null
    this.saved = 0
    this.lost = 0
    this.released = 0
    this.finished = null
    this.nuking = false
    this.map = { ...this.base, mask: this.base.mask.slice() }
    this.objects = objectsFor(this.level)
    this.targets = this.objects.filter((o) => o.bounds)
    this.stock = Object.fromEntries(
      Object.entries(skills).map(([skill, name]) => [skill, +this.level.data[name]]),
    )
    this.rate = +this.level.data.MinSpawnRate
    this.lastRelease = null
    this.cursor = 0
  }
  get interval() {
    return (14 + (99 - this.rate) * this.cfg.SpawnRateUnit) * this.dt
  }
  get active() {
    return this.actors.filter((a) => !a.out)
  }
  // 0x3e8 receives a bank index and an optional count of voice variants.
  // Choose a repeatable variant for frame-by-frame comparisons.
  cue(index, a, variants = 1) {
    const bank = index + (((a?.id ?? 1) - 1) % variants)
    this.cues.push({ ms: this.time, id: a?.id, bank, name: this.rules.sounds[bank] })
  }
  event(a, reason) {
    this.events.push({ ms: this.time, id: a?.id, state: a?.state, x: a?.x, y: a?.y, dir: a?.dir, reason })
  }
  enter(a, state, reason) {
    if (a.state === state) return
    a.state = state
    a.native = modes.indexOf(state) + 1
    a.since = this.time
    if (state === 'Fall') a.fallY = a.y
    if (!this.rules.programs[state]) delete a.vm
    this.event(a, reason)
  }
  spawn(x, y, dir = 1, reason = 'Released') {
    const a = { id: this.actors.length + 1, x, y, dir, climber: false, floater: false }
    this.actors.push(a)
    this.enter(a, 'Fall', reason)
    return a
  }
  finish(a, reason) {
    if (reason === 'Splat') {
      this.cue(35, a, 4)
      this.effects.push({ ms: this.time, x: a.x, y: a.y - 2.8 / unit, name: 'Sound Splat · Go' })
    }
    if (reason === 'Out of bounds') this.cue(23, a, 4)
    a.out = reason
    a.outAt = this.time
    delete a.vm
    if (reason === 'Saved') this.saved++
    else this.lost++
    this.event(a, reason)
  }
  // Commands run at tick boundaries. Editing a past tick branches the trace.
  command(action) {
    if (this.finished) return 'Run finished'
    const error = this.apply(action)
    if (error) return error
    this.commands.splice(this.cursor, Infinity, { ...action, ms: this.time })
    this.cursor++
    return null
  }
  apply({ type, id, skill, x, y, dir, rate }) {
    if (type === 'rate') {
      if (!Number.isInteger(rate) || rate < +this.level.data.MinSpawnRate || rate > 99)
        return 'Invalid release rate'
      this.rate = rate
      this.event(null, 'Release rate ' + rate)
      return
    }
    if (type === 'drop') {
      if (this.nuking) return 'Reset the sandbox after a group countdown'
      if (
        !this.lab ||
        this.actors.length >= 100 ||
        !(x >= 0 && x < this.map.width && y >= 0 && y < this.map.height)
      )
        return 'Choose an open pixel in the sandbox'
      if (solidAt(this.map, Math.floor(x), Math.floor(y))) return 'Choose a point in the air'
      this.spawn(x, y, dir === -1 ? -1 : 1, 'Test drop')
      return
    }
    if (type === 'nuke') {
      if (!this.active.length || this.nuking) return 'No new countdowns'
      this.nuking = true
      this.nukeIndex = 0
      this.event(null, 'Group countdown')
      this.countdown()
      return
    }
    const a = this.actors[id - 1]
    if (!a || a.out) return 'Select a live lemming'
    if (!Object.hasOwn(skills, skill)) return 'Unknown skill'
    if (!this.lab && !this.stock[skill]) return 'No ' + skill + ' assignments left'
    if (a.state === 'Explode') return 'Already exploding'
    if (skill === 'Climber' || skill === 'Floater') {
      const key = skill.toLowerCase()
      if (a[key]) return 'Already a ' + skill
      a[key] = true
      this.event(a, skill + ' enabled')
    } else if (skill === 'Bomber') {
      if (a.bombAt) return 'Already counting down'
      a.bombAt = this.time + this.rules.fuseMs
      this.event(a, 'Countdown started')
    } else {
      if (!['Walk', 'Shrug'].includes(a.state) && !a.vm)
        return 'Cannot assign while ' + a.state.toLowerCase() + ' is active'
      if (a.state === skill) return 'Already performing that skill'
      if (skill === 'Blocker') this.enter(a, 'Block', 'Blocker assigned')
      else {
        const p = this.rules.programs[skill]
        const start = [Math.floor(a.x), Math.ceil(a.y)]
        if (start[0] < 0 || start[0] >= this.map.width || start[1] < 0 || start[1] >= this.map.height)
          return 'Outside the level'
        const vm = new UtilityInterpreter(p, {
          map: this.map,
          start,
          facing: a.dir === 1 ? 'right' : 'left',
          ...this.rules.clips['Lemming · ' + p.anim],
          write: ({ rect, solid }) =>
            this.write(
              rect.map((n, i) => n + start[i % 2]),
              solid,
              a.id,
            ),
        })
        if (vm.state.halted) return vm.state.reason
        a.vm = vm
        this.scripts.push({ id, skill, ms: this.time, trace: vm.state.trace, checks: vm.state.checks })
        this.enter(a, skill, 'Script assigned')
        this.script(a)
      }
    }
    if (skill === 'Blocker') this.cue(51, a, 4)
    this.cue(6, a)
    if (!this.lab) this.stock[skill]--
  }
  countdown() {
    while (this.nukeIndex < this.actors.length) {
      const a = this.actors[this.nukeIndex++]
      if (a.out || a.bombAt || a.state === 'Explode') continue
      a.bombAt = this.time + this.rules.fuseMs
      this.event(a, 'Countdown started')
      this.nextFuse = this.time + 50
      return
    }
    this.nextFuse = Infinity
  }
  write([x, y, r, b], solid, id) {
    const { width, height, stride, mask } = this.map
    x = Math.max(0, x)
    y = Math.max(0, y)
    r = Math.min(width, r)
    b = Math.min(height, b)
    if (x >= r || y >= b) return
    for (let j = y; j < b; j++)
      for (let i = x; i < r; i++) {
        const at = j * stride + (i >> 5),
          bit = 1 << (i & 31)
        if (solid) mask[at] |= bit
        else mask[at] &= ~bit
      }
    this.edits.push({ ms: this.time, id, solid, rect: [x, y, r, b] })
  }
  explode(a) {
    const x = Math.floor(a.x),
      y = Math.ceil(a.y)
    const blocked = materialAt(this.map, x, y) !== 0
    if (!blocked) {
      const top = Math.ceil(a.y - 0.42 / unit) - 32
      for (let j = 0; j < 64; j++) {
        let l = 0,
          r = 64
        while (l < r && !this.rules.blast[j * 64 + l]) l++
        while (r > l && !this.rules.blast[j * 64 + r - 1]) r--
        if (l < r) this.write([x - 32 + l, top + j, x - 32 + r, top + j + 1], false, a.id)
      }
    } else this.event(a, 'Protected blast center')
    this.cue(this.nuking ? 21 : 31, a, this.nuking ? 1 : 4)
    if (!this.nuking)
      this.effects.push({ ms: this.time, x: a.x, y: a.y - 2.8 / unit, name: 'Sound Oh No · Go' })
    this.finish(a, 'Exploded')
  }
  scan(x, y, dy) {
    const bottom = Math.min(this.map.height - 1, Math.ceil(y + dy) + 1)
    for (let row = Math.ceil(y); row <= bottom; row++) if (solidAt(this.map, Math.floor(x), row)) return row
    return null
  }
  turn(a, reason) {
    a.dir = -a.dir
    this.event(a, reason)
  }
  blocked(a, x, y) {
    for (const b of this.blockers) {
      if (b === a || b.out || !['Block', 'Explode'].includes(b.state)) continue
      const height = (b.y - y) * unit
      if (height <= -0.49 || height >= 1.19) continue
      if (Math.abs(x - b.x) * unit < 0.5 && (Math.abs(a.x - b.x) * unit > 0.5 || a.vm)) return true
    }
    return false
  }
  walk(a) {
    const dx = (a.dir * this.cfg.WalkSpeed) / unit,
      x = a.x + dx
    const col = Math.floor(x)
    let y = Math.ceil(a.y)
    if (solidAt(this.map, col, y)) {
      while (y > 0 && solidAt(this.map, col, y - 1)) y--
    } else y = this.scan(x, a.y - 1, -this.cfg.Gravity / unit)
    if (this.blocked(a, x, y ?? a.y)) {
      this.turn(a, 'Blocker')
      a.x -= dx
    } else if (y !== null && (a.y - y) * unit >= this.cfg.TurnAroundHeight) {
      if (a.climber) {
        a.x -= 2 * dx
        this.enter(a, 'Climb', 'High step')
      } else {
        this.turn(a, 'Wall')
        a.x -= dx
      }
    } else {
      a.x = x
      if (y !== null) a.y = y
      else this.enter(a, 'Fall', 'Lost support')
    }
  }
  climb(a) {
    const y = a.y - this.cfg.ClimbSpeed / unit
    const row = Math.ceil(y) - 5,
      x = Math.floor(a.x)
    let distance = 0
    while (distance < 4 && !solidAt(this.map, x + distance * a.dir, row)) distance++
    if (row <= 1 || distance === 0) {
      this.turn(a, 'Overhang')
      this.enter(a, 'Walk', 'Climb obstructed')
    } else if (distance === 4) {
      a.x += (a.dir * 2 * this.cfg.WalkSpeed) / unit
      a.y = y
      this.enter(a, 'Walk', 'Crest')
    } else {
      if (distance === 3) a.x += a.dir
      a.y = y
    }
  }
  fall(a) {
    const floating = a.state === 'Float'
    const dy = -(this.cfg.Gravity + (floating ? this.cfg.AirResistance : 0)) / unit
    const floor = this.scan(a.x, a.y, dy)
    if (!floating && a.floater && (a.y + dy - a.fallY) * unit > this.cfg.UmbrellaHeight) {
      a.y = Math.min(a.y + dy, floor ?? Infinity)
      this.cue(47, a, 4)
      this.enter(a, 'Float', 'Umbrella opened')
    } else if (floor === null) a.y += dy
    else {
      a.y = floor
      const height = (a.y - a.fallY) * unit
      if (!floating && height > this.cfg.MaxFallingHeight) this.finish(a, 'Splat')
      else {
        if (!floating && height > 3) {
          this.cue(22, a)
          this.effects.push({
            ms: this.time,
            x: a.x,
            y: a.y,
            name: 'Lemming Landing Puff ' + this.level.theme + ' · Go',
          })
        }
        this.enter(a, 'Walk', 'Landed')
      }
    }
  }
  script(a) {
    const vm = a.vm
    const cues = vm.state.effects.length,
      ops = vm.state.trace.length
    const s = vm.update(this.time - a.since)
    const [x, y] = s.level.start
    for (let i = ops; i < s.trace.length; i++) s.trace[i].ms = this.time
    for (let i = cues; i < s.effects.length; i++) {
      const fx = s.effects[i]
      if (fx.name === 'EffectSoundChink') this.cue(20, a)
      this.effects.push({ ms: this.time, x: x + fx.x, y: y - fx.y, name: fx.name, dir: fx.dir ?? a.dir })
    }
    const nextX = x + s.x,
      nextY = y - s.y
    if (this.blocked(a, nextX + s.offset[0], nextY - s.offset[1])) {
      this.turn(a, 'Blocker interrupted script')
      this.enter(a, 'Walk', 'Script interrupted')
      return
    }
    a.x = nextX
    a.y = nextY
    a.dir = s.dir
    if (s.halted) {
      this.enter(a, s.reason === 'Brick limit' ? 'Shrug' : 'Walk', s.reason)
    }
  }
  interact(a) {
    for (const t of this.targets) {
      const [l, top, r, b] = triggerBounds(t, this.time, this.rules)
      if (a.x < l || a.x > r || a.y < top || a.y > b || this.time < t.busyUntil) continue
      const type = t.type ?? 1
      if (this.time > (t.lastSound ?? 0) + 200) {
        this.cue(this.rules.triggerSounds[type - 1], a, [1, 13, 14].includes(type) ? 4 : 1)
        t.lastSound = this.time
      }
      if (t.kind === 'ExitPoint') {
        if (!this.cheered)
          this.effects.push({ ms: this.time, x: t.x, y: t.y - 2.8 / unit, name: 'Sound Yippee · Go' })
        this.cheered = true
        return this.finish(a, 'Saved')
      }
      const clip = this.rules.clips[triggerClip(t)]
      t.triggered = this.time
      if (clip && ![10, 15].includes(t.type)) t.busyUntil = this.time + duration(clip) - 200
      if (t.type === 13) {
        this.effects.push({ ms: this.time, x: a.x, y: top, name: 'Lemming Splash 1 · Go' })
        this.effects.push({ ms: this.time, x: a.x, y: a.y - 1.4 / unit, name: 'Sound Glub · Go' })
      }
      a.trap = t.type
      this.finish(a, causes[t.type])
      return
    }
  }
  advance(a) {
    if (a.state === 'Explode') {
      if (this.time - a.since >= duration(this.rules.clips['Lemming · Explode'])) return this.explode(a)
    } else if (a.state === 'Walk') this.walk(a)
    else if (a.state === 'Fall' || a.state === 'Float') this.fall(a)
    else if (a.state === 'Climb') this.climb(a)
    else if (a.state === 'Block' && this.scan(a.x, a.y, 0) === null)
      this.enter(a, 'Fall', 'Blocker lost support')
    else if (a.state === 'Shrug' && this.time - a.since >= duration(this.rules.clips['Lemming · Shrug']))
      this.enter(a, 'Walk', 'Finished shrug')
    if (a.out) return
    if (a.y >= this.map.height || a.x < 0 || a.x >= this.map.width) return this.finish(a, 'Out of bounds')
    this.interact(a)
    if (!a.out && a.bombAt && this.time >= a.bombAt) {
      delete a.bombAt
      this.enter(a, 'Explode', 'Fuse ended')
      this.blockers.push(a)
    }
  }
  tick() {
    if (this.finished || this.time >= this.limit) return
    this.time += this.dt
    this.cheered = false
    if (!this.lab && this.time === this.openAt - 2000) this.cue(27, null, 4)
    if (!this.lab && this.time === this.openAt) this.cue(18)
    if (this.nuking && this.time >= this.nextFuse) this.countdown()
    const due = this.lastRelease === null ? this.firstAt : this.lastRelease + this.interval
    if (!this.lab && !this.nuking && this.released < this.level.total && this.time >= due) {
      const ix = this.released % this.map.entrances.length
      const [x, y] = this.map.entrances[ix]
      this.spawn(x, y + 1.5 / unit, 1, 'Entrance ' + (ix + 1))
      this.released++
      this.lastRelease = this.time
    }
    this.blockers = this.actors.filter((a) => !a.out && (a.state === 'Block' || a.state === 'Explode'))
    for (const a of this.actors) if (!a.out) this.advance(a)
    // UtilityScriptManager runs after the actor pass at BOOT + 0x1d170.
    for (const a of this.actors) if (!a.out && a.vm) this.script(a)
    this.effects = this.effects.filter((e) => this.time - e.ms < 3200)
    if (this.lab && this.time >= this.limit) this.finished = 'Time limit'
    if (!this.lab) {
      // The PSP end check at 0x1ba34 also accepts a remaining group of
      // stationary blockers once the entrances have stopped.
      if (
        this.released === this.level.total &&
        this.blockers.length &&
        !this.nuking &&
        this.actors.every((a) => a.out || a.state === 'Block')
      ) {
        for (const a of this.active) this.finish(a, 'Left blocking')
      }
      if ((this.released >= this.level.total || this.nuking) && this.lost + this.saved === this.released) {
        this.endAt ??= Math.min(this.limit, this.time + this.cfg.EndLevelDelay * 1000)
        if (this.time >= this.endAt)
          this.finished = this.saved >= this.level.save ? 'Target reached' : 'Below target'
      } else if (this.time >= this.limit) {
        for (const a of this.actors) if (!a.out) this.finish(a, 'Time expired')
        this.finished = 'Time expired'
      }
    }
    this.replayInputs()
  }
  replayInputs() {
    while (this.commands[this.cursor]?.ms === this.time) this.apply(this.commands[this.cursor++])
  }
  firstLanding() {
    if (this.lab) return
    this.seek(this.firstAt)
    while (
      !this.finished &&
      (!this.actors.length || (this.actors[0].state === 'Fall' && !this.actors[0].out))
    )
      this.tick()
  }
  seek(ms) {
    const target = clamp(Math.round(ms / this.dt) * this.dt, 0, this.limit)
    if (target < this.time) {
      this.reset()
      this.replayInputs()
    }
    while (this.time < target && !this.finished) this.tick()
    return this.time
  }
  trace() {
    return {
      level: this.level.code,
      lab: this.lab,
      tickMs: this.dt,
      time: this.time,
      commands: this.commands,
      events: this.events,
      edits: this.edits,
      scripts: this.scripts,
      cues: this.cues,
      actors: this.actors.map(({ vm, ...a }) => a),
      saved: this.saved,
      lost: this.lost,
      stock: this.stock,
      rate: this.rate,
      finished: this.finished,
    }
  }
}
