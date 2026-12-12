import {
  KnowledgeDetailRequest,
  KnowledgeDetailResponse,
  KnowledgeSearchCandidate,
  KnowledgeSearchRequest,
  KnowledgeSearchResponse,
} from '../types';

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
    industry: 'grid',
    industryLabel: '消防 / 通用场所',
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
];

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_KNOWLEDGE_API_BASE || '';

/**
 * Read-only Knowledge Search API: POST /api/v1/search { query, limit }
 * Falls back to compliant local mock dataset when no live Knowledge Engine base URL is configured.
 */
export async function searchKnowledge(req: KnowledgeSearchRequest): Promise<KnowledgeSearchResponse> {
  const limit = req.limit ?? 10;

  if (API_BASE) {
    try {
      const res = await fetch(`${API_BASE.replace(/\/$/, '')}/api/v1/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: req.query, limit }),
      });
      if (res.ok) {
        const data = await res.json();
        return {
          snapshot: data.snapshot || CURRENT_MOCK_SNAPSHOT,
          issuedAt: data.issuedAt || new Date().toISOString(),
          isSimulated: false,
          candidates: Array.isArray(data.candidates) ? data.candidates.slice(0, limit) : [],
        };
      }
    } catch {
      // Fallback gracefully to mock knowledge dataset
    }
  }

  const q = req.query.trim().toLowerCase();
  const scored = KNOWLEDGE_DB.filter((item) => {
    if (!q) return true;
    const hay = `${item.code} ${item.title} ${item.authority} ${item.originalText} ${item.applicableScope} ${item.industryLabel}`.toLowerCase();
    // Match full phrase or meaningful tokens
    if (hay.includes(q)) return true;
    const keywords = ['出口', '纸箱', '疏散', '粉尘', '抛光', '灭火器', '消防', '煤矿', '产量', '21号', '4号', '30%', '季度', '11条', '42条'];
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
 * Automatically re-searches when a stale/expired snapshot is detected.
 */
export async function getKnowledgeDetail(
  req: KnowledgeDetailRequest,
  fallbackQuery?: string,
): Promise<{ detail: KnowledgeDetailResponse | null; refreshedSnapshot?: string }> {
  if (API_BASE) {
    try {
      const res = await fetch(`${API_BASE.replace(/\/$/, '')}/api/v1/search/detail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot: req.snapshot, ref: req.ref }),
      });
      if (res.status === 409 || res.status === 410) {
        // Snapshot expired -> re-search
        const refreshed = await searchKnowledge({ query: fallbackQuery || req.ref, limit: 5 });
        const matched = refreshed.candidates.find((c) => c.ref === req.ref) || refreshed.candidates[0];
        if (matched) {
          const retryRes = await fetch(`${API_BASE.replace(/\/$/, '')}/api/v1/search/detail`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ snapshot: refreshed.snapshot, ref: matched.ref }),
          });
          if (retryRes.ok) {
            return { detail: await retryRes.json(), refreshedSnapshot: refreshed.snapshot };
          }
        }
      } else if (res.ok) {
        return { detail: await res.json() };
      }
    } catch {
      // Fallback to mock DB
    }
  }

  let refreshedSnapshot: string | undefined;
  if (req.snapshot && req.snapshot !== CURRENT_MOCK_SNAPSHOT) {
    refreshedSnapshot = CURRENT_MOCK_SNAPSHOT;
  }

  const found = KNOWLEDGE_DB.find((k) => k.ref === req.ref || k.code === req.ref) || null;
  return { detail: found, refreshedSnapshot };
}

export function listAllMockKnowledgeDetails(): KnowledgeDetailResponse[] {
  return KNOWLEDGE_DB;
}
