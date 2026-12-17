import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Columns2,
  FlaskConical,
  Loader2,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { Context, Message } from '../../types/swaProtocol';
import type { FixtureFaultMode } from '../../dev/swaFixtureAdapter';
import { useSwa } from '../../store/SwaContext';
import { SwaConversationPane, type ConversationLayoutMode } from './SwaConversationPane';
import { SwaMaterialPanel, type MaterialTabKey } from './SwaMaterialPanel';
import { NoticeBanner } from './NoticeBanner';
import { classifyOperationError } from '../../utils/errorRecovery';
import { formatRefLocation, resolveTurnEvidence } from '../../utils/evidenceLocation';

interface Props {
  entryKind: 'query' | 'inspection';
  /** Optional business context bound when creating a new inspection task */
  boundContext?: Context;
  /** Optional explicit callback to bring findings into local V3 draft (explicit user click only) */
  onBackfillToLocalDraft?: () => void;
  /** Optional explicit callback when transferring from Query -> Inspection */
  onSwitchToInspectionRoute?: () => void;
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
 * Unified Progressive & Dual-Perspective SWA-4.1 Workspace Shell.
 *
 * Strictly separates 3 independent states:
 * 1. Business kind (`query` vs `inspection`)
 * 2. Whether actionable content/material exists (`hasActiveMessages`, `queryEvidenceOpen`)
 * 3. User's manual perspective choice (`process` vs `assistant` — applies to active inspection tasks)
 *
 * Layout modes:
 * - Query blank (`!activeTask || messages.length === 0`): SINGLE centered home (`home-centered`),
 *   overrides default `process`, zero empty columns, zero "未选定任务", zero perspective toggle.
 * - Query active, evidence closed: SINGLE centered wide conversation (`wide-thread`, max ~840px),
 *   zero empty right column, top button "打开依据（N）" when refs/attachments exist.
 * - Query active, evidence open: 40% left conversation + 60% right evidence (draggable to 50/50),
 *   with "收起资料" returning to wide conversation.
 * - Inspection blank (`!activeTask`): 3 real entry cards + recent tasks list.
 * - Inspection active: SAME mounted `<SwaMaterialPanel>` & `<SwaConversationPane>` flipped via CSS
 *   flex `order` between `流程为主 (72% / 28%)` and `助手为主 (40% / 60%, draggable to 50/50)` —
 *   ZERO unmount, ZERO state loss, ZERO extra requests!
 */
export const SwaWorkspaceShell: React.FC<Props> = ({
  entryKind,
  boundContext,
  onBackfillToLocalDraft,
  onSwitchToInspectionRoute,
  emptyStateSlot,
}) => {
  const {
    isLiveBuild,
    connection,
    refreshCapabilitiesAndState,
    restoringUrlTask,
    switchingToTaskId,
    creatingTask,
    activeTask,
    activeTransferProvenance,
    perspective,
    setPerspective,
    chatCollapsedInProcess,
    setChatCollapsedInProcess,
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
  const [narrowActivePane, setNarrowActivePane] = useState<'material' | 'chat'>('chat');
  // Width percentages strictly measured against the workspace container width (NOT window.innerWidth!)
  const [processChatWidthPct, setProcessChatWidthPct] = useState<number>(28);
  const [assistantChatWidthPct, setAssistantChatWidthPct] = useState<number>(40);
  const [resizingMode, setResizingMode] = useState<'process-right' | 'left-chat' | null>(null);

  const workspaceContainerRef = useRef<HTMLDivElement | null>(null);
  const manualTabByTaskRef = useRef<Record<string, boolean>>({});
  const lastInitializedTaskIdRef = useRef<string | null>(null);

  const effectiveKind: 'query' | 'inspection' = activeTask ? activeTask.context.kind : entryKind;
  const hasActiveMessages = Boolean(activeTask && activeTask.messages.length > 0);

  // Set sensible default tab ONLY when opening a task (NEVER hijack a tab the user manually chose during polling!)
  useEffect(() => {
    if (!activeTask) {
      lastInitializedTaskIdRef.current = null;
      return;
    }
    if (lastInitializedTaskIdRef.current === activeTask.id) return;
    lastInitializedTaskIdRef.current = activeTask.id;

    if (activeTask.context.kind === 'query') {
      setMaterialTab('evidence');
      setNarrowActivePane('chat');
    } else {
      const hasProposals = Object.keys(activeTask.proposals || {}).length > 0;
      const defaultTab: MaterialTabKey =
        hasProposals || !activeTransferProvenance ? 'draft' : 'evidence';
      setMaterialTab(defaultTab);
      setNarrowActivePane(perspective === 'process' ? 'material' : 'chat');
    }
  }, [activeTask, activeTransferProvenance, perspective]);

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

  // Container-relative drag resize (supports Process-First right chat 24-50% AND Assistant/Query left chat 30-50%!)
  useEffect(() => {
    if (!resizingMode) return;
    const onMove = (e: MouseEvent) => {
      const container = workspaceContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;

      if (resizingMode === 'process-right') {
        const pctFromRight = ((rect.right - e.clientX) / rect.width) * 100;
        const clamped = Math.min(50, Math.max(24, Math.round(pctFromRight)));
        setProcessChatWidthPct(clamped);
      } else {
        const pctFromLeft = ((e.clientX - rect.left) / rect.width) * 100;
        const clamped = Math.min(50, Math.max(30, Math.round(pctFromLeft)));
        setAssistantChatWidthPct(clamped);
      }
    };
    const onUp = () => setResizingMode(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingMode]);

  const handleExplicitTransferFromQuery = (sourceMsg: Message) => {
    if (creatingTask || switchingToTaskId) return;
    requestGuardedAction('转入隐患核查', async () => {
      const sourceTask = activeTask;
      const matchedUserMsg = sourceTask?.messages.find(
        (m) => m.role === 'user' && m.client_turn_id === sourceMsg.client_turn_id,
      );
      const sourceQuestion = matchedUserMsg?.text || sourceTask?.name || '';
      // Dereference only readable metadata (title/version/short location/quote) — NEVER copy old E-codes as active refs!
      const seenCodes = new Set<string>();
      const sourceRefs = (sourceMsg.refs || [])
        .map((rawCode) => (rawCode || '').trim())
        .filter((code) => {
          if (!code || seenCodes.has(code)) return false;
          seenCodes.add(code);
          return true;
        })
        .map((code) => sourceTask?.refs.find((r) => r.ref === code))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .map((r) => {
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
          enterprise_id: null,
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
            sourceTaskId: sourceTask.id,
            sourceTaskName: sourceTask.name,
            sourceTurnId: sourceMsg.client_turn_id,
            sourceQuestion,
            sourceAnswerSummary: sourceMsg.text.slice(0, 300),
            sourceRefs,
            pendingConditions: Array.from(pendingSet),
          });
        }
        setPerspective('process');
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

  const chatLayoutMode: ConversationLayoutMode = isBlankQueryHome
    ? 'home-centered'
    : isQueryWideThread
      ? 'wide-thread'
      : 'split-column';

  // Effective chat placement when split-pane is active
  const chatOnRight = isActiveInspection && perspective === 'process';
  const chatCollapsed = chatOnRight && chatCollapsedInProcess;
  const chatWidthPct = chatOnRight ? processChatWidthPct : assistantChatWidthPct;

  const desktopChatVars = showMaterialPane
    ? ({
        '--swa-chat-w': chatCollapsed ? '0px' : `${chatWidthPct}%`,
        '--swa-chat-min': chatCollapsed ? '0px' : chatOnRight ? '300px' : '340px',
        '--swa-chat-max': chatCollapsed ? '0px' : '50%',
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
        <div className="bg-white border-b border-[#E5E5E3] px-4 py-2.5 flex items-center justify-between gap-2.5 flex-wrap shrink-0">
          {/* Left: Task Name & Existing Context Fields ONLY (Never fabricates enterprise/case!) */}
          <div className="flex items-center gap-2 text-[13.5px] min-w-0 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded-md text-[12px] font-medium ${
                effectiveKind === 'query'
                  ? 'bg-[#F3F3F1] text-[#3F3F46]'
                  : 'bg-[#FFF4F0] text-[#DF5A2B]'
              }`}
            >
              {effectiveKind === 'query' ? '只读查询' : '核查任务'}
            </span>

            <span className="font-semibold text-[#18181B] truncate max-w-[260px]">
              {activeTask.name}
            </span>

            {hasAnyBoundContext && ctx && (
              <div className="flex items-center gap-1.5 text-[12px] text-[#52525B] flex-wrap">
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
              <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> 服务未连接
              </span>
            )}
          </div>

          {/* Right: Meaningful Contextual Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 max-w-full">
            {/* Query Mode: Open/Close Evidence Panel + Local Blank New Query */}
            {effectiveKind === 'query' && (
              <>
                {queryEvidenceOpen ? (
                  <button
                    type="button"
                    data-testid="collapse-evidence-btn"
                    onClick={closeQueryEvidence}
                    className="h-8 sm:h-8.5 px-2.5 sm:px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] sm:text-[13px] text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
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
                      className="h-8 sm:h-8.5 px-2.5 sm:px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[12.5px] sm:text-[13px] text-[#DF5A2B] font-medium inline-flex items-center gap-1.5 cursor-pointer"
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
                  className="h-8 sm:h-8.5 px-2.5 sm:px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] sm:text-[13px] text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#DF5A2B]" />
                  新建查询
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void refreshActiveTask(true)}
              className="h-8 sm:h-8.5 px-2 sm:px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#71717A] hover:text-[#18181B] cursor-pointer"
              title="刷新服务端最新状态"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>

            {/* Inspection Mode Desktop Perspective Flip Toggle (Layout-Only Flip — ZERO Requests!) */}
            {isActiveInspection && (
              <div
                role="group"
                aria-label="双视角切换"
                className="hidden lg:inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-0.5"
              >
                <button
                  type="button"
                  data-testid="perspective-process"
                  aria-pressed={perspective === 'process'}
                  onClick={() => {
                    setPerspective('process');
                    setChatCollapsedInProcess(false);
                  }}
                  className={`px-3 py-1 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    perspective === 'process'
                      ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  流程为主
                </button>
                <button
                  type="button"
                  data-testid="perspective-assistant"
                  aria-pressed={perspective === 'assistant'}
                  onClick={() => {
                    setPerspective('assistant');
                    setChatCollapsedInProcess(false);
                  }}
                  className={`px-3 py-1 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    perspective === 'assistant'
                      ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  助手为主
                </button>
              </div>
            )}

            {/* Narrow Screen Single-Column Switcher (ONLY shown when both panes are active!) */}
            {showMaterialPane && (
              <div
                data-testid="narrow-pane-switcher"
                className="inline-flex lg:hidden items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-0.5 max-w-full"
              >
                <button
                  type="button"
                  data-testid="narrow-pane-chat-btn"
                  onClick={() => setNarrowActivePane('chat')}
                  className={`px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                    narrowActivePane === 'chat'
                      ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                      : 'text-[#52525B]'
                  }`}
                >
                  对话
                </button>
                <button
                  type="button"
                  data-testid="narrow-pane-material-btn"
                  onClick={() => setNarrowActivePane('material')}
                  className={`px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                    narrowActivePane === 'material'
                      ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                      : 'text-[#52525B]'
                  }`}
                >
                  {effectiveKind === 'query' ? '依据与材料' : '底稿与材料'}
                </button>
              </div>
            )}

            {isActiveInspection && perspective === 'process' && chatCollapsedInProcess && (
              <button
                type="button"
                onClick={() => setChatCollapsedInProcess(false)}
                className="hidden lg:inline-flex h-8.5 px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] text-[13px] font-medium items-center gap-1 cursor-pointer"
              >
                <PanelRightOpen className="w-3.5 h-3.5" /> 展开助手
              </button>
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
            正在恢复指定任务…
          </div>
        </div>
      ) : isBlankInspectionHome ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-8 bg-[#F7F7F5]">
          {/* Issue 06 FIX: Surface connection & POST /new errors right in place on the inspection start screen via unified NoticeBanner! */}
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
          SINGLE-INSTANCE WORKSPACE FLEX STAGE:
          - `<section key="swa-conversation-pane">` stays at the SAME React sibling identity across
            `home-centered` -> `wide-thread` -> `split-column` AND inspection `process` <-> `assistant` flips!
          - Zero unmounts, zero lost text/cursor/IME/scroll, zero duplicate `<textarea>` nodes!
        */
        <div
          ref={workspaceContainerRef}
          className="flex-1 min-h-0 flex overflow-hidden relative"
        >
          {/* Pane A: Material / Evidence / Draft / Attachments / Exports (Keyed by activeTask.id so A->B resets local panel state while SAME-task flip preserves instance!) */}
          {showMaterialPane && activeTask && (
            <section
              key="swa-material-pane"
              className={`flex-1 min-w-0 min-h-0 flex-col overflow-hidden ${
                chatOnRight ? 'lg:order-1' : 'lg:order-3'
              } ${narrowActivePane === 'material' ? 'flex' : 'hidden lg:flex'}`}
            >
              <SwaMaterialPanel
                key={activeTask.id}
                activeTab={materialTab}
                onTabChange={handleManualTabChange}
                entryKind={effectiveKind}
                onBackfillToLocalDraft={onBackfillToLocalDraft}
                onClosePanel={isQuerySplitEvidence ? closeQueryEvidence : undefined}
              />
            </section>
          )}

          {/* Desktop Container-Relative Drag Resize Handle (Supports up to 50/50 side-by-side comparison!) */}
          {showMaterialPane && !chatCollapsed && (
            <div
              role="separator"
              aria-orientation="vertical"
              title="拖动调整两侧宽度（支持平分核对）"
              onMouseDown={() => setResizingMode(chatOnRight ? 'process-right' : 'left-chat')}
              className="hidden lg:block lg:order-2 w-1 cursor-col-resize bg-[#E5E5E3] hover:bg-[#DF5A2B]/60 transition-colors shrink-0"
            />
          )}

          {/* Pane B: SINGLE Shared SWA-4.1 Conversation Column */}
          <section
            key="swa-conversation-pane"
            style={desktopChatVars}
            className={`min-h-0 flex-col overflow-hidden ${
              showMaterialPane
                ? `shrink-0 w-full lg:w-[var(--swa-chat-w)] lg:min-w-[var(--swa-chat-min)] lg:max-w-[var(--swa-chat-max)] ${
                    chatOnRight
                      ? chatCollapsed
                        ? 'lg:order-3 lg:hidden'
                        : 'lg:order-3 lg:border-l lg:border-[#E5E5E3]'
                      : 'lg:order-1 lg:border-r lg:border-[#E5E5E3]'
                  } ${narrowActivePane === 'chat' ? 'flex' : 'hidden lg:flex'}`
                : 'flex-1 w-full flex'
            }`}
          >
            <SwaConversationPane
              entryKind={effectiveKind}
              layoutMode={chatLayoutMode}
              pendingContext={boundContext}
              onInspectRef={() => {
                setMaterialTab('evidence');
                setNarrowActivePane('material');
              }}
              onFocusDraftSection={() => {
                setMaterialTab('draft');
                setNarrowActivePane('material');
              }}
              onTransferToInspection={(msg) => handleExplicitTransferFromQuery(msg)}
              onCollapseInProcess={isActiveInspection ? () => setChatCollapsedInProcess(true) : undefined}
            />
          </section>
        </div>
      )}

      {/* Shared Unsaved Draft & Paste Material Navigation Guard Modal (Issues 02 & 04: truly cancellable during slow save!) */}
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
                className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13.5px] text-[#18181B] cursor-pointer"
              >
                留在当前任务
              </button>
              <button
                type="button"
                data-testid="unsaved-guard-discard"
                disabled={savingDraft || pastingMaterial}
                onClick={discardAndProceedUnsavedGuard}
                className="h-9 px-3.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] disabled:opacity-50 disabled:cursor-not-allowed text-[13.5px] font-medium text-[#B91C1C] cursor-pointer"
              >
                放弃修改并继续
              </button>
              <button
                type="button"
                data-testid="unsaved-guard-save"
                disabled={savingDraft || pastingMaterial}
                onClick={() => void saveAndProceedUnsavedGuard()}
                className="h-9 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-[13.5px] font-medium text-white cursor-pointer"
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
