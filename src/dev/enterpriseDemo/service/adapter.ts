import {workbenchApi} from '../workbenchApi'
import { ServiceError, validateReceipt, type Scope, type Access, type Batch,
  type Snapshot, type Source, type Item, type Plan, type Row, type Receipt, type Preview } from './contract'
import { anchorSource, checkedReport, enabledProducts, type Citation, type Decision } from './control'

// Fixed origin from the local lab contract. Never derive an upload target from a URL,
// browser storage, or an API response. This module is excluded from live and legacy fixture builds.
const base = typeof __WORKBENCH__ !== 'undefined' && __WORKBENCH__ ? workbenchApi : __R603_CLOSE_DEV__ ? 'http://127.0.0.1:18118/r6/v1' :
  __R603_DEV__ ? 'http://127.0.0.1:18116/r6/v1' : 'http://127.0.0.1:18112/r6/v1'
type Dict = Record<string, unknown>
function requireOk(condition: unknown): asserts condition {
  if (!condition) throw new ServiceError('服务回执缺失或与当前授权范围不一致，已停止展示。')
}
function obj(v: unknown): Dict {
  requireOk(v && typeof v === 'object' && !Array.isArray(v))
  return v as Dict
}
function list(v: unknown) { requireOk(Array.isArray(v)); return v as unknown[] }
function str(v: unknown) { requireOk(typeof v === 'string' && v.length); return v }
function texts(v: unknown) { return list(v).map(str) }
function count(v: unknown) { requireOk(typeof v === 'number' && Number.isSafeInteger(v) && v >= 0); return v }
function id(v: unknown) { const s=str(v); requireOk(/^[a-f0-9]{32}$/.test(s)); return s }
function order(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(order)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,order(x)]))
  return v
}

type Task = { id: string; scope: Scope; token: string; expires: number; controlAnalysis:boolean; plan?: {id:string; fingerprint:string} }
// Only a handle is retained during navigation in this document. No local storage,
// deep links, downloadable originals or cached receipts.
const current = new Map<Scope,Task>()
export const forget = (scope:Scope) => { current.delete(scope) }
export const hasTask = (scope:Scope) => current.has(scope)
export const forgetAll = () => current.clear()

async function call(signal:AbortSignal, path:string, method='GET', body?:FormData|Dict,
  task?:Task, snapshotId?:string, batchKey?:string): Promise<Dict> {
  if (task) {
    if (task.expires <= Date.now()) throw new ServiceError('任务已过期，请重新选件。',false,true)
    requireOk(current.get(task.scope)===task)
  }
  const headers:Record<string,string>={'X-R6-Lab':'1'}
  if (task) headers.Authorization = 'Bearer ' + task.token
  if (snapshotId) headers['X-Snapshot-ID']=snapshotId
  if (batchKey) headers['Idempotency-Key']=batchKey
  const multipart = body instanceof FormData
  if (body && !multipart) headers['Content-Type']='application/json'
  const timeout = AbortSignal.timeout(path==='/analysis' && method==='POST' ? 450000 : 30000)
  try {
    const response = await fetch(base + (task ? '/tasks/' + task.id : '') + path, {
      headers, method, body: multipart ? body : body && JSON.stringify(body),
      credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',redirect:'error',
      signal:AbortSignal.any([signal,timeout]),
    })
    const payload:unknown = await response.json().catch(()=>null)
    if (!response.ok) {
      const code = response.status
      if ([401,403,404,410].includes(code))
        throw new ServiceError(code===410?'任务已关闭或过期，请重新选件。':'读取授权已失效或来源不可见，请重新核对权限。',false,true)
      if (code===409) throw new ServiceError('任务快照已变化，本次请求已停止。请刷新授权范围。')
      const e=payload && typeof payload==='object' ? obj(payload) : {}
      const issues = code===422 && Array.isArray(e.issues) ? e.issues.filter(x=>typeof x==='string').join('；') : ''
      const msg = typeof e.message==='string' ? e.message : '服务未完成请求'
      throw new ServiceError([msg,issues].filter(Boolean).join(' '),code>=500)
    }
    const data = obj(payload)
    requireOk(!('error' in data) && (!('mode' in data) || data.mode==='local_demo'))
    if (task) {
      requireOk(current.get(task.scope)===task && Date.now()<task.expires)
      if (data.closed!==true) {
        requireOk(data.task_id===task.id && data.scope===task.scope && Date.parse(str(data.expires_at))>Date.now())
        id(data.snapshot_id)
        if (snapshotId && method!=='DELETE' && path!=='/files') requireOk(data.snapshot_id===snapshotId)
      }
    }
    signal.throwIfAborted()
    return data
  } catch (error) {
    if (signal.aborted || error instanceof ServiceError) throw error
    throw new ServiceError(timeout.aborted?'服务响应超时，已停止本次核对。':'本地服务未连接。请确认本机实验服务已启动，再重新连接。',true)
  }
}

