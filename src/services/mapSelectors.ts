import type { InspectionCase, InspectionItem } from '../types';
import type {
  BowtieControlNode,
  CommonCauseDecisionRecord,
  ConditionVersionRecord,
  EnterpriseGovernanceProgram,
  EnterpriseInsightItem,
  EnterpriseMapProfile,
  SavedAnalysisRecord,
  SpatialZoneNode,
} from '../types/proDomain';
import { DEEP_SCENE_WORKBENCHES } from '../data/enterpriseMapDemoData.ts';
import { isItemOverdue } from './metricsEngine.ts';

export interface ResolvedBowtieControlNode extends BowtieControlNode {
  /** True when prior effective status was suspended due to an operating condition upgrade (P0-05) */
  suspendedByConditionChange?: boolean;
  priorVersionNote?: string;
}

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
  controlStatusSummary:
    | 'failed'
    | 'pending_recheck_condition'
    | 'pending_verify'
    | 'verified_effective'
    | 'no_record';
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
  /** P1-07 FIX: Enterprise items not yet bound to any spatial zone — ensures zones + unlocatedItems === uniqueItemIds! */
  unlocatedItems: InspectionItem[];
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
 * Pure selector (P0-05 FIX): resolves live control statuses for a scene by merging baseline Bowtie controls
 * with persisted SavedAnalysisRecord verification overrides AND active ConditionVersionRecord!
 *
 * CRITICAL RULE (P0-05):
 * - When a scene's condition has changed from baseline (e.g. v1 -> v2), ANY prior saved record whose
 *   `staleByConditionChange === true` OR `conditionVersion !== currentVersion` is historical-only.
 * - Previously 'effective' controls MUST exit 'effective' status and downgrade to 'pending_verify'
 *   with `suspendedByConditionChange: true` until re-verified under the CURRENT condition version!
 */
export function resolveSceneBowtieControls(
  sceneId: string,
  analysisRecords: SavedAnalysisRecord[],
  conditionVersions?: Record<string, ConditionVersionRecord>,
): ResolvedBowtieControlNode[] {
  const scene = DEEP_SCENE_WORKBENCHES.find((s) => s.id === sceneId);
  if (!scene?.bowtie) return [];

  const condRecord = conditionVersions?.[sceneId];
  const currentVersion = condRecord?.versionLabel || 'v1';
  const conditionChanged = Boolean(condRecord?.isChangedFromBaseline);

  const sceneBowties = analysisRecords
    .filter((r) => r.sceneId === sceneId && r.toolKey === 'bowtie')
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));

  // Prefer a non-stale record matching current condition version; otherwise fall back to latest historical for reference only
  const currentVersionRecord = sceneBowties.find(
    (r) => !r.staleByConditionChange && r.conditionVersion === currentVersion,
  );
  const latestAnyRecord = sceneBowties[0];

  const merged: ResolvedBowtieControlNode[] = scene.bowtie.controls.map((ctrl) => {
    // 1. If we have a fresh verified record under the CURRENT condition version, honor it!
    if (currentVersionRecord?.bowtieControlOverrides?.[ctrl.id]) {
      const ov = currentVersionRecord.bowtieControlOverrides[ctrl.id];
      return {
        ...ctrl,
        status: ov.status,
        evidenceSummary: ov.evidenceNote
          ? `${ov.evidenceNote}（${ov.verifier} · ${ov.verifiedAt} · 工况 ${currentVersionRecord.conditionVersion}）`
          : ctrl.evidenceSummary,
        suspendedByConditionChange: false,
      };
    }

    // 2. If condition has changed and NO re-verification exists for the current version:
    if (conditionChanged) {
      const priorOv = latestAnyRecord?.bowtieControlOverrides?.[ctrl.id];
      const priorStatus = priorOv?.status ?? ctrl.status;
      if (priorStatus === 'effective') {
        return {
          ...ctrl,
          status: 'pending_verify',
          suspendedByConditionChange: true,
          priorVersionNote: `历史工况 ${latestAnyRecord?.conditionVersion || 'v1'} 曾记有效，现因工况变更为 ${currentVersion} 暂停有效状态，待新证据复核`,
          evidenceSummary: `【工况变更待复核】原 ${latestAnyRecord?.conditionVersion || 'v1'} 有效结论仅供历史比对，需在 ${currentVersion} 下补证复核`,
        };
      }
      return {
        ...ctrl,
        status: priorStatus,
        suspendedByConditionChange: priorStatus === 'pending_verify',
        priorVersionNote: priorOv
          ? `历史记录（${latestAnyRecord?.conditionVersion}）：${priorOv.evidenceNote}`
          : undefined,
      };
    }

    // 3. Baseline condition (no change): apply latest non-stale override if any
    if (latestAnyRecord && !latestAnyRecord.staleByConditionChange && latestAnyRecord.bowtieControlOverrides?.[ctrl.id]) {
      const ov = latestAnyRecord.bowtieControlOverrides[ctrl.id];
      return {
        ...ctrl,
        status: ov.status,
        evidenceSummary: ov.evidenceNote
          ? `${ov.evidenceNote}（${ov.verifier} · ${ov.verifiedAt}）`
          : ctrl.evidenceSummary,
      };
    }

    return { ...ctrl };
  });

  return merged;
}

