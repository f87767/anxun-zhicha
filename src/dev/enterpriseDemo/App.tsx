import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import './base.css'
import { UnifiedNav, BusinessOverlays, TitleActions, Landing, MaterialActions } from './Business'
import './business.css'
const Regulations=__WORKBENCH__ ? lazy(()=>import('./Regulations')) : null
const Professional=__WORKBENCH__ ? lazy(()=>import('./Professional')) : null
const Identify=__WORKBENCH__ ? lazy(()=>import('./Identify')) : null
const Statistics=__WORKBENCH__ ? lazy(()=>import('./Statistics')) : null

import {
  ShieldCheck,
  ClipboardCheck,
  ShieldAlert,
  LibraryBig,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  Building2,
  SlidersHorizontal,
  Menu,
  X,
  BookOpenText,
  Lightbulb,
  ArrowRight,
  RotateCcw,
  FileCheck2,
  LockKeyhole,
  Boxes,
  ScanLine,
  ChartNoAxesCombined,
  Database,
  Check,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { company, today, machines } from './model'
import type { View, Mod, Props, Doc, Hazard, Risk } from './model'
import * as seed from './data'
import Documents, { DocDrawer, clearDocFiles } from './Documents'
import Hazards from './Hazards'
import Risks from './Risks'
import Analysis, { reviewKey } from './Analysis'
import Home from './Home'
import Inventory, { useInventory } from './Inventory'
import ScopeReview from './ScopeReview'
import Connections, { EquipmentSource, initialConnection, type ConnectionState } from './Connections'
import './workspace.css'
import { suiteKey as key, canQuote, queryScope } from './access'
import { SWA_FIXTURE_STORAGE_KEY } from '../swaFixtureAdapter'

const LocalCheck = __R602_DEV__ ? lazy(() => import('./service/LocalCheck')) : null
const localMode = !__WORKBENCH__ && __R602_DEV__ && new URLSearchParams(location.search).get('source') === 'local'

type Setup = {
  createH: boolean
  createR: boolean
  systems: boolean
  mods: Mod[]
  equipment: boolean
  helper: boolean
  inventory: boolean
  scope: boolean
}
type State = Setup & { connection: ConnectionState; hazards: Hazard[]; risks: Risk[]; docs: Doc[] }
type Group = { id: 'B' | Mod; label: string; Icon: LucideIcon; items: View[] }
const groups: Group[] = [
  {
    id: 'H',
    label: '隐患排查治理',
    Icon: ClipboardCheck,
    items: ['plan', 'ledger', 'assign', 'fix', 'verify', 'analysis'],
  },
  { id: 'R', label: '风险分级管控', Icon: ShieldAlert, items: ['risk', 'rate', 'control', 'recheck'] },
  {
    id: 'B',
    label: '基础功能',
    Icon: LibraryBig,
    items: ['inventory', 'ent', 'law', 'mine', 'objects', 'systems'],
  },
  { id: 'Q', label: '法规查询助手', Icon: BookOpenText, items: ['query', 'assistant'] },
]
const labels: Record<View, string> = {
  home: '工作台',
  pro:'专业分析', identify:'风险辨识', stats:'统计分析', directory:'资料清册', drafts:'业务草稿', organization:'组织与岗位',
  inventory: '资料盘点',
  config: '产品与能力配置',
  ent: '企业资料',
  law: '法规与标准',
  mine: '我的文件',
  objects: '设备档案',
  systems: '系统连接',
  plan: '排查计划与检查',
  ledger: '隐患台账',
  assign: '核查与派发',
  fix: '整改反馈',
  verify: '复查验收',
  analysis: '隐患分析',
  risk: '风险清单',
  rate: '辨识与评价',
  control: '措施验证',
  recheck: '异常与复评',
  query: '法规检索',
  assistant: __WORKBENCH__?'AI安全助手':'法规问答',
}
const initial: State = {
  hazards: seed.hazards,
  risks: seed.risks,
  docs: seed.docs,
  mods: ['H', 'R', 'Q'],
  createH: true,
  createR: true,
  systems: true,
  connection: initialConnection,
  equipment: true,
  helper: true,
  inventory: true,
  scope: true,
}
function loadState(): State {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null')
    if (parsed && ['hazards', 'risks', 'docs', 'mods'].every((x) => Array.isArray(parsed[x])))
      return { ...initial, ...parsed }
  } catch {
    /* Storage may be unavailable in file mode. */
  }
  return initial
}
function enabled(v: View, s: Setup) {
  if (__WORKBENCH__) {
    if (v==='drafts'||v==='organization') return true
    if (v==='directory') return s.inventory
    if (v==='stats'||v==='pro') return s.mods.includes('H') || s.mods.includes('R')
    if (v==='identify') return s.mods.includes('R')
    if (v==='assistant') return s.mods.length>0
  }
  if (v === 'config' || v === 'home') return true
  if (v === 'inventory' && !s.inventory) return false
  if (v === 'systems' && !s.systems) return false
  if (v === 'objects' && !s.equipment) return false
  return groups.some((g) => (g.id === 'B' || s.mods.includes(g.id)) && g.items.includes(v))
}
function safeFocus(v: View, id: string, s: State) {
  if (id.startsWith('photo:') && (v !== 'ledger' || !s.createH ||
      !s.docs.some((d) => d.id === id.slice(6) && d.kind === 'mine'))) return ''
  if (id === 'new' || id.startsWith('new:')) {
    const allowed = v === 'ledger' ? s.createH : (v === 'risk' || v === 'rate') && s.createR
    if (!allowed) return ''
    if (id !== 'new' && (!s.mods.includes('Q') || v === 'rate' ||
        !canQuote(s.docs.find((d) => d.id === id.slice(4))))) return ''
  }
  if (v === 'analysis' && id === 'external' && !s.scope) return ''
  return id
}
function route(s: State) {
  const [str, id = ''] = location.hash.substring(1).split('/')
  const view = str as View
  return enabled(view, s)
    ? { view, focus: safeFocus(view, decodeSafe(id), s) }
    : { view: 'home' as View, focus: '' }
}
function decodeSafe(s: string) {
  try {
    return decodeURIComponent(s)
  } catch {
    return ''
  }
}
function Toggle({ label, active, act }: { label: string; active: boolean; act: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={active}
      aria-label={label}
      onClick={act}
      className={'ax-toggle' + (active ? ' on' : '')}
    >
      <i />
    </button>
  )
}
function Settings({
  data,
  apply,
  reset,
}: {
  data: State
  apply: (s: Partial<Setup>) => void
  reset: () => void
}) {
  const list: [string, Mod[]][] = [
    ['仅基础功能', []],
    ['仅隐患', ['H']],
    ['仅风险', ['R']],
    ['仅法规助手', ['Q']],
    ['全部开通', ['H', 'R', 'Q']],
  ]
  const options: [string, LucideIcon, string, string][] = [
    ['企业与身份', LockKeyhole, '企业、组织、角色与数据权限', '单企业演示'],
    ['资料与版本', LibraryBig, '企业资料、行业法规、个人文件与原件', '本地可用'],
    ['证据与追溯', FileCheck2, '来源、办理记录、历史版本与引用', '本地可用'],
    ['台账统计', ChartNoAxesCombined, '按日期、区域、状态筛选与明细回查', '本地可用'],
    ['图片与文档识别', ScanLine, '现场图片、扫描件、表格的自动识别', '待接入'],
    ['模型服务', Database, '内网模型与推理服务', '待接入'],
  ]
  return (
    <div className="page">
      <div className="pagehead">
        <div>
          <h1>产品与能力配置</h1>
          <p>{company}　开关立即更新菜单，停用产品保留已有记录。此处模拟企业订购。</p>
        </div>
        <button className="btn" onClick={reset}>
          <RotateCcw size={16} />
          恢复演示数据
        </button>
      </div>
      <section className="panel pad ax-gap">
        <div className="between">
          <h2>业务产品</h2>
          <span className="tag green">已开通 {data.mods.length} / 3</span>
        </div>
        <div className="row">
          {list.map(([label, mods]) => (
            <button
              key={label}
              className={
                'btn small ' +
                (mods.length === data.mods.length && mods.every((m) => data.mods.includes(m))
                  ? 'primary'
                  : '')
              }
              onClick={() => apply({ mods })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="ax-products">
          {groups
            .filter((g) => g.id !== 'B')
            .map((g) => {
              const m = g.id as Mod,
                on = data.mods.includes(m)
              return (
                <div key={m} className={'ax-product ' + (on ? 'on' : '')}>
                  <div className="between">
                    <g.Icon size={21} />
                    <Toggle
                      label={g.label}
                      active={on}
                      act={() =>
                        apply({ mods: on ? data.mods.filter((x) => x !== m) : [...data.mods, m] })
                      }
                    />
                  </div>
                  <h3>{g.label}</h3>
                  <p className="muted">{g.items.map((v) => labels[v]).join('、')}</p>
                </div>
              )
            })}
        </div>
      </section>
      <section className="panel pad ax-gap">
        <div>
          <h2>岗位权限</h2>
          <p className="muted">周毅 · 一厂。仅模拟新建权限，既有记录的办理权限保持不变。</p>
          <div className="cols2">
            <div className="between ax-option">新建检查单与计划
              <Toggle label="新建检查单与计划" active={data.createH} act={() => apply({createH: !data.createH})} />
            </div>
            <div className="between ax-option">新增风险情景
              <Toggle label="新增风险情景" active={data.createR} act={() => apply({createR: !data.createR})} />
            </div>
          </div>
        </div>
        <div>
          <h2>基础功能</h2>
          <p className="muted">企业资料、法规目录和个人文件始终可访问。以下组件可分别启用。</p>
        </div>
        <div className="cols2">
          {(
            [
              ['inventory', '资料盘点', '只读预览、文件查重和缺件建议'],
              ['scope', '外部台账核对', '在隐患分析中核对已授权范围'],
              ['equipment', '设备档案', '按区域和设备汇集相关记录'],
              ['systems', '系统连接', '查看来源系统、读取范围与模拟同步记录'],
              ['helper', '侧边工作提示', '按当前页面列出待核事项和入口'],
            ] as const
          ).map(([id, label, desc]) => (
            <div key={id} className="between ax-option">
              <div>
                <b>{label}</b>
                <p className="muted">{desc}</p>
              </div>
              <Toggle label={label} active={data[id]} act={() => apply({ [id]: !data[id] })} />
            </div>
          ))}
        </div>
        <div className="cols2">
          {options.map(([title, I, desc, status]) => (
            <div key={title} className="ax-option ax-service">
              <I size={18} />
              <div>
                <b>{title}</b>
                <p className="muted">{desc}</p>
              </div>
              <span className={'tag ' + (status === '本地可用' ? 'green' : '')}>{status}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
function Objects(p: Props & { link?: ConnectionState }) {
  const ix = p.focus ? machines.findIndex((_, i) => p.focus === 'JG-0' + (i + 1)) : 0
  if(ix<0)return <div className="page"><section className="panel pad ax-gap"><h1>找不到对应设备</h1>
    <p>请核对设备编号与访问权限。</p><button className="btn" onClick={()=>p.go('objects')}>返回设备档案</button></section></div>
  const select = (i: number) => p.go('objects', 'JG-0' + (i + 1))
  const [area, device] = machines[ix],
    same = (x: Risk | Hazard) => x.device === device && x.area === area
  const hs = p.mods.includes('H') ? p.hazards.filter(same) : [],
    rs = p.mods.includes('R') ? p.risks.filter(same) : []
  const docs = p.docs.filter(
    (d) => d.kind === 'ent' && (d.body.includes(device) || [...hs, ...rs].some((x) => x.docId === d.id)),
  )
  return (
    <div className="page">
      <div className="pagehead">
        <div>
          <h1>设备档案</h1>
          <p>按设备和所在区域回看资料与业务记录。</p>
        </div>
      </div>
      <div className="ax-equipment">
        <div className="panel ax-pick">
          {machines.map(([a, b], i) => (
            <button key={b} aria-pressed={i === ix} onClick={() => select(i)}>
              <Boxes size={17} />
              <div>
                <b>{b}</b>
                <p className="muted">{a}</p>
              </div>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
        <div className="panel pad ax-gap">
          <div className="between">
            <h2>{device}</h2>
            <span className="tag">
              JG-0{ix + 1} · {area}
            </span>
          </div>
          {p.link && <EquipmentSource p={p} link={p.link} idx={ix} />}
          <h3>关联企业资料 · {docs.length}</h3>
          {docs.map((d) => (
            <button className="ax-rec" key={d.id} onClick={() => p.openDoc(d.id)}>
              {d.name}　{d.version}
              <span className="tag">{d.status}</span>
            </button>
          ))}
          {p.mods.includes('R') && (
            <>
              <h3>风险情景 · {rs.length}</h3>
              {rs.map((r) => (
                <button className="ax-rec" key={r.id} onClick={() => p.openRisk(r.id)}>
                  {r.id}　{r.title}
                  <span className="tag blue">
                    {r.level === '待评估' ? r.level : r.level + ' · ' + r.check}
                  </span>
                </button>
              ))}
            </>
          )}
          {p.mods.includes('H') && (
            <>
              <h3>检查记录 · {hs.length}</h3>
              {hs.map((h) => (
                <button className="ax-rec" key={h.id} onClick={() => p.openHazard(h.id)}>
                  <span>
                    {h.id}　{h.title}
                    <p className="muted">
                      {h.created}　{h.owner}
                    </p>
                  </span>
                  <span className="tag">{h.status}</span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
function Guide({ p, close }: { p: Props; close: () => void }) {
  const g = groups.find((g) => g.items.includes(p.view))?.id
  const links: [View, string, string][] = [
    [
      'assign',
      '核查与派发',
      p.hazards.filter((x) => ['待核查', '待派发'].includes(x.status)).length +
        ' 项等待处理。先核对设备、时间和现场事实。',
    ],
    [
      'ledger',
      '逾期记录',
      p.hazards.filter(seed.overdue).length + ' 项已过整改期限。可查看派发和反馈记录。',
    ],
    [
      'recheck',
      '异常与复评',
      p.risks.filter((r) => r.check === '异常' || r.check === '待复评').length +
        ' 项需专业人员判断是否修订措施。',
    ],
    ['ent', '企业资料', '核对制度的版本与适用设备，注意区分正式版和草案。'],
    ['law', '法规与标准', '上传文件后请核对原件、编号和版本。'],
  ]
  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <aside className="drawer ax-advice" role="dialog" aria-label="工作提示">
        <div className="between">
          <h2>工作提示</h2>
          <button aria-label="关闭" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <p className="muted">{labels[p.view]} · 根据本地记录整理</p>
        {links
          .filter(
            ([v]) =>
              (g === undefined ||
                g === 'B' ||
                groups.find((t) => t.items.includes(v))?.id === g ||
                v === 'ent' ||
                v === 'law') &&
              (v === 'ent' ||
                v === 'law' ||
                (v === 'recheck' ? p.mods.includes('R') : p.mods.includes('H'))),
          )
          .map(([v, l, t]) => (
            <div key={v} className="panel pad ax-gap">
              <h3>{l}</h3>
              <p>{t}</p>
              <button className="link" onClick={() => p.go(v, v === 'ledger' ? 'filter:逾期' : '')}>
                查看记录 <ArrowRight size={15} />
              </button>
            </div>
          ))}
      </aside>
    </div>
  )
}
export default function App() {
  const batch = useInventory()
  useEffect(()=>{if(__WORKBENCH__){document.title='安巡智查 · 企业安全工作台';document.body.classList.add('aw')}},[])
  const [s, setS] = useState(loadState),
    [r, setR] = useState(() => route(s)),
    [doc, setDoc] = useState(''),
    [menu, showMenu] = useState(false),
    [hide, fold] = useState<string[]>([]),
    [tips, showTips] = useState(false),
    [msg, tell] = useState(''),
    [saved, markSaved] = useState(true)
  const timer = useRef<number>(0),
    { view, focus } = r
  function toast(message: string) {
    clearTimeout(timer.current)
    tell(message)
    timer.current = window.setTimeout(() => tell(''), 3200)
  }
  useEffect(() => {
    if (localMode) return
    try {
      localStorage.setItem(key, JSON.stringify(s))
      markSaved(true)
    } catch {
      markSaved(false)
    }
  }, [s])
  // A second tab may withdraw a product or reset the demo. Discard open details and
  // outstanding drafts before accepting a new access snapshot, including BFCache.
  useEffect(() => {
    const sync = () => {
      const next = loadState()
      setS(next)
      if (!next.inventory || !localStorage.getItem(key)) batch[1]([])
      setR(route(next))
      setDoc('')
      showMenu(false)
      showTips(false)
      tell('')
      fold([])
    }
    const onChange = (e: StorageEvent) => { if (e.key === key || e.key === null) sync() }
    const onRestore = (e: PageTransitionEvent) => { if (e.persisted) sync() }
    window.addEventListener('storage', onChange)
    window.addEventListener('pageshow', onRestore)
    return () => {
      window.removeEventListener('storage', onChange)
      window.removeEventListener('pageshow', onRestore)
    }
  }, [])
  function show(t: typeof r) {
    setDoc('')
    showMenu(false)
    showTips(false)
    setR(t)
    if (t.view !== view || t.focus !== focus) window.scrollTo(0, 0)
  }
  function go(v: View, id = '') {
    if(__WORKBENCH__ && !enabled(v,s)){toast('当前岗位未开通这项能力');return}
    const page = enabled(v, s) ? v : 'home'
    // A photo is added and selected in the same React event. Its ID is checked
    // against the committed private collection on history navigation or reload.
    if (!(page === 'ledger' && s.createH && id.startsWith('photo:'))) id = safeFocus(page, id, s)
    const hash = '#' + page + (page !== v || !id ? '' : '/' + encodeURIComponent(id))
    if (location.hash !== hash) {
      try {
        if (page === view && focus && !id && !focus.startsWith('filter:'))
          history.replaceState(null, '', hash)
        else history.pushState({ax:true}, '', hash)
      } catch {
        location.hash = hash
      }
    }
    show({ view: page, focus: page === v ? id : '' })
  }
  useEffect(() => {
    const read = () => show(route(s))
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.u-side-open,.u-draft-edit,dialog[open]')) return
      if (doc) setDoc('')
      else if (tips) showTips(false)
      else if (menu) showMenu(false)
      else if (focus && focus !== 'external' && !focus.startsWith('filter:') && !focus.startsWith('new'))
        go(view)
    }
    window.addEventListener('hashchange', read)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('hashchange', read)
      window.removeEventListener('keydown', esc)
    }
  })
  const p: Props = {
    ...s,
    hazards: s.mods.includes('H') ? s.hazards.map(seed.reviewedHazard) : [],
    risks: s.mods.includes('R') ? s.risks : [],
    view,
    focus,
    go,
    toast,
    openDoc: setDoc,
    openRisk: (id) => go('risk', id),
    openHazard: (id) => go('ledger', id),
    setDocs: (docs) => setS((x) => ({ ...x, docs })),
    setHazards: (hazards) => setS((x) => ({ ...x, hazards })),
    setRisks: (risks) => setS((x) => ({ ...x, risks })),
  }
  const group = groups.find((g) => g.items.includes(view))
  const counts: Partial<Record<View, number>> = {
    assign: s.hazards.filter((h) => ['待核查', '待派发'].includes(h.status)).length,
    fix: s.hazards.filter((h) => h.status === '待整改').length,
    verify: s.hazards.filter((h) => h.status === '待复查').length,
    recheck: s.risks.filter((x) => x.check === '待复评' || x.check === '异常').length,
  }
  async function reset() {
    if (
      !window.confirm(
        '恢复预置样例将清除本演示的上传原件、盘点、法规问答、检查单、复盘、风险变更和模拟连接设置。确定继续？',
      )
    )
      return
    let ok = await clearDocFiles()
    try {
      ;[key, 'anxun-demo-plans-v1', reviewKey, SWA_FIXTURE_STORAGE_KEY + '::' + queryScope].forEach((k) => localStorage.removeItem(k))
    } catch {
      ok = false
    }
    batch[1]([])
    window.dispatchEvent(new Event('ax-reset'))
    setS({ ...initial })
    fold([])
    go('home')
    toast(ok ? '已恢复预置样例' : '已恢复界面，无法确认本机缓存是否全部清除')
  }
  function apply(v: Partial<Setup>) {
    if (v.inventory === false) batch[1]([])
    setS((x) => ({ ...x, ...v }))
    fold([])
  }
  const serviceReview = view === 'analysis' && focus === 'external' && s.mods.includes('H') && s.scope
  const serviceInventory = view === 'inventory' && (!focus || __WORKBENCH__) && s.inventory
  const serviceNav = localMode && (
    <>
      {s.inventory && <button className={'ax-start ' + (serviceInventory ? 'active' : '')} onClick={() => go('inventory')}>
        <LibraryBig size={17} />资料盘点
      </button>}
      {s.mods.includes('H') && s.scope && (
        <button className={'ax-start ' + (serviceReview ? 'active' : '')} onClick={() => go('analysis', 'external')}>
          <ChartNoAxesCombined size={17} />外部台账核对
        </button>
      )}
    </>
  )
  const analysis =
    view === 'analysis' && s.scope ? (
      <div className="ax-gap">
        <div className="row">
          <div className="ax-tabs ax-scopetabs">
            <button aria-pressed={focus !== 'external'} onClick={() => go('analysis')}>
              本企业台账
            </button>
            <button aria-pressed={focus === 'external'} onClick={() => go('analysis', 'external')}>
              外部台账核对
            </button>
          </div>
        </div>
        {focus === 'external' ? <ScopeReview {...p} /> : <Analysis {...p} />}
      </div>
    ) : null
  const content = __WORKBENCH__ && (serviceInventory || serviceReview) && LocalCheck ? (
    <div className="page">
      <MaterialActions {...p} external={serviceReview}/>
      <LocalCheck key={view} scope={serviceReview?'external_readonly':'temporary'} products={s.mods}/>
    </div>
  ) : __WORKBENCH__ && (view==='assistant'||view==='drafts') ? null
    : __WORKBENCH__ && view==='directory' ? <Inventory {...p} batch={batch}/>
    : __WORKBENCH__ && view==='organization' ? <MaterialActions {...p} organization/>
    : (view==='query'||view==='law') && Regulations ? <Regulations {...p}/>
    : view==='pro' && Professional ? <Professional {...p}/>
    : view==='identify' && Identify ? <Identify {...p}/>
    : view==='stats' && Statistics ? <Statistics {...p}/>
    : localMode ? (
    LocalCheck && (serviceInventory || serviceReview) ? (
      <Suspense fallback={<p role="status">正在核验本地服务…</p>}>
        <LocalCheck key={view} scope={serviceReview ? 'external_readonly' : 'temporary'} products={s.mods} />
      </Suspense>
    ) : <section className="panel pad"><h2>当前入口不可用</h2>
      <p>请核对开发环境、组件开关与产品权限。未读取任何任务。</p></section>
  ) : view === 'assistant' ? (
      <section className={focus === 'full' ? 'ax-query ax-query-full' : 'ax-query'}>
        <div className="between">
          <strong>{focus === 'full' ? '法规问答 · 离线演示' : '法规问答'}</strong>
          <span className="muted">演练会话 · 不读取企业原件</span>
          <div className="row">
            <button className="btn small" onClick={() => go('query')}>法规检索</button>
            <button className="btn small" onClick={() => go('assistant', focus === 'full' ? '' : 'full')}>
              {focus === 'full' ? '返回工作台' : '全屏问答'}
            </button>
          </div>
        </div>
        <iframe title="法规问答工作区" src="?demo=enterprise-legal&product=legal" />
      </section>
    ) : view === 'inventory' ? (
      <Inventory {...p} batch={batch} />
    ) : view === 'home' ? (
      <>{__WORKBENCH__ && <Landing {...p}/>}<Home {...p} /></>
    ) : view === 'config' ? (
      <Settings data={s} reset={reset} apply={apply} />
    ) : view === 'objects' ? (
      <Objects {...p} link={s.systems && !s.connection.revoked ? s.connection : undefined} />
    ) : view === 'systems' ? (
      <Connections
        p={p}
        equipment={s.equipment}
        link={s.connection}
        save={(connection) => setS((x) => ({ ...x, connection }))}
      />
    ) : view === 'analysis' ? (
      analysis || <Analysis {...p} />
    ) : group?.id === 'H' ? (
      <Hazards {...p} />
    ) : group?.id === 'R' ? (
      <Risks {...p} />
    ) : (
      <Documents {...p} />
    )
  return (
    <>
      {menu && <button className="ax-curtain" aria-label="收起菜单" onClick={() => showMenu(false)} />}
      <aside className={'ax-nav ' + (menu ? 'open' : '')}>
        <div className="ax-brand">
          <span className="ax-logo">
            <ShieldCheck size={23} />
          </span>
          安巡智查
          <button className="ax-small ax-close" aria-label="关闭导航" onClick={() => showMenu(false)}>
            <X size={18} />
          </button>
        </div>
        <nav className="ax-tree" aria-label="业务菜单">
          {__WORKBENCH__ ? <UnifiedNav {...p} allowed={v=>enabled(v,s)} counts={counts}/> : localMode ? serviceNav : <>
          <button className={'ax-start ' + (view === 'home' ? 'active' : '')} onClick={() => go('home')}>
            <LayoutDashboard size={17} />
            工作台
          </button>
          {groups
            .filter((g) => g.id === 'B' || s.mods.includes(g.id))
            .map(({ id, Icon, label, items }) => (
              <div key={id}>
                <button
                  className="ax-node"
                  aria-expanded={!hide.includes(id)}
                  onClick={() => fold(hide.includes(id) ? hide.filter((x) => x !== id) : [...hide, id])}
                >
                  <Icon size={17} />
                  {label}
                  {hide.includes(id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </button>
                {!hide.includes(id) &&
                  items
                    .filter((v) => enabled(v, s))
                    .map((v) => (
                      <button
                        className={'ax-child ' + (v === view ? 'active' : '')}
                        key={v}
                        aria-current={view === v ? 'page' : undefined}
                        onClick={() => go(v)}
                      >
                        {labels[v]}
                        {!!counts[v] && <span className="ax-count">{counts[v]}</span>}
                      </button>
                    ))}
              </div>
            ))}
          </>}
        </nav>
        <div className="ax-foot">
          {localMode ? <button onClick={() => location.assign('?demo=enterprise#home')}>返回离线演示</button> :
          <button onClick={() => go('config')} className={view === 'config' ? 'active' : ''}>
            <SlidersHorizontal size={16} />
            {__WORKBENCH__?'设置':labels.config}
          </button>}
        </div>
      </aside>
      <main>
        <header className="ax-top">
          <div className="row ax-crumb">
            <button className="ax-small" onClick={() => showMenu(true)} aria-label="打开菜单">
              <Menu size={20} />
            </button>
            {__WORKBENCH__ && (focus||view!=='home') ? <button className="u-back" onClick={()=>history.state?.ax ? history.back() : go('home')}>‹ 返回</button> : <span className="ax-desktop">{__WORKBENCH__?'安巡智查':group?.label || '企业安全管理'}</span>}
            <ChevronRight className="ax-desktop" size={13} />
            <strong>{localMode ? (serviceReview ? '外部台账核对' : serviceInventory ? '资料盘点' : '访问受限') : labels[view]}</strong>
          </div>
          {__WORKBENCH__ ? <TitleActions {...p}/> : localMode ? <div className="row">
            <span className="tag blue">开发联调 · 只读</span>
            <a className="link" href="?demo=enterprise#home">返回离线演示</a>
          </div> :
          <div className="row">
            <span className="tag orange">离线演示</span>
            <span className="ax-wide muted">{today}</span>
            <div className="ax-desktop row">
              <Building2 size={15} />
              {company}
            </div>
            {s.helper && view !== 'config' && group?.id !== 'Q' && (
              <button className="ax-help" onClick={() => showTips(true)}>
                <Lightbulb size={15} />
                工作提示
              </button>
            )}
            <span className="ax-avatar ax-desktop">周</span>
          </div>}
        </header>
        <div className="container">
          {!saved && (
            <p role="alert" style={{ color: '#ad3924' }}>
              浏览器未保存本次更改，刷新后可能丢失。请仅使用演示资料。
            </p>
          )}
          <div key={view === 'config' ? view : [view, s.mods.join(''), s.createH, s.createR, s.scope, s.systems, s.equipment].join('-')}><Suspense fallback={<p role="status">正在打开…</p>}>{content}</Suspense></div>
          {__WORKBENCH__ && <BusinessOverlays {...p}/>}
        </div>
      </main>
      <nav className="ax-mobile" aria-label="现场快捷操作">
        {localMode ? serviceNav : <>
        <button onClick={() => go('home')}>
          <LayoutDashboard size={18} />
          待办
        </button>
        {s.mods.includes('H') && (
          <>
            {s.createH && <button onClick={() => go('ledger', 'new')}>
              <ClipboardCheck size={18} />
              现场检查
            </button>}
            <button onClick={() => go('fix')}>
              <Check size={18} />
              整改
            </button>
          </>
        )}
        {s.mods.includes('R') && (
          <button onClick={() => go('control')}>
            <ShieldCheck size={18} />
            措施验证
          </button>
        )}
        {s.mods.includes('Q') && (
          <button onClick={() => go('query')}>
            <BookOpenText size={18} />
            查法规
          </button>
        )}
        {!s.mods.length && (
          <button onClick={() => go('ent')}>
            <LibraryBig size={18} />
            企业资料
          </button>
        )}
        <button onClick={() => showMenu(true)}>
          <Menu size={18} />
          更多
        </button>
        </>}
      </nav>
      {tips && <Guide p={p} close={() => showTips(false)} />}
      {doc && <DocDrawer {...p} key={doc} id={doc} close={() => setDoc('')} />}
      {msg && (
        <div role="status" className="ax-toast">
          {msg}
        </div>
      )}
    </>
  )
}
