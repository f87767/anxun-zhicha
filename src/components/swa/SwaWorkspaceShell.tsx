import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  FlaskConical,
  Loader2,
  MoreHorizontal,
  PanelRightClose,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import type { Context, Message } from '../../types/swaProtocol';
import type { FixtureFaultMode } from '../../dev/swaFixtureAdapter';
import { useSwa } from '../../store/SwaContext';
import { SwaConversationPane, type ConversationLayoutMode } from './SwaConversationPane';
import { SwaMaterialPanel, type MaterialTabKey } from './SwaMaterialPanel';
import { NoticeBanner } from './NoticeBanner';
import { classifyOperationError } from '../../utils/errorRecovery';
import { formatRefLocation, resolveTurnEvidence } from '../../utils/evidenceLocation';
import { canShowCrossProductHazardDraft } from '../../utils/productRouting';

interface Props {
  entryKind: 'query' | 'inspection';
  /** Optional business context bound when creating a new inspection task */
  boundContext?: Context;
  /** Optional explicit callback to bring findings into local V3 draft (explicit user click only) */
  onBackfillToLocalDraft?: () => void;
  /** Optional explicit callback when transferring from Legal Query -> Hazard Inspection */
  onSwitchToInspectionRoute?: () => void;
  /** Optional callback to open a new inspection start screen on mobile "更多" menu */
  onRequestNewInspection?: () => void;
  /** Slot rendered when entryKind === 'inspection' and no task is active yet */
  emptyStateSlot?: React.ReactNode;
}

const SAMPLE_LABELS: Record<string, string> =
  __SWA_APP_MODE__ === 'fixture'
    ? {
        busy: 'busy 忙态',
        answer: 'answer 普通回答',
        quote: 'quote 原文回读',
        compare: 'compare 版本对比',
        clarify: 'clarify 选版本',
        missing: 'missing 缺正文',
        draft: 'draft 改稿建议',
        exported: 'exported 导出态',
        stopped: 'stopped 已停止',
        failed: 'failed 失败态',
      }
    : {};

const FAULT_OPTIONS: { key: FixtureFaultMode; label: string }[] =
  __SWA_APP_MODE__ === 'fixture'
    ? [
        { key: 'none', label: '正常' },
        { key: 'model_503', label: '模拟 503 模型离线' },
        { key: 'rev_409', label: '模拟 409 版本冲突' },
        { key: 'forbidden_403', label: '模拟 403 拒绝授权' },
        { key: 'offline_network', label: '模拟断网/超时' },
        { key: 'busy_hold', label: '模拟持续忙态(测停止)' },
        { key: 'drop_ask_after_accept', label: '模拟已接收丢响应(测10-cut-check)' },
        { key: 'delay_first_get_state', label: '模拟首笔延迟 1.2s(测10-late)' },
      ]
    : [];

/**
 * Section 01 Business-Primary Workspace Shell (Perspective Flip Removed!).
 *
 * Strictly separates Legal Query (`query`) and Hazard Inspection (`inspection`):
 * - **Legal Query (`query`)**: Full-conversation primary (`home-centered` -> `wide-thread` ->
 *   progressive `split-column` evidence drawer 40%/60%, draggable to 50/50). Single mounted `<textarea>`.
 * - **Hazard Inspection (`inspection`)**: Business workflow ALWAYS primary!
 *   - No perspective flip (`流程为主 / 助手为主` completely removed).
 *   - PC (`>= lg`): Stable full-width business workspace + right-edge floating `协办助手` button;
 *     opens on-demand right side drawer (`360–420px`) without unmounting or losing edits/scroll/focus;
 *     closing leaves ZERO empty column.
 *   - Mobile (`< lg`): Real viewport (no phone bezel), one clear primary action + `更多` menu (`>= 44px`
 *     touch targets); `协办助手` opens bottom sheet drawer; first Back closes assistant first and restores
 *     focus to original field/button so editing continues seamlessly.
 */
