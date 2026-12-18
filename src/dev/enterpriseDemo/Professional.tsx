import React,{useState} from 'react'
import { ArrowLeft,ArrowUpRight,BookOpen,Check,ChevronDown,ClipboardList,Factory,GitFork,Grid3X3,MapPinned,ShieldCheck,Sparkles,TriangleAlert } from 'lucide-react'
import type { Props,Hazard,Risk } from './model'
import { ask,deviceId,profile,proFocus,related,relationHint,riskTone,same,type Profile } from './professionalData'
import { EquipmentAnalysis, ProfessionalList, ProfessionalRecord, type ProFilter } from './ProfessionalList'
import './professional.css'

const Industry = React.lazy(()=>import('./ProfessionalStudy'))
const tabs = [
  ['bowtie','蝴蝶图'],['jsa','JSA 作业分析'],['matrix','风险矩阵'],['cause','5 Why 与鱼骨图'],['map','风险地图'],['industry','行业方法库']
]
type Scene={p:Props;r:Risk;h?:Hazard;a:Profile}
function LinkLaw({p,a}:{p:Props;a:Profile}){
  return p.mods.includes('Q')?<div className="row"><button type="button" className="link" onClick={()=>p.go('query',a.law)}><BookOpen size={15}/>查相关法规</button>
    {a.law==='冲压 防护 联锁'&&<button type="button" className="link" onClick={()=>p.go('law','I05.s3542')}>冲压联锁历史手册 · 适用性待核</button>}</div>:null
}
function Proof({p,r,h,a}:Scene){
  const doc=p.docs.find(d=>d.id===r.docId&&d.kind==='ent')
  return <div className="pr-proof" data-testid="pro-evidence">
    <div className="between"><strong>企业依据与证据原文</strong><LinkLaw p={p} a={a}/></div>
    {doc?<><button className="link" onClick={()=>p.openDoc(doc.id)}>{doc.code} · {doc.version} · {doc.name} · {doc.status}<ArrowUpRight size={15}/></button>
      <blockquote>{doc.body}</blockquote></>:<p>缺少现行企业依据，需补充适用制度。</p>}
    {h&&<button className="pr-note" onClick={()=>p.openHazard(h.id)}><b>{h.id} · {h.status}</b>　{h.desc}</button>}
    {h&&related(r,h)&&<p className="muted" data-testid="pro-review-basis">
      {h.riskReview?.manual?'人工核查关联':h.riskReview?'样例关联依据':'历史核查关联'}　{h.riskReview?.reason||'请查阅本条隐患核查记录。'}
    </p>}
  </div>
}

export function ProfessionalLinks({p,h,r:linkedRisk}:{p:Props;h?:Hazard;r?:Risk}){
  const r=linkedRisk&&(!h||related(linkedRisk,h))?linkedRisk:undefined
  const obj=h||r
  if(!obj)return null
  const a=profile(r),device=deviceId(obj)
  const last=r?.logs.filter(x=>x.action.includes('验证')).at(-1)
  const demoCase=h && (h.id==='H-026'||h.recurId) ? p.hazards.find(t=>t.id===(h.recurId||'H-017')&&same(h,t)&&t.riskId===h.riskId&&t.status==='已销号') : undefined
  return <section className="pr-links">
    <div className="between"><b>专业分析</b><button className="link" type="button" data-testid="pro-ask" onClick={()=>ask(obj,r)}><Sparkles size={15}/>AI 安全助手</button></div>
    <div className="row">
      {!a&&<button type="button" className="btn small" data-testid="pro-record" onClick={()=>p.go('pro',proFocus('record',h?undefined:r,h))}>查看分析对象</button>}
      {r&&a&&<><button type="button" className="btn small primary" data-testid="pro-bowtie" onClick={()=>p.go('pro',proFocus('bowtie',r,h))}><GitFork size={14}/>蝴蝶图</button>
      <button type="button" className="btn small" data-testid="pro-jsa" onClick={()=>p.go('pro',proFocus('jsa',r,h))}><ClipboardList size={14}/>JSA 作业分析</button>
      <button type="button" className="btn small" data-testid="pro-matrix" onClick={()=>p.go('pro',proFocus('matrix',r,h))}><Grid3X3 size={14}/>风险矩阵</button></>}
      {device&&(p as Props&{equipment?:boolean}).equipment!==false&&<button type="button" className="btn small" onClick={()=>p.go('objects',device)}>设备档案</button>}
    </div>
    {r&&a&&<><span>{a.job}　·　{a.energy}　·　可能导致{a.harm}</span>
      <details><summary>{h?'AI 智能分析与核查建议':'AI 复评建议与评价依据'} · 样例</summary>
      <div className="pr-advice">
      <p><b>现场记录</b>　{obj.device} · {h?.desc || last?.note || '待补验证记录'}</p>
      <p><b>风险假设</b>　若{a.trigger}，可能出现{a.top}，造成{a.harm}。</p>
      <p><b>控制与缺口</b>　{r.control||'待制定'}。当前{r.check}，需排查{a.gap}，异常不等于失效。</p>
      <p><b>核查与整改</b>　补核{a.inquiry}。由{r.owner}对照工况和适用制度，记录偏差原因、处置及复测结果，交专业人员复评。</p>
      <p><b>案例与培训</b>　{demoCase?<button className="link" onClick={()=>p.openHazard(demoCase.id)}>同设备历史记录 {demoCase.id} · {demoCase.title}</button>:'暂无已核关联事故案例。'} 结合{a.job}开展异常识别与交接演练。</p>
      <p><b>评价与工具</b>　台账按人工评价保留等级。建议使用蝴蝶图定位控制、JSA 分步核查，LS 矩阵用于讨论。</p>
      <div className="row"><LinkLaw p={p} a={a}/><button className="link" onClick={()=>p.go('pro',proFocus('cause',r,h))}>5 Why 与鱼骨图</button>
      {r.docId&&p.docs.some(d=>d.id===r.docId)&&<button className="link" onClick={()=>p.openDoc(r.docId!)}>查看制度与资料</button>}</div>
      </div></details></>}
    {!a&&<span className="muted">{h?relationHint(h,p.risks):'尚无匹配的专业分析记录，可请助手梳理待核证据。'}</span>}
  </section>
}

