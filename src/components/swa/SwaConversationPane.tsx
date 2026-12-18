import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  FilePlus2,
  Loader2,
  Paperclip,
  PenLine,
  RefreshCw,
  Send,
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
} from '../../types/swaProtocol';
import { useSwa } from '../../store/SwaContext';
import { SafeMarkdownView } from './SafeMarkdownView';
import { NoticeBanner, type NoticeBannerAction } from './NoticeBanner';
import {
  buildMessagePresentation,
  evaluateRefGrade,
  type RefGradePresentation,
} from '../../utils/responsePresenter';
import {
  copyTextWithFeedback,
  formatAnswerForMarkdownCopy,
  formatAnswerForOfficeCopy,
  formatVerbatimQuoteCopy,
} from '../../utils/responseCopy';
import { classifyOperationError } from '../../utils/errorRecovery';
import { formatRefLocation, resolveTurnEvidence } from '../../utils/evidenceLocation';
import { filterQualifiedLegalTransferRefs } from '../../utils/productRouting';

export type ConversationLayoutMode =
  | 'home-centered'
  | 'wide-thread'
  | 'split-column'
  | 'assistant-drawer';

interface Props {
  /** Context kind of the current main entry ('query' or 'inspection') when activeTask is still null */
  entryKind: 'query' | 'inspection';
  /** Current layout presentation mode (SAME mounted component & textarea across all modes!) */
  layoutMode: ConversationLayoutMode;
  /** Optional explicit context to bind if user sends a first message when activeTask is null */
  pendingContext?: Context;
  /** True ONLY when Legal product is active AND both Q+H + hazardCreate + crossDraftToHazard are authorized */
  canCrossDraftToHazard?: boolean;
  /** Callback when user clicks a ref citation or "查看依据" */
  onInspectRef?: (refCode: string, turnId?: string) => void;
  /** Callback when user clicks "查看改动" or "补到本单" */
  onFocusDraftSection?: () => void;
  /** Callback when user clicks explicit transfer from query -> inspection */
  onTransferToInspection?: (msg: Message) => void;
  /** Callback to close the on-demand business assistant drawer (PC side drawer / Mobile bottom sheet) */
  onCloseDrawer?: () => void;
}

const HOME_QUERY_EXAMPLES = [
  '煤矿重大事故隐患怎么判定？',
  '帮我对比这份规定的新旧版本',
  '二号车间地面积尘，需要核实什么？',
];

const REF_TONE_CLASS: Record<RefGradePresentation['tone'], string> = {
  success: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]',
  warning: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]',
  neutral: 'bg-[#F3F3F1] text-[#52525B] border border-[#E5E5E3]',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
};

const PRIMARY_BADGE_TONE_CLASS: Record<
  'neutral' | 'success' | 'warning' | 'danger' | 'accent' | 'blue',
  string
> = {
  neutral: 'bg-[#F3F3F1] text-[#52525B]',
  success: 'bg-[#ECFDF5] text-[#15803D]',
  warning: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
  accent: 'bg-[#FFF4F0] text-[#DF5A2B]',
  blue: 'bg-[#EFF6FF] text-[#1D4ED8]',
};

const SECONDARY_BADGE_TONE_CLASS: Record<'warning' | 'danger' | 'neutral', string> = {
  warning: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
  neutral: 'bg-[#F3F3F1] text-[#52525B]',
};

/**
 * Single Shared SWA-4.1 Conversation Pane.
 * - Mounted ONCE across `home-centered`, `wide-thread`, `split-column` (Legal Query),
 *   and `assistant-drawer` (PC right side drawer / Mobile bottom sheet on Hazard Inspection).
 * - Contains ONE `<textarea>` DOM node at a stable React position so cursor, IME composition,
 *   unsaved text, scroll position, and per-turn authorizations survive all open/close & viewport transitions!
 * - Renders model output strictly via safe Markdown AST (zero innerHTML).
 */
