import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatRefLocation, resolveTurnEvidence } from '../src/utils/evidenceLocation.ts';
import { buildMessagePresentation, evaluateRefGrade } from '../src/utils/responsePresenter.ts';
import { evaluateCompareEvidence } from '../src/services/swaClient.ts';
import { formatVerbatimQuoteCopy } from '../src/utils/responseCopy.ts';
import type { Ref, State, Task } from '../src/types/swaProtocol.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CASES_PATH = path.join(__dirname, 'fixtures', '02_evidence_cases_a01_a11.json');

interface ExpectedRefCheck {
  summary: string | null;
  count: number | null;
  grade: string;
  copy: boolean;
}

interface EvidenceCaseRecord {
  id: string;
  state: State;
  expected: {
    current: string[];
    other: string[];
    previous: string[] | null;
    pending?: boolean;
    locations: Record<string, ExpectedRefCheck>;
  };
}

interface EvidenceFixtureFile {
  contract: string;
  cases: EvidenceCaseRecord[];
}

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

console.log('=== 安巡智查：原文依据分离展示（A01–A11 与边界场景）自动化校验 ===\n');

const fixture = JSON.parse(fs.readFileSync(CASES_PATH, 'utf8')) as EvidenceFixtureFile;
assert.equal(fixture.contract, 'SWA-4.1');
assert.equal(fixture.cases.length, 11, '验收样例应包含 A01–A11 共 11 组');

// ---------------------------------------------------------------------------
// 1. Official Acceptance Matrix A01–A11 (Exact Match on New + Old API!)
// ---------------------------------------------------------------------------
for (const c of fixture.cases) {
  test(`样例 ${c.id}: 本轮/其他分组、短定位、定位条数、等级与复制权限全量核对`, () => {
    const task = c.state.task;
    assert.ok(task, `${c.id} 必须包含 task`);

    const resolved = resolveTurnEvidence(task, null);
    assert.deepEqual(
      resolved.currentItems.map((it) => it.ref.ref),
      c.expected.current,
      `${c.id} current 引用不匹配`,
    );
    assert.deepEqual(
      resolved.otherItems.map((it) => it.ref.ref),
      c.expected.other,
      `${c.id} other 引用不匹配`,
    );
    assert.equal(
      resolved.isPendingNewTurn,
      Boolean(c.expected.pending),
      `${c.id} pending 状态不匹配`,
    );

    // Verify historical turn switching when `expected.previous` is specified (A05, A07, A11)
    if (c.expected.previous !== null) {
      const assistantMsgs = task.messages.filter((m) => m.role === 'assistant');
      assert.ok(assistantMsgs.length >= 1, `${c.id} 应存在历史助手消息`);
      const prevMsg = assistantMsgs[0];
      const prevResolved = resolveTurnEvidence(task, prevMsg.client_turn_id);
      assert.deepEqual(
        prevResolved.currentItems.map((it) => it.ref.ref),
        c.expected.previous,
        `${c.id} 切换历史轮次后 current 不匹配`,
      );
      assert.equal(prevResolved.isHistoricalSelection, true, `${c.id} 切换后应标明历史轮次`);
    }

    // Verify every single ref's summary, count, grade, copy permission & zero layout-line leak
    for (const [code, expLoc] of Object.entries(c.expected.locations)) {
      const refObj = task.refs.find((r) => r.ref === code);
      assert.ok(refObj, `${c.id} 缺少引用 ${code}`);
      const loc = formatRefLocation(refObj);

      assert.equal(loc.summary, expLoc.summary, `${c.id} ${code} summary 不匹配`);
      assert.equal(loc.count, expLoc.count, `${c.id} ${code} count 不匹配`);
      assert.equal(refObj.grade, expLoc.grade, `${c.id} ${code} grade 不匹配`);
      assert.equal(loc.canCopyQuote, expLoc.copy, `${c.id} ${code} copy 权限不匹配`);
      assert.equal(
        loc.displayLabel.includes('版面行'),
        false,
        `${c.id} ${code} displayLabel 不得出现“版面行”`,
      );

      // Verbatim copy check: valid copyable ref must copy COMPLETE verbatim quote
      if (expLoc.copy) {
        const copied = formatVerbatimQuoteCopy(refObj.quote);
        assert.equal(copied, refObj.quote, `${c.id} ${code} 复制原文必须与有效 quote 逐字一致`);
        assert.equal(copied.includes('版面行'), false, `${c.id} ${code} 复制原文不得夹杂行号清单`);
        assert.equal(copied.endsWith('…'), false, `${c.id} ${code} 复制原文不得被省略号截断`);
      }

      // Old-API backward compatibility check: strip optional fields and re-verify!
      const strippedRef: Ref = { ...refObj };
      delete strippedRef.location_summary;
      delete strippedRef.location_count;
      const oldApiLoc = formatRefLocation(strippedRef);
      assert.equal(oldApiLoc.summary, expLoc.summary, `${c.id} ${code} 旧接口回退 summary 不匹配`);
      assert.equal(oldApiLoc.count, expLoc.count, `${c.id} ${code} 旧接口回退 count 不匹配`);
      assert.equal(oldApiLoc.canCopyQuote, expLoc.copy, `${c.id} ${code} 旧接口回退 copy 不匹配`);
    }
  });
}

