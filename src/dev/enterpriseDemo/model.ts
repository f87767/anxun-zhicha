export type Mod = 'H' | 'R' | 'Q'
export type View =
  | 'inventory'
  | 'pro' | 'identify' | 'stats' | 'directory' | 'drafts' | 'organization'
  | 'home'
  | 'ent'
  | 'law'
  | 'mine'
  | 'objects'
  | 'systems'
  | 'config'
  | 'plan'
  | 'ledger'
  | 'assign'
  | 'fix'
  | 'verify'
  | 'analysis'
  | 'risk'
  | 'rate'
  | 'control'
  | 'recheck'
  | 'query'
  | 'assistant'
export type Flow = '待核查' | '待派发' | '待整改' | '待复查' | '已销号' | '已排除'
export type Log = { date: string; action: string; note: string; attachmentId?: string; basisId?: string; fixPhotoId?: string }
export type Hazard = {
  id: string
  title: string
  area: string
  device: string
  owner: string
  category: string
  created: string
  due: string
  status: Flow
  reviewer?: string
  docId?: string
  riskId?: string
  riskReview?: {state:'confirmed'|'candidate'|'missing'|'excluded';reason:string;candidateId?:string;manual?:boolean}
  desc: string
  logs: Log[]
  caseId?: string
  recurId?: string
  photoId?: string
}
export type Risk = {
  id: string
  title: string
  area: string
  device: string
  owner: string
  level: '待评估' | '低' | '一般' | '较大' | '重大'
  control: string
  cycle: string
  check: '待验证' | '有效' | '异常' | '待复评'
  logs: Log[]
  docId?: string
  version: number
}
export type Doc = {
  id: string
  kind: 'ent' | 'law' | 'mine'
  name: string
  code: string
  version: string
  date: string
  industry: string
  status: string
  body: string
  filename?: string
  uploaded?: boolean
}
export interface Props {
  view: View
  focus: string
  mods: Mod[]
  createH: boolean
  createR: boolean
  go: (v: View, id?: string) => void
  toast: (s: string) => void
  hazards: Hazard[]
  setHazards: (xs: Hazard[]) => void
  risks: Risk[]
  setRisks: (xs: Risk[]) => void
  docs: Doc[]
  setDocs: (xs: Doc[]) => void
  openDoc: (id: string) => void
  openHazard: (id: string) => void
  openRisk: (id: string) => void
}
export const today = '2026-12-18'
export const company = '晋安精工 · 一厂'
export const machines = [
  ['冲压车间', '3 号冲床'],
  ['熔铸车间', '2 号熔炼炉'],
  ['仓储物流区', '01 号叉车'],
  ['机加车间', '5 号加工中心'],
  ['公用工程区', '低压配电柜'],
]
