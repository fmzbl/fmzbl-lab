//! cedron-lite — reusable browser-side agent workspace primitives.
//!
//! Canonical source: cedron-lab/cedron-lite/src/index.js. The static site syncs a
//! copy to fmzbl-studio/assets/play/cedron-lite.js (see sync-site.sh).
//! No network requests happen at import time.

const TONES = new Set(['ok', 'warn', 'bad', 'neutral'])

export function normalizePath(path) {
  let value = String(path ?? '').replace(/\\/g, '/').trim()
  value = value.replace(/^(\.\/)+/, '').replace(/\/+/g, '/')
  const parts = value.split('/').filter(part => part && part !== '.')
  if (!parts.length || parts.some(part => part === '..')) throw new Error(`Invalid workspace path: ${path}`)
  return parts.join('/')
}

export function slug(value, fallback = 'item') {
  const text = String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return text || fallback
}

function cleanText(value, max = 240) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function cleanMultiline(value, max = 8000) {
  return String(value ?? '').slice(0, max)
}

// ---------------------------------------------------------------- workspace

export function createWorkspace(initial = {}, { onChange = () => {} } = {}) {
  const files = new Map()
  function writeSilent(path, content) {
    files.set(normalizePath(path), String(content ?? ''))
  }
  if (initial && typeof initial === 'object') {
    for (const [path, content] of Object.entries(initial)) writeSilent(path, content)
  }
  return {
    list() {
      return [...files.keys()].sort((a, b) => a.localeCompare(b))
    },
    has(path) {
      return files.has(normalizePath(path))
    },
    read(path) {
      const key = normalizePath(path)
      if (!files.has(key)) throw new Error(`File not found: ${key}`)
      return files.get(key)
    },
    write(path, content) {
      const key = normalizePath(path)
      const text = String(content ?? '')
      files.set(key, text)
      onChange({ type: 'write', path: key, content: text })
      return key
    },
    remove(path) {
      const key = normalizePath(path)
      const existed = files.delete(key)
      if (existed) onChange({ type: 'remove', path: key })
      return existed
    },
    rename(from, to) {
      const source = normalizePath(from)
      const target = normalizePath(to)
      if (!files.has(source)) throw new Error(`File not found: ${source}`)
      const content = files.get(source)
      files.delete(source)
      files.set(target, content)
      onChange({ type: 'rename', from: source, path: target, content })
      return target
    },
    snapshot() {
      return Object.fromEntries(files.entries())
    },
    replace(next = {}) {
      files.clear()
      for (const [path, content] of Object.entries(next)) writeSilent(path, content)
      onChange({ type: 'replace' })
    }
  }
}

// ---------------------------------------------------------------- parsing

export function extractJson(text) {
  const source = String(text ?? '')
  const trimmed = source.trim()
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed && typeof parsed === 'object') return parsed
  } catch { /* scan below */ }
  for (let start = 0; start < source.length; start += 1) {
    if (source[start] !== '{' && source[start] !== '[') continue
    let depth = 0
    let inString = false
    let escaped = false
    for (let index = start; index < source.length; index += 1) {
      const char = source[index]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') inString = true
      else if (char === '{' || char === '[') depth += 1
      else if (char === '}' || char === ']') {
        depth -= 1
        if (depth === 0) {
          const candidate = source.slice(start, index + 1)
          try {
            const parsed = JSON.parse(candidate)
            if (parsed && typeof parsed === 'object') return parsed
          } catch { /* try next opening brace */ }
          break
        }
      }
    }
  }
  throw new Error('No valid JSON object found in the model response.')
}

