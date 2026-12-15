import assert from 'node:assert/strict';
import { evaluateCoalProductionWindow } from '../src/services/coalRuleEngine.ts';
import {
  computeBusinessMetrics,
  DEMO_TODAY,
  isCaseClosed,
  isItemOverdue,
  validateDraftForSubmission,
} from '../src/services/metricsEngine.ts';
import { FICTIONAL_ENTERPRISES, INITIAL_INSPECTION_CASES } from '../src/data/mockData.ts';
import {
  DEEP_SCENE_WORKBENCHES,
  ENTERPRISE_MAP_PROFILES,
  INITIAL_ENTERPRISE_PROGRAMS,
} from '../src/data/enterpriseMapDemoData.ts';
import {
  computeEnterpriseMapSnapshot,
  resolveInsightTraceableItems,
  resolveProgramLinkedItems,
  resolveSceneBowtieControls,
  resolveValidatedCase,
} from '../src/services/mapSelectors.ts';
import {
  createInitialConditionVersions,
  DEFAULT_RUNTIME_SETTINGS,
  loadPersistedDomainStateFromStorage,
  normalizeIndustryKey,
  savePersistedDomainStateToStorage,
  STORAGE_KEY_V2,
  STORAGE_KEY_V2_BACKUP,
  STORAGE_KEY_V3,
  type StorageLike,
} from '../src/services/domainRepository.ts';
import { getKnowledgeDetail, listAllMockKnowledgeDetails } from '../src/services/knowledgeApi.ts';
import { isHypotheticalPrompt, runSimulatedConsultation } from '../src/services/mockDomainService.ts';
import { executeAgentTask, type AgentTaskRun } from '../src/services/agentClient.ts';
import type { IntakeDraft } from '../src/types';
import type { SavedAnalysisRecord } from '../src/types/proDomain';

// ---- 1. Case B Coal Production Window Boundary Tests ----
const baseCoal = {
  mineType: 'underground' as const,
  queryDate: '2026-10-15',
  ratedAnnualCapacity: 300,
  augOutput: 28,
  sepOutput: 31.2,
  caliberVerified: true,
  capacityUnchanged: true,
};

const resMissing = evaluateCoalProductionWindow({ ...baseCoal, octOutput: null });
assert.equal(resMissing.applicableRuleVersion, 'order_21_2026');
assert.equal(resMissing.status, 'missing_data');
assert.equal(resMissing.totalValue, null);
assert.equal(resMissing.thresholdValue, 90);
assert.ok(resMissing.missingFacts.some((m) => m.includes('10月')));

const res892 = evaluateCoalProductionWindow({ ...baseCoal, octOutput: 30 });
assert.equal(res892.status, 'within_threshold');
assert.equal(res892.totalValue, 89.2);

const res900 = evaluateCoalProductionWindow({ ...baseCoal, octOutput: 30.8 });
assert.equal(res900.status, 'at_threshold');
assert.equal(res900.totalValue, 90);

const res902 = evaluateCoalProductionWindow({ ...baseCoal, octOutput: 31 });
assert.equal(res902.status, 'exceeds_threshold');
assert.equal(res902.totalValue, 90.2);

const resOpencast = evaluateCoalProductionWindow({ ...baseCoal, mineType: 'opencast', octOutput: 31 });
assert.equal(resOpencast.applicableRuleVersion, 'not_applicable_opencast');
assert.equal(resOpencast.status, 'rule_not_applicable');

const res2025 = evaluateCoalProductionWindow({ ...baseCoal, queryDate: '2025-04-10', octOutput: null });
assert.equal(res2025.applicableRuleVersion, 'order_4_2020');
assert.equal(res2025.thresholdValue, 30);