export async function connect(scope:Scope, signal:AbortSignal):Promise<Access> {
  const data=await call(signal,'/capabilities')
  const f=obj(data.features), limits=obj(data.limits)
  requireOk(data.contract==='SWA-R6-02' && data.mode==='local_demo' && f.inventory===true &&
    f.automatic_archive===false && f.enterprise_authentication===false && data.model_requests===0)
  if (scope==='external_readonly' && f.external_readonly!==true)
    throw new ServiceError('服务未授予外部台账核对权限。',false,true)
  const maxFiles=count(limits.files_per_batch), maxFileBytes=count(limits.bytes_per_file)
  const maxTaskBytes=count(limits.bytes_per_task)
  const maxTaskFiles=Math.min(count(limits.files_per_task),scope==='temporary'?Infinity:count(limits.ledger_files))
  requireOk(maxFiles && maxFileBytes && maxTaskFiles && maxTaskBytes)
  return {scope,notice:str(data.notice),maxFiles,maxFileBytes,maxTaskBytes,maxTaskFiles,
    controlAnalysis:__R603_DEV__ && scope==='temporary' && f.control_analysis===true,
    retain: '任务最长保留 ' + count(limits.ttl_seconds)/60 + ' 分钟'}
}

function taskFor(scope: Scope, s?: Snapshot) {
  const t=current.get(scope)
  if (!t || (s && s.task_id!==t.id)) throw new ServiceError('任务授权已变化，请重新进入。',false,true)
  return t
}

export async function create(scope: Scope, signal:AbortSignal, modules:readonly string[]=[]) {
  const products=enabledProducts(modules)
  const request=__R603_DEV__ && scope==='temporary' ? {scope,products} : {scope}
  const data=await call(signal,'/tasks','POST',request)
  const expires=Date.parse(str(data.expires_at))
  requireOk(data.scope===scope && expires>Date.now() && id(data.snapshot_id))
  signal.throwIfAborted()
  const controlAnalysis=__R603_DEV__ && scope==='temporary' && !!products.length && data.control_analysis===true
  current.set(scope,{scope,id:id(data.task_id),token:str(data.access_token),expires,controlAnalysis})
  return inventory(scope,signal)
}

