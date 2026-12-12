import assert from 'node:assert/strict';
import { evaluateCoalProductionWindow } from '../src/services/coalRuleEngine.ts';
import { computeBusinessMetrics, DEMO_TODAY, isCaseClosed, isItemOverdue } from '../src/services/metricsEngine.ts';
import { INITIAL_INSPECTION_CASES } from '../src/data/mockData.ts';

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

// Missing Oct -> MUST NOT assume 0, MUST NOT judge major from Sep 31.2 > 30
const resMissing = evaluateCoalProductionWindow({ ...baseCoal, octOutput: null });
assert.equal(resMissing.applicableRuleVersion, 'order_21_2026');
assert.equal(resMissing.status, 'missing_data');
assert.equal(resMissing.totalValue, null);
assert.equal(resMissing.thresholdValue, 90);
assert.ok(resMissing.missingFacts.some((m) => m.includes('10月')));

// Oct = 30.0 -> sum 89.2 <= 90.0 (within threshold)
const res892 = evaluateCoalProductionWindow({ ...baseCoal, octOutput: 30 });
assert.equal(res892.status, 'within_threshold');
assert.equal(res892.totalValue, 89.2);

// Oct = 30.8 -> sum 90.0 === 90.0 (exact boundary equality: NOT exceeding!)
const res900 = evaluateCoalProductionWindow({ ...baseCoal, octOutput: 30.8 });
assert.equal(res900.status, 'at_threshold');
assert.equal(res900.totalValue, 90);

// Oct = 31.0 -> sum 90.2 > 90.0 (exceeds threshold)
const res902 = evaluateCoalProductionWindow({ ...baseCoal, octOutput: 31 });
assert.equal(res902.status, 'exceeds_threshold');
assert.equal(res902.totalValue, 90.2);

// Switch to opencast mine -> underground quarterly 30% clause NOT applicable
const resOpencast = evaluateCoalProductionWindow({ ...baseCoal, mineType: 'opencast', octOutput: 31 });
assert.equal(resOpencast.applicableRuleVersion, 'not_applicable_opencast');
assert.equal(resOpencast.status, 'rule_not_applicable');

// Switch query date to 2025 -> historical Order No. 4 (2020) single-month 10%
const res2025 = evaluateCoalProductionWindow({ ...baseCoal, queryDate: '2025-04-10', octOutput: null });
assert.equal(res2025.applicableRuleVersion, 'order_4_2020');
assert.equal(res2025.thresholdValue, 30);

// ---- 2. Metrics & Case Closure Rules ----
const m = computeBusinessMetrics(INITIAL_INSPECTION_CASES, '基线测试', DEMO_TODAY);
assert.equal(m.totalCases, 5);
assert.equal(m.closedCases, 1);
assert.equal(m.caseClosureRatePct, 20); // 1/5 = 20%
assert.equal(m.confirmedHazardItems, 3);
assert.equal(m.closedConfirmedItems, 1);
assert.equal(m.hazardClosureRatePct, 33.3); // 1/3 = 33.3% (distinct from case closure rate!)
assert.equal(m.pendingVerificationItems, 3);
assert.equal(m.overdueConfirmedItems, 1); // CHK-20261211-002 due 2026-12-10 < 2026-12-12

// Verify overdue doesn't overwrite governance status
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

// Branch 2: Item 2 confirmed & returned -> case NOT closed
const caseABranch2 = structuredClone(INITIAL_INSPECTION_CASES[0]);
caseABranch2.items[0].governanceStatus = 'recheck_passed';
caseABranch2.items[1].verificationStatus = 'confirmed';
caseABranch2.items[1].severity = 'general';
caseABranch2.items[1].governanceStatus = 'returned';
assert.equal(isCaseClosed(caseABranch2), false, 'Item 2 returned for rework -> case MUST stay open');

console.log('ALL BUSINESS RULE & BOUNDARY ASSERTIONS PASSED!');
