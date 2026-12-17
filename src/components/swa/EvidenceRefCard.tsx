import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ListTree,
  Loader2,
  MapPin,
} from 'lucide-react';
import type { Ref } from '../../types/swaProtocol';
import { formatRefLocation, type FormattedRefLocation } from '../../utils/evidenceLocation';
import { evaluateRefGrade, type RefGradePresentation } from '../../utils/responsePresenter';
import { copyTextWithFeedback, formatVerbatimQuoteCopy } from '../../utils/responseCopy';

export interface EvidenceRefCardProps {
  /** Deterministic scope key bound to `(task.id, turnId, ref.ref, index)` so state NEVER bleeds across turns or tasks! */
  scopeKey: string;
  refItem: Ref;
  locationInfo?: FormattedRefLocation;
  /** True when this card is currently focused (e.g. clicked `[E1]` or `"查看依据"`) */
  focused?: boolean;
  /** True when parent task is currently busy verifying sources (Case A11) */
  taskBusy?: boolean;
  /** Optional label shown when `task.refs` contains duplicate ref codes */
  isDuplicateCode?: boolean;
  /** Compact density for compare grid or mobile narrow view */
  compact?: boolean;
  onFocus?: () => void;
  cardRef?: (el: HTMLDivElement | null) => void;
  testId?: string;
}

const REF_GRADE_STYLE: Record<RefGradePresentation['tone'], string> = {
  success: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]',
  warning: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]',
  neutral: 'bg-[#F3F3F1] text-[#52525B] border border-[#E5E5E3]',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
};

const SHORT_QUOTE_CHAR_THRESHOLD = 220;
const SHORT_QUOTE_LINE_THRESHOLD = 5;

function isQuoteLong(quote: string): boolean {
  const trimmed = quote.trim();
  if (trimmed.length > SHORT_QUOTE_CHAR_THRESHOLD) return true;
  const lineCount = trimmed.split(/\r?\n/).length;
  return lineCount > SHORT_QUOTE_LINE_THRESHOLD;
}

/**
 * Reusable Evidence Card separating readable content from exact PDF layout-line checklists (Task 01 P0 #3).
 *
 * Guarantees:
 * - Row 1: `[ref]` + Title + Version + Grade badge (separate from short location).
 * - Row 2: Short location (`第 1–8 页` / `第十条 · 第 3 页` / `第 3 段` / `查看精确定位`) + Copy Original button.
 * - Row 3: Readable excerpt preview (3–5 lines for long quotes, directly shown without folding for short quotes),
 *   invalid refs hide stale quote & disable copy (A06), busy empty quotes explain verification in progress (A11).
 * - Independent toggles for expanding quote vs expanding exact location details (grouped by page + raw location audit).
 * - Expanding/collapsing triggers ZERO network calls and restores keyboard focus to the card's button cleanly.
 * - State resets cleanly whenever `scopeKey`, `refItem.valid`, or `refItem.quote` changes (zero stale cache).
 */
