import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FilePlus2,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  StopCircle,
  X,
} from 'lucide-react';
import {
  SWA_FIELD_META,
  SWA_FIELDS,
  SWA_MAX_QUESTION_LEN,
  type Category,
  type Context,
  type Field,
  type Message,
  type Ref,
} from '../../types/swaProtocol';
import { evaluateTurnDelivery } from '../../services/swaClient';
import { useSwa } from '../../store/SwaContext';

interface Props {
  /** Context kind of the current main entry ('query' or 'inspection') when activeTask is still null */
  entryKind: 'query' | 'inspection';
  /** Optional explicit context to bind if user sends a first message when activeTask is null */
  pendingContext?: Context;
  /** Callback when user clicks a ref citation or "核对原文" */
  onInspectRef?: (refCode: string) => void;
  /** Callback when user clicks "查看改动" or "补到本单" */
  onFocusDraftSection?: () => void;
  /** Callback when user clicks explicit transfer from query -> inspection */
  onTransferToInspection?: (msg: Message) => void;
  /** Optional compact collapse button in Process-First mode */
  onCollapseInProcess?: () => void;
}

const GRADE_META: Record<Ref['grade'], { label: string; cls: string }> = {
  full: { label: '可完整回读', cls: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]' },
  excerpt: { label: '节选材料', cls: 'bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]' },
  clue: { label: '参考线索', cls: 'bg-[#F3F3F1] text-[#52525B] border border-[#E5E5E3]' },
  unavailable: { label: '不可用/已失效', cls: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]' },
};

const RESULT_KIND_BADGE: Record<
  NonNullable<Message['result']>['kind'],
  { label: string; cls: string }
> = {
  answer: { label: '分析与说明', cls: 'bg-[#F3F3F1] text-[#52525B]' },
  quote: { label: '可回读原文', cls: 'bg-[#ECFDF5] text-[#15803D]' },
  compare: { label: '版本比对', cls: 'bg-[#EFF6FF] text-[#1D4ED8]' },
  clarify: { label: '需明确版本', cls: 'bg-[#FFF4F0] text-[#DF5A2B]' },
  missing: { label: '缺正文/缺件', cls: 'bg-[#FEF2F2] text-[#B91C1C]' },
  draft: { label: '底稿建议', cls: 'bg-[#FFF4F0] text-[#DF5A2B]' },
  exported: { label: '已生成版本', cls: 'bg-[#ECFDF5] text-[#15803D]' },
  stopped: { label: '已停止', cls: 'bg-[#F3F3F1] text-[#52525B]' },
  failed: { label: '未完成', cls: 'bg-[#FEF2F2] text-[#B91C1C]' },
};

/**
 * Single Shared SWA-4.1 Conversation Column.
 * - Mounted ONCE across both "流程为主 (28% right)" and "助手为主 (40% left)" via CSS flex order flip.
 * - NEVER destroyed or remounted on perspective flip: preserves scrollTop, textarea cursor,
 *   IME composition, unsaved text, and per-turn authorization checkboxes!
 * - Renders model output strictly as safe text (zero innerHTML).
 */
