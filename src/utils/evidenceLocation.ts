import type { Message, Ref, Task } from '../types/swaProtocol.ts';
import { formatLineNumberRanges } from './noticeSystem.ts';

/**
 * Single authoritative utility for Original Evidence display (Task 01):
 * 1. `formatRefLocation`: Reused across conversation, evidence panel, compare cards,
 *    transfer provenance, and attachment removal notices. Supports optional new backend fields
 *    (`location_summary`, `location_count`), old-API reliable PDF page compression, non-PDF
 *    short locations, unparseable long fallback, invalid-summary guard, and per-page detail grouping.
 * 2. `resolveTurnEvidence`: Strictly scopes displayed evidence to `(task.id, client_turn_id)`,
 *    preserves original `msg.refs` order with deduplication, never borrows previous turn refs when
 *    current turn has none (A05) or is busy/pending (A11), separates unreferenced task refs into
 *    collapsible `otherItems` ("任务内其他资料"), and gracefully tracks missing/duplicate ref codes.
 */

export interface LocationPageGroup {
  page: number;
  entries: string[];
  rawEntries: string[];
}

export interface FormattedRefLocation {
  /** Validated or reliably parsed short location summary (null when invalid or unparseable -> show "查看精确定位") */
  summary: string | null;
  /** Reliable deduplicated exact-location entry count (positive integer, or null when unavailable/unparseable) */
  count: number | null;
  /** Safe concise label for initial card line (NEVER contains layout-line spam or grade words) */
  displayLabel: string;
  /** True when user should be offered an independent "查看精确定位" toggle */
  hasExpandableDetails: boolean;
  /** Per-PDF-page grouped exact locations (non-empty ONLY when all segments reliably parsed as PDF pages) */
  pageGroups: LocationPageGroup[];
  /** Deduplicated raw location items preserving original order */
  parsedItems: string[];
  /** Untouched original `ref.location` string for verbatim audit */
  rawLocation: string;
  /** True ONLY when valid && not unavailable && non-empty quote */
  canCopyQuote: boolean;
}

export interface ScopedEvidenceItem {
  /** Unique deterministic key resilient to duplicate ref codes inside `task.refs` */
  itemKey: string;
  ref: Ref;
  taskRefIndex: number;
  locationInfo: FormattedRefLocation;
  /** True when `task.refs` contained more than one entry with the same `ref` code */
  isDuplicateCode?: boolean;
}

export interface TurnEvidenceResolution {
  /** Target assistant turn ID (`null` when pending a new busy turn or no assistant turn exists yet) */
  selectedTurnId: string | null;
  /** 1-based assistant turn index (for clear attribution badge, e.g. "第 1 轮回答") */
  selectedTurnOrder: number | null;
  totalAssistantTurns: number;
  /** Matched user question text for the selected turn (if available) */
  selectedQuestion: string | null;
  /** True when explicitly viewing an earlier historical assistant message rather than the latest */
  isHistoricalSelection: boolean;
  /** True when `task.busy === true` and the latest message is an unanswered user turn (Case A11) */
  isPendingNewTurn: boolean;
  /** Refs cited by the selected turn in exact original deduplicated order */
  currentItems: ScopedEvidenceItem[];
  /** Ref codes listed in `msg.refs` that do not exist in `task.refs` */
  missingRefCodes: string[];
  /** Remaining `task.refs` entries NOT cited by the selected turn ("任务内其他资料") */
  otherItems: ScopedEvidenceItem[];
  /** Number of valid (usable) entries in `currentItems` (excludes invalid/missing) */
  validCurrentCount: number;
}

const MAX_SHORT_SUMMARY_LEN = 48;
const MAX_FALLBACK_SHORT_NON_PDF_LEN = 36;
const TRAILING_GRADE_RE = /\s*[·•]\s*(?:节选|完整条文|完整原文|可完整回读|题录|仅题录|线索|不可用|已失效)\s*$/;
const INVALID_SUMMARY_CONTENT_RE = /版面行|完整条文|完整原文|节选|仅题录|不可用|已失效|[\r\n]/;
const PDF_LOCATOR_ITEM_RE =
  /^(?:(第[一二三四五六七八九十百千万0-9]+条|[\d.]+条)\s*[·•]\s*)?PDF\s*(\d+)\s*页(?:\s*[·•]\s*(.+))?$/i;

