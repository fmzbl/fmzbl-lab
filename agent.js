import {
  createWorkspace,
  createAgentSession,
  createBrowserRuntime,
  createWllamaModel,
  visualDocToCedronScript,
  LOCAL_MODELS,
  modelById
} from './assets/play/cedron-lite.js'
import { renderVisual } from './assets/play/visual-preview.js'

const STORAGE_KEY = 'fmzbl.cedron-lab-lite.v1'
const MODEL_KEY = 'fmzbl.cedron-lab-lite.model.v1'
const FULL_KEY = 'fmzbl.cedron-lab-lite.full.v1'
const LEDGER_KEY = 'fmzbl.cedron-lab-lite.ledger.v1'
const BASE = document.baseURI

const starterDoc = {
  title: 'Release readiness',
  subtitle: 'payments-api 2.8.0 · candidate build 148',
  badge: { text: 'Ready with one warning', tone: 'warn' },
  metrics: [
    { label: 'Checks passed', value: '14 / 15', delta: '2 more than build 147', tone: 'ok' },
    { label: 'Open risks', value: '1', delta: 'Release notes unsigned', tone: 'warn' },
    { label: 'Release notes', value: 'Draft', delta: '4 changes listed', tone: 'neutral' }
  ],
  panels: [
    {
      type: 'checklist', title: 'Release gates',
      items: [
        { label: 'Unit tests', detail: '412 passed, 0 failed in 42 s', status: 'ok' },
        { label: 'Integration tests', detail: '38 passed against staging', status: 'ok' },
        { label: 'Migration dry run', detail: 'Schema 14 to 15 applied cleanly on a copy', status: 'ok' },
        { label: 'Release notes', detail: 'Draft lists 4 changes; awaiting sign-off', status: 'warn' }
      ]
    },
    {
      type: 'bars', title: 'Test duration by suite', unit: 's',
      labels: ['Unit', 'Integration', 'Contract', 'Smoke', 'Load'],
      values: [42, 96, 18, 24, 130]
    },
    {
      type: 'timeline', title: 'Release timeline',
      items: [
        { time: '09:10', title: 'Build 148 cut', detail: 'payments-api 2.8.0 from main@c41f9a2', tone: 'neutral' },
        { time: '09:12', title: 'Test suites passed', detail: '450 unit and integration tests green', tone: 'ok' },
        { time: '09:40', title: 'Release notes drafted', detail: '4 changes listed; sign-off pending', tone: 'warn' }
      ]
    }
  ],
  actions: [
    { id: 'rerun', label: 'Run checks' },
    { id: 'approve', label: 'Approve release', primary: true }
  ]
}

const starterWorkflow = `; Typed AI review workflow with a deterministic local gate.
(import (std ai))

(define review
  '([p"Summarize the change for a release note."]
    (-> p"Check the change for missing tests."
        p"Propose one regression test.")
    (-> p"Check the change for compatibility risk."
        p"Name the affected caller.")))

(define score "(= x (&) |(+ x 2)|)")
(define input (if (null? args) "40" (car args)))

(if (ai-typecheck-ok? review)
    (string-append "workflow=valid score=" (ai-run score input))
    "workflow=invalid")
`


const starterPlugin = `(plugin "panel-check"
  (version "0.1.0")
  (page "Commit guard" ui)
  (hook ui (event value)
    (list "right"
      (list "heading" "Commit guard")
      (list "input" "check" "Commit title" "Check")
      (list "card"
        (list "strong"
          (if (and (string=? event "check")
                   (string-prefix? (trim value) "APP-"))
              "OK"
              "Start with APP-"))))))
`

const starterReadme = `# FMZBL Lab project

FMZBL Lab is a software lab in Montevideo. We build our own stack:
programming languages, agent runtimes and the tools that carry software from
first commit to release.

## Cedron Lab

Cedron Lab is a desktop and terminal workspace for coding agents. Projects hold
agent runs, Scheduler, a task board, time ledger, handoff and a release desk.
Plugins add capabilities, settings, persistent state, hooks and native UI
panels. Public plugin examples include commit-check, release-desk,
change-impact, test-shards, incident-desk and invoice-review.

## Cedron

Cedron is a standalone language and runtime (cedr --safe FILE...). It
has pure modules for lists, strings, JSON, CSV, statistics, CLI tools, tests,
formatting, HTTP and typed AI workflows. Typed workflows use p"..." prompts,
-> branches, ai-typecheck-ok? and ai-run. The std/ui library builds native UI
trees and charts. The same runtime runs in WebAssembly in this browser.

## Cedron Lab Lite

Cedron Lab Lite connects a local browser model to this workspace: it writes files,
runs them in WebAssembly, inspects workflows, renders visual apps, repairs
errors and reviews the project.
`

const DEFAULT_FILES = {
  'app.cedr': visualDocToCedronScript(starterDoc),
  'workflow.cedr': starterWorkflow,
  'README.md': starterReadme
}

const $ = id => document.getElementById(id)
const TEXT_EXT = /\.(cedr|md|markdown|txt|json|jsonl|toml|ya?ml|sh|css|js|html?)$/i

