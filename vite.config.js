import sharp from 'sharp'
import { defineConfig } from 'vite'
import { catalog } from './server/catalog.js'

// All conversions are transient. Coalesce range requests and retain only a bounded working set.
function configure(server) {
  const { info, list, handlers } = catalog('game/Lemmings.ISO')
  const index = JSON.stringify({ info, list })
  const cache = new Map()
  let size = 0
  async function render(id, kind, page) {
    const h = handlers[id]
    switch (kind) {
      case 'rgb':
      case 'alpha': {
        const image = h.png ? sharp(h.png()) : h.image()
        return (kind === 'rgb' ? image.removeAlpha() : image.ensureAlpha().extractChannel(3)).png().toBuffer()
      }
      case 'image':
      case 'thumb':
        if (h.png) return h.png()
        return (kind === 'thumb' ? h.image().resize({ width: 1060, withoutEnlargement: true }) : h.image())
          .png({ compressionLevel: 2 })
          .toBuffer()
      case 'mini':
        return h.mini().png().toBuffer()
      case 'poster':
      case 'movie':
      case 'audio':
      case 'raw':
        return h[kind]()
      case 'behavior':
        return Buffer.from(await h.behavior())
      case 'text':
      case 'motion':
      case 'world':
      case 'mesh':
      case 'palette':
      case 'records':
      case 'record':
      case 'hex':
        return Buffer.from(h[kind](page))
      default:
        throw Error('Unknown view')
    }
  }
  server.middlewares.use('/api', async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const match = url.pathname.match(/^\/(\d+)\/(\w+)$/)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (url.pathname === '/catalog') {
      res.setHeader('Content-Type', 'application/json')
      res.end(index)
      return
    }
    const a = match && list[+match[1]]
    if (!a) {
      res.writeHead(404).end()
      return
    }
    const kind = match[2]
    const mime = {
      rgb: 'image/png',
      alpha: 'image/png',
      image: 'image/png',
      thumb: 'image/png',
      mini: 'image/png',
      movie: 'video/mp4',
      poster: 'image/jpeg',
      audio: 'audio/wav',
      raw: 'application/octet-stream',
      records: 'application/json',
      record: 'application/octet-stream',
      motion: 'application/json',
      world: 'application/json',
      behavior: 'application/json',
      mesh: 'application/json',
      text: 'text/plain; charset=utf-8',
      palette: 'text/plain',
      hex: 'text/plain',
    }
    if (!Object.hasOwn(mime, kind)) {
      res.writeHead(404).end()
      return
    }
    try {
      const key = url.pathname + url.search
      if (!cache.has(key)) {
        const job = render(a.id, kind, Math.max(0, Number(url.searchParams.get('start')) || 0))
        cache.set(key, job)
        job.then(
          (buf) => {
            size += buf.length
            job.bytes = buf.length
            for (const [k, v] of cache) {
              if (size <= 96 * 1024 * 1024 && cache.size <= 512) break
              if (v.bytes != null) {
                size -= v.bytes
                cache.delete(k)
              }
            }
          },
          () => cache.delete(key),
        )
      }
      const data = await cache.get(key)
      res.setHeader('Content-Type', mime[kind])
      res.setHeader('Cache-Control', 'private, no-store')
      if (kind === 'raw')
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="' +
            (a.source || a.group === 'Models' || a.group === 'Sounds'
              ? a.name + '.bin'
              : a.path.split('/').pop()
            ).replace(/[^a-zA-Z0-9._ -]/g, '_') +
            '"',
        )
      res.setHeader('Accept-Ranges', 'bytes')
      const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
      if (range) {
        const lo = +range[1],
          hi = Math.min(data.length - 1, range[2] ? +range[2] : data.length - 1)
        if (lo > hi) {
          res.writeHead(416, { 'Content-Range': 'bytes */' + data.length }).end()
          return
        }
        res.writeHead(206, {
          'Content-Length': hi - lo + 1,
          'Content-Range': 'bytes ' + lo + '-' + hi + '/' + data.length,
        })
        res.end(data.subarray(lo, hi + 1))
      } else {
        res.setHeader('Content-Length', data.length)
        res.end(data)
      }
    } catch (err) {
      console.error(a.name, kind, err.message)
      res.writeHead(500).end('Could not decode this asset')
    }
  })
}
export default defineConfig({
  plugins: [{ name: 'read-umd', configureServer: configure, configurePreviewServer: configure }],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/game/**', '**/.local/**'] },
    watch: { ignored: ['**/game/**', '**/.local/**'] },
  },
})
