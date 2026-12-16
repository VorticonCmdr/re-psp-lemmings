import { programs } from '../shared/utility.js'
import { recordIndex, records } from './records.js'
import { basename } from 'node:path'
import { archive, textures, textureImage, meshes, meshView, batteryImage } from './images.js'
import { worlds } from './worlds.js'
import { clips } from './clips.js'
import { regions, scenes } from './scenes.js'
import { hash, sharePackages } from './share.js'

const share = 'Game Sharing'
const names = {
  'maya:file3/-1': 'Loader · gold gradient',
  'maya:file2/-1': 'Loader · green gradient',
  'maya:file1/-1': 'Loader · yellow border',
}
function identity(t) {
  // Compare actual colors rather than source paths, palette order, or unused colors.
  const pixels = Buffer.alloc(t.indices.length * 4)
  for (let i = 0; i < t.indices.length; i++)
    pixels.writeUInt32LE(t.palette.readUInt32LE(4 * t.indices[i]), i * 4)
  return [t.w, t.h, hash(pixels)].join('/')
}
const meshKey = (m) => hash(JSON.stringify([m.vertices, m.triangles]))
const clipKey = (m) => hash(JSON.stringify([m.clip, m.nodes, m.tiles, m.fps]))
const sceneKey = (m) => hash(JSON.stringify([m.library, m.name, m.duration, m.tracks]))
const hex = (n) => '0x' + n.toString(16).toUpperCase()
function graph(tracks) {
  return tracks
    .filter((t) => t.keys.length > 1)
    .sort((a, b) => b.keys.length - a.keys.length)
    .slice(0, 4)
    .map(({ keys }) => {
      const scale = (index, range) => {
        const values = keys.map((k) => k[index])
        const min = Math.min(...values),
          span = Math.max(...values) - min
        return (k) => (span ? ((k[index] - min) * range) / span : range / 2)
      }
      const x = scale(4, 210),
        y = scale(5, 60)
      return keys.map((k) => [5 + x(k), 65 - y(k)].join(',')).join(' ')
    })
}
const label = (s) => s.replace(/^XCULLED/, '').replaceAll('_', ' ')

