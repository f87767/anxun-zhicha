import type { Doc, Risk, Hazard, Flow, Log } from './model'
import { machines, today } from './model.ts'
export const docs: Doc[] = [
  [
    'D-001',
    'ent',
    '冲压设备点检与交接制度',
    'JD-07',
    'V3.0',
    '12-15',
    '工贸',
    '现行',
    '正式版 · 设备管理部\n3 号冲床点检表使用设备编号、班次、联锁检查结果、交接人四个字段。\n联锁异常记录应能回查本次工单与复测结果。',
  ],
  [
    'D-002',
    'ent',
    '一厂设备与区域台账',
    'SB-01',
    '2026.12',
    '12-13',
    '工贸',
    '现行',
    machines.map(([a, b], i) => 'JG-0' + (i + 1) + '  ' + a + '  ' + b).join('\n'),
  ],
  [
    'D-003',
    'ent',
    '冲压设备点检与交接制度',
    'JD-07',
    'V4.0',
    '12-16',
    '工贸',
    '草案',
    '征求意见，未发布。\n拟增加夜班交接确认栏，待评审。',
  ],
  [
    'D-004',
    'ent',
    '仓储区车辆运行记录',
    'CC-03',
    '12 月',
    '12-12',
    '工贸',
    '待核',
    '01 号叉车 · 本月 1 至 10 日记录可查。\n11 日之后的记录待补。',
  ],
  [
    'D-005',
    'ent',
    '配电设施巡检清单',
    'DQ-12',
    'V2.1',
    '11-30',
    '通用',
    '现行',
    '低压配电柜 · 编号与标识登记。',
  ],
  [
    'L-001',
    'law',
    '冲压作业安全与设备防护（演示）',
    'DEMO-JX-01',
    '2026 版',
    '12-14',
    '工贸',
    '现行',
    '虚构标准索引，仅演示定位。\n主题 2　冲床防护装置与联锁检查。\n主题 3　设备异常记录与跟踪。',
  ],
  [
    'L-002',
    'law',
    '场内车辆安全管理（演示）',
    'DEMO-YS-02',
    '2025 版',
    '12-10',
    '通用',
    '现行',
    '虚构法规索引，仅演示定位。\n主题 1　叉车作业与行人路线。\n主题 2　车辆点检记录。',
  ],
  [
    'L-003',
    'law',
    '井下运输设备检查（演示）',
    'DEMO-MK-03',
    '送审稿',
    '12-07',
    '煤矿',
    '待核验',
    '虚构标准索引，仅演示定位。\n主题 4　运输设备与防护装置。',
  ],
  [
    'L-004',
    'law',
    '特殊作业记录管理（演示）',
    'DEMO-HG-04',
    '2026 版',
    '11-20',
    '化工',
    '待核验',
    '虚构资料，仅演示定位。\n动火作业记录与作业票样式。',
  ],
  [
    'M-001',
    'mine',
    '冲压夜班交接摘录',
    'GR-12',
    '初稿',
    '12-18',
    '工贸',
    '个人',
    '夜班反映 3 号冲床联锁状态指示不稳定，待核对设备记录。',
  ],
].map(([id, kind, name, code, version, day, industry, status, body]) => ({
  id,
  kind: kind as Doc['kind'],
  name,
  code,
  version,
  date: '2026-' + day,
  industry,
  status,
  body,
}))
const people = ['刘凯', '程磊', '胡宁', '张敏', '冯军']
const material = ['D-001', 'D-002', 'D-004', 'D-002', 'D-005']
const riskSeeds: [number, string, Risk['level'], string, string, Risk['check']][] = [
  [0, '冲压作业中人员接触运动部件', '较大', '核对防护联锁点检结果与交接记录', '每班', '异常'],
  [1, '熔炼过程中高温介质飞溅', '较大', '核对炉前作业检查单与隔离措施记录', '每班', '待验证'],
  [2, '库区交叉口车辆与行人碰撞', '一般', '核对通行路线及交叉口巡查记录', '每日', '有效'],
  [3, '机加过程中工件飞出', '一般', '核对装夹与防护确认记录', '每班', '待复评'],
  [4, '电气检修中人员触电', '较大', '核对检修审批与现场确认记录', '每次作业', '有效'],
  [2, '货架区作业中物料坠落', '待评估', '', '', '待验证'],
  [0, '转运过程中板材边缘划伤', '低', '核对转运工具使用记录', '每周', '有效'],
]
export const risks: Risk[] = riskSeeds.map(([m, title, level, control, cycle, check], i) => {
  const [area, device] = machines[m],
    owner = people[m],
    version = level === '待评估' ? 0 : 1
  const logs = [{ date: '2026-10-01', action: '辨识登记', note: owner + ' · ' + title }]
  if (version)
    logs.push({
      date: '2026-10-02',
      action: '初评 V1',
      note: '王慧 · ' + level + '风险 · ' + control + ' · ' + cycle,
    })
  if (check !== '待验证')
    logs.push({
      date: today,
      action: '措施验证 · ' + check,
      note:
        owner +
        ' · ' +
        (check === '异常'
          ? '交接记录与联锁指示不一致，需专业复核。'
          : check === '待复评'
            ? '工装调整，需重新评价。'
            : '本次抽查的记录与设备相符。'),
    })
  return {
    id: 'R-00' + (i + 1),
    area,
    device,
    title,
    control,
    level,
    cycle,
    owner,
    check,
    version,
    docId: material[m],
    logs,
  }
})
type Seed = [string, number, string, string, Flow?, number?, string?]
const seeds: Seed[] = [
  ['10-02', 0, '防护联锁指示间歇异常', '机械设备'],
  ['10-05', 2, '叉车点检单缺交接签字', '安全管理'],
  ['10-08', 1, '炉前通道临时占用', '现场环境'],
  ['10-11', 3, '加工中心观察窗破损', '机械设备'],
  ['10-14', 0, '点检记录缺设备编号', '安全管理'],
  ['10-20', 4, '配电柜回路标签脱落', '电气安全'],
  ['10-27', 2, '通道地面标线磨损', '现场环境'],
  ['11-02', 3, '设备防护门把手松动', '机械设备'],
  ['11-06', 0, '防护联锁指示间歇异常', '机械设备', '已销号', 1],
  ['11-09', 2, '通道地面标线磨损', '现场环境', '已销号', 7],
  ['11-14', 4, '配电室巡查表漏签', '安全管理'],
  ['11-18', 1, '炉前挡板固定件松动', '机械设备'],
  ['11-22', 0, '设备交接记录漏填', '安全管理'],
  ['11-25', 3, '加工区料框占用通道', '现场环境'],
  ['11-27', 4, '柜门锁扣松动', '电气安全'],
  ['12-01', 2, '车辆检查记录漏填', '安全管理'],
  ['12-03', 0, '防护联锁指示间歇异常', '机械设备', '已销号', 9],
  ['12-05', 4, '配电柜回路标签脱落', '电气安全', '已销号', 6],
  ['12-07', 1, '炉前挡板固定件松动', '机械设备', '待整改', 12, '12-13'],
  ['12-09', 3, '作业区地面有油污', '现场环境', '待复查', 0, '12-19'],
  ['12-10', 2, '交叉口反光镜被遮挡', '现场环境', '待整改', 0, '12-16'],
  ['12-12', 0, '设备铭牌编号与台账不符', '安全管理', '已排除'],
  ['12-14', 0, '交接记录缺复测签字', '安全管理', '待复查', 0, '12-20'],
  ['12-16', 4, '柜前放置周转物料', '现场环境', '待整改', 0, '12-22'],
  ['12-17', 3, '防护门限位标识破损', '机械设备', '待派发'],
  ['12-18', 0, '3 号冲床防护联锁指示异常', '机械设备', '待核查'],
]
const hid = (i: number) => 'H-' + String(i).padStart(3, '0')
const offset = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10)
export const hazards: Hazard[] = seeds
  .map(([day, m, title, category, status = '已销号', old, d], index) => {
    const i = index + 1,
      [area, device] = machines[m],
      created = '2026-' + day,
      assigned = !['待核查', '待派发', '已排除'].includes(status)
    const desc =
      i === 26
        ? '夜班交接时指示反复变化，尚未核实联锁实际动作。请对照本次点检记录与历史检修单。'
        : device + '现场检查发现' + title + '，已登记现场情况。'
    const owner = assigned ? people[m] : '待分配',
      due = assigned ? (d ? '2026-' + d : offset(created, 6)) : ''
    const logs: Log[] = [{ date: created, action: '现场登记', note: '周毅 · ' + desc }]
    if (status === '已排除')
      logs.push({ date: created, action: '核查排除', note: '王慧 · 复核更新后的设备台账，编号一致。' })
    else if (status !== '待核查')
      logs.push({
        date: created,
        action: '确认隐患',
        note: '王慧 · 现场核对确认' + (old ? '，与 ' + hid(old) + ' 属同类复发。' : '。'),
      })
    if (assigned)
      logs.push({
        date: created,
        action: '派发整改',
        note: '周毅 · 责任人 ' + owner + ' · 期限 ' + due + ' · 复查人 王慧',
      })
    if (['待复查', '已销号'].includes(status))
      logs.push({
        date: offset(created, 1),
        action: '提交复查',
        note:
          owner +
          ' · ' +
          (i === 17
            ? '已更换指示组件并补充复测记录，原因待进一步核对。'
            : i === 20
              ? '已完成清理，附当班清洁记录。'
              : i === 23
                ? '已补充当班复测签字和交接记录。'
                : '已完成现场处理并提交工单 ' + hid(i) + '-A。'),
      })
    if (status === '已销号')
      logs.push({
        date: offset(created, 2),
        action: '复查销号',
        note: '王慧 · 现场复核与当次整改记录一致，确认销号。',
      })
    return {
      caseId: 'XC-' + String(i).padStart(3, '0'),
      id: hid(i),
      area,
      device,
      created,
      title,
      category,
      status,
      owner,
      due,
      reviewer: assigned ? '王慧' : undefined,
      docId: material[m],
      riskId: 'R-00' + (m + 1),
      desc,
      logs,
      recurId: old ? hid(old) : undefined,
    }
  })
  .reverse()
export const formal = (h: Hazard) => !['待核查', '已排除'].includes(h.status)
export const overdue = (h: Hazard) =>
  Boolean(h.due) && h.due < today && ['待整改', '待复查'].includes(h.status)