const projectNameEl = $('project-name'), projectMeta = $('project-meta')
const openFolderBtn = $('open-folder'), saveBtn = $('save-file'), downloadBtn = $('download-file'), resetBtn = $('reset-project')
const fileList = $('file-list'), fileCount = $('file-count'), newFileForm = $('new-file-form'), newFileName = $('new-file-name'), folderNote = $('folder-note')
const activeFileEl = $('active-file'), editor = $('editor'), runBtn = $('run-file'), inspectBtn = $('inspect-file'), runStatus = $('run-status'), runOutput = $('run-output')
const preview = $('preview'), previewName = $('preview-name')
const toggleFullBtn = $('toggle-full'), heroFullBtn = $('hero-full'), enableFullBtn = $('enable-full')
const uploadBtn = $('upload-files'), fileUpload = $('file-upload'), exportBtn = $('export-project'), deleteBtn = $('delete-file')
const templateSelect = $('template-select')
const modelPick = $('model-pick'), modelIntro = $('model-intro'), modelSpecs = $('model-specs'), modelHonest = $('model-honest')
const viewSwitch = document.querySelector('.fl-view-switch'), deleteFileBtn = $('delete-file'), fileStats = $('file-stats')
const usageMeter = $('usage-meter'), usageRun = $('usage-run'), usageTotal = $('usage-total'), usageCost = $('usage-cost'), usageSpeed = $('usage-speed')
const modelLineLabel = $('model-line-label'), changeModelBtn = $('agent-change-model')
const ledgerPanel = $('ledger-panel'), ledgerSummary = $('ledger-summary'), ledgerList = $('ledger-list'), exportLedgerBtn = $('export-ledger'), clearLedgerBtn = $('clear-ledger')
const pill = $('agent-pill'), consent = $('agent-consent'), chat = $('agent-chat')
const agentActions = $('agent-actions'), setupBtn = $('agent-setup'), skipBtn = $('agent-skip'), reopenBtn = $('agent-reopen'), declined = $('agent-declined')
const note = $('agent-note'), progress = $('agent-progress'), progressBar = $('agent-progress-bar'), progressValue = $('agent-progress-value'), progressLabel = $('agent-progress-label'), progressDetail = $('agent-progress-detail'), cancelBtn = $('agent-cancel')
const errorBox = $('agent-error'), unloadBtn = $('agent-unload')
const modeButtons = [...document.querySelectorAll('.fl-mode')], chipButtons = [...document.querySelectorAll('.fl-chip')]
const activityList = $('agent-activity'), activityCount = $('activity-count'), messages = $('agent-messages')
const agentForm = $('agent-form'), agentRequest = $('agent-request'), agentHint = $('agent-hint'), agentSend = $('agent-send'), agentStop = $('agent-stop'), agentStatus = $('agent-status')

let activePath = 'app.cedr'
let taskMode = 'chat'
const conversation = []
let model = null
let setupController = null
let taskController = null
let running = false
let folderHandle = null
let folderHandles = new Map()
let dirtyPaths = new Set()
let session = null
let runtimeBusy = false
let selectedModelId = 'lite'
let fullMode = false
let ledger = []
let lastRunStats = null
let editorView = 'split'
try { const savedModel = localStorage.getItem(MODEL_KEY); if (savedModel && LOCAL_MODELS.some(m => m.id === savedModel)) selectedModelId = savedModel } catch { /* optional */ }
try { const savedFull = localStorage.getItem(FULL_KEY); fullMode = savedFull === '1' } catch { /* optional */ }
try { const savedLedger = JSON.parse(localStorage.getItem(LEDGER_KEY) || '[]'); if (Array.isArray(savedLedger)) ledger = savedLedger.slice(0, 30) } catch { ledger = [] }

function decodeResult(value) {
  let out = String(value ?? '')
  if (out.startsWith('"') && out.endsWith('"')) {
    try { out = JSON.parse(out) } catch { /* keep raw */ }
  }
  return out
}

function loadStoredWorkspace() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved && saved.files && typeof saved.files === 'object' && Object.keys(saved.files).length) {
      return { files: saved.files, activePath: typeof saved.activePath === 'string' && saved.files[saved.activePath] ? saved.activePath : Object.keys(saved.files)[0] }
    }
  } catch { /* storage optional */ }
  return null
}

const restored = loadStoredWorkspace()
const workspace = createWorkspace(restored ? restored.files : DEFAULT_FILES, {
  onChange(event) {
    persist()
    if (event.type === 'write' || event.type === 'rename') dirtyPaths.add(event.path)
    renderFileList()
  }
})
if (restored && restored.activePath) activePath = restored.activePath
else if (!workspace.has(activePath)) activePath = workspace.list()[0] || 'app.cedr'
if (!workspace.list().length) workspace.replace(DEFAULT_FILES)

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ files: workspace.snapshot(), activePath })) } catch { /* storage optional */ }
}

const runtime = createBrowserRuntime({ workerUrl: new URL('assets/play/worker.js', BASE).href })

function renderFileList() {
  const files = workspace.list()
  fileList.replaceChildren()
  fileCount.textContent = String(files.length)
  for (const path of files) {
    const li = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = path
    button.title = path
    button.classList.toggle('is-active', path === activePath)
    button.setAttribute('aria-current', path === activePath ? 'true' : 'false')
    button.addEventListener('click', () => selectFile(path))
    li.append(button)
    fileList.append(li)
  }
}


function currentModel() { return modelById(selectedModelId) }

function updateFileStats() {
  if (!fileStats) return
  const content = workspace.has(activePath) ? workspace.read(activePath) : ''
  const lines = content ? content.split('\n').length : 0
  fileStats.textContent = `${lines} lines · ${content.length} chars`
}

