import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  FilePlus2,
  Files,
  FolderOpen,
  Info,
  Layers3,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import type { Props } from './model'
import './inventory.css'

const LIMIT = 50
const SIZE = 20 * 1024 * 1024
const PREVIEW = 64 * 1024
type Content = { sha: string; text: string; issue: string; truncated: boolean }
type Item = Content & { id: number; name: string; path: string; size: number; sample: boolean }
const examples = () => {
  const file = (name: string, body: string) => new File([body], name)
  const policy =
    '冲压设备点检制度\n编号 JD-07    版本 V3.0 正式版\n设备管理部    发布日期 2026-05-01\n点检登记含设备编号、班次、联锁结果、交接人。'
  return [
    file('冲压设备点检制度_正式版.txt', policy),
    file(
      '冲压设备点检制度_草案.md',
      '# 冲压设备点检制度\n编号 JD-07    版本 V4.0    征求意见稿\n拟增加夜班交接确认栏。',
    ),
    file(
      '叉车月度巡检台账.csv',
      '月份,设备,检查人,记录数\n2026-09,01号叉车,王师傅,21\n2026-11,01号叉车,王师傅,22',
    ),
    file('点检文件_副本.txt', policy),
    file('交接记录.txt', ''),
    file('附件二.txt', '附件二\n本页用于演示，请核对来源。'),
    file(
      '设备防护标准索引.md',
      '# 设备防护标准索引（虚构演示）\n标准编号 DEMO-JX-01　版本 2026 版\n主题　冲压设备防护装置与联锁检查。',
    ),
  ]
}
const noText = (issue: string, sha = ''): Content => ({ sha, issue, text: '', truncated: false })
async function readFile(file: File, cache: Map<string, Content>): Promise<Content> {
  if (file.size > SIZE) return noText('超过 20 MB，未读取、未查重')
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
  } catch {
    return noText('读取失败，请检查文件权限')
  }
  let sha = ''
  try {
    const data = await crypto.subtle.digest('SHA-256', bytes)
    sha = Array.from(new Uint8Array(data), (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    /* In insecure contexts we can still preview text, but cannot infer identity. */
  }
  if (!file.size) return noText('空文件', sha)
  if (/\.xlsx$/i.test(file.name)) {
    try {
      const { parseSingleFixtureMaterial } = await import('../materialFileParser')
      const parsed = await parseSingleFixtureMaterial({ name: file.name, relativePath: file.name,
        bytes: new Uint8Array(bytes), sourceOrigin: 'fixture_user_file' })
      let text = ''
      // Keep worksheet addresses. Do not infer dates, evaluate formulas or claim full coverage.
      preview: for (const sheet of parsed.excelSheets || []) {
        for (const row of sheet.rows) {
          for (const [address, value] of Object.entries(row.cells)) {
            if (text.length >= PREVIEW) break preview
            text += sheet.name + '!' + address + '  ' + value + '\n'
          }
        }
      }
      if (!text.trim()) return noText('工作簿无可读单元格或格式不支持', sha)
      return { text: text.slice(0, PREVIEW), sha, issue: '', truncated: true }
    } catch {
      return noText('工作簿未能预读，请核对格式、大小或提供文本导出', sha)
    }
  }
  if (!/\.(txt|md|csv|json)$/i.test(file.name)) return noText('此格式未解析，仅检查文件信息与重复', sha)
  const cached = sha && cache.get(sha)
  if (cached) return { sha, text: cached.text, issue: cached.issue, truncated: cached.truncated }
  const truncated = file.size > PREVIEW
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      new Uint8Array(bytes, 0, Math.min(file.size, PREVIEW)),
      { stream: truncated },
    )
    if (text.includes('\0')) return noText('疑似二进制或非 UTF-8 文本', sha)
    if (!text.trim()) return noText('预读范围内无正文', sha)
    return { text, sha, issue: '', truncated }
  } catch {
    return noText('无法按 UTF-8 读取', sha)
  }
}
const types = [
  ['法规标准', /法规|标准|条例|法律|\bGB(?:\/T)?[ -]*\d/i],
  ['企业台账', /台账|台帐|统计表|登记表|明细表|清单/],
  ['企业制度', /制度|规程|管理办法|作业指导书|管理规定/],
  ['现场记录', /检查表|记录|巡查|交接|点检表/],
] as const
function classify(i: Item) {
  const first = i.text
    .split(/\r\n?|\n/, 1)[0]
    .replace(/^#+\s*/, '')
    .trim()
  const subject =
    first && first.length <= 60 && !/[{},，\t]/.test(first) && types.some(([, r]) => r.test(first))
      ? first
      : i.name.replace(/\.[^.]+$/, '')
  const title = subject
    .replace(/正式版|送审稿|草案|初稿|草稿|征求意见稿|副本|修订版|v\d+(?:\.\d+)*|20\d\d年?版/gi, '')
    .replace(/[\s_（）()\-]/g, '')
  const head = i.name + ' ' + i.text.slice(0, 300)
  const kind =
    types.find(([, r]) => r.test(subject))?.[0] || types.find(([, r]) => r.test(head))?.[0] || '未识别'
  const ver = head.match(/v\d+(?:\.\d+)*|20\d\d\s*年?版|第[一二三四五六七八九十\d]+版/i)?.[0] || ''
  const form = head.match(/征求意见稿?|草案|草稿|初稿|送审稿|已废止|已失效|正式版/)?.[0] || ''
  const notes: string[] = []
  if (i.issue) notes.push(i.issue)
  if (!i.sha && i.size <= SIZE) notes.push('浏览器未能计算指纹，未查重')
  if (kind === '未识别') notes.push('资料类型不明')
  if (!i.text) return { title, kind, ver, form, notes }
  if (kind === '企业制度' || kind === '法规标准') {
    if (!ver) notes.push('未见版本标记')
    if (!/(?:编号|文号|标准号)\s*[：:]?\s*\S|\b(?:GB|AQ|DB)[\w/ -]*\d/i.test(head))
      notes.push('未见文件编号')
  }
  if (kind === '企业台账') {
    const months = Array.from(
      i.text.matchAll(/\b(20\d{2})[-年/.](0?[1-9]|1[0-2])(?:月|\b)/g),
      (m) => Number(m[1]) * 12 + Number(m[2]) - 1,
    )
    if (!months.length) notes.push('未见可识别的年月')
    if (/月度|月份|月报/.test(head) && months.length > 1) {
      const keys = [...new Set(months)].sort((a, b) => a - b)
      const missing: string[] = []
      for (let m = keys[0] + 1; m < keys[keys.length - 1]; m++)
        if (!keys.includes(m))
          missing.push(Math.floor(m / 12) + '-' + String((m % 12) + 1).padStart(2, '0'))
      if (missing.length)
        notes.push(
          '月份不连续，未见 ' +
            missing.slice(0, 3).join('、') +
            (missing.length > 3 ? ' 等 ' + missing.length + ' 个月' : ''),
        )
    }
  }
  if (kind === '现场记录' && !/20\d\d[-年/.]\d/.test(i.text)) notes.push('未见记录日期')
  if (/\.json$/i.test(i.name) && !i.truncated) {
    try {
      JSON.parse(i.text)
    } catch {
      notes.push('JSON 格式有误')
    }
  }
  return { title, kind, ver, form, notes }
}
function evaluate(items: Item[]) {
  const rows = items.map((i) => ({ ...i, ...classify(i) }))
  return rows.map((x, index) => {
    const same = (a: Item) => !!x.sha && a.sha === x.sha
    const duplicate = rows.slice(0, index).find(same)
    const peers = duplicate
      ? []
      : rows.filter(
          (y, n) =>
            x.title &&
            x.title === y.title &&
            x.id !== y.id &&
            !same(y) &&
            x.text &&
            y.text &&
            (!y.sha || rows.findIndex((z) => z.sha === y.sha) === n),
        )
    const conflict = peers.some(
      (y) => (x.ver && y.ver && x.ver !== y.ver) || (x.form && y.form && x.form !== y.form),
    )
    const issues = [...x.notes]
    if (duplicate) issues.unshift('内容重复')
    if (peers.length) issues.push(conflict ? '同名异版' : '同名内容不同')
    if (x.form && x.form !== '正式版') issues.push('非正式或已失效标记')
    if (x.truncated) issues.push(/\.xlsx$/i.test(x.name) ? '单元格预读，须核对原表' : '仅预读前 64 KiB')
    const next = duplicate
      ? '与清单中的首份核对来源，保留一份即可。'
      : !x.text
        ? '补交非空 UTF-8 文本或带页码的人工转录件。'
        : x.kind === '未识别'
          ? '补充文件名称、类别和出具部门。'
          : peers.length
            ? '核对发布记录、适用范围及替代关系，确认采用版本。'
            : x.form && x.form !== '正式版'
              ? '补充已批准的现行文本与发布日期。'
              : x.kind === '企业台账' && issues.length
                ? '核对统计周期，补交未覆盖月份或说明停报原因。'
                : issues.length
                  ? '对照原件补齐上述信息，必要时重新导出。'
                  : x.kind === '法规标准'
                    ? '核对官方来源、效力及适用范围。'
                    : '抽查原件、签发信息和企业适用性。'
    return { ...x, issues, duplicate, peers, conflict, next }
  })
}
type Row = ReturnType<typeof evaluate>[number]
const filters = ['全部', '待核', '内容重复', '同名异版', '未识别', '缺信息', '未解析'] as const
type Filter = (typeof filters)[number]
function fits(r: Row, f: Filter) {
  switch (f) {
    case '待核':
      return !!r.issues.length
    case '内容重复':
      return !!r.duplicate
    case '同名异版':
      return r.conflict
    case '未识别':
      return r.kind === '未识别'
    case '缺信息':
      return !!r.notes.length
    case '未解析':
      return !r.text
    default:
      return true
  }
}
const bytes = (n: number) =>
  n < 1024
    ? n + ' B'
    : n < 1024 * 1024
      ? (n / 1024).toFixed(1) + ' KB'
      : (n / 1024 / 1024).toFixed(1) + ' MB'
function Detail({
  r,
  close,
  remove,
  open,
}: {
  r: Row
  close: () => void
  remove: () => void
  open: (id: number) => void
}) {
  const [query, setQuery] = useState('')
  const [line, jump] = useState(0)
  const [manual, setManual] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const lines = useMemo(() => r.text.split(/\r\n?|\n/), [r.text])
  const found = useMemo(
    () =>
      query.trim()
        ? lines.flatMap((s, i) => (s.toLowerCase().includes(query.trim().toLowerCase()) ? [i] : []))
        : [],
    [query, lines],
  )
  const pos = found[line] ?? Math.max(0, Math.min(lines.length, Math.floor(Number(manual)) || 1) - 1)
  const start = pos
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 })
  }, [pos])
  useEffect(() => {
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [close])
  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <aside role="dialog" aria-label="盘点详情" aria-modal="true" className="drawer inv-drawer">
        <div className="between">
          <h2>资料核对</h2>
          <button className="btn small" aria-label="关闭盘点详情" onClick={close}>
            <X size={16} />
          </button>
        </div>
        <div>
          <h2>{r.name}</h2>
          <p className="muted">
            {r.sample ? '虚构示例 · ' : ''}
            {r.path} · {bytes(r.size)}
          </p>
        </div>
        <div className="row">
          <span className="tag blue">{r.kind}</span>
          {[r.ver, r.form].filter(Boolean).join(' · ') || '未识别版本标记'}
        </div>
        <div className="inv-note">
          <b>{r.issues.length ? '需人工核对' : '未触发异常规则'}</b>
          {r.issues.map((s) => (
            <div key={s}>· {s}</div>
          ))}
          {r.duplicate && (
            <button className="link" onClick={() => open(r.duplicate!.id)}>
              查看相同原件 · {r.duplicate.name}
            </button>
          )}
          {r.peers.slice(0, 5).map((t) => (
            <button key={t.id} className="link" onClick={() => open(t.id)}>
              对照 · {t.name} {t.ver}
            </button>
          ))}
          <p>{r.next}</p>
        </div>
        {r.text ? (
          <div className="inv-reading">
            <h3>原文预读 · {/\.xlsx$/i.test(r.name) ? '工作表与单元格 · 局部预读' : r.truncated ? '前 64 KiB' : '全文'}</h3>
            <div className="inv-find">
              <input
                aria-label="查找原文"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setManual('')
                  jump(0)
                }}
                placeholder="输入关键词，定位原文行"
              />
              <button
                className="btn small"
                disabled={!found.length}
                onClick={() => jump((line + 1) % found.length)}
              >
                {found.length ? line + 1 + ' / ' + found.length + '　下一处' : '查找下一处'}
              </button>
            </div>
            <div className="inv-text" ref={ref}>
              {lines.slice(start, start + 80).map((s, k) => (
                <div
                  key={start + k}
                  className={(found.length || manual) && pos === start + k ? 'inv-hit' : ''}
                >
                  <span>{start + k + 1}</span>
                  <p>{s}</p>
                </div>
              ))}
            </div>
            <p className="muted">
              {query && !found.length ? '预读文本中未找到该关键词。' : ''}显示第 {start + 1} 至{' '}
              {Math.min(lines.length, start + 80)} 行，共 {lines.length} 行。
            </p>
            {lines.length > 80 && (
              <input
                type="number"
                aria-label="定位原文行数"
                placeholder="输入行号查看其他位置"
                min={1}
                max={lines.length}
                value={manual}
                onChange={(e) => {
                  setManual(e.target.value)
                  setQuery('')
                  jump(0)
                }}
              />
            )}
          </div>
        ) : (
          <p className="muted">{r.issue}。未执行 OCR 或模型识别。</p>
        )}
        <div className="muted">
          原件 SHA-256<div className="inv-hash">{r.sha || '未计算'}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={remove}>
            <Trash2 size={15} />
            移出本次盘点
          </button>
          <button className="btn primary" onClick={close}>
            完成查看
          </button>
        </div>
      </aside>
    </div>
  )
}

