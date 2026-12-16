// Feed the update routine a reproducible sequence of integer timestamps.
import { decodeTerrain, surface } from '../shared/terrain.js'
import { catalog } from '../server/catalog.js'
import { UtilityInterpreter } from '../shared/utility.js'

const [name = 'builder', length = '20000', rate = '60', code, x, y, facing = 'right'] = process.argv.slice(2)
const ms = Number(length),
  hz = Number(rate)
const { list, handlers } = catalog('game/Lemmings.ISO')
const level = code && list.find((a) => a.code === code)
const programs = list.flatMap((a) => a.programs ?? [])
const program = programs.find(
  (p) => p.skill.toLowerCase() + (p.version === 'Release' ? '' : '-' + p.version.slice(-1)) === name,
)
if (
  !program ||
  (code && !level) ||
  (x !== undefined && (!level || !Number.isInteger(+x) || !Number.isInteger(+y))) ||
  !['left', 'right'].includes(facing) ||
  !Number.isSafeInteger(ms) ||
  ms < 0 ||
  ms > 60000 ||
  !Number.isSafeInteger(hz) ||
  hz < 1 ||
  hz > 1000
) {
  console.error(
    'Usage: npm run --silent interpret -- builder|builder-1|builder-2|basher|miner|digger [0–60000 ms] [1–1000 Hz] [level] [X Y] [left|right]',
  )
  process.exitCode = 1
} else {
  const clip = list.find((a) => a.group === 'Clips' && a.name === 'Lemming · ' + program.anim)
  const map = level ? decodeTerrain(handlers[level.id].raw(), level) : null
  const start = map ? (x === undefined ? surface(map, ...map.entrances[0], true) : [+x, +y]) : null
  const vm = new UtilityInterpreter(program, { map, start, facing, frames: clip?.frames, fps: clip?.fps })
  const state = vm.state
  for (let i = 0; !state.halted; i++) {
    const now = Math.floor((i * 1000) / hz)
    if (now > ms) break
    const first = state.trace.length
    vm.update(now)
    for (let j = first; j < state.trace.length; j++) state.trace[j].ms = now
    if (vm.duration === null && state.index === program.events.length - 1) break
  }
  console.log(
    JSON.stringify({ name, ms, hz, facing, speed: program.speed, thresholds: vm.thresholds, state }, null, 2),
  )
}
