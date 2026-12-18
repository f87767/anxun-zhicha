import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, Check, ChevronRight, ClipboardCheck, FileText, LoaderCircle,
  NotebookTabs, ScanSearch, ShieldQuestion, X } from 'lucide-react'
import { analysis } from './adapter'
import { ServiceError, type Snapshot } from './contract'
import { linkedTests, type Candidate, type Citation, type ControlReport, type Decision, type TestRecord, type TestState } from './control'
import './control.css'

type Props = {
  snapshot: Snapshot
  initialQuestion?:string
  disabled: boolean
  locate: (cite: Citation) => void
  revoke: (error: ServiceError) => void
}

type Action = {question: string} | {candidate_id: string; decision: Decision}
type Operation = 'restoring' | 'asking' | 'deciding' | ''
const operations = {
  restoring: '正在核对当前授权范围',
  asking: '正在核对原文与现场问题。核对期间可以撤回资料或关闭任务。',
  deciding: '正在保存本任务内的决定',
}
const stateName = {
  pending: '待核', accepted: '已采纳关联', rejected: '已驳回', review: '证据变化需复核',
}
const documentName = {
  official: '已签发文件', draft: '未签发草稿', unknown: '未核实签发状态',
}
const statusName = {
  ready: '有效性未确认', unavailable: '分析未运行', clarify: '需明确范围', insufficient: '资料不足',
}
const methodName: Record<string,string> = {
  qwen_tool: '本机千问与原文工具', revalidated: '按当前证据重新核验', source_only: '仅核对原文',
}
const testName: Record<TestState,string> = {
  no_matching_record: '本次未见匹配的复测记录', reported_pending_review: '已有复测记录，待审核',
  reported: '复测记录待核实', unknown: '复测情况待核实',
  conflict:'复测结果冲突', adverse:'有不符合或未通过的记录', missing_result:'有复测记录，未见结果',
}
const scopeName = {current:'本次记录',historical:'历史记录',unverified:'待核线索',superseded:'已被替代'}
const roleName: Record<string,string> = {
  asset:'设备依据', context:'作业背景', observation:'现场观察', work_order:'工单记录',
  rule:'措施依据', new:'复测记录', review:'审核情况', clue:'复测线索', other:'其他线索',
}
const basisName = {
  documented:'资料明示', inferred:'推测，待核', suggestion:'建议，待核', verification:'核验建议 · 不计作预防屏障',
}

// Keep only completion signals across navigation. Newly mounted views must
// read the report through the authorized API, even after awaiting a request.
const running = new Map<string, Promise<void>>()
// Mounted once for each authorized snapshot. Neither prompts nor results go into
// browser persistence. This controller never holds the upload/revocation lock.
export default function ControlCheck({initialQuestion,snapshot, disabled, locate, revoke}: Props) {
  const [question, input] = useState(initialQuestion || '')
  const [report, display] = useState<ControlReport | null>(null)
  const [operation, setOperation] = useState<Operation>('restoring')
  const [problem, setProblem] = useState('')
  const active = useRef<AbortController | null>(null)
  const locked = disabled || !!operation

  async function request(action?: Action) {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    const deciding = action && 'decision' in action
    setOperation(!action ? 'restoring' : deciding ? 'deciding' : 'asking')
    if (!deciding) display(null)
    setProblem('')
    try {
      const key=snapshot.task_id+'/'+snapshot.snapshot_id
      const inflight=__WORKBENCH__ && running.get(key)
      if(!action && inflight){
        setOperation('asking')
        await inflight
        if(controller.signal.aborted)return
      }
      const keep=__WORKBENCH__ && action && 'question' in action
      const req=analysis(snapshot,keep?new AbortController().signal:controller.signal,action)
      if(keep) {
        const done=req.then(()=>{},()=>{}).finally(()=>{if(running.get(key)===done)running.delete(key)})
        running.set(key,done)
      }
      const current = await req
      if (!controller.signal.aborted) {
        display(current)
        if (current) input(current.question)
      }
    } catch (e) {
      if (controller.signal.aborted) return
      display(null)
      const err = e instanceof ServiceError ? e : new ServiceError('分析回执无法核实，请重新核对。')
      if (err.invalidate || err.message.includes('快照已变化')) {
        revoke(err)
        return
      }
      setProblem(err.message)
    } finally {
      if (!controller.signal.aborted) setOperation('')
    }
  }
  useEffect(() => {
    void request()
    return () => active.current?.abort()
  },[snapshot.task_id, snapshot.snapshot_id])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked || !question.trim()) return
    void request({question:question.trim()})
  }

  return <section className="panel ca" data-testid="analysis-entry" aria-label="风险与措施">
    <form className="ca-start" onSubmit={submit}>
      <div className="between">
        <h2 className="row"><ScanSearch size={18}/>现场问题</h2>
        <span className="muted">本机核对 · 当前任务授权的 {snapshot.files.length} 件资料</span>
      </div>
      <div className="ca-query">
        <textarea aria-label="现场问题" rows={2} disabled={locked} value={question} autoComplete="off"
          placeholder="请说明区域、设备、作业和想核实的情况" onChange={e=>{
            input(e.target.value)
            if (report) display(null)
            setProblem('')
          }}/>
        <button className="btn primary" disabled={locked || !question.trim()} type="submit">
          核对风险与措施<ChevronRight size={16}/>
        </button>
      </div>
      {operation && <p className="ca-wait" data-testid="analysis-busy" role="status">
        <LoaderCircle size={16}/>{operations[operation]}
      </p>}
      {problem && <p className="rc-error" data-testid="analysis-error" role="alert">{problem}</p>}
    </form>
    {report && <Report report={report} locked={locked} locate={locate}
      decide={(candidate_id,decision)=>void request({candidate_id,decision})}/>}
  </section>
}

