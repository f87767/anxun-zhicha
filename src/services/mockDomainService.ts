import type {
  CoalWindowInput,
  ConsultationRecord,
  DustCriterionEvaluation,
  DustCriterionInput,
  EvidenceRef,
  FactStatement,
  IndustryKey,
  InspectionCase,
  QueryCategory,
} from '../types';
import { FICTIONAL_ENTERPRISES } from '../data/mockData.ts';
import { evaluateCoalProductionWindow } from './coalRuleEngine.ts';
import { getKnowledgeDetail, searchKnowledge, type KnowledgeServiceConfig } from './knowledgeApi.ts';

export interface RunConsultationParams {
  category: QueryCategory;
  industry: IndustryKey;
  subSectorLabel?: string;
  specialtyName?: string;
  constructionStage?: string;
  queryText: string;
  queryDate: string;
  useEnterpriseArchive: boolean;
  enterpriseId: string | null;
  sampleId?:
    | 'sample_exit_photo'
    | 'sample_coal_window'
    | 'sample_dust_criterion'
    | 'sample_dust_method'
    | 'sample_exit_law'
    | 'custom';
  customPhotoUrl?: string;
  coalInput?: CoalWindowInput;
  dustInput?: DustCriterionInput;
  genericSupplementNote?: string;
  existingConsultationId?: string;
  knowledgeConfig?: KnowledgeServiceConfig;
  skipDelay?: boolean;
}

/** P0-03 FIX: Strictly separates user questions & hypothetical prompts from verified field facts! */
export function isHypotheticalPrompt(text: string): boolean {
  return /假如|如果|假设|万一|设想|倘若|要是/.test(text);
}

export function classifyUserPromptFact(id: string, text: string): FactStatement {
  if (isHypotheticalPrompt(text)) {
    return {
      id,
      text: `假设推演情景：${text}`,
      kind: 'user_hypothesis',
      sourceLabel: '假设推演（非现场事实）',
    };
  }
  return {
    id,
    text: `提问描述：${text}`,
    kind: 'user_prompt',
    sourceLabel: '用户提问输入（待现场核实）',
  };
}

