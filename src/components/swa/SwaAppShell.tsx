import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Database,
  FilePlus2,
  HelpCircle,
  LayoutGrid,
  Loader2,
  Lock,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Context } from '../../types/swaProtocol';
import {
  PRODUCT_META,
  type ProductKey,
  type ShellViewKey,
} from '../../types/productShell';
import {
  buildCanonicalUrl,
  buildEntitlementScopeSignature,
  canAccessPersonalTodo,
  evaluateRouteAccess,
  getDefaultLandingView,
  getEnabledProducts,
  getViewDisplayName,
  getViewShortName,
  isViewAllowed,
  parseUrlRoute,
  reconcileLoadedTaskWithEntitlement,
  shouldShowProductSwitcher,
  viewToSwaKind,
} from '../../utils/productRouting';
import { useSwa } from '../../store/SwaContext';
import { SwaWorkspaceShell } from './SwaWorkspaceShell';
import { RiskEmptyView } from './RiskEmptyView';
import { PersonalTodoView } from './PersonalTodoView';
import { describeSwaRuntime } from '../../utils/runtimeEnv';
import {
  isTaskMaterialReviewMode,
  markTaskAsMaterialReview,
} from '../../utils/materialReviewMode';

const DEFAULT_RECENT_LIMIT = 6;

interface Props {
  /** Optional fixture-only callback to switch to V3 legacy regression shell or backfill into V3 draft */
  onOpenV3Regression?: () => void;
  onBackfillToV3Draft?: () => void;
  /** Optional custom height class when wrapped under fixture top bar */
  heightClass?: string;
}

function formatShortTime(iso: string): string {
  if (!iso) return '';
  const normalized = iso.replace('T', ' ');
  return normalized.length >= 16 ? normalized.slice(5, 16) : normalized;
}

function getCurrentSearch(): string {
  try {
    return typeof window !== 'undefined' ? window.location.search : '';
  } catch {
    return '';
  }
}

/**
 * 安巡智查 Section 01 Product Shell.
 *
 * - Separates 3 independent products (`risk` 风险分级管控, `hazard` 隐患排查治理, `legal` 法规查询助手)
 *   and multi-product `todo` (个人待办, ONLY when R+H are both enabled) from SWA-4.1 `Context.kind`.
 * - Single-product accounts enter directly with zero useless switcher; multi-product accounts switch
 *   via PC top-left product name dropdown & Mobile top bar switcher (NO 3-big-card promotional home).
 * - Enforces entitlement-first routing before rendering any restricted task/content; never infers
 *   authorization from URL, localStorage, task names, model availability, or `capabilities.features`.
 * - Centralized URL synchronization (`?product=` / legacy `?entry=` + `?task=`) & browser Back/Forward
 *   (`popstate`) through the shared unsaved-edit navigation guard.
 */
