import React, { useEffect, useRef, useState } from 'react'
import {
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Bookmark,
  MapPin,
  Repeat2,
  FileText,
  ArrowRight,
  AudioLines,
} from 'lucide-react'
import { Timeline, Regions, RecordBrowser } from './inspect'
import { Clip } from './clip'
import { url, stamp, bytes, rank, isAudio } from './util'

export function Modal({ close, children, small = false }) {
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = ''
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={small ? 'small' : ''}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <button className="icon dismiss" title="Close (Esc)" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
function useData(a, type) {
  const [value, setValue] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    setValue(null)
    fetch(url(a, type), { signal: controller.signal })
      .then((r) => r.text())
      .then(setValue)
      .catch((e) => {
        if (e.name !== 'AbortError') setValue('Could not read this asset.')
      })
    return () => controller.abort()
  }, [a, type])
  return value
}
export function AudioPlayer({ a, player, setPlaying, auto }) {
  const [loop, setLoop] = useState(false),
    [error, setError] = useState(false)
  return (
    <div className="audio">
      <strong>
        <AudioLines />
        {a.name}
      </strong>
      <audio
        ref={player}
        src={url(a, 'audio')}
        autoPlay={auto}
        controls
        loop={loop}
        onPlay={() => setPlaying?.(true)}
        onPause={() => setPlaying?.(false)}
        onError={() => setError(true)}
      />
      <button
        className={'icon ' + (loop ? 'chosen' : '')}
        aria-pressed={loop}
        title="Loop"
        onClick={() => setLoop(!loop)}
      >
        <Repeat2 />
      </button>
      {error && <span>Audio could not be decoded</span>}
    </div>
  )
}
export function Mesh({ asset: a, large }) {
  const ref = useRef(),
    image = useRef(),
    drag = useRef()
  const source = useData(a, 'mesh')
  const [rot, setRot] = useState([-0.34, 0.22])
  useEffect(() => {
    if (!source) return
    const { v, t } = JSON.parse(source)
    const el = ref.current,
      g = el.getContext('2d')
    const bounds = [0, 1, 2].map((i) => {
      const values = v.map((p) => p[i])
      return [Math.min(...values), Math.max(...values)]
    })
    const center = bounds.map(([lo, hi]) => (lo + hi) / 2)
    const [u, w] = rot
    const projection = v.map((p) => {
      const [x, y, z] = p.map((val, i) => val - center[i])
      return [
        x * Math.cos(u) + z * Math.sin(u),
        -y * Math.cos(w) + (z * Math.cos(u) - x * Math.sin(u)) * Math.sin(w),
      ]
    })
    const zoom =
      0.43 /
      Math.max(
        0.00001,
        ...projection.map(([x, y]) => Math.max(Math.abs(x) / el.width, Math.abs(y) / el.height)),
      )
    g.clearRect(0, 0, el.width, el.height)
    g.lineWidth = large ? 1 : 1.6
    g.strokeStyle = '#9cf8bdba'
    g.beginPath()
    for (const tri of t) {
      tri.forEach((id, j) => {
        const [x, y] = projection[id]
        g[j ? 'lineTo' : 'moveTo'](el.width / 2 + x * zoom, el.height / 2 + y * zoom)
      })
      g.closePath()
    }
    g.stroke()
  }, [source, rot])
  return (
    <canvas
      ref={ref}
      width={large ? 1600 : 680}
      height={large ? 780 : 330}
      onPointerDown={(e) => {
        if (large) {
          drag.current = [e.clientX, e.clientY, ...rot]
          e.currentTarget.setPointerCapture(e.pointerId)
        }
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerMove={(e) => {
        if (drag.current && e.buttons) {
          const [x, y, u, w] = drag.current
          setRot([u + (e.clientX - x) * 0.01, w + (e.clientY - y) * 0.01])
        }
      }}
    />
  )
}
function Palette({ a }) {
  const data = useData(a, 'palette')
  const [pick, set] = useState(0)
  if (!data) return null
  return (
    <details>
      <summary>Palette · 256 colors</summary>
      <p>
        Index {pick} · RGBA #{data.slice(pick * 8, pick * 8 + 8).toUpperCase()}
      </p>
      <div className="palette">
        {data.match(/.{8}/g).map((hex, i) => (
          <button
            key={i}
            style={{ background: '#' + hex }}
            aria-label={'Color ' + i}
            onMouseEnter={() => set(i)}
            onClick={() => set(i)}
            title={'#' + hex}
          />
        ))}
      </div>
    </details>
  )
}
function ImageViewer({ a }) {
  const [scale, zoom] = useState(1),
    [pins, show] = useState(false),
    [channel, setChannel] = useState('image'),
    [pos, move] = useState([0, 0]),
    [mini, setMini] = useState(false),
    [size, setSize] = useState(null)
  const ref = useRef(),
    image = useRef(),
    drag = useRef()
  const level = a.group === 'Levels'
  const isSmall = level || a.format === 'PAW' || a.format === 'STE'
  const reset = () => {
    move([0, 0])
    zoom(1)
  }
  const magnify = (n) => {
    zoom((v) => Math.max(0.5, Math.min(v * n, 24)))
    move(([x, y]) => [x * n, y * n])
  }
  const parsed = a.points?.flatMap(([key, value]) =>
    [...value.matchAll(/\(\s*([\d.]+)\s*,\s*([\d.]+)/g)].map((m) => ({ key, x: +m[1], y: +m[2] })),
  )
  return (
    <>
      <div
        className={'stage ' + (isSmall ? 'terrain' : 'checker')}
        ref={ref}
        onDoubleClick={() => (scale === 1 ? magnify(2) : reset())}
        onPointerDown={(e) => {
          drag.current = [e.clientX, e.clientY, ...pos]
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (e.buttons && drag.current) {
            const [x, y, l, t] = drag.current
            move([l + e.clientX - x, t + e.clientY - y])
          }
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <div
          className={'artwork ' + (isSmall ? 'wide' : '')}
          style={{ transform: 'translate(' + pos[0] + 'px,' + pos[1] + 'px) scale(' + scale + ')' }}
        >
          <img
            ref={image}
            draggable="false"
            alt={a.name}
            src={url(a, mini ? 'mini' : channel)}
            onLoad={(e) => setSize([e.target.naturalWidth, e.target.naturalHeight])}
            style={{ imageRendering: !isSmall || scale > 2 || mini ? 'pixelated' : 'auto' }}
          />
          {pins &&
            size &&
            !mini &&
            parsed?.map(({ key, x, y }, i) => (
              <span
                key={i}
                className={'pin ' + key}
                title={key + ' ' + x + ', ' + y}
                style={{
                  left: (x / size[0]) * 100 + '%',
                  top: (y / size[1]) * 100 + '%',
                  transform: 'translate(-50%,-50%) scale(' + 1 / scale + ')',
                }}
              >
                {key === 'Trap' ? '!' : key === 'EntrancePoint' ? 'IN' : 'OUT'}
              </span>
            ))}
        </div>
      </div>
      <div className="tools">
        <button className="icon" title="Zoom out" disabled={scale <= 0.5} onClick={() => magnify(1 / 1.5)}>
          <ZoomOut />
        </button>
        <button className="icon" title="Zoom in" disabled={scale >= 24} onClick={() => magnify(1.5)}>
          <ZoomIn />
        </button>
        <button className="icon" title="Fit image" onClick={reset}>
          <Maximize2 />
        </button>
        {a.group === 'Graphics' && a.format !== 'PAW' && (
          <select
            className="channels"
            aria-label="Image channels"
            value={channel}
            onChange={(e) => {
              setSize(null)
              setChannel(e.target.value)
            }}
          >
            <option value="image">Original</option>
            <option value="rgb">Ignore alpha</option>
            <option value="alpha">Alpha mask</option>
          </select>
        )}
        {level && (
          <>
            <button
              className={'control ' + (pins && !mini ? 'chosen' : '')}
              onClick={() => {
                show(mini || !pins)
                setMini(false)
              }}
            >
              <MapPin />
              Objects
            </button>
            <button
              className={'control ' + (mini ? 'chosen' : '')}
              title="Original STE preview"
              onClick={() => {
                setMini(!mini)
                reset()
              }}
            >
              STE preview
            </button>
          </>
        )}
        <span>{size?.join(' × ')}</span>
      </div>
      {channel !== 'image' && (
        <p>
          {channel === 'rgb'
            ? 'Shows RGB values even where alpha is zero. Edge colors can come from texture filtering.'
            : 'White is opaque. Black is fully transparent.'}{' '}
          <a className="channelSave" href={url(a, channel)} download={a.name + '-' + channel + '.png'}>
            Download this view
          </a>
        </p>
      )}
      {size && a.regions?.boxes.length > 0 && <Regions a={a} image={image.current} />}
      {a.palette && <Palette a={a} />}
    </>
  )
}
function Doc({ a, hex = false }) {
  const [start, page] = useState(0)
  const [query, filter] = useState('')
  const content = useData(a, hex ? 'hex?start=' + start : 'text')
  const doc = (
    <>
      {hex ? (
        <div className="tools">
          <button className="icon" title="Previous page" disabled={!start} onClick={() => page(start - 4096)}>
            <ChevronLeft />
          </button>
          <span>
            {1 + start / 4096} / {Math.ceil(a.size / 4096)}
          </span>
          <button
            className="icon"
            title="Next page"
            disabled={start + 4096 >= a.size}
            onClick={() => page(start + 4096)}
          >
            <ChevronRight />
          </button>
          <input
            type="range"
            min="0"
            max={a.size - 1}
            step="4096"
            value={start}
            aria-label="File offset"
            onChange={(e) => page(+e.target.value)}
          />
        </div>
      ) : (
        a.group === 'Data' && (
          <input
            className="find"
            placeholder="Find in this file…"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        )
      )}
      <pre key={start}>
        {content == null
          ? 'Reading…'
          : query
            ? content
                .split(a.category === 'Languages' || a.format === 'XOM' ? '\n\n' : '\n')
                .filter((line) => line.toLowerCase().includes(query.toLowerCase()))
                .join('\n') || 'No matches'
            : content}
      </pre>
    </>
  )
  return a.scene ? (
    <>
      <Timeline text={content} />
      <details>
        <summary>All tracks and keyframes</summary>
        {doc}
      </details>
    </>
  ) : (
    doc
  )
}
function LevelInfo({ a }) {
  const [show, set] = useState(false)
  const skills = {
    Climb: 'Climbers',
    Float: 'Floaters',
    Explode: 'Bombers',
    Block: 'Blockers',
    Build: 'Builders',
    Burrow: 'Bashers',
    Pick: 'Miners',
    Dig: 'Diggers',
  }
  return (
    <>
      <div className="stats">
        {Object.entries({
          Theme: a.theme,
          Lemmings: a.total,
          'To save': a.save,
          'Time limit': stamp(a.time),
          'Release rate': a.data.MinSpawnRate,
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="skills">
        {Object.keys(skills).map((k) => (
          <span className={+a.data[k] ? 'available' : ''} key={k}>
            {skills[k]} <b>{a.data[k] || 0}</b>
          </span>
        ))}
      </div>
      <details onToggle={(e) => set(e.target.open)}>
        <summary>Level definition · AllLevels.txt</summary>
        {show && <Doc a={a} />}
      </details>
    </>
  )
}
export function Detail({ a, close, saved, toggle, index, total, next, related, openScript }) {
  const level = a.group === 'Levels',
    hasImage = level || a.group === 'Graphics' || a.format === 'STE'
  const downloadable = hasImage
    ? 'image'
    : isAudio(a)
      ? 'audio'
      : a.group === 'Movies'
        ? 'movie'
        : a.group === 'Data'
          ? 'text'
          : null
  const format = hasImage ? 'PNG' : isAudio(a) ? 'WAV' : a.group === 'Movies' ? 'MP4' : 'TXT'
  useEffect(() => {
    const key = (e) => {
      if (['INPUT', 'AUDIO', 'VIDEO', 'SELECT'].includes(e.target.tagName) || index < 0) return
      if (e.key === 'ArrowLeft' && index > 0) next(index - 1)
      if (e.key === 'ArrowRight' && index < total - 1) next(index + 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <Modal close={close}>
      <div className="detailHeading">
        <div>
          <small>
            {level ? rank(a) : a.group} {a.category ? ' / ' + a.category : ''}
          </small>
          <h2>{a.name}</h2>
        </div>
        <button
          className={'icon ' + (saved ? 'chosen' : '')}
          title={saved ? 'Remove from saved' : 'Save asset'}
          onClick={toggle}
        >
          <Bookmark fill={saved ? 'currentColor' : 'none'} />
        </button>
        {index >= 0 && (
          <>
            <button
              className="icon"
              title="Previous asset (←)"
              disabled={!index}
              onClick={() => next(index - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              title="Next asset (→)"
              disabled={index >= total - 1}
              onClick={() => next(index + 1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      <div className="detailContent" key={a.id}>
        {a.note && (
          <div className="note">
            <strong>{a.finding}</strong>
            <p>{a.note}</p>
            {a.link != null && (
              <button className="control" onClick={() => related(a.link)}>
                Open matching level <ArrowRight />
              </button>
            )}
          </div>
        )}
        {hasImage && <ImageViewer a={a} />}
        {level && (
          <>
            <button className="control primary" onClick={() => openScript('digger/' + a.code)}>
              Run scripts on this level <ArrowRight />
            </button>
            <LevelInfo a={a} />
          </>
        )}
        {a.group === 'Clips' && <Clip asset={a} large />}
        {a.group === 'Movies' && (
          <video controls playsInline src={url(a, 'movie')} poster={url(a, 'poster')} />
        )}
        {a.group === 'Models' && (
          <>
            <div className="stage">
              <Mesh large asset={a} />
            </div>
            <p>
              Drag to rotate · {a.vertices} vertices · {a.faces} triangles · Local geometry
            </p>
          </>
        )}
        {isAudio(a) && (
          <>
            <AudioPlayer a={a} auto />
            <p>
              {a.rate || 44100} Hz · {a.rate ? 'Mono' : 'Stereo'} · {stamp(a.time)}
            </p>
          </>
        )}
        {(a.programs || a.name === 'utilityscripts.txt') && (
          <button
            className="control primary"
            onClick={() => openScript(a.programs ? a.name.toLowerCase() : 'builder')}
          >
            Open script inspector <ArrowRight />
          </button>
        )}
        {a.indexed && <RecordBrowser a={a} related={related} />}
        {a.group === 'Data' && <Doc a={a} />}
        {a.group === 'Files' && (
          <>
            {a.related != null && (
              <button className="control" onClick={() => related(a.related)}>
                Open decoded asset <ArrowRight />
              </button>
            )}
            <Doc a={a} hex />
          </>
        )}
        <div className="fileinfo">
          <div>
            <FileText />
            {a.packed != null ? 'data.zip / ' : ''}
            {a.path}
          </div>
          {a.source && <div>{a.source}</div>}
          {a.shared && <div>Game Sharing · {a.shared.join(' / ')}</div>}
          {a.inner != null && (
            <div>
              {a.shared ? 'Decoded ELF' : a.packed != null ? 'ZIP member' : 'File'} + 0x
              {a.inner.toString(16).toUpperCase()}
            </div>
          )}
          <span>
            {a.format} · {bytes(a.size)} · {a.packed != null ? 'ZIP entry' : 'Disc'} @ 0x
            {a.offset.toString(16).toUpperCase()}
            {a.bankOffset != null ? ' · Bank +' + a.bankOffset : ''}
          </span>
        </div>
        <div className="actions">
          <a className="control" href={url(a, 'raw')} download>
            <Download />
            {a.format === 'Analysis'
              ? 'Original BOOT.BIN'
              : a.format === 'PBP'
                ? 'Original package'
                : 'Original bytes'}
          </a>
          {downloadable && (
            <a
              className="control primary"
              href={url(a, downloadable)}
              download={a.name + '.' + format.toLowerCase()}
            >
              <Download />
              {format}
            </a>
          )}
        </div>
      </div>
    </Modal>
  )
}
