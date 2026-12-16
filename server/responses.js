import sharp from 'sharp'
export const mime = {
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

export function rawName(a) {
  return (
    a.source || a.group === 'Models' || a.group === 'Sounds' ? a.name + '.bin' : a.path.split('/').pop()
  ).replace(/[^a-zA-Z0-9._ -]/g, '_')
}
export function renderer(handlers) {
  return async function render(id, kind, page) {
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
}
