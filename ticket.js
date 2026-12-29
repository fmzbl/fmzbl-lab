const goal = document.querySelector('#goal')
const tickets = document.querySelector('output')
const statusLine = document.querySelector('#status')
const worker = new Worker('assets/play/worker.js', {type: 'module'})
let pending = false
let moduleCache
let runningCost = 3000
function calculate() {
  const cost = goal.valueAsNumber
  document.querySelector('#cost').textContent = '$' + cost.toLocaleString('en-US')
  goal.setAttribute('aria-valuetext', cost + ' dollars')
  if (runningCost !== cost) tickets.value = '…'
  if (pending) return
  pending = true
  runningCost = cost
  worker.postMessage({source: `o[(-> x (* 25))]o[(<- ${cost})]o`, args: [], module: moduleCache})
}
function unavailable() {
  tickets.value = '—'
  statusLine.textContent = 'Cedron could not load. Reload to try again.'
  goal.disabled = true
}
worker.onerror = unavailable
worker.onmessage = ({data}) => {
  if (data.ready) {
    moduleCache = data.module
    return
  }
  pending = false
  if (data.error || Number(data.value) * 25 !== runningCost) return unavailable()
  if (runningCost !== goal.valueAsNumber) return calculate()
  tickets.value = data.value.trim()
  statusLine.textContent = 'Calculated by Cedron in your browser · $25 per ticket'
}
goal.addEventListener('input', calculate)
calculate()
