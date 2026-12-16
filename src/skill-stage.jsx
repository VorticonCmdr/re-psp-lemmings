import React, { useEffect, useRef, useState } from 'react'
import { paintPose } from './clip'
import { drawRegions } from './level-terrain'
import { scene } from './art'
import { url } from './util'

const clips = {
  Build: 'Lemming · Build',
  BuildEnd: 'Lemming · BuildEnd',
  EffectSoundChink: 'Sound Chink · Go',
  Burrow: 'Lemming · Burrow',
  Pick: 'Lemming · Pick',
  Dig1: 'Lemming · Dig1',
  Dig2: 'Lemming · Dig2',
  Dig3: 'Lemming · Dig3',
  brick: 'Brick Earth · Build',
  pickaxe: 'Pickaxe · Pick',
  EffectDig: 'Lemming Digging Down Earth · Go',
  EffectBash: 'Lemming Digging Sideways Earth · Go',
  EffectMining: 'Lemming Mining Earth · Go',
}

export function useSkillArt(list, theme = 'Earth') {
  const [art, set] = useState(null)
  useEffect(() => {
    const ctrl = new AbortController()
    const images = new Map()
    function image(id) {
      if (!images.has(id)) {
        const img = new Image()
        img.src = url({ id }, 'image')
        images.set(
          id,
          img.decode().then(() => img),
        )
      }
      return images.get(id)
    }
    async function load() {
      const sky = document.createElement('canvas')
      sky.width = 540
      sky.height = 96
      scene(sky, true)
      const earth = image(list.find((a) => a.code === 'fun001').id)
      const entries = await Promise.all(
        Object.entries(clips).map(async ([key, name]) => {
          const a = list.find((a) => a.group === 'Clips' && a.name === name.replace('Earth', theme))
          const [img, data] = await Promise.all([
            image(a.sheet),
            fetch(url(a, 'motion'), { signal: ctrl.signal }).then((r) => r.json()),
          ])
          return [key, { img, data, asset: a }]
        }),
      )
      return { ...Object.fromEntries(entries), sky, earth: await earth }
    }
    load()
      .then((a) => {
        if (!ctrl.signal.aborted) set(a)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) set({ error: true })
      })
    return () => ctrl.abort()
  }, [list, theme])
  return art
}

// The character, tool and particles share a frame clock. The three Dig
// tracks contain leading/trailing holds, so a switch retains cycle phase.
export function poseFrame(art, state) {
  const count = art[state.anim].asset.frames
  return Math.floor(state.time * (count - 1) + 1e-7)
}

const W = 128,
  H = 60,
  S = 10
function rectangle(ctx, [x, y, right, bottom], color, fill, dash = false) {
  ctx.save()
  ctx.fillStyle = fill
  ctx.fillRect(x, y, right - x, bottom - y)
  ctx.strokeStyle = color
  ctx.lineWidth = 0.34
  if (dash) ctx.setLineDash([1.2, 0.64])
  ctx.strokeRect(x, y, right - x, bottom - y)
  ctx.restore()
}

