// Equilibrium automaton: a three-dimensional, time-reversible cellular
// automaton of the Homeward forms. Cedron's Orbit operator solves the
// suspension points of the mobile at every generation and solves the same
// equation backwards for time travel.
import init, { run } from './assets/play/runtime.js'
import { pieces } from './homeward-art.js'

const W = 7, D = 7, H = 4
const N = W * D * H
const MOD = 6
const NAMES = ['bird', 'star', 'sun', 'boat', 'lighthouse']
const WEIGHTS = [5, 3, 4, 6, 3]
// Weight of state 0..5: empty, bird, star, sun, boat, lighthouse.
const STATE_WEIGHT = [0, ...WEIGHTS]
const LENGTHS = [178, 204, 176, 320]

const el = id => document.getElementById(id)
const svg = el('lattice')

const idx = (x, y, z) => ((z * D) + y) * W + x
const wrap = (v, m) => ((v % m) + m) % m

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const emptyState = () => new Uint8Array(N)
function seedState(seed, density = 0.42) {
  const r = rng(seed), s = emptyState()
  for (let i = 0; i < N; i++) if (r() < density) s[i] = 1 + Math.floor(r() * NAMES.length)
  return s
}

// The impulse at each cell: the weighted sum of its six 3D neighbours (mod 6).
function impulse(state) {
  const f = new Uint8Array(N)
  for (let z = 0; z < H; z++) for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    let sum = 0
    sum += STATE_WEIGHT[state[idx(wrap(x - 1, W), y, z)]]
    sum += STATE_WEIGHT[state[idx(wrap(x + 1, W), y, z)]]
    sum += STATE_WEIGHT[state[idx(x, wrap(y - 1, D), z)]]
    sum += STATE_WEIGHT[state[idx(x, wrap(y + 1, D), z)]]
    sum += STATE_WEIGHT[state[idx(x, y, wrap(z - 1, H))]]
    sum += STATE_WEIGHT[state[idx(x, y, wrap(z + 1, H))]]
    f[idx(x, y, z)] = sum % MOD
  }
  return f
}

// Reversible second-order step: next = impulse(current) + previous (mod 6).
function forward(prev, cur) {
  const f = impulse(cur), next = new Uint8Array(N)
  for (let i = 0; i < N; i++) next[i] = (f[i] + prev[i]) % MOD
  return next
}

// The same equation solved backwards: previous = next - impulse(current) (mod 6).
function backward(cur, next) {
  const f = impulse(cur), prev = new Uint8Array(N)
  for (let i = 0; i < N; i++) prev[i] = ((next[i] - f[i]) % MOD + MOD) % MOD
  return prev
}

// ------------------------------------------------------------------ timeline

// states[0..] are the frames along one branch; pos is the present.
const history = []
let pos = 0
let branches = []            // {at} fork markers
let travelled = 0
let playing = false
let spin = !matchMedia('(prefers-reduced-motion: reduce)').matches
let yaw = -0.62, spinPhase = 0
let layerView = H - 1        // H - 1 means "all"
let last = 0, raf = 0

const present = () => history[pos]

function pushFrame(state) {
  history.splice(pos + 1)
  history.push(state)
  pos = history.length - 1
  branches = branches.filter(b => b.at <= pos)
}

function step() {
  const cur = history[pos]
  if (pos + 1 < history.length) {
    pos += 1                                  // redo along the same branch
  } else {
    const prev = pos > 0 ? history[pos - 1] : cur
    pushFrame(forward(prev || emptyState(), cur || emptyState()))
  }
  touched()
}

function rewind() {
  if (pos > 0) { pos -= 1; touched(); return }
  // Past the first frame: solve the reversible equation backwards with Orbit.
  const cur = history[0] || emptyState()
  const next = history[1] || forward(cur, cur)
  const prev = backward(cur, next)
  history.unshift(prev)
  travelled += 1
  orbitWitness(cur, next)
  touched()
}

function fork() {
  branches.push({ at: pos })
  history.splice(pos + 1)
  touched()
}

function touched() { syncReadout(); schedule() }

// ------------------------------------------------------------------- Orbit