export const SwaConversationPane: React.FC<Props> = ({
  entryKind,
  layoutMode,
  pendingContext,
  canCrossDraftToHazard = false,
  onInspectRef,
  onFocusDraftSection,
  onTransferToInspection,
  onCloseDrawer,
}) => {
  const {
    isLiveBuild,
    entitlements,
    connection,
    switchingToTaskId,
    creatingTask,
    refreshCapabilitiesAndState,
    activeTask,
    openQueryEvidence,
    setFocusedRefCode,
    focusedTurnId,
    setFocusedTurnId,
    composerText,
    setComposerText,
    turnAuth,
    setTurnAuth,
    submittingAsk,
    stoppingTask,
    isLongWaitBusy,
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
  const [copyFeedback, setCopyFeedback] = useState<{
    key: string;
    ok: boolean;
    label: string;
  } | null>(null);
  const [expandedSourceIds, setExpandedSourceIds] = useState<Record<string, boolean>>({});
  const [showAuthOptions, setShowAuthOptions] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<Category>('现场记录');
  const [pendingExampleOverwrite, setPendingExampleOverwrite] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);
  const copyFeedbackTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const isHomeCentered = layoutMode === 'home-centered';
  const isWideThread = layoutMode === 'wide-thread';
  const isAssistantDrawer = layoutMode === 'assistant-drawer';
  const isCompactMode = layoutMode === 'split-column' || isAssistantDrawer;
  const caps = connection.capabilities;
  const isSwitching = Boolean(switchingToTaskId);
  const sendBlockedByUnconfirmed = Boolean(activeUnconfirmedTurn);
  const sendLocked = Boolean(
    submittingAsk || activeTask?.busy || isSwitching || sendBlockedByUnconfirmed || creatingTask,
  );
  const effectiveKind = activeTask ? activeTask.context.kind : entryKind;
  const isQueryReadOnly = effectiveKind === 'query';
  // Attachment button only shown when server supports attachments AND an active task exists (never pre-creates a task!)
  const canAttachments = Boolean(
    caps?.features.attachments &&
      activeTask &&
      (isQueryReadOnly || entitlements.permissions.hazardWrite),
  );
  const canDraftAuth = Boolean(
    caps?.features.draft && !isQueryReadOnly && entitlements.permissions.hazardWrite,
  );
  const canWordAuth = Boolean(
    caps?.features.word && !isQueryReadOnly && entitlements.permissions.hazardWrite,
  );
  const hasPendingProposals = Boolean(
    activeTask && Object.keys(activeTask.proposals || {}).length > 0,
  );
  const latestRef = useMemo(() => {
    if (!activeTask) return null;
    const resolved = resolveTurnEvidence(activeTask, focusedTurnId);
    const firstValid = resolved.currentItems.find((it) => it.ref.valid);
    return firstValid?.ref || resolved.currentItems[0]?.ref || null;
  }, [activeTask, focusedTurnId]);

  // Auto-collapse one-shot authorization drawer when switching tasks, entering unconfirmed lock, or losing write permission (A02)
  useEffect(() => {
    setShowAuthOptions(false);
  }, [activeTask?.id, isSwitching, sendBlockedByUnconfirmed, canDraftAuth]);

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

  const handleCopyText = async (key: string, text: string, successLabel: string) => {
    const res = await copyTextWithFeedback(text);
    if (copyFeedbackTimerRef.current) {
      globalThis.clearTimeout(copyFeedbackTimerRef.current);
    }
    setCopyFeedback({
      key,
      ok: res.ok,
      label: res.ok ? successLabel : res.error || '复制受限，请手动选中后按 Ctrl+C 复制。',
    });
    copyFeedbackTimerRef.current = globalThis.setTimeout(
      () => setCopyFeedback((prev) => (prev?.key === key ? null : prev)),
      res.ok ? 2000 : 4500,
    );
  };

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) globalThis.clearTimeout(copyFeedbackTimerRef.current);
    };
  }, []);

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
      const userCopyKey = `${msgKey}:user`;
      const isUserCopied = copyFeedback?.key === userCopyKey;
      return (
        <div key={msgKey} className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#18181B] text-white px-4 py-3 space-y-1 min-w-0">
            <div className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
              {msg.text}
            </div>
            <div className="flex items-center justify-end gap-2 text-[12px] text-white/65 tabular-nums flex-wrap">
              <span>{msg.time.slice(11, 16) || msg.time}</span>
              <button
                type="button"
                onClick={() => void handleCopyText(userCopyKey, msg.text, '已复制')}
                className="hover:text-white inline-flex items-center gap-1 cursor-pointer"
                title="复制提问"
              >
                {isUserCopied && copyFeedback.ok ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#86EFAC]" />
                    <span className="text-[#86EFAC]">已复制</span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              {isUserCopied && !copyFeedback.ok && (
                <span className="text-[#FDE68A]">{copyFeedback.label}</span>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (!activeTask) return null;

    const pres = buildMessagePresentation({
      task: activeTask,
      msg,
      msgIndex: idx,
      capabilities: caps,
      isLiveBuild,
    });
    const res = msg.result;
    const isCompactRail = isCompactMode;
    const sourceExpanded = Boolean(expandedSourceIds[msgKey]);
    const omissionGroup = pres.groupedNotices.find((g) => g.category === 'omission');
    // Omission warnings are surfaced ONCE inside the top completenessBanner; keep all other causes cleanly below!
    const secondaryNoticeGroups = pres.groupedNotices.filter((g) =>
      pres.completenessBanner && omissionGroup ? g.id !== omissionGroup.id : true,
    );
    const hasHeaderBadges = Boolean(pres.primaryBadge || pres.secondaryBadges.length > 0);
    const bodyCopyKey = `${msgKey}:body`;
    const mdCopyKey = `${msgKey}:md`;
    const bodyFeedback =
      copyFeedback?.key === bodyCopyKey || copyFeedback?.key === mdCopyKey ? copyFeedback : null;

    const handleRetryTurn = () => {
      const matchedUser = activeTask.messages.find(
        (u) => u.role === 'user' && u.client_turn_id === msg.client_turn_id,
      );
      if (matchedUser) void handleSend(matchedUser.text, isQueryReadOnly);
    };

    const focusComposerForRevision = () => {
      textareaRef.current?.focus();
    };

    const basisCount = pres.matchedRefs.length + pres.missingRefCodes.length;
    const primaryBasisRefCode = pres.matchedRefs[0]?.ref || pres.missingRefCodes[0] || '';
    const isSelectedTurn = Boolean(focusedTurnId && focusedTurnId === msg.client_turn_id);

    return (
      <article
        key={msgKey}
        data-testid={`assistant-msg-${idx}`}
        data-turn-id={msg.client_turn_id}
        data-result-kind={pres.kind}
        className={`rounded-2xl bg-white min-w-0 max-w-full ${
          isCompactRail
            ? 'border border-[#E5E5E3] px-3.5 py-3 space-y-2.5'
            : 'border border-[#E5E5E3]/80 px-4 sm:px-5 py-4 space-y-3'
        }`}
      >
        {/* 1. Optional Semantic Status Header (Intentionally omitted on clean ordinary `answer` so prose is visual centerpiece!) */}
        {hasHeaderBadges && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {pres.primaryBadge && (
              <span
                className={`px-2 py-0.5 rounded-md text-[12px] font-medium ${
                  PRIMARY_BADGE_TONE_CLASS[pres.primaryBadge.tone]
                }`}
              >
                {pres.primaryBadge.label}
              </span>
            )}
            {pres.secondaryBadges.map((b, bi) => (
              <span
                key={bi}
                className={`px-2 py-0.5 rounded-md text-[12px] font-medium ${
                  SECONDARY_BADGE_TONE_CLASS[b.tone]
                }`}
              >
                {b.label}
              </span>
            ))}
          </div>
        )}

        {/* 2. Top Completeness / Omission Banner (Rendered BEFORE body so partial directories are never misread as complete!) */}
        {pres.completenessBanner && (
          <NoticeBanner
            key={omissionGroup ? omissionGroup.id : `${msgKey}:completeness`}
            testId="completeness-banner"
            severity={pres.completenessBanner.severity}
            badgeLabel={pres.completenessBanner.badgeLabel}
            title={pres.completenessBanner.headline}
            description={pres.completenessBanner.detailLine}
            details={omissionGroup?.rawItems}
            detailToggleLabel={
              omissionGroup
                ? `查看核对详情（${omissionGroup.rawItems.length} 条记录）`
                : undefined
            }
            compact={isCompactRail}
            actions={
              !pres.actions.canViewBasis && omissionGroup
                ? [
                    ...(canAttachments
                      ? [
                          {
                            label: '补充材料',
                            variant: 'secondary' as const,
                            onClick: () => fileInputRef.current?.click(),
                          },
                        ]
                      : []),
                    {
                      label: '修改问题',
                      variant: 'secondary' as const,
                      onClick: focusComposerForRevision,
                    },
                  ]
                : undefined
            }
          />
        )}

        {/* 3. Empty-Response Anomaly Guard (NEVER treat blank text + busy=false as completion!) */}
        {pres.isEmptyAnomaly ? (
          <NoticeBanner
            testId="empty-anomaly-banner"
            severity="danger"
            badgeLabel="回答未返回"
            title="服务端未返回有效回答正文，不应视为已完成"
            description="原有对话与输入内容已保留；空白响应可能由模型中断或格式异常引起。"
            nextStep="请先核对服务端最新状态，确认未生成有效答复后再重新发起本轮提问。"
            compact={isCompactRail}
            actions={[
              {
                label: '核对最新状态',
                variant: 'secondary',
                onClick: () => void refreshActiveTask(true),
              },
              {
                label: '重新发起本轮',
                variant: 'primary',
                disabled: sendLocked,
                onClick: handleRetryTurn,
              },
            ]}
          />
        ) : (
          /* 4. Primary Assistant Body — Safe Markdown AST Renderer */
          msg.text.trim().length > 0 && (
            <SafeMarkdownView
              content={msg.text}
              verifiedRefCodes={pres.verifiedRefCodes}
              onClickCitation={(code) => handleInspectBasis(code, msg.client_turn_id)}
              compact={isCompactRail}
            />
          )
        )}

        {/* 5. Quote Result: Separated Verbatim Original Cards (ONLY when valid + full + complete fields) */}
        {pres.kind === 'quote' && pres.fullVerbatimRefs.length > 0 && (
          <div className="space-y-2 pt-0.5">
            {pres.fullVerbatimRefs.map((r) => {
              const qCopyKey = `${msgKey}:quote:${r.ref}`;
              const qFb = copyFeedback?.key === qCopyKey ? copyFeedback : null;
              const qLoc = formatRefLocation(r);
              return (
                <div
                  key={r.ref}
                  data-testid={`verbatim-quote-card-${r.ref}`}
                  className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5]/45 p-3.5 space-y-2 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2 text-[13px] text-[#15803D] flex-wrap">
                    <div className="min-w-0">
                      <span className="font-semibold break-words">
                        [{r.ref}] {r.title} · {r.version}
                      </span>
                      <span className="text-[#52525B] ml-2">
                        {qLoc.displayLabel}
                        {qLoc.count !== null ? `（${qLoc.count} 条定位）` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid={`copy-quote-btn-${r.ref}`}
                      onClick={() =>
                        void handleCopyText(qCopyKey, formatVerbatimQuoteCopy(r.quote), '已复制原文')
                      }
                      className="shrink-0 h-7 px-2 rounded-lg border border-[#BBF7D0] bg-white hover:bg-[#ECFDF5] text-[12px] text-[#15803D] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      {qFb?.ok ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {qFb ? qFb.label : '复制原文'}
                    </button>
                  </div>
                  <blockquote className="text-[14.5px] text-[#18181B] font-medium leading-[1.7] whitespace-pre-wrap break-words bg-white/85 rounded-lg border border-[#DCFCE7] px-3 py-2.5">
                    {r.quote}
                  </blockquote>
                  <div className="text-[12px] text-[#52525B]">
                    原文逐字摘自本轮已核对材料；现行效力与适用期间请结合实际业务场景另行核实。
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 6. Compare Incomparable Notice */}
        {pres.kind === 'compare' && pres.compareEval?.isIncomparableCompareTurn && pres.compareEval.reason && (
          <NoticeBanner
            severity="warning"
            badgeLabel="非同文件对比"
            title={pres.compareEval.reason}
            description="请按下方独立来源逐份核对，勿将不同文件或缺少对照版本的材料当作同一法规的新旧差异。"
            compact={isCompactRail}
          />
        )}

        {/* 7. Clarify Options (Upfront action choices on SAME task, preserving anti-duplicate & auth guards) */}
        {pres.kind === 'clarify' && res?.options && res.options.length > 0 && (
          <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] p-3 space-y-2">
            <div className="text-[13px] font-medium text-[#18181B]">
              请明确需要核对的范围或版本（点击沿用当前任务继续，不自动代选）：
            </div>
            <div className="flex items-center gap-2 flex-wrap">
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
          </div>
        )}

        {/* 8. Missing Guidance (Distinguishes catalog-only / missing version / no permission / insufficient evidence / unverified / conservative) */}
        {pres.kind === 'missing' && pres.missingGuidance && (
          <div className="space-y-2">
            <NoticeBanner
              testId="missing-guidance-banner"
              severity={pres.missingGuidance.cause === 'no_permission' ? 'danger' : 'warning'}
              badgeLabel={pres.missingGuidance.badgeLabel}
              title={pres.missingGuidance.title}
              description={pres.missingGuidance.impact}
              nextStep={pres.missingGuidance.nextStep}
              compact={isCompactRail}
              actions={
                res?.options && res.options.length > 0
                  ? res.options.map((opt) => ({
                      label: opt.label,
                      variant: 'secondary' as const,
                      disabled: sendLocked,
                      onClick: () => void handleSend(opt.question, isQueryReadOnly),
                    }))
                  : canAttachments &&
                      (pres.missingGuidance.cause === 'only_catalog' ||
                        pres.missingGuidance.cause === 'version_not_found')
                    ? [
                        {
                          label: '上传补充材料',
                          variant: 'secondary',
                          onClick: () => fileInputRef.current?.click(),
                        },
                      ]
                    : undefined
              }
            />
          </div>
        )}

        {/* 9. Draft Result 3-State Prompt (Generated vs Adopted vs Saved) */}
        {pres.kind === 'draft' && (
          <NoticeBanner
            severity="info"
            badgeLabel="待人工审核"
            title="已按本轮授权生成底稿修改建议（尚未写入正式底稿，已确认字段未被覆盖）"
            description="生成建议、采纳写入、保存落盘为三个独立步骤；未确认或假设内容不会自动登记。"
            compact={isCompactRail}
            actions={
              onFocusDraftSection
                ? [
                    {
                      label: '前往底稿区核对原值与建议值 →',
                      variant: 'primary',
                      onClick: onFocusDraftSection,
                    },
                  ]
                : undefined
            }
          />
        )}

        {/* 10. Verified Export Action (STRICT exact===true & export_number match; download != re-export) */}
        {pres.kind === 'exported' && pres.exportView && (
          pres.exportView.status === 'verified' && pres.exportView.exportItem ? (
            <NoticeBanner
              testId={`verified-export-banner-${pres.exportView.exportItem.number}`}
              severity="success"
              badgeLabel="校验通过"
              title={`版本 v${pres.exportView.exportItem.number}：${pres.exportView.exportItem.filename}`}
              description={
                !isLiveBuild
                  ? '当前为隔离演练界面状态样例，不含真实 DOCX 字节。'
                  : '已完成服务端校验（exact=true），点击下载仅获取此版本文件，不会重新生成。'
              }
              compact={isCompactRail}
              actions={[
                {
                  label: '下载 Word',
                  variant: 'primary',
                  testId: `download-export-msg-btn-${pres.exportView.exportItem.number}`,
                  onClick: () => void downloadExport(pres.exportView!.exportItem!.number),
                },
              ]}
            />
          ) : pres.exportView.status === 'generating' ? (
            <NoticeBanner
              severity="info"
              badgeLabel="生成中"
              title="正在生成并校验 Word 版本，请稍候"
              compact={isCompactRail}
            />
          ) : (
            <NoticeBanner
              testId="unverified-export-banner"
              severity="danger"
              badgeLabel="导出未验证"
              title="暂无法验证本轮导出文件，不可标为导出成功"
              description={pres.exportView.reason}
              nextStep="请先核对最新状态或查看「Word 版本」列表，切勿盲目重复导出。"
              compact={isCompactRail}
              actions={[
                {
                  label: '核对最新状态',
                  variant: 'secondary',
                  onClick: () => void refreshActiveTask(true),
                },
              ]}
            />
          )
        )}

        {/* 11. Stopped / Failed Recovery Bar */}
        {pres.kind === 'stopped' && (
          <NoticeBanner
            severity="info"
            badgeLabel="已主动停止"
            title="本轮处理已停止，已返回片段与历史记录均已保留"
            nextStep="可基于现有内容继续追问、核对最新状态，或重新发起本轮提问。"
            compact={isCompactRail}
            actions={[
              {
                label: '核对最新状态',
                variant: 'secondary',
                onClick: () => void refreshActiveTask(true),
              },
              {
                label: '重新发起本轮',
                variant: 'primary',
                disabled: sendLocked,
                onClick: handleRetryTurn,
              },
            ]}
          />
        )}

        {pres.kind === 'failed' && (
          <NoticeBanner
            testId="failed-turn-banner"
            severity="danger"
            badgeLabel="处理未完成"
            title="本轮生成未能完成，原有提问与历史记录已保留"
            nextStep="请先核对服务端最新状态；确认服务可用后可重新发起本轮提问。"
            compact={isCompactRail}
            actions={[
              {
                label: '核对最新状态',
                variant: 'secondary',
                onClick: () => void refreshActiveTask(true),
              },
              {
                label: '重新发起本轮',
                variant: 'primary',
                disabled: sendLocked,
                onClick: handleRetryTurn,
              },
            ]}
          />
        )}

        {/* 12. Legacy / Unknown Future Result Kind Conservative Notice */}
        {pres.isUnknownKind && (
          <NoticeBanner
            testId="unknown-kind-banner"
            severity="info"
            badgeLabel="兼容只读展示"
            title="该回答使用了较新的扩展结果类型，当前版本已安全展示正文并保持只读权限"
            description="为保障业务安全，已自动隐藏转入核查、改稿、导出与快捷重发等写操作。"
            compact={isCompactRail}
          />
        )}

        {/* 13. Non-Omission Categorized Turn Notices (Strictly separated: evidence / authorization / business / system / unknown) */}
        {secondaryNoticeGroups.length > 0 && (
          <div className="space-y-2">
            {secondaryNoticeGroups.map((group) => (
              <NoticeBanner
                key={group.id}
                testId={`turn-notice-${group.category}`}
                severity={group.severity}
                badgeLabel={group.badgeLabel}
                title={group.title}
                description={group.summary}
                details={group.rawItems.length > 1 ? group.rawItems : undefined}
                detailToggleLabel={`查看原始提示（${group.rawItems.length}）`}
                compact={isCompactRail}
              />
            ))}
          </div>
        )}

        {/* 14. Clean Secondary Footer: Basis Actions (ONLY when verifiable refs exist) + Transfer + Quiet Timestamp & Copy */}
        <div className="pt-2 border-t border-[#F1F1EE] space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {/* Left: Real, Actionable Next Steps */}
            <div className="flex items-center gap-2 flex-wrap">
              {pres.actions.canViewBasis && (
                <>
                  <button
                    type="button"
                    data-testid="view-evidence-btn"
                    data-turn-id={msg.client_turn_id}
                    onClick={() => handleInspectBasis(primaryBasisRefCode, msg.client_turn_id)}
                    className={`h-8 px-3 rounded-lg border text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      isSelectedTurn
                        ? 'border-[#DF5A2B] bg-[#DF5A2B] text-white'
                        : 'border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[#DF5A2B]'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {pres.kind === 'compare' && pres.compareEval?.isValidCompare
                      ? `查看对照依据（${basisCount}）`
                      : `查看依据（${basisCount}）`}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSourceIds((prev) => ({ ...prev, [msgKey]: !prev[msgKey] }))
                    }
                    className="text-[12.5px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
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

              {pres.actions.canTransferToInspection &&
                onTransferToInspection &&
                canCrossDraftToHazard &&
                isQueryReadOnly &&
                !isAssistantDrawer &&
                filterQualifiedLegalTransferRefs(pres.matchedRefs).length > 0 && (
                  <button
                    type="button"
                    data-testid="transfer-to-inspection-btn"
                    disabled={creatingTask || isSwitching}
                    onClick={() => onTransferToInspection(msg)}
                    className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] hover:text-[#DF5A2B] disabled:opacity-50 disabled:cursor-not-allowed text-[12.5px] font-medium text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-[#DF5A2B]" />
                    {creatingTask ? '正在转入…' : '转入隐患核查'}
                  </button>
                )}

              {!pres.actions.canViewBasis && !pres.isConservativeReadOnly && !pres.isEmptyAnomaly && (
                <button
                  type="button"
                  onClick={focusComposerForRevision}
                  className="text-[12.5px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  继续追问
                </button>
              )}
            </div>

            {/* Right: Quiet Secondary Copy Controls & Time */}
            <div className="flex items-center gap-2 text-[12px] text-[#71717A] tabular-nums ml-auto flex-wrap">
              {pres.actions.canCopyBody && (
                <>
                  <button
                    type="button"
                    data-testid="copy-body-btn"
                    onClick={() =>
                      void handleCopyText(
                        bodyCopyKey,
                        formatAnswerForOfficeCopy(msg.text, {
                          completenessNotice: pres.copyCompletenessNotice,
                        }),
                        '已复制正文',
                      )
                    }
                    className="px-1.5 py-0.5 rounded hover:bg-[#F3F3F1] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                    title="复制为适合粘贴到 Word / 办公软件的可读正文"
                  >
                    {copyFeedback?.key === bodyCopyKey && copyFeedback.ok ? (
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>复制正文</span>
                  </button>
                  <button
                    type="button"
                    data-testid="copy-md-btn"
                    onClick={() =>
                      void handleCopyText(
                        mdCopyKey,
                        formatAnswerForMarkdownCopy(msg.text, {
                          completenessNotice: pres.copyCompletenessNotice,
                        }),
                        '已复制 Markdown',
                      )
                    }
                    className="px-1.5 py-0.5 rounded hover:bg-[#F3F3F1] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                    title="复制原始 Markdown 文本"
                  >
                    {copyFeedback?.key === mdCopyKey && copyFeedback.ok ? (
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    ) : (
                      <FileCode2 className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">Markdown</span>
                  </button>
                </>
              )}
              <span className="text-[#A1A1AA]">{msg.time.slice(11, 16) || msg.time}</span>
            </div>
          </div>

          {bodyFeedback && (
            <div
              data-testid="copy-feedback"
              role="status"
              className={`text-[12px] text-right ${
                bodyFeedback.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              {bodyFeedback.label}
            </div>
          )}

          {sourceExpanded && (pres.matchedRefs.length > 0 || pres.missingRefCodes.length > 0) && (
            <div className="space-y-1.5 pt-1">
              {pres.matchedRefs.map((r, ri) => {
                const gradeInfo = evaluateRefGrade(r);
                const rLoc = formatRefLocation(r);
                return (
                  <button
                    key={`${r.ref}-${ri}`}
                    type="button"
                    onClick={() => handleInspectBasis(r.ref, msg.client_turn_id)}
                    className={`w-full text-left rounded-xl border px-3 py-2 transition-colors cursor-pointer space-y-1 ${
                      r.valid
                        ? 'border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B]'
                        : 'border-[#FECACA] bg-[#FEF2F2]/60 opacity-90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`text-[13px] font-medium break-words ${
                          r.valid ? 'text-[#18181B]' : 'text-[#B91C1C] line-through'
                        }`}
                      >
                        [{r.ref}] {r.title} · {r.version}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[11.5px] shrink-0 ${
                          REF_TONE_CLASS[gradeInfo.tone]
                        }`}
                      >
                        {gradeInfo.label}
                      </span>
                    </div>
                    <div className="text-[12.5px] text-[#71717A] break-words">
                      {rLoc.displayLabel}
                      {rLoc.count !== null && r.valid ? `（${rLoc.count} 条定位）` : ''}
                    </div>
                    {r.restriction && (
                      <div className="text-[12.5px] text-[#92400E] break-words">{r.restriction}</div>
                    )}
                  </button>
                );
              })}
              {pres.missingRefCodes.map((code) => (
                <div
                  key={`missing-${code}`}
                  className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12.5px] text-[#92400E]"
                >
                  [{code}] 暂未在任务引用列表中查到明细，请点击「查看依据」核对最新状态。
                </div>
              ))}
            </div>
          )}
        </div>
      </article>
    );
  };

  const placeholderText = isQueryReadOnly
    ? '输入法规名称、条款，或描述你看到的现场情况'
    : '围绕当前核查任务提问或补充情况（默认仅讨论，不擅自改稿）';

  const connectionErrView =
    connection.phase !== 'ready' && connection.errorMessage
      ? classifyOperationError({
          operation: 'connect',
          status: connection.errorStatus,
          code: connection.errorCode,
          message: connection.errorMessage,
          isNetworkOrTimeout: connection.phase === 'offline' && !connection.errorCode,
        })
      : null;

  // Avoid showing duplicate generic network error right next to the richer unconfirmed-turn lock banner
  const showLastErrorBanner = Boolean(
    lastError &&
      !(activeUnconfirmedTurn && (lastError.isNetworkOrTimeout || lastError.status === 0)),
  );
  const lastErrView = showLastErrorBanner && lastError
    ? classifyOperationError({
        operation: lastError.operation,
        status: lastError.status,
        code: lastError.code,
        message: lastError.message,
        isNetworkOrTimeout: lastError.isNetworkOrTimeout,
        currentRev: activeTask?.rev,
      })
    : null;

  const lastErrActions: NoticeBannerAction[] = [];
  if (lastErrView && lastError) {
    if (
      lastErrView.recommendedAction === 'retry_download' &&
      typeof lastError.retryExportNumber === 'number'
    ) {
      const targetNum = lastError.retryExportNumber;
      lastErrActions.push({
        label: `重试下载 v${targetNum}（不重新生成）`,
        variant: 'primary',
        testId: 'retry-download-btn',
        onClick: () => void downloadExport(targetNum),
      });
    } else if (lastErrView.recommendedAction === 'reconnect') {
      lastErrActions.push({
        label: lastErrView.actionLabel || '重试连接',
        variant: 'primary',
        onClick: () => void refreshCapabilitiesAndState(),
      });
    } else if (lastErrView.recommendedAction === 'refresh') {
      lastErrActions.push({
        label: lastError.isRevConflict
          ? '刷新最新状态（保留输入与草稿）'
          : lastErrView.actionLabel || '核对最新状态',
        variant: 'primary',
        onClick: () => void refreshActiveTask(true),
      });
    }
  }

  const alertsBlock = (
    <>
      {/* Connection / Offline / Degraded / Contract Mismatch Alert */}
      {connectionErrView && (
        <NoticeBanner
          testId="connection-banner"
          severity={connectionErrView.severity}
          badgeLabel={connectionErrView.badgeLabel}
          title={connectionErrView.title}
          description={connectionErrView.impact}
          nextStep={connectionErrView.nextStep}
          techDetails={connectionErrView.techDetails}
          compact={isCompactMode}
          actions={[
            {
              label: connectionErrView.actionLabel || '重试连接',
              variant: 'primary',
              onClick: () => void refreshCapabilitiesAndState(),
            },
          ]}
        />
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

      {/* Unified Operation Error & Recovery Banner (400/403/404/409/413/429/5xx/Download/Network) */}
      {/* Single-primary-notice rule (Section 五.3): on desktop split-column, material-panel errors render ONCE in SwaMaterialPanel; still visible on mobile chat tab! */}
      {lastErrView && (
        <div
          className={
            isCompactMode &&
            lastError?.operation &&
            ['save', 'decide', 'restore', 'upload', 'paste', 'parts', 'remove', 'export', 'download'].includes(
              lastError.operation,
            )
              ? 'lg:hidden'
              : ''
          }
        >
          <NoticeBanner
            testId="api-error-banner"
            severity={lastErrView.severity}
            badgeLabel={lastErrView.badgeLabel}
            title={lastErrView.title}
            description={lastErrView.impact}
            nextStep={lastErrView.nextStep}
            techDetails={lastErrView.techDetails}
            actions={lastErrActions}
            onDismiss={clearLastError}
            compact={isCompactMode}
          />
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
      {/* 1. On-Demand Business Assistant Drawer Header (Clearly identifies assisted task + close action!) */}
      {isAssistantDrawer && !isQueryReadOnly && (
        <div
          data-testid="assistant-drawer-header"
          className="px-4 py-2.5 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#DF5A2B] shrink-0" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#18181B] truncate">
                协办助手 · {activeTask?.name || '当前核查任务'}
              </div>
              <div className="text-[12px] text-[#71717A] truncate">
                {turnAuth.allowDraft
                  ? `本轮已授权改稿：${turnAuth.draftFields.map((f) => SWA_FIELD_META[f].label).join('、')}`
                  : '正在协助本项核查（默认仅讨论，不擅自改稿）'}
              </div>
            </div>
          </div>

          {onCloseDrawer && (
            <button
              type="button"
              data-testid="close-assistant-drawer-btn"
              onClick={onCloseDrawer}
              className="min-h-[44px] lg:min-h-[30px] px-3 lg:px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] font-medium text-[#52525B] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer shrink-0"
              title="收起协办助手"
              aria-label="收起协办助手"
            >
              <X className="w-3.5 h-3.5" />
              <span>收起</span>
            </button>
          )}
        </div>
      )}

      {/* Contextual Shortcuts Strip in Business Assistant Drawer */}
      {isAssistantDrawer && !isQueryReadOnly && activeTask && (latestRef || hasPendingProposals) && (
        <div className="px-3.5 py-2 border-b border-[#EFEFED] bg-[#FAFAFA]/70 flex items-center gap-1.5 flex-wrap shrink-0">
          {latestRef && (
            <button
              type="button"
              onClick={() => handleInspectBasis(latestRef.ref, focusedTurnId ?? undefined)}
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
                disabled={!entitlements.permissions.hazardWrite || isSwitching || activeTask.busy}
                onClick={() => void decideProposals([])}
                className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] disabled:opacity-50 disabled:cursor-not-allowed text-[12.5px] text-[#52525B] cursor-pointer"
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

            {/* Real Server Progress Banner while busy=true (Honest status — NEVER fabricates % or ETA!) */}
            {activeTask?.busy && (
              <div
                data-testid="busy-status-banner"
                role="status"
                className="rounded-xl border border-[#E5E5E3] bg-white px-4 py-3 flex items-center justify-between gap-2.5 text-[13.5px]"
              >
                <div className="flex items-start gap-2.5 text-[#18181B] min-w-0">
                  <Loader2 className="w-4 h-4 text-[#DF5A2B] animate-spin shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-medium break-words">
                      {stoppingTask
                        ? '正在停止当前处理…'
                        : activeTask.progress.trim() || '正在处理当前请求'}
                    </div>
                    {isLongWaitBusy && !stoppingTask && (
                      <div className="text-[12.5px] text-[#71717A]">
                        处理耗时较长，可继续等待、核对状态或点击右侧停止。
                      </div>
                    )}
                  </div>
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

            {/* Task-level error without new assistant turn (Sanitized & Actionable) */}
            {activeTask && !activeTask.busy && activeTask.error && (
              <NoticeBanner
                testId="task-error-banner"
                severity="danger"
                badgeLabel="任务运行异常"
                title={activeTask.error}
                description="原提问、已有对话记录与底稿内容均已保留。"
                nextStep="可先核对最新状态，确认服务恢复后继续操作。"
                compact={isCompactMode}
                actions={[
                  {
                    label: '核对最新状态',
                    variant: 'secondary',
                    onClick: () => void refreshActiveTask(true),
                  },
                ]}
              />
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
            ? 'w-full max-w-[800px] mx-auto px-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))]'
            : isWideThread
              ? 'w-full px-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 bg-[#F7F7F5]'
              : 'border-t border-[#E5E5E3] bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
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
            {(__SWA_APP_MODE__ === 'fixture' && entitlements.enterpriseId === 'enterprise-demo-jinan'
              ? ['冲床联锁检查在哪份资料里？', '叉车点检有哪些参考主题？', '帮我对比这份规定的新旧版本']
              : HOME_QUERY_EXAMPLES).map((example) => (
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
