import type { CoalWindowEvaluation, CoalWindowInput } from '../types';

/**
 * Scaled-integer arithmetic (2 decimal places -> multiply by 100) to eliminate
 * IEEE-754 floating-point drift on boundary comparisons such as 28 + 31.2 + 30.8 === 90.0.
 */
function toScaledInt(val: number): number {
  return Math.round(val * 100);
}

function fromScaledInt(scaled: number): number {
  return Math.round(scaled) / 100;
}

export const ORDER_21_EFFECTIVE_DATE = '2026-07-01';

/**
 * Standalone, deterministic demo rule evaluator for Case B (Fictional Underground Coal Mine).
 * Formal production rules MUST come from versioned Knowledge Engine responses; this module
 * is strictly isolated for verifiable frontend demonstration and boundary testing.
 */
export function evaluateCoalProductionWindow(input: CoalWindowInput): CoalWindowEvaluation {
  const {
    mineType,
    queryDate,
    ratedAnnualCapacity,
    augOutput,
    sepOutput,
    octOutput,
    caliberVerified,
    capacityUnchanged,
  } = input;

  const isOrder21Active = queryDate >= ORDER_21_EFFECTIVE_DATE;

  // 1. Check historical 2025 version (Order No. 4, 2020) vs 2026 version (Order No. 21)
  if (!isOrder21Active) {
    const monthlyThresholdScaled = Math.round(toScaledInt(ratedAnnualCapacity) * 0.1);
    const monthlyThreshold = fromScaledInt(monthlyThresholdScaled);
    const knownMonths = [
      { label: '8月', val: augOutput },
      { label: '9月', val: sepOutput },
      { label: '10月', val: octOutput },
    ].filter((m): m is { label: string; val: number } => m.val !== null);

    const exceeded = knownMonths.filter((m) => toScaledInt(m.val) > monthlyThresholdScaled);

    return {
      applicableRuleVersion: 'order_4_2020',
      ruleTitle: '《煤矿重大事故隐患判定标准》（应急管理部令第4号，2020年旧版）第四条第一项',
      effectiveDate: '2021-01-01 至 2026-06-30（历史适用版本）',
      windowLabel: `历史查询日期 ${queryDate}（按旧版单月口径核对）`,
      thresholdValue: monthlyThreshold,
      thresholdFormula: `旧版第4号令单月阈值 = 核定年产能 ${ratedAnnualCapacity} 万吨 × 10% = ${monthlyThreshold} 万吨`,
      totalValue: null,
      status: exceeded.length > 0 ? 'exceeds_threshold' : 'within_threshold',
      conclusion:
        exceeded.length > 0
          ? `按查询日期 ${queryDate} 对应的旧版第4号令口径，${exceeded.map((e) => `${e.label}（${e.val} 万吨）`).join('、')} 超过单月 10% 阈值（${monthlyThreshold} 万吨），提示进入专业复核。注意：2026年7月1日起已施行第21号令，不可将旧版单月口径混用于2026年7月后的新窗口。`
          : `按查询日期 ${queryDate} 对应的旧版第4号令单月 10% 阈值（${monthlyThreshold} 万吨）核对，已填月份未超过该阈值。`,
      scopeBoundaryNote:
        '本结论仅按历史查询日期对应的旧版第4号令（单月 10%）口径试算，不适用于 2026年7月1日后的第21号令窗口，亦不可推导全年合规。',
      calculationSteps: [
        `1. 查询日期 ${queryDate} 早于 2026-07-01，适用历史版本《煤矿重大事故隐患判定标准》（应急管理部令第4号）。`,
        `2. 核定年产能 ${ratedAnnualCapacity} 万吨 × 10% = 单月阈值 ${monthlyThreshold} 万吨。`,
        ...knownMonths.map(
          (m) =>
            `3. ${m.label}实产 ${m.val} 万吨 ${toScaledInt(m.val) > monthlyThresholdScaled ? '>' : '≤'} ${monthlyThreshold} 万吨。`,
        ),
      ],
      missingFacts: [
        ...(!caliberVerified ? ['需核实产量取值口径（剔除外购煤、洗选调入煤）'] : []),
        ...(!capacityUnchanged ? ['需确认核查期间核定产能是否发生变更'] : []),
        ...(octOutput === null ? ['10月产量尚未补充（旧版按单月判定，但仍需补齐完整台账）'] : []),
      ],
      dataSources: [
        `虚构演示档案 · 核定年产能 ${ratedAnnualCapacity} 万吨`,
        '依据：应急管理部令第4号（2020年12月发布，2021年1月1日施行）',
      ],
    };
  }

  // 2. Order No. 21 (effective 2026-07-01) — Opencast mines do NOT use the underground quarterly 30% clause
  if (mineType === 'opencast') {
    return {
      applicableRuleVersion: 'not_applicable_opencast',
      ruleTitle: '《煤矿重大事故隐患判定标准》（应急管理部令第21号，2026年7月1日起施行）第四条第一项',
      effectiveDate: '2026-07-01 起施行',
      windowLabel: '2026年8月—10月（露天煤矿）',
      thresholdValue: null,
      thresholdFormula: '第21号令第四条第一项“季度（连续三个自然月）超过核定产能 30%”仅适用于井工煤矿，露天煤矿不沿用该季度条件。',
      totalValue: null,
      status: 'rule_not_applicable',
      conclusion:
        '当前对象为【露天煤矿】，不得沿用应急管理部令第21号中“井工煤矿季度超过核定生产能力 30%”的条件直接判定。露天煤矿超能力判定需单独核对全年超过核定（设计）生产能力 110% 等适用条款及对应事实。',
      scopeBoundaryNote: '露天煤矿与井工煤矿适用条件不同；仅就所选矿井类型与条款作出边界说明，不推导全年合规。',
      calculationSteps: [
        `1. 查询日期 ${queryDate} ≥ 2026-07-01，适用应急管理部令第21号。`,
        '2. 核对对象类型为露天煤矿，不适用“井工煤矿季度超过 30%”子条件。',
        `3. 若核查全年超能力，需另行核对全年原煤产量是否超过 ${fromScaledInt(Math.round(toScaledInt(ratedAnnualCapacity) * 1.1))} 万吨（110%）。`,
      ],
      missingFacts: ['需补充全年累计自产原煤台账及露天煤矿专项剥采/产能核定文件'],
      dataSources: [
        '应急管理部令第21号（2026年7月1日施行）第四条第一项',
      ],
    };
  }

  // 3. Order No. 21 (2026-07-01+) — Underground Coal Mine, 3 consecutive calendar months > 30%
  const thresholdScaled = Math.round(toScaledInt(ratedAnnualCapacity) * 0.3);
  const thresholdValue = fromScaledInt(thresholdScaled);

  const missingFacts: string[] = [];
  if (!capacityUnchanged) missingFacts.push('需确认 2026年8—10月 期间核定年产能是否发生变更');
  if (!caliberVerified) missingFacts.push('需核实各月自产原煤口径（剔除外购煤、库存调整）');
  if (augOutput === null) missingFacts.push('缺少 2026年8月 自产原煤产量（严禁按零处理）');
  if (sepOutput === null) missingFacts.push('缺少 2026年9月 自产原煤产量（严禁按零处理）');
  if (octOutput === null) missingFacts.push('缺少 2026年10月 自产原煤产量（严禁按零处理，亦不得仅因9月超过30万吨直接判定）');

  const dataSources = [
    `虚构样例：清河井工煤矿（核定年产能 ${ratedAnnualCapacity} 万吨，期间未变，口径已核实）`,
    `2026年8月：${augOutput !== null ? `${augOutput} 万吨（调度月报 QH-2026-08）` : '待补充'}`,
    `2026年9月：${sepOutput !== null ? `${sepOutput} 万吨（调度月报 QH-2026-09）` : '待补充'}`,
    `2026年10月：${octOutput !== null ? `${octOutput} 万吨（调度月报 QH-2026-10）` : '未知 / 待补充'}`,
    '依据：应急管理部令第21号第四条第一项 + 国家矿山安监局关于“季度”按连续三个自然月核算的答复（2026-08-27）',
  ];

  // Missing any month in the 3-month window -> MUST NOT assume 0 and MUST NOT conclude major hazard!
  if (augOutput === null || sepOutput === null || octOutput === null) {
    return {
      applicableRuleVersion: 'order_21_2026',
      ruleTitle: '《煤矿重大事故隐患判定标准》（应急管理部令第21号）第四条第一项',
      effectiveDate: '2026-07-01 起施行',
      windowLabel: '2026年8月—10月（连续三个自然月）',
      thresholdValue,
      thresholdFormula: `井工煤矿连续三个自然月阈值 = 核定年产能 ${ratedAnnualCapacity} 万吨 × 30% = ${thresholdValue} 万吨`,
      totalValue: null,
      status: 'missing_data',
      conclusion:
        '【尚不能确认构成重大事故隐患】按 2026年7月1日起施行的应急管理部令第21号，井工煤矿季度超能力按连续三个自然月合计超过核定年产能 30%（即 90.0 万吨）判定。当前 10 月产量未知，既不能按零处理，也不能仅凭 9 月单月 31.2 万吨超过 30 万吨直接判定，请先补充 10 月核实产量。',
      scopeBoundaryNote:
        '当前处于纯咨询分析阶段，未创建任何检查单或隐患记录；仅针对 2026年8—10月 窗口及该项条件核对，不推导全年合规。',
      calculationSteps: [
        `1. 查询日期 ${queryDate} ≥ 2026-07-01，适用应急管理部令第21号第四条第一项（井工煤矿连续三个自然月 > 核定产能 30%）。`,
        `2. 窗口阈值：${ratedAnnualCapacity} × 30% = ${thresholdValue} 万吨。`,
        `3. 已获知：8月 ${augOutput ?? '未知'} 万吨、9月 ${sepOutput ?? '未知'} 万吨、10月 ${octOutput ?? '未知'} 万吨。`,
        '4. 因窗口内存在缺失月份，暂停合计判定，等待补齐缺失月份原始产量记录。',
      ],
      missingFacts,
      dataSources,
    };
  }

  const totalScaled = toScaledInt(augOutput) + toScaledInt(sepOutput) + toScaledInt(octOutput);
  const totalValue = fromScaledInt(totalScaled);
  const diffScaled = totalScaled - thresholdScaled;
  const diffValue = fromScaledInt(Math.abs(diffScaled));

  if (totalScaled > thresholdScaled) {
    return {
      applicableRuleVersion: 'order_21_2026',
      ruleTitle: '《煤矿重大事故隐患判定标准》（应急管理部令第21号）第四条第一项',
      effectiveDate: '2026-07-01 起施行',
      windowLabel: '2026年8月—10月（连续三个自然月）',
      thresholdValue,
      thresholdFormula: `井工煤矿连续三个自然月阈值 = ${ratedAnnualCapacity} × 30% = ${thresholdValue} 万吨`,
      totalValue,
      status: 'exceeds_threshold',
      conclusion: `【本窗口超过该项阈值】2026年8—10月三个自然月合计产量 ${totalValue} 万吨，超过核定年产能 30% 阈值（${thresholdValue} 万吨）计 ${diffValue} 万吨。在口径已核实且产能未变前提下，已触及第21号令第四条第一项条件，建议进入专业复核（当前仅咨询，未自动建单）。`,
      scopeBoundaryNote:
        '本结论仅针对 2026年8—10月 这一连续三个自然月窗口及“井工煤矿季度超 30%”单项条件；历史产量超限事实须通过原始计量凭证与产能治理材料核查，不可用整改照片抹去。',
      calculationSteps: [
        `1. 适用版本：应急管理部令第21号（2026-07-01 起施行）第四条第一项（井工煤矿连续三个自然月 > 30%）。`,
        `2. 窗口阈值：${ratedAnnualCapacity} × 30% = ${thresholdValue} 万吨。`,
        `3. 三个月合计：${augOutput} + ${sepOutput} + ${octOutput} = ${totalValue} 万吨。`,
        `4. 精度比较：${totalValue} 万吨 > ${thresholdValue} 万吨（超出 ${diffValue} 万吨），超过该窗口阈值，建议专业复核。`,
      ],
      missingFacts,
      dataSources,
    };
  }

  if (totalScaled === thresholdScaled) {
    return {
      applicableRuleVersion: 'order_21_2026',
      ruleTitle: '《煤矿重大事故隐患判定标准》（应急管理部令第21号）第四条第一项',
      effectiveDate: '2026-07-01 起施行',
      windowLabel: '2026年8月—10月（连续三个自然月）',
      thresholdValue,
      thresholdFormula: `井工煤矿连续三个自然月阈值 = ${ratedAnnualCapacity} × 30% = ${thresholdValue} 万吨（判定条件为“超过”，不含等于）`,
      totalValue,
      status: 'at_threshold',
      conclusion: `【正好等于阈值，未超过该窗口阈值】2026年8—10月合计产量正好为 ${totalValue} 万吨，等于核定年产能 30%（${thresholdValue} 万吨）。按标准“超过 30%”的严格边界，本窗口尚未超过该项阈值，但已压线，建议重点关注后续月份及口径复核。`,
      scopeBoundaryNote:
        '仅就 2026年8—10月 窗口及该项季度条件给出未超限结论，不能推导全年或其他相邻三个自然月窗口（如 9—11月）合规。',
      calculationSteps: [
        `1. 适用版本：应急管理部令第21号（2026-07-01 起施行）第四条第一项。`,
        `2. 窗口阈值：${ratedAnnualCapacity} × 30% = ${thresholdValue} 万吨（须严格“超过”）。`,
        `3. 三个月合计：${augOutput} + ${sepOutput} + ${octOutput} = ${totalValue} 万吨。`,
        `4. 边界精度比较：${totalValue} 万吨 = ${thresholdValue} 万吨（未超过阈值，属压线临界）。`,
      ],
      missingFacts,
      dataSources,
    };
  }

  return {
    applicableRuleVersion: 'order_21_2026',
    ruleTitle: '《煤矿重大事故隐患判定标准》（应急管理部令第21号）第四条第一项',
    effectiveDate: '2026-07-01 起施行',
    windowLabel: '2026年8月—10月（连续三个自然月）',
    thresholdValue,
    thresholdFormula: `井工煤矿连续三个自然月阈值 = ${ratedAnnualCapacity} × 30% = ${thresholdValue} 万吨`,
    totalValue,
    status: 'within_threshold',
    conclusion: `【未超过该窗口阈值】2026年8—10月合计产量 ${totalValue} 万吨，低于核定年产能 30% 阈值（${thresholdValue} 万吨）计 ${diffValue} 万吨，按第21号令第四条第一项该窗口未超过季度超能力阈值。`,
    scopeBoundaryNote:
      '本结论仅适用于 2026年8—10月 连续三个自然月窗口及该项季度条件，不能推导全年原煤产量（110% 红线）或其他窗口合规。',
    calculationSteps: [
      `1. 适用版本：应急管理部令第21号（2026-07-01 起施行）第四条第一项。`,
      `2. 窗口阈值：${ratedAnnualCapacity} × 30% = ${thresholdValue} 万吨。`,
      `3. 三个月合计：${augOutput} + ${sepOutput} + ${octOutput} = ${totalValue} 万吨。`,
      `4. 精度比较：${totalValue} 万吨 < ${thresholdValue} 万吨（余量 ${diffValue} 万吨），未超过该窗口阈值。`,
    ],
    missingFacts,
    dataSources,
  };
}
