import React, { useState } from 'react'
import { related } from './professionalData'
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileText,
  History,
  NotebookPen,
  Repeat2,
  RotateCcw,
  X,
} from 'lucide-react'
import { formal, overdue } from './data'
import type { Hazard, Props } from './model'
import { today, company } from './model'
import './analysis.css'

export const reviewKey = 'anxun-demo-hazard-reviews-v1'
type Review = { date: string; summary: string; hypothesis: string; task: string; owner: string }
type Notes = Record<string, Review[]>
type Dimension = 'area' | 'category' | 'status'
const dimensions = { area: '区域', category: '类别', status: '处置阶段' }
const closed = (h: Hazard) => h.status === '已销号'
const repeated = (h: Hazard) => !!h.recurId
const metrics = [
  { label: '已确认隐患', icon: ClipboardList, color: '#375d81', test: formal },
  { label: '已销号', icon: CheckCircle2, color: '#117768', test: closed },
  { label: '当前逾期', icon: Clock3, color: '#bc4035', test: overdue },
  { label: '确认复发', icon: Repeat2, color: '#ab5c17', test: repeated },
]
const unique = (items: string[]) => [...new Set(items.filter(Boolean))]
const addDays = (s: string, n: number) =>
  new Date(Date.parse(s) + n * 86400000).toISOString().slice(0, 10)
