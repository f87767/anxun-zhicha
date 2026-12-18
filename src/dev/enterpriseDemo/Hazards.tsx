import React, { useEffect, useState } from 'react'
import { related } from './professionalData'
import {
  Plus,
  Search,
  ArrowRight,
  ChevronRight,
  FileText,
  CalendarDays,
  Clock3,
  ClipboardList,
  Download,
  Trash2,
  CheckCircle2,
  X,
  ShieldCheck,
  CornerDownLeft,
  BarChart3,
  Camera,
  ClipboardCheck,
  MapPin,
  UserRound,
} from 'lucide-react'
import { machines, today } from './model'
import type { Props, Hazard, Flow, View } from './model'
import './hazards.css'
import { PhotoPicker } from './PhotoPicker'
const ProfessionalLinks = __WORKBENCH__
  ? React.lazy(() => import('./Professional').then(m => ({ default: m.ProfessionalLinks })))
  : null

const colors: Record<Flow, string> = {
  待核查: 'blue',
  待派发: 'orange',
  待整改: 'orange',
  待复查: 'blue',
  已销号: 'green',
  已排除: '',
}
const actionName: Record<Flow, string> = {
  待核查: '核查',
  待派发: '派发',
  待整改: '整改',
  待复查: '复查',
  已销号: '查看',
  已排除: '查看',
}
const titleMap: Partial<Record<View, string>> = {
  plan: '排查计划与检查',
  ledger: '隐患台账',
  assign: '核查与派发',
  fix: '整改反馈',
  verify: '复查验收',
}
const states = Object.keys(colors) as Flow[]
const dueLate = (x: Hazard) =>
  !!x.due && x.due < today && (x.status === '待整改' || x.status === '待复查')
const ongoing = (x: Hazard) => !['已排除', '已销号'].includes(x.status)
const formal = (x: Hazard) => !['已排除', '待核查'].includes(x.status)
const future = (days: number) => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10)
const next = (ids: string[], pre: string) =>
  Math.max(0, ...ids.filter((x) => x.startsWith(pre)).map((x) => Number(x.slice(pre.length)) || 0)) + 1
