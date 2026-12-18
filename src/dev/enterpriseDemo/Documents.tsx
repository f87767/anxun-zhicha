import React, { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  FileText,
  FileSpreadsheet,
  FileImage,
  FileUp,
  Search,
  X,
  FolderOpen,
  Download,
  CheckCircle2,
  ShieldCheck,
  ArrowUpRight,
  Info,
  Paperclip,
} from 'lucide-react'
import { company, today } from './model'
import type { Doc, Props } from './model'
import './documents.css'
import { notFinal, canQuote } from './access'

const catalogs = { ent: '企业资料', law: '法规与标准', mine: '我的文件' }
const domains = ['通用', '工贸', '煤矿', '化工', '电力', '建筑', '非煤矿山']
const TEXT_LIMIT = 24000
const storeName = 'attachments'
const memory = new Map<string, File>()

// The browser's local archive contains only bytes selected in this demo.
// Filenames and arbitrary document contents are never executed or sent to a service.
function archive<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('无法使用浏览器存储'))
      return
    }
    const req = indexedDB.open('anxun_demo_works_docs_v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore(storeName)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('存储被占用'))
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction(storeName, mode)
        const action = op(tx.objectStore(storeName))
        tx.oncomplete = () => {
          db.close()
          resolve(action.result)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      } catch (err) {
        db.close()
        reject(err)
      }
    }
  })
}
export async function clearDocFiles() {
  memory.clear()
  return archive('readwrite', (s) => s.clear()).then(
    () => true,
    () => false,
  )
}
export async function readOriginal(id: string): Promise<File | undefined> {
  return (
    memory.get(id) ??
    (await archive<File | undefined>('readonly', (s) => s.get(id)).catch(() => undefined))
  )
}
export async function putOriginal(id: string, f: File) {
  try {
    await archive('readwrite', (s) => s.put(f, id))
    return true
  } catch {
    memory.set(id, f)
    return false
  }
}

type Entry = {
  file: File
  name: string
  code: string
  version: string
  industry: string
  excerpt: string
}
const fileExt = (name: string) => name.split('.').pop()?.toLowerCase() || ''
const textType = (name: string) => ['txt', 'md', 'csv', 'json', 'jsonl', 'tsv'].includes(fileExt(name))
const imgType = (name: string) => ['jpg', 'jpeg', 'png', 'webp'].includes(fileExt(name))
const manual = (d: Doc) => d.uploaded && d.filename && !textType(d.filename) && !!d.body.trim()
const label = (d: Doc) =>
  d.body.trim()
    ? d.uploaded
      ? manual(d)
        ? '手工摘录'
        : '可查文本'
      : '演示摘录'
    : d.uploaded
      ? '仅原件'
      : '仅题录'
const source = (d: Doc) => (d.uploaded ? '本机上传' : '预置样例')
const terms = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .split(/[\s,，、；;]+/)
    .filter(Boolean)
const match = (d: Doc, s: string) =>
  terms(s).every((w) =>
    [d.name, d.filename, d.code, d.version, d.industry, d.body].join(' ').toLowerCase().includes(w),
  )