export function extractCode(text) {
  const source = String(text ?? '')
  const fences = [...source.matchAll(/```[ \t]*([\w-]*)[ \t]*\r?\n([\s\S]*?)```/g)]
  if (fences.length) {
    const preferred = fences.find(match => /^(cedr|cedron-lab|cedron|scheme|lisp)$/i.test(match[1]))
    const chosen = preferred || fences[0]
    return chosen[2].trim() + '\n'
  }
  let body = source.trim()
  if (body.startsWith('```')) body = body.replace(/^```[\w-]*[ \t]*\r?\n?/, '').replace(/```$/, '')
  const firstForm = body.search(/^\(/m)
  if (firstForm > 0 && !body.slice(0, firstForm).includes('\n(')) body = body.slice(firstForm)
  return body.trim() + '\n'
}

// ---------------------------------------------------------------- visual docs

function normalizeTone(value, hint = '') {
  const raw = String(value ?? '').trim().toLowerCase()
  if (TONES.has(raw)) return raw
  if (/^(success|pass|passed|ok|ready|approved|cleared|good|positive|done|green)$/.test(raw)) return 'ok'
  if (/^(warning|warn|pending|attention|review|yellow)$/.test(raw)) return 'warn'
  if (/^(fail|failed|bad|error|rejected|blocked|critical|red)$/.test(raw)) return 'bad'
  const text = `${raw} ${String(hint ?? '').toLowerCase()}`
  if (/\b(fail|failed|error|rejected|blocked|missing|critical)\b/.test(text)) return 'bad'
  if (/\b(warn|warning|pending|unsigned|open|needs|attention)\b/.test(text)) return 'warn'
  if (/\b(pass|passed|ok|ready|approved|cleared|signed|complete|done)\b/.test(text)) return 'ok'
  return 'neutral'
}

function normalizeBadge(input) {
  if (typeof input === 'string') {
    const text = input.trim()
    if (/^(ok|warn|bad|neutral)$/i.test(text)) {
      const tone = text.toLowerCase()
      return { text: { ok: 'Ready', warn: 'Attention', bad: 'Blocked', neutral: 'Ready' }[tone], tone }
    }
    return { text: cleanText(text, 80) || 'Ready', tone: normalizeTone(text, text) }
  }
  if (input && typeof input === 'object') {
    const text = cleanText(input.text ?? input.label ?? input.value ?? 'Ready', 80) || 'Ready'
    return { text, tone: normalizeTone(input.tone ?? input.status, text) }
  }
  return { text: 'Ready', tone: 'neutral' }
}

const PANEL_TYPES = new Set(['checklist', 'bars', 'table', 'form', 'timeline', 'log'])

function inferPanelType(panel) {
  const raw = String(panel.type ?? panel.kind ?? '').trim().toLowerCase()
  if (PANEL_TYPES.has(raw)) return raw
  if (/check|task|todo|list/.test(raw)) return 'checklist'
  if (/bar|chart|graph/.test(raw)) return 'bars'
  if (/table|grid/.test(raw)) return 'table'
  if (/form|input/.test(raw)) return 'form'
  if (/timeline|event|history/.test(raw)) return 'timeline'
  if (/log|console|output/.test(raw)) return 'log'
  if (Array.isArray(panel.items) || Array.isArray(panel.checks) || Array.isArray(panel.tasks)) return 'checklist'
  if (Array.isArray(panel.rows) || Array.isArray(panel.columns)) return 'table'
  if (Array.isArray(panel.values) || Array.isArray(panel.labels)) return 'bars'
  if (Array.isArray(panel.fields)) return 'form'
  if (Array.isArray(panel.lines)) return 'log'
  return ''
}

function normalizeActions(list, existing = new Set()) {
  const actions = []
  if (!Array.isArray(list)) return actions
  for (const item of list) {
    if (!item) continue
    const source = typeof item === 'string' ? { label: item } : item
    const label = cleanText(source.label ?? source.title ?? source.text ?? source.name, 80)
    if (!label) continue
    let id = slug(source.id ?? source.action ?? label, `action-${actions.length + 1}`)
    while (existing.has(id) || actions.some(action => action.id === id)) id += '-2'
    const action = { id, label }
    if (source.primary === true || source.primary === 'true') action.primary = true
    actions.push(action)
    if (actions.length >= 5) break
  }
  return actions
}

function normalizeTableRows(rows, columns) {
  const output = []
  if (!Array.isArray(rows)) return output
  for (const row of rows) {
    if (Array.isArray(row)) output.push(row.map(cell => cleanText(cell, 140)))
    else if (row && typeof row === 'object') output.push(columns.map(column => cleanText(row[column] ?? row[slug(column)] ?? row[column.toLowerCase()] ?? '', 140)))
    if (output.length >= 40) break
  }
  return output
}

function normalizePanel(panel, index) {
  if (!panel || typeof panel !== 'object') return null
  const type = inferPanelType(panel)
  if (!type) return null
  const title = cleanText(panel.title ?? panel.name ?? panel.label ?? `${type[0].toUpperCase()}${type.slice(1)}`, 120) || 'Details'
  if (type === 'checklist') {
    const rawItems = panel.items ?? panel.checks ?? panel.tasks ?? panel.entries ?? []
    const items = []
    if (Array.isArray(rawItems)) {
      for (const entry of rawItems) {
        const item = typeof entry === 'string' ? { label: entry } : entry
        if (!item || typeof item !== 'object') continue
        const label = cleanText(item.label ?? item.title ?? item.name ?? item.text, 120)
        if (!label) continue
        const detail = cleanText(item.detail ?? item.description ?? item.value ?? item.note ?? '', 200)
        items.push({ label, detail, status: normalizeTone(item.status ?? item.tone ?? item.state, `${label} ${detail}`) })
        if (items.length >= 14) break
      }
    }
    if (!items.length) return null
    return { type, title, items }
  }
  if (type === 'bars') {
    const rawValues = panel.values ?? panel.data ?? []
    const rawLabels = panel.labels ?? panel.categories ?? []
    const labels = []
    const values = []
    if (Array.isArray(rawValues)) {
      rawValues.forEach((entry, i) => {
        if (entry && typeof entry === 'object') {
          labels.push(cleanText(entry.label ?? entry.name ?? i + 1, 40))
          const n = Number(entry.value ?? entry.count ?? 0)
          if (Number.isFinite(n)) values.push(Math.max(0, Math.round(n)))
        } else {
          const n = Number(entry)
          if (Number.isFinite(n)) {
            values.push(Math.max(0, Math.round(n)))
            labels.push(cleanText(Array.isArray(rawLabels) ? rawLabels[i] ?? i + 1 : i + 1, 40))
          }
        }
      })
    }
    if (!values.length) return null
    return { type, title, labels, values: values.slice(0, 16), unit: cleanText(panel.unit ?? '', 16) }
  }
  if (type === 'table') {
    let columns = Array.isArray(panel.columns) ? panel.columns.map(column => cleanText(typeof column === 'object' ? column.label ?? column.title ?? column.key : column, 60)).filter(Boolean) : []
    let rows = normalizeTableRows(panel.rows ?? [], columns)
    if (!columns.length && rows.length) columns = rows[0].map((_, i) => `Column ${i + 1}`)
    if (!columns.length || !rows.length) return null
    rows = rows.map(row => columns.map((_, i) => row[i] ?? ''))
    return { type, title, columns: columns.slice(0, 8), rows: rows.slice(0, 40) }
  }
  if (type === 'form') {
    const fields = []
    for (const field of Array.isArray(panel.fields) ? panel.fields : []) {
      if (!field || typeof field !== 'object') continue
      const label = cleanText(field.label ?? field.name ?? field.id, 80)
      if (!label) continue
      const id = slug(field.id ?? field.name ?? label, `field-${fields.length + 1}`)
      let kind = String(field.type ?? '').toLowerCase()
      if (!['text', 'select', 'toggle'].includes(kind)) kind = Array.isArray(field.options) ? 'select' : typeof field.value === 'boolean' ? 'toggle' : 'text'
      const normalized = { id, label, type: kind }
      if (kind === 'toggle') normalized.value = Boolean(field.value)
      else normalized.value = String(field.value ?? '')
      if (kind === 'select') {
        const options = (Array.isArray(field.options) ? field.options : []).map(option => cleanText(option, 60)).filter(Boolean)
        normalized.options = options.length ? options.slice(0, 20) : [normalized.value || 'Default']
        if (!normalized.options.includes(normalized.value)) normalized.value = normalized.options[0]
      }
      if (field.hint || field.placeholder) normalized.hint = cleanText(field.hint ?? field.placeholder, 120)
      fields.push(normalized)
      if (fields.length >= 6) break
    }
    if (!fields.length) return null
    return { type, title, fields, actions: normalizeActions(panel.actions ?? []) }
  }
  if (type === 'timeline') {
    const items = []
    for (const entry of Array.isArray(panel.items ?? panel.events) ? panel.items ?? panel.events : []) {
      if (!entry || typeof entry !== 'object') continue
      const itemTitle = cleanText(entry.title ?? entry.label ?? entry.name ?? entry.text, 100)
      if (!itemTitle) continue
      items.push({
        time: cleanText(entry.time ?? entry.at ?? entry.date ?? '', 24),
        title: itemTitle,
        detail: cleanText(entry.detail ?? entry.description ?? '', 200),
        tone: normalizeTone(entry.tone ?? entry.status, itemTitle)
      })
      if (items.length >= 12) break
    }
    if (!items.length) return null
    return { type, title, items }
  }
  if (type === 'log') {
    const raw = panel.lines ?? panel.entries ?? panel.items ?? panel.text ?? panel.content ?? []
    const lines = Array.isArray(raw) ? raw.map(line => cleanText(typeof line === 'object' ? line.text ?? line.line ?? JSON.stringify(line) : line, 300)).filter(Boolean) : [cleanText(raw, 300)].filter(Boolean)
    if (!lines.length) return null
    return { type, title, lines: lines.slice(0, 40) }
  }
  return null
}

export function normalizeVisualDoc(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Visual document must be a JSON object.')
  const doc = {
    title: cleanText(input.title ?? input.name ?? input.app ?? 'Generated app', 100) || 'Generated app',
    subtitle: cleanText(input.subtitle ?? input.description ?? input.summary ?? '', 220),
    badge: normalizeBadge(input.badge ?? input.status),
    metrics: [],
    panels: [],
    actions: []
  }
  const rawMetrics = Array.isArray(input.metrics) ? input.metrics : []
  for (const metric of rawMetrics) {
    if (!metric || typeof metric !== 'object') continue
    const label = cleanText(metric.label ?? metric.name ?? metric.title, 60)
    const value = cleanText(metric.value ?? metric.count ?? '', 40)
    if (!label || !value) continue
    const item = { label, value, tone: normalizeTone(metric.tone ?? metric.status, `${label} ${value} ${metric.detail ?? ''}`) }
    const delta = cleanText(metric.delta ?? metric.detail ?? metric.hint ?? '', 100)
    if (delta) item.delta = delta
    doc.metrics.push(item)
    if (doc.metrics.length >= 6) break
  }
  const rawPanels = Array.isArray(input.panels) ? input.panels : Array.isArray(input.sections) ? input.sections : []
  for (const panel of rawPanels) {
    const normalized = normalizePanel(panel, doc.panels.length)
    if (normalized) doc.panels.push(normalized)
  }
  if (!doc.panels.length && Array.isArray(input.checks)) {
    const normalized = normalizePanel({ type: 'checklist', title: 'Checks', items: input.checks }, 0)
    if (normalized) doc.panels.push(normalized)
  }
  if (!doc.panels.length && Array.isArray(input.tasks)) {
    const normalized = normalizePanel({ type: 'checklist', title: 'Tasks', items: input.tasks }, 0)
    if (normalized) doc.panels.push(normalized)
  }
  if (!doc.panels.length && typeof input.message === 'string' && input.message.trim()) {
    doc.panels.push({ type: 'log', title: 'Notes', lines: [cleanText(input.message, 300)] })
  }
  if (!doc.metrics.length && !doc.panels.length) throw new Error('Visual document needs at least one metric or panel.')
  const existing = new Set(doc.panels.flatMap(panel => (panel.actions || []).map(action => action.id)))
  doc.actions = normalizeActions(input.actions ?? [], existing)
  return doc
}

export function visualDocToCedronScript(doc) {
  const normalized = normalizeVisualDoc(doc)
  const json = JSON.stringify(normalized)
  const escaped = json.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t')
  return `; Cedron Lab Lite visual app.
; Generated by cedron-lite from a normalized visual document.
(import (std json))

(define doc
  (json-parse "${escaped}"))

(json-encode doc)
`
}

// ---------------------------------------------------------------- model adapter

export const LOCAL_MODELS = [
  {
    id: 'lite',
    short: 'LFM2.5-350M',
    label: 'LFM2.5-350M Q4_K_M',
    repo: 'LiquidAI/LFM2.5-350M-GGUF',
    file: 'LFM2.5-350M-Q4_K_M.gguf',
    sizeMB: 229,
    contextSize: 2048,
    license: 'LFM Open License 1.0',
    licenseUrl: 'https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/blob/main/LICENSE',
    modelUrl: 'https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF',
    note: 'Fastest setup and lowest memory. Best for short plans, edits and checks.'
  },
  {
    id: 'balanced',
    short: 'Qwen2.5-0.5B',
    label: 'Qwen2.5-0.5B Instruct Q4_K_M',
    repo: 'bartowski/Qwen2.5-0.5B-Instruct-GGUF',
    file: 'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',
    sizeMB: 398,
    contextSize: 3072,
    license: 'Apache-2.0',
    licenseUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/blob/main/LICENSE',
    modelUrl: 'https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF',
    note: 'Better instruction following and code shape. Slower than Lite on CPU.'
  },
  {
    id: 'full',
    short: 'Qwen2.5-1.5B',
    label: 'Qwen2.5-1.5B Instruct Q4_K_M',
    repo: 'bartowski/Qwen2.5-1.5B-Instruct-GGUF',
    file: 'Qwen2.5-1.5B-Instruct-Q4_K_M.gguf',
    sizeMB: 986,
    contextSize: 4096,
    license: 'Apache-2.0',
    licenseUrl: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct/blob/main/LICENSE',
    modelUrl: 'https://huggingface.co/bartowski/Qwen2.5-1.5B-Instruct-GGUF',
    note: 'Largest model in Cedron Lab Lite. Strongest results, but slow on CPU and needs ~2 GB memory; GPU acceleration recommended.'
  }
]

export function modelById(id) {
  return LOCAL_MODELS.find(model => model.id === id) || LOCAL_MODELS[0]
}

export async function createWllamaModel({
  model = 'lite',
  repo,
  file,
  contextSize,
  runtimeUrl = 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/index.js',
  wasmUrl = 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm',
  signal,
  onProgress
} = {}) {
  const spec = typeof model === 'object' && model ? model : modelById(model)
  const selectedRepo = repo || spec.repo
  const selectedFile = file || spec.file
  const selectedContext = contextSize || spec.contextSize || 2048
  const module = await import(runtimeUrl)
  const wllama = new module.Wllama(
    { default: wasmUrl },
    { logger: module.LoggerWithoutDebug, allowOffline: true, parallelDownloads: 3 }
  )
  const stats = { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, elapsedMs: 0, lastTokensPerSecond: null }
  await wllama.loadModelFromHF(
    { repo: selectedRepo, file: selectedFile },
    { n_ctx: selectedContext, signal, progressCallback: onProgress }
  )
  return {
    spec,
    contextSize: selectedContext,
    stats: () => ({ ...stats }),
    async chat(messages, { signal: chatSignal, maxTokens = 360, temperature = 0.2, seed = 11, onToken } = {}) {
      let text = ''
      let usage = null
      let timings = null
      const started = performance.now()
      await wllama.createChatCompletion({
        messages,
        stream: true,
        max_tokens: maxTokens,
        temperature,
        top_p: 0.9,
        top_k: 50,
        penalty_repeat: 1.05,
        penalty_last_n: 64,
        seed,
        cache_prompt: true,
        abortSignal: chatSignal || signal,
        onData: chunk => {
          if (chunk?.usage) usage = chunk.usage
          if (chunk?.timings) timings = chunk.timings
          const delta = chunk?.choices?.[0]?.delta?.content ?? ''
          if (!delta) return
          text += delta
          if (onToken) onToken(delta)
        }
      })
      const promptText = messages.map(message => String(message.content || '')).join('')
      const promptTokens = Math.round(timings?.prompt_n ?? usage?.prompt_tokens ?? Math.max(1, promptText.length / 4))
      const completionTokens = Math.round(timings?.predicted_n ?? usage?.completion_tokens ?? Math.max(1, text.length / 4))
      stats.calls += 1
      stats.promptTokens += promptTokens
      stats.completionTokens += completionTokens
      stats.totalTokens += promptTokens + completionTokens
      stats.elapsedMs += Math.round(performance.now() - started)
      stats.lastTokensPerSecond = timings?.predicted_per_second ? Math.round(timings.predicted_per_second * 10) / 10 : null
      return text
    },
    async unload() {
      await wllama.exit()
    }
  }
}

// ---------------------------------------------------------------- browser runtime

export function createBrowserRuntime({ workerUrl } = {}) {
  const resolved = workerUrl || new URL('./worker.js', import.meta.url).href
  let compiled = null
  function execute(source, args = [], { inspect = false, signal, runTimeout = 5000 } = {}) {
    return new Promise((resolve, reject) => {
      const started = performance.now()
      const worker = new Worker(resolved, { type: 'module' })
      let settled = false
      let timer = null
      const finish = (result, error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        worker.terminate()
        if (signal) signal.removeEventListener('abort', abort)
        const ms = Math.round(performance.now() - started)
        if (error) reject(error)
        else resolve({ ok: true, ...result, ms })
      }
      const abort = () => finish(null, Object.assign(new Error('Aborted'), { name: 'AbortError' }))
      if (signal) {
        if (signal.aborted) return abort()
        signal.addEventListener('abort', abort, { once: true })
      }
      timer = setTimeout(() => finish(null, new Error('The runtime did not load in time.')), 20000)
      worker.onmessage = ({ data }) => {
        if (settled) return
        if (data.ready) {
          compiled = data.module
          clearTimeout(timer)
          timer = setTimeout(() => finish(null, new Error('Stopped after five seconds.')), runTimeout)
        } else if (Object.hasOwn(data, 'error')) {
          finish(null, new Error(data.error))
        } else {
          finish({ value: data.value })
        }
      }
      worker.onerror = () => finish(null, new Error('Cedron runtime unavailable.'))
      worker.postMessage({ module: compiled, source, args, inspect })
    })
  }
  return {
    run: (source, args = [], options = {}) => execute(source, args, { ...options, inspect: false }),
    inspect: (source, options = {}) => execute(source, [], { ...options, inspect: true })
  }
}

// ---------------------------------------------------------------- prompts

export const VISUAL_SCHEMA = `{"title":string,"subtitle":string,"badge":{"text":string,"tone":"ok|warn|bad|neutral"},"metrics":[{"label":string,"value":string,"detail":string,"tone":"ok|warn|bad|neutral"}],"panels":[{"type":"checklist","title":string,"items":[{"label":string,"detail":string,"status":"ok|warn|bad|neutral"}]},{"type":"bars","title":string,"labels":[string],"values":[integer],"unit":string},{"type":"table","title":string,"columns":[string],"rows":[[string]]},{"type":"form","title":string,"fields":[{"id":string,"label":string,"type":"text|select|toggle","value":string|boolean,"options":[string],"hint":string}],"actions":[{"id":string,"label":string,"primary":boolean}]},{"type":"timeline","title":string,"items":[{"time":string,"title":string,"detail":string,"tone":"ok|warn|bad|neutral"}]},{"type":"log","title":string,"lines":[string]}],"actions":[{"id":string,"label":string,"primary":boolean}]}`

const APP_SYSTEM = `You design visual applications as JSON. Reply with one JSON object only. No markdown fences, no commentary.
Schema: ${VISUAL_SCHEMA}
Rules:
- Always include title, subtitle, badge, metrics, panels and actions.
- badge must be an object with text and tone.
- Every panel must include a valid "type" field.
- Keep strings short. Use 2-4 metrics and 2-4 panels.
- Use tones only from ok, warn, bad, neutral.
- Actions must include id and label; mark the main action with "primary": true.`

const SCRIPT_SYSTEM = `You write Cedron, a Lisp-style programming language. Reply with one fenced code block tagged cedr containing the complete file and no commentary.
Rules:
- Use pure standard modules only: (import "std/list"), (import "std/string"), (import "std/json"), (import (std ai)). Never use filesystem, network or OS calls.
- Read inputs from the args list. Quote strings with double quotes.
- Return a clear final value or message. Keep the program short and deterministic.`

const WORKFLOW_SYSTEM = `You write typed Cedron AI workflows. Reply with one fenced code block tagged cedr containing one complete runnable file.
Rules:
- Start with (import (std ai)).
- Define a typed workflow value with quoted syntax using p"..." prompts and -> forward branches, for example:
(define review '([p"Summarize the change."] (-> p"Check tests." p"Propose a regression test.")))
- Check it with (ai-typecheck-ok? review).
- Define a deterministic local expression string like (define gate "(= x (&) |(+ x 2)|)") and run it with (ai-run gate (car args)).
- Return a short string starting with "workflow=valid" when valid.
- No prose outside the fenced block.`

export const PROJECT_BRIEF = `FMZBL Lab (Montevideo) builds Cedron Lab and Cedron.
Cedron Lab is a desktop and terminal workspace for coding agents: projects, agent runs, Scheduler, task board, time ledger, handoff, release desk, and a plugin host with capabilities, settings, persistent state, hooks and native UI panels. Public plugin examples include commit-check, release-desk, change-impact, test-shards, incident-desk, invoice-review, review-route and notes-audit.
Cedron is a standalone Lisp-style programming language and runtime (command cedr): pure standard modules (list, string, json, csv, statistics, cli, test, flow, format, http, ui, ai), typed AI workflows with p"..." prompts, -> branches, ai-typecheck-ok? and ai-run local gates, std/ui interface trees and charts, plugin authoring, and a WebAssembly browser runtime.
FMZBL Lab also runs a public site and wiki with live examples, a plugin inspector, proof receipts and browser playgrounds.`

const EXPLORE_SYSTEM = `You are Cedron Lab Lite reviewing FMZBL Lab's own project. Read the provided project notes and workspace files, then return one JSON object only with this exact shape:
{"strengths":[string,string,string],"creative_uses":[{"title":string,"audience":string,"idea":string}],"product_ideas":[{"title":string,"idea":string}],"next_builds":[{"title":string,"why":string}]}
Rules: 3 strengths, 3 creative_uses, 2 product_ideas, 2 next_builds. Be specific and honest. Refer to Cedron Lab, Cedron, plugins, typed AI workflows, visual panels and the browser runtime. No markdown fences, no commentary.
Example shape: {"strengths":["Typed AI workflows run offline."],"creative_uses":[{"title":"Release desk","audience":"Platform teams","idea":"Record release evidence locally."}],"product_ideas":[{"title":"Incident desk","idea":"Turn incidents into reviewable checklists."}],"next_builds":[{"title":"Folder sync","why":"Work with local files directly."}]}`

function abortError() {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

function isAbort(error) {
  return error && (error.name === 'AbortError' || /abort/i.test(String(error)))
}

// ---------------------------------------------------------------- agent session

export function createAgentSession({
  workspace,
  runtime,
  model,
  preview = null,
  computer = null,
  onEvent = () => {},
  maxRepairAttempts = 2
} = {}) {
  if (!workspace) throw new Error('createAgentSession requires a workspace')
  if (!runtime) throw new Error('createAgentSession requires a runtime')
  const lastDocs = new Map()
  const emit = event => {
    try { onEvent({ time: Date.now(), ...event }) } catch { /* listeners are optional */ }
  }
  const messagesWith = (...items) => items.map(item => ({ role: item.role, content: item.content }))

  async function callModel(messages, { signal, maxTokens = 360, temperature = 0.2, seed = 11 } = {}) {
    if (!model || typeof model.chat !== 'function') throw new Error('No local model is loaded.')
    if (signal?.aborted) throw abortError()
    return model.chat(messages, { signal, maxTokens, temperature, seed })
  }

  function classify(request, mode) {
    if (mode && mode !== 'auto') return mode
    const text = String(request).toLowerCase()
    if (/\b(explore|project|strengths|what is great|creative|ideas|product|portfolio|audit)\b/.test(text)) return 'explore'
    if (/\b(app|dashboard|panel|screen|interface|ui|visual|preview|tracker|portal|form|table|metrics)\b/.test(text)) return 'app'
    if (/\b(workflow|typed prompt|ai gate|typecheck|ai-run)\b/.test(text)) return 'workflow'
    if (/^(explain|what|why|how does|review|summari[sz]e|describe|tell me about)\b/.test(text.trim())) return 'explain'
    return 'script'
  }

  async function generateVisualApp(request, { signal, path = 'app.cedr', existingDoc = null } = {}) {
    let messages = messagesWith(
      { role: 'system', content: APP_SYSTEM },
      { role: 'user', content: existingDoc
        ? `Update this visual application JSON.\nCurrent JSON:\n${JSON.stringify(existingDoc)}\n\nRequest: ${request}`
        : `Create a visual application.\nRequest: ${request}` }
    )
    let doc = null
    let raw = ''
    let attempts = 0
    for (let attempt = 1; attempt <= maxRepairAttempts + 1; attempt += 1) {
      attempts = attempt
      emit({ kind: 'tool', tool: 'model.generate', status: 'running', detail: `Designing visual app (attempt ${attempt})` })
      const started = performance.now()
      raw = await callModel(messages, { signal, maxTokens: 520, temperature: 0.2, seed: 10 + attempt })
      if (signal?.aborted) throw abortError()
      emit({ kind: 'tool', tool: 'model.generate', status: 'ok', detail: `${raw.length} chars in ${((performance.now() - started) / 1000).toFixed(1)} s` })
      try {
        doc = normalizeVisualDoc(extractJson(raw))
        break
      } catch (error) {
        emit({ kind: 'repair', tool: 'repair', status: 'warn', detail: error.message })
        if (attempt > maxRepairAttempts) break
        messages = messagesWith(
          { role: 'system', content: APP_SYSTEM },
          { role: 'user', content: (existingDoc ? `Update this visual application JSON.\nCurrent JSON:\n${JSON.stringify(existingDoc)}\n\n` : '') + `Request: ${request}` },
          { role: 'assistant', content: raw.slice(0, 1400) },
          { role: 'user', content: `That response was not valid: ${error.message}. Reply with one valid JSON object only, following the schema exactly. Include "type" on every panel and make badge an object with text and tone.` }
        )
      }
    }
    if (!doc) throw new Error('The model did not return a valid visual application after retries.')
    const source = visualDocToCedronScript(doc)
    workspace.write(path, source)
    emit({ kind: 'tool', tool: 'write_file', status: 'ok', detail: path })
    emit({ kind: 'tool', tool: 'run_script', status: 'running', detail: path })
    let run
    try {
      run = await runtime.run(source, [], { signal })
    } catch (error) {
      emit({ kind: 'tool', tool: 'run_script', status: 'error', detail: error.message })
      throw error
    }
    emit({ kind: 'tool', tool: 'run_script', status: 'ok', detail: `JSON app validated in ${run.ms} ms` })
    lastDocs.set(path, doc)
    if (preview && typeof preview.render === 'function') {
      await preview.render(doc, { path })
      emit({ kind: 'tool', tool: 'render_preview', status: 'ok', detail: `Rendered ${doc.title}` })
    }
    return {
      ok: true,
      kind: 'app',
      path,
      doc,
      source,
      attempts,
      summary: `Built “${doc.title}” in ${path} and rendered it in the preview.`
    }
  }

  async function generateScript(request, { signal, path = 'script.cedr', runArgs = [], existingContent = '' } = {}) {
    let messages = messagesWith(
      { role: 'system', content: SCRIPT_SYSTEM },
      { role: 'user', content: (existingContent ? `Current file ${path}:\n${existingContent}\n\n` : '') + `Task: ${request}\nReturn the complete Cedron file.` }
    )
    let lastError = null
    let code = ''
    let run = null
    let attempts = 0
    for (let attempt = 1; attempt <= maxRepairAttempts + 1; attempt += 1) {
      attempts = attempt
      emit({ kind: 'tool', tool: 'model.generate', status: 'running', detail: `Writing Cedron (attempt ${attempt})` })
      const raw = await callModel(messages, { signal, maxTokens: 430, temperature: 0.2, seed: 20 + attempt })
      if (signal?.aborted) throw abortError()
      code = extractCode(raw)
      if (!code.trim().startsWith('(')) {
        lastError = new Error('The response did not contain a Cedron program.')
        emit({ kind: 'repair', tool: 'repair', status: 'warn', detail: lastError.message })
        messages.push({ role: 'assistant', content: raw.slice(0, 1000) }, { role: 'user', content: 'Reply with one fenced code block tagged cedr containing only a complete Cedron file.' })
        continue
      }
      workspace.write(path, code)
      emit({ kind: 'tool', tool: 'write_file', status: 'ok', detail: path })
      try {
        run = await runtime.run(code, runArgs, { signal })
        lastError = null
        break
      } catch (error) {
        lastError = error
        emit({ kind: 'tool', tool: 'run_script', status: 'error', detail: error.message })
        if (attempt > maxRepairAttempts) break
        messages.push(
          { role: 'assistant', content: '```cedr\n' + code + '```' },
          { role: 'user', content: `Running that failed with: ${error.message}\nFix the program and return the complete corrected file in one fenced cedr block.` }
        )
      }
    }
    if (lastError) throw new Error(`Could not produce a working script: ${lastError.message}`)
    emit({ kind: 'tool', tool: 'run_script', status: 'ok', detail: `${String(run.value).slice(0, 120)} (${run.ms} ms)` })
    return { ok: true, kind: 'script', path, source: code, output: run.value, attempts, summary: `Wrote and ran ${path}. Output: ${String(run.value).slice(0, 200)}` }
  }

  async function generateWorkflow(request, { signal, path = 'workflow.cedr', runArgs = ['40'] } = {}) {
    let messages = messagesWith(
      { role: 'system', content: WORKFLOW_SYSTEM },
      { role: 'user', content: `Task: ${request}\nReturn one complete runnable workflow file.` }
    )
    let lastError = null
    let code = ''
    let tree = ''
    let run = null
    let attempts = 0
    for (let attempt = 1; attempt <= maxRepairAttempts + 1; attempt += 1) {
      attempts = attempt
      emit({ kind: 'tool', tool: 'model.generate', status: 'running', detail: `Writing typed workflow (attempt ${attempt})` })
      const raw = await callModel(messages, { signal, maxTokens: 460, temperature: 0.2, seed: 30 + attempt })
      if (signal?.aborted) throw abortError()
      code = extractCode(raw)
      if (!/ai-typecheck-ok\?|ai-run/.test(code)) {
        lastError = new Error('Workflow must use ai-typecheck-ok? and ai-run.')
        emit({ kind: 'repair', tool: 'repair', status: 'warn', detail: lastError.message })
        messages.push({ role: 'assistant', content: raw.slice(0, 1000) }, { role: 'user', content: 'Include (import (std ai)), a quoted p"..." workflow, ai-typecheck-ok? and ai-run. Reply with one fenced cedr block.' })
        continue
      }
      workspace.write(path, code)
      emit({ kind: 'tool', tool: 'write_file', status: 'ok', detail: path })
      try {
        emit({ kind: 'tool', tool: 'inspect_workflow', status: 'running', detail: 'Reading typed workflow tree' })
        const inspected = await runtime.inspect(code, { signal })
        tree = String(inspected.value)
        if (!/p\b|prompt|○|□|◆/.test(tree)) throw new Error('Inspect output did not look like a workflow tree.')
        emit({ kind: 'tool', tool: 'inspect_workflow', status: 'ok', detail: 'Workflow tree valid' })
        run = await runtime.run(code, runArgs, { signal })
        if (!/workflow=valid/.test(String(run.value))) throw new Error(`Expected workflow=valid, got: ${String(run.value).slice(0, 120)}`)
        lastError = null
        break
      } catch (error) {
        lastError = error
        emit({ kind: 'tool', tool: 'inspect_workflow', status: 'error', detail: error.message })
        if (attempt > maxRepairAttempts) break
        messages.push(
          { role: 'assistant', content: '```cedr\n' + code + '```' },
          { role: 'user', content: `Checking that workflow failed with: ${error.message}\nFix it and return the complete file in one fenced cedr block.` }
        )
      }
    }
    if (lastError) throw new Error(`Could not produce a working workflow: ${lastError.message}`)
    emit({ kind: 'tool', tool: 'run_script', status: 'ok', detail: `${String(run.value).slice(0, 120)} (${run.ms} ms)` })
    return { ok: true, kind: 'workflow', path, source: code, tree, output: run.value, attempts, summary: `Wrote, inspected and ran ${path}. Output: ${String(run.value).slice(0, 200)}` }
  }

  async function explain(request, { signal, activePath = '', activeContent = '' } = {}) {
    const context = activeContent ? `\n\nActive file: ${activePath}\n${String(activeContent).slice(0, 7000)}` : ''
    emit({ kind: 'tool', tool: 'model.generate', status: 'running', detail: 'Reviewing the workspace' })
    const text = (await callModel(messagesWith(
      { role: 'system', content: 'You are Cedron Lab Lite, a concise technical assistant. Answer in at most three short paragraphs. Base claims on the provided code context and say when something is uncertain.' },
      { role: 'user', content: request + context }
    ), { signal, maxTokens: 260, temperature: 0.2, seed: 41 })).trim()
    emit({ kind: 'tool', tool: 'model.generate', status: 'ok', detail: `${text.length} chars` })
    return { ok: true, kind: 'explain', text, summary: text }
  }

  function normalizeReview(input) {
    if (!input || typeof input !== 'object') throw new Error('Review must be a JSON object.')
    const strings = value => (Array.isArray(value) ? value : []).map(item => cleanText(typeof item === 'string' ? item : item?.text ?? item?.title ?? item?.name ?? item?.idea ?? item?.description ?? '', 220)).filter(Boolean)
    const objects = (value, keys) => (Array.isArray(value) ? value : []).map(item => {
      if (typeof item === 'string') return { [keys[0]]: item }
      if (!item || typeof item !== 'object') return null
      const out = {}
      for (const key of keys) { const alias = key === 'title' ? item.title ?? item.name : key === 'why' ? item.why ?? item.reason ?? item.description : key === 'idea' ? item.idea ?? item.description ?? item.use ?? item.summary : item[key] ?? item.description; out[key] = cleanText(alias ?? (key === 'title' ? item.title ?? item.name : ''), 240) }
      return Object.values(out).some(Boolean) ? out : null
    }).filter(Boolean)
    const report = {
      strengths: strings(input.strengths ?? input.strength ?? input.highlights ?? input.what_is_great ?? input.whatIsGreat).slice(0, 5),
      creativeUses: objects(input.creative_uses ?? input.creativeUses ?? input.uses ?? input.creative ?? input.use_cases ?? input.useCases ?? input.opportunities, ['title', 'audience', 'idea']).slice(0, 5),
      productIdeas: objects(input.product_ideas ?? input.productIdeas ?? input.products ?? input.product_opportunities ?? input.productOpportunities, ['title', 'idea']).slice(0, 5),
      nextBuilds: objects(input.next_builds ?? input.nextBuilds ?? input.builds ?? input.next_steps ?? input.nextSteps ?? input.recommendations, ['title', 'why']).slice(0, 5)
    }
    if (!report.strengths.length && !report.creativeUses.length && !report.productIdeas.length) throw new Error('Review needs strengths and creative uses.')
    return report
  }

  function reviewMarkdown(report) {
    const lines = ['# Cedron Lab Lite project review', '']
    if (report.strengths.length) {
      lines.push('## Strengths', '', ...report.strengths.map(item => `- ${item}`), '')
    }
    if (report.creativeUses.length) {
      lines.push('## Creative uses', '')
      for (const item of report.creativeUses) lines.push(`### ${item.title || 'Use case'}`, '', [item.audience && `**Audience:** ${item.audience}`, item.idea].filter(Boolean).join('  \n'), '')
    }
    if (report.productIdeas.length) {
      lines.push('## Product ideas', '')
      for (const item of report.productIdeas) lines.push(`- **${item.title || 'Idea'}** — ${item.idea}`, '')
    }
    if (report.nextBuilds.length) {
      lines.push('## Next builds', '')
      for (const item of report.nextBuilds) lines.push(`- **${item.title || 'Build'}** — ${item.why}`, '')
    }
    return lines.join('\n').trim() + '\n'
  }

  async function exploreProject(request = 'Explore the project and write a review.', { signal, path = 'project-review.md' } = {}) {
    const files = workspace.snapshot()
    const context = Object.entries(files).slice(0, 8).map(([name, content]) => `--- ${name} ---\n${String(content).slice(0, 2200)}`).join('\n\n')
    let messages = messagesWith(
      { role: 'system', content: EXPLORE_SYSTEM },
      { role: 'user', content: `Project notes:\n${PROJECT_BRIEF}\n\nWorkspace files:\n${context}\n\nRequest: ${request}` }
    )
    let report = null
    let raw = ''
    for (let attempt = 1; attempt <= maxRepairAttempts + 1; attempt += 1) {
      emit({ kind: 'tool', tool: 'model.generate', status: 'running', detail: `Reviewing project and workspace (attempt ${attempt})` })
      const started = performance.now()
      raw = await callModel(messages, { signal, maxTokens: 460, temperature: 0.3, seed: 50 + attempt })
      if (signal?.aborted) throw abortError()
      emit({ kind: 'tool', tool: 'model.generate', status: 'ok', detail: `${raw.length} chars in ${((performance.now() - started) / 1000).toFixed(1)} s` })
      try {
        report = normalizeReview(extractJson(raw))
        break
      } catch (error) {
        emit({ kind: 'repair', tool: 'repair', status: 'warn', detail: error.message })
        if (attempt > maxRepairAttempts) break
        messages = messagesWith(
          { role: 'system', content: EXPLORE_SYSTEM },
          { role: 'user', content: `Project notes:\n${PROJECT_BRIEF}\n\nWorkspace files:\n${context}\n\nRequest: ${request}` },
          { role: 'assistant', content: raw.slice(0, 1200) },
          { role: 'user', content: `That review was not valid JSON: ${error.message}. Reply with one valid JSON object only using the required keys: strengths, creative_uses, product_ideas, next_builds.` }
        )
      }
    }
    if (!report) throw new Error('The model did not return a valid project review after retries.')
    const markdown = reviewMarkdown(report)
    workspace.write(path, markdown)
    emit({ kind: 'tool', tool: 'write_file', status: 'ok', detail: path })
    const count = report.strengths.length + report.creativeUses.length + report.productIdeas.length + report.nextBuilds.length
    return { ok: true, kind: 'explore', report, path, markdown, summary: `Reviewed the project and workspace; wrote ${count} notes to ${path}.` }
  }

  // ------------------------------------------------------------ agent chat
  // A conversational agent: the user talks in natural language; the agent
  // answers or writes files for the user, runs them and fixes errors.
  // Protocol: a reply may carry one fenced ```cedr block whose first line is
  // `; file: <path>` (defaults to the active/new file). Everything outside the
  // fence is the reply text shown in the chat.

  function parseFileReply(text, fallbackPath) {
    const source = String(text ?? '')
    const fences = [...source.matchAll(/```[ \t]*([\w-]*)[ \t]*\r?\n([\s\S]*?)```/g)]
    if (!fences.length) return { reply: source.trim(), code: '', path: '' }
    const chosen = fences.find(match => /^(cedr|cedron-lab|cedron|scheme|lisp)$/i.test(match[1])) || fences[0]
    let body = chosen[2]
    const marker = body.match(/^\s*;\s*file:\s*([^\s]+)\s*$/m)
    const path = marker ? normalizePath(marker[1]) : fallbackPath
    if (marker) body = body.replace(marker[0], '')
    const reply = (source.slice(0, chosen.index) + source.slice(chosen.index + chosen[0].length)).trim()
    return { reply, code: body.trim() + '\n', path }
  }

  function chatContext(activePath) {
    const files = workspace.list()
    const listing = files.length
      ? files.map(name => {
          const content = String(workspace.read(name) ?? '')
          return `--- ${name} (${content.length} chars) ---\n${content.slice(0, 1400)}`
        }).join('\n\n')
      : '(workspace is empty)'
    return `Active file: ${activePath || '(none)'}\nWorkspace files:\n${listing}`
  }

  const CHAT_SYSTEM = `You are the Cedron Lab Lite coding agent. The user talks to you in plain language. You can answer, or write and change files in the workspace for them.
Rules:
- To create or replace a file, reply with the complete file in one fenced code block tagged cedr whose first line is: ; file: <name.cedr>
- Use Cedron, a Lisp-style language: (import "std/list"), (import "std/string"), (import "std/json"), (import "std/orbit/units"), typed workflows with (import (std ai)), (import (std json)) for visual apps. Read inputs from args and return a clear value.
- Never use filesystem, network or OS calls. Keep programs short and deterministic.
- To only answer, reply in plain text with no code block.
- After a file is written it is run for you and the output or error is sent back so you can fix it. Keep replies short.`

  async function chat(history = [], { signal, activePath = '', maxTokens = 480 } = {}) {
    const turns = (Array.isArray(history) ? history : [])
      .filter(item => item && (item.role === 'user' || item.role === 'assistant') && String(item.content ?? '').trim())
      .map(item => ({ role: item.role, content: String(item.content) }))
    if (!turns.length || turns[turns.length - 1].role !== 'user') throw new Error('Send a message first.')
    const fallbackPath = activePath && /\.cedr$/.test(activePath) ? activePath : 'main.cedr'
    const written = []
    const runs = []
    let conversation = [
      { role: 'system', content: CHAT_SYSTEM },
      { role: 'system', content: chatContext(activePath) },
      ...turns.slice(-8)
    ]
    let reply = ''
    for (let step = 1; step <= 3; step += 1) {
      emit({ kind: 'tool', tool: 'model.generate', status: 'running', detail: step === 1 ? 'Thinking' : `Fixing the file (attempt ${step})` })
      const started = performance.now()
      const raw = await callModel(conversation, { signal, maxTokens, temperature: 0.25, seed: 60 + step })
      if (signal?.aborted) throw abortError()
      emit({ kind: 'tool', tool: 'model.generate', status: 'ok', detail: `${raw.length} chars in ${((performance.now() - started) / 1000).toFixed(1)} s` })
      const parsed = parseFileReply(raw, fallbackPath)
      reply = parsed.reply
      if (!parsed.code.trim()) return { ok: true, kind: 'chat', reply, files: written, runs, summary: reply || 'Answered.' }
      let path = parsed.path
      if (!path || path === 'main.cedr') path = fallbackPath
      // Validate before writing: a Cedron file starts with a list form.
      if (!parsed.code.trim().startsWith('(')) {
        conversation.push({ role: 'assistant', content: raw.slice(0, 1200) }, { role: 'user', content: 'That block did not start with a Cedron form. Reply with the complete file in one fenced cedr block whose first line is: ; file: <name.cedr>. Or answer in plain text without a code block.' })
        continue
      }
      workspace.write(path, parsed.code)
      written.push(path)
      emit({ kind: 'tool', tool: 'write_file', status: 'ok', detail: path })
      let run = null
      let error = null
      try {
        emit({ kind: 'tool', tool: 'run_script', status: 'running', detail: path })
        run = await runtime.run(parsed.code, [])
      } catch (caught) {
        error = caught
        emit({ kind: 'tool', tool: 'run_script', status: 'error', detail: caught.message })
      }
      if (run) {
        emit({ kind: 'tool', tool: 'run_script', status: 'ok', detail: `${String(run.value).slice(0, 120)} (${run.ms} ms)` })
        runs.push({ path, output: String(run.value), ms: run.ms })
      }
      const done = `Wrote ${path} and ran it${run ? `: ${String(run.value).slice(0, 200)}` : ''}.${reply ? ` ${reply}` : ''}`.trim()
      if (!error) {
        if (step === 1 || !reply) return { ok: true, kind: 'chat', reply: reply || `Wrote and ran ${path}.`, files: written, runs, summary: done }
        return { ok: true, kind: 'chat', reply, files: written, runs, summary: done }
      }
      conversation.push(
        { role: 'assistant', content: raw.slice(0, 1400) },
        { role: 'user', content: `Running ${path} failed with: ${error.message}\nFix the file and reply with the complete corrected file in one fenced cedr block whose first line is: ; file: ${path}.` }
      )
      emit({ kind: 'repair', tool: 'repair', status: 'warn', detail: error.message })
    }
    return { ok: true, kind: 'chat', reply: reply || 'I could not finish fixing the file.', files: written, runs, summary: reply || 'Stopped.' }
  }

  async function runTask(request, { mode = 'auto', activePath = '', activeContent = '', runArgs = [], signal } = {}) {
    const task = String(request ?? '').trim()
    if (!task) throw new Error('Enter a task first.')
    const kind = classify(task, mode)
    emit({ kind: 'plan', detail: `Mode: ${kind}` })
    let result
    try {
      if (kind === 'explore') {
        result = await exploreProject(task, { signal })
      } else if (kind === 'app') {
        const existing = lastDocs.get(activePath) || null
        result = await generateVisualApp(task, { signal, path: activePath && activePath.endsWith('.cedr') ? activePath : 'app.cedr', existingDoc: activePath === 'app.cedr' ? existing : null })
      } else if (kind === 'workflow') {
        result = await generateWorkflow(task, { signal, path: activePath && /workflow/.test(activePath) ? activePath : 'workflow.cedr', runArgs: runArgs.length ? runArgs : ['40'] })
      } else if (kind === 'explain') {
        result = await explain(task, { signal, activePath, activeContent })
      } else {
        result = await generateScript(task, { signal, path: activePath && activePath !== 'app.cedr' ? activePath : 'script.cedr', runArgs, existingContent: activeContent })
      }
      emit({ kind: 'final', tool: 'final', status: 'ok', detail: result.summary })
      return result
    } catch (error) {
      if (isAbort(error)) {
        emit({ kind: 'final', tool: 'final', status: 'warn', detail: 'Stopped' })
        throw error
      }
      emit({ kind: 'final', tool: 'final', status: 'error', detail: error.message })
      throw error
    }
  }

  return {
    workspace,
    computer,
    runTask,
    chat,
    classify,
    generateVisualApp,
    generateScript,
    generateWorkflow,
    exploreProject,
    explain,
    lastDocs
  }
}
