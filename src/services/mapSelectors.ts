import type { InspectionCase, InspectionItem } from '../types';
import type {
  BowtieControlNode,
  CommonCauseDecisionRecord,
  ConditionVersionRecord,
  EnterpriseGovernanceProgram,
  EnterpriseMapProfile,
  SavedAnalysisRecord,
  SpatialZoneNode,
} from '../types/proDomain';
import { DEEP_SCENE_WORKBENCHES } from '../data/enterpriseMapDemoData.ts';
import { isItemOverdue } from './metricsEngine.ts';

export interface DerivedZoneMetrics {
  zone: SpatialZoneNode;
  linkedItems: InspectionItem[];
  linkedCaseIds: string[];
  confirmedHazardCount: number;
  majorHazardCount: number;
  pendingClueCount: number;
  overdueCount: number;
  /** Strictly separates failed / pending-verify / effective / unrecorded controls! */
  failedControlCount: number;
  pendingVerifyControlCount: number;
  effectiveControlCount: number;
  controlStatusSummary: 'failed' | 'pending_verify' | 'verified_effective' | 'no_record';
  hasStaleAnalysisByCondition: boolean;
}

export interface DerivedEnterpriseMapSnapshot {
  enterpriseId: string;
  uniqueItemIds: string[];
  uniqueConfirmedCount: number;
  uniqueMajorCount: number;
  uniquePendingCount: number;
  uniqueOverdueCount: number;
  failedControlCount: number;
  pendingVerifyControlCount: number;
  unrecordedControlZoneCount: number;
  uncoveredZoneCount: number;
  zones: DerivedZoneMetrics[];
  isConditionChanged: boolean;
  staleAnalysisCount: number;
}

export interface ResolvedProgramItemView {
  itemId: string;
  found: boolean;
  caseId?: string;
  enterpriseName?: string;
  area: string;
  title: string;
  verificationLabel: string;
  severityLabel: string;
  governanceLabel: string;
  verificationStatus?: InspectionItem['verificationStatus'];
  governanceStatus?: InspectionItem['governanceStatus'];
  missingCount: number;
}

/**
 * Pure selector: resolves live control statuses for a scene by merging baseline Bowtie controls
 * with any persisted SavedAnalysisRecord verification overrides.
 */
export function resolveSceneBowtieControls(
  sceneId: string,
  analysisRecords: SavedAnalysisRecord[],
): BowtieControlNode[] {
  const scene = DEEP_SCENE_WORKBENCHES.find((s) => s.id === sceneId);
  if (!scene?.bowtie) return [];

  const latestBowtie = analysisRecords
    .filter((r) => r.sceneId === sceneId && r.toolKey === 'bowtie')
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))[0];

  if (!latestBowtie?.bowtieControlOverrides) {
    return scene.bowtie.controls;
  }

  return scene.bowtie.controls.map((ctrl) => {
    const override = latestBowtie.bowtieControlOverrides?.[ctrl.id];
    if (!override) return ctrl;
    return {
      ...ctrl,
      status: override.status,
      evidenceSummary: override.evidenceNote
        ? `${override.evidenceNote}（${override.verifier} · ${override.verifiedAt}）`
        : ctrl.evidenceSummary,
    };
  });
}

/**
 * Pure selector: computes Enterprise Hazard Map metrics and per-zone states LIVE from `cases`,
 * `analysisRecords`, and `conditionVersions`.
 *
 * Guarantees (Section 8.3):
 * 1. Deduplicated globally by stable `item.id` across zones and views.
 * 2. Modifying/confirming/excluding/rechecking any item in Ledger or Workbench IMMEDIATELY updates the Map.
 * 3. A zone with 0 control issues and NO control verification record is marked `'no_record'` (NEVER green "已核控制正常").
 */
