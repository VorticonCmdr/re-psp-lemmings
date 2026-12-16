import { solidAt, materialAt } from './terrain.js'

// The utility file is ASCII. Keep original line numbers, byte offsets and
// comments for inspection, even where we interpret a commented-out draft.
const widths = { hotspot: 4, movelemming: 2, removeland: 4, graphicaloffset: 2 }

const speedKey = { Builder: 'Build', Basher: 'Burrow', Digger: 'Dig', Miner: 'Pick' }

export function programs(text, config = '') {
  const speeds = Object.fromEntries(
    [...config.matchAll(/^(\w+)Speed\s*=\s*([\d.]+)/gm)].map(([, k, v]) => [k, Number(v)]),
  )
  const blockSize = Number(config.match(/^BuildingBlockSize\s*=\s*(\d+)/m)?.[1] ?? 4)
  // The format example in the preamble has a space after the comment marker.
  const headers = [...text.matchAll(/^(\/\/)?\[(\w+)\][ \t]*\r?$/gm)]
  let draft = 0
  return headers.map((header, i) => {
    const [, commented, skill] = header
    const version = commented ? 'Draft ' + ++draft : 'Release'
    const start = header.index
    const source = text
      .slice(start, headers[i + 1]?.index ?? text.length)
      .replace(/^\/{10,}\r?\n?$/m, '')
      .trimEnd()
    const first = text.slice(0, start).split('\n').length
    const events = []
    const script = {
      skill,
      version,
      source,
      start,
      first,
      events,
      blockSize,
      gravity: Number(config.match(/^Gravity\s*=\s*(-?[\d.]+)/m)?.[1] ?? -0.11),
      speed: speeds[speedKey[skill]] ?? 1,
    }
    let current
    function invalid(line) {
      throw Error('Invalid utility script at line ' + line)
    }
    source.split(/\r?\n/).forEach((raw, index) => {
      if (!index) return
      const line = first + index
      // Only remove the outer layer. ////Event remains disabled in Draft 2.
      const content = (commented ? raw.replace(/^\/\//, '') : raw).split('//')[0].trim()
      if (!content) return
      const pair = content.match(/^(\w+)\s*=\s*(.+)$/)
      if (!pair) invalid(line)
      const key = pair[1].toLowerCase(),
        value = pair[2]
      let args
      if (Object.hasOwn(widths, key)) {
        if (value.split(',').some((n) => !n.trim())) invalid(line)
        args = value.split(',').map(Number)
        if (args.length !== widths[key] || !args.every(Number.isFinite)) invalid(line)
      }
      if (key === 'event') {
        const sourceAt = Number(value)
        // The loader multiplies a float by 100 and truncates it (0x9fd4).
        const at = Math.trunc(Math.fround(Math.fround(sourceAt) * 100)) / 100
        if (!(sourceAt >= 0 && sourceAt <= 1) || (current && at < current.at)) invalid(line)
        current = { at, sourceAt, line, ops: [] }
        events.push(current)
      } else if (!current) {
        if (key === 'numberofevents') script.count = Number(value)
        else if (key === 'hotspot') script.hotspot = args
        else if (key === 'anim') script.anim = value
        else if (key === 'stop') script.stop = value
        else invalid(line)
      } else if (key === 'numberofregions') current.regions = Number(value)
      else {
        if (
          ![
            'anim',
            'graphicaloffset',
            'operation',
            'movelemming',
            'removeland',
            'particlefx',
            'soundfx',
          ].includes(key)
        )
          invalid(line)
        if (key !== 'removeland' && current.ops.some((o) => o.key === key)) invalid(line)
        if (key === 'operation' && !['CHECK_HOTSPOT', 'CHECK_BRICK', 'PLACE_BRICK'].includes(value))
          invalid(line)
        current.ops.push({ key, value, args, line })
      }
    })
    if (
      !script.hotspot ||
      !events.length ||
      events.length !== script.count ||
      events[0].at !== 0 ||
      events.at(-1).at !== 1
    )
      invalid(first)
    for (const ev of events)
      if (ev.ops.filter((o) => o.key === 'removeland').length !== (ev.regions ?? 0)) invalid(ev.line)
    // When parsing an event Anim, the PSP also copies record zero's
    // animation into the utility descriptor (0xbddc..0xbe94).
    script.anim = events[0].ops.find((o) => o.key === 'anim')?.value ?? script.anim
    return script
  })
}

// The PSP stores fields in a 44-byte event record. Text order matters for
// multiple regions, but the dispatcher has a fixed order for the fields.
const order = ['movelemming', 'removeland', 'graphicaloffset', 'operation', 'particlefx', 'soundfx', 'anim']
export function instructions(event) {
  return [...event.ops].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
}

// World coordinates have positive Y up. Terrain uses half-open rectangles
// in raster coordinates (Y down). Both endpoints in the file are inclusive.
function pixels(x, y, dir, coords) {
  const [a, b, c, d] = coords.map(Math.trunc)
  const left = Math.floor(x),
    top = -Math.floor(y)
  return [left + (dir === 1 ? a : -c), top + b, left + (dir === 1 ? c : -a) + 1, top + d + 1]
}
function contains([l, t, r, b], x, y) {
  return x >= l && x < r && y >= t && y < b
}

// Substitute for the surrounding level. The same geometry drives rendering
// and collision. Callers may supply their own rectangles in world space.
function terrain(skill, mode, dir) {
  const reach = 4096
  const gap = mode === 'gap'
  const floorEnd = skill === 'Builder' ? 5 : gap && skill !== 'Digger' ? 38 : reach
  const base = [[-reach, skill === 'Digger' ? -5 : 0, floorEnd, gap && skill === 'Digger' ? 9 : reach]]
  if (skill === 'Basher' || skill === 'Miner') base.push([8, skill === 'Basher' ? -reach : -24, floorEnd, 0])
  if (mode === 'wall') base.push([24, -reach, reach, reach])
  return dir === 1 ? base : base.map(([l, t, r, b]) => [1 - r, t, 1 - l, b])
}

const f = Math.fround
export class UtilityInterpreter {
  constructor(script, options = {}) {
    this.script = script
    this.options = options
    if (options.map) {
      const [x, y] = options.start ?? []
      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        y < 0 ||
        x >= options.map.width ||
        y >= options.map.height
      )
        throw RangeError('Choose a start pixel inside the PAW')
    }
    this.code = script.events.map(instructions)
    const frames = options.frames ?? (script.skill === 'Builder' ? 60 : script.skill === 'Digger' ? 38 : 68)
    const seconds = script.anim ? f(f(frames / (options.fps ?? 30)) - 0.25) : null
    this.duration = seconds === null ? null : Math.trunc(f(seconds * 1000))
    this.thresholds = script.events.map((e) =>
      seconds === null ? Math.round(e.at * 100) : Math.trunc(f(f(f(e.at) * seconds) * 1000)),
    )
    this.reset()
  }

  reset() {
    const dir = this.options.facing === 'left' ? -1 : 1
    const { map, start } = this.options
    this.state = {
      cycle: 1,
      time: 0,
      index: -1,
      anim: this.script.anim,
      dir,
      x: 0,
      y: 0,
      origin: [0, 0],
      offset: [0, 0],
      level: map
        ? { code: map.code, start, width: map.width, height: map.height, regions: map.regions }
        : undefined,
      base: map ? [] : (this.options.base ?? terrain(this.script.skill, this.options.mode, dir)),
      edits: [],
      cuts: [],
      effects: [],
      sounds: [],
      bricks: [],
      brickCount: 0,
      trace: [],
      checks: [],
      halted: false,
    }
    this.startMs = 0
    this.lastMs = 0
    this.refresh()
    this.probe('start')
    return this.state
  }

  refresh() {
    const s = this.state
    s.hotspot = pixels(s.x + s.offset[0], s.y + s.offset[1], s.dir, this.script.hotspot)
  }

  sample(x, y) {
    const s = this.state
    if (s.level) {
      const [x0, y0] = s.level.start
      if (x + x0 < 0 || y + y0 < 0 || x + x0 >= s.level.width || y + y0 >= s.level.height) return false
    }
    for (let i = s.edits.length - 1; i >= 0; i--) {
      const edit = s.edits[i]
      if (contains(edit.rect, x, y)) return edit.solid
    }
    if (s.level) return solidAt(this.options.map, x + s.level.start[0], y + s.level.start[1])
    return s.base.some((rect) => contains(rect, x, y))
  }

  stop(reason, commitOffset = false) {
    const s = this.state
    s.reason = reason
    s.halted = true
    if (commitOffset) {
      s.x += s.offset[0]
      s.y += s.offset[1]
    }
    if (reason !== 'Brick limit' && s.brickCount) s.dir *= -1
  }

  probe(kind) {
    const s = this.state,
      mode = this.options.mode
    const [l, t, r, b] = s.hotspot
    let contact = null,
      material = 0
    const [x0, y0] = s.level?.start ?? [0, 0]
    for (let y = t; y < b && !contact; y++) {
      for (let x = l; x < r; x++) {
        if (!this.sample(x, y)) continue
        contact = [x0 + x, y0 + y]
        if (s.level) material = materialAt(this.options.map, ...contact)
        break
      }
    }
    const hit = !!contact
    const x = Math.floor(s.x + s.offset[0]),
      y = -s.y - s.offset[1]
    // 0xd774 calls the vertical scan with position + one pixel and
    // abs(Gravity). 0x18c340 initializes the PAW scale to 0.0489.
    const bottom = Math.ceil(y - 1 + Math.abs(this.script.gravity) / 0.0489) + 1
    let support = null
    for (let row = Math.ceil(y) - 1; row <= bottom; row++)
      if (this.sample(x, row)) {
        support = [x0 + x, y0 + row]
        break
      }
    const supported = !!support
    let reason
    if (material === 1) reason = 'Indestructible terrain'
    else if (
      this.script.skill !== 'Digger' &&
      ((material === 2 && s.dir > 0) || (material === 3 && s.dir < 0))
    )
      reason = 'One-way terrain'
    else if (this.script.stop === 'HitLand' && hit) reason = 'Hit land'
    else if (this.script.skill !== 'Builder' && !supported) reason = 'No support'
    else if (!this.script.stop && !hit) reason = 'No land in hotspot'
    if (mode === 'pass' || mode === 'fail')
      reason = mode === 'fail' && kind === 'event' ? 'Forced failure' : undefined
    // A Builder may begin even if the assignment probe fails.
    if (kind === 'start' && this.script.skill === 'Builder') reason = undefined
    const check = {
      cycle: s.cycle,
      at: s.time,
      kind,
      rect: s.hotspot,
      hit,
      contact,
      material,
      supported,
      support,
      reason,
    }
    s.checks.push(check)
    if (reason) this.stop(reason, kind === 'event')
    return check
  }

  // An actor simulation writes to a shared mask immediately. Standalone
  // inspection retains a reversible local edit list as before.
  edit(change) {
    if (this.options.write) this.options.write(change)
    else this.state.edits.push(change)
  }

  place() {
    const s = this.state
    s.brickCount++
    s.bricks.push({ x: s.x, y: s.y })
    // BOOT +0x53b8, +0x54b8 (text-relative): four block units wide.
    // The placement routine subtracts a small epsilon before rasterization.
    const h = this.script.blockSize,
      w = h * 4
    const x = Math.floor(s.x) - (s.dir === 1 ? 0 : w),
      y = -Math.floor(s.y + h - 0.0001)
    // The landscape routine can reject a write at the edge even after
    // the dispatcher has counted the brick.
    const [x0, y0] = s.level?.start ?? [0, 0]
    const fits =
      !s.level || (x + x0 >= w && y + y0 >= h && x + x0 <= s.level.width - w && y + y0 <= s.level.height - h)
    if (fits) this.edit({ solid: true, rect: [x, y, x + w, y + h], cycle: s.cycle, index: s.index })
    else s.bricks.at(-1).rejected = true
    if (s.brickCount >= 10) {
      const cue = { cycle: s.cycle, at: s.time, x: s.x, y: s.y }
      s.effects.push({ ...cue, name: 'EffectSoundChink' })
      s.sounds.push({ ...cue, name: 'CHINK', id: 0x14 })
    }
    if (s.brickCount === 12) {
      s.anim = 'BuildEnd'
      this.startMs = this.lastMs
    }
  }

  step() {
    const s = this.state
    if (s.halted || s.index + 1 >= this.code.length) return s
    const event = this.script.events[++s.index]
    s.time = event.at
    s.offset = [0, 0]
    for (const op of this.code[s.index]) {
      const { key, value, args } = op
      let check, probe
      switch (key) {
        case 'movelemming':
          s.x += s.dir * args[0]
          s.y += args[1]
          break
        case 'graphicaloffset':
          s.offset = [s.dir * args[0], args[1]]
          break
        case 'removeland': {
          const rect = pixels(s.x, s.y, s.dir, args)
          s.cuts.push({ args, index: s.index, x: s.x, y: s.y, rect })
          this.edit({ solid: false, rect, cycle: s.cycle, index: s.index })
          break
        }
        case 'operation':
          if (value === 'PLACE_BRICK') this.place()
          else {
            if (value === 'CHECK_HOTSPOT') {
              this.refresh()
              probe = this.probe('event')
            } else if (s.brickCount === 12) {
              s.brickCount = 0
              this.refresh()
              this.stop('Brick limit', true)
            }
            check = s.halted ? 'stop' : 'pass'
          }
          break
        case 'particlefx':
          s.effects.push({ name: value, at: event.at, cycle: s.cycle, x: s.x, y: s.y, dir: s.dir })
          break
        case 'soundfx':
          // The PSP asserts "TODO - sound effects in script!" for this field.
          throw Error('Unsupported SoundFX at line ' + op.line)
        case 'anim':
          s.anim = value
          break
      }
      s.trace.push({
        cycle: s.cycle,
        event: s.index + 1,
        at: event.at,
        sourceAt: event.sourceAt,
        line: op.line,
        command: key,
        value,
        x: s.x,
        y: s.y,
        mapPosition: s.level ? [s.level.start[0] + s.x, s.level.start[1] - s.y] : undefined,
        dir: s.dir,
        offset: s.offset,
        animation: s.anim,
        bricks: s.bricks.length,
        regions: s.cuts.length,
        check,
        probe,
        halted: s.halted,
        reason: s.reason,
      })
      if (s.halted) break
    }
    if (!s.halted) this.refresh()
    return s
  }

  boundary() {
    const s = this.state
    s.hotspot = pixels(s.x, s.y, s.dir, this.script.hotspot)
    const offset = s.offset
    s.offset = [0, 0]
    this.probe('repeat')
    s.offset = offset
  }

  nextCycle() {
    const s = this.state
    if (s.halted) return s
    if (s.checks.at(-1)?.kind !== 'repeat' || s.checks.at(-1)?.cycle !== s.cycle) this.boundary()
    if (s.halted) return s
    s.cycle++
    s.index = -1
    s.time = 0
    s.origin = [s.x, s.y]
    this.startMs = this.lastMs
    return this.step()
  }

  // One update dispatches at most one due event, plus event zero on wrap.
  // Elapsed milliseconds are relative to assignment, including past cycles.
  update(ms) {
    if (!Number.isFinite(ms) || ms < this.lastMs) throw RangeError('Expected monotonic milliseconds')
    this.lastMs = ms
    const s = this.state
    if (s.halted) return s
    const ticks = Math.trunc(f((ms - this.startMs) * f(this.script.speed)))
    if (ticks >= this.thresholds[s.index + 1]) this.step()
    if (s.halted) return s
    if (this.duration !== null && ticks > this.duration) return this.nextCycle()
    s.time = Math.min(1, ticks / (this.duration ?? 100))
    return s
  }

  // Inspection advances in event time, keeping even sub-frame commands
  // individually reachable. A fresh run makes rewinding fully reversible.
  seek(cycle, time) {
    if (!Number.isSafeInteger(cycle) || cycle < 1 || !(time >= 0 && time <= 1))
      throw RangeError('Invalid script time')
    const s = this.state.index === -1 && this.lastMs === 0 && !this.state.halted ? this.state : this.reset()
    while (!s.halted) {
      const target = s.cycle === cycle ? time : 1
      while (!s.halted && this.script.events[s.index + 1]?.at <= target) this.step()
      if (s.halted) break
      s.time = target
      if (s.cycle === cycle) {
        if (target === 1) this.boundary()
        break
      }
      this.nextCycle()
    }
    return s
  }
}

export function replay(script, time, options = {}) {
  if (typeof options === 'boolean') options = { mode: options ? 'fail' : 'pass' }
  return new UtilityInterpreter(script, options).seek(options.cycle ?? 1, time)
}

// Editable copies are deliberately limited to the assets and instructions
// this inspector can render. Never evaluate text as JavaScript.
export function editProgram(base, text) {
  if (text.length > 16384) throw Error('Use at most 16 KB of script text.')
  if (!text.startsWith('[' + base.skill + ']')) throw Error('Keep the [' + base.skill + '] header on line 1.')
  const blocks = programs(text)
  if (blocks.length !== 1 || blocks[0].skill !== base.skill || blocks[0].start !== 0)
    throw Error('Edit one skill at a time.')
  const p = blocks[0]
  if (p.stop && p.stop !== 'HitLand') throw Error('Only HitLand is supported for Stop.')
  const anims = { Builder: ['Build'], Miner: ['Pick'], Basher: ['Burrow'], Digger: ['Dig1', 'Dig2', 'Dig3'] }[
    base.skill
  ]
  function validateRect(args, line) {
    if (args.some((v) => Math.abs(v) > 256)) throw Error('Keep coordinates within ±256 at line ' + line)
    if (args.length === 4 && (args[0] > args[2] || args[1] > args[3]))
      throw Error('Reversed rectangle at line ' + line)
  }
  validateRect(p.hotspot, 'HotSpot')
  if ((p.hotspot[2] - p.hotspot[0] + 1) * (p.hotspot[3] - p.hotspot[1] + 1) > 2048)
    throw Error('Use a smaller hotspot (up to 2048 pixels).')
  if (p.anim && !anims.includes(p.anim)) throw Error('Choose an animation from ' + anims.join(', '))
  if (!p.anim && !p.events[0].ops.some((o) => o.key === 'anim')) throw Error('Choose an initial animation.')
  for (const [i, e] of p.events.entries()) {
    if (i && e.at === p.events[i - 1].at) throw Error('Use distinct whole percentages at line ' + e.line)
    for (const o of e.ops) {
      if (o.args) validateRect(o.args, o.line)
      if (
        (o.key === 'anim' && !anims.includes(o.value)) ||
        (o.key === 'particlefx' && !['EffectDig', 'EffectMining', 'EffectBash'].includes(o.value)) ||
        o.key === 'soundfx' ||
        (o.key === 'operation' && o.value !== 'CHECK_HOTSPOT' && p.skill !== 'Builder')
      )
        throw Error('Unsupported ' + o.value + ' at line ' + o.line)
    }
  }
  return {
    ...p,
    speed: base.speed,
    gravity: base.gravity,
    blockSize: base.blockSize,
    version: base.version,
    edited: true,
  }
}