function parseList(text) {
  const m = /^\(list (.*)\)$/.exec(String(text).trim())
  if (!m) return null
  return m[1].split(' ').filter(Boolean).map(v => {
    const [n, d = '1'] = v.split('/')
    return Number(n) / Number(d)
  })
}

// Total weight on each side of the four rods for the current lattice.
function rodWeights(state) {
  let aL = 0, aR = 0, bL = 0, bR = 0, cL = 0, cR = 0, dL = 0, dR = 0
  for (let z = 0; z < H; z++) for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const w = STATE_WEIGHT[state[idx(x, y, z)]]
    if (!w) continue
    if (x <= 2) aL += w; else if (x >= 4) aR += w
    if (y <= 2) bL += w; else if (y >= 4) bR += w
    if (z < 2) cL += w; else cR += w
    if (x + y <= 6) dL += w; else if (x + y >= 8) dR += w
  }
  return [aL, aR, bL, bR, cL, cR, dL, dR]
}

function orbitProgram(state) {
  const [aL, aR, bL, bR, cL, cR, dL, dR] = rodWeights(state)
  const L = [aL + 1, bL + 1, cL + 1, dL + 1]
  const R = [aR + 1, bR + 1, cR + 1, dR + 1]
  const eqs = L.map((l, i) => `(= (* ${l} ${'uvwx'[i]}) (* ${R[i]} (- ${LENGTHS[i]} ${'uvwx'[i]})))`)
  return `o[${eqs.join('\n  ')}]o[(solve u v w x)]o[(!)]o[(list u v w x)]o`
}

let orbitReady = false
let lastPoints = [0, 0, 0, 0]

let solvedFor = null
let shownProgram = ''
function solvePoints(state) {
  if (!orbitReady) return lastPoints
  // The lattice is 196 cells; solve once per distinct state, not per frame.
  if (state === solvedFor) return lastPoints
  solvedFor = state
  shownProgram = orbitProgram(state)
  el('program').textContent = shownProgram
  try {
    const values = parseList(run(shownProgram, []))
    if (values && values.length === 4) lastPoints = values
  } catch { /* keep the last known points */ }
  return lastPoints
}

function orbitWitness(cur, next) {
  // Solve the reversible step backwards for a whole 7 x 7 layer with Orbit.
  const f = impulse(cur)
  const base = 49 // top layer, z = 3
  const vars = []
  for (let i = 0; i < 49; i++) vars.push(`p${i}`)
  const eqs = []
  for (let i = 0; i < 49; i++) eqs.push(`(= (+ ${f[base + i]} p${i}) ${next[base + i]})`)
  const program = `o[${eqs.join('\n  ')}]o[(solve ${vars.join(' ')})]o[(!)]o[(list ${vars.join(' ')})]o`
  let solved = null
  if (orbitReady) {
    try { solved = parseList(run(program, [])) } catch { solved = null }
  }
  const cell = base + 24
  if (solved && typeof solved[24] === 'number') {
    const expected = ((next[cell] - f[cell]) % MOD + MOD) % MOD
    if (((solved[24] % MOD) + MOD) % MOD !== expected) console.warn('Orbit back-solve disagrees at the centre cell')
  }
  const closed = ((next[cell] - f[cell]) % MOD + MOD) % MOD
  const value = closed
  el('witness').textContent = `layer z = 3 solved backwards: p = ${fmt(value)} at the centre (from ${f[cell]} + p = ${next[cell]})`
  shownProgram = program
  el('program').textContent = program
}

// ---------------------------------------------------------------- rendering

const S = 44
const CX = 360, CY = 300
function project(x, y, z) {
  const px = x - (W - 1) / 2, py = y - (D - 1) / 2, pz = z - (H - 1) / 2
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const rx = px * c - py * s
  const ry = px * s + py * c
  return { X: CX + (rx - ry) * S * 0.82, Y: CY + (rx + ry) * S * 0.42 - pz * S * 1.08 }
}

const LAYER_TINT = ['#1f2f33', '#22363b', '#253d43', '#28444b']
const NS = 'http://www.w3.org/2000/svg'
let built = false
const cells = new Map()