// ---- 2. Metrics & Case Closure Rules (6 baseline cases incl. semantically authentic CHK-20261212-006 D-02) ----
const m = computeBusinessMetrics(INITIAL_INSPECTION_CASES, '基线测试', DEMO_TODAY);
assert.equal(m.totalCases, 6);
assert.equal(m.closedCases, 1);
assert.equal(m.caseClosureRatePct, 16.7); // 1/6 = 16.7%
assert.equal(m.confirmedHazardItems, 4); // 3 prior + 1 confirmed D-02 #1 workstation item
assert.equal(m.closedConfirmedItems, 1);
assert.equal(m.hazardClosureRatePct, 25); // 1/4 = 25%
assert.equal(m.pendingVerificationItems, 5); // 3 prior + 2 pending D-02 #2/#3 items
assert.equal(m.overdueConfirmedItems, 1); // CHK-20261211-002 due 2026-12-10 < 2026-12-12

const overdueItem = INITIAL_INSPECTION_CASES[1].items[0];
assert.equal(overdueItem.governanceStatus, 'rectifying');
assert.equal(isItemOverdue(overdueItem, DEMO_TODAY), true);

// ---- 3. Case A Partial Pass -> Still Open; Exclude Item 2 -> Closed ----
const caseA = structuredClone(INITIAL_INSPECTION_CASES[0]);
caseA.items[0].governanceStatus = 'recheck_passed';
assert.equal(isCaseClosed(caseA), false, 'Item 2 is still pending_verification, case MUST NOT close');

caseA.items[1].verificationStatus = 'excluded';
caseA.items[1].severity = 'undetermined';
caseA.items[1].governanceStatus = 'not_applicable';
assert.equal(isCaseClosed(caseA), true, 'Item 1 passed & Item 2 excluded -> case MUST now close');

const caseABranch2 = structuredClone(INITIAL_INSPECTION_CASES[0]);
caseABranch2.items[0].governanceStatus = 'recheck_passed';
caseABranch2.items[1].verificationStatus = 'confirmed';
caseABranch2.items[1].severity = 'general';
caseABranch2.items[1].governanceStatus = 'returned';
assert.equal(isCaseClosed(caseABranch2), false, 'Item 2 returned for rework -> case MUST stay open');

// ---- 4. Package A Fixes (F01-F05) ----
// F01: Legacy 'grid' maps strictly to 'venue_special' (NEVER 'power'!)
assert.equal(normalizeIndustryKey('grid'), 'venue_special');
assert.equal(normalizeIndustryKey('chemical'), 'chemical');
assert.equal(normalizeIndustryKey('power'), 'power');
assert.equal(normalizeIndustryKey('construction'), 'construction');

// F02: Explicit 1-to-1 enterpriseId <-> enterpriseMapId binding; unmapped enterprises stay undefined
const mingda = FICTIONAL_ENTERPRISES.find((e) => e.id === 'ent-mingda-dust-demo');
assert.equal(mingda?.enterpriseMapId, undefined, 'Unmapped industrial company MUST NOT borrow Huasheng map');
for (const mp of ENTERPRISE_MAP_PROFILES) {
  const ent = FICTIONAL_ENTERPRISES.find((e) => e.id === mp.enterpriseId);
  assert.ok(ent, `Map ${mp.id} must bind to an existing enterpriseId (${mp.enterpriseId})`);
  assert.equal(ent.enterpriseMapId, mp.id);
}

// F03: Strict case link validation — never silently fall back to cases[0] or cross-enterprise case!
const invalidLink = resolveValidatedCase(INITIAL_INSPECTION_CASES, 'CHK-NON-EXISTENT-999');
assert.equal(invalidLink.targetCase, null);
assert.ok(invalidLink.errorReason);

const crossEntLink = resolveValidatedCase(
  INITIAL_INSPECTION_CASES,
  'CHK-20261212-001',
  'ent-qinghe-coal-demo',
);
assert.equal(crossEntLink.targetCase, null);
assert.ok(crossEntLink.errorReason);

const coalScene = DEEP_SCENE_WORKBENCHES.find((s) => s.id === 'scene-coal-1203');
assert.equal(coalScene?.linkedCaseId, 'CHK-20261210-003');
const validCoalLink = resolveValidatedCase(
  INITIAL_INSPECTION_CASES,
  coalScene!.linkedCaseId!,
  coalScene!.enterpriseId,
);
assert.equal(validCoalLink.targetCase?.enterpriseId, 'ent-qinghe-coal-demo');

