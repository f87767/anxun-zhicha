import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLegacyCompatEntitlements } from '../src/types/productShell.ts';
import {
  buildCanonicalUrl,
  buildScopedTransferKey,
  canAccessPersonalTodo,
  canShowCrossProductHazardDraft,
  evaluateRouteAccess,
  getDefaultLandingView,
  getEnabledProducts,
  isViewAllowed,
  parseUrlRoute,
  reconcileLoadedTaskWithEntitlement,
  shouldInitializeSwaSession,
  shouldShowProductSwitcher,
} from '../src/utils/productRouting.ts';
import { getS01FixturePreset } from '../src/dev/s01EntitlementPresets.ts';
import {
  evaluatePendingTurnReconciliation,
  shouldApplySelectedTaskResponse,
} from '../src/services/swaClient.ts';
import type { Task } from '../src/types/swaProtocol.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('=== 安巡智查：第 01 节（产品入口、助手位置、授权隔离与路由回归）自动化校验 ===\n');

// ---------------------------------------------------------------------------
// 1. Seven Product Combinations (C01–C07)
// ---------------------------------------------------------------------------
test('C01 仅风险 (R): 直达风险清单、无切换器、禁止初始化 SWA 会话、拦截查询与核查深链', () => {
  const ent = getS01FixturePreset('C01');
  assert.deepEqual(getEnabledProducts(ent), ['risk']);
  assert.equal(getDefaultLandingView(ent), 'risk');
  assert.equal(shouldShowProductSwitcher(ent), false);
  assert.equal(canAccessPersonalTodo(ent), false);
  assert.equal(shouldInitializeSwaSession(ent), false);
  assert.equal(
    canShowCrossProductHazardDraft({ entitlements: ent, currentView: 'legal', hasValidRefs: true }),
    false,
  );
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?entry=query')).state, 'denied');
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?entry=inspection')).state, 'denied');
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?task=t-123')).state, 'denied');
  const rootDecision = evaluateRouteAccess(ent, parseUrlRoute(''));
  assert.equal(rootDecision.state, 'allowed');
  if (rootDecision.state === 'allowed') assert.equal(rootDecision.activeView, 'risk');
});

test('C02 仅隐患 (H): 直达隐患核查、无切换器、不依赖 Q 或风险、拒绝法规查询深链', () => {
  const ent = getS01FixturePreset('C02');
  assert.deepEqual(getEnabledProducts(ent), ['hazard']);
  assert.equal(getDefaultLandingView(ent), 'hazard');
  assert.equal(shouldShowProductSwitcher(ent), false);
  assert.equal(shouldInitializeSwaSession(ent), true);
  assert.equal(isViewAllowed(ent, 'legal'), false);
  assert.equal(isViewAllowed(ent, 'risk'), false);
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?entry=query')).state, 'denied');
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?product=risk')).state, 'denied');
});

test('C03 仅法规 (Q): 直达法规检索、无切换器、无跨产品起草、拒绝隐患与风险深链', () => {
  const ent = getS01FixturePreset('C03');
  assert.deepEqual(getEnabledProducts(ent), ['legal']);
  assert.equal(getDefaultLandingView(ent), 'legal');
  assert.equal(shouldShowProductSwitcher(ent), false);
  assert.equal(shouldInitializeSwaSession(ent), true);
  assert.equal(
    canShowCrossProductHazardDraft({ entitlements: ent, currentView: 'legal', hasValidRefs: true }),
    false,
  );
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?entry=inspection')).state, 'denied');
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?product=risk')).state, 'denied');
});

test('C04 风险+隐患 (R+H): 默认进入个人待办、有切换器、无法规全屏入口', () => {
  const ent = getS01FixturePreset('C04');
  assert.deepEqual(getEnabledProducts(ent), ['hazard', 'risk']);
  assert.equal(getDefaultLandingView(ent), 'todo');
  assert.equal(shouldShowProductSwitcher(ent), true);
  assert.equal(canAccessPersonalTodo(ent), true);
  assert.equal(isViewAllowed(ent, 'legal'), false);
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?entry=query')).state, 'denied');
});

test('C05 风险+法规 (R+Q): 可切换风险与法规、无个人待办、无隐患入口与跨产品起草', () => {
  const ent = getS01FixturePreset('C05');
  assert.deepEqual(getEnabledProducts(ent), ['risk', 'legal']);
  assert.equal(getDefaultLandingView(ent), 'risk');
  assert.equal(shouldShowProductSwitcher(ent), true);
  assert.equal(canAccessPersonalTodo(ent), false);
  assert.equal(isViewAllowed(ent, 'hazard'), false);
  assert.equal(
    canShowCrossProductHazardDraft({ entitlements: ent, currentView: 'legal', hasValidRefs: true }),
    false,
  );
  assert.equal(evaluateRouteAccess(ent, parseUrlRoute('?entry=inspection')).state, 'denied');
});

