import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ChevronRight, FileText, LibraryBig, Search, X } from 'lucide-react'
import RegulationOriginal from './RegulationOriginal'
import { request, type Book, type Hit, type Section } from './regulationTools'
import './archiveCatalog.css'

type Entry = Book & {archived:boolean; searchable:boolean; canonical_id:string}
type Catalog = {revision:string; total:number; archived:number; searchable:number; groups:number; searchable_groups:number; entries:Entry[]}
type DocumentData = {book:Book; parts:Section[]}
const labels = ['全部登记','已归档','可检索','题录与目录','缺件'] as const
type Range = typeof labels[number]
const isIndex = (e:Entry)=>e.role==='题录'||e.role==='目录'
function includes(e:Entry, tab:Range) {
  switch(tab){
    case '已归档': return e.archived
    case '可检索': return e.searchable
    case '题录与目录': return isIndex(e)
    case '缺件': return !e.archived
    default: return true
  }
}
const norm = (s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s《》\-—·〔〕\[\]【】]/g,'')
function matches(s:string,q:string) {
  const value = norm(s)
  return q.trim().split(/\s+/).every(k=>value.includes(norm(k)))
}
function highlight(text:string,q:string) {
  const phrase = q.trim()
  if (!phrase || !text.includes(phrase)) return text
  return text.split(phrase).map((t,i)=><span key={i}>{i>0 && <mark>{phrase}</mark>}{t}</span>)
}

function ReadDocument({entry,back}:{entry:Entry;back:()=>void}) {
  const [doc,setDoc] = useState<DocumentData>()
  const [error,fail] = useState(false)
  const [version,retry] = useState(0)
  const [query,search] = useState('')
  const [limit,show] = useState(20)
  const [original,preview] = useState<Hit>()
  const body = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if (!entry.searchable) return
    const ac = new AbortController()
    fail(false)
    request('/'+encodeURIComponent(entry.code),ac.signal).then(r=>r.json()).then((d:DocumentData)=>{
      if (d.book.book_revision!==entry.book_revision || d.book.code!==entry.code || d.book.version!==entry.version || !d.parts.length) throw Error()
      if (!ac.signal.aborted) setDoc(d)
    }).catch(()=>{if (!ac.signal.aborted) fail(true)})
    return ()=>ac.abort()
  },[entry,version])
  const parts = doc?.parts.filter(row=>matches(row.article+' '+row.text,query))||[]
  const empty:Section = {id:'',location:entry.role+'原件',article:'',text:'',complete:false}
  const view = (section=empty)=>preview({...entry,...section})
  const primary = entry.role==='正文'
  return <>
    <div className="arc-doc-head">
      <div className="arc-doc-nav">
        <button type="button" className="arc-back" onClick={back} autoFocus><ArrowLeft size={16}/>返回目录</button>
        <span>{entry.code} · {entry.role} {entry.format}</span>
        {entry.archived && <button type="button" className="btn small" onClick={()=>view(parts[0])}><FileText size={15}/>查看原件</button>}
      </div>
      <h3>{entry.title}</h3>
      <p>{[entry.version,entry.state,entry.issuer,entry.sector].filter(Boolean).join(' · ')}</p>
      <p className="arc-note">{primary?'归档版本，现行效力及适用范围待核。':entry.role+'资料，不作为正式法规条文。'} {entry.restriction}</p>
    </div>
    {entry.searchable && doc && <div className="arc-find">
      <input type="search" value={query} aria-label="查找本文件内容" placeholder="在本文件中查找条号或关键词"
        onChange={e=>{search(e.target.value);show(20);if(body.current)body.current.scrollTop=0}}/>
      <span role="status">{parts.length} 处{query?'匹配':'原文'}</span>
    </div>}
    <div className="arc-body" ref={body}>
      {!entry.archived ? <p className="arc-state">尚未取得原件，当前仅保留缺件登记。</p>
       : !entry.searchable ? <p className="arc-state">本项没有可检索的正文。可查看已归档的{entry.role}原件。</p>
       : error ? <div className="arc-state" role="alert">暂时无法核对当前文档。<button className="link" onClick={()=>retry(n=>n+1)}>重新读取</button></div>
       : !doc ? <p className="arc-state" role="status">正在读取归档内容…</p>
       : !parts.length ? <p className="arc-state">本文件中没有匹配内容，请更换关键词。</p>
       : parts.slice(0,limit).map(s=><section className="arc-section" key={s.id}>
          <div><strong>{primary && s.article ? s.article : entry.role+'摘录'}</strong>
            {entry.format==='PDF' && /PDF\s*\d+/.test(s.location) && <button className="link" onClick={()=>view(s)}>查看原件对应页</button>}</div>
          <p>{highlight(s.text,query)}</p>
          <small>{s.location}{primary && !s.complete?' · 节选，需核对原件':''}</small>
        </section>)}
      {limit<parts.length && <button className="btn arc-more" onClick={()=>show(n=>n+20)}>继续查看 · 剩余 {parts.length-limit} 处</button>}
    </div>
    {original && <RegulationOriginal hit={original} close={()=>preview(undefined)}/>}
  </>
}

