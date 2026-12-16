import { spawn } from 'node:child_process'
import { movieAudio, mediaArgs } from './audio.js'
export { sounds, effect, movieAudio } from './audio.js'

export function transcode(bytes, kind, template, seek = 0) {
  const audio = kind === 'movie' && movieAudio(bytes, template)
  const args = mediaArgs(kind, seek, 'pipe:0', audio && 'pipe:3')
  return new Promise((resolve, reject) => {
    const task = spawn('ffmpeg', [...args, 'pipe:1'], { stdio: ['pipe', 'pipe', 'pipe', 'pipe'] })
    const parts = []
    let error = ''
    task.stdout.on('data', (b) => parts.push(b))
    task.stderr.on('data', (b) => (error += b))
    task.on('error', reject)
    task.on('close', (code) => {
      if (code !== 0 || !parts.length) return reject(Error(error || 'No media output'))
      const data = Buffer.concat(parts)
      if (kind === 'music') {
        // A non-seekable FFmpeg output carries unknown RIFF lengths.
        const chunk = data.indexOf('data', 36)
        if (chunk < 0) return reject(Error('Missing WAV data'))
        data.writeUInt32LE(data.length - 8, 4)
        data.writeUInt32LE(data.length - chunk - 8, chunk + 4)
      }
      resolve(data)
    })
    task.stdin.on('error', () => {})
    task.stdio[3].on('error', () => {})
    if (audio) task.stdio[3].end(audio)
    task.stdin.end(bytes)
  })
}
