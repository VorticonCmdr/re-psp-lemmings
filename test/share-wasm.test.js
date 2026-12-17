import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createDecoder } from '../pages/share-runtime.js'
import { openDisc } from '../server/disc.js'
import { hash, shareExecutables } from '../server/share.js'
import { readPackages, inspectPackages } from '../server/share-packages.js'

const reader = '.local/share-reader.wasm'

test('Unknown package bytes never reach the Game Sharing decoder', () => {
  const files = new Map([['PSP_GAME/USRDIR/GameShare/gameshare1.dat', { read: () => Buffer.alloc(512) }]])
  assert.throws(() => readPackages(files, hash, () => assert.fail('Unexpected decode')), /Unrecognized/)
})

test('WebAssembly returns the three original Game Sharing payloads', { skip: !existsSync(reader) }, () => {
  const decode = createDecoder(new WebAssembly.Module(readFileSync(reader)))
  assert.throws(() => decode(Buffer.alloc(12)), /size/)
  assert.throws(() => decode(Buffer.alloc(336)), /Could not decode/)
  const { files } = openDisc('game/Lemmings.ISO')
  const packages = readPackages(files, hash, decode)
  // SHA-256 reference values from the native reader, in DAT order.
  assert.deepEqual(
    packages.map((p) => hash(p.elf)),
    [
      'f17a034be55e9641f7d7477daac0ebdf09478ff574a595d6e7f990f10adb8a6c',
      'b6dfc7f64d70cfd884e82236a65495375266e5c3ad83b5df0e00546b5597b437',
      'a777c1f7239e883223a1849c72a069db46ca7e0122aa2562f14df567c91b4833',
    ],
  )
  for (const { number, elf } of shareExecutables(files)) {
    assert.ok(elf.equals(packages[number - 1].elf), 'Native mismatch in package ' + number)
  }
  assert.deepEqual(
    inspectPackages(files, packages).map((p) => p.code),
    ['fun004', 'fun017', 'team025'],
  )
})
