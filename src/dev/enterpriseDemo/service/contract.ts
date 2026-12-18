// Domain types for the two read-only screens. These do not define wire endpoints.
export type Scope = 'temporary' | 'external_readonly'
export interface Access {
  controlAnalysis: boolean
  scope: Scope
  notice: string
  maxFiles: number
  maxFileBytes: number
  maxTaskBytes: number
  maxTaskFiles: number
  retain: string
}
export type ReadState = 'unread' | 'original_only' | 'partial' | 'text' | 'table' | 'empty' | 'failed' | 'over_limit'
export interface Item {
  file_id: string
  sha256?: string
  bytes: number
  revision: string
  name: string
  read_state: ReadState
  review_state: string
  flags: string[]
  duplicate_of: string | null
  evidence: string
  usable: boolean
  tables: { id: string; label: string }[]
  reason?: string
}
export interface Options {
  entities: string[]
  tables: string[]
  months: string[]
  dateFields: string[]
  specialties: string[]
  statuses: string[]
  platforms: string[]
  keys: string[][]
  columns: string[]
}
export interface Ref {
  task_id: string
  snapshot_id: string
}
export interface Snapshot extends Ref {
  controlAnalysis: boolean
  scope: Scope
  entity: string
  expires?: number
  confirmed?: string
  files: Item[]
  summary: { selected: number; readable: number; distinct_readable: number; distinct_contents: number; copies: number; empty: number; review_pending: number }
  suggestions: { action: string; basis: string[]; gap: string }[]
  options?: Options
}
export interface Source {
  anchor?: string
  before?: string
  after?: string
  label: string
  text: string
  table?: string
  next?: number
}
export type Filter = { field: string; operator: 'in'; values: string[] }
export interface Plan extends Ref {
  scope: 'external_readonly'
  entity: string
  tables: string[]
  months: string[]
  date_field: string
  distinct_by: string[]
  filters: Filter[]
  display_columns: string[]
  include_location: true
}
export interface Conditions {
  entity: string
  start: string
  end: string
  date: string
  specialty: string
  states: string[]
  platforms: string[]
  key: string[]
}
export interface Preview extends Ref {
  id: string
  fingerprint: string
  covered: string[]
  mappings: string[]
}
export interface Row {
  key: string
  file: string
  table: string
  index: number
  location: string
  month: string
  values: string[]
  added: boolean
}
export interface Receipt extends Ref {
  id: string
  months: { month: string; value: number | null; reason: string }[]
  rows: Row[]
  visible_total: number | null
  comparable: boolean
  message: string
}
export interface Batch {
  id: string
  entries: { file: File; index: number }[]
}
export class ServiceError extends Error {
  readonly retryable: boolean
  readonly invalidate: boolean
  constructor(message: string, retryable = false, invalidate = false) {
    super(message)
    this.retryable = retryable
    this.invalidate = invalidate
  }
}

export function batches(files: File[], caps: Access, existing: Item[], id = () => crypto.randomUUID()) {
  const queue: Batch[] = []
  const status: string[] = []
  let bytes = existing.reduce((total,f)=>total+(f.read_state==='over_limit'?0:f.bytes),0), accepted = 0
  files.forEach((file, index) => {
    if (file.size > caps.maxFileBytes) {
      status.push('超出服务大小限制，未提交')
      return
    }
    if (bytes + file.size > caps.maxTaskBytes) {
      status.push('超出任务总大小限制，未提交')
      return
    }
    if (accepted + existing.length >= caps.maxTaskFiles) {
      status.push('任务件数已达上限，未提交')
      return
    }
    let batch = queue[queue.length - 1]
    if (!batch || batch.entries.length >= caps.maxFiles) {
      batch = { id: id(), entries: [] }
      queue.push(batch)
    }
    // Zero-byte files are evidence too. No content filtering or browser-side merging.
    batch.entries.push({ file, index })
    status.push('等待提交')
    accepted++
    bytes += file.size
  })
  return { queue, status }
}

export function makePlan(s: Snapshot, c: Conditions): { errors: string[]; plan?: Plan } {
  const o = s.options
  if (s.scope !== 'external_readonly' || !o || !o.tables.length)
    return { errors: ['当前授权范围内没有可核对的数据表'] }
  const errors: string[] = []
  const match = (field: string, value: string, choices: string[]) => {
    if (!value || !choices.includes(value)) errors.push(field + '未匹配' + (value ? '「' + value + '」' : '') + '，请核对可选值')
  }
  match('主体', c.entity, o.entities)
  match('日期字段', c.date, o.dateFields)
  match('检查专业', c.specialty, o.specialties)
  if (!c.states.length) errors.push('请选择状态')
  c.states.forEach(v => match('状态', v, o.statuses))
  c.platforms.forEach(v => match('来源平台', v, o.platforms))
  if (!c.key.length || !o.keys.some(k => JSON.stringify(k) === JSON.stringify(c.key))) errors.push('去重字段未匹配')
  // Observed months are suggestions, not coverage. The requested interval may
  // include months without a visible row. Only the server can prove a zero.
  const months: string[] = []
  const serial = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5))
  if (![c.start,c.end].every(m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) ||
      c.start > c.end || serial(c.end) - serial(c.start) >= 36) errors.push('请选择连续的 1 至 36 个整月')
  else for (let i = serial(c.start) - 1; i < serial(c.end); i++)
    months.push(String(Math.floor(i / 12)).padStart(4,'0') + '-' + String(i % 12 + 1).padStart(2, '0'))
  if (errors.length) return { errors }
  const filters: Filter[] = [
    { field: '检查专业', operator: 'in', values: [c.specialty] },
    { field: '状态', operator: 'in', values: c.states },
  ]
  if (c.platforms.length) filters.push({ field: '来源平台', operator: 'in', values: c.platforms })
  return { errors, plan: {
    task_id: s.task_id, snapshot_id: s.snapshot_id, scope: s.scope, entity: c.entity,
    tables: o.tables, months, date_field: c.date, distinct_by: c.key, filters,
    display_columns: o.columns.filter(v => v !== '原文位置'), include_location: true,
  } }
}

export function validateReceipt(s: Snapshot, plan: Plan, r: Receipt) {
  const ids = new Set(s.files.map(f => f.file_id))
  const invalid = () => { throw new ServiceError('回执与当前快照、覆盖说明或明细不一致，请重新核对。') }
  if (s.task_id !== r.task_id || s.snapshot_id !== r.snapshot_id || plan.task_id !== r.task_id ||
      plan.snapshot_id !== r.snapshot_id ||
      (r.visible_total === null ? r.months.some(m=>m.value !== null) || r.rows.length > 0
        : !Number.isSafeInteger(r.visible_total) || r.visible_total < 0 || r.months.every(m=>m.value===null) || r.rows.length !== r.visible_total) ||
      new Set(r.rows.map(row => row.key)).size !== r.rows.length ||
      r.months.length !== plan.months.length) invalid()
  for (const row of r.rows) {
    if (!row.key || !ids.has(row.file) || !row.location || !plan.months.includes(row.month) ||
        !Number.isSafeInteger(row.index) || row.index<0 || !row.values[0]?.startsWith(row.month+'-') ||
        (!r.comparable && row.added)) invalid()
  }
  plan.months.forEach((m, i) => {
    const row = r.months[i]
    const count = r.rows.filter(v => v.month === m).length
    if (m !== row.month || (row.value === null ? (!row.reason || count > 0) :
        (row.value !== count || (row.value === 0 && !row.reason)))) invalid()
  })
  return r
}
