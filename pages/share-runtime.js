// Only the two WASI calls needed by libc and the reader's initialization.
// The module has no file, console, or network imports.
export function createDecoder(module) {
  const { exports: reader } = new WebAssembly.Instance(module, {
    wasi_snapshot_preview1: {
      clock_time_get(clock, _precision, address) {
        if (clock !== 0 && clock !== 1) return 28 // EINVAL
        const ms = clock === 0 ? Date.now() : performance.now()
        new DataView(reader.memory.buffer).setBigUint64(address, BigInt(Math.floor(ms)) * 1000000n, true)
        return 0
      },
      random_get(address, length) {
        const bytes = new Uint8Array(reader.memory.buffer, address, length)
        for (let i = 0; i < length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536))
        return 0
      },
    },
  })
  reader._initialize()
  return (payload) => {
    if (payload.length < 336 || payload.length >= 8000000) throw Error('Invalid shared payload size')
    new Uint8Array(reader.memory.buffer, reader.input(), payload.length).set(payload)
    const length = reader.decode(payload.length)
    if (!length) throw Error('Could not decode the Game Sharing payload')
    // Copy before the next decode reuses the output buffer.
    return Buffer.from(new Uint8Array(reader.memory.buffer, reader.output(), length))
  }
}