export function computeEnterpriseMapSnapshot(
  profile: EnterpriseMapProfile,
  cases: InspectionCase[],
  analysisRecords: SavedAnalysisRecord[],
  conditionVersions: Record<string, ConditionVersionRecord>,
  asOfDate: string,
  visibleStage?: string,
): DerivedEnterpriseMapSnapshot {
  const enterpriseCases = cases.filter((c) => c.enterpriseId === profile.enterpriseId);
  const allEnterpriseItems: { item: InspectionItem; parentCase: InspectionCase }[] = [];
  for (const c of enterpriseCases) {
    for (const item of c.items) {
      allEnterpriseItems.push({ item, parentCase: c });
    }
  }

  const enterpriseConditionRecords = Object.values(conditionVersions).filter(
    (cv) => cv.enterpriseId === profile.enterpriseId,
  );
  const isConditionChanged = enterpriseConditionRecords.some((cv) => cv.isChangedFromBaseline);

  const staleAnalyses = analysisRecords.filter(
    (a) => a.enterpriseId === profile.enterpriseId && a.staleByConditionChange,
  );

  // Resolve scene-level controls for this enterprise
  const enterpriseScenes = DEEP_SCENE_WORKBENCHES.filter(
    (s) => s.enterpriseId === profile.enterpriseId,
  );
  const controlsByScene = new Map<string, BowtieControlNode[]>();
  for (const sc of enterpriseScenes) {
    controlsByScene.set(sc.id, resolveSceneBowtieControls(sc.id, analysisRecords));
  }

  const visibleZones = profile.spatialZones.filter((z) => {
    if (!profile.stages || !z.stageFilter || !visibleStage) return true;
    return z.stageFilter.includes(visibleStage);
  });

  const seenGlobalItemIds = new Map<string, InspectionItem>();
  let totalFailedControls = 0;
  let totalPendingControls = 0;
  let unrecordedZoneCount = 0;

  const derivedZones: DerivedZoneMetrics[] = visibleZones.map((zone) => {
    // Match items belonging to this zone either by explicit zoneId OR by explicit static linkedItemIds (for backward compatibility)
    const matchedEntries = allEnterpriseItems.filter(({ item, parentCase }) => {
      if (item.zoneId === zone.id) return true;
      if (!item.zoneId && parentCase.zoneId === zone.id) return true;
      if (zone.linkedItemIds.includes(item.id)) return true;
      return false;
    });

    // Deduplicate within zone by item.id
    const uniqueZoneItemsMap = new Map<string, InspectionItem>();
    const uniqueZoneCaseIds = new Set<string>();
    for (const { item, parentCase } of matchedEntries) {
      uniqueZoneItemsMap.set(item.id, item);
      uniqueZoneCaseIds.add(parentCase.id);
      seenGlobalItemIds.set(item.id, item);
    }
    const zoneItems = Array.from(uniqueZoneItemsMap.values());

    // Active confirmed hazards (not yet closed? Or all confirmed items — keep consistent with metricsEngine: count confirmed items, track active vs closed!)
    const confirmedItems = zoneItems.filter((i) => i.verificationStatus === 'confirmed');
    const activeConfirmedItems = confirmedItems.filter(
      (i) => i.governanceStatus !== 'recheck_passed',
    );
    const majorItems = activeConfirmedItems.filter((i) => i.severity === 'major');
    const pendingItems = zoneItems.filter(
      (i) =>
        i.verificationStatus === 'pending_verification' ||
        i.verificationStatus === 'needs_evidence',
    );
    const overdueItems = zoneItems.filter((i) => isItemOverdue(i, asOfDate));

    // Resolve controls for this zone
    const sceneControls = zone.linkedSceneId ? controlsByScene.get(zone.linkedSceneId) || [] : [];
    let failedControlCount = 0;
    let pendingVerifyControlCount = 0;
    let effectiveControlCount = 0;

    if (sceneControls.length > 0 && zone.hasControlVerificationRecord !== false) {
      for (const ctrl of sceneControls) {
        if (ctrl.status === 'failed') failedControlCount += 1;
        else if (ctrl.status === 'pending_verify') pendingVerifyControlCount += 1;
        else if (ctrl.status === 'effective') effectiveControlCount += 1;
      }
    } else if (zone.hasControlVerificationRecord) {
      pendingVerifyControlCount = zone.keyControlIssueCount;
    }

    let controlStatusSummary: DerivedZoneMetrics['controlStatusSummary'] = 'no_record';
    if (zone.isUncovered) {
      controlStatusSummary = 'no_record';
    } else if (failedControlCount > 0) {
      controlStatusSummary = 'failed';
    } else if (pendingVerifyControlCount > 0) {
      controlStatusSummary = 'pending_verify';
    } else if (effectiveControlCount > 0 && zone.hasControlVerificationRecord) {
      controlStatusSummary = 'verified_effective';
    } else {
      controlStatusSummary = 'no_record';
      unrecordedZoneCount += 1;
    }

    totalFailedControls += failedControlCount;
    totalPendingControls += pendingVerifyControlCount;

    const hasStaleAnalysisByCondition =
      Boolean(zone.affectedByConditionChange && isConditionChanged) ||
      staleAnalyses.some((a) => a.sceneId === zone.linkedSceneId);

    return {
      zone,
      linkedItems: zoneItems,
      linkedCaseIds: Array.from(uniqueZoneCaseIds),
      confirmedHazardCount: activeConfirmedItems.length,
      majorHazardCount: majorItems.length,
      pendingClueCount: pendingItems.length,
      overdueCount: overdueItems.length,
      failedControlCount,
      pendingVerifyControlCount,
      effectiveControlCount,
      controlStatusSummary,
      hasStaleAnalysisByCondition,
    };
  });

  // Also include any enterprise items not bound to a specific zone so enterprise totals ALWAYS reconcile with Ledger!
  for (const { item } of allEnterpriseItems) {
    seenGlobalItemIds.set(item.id, item);
  }

  const uniqueItems = Array.from(seenGlobalItemIds.values());
  const activeConfirmedUnique = uniqueItems.filter(
    (i) => i.verificationStatus === 'confirmed' && i.governanceStatus !== 'recheck_passed',
  );
  const majorUnique = activeConfirmedUnique.filter((i) => i.severity === 'major');
  const pendingUnique = uniqueItems.filter(
    (i) =>
      i.verificationStatus === 'pending_verification' ||
      i.verificationStatus === 'needs_evidence',
  );
  const overdueUnique = uniqueItems.filter((i) => isItemOverdue(i, asOfDate));

  // Deduplicate scene-level control counts at enterprise level (don't double-count shared scene across 2 zones)
  let entFailedCtrl = 0;
  let entPendingCtrl = 0;
  for (const ctrls of controlsByScene.values()) {
    for (const c of ctrls) {
      if (c.status === 'failed') entFailedCtrl += 1;
      else if (c.status === 'pending_verify') entPendingCtrl += 1;
    }
  }
  if (controlsByScene.size === 0) {
    entFailedCtrl = totalFailedControls;
    entPendingCtrl = totalPendingControls;
  }

  return {
    enterpriseId: profile.enterpriseId,
    uniqueItemIds: Array.from(seenGlobalItemIds.keys()),
    uniqueConfirmedCount: activeConfirmedUnique.length,
    uniqueMajorCount: majorUnique.length,
    uniquePendingCount: pendingUnique.length,
    uniqueOverdueCount: overdueUnique.length,
    failedControlCount: entFailedCtrl,
    pendingVerifyControlCount: entPendingCtrl,
    unrecordedControlZoneCount: unrecordedZoneCount,
    uncoveredZoneCount: visibleZones.filter((z) => z.isUncovered).length,
    zones: derivedZones,
    isConditionChanged,
    staleAnalysisCount: staleAnalyses.length,
  };
}

