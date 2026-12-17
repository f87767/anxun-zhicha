import type { Capabilities, Message, Ref, Result, Task } from '../types/swaProtocol.ts';
import {
  evaluateCompareEvidence,
  evaluateTurnDelivery,
  type CompareEvidenceEvaluation,
} from '../services/swaClient.ts';
import {
  classifyAndGroupWarnings,
  detectCompletenessBanner,
  type CompletenessBannerInfo,
  type GroupedNotice,
} from './noticeSystem.ts';

/**
 * Unified Message Presentation View-Model Builder (Section 二.3, 三 & 四).
 *
 * Transforms raw `(task, msg, capabilities, isLiveBuild)` into a single deterministic
 * presentation model consumed identically by wide thread, narrow assistant rail, mobile view,
 * and historical tasks — eliminating scattered ad-hoc string rules across components.
 */

export type KnownResultKind = Result['kind'];

const KNOWN_RESULT_KINDS = new Set<string>([
  'answer',
  'quote',
  'compare',
  'clarify',
  'missing',
  'draft',
  'exported',
  'stopped',
  'failed',
]);

export type MissingCauseKind =
  | 'only_catalog'
  | 'version_not_found'
  | 'no_permission'
  | 'insufficient_evidence'
  | 'unverified_model'
  | 'general';

export interface MissingGuidance {
  cause: MissingCauseKind;
  badgeLabel: string;
  title: string;
  impact: string;
  nextStep: string;
}

export interface ExportVerificationView {
  status: 'verified' | 'generating' | 'unverified';
  exportItem?: Task['exports'][number];
  reason?: string;
}

export interface RefGradePresentation {
  grade: Ref['grade'];
  valid: boolean;
  label: string;
  canClaimFullQuote: boolean;
  tone: 'success' | 'warning' | 'neutral' | 'danger';
}