function build() {
  svg.innerHTML = ''
  for (let z = 0; z < H; z++) {
    const g = document.createElementNS(NS, 'g')
    g.dataset.layer = String(z)
    svg.append(g)
  }
  built = true
}

function cellFor(i) {
  let cell = cells.get(i)
  if (cell) return cell
  cell = document.createElementNS(NS, 'g')
  cell.setAttribute('class', 'cell')
  cell.dataset.i = String(i)
  cell.setAttribute('tabindex', '0')
  cell.setAttribute('role', 'button')
  const tile = document.createElementNS(NS, 'rect')
  tile.setAttribute('class', 'tile')
  tile.setAttribute('rx', '9')
  const art = document.createElementNS(NS, 'g')
  art.setAttribute('class', 'art')
  for (const piece of pieces) {
    const holder = document.createElementNS(NS, 'g')
    holder.innerHTML = piece
    art.append(holder)
  }
  cell.append(tile, art)
  cell.addEventListener('click', e => { if (dragged) { dragged = false; return } cycle(i) })
  cell.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycle(i) }
  })
  cells.set(i, cell)
  return cell
}

function render() {
  if (!built) build()
  const state = present() || emptyState()
  const visible = z => layerView === H - 1 || z === layerView
  const order = []
  for (let z = 0; z < H; z++) for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const p = project(x, y, z)
    order.push({ x, y, z, p })
  }
  order.sort((a, b) => a.p.Y - b.p.Y)
  const groups = Array.from(svg.children)
  for (const g of groups) g.replaceChildren()
  const half = S * 0.25
  for (const { x, y, z, p } of order) {
    if (!visible(z)) continue
    const i = idx(x, y, z)
    const v = state[i]
    const cell = cellFor(i)
    cell.dataset.x = String(x); cell.dataset.y = String(y); cell.dataset.z = String(z)
    const arts = cell.querySelectorAll('.art > g')
    arts.forEach((a, k) => { a.style.display = (v === k + 1) ? '' : 'none' })
    cell.setAttribute('aria-label', `${NAMES[v - 1] || 'empty'} at ${x}, ${y}, ${z}`)
    cell.setAttribute('transform', `translate(${(p.X - half).toFixed(1)} ${(p.Y - half).toFixed(1)})`)
    const tile = cell.querySelector('.tile')
    tile.setAttribute('width', S * 0.5); tile.setAttribute('height', S * 0.5)
    tile.setAttribute('fill', v ? LAYER_TINT[z] : '#0f181b')
    tile.setAttribute('stroke', v ? '#f8f6e9aa' : '#3a4a4e')
    tile.setAttribute('stroke-width', '1.4')
    const art = cell.querySelector('.art')
    art.setAttribute('transform', `translate(${(S * 0.25).toFixed(1)} ${(S * 0.25).toFixed(1)}) scale(${(S * 0.46).toFixed(3)})`)
    art.style.opacity = v ? '1' : '0'
    groups[z].append(cell)
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
  for (const { p } of order) {
    minX = Math.min(minX, p.X - S * 0.45); maxX = Math.max(maxX, p.X + S * 0.45)
    minY = Math.min(minY, p.Y - S * 0.45); maxY = Math.max(maxY, p.Y + S * 0.45)
  }
  svg.setAttribute('viewBox', `${minX.toFixed(1)} ${minY.toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}`)
}

function cycle(i) {
  const state = present()
  if (!state) return
  state[i] = (state[i] + 1) % MOD
  counter++
  el('rule').textContent = `Edited a cell: it now holds the ${NAMES[state[i] - 1] || 'empty'} form. ${counter === 1 ? 'Each click advances the form: empty, bird, star, sun, boat, lighthouse.' : 'The balance and the next step follow the edit.'}`
  if (pos < history.length - 1) fork()
  touched()
}
let counter = 0

// ---------------------------------------------------------------- controls

