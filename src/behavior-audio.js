// Lazily decode only the bank entries actually heard in this run.
export function behaviorAudio(sounds, onError) {
  const ctx = new AudioContext()
  const buffers = new Map(),
    voices = new Set()
  const volume = ctx.createGain()
  volume.gain.value = 0.35
  volume.connect(ctx.destination)
  let generation = 0
  function stop() {
    generation++
    for (const source of voices) source.stop()
    voices.clear()
  }
  async function play(index) {
    const current = generation
    try {
      if (!buffers.has(index)) {
        const load = fetch(sounds[index])
          .then((r) => r.arrayBuffer())
          .then((b) => ctx.decodeAudioData(b))
        buffers.set(index, load)
      }
      const buffer = await buffers.get(index)
      if (current !== generation || voices.size >= 8) return
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(volume)
      voices.add(source)
      source.onended = () => voices.delete(source)
      source.start()
    } catch {
      if (current === generation) onError()
    }
  }
  return {
    play,
    stop,
    close() {
      stop()
      ctx.close()
    },
  }
}
