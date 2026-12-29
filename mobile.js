import init, {run} from './assets/play/runtime.js'

const el = id => document.getElementById(id)
const art = el('art')
import {pieces as shapes} from './homeward-art.js'
const names = ['bird','star','sun','boat','lighthouse']
let weights = [5,3,4,6,3]
let forms = [0,1,2,3,4]
let arms, points, nodes, frame, previous, time = 0
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches

// Each lower assembly transmits its combined load at its suspension point.
function solve() {
  const [a,b,c,d,e] = weights
  arms = [
    [a,b,178,'u'], [a+b,c,204,'v'],
    [d,e,176,'w'], [a+b+c,d+e,320,'x']
  ]
  const equations = arms.map(([l,r,length,key]) =>
    `(= (* ${l} ${key}) (* ${r} (- ${length} ${key})))`)
  const source = `o[${equations.join('\n  ')}]o[(solve u v w x)]o[(!)]o[(list u v w x)]o`
  const result = run(source, []).trim()
  if (!/^\(list( \d+(?:\/\d+)?){4}\)$/.test(result)) throw Error(result)
  points = result.slice(6,-1).split(' ').map(value => {
    const [n,d=1] = value.split('/')
    return n/d
  })
  el('program').textContent = source
  el('answer').textContent = 'Suspension points, in drawing units: ' + points.map(x=>x.toFixed(2)).join(' · ')
  el('state').textContent = 'Select any shape to change its form and weight.'
}

function build() {
  art.innerHTML = '<rect width="640" height="494" fill="#131c20"/><g stroke="#dbdfcf" stroke-linecap="round">' +
    '<line stroke-width="1.5"/>'.repeat(9) +
    '<line stroke-width="3"/>'.repeat(4) + '</g>' +
    '<circle r="5" fill="#dbdfcf"/>'.repeat(4) +
    forms.map((f,i)=>`<g><g transform="scale(${40+weights[i]*9})">${shapes[f]}</g></g>`).join('')
  // Frame the full span even when the rods turn edge-on.
  const [u,v,w,x] = points
  const left = -x-v-u-70
  const right = 320-x+176-w+70
  const center = 320+(left+right)/2
  const width = Math.max(640,right-left)
  art.setAttribute('viewBox', `${center-width/2} 0 ${width} 494`)
  art.firstElementChild.setAttribute('width',width)
  art.firstElementChild.setAttribute('x',center-width/2)
  nodes = [art.firstElementChild, ...art.children[1].children, ...Array.from(art.children).slice(2)]
  const stars = Array.from({length:31}, (_,i)=>{
    const x = center-width/2+((i*.618034)%1)*width
    const y = 25+(i*137)%418
    return `<circle cx="${x}" cy="${y}" r="${i%3===0?2:1}" fill="#577578"/>`
  })
  art.firstElementChild.insertAdjacentHTML('afterend',stars.join(''))
  for (let i=0; i<5; i++) {
    const piece = nodes[18+i]
    piece.setAttribute('tabindex',0)
    piece.setAttribute('role','button')
    piece.setAttribute('aria-label',names[forms[i]]+', weight '+weights[i]+'. Change shape and weight')
    const change = () => {
      forms[i]=(forms[i]+1)%shapes.length
      weights[i]=weights[i]===6 ? 3 : weights[i]+1
      solve()
      build()
      nodes[18+i].focus({preventScroll:true})
    }
    piece.onclick=change
    piece.onkeydown=event=>{
      if (event.key==='Enter'||event.key===' ') {
        event.preventDefault()
        change()
      }
    }
  }
  draw()
}

// Orthographic projection of rods turning independently around vertical threads.
function draw() {
  let thread=1
  function line(node,x,y,end,h) {
    node.setAttribute('x1',x)
    node.setAttribute('x2',end)
    node.setAttribute('y1',y)
    node.setAttribute('y2',h)
  }
  function arm(i,x,y,h) {
    const scale = Math.cos(.64*Math.sin(time*(.32+i*.08)+i*1.8))
    const left = x-points[i]*scale
    const right = left+arms[i][2]*scale
    line(nodes[thread++],x,y,x,h)
    line(nodes[10+i],left,h,right,h)
    nodes[14+i].setAttribute('transform',`translate(${x} ${h})`)
    return [left,right]
  }
  function hang(i,x,y,h) {
    line(nodes[thread++],x,y,x,h)
    const scale = Math.cos(.85*Math.sin(time*.62+i*2))
    nodes[18+i].setAttribute('transform',`translate(${x} ${h}) scale(${scale} 1)`)
  }
  const [l,r] = arm(3,320,-60,76)
  const [a,b] = arm(1,l,76,170)
  const [c,d] = arm(0,a,170,300)
  const [e,f] = arm(2,r,76,218)
  hang(0,c,300,338)
  hang(1,d,300,350)
  hang(2,b,170,202)
  hang(3,e,218,317)
  hang(4,f,218,253)
}
function tick(now) {
  if (previous) time += Math.min(now-previous,50)/1000
  previous = now
  draw()
  frame = requestAnimationFrame(tick)
}
function motion() {
  cancelAnimationFrame(frame)
  previous = null
  el('pause').textContent = paused ? 'Resume' : 'Pause'
  if (!paused) frame = requestAnimationFrame(tick)
}
el('pause').onclick = () => { paused = !paused; motion() }
el('shuffle').onclick = () => {
  forms = [0,1,2,3,4].map(i => (i+forms[0]+1)%5)
  weights = weights.map(()=>3+Math.floor(Math.random()*4))
  solve()
  build()
}
el('save').onclick = () => {
  const a = document.createElement('a')
  a.download = 'equilibrium.svg'
  const copy = art.cloneNode(true)
  copy.querySelectorAll('[role="button"]').forEach(piece=>{
    piece.removeAttribute('role')
    piece.removeAttribute('tabindex')
    piece.removeAttribute('aria-label')
  })
  copy.setAttribute('role','img')
  a.href = URL.createObjectURL(new Blob([copy.outerHTML],{type:'image/svg+xml'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
el('inspect').onclick = () => { el('source').open = true }
try {
  await init()
  solve()
  build()
  motion()
  document.querySelectorAll('#studio button').forEach(b=>b.disabled=false)
} catch (error) {
  console.error(error)
  el('state').textContent = 'Cedron could not load. Reload to try again.'
}