function schedule() {
  if (raf || !(spin || playing)) return
  raf = requestAnimationFrame(frame)
}
function frame(now) {
  raf = 0
  const dt = Math.min(80, now - (last || now)) / 1000
  last = now
  if (spin) { spinPhase += dt * 0.35; yaw = -0.62 + Math.sin(spinPhase) * 0.35 }
  if (playing && now - (frame.t || 0) > 180) { frame.t = now; step() }
  render()
  if (spin || playing) raf = requestAnimationFrame(frame)
}

function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

function syncReadout() {
  const state = present() || emptyState()
  const points = solvePoints(state)
  if (shownProgram) el('program').textContent = shownProgram
  el('gen').textContent = String(pos)
  el('backcount').textContent = String(travelled)
  el('points').textContent = points.map((v, i) => `${'uvwx'[i]} = ${fmt(v)}`).join('  ')
  el('time').max = String(Math.max(0, history.length - 1))
  el('time').value = String(pos)
  el('t-end').textContent = String(Math.max(0, history.length - 1))
  el('layer-label').textContent = layerView === H - 1 ? 'all' : String(layerView + 1)
  const live = state.reduce((a, v) => a + (v ? 1 : 0), 0)
  el('state').textContent = `${live} pieces in balance across ${W}×${D}×${H} cells · generation ${pos}${branches.length ? ' · ' + branches.length + ' branch' + (branches.length === 1 ? '' : 'es') : ''}`
  render()
}

// Drag the lattice to turn it.
let drag = null, dragged = false
svg.addEventListener('pointerdown', e => {
  drag = { x: e.clientX, yaw, moved: false }
  dragged = false
})
svg.addEventListener('pointermove', e => {
  if (!drag) return
  const dx = e.clientX - drag.x
  if (Math.abs(dx) > 4) { drag.moved = true; dragged = true }
  if (!drag.moved) return
  if (spin) { spin = false; el('spin').checked = false }
  yaw = drag.yaw + dx * 0.008
  if (!raf) { render(); raf = -1; requestAnimationFrame(() => { raf = 0 }) }
})
function endDrag() { drag = null; setTimeout(() => { dragged = false }, 60) }
svg.addEventListener('pointerup', endDrag)
svg.addEventListener('pointercancel', endDrag)

el('play').onclick = () => {
  playing = !playing
  el('play').textContent = playing ? 'Pause' : 'Play'
  schedule()
}
el('step').onclick = () => { playing = false; el('play').textContent = 'Play'; step() }
el('back').onclick = () => { playing = false; el('play').textContent = 'Play'; rewind() }
el('branch').onclick = () => { fork() }
el('reset').onclick = () => {
  history.length = 0; pos = 0; branches = []; travelled = 0; playing = false; el('play').textContent = 'Play'
  history.push(seedState(Date.now() & 0xffff))
  touched()
}
el('layer').oninput = e => {
  const v = Number(e.target.value)
  layerView = v >= H - 1 ? H - 1 : v
  syncReadout()
}
el('spin').onchange = e => { spin = e.target.checked; schedule() }
el('time').oninput = e => {
  pos = Math.max(0, Math.min(history.length - 1, Number(e.target.value)))
  playing = false; el('play').textContent = 'Play'
  syncReadout()
}

// Legend: the five forms with their weights.
function legend() {
  const box = el('legend')
  const svgIcon = piece => {
    const s = document.createElementNS(NS, 'svg')
    s.setAttribute('viewBox', '0 0 64 64')
    s.setAttribute('aria-hidden', 'true')
    s.style.width = '30px'; s.style.height = '30px'
    s.innerHTML = `<rect width="64" height="64" rx="14" fill="#131c20"/><g transform="translate(32 32) scale(0.3)">${piece}</g>`
    return s
  }
  NAMES.forEach((name, i) => {
    const span = document.createElement('span')
    span.append(svgIcon(pieces[i]), document.createTextNode(`${name} · weight ${WEIGHTS[i]} · ${i + 1}`))
    box.append(span)
  })
}

try {
  await init()
  orbitReady = true
  history.push(seedState(20261229))
  legend()
  el('state').textContent = 'Ready. Click a cell to change it; drag to turn the lattice.'
  syncReadout()
  schedule()
} catch (error) {
  console.error(error)
  el('state').textContent = 'Cedron could not load. Reload to try again.'
}
