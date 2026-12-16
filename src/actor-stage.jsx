import React, { useEffect, useRef, useState } from 'react'
import { paintPose } from './clip'
import { drawRegions } from './level-terrain'
import { drawItem } from './level-scene'
import { url } from './util'
import { objectsFor } from '../shared/objects.js'
import { rulesFrom, triggerBounds, triggerClip, unit } from '../shared/behavior.js'

const effects = { EffectDig: 'Digging Down', EffectBash: 'Digging Sideways', EffectMining: 'Mining' }
export function useBehaviorData(list, level) {
  const [ready, set] = useState(null)
  useEffect(() => {
    const ctrl = new AbortController(),
      signal = ctrl.signal
    const images = new Map()
    async function fetchJSON(a, kind) {
      const res = await fetch(url(a, kind), { signal })
      if (!res.ok) throw Error('Missing ' + kind)
      return res.json()
    }
    async function read() {
      const settings = await fetchJSON(
        list.find((a) => a.group === 'Data' && a.path === 'Common/commondata.txt'),
        'behavior',
      )
      const names = new Set(objectsFor(level).flatMap((o) => [o.clip, triggerClip(o)]))
      for (const name of ['Landing Puff', ...Object.values(effects)])
        names.add('Lemming ' + name + ' ' + level.theme + ' · Go')
      for (const label of ['Chink', 'Oh No', 'Yippee', 'Glub', 'Splat']) names.add('Sound ' + label + ' · Go')
      names.add('Lemming Splash 1 · Go')
      names.add('Brick ' + level.theme + ' · Build')
      const clips = list.filter(
        (a) =>
          a.group === 'Clips' &&
          (names.has(a.name) ||
            /^(Lemming|Exit|Explode|Drown|Splat|Trap Burn|Trap Mincer Death|Umbrella|Pickaxe) · /.test(
              a.name,
            )),
      )
      const entries = await Promise.all(
        clips.map(async (asset) => {
          if (!images.has(asset.sheet)) {
            const img = new Image()
            img.src = url(list[asset.sheet], 'image')
            images.set(
              asset.sheet,
              img.decode().then(() => img),
            )
          }
          const [img, data] = await Promise.all([images.get(asset.sheet), fetchJSON(asset, 'motion')])
          return [asset.name, { asset, img, data }]
        }),
      )
      if (!signal.aborted)
        set({
          code: level.code,
          rules: rulesFrom(settings, list),
          art: Object.fromEntries(entries),
          sounds: list.filter((a) => a.group === 'Sounds').map((a) => url(a, 'audio')),
        })
    }
    read().catch((e) => {
      if (!signal.aborted) set({ code: level.code, error: e.message })
    })
    return () => ctrl.abort()
  }, [list, level])
  return ready?.code === level.code ? ready : null
}

