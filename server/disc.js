import { readIso } from './iso.js'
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
  return readIso(basename(path), fstatSync(fd).size, read, inflateRawSync)
}