function Bowtie(s:Scene){
  const {r,h,p,a}=s
  const [selected,set]=useState('P1')
  const state=r.check==='异常'?'控制异常':r.check==='有效'?'已验证有效':r.check
  const rows=[
    ['P1',a.trigger,a.safeguard,state,r.id==='R-001'?'防止防护条件不满足时出现危险运动。'+r.control:r.control||'需先明确控制要求',a.inquiry],
    ['P2',a.gap,'工况变更与交接','待验证','识别条件变化，交接未闭环事项','核对变更单、交接班次与责任人签字'],
    ['M1',a.harm,a.response,'待验证','控制事态扩大，减轻人员暴露','核对本设备对应的防护记录与演练情况'],
    ['M2',a.secondary,'应急响应与救护','待验证','缩短响应时间，防止次生损害','核对应急联络表、响应时间与演练记录']
  ]
  const current=rows.find(t=>t[0]===selected)!
  const logs=selected==='P1'?r.logs.filter(x=>x.action.includes('验证')):[]
  const linked=p.hazards.filter(x=>related(r,x))
  const tag=(v:string)=><span className={'tag '+(v==='控制异常'?'orange':v==='已验证有效'?'green':v==='明确失效'?'red':v==='控制存在'?'blue':'')}>{v}</span>
  const side=(prevent:boolean)=><div className={'pr-wing '+(prevent?'':'pr-right')}>
    {rows.filter(x=>x[0].startsWith(prevent?'P':'M')).map(([id,branch,label,status])=>
      <div key={id} className={'pr-path '+(selected===id?'pr-hot':'')}>
        <div className="pr-end">{branch}</div>
        <button type="button" className="pr-node" aria-pressed={id===selected} data-testid={'pro-barrier-'+id} onClick={()=>set(id)}>
          <span>{id}　{label}</span>{tag(status)}
        </button>
      </div>)}
  </div>
  return <>
    <section className="panel pr-diagram">
      <div className="pr-legend"><b>潜在威胁与原因</b><b>预防屏障</b><b>危险源</b><b>减缓屏障</b><b>潜在后果</b></div>
      <div className="pr-graph">
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          {rows.map(([id],i)=><path key={id} d={'M '+(i<2?'120':'880')+' '+(i%2?150:50)+' H '+(i<2?'350':'650')+' L 500 100'} stroke={id===selected?'#c25022':'#a6bdc4'} strokeWidth={id===selected?3:2} fill="none"/>)}
        </svg>
        {side(true)}
        <div className="pr-event"><TriangleAlert size={22}/><small>{a.energy}</small><b>{a.top}</b><small>失控顶事件</small></div>
        {side(false)}
      </div>
      <div className="pr-key"><span>屏障状态</span>{['控制存在','控制异常','已验证有效','待验证','明确失效'].map(v=><React.Fragment key={v}>{tag(v)}</React.Fragment>)}<span>点击屏障查看证据 · 指示异常不能判定失效</span></div>
    </section>
    <section className="panel pr-inspect" key={selected}>
      <div className="pr-facts">
        <div className="row"><ShieldCheck size={19}/><h2>{selected} · {current[2]}</h2>{tag(current[3])}</div>
        <p><b>屏障作用</b>　{current[4]}</p>
        <p><b>责任与周期</b>　{r.area} · {r.owner} · {r.cycle||'待定'}{selected!=='P1'&&'（风险责任人，屏障分工待核）'}</p>
        <p><b>退化与核查</b>　{selected==='P1'?a.gap+'。':''}{current[5]}</p>
        <p><b>最近检查</b>　{logs.length?logs.at(-1)!.date+' · '+logs.at(-1)!.note:'暂无该屏障的独立验证记录'}</p>
        {logs.length>0&&<details><summary>查看验证历史 · {logs.length}</summary>{logs.map((log,i)=><p key={i}>{log.date} · {log.action} · {log.note}</p>)}</details>}
        <div className="row">
          <button className="btn small primary" onClick={()=>p.openRisk(r.id)}>措施验证与复评</button>
          {h&&<button className="btn small" onClick={()=>p.openHazard(h.id)}>整改复查 · {h.id} {h.status}</button>}
        </div>
      </div>
      <div className="pr-facts">{selected==='P1'?<Proof {...s}/>:<><h3>核实依据</h3><p>候选屏障，尚缺对应的企业要求、检查原文与验证记录。核实后再确认是否存在及有效。</p><LinkLaw p={p} a={a}/></>}
        {p.mods.includes('H')&&<details><summary>关联风险下的隐患及整改 · {linked.length}</summary>
          {linked.map(x=><button key={x.id} className="pr-note" onClick={()=>p.openHazard(x.id)}>{x.id}　{x.title} · {x.status}</button>)}</details>}
      </div>
    </section>
  </>
}