const endClip = (a) => {
  if (a.out === 'Saved') return 'Exit · Exit'
  if (a.out === 'Splat') return 'Splat · Splat' + (1 + ((a.id - 1) % 8))
  if (a.out === 'Exploded') return 'Explode · Mince' + (1 + ((a.id - 1) % 5))
  if (a.out === 'Drowned') return 'Drown · Drown'
  if (a.out === 'Burned') return 'Trap Burn · Burn' + (1 + ((a.id - 1) % 3))
  if (['Impaled', 'Minced'].includes(a.out)) return 'Trap Mincer Death · Mince' + (1 + ((a.id - 1) % 5))
}
export function actorClip(a) {
  if (a.out) return endClip(a)
  let name = a.vm?.state.anim ?? a.state
  if ((name === 'Walk' || name === 'Fall' || name === 'Float') && a.climber) name += 'H'
  if ((a.state === 'Walk' || a.state === 'Fall' || a.state === 'Climb') && a.floater) name += 'B'
  return 'Lemming · ' + name
}
function pose(art, name, ms, loop = true) {
  const { fps, frames } = art[name].asset
  const i = Math.floor((ms * fps) / 1000)
  return loop ? i % frames : i
}
function sprite(ctx, run, a, art, cache) {
  const name = actorClip(a)
  if (!name || !art[name]) return
  const age = run.time - (a.out ? a.outAt : a.since)
  const s = a.vm?.state
  const frame = s
    ? Math.floor(s.time * (art[name].asset.frames - 1))
    : pose(art, name, age * (!a.out && ['Walk', 'Climb'].includes(a.state) ? 0.8 : 1), !a.out)
  if (frame >= art[name].asset.frames) return
  const prop = a.out
    ? null
    : a.state === 'Builder'
      ? 'Brick ' + run.level.theme + ' · Build'
      : a.state === 'Miner'
        ? 'Pickaxe · Pick'
        : a.state === 'Float'
          ? 'Umbrella · Float'
          : null
  const brick = a.state === 'Builder' && s?.bricks.length < s?.cycle
  const key = name + ' ' + frame + ' ' + brick
  if (!cache.has(key)) {
    const canvas = document.createElement('canvas')
    canvas.width = 240
    canvas.height = 240
    const g = canvas.getContext('2d')
    g.translate(120, 156)
    g.scale(-0.53, 0.53)
    if (prop && art[prop] && a.state === 'Builder')
      paintPose(g, art[prop], frame, -1, (n) => n === 'Backpack')
    paintPose(g, art[name], frame)
    if (prop && art[prop])
      paintPose(
        g,
        art[prop],
        frame % art[prop].asset.frames,
        -1,
        (n) => n !== 'Backpack' && (n !== 'Brick' || brick),
      )
    if (cache.size >= 240) cache.delete(cache.keys().next().value)
    cache.set(key, canvas)
  }
  ctx.save()
  ctx.translate(a.x, a.y)
  ctx.scale(a.dir, 1)
  ctx.drawImage(cache.get(key), -60, -78, 120, 120)
  ctx.restore()
  if (a.bombAt && !a.out) {
    ctx.textAlign = 'center'
    ctx.font = 'bold 14px sans-serif'
    ctx.fillStyle = '#ffb991'
    ctx.fillText(Math.ceil((a.bombAt - run.time) / 1000), a.x, a.y - 40)
  }
}

function terrainLayer(run) {
  const c = document.createElement('canvas')
  c.width = run.map.width
  c.height = run.map.height
  const g = c.getContext('2d')
  let history, index
  return () => {
    if (history !== run.edits) {
      history = run.edits
      index = 0
      g.clearRect(0, 0, c.width, c.height)
      g.drawImage(run.base.canvas, 0, 0)
    }
    for (; index < history.length; index++) {
      const {
        rect: [x, y, r, b],
        solid,
      } = history[index]
      if (solid) {
        g.fillStyle = '#d7934c'
        g.fillRect(x, y, r - x, b - y)
        g.fillStyle = '#ffdb83'
        g.fillRect(x, y, r - x, 1)
      } else g.clearRect(x, y, r - x, b - y)
    }
    return c
  }
}

function drawPath(ctx, run, id, scale, color, dashed) {
  const points = run.path(id)
  if (!points.length) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 4 / scale
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (dashed) ctx.setLineDash([9 / scale, 9 / scale])
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.stroke()
  ctx.restore()
}

function rectangle(p, q) {
  return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]) + 1, Math.max(p[1], q[1]) + 1]
}

