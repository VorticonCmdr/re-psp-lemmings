import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { sounds } from './media.js'

const supported = [
  '7ee4594fea8147b1f697981cda8b3aeffdd6162628dc5313691c5cb313ee4be9',
  '046f53864966ffd7ec6a04041df54855e081f0da5dc0644f1c07fdb68df9c789',
  '8bd8190916b8aea4c177669338034c2830f7cb67f635464b8f48a83ae0a48024',
]
export const hash = (b) => createHash('sha256').update(b).digest('hex')
const reader = resolve('.local/share-reader')
export function shareExecutables(files) {
  if (!existsSync(reader)) return []
  return supported.map((digest, i) => {
    const parent = files.get('PSP_GAME/USRDIR/GameShare/gameshare' + (i + 1) + '.dat')
    const pbp = parent.read()
    if (hash(pbp) !== digest) throw Error('Unrecognized Game Sharing package')
    const elf = execFileSync(reader, [], {
      input: pbp.subarray(pbp.readUInt32LE(32), pbp.readUInt32LE(36)),
      maxBuffer: 8000000,
      timeout: 15000,
    })
    return { parent, number: i + 1, elf, pbp }
  })
}
export function sharePackages(files) {
  return shareExecutables(files).map(({ parent, number, elf, pbp }) => {
    const section = elf.readUInt32LE(32),
      stride = elf.readUInt16LE(46)
    const pool = elf.readUInt32LE(section + stride * elf.readUInt16LE(50) + 16)
    const offsets = Array.from({ length: elf.readUInt16LE(48) }, (_, j) => section + j * stride)
    const data = offsets.find((p) => {
      const s = pool + elf.readUInt32LE(p)
      return elf.toString('ascii', s, elf.indexOf(0, s)) === '.data'
    })
    const start = elf.readUInt32LE(data + 16),
      end = start + elf.readUInt32LE(data + 20)
    const moik = []
    for (let at = elf.indexOf('MOIK', start); at >= 0 && at < end; at = elf.indexOf('MOIK', at + 4))
      moik.push(at)
    if (moik.length !== 8) throw Error('Unexpected shared archive layout')
    const definition = elf.subarray(start, elf.indexOf(0, start))
    const code = definition.toString().match(/Level = (\w+)/)[1]
    const theme = definition.toString().match(/Background = Background_(\w+)/)[1]
    const level = files.get('PSP_GAME/USRDIR/Data/PSP/Levels/' + code + '.paw')
    const mini = files.get('Common/' + code + '.ste')
    const pawOffset = elf.indexOf(level.read(), moik[1])
    if (pawOffset < 0 || elf.indexOf(mini.read(), pawOffset) !== pawOffset + level.size)
      throw Error('Unrecognized shared level')
    const part = (name, at, to) => ({ name, at, size: to - at, read: () => elf.subarray(at, to) })
    const bundles = [2, 3, 4, 6].map((j, k) => {
      const limit = j === 4 ? elf.indexOf('~SCE', moik[j]) : moik[j + 1]
      // Final XBlendModeGL has a 15-byte layout. Skip linker alignment padding.
      const stop = elf.lastIndexOf('CTNR', limit) + 15
      if (elf.subarray(stop, limit).some(Boolean)) throw Error('Unexpected bundle tail')
      return part(['MainGame', 'Permanent', theme, 'SKU'][k] + '.bdl', moik[j], stop)
    })
    // The XDataBank trailer ends with five zero bytes before linker alignment.
    const lang = part('English.xom', moik[1], elf.subarray(0, pawOffset).findLastIndex(Boolean) + 6)
    const bank = part('SFX.sbk', moik[5], elf.lastIndexOf('CTNR', moik[6]) + 28)
    const samples = sounds(bank).filter((s) => s.size)
    const waveStart = Math.ceil((bank.at + bank.size) / 64) * 64
    const master = files.get('PSP/Audio/SFX.sbr').read()
    const retail = sounds(files.get('PSP/Audio/SFX.sbk'))
    for (const sample of samples) {
      const p = waveStart + sample.offset
      const match = retail.find(
        (s) => s.name === sample.name && s.rate === sample.rate && s.size === sample.size,
      )
      if (
        !match ||
        !master.subarray(match.offset, match.offset + match.size).equals(elf.subarray(p, p + sample.size))
      )
        throw Error('Distinct shared sound ' + sample.name)
    }
    const embedded = [
      'audiocodec.prx',
      'sc_sascore.prx',
      'commondata.txt',
      'utilityscripts.txt',
      'BundleStrings.xom',
      'Startup.bdl',
    ].map((name) => {
      const f = [...files.values()].find((x) => x.name.endsWith('/' + name))
      const offset = elf.indexOf(f.read(), start)
      if (offset < 0) throw Error('Missing Game Sharing resource ' + name)
      return { name, offset }
    })
    return {
      findData: (b) => elf.subarray(0, end).indexOf(b, start),
      parent,
      number,
      code,
      theme,
      bundles,
      lang,
      bank,
      samples,
      embedded,
      pawOffset,
      definition,
      start,
      sfo: pbp.subarray(pbp.readUInt32LE(8), pbp.readUInt32LE(12)),
      waveStart,
    }
  })
}