export const EvidenceRefCard: React.FC<EvidenceRefCardProps> = ({
  scopeKey,
  refItem,
  locationInfo: precomputedLocation,
  focused = false,
  taskBusy = false,
  isDuplicateCode = false,
  compact = false,
  onFocus,
  cardRef,
  testId,
}) => {
  const loc = precomputedLocation || formatRefLocation(refItem);
  const gradeInfo = evaluateRefGrade(refItem);
  const isInvalid = !refItem.valid || refItem.grade === 'unavailable';
  const rawQuote = isInvalid ? '' : refItem.quote || '';
  const hasQuote = rawQuote.trim().length > 0;
  const quoteNeedsToggle = !isInvalid && hasQuote && isQuoteLong(rawQuote);

  const [quoteExpanded, setQuoteExpanded] = useState(false);
  const [locationExpanded, setLocationExpanded] = useState(false);
  const [showRawLocation, setShowRawLocation] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<{ ok: boolean; label: string } | null>(null);

  const quoteBtnRef = useRef<HTMLButtonElement | null>(null);
  const locBtnRef = useRef<HTMLButtonElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const quoteRegionId = useId();
  const locRegionId = useId();

  // Strictly reset expanded state whenever task/turn/ref identity, validity, or quote changes (zero cross-turn/stale bleed!)
  useEffect(() => {
    setQuoteExpanded(false);
    setLocationExpanded(false);
    setShowRawLocation(false);
    setCopyFeedback(null);
  }, [scopeKey, refItem.valid, refItem.grade, refItem.quote]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) globalThis.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyOriginal = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!loc.canCopyQuote) return;
    // Always copy the COMPLETE verbatim `refItem.quote` — NEVER ellipsis preview or layout-line list!
    const res = await copyTextWithFeedback(formatVerbatimQuoteCopy(refItem.quote));
    if (copyTimerRef.current) globalThis.clearTimeout(copyTimerRef.current);
    setCopyFeedback({
      ok: res.ok,
      label: res.ok ? '已复制原文' : res.error || '复制受限，请手动选中复制',
    });
    copyTimerRef.current = globalThis.setTimeout(() => setCopyFeedback(null), res.ok ? 2000 : 4500);
  };

  const handleToggleQuote = (e: React.MouseEvent) => {
    e.stopPropagation();
    setQuoteExpanded((prev) => {
      const next = !prev;
      if (!next) {
        requestAnimationFrame(() => quoteBtnRef.current?.focus());
      }
      return next;
    });
  };

  const handleToggleLocation = (e: React.MouseEvent) => {
    e.stopPropagation();
    setLocationExpanded((prev) => {
      const next = !prev;
      if (!next) {
        setShowRawLocation(false);
        requestAnimationFrame(() => locBtnRef.current?.focus());
      }
      return next;
    });
  };

  const quoteExpandLabel = refItem.grade === 'full' ? '展开原文' : '展开本条节选';
  const quoteCollapseLabel = refItem.grade === 'full' ? '收起原文' : '收起节选';
  const locToggleLabel = loc.count !== null ? `查看精确定位（${loc.count} 条）` : '查看精确定位';

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      data-testid={testId || `ref-card-${refItem.ref}`}
      data-ref-code={refItem.ref}
      data-ref-valid={String(refItem.valid)}
      onClick={onFocus}
      className={`rounded-xl border transition-colors min-w-0 max-w-full focus:outline-none ${
        compact ? 'p-3 space-y-2' : 'p-3.5 sm:p-4 space-y-2.5'
      } ${
        isInvalid
          ? 'border-[#FECACA] bg-[#FEF2F2]/55'
          : focused
            ? 'border-[#DF5A2B] bg-[#FFFBF9] ring-1 ring-[#DF5A2B]/35'
            : 'border-[#E5E5E3] bg-white hover:border-[#D4D4D2]'
      }`}
    >
      {/* Row 1: Ref Code + Title + Version + Grade Badge (Grade strictly separated from location!) */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0 flex-1">
          <span className="font-mono text-[12px] font-semibold px-1.5 py-0.5 rounded bg-[#18181B] text-white shrink-0">
            {refItem.ref}
          </span>
          <span
            className={`text-[14.5px] font-semibold break-words ${
              isInvalid ? 'text-[#B91C1C] line-through' : 'text-[#18181B]'
            }`}
          >
            {refItem.title || '未命名来源'}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#F7F7F5] border border-[#E5E5E3] text-[12px] text-[#52525B] shrink-0">
            {refItem.version || '版本待核'}
          </span>
          {isDuplicateCode && (
            <span className="px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E] shrink-0">
              同名编号
            </span>
          )}
        </div>

        <span
          data-testid={`ref-grade-${refItem.ref}`}
          className={`px-2 py-0.5 rounded text-[11.5px] font-medium shrink-0 ${
            REF_GRADE_STYLE[gradeInfo.tone]
          }`}
        >
          {gradeInfo.label}
        </span>
      </div>

      {/* Row 2: Short Location Summary + Category + Copy Verbatim Original Button */}
      <div className="flex items-center justify-between gap-2 flex-wrap text-[12.5px] text-[#52525B]">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <MapPin className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0" />
          <span
            data-testid={`ref-location-summary-${refItem.ref}`}
            className="font-medium text-[#18181B] break-words"
          >
            {loc.displayLabel}
          </span>
          {loc.count !== null && !isInvalid && (
            <span className="text-[#71717A] tabular-nums">（{loc.count} 条定位）</span>
          )}
          {refItem.category && (
            <>
              <span className="text-[#D4D4D2]">·</span>
              <span className="text-[#71717A]">{refItem.category}</span>
            </>
          )}
        </div>

        {loc.canCopyQuote ? (
          <button
            type="button"
            data-testid={`copy-ref-quote-btn-${refItem.ref}`}
            onClick={(e) => void handleCopyOriginal(e)}
            className="h-7 px-2 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#18181B] hover:bg-white text-[12px] text-[#52525B] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            {copyFeedback?.ok ? (
              <Check className="w-3 h-3 text-[#16A34A]" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copyFeedback ? copyFeedback.label : '复制原文'}</span>
          </button>
        ) : (
          <span
            data-testid={`copy-disabled-${refItem.ref}`}
            className="text-[11.5px] text-[#A1A1AA] shrink-0"
          >
            {isInvalid ? '失效内容禁止复制' : taskBusy ? '核验中暂不可复制' : '无有效原文可复制'}
          </span>
        )}
      </div>

      {/* Row 3: Readable Quote Preview (3–5 line clamp for long quotes; invalid hides stale quote; busy empty explains status) */}
      {isInvalid ? (
        <div
          data-testid={`ref-invalid-notice-${refItem.ref}`}
          className="rounded-lg border border-[#FECACA] bg-white px-3 py-2.5 text-[13px] text-[#B91C1C] flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 leading-relaxed break-words">
            {refItem.restriction || '该引用已失效，不再回显旧引文，禁止复制或作为有效依据使用。'}
          </div>
        </div>
      ) : !hasQuote ? (
        <div
          data-testid={`ref-empty-quote-${refItem.ref}`}
          className="rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2.5 text-[13px] text-[#71717A] flex items-center gap-2"
        >
          {taskBusy && <Loader2 className="w-3.5 h-3.5 text-[#DF5A2B] animate-spin shrink-0" />}
          <span>
            {taskBusy
              ? '正在核验该来源原文，暂未返回引文内容（不回显旧缓存）。'
              : refItem.grade === 'clue'
                ? '本条仅登记题录线索，暂无正文可供回读。'
                : '暂未返回可用原文内容。'}
          </span>
        </div>
      ) : (
        <div
          id={quoteRegionId}
          data-testid={`ref-quote-body-${refItem.ref}`}
          className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] px-3 py-2.5 space-y-1.5 min-w-0"
        >
          <div
            className={`text-[14px] text-[#18181B] leading-[1.68] whitespace-pre-wrap break-words ${
              quoteNeedsToggle && !quoteExpanded ? 'line-clamp-4' : ''
            }`}
          >
            {rawQuote}
          </div>
          {quoteNeedsToggle && quoteExpanded && refItem.grade === 'excerpt' && (
            <div className="text-[11.5px] text-[#71717A] pt-1 border-t border-[#EFEFED]">
              以上为本条已核验节选全部内容，并非整份文件全文。
            </div>
          )}
        </div>
      )}

      {/* Row 4: Independent Action Toggles — Quote Expand/Collapse vs Exact Location Checklist Expand/Collapse */}
      {(quoteNeedsToggle || loc.hasExpandableDetails) && (
        <div className="flex items-center gap-2 flex-wrap">
          {quoteNeedsToggle && (
            <button
              ref={quoteBtnRef}
              type="button"
              data-testid={`toggle-quote-btn-${refItem.ref}`}
              aria-expanded={quoteExpanded}
              aria-controls={quoteRegionId}
              onClick={handleToggleQuote}
              className="h-7.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[12.5px] font-medium text-[#3F3F46] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>{quoteExpanded ? quoteCollapseLabel : quoteExpandLabel}</span>
              {quoteExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {loc.hasExpandableDetails && (
            <button
              ref={locBtnRef}
              type="button"
              data-testid={`toggle-location-btn-${refItem.ref}`}
              aria-expanded={locationExpanded}
              aria-controls={locRegionId}
              onClick={handleToggleLocation}
              className="h-7.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#18181B] text-[12.5px] font-medium text-[#52525B] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <ListTree className="w-3.5 h-3.5 text-[#71717A]" />
              <span>{locationExpanded ? '收起精确定位' : locToggleLabel}</span>
              {locationExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Independent Expandable Exact Location Drawer (Grouped by PDF page + auditable original location!) */}
      {loc.hasExpandableDetails && locationExpanded && (
        <div
          id={locRegionId}
          data-testid={`location-detail-panel-${refItem.ref}`}
          onClick={(e) => e.stopPropagation()}
          className="rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-3 space-y-2.5 max-h-60 overflow-y-auto min-w-0 max-w-full"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap text-[12px]">
            <span className="font-semibold text-[#18181B]">
              精确定位明细
              {loc.count !== null ? `（共 ${loc.count} 条，按页分组保留原始顺序）` : '（原始定位）'}
            </span>
            {loc.pageGroups.length > 0 && (
              <button
                type="button"
                data-testid={`toggle-raw-loc-btn-${refItem.ref}`}
                onClick={() => setShowRawLocation((v) => !v)}
                className="text-[#52525B] hover:text-[#18181B] underline underline-offset-2 cursor-pointer"
              >
                {showRawLocation ? '隐藏原始定位串' : '查看原始定位串'}
              </button>
            )}
          </div>

          {loc.pageGroups.length > 0 ? (
            <div className="space-y-1.5">
              {loc.pageGroups.map((pg) => (
                <div
                  key={pg.page}
                  data-testid={`loc-page-group-${refItem.ref}-${pg.page}`}
                  className="rounded-lg border border-[#E5E5E3] bg-white px-2.5 py-2 space-y-1 text-[12.5px]"
                >
                  <div className="flex items-center justify-between gap-2 text-[#18181B] font-semibold tabular-nums">
                    <span>第 {pg.page} 页</span>
                    <span className="text-[11.5px] font-normal text-[#71717A]">
                      {pg.entries.length} 条
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap text-[12px] text-[#3F3F46] tabular-nums">
                    {pg.entries.map((entry, ei) => (
                      <span
                        key={ei}
                        className="px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#EFEFED] break-all"
                      >
                        {entry}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              data-testid={`raw-location-text-${refItem.ref}`}
              className="rounded-lg border border-[#E5E5E3] bg-white px-2.5 py-2 text-[12.5px] text-[#3F3F46] leading-relaxed whitespace-pre-wrap break-words"
            >
              {loc.rawLocation}
            </div>
          )}

          {loc.pageGroups.length > 0 && showRawLocation && (
            <div
              data-testid={`raw-location-text-${refItem.ref}`}
              className="rounded-lg border border-[#E5E5E3] bg-white px-2.5 py-2 text-[12px] text-[#52525B] leading-relaxed whitespace-pre-wrap break-words"
            >
              {loc.rawLocation}
            </div>
          )}
        </div>
      )}

      {/* Row 5: Persistent Restriction Notice (ALWAYS visible for valid refs with restrictions!) */}
      {!isInvalid && refItem.restriction && (
        <div
          data-testid={`ref-restriction-${refItem.ref}`}
          className="text-[12.5px] text-[#92400E] leading-relaxed break-words"
        >
          适用限制：{refItem.restriction}
        </div>
      )}
    </div>
  );
};
