import {
  SWA_CONTRACT_VERSION,
  SWA_FIELDS,
  type Ask,
  type Attachment,
  type Capabilities,
  type Category,
  type Context,
  type Field,
  type Message,
  type Mutation,
  type Ref,
  type State,
  type Task,
} from '../types/swaProtocol.ts';
import { SwaClientError, type SwaFileDownloadResult, type SwaPartsResponse, type SwaTransport } from '../services/swaClient.ts';

/**
 * DEVELOPMENT / WALKTHROUGH ONLY SWA-4.1 Fixture Adapter.
 * - NEVER imported in live production builds (`__SWA_APP_MODE__ === 'live'` tree-shakes this entire file out!).
 * - Uses isolated storage key `anxun_zhicha_swa_fixture_v4` — NEVER touches user localStorage or V3/V2 keys!
 * - Replays all 10 `shared/samples.json` states AND supports continuous stateful multi-turn tasks
 *   with exact rev conflict (409), client_turn_id idempotency, attachment parts, ref invalidation,
 *   per-turn authorization checks, and controllable fault injection for browser walkthroughs.
 */

import { docs as demoIndex } from './enterpriseDemo/data.ts';

export const SWA_FIXTURE_STORAGE_KEY = 'anxun_zhicha_swa_fixture_v4';

export type FixtureFaultMode =
  | 'none'
  | 'offline_network'
  | 'model_503'
  | 'rev_409'
  | 'forbidden_403'
  | 'busy_hold'
  | 'drop_ask_after_accept'
  | 'delay_first_get_state';

interface FixtureInternalStore {
  tasks: Record<string, Task>;
  taskOrder: string[];
  partsByTaskAndAtt: Record<string, { part: string; text: string }[]>;
  versionSnapshots: Record<string, Record<number, Record<Field, string>>>;
  turnLedger: Record<string, { askSignature: string; stateAfter: Task }>;
  library: { total: number; readable: number };
}

export interface SwaFixtureController {
  transport: SwaTransport;
  setScope(scopeKey: string, enterpriseId: string | null): void;
  getScopeKey(): string;
  getScopedKinds(scope: string): Record<string, Context['kind']>;
  getFaultMode(): FixtureFaultMode;
  setFaultMode(mode: FixtureFaultMode): void;
  getSampleCaseIds(): string[];
  loadSampleSnapshot(sampleId: string): State;
  seedEnterpriseDrillFiles(taskId: string): Promise<State>;
  resetFixtureWorkspace(): State;
}

function nowIso(): string {
  return new Date().toISOString();
}