export function useInventory() {
  return useState<Item[]>([])
}
export default function Inventory({ batch }: Props & { batch: ReturnType<typeof useInventory> }) {
  const [items, setItems] = batch
  const [filter, setFilter] = useState<Filter>('全部')
  const [notice, setNotice] = useState('')
  const [progress, setProgress] = useState('')
  const [selected, select] = useState<number>()
  const [confirm, setConfirm] = useState(false)
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const serial = useRef(Math.max(0, ...items.map((x) => x.id)))
  const generation = useRef(0)
  useEffect(
    () => () => {
      ++generation.current
    },
    [],
  )
  const rows = useMemo(() => evaluate(items), [items])
  const subset = rows.filter((x) => fits(x, filter))
  const active = rows.find((x) => x.id === selected)
  const count = (f: Filter) => rows.filter((x) => fits(x, f)).length
  const readable = rows.filter(
    (r, index) => r.text && (!r.sha || rows.findIndex((y) => y.sha === r.sha && y.text) === index),
  )
  const deduped = readable.every((r) => r.sha)
  const gap = rows.some((x) => x.notes.some((n) => n.includes('月份不连续')))
  const suggestions =
    [
      count('未解析') ? '为 ' + count('未解析') + ' 份未解析文件补充可读文本。' : '',
      gap ? '核对月度台账中缺少的月份。' : '',
      count('同名异版') ? '补齐版本发布或替代记录。' : '',
    ].join('') ||
    rows.find((x) => x.issues.length)?.next ||
    '抽查原件和适用范围，规则结果不代表已审核。'
  const pending = count('待核')
  const add = async (list: ArrayLike<File>, sample = false) => {
    if (!list.length || progress) return
    setConfirm(false)
    if (list.length + items.length > LIMIT) {
      setNotice(
        '本次最多 50 份，已有 ' +
          items.length +
          ' 份。本批 ' +
          list.length +
          ' 份均未加入，请分批选择或先移除资料。',
      )
      return
    }
    const run = ++generation.current
    const next = [...items]
    const cache = new Map<string, Content>()
    for (const x of items) if (x.sha && x.text) cache.set(x.sha, x)
    setNotice('')
    const batch = Array.from(list)
    for (const [index, f] of batch.entries()) {
      setProgress('本机读取中 ' + (index + 1) + ' / ' + batch.length)
      const content = await readFile(f, cache)
      if (generation.current !== run) return
      if (content.sha && content.text) cache.set(content.sha, content)
      next.push({
        ...content,
        id: ++serial.current,
        name: f.name,
        path: f.webkitRelativePath || f.name,
        size: f.size,
        sample,
      })
    }
    setItems(next)
    setFilter('全部')
    setProgress('')
    const over = next.slice(items.length).filter((x) => x.size > SIZE).length
    if (over) setNotice(over + ' 份超过 20 MB，仅登记文件信息，未预读或查重。')
  }
  const remove = (id: number) => {
    setItems(items.filter((x) => x.id !== id))
    select(undefined)
    setFilter('全部')
    setNotice('')
    setConfirm(false)
  }
  const clear = () => {
    ++generation.current
    setProgress('')
    setItems([])
    select(undefined)
    setFilter('全部')
    setNotice('')
    setConfirm(false)
  }
  const upload = (ref: React.RefObject<HTMLInputElement | null>, directory = false) => (
    <input
      ref={ref}
      type="file"
      hidden
      multiple
      {...(directory ? { webkitdirectory: '' } : {})}
      onChange={(e) => {
        if (e.target.files) add(Array.from(e.target.files))
        e.target.value = ''
      }}
    />
  )
  return (
    <section className="page inv-page">
      <div className="pagehead">
        <div>
          <h1>资料盘点</h1>
          <p>先看手头资料能做什么，再决定补交哪些文件。盘点结果仅供核对。</p>
        </div>
        {__R602_DEV__ && <a className="btn" href="?demo=enterprise&source=local#inventory">
          <ShieldCheck size={16} />本地服务核对
        </a>}
        {items.length > 0 && (
          <div className="row">
            <button className="btn" disabled={!!progress} onClick={() => folder.current?.click()}>
              <FolderOpen size={16} />
              选文件夹
            </button>
            <button className="btn primary" disabled={!!progress} onClick={() => files.current?.click()}>
              <FilePlus2 size={16} />
              补交文件
            </button>
          </div>
        )}
      </div>
      {upload(files)}
      {upload(folder, true)}
      <div className="inv-banner">
        <ShieldCheck size={18} />
        <span>
          只在本机预读，不上传、不入库。<b>可切换页面继续补件，刷新、停用盘点或重置会清空本批。</b> 移除不会删除本机原件。
        </span>
      </div>
      {notice && (
        <div role="alert" className="inv-note">
          {notice}
        </div>
      )}
      {!!items.length && !deduped && (
        <div className="inv-note">
          当前环境未能为部分可读文件计算指纹，文件数量未经完整去重，请人工核对。
        </div>
      )}
      {progress && (
        <div className="panel pad between" role="status">
          {progress}
          <button
            className="link"
            onClick={() => {
              ++generation.current
              setProgress('')
            }}
          >
            取消本批
          </button>
        </div>
      )}
      {!items.length ? (
        <>
          <div className="panel inv-start">
            <div className="inv-emblem">
              <Layers3 size={31} />
            </div>
            <h2>选择一批企业资料</h2>
            <p className="muted">可选择多个文件或一个文件夹。每次盘点最多 50 份，每份 20 MB 以内。</p>
            <div className="row">
              <button
                className="btn primary"
                disabled={!!progress}
                onClick={() => files.current?.click()}
              >
                <FilePlus2 size={16} />
                选择文件
              </button>
              <button className="btn" disabled={!!progress} onClick={() => folder.current?.click()}>
                <FolderOpen size={16} />
                选择文件夹
              </button>
            </div>
            <button disabled={!!progress} className="link" onClick={() => add(examples(), true)}>
              用 7 份演示资料试一遍 <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="inv-intro">
            <div className="panel pad">
              <Files size={19} />
              <h3>资料分类</h3>
              <p className="muted">
                按文件名和文本中的关键词，建议归为企业制度、台账、现场记录或法规标准。
              </p>
            </div>
            <div className="panel pad">
              <Layers3 size={19} />
              <h3>核对版本与重复</h3>
              <p className="muted">计算整份原件的 SHA-256 指纹，区分同内容副本与标题相同的不同版本。</p>
            </div>
            <div className="panel pad">
              <CheckCircle2 size={19} />
              <h3>列出补件建议</h3>
              <p className="muted">提示空文件、编号缺失或月度台账断档。补交或移除文件后重新统计。</p>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="panel inv-summary">
            <div className="inv-numbers">
              {[
                ['已选择', items.length],
                [deduped ? '可读且去重' : '可预读', readable.length],
                ['需核对', pending],
                ['相同副本', count('内容重复')],
              ].map(([name, n]) => (
                <div key={name}>
                  <span className="muted">{name}</span>
                  <strong>{n}</strong>
                </div>
              ))}
            </div>
            <div className="inv-suggest">
              <div>
                <h3>目前能做的工作</h3>
                <p>
                  {readable.length
                    ? '可在 ' + readable.length + ' 份文本中定位原文。'
                    : '目前没有可读正文，可先整理文件信息。'}
                  {count('同名异版') ? '可对照同名文件的版本和正文。' : ''}
                  {count('内容重复') ? '可核对相同原件的来源。' : ''}
                </p>
              </div>
              <div>
                <h3>建议优先补件</h3>
                <p>{suggestions}</p>
              </div>
            </div>
          </div>
          <section className="panel inv-list">
            <div className="between inv-listhead">
              <h2>
                盘点清单 <span className="muted">{items.length} / 50</span>
              </h2>
              {!confirm ? (
                <button className="link" disabled={!!progress} onClick={() => setConfirm(true)}>
                  <Trash2 size={14} />
                  清空本次
                </button>
              ) : (
                <div className="row">
                  <button className="btn small" onClick={() => setConfirm(false)}>
                    取消
                  </button>
                  <button className="btn small primary" onClick={clear}>
                    确认清空
                  </button>
                </div>
              )}
            </div>
            <div className="inv-tabs">
              {filters.map((f) => (
                <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f} {count(f)}
                </button>
              ))}
            </div>
            {!subset.length && (
              <p className="muted pad">
                此分类没有符合条件的资料。
                <button className="link" onClick={() => setFilter('全部')}>
                  查看全部
                </button>
              </p>
            )}
            {subset.map((r) => (
              <div key={r.id} className="inv-row">
                <button className="inv-main" onClick={() => select(r.id)} disabled={!!progress}>
                  <div>
                    <strong>{r.name}</strong>
                    <p className="muted">
                      {r.sample ? '演示 · ' : ''}
                      {r.kind} · {bytes(r.size)} {r.ver && '· ' + r.ver}
                    </p>
                  </div>
                  <div className="inv-labels">
                    <span className={'tag ' + (r.issues.length ? 'orange' : 'green')}>
                      {r.issues.length ? '待核' : '可预读'}
                    </span>
                    <span>
                      {r.issues.slice(0, 2).join(' · ') || '未触发异常规则'}
                      {r.issues.length > 2 ? ' +' + (r.issues.length - 2) : ''}
                    </span>
                  </div>
                  <span className="link">
                    查看 <ArrowUpRight size={14} />
                  </span>
                </button>
                <button
                  className="inv-remove"
                  disabled={!!progress}
                  aria-label={'移除 ' + r.name}
                  title="从本次盘点移除"
                  onClick={() => remove(r.id)}
                >
                  <X size={17} />
                </button>
              </div>
            ))}
            <div className="muted inv-explain">
              同一份资料可有多个问题。相同副本按文件指纹计算，不含首份。月份提示按单份月度台账中出现的年月检查，仅供人工复核。
            </div>
          </section>
        </>
      )}
      <div className="inv-limits muted">
        <Info size={15} />
        UTF-8 文本预读前 64 KiB。XLSX 仅预读单元格和位置，不计算公式，日期和格式以原表为准。
        PDF、Word 和图片不解析正文。版本和类别按关键词提示，不判断效力。
      </div>
      {active && (
        <Detail
          key={active.id}
          r={active}
          open={select}
          close={() => select(undefined)}
          remove={() => remove(active.id)}
        />
      )}
    </section>
  )
}