// ---------------------------------------------------------------------------
// 2. Detailed Deep Assertions for A01/A02, A03, A08, A09, A10, A11
// ---------------------------------------------------------------------------
test('A01/A02 深度核对: 89+92+76+35=292 条精确定位全可按页分组查验且 A01===A02', () => {
  const a01 = fixture.cases.find((c) => c.id === 'A01')!.state.task!;
  const a02 = fixture.cases.find((c) => c.id === 'A02')!.state.task!;

  let totalEntries = 0;
  for (let i = 0; i < a01.refs.length; i += 1) {
    const l1 = formatRefLocation(a01.refs[i]);
    const l2 = formatRefLocation(a02.refs[i]);
    assert.equal(l1.summary, l2.summary);
    assert.equal(l1.count, l2.count);
    assert.equal(l1.pageGroups.length, l2.pageGroups.length);
    assert.ok(l1.hasExpandableDetails);
    const sumPages = l1.pageGroups.reduce((acc, g) => acc + g.entries.length, 0);
    assert.equal(sumPages, l1.count, `${a01.refs[i].ref} 按页分组条目总数必须等于 count`);
    totalEntries += sumPages;
  }
  assert.equal(totalEntries, 292, 'E1–E4 精确定位总数必须保持 292 条');

  // E1 quote is 3500+ chars; verify full verbatim quote matches without ellipsis truncation
  const e1 = a01.refs[0];
  assert.ok(e1.quote.length > 3000);
  assert.equal(formatVerbatimQuoteCopy(e1.quote), e1.quote);
});

test('A03 深度核对: 不连续页码按页分组为 [1, 3, 4]，绝不虚构第 2 页', () => {
  const a03 = fixture.cases.find((c) => c.id === 'A03')!.state.task!;
  const loc = formatRefLocation(a03.refs[0]);
  assert.equal(loc.summary, '第 1、3–4 页');
  assert.deepEqual(
    loc.pageGroups.map((g) => g.page),
    [1, 3, 4],
  );
  assert.equal(loc.count, 3);
});

test('A08 深度核对: 同名不同版本 compare 保持 E2 在前、E1 在后，不按文件名合并', () => {
  const a08 = fixture.cases.find((c) => c.id === 'A08')!.state.task!;
  const cmp = evaluateCompareEvidence(a08, null);
  assert.equal(cmp.isValidCompare, true);
  assert.deepEqual(
    cmp.compareRefs.map((r) => r.ref),
    ['E2', 'E1'],
  );
  assert.deepEqual(
    cmp.compareRefs.map((r) => r.version),
    ['演示版 B', '演示版 A'],
  );
});

test('A10 深度核对: 超长非标准定位不猜页码/条数，显示“查看精确定位”并保留完整原始串', () => {
  const a10 = fixture.cases.find((c) => c.id === 'A10')!.state.task!;
  const loc = formatRefLocation(a10.refs[0]);
  assert.equal(loc.summary, null);
  assert.equal(loc.count, null);
  assert.equal(loc.displayLabel, '查看精确定位');
  assert.equal(loc.hasExpandableDetails, true);
  assert.equal(loc.rawLocation, a10.refs[0].location);
  assert.equal(loc.pageGroups.length, 0);
});

test('A11 深度核对: 忙态新轮不沿用旧轮 compare/refs，不暴露空引文复制', () => {
  const a11 = fixture.cases.find((c) => c.id === 'A11')!.state.task!;
  const resolved = resolveTurnEvidence(a11, null);
  assert.equal(resolved.isPendingNewTurn, true);
  assert.deepEqual(resolved.currentItems, []);
  assert.deepEqual(
    resolved.otherItems.map((it) => it.ref.ref),
    ['E1'],
  );
  assert.equal(resolved.otherItems[0].locationInfo.canCopyQuote, false);
  const cmp = evaluateCompareEvidence(a11, null);
  assert.equal(cmp.isValidCompare, false);
});

// ---------------------------------------------------------------------------
// 3. Required Edge Cases (给Gemini.md Acceptance #1)
// ---------------------------------------------------------------------------
test('边界 1: 跨任务复用 E1 编号，作用域键严格隔离，不串引文与定位', () => {
  const a01 = fixture.cases.find((c) => c.id === 'A01')!.state.task!;
  const a09 = fixture.cases.find((c) => c.id === 'A09')!.state.task!;
  const r1 = resolveTurnEvidence(a01, null);
  const r9 = resolveTurnEvidence(a09, null);

  assert.equal(r1.currentItems[0].ref.ref, 'E1');
  assert.equal(r9.currentItems[0].ref.ref, 'E1');
  assert.notEqual(r1.currentItems[0].itemKey, r9.currentItems[0].itemKey);
  assert.equal(r1.currentItems[0].locationInfo.summary, '第 1–8 页');
  assert.equal(r9.currentItems[0].locationInfo.summary, '第十条 · 第 3 页');
  assert.notEqual(r1.currentItems[0].ref.quote, r9.currentItems[0].ref.quote);
});

