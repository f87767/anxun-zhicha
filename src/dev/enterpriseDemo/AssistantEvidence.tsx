import { useEffect, useRef, useState } from 'react'
import { BookOpen, Check, ChevronRight, Copy, FileText, LibraryBig, LoaderCircle, MapPin, X } from 'lucide-react'
import { copyTextWithFeedback, formatVerbatimQuoteCopy } from '../../utils/responseCopy'
import { GrantError, original, request, type Grant, type Ref, type Turn } from './assistantSession'
import { request as library, type Book, type Hit, type Section } from './regulationTools'
import RegulationOriginal from './RegulationOriginal'
import ArchiveCatalog from './ArchiveCatalog'
import './assistantEvidence.css'

type Props = {
  turn: Turn
  code: string
  grant: Grant
  select: (code: string) => void
  close: () => void
  invalid: () => void
}
type Evidence = {
  ref: Ref
  rows: Awaited<ReturnType<typeof original>>
  hit?: Hit
}

function sameRef(a: Ref, b: Ref) {
  return a.code===b.code && a.kind===b.kind && a.id===b.id && a.title===b.title &&
    a.book_revision===b.book_revision && a.version===b.version && a.state===b.state && a.location===b.location && a.text===b.text &&
    a.source?.file_id===b.source?.file_id && a.source?.revision===b.source?.revision &&
    a.source?.sha256===b.source?.sha256 && a.source?.table_id===b.source?.table_id &&
    a.source?.index===b.source?.index
}

async function readEvidence({turn, grant, code}: Props, signal: AbortSignal): Promise<Evidence> {
  const {turns} = await request(grant, '/assistant?turn='+encodeURIComponent(turn.id), 'GET', undefined, signal) as {turns:Turn[]}
  const fresh = turns.find(t=>t.id===turn.id)
  const ref = fresh?.refs.find(r=>r.code===code)
  if (!fresh || !ref || !ref.text || fresh.refs.length!==turn.refs.length ||
      !fresh.refs.every((r,i)=>sameRef(r,turn.refs[i]))) throw new GrantError()
  signal.throwIfAborted()
  const rows = await original(grant, ref)
  if (ref.kind!=='law') return {ref,rows}

  // Model input may stop after 1,800 characters. Check its exact prefix against
  // the same archived section before showing any additional text as context.
  const bookCode = ref.id?.split('.')[0]
  if (!bookCode) throw Error('缺少条款编号，请重新核对。')
  const res = await library('/'+encodeURIComponent(bookCode),signal)
  const {book,parts}: {book:Book;parts:Section[]} = await res.json()
  const part = parts.find(s=>s.id===ref.id)
  if (!part || book.code!==bookCode || book.title!==ref.title || book.book_revision!==ref.book_revision || book.version!==ref.version ||
      book.state!==ref.state || part.location!==ref.location || !part.text.startsWith(ref.text)) {
    throw Error('归档版本、位置或原文已变化，请重新查询。')
  }
  return {ref,rows,hit:{...book,...part}}
}

function VerifiedSource({data}: {data:Evidence}) {
  const {ref,hit,rows} = data
  const [preview,open] = useState(false)
  const [copyStatus,feedback] = useState('')
  const other = rows.filter(row=>row.loc!==ref.location || row.text!==ref.text)
  const suffix = hit?.text.slice(ref.text.length)
  useEffect(()=>{
    if (!copyStatus) return
    const timer = window.setTimeout(()=>feedback(''),3000)
    return ()=>clearTimeout(timer)
  },[copyStatus])
  async function copy() {
    const result = await copyTextWithFeedback(formatVerbatimQuoteCopy(ref.text))
    feedback(result.ok?'已复制原文':result.error||'请选中原文手动复制。')
  }
  return <div className="aev-body">
    <div className="aev-label">
      <span>{hit?'归档资料 · '+hit.role:ref.kind==='file'?'本次授权文件':'工作台样例'}</span>
      {hit?.role==='正文' && hit.article && <strong>{hit.article}</strong>}
    </div>
    <h3>{ref.title}</h3>
    {hit && <p className="aev-meta">{[hit.version,hit.state,hit.issuer].filter(Boolean).join(' · ')}</p>}
    <p className="aev-loc"><MapPin size={14}/>{ref.location}</p>
    <div className="aev-actions">
      <button type="button" onClick={()=>void copy()}>
        {copyStatus==='已复制原文'?<Check/>:<Copy/>}{copyStatus==='已复制原文'?copyStatus:'复制原文'}
      </button>
      {hit && <button type="button" onClick={()=>open(true)}><FileText/>查看原件</button>}
    </div>
    {copyStatus && copyStatus!=='已复制原文' && <p role="status">{copyStatus}</p>}
    <div className="aev-quote">
      <strong>当前原文 · {ref.code}{suffix?' · 本轮查阅节选':''}</strong>
      <mark>{ref.text}</mark>
    </div>
    {suffix && <section className="aev-more"><strong>同条后文 · 未送入本轮回答</strong><p>{suffix}</p></section>}
    {!!other.length && <details className="aev-more"><summary>查看相邻内容</summary>
      {other.map((row,i)=><div key={i}><strong>{row.loc}</strong><p>{row.text}</p></div>)}
    </details>}
    {hit && <p className="aev-note">
      {hit.role==='正文'?'现行效力与适用范围需核对原件。':hit.role+'资料，不作为正式法规条文。'}
      {!hit.complete && '该段为归档节选。'}{hit.restriction}
    </p>}
    {hit && preview && <RegulationOriginal hit={hit} close={()=>open(false)}/>}
  </div>
}

