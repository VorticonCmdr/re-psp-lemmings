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