function renderModelOptions() {
  if (!modelPick) return
  modelPick.replaceChildren()
  const spec = currentModel()
  for (const item of LOCAL_MODELS) {
    const label = document.createElement('label')
    label.className = 'fl-model-option' + (item.id === selectedModelId ? ' is-selected' : '')
    const input = document.createElement('input')
    input.type = 'radio'; input.name = 'local-model'; input.value = item.id
    input.checked = item.id === selectedModelId
    input.disabled = !!setupController
    input.addEventListener('change', () => {
      if (input.checked) { selectedModelId = item.id; try { localStorage.setItem(MODEL_KEY, item.id) } catch { /* ignore */ } renderModelOptions() }
    })
    const body = document.createElement('span')
    const title = document.createElement('strong'); title.textContent = item.label
    const meta = document.createElement('small'); meta.textContent = `${item.sizeMB} MB · ${item.license} · ${item.contextSize} ctx`
    const note = document.createElement('em'); note.textContent = item.note
    const links = document.createElement('small')
    const a1 = document.createElement('a'); a1.href = item.modelUrl; a1.target = '_blank'; a1.rel = 'noopener'; a1.textContent = 'Model '; a1.classList.add('lab-external')
    const a2 = document.createElement('a'); a2.href = item.licenseUrl; a2.target = '_blank'; a2.rel = 'noopener'; a2.textContent = 'License '; a2.classList.add('lab-external')
    links.append(a1, ' · ', a2)
    body.append(title, meta, note, links)
    label.append(input, body)
    modelPick.append(label)
  }
  modelIntro.textContent = `Cedron Lab Lite runs ${spec.label} in this tab through WebAssembly. Setup downloads ${spec.sizeMB} MB and the wllama 4.1.0 runtime once, then caches the model in this browser.`
  modelSpecs.replaceChildren()
  const rows = [
    ['Model', `${spec.label} · ${spec.sizeMB} MB · ${spec.license}`],
    ['Runtime', 'wllama 4.1.0 (MIT) · jsDelivr · WebAssembly · ' + spec.contextSize + ' token context'],
    ['Scope', spec.id === 'full' ? '~2 GB memory · slow on CPU · GPU recommended · fallible' : spec.id === 'balanced' ? '~1 GB memory · slower on CPU · fallible' : '~1 GB memory · 10–30 s per role · fallible']
  ]
  for (const [k, v] of rows) {
    const div = document.createElement('div'); const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v
    div.append(dt, dd); modelSpecs.append(div)
  }
  if (modelHonest) modelHonest.textContent = `Model scope. ${spec.label} handles short generation and review tasks; it is fallible and has no shell or network access. Local inference is billed by your device, not an API: $0.00. Files are read and written only in this workspace or the folder you connect.`
  setupBtn.textContent = `Set up local model (${spec.sizeMB} MB)`
}

function renderLedger() {
  if (!ledgerList) return
  ledgerList.replaceChildren()
  let tokens = 0
  for (const entry of ledger) {
    tokens += (entry.promptTokens || 0) + (entry.completionTokens || 0)
    const li = document.createElement('li')
    const top = document.createElement('div'); top.className = 'ledger-top'
    const mode = document.createElement('span'); mode.textContent = `${entry.mode || 'task'} · ${entry.model || 'local'}`
    const right = document.createElement('span'); right.textContent = `${entry.promptTokens || 0} in / ${entry.completionTokens || 0} out · ${(entry.ms / 1000).toFixed(1)} s · $0.00`
    top.append(mode, right)
    const req = document.createElement('div'); req.className = 'ledger-req'; req.textContent = entry.request || ''
    li.append(top, req); ledgerList.append(li)
  }
  if (ledgerSummary) ledgerSummary.textContent = `${ledger.length} ${ledger.length === 1 ? 'run' : 'runs'} · ${tokens} tokens · $0.00 local`
}

function renderUsage(runDelta = lastRunStats) {
  const stats = model && typeof model.stats === 'function' ? model.stats() : { promptTokens: 0, completionTokens: 0, totalTokens: 0, lastTokensPerSecond: null }
  if (usageRun) usageRun.textContent = runDelta ? `${runDelta.promptTokens} in · ${runDelta.completionTokens} out` : '0 in · 0 out'
  if (usageTotal) usageTotal.textContent = `${stats.totalTokens || 0} tokens`
  if (usageCost) usageCost.textContent = '$0.00 local'
  if (usageSpeed) usageSpeed.textContent = stats.lastTokensPerSecond ? `${stats.lastTokensPerSecond} tok/s` : '-'
}

function applyFullMode(enabled, { scroll = false } = {}) {
  fullMode = !!enabled
  try { localStorage.setItem(FULL_KEY, fullMode ? '1' : '0') } catch { /* optional */ }
  document.body.classList.toggle('is-full', fullMode)
  for (const el of document.querySelectorAll('[data-full]')) el.hidden = !fullMode
  if (toggleFullBtn) { toggleFullBtn.setAttribute('aria-pressed', String(fullMode)); toggleFullBtn.textContent = fullMode ? 'Full sandbox on' : 'Full sandbox' }
  if (heroFullBtn) { heroFullBtn.setAttribute('aria-pressed', String(fullMode)); heroFullBtn.textContent = fullMode ? 'Full sandbox enabled' : 'Full sandbox' }
  if (enableFullBtn) enableFullBtn.textContent = fullMode ? 'Full sandbox enabled' : 'Enable Full sandbox'
  renderLedger(); renderUsage(); updateFileStats()
  if (fullMode && scroll) document.getElementById('workspace')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

function logLedger(entry) {
  ledger = [entry, ...ledger].slice(0, 30)
  try { localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger)) } catch { /* optional */ }
  renderLedger()
}

