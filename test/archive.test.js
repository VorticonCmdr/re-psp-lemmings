import { decodeTerrain, solidAt, surface, materialAt } from '../shared/terrain.js'
import { replay, editProgram, UtilityInterpreter } from '../shared/utility.js'
import { objectsFor } from '../shared/objects.js'
import { renderModel } from '../src/model.js'
import { hierarchy, localPose, sample, skinning } from '../src/world.js'
import { Float32BufferAttribute } from 'three'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalog } from '../server/catalog.js'
import { spawnSync } from 'node:child_process'
import sharp from 'sharp'

const { list, info, handlers } = catalog('game/Lemmings.ISO')
const group = (g) => list.filter((a) => a.group === g)

test('Disc, ZIP and startup package inventory', () => {
  assert.equal(info.serial, 'UCES-00109')
  const files = group('Files')
  assert.equal(files.length, 431)
  assert.equal(files.filter((a) => a.packed != null).length, 217)
  const laf = handlers[files.find((a) => a.name === 'global.laf').id].raw()
  let count = 0
  for (let p = 0; p < laf.length; ) {
    const end = laf.readUInt32LE(p)
    const b = laf.subarray(p + 4, end)
    assert.ok(files.some((a) => a.size === b.length && handlers[a.id].raw().equals(b)))
    p = end
    count++
  }
  assert.equal(count, 19)
  for (const a of files) assert.equal(handlers[a.id].raw().length, a.size, a.path)
})
test('All level maps, preview maps and graphics decode', async () => {
  assert.equal(group('Levels').length, 156)
  assert.equal(group('Graphics').length, info.sharing ? 156 : 152)
  assert.equal(list[0].name, 'Just dig!')
  for (const a of [...group('Levels'), ...group('Graphics')]) {
    const h = handlers[a.id]
    const img = h.png ? sharp(h.png()) : h.image()
    const { info, data } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    if (a.format === 'PAW' && a.width) {
      assert.ok(info.width >= a.width)
      const tiles = h.raw()
      const map = decodeTerrain(tiles, a, true)
      assert.deepEqual([map.width, map.height], [info.width, info.height])
      assert.ok(data.equals(Buffer.from(map.rgba.buffer)), a.code)
      const start = surface(map, ...map.entrances[0], true)
      assert.ok(solidAt(map, ...start), a.code)
      for (const p of skills) {
        const s = replay(p, 1, { map, start })
        assert.ok(s.halted || s.index === p.events.length - 1, a.code + ' ' + p.skill)
      }
      for (let i = 0; i < tiles.length; i += 10240) assert.ok((tiles.readUInt16LE(i) + 1) * 64 <= info.width)
    } else if (a.width) assert.deepEqual([info.width, info.height], [a.width, a.height], a.path)
    if (a.group === 'Levels') {
      assert.ok(a.name && a.points.length && a.total >= a.save && a.time, a.code)
      assert.ok(data.some((x, i) => i % 4 === 3 && x > 0))
      assert.equal((await h.mini().raw().toBuffer()).length, 256 * 64 * 4)
    }
    if (a.palette) assert.equal(h.palette().length, 2048)
  }
})
test('Animation references, channel lengths and mesh indices', () => {
  assert.equal(group('Clips').length, 164)
  assert.equal(group('Models').length, info.sharing ? 246 : 243)
  for (const a of group('Clips')) {
    const { clip, nodes, tiles } = JSON.parse(handlers[a.id].motion())
    assert.equal(list[a.sheet].format, 'XImage')
    assert.equal(clip.values.length, 8 * nodes.length + (clip.frames - 1) * clip.stride)
    assert.equal(clip.order.length, nodes.length)
    for (const n of clip.order) {
      assert.ok(tiles[nodes[n].tile])
      assert.equal(nodes[n].uv.length, nodes[n].points.length)
    }
  }
  for (const a of group('Models')) {
    const { v, t } = JSON.parse(handlers[a.id].mesh())
    assert.ok(t.length && t.every((face) => face.every((i) => i >= 0 && i < v.length)))
    assert.ok(v.every((p) => p.every(Number.isFinite)))
  }
})
test('Every mesh resolves a surface and renders visible pixels', async () => {
  let pixels
  const canvas = {
    width: 156,
    height: 100,
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: ({ data }) => (pixels = data),
    }),
  }
  let textured = 0
  for (const a of group('Models')) {
    const geo = JSON.parse(handlers[a.id].mesh())
    const m = a.material
    assert.ok(m.name && m.shapeId && m.shader, a.name)
    assert.equal(geo.colors.length, a.vertices)
    assert.ok(geo.colors.every((c) => c.length === 4 && c.every((n) => n >= 0 && n <= 255)))
    if (a.primitive === 'Triangle list') assert.ok(a.faces <= a.vertices / 3)
    if (m.texture) {
      textured++
      assert.equal(list[m.image].format, 'XImage')
      assert.equal(geo.uv.length, a.vertices)
      assert.ok(geo.uv.every((pair) => pair.length === 2 && pair.every(Number.isFinite)))
      const { info, data } = await handlers[m.image]
        .image()
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      geo.tex = { data, width: info.width, height: info.height }
    } else assert.equal(geo.uv.length, 0)
    renderModel(canvas, geo, { yaw: -0.32, pitch: 0.18 })
    assert.ok(
      pixels.some((c, i) => i % 4 === 3 && c > 0),
      a.name,
    )
  }
  assert.equal(textured, info.sharing ? 143 : 140)
})
test('Level objects link to clips or liquid areas and retain their original bounds', () => {
  const all = group('Levels').flatMap(objectsFor)
  assert.equal(all.filter((o) => o.kind === 'EntrancePoint').length, 178)
  assert.equal(all.filter((o) => o.kind === 'ExitPoint').length, 160)
  assert.equal(all.filter((o) => o.kind === 'Trap').length, 250)
  assert.equal(all.filter((o) => !o.clip).length, 117)
  const names = new Set(group('Clips').map((a) => a.name))
  for (const o of all) {
    assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y))
    if (o.clip) assert.ok(names.has(o.clip), o.clip)
    else assert.ok([13, 14].includes(o.type))
    if (o.kind === 'EntrancePoint') continue
    const [l, t, r, b] = o.bounds
    assert.ok(l <= r && t <= b)
    if (o.type === 10) assert.ok(r < o.x)
    if (o.type === 15) assert.ok(l > o.x)
  }
  assert.deepEqual(all.find((o) => !o.clip).bounds, [170, 453, 1577, 511])
})
const worlds = group('Data').flatMap(
  (a) => a.worlds?.map((w, i) => JSON.parse(handlers[a.id].world(i))) ?? [],
)
test('Scene descriptors reach every model, with the original hierarchy and shader variants', () => {
  assert.equal(worlds.length, info.sharing ? 17 : 16)
  const models = new Set()
  let total = 0
  for (const graph of worlds) {
    const rig = hierarchy(graph)
    assert.equal(rig.objects.size, graph.nodes.length)
    total += graph.nodes.length
    for (const node of graph.nodes) {
      const o = rig.objects.get(node.id)
      if (node.parent) assert.equal(o.parent, rig.objects.get(node.parent))
      if (node.asset != null) {
        const a = list[node.asset]
        assert.equal(a.group, 'Models')
        models.add(a.id)
        if (node.variant) {
          assert.equal(node.variant.uv.length, a.vertices)
          assert.equal(list[node.variant.image].format, 'XImage')
        } else assert.equal(node.name, a.material.name)
      }
      if (node.transform?.position) {
        const rest = o.userData.rest.elements
        const pose = localPose(node.transform).elements
        assert.ok(
          pose.every((v, i) => Math.abs(v - rest[i]) < 0.031),
          node.path,
        )
      }
    }
  }
  assert.equal(total, info.sharing ? 1241 : 1225)
  assert.equal(models.size, group('Models').length)
  if (info.sharing) {
    const variants = worlds.find((g) => g.name === 'Loader').nodes.filter((n) => n.variant)
    assert.equal(variants.length, 2)
    assert.equal(list[variants[1].variant.image].name, 'Loader · gold gradient')
  }
})
test('Scene tracks resolve, sample exact keys, respect wrap jumps and use recorded camera paths', () => {
  let keys = 0,
    tracks = 0,
    jumps = 0
  for (const graph of worlds) {
    const rig = hierarchy(graph)
    if (graph.name === 'Background') {
      const choice = rig.choices.find((c) => c.name === 'INTRO')
      const first = rig.camera(choice, 0),
        last = rig.camera(choice, choice.duration)
      // The front-end camera returns to its starting point after 30 seconds.
      assert.ok(first.eye.distanceTo(rig.camera(choice, choice.duration / 2).eye) > 1)
      assert.ok(last.eye.distanceTo(last.target) > 1)
      assert.deepEqual(rig.camera(rig.initial, 0), last)
    }
    for (const c of graph.clips)
      for (const t of c.tracks) {
        tracks++
        assert.ok(rig.objects.has(t.node), t.target)
        for (const [i, key] of t.keys.entries()) {
          keys++
          const time = key[4]
          if (time === t.keys[i + 1]?.[4]) {
            jumps++
            continue
          }
          assert.equal(sample(t.keys, time), key[5])
        }
      }
    for (const choice of rig.choices)
      for (const fraction of [0, 0.5, 1]) {
        rig.animate(choice, choice.duration * fraction)
        for (const obj of rig.objects.values()) assert.ok(obj.matrixWorld.elements.every(Number.isFinite))
      }
  }
  assert.equal(tracks, info.sharing ? 605 : 603)
  assert.equal(keys, info.sharing ? 3943 : 3939)
  assert.equal(jumps, 21)
})
test('The five-bone flag deforms and seeks deterministically', () => {
  const graph = worlds.find((g) => g.name === 'Flag')
  const rig = hierarchy(graph),
    node = graph.nodes.find((n) => n.bones)
  const data = JSON.parse(handlers[node.asset].mesh())
  const p = new Float32BufferAttribute(data.v.flat(), 3)
  assert.equal(node.bones.length, 5)
  assert.ok(data.weights.every((row) => Math.abs(row.reduce((a, b) => a + b) - 1) < 0.0001))
  const skin = skinning(rig.objects, node, data, p)
  function pose(t) {
    rig.animate(rig.initial, t)
    skin()
    assert.ok(p.array.every(Number.isFinite))
    return p.array.slice()
  }
  const start = pose(0)
  assert.notDeepEqual(start, pose(0.35))
  assert.deepEqual(start, pose(0))
})

