import React, { useRef, useState } from 'react'
import { Disc3, Download, FolderOpen, LoaderCircle, ShieldCheck, ArrowUpRight } from 'lucide-react'
import { Banner, Logo } from '../src/art'
import readerSource from '../.local/share-reader-source.tar.gz?url'
import './open.css'

const repo = 'https://github.com/VorticonCmdr/re-psp-lemmings'
const base = new URL(import.meta.env.BASE_URL, location.origin).href
async function connect() {
  if (!navigator.serviceWorker || !window.OffscreenCanvas)
    throw Error('Use a modern browser with service workers enabled over HTTPS or localhost.')
  const sw = navigator.serviceWorker
  const script = base + 'disc-sw.js'
  await sw.register(script, { scope: base })
  await sw.ready
  if (sw.controller?.scriptURL !== script)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        sw.removeEventListener('controllerchange', ready)
        reject(Error('Could not start the disc reader. Reload and retry.'))
      }, 10000)
      function ready() {
        if (sw.controller?.scriptURL !== script) return
        clearTimeout(timer)
        sw.removeEventListener('controllerchange', ready)
        resolve()
      }
      sw.addEventListener('controllerchange', ready)
      ready()
    })
}
async function load(file) {
  await connect()
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  const result = await new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data))
    worker.onerror = (e) => reject(Error(e.message || 'Disc reader unavailable.'))
    worker.postMessage({ file })
  }).catch((error) => {
    worker.terminate()
    throw error
  })
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.source === navigator.serviceWorker.controller && e.data?.disc && e.ports.length === 1)
      worker.postMessage(e.data, [e.ports[0]])
  })
  // Download navigations can lack a client ID. Fetch from this tab first.
  document.addEventListener('click', async (e) => {
    const a = e.target.closest('a[download]')
    if (!a?.href.startsWith(base + '__disc/')) return
    e.preventDefault()
    const res = await fetch(a.href)
    if (!res.ok) return alert('Could not decode this asset.')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await res.blob())
    link.download = a.download || res.headers.get('Content-Disposition')?.split('"')[1] || 'asset.bin'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  })
  return result
}
export default function Open({ ready }) {
  const input = useRef()
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [drag, setDrag] = useState(false)
  async function choose(file) {
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      if (file.size < 34816 || file.size > 2 ** 31) throw Error('Choose an uncompressed PSP ISO file.')
      ready(await load(file))
    } catch (e) {
      setError('Could not open this file. ' + e.message)
      setBusy(false)
    }
  }
  return (
    <div className="discOpen">
      <header>
        <div className="wrap">
          <div className="brand">
            <Logo />
            Asset Explorer
          </div>
          <a href={repo}>
            GitHub <ArrowUpRight />
          </a>
        </div>
      </header>
      <main className="wrap">
        <Banner info={{ year: 2006, serial: 'UCES-00109' }} />
        <section
          className={drag ? 'discPicker over' : 'discPicker'}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            choose(e.dataTransfer.files[0])
          }}
        >
          <Disc3 />
          <h2>{busy ? 'Reading the disc…' : 'Open your Lemmings ISO'}</h2>
          <p>
            {busy
              ? 'Indexing the levels, artwork, animations and audio on this device.'
              : 'Drop the European PSP disc image here to explore 156 levels, inspect the original assets and run the simulation lab.'}
          </p>
          <input
            type="file"
            accept=".iso"
            hidden
            ref={input}
            onChange={(e) => {
              choose(e.target.files[0])
              e.target.value = ''
            }}
          />
          <button disabled={busy} onClick={() => input.current.click()}>
            {busy ? <LoaderCircle /> : <FolderOpen />}
            {busy ? 'Indexing…' : 'Choose ISO'}
          </button>
          {error && <p role="alert">{error}</p>}
          <small>
            <ShieldCheck />
            Your ISO stays on this device. Nothing is uploaded.
          </small>
        </section>
        <div className="discLinks">
          <a href={repo + '#run'}>
            Local setup <ArrowUpRight />
          </a>
          <a href={repo + '/blob/main/LAB.md'}>
            Lab guide <ArrowUpRight />
          </a>
          <a href={repo + '/blob/main/AUDIT.md'}>
            Disc research <ArrowUpRight />
          </a>
          <a href={readerSource} download="share-reader-source.tar.gz">
            Game Sharing reader source (GPL) <Download />
          </a>
        </div>
      </main>
    </div>
  )
}
