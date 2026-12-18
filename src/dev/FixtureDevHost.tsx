import React, { useState } from 'react';
import { enterpriseQuery, canOpenQuery } from './enterpriseDemo/access';
import {
  AlertTriangle,
  ClipboardList,
  Monitor,
  RotateCcw,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { AppProvider, useApp } from '../store/AppContext';
import { SwaProvider, useSwa } from '../store/SwaContext';
import { SwaAppShell } from '../components/swa/SwaAppShell';
import { MobileShell } from '../mobile/MobileShell';
import { PcShell } from '../pc/PcShell';
import { NoticeModal } from '../components/NoticeModal';
import { KnowledgeDetailModal } from '../components/KnowledgeDetailModal';
import { RuntimeSettingsModal } from '../components/RuntimeSettingsModal';
import { AgentTaskPanel } from '../components/AgentTaskPanel';
import { computeBusinessMetrics, DEMO_TODAY } from '../services/metricsEngine';
import { DEMO_ROLE_PROFILES } from '../data/industryCatalogData';
import type { DemoRoleKey } from '../types/proDomain';
import type { DraftItem } from '../types';
import { formatRefLocation } from '../utils/evidenceLocation';
import {
  getS01FixturePreset,
  S01_FIXTURE_PRESETS,
  type S01FixturePresetId,
} from './s01EntitlementPresets';

interface HostProps {
  devSpace: 'swa' | 'v3';
  setDevSpace: (s: 'swa' | 'v3') => void;
}

interface InnerHostProps extends HostProps {
  presetId: S01FixturePresetId;
  setPresetId: (id: S01FixturePresetId) => void;
}

/**
 * Developer / Fixture-Only Host uniting:
 * 1) SWA-4.1 Fixture Walkthrough Workspace (default)
 * 2) Preserved V3 Prototype Regression Workspace (Huasheng 2号车间 / D-02 / Hengan R-101 / Coal / Map)
 *
 * Strictly excluded from `npm run build:live` via `__SWA_APP_MODE__ === 'live'`!
 */
const FixtureInnerHost: React.FC<InnerHostProps> = ({
  devSpace,
  setDevSpace,
  presetId,
  setPresetId,
}) => {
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
    activeDraft,
    startDirectDraft,
    appendDraftPatch,
    setPcRoute,
    showToast,
  } = useApp();
  const { activeTask } = useSwa();

  const metrics = computeBusinessMetrics(cases, '全部', DEMO_TODAY);

  // Explicit diff-reviewed backfill from SWA-4.1 inspection task -> V3 local draft (NEVER copies E-codes as valid refs!)
  const handleBackfillFromSwaToV3 = () => {
    if (!activeTask) return;
    const summaryParts = [
      activeTask.draft.facts && `现场事实：${activeTask.draft.facts}`,
      activeTask.draft.location && `位置：${activeTask.draft.location}`,
      activeTask.draft.division && `双方分工：${activeTask.draft.division}`,
      activeTask.draft.pending && `待核事项：${activeTask.draft.pending}`,
    ].filter(Boolean);

    const newItem: DraftItem = {
      tempId: `tmp-swa-${Date.now()}`,
      title: `${activeTask.name}（来自助手核查底稿·待复核）`,
      description:
        (summaryParts.join('；') || '由 SWA-4.1 核查底稿转入，具体原件需在新任务独立复核。') +
        `【只读追溯：来源任务 ${activeTask.id} · rev ${activeTask.rev}；原任务 E 编号与照片不自动跨任务复制】`,
      entryMode: 'suspected',
      adopted: true,
      initialVerificationStatus: 'pending_verification',
      proposedSeverity: 'undetermined',
      verifiedFacts: [],
      inferredHints: ['来自 SWA-4.1 助手底稿显式转入（待本单人工确认）'],
      missingConditions:
        activeTask.warnings.length > 0
          ? [...activeTask.warnings]
          : ['原任务引用需在新业务单中重新核验原件'],
      lawRef: null,
      manualBasisText: activeTask.refs
        .filter((r) => r.valid)
        .map((r) => `${r.title}（${r.version} · ${formatRefLocation(r).displayLabel}）`)
        .join('；'),
      confirmerName: '',
      findingSource: `SWA任务转入（${activeTask.id.slice(0, 8)}）`,
      ownerName: '',
      rectificationRequirement: activeTask.draft.next || '待现场复核后确定',
      dueDate: '2026-12-20',
      recheckMode: 'record_audit',
      evidenceLinks: [],
    };

    if (activeDraft) {
      appendDraftPatch({
        sourceLabel: `SWA底稿转入（${activeTask.name}）`,
        diffSummary: `追加 1 项待核查发现（保留原草稿所有手工字段与照片，未复制 E 编号）`,
        newItems: [newItem],
      });
    } else {
      startDirectDraft('suspected');
      appendDraftPatch({
        sourceLabel: `SWA底稿转入（${activeTask.name}）`,
        diffSummary: `新建待核草稿并带入只读追溯摘要（不自动跨任务搬运照片）`,
        newItems: [newItem],
      });
    }
    setDevSpace('v3');
    setPlatform('pc');
    setPcRoute('intake');
    showToast('已显式带入本地核查草稿（保留原值与只读追溯，原 E 编号未直接作为有效证据）');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F5] text-[#18181B]">
      {/* Dev/Fixture Top Switcher Bar (Hidden completely in live build!) */}
      <div className="h-12 overflow-x-auto bg-white border-b border-[#E5E5E3] px-2 sm:px-4 flex items-center justify-between gap-2.5 shrink-0 z-40">
        <div className="flex items-center gap-2 shrink-0">
          <span className="w-2 h-2 rounded-full bg-[#DF5A2B] shrink-0" />
          <span className="text-[14.5px] font-semibold text-[#18181B] whitespace-nowrap">
            <a href="?demo=enterprise" target="_blank" rel="noopener noreferrer"
              className="text-[#ba451c] hover:underline" title="新窗口打开企业安全工作台，独立演示数据">
              <span className="hidden sm:inline">企业工作台演示 ↗</span>
              <span className="sm:hidden">工作台 ↗</span>
            </a>
          </span>
          <div className="inline-flex items-center rounded-lg border border-[#E5E5E3] bg-[#F7F7F5] p-0.5 ml-1">
            <button
              type="button"
              onClick={() => setDevSpace('swa')}
              className={`px-2.5 py-1 rounded-md text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
                devSpace === 'swa'
                  ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              SWA<span className="hidden md:inline">-4.1 工作助手（演练）</span>
            </button>
            <button
              type="button"
              onClick={() => setDevSpace('v3')}
              className={`px-2.5 py-1 rounded-md text-[12.5px] font-medium cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                devSpace === 'v3'
                  ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              V3<span className="hidden md:inline"> 原型回归（华盛/恒安）</span>
            </button>
          </div>
        </div>

        {/* V3 Regression Controls (Shown ONLY when inspecting legacy V3 regression space!) */}
        {devSpace === 'v3' ? (
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden xl:inline text-[12px] text-[#71717A] tabular-nums">
              演练单 {metrics.closedCases}/{metrics.totalCases} · 确认隐患 {metrics.confirmedHazardItems} 项
            </span>
            <div className="inline-flex items-center rounded-lg border border-[#E5E5E3] bg-[#F7F7F5] p-0.5">
              <button
                type="button"
                onClick={() => setPlatform('pc')}
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  platform === 'pc'
                    ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                    : 'text-[#71717A]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" /> PC
              </button>
              <button
                type="button"
                onClick={() => setPlatform('mobile')}
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  platform === 'mobile'
                    ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                    : 'text-[#71717A]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" /> 手机
              </button>
            </div>
            {platform === 'pc' && (
              <label className="hidden md:inline-flex items-center gap-1 h-8 px-2 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[12px] text-[#52525B]">
                <UserCheck className="w-3.5 h-3.5 text-[#DF5A2B]" />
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
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#F5D0C5] bg-[#FFF4F0] text-[12px] font-medium text-[#DF5A2B] cursor-pointer"
            >
              <Sparkles className="w-3 h-3" /> 任务区{agentTasks.length > 0 ? `(${agentTasks.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5E5E3] bg-white text-[12px] text-[#52525B] cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">
                {runtimeSettings.mode === 'live' ? '真实' : '设置'}
              </span>
            </button>
            <button
              type="button"
              onClick={resetDemoData}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5E5E3] bg-white text-[12px] text-[#71717A] cursor-pointer"
              title="重置 V3 演示数据"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 h-8 px-2 rounded-lg border border-[#F5D0C5] bg-[#FFFBF9] text-[12px] text-[#52525B]">
              <Shield className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0" />
              <span className="hidden sm:inline whitespace-nowrap">组合/权限演练</span>
              <select
                data-testid="fixture-entitlement-select"
                aria-label="切换第01节七种组合与权限异常演练"
                value={presetId}
                onChange={(e) => setPresetId(e.target.value as S01FixturePresetId)}
                className="bg-transparent text-[#18181B] font-medium focus:outline-none cursor-pointer max-w-[65px] min-[375px]:max-w-[110px] sm:max-w-[190px]"
              >
                {S01_FIXTURE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {storageBanner && devSpace === 'v3' && (
        <div
          className={`px-5 py-2 border-b text-[12.5px] flex items-center justify-between gap-3 ${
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
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0">
        {devSpace === 'swa' ? (
          <SwaAppShell
            heightClass="h-[calc(100vh-48px)]"
            onOpenV3Regression={() => setDevSpace('v3')}
            onBackfillToV3Draft={handleBackfillFromSwaToV3}
          />
        ) : platform === 'mobile' ? (
          <MobileShell />
        ) : (
          <PcShell />
        )}
      </div>

      {devSpace === 'v3' && (
        <>
          <NoticeModal />
          <KnowledgeDetailModal />
          <RuntimeSettingsModal />
          <AgentTaskPanel />
        </>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-50 px-5 py-2.5 rounded-xl bg-[#18181B] text-white text-[13.5px] font-medium border border-white/10 max-w-[90vw] sm:max-w-[420px] text-center sm:text-left pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};

// Chromium can queue a reload of the old history URL before popstate's
// replaceState reaches the browser. Remember only the simulated scope for
// this tab and this history entry, never a task or an enterprise demo URL.
function guardFixtureReload(url: URL, preset?: S01FixturePresetId) {
  const key = 'anxun.fixture.history';
  const entry = (window as Window & { navigation?: { currentEntry?: { key: string } } }).navigation?.currentEntry?.key;
  if (!entry || url.searchParams.has('demo')) return;
  try {
    if (preset) {
      if (url.searchParams.get('fixture_preset') !== preset) {
        sessionStorage.setItem(key, JSON.stringify({ entry, preset }));
      } else {
        sessionStorage.removeItem(key);
      }
      return;
    }
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type !== 'reload') return;
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (saved?.entry !== entry || !S01_FIXTURE_PRESETS.some(p => p.id === saved.preset)) return;
    if (url.searchParams.get('fixture_preset') === saved.preset) return;
    url.searchParams.set('fixture_preset', saved.preset);
    url.searchParams.delete('task');
    window.history.replaceState(null, '', url);
  } catch {
    // Browsers without session storage retain the normal URL-only behaviour.
  }
}

function readInitialFixturePreset(): S01FixturePresetId {
  try {
    if (typeof window === 'undefined') return 'legacy';
    if (__R603_CLOSE_DEV__) guardFixtureReload(new URL(window.location.href));
    const raw = new URLSearchParams(window.location.search).get('fixture_preset');
    if (raw && S01_FIXTURE_PRESETS.some((p) => p.id === raw)) {
      return raw as S01FixturePresetId;
    }
  } catch {
    /* ignore */
  }
  return 'legacy';
}

const EnterpriseDemo = React.lazy(() => import('./enterpriseDemo/App'));

const FixtureDevHost: React.FC<HostProps> = (props) => {
  const [presetId, updatePreset] = useState<S01FixturePresetId>(() => readInitialFixturePreset());
  // Keep the current simulated scope when reloading an older history entry.
  React.useEffect(() => {
    const sync = () => {
      const u = new URL(window.location.href);
      if (u.searchParams.has('demo') || (presetId === 'legacy' && !u.searchParams.has('fixture_preset'))) return;
      if (__R603_CLOSE_DEV__) guardFixtureReload(u, presetId);
      u.searchParams.set('fixture_preset', presetId);
      window.history.replaceState(window.history.state, '', u);
    };
    sync();
    window.addEventListener('popstate', sync, true);
    return () => window.removeEventListener('popstate', sync, true);
  }, [presetId]);
  const entitlements = getS01FixturePreset(presetId);
  const demo = new URLSearchParams(window.location.search).get('demo');
  if (new URLSearchParams(window.location.search).get('source') === 'local' && (!__R602_DEV__ || demo !== 'enterprise')) {
    return <main><h1>当前入口不可用</h1><p>此环境不支持读取本地任务。</p><a href="?demo=enterprise">返回离线演示</a></main>;
  }
  if (__WORKBENCH__ || (__SWA_APP_MODE__ === 'fixture' && demo === 'enterprise')) {
    return <React.Suspense fallback={<p>正在打开企业工作台…</p>}><EnterpriseDemo /></React.Suspense>;
  }
  if (__SWA_APP_MODE__ === 'fixture' && demo === 'enterprise-legal') {
    if (window.top === window || !canOpenQuery()) return <a href="?demo=enterprise">返回企业工作台</a>;
    return (
      <SwaProvider entitlements={enterpriseQuery}>
        <SwaAppShell heightClass="h-screen" />
      </SwaProvider>
    );
  }

  return (
    <AppProvider>
      <SwaProvider
        entitlements={entitlements}
        onRetryEntitlements={() => {
          // Recover from simulated error/unsubscribed back to C07 full demo when user clicks Retry
          updatePreset('C07');
        }}
      >
        <FixtureInnerHost {...props} presetId={presetId} setPresetId={updatePreset} />
      </SwaProvider>
    </AppProvider>
  );
};

export default FixtureDevHost;
