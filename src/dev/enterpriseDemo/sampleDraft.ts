import data from './identification.json'

export function sampleLocation(focus:string){
  const [,group='P',variant='method',step='1']=focus.match(/^sample-([PQ])(?:-(direct|method)(?:-(\d+))?)?$/)||[]
  const key=(group+'-'+variant) as keyof typeof data
  return {group,variant,step:Number(step),record:data[key],key}
}

export function sampleDraft(focus:string,index:number){
  const {key,record,variant}=sampleLocation(focus)
  const {target:t,rows,originals}=record
  const row=rows[index]
  if(!row)return
  const step=index+1
  const method=variant==='method'?'按步骤辨识':'直接分析'
  const sourceId='sample-'+key+'-'+step
  // The input files have no edition field. Compare the full source snapshot,
  // including exact text and locations, rather than guessing its revision.
  const identity=JSON.stringify([t,key,step,originals,row])
  const title=t.machine+' · '+t.mode+' JSA · '+method+' · 步骤 '+step
  const source=[t.owner,t.site,t.code,t.mode,method,'步骤 '+step,'预置资料首跑',row.keys.join('、')].join(' · ')
  const header=[t.owner,t.code+' · '+title].join('\n')+'\n'
  const body=header+[row.risk,row.advice,'待核 '+row.unknown].join('\n')
  return {sourceId,identity,title,source,header,body}
}

type Sample={sourceId?:string;identity?:string;title:string;source:string;body:string;kind:string}
export function validSample(d:Sample,activeFocus?:string){
  if(!d.identity&&!d.sourceId?.startsWith('sample-'))return true
  if(!d.sourceId||d.kind!=='risk')return false
  const {step,key}=sampleLocation(d.sourceId)
  const original=sampleDraft(d.sourceId,step-1)
  if(!original||original.sourceId!==d.sourceId||original.identity!==d.identity)return false
  if(activeFocus!==undefined&&sampleLocation(activeFocus).key!==key)return false
  const body=d.body.slice(original.header.length).trim()
  if(!body||!d.body.startsWith(original.header)||original.source!==d.source||original.title!==d.title)return false
  return !Object.values(data).some(({target:t})=>t.code!==data[key].target.code&&[t.code,t.machine,t.owner].some(term=>body.includes(term)))
}