export function ActorStage({ run, art, selected, overlay, follow, place, zoom, refresh, lab }) {
  const ref = useRef(),
    view = useRef(),
    drag = useRef(),
    pointer = useRef(),
    camera = useRef(),
    props = useRef()
  props.current = { selected, overlay, follow, place, zoom, refresh, lab }
  function point(e) {
    const { left, top, scale } = view.current
    const box = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - box.left) * 2 - left) / scale, ((e.clientY - box.top) * 2 - top) / scale]
  }
  function pixel(e) {
    return point(e).map((n, i) =>
      Math.max(0, Math.min(Math.floor(n), (i ? run.map.height : run.map.width) - 1)),
    )
  }
  useEffect(() => {
    const canvas = ref.current,
      ctx = canvas.getContext('2d')
    const ground = terrainLayer(run),
      cache = new Map()
    const { width: w, height: h } = run.map
    camera.current ??= { x: w / 2, y: h / 2 }
    let last, frame
    const resize = new ResizeObserver(() => {
      canvas.width = Math.round(canvas.clientWidth * 2)
      canvas.height = Math.round(canvas.clientHeight * 2)
      last = null
    })
    resize.observe(canvas)
    function draw() {
      frame = requestAnimationFrame(draw)
      const { selected, overlay, follow, zoom, refresh, lab } = props.current
      const key = [
        run.time,
        selected,
        overlay,
        follow,
        zoom,
        refresh,
        lab?.paths,
        lab?.ghost?.time,
        drag.current?.end,
        camera.current.x,
        camera.current.y,
      ].join(',')
      if (last === key) return
      last = key
      const active = run.actors[selected - 1]
      const W = canvas.width,
        H = canvas.height
      if (!W || !H) return
      const scale = Math.min(W / w, H / h) * zoom
      const cx = follow && active ? active.x : camera.current.x
      const cy = follow && active ? active.y - 16 : camera.current.y
      if (follow && active) camera.current = { x: cx, y: cy }
      const offset = (n, size, center) =>
        size * scale < n
          ? (n - size * scale) / 2
          : Math.min(0, Math.max(n - size * scale, n / 2 - center * scale))
      const left = offset(W, w, cx),
        top = offset(H, h, cy)
      view.current = { left, top, scale }
      if (lab && pointer.current) {
        const [px, py] = pointer.current
        lab.probe(Math.floor((px - left) / scale), Math.floor((py - top) / scale))
      }
      ctx.resetTransform()
      ctx.clearRect(0, 0, W, H)
      ctx.setTransform(scale, 0, 0, scale, left, top)
      ctx.drawImage(ground(), 0, 0)
      if (overlay) drawRegions(ctx, run.map, true)
      for (const o of run.objects) {
        let name = o.clip,
          ms = run.time
        if (o.kind === 'EntrancePoint') ms = run.lab ? 0 : Math.max(0, run.time - run.openAt)
        if (o.triggered != null && art[triggerClip(o)]) {
          const clip = triggerClip(o),
            time = run.time - o.triggered
          if (pose(art, clip, time, false) < art[clip].asset.frames) {
            name = clip
            ms = time
          }
        }
        if (name && art[name]) {
          const item = { ...o, asset: art[name].asset }
          if (o.kind === 'EntrancePoint')
            item.frame = run.lab
              ? item.asset.frames - 1
              : Math.min(item.asset.frames - 1, pose(art, name, ms, false))
          drawItem(ctx, art[name], item, ms)
        }
        if (o.bounds && (overlay || !o.clip)) {
          const [x, y, r, b] = triggerBounds(o, run.time, run.rules)
          if (r < x) continue
          ctx.strokeStyle = o.kind === 'ExitPoint' ? '#65e8ff' : '#ff967f'
          ctx.fillStyle = o.clip ? '#dc735441' : '#cc6a484d'
          ctx.lineWidth = 1.5
          ctx.fillRect(x, y, r - x, b - y)
          ctx.strokeRect(x, y, r - x, b - y)
        }
      }
      for (const fx of run.effects) {
        const chink = fx.name === 'EffectSoundChink'
        const name = chink
          ? 'Sound Chink · Go'
          : effects[fx.name]
            ? 'Lemming ' + effects[fx.name] + ' ' + run.level.theme + ' · Go'
            : fx.name
        if (!art[name]) continue
        const frame = pose(art, name, run.time - fx.ms, false)
        if (frame >= art[name].asset.frames) continue
        ctx.save()
        if (name.startsWith('Sound ')) {
          ctx.translate(fx.x + (chink ? fx.dir * 22 : 0), fx.y - (chink ? 15 : 0))
          ctx.scale(0.06, 0.06)
        } else {
          ctx.translate(fx.x, fx.y)
          ctx.scale(-0.12 * (fx.dir ?? 1), 0.12)
        }
        paintPose(ctx, art[name], frame)
        ctx.restore()
      }
      if (lab?.paths) {
        if (lab.ghost) drawPath(ctx, lab.ghost, selected, scale, '#56dcff', true)
        drawPath(ctx, run, selected, scale, lab.color, false)
      }
      const ghost = lab?.ghost?.actors[selected - 1]
      if (ghost) {
        ctx.save()
        ctx.globalAlpha = 0.68
        sprite(ctx, lab.ghost, ghost, art, cache)
        ctx.globalAlpha = 1
        ctx.strokeStyle = '#56dcff'
        ctx.lineWidth = 3 / scale
        ctx.beginPath()
        ctx.arc(ghost.x, ghost.y - 13, Math.max(19, 17 / scale), 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
      for (const a of run.actors) {
        if (a.out && run.time - a.outAt > 3100) continue
        if (a.x * scale + left < -65 * scale || a.x * scale + left > W + 65 * scale) continue
        sprite(ctx, run, a, art, cache)
        if (!overlay || a.out) continue
        ctx.fillStyle = '#99ff72'
        ctx.fillRect(a.x - 1, a.y - 1, 2, 2)
        if (a.state === 'Block' || a.state === 'Explode') {
          ctx.strokeStyle = '#ffb76a'
          ctx.strokeRect(a.x - 0.5 / unit, a.y - 1.19 / unit, 1 / unit, 1.68 / unit)
        }
        if (a.vm) {
          const {
            hotspot: [l, t, r, b],
            level: {
              start: [x, y],
            },
          } = a.vm.state
          ctx.strokeStyle = '#fff477'
          ctx.strokeRect(l + x, t + y, r - l, b - t)
        }
      }
      if (lab && drag.current?.end) {
        const [l, t, r, b] = rectangle(drag.current.begin, drag.current.end)
        ctx.fillStyle = lab.tool === 'add' ? '#ffcf6e99' : '#ff716c99'
        ctx.fillRect(l, t, r - l, b - t)
        ctx.lineWidth = 2 / scale
        ctx.strokeStyle = 'white'
        ctx.strokeRect(l, t, r - l, b - t)
      }
      if (active && (!active.out || lab)) {
        const { x, y } = active
        const size = Math.max(9, 13 / scale)
        ctx.fillStyle = lab?.color ?? '#b8ff6d'
        ctx.beginPath()
        ctx.moveTo(x, y - 37)
        ctx.lineTo(x - size * 0.6, y - 37 - size)
        ctx.lineTo(x + size * 0.6, y - 37 - size)
        ctx.fill()
        ctx.lineWidth = 2 / scale
        ctx.strokeStyle = lab?.color ?? '#b8ff6d'
        ctx.beginPath()
        ctx.ellipse(x, y, 13, 4, 0, 0, 2 * Math.PI)
        ctx.stroke()
      }
    }
    draw()
    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [run, art])
  return (
    <canvas
      aria-label={lab ? 'Lab viewport' : 'Behavior viewport'}
      ref={ref}
      onPointerDown={(e) => {
        if (!view.current?.scale) return
        const drawing = lab && ['cut', 'add'].includes(lab.tool)
        if (drawing) {
          lab.pause()
          const [x, y] = point(e)
          if (x < 0 || x >= run.map.width || y < 0 || y >= run.map.height) return
        }
        drag.current = {
          x: e.clientX,
          y: e.clientY,
          start: { ...camera.current },
          begin: drawing ? pixel(e) : null,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerLeave={() => {
        pointer.current = null
        lab?.probe(-1, -1)
      }}
      onPointerMove={(e) => {
        if (!view.current?.scale) return
        if (lab) {
          const box = e.currentTarget.getBoundingClientRect()
          pointer.current = [(e.clientX - box.left) * 2, (e.clientY - box.top) * 2]
          lab.probe(...point(e).map(Math.floor))
        }
        if (drag.current?.begin) {
          drag.current.end = pixel(e)
          return
        }
        if (!drag.current || follow) return
        const d = drag.current
        camera.current = {
          x: d.start.x + ((d.x - e.clientX) * 2) / view.current.scale,
          y: d.start.y + ((d.y - e.clientY) * 2) / view.current.scale,
        }
      }}
      onLostPointerCapture={() => (drag.current = null)}
      onPointerUp={(e) => {
        const d = drag.current
        if (!d || !view.current?.scale) return
        drag.current = null
        if (d.begin) return lab.draw(rectangle(d.begin, pixel(e)))
        if (Math.hypot(d.x - e.clientX, d.y - e.clientY) > 5) return
        place(...point(e), view.current.scale)
      }}
    />
  )
}
