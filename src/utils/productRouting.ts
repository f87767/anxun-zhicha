import type { Ref, Task } from '../types/swaProtocol.ts';
import {
  ORDERED_PRODUCTS,
  PRODUCT_META,
  type ProductEntitlementSnapshot,
  type ProductKey,
  type ShellViewKey,
} from '../types/productShell.ts';

/**
 * Section 01 Pure Product Routing, Entitlement Gating, Legacy Deep-Link & Scope Isolation Engine.
 *
 * Enforces:
 * - Product visibility & authorization ALWAYS take precedence over URL parameters.
 * - SWA-4.1 session initialization (`shouldInitializeSwaSession`) runs ONLY when `hazard` or `legal`
 *   is authorized (so C01 Risk-only, loading, error, or unsubscribed NEVER pull SWA mixed history!).
 * - Legacy `/work/?entry=query|inspection&task=...` and bare `?task=...` links resolve cleanly,
 *   auto-correcting mismatched entry/product ONLY after verifying task ownership/kind against entitlements.
 * - Cross-product quick draft is strictly restricted to valid Legal results when both Q & H + create right exist.
 * - Enterprise & user scoped storage keys prevent cross-enterprise provenance reuse.
 */

export interface ParsedUrlRoute {
  requestedView: ShellViewKey | null;
  invalidViewParam: boolean;
  rawProductParam: string | null;
  rawEntryParam: string | null;
  taskId: string | null;
}

export type RouteAccessDecision =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'unsubscribed'; message: string }
  | {
      state: 'denied';
      requestedView: ShellViewKey | null;
      reason: string;
      fallbackView: ShellViewKey | null;
    }
  | {
      state: 'allowed';
      activeView: ShellViewKey;
      pendingTaskId: string | null;
    };

export interface TaskEntitlementCheck {
  allowed: boolean;
  targetView: 'legal' | 'hazard';
  reason: string | null;
}

export function getEnabledProducts(ent: ProductEntitlementSnapshot): ProductKey[] {
  if (ent.status !== 'ready') return [];
  return ORDERED_PRODUCTS.filter((k) => Boolean(ent.products[k]));
}

export function canAccessPersonalTodo(ent: ProductEntitlementSnapshot): boolean {
  return (
    ent.source === 'entitled' &&
    ent.status === 'ready' &&
    ent.products.risk &&
    ent.products.hazard
  );
}

/**
 * Gate for initializing SWA-4.1 transport (`/capabilities`, `/state`, task history).
 * CRITICAL (01-A & 01-D): Risk-only (C01), loading, error, or unsubscribed MUST return `false`
 * so zero SWA task history or capabilities requests fire!
 */
export function shouldInitializeSwaSession(ent: ProductEntitlementSnapshot): boolean {
  if (ent.status !== 'ready') return false;
  return Boolean(ent.products.hazard || ent.products.legal);
}

export function isViewAllowed(ent: ProductEntitlementSnapshot, view: ShellViewKey): boolean {
  if (ent.status !== 'ready') return false;
  if (view === 'todo') return canAccessPersonalTodo(ent);
  return Boolean(ent.products[view]);
}

export function getDefaultLandingView(ent: ProductEntitlementSnapshot): ShellViewKey | null {
  if (ent.status !== 'ready') return null;
  if (ent.source === 'legacy_compat') {
    return ent.products.legal ? 'legal' : ent.products.hazard ? 'hazard' : null;
  }
  if (canAccessPersonalTodo(ent)) return 'todo';
  if (ent.products.hazard) return 'hazard';
  if (ent.products.risk) return 'risk';
  if (ent.products.legal) return 'legal';
  return null;
}

export function shouldShowProductSwitcher(ent: ProductEntitlementSnapshot): boolean {
  return getEnabledProducts(ent).length > 1;
}

export function viewToSwaKind(view: ShellViewKey): 'query' | 'inspection' | null {
  if (view === 'legal') return 'query';
  if (view === 'hazard') return 'inspection';
  return null;
}

export function swaKindToView(kind: 'query' | 'inspection'): 'legal' | 'hazard' {
  return kind === 'query' ? 'legal' : 'hazard';
}

export function getViewDisplayName(view: ShellViewKey): string {
  if (view === 'todo') return '个人待办';
  return PRODUCT_META[view].name;
}

export function getViewShortName(view: ShellViewKey): string {
  if (view === 'todo') return '个人待办';
  return PRODUCT_META[view].shortName;
}

