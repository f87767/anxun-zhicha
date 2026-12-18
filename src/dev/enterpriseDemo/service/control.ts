import { ServiceError, type Item, type Snapshot, type Source } from './contract.ts'

export type Decision = 'accepted' | 'rejected'
const states = ['no_matching_record','reported_pending_review','reported','conflict','adverse','missing_result','unknown'] as const
export type TestState = typeof states[number]
export interface TestRecord {
  citation: string
  control: string
  scope: 'current' | 'historical' | 'unverified' | 'superseded'
  result: string
  review: string
  note: string
  outcome: 'positive' | 'negative' | 'unknown'
}
export interface Citation {
  id: string
  role: string
  name: string
  file_id: string
  revision: string
  sha256: string
  location: string
  excerpt: string
  table_id?: string
  index?: number
  line?: number
}
export interface Candidate {
  id: string
  control: string
  reason: string
  effect: string
  basis: 'inferred' | 'documented' | 'suggestion' | 'verification'
  current_test?: TestState
  document_status?: 'official' | 'draft' | 'unknown'
  state: 'pending' | 'review' | Decision
  evidence: string[]
}
export interface ControlReport {
  status: 'ready' | 'clarify' | 'unavailable' | 'insufficient'
  question: string
  summary: string
  owner: string
  site: string
  code: string
  machine: string
  mode: string
  observation: string
  event: string
  consequence: string
  next: string
  document_status: 'official' | 'draft' | 'unknown'
  current_test: TestState
  tests?: TestRecord[]
  effectiveness: 'unconfirmed'
  risk_basis: 'inferred' | 'unknown'
  citations: Citation[]
  candidates: Candidate[]
  limitations: string[]
  model_requests: number
  method: string
}

export function enabledProducts(modules: readonly string[]) {
  return ['H','R'].filter(product => modules.includes(product))
}

function verify(ok: unknown): asserts ok {
  if (!ok) throw new ServiceError('核对结果或原文与当前授权资料不一致，已停止展示。请按授权刷新。')
}
function nonempty(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim()
}

export function boundFile(s: Snapshot, cite: Citation): Item {
  const file = s.files.find(f => f.file_id === cite.file_id)
  verify(file && file.name === cite.name && file.revision === cite.revision &&
    nonempty(cite.sha256) && /^[0-9a-f]{64}$/.test(cite.sha256) && file.sha256 === cite.sha256)
  if (cite.table_id) {
    verify(file.tables.some(t => t.id === cite.table_id) &&
      Number.isSafeInteger(cite.index) && cite.index! >= 0)
  }
  return file
}

// Do not infer a link from similar names, the position in the report or the
// result text. Even a current test needs an explicit link on this candidate.
export function linkedTests(c: Candidate, tests: TestRecord[]) {
  return tests.filter(t => t.scope === 'current' && c.control === t.control && c.evidence.includes(t.citation))
}

function verifyTests(r: ControlReport, requireBinding: boolean) {
  if (r.tests === undefined && !requireBinding) return
  verify(r.tests === undefined || Array.isArray(r.tests))
  const tests = r.tests ?? []
  const sources = new Map(r.citations.map(ref => [ref.id,ref]))
  for (const t of tests) {
    verify(t && nonempty(t.citation) && typeof t.control === 'string' &&
      ['current','historical','unverified','superseded'].includes(t.scope) &&
      nonempty(t.result) && typeof t.review === 'string' && typeof t.note === 'string' &&
      ['positive','negative','unknown'].includes(t.outcome))
    const ref = sources.get(t.citation)
    verify(ref && (t.scope === 'current' ? ref.role === 'new' && nonempty(t.control) : ref.role === 'clue'))
  }
  for (const c of r.candidates) {
    const bound = linkedTests(c,tests)
    for (const id of c.evidence) {
      const role = sources.get(id)?.role
      verify(role !== 'clue')
      if (role === 'new') verify(bound.some(t => t.citation === id))
    }
    if (c.current_test === 'conflict') verify(bound.length >= 2)
    if (c.current_test === 'adverse') verify(bound.some(t => t.outcome === 'negative'))
  }
  if (r.current_test === 'conflict') verify(r.candidates.some(c => linkedTests(c,tests).length >= 2))
  if (r.current_test === 'adverse') verify(tests.some(t => t.scope === 'current' && t.outcome === 'negative'))
}

