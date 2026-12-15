import type {
  KnowledgeDetailRequest,
  KnowledgeDetailResponse,
  KnowledgeSearchCandidate,
  KnowledgeSearchRequest,
  KnowledgeSearchResponse,
  RuntimeServiceMode,
} from '../types';

export interface KnowledgeServiceConfig {
  mode: RuntimeServiceMode;
  apiBase?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const CURRENT_MOCK_SNAPSHOT = 'snap-2026-12-12-v2';

const KNOWLEDGE_DB: KnowledgeDetailResponse[] = [
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/law-safe-42-2',
    code: 'LAW-SAFE-042-2',
    title: '《中华人民共和国安全生产法》第四十二条第二款（出口与疏散通道畅通）',
    kind: 'legal_requirement',
    industry: 'industrial',
    industryLabel: '工贸 / 通用场所',
    authority: '全国人民代表大会常务委员会 · 《中华人民共和国安全生产法》（2021年修正）',
    effectiveFrom: '2021-09-01',
    versionLabel: '2021年修正 · 现行有效',
    applicableScope: '各类生产经营场所及员工宿舍的安全出口与疏散通道管理',
    originalLocation: '第二章 生产经营单位的安全生产保障 · 第四十二条第二款',
    originalText:
      '生产经营场所和员工宿舍应当设有符合紧急疏散要求、标志明显、保持畅通的出口、疏散通道。禁止占用、锁闭、封堵生产经营场所或者员工宿舍的出口、疏散通道。',
    majorCriterionSummary:
      '注意：纸箱占用安全出口违反《安全生产法》第四十二条第二款，但不应直接套用《工贸企业重大事故隐患判定标准》第十一条（该条仅适用于存在粉尘爆炸危险的工贸企业）。是否构成重大事故隐患，须结合场所类型与对应行业现行重大判定标准及现场事实单独核对。',
    inspectionMethods: [
      '实地走到车间及仓库每一处安全出口门前，核查疏散路径是否存在货物、纸箱或托盘占用。',
      '手动测试推闩或门锁，排查是否存在“外看畅通、门外锁闭”情况。',
      '同步核对安全出口标志灯、应急照明灯通电状态及地面警示标线净空。',
    ],
    pitfalls: [
      '严禁将《工贸企业重大事故隐患判定标准》第十一条（粉尘涉爆条款）直接用于普通机加工车间的纸箱堵门判重。',
      '仅凭远景照片难以确认门扇是否上锁或开启受阻，需现场推门验证并补充记录。',
    ],
    illustrativeCases: [
      {
        title: '【教学说明示例】机加工车间东侧疏散通道临时堆放包装箱整改',
        note: '重点说明：现场核实有效通道净宽不足且占用疏散门前区域后，按《安全生产法》第四十二条第二款下达内部整改要求；同时核对是否触发其他行业专项重大判定情形，避免误套条款。',
        disclaimer: '教学说明示例，非真实执法记录，亦不作为当前企业证据。',
      },
    ],
    rectificationGuidance: '立即清理疏散通道及安全出口前堆放物，划定禁堆黄线并明确班组日常巡检责任。',
    recheckGuidance: '现场复查须同角度拍摄清理后的疏散门全景，并人工确认推闩开启顺畅、应急指示正常。',
    sourceUrl: 'https://jtyst.jl.gov.cn/zw_133208/zcfg/flfg/202211/t20221108_8622967.html',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/rule-ind-10-11',
    code: 'RULE-IND-10-11',
    title: '《工贸企业重大事故隐患判定标准》（应急管理部令第10号）第十一条（粉尘爆炸危险场所）',
    kind: 'major_criterion',
    industry: 'industrial',
    industryLabel: '工贸行业 · 粉尘涉爆',
    authority: '应急管理部令第10号（2023年4月发布，2023年5月15日起施行）',
    effectiveFrom: '2023-05-15',
    versionLabel: '应急管理部令第10号 · 现行有效',
    applicableScope: '存在粉尘爆炸危险的工贸企业（如铝镁金属抛光打磨、木粉尘、粮食粉尘等场所）',
    originalLocation: '《工贸企业重大事故隐患判定标准》第十一条',
    originalText:
      '存在粉尘爆炸危险的工贸企业有下列情形之一的，应当判定为重大事故隐患：包括粉尘爆炸危险场所设置在非框架结构的多层建（构）筑物内、不同类别可燃性粉尘共用一套除尘系统、干式除尘系统未采取泄爆/惰化/抑爆等控爆措施、铝镁等金属粉尘除尘系统采用正压吹送粉尘、未落实粉尘清理制度造成作业现场积尘严重等情形。',
    majorCriterionSummary:
      '本条仅适用于“存在粉尘爆炸危险的工贸企业”，核查时必须先确认粉尘种类是否属于可燃爆粉尘，再逐项比对第十一条所列具体情形。',
    inspectionMethods: [
      '先查建筑结构与区域布局：确认抛光打磨区是否位于合规建筑结构内，与员工宿舍、会议室等是否保持安全距离。',
      '查除尘系统设计：核对是否采用合规防爆除尘方式、是否存在不同类别可燃粉尘或与易燃气体共用除尘系统、干式除尘是否具备控爆与锁气卸灰措施。',
      '查现场积尘与清扫落实：检查抛光工位地面、设备顶部、电缆桥架及除尘管道周边积尘情况，核查是否违规使用压缩空气吹扫。',
      '查必备台账资料：粉尘防爆安全管理制度、涉爆粉尘辨识清单、除尘系统设计及验收资料、每日班后粉尘清扫记录、防爆电气检测报告与检维修审批单。',
    ],
    pitfalls: [
      '不可将本条泛化套用到非粉尘涉爆企业（例如普通机械加工车间的纸箱堵通道）。',
      '不能只看地面是否干净，需同步检查高处横梁、配电箱顶和除尘风管积尘。',
      '检查资料时需核对清扫记录与现场实际积尘是否矛盾，防止纸面造假。',
    ],
    illustrativeCases: [
      {
        title: '【教学说明示例】金属抛光车间干式除尘与积尘清扫专项核查',
        note: '先确认铝合金打磨粉尘涉爆属性，再分别核对除尘系统控爆装置、锁气卸灰与班后清扫记录，区分“缺资料待核”与“现场积尘严重”。',
        disclaimer: '教学说明示例，非真实事故或处罚记录，不作为当前企业证据。',
      },
    ],
    rectificationGuidance: '建立并严格执行防爆吸尘清扫制度，完善除尘系统控爆、监测报警与防爆电气改造，形成台账闭环。',
    recheckGuidance: '须结合现场积尘实拍照片与防爆清扫记录、除尘系统检测验收凭证共同复核。',
    sourceUrl: 'https://www.mem.gov.cn/gk/zfxxgkpt/fdzdgknr/gz11/202305/t20230523_451578.shtml',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/law-fire-16-1',
    code: 'LAW-FIRE-016-1',
    title: '《中华人民共和国消防法》第十六条第一款第二项（消防设施器材完好有效）',
    kind: 'legal_requirement',
    industry: 'venue_special',
    industryLabel: '九小与人员密集场所 / 通用消防',
    authority: '全国人民代表大会常务委员会 · 《中华人民共和国消防法》（2021年修正）',
    effectiveFrom: '2021-04-29',
    versionLabel: '2021年修正 · 现行有效',
    applicableScope: '机关、团体、企业、事业等单位的消防设施与器材配置、维护管理',
    originalLocation: '第二章 火灾预防 · 第十六条第一款第二项',
    originalText:
      '机关、团体、企业、事业等单位应当履行下列消防安全职责：（二）按照国家标准、行业标准配置消防设施、器材，设置消防安全标志，并定期组织检验、维修，确保完好有效。',
    inspectionMethods: [
      '确认灭火器摆放点前方无货物遮挡，取用通道畅通且有明显标志。',
      '近距离查看压力表指针是否处于绿色正常区间（红区欠压、黄区超压）。',
      '核查筒体出厂年限、保险销铅封、喷管完整性及月度点检卡。',
    ],
    pitfalls: [
      '严禁仅凭远景全景照片断定“灭火器压力不足”，压力状态必须以近景压力表读数或现场实测为依据。',
      '若现场被货物遮挡而尚未看清压力表，应先记录“遮挡可见事实”，将“是否失效/欠压”列为待补证条件。',
    ],
    illustrativeCases: [
      {
        title: '【教学说明示例】灭火器被遮挡但现场补证压力正常后的分项处置',
        note: '先就“遮挡”立项或即时移走核实，补拍压力表近景确认指针处于绿区且在有效期内，即可排除“压力不足”推测。',
        disclaimer: '教学说明示例，仅供参考，不作为当前企业证据。',
      },
    ],
    rectificationGuidance: '移开遮挡物并划定消防器材保护区；经近景核实确属欠压或超期时，更换或充装合格器材。',
    recheckGuidance: '需提供移走遮挡物后的点位全景图及压力表绿区/点检卡近景图。',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/rule-coal-21-04',
    code: 'RULE-COAL-21-04',
    title: '《煤矿重大事故隐患判定标准》（应急管理部令第21号）第四条第一项（超能力生产）',
    kind: 'major_criterion',
    industry: 'coal',
    industryLabel: '煤矿安全（2026新版）',
    authority: '应急管理部令第21号（2026年5月发布，自2026年7月1日起施行）',
    effectiveFrom: '2026-07-01',
    versionLabel: '应急管理部令第21号 · 2026-07-01起施行',
    applicableScope: '2026年7月1日及以后期间的煤矿超能力生产核查；其中“季度超30%”子条件仅适用于井工煤矿',
    originalLocation: '第四条“超能力、超强度或者超定员组织生产”重大事故隐患 · 第一项',
    originalText:
      '煤矿全年原煤产量超过核定（设计）生产能力幅度在 10% 以上（即超过核定或设计生产能力的 110%），或者井工煤矿季度原煤产量超过核定（设计）生产能力的 30% 的。根据国家矿山安全监察局 2026年8月27日公开答复，“季度”按连续三个自然月核算。',
    majorCriterionSummary:
      '2026年7月1日起施行新版：全年 > 核定产能 × 110%，或井工煤矿连续三个自然月合计 > 核定产能 × 30%（注意：露天煤矿不适用井工季度 30% 条件；缺月不得按零处理，亦不得仅凭单月超 10% 直接判定）。',
    inspectionMethods: [
      '核实核定（设计）年生产能力批复文件，确认核查窗口内产能未发生变更。',
      '核实连续三个自然月（如 2026年8—10月）的真实自产原煤产量，严格剔除外购煤与调入煤。',
      '三个自然月数据完整后方进行合计与 30% 阈值比较（严格“超过”不含等于）；任一月份缺失时必须补齐，不得按零推算。',
      '核查结果仅对应所核窗口与该项条件，不得据此推导全年合规。',
    ],
    pitfalls: [
      '严禁把 2020 年旧版第4号令的“单月超过 10%”混写入 2026年7月1日后的第21号令判定中。',
      '露天煤矿不可沿用“井工煤矿季度超过 30%”条件。',
      '历史产量超限事实只能通过原始计量凭证、调度台账和产能治理材料复核，不能用一张“整改后照片”抹去。',
    ],
    illustrativeCases: [
      {
        title: '【教学说明示例】虚构清河井工煤矿 2026年8—10月 连续三月边界核查',
        note: '核定年产能 300 万吨时，30% 阈值为 90.0 万吨：8月28 + 9月31.2 + 10月30.8 = 90.0（未超过）；10月31.0 则合计 90.2（超过 0.2 万吨，建议专业复核）。',
        disclaimer: '虚构数值推演示例，仅用于规则边界演示，非真实煤矿案例。',
      },
    ],
    rectificationGuidance: '经专业复核确认存在超能力组织生产时，按核定能力重排采掘接续计划、停止超能力作业并完善计量监测治理材料。',
    recheckGuidance: '须按原始调度日报、地磅/皮带秤计量记录、产能计划调整文件及治理验收材料复核，不得以单张现场照片代替。',
    sourceUrl: 'https://www.mem.gov.cn/gk/zfxxgkpt/fdzdgknr/202605/t20260528_605335.shtml',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/rule-coal-04-04',
    code: 'RULE-COAL-04-04',
    title: '《煤矿重大事故隐患判定标准》（应急管理部令第4号，2020历史版）第四条第一项',
    kind: 'major_criterion',
    industry: 'coal',
    industryLabel: '煤矿安全（2021—2026.06历史版）',
    authority: '应急管理部令第4号（2020年12月发布，2021年1月1日施行；2026年7月1日起由第21号令替代）',
    effectiveFrom: '2021-01-01',
    effectiveUntil: '2026-06-30',
    versionLabel: '应急管理部令第4号 · 历史适用版本（2026-06-30前）',
    applicableScope: '仅用于追溯核查 2021年1月1日至 2026年6月30日期间的煤矿历史产量数据',
    originalLocation: '第四条第一项（历史旧版）',
    originalText:
      '煤矿全年原煤产量超过核定（设计）生产能力幅度在 10% 以上，或者月原煤产量大于核定（设计）生产能力的 10% 的。（注：2026年7月1日起施行的新版第21号令已调整为井工煤矿季度超30%，核查不同期间须严格区分版本。）',
    majorCriterionSummary:
      '仅适用 2026年7月1日之前的历史期间（单月 > 10%）；查询 2026年7月1日及以后的窗口时必须切换至第21号令。',
    inspectionMethods: [
      '先核对被查产量所属自然月是否早于 2026年7月1日。',
      '若属 2025 年等历史期间，按旧版单月 10% 与全年 110% 口径核对并注明适用历史版本。',
    ],
    pitfalls: [
      '严禁将旧版单月 10% 条件带入 2026年7月1日后的煤矿核查。',
    ],
    illustrativeCases: [],
    rectificationGuidance: '历史期间核查发现口径异常时，应调取当年原始生产统计报表与审计材料复核。',
    recheckGuidance: '按原始历史生产台账与整改归档凭证复核。',
    sourceUrl: 'https://www.mem.gov.cn/gk/zfxxgkpt/fdzdgknr/202012/t20201207_374384.shtml',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/rule-coal-21-vent',
    code: 'RULE-COAL-21-VENT',
    title: '《煤矿重大事故隐患判定标准》（应急管理部令第21号）通风与机电供电安全要求（条文要点）',
    kind: 'major_criterion',
    industry: 'coal',
    industryLabel: '煤矿安全 · 井工通风与机电',
    authority: '应急管理部令第21号（2026-07-01起施行）· 结合《煤矿安全规程》核对',
    effectiveFrom: '2026-07-01',
    versionLabel: '应急管理部令第21号 · 2026-07-01起施行',
    applicableScope: '井工煤矿采掘工作面局部通风、双风机双电源自动切换及风电/瓦斯电闭锁核查',
    originalLocation: '通风系统与瓦斯防治重大事故隐患相关条款（需核对正式文本具体条款号）',
    originalText:
      '井工煤矿高瓦斯、煤与瓦斯突出矿井及掘进工作面局部通风机须按规程实现双风机、双电源并能自动切换，风电闭锁和瓦斯电闭锁功能须完好可靠；停送电检修期间不得因倒闸操作造成局部通风中断或瓦斯超限作业。',
    majorCriterionSummary:
      '本条用于采区检修与局部通风保障核对；判定是否构成重大事故隐患须结合矿井瓦斯等级、实际供电回路图及现场倒台试验记录，不可仅凭单张检修票直接定性。',
    inspectionMethods: [
      '核对采区供电系统图，确认检修开关停电范围未波及主/备局部通风机供电回路。',
      '查看双风机双电源自动切换试验台账与最新实测记录。',
      '核对风电闭锁与瓦斯电闭锁联动记录，落实停电—验电—放电—挂接地线—挂牌程序。',
    ],
    pitfalls: [
      '切勿将井工煤矿局部通风和瓦斯闭锁要求误套用于露天煤矿。',
      '纸面倒闸票审核不能替代现场验电与闭锁功能实测。',
    ],
    illustrativeCases: [],
    rectificationGuidance: '停送电检修前必须由通风与机电专业共同会签供电影响范围，确保备用风机切换可靠后方可实施。',
    recheckGuidance: '以现场停送电操作票执行记录、双风机切换试验记录及监控分站在线曲线复核。',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/rule-chem-major-01',
    code: 'RULE-CHEM-MAJOR-01',
    title: '《化工和危险化学品生产经营单位重大生产安全事故隐患判定标准（试行）》涉重点监管工艺自动控制与安全仪表系统要求',
    kind: 'major_criterion',
    industry: 'chemical',
    industryLabel: '化工与危化品 · 工艺安全',
    authority: '原国家安全监管总局安监总管三〔2017〕121号 · 结合《化工过程安全管理导则》（AQ/T 3034）核对',
    effectiveFrom: '2017-11-13',
    versionLabel: '安监总管三〔2017〕121号 · 现行参照（请核对最新修订）',
    applicableScope: '涉及重点监管危险化工工艺的反应装置、公用工程冷却水系统、自动化控制与 SIS 联锁保护及工艺变更管理',
    originalLocation: '第八项、第九项及第十六项（涉及重点监管危险化工工艺未实现自动化控制、安全仪表系统未正常投用、未按规程开展变更管理）',
    originalText:
      '涉及重点监管危险化工工艺的装置未实现自动化控制，系统未实现紧急停车功能，装备的自动化控制系统、紧急停车系统未投入使用；或未制定并严格落实工艺变更（MOC）安全风险分析与审批程序，可能导致反应失控、超温超压的，应按规定核查并治理。',
    majorCriterionSummary:
      '是否构成重大事故隐患须逐项核实：1）该反应工艺是否列入重点监管危险化工工艺目录；2）温度/压力/液位自动控制与 SIS 联锁是否独立且处于正常投用（未被旁路）；3）公用工程冷却水变更是否完成 MOC 风险评估与泄放能力复核。',
    inspectionMethods: [
      '调取 PID 图与联锁逻辑图，核对 DCS 控制回路与 SIS 紧急切断回路测量元件是否独立。',
      '核查 SIS 联锁旁路台账与当前中控室画面，确认是否存在未审批或超期旁路。',
      '核查共用循环冷却水（如 CW-01）在多釜满负荷工况下的压力/流量余量及 MOC 变更审批记录。',
    ],
    pitfalls: [
      '严禁在缺少反应热数据、冷却水裕量及泄放计算书时直接编造工程参数或定性为“系统安全”。',
      '严禁借用一般场所安全出口条款替代化工过程安全依据。',
    ],
    illustrativeCases: [],
    rectificationGuidance: '补齐失控放热工况泄放能力复核与 MOC 变更评估，严禁无审批旁路 SIS 联锁，完善共用冷却水低压联动降负荷控制。',
    recheckGuidance: '须结合 SIS 联锁测试记录、MOC 审批文件、PID 图修订版及第三方工程复核报告验收。',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/rule-power-gb26860',
    code: 'RULE-POWER-GB26860',
    title: '《电力安全工作规程（发电厂和变电站电气部分）》（GB 26860）电气检修停电隔离与二次安全措施要求',
    kind: 'legal_requirement',
    industry: 'power',
    industryLabel: '电力行业 · 变电与继电保护',
    authority: '国家标准 GB 26860 · 电力行业电气安全与二次回路工作规程',
    effectiveFrom: '2012-06-01',
    versionLabel: 'GB 26860 · 现行标准（按企业最新版安规同步核对）',
    applicableScope: '发电厂、变电站一次设备检修停电隔离（LOTO）及继电保护二次回路拆接线、电流互感器（CT）防开路作业',
    originalLocation: '第 6 章 保证安全的技术措施（停电、验电、接地、悬挂标示牌和装设遮栏）及第 13 章 二次系统上的工作',
    originalText:
      '在电气设备上工作，保证安全的技术措施包括停电、验电、接地、悬挂标示牌和装设遮栏（围栏）。在继电保护、安全自动装置及自动化监控系统等二次回路上工作时，严禁将运行中的电流互感器二次回路开路、严禁将电压互感器二次回路短路或接地，并须严格执行二次工作安全措施票及防误碰相邻运行保护屏隔离措施。',
    majorCriterionSummary:
      '页面勾选核对不能替代现场电气第一种/第二种工作票、二次安全措施票及实际验电接地执行；涉及母差保护等运行关联回路时，必须双人核对图纸与压板状态。',
    inspectionMethods: [
      '逐项核对一次设备断路器、隔离开关断开位置及接地刀闸/接地线编号与装设位置。',
      '核对二次安全措施票中每块退出压板、短接端子排与断开连片的现场标示。',
      '检查相邻运行保护屏是否设置物理红布帘隔离及明显防误碰标识。',
    ],
    pitfalls: [
      '严禁将软件中的 LOTO 核对勾选等同于现场已完成停电验电与上锁挂牌。',
      '二次回路作业极易误碰相邻带电运行端子，须坚持监护复诵与逐项销号。',
    ],
    illustrativeCases: [],
    rectificationGuidance: '规范执行电气工作票与二次安全措施票，补全 CT 短接与防误碰隔离，落实双人监护和收工前压板恢复核对。',
    recheckGuidance: '以已签发执行的“两票”、现场接地与隔离照片、压板恢复双人签名记录复核。',
  },
  {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    ref: 'ref/rule-build-major-2024',
    code: 'RULE-BUILD-MAJOR-2024',
    title: '《房屋市政工程生产安全重大事故隐患判定标准（2024版）》起重机械与群塔防碰撞及高处作业要求',
    kind: 'major_criterion',
    industry: 'construction',
    industryLabel: '建筑与市政施工 · 起重吊装与高处作业',
    authority: '住房城乡建设部建质规〔2024〕5号（2024年12月印发施行）',
    effectiveFrom: '2024-12-20',
    versionLabel: '建质规〔2024〕5号 · 现行有效',
    applicableScope: '房屋建筑和市政基础设施工程主体结构及装修阶段塔式起重机、群塔交叉作业、临边洞口防护及危大工程专项方案管理',
    originalLocation: '第六条（建筑起重机械重大事故隐患）及第四条（危大工程专项施工方案）',
    originalText:
      '建筑起重机械存在以下情形之一的应判定为重大事故隐患：塔式起重机独立起升高度、附着间距和最高附着以上的最大悬高及垂直度不符合规范要求；力矩限制器、起重量限制器、防坠安全器等安全保护装置失效或未按规定设置；多台塔式起重机交叉作业未制定并落实防碰撞专项措施，高位塔与低位塔安全距离不符合规范要求。',
    majorCriterionSummary:
      '建筑施工场景具有强阶段性：主体结构阶段重点核查群塔防碰撞、附着与限位器；进入装饰装修阶段后需同步切换至高处临边洞口、动火与临时用电管控。',
    inspectionMethods: [
      '核查群塔防碰撞专项方案、低位塔与高位塔实测垂直及水平安全距离（遵循低塔让高塔、后塔让先塔原则）。',
      '现场实测力矩限制器、回转限位器、起重量限制器灵敏度，核对特检报告与司机/信号工特种作业证。',
      '核查交叉作业区下方安全通道防护棚搭设与作业错峰调度记录。',
    ],
    pitfalls: [
      '不可在未区分当前施工阶段的情况下套用全周期静态清单。',
      '大风预警（≥6级）及塔吊顶升加节工况变更后，必须重新核对作业许可与防碰撞参数。',
    ],
    illustrativeCases: [],
    rectificationGuidance: '立即修复失效回转/力矩限位器，完善群塔防碰撞专项方案并实行专人信号指挥与错峰吊装。',
    recheckGuidance: '以限位器实测检验记录、特种设备检验报告、群塔距离测量记录与现场照片共同复核。',
  },
];