function evaluateDustCriterion(input: DustCriterionInput): DustCriterionEvaluation {
  const steps: string[] = [];
  const missing: string[] = [];

  if (input.isExplosiveDustSite === 'no') {
    steps.push('1. 场所属性：非可燃性粉尘爆炸危险场所 → 不适用《工贸企业重大事故隐患判定标准》第十一条。');
    return {
      status: 'not_major_triggered',
      conclusion: '当前场所不构成可燃性粉尘爆炸危险场所，不适用工贸第十一条粉尘重大隐患判定条件；常规职业卫生与设备管理按一般规定核查。',
      calculationSteps: steps,
      missingFacts: [],
      scopeBoundaryNote: '仅针对《工贸企业重大事故隐患判定标准》第十一条涉爆粉尘条件给出参考，不覆盖其他专项重大隐患情形。',
    };
  }

  if (input.isExplosiveDustSite === 'unknown') {
    missing.push('需先确认现场作业粉尘是否属于可燃性爆炸粉尘（如铝镁粉、金属抛光粉尘等）');
  } else {
    steps.push('1. 场所属性：存在可燃性粉尘爆炸危险（满足第十一条适用前提）。');
  }

  if (input.dustCollectorType === 'unknown') {
    missing.push('需明确干式除尘系统是否采取泄爆、惰化、抑爆、抗爆等控爆措施，或是否存在正压吹送未设火花探测消除装置');
  } else if (input.dustCollectorType === 'dry_no_explosion_control') {
    steps.push('2. 除尘系统型式：干式除尘系统未采取泄爆、惰化、抑爆、抗爆等任一控爆措施（命中第十一条第五项）。');
  } else if (input.dustCollectorType === 'positive_pressure_no_spark') {
    steps.push('2. 除尘系统型式：采用正压吹送粉尘且未采取防范点燃源措施（命中第十一条第四项）。');
  } else if (input.dustCollectorType === 'dry_with_control') {
    steps.push('2. 除尘系统型式：干式除尘系统已按规范采取控爆措施（需核验防爆设计及检验报告）。');
  } else {
    steps.push('2. 除尘系统型式：湿式除尘系统（需另行核查水量、水压监测与泥浆清理记录）。');
  }

  if (input.sharedAcrossIncompatibleDusts === 'unknown') {
    missing.push('需核实不同类别的可燃性粉尘（或与其他可燃气体）是否共用一套除尘系统');
  } else if (input.sharedAcrossIncompatibleDusts === 'yes') {
    steps.push('3. 互联互通核查：不同类别可燃性粉尘共用一套除尘系统（命中第十一条第二项）。');
  } else {
    steps.push('3. 互联互通核查：未与不同类别粉尘共用除尘系统。');
  }

  if (input.dustCleaningRecordOk === 'no') {
    steps.push('4. 现场清扫核查：未落实粉尘清理制度且作业现场积尘严重（命中第十一条第十项）。');
  } else if (input.dustCleaningRecordOk === 'yes') {
    steps.push('4. 现场清扫核查：已建立并落实粉尘清扫制度，现场无严重积尘。');
  }

  const triggered =
    input.isExplosiveDustSite === 'yes' &&
    (input.dustCollectorType === 'dry_no_explosion_control' ||
      input.dustCollectorType === 'positive_pressure_no_spark' ||
      input.sharedAcrossIncompatibleDusts === 'yes' ||
      input.dustCleaningRecordOk === 'no');

  if (triggered) {
    return {
      status: 'triggers_major_review',
      conclusion: '按当前补充条件，已命中《工贸企业重大事故隐患判定标准》第十一条相关情形，建议转为检查事项并由专业人员现场复核防爆设计资料与实景证据。',
      calculationSteps: steps,
      missingFacts: missing,
      scopeBoundaryNote: '此为基于当前录入要素的条件核对参考，最终定性须核验除尘系统设计文件、防爆验收及现场实测证据。',
    };
  }

  if (missing.length > 0) {
    return {
      status: 'missing_data',
      conclusion: '仅凭“使用干式除尘器”尚不能直接判定构成重大事故隐患，请在下方补充控爆措施、系统共用及清扫落实情况后再核对。',
      calculationSteps: steps.length > 0 ? steps : ['已识别适用条款：《工贸企业重大事故隐患判定标准》第十一条，等待补充关键核查条件。'],
      missingFacts: missing,
      scopeBoundaryNote: '关键条件未补齐前，不得推定构成重大事故隐患或直接归为一般隐患。',
    };
  }

  return {
    status: 'not_major_triggered',
    conclusion: '按当前已核实条件，未命中工贸第十一条所列干式除尘无控爆、共用系统或严重积尘情形；仍需按周期核查控爆装置维保与清扫台账。',
    calculationSteps: steps,
    missingFacts: [],
    scopeBoundaryNote: '结论仅覆盖当前补充的涉爆粉尘第十一条核对项，不替代全面安全生产检查。',
  };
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
  if (!params.skipDelay) {
    await new Promise((r) => globalThis.setTimeout(r, 100));
  }

  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  const id =
    params.existingConsultationId ||
    `QRY-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(Math.floor(Math.random() * 900) + 100)}`;

  const kConfig: KnowledgeServiceConfig = params.knowledgeConfig || { mode: 'demo' };
  const isLiveMode = kConfig.mode === 'live';

  // Enterprise archive lookup (strictly respects ON/OFF toggle and reports missing/conflict honestly)
  const matchedEnt =
    !isLiveMode && params.useEnterpriseArchive && params.enterpriseId
      ? FICTIONAL_ENTERPRISES.find((e) => e.id === params.enterpriseId) || null
      : null;

  let enterpriseLookupStatus: ConsultationRecord['enterpriseLookupStatus'] = 'disabled';
  let enterpriseLookupNote = isLiveMode
    ? '真实服务模式：已隔离本地演示企业档案，未混入虚构示例数据。'
    : '未开启企业档案联查，仅按通用法规与当前描述作答。';
  if (!isLiveMode && params.useEnterpriseArchive) {
    if (!params.enterpriseId) {
      enterpriseLookupStatus = 'not_found';
      enterpriseLookupNote = '未选择具体企业，按通用法规口径作答。';
    } else if (!matchedEnt) {
      enterpriseLookupStatus = 'not_found';
      enterpriseLookupNote = '未查到该企业建档记录。';
    } else if (matchedEnt.hasConflictDemo) {
      enterpriseLookupStatus = 'conflict';
      enterpriseLookupNote = matchedEnt.conflictDescription || '企业档案材料存在矛盾，需人工核对原件。';
    } else {
      enterpriseLookupStatus = 'matched';
      enterpriseLookupNote = `已关联企业档案 ${matchedEnt.archiveCode}（${matchedEnt.name}）。`;
    }
  }

  // ---- P0-02 STRICT LIVE MODE ISOLATION GATE ----
  // In 'live' mode, ALL query categories (law/method/photo/enterprise_fact/generic) MUST query ONLY the live knowledge service.
  // If unreachable, missing, timed out, or empty -> NEVER return snap-2026-12-12-v2 or pre-canned demo answers!
  if (isLiveMode) {
    const liveQuery = (params.queryText || '').trim() || '安全生产';
    const liveSearch = await searchKnowledge({ query: liveQuery, limit: 5 }, kConfig);

    if (liveSearch.errorMessage || liveSearch.candidates.length === 0) {
      const reason = liveSearch.errorMessage || '真实知识服务返回空结果，未检索到可用条文依据。';
      return {
        id,
        createdAt: `今天 ${hhmm}`,
        dataOrigin: 'live',
        liveServiceError: reason,
        category: params.category,
        industry: params.industry,
        subSectorLabel: params.subSectorLabel,
        specialtyName: params.specialtyName,
        constructionStage: params.constructionStage,
        queryText: params.queryText,
        queryDate: params.queryDate,
        useEnterpriseArchive: params.useEnterpriseArchive,
        enterpriseId: params.enterpriseId,
        enterpriseLookupStatus,
        enterpriseLookupNote,
        sampleId: 'custom',
        evidenceRefs: params.customPhotoUrl
          ? [
              {
                id: `ev-live-photo-${Date.now()}`,
                type: 'photo',
                label: '现场上传照片',
                url: params.customPhotoUrl,
                capturedAt: `今天 ${hhmm}`,
                isDemoSample: false,
                isCustomUpload: true,
                sourceNote: '现场上传证据',
              },
            ]
          : [],
        conciseAnswer: `【真实服务模式 · 依据未取得】${reason} 系统未带出本地演示依据，也未把预置话术当作已查证结果。`,
        applicableScopeAndPeriod: '依据未取得（请检查真实知识服务状态）',
        citations: [],
        knownFacts: [classifyUserPromptFact('kf-live-1', params.queryText || '未填写问题')],
        missingConditions: [
          '真实知识库依据未取得（请核查服务地址、网络状态或改由人工查阅官方正式文本）',
        ],
        inspectionMethods: [],
        pitfalls: [],
        illustrativeCases: [],
        rectificationAndRecheckAdvice: ['在取得可靠法规依据前，不生成自动判定或整改结论。'],
        preCheckList: [],
        candidateFindings: [],
      };
    }

    const firstCand = liveSearch.candidates[0];
    const detailRes = await getKnowledgeDetail(
      { snapshot: liveSearch.snapshot, ref: firstCand.ref },
      liveQuery,
      kConfig,
    );
    const liveDetail = detailRes.detail;

    if (!liveDetail) {
      const errMsg = detailRes.errorMessage || `已检索到候选 ${firstCand.ref}，但拉取原文详情失败，依据未取得。`;
      return {
        id,
        createdAt: `今天 ${hhmm}`,
        dataOrigin: 'live',
        liveServiceError: errMsg,
        category: params.category,
        industry: params.industry,
        subSectorLabel: params.subSectorLabel,
        specialtyName: params.specialtyName,
        constructionStage: params.constructionStage,
        queryText: params.queryText,
        queryDate: params.queryDate,
        useEnterpriseArchive: params.useEnterpriseArchive,
        enterpriseId: params.enterpriseId,
        enterpriseLookupStatus,
        enterpriseLookupNote,
        sampleId: 'custom',
        evidenceRefs: [],
        conciseAnswer: `【真实服务模式 · 原文未取得】${errMsg}`,
        applicableScopeAndPeriod: '原文详情未取得',
        citations: [],
        knownFacts: [classifyUserPromptFact('kf-live-detail-1', params.queryText || '未填写问题')],
        missingConditions: ['未能从真实知识服务读取条文原文，请重试或核对官方文本'],
        inspectionMethods: [],
        pitfalls: [],
        illustrativeCases: [],
        rectificationAndRecheckAdvice: ['原文未取得前不形成结论。'],
        preCheckList: [],
        candidateFindings: [],
      };
    }

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      dataOrigin: 'live',
      category: params.category,
      industry: params.industry,
      subSectorLabel: params.subSectorLabel,
      specialtyName: params.specialtyName,
      constructionStage: params.constructionStage,
      queryText: params.queryText,
      queryDate: params.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'custom',
      evidenceRefs: [],
      conciseAnswer: `已从真实知识服务（快照 ${liveDetail.snapshot}）检索到《${liveDetail.title}》，请结合原文适用条件与现场实测事实核对。`,
      applicableScopeAndPeriod: `${liveDetail.applicableScope} · ${liveDetail.versionLabel}`,
      citations: [
        {
          snapshot: liveDetail.snapshot,
          ref: liveDetail.ref,
          code: liveDetail.code,
          title: liveDetail.title,
          kind: liveDetail.kind,
          originalLocation: liveDetail.originalLocation,
          versionLabel: liveDetail.versionLabel,
        },
      ],
      knownFacts: [classifyUserPromptFact('kf-live-ok-1', params.queryText)],
      missingConditions: ['仍须结合现场实测记录与原始台账凭证由专业人员确认'],
      inspectionMethods: liveDetail.inspectionMethods || [],
      pitfalls: liveDetail.pitfalls || [],
      illustrativeCases: (liveDetail.illustrativeCases || []).map((c) => ({
        title: c.title,
        note: `${c.note}（${c.disclaimer}）`,
      })),
      rectificationAndRecheckAdvice: [
        liveDetail.rectificationGuidance,
        liveDetail.recheckGuidance,
      ].filter(Boolean),
      preCheckList: [],
      candidateFindings: [],
    };
  }

  // ---- 1. Query Type 1: 查法规 ("安全出口前堆放纸箱涉及哪些规定？") ----
  if (
    params.category === 'law' &&
    (params.sampleId === 'sample_exit_law' ||
      params.queryText.includes('安全出口') ||
      params.queryText.includes('纸箱') ||
      params.queryText.includes('疏散通道'))
  ) {
    const searchRes = await searchKnowledge({ query: '安全出口 纸箱 疏散通道', limit: 3 }, kConfig);
    const { detail } = await getKnowledgeDetail(
      { snapshot: searchRes.snapshot, ref: 'ref/law-safe-42-2' },
      '安全出口',
      kConfig,
    );

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      dataOrigin: 'demo',
      category: 'law',
      industry: params.industry,
      subSectorLabel: params.subSectorLabel,
      specialtyName: params.specialtyName,
      constructionStage: params.constructionStage,
      queryText: params.queryText,
      queryDate: params.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'sample_exit_law',
      evidenceRefs: [],
      conciseAnswer: isHypotheticalPrompt(params.queryText)
        ? '【假设情景分析 · 非现场事实】若现场出现安全出口前堆放纸箱情形，涉及《中华人民共和国安全生产法》第四十二条第二款（禁止占用、锁闭、封堵出口和疏散通道）；但不应直接套用《工贸企业重大事故隐患判定标准》第十一条（仅针对粉尘爆炸危险场所）。本分析仅作推演参考，不会计入现场已核事实。'
        : '安全出口前堆放纸箱涉及《中华人民共和国安全生产法》第四十二条第二款（禁止占用、锁闭、封堵生产经营场所或者员工宿舍的出口、疏散通道）。特别注意：不应直接套用《工贸企业重大事故隐患判定标准》第十一条（该条针对存在粉尘爆炸危险的工贸企业）；是否构成重大事故隐患，须结合场所类型与对应现行重大标准及现场事实单独核对。',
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
        classifyUserPromptFact('kf-law-1', params.queryText),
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

  // ---- 2. Query Type 2: 查方法 (Strictly respects params.industry — never routes chemical/power/construction into metal dust!) ----
  if (
    params.category === 'method' ||
    params.sampleId === 'sample_dust_method'
  ) {
    const isDustMethod =
      params.sampleId === 'sample_dust_method' ||
      (params.industry === 'industrial' &&
        (params.queryText.includes('抛光') ||
          params.queryText.includes('粉尘') ||
          params.queryText.includes('打磨') ||
          params.queryText.trim() === ''));

    if (!isDustMethod) {
      const refByIndustry: Partial<Record<IndustryKey, { ref: string; kw: string; checklist: { category: '现场核查项' | '台账资料项'; text: string }[] }>> = {
        chemical: {
          ref: 'ref/rule-chem-major-01',
          kw: '化工 联锁 冷却水 变更',
          checklist: [
            { category: '现场核查项', text: '核查反应装置 DCS 控温与 SIS 高高联锁测量元件是否独立、联锁是否处于正常投用状态' },
            { category: '现场核查项', text: '现场复核公用循环冷却水压力、温度与备用应急冷却阀门可用性' },
            { category: '台账资料项', text: '调阅：工艺安全 PID 图、SIS 旁路审批台账、MOC 工艺变更评估及安全阀泄放计算书' },
          ],
        },
        power: {
          ref: 'ref/rule-power-gb26860',
          kw: '电力 变电 停电 隔离 母差',
          checklist: [
            { category: '现场核查项', text: '逐项核对停电、验电、装设接地线及相邻带电间隔遮栏标识' },
            { category: '现场核查项', text: '双人核对二次安全措施票 CT 端子短接、母差保护支路退出压板与防误碰隔离' },
            { category: '台账资料项', text: '调阅：电气工作票、二次安全措施票、继保定值单与五防闭锁试验记录' },
          ],
        },
        construction: {
          ref: 'ref/rule-build-major-2024',
          kw: '建筑 塔吊 群塔 基坑 起重',
          checklist: [
            { category: '现场核查项', text: '按当前施工阶段核查群塔安全距离、力矩/回转限位器灵敏度及吊运下方警戒清场' },
            { category: '现场核查项', text: '核查深基坑顶边禁堆区（3m）执行情况及临边洞口防护连续性' },
            { category: '台账资料项', text: '调阅：危大工程专项施工方案、特种设备检验报告、特种作业证及第三方基坑监测日报' },
          ],
        },
        coal: {
          ref: 'ref/rule-coal-21-vent',
          kw: '煤矿 通风 机电 停送电',
          checklist: [
            { category: '现场核查项', text: '核查局部通风机双风机双电源自动切换及风电/瓦斯电闭锁功能可靠性' },
            { category: '现场核查项', text: '核对采区停送电隔离范围，严禁影响主/备局部通风供电回路' },
            { category: '台账资料项', text: '调阅：采区供电系统图、通风系统图、停送电审批票与双风机倒台试验台账' },
          ],
        },
        venue_special: {
          ref: 'ref/law-fire-16-1',
          kw: '消防 灭火器 安全出口',
          checklist: [
            { category: '现场核查项', text: '检查疏散通道、安全出口畅通情况，严禁锁闭、封堵或违规设置防盗铁栅栏' },
            { category: '现场核查项', text: '近景核对灭火器压力表绿区、消火栓水压及应急照明通电状态' },
            { category: '台账资料项', text: '调阅：消防设施月度巡检记录、动火与用电管理台账及疏散演练记录' },
          ],
        },
      };

      const matchedDomain = refByIndustry[params.industry];
      const searchRes = await searchKnowledge(
        { query: matchedDomain?.kw || params.queryText, limit: 3 },
        params.knowledgeConfig,
      );
      const detailRes = matchedDomain
        ? await getKnowledgeDetail(
            { snapshot: searchRes.snapshot, ref: matchedDomain.ref },
            matchedDomain.kw,
            params.knowledgeConfig,
          )
        : { detail: null, errorMessage: undefined };
      const detail = detailRes.detail;
      const contextLabel = [params.subSectorLabel, params.specialtyName, params.constructionStage]
        .filter(Boolean)
        .join(' · ');

      return {
        id,
        createdAt: `今天 ${hhmm}`,
        dataOrigin: 'demo',
        category: 'method',
        industry: params.industry,
        subSectorLabel: params.subSectorLabel,
        specialtyName: params.specialtyName,
        constructionStage: params.constructionStage,
        queryText: params.queryText,
        queryDate: params.queryDate,
        useEnterpriseArchive: params.useEnterpriseArchive,
        enterpriseId: params.enterpriseId,
        enterpriseLookupStatus,
        enterpriseLookupNote,
        sampleId: 'custom',
        evidenceRefs: [],
        conciseAnswer: detail
          ? `已按当前专业上下文${contextLabel ? `（${contextLabel}）` : ''}匹配《${detail.title}》排查要点与待查资料清单。下方核查项仅用于行前准备，不会计入已发现隐患。`
          : `已保留当前行业与专业上下文${contextLabel ? `（${contextLabel}）` : ''}。当前本地知识库暂未收录该细分专业专属标准原文，请先结合企业工艺档案与官方现行行业规范核对，系统不编造条文。`,
        applicableScopeAndPeriod: detail
          ? `${detail.applicableScope} · ${detail.versionLabel}`
          : `${contextLabel || params.industry} · 专属标准待接入或人工补充`,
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
          classifyUserPromptFact(
            'kf-m-ind-1',
            `${params.queryText}${contextLabel ? `（专业范围：${contextLabel}）` : ''}`,
          ),
          ...(matchedEnt
            ? matchedEnt.enterprisePolicies.map((p, i) => ({
                id: `kf-mp-ind-${i}`,
                text: p,
                kind: 'enterprise_policy' as const,
                sourceLabel: `企业制度 · ${matchedEnt.name}`,
              }))
            : []),
        ],
        missingConditions: [
          '尚未提供现场工艺/设备运行实测数据与最新台账原件',
          ...(detail ? [] : ['当前演示知识库缺少该细分专业专属标准全文，待接入真实知识服务后核对']),
        ],
        inspectionMethods: detail?.inspectionMethods || [
          '先核对企业适用工艺/设施清单、当前运行工况及变更记录。',
          '对照行业现行强制性标准逐项现场核验，区分可见事实与待补材料。',
        ],
        pitfalls: detail?.pitfalls || [
          '切勿跨行业混用不适用条款或将未查对象直接视为安全。',
        ],
        illustrativeCases: [],
        rectificationAndRecheckAdvice: detail
          ? [detail.rectificationGuidance, detail.recheckGuidance]
          : ['核实确属隐患后，按责任部门、整改期限与验证证据闭环管理。'],
        preCheckList: (matchedDomain?.checklist || [
          { category: '现场核查项', text: '现场核对核心设备/作业边界、防护设施与安全标识现状' },
          { category: '台账资料项', text: '调阅该专业最新检验检测报告、操作规程与变更审批记录' },
        ]).map((row, idx) => ({
          id: `pcl-ind-${idx + 1}`,
          category: row.category,
          text: row.text,
          checked: false,
          isPreCheckOnly: true as const,
        })),
        candidateFindings: [],
      };
    }

    const searchRes = await searchKnowledge(
      { query: '金属抛光 粉尘 重大事故隐患', limit: 3 },
      params.knowledgeConfig,
    );
    const { detail } = await getKnowledgeDetail(
      { snapshot: searchRes.snapshot, ref: 'ref/rule-ind-10-11' },
      '粉尘',
      params.knowledgeConfig,
    );

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      dataOrigin: 'demo',
      category: 'method',
      industry: 'industrial',
      subSectorLabel: params.subSectorLabel,
      specialtyName: params.specialtyName,
      queryText: params.queryText,
      queryDate: params.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'sample_dust_method',
      evidenceRefs: [],
      conciseAnswer:
        '检查金属抛光企业前，应先辨识打磨物料（如铝、镁等）是否属于可燃爆粉尘。若属于粉尘爆炸危险场所，须对照《工贸企业重大事故隐患判定标准》（应急管理部令第10号）第十一条，重点核查建筑结构、除尘系统控爆与锁气卸灰、防爆电气及班后粉尘清扫落实情况，并同步调阅制度、辨识清单、除尘设计验收和清扫记录。下方已整理待查清单供现场核对。',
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
        classifyUserPromptFact('kf-m-1', `拟检查金属抛光企业：${params.queryText}`),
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
        label: '已上传现场照片',
        url: params.customPhotoUrl,
        capturedAt: `今天 ${hhmm}`,
        isDemoSample: false,
        isCustomUpload: true,
        sourceNote: '暂不支持自动识图，请人工记录画面可见事实',
      };
      return {
        id,
        createdAt: `今天 ${hhmm}`,
        category: 'photo',
        industry: params.industry,
        queryText: params.queryText || '现场照片咨询',
        queryDate: params.queryDate,
        useEnterpriseArchive: params.useEnterpriseArchive,
        enterpriseId: params.enterpriseId,
        enterpriseLookupStatus,
        enterpriseLookupNote,
        sampleId: 'custom',
        evidenceRefs: [customEv],
        conciseAnswer:
          '当前环境暂未接通自动识图能力，无法直接解析自定义图片内容。请先人工描述画面中可确认的现场情况，再检索适用法规或转为检查草稿留存。',
        applicableScopeAndPeriod: '待补充现场情景与适用行业后匹配对应法规',
        citations: [],
        knownFacts: [
          {
            id: 'kf-custom-1',
            text: '已接收 1 张现场照片（转入检查时可一并作为证据保存）',
            kind: 'verified_fact',
            sourceLabel: '用户上传',
          },
        ],
        missingConditions: [
          '请人工补充照片中的场所位置、可见问题与现场情况',
          '需明确适用行业及待核查的具体条件',
        ],
        inspectionMethods: ['建议拍摄全景定位图与关键部位近景图，并按行业在知识库检索对应条文。'],
        pitfalls: ['请以现场实测与近景证据为准，避免仅凭远景推断。'],
        illustrativeCases: [],
        rectificationAndRecheckAdvice: ['请先人工核实事实并补充依据后再决定是否立项整改。'],
        preCheckList: [],
        candidateFindings: [],
      };
    }

    // Built-in Demo Sample Photo A (Case A)
    const searchRes = await searchKnowledge({ query: '安全出口 灭火器', limit: 4 }, kConfig);
    const exitDetail = (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: 'ref/law-safe-42-2' }, '安全出口', kConfig)).detail;
    const fireDetail = (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: 'ref/law-fire-16-1' }, '灭火器', kConfig)).detail;

    const sampleEv: EvidenceRef = {
      id: 'ev-sample-exit-photo',
      type: 'photo',
      label: '车间东侧安全出口全景图（示例照片）',
      url: '/images/workshop-before.jpg',
      capturedAt: `今天 ${hhmm}`,
      isDemoSample: true,
      sourceNote: '示例全景照片，用于展示画面可见事实与待核查缺口的区分',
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
        '画面中可见两处需关注线索：① 绿色安全出口门前堆放纸箱占用疏散区域（涉及《安全生产法》第四十二条第二款，不适用工贸第11条粉尘条款判重）；② 右侧墙面灭火器侧前方有货箱靠近，但仅凭全景照片无法判断灭火器压力是否不足或在有效期内，须到现场补拍压力表近景核实。',
      applicableScopeAndPeriod: '工贸 / 通用生产场所 · 现行有效法规',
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

  // ---- 4. Query Type 4: 企业情况分析 (Dynamic form generated strictly from matched scenario/clause!) ----
  if (params.category === 'enterprise_fact') {
    const qText = (params.queryText || '').trim();
    const isCoalScenario =
      params.sampleId === 'sample_coal_window' ||
      Boolean(params.coalInput) ||
      /煤矿|产量|万吨|超能力|产能|井工|露天/.test(qText);
    const isDustScenario =
      !isCoalScenario &&
      (params.sampleId === 'sample_dust_criterion' ||
        Boolean(params.dustInput) ||
        /粉尘|抛光|除尘|铝镁|涉爆/.test(qText));

    if (isCoalScenario) {
      const coalInput: CoalWindowInput = params.coalInput || {
        mineType: qText.includes('露天') ? 'opencast' : 'underground',
        queryDate: params.queryDate || '2026-10-15',
        ratedAnnualCapacity: 300,
        augOutput: 28.0,
        sepOutput: 31.2,
        octOutput: null,
        caliberVerified: true,
        capacityUnchanged: true,
      };

      const evaluation = evaluateCoalProductionWindow(coalInput);
      const searchRes = await searchKnowledge(
        {
          query: evaluation.applicableRuleVersion === 'order_4_2020' ? '煤矿 4号令 2020' : '煤矿 21号令 30% 季度',
          limit: 3,
        },
        kConfig,
      );
      const targetRef =
        evaluation.applicableRuleVersion === 'order_4_2020' ? 'ref/rule-coal-04-04' : 'ref/rule-coal-21-04';
      const ruleDetail = (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: targetRef }, targetRef, kConfig)).detail;

      const coalEv: EvidenceRef = {
        id: `ev-coal-window-${Date.now()}`,
        type: 'ledger_record',
        label: `清河煤矿 ${evaluation.windowLabel} 产量核对记录`,
        capturedAt: `今天 ${hhmm}`,
        isDemoSample: true,
        sourceNote: `8月=${coalInput.augOutput ?? '待补'}，9月=${coalInput.sepOutput ?? '待补'}，10月=${coalInput.octOutput ?? '待补'}（万吨）`,
      };

      return {
        id,
        createdAt: `今天 ${hhmm}`,
        category: 'enterprise_fact',
        industry: 'coal',
        queryText: qText || '某井工煤矿一个月产量 31.2 万吨，能确认构成重大事故隐患吗？',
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
            text: `对象类型：${coalInput.mineType === 'underground' ? '井工煤矿' : '露天煤矿'}（清河煤矿）；核定年产能 ${coalInput.ratedAnnualCapacity} 万吨${coalInput.capacityUnchanged ? '（期间未变）' : '（期间变更待核）'}`,
            kind: 'verified_fact',
            sourceLabel: '核查参数',
          },
          {
            id: 'kf-b-2',
            text: `窗口各月产量：8月 ${coalInput.augOutput ?? '待补'} 万吨、9月 ${coalInput.sepOutput ?? '待补'} 万吨、10月 ${coalInput.octOutput ?? '待补'} 万吨（${coalInput.caliberVerified ? '取值口径已核实' : '口径待核实'}）`,
            kind: 'verified_fact',
            sourceLabel: params.useEnterpriseArchive ? '企业台账与参数输入' : '手动输入',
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
        dynamicFormType: 'coal_window',
        dynamicFormTitle: '补充关键条件：煤矿产能与连续三个自然月产量',
        dynamicFormSubtitle: '根据当前问题命中的“煤矿超能力生产”判定条款动态生成，补齐后可重新核对。',
        coalEvaluation: evaluation,
        coalInput,
      };
    }

    if (isDustScenario) {
      const dustInput: DustCriterionInput = params.dustInput || {
        isExplosiveDustSite: /铝镁|金属抛光|涉爆|可燃性粉尘/.test(qText) ? 'yes' : 'unknown',
        dustCollectorType: 'unknown',
        sharedAcrossIncompatibleDusts: 'unknown',
        dustCleaningRecordOk: 'unknown',
      };

      const dustEval = evaluateDustCriterion(dustInput);
      const searchRes = await searchKnowledge({ query: '粉尘 涉爆 工贸 第十一条', limit: 3 }, kConfig);
      const ruleDetail = (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: 'ref/rule-ind-10-11' }, '粉尘', kConfig)).detail;

      return {
        id,
        createdAt: `今天 ${hhmm}`,
        dataOrigin: 'demo',
        category: 'enterprise_fact',
        industry: 'industrial',
        subSectorLabel: params.subSectorLabel,
        specialtyName: params.specialtyName,
        queryText: qText || '金属抛光车间使用干式除尘器，构成重大事故隐患吗？',
        queryDate: params.queryDate || '2026-10-15',
        useEnterpriseArchive: params.useEnterpriseArchive,
        enterpriseId: params.enterpriseId,
        enterpriseLookupStatus,
        enterpriseLookupNote,
        sampleId: 'sample_dust_criterion',
        evidenceRefs: [],
        conciseAnswer: dustEval.conclusion,
        applicableScopeAndPeriod: ruleDetail
          ? `${ruleDetail.applicableScope} · ${ruleDetail.versionLabel}`
          : '存在粉尘爆炸危险的工贸企业 · 现行有效',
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
          classifyUserPromptFact('kf-dust-1', qText || '金属抛光车间使用干式除尘器'),
          ...(matchedEnt && matchedEnt.enterprisePolicies.length > 0
            ? [
                {
                  id: 'kf-dust-pol',
                  text: matchedEnt.enterprisePolicies[0],
                  kind: 'enterprise_policy' as const,
                  sourceLabel: `企业制度 · ${matchedEnt.name}`,
                },
              ]
            : []),
        ],
        missingConditions: dustEval.missingFacts,
        inspectionMethods: ruleDetail?.inspectionMethods || [],
        pitfalls: ruleDetail?.pitfalls || [],
        illustrativeCases: (ruleDetail?.illustrativeCases || []).map((c) => ({
          title: c.title,
          note: `${c.note}（${c.disclaimer}）`,
        })),
        rectificationAndRecheckAdvice: [
          dustEval.scopeBoundaryNote,
          ruleDetail?.recheckGuidance || '需核验除尘器控爆设计、防爆检验报告及现场清扫记录。',
        ],
        preCheckList: [],
        candidateFindings:
          dustEval.status === 'triggers_major_review'
            ? [
                {
                  id: 'cand-dust-1',
                  title: '涉爆粉尘除尘系统命中工贸第十一条判定条件（建议现场复核）',
                  proposedLevel: 'major',
                  visibleFacts: dustEval.calculationSteps,
                  missingConditions: ['须现场核对除尘系统设计图纸、防爆检验报告与实景照片'],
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
                  rectificationHint: '立即停用不符合控爆要求的除尘系统，按规范加装泄爆/抑爆等控爆装置或改为湿式除尘。',
                  recheckMode: 'record_audit',
                },
              ]
            : [],
        dynamicFormType: 'dust_criterion',
        dynamicFormTitle: '补充关键条件：涉爆粉尘除尘系统判定要素',
        dynamicFormSubtitle: '根据当前问题命中的《工贸企业重大事故隐患判定标准》第十一条动态生成。',
        dustInput,
        dustEvaluation: dustEval,
      };
    }

    // Generic enterprise situation analysis (NO hardcoded coal form!)
    const genSearch = await searchKnowledge({ query: qText || '重大事故隐患', limit: 3 }, kConfig);
    const firstCand = genSearch.candidates[0];
    const firstDetail = firstCand
      ? (await getKnowledgeDetail({ snapshot: genSearch.snapshot, ref: firstCand.ref }, qText, kConfig)).detail
      : null;
    const supp = (params.genericSupplementNote || '').trim();

    return {
      id,
      createdAt: `今天 ${hhmm}`,
      dataOrigin: 'demo',
      category: 'enterprise_fact',
      industry: params.industry,
      subSectorLabel: params.subSectorLabel,
      specialtyName: params.specialtyName,
      constructionStage: params.constructionStage,
      queryText: qText,
      queryDate: params.queryDate,
      useEnterpriseArchive: params.useEnterpriseArchive,
      enterpriseId: params.enterpriseId,
      enterpriseLookupStatus,
      enterpriseLookupNote,
      sampleId: 'custom',
      evidenceRefs: [],
      conciseAnswer: supp
        ? `已结合你补充的现场情况重新核对。${firstDetail ? `参考条文《${firstDetail.title}》，` : ''}当前仍建议由安全专业人员核实原件记录与现场实测条件后再下定性结论。`
        : firstDetail
          ? `已检索到相关条文《${firstDetail.title}》。仅凭当前一句话描述尚不足以直接判定，请先在下方补充企业工艺、现场实测数据或台账事实。`
          : '暂未匹配到现行直接对应的判定条款，请在下方补充更具体的行业工艺、设备参数与时间范围后重新核对。',
      applicableScopeAndPeriod: firstDetail
        ? `${firstDetail.applicableScope} · ${firstDetail.versionLabel}`
        : '待核（请补充具体行业与情景）',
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
        classifyUserPromptFact('kf-ef-gen-1', qText),
        ...(supp
          ? [
              {
                id: 'kf-ef-gen-2',
                text: `补充核对事实：${supp}`,
                kind: 'user_prompt' as const,
                sourceLabel: '补充条件表单（待现场核实）',
              },
            ]
          : []),
      ],
      missingConditions: supp
        ? ['建议继续核实对应的原始检验报告、运行记录或现场实测数据']
        : ['需补充所属具体行业/工艺类型、关键设备参数或时间窗口数据'],
      inspectionMethods: firstDetail?.inspectionMethods || [],
      pitfalls: firstDetail?.pitfalls || [],
      illustrativeCases: [],
      rectificationAndRecheckAdvice: firstDetail
        ? [firstDetail.rectificationGuidance, firstDetail.recheckGuidance]
        : ['请结合现行正式法规原文进行核查。'],
      preCheckList: [],
      candidateFindings: [],
      dynamicFormType: 'generic_facts',
      dynamicFormTitle: '补充核对信息',
      dynamicFormSubtitle: '围绕当前问题补充企业实际工艺、数值或核查时间范围后可再次核对。',
      genericSupplementNote: supp,
    };
  }

  // ---- Generic fallback (No fabricated laws or fake records!) ----
  const searchRes = await searchKnowledge({ query: params.queryText, limit: 3 }, kConfig);
  const firstCand = searchRes.candidates[0];
  const firstDetail = firstCand
    ? (await getKnowledgeDetail({ snapshot: searchRes.snapshot, ref: firstCand.ref }, params.queryText, kConfig)).detail
    : null;

  return {
    id,
    createdAt: `今天 ${hhmm}`,
    dataOrigin: 'demo',
    category: params.category,
    industry: params.industry,
    subSectorLabel: params.subSectorLabel,
    specialtyName: params.specialtyName,
    constructionStage: params.constructionStage,
    queryText: params.queryText,
    queryDate: params.queryDate,
    useEnterpriseArchive: params.useEnterpriseArchive,
    enterpriseId: params.enterpriseId,
    enterpriseLookupStatus,
    enterpriseLookupNote,
    sampleId: 'custom',
    evidenceRefs: [],
    conciseAnswer: firstDetail
      ? `已检索到相关条文《${firstDetail.title}》，请结合原文及现场实际情况核对。`
      : '暂未匹配到直接对应的法规条文，请调整关键词重新检索，或查阅现行正式文本。',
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
    knownFacts: [classifyUserPromptFact('kf-gen-1', params.queryText)],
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
