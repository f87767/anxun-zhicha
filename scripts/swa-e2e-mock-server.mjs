/**
 * Programmable Same-Origin SWA-4.1 Mock Server for Real-Browser E2E Verification.
 * - Serves the compiled live `/work/` dist bundle AND same-origin `/inspection/api/*` endpoints (`mode: "live"`).
 * - Supports deterministic per-scenario latency, out-of-order responses, HTTP 503/409 injection,
 *   TCP socket drops (after/before server accept), and full sanitized JSON request logging.
 * - Strictly DEV/TEST ONLY: never imported by `src/` or included in `dist/`.
 *
 * Usage:
 *   node scripts/swa-e2e-mock-server.mjs [--port 4176] [--log /path/to/log.json]
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const CASES_16_PATH = path.join(__dirname, 'fixtures', '01_response_cases_16.json');
const CASES_EVIDENCE_PATH = path.join(__dirname, 'fixtures', '02_evidence_cases_a01_a11.json');

function loadEvidenceCases() {
  try {
    if (!fs.existsSync(CASES_EVIDENCE_PATH)) return [];
    const raw = JSON.parse(fs.readFileSync(CASES_EVIDENCE_PATH, 'utf8'));
    return Array.isArray(raw?.cases) ? raw.cases : [];
  } catch {
    return [];
  }
}

const CASES_EVIDENCE = loadEvidenceCases();

function load16Cases() {
  try {
    if (!fs.existsSync(CASES_16_PATH)) return [];
    const raw = JSON.parse(fs.readFileSync(CASES_16_PATH, 'utf8'));
    const list = Array.isArray(raw?.cases) ? raw.cases : [];
    return list.map((item) => {
      const copy = JSON.parse(JSON.stringify(item));
      const msgs = copy?.state?.task?.messages || [];
      for (const m of msgs) {
        if (m?.result?.warnings === '__GENERATE_100_LINE_WARNINGS__') {
          const generated = [];
          for (let line = 3; line <= 98; line += 1) {
            generated.push(
              `答复第 ${line} 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。`,
            );
          }
          // Add 4 intentional duplicates (total = 100 entries, 96 unique lines: 3..98)
          generated.push(
            '答复第 3 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。',
            '答复第 10 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。',
            '答复第 50 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。',
            '答复第 98 行的题名、版本、定位或量值无法核对，已略去相关内容，请复核来源卡。',
          );
          m.result.warnings = generated;
        }
      }
      return copy;
    });
  } catch {
    return [];
  }
}

const CASES_16 = load16Cases();

const args = process.argv.slice(2);
let PORT = 4176;
let LOG_PATH = '';
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--port' && args[i + 1]) PORT = Number(args[i + 1]);
  if (args[i] === '--log' && args[i + 1]) LOG_PATH = args[i + 1];
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const FIELDS = ['facts', 'origin', 'location', 'division', 'pending', 'next', 'notes'];

function emptyDraft() {
  return {
    facts: '',
    origin: '',
    location: '',
    division: '',
    pending: '',
    next: '',
    notes: '',
  };
}

function nowIso() {
  return new Date().toISOString();
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function makeBaseTasks() {
  const t = '2026-12-16T10:00:00+08:00';
  return {
    'task-a-xinghe': {
      id: 'task-a-xinghe',
      name: '星河煤业·采煤面核查',
      updated: '2026-12-16T10:05:00+08:00',
      context: {
        kind: 'inspection',
        enterprise_id: 'ent-xinghe',
        case_id: 'CASE-XH-01',
        item_id: 'ITEM-XH-01',
        condition_version: 'v1',
      },
      rev: 1,
      busy: false,
      progress: '',
      error: '',
      warnings: [],
      messages: [],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [
        {
          id: 'att-a-01',
          name: '星河巡查记录.txt',
          category: '现场记录',
          status: 'readable',
          message: '已读取 2 段',
          version: 'V1.0',
          count: 2,
        },
      ],
      versions: [],
      exports: [],
    },
    'task-b-antai': {
      id: 'task-b-antai',
      name: '安泰工贸·粉尘车间核查',
      updated: '2026-12-16T10:04:00+08:00',
      context: {
        kind: 'inspection',
        enterprise_id: 'ent-antai',
        case_id: 'CASE-AT-02',
        item_id: 'ITEM-AT-02',
        condition_version: 'v1',
      },
      rev: 1,
      busy: false,
      progress: '',
      error: '',
      warnings: [],
      messages: [],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [
        {
          id: 'att-b-01',
          name: '安泰车间制度.txt',
          category: '企业制度',
          status: 'readable',
          message: '已读取 2 段',
          version: 'V1.0',
          count: 2,
        },
      ],
      versions: [],
      exports: [],
    },
    'task-q-existing': {
      id: 'task-q-existing',
      name: '已有法规查询记录',
      updated: t,
      context: {
        kind: 'query',
        enterprise_id: null,
        case_id: null,
        item_id: null,
        condition_version: null,
      },
      rev: 2,
      busy: false,
      progress: '',
      error: '',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '星河煤业通防规定条款是什么？',
          refs: [],
          time: t,
          client_turn_id: '00000000-0000-4000-8000-000000000101',
        },
        {
          role: 'assistant',
          text: '已定位到《星河煤矿通防演练规定》第四条。[E1]',
          refs: ['E1'],
          time: t,
          client_turn_id: '00000000-0000-4000-8000-000000000101',
          result: { kind: 'quote', warnings: [] },
        },
      ],
      refs: [
        {
          ref: 'E1',
          title: '星河煤矿通防演练规定',
          category: '演练材料',
          version: 'V1.0',
          location: '第四条 · 行 10',
          quote: '第四条 采煤工作面须保持有效风量与监测记录完整。',
          valid: true,
          grade: 'full',
        },
      ],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [],
      versions: [],
      exports: [],
    },
  };
}

let store = {
  scenario: 'default',
  tasks: makeBaseTasks(),
  taskOrder: ['task-a-xinghe', 'task-b-antai', 'task-q-existing'],
  parts: {
    'task-a-xinghe:att-a-01': [
      { part: '段落 1', text: '星河煤业 A 单专属分段原文内容。' },
      { part: '段落 2', text: 'A 单附注：通风监测仪读数待核实。' },
    ],
    'task-b-antai:att-b-01': [
      { part: '段落 1', text: '安泰工贸 B 单专属分段原文内容。' },
      { part: '段落 2', text: 'B 单附注：除尘设备清灰台账待核实。' },
    ],
  },
  turnLedger: {},
  rules: {
    delays: {},
    failOnce: {},
    dropAsk: null, // { taskId?, acceptBeforeDrop: boolean, remaining: number }
    dropStateAfterAsk: {}, // { taskId: remainingCount } armed only AFTER POST /ask drops!
    dropStateOnce: {}, // { taskId: remainingCount }
    failStateAll: {}, // { taskId: remainingCount }
    quoteTwoDifferentFiles: false,
    failNewStatus: 0,
    delayNewMs: 0,
    delaySaveMs: 0,
    failSaveOnce409: false,
    delayAskMs: 0,
    delayPartsMs: 0,
    capabilitiesOverride: null,
    failAskNext: null,
    failDownloadNext: null,
    failUploadNext: null,
    failExportNext: null,
  },
  requests: [],
  seqCounter: 0,
};

function persistLog() {
  if (!LOG_PATH) return;
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.writeFileSync(
      LOG_PATH,
      JSON.stringify({ scenario: store.scenario, requests: store.requests }, null, 2),
      'utf8',
    );
  } catch {
    /* ignore */
  }
}