function isValidBackendSummary(rawSummary: unknown, title?: string): rawSummary is string {
  if (typeof rawSummary !== 'string') return false;
  const s = rawSummary.trim();
  if (!s || s.length > MAX_SHORT_SUMMARY_LEN) return false;
  if (INVALID_SUMMARY_CONTENT_RE.test(s)) return false;
  if (/[；;]/.test(s)) return false;
  const cleanTitle = (title || '').trim();
  if (cleanTitle.length >= 4 && s.includes(cleanTitle)) return false;
  return true;
}

function isValidBackendCount(rawCount: unknown): rawCount is number {
  return typeof rawCount === 'number' && Number.isSafeInteger(rawCount) && rawCount > 0;
}

function parseRawLocationPdfEntries(rawLocation: string): {
  allParsedAsPdf: boolean;
  uniqueItems: string[];
  pageGroups: LocationPageGroup[];
  compressedPagesSummary: string | null;
  parsedCount: number | null;
} {
  const cleaned = rawLocation.trim().replace(TRAILING_GRADE_RE, '').trim();
  if (!cleaned) {
    return {
      allParsedAsPdf: false,
      uniqueItems: [],
      pageGroups: [],
      compressedPagesSummary: null,
      parsedCount: null,
    };
  }

  const rawParts = cleaned
    .split(/[；;]/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (rawParts.length === 0) {
    return {
      allParsedAsPdf: false,
      uniqueItems: [],
      pageGroups: [],
      compressedPagesSummary: null,
      parsedCount: null,
    };
  }

  // Deduplicate exact items preserving original appearance order
  const seenItems = new Set<string>();
  const uniqueItems: string[] = [];
  for (const part of rawParts) {
    if (!seenItems.has(part)) {
      seenItems.add(part);
      uniqueItems.push(part);
    }
  }

  const pageOrder: number[] = [];
  const pageMap = new Map<number, { entries: string[]; rawEntries: string[] }>();
  const articles = new Set<string>();

  for (const item of uniqueItems) {
    const m = PDF_LOCATOR_ITEM_RE.exec(item);
    if (!m) {
      // Per 共同约定.md: ONLY compress PDF pages when the ENTIRE location string parses reliably!
      return {
        allParsedAsPdf: false,
        uniqueItems,
        pageGroups: [],
        compressedPagesSummary: null,
        parsedCount: null,
      };
    }
    const article = (m[1] || '').trim();
    const pageNum = Number.parseInt(m[2], 10);
    const detail = (m[3] || '').trim();
    if (!Number.isSafeInteger(pageNum) || pageNum <= 0) {
      return {
        allParsedAsPdf: false,
        uniqueItems,
        pageGroups: [],
        compressedPagesSummary: null,
        parsedCount: null,
      };
    }
    if (article) articles.add(article);
    let bucket = pageMap.get(pageNum);
    if (!bucket) {
      bucket = { entries: [], rawEntries: [] };
      pageMap.set(pageNum, bucket);
      pageOrder.push(pageNum);
    }
    bucket.entries.push(detail || (article ? `${article}` : `第 ${pageNum} 页`));
    bucket.rawEntries.push(item);
  }

  const pageRange = formatLineNumberRanges(pageOrder);
  if (!pageRange) {
    return {
      allParsedAsPdf: false,
      uniqueItems,
      pageGroups: [],
      compressedPagesSummary: null,
      parsedCount: null,
    };
  }

  const pagePart = `第 ${pageRange} 页`;
  const compressedPagesSummary =
    articles.size === 1 ? `${Array.from(articles)[0]} · ${pagePart}` : pagePart;

  const pageGroups: LocationPageGroup[] = pageOrder.map((page) => ({
    page,
    entries: pageMap.get(page)!.entries,
    rawEntries: pageMap.get(page)!.rawEntries,
  }));

  return {
    allParsedAsPdf: true,
    uniqueItems,
    pageGroups,
    compressedPagesSummary,
    parsedCount: uniqueItems.length,
  };
}

/**
 * Single reusable short-location & exact-detail parser for a `Ref`.
 * Supports new optional fields (`location_summary`, `location_count`), old-API fallback,
 * invalid refs (A06), non-PDF short locations (A04), and unparseable long strings (A10).
 */
export function formatRefLocation(ref: Ref): FormattedRefLocation {
  const rawLocation = (ref.location || '').trim();
  const isInvalid = !ref.valid || ref.grade === 'unavailable';
  const canCopyQuote = !isInvalid && (ref.quote || '').trim().length > 0;

  // Case A06: Invalid/unavailable refs NEVER claim valid summary/count or allow copying
  if (isInvalid) {
    return {
      summary: null,
      count: null,
      displayLabel: '引用已失效',
      hasExpandableDetails: rawLocation.length > 0,
      pageGroups: [],
      parsedItems: rawLocation ? [rawLocation] : [],
      rawLocation,
      canCopyQuote: false,
    };
  }

  const pdfParsed = parseRawLocationPdfEntries(rawLocation);
  const backendSummary = isValidBackendSummary(ref.location_summary, ref.title)
    ? ref.location_summary.trim()
    : null;
  const backendCount = isValidBackendCount(ref.location_count) ? ref.location_count : null;

  let summary: string | null = backendSummary;
  let count: number | null = backendCount;

  if (pdfParsed.allParsedAsPdf) {
    if (!summary) summary = pdfParsed.compressedPagesSummary;
    if (count === null) count = pdfParsed.parsedCount;
  } else {
    // Non-PDF or unparseable raw location:
    // Keep clean short single-item location (e.g. A04 "第 3 段") verbatim without inventing PDF pages or counts!
    if (!summary && rawLocation) {
      const cleanedNonPdf = rawLocation.replace(TRAILING_GRADE_RE, '').trim();
      const isCleanShortSingle =
        cleanedNonPdf.length > 0 &&
        cleanedNonPdf.length <= MAX_FALLBACK_SHORT_NON_PDF_LEN &&
        !INVALID_SUMMARY_CONTENT_RE.test(cleanedNonPdf) &&
        !/[；;]/.test(cleanedNonPdf);
      if (isCleanShortSingle) {
        summary = cleanedNonPdf;
      }
    }
  }

  const displayLabel = summary || '查看精确定位';
  // Offer independent exact-location detail toggle when:
  // - PDF entries parsed (even 1 PDF line entry has exact layout-line info to audit!), OR
  // - rawLocation exists and differs from summary (e.g. A10 long unparseable, or truncated/compressed)
  const hasExpandableDetails = Boolean(
    rawLocation &&
      (pdfParsed.allParsedAsPdf ||
        summary === null ||
        rawLocation !== summary ||
        (count !== null && count > 1)),
  );

  return {
    summary,
    count,
    displayLabel,
    hasExpandableDetails,
    pageGroups: pdfParsed.pageGroups,
    parsedItems: pdfParsed.uniqueItems,
    rawLocation,
    canCopyQuote,
  };
}

/**
 * Strictly scopes task evidence to a specific turn (`focusedTurnId`) or the latest completed turn.
 * Handles:
 * - A01/A02: current=["E1"], other=["E2","E3","E4"]
 * - A05: latest turn refs=[] -> current=[], other=["E1"] (NEVER borrows previous turn's E1!)
 * - A07: switching between latest turn (E2,E3) and previous turn (E1) recalculates both groups cleanly
 * - A08: preserves exact order `["E2","E1"]` even when both share the same document title
 * - A11: `task.busy === true` with unanswered trailing user turn -> `isPendingNewTurn=true`, `current=[]`, `other=["E1"]`
 * - Duplicate/missing ref codes: deduplicates `msg.refs` in order, reports missing codes, preserves unique keys for duplicate `task.refs`
 */
export function resolveTurnEvidence(
  task: Task,
  focusedTurnId?: string | null,
): TurnEvidenceResolution {
  const assistantMessages: { msg: Message; order: number }[] = [];
  for (const m of task.messages) {
    if (m.role === 'assistant') {
      assistantMessages.push({ msg: m, order: assistantMessages.length + 1 });
    }
  }

  const totalAssistantTurns = assistantMessages.length;
  const latestAssistant =
    totalAssistantTurns > 0 ? assistantMessages[totalAssistantTurns - 1] : null;
  const lastMsg = task.messages.length > 0 ? task.messages[task.messages.length - 1] : null;
  const hasPendingUnansweredUserTurn = Boolean(task.busy && lastMsg && lastMsg.role === 'user');

  // Check if user explicitly selected a specific historical or current assistant turn
  const explicitEntry = focusedTurnId
    ? assistantMessages.find((e) => e.msg.client_turn_id === focusedTurnId) || null
    : null;

  let targetEntry: { msg: Message; order: number } | null = null;
  let isPendingNewTurn = false;
  let isHistoricalSelection = false;

  if (explicitEntry) {
    targetEntry = explicitEntry;
    isPendingNewTurn = false;
    isHistoricalSelection = Boolean(
      hasPendingUnansweredUserTurn ||
        (latestAssistant && explicitEntry.msg.client_turn_id !== latestAssistant.msg.client_turn_id),
    );
  } else if (hasPendingUnansweredUserTurn) {
    // Case A11: New turn is busy & unanswered -> DO NOT show previous turn's refs as current!
    targetEntry = null;
    isPendingNewTurn = true;
    isHistoricalSelection = false;
  } else if (latestAssistant) {
    targetEntry = latestAssistant;
    isPendingNewTurn = false;
    isHistoricalSelection = false;
  }

  // Index task.refs while tracking duplicate ref codes safely
  const firstIndexByCode = new Map<string, number>();
  const codeFrequency = new Map<string, number>();
  task.refs.forEach((r, idx) => {
    codeFrequency.set(r.ref, (codeFrequency.get(r.ref) || 0) + 1);
    if (!firstIndexByCode.has(r.ref)) {
      firstIndexByCode.set(r.ref, idx);
    }
  });

  const usedTaskIndices = new Set<number>();
  const currentItems: ScopedEvidenceItem[] = [];
  const missingRefCodes: string[] = [];

  if (targetEntry) {
    const seenRequestedCodes = new Set<string>();
    for (const rawCode of targetEntry.msg.refs || []) {
      const code = (rawCode || '').trim();
      if (!code || seenRequestedCodes.has(code)) continue;
      seenRequestedCodes.add(code);

      const matchedIdx = firstIndexByCode.get(code);
      if (matchedIdx === undefined) {
        missingRefCodes.push(code);
        continue;
      }

      usedTaskIndices.add(matchedIdx);
      const refObj = task.refs[matchedIdx];
      currentItems.push({
        itemKey: `${task.id}::${targetEntry.msg.client_turn_id}::cur::${refObj.ref}::${matchedIdx}`,
        ref: refObj,
        taskRefIndex: matchedIdx,
        locationInfo: formatRefLocation(refObj),
        isDuplicateCode: (codeFrequency.get(refObj.ref) || 0) > 1,
      });
    }
  }

  const otherItems: ScopedEvidenceItem[] = [];
  task.refs.forEach((refObj, idx) => {
    if (usedTaskIndices.has(idx)) return;
    otherItems.push({
      itemKey: `${task.id}::${targetEntry?.msg.client_turn_id || 'pending'}::other::${refObj.ref}::${idx}`,
      ref: refObj,
      taskRefIndex: idx,
      locationInfo: formatRefLocation(refObj),
      isDuplicateCode: (codeFrequency.get(refObj.ref) || 0) > 1,
    });
  });

  const selectedTurnId = targetEntry ? targetEntry.msg.client_turn_id : null;
  const matchedUserMsg = selectedTurnId
    ? task.messages.find((m) => m.role === 'user' && m.client_turn_id === selectedTurnId) || null
    : hasPendingUnansweredUserTurn
      ? lastMsg
      : null;

  const validCurrentCount = currentItems.filter(
    (it) => it.ref.valid && it.ref.grade !== 'unavailable',
  ).length;

  return {
    selectedTurnId,
    selectedTurnOrder: targetEntry ? targetEntry.order : null,
    totalAssistantTurns,
    selectedQuestion: matchedUserMsg?.text?.trim() || null,
    isHistoricalSelection,
    isPendingNewTurn,
    currentItems,
    missingRefCodes,
    otherItems,
    validCurrentCount,
  };
}