export function parseUrlRoute(search: string): ParsedUrlRoute {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const rawProductParam = params.get('product');
  const rawEntryParam = params.get('entry');
  const rawTask = params.get('task');
  const taskId = rawTask && rawTask.trim() ? rawTask.trim() : null;

  if (rawProductParam !== null && rawProductParam.trim() !== '') {
    const norm = rawProductParam.trim().toLowerCase();
    if (norm === 'todo' || norm === 'risk' || norm === 'hazard' || norm === 'legal') {
      return {
        requestedView: norm,
        invalidViewParam: false,
        rawProductParam,
        rawEntryParam,
        taskId,
      };
    }
    return {
      requestedView: null,
      invalidViewParam: true,
      rawProductParam,
      rawEntryParam,
      taskId,
    };
  }

  if (rawEntryParam !== null && rawEntryParam.trim() !== '') {
    const norm = rawEntryParam.trim().toLowerCase();
    if (norm === 'query') {
      return {
        requestedView: 'legal',
        invalidViewParam: false,
        rawProductParam,
        rawEntryParam,
        taskId,
      };
    }
    if (norm === 'inspection') {
      return {
        requestedView: 'hazard',
        invalidViewParam: false,
        rawProductParam,
        rawEntryParam,
        taskId,
      };
    }
    return {
      requestedView: null,
      invalidViewParam: true,
      rawProductParam,
      rawEntryParam,
      taskId,
    };
  }

  return {
    requestedView: null,
    invalidViewParam: false,
    rawProductParam,
    rawEntryParam,
    taskId,
  };
}

/**
 * Evaluates URL route strictly against current entitlements.
 * NEVER falls back to legacy compatibility when formal entitlements report error/unsubscribed/denied!
 */
export function evaluateRouteAccess(
  ent: ProductEntitlementSnapshot,
  parsed: ParsedUrlRoute,
): RouteAccessDecision {
  if (ent.status === 'loading') {
    return { state: 'loading' };
  }
  if (ent.status === 'error') {
    return {
      state: 'error',
      message: ent.errorMessage || '产品开通范围与权限读取失败，已阻止进入未确认页面。',
    };
  }
  const enabled = getEnabledProducts(ent);
  if (ent.status === 'unsubscribed' || enabled.length === 0) {
    return {
      state: 'unsubscribed',
      message: ent.errorMessage || '当前企业或账号暂未开通任何安巡智查产品模块。',
    };
  }

  const fallbackView = getDefaultLandingView(ent);

  if (parsed.invalidViewParam) {
    return {
      state: 'denied',
      requestedView: null,
      reason: `链接指定的入口（${parsed.rawProductParam || parsed.rawEntryParam}）无效或不在当前开通范围内。`,
      fallbackView,
    };
  }

  if (parsed.requestedView && !isViewAllowed(ent, parsed.requestedView)) {
    return {
      state: 'denied',
      requestedView: parsed.requestedView,
      reason: `当前企业或账号未开通「${getViewDisplayName(parsed.requestedView)}」或无访问权限。`,
      fallbackView,
    };
  }

  if (parsed.taskId && !shouldInitializeSwaSession(ent)) {
    return {
      state: 'denied',
      requestedView: parsed.requestedView,
      reason: '当前开通范围不包含法规或隐患助手服务，无法恢复该历史任务链接。',
      fallbackView,
    };
  }

  // If bare `?task=<id>` with no requestedView, temporarily pick an allowed SWA view while restoring
  // so restoringUrlTask guards display until server returns exact `task.context.kind`!
  let activeView: ShellViewKey = parsed.requestedView || fallbackView!;
  if (!parsed.requestedView && parsed.taskId) {
    if (ent.products.hazard && !ent.products.legal) {
      activeView = 'hazard';
    } else if (ent.products.legal && !ent.products.hazard) {
      activeView = 'legal';
    }
  }

  return {
    state: 'allowed',
    activeView,
    pendingTaskId: parsed.taskId,
  };
}

/**
 * Verifies a server-returned SWA task against current entitlements AND enterprise boundary
 * before displaying its content. Prevents leaking unauthorized product or cross-enterprise tasks (A01)!
 */
export function reconcileLoadedTaskWithEntitlement(
  ent: ProductEntitlementSnapshot,
  task: Pick<Task, 'id' | 'context'>,
): TaskEntitlementCheck {
  const targetView = swaKindToView(task.context.kind);
  if (ent.status !== 'ready') {
    return {
      allowed: false,
      targetView,
      reason: '权限状态未就绪，已隔离任务内容。',
    };
  }
  if (!isViewAllowed(ent, targetView)) {
    return {
      allowed: false,
      targetView,
      reason:
        task.context.kind === 'query'
          ? '该历史链接属于法规查询会话，当前开通范围未包含「法规查询助手」，已拦截访问。'
          : '该历史链接属于隐患核查任务，当前开通范围未包含「隐患排查治理」，已拦截访问。',
    };
  }
  // A01 FIX: Strict enterprise ownership verification in formal entitled mode!
  if (ent.source === 'entitled' && ent.enterpriseId) {
    const taskOrg = task.context.enterprise_id;
    if (task.context.kind === 'inspection') {
      if (!taskOrg || taskOrg !== ent.enterpriseId) {
        return {
          allowed: false,
          targetView,
          reason: '该历史核查任务不属于当前企业范围，已拦截访问并保持企业数据隔离。',
        };
      }
    } else if (taskOrg && taskOrg !== ent.enterpriseId) {
      return {
        allowed: false,
        targetView,
        reason: '该历史查询会话不属于当前企业范围，已拦截访问并保持企业数据隔离。',
      };
    }
  }
  return {
    allowed: true,
    targetView,
    reason: null,
  };
}

