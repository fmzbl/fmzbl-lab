window.openCedron = (key, title, source, args) => {
  try {
    const ref = 'cedron.link.' + key
    const id = localStorage.getItem(ref) || crypto.randomUUID()
    localStorage.setItem('cedron.app.' + id, JSON.stringify({title,source,args}))
    localStorage.setItem(ref,id)
    window.open("/run/#" + id, "_blank", "noopener")
  } catch { alert('Enable browser storage to save a local app link.') }
}
document.addEventListener('DOMContentLoaded', () => {
  const full = document.querySelector('#fullscreen')
  if (!full) return
  function label() {
    full.textContent = document.fullscreenElement || document.body.classList.contains('focus') ? 'Exit full screen' : 'Full screen'
  }
  full.onclick = async () => {
    if (document.fullscreenElement) return document.exitFullscreen()
    try { await document.documentElement.requestFullscreen() }
    catch { document.body.classList.toggle('focus'); label() }
  }
  document.onfullscreenchange = label
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { document.body.classList.remove('focus'); label() }
  })
  const copy = document.querySelector('#copy')
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      copy.textContent = 'Copied · local link'
      setTimeout(() => copy.textContent = 'Copy link',2000)
    } catch { prompt('Local bookmark',location.href) }
  }
})