// A report has no authority of its own. Check every source against this exact
// inventory, including after the lab recomputes a result without another model call.
export function checkedReport(s: Snapshot, data: Record<string,unknown>, requireBinding=false): ControlReport | null {
  verify(s.scope === 'temporary' && s.controlAnalysis && data.task_id === s.task_id &&
    data.snapshot_id === s.snapshot_id && Number.isSafeInteger(data.model_requests) &&
    Number(data.model_requests) >= 0)
  if (data.analysis === null) return null
  const r = data.analysis as ControlReport
  verify(r && ['ready','clarify','unavailable','insufficient'].includes(r.status) &&
    nonempty(r.summary) && nonempty(r.question) && r.effectiveness === 'unconfirmed' &&
    ['official','draft','unknown'].includes(r.document_status) &&
    ['inferred','unknown'].includes(r.risk_basis) &&
    [r.owner,r.site,r.code,r.machine,r.mode,r.observation,r.event,r.consequence,r.next,
      r.method].every(v => typeof v === 'string') && states.includes(r.current_test) &&
    Number.isSafeInteger(r.model_requests) && r.model_requests >= 0 &&
    Array.isArray(r.citations) && Array.isArray(r.candidates) && Array.isArray(r.limitations) &&
    r.limitations.every(nonempty))
  const ids = new Set<string>()
  for (const cite of r.citations) {
    verify(cite && nonempty(cite.id) && !ids.has(cite.id) && nonempty(cite.role) &&
      nonempty(cite.location) && nonempty(cite.excerpt))
    boundFile(s,cite)
    ids.add(cite.id)
  }
  if (r.status !== 'ready') verify(!r.candidates.length)
  else verify(nonempty(r.owner) && !!r.citations.length)
  if (r.document_status === 'official') verify(r.citations.some(c => c.role === 'rule'))
  const candidates = new Set<string>()
  for (const c of r.candidates) {
    verify(c && nonempty(c.id) && !candidates.has(c.id) && nonempty(c.control) &&
      nonempty(c.reason) && typeof c.effect === 'string' &&
      ['documented','inferred','suggestion','verification'].includes(c.basis) &&
      (c.current_test === undefined || states.includes(c.current_test)) &&
      (c.document_status === undefined || ['official','draft','unknown'].includes(c.document_status)) &&
      ['pending','review','accepted','rejected'].includes(c.state) &&
      Array.isArray(c.evidence) && c.evidence.length && c.evidence.every(id => ids.has(id)))
    if (c.basis === 'documented' || (c.basis === 'inferred' && c.document_status === 'official')) {
      verify(r.citations.some(ref => ref.role === 'rule' && c.evidence.includes(ref.id)))
    }
    candidates.add(c.id)
  }
  verifyTests(r,requireBinding)
  return r
}

// The drawer displays the authorized file response, never the excerpt on its own.
export function anchorSource(cite: Citation, file: Record<string, unknown>): Source {
  verify(cite.file_id === file.file_id && cite.revision === file.revision &&
    cite.name === file.name && cite.sha256 === file.sha256)
  if (cite.table_id) {
    verify(file.table_id === cite.table_id && Array.isArray(file.rows) && nonempty(file.locator))
    const row = file.rows.find(r => r.index === cite.index)
    const suffix = cite.location.slice(file.locator.length)
    verify(row && cite.location.startsWith(file.locator) &&
      (suffix === '[' + row.index + ']' || suffix === '!' + row.index))
    let fields
    try { fields = JSON.parse(cite.excerpt) } catch { verify(false) }
    verify(JSON.stringify(fields) === JSON.stringify(row.values))
    return { label: cite.location, anchor: JSON.stringify(row.values,null,2), text: '' }
  }
  verify(Array.isArray(file.parts))
  const matches = file.parts.filter(p => p.location === cite.location &&
    nonempty(p.text) && p.text.includes(cite.excerpt))
  verify(matches.length === 1)
  const i = file.parts.indexOf(matches[0])
  const neighbor = (j: number) => {
    const p = (file.parts as Record<string,unknown>[])[j]
    return p && nonempty(p.text) && nonempty(p.location) ? p.location + '　' + p.text : undefined
  }
  return { label: cite.location, anchor: matches[0].text, before: neighbor(i-1), after: neighbor(i+1), text: '' }
}
