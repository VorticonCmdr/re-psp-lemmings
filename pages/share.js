import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'

export const hash = (bytes) => bytesToHex(sha256(bytes))
// Decrypting the optional embedded packages needs the native helper.
export const sharePackages = () => []
