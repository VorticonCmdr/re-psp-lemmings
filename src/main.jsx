import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Search,
  Orbit,
  FlaskConical,
  Compass,
  CodeXml,
  Bookmark,
  Disc3,
  ChevronDown,
  Layers3,
  Image,
  Music2,
  AudioLines,
  Film,
  Box,
  FileCode2,
  Folder,
  LayoutGrid,
  List,
  ArrowDownWideNarrow,
  Users,
  Clock3,
  Mountain,
  Play,
  ArrowRight,
  X,
  SlidersHorizontal,
  Clapperboard,
  Database,
  ArrowUp,
  File,
  Pause,
} from 'lucide-react'
import '@fontsource/jersey-10/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './styles.css'
import { Logo, Banner } from './art'
import { ScriptInspector } from './scripts'
import { Clip } from './clip'
import { Detail, Mesh, Modal, AudioPlayer } from './views'
import { url, stamp, bytes, rank, groups, isAudio } from './util'

const Laboratory = React.lazy(() => import('./laboratory.jsx'))
const Behavior = React.lazy(() => import('./behavior.jsx'))
const SceneExplorer = React.lazy(() => import('./scenes.jsx'))
function routeGroup() {
  if (location.hash.startsWith('#lab')) return 'Lab'
  if (location.hash.startsWith('#behavior')) return 'Behavior'
  if (location.hash.startsWith('#scenes')) return 'Scenes'
  return location.hash.startsWith('#scripts') ? 'Scripts' : location.hash === '#finds' ? 'Finds' : 'Levels'
}
const icons = {
  Lab: FlaskConical,
  Behavior: Users,
  Scenes: Orbit,
  Levels: Layers3,
  Finds: Compass,
  Scripts: CodeXml,
  Graphics: Image,
  Clips: Clapperboard,
  Music: Music2,
  Sounds: AudioLines,
  Movies: Film,
  Models: Box,
  Data: FileCode2,
  Files: Folder,
}
function Select({ label, value, onChange, options, icon: Icon }) {
  return (
    <label className="select">
      {Icon && <Icon />}
      {value || label}
      <ChevronDown size={14} />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {[label, ...options].map((s, i) => (
          <option key={s} value={i ? s : ''}>
            {s}
          </option>
        ))}
      </select>
    </label>
  )
}
function Save({ active, onClick }) {
  return (
    <button
      className={'icon save ' + (active ? 'active' : '')}
      aria-pressed={active}
      title={active ? 'Remove from saved' : 'Save asset'}
      aria-label={active ? 'Remove from saved' : 'Save asset'}
      onClick={onClick}
    >
      <Bookmark fill={active ? 'currentColor' : 'none'} />
    </button>
  )
}
function Card({ finds, a, open, saved, toggle, playing, play }) {
  const level = a.group === 'Levels',
    movie = a.group === 'Movies',
    audio = isAudio(a)
  const Icon = icons[a.group] || File
  return (
    <article className={'card ' + a.group} data-theme={a.theme}>
      <button className="open" aria-label={'Inspect ' + a.name} onClick={open} />
      <div className="preview">
        {level || a.group === 'Graphics' ? (
          <img loading="lazy" decoding="async" alt="" src={url(a, 'thumb')} />
        ) : movie ? (
          <>
            <img loading="lazy" src={url(a, 'poster')} alt="" />
            <span className="play">
              <Play fill="currentColor" />
            </span>
          </>
        ) : a.group === 'Clips' ? (
          <Clip asset={a} />
        ) : a.group === 'Models' ? (
          <Mesh asset={a} />
        ) : audio ? (
          <button aria-label={(playing ? 'Pause ' : 'Play ') + a.name} className="play" onClick={play}>
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
        ) : a.graph?.length ? (
          <svg className="motionThumb" viewBox="0 0 220 70" aria-hidden="true">
            {a.graph?.map((line, i) => (
              <polyline key={i} points={line} opacity={1 - i * 0.23} />
            ))}
          </svg>
        ) : (
          <Icon />
        )}
      </div>
      {level && <span className={'tag ' + a.rank.split(' ')[0]}>{rank(a)}</span>}
      <div className="caption">
        <h3 title={a.material?.name ?? a.name}>{a.material?.name ?? a.name}</h3>
        <div className="meta">
          {level ? (
            <>
              <span>
                <Mountain />
                {a.theme}
              </span>
              <i />
              <span>
                <Users />
                {a.total}
              </span>
              <i />
              <span>
                <Clock3 />
                {stamp(a.time)}
              </span>
            </>
          ) : a.group === 'Files' ? (
            <span title={a.path}>{a.path}</span>
          ) : (
            <>
              <span>{a.material ? a.name : finds ? a.finding : a.category || a.group}</span>
              <i />
              <span>
                {a.scene
                  ? a.keys + ' keys'
                  : a.regions
                    ? a.regions.count + ' regions'
                    : a.time
                      ? stamp(a.time)
                      : a.width
                        ? a.width + ' × ' + a.height
                        : a.vertices
                          ? a.vertices + ' vertices'
                          : a.frames
                            ? a.frames + ' frames'
                            : a.format}
              </span>
              <i />
              <span>{bytes(a.size)}</span>
            </>
          )}
        </div>
      </div>
      <Save active={saved} onClick={toggle} />
    </article>
  )
}
function App({ info, list }) {
  const [group, setGroup] = useState(routeGroup()),
    [filter, setFilter] = useState(''),
    [theme, setTheme] = useState(''),
    [sort, setSort] = useState('')
  const [view, setView] = useState('Grid'),
    [query, setQuery] = useState(''),
    [saved, setSaved] = useState(
      () => new Set(JSON.parse(localStorage.getItem('saved:' + info.serial) || '[]')),
    )
  const [labInput, setLabInput] = useState(null)
  const [bookmarks, setBookmarks] = useState(false),
    [selected, select] = useState(null),
    [source, setSource] = useState(false)
  const [track, setTrack] = useState(null),
    [playing, setPlaying] = useState(false),
    player = useRef()
  const [limit, setLimit] = useState(36),
    tail = useRef(),
    search = useRef(),
    [top, setTop] = useState(false)
  const q = query.trim().toLowerCase(),
    mixed = bookmarks || !!q
  const category = mixed ? 'Results' : group
  const levels = category === 'Levels'
  const counts = Object.groupBy(list, (x) => x.group)
  counts.Finds = list.filter((x) => x.finding)
  counts.Scripts = list.flatMap((a) => a.programs || [])
  counts.Scenes = list.flatMap((a) => a.worlds || [])
  counts.Lab = counts.Levels
  const lab = category === 'Lab'
  counts.Behavior = counts.Levels
  const behavior = category === 'Behavior'
  const scenes = category === 'Scenes'
  const scripts = category === 'Scripts'
  const finds = category === 'Finds'
  const filters = levels
    ? ['Fun', 'Tricky', 'Taxing', 'Mayhem', 'Team 17']
    : [
        ...new Set(
          (mixed ? list : counts[group])
            .map((x) => (mixed ? x.group : finds ? x.finding : x.category))
            .filter(Boolean),
        ),
      ]
  const results = list.filter((a) => {
    if (bookmarks && !saved.has(a.id)) return false
    if (!mixed && (finds ? !a.finding : a.group !== group)) return false
    if (
      q &&
      ![
        a.path,
        a.name,
        a.finding,
        a.note,
        a.keywords,
        a.category,
        a.code,
        a.source,
        a.theme,
        a.format,
        a.rank && rank(a),
        a.group,
      ].some((v) => v?.toLowerCase().includes(q))
    )
      return false
    if (filter && filter !== (mixed ? a.group : finds ? a.finding : levels ? a.rank : a.category))
      return false
    return !theme || a.theme === theme
  })
  const compare = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })
  const normal = (a, b) =>
    groups.indexOf(a.group) - groups.indexOf(b.group) ||
    (a.rank
      ? filtersRank(a) - filtersRank(b) || a.number - b.number
      : a.group === 'Clips'
        ? clipRank(a) - clipRank(b)
        : a.group === 'Models'
          ? b.vertices - a.vertices
          : a.group === 'Graphics'
            ? priority(a) - priority(b)
            : 0)
  function clipRank(a) {
    return a.name === 'Lemming · Walk' ? 0 : a.name.startsWith('Lemming · ') ? 1 : 2
  }
  function priority(a) {
    return { Interface: 0, MainGame: 1, Terrain: 2 }[a.category] ?? 3
  }
  function filtersRank(a) {
    return ['Fun', 'Tricky', 'Taxing', 'Mayhem', 'Team 17'].indexOf(a.rank)
  }
  function findOrder(a) {
    if (a.source?.endsWith('demo_splash.tga')) return -2
    if (a.name === 'Game Sharing logo') return -1
    return [
      'Embedded graphics',
      'Development names',
      'Unlisted terrain',
      'Reference gaps',
      'Game Sharing',
      'Sprite sheets',
      'Font pages',
      'Scene tracks',
      'Effects and skills',
    ].indexOf(a.finding)
  }
  results.sort(
    {
      'Name A–Z': compare,
      'Name Z–A': (a, b) => compare(b, a),
      'Largest first': (a, b) => b.size - a.size,
      'Smallest first': (a, b) => a.size - b.size,
      Duration: (a, b) => b.time - a.time,
    }[sort] || (finds ? (a, b) => findOrder(a) - findOrder(b) : normal),
  )
  const row = view === 'List' || ['Music', 'Sounds', 'Data', 'Files'].includes(category)
  function reset() {
    setTheme('')
    setFilter('')
    setSort('')
    setLimit(36)
  }
  function openLab(value) {
    setLabInput(value)
    change('Lab', value.level + '/trial')
  }
  function change(g, detail = '') {
    reset()
    const sections = ['Lab', 'Behavior', 'Scenes', 'Scripts']
    const hash = sections.includes(g)
      ? '#' + g.toLowerCase() + (detail ? '/' + detail : '')
      : g === 'Finds'
        ? '#finds'
        : ''
    history.replaceState(null, '', location.pathname + location.search + hash)
    setRoute(hash)
    if (sections.includes(g) || sections.includes(group)) scrollTo(0, 0)
    if (g === 'Scripts') setTrack(null)
    setGroup(g)
    setQuery('')
    setBookmarks(false)
    setView('Grid')
  }
  const [route, setRoute] = useState(location.hash)
  useEffect(() => {
    function navigate() {
      setRoute(location.hash)
      setGroup(routeGroup())
      setQuery('')
      setBookmarks(false)
      select(null)
      setSource(false)
      reset()
      scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  function toggle(a) {
    const next = new Set(saved)
    next.has(a.id) ? next.delete(a.id) : next.add(a.id)
    setSaved(next)
    localStorage.setItem('saved:' + info.serial, JSON.stringify([...next]))
  }
  function inspect(a) {
    if (isAudio(a) || a.group === 'Movies') setTrack(null)
    select(a)
  }
  useEffect(() => {
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setLimit((n) => n + 36)
      },
      { rootMargin: '500px' },
    )
    if (tail.current) obs.observe(tail.current)
    return () => obs.disconnect()
  }, [limit, results.length])
  useEffect(() => {
    function key(e) {
      if (selected || source) return
      if (
        (e.key === '/' && document.activeElement !== search.current) ||
        ((e.metaKey || e.ctrlKey) && e.key === 'k')
      ) {
        e.preventDefault()
        search.current.focus()
        search.current.select()
      }
      if (e.key === 'Escape') {
        setQuery('')
        search.current.blur()
        reset()
      }
    }
    function scroll() {
      setTop(scrollY > 600)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('scroll', scroll)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('scroll', scroll)
    }
  }, [selected, source])
  const active = results.indexOf(selected)
  return (
    <>
      <header>
        <div className="wrap">
          <button
            className="brand"
            onClick={() => {
              change('Levels')
              scrollTo(0, 0)
            }}
          >
            <Logo />
            Asset Explorer
          </button>
          <button className="source" onClick={() => setSource(true)}>
            <Disc3 />
            <span>{info.name}</span>
            <b />
            <ChevronDown size={14} />
          </button>
          <div className="search">
            <Search />
            <input
              ref={search}
              placeholder="Search assets…"
              aria-label="Search all assets"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                reset()
                scrollTo(0, 0)
              }}
            />
            {query ? (
              <button
                aria-label="Clear search"
                onClick={() => {
                  setQuery('')
                  reset()
                }}
              >
                <X />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <button
            className={'saved ' + (bookmarks ? 'chosen' : '')}
            onClick={() => {
              setBookmarks(!bookmarks)
              reset()
              scrollTo(0, 0)
            }}
            title="Saved assets"
          >
            <Bookmark fill={bookmarks ? 'currentColor' : 'none'} />
            <span>Saved</span>
            {saved.size > 0 && <b>{saved.size}</b>}
          </button>
        </div>
      </header>
      <main className="wrap">
        {!mixed && !scripts && !scenes && !behavior && !lab && <Banner info={info} />}
        {mixed ? (
          <div className="mixed">
            <h2>{bookmarks ? 'Saved assets' : 'Search results'}</h2>
            <button className="control" onClick={() => change(group)}>
              <X />
              Close
            </button>
          </div>
        ) : (
          <nav aria-label="Asset categories">
            {['Levels', 'Scenes', 'Behavior', 'Lab', 'Finds', 'Scripts', ...groups.slice(1)].map((g) => {
              const Icon = icons[g]
              return (
                <button
                  key={g}
                  className={group === g ? 'current' : ''}
                  aria-pressed={group === g}
                  onClick={(e) => {
                    change(g)
                    e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                  }}
                >
                  <Icon />
                  {g}
                  <small>{counts[g].length}</small>
                </button>
              )
            })}
          </nav>
        )}
        {lab ? (
          <React.Suspense fallback={<p>Loading simulation lab…</p>}>
            <Laboratory list={list} route={route} input={labInput} open={openLab} />
          </React.Suspense>
        ) : behavior ? (
          <React.Suspense fallback={<p>Loading behavior viewer…</p>}>
            <Behavior list={list} route={route} openLab={openLab} />
          </React.Suspense>
        ) : scenes ? (
          <React.Suspense fallback={<p>Loading 3D viewer…</p>}>
            <SceneExplorer list={list} open={inspect} route={route} />
          </React.Suspense>
        ) : scripts ? (
          <ScriptInspector key={route} list={list} initial={location.hash.split('/')[1]} open={inspect} />
        ) : (
          <>
            {finds && (
              <div className="findBanner">
                <Compass />
                <div>
                  <strong>Archive findings</strong>
                  <p>
                    {info.sharing
                      ? 'Explore Game Sharing variants, unlisted files and newly decoded records.'
                      : import.meta.env.MODE === 'pages'
                        ? 'Game Sharing is unavailable. Reload to retry with an unmodified European ISO.'
                        : 'Run npm run setup:share and restart Vite to include Game Sharing.'}{' '}
                    Missing filename references suggest possible unused content. Runtime use is unverified.
                  </p>
                </div>
              </div>
            )}
            <div className="bar">
              {filters.length > 0 && (
                <Select
                  label={
                    finds
                      ? 'All findings'
                      : levels
                        ? 'All difficulties'
                        : mixed
                          ? 'All categories'
                          : group === 'Files'
                            ? 'All locations'
                            : ['Graphics', 'Models', 'Clips'].includes(group)
                              ? 'All collections'
                              : 'All types'
                  }
                  value={filter}
                  onChange={setFilter}
                  options={filters}
                  icon={SlidersHorizontal}
                />
              )}
              {levels && (
                <Select
                  label="All themes"
                  value={theme}
                  onChange={setTheme}
                  options={['Earth', 'Egypt', 'Roman', 'Crystal', 'Hell']}
                />
              )}
              <span className="count">
                {results.length}{' '}
                {results.length === 1 ? (levels ? 'level' : 'asset') : levels ? 'levels' : 'assets'}
              </span>
              <div className="right">
                <Select
                  label={levels ? 'Level order' : 'Default order'}
                  icon={ArrowDownWideNarrow}
                  value={sort}
                  onChange={setSort}
                  options={[
                    'Name A–Z',
                    'Name Z–A',
                    'Largest first',
                    'Smallest first',
                    ...(['Music', 'Sounds', 'Movies'].includes(category) ? ['Duration'] : []),
                  ]}
                />
                {!['Music', 'Sounds', 'Data', 'Files'].includes(category) && (
                  <div className="views">
                    {[LayoutGrid, List].map((Icon, i) => (
                      <button
                        key={i}
                        title={i ? 'List view' : 'Grid view'}
                        className={(i ? row : !row) ? 'on' : ''}
                        onClick={() => setView(i ? 'List' : 'Grid')}
                      >
                        <Icon />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className={row ? 'rows' : 'grid'}>
              {results.slice(0, limit).map((a) => (
                <Card
                  key={a.id}
                  a={a}
                  finds={finds}
                  open={() => inspect(a)}
                  saved={saved.has(a.id)}
                  toggle={() => toggle(a)}
                  playing={a === track && playing}
                  play={() =>
                    a === track ? (playing ? player.current.pause() : player.current.play()) : setTrack(a)
                  }
                />
              ))}
            </div>
            {results.length > limit && <div ref={tail} className="tail" />}
            {!results.length && (
              <div className="empty">
                <Bookmark />
                <h2>{bookmarks && !saved.size ? 'No saved assets yet' : 'No matching assets'}</h2>
                <p>
                  {bookmarks && !saved.size
                    ? 'Use the bookmark on an asset to save it here.'
                    : 'Try a different search or clear the filters.'}
                </p>
                <button className="control" onClick={() => change(group)}>
                  Return to {group.toLowerCase()} <ArrowRight />
                </button>
              </div>
            )}
          </>
        )}
      </main>
      {track && (
        <div className="now">
          <AudioPlayer key={track.id} a={track} player={player} setPlaying={setPlaying} auto />
          <button className="icon" title="Close player" onClick={() => setTrack(null)}>
            <X />
          </button>
        </div>
      )}
      {top && (
        <button
          className="up icon"
          title="Back to top"
          onClick={() => scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp />
        </button>
      )}
      {selected && (
        <Detail
          a={selected}
          list={list}
          placeModel={(id, pending) => select({ ...list[id], pending })}
          openBehavior={() => {
            select(null)
            change('Behavior', selected.code)
          }}
          openScene={() => {
            select(null)
            change('Scenes', selected.theme + '/' + selected.code)
          }}
          openScript={(skill) => {
            select(null)
            change('Scripts', skill)
          }}
          close={() => select(null)}
          saved={saved.has(selected.id)}
          toggle={() => toggle(selected)}
          index={active}
          total={results.length}
          next={(n) => inspect(results[n])}
          related={(id) => inspect(list[id])}
        />
      )}
      {source && (
        <Modal close={() => setSource(false)} small>
          <h2>
            <Database />
            {info.name}
          </h2>
          <p>
            Reading directly from the original disc image. Previews are decoded on demand and kept in memory.
          </p>
          <dl>
            {Object.entries({
              'Disc ID': info.serial,
              'Game Sharing packages decoded': info.sharing,
              System: info.system,
              Size: bytes(info.size),
              'Disc files': counts.Files.filter((x) => x.category === 'Disc').length,
              'Inside data.zip': counts.Files.filter((x) => x.category === 'data.zip').length,
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <button
            className="control"
            onClick={() => {
              setSource(false)
              change('Files')
              scrollTo(0, 0)
            }}
          >
            Browse files <ArrowRight />
          </button>
        </Modal>
      )}
    </>
  )
}
const root = createRoot(document.getElementById('root'))
if (import.meta.env.MODE === 'pages') {
  const Open = React.lazy(() => import('../pages/open.jsx'))
  root.render(
    <React.Suspense fallback={<p className="empty">Starting disc viewer…</p>}>
      <Open ready={(data) => root.render(<App {...data} />)} />
    </React.Suspense>,
  )
} else
  fetch('/api/catalog')
    .then((r) => r.json())
    .then((data) => root.render(<App {...data} />))
    .catch(() =>
      root.render(<p className="empty">Could not load Lemmings.ISO. Check the Vite server and reload.</p>),
    )
