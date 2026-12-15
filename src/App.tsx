import React from 'react';
import { AlertTriangle, Monitor, RotateCcw, Settings, Smartphone, Sparkles, UserCheck, X } from 'lucide-react';
import { AppProvider, useApp } from './store/AppContext';
import { MobileShell } from './mobile/MobileShell';
import { PcShell } from './pc/PcShell';
import { NoticeModal } from './components/NoticeModal';
import { KnowledgeDetailModal } from './components/KnowledgeDetailModal';
import { RuntimeSettingsModal } from './components/RuntimeSettingsModal';
import { AgentTaskPanel } from './components/AgentTaskPanel';
import { computeBusinessMetrics, DEMO_TODAY } from './services/metricsEngine';
import { DEMO_ROLE_PROFILES } from './data/industryCatalogData';
import type { DemoRoleKey } from './types/proDomain';

const WorkspaceApp: React.FC = () => {
  const {
    platform,
    setPlatform,
    toast,
    resetDemoData,
    cases,
    demoRole,
    setDemoRole,
    runtimeSettings,
    setSettingsModalOpen,
    agentTasks,
    setAgentDrawerOpen,
    storageBanner,
    dismissStorageBanner,
  } = useApp();
  const metrics = computeBusinessMetrics(cases, '全部', DEMO_TODAY);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F5] text-[#18181B]">
      {/* Top 56px Switcher Bar */}
      <div className="h-14 bg-white border-b border-[#E5E5E3] px-5 flex items-center justify-between gap-3 shrink-0 z-40">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[#DF5A2B] shrink-0" />
          <span className="text-[16px] font-semibold text-[#18181B] whitespace-nowrap">
            安巡智查
          </span>
          <span className="hidden xl:inline text-[13.5px] text-[#71717A] truncate tabular-nums">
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
            <span>PC 端 · 安巡智查</span>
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

        <div className="flex items-center gap-2 shrink-0">
          {platform === 'pc' && (
            <label
              className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[13px] text-[#52525B]"
              title="切换当前演示角色视角（非权限控制，用于展示不同岗位关注重点）"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0" />
              <span className="whitespace-nowrap">视角：</span>
              <select
                aria-label="切换演示视角"
                value={demoRole}
                onChange={(e) => setDemoRole(e.target.value as DemoRoleKey)}
                className="bg-transparent text-[#18181B] font-medium focus:outline-none cursor-pointer"
              >
                {DEMO_ROLE_PROFILES.map((role) => (
                  <option key={role.key} value={role.key}>
                    {role.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            onClick={() => setAgentDrawerOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#F5D0C5] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[13px] font-medium text-[#DF5A2B] cursor-pointer whitespace-nowrap shrink-0"
            title="打开连续任务与可下载文件产物区"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>任务区{agentTasks.length > 0 ? `(${agentTasks.length})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] text-[#52525B] hover:text-[#18181B] cursor-pointer whitespace-nowrap shrink-0"
            title="运行模式与服务连接设置"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                runtimeSettings.mode === 'live' ? 'bg-[#16A34A]' : 'bg-[#DF5A2B]'
              }`}
            />
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">
              {runtimeSettings.mode === 'live' ? '真实服务' : '运行设置'}
            </span>
          </button>

          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] text-[#71717A] hover:text-[#18181B] cursor-pointer whitespace-nowrap shrink-0"
            title="重置演示数据"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">重置数据</span>
          </button>
        </div>
      </div>

      {/* P0-01 FIX: Visible Storage Migration / Write-Failure Banner (NEVER fail silently!) */}
      {storageBanner && (
        <div
          className={`px-5 py-2 border-b text-[13px] flex items-center justify-between gap-3 ${
            storageBanner.tone === 'warning'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : 'bg-[#FFFBF9] border-[#F5D0C5] text-[#18181B]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#DF5A2B]" />
            <span>{storageBanner.message}</span>
          </span>
          <button
            type="button"
            onClick={dismissStorageBanner}
            className="p-1 rounded hover:bg-black/5 shrink-0 cursor-pointer"
            aria-label="关闭存储提示"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0">
        {platform === 'mobile' ? <MobileShell /> : <PcShell />}
      </div>

      <NoticeModal />
      <KnowledgeDetailModal />
      <RuntimeSettingsModal />
      <AgentTaskPanel />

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