test('边界 2: msg.refs 编号重复与缺失、task.refs 同名编号均安全处理且不乱序', () => {
  const baseTask = structuredClone(fixture.cases.find((c) => c.id === 'A08')!.state.task!) as Task;
  baseTask.messages[1].refs = ['E2', 'E1', 'E2', 'E99'];
  // Duplicate E1 entry inside task.refs
  baseTask.refs.push({
    ...baseTask.refs[0],
    version: '演示版 A-副本',
  });

  const resolved = resolveTurnEvidence(baseTask, null);
  assert.deepEqual(
    resolved.currentItems.map((it) => it.ref.ref),
    ['E2', 'E1'],
    '重复编号必须去重并保序',
  );
  assert.deepEqual(resolved.missingRefCodes, ['E99'], '缺失编号须显式记录');
  assert.equal(resolved.currentItems[1].isDuplicateCode, true, '同名任务引用应标记 isDuplicateCode');
  assert.equal(resolved.otherItems.length, 1, '重复副本落入 otherItems 且 key 不冲突');
  assert.notEqual(resolved.currentItems[1].itemKey, resolved.otherItems[0].itemKey);

  // Also check buildMessagePresentation tracks missingRefCodes & deduplicates matchedRefs
  const pres = buildMessagePresentation({
    task: baseTask,
    msg: baseTask.messages[1],
    msgIndex: 1,
    capabilities: null,
    isLiveBuild: true,
  });
  assert.deepEqual(
    pres.matchedRefs.map((r) => r.ref),
    ['E2', 'E1'],
  );
  assert.deepEqual(pres.missingRefCodes, ['E99']);
  assert.equal(pres.actions.canViewBasis, true);
});

test('边界 3: 缺失可选与核心字段（空 location/version/title/quote）不崩溃、不猜页码', () => {
  const bareRef: Ref = {
    ref: 'E1',
    source_id: '',
    title: '',
    category: '',
    version: '',
    valid: true,
    grade: 'clue',
    location: '',
    quote: '',
    restriction: '',
  };
  const loc = formatRefLocation(bareRef);
  assert.equal(loc.summary, null);
  assert.equal(loc.count, null);
  assert.equal(loc.displayLabel, '查看精确定位');
  assert.equal(loc.hasExpandableDetails, false);
  assert.equal(loc.canCopyQuote, false);
  assert.equal(evaluateRefGrade(bareRef).label, '仅题录');
});

test('边界 4: 后端返回无效/超长/含行号或含等级词的 location_summary 与非法 location_count 时安全回退', () => {
  const basePdfRef = fixture.cases.find((c) => c.id === 'A03')!.state.task!.refs[0];

  const badSummaries: unknown[] = [
    'PDF 1 页 · 版面行 2–3',
    '第 1 页 · 节选',
    '完整条文 · 第 1 页',
    '第 1 页；第 2 页',
    '第 1 页\n第 2 页',
    '引用展示测试资料（虚构） 第 1 页',
    '超长摘要'.repeat(20),
    '',
    '   ',
    12345,
  ];

  for (const bad of badSummaries) {
    const mutated = {
      ...basePdfRef,
      location_summary: bad as string,
      location_count: -5,
    };
    const loc = formatRefLocation(mutated);
    // Must reject bad summary/count and fall back cleanly to reliably parsed PDF values!
    assert.equal(loc.summary, '第 1、3–4 页', `无效 summary=${String(bad)} 未正确回退`);
    assert.equal(loc.count, 3, `非法 count=-5 未正确回退`);
  }

  // Non-PDF unparseable with bad backend summary -> must fall back to null ("查看精确定位")
  const badUnparseable: Ref = {
    ...fixture.cases.find((c) => c.id === 'A10')!.state.task!.refs[0],
    location_summary: '版面行 1–99 · 节选',
    location_count: 0,
  };
  const fallbackLoc = formatRefLocation(badUnparseable);
  assert.equal(fallbackLoc.summary, null);
  assert.equal(fallbackLoc.count, null);
  assert.equal(fallbackLoc.displayLabel, '查看精确定位');
});

test('边界 5: 混合可解析与不可解析段的 location 不做部分猜页，保留原串供核查', () => {
  const mixedRef: Ref = {
    ref: 'E1',
    source_id: 'mix',
    title: '混合定位测试',
    category: '公用依据',
    version: 'V1',
    valid: true,
    grade: 'excerpt',
    location: 'PDF 1 页 · 版面行 1–2；附录A 未标页码条款',
    quote: '用于核对混合定位回退的有效节选。',
    restriction: '',
  };
  const loc = formatRefLocation(mixedRef);
  assert.equal(loc.summary, null);
  assert.equal(loc.count, null);
  assert.equal(loc.displayLabel, '查看精确定位');
  assert.equal(loc.pageGroups.length, 0);
  assert.equal(loc.hasExpandableDetails, true);
  assert.equal(loc.rawLocation, mixedRef.location);
});

console.log(`\n共通过 ${passed} 项原文依据分离展示自动化校验。`);
if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}
