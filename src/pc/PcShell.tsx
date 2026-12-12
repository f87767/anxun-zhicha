import React from 'react';
import {
  BookOpen,
  ClipboardList,
  Database,
  FilePlus2,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { PcRoute } from '../types';
import { QueryWorkspace } from '../components/QueryWorkspace';
import { IntakeDraftPanel } from '../components/IntakeDraftPanel';
import { PcLedgerScreen, PcWorkbenchScreen } from './PcLedgerAndWorkbench';
import { PcEnterpriseScreen, PcKnowledgeScreen } from './PcEnterpriseAndKnowledge';
import { computeBusinessMetrics, DEMO_TODAY } from '../services/metricsEngine';

export const PcShell: React.FC = () => {
  const { pcRoute, setPcRoute, cases, activeDraft, subjectMode } = useApp();
  const metrics = computeBusinessMetrics(cases, '全部', DEMO_TODAY);

  const renderContent = () => {
    switch (pcRoute) {
      case 'query':
        return (
          <div className="h-full overflow-y-auto bg-[#F7F7F5]">
            <QueryWorkspace />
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
        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
          active
            ? 'bg-[#EAEAE6] text-[#18181B]'
            : 'text-[#71717A] hover:bg-[#EFEFED] hover:text-[#18181B]'
        }`}
      >
        <span className="inline-flex items-center gap-2.5">
          <Icon className={`w-4 h-4 ${active ? 'text-[#DF5A2B]' : 'text-[#71717A]'}`} />
          {label}
        </span>
        {badge !== undefined && badge > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#DF5A2B] text-white text-[10.5px] font-semibold tabular-nums">
            {badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex h-[calc(100vh-48px)] w-full overflow-hidden bg-white">
      <aside className="w-[236px] shrink-0 bg-[#F7F7F5] border-r border-[#E5E5E3] flex flex-col">
        <div className="p-4 border-b border-[#E5E5E3] space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[15px] font-semibold text-[#18181B] leading-none">矿安智查</div>
              <div className="text-[10.5px] text-[#71717A] mt-0.5">PC 端查询与专业核查工作台</div>
            </div>
          </div>
          <div className="text-[11px] text-[#71717A] pt-1">
            当前主体：{subjectMode === 'enterprise_internal' ? '企业内部巡查复核' : '监管检查演示'}
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-4 overflow-y-auto">
          <div className="space-y-1">
            <div className="px-3 text-[10.5px] font-semibold text-[#A1A1AA] uppercase tracking-wider">
              业务 A · 独立查询
            </div>
            {navBtn('query', '隐患与法规查询', Search)}
          </div>

          <div className="space-y-1">
            <div className="px-3 text-[10.5px] font-semibold text-[#A1A1AA] uppercase tracking-wider">
              业务 B · 录入与核查
            </div>
            {navBtn('intake', '隐患录入草稿', FilePlus2, activeDraft ? 1 : 0)}
            {navBtn('workbench', '核查工作台', SlidersHorizontal, metrics.pendingVerificationItems)}
            {navBtn('ledger', '治理台账与统计', ClipboardList, metrics.confirmedHazardItems)}
          </div>

          <div className="space-y-1">
            <div className="px-3 text-[10.5px] font-semibold text-[#A1A1AA] uppercase tracking-wider">
              共享数据与依据
            </div>
            {navBtn('enterprise', '企业档案（按需）', Database)}
            {navBtn('knowledge', '专业知识库', BookOpen)}
          </div>
        </nav>

        <div className="p-3.5 border-t border-[#E5E5E3] space-y-1.5 text-[11px] text-[#71717A]">
          <div className="rounded-lg border border-[#E5E5E3] bg-white px-2.5 py-2 space-y-0.5">
            <div className="font-medium text-[#18181B]">同浏览器演示状态共享</div>
            <div>手机与电脑视图读取同一份本地演示状态，非真实跨设备联网同步。</div>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 overflow-hidden">{renderContent()}</div>
    </div>
  );
};
