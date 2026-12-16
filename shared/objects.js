// BOOT.BIN code-relative 0x271538, indexed by trap type minus two.
// Entries 13 and 14 have empty names and level-space corner pairs.
const traps = [
  'Noose',
  'Shocker',
  'Chopper',
  'Weight',
  'Mincer',
  'Coalpit',
  'Zapper',
  'Rock',
  'Spikes',
  'Flamejet',
  'Press',
  null,
  null,
  'Spikes',
  'Flamejet',
]

const unit = 0.0489
// Estimated projection from the clip coordinate scale and the object scale
// vectors initialized at 0x25908. Native exit scale differs from traps.
export const clipScale = (kind) => (kind === 'ExitPoint' ? 1.3 : 1.61) / (128 * unit)

// BOOT.BIN 0x24ef8–0x25758 initializes world-space interaction boxes.
// Convert the horizontal and vertical extents back to PAW pixels (Y down).
function boundsFor(id, x, y) {
  const [left, bottom, right, top] = {
    1: [-0.1, -0.33, 0.1, 1.5],
    6: [-1.8, -1, 1.8, 0.5],
    7: [-2.5, -0.7, 2.5, 0.5],
    10: [-1, -0.5, -0.1, 1.8],
    15: [0.1, -0.5, 1, 1.8],
    11: [0, -1.5, 0, 0.5],
    16: [0, -1.5, 0, 0.5],
    12: [-0.2, -0.5, 0, 0.3],
  }[id] ?? [-0.2, -0.5, 0, 0.5]
  return [x + left / unit, y - top / unit, x + right / unit, y - bottom / unit]
}

export function objectsFor(level) {
  return level.points.map(([kind, value]) => {
    const numbers = value.match(/-?\d+(?:\.\d+)?/g).map(Number)
    const type = kind === 'Trap' ? numbers.shift() : null
    const [x, y, z, end] = numbers
    const trap = traps[type - 2]
    const clip =
      kind === 'EntrancePoint'
        ? 'Entrance ' + level.theme + ' · Open'
        : kind === 'ExitPoint'
          ? 'Exit ' + level.theme + ' · Idle'
          : trap
            ? 'Trap ' + trap + ' · ' + (type === 6 ? 'Idle1' : 'Idle')
            : null
    const id = kind === 'ExitPoint' ? 1 : type
    const name = kind === 'Trap' ? (trap ?? 'Liquid') + ' ' + type : id === 1 ? 'Exit' : 'Entrance'
    const bounds = clip ? (id ? boundsFor(id, x, y) : null) : [x, y, z, end]
    return { kind, type, name, x, y, clip, bounds, ...(clip ? { z, flip: type === 15 || type === 16 } : {}) }
  })
}
