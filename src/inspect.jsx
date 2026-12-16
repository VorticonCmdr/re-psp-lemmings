import React, { useEffect, useRef, useState } from 'react'
import { url } from './util'
import { Download } from 'lucide-react'

const unicode = (code) => 'U+' + code.toString(16).padStart(4, '0').toUpperCase()
export function Regions({ a, image }) {
  const { font, boxes } = a.regions
  const [index, select] = useState(0),
    canvas = useRef(),
    [png, set] = useState('')
  const b = boxes[index]
  const x = (n) => Math.round(n * (font ? 255 : a.width)),
    y = (n) => Math.round(n * (font ? 255 : a.height))
  const left = x(b.u),
    top = y(b.v),
    width = x(b.w),
    height = y(b.h)
  const name = font ? unicode(b.code) : 'Region ' + (index + 1)
  useEffect(() => {
    const c = canvas.current
    c.width = width
    c.height = height
    c.getContext('2d').drawImage(image, left, top, width, height, 0, 0, width, height)
    set(c.toDataURL())
  }, [image, left, top, width, height])
  return (
    <section className="regions">
      <div>
        <div className="sample checker">
          <canvas ref={canvas} style={{ width: width * 4, height: height * 4 }} />
        </div>
        <a className="control" href={png} download={a.name + ' ' + name + '.png'}>
          <Download />
          {name}
        </a>
      </div>
      <div>
        <p>
          {font ? 'Glyph' : 'Region'} {index + 1} of {boxes.length} · {width} × {height} px at ({left}, {top})
        </p>
        <div className="characters">
          {boxes.map(({ code }, i) => (
            <button
              key={i}
              title={font ? unicode(code) : 'Region ' + (i + 1)}
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              {font ? String.fromCharCode(code) : i + 1}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

const num = (n) => Number(n.toPrecision(6))
export function Timeline({ text }) {
  const [index, select] = useState(0),
    [key, seek] = useState(0)
  if (!text?.startsWith('{')) return <p>{text || 'Reading…'}</p>
  const { duration, tracks } = JSON.parse(text)
  if (!tracks.length) return null
  const { keys } = tracks[index]
  const start = Math.min(0, ...keys.map((k) => k[4])),
    end = Math.max(duration, ...keys.map((k) => k[4]))
  const min = Math.min(...keys.map((k) => k[5])),
    max = Math.max(...keys.map((k) => k[5]))
  const points = keys.map((k) => [
    10 + ((k[4] - start) * 700) / (end - start || 1),
    min === max ? 90 : 165 - ((k[5] - min) * 150) / (max - min),
  ])
  return (
    <section className="timeline">
      <label className="pick">
        Track
        <select
          value={index}
          onChange={(e) => {
            select(+e.target.value)
            seek(0)
          }}
        >
          {tracks.map((t, i) => (
            <option value={i} key={i}>
              {i + 1} · {t.target} · attribute {t.attribute} / channel {t.channel} · {t.keys.length} keys
            </option>
          ))}
        </select>
      </label>
      <svg viewBox="0 0 720 180" aria-label="Keyframe values by time">
        <polyline points={points.map((p) => p.join(',')).join(' ')} />
        {points.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={i === key ? 6 : 3.5}
            fill={i === key ? 'white' : 'currentColor'}
            onClick={() => seek(i)}
          >
            <title>
              {num(keys[i][4])} s · {num(keys[i][5])}
            </title>
          </circle>
        ))}
      </svg>
      <div className="axis">
        <span>{num(start)} s</span>
        <span>{num(end)} s</span>
      </div>
      <input
        type="range"
        min="0"
        max={keys.length - 1}
        aria-label="Keyframe"
        value={key}
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="axis">
        <span>
          Key {key + 1} / {keys.length}
        </span>
        <span>{num(keys[key][4])} s</span>
        <span>Value {num(keys[key][5])}</span>
      </div>
      <p>Lines connect stored values. The game’s interpolation may differ.</p>
    </section>
  )
}

export function RecordBrowser({ a, related }) {
  const [show, open] = useState(false)
  return (
    <details onToggle={(e) => open(e.currentTarget.open)}>
      <summary>Object index and original bytes</summary>
      {show && <RecordList a={a} related={related} />}
    </details>
  )
}
function RecordList({ a, related }) {
  const [parts, load] = useState(null),
    [part, setPart] = useState(0),
    [type, filter] = useState(''),
    [id, pick] = useState(0)
  const [hex, setHex] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    fetch(url(a, 'records'), { signal: ctrl.signal })
      .then((r) => r.json())
      .then(load)
      .catch(() => {
        if (!ctrl.signal.aborted) load([])
      })
    return () => ctrl.abort()
  }, [a])
  const source = parts?.[part],
    row = source?.rows[id]
  const link = source && url(a, 'record?start=' + (source.start + id))
  useEffect(() => {
    if (!link) return
    const ctrl = new AbortController()
    setHex('')
    fetch(link, { signal: ctrl.signal })
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const b = new Uint8Array(buf, 0, Math.min(256, buf.byteLength))
        const lines = []
        for (let i = 0; i < b.length; i += 16) {
          const slice = b.slice(i, i + 16)
          lines.push(
            i.toString(16).padStart(4, '0') +
              '  ' +
              Array.from(slice, (x) => x.toString(16).padStart(2, '0'))
                .join(' ')
                .padEnd(48) +
              ' ' +
              Array.from(slice, (x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join(''),
          )
        }
        setHex(lines.join('\n'))
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setHex('Could not read this record.')
      })
    return () => ctrl.abort()
  }, [link])
  if (!source) return <p>{parts ? 'Could not load object index.' : 'Reading…'}</p>
  const { rows } = source
  const label = (r) =>
    '#' + r.id + ' · ' + r.type + (r.name ? ' · ' + r.name.split('\\').pop().slice(0, 70) : '')
  const links = row.links || row.refs?.map((id) => ({ id }))
  return (
    <div className="record">
      {parts.length > 1 && (
        <label className="pick">
          Archive
          <select
            value={part}
            onChange={(e) => {
              setPart(+e.target.value)
              filter('')
              pick(0)
            }}
          >
            {parts.map((p, i) => (
              <option key={i} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="pick">
        Type
        <select
          value={type}
          onChange={(e) => {
            const t = e.target.value
            filter(t)
            pick(rows.find((r) => !t || r.type === t).id)
          }}
        >
          <option value="">All types · {rows.length - 1} objects</option>
          {Object.entries(Object.groupBy(rows, (r) => r.type)).map(([k, v]) => (
            <option key={k} value={k}>
              {k} · {v.length}
            </option>
          ))}
        </select>
      </label>
      <label className="pick">
        Record
        <select value={id} onChange={(e) => pick(+e.target.value)}>
          {rows
            .filter((r) => !type || r.type === type)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {label(r)}
              </option>
            ))}
        </select>
      </label>
      {row.name && !row.links && <p>{row.name}</p>}
      <p>
        {source.name} + 0x{row.at.toString(16).toUpperCase()} · {row.size.toLocaleString()} bytes
        {row.size > 256 ? ' · First 256 shown' : ''}
      </p>
      {links?.length > 0 && (
        <div className="links">
          {links.map(({ id, name }, i) => (
            <button
              key={i}
              onClick={() => {
                filter('')
                pick(id)
              }}
            >
              {name || rows[id].name || rows[id].type} · #{id}
            </button>
          ))}
        </div>
      )}
      {a.previews?.[id] != null && (
        <button className="control" onClick={() => related(a.previews[id])}>
          Open decoded asset
        </button>
      )}
      <pre>{hex || 'Reading…'}</pre>
      <a className="control" href={link} download={source.name.split('/').pop() + '-' + id + '.bin'}>
        <Download />
        Record bytes
      </a>
    </div>
  )
}
