import React, { useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  ClipboardCheck,
  FileText,
  History,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { Props, Risk } from './model'
import { machines, today } from './model'
import './risks.css'
const ProfessionalLinks = __WORKBENCH__
  ? React.lazy(() => import('./Professional').then(m => ({ default: m.ProfessionalLinks })))
  : null

const levels: Risk['level'][] = ['重大', '较大', '一般', '低', '待评估']
const checks: Risk['check'][] = ['异常', '待复评', '待验证', '有效']
const copy = {
  risk: ['风险清单', '按作业情景管理风险等级、管控措施与责任人。'],
  rate: ['辨识与评价', '记录设备和工况，逐项确认风险等级与管控要求。'],
  control: ['措施验证', '按责任人和周期核对执行记录，异常项交由专业人员复评。'],
  recheck: ['异常与复评', '对照验证记录和治理反馈，确认措施是否需要调整。'],
}
type Mode = 'detail' | 'assessment' | 'verify' | 'receipt' | 'new'
function badge(label: string) {
  const tone = ['异常', '重大'].includes(label)
    ? 'red'
    : ['较大', '待复评'].includes(label)
      ? 'orange'
      : ['有效', '低'].includes(label)
        ? 'green'
        : label === '一般'
          ? 'blue'
          : ''
  return <span className={'tag ' + tone}>{label}</span>
}
function next(r: Risk): [Mode, string] {
  if (r.level === '待评估') return ['assessment', '去评价']
  if (['异常', '待复评'].includes(r.check)) return ['assessment', '专业复评']
  return ['verify', r.check === '有效' ? '再次验证' : '记录验证']
}

function RiskDrawer({
  ctx: p,
  record: r,
  initial,
  close,
}: {
  ctx: Props
  record?: Risk
  initial: Mode
  close: () => void
}) {
  const drawer = React.useRef<HTMLElement>(null)
  const [mode, setMode] = useState<Mode>(initial)
  const [level, setLevel] = useState<Risk['level']>(r?.level || '待评估')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<'有效' | '异常' | '待验证'>('待验证')
  const [newDoc, setNewDoc] = useState(p.focus.startsWith('new:') ? p.focus.slice(4) : '')
  const [chosen, setChosen] = useState('')
  const [area, setArea] = useState('')
  const [device, setDevice] = useState('')
  const review = r && r.level !== '待评估'
  const source = p.docs.find((x) => x.id === (r ? r.docId : newDoc))
  const linked = r && p.mods.includes('H')
    ? p.hazards.filter(x => x.riskId === r.id && x.area === r.area && x.device === r.device && x.status !== '已排除')
    : []
  const action =
    mode === 'new'
      ? '登记风险情景'
      : mode === 'assessment'
        ? review
          ? '提交复评'
          : '确认评价'
        : mode === 'verify'
          ? '保存验证'
          : '登记外部回执'
  function open(m: Mode) {
    setLevel(r?.level || '待评估')
    setResult('待验证')
    setNote('')
    setError('')
    setMode(m)
    if (drawer.current) drawer.current.scrollTop = 0
  }
  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const val = (k: string) => String(data.get(k) || '').trim()
    function fail(s: string) {
      setError(s)
    }
    if (mode === 'new') {
      if (!area.trim() || !device.trim() || !val('title') || !val('owner'))
        return fail('请填写区域、设备或作业、情景与责任人。')
      const seq = Math.max(0, ...p.risks.map((x) => Number(x.id.replace(/^R-/, '')) || 0)) + 1
      const id = 'R-' + String(seq).padStart(3, '0')
      const added: Risk = {
        id,
        area: area.trim(),
        device: device.trim(),
        title: val('title'),
        level: '待评估',
        owner: val('owner'),
        control: '',
        cycle: '',
        check: '待验证',
        docId: source?.id,
        version: 0,
        logs: [
          {
            date: today,
            action: '登记待评估情景',
            note: [val('owner'), val('title'), source?.name].filter(Boolean).join(' · '),
          },
        ],
      }
      p.setRisks([added, ...p.risks])
      p.go('rate', id)
      p.toast('已存为待评估情景，尚未定级')
      return
    }
    if (!r) return
    if (!note.trim() || !val('person')) return fail('请补充经办人和实际记录。')
    let updated = { ...r }
    let detail = note.trim()
    let event = action
    if (mode === 'assessment') {
      if (level === '待评估' || !val('control') || !val('owner') || !val('cycle'))
        return fail('请明确等级、措施、责任人及验证周期。')
      const v = review ? r.version + 1 : 1
      event = (review ? '风险复评' : '初次评价') + ' · V' + v
      updated = {
        ...updated,
        version: v,
        level,
        control: val('control'),
        cycle: val('cycle'),
        owner: val('owner'),
        check: '待验证',
      }
      detail = [
        r.level + ' → ' + level + '风险',
        note.trim(),
        review ? '原措施 ' + r.control : '',
        '本版措施 ' + updated.control,
        updated.owner + ' / ' + updated.cycle,
      ]
        .filter(Boolean)
        .join(' · ')
    } else if (mode === 'verify') {
      updated.check = result
      event =
        '验证' + (result === '有效' ? '通过' : result === '异常' ? '异常' : '缺证') + ' · V' + r.version
      if (result === '有效' && (r.check === '异常' || r.check === '待复评')) {
        updated.check = '待复评'
        detail += ' · 已补充恢复记录，待专业复评'
      }
      if (result === '待验证' && (r.check === '异常' || r.check === '待复评')) updated.check = r.check
    } else if (mode === 'receipt') {
      if (!val('receipt')) return fail('请填写外部回执编号。')
      event = '登记外部回执'
      detail = val('receipt') + ' · ' + detail
    }
    updated.logs = [...r.logs, { date: today, action: event, note: val('person') + ' · ' + detail }]
    p.setRisks(p.risks.map((t) => (t.id === updated.id ? updated : t)))
    open('detail')
    p.toast(
      mode === 'assessment'
        ? '已保存评价版本，措施待验证'
        : mode === 'verify'
          ? '验证记录已保存，等级保持不变'
          : '回执已归档，待核实',
    )
  }
  const title =
    mode === 'new'
      ? '新增风险情景'
      : mode === 'assessment'
        ? review
          ? '专业复评'
          : '风险评价'
        : mode === 'verify'
          ? '措施验证'
          : mode === 'receipt'
            ? '登记外部回执'
            : '风险详情'
  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget && mode === 'detail') close()
      }}
    >
      <aside
        ref={drawer}
        className="drawer rk-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="rk-between">
          <h2>{title}</h2>
          <button className="btn small" aria-label="关闭风险详情" onClick={close}>
            <X size={16} />
          </button>
        </div>
        {r && (
          <div className="rk-header">
            <div className="row">
              <span className="muted">
                {r.id} · {r.version ? 'V' + r.version : '待定级'}
              </span>
              {badge(r.level)}
              {review && badge(r.check)}
            </div>
            <h2>{r.title}</h2>
            <span className="muted">
              {r.area}　/　{r.device}　·　{r.owner}
            </span>
          </div>
        )}
        {mode === 'detail' && r ? (
          <React.Fragment>
            {ProfessionalLinks && <React.Suspense fallback={null}><ProfessionalLinks p={p} r={r}/></React.Suspense>}
            <div className="rk-sequence">
              <div>
                <small>作业对象</small>
                <b>{r.device}</b>
              </div>
              <ChevronRight size={15} />
              <div>
                <small>管控责任人</small>
                <b>{r.owner}</b>
              </div>
              <ChevronRight size={15} />
              <div>
                <small>验证周期</small>
                <b>{r.cycle || '待评价'}</b>
              </div>
            </div>
            <section className="rk-block">
              <h3>当前管控措施</h3>
              <p>{r.control || '尚未制定。完成初次评价后安排验证。'}</p>
              {source && (
                <button type="button" className="link rk-source" onClick={() => p.openDoc(source.id)}>
                  <FileText size={16} />
                  {source.name} · {source.version}
                </button>
              )}
              {r.docId && !source && <p className="muted">原依据暂不可用，需重新核对。</p>}
              <div className="row">
                <button type="button" className="btn primary" onClick={() => open(next(r)[0])}>
                  {next(r)[1]}
                  <ArrowRight size={15} />
                </button>
                {review && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => open(next(r)[0] === 'verify' ? 'assessment' : 'verify')}
                  >
                    {next(r)[0] === 'verify' ? '发起复评' : '补充验证'}
                  </button>
                )}
                {review && (
                  <button type="button" className="btn" onClick={() => open('receipt')}>
                    外部回执
                  </button>
                )}
              </div>
            </section>
            {p.mods.includes('H') && (
              <section className="rk-block">
                <h3>关联隐患 · {linked.length}</h3>
                {linked.map((h) => (
                  <button className="rk-hlink" key={h.id} onClick={() => p.openHazard(h.id)}>
                    <span>
                      <small>
                        {h.id}　{h.status}
                      </small>
                      {h.title}
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
                <p className="muted">
                  {linked.length
                    ? '治理进度供复评参考，风险等级由评价人确认。'
                    : '可在隐患核查中关联此情景。'}
                </p>
              </section>
            )}
            <section className="rk-block">
              <h3 className="row">
                <History size={17} />
                评价与验证记录
              </h3>
              {!r.logs.length && <span className="muted">暂无记录</span>}
              {[...r.logs].reverse().map((v, i) => (
                <div className="rk-log" key={i}>
                  <div className="rk-between">
                    <strong>{v.action}</strong>
                    <span className="muted">{v.date}</span>
                  </div>
                  <p>{v.note}</p>
                </div>
              ))}
            </section>
          </React.Fragment>
        ) : (
          <form key={mode} className="rk-form" onSubmit={save}>
            {mode === 'new' && (
              <>
                <label className="field">
                  选择已有设备或手动填写
                  <select
                    value={chosen}
                    onChange={(e) => {
                      const id = e.target.value
                      setChosen(id)
                      const pair = id ? machines[Number(id)] : ['', '']
                      setArea(pair[0])
                      setDevice(pair[1])
                    }}
                  >
                    <option value="">手动填写</option>
                    {machines.map(([a, m], i) => (
                      <option key={m} value={i}>
                        {a} · {m}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="cols2">
                  <label className="field">
                    区域
                    <input
                      maxLength={40}
                      required
                      value={area}
                      onChange={(e) => {
                        setChosen('')
                        setArea(e.target.value)
                      }}
                    />
                  </label>
                  <label className="field">
                    设备或作业
                    <input
                      maxLength={60}
                      required
                      value={device}
                      onChange={(e) => {
                        setChosen('')
                        setDevice(e.target.value)
                      }}
                    />
                  </label>
                </div>
                <label className="field">
                  风险情景
                  <textarea
                    name="title"
                    required
                    rows={3}
                    maxLength={180}
                    placeholder="描述作业步骤、工况和可能发生的事件"
                  />
                </label>
                <label className="field">
                  责任人
                  <input name="owner" maxLength={30} required />
                </label>
                <label className="field">
                  参考文件（可选）
                  <select value={newDoc} onChange={(e) => setNewDoc(e.target.value)}>
                    <option value="">暂不关联</option>
                    {p.docs
                      .filter((d) => d.kind !== 'mine')
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} · {d.version}
                        </option>
                      ))}
                  </select>
                </label>
                {source && <p className="muted">文件仅作辨识参考。适用性、工况和等级需另行核实。</p>}
              </>
            )}
            {mode === 'assessment' && r && (
              <>
                {source && (
                  <button type="button" className="link rk-source" onClick={() => p.openDoc(source.id)}>
                    <FileText size={16} />
                    {source.name} · {source.version}
                  </button>
                )}
                {review && r.logs.length > 0 && (
                  <div className="rk-header">
                    <small>
                      最新记录 · {r.logs.at(-1)?.action} · {r.logs.at(-1)?.date}
                    </small>
                    <p>{r.logs.at(-1)?.note}</p>
                  </div>
                )}
                <label className="field">
                  人工评定等级
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value as Risk['level'])}
                    required
                  >
                    <option value="待评估">请选择</option>
                    {levels.slice(0, -1).map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  管控措施
                  <textarea
                    name="control"
                    rows={3}
                    maxLength={400}
                    required
                    defaultValue={r.control}
                    placeholder="按企业已确认的措施填写"
                  />
                </label>
                <div className="cols2">
                  <label className="field">
                    责任人
                    <input name="owner" defaultValue={r.owner} maxLength={30} required />
                  </label>
                  <label className="field">
                    验证周期
                    <input
                      name="cycle"
                      placeholder="如每班"
                      defaultValue={r.cycle}
                      maxLength={30}
                      required
                    />
                  </label>
                </div>
                <p className="muted">
                  提交后保存为 V{review ? r.version + 1 : 1} 并安排重新验证。原有记录继续保留。
                </p>
              </>
            )}
            {mode === 'verify' && r && (
              <>
                <div className="rk-header">
                  <small>核对措施 · {r.cycle}</small>
                  <p>{r.control}</p>
                </div>
                <label className="field">
                  验证结论
                  <select value={result} onChange={(e) => setResult(e.target.value as typeof result)}>
                    <option value="待验证">缺少有效记录，保留待核</option>
                    <option value="有效">核验通过</option>
                    <option value="异常">发现异常</option>
                  </select>
                </label>
                <p className="muted">异常进入复评清单。已有异常时，补充通过记录后仍需人工复评。</p>
              </>
            )}
            {mode === 'receipt' && (
              <label className="field">
                外部工单或回执编号
                <input name="receipt" required maxLength={64} placeholder="企业现有工单号" />
              </label>
            )}
            {mode !== 'new' && (
              <>
                <label className="field">
                  {mode === 'assessment' ? '评价人' : mode === 'verify' ? '验证人' : '登记人'}
                  <input name="person" required maxLength={30} placeholder="填写经办人姓名" />
                </label>
                <label className="field">
                  {mode === 'assessment'
                    ? '评价依据及判断理由'
                    : mode === 'verify'
                      ? '实际情况及证据位置'
                      : '回执内容及来源'}
                  <textarea
                    required
                    rows={3}
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      mode === 'assessment'
                        ? '记录适用方法、依据版本及具体理由'
                        : '填写实际核对情况或记录编号'
                    }
                  />
                </label>
              </>
            )}
            {error && (
              <p role="alert" className="rk-alert">
                {error}
              </p>
            )}
            <div className="actions">
              <button type="button" className="btn" onClick={() => (r ? open('detail') : close())}>
                取消
              </button>
              <button className="btn primary" type="submit">
                <Check size={16} />
                {action}
              </button>
            </div>
          </form>
        )}
      </aside>
    </div>
  )
}