function showTreePreview(treeText) {
  if (!fullMode) { showPreviewMessage('Typed AI workflow checked. Open the file to edit it or ask for a visual app.'); return }
  preview.replaceChildren()
  const wrap = document.createElement('div')
  const head = document.createElement('p'); head.className = 'fl-model-line'; head.textContent = 'WORKFLOW TREE'
  const pre = document.createElement('pre'); pre.className = 'fl-tree'; pre.textContent = treeText
  wrap.append(head, pre); preview.append(wrap)
}

async function selectFile(path, { run = true } = {}) {
  if (!workspace.has(path)) return
  activePath = path
  editor.value = workspace.read(path)
  activeFileEl.textContent = path
  previewName.textContent = path
  renderFileList()
  persist()
  runStatus.textContent = 'Ready'
  runOutput.textContent = 'Run the file to see its result.'
  updateFileStats()
  if (run) await runActiveFile()
  else if (!/\.cedr$/i.test(path)) showPreviewMessage('Switch to a Cedron app file or ask Cedron Lab Lite to build one.')
}

function showPreviewMessage(text) {
  const box = document.createElement('div')
  box.className = 'fl-preview-empty'
  box.textContent = text
  preview.replaceChildren(box)
}

async function runActiveFile(args = [], { quiet = false, logAction = '' } = {}) {
  if (runtimeBusy) return
  const source = workspace.read(activePath)
  runtimeBusy = true
  if (!quiet) { runStatus.textContent = 'Running…'; runOutput.textContent = '' }
  try {
    const result = await runtime.run(source, args)
    const decoded = decodeResult(result.value)
    runStatus.textContent = `Complete · ${result.ms} ms`
    runOutput.textContent = decoded || '(no output)'
    if (logAction) addActivity('computer.preview_action', 'ok', logAction)
    let doc = null
    try {
      const parsed = JSON.parse(decoded)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.title && (Array.isArray(parsed.panels) || Array.isArray(parsed.metrics))) doc = parsed
    } catch { /* not a visual document */ }
    if (doc) {
      renderVisual(preview, doc, {
        onAction: async (actionId, fields) => {
          await runActiveFile([JSON.stringify({ action: actionId, fields: fields || {} }), ], { logAction: `${actionId} in ${activePath}` })
        }
      })
    } else {
      showPreviewMessage(/\.cedr$/i.test(activePath) ? 'This file does not return a visual document. Ask Cedron Lab Lite to build a visual app from it.' : 'Visual preview is available for Cedron apps that return JSON.')
    }
  } catch (error) {
    runStatus.textContent = 'Error'
    runOutput.textContent = error.message || String(error)
    if (!quiet) showPreviewMessage('Fix the runtime error, then run again.')
  } finally {
    runtimeBusy = false
  }
}

async function runWorkflowInspect(source) {
  if (runtimeBusy) return
  runtimeBusy = true
  runStatus.textContent = 'Inspecting workflow…'
  try {
    const inspected = await runtime.inspect(source)
    runStatus.textContent = 'Workflow inspected'
    runOutput.textContent = String(inspected.value)
    showTreePreview(String(inspected.value))
  } catch (error) {
    runStatus.textContent = 'Inspect error'
    runOutput.textContent = error.message || String(error)
  } finally {
    runtimeBusy = false
  }
}

function workspaceKind() {
  return /\.md$/i.test(activePath) ? 'notes' : /workflow/i.test(activePath) ? 'workflow' : 'cedron-lab'
}

// ---------------------------------------------------------------- local folder

async function readFolderTree(dirHandle, prefix, files, depth = 0) {
  if (depth > 3 || files.size >= 80) return
  for await (const [name, handle] of dirHandle.entries()) {
    if (['.git', 'node_modules', 'target', 'dist', 'build'].includes(name)) continue
    const path = prefix ? `${prefix}/${name}` : name
    if (handle.kind === 'directory') await readFolderTree(handle, path, files, depth + 1)
    else if (TEXT_EXT.test(name) && files.size < 80) {
      const file = await handle.getFile()
      if (file.size > 262144) continue
      files.set(path, { handle, text: await file.text() })
    }
  }
}

async function openLocalFolder() {
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    const found = new Map()
    await readFolderTree(handle, '', found)
    folderHandle = handle
    folderHandles = new Map([...found.entries()].map(([path, item]) => [path, item.handle]))
    const files = Object.fromEntries([...found.entries()].map(([path, item]) => [path, item.text]))
    dirtyPaths.clear()
    if (Object.keys(files).length) workspace.replace(files)
    projectNameEl.textContent = handle.name
    const nextPath = files['app.cedr'] ? 'app.cedr' : Object.keys(files)[0] || activePath
    if (!Object.keys(files).length) {
      folderNote.textContent = `Connected to ${handle.name}. New files are written to this folder on save or after an agent task.`
      showPreviewMessage('This folder has no supported text files yet. Create a file or ask Cedron Lab Lite to build one.')
    } else {
      await selectFile(nextPath)
      folderNote.textContent = `Connected to ${handle.name}. Agent edits save to disk after each task.`
    }
    projectMeta.textContent = `Folder · ${workspace.list().length} files`
  } catch (error) {
    if (error && error.name === 'AbortError') return
    folderNote.textContent = 'Could not open the folder: ' + (error.message || String(error))
  }
}

async function writeLocalFile(path, content) {
  if (!folderHandle) return
  const parts = path.split('/')
  let dir = folderHandle
  for (let i = 0; i < parts.length - 1; i += 1) dir = await dir.getDirectoryHandle(parts[i], { create: true })
  const handle = await dir.getFileHandle(parts[parts.length - 1], { create: true })
  const writable = await handle.createWritable()
  await writable.write(content)
  await writable.close()
  folderHandles.set(path, handle)
}

