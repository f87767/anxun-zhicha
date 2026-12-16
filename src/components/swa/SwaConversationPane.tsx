import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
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

export type ConversationLayoutMode = 'home-centered' | 'wide-thread' | 'split-column';

interface Props {
  /** Context kind of the current main entry ('query' or 'inspection') when activeTask is still null */
  entryKind: 'query' | 'inspection';
  /** Current layout presentation mode (SAME mounted component & textarea across all 3 modes!) */
  layoutMode: ConversationLayoutMode;
  /** Optional explicit context to bind if user sends a first message when activeTask is null */
  pendingContext?: Context;
  /** Callback when user clicks a ref citation or "查看依据" */
  onInspectRef?: (refCode: string, turnId?: string) => void;
  /** Callback when user clicks "查看改动" or "补到本单" */
  onFocusDraftSection?: () => void;
  /** Callback when user clicks explicit transfer from query -> inspection */
  onTransferToInspection?: (msg: Message) => void;
  /** Optional compact collapse button in inspection Process-First mode */
  onCollapseInProcess?: () => void;
}

const HOME_QUERY_EXAMPLES = [
  '煤矿重大事故隐患怎么判定？',
  '帮我对比这份规定的新旧版本',
  '二号车间地面积尘，需要核实什么？',
];

const GRADE_META: Record<Ref['grade'], { label: string; cls: string }> = {
  full: { label: '可完整回读', cls: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]' },
  excerpt: { label: '节选材料', cls: 'bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]' },
  clue: { label: '参考线索', cls: 'bg-[#F3F3F1] text-[#52525B] border border-[#E5E5E3]' },
  unavailable: { label: '已失效/不可用', cls: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]' },
};

const RESULT_KIND_BADGE: Record<
  NonNullable<Message['result']>['kind'],
  { label: string; cls: string }
> = {
  answer: { label: '分析说明', cls: 'bg-[#F3F3F1] text-[#52525B]' },
  quote: { label: '原文回读', cls: 'bg-[#ECFDF5] text-[#15803D]' },
  compare: { label: '版本比对', cls: 'bg-[#EFF6FF] text-[#1D4ED8]' },
  clarify: { label: '需明确范围', cls: 'bg-[#FFF4F0] text-[#DF5A2B]' },
  missing: { label: '待补材料', cls: 'bg-[#FEF2F2] text-[#B91C1C]' },
  draft: { label: '底稿建议', cls: 'bg-[#FFF4F0] text-[#DF5A2B]' },
  exported: { label: '已生成版本', cls: 'bg-[#ECFDF5] text-[#15803D]' },
  stopped: { label: '已停止', cls: 'bg-[#F3F3F1] text-[#52525B]' },
  failed: { label: '未完成', cls: 'bg-[#FEF2F2] text-[#B91C1C]' },
};

/**
 * Single Shared SWA-4.1 Conversation Pane.
 * - Mounted ONCE across `home-centered`, `wide-thread`, `split-column`, and inspection
 *   `process` <-> `assistant` perspective flips.
 * - Contains ONE `<textarea>` DOM node at a stable React position so cursor, IME composition,
 *   unsaved text, scroll position, and per-turn authorizations survive all layout transitions!
 * - Renders model output strictly as safe plain text (zero innerHTML).
 */
