import { useEffect, useState } from 'react'
import type {Book} from './regulationTools'
import {
  ArrowUpRight,
  ClipboardCheck,
  FileText,
  BookOpen,
  ChevronRight,
  Layers3,
  ShieldAlert,
  Plus,
  Search,
  History,
  ArrowRight,
  FolderClosed,
  Settings2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Props, View } from './model'
import { formal, overdue } from './data'
import { company, today } from './model'
import { PhotoPicker } from './PhotoPicker'
type Tile = {
  label: string
  count: number|string
  detail: string
  icon: LucideIcon
  color: string
  open: () => void
}
export default function Home(p: Props & { inventory?: boolean }) {
  const { go, mods, docs, hazards: hs, risks: rs } = p,
    H = mods.includes('H'),
    R = mods.includes('R'),
    Q = mods.includes('Q')
  const [kind, filter] = useState('全部')
  const [books,catalog]=useState<Book[]|null>()
  useEffect(()=>{
    if(!__WORKBENCH__)return
    const ac=new AbortController()
    import('./regulationTools').then(lib=>lib.request('',ac.signal)).then(r=>r.json())
      .then(items=>{if(!ac.signal.aborted)catalog(items)})
      .catch(()=>{if(!ac.signal.aborted)catalog(null)})
    return ()=>ac.abort()
  },[])
  const confirmed = hs.filter(formal),
    open = confirmed.filter((h) => h.status !== '已销号'),
    late = hs.filter(overdue)
  const reviews = rs.filter((r) => ['异常', '待复评'].includes(r.check)),
    toCheck = rs.filter((r) => r.check === '待验证' && r.level !== '待评估')
  const ent = docs.filter((d) => d.kind === 'ent'),
    law = docs.filter((d) => d.kind === 'law'),
    mine = docs.filter((d) => d.kind === 'mine')
  const tiles: Tile[] = [
    {
      label: '企业资料',
      count: ent.length,
      detail:
        '现行 ' +
        ent.filter((d) => d.status === '现行').length +
        ' 份 · 待核或草案 ' +
        ent.filter((d) => d.status !== '现行').length +
        ' 份',
      icon: FolderClosed,
      color: 'blue',
      open: () => go('ent'),
    },
    {
      label: __WORKBENCH__?'法规与案例库':'法规与标准',
      count: __WORKBENCH__?books?.length??'—':law.length,
      detail: __WORKBENCH__?(books?'法规、标准与案例 · 归档版本':books===null?'目录暂不可用':'正在读取目录'):
        '本机上传 ' +
        law.filter((d) => d.uploaded).length +
        ' 份 · ' +
        new Set(law.map((d) => d.industry)).size +
        ' 个分类',
      icon: BookOpen,
      color: 'green',
      open: () => go('law'),
    },
  ]
  if (H)
    tiles.push({
      label: '未销号隐患',
      count: open.length,
      detail: '已确认 ' + confirmed.length + ' 项 · 逾期 ' + late.length + ' 项',
      icon: ClipboardCheck,
      color: 'orange',
      open: () => go('ledger', 'filter:未销号'),
    })
  if (R)
    tiles.push({
      label: '风险复评事项',
      count: reviews.length,
      detail:
        '风险 ' + rs.length + ' 项 · 措施异常 ' + rs.filter((r) => r.check === '异常').length + ' 项',
      icon: ShieldAlert,
      color: 'red',
      open: () => go('recheck'),
    })
  if (!H && !R)
    tiles.push({
      label: '我的文件',
      count: mine.length,
      detail: '个人整理 · 独立存放',
      icon: FileText,
      color: 'orange',
      open: () => go('mine'),
    })
  type Task = {
    id: string
    stage: string
    title: string
    area: string
    person: string
    flag: string
    danger: boolean
    act: () => void
    order: number
  }
  const tasks: Task[] = []
  if (H)
    hs.filter((h) => !['已排除', '已销号'].includes(h.status)).forEach((h) =>
      tasks.push({
        id: h.id,
        stage: h.status,
        title: h.title,
        area: h.area,
        person: h.owner || '待分配',
        flag: overdue(h)
          ? '逾期 ' + Math.floor((Date.parse(today) - Date.parse(h.due)) / 86400000) + ' 天'
          : h.due
            ? h.due.slice(5) + ' 到期'
            : h.created.slice(5) + ' 发现',
        danger: overdue(h),
        act: () => p.openHazard(h.id),
        order: h.status === '待核查' ? 0 : overdue(h) ? 2 : h.status === '待复查' ? 3 : 4,
      }),
    )
  if (R)
    rs.filter((r) => r.check !== '有效').forEach((r) =>
      tasks.push({
        id: r.id,
        stage: r.level === '待评估' ? '待评价' : r.check === '异常' ? '待复评' : r.check,
        title: r.title,
        area: r.area,
        person: r.owner,
        flag: r.check === '异常' ? '措施异常' : r.cycle || '未定周期',
        danger: r.check === '异常',
        act: () => p.openRisk(r.id),
        order: r.check === '异常' ? 1 : 5,
      }),
    )
  const visible = tasks
    .sort((a, b) => a.order - b.order)
    .filter((t) => kind === '全部' || t.id.startsWith(kind === '隐患' ? 'H-' : 'R-'))
  const bars = H
    ? ['待派发', '待整改', '待复查', '已销号'].map((stage) => ({
        stage,
        count: confirmed.filter((h) => h.status === stage).length,
      }))
    : ['异常', '待复评', '待验证', '有效'].map((stage) => ({
        stage,
        count: rs.filter((r) => r.level !== '待评估' && r.check === stage).length,
      }))
  const total = bars.reduce((n, b) => n + b.count, 0),
    done = bars[3].count,
    colors = ['#e5995b', '#dc643c', '#6594bb', '#238975']
  const percentage = total ? Math.round((done * 100) / total) : 0
  const top = confirmed.filter((h) => h.recurId)
  const summary = (title: string, view: View, items: typeof docs) => (
    <section className="panel pad ax-gap">
      <div className="between">
        <h2>{title}</h2>
        <button className="link" onClick={() => go(view)}>
          查看全部 <ChevronRight size={14} />
        </button>
      </div>
      <div>
        {[...items]
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 4)
          .map((d) => (
            <button className="ax-docrow" key={d.id} onClick={() => p.openDoc(d.id)}>
              <FileText size={16} />
              <div>
                <b>{d.name}</b>
                <p className="muted">
                  {d.code || d.id} · {d.version || '版本待核'} · {d.industry}
                </p>
              </div>
              <span className={'tag ' + (d.status === '现行' ? 'green' : '')}>{d.status}</span>
            </button>
          ))}
      </div>
    </section>
  )
  return (
    <div className="page">
      <div className="pagehead aw-head">
        <div>
          <h1>{H || R ? '安全工作台' : '企业资料工作台'}</h1>
          <p>
            {company}　<span className="ax-faint">/</span>　
            {[
              '工贸',
              ...(H ? ['隐患排查治理'] : []),
              ...(R ? ['风险分级管控'] : []),
              ...(Q ? ['法规查询助手'] : []),
            ].join(' · ')}
          </p>
        </div>
        <div className="row">
          {p.inventory && (
            <button className="btn ax-desktop" onClick={() => go('inventory')}>
              <Layers3 size={16} />
              盘点资料
            </button>
          )}
          {Q && (
            <button className="btn" onClick={() => go('query')}>
              <Search size={16} />
              查法规
            </button>
          )}
          {R && p.createR && (
            <button className={'btn ' + (!H ? 'primary' : '')} onClick={() => go('risk', 'new')}>
              <Plus size={16} />
              新增风险
            </button>
          )}
          {H && p.createH && <PhotoPicker p={p} choose={(id) => go('ledger', 'photo:' + id)} />}
          {H && p.createH ? (
            <button className="btn primary" onClick={() => go('ledger', 'new')}>
              <Plus size={16} />
              新建检查单
            </button>
          ) : (
            !R && (
              <button className="btn primary" onClick={() => go('ent')}>
                <Layers3 size={16} />
                管理资料
              </button>
            )
          )}
        </div>
      </div>
      <div className={'ax-tiles ' + (tiles.length === 3 ? 'three' : '')}>
        {tiles.map(({ label, icon: I, color, count, detail, open }) => (
          <button key={label} className="panel ax-tile" onClick={open}>
            <div className="between">
              <span className="row">
                <span className={'tag ' + color}>
                  <I size={17} />
                </span>
                {label}
              </span>
              <ArrowUpRight size={16} color="#96a6af" />
            </div>
            <div className="ax-n">{count}</div>
            <p className="muted">{detail}</p>
          </button>
        ))}
      </div>
      {(H || R) && (
        <div className="ax-grid">
          <section className="panel ax-tasks">
            <div className="between ax-head">
              <div className="row">
                <h2>待办事项</h2>
                <span className="tag">{visible.length}</span>
              </div>
              {H && R && (
                <div className="ax-tabs">
                  {['全部', '隐患', '风险'].map((v) => (
                    <button aria-pressed={v === kind} key={v} onClick={() => filter(v)}>
                      {v}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="ax-todo">
              {visible.map((t) => (
                <button key={t.id} onClick={t.act}>
                  <span
                    className={
                      'tag ' +
                      (t.danger
                        ? 'red'
                        : t.stage === '待复查' || t.stage === '待复评'
                          ? 'blue'
                          : 'orange')
                    }
                  >
                    {t.stage}
                  </span>
                  <span className="ax-tname">
                    <b>{t.title}</b>
                    <span className="muted">
                      {t.id}　{t.area} · {t.person}
                    </span>
                  </span>
                  <span className={'ax-term ' + (t.danger ? 'late' : '')}>{t.flag}</span>
                  <ChevronRight size={15} color="#96a6af" />
                </button>
              ))}
              {!visible.length && <div className="pad muted">当前没有待办事项。</div>}
            </div>
            <div className="ax-bottom between">
              <span className="muted">按办理优先级排列</span>
              <div className="row">
                {H && (
                  <button className="link" onClick={() => go('ledger')}>
                    隐患台账 <ArrowRight size={14} />
                  </button>
                )}
                {R && (
                  <button className="link" onClick={() => go('risk')}>
                    风险清单 <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          </section>
          <section className="panel pad ax-summary">
            <div className="between">
              <h2>{H ? '隐患治理进度' : '管控措施状态'}</h2>
              <button className="link" onClick={() => go(H ? 'analysis' : 'control')}>
                {H ? '进入分析' : '去验证'}
                <ChevronRight size={14} />
              </button>
            </div>
            <div className="ax-plot">
              <div className="ax-donut">
                <svg viewBox="0 0 128 128">
                  <circle cx="64" cy="64" r="54" fill="none" stroke="#ecf0f1" strokeWidth="11" />
                  {bars.map(({ stage, count }, i) => (
                    <circle
                      key={stage}
                      cx="64"
                      cy="64"
                      r="54"
                      fill="none"
                      pathLength={100}
                      stroke={colors[i]}
                      strokeWidth="11"
                      strokeDasharray={
                        Math.max(0, (count * 100) / (total || 1) - (count === total ? 0 : 0.65)) + ' 100'
                      }
                      strokeDashoffset={
                        (-100 * bars.slice(0, i).reduce((s, x) => s + x.count, 0)) / (total || 1)
                      }
                      transform="rotate(-90 64 64)"
                    />
                  ))}
                </svg>
                <div>
                  <b>{total ? percentage + '%' : '—'}</b>
                  <span className="muted">{H ? '销号率' : '验证有效占比'}</span>
                </div>
              </div>
              <div className="ax-bars">
                {bars.map((b, i) => (
                  <div key={b.stage}>
                    <i style={{ background: colors[i] }} />
                    {b.stage}
                    <b>{b.count}</b>
                  </div>
                ))}
              </div>
            </div>
            <p className="muted">
              {H
                ? '已确认 ' +
                  total +
                  ' 项，' +
                  hs.filter((h) => h.status === '待核查').length +
                  ' 项待核查未计入。'
                : '已评价 ' + total + ' 项，未评价情景未计入。'}
            </p>
            <button
              className="ax-focus"
              onClick={() => go(H ? 'ledger' : 'control', H ? 'filter:复发' : '')}
            >
              <div className="row">
                <History size={16} />
                <b>
                  {H ? '复发隐患' : '措施待验证'}　{H ? top.length : toCheck.length} 项
                </b>
                <ChevronRight size={15} style={{ marginLeft: 'auto' }} />
              </div>
              <p>
                {H ? '查看已确认关联的历史问题及前次处置。' : '核对责任人和验证周期，留存执行记录。'}
              </p>
            </button>
          </section>
        </div>
      )}
      <div className="cols2">
        {summary('企业资料', 'ent', ent)}
        {__WORKBENCH__?<section className="panel pad ax-gap">
          <div className="between"><h2>法规与标准 · 归档版</h2><button className="link" onClick={()=>go('law')}>进入法规库 <ChevronRight size={14}/></button></div>
          <div>{books?.slice(0,4).map(b=><button key={b.code} className="ax-docrow" onClick={()=>go('law',b.first)}>
            <BookOpen size={16}/><div><b>{b.title}</b><p className="muted">{b.version} · {b.sector} · 现行效力待核</p></div><ChevronRight size={14}/></button>)}
          {!books&&<p className="muted">{books===null?'目录暂不可用，请稍后重试。':'正在读取目录…'}</p>}</div>
        </section>:summary('法规与标准', 'law', law)}
      </div>
      <div className="between ax-faint">
        <span>本页统计企业样例台账，临时授权资料单独核对。</span>
        <button className="link" onClick={() => go('config')}>
          <Settings2 size={14} />
          配置产品
        </button>
      </div>
    </div>
  )
}
