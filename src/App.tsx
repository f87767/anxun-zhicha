import React from 'react';
import { Monitor, RotateCcw, Smartphone } from 'lucide-react';
import { AppProvider, useApp } from './store/AppContext';
import { MobileShell } from './mobile/MobileShell';
import { PcShell } from './pc/PcShell';
import { NoticeModal } from './components/NoticeModal';
import { KnowledgeDetailModal } from './components/KnowledgeDetailModal';
import { computeBusinessMetrics, DEMO_TODAY } from './services/metricsEngine';

const WorkspaceApp: React.FC = () => {
  const { platform, setPlatform, toast, resetDemoData, cases } = useApp();
  const metrics = computeBusinessMetrics(cases, '全部', DEMO_TODAY);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F5] text-[#18181B]">
      {/* Top 48px Switcher Bar */}
      <div className="h-12 bg-white border-b border-[#E5E5E3] px-4 flex items-center justify-between gap-3 shrink-0 z-40">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#DF5A2B] shrink-0" />
          <span className="text-[13.5px] font-semibold text-[#18181B] whitespace-nowrap">
            安巡智查 × 矿安智查
          </span>
          <span className="hidden lg:inline text-[11.5px] text-[#71717A] truncate tabular-nums">
            同浏览器演示数据共享 · 检查单 {metrics.closedCases}/{metrics.totalCases} 办结 · 确认隐患 {metrics.confirmedHazardItems} 项
          </span>
        </div>

        <div className="inline-flex items-center rounded-lg border border-[#E5E5E3] bg-[#F7F7F5] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setPlatform('pc')}
            className={`px-3 py-1 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              platform === 'pc'
                ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span>PC 端 · 矿安智查</span>
          </button>
          <button
            type="button"
            onClick={() => setPlatform('mobile')}
            className={`px-3 py-1 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              platform === 'mobile'
                ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>移动端 · 安巡智查 (390px)</span>
          </button>
        </div>

        <button
          type="button"
          onClick={resetDemoData}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] text-[#71717A] hover:text-[#18181B] cursor-pointer whitespace-nowrap shrink-0"
          title="彻底重置所有演示数据、缓存、草稿与筛选条件"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden md:inline">彻底重置演示</span>
        </button>
      </div>

      <div className="flex-1 min-h-0">
        {platform === 'mobile' ? <MobileShell /> : <PcShell />}
      </div>

      <NoticeModal />
      <KnowledgeDetailModal />

      {toast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#18181B] text-white text-[12.5px] font-medium border border-white/10 max-w-[90vw] text-center pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <AppProvider>
      <WorkspaceApp />
    </AppProvider>
  );
}

export default App;
