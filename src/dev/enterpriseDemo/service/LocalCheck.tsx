import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, FilePlus2, Files, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react'
import { suiteKey } from '../access'
import * as api from './adapter'
import { batches, ServiceError, type Access, type Batch, type Conditions, type Item,
  type Plan, type Preview, type Receipt, type Row, type Scope, type Snapshot, type Source } from './contract'
import Review from './Review'
import ControlCheck from './ControlCheck'
import { boundFile, enabledProducts, type Citation } from './control'
import './local.css'
import practice from './practice'

const labels = {
  unread:'未读',original_only:'仅原件',partial:'局部预读',text:'正文可读',table:'表格可读',
  empty:'空文件',failed:'解析失败',over_limit:'超限',
}
const flags:Record<string,string> = {
  duplicate:'内容副本',draft:'草案',version_candidate:'版本候选',month_gap:'月份缺口',unclassified:'用途待核',
}
type Queue = {queue:Batch[]; status:string[]; names:string[]; snapshot:Snapshot}
type Detail = {file:Item; source:Source}
const mb = (v:number) => +(v/1048576).toFixed(2)
const newId = () => crypto.randomUUID()

// Invalidate dormant tasks too when the surrounding authorization context changes.
window.addEventListener('storage',e=>{ if (!e.key || e.key===suiteKey) api.forgetAll() })
window.addEventListener('pagehide',api.forgetAll)

