import { zlibSync } from 'fflate'

// Keep the RGB values of transparent pixels intact in the exported PNG.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = i & 1 ? (i >>> 1) ^ 0xedb88320 : i >>> 1
  return i
})
function chunk(name, data) {
  const b = Buffer.alloc(12 + data.length)
  b.writeUInt32BE(data.length)
  b.write(name, 4)
  b.set(data, 8)
  let crc = -1
  for (let i = 4; i < b.length - 4; i++) crc = (crc >>> 8) ^ table[(crc ^ b[i]) & 255]
  b.writeUInt32BE(~crc >>> 0, b.length - 4)
  return b
}
function png(pixels, width, height) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header.set([8, 6], 8)
  const stride = width * 4
  const rows = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++)
    rows.set(pixels.subarray(y * stride, y * stride + stride), y * (stride + 1) + 1)
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(rows, { level: 2 })),
    chunk('IEND', []),
  ])
}

// The catalog only uses RGBA buffers, vertical flips and channel previews.
export default function image(bytes, options) {
  let flip = false,
    channel = 'rgba',
    raw = false,
    thumb = 0
  return {
    flip() {
      flip = true
      return this
    },
    resize({ width }) {
      thumb = width
      return this
    },
    removeAlpha() {
      channel = 'rgb'
      return this
    },
    ensureAlpha() {
      return this
    },
    extractChannel() {
      channel = 'alpha'
      return this
    },
    raw() {
      raw = true
      return this
    },
    png() {
      return this
    },
    async toBuffer() {
      let { width, height } = options?.raw ?? {}
      let pixels = bytes
      if (!options) {
        const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        width = img.width
        height = img.height
        const ctx = new OffscreenCanvas(width, height).getContext('2d')
        ctx.drawImage(img, 0, 0)
        img.close()
        pixels = ctx.getImageData(0, 0, width, height).data
      }
      if (flip) {
        const out = Buffer.alloc(pixels.length)
        const stride = width * 4
        for (let y = 0; y < height; y++)
          out.set(pixels.subarray(y * stride, y * stride + stride), (height - 1 - y) * stride)
        pixels = out
      }
      if (raw) return pixels
      if (channel !== 'rgba')
        for (let i = 0; i < pixels.length; i += 4) {
          if (channel === 'alpha') pixels[i] = pixels[i + 1] = pixels[i + 2] = pixels[i + 3]
          pixels[i + 3] = 255
        }
      if (!thumb) return png(pixels, width, height)
      const source = new OffscreenCanvas(width, height)
      source
        .getContext('2d')
        .putImageData(
          new ImageData(
            new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length),
            width,
            height,
          ),
          0,
          0,
        )
      const w = Math.min(thumb, width)
      const canvas = new OffscreenCanvas(w, Math.max(1, Math.round((height * w) / width)))
      canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
      return canvas.convertToBlob()
    },
  }
}