function Directory({catalog}:{catalog:Catalog}) {
  const [query,search] = useState('')
  const [sector,industry] = useState('')
  const [role,choose] = useState('')
  const [range,filter] = useState<Range>('全部登记')
  const [selected,select] = useState<Entry>()
  const list = useRef<HTMLDivElement>(null)
  const former = useRef<HTMLButtonElement|null>(null)
  const {entries} = catalog
  const counts = [catalog.total,catalog.archived,catalog.searchable,entries.filter(isIndex).length,catalog.total-catalog.archived]
  const sectors = [...new Set(entries.map(e=>e.sector).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh'))
  const roles = [...new Set(entries.map(e=>e.role))]
  const rows = entries.filter(e=>includes(e,range) && (!sector||sector===e.sector) &&
    (!role||e.role===role) && matches([e.code,e.title,e.version,e.kind,e.issuer,e.sector].join(' '),query))
  useEffect(()=>{if (list.current)list.current.scrollTop=0},[query,role,sector,range])
  useEffect(()=>{if (!selected) former.current?.focus({preventScroll:true})},[selected])
  return <>
    <div className="arc-directory" hidden={!!selected}>
      <div className="arc-filters">
        <div className="arc-ranges">{labels.map((tab,i)=><button type="button" key={tab} aria-pressed={tab===range}
          onClick={()=>{filter(tab);choose('')}}>{tab} <strong>{counts[i]}</strong></button>)}</div>
        <div className="arc-fields">
          <label><Search size={16}/><input type="search" aria-label="搜索档案" placeholder="资料题名、文号或登记编号" value={query} onChange={e=>search(e.target.value)}/></label>
          <select aria-label="档案行业" value={sector} onChange={e=>industry(e.target.value)}>
            <option value="">全部行业</option>{sectors.map(s=><option key={s}>{s}</option>)}
          </select>
          <select aria-label="资料类型" value={role} onChange={e=>{choose(e.target.value);filter('全部登记')}}>
            <option value="">全部类型</option>{roles.map(r=><option key={r}>{r}</option>)}
          </select>
        </div>
        <div className="arc-count"><strong role="status">共 {rows.length} 项</strong>
          <span>登记含配套资料与缺件。可检索项含同版来源，归并后为 {catalog.searchable_groups} 组。</span>
          <button className="link" onClick={()=>{search('');industry('');choose('');filter('全部登记')}}>重置</button>
        </div>
      </div>
      <div className="arc-list" ref={list}>
        {rows.map(e=><button type="button" className="arc-row" key={e.code} onClick={event=>{former.current=event.currentTarget;select(e)}}>
          <div className={'arc-role '+(e.role==='正文'?'primary':!e.archived?'missing':'')}>{e.role}</div>
          <div className="arc-title"><strong>{e.title}</strong>
            <small>{[e.code,e.version,e.sector,e.format,e.canonical_id!==e.code?'同组首选 '+e.canonical_id:''].filter(Boolean).join(' · ')}</small>
          </div>
          <span>{e.searchable?'可检索':e.archived?'仅看原件':'未取得'}</span><ChevronRight size={16}/>
        </button>)}
        {!rows.length && <p className="arc-state">没有符合条件的资料，请调整筛选或重置。</p>}
      </div>
    </div>
    {selected && <ReadDocument entry={selected} back={()=>select(undefined)}/>}
  </>
}

export default function ArchiveCatalog({close,codes,revision}:{close:()=>void;codes?:string[];revision?:string}) {
  const [checking,check]=useState(false)
  const [message,inform]=useState('')
  async function refresh(){
    check(true)
    inform('正在校验归档原件、正文和定位…')
    try{
      const out=await (await request('/refresh',undefined,'POST')).json()
      inform((out.changed?'已更新':'已核对')+' · '+out.total+' 项登记，'+out.searchable+' 项可检索')
      if(out.changed||out.revision!==catalog?.revision){
        load(undefined)
        retry(n=>n+1)
        window.dispatchEvent(new Event('ax-library-updated'))
      }
    }catch(e){inform(e instanceof Error?e.message:'更新失败，请稍后重试。')}
    finally{check(false)}
  }
  const dialog = useRef<HTMLDialogElement>(null)
  const [catalog,load] = useState<Catalog>()
  const [error,fail] = useState(false)
  const [version,retry] = useState(0)
  useEffect(()=>{
    const el = dialog.current
    el?.showModal()
    return ()=>el?.close()
  },[])
  useEffect(()=>{
    const ac = new AbortController()
    fail(false)
    request('?catalog=1',ac.signal).then(r=>r.json()).then((c:Catalog)=>{
      if (!Array.isArray(c.entries)||c.entries.length!==c.total) throw Error()
      if (ac.signal.aborted)return
      if(codes){
        const allowed=new Set(codes)
        const entries=c.entries.filter(e=>allowed.has(e.code))
        load({...c,entries,total:entries.length,searchable:entries.filter(e=>e.searchable).length,archived:entries.filter(e=>e.archived).length})
      }else load(c)
    }).catch(()=>{if(!ac.signal.aborted)fail(true)})
    return ()=>ac.abort()
  },[version,codes])
  return createPortal(<dialog ref={dialog} className="ax-catalog" aria-label="资料总目录"
    onCancel={e=>{if (e.target===e.currentTarget){e.preventDefault();close()}}}>
    <div className="arc-head">
      <h2><LibraryBig size={20}/>{codes?'本轮目录结果':'资料总目录'}</h2>
      {!codes&&<button type="button" disabled={checking} className="link" onClick={()=>void refresh()}>{checking?'校验中…':'校验并刷新资料'}</button>}
      <button type="button" aria-label="关闭资料目录" title="关闭资料目录" onClick={close}><X size={18}/></button>
    </div>
    {message&&<p className="arc-refresh" role="status">{message}</p>}
    {revision&&catalog&&revision!==catalog.revision?<p className="arc-state" role="alert">目录版本已经更新。请重新查询，历史统计保持原样。</p>
    : error ? <div className="arc-state" role="alert">资料目录暂时无法读取。<button className="link" onClick={()=>retry(n=>n+1)}>重新读取</button></div>
    : catalog ? <Directory catalog={catalog}/> : <p className="arc-state" role="status">正在读取资料目录…</p>}
  </dialog>,document.body)
}
