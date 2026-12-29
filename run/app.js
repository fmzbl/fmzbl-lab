import {renderVisual} from '/assets/play/visual-preview.js'
const output=document.querySelector('#output')
const app=JSON.parse(localStorage.getItem('cedron.app.'+location.hash.slice(1)))
window.onhashchange=()=>location.reload()
function message(text){
  const pre=document.createElement('pre')
  pre.textContent=text
  output.replaceChildren(pre)
}
let worker,timer
function execute(args){
  worker?.terminate()
  clearTimeout(timer)
  worker=new Worker('/assets/play/worker.js',{type:'module'})
  message('Running…')
  timer=setTimeout(()=>{worker.terminate();message('Execution timed out.')},12000)
  worker.onmessage=({data})=>{
    if(data.ready)return
    clearTimeout(timer)
    worker.terminate()
    let value=data.value
    if(data.error)return message(data.error)
    try {
      if(value.startsWith('"'))value=JSON.parse(value)
      const doc=JSON.parse(value)
      if(doc.title && (Array.isArray(doc.panels)||Array.isArray(doc.metrics))){
        output.replaceChildren()
        if(!Array.isArray(doc.panels))doc.panels=[]
        renderVisual(output,doc,{onAction:(action,fields)=>execute([JSON.stringify({action,fields:fields||{}})])})
        return
      }
    } catch {}
    message(value)
  }
  worker.postMessage({source:app.source,args})
}
if(app){
  document.title=document.querySelector('#name').textContent=app.title
  document.querySelector('#restart').onclick=()=>execute(app.args)
  execute(app.args)
}else{
  document.querySelector('#restart').disabled=true
  message('No local project found. Choose “Open as app” in Cedron or Cedron Lab Lite in this browser.')
}
