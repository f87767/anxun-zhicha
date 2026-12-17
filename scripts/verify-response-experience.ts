import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSafeMarkdownToAst, inlinesToPlainText } from '../src/utils/safeMarkdown.ts';
import {
  formatAnswerForMarkdownCopy,
  formatAnswerForOfficeCopy,
  formatVerbatimQuoteCopy,
} from '../src/utils/responseCopy.ts';
import {
  classifyAndGroupWarnings,
  dedupeTaskWarningsAgainstMessages,
  detectCompletenessBanner,
  formatLineNumberRanges,
} from '../src/utils/noticeSystem.ts';
import { classifyOperationError, sanitizeTechDetails } from '../src/utils/errorRecovery.ts';
import {
  buildMessagePresentation,
  classifyMissingCause,
  evaluateRefGrade,
} from '../src/utils/responsePresenter.ts';
import type { State } from '../src/types/swaProtocol.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CASES_16_PATH = path.join(__dirname, 'fixtures', '01_response_cases_16.json');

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

console.log('=== 安巡智查：全局回答呈现、提示聚合与异常恢复自动化校验 ===\n');

// ---------------------------------------------------------------------------
// 1. Safe Markdown Parser & Domain Preservation Tests
// ---------------------------------------------------------------------------
test('Markdown: 场景甲含表 A.1～A.8、中文全角标点加粗、无空行八项列表与可点击真引用', () => {
  const md = [
    '### 特殊作业安全作业票清单',
    '',
    '根据已核对资料中的 **表 A.1～A.8**，涵盖以下八类作业票 [E1]：',
    '- **动火安全作业票**（分特级、一级、二级动火）',
    '- **受限空间安全作业票**（氧含量 19.5%～21%）',
    '- **盲板抽堵安全作业票**（统一编号）',
    '- **高处安全作业票**（2 m 及以上，Ⅰ～Ⅳ 级）',
    '- **吊装安全作业票**（6 级以上大风停止）',
    '- **临时用电安全作业票**（一机一闸一保护）',
    '- **动土安全作业票**（深度超 0.5 m）',
    '- **断路安全作业票**（警示标志）',
    '',
    '请结合条文 5.1、5.1.2 与 **（一）** **《安全生产法》** 进一步核对。',
  ].join('\n');

  const ast = parseSafeMarkdownToAst(md, { verifiedRefCodes: new Set(['E1']) });
  assert.equal(ast[0].type, 'heading');
  assert.equal(ast[1].type, 'paragraph');
  assert.equal(ast[2].type, 'list');
  assert.equal(ast[3].type, 'paragraph');

  // Verify bold around 表 A.1～A.8 and verified [E1] citation token
  if (ast[1].type === 'paragraph') {
    const tokens = ast[1].lines[0];
    assert.ok(tokens.some((t) => t.type === 'strong' && inlinesToPlainText(t.children) === '表 A.1～A.8'));
    assert.ok(tokens.some((t) => t.type === 'citation' && t.refCode === 'E1'));
  }

  // Verify all 8 list items preserved in original order with bold labels
  if (ast[2].type === 'list') {
    assert.equal(ast[2].ordered, false);
    assert.equal(ast[2].items.length, 8);
    const first = ast[2].items[0].lines[0];
    assert.ok(first[0].type === 'strong' && inlinesToPlainText(first[0].children) === '动火安全作业票');
    const eighth = ast[2].items[7].lines[0];
    assert.ok(eighth[0].type === 'strong' && inlinesToPlainText(eighth[0].children) === '断路安全作业票');
  }

  // Verify Chinese full-width punctuation inside bold (`**（一）**`, `**《安全生产法》**`) + `5.1、5.1.2` preserved
  if (ast[3].type === 'paragraph') {
    const tokens = ast[3].lines[0];
    assert.ok(tokens.some((t) => t.type === 'strong' && inlinesToPlainText(t.children) === '（一）'));
    assert.ok(tokens.some((t) => t.type === 'strong' && inlinesToPlainText(t.children) === '《安全生产法》'));
    assert.ok(inlinesToPlainText(tokens).includes('5.1、5.1.2'));
  }
});

