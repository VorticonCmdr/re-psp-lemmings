// Build the optional standalone format reader. No ISO access during build.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, copyFileSync, chmodSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
const rev = 'c156627db7634d395c380c0a9589130f603307fc'
const cwd = mkdtempSync(join(tmpdir(), 'lemmings-psp-'))
const run = (bin, ...args) => execFileSync(bin, args, { cwd, stdio: 'inherit' })
const wasm = process.argv[2] === '--wasm'
const checkout = process.argv[wasm ? 3 : 2]
const source = checkout ? resolve(checkout) : join(cwd, 'upstream')
if (!checkout) {
  run('git', 'init', '-q', source)
  run('git', '-C', source, 'fetch', '--depth=1', 'https://github.com/John-K/pspdecrypt.git', rev)
  run('git', '-C', source, 'checkout', '--detach', 'FETCH_HEAD')
}
if (execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== rev)
  throw Error('Unexpected PSP reader revision')
mkdirSync('.local', { recursive: true })
if (wasm) {
  // Compile the exact source archive offered alongside the module on Pages.
  const archive = join(cwd, 'share-reader-source.tar.gz')
  run(
    'git',
    '-C',
    source,
    'archive',
    '--format=tar.gz',
    '--prefix=share-reader/',
    '--add-file=' + resolve('scripts/share-reader.cpp'),
    '--add-file=' + resolve('scripts/build-share-wasm.mjs'),
    '-o',
    archive,
    rev,
    'LICENSE.TXT',
    'CommonTypes.h',
    'Swap.h',
    'PrxDecrypter.cpp',
    'PrxDecrypter.h',
    'libkirk',
  )
  run('tar', '-xzf', archive)
  const dir = join(cwd, 'share-reader')
  const localZig = resolve('.local/wasm-toolchain/ziglang/zig')
  execFileSync(process.execPath, ['build-share-wasm.mjs'], {
    cwd: dir,
    stdio: 'inherit',
    env: {
      ...process.env,
      ZIG: process.env.ZIG || (existsSync(localZig) ? localZig : 'zig'),
      ZIG_GLOBAL_CACHE_DIR: process.env.ZIG_GLOBAL_CACHE_DIR || resolve('.local/zig-cache'),
    },
  })
  copyFileSync(archive, '.local/share-reader-source.tar.gz')
  copyFileSync(join(dir, 'share-reader.wasm'), '.local/share-reader.wasm')
  console.log('Built the WebAssembly reader and source archive for Pages.')
} else {
  const units = ['AES', 'SHA1', 'bn', 'ec', 'kirk_engine']
  run('cc', '-O2', '-std=c11', '-c', ...units.map((u) => join(source, 'libkirk', u + '.c')))
  run(
    'c++',
    '-O2',
    '-std=c++17',
    '-I',
    source,
    resolve('scripts/share-reader.cpp'),
    join(source, 'PrxDecrypter.cpp'),
    ...units.map((u) => u + '.o'),
    '-o',
    'share-reader',
  )
  copyFileSync(join(cwd, 'share-reader'), '.local/share-reader')
  chmodSync('.local/share-reader', 0o755)
  console.log('Installed .local/share-reader. Restart Vite to refresh Game Sharing assets.')
}
