import React from 'react';
import {
  BookOpen,
  ClipboardList,
  Compass,
  Database,
  FilePlus2,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { PcRoute } from '../types';
import { QueryWorkspace } from '../components/QueryWorkspace';
import { IndustryCatalogExplorer } from '../components/IndustryCatalogExplorer';
import { IntakeDraftPanel } from '../components/IntakeDraftPanel';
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
  } = useApp();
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
                  直接提问与动态补参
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
                  按行业、专业与场景浏览（7大行业）
                </button>
              </div>
              <span className="text-[13px] text-[#71717A]">
                查询阶段不自动生成隐患或整改单，可按需带入核查工作台
              </span>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#F7F7F5]">
              {queryViewMode === 'ask' ? (
                <QueryWorkspace />
              ) : (
                <div className="max-w-[1260px] mx-auto px-6 py-6">
                  <IndustryCatalogExplorer />
                </div>
              )}
            </div>
          </div>
        );
      case 'intake':
        return (
          <div className="h-full overflow-y-auto bg-[#F7F7F5]">
            <IntakeDraftPanel />
          </div>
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
        onClick={() => setPcRoute(key)}
        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[15px] font-medium transition-colors cursor-pointer ${
          active
            ? 'bg-[#EAEAE6] text-[#18181B]'
            : 'text-[#52525B] hover:bg-[#EFEFED] hover:text-[#18181B]'
        }`}
      >
        <span className="inline-flex items-center gap-2.5">
          <Icon className={`w-4.5 h-4.5 ${active ? 'text-[#DF5A2B]' : 'text-[#71717A]'}`} />
          {label}
        </span>
        {badge !== undefined && badge > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-[#DF5A2B] text-white text-[12px] font-semibold tabular-nums">
            {badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex h-[calc(100vh-56px)] w-full overflow-hidden bg-white">
      <aside className="w-[240px] shrink-0 bg-[#F7F7F5] border-r border-[#E5E5E3] flex flex-col">
        <div className="p-5 border-b border-[#E5E5E3] space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[17px] font-semibold text-[#18181B] leading-none">安巡智查</div>
              <div className="text-[13px] text-[#71717A] mt-1">查询与专业核查工作台</div>
            </div>
          </div>
          <div className="text-[13px] text-[#52525B] pt-1">
            当前模式：{subjectMode === 'enterprise_internal' ? '企业内部巡查' : '监管检查（演示）'}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
          <div className="space-y-1">
            <div className="px-3.5 text-[12.5px] font-semibold text-[#71717A] tracking-wide">
              法规与排查咨询
            </div>
            {navBtn('query', '法规与隐患查询', Search)}
          </div>

          <div className="space-y-1">
            <div className="px-3.5 text-[12.5px] font-semibold text-[#71717A] tracking-wide">
              隐患登记与核查
            </div>
            {navBtn('intake', '隐患登记', FilePlus2, activeDraft ? 1 : 0)}
            {navBtn('workbench', '核查工作台', SlidersHorizontal, metrics.pendingVerificationItems)}
            {navBtn('ledger', '治理台账', ClipboardList, metrics.confirmedHazardItems)}
          </div>

          <div className="space-y-1">
            <div className="px-3.5 text-[12.5px] font-semibold text-[#71717A] tracking-wide">
              资料与依据
            </div>
            {navBtn('enterprise', '企业档案', Database)}
            {navBtn('knowledge', '专业知识库', BookOpen)}
          </div>
        </nav>

        <div className="p-4 border-t border-[#E5E5E3] space-y-1.5 text-[13px] text-[#71717A]">
          <div className="rounded-xl border border-[#E5E5E3] bg-white px-3 py-2.5 space-y-1">
            <div className="font-medium text-[#18181B]">本地演示版</div>
            <div className="leading-relaxed">数据暂存于当前浏览器，手机与电脑视图即时联动。</div>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 overflow-hidden">{renderContent()}</div>
    </div>
  );
};
