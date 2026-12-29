// Keep the publisher's reference data separate from the executable model.
export function readTables(states,priorities){
  const lines=text=>text.trim().split(/\r?\n/).slice(1).map(row=>row.split(','))
  return {
    states:lines(states).map(([name,pop,seats])=>({name,pop:+pop,seats:+seats})),
    priorities:lines(priorities).map(([rank,name,seat])=>({rank:+rank,name,seat:+seat}))
  }
}

export function verify({states,priorities},output){
  const [counts,order,gains,changes]=JSON.parse(output.replaceAll('(','[').replaceAll(')',']').replaceAll(' ',','))
  if(states.length!==50||counts.length!==50||gains.length!==50||priorities.length!==395||order.length!==395||
     states.some((s,i)=>s.seats!==counts[i])||
     priorities.some(({rank,name,seat},i)=>rank!==51+i||states[order[i][0]].name!==name||seat!==order[i][1])||
     changes.join()!=='89,26,20')throw Error('Results differ from reference data')
  return states.map((s,i)=>{
    const other=priorities.findLast(row=>row.rank<=435&&row.name!==s.name)
    const q=BigInt(states.find(t=>t.name===other.name).pop)
    const test=n=>BigInt(s.pop+n)**2n*BigInt(other.seat*(other.seat-1))>q*q*BigInt(s.seats*(s.seats+1))
    if(!Number.isSafeInteger(gains[i])||gains[i]<1||!test(gains[i])||test(gains[i]-1))throw Error('Invalid threshold')
    return {...s,gain:gains[i],other:other.name}
  })
}

export function boundary(mode,n){
  const ny=20215751+(mode===1?0:n)
  const mn=5709752-(mode===0?0:n)
  const diff=BigInt(ny)**2n*56n-BigInt(mn)**2n*702n
  return {ny,mn,diff,winner:diff>0n?'New York':diff<0n?'Minnesota':'Tie'}
}
