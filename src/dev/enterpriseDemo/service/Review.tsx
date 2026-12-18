import { useState } from 'react'
import { ArrowUpRight, CircleCheck, Search } from 'lucide-react'
import { makePlan, type Conditions, type Plan, type Preview, type Receipt, type Snapshot, type Row } from './contract'

type Props = {
  snapshot: Snapshot
  draft?: Conditions
  update: (c: Conditions) => void
  run: (p: Plan) => void
  prepare: (p: Plan) => void
  preview?: Preview
  reusable: (p: Plan) => boolean
  result?: Receipt
  busy: boolean
  locate: (r: Row) => void
}

function toggle(set: string[], value: string) {
  return set.includes(value) ? set.filter(x => x !== value) : [...set, value]
}

export default function Review({snapshot: s, draft, update, run, result, busy, locate, preview, prepare, reusable}: Props) {
  const o = s.options
  if (!o || !o.tables.length) return <section className="panel pad">
    <h2>核对条件</h2>
    <p className="muted">请在此任务中选择外部台账。服务确认表结构与字段后才能按整月核对，正文可读不代表可统计。</p>
  </section>
  const c = draft ?? {
    entity: o.entities.length === 1 ? o.entities[0] : '', start: o.months[0] || '',
    end: o.months.at(-1) || '', date: o.dateFields.length === 1 ? o.dateFields[0] : '',
    specialty: '', states: [], platforms: [], key: o.keys.length === 1 ? o.keys[0] : [],
  }
  const change = (v: Partial<Conditions>) => update({...c, ...v})
  const {plan, errors} = makePlan(s, c)
  const repeat=plan && reusable(plan)
  const selection = (title: string, choices: string[], selected: string[], set: (v:string[]) => void) =>
    <div className="rc-choice"><b>{title}</b>
      <div className="row">
        {[...new Set([...choices, ...selected])].map(x =>
          <label key={x} className={!choices.includes(x) ? 'rc-invalid' : ''}>
            <input type="checkbox" checked={selected.includes(x)} onChange={() => set(toggle(selected,x))} />{x}
          </label>)}
        {!choices.length && <span className="muted">服务尚未提供有效选项</span>}
      </div>
    </div>
  return <>
    <section className="panel pad rc-stack">
      <div className="between"><h2>核对条件</h2><span className="tag blue">人工确认 · 不调用模型</span></div>
      <p className="muted">范围来自当前授权表。只支持整月，不支持任意日区间。没有覆盖证明的月份由服务标为未知。</p>
      <fieldset disabled={busy} className="rc-stack">
        <div className="rc-grid">
          <label>统计主体<select value={c.entity} onChange={e=>change({entity:e.target.value})}>
            <option value="">请选择</option>{o.entities.map(x=><option key={x}>{x}</option>)}</select></label>
          <label>日期字段<select value={c.date} onChange={e=>change({date:e.target.value})}>
            <option value="">请选择</option>{o.dateFields.map(x=><option key={x}>{x}</option>)}</select></label>
          <label>去重字段<select value={c.key.join(' + ')} onChange={e=>change({key:o.keys.find(k=>k.join(' + ')===e.target.value) || []})}>
            <option value="">请选择</option>{o.keys.map(k=><option key={k.join()}>{k.join(' + ')}</option>)}</select></label>
          <label>起始月份<input type="month" list="rc-months" value={c.start} onChange={e=>change({start:e.target.value})} /></label>
          <label>结束月份<input type="month" list="rc-months" value={c.end} onChange={e=>change({end:e.target.value})} /></label>
          <datalist id="rc-months">{o.months.map(m=><option key={m} value={m}/>)}</datalist>
          <label>检查专业<input placeholder="按原值匹配" list="rc-specialties" value={c.specialty} onChange={e=>change({specialty:e.target.value})} /></label>
          <datalist id="rc-specialties">{o.specialties.map(v=><option key={v} value={v}/>)}</datalist>
        </div>
        <div className="row"><b>可选专业</b>{o.specialties.map(v=>
          <button key={v} type="button" className="btn small" aria-pressed={v===c.specialty} onClick={()=>change({specialty:v})}>{v}</button>)}</div>
        {selection('状态（可多选）',o.statuses,c.states,states=>change({states}))}
        {selection('来源平台（不选表示全部）',o.platforms,c.platforms,platforms=>change({platforms}))}
      </fieldset>
      <div className="rc-summary">
        <b>本次限定</b>
        <p>{[c.entity,c.start+' 至 '+c.end,c.date,c.specialty,c.states.join(' 或 '),c.platforms.join(' 或 ') || '全部平台'].filter(Boolean).join(' · ')}</p>
        <p>按 {c.key.join(' + ') || '待选字段'} 去重，显示行号与原文位置。</p>
        {errors.map(e=><p className="rc-invalid" key={e}>{e}</p>)}
      </div>
      {preview && <div className="rc-summary" data-testid="service-preview">
        <b>服务预检通过，请确认以下来源与条件</b>
        {preview.mappings.map((m,i)=><p key={i}>{m}</p>)}
        <p>有完整覆盖依据的月份为 {preview.covered.join('、') || '暂无'}。未覆盖不代表零条。</p>
      </div>}
      {repeat && <p>沿用已确认条件，服务将重新核验当前授权的全部表。</p>}
      <div className="between">
        <p className="muted">只有收到当前快照的有效回执才显示数字。</p>
        {preview || repeat ?
          <button className="btn primary" disabled={!plan || busy} onClick={()=>plan && run(plan)}><CircleCheck size={16}/>确认条件并核对</button> :
          <button className="btn primary" disabled={!plan || busy} onClick={()=>plan && prepare(plan)}>预检条件</button>}
      </div>
    </section>
    {result && plan && <Results key={result.id} receipt={result} s={s} locate={locate} />}
  </>
}

