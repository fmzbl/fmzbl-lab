// Interface sounds for the FMZBL Lab site: the same cues as Cedron Lab,
// cut from the Cedron theme. Quiet by default, off switch persisted, and
// nothing is loaded until the visitor interacts with the page.
(() => {
  const KEY = 'fmzbl.sound'
  const VOLUME = 0.45
  const CUES = [
    'hover', 'nav', 'select', 'send', 'palette_open', 'palette_close',
    'panel_open', 'panel_close', 'run_start', 'error', 'run_success',
    'plugin_install', 'notify', 'thinking', 'boot', 'ambient'
  ]
  const script = document.currentScript
  const base = new URL('sounds/', script ? script.src : location.href)
  let enabled = true
  try { enabled = localStorage.getItem(KEY) !== 'off' } catch { /* private mode */ }
  const buffers = new Map()
  let context = null
  const loading = new Set()

  function audio() {
    if (context) return context
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    try { context = new AC() } catch { context = null }
    return context
  }

  function unlock() {
    const ctx = audio()
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
  }
  addEventListener('pointerdown', unlock, { passive: true })
  addEventListener('keydown', unlock, { passive: true })

  function buffer(name) {
    return new Promise(resolve => {
      if (buffers.has(name)) return resolve(buffers.get(name))
      if (loading.has(name)) return resolve(null)
      const ctx = audio()
      if (!ctx || !ctx.fetch) {
        // Fallback: plain <audio> element, cached per cue.
        const el = new Audio(base + name + '.wav')
        el.preload = 'auto'
        buffers.set(name, el)
        return resolve(el)
      }
      loading.add(name)
      fetch(base + name + '.wav')
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .then(data => (data ? ctx.decodeAudioData(data) : null))
        .then(buf => { buffers.set(name, buf); resolve(buf) })
        .catch(() => resolve(null))
        .finally(() => loading.delete(name))
    })
  }

  function play(name) {
    if (!enabled || !CUES.includes(name)) return
    const ctx = audio()
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      buffer(name).then(buf => {
        if (!buf || buf instanceof HTMLAudioElement) return
        try {
          const source = ctx.createBufferSource()
          source.buffer = buf
          const gain = ctx.createGain()
          gain.gain.value = VOLUME
          source.connect(gain).connect(ctx.destination)
          source.start()
        } catch { /* a cue must never break the page */ }
      })
      return
    }
    buffer(name).then(el => {
      if (!el || !(el instanceof HTMLAudioElement)) return
      try {
        el.volume = VOLUME
        el.currentTime = 0
        el.play().catch(() => {})
      } catch { /* ignore */ }
    })
  }

  function setEnabled(value) {
    enabled = Boolean(value)
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off') } catch { /* ignore */ }
    document.dispatchEvent(new CustomEvent('fmzbl:sound', { detail: { enabled } }))
  }

  window.cedronSound = { play, setEnabled, get enabled() { return enabled }, CUES }

  // Wire the visitor-facing toggle in the footer (commons.js renders it).
  function wire() {
    const button = document.querySelector('.lab-sound-toggle')
    if (!button || button.dataset.soundWired) return
    button.dataset.soundWired = '1'
    const sync = () => {
      button.textContent = enabled ? 'Sounds on' : 'Sounds off'
      button.setAttribute('aria-pressed', String(enabled))
    }
    sync()
    button.addEventListener('click', () => { setEnabled(!enabled); sync(); if (enabled) play('select') })
    document.addEventListener('fmzbl:sound', sync)
  }
  document.addEventListener('fmzbl:chrome', wire)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire)
  else wire()
  // Commons.js creates the footer synchronously before this deferred script
  // runs; wire once more on the next task in case the order differs.
  setTimeout(wire, 0)
})()
