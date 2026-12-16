import { Experiment, emptyPlan, format } from '../shared/lab.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalog } from '../server/catalog.js'
import { LemmingRun, rulesFrom, triggerBounds } from '../shared/behavior.js'
import { decodeTerrain, solidAt } from '../shared/terrain.js'

const { list, handlers } = catalog('game/Lemmings.ISO')
const common = list.find((a) => a.group === 'Data' && a.path === 'Common/commondata.txt')
const data = JSON.parse(await handlers[common.id].behavior())
const rules = rulesFrom(data, list)
function sim(code, lab = false) {
  const l = list.find((a) => a.code === code)
  return new LemmingRun(l, decodeTerrain(handlers[l.id].raw(), l), rules, { lab })
}
function flat(regions = [], points = []) {
  const map = { width: 640, height: 512, stride: 20, mask: new Uint32Array(20 * 512), regions }
  map.mask.fill(0xffffffff, 20 * 260)
  return new LemmingRun({ ...list[0], points }, map, rules, { lab: true })
}
const assign = (r, skill, id = 1) => r.command({ type: 'skill', skill, id })

test('Actor settings and blast stencil come from UCES-00109', () => {
  assert.deepEqual([rules.tickMs, rules.fuseMs, rules.flameHz, rules.flame.length], [20, 5000, 24, 29])
  assert.equal(
    rules.blast.reduce((a, b) => a + b),
    2440,
  )
  for (let row = 0; row < 64; row++)
    assert.match(rules.blast.slice(64 * row, 64 * row + 64).join(''), /^0*1*0*$/)
  assert.equal(rules.settings.SpawnRateUnit, 2)
  assert.equal(Object.keys(rules.programs).length, 4)
})
test('All 156 maps have usable entrances, stock, actors and trigger data', () => {
  const levels = list.filter((a) => a.code)
  assert.equal(levels.length, 156)
  for (const l of levels) {
    const r = sim(l.code)
    r.firstLanding()
    assert.ok(
      r.events.some((e) => ['Landed', 'Splat'].includes(e.reason)),
      l.code,
    )
    r.seek(11000)
    assert.ok(r.actors.length && r.actors.every((a) => Number.isFinite(a.x + a.y)), l.code)
    assert.ok(Object.values(r.stock).every(Number.isInteger), l.code)
    for (const t of r.targets) assert.ok(triggerBounds(t, r.time, rules).every(Number.isFinite), l.code)
  }
})
test('Just dig! All ten can exit using one Digger, with reversible shared terrain', () => {
  const r = sim('fun001')
  r.firstLanding()
  assert.deepEqual([r.time, r.actors[0].x, r.actors[0].y], [4980, 736, 222])
  assert.match(assign(r, 'Builder'), /No Builder/)
  assert.equal(assign(r, 'Digger'), null)
  assert.match(assign(r, 'Digger'), /Already/)
  assert.equal(r.stock.Digger, 9)
  r.seek(70000)
  assert.deepEqual([r.saved, r.lost, r.finished], [10, 0, 'Target reached'])
  assert.equal(solidAt(r.map, 736, 222), false)
  assert.equal(solidAt(r.base, 736, 222), true)
  assert.ok(r.trace().scripts[0].trace.some((op) => op.command === 'removeland' && op.ms > 4980))
  const result = JSON.stringify(r.trace())
  r.seek(0)
  assert.deepEqual(r.map.mask, r.base.mask)
  assert.equal(r.stock.Digger, 10)
  r.seek(70000)
  assert.equal(JSON.stringify(r.trace()), result)
  r.seek(4960)
  assert.match(assign(r, 'Digger'), /fall/)
  assert.equal(r.command({ type: 'rate', rate: 99 }), null)
  r.seek(5300)
  assert.deepEqual(
    r.commands.map((c) => c.type),
    ['rate'],
  )
  assert.equal(r.stock.Digger, 10)
  assert.equal(r.released, 3)
})
test('Fun 02 long drop and Fun 09 mincer use real PAW and trigger positions', () => {
  const r = sim('fun002')
  r.seek(19140)
  assert.equal(r.actors[0].out, 'Splat')
  r.seek(5060)
  assert.equal(assign(r, 'Floater'), null)
  assert.match(assign(r, 'Floater'), /Already/)
  r.seek(45000)
  assert.ok(r.events.some((e) => e.state === 'Float'))
  assert.equal(r.actors[0].out, 'Saved')
  assert.equal(r.saved, 1)
  const m = sim('fun009')
  m.seek(20100)
  assert.equal(m.interval, 280)
  assert.equal(m.actors[0].out, 'Minced')
  assert.equal(m.lost, 1)
})
test('Rate changes preserve accumulated time and entrances rotate', () => {
  const r = sim('fun017')
  r.firstLanding()
  r.command({ type: 'rate', rate: 99 })
  r.seek(10000)
  assert.deepEqual(
    r.events
      .filter((e) => e.reason.startsWith('Entrance'))
      .slice(0, 5)
      .map((e) => e.x),
    [367, 563, 769, 975, 367],
  )
})
test('Walking reverses at a wall, a climber crests it and a blocker releases on losing support', () => {
  const r = flat()
  r.write([110, 200, 200, 260], true)
  const walker = r.spawn(100, 258),
    climber = r.spawn(100, 258)
  assign(r, 'Climber', 2)
  assign(r, 'Floater', 2)
  r.seek(3400)
  assert.equal(walker.dir, -1)
  assert.deepEqual([climber.y, climber.state, climber.floater], [200, 'Walk', true])
  assert.ok(r.events.some((e) => e.reason === 'Crest'))
  const b = flat()
  const block = b.spawn(100, 258),
    other = b.spawn(70, 258)
  b.tick()
  assert.equal(assign(b, 'Blocker'), null)
  b.seek(700)
  assert.equal(other.dir, -1)
  assert.equal(block.state, 'Block')
  b.write([95, 260, 106, 300], false)
  b.tick()
  assert.equal(block.state, 'Fall')
})
test('Builder completes twelve bricks then shrugs, Basher and Miner cut shared terrain', () => {
  const r = flat()
  r.spawn(100, 258)
  r.tick()
  assign(r, 'Builder')
  r.seek(15800)
  assert.equal(r.edits.length, 12)
  assert.equal(r.actors[0].state, 'Shrug')
  assert.ok(solidAt(r.map, 105, 258))
  r.seek(16400)
  assert.equal(r.actors[0].state, 'Walk')
  for (const skill of ['Basher', 'Miner']) {
    const b = flat()
    if (skill === 'Basher') b.write([110, 200, 200, 260], true)
    const a = b.spawn(100, 258)
    b.tick()
    assert.equal(assign(b, skill), null)
    b.seek(6100)
    assert.ok(b.edits.some((e) => !e.solid))
    assert.ok(a.x > 120)
    assert.equal(a.y > 260, skill === 'Miner')
    assert.equal(assign(b, 'Blocker'), null)
    assert.equal(a.vm, undefined)
    assert.ok(b.trace().scripts[0].trace.length)
  }
})
test('Fuse and explosion sequence remove the ISO stencil unless the center is protected', () => {
  for (const type of [0, 1, 2, 3]) {
    const r = flat(type ? [[type, 90, 250, 110, 270]] : [])
    const a = r.spawn(100, 258)
    r.tick()
    assign(r, 'Blocker')
    assign(r, 'Bomber')
    r.seek(5000)
    assert.equal(a.state, 'Block')
    r.tick()
    assert.equal(a.state, 'Explode')
    r.seek(6020)
    assert.equal(a.out, 'Exploded')
    assert.equal(solidAt(r.map, 100, 260), !!type)
    assert.equal(
      r.edits.reduce((n, e) => n + e.rect[2] - e.rect[0], 0),
      type ? 0 : 2440,
    )
  }
})
test('Group countdown skips inactive actors, staggers live fuses and replays sandbox inputs at zero', () => {
  const r = flat()
  for (const x of [100, 200]) r.command({ type: 'drop', x, y: 250, dir: 1 })
  r.command({ type: 'nuke' })
  assert.equal(r.actors[1].bombAt, undefined)
  r.seek(60)
  assert.deepEqual(
    r.actors.map((a) => a.bombAt),
    [5000, 5060],
  )
  r.seek(6200)
  assert.equal(r.lost, 2)
  r.seek(0)
  assert.equal(r.active.length, 2)
  assert.equal(r.nuking, true)
})
test('Flame jets reverse with facing and retract, mechanical traps lock, liquids distinguish types', () => {
  for (const type of [11, 16]) {
    const r = flat([], [['Trap', type + ',(200,260,2.5)']])
    const o = r.targets[0]
    const [l, , right] = triggerBounds(o, 0, rules)
    assert.ok(l > right)
    r.seek(430)
    const a = r.spawn(type === 11 ? 260 : 140, 258)
    r.tick()
    assert.equal(a.out, 'Burned')
  }
  const r = flat(
    [],
    [
      ['Trap', '4,(200,260,2.5)'],
      ['Trap', '13,(300,260),(350,300)'],
      ['Trap', '14,(400,260),(450,300)'],
    ],
  )
  for (const x of [199, 199, 300, 400]) r.spawn(x, 258)
  r.tick()
  assert.deepEqual(
    r.actors.map((a) => a.out),
    ['Chopped', undefined, 'Drowned', 'Liquid boundary'],
  )
  assert.equal(r.effects.filter((e) => e.name.includes('Splash')).length, 1)
})
test('The native trigger table selects the sound bank, and cues retain tick times', () => {
  const r = sim('fun009')
  r.seek(20100)
  assert.deepEqual(
    r.cues.slice(0, 2).map((c) => [c.ms, c.name]),
    [
      [1000, 'LETSGO1'],
      [3000, 'DOORCREAK'],
    ],
  )
  assert.ok(r.cues.some((c) => c.ms === 20100 && c.name === 'MINCERTRAP'))
  assert.equal(rules.sounds[rules.triggerSounds[0]], 'YIPPEE1')
  assert.equal(rules.sounds[rules.triggerSounds[12]], 'GLUG1')
})
test('Slow openings can miss the time limit. Raising release to 99 lets the entire group emerge', () => {
  for (const code of ['may011', 'may015', 'may016', 'may024', 'may027', 'tax003', 'team023']) {
    const r = sim(code)
    assert.ok(r.firstAt + (r.level.total - 1) * r.interval > r.limit)
    r.firstLanding()
    r.command({ type: 'rate', rate: 99 })
    r.seek(35000)
    assert.equal(r.released, r.level.total, code)
  }
})
test('An all-blocker group ends once the last entrance closes', () => {
  const original = sim('fun009')
  const r = new LemmingRun({ ...original.level, total: 1, save: 1 }, original.map, rules)
  r.firstLanding()
  assign(r, 'Blocker')
  r.seek(10000)
  assert.equal(r.finished, 'Below target')
  assert.equal(r.actors[0].out, 'Left blocking')
})

