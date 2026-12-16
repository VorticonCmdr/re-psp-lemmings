import React, { useEffect, useRef } from 'react'
import { Gamepad2, CalendarDays, Disc3 } from 'lucide-react'

// Original pixel illustrations for the viewer chrome, separate from the decoded previews.
const sprite = [
  '  l  l ll    ',
  '  glllyyll l ',
  ' lllyyyyyllg ',
  'ggglllllllg  ',
  '  dggpwwppp  ',
  '  dgspwkpww  ',
  '   gspwkpwkp ',
  '    ssppppppp',
  '    bBBsppps ',
  '   bWBBbb    ',
  '  bWBbcBbbpp ',
  '  bWbppBc ps ',
  '  bBbssBBb   ',
  '  bbcccccb   ',
  '    ss  sp   ',
  '   ppp  sppp ',
]
const colors = {
  y: '#c6ff4b',
  l: '#79f51e',
  g: '#35cb10',
  d: '#168e31',
  p: '#ffce94',
  s: '#ef875f',
  w: '#fffbea',
  k: '#241735',
  b: '#3026bb',
  B: '#4948f9',
  W: '#76aeff',
  c: '#251983',
}
function paint(ctx, rows, x, y, palette) {
  rows.forEach((row, j) =>
    [...row].forEach((v, i) => {
      if (palette[v]) {
        ctx.fillStyle = palette[v]
        ctx.fillRect(x + i, y + j, 1, 1)
      }
    }),
  )
}
export function Logo() {
  const ref = useRef()
  useEffect(() => {
    const c = ref.current
    paint(c.getContext('2d'), sprite, 0, 0, colors)
    const link = document.createElement('link')
    link.rel = 'icon'
    link.href = c.toDataURL()
    document.head.appendChild(link)
    return () => link.remove()
  }, [])
  return <canvas aria-hidden ref={ref} width="13" height="16" className="logo" />
}
export function scene(c, skyOnly = false) {
  let seed = 414
  function rand(n) {
    seed = (seed * 16807) % 2147483647
    return Math.floor((seed / 2147483647) * n)
  }
  const w = 540,
    h = 96
  const g = c.getContext('2d')
  function rect(x, y, a, b, color) {
    g.fillStyle = color
    g.fillRect(Math.floor(x), Math.floor(y), a, b)
  }
  const sky = g.createLinearGradient(0, 0, 0, 80)
  ;['#46379b', '#8461d3', '#e984b2', '#ffad85', '#ffdb87'].forEach((s, i) => sky.addColorStop(i / 4, s))
  rect(0, 0, w, h, sky)
  const glow = g.createRadialGradient(385, 53, 4, 385, 53, 119)
  glow.addColorStop(0, '#ffb979')
  glow.addColorStop(1, '#ff6e7900')
  rect(0, 0, w, h, glow)
  for (let i = 0; i < 130; i++) {
    const x = rand(w),
      y = rand(39)
    rect(x, y, 1, 1, ['#ffffff40', '#fff5dc', '#ffdfbf88'][rand(3)])
    if (i % 17 === 2) {
      rect(x - 1, y, 3, 1, '#ffe9ee')
      rect(x, y - 1, 1, 3, '#fffada')
    }
  }
  for (let j = -19; j <= 19; j++) {
    const len = Math.round(Math.sqrt(19 * 19 - j * j))
    rect(385 - len, j + 52, len * 2, 1, j < 5 ? '#fffbd1' : '#fff1a5')
  }
  function cloud(x, y, n, color, edge) {
    for (let i = 0; i < n; i++) {
      const len = 2 + rand(18),
        offset = rand(50),
        a = rand(2 + Math.floor(Math.sin((offset / 50) * 3) * 6))
      rect(x + offset, y - a, len, 1 + a, color)
      rect(x + offset + rand(3), y + 1, len, 1, edge)
    }
    for (let i = 0; i < 6; i++) rect(x + rand(75) - 6, y + rand(5) + 2, rand(12) + 2, 1, edge)
  }
  cloud(416, 20, 19, '#ffadc3', '#f295c5')
  cloud(254, 28, 21, '#ffb6bf', '#f699be')
  cloud(186, 11, 14, '#dc9de6', '#c586d9')
  cloud(315, 43, 12, '#ffc397', '#ffb19a')
  cloud(393, 50, 12, '#ffbf90', '#ffae8b')
  cloud(486, 38, 19, '#ffc49a', '#ffc294')
  function ridge(points, base, side, light) {
    let noise = 0
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1],
        [x1, y1] = points[i]
      for (let x = x0; x < x1; x++) {
        noise = Math.max(-2, Math.min(2, noise + rand(3) - 1))
        const y = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) + noise
        rect(x, y, 1, h, base)
        if (y1 > y0 === x < 385) {
          const len = rand(4) + 2 + Math.sin(x * 0.45) * 2
          rect(x, y, 1, Math.floor(len), side)
          if (rand(4)) rect(x, y, 1, 1, light)
          if (!rand(3)) rect(x, y + len + 2, 1, rand(3), side)
        }
      }
    }
  }
  ridge(
    [
      [0, 50],
      [214, 37],
      [239, 44],
      [272, 25],
      [293, 48],
      [305, 40],
      [328, 54],
      [351, 44],
      [368, 57],
      [390, 64],
      [409, 50],
      [418, 52],
      [451, 31],
      [475, 47],
      [520, 23],
      [540, 40],
    ],
    '#b463aa',
    '#e884a5',
    '#ffc3a0',
  )
  ridge(
    [
      [0, 60],
      [178, 20],
      [205, 40],
      [246, 32],
      [276, 57],
      [307, 47],
      [342, 68],
      [361, 56],
      [397, 73],
      [415, 63],
      [434, 42],
      [466, 69],
      [499, 41],
      [540, 13],
    ],
    '#764c9f',
    '#a35caa',
    '#d781b1',
  )
  function pine(x, y, height, col) {
    rect(x, y - height, 1, height, col)
    for (let i = 2; i < height - 2; i++) {
      const r = Math.floor(i * 0.22 * (0.6 + (i % 4) / 6))
      rect(x - r, y - height + i, r * 2 + 1, 1, col)
    }
  }
  for (let layer = 0; layer < 3; layer++) {
    const col = ['#533c88', '#382f6c', '#241e48'][layer]
    for (let x = 0; x < w; x++) {
      const y =
        66 + layer * 11 + Math.sin(x / 29 + layer) * 7 + Math.sin(x / 13) * 3 - Math.max(0, x - 470) * 0.52
      rect(x, y, 1, h, col)
      if (!rand(4)) pine(x, y + 2, 4 + rand(8 + layer * 4), col)
    }
  }
  function island(start, end, y) {
    for (let x = start; x < end; x++) {
      const dy = Math.min(x - start, end - x)
      const depth = dy < 3 ? rand(6) + 4 : dy < 7 ? 12 + rand(9) : 60
      rect(x, y, 1, depth, '#281b37')
      for (let j = 4; j < depth - 2; j += rand(4) + 2) {
        if (x < end - 4 && y + j < 96) {
          const col = ['#563052', '#492642', '#714059', '#39253f'][rand(4)]
          rect(x, y + j, rand(4) + 1, rand(3) + 1, col)
        }
      }
      rect(x, y, 1, 4 + rand(4), '#945445')
      rect(x, y - 1, 1, 4 + rand(3), '#387036')
      rect(x, y - 1, 1, 2 + rand(3), '#6fb628')
      rect(x, y - 1, 1, rand(2) + 1, '#afea38')
      if (!rand(3)) rect(x, y - rand(3) - 1, 1, 2, '#aaef36')
      if (!rand(18)) {
        rect(x, y - 4, 1, 3, '#69c832')
        rect(x - 1, y - 5, 3, 1, '#fff8cd')
        rect(x, y - 6, 1, 3, '#ffd663')
      }
    }
  }
  if (skyOnly) return
  island(0, 341, 68)
  island(412, 541, 78)
  function walker(x, y, step = false, reverse = false) {
    g.save()
    g.translate(x, y)
    if (reverse) g.scale(-1, 1)
    const rows = [...sprite]
    if (step) {
      rows[14] = '     sp ss   '
      rows[15] = '     spppp   '
      rows[10] = '   bWBBbBb   '
      rows[11] = '  ppBBBcbpp  '
    }
    paint(g, rows, -6, -16, colors)
    g.restore()
  }
  walker(253, 67)
  walker(285, 67, true)
  walker(317, 67)
  walker(465, 77, true, true)
  walker(497, 77, false, true)
  walker(356, 44, true)
  rect(361, 18, 1, 22, '#562347')
  rect(360, 38, 3, 2, '#ffd4a3')
  for (let x = -15; x <= 15; x++) {
    const k = 10 - Math.round(Math.sqrt(225 - x * x) * 0.66)
    const white = Math.abs(x) >= 4 && Math.abs(x) < 10
    rect(361 + x, 16 + k, 1, 12 - k, white ? '#fff5ce' : '#f93752')
    rect(361 + x, 16 + k, 1, 2, white ? '#fffdef' : '#ff796a')
    rect(361 + x, 26 + Math.round(Math.cos(x * 0.95)), 1, 2, white ? '#ffc9ac' : '#c02453')
  }
  rect(360, 14, 2, 2, '#722857')
  for (let x = 0; x < 8; x++) rect(412 - x * 5, 77 - x * 3, 6, 2, '#f3a268')
  walker(381, 57, false, true)
}
export function Banner({ info }) {
  const ref = useRef()
  useEffect(() => scene(ref.current), [])
  return (
    <div className="hero">
      <canvas ref={ref} width="540" height="96" aria-hidden />
      <div className="heroText">
        <h1>Lemmings</h1>
        <div className="subtitle">
          <span>
            <Gamepad2 />
            PlayStation Portable
          </span>
          <i />
          <span>
            <CalendarDays />
            {info.year}
          </span>
          <i />
          <span>
            <Disc3 />
            {info.serial}
          </span>
        </div>
      </div>
    </div>
  )
}