function timeBins(start: string, end: string) {
  const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
  const bins: { from: string; to: string; label: string }[] = []
  if (!Number.isFinite(days) || days < 1) return bins
  let from = start
  while (from <= end) {
    const d = new Date(from)
    let next, label
    if (days <= 56) {
      next = addDays(from, days <= 8 ? 1 : 7)
      label = from.slice(5).replace('-', '/')
    } else if (days <= 245) {
      d.setUTCMonth(d.getUTCMonth() + 1, 1)
      next = d.toISOString().slice(0, 10)
      label =
        (start.slice(0, 4) === end.slice(0, 4) ? '' : from.slice(2, 4) + '/') +
        Number(from.slice(5, 7)) +
        '月'
    } else {
      next = addDays(from, Math.ceil(days / 7))
      label = from.slice(2).replaceAll('-', '/')
    }
    bins.push({ from, to: next > end ? end : addDays(next, -1), label })
    if (next > end || next <= from) break
    from = next
  }
  return bins
}
function loadNotes(): Notes {
  try {
    const obj = JSON.parse(localStorage.getItem(reviewKey) || '{}')
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
  } catch {
    return {}
  }
}
function status(h: Hazard) {
  return (
    <span
      className={
        'tag ' + (closed(h) ? 'green' : overdue(h) ? 'red' : h.status === '待复查' ? 'blue' : 'orange')
      }
    >
      {h.status}
      {overdue(h) ? ' · 逾期' : ''}
    </span>
  )
}
function ReviewPanel({
  p,
  h,
  history,
  save,
  close,
}: {
  p: Props
  h: Hazard
  history: Review[]
  save: (r: Review) => void
  close: () => void
}) {
  const [editing, setEditing] = useState(!history.length)
  const [error, setError] = useState('')
  const doc = p.docs.find((d) => d.id === h.docId)
  const risk = p.mods.includes('R') && p.risks.find((r) => related(r,h))
  const chain = [h]
  for (let id = h.recurId; id; ) {
    const older = p.hazards.find((o) => o.id === id && formal(o))
    if (!older || chain.includes(older)) break
    chain.unshift(older)
    id = older.recurId
  }
  const missing = chain[0].recurId
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const value = (k: string) => String(data.get(k) || '').trim()
    const row: Review = {
      date: today,
      summary: value('summary'),
      hypothesis: value('hypothesis'),
      task: value('task'),
      owner: value('owner'),
    }
    if (!row.summary || !row.task || !row.owner) {
      setError('请填写复盘结论、跟踪事项与责任人。')
      return
    }
    save(row)
    setEditing(false)
  }
  return (
    <div className="overlay">
      <aside className="drawer an-review" role="dialog" aria-modal="true" aria-label="隐患复盘">
        <div className="an-between">
          <h2>隐患复盘 · {h.id}</h2>
          <button className="btn small" aria-label="关闭复盘" onClick={close}>
            <X size={16} />
          </button>
        </div>
        <div>
          <h2>{h.title}</h2>
          <p className="muted">
            {h.area} · {h.device} · {h.category}
          </p>
        </div>
        <section>
          <div className="an-between">
            <h3>{h.recurId ? '复发关联与处置结果' : '本单处置结果'}</h3>
            <span className="muted">按原单记录</span>
          </div>
          {missing && <p className="muted">前序工单 {missing} 暂不可查</p>}
          {chain.map((v) => {
            const last = v.logs.at(-1)
            const fixed = [...v.logs].reverse().find((l) => l.action === '提交复查')
            return (
              <div className="an-past" key={v.id}>
                <div className="an-between">
                  <button type="button" className="link" onClick={() => p.openHazard(v.id)}>
                    {v.id} {v === h ? '本单' : '原单'}
                    <ArrowUpRight size={13} />
                  </button>
                  {status(v)}
                </div>
                <strong>{v.title}</strong>
                <p className="muted">
                  {v.created} 发现 · {v.owner}
                  {v.due ? ' · 到期 ' + v.due : ''}
                </p>
                {fixed && fixed !== last && (
                  <p>
                    {fixed.date} · {fixed.action}
                    <br />
                    {fixed.note}
                  </p>
                )}
                {last && (
                  <p>
                    {last.date} · {last.action}
                    <br />
                    {last.note}
                  </p>
                )}
              </div>
            )
          })}
          {h.recurId && <p className="muted">核查人员已关联原单，是否具有相同原因仍需另行核实。</p>}
          {doc && (
            <button className="link" onClick={() => p.openDoc(doc.id)}>
              <FileText size={15} />
              {doc.name} · {doc.version}
            </button>
          )}
          {risk && (
            <button className="link" onClick={() => p.openRisk(risk.id)}>
              <BookOpen size={15} />
              {risk.id} · {risk.title}
            </button>
          )}
        </section>
        <section>
          <div className="an-between">
            <h3 className="row">
              <NotebookPen size={17} />
              人工复盘
            </h3>
            {!editing && (
              <button className="btn small" onClick={() => setEditing(true)}>
                追加复盘
              </button>
            )}
          </div>
          {editing && (
            <form className="an-form" onSubmit={submit}>
              <label className="field">
                复盘结论
                <textarea
                  name="summary"
                  required
                  maxLength={500}
                  rows={2}
                  placeholder="结合工单和核查记录，写下已确认的情况"
                />
              </label>
              <label className="field">
                原因假设（选填，待验证）
                <textarea
                  name="hypothesis"
                  maxLength={400}
                  rows={2}
                  placeholder="区分假设与事实，注明待补证据"
                />
              </label>
              <label className="field">
                跟踪事项
                <input name="task" required maxLength={180} placeholder="明确要复核的事项或记录" />
              </label>
              <label className="field">
                跟踪责任人
                <input name="owner" required maxLength={32} placeholder="填写人员姓名" />
              </label>
              <p className="muted">复盘单独保存在本机。保存后原单、责任分派和风险等级均保持不变。</p>
              {error && <p role="alert">{error}</p>}
              <div className="actions">
                {history.length > 0 && (
                  <button type="button" className="btn" onClick={() => setEditing(false)}>
                    取消
                  </button>
                )}
                <button className="btn primary" type="submit">
                  保存复盘
                </button>
              </div>
            </form>
          )}
          {history.map((entry, i) => (
            <div className="an-entry" key={history.length - i}>
              <h3 className="row">
                <History size={15} />
                {entry.date} · 第 {history.length - i} 次复盘
              </h3>
              <p>{entry.summary}</p>
              {entry.hypothesis && (
                <p>
                  <b>原因假设（待验证）</b>　{entry.hypothesis}
                </p>
              )}
              <p>
                <b>跟踪 · {entry.owner}</b>　{entry.task}
              </p>
            </div>
          ))}
        </section>
      </aside>
    </div>
  )
}
export default function Analysis(p: Props) {
  const [area, setArea] = useState(''),
    [category, setCategory] = useState('')
  const [start, setStart] = useState(''),
    [end, setEnd] = useState('')
  const [metric, setMetric] = useState(0)
  const [dim, setDim] = useState<Dimension>('area')
  const [group, setGroup] = useState(''),
    [period, setPeriod] = useState('')
  const [notes, setNotes] = useState<Notes>(loadNotes)
  const [reviewed, setReviewed] = useState(false)
  const invalid = !!(start && end && start > end) || start > today || end > today
  const confirmed = p.hazards.filter(formal)
  const filtered = confirmed.filter(
    (h) =>
      !invalid &&
      (!start || start <= h.created) &&
      (!end || h.created <= end) &&
      (!area || area === h.area) &&
      (!category || category === h.category),
  )
  const counts = metrics.map((m) => filtered.filter(m.test).length)
  const rows = filtered.filter(metrics[metric].test)
  const from = start || filtered.map((h) => h.created).sort()[0] || end || today
  const bins = filtered.length ? timeBins(from, end || today) : []
  const periods = bins.map((b) => ({
    ...b,
    count: rows.filter((h) => h.created >= b.from && h.created <= b.to).length,
  }))
  const current = periods.find((b) => b.from === period)
  const inPeriod = rows.filter((h) => !current || (h.created >= current.from && h.created <= current.to))
  const groups = unique(inPeriod.map((h) => h[dim]))
    .map((label) => ({ label, count: inPeriod.filter((h) => h[dim] === label).length }))
    .sort((a, b) => b.count - a.count)
  const bucket = inPeriod.filter((h) => !group || h[dim] === group)
  const reviewedCount = bucket.filter((h) => notes[h.id]?.length).length
  const detail = bucket
    .filter((h) => !reviewed || notes[h.id]?.length)
    .sort((a, b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id))
  const active = confirmed.find((h) => h.id === p.focus)
  const statHints = [
    '按发现日统计',
    counts[0] ? '销号率 ' + ((counts[1] * 100) / counts[0]).toFixed(1) + '%' : '暂无销号率',
    '超出期限仍未销号',
    '人工核查关联原单',
  ]
  const maxBin = Math.max(1, ...periods.map((b) => b.count))
  function clear() {
    setPeriod('')
    setGroup('')
    setReviewed(false)
  }
  function reset() {
    setArea('')
    setCategory('')
    setStart('')
    setEnd('')
    setMetric(0)
    clear()
  }
  function save(r: Review) {
    if (!active) return
    const next = { ...notes, [active.id]: [r, ...(notes[active.id] || [])] }
    setNotes(next)
    try {
      localStorage.setItem(reviewKey, JSON.stringify(next))
      p.toast('复盘已保存在本机，原单未变更')
    } catch {
      p.toast('本机存储不可用，本次复盘仅在当前页面保留')
    }
  }
  return (
    <div className="page an-page">
      <header className="pagehead">
        <div>
          <h1>隐患分析</h1>
          <p className="muted">
            {company} · 本地台账截至 {today}，待核查和已排除记录不计入。
          </p>
        </div>
        <button className="btn" onClick={() => p.go('ledger')}>
          <ClipboardList size={16} />
          隐患台账
        </button>
      </header>
      <div className="panel an-filters">
        <div className="an-dates">
          <span>发现日</span>
          <input
            aria-label="发现开始日期"
            type="date"
            max={today}
            value={start}
            onChange={(e) => {
              setStart(e.target.value)
              clear()
            }}
          />
          <span>至</span>
          <input
            aria-label="发现结束日期"
            type="date"
            max={today}
            value={end}
            onChange={(e) => {
              setEnd(e.target.value)
              clear()
            }}
          />
        </div>
        <select
          aria-label="筛选区域"
          value={area}
          onChange={(e) => {
            setArea(e.target.value)
            clear()
          }}
        >
          <option value="">全部区域</option>
          {unique(confirmed.map((h) => h.area)).map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <select
          aria-label="筛选类别"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value)
            clear()
          }}
        >
          <option value="">全部类别</option>
          {unique(confirmed.map((h) => h.category)).map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <button className="link" onClick={reset}>
          <RotateCcw size={14} />
          重置
        </button>
        {invalid && <p role="alert">请核对起止日期，范围应截止到 {today} 或更早。</p>}
      </div>
      <section className="an-tiles" aria-label="隐患指标">
        {metrics.map(({ label, icon: Icon, color }, i) => (
          <button
            key={label}
            className="panel an-tile"
            aria-pressed={metric === i}
            onClick={() => {
              setMetric(i === metric ? 0 : i)
              clear()
            }}
          >
            <span className="an-between">
              {label}
              <Icon size={18} color={color} />
            </span>
            <strong style={{ color }}>
              {counts[i]}
              <small> 项</small>
            </strong>
            <span className="muted">{statHints[i]}</span>
          </button>
        ))}
      </section>
      <div className="an-charts">
        <section className="panel pad">
          <div className="an-between">
            <h2>发现量变化</h2>
            <span className="muted">
              {metrics[metric].label} · 共 {rows.length} 项
            </span>
          </div>
          {periods.length ? (
            <div className="an-bars">
              {periods.map((b) => (
                <button
                  key={b.from}
                  title={b.from + ' 至 ' + b.to + ' · ' + b.count + ' 项'}
                  aria-pressed={period === b.from}
                  onClick={() => {
                    setPeriod(period === b.from ? '' : b.from)
                    setGroup('')
                    setReviewed(false)
                  }}
                >
                  <b>{b.count}</b>
                  <i style={{ height: (b.count / maxBin) * 94 + 2 + 'px' }} />
                  <span>{b.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="an-blank">所选范围暂无记录</p>
          )}
          <p className="muted">
            {current ? current.from + ' 至 ' + current.to : '按发现日分组，末期截至 ' + (end || today)} ·
            点柱查看明细
          </p>
        </section>
        <section className="panel pad">
          <div className="an-between">
            <h2>工单分布</h2>
            <div className="an-switch">
              {(Object.keys(dimensions) as Dimension[]).map((k) => (
                <button
                  key={k}
                  aria-pressed={dim === k}
                  onClick={() => {
                    setDim(k)
                    setGroup('')
                    setReviewed(false)
                  }}
                >
                  {dimensions[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="an-rank">
            {groups.map((g) => (
              <button
                key={g.label}
                aria-pressed={group === g.label}
                onClick={() => {
                  setGroup(group === g.label ? '' : g.label)
                  setReviewed(false)
                }}
              >
                <span>{g.label}</span>
                <i>
                  <em style={{ width: (g.count * 100) / groups[0].count + '%' }} />
                </i>
                <b>{g.count}</b>
              </button>
            ))}
            {!groups.length && <p className="an-blank">暂无匹配工单</p>}
          </div>
        </section>
      </div>
      <section className="panel an-list">
        <div className="an-between an-listhead">
          <div className="row">
            <h2>工单明细 · {detail.length}</h2>
            {metric > 0 && (
              <button
                className="tag orange"
                onClick={() => {
                  setMetric(0)
                  clear()
                }}
              >
                {metrics[metric].label}
                <X size={12} />
              </button>
            )}
            {current && (
              <button className="tag blue" onClick={clear}>
                {current.from} 至 {current.to}
                <X size={12} />
              </button>
            )}
            {group && (
              <button className="tag green" onClick={() => setGroup('')}>
                {group}
                <X size={12} />
              </button>
            )}
          </div>
          <label className="row muted">
            <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
            仅已复盘 · {reviewedCount}
          </label>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>隐患 / 发现日</th>
                <th>区域与对象</th>
                <th>处置结果</th>
                <th>关联原单</th>
                <th>复盘</th>
              </tr>
            </thead>
            <tbody>
              {detail.map((h) => (
                <tr key={h.id}>
                  <td>
                    <button className="an-title" onClick={() => p.openHazard(h.id)}>
                      {h.title}
                    </button>
                    <div className="muted">
                      {h.id} · {h.created} · {h.category}
                    </div>
                  </td>
                  <td>
                    {h.area}
                    <div className="muted">
                      {h.device} · {h.owner}
                    </div>
                  </td>
                  <td>
                    {status(h)}
                    <div className="muted">
                      {closed(h)
                        ? '销号 ' +
                          ([...h.logs].reverse().find((l) => l.action === '复查销号')?.date ||
                            '日期待核')
                        : h.due
                          ? '到期 ' + h.due
                          : '期限待派发'}
                    </div>
                  </td>
                  <td>
                    {h.recurId ? (
                      confirmed.some((o) => o.id === h.recurId) ? (
                        <button className="link" onClick={() => p.openHazard(h.recurId!)}>
                          <Repeat2 size={13} />
                          {h.recurId}
                        </button>
                      ) : (
                        <span className="muted">待核原单</span>
                      )
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <button
                      className="link"
                      aria-label={h.id + ' 复盘'}
                      onClick={() => p.go('analysis', h.id)}
                    >
                      {notes[h.id]?.length ? '查看复盘' : '复盘分析'}
                    </button>
                    {!!notes[h.id]?.length && <div className="muted">跟踪 · {notes[h.id][0].owner}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!detail.length && (
          <div className="an-blank">
            暂无匹配工单　
            <button className="link" onClick={reset}>
              清空筛选
            </button>
          </div>
        )}
      </section>
      {active && (
        <ReviewPanel
          key={active.id}
          p={p}
          h={active}
          history={notes[active.id] || []}
          save={save}
          close={() => p.go('analysis')}
        />
      )}
    </div>
  )
}
