// Route only virtual disc reads to the requesting tab. Never cache disc data
// or forward these requests to GitHub. Each tab owns its own dedicated worker.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
const prefix = self.registration.scope + '__disc/'
self.addEventListener('fetch', (event) => {
  if (event.request.url.startsWith(prefix)) event.respondWith(read(event))
})
async function read(event) {
  const url = new URL(event.request.url)
  const match = url.href.slice(prefix.length).match(/^(\d+)\/(\w+)(?:\?|$)/)
  if (!match || !event.clientId) return new Response(null, { status: 404 })
  const client = await self.clients.get(event.clientId)
  if (!client || !client.url.startsWith(self.registration.scope)) return new Response(null, { status: 403 })
  const { port1, port2 } = new MessageChannel()
  const result = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: 'Read timed out' }), 120000)
    port1.onmessage = (e) => {
      clearTimeout(timer)
      resolve(e.data)
    }
    client.postMessage(
      {
        disc: true,
        id: Number(match[1]),
        kind: match[2],
        start: Math.max(0, Number(url.searchParams.get('start')) || 0),
      },
      [port2],
    )
  })
  port1.close()
  if (!result.blob) return new Response(null, { status: 500 })
  let { blob, name } = result
  const headers = {
    'Content-Type': blob.type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  }
  if (name) headers['Content-Disposition'] = 'attachment; filename="' + name + '"'
  const range = event.request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/)
  if (range) {
    const start = +range[1],
      end = Math.min(blob.size - 1, range[2] ? +range[2] : blob.size - 1)
    if (start > end)
      return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } })
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + blob.size
    blob = blob.slice(start, end + 1)
  }
  headers['Content-Length'] = String(blob.size)
  return new Response(blob, { status: range ? 206 : 200, headers })
}
