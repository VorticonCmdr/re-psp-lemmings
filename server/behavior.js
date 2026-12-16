// UCES-00109. Read the constants and curve from the code image as data.
// The executable is never loaded as code.
export async function behavior(files, list, handlers) {
  const b = files.get('PSP_GAME/SYSDIR/BOOT.BIN').read().subarray(0x80)
  if (b.readUInt32LE(0x1d1b0) !== 0x24840014) throw Error('Unknown actor update loop')
  const config = files.get('Common/commondata.txt').read().toString('latin1')
  const settings = Object.fromEntries(
    [...config.matchAll(/^(\w+)\s*=\s*(-?[\d.]+)/gm)].map(([, k, v]) => [k, +v]),
  )
  // MainGame.bdl: ExplosionTemplate 644 -> 1359 -> 1314 -> XImage 1223.
  const template = list.find((a) => a.category === 'MainGame' && a.recordId === 1223)
  const pixels = await handlers[template.id].image().ensureAlpha().raw().toBuffer()
  if (pixels.length !== 64 * 64 * 4) throw Error('Unexpected explosion template')
  // 0x1c958 compares the expanded palette color with 0x08000000.
  const blast = Array.from({ length: 4096 }, (_, i) => Number(pixels.readUInt32LE(i * 4) > 0x08000000))
  return {
    settings,
    blast,
    tickMs: b.readUInt16LE(0x1d1b0),
    fuseMs: b.readUInt16LE(0x1b4b4),
    triggerSounds: Array.from({ length: 16 }, (_, i) => b.readUInt32LE(0x271574 + i * 4)),
    flame: Array.from({ length: 29 }, (_, i) => b.readFloatLE(0x2715b4 + 4 * i)),
    flameHz: b.readDoubleLE(0x271670),
  }
}
