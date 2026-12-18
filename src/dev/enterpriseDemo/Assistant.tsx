import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,BookOpen,FileText,History,LoaderCircle,MessagesSquare,Paperclip,PenLine,Plus,Scale,Send,ShieldCheck,Sparkles,Trash2,X} from 'lucide-react'
import {SafeMarkdownView} from '../../components/swa/SafeMarkdownView'
import {company,machines,type Props} from './model'
import {GrantError,filename,makeTask,original,related,request,saveDoc,type Grant,type Material,type Mode,type Ref,type Turn} from './assistantSession'
import './assistant.css'

type Options=Props&{side:boolean;context:string;launch?:{query:string;nonce:number;context?:string;send?:boolean};close:()=>void}
type Session={id:string;grant?:Grant;turns:Turn[];files:Material[];mode:Mode;context:string}
type Modal={ref:Ref;rows:{loc:string;text:string}[]}|{turn:Turn;edited:string}
const modes:Record<Mode,string>={general:'综合问答',law:'法规问答',docs:'企业资料',risk:'风险与隐患',report:'编写报告'}
const starters=[
  ['law','查条款','安全生产法第四十一条对隐患排查治理有什么要求？',Scale],
  ['docs','查企业制度','冲压设备点检与交接制度要求保留哪些记录？',BookOpen],
  ['risk','分析现场风险','3 号冲床防护联锁指示异常，现场还要核实什么？',ShieldCheck],
  ['report','起草核查报告','请根据已提供的材料编写一份核查报告，列出证据和待核清单。',FileText],
] as const
const contextual=[
  ['risk','梳理待核问题','请区分目前已知事实与风险假设，列出还需要核实的关键证据。',ShieldCheck],
  ['report','整理行动清单','按当前事项梳理待核内容、建议分工和下一步，未确认的信息请注明。',FileText],
] as const
const article=[
  ['law','解读当前条款','请根据当前条文，说明适用对象、具体要求和需要保留的记录。',Scale],
  ['law','转为核查问题','将当前条款整理成现场核查问题，分别列出需要查看的资料。',BookOpen],
] as const
function fresh(context=''):Session{return {id:crypto.randomUUID(),turns:[],files:[],mode:'general',context}}
function choose(query:string,current:Mode):Mode {
  if (/生成.*报告|起草.*报告|编写.*报告/.test(query)) return 'report'
  if (/法规|法律|安全生产法|条例|第.{1,9}条/.test(query)) return 'law'
  return current
}
export default function Assistant(p:Options){
  const [list,setList]=useState<Session[]>(()=>[fresh(p.context)])
  const [q,setQ]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('')
  const [history,toggle]=useState(false),[modal,show]=useState<Modal>()
  const active=list[0], last=active.turns.at(-1)
  const upload=useRef<HTMLInputElement>(null),composer=useRef<HTMLTextAreaElement>(null),stream=useRef<HTMLDivElement>(null)
  const seen=useRef<number|undefined>(undefined),lock=useRef(false),all=useRef(list)
  all.current=list
  const update=(s:Session,change:Partial<Session>)=>setList(xs=>xs.map(x=>x.id===s.id?{...x,...change}:x))
  const context=active.context||p.context
  const scope=active.files.length?(last?.context||'仅核对本次授权资料'):(context||company+'（样例）')
  const choices=active.files.length?starters.filter(([m])=>m==='report'):
    /\b[A-Z]\d{2}(?:-\d{2})?\.\d+/.test(context)?article:
    p.side||/H-\d+|R-\d+|未授权/.test(context)?contextual:starters
  const lawEnabled=p.mods.includes('Q')
  const canUse=(key:string)=>key==='law'?lawEnabled:key!=='risk'||p.mods.some(x=>x==='H'||x==='R')
  function activate(s:Session) {
    setList(xs=>[s,...xs.filter(x=>x.id!==s.id&&(x.turns.length||x.grant))])
    setQ('');setError('');show(undefined);toggle(false)
  }
  async function closeSession(s:Session) {
    if(s.grant)await request(s.grant,'','DELETE').catch(()=>{})
    setList(xs=>xs.length>1?xs.filter(x=>x.id!==s.id):[fresh(p.context)])
    show(undefined);setError('');setQ('')
  }
  async function action(s:Session,name:string,fn:(g:Grant)=>Promise<void>) {
    if(lock.current)return
    lock.current=true
    setBusy(name);setError('')
    try {
      const g=s.grant||await makeTask()
      update(s,{grant:g})
      await fn(g)
    }catch(e){
      if(e instanceof GrantError) {update(s,{grant:undefined,turns:[],files:[],context:''});show(undefined)}
      setError(e instanceof Error?e.message:'未能完成本次操作，请重试。')
    }finally{lock.current=false;setBusy('')}
  }
  function send(text=q,c=context,s=active,m?:Mode) {
    const question=text.trim()
    if(!question||lock.current)return
    let mode=m||choose(question,s.mode)
    if(!canUse(mode))mode='general'
    setQ('');toggle(false)
    const ctx=s.files.length?'':c
    update(s,{mode,context:ctx})
    void action(s,question,async g=>{
      try{
        const {turn}=await request(g,'/assistant','POST',{question,context:ctx.slice(0,1200),mode,
          docs:s.files.length||mode==='law'||ctx.includes('未授权')?[]:related(p,question,ctx)})
        update(s,{turns:[...s.turns,turn]})
      }catch(e){setQ(question);throw e}
    })
  }
  function attach(files:File[]) {
    if(!files.length||lock.current)return
    if(files.length>8||files.some(f=>f.size>2097152)){setError('每次最多上传 8 份资料，每份不超过 2 MB。');return}
    const s=active.turns.length&&!active.files.length?fresh():active
    if(s!==active)activate(s)
    if(s.turns.length&&!window.confirm('资料范围改变后将清除本会话原有答复，是否继续？'))return
    const body=new FormData()
    files.forEach(f=>body.append('files',f,f.name))
    void action(s,'正在读取资料',async g=>{
      const rec=await request(g,'/files','POST',body)
      update(s,{grant:{...g,snapshot_id:rec.snapshot_id},turns:[],files:rec.files,mode:'docs',context:''})
      const bad=rec.files.find((f:Material)=>!['text','table'].includes(f.read_state))
      if(bad)setError(bad.name+' · '+bad.message)
    })
  }
  function revoke(f:Material){
    if(!window.confirm('撤回这份资料并清除此会话的相关问答？'))return
    show(undefined);setQ('')
    void action(active,'正在撤回授权',async g=>{
      update(active,{turns:[]})
      const rec=await request(g,filename(f),'DELETE')
      update(active,{grant:{...g,snapshot_id:rec.snapshot_id},turns:[],files:rec.files})
    })
  }
  useEffect(()=>{
    const a=p.launch
    if(!a||seen.current===a.nonce)return
    seen.current=a.nonce
    if(lock.current){setQ(a.query);return}
    let s=active
    const c=a.context||p.context
    if(s.files.length||c.includes('未授权')||s.context.includes('未授权')) {s=fresh(c);activate(s)}
    update(s,{context:c})
    show(undefined);toggle(false);setQ(a.query)
    if(a.send&&a.query)send(a.query,c,s)
    else setTimeout(()=>composer.current?.focus(),40)
  },[p.launch?.nonce])
  useEffect(()=>{
    const reset=()=>{all.current.forEach(x=>{if(x.grant)void request(x.grant,'','DELETE').catch(()=>{})})
      setList([fresh()]);setQ('');setError('');show(undefined)}
    const tick=setInterval(()=>{
      const expired=all.current.filter(x=>x.grant && Date.parse(x.grant.expires_at)<=Date.now())
      if(!expired.length)return
      if(expired.includes(all.current[0])){show(undefined);setError('会话授权已到期，请重新提问。');setQ('')}
      setList(xs=>xs.map(x=>expired.includes(x)?fresh():x))
    },1000)
    window.addEventListener('ax-reset',reset)
    return ()=>{clearInterval(tick);window.removeEventListener('ax-reset',reset)}
  },[])
  useEffect(()=>{
    const el=stream.current
    if(el)el.scrollTop=el.scrollHeight
  },[last?.id,busy,active.id,p.side])
  function viewRef(r:Ref){
    void action(active,'核对来源',async g=>{
      await request(g,'/assistant','GET')
      show({ref:r,rows:await original(g,r)})
    })
  }
  function draft(turn:Turn,kind:'hazard'|'risk'){
    const law=turn.refs.find(r=>r.kind==='law'&&turn.answer.includes('['+r.code+']'))
    const device=machines.find(([,d])=>turn.context.includes(d)||turn.question.includes(d))
    window.dispatchEvent(new CustomEvent('ax-draft',{detail:{kind,
      title:(kind==='hazard'?'隐患核查 · ':'风险辨识 · ')+turn.question.slice(0,45),
      body:turn.answer,source:law?law.title+' · '+law.location:'AI安全助手 · 人工复核',sourceId:law?.id,
      device:device?.[1],area:device?.[0]}}))
  }
  const controls=<>
    <button disabled={!!busy} onClick={()=>activate(fresh(p.context))}><Plus/>新建对话</button>
    <button disabled={!!busy} onClick={()=>toggle(x=>!x)}><History/>历史会话</button>
    {p.side&&<button aria-label="关闭助手" onClick={p.close}><X/></button>}
  </>
  return <div className={'axai'+(p.side?' axai-side':'')} data-testid="ai-workspace">
    <header><b><Sparkles/>AI安全助手</b><div>{controls}</div></header>
    {history&&<div className="axai-history"><b>本次工作会话</b>
      <p>仅当前标签页可用，刷新或授权到期后清空。</p>
      {list.map(s=><div key={s.id}><button disabled={!!busy} onClick={()=>activate(s)}><MessagesSquare/>{s.turns[0]?.question||s.files[0]?.name||'新建对话'}</button>
        <button disabled={!!busy} aria-label="删除会话" onClick={()=>void closeSession(s)}><Trash2/></button></div>)}</div>}
    <div className="axai-scope" title={scope}><span>当前关联</span><p>{scope}</p></div>
    <div className="axai-stream" ref={stream} aria-live="polite">
      {!last&&!busy&&<section className="axai-welcome">
        <Sparkles/><h2>{active.files.length?'想核对这些资料的哪些内容？':p.side?'围绕当前事项提问':'今天想核对什么？'}</h2>
        <p>{active.files.length?'仅使用本次授权的企业资料，撤回后会清除相关问答。':p.side?'可编辑下方问题，也可以选用以下提问。':'从一条规定、一份资料或一个现场问题开始。'}</p>
        <div>{choices.filter(([k])=>canUse(k)).map(([m,title,text,I])=>
          <button key={m} onClick={()=>{setQ(text);update(active,{mode:m});composer.current?.focus()}}><b><I/>{title}</b>{text}</button>)}</div>
      </section>}
      {active.turns.map(t=><article key={t.id}>
        <div className="axai-user">{t.question}</div>
        <b><Sparkles/>{modes[t.mode]} <small>· {new Date(t.created).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</small></b>
        <SafeMarkdownView content={t.answer} compact={p.side} verifiedRefCodes={new Set(t.refs.map(x=>x.code))}
          onClickCitation={code=>{const r=t.refs.find(x=>x.code===code);if(r)viewRef(r)}}/>
        {!!t.refs.length&&<details className="axai-refs" open={t.refs.length<=3}><summary>本轮查阅依据 · {t.refs.length} 处</summary>
          {t.refs.map(r=><button key={r.code} disabled={!!busy} onClick={()=>viewRef(r)}>
            <span>{r.code}</span>{r.title} · {r.location}{r.kind==='sample'?'（样例）':''}<ArrowUpRight/></button>)}</details>}
        <div className="axai-actions">
          <button onClick={()=>show({turn:t,edited:t.answer})}><FileText/>整理并导出 Word</button>
          {!active.files.length&&p.mods.includes('H')&&p.createH&&<button onClick={()=>draft(t,'hazard')}><PenLine/>隐患草稿</button>}
          {!active.files.length&&p.mods.includes('R')&&p.createR&&<button onClick={()=>draft(t,'risk')}><PenLine/>风险草稿</button>}
        </div>
      </article>)}
      {busy&&<div className="axai-pending"><LoaderCircle/><span>正在处理 · {busy}</span></div>}
    </div>
    <div className="axai-compose">
      {error&&<p role="alert">{error}</p>}
      {!!active.files.length&&<div className="axai-files">{active.files.map(f=><button key={f.file_id} disabled={!!busy} title={'撤回 '+f.name} onClick={()=>revoke(f)}>{f.name} <X/></button>)}</div>}
      <div className="axai-input">
        <textarea ref={composer} value={q} maxLength={1500} rows={2} aria-label="向安全助手提问"
          placeholder={last?'继续追问，或请助手整理报告…':'输入问题，或上传文件后提问…'}
          onChange={e=>setQ(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send()}}}/>
        <div>
          <select aria-label="问答类型" value={active.mode} disabled={!!busy} onChange={e=>update(active,{mode:e.target.value as Mode})}>
            {Object.entries(modes).filter(([k])=>canUse(k)).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select>
          <input hidden type="file" multiple ref={upload} aria-label="上传问答资料" accept=".txt,.md,.docx,.pdf,.json,.xlsx,.csv,.tsv"
            onChange={e=>{attach(Array.from(e.target.files||[]));e.target.value=''}}/>
          <button disabled={!!busy} onClick={()=>upload.current?.click()} title="仅授权给当前会话，原件应含企业全称"><Paperclip/>上传资料</button>
          <button disabled={!!busy||!q.trim()} className="axai-send" onClick={()=>send()}><Send/>发送</button>
        </div>
      </div><small>回答供核对，请按原文与现场记录复核。上传仅在本次授权内可用。</small>
    </div>
    {modal&&<section className="axai-modal" role="dialog" aria-label={'turn'in modal?'整理报告':'原文依据'}>
      <header><b>{'turn'in modal?'整理报告':'原文依据'}</b><button aria-label="关闭" onClick={()=>show(undefined)}><X/></button></header>
      {error&&<p role="alert">{error}</p>}
      {'turn'in modal?<><p>导出时附本轮检索依据，整理内容可编辑。</p>
        <textarea aria-label="报告正文" value={modal.edited} maxLength={6000} onChange={e=>show({...modal,edited:e.target.value})}/>
        <button disabled={!!busy||!modal.edited.trim()} className="axai-send" onClick={()=>void action(active,'导出 Word',async g=>{
          const out=await request(g,'/assistant/word','POST',{id:modal.turn.id,edited:modal.edited})
          saveDoc(out.docx);show(undefined)
        })}><FileText/>导出 Word</button></>:<>
        <h2>{modal.ref.title}</h2><p>{[modal.ref.version,modal.ref.state,modal.ref.location,modal.ref.kind==='sample'?'工作台样例':''].filter(Boolean).join(' · ')}</p>
        {modal.rows.map((row,i)=><div key={i} className={row.loc===modal.ref.location?'axai-lit':''}>{row.text}</div>)}
        {modal.ref.id&&<button className="axai-send" onClick={()=>{
          const r=modal.ref;show(undefined)
          if(r.kind==='law')p.go('law',r.id)
          else if(r.id?.startsWith('H-'))p.openHazard(r.id)
          else if(r.id?.startsWith('R-'))p.openRisk(r.id)
          else if(r.id)p.openDoc(r.id)
        }}>进入来源<ArrowUpRight/></button>}
      </>}
    </section>}
  </div>
}
