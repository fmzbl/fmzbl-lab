const $ = id => document.getElementById(id)
const prefix = 'folio.project.'
const worker = new Worker('worker.js',{type:'module'})
const fields = ['title','draft','goal','sessions']
let project, key, revision=0, timer, markdown, previous
function resize(){
  $('title').style.height='auto'
  $('title').style.height=$('title').scrollHeight+'px'
}
function options(){
  $('projects').replaceChildren()
  for(const k of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
    $('projects').add(new Option(JSON.parse(localStorage[k]).title || 'Untitled',k.slice(prefix.length)))
  }
  $('projects').value=key.slice(prefix.length)
}
function save(){
  for(const field of fields) project[field]=$(field).value
  document.title=(project.title||'Untitled')+' · Folio'
  try {
    if(previous !== localStorage.getItem(key)){
      key=prefix+crypto.randomUUID()
      history.replaceState(null,'','#'+key.slice(prefix.length))
      alert('This project changed in another tab. Your edits will be saved as a separate project.')
    }
    const value=JSON.stringify(project)
    localStorage.setItem(key,value)
    previous=value
    $('status').textContent='Saved locally'
    if($('projects').selectedOptions[0]?.text !== (project.title||'Untitled') || $('projects').value!==key.slice(prefix.length)) options()
  } catch { $('status').textContent='Storage unavailable · export before leaving' }
  revision++
  clearTimeout(timer)
  $('export').disabled=true
  if(!$('goal').checkValidity() || !$('sessions').checkValidity()){
    $('pace').textContent='Enter a valid goal and session count.'
    return
  }
  timer=setTimeout(()=>{
    const tasks=project.tasks.map(t=>'- ['+(t.done?'x':' ')+'] '+t.text).join('\n')
    worker.postMessage({id:revision,args:[project.title,project.draft,tasks,project.goal,project.sessions]})
  },180)
}
worker.onmessage=({data:{id,result,error}})=>{
  if(id!==revision)return
  if(error){$('pace').textContent=error;return}
  markdown=result.markdown
  $('export').disabled=false
  $('count').textContent=result.words.toLocaleString()+' of '+result.target.toLocaleString()+' words'
  $('progress').max=result.target
  $('progress').value=result.words
  $('pace').textContent=result.remaining ? result.plan[0].toLocaleString()+' words this session' : 'Word goal reached'
}
worker.onerror=()=>{$('pace').textContent='Cedron could not load. Reload to retry.'}
function tasks(){
  $('tasks').replaceChildren()
  for(const t of project.tasks){
    const row=document.createElement('div'), label=document.createElement('label'), box=document.createElement('input'), text=document.createElement('span'), remove=document.createElement('button')
    row.className='item'
    box.type='checkbox'
    box.checked=t.done
    box.onchange=()=>{t.done=box.checked;save()}
    text.textContent=t.text
    remove.textContent='×'
    remove.setAttribute('aria-label','Remove '+t.text)
    remove.onclick=()=>{project.tasks.splice(project.tasks.indexOf(t),1);tasks();save()}
    label.append(box,text)
    row.append(label,remove)
    $('tasks').append(row)
  }
}
function load(create=false){
  let id=location.hash.slice(1)
  if(create) id=""
  if(!id && !create) id=Object.keys(localStorage).find(k=>k.startsWith(prefix))?.slice(prefix.length)
  key=prefix+(id||crypto.randomUUID())
  previous=localStorage.getItem(key)
  if(id && !previous){
    alert('This bookmark belongs to another browser or the project was removed.')
    return load(true)
  }
  history.replaceState(null,'','#'+key.slice(prefix.length))
  project=JSON.parse(previous)||{title:'',draft:'',tasks:[],goal:'3000',sessions:'5'}
  for(const field of fields) $(field).value=project[field]
  $('task').value=''
  tasks();options();resize();save()
}
$('projects').onchange=()=>location.hash=$('projects').value
$('create').onclick=()=>{history.pushState(null,'',location.pathname);load(true);$('title').focus()}
window.onhashchange=()=>load()
window.onresize=resize
for(const field of fields) $(field).oninput=()=>{resize();save()}
document.querySelector('form').onsubmit=e=>{
  e.preventDefault()
  const text=$('task').value.trim()
  if(text) project.tasks.push({text,done:false})
  $('task').value=''
  tasks();save()
}
$('export').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([markdown],{type:'text/markdown'}))
  a.download=(project.title||'Untitled')+'.md'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
load()
