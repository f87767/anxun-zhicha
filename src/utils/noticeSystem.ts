import type { Message } from '../types/swaProtocol.ts';

/**
 * Unified Notice Classification, Line-Omission Aggregation & Cross-View Deduplication Engine.
 *
 * Rules enforced (Section 五 & 六):
 * 1. Categorizes notices cleanly into: `omission` | `evidence` | `authorization` | `business` | `system` | `unknown`.
 * 2. NEVER mixes authorization reminders (`本轮未授权改稿`, `本轮未授权生成文件`) into omission or evidence notices.
 * 3. Preserves original warning strings and ordering inside `rawItems`; unknown warnings are NEVER silently dropped.
 * 4. Deduplicates and compresses ONLY reliably parsed original-reply line numbers (`3..14` -> `原答复第 3–14 行，涉及 12 行`).
 *    Never treats warning count as clause count; falls back to "部分内容" when no reliable line numbers exist.
 * 5. Compatible with both new per-line omission wording AND legacy omission wordings.
 * 6. Detects directory/chapter completeness mismatch generically (zero hardcoded standard numbers or titles).
 * 7. Deduplicates task-level warnings against message-level warnings without attributing turn-less task warnings to latest message.
 */

export type NoticeSeverity = 'info' | 'warning' | 'danger' | 'success';

export type NoticeCategory =
  | 'omission'
  | 'evidence'
  | 'authorization'
  | 'business'
  | 'system'
  | 'unknown';

export interface GroupedNotice {
  id: string;
  category: NoticeCategory;
  severity: NoticeSeverity;
  badgeLabel: string;
  title: string;
  summary?: string;
  rawItems: string[];
  parsedLineNumbers?: number[];
  compressedLineRange?: string;
  priority: number;
}

export interface CompletenessBannerInfo {
  severity: 'warning' | 'info';
  badgeLabel: string;
  headline: string;
  detailLine?: string;
  /** Exact concise sentence included when copying text so incomplete replies are never mistaken as complete */
  copyNotice: string;
  /** True when the body claims complete directory/chapters while visible output only contains appendix/partial content */
  isDirectoryIncomplete: boolean;
}

// Generic omission patterns (new per-line wording + legacy wordings)
const LINE_OMISSION_RE =
  /答复第\s*(\d+)\s*行.{0,80}(?:无法核对|已略去|已省略|未通过核对|未展示)/;
const LEGACY_OMISSION_RES = [
  /部分说法的来源编号、条号或量值无法核对/,
  /模型转录已省略/,
  /(?:无法核对|未通过核对).{0,24}(?:未展示|已略去|已省略)/,
  /已略去相关内容.*复核来源卡/,
];

const AUTH_NOTICE_RE =
  /本轮未授权(?:改稿|生成文件|导出|写入)|未授权(?:改稿|生成文件|导出)|禁止改稿|假设情形未写入底稿|仅作讨论/;

const INVALID_EVIDENCE_RE =
  /已失效|原附件已移除|附件已移除|不得再作为有效依据|禁止继续使用|禁止导出/;

const EVIDENCE_LIMIT_RE =
  /仅有题录|只有题录|非全文|不同文件|不构成.*比对|不得以.*顶替|仅提供.*节选|无正文|未找到对应版本|出处待核/;

const BUSINESS_PENDING_RE =
  /待核|尚缺|尚未提供|未提供|未签字|草案|区域图|需补充|核实原件|请核实|待进一步/;

const SYSTEM_WARNING_RE =
  /超时|服务(?:异常|不可用)|连接失败|版本冲突|任务正忙|HTTP\s*[45]\d\d/i;