test('All text and language tables', () => {
  for (const a of group('Data')) {
    const text = handlers[a.id].text()
    assert.ok(text && !text.includes('undefined'), a.name)
  }
})
test('Audio, video and poster conversions', async () => {
  assert.equal(group('Sounds').length, 67)
  assert.equal(group('Music').length, 20)
  assert.equal(group('Movies').length, 22)
  for (const a of group('Sounds')) {
    const wave = handlers[a.id].audio()
    assert.equal(wave.length, 44 + a.size * 3.5)
    assert.ok(
      wave.subarray(44).some((b) => b),
      a.name,
    )
  }
  for (const a of [...group('Music'), ...group('Movies')]) {
    const h = handlers[a.id]
    const input = await (h.movie ? h.movie() : h.audio())
    if (!h.movie) {
      assert.equal(input.readUInt32LE(4), input.length - 8)
      assert.equal(input.toString('ascii', 8, 12), 'WAVE')
    }
    if (h.poster) assert.equal((await h.poster()).readUInt16BE(0), 0xffd8)
    const result = spawnSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'packet=stream_index,pts_time', '-of', 'csv=p=0', 'pipe:0'],
      { input },
    )
    assert.equal(result.status, 0, result.stderr.toString())
    const pts = {}
    for (const line of result.stdout.toString().trim().split('\n')) {
      const [id, time] = line.split(',')
      if (time) pts[id] = Number(time)
    }
    assert.equal(Object.keys(pts).length, a.category === 'With audio' ? 2 : 1, a.name)
    for (const duration of Object.values(pts))
      assert.ok(Math.abs(a.time - duration) < 0.35, a.name + ' ' + duration + ' vs ' + a.time)
  }
})

