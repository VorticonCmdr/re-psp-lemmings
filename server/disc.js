import { openSync, readSync, fstatSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { basename } from 'node:path'

export function openDisc(path) {
  const fd = openSync(path, 'r')
  function read(offset, length) {
    const data = Buffer.alloc(length)
    if (readSync(fd, data, 0, length, offset) !== length) throw Error('Incomplete ISO read')
    return data
  }
  const files = new Map()
  function walk(record, prefix) {
    const bytes = read(record.readUInt32LE(2) * 2048, record.readUInt32LE(10))
    for (let i = 0; i < bytes.length; i += bytes[i] || 1) {
      if (!bytes[i] || bytes[i + 33] < 2) continue
      const entry = bytes.subarray(i, i + bytes[i])
      const name = prefix + entry.toString('ascii', 33, 33 + entry[32]).replace(/;1$/, '')
      if (entry[25] & 2) walk(entry, name + '/')
      else {
        const offset = entry.readUInt32LE(2) * 2048,
          size = entry.readUInt32LE(10)
        files.set(name, { name, size, offset, read: () => read(offset, size) })
      }
    }
  }
  const pvd = read(32768, 2048)
  if (pvd.toString('ascii', 1, 6) !== 'CD001') throw Error('Expected ISO 9660')
  walk(pvd.subarray(156), '')
  const zip = files.get('PSP_GAME/USRDIR/data.zip')
  if (!zip) throw Error('Lemmings data.zip missing')
  const tail = read(zip.offset + zip.size - 65557, 65557)
  const end = tail.lastIndexOf('PK\x05\x06')
  const central = read(zip.offset + tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12))
  for (let i = 0; i < central.length; ) {
    if (central.readUInt32LE(i) !== 0x02014b50) throw Error('Invalid ZIP directory')
    const name = central.toString('utf8', i + 46, i + 46 + central.readUInt16LE(i + 28))
    const offset = zip.offset + central.readUInt32LE(i + 42)
    const size = central.readUInt32LE(i + 24),
      packed = central.readUInt32LE(i + 20),
      method = central.readUInt16LE(i + 10)
    i += 46 + central.readUInt16LE(i + 28) + central.readUInt16LE(i + 30) + central.readUInt16LE(i + 32)
    if (name.endsWith('/')) continue
    files.set(name, {
      name,
      size,
      offset,
      packed,
      read() {
        const header = read(offset, 30)
        const bytes = read(offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28), packed)
        return method === 8 ? inflateRawSync(bytes, { maxOutputLength: size }) : bytes
      },
    })
  }
  return {
    files,
    info: {
      name: basename(path),
      size: fstatSync(fd).size,
      system: pvd.toString('ascii', 8, 40).trim(),
      year: pvd.toString('ascii', 813, 817),
      serial: files.get('UMD_DATA.BIN').read().toString().split('|')[0],
    },
  }
}
