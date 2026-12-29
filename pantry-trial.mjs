import {allocate,program,receipt} from './pantry.mjs'
import {review} from './pantry-review.mjs'

const columns='site,daily,stock,usual'
const saved=columns+',pantry,days,units_per_box,delivery'
function integer(value){
  if(!/^(0|[1-9]\d{0,8})$/.test(value))throw Error('Use whole counts without separators. Leave no cells empty.')
  return Number(value)
}
function read(text,header){
  const tagged=header.endsWith(',delivery')
  let delivery
  if(text.length>32768)throw Error('Use a file smaller than 32 KB.')
  const [first,...lines]=text.trim().split(/\r?\n/)
  const delimiter=first.includes('\t')?'\t':','
  if(first.split(delimiter).join(',')!==header)throw Error('Expected columns in this order · '+header+'.')
  if(!lines.length||lines.length>50)throw Error('Include 1 to 50 sites.')
  const ids=new Set()
  return lines.map((line,i)=>{
    const [id,...values]=line.split(delimiter).map(s=>s.trim())
    if(!/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(id))throw Error('Use a short site code starting with a letter in row '+(i+2)+'.')
    if(ids.has(id.toUpperCase()))throw Error('Repeated site code in row '+(i+2)+'.')
    ids.add(id.toUpperCase())
    if(values.length!==header.split(',').length-1)throw Error('Wrong column count in row '+(i+2)+'.')
    if(tagged){
      const tag=values.pop()
      if(!/^D[0-9a-f]{16}$/.test(tag)||delivery&&delivery!==tag)throw Error('Invalid or mixed delivery IDs.')
      delivery=tag
    }
    if(header==='site,requested,delivery'){
      const minimum=values[0].endsWith('+')
      const requested=integer(minimum?values[0].slice(0,-1):values[0])
      return [id,{requested,minimum},delivery]
    }
    return [id,...values.map(integer),delivery]
  })
}

export function prepare(text,days,size){
  const sites=read(text,columns).map(([name,daily,stock,usual])=>({name,daily,stock,usual}))
  const input={days,size,sites,boxes:sites.reduce((n,s)=>n+s.usual,0)}
  return {input,source:program(input)}
}

export function snapshot(input,answer){
  const {rows}=allocate(input,answer)
  const check=receipt(input,rows)
  if(review(check).issues.length)throw Error('Could not verify this allocation.')
  const lines=rows.map(s=>[s.name,s.daily,s.stock,s.usual,s.send,input.days,input.size].join(','))
  const delivery='D'+crypto.randomUUID().replaceAll('-','').slice(0,16)
  const csv=[saved,...lines.map(line=>line+','+delivery),''].join('\n')
  const template=['site,requested,delivery',...rows.map(s=>s.name+',,'+delivery),''].join('\n')
  return {csv,template,check,rows}
}

export function restore(text){
  const data=read(text,saved)
  const [, , , , ,days,size,delivery]=data[0]
  const sites=data.map(([name,daily,stock,usual,send,d,b])=>{
    if(d!==days||b!==size)throw Error('All rows must use the same period and box size.')
    return {name,daily,stock,usual,send,need:Math.max(0,Math.ceil((daily*days-stock)/size))}
  })
  const boxes=sites.reduce((n,s)=>n+s.usual,0)
  const input={sites,days,size,boxes,delivery}
  program(input)
  if(sites.some(s=>s.send>boxes)||review(receipt(input,sites)).issues.length)
    throw Error('The Pantry shipments fail the allocation check. Use the original saved file.')
  return input
}

// Positive differences mean that Pantry leaves fewer units uncovered.
// For a lower bound L, the difference of two shortage functions is
// monotone and constant past the larger supply. For the count of sites
// short, the only nonzero region is between the two supply levels.
export function bounds(usual,plan,requested,minimum){
  const gap=supply=>Math.max(0,requested-supply)
  const observed=gap(usual)-gap(plan)
  const saturated=minimum?plan-usual:observed
  const change=Number(requested>usual)-Number(requested>plan)
  const possible=minimum&&requested<=Math.max(usual,plan)?Math.sign(plan-usual):change
  return {low:Math.min(observed,saturated),high:Math.max(observed,saturated),
    siteLow:minimum?Math.min(0,possible):change,siteHigh:minimum?Math.max(0,possible):change}
}