test('Markdown: 跳号有序列表不重排、嵌套列表、宽表格、未闭合标记与 XSS/假引用防护', () => {
  const md = [
    '1. 第一项：温度 `-15℃～45℃`，占比 `110%` 与 `30%`（见 5.1.2 与表 A.1）。',
    '3. 第三项（跳号必须保留为 3.）[E1][E99]',
    '   - 嵌套子项一',
    '   - 嵌套子项二 ![恶意图](https://evil.invalid/track.png)',
    '5. 第五项含未闭合 **待核实尾注',
    '',
    '| 列一 | 列二 |',
    '| --- | ---: |',
    '| A | 100% |',
    '',
    '安全校验：<script>alert(1)</script> [坏链接](javascript:alert(1)) [真链接](https://example.invalid/doc)',
    '',
    '```text',
    '未闭合流式代码块 x = 1',
  ].join('\n');

  const ast = parseSafeMarkdownToAst(md, { verifiedRefCodes: new Set(['E1']) });
  const listBlk = ast.find((b) => b.type === 'list');
  assert.ok(listBlk && listBlk.type === 'list');
  assert.deepEqual(
    listBlk.items.map((it) => it.marker),
    ['1.', '3.', '5.'],
    'Ordered list MUST preserve exact skipped markers 1., 3., 5.',
  );

  // Item 2: E1 is citation, E99 stays plain text; nested list neutralizes external image
  const item3Tokens = listBlk.items[1].lines[0];
  assert.ok(item3Tokens.some((t) => t.type === 'citation' && t.refCode === 'E1'));
  assert.ok(!item3Tokens.some((t) => t.type === 'citation' && t.refCode === 'E99'));
  assert.ok(inlinesToPlainText(item3Tokens).includes('[E99]'));
  assert.equal(listBlk.items[1].children.length, 1);
  if (listBlk.items[1].children[0].type === 'list') {
    const sub2 = inlinesToPlainText(listBlk.items[1].children[0].items[1].lines[0]);
    assert.ok(sub2.includes('[未加载外链图片：恶意图]'));
  }

  // Item 3: unclosed `**` kept literally intact
  const item5Text = inlinesToPlainText(listBlk.items[2].lines[0]);
  assert.ok(item5Text.includes('**待核实尾注'), 'Unclosed ** must remain verbatim');

  // Table parsed cleanly
  const tbl = ast.find((b) => b.type === 'table');
  assert.ok(tbl && tbl.type === 'table');
  assert.equal(tbl.headers.length, 2);
  assert.equal(tbl.alignments[1], 'right');

  // Security check: javascript: neutralized, https: preserved, <script> stays plain text
  const secPara = ast.find(
    (b) => b.type === 'paragraph' && inlinesToPlainText(b.lines[0]).includes('<script>'),
  );
  assert.ok(secPara && secPara.type === 'paragraph');
  const secTokens = secPara.lines[0];
  assert.ok(!secTokens.some((t) => t.type === 'link' && t.href.startsWith('javascript:')));
  assert.ok(secTokens.some((t) => t.type === 'link' && t.href === 'https://example.invalid/doc'));

  // Unclosed codeblock parsed safely without throwing
  const codeBlk = ast.find((b) => b.type === 'codeblock');
  assert.ok(codeBlk && codeBlk.type === 'codeblock' && codeBlk.unclosed === true);
});

// ---------------------------------------------------------------------------
// 2. Notice Classification, Line-Range Compression & Cross-View Deduplication
// ---------------------------------------------------------------------------
test('Notices: 连续与非连续行号压缩去重（场景乙 3–14 行涉及 12 行）', () => {
  assert.equal(formatLineNumberRanges([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]), '3–14');
  assert.equal(formatLineNumberRanges([10, 3, 5, 4, 8, 11, 3, 8]), '3–5、8、10–11');
  assert.equal(formatLineNumberRanges([7]), '7');

  const warnings12 = Array.from({ length: 12 }, (_, i) =>
    `答复第 ${i + 3} 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。`,
  );
  const groups = classifyAndGroupWarnings(warnings12, 'turn-b');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].category, 'omission');
  assert.equal(groups[0].compressedLineRange, '3–14');
  assert.equal(groups[0].parsedLineNumbers?.length, 12);
  assert.ok(groups[0].summary?.includes('原答复第 3–14 行，涉及 12 行'));

  const banner = detectCompletenessBanner(
    '以下是《虚构规范》的主要章节与完整目录：\n\n### 附录\n- **附录 A** 样式',
    groups,
  );
  assert.ok(banner);
  assert.equal(banner.isDirectoryIncomplete, true);
  assert.equal(banner.headline, '部分内容未能核对，已省略。以下内容不能作为完整目录使用。');
});

