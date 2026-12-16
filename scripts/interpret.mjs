// Feed the update routine a reproducible sequence of integer timestamps.
// Only the two script/config files and original clip metadata are inputs.
import { catalog } from '../server/catalog.js'
import { UtilityInterpreter } from '../shared/utility.js'

const [name = 'builder', length = '20000', rate = '60'] = process.argv.slice(2)
const ms = Number(length),
  hz = Number(rate)
const { list } = catalog('game/Lemmings.ISO')
const programs = list.flatMap((a) => a.programs ?? [])
const program = programs.find(
  (p) => p.skill.toLowerCase() + (p.version === 'Release' ? '' : '-' + p.version.slice(-1)) === name,
)
if (
  !program ||
  !Number.isSafeInteger(ms) ||
  ms < 0 ||
  ms > 60000 ||
  !Number.isSafeInteger(hz) ||
  hz < 1 ||
  hz > 1000
) {
  console.error(
    'Usage: npm run --silent interpret -- builder|builder-1|builder-2|basher|miner|digger [0–60000 ms] [1–1000 Hz]',
  )
  process.exitCode = 1
} else {
  const clip = list.find((a) => a.group === 'Clips' && a.name === 'Lemming · ' + program.anim)
  const vm = new UtilityInterpreter(program, { frames: clip?.frames, fps: clip?.fps })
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
    JSON.stringify({ name, ms, hz, speed: program.speed, thresholds: vm.thresholds, state }, null, 2),
  )
}