// F04: D-02 program links authentic D-02 workstation items (NOT exit/extinguisher) & updates LIVE from cases
const d02Program = INITIAL_ENTERPRISE_PROGRAMS[0];
assert.deepEqual(d02Program.linkedOriginalItemIds, [
  'ITM-20261212-006-1',
  'ITM-20261212-006-2',
  'ITM-20261212-006-3',
]);
const resolvedD02Items = resolveProgramLinkedItems(d02Program, INITIAL_INSPECTION_CASES);
assert.equal(resolvedD02Items.length, 3);
assert.ok(
  resolvedD02Items.every(
    (i) =>
      i.found &&
      (i.title.includes('打磨工位') || i.title.includes('D-02')) &&
      !i.title.includes('出口') &&
      !i.title.includes('灭火器'),
  ),
);

// F05: Every scene citation ref resolves exactly in KNOWLEDGE_DB, and chemical/power/construction never borrow exit law
const knownRefs = new Set(listAllMockKnowledgeDetails().map((k) => k.ref));
for (const sc of DEEP_SCENE_WORKBENCHES) {
  for (const cit of sc.citationRefs) {
    assert.ok(knownRefs.has(cit.ref), `Scene ${sc.id} citation ${cit.ref} MUST exist in knowledge DB`);
    if (['chemical', 'power', 'construction'].includes(sc.domainId)) {
      assert.notEqual(
        cit.ref,
        'ref/law-safe-42-2',
        `Scene ${sc.id} MUST NOT borrow exit law ref/law-safe-42-2`,
      );
    }
  }
}

// F05 live-mode non-fallback & missing-ref guard
const missingRefRes = await getKnowledgeDetail(
  { snapshot: 'snap-2026-12-12-v2', ref: 'ref/does-not-exist' },
  '安全出口',
  { mode: 'demo' },
);
assert.equal(missingRefRes.detail, null, 'Missing ref MUST NOT fall back to search candidates[0]');
assert.ok(missingRefRes.errorMessage);

// ---- 5. Package C Fixes (F06 Live Map Selectors & Section 8.3 Unrecorded Controls Never Green) ----
const huashengMap = ENTERPRISE_MAP_PROFILES.find((m) => m.id === 'map-huasheng')!;
const initConds = createInitialConditionVersions();
const snapBefore = computeEnterpriseMapSnapshot(
  huashengMap,
  INITIAL_INSPECTION_CASES,
  [],
  initConds,
  DEMO_TODAY,
);
assert.equal(snapBefore.uniqueConfirmedCount, 2); // ITM-001-1 + ITM-006-1
assert.equal(snapBefore.uniquePendingCount, 3); // ITM-001-2 + ITM-006-2 + ITM-006-3

// Zone zn-hs-1 has 0 issues AND hasControlVerificationRecord === false -> MUST be 'no_record', NEVER 'verified_effective'!
const zone1 = snapBefore.zones.find((z) => z.zone.id === 'zn-hs-1')!;
assert.equal(zone1.controlStatusSummary, 'no_record');

// Mutating cases (confirming ITM-006-2) MUST immediately update Map snapshot counts!
const mutatedCases = structuredClone(INITIAL_INSPECTION_CASES);
const d02Case = mutatedCases.find((c) => c.id === 'CHK-20261212-006')!;
d02Case.items[1].verificationStatus = 'confirmed';
d02Case.items[1].severity = 'general';
d02Case.items[1].governanceStatus = 'rectifying';
const snapAfter = computeEnterpriseMapSnapshot(
  huashengMap,
  mutatedCases,
  [],
  initConds,
  DEMO_TODAY,
);
assert.equal(snapAfter.uniqueConfirmedCount, 3);
assert.equal(snapAfter.uniquePendingCount, 2);

// =========================================================================
// ---- 6. Review Checklist Regression Suite (P0-01 through P1-10) ----
// =========================================================================