type Step={name:string; action:string; people:string; factor:string; event:string; result:string; existing:string; proposal:string; verify:string; start:number; after:number}
function Jsa(s:Scene){
  const {p,r,a}=s
  const press=r.id==='R-001'
  const base:Step[]=[
    {name:press?'班前交接':'作业准备',action:press?'核对冲床编号、班次与点检记录':'核对'+a.job+'作业条件',people:'班组长、操作员',factor:a.gap,event:'异常状态未被识别',result:a.harm,
    existing:r.control||'尚未确认',proposal:'交接时逐项核对异常记录，留存处理回执',verify:a.inquiry,start:3,after:2},
    {name:press?'上料与取件':a.job,action:press?'核对防护装置状态与作业区域人员位置':'复核作业边界与人员位置',people:'当班操作员',factor:a.energy,event:a.top,result:a.harm,
    existing:a.safeguard+'（待核）',proposal:press?'由专业人员核验联锁实际动作并复核异常原因':'由专业人员复核'+a.safeguard+'的适用性与状态',verify:'防护状态与现场记录是否一致',start:4,after:2},
    {name:'异常处置与交班',action:'记录异常、处理情况与交接结果',people:'检修人员、班组长',factor:'异常原因未查明',event:'处置期间重复暴露',result:a.secondary,
    existing:a.response+'（待核）',proposal:'补齐工单、复核记录与交接确认',verify:'复核人与复测结果是否可回查',start:3,after:1}
  ]
  const key='ax-jsa-v2.'+jsaScope(p,r,s.h,a)
  const [steps,setSteps]=useState<Step[]>(()=>{
    try{
      const saved=JSON.parse(sessionStorage.getItem(key+'.working')||sessionStorage.getItem(key)||'null')
      if(saved?.title===r.title&&saved?.device===r.device&&Array.isArray(saved?.edits)&&saved.edits.length===base.length)
        return base.map((b,i)=>({...b,proposal:typeof saved.edits[i]==='string'?saved.edits[i]:b.proposal}))
    }catch{/* A new draft is always available. */}
    return base
  })
  const [index,choose]=useState(0)
  const [dirty,change]=useState(()=>{try{return !!sessionStorage.getItem(key+'.working')}catch{return false}})
  const t=steps[index]
  function save(){
    try{
      sessionStorage.setItem(key,JSON.stringify({device:r.device,title:r.title,edits:steps.map(b=>b.proposal)}))
      sessionStorage.removeItem(key+'.working')
      change(false)
      p.toast('已保存本标签页的 JSA 建议草稿，未改变台账')
    }catch{p.toast('浏览器暂时无法保存，草稿保留在当前页面')}
  }
  return <>
    <section className="panel pad pr-box">
      <div className="between"><h2>{a.job} · JSA / JHA · {r.id} V{r.version} · 样例试算</h2>
        <span className="muted">按步骤展开核查 · LS 试算，后果严重度暂取 4</span></div>
      <div className="pr-table" data-testid="pro-steps">
        <div className="pr-step"><span>作业步骤</span><span>危险因素</span><span>可能事件</span><span>潜在后果</span><span>初始 → 剩余</span><span>责任人</span></div>
        {steps.map((b,i)=><button key={i} className="pr-step" onClick={()=>choose(i)} aria-pressed={i===index}>
          <strong>0{i+1}　{b.name}</strong><span>{b.factor}</span><span>{b.event}</span><span>{b.result}</span><span><i className={'pr-chip '+riskTone(grade(b.start*4))}>{b.start*4}</i> → <i className={'pr-chip '+riskTone(grade(b.after*4))}>{b.after*4}</i></span><span>{r.owner} <ChevronDown size={14}/></span>
        </button>)}
      </div>
    </section>
    <section className="panel pr-inspect">
      <div className="pr-facts"><h3>0{index+1} · {t.name}</h3>
        <p><b>作业内容</b>　{t.action} · {t.people}</p>
        <p><b>现有控制</b>　{t.existing}</p>
        <p><b>核查重点</b>　{t.verify}</p>
        <label className="field">建议控制措施 · 草稿<textarea value={t.proposal} onChange={e=>{
          const next=steps.map((b,i)=>i===index?{...b,proposal:e.target.value}:b)
          setSteps(next);change(true)
          try{sessionStorage.setItem(key+'.working',JSON.stringify({device:r.device,title:r.title,edits:next.map(b=>b.proposal)}))}
          catch{p.toast('当前浏览器无法暂存，切换对象前请先保存')}
        }}/></label>
        <div className="row"><button className="btn primary small" disabled={!dirty||steps.some(b=>!b.proposal.trim())} onClick={save}><Check size={14}/>保存分析草稿</button><small>{dirty?'当前修改尚未保存':'草稿按风险版本保留在当前标签页'}</small></div>
      </div><div className="pr-facts"><Proof {...s}/><button className="link" onClick={()=>p.openRisk(r.id)}>查看关联隐患与风险详情 <ArrowUpRight size={14}/></button></div>
    </section>
  </>
}
function jsaScope(p:Props,r:Risk,h:Hazard|undefined,a:Profile){
  const doc=p.docs.find(x=>x.id===r.docId)
  return JSON.stringify(['晋安精工 · 一厂',r.id,r.version,r.area,r.device,r.title,r.control,a.job,h?.id,h?.title,r.docId,doc?.version])
}
function grade(score:number):Risk['level']{return score>=20?'重大':score>=10?'较大':score>=5?'一般':'低'}
function Matrix({r}:Scene){
  const [l,setL]=useState(3),[v,setV]=useState(4)
  const change=(l:number,v:number)=>{setL(l);setV(v)}
  const score=l*v
  const severity=['轻微','较轻','中等','严重','灾难性']
  const likelihood=['极少','偶发','可能','较可能','很可能']
  return <div className="panel pad pr-matrix">
    <div className="pr-box">
      <div className="between"><h2>风险矩阵 · L × S</h2><span className="tag orange">样例试算，不改台账</span></div>
      <div className="pr-grid" data-testid="pro-matrix-grid">
        <b>可能性 ↑</b>{severity.map((x,i)=><span key={x}>{i+1} {x}</span>)}
        {[5,4,3,2,1].map(x=><React.Fragment key={x}>
          <span>{x} {likelihood[x-1]}</span>
          {[1,2,3,4,5].map(y=><button key={y} aria-pressed={l===x&&v===y} aria-label={'可能性 '+x+' 严重性 '+y+' '+grade(x*y)} onClick={()=>change(x,y)} className={'pr-chip '+riskTone(grade(x*y))}>
            <b>{x*y}</b>{x===3&&y===4?<small>管控前</small>:x===2&&y===4?<small>预期</small>:null}
          </button>)}
        </React.Fragment>)}
      </div>
      <div className="between"><div className="row">{['低 1–4','一般 5–9','较大 10–19','重大 20–25'].map((item,i)=><span key={item} className={'pr-chip '+['blue','yellow','orange','red'][i]}>{item}</span>)}</div><b>后果严重度 →</b></div>
    </div>
    <div className="pr-facts"><h3>点选任意格，调整假设</h3>
      <div className={'pr-score pr-chip '+riskTone(grade(score))}>{l} × {v} = {score}　{grade(score)}风险</div>
      <p>L　{likelihood[l-1]}　·　S　{severity[v-1]}</p>
      <div className="row"><button className="btn small" onClick={()=>change(3,4)}>管控前 12</button><button className="btn small" onClick={()=>change(2,4)}>预期剩余 8</button></div>
      <p className="muted">仅假设控制有效后可能性降低一级。示例分数不代表本企业评价规则，试算不触发降级。</p>
      <h3>台账评价 · {r.level}风险</h3>
      {r.logs.filter(x=>x.action.includes('评')).map((x,i)=><p key={i}><b>{x.date}　{x.action}</b><br/>{x.note}</p>)}
    </div>
  </div>
}

