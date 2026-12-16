// Report build evidence without extracting or running any game code.
import assert from 'node:assert/strict'
import { openDisc } from '../server/disc.js'
import { hash, shareExecutables } from '../server/share.js'

const { files } = openDisc('game/Lemmings.ISO')
const hex = (n) => '0x' + n.toString(16).toUpperCase()

function inspect(label, elf) {
  assert.equal(elf.subarray(0, 6).toString('hex'), '7f454c460101') // ELF32, little-endian
  assert.equal(elf.readUInt16LE(18), 8) // EM_MIPS
  const entry = (i) => elf.readUInt32LE(32) + i * elf.readUInt16LE(46)
  const strings = elf.readUInt32LE(entry(elf.readUInt16LE(50)) + 16)
  const sections = new Map()
  for (let i = 0; i < elf.readUInt16LE(48); i++) {
    const p = entry(i)
    const start = strings + elf.readUInt32LE(p)
    const name = elf.toString('ascii', start, elf.indexOf(0, start))
    const offset = elf.readUInt32LE(p + 16)
    sections.set(name, elf.subarray(offset, offset + elf.readUInt32LE(p + 20)))
  }
  const init = sections.get('.cplinit')
  const rel = sections.get('.rel.cplinit')
  const text = sections.get('.text')
  assert.equal(init.length, rel.length + 8)
  assert.equal(init.readBigUInt64LE(rel.length), 0n)
  for (let p = 0; p < rel.length; p += 8) {
    assert.equal(rel.readUInt32LE(p), p)
    const address = init.readUInt32LE(p)
    assert.ok(address > 0 && address < text.length && address % 4 === 0)
    assert.equal(init.readUInt32LE(p + 4), 0)
  }
  const rodata = sections.get('.rodata').toString('latin1')
  const paths = new Set(
    [
      ...rodata.matchAll(
        /c:[\\/]projects[\\/]lemmings[\\/]main[\\/]src[\\/]lemmingspsp[\\/]([\w.]+\.cpp)\x00/gi,
      ),
    ].map((m) => m[1].toLowerCase()),
  )
  console.log('\n' + label, '· SHA-256', hash(elf))
  console.log('Game-specific .cpp files', paths.size)
  console.log(
    '.cplinit',
    hex(init.byteOffset - elf.byteOffset),
    init.length,
    'bytes,',
    rel.length / 8,
    'relocations',
  )
  console.log('.ctors', sections.get('.ctors').toString('hex'))
  console.log(
    'Version and debug sections',
    [...sections.keys()].filter((k) => /^\.(comment|debug|note|version|stab)/.test(k)),
  )
  console.log('Non-null symbol entries', Math.max(0, (sections.get('.symtab')?.length || 0) / 16 - 1))
  for (const marker of [
    'LemmingsPSPApp.cpp',
    'GameLogic.cpp',
    'C++ runtime abort',
    'LuaExtras.c',
    'Lua 5.0.1',
    'Unity III',
    'LMPSP.3.212.024',
    'Jan 12 2006',
    '09:29:12',
  ]) {
    const at = elf.indexOf(marker)
    if (at >= 0) console.log(hex(at), marker)
  }
  const banners = elf
    .toString('latin1')
    .match(/[ -~]*(?:GCC:|pspsnc|SN Systems|ProDG|Metrowerks|CodeWarrior|\bSNC\b|\bcompiler\b)[ -~]*/gi)
  console.log('Compiler banner candidates', banners || [])
}

inspect('Retail BOOT.BIN', files.get('PSP_GAME/SYSDIR/BOOT.BIN').read())
const packages = shareExecutables(files)
if (!packages.length) console.log('Game Sharing checks skipped. Run npm run setup:share to enable them.')
for (const { number, elf } of packages) inspect('Game Sharing ' + number, elf)