type ReportProps = {
  report: ControlReport
  locked: boolean
  locate: (cite:Citation) => void
  decide: (id:string,decision:Decision) => void
}

function urgent(state?:TestState) {
  return state==='conflict' || state==='adverse'
}

function TestRecords({tests,refs,locked,locate}:Pick<ReportProps,'locked'|'locate'> & {
  tests:TestRecord[]
  refs:Map<string,{cite:Citation;n:number}>
}) {
  return <section className="ca-section" data-testid="analysis-tests" aria-label="复测材料">
    <div className="between">
      <h3>复测材料</h3>
      <span className="muted">仅列示记录原值。有效性仍须专业确认。</span>
    </div>
    {tests.map(t=>{
      const {cite,n}=refs.get(t.citation)!
      const active=t.scope==='current'
      return <article className="ca-test" data-testid="analysis-test" data-id={cite.id}
        data-scope={t.scope} data-outcome={t.outcome} key={cite.id+'-'+t.control}>
        <div className="row">
          <span className={'tag '+(active?'blue':'')}>{scopeName[t.scope]}</span>
          <strong>{t.control || '控制项未核实'}</strong>
          {!active && <span className="muted">不计入本次核验</span>}
        </div>
        <dl>
          <div><dt>结果原值</dt><dd>{t.result}</dd></div>
          <div><dt>审核情况</dt><dd>{t.review || '未核实'}</dd></div>
        </dl>
        {t.note && <p className="ca-test-note">{t.note}</p>}
        <button type="button" className="link" data-testid="analysis-test-source" disabled={locked}
          onClick={()=>locate(cite)}>{n} · {cite.name} · {cite.location}<ArrowUpRight size={14}/></button>
      </article>
    })}
  </section>
}