test('Notices: 旧文案兼容、授权提示与省略/证据严格分流、未知警告保真', () => {
  const mixed = [
    '部分说法的来源编号、条号或量值无法核对，未展示，请核实原件。',
    '模型转录已省略，请以引用卡的原文为准。',
    '本轮未授权改稿',
    '本轮未授权生成文件',
    '自定义扩展提示：静电跨接测试周期需由电气专业复核。',
  ];
  const groups = classifyAndGroupWarnings(mixed, 'turn-mixed');
  const om = groups.find((g) => g.category === 'omission');
  const auth = groups.find((g) => g.category === 'authorization');
  const unk = groups.find((g) => g.category === 'unknown');

  assert.ok(om, 'Legacy omission warnings must be classified as omission');
  assert.equal(om.parsedLineNumbers, undefined, 'No fabricated line count when none present');
  assert.equal(om.rawItems.length, 2);

  assert.ok(auth, 'Authorization notices must be strictly separated from omission/evidence');
  assert.equal(auth.severity, 'info');
  assert.ok(auth.title.includes('未授权改稿或生成文件'));
  assert.equal(auth.rawItems.length, 2);

  assert.ok(unk, 'Unknown warnings must never be silently dropped');
  assert.equal(unk.title, '自定义扩展提示：静电跨接测试周期需由电气专业复核。');

  const banner = detectCompletenessBanner('一般性检查方向：1. 查验防爆合格证。', groups);
  assert.ok(banner);
  assert.equal(banner.isDirectoryIncomplete, false);
  assert.equal(banner.headline, '部分内容未能核对，已省略。当前回答不完整。');
});

test('Notices: 跨视图任务警告去重（不重复铺12条，也不把任务级警告归错到最新消息）', () => {
  const w12 = Array.from({ length: 12 }, (_, i) =>
    `答复第 ${i + 3} 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。`,
  );
  const taskWide = '历史任务级待核：需补充区域边界图原件。';
  const res = dedupeTaskWarningsAgainstMessages([...w12, taskWide], [
    {
      role: 'assistant',
      text: '...',
      time: '2026-12-16T18:01:00+08:00',
      refs: [],
      client_turn_id: 't1',
      result: { kind: 'answer', warnings: w12 },
    },
  ]);
  assert.equal(res.mirroredInMessagesCount, 12);
  assert.deepEqual(res.uniqueTaskWarnings, [taskWide]);
});

// ---------------------------------------------------------------------------
// 3. Office / Markdown / Verbatim Quote Copy Formatter Tests
// ---------------------------------------------------------------------------
test('Copy: 办公纯文本保留层级与跳号并附带不完整提示；原文复制逐字保真', () => {
  const md = '### 核查清单\n\n1. **第一项**\n3. **第三项**\n   - 子项\n\n| A | B |\n| --- | --- |\n| 1 | 2 |';
  const office = formatAnswerForOfficeCopy(md, {
    completenessNotice: '部分内容未能核对，已省略。当前回答不完整。',
  });
  assert.ok(office.startsWith('【提示】部分内容未能核对，已省略。当前回答不完整。'));
  assert.ok(!office.includes('###'));
  assert.ok(!office.includes('**第一项**'));
  assert.ok(office.includes('1. 第一项'));
  assert.ok(office.includes('3. 第三项'));
  assert.ok(office.includes('  • 子项'));
  assert.ok(office.includes('A\tB'));

  const mdCopy = formatAnswerForMarkdownCopy(md, {
    completenessNotice: '部分内容未能核对，已省略。当前回答不完整。',
  });
  assert.ok(mdCopy.startsWith('> 部分内容未能核对，已省略。当前回答不完整。'));
  assert.ok(mdCopy.includes('### 核查清单'));

  const verbatim = '7.2.4 干式除尘器应规范采用锁气卸灰装置。\n  第二行原样保留。';
  assert.equal(formatVerbatimQuoteCopy(verbatim), verbatim);
});

