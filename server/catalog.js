import { basename, extname } from 'node:path'
import { openDisc } from './disc.js'
import { archive, cursor, textures, textureImage, levelImage, miniature, meshes, meshView } from './images.js'
import { recordIndex } from './records.js'
import { discover } from './finds.js'
import { behavior } from './behavior.js'
import { worlds } from './worlds.js'
import { clips } from './clips.js'
import { sounds, effect, transcode } from './media.js'

const title = (s) =>
  s
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/\b[a-z]/g, (s) => s.toUpperCase())
const stem = (f) => basename(f.name, extname(f.name))
const extension = (f) => extname(f.name).slice(1).toUpperCase()
const ranks = { fun: 'Fun', tri: 'Tricky', tax: 'Taxing', may: 'Mayhem', team: 'Team 17' }
function language(f) {
  const { strings, chunks } = archive(f.read())
  return chunks.slice(0, -1).map((b) => {
    const r = cursor(b, 7),
      value = strings[r.next()],
      key = strings[r.next()]
    return [key, value]
  })
}
function metadata(f) {
  const b = f.read()
  if (extension(f) === 'SFO') {
    const s = []
    for (let p = 20; p < 20 + 16 * b.readUInt32LE(16); p += 16) {
      const key = b.readUInt32LE(8) + b.readUInt16LE(p)
      const off = b.readUInt32LE(12) + b.readUInt32LE(p + 12)
      const value = b.subarray(off, off + b.readUInt32LE(p + 4))
      s.push(
        b.toString('utf8', key, b.indexOf(0, key)) +
          ' = ' +
          (b[p + 3] === 4 ? value.readUInt32LE() : value.toString().replaceAll('\0', '')),
      )
    }
    return s.join('\n')
  }
  if (f.name.includes('/Language/'))
    return language(f)
      .map(([k, v]) => k + '\n' + v + '\n')
      .join('\n')
  if (b.toString('ascii', 0, 4) === 'MOIK') {
    const { types, strings } = archive(b)
    const counts = {}
    for (const t of types) counts[t] = (counts[t] || 0) + 1
    return (
      'Object types\n\n' +
      Object.entries(counts)
        .map(([t, n]) => n + '  ' + t)
        .join('\n') +
      '\n\nString table\n\n' +
      strings.map((v, i) => i + '  ' + v).join('\n')
    )
  }
  return b.toString('utf8')
}

