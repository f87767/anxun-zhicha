import {workbenchApi} from './workbenchApi'
import { company, type Props } from './model'

export type Mode = 'law' | 'risk' | 'docs' | 'report' | 'general'
export type ModelId = 'local' | 'ark-flash' | 'ark-pro'
export const modelLabels:Record<ModelId,string>={local:'本地 Lite','ark-flash':'云端 Lite','ark-pro':'云端 Pro'}
export type AssistantModel = {id:ModelId; label:string; available:boolean; reason?:string}
export type Material = { version?:string; file_id:string; revision:string; name:string; read_state:string; message:string }
export type Ref = { book_revision?:string; code:string; kind:'sample'|'file'|'law'; title:string; text:string; id?:string;
  version?:string; state?:string; location:string; source?: Material & {table_id?:string;index?:number;sha256:string} }
export type Progress = {
  id:string; stage:'planning'|'selecting'|'search'|'waiting'|'starting'|'thinking'|'writing'|'verifying'|'done'; law:boolean
  backend?:'local'|'cloud'; model_label?:string
  tool?:'search_archive'|'count_catalog'|'list_uploads'|'inspect_citations'|'read_workspace'
  kind?:'answer'|'catalog'|'files'|'citations'|'selection'
  inventory_count?:number; candidate_count?:number; thinking_requested?:boolean; reasoning_tokens?:number|null
  preview?:string
  count:number; law_count:number; law_title:string; article:string; elapsed_ms:number
}
export type Turn = { model_requests?:number; id:string; question:string; answer:string; context:string; refs:Ref[]; created:number; mode:Mode; progress?:Progress; search_scope?:{total:number; searchable:number; groups:number; matches:number; label:string; catalog?:boolean; codes?:string[]; revision?:string} }
export type Grant = {task_id:string; snapshot_id:string; access_token:string; expires_at:string}
const api=workbenchApi+'/tasks'
export class GrantError extends Error {}
export async function loadAssistantModels(signal:AbortSignal):Promise<AssistantModel[]> {
  const response=await fetch(workbenchApi+'/assistant/models',{
    headers:{'X-R6-Lab':'1'},credentials:'omit',redirect:'error',cache:'no-store',
    signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])
  })
  if(!response.ok)throw Error('模型列表暂时不可用')
  const data=await response.json()
  if(!Array.isArray(data.models))throw Error('无法读取模型列表')
  const models:AssistantModel[]=[]
  for(const id of ['local','ark-flash','ark-pro'] as const){
    const item=data.models.find((x:unknown)=>x&&typeof x==='object'&&'id' in x&&x.id===id)
    if(typeof item?.label==='string'&&item.label.trim()&&typeof item.available==='boolean'){
      models.push({id,label:modelLabels[id],available:item.available,reason:typeof item.reason==='string'?item.reason:undefined})
    }
  }
  if(!models.some(m=>m.id==='local'))throw Error('缺少本地模型信息')
  return models
}

export async function request(g:Grant|undefined, path:string, method:string, body?:object, signal?:AbortSignal) {
  const form=body instanceof FormData
  const headers:Record<string,string>={'X-R6-Lab':'1'}
  if (g) {headers.Authorization='Bearer '+g.access_token; headers['X-Snapshot-ID']=g.snapshot_id}
  if (form) headers['Idempotency-Key']=crypto.randomUUID()
  else if (body) headers['Content-Type']='application/json'
  let r:Response
  try {
    r=await fetch(api+(g?'/'+g.task_id:'')+path,{method,headers,body:form?body:body?JSON.stringify(body):undefined,
      credentials:'omit',redirect:'error',cache:'no-store',keepalive:method==='DELETE'&&path==='',signal:signal??AbortSignal.timeout(245000)})
  } catch (e) {
    if(e instanceof DOMException && e.name==='TimeoutError') throw Error('请求超时，请稍后重试。')
    throw Error('暂时无法连接助手，请检查服务后重试。') }
  const result=await r.json()
  if(result.error==='stale_reference') throw Error('该轮引用的资料版本已经改变，请重新提问并核对原文。')
  if(result.error==='stopped') throw Error('已停止本次处理，可修改问题或重试。')
  if ([403,409,410].includes(r.status) && result.error!=='busy') throw new GrantError('授权范围已改变，请重新开始会话。')
  if(!r.ok) throw Error(result.message||'本次未完成，请稍后重试。')
  if(g&&!result.closed&&(result.task_id!==g.task_id||(!path.startsWith('/files')&&result.snapshot_id!==g.snapshot_id)))
    throw new GrantError('当前资料范围已变更。')
  return result
}
export function makeTask():Promise<Grant>{
  return request(undefined,'','POST',{scope:'temporary'})
}
export const filename=(f:Material)=>'/files/'+encodeURIComponent(f.file_id)+'?revision='+encodeURIComponent(f.revision)
export function related(p:Props,q:string,c:string) {
  const text=(q+' '+c).replace(/\s/g,'')
  const items=[...(p.mods.includes('H')?p.hazards:[]),...(p.mods.includes('R')?p.risks:[])]
  const chosen=items.filter(d=>text.includes(d.id))
  const linked=chosen.length?chosen:items.filter(d=>text.includes(d.device.replace(/\s/g,''))).reverse().slice(0,3)
  const records=linked.map(d=>({id:d.id,title:d.title,location:d.id+' · '+d.area+' '+d.device,
    text:'desc' in d?d.status+'。'+d.desc:d.level+'。'+d.control+'，检查状态'+d.check}))
  const docs=p.docs.filter(d=>!d.uploaded && d.kind==='ent' && (text.includes(d.id) || text.includes(d.code) ||
    linked.some(v=>v.docId===d.id) || [...text].some((_,i)=>i+1<text.length&&
      (d.name+d.body).replace(/\s/g,'').includes(text.slice(i,i+2)))))
  return [...records,...docs.map(d=>({id:d.id,title:d.name,location:d.code+' · '+d.version+' · '+d.status,text:d.body}))]
    .slice(0,8).map(d=>({...d,location:company+' · '+d.location,text:d.text.slice(0,750)}))
}
export async function original(g:Grant,r:Ref) {
  if(!r.source) return [{loc:r.location,text:r.text}]
  const f=r.source, extra=f.table_id?'&table_id='+encodeURIComponent(f.table_id)+'&start='+f.index:''
  const result=await request(g,filename(f)+extra,'GET')
  const raw=result.source
  if(raw.sha256!==f.sha256||raw.revision!==f.revision||result.snapshot_id!==g.snapshot_id) throw new GrantError('资料已变更，请重新核对。')
  const list:{loc:string;text:string}[]= f.table_id?raw.rows.map((x:{index:number;values:unknown})=>
    ({loc:x.index===f.index?r.location:'记录 '+x.index,text:JSON.stringify(x.values)})):
    raw.parts.map((x:{location:string;text:string})=>({loc:x.location,text:x.text}))
  const idx=list.findIndex(x=>x.loc===r.location && x.text===r.text)
  if(idx<0) throw Error('未能核实该原文位置。')
  return list.slice(Math.max(0,idx-3),idx+4)
}
export function saveDoc(data:string) {
  const bytes=Uint8Array.from(atob(data),x=>x.charCodeAt(0))
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}))
  const a=document.createElement('a')
  a.href=url; a.download='安全核查报告-待复核.docx'
  a.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),3000)
}