function normalize(data:Dict, scope:Scope):Snapshot {
  const summary=obj(data.summary)
  requireOk(data.scope===scope && data.model_requests===0)
  const tables:Dict[]=[]
  const files:Item[]=list(data.files).map(raw=>{
    const f=obj(raw), views=list(f.tables).map(obj)
    tables.push(...views)
    const read=str(f.read_state)
    requireOk(['unread','original_only','partial','text','table','empty','failed','over_limit'].includes(read))
    return {file_id:id(f.file_id), bytes:count(f.bytes), revision:id(f.revision), name:str(f.name), read_state:read as Item['read_state'],
      sha256:typeof f.sha256==='string' ? f.sha256 : undefined,
      review_state:str(f.review_state),flags:texts(f.flags),duplicate_of:f.duplicate_of===null?null:id(f.duplicate_of),
      evidence:str(f.evidence),reason:str(f.message),usable:read==='table' && f.statistics_eligible===true,
      tables:views.map(t=>({id:str(t.table_id),label:str(t.locator)}))}
  })
  const selected=count(summary.selected)
  const ids=new Set(files.map(f=>f.file_id))
  requireOk(selected===files.length && selected===ids.size && files.every(f=>!f.duplicate_of || ids.has(f.duplicate_of)))
  requireOk(summary.readable===files.filter(f=>['text','table'].includes(f.read_state)).length &&
    summary.empty===files.filter(f=>f.read_state==='empty').length &&
    summary.copies===files.filter(f=>f.duplicate_of).length &&
    count(summary.distinct_contents)+count(summary.copies)===selected &&
    count(summary.distinct_readable)<=count(summary.readable) &&
    summary.review_pending===files.filter(f=>f.review_state==='pending').length)
  const merged = (read:(t:Dict)=>string[]) => [...new Set(tables.flatMap(read))].sort()
  const field=(name:string)=>merged(t=>texts(obj(t.domains)[name] ?? []))
  const common=(name:string)=>tables.length>0 && tables.every(t=>texts(t.fields).includes(name))
  const entities=merged(t=>texts(t.entities))
  const options = scope==='external_readonly' && tables.length ? {
    tables:tables.map(t=>str(t.table_id)),entities, months:merged(t=>texts(t.observed_months)),
    dateFields:common('发现日期')?['发现日期']:[], specialties:field('检查专业'), statuses:field('状态'), platforms:field('来源平台'),
    keys:common('来源平台') && common('隐患编号') ? [['来源平台','隐患编号']]:[],
    columns:['来源平台','隐患编号','检查专业','状态'].filter(common)
  }:undefined
  const suggestions=list(data.suggestions).map(obj).map(v=>({action:str(v.action),basis:texts(v.basis),gap:str(v.gap)}))
  requireOk(suggestions.every(v=>v.basis.every(k=>ids.has(k))))
  return {
    task_id:id(data.task_id),snapshot_id:id(data.snapshot_id),scope,entity:entities.join('、'),
    controlAnalysis:__R603_DEV__ && data.control_analysis===true && taskFor(scope).controlAnalysis,
    expires:Date.parse(str(data.expires_at)),confirmed:data.confirmed_plan_id?id(data.confirmed_plan_id):undefined,
    files,options,suggestions,
    summary:{ selected,readable:count(summary.readable),distinct_readable:count(summary.distinct_readable),
      distinct_contents:count(summary.distinct_contents),copies:count(summary.copies),empty:count(summary.empty),
      review_pending:count(summary.review_pending) }
  }
}

export async function inventory(scope:Scope,signal:AbortSignal) {
  return normalize(await call(signal,'/inventory','GET',undefined,taskFor(scope)),scope)
}

export async function upload(s:Snapshot,batch:Batch,signal:AbortSignal) {
  const form=new FormData()
  for (const {file} of batch.entries) form.append('files',file,file.name)
  const data=await call(signal,'/files','POST',form,taskFor(s.scope,s),s.snapshot_id,batch.id)
  const snapshot=normalize(data,s.scope)
  const accepted=texts(data.accepted)
  requireOk(snapshot.snapshot_id!==s.snapshot_id && accepted.length===batch.entries.length &&
    snapshot.files.length===s.files.length+accepted.length && new Set(accepted).size===accepted.length &&
    accepted.every((k,i)=>!s.files.some(f=>f.file_id===k) &&
      snapshot.files.some(f=>f.file_id===k && f.bytes===batch.entries[i].file.size)))
  return {snapshot,accepted}
}

export async function remove(s:Snapshot,file:Item,signal:AbortSignal) {
  const data=await call(signal,'/files/'+file.file_id+'?revision='+file.revision,'DELETE',undefined,taskFor(s.scope,s),s.snapshot_id)
  const updated=normalize(data,s.scope)
  requireOk(updated.snapshot_id!==s.snapshot_id && !updated.files.some(f=>f.file_id===file.file_id))
  return updated
}

export async function close(s:Snapshot,signal:AbortSignal) {
  const data=await call(signal,'','DELETE',undefined,taskFor(s.scope,s),s.snapshot_id)
  requireOk(data.closed===true)
  forget(s.scope)
}

