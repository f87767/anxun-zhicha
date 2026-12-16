import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createSwaHttpTransport,
  evaluateCompareEvidence,
  evaluatePendingTurnReconciliation,
  evaluateTurnDelivery,
  generateClientTurnId,
  parseContentDispositionFilename,
  shouldApplySelectedTaskResponse,
  stripSubmittedPrefixFromComposer,
  SwaClientError,
  validateCapabilitiesContract,
  validateUploadBatch,
} from '../src/services/swaClient.ts';
import { createSwaFixtureController } from '../src/dev/swaFixtureAdapter.ts';
import type { Ask, Capabilities, State } from '../src/types/swaProtocol.ts';

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function pollUntilIdle(
  getState: (id: string) => Promise<State>,
  taskId: string,
  maxTries = 30,
): Promise<State> {
  for (let i = 0; i < maxTries; i += 1) {
    const st = await getState(taskId);
    if (st.task && !st.task.busy) return st;
    await sleep(10);
  }
  throw new Error(`Task ${taskId} did not finish polling`);
}

// =========================================================================
// 1. Same-Origin HTTP Transport Wire Contract & Validation Tests
// =========================================================================
{
  const seenRequests: { url: string; method: string; headers: Record<string, string>; cache?: RequestCache }[] = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const headers: Record<string, string> = {};
    if (init?.headers && typeof init.headers === 'object') {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
        headers[k.toLowerCase()] = String(v);
      }
    }
    seenRequests.push({ url, method, headers, cache: init?.cache });

    if (url === '/inspection/api/capabilities') {
      const caps: Capabilities = {
        contract: 'SWA-4.1',
        mode: 'live',
        local_ready: true,
        features: { attachments: true, draft: true, word: true, office: false, images: false },
      };
      return new Response(JSON.stringify(caps), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/inspection/api/ask') {
      return new Response(
        JSON.stringify({ code: 'REV_CONFLICT', error: '此稿已有更新，请刷新后核对' }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.startsWith('/inspection/api/file?')) {
      return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition':
            "attachment; filename*=UTF-8''%E6%9D%BE%E6%9F%8F%E6%96%B9%E6%A1%88_v1.docx",
        },
      });
    }
    return new Response(JSON.stringify({ error: 'Not Found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const http = createSwaHttpTransport({ fetchImpl: mockFetch });
  const caps = await http.getCapabilities();
  assert.equal(caps.contract, 'SWA-4.1');
  assert.equal(caps.mode, 'live');
  assert.equal(seenRequests[0].cache, 'no-store', 'GET capabilities MUST set cache: no-store');

  // Contract validation guards
  assert.equal(validateCapabilitiesContract(caps, true).ok, true);
  assert.equal(
    validateCapabilitiesContract({ ...caps, mode: 'fixture' }, true).ok,
    false,
    'Live build MUST reject mode=fixture from server',
  );
  assert.equal(
    validateCapabilitiesContract({ ...caps, contract: 'SWA-3.0' }, false).ok,
    false,
    'Unknown contract MUST fail validation',
  );

  // 409 REV_CONFLICT handling & X-Inspection: 1 header verification
  await assert.rejects(
    () =>
      http.ask({
        task: 't1',
        rev: 1,
        client_turn_id: generateClientTurnId(),
        question: '测试冲突',
        model: 'local',
        public: true,
        allow_draft: false,
        draft_fields: [],
        allow_export: false,
      }),
    (err: unknown) => {
      assert.ok(err instanceof SwaClientError);
      assert.equal(err.status, 409);
      assert.equal(err.code, 'REV_CONFLICT');
      return true;
    },
  );
  assert.equal(seenRequests[1].headers['x-inspection'], '1', 'POST MUST send X-Inspection: 1');

  // File download & UTF-8 Content-Disposition parsing
  const dl = await http.downloadExportFile('t1', 1);
  assert.equal(dl.filename, '松柏方案_v1.docx');
  assert.equal(
    parseContentDispositionFilename('attachment; filename="report.docx"', 'fallback.docx'),
    'report.docx',
  );

  // Upload batch validation rules (TXT/DOCX/PDF only; 1..12 files; <=10MiB/file; <=32MiB/batch; <=30 total)
  const makeMockFile = (name: string, sizeBytes: number) =>
    ({ name, size: sizeBytes } as unknown as File);

  assert.equal(validateUploadBatch([makeMockFile('a.txt', 100), makeMockFile('b.pdf', 1000)], 0).ok, true);
  assert.equal(validateUploadBatch([makeMockFile('photo.png', 100)], 0).ok, false, 'PNG MUST be rejected');
  assert.equal(validateUploadBatch([makeMockFile('sheet.xlsx', 100)], 0).ok, false, 'XLSX MUST be rejected');
  assert.equal(validateUploadBatch([makeMockFile('arc.zip', 100)], 0).ok, false, 'ZIP MUST be rejected');
  assert.equal(validateUploadBatch([makeMockFile('huge.pdf', 11 * 1024 * 1024)], 0).ok, false, '>10MiB rejected');
  assert.equal(
    validateUploadBatch(
      Array.from({ length: 13 }, (_, i) => makeMockFile(`f${i}.txt`, 10)),
      0,
    ).ok,
    false,
    '>12 files per batch rejected',
  );
  assert.equal(
    validateUploadBatch([makeMockFile('x.txt', 10)], 30).ok,
    false,
    '>30 total attachments rejected',
  );
}

// =========================================================================
// 2. Stateful Multi-Turn SWA-4.1 Fixture Walkthrough & Captures Recording
// =========================================================================
const ctrl = createSwaFixtureController({ persistInLocalStorage: false, simulatedDelayMs: 5 });
const tr = ctrl.transport;
const caps = await tr.getCapabilities();

const recordedCases: { id: string; ask: Ask; state: State }[] = [];

// ---- Flow A: Continuous Query on SAME task.id (clarify -> pick version -> quote -> compare -> missing) ----
{
  const created = await tr.createTask({
    name: '连续查询演练（同任务多轮）',
    context: {
      kind: 'query',
      enterprise_id: null,
      case_id: null,
      item_id: null,
      condition_version: null,
    },
  });
  const qTaskId = created.task!.id;
  assert.equal(created.task!.rev, 1);

  // Turn 1: clarify
  const ask1: Ask = {
    task: qTaskId,
    rev: created.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '第八条是什么？',
    model: 'local',
    public: true,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  await tr.ask(ask1);
  const st1 = await pollUntilIdle(tr.getState, qTaskId);
  assert.equal(st1.task!.id, qTaskId);
  const d1 = evaluateTurnDelivery(st1.task!, ask1.client_turn_id);
  assert.equal(d1.delivered, true);
  assert.equal(d1.assistantMessage?.result?.kind, 'clarify');
  assert.ok((d1.assistantMessage?.result?.options?.length || 0) >= 2);
  recordedCases.push({ id: 'multi_query_turn1_clarify', ask: ask1, state: st1 });

  // Idempotency check: duplicate same client_turn_id + same payload returns existing state (NO duplicate msg!)
  const dupOk = await tr.ask(ask1);
  assert.equal(dupOk.task!.messages.length, st1.task!.messages.length);

  // Duplicate same client_turn_id + DIFFERENT question MUST reject with 409!
  await assert.rejects(
    () => tr.ask({ ...ask1, question: '被篡改的问题' }),
    (err: unknown) => err instanceof SwaClientError && err.status === 409,
  );

  // Turn 2: choose option -> quote (SAME task.id!)
  const chosenQ = d1.assistantMessage!.result!.options![0].question;
  const ask2: Ask = {
    task: qTaskId,
    rev: st1.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: chosenQ,
    model: 'local',
    public: true,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  await tr.ask(ask2);
  const st2 = await pollUntilIdle(tr.getState, qTaskId);
  assert.equal(st2.task!.id, qTaskId, 'Option click MUST stay on the exact same task!');
  const d2 = evaluateTurnDelivery(st2.task!, ask2.client_turn_id);
  assert.equal(d2.assistantMessage?.result?.kind, 'quote');
  assert.equal(d2.hasVerifiedQuote, true);
  recordedCases.push({ id: 'multi_query_turn2_quote', ask: ask2, state: st2 });

  // Turn 3: compare (SAME task.id!)
  const ask3: Ask = {
    task: qTaskId,
    rev: st2.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '对比甲乙的第八条。',
    model: 'local',
    public: true,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  await tr.ask(ask3);
  const st3 = await pollUntilIdle(tr.getState, qTaskId);
  const d3 = evaluateTurnDelivery(st3.task!, ask3.client_turn_id);
  assert.equal(d3.assistantMessage?.result?.kind, 'compare');
  assert.equal(d3.hasVerifiedCompare, true);
  recordedCases.push({ id: 'multi_query_turn3_compare', ask: ask3, state: st3 });

  // Turn 4: missing (SAME task.id!)
  const ask4: Ask = {
    task: qTaskId,
    rev: st3.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '丙版第八条呢？',
    model: 'local',
    public: true,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  await tr.ask(ask4);
  const st4 = await pollUntilIdle(tr.getState, qTaskId);
  const d4 = evaluateTurnDelivery(st4.task!, ask4.client_turn_id);
  assert.equal(d4.assistantMessage?.result?.kind, 'missing');
  recordedCases.push({ id: 'multi_query_turn4_missing', ask: ask4, state: st4 });

  // Query task MUST reject allow_draft=true (403)
  await assert.rejects(
    () =>
      tr.ask({
        task: qTaskId,
        rev: st4.task!.rev,
        client_turn_id: generateClientTurnId(),
        question: '尝试在查询任务写稿',
        model: 'local',
        public: true,
        allow_draft: true,
        draft_fields: ['division'],
        allow_export: false,
      }),
    (err: unknown) => err instanceof SwaClientError && err.status === 403,
  );
}

// ---- Flow B: Inspection + 3 Enterprise Drill Files + Pine/松柏 Multi-turn + Division-Only Auth + Export + Invalidation ----
{
  const created = await tr.createTask({
    name: '企业演练 · 三份材料与松柏方案',
    context: {
      kind: 'inspection',
      enterprise_id: 'demo-org',
      case_id: 'demo-case-01',
      item_id: 'demo-item-01',
      condition_version: 'v1',
    },
  });
  const iTaskId = created.task!.id;

  // Seed 3 enterprise drill materials
  const afterSeed = await ctrl.seedEnterpriseDrillFiles(iTaskId);
  assert.equal(afterSeed.task!.attachments.length, 3);
  const parts0 = await tr.getParts(iTaskId, afterSeed.task!.attachments[0].id);
  assert.ok(parts0.parts.length >= 2, 'GET parts must return attachment raw segments');

  // Manually fill & confirm location="二层E9区" via delta save
  const afterSave = await tr.saveDraft({
    task: iTaskId,
    rev: afterSeed.task!.rev,
    draft: { location: '二层E9区' },
  });
  assert.equal(afterSave.task!.draft.location, '二层E9区');
  assert.ok(afterSave.task!.confirmed.includes('location'));

  // Turn 1: Read-only analysis (NO draft write!)
  const askA: Ask = {
    task: iTaskId,
    rev: afterSave.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '这些材料能确认什么，还缺什么？拟三点分工，先别写。',
    model: 'local',
    public: false,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  await tr.ask(askA);
  const stA = await pollUntilIdle(tr.getState, iTaskId);
  assert.equal(Object.keys(stA.task!.proposals).length, 0, 'Read-only turn MUST NOT write proposals');
  assert.equal(stA.task!.draft.location, '二层E9区');
  recordedCases.push({ id: 'multi_insp_turn1_analyze', ask: askA, state: stA });

  // Turn 2: Name "松柏方案" (still read-only!)
  const askB: Ask = {
    task: iTaskId,
    rev: stA.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '叫松柏方案，第二点先核对双方签认的区域图。',
    model: 'local',
    public: false,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  await tr.ask(askB);
  const stB = await pollUntilIdle(tr.getState, iTaskId);
  assert.equal(Object.keys(stB.task!.proposals).length, 0);
  recordedCases.push({ id: 'multi_insp_turn2_songbai', ask: askB, state: stB });

  // Turn 3: Authorize ONLY division field!
  const askC: Ask = {
    task: iTaskId,
    rev: stB.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '把刚才那版只写进双方分工，别动其他字段。',
    model: 'local',
    public: false,
    allow_draft: true,
    draft_fields: ['division'],
    allow_export: false,
  };
  await tr.ask(askC);
  const stC = await pollUntilIdle(tr.getState, iTaskId);
  assert.equal(stC.task!.draft.location, '二层E9区', 'Confirmed location MUST stay untouched!');
  assert.ok(stC.task!.proposals.division?.includes('松柏方案'), 'division proposal must be created');
  assert.equal(Object.keys(stC.task!.proposals).length, 1, 'ONLY authorized division field may have proposal');
  assert.ok(stC.task!.warnings.length >= 1, 'Independent task.warnings must preserve conflicts');
  recordedCases.push({ id: 'multi_insp_turn3_draft_division_only', ask: askC, state: stC });

  // Decide: accept division proposal, verify warnings stay independent!
  const afterDecide = await tr.decideProposals({
    task: iTaskId,
    rev: stC.task!.rev,
    fields: ['division'],
  });
  assert.ok(afterDecide.task!.draft.division.includes('松柏方案'));
  assert.equal(Object.keys(afterDecide.task!.proposals).length, 0);
  assert.ok(afterDecide.task!.warnings.length >= 1, 'Decide MUST NOT auto-clear task.warnings');

  // Manual Word export (does NOT mutate draft!)
  const afterExport = await tr.exportWord({ task: iTaskId, rev: afterDecide.task!.rev });
  assert.equal(afterExport.task!.exports.length, 1);
  assert.equal(afterExport.task!.exports[0].exact, true);
  assert.equal(afterExport.task!.draft.location, '二层E9区');

  // Remove cited attachment -> ref becomes invalid -> export MUST fail with 400!
  const instAtt = afterExport.task!.attachments.find((a) => a.category === '企业制度')!;
  const afterRemove = await tr.removeAttachment({
    task: iTaskId,
    rev: afterExport.task!.rev,
    attachment: instAtt.id,
  });
  assert.ok(afterRemove.task!.refs.some((r) => !r.valid && r.grade === 'unavailable'));
  await assert.rejects(
    () => tr.exportWord({ task: iTaskId, rev: afterRemove.task!.rev }),
    (err: unknown) => err instanceof SwaClientError && err.status === 400,
  );
}

// ---- Flow C: Busy Hold & Stop ----
{
  const created = await tr.createTask({
    name: '中止演练',
    context: {
      kind: 'query',
      enterprise_id: null,
      case_id: null,
      item_id: null,
      condition_version: null,
    },
  });
  ctrl.setFaultMode('busy_hold');
  const askBusy: Ask = {
    task: created.task!.id,
    rev: created.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '查第八条',
    model: 'local',
    public: true,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  const stBusy = await tr.ask(askBusy);
  assert.equal(stBusy.task!.busy, true);
  recordedCases.push({ id: 'multi_busy_then_stop_busy_snapshot', ask: askBusy, state: stBusy });

  ctrl.setFaultMode('none');
  const stStopped = await tr.stop({ task: created.task!.id, rev: stBusy.task!.rev });
  assert.equal(stStopped.task!.busy, false);
  const dStop = evaluateTurnDelivery(stStopped.task!, askBusy.client_turn_id);
  assert.equal(dStop.assistantMessage?.result?.kind, 'stopped');
  recordedCases.push({ id: 'multi_busy_then_stop_stopped_snapshot', ask: askBusy, state: stStopped });
}

// =========================================================================
// 3. UI-RETURN.md 4-Bug Regression Guards (08-switch, 10-late, 10-cut-check, 02-transfer)
// =========================================================================
{
  // 10-late: Older selection response (Task A, seq 1) arriving AFTER Task B (seq 2) MUST be rejected!
  assert.equal(
    shouldApplySelectedTaskResponse({
      requestSeq: 1,
      currentSelectionSeq: 2,
      requestedTaskId: '08978126',
      desiredTaskId: 'b1258f92',
      returnedTaskId: '08978126',
    }),
    false,
    '10-late: superseded selection seq MUST NOT hijack newer selected task B',
  );
  assert.equal(
    shouldApplySelectedTaskResponse({
      requestSeq: 2,
      currentSelectionSeq: 2,
      requestedTaskId: 'b1258f92',
      desiredTaskId: 'b1258f92',
      returnedTaskId: 'b1258f92',
    }),
    true,
    '10-late: current matching selection seq MUST be accepted',
  );
  assert.equal(
    shouldApplySelectedTaskResponse({
      requestSeq: 2,
      currentSelectionSeq: 2,
      requestedTaskId: 'b1258f92',
      desiredTaskId: 'b1258f92',
      returnedTaskId: '08978126',
    }),
    false,
    '10-late: mismatched returned taskId MUST be rejected',
  );

  // 10-cut-check: After dropped POST /ask response, GET state echoes client_turn_id -> MUST reset auth & clear exact sent text, while preserving newer user edits!
  const cutTurnId = '4d3cd674-9748-4452-b0b8-b730260d0919';
  const cutSentText = '仅在补充备注中写入“模拟联调备忘，待核”。请勿改动其他字段。';
  const recoveredTaskState = recordedCases.find((c) => c.id === 'multi_insp_turn3_draft_division_only')!.state.task!;
  const taskWithEchoedCutTurn = {
    ...recoveredTaskState,
    id: '9958e3f77bf042cb9e6249074502472a',
    messages: [
      ...recoveredTaskState.messages,
      {
        role: 'user' as const,
        text: cutSentText,
        time: '2026-12-16T10:31:15+08:00',
        refs: [],
        client_turn_id: cutTurnId,
      },
    ],
  };

  // Case 1: User didn't type anything new -> auth resets AND old sent text clears!
  const recSame = evaluatePendingTurnReconciliation({
    pending: { taskId: taskWithEchoedCutTurn.id, clientTurnId: cutTurnId, submittedText: cutSentText },
    task: taskWithEchoedCutTurn,
    currentComposerText: cutSentText,
  });
  assert.deepEqual(recSame, {
    accepted: true,
    shouldResetAuth: true,
    shouldClearComposer: true,
    nextComposerText: '',
  });

  // Case 1b: User appended extra text after cut -> strip ONLY the sent prefix, preserve newly appended text!
  const recAppended = evaluatePendingTurnReconciliation({
    pending: { taskId: taskWithEchoedCutTurn.id, clientTurnId: cutTurnId, submittedText: cutSentText },
    task: taskWithEchoedCutTurn,
    currentComposerText: `${cutSentText}\n补一句：再查清扫记录`,
  });
  assert.deepEqual(recAppended, {
    accepted: true,
    shouldResetAuth: true,
    shouldClearComposer: false,
    nextComposerText: '补一句：再查清扫记录',
  });

  // Case 2: User already typed a brand new message during recovery -> auth STILL resets, new message PRESERVED!
  const recEdited = evaluatePendingTurnReconciliation({
    pending: { taskId: taskWithEchoedCutTurn.id, clientTurnId: cutTurnId, submittedText: cutSentText },
    task: taskWithEchoedCutTurn,
    currentComposerText: '断线后我新写的下一句问题',
  });
  assert.deepEqual(recEdited, {
    accepted: true,
    shouldResetAuth: true,
    shouldClearComposer: false,
    nextComposerText: null,
  });

  // Case 3: Server has NOT received the turn yet -> keep pending auth & composer untouched!
  const recMissing = evaluatePendingTurnReconciliation({
    pending: { taskId: taskWithEchoedCutTurn.id, clientTurnId: 'not-on-server-yet', submittedText: cutSentText },
    task: taskWithEchoedCutTurn,
    currentComposerText: cutSentText,
  });
  assert.deepEqual(recMissing, {
    accepted: false,
    shouldResetAuth: false,
    shouldClearComposer: false,
    nextComposerText: null,
  });

  // Case 4: Dust field report & Hypothesis guard ("假设二号工位也有积尘" MUST NOT write draft/proposals!)
  const dustCreated = await tr.createTask({
    name: '二号车间积尘核查演练',
    context: {
      kind: 'inspection',
      enterprise_id: null,
      case_id: null,
      item_id: null,
      condition_version: null,
    },
  });
  const dustId = dustCreated.task!.id;
  const askDust: Ask = {
    task: dustId,
    rev: dustCreated.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '二号车间一号工位地面积尘，照片是今天上午拍的',
    model: 'local',
    public: true,
    allow_draft: false,
    draft_fields: [],
    allow_export: false,
  };
  await tr.ask(askDust);
  const stDust = await pollUntilIdle(tr.getState, dustId);
  assert.equal(Object.keys(stDust.task!.proposals).length, 0);
  assert.ok(stDust.task!.messages.at(-1)?.text.includes('未接入视觉识图'));
  recordedCases.push({ id: 'r4_layout_dust_distinguish_oral_vs_attachment', ask: askDust, state: stDust });

  const askHypo: Ask = {
    task: dustId,
    rev: stDust.task!.rev,
    client_turn_id: generateClientTurnId(),
    question: '假设二号工位也有积尘',
    model: 'local',
    public: true,
    allow_draft: true,
    draft_fields: ['facts'],
    allow_export: false,
  };
  await tr.ask(askHypo);
  const stHypo = await pollUntilIdle(tr.getState, dustId);
  assert.equal(Object.keys(stHypo.task!.proposals).length, 0, 'Hypothesis MUST NOT generate draft proposals!');
  assert.equal(stHypo.task!.draft.facts, '', 'Hypothesis MUST NOT write into draft.facts!');
  recordedCases.push({ id: 'r4_layout_hypothesis_no_draft_write', ask: askHypo, state: stHypo });

  // Issue 05 helper: stripSubmittedPrefixFromComposer preserves continued typing without whitespace
  assert.equal(stripSubmittedPrefixFromComposer('请查规定后加的下一句', '请查规定'), '后加的下一句');
  assert.equal(stripSubmittedPrefixFromComposer('请查规定', '请查规定'), '');
  assert.equal(stripSubmittedPrefixFromComposer('完全改写的新问题', '请查规定'), null);

  // Issue 08 helper: evaluateCompareEvidence rejects two separate `quote` turns & different-document `compare`
  const twoQuoteTask = {
    ...stDust.task!,
    messages: [
      {
        role: 'assistant' as const,
        text: '引用甲 [E1]',
        refs: ['E1'],
        time: '2026-12-16T10:00:00+08:00',
        client_turn_id: 'turn-q1',
        result: { kind: 'quote' as const, warnings: [] },
      },
      {
        role: 'assistant' as const,
        text: '引用乙 [E2]',
        refs: ['E2'],
        time: '2026-12-16T10:01:00+08:00',
        client_turn_id: 'turn-q2',
        result: { kind: 'quote' as const, warnings: [] },
      },
    ],
    refs: [
      {
        ref: 'E1',
        title: '星河煤矿通防规定',
        category: '企业制度',
        version: 'v1',
        location: '第三条',
        quote: '甲正文',
        valid: true,
        grade: 'full' as const,
      },
      {
        ref: 'E2',
        title: '安泰工贸粉尘指引',
        category: '企业制度',
        version: 'v2',
        location: '第六条',
        quote: '乙正文',
        valid: true,
        grade: 'full' as const,
      },
    ],
  };
  assert.equal(evaluateCompareEvidence(twoQuoteTask, 'turn-q2').isValidCompare, false);
  assert.equal(evaluateCompareEvidence(twoQuoteTask, null).isValidCompare, false);

  const diffDocCompareTask = {
    ...twoQuoteTask,
    messages: [
      {
        role: 'assistant' as const,
        text: '对比两份不同文件 [E1][E2]',
        refs: ['E1', 'E2'],
        time: '2026-12-16T10:02:00+08:00',
        client_turn_id: 'turn-cmp-diff',
        result: { kind: 'compare' as const, warnings: [] },
      },
    ],
  };
  const diffEval = evaluateCompareEvidence(diffDocCompareTask, 'turn-cmp-diff');
  assert.equal(diffEval.isValidCompare, false);
  assert.equal(diffEval.isIncomparableCompareTurn, true);

  const sameDocCompareTask = {
    ...diffDocCompareTask,
    refs: [
      { ...twoQuoteTask.refs[0], title: '同一核查办法', version: '2024旧版' },
      { ...twoQuoteTask.refs[1], title: '同一核查办法', version: '2026新版' },
    ],
  };
  const sameEval = evaluateCompareEvidence(sameDocCompareTask, 'turn-cmp-diff');
  assert.equal(sameEval.isValidCompare, true);
  assert.equal(sameEval.compareRefs.length, 2);
}

// Save sanitized captures.json for `node shared/check.mjs` verification if output path passed
const outPath = process.argv[2];
if (outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify({ contract: 'SWA-4.1', capabilities: caps, cases: recordedCases }, null, 2) + '\n',
    'utf8',
  );
}

console.log(
  `SWA-4.1 CLIENT & MULTI-TURN ADAPTER TESTS PASSED! (${recordedCases.length} recorded cases verified)`,
);
