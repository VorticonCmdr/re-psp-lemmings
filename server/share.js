import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { readPackages, inspectPackages } from './share-packages.js'

export const hash = (b) => createHash('sha256').update(b).digest('hex')
const reader = resolve('.local/share-reader')
export function shareExecutables(files) {
  if (!existsSync(reader)) return []
  return readPackages(files, hash, (input) =>
    execFileSync(reader, [], { input, maxBuffer: 8000000, timeout: 15000 }),
  )
}

export function sharePackages(files) {
  return inspectPackages(files, shareExecutables(files))
}