export const SwaConversationPane: React.FC<Props> = ({
  entryKind,
  layoutMode,
  pendingContext,
  onInspectRef,
  onFocusDraftSection,
  onTransferToInspection,
  onCollapseInProcess,
}) => {
  const {
    isLiveBuild,
    connection,
    switchingToTaskId,
    creatingTask,
    refreshCapabilitiesAndState,
    activeTask,
    perspective,
    openQueryEvidence,
    setFocusedRefCode,
    setFocusedTurnId,
    composerText,
    setComposerText,
    turnAuth,
    setTurnAuth,
    submittingAsk,
    stoppingTask,
    activeUnconfirmedTurn,
    hasUnconfirmedPendingTurn,
    verifyUnconfirmedTurn,
    abandonUnconfirmedTurnAndUnlock,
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
  const [pendingExampleOverwrite, setPendingExampleOverwrite] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);

  const isHomeCentered = layoutMode === 'home-centered';
  const isWideThread = layoutMode === 'wide-thread';
  const caps = connection.capabilities;
  const isSwitching = Boolean(switchingToTaskId);
  const sendBlockedByUnconfirmed = Boolean(activeUnconfirmedTurn);
  const sendLocked = Boolean(
    submittingAsk || activeTask?.busy || isSwitching || sendBlockedByUnconfirmed || creatingTask,
  );
  const effectiveKind = activeTask ? activeTask.context.kind : entryKind;
  const isQueryReadOnly = effectiveKind === 'query';
  // Attachment button only shown when server supports attachments AND an active task exists (never pre-creates a task!)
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

  // Auto-collapse one-shot authorization drawer when switching tasks or entering unconfirmed lock
  useEffect(() => {
    setShowAuthOptions(false);
  }, [activeTask?.id, isSwitching, sendBlockedByUnconfirmed]);

  // Auto-grow the SINGLE textarea smoothly according to layoutMode & text length
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const minH = isHomeCentered ? 100 : 48;
    const maxH = isHomeCentered ? 260 : 180;
    el.style.height = 'auto';
    const nextH = Math.min(maxH, Math.max(minH, el.scrollHeight));
    el.style.height = `${nextH}px`;
  }, [composerText, isHomeCentered, layoutMode]);

  // Dismiss example overwrite prompt if user clears composer manually
  useEffect(() => {
    if (!composerText.trim() && pendingExampleOverwrite) {
      setPendingExampleOverwrite(null);
    }
  }, [composerText, pendingExampleOverwrite]);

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
    if (!targetQ || sendLocked) return;
    setPendingExampleOverwrite(null);
    const ok = await submitAsk({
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
    if (ok) {
      setShowAuthOptions(false);
    }
    requestAnimationFrame(() => {
      const el = messageScrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Respect IME composition strictly: Enter sends, Shift+Enter inserts newline.
    // Issue 03 FIX: Block Enter submit when unconfirmed pending turn or task switch lock is active!
    if (e.key === 'Enter' && !e.shiftKey && !isComposing && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (sendLocked) return;
      void handleSend();
    }
  };

  const handleExampleClick = (example: string) => {
    const current = composerText.trim();
    if (current.length > 0 && current !== example) {
      // Protect existing unsent text before overwriting!
      setPendingExampleOverwrite(example);
      return;
    }
    setPendingExampleOverwrite(null);
    setComposerText(example);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(example.length, example.length);
      }
    });
  };

  const confirmExampleOverwrite = () => {
    if (!pendingExampleOverwrite) return;
    const text = pendingExampleOverwrite;
    setPendingExampleOverwrite(null);
    setComposerText(text);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(text.length, text.length);
      }
    });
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

  const handleInspectBasis = (refCode: string, turnId?: string) => {
    if (isQueryReadOnly) {
      openQueryEvidence(refCode, turnId ?? null);
    } else {
      setFocusedRefCode(refCode);
      setFocusedTurnId(turnId ?? null);
    }
    onInspectRef?.(refCode, turnId);
  };

  const renderMessageCard = (msg: Message, idx: number) => {
    const msgKey = `${msg.client_turn_id}-${msg.role}-${idx}`;
    const isUser = msg.role === 'user';

    if (isUser) {
      return (
        <div key={msgKey} className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#18181B] text-white px-4 py-3 space-y-1">
            <div className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
              {msg.text}
            </div>
            <div className="flex items-center justify-end gap-2 text-[12px] text-white/60 tabular-nums">
              <span>{msg.time.slice(11, 16) || msg.time}</span>
              <button
                type="button"
                onClick={() => void handleCopyText(msgKey, msg.text)}
                className="hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
                title="复制提问"
              >
                {copiedId === msgKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      );
    }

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
        className="rounded-2xl border border-[#E5E5E3] bg-white p-4 space-y-3 text-[15px]"
      >
        {/* Header: Result Kind + Timestamp + Copy */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {badge ? (
              <span className={`px-2 py-0.5 rounded-md text-[12.5px] font-medium ${badge.cls}`}>
                {badge.label}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-[#F3F3F1] text-[#71717A] text-[12.5px]">
                历史只读记录
              </span>
            )}
            {res?.kind === 'quote' && !delivery?.hasVerifiedQuote && (
              <span className="px-2 py-0.5 rounded-md bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium">
                缺少可完整回读引用 · 已降级展示
              </span>
            )}
            {res?.kind === 'compare' && matchedRefs.some((r) => r.grade !== 'full') && (
              <span className="px-2 py-0.5 rounded-md bg-[#FFF4F0] text-[#DF5A2B] text-[12px] font-medium">
                含节选材料 · 非全文比对
              </span>
            )}
            {hasInvalidRef && (
              <span className="px-2 py-0.5 rounded-md bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium">
                所引原件已失效
              </span>
            )}
            {msg.interrupted && (
              <span className="px-2 py-0.5 rounded-md bg-[#F3F3F1] text-[#52525B] text-[12px]">
                已中止
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-[12px] text-[#A1A1AA] tabular-nums">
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

        {/* Assistant Explanation (Plain text, XSS-safe, separate from verbatim quote) */}
        <div className="text-[#18181B] text-[15px] leading-relaxed whitespace-pre-wrap break-words">
          {msg.text}
        </div>

        {/* Verified Verbatim Quote Preview */}
        {res?.kind === 'quote' && delivery?.hasVerifiedQuote && (
          <div className="space-y-2">
            {matchedRefs
              .filter((r) => r.valid && r.grade === 'full' && r.quote.trim())
              .map((r) => (
                <div
                  key={r.ref}
                  className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5]/50 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[13px] text-[#15803D] flex-wrap">
                    <span className="font-semibold">
                      [{r.ref}] {r.title} · {r.version}
                    </span>
                    <span>{r.location}</span>
                  </div>
                  <blockquote className="text-[14.5px] text-[#18181B] font-medium leading-relaxed whitespace-pre-wrap">
                    “{r.quote}”
                  </blockquote>
                  <div className="text-[12.5px] text-[#71717A]">
                    该标识仅说明本次材料中可完整回读，现行效力请结合适用期间另行核对。
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Missing Material Guidance ("还缺什么、补充后能判断什么", NEVER calls missing text "no rule"!) */}
        {res?.kind === 'missing' && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-[13.5px] text-[#B91C1C] space-y-1.5">
            <div className="font-semibold inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              当前缺少可核对正文或关键材料（不代表没有相关规定，也不以其他版本顶替）
            </div>
            <div className="text-[#7F1D1D] leading-relaxed">
              补充对应版本原件或明确所需核查的现场条件后，可继续核对具体条款要求与判定结论。
            </div>
            {res.options && res.options.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap pt-1">
                {res.options.map((opt) => (
                  <button
                    key={`${opt.label}-${opt.question}`}
                    type="button"
                    disabled={sendLocked}
                    onClick={() => void handleSend(opt.question, isQueryReadOnly)}
                    className="px-3 py-1.5 rounded-lg border border-[#DF5A2B] bg-white hover:bg-[#FFF4F0] disabled:opacity-50 disabled:cursor-not-allowed text-[#DF5A2B] text-[13px] font-medium cursor-pointer"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Clarify Options (Clicking sends follow-up turn on the SAME task) */}
        {res?.kind === 'clarify' && res.options && res.options.length > 0 && (
          <div className="space-y-2 pt-0.5">
            <div className="text-[13px] text-[#71717A]">选择需要继续核对的版本或方向：</div>
            <div className="flex items-center gap-2 flex-wrap">
              {res.options.map((opt) => (
                <button
                  key={`${opt.label}-${opt.question}`}
                  type="button"
                  disabled={sendLocked}
                  onClick={() => void handleSend(opt.question, isQueryReadOnly)}
                  className="px-3 py-1.5 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] disabled:opacity-50 disabled:cursor-not-allowed text-[#DF5A2B] text-[13px] font-medium cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Verified Export Action */}
        {res?.kind === 'exported' && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-[13.5px] flex items-center justify-between gap-2 flex-wrap ${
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
                    <div className="text-[12.5px] text-[#71717A]">
                      演练文件状态样例，未附真实 Word 字节
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void downloadExport(verifiedExport.number)}
                  className="shrink-0 h-8.5 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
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
          <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] px-3.5 py-2.5 text-[13.5px] flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[#18181B]">
              已生成修改建议（已确认字段未被覆盖），请在底稿区逐项核对差异。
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
              className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[13px] text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> 核对最新状态
            </button>
            <button
              type="button"
              disabled={sendLocked}
              onClick={() => {
                const matchedUser = activeTask?.messages.find(
                  (u) => u.role === 'user' && u.client_turn_id === msg.client_turn_id,
                );
                if (matchedUser) void handleSend(matchedUser.text, isQueryReadOnly);
              }}
              className="h-8 px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] disabled:opacity-50 disabled:cursor-not-allowed text-[13px] text-[#DF5A2B] font-medium cursor-pointer"
            >
              重新发起本轮
            </button>
          </div>
        )}

        {/* Turn Warnings */}
        {res && res.warnings.length > 0 && (
          <div className="rounded-xl bg-[#FFFBF9] border border-[#F5D0C5] px-3 py-2 text-[13px] text-[#B91C1C] space-y-0.5">
            {res.warnings.map((w, wi) => (
              <div key={wi}>• {w}</div>
            ))}
          </div>
        )}

        {/* Primary Action Footer: "查看依据" (opens split evidence pane) + Collapsible Source Preview + Explicit "转入隐患核查" */}
        {(matchedRefs.length > 0 || (isQueryReadOnly && !isHistoricalLegacy && onTransferToInspection)) && (
          <div className="pt-2 border-t border-[#EFEFED] space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {matchedRefs.length > 0 && (
                  <>
                    <button
                      type="button"
                      data-testid="view-evidence-btn"
                      onClick={() => handleInspectBasis(matchedRefs[0].ref, msg.client_turn_id)}
                      className="h-8 px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[#DF5A2B] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      {res?.kind === 'compare'
                        ? `查看对照依据（${matchedRefs.length}）`
                        : `查看依据（${matchedRefs.length}）`}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSourceIds((prev) => ({ ...prev, [msgKey]: !prev[msgKey] }))
                      }
                      className="text-[13px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{sourceExpanded ? '收起条文列表' : '展开条文列表'}</span>
                      {sourceExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </>
                )}
              </div>

              {isQueryReadOnly && !isHistoricalLegacy && onTransferToInspection && (
                <button
                  type="button"
                  data-testid="transfer-to-inspection-btn"
                  disabled={creatingTask || isSwitching}
                  onClick={() => onTransferToInspection(msg)}
                  className="text-[13px] font-medium text-[#52525B] hover:text-[#DF5A2B] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-[#DF5A2B]" />
                  {creatingTask ? '正在转入…' : '转入隐患核查'}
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
                      onClick={() => handleInspectBasis(r.ref, msg.client_turn_id)}
                      className={`w-full text-left rounded-xl border px-3 py-2 transition-colors cursor-pointer space-y-1 ${
                        r.valid
                          ? 'border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B]'
                          : 'border-[#FECACA] bg-[#FEF2F2]/60 opacity-85'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className={`text-[13px] font-medium ${
                            r.valid ? 'text-[#18181B]' : 'text-[#B91C1C] line-through'
                          }`}
                        >
                          [{r.ref}] {r.title} · {r.version}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[11.5px] ${g.cls}`}>
                          {g.label}
                        </span>
                      </div>
                      <div className="text-[12.5px] text-[#71717A]">{r.location}</div>
                      {r.restriction && (
                        <div className="text-[12.5px] text-[#B91C1C]">{r.restriction}</div>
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

  const placeholderText = isQueryReadOnly
    ? '输入法规名称、条款，或描述你看到的现场情况'
    : perspective === 'process'
      ? '补充现场情况，助手会整理到当前草稿'
      : '输入核查问题或补充现场情况（默认仅讨论，不擅自改稿）';

  const alertsBlock = (
    <>
      {/* Connection / Offline / Degraded Alert */}
      {connection.phase !== 'ready' && connection.errorMessage && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-[13px] flex items-start justify-between gap-2.5 shrink-0 ${
            connection.phase === 'offline'
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
              : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="leading-snug">
              <div className="font-semibold">
                {connection.phase === 'loading'
                  ? '正在连接本地安全助手服务…'
                  : connection.phase === 'offline'
                    ? '安全助手服务暂未连接（已保留您输入的内容）'
                    : '本机模型暂未就绪'}
              </div>
              <div className="mt-0.5 opacity-90">{connection.errorMessage}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshCapabilitiesAndState()}
            className="shrink-0 px-2.5 py-1 rounded-lg border border-current/25 bg-white text-[12.5px] font-medium cursor-pointer"
          >
            重试连接
          </button>
        </div>
      )}

      {/* Issue 03 FIX: Unconfirmed Pending Turn Receipt Lock & Explicit Non-Deadlocking Recovery Banner */}
      {activeUnconfirmedTurn && (
        <div
          data-testid="unconfirmed-turn-banner"
          className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] text-[#92400E] space-y-2 shrink-0"
        >
          <div className="flex items-start justify-between gap-2.5 flex-wrap">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-snug">
                {activeUnconfirmedTurn.status === 'unknown' ? (
                  <>
                    上轮提交（轮次{' '}
                    <span className="font-mono">{activeUnconfirmedTurn.clientTurnId.slice(0, 8)}</span>
                    ）响应中断，收件状态未知。已锁定本单发送并重置授权为仅讨论，您可继续编辑下一句并先核对收件。
                  </>
                ) : (
                  <>
                    服务端当前记录暂未查到上轮编号（
                    <span className="font-mono">{activeUnconfirmedTurn.clientTurnId.slice(0, 8)}</span>
                    ）。单次未查到不能直接断定已拒绝，请勿盲目重复授权；可再次核对，或确认后解除发送锁定。
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap pl-6">
            <button
              type="button"
              data-testid="check-pending-turn-btn"
              disabled={activeUnconfirmedTurn.checking || isSwitching}
              onClick={() => void verifyUnconfirmedTurn()}
              className="h-8 px-3 rounded-lg bg-[#92400E] hover:bg-[#78350F] disabled:opacity-50 text-white text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${activeUnconfirmedTurn.checking ? 'animate-spin' : ''}`} />
              {activeUnconfirmedTurn.checking
                ? '核对中…'
                : activeUnconfirmedTurn.status === 'unknown'
                  ? '核对收件状态'
                  : '再次核对收件'}
            </button>
            {activeUnconfirmedTurn.status === 'not_found_after_check' && (
              <button
                type="button"
                data-testid="unlock-unconfirmed-turn-btn"
                onClick={abandonUnconfirmedTurnAndUnlock}
                className="h-8 px-3 rounded-lg border border-[#F59E0B] bg-white hover:bg-[#FEF3C7] text-[#92400E] text-[12.5px] font-medium cursor-pointer"
              >
                确认未收件并解除锁定（重置仅讨论）
              </button>
            )}
          </div>
        </div>
      )}

      {/* Last API Error / 409 Conflict Banner */}
      {lastError && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#B91C1C] space-y-2 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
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
          <div className="flex items-center gap-2 flex-wrap">
            {lastError.isRevConflict && (
              <button
                type="button"
                onClick={() => void refreshActiveTask(true)}
                className="min-h-7.5 py-1 px-3 rounded-lg bg-[#B91C1C] text-white text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" /> 刷新最新状态（保留输入与草稿）
              </button>
            )}
            {lastError.status === 0 && (
              <button
                type="button"
                onClick={() => void refreshActiveTask(true)}
                className="min-h-7.5 py-1 px-3 rounded-lg border border-[#FECACA] bg-white text-[#B91C1C] text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" /> 核对服务端状态
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div
      className={`flex flex-col h-full min-h-0 relative ${
        isHomeCentered
          ? 'bg-[#F7F7F5] overflow-y-auto'
          : isWideThread
            ? 'bg-[#F7F7F5]'
            : 'bg-white'
      } ${dragOver ? 'ring-2 ring-inset ring-[#DF5A2B] bg-[#FFFBF9]' : ''}`}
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
      {/* 1. Split-Column Assistant Header (Shown ONLY in split-column for inspection, NEVER on blank query home or wide thread!) */}
      {layoutMode === 'split-column' && !isQueryReadOnly && (
        <div className="px-4 py-2.5 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#DF5A2B] shrink-0" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#18181B] truncate">
                {perspective === 'process' ? '现场协办助手' : '连续对话'}
              </div>
              <div className="text-[12.5px] text-[#71717A] truncate">
                {turnAuth.allowDraft
                  ? `本轮已授权改稿：${turnAuth.draftFields.map((f) => SWA_FIELD_META[f].label).join('、')}`
                  : '当前仅讨论，未授权改稿'}
              </div>
            </div>
          </div>

          {perspective === 'process' && onCollapseInProcess && (
            <button
              type="button"
              onClick={onCollapseInProcess}
              className="hidden lg:inline-flex items-center h-7.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] text-[#71717A] cursor-pointer shrink-0"
              title="收起右侧助手栏"
            >
              收起
            </button>
          )}
        </div>
      )}

      {/* Contextual Shortcuts Strip in Inspection Split-Column */}
      {layoutMode === 'split-column' && !isQueryReadOnly && activeTask && (latestRef || hasPendingProposals) && (
        <div className="px-3.5 py-2 border-b border-[#EFEFED] bg-[#FAFAFA]/70 flex items-center gap-1.5 flex-wrap shrink-0">
          {latestRef && (
            <button
              type="button"
              onClick={() => handleInspectBasis(latestRef.ref)}
              className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[12.5px] text-[#18181B] cursor-pointer"
            >
              核对原文 [{latestRef.ref}]
            </button>
          )}
          {hasPendingProposals && (
            <>
              <button
                type="button"
                onClick={onFocusDraftSection}
                className="px-2.5 py-1 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[12.5px] text-[#DF5A2B] font-medium cursor-pointer"
              >
                待审建议（{Object.keys(activeTask.proposals).length}）
              </button>
              <button
                type="button"
                disabled={isSwitching || activeTask.busy}
                onClick={() => void decideProposals([])}
                className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] disabled:opacity-50 text-[12.5px] text-[#52525B] cursor-pointer"
              >
                保留原值
              </button>
            </>
          )}
        </div>
      )}

      {/* 2. Home Vertical Top Spacer (Positions hero visual center at ~40%-45% of available height) */}
      {isHomeCentered && <div className="flex-[0.38] min-h-[28px]" />}

      {/* 3. Scrollable Message Thread (Mounted when NOT home-centered) */}
      {!isHomeCentered && (
        <div
          ref={messageScrollRef}
          className={`flex-1 min-h-0 overflow-y-auto ${
            isWideThread ? 'px-4 sm:px-6 py-5' : 'px-3.5 py-3.5 bg-[#F7F7F5]/60'
          }`}
        >
          <div
            className={`${
              isWideThread ? 'max-w-[840px] mx-auto w-full space-y-4' : 'space-y-3'
            }`}
          >
            {alertsBlock}

            {!activeTask || activeTask.messages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D4D4D2] bg-white p-4 space-y-1.5 text-[14px] text-[#52525B]">
                <div className="font-semibold text-[#18181B]">
                  {isQueryReadOnly ? '直接提问即可开始查法规与方法' : '围绕当前核查底稿展开协作'}
                </div>
                <p className="text-[13.5px] text-[#71717A] leading-relaxed">
                  {isQueryReadOnly
                    ? '查询默认只读，不会自动创建检查单或台账。'
                    : '补充现场情况或已上传材料问题，助手会协助梳理事实、缺口与待核条件；默认仅讨论，不擅自改稿。'}
                </p>
              </div>
            ) : (
              activeTask.messages.map((m, i) => renderMessageCard(m, i))
            )}

            {/* Real Server Progress Banner while busy=true */}
            {activeTask?.busy && (
              <div className="rounded-xl border border-[#F5D0C5] bg-[#FFF4F0] px-4 py-3 flex items-center justify-between gap-2 text-[13.5px]">
                <div className="flex items-center gap-2 text-[#18181B] min-w-0">
                  <Loader2 className="w-4 h-4 text-[#DF5A2B] animate-spin shrink-0" />
                  <span className="truncate">
                    {activeTask.progress || '正在处理当前问题…'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={stoppingTask}
                  onClick={() => void stopCurrentTask()}
                  className="shrink-0 h-8 px-3 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  {stoppingTask ? '停止中…' : '停止'}
                </button>
              </div>
            )}

            {/* Task-level error without new assistant turn */}
            {activeTask && !activeTask.busy && activeTask.error && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13.5px] text-[#B91C1C] flex items-center justify-between gap-2">
                <span>任务提示：{activeTask.error}</span>
                <button
                  type="button"
                  onClick={() => void refreshActiveTask(true)}
                  className="text-[13px] underline shrink-0 cursor-pointer"
                >
                  刷新
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Drag-and-drop overlay hint */}
      {dragOver && canAttachments && (
        <div className="absolute inset-0 z-20 bg-[#FFF4F0]/90 flex items-center justify-center pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-[#DF5A2B] bg-white px-6 py-4 text-center space-y-1">
            <div className="text-[15px] font-semibold text-[#DF5A2B]">
              松开以上传资料至当前任务
            </div>
            <div className="text-[13px] text-[#71717A]">
              支持 TXT / DOCX / PDF（单件 ≤ 10 MiB）
            </div>
          </div>
        </div>
      )}

      {/* 5. Home Hero Title + Nearby Alerts (Rendered ONLY in home-centered mode!) */}
      {isHomeCentered && (
        <div className="w-full max-w-[800px] mx-auto px-4 sm:px-6 space-y-3 mb-4 shrink-0">
          <h1 className="text-[24px] sm:text-[27px] font-semibold text-[#18181B] tracking-tight text-center">
            想查什么安全问题？
          </h1>
          {(connection.phase !== 'ready' && connection.errorMessage) ||
          lastError ||
          hasUnconfirmedPendingTurn ? (
            <div className="space-y-2">{alertsBlock}</div>
          ) : null}
        </div>
      )}

      {/*
        6. SINGLE SHARED COMPOSER CONTAINER (Fixed React Tree Position across ALL 3 modes!)
        - NEVER unmounted or duplicated by CSS hiding!
        - Centered max-w-[800px] card in `home-centered`, max-w-[840px] bottom dock in `wide-thread`,
          and full-width bottom dock in `split-column`.
      */}
      <div
        key="swa-single-composer-shell"
        className={`shrink-0 ${
          isHomeCentered
            ? 'w-full max-w-[800px] mx-auto px-4 sm:px-6'
            : isWideThread
              ? 'w-full px-4 sm:px-6 pb-4 pt-2 bg-[#F7F7F5]'
              : 'border-t border-[#E5E5E3] bg-white p-3'
        }`}
      >
        <div
          className={`${
            isWideThread ? 'max-w-[840px] mx-auto w-full' : 'w-full'
          } ${
            isHomeCentered || isWideThread
              ? 'rounded-2xl border border-[#D8D8D4] bg-white focus-within:border-[#18181B] transition-colors p-3.5 sm:p-4 space-y-3'
              : 'space-y-2.5'
          }`}
        >
          {/* Expanded Per-Turn Authorization Panel (Inspection only, strictly reset after submission/switch!) */}
          {showAuthOptions && canDraftAuth && (
            <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] p-3 space-y-2 text-[13px]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-[#18181B]">
                  本轮单次授权（发送后自动恢复仅讨论）
                </span>
                {canAttachments && (
                  <select
                    aria-label="上传资料类别"
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value as Category)}
                    className="h-7 px-2 rounded-lg border border-[#E5E5E3] bg-white text-[12.5px]"
                  >
                    <option value="现场记录">资料类别：现场记录</option>
                    <option value="企业制度">资料类别：企业制度</option>
                    <option value="分工材料">资料类别：分工材料</option>
                    <option value="其他资料">资料类别：其他资料</option>
                  </select>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="text-[12.5px] text-[#71717A]">
                  选择本轮允许助手提出修改建议的字段（未勾选字段禁止改动）：
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {SWA_FIELDS.map((f) => {
                    const checked = turnAuth.allowDraft && turnAuth.draftFields.includes(f);
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => toggleDraftField(f)}
                        className={`px-2.5 py-1 rounded-lg border text-[12.5px] cursor-pointer ${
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
                <label className="inline-flex items-center gap-1.5 text-[13px] text-[#52525B] cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={turnAuth.allowExport}
                    onChange={(e) =>
                      setTurnAuth((p) => ({ ...p, allowExport: e.target.checked }))
                    }
                    className="accent-[#DF5A2B] w-3.5 h-3.5"
                  />
                  本轮允许触发 Word 导出
                </label>
              )}
            </div>
          )}

          {/* THE SINGLE AUTO-GROWING TEXTAREA */}
          <div className="relative">
            <textarea
              ref={textareaRef}
              data-testid="swa-composer-textarea"
              disabled={isSwitching}
              rows={isHomeCentered ? 4 : 2}
              maxLength={SWA_MAX_QUESTION_LEN}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={() => setIsComposing(false)}
              onKeyDown={handleKeyDown}
              placeholder={isSwitching ? '正在切换任务，请稍候…' : placeholderText}
              className={`w-full resize-none focus:outline-none text-[#18181B] placeholder:text-[#9CA3AF] leading-relaxed disabled:opacity-60 disabled:cursor-not-allowed ${
                isHomeCentered || isWideThread
                  ? 'bg-transparent text-[15.5px] p-0.5'
                  : 'px-3 py-2 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white focus:border-[#18181B] text-[14.5px]'
              }`}
            />
            {composerText.length > 5000 && (
              <span className="absolute right-1 bottom-0.5 text-[11px] text-[#A1A1AA] tabular-nums">
                {composerText.length}/{SWA_MAX_QUESTION_LEN}
              </span>
            )}
          </div>

          {/* Composer Bottom Toolbar */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#F1F1EE]">
            {/* Left Controls: Public Search + Inspection Auth + Conditional Attachment */}
            <div className="flex items-center gap-2.5 flex-wrap text-[13px]">
              <label className="inline-flex items-center gap-1.5 text-[#52525B] cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={isSwitching}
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
                  data-testid="toggle-turn-auth-btn"
                  disabled={isSwitching || sendBlockedByUnconfirmed}
                  onClick={() => setShowAuthOptions((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-[12.5px] font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1 ${
                    turnAuth.allowDraft || turnAuth.allowExport
                      ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                      : 'border-[#E5E5E3] bg-[#FAFAFA] text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {turnAuth.allowDraft
                    ? `授权改稿：${turnAuth.draftFields.map((f) => SWA_FIELD_META[f].label).join('、')}`
                    : '仅讨论（未授权改稿）'}
                  {showAuthOptions ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              {canAttachments && (
                <>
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
                    disabled={isSwitching}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] disabled:opacity-50 text-[12.5px] text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
                    title="上传 TXT/DOCX/PDF 资料至当前任务"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-[#DF5A2B]" />
                    传资料
                  </button>
                </>
              )}
            </div>

            {/* Right Controls: Single Light Hint + Send / Stop Button */}
            <div className="flex items-center gap-3 ml-auto">
              {isQueryReadOnly && (
                <span className="text-[13px] text-[#71717A] hidden sm:inline">
                  仅查询，不生成隐患单
                </span>
              )}

              {activeTask?.busy ? (
                <button
                  type="button"
                  disabled={stoppingTask}
                  onClick={() => void stopCurrentTask()}
                  className="h-9.5 px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-[14px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <StopCircle className="w-4 h-4" />
                  停止
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="swa-send-btn"
                  disabled={sendLocked || !composerText.trim()}
                  onClick={() => void handleSend()}
                  className="h-9.5 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[14px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {submittingAsk ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {sendBlockedByUnconfirmed ? '待核收件' : '发送'}
                </button>
              )}
            </div>
          </div>

          {isQueryReadOnly && isHomeCentered && (
            <div className="sm:hidden text-[12.5px] text-[#71717A] text-right">
              仅查询，不生成隐患单
            </div>
          )}
        </div>
      </div>

      {/* 7. Home Example Chips + Unsent Text Overwrite Protection (ONLY in home-centered mode!) */}
      {isHomeCentered && (
        <div className="w-full max-w-[800px] mx-auto px-4 sm:px-6 mt-4 space-y-2.5 shrink-0">
          <div className="flex items-center justify-center gap-2 flex-wrap">
            {HOME_QUERY_EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                data-testid="home-example-chip"
                onClick={() => handleExampleClick(example)}
                className="px-3.5 py-2 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[13.5px] text-[#3F3F46] transition-colors cursor-pointer"
              >
                {example}
              </button>
            ))}
          </div>

          {pendingExampleOverwrite && (
            <div
              data-testid="example-overwrite-guard"
              className="rounded-xl border border-[#F5D0C5] bg-white px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap text-[13px]"
            >
              <span className="text-[#52525B]">
                输入框中已有未发送文字，是否替换为示例「{pendingExampleOverwrite}」？
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingExampleOverwrite(null)}
                  className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[#18181B] cursor-pointer"
                >
                  保留原文
                </button>
                <button
                  type="button"
                  onClick={confirmExampleOverwrite}
                  className="h-8 px-3 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white font-medium cursor-pointer"
                >
                  替换并填入
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 8. Home Vertical Bottom Spacer */}
      {isHomeCentered && <div className="flex-[0.62] min-h-[28px]" />}
    </div>
  );
};