// Follow the cycle origin, keeping the terrain in absolute script pixels.
function paint(ctx, ground, art, script, state, options) {
  const build = script.skill === 'Builder',
    mine = script.skill === 'Miner'
  const dir = options.facing === 'left' ? -1 : 1
  const [startX, startY] = state.origin
  const ox = 64 - dir * (build ? 8 : 12) - startX,
    oy = (build ? 44 : mine ? 37 : 40) + startY
  const frame = poseFrame(art, state)
  ctx.setTransform(S, 0, 0, S, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(art.sky, 223, 0, 204, 96, 0, 0, W, H)
  ctx.fillStyle = '#14152c66'
  ctx.fillRect(0, 0, W, H)
  ctx.translate(ox, oy)
  const g = ground.getContext('2d')
  g.setTransform(S, 0, 0, S, S * ox, S * oy)
  g.clearRect(-ox, -oy, W, H)
  g.imageSmoothingEnabled = false
  if (state.level) g.drawImage(options.map.canvas, -options.start[0], -options.start[1])
  else {
    g.save()
    g.beginPath()
    for (const [x, y, r, b] of state.base) g.rect(x, y, r - x, b - y)
    g.clip()
    g.drawImage(art.earth, 540, 405, W, H, -ox, -oy, W, H)
    g.restore()
  }
  const { img, data } = art.brick
  const [u, v, w, h] = data.tiles[data.nodes.find((n) => n.name === 'Brick').tile]
  for (const {
    rect: [x, y, r, b],
    solid,
  } of state.edits) {
    if (solid)
      g.drawImage(
        img,
        u * img.width,
        (1 - v - h) * img.height,
        w * img.width,
        h * img.height,
        x,
        y,
        r - x,
        b - y,
      )
    else g.clearRect(x, y, r - x, b - y)
  }
  ctx.drawImage(ground, -ox, -oy, W, H)
  if (state.level && options.showRegions) {
    ctx.save()
    ctx.translate(-options.start[0], -options.start[1])
    drawRegions(ctx, options.map, false)
    ctx.restore()
  }
  if (options.grid) {
    ctx.fillStyle = '#ffffff25'
    for (let x = -5 * Math.floor(ox / 5); x < W - ox; x += 5) ctx.fillRect(x, -oy, 0.1, H)
    for (let y = -5 * Math.floor(oy / 5); y < H - oy; y += 5) ctx.fillRect(-ox, y, W, 0.1)
  }
  if (options.changes)
    for (const edit of state.edits) {
      const active = edit.cycle === state.cycle && edit.index === state.index
      rectangle(ctx, edit.rect, edit.solid ? '#ffcf6a' : '#ffb554', active ? '#ffbf5566' : '#ffb5541a')
    }
  // Build tracks already travel forward during the last frames.
  const early = build && script.events[0].ops.some((o) => o.key === 'movelemming')
  const travel = early ? Math.min(1, Math.max(0, (53 - frame) / 7)) : 0
  ctx.save()
  if (build && !state.halted)
    ctx.translate(startX + travel * (state.x - startX), -startY - travel * (state.y - startY))
  else ctx.translate(state.x, -state.y)
  ctx.scale(-0.265 * state.dir, 0.265)
  ctx.imageSmoothingEnabled = true
  const prop = build ? art.brick : mine ? art.pickaxe : null
  if (build) paintPose(ctx, prop, frame, -1, (n) => n === 'Backpack')
  paintPose(ctx, art[state.anim], frame)
  if (prop)
    paintPose(
      ctx,
      prop,
      frame,
      -1,
      (n) => n !== 'Backpack' && !(n === 'Brick' && state.bricks.length >= state.cycle),
    )
  ctx.restore()
  for (const fx of state.effects) {
    const effect = art[fx.name],
      age = Math.floor((state.cycle - fx.cycle + state.time - fx.at) * (art[state.anim].asset.frames - 1))
    if (age >= effect.asset.frames) continue
    ctx.save()
    if (fx.name === 'EffectSoundChink') {
      ctx.translate(fx.x + dir * 22, -fx.y - 15)
      ctx.scale(0.06, 0.06)
    } else {
      ctx.translate(fx.x, -fx.y)
      ctx.scale(-0.12 * (fx.dir ?? dir), 0.12)
    }
    paintPose(ctx, effect, age)
    ctx.restore()
  }
  if (options.hotspot) {
    ctx.save()
    const color = state.halted ? '#ff717e' : '#64f0ff'
    rectangle(ctx, state.hotspot, color, state.halted ? '#ff717e48' : '#64f0ff20', true)
    ctx.translate(state.x, -state.y)
    ctx.strokeStyle = '#121522'
    ctx.lineWidth = 0.95
    ctx.beginPath()
    ctx.moveTo(-1.5, 0)
    ctx.lineTo(1.5, 0)
    ctx.moveTo(0, -1.5)
    ctx.lineTo(0, 1.5)
    ctx.stroke()
    ctx.strokeStyle = color
    ctx.lineWidth = 0.44
    ctx.stroke()
    ctx.restore()
  }
}

export function SkillStage({ art, script, state, options }) {
  const ref = useRef(),
    ground = useRef()
  useEffect(() => {
    if (!ground.current) {
      const layer = document.createElement('canvas')
      layer.width = W * S
      layer.height = H * S
      ground.current = layer
    }
    paint(ref.current.getContext('2d'), ground.current, art, script, state, options)
  }, [art, script, state, options])
  return (
    <canvas
      ref={ref}
      width={W * S}
      height={H * S}
      aria-label={script.skill + ' ' + script.version + ' animation'}
    />
  )
}
