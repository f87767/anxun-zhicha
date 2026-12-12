import type { BusinessMetrics, InspectionCase, InspectionItem } from '../types';

export const DEMO_TODAY = '2026-12-12';

/**
 * Pure predicate: An inspection case is closed ONLY when:
 * 1. It has at least 1 item, AND
 * 2. Every item has a finalized verification outcome (no pending_verification / needs_evidence), AND
 * 3. Every confirmed hazard item has governanceStatus === 'recheck_passed'.
 */
export function isCaseClosed(c: InspectionCase): boolean {
  if (c.items.length === 0) return false;
  const allVerified = c.items.every(
    (it) =>
      it.verificationStatus === 'confirmed' ||
      it.verificationStatus === 'excluded' ||
      it.verificationStatus === 'duplicate',
  );
  if (!allVerified) return false;
  const confirmed = c.items.filter((it) => it.verificationStatus === 'confirmed');
  return confirmed.every((it) => it.governanceStatus === 'recheck_passed');
}

/**
 * Overdue is computed dynamically from dueDate and current governance status — NEVER overwrites status!
 */
export function isItemOverdue(item: InspectionItem, asOfDate: string = DEMO_TODAY): boolean {
  if (item.verificationStatus !== 'confirmed') return false;
  if (item.governanceStatus === 'recheck_passed' || item.governanceStatus === 'not_applicable') {
    return false;
  }
  if (!item.dueDate) return false;
  return item.dueDate < asOfDate;
}

export function getCaseDisplayStatus(c: InspectionCase, asOfDate: string = DEMO_TODAY): {
  label: string;
  tone: 'emerald' | 'crimson' | 'orange' | 'slate';
  hasOverdue: boolean;
} {
  const hasOverdue = c.items.some((it) => isItemOverdue(it, asOfDate));
  if (isCaseClosed(c)) {
    return { label: '整单已办结', tone: 'emerald', hasOverdue: false };
  }
  const pendingCount = c.items.filter(
    (it) => it.verificationStatus === 'pending_verification' || it.verificationStatus === 'needs_evidence',
  ).length;
  const returnedCount = c.items.filter(
    (it) => it.verificationStatus === 'confirmed' && it.governanceStatus === 'returned',
  ).length;
  const waitingRecheckCount = c.items.filter(
    (it) => it.verificationStatus === 'confirmed' && it.governanceStatus === 'submitted_for_recheck',
  ).length;

  if (returnedCount > 0) {
    return { label: `退回重改 (${returnedCount}项)`, tone: 'crimson', hasOverdue };
  }
  if (pendingCount > 0) {
    return { label: `待核查 (${pendingCount}项)`, tone: 'orange', hasOverdue };
  }
  if (waitingRecheckCount > 0) {
    return { label: `待复查 (${waitingRecheckCount}项)`, tone: 'orange', hasOverdue };
  }
  return { label: '整改治理中', tone: 'slate', hasOverdue };
}

/**
 * Exact, reconcilable business metrics — ZERO static offsets, ZERO mixed denominators.
 * Drafts and pre-checklists are NOT passed into this function and NEVER affect statistics.
 */
export function computeBusinessMetrics(
  cases: InspectionCase[],
  scopeLabel: string = '当前筛选范围（全部行业 · 全部主体）',
  asOfDate: string = DEMO_TODAY,
): BusinessMetrics {
  const totalCases = cases.length;
  const closedCases = cases.filter((c) => isCaseClosed(c)).length;
  const caseClosureRatePct =
    totalCases > 0 ? Math.round((closedCases / totalCases) * 1000) / 10 : null;

  const allItems = cases.flatMap((c) => c.items);
  const totalItems = allItems.length;

  const pendingVerificationItems = allItems.filter(
    (it) => it.verificationStatus === 'pending_verification' || it.verificationStatus === 'needs_evidence',
  ).length;

  const excludedOrDuplicateItems = allItems.filter(
    (it) => it.verificationStatus === 'excluded' || it.verificationStatus === 'duplicate',
  ).length;

  const confirmedItems = allItems.filter((it) => it.verificationStatus === 'confirmed');
  const confirmedHazardItems = confirmedItems.length;
  const confirmedMajorItems = confirmedItems.filter((it) => it.severity === 'major').length;
  const confirmedGeneralItems = confirmedItems.filter((it) => it.severity === 'general').length;

  const closedConfirmedItems = confirmedItems.filter(
    (it) => it.governanceStatus === 'recheck_passed',
  ).length;

  const rectifyingOrReturnedItems = confirmedItems.filter(
    (it) => it.governanceStatus !== 'recheck_passed',
  ).length;

  const hazardClosureRatePct =
    confirmedHazardItems > 0
      ? Math.round((closedConfirmedItems / confirmedHazardItems) * 1000) / 10
      : null;

  const overdueConfirmedItems = confirmedItems.filter((it) => isItemOverdue(it, asOfDate)).length;

  return {
    scopeLabel,
    asOfDate,
    totalCases,
    closedCases,
    caseClosureRatePct,
    totalItems,
    pendingVerificationItems,
    excludedOrDuplicateItems,
    confirmedHazardItems,
    confirmedMajorItems,
    confirmedGeneralItems,
    rectifyingOrReturnedItems,
    closedConfirmedItems,
    hazardClosureRatePct,
    overdueConfirmedItems,
  };
}
