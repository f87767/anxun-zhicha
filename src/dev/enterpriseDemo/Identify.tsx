import { useState } from 'react'
import {FileSearch, PenLine, X} from 'lucide-react'
import data from './identification.json'
import type {Props} from './model'
export default function Identify(p:Props){
 const group=p.focus.startsWith('sample-Q')?'Q':'P'
 const [variant,set]=useState<'method'|'direct'>('method')
 const [ref,locate]=useState('')
 const [edit,change]=useState(-1)
 const [body,write]=useState('')
 const record=data[(group+'-'+variant) as keyof typeof data]
 const {target,rows}=record
 const originals=record.originals as Record<string,{name:string;quote:string;location:string}>
 const source=originals[ref]
 function reset(){change(-1);locate('')}
 return <div className="page">
 <div className="pagehead"><div><h1>事前风险辨识</h1><p>基于两份企业样例原件的本机千问首答。未提供现场异常或风险清单，所有建议均待专业复核。</p></div>
 <button className="btn" onClick={()=>p.go('inventory')}>资料盘点</button></div>
 <div className="row">{(['P','Q'] as const).map(g=><button key={g} className={'btn '+(group===g?'primary':'')} onClick={()=>{reset();p.go('identify','sample-'+g)}}>{data[(g+'-method') as keyof typeof data].target.machine}</button>)}</div>
 <div className="panel pad ax-gap">
   <div className="between"><div><h2>{target.owner}　·　{target.mode}</h2><p className="muted">{target.site}　{target.code}　{target.machine}</p></div>
    <div className="ax-tabs">
     <button aria-pressed={variant==='direct'} onClick={()=>{set('direct');reset()}}>直接分析</button>
     <button aria-pressed={variant==='method'} onClick={()=>{set('method');reset()}}>按步骤辨识</button>
    </div></div>
    <div className="row"><span className="muted">原始资料</span>{Object.keys(originals).map(k=><button className="btn small" key={k} onClick={()=>locate(k)}>{k}</button>)}</div>
    {source&&<section className="u-source"><div className="between"><b>{source.name}　{source.location}</b><button className="btn small" onClick={()=>locate('')}><X size={13}/>关闭</button></div><p>{source.quote}</p></section>}
 </div>
 <div className="between"><h2>JSA 作业分析草稿</h2><span className="tag orange">候选 {rows.length} 项 · 企业现状未知</span></div>
 <p className="muted">左栏按引用显示原文，后两栏保留模型推断。附件未提供不等于现场没有制度，检修日期和人员代称不能证明维护状态或资质。</p>
 <div className="panel u-jsalist">{rows.map((r,i)=><section key={variant+i}>
 <div><b>场景 {i+1}　·　原文</b>{r.keys.map(k=><button key={k} className="u-quote" onClick={()=>{locate(k);window.scrollTo(0,0)}}><FileSearch size={13}/>{k}　{originals[k]?.quote}</button>)}</div>
 <div><b>风险推断</b><p>{r.risk}</p><details><summary>模型对资料的解读</summary>{r.fact}</details></div>
 <div><b>控制建议与缺口</b><p>{r.advice}</p><p className="muted">待核　{r.unknown}</p>
 {p.createR&&<button className="link" onClick={()=>{change(i);write([target.owner,target.machine+' · '+target.mode,r.risk,r.advice,'待核 '+r.unknown].join('\n'))}}><PenLine size={14}/>编辑 JSA 草稿</button>}
 </div>
 {edit===i&&<div className="u-span"><textarea rows={6} value={body} onChange={e=>write(e.target.value)}/><button className="btn primary" onClick={()=>{window.dispatchEvent(new CustomEvent('ax-draft',{detail:{kind:'risk',sourceId:'sample-'+group,title:target.machine+' · '+target.mode+' JSA',body,source:target.owner+' · '+(variant==='method'?'按步骤辨识':'直接分析')+' · '+r.keys.join('、')}}));change(-1)}}>转为风险辨识草稿</button></div>}
 </section>)}</div>
 </div>
}
