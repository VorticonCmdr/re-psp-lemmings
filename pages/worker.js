import { prepareSharing } from './share.js'
import { Buffer } from 'buffer'
import { catalog } from '../server/catalog.js'
import { renderer, mime, rawName } from '../server/responses.js'
globalThis.Buffer = Buffer

let assets, render
const cache = new Map()
let size = 0
async function serve({ id, kind, start }) {
  const asset = assets[id]
  if (!asset || !Object.hasOwn(mime, kind)) throw Error('Missing asset.')
  const key = [id, kind, start].join('/')
  if (!cache.has(key)) {
    const pending = render(id, kind, start)
      .then((data) => {
        const blob = new Blob([data], { type: mime[kind] })
        size += blob.size
        pending.bytes = blob.size
        for (const [k, v] of cache) {
          if (size <= 96 * 1024 * 1024 && cache.size <= 512) break
          if (v.bytes != null) {
            size -= v.bytes
            cache.delete(k)
          }
        }
        return blob
      })
      .catch((error) => {
        cache.delete(key)
        throw error
      })
    cache.set(key, pending)
  }
  return { blob: await cache.get(key), name: kind === 'raw' ? rawName(asset) : null }
}
self.onmessage = async ({ data, ports }) => {
  if (data.file) {
    try {
      await prepareSharing()
      const { list, info, handlers } = catalog(data.file)
      assets = list
      render = renderer(handlers)
      self.postMessage({ info, list })
    } catch (error) {
      console.error(error)
      self.postMessage({ error: error.message })
    }
    return
  }
  const [port] = ports
  try {
    port.postMessage(await serve(data))
  } catch (error) {
    console.error(data.kind, data.id, error)
    port.postMessage({ error: error.message })
  } finally {
    port.close()
  }
}