export function discover({ files, info, list, add, language, metadata }) {
  const images = new Map(),
    models = new Map(),
    curves = new Map(),
    paper = new Set()
  const main = [...files.values()].filter((f) => f.name.endsWith('.bdl'))
  function addScene(f, m, pack, extra = {}) {
    const scene = { library: m.library, clip: m.name, duration: m.duration, tracks: m.tracks }
    const keys = m.tracks.reduce((n, t) => n + t.keys.length, 0)
    const item = add(
      f,
      'Data',
      {
        category: 'Scene tracks',
        finding: 'Scene tracks',
        format: 'XAnimClipLibrary',
        name: pack + ' · ' + label(m.library) + ' / ' + m.name,
        source: m.library,
        scene: true,
        graph: graph(m.tracks),
        keys,
        tracks: m.tracks.length,
        size: m.raw.length,
        inner: m.offset,
        keywords: m.tracks.map((t) => t.target).join(' '),
        note: m.tracks.length
          ? 'Original keyframes from a scene animation library. Each channel is shown independently.'
          : 'This named sequence contains no tracks.',
        ...extra,
      },
      { raw: () => m.raw, text: () => JSON.stringify(scene, null, 2) },
    )
    curves.set(sceneKey(m), item)
  }
  for (const f of main) {
    const pack = basename(f.name, '.bdl')
    const sheets = regions(f)
    for (const t of textures(f)) {
      const a = list.find((a) => a.path === f.name && a.format === 'XImage' && a.name.endsWith(' · ' + t.id))
      images.set(identity(t), a)
      const page = sheets.get(t.id)
      if (page) {
        a.regions = page
        a.finding = page.font ? 'Font pages' : 'Sprite sheets'
        a.keywords = page.boxes
          .filter((box) => box.code != null)
          .map((box) => String.fromCharCode(box.code) + ' U+' + box.code.toString(16).padStart(4, '0'))
          .join(' ')
        a.note = page.font
          ? page.count +
            ' character mappings from XMultiTexFontPage. Select a glyph below the sheet to inspect it.'
          : page.count === 32768
            ? 'The HUD uses a 32,768-entry lookup table, one entry per pixel.'
            : 'This texture contains ' + page.count + ' individually addressable regions.'
      }
    }
    for (const m of meshes(f))
      models.set(
        meshKey(m),
        list.find((a) => a.group === 'Models' && a.path === f.name && a.name === pack + ' · ' + m.id),
      )
    const tracks = clips(f)
    tracks.forEach((t) => paper.add(clipKey(t)))
    const types = archive(f.read()).types
    const referenced = new Set(tracks.flatMap((t) => t.nodes))
    if (
      referenced.size !== types.filter((x) => x === 'XPaperNode').length ||
      new Set(tracks.map((t) => t.raw)).size !== types.filter((x) => x === 'XPaperClip').length
    )
      throw Error('Unlinked paper animation in ' + f.name)
    for (const m of scenes(f)) addScene(f, m, pack)
  }
  const boot = files.get('PSP_GAME/SYSDIR/BOOT.BIN').read().toString('latin1').toLowerCase()
  for (const a of list) {
    if (
      (a.group === 'Movies' || a.category === 'Languages') &&
      !boot.includes(basename(a.path).toLowerCase())
    ) {
      a.finding = 'Reference gaps'
      a.note =
        'No literal filename match in BOOT.BIN. This is a candidate for unused or region-specific content. The game may construct filenames at runtime.'
    }
    if (a.format === 'PAW' && a.path.endsWith('team040.paw') && a.group === 'Graphics') {
      const twin = list.find((x) => x.code === 'team016')
      if (files.get(twin.path).read().equals(files.get(a.path).read())) {
        a.finding = 'Unlisted terrain'
        a.note =
          'Missing from AllLevels.txt. The terrain is byte-for-byte identical to Team 16, “' +
          twin.name +
          '”.'
        a.link = twin.id
      }
    }
    if (a.group === 'Graphics' && a.source?.endsWith('demo_splash.tga')) {
      a.finding = 'Development names'
      a.keywords = 'SplashScreen1 spring 2006'
      a.note =
        'A promotional screen announcing a spring 2006 release. The MainGame bitmap descriptor SplashScreen1 points to this image through texture region record 1355.'
    }
    if (a.group === 'Graphics' && a.source?.endsWith('scanner_point.tga')) {
      a.finding = 'Development names'
      a.keywords = 'DebugDot'
      a.note =
        'MainGame record 706 names this sprite DebugDot. Its shape, record 903, carries the same source name as this 16 × 16 texture.'
    }
  }
  const scripts = files.get('Common/utilityscripts.txt'),
    emitters = files.get('Common/Emitters.xml')
  function slice(f, match, name, format) {
    const b = Buffer.from(match[0], 'latin1')
    add(
      f,
      'Data',
      {
        category: format,
        finding: 'Effects and skills',
        name,
        format,
        inner: match.index,
        size: b.length,
        source: basename(f.name),
      },
      { text: () => b.toString(), raw: () => b },
    )
  }
  const utilities = programs(
    scripts.read().toString('latin1'),
    files.get('Common/commondata.txt').read().toString('latin1'),
  )
  for (const script of utilities.filter((s) => s.version === 'Release')) {
    const { skill, source, start } = script
    const raw = () => scripts.read().subarray(start, start + source.length)
    const variants = [script, ...utilities.filter((s) => s.skill === skill && s !== script)]
    add(
      scripts,
      'Data',
      {
        name: skill,
        format: 'Skill script',
        category: 'Skill script',
        finding: 'Effects and skills',
        source: basename(scripts.name),
        inner: start,
        size: source.length,
        programs: variants,
        keywords: 'script inspector ' + variants.map((s) => s.version + ' ' + s.source).join(' '),
      },
      { text: () => source, raw },
    )
  }
  for (const m of emitters
    .read()
    .toString('latin1')
    .matchAll(/<XBasicEmitter id='([\w]+)-0'>[\s\S]*?<\/XBasicEmitter>/g))
    slice(emitters, m, m[1], 'Emitter')

  // Embed only new material. Each shared package gets a provenance record,
  // including parent offsets and a directory of byte-identical resources.
  const packages = sharePackages(files)
  info.sharing = packages.length
  const english = new Map(language(files.get('PSP/Language/English.xom')))
  const discoveries = new Set()
  function remember(a, p) {
    if (!a?.shared) return
    if (!a.shared.includes(p.number)) a.shared.push(p.number)
  }
  for (const p of packages) {
    const f = p.parent,
      source = 'Game Sharing ' + p.number
    const level = list.find((a) => a.code === p.code)
    const common = { category: share, finding: share, shared: [p.number] }
    const lines = [
      source + ' · ' + level.name,
      '',
      p.definition.toString().trim(),
      '',
      'Embedded resources · offsets within the decoded ELF',
      hex(p.pawOffset) + '  ' + p.code + '.paw · identical terrain and STE preview',
      ...p.embedded.map((x) => hex(x.offset) + '  ' + x.name + ' · identical'),
      hex(p.lang.at) + '  English.xom',
      hex(p.bank.at) + '  SFX.sbk',
      hex(p.waveStart) + '  SFX.sbr · ' + p.samples.length + ' matching sounds',
      '',
      p.samples.map((s) => s.name).join(' · '),
      '',
    ]
    const graphs = []
    for (const b of p.bundles) {
      const tex = textures(b),
        geo = meshes(b),
        anim = clips(b),
        motions = scenes(b)
      const pack = basename(b.name, '.bdl')
      lines.push(
        hex(b.at) + '  ' + b.name + ' · ' + b.size + ' bytes',
        tex.length +
          ' textures · ' +
          geo.length +
          ' meshes · ' +
          anim.length +
          ' clips · ' +
          motions.length +
          ' scene sequences',
      )
      for (const t of tex) {
        const key = identity(t)
        if (!images.has(key)) {
          const a = add(
            f,
            'Graphics',
            {
              ...common,
              shared: [],
              name: names[t.source] || 'Game Sharing logo',
              source: t.source,
              width: t.w,
              height: t.h,
              size: t.raw.length,
              format: 'XImage',
              palette: true,
              inner: b.at + t.raw.byteOffset - b.read().byteOffset,
              note:
                'Unique texture in the embedded ' +
                pack +
                ' bundle. No matching pixel data was found in the main game.',
            },
            {
              image: () => textureImage(t, true).flip(),
              palette: () => t.palette.toString('hex'),
              raw: () => t.raw,
            },
          )
          images.set(key, a)
        }
        remember(images.get(key), p)
        lines.push('  Image ' + t.id + ' → ' + images.get(key).name)
      }
      for (const m of geo) {
        const key = meshKey(m)
        if (!models.has(key)) {
          const image = tex.find((t) => t.id === m.material.texture)
          const { details, mesh } = meshView(m, image && images.get(identity(image)))
          models.set(
            key,
            add(
              f,
              'Models',
              {
                ...common,
                shared: [],
                ...details,
                name: 'Shared mesh · ' + m.id,
                format: 'XInterleavedGeoSet',
                source: pack,
                vertices: m.vertices.length,
                faces: m.triangles.length,
                size: m.raw.length,
                inner: b.at + m.raw.byteOffset - b.read().byteOffset,
                note: 'Distinct vertex and triangle data from the shared ' + pack + ' bundle.',
              },
              { raw: () => m.raw, mesh },
            ),
          )
        }
        remember(models.get(key), p)
        lines.push('  Mesh ' + m.id + ' → ' + models.get(key).name)
      }
      // All three share packages carry the same loader geometry and motion.
      // Use the first package's own IDs for its hierarchy.
      if (p.number === 1 && pack === 'MainGame') {
        graphs.push(
          ...worlds(
            b,
            (id) => {
              const m = geo.find((item) => item.id === id)
              const model = models.get(meshKey(m))
              if (m.material.shapeId === model.material.shapeId) return model
              // Geometry deduplication does not preserve alternate UVs or shaders.
              const image = images.get(identity(tex.find((t) => t.id === m.material.texture)))
              return {
                ...model,
                material: m.material,
                variant: { uv: m.uv, colors: m.colors, image: image.id },
              }
            },
            'Loader',
          ),
        )
      }
      for (const m of anim) {
        if (!paper.has(clipKey(m))) throw Error('New paper clip in ' + f.name)
        lines.push('  ' + m.source + ' / ' + m.clip.name + ' · matching animation')
      }
      for (const m of motions) {
        if (!curves.has(sceneKey(m))) addScene(f, m, pack, { ...common, shared: [], inner: b.at + m.offset })
        remember(curves.get(sceneKey(m)), p)
        lines.push('  ' + m.library + ' / ' + m.name)
      }
      lines.push('')
    }
    const sfo = metadata({ name: 'PARAM.SFO', read: () => p.sfo })
    lines.push('Package metadata', sfo)
    add(
      f,
      'Data',
      {
        ...common,
        name: source + ' · ' + p.code,
        indexed: true,
        source: 'Embedded package inventory',
        worlds: graphs.map(({ name, source, descriptor }) => ({ name, source, descriptor })),
        format: 'PBP',
        link: level.id,
        note:
          'The terrain and miniature match ' +
          level.name +
          '. All ' +
          p.samples.length +
          ' populated sound entries match existing samples. The other sound headers have zero length.',
      },
      {
        world: (index) => JSON.stringify(graphs[index]),
        text: () => lines.join('\n'),
        ...recordIndex([...p.bundles, p.lang, p.bank]),
      },
    )
    if (!discoveries.has(hash(p.lang.read()))) {
      const entries = language(p.lang)
      const changes = entries.filter(([key, v]) => english.get(key) !== v)
      const removed = [...english.keys()].filter((k) => !entries.some(([key]) => key === k))
      const diff = changes
        .map(([key, v]) => [key, 'Shared    ' + v, 'Retail    ' + (english.get(key) ?? '—')].join('\n'))
        .join('\n\n')
      const summary =
        diff +
        '\n\nOnly in retail\n' +
        removed.join('\n') +
        '\n\nAll shared strings\n\n' +
        entries.map((row) => row.join('\n')).join('\n\n')
      add(
        f,
        'Data',
        {
          ...common,
          name: 'Game Sharing · English',
          shared: packages.filter((x) => hash(x.lang.read()) === hash(p.lang.read())).map((x) => x.number),
          format: 'XOM',
          source: 'Embedded language table',
          size: p.lang.size,
          inner: p.lang.at,
          keywords: changes.map(([k, v]) => k + ' ' + v).join(' '),
          note:
            entries.length +
            ' entries. ' +
            changes.length +
            ' different or additional strings compared with English.xom. ' +
            removed.length +
            ' retail keys are absent.',
        },
        { raw: p.lang.read, text: () => summary },
      )
      discoveries.add(hash(p.lang.read()))
    }
  }
  const executable = files.get('PSP_GAME/SYSDIR/BOOT.BIN')
  const inner = 2628096
  const raw = () => executable.read().subarray(inner, inner + 9216)
  const indicator = raw()
  const copies = packages.map((p) => p.findData(indicator))
  if (copies.some((offset) => offset < 0)) throw Error('Missing Game Sharing battery art')
  add(
    executable,
    'Graphics',
    {
      name: 'Battery indicators',
      category: 'Executable',
      finding: 'Embedded graphics',
      format: 'RGBA8888',
      width: 32,
      height: 72,
      size: indicator.length,
      inner,
      source: 'BOOT.BIN · .data',
      keywords: 'battery status charge full empty power',
      regions: {
        font: false,
        count: 4,
        boxes: [0, 1, 2, 3].map((i) => ({ u: 0, v: i / 4, w: 1, h: 1 / 4 })),
      },
      note:
        'Four charge states recovered from a tiled image inside the PSP executable.' +
        (copies.length
          ? ' Matching images in the three decoded Game Sharing files at ' + copies.map(hex).join(', ') + '.'
          : ''),
    },
    { image: () => batteryImage(raw()), raw },
  )

  const config = [...files.values()]
    .filter((f) => /\.(cfg|txt|xml)$/i.test(f.name))
    .map((f) => f.read().toString('latin1'))
    .join('\n')
    .toLowerCase()
  const labels = []
  for (const f of main) {
    const rows = records(f)
    const linked = new Set(rows.flatMap((r) => r.links?.map((l) => l.id) || []))
    for (const r of rows.filter((r) => r.type.endsWith('Descriptor'))) {
      const key = r.name.toLowerCase()
      const source = r.refs?.map((id) => rows[id]).find((x) => x.type === 'XPaperClipLibrary')?.name
      const status = boot.includes(key)
        ? 'Executable'
        : config.includes(key)
          ? 'Configuration'
          : 'No literal match'
      labels.push({
        name: r.name,
        file: basename(f.name),
        id: r.id,
        source,
        status,
        linked: linked.has(r.id),
      })
      if (source)
        for (const a of list.filter((x) => x.group === 'Clips' && x.path === f.name && x.source === source))
          a.keywords = [a.keywords, r.name].filter(Boolean).join(' ')
    }
  }
  const absent = labels.filter((l) => l.status === 'No literal match')
  const lines = labels
    .sort((a, b) => a.status.localeCompare(b.status))
    .map(
      (x) =>
        x.status +
        ' · ' +
        x.file +
        ' #' +
        x.id +
        ' · ' +
        x.name +
        (x.source ? ' → ' + x.source : '') +
        (x.linked ? '' : ' · No graph link'),
    )
  add(
    executable,
    'Data',
    {
      name: 'Bundle name cross-check',
      category: 'Reference report',
      format: 'Analysis',
      finding: 'Reference gaps',
      source: 'BOOT.BIN + configuration + bundle descriptors',
      keywords: labels.map((x) => x.name).join(' '),
      note:
        labels.length +
        ' descriptors, ' +
        labels.filter((l) => l.linked).length +
        ' linked from graph sets. ' +
        absent.length +
        ' names have no literal match in BOOT.BIN, TXT, XML or CFG files. Partial matches and generated names can mislead. Search a descriptor name to find related clips.',
    },
    { text: () => lines.reverse().join('\n') },
  )
}