/**
 * Pure selector (F04 FIX): derives linked item views for any EnterpriseGovernanceProgram LIVE from `cases`.
 * Guarantees identical IDs always display identical titles, areas, verification & recheck statuses across all views.
 */
export function resolveProgramLinkedItems(
  program: EnterpriseGovernanceProgram,
  cases: InspectionCase[],
): ResolvedProgramItemView[] {
  const itemLookup = new Map<string, { item: InspectionItem; parentCase: InspectionCase }>();
  for (const c of cases) {
    for (const item of c.items) {
      itemLookup.set(item.id, { item, parentCase: c });
    }
  }

  return program.linkedOriginalItemIds.map((itemId) => {
    const match = itemLookup.get(itemId);
    if (!match) {
      return {
        itemId,
        found: false,
        area: '未匹配到原检查单',
        title: `关联分项 ${itemId} 不存在或已被移除（请重新关联）`,
        verificationLabel: '链接失效',
        severityLabel: '未知',
        governanceLabel: '待核查关联',
        missingCount: 0,
      };
    }

    const { item, parentCase } = match;
    const verificationLabel =
      item.verificationStatus === 'confirmed'
        ? '已确认成立'
        : item.verificationStatus === 'excluded'
          ? '已排除'
          : item.verificationStatus === 'duplicate'
            ? '重复线索'
            : item.verificationStatus === 'needs_evidence'
              ? '需补证'
              : '待核查';

    const severityLabel =
      item.severity === 'major'
        ? '重大隐患'
        : item.severity === 'general'
          ? '一般隐患'
          : '级别待定';

    const governanceLabel =
      item.verificationStatus !== 'confirmed'
        ? '未入整改'
        : item.governanceStatus === 'recheck_passed'
          ? '复查通过'
          : item.governanceStatus === 'submitted_for_recheck'
            ? '已反馈·待复查'
            : item.governanceStatus === 'returned'
              ? '退回重改'
              : '整改中';

    return {
      itemId: item.id,
      found: true,
      caseId: parentCase.id,
      enterpriseName: parentCase.enterpriseName,
      area: parentCase.areaOrUnit,
      title: item.title,
      verificationLabel,
      severityLabel,
      governanceLabel,
      verificationStatus: item.verificationStatus,
      governanceStatus: item.governanceStatus,
      missingCount: item.missingConditions.length,
    };
  });
}

/**
 * Pure guard (F03 FIX): validates case lookup strictly within optional enterprise scope.
 * Never silently returns another enterprise's cases[0]!
 */
export function resolveValidatedCase(
  cases: InspectionCase[],
  targetCaseId: string | null,
  expectedEnterpriseId?: string,
): { targetCase: InspectionCase | null; errorReason?: string } {
  if (!targetCaseId) {
    return { targetCase: null };
  }
  const found = cases.find((c) => c.id === targetCaseId) || null;
  if (!found) {
    return {
      targetCase: null,
      errorReason: `关联检查单 ${targetCaseId} 不存在或未建立，系统未自动跳转至其他企业事项。`,
    };
  }
  if (expectedEnterpriseId && found.enterpriseId !== expectedEnterpriseId) {
    return {
      targetCase: null,
      errorReason: `检查单 ${targetCaseId} 归属企业与当前企业范围不一致，已阻止跨企业打开。`,
    };
  }
  return { targetCase: found };
}

/**
 * Helper: resolves common-cause decision record for a given relation key.
 */
export function getRelationDecision(
  decisions: Record<string, CommonCauseDecisionRecord>,
  relationKey: string,
): CommonCauseDecisionRecord | null {
  return decisions[relationKey] || null;
}