// Helper: In-memory StorageLike for deterministic P0-01 tests
function createMemStorage(initial?: Record<string, string>, failSet = false): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...(initial || {}) };
  return {
    data,
    getItem(k: string) {
      return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
    },
    setItem(k: string, v: string) {
      if (failSet) throw new Error('QuotaExceededError: mock storage full');
      data[k] = v;
    },
    removeItem(k: string) {
      delete data[k];
    },
  };
}

// ---- P0-01: Safe V2 -> V3 backup & migration without deleting V2; explicit write failure ----
{
  const v2Payload = {
    cases: [
      {
        ...structuredClone(INITIAL_INSPECTION_CASES[0]),
        id: 'CHK-V2-USER-099',
        enterpriseName: 'V2历史保留企业',
      },
    ],
    consultations: [],
    activeDraft: {
      id: 'DRF-V2-999',
      createdAt: '2026-12-11 10:00',
      entryMode: 'suspected',
      subjectMode: 'enterprise_internal',
      industry: 'grid',
      enterpriseId: 'ent-huasheng-demo',
      enterpriseName: '华盛精密制造有限公司（虚拟演示）',
      areaOrUnit: '2号车间',
      locationNote: '2号车间',
      inspectorName: '老王',
      responsibleContact: '王建国',
      generateNotice: false,
      evidencePool: [],
      items: [],
    },
    offlineQueue: [
      {
        clientDraftId: 'OFF-V2-001',
        queuedAt: '2026-12-11 11:00',
        syncStatus: 'pending',
        draft: {
          id: 'DRF-OFF-1',
          createdAt: '2026-12-11 11:00',
          entryMode: 'suspected',
          subjectMode: 'enterprise_internal',
          industry: 'industrial',
          enterpriseId: 'ent-huasheng-demo',
          enterpriseName: '华盛精密制造有限公司（虚拟演示）',
          areaOrUnit: '3号车间',
          locationNote: '3号车间',
          inspectorName: '老王',
          responsibleContact: '王建国',
          generateNotice: false,
          evidencePool: [],
          items: [],
        },
      },
    ],
  };

  const mem = createMemStorage({ [STORAGE_KEY_V2]: JSON.stringify(v2Payload) });
  const loaded = loadPersistedDomainStateFromStorage(mem);

  assert.equal(loaded.migratedFrom, 'v2', 'P0-01: should report v2 migration');
  assert.ok(mem.getItem(STORAGE_KEY_V2), 'P0-01: MUST NEVER delete V2 raw key during migration');
  assert.ok(mem.getItem(STORAGE_KEY_V2_BACKUP), 'P0-01: MUST write V2 backup key before migrating');
  assert.ok(mem.getItem(STORAGE_KEY_V3), 'P0-01: should persist migrated V3 state');
  assert.ok(
    loaded.state.cases.some((c) => c.id === 'CHK-V2-USER-099'),
    'P0-01: V2 user case must be preserved',
  );
  assert.equal(loaded.state.activeDraft?.id, 'DRF-V2-999', 'P0-01: V2 activeDraft must be preserved');
  assert.equal(loaded.state.activeDraft?.industry, 'venue_special', 'P0-01: V2 grid maps to venue_special');
  assert.equal(loaded.state.offlineQueue.length, 1, 'P0-01: V2 offlineQueue must be preserved');

  // Re-loading when V3 already exists MUST still NEVER delete V2!
  const reloaded = loadPersistedDomainStateFromStorage(mem);
  assert.equal(reloaded.migratedFrom, undefined, 'P0-01: subsequent V3 load should not re-migrate');
  assert.ok(reloaded.state.cases.some((c) => c.id === 'CHK-V2-USER-099'));
  assert.ok(mem.getItem(STORAGE_KEY_V2), 'P0-01: loading V3 MUST NOT delete V2 key');

  // Storage write failure MUST return ok=false with error message (never swallow silently!)
  const fullMem = createMemStorage({}, true);
  const saveFail = savePersistedDomainStateToStorage(loaded.state, fullMem);
  assert.equal(saveFail.ok, false, 'P0-01: quota write error must return ok=false');
  assert.ok(saveFail.error && saveFail.error.includes('QuotaExceededError'));
}