/**
 * Pure selector (F06 + P0-05 + P1-07 FIX): computes Enterprise Hazard Map metrics and per-zone states LIVE
 * from `cases`, `analysisRecords`, and `conditionVersions`.
 *
 * Guarantees:
 * 1. Deduplicated globally by stable `item.id` across zones, unlocatedItems, and views.
 * 2. Unaffected zones are NOT reset when another zone/scene undergoes an operating condition change.
 * 3. Affected zones whose controls are suspended by condition change show `'pending_recheck_condition'`
 *    (NEVER simultaneously showing "已核控制有效" and "工况变更待复核"!).
 * 4. Items without a matching zoneId appear in `unlocatedItems`, so `zones ∪ unlocatedItems === uniqueItemIds`.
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

  // Resolve scene-level controls using P0-05 condition-aware resolver
  const enterpriseScenes = DEEP_SCENE_WORKBENCHES.filter(
    (s) => s.enterpriseId === profile.enterpriseId,
  );
  const controlsByScene = new Map<string, ResolvedBowtieControlNode[]>();
  const sceneStillPendingRecheck = new Map<string, boolean>();
  for (const sc of enterpriseScenes) {
    const resolved = resolveSceneBowtieControls(sc.id, analysisRecords, conditionVersions);
    controlsByScene.set(sc.id, resolved);
    const cond = conditionVersions[sc.id];
    const hasFreshCurrentRec = analysisRecords.some(
      (r) =>
        r.sceneId === sc.id &&
        r.toolKey === 'bowtie' &&
        !r.staleByConditionChange &&
        r.conditionVersion === (cond?.versionLabel || 'v1'),
    );
    const anySuspended = resolved.some((c) => c.suspendedByConditionChange);
    sceneStillPendingRecheck.set(
      sc.id,
      Boolean((cond?.isChangedFromBaseline && !hasFreshCurrentRec) || anySuspended),
    );
  }

  const visibleZones = profile.spatialZones.filter((z) => {
    if (!profile.stages || !z.stageFilter || !visibleStage) return true;
    return z.stageFilter.includes(visibleStage);
  });

  const locatedItemIds = new Set<string>();
  const seenGlobalItemIds = new Map<string, InspectionItem>();
  let totalFailedControls = 0;
  let totalPendingControls = 0;
  let unrecordedZoneCount = 0;

  const derivedZones: DerivedZoneMetrics[] = visibleZones.map((zone) => {
    const matchedEntries = allEnterpriseItems.filter(({ item, parentCase }) => {
      if (item.zoneId === zone.id) return true;
      if (!item.zoneId && parentCase.zoneId === zone.id) return true;
      if (zone.linkedItemIds.includes(item.id)) return true;
      return false;
    });

    const uniqueZoneItemsMap = new Map<string, InspectionItem>();
    const uniqueZoneCaseIds = new Set<string>();
    for (const { item, parentCase } of matchedEntries) {
      uniqueZoneItemsMap.set(item.id, item);
      uniqueZoneCaseIds.add(parentCase.id);
      locatedItemIds.add(item.id);
      seenGlobalItemIds.set(item.id, item);
    }
    const zoneItems = Array.from(uniqueZoneItemsMap.values());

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

    const sceneControls = zone.linkedSceneId ? controlsByScene.get(zone.linkedSceneId) || [] : [];
    const zonePendingConditionRecheck = Boolean(
      zone.linkedSceneId && sceneStillPendingRecheck.get(zone.linkedSceneId),
    );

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
    } else if (zonePendingConditionRecheck) {
      // P0-05 FIX: Never return 'verified_effective' while the zone's condition change is pending recheck!
      controlStatusSummary = 'pending_recheck_condition';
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
      zonePendingConditionRecheck ||
      Boolean(zone.affectedByConditionChange && isConditionChanged && zonePendingConditionRecheck);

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

  // P1-07 FIX: Collect every enterprise item NOT matched to any spatial zone so totals reconcile 100%!
  const unlocatedItems: InspectionItem[] = [];
  for (const { item } of allEnterpriseItems) {
    seenGlobalItemIds.set(item.id, item);
    if (!locatedItemIds.has(item.id)) {
      unlocatedItems.push(item);
    }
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
    unlocatedItems,
    isConditionChanged,
    staleAnalysisCount: staleAnalyses.length,
  };
}

/**
 * Pure selector (P1-08 FIX): resolves ONLY strictly traceable inspection items for an EnterpriseInsightItem.
 * NEVER falls back to arbitrary `uniqueItemIds.slice(0, 3)`!
 * If no items trace to the insight (e.g. an uncovered-zone blindness gap), returns `[]` ("待关联").
 */