export function score(input,text){
  const records=read(text,'site,requested,delivery')
  if(records[0][2]!==input.delivery)throw Error('These files belong to different deliveries.')
  const requests=new Map(records)
  const {sites,size,boxes}=input
  if(requests.size!==sites.length||sites.some(s=>!requests.has(s.name)))
    throw Error('Use each saved site code exactly once, including capitalization.')
  const rows=sites.map(({name,stock,usual,send})=>{
    const {requested,minimum}=requests.get(name)
    const gap=n=>Math.max(0,requested-stock-n*size)
    return {name,requested,minimum,usual,send,
      ...bounds(stock+usual*size,stock+send*size,requested,minimum),
      usualGap:gap(usual),planGap:gap(send)}
  })
  const total=k=>rows.reduce((n,r)=>n+r[k],0)
  const short=k=>rows.filter(r=>r[k]>0).length
  const partial=rows.some(r=>r.minimum)
  const csv=partial?['site,minimum_requested,exact,usual_boxes,pantry_boxes,units_improvement_low,units_improvement_high,sites_improvement_low,sites_improvement_high,delivery',
    ...rows.map(r=>[r.name,r.requested,!r.minimum,r.usual,r.send,r.low,r.high,r.siteLow,r.siteHigh,input.delivery].join(',')),''].join('\n'):
    ['site,requested,usual_boxes,pantry_boxes,usual_gap,pantry_gap,delivery',
    ...rows.map(r=>[r.name,r.requested,r.usual,r.send,r.usualGap,r.planGap,input.delivery].join(',')),''].join('\n')
  const common={rows,csv,partial,reserve:boxes-total('send'),low:total('low'),high:total('high'),
    siteLow:total('siteLow'),siteHigh:total('siteHigh')}
  if(partial)return common
  return {...common,usualGap:total('usualGap'),planGap:total('planGap'),
    usualShort:short('usualGap'),planShort:short('planGap')}
}

// Recheck both metrics at the count supplied and just past each threshold.
export function boundsProof(input,result){
  const records=result.rows.map((r,i)=>{
    const stock=input.sites[i].stock
    return '  ('+[stock+r.usual*input.size,stock+r.send*input.size,r.requested,
      r.minimum?'#t':'#f',r.low,r.high,r.siteLow,r.siteHigh].join(' ')+')'
  })
  return `; Usual units, Pantry units, requests, minimum flag, unit bounds, site bounds
(define records '(
${records.join('\n')}))
(define (units u p n) (- (min p n) (min u n)))
(define (sites u p n) (- (if (> n u) 1 0) (if (> n p) 1 0)))
(define (check remaining lo hi slo shi)
  (if (null? remaining)
      (and (= lo ${result.low}) (= hi ${result.high})
           (= slo ${result.siteLow}) (= shi ${result.siteHigh}))
      (let* ((r (car remaining))
             (u (list-ref r 0)) (p (list-ref r 1)) (n (list-ref r 2))
             (partial (list-ref r 3))
             (a (if partial (max n (+ u 1)) n))
             (b (if partial (max n (+ p 1)) n))
             (x (min (units u p n) (units u p a) (units u p b)))
             (y (max (units u p n) (units u p a) (units u p b)))
             (s (min (sites u p n) (sites u p a) (sites u p b)))
             (t (max (sites u p n) (sites u p a) (sites u p b))))
        (and (= x (list-ref r 4)) (= y (list-ref r 5))
             (= s (list-ref r 6)) (= t (list-ref r 7))
             (check (cdr remaining) (+ lo x) (+ hi y) (+ slo s) (+ shi t))))))
(check records 0 0 0 0)
`
}