// ---------------------------------------------------------------------------
// 4. Unified Error & Recovery Classification + Tech Detail Sanitization
// ---------------------------------------------------------------------------
test('Errors: 覆盖 400/403/404(路径与资源)/409(冲突与忙)/413/429/5xx/下载失败/断网与脱敏', () => {
  assert.equal(classifyOperationError({ operation: 'ask', status: 400 }).badgeLabel, '输入待调整');
  assert.equal(
    classifyOperationError({ operation: 'ask', status: 403, code: 'QUERY_READONLY' }).badgeLabel,
    '权限受限',
  );
  assert.equal(
    classifyOperationError({ operation: 'connect', status: 404, code: 'API_PATH_NOT_FOUND' }).badgeLabel,
    '接口路径异常',
  );
  assert.equal(
    classifyOperationError({ operation: 'ask', status: 404, code: 'TASK_NOT_FOUND' }).badgeLabel,
    '对象不存在',
  );
  const rev409 = classifyOperationError({ operation: 'save', status: 409, code: 'REV_CONFLICT', currentRev: 4 });
  assert.equal(rev409.badgeLabel, '版本冲突');
  assert.ok(rev409.title.includes('rev 4'));
  assert.equal(
    classifyOperationError({ operation: 'ask', status: 409, code: 'TASK_BUSY' }).badgeLabel,
    '任务正忙',
  );
  assert.equal(classifyOperationError({ operation: 'upload', status: 413 }).badgeLabel, '文件超限');
  assert.equal(classifyOperationError({ operation: 'ask', status: 429 }).badgeLabel, '请求过频');

  const dlFail = classifyOperationError({ operation: 'download', status: 503, code: 'FILE_IO_ERROR' });
  assert.equal(dlFail.badgeLabel, '下载失败');
  assert.equal(dlFail.recommendedAction, 'retry_download');
  assert.ok(dlFail.impact.includes('不会自动重新生成'));

  const askDrop = classifyOperationError({ operation: 'ask', status: 0, isNetworkOrTimeout: true });
  assert.equal(askDrop.recommendedAction, 'check_receipt');

  const saveDrop = classifyOperationError({ operation: 'save', status: 0, isNetworkOrTimeout: true });
  assert.equal(saveDrop.badgeLabel, '保存结果待核');
  assert.ok(saveDrop.impact.includes('不会直接宣称已保存或未保存'));

  // Sanitization check: must scrub stack traces, filesystem paths, host URLs, bearer/sk tokens
  const scrubbed = sanitizeTechDetails({
    operation: 'ask',
    status: 500,
    code: 'INTERNAL_ERR',
    message:
      'Error at http://10.0.0.8:8080/internal/model path C:\\Users\\admin\\secret.py Bearer eyJhbGciOiJIUzI1NiJ9 sk-live123456789\n    at processTicks (node:internal/process:95:5)',
  });
  assert.ok(scrubbed);
  assert.ok(!scrubbed.includes('10.0.0.8'));
  assert.ok(!scrubbed.includes('C:\\Users\\admin'));
  assert.ok(!scrubbed.includes('eyJhbGci'));
  assert.ok(!scrubbed.includes('sk-live123456789'));
  assert.ok(!scrubbed.includes('processTicks'));
});

// ---------------------------------------------------------------------------
// 5. Missing Cause & Ref Grade Evaluation
// ---------------------------------------------------------------------------
test('Presenter: missing 精细区分与 Ref 四级核对规则', () => {
  assert.equal(classifyMissingCause('仅有题录登记，未收录正文', [], []).cause, 'only_catalog');
  assert.equal(classifyMissingCause('未找到 2022 版本资料', [], []).cause, 'version_not_found');
  assert.equal(classifyMissingCause('当前账号无权限访问企业受限台账', [], []).cause, 'no_permission');
  assert.equal(classifyMissingCause('尚缺核定产能与连续三个自然月产量数据，无法判定', [], []).cause, 'insufficient_evidence');
  assert.equal(classifyMissingCause('信息待补充', [], []).cause, 'general');

  assert.equal(
    evaluateRefGrade({
      ref: 'E1',
      title: '规范',
      category: '标准',
      version: '2026版',
      location: '第1条',
      quote: '原文',
      valid: true,
      grade: 'full',
    }).canClaimFullQuote,
    true,
  );
  assert.equal(
    evaluateRefGrade({
      ref: 'E2',
      title: '规范',
      category: '标准',
      version: '2026版',
      location: '第1条',
      quote: '',
      valid: true,
      grade: 'full',
    }).canClaimFullQuote,
    false,
  );
  assert.equal(
    evaluateRefGrade({
      ref: 'E3',
      title: '规范',
      category: '标准',
      version: '2026版',
      location: '第1条',
      quote: '原文',
      valid: false,
      grade: 'full',
    }).tone,
    'danger',
  );
});

