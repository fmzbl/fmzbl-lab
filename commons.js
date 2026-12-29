(() => {
  // Load the interface-sound module once (the same cues as Cedron Lab).
  if (!document.querySelector('script[data-sound]')) {
    const sound = document.createElement('script')
    sound.src = new URL('assets/sound.js', document.currentScript.src).href
    sound.defer = true
    sound.dataset.sound = ''
    document.head.append(sound)
  }
  const cue = name => window.cedronSound?.play(name)
  const page = location.pathname.split('/').pop() || 'index.html'
  // The same landmarks and link order apply to tools, guides and generated docs.
  const header = document.querySelector('body > header')
  // App pages marked data-app get a full screen control; plain page headers
  // (reparto, equilibrium) keep their own markup but still load commons.js
  // for the footer when they ask for it.
  const products = [
    ['cedron-lab.html','Cedron Lab','Desktop and terminal workspace','cedron-lab'],
    ['script.html','Cedron','Language and runtime','cedron'],
    ['lite.html','Cedron Lab Lite','Browser workspace','cedron-lite'],
    ['plugins.html','Cedron Plugins','Project tools and rules','cedron-plugins']
  ]
  const navLink = (href,label,active=page===href) =>
    `<a href="${href}"${active?' aria-current="page"':''}>${label}</a>`
  if (header) {
    const browse = header.querySelector('.menu')
    header.className = 'lab-shell'
    header.innerHTML = `<div class="lab-inner">
      <a class="lab-wordmark" href="./"><img src="assets/mark.svg" width="38" height="38" alt="">FMZBL Lab</a>
      <nav id="lab-nav" aria-label="Main">
        <details class="lab-products">
          <summary>Products <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></summary>
          <div>${products.map(([href,label,note,icon])=>navLink(href,`<img src="assets/${icon}.svg" width="37" height="37" alt=""><span>${label}<small>${note}</small></span>`)).join('')}
          ${navLink('platform.html','All tools and integrations →')}</div>
        </details>
        ${navLink('playgrounds.html','Playgrounds')}
        ${navLink('wiki.html','Wiki',page.startsWith('wiki'))}
        ${navLink('about.html','About')}
        <a class="lab-mobile-download" href="versions.html">Downloads</a>
      </nav>
      <div class="lab-actions">
        <button class="finder" type="button" aria-label="Search the lab"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>Search</span><kbd>/</kbd></button>
        <a class="lab-download" href="versions.html">Downloads <span aria-hidden="true">↓</span></a>
        <button class="lab-toggle" type="button" aria-label="Menu" aria-expanded="false" aria-controls="lab-nav"><span></span><span></span></button>
      </div></div>`
    // App pages (marked data-app) offer full screen in their own bar, next to
    // the search field, and open a chrome-free view of the app itself.
    if (document.body.hasAttribute('data-app')) {
      const full = document.createElement('button')
      full.id = 'fullscreen'
      full.className = 'lab-full'
      full.type = 'button'
      full.title = 'Show this app in full screen on its own page'
      full.textContent = 'Full screen'
      header.querySelector('.lab-actions').prepend(full)
    }
    const toggle=header.querySelector('.lab-toggle'), menu=header.querySelector('nav'), dropdown=menu.querySelector('details')
    if (browse) {
      header.querySelector('.lab-actions').prepend(browse)
      browse.addEventListener('click',()=>closeNav())
    }
    function closeNav() {
      dropdown.open=false
      toggle.setAttribute('aria-expanded','false')
      menu.classList.remove('lab-open')
    }
    toggle.onclick=()=>{
      if (menu.classList.contains('lab-open')) return closeNav()
      if (browse?.getAttribute('aria-expanded')==='true') browse.click()
      menu.classList.add('lab-open')
      toggle.setAttribute('aria-expanded','true')
    }
    document.addEventListener('click',e=>{
      if(!header.contains(e.target)||e.target.closest('a,.finder'))closeNav()
    })
    header.addEventListener('focusout',e=>{if(e.relatedTarget&&!header.contains(e.relatedTarget))closeNav()})
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape' && (dropdown.open||menu.classList.contains('lab-open'))) {
        const mobile=menu.classList.contains('lab-open')
        closeNav()
        ;(mobile?toggle:dropdown.querySelector('summary')).focus()
      }
    })
    matchMedia('(max-width: 900px)').addEventListener('change',closeNav)
  }
  const foot = document.querySelector('body > footer') || document.body.appendChild(document.createElement('footer'))
  foot.className='lab-end'
  foot.innerHTML=`<div>
    <div><a class="lab-wordmark" href="./"><img src="assets/mark-white.svg" width="38" height="38" alt="">FMZBL Lab</a><p>Montevideo, Uruguay</p><a href="mailto:hello@fmzbl.com">hello@fmzbl.com</a></div>
    <div><strong>Products</strong>${products.map(([href,label])=>navLink(href,label)).join('')}<a href="versions.html">Downloads</a></div>
    <div><strong>Resources</strong><a href="wiki-library.html">Documentation index</a><a href="wiki-script-spec.html">Language specification</a><a href="playgrounds.html">Playgrounds</a><a href="plugins.html">Plugins</a><a href="handbook.html">Command handbook</a></div>
    <div><strong>Lab</strong><a href="about.html">About us</a><a href="platform.html">Site map</a><a href="https://github.com/fmzbl-studio" target="_blank" rel="noopener">GitHub <i class="lab-diagonal" aria-hidden="true"></i></a><a href="about.html#contact">Contact</a><button type="button" class="lab-sound-toggle" aria-pressed="true">Sounds on</button></div>
  </div>`
  document.dispatchEvent(new Event('fmzbl:chrome'))
  const dialog = document.createElement('dialog')
  dialog.className = 'lab-finder'
  dialog.setAttribute('aria-label','Search the lab')
  dialog.innerHTML = '<div><input type="search" placeholder="Search projects, examples and commands" aria-label="Search the lab" autocomplete="off"><button type="button" aria-label="Close search">Esc</button></div><div class="lab-hits" aria-live="polite"></div>'
  document.body.append(dialog)
  const input = dialog.querySelector('input'), results = dialog.querySelector('.lab-hits')
  const top = [
    ["/folio/","Folio","Write a manuscript and plan editorial work"],
    ...products.map(([href,label,note])=>[href,label,note]),
    ['playgrounds.html','Playgrounds','Run scripts, inspect workflows or preview an app'],
    ['pantry.html','Pantry','Split a delivery across food pantries with Orbit'],
    ['wiki.html','Wiki','Guides, language specification and API reference'],
    ['wiki-script-spec.html','Language specification','Grammar, symbolic state and evaluation'],
    ['wiki-script-reference-complete.html','Complete language reference','Cedron syntax, modules and APIs'],
    ['wiki-library.html','Documentation index','Cedron Lab, Cedron and plugin manuals'],
    ['orbit.html','Orbit','The symbolic operator: solve, invert, differentiate, discover, witness'],
    ['wiki-orbit.html','Orbit guide','Symbolic expressions, constraints, operators and discovery'],
    ['about.html','About FMZBL Lab','Software and AI lab in Montevideo, Uruguay'],
    ['script.html#orbit','Symbolic programming','Orbit examples and standard library'],
    ['platform.html','Platform map','Product documentation, tools and integrations'],
    ['wiki-recipes.html','Code examples','Short Cedron Lab and Cedron references'],
    ['agent.html','Cedron Lab Lite workspace','Browser agent workspace for files, scripts and visual apps'],
    ['wiki-review-route.html#make-it-yours','Plugin builder','Customize a review rule and export my-review.cedr'],
    ['cedron-start.html','Cedron Lab guide','First project and agent review'],
    ['cedron.html#play','Cedron playground','Editable Orbit, workflow and visual app examples'],
    ['wiki-catalog.html','Plugin library','30 examples with source'],
    ['inspect.html','Plugin inspector','Review a file on your computer'],
    ['proofs.html','Proof receipts','Verify outputs'],
    ['versions.html','Downloads','Platforms and releases'],
    ['handbook.html','Command handbook','Troubleshooting and installation']
  ]
  let corpus, load
  async function search() {
    const query=input.value.trim().toLowerCase()
    if (!query) {results.replaceChildren(...top.slice(0,7).map(args=>link(...args)));return}
    if (!corpus) {
      load ||= fetch('wiki-index.json').then(r=>r.json())
      try {corpus=await load} catch {load=null;results.textContent='Could not load the index. Try again.';return}
    }
    if (query!==input.value.trim().toLowerCase()) return
    const matches=[]
    for(const [url,title,desc,body=''] of [...top,...corpus]) {
      const heading=title.toLowerCase()
      const text=(heading+' '+desc+' '+body).toLowerCase()
      const words=query.split(/\s+/)
      if(!words.every(w=>text.includes(w)))continue
      matches.push({url,title,desc,score:(heading===query?100:heading.includes(query)?30:0)+words.filter(w=>heading.includes(w)).length*8+Number(text.includes(query))})
    }
    results.replaceChildren(...matches.sort((a,b)=>b.score-a.score).slice(0,20).map(m=>link(m.url,m.title,m.desc)))
    if (!matches.length) results.textContent='No matches. Try a command, filename or shorter phrase.'
    results.scrollTop=0
  }
  function show() {
    cue('palette_open')
    dialog.showModal()
    input.focus()
    input.select()
    search()
  }
  dialog.querySelector('button').onclick=()=>{cue('palette_close');dialog.close()}
  dialog.addEventListener('close', () => cue('palette_close'))
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  input.oninput=search
  results.addEventListener('click',e=>{if(e.target.closest('a'))dialog.close()})
  dialog.onkeydown=e=>{
    if(e.key==='Enter'&& e.target===input) {e.preventDefault();results.querySelector('a')?.click()}
    if(e.key==='ArrowDown'||e.key==='ArrowUp') {
      e.preventDefault()
      if(e.key==='ArrowUp')(e.target===input?input:e.target.previousElementSibling||input).focus()
      else (e.target===input?results.firstElementChild:e.target.nextElementSibling)?.focus()
    }
  }
  document.addEventListener('click', e => {
    const link = e.target.closest && e.target.closest('a[href]')
    if (!link || link.host !== location.host || link.getAttribute('href').startsWith('#')) return
    cue('nav')
  })
  const finder=document.querySelector('.finder')
  if(finder) finder.onclick=show
  document.addEventListener('keydown',e=>{
    if(dialog.open || e.target.matches('textarea, input, select, [contenteditable]'))return
    if(((e.ctrlKey||e.metaKey) && e.key==='k') || (e.key==='/' && !document.querySelector('.wiki'))) {
      e.preventDefault()
      show()
    }
  })
})()