function experiment(code = 'fun001', lab = false) {
  const r = sim(code, lab)
  return new Experiment(r.level, r.base, rules, {
    format,
    level: code,
    lab,
    time: 0,
    reference: emptyPlan(),
    trial: emptyPlan(),
  })
}
const dig = { type: 'skill', skill: 'Digger', id: 1, ms: 4980 }
test('Lab breakpoints stop inside fast playback and compare the actual modified masks', () => {
  const s = experiment()
  s.edit(dig)
  assert.ok(s.advance(40000, 'difference'))
  assert.deepEqual([s.time, s.a.time, s.b.time], [4980, 4980, 4980])
  assert.equal(s.a.actors[0].state, 'Walk')
  assert.equal(s.b.actors[0].state, 'Digger')
  assert.ok(s.advance(2000, 'operation'))
  assert.equal(s.time, 5200)
  assert.ok(s.advance(2000, 'terrain'))
  assert.equal(s.time, 5360)
  assert.equal(s.delta.removed, 6)
  s.seek(35500)
  assert.equal(s.delta.removed, 2393)
  assert.equal(s.delta.added, 0)
  const path = s.b.path(1)
  assert.equal(path.length, 301)
  s.seek(0)
  assert.equal(s.b.path(1).length, 0)
  assert.equal(s.delta.removed, 0)
  s.seek(35500)
  assert.deepEqual(s.b.path(1), path)
  assert.deepEqual(s.a.map.mask, s.map.mask)
  s.seek(80000)
  assert.deepEqual([s.b.saved, s.a.saved], [10, 0])
  assert.equal(s.b.finished, 'Target reached')
  assert.equal(s.a.time, 80000)
})
test('Editing one tick does not discard future assignments. Rejected actions and redo are stable', () => {
  const s = experiment()
  s.edit(dig)
  s.edit({ ...dig, ms: 9000, id: 2 })
  s.seek(10000)
  s.edit({ ...dig, ms: 4960 }, 0)
  assert.match(s.b.failures.get(0), /fall/)
  assert.equal(s.trial.commands.length, 2)
  s.undo()
  assert.equal(s.b.failures.has(0), false)
  assert.throws(() => s.edit({ type: 'skill', skill: 'Builder', id: 1 }), /No Builder/)
  s.undo(true)
  assert.equal(s.b.failures.has(0), true)
  s.edit(null, 0)
  assert.deepEqual(
    s.trial.commands.map((c) => c.id),
    [2],
  )
})
test('Lab terrain stamps are independently replayable, even at time zero across mask word boundaries', () => {
  const s = experiment('fun001', true)
  s.edit({ type: 'terrain', rect: [710, 130, 785, 136], solid: true })
  assert.equal(s.delta.added, 450)
  s.edit({ type: 'drop', x: 740, y: 126, dir: -1 })
  s.seek(100)
  assert.equal(s.b.actors[0].state, 'Walk')
  s.change(s.trial, s.trial)
  assert.equal(s.delta.added, 0)
  s.edit({ type: 'terrain', rect: [720, 130, 754, 136], solid: false })
  assert.equal(s.delta.removed, 204)
  s.seek(200)
  assert.equal(s.a.actors[0].state, 'Walk')
  assert.equal(s.b.actors[0].state, 'Fall')
  s.seek(0)
  assert.equal(s.delta.removed, 0)
  assert.equal(s.b.actors.length, 1)
  s.seek(200)
  assert.equal(s.delta.removed, 204)
  s.undo()
  assert.equal(s.delta.removed, 0)
})
test('Lab plans and Behavior traces round-trip with both Builder drafts, overrides and no asset payloads', () => {
  const r = sim('fun001', true)
  r.command({ type: 'drop', x: 736, y: 220, dir: 1 })
  r.tick()
  assign(r, 'Builder')
  r.seek(7000)
  const s = new Experiment(r.level, r.base, rules, JSON.parse(JSON.stringify(r.trace())))
  assert.equal(s.different, false)
  for (const builder of ['Draft 1', 'Draft 2']) {
    s.change({ ...s.trial, builder, overrides: { Gravity: -0.09, BuildSpeed: 1.75 } })
    assert.equal(s.b.actors[0].vm.script.version, builder)
    assert.equal(s.b.actors[0].vm.script.gravity, -0.09)
    assert.equal(s.b.actors[0].vm.script.speed, 1.75)
    assert.equal(s.a.actors[0].vm.script.version, 'Release')
    assert.equal(rules.settings.Gravity, -0.11)
    assert.equal(s.a.actors[0].vm.script.speed, 1.4)
    const saved = JSON.stringify(s.save())
    assert.ok(saved.length < 1024)
    const copy = new Experiment(s.level, s.map, rules, JSON.parse(saved))
    assert.deepEqual(copy.b.trace(), s.b.trace())
    assert.deepEqual(copy.a.trace(), s.a.trace())
  }
})
test('Lab validates imported parameters, positions, ticks and commands before replacing a run', () => {
  const s = experiment()
  s.edit(dig)
  const before = JSON.stringify(s.save())
  for (const bad of [
    { ...dig, ms: 21 },
    { ...dig, skill: 'unknown' },
    { type: 'drop', ms: 0, x: 1, y: 1, dir: 1 },
    { type: 'terrain', ms: 10, solid: true, rect: [0, 0, 2, 2] },
    { type: 'terrain', ms: 0, solid: true, rect: [0, 0, 999999, 999999] },
  ])
    assert.throws(() => s.edit(bad))
  for (const overrides of [{ WalkSpeed: -1 }, { AirResistance: 0.2 }, { Gravity: 0 }, { Unused: 1 }])
    assert.throws(() => s.change({ ...s.trial, overrides }))
  assert.equal(JSON.stringify(s.save()), before)
})