async function flushAgentWrites() {
  if (!folderHandle || !dirtyPaths.size) { dirtyPaths.clear(); return }
  const paths = [...dirtyPaths]
  try {
    for (const path of paths) if (workspace.has(path)) await writeLocalFile(path, workspace.read(path))
    dirtyPaths.clear()
    addActivity('computer.write_folder', 'ok', `Saved ${paths.join(', ')} to ${folderHandle.name}`)
    folderNote.textContent = `Connected to ${folderHandle.name}. Last write: ${paths.join(', ')}.`
  } catch (error) {
    addActivity('computer.write_folder', 'error', error.message || String(error))
    folderNote.textContent = 'Folder write failed: ' + (error.message || String(error))
  }
}

// ---------------------------------------------------------------- editor controls

editor.addEventListener('input', () => {
  workspace.write(activePath, editor.value)
  updateFileStats()
})
newFileForm.addEventListener('submit', event => {
  event.preventDefault()
  let name = newFileName.value.trim()
  if (!name) return
  if (!/^[a-z0-9._/-]+$/i.test(name) || name.includes('..')) { projectMeta.textContent = 'Use letters, numbers, dots, dashes or slashes.'; return }
  if (workspace.has(name)) { newFileName.value = ''; selectFile(name); return }
  const isCode = /\.cedr$/i.test(name)
  const content = isCode ? '; New Cedron file\n\n' : name.endsWith('.md') ? `# ${name.replace(/\.md$/i, '')}\n\n` : ''
  workspace.write(name, content)
  newFileName.value = ''
  selectFile(name, { run: false })
  projectMeta.textContent = `Added ${name}`
})
runBtn.addEventListener('click', () => runActiveFile())
inspectBtn.addEventListener('click', () => runWorkflowInspect(workspace.read(activePath)))
resetBtn.addEventListener('click', async () => {
  folderHandle = null
  folderHandles.clear()
  dirtyPaths.clear()
  projectNameEl.textContent = 'Browser project'
  folderNote.textContent = 'Files are stored in this browser. Open a local folder to work on disk.'
  workspace.replace(DEFAULT_FILES)
  await selectFile('app.cedr')
  projectMeta.textContent = 'Browser workspace · restored defaults'
})
saveBtn.addEventListener('click', async () => {
  if (folderHandle) {
    try {
      await writeLocalFile(activePath, workspace.read(activePath))
      projectMeta.textContent = `Saved ${activePath} to ${folderHandle.name}`
    } catch (error) { projectMeta.textContent = 'Save failed: ' + (error.message || String(error)) }
  } else {
    persist()
    projectMeta.textContent = `Saved ${activePath} in this browser`
  }
})
downloadBtn.addEventListener('click', () => {
  const blob = new Blob([workspace.read(activePath)], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = activePath.split('/').pop()
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

// ---------------------------------------------------------------- agent UI

function setPill(text) { pill.textContent = text }

function addActivity(tool, status, detail) {
  const li = document.createElement('li')
  li.dataset.status = status || 'ok'
  const name = document.createElement('span'); name.className = 'tool'; name.textContent = tool
  const text = document.createElement('span'); text.textContent = detail || ''
  li.append(name, text)
  activityList.append(li)
  while (activityList.children.length > 40) activityList.firstElementChild.remove()
  activityList.scrollTop = activityList.scrollHeight
  activityCount.textContent = `${activityList.children.length} ${activityList.children.length === 1 ? 'tool' : 'tools'}`
}

function clearActivity() {
  activityList.replaceChildren()
  activityCount.textContent = '0 tools'
}

function appendMessage(role, content) {
  const box = document.createElement('div')
  box.className = `fl-msg ${role}`
  if (content instanceof Node) box.append(content)
  else box.textContent = String(content)
  messages.append(box)
  messages.scrollTop = messages.scrollHeight
  return box
}

function reportNode(report) {
  const wrap = document.createElement('div')
  wrap.className = 'fl-report'
  const section = (title, items, render) => {
    if (!items || !items.length) return
    const h = document.createElement('h4'); h.textContent = title; wrap.append(h)
    const ul = document.createElement('ul')
    for (const item of items) {
      const li = document.createElement('li')
      render(li, item)
      ul.append(li)
    }
    wrap.append(ul)
  }
  section('Strengths', report.strengths, (li, item) => { li.textContent = item })
  section('Creative uses', report.creativeUses, (li, item) => {
    const b = document.createElement('b'); b.textContent = (item.title || 'Use case') + (item.audience ? ` · ${item.audience}` : '')
    li.append(b, item.idea ? ' — ' + item.idea : '')
  })
  section('Product ideas', report.productIdeas, (li, item) => {
    const b = document.createElement('b'); b.textContent = item.title || 'Idea'
    li.append(b, item.idea ? ' — ' + item.idea : '')
  })
  section('Next builds', report.nextBuilds, (li, item) => {
    const b = document.createElement('b'); b.textContent = item.title || 'Build'
    li.append(b, item.why ? ' — ' + item.why : '')
  })
  return wrap
}

function handleEvent(event) {
  if (event.kind === 'plan') { addActivity('agent.plan', 'ok', event.detail); return }
  if (event.kind === 'tool') { addActivity(event.tool, event.status, event.detail); if (event.status === 'running') agentStatus.textContent = event.detail; return }
  if (event.kind === 'repair') { addActivity('repair', event.status, event.detail); return }
  if (event.kind === 'final') { addActivity('final', event.status, event.detail); return }
}

const modelProxy = { chat: (messagesList, options) => { if (!model) throw new Error('Local model is not loaded.'); return model.chat(messagesList, options) } }
session = createAgentSession({
  workspace, runtime, model: modelProxy,
  preview: { render: async doc => { /* rendered by the page after task completion or run */ } },
  onEvent: handleEvent
})

function resetHint() { agentHint.textContent = `${agentRequest.value.length} / 700 · Ctrl or ⌘ + Enter sends` }

function setTaskMode(mode) {
  taskMode = mode
  for (const button of modeButtons) {
    const active = button.dataset.mode === mode
    button.classList.toggle('is-active', active)
    button.setAttribute('aria-pressed', String(active))
  }
}

for (const button of modeButtons) button.addEventListener('click', () => setTaskMode(button.dataset.mode))
for (const chip of chipButtons) {
  chip.addEventListener('click', () => {
    if (chip.dataset.mode) setTaskMode(chip.dataset.mode)
    agentRequest.value = chip.dataset.prompt || chip.textContent || ''
    resetHint()
    agentRequest.focus()
  })
}
agentRequest.addEventListener('input', resetHint)
agentRequest.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); agentForm.requestSubmit() }
})