function emptyDraft(): Record<Field, string> {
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

function makeHexId(): string {
  const bytes = new Array(16).fill(0).map(() => Math.floor(Math.random() * 256));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Built-in fictional drill files matching `shared/企业演练/` verbatim */
export const FICTIONAL_DRILL_TEXTS: {
  name: string;
  category: Category;
  version: string;
  text: string;
}[] = [
  {
    name: '01-巡查记录.txt',
    category: '现场记录',
    version: 'XJ-02',
    text: [
      '虚构演练材料　现场巡查记录　记录号 XJ-02',
      '地点为二层东侧通道，靠近②号门。',
      '巡查员看到两箱包装材料临时摆放在通道旁。本记录未附照片、区域图、移走或复查记录。',
      '现场人员表示该楼层有出租区域。巡查员没有核实箱子属于谁，没有测量可通行宽度，也没有查验双方签约情况。',
    ].join('\n'),
  },
  {
    name: '02-联合巡查制度.txt',
    category: '企业制度',
    version: 'V1.2（有效性待核）',
    text: [
      '虚构演练材料　联合巡查制度　文件标识 V1.2，当前有效性待核。',
      '第1项　巡查时记录具体位置、发现时间、发现人和可核实的现场情况。',
      '第2项　确认属于公共通道后，出租方组织日常巡查并汇总问题记录。',
      '第3项　确认属于承租区域后，承租方组织本区域巡查，跟进本方物料的清理并反馈处理记录。',
      '第4项　现场边界不明确时，先核对双方签认的区域图，再明确具体事项的分工。',
    ].join('\n'),
  },
  {
    name: '03-分工备忘录.txt',
    category: '分工材料',
    version: 'V2.0 草案（未签字）',
    text: [
      '虚构演练材料　分工备忘录　V2.0 草案，未签字。',
      '双方拟由出租方牵头组织联合复查，承租方提供其负责区域的处理记录。',
      '职责边界以双方签认的区域图为准。区域图另附，本次材料中未提供。',
      '本备忘录为讨论稿，未记载任何其他协议的签订情况。',
    ].join('\n'),
  },
];

/** Exact 10 isolated state snapshots mirroring `shared/samples.json` for visual & contract replay */
function buildTenSampleTasks(): Record<string, Task> {
  const baseTime = '2026-12-15T12:00:00+08:00';
  const qCtx: Context = {
    kind: 'query',
    enterprise_id: null,
    case_id: null,
    item_id: null,
    condition_version: null,
  };
  const iCtx: Context = {
    kind: 'inspection',
    enterprise_id: 'demo-org',
    case_id: 'demo-case',
    item_id: 'demo-item',
    condition_version: 'v1',
  };

  return {
    busy: {
      id: '00000000000000000000000000000001',
      name: '虚构演练 · busy',
      updated: baseTime,
      rev: 2,
      context: qCtx,
      busy: true,
      progress: '读取演练资料',
      error: '',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '找演练甲版第八条。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000001',
        },
      ],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [],
      versions: [],
      exports: [],
    },
    answer: {
      id: '00000000000000000000000000000002',
      name: '虚构演练 · answer',
      updated: baseTime,
      rev: 3,
      context: qCtx,
      busy: false,
      progress: '',
      error: '',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '有哪些演练资料？',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000002',
        },
        {
          role: 'assistant',
          text: '可查甲、乙两个演练版本。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000002',
          result: { kind: 'answer', warnings: [] },
        },
      ],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [],
      versions: [],
      exports: [],
    },
    quote: {
      id: '00000000000000000000000000000003',
      name: '虚构演练 · quote',
      updated: baseTime,
      rev: 3,
      context: qCtx,
      busy: false,
      progress: '',
      error: '',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '找演练甲版第八条。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000003',
        },
        {
          role: 'assistant',
          text: '已定位到演练甲版第八条。[E1]',
          refs: ['E1'],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000003',
          result: { kind: 'quote', warnings: [] },
        },
      ],
      refs: [
        {
          ref: 'E1',
          title: '虚构联合检查办法',
          category: '演练材料',
          version: '演练甲版',
          location: '第八条 · 副本行 21',
          quote: '第八条 双方先核对区域图。',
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
    compare: {
      id: '00000000000000000000000000000004',
      name: '虚构演练 · compare',
      updated: baseTime,
      rev: 3,
      context: qCtx,
      busy: false,
      progress: '',
      error: '',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '对比甲乙的第八条。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000004',
        },
        {
          role: 'assistant',
          text: '本次只比较第八条，其他条文未比对。',
          refs: ['E1', 'E2'],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000004',
          result: { kind: 'compare', warnings: [] },
        },
      ],
      refs: [
        {
          ref: 'E1',
          title: '虚构联合检查办法',
          category: '演练材料',
          version: '演练甲版',
          location: '第八条 · 副本行 21',
          quote: '第八条 双方先核对区域图。',
          valid: true,
          grade: 'full',
        },
        {
          ref: 'E2',
          title: '虚构联合检查办法',
          category: '演练材料',
          version: '演练乙版',
          location: '第八条 · 副本行 21',
          quote: '第八条 双方先核对签认的区域图。',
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
    clarify: {
      id: '00000000000000000000000000000005',
      name: '虚构演练 · clarify',
      updated: baseTime,
      rev: 3,
      context: qCtx,
      busy: false,
      progress: '',
      error: '',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '第八条是什么？',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000005',
        },
        {
          role: 'assistant',
          text: '请选择要查的版本。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000005',
          result: {
            kind: 'clarify',
            warnings: [],
            options: [
              { label: '演练甲版', question: '请查虚构联合检查办法演练甲版第八条。' },
              { label: '演练乙版', question: '请查虚构联合检查办法演练乙版第八条。' },
            ],
          },
        },
      ],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [],
      versions: [],
      exports: [],
    },
    missing: {
      id: '00000000000000000000000000000006',
      name: '虚构演练 · missing',
      updated: baseTime,
      rev: 3,
      context: qCtx,
      busy: false,
      progress: '',
      error: '',
      warnings: ['不能用甲版代替。'],
      messages: [
        {
          role: 'user',
          text: '丙版第八条呢？',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000006',
        },
        {
          role: 'assistant',
          text: '丙版仅有题录，请补充对应正文。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000006',
          result: { kind: 'missing', warnings: ['不能用甲版代替。'] },
        },
      ],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [],
      versions: [],
      exports: [],
    },
    draft: {
      id: '00000000000000000000000000000007',
      name: '虚构演练 · draft',
      updated: baseTime,
      rev: 3,
      context: iCtx,
      busy: false,
      progress: '',
      error: '',
      warnings: ['口述地点和记录地点是否一致尚待核实。'],
      messages: [
        {
          role: 'user',
          text: '只建议调整分工。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000007',
        },
        {
          role: 'assistant',
          text: '请核对建议，原分工未改。',
          refs: ['E1'],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000007',
          result: {
            kind: 'draft',
            warnings: ['口述地点和记录地点是否一致尚待核实。'],
          },
        },
      ],
      refs: [
        {
          ref: 'E1',
          title: '虚构联合检查办法',
          category: '演练材料',
          version: '草案',
          location: '第八条 · 副本行 21',
          quote: '边界待核对。',
          valid: true,
          grade: 'excerpt',
        },
      ],
      draft: {
        ...emptyDraft(),
        location: '演练区 E9',
        division: '原分工待复核',
      },
      confirmed: ['location', 'division'],
      proposals: { division: '拟由双方先核实边界 [E1]。' },
      attachments: [
        {
          id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          name: '模拟联合检查.txt',
          category: '企业制度',
          status: 'readable',
          message: '虚构测试资料',
          version: '草案',
          count: 1,
        },
      ],
      versions: [],
      exports: [],
    },
    exported: {
      id: '00000000000000000000000000000008',
      name: '虚构演练 · exported',
      updated: baseTime,
      rev: 3,
      context: iCtx,
      busy: false,
      progress: '',
      error: '',
      warnings: ['边界未确认。'],
      messages: [
        {
          role: 'user',
          text: '请导出当前稿。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000008',
        },
        {
          role: 'assistant',
          text: '演练文件状态样例，未附真实文件。',
          refs: ['E1'],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000008',
          result: { kind: 'exported', warnings: ['边界未确认。'], export_number: 1 },
        },
      ],
      refs: [
        {
          ref: 'E1',
          title: '虚构联合检查办法',
          category: '演练材料',
          version: '草案',
          location: '第八条 · 副本行 21',
          quote: '边界待核对。',
          valid: true,
          grade: 'excerpt',
        },
      ],
      draft: {
        ...emptyDraft(),
        location: '演练区 E9',
        division: '建议双方先核区域图 [E1]。',
      },
      confirmed: ['location'],
      proposals: {},
      attachments: [
        {
          id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          name: '模拟联合检查.txt',
          category: '企业制度',
          status: 'readable',
          message: '虚构测试资料',
          version: '草案',
          count: 1,
        },
      ],
      versions: [],
      exports: [{ number: 1, filename: '演练草稿.docx', exact: true }],
    },
    stopped: {
      id: '00000000000000000000000000000009',
      name: '虚构演练 · stopped',
      updated: baseTime,
      rev: 3,
      context: qCtx,
      busy: false,
      progress: '',
      error: '已停止，保留原稿。',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '帮我查下记录。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000009',
        },
        {
          role: 'assistant',
          text: '已停止，保留原稿。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-000000000009',
          result: { kind: 'stopped', warnings: [] },
        },
      ],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [],
      versions: [],
      exports: [],
    },
    failed: {
      id: '0000000000000000000000000000000a',
      name: '虚构演练 · failed',
      updated: baseTime,
      rev: 3,
      context: qCtx,
      busy: false,
      progress: '',
      error: '服务中断，未取得结果。',
      warnings: [],
      messages: [
        {
          role: 'user',
          text: '查询。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-00000000000a',
        },
        {
          role: 'assistant',
          text: '服务中断，未取得结果。',
          refs: [],
          time: baseTime,
          client_turn_id: '00000000-0000-4000-8000-00000000000a',
          result: { kind: 'failed', warnings: [] },
        },
      ],
      refs: [],
      draft: emptyDraft(),
      confirmed: [],
      proposals: {},
      attachments: [],
      versions: [],
      exports: [],
    },
  };
}

function createInitialFixtureStore(): FixtureInternalStore {
  return {
    tasks: {},
    taskOrder: [],
    partsByTaskAndAtt: {},
    versionSnapshots: {},
    turnLedger: {},
    library: { total: 3, readable: 2 },
  };
}

