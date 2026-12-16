import { inflateSync } from 'fflate'
import { readIso } from '../server/iso.js'

export function openDisc(file) {
  const reader = new FileReaderSync()
  function read(offset, length) {
    if (offset < 0 || length < 0 || offset + length > file.size) throw Error('Incomplete ISO read')
    return Buffer.from(reader.readAsArrayBuffer(file.slice(offset, offset + length)))
  }
  function inflate(bytes, { maxOutputLength }) {
    if (maxOutputLength > 128 * 1024 * 1024) throw Error('Unexpected archive member size')
    const result = inflateSync(bytes, { out: Buffer.alloc(maxOutputLength) })
    if (result.length !== maxOutputLength) throw Error('Incomplete ZIP member')
    return result
  }
  const disc = readIso(file.name, file.size, read, inflate)
  if (disc.info.serial !== 'UCES-00109') throw Error('Expected the European PSP release UCES-00109.')
  return disc
}