function showConsent() {
  consent.hidden = false
  chat.hidden = true
}
function showChat() {
  consent.hidden = true
  chat.hidden = false
  resetHint()
  agentRequest.focus({ preventScroll: true })
}

async function setupModel() {
  if (model || setupController) return
  setupController = new AbortController()
  const controller = setupController
  agentActions.hidden = true
  note.hidden = true
  declined.hidden = true
  errorBox.hidden = true
  progress.hidden = false
  progressBar.value = 0
  progressValue.textContent = '0%'
  progressLabel.textContent = 'Loading runtime…'
  progressDetail.textContent = 'Fetching wllama 4.1.0 from jsDelivr…'
  setupBtn.disabled = true
  skipBtn.disabled = true
  setPill('Preparing model')
  try {
    const loaded = await createWllamaModel({
      model: selectedModelId,
      signal: controller.signal,
      onProgress: p => {
        if (controller.signal.aborted || !p || !p.total) return
        const pct = Math.min(100, Math.round((p.loaded / p.total) * 100))
        progressBar.value = pct
        progressValue.textContent = pct + '%'
        if (p.loaded >= p.total) {
          progressLabel.textContent = 'Loading model into memory…'
          progressDetail.textContent = 'Download complete. Loading the model into memory…'
        } else {
          progressLabel.textContent = 'Downloading model…'
          progressDetail.textContent = `${Math.round(p.loaded / 1e6)} MB of ${Math.round(p.total / 1e6)} MB · cached for next time`
        }
      }
    })
    if (controller.signal.aborted) { try { await loaded.unload() } catch { /* ignore */ } return }
    model = loaded
    setupController = null
    progress.hidden = true
    setPill('Model loaded')
    if (modelLineLabel) modelLineLabel.textContent = `${loaded.spec.label} · running locally · $0.00 local`
    lastRunStats = null
    renderUsage()
    renderModelOptions()
    showChat()
    agentSend.disabled = false
    agentStatus.textContent = 'Ready.'
  } catch (error) {
    const aborted = controller.signal.aborted || (error && (error.name === 'AbortError' || /abort/i.test(String(error))))
    if (setupController === controller) setupController = null
    progress.hidden = true
    agentActions.hidden = false
    note.hidden = false
    setupBtn.disabled = false
    skipBtn.disabled = false
    renderModelOptions()
    setPill('Model off')
    if (aborted) {
      note.textContent = 'Setup cancelled.'
    } else {
      errorBox.hidden = false
      errorBox.textContent = 'Setup failed: ' + (error.message || String(error)).slice(0, 240)
      note.textContent = 'Model not loaded.'
    }
  }
}

function cancelSetup() {
  if (!setupController) return
  const controller = setupController
  setupController = null
  controller.abort()
  progress.hidden = true
  agentActions.hidden = false
  note.hidden = false
  setupBtn.disabled = false
  skipBtn.disabled = false
  renderModelOptions()
  setPill('Model off')
  note.textContent = 'Setup cancelled.'
}

setupBtn.addEventListener('click', setupModel)
cancelBtn.addEventListener('click', cancelSetup)
skipBtn.addEventListener('click', () => {
  setPill('Model off')
  agentActions.hidden = true
  note.hidden = true
  declined.hidden = false
})
reopenBtn.addEventListener('click', () => {
  setPill('Model off')
  declined.hidden = true
  agentActions.hidden = false
  note.hidden = false
  note.textContent = 'Model not loaded.'
})
changeModelBtn.addEventListener('click', async () => {
  if (running) return
  const current = model
  model = null
  if (current) { try { await current.unload() } catch { /* ignore */ } }
  agentSend.disabled = true
  setPill('Model off')
  if (modelLineLabel) modelLineLabel.textContent = 'Local model · $0.00 local'
  showConsent()
  agentActions.hidden = false
  note.hidden = false
  note.textContent = 'Choose a model and set it up.'
  errorBox.hidden = true
  declined.hidden = true
  progress.hidden = true
  renderModelOptions()
})

unloadBtn.addEventListener('click', async () => {
  if (taskController) taskController.abort()
  const current = model
  model = null
  if (current) { try { await current.unload() } catch { /* ignore */ } }
  agentSend.disabled = true
  setPill('Model off')
  showConsent()
  agentActions.hidden = false
  note.hidden = false
  note.textContent = 'Model unloaded. The cached file remains in this browser.'
})