test('C06 隐患+法规 (H+Q): 可切换隐患与法规、无风险入口、跨产品起草仅限法规页有效依据', () => {
  const ent = getS01FixturePreset('C06');
  assert.deepEqual(getEnabledProducts(ent), ['hazard', 'legal']);
  assert.equal(getDefaultLandingView(ent), 'hazard');
  assert.equal(shouldShowProductSwitcher(ent), true);
  assert.equal(isViewAllowed(ent, 'risk'), false);
  assert.equal(
    canShowCrossProductHazardDraft({ entitlements: ent, currentView: 'legal', hasValidRefs: true }),
    true,
  );
  assert.equal(
    canShowCrossProductHazardDraft({ entitlements: ent, currentView: 'legal', hasValidRefs: false }),
    false,
    '无有效依据禁止跨产品起草',
  );
  assert.equal(
    canShowCrossProductHazardDraft({ entitlements: ent, currentView: 'hazard', hasValidRefs: true }),
    false,
    '业务页与浮动助手禁止跨产品一键录入',
  );
});

test('C07 全开 (R+H+Q): 默认个人待办、三产品可切换、合法有效法规结果支持显式转隐患核查', () => {
  const ent = getS01FixturePreset('C07');
  assert.deepEqual(getEnabledProducts(ent), ['hazard', 'risk', 'legal']);
  assert.equal(getDefaultLandingView(ent), 'todo');
  assert.equal(shouldShowProductSwitcher(ent), true);
  assert.equal(canAccessPersonalTodo(ent), true);
  assert.equal(
    canShowCrossProductHazardDraft({ entitlements: ent, currentView: 'legal', hasValidRefs: true }),
    true,
  );
  assert.equal(
    canShowCrossProductHazardDraft({
      entitlements: ent,
      currentView: 'legal',
      hasValidRefs: true,
      isConservativeReadOnly: true,
    }),
    false,
  );
});

// ---------------------------------------------------------------------------
// 2. E01 Auth Anomalies, Live Legacy Transition & Enterprise Isolation
// ---------------------------------------------------------------------------
test('E01 授权异常与旧兼容过渡: loading/error/unsubscribed/revoked 禁止拉取 SWA 且不回退旧兼容', () => {
  for (const id of ['E01_loading', 'E01_error', 'E01_unsubscribed', 'E01_revoked'] as const) {
    const ent = getS01FixturePreset(id);
    assert.equal(shouldInitializeSwaSession(ent), false, `${id} 不得初始化 SWA 会话`);
    assert.equal(getEnabledProducts(ent).length, 0, `${id} 不得暴露任何已开通产品`);
    const dec = evaluateRouteAccess(ent, parseUrlRoute('?entry=query'));
    assert.notEqual(dec.state, 'allowed', `${id} 绝不可放行访问或回退旧兼容`);
  }

  const noCreate = getS01FixturePreset('E01_no_hazard_create');
  assert.equal(noCreate.permissions.hazardCreate, false);
  assert.equal(
    canShowCrossProductHazardDraft({
      entitlements: noCreate,
      currentView: 'legal',
      hasValidRefs: true,
    }),
    false,
    '无隐患创建权时禁止跨产品转核查',
  );

  // Live legacy_compat strictly keeps ONLY hazard + legal (no risk, no personal todo!)
  const legacy = createLegacyCompatEntitlements();
  assert.equal(legacy.source, 'legacy_compat');
  assert.equal(isViewAllowed(legacy, 'legal'), true);
  assert.equal(isViewAllowed(legacy, 'hazard'), true);
  assert.equal(isViewAllowed(legacy, 'risk'), false);
  assert.equal(isViewAllowed(legacy, 'todo'), false);
});

test('E01/01-D 换企业隔离: 不同企业的转入追溯键严格隔离，不复用上个企业记录', () => {
  const entA = getS01FixturePreset('C07');
  const entB = getS01FixturePreset('E01_enterprise_b');
  const keyA = buildScopedTransferKey(entA, 'task-shared-id');
  const keyB = buildScopedTransferKey(entB, 'task-shared-id');
  assert.notEqual(keyA, keyB);
  assert.ok(keyA.includes('demo-org-alpha'));
  assert.ok(keyB.includes('demo-org-beta'));
});

