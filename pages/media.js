import { movieAudio, mediaArgs } from '../server/audio.js'
import wasm from '@ffmpeg/core/wasm?url'
export { sounds, effect } from '../server/audio.js'

let core
export async function transcode(bytes, kind, template, seek = 0) {
  core ??= import('@ffmpeg/core')
    .then(async ({ default: create }) => {
      const response = await fetch(wasm)
      if (!response.ok) throw Error('Could not download the media decoder.')
      return create({ wasmBinary: new Uint8Array(await response.arrayBuffer()) })
    })
    .catch((error) => {
      core = undefined
      throw error
    })
  const ff = await core
  const audio = kind === 'movie' && movieAudio(bytes, template)
  const args = mediaArgs(kind, seek, 'input', audio && 'audio.wav')
  try {
    ff.FS.writeFile('input', bytes)
    if (audio) ff.FS.writeFile('audio.wav', audio)
    if (ff.exec(...args, 'output') !== 0) throw Error('Media conversion failed.')
    return ff.FS.readFile('output')
  } finally {
    ff.reset()
    for (const name of ['input', 'audio.wav', 'output']) {
      if (ff.FS.analyzePath(name).exists) ff.FS.unlink(name)
    }
  }
}
