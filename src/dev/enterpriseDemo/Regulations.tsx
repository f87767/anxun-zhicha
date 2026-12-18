import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Bookmark, Check, ChevronLeft, ChevronRight, Download, ExternalLink,
  Files, History, MessageCircle, Plus, Search, Sparkles, X } from 'lucide-react'
import type { Props } from './model'
import { download, exportRtf, label, recent, reference, request, store,
  type Book, type Hit, type Related, type Section, type Stored } from './regulationTools'
import './regulations.css'

const groups = ['相关法规','相关标准','关联案例']
const quick = ['安全生产法 第41条','隐患排查','有限空间','应急管理部令第21号']
const featured = 'A01.41'

function highlight(s:string, term:string) {
  if (!term || !s.includes(term)) return s
  return s.split(term).map((chunk,i)=><span key={i}>{i>0 && <mark>{term}</mark>}{chunk}</span>)
}

function Original({hit,close}:{hit:Hit;close:()=>void}) {
  const [url,setUrl] = useState('')
  const [failed,setFailed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const page = hit.location.match(/PDF\s*(\d+)/)?.[1] || '1'
  const pdf = hit.format==='PDF'
  const file = hit.title + '-' + hit.version + '.' + hit.format.toLowerCase()
  useEffect(()=>{
    const ac = new AbortController()
    const modal = dialog.current
    modal?.showModal()
    let obj = ''
    request('/'+hit.code+'/original',ac.signal).then(r=>r.blob()).then(b=>{
      if (!ac.signal.aborted) setUrl(obj=URL.createObjectURL(b))
    }).catch(()=>{if(!ac.signal.aborted)setFailed(true)})
    return ()=>{ ac.abort(); if(obj)URL.revokeObjectURL(obj); modal?.close() }
  },[hit.code])
  return <dialog className="reg-source" ref={dialog} onCancel={e=>{e.preventDefault();close()}}>
    <div className="between"><div><h2>{hit.title}</h2><p className="muted">{hit.version} · {hit.location}</p></div>
      <div className="row">
        {url && <button className="btn" onClick={()=>download(url,file)}><Download size={15}/>下载原件</button>}
        <button className="btn" onClick={close}><X size={16}/>关闭</button>
      </div>
    </div>
    {failed ? <p role="alert">原件未找到或校验未通过，暂时无法查看。</p> : !url ? <p>正在核对归档原件…</p> :
      pdf ? <iframe src={url+'#page='+page+'&zoom=88'} title="法规原件"/> :
      <p>此归档原件为 {hit.format} 文件，请下载后在本机查阅。正文副本及定位可在法规页查看。</p>}
  </dialog>
}

function ask(query:string,context='',send=false){
  window.dispatchEvent(new CustomEvent('ax-ask',{detail:{query,context,send,side:true}}))
}

export default function Regulations(p:Props) {
  const [books,setBooks] = useState<Book[]>([])
  const [doc,setDoc] = useState<{book:Book; parts:Section[]}>()
  const [related,setRelated] = useState<Related[]>([])
  const [revision,reload] = useState(0)
  const [issue,setIssue] = useState('')
  const [keyword,setKeyword] = useState('')
  const [term,setTerm] = useState('')
  const [sector,setSector] = useState('')
  const [mode,setMode] = useState('法规目录')
  const [ai,setAi] = useState(false)
  const [found,setFound] = useState<Hit[]>([])
  const [searching,setSearching] = useState(false)
  const [searchIssue,setSearchIssue] = useState('')
  const [stars,setStars] = useState(()=>recent('stars'))
  const [history,setHistory] = useState(()=>recent('history'))
  const [panel,setPanel] = useState('法规正文')
  const [original,setOriginal] = useState(false)
  const [compare,setCompare] = useState<Hit[]>([])
  const [ent,setEnt] = useState('')
  const [notes,setNotes] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const pending = useRef<AbortController|null>(null)
  const fromBusiness = p.view==='query' && !!p.focus && !/^[A-Z]\d{2}(?:-\d{2})?\.(?:s?\d+)(?:-\d+)?$/.test(p.focus)
  const id = fromBusiness || (p.view==='query' && mode==='检索结果') ? (found[0]?.id || '') : p.focus || featured
  const code = id.split('.')[0]
  const book = doc?.book.code===code ? doc.book : undefined
  const parts = book && doc ? doc.parts : []
  const index = parts.findIndex(part=>part.id===id)
  const hit: Hit|undefined = book && index>=0 ? {...book,...parts[index]} : undefined
  const favorite = stars.some(s=>s.id===id)
  const choices = p.docs.filter(d=>d.kind==='ent')
  const enterprise = choices.find(d=>d.id===ent)
  const basket = hit && !compare.some(x=>x.id===id) ? [...compare,hit] : compare
  const sectors = [...new Set(books.map(x=>x.sector))].sort((a,b)=>a.localeCompare(b,'zh'))
  const visible = books.filter(x=>!sector||x.sector===sector)
  const listing = mode==='检索结果'?found:mode==='我的收藏'?stars:mode==='浏览历史'?history:visible

  useEffect(()=>{
    const ac=new AbortController()
    setIssue('')
    request('',ac.signal).then(r=>r.json()).then(rows=>{if(!ac.signal.aborted)setBooks(rows)})
      .catch(()=>{if(!ac.signal.aborted)setIssue('法规资料暂时无法读取，请稍后重试。')})
    return ()=>{ ac.abort(); pending.current?.abort() }
  },[revision])

  useEffect(()=>{
    if (!books.length) return
    const ac=new AbortController()
    setIssue('')
    if (!code) return
    if (books.some(x=>x.code===code)) {
      request('/'+code,ac.signal).then(r=>r.json()).then(data=>{
        if(!ac.signal.aborted)setDoc(data)
      }).catch(()=>{if(!ac.signal.aborted){setDoc(undefined);setIssue('该文件暂时无法读取。')}})
    } else setIssue('未找到对应的归档文件。请从左侧重新选择。')
    return ()=>ac.abort()
  },[code,books])

  useEffect(()=>{
    if(fromBusiness)void run(p.focus,'',false)
  },[fromBusiness,p.focus])

  useEffect(()=>{
    setOriginal(false)
    setPanel('法规正文')
    setRelated([])
    if(!hit) return
    const ac=new AbortController()
    if(p.focus)setHistory(prev=>store('history',[hit,...prev.filter(x=>x.id!==id)]))
    request('?related='+encodeURIComponent(id),ac.signal).then(r=>r.json())
      .then(rows=>{if(!ac.signal.aborted)setRelated(rows)}).catch(()=>{})
    return ()=>ac.abort()
  },[id,book,p.focus])

  useEffect(()=>{if(body.current)body.current.scrollTop=0},[panel,id])
  useEffect(()=>{if(list.current)list.current.scrollTop=0},[mode,found,sector])

  function open(key:string) {
    setPanel('法规正文')
    p.go('law',key)
  }
  function browse() {
    if(fromBusiness)p.go('law')
    pending.current?.abort()
    setSearching(false); setMode('法规目录'); setTerm(''); setKeyword(''); setSearchIssue('')
  }
  async function run(q:string, industry=sector, navigate=true) {
    setKeyword(q)
    q=q.trim()
    if (!q) {browse();return}
    pending.current?.abort()
    const ac=pending.current=new AbortController()
    setTerm(q); setMode('检索结果'); setSearching(true); setSearchIssue(''); setFound([])
    try {
      const r=await request('?'+new URLSearchParams({q,sector:industry}),ac.signal)
      const hits:Hit[]=await r.json()
      if (!ac.signal.aborted) {
        setFound(hits)
        if(hits.length && navigate && p.view==='law')open(hits[0].id)
      }
    } catch { if(!ac.signal.aborted)setSearchIssue('暂时无法检索，请重试。') }
    finally { if(!ac.signal.aborted)setSearching(false) }
  }
  function draft(kind:'hazard'|'risk') {
    if (!hit) return
    setPanel('法规正文')
    const title=(kind==='risk'?'风险辨识':'隐患核查')+' · '+label(hit)
    const body='待核实适用范围、现场对象与实际执行情况。\n依据摘录\n'+hit.text
    window.dispatchEvent(new CustomEvent('ax-draft',{detail:{kind,title,body,source:reference(hit),sourceId:hit.id}}))
  }
  function exportNotes() {
    const lines=['法规核查与对照记录','归档版本的现行效力、适用行业及地域需另行核实。']
    basket.forEach(x=>lines.push(reference(x),x.text,location.origin+location.pathname+'#law/'+x.id))
    if(enterprise)lines.push('企业资料 · '+(enterprise.uploaded?'用户提供':'样例')+' · '+[enterprise.name,enterprise.version,enterprise.status].join(' · '),enterprise.body)
    if(notes.trim())lines.push('核查笔记', notes)
    exportRtf(lines.join('\n\n'))
  }
  const atIssue = issue || (book && !hit ? '未找到该条款，请重新选择。':'')
  const searchMode=mode==='检索结果'
  const showDoc=!searchMode || (!searching && found.length>0)
  const qText=term.trim().split(/\s+/).pop() || ''
  const bookmarkName=mode==='我的收藏'||mode==='浏览历史'
  return <div className="page regulations">
    <div className="pagehead">
      <div><h1>法律法规</h1><p>{books.length ? '已收录 '+books.length+' 份法规、标准及案例' : '法规、标准及案例'} · 按归档版本查阅，现行效力待核</p></div>
      <div className="reg-toggle">
        <button aria-pressed={!ai} onClick={()=>{setAi(false);setKeyword(term)}}><Search size={15}/>法规检索</button>
        <button aria-pressed={ai} onClick={()=>{setAi(true);setKeyword('')}}><Sparkles size={15}/>智能问答</button>
      </div>
    </div>
    <form className="panel reg-form" onSubmit={e=>{
      e.preventDefault()
      if(ai) ask(keyword.trim()?'法规查询 · '+keyword.trim():'','',!!keyword.trim())
      else void run(keyword)
    }}>
      <div className="reg-search">
        {!ai && <select aria-label="行业分类" value={sector} onChange={e=>{
          const value=e.target.value;setSector(value)
          if(searchMode)void run(term,value)
          else setMode('法规目录')
        }}><option value="">全部行业</option>{sectors.map(s=><option key={s}>{s}</option>)}</select>}
        <input maxLength={160} aria-label={ai?'法规问题':'检索内容'} value={keyword} onChange={e=>setKeyword(e.target.value)}
          placeholder={ai?'例如，安全生产法对事故隐患排查有哪些要求？':'输入法规名称、文号、条号或正文关键词'}/>
        <button type="submit" className="btn primary">{ai?<><MessageCircle size={16}/>提问</>:<><Search size={16}/>检索</>}</button>
      </div>
      <div className="row reg-quick"><span>{ai?'试着提问':'常用检索'}</span>
        {(ai?['安全生产法第四十一条对隐患排查治理有什么要求？','有限空间作业有哪些要求？']:quick)
        .map(q=><button type="button" key={q} onClick={()=>{if(ai){setKeyword(q);ask('法规查询 · '+q,'',true)}else{setSector('');void run(q,'')}}}>{q}</button>)}
      </div>
    </form>
    <div className="reg-layout">
      <div className="panel reg-catalog">
        <div className="reg-tabs">
          <button aria-pressed={!bookmarkName} onClick={browse}><BookOpen size={15}/>目录</button>
          <button aria-pressed={mode==='我的收藏'} onClick={()=>setMode('我的收藏')}><Bookmark size={14}/>收藏</button>
          <button aria-pressed={mode==='浏览历史'} onClick={()=>setMode('浏览历史')}><History size={14}/>历史</button>
        </div>
        <div className="between reg-count">
          <span>{mode} · {listing.length}{searchMode && listing.length===100?'（前 100 条）':''}</span>
          {searchMode && <button className="link" onClick={browse}>清除检索</button>}
          {mode==='浏览历史' && <button className="link" onClick={()=>setHistory(store('history',[]))}>清空</button>}
        </div>
        <div className="reg-list" ref={list}>
          {searchMode && searching ? <p>正在检索…</p> : !listing.length ?
            <p>{searchMode ? searchIssue || '未找到匹配条款，可调整行业或关键词。' : bookmarkName?'暂无记录':'暂无资料'}</p> :
            listing.map(item=>{
              const stored='id' in item
              const key=stored ? item.id : item.first
              return <button className="reg-entry" key={key} aria-pressed={stored?key===id:item.code===code} onClick={()=>open(key)}>
                <strong>{item.title}</strong>
                <span>{stored ? item.article || item.location : item.kind} · {item.version}</span>
                {'text' in item && <small>{highlight(String(item.text).slice(0,90),qText)}</small>}
              </button>
            })}
        </div>
      </div>
      {atIssue ? <div className="panel pad"><p role="alert">{atIssue}</p><button className="link" onClick={()=>reload(x=>x+1)}>重新读取</button></div>
        : !showDoc ? <div className="panel reg-empty">{searching?'正在检索…':searchIssue||'没有符合当前条件的结果。'}</div>
        : !hit ? <div className="panel pad" role="status">正在读取法规正文…</div> :
        <section className="panel reg-reader">
          <div className="reg-head">
            <div className="between">
              <div className="row">
                <span className="tag green">{hit.kind}</span>
                <span className="tag">{hit.region || hit.sector}</span>
                <span className="tag orange">{hit.state}</span>
                {!p.focus && <span className="muted">常用条款</span>}
              </div>
              <button className="link" onClick={()=>setStars(store('stars',favorite?stars.filter(x=>x.id!==id):[hit,...stars]))}>
                <Bookmark size={15} fill={favorite?'currentColor':'none'}/>{favorite?'已收藏':'收藏本条'}</button>
            </div>
            <h2>{hit.title}</h2>
            <p className="muted">{[hit.version,hit.issuer,hit.issue && '发布 '+hit.issue,hit.start && '施行 '+hit.start,hit.end && '截止 '+hit.end].filter(Boolean).join(' · ')}</p>
            <div className="row reg-actions">
              <button className="btn small primary" onClick={()=>ask('请结合'+label(hit)+'，列出核查重点和需要补充的证据。',hit.id+' · '+reference(hit)+'\n'+hit.text.slice(0,1000))}><Sparkles size={15}/>问 AI 助手</button>
              {hit.role==='正文' && p.createH && p.mods.includes('H') && <button className="btn small" onClick={()=>draft('hazard')}><Plus size={14}/>隐患核查草稿</button>}
              {hit.role==='正文' && p.createR && p.mods.includes('R') && <button className="btn small" onClick={()=>draft('risk')}><Plus size={14}/>风险辨识草稿</button>}
              <button className="btn small" onClick={()=>setOriginal(true)}><ExternalLink size={14}/>查看原件</button>
            </div>
          </div>
          <div className="reg-tabs">
            {['法规正文','相关资料','条款与制度对照'].map(t=><button key={t} aria-pressed={t===panel} onClick={()=>setPanel(t)}>{t}{t==='条款与制度对照'&&compare.length?' · '+compare.length:''}</button>)}
            <button className="reg-export" onClick={exportNotes}><Download size={14}/>导出文档</button>
          </div>
          {panel==='法规正文' ? <>
            <div className="between reg-locate">
              <div className="row">
                <select aria-label="条款定位" value={id} onChange={e=>open(e.target.value)}>
                  {parts.map((x,i)=><option key={x.id} value={x.id}>{x.article||'片段 '+(i+1)+' · '+x.location}</option>)}
                </select>
                <button aria-label="上一条" disabled={index===0} onClick={()=>open(parts[index-1].id)}><ChevronLeft size={17}/></button>
                <span>片段 {index+1} / {parts.length}</span>
                <button aria-label="下一条" disabled={index+1===parts.length} onClick={()=>open(parts[index+1].id)}><ChevronRight size={17}/></button>
              </div>
              <button className="link" onClick={()=>{
                if(compare.some(x=>x.id===id))setPanel('条款与制度对照')
                else {setCompare([...compare,hit]);p.toast('已加入对照，可继续选取其他法规或企业制度')}
              }}>{compare.some(x=>x.id===id)?<><Check size={15}/>已加入对照</>:<><Files size={15}/>加入对照</>}</button>
            </div>
            <div className="reg-scroll" ref={body}>
              {parts.slice(index,index+25).map(x=><article key={x.id} className={x.id===id?'reg-current':''}>
                <div className="between"><strong>{x.article || '正文摘录'}</strong>
                  {x.id!==id && <button className="link" onClick={()=>open(x.id)}>定位此处 <ArrowRight size={14}/></button>}</div>
                <p>{highlight(x.text,qText)}</p>
                <small>{x.location}{!x.complete && ' · 摘录需回查原件'}</small>
              </article>)}
              {index+25<parts.length && <button className="link" onClick={()=>open(parts[index+25].id)}>继续阅读 <ArrowRight size={15}/></button>}
            </div>
          </> : panel==='相关资料' ?
            <div className="reg-scroll">
              <p className="muted">按正文中的共同关键词推荐，适用行业及法律关系需另行核对。</p>
              {groups.map(g=><section key={g} className="reg-related"><h3>{g}</h3>
                {related.filter(r=>r.group===g).map(r=><button key={r.id} onClick={()=>open(r.id)}><span className="tag">{r.word}</span>{r.title}<ArrowRight size={14}/></button>)}
                {!related.some(r=>r.group===g) && <p className="muted">未找到同主题资料</p>}
              </section>)}
            </div> :
            <div className="reg-scroll">
              <div className="between"><strong>对照记录 · 含当前条款</strong>
                <button className="link" onClick={()=>setCompare([])}>清除已加入条款</button>
              </div>
              <p className="muted">在正文中加入多份条款，可与选定企业制度并排核对。导出包含上述选取内容和笔记。</p>
              <select aria-label="企业制度对照" value={ent} onChange={e=>setEnt(e.target.value)}>
                <option value="">选择企业制度对照</option>
                {choices.map(x=><option value={x.id} key={x.id}>{x.name} · {x.version} · {x.status}{x.uploaded?'':' · 样例'}</option>)}
              </select>
              <div className="reg-compare">
                {basket.map(x=><article key={x.id}>
                  <button className="link" onClick={()=>open(x.id)}>{label(x)}</button>
                  <small>{x.version} · {x.state} · {x.location}</small><p>{x.text}</p>
                  {x.id!==id && <button className="link" onClick={()=>setCompare(compare.filter(r=>r.id!==x.id))}>移除</button>}
                </article>)}
                {enterprise && <article><b>{enterprise.name}</b>
                  <small>{enterprise.uploaded?'企业提供':'企业样例'} · {enterprise.version} · {enterprise.status}</small>
                  <p>{enterprise.body}</p></article>}
              </div>
              <textarea aria-label="核查笔记" placeholder="记录适用范围、制度差异、执行证据与待核问题…" value={notes} onChange={e=>setNotes(e.target.value)}/>
              <button className="btn small" onClick={exportNotes}><Download size={14}/>导出对照记录</button>
            </div>}
          {original && <Original hit={hit} close={()=>setOriginal(false)}/>}
        </section>}
    </div>
  </div>
}
