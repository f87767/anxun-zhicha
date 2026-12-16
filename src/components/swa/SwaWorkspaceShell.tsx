import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Columns2,
  FlaskConical,
  MessageSquare,
  PanelRightOpen,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { Context, Message } from '../../types/swaProtocol';
import type { FixtureFaultMode } from '../../dev/swaFixtureAdapter';
import { useSwa } from '../../store/SwaContext';
import { SwaConversationPane } from './SwaConversationPane';
import { SwaMaterialPanel, type MaterialTabKey } from './SwaMaterialPanel';

interface Props {
  entryKind: 'query' | 'inspection';
  /** Optional business context bound from existing V3 workspace when creating a new inspection task */
  boundContext?: Context;
  /** Optional explicit callback to bring findings into local V3 draft (explicit user click only) */
  onBackfillToLocalDraft?: () => void;
  /** Optional explicit callback when transferring from Query -> Inspection */
  onSwitchToInspectionRoute?: () => void;
  /** Optional slot rendered when no SWA task is active yet (e.g. direct entry cards) */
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
      ]
    : [];

/**
 * Unified Dual-Perspective SWA-4.1 Workspace Container.
 * - Top sticky context bar displays ONLY existing context fields (enterprise, case, item, condition_version, task, rev)
 *   and ONE explicit "流程为主 / 助手为主" flip toggle.
 * - Uses CSS Flex `order-1` / `order-2` + width transitions so BOTH `<SwaMaterialPanel />` AND `<SwaConversationPane />`
 *   remain mounted at the EXACT SAME React tree node during perspective flips (ZERO unmount, ZERO state loss, ZERO re-requests!).
 * - Supports desktop drag-to-resize in Process-First mode and mobile/narrow-screen tab toggle (`390x844` responsive, zero horizontal overflow!).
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
    activeTask,
    perspective,
    setPerspective,
    chatCollapsedInProcess,
    setChatCollapsedInProcess,
    createNewTask,
    refreshActiveTask,
    recordTransferProvenance,
    fixtureFaultMode,
    setFixtureFaultMode,
    loadFixtureSample,
    resetFixtureWorkspace,
  } = useSwa();

  const [materialTab, setMaterialTab] = useState<MaterialTabKey>('evidence');
  const [narrowActivePane, setNarrowActivePane] = useState<'material' | 'chat'>('chat');
  const [processChatWidthPct, setProcessChatWidthPct] = useState<number>(30); // ~28-32% right rail
  const [resizing, setResizing] = useState(false);

  // Auto-select relevant material tab when result kind changes (without switching perspective or losing edits)
  const lastResultKind = activeTask
    ? [...activeTask.messages].reverse().find((m) => m.role === 'assistant')?.result?.kind
    : undefined;

  useEffect(() => {
    if (!activeTask) return;
    if (lastResultKind === 'draft' || Object.keys(activeTask.proposals || {}).length > 0) {
      setMaterialTab('draft');
    } else if (lastResultKind === 'exported') {
      setMaterialTab('exports');
    } else if (lastResultKind === 'quote' || lastResultKind === 'compare' || lastResultKind === 'missing') {
      setMaterialTab('evidence');
    }
  }, [activeTask?.id, lastResultKind]);

  // Drag resize listener for desktop Process-First right assistant column
  useEffect(() => {
    if (!resizing) return;
    const onMove = (e: MouseEvent) => {
      const vw = window.innerWidth || 1440;
      const pctFromRight = ((vw - e.clientX) / vw) * 100;
      const clamped = Math.min(44, Math.max(24, Math.round(pctFromRight)));
      setProcessChatWidthPct(clamped);
    };
    const onUp = () => setResizing(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizing]);

  const handleExplicitTransferFromQuery = async (sourceMsg: Message) => {
    const sourceTask = activeTask;
    const matchedUserMsg = sourceTask?.messages.find(
      (m) => m.role === 'user' && m.client_turn_id === sourceMsg.client_turn_id,
    );
    const sourceQuestion = matchedUserMsg?.text || sourceTask?.name || '';
    // Dereference only readable metadata (title/version/location/quote) — NEVER copy old E-codes as active refs!
    const sourceRefs = (sourceMsg.refs || [])
      .map((code) => sourceTask?.refs.find((r) => r.ref === code))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => ({
        title: r.title,
        version: r.version,
        location: r.location,
        quote: r.quote,
        grade: r.grade,
        validAtTransfer: r.valid,
      }));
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
      setMaterialTab('evidence');
      onSwitchToInspectionRoute?.();
    }
  };

  // Pure consultation with no refs/attachments/draft allows wider assistant pane in Assistant-First mode
  const isPureQueryNoMaterial = Boolean(
    perspective === 'assistant' &&
      (!activeTask ||
        (activeTask.context.kind === 'query' &&
          activeTask.refs.length === 0 &&
          activeTask.attachments.length === 0 &&
          activeTask.exports.length === 0)),
  );

  const ctx = activeTask?.context || boundContext;
  const hasAnyBoundContext = Boolean(
    ctx && (ctx.enterprise_id || ctx.case_id || ctx.item_id || ctx.condition_version),
  );

  const desktopChatVars = {
    '--swa-chat-w':
      perspective === 'process'
        ? chatCollapsedInProcess
          ? '0px'
          : `${processChatWidthPct}%`
        : isPureQueryNoMaterial
          ? '54%'
          : '40%',
    '--swa-chat-min':
      perspective === 'process'
        ? chatCollapsedInProcess
          ? '0px'
          : '300px'
        : isPureQueryNoMaterial
          ? '380px'
          : '340px',
    '--swa-chat-max':
      perspective === 'process'
        ? chatCollapsedInProcess
          ? '0px'
          : '460px'
        : isPureQueryNoMaterial
          ? '760px'
          : '560px',
  } as React.CSSProperties;

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-[#F7F7F5]">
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

      {/* Persistent Shared Task Context & Explicit Perspective Flip Bar */}
      <div className="bg-white border-b border-[#E5E5E3] px-4 py-2.5 flex items-center justify-between gap-2.5 flex-wrap shrink-0">
        {/* Left: Existing Context Only (Never fabricates enterprise or case!) */}
        <div className="flex items-center gap-2 text-[12.5px] min-w-0 flex-wrap">
          <span
            className={`px-2 py-0.5 rounded font-medium ${
              (activeTask?.context.kind || entryKind) === 'query'
                ? 'bg-[#F3F3F1] text-[#18181B]'
                : 'bg-[#FFF4F0] text-[#DF5A2B]'
            }`}
          >
            {(activeTask?.context.kind || entryKind) === 'query' ? '只读查询' : '核查任务'}
          </span>

          {activeTask ? (
            <>
              <span className="font-semibold text-[#18181B] truncate max-w-[200px]">
                {activeTask.name}
              </span>
              <span className="font-mono text-[11.5px] text-[#71717A] tabular-nums">
                rev {activeTask.rev}
              </span>
            </>
          ) : (
            <span className="text-[#71717A]">未选定任务（直接提问即可自动建立只读查询）</span>
          )}

          {hasAnyBoundContext && ctx && (
            <div className="flex items-center gap-1.5 text-[11.5px] text-[#52525B] flex-wrap">
              {ctx.enterprise_id && (
                <span className="px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3]">
                  企业：{ctx.enterprise_id}
                </span>
              )}
              {ctx.case_id && (
                <span className="px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3] font-mono">
                  单据：{ctx.case_id}
                </span>
              )}
              {ctx.item_id && (
                <span className="px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3] font-mono">
                  分项：{ctx.item_id}
                </span>
              )}
              {ctx.condition_version && (
                <span className="px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E5E5E3] font-mono">
                  工况 {ctx.condition_version}
                </span>
              )}
            </div>
          )}

          {connection.phase === 'offline' && (
            <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11.5px] font-medium inline-flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> 服务未连接
            </span>
          )}
        </div>

        {/* Right: New Task + Explicit "流程为主 / 助手为主" Flip Control */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() =>
              void createNewTask({
                name: entryKind === 'query' ? '新法规查询' : '新隐患核查任务',
                context: boundContext || {
                  kind: entryKind,
                  enterprise_id: null,
                  case_id: null,
                  item_id: null,
                  condition_version: null,
                },
              })
            }
            className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#DF5A2B]" />
            {entryKind === 'query' ? '新建查询' : '新建核查任务'}
          </button>

          {activeTask && (
            <button
              type="button"
              onClick={() => void refreshActiveTask(true)}
              className="h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#71717A] hover:text-[#18181B] cursor-pointer"
              title="从服务端同步当前任务最新状态"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Desktop Perspective Toggle (Explicitly labeled 流程为主 / 助手为主!) */}
          <div
            role="group"
            aria-label="双视角切换"
            className="hidden lg:inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-0.5"
          >
            <button
              type="button"
              data-testid="perspective-process"
              onClick={() => {
                setPerspective('process');
                setChatCollapsedInProcess(false);
              }}
              className={`px-3 py-1 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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
              onClick={() => {
                setPerspective('assistant');
                setChatCollapsedInProcess(false);
              }}
              className={`px-3 py-1 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                perspective === 'assistant'
                  ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              助手为主
            </button>
          </div>

          {/* Narrow Screen Pane Switcher (390x844 / <1024px — switches via CSS visibility without unmounting!) */}
          <div className="inline-flex lg:hidden items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-0.5">
            <button
              type="button"
              onClick={() => setNarrowActivePane('chat')}
              className={`px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                narrowActivePane === 'chat'
                  ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                  : 'text-[#52525B]'
              }`}
            >
              助手对话
            </button>
            <button
              type="button"
              onClick={() => setNarrowActivePane('material')}
              className={`px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                narrowActivePane === 'material'
                  ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                  : 'text-[#52525B]'
              }`}
            >
              业务与原文
            </button>
          </div>

          {perspective === 'process' && chatCollapsedInProcess && (
            <button
              type="button"
              onClick={() => setChatCollapsedInProcess(false)}
              className="hidden lg:inline-flex h-8 px-2.5 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] text-[12.5px] font-medium items-center gap-1 cursor-pointer"
            >
              <PanelRightOpen className="w-3.5 h-3.5" /> 展开助手
            </button>
          )}
        </div>
      </div>

      {/*
        SINGLE-INSTANCE FLEX BODY:
        - Material pane & Conversation pane stay at FIXED React positions (`key="material"` / `key="chat"`).
        - Perspective flip ONLY toggles CSS `order-1` <-> `order-2` and width, guaranteeing ZERO unmount,
          ZERO lost input/scroll/selection, and ZERO duplicate requests!
      */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Pane A: Business / Evidence / Draft / Attachments / Exports */}
        <section
          key="swa-material-pane"
          className={`flex-1 min-w-0 min-h-0 flex-col overflow-hidden ${
            perspective === 'process' ? 'lg:order-1' : 'lg:order-3'
          } ${narrowActivePane === 'material' ? 'flex' : 'hidden lg:flex'}`}
        >
          <SwaMaterialPanel
            activeTab={materialTab}
            onTabChange={setMaterialTab}
            entryKind={entryKind}
            onBackfillToLocalDraft={onBackfillToLocalDraft}
            emptyStateSlot={emptyStateSlot}
          />
        </section>

        {/* Desktop Drag Resize Handle (Process-First mode when chat is expanded) */}
        {perspective === 'process' && !chatCollapsedInProcess && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="拖动调整助手列宽度"
            onMouseDown={() => setResizing(true)}
            className="hidden lg:block lg:order-2 w-1 cursor-col-resize bg-[#E5E5E3] hover:bg-[#DF5A2B]/60 transition-colors shrink-0"
          />
        )}

        {/* Pane B: SINGLE Shared SWA-4.1 Conversation Column */}
        <section
          key="swa-conversation-pane"
          style={desktopChatVars}
          className={`min-h-0 flex-col overflow-hidden shrink-0 w-full lg:w-[var(--swa-chat-w)] lg:min-w-[var(--swa-chat-min)] lg:max-w-[var(--swa-chat-max)] ${
            perspective === 'process'
              ? chatCollapsedInProcess
                ? 'lg:order-3 lg:hidden'
                : 'lg:order-3 lg:border-l lg:border-[#E5E5E3]'
              : 'lg:order-1 lg:border-r lg:border-[#E5E5E3]'
          } ${narrowActivePane === 'chat' ? 'flex' : 'hidden lg:flex'}`}
        >
          <SwaConversationPane
            entryKind={entryKind}
            pendingContext={boundContext}
            onInspectRef={() => {
              setMaterialTab('evidence');
              setNarrowActivePane('material');
            }}
            onFocusDraftSection={() => {
              setMaterialTab('draft');
              setNarrowActivePane('material');
            }}
            onTransferToInspection={(msg) => void handleExplicitTransferFromQuery(msg)}
            onCollapseInProcess={() => setChatCollapsedInProcess(true)}
          />
        </section>
      </div>
    </div>
  );
};
