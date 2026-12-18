import {useEffect,useRef,useState} from 'react'
import {BookOpen,FileText,History,LoaderCircle,MessagesSquare,Paperclip,PenLine,Plus,Scale,Send,ShieldCheck,Sparkles,Trash2,X} from 'lucide-react'
import {SafeMarkdownView} from '../../components/swa/SafeMarkdownView'
import {company,machines,type Props} from './model'
import {GrantError,filename,makeTask,related,request,saveDoc,type Grant,type Material,type Mode,type ModelId,type Turn} from './assistantSession'
import {AssistantModels,useAssistantModels} from './AssistantModels'
import {readOriginal} from './Documents'
import AssistantEvidence from './AssistantEvidence'
import ArchiveCatalog from './ArchiveCatalog'
import {Processing,ProcessRecord,type PendingQuestion} from './QueryProgress'
import './assistant.css'

type Selection={id:string;version:string;filename:string}
type Options=Props&{side:boolean;context:string;launch?:{selection?:Selection;query:string;nonce:number;context?:string;send?:boolean};close:()=>void}
type Session={id:string;grant?:Grant;turns:Turn[];files:Material[];mode:Mode;context:string;modelId:ModelId;draft?:string}
type Modal={sourceId:string;code:string;trigger:HTMLElement|null}|{turn:Turn;edited:string}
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
function fresh(context='',modelId:ModelId='local'):Session{return {id:crypto.randomUUID(),turns:[],files:[],mode:'general',context,modelId}}
function choose(query:string,current:Mode):Mode {
  if (/生成.*报告|起草.*报告|编写.*报告/.test(query)) return 'report'
  if (/法规|法律|安全生产法|条例|标准|规章|规程|《[^》]+》|第.{1,9}条/.test(query)) return 'law'
  return current
}
export default function Assistant(p:Options){
  const [list,setList]=useState<Session[]>(()=>[fresh(p.context)])
  const [q,setQ]=useState(''),[busy,setBusy]=useState<string|PendingQuestion>(''),[error,setError]=useState('')
  const [revealing,setRevealing]=useState<PendingQuestion>()
  const [history,toggle]=useState(false),[modal,show]=useState<Modal>()
  const active=list[0], last=active.turns.at(-1)
  const {models,error:modelError,reload}=useAssistantModels()
  const model=models.find(m=>m.id===active.modelId)
  const cloud=active.modelId!=='local'
  // Only the newly submitted answer animates. Persist the complete, verified turn immediately.
  const playback=!busy&&revealing&&revealing.id===last?.progress?.id?revealing:undefined
  const pending=typeof busy==='object'?busy:playback
  const [catalog,setCatalog]=useState<boolean|Turn>(false)
  const [selectedFile,pickFile]=useState<Selection>()
  const [notice,setNotice]=useState('')
  const selected=modal&&'sourceId'in modal?modal:undefined
  const sourceTurn=selected&&active.turns.find(t=>t.id===selected.sourceId)
  const reading=!!(sourceTurn&&active.grant)
  const upload=useRef<HTMLInputElement>(null),composer=useRef<HTMLTextAreaElement>(null),stream=useRef<HTMLDivElement>(null)
  const seen=useRef<number|undefined>(undefined),lock=useRef(false),all=useRef(list)
  all.current=list
  const update=(s:Session,change:Partial<Session>)=>setList(xs=>xs.map(x=>x.id===s.id?{...x,...change}:x))
  const context=cloud?'':active.context||p.context
  const scope=active.files.length?(last?.context||'仅核对本次授权资料'):
    cloud?'云端会话 · 未关联企业资料或业务对象':
    active.mode==='law'&&context===company+'（样例）'?'公共资料库 · 按本轮问题检索':(context||company+'（样例）')
  const choices=active.files.length?starters.filter(([m])=>m==='report'):
    cloud?starters.filter(([m])=>m==='law'||m==='report'):
    /\b[A-Z]\d{2}(?:-\d{2})?\.s?\d+/.test(context)?article:
    p.side||/H-\d+|R-\d+|未授权/.test(context)?contextual:starters
  const lawEnabled=p.mods.includes('Q')
  const canUse=(key:string)=>key==='law'?lawEnabled:key!=='risk'||p.mods.some(x=>x==='H'||x==='R')
  function activate(s:Session) {
    setRevealing(undefined)
    const input=s.id===active.id?q:s.draft||''
    setList(xs=>[{...s,draft:undefined},...xs.map(x=>x.id===active.id?{...x,draft:q}:x)
      .filter(x=>x.id!==s.id&&(x.turns.length||x.grant||x.draft?.trim()))])
    pickFile(undefined);setNotice('');setQ(input);setError('');show(undefined);toggle(false)
  }
  function switchModel(id:ModelId){
    if(lock.current||!models.some(m=>m.id===id&&m.available))return
    activate({...fresh(id==='local'?p.context:'',id),mode:active.mode})
  }
  async function closeSession(s:Session) {
    if(s.grant)await request(s.grant,'','DELETE').catch(()=>{})
    setList(xs=>xs[0].id===s.id?[fresh(p.context),...xs.slice(1)]:xs.filter(x=>x.id!==s.id))
    if(s.id===active.id){pickFile(undefined);show(undefined);setError('');setNotice('');setQ('')}
  }
  async function action(s:Session,name:string|PendingQuestion,fn:(g:Grant)=>Promise<void>) {
    if(lock.current)return
    lock.current=true
    setRevealing(undefined);setBusy(name);setError('')
    try {
      const g=s.grant||await makeTask()
      update(s,{grant:g})
      if(typeof name!=='string')setBusy({...name,grant:g})
      await fn(g)
    }catch(e){
      if(e instanceof GrantError) {update(s,{grant:undefined,turns:[],files:[],context:''});show(undefined)}
      setError(e instanceof Error?e.message:'未能完成本次操作，请重试。')
    }finally{lock.current=false;setBusy('')}
  }
  function send(text=q,c=context,s=active,m?:Mode) {
    const question=text.trim()
    if(!question||lock.current)return
    const toCloud=s.modelId!=='local'
    const selectedModel=models.find(row=>row.id===s.modelId)
    if(!selectedModel?.available){setError(selectedModel?.reason||'当前模型不可用，请重新选择。');return}
    let mode=m||choose(question,s.mode)
    if(!canUse(mode))mode='general'
    setNotice('');pickFile(undefined);setQ('');toggle(false)
    const ctx=toCloud||s.files.length||((mode==='law'||mode==='general')&&c===company+'（样例）')?'':c
    update(s,{mode,context:ctx})
    show(undefined)
    const pending={id:crypto.randomUUID(),started:Date.now(),question}
    void action(s,pending,async g=>{
      try{
        const {turn}=await request(g,'/assistant','POST',{progress_id:pending.id,question,context:ctx.slice(0,1200),mode,
          model_id:s.modelId,cloud_consent:toCloud,
          docs:toCloud||s.files.length||mode==='law'||ctx.includes('未授权')?[]:related(p,question,ctx)})
        if(toCloud?turn.progress?.backend!=='cloud':turn.progress?.backend==='cloud'){
          throw Error('返回的模型与所选服务不符，请新建会话重试。')
        }
        update(s,{turns:[...s.turns,turn]})
        if(turn.model_requests && turn.progress?.id===pending.id)setRevealing(pending)
      }catch(e){setQ(question);throw e}
    })
  }
  async function authorize(doc:Selection){
    const original=await readOriginal(doc.id)
    const row=p.docs.find(d=>d.id===doc.id&&d.kind==='ent'&&d.uploaded)
    if(!original||!row||row.filename!==doc.filename||original.name!==doc.filename||(row.version||'')!==doc.version){
      setError('原件或版本已改变，请回企业资料重新选择，或在本次问答上传原件。')
      return
    }
    if(!/\.(txt|md|docx|pdf|json|xlsx|csv|tsv)$/i.test(original.name)){
      setError('请在本次问答上传可读的 TXT、DOCX、PDF 或表格副本，当前原件未授权。')
      return
    }
    attach([original],doc.version||'版本未填')
  }
  function attach(files:File[],version?:string) {
    if(!files.length||lock.current)return
    if(files.length>8||files.some(f=>f.size>2097152)){setError('每次最多上传 8 份资料，每份不超过 2 MB。');return}
    if(!version&&cloud&&!window.confirm('授权这些资料用于当前云端模型？后续提问会将文件名和相关原文片段发送给火山方舟。'))return
    const s=version?fresh():active.turns.length&&!active.files.length?fresh('',active.modelId):active
    if(s!==active)activate(s)
    if(s.turns.length&&!window.confirm('资料范围改变后将清除本会话原有答复，是否继续？'))return
    show(undefined)
    const body=new FormData()
    files.forEach(f=>body.append('files',f,f.name))
    void action(s,'正在读取资料',async g=>{
      const rec=await request(g,'/files','POST',body)
      const rows=rec.files.map((f:Material)=>({...f,version:version||s.files.find(x=>x.file_id===f.file_id)?.version}))
      update(s,{grant:{...g,snapshot_id:rec.snapshot_id},turns:[],files:rows,mode:'docs',context:''})
      pickFile(undefined)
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
      update(active,{grant:{...g,snapshot_id:rec.snapshot_id},turns:[],files:rec.files.map((x:Material)=>active.files.find(a=>a.file_id===x.file_id)||x),
        mode:rec.files.length?'docs':'general',context:''})
      setNotice('已撤回 '+f.name+'，该会话原有答复已清除。企业资料中的原件保留。')
    })
  }
  useEffect(()=>{
    const a=p.launch
    if(!a||seen.current===a.nonce)return
    seen.current=a.nonce
    if(lock.current){
      if(cloud){setError('请等待云端答复结束后，再从业务页面打开本地问答。');return}
      setQ(a.query);if(a.selection)setError('请等待本次处理结束，再选择企业资料。');return
    }
    // Business-page launches can contain implicit records or auto-submit. Always use local inference.
    const c=a.context||p.context
    let s=active
    if(cloud){s=fresh(c);activate(s)}
    pickFile(a.selection);setNotice('')
    if(a.selection){show(undefined);setError('');toggle(false);return}
    if(!cloud&&(s.files.length||c.includes('未授权')||s.context.includes('未授权'))) {s=fresh(c);activate(s)}
    update(s,{context:c})
    show(undefined);toggle(false);setQ(a.query)
    if(a.send&&a.query)send(a.query,c,s)
    else setTimeout(()=>composer.current?.focus(),40)
  },[p.launch?.nonce])
  useEffect(()=>{
    const reset=()=>{setRevealing(undefined);all.current.forEach(x=>{if(x.grant)void request(x.grant,'','DELETE').catch(()=>{})})
      pickFile(undefined);setNotice('');setList([fresh()]);setQ('');setError('');show(undefined)}
    const tick=setInterval(()=>{
      const expired=all.current.filter(x=>x.grant && Date.parse(x.grant.expires_at)<=Date.now())
      if(!expired.length)return
      if(expired.includes(all.current[0])){show(undefined);setError('会话授权已到期，请重新提问。');setQ('')}
      setList(xs=>xs.map(x=>expired.includes(x)?fresh():x))
    },1000)
    // Temporary grants live only in this tab. A cached page can still resume.
    const release=(event:PageTransitionEvent)=>{
      if(!event.persisted)for(const s of all.current){
        if(s.grant)void request(s.grant,'','DELETE').catch(()=>{})
      }
    }
    window.addEventListener('pagehide',release)
    window.addEventListener('ax-reset',reset)
    return ()=>{
      clearInterval(tick)
      window.removeEventListener('pagehide',release)
      window.removeEventListener('ax-reset',reset)
    }
  },[])
  const followStream=useRef(true)
  useEffect(()=>{
    const el=stream.current
    if(!el||reading)return
    const panel=el.querySelector('.axai-working')
    if(panel||!last?.progress||last.model_requests===0)followStream.current=true
    if(followStream.current)el.scrollTop=el.scrollHeight
    if(!panel){followStream.current=true;return}
    const moved=()=>{followStream.current=el.scrollHeight-el.scrollTop-el.clientHeight<40}
    el.addEventListener('scroll',moved)
    const observer=new ResizeObserver(()=>{if(followStream.current&&!document.querySelector('.axai-evidence'))el.scrollTop=el.scrollHeight})
    observer.observe(panel)
    return ()=>{observer.disconnect();el.removeEventListener('scroll',moved)}
  },[pending?.id??last?.id,pending?'':busy,active.id,p.side])
  function withAnchor(trigger:HTMLElement|null,next:Modal|undefined) {
    const area=stream.current,top=trigger?.getBoundingClientRect().top
    show(next)
    if(!trigger||!area||top===undefined||!area.contains(trigger))return
    requestAnimationFrame(()=>{
      if(!trigger.isConnected)return
      area.scrollTop+=trigger.getBoundingClientRect().top-top
      if(!next)trigger.focus({preventScroll:true})
    })
  }
  function viewRef(t:Turn,code:string){
    if(!t.refs.some(r=>r.code===code))return
    const trigger=document.activeElement instanceof HTMLElement?document.activeElement:null
    withAnchor(trigger,{sourceId:t.id,code,trigger})
  }
  async function stop(pending:PendingQuestion) {
    if(!pending.grant)return
    try{await request(pending.grant,'/assistant?stop=1','POST',{progress_id:pending.id})}
    catch{setError('停止请求未确认，请检查连接。')}
  }
  function canDraft(turn:Turn){
    return !active.files.length&&turn.model_requests!==0&&!turn.search_scope?.catalog&&
      (turn.progress?.kind??'answer')==='answer'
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
    {lawEnabled&&<button onClick={()=>setCatalog(true)}><BookOpen/>全部资料</button>}
    <button disabled={!!busy} onClick={()=>activate(fresh(p.context))}><Plus/>新建对话</button>
    <button disabled={!!busy} onClick={()=>toggle(x=>!x)}><History/>历史会话</button>
    {p.side&&<button aria-label="关闭助手" onClick={p.close}><X/></button>}
  </>
  return <div className={'axai-board'+(reading?' with-source':'')}>
  <div className={'axai'+(p.side?' axai-side':'')} data-testid="ai-workspace">
    <header><b><Sparkles/>AI安全助手</b><div>{controls}</div></header>
    {history&&<div className="axai-history"><b>本次工作会话</b>
      <p>仅当前标签页可用，刷新或授权到期后清空。</p>
      {list.map(s=><div key={s.id}><button disabled={!!busy} onClick={()=>activate(s)}><MessagesSquare/><span>
        <small>{models.find(m=>m.id===s.modelId)?.label||(s.modelId==='local'?'本地模型':'云端模型')}</small>
        {s.turns[0]?.question||s.files[0]?.name||(s.id===active.id?q:s.draft)||'新建对话'}</span></button>
        <button disabled={!!busy} aria-label="删除会话" onClick={()=>void closeSession(s)}><Trash2/></button></div>)}</div>}
    <div className="axai-scope" title={scope}><span>{cloud?'火山方舟':'当前关联'}</span><p>{scope}</p></div>
    <div className="axai-stream" ref={stream} aria-live="polite">
      {!last&&!busy&&<section className="axai-welcome">
        <Sparkles/><h2>{active.files.length?'想核对这些资料的哪些内容？':p.side?'围绕当前事项提问':'今天想核对什么？'}</h2>
        <p>{active.files.length?'仅使用本次授权的企业资料，撤回后会清除相关问答。':p.side?'可编辑下方问题，也可以选用以下提问。':'从一条规定、一份资料或一个现场问题开始。'}</p>
        <div>{choices.filter(([k])=>canUse(k)).map(([m,title,text,I])=>
          <button key={m} onClick={()=>{setQ(text);update(active,{mode:m});composer.current?.focus()}}><b><I/>{title}</b>{text}</button>)}</div>
      </section>}
      {(playback?active.turns.slice(0,-1):active.turns).map(t=><article key={t.id}>
        <div className="axai-user">{t.question}</div>
        <b><Sparkles/>{t.search_scope?.catalog?'资料目录':modes[t.mode]} <small>· {new Date(t.created).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</small></b>
        {t.progress&&t.model_requests!==0&&<ProcessRecord data={t.progress}/>}
        <SafeMarkdownView content={t.answer} compact={p.side} verifiedRefCodes={new Set(t.refs.map(x=>x.code))}
          onClickCitation={code=>viewRef(t,code)}/>
        {!!t.refs.length&&<details className="axai-refs" open={t.refs.length<=3}><summary>本轮查阅依据 · {t.refs.length} 处</summary>
          {t.refs.map(r=><button key={r.code} aria-pressed={sourceTurn===t&&selected?.code===r.code} onClick={()=>viewRef(t,r.code)}>
            <span>{r.code}</span>{r.title} · {r.location}{r.kind==='sample'?'（样例）':''}</button>)}</details>}
        <div className="axai-actions">
          {!!t.refs.length&&<button className="axai-inspect" aria-expanded={sourceTurn===t} onClick={()=>viewRef(t,(t.refs.find(r=>t.answer.includes('['+r.code+']'))||t.refs[0]).code)}><BookOpen/>查看来源</button>}
          {t.search_scope?.catalog&&<button onClick={()=>setCatalog(t)}><BookOpen/>{t.search_scope.codes?'查看本轮目录':'查阅全部资料'}</button>}
          <button onClick={()=>show({turn:t,edited:t.answer})}><FileText/>整理并导出 Word</button>
          {canDraft(t)&&p.mods.includes('H')&&p.createH&&<button onClick={()=>draft(t,'hazard')}><PenLine/>隐患草稿</button>}
          {canDraft(t)&&p.mods.includes('R')&&p.createR&&<button onClick={()=>draft(t,'risk')}><PenLine/>风险草稿</button>}
        </div>
      </article>)}
      {pending&&<div className="axai-working">
        <div className="axai-user">{pending.question}</div>
        <Processing key={pending.id} pending={pending} completed={playback?last:undefined}
          onFinish={()=>setRevealing(undefined)} onStop={()=>void stop(pending)}/>
      </div>}
      {busy&&typeof busy==='string'&&<div className="axai-pending"><LoaderCircle/><span>正在处理 · {busy}</span></div>}
    </div>
    <div className="axai-compose">
      {(modelError||!model?.available)&&<p className="axai-model-error" role="status">
        {modelError||model?.reason||'当前模型不可用，请重新选择。'}<button disabled={!!busy} onClick={reload}>刷新模型列表</button>
      </p>}
      {selectedFile&&<div className="axai-consent">
        <strong>{selectedFile.filename} · {selectedFile.version||'版本未填'}</strong>
        <p>只授权这份原件给新的本机问答会话，最长 30 分钟。撤回后清除本次答复。</p>
        <button disabled={!!busy} onClick={()=>void authorize(selectedFile)}>确认授权</button>
        <button onClick={()=>pickFile(undefined)}>取消</button>
      </div>}
      {notice&&<p role="status">{notice}</p>}
      {error&&<p role="alert">{error} {!busy&&q&&<button onClick={()=>send()}>重试</button>}</p>}
      {!!active.files.length&&<div className="axai-files">{active.files.map(f=><button key={f.file_id} disabled={!!busy} title={'撤回 '+f.name} onClick={()=>revoke(f)}>{f.name}{f.version?' · '+f.version:''} · 撤回 <X/></button>)}</div>}
      <div className="axai-input">
        <textarea ref={composer} value={q} maxLength={1500} rows={2} aria-label="向安全助手提问"
          placeholder={last?'继续追问，或请助手整理报告…':'输入问题，或上传文件后提问…'}
          onChange={e=>setQ(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send()}}}/>
        <div className="axai-toolbar">
          <AssistantModels key={active.id} models={models} selected={active.modelId}
            disabled={!!busy||!!selectedFile} onChoose={switchModel}/>
          <select aria-label="问答类型" value={active.mode} disabled={!!busy} onChange={e=>update(active,{mode:e.target.value as Mode})}>
            {Object.entries(modes).filter(([k])=>canUse(k)).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select>
          <input hidden type="file" multiple ref={upload} aria-label="上传问答资料" accept=".txt,.md,.docx,.pdf,.json,.xlsx,.csv,.tsv"
            onChange={e=>{attach(Array.from(e.target.files||[]));e.target.value=''}}/>
          <button disabled={!!busy} onClick={()=>upload.current?.click()} title={cloud?'后续提问会将授权资料片段发送给火山方舟':'仅授权给当前会话，原件应含企业全称'}><Paperclip/>上传资料</button>
          <button disabled={!!busy||!q.trim()||!model?.available} className="axai-send" onClick={()=>send()}><Send/>发送</button>
        </div>
      </div><small>{cloud?'云端问答会将本会话历史及相关资料片段发送给火山方舟，可能产生费用。':'回答供核对，请按原文与现场记录复核。上传仅在本次授权内可用。'}</small>
    </div>
    {modal&&'turn'in modal&&<section className="axai-modal" role="dialog" aria-label="整理报告">
      <header><b>整理报告</b><button aria-label="关闭" onClick={()=>show(undefined)}><X/></button></header>
      {error&&<p role="alert">{error}</p>}
      <p>导出时附本轮检索依据，整理内容可编辑。</p>
        <textarea aria-label="报告正文" value={modal.edited} maxLength={6000} onChange={e=>show({...modal,edited:e.target.value})}/>
        <button disabled={!!busy||!modal.edited.trim()} className="axai-send" onClick={()=>void action(active,'导出 Word',async g=>{
          const out=await request(g,'/assistant/word','POST',{id:modal.turn.id,edited:modal.edited})
          saveDoc(out.docx);show(undefined)
        })}><FileText/>导出 Word</button>
    </section>}
  </div>
  {selected&&sourceTurn&&active.grant&&<aside className="axai-evidence" aria-label="原文依据">
    <AssistantEvidence turn={sourceTurn} code={selected.code} grant={active.grant}
      select={code=>show({...selected,code})} close={()=>withAnchor(selected.trigger,undefined)}
      invalid={()=>{show(undefined);update(active,{grant:undefined,turns:[],files:[],context:''});setError('资料授权或内容已改变，请重新核对。')}}/>
  </aside>}
  {catalog&&<ArchiveCatalog codes={typeof catalog==='object'?catalog.search_scope?.codes:undefined} revision={typeof catalog==='object'?catalog.search_scope?.revision:undefined} close={()=>setCatalog(false)}/>}
  </div>
}