export const SwaAppShell: React.FC<Props> = ({
  onOpenV3Regression,
  onBackfillToV3Draft,
  heightClass = 'h-screen',
}) => {
  const {
    isLiveBuild,
    devProxyTarget,
    entitlements,
    swaSessionEnabled,
    retryEntitlements,
    connection,
    restoringUrlTask,
    unauthorizedTaskError,
    clearUnauthorizedTaskError,
    creatingTask,
    switchingToTaskId,
    refreshCapabilitiesAndState,
    tasks,
    activeTask,
    library,
    localDisplaySummaryByTask,
    knownKindByTaskId,
    assistantOpen,
    setAssistantOpen,
    selectTask,
    cancelPendingTransitions,
    startBlankQuery,
    createNewTask,
    mobileSheetHistory,
    requestGuardedAction,
  } = useSwa();

  const [urlSearch, setUrlSearch] = useState<string>(() => getCurrentSearch());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [productSwitcherOpen, setProductSwitcherOpen] = useState(false);
  const [recentSearch, setRecentSearch] = useState('');
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [connectionDrawerOpen, setConnectionDrawerOpen] = useState(false);
  const [creatingCardTitle, setCreatingCardTitle] = useState<string | null>(null);
  const [materialReviewModeTick, setMaterialReviewModeTick] = useState<number>(0);

  const parsedRoute = useMemo(() => parseUrlRoute(urlSearch), [urlSearch]);
  const routeAccess = useMemo(
    () => evaluateRouteAccess(entitlements, parsedRoute),
    [entitlements, parsedRoute],
  );

  const [activeView, setActiveView] = useState<ShellViewKey>(() => {
    if (routeAccess.state === 'allowed') return routeAccess.activeView;
    return getDefaultLandingView(entitlements) || 'legal';
  });

  const activeViewRef = useRef<ShellViewKey>(activeView);
  activeViewRef.current = activeView;
  const activeTaskRef = useRef(activeTask);
  activeTaskRef.current = activeTask;

  const isLegacyCompat = entitlements.source === 'legacy_compat';
  const enabledProducts = useMemo(() => getEnabledProducts(entitlements), [entitlements]);
  const showSwitcher = shouldShowProductSwitcher(entitlements);
  const canTodo = canAccessPersonalTodo(entitlements);
  const entitlementScopeSig = buildEntitlementScopeSignature(entitlements);
  const entitlementContextSig = `${entitlementScopeSig}::${entitlements.source}::${enabledProducts.join(',')}`;
  const prevEntitlementContextSigRef = useRef<string>(entitlementContextSig);
  const prevScopeSigRef = useRef<string>(entitlementScopeSig);

  const syncUrl = useCallback(
    (view: ShellViewKey, taskId: string | null, mode: 'push' | 'replace' = 'replace') => {
      if (typeof window === 'undefined') return;
      try {
        const nextUrl = buildCanonicalUrl(window.location.href, {
          view,
          taskId,
          isLegacyCompat: entitlements.source === 'legacy_compat',
        });
        if (nextUrl === window.location.href) return;
        if (mode === 'push') {
          window.history.pushState({ view, taskId }, '', nextUrl);
        } else {
          window.history.replaceState({ view, taskId }, '', nextUrl);
        }
        setUrlSearch(new URL(nextUrl).search);
      } catch {
        /* ignore */
      }
    },
    [entitlements.source],
  );

  // Sync activeView cleanly whenever entitlements or allowed route change (without ping-pong!)
  useEffect(() => {
    setProductSwitcherOpen(false);
    const scopeChanged = prevScopeSigRef.current !== entitlementScopeSig;
    const contextChanged = prevEntitlementContextSigRef.current !== entitlementContextSig;
    prevScopeSigRef.current = entitlementScopeSig;
    prevEntitlementContextSigRef.current = entitlementContextSig;

    if (routeAccess.state !== 'allowed') return;

    // A01 FIX: Enterprise/user changed -> ALWAYS reset to new enterprise's default landing view & strip old ?task= from URL!
    if (scopeChanged) {
      const nextDefault = getDefaultLandingView(entitlements) || routeAccess.activeView;
      setActiveView(nextDefault);
      syncUrl(nextDefault, null, 'replace');
      return;
    }

    // If an active SWA task is currently loaded and allowed under current enterprise & products, keep aligned
    if (activeTask) {
      const check = reconcileLoadedTaskWithEntitlement(entitlements, activeTask);
      if (check.allowed) {
        if (activeViewRef.current !== check.targetView) {
          setActiveView(check.targetView);
        }
        // Push when transitioning from a task-less start view into a task so Browser Back returns to the start view!
        const navMode =
          !parsedRoute.taskId && activeViewRef.current === check.targetView ? 'push' : 'replace';
        syncUrl(check.targetView, activeTask.id, navMode);
        return;
      }
    }

    // A08 FIX: When switching product combinations / source mode with no active task, land cleanly on that combination's default view!
    if (contextChanged) {
      const nextDefault = getDefaultLandingView(entitlements) || routeAccess.activeView;
      setActiveView(nextDefault);
      syncUrl(nextDefault, null, 'replace');
      return;
    }

    if (!isViewAllowed(entitlements, activeViewRef.current)) {
      const next = routeAccess.activeView;
      setActiveView(next);
      syncUrl(next, null, 'replace');
    } else if (parsedRoute.requestedView && parsedRoute.requestedView !== activeViewRef.current) {
      setActiveView(parsedRoute.requestedView);
    }
  }, [
    activeTask,
    entitlementContextSig,
    entitlementScopeSig,
    entitlements,
    parsedRoute.requestedView,
    routeAccess,
    syncUrl,
  ]);

  // SINGLE Authoritative Browser Back / Forward (`popstate`) listener (A01, A05, E03, E11!)
  useEffect(() => {
    const onPopState = () => {
      // A05 FIX: Only consume popstate for mobile bottom-sheet temporary history entries!
      // On PC, assistant drawer NEVER pushes history and NEVER hijacks browser Back!
      const sheetAction = mobileSheetHistory.handlePopState();
      if (sheetAction === 'ignored' || sheetAction === 'closed_sheet') {
        return;
      }

      const nextSearch = getCurrentSearch();
      const targetParsed = parseUrlRoute(nextSearch);
      const targetAccess = evaluateRouteAccess(entitlements, targetParsed);

      const restoreCurrent = () => {
        syncUrl(activeViewRef.current, activeTaskRef.current?.id ?? null, 'push');
      };

      requestGuardedAction(
        '返回上一页面',
        async () => {
          setUrlSearch(nextSearch);
          clearUnauthorizedTaskError();
          setAssistantOpen(false);
          if (targetAccess.state !== 'allowed') return;
          setActiveView(targetAccess.activeView);
          if (targetAccess.pendingTaskId) {
            await selectTask(targetAccess.pendingTaskId);
            // A01 FIX: If target task was rejected (cross-enterprise 403/404 or unauthorized), strip stale ?task= from URL!
            if (activeTaskRef.current?.id !== targetAccess.pendingTaskId) {
              syncUrl(targetAccess.activeView, null, 'replace');
            }
          } else {
            await selectTask(null);
          }
        },
        restoreCurrent,
      );
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [
    clearUnauthorizedTaskError,
    entitlements,
    mobileSheetHistory,
    requestGuardedAction,
    selectTask,
    setAssistantOpen,
    syncUrl,
  ]);

  const handleNavigateView = useCallback(
    (nextView: ShellViewKey) => {
      setProductSwitcherOpen(false);
      setMobileMenuOpen(false);
      if (!isViewAllowed(entitlements, nextView)) return;

      const currentTaskKind = activeTask?.context.kind ?? null;
      const nextSwaKind = viewToSwaKind(nextView);
      const sameViewWithoutConflict =
        nextView === activeView &&
        (!activeTask || (nextSwaKind !== null && currentTaskKind === nextSwaKind));

      if (sameViewWithoutConflict && !unauthorizedTaskError) {
        return;
      }

      requestGuardedAction(`切换到「${getViewDisplayName(nextView)}」`, () => {
        clearUnauthorizedTaskError();
        mobileSheetHistory.clearWithoutPop();
        setAssistantOpen(false);
        setActiveView(nextView);
        const shouldKeepCurrentTask = Boolean(
          activeTask && nextSwaKind !== null && activeTask.context.kind === nextSwaKind,
        );
        if (!shouldKeepCurrentTask) {
          if (activeTask) {
            void selectTask(null);
          } else {
            // A06 FIX: Bump selection sequence even when activeTask === null so slow blank /new cannot hijack!
            cancelPendingTransitions();
          }
        }
        syncUrl(nextView, shouldKeepCurrentTask ? activeTask!.id : null, 'push');
      });
    },
    [
      activeTask,
      activeView,
      cancelPendingTransitions,
      clearUnauthorizedTaskError,
      entitlements,
      mobileSheetHistory,
      requestGuardedAction,
      selectTask,
      setAssistantOpen,
      syncUrl,
      unauthorizedTaskError,
    ],
  );

  const handleReturnToAccessibleArea = useCallback(() => {
    clearUnauthorizedTaskError();
    const fallback = getDefaultLandingView(entitlements);
    if (!fallback) return;
    setActiveView(fallback);
    if (activeTask) {
      void selectTask(null);
    }
    syncUrl(fallback, null, 'replace');
  }, [activeTask, clearUnauthorizedTaskError, entitlements, selectTask, syncUrl]);

  const handleUnifiedNewAction = () => {
    if (activeView === 'legal') {
      requestGuardedAction('新建法规查询', () => {
        clearUnauthorizedTaskError();
        setMobileMenuOpen(false);
        setActiveView('legal');
        startBlankQuery();
        syncUrl('legal', null, 'push');
      });
    } else if (activeView === 'hazard') {
      requestGuardedAction('返回隐患核查起点', () => {
        clearUnauthorizedTaskError();
        setMobileMenuOpen(false);
        setAssistantOpen(false);
        setActiveView('hazard');
        void selectTask(null);
        syncUrl('hazard', null, 'push');
      });
    }
  };

  const handleSelectRecentTask = (taskId: string) => {
    // Always forward to selectTask so clicking back to B during slow A immediately supersedes A (10-late)!
    requestGuardedAction('切换任务', async () => {
      clearUnauthorizedTaskError();
      setMobileMenuOpen(false);
      await selectTask(taskId);
      const loaded = activeTaskRef.current;
      if (loaded && loaded.id === taskId) {
        const targetView = loaded.context.kind === 'query' ? 'legal' : 'hazard';
        setActiveView(targetView);
        syncUrl(targetView, loaded.id, 'push');
      }
    });
  };

  const handleQuickStartInspection = (modeLabel: string, presetHint?: string) => {
    if (!entitlements.permissions.hazardCreate || creatingTask || switchingToTaskId) return;
    requestGuardedAction(`新建「${modeLabel}」`, async () => {
      setCreatingCardTitle(modeLabel);
      try {
        const ctx: Context = {
          kind: 'inspection',
          enterprise_id: entitlements.enterpriseId,
          case_id: null,
          item_id: null,
          condition_version: null,
        };
        const safeInitialText = !isLiveBuild && presetHint ? presetHint : '';
        const created = await createNewTask({
          name: modeLabel,
          context: ctx,
          initialComposerText: safeInitialText,
        });
        if (created) {
          if (modeLabel === '资料协同排查') {
            markTaskAsMaterialReview(entitlementScopeSig, created.id);
            setMaterialReviewModeTick((n) => n + 1);
          }
          setActiveView('hazard');
          setAssistantOpen(false);
          syncUrl('hazard', created.id, 'push');
        }
      } finally {
        setCreatingCardTitle(null);
      }
    });
  };

  // Honest task list filtering (Section 01-D):
  // - In `entitled` mode with trusted server `trustedTaskKinds`: filter strictly by view kind (NEVER guess from titles!)
  // - In `legacy_compat` (where TaskBrief has only id/name/updated): keep SWA mixed history clearly labeled without guessing!
  const hasTrustedKindFilter = Boolean(entitlements.trustedTaskKinds);
  const viewScopedTasks = useMemo(() => {
    if (!swaSessionEnabled) return [];
    if (activeView === 'risk') return [];
    if (!hasTrustedKindFilter) {
      // Legacy compat: only hide tasks we ALREADY opened in-session and verified belong to the other kind?
      // Better: keep all recent SWA records accessible in the independent history section, with honest badges ONLY for known kinds!
      return tasks;
    }
    if (activeView === 'legal') {
      return tasks.filter((t) => knownKindByTaskId[t.id] === 'query');
    }
    if (activeView === 'hazard' || activeView === 'todo') {
      return tasks.filter((t) => knownKindByTaskId[t.id] === 'inspection');
    }
    return [];
  }, [activeView, hasTrustedKindFilter, knownKindByTaskId, swaSessionEnabled, tasks]);

  const filteredTasks = useMemo(() => {
    const q = recentSearch.trim().toLowerCase();
    if (!q) return viewScopedTasks;
    return viewScopedTasks.filter((t) => {
      const summary = localDisplaySummaryByTask[t.id] || '';
      return t.name.toLowerCase().includes(q) || summary.toLowerCase().includes(q);
    });
  }, [viewScopedTasks, recentSearch, localDisplaySummaryByTask]);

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

  // ==================== GATED NON-ALLOWED SCREENS (BEFORE ANY RESTRICTED CONTENT MOUNTS!) ====================
  if (routeAccess.state === 'loading') {
    return (
      <div
        data-testid="entitlement-loading-screen"
        className={`flex ${heightClass} w-full items-center justify-center bg-[#F7F7F5] p-6`}
      >
        <div className="rounded-2xl border border-[#E5E5E3] bg-white px-6 py-5 flex items-center gap-3 text-[14.5px] text-[#52525B]">
          <Loader2 className="w-5 h-5 text-[#DF5A2B] animate-spin shrink-0" />
          <span>正在核验当前企业与账号的产品开通范围及权限…</span>
        </div>
      </div>
    );
  }

  if (routeAccess.state === 'error') {
    return (
      <div
        data-testid="entitlement-error-screen"
        className={`flex ${heightClass} w-full items-center justify-center bg-[#F7F7F5] p-6`}
      >
        <div className="max-w-[480px] w-full rounded-2xl border border-[#FECACA] bg-white p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-[17px] font-semibold text-[#18181B]">权限与开通范围读取失败</h1>
              <p className="text-[14px] text-[#52525B] leading-relaxed">{routeAccess.message}</p>
            </div>
          </div>
          <p className="text-[12.5px] text-[#71717A] leading-relaxed">
            为保障数据隔离，未确认授权前不会回退到旧兼容入口，也不会展示任何受限资料或历史任务。
          </p>
          {retryEntitlements && (
            <button
              type="button"
              data-testid="retry-entitlements-btn"
              onClick={retryEntitlements}
              className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              重新读取权限
            </button>
          )}
        </div>
      </div>
    );
  }

  if (routeAccess.state === 'unsubscribed') {
    return (
      <div
        data-testid="entitlement-unsubscribed-screen"
        className={`flex ${heightClass} w-full items-center justify-center bg-[#F7F7F5] p-6`}
      >
        <div className="max-w-[480px] w-full rounded-2xl border border-[#E5E5E3] bg-white p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F3F3F1] text-[#52525B] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-[17px] font-semibold text-[#18181B]">暂未开通可用产品模块</h1>
              <p className="text-[14px] text-[#52525B] leading-relaxed">{routeAccess.message}</p>
            </div>
          </div>
          <p className="text-[12.5px] text-[#71717A] leading-relaxed">
            当前账号未开通「风险分级管控」「隐患排查治理」或「法规查询助手」，已拦截业务数据与历史会话读取。请联系企业管理员确认开通范围。
          </p>
          {retryEntitlements && (
            <button
              type="button"
              data-testid="retry-entitlements-btn"
              onClick={retryEntitlements}
              className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[#18181B] text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              重新检查开通状态
            </button>
          )}
        </div>
      </div>
    );
  }

  if (routeAccess.state === 'denied') {
    return (
      <div
        data-testid="route-access-denied-screen"
        className={`flex ${heightClass} w-full items-center justify-center bg-[#F7F7F5] p-6`}
      >
        <div className="max-w-[480px] w-full rounded-2xl border border-[#FDE68A] bg-white p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFFBEB] text-[#92400E] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-[17px] font-semibold text-[#18181B]">无权访问该产品入口</h1>
              <p className="text-[14px] text-[#52525B] leading-relaxed">{routeAccess.reason}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {routeAccess.fallbackView && (
              <button
                type="button"
                data-testid="return-accessible-area-btn"
                onClick={handleReturnToAccessibleArea}
                className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                返回可访问区域（{getViewDisplayName(routeAccess.fallbackView)}）
              </button>
            )}
            {retryEntitlements && (
              <button
                type="button"
                onClick={retryEntitlements}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[13.5px] cursor-pointer"
              >
                重新核验权限
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Switcher menu items (ONLY authorized products + Personal Todo when R+H enabled!)
  const switcherOptions: { key: ShellViewKey; label: string; desc: string; icon: React.ElementType }[] = [
    ...(canTodo
      ? [
          {
            key: 'todo' as ShellViewKey,
            label: '个人待办',
            desc: '按产品分别汇总业务工作',
            icon: LayoutGrid,
          },
        ]
      : []),
    ...enabledProducts.map((p: ProductKey) => ({
      key: p as ShellViewKey,
      label: PRODUCT_META[p].name,
      desc: PRODUCT_META[p].tagline,
      icon: p === 'risk' ? ShieldAlert : p === 'hazard' ? FilePlus2 : BookOpen,
    })),
  ];

  const renderProductSwitcherMenu = (alignClass = 'left-0 right-0') => (
    <div
      data-testid="product-switcher-menu"
      className={`absolute top-[calc(100%+6px)] ${alignClass} z-50 rounded-xl border border-[#E5E5E3] bg-white shadow-lg py-1.5 space-y-0.5 min-w-[216px]`}
    >
      {switcherOptions.map((opt) => {
        const Icon = opt.icon;
        const selected = activeView === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            data-testid={`switch-product-${opt.key}`}
            onClick={() => handleNavigateView(opt.key)}
            className={`w-full min-h-[44px] px-3 py-2 text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
              selected ? 'bg-[#FFF4F0] text-[#DF5A2B]' : 'hover:bg-[#F7F7F5] text-[#18181B]'
            }`}
          >
            <Icon
              className={`w-4 h-4 mt-0.5 shrink-0 ${selected ? 'text-[#DF5A2B]' : 'text-[#71717A]'}`}
            />
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold leading-tight">{opt.label}</div>
              <div className="text-[11.5px] text-[#71717A] leading-snug mt-0.5">{opt.desc}</div>
            </div>
          </button>
        );
      })}
    </div>
  );

  const renderSidebarBody = (collapsed: boolean) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Top-Left Brand & Product Switcher (Single purchase: direct label; Multi purchase: interactive switcher!) */}
      <div className="p-3 border-b border-[#E5E5E3] shrink-0 relative">
        <div className="flex items-center justify-between gap-2">
          {showSwitcher && !collapsed ? (
            <button
              type="button"
              data-testid="product-switcher-btn"
              aria-expanded={productSwitcherOpen}
              onClick={() => setProductSwitcherOpen((v) => !v)}
              className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl px-1.5 py-1 -mx-1 hover:bg-[#EAEAE6] transition-colors cursor-pointer text-left"
              title="切换已开通产品"
            >
              <div className="w-8 h-8 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span
                    data-testid="current-product-name"
                    className="text-[15px] font-semibold text-[#18181B] leading-tight truncate"
                  >
                    {getViewShortName(activeView)}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                </div>
                <div className="text-[11.5px] text-[#71717A] mt-0.5 truncate">
                  {entitlements.enterpriseName ? `安巡智查 · ${entitlements.enterpriseName}` : '安巡智查'}
                </div>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#DF5A2B] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div
                    data-testid="current-product-name"
                    className="text-[15px] font-semibold text-[#18181B] leading-tight truncate"
                  >
                    {getViewShortName(activeView)}
                  </div>
                  <div className="text-[11.5px] text-[#71717A] mt-0.5 truncate">
                    {entitlements.enterpriseName ? `安巡智查 · ${entitlements.enterpriseName}` : '安巡智查'}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={collapsed ? '展开侧栏' : '折叠侧栏'}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#71717A] hover:bg-[#EAEAE6] hover:text-[#18181B] cursor-pointer shrink-0"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#71717A] hover:bg-[#EAEAE6] cursor-pointer shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="关闭侧栏"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showSwitcher && !collapsed && productSwitcherOpen && renderProductSwitcherMenu('left-3 right-3')}
      </div>

      {/* Product-Scoped Navigation Items (ONLY shows pages & actions belonging to the current product!) */}
      <div className="p-2.5 space-y-1 border-b border-[#E5E5E3] shrink-0">
        {activeView === 'todo' && (
          <>
            <button
              type="button"
              data-testid="nav-view-todo"
              onClick={() => handleNavigateView('todo')}
              className={`w-full flex items-center ${
                collapsed ? 'justify-center px-2' : 'justify-between px-3'
              } py-2.5 rounded-xl text-[14px] font-medium bg-[#EAEAE6] text-[#18181B] cursor-pointer`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <LayoutGrid className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                {!collapsed && <span className="truncate">个人待办</span>}
              </span>
            </button>
            {enabledProducts.map((p) => {
              const Icon = p === 'risk' ? ShieldAlert : p === 'hazard' ? FilePlus2 : BookOpen;
              return (
                <button
                  key={p}
                  type="button"
                  data-testid={`nav-product-${p}`}
                  onClick={() => handleNavigateView(p)}
                  className={`w-full flex items-center ${
                    collapsed ? 'justify-center px-2' : 'justify-between px-3'
                  } py-2.5 rounded-xl text-[14px] font-medium text-[#52525B] hover:bg-[#EFEFED] hover:text-[#18181B] cursor-pointer`}
                  title={PRODUCT_META[p].name}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 text-[#71717A] shrink-0" />
                    {!collapsed && <span className="truncate">{PRODUCT_META[p].name}</span>}
                  </span>
                </button>
              );
            })}
          </>
        )}

        {activeView === 'risk' && (
          <button
            type="button"
            data-testid="nav-risk-list"
            onClick={() => handleNavigateView('risk')}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center px-2' : 'justify-between px-3'
            } py-2.5 rounded-xl text-[14px] font-medium bg-[#EAEAE6] text-[#18181B] cursor-pointer`}
            title="风险清单"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <ShieldAlert className="w-4 h-4 text-[#DF5A2B] shrink-0" />
              {!collapsed && <span className="truncate">风险清单</span>}
            </span>
          </button>
        )}

        {activeView === 'hazard' && (
          <button
            type="button"
            data-testid="nav-entry-inspection"
            onClick={handleUnifiedNewAction}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center px-2' : 'justify-between px-3'
            } py-2.5 rounded-xl text-[14px] font-medium bg-[#EAEAE6] text-[#18181B] cursor-pointer`}
            title="待核与核查起点"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <FilePlus2 className="w-4 h-4 text-[#DF5A2B] shrink-0" />
              {!collapsed && <span className="truncate">待核与核查起点</span>}
            </span>
          </button>
        )}

        {activeView === 'legal' && (
          <button
            type="button"
            data-testid="nav-entry-query"
            onClick={handleUnifiedNewAction}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center px-2' : 'justify-between px-3'
            } py-2.5 rounded-xl text-[14px] font-medium bg-[#EAEAE6] text-[#18181B] cursor-pointer`}
            title="法规检索"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Search className="w-4 h-4 text-[#DF5A2B] shrink-0" />
              {!collapsed && <span className="truncate">法规检索</span>}
            </span>
          </button>
        )}

        {/* Quick secondary entry in legacy_compat when sidebar is collapsed so users can still switch Q <-> H */}
        {isLegacyCompat && (
          <button
            type="button"
            data-testid={activeView === 'legal' ? 'nav-entry-inspection' : 'nav-entry-query'}
            onClick={() => handleNavigateView(activeView === 'legal' ? 'hazard' : 'legal')}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center px-2' : 'justify-between px-3'
            } py-2.5 rounded-xl text-[14px] font-medium text-[#52525B] hover:bg-[#EFEFED] hover:text-[#18181B] cursor-pointer`}
            title={activeView === 'legal' ? '隐患排查治理' : '法规查询助手'}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              {activeView === 'legal' ? (
                <FilePlus2 className="w-4 h-4 text-[#71717A] shrink-0" />
              ) : (
                <Search className="w-4 h-4 text-[#71717A] shrink-0" />
              )}
              {!collapsed && (
                <span className="truncate">
                  {activeView === 'legal' ? '隐患排查治理' : '法规查询助手'}
                </span>
              )}
            </span>
          </button>
        )}
      </div>

      {/* Middle Section: Scoped History (NEVER rendered on Risk view or when SWA session is disabled!) */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 space-y-2">
        {activeView === 'risk' || !swaSessionEnabled ? (
          !collapsed && (
            <div
              data-testid="risk-sidebar-note"
              className="px-2.5 py-3 rounded-xl border border-dashed border-[#D4D4D2] bg-white/70 text-[12.5px] text-[#71717A] leading-relaxed"
            >
              风险模块独立运行，未拉取法规查询或隐患助手历史列表。
            </div>
          )
        ) : activeView === 'todo' ? (
          !collapsed && (
            <div className="px-2.5 py-3 rounded-xl border border-[#E5E5E3] bg-white text-[12.5px] text-[#52525B] space-y-1 leading-relaxed">
              <div className="font-medium text-[#18181B]">多产品待办视图</div>
              <div className="text-[#71717A]">
                隐患核查与风险服务分别统计，法规查询会话不计入业务待办。
              </div>
            </div>
          )
        ) : !collapsed ? (
          <>
            <div className="px-1.5 flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#71717A] inline-flex items-center gap-1 truncate">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {hasTrustedKindFilter
                  ? activeView === 'legal'
                    ? '查询历史'
                    : '核查任务'
                  : '历史会话记录'}
              </span>
              {(activeView === 'legal' || entitlements.permissions.hazardCreate) && (
                <button
                  type="button"
                  data-testid="sidebar-new-query-btn"
                  onClick={handleUnifiedNewAction}
                  className="text-[12.5px] font-medium text-[#DF5A2B] hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {activeView === 'legal' ? '新建查询' : '核查起点'}
                </button>
              )}
            </div>

            {viewScopedTasks.length > 0 && (
              <div className="relative px-0.5">
                <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={recentSearch}
                  onChange={(e) => setRecentSearch(e.target.value)}
                  placeholder="搜索已有题名…"
                  aria-label="搜索历史记录"
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[#E5E5E3] bg-white focus:border-[#18181B] focus:outline-none text-[13px] text-[#18181B] placeholder:text-[#A1A1AA]"
                />
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1">
              {viewScopedTasks.length === 0 ? (
                <div className="px-2.5 py-4 text-[13px] text-[#A1A1AA] text-center leading-relaxed">
                  {activeView === 'legal' ? '暂无查询记录，直接提问即可开始' : '暂无可继续的核查任务'}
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
                    const verifiedKind = knownKindByTaskId[t.id];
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
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[13.5px] font-medium truncate text-[#18181B]">
                            {t.name}
                          </span>
                          {!hasTrustedKindFilter && verifiedKind && (
                            <span className="px-1.5 py-0.2 rounded bg-[#F3F3F1] text-[#71717A] text-[10.5px] shrink-0">
                              {verifiedKind === 'query' ? '查询' : '核查'}
                            </span>
                          )}
                        </div>
                        {localSummary && localSummary !== t.name && (
                          <div className="text-[12px] text-[#71717A] truncate">{localSummary}</div>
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
            {(activeView === 'legal' || entitlements.permissions.hazardCreate) && (
              <button
                type="button"
                data-testid="collapsed-new-query-btn"
                title={activeView === 'legal' ? '新建查询' : '核查起点'}
                onClick={handleUnifiedNewAction}
                className="w-9 h-9 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[#DF5A2B] flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Collapsible "资料与连接" Details */}
      {!collapsed && (
        <div className="p-2.5 border-t border-[#E5E5E3] space-y-2 shrink-0 text-[12.5px]">
          {swaSessionEnabled ? (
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
          ) : (
            <div
              data-testid="risk-only-service-status"
              className="rounded-xl border border-[#E5E5E3] bg-white px-3 py-2 text-[12px] text-[#52525B]"
            >
              <div className="font-medium text-[#18181B]">风险清单服务</div>
              <div className="text-[11.5px] text-[#71717A] mt-0.5">待后端接入（未启用助手会话）</div>
            </div>
          )}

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

  // ==================== HAZARD INSPECTION START SCREEN (01-B: 3 Real Starts + Honest Continue List) ====================
  const canCreateHazard = entitlements.permissions.hazardCreate;
  const inspectionEmptySlot = (
    <div data-testid="hazard-start-screen" className="max-w-[900px] mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="text-[22px] sm:text-[24px] font-semibold text-[#18181B] tracking-tight">
          隐患排查治理
        </h1>
        <p className="text-[14px] text-[#52525B]">
          选择业务起点创建核查任务，或直接继续下方已有核查底稿。业务可全程手工完成，协办助手按需展开。
        </p>
      </div>

      {!canCreateHazard && (
        <div
          data-testid="hazard-create-denied-notice"
          className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13.5px] text-[#92400E] flex items-center gap-2"
        >
          <Lock className="w-4 h-4 shrink-0" />
          <span>当前角色无隐患核查创建权限，无法新建核查任务；仍可继续查看授权范围内的已有记录。</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: '已知隐患登记',
            desc: '适用于现场已查明事实，直接登记位置、依据并确认核查底稿。',
            icon: CheckCircle2,
            preset: '',
          },
          {
            title: '疑似问题待核',
            desc: '适用于线索尚不完整，先记现场事实与材料，按需请协办助手梳理待核条件。',
            icon: HelpCircle,
            preset: '',
          },
          {
            title: '资料协同排查',
            desc: '先写要核对的问题，或先附上手头的资料（支持 TXT/DOCX/PDF，无须先建企业档案）。',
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
              disabled={!canCreateHazard || creatingTask || Boolean(switchingToTaskId)}
              onClick={() => handleQuickStartInspection(card.title, card.preset)}
              className="text-left bg-white border border-[#E5E5E3] hover:border-[#DF5A2B] disabled:opacity-55 disabled:hover:border-[#E5E5E3] disabled:cursor-not-allowed rounded-2xl p-5 space-y-3 transition-colors cursor-pointer flex flex-col justify-between min-h-[168px]"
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
                {!canCreateHazard
                  ? '无创建权限'
                  : isThisCreating
                    ? '正在创建核查任务…'
                    : '创建核查任务 →'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Continue Existing Tasks (Honest Classification — NEVER mixes unverified chat count as todos!) */}
      {viewScopedTasks.length > 0 && (
        <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-[15px] font-semibold text-[#18181B]">
              {hasTrustedKindFilter ? '继续已有核查任务' : '继续已有会话记录'}
            </h2>
            <span className="text-[12.5px] text-[#71717A]">
              {hasTrustedKindFilter
                ? '点击恢复对应核查底稿与已上传资料'
                : '旧兼容模式按服务端返回展示，不按标题猜测类型'}
            </span>
          </div>
          <div className="divide-y divide-[#EFEFED]">
            {viewScopedTasks.slice(0, 6).map((t) => {
              const verifiedKind = knownKindByTaskId[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectRecentTask(t.id)}
                  className="w-full min-h-[48px] py-2.5 px-2 -mx-2 rounded-lg hover:bg-[#FAFAFA] flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14.5px] font-medium text-[#18181B] truncate">
                        {t.name}
                      </span>
                      {!hasTrustedKindFilter && verifiedKind && (
                        <span className="px-1.5 py-0.2 rounded bg-[#F3F3F1] text-[#71717A] text-[11px] shrink-0">
                          {verifiedKind === 'query' ? '法规查询' : '核查底稿'}
                        </span>
                      )}
                    </div>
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
              );
            })}
          </div>
        </div>
      )}

      {!isLiveBuild && onOpenV3Regression && (
        <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-white px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-[13px] text-[#52525B]">
          <span>
            如需走查原有 V3 演练回归页面（含独立旧版演示原型），可切至 V3 演练回归视图。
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

  // ==================== MAIN SHELL LAYOUT (PC + Real Mobile Viewport, ZERO Phone Bezel!) ====================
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

      {/* Narrow Screen Slide-Over Sidebar Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/35"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-[272px] max-w-[84vw] h-full bg-[#F7F7F5] border-r border-[#E5E5E3]"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarBody(false)}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Mobile Top Bar (Real Viewport, >= 44px touch targets, top-bar product switcher ONLY for multi-purchase!) */}
        <div className="lg:hidden min-h-[52px] px-2.5 bg-white border-b border-[#E5E5E3] flex items-center justify-between gap-2 shrink-0 relative">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="min-h-[44px] min-w-[44px] rounded-lg text-[#18181B] hover:bg-[#EFEFED] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="打开导航与记录"
          >
            <Menu className="w-5 h-5" />
          </button>

          {showSwitcher ? (
            <button
              type="button"
              data-testid="mobile-product-switcher-btn"
              aria-expanded={productSwitcherOpen}
              onClick={() => setProductSwitcherOpen((v) => !v)}
              className="min-h-[44px] px-2.5 rounded-lg hover:bg-[#F7F7F5] flex items-center gap-1.5 font-semibold text-[15px] text-[#18181B] min-w-0 cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-[#DF5A2B] shrink-0" />
              <span className="truncate">{getViewShortName(activeView)}</span>
              <ChevronDown className="w-4 h-4 text-[#71717A] shrink-0" />
            </button>
          ) : (
            <div className="flex items-center gap-1.5 font-semibold text-[15px] text-[#18181B] truncate min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#DF5A2B] shrink-0" />
              <span className="truncate">安巡智查 · {getViewShortName(activeView)}</span>
            </div>
          )}

          {activeView === 'legal' || (activeView === 'hazard' && canCreateHazard) ? (
            <button
              type="button"
              data-testid="mobile-new-query-btn"
              onClick={handleUnifiedNewAction}
              className="min-h-[44px] min-w-[44px] rounded-lg text-[#DF5A2B] hover:bg-[#FFF4F0] flex items-center justify-center cursor-pointer shrink-0"
              aria-label={activeView === 'legal' ? '新建查询' : '返回核查起点'}
            >
              <Plus className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-[44px] shrink-0" />
          )}

          {showSwitcher && productSwitcherOpen && renderProductSwitcherMenu('left-3 right-3')}
        </div>

        {/* Unauthorized / Missing Deep-Link Task Safe-Exit Banner (NEVER leaks restricted task data!) */}
        {unauthorizedTaskError && !restoringUrlTask ? (
          <div
            data-testid="unauthorized-task-screen"
            className="flex-1 min-h-0 flex items-center justify-center bg-[#F7F7F5] p-6"
          >
            <div className="max-w-[460px] w-full rounded-2xl border border-[#FDE68A] bg-white p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FFFBEB] text-[#92400E] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-[16.5px] font-semibold text-[#18181B]">无法打开该历史任务链接</h2>
                  <p className="text-[14px] text-[#52525B] leading-relaxed">
                    {unauthorizedTaskError}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="unauthorized-task-exit-btn"
                onClick={handleReturnToAccessibleArea}
                className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                返回{getViewDisplayName(activeView)}
              </button>
            </div>
          </div>
        ) : activeView === 'risk' ? (
          <RiskEmptyView entitlements={entitlements} onNavigateView={handleNavigateView} />
        ) : activeView === 'todo' ? (
          <PersonalTodoView
            entitlements={entitlements}
            hazardTasks={viewScopedTasks}
            localDisplaySummaryByTask={localDisplaySummaryByTask}
            onNavigateView={handleNavigateView}
            onSelectHazardTask={handleSelectRecentTask}
          />
        ) : (
          <div className="flex-1 min-h-0 overflow-hidden">
            <SwaWorkspaceShell
              entryKind={activeView === 'hazard' ? 'inspection' : 'query'}
              preferredInspectionTab={
                materialReviewModeTick >= 0 &&
                activeTask &&
                isTaskMaterialReviewMode(entitlementScopeSig, activeTask.id)
                  ? 'inventory'
                  : 'draft'
              }
              boundContext={
                activeView === 'hazard'
                  ? {
                      kind: 'inspection',
                      enterprise_id: entitlements.enterpriseId,
                      case_id: null,
                      item_id: null,
                      condition_version: null,
                    }
                  : undefined
              }
              onBackfillToLocalDraft={onBackfillToV3Draft}
              onSelectSavedTask={handleSelectRecentTask}
              onSwitchToInspectionRoute={() => {
                setActiveView('hazard');
                syncUrl('hazard', activeTaskRef.current?.id ?? null, 'push');
              }}
              onRequestNewInspection={handleUnifiedNewAction}
              emptyStateSlot={activeView === 'hazard' ? inspectionEmptySlot : undefined}
            />
          </div>
        )}
      </div>
    </div>
  );
};