test('Recovered scene keys, atlas coordinates, scripts and duplicate maps', () => {
  const finds = list.filter((a) => a.finding)
  assert.equal(finds.length, info.sharing ? 75 : 63)
  const scenes = finds.filter((a) => a.scene)
  assert.equal(scenes.length, info.sharing ? 25 : 24)
  let keys = 0
  for (const a of scenes) {
    const { tracks } = JSON.parse(handlers[a.id].text())
    for (const t of tracks) {
      assert.ok(t.target && t.keys.length)
      for (const row of t.keys) assert.ok(row.length === 6 && row.every(Number.isFinite))
      keys += t.keys.length
    }
  }
  assert.equal(keys, info.sharing ? 3943 : 3939)
  let glyphs = 0
  for (const a of finds.filter((a) => a.regions)) {
    if (a.regions.font) glyphs += a.regions.count
    for (const { u, v, w, h } of a.regions.boxes) {
      assert.ok(u >= 0 && v >= 0 && w > 0 && h > 0)
      assert.ok(u + w <= 256 / 255 + 1e-6 && v + h <= 256 / 255 + 1e-6)
    }
  }
  assert.equal(glyphs, 808)
  assert.equal(finds.filter((a) => a.finding === 'Effects and skills').length, 9)
  const extra = finds.find((a) => a.finding === 'Unlisted terrain')
  assert.ok(handlers[extra.id].raw().equals(handlers[extra.link].raw()))
})
test('Embedded Game Sharing resources', { skip: !info.sharing }, () => {
  const shared = list.filter((x) => x.shared)
  assert.equal(shared.length, 12)
  for (const a of shared) {
    if (a.format === 'PBP') {
      assert.ok(handlers[a.id].text().includes('32 matching sounds'))
      assert.ok(list[a.link].code)
    } else {
      assert.deepEqual(a.shared, [1, 2, 3])
      assert.equal(handlers[a.id].raw().length, a.size)
    }
  }
  const en = shared.find((a) => a.format === 'XOM')
  assert.match(en.note, /17 different/)
})