// ---------------------------------------------------------------------------
// 3. E04 Legacy Links, Mismatched Entry/Task & Canonical URLs
// ---------------------------------------------------------------------------
test('E04 旧链接恢复、task/entry 冲突校正与未授权任务拦截', () => {
  const legacy = createLegacyCompatEntitlements();
  assert.equal(parseUrlRoute('?entry=query&task=abc').requestedView, 'legal');
  assert.equal(parseUrlRoute('?entry=inspection&task=abc').requestedView, 'hazard');
  assert.equal(parseUrlRoute('?product=nonexistent').invalidViewParam, true);
  assert.equal(evaluateRouteAccess(legacy, parseUrlRoute('?product=nonexistent')).state, 'denied');

  // Mismatched entry=query with inspection task on C06 -> allowed & auto-corrected to hazard
  const c06 = getS01FixturePreset('C06');
  const fakeInspTask = {
    id: 'task-insp-1',
    context: { kind: 'inspection', enterprise_id: null, case_id: null, item_id: null, condition_version: null },
  } as Pick<Task, 'id' | 'context'>;
  const fakeQueryTask = {
    id: 'task-q-1',
    context: { kind: 'query', enterprise_id: null, case_id: null, item_id: null, condition_version: null },
  } as Pick<Task, 'id' | 'context'>;

  const okCheck = reconcileLoadedTaskWithEntitlement(c06, fakeInspTask);
  assert.deepEqual(okCheck, { allowed: true, targetView: 'hazard', reason: null });

  // Query task opened under C02 (Hazard only) -> MUST be blocked!
  const c02 = getS01FixturePreset('C02');
  const blockedCheck = reconcileLoadedTaskWithEntitlement(c02, fakeQueryTask);
  assert.equal(blockedCheck.allowed, false);
  assert.ok(blockedCheck.reason && blockedCheck.reason.includes('法规查询助手'));

  // Canonical URL formatting
  const legacyUrl = buildCanonicalUrl('http://127.0.0.1:5173/work/?product=risk', {
    view: 'hazard',
    taskId: 't-9',
    isLegacyCompat: true,
  });
  assert.equal(legacyUrl, 'http://127.0.0.1:5173/work/?entry=inspection&task=t-9');

  const riskUrl = buildCanonicalUrl('http://127.0.0.1:5174/?entry=inspection&task=t-9', {
    view: 'risk',
    taskId: 't-9',
    isLegacyCompat: false,
  });
  assert.equal(riskUrl, 'http://127.0.0.1:5174/?product=risk');
});

// ---------------------------------------------------------------------------
// 4. E05 Late Response & Unconfirmed Turn Regression
// ---------------------------------------------------------------------------
test('E05 并发回归: A→慢 B→A 迟到回包不覆盖当前任务，断线后收件核对不重复提交', () => {
  assert.equal(
    shouldApplySelectedTaskResponse({
      requestSeq: 2,
      currentSelectionSeq: 3,
      requestedTaskId: 'task-b',
      desiredTaskId: 'task-a',
      returnedTaskId: 'task-b',
    }),
    false,
  );
  assert.equal(
    shouldApplySelectedTaskResponse({
      requestSeq: 3,
      currentSelectionSeq: 3,
      requestedTaskId: 'task-a',
      desiredTaskId: 'task-a',
      returnedTaskId: 'task-a',
    }),
    true,
  );

  const rec = evaluatePendingTurnReconciliation({
    pending: {
      taskId: 'task-a',
      clientTurnId: 'turn-1',
      submittedText: '核查问题',
      composerKeyAtSubmit: 'task-a',
    },
    task: {
      id: 'task-a',
      messages: [
        { role: 'user', text: '核查问题', time: '2026-12-17T12:00:00+08:00', refs: [], client_turn_id: 'turn-1' },
      ],
    } as unknown as Task,
    currentComposerText: '核查问题 补充一句',
  });
  assert.equal(rec.accepted, true);
  assert.equal(rec.shouldResetAuth, true);
  assert.equal(rec.nextComposerText, '补充一句');
});

// ---------------------------------------------------------------------------
// 5. 01-C Perspective Flip Removal & SWA-4.1 Protocol Integrity Static Guard
// ---------------------------------------------------------------------------
test('01-C & 01-A 静态守卫: 业务主工作区已彻底移除视角翻转且 SWA 协议仅允许 query/inspection', () => {
  const swaFiles = [
    path.join(REPO_ROOT, 'src', 'store', 'SwaContext.tsx'),
    path.join(REPO_ROOT, 'src', 'components', 'swa', 'SwaAppShell.tsx'),
    path.join(REPO_ROOT, 'src', 'components', 'swa', 'SwaWorkspaceShell.tsx'),
    path.join(REPO_ROOT, 'src', 'components', 'swa', 'SwaConversationPane.tsx'),
    path.join(REPO_ROOT, 'src', 'components', 'swa', 'SwaMaterialPanel.tsx'),
  ];
  for (const fp of swaFiles) {
    const src = fs.readFileSync(fp, 'utf8');
    assert.equal(/perspective-process|perspective-assistant|setPerspective|chatCollapsedInProcess/.test(src), false, `${path.basename(fp)} 仍残留翻转开关代码`);
  }

  const protoSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'types', 'swaProtocol.ts'), 'utf8');
  assert.ok(protoSrc.includes("kind: 'query' | 'inspection';"), 'SWA-4.1 Context.kind 必须保持仅允许 query | inspection');
});

console.log(`\n共通过 ${passed} 项第 01 节自动化回归校验。`);
if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}