export function catalog(path) {
  const { files, info } = openDisc(path)
  const list = [],
    handlers = []
  function add(f, group, details, actions = {}) {
    const id = list.length
    list.push({
      id,
      group,
      name: stem(f),
      path: f.name,
      size: f.size,
      format: extension(f),
      offset: f.offset,
      packed: f.packed,
      ...details,
    })
    handlers.push({ raw: f.read, ...actions })
    return list[id]
  }
  const all = [...files.values()]
  const text = files.get('Common/AllLevels.txt').read().toString('latin1')
  const labels = Object.fromEntries(
    language(files.get('PSP/Language/English.xom')).map(([k, v]) => [k.toLowerCase(), v]),
  )
  const levels = text.split(/(?=^Level\s*=)/im)
  for (const body of levels) {
    const entries = [...body.matchAll(/^\s*(\w+)\s*=\s*([^\r\n]+)/gm)].map((m) => [m[1], m[2].trim()])
    const data = Object.fromEntries(entries)
    const code = data.Level.toLowerCase()
    const f = files.get('PSP_GAME/USRDIR/Data/PSP/Levels/' + code + '.paw')
    const small = files.get('Common/' + code + '.ste')
    const width = small.read().readUInt32LE(16)
    const rank = ranks[code.slice(0, -3)],
      number = Number(code.slice(-3))
    const theme = title(data.Background.split('_').at(-1))
    add(
      f,
      'Levels',
      {
        name: labels['text.' + code],
        rank,
        number,
        theme,
        code,
        time: +data.TimeLimit,
        total: +data.NumberOfLemmings,
        save: +data.MinNumberOfLemmingsToSave,
        data,
        // A few lines omit the comma after the type. Some levels have
        // several overlapping regions, so keep their original order.
        materials: entries
          .filter(([k]) => k === 'Indestructible')
          .map(([, v]) => v.match(/-?\d+(?:\.\d+)?/g).map(Number)),
        points: entries.filter(([key]) => ['Trap', 'EntrancePoint', 'ExitPoint'].includes(key)),
        width,
        height: 512,
      },
      {
        image: () => levelImage(f.read(), width),
        text: () => body.trim(),
        mini: () => miniature(small.read()).flip(),
      },
    )
  }
  const template = files.get('PSP_GAME/SND0.AT3').read()
  for (const f of all) {
    const ext = extension(f)
    if (ext === 'PAW' && ['team040', 'EditPatches'].includes(stem(f))) {
      add(
        f,
        'Graphics',
        {
          name: stem(f) === 'team040' ? 'Team 040 · Unlisted terrain' : 'Editor terrain',
          category: 'Terrain',
        },
        { image: () => levelImage(f.read()) },
      )
    }
    if (ext === 'PNG') {
      const b = f.read()
      add(
        f,
        'Graphics',
        { name: stem(f), category: 'Interface', width: b.readUInt32BE(16), height: b.readUInt32BE(20) },
        { png: f.read },
      )
    }
    if (ext === 'BDL') {
      const pack = stem(f)
      for (const t of textures(f)) {
        const name = t.source
          .split('\\')
          .pop()
          .replace(/\.tga$/i, '')
          .replace('PaperAnimTexPage', 'Animation sheet')
          .replace(/^maya:/, '')
          .replace('/-1', '')
        add(
          f,
          'Graphics',
          {
            name: title(name) + ' · ' + t.id,
            category: pack,
            width: t.w,
            height: t.h,
            source: t.source,
            size: t.raw.length,
            recordId: t.id,
            format: 'XImage',
            palette: true,
          },
          {
            image: () => textureImage(t, true).flip(),
            raw: () => t.raw,
            palette: () => t.palette.toString('hex'),
          },
        )
      }
      for (const { raw, texture, source, clip, nodes, tiles, fps } of clips(f)) {
        const sheet = list.find((x) => x.path === f.name && x.name.endsWith(' · ' + texture))
        const subject = title(basename(source, '.xom').replace(/lemming2d/i, 'Lemming'))
        add(
          f,
          'Clips',
          {
            name: subject + ' · ' + clip.name,
            category: pack,
            source,
            frames: clip.frames,
            fps,
            size: raw.length,
            format: 'XPaperClip',
            sheet: sheet.id,
          },
          { motion: () => JSON.stringify({ clip, nodes, tiles }), raw: () => raw },
        )
      }
      for (const m of meshes(f)) {
        const { details, mesh } = meshView(
          m,
          list.find((a) => a.path === f.name && a.recordId === m.material.texture),
        )
        add(
          f,
          'Models',
          {
            ...details,
            name: pack + ' · ' + m.id,
            category: pack,
            recordId: m.id,
            format: 'XInterleavedGeoSet',
            size: m.raw.length,
            vertices: m.vertices.length,
            faces: m.triangles.length,
          },
          { mesh, raw: () => m.raw },
        )
      }
    }
    if (ext === 'AT3') {
      const b = f.read()
      const name = stem(f) === 'SND0' ? 'PSP menu' : title(stem(f).replace('oldtune', 'Old Tune'))
      add(
        f,
        'Music',
        {
          name,
          time: b.readUInt32LE(b.indexOf('fact') + 8) / 44100,
          category: b[20] === 112 ? 'ATRAC3' : 'ATRAC3+',
        },
        { audio: () => transcode(f.read(), 'music') },
      )
    }
    if (ext === 'SBR') {
      for (const s of sounds(files.get('PSP/Audio/SFX.sbk'))) {
        const raw = () => f.read().subarray(s.offset, s.offset + s.size)
        add(
          f,
          'Sounds',
          {
            name: s.name,
            size: s.size,
            format: 'ADPCM',
            time: ((s.size / 16) * 28) / s.rate,
            rate: s.rate,
            bankOffset: s.offset,
          },
          { audio: () => effect(raw(), s.rate), raw },
        )
      }
    }
    if (ext === 'PMF') {
      const b = f.read()
      const time = (b.readUInt32BE(92) - b.readUInt32BE(86)) / 90000
      add(
        f,
        'Movies',
        { name: title(stem(f)), time, category: b[83] === 78 ? 'With audio' : 'Silent' },
        {
          movie: () => transcode(f.read(), 'movie', template),
          poster: () => transcode(f.read(), 'poster', template, Math.min(time * 0.45, 6)),
        },
      )
    }
    if (['XML', 'CFG', 'TXT', 'SFO', 'XOM', 'BDL', 'SBK'].includes(ext)) {
      const category = f.name.includes('Language/') ? 'Languages' : ext === 'BDL' ? 'Bundles' : 'Other'
      const previews = Object.fromEntries(
        list.filter((x) => x.recordId && x.path === f.name).map((x) => [x.recordId, x.id]),
      )
      const graphs =
        ext === 'BDL'
          ? worlds(f, (id) =>
              list.find((a) => a.path === f.name && a.recordId === id && a.group === 'Models'),
            )
          : []
      const indexed = ['XOM', 'BDL', 'SBK'].includes(ext)
      add(
        f,
        'Data',
        {
          name: basename(f.name),
          category,
          indexed,
          previews,
          worlds: graphs.map(({ name, source, descriptor }) => ({ name, source, descriptor })),
        },
        {
          world: (index) => JSON.stringify(graphs[index]),
          text: () => metadata(f),
          ...(indexed ? recordIndex([f]) : {}),
        },
      )
    }
  }
  for (const f of all) {
    const related = list.find((a) => a.path === f.name && a.size === f.size)
    add(
      f,
      'Files',
      { name: basename(f.name), category: f.packed != null ? 'data.zip' : 'Disc', related: related?.id },
      {
        hex: (start = 0) => hex(f.read(), start),
        ...(extension(f) === 'STE' ? { image: () => miniature(f.read()).flip() } : {}),
      },
    )
  }
  discover({ files, info, list, add, language, metadata })
  const config = list.find((a) => a.group === 'Data' && a.path === 'Common/commondata.txt')
  handlers[config.id].behavior = async () => JSON.stringify(await behavior(files, list, handlers))
  return { info, list, handlers }
}
function hex(bytes, start) {
  const lines = []
  for (let i = start; i < Math.min(bytes.length, start + 4096); i += 16) {
    const line = bytes.subarray(i, i + 16)
    lines.push(
      i.toString(16).padStart(8, '0') +
        '  ' +
        [...line]
          .map((b) => b.toString(16).padStart(2, '0'))
          .join(' ')
          .padEnd(48) +
        '  ' +
        line.toString('latin1').replace(/[^ -~]/g, '.'),
    )
  }
  return lines.join('\n')
}
