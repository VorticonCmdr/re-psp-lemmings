// Findings are specific to the supplied European disc. Fail loudly on
// mismatches instead of carrying these conclusions over to another build.
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { openDisc } from '../server/disc.js'
import { catalog } from '../server/catalog.js'
import { hash } from '../server/share.js'
import { sounds } from '../server/media.js'
const path = 'game/Lemmings.ISO'
const { files } = openDisc(path)
const all = [...files.values()]
const iso = readFileSync(path)
console.log('Disc SHA-256', hash(iso))
const disc = all.filter((f) => f.packed == null).sort((a, b) => a.offset - b.offset)
const zip = files.get('PSP_GAME/USRDIR/data.zip')
const packed = zip.read()
let cursor = disc[0].offset
assert.equal(cursor, 77824)
let gaps = 0
for (const f of disc) {
  assert.ok(f.offset >= cursor)
  const gap = iso.subarray(cursor, f.offset)
  assert.ok(!gap.some(Boolean), 'Unaccounted bytes before ' + f.name)
  gaps += gap.length
  cursor = f.offset + f.size
}
const trailing = iso.subarray(-32768)
assert.ok(!iso.subarray(cursor, -32768).some(Boolean))
const match = packed.indexOf(trailing)
assert.ok(match >= 0)
console.log(
  disc.length,
  'ISO files,',
  gaps,
  'zero bytes between files,',
  iso.length - cursor - 32768,
  'trailing zero bytes',
)
console.log('Final 32 KiB duplicate data.zip at disc offset', zip.offset + match)
const members = new Set(all.filter((f) => f.packed != null).map((f) => f.offset))
let headers = 0
for (let at = packed.indexOf('PK\x03\x04'); at >= 0; at = packed.indexOf('PK\x03\x04', at + 4)) {
  const name = packed.toString('utf8', at + 30, at + 30 + packed.readUInt16LE(at + 26))
  if (!name.endsWith('/')) assert.ok(members.delete(zip.offset + at), name)
  headers++
}
assert.equal(headers, packed.readUInt16LE(packed.lastIndexOf('PK\x05\x06') + 10))
assert.equal(members.size, 0)
console.log(headers, 'ZIP local headers accounted for')
const laf = files.get('Common/global.laf').read()
let copies = 0
for (let pos = 0; pos < laf.length; ) {
  const end = laf.readUInt32LE(pos)
  assert.ok(end > pos + 4 && end <= laf.length)
  const slice = laf.subarray(pos + 4, end)
  assert.ok(all.some((f) => f.size === slice.length && slice.equals(f.read())))
  copies++
  pos = end
}
console.log(copies, 'global.laf members match independent files')
let tiles = 0
for (const f of all.filter((f) => f.name.endsWith('.paw'))) {
  const data = f.read()
  assert.equal(data.length % 10240, 0)
  for (let p = 0; p < data.length; p += 10240) {
    assert.ok(!data.subarray(p + 8196, p + 10240).some(Boolean), f.name)
    tiles++
  }
}
console.log(tiles, 'terrain tiles with zero-filled tails')
const samples = files.get('PSP/Audio/SFX.sbr').read()
const ranges = sounds(files.get('PSP/Audio/SFX.sbk')).sort((a, b) => a.offset - b.offset)
let pad = 0
cursor = 0
for (const s of [...ranges, { offset: samples.length, size: 0 }]) {
  assert.ok(s.offset >= cursor)
  const gap = samples.subarray(cursor, s.offset)
  assert.ok(gap.every((x) => x === 0x5f || x === 0xc5))
  pad += gap.length
  cursor = s.offset + s.size
}
console.log(ranges.length, 'audio samples,', pad, 'fill bytes outside their ranges')
if (!existsSync('.local/share-reader')) throw Error('Run npm run setup:share before the complete audit.')
const input = files.get('PSP_GAME/SYSDIR/EBOOT.BIN').read()
assert.equal(hash(input), 'af4804ea38c1ce9012c2b18149e927437e41f579485da23c2b8acc50d1b8bba5')
const decoded = execFileSync('.local/share-reader', [], { input, maxBuffer: 8000000, timeout: 15000 })
assert.ok(decoded.equals(files.get('PSP_GAME/SYSDIR/BOOT.BIN').read()))
console.log('Decoded EBOOT.BIN matches BOOT.BIN')
const { list, handlers, info } = catalog(path)
assert.equal(info.sharing, 3)
const archives = list.filter((a) => a.indexed).flatMap((a) => JSON.parse(handlers[a.id].records()))
const records = archives.flatMap((a) => a.rows.slice(1))
console.log(
  archives.length,
  'indexed archive instances,',
  records.length,
  'records,',
  records.reduce((n, r) => n + (r.links?.length || 0), 0),
  'graph links',
)
for (const [name, items] of Object.entries(
  Object.groupBy(
    list.filter((a) => a.finding),
    (a) => a.finding,
  ),
))
  console.log(items.length, name)