function Report({report:r,locked,locate,decide}:ReportProps) {
  const ready = r.status==='ready'
  const subject = [r.owner, r.site, [r.machine, r.code].filter(Boolean).join(' · '), r.mode]
  const refs = new Map(r.citations.map((cite,i)=>[cite.id,{cite,n:i+1}]))
  const evidence = (c:Candidate) => [...new Set(c.evidence)].map(id=>{
    const {cite,n} = refs.get(id)!
    return <button type="button" key={id} className="ca-ref" disabled={locked} onClick={()=>locate(cite)}
      title={cite.name+' · '+cite.location} aria-label={'查看依据 '+n+' '+cite.name+' '+cite.location}>
      {n} · {roleName[cite.role] || '原文'}<ArrowUpRight size={13}/>
    </button>
  })
  return <div data-testid="analysis-report" data-status={r.status} className="ca-report">
    <div className="ca-answer" data-test-state={r.current_test}>
      <div className="between">
        <span className="tag orange"><ShieldQuestion size={14}/>{statusName[r.status]}</span>
        <span className="muted">{methodName[r.method] || '本次核对'}{!__WORKBENCH__ && <> · 本轮模型请求 {r.model_requests} 次</>}</span>
      </div>
      <h3 data-testid="analysis-summary">{r.summary}</h3>
      {ready && <div className="row">
        <span className={'tag '+(urgent(r.current_test)?'red':r.current_test==='missing_result'?'orange':'')}>{testName[r.current_test]}</span>
        <span className={'tag '+(r.document_status==='official'?'blue':'orange')}>{documentName[r.document_status]}</span>
      </div>}
    </div>
    {ready && <>
      <dl className="ca-subject">
        {['企业主体','区域','设备与代号','作业'].map((key,i)=>
          <div key={key}><dt>{key}</dt><dd>{subject[i] || '待核实'}</dd></div>)}
      </dl>
      <div className="ca-facts">
        <div>
          <h3>现场观察</h3>
          <p>{r.observation || '当前资料未提供可核实的现场观察。'}</p>
        </div>
        <div data-testid="analysis-risk">
          <h3 className="row">风险假设<span className="tag orange">{r.risk_basis==='inferred'?'推测，待核':'待核实'}</span></h3>
          <p>{r.event || '事件尚未明确。'}</p>
          {r.consequence && <p>可能后果 · {r.consequence}</p>}
        </div>
      </div>
      {!!r.tests?.length && <TestRecords tests={r.tests} refs={refs} locked={locked} locate={locate}/>}
      <div className="ca-section">
        <h3 className="row"><ClipboardCheck size={17}/>对应措施与作用</h3>
        {!!r.candidates.length && <p className="muted">采纳仅记录本任务内的关联，不代表验证有效、风险降级或销号。</p>}
        {r.candidates.map(c=>
          <article key={c.id} className="ca-relation" data-testid="analysis-candidate" data-id={c.id} data-state={c.state}
            data-basis={c.basis} data-test-state={c.current_test}>
            <div className="between">
              <div className="row"><strong>{c.control}</strong>
                <span className="tag">{basisName[c.basis]}</span>
                {c.basis!=='suggestion' && c.basis!=='verification' && <span className={'tag '+(c.document_status==='official'?'blue':'orange')}>
                  依据 · {documentName[c.document_status ?? 'unknown']}
                </span>}
              </div>
              <span className={'tag '+(c.state==='accepted'?'green':c.state==='rejected'?'':'orange')}>{stateName[c.state]}</span>
            </div>
            {c.effect && <p><b>作用</b>{c.effect}</p>}
            <p><b>关联理由</b>{c.reason}</p>
            {c.basis!=='verification' && c.current_test && <div className="row">
              <b>本项复测</b>
              <span className={'tag '+(urgent(c.current_test)?'red':'')}>{testName[c.current_test]}</span>
              {linkedTests(c,r.tests ?? []).map(t=>
                <button key={t.citation} type="button" data-testid="analysis-linked-test" data-id={t.citation}
                  className="link" disabled={locked} onClick={()=>locate(refs.get(t.citation)!.cite)}>
                  {refs.get(t.citation)!.n} · {t.result} · {t.review || '审核待核实'}<ArrowUpRight size={13}/>
                </button>)}
            </div>}
            <div className="between">
              <div className="row">{evidence(c)}</div>
              <div className="row">
                {c.state!=='rejected' && <button className="btn small" type="button" disabled={locked}
                  onClick={()=>decide(c.id,'rejected')}><X size={14}/>驳回</button>}
                {c.state!=='accepted' && <button className="btn small ca-accept" type="button" disabled={locked}
                  onClick={()=>decide(c.id,'accepted')}><Check size={14}/>采纳关联</button>}
              </div>
            </div>
          </article>)}
        {!r.candidates.length && <p className="muted">暂无可核对的关联。</p>}
      </div>
    </>}
    {!!r.citations.length && <div className="ca-section" data-testid="analysis-originals">
      <h3 className="row"><NotebookTabs size={17}/>资料原文</h3>
      <div className="ca-evidence">
        {r.citations.map((cite,i)=>
          <button key={cite.id} className="ca-source" type="button" disabled={locked}
            data-testid="analysis-source" data-role={cite.role} data-id={cite.id} onClick={()=>locate(cite)}>
            <span className="ca-num">{i+1}</span>
            <span>
              <strong>{roleName[cite.role] || '引用原文'}</strong>
              <span className="ca-excerpt">{cite.excerpt}</span>
              <span className="ca-filename"><FileText size={13}/>{cite.name} · {cite.location}</span>
            </span>
            <ArrowUpRight size={16}/>
          </button>)}
      </div>
    </div>}
    {(r.next || !!r.limitations.length) && <div className="ca-next" data-testid="analysis-next">
      <h3>还需核实</h3>
      {r.next && <p>{r.next}</p>}
      {!!r.limitations.length && <div className="ca-limits">
        <b>核对范围与缺口</b>
        <ul>{r.limitations.map((line,i)=><li key={i}>{line}</li>)}</ul>
      </div>}
    </div>}
  </div>
}