export default function Risks(p: Props) {
  return <RiskPage key={p.view} {...p} />
}
function RiskPage(p: Props) {
  const key = p.view as keyof typeof copy
  const [title, subtitle] = copy[key] || copy.risk
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [filter, setFilter] = useState('')
  const [action, setAction] = useState<{ id: string; mode: Mode } | null>(null)
  const isNew = p.focus === 'new' || p.focus.startsWith('new:')
  const selected = p.risks.find((r) => r.id === p.focus)
  const initial = isNew ? 'new' : action?.id === p.focus ? action.mode : 'detail'
  const options =
    key === 'rate'
      ? levels
      : key === 'recheck'
        ? ['异常', '待复评']
        : key === 'risk'
          ? [...checks, '待评估']
          : checks
  const all = p.risks.filter((r) =>
    key === 'recheck'
      ? ['异常', '待复评'].includes(r.check)
      : key === 'control'
        ? r.level !== '待评估'
        : true,
  )
  const state = (r: Risk) => (key === 'rate' || r.level === '待评估' ? r.level : r.check)
  const rows = all.filter(
    (r) =>
      (!group || group === r.area) &&
      (!filter || state(r) === filter) &&
      [r.title, r.device, r.area, r.id, r.owner, r.control]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const open = (r: Risk, mode: Mode = 'detail') => {
    setAction({ id: r.id, mode })
    p.go(p.view, r.id)
  }
  const reset = () => {
    setQ('')
    setFilter('')
    setGroup('')
  }
  const total = (l: string) => all.filter((r) => state(r) === l).length
  return (
    <div className="page rk-page">
      <header className="pagehead">
        <div>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
        </div>
        {__WORKBENCH__ && key === 'risk' && <div className="row">
          <button className="btn" data-testid="risk-map" onClick={() => p.go('pro', 'map')}>风险地图</button>
          <button className="btn" onClick={() => p.go('identify')}>风险辨识</button>
        </div>}
        {key === 'control' || key === 'recheck' ? (
          <button className="btn" onClick={() => p.go('risk')}>
            返回风险清单
          </button>
        ) : p.createR && (
          <button className="btn primary" onClick={() => p.go(p.view, 'new')}>
            <Plus size={17} />
            新增风险情景
          </button>
        )}
      </header>
      <section className="panel pad rk-overview">
        <div className="rk-tot">
          <div className="row">
            {key === 'rate' ? <ClipboardCheck size={18} /> : <ShieldCheck size={18} />}
            {key === 'rate' ? '评价分布' : key === 'recheck' ? '复评事项' : '措施状态'}
          </div>
          <div className="rk-number">
            {all.length}
            <small>项</small>
          </div>
        </div>
        <div className="rk-barbox">
          <div className="rk-bar" aria-hidden="true">
            {options.map((l, i) => (
              <div
                key={l}
                style={{
                  width: (100 * total(l)) / (all.length || 1) + '%',
                  background: ['#ba473b', '#db8b27', '#6d98c8', '#218878', '#94a4b3'][i],
                }}
              />
            ))}
          </div>
          <div className="rk-legend">
            {options.map((l, i) => (
              <button
                className={filter === l ? 'rk-active' : ''}
                key={l}
                onClick={() => setFilter(filter === l ? '' : l)}
              >
                <i style={{ background: ['#ba473b', '#db8b27', '#6d98c8', '#218878', '#94a4b3'][i] }} />
                {l}
                <b>{total(l)}</b>
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="panel rk-list">
        <div className="row rk-toolbar">
          <div className="rk-search">
            <Search size={16} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索情景、设备或责任人"
              aria-label="搜索风险"
            />
          </div>
          <select aria-label="按区域筛选风险" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">全部区域</option>
            {[...new Set(all.map((r) => r.area))].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <select aria-label="按状态筛选风险" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{key === 'rate' ? '全部等级' : '全部状态'}</option>
            {options.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          {(q || group || filter) && (
            <button className="link" onClick={reset}>
              <RotateCcw size={14} /> 重置
            </button>
          )}
          <span className="muted">共 {rows.length} 项</span>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>风险情景 / 对象</th>
                <th>等级</th>
                <th>管控措施</th>
                <th>责任人 / 周期</th>
                <th>措施状态</th>
                <th>办理</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const [m, label]: [Mode, string] =
                  key === 'control'
                    ? ['verify', '记录验证']
                    : key === 'rate'
                      ? ['assessment', r.level === '待评估' ? '去评价' : '专业复评']
                      : next(r)
                return (
                  <tr key={r.id}>
                    <td>
                      <button className="rk-title" onClick={() => open(r)}>
                        {r.title}
                      </button>
                      <div className="muted">
                        {r.id} · {r.area} / {r.device}
                      </div>
                    </td>
                    <td>{badge(r.level)}</td>
                    <td className="rk-measure">
                      <span>{r.control || '待制定'}</span>
                    </td>
                    <td>
                      {r.owner}
                      <div className="muted">{r.cycle || '待评价'}</div>
                    </td>
                    <td>
                      {r.level === '待评估' ? <span className="muted">待制定</span> : badge(r.check)}
                    </td>
                    <td>
                      <div className="rk-ops">
                        <button className="link" onClick={() => open(r, m)}>
                          {label}
                        </button>
                        <button
                          className="rk-icon"
                          aria-label={'查看 ' + r.id + ' 详情'}
                          onClick={() => open(r)}
                        >
                          <ChevronRight size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <div className="rk-empty">
            <ClipboardCheck size={30} />
            <p>
              {!all.length
                ? key === 'recheck'
                  ? '暂时没有需要复评的异常'
                  : '当前没有符合条件的风险情景'
                : '没有匹配的情景'}
            </p>
            {!!all.length && (
              <button className="link" onClick={reset}>
                清除筛选
              </button>
            )}
          </div>
        )}
      </section>
      {(isNew || selected) && (
        <RiskDrawer
          key={p.focus}
          ctx={p}
          record={selected}
          initial={initial}
          close={() => {
            setAction(null)
            p.go(p.view)
          }}
        />
      )}
    </div>
  )
}