function Results({ receipt:r, s, locate }: {receipt:Receipt; s:Snapshot; locate:(r:Row)=>void}) {
  const [filter, set] = useState('')
  const displayed = r.rows.filter(row=>filter==='added' ? row.added : !filter || row.month===filter)
  const added = r.rows.filter(row=>row.added)
  const selected = r.months.find(m=>m.month===filter)
  return <section className="panel pad rc-stack" data-testid="service-receipt">
    <div className="between"><h2>外部台账核对结果</h2><span className="tag green">范围已核实 · 已返回回执</span></div>
    <p className="muted rc-break">回执 {r.id} · 快照 {r.snapshot_id}</p>
    <div className="rc-metrics">
      <button aria-pressed={!filter} onClick={()=>set('')}>当前可见合计<strong>{r.visible_total ?? '未知'}</strong></button>
      {r.months.map(m=><button key={m.month} aria-pressed={filter===m.month} onClick={()=>set(m.month)}>
        {m.month}<strong>{m.value===null?'未知':m.value}</strong></button>)}
    </div>
    {selected?.reason && <p className="rc-summary">{selected.reason}</p>}
    <p>{r.message}</p>
    {r.comparable && added.length>0 &&
      <button className="link" onClick={()=>set('added')}>查看本次多见的 {added.length} 个复合键 <ArrowUpRight size={14}/></button>}
    <p className="muted">数据仅反映当前授权范围。补件或撤回不代表隐患数量实际增减，未写入本企业台账。</p>
    {displayed.map(row=>{
      const f = s.files.find(x=>x.file_id===row.file)!
      return <div className="rc-row" key={row.key}>
        <div><b>{row.key}</b> {row.added && <span className="tag green">本次多见</span>}
          <p>{row.month} · {row.values.join(' · ')}</p>
          <p className="muted rc-break">{f.name} · {row.location} · 版本 {f.revision}</p></div>
        <button className="btn small" onClick={()=>locate(row)}><Search size={14}/>查看原行</button>
      </div>
    })}
    {!displayed.length && <p className="muted">{selected?.value===null?'缺少完整覆盖依据。':'当前筛选没有可展示明细。'}</p>}
  </section>
}