export function parseOmissionLineNumber(warning: string): number | null {
  const m = LINE_OMISSION_RE.exec(warning.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1], 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function isOmissionWarning(warning: string): boolean {
  const s = warning.trim();
  if (!s) return false;
  if (LINE_OMISSION_RE.test(s)) return true;
  return LEGACY_OMISSION_RES.some((re) => re.test(s));
}

/**
 * Compresses sorted unique positive integers into concise Chinese ranges.
 * Example: `[3,4,5,6,7,8,9,10,11,12,13,14]` -> `'3–14'`
 * Example: `[3,4,5,8,10,11]` -> `'3–5、8、10–11'`
 */
export function formatLineNumberRanges(lineNumbers: number[]): string {
  const unique = Array.from(new Set(lineNumbers.filter((n) => Number.isSafeInteger(n) && n > 0))).sort(
    (a, b) => a - b,
  );
  if (unique.length === 0) return '';

  const segments: string[] = [];
  let start = unique[0];
  let prev = unique[0];

  for (let i = 1; i < unique.length; i += 1) {
    const cur = unique[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      segments.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = cur;
      prev = cur;
    }
  }
  segments.push(start === prev ? `${start}` : `${start}–${prev}`);
  return segments.join('、');
}

function classifySingleWarning(raw: string): {
  category: NoticeCategory;
  isDangerEvidence?: boolean;
} {
  const s = raw.trim();
  if (AUTH_NOTICE_RE.test(s)) return { category: 'authorization' };
  if (isOmissionWarning(s)) return { category: 'omission' };
  if (INVALID_EVIDENCE_RE.test(s)) return { category: 'evidence', isDangerEvidence: true };
  if (EVIDENCE_LIMIT_RE.test(s)) return { category: 'evidence', isDangerEvidence: false };
  if (SYSTEM_WARNING_RE.test(s)) return { category: 'system' };
  if (BUSINESS_PENDING_RE.test(s)) return { category: 'business' };
  return { category: 'unknown' };
}

function dedupeExactPreservingOrder(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const t = raw.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

/**
 * Classifies and aggregates raw warnings belonging to a SINGLE scope (one turn or one task panel).
 * - Deduplicates identical entries while preserving original source strings & order in `rawItems`.
 * - Separates omission, evidence, authorization, business, system, and unknown warnings cleanly.
 * - Sorts high-priority risks (invalidated evidence / system issues / omissions) first.
 */
export function classifyAndGroupWarnings(
  warnings: readonly string[],
  scopeKey: string,
): GroupedNotice[] {
  if (!warnings || warnings.length === 0) return [];

  const omissionRaw: string[] = [];
  const omissionLines: number[] = [];
  let unnumberedOmissionCount = 0;

  const dangerEvidenceRaw: string[] = [];
  const warnEvidenceRaw: string[] = [];
  const authRaw: string[] = [];
  const businessRaw: string[] = [];
  const systemRaw: string[] = [];
  const unknownRaw: string[] = [];

  for (const w of warnings) {
    const trimmed = String(w || '').trim();
    if (!trimmed) continue;
    const { category, isDangerEvidence } = classifySingleWarning(trimmed);
    switch (category) {
      case 'omission': {
        omissionRaw.push(trimmed);
        const ln = parseOmissionLineNumber(trimmed);
        if (ln !== null) {
          omissionLines.push(ln);
        } else {
          unnumberedOmissionCount += 1;
        }
        break;
      }
      case 'evidence':
        if (isDangerEvidence) dangerEvidenceRaw.push(trimmed);
        else warnEvidenceRaw.push(trimmed);
        break;
      case 'authorization':
        authRaw.push(trimmed);
        break;
      case 'business':
        businessRaw.push(trimmed);
        break;
      case 'system':
        systemRaw.push(trimmed);
        break;
      case 'unknown':
        unknownRaw.push(trimmed);
        break;
    }
  }

  const groups: GroupedNotice[] = [];

  // 1. Critical invalidated / removed source evidence (highest priority — NEVER swallowed!)
  const dangerEvUnique = dedupeExactPreservingOrder(dangerEvidenceRaw);
  if (dangerEvUnique.length > 0) {
    groups.push({
      id: `${scopeKey}:evidence-danger`,
      category: 'evidence',
      severity: 'danger',
      badgeLabel: '依据已失效',
      title:
        dangerEvUnique.length === 1
          ? dangerEvUnique[0]
          : `存在 ${dangerEvUnique.length} 条原件或引用失效提示，相关内容不得继续作为有效依据`,
      rawItems: dangerEvUnique,
      priority: 100,
    });
  }

  // 2. System-level warnings
  const sysUnique = dedupeExactPreservingOrder(systemRaw);
  if (sysUnique.length > 0) {
    groups.push({
      id: `${scopeKey}:system`,
      category: 'system',
      severity: 'danger',
      badgeLabel: '运行异常',
      title: sysUnique.length === 1 ? sysUnique[0] : `收到 ${sysUnique.length} 条系统运行提示`,
      rawItems: sysUnique,
      priority: 95,
    });
  }

  // 3. Omission / unverified line aggregation (Section 五.4 & 六)
  if (omissionRaw.length > 0) {
    const uniqueLines = Array.from(new Set(omissionLines)).sort((a, b) => a - b);
    const rangeStr = formatLineNumberRanges(uniqueLines);
    const uniqueRaw = dedupeExactPreservingOrder(omissionRaw);

    let summary: string;
    if (uniqueLines.length > 0) {
      summary = `原答复第 ${rangeStr} 行，涉及 ${uniqueLines.length} 行（该行号指核验过滤前的原始答复行，非当前可见正文行号或条款号）`;
      if (unnumberedOmissionCount > 0) {
        summary += '；另含其他未标明行号的省略提示。';
      }
    } else {
      summary = '涉及部分未能核对的内容（未返回具体行号，请以来源卡原文为准）。';
    }

    groups.push({
      id: `${scopeKey}:omission`,
      category: 'omission',
      severity: 'warning',
      badgeLabel: '内容已省略',
      title: '部分内容因题名、版本、定位或量值无法核对已略去，当前回答不完整',
      summary,
      rawItems: uniqueRaw,
      parsedLineNumbers: uniqueLines.length > 0 ? uniqueLines : undefined,
      compressedLineRange: rangeStr || undefined,
      priority: 85,
    });
  }

  // 4. Evidence limitation warnings (non-fatal: catalog-only, excerpt, different files)
  const warnEvUnique = dedupeExactPreservingOrder(warnEvidenceRaw);
  if (warnEvUnique.length > 0) {
    groups.push({
      id: `${scopeKey}:evidence-warn`,
      category: 'evidence',
      severity: 'warning',
      badgeLabel: '依据范围提示',
      title:
        warnEvUnique.length === 1
          ? warnEvUnique[0]
          : `本轮有 ${warnEvUnique.length} 项依据范围或版本限制提示`,
      rawItems: warnEvUnique,
      priority: 75,
    });
  }

  // 5. Business pending conditions
  const bizUnique = dedupeExactPreservingOrder(businessRaw);
  if (bizUnique.length > 0) {
    groups.push({
      id: `${scopeKey}:business`,
      category: 'business',
      severity: 'warning',
      badgeLabel: '待核事项',
      title:
        bizUnique.length === 1
          ? bizUnique[0]
          : `存在 ${bizUnique.length} 项待核条件或需补充核实的事项`,
      rawItems: bizUnique,
      priority: 65,
    });
  }

  // 6. Authorization boundary notices (STRICTLY separate from omission/evidence!)
  const authUnique = dedupeExactPreservingOrder(authRaw);
  if (authUnique.length > 0) {
    const hasDraftBlock = authUnique.some((s) => /改稿|底稿/.test(s));
    const hasExportBlock = authUnique.some((s) => /生成文件|导出/.test(s));
    let authTitle = authUnique[0];
    if (authUnique.length > 1) {
      if (hasDraftBlock && hasExportBlock) {
        authTitle = '本轮未授权改稿或生成文件（仅作对话讨论，未改动底稿与导出文件）';
      } else {
        authTitle = `本轮操作授权边界提示（${authUnique.length} 项）`;
      }
    }
    groups.push({
      id: `${scopeKey}:authorization`,
      category: 'authorization',
      severity: 'info',
      badgeLabel: '本轮授权边界',
      title: authTitle,
      rawItems: authUnique,
      priority: 50,
    });
  }

  // 7. Unknown warnings — NEVER silently ignored, preserved verbatim!
  const unkUnique = dedupeExactPreservingOrder(unknownRaw);
  if (unkUnique.length > 0) {
    groups.push({
      id: `${scopeKey}:unknown`,
      category: 'unknown',
      severity: 'warning',
      badgeLabel: '补充提示',
      title: unkUnique.length === 1 ? unkUnique[0] : `收到 ${unkUnique.length} 条补充提示`,
      rawItems: unkUnique,
      priority: 40,
    });
  }

  return groups.sort((a, b) => b.priority - a.priority);
}

const DIRECTORY_CLAIM_RE =
  /(?:完整章节|主要章节|完整目录|全部章节|章节目录|全文目录|目录如下|以下(?:为|是).{0,24}(?:章节|目录))/;
const APPENDIX_PRESENT_RE = /(?:^|\n)\s*(?:#{1,6}\s*|[-*+•]\s*|\*\*)?附录(?:\s*[A-Z一二三四五六七八九十0-9]|\b|\s|$)/m;
const MAIN_CHAPTER_HEADING_RE = /(?:^|\n)\s*(?:#{1,6}\s*|[-*+•]\s*|\*\*)?(?:第[一二三四五六七八九十0-9]+章|[1-9]\s+[一-龥]{2,})/m;

/**
 * Generic completeness banner detector (Section 三.6 & 六):
 * - Runs on ANY industry or document without hardcoding standard codes or document names.
 * - Detects when a response claims full chapters/directory while omitting unverified lines and leaving only appendix/partial sections.
 */
export function detectCompletenessBanner(
  bodyText: string,
  groupedNotices: readonly GroupedNotice[],
  interrupted?: boolean,
  resultKind?: string,
): CompletenessBannerInfo | null {
  const omissionGroup = groupedNotices.find((g) => g.category === 'omission');
  if (omissionGroup) {
    const claimsDirectory = DIRECTORY_CLAIM_RE.test(bodyText);
    const hasAppendixOnly = APPENDIX_PRESENT_RE.test(bodyText) && !MAIN_CHAPTER_HEADING_RE.test(bodyText);
    const isDirectoryIncomplete = claimsDirectory && (hasAppendixOnly || Boolean(omissionGroup.parsedLineNumbers?.length));

    const headline = isDirectoryIncomplete
      ? '部分内容未能核对，已省略。以下内容不能作为完整目录使用。'
      : '部分内容未能核对，已省略。当前回答不完整。';

    return {
      severity: 'warning',
      badgeLabel: '回答不完整',
      headline,
      detailLine: omissionGroup.summary,
      copyNotice: headline,
      isDirectoryIncomplete,
    };
  }

  if (interrupted || resultKind === 'stopped') {
    const headline = '本轮生成已中止，以下仅为已返回的部分内容，尚未完整输出。';
    return {
      severity: 'info',
      badgeLabel: '未完整输出',
      headline,
      copyNotice: headline,
      isDirectoryIncomplete: false,
    };
  }

  return null;
}

/**
 * Cross-view deduplication (Section 五.3 & 六):
 * Separates task-level warnings into:
 * - `uniqueTaskWarnings`: warnings NOT already surfaced in any message's `result.warnings`
 *   (kept visibly at task level; NEVER falsely attributed to the latest message!)
 * - `mirroredInMessagesCount`: count of task warnings already aggregated inside conversation message cards
 *   (prevents 12+ identical line warnings from flooding the right material panel header!)
 */
export function dedupeTaskWarningsAgainstMessages(
  taskWarnings: readonly string[],
  messages: readonly Message[],
): {
  uniqueTaskWarnings: string[];
  mirroredInMessagesCount: number;
} {
  if (!taskWarnings || taskWarnings.length === 0) {
    return { uniqueTaskWarnings: [], mirroredInMessagesCount: 0 };
  }

  const msgWarningSet = new Set<string>();
  for (const m of messages) {
    const ws = m.result?.warnings;
    if (!Array.isArray(ws)) continue;
    for (const w of ws) {
      const t = String(w || '').trim();
      if (t) msgWarningSet.add(t);
    }
  }

  const uniqueTaskWarnings: string[] = [];
  let mirroredInMessagesCount = 0;

  for (const raw of taskWarnings) {
    const t = String(raw || '').trim();
    if (!t) continue;
    if (msgWarningSet.has(t)) {
      mirroredInMessagesCount += 1;
    } else {
      uniqueTaskWarnings.push(t);
    }
  }

  return {
    uniqueTaskWarnings: dedupeExactPreservingOrder(uniqueTaskWarnings),
    mirroredInMessagesCount,
  };
}