test('All indexed records cover their entire archive with valid references', () => {
  let total = 0
  for (const a of list.filter((a) => a.indexed)) {
    const h = handlers[a.id]
    for (const { rows, start } of JSON.parse(h.records())) {
      total += rows.length - 1
      let pos = 0
      for (const row of rows) {
        assert.equal(row.at, pos)
        assert.ok(row.size > 0)
        pos += row.size
        for (const ref of row.refs || []) assert.ok(rows[ref])
        for (const ref of row.links || []) assert.ok(rows[ref.id])
      }
      if (!a.shared) assert.equal(pos, a.size)
      for (const row of [rows[0], rows.at(-1)]) assert.equal(h.record(start + row.id).length, row.size)
    }
  }
  assert.equal(total, info.sharing ? 18633 : 12196)
})

const skills = list.flatMap((a) => a.programs || [])
const [released, early, later] = skills.filter((p) => p.skill === 'Builder')

test('Six utility scripts match original lines, event counts and command order', () => {
  const text = handlers[group('Data').find((a) => a.name === 'utilityscripts.txt').id]
    .raw()
    .toString('latin1')
  assert.deepEqual(
    skills.map((p) => [p.skill, p.first, p.count]),
    [
      ['Basher', 39, 16],
      ['Digger', 118, 7],
      ['Miner', 148, 8],
      ['Builder', 238, 5],
      ['Builder', 197, 4],
      ['Builder', 217, 3],
    ],
  )
  for (const p of skills) {
    assert.equal(text.slice(p.start, p.start + p.source.length), p.source)
    const result = replay(p, 1)
    assert.equal(result.index + 1, p.count)
    for (const ev of p.events) {
      const snapshot = replay(p, ev.at)
      assert.deepEqual(
        snapshot.trace,
        result.trace.filter((r) => r.at <= ev.at),
      )
      assert.ok(group('Clips').some((a) => a.name === 'Lemming · ' + snapshot.anim))
      for (const row of snapshot.trace) assert.ok(text.split(/\r?\n/)[row.line - 1].includes(row.value))
    }
  }
})
test('Commented Builder drafts preserve their own disabled lines, move and placement timing', () => {
  assert.deepEqual(
    early.events.map((e) => e.at),
    [0, 0.01, 0.02, 1],
  )
  assert.deepEqual(
    later.events.map((e) => e.at),
    [0, 0.5, 1],
  )
  assert.equal(replay(early, 0).x, 7)
  assert.deepEqual(replay(early, 0.01).bricks, [{ x: 7, y: 3.5 }])
  assert.equal(replay(later, 0).x, 0)
  assert.equal(replay(later, 1, true).halted, false)
  assert.equal(replay(later, 1).y, 3.5)
  assert.equal(replay(released, 0.499).bricks.length, 0)
  assert.equal(replay(released, 0.5).bricks.length, 1)
  assert.deepEqual(replay(released, 0.7).offset, [7, 3.501])
  assert.equal(replay(released, 0.7).y, 0)
  assert.equal(replay(released, 1).y, 3.501)
  const failed = replay(released, 1, true)
  assert.equal(failed.time, 0.51)
  assert.ok(failed.halted)
  assert.equal(failed.trace.at(-1).line, 253)
  assert.equal(failed.y, 0)
  assert.equal(replay(released, 0).bricks.length, 0)
})
test('Excavation, coordinate deltas, particles and clip switches', () => {
  const [bash, dig, mine] = skills
  assert.deepEqual(
    [0.289, 0.29, 0.789, 0.79].map((t) => replay(dig, t).anim),
    ['Dig1', 'Dig2', 'Dig2', 'Dig3'],
  )
  assert.deepEqual(
    [bash, dig, mine].map((p) => {
      const s = replay(p, 1)
      return [s.x, s.y, s.cuts.length, s.effects.length, s.trace.length]
    }),
    [
      [34, 0, 10, 2, 29],
      [0, -6, 2, 1, 8],
      [14, -7, 10, 1, 18],
    ],
  )
  assert.equal(replay(bash, 1, true).cuts.length, 1)
  assert.equal(replay(mine, 1, true).cuts.length, 0)
  assert.equal(replay(mine, 1, true).time, 0)
})

