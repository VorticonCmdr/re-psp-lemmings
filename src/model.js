import { url } from './util.js'

// One CPU rasterizer for thumbnails, the turntable and level placements.
// A grid of meshes should not need a separate GPU context per card.
export async function loadModel(asset, signal) {
  const res = await fetch(url(asset, 'mesh'), { signal })
  if (!res.ok) throw Error('Missing geometry')
  const data = await res.json()
  if (asset.material.image != null) {
    const img = new Image()
    img.src = url({ id: asset.material.image }, 'image')
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    data.tex = g.getImageData(0, 0, c.width, c.height)
  }
  return data
}

export function renderModel(
  canvas,
  { v, t, colors, tex, uv },
  { yaw = 0, pitch = 0, zoom = 1, mode = 'original', wire = false } = {},
) {
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d')
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  const bounds = [0, 1, 2].map((i) => {
    const values = v.map((p) => p[i])
    return [Math.min(...values), Math.max(...values)]
  })
  const center = bounds.map(([l, r]) => (l + r) * 0.5)
  const p = v.map((point, i) => {
    const [x, y, z] = point.map((n, j) => n - center[j])
    const depth = cos * z - sin * x
    return [cos * x + sin * z, sp * depth - cp * y, cp * depth + sp * y, ...colors[i], ...(uv[i] ?? [])]
  })
  const extent = Math.max(1e-8, ...p.map(([x, y]) => Math.max(Math.abs(x) / w, Math.abs(y) / h)))
  const scale = (zoom * 0.445) / extent
  for (const a of p) {
    a[0] = a[0] * scale + w / 2
    a[1] = a[1] * scale + h / 2
    a[2] *= scale
  }
  const pixels = ctx.createImageData(w, h),
    out = pixels.data
  const depth = new Float32Array(w * h).fill(-Infinity)
  const shade = mode === 'studio'
  const texture = mode === 'original' && tex
  const faces = t.map((ids) => ids.map((i) => p[i]))
  // Back to front for translucent effects. Solid fragments also write Z.
  faces.sort((a, b) => a[0][2] + a[1][2] + a[2][2] - b[0][2] - b[1][2] - b[2][2])
  for (const [a, b, c] of faces) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      ex = c[0] - a[0],
      ey = c[1] - a[1]
    const det = dx * ey - dy * ex
    if (Math.abs(det) < 1e-6) continue
    const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])))
    const right = Math.min(w, Math.ceil(Math.max(a[0], b[0], c[0])))
    const top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])))
    const bottom = Math.min(h, Math.ceil(Math.max(a[1], b[1], c[1])))
    const dz = b[2] - a[2],
      ez = c[2] - a[2],
      nx = dy * ez - dz * ey,
      ny = dz * ex - dx * ez
    const light =
      0.35 +
      0.65 * Math.max(0, (Math.sign(det) * (-0.35 * nx - 0.5 * ny + 0.79 * det)) / Math.hypot(det, nx, ny))
    for (let y = top; y < bottom; y++) {
      const ry = y + 0.5 - a[1]
      for (let x = left; x < right; x++) {
        const rx = x + 0.5 - a[0],
          j = (rx * ey - ry * ex) / det,
          k = (ry * dx - rx * dy) / det,
          i = 1 - j - k
        if (i < 0 || j < 0 || k < 0) continue
        const at = y * w + x,
          z = a[2] + j * dz + k * ez
        if (z < depth[at]) continue
        let r = i * a[3] + j * b[3] + k * c[3],
          g = i * a[4] + j * b[4] + k * c[4],
          blue = i * a[5] + j * b[5] + k * c[5]
        let alpha = (i * a[6] + j * b[6] + k * c[6]) / 255
        if (shade) {
          r = 192 * light
          g = 213 * light
          blue = 240 * light
          alpha = 1
        }
        if (texture) {
          const u = i * a[7] + j * b[7] + k * c[7],
            v = i * a[8] + j * b[8] + k * c[8]
          const tx = Math.floor((u - Math.floor(u)) * tex.width)
          const ty = tex.height - 1 - Math.floor((v - Math.floor(v)) * tex.height)
          const off = (ty * tex.width + tx) * 4
          r *= tex.data[off] / 255
          g *= tex.data[off + 1] / 255
          blue *= tex.data[off + 2] / 255
          alpha *= tex.data[off + 3] / 255
        }
        if (alpha <= 0) continue
        if (alpha > 0.999) depth[at] = z
        const o = at * 4,
          behind = ((1 - alpha) * out[o + 3]) / 255,
          total = alpha + behind
        out[o] = (r * alpha + out[o] * behind) / total
        out[o + 1] = (g * alpha + out[o + 1] * behind) / total
        out[o + 2] = (blue * alpha + out[o + 2] * behind) / total
        out[o + 3] = 255 * total
      }
    }
  }
  ctx.putImageData(pixels, 0, 0)
  if (wire) {
    ctx.lineWidth = 1
    ctx.strokeStyle = '#acff8ccc'
    ctx.beginPath()
    for (const [a, b, c] of faces) {
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
      ctx.lineTo(c[0], c[1])
      ctx.closePath()
    }
    ctx.stroke()
  }
}
