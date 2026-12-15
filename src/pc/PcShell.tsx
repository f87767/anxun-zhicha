import React, { useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  Compass,
  Database,
  FilePlus2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { PcRoute } from '../types';
import { QueryWorkspace } from '../components/QueryWorkspace';
import { IndustryCatalogExplorer } from '../components/IndustryCatalogExplorer';
import { IntakeDraftPanel } from '../components/IntakeDraftPanel';
import { DualPerspectiveWorkspace } from '../components/DualPerspectiveWorkspace';
import { PcLedgerScreen, PcWorkbenchScreen } from './PcLedgerAndWorkbench';
import { PcEnterpriseScreen, PcKnowledgeScreen } from './PcEnterpriseAndKnowledge';
import { computeBusinessMetrics, DEMO_TODAY } from '../services/metricsEngine';

export const PcShell: React.FC = () => {
  const {
    pcRoute,
    setPcRoute,
    cases,
    activeDraft,
    subjectMode,
    queryViewMode,
    setQueryViewMode,
    runtimeSettings,
  } = useApp();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const metrics = computeBusinessMetrics(cases, '全部', DEMO_TODAY);

  const renderContent = () => {
    switch (pcRoute) {
      case 'query':
        return (
          <div className="flex flex-col h-full overflow-hidden bg-[#F7F7F5]">
            <div className="bg-white border-b border-[#E5E5E3] px-6 py-2.5 flex items-center justify-between gap-3 shrink-0 flex-wrap">
              <div className="inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-1">
                <button
                  type="button"
                  onClick={() => setQueryViewMode('ask')}
                  className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    queryViewMode === 'ask'
                      ? 'bg-white text-[#18181B] border border-[#E5E5E3]'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  <Search className="w-4 h-4 text-[#DF5A2B]" />
                  直接提问与补充条件
                </button>
                <button
                  type="button"
                  onClick={() => setQueryViewMode('catalog')}
                  className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    queryViewMode === 'catalog'
                      ? 'bg-white text-[#18181B] border border-[#E5E5E3]'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  <Compass className="w-4 h-4 text-[#DF5A2B]" />
                  行业与场所专业目录（7类）
                </button>
              </div>
              <span className="text-[12.5px] text-[#71717A]">
                查询与排查咨询不自动建单，支持按需显式转为检查事项
              </span>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#F7F7F5]">
              {queryViewMode === 'ask' ? (
                <QueryWorkspace />
              ) : (
                <div className="max-w-[1280px] mx-auto px-5 py-5">
                  <IndustryCatalogExplorer />
                </div>
              )}
            </div>
          </div>
        );
      case 'intake':
        return (
          <DualPerspectiveWorkspace mode="draft" draft={activeDraft}>
            <IntakeDraftPanel embedded={Boolean(activeDraft)} />
          </DualPerspectiveWorkspace>
        );
      case 'workbench':
        return <PcWorkbenchScreen />;
      case 'ledger':
        return <PcLedgerScreen />;
      case 'enterprise':
        return <PcEnterpriseScreen />;
      case 'knowledge':
        return <PcKnowledgeScreen />;
    }
  };

  const navBtn = (key: PcRoute, label: string, Icon: React.ElementType, badge?: number) => {
    const active = pcRoute === key;
    return (
      <button
        key={key}
        type="button"
        title={label}
        onClick={() => setPcRoute(key)}
        className={`w-full flex items-center ${
          sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
        } py-2.5 rounded-xl text-[14.5px] font-medium transition-colors cursor-pointer ${
          active
            ? 'bg-[#EAEAE6] text-[#18181B]'
            : 'text-[#52525B] hover:bg-[#EFEFED] hover:text-[#18181B]'
        }`}
      >
        <span className="inline-flex items-center gap-2.5">
          <Icon className={`w-4.5 h-4.5 shrink-0 ${active ? 'text-[#DF5A2B]' : 'text-[#71717A]'}`} />
          {!sidebarCollapsed && <span>{label}</span>}
        </span>
        {!sidebarCollapsed && badge !== undefined && badge > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-[#DF5A2B] text-white text-[11.5px] font-semibold tabular-nums">
            {badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex h-[calc(100vh-56px)] w-full overflow-hidden bg-white">
      <aside
        className={`${
          sidebarCollapsed ? 'w-[68px]' : 'w-[228px]'
        } shrink-0 bg-[#F7F7F5] border-r border-[#E5E5E3] flex flex-col transition-all`}
      >
        <div className="p-4 border-b border-[#E5E5E3] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="text-[16px] font-semibold text-[#18181B] leading-none">安巡智查</div>
                  <div className="text-[12px] text-[#71717A] mt-1 truncate">查询与核查工作台</div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? '展开主菜单' : '折叠主菜单'}
              className="p-1 rounded-lg text-[#71717A] hover:bg-[#EAEAE6] hover:text-[#18181B] cursor-pointer shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>
          {!sidebarCollapsed && (
            <div className="text-[12px] text-[#52525B] pt-0.5 truncate">
              主体：{subjectMode === 'enterprise_internal' ? '企业内部巡查' : '监管检查（演示）'}
            </div>
          )}
        </div>

        <nav className="flex-1 p-2.5 space-y-4 overflow-y-auto">
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 text-[12px] font-semibold text-[#71717A] tracking-wide">
                法规与排查咨询
              </div>
            )}
            {navBtn('query', '法规与隐患查询', Search)}
          </div>

          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 text-[12px] font-semibold text-[#71717A] tracking-wide">
                隐患登记与核查
              </div>
            )}
            {navBtn('intake', '隐患登记', FilePlus2, activeDraft ? 1 : 0)}
            {navBtn('workbench', '核查工作台', SlidersHorizontal, metrics.pendingVerificationItems)}
            {navBtn('ledger', '治理台账', ClipboardList, metrics.confirmedHazardItems)}
          </div>

          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 text-[12px] font-semibold text-[#71717A] tracking-wide">
                资料与依据
              </div>
            )}
            {navBtn('enterprise', '企业档案', Database)}
            {navBtn('knowledge', '专业知识库', BookOpen)}
          </div>
        </nav>

        {!sidebarCollapsed && (
          <div className="p-3 border-t border-[#E5E5E3] text-[12px] text-[#71717A]">
            <div className="rounded-xl border border-[#E5E5E3] bg-white px-3 py-2 space-y-0.5">
              <div className="font-medium text-[#18181B]">
                {runtimeSettings.mode === 'live' ? '真实服务模式' : '本地演示版'}
              </div>
              <div className="leading-snug">
                {runtimeSettings.mode === 'live'
                  ? '直连配置的 QwenPaw 与知识服务'
                  : '同浏览器 v3 统一仓持久化，手机与电脑共库演示'}
              </div>
            </div>
          </div>
        )}
      </aside>

      <div className="flex-1 min-w-0 overflow-hidden">{renderContent()}</div>
    </div>
  );
};