function Causes({p,r,h,a}:Scene){
  const [step,set]=useState(0)
  const prompts=[
    ['现象',h?.title||a.trigger,'记录最初看到的状态与时间，区分指示和实际动作。'],
    ['设备',a.energy,'对照设备编号，核实'+a.safeguard+'是否满足性能要求。'],
    ['作业',a.job,'工况、人员或作业方式是否发生变化？'],
    ['交接',a.gap,'抽查前后班次异常处理是否有记录。'],
    ['管理','责任与验证闭环','核实'+r.owner+'负责的措施、复核周期和复测原文。']
  ]
  return <section className="panel pad pr-box">
    <div className="between"><h2>鱼骨图 · 原因核查</h2><span className="muted">点击分支查看 5 Why 追问 · 均为假设</span></div>
    <div className="pr-fish">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 50 H98 M20 12 L30 50 L20 88 M52 12 L62 50 L52 88" fill="none" stroke="#8ba7ae" strokeWidth="2" vectorEffect="non-scaling-stroke"/></svg>
      {[1,2,3,4,0].map(i=><button key={i} onClick={()=>set(i)} aria-pressed={i===step}><strong>{prompts[i][0]}</strong><br/>{prompts[i][1]}</button>)}
    </div>
    <div className="pr-facts"><h3>追问 {step+1} / 5 · {prompts[step][0]}</h3><p>{prompts[step][2]}</p>
      <div className="row"><button className="btn small" onClick={()=>set((step+1)%5)}>下一项追问</button>
        {h&&<button className="link" onClick={()=>h.status==='待核查'?p.openHazard(h.id):p.go('analysis',h.id)}>{h.status==='待核查'?'回到现场核查':'进入隐患复盘'}</button>}
      </div>
    </div>
  </section>
}
function MapView({p}:{p:Props}){
  const [area,choose]=useState('')
  const [level,filter]=useState('')
  const [mode,show]=useState('风险等级')
  const rows=p.risks.filter(r=>!level||r.level===level)
  const areas=[...new Set(rows.map(r=>r.area))]
  return <>
    <div className="between"><h2>风险分布 · 区域示意</h2>
      <div className="row"><select value={mode} aria-label="地图图层" onChange={e=>show(e.target.value)}>{['风险等级','关键控制','关联隐患'].filter(v=>v!=='关联隐患'||p.mods.includes('H')).map(v=><option key={v}>{v}</option>)}</select>
        <select value={level} aria-label="按等级筛选" onChange={e=>{filter(e.target.value);choose('')}}><option value="">全部等级</option>{['重大','较大','一般','低','待评估'].map(v=><option key={v}>{v}</option>)}</select>
      </div>
    </div>
    <div className="pr-map" data-testid="pro-map">
      {areas.map(name=><button key={name} aria-pressed={name===area} onClick={()=>choose(name===area?'':name)}>
        <b><Factory size={17}/>　{name}</b>
        {rows.filter(x=>x.area===name).map(x=><span key={x.id}><span>{x.id} · {x.device}</span>
          {mode==='风险等级'?<strong className={'pr-chip '+riskTone(x.level)}>{x.level}</strong>:mode==='关键控制'?<strong>{x.check}</strong>:<strong>{p.hazards.filter(y=>related(x,y)&&y.status!=='已销号').length} 未结</strong>}
        </span>)}
      </button>)}
      {!areas.length&&<p>当前条件没有风险记录。</p>}
    </div>
    <section className="panel pad pr-box"><div className="between"><b>{area||'全部区域'} · 点击风险查看验证与复评</b><button className="link" onClick={()=>p.go('risk')}>返回风险清单</button></div>
      {rows.filter(x=>!area||x.area===area).map(x=><button key={x.id} className="pr-note between" onClick={()=>p.openRisk(x.id)}><strong>{x.id}　{x.title}</strong><span>{x.owner}　{ x.check }　{ x.level } <ArrowUpRight size={14}/></span></button>)}
    </section>
  </>
}
export default function Professional(p:Props){
  const [tool,rid,hid]=p.focus.split('~')
  const [filter,change]=useState<ProFilter>(()=>({tab:tool==='equipment'?'equipment':p.mods.includes('R')&&!hid?'risk':'hazard',text:'',area:'',device:'',state:''}))
  const external=tool==='industry'||tool==='map'
  if(!external&&!rid&&!hid)return <ProfessionalList p={p} filter={filter} change={change}/>
  if(tool==='equipment'&&!hid)return <EquipmentAnalysis p={p} id={rid}/>
  const r=p.risks.find(x=>x.id===rid)
  const a=profile(r)
  const item=hid?p.hazards.find(x=>x.id===hid):undefined
  const h=item&&r&&related(r,item)?item:undefined
  if(!external&&(tool==='record'||!a)){
    if(item&&!rid)return <ProfessionalRecord p={p} h={item}/>
    if(r&&(!hid||h))return <ProfessionalRecord p={p} r={r} h={h}/>
  }
  const invalid=!r||!a||!!hid&&!h
  const scopes=p.risks.filter(profile)
  const title=tool==='industry'?'行业专业方法':tool==='map'?'风险地图':invalid?'专业分析':r.device+' · '+a.job
  return <div className="page pr-page">
    <div className="pagehead">
      <div><h1>{title}</h1><p>{external||invalid?'按对象选择分析方法 · 业务样例':r.area+'　/　'+r.id+' · '+r.title+(h?'　/　'+h.id+' · '+h.title:'')+'　·　样例'}</p></div>
      <div className="row">
        <button className="btn small" onClick={()=>p.go('pro')}><ArrowLeft size={14}/>返回分析清单</button>
        {!external&&!invalid&&<>{h&&<button className="btn small" onClick={()=>p.openHazard(h.id)}>隐患详情</button>}
          <button className="btn small" onClick={()=>p.openRisk(r.id)}>风险详情</button>
          <button className="btn small primary" onClick={()=>ask(h||r,r)}><Sparkles size={15}/>AI 安全助手</button></>}
        {!!scopes.length&&<select aria-label="选择分析情景" value={external||invalid?'':r.id} onChange={e=>p.go('pro',proFocus('bowtie',scopes.find(x=>x.id===e.target.value)))}>
          <option value="" disabled>选择风险情景</option>{scopes.map(x=><option key={x.id} value={x.id}>{x.id} · {x.device} · {profile(x)?.job}</option>)}
        </select>}
      </div>
    </div>
    <div className="pr-tabs">
      {tabs.filter(([id])=>id==='industry'||(id==='map'?p.mods.includes('R'):!invalid)).map(([id,label])=><button key={id} type="button" data-testid={'pro-tab-'+id} aria-pressed={tool===id} onClick={()=>p.go('pro',id==='industry'||id==='map'?id:proFocus(id,r,h))}>{id==='map'&&<MapPinned size={15}/>}{label}</button>)}
    </div>
    {tool==='map'&&p.mods.includes('R')?<MapView p={p}/>:tool==='industry'?<React.Suspense fallback={<p>正在载入行业方法…</p>}><Industry/></React.Suspense>:invalid?
      <section className="panel pad"><h2>请选择适用的业务场景</h2><p>当前对象没有匹配的分析记录。可在行业方法库中查看独立案例。</p></section>:
      <React.Fragment key={p.focus+jsaScope(p,r,h,a)}>
        {tool==='bowtie'?<Bowtie {...{p,r,h,a}}/>:tool==='jsa'?<Jsa {...{p,r,h,a}}/>:tool==='matrix'?<Matrix {...{p,r,h,a}}/>:tool==='cause'?<Causes {...{p,r,h,a}}/>:<p>未找到该项分析，请重新选择。</p>}
      </React.Fragment>}
  </div>
}