export interface MessagePresentation {
  msgKey: string;
  kind: KnownResultKind | 'legacy' | 'unknown';
  rawKind?: string;
  isLegacy: boolean;
  isUnknownKind: boolean;
  /** True for legacy (!msg.result) or unknown future result.kind -> conservative read-only actions only! */
  isConservativeReadOnly: boolean;
  /** True when non-stopped/non-failed assistant message arrived with empty text while busy=false (NEVER treat as success!) */
  isEmptyAnomaly: boolean;
  /** Optional header badge — intentionally omitted on plain clean `answer` so prose stays centerpiece */
  primaryBadge: { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' | 'accent' | 'blue' } | null;
  secondaryBadges: { label: string; tone: 'warning' | 'danger' | 'neutral' }[];
  /** Top completeness warning banner (shown BEFORE body text when lines omitted or stopped mid-stream) */
  completenessBanner: CompletenessBannerInfo | null;
  /** Exact completeness notice injected into office/markdown copy when incomplete */
  copyCompletenessNotice: string | null;
  /** Grouped, deduplicated turn warnings (strictly separated by omission/evidence/auth/business/system/unknown) */
  groupedNotices: GroupedNotice[];
  /** Refs referenced strictly by THIS turn and present in `task.refs` (deduplicated, original order preserved) */
  matchedRefs: Ref[];
  /** Ref codes listed on THIS turn that are missing from `task.refs` */
  missingRefCodes: string[];
  /** Verified `[E1]` codes allowed to render as clickable citation pills inside Markdown */
  verifiedRefCodes: ReadonlySet<string>;
  /** Full verbatim refs eligible for direct quote cards (valid + grade==='full' + title/version/location/quote) */
  fullVerbatimRefs: Ref[];
  hasInvalidRef: boolean;
  hasExcerptOrClueRef: boolean;
  /** Compare evaluation strictly bound to THIS turn */
  compareEval: CompareEvidenceEvaluation | null;
  /** Distinct missing-material guidance (never universally claims "缺少法规正文" or "必须上传文件") */
  missingGuidance: MissingGuidance | null;
  /** Strict export verification (`exact === true` + matching `export_number`) */
  exportView: ExportVerificationView | null;
  /** Strictly governed action permissions */
  actions: {
    /** True ONLY when this turn has locatable sources in `matchedRefs` (Section 五.5) */
    canViewBasis: boolean;
    /** True ONLY on query tasks, non-legacy, non-unknown, non-empty-anomaly, non-failed */
    canTransferToInspection: boolean;
    /** True ONLY for stopped/failed/empty-anomaly when NOT conservative read-only */
    canRetryTurn: boolean;
    /** True when readable text exists to copy */
    canCopyBody: boolean;
    /** True ONLY for verified exact=true export */
    canDownloadExport: boolean;
  };
}

/**
 * Evaluates a single `Ref` strictly per Section 四 (`quote` rule):
 * Only marks "可回读原文" when valid AND grade==='full' AND title/version/location/quote are all present.
 */
export function evaluateRefGrade(ref: Ref): RefGradePresentation {
  if (!ref.valid || ref.grade === 'unavailable') {
    return {
      grade: 'unavailable',
      valid: false,
      label: '已失效',
      canClaimFullQuote: false,
      tone: 'danger',
    };
  }
  const hasCompleteFields =
    ref.title.trim().length > 0 &&
    ref.version.trim().length > 0 &&
    ref.location.trim().length > 0 &&
    ref.quote.trim().length > 0;

  if (ref.grade === 'full' && hasCompleteFields) {
    return {
      grade: 'full',
      valid: true,
      label: '完整条文',
      canClaimFullQuote: true,
      tone: 'success',
    };
  }
  if (ref.grade === 'excerpt' || (ref.grade === 'full' && ref.quote.trim().length > 0)) {
    return {
      grade: 'excerpt',
      valid: true,
      label: '节选',
      canClaimFullQuote: false,
      tone: 'warning',
    };
  }
  return {
    grade: 'clue',
    valid: true,
    label: '仅题录',
    canClaimFullQuote: false,
    tone: 'neutral',
  };
}

/**
 * Classifies `kind === 'missing'` into concrete business causes rather than a one-size-fits-all message.
 */
export function classifyMissingCause(
  text: string,
  warnings: readonly string[],
  matchedRefs: readonly Ref[],
): MissingGuidance {
  const combined = `${text}\n${warnings.join('\n')}`;

  if (
    /无权限|无权访问|权限受限|受限台账|涉密|未获授权访问/.test(combined)
  ) {
    return {
      cause: 'no_permission',
      badgeLabel: '权限受限',
      title: '当前范围无权限访问所需资料',
      impact: '受限资料未纳入本次核对，因此无法据此给出明确结论。',
      nextStep: '请在已获授权范围内查阅，或由有权限人员补充脱敏摘录后再核对。',
    };
  }

  if (
    /仅有题录|只有题录|未收录正文|无正文副本|目录索引/.test(combined) ||
    (matchedRefs.length > 0 && matchedRefs.every((r) => r.grade === 'clue'))
  ) {
    return {
      cause: 'only_catalog',
      badgeLabel: '仅有题录',
      title: '当前资料库仅登记了题录信息，暂未收录可核对的正文',
      impact: '不能依据题录推断具体条款内容，也不得以其他版本直接替代。',
      nextStep: '可补充对应版本原件文本，或明确改查库中已收录全文的其他适用版本。',
    };
  }

  if (/未找到.*版本|缺少.*版本|版本未收录|没有该版本|非对应版本/.test(combined)) {
    return {
      cause: 'version_not_found',
      badgeLabel: '未找到对应版本',
      title: '未检索到所问时期的对应版本资料',
      impact: '不同版本的条款要求可能已修订，不能直接沿用其他版本代替回答。',
      nextStep: '请核对目标文件年份与版本号，补充该版本原件或指定改查其他已知版本。',
    };
  }

  if (
    /尚缺|缺少.*(?:数据|产能|产量|记录|条件|事实|照片|图纸|证据|前提|参数)|条件不足|证据不足|无法作出.*判断|无法判定/.test(
      combined,
    )
  ) {
    return {
      cause: 'insufficient_evidence',
      badgeLabel: '条件不足',
      title: '当前关键事实或判定条件尚不完整，暂无法下达结论',
      impact: '缺少决定业务判断的必要前提，不能凭局部信息直接定性。',
      nextStep: '请先补充上述缺失的现场数值、对应期间台账或原始凭证后再继续分析。',
    };
  }

  if (/未给出可验证|无法核实|无法验证|无可核对|未检索到相关依据/.test(combined)) {
    return {
      cause: 'unverified_model',
      badgeLabel: '待核依据',
      title: '本次未能查到可验证的明确依据',
      impact: '缺乏可追溯出处时，不能将未核实内容作为正式判断依据。',
      nextStep: '可换用更具体的条款关键词重新提问，或补充相关制度与记录后核对。',
    };
  }

  return {
    cause: 'general',
    badgeLabel: '待补信息',
    title: '当前信息或可核对材料不足，暂无法给出完整结论',
    impact: '信息不足不代表不存在相关规定或要求，仅表示目前条件不足以确认。',
    nextStep: '可补充问题背景、适用版本或相关核查条件后继续核对。',
  };
}

export function buildMessagePresentation(params: {
  task: Task;
  msg: Message;
  msgIndex: number;
  capabilities?: Capabilities | null;
  isLiveBuild?: boolean;
}): MessagePresentation {
  const { task, msg, msgIndex } = params;
  const msgKey = `${msg.client_turn_id}-${msg.role}-${msgIndex}`;
  const res = msg.result;
  const isLegacy = !res;
  const rawKind = res?.kind;
  const isUnknownKind = Boolean(rawKind && !KNOWN_RESULT_KINDS.has(rawKind));
  const isConservativeReadOnly = isLegacy || isUnknownKind;
  const normalizedKind: MessagePresentation['kind'] = isLegacy
    ? 'legacy'
    : isUnknownKind
      ? 'unknown'
      : (rawKind as KnownResultKind);

  const trimmedText = (msg.text || '').trim();
  const isEmptyAnomaly =
    !isConservativeReadOnly &&
    normalizedKind !== 'stopped' &&
    normalizedKind !== 'failed' &&
    !trimmedText &&
    !task.busy;

  // Strictly match & deduplicate refs belonging to THIS message turn in original order
  const seenCodes = new Set<string>();
  const matchedRefs: Ref[] = [];
  const missingRefCodes: string[] = [];
  for (const rawCode of msg.refs || []) {
    const code = (rawCode || '').trim();
    if (!code || seenCodes.has(code)) continue;
    seenCodes.add(code);
    const found = task.refs.find((r) => r.ref === code);
    if (found) matchedRefs.push(found);
    else missingRefCodes.push(code);
  }

  const verifiedRefCodes = new Set<string>(matchedRefs.map((r) => r.ref));
  const fullVerbatimRefs = matchedRefs.filter((r) => evaluateRefGrade(r).canClaimFullQuote);
  const hasInvalidRef = matchedRefs.some((r) => !r.valid || r.grade === 'unavailable');
  const hasExcerptOrClueRef = matchedRefs.some(
    (r) => r.valid && (r.grade === 'excerpt' || r.grade === 'clue'),
  );

  const groupedNotices = classifyAndGroupWarnings(res?.warnings || [], msgKey);
  const completenessBanner = detectCompletenessBanner(
    msg.text || '',
    groupedNotices,
    msg.interrupted,
    rawKind,
  );

  const delivery = evaluateTurnDelivery(task, msg.client_turn_id);
  const compareEval =
    normalizedKind === 'compare' ? evaluateCompareEvidence(task, msg.client_turn_id) : null;

  const missingGuidance =
    normalizedKind === 'missing'
      ? classifyMissingCause(msg.text || '', res?.warnings || [], matchedRefs)
      : null;

  let exportView: ExportVerificationView | null = null;
  if (normalizedKind === 'exported') {
    const expNo = res?.export_number;
    const found =
      typeof expNo === 'number'
        ? task.exports.find(
            (e) => e.number === expNo && e.exact === true && e.filename.trim().length > 0,
          )
        : undefined;
    if (found) {
      exportView = { status: 'verified', exportItem: found };
    } else if (task.busy) {
      exportView = { status: 'generating' };
    } else {
      exportView = {
        status: 'unverified',
        reason:
          '未在当前任务导出列表中找到编号一致且服务端校验通过（exact=true）的文件，暂不可标为导出成功。',
      };
    }
  }

  // Primary badge: intentionally null on plain clean `answer` so prose stays the visual centerpiece (Section 三.1)!
  let primaryBadge: MessagePresentation['primaryBadge'] = null;
  if (isEmptyAnomaly) {
    primaryBadge = { label: '空响应异常', tone: 'danger' };
  } else {
    switch (normalizedKind) {
      case 'answer':
        primaryBadge = null;
        break;
      case 'quote':
        primaryBadge = { label: '原文回读', tone: 'success' };
        break;
      case 'compare':
        primaryBadge = { label: '版本比对', tone: 'blue' };
        break;
      case 'clarify':
        primaryBadge = { label: '需明确范围', tone: 'accent' };
        break;
      case 'missing':
        primaryBadge = { label: missingGuidance?.badgeLabel || '待补信息', tone: 'warning' };
        break;
      case 'draft':
        primaryBadge = { label: '底稿建议（待审）', tone: 'accent' };
        break;
      case 'exported':
        primaryBadge =
          exportView?.status === 'verified'
            ? { label: '已生成版本', tone: 'success' }
            : { label: '导出待核', tone: 'danger' };
        break;
      case 'stopped':
        primaryBadge = { label: '已停止', tone: 'neutral' };
        break;
      case 'failed':
        primaryBadge = { label: '操作失败', tone: 'danger' };
        break;
      case 'legacy':
        primaryBadge = { label: '历史记录（只读）', tone: 'neutral' };
        break;
      case 'unknown':
        primaryBadge = { label: '扩展记录（只读展示）', tone: 'neutral' };
        break;
    }
  }

  const secondaryBadges: MessagePresentation['secondaryBadges'] = [];
  if (normalizedKind === 'quote' && !delivery.hasVerifiedQuote) {
    secondaryBadges.push({ label: '无完整可回读原文 · 降级展示', tone: 'warning' });
  }
  if (normalizedKind === 'compare' && compareEval?.isValidCompare && hasExcerptOrClueRef) {
    secondaryBadges.push({ label: '含节选材料 · 非全文比对', tone: 'warning' });
  }
  if (normalizedKind === 'compare' && compareEval?.isIncomparableCompareTurn) {
    secondaryBadges.push({ label: '非同文件可比版本', tone: 'warning' });
  }
  if (hasInvalidRef) {
    secondaryBadges.push({ label: '所引原件已失效', tone: 'danger' });
  }
  if (msg.interrupted && normalizedKind !== 'stopped') {
    secondaryBadges.push({ label: '输出已中止', tone: 'neutral' });
  }

  const isQueryTask = task.context.kind === 'query';
  const canViewBasis = matchedRefs.length > 0 || missingRefCodes.length > 0;
  const canTransferToInspection =
    isQueryTask &&
    !isConservativeReadOnly &&
    !isEmptyAnomaly &&
    normalizedKind !== 'failed' &&
    normalizedKind !== 'stopped';
  const canRetryTurn =
    !isConservativeReadOnly &&
    (normalizedKind === 'stopped' || normalizedKind === 'failed' || isEmptyAnomaly);

  return {
    msgKey,
    kind: normalizedKind,
    rawKind,
    isLegacy,
    isUnknownKind,
    isConservativeReadOnly,
    isEmptyAnomaly,
    primaryBadge,
    secondaryBadges,
    completenessBanner,
    copyCompletenessNotice: completenessBanner?.copyNotice || null,
    groupedNotices,
    matchedRefs,
    missingRefCodes,
    verifiedRefCodes,
    fullVerbatimRefs,
    hasInvalidRef,
    hasExcerptOrClueRef,
    compareEval,
    missingGuidance,
    exportView,
    actions: {
      canViewBasis,
      canTransferToInspection,
      canRetryTurn,
      canCopyBody: trimmedText.length > 0,
      canDownloadExport: exportView?.status === 'verified',
    },
  };
}