// ---- P0-02: Live mode strict isolation across ALL query categories (law/method/photo/coal/dust) ----
{
  const liveMissingUrl = await runSimulatedConsultation({
    category: 'law',
    industry: 'industrial',
    queryText: '安全出口前堆放纸箱涉及哪些规定？',
    queryDate: '2026-12-12',
    useEnterpriseArchive: false,
    enterpriseId: null,
    sampleId: 'sample_exit_law',
    skipDelay: true,
    knowledgeConfig: { mode: 'live', apiBase: '' },
  });
  assert.equal(liveMissingUrl.dataOrigin, 'live');
  assert.ok(liveMissingUrl.liveServiceError, 'P0-02: live missing URL must expose explicit error');
  assert.equal(liveMissingUrl.citations.length, 0, 'P0-02: live failure MUST NOT leak snap-2026-12-12-v2 citations');

  const failingFetch: typeof fetch = async () => {
    throw new Error('ECONNREFUSED');
  };
  const liveNetErr = await runSimulatedConsultation({
    category: 'enterprise_fact',
    industry: 'coal',
    queryText: '某井工煤矿一个月产量 31.2 万吨，能确认构成重大事故隐患吗？',
    queryDate: '2026-10-15',
    useEnterpriseArchive: true,
    enterpriseId: 'ent-qinghe-coal-demo',
    sampleId: 'sample_coal_window',
    skipDelay: true,
    knowledgeConfig: { mode: 'live', apiBase: 'http://127.0.0.1:9999', fetchImpl: failingFetch },
  });
  assert.equal(liveNetErr.dataOrigin, 'live');
  assert.ok(liveNetErr.liveServiceError?.includes('ECONNREFUSED'));
  assert.equal(liveNetErr.citations.length, 0, 'P0-02: coal live failure must have 0 demo citations');
  assert.equal(liveNetErr.coalEvaluation, undefined, 'P0-02: live failure must not fabricate demo coal evaluation');

  const emptyFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ snapshot: 'live-snap-1', candidates: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  const liveEmpty = await runSimulatedConsultation({
    category: 'photo',
    industry: 'industrial',
    queryText: '照片里可能有哪些问题？',
    queryDate: '2026-12-12',
    useEnterpriseArchive: false,
    enterpriseId: null,
    sampleId: 'sample_exit_photo',
    skipDelay: true,
    knowledgeConfig: { mode: 'live', apiBase: 'http://127.0.0.1:9999', fetchImpl: emptyFetch },
  });
  assert.equal(liveEmpty.citations.length, 0, 'P0-02: live empty search must return 0 citations');
  assert.ok(liveEmpty.liveServiceError, 'P0-02: live empty search must state no basis retrieved');

  const okLiveFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/api/v1/search')) {
      return new Response(
        JSON.stringify({
          snapshot: 'live-snap-2026',
          candidates: [
            {
              ref: 'live/ref-42',
              code: 'LIVE-42',
              title: '真实服务返回：《安全生产法》第四十二条',
              kind: 'legal_requirement',
              versionLabel: '真实库有效版本',
              snippet: '安全出口应当畅通',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/api/v1/search/detail')) {
      return new Response(
        JSON.stringify({
          snapshot: 'live-snap-2026',
          ref: 'live/ref-42',
          code: 'LIVE-42',
          title: '真实服务返回：《安全生产法》第四十二条',
          kind: 'legal_requirement',
          industry: 'industrial',
          industryLabel: '工贸行业',
          authority: '全国人大常委会',
          effectiveFrom: '2021-09-01',
          versionLabel: '真实库有效版本',
          originalLocation: '第四十二条第二款',
          fullText: '生产经营场所和员工宿舍应当设有符合紧急疏散要求、标志明显、保持畅通的出口、疏散通道。',
          scopeNote: '全行业通用',
          pitfalls: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };
  const liveOk = await runSimulatedConsultation({
    category: 'law',
    industry: 'industrial',
    queryText: '安全出口前堆放纸箱涉及哪些规定？',
    queryDate: '2026-12-12',
    useEnterpriseArchive: false,
    enterpriseId: null,
    skipDelay: true,
    knowledgeConfig: { mode: 'live', apiBase: 'http://127.0.0.1:9999', fetchImpl: okLiveFetch },
  });
  assert.equal(liveOk.liveServiceError, undefined);
  assert.equal(liveOk.citations.length, 1);
  assert.equal(liveOk.citations[0].snapshot, 'live-snap-2026');
}

// ---- P0-03: Hypothetical prompt classification (NEVER verified_fact!) ----
{
  assert.equal(isHypotheticalPrompt('假如 3 号工位没有积尘呢？'), true);
  assert.equal(isHypotheticalPrompt('如果安全出口堆满纸箱算重大隐患吗？'), true);
  assert.equal(isHypotheticalPrompt('今天九点，2 号工位也发现了积尘'), false);

  const hypoRes = await runSimulatedConsultation({
    category: 'law',
    industry: 'industrial',
    queryText: '假如安全出口前堆放纸箱，能直接算重大隐患吗？',
    queryDate: '2026-12-12',
    useEnterpriseArchive: false,
    enterpriseId: null,
    skipDelay: true,
    knowledgeConfig: { mode: 'demo' },
  });
  assert.ok(
    hypoRes.knownFacts.some((f) => f.kind === 'user_hypothesis'),
    'P0-03: hypothetical question must be tagged user_hypothesis',
  );
  assert.ok(
    !hypoRes.knownFacts.some((f) => f.kind === 'verified_fact' && f.text.includes('假如')),
    'P0-03: hypothetical question MUST NEVER be tagged verified_fact',
  );
}

// ---- P0-05: Operating condition change (v1 -> v2) suspends prior effective controls & clears green zone ----
{
  const condsV1 = createInitialConditionVersions();
  const hsScene = DEEP_SCENE_WORKBENCHES.find((s) => s.id === 'scene-huasheng-dust')!;
  const allEffectiveOverrides: NonNullable<SavedAnalysisRecord['bowtieControlOverrides']> = {};
  for (const c of hsScene.bowtie!.controls) {
    allEffectiveOverrides[c.id] = {
      status: 'effective',
      verifier: '张工',
      verifiedAt: '2026-12-12 09:00',
      evidenceNote: 'v1 实测合格',
    };
  }
  const v1Record: SavedAnalysisRecord = {
    id: 'ANA-V1-TEST',
    sceneId: 'scene-huasheng-dust',
    enterpriseId: 'ent-huasheng-demo',
    toolKey: 'bowtie',
    title: 'v1 Bowtie 全部有效',
    conditionVersion: 'v1',
    savedAt: '2026-12-12 09:00',
    savedBy: '张工',
    staleByConditionChange: false,
    summaryNote: 'v1 全部有效',
    bowtieControlOverrides: allEffectiveOverrides,
  };

  // Under v1: D-02 zone should be verified_effective
  const mapV1 = computeEnterpriseMapSnapshot(huashengMap, INITIAL_INSPECTION_CASES, [v1Record], condsV1, DEMO_TODAY);
  const d02ZoneV1 = mapV1.zones.find((z) => z.zone.id === 'zn-hs-d02')!;
  assert.equal(d02ZoneV1.controlStatusSummary, 'verified_effective');

  // Upgrade condition to v2 + mark v1 record stale
  const condsV2 = structuredClone(condsV1);
  condsV2['scene-huasheng-dust'] = {
    ...condsV2['scene-huasheng-dust'],
    versionNo: 2,
    versionLabel: 'v2',
    isChangedFromBaseline: true,
    activeConditionLabel: '改造为正压干式除尘器（工况 v2）',
  };
  const staleV1Record: SavedAnalysisRecord = { ...v1Record, staleByConditionChange: true };

  const resolvedV2 = resolveSceneBowtieControls('scene-huasheng-dust', [staleV1Record], condsV2);
  assert.ok(
    resolvedV2.every((c) => c.status === 'pending_verify' && c.suspendedByConditionChange === true),
    'P0-05: prior v1 effective barriers MUST exit effective status and enter suspended pending_verify under v2',
  );

  const mapV2 = computeEnterpriseMapSnapshot(huashengMap, INITIAL_INSPECTION_CASES, [staleV1Record], condsV2, DEMO_TODAY);
  const d02ZoneV2 = mapV2.zones.find((z) => z.zone.id === 'zn-hs-d02')!;
  assert.equal(
    d02ZoneV2.controlStatusSummary,
    'pending_recheck_condition',
    'P0-05: affected zone MUST NOT remain verified_effective under v2 condition change',
  );
  // Unaffected zone zn-hs-1 remains untouched ('no_record')
  const unaffectedZone1 = mapV2.zones.find((z) => z.zone.id === 'zn-hs-1')!;
  assert.equal(unaffectedZone1.controlStatusSummary, 'no_record', 'P0-05: unaffected zone must stay unaffected');

  // Re-verify under v2 -> returns to verified_effective
  const v2FreshRecord: SavedAnalysisRecord = {
    ...v1Record,
    id: 'ANA-V2-FRESH',
    conditionVersion: 'v2',
    savedAt: '2026-12-12 11:00',
    staleByConditionChange: false,
  };
  const mapV2Verified = computeEnterpriseMapSnapshot(
    huashengMap,
    INITIAL_INSPECTION_CASES,
    [v2FreshRecord, staleV1Record],
    condsV2,
    DEMO_TODAY,
  );
  const d02ZoneV2Verified = mapV2Verified.zones.find((z) => z.zone.id === 'zn-hs-d02')!;
  assert.equal(
    d02ZoneV2Verified.controlStatusSummary,
    'verified_effective',
    'P0-05: re-verifying under v2 restores verified_effective',
  );
}

// ---- P1-06: Submission validation rejects missing enterprise or 0-effective-item drafts ----
{
  const emptyEntDraft: IntakeDraft = {
    id: 'DRF-TEST-1',
    createdAt: '2026-12-12 10:00',
    entryMode: 'suspected',
    subjectMode: 'enterprise_internal',
    industry: 'non_coal',
    enterpriseId: '',
    enterpriseName: '',
    areaOrUnit: '尾矿库',
    locationNote: '',
    inspectorName: '张工',
    responsibleContact: '',
    generateNotice: false,
    evidencePool: [],
    items: [
      {
        tempId: 't1',
        title: '排洪涵洞堵塞线索',
        description: '',
        entryMode: 'suspected',
        adopted: true,
        initialVerificationStatus: 'pending_verification',
        proposedSeverity: 'undetermined',
        verifiedFacts: [],
        inferredHints: [],
        missingConditions: [],
        lawRef: null,
        manualBasisText: '',
        confirmerName: '',
        findingSource: '测试',
        ownerName: '',
        rectificationRequirement: '',
        dueDate: '2026-12-20',
        recheckMode: 'photo_field',
        evidenceLinks: [],
      },
    ],
  };
  assert.equal(validateDraftForSubmission(emptyEntDraft).ok, false, 'P1-06: missing enterprise must fail validation');

  const uncheckedNoReasonDraft: IntakeDraft = {
    ...emptyEntDraft,
    enterpriseId: 'ent-huasheng-demo',
    enterpriseName: '华盛精密制造有限公司（虚拟演示）',
    items: [{ ...emptyEntDraft.items[0], adopted: false, excludedReason: '', linkedExistingItemId: undefined }],
  };
  assert.equal(
    validateDraftForSubmission(uncheckedNoReasonDraft).ok,
    false,
    'P1-06: single unchecked item with no reason/duplicate link MUST fail validation (prevents 0-item case!)',
  );

  const validExcludedDraft: IntakeDraft = {
    ...uncheckedNoReasonDraft,
    items: [{ ...uncheckedNoReasonDraft.items[0], excludedReason: '现场复看无堵塞' }],
  };
  assert.equal(validateDraftForSubmission(validExcludedDraft).ok, true, 'P1-06: reasoned exclusion passes validation');
}

// ---- P1-07: Unlocated new enterprise items reconcile 100% with uniqueItemIds on Map ----
{
  const extraCase = structuredClone(INITIAL_INSPECTION_CASES[0]);
  extraCase.id = 'CHK-UNLOCATED-TEST';
  extraCase.zoneId = undefined;
  extraCase.items = [
    {
      ...extraCase.items[0],
      id: 'ITM-UNLOCATED-1',
      caseId: 'CHK-UNLOCATED-TEST',
      zoneId: undefined,
      title: '新建未选空间分区发现',
      verificationStatus: 'pending_verification',
    },
  ];
  const snapWithUnlocated = computeEnterpriseMapSnapshot(
    huashengMap,
    [...INITIAL_INSPECTION_CASES, extraCase],
    [],
    initConds,
    DEMO_TODAY,
  );
  assert.ok(
    snapWithUnlocated.unlocatedItems.some((i) => i.id === 'ITM-UNLOCATED-1'),
    'P1-07: new item without zoneId must appear in unlocatedItems',
  );
  const unionIds = new Set<string>([
    ...snapWithUnlocated.zones.flatMap((z) => z.linkedItems.map((i) => i.id)),
    ...snapWithUnlocated.unlocatedItems.map((i) => i.id),
  ]);
  assert.equal(
    unionIds.size,
    snapWithUnlocated.uniqueItemIds.length,
    'P1-07: union(zone items, unlocatedItems) MUST equal uniqueItemIds 100%',
  );
}

// ---- P1-08: Governance program creation ONLY traces authentic items (0 for coverage_gap!) ----
{
  const gapInsight = huashengMap.insights.find((i) => i.category === 'coverage_gap')!;
  const gapTraceable = resolveInsightTraceableItems(gapInsight, huashengMap, INITIAL_INSPECTION_CASES);
  assert.equal(
    gapTraceable.length,
    0,
    'P1-08: coverage_gap insight MUST return [] (never attach exit/extinguisher items!)',
  );

  const d02Insight = huashengMap.insights.find((i) => i.isD02Related)!;
  const d02Traceable = resolveInsightTraceableItems(d02Insight, huashengMap, INITIAL_INSPECTION_CASES);
  assert.ok(
    d02Traceable.length === 3 && d02Traceable.every((it) => it.id.startsWith('ITM-20261212-006-')),
    'P1-08: D-02 insight must trace strictly to the 3 D-02 workstation items',
  );
}

// ---- P1-10: Live SSE empty stream ([DONE] only) MUST fail instead of 'completed' ----
{
  const encoder = new TextEncoder();
  const emptySseFetch: typeof fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
    );

  let latestRun: AgentTaskRun | null = null;
  const controller = new AbortController();
  await executeAgentTask(
    {
      sessionId: 'SES-TEST',
      taskId: 'TSK-EMPTY-SSE',
      runId: 'RUN-EMPTY-SSE',
      industry: 'industrial',
      contextVersion: 'v1',
      userRequest: '生成涉爆粉尘核查表',
      inputRefs: [],
      outputPreference: 'table',
    },
    { ...DEFAULT_RUNTIME_SETTINGS, mode: 'live', qwenPawBaseUrl: 'http://127.0.0.1:9999' },
    {
      signal: controller.signal,
      fetchImpl: emptySseFetch,
      skipDelay: true,
      onUpdate(run) {
        latestRun = run;
      },
      onArtifact() {
        /* none */
      },
    },
  );
  assert.ok(latestRun, 'P1-10: should receive task state updates');
  assert.equal(
    (latestRun as AgentTaskRun).state,
    'failed',
    'P1-10: empty [DONE]-only SSE stream MUST end in failed, NEVER completed!',
  );
}

console.log('ALL BUSINESS RULE, IDENTITY, CITATION, LIVE-ISOLATION & P0/P1 REGRESSION ASSERTIONS PASSED!');
