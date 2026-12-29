import init,{run} from '/assets/play/runtime.js'
const source = Promise.all([init(),fetch('folio.cedr').then(r=>r.text())])
self.onmessage = async ({data:{id,args}}) => {
  try {
    const result = JSON.parse(JSON.parse(run((await source)[1],args)))
    postMessage({id,result})
  } catch(error) { postMessage({id,error:String(error)}) }
}
