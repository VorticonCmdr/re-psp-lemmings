// SPDX-License-Identifier: GPL-3.0-or-later
// Run from the unpacked share-reader source directory with Zig 0.14.1 on PATH.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const zig = process.env.ZIG || 'zig'
const version = execFileSync(zig, ['version'], { encoding: 'utf8' }).trim()
if (version !== '0.14.1') throw Error('Expected Zig 0.14.1')
const build = (tool, ...args) =>
  execFileSync(zig, [tool, '-target', 'wasm32-wasi', '-O3', '-flto', ...args], { stdio: 'inherit' })
const objects = []
for (const name of ['AES', 'SHA1', 'bn', 'ec', 'kirk_engine']) {
  build('cc', '-std=c11', '-c', 'libkirk/' + name + '.c', '-o', name + '.o')
  objects.push(name + '.o')
}
for (const name of ['PrxDecrypter', 'share-reader']) {
  build('c++', '-std=c++17', '-fno-exceptions', '-c', name + '.cpp', '-o', name + '.o')
  objects.push(name + '.o')
}
build('cc', '-mexec-model=reactor', '-s', ...objects, '-o', 'share-reader.wasm')

// No filesystem, network or process APIs in the reader.
const module = new WebAssembly.Module(readFileSync('share-reader.wasm'))
for (const entry of WebAssembly.Module.imports(module)) {
  if (entry.module !== 'wasi_snapshot_preview1' || !['clock_time_get', 'random_get'].includes(entry.name))
    throw Error('Unexpected WebAssembly import ' + entry.name)
}