export function createSwaFixtureController(opts?: {
  persistInLocalStorage?: boolean;
  simulatedDelayMs?: number;
}): SwaFixtureController {
  const persist = opts?.persistInLocalStorage ?? typeof globalThis.localStorage !== 'undefined';
  const delayMs = opts?.simulatedDelayMs ?? 120;
  const sampleTasks = buildTenSampleTasks();
  let faultMode: FixtureFaultMode = 'none';
  let currentScopeKey = 'legacy_compat::default::anon';
  let currentEnterpriseId: string | null = null;
  const pendingTimers = new Map<string, ReturnType<typeof globalThis.setTimeout>>();
  const storesByScope = new Map<string, FixtureInternalStore>();

  function scopedStorageKey(scopeKey: string): string {
    return `${SWA_FIXTURE_STORAGE_KEY}::${scopeKey}`;
  }

  function loadStoreForScope(scopeKey: string): FixtureInternalStore {
    const cached = storesByScope.get(scopeKey);
    if (cached) return cached;
    if (persist) {
      try {
        const raw = globalThis.localStorage.getItem(scopedStorageKey(scopeKey));
        if (raw) {
          const parsed = JSON.parse(raw) as FixtureInternalStore;
          if (parsed && parsed.tasks && Array.isArray(parsed.taskOrder)) {
            storesByScope.set(scopeKey, parsed);
            return parsed;
          }
        }
        // Only migrate legacy unscoped cache into the default legacy_compat scope (NEVER into formal entitled enterprises!)
        if (scopeKey === 'legacy_compat::default::anon') {
          const legacyRaw = globalThis.localStorage.getItem(SWA_FIXTURE_STORAGE_KEY);
          if (legacyRaw) {
            const parsed = JSON.parse(legacyRaw) as FixtureInternalStore & { _scopeKey?: string };
            if (
              parsed &&
              parsed.tasks &&
              Array.isArray(parsed.taskOrder) &&
              (!parsed._scopeKey || parsed._scopeKey === scopeKey)
            ) {
              storesByScope.set(scopeKey, parsed);
              return parsed;
            }
          }
        }
      } catch {
        /* ignore corrupt fixture cache */
      }
    }
    const fresh = createInitialFixtureStore();
    storesByScope.set(scopeKey, fresh);
    return fresh;
  }

  let store: FixtureInternalStore = loadStoreForScope(currentScopeKey);

  function saveStore(targetScopeKey = currentScopeKey, targetStore = store): void {
    storesByScope.set(targetScopeKey, targetStore);
    if (!persist) return;
    try {
      const serialized = JSON.stringify({ ...targetStore, _scopeKey: targetScopeKey });
      globalThis.localStorage.setItem(scopedStorageKey(targetScopeKey), serialized);
      // Mirror ONLY the active scope to SWA_FIXTURE_STORAGE_KEY so external checks & page reloads read ONLY active scope!
      if (targetScopeKey === currentScopeKey && (typeof window === 'undefined' || window.top === window)) {
        globalThis.localStorage.setItem(SWA_FIXTURE_STORAGE_KEY, serialized);
      }
    } catch {
      /* ignore */
    }
  }

  function hasTaskInOtherScope(taskId: string): boolean {
    for (const [k, s] of storesByScope.entries()) {
      if (k !== currentScopeKey && s.tasks[taskId]) return true;
    }
    if (persist && typeof globalThis.localStorage !== 'undefined') {
      try {
        const prefix = `${SWA_FIXTURE_STORAGE_KEY}::`;
        for (let i = 0; i < globalThis.localStorage.length; i += 1) {
          const k = globalThis.localStorage.key(i);
          if (!k || !k.startsWith(prefix)) continue;
          if (k === scopedStorageKey(currentScopeKey)) continue;
          const raw = globalThis.localStorage.getItem(k);
          if (raw && raw.includes(`"${taskId}"`)) {
            const parsed = JSON.parse(raw) as FixtureInternalStore;
            if (parsed?.tasks?.[taskId]) return true;
          }
        }
      } catch {
        /* ignore */
      }
    }
    return false;
  }

  function makeState(taskId?: string | null): State {
    const tasks = store.taskOrder
      .map((id) => store.tasks[id])
      .filter((t): t is Task => Boolean(t))
      .map((t) => ({ id: t.id, name: t.name, updated: t.updated }));
    const task = taskId && store.tasks[taskId] ? clone(store.tasks[taskId]) : null;
    return { tasks, task, library: clone(store.library) };
  }

  function checkGlobalFault(action: string): void {
    if (faultMode === 'offline_network') {
      throw new SwaClientError('无法连接同源安全助手服务（模拟断网/服务离线）', {
        status: 0,
        code: 'NETWORK_ERROR',
        isNetworkOrTimeout: true,
      });
    }
    if (faultMode === 'model_503' && action === 'ask') {
      throw new SwaClientError('本机模型未就绪（演练模拟 503）', {
        status: 503,
        code: 'MODEL_OFFLINE',
      });
    }
    if (faultMode === 'forbidden_403' && (action === 'ask' || action === 'export' || action === 'save')) {
      throw new SwaClientError('服务端拒绝当前授权请求（演练模拟 403）', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }
    if (faultMode === 'rev_409' && action !== 'getState' && action !== 'capabilities' && action !== 'new') {
      throw new SwaClientError('此稿已有更新，请刷新后核对（演练模拟 409）', {
        status: 409,
        code: 'REV_CONFLICT',
      });
    }
  }

  function requireTask(taskId: string, expectedRev?: number): Task {
    const t = store.tasks[taskId];
    if (!t) {
      throw new SwaClientError(`任务 ${taskId} 不存在`, { status: 404, code: 'NOT_FOUND' });
    }
    if (expectedRev !== undefined && t.rev !== expectedRev) {
      throw new SwaClientError('此稿已有更新，请刷新后核对', {
        status: 409,
        code: 'REV_CONFLICT',
      });
    }
    return t;
  }

  function nextRefCode(task: Task): string {
    const used = new Set(task.refs.map((r) => r.ref));
    let idx = 1;
    while (used.has(`E${idx}`)) idx += 1;
    return `E${idx}`;
  }

  function upsertRef(task: Task, candidate: Omit<Ref, 'ref'>): Ref {
    const existing = task.refs.find(
      (r) =>
        r.title === candidate.title &&
        r.version === candidate.version &&
        r.location === candidate.location &&
        r.valid,
    );
    if (existing) return existing;
    const created: Ref = { ...candidate, ref: nextRefCode(task) };
    task.refs.push(created);
    return created;
  }

  function completeTurnInTask(task: Task, payload: Ask): void {
    const q = payload.question.trim();
    const ts = nowIso();

    // Check attachment-driven inspection scenario (shared/企业演练)
    const hasDrillAttachments = task.attachments.length > 0;
    const priorHasSongbai = task.messages.some((m) => m.text.includes('松柏'));
    const asksPineDivisionWrite =
      payload.allow_draft &&
      payload.draft_fields.includes('division') &&
      (q.includes('分工') || q.includes('松柏') || priorHasSongbai);

    let assistantMsg: Message;

    const enterpriseQuestion = task.context.enterprise_id === 'enterprise-demo-jinan' && task.context.kind === 'query';
    const indexKey = /冲床|联锁|冲压|JX-01/i.test(q) ? 'DEMO-JX-01'
      : /叉车|车辆|YS-02/i.test(q) ? 'DEMO-YS-02' : '';
    const source = enterpriseQuestion && payload.public && indexKey
      ? demoIndex.find((doc) => doc.kind === 'law' && doc.code === indexKey && doc.status === '现行')
      : undefined;
    if (source) {
      const lines = source.body.split('\n');
      const ref = upsertRef(task, {
        title: source.name, category: '演练材料', version: source.version,
        location: source.code + ' · 演示索引 第 2–' + lines.length + ' 行',
        quote: lines.slice(1).join('\n'), valid: true, grade: 'excerpt',
        restriction: '仅为本机虚构主题索引节选，不能用作正式条文。',
      });
      assistantMsg = {
        role: 'assistant', time: ts, client_turn_id: payload.client_turn_id,
        text: '在本机演示索引《' + source.name + '》中找到以下主题 [' + ref.ref + ']\n\n' +
          lines.slice(1).join('\n\n') + '\n\n这是虚构索引，不能据此认定现场隐患。请在法规检索中核对适用版本和出处。',
        refs: [ref.ref], result: { kind: 'answer', warnings: [] },
      };
    } else if (q.includes('假设')) {
      const warn = '对话中的“假设”情形仅作推演讨论，未写入任何现场事实或核查底稿。';
      assistantMsg = {
        role: 'assistant',
        text:
          `【按假设前提讨论（未写入底稿）】关于你提到的假设「${q}」：\n` +
          '• 区分原则：假设条件不等同于已核实的现场事实，不会自动记入底稿或修改已确认字段。\n' +
          '• 若后续现场核实存在该情况，需补充现场记录、明确具体点位并经人工核对后再登记。',
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'answer', warnings: [warn] },
      };
    } else if (q.includes('丙版')) {
      const warn = '不能用甲版代替。';
      if (!task.warnings.includes(warn)) task.warnings.push(warn);
      assistantMsg = {
        role: 'assistant',
        text: '丙版仅有题录（已检索目录登记，但本机无对应全文副本），请补充丙版正文后再核对。',
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'missing', warnings: [warn] },
      };
    } else if (
      (q.includes('对比') && (q.includes('甲') || q.includes('乙') || q.includes('第八条'))) ||
      q.includes('新旧版本')
    ) {
      const r1 = upsertRef(task, {
        title: '虚构联合检查办法',
        category: '演练材料',
        version: '演练甲版',
        location: '第八条 · 副本行 21',
        quote: '第八条 双方先核对区域图。',
        valid: true,
        grade: 'full',
      });
      const r2 = upsertRef(task, {
        title: '虚构联合检查办法',
        category: '演练材料',
        version: '演练乙版',
        location: '第八条 · 副本行 21',
        quote: '第八条 双方先核对签认的区域图。',
        valid: true,
        grade: 'full',
      });
      assistantMsg = {
        role: 'assistant',
        text: `本次仅对比演练甲版 [${r1.ref}] 与演练乙版 [${r2.ref}] 的第八条：乙版在“区域图”前增加了“签认的”限定要求；其余条文未纳入本次比对。`,
        refs: [r1.ref, r2.ref],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'compare', warnings: [] },
      };
    } else if (q.includes('煤矿重大事故隐患')) {
      const r1 = upsertRef(task, {
        title: '虚构煤矿重大事故隐患判定演练指引',
        category: '演练材料',
        version: '演练新版',
        location: '第四条第（一）项 · 副本行 12',
        quote:
          '第四条 煤矿超能力、超强度或者超定员组织生产判定须结合适用版本与核定生产能力、连续统计期间原始台账逐项核实，不可凭单一未核实数字直接定性。',
        valid: true,
        grade: 'full',
      });
      assistantMsg = {
        role: 'assistant',
        text:
          `结合演练指引 [${r1.ref}]，判定煤矿重大事故隐患需先明确三项要素：\n` +
          '1. 适用期间与对应版本（避免混用新旧版本口径）；\n' +
          '2. 矿井类型（井工/露天）及核定生产能力口径；\n' +
          '3. 完整连续统计期间的原始生产台账，缺月数据不能按零推算。\n' +
          '本次为只读咨询，未生成检查单或隐患记录；可点击「查看依据」核对原文。',
        refs: [r1.ref],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'quote', warnings: [] },
      };
    } else if (q.includes('地面积尘') || q.includes('二号车间') || q.includes('一号工位')) {
      const r1 = upsertRef(task, {
        title: '虚构粉尘作业现场排查指引',
        category: '演练材料',
        version: '演练示例版',
        location: '第三章第 6 条 · 副本行 18',
        quote:
          '第6条 现场发现作业区地面积尘时，应区分粉尘是否具备爆炸危险性，核查清扫制度及执行记录、除尘系统运行与清理台账，不得仅凭口述直接定性为重大事故隐患。',
        valid: true,
        grade: 'full',
      });
      const photoNote =
        task.attachments.length > 0
          ? `已上传文字/文档附件 ${task.attachments.length} 份（未接入视觉识图，现场照片需另行人工核验）`
          : '本任务尚未上传附件，且当前未接入视觉识图，口述的“今天上午拍的照片”尚未入卷核验';
      const warn = '口述现场情况与照片尚未完成现场佐证，粉尘涉爆属性与清扫记录待核实。';
      if (task.context.kind === 'inspection' && payload.allow_draft && payload.draft_fields.length > 0) {
        for (const f of payload.draft_fields) {
          if (f === 'facts') {
            task.proposals.facts = `现场口述反映二号车间一号工位存在地面积尘（口述提及上午拍照，尚未上传可核照片附件）[${r1.ref}]。`;
          } else if (f === 'pending') {
            task.proposals.pending = '1. 核实粉尘种类是否属于可燃爆粉尘；2. 查验当日清扫制度与执行记录；3. 人工核验现场照片原件。';
          } else if (f === 'notes') {
            task.proposals.notes = `演练备忘：仅记录用户口述情况，未自动采信未入卷照片（${photoNote}）。`;
          } else if (f === 'location') {
            task.proposals.location = '二号车间一号工位（口述待现场复核）';
          } else {
            task.proposals[f] = `依据 [${r1.ref}] 整理的「${f}」待确认建议，请人工核对后决定是否采纳。`;
          }
        }
        if (!task.warnings.includes(warn)) task.warnings.push(warn);
        assistantMsg = {
          role: 'assistant',
          text: `已严格按本轮授权字段生成修改建议（原已确认字段未被覆盖）。说明：${photoNote}。请在底稿区逐项核对，决定采纳或保留原值。`,
          refs: [r1.ref],
          time: ts,
          client_turn_id: payload.client_turn_id,
          result: { kind: 'draft', warnings: [warn] },
        };
      } else {
        assistantMsg = {
          role: 'assistant',
          text:
            `关于「二号车间地面积尘」的梳理 [${r1.ref}]：\n` +
            `• 用户口述：二号车间（一号工位）存在地面积尘${q.includes('照片') ? '，口述称照片为今天上午拍摄' : ''}；\n` +
            `• 实际已有附件：${photoNote}；\n` +
            '• 待核实内容：1) 粉尘种类与可燃爆属性；2) 积尘清理制度及近期清扫台账；3) 除尘系统运行与锁风清灰记录。\n' +
            '• 人工确认说明：当前未修改任何底稿字段，需核查人员逐项核实后再定性。',
          refs: [r1.ref],
          time: ts,
          client_turn_id: payload.client_turn_id,
          result: { kind: 'quote', warnings: [warn] },
        };
      }
    } else if (q.includes('甲版') && q.includes('第八条')) {
      const r1 = upsertRef(task, {
        title: '虚构联合检查办法',
        category: '演练材料',
        version: '演练甲版',
        location: '第八条 · 副本行 21',
        quote: '第八条 双方先核对区域图。',
        valid: true,
        grade: 'full',
      });
      assistantMsg = {
        role: 'assistant',
        text: `已定位到虚构联合检查办法（演练甲版）第八条，下方原文区可逐字核对。[${r1.ref}]`,
        refs: [r1.ref],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'quote', warnings: [] },
      };
    } else if (q.includes('乙版') && q.includes('第八条')) {
      const r2 = upsertRef(task, {
        title: '虚构联合检查办法',
        category: '演练材料',
        version: '演练乙版',
        location: '第八条 · 副本行 21',
        quote: '第八条 双方先核对签认的区域图。',
        valid: true,
        grade: 'full',
      });
      assistantMsg = {
        role: 'assistant',
        text: `已定位到虚构联合检查办法（演练乙版）第八条，要求先核对双方签认的区域图。[${r2.ref}]`,
        refs: [r2.ref],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'quote', warnings: [] },
      };
    } else if (
      (q.includes('第八条') || q.includes('联合检查办法')) &&
      !q.includes('甲版') &&
      !q.includes('乙版') &&
      !q.includes('丙版')
    ) {
      assistantMsg = {
        role: 'assistant',
        text: '检索到同名多个演练版本，请明确选择要查的版本后再定位条文：',
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: {
          kind: 'clarify',
          warnings: [],
          options: [
            { label: '演练甲版', question: '请查虚构联合检查办法演练甲版第八条。' },
            { label: '演练乙版', question: '请查虚构联合检查办法演练乙版第八条。' },
            { label: '演练丙版（仅题录）', question: '请查虚构联合检查办法演练丙版第八条。' },
          ],
        },
      };
    } else if (asksPineDivisionWrite) {
      const refIds: string[] = [];
      const instAtt = task.attachments.find((a) => a.category === '企业制度');
      const memoAtt = task.attachments.find((a) => a.category === '分工材料');
      if (instAtt) {
        const r = upsertRef(task, {
          title: instAtt.name,
          category: instAtt.category,
          version: instAtt.version || 'V1.2（有效性待核）',
          location: '第4项 · 附件段 5',
          quote: '第4项　现场边界不明确时，先核对双方签认的区域图，再明确具体事项的分工。',
          valid: true,
          grade: 'excerpt',
          source_id: instAtt.id,
        });
        refIds.push(r.ref);
      }
      if (memoAtt) {
        const r = upsertRef(task, {
          title: memoAtt.name,
          category: memoAtt.category,
          version: memoAtt.version || 'V2.0 草案（未签字）',
          location: '第1-3段 · 附件段 2',
          quote: '职责边界以双方签认的区域图为准。区域图另附，本次材料中未提供。',
          valid: true,
          grade: 'excerpt',
          source_id: memoAtt.id,
        });
        refIds.push(r.ref);
      }
      const refTag = refIds.length ? ` [${refIds.join('][')}]` : '';
      const proposalText = `【松柏方案（建议稿）】1. 公共通道/承租区边界未确认前暂不单方定责；2. 优先由双方先核对签认的区域图${refTag}；3. 核定边界后按各自责任区域组织清理并留存处理记录（备忘录 V2.0 草案未签字，暂不构成既成义务）。`;
      const warnList: string[] = [];
      if (task.draft.location && task.draft.location !== '二层东侧通道，靠近②号门') {
        warnList.push(
          `用户手填位置（${task.draft.location}）与巡查记录地点（二层东侧通道靠近②号门）是否同一位置尚待核实。`,
        );
      }
      warnList.push('分工备忘录 V2.0 为未签字草案，双方签认的区域图尚未提供。');
      for (const w of warnList) {
        if (!task.warnings.includes(w)) task.warnings.push(w);
      }

      // STRICT AUTHORIZATION: ONLY touch fields explicitly granted in payload.draft_fields!
      // Confirmed fields go to `proposals` (never overwrite confirmed user input!).
      if (task.confirmed.includes('division') || task.draft.division.trim().length > 0) {
        task.proposals.division = proposalText;
      } else {
        task.proposals.division = proposalText;
      }

      assistantMsg = {
        role: 'assistant',
        text: `已按本轮授权仅针对「双方分工」生成修改建议，未改动「位置与区域」（仍保留“${task.draft.location || '未填'}”）及其他任何未授权字段；请在右侧草稿区核对差异后决定采纳或保留原值。`,
        refs: refIds,
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'draft', warnings: warnList },
      };
    } else if (q.includes('松柏') && !payload.allow_draft) {
      assistantMsg = {
        role: 'assistant',
        text:
          '已按你的补充命名为「松柏方案」（本轮未开启改稿授权，未写入草稿字段）：\n' +
          '1. 现场通道内两箱包装物在归属未查明前先留痕待核，不凭推测定责；\n' +
          '2. 第二点先核对双方签认的区域图，确认二层东侧通道②号门与手填区域是否重合；\n' +
          '3. 边界确认后分别由出租方（公区）或承租方（承租区）落实清理与复查记录。',
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: {
          kind: 'answer',
          warnings: ['本轮仅讨论未写入草稿；如需写入请勾选对应字段授权后再提交。'],
        },
      };
    } else if (q.includes('第二点是什么')) {
      const text = priorHasSongbai
        ? '在「松柏方案」讨论稿中，第二点是：先核对双方签认的区域图，确认通道与承租区边界及地点是否一致（本轮未修改任何草稿字段）。'
        : '当前会话尚未形成编号分工方案，请先提供相关材料或说明要点。';
      assistantMsg = {
        role: 'assistant',
        text,
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'answer', warnings: [] },
      };
    } else if (hasDrillAttachments && (q.includes('确认什么') || q.includes('缺什么') || q.includes('分工'))) {
      const refIds: string[] = [];
      for (const att of task.attachments.slice(0, 3)) {
        const parts = store.partsByTaskAndAtt[`${task.id}:${att.id}`] || [];
        const quoteLine = parts[1]?.text || parts[0]?.text || att.name;
        const r = upsertRef(task, {
          title: att.name,
          category: att.category,
          version: att.version || '待核版本',
          location: `第 2 段 · 附件 ${att.name}`,
          quote: quoteLine,
          valid: true,
          grade: 'excerpt',
          source_id: att.id,
        });
        refIds.push(r.ref);
      }
      const warnList = [
        task.draft.location
          ? `手填位置「${task.draft.location}」与巡查记录「二层东侧通道靠近②号门」是否同一位置未核实。`
          : '巡查记录未附照片、未测净宽且未查明箱子归属。',
        '联合巡查制度 V1.2 现行有效性待核；分工备忘录 V2.0 为未签字草案，区域图未提供。',
      ];
      for (const w of warnList) {
        if (!task.warnings.includes(w)) task.warnings.push(w);
      }
      assistantMsg = {
        role: 'assistant',
        text:
          `基于本任务已上传的 ${task.attachments.length} 份演练材料（本轮未写入草稿）：\n` +
          `• 已记录事实：XJ-02 记录二层东侧通道②号门旁临时摆放两箱包装材料 [${refIds[0] || 'E1'}]；\n` +
          `• 尚缺材料：无现场照片、无通道净宽测量、无双方签认的区域图、备忘录 V2.0 未签字；\n` +
          `• 拟定三点讨论分工：1) 先核对物主与净宽；2) 核对双方签认的区域图界定公区/承租区；3) 边界确认后再按公区/承租区分头清理复查。`,
        refs: refIds,
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'answer', warnings: warnList },
      };
    } else if (payload.allow_export) {
      const nextNum = (task.exports[task.exports.length - 1]?.number || 0) + 1;
      task.exports.push({
        number: nextNum,
        filename: `演练核查草稿-v${nextNum}.docx`,
        exact: true,
      });
      assistantMsg = {
        role: 'assistant',
        text: `已按本轮导出授权生成演练版本 v${nextNum}（演练文件状态样例，未附真实 Word 文件）。`,
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: {
          kind: 'exported',
          warnings: ['演练态无后端真实 DOCX 字节，联调时由本机服务提供。'],
          export_number: nextNum,
        },
      };
    } else if (
      task.context.kind === 'inspection' &&
      payload.allow_draft &&
      payload.draft_fields.length > 0
    ) {
      for (const f of payload.draft_fields) {
        task.proposals[f] = `按本轮授权整理（待人工确认）：${q.slice(0, 60)}`;
      }
      assistantMsg = {
        role: 'assistant',
        text: `已按本轮授权仅针对「${payload.draft_fields.join('、')}」生成修改建议，未改动其他未授权字段；请在底稿区核对差异后决定采纳或保留原值。`,
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'draft', warnings: [] },
      };
    } else {
      assistantMsg = {
        role: 'assistant',
        text: `【SWA-4.1 演练响应】已收到问题「${q}」。当前上下文为 ${
          task.context.kind === 'query' ? '独立只读查询（未建单）' : '隐患核查任务'
        }；可继续追问“第八条是什么？”、“对比甲乙的第八条。”或“丙版第八条呢？”体验多种结果态。`,
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
        result: { kind: 'answer', warnings: [] },
      };
    }

    task.busy = false;
    task.progress = '';
    task.error = '';
    task.rev += 1;
    task.updated = ts;
    task.messages.push(assistantMsg);
  }

  const transport: SwaTransport = {
    async getCapabilities(): Promise<Capabilities> {
      checkGlobalFault('capabilities');
      return {
        contract: SWA_CONTRACT_VERSION,
        mode: 'fixture',
        local_ready: faultMode !== 'model_503',
        features: {
          attachments: true,
          draft: true,
          word: true,
          office: false,
          images: false,
        },
      };
    },

    async getState(taskId) {
      checkGlobalFault('getState');
      if (faultMode === 'delay_first_get_state' && taskId) {
        faultMode = 'none';
        await new Promise((r) => globalThis.setTimeout(r, 1200));
      }
      if (taskId && !store.tasks[taskId]) {
        if (hasTaskInOtherScope(taskId)) {
          throw new SwaClientError('该历史任务不属于当前企业或账号范围，已拦截访问。', {
            status: 403,
            code: 'FORBIDDEN',
          });
        }
        throw new SwaClientError(`未找到任务 ${taskId} 或无权查看。`, {
          status: 404,
          code: 'NOT_FOUND',
        });
      }
      return makeState(taskId);
    },

    async createTask(params) {
      checkGlobalFault('new');
      const id = makeHexId();
      const ts = nowIso();
      const ctx = clone(params.context);
      if (currentEnterpriseId && !ctx.enterprise_id) {
        ctx.enterprise_id = currentEnterpriseId;
      }
      const task: Task = {
        id,
        name: params.name.trim() || (ctx.kind === 'query' ? '新建咨询任务' : '新建核查任务'),
        updated: ts,
        context: ctx,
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
      saveStore();
      return makeState(id);
    },

    async ask(payload) {
      checkGlobalFault('ask');
      const task = requireTask(payload.task); // First validate task existence before turn dedupe

      // Enforce query authorization invariant per SWA-4.1
      if (task.context.kind === 'query' && (payload.allow_draft || payload.allow_export)) {
        throw new SwaClientError('只读查询任务不允许授予写稿或导出权限。', {
          status: 403,
          code: 'QUERY_READONLY',
        });
      }

      // Idempotent client_turn_id check BEFORE rev conflict check (per shared/接口约定.md Section 2.4!)
      const turnKey = `${payload.task}:${payload.client_turn_id}`;
      const sig = JSON.stringify({
        q: payload.question,
        pub: payload.public,
        ad: payload.allow_draft,
        df: payload.draft_fields,
        ae: payload.allow_export,
      });
      const existingTurn = store.turnLedger[turnKey];
      if (existingTurn) {
        if (existingTurn.askSignature === sig) {
          return makeState(task.id);
        }
        throw new SwaClientError('重复的 client_turn_id 但请求内容或授权不同，已拒绝。', {
          status: 409,
          code: 'DUPLICATE_TURN_MISMATCH',
        });
      }

      // Now verify rev & busy
      if (task.busy) {
        throw new SwaClientError('当前任务正在处理上一轮请求，请等待完成或先停止。', {
          status: 409,
          code: 'TASK_BUSY',
        });
      }
      requireTask(payload.task, payload.rev);

      const ts = nowIso();
      task.messages.push({
        role: 'user',
        text: payload.question,
        refs: [],
        time: ts,
        client_turn_id: payload.client_turn_id,
      });
      task.busy = true;
      task.progress = '演练引擎正在检索材料与整理结论…';
      task.error = '';
      task.rev += 1;
      task.updated = ts;
      store.turnLedger[turnKey] = { askSignature: sig, stateAfter: clone(task) };
      saveStore();

      // Bind completion timers to the exact owning scope so switching enterprise never leaks or corrupts!
      const ownerScopeKey = currentScopeKey;
      const ownerStore = store;
      const timerKey = `${ownerScopeKey}::${task.id}`;

      // If faultMode === 'drop_ask_after_accept', server accepted the turn (rev+1, user msg stored, will finish),
      // then simulates dropped HTTP response so client MUST recover via GET state and reset one-shot auth!
      if (faultMode === 'drop_ask_after_accept') {
        faultMode = 'none';
        const timer = globalThis.setTimeout(() => {
          pendingTimers.delete(timerKey);
          const liveTask = ownerStore.tasks[task.id];
          if (!liveTask || !liveTask.busy) return;
          completeTurnInTask(liveTask, payload);
          ownerStore.turnLedger[turnKey] = { askSignature: sig, stateAfter: clone(liveTask) };
          saveStore(ownerScopeKey, ownerStore);
        }, delayMs);
        pendingTimers.set(timerKey, timer);
        throw new SwaClientError('服务端已接收请求但响应连接中断（模拟 10-cut-check 丢响应）', {
          status: 0,
          code: 'NETWORK_ERROR',
          isNetworkOrTimeout: true,
        });
      }

      // If faultMode === 'busy_hold', keep task busy so UI can test polling + stop!
      if (faultMode !== 'busy_hold') {
        const timer = globalThis.setTimeout(() => {
          pendingTimers.delete(timerKey);
          const liveTask = ownerStore.tasks[task.id];
          if (!liveTask || !liveTask.busy) return;
          completeTurnInTask(liveTask, payload);
          ownerStore.turnLedger[turnKey] = { askSignature: sig, stateAfter: clone(liveTask) };
          saveStore(ownerScopeKey, ownerStore);
        }, delayMs);
        pendingTimers.set(timerKey, timer);
      }

      return makeState(task.id);
    },

    async stop(payload) {
      checkGlobalFault('stop');
      const task = requireTask(payload.task);
      const timerKey = `${currentScopeKey}::${task.id}`;
      const tmr = pendingTimers.get(timerKey);
      if (tmr) {
        globalThis.clearTimeout(tmr);
        pendingTimers.delete(timerKey);
      }
      if (task.busy) {
        const lastUser = [...task.messages].reverse().find((m) => m.role === 'user');
        const ts = nowIso();
        task.busy = false;
        task.progress = '';
        task.error = '已停止，保留原稿。';
        task.rev += 1;
        task.updated = ts;
        if (lastUser) {
          task.messages.push({
            role: 'assistant',
            text: '已停止，保留原稿。',
            refs: [],
            time: ts,
            client_turn_id: lastUser.client_turn_id,
            interrupted: true,
            result: { kind: 'stopped', warnings: [] },
          });
        }
        saveStore();
      }
      return makeState(task.id);
    },

    async upload(params) {
      checkGlobalFault('upload');
      const task = requireTask(params.task, params.rev);
      for (const file of params.files) {
        const attId = makeHexId();
        let content = '';
        try {
          content = await file.text();
        } catch {
          content = `演练文件：${file.name}`;
        }
        const lines = content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const parts = (lines.length ? lines : [file.name]).map((text, idx) => ({
          part: `段落 ${idx + 1}`,
          text,
        }));
        store.partsByTaskAndAtt[`${task.id}:${attId}`] = parts;
        const att: Attachment = {
          id: attId,
          name: file.name,
          category: params.category,
          status: 'readable',
          message: `已读取 ${parts.length} 段（演练）`,
          version: params.version || '待核版本',
          count: parts.length,
        };
        task.attachments.push(att);
      }
      task.rev += 1;
      task.updated = nowIso();
      saveStore();
      return makeState(task.id);
    },

    async paste(params) {
      checkGlobalFault('paste');
      const task = requireTask(params.task, params.rev);
      const attId = makeHexId();
      const lines = params.text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const parts = (lines.length ? lines : [params.text]).map((text, idx) => ({
        part: `段落 ${idx + 1}`,
        text,
      }));
      store.partsByTaskAndAtt[`${task.id}:${attId}`] = parts;
      task.attachments.push({
        id: attId,
        name: params.name.trim() || '粘贴资料.txt',
        category: params.category,
        status: 'readable',
        message: `已粘贴 ${parts.length} 段（演练）`,
        version: params.version || '待核版本',
        count: parts.length,
      });
      task.rev += 1;
      task.updated = nowIso();
      saveStore();
      return makeState(task.id);
    },

    async getParts(taskId, attachmentId): Promise<SwaPartsResponse> {
      checkGlobalFault('parts');
      requireTask(taskId);
      const parts = store.partsByTaskAndAtt[`${taskId}:${attachmentId}`] || [
        { part: '段落 1', text: '演练资料样例段落内容（供原文核对使用）。' },
      ];
      return { parts: clone(parts) };
    },

    async removeAttachment(params) {
      checkGlobalFault('remove');
      const task = requireTask(params.task, params.rev);
      const att = task.attachments.find((a) => a.id === params.attachment);
      task.attachments = task.attachments.filter((a) => a.id !== params.attachment);
      // Mark any refs originating from this attachment as invalid/unavailable (Test Case 09!)
      for (const r of task.refs) {
        if (r.source_id === params.attachment || (att && r.title === att.name)) {
          r.valid = false;
          r.grade = 'unavailable';
          r.restriction = '原附件已移除，该引用失效，不可作为有效原件使用';
        }
      }
      task.rev += 1;
      task.updated = nowIso();
      saveStore();
      return makeState(task.id);
    },

    async saveDraft(params) {
      checkGlobalFault('save');
      const task = requireTask(params.task, params.rev);
      const changed: Field[] = [];
      for (const k of SWA_FIELDS) {
        if (params.draft[k] !== undefined && params.draft[k] !== task.draft[k]) {
          task.draft[k] = params.draft[k]!;
          if (!task.confirmed.includes(k)) task.confirmed.push(k);
          changed.push(k);
        }
      }
      if (changed.length > 0) {
        const nextVer = (task.versions[task.versions.length - 1]?.number || 0) + 1;
        task.versions.push({
          number: nextVer,
          label: `人工保存（${changed.join('/')}）`,
          created: nowIso(),
        });
        store.versionSnapshots[task.id] = store.versionSnapshots[task.id] || {};
        store.versionSnapshots[task.id][nextVer] = clone(task.draft);
        task.rev += 1;
        task.updated = nowIso();
        saveStore();
      }
      return makeState(task.id);
    },

    async decideProposals(params) {
      checkGlobalFault('decide');
      const task = requireTask(params.task, params.rev);
      for (const f of params.fields) {
        const prop = task.proposals[f];
        if (prop !== undefined) {
          task.draft[f] = prop;
          if (!task.confirmed.includes(f)) task.confirmed.push(f);
        }
      }
      // Clear ALL remaining proposals per protocol Section 3 (`decide`)
      task.proposals = {};
      const nextVer = (task.versions[task.versions.length - 1]?.number || 0) + 1;
      task.versions.push({
        number: nextVer,
        label: params.fields.length > 0 ? `采纳建议（${params.fields.join('/')}）` : '全部保留原值',
        created: nowIso(),
      });
      store.versionSnapshots[task.id] = store.versionSnapshots[task.id] || {};
      store.versionSnapshots[task.id][nextVer] = clone(task.draft);
      task.rev += 1;
      task.updated = nowIso();
      saveStore();
      return makeState(task.id);
    },

    async restoreVersion(params) {
      checkGlobalFault('restore');
      const task = requireTask(params.task, params.rev);
      const snap = store.versionSnapshots[task.id]?.[params.number];
      if (!snap) {
        throw new SwaClientError(`未找到历史版本 #${params.number}`, { status: 404 });
      }
      task.draft = clone(snap);
      task.proposals = {};
      task.rev += 1;
      task.updated = nowIso();
      saveStore();
      return makeState(task.id);
    },

    async exportWord(payload) {
      checkGlobalFault('export');
      const task = requireTask(payload.task, payload.rev);
      if (task.refs.some((r) => !r.valid)) {
        throw new SwaClientError('当前任务包含已失效引用，拒绝生成声称有效的 Word 稿件。', {
          status: 400,
          code: 'INVALIDATED_REFS',
        });
      }
      const nextNum = (task.exports[task.exports.length - 1]?.number || 0) + 1;
      task.exports.push({
        number: nextNum,
        filename: `演练核查草稿-v${nextNum}.docx`,
        exact: true,
      });
      task.rev += 1;
      task.updated = nowIso();
      saveStore();
      return makeState(task.id);
    },

    async downloadExportFile(): Promise<SwaFileDownloadResult> {
      // Honest fixture guardrail per 00-GEMINI.md Section 5: Word ONLY comes from real backend!
      throw new SwaClientError(
        '演练文件状态样例，未附真实 Word 文件（真实 DOCX 须由本机 SWA-4.1 后端生成与校验）。',
        { status: 400, code: 'FIXTURE_NO_REAL_DOCX' },
      );
    },
  };

  return {
    transport,
    setScope(scopeKey: string, enterpriseId: string | null) {
      const normalized = (scopeKey || 'legacy_compat::default::anon').trim();
      currentEnterpriseId = enterpriseId ?? null;
      if (normalized === currentScopeKey) {
        saveStore();
        return;
      }
      saveStore();
      currentScopeKey = normalized;
      store = loadStoreForScope(currentScopeKey);
      saveStore();
    },
    getScopeKey: () => currentScopeKey,
    getScopedKinds(scope) {
      if (scope !== currentScopeKey) return {};
      const kinds: Record<string, Context['kind']> = {};
      for (const id of store.taskOrder) {
        const ctx = store.tasks[id]?.context;
        if (ctx && ctx.enterprise_id === currentEnterpriseId &&
            (ctx.kind === 'query' || ctx.kind === 'inspection')) kinds[id] = ctx.kind;
      }
      return kinds;
    },
    getFaultMode: () => faultMode,
    setFaultMode(mode: FixtureFaultMode) {
      faultMode = mode;
    },
    getSampleCaseIds: () => Object.keys(sampleTasks),
    loadSampleSnapshot(sampleId: string): State {
      const sample = sampleTasks[sampleId];
      if (!sample) throw new Error(`Unknown sample id: ${sampleId}`);
      const copy = clone(sample);
      if (currentEnterpriseId) {
        copy.context.enterprise_id = currentEnterpriseId;
      }
      store.tasks[copy.id] = copy;
      store.taskOrder = [copy.id, ...store.taskOrder.filter((id) => id !== copy.id)];
      saveStore();
      return makeState(copy.id);
    },
    async seedEnterpriseDrillFiles(taskId: string): Promise<State> {
      let latest = makeState(taskId);
      for (const item of FICTIONAL_DRILL_TEXTS) {
        const rev = latest.task?.rev ?? 1;
        latest = await transport.paste({
          task: taskId,
          rev,
          name: item.name,
          text: item.text,
          category: item.category,
          version: item.version,
        });
      }
      return latest;
    },
    resetFixtureWorkspace(): State {
      for (const tmr of pendingTimers.values()) globalThis.clearTimeout(tmr);
      pendingTimers.clear();
      faultMode = 'none';
      storesByScope.clear();
      if (persist && typeof globalThis.localStorage !== 'undefined') {
        try {
          const prefix = `${SWA_FIXTURE_STORAGE_KEY}::`;
          const toDelete: string[] = [];
          for (let i = 0; i < globalThis.localStorage.length; i += 1) {
            const k = globalThis.localStorage.key(i);
            if (k && (k === SWA_FIXTURE_STORAGE_KEY || k.startsWith(prefix))) {
              toDelete.push(k);
            }
          }
          for (const k of toDelete) globalThis.localStorage.removeItem(k);
        } catch {
          /* ignore */
        }
      }
      store = createInitialFixtureStore();
      storesByScope.set(currentScopeKey, store);
      saveStore();
      return makeState(null);
    },
  };
}