const ENV_API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_KNOWLEDGE_API_BASE || '';

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Read-only Knowledge Search API: POST /api/v1/search { query, limit }
 * Strictly respects runtime service mode:
 * - In 'live' mode: calls configured real endpoint; returns explicit error on missing URL, timeout, HTTP error, or empty payload (NEVER silently falls back to mock success!)
 * - In 'demo' mode: queries local demonstration dataset and marks isSimulated = true.
 */
export async function searchKnowledge(
  req: KnowledgeSearchRequest,
  config?: KnowledgeServiceConfig,
): Promise<KnowledgeSearchResponse & { errorMessage?: string; errorKind?: 'missing_config' | 'timeout' | 'network' | 'http' | 'empty' }> {
  const limit = req.limit ?? 10;
  const mode: RuntimeServiceMode = config?.mode || (ENV_API_BASE ? 'live' : 'demo');
  const apiBase = (config?.apiBase ?? ENV_API_BASE ?? '').trim();
  const timeoutMs = config?.timeoutMs ?? 8000;
  const fetchFn = config?.fetchImpl ?? globalThis.fetch;

  if (mode === 'live') {
    if (!apiBase) {
      return {
        snapshot: '',
        issuedAt: new Date().toISOString(),
        isSimulated: false,
        candidates: [],
        errorKind: 'missing_config',
        errorMessage: '当前处于真实服务模式，但尚未配置知识引擎地址（请前往「运行设置」填写或切回演示模式）。未返回演示依据。',
      };
    }
    try {
      const res = await fetchWithTimeout(
        `${apiBase.replace(/\/$/, '')}/api/v1/search`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: req.query, limit }),
        },
        timeoutMs,
        fetchFn,
      );
      if (!res.ok) {
        return {
          snapshot: '',
          issuedAt: new Date().toISOString(),
          isSimulated: false,
          candidates: [],
          errorKind: 'http',
          errorMessage: `真实知识库服务返回异常（HTTP ${res.status}），依据未取得，未自动切换为本地演示数据。`,
        };
      }
      const data = await res.json();
      const candidates = Array.isArray(data?.candidates) ? data.candidates.slice(0, limit) : [];
      if (candidates.length === 0) {
        return {
          snapshot: data?.snapshot || '',
          issuedAt: data?.issuedAt || new Date().toISOString(),
          isSimulated: false,
          candidates: [],
          errorKind: 'empty',
          errorMessage: '真实知识库服务返回空结果，未匹配到可用依据，未回落演示库。',
        };
      }
      return {
        snapshot: data.snapshot || '',
        issuedAt: data.issuedAt || new Date().toISOString(),
        isSimulated: false,
        candidates,
      };
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      return {
        snapshot: '',
        issuedAt: new Date().toISOString(),
        isSimulated: false,
        candidates: [],
        errorKind: isTimeout ? 'timeout' : 'network',
        errorMessage: isTimeout
          ? `连接真实知识服务超时（>${timeoutMs}ms，${apiBase}），依据未取得，未回落演示库。`
          : `无法连接真实知识服务（${apiBase}）：${err instanceof Error ? err.message : '网络中断'}。依据未取得，未回落演示库。`,
      };
    }
  }

  const q = req.query.trim().toLowerCase();
  const scored = KNOWLEDGE_DB.filter((item) => {
    if (!q) return true;
    const hay = `${item.code} ${item.ref} ${item.title} ${item.authority} ${item.originalText} ${item.applicableScope} ${item.industryLabel}`.toLowerCase();
    if (hay.includes(q)) return true;
    const keywords = [
      '出口',
      '纸箱',
      '疏散',
      '粉尘',
      '抛光',
      '灭火器',
      '消防',
      '煤矿',
      '产量',
      '21号',
      '4号',
      '30%',
      '季度',
      '11条',
      '42条',
      '通风',
      '化工',
      '反应釜',
      '冷却水',
      '联锁',
      'sis',
      '电力',
      '变电',
      '母差',
      '互感器',
      '26860',
      '建筑',
      '塔吊',
      '群塔',
      '起重',
    ];
    return keywords.some((kw) => q.includes(kw) && hay.includes(kw));
  }).slice(0, limit);

  const candidates: KnowledgeSearchCandidate[] = scored.map((item) => ({
    ref: item.ref,
    code: item.code,
    title: item.title,
    kind: item.kind,
    industry: item.industry,
    industryLabel: item.industryLabel,
    authority: item.authority,
    effectiveFrom: item.effectiveFrom,
    effectiveUntil: item.effectiveUntil,
    versionLabel: item.versionLabel,
    excerpt: item.originalText.slice(0, 110) + (item.originalText.length > 110 ? '…' : ''),
  }));

  return {
    snapshot: CURRENT_MOCK_SNAPSHOT,
    issuedAt: new Date().toISOString(),
    isSimulated: true,
    candidates,
  };
}

