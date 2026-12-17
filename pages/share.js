import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import wasm from '../.local/share-reader.wasm?url'
import { readPackages, inspectPackages } from '../server/share-packages.js'
import { createDecoder } from './share-runtime.js'

export const hash = (bytes) => bytesToHex(sha256(bytes))

let module
export async function prepareSharing() {
  try {
    const response = await fetch(wasm)
    if (!response.ok) throw Error('Game Sharing reader unavailable')
    module = await WebAssembly.compile(await response.arrayBuffer())
  } catch (error) {
    // Keep the main archive usable if the optional module could not load.
    console.warn(error)
  }
}

export function sharePackages(files) {
  if (!module) return []
  try {
    const packages = readPackages(files, hash, createDecoder(module))
    return inspectPackages(files, packages)
  } catch (error) {
    // A changed DAT must not prevent inspection of the rest of the disc.
    console.warn('Skipping Game Sharing', error)
    return []
  }
}
