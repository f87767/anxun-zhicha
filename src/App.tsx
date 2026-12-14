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
      {/* Top 56px Switcher Bar */}
      <div className="h-14 bg-white border-b border-[#E5E5E3] px-5 flex items-center justify-between gap-4 shrink-0 z-40">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[#DF5A2B] shrink-0" />
          <span className="text-[16px] font-semibold text-[#18181B] whitespace-nowrap">
            安巡智查 × 矿安智查
          </span>
          <span className="hidden lg:inline text-[14px] text-[#71717A] truncate tabular-nums">
            本地演示 · 检查单 {metrics.closedCases}/{metrics.totalCases} 办结 · 确认隐患 {metrics.confirmedHazardItems} 项
          </span>
        </div>

        <div className="inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-1 shrink-0">
          <button
            type="button"
            onClick={() => setPlatform('pc')}
            className={`px-3.5 py-1.5 rounded-lg text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              platform === 'pc'
                ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <Monitor className="w-4 h-4 shrink-0" />
            <span>PC 端 · 矿安智查</span>
          </button>
          <button
            type="button"
            onClick={() => setPlatform('mobile')}
            className={`px-3.5 py-1.5 rounded-lg text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              platform === 'mobile'
                ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>手机端 · 安巡智查</span>
          </button>
        </div>

        <button
          type="button"
          onClick={resetDemoData}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[14px] text-[#71717A] hover:text-[#18181B] cursor-pointer whitespace-nowrap shrink-0"
          title="重置演示数据"
        >
          <RotateCcw className="w-4 h-4" />
          <span className="hidden md:inline">重置数据</span>
        </button>
      </div>

      <div className="flex-1 min-h-0">
        {platform === 'mobile' ? <MobileShell /> : <PcShell />}
      </div>

      <NoticeModal />
      <KnowledgeDetailModal />

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-50 px-5 py-2.5 rounded-xl bg-[#18181B] text-white text-[14px] font-medium border border-white/10 max-w-[90vw] sm:max-w-[420px] text-center sm:text-left pointer-events-none">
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