/**
 * Read-only Knowledge Detail API: POST /api/v1/search/detail { snapshot, ref }
 * F05 FIX:
 * - NEVER silently replace a missing ref with candidates[0]!
 * - If snapshot expired and exact ref is found in new snapshot, explicitly inform user to verify version diff.
 * - In 'live' mode, NEVER silently substitute local mock DB on error.
 */
export async function getKnowledgeDetail(
  req: KnowledgeDetailRequest,
  fallbackQuery?: string,
  config?: KnowledgeServiceConfig,
): Promise<{
  detail: KnowledgeDetailResponse | null;
  refreshedSnapshot?: string;
  versionWarning?: string;
  errorMessage?: string;
}> {
  const mode: RuntimeServiceMode = config?.mode || (ENV_API_BASE ? 'live' : 'demo');
  const apiBase = (config?.apiBase ?? ENV_API_BASE ?? '').trim();
  const timeoutMs = config?.timeoutMs ?? 8000;
  const fetchFn = config?.fetchImpl ?? globalThis.fetch;

  if (mode === 'live') {
    if (!apiBase) {
      return {
        detail: null,
        errorMessage: '真实服务模式下未配置知识库服务地址，依据未取得。',
      };
    }
    try {
      const res = await fetchWithTimeout(
        `${apiBase.replace(/\/$/, '')}/api/v1/search/detail`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ snapshot: req.snapshot, ref: req.ref }),
        },
        timeoutMs,
        fetchFn,
      );
      if (res.status === 409 || res.status === 410) {
        const refreshed = await searchKnowledge({ query: fallbackQuery || req.ref, limit: 10 }, config);
        const exactMatch = refreshed.candidates.find((c) => c.ref === req.ref);
        if (!exactMatch) {
          return {
            detail: null,
            errorMessage: `原引用快照（${req.snapshot}）已过期，且在最新快照中未找到相同条文标识（${req.ref}）。系统未自动替换为其他条文，请人工重新检索并核对适用版本。`,
          };
        }
        const retryRes = await fetchWithTimeout(
          `${apiBase.replace(/\/$/, '')}/api/v1/search/detail`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ snapshot: refreshed.snapshot, ref: exactMatch.ref }),
          },
          timeoutMs,
          fetchFn,
        );
        if (retryRes.ok) {
          return {
            detail: await retryRes.json(),
            refreshedSnapshot: refreshed.snapshot,
            versionWarning: `原引用快照（${req.snapshot}）已过期，已按同一条文编号重新定位至快照（${refreshed.snapshot}）；历史分析原引用仍保留，请核对条文是否有修订。`,
          };
        }
        return {
          detail: null,
          errorMessage: `重新拉取条文原文失败（HTTP ${retryRes.status}），来源暂不可用。`,
        };
      }
      if (res.ok) {
        const body = await res.json();
        if (!body || typeof body !== 'object' || !body.ref) {
          return {
            detail: null,
            errorMessage: '真实知识库详情接口返回空内容或结构不完整，来源暂不可用。',
          };
        }
        return { detail: body };
      }
      return {
        detail: null,
        errorMessage: `拉取条文详情失败（HTTP ${res.status}），请确认引用标识 ${req.ref} 是否有效。`,
      };
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      return {
        detail: null,
        errorMessage: isTimeout
          ? `拉取真实知识库条文详情超时（>${timeoutMs}ms），来源暂不可用。`
          : `知识服务请求中断：${err instanceof Error ? err.message : '网络异常'}。来源暂不可用，未静默替换演示库内容。`,
      };
    }
  }

  let refreshedSnapshot: string | undefined;
  let versionWarning: string | undefined;
  if (req.snapshot && req.snapshot !== CURRENT_MOCK_SNAPSHOT) {
    refreshedSnapshot = CURRENT_MOCK_SNAPSHOT;
    versionWarning = `原引用快照（${req.snapshot}）与当前演示库快照（${CURRENT_MOCK_SNAPSHOT}）不同，请核对历史引用版本是否发生变化。`;
  }

  const found = KNOWLEDGE_DB.find((k) => k.ref === req.ref || k.code === req.ref) || null;
  if (!found) {
    return {
      detail: null,
      errorMessage: `未在当前知识库中定位到精确条文标识（${req.ref}），系统不会自动替换为其他条款，请补充或核对官方正式文本。`,
    };
  }
  return { detail: found, refreshedSnapshot, versionWarning };
}

export function listAllMockKnowledgeDetails(): KnowledgeDetailResponse[] {
  return KNOWLEDGE_DB;
}