export function resolveInsightTraceableItems(
  insight: EnterpriseInsightItem,
  profile: EnterpriseMapProfile,
  cases: InspectionCase[],
): InspectionItem[] {
  const entCases = cases.filter((c) => c.enterpriseId === profile.enterpriseId);
  const allEntItems = entCases.flatMap((c) => c.items);

  // 1. Explicit traceableItemIds on the insight (if configured)
  if (insight.traceableItemIds && insight.traceableItemIds.length > 0) {
    return allEntItems.filter((it) => insight.traceableItemIds!.includes(it.id));
  }

  // 2. Coverage gap insights inherently indicate missing inspections -> NEVER attach unrelated items!
  if (insight.category === 'coverage_gap') {
    return [];
  }

  // 3. D-02 common cause / shared system: trace strictly to items matching insight's specialties or linked scene
  const matched = allEntItems.filter((it) => {
    if (insight.isD02Related) {
      return it.systemNodeId?.startsWith('tn-ws') || it.zoneId === 'zn-hs-d02' || it.specialtyName === '粉尘涉爆';
    }
    if (insight.specialties.length > 0 && it.specialtyName) {
      return insight.specialties.some((sp) => it.specialtyName!.includes(sp) || sp.includes(it.specialtyName!));
    }
    return false;
  });

  // Deduplicate by item.id
  const map = new Map<string, InspectionItem>();
  for (const it of matched) map.set(it.id, it);
  return Array.from(map.values());
}

/**
 * Pure selector (F04 FIX): derives linked item views for any EnterpriseGovernanceProgram LIVE from `cases`.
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

export function getRelationDecision(
  decisions: Record<string, CommonCauseDecisionRecord>,
  relationKey: string,
): CommonCauseDecisionRecord | null {
  return decisions[relationKey] || null;
}
