import { ArrowLeft, BookOpen, ChevronRight, ClipboardList, Factory, ListChecks, MapPinned, Search, ShieldCheck, X } from 'lucide-react'
import { machines, type Props, type Risk, type Hazard } from './model'
import { ask, deviceId, profile, related, relationHint, riskTone, proFocus } from './professionalData'
import './professionalList.css'

const groups = {
  risk:{label:'风险清单',type:'风险',icon:ShieldCheck},
  hazard:{label:'隐患清单',type:'隐患',icon:ClipboardList},
  equipment:{label:'设备',type:'设备',icon:Factory},
  activity:{label:'作业活动',type:'作业活动',icon:ListChecks},
}
type Tab=keyof typeof groups
type State='已有样例'|'待分析'|'已排除'|'待确认'
type Row={
  tab:Tab; id:string; title:string; area:string; device:string; owner:string
  description:string; info:string; tone?:string; extra:string; state:State; focus:string
}
export type ProFilter={tab:Tab;text:string;area:string;device:string;state:string}
type ListProps={p:Props;filter:ProFilter;change:(next:ProFilter)=>void}
const normalized=(value:string)=>value.normalize('NFKC').toUpperCase().replace(/\s/g,'')
const recordNumber=(value:string)=>normalized(value).replace(/^(R|H|JG|JSA)-?0*(\d+)$/,'$1-$2')
const canShowEquipment=(p:Props)=>(p as Props&{equipment?:boolean}).equipment!==false
const devices=machines.map(([area,device])=>({area,device,id:deviceId({area,device})}))

// Use the current desk's visible records. An activity represents one exact risk
// scenario, not all operations on its equipment. Its JSA number is display-only.
function objectRows(p:Props){
  const rows:Row[]=[]
  for(const r of p.risks){
    const a=profile(r)
    const record:Row={
      tab:'risk',id:r.id,title:r.title,area:r.area,device:r.device,owner:r.owner,
      description:a?.job||'作业情景待确认',info:r.level,tone:riskTone(r.level),extra:'控制 · '+r.check,
      state:a?'已有样例':'待分析',focus:proFocus(a?'bowtie':'record',r),
    }
    rows.push(record)
    if(a)rows.push({...record,tab:'activity',id:r.id.replace(/^R-/,'JSA-'),title:a.job,
      description:r.id+' · '+r.title,focus:proFocus('jsa',r)})
  }
  for(const h of p.hazards){
    const r=p.risks.find(candidate=>related(candidate,h))
    const matched=!!profile(r)
    rows.push({
      tab:'hazard',id:h.id,title:h.title,area:h.area,device:h.device,owner:h.owner,
      description:h.category+' · '+h.created,info:h.status,tone:h.status.startsWith('待')?'orange':'grey',
      extra:p.mods.includes('R')?r?.id||(h.riskReview?.candidateId?'候选 '+h.riskReview.candidateId:'未关联'):h.owner,
      state:h.status==='已排除'?'已排除':matched?'已有样例':p.mods.includes('R')&&h.riskReview?.state==='candidate'?'待确认':'待分析',
      focus:matched?proFocus('bowtie',r,h):proFocus('record',undefined,h),
    })
  }
  if(canShowEquipment(p))for(const obj of devices){
    const risks=p.risks.filter(r=>deviceId(r)===obj.id)
    const hazards=p.hazards.filter(h=>deviceId(h)===obj.id)
    const owners=new Set([...risks,...hazards].map(x=>x.owner))
    rows.push({
      ...obj,tab:'equipment',title:obj.device,description:obj.area,owner:[...owners].join(' '),
      info:p.mods.includes('R')?risks.length+' 项风险':'',extra:p.mods.includes('H')?hazards.length+' 项隐患':'',
      state:risks.some(profile)?'已有样例':'待分析',focus:'equipment~'+obj.id,
    })
  }
  return rows
}