test('Utility loader quantizes percentages, reads speeds and advances one record per update', () => {
  const [bash, dig, mine] = skills
  assert.deepEqual(
    [bash, dig, mine, released].map((p) => p.speed),
    [0.7, 1.35, 1.03, 1.4],
  )
  assert.deepEqual(
    dig.events.map((e) => e.sourceAt),
    [0, 0.291, 0.49, 0.5, 0.791, 0.99, 1],
  )
  const machine = new UtilityInterpreter(released, { frames: 60, fps: 30 })
  assert.deepEqual(machine.thresholds, [0, 875, 892, 1225, 1750])
  assert.equal(machine.update(0).index, 0)
  assert.equal(machine.update(624).bricks.length, 0)
  assert.equal(machine.update(625).bricks.length, 1)
  assert.equal(machine.update(1000).index, 2)
  assert.equal(machine.update(1010).index, 3)
  assert.equal(machine.update(1250).x, 7)
  const next = machine.update(1251)
  assert.equal(next.cycle, 2)
  assert.equal(next.index, 0)
  assert.equal(next.brickCount, 1)
  assert.throws(() => machine.update(10), RangeError)
  assert.equal(machine.seek(1, 0.1).bricks.length, 0)
  const digger = new UtilityInterpreter(dig)
  assert.equal(dig.anim, 'Dig1')
  assert.equal(digger.duration, 1016)
  assert.equal(digger.update(0).anim, 'Dig1')
  assert.equal(digger.update(217).anim, 'Dig1')
  assert.equal(digger.update(218).anim, 'Dig2')
})

test('Builder carries a counter, uses the block size and finishes differently in each version', () => {
  const states = [released, early, later].map((p) => replay(p, 1, { cycle: 13 }))
  assert.deepEqual(
    states.map((s) => [s.cycle, s.time, s.x, s.y]),
    [
      [12, 0.7, 84, 42.012],
      [12, 1, 84, 42],
      [13, 0, 84, 42],
    ],
  )
  for (const s of states) {
    assert.equal(s.reason, 'Brick limit')
    assert.equal(s.bricks.length, 12)
    assert.equal(s.brickCount, 0)
    assert.equal(s.anim, 'BuildEnd')
    assert.deepEqual(
      s.sounds.map((c) => c.cycle),
      [10, 11, 12],
    )
    assert.equal(s.trace.at(-1).value, 'CHECK_BRICK')
  }
  assert.deepEqual(states[0].edits[0].rect, [0, -3, 16, 1])
  const left = replay(released, 1, { cycle: 12, facing: 'left' })
  assert.deepEqual(left.edits[0].rect, [-16, -3, 0, 1])
  assert.equal(left.x, -84)
  assert.deepEqual(left.offset, [-7, 3.501])
  assert.equal(replay(released, 0.5, { cycle: 12 }).halted, false)
})