export async function source(s:Snapshot, f:Item, signal:AbortSignal, table?:string, start=0, row?:Row, cite?:Citation):Promise<Source> {
  const qs=new URLSearchParams({revision:f.revision})
  if (table) {
    requireOk(f.tables.some(t=>t.id===table))
    qs.set('table_id',table)
    qs.set('start',String(start))
  }
  const data=await call(signal,'/files/'+f.file_id+'?'+qs,'GET',undefined,taskFor(s.scope,s),s.snapshot_id)
  const item=obj(data.source)
  requireOk(item.file_id===f.file_id && item.revision===f.revision && item.name===f.name)
  if (cite) return anchorSource(cite,item)
  const parts=list(item.parts).map(obj).map(p=>str(p.location)+'　'+str(p.text))
  if (table) {
    requireOk(item.table_id===table)
    const entries=list(item.rows).map(obj)
    const view=row?entries.filter(x=>x.index===row.index):entries
    if (row) requireOk(view.length===1 && row.file===f.file_id && row.table===table)
    const lines=view.map(v=> '原行 '+ count(v.index) + '\n'+JSON.stringify(v.values,null,2))
    return {label:row?.location || str(item.locator),table,text:lines.join('\n\n') || '已到当前表末尾',
      next:!row && entries.length===10?count(entries[9].index)+1:undefined}
  }
  return {label:f.name,text:parts.join('\n\n') || (item.metadata ? JSON.stringify(item.metadata,null,2) : str(item.message))}
}

type AnalysisRequest = {question:string} | {candidate_id:string; decision:Decision}

export async function analysis(s:Snapshot, signal:AbortSignal, request?:AnalysisRequest) {
  const t=taskFor(s.scope,s)
  requireOk(__R603_DEV__ && s.scope==='temporary' && s.controlAnalysis && t.controlAnalysis)
  const decision=request && 'candidate_id' in request
  const path=decision ? '/analysis/decision' : '/analysis'
  const data=await call(signal,path,request?'POST':'GET',request,t,s.snapshot_id)
  const report=checkedReport(s,data,__R603_CLOSE_DEV__)
  if (request) {
    requireOk(report)
    if ('candidate_id' in request) {
      requireOk(report.candidates.some(c=>c.id===request.candidate_id && c.state===request.decision))
    } else {
      requireOk(report.question.trim()===request.question.trim())
    }
    const current=await inventory(s.scope,signal)
    requireOk(current.snapshot_id===s.snapshot_id && current.controlAnalysis)
  }
  return report
}

function rulesOf({tables,task_id,snapshot_id,scope,...rules}:Plan) {
  return JSON.stringify(order(rules))
}

function checkMappings(s:Snapshot,plan:Plan,raw:unknown) {
  const mapped = list(raw).map(obj)
  requireOk(mapped.length && new Set(mapped.map(m=>m.table_id)).size===mapped.length)
  return mapped.map(m=>{
    const f=s.files.find(x=>x.file_id===m.file_id && x.revision===m.revision && x.name===m.name)
    const table=f?.tables.find(t=>t.id===m.table_id)
    requireOk(f && table && plan.tables.includes(table.id))
    const filters=list(m.filters).map(obj)
    requireOk(filters.length===plan.filters.length && plan.filters.every(v=>filters.some(z=>
      z.field===v.field && JSON.stringify(z.values)===JSON.stringify(v.values))))
    const columns=texts(m.display_columns)
    requireOk(plan.display_columns.every(v=>columns.includes(v)))
    return f.name+' · '+table.label+' · '+columns.join('、')
  })
}

export function reusable(s:Snapshot,plan:Plan) {
  const prior=current.get(s.scope)?.plan
  return !!prior && prior.id===s.confirmed && prior.fingerprint===rulesOf(plan)
}

