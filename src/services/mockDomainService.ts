import {
  CoalWindowInput,
  ConsultationRecord,
  EvidenceRef,
  IndustryKey,
  InspectionCase,
  QueryCategory,
} from '../types';
import { FICTIONAL_ENTERPRISES } from '../data/mockData';
import { evaluateCoalProductionWindow } from './coalRuleEngine';
import { getKnowledgeDetail, searchKnowledge } from './knowledgeApi';

export interface RunConsultationParams {
  category: QueryCategory;
  industry: IndustryKey;
  queryText: string;
  queryDate: string;
  useEnterpriseArchive: boolean;
  enterpriseId: string | null;
  sampleId?: 'sample_exit_photo' | 'sample_coal_window' | 'sample_dust_method' | 'sample_exit_law' | 'custom';
  customPhotoUrl?: string;
  coalInput?: CoalWindowInput;
}

/**
 * Isolated simulated query service.
 * CRITICAL RULES:
 * 1. NEVER creates an inspection case, draft, or hazard record!
 * 2. Strictly separates legal_requirement / major_criterion / illustrative_case / enterprise_policy / enterprise_fact.
 * 3. Custom uploaded images or arbitrary unmatched queries NEVER apply built-in workshop demo answers.
 */
export async function runSimulatedConsultation(
  params: RunConsultationParams,
): Promise<ConsultationRecord> {
  // Small simulated async delay so race-condition guards can also be exercised cleanly
  await new Promise((r) => window.setTimeout(r, 120));

  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  const id = `QRY-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(Math.floor(Math.random() * 900) + 100)}`;

  // Enterprise archive lookup (strictly respects ON/OFF toggle and reports missing/conflict honestly)
  const matchedEnt =
    params.useEnterpriseArchive && params.enterpriseId
      ? FICTIONAL_ENTERPRISES.find((e) => e.id === params.enterpriseId) || null
      : null;

  let enterpriseLookupStatus: ConsultationRecord['enterpriseLookupStatus'] = 'disabled';
  let enterpriseLookupNote = '已关闭企业档案联查，仅依据通用法规与您提供的信息作答。';
  if (params.useEnterpriseArchive) {
    if (!params.enterpriseId) {
      enterpriseLookupStatus = 'not_found';
      enterpriseLookupNote = '当前未选择具体企业（查法规/查方法不强制选企业）。';
    } else if (!matchedEnt) {
      enterpriseLookupStatus = 'not_found';
      enterpriseLookupNote = '未在模拟企业档案库中查到该企业记录，不编造任何历史台账。';
    } else if (matchedEnt.hasConflictDemo) {
      enterpriseLookupStatus = 'conflict';
      enterpriseLookupNote = matchedEnt.conflictDescription || '企业档案材料存在矛盾，需人工核对原件。';
    } else {
      enterpriseLookupStatus = 'matched';
      enterpriseLookupNote = `已读取虚构演示档案 ${matchedEnt.archiveCode}（${matchedEnt.name}）。`;
    }
  }

  // ---- 1. Query Type 1: 查法规 ("安全出口前堆放纸箱涉及哪些规定？") ----
  if (
    params.category === 'law' &&
    (params.sampleId === 'sample_exit_law' ||
      params.queryText.includes('安全出口') ||
      params.queryText.includes('纸箱') ||
      params.queryText.includes('疏散通道'))
  ) {
    const searchRes = await searchKnowledge({ query: '安全出口 纸箱 疏散通道', limit: 3 });
    const { detail } = await getKnowledgeDetail(
      { snapshot: searchRes.snapshot, ref: 'ref/law-safe-42-2' },
      '安全出口',
    );

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      category: 'law',
      industry: params.industry,
      queryText: params.queryText,
      queryDate: params.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'sample_exit_law',
      evidenceRefs: [],
      conciseAnswer:
        '安全出口前堆放纸箱涉及《中华人民共和国安全生产法》第四十二条第二款（禁止占用、锁闭、封堵生产经营场所或者员工宿舍的出口、疏散通道）。特别注意：不应直接套用《工贸企业重大事故隐患判定标准》第十一条（该条针对存在粉尘爆炸危险的工贸企业）；是否构成重大事故隐患，须结合场所类型与对应现行重大标准及现场事实单独核对。',
      applicableScopeAndPeriod: `${detail?.applicableScope || '生产经营场所及员工宿舍'} · ${detail?.versionLabel || '现行有效'}（查询日期 ${params.queryDate}）`,
      citations: detail
        ? [
            {
              snapshot: detail.snapshot,
              ref: detail.ref,
              code: detail.code,
              title: detail.title,
              kind: detail.kind,
              originalLocation: detail.originalLocation,
              versionLabel: detail.versionLabel,
            },
          ]
        : [],
      knownFacts: [
        {
          id: 'kf-law-1',
          text: `咨询情景：${params.queryText}`,
          kind: 'verified_fact',
          sourceLabel: '用户提问输入',
        },
        ...(matchedEnt
          ? matchedEnt.enterprisePolicies.map((p, i) => ({
              id: `kf-pol-${i}`,
              text: p,
              kind: 'enterprise_policy' as const,
              sourceLabel: `企业制度 · ${matchedEnt.name}`,
            }))
          : []),
      ],
      missingConditions: [
        '尚未提供现场有效疏散净宽、纸箱堆放位置与门扇是否锁闭等实测事实',
        '若需进一步判断是否触及重大事故隐患，需先确认该场所所属具体行业与人员密集/涉爆属性',
      ],
      inspectionMethods: detail?.inspectionMethods || [],
      pitfalls: detail?.pitfalls || [],
      illustrativeCases: (detail?.illustrativeCases || []).map((c) => ({
        title: c.title,
        note: `${c.note}（${c.disclaimer}）`,
      })),
      rectificationAndRecheckAdvice: [
        detail?.rectificationGuidance || '及时清理出口前堆放物并确保门扇畅通。',
        detail?.recheckGuidance || '复查时需拍摄清理后全景并确认推闩开启顺畅。',
      ],
      preCheckList: [
        { id: 'pcl-exit-1', category: '现场核查项', text: '核对安全出口前 1.4m 以上净空及黄色禁堆区占用情况', checked: false, isPreCheckOnly: true },
        { id: 'pcl-exit-2', category: '现场核查项', text: '手动测试疏散门推闩/门锁，排查“外看畅通、门外锁闭”', checked: false, isPreCheckOnly: true },
        { id: 'pcl-exit-3', category: '现场核查项', text: '确认绿色安全出口指示灯与应急照明通电完好', checked: false, isPreCheckOnly: true },
      ],
      candidateFindings: [],
    };
  }

  // ---- 2. Query Type 2: 查方法 ("去金属抛光企业检查，重点查什么，需查看哪些资料？") ----
  if (
    params.category === 'method' ||
    params.sampleId === 'sample_dust_method' ||
    params.queryText.includes('抛光') ||
    params.queryText.includes('粉尘')
  ) {
    const searchRes = await searchKnowledge({ query: '金属抛光 粉尘 重大事故隐患', limit: 3 });
    const { detail } = await getKnowledgeDetail(
      { snapshot: searchRes.snapshot, ref: 'ref/rule-ind-10-11' },
      '粉尘',
    );

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      category: 'method',
      industry: 'industrial',
      queryText: params.queryText,
      queryDate: params.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'sample_dust_method',
      evidenceRefs: [],
      conciseAnswer:
        '检查金属抛光企业前，应先辨识打磨物料（如铝、镁等）是否属于可燃爆粉尘。若属于粉尘爆炸危险场所，须对照《工贸企业重大事故隐患判定标准》（应急管理部令第10号）第十一条，重点核查建筑结构、除尘系统控爆与锁气卸灰、防爆电气及班后粉尘清扫落实情况，并同步调阅制度、辨识清单、除尘设计验收和清扫记录。下方已生成待查清单（仅用于查前准备，不统计为已发现隐患）。',
      applicableScopeAndPeriod: `${detail?.applicableScope || '存在粉尘爆炸危险的工贸企业'} · ${detail?.versionLabel || '现行有效'}`,
      citations: detail
        ? [
            {
              snapshot: detail.snapshot,
              ref: detail.ref,
              code: detail.code,
              title: detail.title,
              kind: detail.kind,
              originalLocation: detail.originalLocation,
              versionLabel: detail.versionLabel,
            },
          ]
        : [],
      knownFacts: [
        {
          id: 'kf-m-1',
          text: `拟检查对象类型：金属抛光企业（查询问题：${params.queryText}）`,
          kind: 'verified_fact',
          sourceLabel: '用户提问输入',
        },
        ...(matchedEnt
          ? matchedEnt.enterprisePolicies.map((p, i) => ({
              id: `kf-mp-${i}`,
              text: p,
              kind: 'enterprise_policy' as const,
              sourceLabel: `企业制度 · ${matchedEnt.name}`,
            }))
          : []),
      ],
      missingConditions: [
        '尚未确认该企业抛光金属材质（铝镁合金/不锈钢/碳钢）及粉尘可燃爆鉴定结论',
        '尚未到场核实除尘系统类型（湿式/干式）与实际积尘情况',
      ],
      inspectionMethods: detail?.inspectionMethods || [],
      pitfalls: detail?.pitfalls || [],
      illustrativeCases: (detail?.illustrativeCases || []).map((c) => ({
        title: c.title,
        note: `${c.note}（${c.disclaimer}）`,
      })),
      rectificationAndRecheckAdvice: [
        detail?.rectificationGuidance || '落实防爆清扫与除尘控爆措施。',
        detail?.recheckGuidance || '复查须结合现场实拍与防爆清扫记录、检测验收凭证。',
      ],
      preCheckList: [
        { id: 'pcl-dust-1', category: '现场核查项', text: '核实打磨金属材质及涉爆粉尘区域划分标识', checked: false, isPreCheckOnly: true },
        { id: 'pcl-dust-2', category: '现场核查项', text: '检查抛光区是否设在合规框架结构建筑内，是否远离宿舍/会议室', checked: false, isPreCheckOnly: true },
        { id: 'pcl-dust-3', category: '现场核查项', text: '核查干式除尘系统泄爆/惰化/抑爆、锁气卸灰及禁止正压吹送落实情况', checked: false, isPreCheckOnly: true },
        { id: 'pcl-dust-4', category: '现场核查项', text: '排查工位地面、设备顶部、电缆桥架积尘及是否存在气枪吹扫', checked: false, isPreCheckOnly: true },
        { id: 'pcl-dust-5', category: '台账资料项', text: '调阅：粉尘防爆管理制度与可燃爆粉尘辨识清单', checked: false, isPreCheckOnly: true },
        { id: 'pcl-dust-6', category: '台账资料项', text: '调阅：除尘系统设计/改造验收资料与防爆电气检测报告', checked: false, isPreCheckOnly: true },
        { id: 'pcl-dust-7', category: '台账资料项', text: '调阅：每日班后粉尘清扫记录并与现场积尘交叉比对', checked: false, isPreCheckOnly: true },
      ],
      candidateFindings: [],
    };
  }

  // ---- 3. Query Type 3: 看图咨询 (Case A Step 1 — Built-in Sample vs Custom Upload!) ----
  if (params.category === 'photo') {
    // STRICT RULE: Custom uploaded images have NO real vision model -> DO NOT apply built-in workshop answers!
    if (params.customPhotoUrl || params.sampleId === 'custom') {
      const customEv: EvidenceRef = {
        id: `ev-custom-${Date.now()}`,
        type: 'photo',
        label: '用户自定义上传照片（未接入真实视觉识别）',
        url: params.customPhotoUrl,
        capturedAt: `今天 ${hhmm}`,
        isDemoSample: false,
        isCustomUpload: true,
        sourceNote: '当前未接入真实视觉识别模型，系统不套用内置样例结论，请人工记录现场事实',
      };
      return {
        id,
        createdAt: `今天 ${hhmm}`,
        category: 'photo',
        industry: params.industry,
        queryText: params.queryText || '自定义图片看图咨询',
        queryDate: params.queryDate,
        useEnterpriseArchive: params.useEnterpriseArchive,
        enterpriseId: params.enterpriseId,
        enterpriseLookupStatus,
        enterpriseLookupNote,
        sampleId: 'custom',
        evidenceRefs: [customEv],
        conciseAnswer:
          '【未接入真实视觉识别能力 · 待人工补充】您上传了自定义图片。系统不会套用内置车间样例的“出口堵塞/灭火器”答案，也不会编造法规依据。请先人工描述画面中可确认的现场事实，再按需检索法规或转为人工录入草稿。',
        applicableScopeAndPeriod: '待人工明确现场情景与适用行业后匹配具体法规版本',
        citations: [],
        knownFacts: [
          {
            id: 'kf-custom-1',
            text: '已接收 1 张用户自定义图片（可随草稿一并留存为现场证据）',
            kind: 'verified_fact',
            sourceLabel: '用户上传',
          },
        ],
        missingConditions: [
          '当前前端演示环境未接通真实视觉模型，需人工补充画面可见事实',
          '需人工明确检查场所、涉及设备/通道及待核查的具体条件',
        ],
        inspectionMethods: ['请结合现场实际拍摄多角度照片（全景定位 + 关键部位近景），并按行业在知识库检索对应条文。'],
        pitfalls: ['不得将模拟样例的识别结果套用到真实自定义图片中。'],
        illustrativeCases: [],
        rectificationAndRecheckAdvice: ['请先人工核实事实并补充依据后再决定是否立项整改。'],
        preCheckList: [],
        candidateFindings: [],
      };
    }

    // Built-in Demo Sample Photo A (Case A)
    const searchRes = await searchKnowledge({ query: '安全出口 灭火器', limit: 4 });
    const exitDetail = (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: 'ref/law-safe-42-2' })).detail;
    const fireDetail = (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: 'ref/law-fire-16-1' })).detail;

    const sampleEv: EvidenceRef = {
      id: 'ev-sample-exit-photo',
      type: 'photo',
      label: '【内置样例 A】车间东侧安全出口全景图',
      url: '/images/workshop-before.jpg',
      capturedAt: `今天 ${hhmm}`,
      isDemoSample: true,
      sourceNote: '内置标注样例图片（仅本样例启用模拟看图拆解，不代表真实视觉模型）',
    };

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      category: 'photo',
      industry: 'industrial',
      queryText: params.queryText || '照片里可能有哪些问题？哪些还不能确定？',
      queryDate: params.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'sample_exit_photo',
      evidenceRefs: [sampleEv],
      conciseAnswer:
        '【内置样例模拟看图咨询 · 未建单】画面中可观察到两处需关注线索：① 绿色安全出口门前堆放纸箱占用疏散区域（涉及《安全生产法》第四十二条第二款，不可直接套用工贸第11条粉尘条款判重）；② 右侧墙面灭火器侧前方有货箱靠近，但**仅凭全景照片绝对不能断定灭火器压力不足或失效**，必须到现场补拍压力表近景并核验有效期。当前为纯咨询，检查单、确认隐患与整改任务均未增加。',
      applicableScopeAndPeriod: '工贸 / 通用生产场所 · 现行有效法规（仅咨询阶段）',
      citations: [
        ...(exitDetail
          ? [
              {
                snapshot: exitDetail.snapshot,
                ref: exitDetail.ref,
                code: exitDetail.code,
                title: exitDetail.title,
                kind: exitDetail.kind,
                originalLocation: exitDetail.originalLocation,
                versionLabel: exitDetail.versionLabel,
              },
            ]
          : []),
        ...(fireDetail
          ? [
              {
                snapshot: fireDetail.snapshot,
                ref: fireDetail.ref,
                code: fireDetail.code,
                title: fireDetail.title,
                kind: fireDetail.kind,
                originalLocation: fireDetail.originalLocation,
                versionLabel: fireDetail.versionLabel,
              },
            ]
          : []),
      ],
      knownFacts: [
        {
          id: 'kf-a-1',
          text: '画面可见事实：绿色“安全出口”标志门前堆放多层纸箱与木托盘，遮挡地面警示区。',
          kind: 'visible_fact',
          sourceLabel: '内置样例全景图（可见）',
        },
        {
          id: 'kf-a-2',
          text: '画面可见事实：右侧白色墙面挂有红色灭火器，侧前方存在纸箱/货架靠近。',
          kind: 'visible_fact',
          sourceLabel: '内置样例全景图（可见）',
        },
        {
          id: 'kf-a-3',
          text: '系统推测（未确认）：灭火器正面取用可能受阻，压力表与有效期状态未知，严禁直接推断压力不足。',
          kind: 'system_inference',
          sourceLabel: '模拟辅助推测（待现场核实）',
        },
      ],
      missingConditions: [
        '分项①缺口：需现场确认门扇是否上锁、通道剩余有效净宽，以及该车间是否属特殊行业重大标准适用对象',
        '分项②缺口：仅凭全景无法确认灭火器压力表指针是否在绿区、筒体是否超期、正面 1 米内取用是否真正受阻',
      ],
      inspectionMethods: [
        '针对出口堆物：现场测量净宽、拉试推闩并检查应急照明灯。',
        '针对灭火器：移近拍摄压力表近景读数、核对铅封与出厂年份，再判断成立或排除。',
      ],
      pitfalls: [
        '切勿把《工贸企业重大事故隐患判定标准》第十一条（粉尘涉爆）套用到纸箱堵出口。',
        '证据不足的灭火器线索转录入后应先置为“待核查”，不得默认标为一般隐患。',
      ],
      illustrativeCases: [
        {
          title: '【教学说明示例】同一张全景图拆分为两项独立分项处置',
          note: '第一项现场核实成立后整改复查，第二项经补拍近景确认无问题则排除并记录理由，全部处理完方整单办结。',
        },
      ],
      rectificationAndRecheckAdvice: [
        '若确认出口堵塞成立，应现场立即清理纸箱（现场紧急处置无须等待系统复核）。',
        '灭火器线索需先补证，确认成立后再定整改要求；若补证完好有效则直接排除。',
      ],
      preCheckList: [],
      candidateFindings: [
        {
          id: 'cand-a-1',
          title: '东侧安全出口前方堆放纸箱占用疏散通道',
          proposedLevel: 'undetermined',
          visibleFacts: ['全景图清晰显示东侧绿色安全出口门前堆放多层纸箱及托盘。'],
          missingConditions: ['需现场确认门扇是否锁闭及是否适用其他专项重大判定标准'],
          boundRef: exitDetail
            ? {
                snapshot: exitDetail.snapshot,
                ref: exitDetail.ref,
                code: exitDetail.code,
                title: exitDetail.title,
                kind: exitDetail.kind,
                versionLabel: exitDetail.versionLabel,
              }
            : null,
          evidenceId: sampleEv.id,
          provesWhat: '证明东侧绿色安全出口前方堆放纸箱占用疏散通道区域。',
          rectificationHint: '现场核实成立后，立即清理通道堆放物并保持净空。',
          recheckMode: 'photo_field',
        },
        {
          id: 'cand-a-2',
          title: '右侧墙面灭火器侧前方疑似被货箱遮挡（压力与有效期待核）',
          proposedLevel: 'undetermined',
          visibleFacts: ['全景图右侧墙面红色灭火器周边有货箱靠近。'],
          missingConditions: [
            '仅凭全景无法判断压力表指针是否欠压，需补拍压力表近景图',
            '需现场核实正面取用通道是否受阻及点检有效期',
          ],
          boundRef: fireDetail
            ? {
                snapshot: fireDetail.snapshot,
                ref: fireDetail.ref,
                code: fireDetail.code,
                title: fireDetail.title,
                kind: fireDetail.kind,
                versionLabel: fireDetail.versionLabel,
              }
            : null,
          evidenceId: sampleEv.id,
          provesWhat: '仅能说明全景中灭火器旁有货物靠近，不能证明压力不足，需补拍近景核实。',
          rectificationHint: '先补拍近景核实；若确属遮挡或欠压再进入整改，若完好有效则排除。',
          recheckMode: 'photo_field',
        },
      ],
    };
  }

  // ---- 4. Query Type 4: 结合企业事实分析 (Case B — Fictional Underground Coal Mine) ----
  if (params.category === 'enterprise_fact') {
    const coalInput: CoalWindowInput = params.coalInput || {
      mineType: 'underground',
      queryDate: params.queryDate || '2026-10-15',
      ratedAnnualCapacity: 300,
      augOutput: 28.0,
      sepOutput: 31.2,
      octOutput: null,
      caliberVerified: true,
      capacityUnchanged: true,
    };

    const evaluation = evaluateCoalProductionWindow(coalInput);
    const searchRes = await searchKnowledge({
      query: evaluation.applicableRuleVersion === 'order_4_2020' ? '煤矿 4号令 2020' : '煤矿 21号令 30% 季度',
      limit: 3,
    });
    const targetRef =
      evaluation.applicableRuleVersion === 'order_4_2020' ? 'ref/rule-coal-04-04' : 'ref/rule-coal-21-04';
    const ruleDetail = (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: targetRef })).detail;

    const coalEv: EvidenceRef = {
      id: `ev-coal-window-${Date.now()}`,
      type: 'ledger_record',
      label: `虚构清河煤矿 ${evaluation.windowLabel} 产量台账核对记录`,
      capturedAt: `今天 ${hhmm}`,
      isDemoSample: true,
      sourceNote: `8月=${coalInput.augOutput ?? '未知'}，9月=${coalInput.sepOutput ?? '未知'}，10月=${coalInput.octOutput ?? '未知'}（万吨）`,
    };

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      category: 'enterprise_fact',
      industry: 'coal',
      queryText: params.queryText || '某井工煤矿一个月产量 31.2 万吨，能确认构成重大事故隐患吗？',
      queryDate: coalInput.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'sample_coal_window',
      evidenceRefs: [coalEv],
      conciseAnswer: evaluation.conclusion,
      applicableScopeAndPeriod: `${evaluation.ruleTitle} · ${evaluation.effectiveDate} · 核查窗口：${evaluation.windowLabel}`,
      citations: ruleDetail
        ? [
            {
              snapshot: ruleDetail.snapshot,
              ref: ruleDetail.ref,
              code: ruleDetail.code,
              title: ruleDetail.title,
              kind: ruleDetail.kind,
              originalLocation: ruleDetail.originalLocation,
              versionLabel: ruleDetail.versionLabel,
            },
          ]
        : [],
      knownFacts: [
        {
          id: 'kf-b-1',
          text: `对象类型：${coalInput.mineType === 'underground' ? '井工煤矿' : '露天煤矿'}（虚构样例：清河煤矿）；核定年产能 ${coalInput.ratedAnnualCapacity} 万吨${coalInput.capacityUnchanged ? '（期间未变）' : '（期间变更待核）'}`,
          kind: 'verified_fact',
          sourceLabel: '企业事实参数',
        },
        {
          id: 'kf-b-2',
          text: `窗口各月产量：8月 ${coalInput.augOutput ?? '未知'} 万吨、9月 ${coalInput.sepOutput ?? '未知'} 万吨、10月 ${coalInput.octOutput ?? '未知'} 万吨（${coalInput.caliberVerified ? '取值口径已核实' : '口径待核实'}）`,
          kind: 'verified_fact',
          sourceLabel: params.useEnterpriseArchive ? '模拟企业台账与参数输入' : '用户手动输入（未开启档案联查）',
        },
        ...(matchedEnt && matchedEnt.enterprisePolicies.length > 0
          ? [
              {
                id: 'kf-b-pol',
                text: matchedEnt.enterprisePolicies[0],
                kind: 'enterprise_policy' as const,
                sourceLabel: `企业制度 · ${matchedEnt.name}`,
              },
            ]
          : []),
      ],
      missingConditions: evaluation.missingFacts,
      inspectionMethods: ruleDetail?.inspectionMethods || [],
      pitfalls: ruleDetail?.pitfalls || [],
      illustrativeCases: (ruleDetail?.illustrativeCases || []).map((c) => ({
        title: c.title,
        note: `${c.note}（${c.disclaimer}）`,
      })),
      rectificationAndRecheckAdvice: [
        evaluation.scopeBoundaryNote,
        ruleDetail?.recheckGuidance || '产量类问题须以原始计量凭证与产能治理材料复核。',
      ],
      preCheckList: [],
      candidateFindings:
        evaluation.status === 'exceeds_threshold' || evaluation.status === 'missing_data'
          ? [
              {
                id: 'cand-coal-1',
                title:
                  evaluation.status === 'exceeds_threshold'
                    ? `清河井工煤矿 ${evaluation.windowLabel} 合计产量 ${evaluation.totalValue} 万吨（超过 30% 阈值，建议专业复核）`
                    : `清河井工煤矿 ${evaluation.windowLabel} 产量口径待补证（10月未知）`,
                proposedLevel: evaluation.status === 'exceeds_threshold' ? 'major' : 'undetermined',
                visibleFacts: evaluation.dataSources,
                missingConditions:
                  evaluation.missingFacts.length > 0
                    ? evaluation.missingFacts
                    : ['须由专业复核人员最终复核原始地磅/调度凭证并确认无跨期统计误差'],
                boundRef: ruleDetail
                  ? {
                      snapshot: ruleDetail.snapshot,
                      ref: ruleDetail.ref,
                      code: ruleDetail.code,
                      title: ruleDetail.title,
                      kind: ruleDetail.kind,
                      versionLabel: ruleDetail.versionLabel,
                    }
                  : null,
                evidenceId: coalEv.id,
                provesWhat: `记录 ${evaluation.windowLabel} 三个月产量基数与计算过程（${evaluation.thresholdFormula}）。`,
                rectificationHint: '按原始计量凭证、产能调整计划与治理验收材料开展专业复核与处置，不可用现场照片替代复核。',
                recheckMode: 'record_audit',
              },
            ]
          : [],
      coalEvaluation: evaluation,
      coalInput,
    };
  }

  // ---- Generic fallback (No fabricated laws or fake records!) ----
  const searchRes = await searchKnowledge({ query: params.queryText, limit: 3 });
  const firstCand = searchRes.candidates[0];
  const firstDetail = firstCand
    ? (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: firstCand.ref })).detail
    : null;

  return {
    id,
    createdAt: `今天 ${hhmm}`,
    category: params.category,
    industry: params.industry,
    queryText: params.queryText,
    queryDate: params.queryDate,
    useEnterpriseArchive: params.useEnterpriseArchive,
    enterpriseId: params.enterpriseId,
    enterpriseLookupStatus,
    enterpriseLookupNote,
    sampleId: 'custom',
    evidenceRefs: [],
    conciseAnswer: firstDetail
      ? `已从只读知识库检索到相关条目《${firstDetail.title}》，请结合原文位置与现场实际条件核对，勿直接套用未核实的推断。`
      : '【待核 · 知识库未检索到直接对应条文】当前前端只读样例知识库中未匹配到该问题的明确法规依据。系统不会编造法规条文、真实事故案例或所谓已查到的台账，请补充更具体关键词或在接入完整知识引擎后重新检索。',
    applicableScopeAndPeriod: firstDetail
      ? `${firstDetail.applicableScope} · ${firstDetail.versionLabel}`
      : '待核（无匹配条文）',
    citations: firstDetail
      ? [
          {
            snapshot: firstDetail.snapshot,
            ref: firstDetail.ref,
            code: firstDetail.code,
            title: firstDetail.title,
            kind: firstDetail.kind,
            originalLocation: firstDetail.originalLocation,
            versionLabel: firstDetail.versionLabel,
          },
        ]
      : [],
    knownFacts: [
      {
        id: 'kf-gen-1',
        text: `用户输入问题：${params.queryText}`,
        kind: 'verified_fact',
        sourceLabel: '用户提问输入',
      },
    ],
    missingConditions: firstDetail
      ? ['需补充现场实测事实、所属具体行业与核查时间窗口']
      : ['当前样例知识库缺少对应条文依据，需由专业人员查阅现行正式法规原文'],
    inspectionMethods: firstDetail?.inspectionMethods || [],
    pitfalls: firstDetail?.pitfalls || [],
    illustrativeCases: [],
    rectificationAndRecheckAdvice: firstDetail ? [firstDetail.rectificationGuidance] : ['依据未明确前，不输出自动整改结论。'],
    preCheckList: [],
    candidateFindings: [],
  };
}