// ---------------------------------------------------------------------------
// 6. Full 16-Case Fixture Matrix End-to-End Presentation Verification
// ---------------------------------------------------------------------------
test('Fixture 16 Cases: 全部 16 组模拟状态均生成预期展示模型与动作权限', () => {
  const raw = JSON.parse(fs.readFileSync(CASES_16_PATH, 'utf8')) as {
    cases: { id: string; title: string; state: State }[];
  };
  assert.equal(raw.cases.length, 16, 'Expected 16 test cases');

  const byId = new Map(raw.cases.map((c) => [c.id, c]));

  // Case 01: Scenario A — clean answer (no noisy badge, verified E1, canViewBasis=true)
  const c1 = byId.get('case-01-markdown-list')!.state.task!;
  const p1 = buildMessagePresentation({ task: c1, msg: c1.messages[1], msgIndex: 1 });
  assert.equal(p1.primaryBadge, null, 'Plain clean answer omits noisy repeating badge');
  assert.equal(p1.completenessBanner, null);
  assert.equal(p1.actions.canViewBasis, true);
  assert.equal(p1.verifiedRefCodes.has('E1'), true);

  // Case 02: Scenario B — directory incomplete + 3..14 (12 lines) + deduped task warnings
  const c2 = byId.get('case-02-omitted-directory')!.state.task!;
  const p2 = buildMessagePresentation({ task: c2, msg: c2.messages[1], msgIndex: 1 });
  assert.equal(
    p2.completenessBanner?.headline,
    '部分内容未能核对，已省略。以下内容不能作为完整目录使用。',
  );
  assert.equal(p2.groupedNotices[0].compressedLineRange, '3–14');
  assert.equal(p2.groupedNotices[0].parsedLineNumbers?.length, 12);
  const d2 = dedupeTaskWarningsAgainstMessages(c2.warnings, c2.messages);
  assert.equal(d2.uniqueTaskWarnings.length, 0);
  assert.equal(d2.mirroredInMessagesCount, 12);

  // Case 03: No refs + mixed legacy omission + auth + unknown + independent task warning
  const c3 = byId.get('case-03-omission-no-refs-mixed-causes')!.state.task!;
  const p3 = buildMessagePresentation({ task: c3, msg: c3.messages[1], msgIndex: 1 });
  assert.equal(p3.actions.canViewBasis, false, 'Must NOT show 查看依据 when turn has 0 refs');
  assert.equal(p3.completenessBanner?.headline, '部分内容未能核对，已省略。当前回答不完整。');
  assert.ok(p3.groupedNotices.some((g) => g.category === 'authorization'));
  assert.ok(p3.groupedNotices.some((g) => g.category === 'unknown'));
  const d3 = dedupeTaskWarningsAgainstMessages(c3.warnings, c3.messages);
  assert.equal(d3.uniqueTaskWarnings.length, 1);

  // Case 04: Quote 4 grades
  const c4 = byId.get('case-04-quote-four-grades')!.state.task!;
  const p4 = buildMessagePresentation({ task: c4, msg: c4.messages[1], msgIndex: 1 });
  assert.equal(p4.fullVerbatimRefs.length, 1);
  assert.equal(p4.fullVerbatimRefs[0].ref, 'E1');
  assert.equal(p4.hasInvalidRef, true);

  // Case 05 & 06: Valid vs Incomparable compare
  const c5 = byId.get('case-05-compare-valid')!.state.task!;
  const p5 = buildMessagePresentation({ task: c5, msg: c5.messages[1], msgIndex: 1 });
  assert.equal(p5.compareEval?.isValidCompare, true);
  assert.equal(p5.hasExcerptOrClueRef, true);

  const c6 = byId.get('case-06-compare-incomparable')!.state.task!;
  const p6 = buildMessagePresentation({ task: c6, msg: c6.messages[1], msgIndex: 1 });
  assert.equal(p6.compareEval?.isValidCompare, false);
  assert.equal(p6.compareEval?.isIncomparableCompareTurn, true);

  // Case 08: Missing 3 distinct causes in one thread
  const c8 = byId.get('case-08-missing-variants')!.state.task!;
  assert.equal(
    buildMessagePresentation({ task: c8, msg: c8.messages[1], msgIndex: 1 }).missingGuidance?.cause,
    'only_catalog',
  );
  assert.equal(
    buildMessagePresentation({ task: c8, msg: c8.messages[3], msgIndex: 3 }).missingGuidance?.cause,
    'insufficient_evidence',
  );
  assert.equal(
    buildMessagePresentation({ task: c8, msg: c8.messages[5], msgIndex: 5 }).missingGuidance?.cause,
    'no_permission',
  );

  // Case 10: Exported exact=true vs mismatched number 99
  const c10 = byId.get('case-10-exported-exact-vs-unverified')!.state.task!;
  const p10Ok = buildMessagePresentation({ task: c10, msg: c10.messages[1], msgIndex: 1 });
  const p10Bad = buildMessagePresentation({ task: c10, msg: c10.messages[3], msgIndex: 3 });
  assert.equal(p10Ok.exportView?.status, 'verified');
  assert.equal(p10Ok.actions.canDownloadExport, true);
  assert.equal(p10Bad.exportView?.status, 'unverified');
  assert.equal(p10Bad.actions.canDownloadExport, false);

  // Case 11: Stopped interrupted neutral completeness
  const c11 = byId.get('case-11-stopped-interrupted')!.state.task!;
  const p11 = buildMessagePresentation({ task: c11, msg: c11.messages[1], msgIndex: 1 });
  assert.equal(p11.kind, 'stopped');
  assert.ok(p11.completenessBanner && p11.completenessBanner.severity === 'info');

  // Case 12: Failed + empty text anomaly NEVER treated as success
  const c12 = byId.get('case-12-failed-and-empty')!.state.task!;
  const p12Fail = buildMessagePresentation({ task: c12, msg: c12.messages[1], msgIndex: 1 });
  const p12Empty = buildMessagePresentation({ task: c12, msg: c12.messages[3], msgIndex: 3 });
  assert.equal(p12Fail.kind, 'failed');
  assert.equal(p12Fail.actions.canTransferToInspection, false);
  assert.equal(p12Empty.isEmptyAnomaly, true);
  assert.equal(p12Empty.actions.canTransferToInspection, false);

  // Case 13: Legacy (!result) & Unknown future kind -> conservative read-only!
  const c13 = byId.get('case-13-legacy-and-unknown')!.state.task!;
  const p13Legacy = buildMessagePresentation({ task: c13, msg: c13.messages[1], msgIndex: 1 });
  const p13Unknown = buildMessagePresentation({ task: c13, msg: c13.messages[3], msgIndex: 3 });
  assert.equal(p13Legacy.isConservativeReadOnly, true);
  assert.equal(p13Legacy.actions.canTransferToInspection, false);
  assert.equal(p13Legacy.actions.canRetryTurn, false);
  assert.equal(p13Unknown.isUnknownKind, true);
  assert.equal(p13Unknown.isConservativeReadOnly, true);
  assert.equal(p13Unknown.actions.canTransferToInspection, false);
  assert.equal(p13Unknown.actions.canRetryTurn, false);

  // Case 14: 100-warning stress expansion
  const c14 = JSON.parse(JSON.stringify(byId.get('case-14-100-warnings-stress')!.state.task!));
  const w100: string[] = [];
  for (let ln = 3; ln <= 98; ln += 1) {
    w100.push(`答复第 ${ln} 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。`);
  }
  w100.push(w100[0], w100[7], w100[47], w100[95]); // 100 entries, 96 unique lines
  c14.messages[1].result.warnings = w100;
  const p14 = buildMessagePresentation({ task: c14, msg: c14.messages[1], msgIndex: 1 });
  assert.equal(p14.groupedNotices.length, 1);
  assert.equal(p14.groupedNotices[0].compressedLineRange, '3–98');
  assert.equal(p14.groupedNotices[0].parsedLineNumbers?.length, 96);
  assert.equal(p14.groupedNotices[0].rawItems.length, 96);
});

console.log(`\n全部通过：${passed} / ${passed} 项回答体验与异常处理自动化校验。`);
