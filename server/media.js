import { spawn } from 'node:child_process'
import { archive } from './images.js'

export function sounds(bank) {
  const { strings, chunks } = archive(bank.read())
  return chunks
    .slice(2)
    .map((b) => ({
      name: strings[b[27]],
      rate: b.readUInt16LE(8),
      size: b.readUInt32LE(15),
      offset: b.readUInt32LE(19),
    }))
    .sort((a, b) => a.offset - b.offset)
}

// Sony ADPCM, 28 samples per 16-byte frame.
export function effect(data, rate) {
  const coefficients = [
    [0, 0],
    [60, 0],
    [115, -52],
    [98, -55],
    [122, -60],
  ]
  const wave = Buffer.alloc(44 + (data.length / 16) * 56)
  wave.write('RIFF')
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(rate, 24)
  wave.writeUInt32LE(rate * 2, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(wave.length - 44, 40)
  let a = 0,
    b = 0,
    j = 44
  for (let i = 0; i < data.length; i += 16) {
    const [c, d] = coefficients[data[i] >> 4] || [0, 0]
    for (let k = 0; k < 28; k++) {
      const n = (data[i + 2 + (k >> 1)] >> ((k % 2) * 4)) & 15
      const value = (((n > 7 ? n - 16 : n) << 12) >> (data[i] & 15)) + ((a * c + b * d + 32) >> 6)
      b = a
      a = Math.max(-32768, Math.min(32767, value))
      wave.writeInt16LE(a, j)
      j += 2
    }
  }
  return wave
}

// The MPEG demuxer ignores PSP private audio. Reassemble its ATRAC3+
// frames, remove the eight-byte transport headers and wrap them as WAV.
export function movieAudio(pmf, waveTemplate) {
  const parts = []
  for (let i = 2048; i < pmf.length; i += 2048) {
    let p = i + 14
    while (p + 6 <= i + 2048 && pmf.readUIntBE(p, 3) === 1) {
      const end = p + 6 + pmf.readUInt16BE(p + 4)
      if (pmf[p + 3] === 189) parts.push(pmf.subarray(p + 13 + pmf[p + 8], end))
      p = end
    }
  }
  if (!parts.length) return null
  const stream = Buffer.concat(parts)
  const block = (stream.readUInt16BE(2) & 1023) * 8 + 8
  const frames = []
  for (let i = 0; i + block + 8 <= stream.length; i += block + 8) {
    if (stream.readUInt16BE(i) !== 0xfd0) throw Error('Invalid ATRAC frame')
    frames.push(stream.subarray(i + 8, i + 8 + block))
  }
  const header = Buffer.alloc(80)
  waveTemplate.copy(header, 0, 0, 72)
  header.writeUInt32LE(72 + block * frames.length, 4)
  header.writeUInt32LE(Math.floor((44100 * block) / 2048), 28)
  header.writeUInt16LE(block, 32)
  stream.copy(header, 62, 2, 4)
  header.write('data', 72)
  header.writeUInt32LE(block * frames.length, 76)
  return Buffer.concat([header, ...frames])
}
export function transcode(bytes, kind, template, seek = 0) {
  const args = ['-loglevel', 'error', '-i', 'pipe:0']
  const audio = kind === 'movie' && movieAudio(bytes, template)
  if (audio) args.push('-i', 'pipe:3')
  if (kind === 'poster')
    args.push('-ss', String(seek), '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '3')
  if (kind === 'movie') {
    args.push('-map', '0:v', '-c:v', 'copy')
    if (audio) args.push('-map', '1:a', '-af', 'asetpts=N/SR/TB', '-c:a', 'aac')
    args.push('-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4')
  }
  if (kind === 'music') args.push('-c:a', 'pcm_s16le', '-bitexact', '-f', 'wav')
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
