import { useState } from 'react'
import { type Props } from './model'
import { formal, overdue } from './data'
import { ArrowRight, Filter } from 'lucide-react'
type Cell={key:string;total:number;items:string[]}
function bars<T extends {id:string}>(rows:T[],key:(t:T)=>string){
  const map=new Map<string,string[]>()
  for(const r of rows){const k=key(r);map.set(k,[...(map.get(k)||[]),r.id])}
  return Array.from(map,([key,items])=>({key,items,total:items.length}))
}
export default function Statistics(p:Props){
  const [selected,choose]=useState<Cell>(),[period,range]=useState('全部')
  const hs=p.hazards.filter(formal).filter(h=>period==='全部'||h.created.startsWith(period))
  const closed=hs.filter(h=>h.status==='已销号')
  const H=p.mods.includes('H'),R=p.mods.includes('R')
  const tiles:[string,Cell[],string][]=[]
  if(H){
    tiles.push(['隐患趋势',bars(hs,h=>h.created.slice(0,7)).sort((a,b)=>a.key.localeCompare(b.key)),'#21877e'],
    ['整改进度',bars(hs,h=>h.status),'#3a71b3'],['重复问题',bars(hs.filter(x=>x.recurId),x=>x.title),'#c07234'],
    ['部门分布',bars(hs,x=>x.area),'#258d9c'],['设备分布',bars(hs,x=>x.device),'#6379b0'])
  }
  if(R)tiles.push(['风险等级分布',bars(p.risks,x=>x.level),'#ac5636'],['关键控制状态',bars(p.risks,x=>x.check),'#28886e'])
  return <div className="page">
    <div className="pagehead"><div><h1>统计分析</h1><p>晋安精工 · 台账样例。点选柱条可回到业务记录，风险按当前清单统计。</p></div>
      <div className="row">{H&&<><Filter size={16}/><select aria-label="隐患发现月份" value={period} onChange={e=>{range(e.target.value);choose(undefined)}}>{['全部',...Array.from(new Set(p.hazards.map(h=>h.created.slice(0,7)))).sort()].map(m=><option value={m} key={m}>{m==='全部'?'全部月份':m}</option>)}</select><button className="btn" onClick={()=>p.go('analysis')}>隐患分析</button>
      {(p as Props&{scope:boolean}).scope&&<button className="btn primary" onClick={()=>p.go('analysis','external')}>核对外部台账</button>}</>}
      </div></div>
    <div className="u-card-grid">
      {H&&<><section className="panel pad"><p>已确认隐患</p><strong className="u-num">{hs.length}</strong><span className="muted">其中逾期 {hs.filter(overdue).length} 项</span></section>
      <section className="panel pad"><p>销号率</p><strong className="u-num">{hs.length?Math.round(100*closed.length/hs.length)+'%':'—'}</strong><span className="muted">已销号 {closed.length} 项</span></section></>}
      {R&&<section className="panel pad"><p>待核关键控制</p><strong className="u-num">{p.risks.filter(r=>r.check!=='有效').length}</strong><button className="link" onClick={()=>p.go('control')}>查看措施验证 <ArrowRight size={14}/></button></section>}
    </div>
    {selected&&<section className="panel pad ax-gap"><div className="between"><h2>{selected.key} · {selected.total} 项</h2><button className="link" onClick={()=>choose(undefined)}>收起</button></div>
    {[...p.hazards,...p.risks].filter(t=>selected.items.includes(t.id)).map(t=><button className="link" key={t.id} onClick={()=>t.id.startsWith('H')?p.openHazard(t.id):p.openRisk(t.id)}>{t.id} · {t.device} · {t.title}</button>)}</section>}
    <div className="u-tiles">{tiles.map(([title,cells,color])=><section className="panel pad ax-gap" key={title}><h2>{title}</h2>
      {!cells.length&&<p>当前范围未见匹配记录</p>}
      {cells.map(c=><button className="u-chartbar" key={c.key} onClick={()=>{choose(c);window.scrollTo(0,0)}}><span>{c.key}</span><span><i style={{width:(c.total/Math.max(...cells.map(x=>x.total))*100)+'%',background:color}}/></span><b>{c.total}</b></button>)}
      </section>)}</div>
  </div>
}
