import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Database,
  FilePlus2,
  HelpCircle,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Context } from '../../types/swaProtocol';
import { useSwa } from '../../store/SwaContext';
import { SwaWorkspaceShell } from './SwaWorkspaceShell';
import { describeSwaRuntime } from '../../utils/runtimeEnv';

type PrimaryEntry = 'query' | 'inspection';

const DEFAULT_RECENT_LIMIT = 6;

interface Props {
  /** Optional fixture-only callback to switch to V3 legacy regression shell or backfill into V3 draft */
  onOpenV3Regression?: () => void;
  onBackfillToV3Draft?: () => void;
  /** Optional custom height class when wrapped under fixture top bar */
  heightClass?: string;
}

function readEntryFromUrl(): PrimaryEntry {
  try {
    const p = new URLSearchParams(window.location.search).get('entry');
    return p === 'inspection' ? 'inspection' : 'query';
  } catch {
    return 'query';
  }
}

function writeEntryToUrl(entry: PrimaryEntry): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('entry', entry);
    window.history.replaceState(null, '', url.toString());
  } catch {
    /* ignore */
  }
}

function formatShortTime(iso: string): string {
  if (!iso) return '';
  const normalized = iso.replace('T', ' ');
  return normalized.length >= 16 ? normalized.slice(5, 16) : normalized;
}

/**
 * 安巡智查 SWA-4.1 Product Shell (R4 Layout Redesign).
 * - Preserves warm-alabaster (#F7F7F5) / crisp-white (#FFFFFF) / hairline (#E5E5E3) / burnt-orange (#DF5A2B) visual system.
 * - Left sidebar (~232px, collapsible) holds brand + 2 entries ("隐患与法规查询" / "隐患录入与核查") +
 *   searchable "最近使用" (default 6 visible, expand/collapse all) + bottom-left collapsible "资料与连接" details.
 * - Unified "新建查询" across desktop sidebar, collapsed sidebar, and mobile top bar returns to local blank
 *   editing state WITHOUT pre-creating an empty server task via POST /new!
 * - All task/entry switches pass through shared unsaved-draft navigation guard.
 */