/** Real CSV download (not a fake toast!) */
export function exportCasesToCsv(cases: InspectionCase[], filenamePrefix = 'anxun_ledger') {
  const headers = [
    '检查单号',
    '业务主体',
    '行业',
    '企业名称',
    '区域/单元',
    '分项编号',
    '分项标题',
    '核查状态',
    '隐患等级',
    '治理状态',
    '期限',
    '责任人',
    '依据条款',
    '排除/重复原因',
  ];

  const rows: string[][] = [];
  for (const c of cases) {
    for (const it of c.items) {
      rows.push([
        c.id,
        c.subjectMode === 'enterprise_internal' ? '企业内部巡查' : '监管检查(演示)',
        c.industryLabel,
        c.enterpriseName,
        c.areaOrUnit,
        it.id,
        it.title,
        it.verificationStatus,
        it.severity,
        it.governanceStatus,
        it.dueDate,
        it.ownerName,
        it.lawRef ? `${it.lawRef.code} ${it.lawRef.title}` : it.manualBasisText || '待补充依据',
        it.exclusionOrDuplicateReason || '',
      ]);
    }
  }

  const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
  const csvContent =
    '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Real JSON download for a single inspection case */
export function exportSingleCaseJson(c: InspectionCase) {
  const blob = new Blob([JSON.stringify(c, null, 2)], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${c.id}_detail.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