function setRunning(value) {
  running = value
  agentSend.disabled = value || !model
  agentRequest.disabled = value
  agentStop.hidden = !value
  for (const button of modeButtons) button.disabled = value
  for (const chip of chipButtons) chip.disabled = value
}

async function runAgentTask() {
  const request = agentRequest.value.trim()
  if (!request || running) return
  if (!model) { agentStatus.textContent = 'Set up the local model first.'; return }
  setRunning(true)
  clearActivity()
  appendMessage('user', request)
  agentRequest.value = ''
  resetHint()
  agentStatus.textContent = 'Planning task…'
  taskController = new AbortController()
  const started = performance.now()
  const baseStats = model && typeof model.stats === 'function' ? model.stats() : { promptTokens: 0, completionTokens: 0, totalTokens: 0 }
  try {
    const activeContent = workspace.has(activePath) ? workspace.read(activePath) : ''
    let libMode = taskMode
    let taskRequest = request
    if (taskMode === 'fix') {
      const errorContext = runOutput.textContent.slice(0, 1400)
      if (activePath === 'app.cedr') {
        libMode = 'app'
        taskRequest = `Fix and regenerate this visual application. The current app failed or needs repair. Latest runtime output:\n${errorContext}\n\nRequest: ${request}`
      } else {
        libMode = 'script'
        taskRequest = `Fix the Cedron file ${activePath}. Latest runtime output or error:\n${errorContext}\n\nRequest: ${request}`
      }
    } else if (taskMode === 'review') {
      libMode = 'explain'
      taskRequest = `Review the active file ${activePath}. List what works, concrete risks and the highest-impact improvements.\n${request}`
    }
    let result
    if (taskMode === 'chat') {
      conversation.push({ role: 'user', content: taskRequest })
      result = await session.chat(conversation, { signal: taskController.signal, activePath })
      conversation.push({ role: 'assistant', content: result.reply || result.summary || '' })
      if (conversation.length > 16) conversation.splice(0, conversation.length - 16)
      renderFileList()
      if (result.files && result.files.length) {
        const last = result.files[result.files.length - 1]
        if (workspace.has(last)) await selectFile(last, { run: false })
        if (folderHandle) await flushAgentWrites()
      }
      appendMessage('assistant', result.reply || result.summary || 'Done.')
    } else {
      result = await session.runTask(taskRequest, {
        mode: libMode,
        activePath,
        activeContent,
        signal: taskController.signal
      })
    }
    const elapsed = ((performance.now() - started) / 1000).toFixed(1)
    if (result.kind === 'chat') {
      // the reply and any written file were already shown above
    } else if (result.kind === 'app') {
      await selectFile(result.path, { run: false })
      renderVisual(preview, result.doc, {
        onAction: async (actionId, fields) => {
          await runActiveFile([JSON.stringify({ action: actionId, fields: fields || {} })], { logAction: `${actionId} in ${result.path}` })
        }
      })
      runStatus.textContent = 'Rendered'
      runOutput.textContent = JSON.stringify(result.doc, null, 2).slice(0, 6000)
      appendMessage('assistant', `${result.summary}${result.attempts > 1 ? ` (repaired after ${result.attempts} attempts)` : ''}`)
    } else if (result.kind === 'workflow') {
      await selectFile(result.path, { run: false })
      runStatus.textContent = 'Workflow inspected'
      runOutput.textContent = `${result.tree}\n\n${result.output}`
      showTreePreview(result.tree)
      appendMessage('assistant', result.summary)
    } else if (result.kind === 'script') {
      await selectFile(result.path, { run: false })
      runStatus.textContent = 'Complete'
      runOutput.textContent = String(result.output)
      showPreviewMessage('Cedron file updated and executed in WebAssembly.')
      appendMessage('assistant', result.summary)
    } else if (result.kind === 'explore') {
      renderFileList()
      const node = reportNode(result.report)
      appendMessage('assistant', node)
      appendMessage('assistant', `Saved the review to ${result.path}.`)
      if (folderHandle) await flushAgentWrites()
    } else {
      appendMessage('assistant', result.text || result.summary || 'Done.')
    }
    if (result.kind !== 'explore') await flushAgentWrites()
    const afterStats = model && typeof model.stats === 'function' ? model.stats() : baseStats
    lastRunStats = {
      promptTokens: Math.max(0, afterStats.promptTokens - baseStats.promptTokens),
      completionTokens: Math.max(0, afterStats.completionTokens - baseStats.completionTokens),
      totalTokens: Math.max(0, afterStats.totalTokens - baseStats.totalTokens)
    }
    renderUsage(lastRunStats)
    logLedger({
      time: new Date().toISOString(),
      mode: result.kind || taskMode,
      model: model?.spec?.short || currentModel().short,
      request: request.slice(0, 160),
      ok: true,
      ms: Math.round(performance.now() - started),
      promptTokens: lastRunStats.promptTokens,
      completionTokens: lastRunStats.completionTokens,
      cost: '$0.00 local',
      files: result.path ? [result.path] : []
    })
    agentStatus.textContent = `Done in ${elapsed} s.`
  } catch (error) {
    const aborted = taskController && taskController.signal.aborted
    if (aborted || (error && (error.name === 'AbortError' || /abort/i.test(String(error))))) {
      agentStatus.textContent = 'Stopped.'
      appendMessage('assistant', 'Stopped. Edit the request or send another task.')
    } else {
      const message = error && error.message ? error.message : String(error)
      agentStatus.textContent = 'Task failed.'
      appendMessage('error', message)
      const afterErr = model && typeof model.stats === 'function' ? model.stats() : baseStats
      lastRunStats = { promptTokens: Math.max(0, afterErr.promptTokens - baseStats.promptTokens), completionTokens: Math.max(0, afterErr.completionTokens - baseStats.completionTokens), totalTokens: Math.max(0, afterErr.totalTokens - baseStats.totalTokens) }
      renderUsage(lastRunStats)
      logLedger({ time: new Date().toISOString(), mode: taskMode, model: model?.spec?.short || currentModel().short, request: request.slice(0, 160), ok: false, ms: Math.round(performance.now() - started), promptTokens: lastRunStats.promptTokens, completionTokens: lastRunStats.completionTokens, cost: '$0.00 local', files: [] })
      if (folderHandle) await flushAgentWrites()
    }
  } finally {
    taskController = null
    setRunning(false)
    resetHint()
    if (model) agentRequest.focus({ preventScroll: true })
  }
}