export function ProfessionalList({p,filter,change}:ListProps){
  const {text,area,device,state}=filter
  const tabs:Tab[]=[]
  if(p.mods.includes('R'))tabs.push('risk')
  if(p.mods.includes('H'))tabs.push('hazard')
  if(canShowEquipment(p))tabs.push('equipment')
  if(p.mods.includes('R'))tabs.push('activity')
  const tab=tabs.includes(filter.tab)?filter.tab:tabs[0]
  const entries=objectRows(p)
  const areas=[...new Set(entries.map(item=>item.area))]
  const names=[...new Set(entries.filter(item=>!area||item.area===area).map(item=>item.device))]
  const number=recordNumber(text)
  const key=normalized(text)
  const matched=entries.filter(item=>{
    if(area&&item.area!==area||device&&item.device!==device||state&&item.state!==state)return false
    if(!key)return true
    if(/^(R|H|JG|JSA)-\d+$/.test(number)&&!number.endsWith('-0'))return recordNumber(item.id)===number
    return [item.id,item.title,item.area,item.device,item.owner,item.description].some(v=>normalized(v).includes(key))
  })
  const rows=matched.filter(x=>x.tab===tab)
  const type=groups[tab]?.type||'分析对象'
  const switchText=(v:string)=>{
    const byPrefix:Record<string,Tab>={R:'risk',H:'hazard',JG:'equipment',JSA:'activity'}
    const prefix=recordNumber(v).match(/^(R|H|JG|JSA)-\d+$/)
    const next=prefix?byPrefix[prefix[1]]:tab
    change({...filter,text:v,tab:tabs.includes(next)?next:tab})
  }
  const reset=()=>change({...filter,text:'',area:'',device:'',state:''})
  return <div className="page pr-page" data-testid="pro-list">
    <div className="pagehead">
      <div><h1>专业分析</h1><p>选择分析对象，查看对应的蝴蝶图、作业安全分析与风险矩阵。</p></div>
      <div className="row">
        {p.mods.includes('R')&&<button className="btn" data-testid="pro-tab-map" onClick={()=>p.go('pro','map')}><MapPinned size={16}/>风险地图</button>}
        <button className="btn" data-testid="pro-tab-industry" onClick={()=>p.go('pro','industry')}><BookOpen size={16}/>行业方法库</button>
      </div>
    </div>
    <section className="panel pr-index">
      <div className="pr-index-tools">
        <div className="pr-switch" role="group" aria-label="分析对象类型">
          {tabs.map(id=>{
            const {label,icon:Icon}=groups[id]
            return <button type="button" key={id} aria-pressed={tab===id} data-testid={'pro-list-'+id}
              onClick={()=>change({...filter,tab:id,text:''})}><Icon size={16}/>{label} <b>{matched.filter(x=>x.tab===id).length}</b></button>
          })}
        </div>
        <div className="pr-index-filters">
          <div className="pr-index-search"><Search size={16}/>
            <input value={text} aria-label="搜索分析对象" placeholder="编号、名称、设备或责任人" onChange={e=>switchText(e.target.value)}/>
            {text&&<button aria-label="清空搜索" onClick={()=>switchText('')}><X size={16}/></button>}
          </div>
          <select aria-label="按区域筛选分析对象" value={area} onChange={e=>change({...filter,area:e.target.value,device:''})}>
            <option value="">全部区域</option>{areas.map(v=><option key={v}>{v}</option>)}
          </select>
          <select aria-label="按设备筛选分析对象" value={device} onChange={e=>change({...filter,device:e.target.value})}>
            <option value="">全部设备</option>{names.map(v=><option key={v}>{v}</option>)}
          </select>
          <select aria-label="按分析状态筛选" value={state} onChange={e=>change({...filter,state:e.target.value})}>
            <option value="">全部分析状态</option><option>已有样例</option><option>待确认</option><option>待分析</option><option>已排除</option>
          </select>
        </div>
      </div>
      <div className="pr-index-row pr-index-head" aria-hidden="true">
        <span>{type}编号</span><span>{type}名称</span><span>{tab==='equipment'?'相关责任人':'区域与设备'}</span>
        <span>{tab==='risk'||tab==='activity'?'等级与控制状态':tab==='hazard'?'治理与关联':'关联记录'}</span><span>分析状态</span><span>操作</span>
      </div>
      {rows.map(item=><button type="button" key={item.id} className="pr-index-row pr-entry" onClick={()=>p.go('pro',item.focus)} data-testid={'pro-object-'+item.id}>
        <span className="pr-index-id">{item.id}</span>
        <span><strong>{item.title}</strong><small>{item.description}</small></span>
        <span>{tab==='equipment'?item.owner||'待补充':<>{item.device}<small>{item.area}</small></>}</span>
        <span>{item.tone?<i className={'pr-chip '+item.tone}>{item.info}</i>:item.info}<small>{item.extra}</small></span>
        <span>{item.state}</span>
        <span className="pr-enter">{tab==='equipment'?'查看关联':item.state==='已有样例'?'查看分析':'查看记录'}<ChevronRight size={16}/></span>
      </button>)}
      {!rows.length&&<div className="pr-no-match">没有匹配的{type}记录。{(area||text||device||state)&&<button className="link" onClick={reset}>清除筛选</button>}</div>}
    </section>
  </div>
}

