import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createSwaHttpTransport,
  evaluateTurnDelivery,
  generateClientTurnId,
  parseContentDispositionFilename,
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