const NON_REGULATION_ATTACHMENT_CATEGORIES = new Set([
  '现场记录',
  '企业制度',
  '分工材料',
  '其他资料',
]);

const DISQUALIFIED_LEGAL_TRANSFER_PATTERN =
  /草案|征求意见稿|讨论稿|未签字|内部纪要|会议纪要|事故通报|典型案例|警示案例|企业内部/;

/**
 * A07 FIX: Strict qualification check for cross-product Legal -> Hazard transfer.
 * ONLY verifiable regulation/standard/official-guidance citations with valid full/excerpt text qualify;
 * task-uploaded attachments, drafts, cases, clues, or invalidated refs NEVER qualify!
 */
export function isQualifiedLegalTransferRef(ref: Ref): boolean {
  if (!ref || !ref.valid) return false;
  if (ref.grade !== 'full' && ref.grade !== 'excerpt') return false;
  if (ref.source_id && ref.source_id.trim().length > 0) return false;
  const cat = (ref.category || '').trim();
  if (NON_REGULATION_ATTACHMENT_CATEGORIES.has(cat)) return false;
  const combined = `${ref.title || ''} ${ref.version || ''} ${cat} ${ref.restriction || ''}`;
  if (DISQUALIFIED_LEGAL_TRANSFER_PATTERN.test(combined)) return false;
  return Boolean((ref.title || '').trim());
}

export function filterQualifiedLegalTransferRefs(refs: Ref[]): Ref[] {
  return (refs || []).filter(isQualifiedLegalTransferRef);
}

/**
 * Strict gate for cross-product quick draft ("转入隐患核查"):
 * - ONLY inside Legal Query product (`currentView === 'legal'`)
 * - Requires BOTH Legal & Hazard enabled + `hazardCreate` + `crossDraftToHazard`
 * - Requires at least one valid citation (`hasValidRefs === true`)
 * - Disabled on conservative read-only or unknown result kinds
 * Checked at BOTH render time AND click handler!
 */
export function canShowCrossProductHazardDraft(params: {
  entitlements: ProductEntitlementSnapshot;
  currentView: ShellViewKey;
  hasValidRefs: boolean;
  isConservativeReadOnly?: boolean;
  isUnknownKind?: boolean;
}): boolean {
  if (params.currentView !== 'legal') return false;
  if (params.entitlements.status !== 'ready') return false;
  if (!params.entitlements.products.legal || !params.entitlements.products.hazard) return false;
  if (
    !params.entitlements.permissions.hazardCreate ||
    !params.entitlements.permissions.crossDraftToHazard
  ) {
    return false;
  }
  if (!params.hasValidRefs) return false;
  if (params.isConservativeReadOnly || params.isUnknownKind) return false;
  return true;
}

/**
 * Builds canonical URL preserving `/work/` base path & legacy compatibility:
 * - In `legacy_compat`: writes `?entry=query|inspection` (+ `task` if set)
 * - In `entitled`: writes `?product=todo|risk|hazard|legal` (+ `task` ONLY on `hazard`/`legal`)
 */
export function buildCanonicalUrl(
  currentHref: string,
  params: {
    view: ShellViewKey;
    taskId: string | null;
    isLegacyCompat: boolean;
  },
): string {
  const url = new URL(currentHref);
  if (params.isLegacyCompat) {
    url.searchParams.delete('product');
    const legacyEntry = params.view === 'hazard' ? 'inspection' : 'query';
    url.searchParams.set('entry', legacyEntry);
  } else {
    url.searchParams.delete('entry');
    url.searchParams.set('product', params.view);
  }

  const allowsTaskParam = params.view === 'hazard' || params.view === 'legal';
  if (allowsTaskParam && params.taskId) {
    url.searchParams.set('task', params.taskId);
  } else {
    url.searchParams.delete('task');
  }
  return url.toString();
}

/**
 * Enterprise + user scoped provenance key preventing cross-enterprise transfer reuse (01-D).
 */
export function buildEntitlementScopeSignature(ent: ProductEntitlementSnapshot): string {
  const src = ent.source;
  const org = (ent.enterpriseId || 'default').trim();
  const usr = (ent.userId || 'anon').trim();
  return `${src}::${org}::${usr}`;
}

export function buildScopedTransferKey(
  ent: ProductEntitlementSnapshot,
  targetTaskId: string,
): string {
  return `${buildEntitlementScopeSignature(ent)}::${targetTaskId}`;
}