function statusStyle(s: string) {
  return s === '现行' ? 'green' : s === '待核' || s === '待核验' ? 'orange' : s === '草案' ? 'blue' : ''
}
function Icon({ doc: d }: { doc: Doc }) {
  const ext = fileExt(d.filename || d.name)
  const Glyph = ['xlsx', 'xls', 'csv', 'json'].includes(ext)
    ? FileSpreadsheet
    : imgType(d.filename || '')
      ? FileImage
      : d.kind === 'law'
        ? BookOpen
        : FileText
  return (
    <span
      className={
        'axd-icon ' + (Glyph === FileSpreadsheet ? 'axd-sheet' : d.kind === 'law' ? 'axd-law' : '')
      }
    >
      <Glyph size={19} />
    </span>
  )
}
function citeLine(d: Doc, q: string) {
  const lines = d.body.split(/\r?\n/)
  const ws = terms(q)
  let n = lines.findIndex((x) => x.trim() && ws.some((w) => x.toLowerCase().includes(w)))
  if (n < 0) n = lines.findIndex((x) => x.trim())
  if (n < 0) return { text: '只有文件信息。请查看原件确认内容。', num: 0 }
  const str = lines[n].trim()
  const hit = ws.map((w) => str.toLowerCase().indexOf(w)).find((x) => x >= 0) ?? 0
  const start = Math.max(0, hit - 45)
  return {
    text: (start ? '…' : '') + str.slice(start, start + 128) + (str.length > start + 128 ? '…' : ''),
    num: n + 1,
  }
}
function AddDocs({ p, kind, close }: { p: Props; kind: Doc['kind']; close: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [industry, setIndustry] = useState('通用')
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [busy, close])
  const choose = (files: FileList | null) => {
    if (!files || busy) return
    const incoming = Array.from(files)
    const alerts: string[] = []
    const next = entries.slice()
    for (const f of incoming) {
      if (!f.size || f.size > 20 * 1024 * 1024) {
        alerts.push(f.name + ' 为空或超过 20 MB')
        continue
      }
      if (
        !textType(f.name) &&
        !imgType(f.name) &&
        !['pdf', 'docx', 'xlsx', 'pptx'].includes(fileExt(f.name))
      ) {
        alerts.push(f.name + ' 的格式暂不支持')
        continue
      }
      if (
        next.some(
          (x) =>
            x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified,
        )
      ) {
        alerts.push(f.name + ' 已选择')
        continue
      }
      if (next.length >= 10) {
        alerts.push('一次最多添加 10 份')
        break
      }
      next.push({
        file: f,
        name: f.name.replace(/\.[^.]*$/, '') || f.name,
        code: '',
        version: '',
        industry,
        excerpt: '',
      })
    }
    setError(alerts.join(' · '))
    setEntries(next)
  }
  const edit = (i: number, v: Partial<Entry>) =>
    setEntries((xs) => xs.map((x, n) => (n === i ? { ...x, ...v } : x)))
  async function save() {
    if (!entries.length || busy || entries.some((e) => !e.name.trim())) return
    setBusy(true)
    const batch: Doc[] = []
    let tmp = 0,
      unread = 0
    for (const [i, e] of entries.entries()) {
      const id = 'U-' + Date.now().toString(36) + '-' + i + '-' + Math.random().toString(36).slice(2, 9)
      let body = e.excerpt.trim()
      if (textType(e.file.name)) {
        try {
          const bytes = await e.file.slice(0, TEXT_LIMIT * 4 + 8).arrayBuffer()
          body = new TextDecoder('utf-8', { fatal: true })
            .decode(bytes, { stream: true })
            .slice(0, TEXT_LIMIT)
          if (body.includes('\u0000')) body = ''
        } catch {
          body = ''
        }
        if (!body.trim()) unread++
      }
      if (!(await putOriginal(id, e.file))) tmp++
      batch.push({
        id,
        kind,
        uploaded: true,
        filename: e.file.name,
        name: e.name.trim(),
        code: e.code.trim(),
        version: e.version.trim(),
        date: today,
        industry: e.industry,
        status: kind === 'mine' ? '个人' : '待核',
        body,
      })
    }
    p.setDocs([...batch, ...p.docs])
    p.toast(
      '已添加 ' +
        batch.length +
        ' 份' +
        (tmp ? '，其中 ' + tmp + ' 份原件仅本次打开可用' : '') +
        (unread ? '，有 ' + unread + ' 份文本未读出' : ''),
    )
    close()
  }
  return (
    <div
      className="overlay axd-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close()
      }}
    >
      <div className="dialog axd-dialog" role="dialog" aria-modal="true" aria-label="添加资料">
        <div className="axd-between">
          <h2>{kind === 'law' ? '上传法规与标准' : '添加到' + catalogs[kind]}</h2>
          <button className="btn small" aria-label="取消上传" disabled={busy} onClick={close}>
            <X size={16} />
          </button>
        </div>
        <p className="muted">文件留在当前浏览器。演示时请用脱敏副本。清除演示数据会移除本机原件。</p>
        <div className="axd-between">
          <span>适用行业</span>
          <select
            aria-label="适用行业"
            disabled={busy}
            value={industry}
            onChange={(e) => {
              setIndustry(e.target.value)
              setEntries(entries.map((x) => ({ ...x, industry: e.target.value })))
            }}
          >
            {domains.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <input
          hidden
          type="file"
          style={{ display: 'none' }}
          ref={input}
          multiple
          accept=".txt,.md,.csv,.json,.jsonl,.tsv,.pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp"
          onChange={(e) => {
            choose(e.target.files)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          disabled={busy}
          className={'axd-drop ' + (drag ? 'axd-drag' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            choose(e.dataTransfer.files)
          }}
          onClick={() => input.current?.click()}
        >
          <FileUp size={24} />
          选择文件或拖到这里
          <span className="muted">
            UTF-8 文本可查前 2.4 万字符。PDF、Office 与图片保留原件，可手工摘录。
            <br />
            每份最多 20 MB，每批最多 10 份。
          </span>
        </button>
        {error && (
          <div className="axd-warn" role="status">
            {error}
          </div>
        )}
        {entries.map((e, i) => (
          <div key={i} className="axd-entry">
            <div className="axd-between">
              <span className="muted">
                {e.file.name} · {Math.ceil(e.file.size / 1024)} KB
              </span>
              <button
                className="link"
                disabled={busy}
                onClick={() => setEntries(entries.filter((_, n) => n !== i))}
              >
                移除
              </button>
            </div>
            <input
              aria-label={'题名 ' + (i + 1)}
              placeholder="题名"
              value={e.name}
              disabled={busy}
              maxLength={180}
              onChange={(event) => edit(i, { name: event.target.value })}
            />
            <div className="cols2">
              <input
                aria-label={'编号 ' + (i + 1)}
                placeholder="文件编号（选填）"
                value={e.code}
                disabled={busy}
                maxLength={60}
                onChange={(event) => edit(i, { code: event.target.value })}
              />
              <input
                aria-label={'版本 ' + (i + 1)}
                placeholder="版本（选填）"
                disabled={busy}
                maxLength={50}
                value={e.version}
                onChange={(event) => edit(i, { version: event.target.value })}
              />
            </div>
            {!textType(e.file.name) && (
              <textarea
                aria-label={'手工摘录 ' + (i + 1)}
                placeholder="手工摘录（选填） · 建议写明原文页码或章节，便于检索和核对"
                value={e.excerpt}
                disabled={busy}
                maxLength={4000}
                rows={2}
                onChange={(event) => edit(i, { excerpt: event.target.value })}
              />
            )}
          </div>
        ))}
        <div className="actions">
          <button className="btn" disabled={busy} onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={!entries.length || busy || entries.some((x) => !x.name.trim())}
            onClick={save}
          >
            {busy ? '正在保存…' : entries.length ? '添加 ' + entries.length + ' 份文件' : '确认添加'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Highlight({ text, q }: { text: string; q: string }) {
  const words = terms(q)
  if (!words.length) return <>{text}</>
  const pattern = words.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const parts = text.split(new RegExp('(' + pattern + ')', 'gi'))
  return <>{parts.map((s, n) => (n % 2 ? <mark key={n}>{s}</mark> : s))}</>
}

export default function Documents(p: Props) {
  const query = p.view === 'query'
  const kind = p.view === 'ent' || p.view === 'mine' ? p.view : 'law'
  const [q, setQ] = useState('')
  const [domain, setDomain] = useState('')
  const [state, setState] = useState('')
  const [uploads, setUploads] = useState(false)
  const [add, setAdd] = useState(false)
  const [selected, setSelected] = useState('')
  const clear = () => {
    setQ('')
    setDomain('')
    setState('')
    setUploads(false)
  }
  useEffect(() => {
    clear()
    setAdd(false)
    setSelected('')
  }, [p.view])
  const base = p.docs.filter((d) => d.kind === kind)
  const list = base.filter(
    (d) =>
      (!uploads || d.uploaded) &&
      (!domain || d.industry === domain) &&
      (!state || d.status === state) &&
      match(d, q),
  )
  const count = base.filter((d) => d.uploaded).length
  const hasFilters = q || domain || state || uploads
  const caption = query
    ? '在法规与标准中检索题名、编号和可读文本。点击出处核对版本与段落。'
    : kind === 'ent'
      ? company + ' 的制度、规程与现场记录。按行业查找，打开资料可查看关联业务。'
      : kind === 'law'
        ? '按行业管理法规与标准。上传后先核对版本，再作为业务依据。'
        : '个人整理的文件单独存放，不参与法规检索。'
  return (
    <section className="page axd-page">
      <header className="pagehead">
        <div>
          <h1>{query ? '法规检索' : catalogs[kind]}</h1>
          <p>{caption}</p>
        </div>
        {query ? (
          <div className="row">
            <button className="btn" onClick={() => p.go('law')}>
              <FolderOpen size={16} />管理法规
            </button>
            <button className="btn primary" onClick={() => p.go('assistant')}>
              <BookOpen size={16} />进入法规问答
            </button>
          </div>
        ) : (
          <button className="btn primary" onClick={() => setAdd(true)}>
            <FileUp size={17} />
            {kind === 'law' ? '上传法规' : '上传文件'}
          </button>
        )}
      </header>
      <section className="panel axd-library">
        <div className="axd-tools">
          <div className="axd-between">
            <div className="row axd-tabs">
              <button
                className={uploads ? '' : 'axd-on'}
                onClick={() => setUploads(false)}
                aria-pressed={!uploads}
              >
                全部{query ? '来源' : '文件'} <b>{base.length}</b>
              </button>
              <button
                className={uploads ? 'axd-on' : ''}
                onClick={() => setUploads(true)}
                aria-pressed={uploads}
              >
                {kind === 'law' ? '已上传法规' : '本机上传'} <b>{count}</b>
              </button>
            </div>
            <span className="muted">
              {base.filter((d) => !!d.body.trim()).length} 份有可查文本 ·{' '}
              {new Set(base.map((d) => d.industry)).size} 个行业分类
            </span>
          </div>
          <div className="axd-filters">
            <label className="axd-search">
              <Search size={17} />
              <input
                type="search"
                maxLength={120}
                value={q}
                aria-label="检索文件"
                placeholder={query ? '输入关键词，多个词用空格分开' : '搜索题名、编号或正文'}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <select value={domain} aria-label="行业分类" onChange={(e) => setDomain(e.target.value)}>
              <option value="">全部行业</option>
              {[...new Set(base.map((d) => d.industry))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select value={state} aria-label="资料状态" onChange={(e) => setState(e.target.value)}>
              <option value="">全部状态</option>
              {[...new Set(base.map((d) => d.status))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
          {query && (
            <div className="row axd-suggest">
              <span className="muted">试试</span>
              {['冲床', '联锁', '防护', ...base.slice(0, 1).map((d) => d.code)]
                .filter(Boolean)
                .map((x) => (
                  <button
                    key={x}
                    className="link"
                    onClick={() => {
                      clear()
                      setQ(x)
                    }}
                  >
                    {x}
                  </button>
                ))}
            </div>
          )}
        </div>
        {hasFilters && (
          <div className="axd-between axd-results">
            <span className="muted" aria-live="polite">
              匹配 {list.length} 份
            </span>
            <button className="link" onClick={clear}>
              清空筛选
            </button>
          </div>
        )}
        {!list.length ? (
          <div className="axd-empty">
            <FolderOpen size={32} />
            <h3>{hasFilters ? '未找到符合条件的文件' : '暂无文件'}</h3>
            <p className="muted">
              {uploads && !count
                ? '当前清单尚未上传文件。'
                : hasFilters
                  ? '试试更短的关键词，或清空筛选条件。'
                  : '上传第一份文件，开始整理。'}
            </p>
            {!query && (
              <button className="btn" onClick={() => setAdd(true)}>
                <FileUp size={15} />
                上传文件
              </button>
            )}
          </div>
        ) : query ? (
          <div className="axd-hits">
            {list.map((d) => {
              const line = citeLine(d, q)
              return (
                <button key={d.id} className="axd-hit" onClick={() => setSelected(d.id)}>
                  <Icon doc={d} />
                  <div className="axd-hitmain">
                    <div className="row">
                      <strong>
                        <Highlight text={d.name} q={q} />
                      </strong>
                      <span className={'tag ' + statusStyle(d.status)}>{d.status}</span>
                    </div>
                    <div className="muted">
                      {[d.code, d.version, d.industry, source(d)].filter(Boolean).join(' · ')}
                    </div>
                    <p>
                      <Highlight text={line.text} q={q} />
                    </p>
                    <div className="axd-locate">
                      {label(d)}
                      {line.num ? ' · 第 ' + line.num + ' 行' : ''}
                      <ArrowUpRight size={14} />
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="axd-list">
            <div className="axd-line axd-heading">
              <span>文件名称 / 编号</span>
              <span>行业</span>
              <span>版本 / 状态</span>
              <span>来源 / 录入日期</span>
              <span>可读情况</span>
              <span />
            </div>
            {list.map((d) => (
              <button className="axd-line axd-doc" key={d.id} onClick={() => p.openDoc(d.id)}>
                <div className="axd-title">
                  <Icon doc={d} />
                  <div>
                    <strong>
                      <Highlight text={d.name} q={q} />
                    </strong>
                    <span className="muted">{d.code || d.filename || d.id}</span>
                  </div>
                </div>
                <span>{d.industry}</span>
                <div className="axd-stack">
                  <span>{d.version || '版本未填'}</span>
                  <span className={'tag ' + statusStyle(d.status)}>{d.status}</span>
                </div>
                <div className="axd-stack">
                  <span>{source(d)}</span>
                  <span className="muted">{d.date}</span>
                </div>
                <span className="axd-readable">
                  {d.body.trim() ? <CheckCircle2 size={14} /> : <Paperclip size={14} />}
                  {label(d)}
                </span>
                <ChevronRight className="axd-chevron" size={16} />
              </button>
            ))}
          </div>
        )}
      </section>
      {add && <AddDocs p={p} kind={kind} close={() => setAdd(false)} />}
      {selected && query && (
        <DocDrawer {...p} id={selected} close={() => setSelected('')} fromQuery q={q} />
      )}
    </section>
  )
}

function Original({ d }: { d: Doc }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const name = d.filename || d.name
  const pdf = fileExt(name) === 'pdf'
  const image = imgType(name)
  useEffect(() => {
    let alive = true,
      blob = ''
    setUrl('')
    setFailed(false)
    readOriginal(d.id)
      .then((f) => {
        if (!alive) return
        if (!f) {
          setFailed(true)
          return
        }
        const mime = pdf
          ? 'application/pdf'
          : image
            ? 'image/' + fileExt(name).replace(/^jpg$/, 'jpeg')
            : textType(name)
              ? 'text/plain;charset=utf-8'
              : 'application/octet-stream'
        blob = URL.createObjectURL(f.slice(0, f.size, mime))
        setUrl(blob)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
      if (blob) URL.revokeObjectURL(blob)
    }
  }, [d.id, name, image, pdf])
  return (
    <div className="axd-original">
      <div className="row">
        <Paperclip size={16} />
        {name}
      </div>
      {failed ? (
        <span className="axd-warn">本浏览器未找到原件，请核对使用的浏览器或重新上传。</span>
      ) : url ? (
        <div className="row">
          {image && <img src={url} alt={name} />}
          {(pdf || image || textType(name)) && (
            <a className="btn small" href={url} target="_blank" rel="noopener noreferrer">
              打开原件 <ArrowUpRight size={14} />
            </a>
          )}
          <a className="btn small" href={url} download={name}>
            <Download size={14} />
            下载原件
          </a>
          {memory.has(d.id) && <p className="axd-warn">本地存储不可用，关闭页面后将丢失原件。</p>}
        </div>
      ) : (
        <p className="muted">正在读取原件…</p>
      )}
    </div>
  )
}

type DrawerProps = Props & { id: string; close: () => void; fromQuery?: boolean; q?: string }
export function DocDrawer(p: DrawerProps) {
  const d = p.docs.find((x) => x.id === p.id)
  const [verify, setVerify] = useState(false)
  const [code, setCode] = useState(d?.code || '')
  const [version, setVersion] = useState(d?.version || '')
  const [checked, setChecked] = useState(false)
  const target = useRef<HTMLDivElement>(null)
  const q = p.q || ''
  useEffect(() => {
    if (q) target.current?.scrollIntoView({ block: 'nearest' })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [p.id, q])
  if (!d)
    return (
      <div className="overlay">
        <div className="dialog">
          <p>未找到这份资料。</p>
          <div className="actions">
            <button className="btn" onClick={p.close}>
              关闭
            </button>
          </div>
        </div>
      </div>
    )
  const line = citeLine(d, q).num
  const H = p.mods.includes('H'),
    R = p.mods.includes('R')
  const fromQuery = p.fromQuery && p.view === 'query' && p.mods.includes('Q') && d.kind === 'law'
  const canDraft = fromQuery && canQuote(d)
  const hs = H ? p.hazards.filter((h) => h.docId === d.id) : []
  const rs = R ? p.risks.filter((r) => r.docId === d.id) : []
  const draft = (v: 'ledger' | 'risk') => {
    if (!canDraft || (v === 'ledger' ? !H || !p.createH : !R || !p.createR)) return
    p.close()
    p.go(v, 'new:' + d.id)
  }
  const approve = () => {
    if (
      !checked ||
      !code.trim() ||
      !version.trim() ||
      notFinal([version, d.name, d.filename].join(' ')) ||
      d.status !== '待核' ||
      !d.uploaded
    )
      return
    p.setDocs(
      p.docs.map((x) =>
        x.id === d.id ? { ...x, status: '现行', code: code.trim(), version: version.trim() } : x,
      ),
    )
    setVerify(false)
    p.toast('已记录本次人工核对')
  }
  return (
    <div
      className="overlay axd-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) p.close()
      }}
    >
      <aside className="drawer axd-drawer" role="dialog" aria-modal="true" aria-label="资料详情">
        <div className="axd-between">
          <div className="row">
            <Icon doc={d} />
            <b>{catalogs[d.kind]}</b>
            <span className={'tag ' + statusStyle(d.status)}>{d.status}</span>
          </div>
          <button className="btn small" aria-label="关闭详情" onClick={p.close}>
            <X size={17} />
          </button>
        </div>
        <h2>{d.name}</h2>
        <dl className="axd-meta">
          {[
            ['编号', d.code],
            ['版本', d.version],
            ['行业', d.industry],
            ['来源', source(d)],
            ['录入', d.date],
            ['内容', label(d)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v || '未填写'}</dd>
            </div>
          ))}
        </dl>
        {d.uploaded ? (
          <>
            {__WORKBENCH__ && d.kind==='ent' && !!p.mods.length && <div className="axd-note">
              <button className="btn small" onClick={()=>{
                p.close()
                window.dispatchEvent(new CustomEvent('ax-ask',{detail:{side:true,query:'',
                  selection:{id:d.id,version:d.version||'',filename:d.filename||d.name}}}))
              }}>本次问答使用</button>
              <span>在助手中确认版本与授权范围后才会读取，撤回不删除企业原件。</span>
            </div>}
            <Original key={d.id} d={d} />
          </>
        ) : (
          <p className="axd-note">
            <Info size={16} />
            预置内容仅用于演示，无真实原件，不可作为合规结论。
          </p>
        )}
        {d.body.trim() ? (
          <section className="axd-text">
            <h3>{label(d)}</h3>
            {manual(d) && <p className="muted">由上传人填写。下方行号对应摘录，请打开原件核对。</p>}
            <div className="axd-lines">
              {d.body.split(/\r?\n/).map((s, n) => (
                <div
                  key={n}
                  className={q && n + 1 === line ? 'axd-match' : ''}
                  ref={n + 1 === line ? target : null}
                >
                  <span>{n + 1}</span>
                  <p>
                    <Highlight text={s} q={q} />
                  </p>
                </div>
              ))}
            </div>
            {d.uploaded && d.body.length >= TEXT_LIMIT && (
              <p className="muted">仅展示前 2.4 万字符，完整内容请打开原件。</p>
            )}
          </section>
        ) : (
          <p className="axd-warn">暂无可检索正文，仅能按文件信息查找。请核对原件。</p>
        )}
        {d.uploaded && d.status === '待核' && !verify && (
          <button className="btn" onClick={() => setVerify(true)}>
            <ShieldCheck size={16} />
            核对编号与版本
          </button>
        )}
        {verify && d.status === '待核' && (
          <section className="axd-entry">
            <h3>人工核对</h3>
            <div className="cols2">
              <label className="field">
                编号
                <input value={code} maxLength={60} onChange={(e) => setCode(e.target.value)} />
              </label>
              <label className="field">
                版本
                <input value={version} maxLength={50} onChange={(e) => setVersion(e.target.value)} />
              </label>
            </div>
            {notFinal([version, d.name, d.filename].join(' ')) && (
              <p className="axd-warn">此版本标注为未定稿或非现行，请核对原件后再处理。</p>
            )}
            <label className="row">
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              我已核对原件，确认该版本现行且适用
            </label>
            <div className="actions">
              <button className="btn small" onClick={() => setVerify(false)}>
                取消
              </button>
              <button
                className="btn primary small"
                disabled={!checked || !code.trim() || !version.trim() || notFinal([version, d.name, d.filename].join(' '))}
                onClick={approve}
              >
                确认现行
              </button>
            </div>
          </section>
        )}
        {fromQuery && ((H && p.createH) || (R && p.createR)) && (
          <section className="axd-entry">
            <h3>引用到业务草稿</h3>
            {canDraft ? (
              <>
                <p className="muted">仅带入这份依据，现场事实需另行填写并确认。</p>
                <div className="row">
                  {H && p.createH && (
                    <button className="btn primary" onClick={() => draft('ledger')}>
                      新建隐患草稿
                    </button>
                  )}
                  {R && p.createR && (
                    <button className="btn" onClick={() => draft('risk')}>
                      新建风险草稿
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="muted">仅可引用适用于工贸或通用行业，且有可读正文、编号和版本的现行法规与标准。</p>
            )}
          </section>
        )}
        {hs.length + rs.length > 0 && (
          <section className="axd-related">
            <h3>关联业务</h3>
            {hs.map((h) => (
              <button
                key={h.id}
                className="link"
                onClick={() => {
                  p.close()
                  p.openHazard(h.id)
                }}
              >
                隐患 · {h.id}　{h.title}
              </button>
            ))}
            {rs.map((r) => (
              <button
                key={r.id}
                className="link"
                onClick={() => {
                  p.close()
                  p.openRisk(r.id)
                }}
              >
                风险 · {r.id}　{r.title}
              </button>
            ))}
          </section>
        )}
      </aside>
    </div>
  )
}