test('Probes use the modified pixel surface, mirror X, commit offsets and suppress later effects', () => {
  const [bash, dig, mine] = skills
  const vm = new UtilityInterpreter(bash)
  assert.ok(vm.sample(15, -30))
  const s = vm.seek(1, 0.01)
  assert.deepEqual(
    s.trace.map((c) => c.command),
    ['movelemming', 'removeland', 'operation', 'particlefx'],
  )
  assert.deepEqual(s.cuts[0].rect, [15, -30, 35, -25])
  assert.ok(!vm.sample(34, -26))
  assert.ok(vm.sample(35, -26))
  const stopped = replay(bash, 1, { mode: 'fail', facing: 'left' })
  assert.equal(stopped.effects.length, 0)
  assert.deepEqual(stopped.cuts[0].rect, [-34, -30, -14, -25])
  assert.deepEqual(stopped.hotspot, [-47, -20, -21, -7])
  const gap = replay(bash, 1, { mode: 'gap' })
  assert.equal(gap.reason, 'No land in hotspot')
  assert.equal(gap.x, 27.2)
  assert.equal(gap.time, 0.3)
  assert.ok(gap.checks.at(-1).supported)
  assert.equal(replay(mine, 1, { base: [] }).index, -1)
  assert.equal(replay(dig, 1, { mode: 'gap', cycle: 2 }).reason, 'No support')
  const wall = replay(released, 1, { mode: 'wall', cycle: 3 })
  assert.equal(wall.reason, 'Hit land')
  assert.equal(wall.dir, -1)
  assert.equal(wall.checks.at(-1).kind, 'repeat')
  assert.equal(replay(released, 1, { base: [[4, -20, 6, -10]] }).time, 0.51)
})

test('Local copies run the same dispatcher without changing the source record', () => {
  const copy = editProgram(released, released.source.replace('Movelemming = 7', 'Movelemming = 9'))
  assert.equal(replay(copy, 1).x, 9)
  assert.equal(replay(released, 1).x, 7)
  assert.throws(() => editProgram(released, released.source.replace('Build\r', 'Unknown\r')), /animation/)
  assert.throws(() => editProgram(released, released.source.replace('PLACE_BRICK', 'UNKNOWN')), /line/)
  assert.throws(
    () => editProgram(released, released.source.replace('0,-25,7,-10', '0,-250,200,-10')),
    /hotspot/,
  )
})

function terrainFor(code) {
  const level = group('Levels').find((l) => l.code === code)
  return decodeTerrain(handlers[level.id].raw(), level)
}

test('Fun 01 has a finite shaft. Backward seeking restores the original PAW', () => {
  const map = terrainFor('fun001')
  const start = surface(map, ...map.entrances[0], true)
  assert.deepEqual(start, [736, 222])
  const machine = new UtilityInterpreter(skills[1], { map, start })
  const s = machine.seek(50, 1)
  assert.equal(s.cycle, 20)
  assert.equal(s.cuts.length, 40)
  assert.equal(s.reason, 'No support')
  assert.deepEqual(s.trace.at(-1).mapPosition, [736, 342])
  assert.equal(machine.sample(0, 0), false)
  assert.ok(solidAt(map, ...start))
  machine.seek(1, 0)
  assert.equal(machine.sample(0, 0), true)
  assert.throws(() => new UtilityInterpreter(released, { map, start: [map.width, 12] }), RangeError)
  const builder = new UtilityInterpreter(released, { map, start })
  builder.seek(1, 0.5)
  assert.ok(builder.sample(0, -2))
  assert.equal(solidAt(map, 736, 220), false)
  assert.equal(replay(released, 0.5, { map, start: [0, 0] }).edits.length, 0)
})

test('All material records survive parsing, with inclusive edges, overlap order and directional checks', () => {
  const regions = group('Levels').flatMap((l) => l.materials)
  assert.deepEqual(
    [1, 2, 3].map((type) => regions.filter((r) => r[0] === type).length),
    [345, 12, 6],
  )
  const map = terrainFor('fun011')
  assert.equal(materialAt(map, 463, 439), 1)
  assert.equal(materialAt(map, 463, 438), 2)
  assert.equal(materialAt(map, 462, 438), 0)
  const [bash, dig] = skills
  const stop = replay(dig, 1, { map, start: [327, 441] })
  assert.equal(stop.reason, 'Indestructible terrain')
  assert.equal(stop.trace.length, 0)
  assert.deepEqual(stop.checks[0].contact, [327, 441])
  assert.equal(replay(bash, 1, { map, start: [438, 440] }).reason, 'One-way terrain')
  assert.equal(replay(bash, 1, { map, start: [700, 192], facing: 'left' }).halted, false)
  const other = terrainFor('fun024')
  assert.equal(replay(bash, 1, { map: other, start: [862, 182], facing: 'left' }).reason, 'One-way terrain')
  assert.equal(replay(bash, 1, { map: other, start: [730, 169] }).halted, false)
  assert.equal(terrainFor('tri023').regions.length, 6)
})
