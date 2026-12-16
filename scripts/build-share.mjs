// Build the optional standalone format reader. No ISO access during build.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, copyFileSync, chmodSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
const rev = 'c156627db7634d395c380c0a9589130f603307fc'
const cwd = mkdtempSync(join(tmpdir(), 'lemmings-psp-'))
const run = (bin, ...args) => execFileSync(bin, args, { cwd, stdio: 'inherit' })
const source = process.argv[2] ? resolve(process.argv[2]) : join(cwd, 'upstream')
if (!process.argv[2]) {
  run('git', 'init', '-q', source)
  run('git', '-C', source, 'fetch', '--depth=1', 'https://github.com/John-K/pspdecrypt.git', rev)
  run('git', '-C', source, 'checkout', '--detach', 'FETCH_HEAD')
}
if (execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== rev)
  throw Error('Unexpected PSP reader revision')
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
mkdirSync('.local', { recursive: true })
copyFileSync(join(cwd, 'share-reader'), '.local/share-reader')
chmodSync('.local/share-reader', 0o755)
console.log('Installed .local/share-reader. Restart Vite to refresh Game Sharing assets.')