function resetScenario(name) {
  store = {
    scenario: name,
    tasks: makeBaseTasks(),
    taskOrder: ['task-a-xinghe', 'task-b-antai', 'task-q-existing'],
    parts: {
      'task-a-xinghe:att-a-01': [
        { part: '段落 1', text: '星河煤业 A 单专属分段原文内容。' },
        { part: '段落 2', text: 'A 单附注：通风监测仪读数待核实。' },
      ],
      'task-b-antai:att-b-01': [
        { part: '段落 1', text: '安泰工贸 B 单专属分段原文内容。' },
        { part: '段落 2', text: 'B 单附注：除尘设备清灰台账待核实。' },
      ],
    },
    turnLedger: {},
    rules: {
      delays: {},
      failOnce: {},
      dropAsk: null,
      dropStateAfterAsk: {},
      dropStateOnce: {},
      failStateAll: {},
      quoteTwoDifferentFiles: false,
      failNewStatus: 0,
      delayNewMs: 0,
      delaySaveMs: 0,
      failSaveOnce409: false,
      delayAskMs: 0,
      delayPartsMs: 0,
      capabilitiesOverride: null,
      failAskNext: null,
      failDownloadNext: null,
      failUploadNext: null,
      failExportNext: null,
    },
    requests: [],
    seqCounter: 0,
  };

  let redirect = '/work/';
  switch (name) {
    case 'issue01_save':
    case 'issue01_auth':
      store.rules.delays['task-b-antai'] = 900;
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue01_fail_target':
      store.rules.delays['task-b-antai'] = 400;
      store.rules.failOnce['state:task-b-antai'] = {
        status: 503,
        code: 'TARGET_LOAD_FAIL',
        error: '模拟读取安泰工贸 B 单失败（HTTP 503）',
      };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue02_paste':
      store.rules.delayPartsMs = 700;
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue03_repro1_unconfirmed_lock':
      // Drop /ask response (after accepting on server!) AND arm drop of next 1 /state check AFTER /ask so initial load succeeds!
      store.rules.dropAsk = { acceptBeforeDrop: true, remaining: 1 };
      store.rules.dropStateAfterAsk['task-a-xinghe'] = 1;
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue03_repro1_not_received':
      // Drop /ask BEFORE accepting on server + /state succeeds (doesn't see turn yet!) -> verifies no silent auto-unlock / safe retry!
      store.rules.dropAsk = { acceptBeforeDrop: false, remaining: 1 };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue03_repro2_cross_task_err':
      // Delay /ask on A by 700ms then drop connection so user can switch to B before A's error returns!
      store.rules.delayAskMs = 700;
      store.rules.dropAsk = { acceptBeforeDrop: false, remaining: 1 };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue04_slow_save':
      store.rules.delaySaveMs = 700;
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue04_save_409':
      store.rules.delaySaveMs = 300;
      store.rules.failSaveOnce409 = true;
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'issue05_first_query_continue':
      store.rules.delayNewMs = 700;
      store.rules.delayAskMs = 300;
      redirect = '/work/?entry=query';
      break;
    case 'issue06_double_click_new':
      store.rules.delayNewMs = 700;
      redirect = '/work/?entry=inspection';
      break;
    case 'issue06_new_503':
      store.rules.failNewStatus = 503;
      redirect = '/work/?entry=inspection';
      break;
    case 'issue07_no_fictional_prefill':
      redirect = '/work/?entry=inspection';
      break;
    case 'issue08_two_diff_files_quote':
      store.rules.quoteTwoDifferentFiles = true;
      redirect = '/work/?entry=query';
      break;
    case 'reg_10_late':
      // Delay task-a-xinghe GET /state by 1100ms, keep task-b-antai fast (10ms)
      store.rules.delays['task-a-xinghe'] = 1100;
      redirect = '/work/?task=task-b-antai&entry=inspection';
      break;
    case 'reg_08_02_full':
      redirect = '/work/?entry=query';
      break;
    case 'err_400_ask':
      store.rules.failAskNext = { status: 400, code: 'INVALID_PARAM', error: '请求参数格式不合法（question 含无效控制字符）' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_403_ask':
      store.rules.failAskNext = { status: 403, code: 'FORBIDDEN', error: '当前账号无权修改该核查底稿字段' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_404_res':
      store.rules.failAskNext = { status: 404, code: 'TASK_NOT_FOUND', error: '目标核查任务已归档或不存在' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_409_busy':
      store.rules.failAskNext = { status: 409, code: 'TASK_BUSY', error: '当前任务正忙，请等待处理完成或停止后再试' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_413_upload':
      store.rules.failUploadNext = { status: 413, code: 'PAYLOAD_TOO_LARGE', error: '上传文件体积超出服务端限制（单件 ≤ 10 MiB）' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_429_ask':
      store.rules.failAskNext = { status: 429, code: 'RATE_LIMITED', error: '当前请求过于频繁，请稍后再试' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_503_ask':
      store.rules.failAskNext = { status: 503, code: 'MODEL_UNAVAILABLE', error: '本机推理服务暂时不可用（模型正在重新加载）' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_download_fail':
      store.tasks['task-a-xinghe'].exports = [
        { number: 1, filename: '星河核查草稿_v1.docx', exact: true, sha256: 'abc1234567890fedcba' },
      ];
      store.tasks['task-a-xinghe'].messages.push(
        {
          role: 'user',
          text: '生成第 1 版 Word',
          refs: [],
          time: '2026-12-16T10:06:00+08:00',
          client_turn_id: '00000000-0000-4000-8000-000000000777',
        },
        {
          role: 'assistant',
          text: '已生成 v1 版本 Word，请核对后下载。',
          refs: [],
          time: '2026-12-16T10:06:02+08:00',
          client_turn_id: '00000000-0000-4000-8000-000000000777',
          result: { kind: 'exported', warnings: [], export_number: 1 },
        },
      );
      store.rules.failDownloadNext = { status: 503, code: 'FILE_IO_ERROR', error: '下载导出文件失败：临时存储读取超时，请重试下载（不会重新生成版本）' };
      redirect = '/work/?task=task-a-xinghe&entry=inspection';
      break;
    case 'err_degraded':
      store.rules.capabilitiesOverride = {
        contract: 'SWA-4.1',
        mode: 'live',
        local_ready: false,
        features: { attachments: true, draft: true, word: true, office: false, images: false },
      };
      redirect = '/work/?entry=query';
      break;
    case 'err_contract_mismatch':
      store.rules.capabilitiesOverride = {
        contract: 'SWA-3.0',
        mode: 'live',
        local_ready: true,
        features: { attachments: true, draft: true, word: true, office: false, images: false },
      };
      redirect = '/work/?entry=query';
      break;
    default:
      redirect = '/work/';
      break;
  }
  persistLog();
  return redirect;
}

function loadCaseSnapshot(caseId) {
  const found = CASES_16.find((c) => c.id === caseId);
  if (!found || !found.state?.task) return null;
  const task = clone(found.state.task);
  resetScenario(`case:${caseId}`);
  store.tasks = {
    [task.id]: task,
    ...makeBaseTasks(),
  };
  store.taskOrder = [task.id, 'task-a-xinghe', 'task-b-antai', 'task-q-existing'];
  if (Array.isArray(task.attachments)) {
    for (const att of task.attachments) {
      store.parts[`${task.id}:${att.id}`] = [
        { part: '段落 1', text: `${att.name}（${att.version}）演示分段原文。` },
      ];
    }
  }
  persistLog();
  return `/work/?task=${encodeURIComponent(task.id)}&entry=${encodeURIComponent(task.context?.kind || 'query')}`;
}

function loadEvidenceCaseSnapshot(caseId) {
  const found = CASES_EVIDENCE.find((c) => c.id.toUpperCase() === caseId.toUpperCase());
  if (!found || !found.state?.task) return null;
  const task = clone(found.state.task);
  resetScenario(`evidence:${found.id}`);
  // Include a second task ALSO having E1 (A09 if loading non-A09, or A01 if loading A09) to test cross-task E1 isolation!
  const siblingCase =
    CASES_EVIDENCE.find((c) => c.id !== found.id && c.id === (found.id === 'A01' ? 'A09' : 'A01')) ||
    null;
  const siblingTask = siblingCase?.state?.task ? clone(siblingCase.state.task) : null;
  store.tasks = {
    [task.id]: task,
    ...(siblingTask ? { [siblingTask.id]: siblingTask } : {}),
    ...makeBaseTasks(),
  };
  store.taskOrder = [
    task.id,
    ...(siblingTask ? [siblingTask.id] : []),
    'task-a-xinghe',
    'task-b-antai',
    'task-q-existing',
  ];
  persistLog();
  return `/work/?task=${encodeURIComponent(task.id)}&entry=${encodeURIComponent(task.context?.kind || 'query')}`;
}

function makeState(taskId) {
  const tasks = store.taskOrder
    .map((id) => store.tasks[id])
    .filter(Boolean)
    .map((t) => ({ id: t.id, name: t.name, updated: t.updated }));
  const task = taskId && store.tasks[taskId] ? clone(store.tasks[taskId]) : null;
  return { tasks, task, library: { total: 42, readable: 38 } };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(raw);
      }
    });
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function abortHttpResponse(req, res) {
  // Send an incomplete chunked header+byte before destroying socket so Chromium NEVER transparently retries on keep-alive!
  try {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Transfer-Encoding': 'chunked',
      Connection: 'close',
    });
    res.write('{"partial":');
  } catch {
    /* ignore */
  }
  setTimeout(() => {
    try {
      res.destroy();
      req.socket.destroy();
    } catch {
      /* ignore */
    }
  }, 15);
}

function recordReq(entry) {
  store.requests.push({
    seq: ++store.seqCounter,
    time: nowIso(),
    ...entry,
  });
  persistLog();
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = parsedUrl.pathname;

  // ---- Control Endpoints ----
  if (pathname.startsWith('/__ctrl/evidence/')) {
    const caseId = decodeURIComponent(pathname.slice('/__ctrl/evidence/'.length));
    const redirect = loadEvidenceCaseSnapshot(caseId);
    if (!redirect) {
      sendJson(res, 404, {
        error: `Evidence case not found: ${caseId}`,
        available: CASES_EVIDENCE.map((c) => c.id),
      });
      return;
    }
    res.writeHead(302, { Location: redirect, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }

  if (pathname.startsWith('/__ctrl/case/')) {
    const caseId = decodeURIComponent(pathname.slice('/__ctrl/case/'.length));
    const redirect = loadCaseSnapshot(caseId);
    if (!redirect) {
      sendJson(res, 404, { error: `Case not found: ${caseId}`, available: CASES_16.map((c) => c.id) });
      return;
    }
    res.writeHead(302, { Location: redirect, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }

  if (pathname === '/__ctrl/cases') {
    sendJson(res, 200, { count: CASES_16.length, cases: CASES_16.map((c) => ({ id: c.id, title: c.title, category: c.category })) });
    return;
  }

  if (pathname.startsWith('/__ctrl/scenario/')) {
    const scenarioName = decodeURIComponent(pathname.slice('/__ctrl/scenario/'.length));
    const redirect = resetScenario(scenarioName);
    res.writeHead(302, { Location: redirect, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }

  if (pathname === '/__ctrl/requests') {
    sendJson(res, 200, {
      scenario: store.scenario,
      count: store.requests.length,
      requests: store.requests,
      tasks: Object.values(store.tasks).map((t) => ({
        id: t.id,
        name: t.name,
        kind: t.context.kind,
        rev: t.rev,
        draft: t.draft,
        confirmed: t.confirmed,
        attachments: t.attachments.length,
        messages: t.messages.length,
      })),
    });
    return;
  }

  if (pathname === '/__ctrl/rules' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (body && typeof body === 'object') {
      Object.assign(store.rules, body);
    }
    sendJson(res, 200, { ok: true, rules: store.rules });
    return;
  }

  // ---- Same-Origin SWA-4.1 API Endpoints (`/inspection/api/*`) ----
  if (pathname.startsWith('/inspection/api/')) {
    const apiPath = pathname.slice('/inspection/api'.length);
    const xInsp = req.headers['x-inspection'] || '';

    if (apiPath === '/capabilities' && req.method === 'GET') {
      const resp = store.rules.capabilitiesOverride || {
        contract: 'SWA-4.1',
        mode: 'live',
        local_ready: true,
        features: { attachments: true, draft: true, word: true, office: false, images: false },
      };
      recordReq({ method: 'GET', path: '/capabilities', status: 200 });
      sendJson(res, 200, resp);
      return;
    }

    if (apiPath === '/state' && req.method === 'GET') {
      const taskId = parsedUrl.searchParams.get('task') || null;
      const delay = taskId && store.rules.delays[taskId] ? store.rules.delays[taskId] : 0;
      if (delay > 0) {
        // Consume one-shot delay only for reg_10_late; keep active for issue01 so rapid test works reliably
        if (store.scenario === 'reg_10_late') {
          delete store.rules.delays[taskId];
        }
        await sleep(delay);
      }

      if (taskId && store.rules.dropStateOnce[taskId] > 0) {
        store.rules.dropStateOnce[taskId] -= 1;
        recordReq({ method: 'GET', path: '/state', task: taskId, status: 0, note: 'DROPPED_SOCKET' });
        abortHttpResponse(req, res);
        return;
      }

      const failKey = taskId ? `state:${taskId}` : '';
      if (failKey && store.rules.failOnce[failKey]) {
        const f = store.rules.failOnce[failKey];
        delete store.rules.failOnce[failKey];
        recordReq({ method: 'GET', path: '/state', task: taskId, status: f.status });
        sendJson(res, f.status, { code: f.code, error: f.error });
        return;
      }

      const st = makeState(taskId);
      recordReq({ method: 'GET', path: '/state', task: taskId, status: 200 });
      sendJson(res, 200, st);
      return;
    }

    if (apiPath === '/new' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (store.rules.delayNewMs > 0) {
        await sleep(store.rules.delayNewMs);
      }
      if (store.rules.failNewStatus) {
        const stCode = store.rules.failNewStatus;
        store.rules.failNewStatus = 0; // Fail once so recovery retry succeeds!
        recordReq({ method: 'POST', path: '/new', xInspection: xInsp, body, status: stCode });
        sendJson(res, stCode, {
          code: 'SERVICE_UNAVAILABLE',
          error: `模拟新建任务失败（HTTP ${stCode}，重试可恢复）`,
        });
        return;
      }
      const id = `task-new-${String(Object.keys(store.tasks).length + 1).padStart(2, '0')}`;
      const ts = nowIso();
      const task = {
        id,
        name: (body?.name || '').trim() || '新建任务',
        updated: ts,
        context: body?.context || {
          kind: 'query',
          enterprise_id: null,
          case_id: null,
          item_id: null,
          condition_version: null,
        },
        rev: 1,
        busy: false,
        progress: '',
        error: '',
        warnings: [],
        messages: [],
        refs: [],
        draft: emptyDraft(),
        confirmed: [],
        proposals: {},
        attachments: [],
        versions: [],
        exports: [],
      };
      store.tasks[id] = task;
      store.taskOrder = [id, ...store.taskOrder];
      recordReq({ method: 'POST', path: '/new', xInspection: xInsp, body, createdId: id, status: 200 });
      sendJson(res, 200, makeState(id));
      return;
    }

    if (apiPath === '/ask' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (store.rules.delayAskMs > 0) {
        await sleep(store.rules.delayAskMs);
      }
      if (store.rules.failAskNext) {
        const f = store.rules.failAskNext;
        store.rules.failAskNext = null;
        recordReq({ method: 'POST', path: '/ask', xInspection: xInsp, body, status: f.status });
        sendJson(res, f.status, { code: f.code, error: f.error });
        return;
      }
      const task = store.tasks[body?.task];
      if (!task) {
        recordReq({ method: 'POST', path: '/ask', xInspection: xInsp, body, status: 404 });
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      if (task.context.kind === 'query' && (body.allow_draft || body.allow_export)) {
        recordReq({ method: 'POST', path: '/ask', xInspection: xInsp, body, status: 403 });
        sendJson(res, 403, { code: 'QUERY_READONLY', error: '只读查询禁止改稿或导出' });
        return;
      }

      // Drop BEFORE accept simulation
      if (store.rules.dropAsk && store.rules.dropAsk.remaining > 0 && !store.rules.dropAsk.acceptBeforeDrop) {
        store.rules.dropAsk.remaining -= 1;
        recordReq({
          method: 'POST',
          path: '/ask',
          xInspection: xInsp,
          body,
          status: 0,
          note: 'DROPPED_BEFORE_ACCEPT',
        });
        abortHttpResponse(req, res);
        return;
      }

      // Idempotent client_turn_id dedupe
      const turnKey = `${task.id}:${body.client_turn_id}`;
      if (store.turnLedger[turnKey]) {
        recordReq({
          method: 'POST',
          path: '/ask',
          xInspection: xInsp,
          body,
          status: 200,
          note: 'IDEMPOTENT_DEDUP',
        });
        sendJson(res, 200, makeState(task.id));
        return;
      }

      const ts = nowIso();
      task.messages.push({
        role: 'user',
        text: body.question,
        refs: [],
        time: ts,
        client_turn_id: body.client_turn_id,
      });

      let assistantMsg;
      const q = String(body.question || '');
      if (store.rules.quoteTwoDifferentFiles) {
        const turnCount = task.messages.filter((m) => m.role === 'user').length;
        if (turnCount === 1) {
          task.refs.push({
            ref: 'E1',
            title: '星河煤矿通防规定',
            category: '企业制度',
            version: 'v1',
            location: '第三条 · 行 8',
            quote: '星河煤矿通防规定第三条原文内容。',
            valid: true,
            grade: 'full',
          });
          assistantMsg = {
            role: 'assistant',
            text: '已定位到《星河煤矿通防规定》第三条。[E1]',
            refs: ['E1'],
            time: ts,
            client_turn_id: body.client_turn_id,
            result: { kind: 'quote', warnings: [] },
          };
        } else {
          task.refs.push({
            ref: 'E2',
            title: '安泰工贸粉尘指引',
            category: '企业制度',
            version: 'v2',
            location: '第六条 · 行 15',
            quote: '安泰工贸粉尘指引第六条原文内容。',
            valid: true,
            grade: 'full',
          });
          assistantMsg = {
            role: 'assistant',
            text: '已定位到《安泰工贸粉尘指引》第六条。[E2]',
            refs: ['E2'],
            time: ts,
            client_turn_id: body.client_turn_id,
            result: { kind: 'quote', warnings: [] },
          };
        }
      } else if (q.includes('对比不同文件')) {
        // Test compare message whose refs come from TWO different files (not comparable!)
        task.refs.push(
          {
            ref: 'E1',
            title: '甲文件制度',
            category: '企业制度',
            version: 'v1',
            location: '第一条',
            quote: '甲文件第一条原文。',
            valid: true,
            grade: 'full',
          },
          {
            ref: 'E2',
            title: '乙文件手册',
            category: '企业制度',
            version: 'v2',
            location: '第五条',
            quote: '乙文件第五条原文。',
            valid: true,
            grade: 'full',
          },
        );
        assistantMsg = {
          role: 'assistant',
          text: '检索到两份不同文件的参考条款 [E1][E2]，非同一文件的新旧版本。',
          refs: ['E1', 'E2'],
          time: ts,
          client_turn_id: body.client_turn_id,
          result: { kind: 'compare', warnings: [] },
        };
      } else if (q.includes('新旧版本') || q.includes('对比')) {
        task.refs.push(
          {
            ref: 'E1',
            title: '虚构安全核查办法',
            category: '演练材料',
            version: '2024旧版',
            location: '第八条 · 行 20',
            quote: '第八条 双方核对区域图。',
            valid: true,
            grade: 'full',
          },
          {
            ref: 'E2',
            title: '虚构安全核查办法',
            category: '演练材料',
            version: '2026新版',
            location: '第八条 · 行 21',
            quote: '第八条 双方核对签认的区域图。',
            valid: true,
            grade: 'full',
          },
        );
        assistantMsg = {
          role: 'assistant',
          text: '已比对《虚构安全核查办法》2024旧版 [E1] 与 2026新版 [E2] 第八条。',
          refs: ['E1', 'E2'],
          time: ts,
          client_turn_id: body.client_turn_id,
          result: { kind: 'compare', warnings: [] },
        };
      } else if (body.allow_draft && Array.isArray(body.draft_fields) && body.draft_fields.length > 0) {
        for (const f of body.draft_fields) {
          task.proposals[f] = `模拟建议（${f}）：${q.slice(0, 40)}`;
        }
        assistantMsg = {
          role: 'assistant',
          text: `已按授权字段 ${body.draft_fields.join('、')} 生成建议。`,
          refs: [],
          time: ts,
          client_turn_id: body.client_turn_id,
          result: { kind: 'draft', warnings: [] },
        };
      } else {
        assistantMsg = {
          role: 'assistant',
          text: `模拟回复（任务 ${task.id}）：已收到「${q}」。`,
          refs: [],
          time: ts,
          client_turn_id: body.client_turn_id,
          result: { kind: 'answer', warnings: [] },
        };
      }

      task.messages.push(assistantMsg);
      task.rev += 1;
      task.updated = ts;
      store.turnLedger[turnKey] = true;

      // Drop AFTER accept simulation
      if (store.rules.dropAsk && store.rules.dropAsk.remaining > 0 && store.rules.dropAsk.acceptBeforeDrop) {
        store.rules.dropAsk.remaining -= 1;
        if (store.rules.dropStateAfterAsk[task.id] > 0) {
          store.rules.dropStateOnce[task.id] =
            (store.rules.dropStateOnce[task.id] || 0) + store.rules.dropStateAfterAsk[task.id];
          store.rules.dropStateAfterAsk[task.id] = 0;
        }
        recordReq({
          method: 'POST',
          path: '/ask',
          xInspection: xInsp,
          body,
          status: 0,
          note: 'ACCEPTED_THEN_DROPPED',
        });
        abortHttpResponse(req, res);
        return;
      }

      recordReq({ method: 'POST', path: '/ask', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/save' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (store.rules.delaySaveMs > 0) {
        await sleep(store.rules.delaySaveMs);
      }
      if (store.rules.failSaveOnce409) {
        store.rules.failSaveOnce409 = false;
        recordReq({ method: 'POST', path: '/save', xInspection: xInsp, body, status: 409 });
        sendJson(res, 409, {
          code: 'REV_CONFLICT',
          error: '此稿已有更新（模拟409版本冲突），请刷新核对',
        });
        return;
      }
      const task = store.tasks[body?.task];
      if (!task) {
        recordReq({ method: 'POST', path: '/save', xInspection: xInsp, body, status: 404 });
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      const incomingDraft = body?.draft || {};
      for (const f of FIELDS) {
        if (incomingDraft[f] !== undefined) {
          task.draft[f] = incomingDraft[f];
          if (!task.confirmed.includes(f)) task.confirmed.push(f);
        }
      }
      task.rev += 1;
      task.updated = nowIso();
      recordReq({ method: 'POST', path: '/save', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/paste' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const task = store.tasks[body?.task];
      if (!task) {
        recordReq({ method: 'POST', path: '/paste', xInspection: xInsp, body, status: 404 });
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      const attId = `att-${task.id}-${task.attachments.length + 1}`;
      task.attachments.push({
        id: attId,
        name: body?.name || '粘贴资料.txt',
        category: body?.category || '现场记录',
        status: 'readable',
        message: '已粘贴 1 段',
        version: body?.version || 'V1.0',
        count: 1,
      });
      store.parts[`${task.id}:${attId}`] = [{ part: '段落 1', text: body?.text || '' }];
      task.rev += 1;
      task.updated = nowIso();
      recordReq({ method: 'POST', path: '/paste', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/parts' && req.method === 'GET') {
      const taskId = parsedUrl.searchParams.get('task') || '';
      const attId = parsedUrl.searchParams.get('attachment') || '';
      if (store.rules.delayPartsMs > 0) {
        await sleep(store.rules.delayPartsMs);
      }
      const parts = store.parts[`${taskId}:${attId}`] || [{ part: '段落 1', text: '无分段' }];
      recordReq({ method: 'GET', path: '/parts', task: taskId, attachment: attId, status: 200 });
      sendJson(res, 200, { parts });
      return;
    }

    if (apiPath === '/decide' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const task = store.tasks[body?.task];
      if (!task) {
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      for (const f of body?.fields || []) {
        if (task.proposals[f] !== undefined) {
          task.draft[f] = task.proposals[f];
          if (!task.confirmed.includes(f)) task.confirmed.push(f);
        }
      }
      task.proposals = {};
      task.rev += 1;
      task.updated = nowIso();
      recordReq({ method: 'POST', path: '/decide', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/stop' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const task = store.tasks[body?.task];
      if (!task) {
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      task.busy = false;
      task.rev += 1;
      recordReq({ method: 'POST', path: '/stop', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/upload' && req.method === 'POST') {
      // Drain body cleanly
      await new Promise((resolve) => {
        req.on('data', () => {});
        req.on('end', resolve);
      });
      if (store.rules.failUploadNext) {
        const f = store.rules.failUploadNext;
        store.rules.failUploadNext = null;
        recordReq({ method: 'POST', path: '/upload', xInspection: xInsp, status: f.status });
        sendJson(res, f.status, { code: f.code, error: f.error });
        return;
      }
      recordReq({ method: 'POST', path: '/upload', xInspection: xInsp, status: 200 });
      sendJson(res, 200, makeState(store.taskOrder[0] || null));
      return;
    }

    if (apiPath === '/remove' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const task = store.tasks[body?.task];
      if (!task) {
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      task.attachments = task.attachments.filter((a) => a.id !== body?.attachment);
      task.rev += 1;
      task.updated = nowIso();
      recordReq({ method: 'POST', path: '/remove', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/restore' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const task = store.tasks[body?.task];
      if (!task) {
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      task.rev += 1;
      task.updated = nowIso();
      recordReq({ method: 'POST', path: '/restore', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/export' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const task = store.tasks[body?.task];
      if (!task) {
        sendJson(res, 404, { code: 'NOT_FOUND', error: '任务不存在' });
        return;
      }
      if (store.rules.failExportNext) {
        const f = store.rules.failExportNext;
        store.rules.failExportNext = null;
        recordReq({ method: 'POST', path: '/export', xInspection: xInsp, body, status: f.status });
        sendJson(res, f.status, { code: f.code, error: f.error });
        return;
      }
      const nextNum = task.exports.length + 1;
      task.exports.push({
        number: nextNum,
        filename: `${task.name}_v${nextNum}.docx`,
        exact: true,
        sha256: `mocksha256v${nextNum}`,
      });
      task.rev += 1;
      task.updated = nowIso();
      recordReq({ method: 'POST', path: '/export', xInspection: xInsp, body, status: 200 });
      sendJson(res, 200, makeState(task.id));
      return;
    }

    if (apiPath === '/file' && req.method === 'GET') {
      const taskId = parsedUrl.searchParams.get('task') || '';
      const num = Number(parsedUrl.searchParams.get('number') || 0);
      if (store.rules.failDownloadNext) {
        const f = store.rules.failDownloadNext;
        store.rules.failDownloadNext = null;
        recordReq({ method: 'GET', path: '/file', task: taskId, number: num, status: f.status });
        sendJson(res, f.status, { code: f.code, error: f.error });
        return;
      }
      const task = store.tasks[taskId];
      const exp = task?.exports?.find((e) => e.number === num && e.exact);
      if (!exp) {
        recordReq({ method: 'GET', path: '/file', task: taskId, number: num, status: 404 });
        sendJson(res, 404, { code: 'EXPORT_NOT_FOUND', error: '未找到对应版本的可下载文件' });
        return;
      }
      recordReq({ method: 'GET', path: '/file', task: taskId, number: num, status: 200 });
      const content = Buffer.from(`Mock DOCX placeholder for ${exp.filename} (test only)`, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exp.filename)}`,
        'Cache-Control': 'no-store',
      });
      res.end(content);
      return;
    }

    sendJson(res, 404, { error: `Unknown API path ${apiPath}` });
    return;
  }

  // ---- Serve Live `/work/` Dist Bundle ----
  if (pathname === '/' || pathname === '/work') {
    res.writeHead(302, { Location: '/work/' });
    res.end();
    return;
  }

  if (pathname.startsWith('/work/')) {
    const rel = pathname.slice('/work/'.length) || 'index.html';
    const filePath = path.join(DIST_DIR, rel);
    const resolved = fs.existsSync(filePath) && fs.statSync(filePath).isFile()
      ? filePath
      : path.join(DIST_DIR, 'index.html');
    const ext = path.extname(resolved);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(resolved).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`SWA E2E Mock Server running at http://127.0.0.1:${PORT}/work/ (serving ${DIST_DIR})`);
});
