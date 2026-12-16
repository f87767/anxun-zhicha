import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  FilePlus2,
  HelpCircle,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Context } from '../../types/swaProtocol';
import { useSwa } from '../../store/SwaContext';
import { SwaWorkspaceShell } from './SwaWorkspaceShell';

type PrimaryEntry = 'query' | 'inspection';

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

/**
 * 安巡智查 V3 Product Shell adapted for SWA-4.1.
 * - Retains exact V3 warm-alabaster (#F7F7F5) / crisp-white (#FFFFFF) / hairline (#E5E5E3) / burnt-orange (#DF5A2B) design system.
 * - Left sidebar holds the 2 primary entries ("隐患与法规查询" / "隐患录入与核查") + recoverable server task list (`tasks`).
 * - Live build strictly omits all demo enterprises, fake counts, PC/mobile mock switches, and unintegrated fake panels!
 * - Fully responsive across 1440x900, 1366x768, and 390x844 (collapsible drawer on narrow screens, zero horizontal scroll).
 */
export const SwaAppShell: React.FC<Props> = ({
  onOpenV3Regression,
  onBackfillToV3Draft,
  heightClass = 'h-screen',
}) => {
  const {
    isLiveBuild,
    connection,
    tasks,
    activeTask,
    selectTask,
    createNewTask,
    setPerspective,
    setComposerText,
  } = useSwa();

  const [entry, setEntry] = useState<PrimaryEntry>(() => readEntryFromUrl());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Sync entry with active task kind when user clicks a historical task from the sidebar
  useEffect(() => {
    if (!activeTask) return;
    if (activeTask.context.kind !== entry) {
      setEntry(activeTask.context.kind);
      writeEntryToUrl(activeTask.context.kind);
    }
  }, [activeTask?.id, activeTask?.context.kind]);

  const handleSelectEntry = (next: PrimaryEntry) => {
    setEntry(next);
    writeEntryToUrl(next);
    setMobileMenuOpen(false);
    // If current task is of the other kind, deselect so user starts clean without mixing query/inspection
    if (activeTask && activeTask.context.kind !== next) {
      void selectTask(null);
    }
  };

  const handleQuickStartInspection = async (modeLabel: string, presetHint?: string) => {
    const ctx: Context = {
      kind: 'inspection',
      enterprise_id: null,
      case_id: null,
      item_id: null,
      condition_version: null,
    };
    await createNewTask({ name: modeLabel, context: ctx });
    setEntry('inspection');
    writeEntryToUrl('inspection');
    if (presetHint) setComposerText(presetHint);
    setPerspective('process');
  };

  const caps = connection.capabilities;

  const renderSidebarBody = (collapsed: boolean) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Brand Header */}
      <div className="p-3.5 border-b border-[#E5E5E3] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[15.5px] font-semibold text-[#18181B] leading-none">
                  安巡智查
                </div>
                <div className="text-[11.5px] text-[#71717A] mt-1 truncate">
                  本地安全工作助手
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={collapsed ? '展开左侧导航' : '折叠左侧导航'}
            className="hidden lg:inline-flex p-1 rounded-lg text-[#71717A] hover:bg-[#EAEAE6] hover:text-[#18181B] cursor-pointer shrink-0"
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
            className="lg:hidden p-1 rounded-lg text-[#71717A] hover:bg-[#EAEAE6] cursor-pointer shrink-0"
            aria-label="关闭侧栏"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary Product Entries */}
      <div className="p-2.5 space-y-1 border-b border-[#E5E5E3] shrink-0">
        {!collapsed && (
          <div className="px-2.5 pb-1 text-[11.5px] font-semibold text-[#71717A]">主业务入口</div>
        )}
        <button
          type="button"
          onClick={() => handleSelectEntry('query')}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3'
          } py-2.5 rounded-xl text-[14px] font-medium transition-colors cursor-pointer ${
            entry === 'query'
              ? 'bg-[#EAEAE6] text-[#18181B]'
              : 'text-[#52525B] hover:bg-[#EFEFED] hover:text-[#18181B]'
          }`}
          title="隐患与法规查询（只读）"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Search
              className={`w-4 h-4 shrink-0 ${entry === 'query' ? 'text-[#DF5A2B]' : 'text-[#71717A]'}`}
            />
            {!collapsed && <span className="truncate">隐患与法规查询</span>}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectEntry('inspection')}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3'
          } py-2.5 rounded-xl text-[14px] font-medium transition-colors cursor-pointer ${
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

      {/* Recoverable Server Tasks List */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 space-y-2">
        {!collapsed ? (
          <>
            <div className="px-2 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold text-[#71717A] inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                可恢复任务（{tasks.length}）
              </span>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void createNewTask({
                    name: entry === 'query' ? '新法规查询' : '新核查任务',
                    context: {
                      kind: entry,
                      enterprise_id: null,
                      case_id: null,
                      item_id: null,
                      condition_version: null,
                    },
                  });
                }}
                className="text-[11.5px] text-[#DF5A2B] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> 新建
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1">
              {tasks.length === 0 ? (
                <div className="px-2.5 py-4 text-[12px] text-[#A1A1AA] text-center">
                  暂无历史任务，直接发问即可自动建立。
                </div>
              ) : (
                tasks.map((t) => {
                  const selected = activeTask?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void selectTask(t.id);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-xl border transition-colors cursor-pointer space-y-0.5 ${
                        selected
                          ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#18181B]'
                          : 'border-transparent hover:bg-[#EFEFED] text-[#52525B]'
                      }`}
                    >
                      <div className="text-[13px] font-medium truncate text-[#18181B]">
                        {t.name}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] tabular-nums truncate">
                        {t.updated.slice(0, 16).replace('T', ' ')}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 pt-1">
            <button
              type="button"
              title="新建任务"
              onClick={() =>
                void createNewTask({
                  name: entry === 'query' ? '新法规查询' : '新核查任务',
                  context: {
                    kind: entry,
                    enterprise_id: null,
                    case_id: null,
                    item_id: null,
                    condition_version: null,
                  },
                })
              }
              className="w-9 h-9 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[#DF5A2B] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Footer: Honest Service Capability Status (+ Developer V3 Regression link in fixture mode only!) */}
      {!collapsed && (
        <div className="p-2.5 border-t border-[#E5E5E3] space-y-2 shrink-0 text-[11.5px]">
          <div className="rounded-xl border border-[#E5E5E3] bg-white px-3 py-2 space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="font-medium text-[#18181B] inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    connection.phase === 'ready'
                      ? 'bg-[#16A34A]'
                      : connection.phase === 'degraded'
                        ? 'bg-[#D97706]'
                        : 'bg-[#B91C1C]'
                  }`}
                />
                {isLiveBuild ? '同源安全助手' : 'SWA-4.1 演练态'}
              </span>
              <span className="font-mono text-[10.5px] text-[#71717A]">
                {caps ? caps.contract : '未连接'}
              </span>
            </div>
            <div className="text-[#71717A] leading-snug">
              {connection.phase === 'ready'
                ? `已就绪 · 附件${caps?.features.attachments ? '开' : '关'} · 草稿${caps?.features.draft ? '开' : '关'} · Word${caps?.features.word ? '开' : '关'}`
                : connection.phase === 'degraded'
                  ? '服务端已连，等待本机模型就绪'
                  : '未连接到 /inspection/api/'}
            </div>
            {caps && !caps.features.images && (
              <div className="text-[11px] text-[#A1A1AA]">视觉识图未接入（不自动识图）</div>
            )}
          </div>

          {!isLiveBuild && onOpenV3Regression && (
            <button
              type="button"
              onClick={onOpenV3Regression}
              className="w-full py-1.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#52525B] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#DF5A2B]" />
              打开原有 V3 业务演示回归
            </button>
          )}
        </div>
      )}
    </div>
  );

  // Entry Cards when activeTask is null on the Inspection route (preserves existing V3 3-start-mode ergonomics!)
  const inspectionEmptySlot = (
    <div className="max-w-[820px] mx-auto space-y-4">
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-1.5">
        <h2 className="text-[18px] font-semibold text-[#18181B]">隐患录入与核查</h2>
        <p className="text-[13.5px] text-[#52525B]">
          选择一种起点新建本机核查任务，或在左侧打开已有任务继续处理。所有底稿修改与 Word 导出均按每轮显式授权执行。
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {[
          {
            title: '已知隐患登记',
            desc: '按已核实结论直接录入现场事实、位置与分工，标记为人工已确认。',
            icon: CheckCircle2,
            preset: '',
          },
          {
            title: '疑似问题待核',
            desc: '先记录现场线索并上传 TXT/DOCX/PDF 材料，由助手梳理缺口与待核项。',
            icon: HelpCircle,
            preset: '这些材料能确认什么，还缺什么？',
          },
          {
            title: '资料协同排查',
            desc: '结合企业制度、现场记录与分工备忘录，分步梳理责任边界与后续动作。',
            icon: Sparkles,
            preset: '请先梳理已上传材料中的事实、缺口与待核事项，不要直接改写底稿。',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => void handleQuickStartInspection(card.title, card.preset)}
              className="text-left bg-white border border-[#E5E5E3] hover:border-[#DF5A2B] rounded-2xl p-4 space-y-2.5 transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-[#FFF4F0] text-[#DF5A2B] flex items-center justify-center">
                <Icon className="w-4.5 h-4.5" />
              </div>
              <div className="text-[15px] font-semibold text-[#18181B]">{card.title}</div>
              <p className="text-[12.5px] text-[#71717A] leading-relaxed">{card.desc}</p>
              <div className="text-[12.5px] font-medium text-[#DF5A2B]">新建核查任务 →</div>
            </button>
          );
        })}
      </div>

      {!isLiveBuild && onOpenV3Regression && (
        <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-white px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-[12.5px] text-[#52525B]">
          <span>
            如需走查原有华盛 2 号车间照片/工位草稿、D-02 共因或恒安 R-101 场景，可切至开发者 V3 回归入口。
          </span>
          <button
            type="button"
            onClick={onOpenV3Regression}
            className="text-[#DF5A2B] font-medium hover:underline cursor-pointer shrink-0"
          >
            进入 V3 回归入口 →
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className={`flex ${heightClass} w-full overflow-hidden bg-white text-[#18181B]`}>
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#F7F7F5] border-r border-[#E5E5E3] transition-all ${
          sidebarCollapsed ? 'w-[64px]' : 'w-[236px]'
        }`}
      >
        {renderSidebarBody(sidebarCollapsed)}
      </aside>

      {/* Narrow Screen Slide-Over Sidebar Drawer (390x844 clean support!) */}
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
            aria-label="打开导航与任务列表"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-1.5 font-semibold text-[15px] text-[#18181B]">
            <span className="w-2 h-2 rounded-full bg-[#DF5A2B]" />
            安巡智查 · {entry === 'query' ? '法规查询' : '隐患核查'}
          </div>
          <button
            type="button"
            onClick={() =>
              void createNewTask({
                name: entry === 'query' ? '新法规查询' : '新核查任务',
                context: {
                  kind: entry,
                  enterprise_id: null,
                  case_id: null,
                  item_id: null,
                  condition_version: null,
                },
              })
            }
            className="p-1.5 rounded-lg text-[#DF5A2B] hover:bg-[#FFF4F0] cursor-pointer"
            aria-label="新建任务"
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
