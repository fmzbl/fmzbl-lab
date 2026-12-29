(() => {
  const el = id => document.getElementById(id)
  const templates = {
    double: {name:"Double an input", filename:"double.cedr", args:"21", lesson:"#play", about:"Change the input and run the expression.", source:"(define value (string->number (car args)))\n(* value 2)"},
    'orbit-balance': {
      name: 'Orbit · Equilibrium', filename: 'equilibrium.cedr', args: '', lesson: 'index.html#studio',
      about: 'A mobile in balance. Edit the weights and lengths to explore a different arrangement.',
      source: `o[(= (* 5 u) (* 3 (- 178 u)))
  (= (* 8 v) (* 4 (- 204 v)))
  (= (* 6 w) (* 3 (- 176 w)))
  (= (* 12 x) (* 9 (- 320 x)))]o[(solve u v w x)]o[(!)]o[(list u v w x)]o`
    },
    discover: {
      name: 'Orbit · discover a function', filename: 'discover.cedr', args: '', lesson: '#orbit',
      about: 'Change the example pairs and run the expression to explore how Orbit selects a rule.',
      source: `o[(= (?f 2) 4)
  (= (?f 3) 9)]o[
  (discover ?f)]o[(?f 5)]o`
    },
    restock: {
      name: 'Stock and pack sizes', filename: 'restock.cedr', args: '17 40 6',
      about: 'Adjust the stock level, target and pack size to plan an order.',
      source: `(define stock (string->number (car args)))
(define target (string->number (cadr args)))
(define pack (string->number (caddr args)))
(define missing (max 0 (- target stock)))
(ceiling (/ missing pack))`
    },
    recovery: {
      name: 'Service recovery', filename: 'recovery.cedr', args: '80 1/2 3',
      about: 'Change the recovery rate and the duration of the disruption.',
      source: `(define offline (string->number (car args)))
(define rate (string->number (cadr args)))
(define hours (string->number (caddr args)))
(ceiling (* offline (expt (- 1 rate) hours)))`
    },
    orbit: {
      name: 'Orbit · follow a pipeline', filename: 'orbit.cedr', args: '', lesson: '#orbit',
      about: 'Follow a transformation through a sequence of operations.',
      source: 'o[(-> x (+ 2) (* 3))]o'
    },
    'orbit-solve': {
      name: 'Orbit · solve backward', filename: 'orbit-solve.cedr', args: '', lesson: '#orbit',
      about: 'Find the input that corresponds to a target.',
      source: 'o[(-> x (+ 2) (* 3))]o[(<- 21)]o'
    },
    'orbit-library': {
      name: 'Orbit · learn a function', filename: 'orbit-learn.cedr', args: '', lesson: '#orbit',
      about: 'Explore how the library generalizes from paired examples.',
      source: `(import "std/orbit")
(orbit-predict '((2 4) (3 9) (4 16)) 5)`
    },
    'orbit-gradient': {
      name: 'Orbit · take a gradient', filename: 'gradient.cedr', args: '', lesson: '#orbit',
      about: 'Differentiate the same expression with respect to x and y, keeping the resulting formulas symbolic.',
      source: `(import "std/orbit/algebra")
(orbit-gradient '(+ (expt x 2) y) '(x y))`
    },
    'orbit-rules': {
      name: 'Orbit · rewrite a pattern', filename: 'rewrite.cedr', args: '', lesson: '#orbit',
      about: 'Unwrap nested boxes. The last argument limits the number of passes, including the one that confirms the result has stopped changing.',
      source: `(import "std/orbit/rules")
(orbit-normalize '(box (box item))
                 '(((box ?item) ?item))
                 3)`
    },
    workflow: {
      name: 'Typed AI workflow', filename: 'release-ai-gate.cedr', args: '40', lesson: '#workflow',
      about: 'Typecheck a review workflow offline and evaluate its local numeric gate. No model is called.',
      source: `(import (std ai))

(define review
  '([p"Compare the two reviews and list unresolved risks."]
    (-> p"Inspect the change for missing tests."
        p"Propose the smallest regression test.")
    (-> p"Inspect the change for compatibility risks."
        p"Identify which callers could break.")))

(define adjustment "(= x (&) |(+ x 2)|)")

(if (ai-typecheck-ok? review)
    (string-append "workflow=valid total=" (ai-run adjustment (car args)))
    "workflow=invalid")`
    },
    app: {
      name: 'Visual app document', filename: 'app.cedr', args: '', lesson: '#app',
      about: 'Return a JSON interface document that Cedron Lab Lite can render as an interactive app.',
      source: String.raw`(import (std json))

(define report
  (json-parse
    "{\"title\": \"The winter crossing\", \"subtitle\": \"Editorial notebook\", \"panels\": [{\"type\": \"log\", \"title\": \"Notes for revision\", \"lines\": [\"Check the names on the nautical chart.\", \"Read the opening aloud.\"]}]}"))

(json-encode report)`
    }
  }

  const picker = el('example')
  const source = el('source')
  const args = el('arguments')
  const run = el('run')
  const reset = el('reset-code')
  const inspect = el('inspect-workflow')
  const status = el('status')
  const result = el('result')
  const lesson = el('lesson')
  let worker = null
  let timer = null
  let current = 'discover'
  el("open-app").onclick = () => {
    try { window.openCedron("play."+(current.startsWith("local-")?templates[current].filename:current),templates[current].filename,source.value,parseArguments(args.value)) }
    catch(error){ finish("Invalid arguments",error.message) }
  }
  let fileNumber = 0

  for (const [id, template] of Object.entries(templates)) picker.add(new Option(template.name, id))

  const cue = name => window.cedronSound?.play(name)
  function finish(label, text) {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    run.textContent = '▶︎ Run'
    status.textContent = label
    result.textContent = text
    if (label === 'Result' || label === 'Workflow tree') cue('run_success')
    else if (['Error', 'Runtime unavailable', 'Load timed out', 'Stopped after 5 seconds', 'Check arguments'].includes(label)) cue('error')
  }

  function select(id) {
    current = templates[id] ? id : 'discover'
    const template = templates[current]
    picker.value = current
    source.value = template.source
    source.rows = Math.min(18, Math.max(5, source.value.split('\n').length + 1))
    args.value = template.args
    args.disabled = current.startsWith('orbit') || current === 'app'
    el('arguments-label').textContent = args.disabled ? 'No input arguments' : 'Input arguments'
    el('hint').textContent = template.about
    el('edit-label').textContent = `Edit ${template.filename}`
    lesson.hidden = !template.lesson
    if (template.lesson) lesson.href = template.lesson
    inspect.hidden = current !== 'workflow'
    finish('Ready', 'Run the program to see its result.')
  }

  function parseArguments(value) {
    const values = []
    let token = '', quoted = false, started = false
    for (const char of value) {
      if (char === '"') { quoted = !quoted; started = true }
      else if (!quoted && /\s/.test(char)) {
        if (started) values.push(token)
        token = ''; started = false
      } else { token += char; started = true }
    }
    if (quoted) throw new Error('Close the double quote around the argument.')
    if (started) values.push(token)
    return values
  }

  function execute(inspectTree = false) {
    if (worker) return finish('Stopped', 'Run again to start over.')
    cue('run_start')
    if (!source.value.trim()) return finish('Empty program', 'Enter a Cedron expression.')
    if (source.value.length + args.value.length > 65536) return finish('Input too long', 'Use fewer than 65,536 characters.')
    let input
    try { input = parseArguments(args.value) }
    catch (error) { return finish('Check arguments', error.message) }
    try {
      const job = worker = new Worker(new URL('assets/play/worker.js', document.baseURI), {type: 'module'})
      run.textContent = '■ Stop'
      status.textContent = 'Loading runtime…'
      result.textContent = ''
      timer = setTimeout(() => finish('Load timed out', 'Check the connection and try again.'), 60000)
      job.onmessage = ({data}) => {
        if (worker !== job) return
        if (data.ready) {
          clearTimeout(timer)
          status.textContent = 'Running locally…'
          timer = setTimeout(() => finish('Stopped after 5 seconds', 'Check for a loop or try a smaller input.'), 5000)
        } else if ('error' in data) finish('Error', data.error)
        else {
          let text = data.value
          if (text.startsWith('"') && text.endsWith('"')) {
            try { text = JSON.parse(text) || '""' } catch { /* Preserve Scheme-specific escapes. */ }
          }
          finish(inspectTree ? 'Workflow tree' : 'Result', text || 'No final value.')
        }
      }
      job.onerror = () => { if (worker === job) finish('Runtime unavailable', 'Reload in a browser with WebAssembly support.') }
      job.postMessage({source: source.value, args: input, inspect: inspectTree})
    } catch (error) { finish('Runtime unavailable', String(error)) }
  }

  picker.addEventListener('change', () => { cue('select'); select(picker.value) })
  source.addEventListener('input', () => finish('Ready', 'Source changed. Run it to check the result.'))
  args.addEventListener('input', () => finish('Ready', 'Arguments changed. Run the program again.'))
  run.addEventListener('click', () => execute())
  inspect.addEventListener('click', () => execute(true))
  reset.addEventListener('click', () => select(current))
  el('save-code').addEventListener('click', () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([source.value], {type: 'text/plain'}))
    link.download = templates[current]?.filename || 'program.cedr'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  })
  el('open-code').addEventListener('click', () => el('local-file').click())
  el('local-file').addEventListener('change', async event => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 65536 || !/\.cedr$/i.test(file.name)) return finish('Cannot open file', 'Choose a .cedr file up to 64 KiB.')
    try {
      const contents = await file.text()
      const id = `local-${++fileNumber}`
      templates[id] = {name: file.name, filename: file.name, args: '', lesson: '#play', about: 'Local file opened in this browser. Reset returns to the selected preset.', source: contents}
      picker.add(new Option(file.name, id))
      select(id)
    } catch { finish('Cannot open file', 'Check that the file can be read, then try again.') }
  })
  el('play').addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      if (!worker) execute()
    }
  })
  const params = new URLSearchParams(location.search)
  const modes = {workflow: 'workflow', visual: 'app'}
  const requested = params.get('example') || modes[params.get('mode')]
  const initial = location.hash === '#try' ? 'recovery' : 'discover'
  select(Object.hasOwn(templates,requested) ? requested : initial)
})()
