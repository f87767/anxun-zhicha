import assert from 'node:assert/strict';
import { evaluateCoalProductionWindow } from '../src/services/coalRuleEngine.ts';
import { computeBusinessMetrics, DEMO_TODAY, isCaseClosed, isItemOverdue } from '../src/services/metricsEngine.ts';
import { FICTIONAL_ENTERPRISES, INITIAL_INSPECTION_CASES } from '../src/data/mockData.ts';
import {
  DEEP_SCENE_WORKBENCHES,
  ENTERPRISE_MAP_PROFILES,
  INITIAL_ENTERPRISE_PROGRAMS,
} from '../src/data/enterpriseMapDemoData.ts';
import {
  computeEnterpriseMapSnapshot,
  resolveProgramLinkedItems,
  resolveValidatedCase,
} from '../src/services/mapSelectors.ts';
import {
  createInitialConditionVersions,
  normalizeIndustryKey,
} from '../src/services/domainRepository.ts';
import { getKnowledgeDetail, listAllMockKnowledgeDetails } from '../src/services/knowledgeApi.ts';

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

console.log('ALL BUSINESS RULE, IDENTITY, CITATION & LIVE MAP ASSERTIONS PASSED!');