export default function LocalCheck({scope,products}:{scope:Scope; products:readonly string[]}) {
  const [loadingSample,loading]=useState(false)
  const external=scope==='external_readonly'
  const [caps,access]=useState<Access>()
  const [snapshot,show]=useState<Snapshot>()
  const [busy,stage]=useState('')
  const [error,fail]=useState('')
  const [receipt,result]=useState<Receipt>()
  const [previewed,setPreview]=useState<Preview>()
  const [draft,edit]=useState<Conditions>()
  const [detail,open]=useState<Detail>()
  const [progress,report]=useState<{name:string;state:string}[]>([])
  const [retry,saveRetry]=useState<Queue>()
  const [available,resume]=useState(api.hasTask(scope))
  const [suspended,mask]=useState(false)
  const [selected,select]=useState<File[]>([])
  const op=useRef<AbortController | null>(null)
  const input=useRef<HTMLInputElement>(null)
  const checking=useRef<AbortController | null>(null)
  const [generation,bump]=useState(0)
  const [expiry,expireAt]=useState<number>()
  function clear() {
    mask(false)
    setPreview(undefined)
    open(undefined); result(undefined); show(undefined); report([]); saveRetry(undefined); select([])
  }
  function stop(reason:string) {
    op.current?.abort()
    checking.current?.abort()
    clear(); edit(undefined); stage(''); access(undefined); expireAt(undefined)
    api.forget(scope); resume(false); fail(reason)
  }
  function apply(s:Snapshot) {
    if (!s.files.length) edit(undefined)
    expireAt(s.expires); show(s); resume(true)
  }
  function handle(e:unknown) {
    const err=e instanceof ServiceError?e:new ServiceError('服务回执格式不正确，本次未交付结果。')
    if (err.invalidate) {stop(err.message);return}
    clear(); fail(err.message); resume(api.hasTask(scope))
  }
  async function perform(message:string, action:(signal:AbortSignal)=>Promise<void>, keep=false) {
    checking.current?.abort()
    op.current?.abort()
    const ctrl=new AbortController()
    op.current=ctrl
    if (!keep) clear()
    else { open(undefined); result(undefined); saveRetry(undefined); report([]) }
    fail(''); stage(message)
    try {
      await action(ctrl.signal)
    } catch(e) {
      if (!ctrl.signal.aborted) handle(e)
    } finally {
      if (!ctrl.signal.aborted) stage('')
    }
  }
  const refresh=()=>perform('正在核对服务与当前授权',async signal=>{
    access(undefined)
    const c=await api.connect(scope,signal)
    if (signal.aborted) return
    access(c)
    if (api.hasTask(scope)) {
      const s=await api.inventory(scope,signal)
      if (!signal.aborted) apply(s)
    } else resume(false)
  })
  useEffect(()=>{
    void refresh()
    const reset=(e:StorageEvent)=>{
      if (e.key===suiteKey || !e.key) stop('工作台权限或身份已变更，请重新连接。')
    }
    const hide=()=>stop('当前页面已离开，请重新核验授权。')
    const restore=(e:PageTransitionEvent)=>{if(e.persisted)bump(x=>x+1)}
    window.addEventListener('storage',reset)
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',restore)
    return ()=>{
      op.current?.abort(); checking.current?.abort()
      window.removeEventListener('storage',reset)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',restore)
    }
  },[scope,generation])
  useEffect(()=>{
    if(!detail)return
    const escape=(e:KeyboardEvent)=>{ if(e.key==='Escape')open(undefined) }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[detail])
  useEffect(()=>{
    if (!expiry) return
    const id=window.setTimeout(()=>stop('任务授权已过期，请重新选件。'),Math.max(0,expiry-Date.now()))
    return ()=>clearTimeout(id)
  },[expiry])
  // Reauthorize before redisplaying a background tab. A changed snapshot never
  // inherits an open source, pending upload or result.
  useEffect(()=>{
    if (!snapshot || busy) return
    const check=async()=>{
      if (document.hidden) return
      checking.current?.abort()
      const ctrl=new AbortController()
      checking.current=ctrl
      try {
        const latest=await api.inventory(scope,ctrl.signal)
        if (!ctrl.signal.aborted) {
          if (latest.snapshot_id!==snapshot.snapshot_id || latest.controlAnalysis!==snapshot.controlAnalysis) {
            clear(); apply(latest); fail('服务端授权范围已更新，请重新核对。')
          }
          if (!document.hidden) mask(false)
        }
      } catch(e) { if (!ctrl.signal.aborted) handle(e) }
    }
    const onVisible=()=>{
      if (document.hidden) {
        checking.current?.abort()
        mask(true)
        open(undefined)
        result(undefined)
        setPreview(undefined)
      } else {
        void check()
      }
    }
    const timer=setInterval(check,15000)
    if (document.hidden) onVisible()
    document.addEventListener('visibilitychange',onVisible)
    return ()=>{
      clearInterval(timer); checking.current?.abort()
      document.removeEventListener('visibilitychange',onVisible)
    }
  },[snapshot,busy])

  function begin() {
    edit(undefined)
    void perform('正在建立独立临时任务',async signal=>{
      const s=await api.create(scope,signal,caps?.controlAnalysis ? products : [])
      if(!signal.aborted)apply(s)
    })
  }
  function submit(work?:Queue) {
    if(!caps || (!work && (!snapshot || !selected.length))) return
    const pending:Queue=work ?? {
      ...batches(selected,caps,snapshot!.files,newId),
      names:selected.map(f=>f.name),snapshot:snapshot!,
    }
    const update=()=>report(pending.names.map((name,i)=>({name,state:pending.status[i]})))
    void perform('正在提交授权原件',async signal=>{
      update()
      while(pending.queue.length) {
        const batch=pending.queue[0]
        const set=(state:string)=>{
          for(const entry of batch.entries) pending.status[entry.index]=state
          update()
        }
        set('提交中')
        try {
          const reply=await api.upload(pending.snapshot,batch,signal)
          if(signal.aborted)return
          pending.snapshot=reply.snapshot
          batch.entries.forEach((entry,i)=>{
            const f=reply.snapshot.files.find(x=>x.file_id===reply.accepted[i])!
            pending.status[entry.index]=labels[f.read_state]
          })
          pending.queue.shift()
          update()
        } catch(e) {
          if(signal.aborted)return
          if(e instanceof ServiceError && e.retryable) {
            set('回执未确认')
            saveRetry(pending)
            fail(e.message+' 请重试同一批次，或刷新后检查实际收件。')
            return
          }
          if(e instanceof ServiceError && !e.invalidate && !e.message.includes('快照') && e.message.includes('上限')) {
            set('未提交 · '+e.message)
            pending.queue.shift()
            continue
          }
          throw e
        }
      }
      if (!signal.aborted) apply(pending.snapshot)
    })
  }
  function withdraw(f:Item) {
    if (!snapshot || !window.confirm('撤回本任务中「'+f.name+'」的读取授权？磁盘原件不会删除。'))return
    void perform('正在撤回授权',async signal=>{
      const next=await api.remove(snapshot,f,signal)
      if (!signal.aborted) apply(next)
    })
  }
  function finish() {
    if (!snapshot || !window.confirm('关闭本任务并释放服务端临时资料？磁盘原件不受影响。'))return
    void perform('正在关闭任务',async signal=>{
      await api.close(snapshot,signal)
      if (!signal.aborted){edit(undefined);resume(false);expireAt(undefined)}
    })
  }
  function precheck(plan:Plan) {
    if(!snapshot)return
    setPreview(undefined)
    void perform('核验各表字段与值域',async signal=>{
      const v=await api.prepare(snapshot,plan,signal)
      if(!signal.aborted)setPreview(v)
    },true)
  }
  function preview(f:Item,table?:string,start=0,row?:Row,cite?:Citation) {
    if (!snapshot)return
    const previous=receipt
    void perform('核验可见版本并读取来源',async signal=>{
      const source=await api.source(snapshot,f,signal,table,start,row,cite)
      if(!signal.aborted){open({file:f,source});result(previous)}
    },true)
  }
  function calculate(plan:Plan) {
    if(!snapshot)return
    void perform('核对中',async signal=>{
      const r=await api.execute(snapshot,plan,previewed,signal,v=>{ if(!signal.aborted)stage(v) })
      const latest=await api.inventory(scope,signal)
      if(signal.aborted)return
      if (latest.snapshot_id!==r.snapshot_id) throw new ServiceError('快照已变更，请刷新授权范围。')
      setPreview(undefined); apply(latest)
      result(r)
    },true)
  }
  const summary=snapshot?.summary
  if (suspended) return <div className="page rc" role="status">正在核验当前授权…</div>
  const known=__WORKBENCH__ && !external && snapshot && practice.find(p=>p.docs.length===snapshot.files.length && p.docs.every(d=>snapshot.files.some(f=>f.sha256===d.hash)))
  async function useSample(docs:typeof practice[number]['docs']){
    loading(true)
    try{
      const chosen=docs.map(d=>new File([d.text],d.name,{type:d.name.endsWith('.txt')?'text/plain':'application/json'}))
      select(chosen)
    } finally {loading(false)}
  }
  return <div className="page rc"  aria-busy={!!busy}>
    <div className="pagehead">
      <div><h1>{external?'外部台账核对':'资料盘点'}</h1>
        <p>{external?'只核对独立授权的外部明细，不计入企业台账。':'临时读取选定的虚构文件，不自动归档。'}</p></div>
      <button className="btn" disabled={!!busy} onClick={()=>void refresh()}><RefreshCw size={15}/>{available?'按授权刷新':'重新连接'}</button>
    </div>
    <section className="panel pad rc-stack">
      <div className="between"><h2 className="row"><ShieldCheck size={18}/>当前资料授权</h2>
        <span className={'tag '+(error?'orange':caps?'green':'blue')}>{error?'需重新核对':caps?'服务已连接':'正在连接'}</span></div>
      {caps && <>{!__WORKBENCH__ && <p>{caps.notice}</p>}
        <p className="muted">每批最多 {caps.maxFiles} 件 · 单件 {mb(caps.maxFileBytes)} MiB · 本任务最多 {caps.maxTaskFiles} 件、{mb(caps.maxTaskBytes)} MiB · {caps.retain}。切换两个核对入口可回到当前任务。刷新浏览器或任务到期后需重新选件。</p></>}
      {snapshot && <div className="rc-ids">
        <span>任务 <code className="u-id" data-testid="task-id">{snapshot.task_id}</code></span>
        <span>快照 <code className="u-id" data-testid="snapshot-id">{snapshot.snapshot_id}</code></span>
        {snapshot.expires && <span>授权至 {new Date(snapshot.expires).toLocaleTimeString('zh-CN')}</span>}
      </div>}
      {error && <div role="alert" className="rc-error">{error} 未展示旧结果或模拟数据。</div>}
      {busy && <p role="status" className="rc-info">{busy}…</p>}
      {retry && <button className="btn primary" onClick={()=>submit(retry)}>重试未确认批次</button>}
      {caps && !snapshot && !busy && !retry && <div className="row">
        {available && <button className="btn" onClick={()=>void refresh()}>恢复当前任务</button>}
        <button className="btn primary" onClick={begin}><Files size={16}/>{external?'新建外部核对任务':'新建盘点任务'}</button>
      </div>}
      {snapshot && <>
        <div className="between">
          <input type="file" hidden multiple ref={input} aria-label="授权文件" onChange={e=>{
            result(undefined);setPreview(undefined);open(undefined);report([])
            select(Array.from(e.target.files||[]));e.target.value=''
          }}/>
          <button className="btn primary" disabled={!!busy} onClick={()=>input.current?.click()}>
            <FilePlus2 size={15}/>{snapshot.files.length?'补交文件':'选择文件'}</button>
          <button className="link" disabled={!!busy} onClick={finish}>关闭任务</button>
        </div>
         {__WORKBENCH__&&!external&&!selected.length&&!snapshot.files.length&&<div className="u-samples">
        <div><b>从企业样例开始</b><p className="muted">选择原始资料后确认授权。两家企业分别建任务，分析按实际返回展示。</p></div>
        {practice.map(c=><button disabled={!!busy||loadingSample} key={c.title} className="btn small" onClick={()=>void useSample(c.docs)}>{c.title}</button>)}
        </div>}
        {known&&!!known.extra.length&&!selected.length&&<div className="row u-samples"><span>柏里厂 · 后补复测原件（样例）</span><button className="btn small" disabled={!!busy} onClick={()=>void useSample(known.extra)}>选择补件</button></div>}
        {selected.length>0 && <div className="rc-summary rc-stack">
          <strong>本次选中 {selected.length} 件，本任务临时授权读取原件</strong>
          <div className="rc-list">{selected.map((f,i)=><div key={i}>{f.name} · {f.size.toLocaleString()} 字节</div>)}</div>
          <div className="row"><button className="btn primary" disabled={!!busy} onClick={()=>submit()}>授权并提交</button>
            <button className="btn" onClick={()=>select([])}>取消</button></div>
        </div>}
      </>}
      {!!progress.length && <details open={!!busy || !!retry || progress.some(x=>x.state.includes('未提交'))}>
        <summary>逐件提交状态（{progress.length}）</summary><div className="rc-list">
          {progress.map((v,i)=><div key={i}>{v.name} · {v.state}</div>)}</div>
      </details>}
    </section>
    {summary && snapshot && <>
      {__R603_DEV__ && !external && !!summary.selected && !selected.length &&
        caps?.controlAnalysis && snapshot.controlAnalysis && enabledProducts(products).length>0 &&
        <ControlCheck initialQuestion={known?known.question:undefined} key={snapshot.task_id+'-'+snapshot.snapshot_id} snapshot={snapshot}
          disabled={!!busy} revoke={handle}
          locate={cite=>preview(boundFile(snapshot,cite),cite.table_id,cite.index,undefined,cite)} />}
      <section className="panel pad rc-stack">
        <div className="between"><h2>当前授权资料</h2>
          {snapshot.entity && <span className="tag blue">{snapshot.entity}</span>}</div>
        {!!summary.selected ? <>
          <div className="rc-metrics" data-testid="service-counts">
            {Object.entries({'已收件':summary.selected,'正文或表格可读':summary.readable,'去重后可读':summary.distinct_readable,
              '内容副本':summary.copies,'空文件':summary.empty,'业务待核':summary.review_pending}).map(([name,n])=>
              <div key={name}>{name}<strong>{n}</strong></div>)}
          </div>
          <p className="muted">共 {summary.distinct_contents} 种文件内容。待核与可读可以重叠。版本候选不代表现行有效。</p>
          {snapshot.suggestions.map((v,i)=><div className="rc-summary" key={i}>
            <b>{v.action}</b><p>{v.gap}</p>
            <div className="row">{snapshot.files.filter(f=>v.basis.includes(f.file_id)).map(f=>
              <button className="link" key={f.file_id} disabled={!!busy} onClick={()=>preview(f)}>{f.name}</button>)}</div>
          </div>)}
          {snapshot.files.map(f=><div className="rc-row" key={f.file_id} data-testid="service-file">
            <div><div className="row"><b>{f.name}</b>
              <span className={f.usable?'tag green':'tag'}>{labels[f.read_state]}</span>
              {f.flags.filter(x=>x in flags).map(x=><span className="tag orange" key={x}>{flags[x]}</span>)}</div>
              <p className="muted">{f.review_state==='pending'?'业务待核':'未核实'} · {f.usable?'可参与条件核验':'暂不可用于本项统计'}</p>
              <p>{f.evidence}</p>
              {f.duplicate_of && <p>同内容来源 · {snapshot.files.find(d=>d.file_id===f.duplicate_of)?.name}</p>}
              <details><summary>来源与版本</summary><p className="muted">文件 {f.file_id} · 版本 {f.revision} · {f.bytes.toLocaleString()} 字节</p><p>{f.reason}</p></details>
            </div>
            <div className="row">
              <button className="btn small" disabled={!!busy} onClick={()=>preview(f)}>回看来源<ArrowUpRight size={14}/></button>
              <button className="link" disabled={!!busy} onClick={()=>withdraw(f)}><Trash2 size={14}/>撤回</button>
            </div>
          </div>)}
        </> : <p className="muted">当前任务没有可见资料，请选择文件。尚未进行统计。</p>}
      </section>
      {external && !!summary.selected && <Review snapshot={snapshot} draft={draft} busy={!!busy || selected.length>0}
        update={v=>{result(undefined);setPreview(undefined);edit(v)}} result={receipt} run={calculate}
        preview={previewed} prepare={precheck} reusable={p=>api.reusable(snapshot,p)}
        locate={row=>preview(snapshot.files.find(f=>f.file_id===row.file)!,row.table,row.index,row)}/>}
      {detail && <div className="overlay" onClick={e=>{if (e.currentTarget===e.target)open(undefined)}}>
        <aside className="drawer rc-stack" role="dialog" aria-label="授权来源">
          <div className="between"><h2>授权来源</h2><button aria-label="关闭来源" onClick={()=>open(undefined)}><X size={20}/></button></div>
          <h3>{detail.file.name}</h3>
          <p className="muted">版本 {detail.file.revision}</p>
          {detail.source.anchor && <div className="between">
            <span className="tag blue">引用原文</span>
            <button className="link" disabled={!!busy} onClick={()=>withdraw(detail.file)}>
              <Trash2 size={14}/>撤回此件
            </button>
          </div>}
          <div className="row">{detail.file.tables.map(t=>
            <button className="link" key={t.id} onClick={()=>preview(detail.file,t.id)}>回看表格 {t.label}</button>)}</div>
          <b>{detail.source.label}</b>
          {detail.source.anchor ? <div className="ca-context">
            {detail.source.before && <p>{detail.source.before}</p>}
            <pre data-testid="analysis-anchor">{detail.source.anchor}</pre>
            {detail.source.after && <p>{detail.source.after}</p>}
          </div> : <pre>{detail.source.text}</pre>}
          {!!detail.source.next && <button className="btn" onClick={()=>preview(detail.file,detail.source.table,detail.source.next)}>后续原行</button>}
        </aside>
      </div>}
    </>}
  </div>
}