export const SwaWorkspaceShell: React.FC<Props> = ({
  entryKind,
  boundContext,
  onBackfillToLocalDraft,
  onSwitchToInspectionRoute,
  onRequestNewInspection,
  emptyStateSlot,
}) => {
  const {
    isLiveBuild,
    entitlements,
    connection,
    refreshCapabilitiesAndState,
    restoringUrlTask,
    switchingToTaskId,
    creatingTask,
    activeTask,
    activeTransferProvenance,
    assistantOpen,
    setAssistantOpen,
    queryEvidenceOpen,
    openQueryEvidence,
    closeQueryEvidence,
    focusedTurnId,
    startBlankQuery,
    createNewTask,
    refreshActiveTask,
    recordTransferProvenance,
    pendingNavGuard,
    requestGuardedAction,
    cancelUnsavedGuard,
    discardAndProceedUnsavedGuard,
    saveAndProceedUnsavedGuard,
    hasDirtyDraft,
    saveDirtyDraft,
    savingDraft,
    pastingMaterial,
    lastError,
    clearLastError,
    fixtureFaultMode,
    setFixtureFaultMode,
    loadFixtureSample,
    resetFixtureWorkspace,
  } = useSwa();

  const [materialTab, setMaterialTab] = useState<MaterialTabKey>('evidence');
  const [narrowLegalPane, setNarrowLegalPane] = useState<'material' | 'chat'>('chat');
  const [legalChatWidthPct, setLegalChatWidthPct] = useState<number>(40);
  const [resizingLegalSplit, setResizingLegalSplit] = useState<boolean>(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState<boolean>(false);

  const workspaceContainerRef = useRef<HTMLDivElement | null>(null);
  const manualTabByTaskRef = useRef<Record<string, boolean>>({});
  const lastInitializedTaskIdRef = useRef<string | null>(null);
  const focusBeforeAssistantRef = useRef<HTMLElement | null>(null);
  const openAssistantBtnRef = useRef<HTMLButtonElement | null>(null);
  const pushedMobileSheetHistoryRef = useRef<boolean>(false);

  const effectiveKind: 'query' | 'inspection' = activeTask ? activeTask.context.kind : entryKind;
  const hasActiveMessages = Boolean(activeTask && activeTask.messages.length > 0);

  // Set sensible default tab ONLY when opening a task (never hijack a tab the user manually chose!)
  useEffect(() => {
    if (!activeTask) {
      lastInitializedTaskIdRef.current = null;
      return;
    }
    if (lastInitializedTaskIdRef.current === activeTask.id) return;
    lastInitializedTaskIdRef.current = activeTask.id;
    setMobileMoreOpen(false);

    if (activeTask.context.kind === 'query') {
      setMaterialTab('evidence');
      setNarrowLegalPane('chat');
    } else {
      const hasProposals = Object.keys(activeTask.proposals || {}).length > 0;
      const defaultTab: MaterialTabKey =
        hasProposals || !activeTransferProvenance ? 'draft' : 'evidence';
      setMaterialTab(defaultTab);
    }
  }, [activeTask, activeTransferProvenance]);

  // Auto-switch to draft ONLY on a fresh draft proposal turn if user hasn't manually pinned another tab
  const latestProposalKey = activeTask
    ? `${activeTask.id}:${Object.keys(activeTask.proposals || {}).sort().join(',')}`
    : '';
  const prevProposalKeyRef = useRef<string>('');
  useEffect(() => {
    if (!activeTask || !latestProposalKey) return;
    const prev = prevProposalKeyRef.current;
    prevProposalKeyRef.current = latestProposalKey;
    if (
      prev !== latestProposalKey &&
      Object.keys(activeTask.proposals || {}).length > 0 &&
      !manualTabByTaskRef.current[activeTask.id]
    ) {
      setMaterialTab('draft');
    }
  }, [activeTask, latestProposalKey]);

  const handleManualTabChange = (tab: MaterialTabKey) => {
    if (activeTask) {
      manualTabByTaskRef.current[activeTask.id] = true;
    }
    setMaterialTab(tab);
  };

  // Open / close on-demand business assistant preserving focus cleanly (01-C, E02, E11)
  const handleOpenAssistant = useCallback(() => {
    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && activeEl !== document.body) {
      focusBeforeAssistantRef.current = activeEl;
    } else {
      focusBeforeAssistantRef.current = openAssistantBtnRef.current;
    }
    // On mobile viewports (<1024px), push a lightweight history marker so First Back closes sheet first!
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && !pushedMobileSheetHistoryRef.current) {
      try {
        window.history.pushState(
          { ...(window.history.state || {}), swaAssistantSheet: true },
          '',
          window.location.href,
        );
        pushedMobileSheetHistoryRef.current = true;
      } catch {
        /* ignore history errors */
      }
    }
    setAssistantOpen(true);
  }, [setAssistantOpen]);

  const handleCloseAssistant = useCallback(
    (fromPopstate = false) => {
      setAssistantOpen(false);
      if (pushedMobileSheetHistoryRef.current) {
        pushedMobileSheetHistoryRef.current = false;
        if (!fromPopstate && typeof window !== 'undefined') {
          // Cleanly replace current sheet marker without triggering extra navigation away
          try {
            const st = window.history.state;
            if (st && st.swaAssistantSheet) {
              const nextState = { ...st };
              delete nextState.swaAssistantSheet;
              window.history.replaceState(nextState, '', window.location.href);
            }
          } catch {
            /* ignore */
          }
        }
      }
      requestAnimationFrame(() => {
        const prevEl = focusBeforeAssistantRef.current;
        if (prevEl && document.contains(prevEl) && typeof prevEl.focus === 'function') {
          prevEl.focus();
        } else {
          openAssistantBtnRef.current?.focus();
        }
      });
    },
    [setAssistantOpen],
  );

  // Close assistant drawer on ESC key
  useEffect(() => {
    if (!assistantOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseAssistant(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [assistantOpen, handleCloseAssistant]);

  // Mobile first-Back closes assistant bottom sheet cleanly before leaving the task (E11)
  useEffect(() => {
    const onPopState = () => {
      if (assistantOpen) {
        handleCloseAssistant(true);
      }
    };
    window.addEventListener('popstate', onPopState, true);
    return () => window.removeEventListener('popstate', onPopState, true);
  }, [assistantOpen, handleCloseAssistant]);

  // Desktop container-relative drag resize for Legal Query split evidence ONLY (30%–50%)
  useEffect(() => {
    if (!resizingLegalSplit) return;
    const onMove = (e: MouseEvent) => {
      const container = workspaceContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pctFromLeft = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(50, Math.max(30, Math.round(pctFromLeft)));
      setLegalChatWidthPct(clamped);
    };
    const onUp = () => setResizingLegalSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingLegalSplit]);

  const handleExplicitTransferFromQuery = (sourceMsg: Message) => {
    if (creatingTask || switchingToTaskId) return;
    const sourceTask = activeTask;
    // Defense-in-depth permission & valid-citation check at BOTH render and click time (Section 一 & 四)!
    const seenCodes = new Set<string>();
    const validSourceRefs = (sourceMsg.refs || [])
      .map((rawCode) => (rawCode || '').trim())
      .filter((code) => {
        if (!code || seenCodes.has(code)) return false;
        seenCodes.add(code);
        return true;
      })
      .map((code) => sourceTask?.refs.find((r) => r.ref === code))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));

    const allowed = canShowCrossProductHazardDraft({
      entitlements,
      currentView: effectiveKind === 'query' ? 'legal' : 'hazard',
      hasValidRefs: validSourceRefs.some((r) => r.valid),
    });
    if (!allowed) return;

    requestGuardedAction('转入隐患核查', async () => {
      const matchedUserMsg = sourceTask?.messages.find(
        (m) => m.role === 'user' && m.client_turn_id === sourceMsg.client_turn_id,
      );
      const sourceQuestion = matchedUserMsg?.text || sourceTask?.name || '';
      const sourceRefs = validSourceRefs.map((r) => {
        const loc = formatRefLocation(r);
        return {
          title: r.title,
          version: r.version,
          location: r.location,
          location_summary: loc.summary,
          location_count: loc.count,
          quote: r.quote,
          grade: r.grade,
          validAtTransfer: r.valid,
        };
      });
      const pendingSet = new Set<string>([
        ...(sourceMsg.result?.warnings || []),
        ...(sourceTask?.warnings || []),
        '新核查任务须独立重新核引原件，原查询 E 编号与照片不自动作为本单有效证据。',
      ]);

      const created = await createNewTask({
        name: sourceTask ? `核查：${sourceTask.name.slice(0, 14)}` : '由查询转入核查任务',
        context: boundContext || {
          kind: 'inspection',
          enterprise_id: entitlements.enterpriseId,
          case_id: null,
          item_id: null,
          condition_version: null,
        },
      });
      if (created) {
        if (sourceTask) {
          recordTransferProvenance({
            targetTaskId: created.id,
            transferredAt: new Date().toISOString(),
            enterpriseId: entitlements.enterpriseId,
            userId: entitlements.userId,
            sourceTaskId: sourceTask.id,
            sourceTaskName: sourceTask.name,
            sourceTurnId: sourceMsg.client_turn_id,
            sourceQuestion,
            sourceAnswerSummary: sourceMsg.text.slice(0, 300),
            sourceRefs,
            pendingConditions: Array.from(pendingSet),
          });
        }
        setAssistantOpen(false);
        setMaterialTab('draft');
        onSwitchToInspectionRoute?.();
      }
    });
  };

  // Determine exact presentation mode cleanly
  const isBlankQueryHome = effectiveKind === 'query' && !hasActiveMessages;
  const isBlankInspectionHome = effectiveKind === 'inspection' && !activeTask;
  const isQueryWideThread = effectiveKind === 'query' && hasActiveMessages && !queryEvidenceOpen;
  const isQuerySplitEvidence = effectiveKind === 'query' && hasActiveMessages && queryEvidenceOpen;
  const isActiveInspection = effectiveKind === 'inspection' && Boolean(activeTask);

  const showTopTaskBar = !restoringUrlTask && !isBlankQueryHome && !isBlankInspectionHome;
  const showMaterialPane = !restoringUrlTask && (isQuerySplitEvidence || isActiveInspection);

  const chatLayoutMode: ConversationLayoutMode = isActiveInspection
    ? 'assistant-drawer'
    : isBlankQueryHome
      ? 'home-centered'
      : isQueryWideThread
        ? 'wide-thread'
        : 'split-column';

  const legalSplitVars = isQuerySplitEvidence
    ? ({
        '--swa-chat-w': `${legalChatWidthPct}%`,
        '--swa-chat-min': '340px',
        '--swa-chat-max': '50%',
      } as React.CSSProperties)
    : undefined;

  const ctx = activeTask?.context || boundContext;
  const hasAnyBoundContext = Boolean(
    ctx && (ctx.enterprise_id || ctx.case_id || ctx.item_id || ctx.condition_version),
  );
  const turnEvidence = activeTask ? resolveTurnEvidence(activeTask, focusedTurnId) : null;
  const currentTurnRefCount = turnEvidence
    ? turnEvidence.currentItems.length + turnEvidence.missingRefCodes.length
    : 0;
  const queryMaterialCount =
    (activeTask?.refs.length || 0) + (activeTask?.attachments.length || 0);
  const pendingProposalCount = activeTask ? Object.keys(activeTask.proposals || {}).length : 0;

  const canCrossDraftToHazard = canShowCrossProductHazardDraft({
    entitlements,
    currentView: effectiveKind === 'query' ? 'legal' : 'hazard',
    hasValidRefs: true,
  });

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-[#F7F7F5] relative">
      {/* Fixture-Only Walkthrough Toolbar (100% tree-shaken out of live build via compile-time constant!) */}
      {__SWA_APP_MODE__ === 'fixture' && !isLiveBuild && (
        <div className="bg-[#FFFBF9] border-b border-[#F5D0C5] px-4 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[12px] shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-[#DF5A2B] text-white font-semibold inline-flex items-center gap-1">
              <FlaskConical className="w-3 h-3" /> 演练数据（SWA-4.1 Fixture）
            </span>
            <select
              aria-label="回放 10 种协议状态样例"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  void loadFixtureSample(e.target.value);
                  e.target.value = '';
                }
              }}
              className="h-7 px-2 rounded-lg border border-[#F5D0C5] bg-white text-[#18181B] text-[12px] cursor-pointer"
            >
              <option value="">回放 10 种样例状态…</option>
              {Object.entries(SAMPLE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              aria-label="演练故障注入"
              value={fixtureFaultMode}
              onChange={(e) => setFixtureFaultMode(e.target.value as FixtureFaultMode)}
              className="h-7 px-2 rounded-lg border border-[#F5D0C5] bg-white text-[#18181B] text-[12px] cursor-pointer"
            >
              {FAULT_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  故障演练：{opt.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={resetFixtureWorkspace}
            className="text-[#71717A] hover:text-[#B91C1C] cursor-pointer"
          >
            清空演练会话（不动用户旧数据）
          </button>
        </div>
      )}

      {/* Top Task Bar (ONLY rendered when there is an active conversation or active inspection task!) */}
      {showTopTaskBar && activeTask && (
        <div className="bg-white border-b border-[#E5E5E3] px-3 sm:px-4 py-2 flex items-center justify-between gap-2 flex-wrap shrink-0 relative">
          {/* Left: Task Type, Name & Bound Context Fields */}
          <div className="flex items-center gap-2 text-[13.5px] min-w-0 flex-1 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded-md text-[12px] font-medium shrink-0 ${
                effectiveKind === 'query'
                  ? 'bg-[#F3F3F1] text-[#3F3F46]'
                  : 'bg-[#FFF4F0] text-[#DF5A2B]'
              }`}
            >
              {effectiveKind === 'query' ? '法规查询' : '核查任务'}
            </span>

            <span
              data-testid="active-task-title"
              className="font-semibold text-[#18181B] truncate max-w-[190px] sm:max-w-[280px]"
              title={activeTask.name}
            >
              {activeTask.name}
            </span>

            {hasAnyBoundContext && ctx && (
              <div className="hidden sm:flex items-center gap-1.5 text-[12px] text-[#52525B] flex-wrap">
                {ctx.enterprise_id && (
                  <span className="px-2 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3]">
                    企业：{ctx.enterprise_id}
                  </span>
                )}
                {ctx.case_id && (
                  <span className="px-2 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3] font-mono">
                    单据：{ctx.case_id}
                  </span>
                )}
                {ctx.item_id && (
                  <span className="px-2 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3] font-mono">
                    分项：{ctx.item_id}
                  </span>
                )}
                {ctx.condition_version && (
                  <span className="px-2 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3] font-mono">
                    工况 {ctx.condition_version}
                  </span>
                )}
              </div>
            )}

            {connection.phase === 'offline' && (
              <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium inline-flex items-center gap-1 shrink-0">
                <AlertTriangle className="w-3.5 h-3.5" /> 服务未连接
              </span>
            )}
          </div>

          {/* Right: Contextual Actions (Distinct for Legal Query vs Hazard Inspection; Mobile >= 44px touch targets!) */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 max-w-full">
            {/* Legal Query Controls */}
            {effectiveKind === 'query' && (
              <>
                {queryEvidenceOpen ? (
                  <button
                    type="button"
                    data-testid="collapse-evidence-btn"
                    onClick={closeQueryEvidence}
                    className="min-h-[40px] lg:min-h-[34px] px-2.5 sm:px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] sm:text-[13px] text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <PanelRightClose className="w-3.5 h-3.5 text-[#71717A]" />
                    收起资料
                  </button>
                ) : (
                  (currentTurnRefCount > 0 || queryMaterialCount > 0) && (
                    <button
                      type="button"
                      data-testid="open-evidence-btn"
                      onClick={() => openQueryEvidence()}
                      className="min-h-[40px] lg:min-h-[34px] px-2.5 sm:px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[12.5px] sm:text-[13px] text-[#DF5A2B] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      {currentTurnRefCount > 0
                        ? `打开依据（${currentTurnRefCount}）`
                        : `任务资料（${queryMaterialCount}）`}
                    </button>
                  )
                )}

                <button
                  type="button"
                  data-testid="topbar-new-query-btn"
                  onClick={() => requestGuardedAction('新建查询', startBlankQuery)}
                  className="min-h-[40px] lg:min-h-[34px] px-2.5 sm:px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] sm:text-[13px] text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#DF5A2B]" />
                  新建查询
                </button>

                <button
                  type="button"
                  onClick={() => void refreshActiveTask(true)}
                  className="min-h-[40px] lg:min-h-[34px] px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                  title="刷新服务端最新状态"
                  aria-label="刷新服务端最新状态"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                {/* Mobile Legal Single-Column Switcher when split evidence is open */}
                {isQuerySplitEvidence && (
                  <div
                    data-testid="narrow-pane-switcher"
                    className="inline-flex lg:hidden items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-0.5 max-w-full"
                  >
                    <button
                      type="button"
                      data-testid="narrow-pane-chat-btn"
                      onClick={() => setNarrowLegalPane('chat')}
                      className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                        narrowLegalPane === 'chat'
                          ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                          : 'text-[#52525B]'
                      }`}
                    >
                      对话
                    </button>
                    <button
                      type="button"
                      data-testid="narrow-pane-material-btn"
                      onClick={() => setNarrowLegalPane('material')}
                      className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                        narrowLegalPane === 'material'
                          ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                          : 'text-[#52525B]'
                      }`}
                    >
                      依据与材料
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Hazard Inspection Controls: Business Primary + On-Demand Assistant Toggle (NO perspective flip!) */}
            {isActiveInspection && (
              <>
                {/* Mobile Primary Action: Save Draft when dirty, else direct Assistant */}
                {hasDirtyDraft && entitlements.permissions.hazardWrite && (
                  <button
                    type="button"
                    data-testid="mobile-primary-save-btn"
                    disabled={savingDraft || activeTask.busy || Boolean(switchingToTaskId)}
                    onClick={() => void saveDirtyDraft()}
                    className="lg:hidden min-h-[44px] px-3 rounded-xl bg-[#18181B] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:bg-[#D4D4D2]"
                  >
                    {savingDraft ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    保存底稿
                  </button>
                )}

                {/* On-Demand Assistant Drawer Toggle (PC & Mobile) */}
                <button
                  ref={openAssistantBtnRef}
                  type="button"
                  data-testid="toggle-assistant-btn"
                  aria-expanded={assistantOpen}
                  onClick={() =>
                    assistantOpen ? handleCloseAssistant(false) : handleOpenAssistant()
                  }
                  className={`min-h-[44px] lg:min-h-[34px] px-3 rounded-xl lg:rounded-lg border text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    assistantOpen
                      ? 'border-[#DF5A2B] bg-[#DF5A2B] text-white'
                      : 'border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[#DF5A2B]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{assistantOpen ? '收起助手' : '协办助手'}</span>
                  {pendingProposalCount > 0 && !assistantOpen && (
                    <span className="px-1.5 py-0.2 rounded-full bg-[#DF5A2B] text-white text-[11px] tabular-nums">
                      {pendingProposalCount}
                    </span>
                  )}
                </button>

                {/* Desktop Refresh Button */}
                <button
                  type="button"
                  onClick={() => void refreshActiveTask(true)}
                  className="hidden lg:inline-flex items-center justify-center h-8.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                  title="刷新服务端最新状态"
                  aria-label="刷新服务端最新状态"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                {/* Mobile Secondary Actions ("更多" Menu — keeps first screen uncluttered!) */}
                <div className="relative lg:hidden">
                  <button
                    type="button"
                    data-testid="mobile-more-menu-btn"
                    aria-expanded={mobileMoreOpen}
                    aria-label="更多操作"
                    onClick={() => setMobileMoreOpen((v) => !v)}
                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#52525B] inline-flex items-center justify-center cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {mobileMoreOpen && (
                    <div
                      data-testid="mobile-more-menu"
                      className="absolute right-0 top-[calc(100%+6px)] z-30 w-44 rounded-xl border border-[#E5E5E3] bg-white shadow-lg py-1.5 text-[13.5px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMoreOpen(false);
                          void refreshActiveTask(true);
                        }}
                        className="w-full min-h-[44px] px-3.5 text-left hover:bg-[#F7F7F5] text-[#18181B] inline-flex items-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-[#71717A]" />
                        刷新最新状态
                      </button>
                      {onRequestNewInspection && entitlements.permissions.hazardCreate && (
                        <button
                          type="button"
                          onClick={() => {
                            setMobileMoreOpen(false);
                            onRequestNewInspection();
                          }}
                          className="w-full min-h-[44px] px-3.5 text-left hover:bg-[#F7F7F5] text-[#18181B] inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#DF5A2B]" />
                          返回核查起点
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Issue 01 FIX: Explicit Switching Loading Bar while outgoing task writes are frozen */}
      {switchingToTaskId && (
        <div
          data-testid="task-switching-banner"
          className="bg-[#FFF4F0] border-b border-[#F5D0C5] px-4 py-2 flex items-center gap-2 text-[13px] text-[#DF5A2B] font-medium shrink-0"
        >
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          正在切换到目标任务，切换期间已暂锁当前任务编辑、授权与提交…
        </div>
      )}

      {/* Workspace Body */}
      {restoringUrlTask ? (
        <div className="flex-1 min-h-0 flex items-center justify-center bg-[#F7F7F5]">
          <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white border border-[#E5E5E3] text-[14px] text-[#52525B]">
            <Loader2 className="w-4 h-4 text-[#DF5A2B] animate-spin" />
            正在核验并恢复指定任务…
          </div>
        </div>
      ) : isBlankInspectionHome ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-8 bg-[#F7F7F5]">
          {(lastError || (connection.phase !== 'ready' && connection.errorMessage)) && (
            <div className="max-w-[880px] mx-auto mb-4 space-y-2">
              {connection.phase !== 'ready' && connection.errorMessage && (() => {
                const connErr = classifyOperationError({
                  operation: 'connect',
                  status: connection.errorStatus,
                  code: connection.errorCode,
                  message: connection.errorMessage,
                  isNetworkOrTimeout: connection.phase === 'offline' && !connection.errorCode,
                });
                return (
                  <NoticeBanner
                    testId="inspection-start-connection-banner"
                    severity={connErr.severity}
                    badgeLabel={connErr.badgeLabel}
                    title={connErr.title}
                    description={connErr.impact}
                    nextStep={connErr.nextStep}
                    techDetails={connErr.techDetails}
                    actions={[
                      {
                        label: connErr.actionLabel || '重试连接',
                        variant: 'primary',
                        onClick: () => void refreshCapabilitiesAndState(),
                      },
                    ]}
                  />
                );
              })()}
              {lastError && (() => {
                const startErr = classifyOperationError({
                  operation: lastError.operation || 'create',
                  status: lastError.status,
                  code: lastError.code,
                  message: lastError.message,
                  isNetworkOrTimeout: lastError.isNetworkOrTimeout,
                });
                return (
                  <NoticeBanner
                    testId="inspection-start-error-banner"
                    severity={startErr.severity}
                    badgeLabel={startErr.badgeLabel}
                    title={startErr.title}
                    description={startErr.impact}
                    nextStep={startErr.nextStep}
                    techDetails={startErr.techDetails}
                    onDismiss={clearLastError}
                  />
                );
              })()}
            </div>
          )}
          {emptyStateSlot}
        </div>
      ) : (
        /*
          SINGLE-INSTANCE WORKSPACE STAGE:
          - `<section key="swa-conversation-pane">` stays at ONE stable React identity across:
            1) Legal Query (`home-centered` -> `wide-thread` -> `split-column`), AND
            2) Hazard Inspection (`assistant-drawer`: closed hidden, PC right side drawer 360-420px,
               Mobile bottom sheet overlay).
          - ZERO unmounts, ZERO lost text/cursor/IME/scroll, ZERO duplicate `<textarea>` nodes!
        */
        <div
          ref={workspaceContainerRef}
          className="flex-1 min-h-0 flex overflow-hidden relative"
        >
          {/* Mobile Backdrop when Hazard Assistant Bottom Sheet is Open */}
          {isActiveInspection && assistantOpen && (
            <div
              data-testid="mobile-assistant-backdrop"
              className="fixed inset-0 z-30 bg-black/35 lg:hidden"
              onClick={() => handleCloseAssistant(false)}
            />
          )}

          {/* Pane A: Stable Primary Business Panel (Hazard) OR Progressive Split Evidence (Legal) */}
          {showMaterialPane && activeTask && (
            <section
              key="swa-material-pane"
              data-testid="primary-business-pane"
              className={`flex-1 min-w-0 min-h-0 flex-col overflow-hidden ${
                isQuerySplitEvidence
                  ? `lg:order-3 ${narrowLegalPane === 'material' ? 'flex' : 'hidden lg:flex'}`
                  : 'lg:order-1 flex'
              }`}
            >
              <SwaMaterialPanel
                key={activeTask.id}
                activeTab={materialTab}
                onTabChange={handleManualTabChange}
                entryKind={effectiveKind}
                onBackfillToLocalDraft={onBackfillToLocalDraft}
                onClosePanel={isQuerySplitEvidence ? closeQueryEvidence : undefined}
                onOpenAssistant={isActiveInspection ? handleOpenAssistant : undefined}
              />
            </section>
          )}

          {/* Desktop Drag Resize Handle ONLY for Legal Query Split Evidence */}
          {isQuerySplitEvidence && (
            <div
              role="separator"
              aria-orientation="vertical"
              title="拖动调整两侧宽度（支持平分核对）"
              onMouseDown={() => setResizingLegalSplit(true)}
              className="hidden lg:block lg:order-2 w-1 cursor-col-resize bg-[#E5E5E3] hover:bg-[#DF5A2B]/60 transition-colors shrink-0"
            />
          )}

          {/* Pane B: SINGLE Shared Conversation Pane (Full/Split on Legal; PC Side Drawer / Mobile Bottom Sheet on Hazard!) */}
          <section
            key="swa-conversation-pane"
            data-testid={isActiveInspection ? 'business-assistant-drawer' : 'legal-conversation-pane'}
            aria-hidden={isActiveInspection && !assistantOpen ? true : undefined}
            style={legalSplitVars}
            className={
              isActiveInspection
                ? assistantOpen
                  ? 'fixed inset-x-0 bottom-0 z-40 h-[80dvh] max-h-[82dvh] rounded-t-2xl border-t border-[#E5E5E3] bg-white shadow-2xl flex flex-col overflow-hidden lg:static lg:z-auto lg:h-full lg:max-h-none lg:rounded-none lg:border-t-0 lg:border-l lg:border-[#E5E5E3] lg:shadow-none lg:order-3 lg:w-[380px] xl:w-[400px] lg:min-w-[360px] lg:max-w-[min(420px,42vw)] shrink-0'
                  : 'hidden'
                : isQuerySplitEvidence
                  ? `min-h-0 flex-col overflow-hidden shrink-0 w-full lg:w-[var(--swa-chat-w)] lg:min-w-[var(--swa-chat-min)] lg:max-w-[var(--swa-chat-max)] lg:order-1 lg:border-r lg:border-[#E5E5E3] ${
                      narrowLegalPane === 'chat' ? 'flex' : 'hidden lg:flex'
                    }`
                  : 'flex-1 w-full min-h-0 flex flex-col overflow-hidden'
            }
          >
            {/* Mobile Bottom Sheet Grab Handle */}
            {isActiveInspection && assistantOpen && (
              <div className="lg:hidden flex justify-center pt-2 pb-1 bg-[#FAFAFA] shrink-0">
                <span className="w-9 h-1 rounded-full bg-[#D4D4D2]" />
              </div>
            )}

            <SwaConversationPane
              entryKind={effectiveKind}
              layoutMode={chatLayoutMode}
              pendingContext={boundContext}
              canCrossDraftToHazard={canCrossDraftToHazard}
              onInspectRef={() => {
                setMaterialTab('evidence');
                if (isQuerySplitEvidence) {
                  setNarrowLegalPane('material');
                }
                if (isActiveInspection && typeof window !== 'undefined' && window.innerWidth < 1024) {
                  handleCloseAssistant(false);
                }
              }}
              onFocusDraftSection={() => {
                setMaterialTab('draft');
                if (isActiveInspection && typeof window !== 'undefined' && window.innerWidth < 1024) {
                  handleCloseAssistant(false);
                }
              }}
              onTransferToInspection={(msg) => handleExplicitTransferFromQuery(msg)}
              onCloseDrawer={isActiveInspection ? () => handleCloseAssistant(false) : undefined}
            />
          </section>

          {/* PC Right-Edge Floating "协办助手" Trigger (Default closed, NEVER covers bottom Save/Export!) */}
          {isActiveInspection && !assistantOpen && (
            <button
              type="button"
              data-testid="floating-assistant-btn"
              onClick={handleOpenAssistant}
              className="hidden lg:inline-flex items-center gap-1.5 fixed right-4 top-1/2 -translate-y-1/2 z-20 px-3 py-2.5 rounded-xl border border-[#F5D0C5] bg-white/95 hover:bg-[#FFF4F0] hover:border-[#DF5A2B] text-[#DF5A2B] text-[13px] font-semibold shadow-sm cursor-pointer transition-colors"
              title="打开当前核查任务的协办助手"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>协办助手</span>
              {pendingProposalCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#DF5A2B] text-white text-[11px] leading-none tabular-nums">
                  {pendingProposalCount}
                </span>
              )}
            </button>
          )}
        </div>
      )}

      {/* Shared Unsaved Draft & Paste Material Navigation Guard Modal (Issues 02 & 04 + E03 Cancel/Fail/Success!) */}
      {pendingNavGuard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-guard-title"
          data-testid="unsaved-nav-guard-modal"
          className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-[460px] rounded-2xl border border-[#E5E5E3] bg-white p-5 space-y-4">
            <div className="space-y-1.5">
              <h3
                id="unsaved-guard-title"
                className="text-[16px] font-semibold text-[#18181B]"
              >
                {pendingNavGuard.hasDraftChanges && pendingNavGuard.hasPasteChanges
                  ? '当前任务有未保存的底稿修改与待粘贴资料'
                  : pendingNavGuard.hasPasteChanges
                    ? '当前任务有尚未保存的待粘贴文本资料'
                    : '当前核查底稿有未保存修改'}
              </h3>
              <p className="text-[14px] text-[#52525B] leading-relaxed">
                在继续「{pendingNavGuard.actionLabel}」前，请选择如何处理当前未保存内容：
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 flex-wrap pt-1">
              <button
                type="button"
                data-testid="unsaved-guard-cancel"
                onClick={cancelUnsavedGuard}
                className="min-h-[40px] sm:min-h-[36px] px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13.5px] text-[#18181B] cursor-pointer"
              >
                留在当前任务
              </button>
              <button
                type="button"
                data-testid="unsaved-guard-discard"
                disabled={savingDraft || pastingMaterial}
                onClick={discardAndProceedUnsavedGuard}
                className="min-h-[40px] sm:min-h-[36px] px-3.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] disabled:opacity-50 disabled:cursor-not-allowed text-[13.5px] font-medium text-[#B91C1C] cursor-pointer"
              >
                放弃修改并继续
              </button>
              <button
                type="button"
                data-testid="unsaved-guard-save"
                disabled={savingDraft || pastingMaterial}
                onClick={() => void saveAndProceedUnsavedGuard()}
                className="min-h-[40px] sm:min-h-[36px] px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-[13.5px] font-medium text-white cursor-pointer"
              >
                {savingDraft || pastingMaterial ? '保存中…' : '先保存再继续'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
