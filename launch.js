// Launch helpers shared by every app page on the site.
window.openCedron = (key, title, source, args) => {
  try {
    const ref = 'cedron.link.' + key
    const id = localStorage.getItem(ref) || crypto.randomUUID()
    localStorage.setItem('cedron.app.' + id, JSON.stringify({title,source,args}))
    localStorage.setItem(ref,id)
    window.open("/run/#" + id, "_blank", "noopener")
  } catch { alert('Enable browser storage to save a local app link.') }
}
// Every app page can be shown full screen. With ?full=1 the page enters a
// chrome-free focus layout even before the browser grants full screen.
document.addEventListener('DOMContentLoaded', () => {
  const full = document.querySelector('#fullscreen')
  const params = new URLSearchParams(location.search)
  function active() { return !!document.fullscreenElement || document.body.classList.contains('focus') }
  function label() {
    if (full) full.textContent = active() ? 'Exit full screen' : 'Full screen'
    document.body.classList.toggle('is-focused', active())
  }
  async function enter() {
    if (document.documentElement.requestFullscreen) {
      try { await document.documentElement.requestFullscreen(); return true } catch { /* fall through to focus layout */ }
    }
    document.body.classList.add('focus')
    return true
  }
  async function exit() {
    if (document.fullscreenElement) { try { await document.exitFullscreen() } catch {} }
    document.body.classList.remove('focus')
  }
  window.toggleFullscreen = () => active() ? exit() : enter()
  if (full) full.onclick = window.toggleFullscreen
  document.onfullscreenchange = label
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { document.body.classList.remove('focus'); label() } })
  if (params.get('full') === '1') { enter().then(label) }
  label()
  const copy = document.querySelector('#copy')
  if (copy) copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      copy.textContent = 'Copied · local link'
      setTimeout(() => copy.textContent = 'Copy link',2000)
    } catch { prompt('Local bookmark',location.href) }
  }
})
