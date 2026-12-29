// The first frame is also readable offline and without scripts.
const demo = document.querySelector('[data-demo]')
const find = selector => demo.querySelector(selector)
const status = find('.status')
const controls = demo.querySelectorAll('button[data-value]')
let active, timer
const cue = name => window.cedronSound?.play(name)

function evaluate(source, args, inspect, show) {
  active?.terminate()
  clearTimeout(timer)
  if (!window.Worker) { status.textContent = 'This demo needs web workers.'; return }
  const worker = new Worker('assets/play/worker.js', {type: 'module'})
  active = worker
  status.textContent = 'Running Cedron locally…'
  function finish(value) {
    if (active !== worker) return
    clearTimeout(timer)
    worker.terminate()
    active = null
    status.textContent = value
    if (value.startsWith('Ran in this tab')) cue('run_success')
    else if (value.startsWith('Error') || value.startsWith('Unexpected') || value.startsWith('Timed out') || value.startsWith('Runtime unavailable')) cue('error')
  }
  worker.onerror = () => finish('Runtime unavailable. Reload to try again.')
  worker.onmessage = ({data}) => {
    if (active !== worker || data.ready) return
    if (data.error) return finish(data.error)
    try {
      show(data.value)
      finish('Ran in this tab · Cedron WebAssembly')
    } catch {
      finish('Unexpected output. Reload to try again.')
    }
  }
  timer = setTimeout(() => finish('Timed out. Choose a case to retry.'), 15000)
  worker.postMessage({source, args, inspect})
}

const actions = {
  lab(value) {
    // This browser comparison mirrors the two saved CLI reports linked below.
    const round = value === 'floor' ? Math.floor : Math.ceil
    let changes = 0
    for (let tokens = 1; tokens <= 4096; tokens++) {
      for (let agents = 1; agents <= 16; agents++) {
        if ((tokens * agents <= 4096) !== (tokens <= round(4096 / agents))) {
          changes++
        }
      }
    }
    find('strong').textContent = changes + (changes === 1 ? ' change' : ' changes')
    const share = round(4096 / 15)
    find('output').textContent = '15 agents × ' + share + ' = ' + (15 * share).toLocaleString('en-US') + ' tokens'
    status.textContent = changes ? '14 over budget · Patch accepts, original rejects' : '1 token left · All 65,536 inputs agree'
    demo.style.setProperty('--accent', changes ? '#ff876f' : '#b6ee72')
    find('code').textContent = '(' + value + ' (/ 4096 agents))'
  },
  orbit(value) {
    const source = 'o[(= (?f 2) ' + (value === 'square' ? '4' : '8') + ')\n  (= (?f 3) ' +
      (value === 'square' ? '9' : '27') + ')]o[\n  (discover ?f)]o[(?f 5)]o'
    find('code').textContent = source
    find('strong').textContent = '5 → ?'
    evaluate(source, [], false, result => { find('strong').textContent = '5 → ' + result })
  },
  lite(value) {
    const branch = '(-> p"Check tests" p"Find gaps")'
    const api = '(-> p"Compare APIs" p"List callers")'
    const source = value === 'parallel' ? '([p"Merge reviews"] ' + branch + ' ' + api + ')' :
      '(-> p"Check tests" p"Find gaps" p"Compare APIs" p"List callers" p"Merge reviews")'
    find('code').textContent = ''
    evaluate(source, [], true, result => { find('code').textContent = result.trim() })
  },
  async plan(value) {
    active?.terminate()
    active = null
    clearTimeout(timer)
    const graph = find('.plan-graphic')
    graph.replaceChildren()
    find('strong').textContent = '…'
    try {
      const response = await fetch('assets/examples/plan.cedr')
      if (!response.ok) throw Error()
      const source = await response.text()
      if (find('[aria-pressed=true]').dataset.value !== value) return
      evaluate(source, [value, '910 API\n820 UI\n650 DB\n500 unit\n340 auth\n290 CLI'], false, result => {
        const times = Array.from(result.matchAll(/Worker (\d+) \| (\d+) ms/g), m => Number(m[2]))
        if (times.length !== Number(value)) throw Error()
        find('strong').textContent = Math.max(...times).toLocaleString('en-US') + ' ms'
        times.forEach((ms,i) => {
          const row = document.createElement('div')
          row.className = 'load'
          const track = document.createElement('span')
          const fill = document.createElement('i')
          fill.style.width = (ms / 3510 * 100) + '%'
          track.append(fill)
          row.append('W' + (i+1), track, ms + ' ms')
          graph.append(row)
        })
      })
    } catch { status.textContent = 'Could not load the example. Try again.' }
  }
}
function select(button) {
  for (const option of controls) option.setAttribute('aria-pressed', String(option === button))
  cue('select')
  actions[demo.dataset.demo](button.dataset.value)
}
for (const button of controls) button.onclick = () => select(button)
select(controls[0])