export async function prepare(s:Snapshot,plan:Plan,signal:AbortSignal):Promise<Preview> {
  requireOk(s.scope==='external_readonly' && s.snapshot_id===plan.snapshot_id && s.task_id===plan.task_id)
  const t=taskFor(s.scope,s)
  t.plan=undefined
  const fingerprint=rulesOf(plan)
  const check=await call(signal,'/plans','POST',{...plan},t,s.snapshot_id)
  requireOk(check.confirmed===false && JSON.stringify(order(check.plan))===fingerprint)
  const covered=texts(check.proven_months)
  requireOk(covered.every(m=>plan.months.includes(m)))
  return {id:id(check.plan_id),task_id:s.task_id,snapshot_id:s.snapshot_id,fingerprint,covered,
    mappings:checkMappings(s,plan,check.mappings)}
}

export async function execute(s:Snapshot,plan:Plan,preview:Preview|undefined,signal:AbortSignal,stage:(v:string)=>void):Promise<Receipt> {
  requireOk(s.scope==='external_readonly' && s.snapshot_id===plan.snapshot_id && s.task_id===plan.task_id)
  const t=taskFor(s.scope,s)
  const post=(path:string,data:Dict)=>call(signal,path,'POST',data,t,s.snapshot_id)
  const {task_id,snapshot_id}=plan
  const fingerprint=rulesOf(plan)
  // Reusing only an unchanged, server-confirmed plan lets the service verify the
  // new table set against the old rules and supply its own comparison.
  if (!t.plan || !reusable(s,plan)) {
    requireOk(preview && preview.task_id===task_id && preview.snapshot_id===snapshot_id && preview.fingerprint===fingerprint)
    const plan_id=preview.id
    stage('确认本次统计条件')
    const confirmed=await post('/confirm',{plan_id})
    requireOk(confirmed.confirmed===true && confirmed.plan_id===plan_id && JSON.stringify(order(confirmed.plan))===fingerprint)
    t.plan={id:plan_id,fingerprint}
  }
  stage('按已确认条件计算并复核范围')
  const r=await post('/execute',{plan_id:t.plan.id})
  requireOk(r.computed===true && r.scope_checked===true && r.model_requests===0 && r.entity===plan.entity)
  checkMappings(s,plan,r.mappings)
  const comparison=obj(r.comparison)
  const comparable=comparison.comparable===true
  const added=comparable ? list(comparison.newly_visible).map(obj).map(d=>texts(d.key).join(' / ')) : []
  const fileOf=(src:Dict) => {
    const file=s.files.find(x=>x.file_id===src.file_id && x.revision===src.revision && x.name===src.name)
    requireOk(file && file.tables.some(t=>t.id===src.table_id))
    return file
  }
  const rows=list(r.details).map(obj).map((d):Row=>{
    const src=obj(d.source), file=fileOf(src), values=obj(d.values), keys=texts(d.key)
    requireOk(keys.length===2 && plan.distinct_by.every((field,i)=>values[field]===keys[i]))
    requireOk(plan.filters.every(f=>f.values.includes(str(values[f.field]))))
    const key=keys.join(' / '), location=str(src.location)
    const match=/(?:!|\[)(\d+)\]?$/.exec(location)
    requireOk(match)
    return {file:file.file_id,table:str(src.table_id),location,index:Number(match[1]),key,month:str(d.month),
      values:[str(d.date),str(values['检查专业']),str(values['状态'])],added:added.includes(key)}
  })
  requireOk(added.every(k=>rows.some(row=>row.key===k)) && (!added.length || comparable))
  const monthValues=obj(r.month_values)
  requireOk(Object.keys(monthValues).length===plan.months.length)
  const months=plan.months.map(month=>{
    const value=monthValues[month]
    const proof=list(obj(r.coverage_evidence)[month] ?? []).map(obj).map(src=>
      fileOf(src).name+' · '+str(src.location)+' · '+str(src.text))
    if (value===0) requireOk(proof.length)
    return {month,value:value===null?null:count(value),reason:value===null?str(obj(r.missing)[month]):proof.join('；')}
  })
  return validateReceipt(s,plan,{task_id,snapshot_id,id:str(r.receipt_id),visible_total:r.visible_total===null?null:count(r.visible_total),
    months,rows,comparable,message:str(comparison.notice)})
}