export const SwaConversationPane: React.FC<Props> = ({
  entryKind,
  pendingContext,
  onInspectRef,
  onFocusDraftSection,
  onTransferToInspection,
  onCollapseInProcess,
}) => {
  const {
    isLiveBuild,
    connection,
    refreshCapabilitiesAndState,
    activeTask,
    perspective,
    setFocusedRefCode,
    composerText,
    setComposerText,
    turnAuth,
    setTurnAuth,
    submittingAsk,
    stoppingTask,
    lastError,
    clearLastError,
    submitAsk,
    stopCurrentTask,
    refreshActiveTask,
    uploadFiles,
    decideProposals,
    downloadExport,
  } = useSwa();

  const [isComposing, setIsComposing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedSourceIds, setExpandedSourceIds] = useState<Record<string, boolean>>({});
  const [showAuthOptions, setShowAuthOptions] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<Category>('现场记录');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);

  const caps = connection.capabilities;
  const effectiveKind = activeTask ? activeTask.context.kind : entryKind;
  const isQueryReadOnly = effectiveKind === 'query';
  const canAttachments = Boolean(caps?.features.attachments && activeTask);
  const canDraftAuth = Boolean(caps?.features.draft && !isQueryReadOnly);
  const canWordAuth = Boolean(caps?.features.word && !isQueryReadOnly);
  const hasPendingProposals = Boolean(
    activeTask && Object.keys(activeTask.proposals || {}).length > 0,
  );
  const latestRef = useMemo(
    () => (activeTask?.refs ? activeTask.refs.find((r) => r.valid) || activeTask.refs[0] : null),
    [activeTask?.refs],
  );

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      globalThis.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      /* ignore clipboard denial */
    }
  };

  const handleSend = async (overrideQuestion?: string, forceReadOnly?: boolean) => {
    const targetQ = (overrideQuestion ?? composerText).trim();
    if (!targetQ || submittingAsk || activeTask?.busy) return;
    await submitAsk({
      overrideQuestion,
      autoCreateContext: pendingContext || {
        kind: entryKind,
        enterprise_id: null,
        case_id: null,
        item_id: null,
        condition_version: null,
      },
      forceReadOnly,
    });
    // Gently scroll to newest message without clobbering existing reads
    requestAnimationFrame(() => {
      const el = messageScrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Respect IME composition strictly! Enter submits, Shift+Enter inserts newline.
    if (e.key === 'Enter' && !e.shiftKey && !isComposing && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleFileList = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (!arr.length) return;
    await uploadFiles({
      category: uploadCategory,
      version: '待核版本',
      files: arr,
    });
  };

  const toggleDraftField = (f: Field) => {
    setTurnAuth((prev) => {
      const exists = prev.draftFields.includes(f);
      const nextFields = exists
        ? prev.draftFields.filter((x) => x !== f)
        : [...prev.draftFields, f];
      return {
        ...prev,
        allowDraft: nextFields.length > 0,
        draftFields: nextFields,
      };
    });
  };

  const renderMessageCard = (msg: Message, idx: number) => {
    const msgKey = `${msg.client_turn_id}-${msg.role}-${idx}`;
    const isUser = msg.role === 'user';

    if (isUser) {
      return (
        <div key={msgKey} className="flex justify-end">
          <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[#18181B] text-white px-3.5 py-2.5 space-y-1">
            <div className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
              {msg.text}
            </div>
            <div className="flex items-center justify-end gap-2 text-[11px] text-white/60 tabular-nums">
              <span>{msg.time.slice(11, 16) || msg.time}</span>
              <button
                type="button"
                onClick={() => void handleCopyText(msgKey, msg.text)}
                className="hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
                title="复制提问"
              >
                {copiedId === msgKey ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Assistant message: strictly verify refs & result against current `activeTask`!
    const res = msg.result;
    const isHistoricalLegacy = !res;
    const delivery = activeTask ? evaluateTurnDelivery(activeTask, msg.client_turn_id) : null;
    const matchedRefs = (msg.refs || [])
      .map((code) => activeTask?.refs.find((r) => r.ref === code))
      .filter((r): r is Ref => Boolean(r));
    const hasInvalidRef = matchedRefs.some((r) => !r.valid || r.grade === 'unavailable');
    const sourceExpanded = Boolean(expandedSourceIds[msgKey]);
    const badge = res ? RESULT_KIND_BADGE[res.kind] : null;
    const verifiedExport =
      res?.kind === 'exported' && typeof res.export_number === 'number'
        ? activeTask?.exports.find(
            (e) => e.number === res.export_number && e.exact === true && e.filename.trim().length > 0,
          )
        : undefined;

    return (
      <article
        key={msgKey}
        className="rounded-2xl border border-[#E5E5E3] bg-white p-3.5 space-y-2.5 text-[13.5px]"
      >
        {/* Header: Result Kind + Timestamp + Copy */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {badge ? (
              <span className={`px-2 py-0.5 rounded text-[11.5px] font-medium ${badge.cls}`}>
                {badge.label}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] text-[11.5px]">
                历史只读记录
              </span>
            )}
            {res?.kind === 'quote' && !delivery?.hasVerifiedQuote && (
              <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium">
                缺少有效完整回读引用 · 已降级展示
              </span>
            )}
            {res?.kind === 'compare' &&
              matchedRefs.some((r) => r.grade !== 'full') && (
                <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[11px] font-medium">
                  含节选材料 · 未比对全文
                </span>
              )}
            {hasInvalidRef && (
              <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium">
                所引原件已失效
              </span>
            )}
            {msg.interrupted && (
              <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#52525B] text-[11px]">
                已中止
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#A1A1AA] tabular-nums">
            <span>{msg.time.slice(11, 16) || msg.time}</span>
            <button
              type="button"
              onClick={() => void handleCopyText(msgKey, msg.text)}
              className="text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-0.5 cursor-pointer"
              title="复制回答"
            >
              {copiedId === msgKey ? (
                <Check className="w-3.5 h-3.5 text-[#16A34A]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Assistant Explanation (Plain text, XSS-safe, separate from verbatim quote!) */}
        <div className="text-[#18181B] leading-relaxed whitespace-pre-wrap break-words">
          {msg.text}
        </div>

        {/* Verified Verbatim Quote Preview (Separate from explanation; NEVER upgrades excerpt to full!) */}
        {res?.kind === 'quote' && delivery?.hasVerifiedQuote && (
          <div className="space-y-1.5">
            {matchedRefs
              .filter((r) => r.valid && r.grade === 'full' && r.quote.trim())
              .map((r) => (
                <div
                  key={r.ref}
                  className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5]/50 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#15803D] flex-wrap">
                    <span className="font-semibold">
                      [{r.ref}] {r.title} · {r.version}
                    </span>
                    <span>{r.location}</span>
                  </div>
                  <blockquote className="text-[13px] text-[#18181B] font-medium leading-relaxed whitespace-pre-wrap">
                    “{r.quote}”
                  </blockquote>
                  <div className="text-[11px] text-[#71717A]">
                    该标识仅说明本次材料中可完整回读，现行效力请结合适用期间另行核对。
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Missing Material Alert */}
        {res?.kind === 'missing' && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[12.5px] text-[#B91C1C] space-y-1">
            <div className="font-semibold inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              原文或材料缺失（不可用其他版本顶替）
            </div>
            <div>请补充对应版本正文或选择明确已收录版本后再核对。</div>
          </div>
        )}

        {/* Clarify Options (Clicking fires a normal follow-up turn on the SAME task!) */}
        {res?.kind === 'clarify' && res.options && res.options.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[12px] text-[#71717A]">请选择要继续查询的版本或定位（沿用同一任务发起追问）：</div>
            <div className="flex items-center gap-2 flex-wrap">
              {res.options.map((opt) => (
                <button
                  key={`${opt.label}-${opt.question}`}
                  type="button"
                  disabled={submittingAsk || activeTask?.busy}
                  onClick={() => void handleSend(opt.question, isQueryReadOnly)}
                  className="px-3 py-1.5 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] disabled:opacity-50 text-[#DF5A2B] text-[12.5px] font-medium cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Verified Export Action (ONLY when result.export_number matches exact=true file!) */}
        {res?.kind === 'exported' && (
          <div
            className={`rounded-xl border px-3 py-2.5 text-[12.5px] flex items-center justify-between gap-2 flex-wrap ${
              verifiedExport
                ? 'border-[#BBF7D0] bg-[#ECFDF5]/60 text-[#15803D]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
            }`}
          >
            {verifiedExport ? (
              <>
                <div className="min-w-0">
                  <div className="font-semibold truncate">
                    版本 v{verifiedExport.number}：{verifiedExport.filename}
                  </div>
                  {!isLiveBuild && (
                    <div className="text-[11.5px] text-[#71717A]">
                      演练文件状态样例，未附真实 Word 字节
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void downloadExport(verifiedExport.number)}
                  className="shrink-0 h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> 下载 Word
                </button>
              </>
            ) : (
              <span>未在本任务导出列表中找到可校验的 exact=true 文件，暂不可标为导出成功。</span>
            )}
          </div>
        )}

        {/* Draft Result Prompt */}
        {res?.kind === 'draft' && (
          <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] px-3 py-2 text-[12.5px] flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[#18181B]">
              已生成修改建议（已确认字段未自动覆盖），请在草稿区逐项核对差异。
            </span>
            {onFocusDraftSection && (
              <button
                type="button"
                onClick={onFocusDraftSection}
                className="text-[#DF5A2B] font-medium hover:underline cursor-pointer shrink-0"
              >
                查看改动 →
              </button>
            )}
          </div>
        )}

        {/* Stopped / Failed Recovery Bar */}
        {(res?.kind === 'stopped' || res?.kind === 'failed') && (
          <div className="flex items-center gap-2 flex-wrap pt-0.5">
            <button
              type="button"
              onClick={() => void refreshActiveTask(true)}
              className="h-7.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[12px] text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> 核对最新状态
            </button>
            <button
              type="button"
              disabled={submittingAsk || activeTask?.busy}
              onClick={() => {
                const matchedUser = activeTask?.messages.find(
                  (u) => u.role === 'user' && u.client_turn_id === msg.client_turn_id,
                );
                if (matchedUser) void handleSend(matchedUser.text, isQueryReadOnly);
              }}
              className="h-7.5 px-2.5 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[12px] text-[#DF5A2B] font-medium cursor-pointer"
            >
              重新发起本轮
            </button>
          </div>
        )}

        {/* Turn Warnings */}
        {res && res.warnings.length > 0 && (
          <div className="rounded-lg bg-[#FFFBF9] border border-[#F5D0C5] px-2.5 py-1.5 text-[12px] text-[#B91C1C] space-y-0.5">
            {res.warnings.map((w, wi) => (
              <div key={wi}>• {w}</div>
            ))}
          </div>
        )}

        {/* Collapsible Sources & Explicit Transfer Actions (Default concise, expand on demand!) */}
        {(matchedRefs.length > 0 || (isQueryReadOnly && !isHistoricalLegacy && onTransferToInspection)) && (
          <div className="pt-1.5 border-t border-[#EFEFED] space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {matchedRefs.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSourceIds((prev) => ({ ...prev, [msgKey]: !prev[msgKey] }))
                  }
                  className="text-[12px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#DF5A2B]" />
                  <span>
                    本轮关联来源（{matchedRefs.length}）
                    {hasInvalidRef ? ' · 含已失效' : ''}
                  </span>
                  {sourceExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : (
                <span />
              )}

              {isQueryReadOnly && !isHistoricalLegacy && onTransferToInspection && (
                <button
                  type="button"
                  onClick={() => onTransferToInspection(msg)}
                  className="text-[12px] font-medium text-[#DF5A2B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  转入隐患核查（本机保留只读来源）
                </button>
              )}
            </div>

            {sourceExpanded && matchedRefs.length > 0 && (
              <div className="space-y-1.5">
                {matchedRefs.map((r) => {
                  const g = GRADE_META[r.valid ? r.grade : 'unavailable'];
                  return (
                    <button
                      key={r.ref}
                      type="button"
                      onClick={() => {
                        setFocusedRefCode(r.ref);
                        onInspectRef?.(r.ref);
                      }}
                      className={`w-full text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer space-y-1 ${
                        r.valid
                          ? 'border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B]'
                          : 'border-[#FECACA] bg-[#FEF2F2]/60 opacity-85'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className={`text-[12px] font-medium ${
                            r.valid ? 'text-[#18181B]' : 'text-[#B91C1C] line-through'
                          }`}
                        >
                          [{r.ref}] {r.title} · {r.version}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-[11px] ${g.cls}`}>
                          {g.label}
                        </span>
                      </div>
                      <div className="text-[11.5px] text-[#71717A]">{r.location}</div>
                      {r.restriction && (
                        <div className="text-[11.5px] text-[#B91C1C]">{r.restriction}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div
      className={`flex flex-col h-full min-h-0 bg-white relative ${
        dragOver ? 'ring-2 ring-inset ring-[#DF5A2B] bg-[#FFFBF9]' : ''
      }`}
      onDragOver={(e) => {
        if (!canAttachments) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (!canAttachments) return;
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) {
          void handleFileList(e.dataTransfer.files);
        }
      }}
    >
      {/* Column Header */}
      <div className="px-4 py-3 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[#DF5A2B] shrink-0" />
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-[#18181B] truncate">
              {perspective === 'process' ? '当前任务协办助手' : '连续对话与追问'}
            </div>
            <div className="text-[11.5px] text-[#71717A] truncate">
              {activeTask
                ? `${isQueryReadOnly ? '只读咨询（不建单）' : '核查任务 · 授权每轮独立'} · rev ${activeTask.rev}`
                : isQueryReadOnly
                  ? '可直接提问查法规与方法，默认不建业务单'
                  : '关联当前核查任务，按本轮授权协同处理'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {perspective === 'process' && onCollapseInProcess && (
            <button
              type="button"
              onClick={onCollapseInProcess}
              className="hidden lg:inline-flex items-center h-7 px-2 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] text-[#71717A] cursor-pointer"
              title="收起右侧助手栏"
            >
              收起
            </button>
          )}
        </div>
      </div>

      {/* Contextual Action Shortcuts Strip (Process-First prioritized quick actions!) */}
      {activeTask && (
        <div className="px-3.5 py-2 border-b border-[#EFEFED] bg-[#FAFAFA]/60 flex items-center gap-1.5 flex-wrap shrink-0">
          {latestRef && (
            <button
              type="button"
              onClick={() => {
                setFocusedRefCode(latestRef.ref);
                onInspectRef?.(latestRef.ref);
              }}
              className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[12px] text-[#18181B] cursor-pointer"
            >
              核对原文 [{latestRef.ref}]
            </button>
          )}
          {hasPendingProposals && (
            <>
              <button
                type="button"
                onClick={onFocusDraftSection}
                className="px-2.5 py-1 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[12px] text-[#DF5A2B] font-medium cursor-pointer"
              >
                查看改动（{Object.keys(activeTask.proposals).length}项）
              </button>
              <button
                type="button"
                onClick={() => void decideProposals([])}
                className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] text-[#52525B] cursor-pointer"
              >
                保留原值
              </button>
            </>
          )}
          {!isQueryReadOnly && !hasPendingProposals && onFocusDraftSection && (
            <button
              type="button"
              onClick={onFocusDraftSection}
              className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[12px] text-[#18181B] cursor-pointer"
            >
              补到本单
            </button>
          )}
        </div>
      )}

      {/* Connection / Offline / Degraded Alert (Honest, NEVER masks live failures!) */}
      {connection.phase !== 'ready' && connection.errorMessage && (
        <div
          className={`mx-3.5 mt-3 rounded-xl border px-3 py-2.5 text-[12.5px] flex items-start justify-between gap-2 shrink-0 ${
            connection.phase === 'offline'
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
              : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
          }`}
        >
          <div className="flex items-start gap-1.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="leading-snug">
              <div className="font-semibold">
                {connection.phase === 'loading'
                  ? '正在连接安全助手服务…'
                  : connection.phase === 'offline'
                    ? '安全助手服务未连接（无演示回退，已保留输入）'
                    : '本机模型暂未就绪'}
              </div>
              <div className="mt-0.5 opacity-90">{connection.errorMessage}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshCapabilitiesAndState()}
            className="shrink-0 px-2.5 py-1 rounded-lg border border-current/25 bg-white text-[12px] font-medium cursor-pointer"
          >
            重连
          </button>
        </div>
      )}

      {/* Last API Error / 409 Conflict Banner (Preserves local composer text!) */}
      {lastError && (
        <div className="mx-3.5 mt-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[12.5px] text-[#B91C1C] space-y-2 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-snug">
                {lastError.message}
                {lastError.status ? `（HTTP ${lastError.status}）` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={clearLastError}
              className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
              aria-label="关闭错误提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {lastError.isRevConflict && (
            <button
              type="button"
              onClick={() => void refreshActiveTask(true)}
              className="min-h-7 py-1 px-2.5 rounded-lg bg-[#B91C1C] text-white text-[12px] leading-snug font-medium inline-flex items-center gap-1 cursor-pointer text-left"
            >
              <RefreshCw className="w-3 h-3 shrink-0" /> 刷新最新状态（保留未提交文本）
            </button>
          )}
        </div>
      )}

      {/* Scrollable Message Thread */}
      <div
        ref={messageScrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3 bg-[#F7F7F5]/60"
      >
        {!activeTask || activeTask.messages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D4D4D2] bg-white p-4 space-y-2.5 text-[13px] text-[#52525B]">
            <div className="font-semibold text-[#18181B]">
              {isQueryReadOnly
                ? '直接输入法规、条款或排查问题'
                : '围绕当前核查任务与材料展开协作'}
            </div>
            <p className="text-[12.5px] text-[#71717A] leading-relaxed">
              {isQueryReadOnly
                ? '无需预先新建知识库或配置模型；查询默认只读，不会自动创建台账记录。'
                : '默认只读讨论，不擅自改写底稿；仅在您本轮明确勾选字段授权时才提交修改建议。'}
            </p>
            {!isLiveBuild && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11.5px] text-[#A1A1AA]">演练快捷问句：</div>
                {(isQueryReadOnly
                  ? [
                      '第八条是什么？',
                      '对比甲乙的第八条。',
                      '丙版第八条呢？',
                    ]
                  : [
                      '这些材料能确认什么，还缺什么？拟三点分工，先别写。',
                      '叫松柏方案，第二点先核对双方签认的区域图。',
                      '把刚才那版只写进双方分工，别动其他字段。',
                    ]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setComposerText(preset)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] text-[12px] text-[#18181B] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          activeTask.messages.map((m, i) => renderMessageCard(m, i))
        )}

        {/* Real Server Progress Banner while busy=true (NEVER fake progress when not busy!) */}
        {activeTask?.busy && (
          <div className="rounded-xl border border-[#F5D0C5] bg-[#FFF4F0] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
            <div className="flex items-center gap-2 text-[#18181B] min-w-0">
              <Loader2 className="w-4 h-4 text-[#DF5A2B] animate-spin shrink-0" />
              <span className="truncate">
                {activeTask.progress || '后端正在处理当前轮次…'}
              </span>
            </div>
            <button
              type="button"
              disabled={stoppingTask}
              onClick={() => void stopCurrentTask()}
              className="shrink-0 h-7 px-2.5 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <StopCircle className="w-3.5 h-3.5" />
              {stoppingTask ? '停止中…' : '停止'}
            </button>
          </div>
        )}

        {/* Task-level error without new assistant turn */}
        {activeTask && !activeTask.busy && activeTask.error && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#B91C1C] flex items-center justify-between gap-2">
            <span>任务提示：{activeTask.error}</span>
            <button
              type="button"
              onClick={() => void refreshActiveTask(true)}
              className="text-[12px] underline shrink-0 cursor-pointer"
            >
              刷新
            </button>
          </div>
        )}
      </div>

      {/* Drag-and-drop overlay hint */}
      {dragOver && canAttachments && (
        <div className="absolute inset-0 z-20 bg-[#FFF4F0]/90 flex items-center justify-center pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-[#DF5A2B] bg-white px-6 py-4 text-center space-y-1">
            <div className="text-[14px] font-semibold text-[#DF5A2B]">
              松开以上传资料至当前任务
            </div>
            <div className="text-[12px] text-[#71717A]">
              仅支持 TXT / DOCX / PDF（单件 ≤ 10 MiB）
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Composer + Per-Turn Independent Authorization Strip */}
      <div className="border-t border-[#E5E5E3] bg-white p-3 space-y-2 shrink-0">
        {/* Per-turn authorization summary / expander */}
        <div className="flex items-center justify-between gap-2 flex-wrap text-[12px]">
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1 text-[#52525B] cursor-pointer">
              <input
                type="checkbox"
                checked={turnAuth.publicSearch}
                onChange={(e) =>
                  setTurnAuth((p) => ({ ...p, publicSearch: e.target.checked }))
                }
                className="accent-[#DF5A2B] w-3.5 h-3.5"
              />
              查公用资料
            </label>

            {canDraftAuth && (
              <button
                type="button"
                onClick={() => setShowAuthOptions((v) => !v)}
                className={`px-2 py-0.5 rounded-md border text-[11.5px] font-medium cursor-pointer inline-flex items-center gap-1 ${
                  turnAuth.allowDraft || turnAuth.allowExport
                    ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                    : 'border-[#E5E5E3] bg-[#FAFAFA] text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {turnAuth.allowDraft
                  ? `本轮授权改稿：${turnAuth.draftFields.map((f) => SWA_FIELD_META[f].label).join('、')}`
                  : '本轮权限：仅讨论（不改稿）'}
                {showAuthOptions ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            )}
          </div>

          {canAttachments && (
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".txt,.docx,.pdf"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void handleFileList(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2 py-0.5 rounded-md border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[11.5px] text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
                title="上传 TXT/DOCX/PDF 资料至当前任务"
              >
                <Paperclip className="w-3 h-3 text-[#DF5A2B]" />
                传资料
              </button>
            </div>
          )}
        </div>

        {/* Expanded Per-Turn Authorization Panel (Strictly reset after submission or task switch!) */}
        {showAuthOptions && canDraftAuth && (
          <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] p-2.5 space-y-2 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#18181B]">
                本轮单次授权（仅对本次发问生效，发送后自动清零）
              </span>
              {canAttachments && (
                <select
                  aria-label="上传资料类别"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value as Category)}
                  className="h-6.5 px-1.5 rounded border border-[#E5E5E3] bg-white text-[11.5px]"
                >
                  <option value="现场记录">传资料类别：现场记录</option>
                  <option value="企业制度">传资料类别：企业制度</option>
                  <option value="分工材料">传资料类别：分工材料</option>
                  <option value="其他资料">传资料类别：其他资料</option>
                </select>
              )}
            </div>
            <div className="space-y-1">
              <div className="text-[11.5px] text-[#71717A]">
                允许助手提出修改建议的字段（未勾选字段禁止改动）：
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {SWA_FIELDS.map((f) => {
                  const checked = turnAuth.allowDraft && turnAuth.draftFields.includes(f);
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => toggleDraftField(f)}
                      className={`px-2 py-0.5 rounded-md border text-[11.5px] cursor-pointer ${
                        checked
                          ? 'border-[#DF5A2B] bg-[#DF5A2B] text-white font-medium'
                          : 'border-[#E5E5E3] bg-white text-[#52525B] hover:border-[#18181B]'
                      }`}
                    >
                      {SWA_FIELD_META[f].label}
                    </button>
                  );
                })}
              </div>
            </div>
            {canWordAuth && (
              <label className="inline-flex items-center gap-1.5 text-[#52525B] cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={turnAuth.allowExport}
                  onChange={(e) =>
                    setTurnAuth((p) => ({ ...p, allowExport: e.target.checked }))
                  }
                  className="accent-[#DF5A2B] w-3.5 h-3.5"
                />
                本轮允许触发 Word 导出（通常建议核对完底稿后手动点「生成 Word」）
              </label>
            )}
          </div>
        )}

        {/* Stable Textarea + Submit / Stop */}
        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0 relative">
            <textarea
              rows={2}
              maxLength={SWA_MAX_QUESTION_LEN}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={() => setIsComposing(false)}
              onKeyDown={handleKeyDown}
              placeholder={
                isQueryReadOnly
                  ? '输入要查询的法规、版本或对比问题（Enter 发送，Shift+Enter 换行）…'
                  : '输入核查问题或分工说明（Enter 发送，Shift+Enter 换行）…'
              }
              className="w-full px-3 py-2 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white focus:border-[#18181B] focus:outline-none text-[13.5px] text-[#18181B] leading-relaxed resize-none"
            />
            {composerText.length > 5000 && (
              <span className="absolute right-2.5 bottom-1.5 text-[10.5px] text-[#A1A1AA] tabular-nums">
                {composerText.length}/{SWA_MAX_QUESTION_LEN}
              </span>
            )}
          </div>

          {activeTask?.busy ? (
            <button
              type="button"
              disabled={stoppingTask}
              onClick={() => void stopCurrentTask()}
              className="h-10 px-3.5 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <StopCircle className="w-4 h-4" />
              停止
            </button>
          ) : (
            <button
              type="button"
              disabled={submittingAsk || !composerText.trim()}
              onClick={() => void handleSend()}
              className="h-10 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {submittingAsk ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              发送
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