function ReadSource(props:Props) {
  const [data,setData] = useState<Evidence>()
  const [error,fail] = useState('')
  const [retry,refresh] = useState(0)
  const {grant,turn,code} = props
  const invalid = useRef(props.invalid)
  invalid.current = props.invalid
  useEffect(()=>{
    const ac = new AbortController()
    setData(undefined)
    fail('')
    readEvidence(props,ac.signal).then(data=>{
      if (!ac.signal.aborted) setData(data)
    }).catch(e=>{
      if (ac.signal.aborted) return
      if (e instanceof GrantError) invalid.current()
      else fail(e instanceof Error ? e.message : '暂时无法核实原文。')
    })
    return ()=>ac.abort()
  },[grant,turn,code,retry])
  if (error) return <div className="aev-state" role="alert">{error}
    <button type="button" onClick={()=>refresh(n=>n+1)}>重新核对</button></div>
  if (!data) return <div className="aev-state" role="status"><LoaderCircle/>正在核对本轮原文…</div>
  return <VerifiedSource data={data}/>
}

function SourceScope({turn}:{turn:Turn}) {
  const [open,preview] = useState(false)
  const [totals,load] = useState<{total:number;searchable:number}|null>()
  const scope = turn.search_scope
  const local = turn.refs.some(r=>r.kind==='file')?'本次授权文件':turn.refs.some(r=>r.kind==='sample')?'工作台样例':''
  const range = scope?.label || (turn.refs.some(r=>r.kind==='law')?'该轮未记录法规检索范围':'')
  useEffect(()=>{
    const ac = new AbortController()
    library('?catalog=1',ac.signal).then(r=>r.json()).then(c=>{
      if (!Number.isInteger(c.total)||!Number.isInteger(c.searchable)) throw Error()
      if (!ac.signal.aborted) load({total:c.total,searchable:c.searchable})
    }).catch(()=>{if(!ac.signal.aborted)load(null)})
    return ()=>ac.abort()
  },[])
  return <div className="aev-context">
    <button className="aev-library" type="button" onClick={()=>preview(true)} aria-haspopup="dialog">
      <LibraryBig size={16}/><strong>全部资料</strong>
      <span>{totals ? totals.total+' 项登记 · '+totals.searchable+' 项可检索' : totals===null?'查看目录':'正在读取目录…'}</span>
      <ChevronRight size={16}/>
    </button>
    <p><strong>检索范围</strong><span>{[local,range].filter(Boolean).join('、')||'该轮未记录检索范围'}
      {scope && Number.isInteger(scope.matches) && ' · '+scope.matches+' 个法规库候选片段'}</span></p>
    {open && <ArchiveCatalog close={()=>preview(false)}/>}
  </div>
}

export default function AssistantEvidence(props:Props) {
  const {grant,turn,code,select,close} = props
  const cited = turn.refs.filter(r=>turn.answer.includes('['+r.code+']'))
  return <div className="aev">
    <div className="aev-head">
      <h2><BookOpen/>原文依据</h2>
      <button type="button" aria-label="收起依据" title="收起依据" onClick={close}><X/></button>
    </div>
    <SourceScope turn={turn}/>
    <div className="aev-tabs" role="group" aria-label="本轮查阅依据">
      <span>本轮引用 {cited.length} 处{cited.length!==turn.refs.length && ' · 查阅 '+turn.refs.length+' 处'}</span>
      {turn.refs.map(r=><button type="button" key={r.code} title={(cited.includes(r)?'已引用':'仅查阅')+' · '+r.title+' · '+r.location}
        aria-pressed={code===r.code} onClick={()=>select(r.code)}>{r.code}</button>)}
    </div>
    {turn.refs.length>0 && <ReadSource key={[grant.task_id,grant.snapshot_id,turn.id,code].join('/')} {...props}/>}
  </div>
}