export const SwaAppShell: React.FC<Props> = ({
  onOpenV3Regression,
  onBackfillToV3Draft,
  heightClass = 'h-screen',
}) => {
  const {
    isLiveBuild,
    devProxyTarget,
    connection,
    creatingTask,
    switchingToTaskId,
    refreshCapabilitiesAndState,
    tasks,
    activeTask,
    library,
    localDisplaySummaryByTask,
    selectTask,
    startBlankQuery,
    createNewTask,
    requestGuardedAction,
    setPerspective,
  } = useSwa();

  const [entry, setEntry] = useState<PrimaryEntry>(() => readEntryFromUrl());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [recentSearch, setRecentSearch] = useState('');
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [connectionDrawerOpen, setConnectionDrawerOpen] = useState(false);
  const [creatingCardTitle, setCreatingCardTitle] = useState<string | null>(null);

  // Sync entry with active task kind when loading a deep link or clicking a historical task
  useEffect(() => {
    if (!activeTask) return;
    if (activeTask.context.kind !== entry) {
      setEntry(activeTask.context.kind);
      writeEntryToUrl(activeTask.context.kind);
    }
  }, [activeTask?.id, activeTask?.context.kind]);

  const handleSelectEntry = (next: PrimaryEntry) => {
    if (next === entry && (!activeTask || activeTask.context.kind === next)) {
      setMobileMenuOpen(false);
      return;
    }
    const label = next === 'query' ? '切换到隐患与法规查询' : '切换到隐患录入与核查';
    requestGuardedAction(label, () => {
      setEntry(next);
      writeEntryToUrl(next);
      setMobileMenuOpen(false);
      if (activeTask && activeTask.context.kind !== next) {
        void selectTask(null);
      }
    });
  };

  const handleUnifiedNewAction = () => {
    if (entry === 'query') {
      requestGuardedAction('新建查询', () => {
        setEntry('query');
        writeEntryToUrl('query');
        setMobileMenuOpen(false);
        startBlankQuery();
      });
    } else {
      requestGuardedAction('新建核查任务', () => {
        setEntry('inspection');
        writeEntryToUrl('inspection');
        setMobileMenuOpen(false);
        void selectTask(null);
      });
    }
  };

  const handleSelectRecentTask = (taskId: string) => {
    // Always forward to selectTask (even if activeTask?.id === taskId!) so clicking back to B
    // while an in-flight slow request for A is pending immediately supersedes A (10-late)!
    requestGuardedAction('切换任务', () => {
      setMobileMenuOpen(false);
      void selectTask(taskId);
    });
  };

  const handleQuickStartInspection = (modeLabel: string, presetHint?: string) => {
    // Issue 06 FIX: Prevent duplicate clicks while POST /new is in-flight!
    if (creatingTask || switchingToTaskId) return;
    requestGuardedAction(`新建「${modeLabel}」`, async () => {
      setCreatingCardTitle(modeLabel);
      try {
        const ctx: Context = {
          kind: 'inspection',
          enterprise_id: null,
          case_id: null,
          item_id: null,
          condition_version: null,
        };
        // Issue 07 FIX: NEVER inject fabricated field descriptions into formal/live user input!
        const safeInitialText = !isLiveBuild && presetHint ? presetHint : '';
        const created = await createNewTask({
          name: modeLabel,
          context: ctx,
          initialComposerText: safeInitialText,
        });
        if (created) {
          setEntry('inspection');
          writeEntryToUrl('inspection');
          setPerspective('process');
        }
      } finally {
        setCreatingCardTitle(null);
      }
    });
  };

  const filteredTasks = useMemo(() => {
    const q = recentSearch.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter((t) => {
      const summary = localDisplaySummaryByTask[t.id] || '';
      return t.name.toLowerCase().includes(q) || summary.toLowerCase().includes(q);
    });
  }, [tasks, recentSearch, localDisplaySummaryByTask]);

  const visibleTasks =
    showAllRecent || recentSearch.trim().length > 0
      ? filteredTasks
      : filteredTasks.slice(0, DEFAULT_RECENT_LIMIT);

  const caps = connection.capabilities;
  const runtimeOrigin =
    typeof window !== 'undefined' && window.location ? window.location.origin : '';
  const runtimeEnv = describeSwaRuntime({
    isLiveBuild,
    devProxyTarget,
    connectionPhase: connection.phase,
    capabilitiesMode: caps?.mode ?? null,
    currentOrigin: runtimeOrigin,
  });
  const runtimeDotCls =
    runtimeEnv.tone === 'success'
      ? 'bg-[#16A34A]'
      : runtimeEnv.tone === 'accent'
        ? 'bg-[#DF5A2B]'
        : runtimeEnv.tone === 'warning'
          ? 'bg-[#D97706]'
          : 'bg-[#B91C1C]';
  const runtimeBadgeCls =
    runtimeEnv.tone === 'success'
      ? 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]'
      : runtimeEnv.tone === 'accent'
        ? 'bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]'
        : runtimeEnv.tone === 'warning'
          ? 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]'
          : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';

  const renderSidebarBody = (collapsed: boolean) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Brand Header */}
      <div className="p-3.5 border-b border-[#E5E5E3] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[16px] font-semibold text-[#18181B] leading-none">
                  安巡智查
                </div>
                <div className="text-[12px] text-[#71717A] mt-1 truncate">
                  安全法规与核查助手
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={collapsed ? '展开侧栏' : '折叠侧栏'}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#71717A] hover:bg-[#EAEAE6] hover:text-[#18181B] cursor-pointer shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#71717A] hover:bg-[#EAEAE6] cursor-pointer shrink-0"
            aria-label="关闭侧栏"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary Two Product Entries */}
      <div className="p-2.5 space-y-1 border-b border-[#E5E5E3] shrink-0">
        <button
          type="button"
          data-testid="nav-entry-query"
          onClick={() => handleSelectEntry('query')}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3'
          } py-2.5 rounded-xl text-[14.5px] font-medium transition-colors cursor-pointer ${
            entry === 'query'
              ? 'bg-[#EAEAE6] text-[#18181B]'
              : 'text-[#52525B] hover:bg-[#EFEFED] hover:text-[#18181B]'
          }`}
          title="隐患与法规查询"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Search
              className={`w-4 h-4 shrink-0 ${
                entry === 'query' ? 'text-[#DF5A2B]' : 'text-[#71717A]'
              }`}
            />
            {!collapsed && <span className="truncate">隐患与法规查询</span>}
          </span>
        </button>

        <button
          type="button"
          data-testid="nav-entry-inspection"
          onClick={() => handleSelectEntry('inspection')}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3'
          } py-2.5 rounded-xl text-[14.5px] font-medium transition-colors cursor-pointer ${
            entry === 'inspection'
              ? 'bg-[#EAEAE6] text-[#18181B]'
              : 'text-[#52525B] hover:bg-[#EFEFED] hover:text-[#18181B]'
          }`}
          title="隐患录入与核查"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <FilePlus2
              className={`w-4 h-4 shrink-0 ${
                entry === 'inspection' ? 'text-[#DF5A2B]' : 'text-[#71717A]'
              }`}
            />
            {!collapsed && <span className="truncate">隐患录入与核查</span>}
          </span>
        </button>
      </div>

      {/* Recent Tasks List ("最近使用", default 6 visible + search + expand/collapse) */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 space-y-2">
        {!collapsed ? (
          <>
            <div className="px-1.5 flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[#71717A] inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                最近使用
              </span>
              <button
                type="button"
                data-testid="sidebar-new-query-btn"
                onClick={handleUnifiedNewAction}
                className="text-[12.5px] font-medium text-[#DF5A2B] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {entry === 'query' ? '新建查询' : '新建核查'}
              </button>
            </div>

            {tasks.length > 0 && (
              <div className="relative px-0.5">
                <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={recentSearch}
                  onChange={(e) => setRecentSearch(e.target.value)}
                  placeholder="搜索已有题名…"
                  aria-label="搜索最近使用"
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[#E5E5E3] bg-white focus:border-[#18181B] focus:outline-none text-[13px] text-[#18181B] placeholder:text-[#A1A1AA]"
                />
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1">
              {tasks.length === 0 ? (
                <div className="px-2.5 py-4 text-[13px] text-[#A1A1AA] text-center leading-relaxed">
                  暂无记录，直接提问即可开始
                </div>
              ) : visibleTasks.length === 0 ? (
                <div className="px-2.5 py-4 text-[13px] text-[#A1A1AA] text-center">
                  未找到匹配的记录
                </div>
              ) : (
                <>
                  {visibleTasks.map((t) => {
                    const selected = activeTask?.id === t.id;
                    const localSummary = localDisplaySummaryByTask[t.id];
                    return (
                      <button
                        key={t.id}
                        type="button"
                        data-testid={`recent-task-${t.id}`}
                        onClick={() => handleSelectRecentTask(t.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-xl border transition-colors cursor-pointer space-y-0.5 ${
                          selected
                            ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#18181B]'
                            : 'border-transparent hover:bg-[#EFEFED] text-[#52525B]'
                        }`}
                      >
                        <div className="text-[13.5px] font-medium truncate text-[#18181B]">
                          {t.name}
                        </div>
                        {localSummary && localSummary !== t.name && (
                          <div className="text-[12px] text-[#71717A] truncate">
                            {localSummary}
                          </div>
                        )}
                        <div className="text-[11.5px] text-[#A1A1AA] tabular-nums truncate">
                          {formatShortTime(t.updated)}
                        </div>
                      </button>
                    );
                  })}

                  {!recentSearch.trim() && filteredTasks.length > DEFAULT_RECENT_LIMIT && (
                    <button
                      type="button"
                      data-testid="toggle-all-recent-btn"
                      onClick={() => setShowAllRecent((v) => !v)}
                      className="w-full py-1.5 px-2.5 rounded-lg text-[12.5px] text-[#71717A] hover:text-[#18181B] hover:bg-[#EFEFED] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {showAllRecent ? (
                        <>
                          收起列表 <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          展开全部（{filteredTasks.length}） <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 pt-1">
            <button
              type="button"
              data-testid="collapsed-new-query-btn"
              title={entry === 'query' ? '新建查询' : '新建核查'}
              onClick={handleUnifiedNewAction}
              className="w-9 h-9 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[#DF5A2B] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom-Left Collapsible "资料与连接" Details (Houses runtime mode, library counts, protocol & real capability flags!) */}
      {!collapsed && (
        <div className="p-2.5 border-t border-[#E5E5E3] space-y-2 shrink-0 text-[12.5px]">
          <div className="rounded-xl border border-[#E5E5E3] bg-white overflow-hidden">
            <button
              type="button"
              data-testid="sidebar-connection-toggle"
              onClick={() => setConnectionDrawerOpen((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#FAFAFA] cursor-pointer"
            >
              <span className="font-medium text-[#18181B] inline-flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${runtimeDotCls}`} />
                <span className="truncate">资料与连接</span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span
                  data-testid="runtime-env-badge"
                  data-runtime-kind={runtimeEnv.kind}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium leading-none ${runtimeBadgeCls}`}
                >
                  {runtimeEnv.shortBadge}
                </span>
                {connectionDrawerOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                )}
              </span>
            </button>

            {connectionDrawerOpen && (
              <div
                data-testid="sidebar-connection-details"
                className="px-3 pb-3 pt-1.5 border-t border-[#F1F1EE] space-y-2 text-[12px] text-[#52525B]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#71717A]">运行状态</span>
                  <span className="font-medium text-[#18181B] text-right">
                    {runtimeEnv.statusLabel}
                  </span>
                </div>

                <div className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] px-2.5 py-1.5 space-y-1 text-[11.5px] leading-snug">
                  <div className="text-[#3F3F46] break-all">{runtimeEnv.endpointSummary}</div>
                  {runtimeEnv.honestyNote && (
                    <div className="text-[#71717A]">{runtimeEnv.honestyNote}</div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#71717A]">协议版本</span>
                  <span className="font-mono text-[#18181B]">
                    {caps ? `${caps.contract} · ${caps.mode}` : '—'}
                  </span>
                </div>

                {library && (
                  <div className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] px-2.5 py-2 space-y-1">
                    <div className="inline-flex items-center gap-1 font-medium text-[#18181B]">
                      <Database className="w-3.5 h-3.5 text-[#DF5A2B]" />
                      登记 {library.total} 份 · 可检索 {library.readable} 份
                    </div>
                    <div className="text-[11px] text-[#71717A] leading-snug">
                      含多版本及附件副本，实际效力以具体条文和适用期间为准。
                    </div>
                  </div>
                )}

                {caps && (
                  <div className="flex items-center gap-1.5 flex-wrap text-[11.5px]">
                    <span className="px-1.5 py-0.5 rounded bg-[#F3F3F1]">
                      附件 {caps.features.attachments ? '开' : '关'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#F3F3F1]">
                      底稿 {caps.features.draft ? '开' : '关'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#F3F3F1]">
                      Word {caps.features.word ? '开' : '关'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#F3F3F1]">
                      识图 {caps.features.images ? '开' : '关'}
                    </span>
                  </div>
                )}

                {connection.phase !== 'ready' && (
                  <button
                    type="button"
                    onClick={() => void refreshCapabilitiesAndState()}
                    className="w-full h-7.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[#18181B] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> 重新检测连接
                  </button>
                )}
              </div>
            )}
          </div>

          {!isLiveBuild && onOpenV3Regression && (
            <button
              type="button"
              onClick={onOpenV3Regression}
              className="w-full py-1.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#52525B] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#DF5A2B]" />
              打开原有 V3 回归入口
            </button>
          )}
        </div>
      )}
    </div>
  );

  // Inspection Start Screen (3 real start cards + Continue Existing Tasks list)
  const inspectionEmptySlot = (
    <div className="max-w-[880px] mx-auto space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-[24px] font-semibold text-[#18181B] tracking-tight">
          隐患录入与核查
        </h1>
        <p className="text-[14.5px] text-[#52525B]">
          选择一种业务起点新建核查任务，或直接继续下方已有记录。底稿改动与导出均按本轮明确授权执行。
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: '已知隐患登记',
            desc: '适用于现场已查明事实，直接登记位置、依据并确认底稿。',
            icon: CheckCircle2,
            preset: '',
          },
          {
            title: '疑似问题待核',
            desc: '适用于线索尚不完整，先记现象与材料，由助手梳理待核条件。',
            icon: HelpCircle,
            preset: '',
          },
          {
            title: '资料协同排查',
            desc: '适用于结合制度、台账或分工材料，逐项核对依据与责任分工。',
            icon: Sparkles,
            preset: '',
          },
        ].map((card) => {
          const Icon = card.icon;
          const isThisCreating = creatingTask && creatingCardTitle === card.title;
          return (
            <button
              key={card.title}
              type="button"
              data-testid={`inspection-start-${card.title}`}
              disabled={creatingTask || Boolean(switchingToTaskId)}
              onClick={() => handleQuickStartInspection(card.title, card.preset)}
              className="text-left bg-white border border-[#E5E5E3] hover:border-[#DF5A2B] disabled:opacity-60 disabled:cursor-not-allowed rounded-2xl p-5 space-y-3 transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFF4F0] text-[#DF5A2B] flex items-center justify-center">
                  {isThisCreating ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Icon className="w-5 h-5" />
                  )}
                </div>
                <div className="text-[16px] font-semibold text-[#18181B]">{card.title}</div>
                <p className="text-[13.5px] text-[#52525B] leading-relaxed">{card.desc}</p>
              </div>
              <div className="text-[13.5px] font-medium text-[#DF5A2B] pt-1">
                {isThisCreating ? '正在创建核查任务…' : '开始此项核查 →'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Continue Existing Tasks directly from Inspection Start Screen */}
      {tasks.length > 0 && (
        <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#18181B]">继续已有记录</h2>
            <span className="text-[12.5px] text-[#71717A]">点击直接恢复任务状态与底稿</span>
          </div>
          <div className="divide-y divide-[#EFEFED]">
            {tasks.slice(0, 5).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectRecentTask(t.id)}
                className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-[#FAFAFA] flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[14.5px] font-medium text-[#18181B] truncate">{t.name}</div>
                  {localDisplaySummaryByTask[t.id] &&
                    localDisplaySummaryByTask[t.id] !== t.name && (
                      <div className="text-[12.5px] text-[#71717A] truncate">
                        {localDisplaySummaryByTask[t.id]}
                      </div>
                    )}
                </div>
                <span className="text-[12.5px] text-[#A1A1AA] tabular-nums shrink-0">
                  {formatShortTime(t.updated)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!isLiveBuild && onOpenV3Regression && (
        <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-white px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-[13px] text-[#52525B]">
          <span>
            如需走查原有行业目录、蝴蝶图或企业隐患地图演练入口，可切至 V3 演练回归视图。
          </span>
          <button
            type="button"
            onClick={onOpenV3Regression}
            className="text-[#DF5A2B] font-medium hover:underline cursor-pointer shrink-0"
          >
            打开 V3 回归视图 →
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className={`flex ${heightClass} w-full overflow-hidden bg-white text-[#18181B]`}>
      {/* Desktop Collapsible Sidebar (232px) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#F7F7F5] border-r border-[#E5E5E3] transition-all ${
          sidebarCollapsed ? 'w-[64px]' : 'w-[232px]'
        }`}
      >
        {renderSidebarBody(sidebarCollapsed)}
      </aside>

      {/* Narrow Screen Slide-Over Sidebar Drawer (390x844 clean support) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/35"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-[268px] max-w-[82vw] h-full bg-[#F7F7F5] border-r border-[#E5E5E3]"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarBody(false)}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Narrow Screen Top Bar */}
        <div className="lg:hidden h-12 px-3 bg-white border-b border-[#E5E5E3] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-1.5 rounded-lg text-[#18181B] hover:bg-[#EFEFED] cursor-pointer"
            aria-label="打开导航与最近使用"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-1.5 font-semibold text-[15px] text-[#18181B] truncate">
            <span className="w-2 h-2 rounded-full bg-[#DF5A2B] shrink-0" />
            安巡智查 · {entry === 'query' ? '法规查询' : '隐患核查'}
          </div>
          <button
            type="button"
            data-testid="mobile-new-query-btn"
            onClick={handleUnifiedNewAction}
            className="p-1.5 rounded-lg text-[#DF5A2B] hover:bg-[#FFF4F0] cursor-pointer"
            aria-label={entry === 'query' ? '新建查询' : '新建核查'}
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">
          <SwaWorkspaceShell
            entryKind={entry}
            onBackfillToLocalDraft={onBackfillToV3Draft}
            onSwitchToInspectionRoute={() => {
              setEntry('inspection');
              writeEntryToUrl('inspection');
            }}
            emptyStateSlot={entry === 'inspection' ? inspectionEmptySlot : undefined}
          />
        </div>
      </div>
    </div>
  );
};