const code = (n: number, pre = 'H-') => pre + String(n).padStart(3, '0')
const uniq = (items: string[]) => Array.from(new Set(items.filter(Boolean)))
const areaChoices = machines.map((m) => m[0])
type Plan = {
  id: string
  title: string
  date: string
  leader: string
  area: string
  checklist: string
  done?: string
  checkedOn?: string
}
const planKey = 'anxun-demo-plans-v1'
const initialPlans: Plan[] = [
  {
    id: 'JC-101',
    title: '冲压设备专项检查',
    area: '冲压车间',
    date: today,
    leader: '周毅',
    checklist: '设备编号与点检记录、联锁状态、上次问题整改情况',
  },
  {
    id: 'JC-102',
    title: '物流区域班前巡查',
    area: '仓储物流区',
    date: future(1),
    leader: '田晓平',
    checklist: '人车分流、通道占用、车辆日检记录',
  },
]
function getPlans() {
  try {
    return (JSON.parse(localStorage.getItem(planKey) || 'null') as Plan[] | null) ?? initialPlans
  } catch {
    return initialPlans
  }
}
function download(items: Hazard[]) {
  const escape = (v: string = '') =>
    '"' + (/^[\s]*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"'
  const fields = [
    '编号',
    '检查单',
    '发现日期',
    '问题描述',
    '区域',
    '设备',
    '类别',
    '责任人',
    '期限',
    '状态',
    '关联原单',
    '来源',
    '现场记录',
  ]
  const data = items.map((x) =>
    [
      x.id,
      x.caseId,
      x.created,
      x.title,
      x.area,
      x.device,
      x.category,
      x.owner,
      x.due,
      x.status,
      x.recurId,
      x.docId,
      x.desc,
    ]
      .map(escape)
      .join(','),
  )
  const path = URL.createObjectURL(
    new Blob(['\uFEFF', fields.join(','), '\r\n', data.join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  const a = document.createElement('a')
  a.href = path
  a.download = '隐患台账_' + today + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(path), 1000)
}
function Sheet({
  children,
  title,
  close,
  drawer = false,
}: {
  children: React.ReactNode
  title: string
  close: () => void
  drawer?: boolean
}) {
  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (drawer && e.target === e.currentTarget) close()
      }}
    >
      <div
        role="dialog"
        aria-label={title}
        aria-modal="true"
        className={(drawer ? 'drawer' : 'dialog') + ' hz-sheet'}
      >
        <div className="hz-between">
          <h2>{title}</h2>
          <button type="button" onClick={close} aria-label="关闭" className="hz-close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
function Badge({ h }: { h: Hazard }) {
  return <span className={'tag ' + colors[h.status]}>{h.status}</span>
}
function Detail({
  h,
  p,
  open,
  close,
}: {
  h: Hazard
  p: Props
  open: (id: string) => void
  close: () => void
}) {
  const [note, setNote] = useState('')
  const [owner, setOwner] = useState(h.owner === '待分配' ? '' : h.owner)
  const [due, setDue] = useState(h.due && h.due >= today ? h.due : future(3))
  const [operator, setOperator] = useState('')
  const [reviewer, setReviewer] = useState('')
  const [doc, setDoc] = useState(h.docId || '')
  const [photo, setPhoto] = useState(h.photoId || '')
  const [fixPhoto, setFixPhoto] = useState('')
  const [readingPhoto, setReadingPhoto] = useState(false)
  const feedback = h.logs.filter(l=>l.action === '提交复查')
  const [risk, setRisk] = useState(h.riskId || '')
  const [recur, setRecur] = useState(h.recurId || '')
  const [err, setErr] = useState('')
  const [attach, setAttach] = useState('')
  const source = p.docs.find((d) => d.id === h.docId)
  const assignedBy = h.logs.find((l) => l.action === '派发整改')
  const designated = h.reviewer || assignedBy?.note.split(' · 复查人 ')[1] || ''
  const old = p.hazards.find((i) => i.id === h.recurId)
  const r = p.mods.includes('R')
    ? p.risks.find((i) => related(i,h))
    : undefined
  const matches = p.hazards.filter(
    (i) =>
      i.id !== h.id &&
      i.device === h.device &&
      i.area === h.area &&
      i.status === '已销号' &&
      (i.logs.find((l) => l.action === '复查销号')?.date || i.created) <= h.created,
  )
  const siblings = p.hazards.filter((i) => i.caseId && i.caseId === h.caseId && i.id !== h.id)
  const phase = states.indexOf(h.status)
  const review = h.status === '待复查'
  const checking = h.status === '待核查'
  const assigning = h.status === '待派发'
  const fixing = h.status === '待整改'
  const update = (nega = false) => {
    if (readingPhoto) return setErr('请等待照片保存完成。')
    if (fixing && fixPhoto && (fixPhoto===h.photoId || !p.docs.some(d=>d.id===fixPhoto && d.kind==='mine')))
      return setErr('请重新选择本次整改后的照片。')
    const actor = (operator.trim() || (fixing ? h.owner : '')).trim()
    if (!actor || actor === '待分配') return setErr('请填写本次经办人。')
    if (review && designated && actor !== designated)
      return setErr('本单指定复查人为 ' + designated + '，请核对姓名。')
    if (!note.trim()) return setErr('请填写处理说明，便于后续追溯。')
    if (assigning && (!owner.trim() || !reviewer.trim() || !due || due < today))
      return setErr('请指定责任人、复查人和有效的整改期限。')
    const status: Flow = checking
      ? nega
        ? '已排除'
        : '待派发'
      : assigning
        ? '待整改'
        : fixing
          ? '待复查'
          : nega
            ? '待整改'
            : '已销号'
    const action = checking
      ? nega
        ? '核查排除'
        : '确认隐患'
      : assigning
        ? '派发整改'
        : fixing
          ? '提交复查'
          : nega
            ? '退回整改'
            : '复查销号'
    const extra = assigning
      ? ' · 责任人 ' + owner.trim() + ' · 期限 ' + due + ' · 复查人 ' + reviewer.trim()
      : ''
    const evidence = p.docs.find((d) => d.id === attach)
    const selectedDoc = p.docs.find((d) => d.id === doc)
    const cite =
      checking && selectedDoc
        ? ' · 参考 ' +
          selectedDoc.name +
          '（' +
          selectedDoc.id +
          '） · ' +
          selectedDoc.version +
          ' · ' +
          selectedDoc.status
        : ''
    const entry = {
      date: today,
      action,
      attachmentId: evidence?.id,
      fixPhotoId: fixing && fixPhoto ? fixPhoto : undefined,
      basisId: checking ? selectedDoc?.id : undefined,
      note:
        actor +
        ' · ' +
        note.trim() +
        extra +
        cite +
        (evidence ? ' · 附件 ' + evidence.name + '（' + evidence.id + '）' : ''),
    }
    const patch: Partial<Hazard> = assigning
      ? { owner: owner.trim(), due, reviewer: reviewer.trim() }
      : checking
        ? {
            photoId: photo || undefined,
            riskReview: nega ? {state:'excluded',reason:note.trim(),manual:true} : !p.mods.includes('R') ? h.riskReview :
              {state:risk?'confirmed':'missing',reason:note.trim(),manual:true},
            riskId: nega ? undefined : !p.mods.includes('R') ? h.riskId :
              p.risks.find(i => i.id === risk && i.area === h.area && i.device === h.device)?.id,
            docId: doc || undefined,
            recurId: nega ? undefined : recur || undefined,
          }
        : {}
    p.setHazards(
      p.hazards.map((i) => (i.id === h.id ? { ...i, ...patch, status, logs: [...i.logs, entry] } : i)),
    )
    p.toast(h.id + ' · ' + action + '，现为' + status)
  }
  return (
    <Sheet title={'问题详情　' + h.id} close={close} drawer>
      <div className="row">
        <Badge h={h} />
        <span className="muted">
          {h.category}　发现于 {h.created}
        </span>
        {dueLate(h) && <span className="tag red">已逾期</span>}
      </div>
      <div>
        <h2>{h.title}</h2>
        <p className="hz-description">{h.desc || '暂无补充描述'}</p>
      </div>
      {h.status !== '已排除' && (
        <div className="hz-flow">
          {['核查', '派发', '整改', '复查', '销号'].map((s, i) => (
            <div
              key={s}
              className={i < phase || h.status === '已销号' ? 'done' : phase === i ? 'now' : ''}
            >
              <b>{i < phase || h.status === '已销号' ? '✓' : i + 1}</b>
              {s}
            </div>
          ))}
        </div>
      )}
      {ProfessionalLinks && <React.Suspense fallback={null}><ProfessionalLinks p={p} r={r} h={h}/></React.Suspense>}
      <div className="hz-meta">
        <span>
          <MapPin size={15} />
          {h.area} · {h.device}
        </span>
        <span>
          <UserRound size={15} />
          {h.status === '已排除' ? '无需派发' : h.owner || '待派发'}
        </span>
        <span>
          <CalendarDays size={15} />
          整改期限　{h.due || '待定'}
        </span>
        {source && (
          <button className="link" onClick={() => p.openDoc(source.id)}>
            <FileText size={15} /> {source.status === '现行' ? '依据' : '参考资料'} · {source.name} ·{' '}
            {source.version} · {source.status}
          </button>
        )}
        {designated && (
          <span>
            <UserRound size={15} />
            指定复查人　{designated}
          </span>
        )}
        {r && (
          <button className="link" onClick={() => p.openRisk(r.id)}>
            <ShieldCheck size={15} /> {r.id} · {r.title}
          </button>
        )}
        {old && (
          <button className="link" onClick={() => open(old.id)}>
            复发关联　{old.id} · {old.title}
          </button>
        )}
        {formal(h) && (
          <button className="link" onClick={() => p.go('analysis', h.id)}>
            <BarChart3 size={15} />
            复盘此项隐患
          </button>
        )}
        {h.caseId && (
          <div className="row">
            <span>检查单 {h.caseId}</span>
            {siblings.map((i) => (
              <button key={i.id} className="link" onClick={() => open(i.id)}>
                {i.id} · {i.status}
              </button>
            ))}
          </div>
        )}
      </div>
      {h.photoId && <SitePhoto p={p} label="登记照片" value={h.photoId} />}
      {feedback.map((log,i)=>log.fixPhotoId && <SitePhoto key={i} p={p} value={log.fixPhotoId}
        label={'整改后照片 · 第 '+(i+1)+' 次提交'}/>)}
      {review && !feedback.at(-1)?.fixPhotoId && <p className="muted">本次反馈未附整改后照片。</p>}
      {ongoing(h) && (
        <div className="hz-action">
          <h3>
            {checking ? '现场核查' : assigning ? '派发整改任务' : fixing ? '提交整改反馈' : '复查验收'}
          </h3>
          {assigning && (
            <>
              <div className="cols2">
                <label className="field">
                  整改责任人
                  <input
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="责任人姓名"
                  />
                </label>
                <label className="field">
                  整改期限
                  <input type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} />
                </label>
              </div>
            </>
          )}
          <div className="cols2">
            <label className="field">
              {assigning ? '派发人' : review ? '复查人' : fixing ? '反馈人' : '核查人'}
              <input
                placeholder={fixing ? h.owner : '请输入姓名'}
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
              />
            </label>
            {assigning && (
              <label className="field">
                指定复查人
                <input
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                  placeholder="复查人姓名"
                />
              </label>
            )}
            {checking && (
              <label className="field">
                核查依据
                <select value={doc} onChange={(e) => setDoc(e.target.value)}>
                  <option value="">暂不引用</option>
                  {p.docs
                    .filter((d) => d.kind !== 'mine' && d.status === '现行')
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.status}] {d.name} · {d.version}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {(fixing || review) && (
              <label className="field">
                补充资料
                <select value={attach} onChange={(e) => setAttach(e.target.value)}>
                  <option value="">不附加资料</option>
                  {p.docs
                    .filter((d) => d.kind === 'ent')
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          {checking && !h.photoId && <SitePhoto p={p} value={photo} change={setPhoto} busy={setReadingPhoto} />}
          {fixing && <SitePhoto p={p} value={fixPhoto} label="整改后照片" busy={setReadingPhoto}
            exclude={[h.photoId,...feedback.map(l=>l.fixPhotoId)]} change={setFixPhoto} />}
          {checking && p.mods.includes('R') && (
            <label className="field">
              关联已有风险
              <select value={risk} onChange={(e) => setRisk(e.target.value)}>
                <option value="">不关联</option>
                {p.risks.filter(i => i.area === h.area && i.device === h.device).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.id} · {i.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {checking && !!matches.length && (
            <label className="field">
              同设备已销号记录
              <select value={recur} onChange={(e) => setRecur(e.target.value)}>
                <option value="">未确认复发</option>
                {matches.map((i) => (
                  <option key={i.id} value={i.id}>
                    确认与 {i.id} 有关 · {i.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            {checking
              ? photo
                ? '人工核对照片与现场事实、补录核查结论'
                : '核查结论与理由'
              : assigning
                ? '整改要求'
                : fixing
                  ? '已完成工作及现场证据'
                  : '复查意见'}
            <textarea
              rows={3}
              placeholder={
                checking
                  ? '说明现场核实的事实、适用条件或排除理由'
                  : assigning
                    ? '说明整改事项和验收要求'
                    : fixing
                      ? '填写处理情况及可复查记录'
                      : '说明复查结果或退回原因'
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {err && (
            <div role="alert" className="hz-red">
              {err}
            </div>
          )}
          <div className="actions">
            {(checking || review) && (
              <button className="btn" onClick={() => update(true)}>
                <CornerDownLeft size={15} />
                {review ? '退回整改' : '排除并留痕'}
              </button>
            )}
            <button className="btn primary" disabled={readingPhoto} onClick={() => update()}>
              {checking ? '确认隐患' : assigning ? '确认派发' : fixing ? '申请复查' : '通过并销号'}
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
      <h3>处理记录 · {h.logs.length}</h3>
      {h.logs.length === 0 && <p className="muted">尚无处理记录</p>}
      <div className="hz-log">
        {h.logs
          .slice()
          .reverse()
          .map((l, i) => (
            <div key={i}>
              <div className="hz-between">
                <strong>{l.action}</strong>
                <span className="muted">{l.date}</span>
              </div>
              <p>{l.note}</p>
              {l.fixPhotoId && <button className="link" onClick={()=>p.openDoc(l.fixPhotoId!)}>
                查看本次整改后照片 · {p.docs.find(d=>d.id===l.fixPhotoId)?.name || '原件待核'}
              </button>}
              {p.docs
                .filter((d) => d.id === l.attachmentId || d.id === l.basisId)
                .map((d) => (
                  <button key={d.id} onClick={() => p.openDoc(d.id)} className="link">
                    {d.name}
                  </button>
                ))}
            </div>
          ))}
      </div>
    </Sheet>
  )
}
function SitePhoto({ p, value, change, label='现场照片', exclude=[], busy }: {
  p: Props; value: string; change?: (id: string) => void; label?: string
  exclude?: (string|undefined)[]; busy?: (pending:boolean)=>void
}) {
  const list = p.docs.filter(
    (d) => !exclude.includes(d.id) && d.kind === 'mine' && d.uploaded && /\.(png|jpe?g|webp)$/i.test(d.filename || ''),
  )
  const current = list.find((d) => d.id === value)
  if (!change && !current) return <p className="muted">{label}未找到，请核对本机文件。</p>
  return (
    <div className="hz-photo">
      <div className="hz-between">
        <strong className="row">
          <Camera size={15} />
          {label} <span className="muted">仅本机参考</span>
        </strong>
        {current && (
          <button type="button" className="link" onClick={() => p.openDoc(current.id)}>
            查看照片
            <ChevronRight size={13} />
          </button>
        )}
      </div>
      {change && <PhotoPicker p={p} choose={change} label={label} busy={busy} />}
      {change && list.length > 0 ? (
        <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
          <option value="">从我的文件中选择（选填）</option>
          {list.map((d) => (
            <option value={d.id} key={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      ) : current ? (
        <p>{current.name}</p>
      ) : (
        <p className="muted">仅选脱敏照片，存入「我的文件」。未接入图像识别。</p>
      )}
      {current && (
        <p className="muted">未连接图像识别服务。请人工核对时间、地点与对象，个人照片不作为正式证据。</p>
      )}
    </div>
  )
}
type Item = {
  photoId: string
  title: string
  desc: string
  category: string
  device: string
  docId: string
  riskId: string
}
const types = ['机械设备', '作业行为', '现场环境', '安全管理', '电气安全', '其他']
function Intake({
  p,
  plan,
  close,
  done,
}: {
  p: Props
  plan?: Plan
  close: () => void
  done: (id: string, checkedOn: string) => void
}) {
  const fromDoc = p.focus.startsWith('new:') ? p.focus.slice(4) : ''
  const [area, setArea] = useState(plan?.area || '')
  const [inspector, setInspector] = useState(plan?.leader || '')
  const [date, setDate] = useState(today)
  const blank = (a: string): Item => ({
    photoId: '',
    title: '',
    desc: '',
    device: machines.find((m) => m[0] === a)?.[1] || '',
    category: types[0],
    docId: fromDoc,
    riskId: '',
  })
  const [items, setItems] = useState<Item[]>([{ ...blank(area),
    photoId: p.focus.startsWith('photo:') ? p.focus.slice(6) : '' }])
  const [none, setNone] = useState(false)
  const [reading, setReading] = useState(0)
  const [conclusion, setConclusion] = useState('')
  const replace = (i: number, part: Partial<Item>) =>
    setItems(prev=>prev.map((x, j) => (i === j ? { ...x, ...part } : x)))
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (reading) return p.toast('请等待照片保存完成。')
    if (
      !inspector.trim() ||
      !area.trim() ||
      !date ||
      date > today ||
      (!none && items.some((x) => !x.title.trim() || !x.device.trim() || !x.desc.trim())) ||
      (none && !conclusion.trim())
    ) {
      p.toast('请填写检查人、区域、对象和现场记录')
      return
    }
    if (none) {
      const summary = '本次检查未发现问题 · ' + inspector.trim() + ' · ' + date + ' · ' + conclusion.trim()
      if (plan) {
        done(summary, date)
      } else {
        const plans = getPlans()
        const id = code(next(plans.map((x) => x.id), 'LS-'), 'LS-')
        const completed: Plan = { id, title: area + '临时检查', date, area, leader: inspector.trim(),
          checklist: '', done: summary, checkedOn: date }
        try {
          localStorage.setItem(planKey, JSON.stringify([completed, ...plans]))
          p.go('plan')
          p.toast('检查记录已保存，未生成隐患')
        } catch {
          p.toast('检查记录无法保存，请检查本机存储')
        }
      }
      return
    }
    const n = next(
      p.hazards.map((x) => x.id),
      'H-',
    )
    const caseId =
      plan?.id ||
      code(
        next(
          p.hazards.map((x) => x.caseId || ''),
          'XC-',
        ),
        'XC-',
      )
    const additions: Hazard[] = items.map((x, i) => ({
      ...x,
      title: x.title.trim(),
      device: x.device.trim(),
      id: code(n + i),
      caseId,
      created: date,
      area: area.trim(),
      owner: '待分配',
      due: '',
      status: '待核查',
      logs: [{ date, action: '现场登记', note: inspector.trim() + ' · ' + x.desc.trim() }],
    }))
    p.setHazards([...additions, ...p.hazards])
    p.toast('已记录 ' + items.length + ' 项，等待核查')
    done(additions[0].id, date)
  }
  return (
    <Sheet title={plan ? plan.title : '新建检查单'} close={close}>
      <form className="hz-form" onSubmit={save}>
        {plan && <div className="hz-meta">{plan.checklist}</div>}
        {fromDoc && (
          <div className="hz-meta">
            <span>引用来源 · {p.docs.find((d) => d.id === fromDoc)?.name}</span>
            <p className="muted">需现场核实，提交后先进入待核查。</p>
          </div>
        )}
        <div className="cols2">
          <label className="field">
            检查人
            <input
              required
              value={inspector}
              onChange={(e) => setInspector(e.target.value)}
              placeholder="请输入姓名"
            />
          </label>
          <label className="field">
            检查日期
            <input
              type="date"
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>
        </div>
        <label className="field">
          所在区域
          <select
            value={area}
            onChange={(e) => {
              const a = e.target.value
              setArea(a)
              setItems(items.map((x) => ({ ...x, device: blank(a).device })))
            }}
            disabled={!!plan}
            required
          >
            <option value="">选择检查区域</option>
            {areaChoices.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label className="row">
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={none}
              disabled={reading>0}
              onChange={(e) => setNone(e.target.checked)}
            />
            本次检查未发现异常
        </label>
        {none ? (
          <label className="field">
            检查情况
            <textarea
              rows={3}
              required
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value)}
            />
          </label>
        ) : (
          <>
            {items.map((x, i) => (
              <div key={i} className="hz-action">
                <div className="hz-between">
                  <b>问题 {i + 1}</b>
                  {items.length > 1 && (
                    <button
                      type="button"
                      className="link"
                      disabled={reading>0} onClick={() => setItems(items.filter((_, j) => i !== j))}
                    >
                      <Trash2 size={14} /> 移除
                    </button>
                  )}
                </div>
                <input
                  placeholder="一句话描述问题"
                  aria-label={'问题' + (i + 1)}
                  value={x.title}
                  required
                  onChange={(e) => replace(i, { title: e.target.value })}
                />
                <div className="cols2">
                  <label className="field">
                    检查对象
                    <input
                      placeholder="设备、岗位或作业"
                      value={x.device}
                      required
                      onChange={(e) => replace(i, { device: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    类别
                    <select
                      value={x.category}
                      onChange={(e) => replace(i, { category: e.target.value })}
                    >
                      {types.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <SitePhoto p={p} value={x.photoId} change={(photoId) => replace(i, { photoId })}
                  busy={on=>setReading(count=>count+(on?1:-1))} />
                <label className="field">
                  {x.photoId ? '现场记录 · 人工补录' : '现场记录'}
                  <textarea
                    aria-label="现场记录"
                    placeholder={
                      x.photoId ? '记录照片中的可见事实及需现场核实之处' : '实际看到或核实到的情况'
                    }
                    rows={2}
                    required
                    value={x.desc}
                    onChange={(e) => replace(i, { desc: e.target.value })}
                  />
                </label>
                <label className="field">
                  资料或法规依据
                  <select value={x.docId} onChange={(e) => replace(i, { docId: e.target.value })}>
                    <option value="">可稍后核对</option>
                    {p.docs
                      .filter((d) => d.kind !== 'mine' && d.status === '现行')
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          [{d.status}] {d.name} · {d.version}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setItems([...items, blank(area)])}>
              <Plus size={16} />
              同单再加一项
            </button>
          </>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" type="submit" disabled={reading>0}>
            {none ? '保存检查记录' : '提交核查 · ' + items.length + ' 项'}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
function NewPlan({ save, close, id }: { save: (plan: Plan) => void; close: () => void; id: string }) {
  const [draft, setDraft] = useState<Plan>({
    id,
    title: '',
    area: areaChoices[0],
    date: today,
    leader: '',
    checklist: '',
  })
  const change = (x: Partial<Plan>) => setDraft({ ...draft, ...x })
  return (
    <Sheet title="新建排查计划" close={close}>
      <form
        className="hz-form"
        onSubmit={(e) => {
          e.preventDefault()
          save(draft)
        }}
      >
        <label className="field">
          计划名称
          <input
            value={draft.title}
            required
            pattern=".*\S.*"
            onChange={(e) => change({ title: e.target.value })}
            placeholder="例：设备专项检查"
          />
        </label>
        <label className="field">
          检查区域
          <select value={draft.area} onChange={(e) => change({ area: e.target.value })}>
            {areaChoices.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <div className="cols2">
          <label className="field">
            检查负责人
            <input
              value={draft.leader}
              required
              pattern=".*\S.*"
              onChange={(e) => change({ leader: e.target.value })}
            />
          </label>
          <label className="field">
            计划日期
            <input
              value={draft.date}
              type="date"
              min={today}
              required
              onChange={(e) => change({ date: e.target.value })}
            />
          </label>
        </div>
        <label className="field">
          检查要点
          <textarea
            value={draft.checklist}
            required
            rows={3}
            onChange={(e) => change({ checklist: e.target.value })}
          />
        </label>
        <div className="actions">
          <button className="btn" type="button" onClick={close}>
            取消
          </button>
          <button className="btn primary" type="submit" disabled={!draft.checklist.trim()}>
            保存计划
          </button>
        </div>
      </form>
    </Sheet>
  )
}
function Plans({ p }: { p: Props }) {
  const [plans, setPlans] = useState(getPlans)
  const [newPlan, setNewPlan] = useState(false)
  const [current, setCurrent] = useState<Plan>()
  const [q, setQ] = useState('')
  const ids = uniq(
    p.hazards.map((h) => h.caseId || '').concat(plans.filter((x) => x.done).map((x) => x.id)),
  )
  const waiting = plans
    .filter((x) => !x.done && !ids.includes(x.id))
    .sort((a, b) => a.date.localeCompare(b.date))
  const history = ids
    .map((id) => {
      const plan = plans.find((x) => x.id === id)
      const items = p.hazards.filter((h) => h.caseId === id)
      const title = plan?.title || items[0]?.area + '现场检查'
      return { id, plan, title, items, date: items[0]?.created || plan?.checkedOn || plan?.date || '' }
    })
    .filter((x) =>
      [x.id, x.title, x.plan?.leader, ...x.items.flatMap((h) => [h.title, h.id, h.area])]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
  const commit = (rows: Plan[]) => {
    setPlans(rows)
    try {
      localStorage.setItem(planKey, JSON.stringify(rows))
    } catch {
      p.toast('浏览器无法保存计划，刷新后计划信息可能丢失')
    }
  }
  return (
    <div className="page">
      <div className="pagehead">
        <div>
          <h1>{titleMap.plan}</h1>
          <p>按计划开展检查，同一张检查单下的各项问题独立跟进。</p>
        </div>
        {p.createH && <div className="row">
          <button className="btn" onClick={() => p.go('ledger', 'new')}>
            <ClipboardCheck size={16} />
            临时检查
          </button>
          <button className="btn primary" onClick={() => setNewPlan(true)}>
            <Plus size={16} />
            新建计划
          </button>
        </div>}
      </div>
      <h2>待执行 · {waiting.length}</h2>
      <div className="hz-plans">
        {waiting.map((x) => (
          <article className="panel pad" key={x.id}>
            <div className="hz-between">
              <span className="muted">
                {x.id}　{x.area}
              </span>
              <span className={'tag ' + (x.date === today ? 'orange' : x.date < today ? 'red' : 'blue')}>
                {x.date === today ? '今日' : x.date < today ? '逾期' : x.date}
              </span>
            </div>
            <h2>{x.title}</h2>
            <p className="muted">{x.checklist}</p>
            <div className="hz-between">
              <span className="row">
                <UserRound size={15} />
                {x.leader}
              </span>
              <button disabled={!p.createH} className="btn small" onClick={() => setCurrent(x)}>
                开始检查
                <ArrowRight size={14} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {!waiting.length && <div className="panel pad muted">暂无待执行的计划</div>}
      <section className="panel">
        <div className="hz-between pad">
          <h2>检查记录 · {history.length}</h2>
          <label className="hz-search">
            <Search size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="查检查单或问题" />
          </label>
        </div>
        {history.map(({ id, plan, title, items, date }) => (
          <div className="hz-case" key={id}>
            <div>
              <h3>{title}</h3>
              <p className="muted">
                {id}　{date}
                {plan ? '　' + plan.leader : ''}
              </p>
            </div>
            <div>
              {items.length ? (
                <>
                  <p>
                    {items.length} 项问题，{items.filter(ongoing).length} 项未完结
                  </p>
                  <div className="row">
                    {items.map((i) => (
                      <button
                        key={i.id}
                        className="link"
                        title={i.title}
                        onClick={() => p.openHazard(i.id)}
                      >
                        {i.id} · {i.status} <ChevronRight size={13} />
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p>{plan?.done}</p>
              )}
            </div>
          </div>
        ))}
        {!history.length && <div className="pad muted">暂无匹配的检查记录</div>}
      </section>
      {newPlan && (
        <NewPlan
          id={code(next(plans.map((x) => x.id).concat(ids), 'JC-'), 'JC-')}
          close={() => setNewPlan(false)}
          save={(draft) => {
            commit([draft, ...plans])
            setNewPlan(false)
          }}
        />
      )}
      {current && (
        <Intake
          p={p}
          plan={current}
          close={() => setCurrent(undefined)}
          done={(msg, checkedOn) => {
            const noFindings = !msg.startsWith('H-')
            commit(plans.map((x) => (x.id === current.id ? { ...x, done: msg, checkedOn } : x)))
            setCurrent(undefined)
            if (noFindings) p.toast('检查记录已保存')
            else p.openHazard(msg)
          }}
        />
      )}
    </div>
  )
}
const scopes: Partial<Record<View, Flow[]>> = {
  assign: ['待核查', '待派发'],
  fix: ['待整改'],
  verify: ['待复查'],
}
const subheads: Partial<Record<View, string>> = {
  assign: '核实现场事实和依据，确认后指定整改责任人、期限和复查人。',
  fix: '按要求完成整改，补充现场记录后申请复查。',
  verify: '核对整改结果，记录验收意见，决定销号或退回。',
}
function Register({ p }: { p: Props }) {
  const { view, focus, hazards } = p
  const [q, setQ] = useState('')
  const [area, setArea] = useState('')
  const [status, setStatus] = useState(focus.startsWith('filter:') ? focus.slice(7) : '')
  const [category, setCategory] = useState('')
  const [order, setOrder] = useState(view === 'ledger' ? '新发现优先' : '期限优先')
  const ledger = view === 'ledger'
  const scope = scopes[view] || states
  const rows = hazards.filter((x) => scope.includes(x.status))
  const formalCount = hazards.filter(formal).length
  const visible = rows
    .filter((x) => {
      if ((area && x.area !== area) || (category && category !== x.category)) return false
      if (status === '已逾期' || status === '逾期') {
        if (!dueLate(x)) return false
      } else if (status === '复发') {
        if (!x.recurId || !formal(x)) return false
      } else if (status === '未销号') {
        if (!ongoing(x) || !formal(x)) return false
      } else if (status && status !== x.status) return false
      return [x.id, x.title, x.device, x.caseId, x.owner, x.area, x.desc, x.category]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase().trim())
    })
    .sort((a, b) =>
      order === '期限优先'
        ? (a.due || '9999').localeCompare(b.due || '9999')
        : b.created.localeCompare(a.created),
    )
  const target = hazards.find((h) => h.id === focus)
  const open = (id: string) => p.go(view, id)
  const close = () => p.go(view)
  const clear = () => {
    setQ('')
    setArea('')
    setStatus('')
    setCategory('')
    if (focus.startsWith('filter:')) close()
  }
  useEffect(() => {
    if (focus.startsWith('filter:')) {
      const key = focus.slice(7)
      if (hazards.some((h) => h.area === key)) {
        setArea(key)
        setStatus('')
      } else if (hazards.some((h) => h.category === key)) {
        setCategory(key)
        setStatus('')
      } else setStatus(key)
    }
  }, [focus])
  const options = [
    '',
    ...scope,
    ...(ledger ? ['未销号', '逾期', '复发'] : view !== 'assign' ? ['逾期'] : []),
  ]
  return (
    <div className="page">
      <div className="pagehead">
        <div>
          <h1>{titleMap[view]}</h1>
          <p>
            {ledger
              ? '已确认隐患 ' +
                formalCount +
                ' 项，另有 ' +
                hazards.filter((x) => x.status === '待核查').length +
                ' 项待核查、' +
                hazards.filter((x) => x.status === '已排除').length +
                ' 项已排除。'
              : subheads[view]}
          </p>
        </div>
        <div className="row">
          {ledger ? (
            <>
              <button className="btn" onClick={() => p.go('analysis')}>
                <BarChart3 size={16} />
                复盘分析
              </button>
              {p.createH && <button className="btn primary" onClick={() => open('new')}>
                <Plus size={16} />
                新建检查单
              </button>}
            </>
          ) : (
            <button className="btn" onClick={() => p.go('ledger')}>
              <ClipboardList size={16} />
              全部台账
            </button>
          )}
        </div>
      </div>
      <section className="panel hz-table">
        <div className="hz-tabs">
          {options.map((key) => (
            <button
              key={key}
              aria-pressed={(key === '逾期' && status === '已逾期') || key === status}
              onClick={() => {
                setStatus(key)
                if (focus.startsWith('filter:')) close()
              }}
            >
              {key || '全部'}
              <span>
                {!key
                  ? rows.length
                  : key === '未销号'
                    ? rows.filter((h) => formal(h) && ongoing(h)).length
                    : key === '逾期'
                      ? rows.filter(dueLate).length
                      : key === '复发'
                        ? rows.filter((x) => x.recurId && formal(x)).length
                        : rows.filter((x) => x.status === key).length}
              </span>
            </button>
          ))}
        </div>
        <div className="hz-tools">
          <label className="hz-search">
            <Search size={16} />
            <input
              aria-label="搜索问题"
              placeholder="问题、编号、设备或责任人"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <select aria-label="按区域筛选" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">全部区域</option>
            {uniq(rows.map((x) => x.area)).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select aria-label="按类别筛选" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">全部类别</option>
            {uniq(rows.map((x) => x.category)).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select aria-label="排序" value={order} onChange={(e) => setOrder(e.target.value)}>
            <option>新发现优先</option>
            <option>期限优先</option>
          </select>
          {(q || area || status || category) && (
            <button className="link" onClick={clear}>
              清除筛选
            </button>
          )}
          <button className="btn" disabled={visible.length === 0} onClick={() => download(visible)}>
            <Download size={15} />
            导出 {visible.length} 项
          </button>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>问题与编号</th>
                <th>区域 / 对象</th>
                <th>责任人</th>
                <th>整改期限</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((h) => (
                <tr key={h.id}>
                  <td>
                    <button className="hz-title" onClick={() => open(h.id)}>
                      {h.title}
                    </button>
                    <div className="muted">
                      {h.id} · {h.created}　{h.category}
                      {h.recurId ? ' · 复发' : ''}
                    </div>
                  </td>
                  <td>
                    {h.area}
                    <div className="muted">{h.device}</div>
                  </td>
                  <td>{h.status === '已排除' ? '—' : h.owner || '待分配'}</td>
                  <td>
                    {h.due || '—'}
                    {dueLate(h) && (
                      <div className="hz-red">
                        <Clock3 size={12} /> 逾期{' '}
                        {Math.floor((Date.parse(today) - Date.parse(h.due)) / 86400000)} 天
                      </div>
                    )}
                  </td>
                  <td>
                    <Badge h={h} />
                  </td>
                  <td>
                    <button className="link" onClick={() => open(h.id)}>
                      {actionName[h.status]}
                      <ChevronRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && (
          <div className="hz-empty">
            <CheckCircle2 size={25} />
            <h3>{rows.length ? '没有匹配的记录' : '暂无待办记录'}</h3>
            {rows.length > 0 && (
              <button className="link" onClick={clear}>
                查看全部
              </button>
            )}
          </div>
        )}
      </section>
      {target && <Detail p={p} key={target.id + target.status} h={target} open={open} close={close} />}
      {p.createH && (focus === 'new' || focus.startsWith('new:') || focus.startsWith('photo:')) &&
        <Intake key={focus} p={p} close={close} done={open} />}
    </div>
  )
}
export default function Hazards(p: Props) {
  return p.view === 'plan' ? <Plans p={p} /> : <Register key={p.view} p={p} />
}
