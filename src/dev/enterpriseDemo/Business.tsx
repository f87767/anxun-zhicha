import PhoneView from './PhoneView'
import { useEffect, useState, lazy, Suspense } from 'react'
import { ArrowRight, ArrowUpRight, Building2, ChartNoAxesCombined, ChevronDown, ChevronRight, ClipboardCheck, FileStack, FolderOpen, LayoutDashboard, LibraryBig, ListChecks, MessagesSquare, Network, Scale, Send, ShieldAlert, Sparkles, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { company,machines,today,type Props,type View } from './model'
import { formal } from './data'
import { related } from './professionalData'
import { validSample } from './sampleDraft'
const Assistant=__WORKBENCH__ ? lazy(()=>import('./Assistant')) : null
type Nav=[string,LucideIcon,View,Array<[View,string]>?]
const nav:Nav[]=[
  ['工作台',LayoutDashboard,'home'],
  ['AI安全助手',MessagesSquare,'assistant'],
  ['法律法规',Scale,'law',[['law','法规目录'],['query','条款检索']]],
  ['企业资料',FolderOpen,'ent',[['ent','制度与规程'],['inventory','资料盘点与核对'],['directory','资料清册'],['mine','我的文件'],['objects','设备档案'],['organization','组织与岗位'],['systems','系统连接']]],
  ['隐患排查治理',ClipboardCheck,'ledger',[['plan','排查计划与检查'],['ledger','隐患台账'],['assign','核查与派发'],['fix','整改反馈'],['verify','复查验收']]],
  ['风险分级管控',ShieldAlert,'risk',[['risk','风险清单'],['identify','风险辨识'],['rate','辨识与评价'],['control','措施验证'],['recheck','异常与复评']]],
  ['专业分析',Network,'pro'],
  ['统计分析',ChartNoAxesCombined,'stats',[['stats','安全概览'],['analysis','隐患分析']]],
]
export function UnifiedNav(p:Props&{allowed:(v:View)=>boolean;counts:Partial<Record<View,number>>}){
  return <>{nav.filter(([, ,v])=>p.allowed(v)).map(([name,I,v,items])=>{
    const active=v===p.view||items?.some(([key])=>key===p.view)
    return <div key={v}><button data-nav={v} aria-current={active?'page':undefined} className={'ax-start u-menu '+(active?'active':'')} onClick={()=>p.go(v)}>
    <I size={18}/>{name}{items && (active?<ChevronDown size={14}/>:<ChevronRight size={14}/>)}</button>
    {active&&items?.filter(([k])=>p.allowed(k)).map(([k,t])=><button key={k} data-nav-child={k} className={'ax-child '+(p.view===k&&p.focus!=='external'?'active':'')} onClick={()=>p.go(k)}>{t}{!!p.counts[k]&&<span className="ax-count">{p.counts[k]}</span>}</button>)}
    {active&&v==='stats'&&p.mods.includes('H')&&(p as Props&{scope?:boolean}).scope&&<button className={'ax-child '+(p.focus==='external'?'active':'')} onClick={()=>p.go('analysis','external')}>外部台账核对</button>}
    </div>})}</>
}
function contextOf(p:Props){
  const ids=p.view==='pro'?p.focus.split('~'):[p.focus]
  if(p.view==='objects'||(p.view==='pro'&&ids[0]==='equipment')){
    const id=p.view==='objects'?p.focus||'JG-01':ids[1]
    const m=machines.find((_,i)=>id==='JG-0'+(i+1))
    return m&&!ids[2]&&(p as Props&{equipment?:boolean}).equipment!==false?[company+'（样例）',id,...m].join(' · '):'设备待核实，请重新选择。'
  }
  const h=['ledger','plan','assign','fix','verify','pro'].includes(p.view)?p.hazards.find(x=>x.id===(p.view==='pro'?ids[2]:p.focus)):undefined
  const requested=['risk','rate','control','recheck','pro'].includes(p.view)?p.risks.find(x=>x.id===(p.view==='pro'?ids[1]:p.focus)):undefined
  const linked=h&&p.risks.find(x=>related(x,h))
  if(p.view==='pro'&&((ids[2]&&(!h||(ids[1]&&requested!==linked)))||(ids[1]&&!requested)))return '关联对象待核实，请重新选择。'
  const r=requested||(p.view==='pro'&&ids[0]==='record'?undefined:linked)
  if(p.view==='inventory'||p.focus==='external') return '临时授权资料核对。未授权助手访问当前文件，请仅提供核查思路。'
  if(p.view==='identify') return '事前风险辨识。企业样本为独立对象，未授权读取作业文件。'
  return [company+'（样例）',h&&[h.id,h.device,h.title,h.desc,h.status].join(' '),r&&[r.id,r.device,r.title,r.level,r.control,r.check].join(' '),
    p.view==='pro'&&!h&&!r?'专业分析，未指定具体对象':null,
    (p.view==='law'||p.view==='query')&&p.focus?'法规定位 '+p.focus:null].filter(Boolean).join(' · ')
}
function ask(query='',side=false,context='',send=false){
  window.dispatchEvent(new CustomEvent('ax-ask',{detail:{query,side,context,send}}))
}
export function TitleActions(p:Props){
  const temporary=p.view==='inventory'||p.focus==='external'||p.view==='identify'
  return <div className="row u-actions">
    {!temporary&&<span className="ax-desktop row u-org"><Building2 size={15}/>{company}<span className="tag">样例</span></span>}
    {temporary&&<span className="ax-desktop muted">{p.view==='identify'?'独立企业样本':'按当前任务授权'}</span>}
    <PhoneView/>
    <button className="btn small" onClick={()=>p.go('drafts')}><FileStack size={15}/>业务草稿</button>
    {!!p.mods.length&&p.view!=='assistant'&&<button className="btn u-ai small" data-testid="u-ask" onClick={()=>ask('',true,contextOf(p))}><Sparkles size={15}/>AI助手</button>}
    <span className="ax-avatar ax-desktop">周</span>
  </div>
}
export function Landing(p:Props){
  const [q,set]=useState('')
  const h=p.hazards.find(x=>x.id==='H-026'),r=p.risks.find(x=>x.id==='R-001')
  const quick=[h&&'3 号冲床的联锁指示异常，复查要核对什么？',p.mods.includes('Q')&&'如何查找法规中的隐患排查要求？',r&&'风险复评需要哪些材料？'].filter(Boolean) as string[]
  return <div className="u-landing">
    {!!p.mods.length&&<section className="u-prompt">
      <div className="between"><h1><Sparkles size={22}/>今天想核对什么？</h1><span>{today} · 周五</span></div>
      <form onSubmit={e=>{e.preventDefault();ask(q,false,q.includes('冲床')&&h?[h.device,h.id,h.title,h.desc,h.status].join(' '):contextOf(p),!!q.trim());set('')}}>
        <input aria-label="向AI安全助手提问" placeholder="询问法规条款、现场风险，或整理一份核查报告…" value={q} onChange={e=>set(e.target.value)}/>
        <button aria-label="发送问题"><Send size={17}/></button>
      </form>
      <div className="u-quick">{quick.map(t=><button key={t} onClick={()=>ask(t,false,t.includes('冲床')&&h?[h.device,h.id,h.title,h.desc,h.status].join(' '):contextOf(p),true)}>{t}<ArrowUpRight size={13}/></button>)}</div>
    </section>}
    <section className="panel u-focus">
      <div className="between"><b>业务直达</b><span className="muted">按对象查看</span></div>
      {h&&<button onClick={()=>p.openHazard(h.id)}><ClipboardCheck size={17}/><span>{h.id} · {h.title}</span><em>{h.status}</em><ChevronRight size={15}/></button>}
      {r&&<button onClick={()=>p.go('pro','bowtie~'+r.id+(h?.riskId===r.id?'~'+h.id:''))}><Network size={17}/><span>关键控制与风险路径</span><em>蝴蝶图</em><ChevronRight size={15}/></button>}
      {p.mods.includes('R')&&<button onClick={()=>p.go('identify')}><ListChecks size={17}/><span>新企业作业风险辨识</span><em>JSA 草稿</em><ChevronRight size={15}/></button>}
      {(p as Props&{inventory:boolean}).inventory&&<button onClick={()=>p.go('inventory')}><LibraryBig size={17}/><span>企业资料与措施核对</span><em>上传资料</em><ChevronRight size={15}/></button>}
    </section>
  </div>
}
export function MaterialActions(p:Props&{external?:boolean;organization?:boolean}){
  if(p.organization) return <div className="page"><div className="pagehead"><h1>组织与岗位</h1><span className="tag">企业样例</span></div>
    <div className="u-card-grid">{machines.map(([area,device],i)=>{
      const hs=p.hazards.filter(x=>x.area===area),rs=p.risks.filter(x=>x.area===area)
      return <section key={area} className="panel pad ax-gap"><h2>{area}</h2><b>{device}</b><p>管控责任岗　{[...new Set(rs.map(x=>x.owner))].join('、')||'待分配'}</p><p>排查与整改　{[...new Set(hs.map(x=>x.owner).filter(Boolean))].join('、')||'待核'}</p><span className="muted">已确认隐患 {hs.filter(formal).length} 项 · 风险 {rs.length} 项</span>
      <button className="link" onClick={()=>p.go('objects','JG-0'+(i+1))}>查看设备与关联记录 <ArrowRight size={15}/></button></section>})}</div></div>
  return <div className="pagehead"><div><h1>{p.external?'外部台账核对':'资料盘点与核对'}</h1><p>{p.external?'核实统计口径、期间与覆盖范围，按记录查看原始依据。':'按企业建立临时任务。上传设备台账、现场记录及制度后，可核对控制项与复测记录。'}</p></div>
  <div className="row">{!p.external&&<button className="btn" onClick={()=>p.go('directory')}>资料清册</button>}{p.mods.includes('H')&&(p as Props&{scope:boolean}).scope&&<button className="btn" onClick={()=>p.external?p.go('analysis'):p.go('analysis','external')}>{p.external?'本企业分析':'外部台账核对'}</button>}</div></div>
}

type Draft={kind:'hazard'|'risk';title:string;body:string;source:string;sourceId?:string;device?:string;area?:string;id:string;identity?:string}
type Ask={side?:boolean;query:string;context?:string;send?:boolean;nonce:number}
export function BusinessOverlays(p:Props){
  const [drafts,save]=useState<Draft[]>([]), [edit,change]=useState<Draft>(), [open,show]=useState(false), [launch,set]=useState<Ask>()
  const allowed=(d:Draft)=>d.kind==='risk'?p.mods.includes('R')&&p.createR:p.mods.includes('H')&&p.createH
  const full=p.view==='assistant'
  useEffect(()=>{
    const onAsk=(e:Event)=>{
      const a=(e as CustomEvent<Ask>).detail
      if(!p.mods.length)return
      show(!!a.side)
      if(!a.side&&!full)p.go('assistant')
      set({...a,query:a.query||'',context:a.context||contextOf(p),nonce:Date.now()})
    }
    const onDraft=(e:Event)=>{
      const draft=(e as CustomEvent<Draft>).detail
      if(!validSample(draft,p.focus)||(draft.identity&&p.view!=='identify')){p.toast('草稿来源与当前辨识对象不符，请重新打开对应步骤');return}
      if(!allowed(draft)){p.toast('当前岗位没有创建此类草稿的权限');return}
      show(false)
      change({...draft,id:crypto.randomUUID()})
    }
    const reset=()=>{show(false);set(undefined);change(undefined);save([])}
    const esc=(e:KeyboardEvent)=>{
      if(e.key!=='Escape'||document.querySelector('dialog[open]'))return
      const collapse=document.querySelector<HTMLButtonElement>('.u-side-open .axai-evidence .aev-head button,.u-full .axai-evidence .aev-head button')
      if(!edit&&collapse){e.preventDefault();collapse.click();return}
      if(open||edit){e.preventDefault();if(edit)change(undefined);else show(false)}
    }
    window.addEventListener('ax-ask',onAsk);window.addEventListener('ax-draft',onDraft);window.addEventListener('ax-reset',reset);window.addEventListener('keydown',esc,true)
    return ()=>{window.removeEventListener('ax-ask',onAsk);window.removeEventListener('ax-draft',onDraft);window.removeEventListener('ax-reset',reset);window.removeEventListener('keydown',esc,true)}
  })
  useEffect(()=>{
    if(edit?.identity)p.toast('对象已切换，草稿弹窗已关闭。未保存的弹窗修改未写入业务草稿。')
    show(false);change(undefined)
  },[p.view,p.focus,p.mods.join('')])
  return <>
    {!!p.mods.length&&Assistant&&<div hidden={!open&&!full} className={full?'u-full':'u-side'+(open?' u-side-open':'')}>
      <Suspense fallback={<p>正在打开助手…</p>}><Assistant key={p.mods.join('')} {...p} side={!full} launch={launch} context={contextOf(p)} close={()=>full?p.go('home'):show(false)}/></Suspense>
    </div>}
    {p.view==='drafts'&&<div className="page"><div className="pagehead"><div><h1>业务草稿</h1><p>当前标签页的工作记录，需审核后另行登记。刷新会清空本次草稿。</p></div></div>
      {!drafts.some(allowed)&&<section className="panel pad">在法规条款、AI 回答或辨识候选中创建核查草稿。</section>}
      {drafts.filter(allowed).map(d=><section className="panel pad ax-gap" key={d.id}><div className="between"><h2>{d.title}</h2><span className="tag orange">{d.kind==='risk'?'风险辨识':'隐患核查'} · 待核</span></div><p style={{whiteSpace:'pre-wrap'}}>{d.body}</p><span className="muted">依据　{d.source}</span><div className="row">
        <button className="btn small" onClick={()=>change(d)}>编辑</button>
        {d.sourceId&&<button className="btn small" onClick={()=>p.go(d.sourceId!.startsWith('sample-')?'identify':'law',d.sourceId)}>返回来源</button>}
        <button className="link" onClick={()=>save(list=>list.filter(x=>x.id!==d.id))}>删除</button></div></section>)}
    </div>}
    {edit&&allowed(edit)&&<div className="overlay u-draft-edit"><section className="panel pad ax-gap" role="dialog" aria-label="业务草稿"><div className="between"><h2>{edit.kind==='risk'?'风险辨识':'隐患核查'}草稿</h2><button className="btn" onClick={()=>change(undefined)}><X size={15}/>关闭</button></div>
        <label>标题<input readOnly={!!edit.identity} value={edit.title} onChange={e=>change({...edit,title:e.target.value})}/></label>
        <label>待核内容<textarea rows={7} value={edit.body} onChange={e=>change({...edit,body:e.target.value})}/></label>
        <p className="muted">依据　{edit.source}</p><p>保留在当前标签页，不直接登记或变更管控等级。{edit.identity&&'请保留正文前两行来源标识，切换对象前先保存。'}</p>
        <div className="row"><button disabled={!edit.title.trim()||!edit.body.trim()} className="btn primary" onClick={()=>{
          if(!validSample(edit,p.view==='identify'?p.focus:undefined)){p.toast('正文与草稿来源不一致，请核对企业、方法和步骤后再保存');return}
          save(list=>[edit,...list.filter(x=>x.id!==edit.id)]);change(undefined);p.toast('草稿已保存，待人工核对');p.go('drafts')}}>保存草稿</button>
        {edit.sourceId&&<button className="btn" onClick={()=>{p.go(edit.sourceId!.startsWith('sample-')?'identify':'law',edit.sourceId);change(undefined)}}>返回来源</button>}</div></section></div>}
  </>
}
