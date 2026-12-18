import type { Risk, Hazard } from './model'
import { machines } from './model.ts'
import { risks as seed } from './data.ts'

// These descriptions belong to the seven original risk scenarios. A new
// record (even on the same machine) must not inherit another job's analysis.
export type Profile = {
  job:string; energy:string; top:string; trigger:string; safeguard:string; gap:string;
  harm:string; secondary:string; response:string; inquiry:string; law:string
}
const sample:Record<string,Profile> = {
  'R-001': {
    job:'冲压上料与取件', energy:'滑块运动与模具闭合区', top:'人员暴露于模具闭合区',
    trigger:'联锁指示与动作不符', safeguard:'防护联锁与点检', gap:'异常交接未闭环',
    harm:'手部挤压伤害', secondary:'处置人员二次受伤', response:'异常停机与人员撤离',
    inquiry:'同班次联锁动作复测、检修工单和复核签字', law:'冲压 防护 联锁'
  },
  'R-002': {
    job:'炉前熔炼', energy:'高温金属液', top:'高温金属液越出防护边界', trigger:'挡板状态偏离要求',
    safeguard:'炉前隔离核查',gap:'炉前作业条件变更',harm:'操作人员灼伤',secondary:'周边物料受热起火',
    response:'隔离警戒与疏散',inquiry:'当班炉前作业检查单与挡板状态记录', law:'熔炼 金属液'
  },
  'R-003': {
    job:'库区叉车过路口',energy:'车辆动能与视野盲区',top:'叉车与行人进入同一冲突区域',
    trigger:'交叉口视线受阻',safeguard:'人车分流与路线巡查',gap:'临时装卸占用通道',
    harm:'行人撞伤',secondary:'货物倾落伤人',response:'车辆停驶与现场警戒',
    inquiry:'交叉口巡查、通行路线与车辆点检记录',law:'叉车 通行'
  },
  'R-004': {
    job:'工件装夹与切削',energy:'旋转工件动能',top:'工件脱离夹具',
    trigger:'装夹状态异常',safeguard:'装夹与防护确认',gap:'工装调整后未复核',
    harm:'飞出物击伤人员',secondary:'设备周边人员受伤',response:'防护罩拦截',
    inquiry:'换装后装夹与防护门复核单',law:'机械 加工 防护'
  },
  'R-005': {
    job:'低压配电柜检修',energy:'电气能量',top:'人员暴露于带电部位',
    trigger:'隔离范围与票据不一致',safeguard:'检修审批及现场确认',gap:'检修边界变更',
    harm:'触电伤害',secondary:'电弧灼伤',response:'保护装置动作',
    inquiry:'对应回路的检修审批及现场核对记录',law:'电气 检修'
  },
  'R-006': {
    job:'货架区物料转运',energy:'高位物料重力势能',top:'货物离开稳定支撑面',
    trigger:'堆放不稳',safeguard:'货位与载荷复核',gap:'货位调整未确认',
    harm:'货物砸伤人员',secondary:'相邻货物连带坠落',response:'落物区域警戒',
    inquiry:'货位记录与载荷复核记录',law:'仓储 货架'
  },
  'R-007': {
    job:'板材转运',energy:'板材锋利边缘',top:'手部接触锐边',
    trigger:'转运工具不适配',safeguard:'转运工具核对',gap:'板材规格变更',
    harm:'手部划伤',secondary:'失手落料伤人',response:'防割防护用品',
    inquiry:'本周转运工具规格与使用记录',law:'板材 转运'
  },
}
export function same(a:Risk|Hazard,b:Risk|Hazard) {
  return a.area === b.area && a.device === b.device
}
export function profile(r?: Risk) {
  return r && seed.some(s=>s.id === r.id && same(s,r) && s.title === r.title) ? sample[r.id] : undefined
}
export const deviceId = (obj:Pick<Risk,'area'|'device'>) => {
  const index=machines.findIndex(([area,device])=>area===obj.area&&device===obj.device)
  return index<0 ? '' : 'JG-0'+(index+1)
}
export function related(r:Risk,h:Hazard) {
  return h.riskId===r.id && same(h,r) && h.status!=='已排除' &&
    (h.riskReview?h.riskReview.state==='confirmed':h.status!=='待核查')
}
export function relationHint(h:Hazard,risks:Risk[]){
  if(h.status==='已排除')return '核查已排除，不纳入风险关联分析。'
  const review=h.riskReview
  const candidate=risks.find(r=>r.id===review?.candidateId&&same(r,h))
  if(review?.state==='candidate'&&candidate)return '候选待确认 · '+candidate.id+' '+candidate.title+'。'+review.reason
  if(review?.state==='missing')return '无明确关联 · '+review.reason
  return '缺少适用的风险关联或分析，请核对设备、工序、现场事实和对应控制措施。'
}
export const riskTone = (level:Risk['level']) => ({重大:'red',较大:'orange',一般:'yellow',低:'blue',待评估:'grey'}[level])
export const proFocus = (tool:string,r?:Risk,h?:Hazard) => [tool,r?.id||'',h?.id||''].join('~')
export function ask(obj:Hazard|Risk,r?:Risk){
  const status='status' in obj ? obj.status+' · '+obj.desc : obj.level+' · '+obj.control+' · '+obj.check
  const context=['晋安精工 · 一厂',obj.area,obj.device,obj.id,obj.title,status,r && r.id!==obj.id ? r.id+' · '+r.title+' · '+r.control : ''].filter(Boolean).join(' / ')
  window.dispatchEvent(new CustomEvent('ax-ask',{detail:{side:true,context,query:'请结合'+obj.device+'的'+obj.id+'，区分已知事实与推测，列出需要补核的控制证据和复评建议。'}}))
}
