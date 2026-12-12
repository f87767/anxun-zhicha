import React from 'react';
import {
  BookOpen,
  ClipboardList,
  Database,
  MessageSquareText,
  PlusSquare,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { PcRoute } from '../types';
import { PcLedgerScreen } from './PcLedgerScreen';
import { PcNewCheckScreen, PcWorkbenchScreen } from './PcNewAndWorkbench';
import {
  PcEnterpriseScreen,
  PcKnowledgeDetailScreen,
  PcKnowledgeListScreen,
} from './PcEnterpriseAndKnowledge';

export const PcShell: React.FC = () => {
  const { pcRoute, setPcRoute, reports } = useApp();

  const pendingReviewCount = reports.filter(
    (r) => r.status === 'pending_review' || r.status === 'overdue',
  ).length;
  const mobileTodayCount = 14 + reports.filter((r) => r.source === 'mobile').length;

  const navItems: { key: PcRoute; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: 'new_check', label: '新建排查', icon: PlusSquare },
    { key: 'workbench', label: '智能排查工作台', icon: MessageSquareText },
    { key: 'ledger', label: '隐患上报台账', icon: ClipboardList, badge: pendingReviewCount },
    { key: 'enterprise', label: '企业数据工作台', icon: Database },
    { key: 'knowledge', label: '专业知识库', icon: BookOpen },
  ];

  const renderContent = () => {
    switch (pcRoute) {
      case 'new_check':
        return <PcNewCheckScreen />;
      case 'workbench':
        return <PcWorkbenchScreen />;
      case 'ledger':
        return <PcLedgerScreen />;
      case 'enterprise':
        return <PcEnterpriseScreen />;
      case 'knowledge':
        return <PcKnowledgeListScreen />;
      case 'knowledge_detail':
        return <PcKnowledgeDetailScreen />;
    }
  };

  return (
    <div className="flex h-[calc(100vh-48px)] w-full overflow-hidden bg-white">
      {/* Persistent Left Sidebar (232px, Warm Alabaster #F7F7F5) */}
      <aside className="w-[232px] shrink-0 bg-[#F7F7F5] border-r border-[#E5E5E3] flex flex-col">
        <div className="p-4 border-b border-[#E5E5E3] space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[15px] font-semibold text-[#18181B] leading-none">矿安智查</div>
              <div className="text-[10.5px] text-[#71717A] mt-0.5">多行业合规核查工作台</div>
            </div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg border border-[#E5E5E3] bg-white text-[12px] text-[#18181B] flex items-center justify-between">
            <span>全部行业 · 矿山/工贸</span>
            <span className="text-[#A1A1AA]">▾</span>
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              pcRoute === item.key || (item.key === 'knowledge' && pcRoute === 'knowledge_detail');
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setPcRoute(item.key)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EAEAE6] text-[#18181B]'
                    : 'text-[#71717A] hover:bg-[#EFEFED] hover:text-[#18181B]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-[#DF5A2B]' : 'text-[#71717A]'}`} />
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#DF5A2B] text-white text-[10.5px] font-semibold tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[#E5E5E3] space-y-2.5">
          <div className="rounded-lg border border-[#E5E5E3] bg-white px-2.5 py-2 text-[11.5px] text-[#71717A] space-y-0.5">
            <div className="flex items-center gap-1.5 text-[#18181B] font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
              移动端「安巡智查」同步中
            </div>
            <div className="tabular-nums">今日实时入池 +{mobileTodayCount} 条</div>
          </div>
          <div className="flex items-center gap-2 px-1">
            <div className="w-7 h-7 rounded-full bg-[#18181B] text-white text-[12px] font-semibold flex items-center justify-center">
              张
            </div>
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-[#18181B] truncate">张工</div>
              <div className="text-[10.5px] text-[#71717A] truncate">高级安全核查专家</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main PC Content */}
      <div className="flex-1 min-w-0 overflow-hidden">{renderContent()}</div>
    </div>
  );
};