agentForm.addEventListener('submit', event => { event.preventDefault(); runAgentTask() })
agentStop.addEventListener('click', () => {
  if (taskController) {
    agentStatus.textContent = 'Stopping…'
    taskController.abort()
  }
})
addEventListener('pagehide', () => { try { model?.unload() } catch { /* ignore */ } })

// ---------------------------------------------------------------- full sandbox actions

const TEMPLATES = {
  orbit: () => ({ name: 'orbit.cedr', content: `; Find two numbers from their sum and difference.
o[(= (+ x y) 10)]o[
  (= (- x y) 4)]o[
  (solve x y)]o` }),
  app: () => ({ name: 'app.cedr', content: visualDocToCedronScript(starterDoc) }),
  workflow: () => ({ name: 'workflow.cedr', content: starterWorkflow }),
  plugin: () => ({ name: 'panel-hook.cedr', content: starterPlugin })
}

for (const button of document.querySelectorAll('.fl-template-btn')) {
  button.addEventListener('click', async () => {
    const kind = button.dataset.template
    if (!TEMPLATES[kind]) return
    const tpl = TEMPLATES[kind]()
    // A second template must not replace a project file with the same name.
    const basename = tpl.name.slice(0, -5)
    let count = 2
    while (workspace.has(tpl.name)) tpl.name = basename + '-' + count++ + '.cedr'
    workspace.write(tpl.name, tpl.content)
    await selectFile(tpl.name)
    projectMeta.textContent = `Added template ${tpl.name}`
  })
}

uploadBtn.addEventListener('click', () => fileUpload.click())
fileUpload.addEventListener('change', async () => {
  const files = [...fileUpload.files].slice(0, 30)
  let loaded = 0
  for (const file of files) {
    if (file.size > 262144) continue
    const name = file.name.replace(/[^a-z0-9._-]+/gi, '-')
    if (!name) continue
    workspace.write(name, await file.text())
    loaded += 1
  }
  fileUpload.value = ''
  if (loaded) { renderFileList(); projectMeta.textContent = `Imported ${loaded} ${loaded === 1 ? 'file' : 'files'}`; addActivity('computer.import_files', 'ok', `${loaded} files`) }
})

exportBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ format: 'cedron-lab-lite-project/1', exportedAt: new Date().toISOString(), files: workspace.snapshot() }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a'); link.href = url; link.download = 'cedron-lab-lite-project.json'; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  projectMeta.textContent = 'Exported project JSON'
})

deleteFileBtn.addEventListener('click', () => {
  if (folderHandle) { projectMeta.textContent = 'Disconnect the folder before deleting workspace files.'; return }
  if (workspace.list().length <= 1) { projectMeta.textContent = 'Keep at least one file in the project.'; return }
  const removed = activePath
  workspace.remove(removed)
  const next = workspace.list()[0]
  if (next) selectFile(next)
  projectMeta.textContent = `Removed ${removed}`
})

for (const button of viewSwitch.querySelectorAll('button')) {
  button.addEventListener('click', () => {
    editorView = button.dataset.view
    const center = document.querySelector('.fl-center')
    center.classList.remove('view-code', 'view-preview')
    if (editorView === 'code') center.classList.add('view-code')
    if (editorView === 'preview') center.classList.add('view-preview')
    for (const item of viewSwitch.querySelectorAll('button')) item.classList.toggle('is-active', item.dataset.view === editorView)
  })
}

toggleFullBtn.addEventListener('click', () => applyFullMode(!fullMode))
if (heroFullBtn) heroFullBtn.addEventListener('click', () => { applyFullMode(true, { scroll: true }) })
if (enableFullBtn) enableFullBtn.addEventListener('click', () => applyFullMode(!fullMode, { scroll: fullMode }))

exportLedgerBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ format: 'cedron-lab-lite-ledger/1', currency: 'USD', localCost: 0, runs: ledger }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a'); link.href = url; link.download = 'cedron-lab-lite-ledger.json'; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})
clearLedgerBtn.addEventListener('click', () => { ledger = []; try { localStorage.removeItem(LEDGER_KEY) } catch { /* optional */ } renderLedger() })
document.getElementById('lite-app').addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveBtn.click() }
})

// ---------------------------------------------------------------- boot

if ('showDirectoryPicker' in window) openFolderBtn.hidden = false
openFolderBtn.addEventListener('click', openLocalFolder)
renderModelOptions()
applyFullMode(fullMode)
renderFileList()
projectMeta.textContent = `Browser workspace · ${workspace.list().length} files`
setTaskMode('chat')
resetHint()
selectFile(activePath)
renderLedger()
renderUsage()

document.querySelector('#open-app').onclick = () => window.openCedron('lab.'+activePath,activePath,editor.value,[])