export function EquipmentAnalysis({p,id}:{p:Props;id:string}){
  const obj=canShowEquipment(p)&&devices.find(x=>x.id===id)
  const items=obj?objectRows(p).filter(row=>row.area===obj.area&&row.device===obj.device):[]
  return <div className="page pr-page" data-testid="pro-equipment-detail">
    <div className="pagehead">
      <div><h1>{obj?obj.id+' · '+obj.device:'找不到对应设备'}</h1><p>{obj?obj.area+'　/　选择具体记录，查看该项分析。':'请回到清单核对设备编号与访问权限。'}</p></div>
      <div className="row">
        <button className="btn" onClick={()=>p.go('pro')}><ArrowLeft size={15}/>返回分析清单</button>
        {obj&&<button className="btn" onClick={()=>p.go('objects',obj.id)}>设备档案</button>}
      </div>
    </div>
    {obj&&(['risk','hazard'] as const).map(tab=>{
      const rows=items.filter(row=>row.tab===tab)
      if(!rows.length)return null
      return <section key={tab} className="panel pad pr-box"><h2>{groups[tab].label} · {rows.length}</h2>
        {rows.map(row=><button key={row.id} className="pr-note between" data-testid={'pro-equipment-'+row.id} onClick={()=>p.go('pro',row.focus)}>
          <strong>{row.id}　{row.title}</strong><span>{row.description}</span><span>{row.state} <ChevronRight size={15}/></span>
        </button>)}
      </section>
    })}
    {obj&&!items.some(x=>x.state==='已有样例')&&<section className="panel pad pr-box">
      <p>这台设备暂无分析结果，请核对档案并补充适用的风险或隐患资料。</p>
      <button className="btn" onClick={()=>p.go('objects',obj.id)}>补充资料</button>
    </section>}
  </div>
}

export function ProfessionalRecord({p,h,r}:{p:Props;h?:Hazard;r?:Risk}){
  const item=h||r
  if(!item)return null
  return <div className="page pr-page">
    <div className="pagehead"><div><h1>{item.id} · {item.title}</h1><p>{item.area}　/　{item.device}</p></div>
      <button className="btn" onClick={()=>p.go('pro')}><ArrowLeft size={15}/>返回分析清单</button></div>
    <section className="panel pad pr-box">
      <h2>{h?'隐患核查':'风险评价'} · {h?.status||r?.level}</h2>
      <p>{h?.desc||r?.control}</p>
      <p className="muted">{h?relationHint(h,p.risks):'当前风险尚无匹配的专业分析记录。'}</p>
      <div className="row">
        {h?.status!=='已排除'&&<button className="btn primary" data-testid="pro-start-analysis" onClick={()=>ask(item,r)}>开始分析</button>}
        {(p as Props&{inventory?:boolean}).inventory&&<button className="btn" onClick={()=>p.go('inventory')}>补充资料</button>}
        <button className="btn" onClick={()=>h?p.openHazard(h.id):p.openRisk(item.id)}>{h?'隐患详情':'风险详情'}</button>
      </div>
    </section>
    <section className="panel pad pr-box"><h2>处理记录</h2>
      {item.logs.map((x,i)=><p key={i}>{x.date}　<b>{x.action}</b>　{x.note}</p>)}
    </section>
  </div>
}
