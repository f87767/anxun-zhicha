import {
  SWA_ALLOWED_UPLOAD_EXTENSIONS,
  SWA_CONTRACT_VERSION,
  SWA_MAX_QUESTION_LEN,
  SWA_UPLOAD_MAX_BATCH_BYTES,
  SWA_UPLOAD_MAX_FILE_BYTES,
  SWA_UPLOAD_MAX_FILES_PER_BATCH,
  SWA_UPLOAD_MAX_TOTAL_ATTACHMENTS,
  type ApiError,
  type Ask,
  type Capabilities,
  type Category,
  type Context,
  type Field,
  type Mutation,
  type Ref,
  type State,
  type Task,
} from '../types/swaProtocol.ts';
import type { SwaOperationKind } from '../utils/errorRecovery.ts';

/**
 * Single same-origin SWA-4.1 client adapter.
 * - API base is strictly absolute root path `/inspection/api/` (never calls QwenPaw, model URLs, or third-party hosts).
 * - GET uses `cache: 'no-store'`.
 * - POST uses `X-Inspection: 1`.
 * - Zero silent fallback to fixture/demo data in live mode!
 */

export const SWA_API_BASE = '/inspection/api';

export class SwaClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly isNetworkOrTimeout: boolean;
  readonly operation?: SwaOperationKind;

  constructor(
    message: string,
    opts: {
      status?: number;
      code?: string;
      isNetworkOrTimeout?: boolean;
      operation?: SwaOperationKind;
    } = {},
  ) {
    super(message);
    this.name = 'SwaClientError';
    this.status = opts.status ?? 0;
    this.code = opts.code;
    this.isNetworkOrTimeout = Boolean(opts.isNetworkOrTimeout);
    this.operation = opts.operation;
  }
}

export interface SwaFileDownloadResult {
  blob: Blob;
  filename: string;
  contentType: string;
}

export interface SwaPartsResponse {
  parts: { part: string; text: string }[];
}

/**
 * Domain-grouped facade over the single unified SWA-4.1 same-origin `/inspection/api/` client.
 * Keeps future features cleanly organized by business domain (conversation, evidence, materials,
 * draft, exports) while guaranteeing every request routes through one auditable adapter.
 */
export interface SwaDomainApi {
  readonly system: {
    getCapabilities: SwaTransport['getCapabilities'];
    getState: SwaTransport['getState'];
    createTask: SwaTransport['createTask'];
  };
  readonly conversation: {
    ask: SwaTransport['ask'];
    stop: SwaTransport['stop'];
  };
  readonly evidence: {
    getState: SwaTransport['getState'];
  };
  readonly materials: {
    upload: SwaTransport['upload'];
    paste: SwaTransport['paste'];
    getParts: SwaTransport['getParts'];
    remove: SwaTransport['removeAttachment'];
  };
  readonly draft: {
    save: SwaTransport['saveDraft'];
    decide: SwaTransport['decideProposals'];
    restore: SwaTransport['restoreVersion'];
  };
  readonly exports: {
    generateWord: SwaTransport['exportWord'];
    downloadFile: SwaTransport['downloadExportFile'];
  };
}

export function createSwaDomainApi(transport: SwaTransport): SwaDomainApi {
  return {
    system: {
      getCapabilities: () => transport.getCapabilities(),
      getState: (taskId) => transport.getState(taskId),
      createTask: (params) => transport.createTask(params),
    },
    conversation: {
      ask: (payload) => transport.ask(payload),
      stop: (payload) => transport.stop(payload),
    },
    evidence: {
      getState: (taskId) => transport.getState(taskId),
    },
    materials: {
      upload: (params) => transport.upload(params),
      paste: (params) => transport.paste(params),
      getParts: (taskId, attachmentId) => transport.getParts(taskId, attachmentId),
      remove: (params) => transport.removeAttachment(params),
    },
    draft: {
      save: (params) => transport.saveDraft(params),
      decide: (params) => transport.decideProposals(params),
      restore: (params) => transport.restoreVersion(params),
    },
    exports: {
      generateWord: (payload) => transport.exportWord(payload),
      downloadFile: (taskId, exportNumber) => transport.downloadExportFile(taskId, exportNumber),
    },
  };
}

export interface SwaTransport {
  getCapabilities(): Promise<Capabilities>;
  getState(taskId?: string | null): Promise<State>;
  createTask(params: { name: string; context: Context }): Promise<State>;
  ask(payload: Ask): Promise<State>;
  stop(payload: Mutation): Promise<State>;
  upload(params: {
    task: string;
    rev: number;
    category: Category;
    version: string;
    files: File[];
  }): Promise<State>;
  paste(params: {
    task: string;
    rev: number;
    name: string;
    text: string;
    category: Category;
    version: string;
  }): Promise<State>;
  getParts(taskId: string, attachmentId: string): Promise<SwaPartsResponse>;
  removeAttachment(params: { task: string; rev: number; attachment: string }): Promise<State>;
  saveDraft(params: { task: string; rev: number; draft: Partial<Record<Field, string>> }): Promise<State>;
  decideProposals(params: { task: string; rev: number; fields: Field[] }): Promise<State>;
  restoreVersion(params: { task: string; rev: number; number: number }): Promise<State>;
  exportWord(payload: Mutation): Promise<State>;
  downloadExportFile(taskId: string, exportNumber: number): Promise<SwaFileDownloadResult>;
}

export function generateClientTurnId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // Deterministic RFC4122 v4 fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Validate files strictly per SWA-4.1 Section 3 before sending multipart upload */
export function validateUploadBatch(
  files: File[],
  existingAttachmentCount: number,
): { ok: true } | { ok: false; error: string } {
  if (!files || files.length < 1) {
    return { ok: false, error: '请至少选择 1 份资料文件（支持 TXT、DOCX、PDF）。' };
  }
  if (files.length > SWA_UPLOAD_MAX_FILES_PER_BATCH) {
    return {
      ok: false,
      error: `单次最多上传 ${SWA_UPLOAD_MAX_FILES_PER_BATCH} 件资料，当前选择了 ${files.length} 件。`,
    };
  }
  if (existingAttachmentCount + files.length > SWA_UPLOAD_MAX_TOTAL_ATTACHMENTS) {
    return {
      ok: false,
      error: `单个任务最多保留 ${SWA_UPLOAD_MAX_TOTAL_ATTACHMENTS} 件资料，当前已有 ${existingAttachmentCount} 件。`,
    };
  }
  let totalBytes = 0;
  for (const f of files) {
    const lower = f.name.toLowerCase();
    const extOk = SWA_ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!extOk) {
      return {
        ok: false,
        error: `不支持上传「${f.name}」：当前仅允许 TXT、DOCX、PDF（图片、Excel、ZIP 暂不支持上传至助手资料库）。`,
      };
    }
    if (f.size > SWA_UPLOAD_MAX_FILE_BYTES) {
      return {
        ok: false,
        error: `文件「${f.name}」超过单件 10 MiB 限制，请压缩或拆分后重试。`,
      };
    }
    totalBytes += f.size;
  }
  if (totalBytes > SWA_UPLOAD_MAX_BATCH_BYTES) {
    return {
      ok: false,
      error: '本次上传文件合计超过 32 MiB 限制，请分批上传。',
    };
  }
  return { ok: true };
}

/** Extract filename cleanly from Content-Disposition header (RFC 5987 filename* or quoted filename) */
export function parseContentDispositionFilename(
  headerValue: string | null,
  fallbackName: string,
): string {
  if (!headerValue) return fallbackName;
  const starMatch = headerValue.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i);
  if (starMatch && starMatch[1]) {
    try {
      return decodeURIComponent(starMatch[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return starMatch[1].trim().replace(/^"|"$/g, '');
    }
  }
  const plainMatch = headerValue.match(/filename\s*=\s*"?([^";]+)"?/i);
  if (plainMatch && plainMatch[1]) {
    return plainMatch[1].trim();
  }
  return fallbackName;
}

/** Validate minimal Capabilities contract per SWA-4.1 */
export function validateCapabilitiesContract(
  caps: unknown,
  requireLiveMode: boolean,
): { ok: true; capabilities: Capabilities } | { ok: false; error: string; code: 'CONTRACT_MISMATCH' | 'MODE_MISMATCH' } {
  if (!caps || typeof caps !== 'object') {
    return { ok: false, error: '服务端 capabilities 响应格式无效。', code: 'CONTRACT_MISMATCH' };
  }
  const c = caps as Partial<Capabilities>;
  if (c.contract !== SWA_CONTRACT_VERSION) {
    return {
      ok: false,
      error: `接口契约版本不符：前端要求 ${SWA_CONTRACT_VERSION}，服务端返回 ${String(c.contract ?? '未知')}。`,
      code: 'CONTRACT_MISMATCH',
    };
  }
  if (c.mode !== 'live' && c.mode !== 'fixture') {
    return {
      ok: false,
      error: `服务端返回了未知运行模式：${String(c.mode)}。`,
      code: 'MODE_MISMATCH',
    };
  }
  if (requireLiveMode && c.mode !== 'live') {
    return {
      ok: false,
      error: `当前为真实生产构建，拒绝接入非 live 模式服务（服务端返回 mode=${c.mode}）。`,
      code: 'MODE_MISMATCH',
    };
  }
  if (typeof c.local_ready !== 'boolean' || !c.features || typeof c.features !== 'object') {
    return {
      ok: false,
      error: '服务端 capabilities 缺少 local_ready 或 features 开关字段。',
      code: 'CONTRACT_MISMATCH',
    };
  }
  const featKeys = ['attachments', 'draft', 'word', 'office', 'images'] as const;
  for (const k of featKeys) {
    if (typeof c.features[k] !== 'boolean') {
      return {
        ok: false,
        error: `服务端 capabilities.features.${k} 缺失或非布尔值。`,
        code: 'CONTRACT_MISMATCH',
      };
    }
  }
  return { ok: true, capabilities: c as Capabilities };
}

/**
 * Pure helper: checks whether a task has strictly delivered a completed turn for `clientTurnId`
 * (NEVER treats HTTP 200 or empty text as success!).
 */
export function evaluateTurnDelivery(
  task: Task,
  clientTurnId: string,
): {
  delivered: boolean;
  assistantMessage: Task['messages'][number] | null;
  hasVerifiedQuote: boolean;
  hasVerifiedCompare: boolean;
  hasVerifiedExport: boolean;
  matchedRefs: Ref[];
} {
  const assistantMessage =
    task.messages.find((m) => m.role === 'assistant' && m.client_turn_id === clientTurnId) || null;
  if (!assistantMessage || !assistantMessage.text.trim() || !assistantMessage.result) {
    return {
      delivered: false,
      assistantMessage,
      hasVerifiedQuote: false,
      hasVerifiedCompare: false,
      hasVerifiedExport: false,
      matchedRefs: [],
    };
  }

  const matchedRefs = assistantMessage.refs
    .map((id) => task.refs.find((r) => r.ref === id))
    .filter((r): r is Ref => Boolean(r));

  const usableRefs = matchedRefs.filter(
    (r) =>
      r.valid &&
      r.title.trim().length > 0 &&
      r.version.trim().length > 0 &&
      r.location.trim().length > 0 &&
      r.quote.trim().length > 0,
  );

  const hasVerifiedQuote = usableRefs.some((r) => r.grade === 'full');
  const hasVerifiedCompare = new Set(usableRefs.map((r) => r.version)).size >= 2;
  const exportNo = assistantMessage.result.export_number;
  const hasVerifiedExport = Boolean(
    typeof exportNo === 'number' &&
      task.exports.some((e) => e.number === exportNo && e.exact === true && e.filename.trim().length > 0),
  );

  return {
    delivered: !task.busy,
    assistantMessage,
    hasVerifiedQuote,
    hasVerifiedCompare,
    hasVerifiedExport,
    matchedRefs,
  };
}

export interface HttpTransportOptions {
  apiBase?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Production same-origin HTTP transport implementing SWA-4.1.
 */
export function createSwaHttpTransport(options: HttpTransportOptions = {}): SwaTransport {
  const apiBase = (options.apiBase || SWA_API_BASE).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 15000;
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  async function requestJson<T>(
    path: string,
    init: {
      method: 'GET' | 'POST';
      body?: unknown;
      formData?: FormData;
      timeoutOverrideMs?: number;
    },
  ): Promise<T> {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(
      () => controller.abort(),
      init.timeoutOverrideMs ?? timeoutMs,
    );

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (init.method === 'POST') {
      headers['X-Inspection'] = '1';
      if (!init.formData) {
        headers['Content-Type'] = 'application/json; charset=utf-8';
      }
    }

    try {
      const resp = await fetchFn(`${apiBase}${path}`, {
        method: init.method,
        cache: init.method === 'GET' ? 'no-store' : undefined,
        headers,
        body: init.formData
          ? init.formData
          : init.body !== undefined
            ? JSON.stringify(init.body)
            : undefined,
        signal: controller.signal,
      });

      const contentType = resp.headers.get('content-type') || '';
      let parsed: unknown = null;
      const rawText = await resp.text();
      if (rawText.trim()) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      if (!resp.ok) {
        const apiErr = (parsed && typeof parsed === 'object' ? parsed : {}) as Partial<ApiError>;
        const looksLikeMissingApiRoute =
          resp.status === 404 &&
          (!parsed ||
            !apiErr.code &&
              (!apiErr.error || /Unknown API path|Cannot (?:GET|POST)|Not Found/i.test(apiErr.error)));
        const inferredCode =
          apiErr.code ||
          (looksLikeMissingApiRoute
            ? 'API_PATH_NOT_FOUND'
            : resp.status === 404
              ? 'NOT_FOUND'
              : resp.status === 413
                ? 'PAYLOAD_TOO_LARGE'
                : resp.status === 429
                  ? 'RATE_LIMITED'
                  : undefined);
        const fallbackMsg =
          resp.status === 404
            ? looksLikeMissingApiRoute
              ? `后端接口不存在（HTTP 404：${path}），请确认已启动 SWA-4.1 服务。`
              : '目标任务或资源在服务端不存在（HTTP 404）。'
            : resp.status === 400
              ? '请求参数或内容不符合要求（HTTP 400）。'
              : resp.status === 403
                ? '当前操作未获后端授权（HTTP 403）。'
                : resp.status === 409
                  ? '稿件版本冲突或任务正忙（HTTP 409），请先刷新核对服务端最新状态。'
                  : resp.status === 413
                    ? '上传文件体积超出限制（HTTP 413）。'
                    : resp.status === 429
                      ? '当前请求过于频繁，请稍后再试（HTTP 429）。'
                      : resp.status === 503
                        ? '本机模型或助手服务暂未就绪（HTTP 503）。'
                        : `请求失败（HTTP ${resp.status}）`;
        throw new SwaClientError(apiErr.error || fallbackMsg, {
          status: resp.status,
          code: inferredCode,
          isNetworkOrTimeout: false,
        });
      }

      if (!parsed || typeof parsed !== 'object') {
        throw new SwaClientError(
          `服务端返回了非预期 JSON 响应（Content-Type: ${contentType || '空'}）。`,
          { status: resp.status },
        );
      }

      return parsed as T;
    } catch (err) {
      if (err instanceof SwaClientError) throw err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new SwaClientError(
        isAbort
          ? '请求安全助手服务超时，请先核对服务端状态后再决定是否重试。'
          : `无法连接同源安全助手服务（${apiBase}）：${err instanceof Error ? err.message : String(err)}`,
        { status: 0, code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR', isNetworkOrTimeout: true },
      );
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  return {
    getCapabilities() {
      return requestJson<Capabilities>('/capabilities', { method: 'GET' });
    },

    getState(taskId) {
      const qs = taskId ? `?task=${encodeURIComponent(taskId)}` : '';
      return requestJson<State>(`/state${qs}`, { method: 'GET' });
    },

    createTask(params) {
      return requestJson<State>('/new', {
        method: 'POST',
        body: { name: params.name, context: params.context },
      });
    },

    ask(payload) {
      if (!payload.question.trim()) {
        return Promise.reject(new SwaClientError('提问内容不能为空。', { status: 400 }));
      }
      if (payload.question.length > SWA_MAX_QUESTION_LEN) {
        return Promise.reject(
          new SwaClientError(`单次提问长度不能超过 ${SWA_MAX_QUESTION_LEN} 字符。`, { status: 400 }),
        );
      }
      // Enforce contract invariant: query context NEVER authorizes draft or export
      const safePayload: Ask = {
        ...payload,
        model: 'local',
        draft_fields: payload.allow_draft ? payload.draft_fields : [],
        allow_export: Boolean(payload.allow_export),
      };
      return requestJson<State>('/ask', {
        method: 'POST',
        body: safePayload,
        timeoutOverrideMs: 30000,
      });
    },

    stop(payload) {
      return requestJson<State>('/stop', { method: 'POST', body: payload });
    },

    upload(params) {
      const formData = new FormData();
      formData.append('task', params.task);
      formData.append('rev', String(params.rev));
      formData.append('category', params.category);
      formData.append('version', params.version);
      for (const f of params.files) {
        formData.append('files', f, f.name);
      }
      return requestJson<State>('/upload', {
        method: 'POST',
        formData,
        timeoutOverrideMs: 60000,
      });
    },

    paste(params) {
      return requestJson<State>('/paste', { method: 'POST', body: params });
    },

    getParts(taskId, attachmentId) {
      const qs = `?task=${encodeURIComponent(taskId)}&attachment=${encodeURIComponent(attachmentId)}`;
      return requestJson<SwaPartsResponse>(`/parts${qs}`, { method: 'GET' });
    },

    removeAttachment(params) {
      return requestJson<State>('/remove', { method: 'POST', body: params });
    },

    saveDraft(params) {
      return requestJson<State>('/save', { method: 'POST', body: params });
    },

    decideProposals(params) {
      return requestJson<State>('/decide', { method: 'POST', body: params });
    },

    restoreVersion(params) {
      return requestJson<State>('/restore', { method: 'POST', body: params });
    },

    exportWord(payload) {
      return requestJson<State>('/export', {
        method: 'POST',
        body: payload,
        timeoutOverrideMs: 30000,
      });
    },

    async downloadExportFile(taskId, exportNumber) {
      const qs = `?task=${encodeURIComponent(taskId)}&number=${encodeURIComponent(String(exportNumber))}`;
      const controller = new AbortController();
      const timer = globalThis.setTimeout(() => controller.abort(), 30000);
      try {
        const resp = await fetchFn(`${apiBase}/file${qs}`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        const contentType = resp.headers.get('content-type') || '';
        if (!resp.ok || contentType.includes('application/json')) {
          let errMsg = `下载文件失败（HTTP ${resp.status}）`;
          let errCode: string | undefined;
          try {
            const j = (await resp.json()) as Partial<ApiError>;
            if (j.error) errMsg = j.error;
            errCode = j.code;
          } catch {
            /* ignore parse error */
          }
          throw new SwaClientError(errMsg, {
            status: resp.status,
            code: errCode,
            operation: 'download',
          });
        }
        const blob = await resp.blob();
        const filename = parseContentDispositionFilename(
          resp.headers.get('content-disposition'),
          `核查草稿-v${exportNumber}.docx`,
        );
        return { blob, filename, contentType };
      } catch (err) {
        if (err instanceof SwaClientError) throw err;
        const isAbort = err instanceof Error && err.name === 'AbortError';
        throw new SwaClientError(
          isAbort
            ? '下载 Word 文件超时，请稍后重试。'
            : `下载 Word 文件失败：${err instanceof Error ? err.message : String(err)}`,
          {
            status: 0,
            code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
            isNetworkOrTimeout: true,
            operation: 'download',
          },
        );
      } finally {
        globalThis.clearTimeout(timer);
      }
    },
  };
}

/**
 * 10-late FIX pure guard: validates whether a returning GET/POST task state response
 * still matches the user's latest task selection sequence & desired target task ID.
 */
export function shouldApplySelectedTaskResponse(params: {
  requestSeq: number;
  currentSelectionSeq: number;
  requestedTaskId: string | null;
  desiredTaskId: string | null;
  returnedTaskId: string | null;
}): boolean {
  if (params.requestSeq !== params.currentSelectionSeq) return false;
  if (params.requestedTaskId !== params.desiredTaskId) return false;
  if (
    params.requestedTaskId &&
    params.returnedTaskId &&
    params.returnedTaskId !== params.requestedTaskId
  ) {
    return false;
  }
  return true;
}

export interface PendingTurnCheckInput {
  pending?: {
    taskId: string;
    clientTurnId: string;
    submittedText: string;
  };
  task: Task;
  currentComposerText: string;
}

/**
 * Pure helper: removes ONLY the submitted prefix from live composer text, preserving any
 * newer continuation the user typed while /new or /ask was in-flight (Issues 03 & 05).
 * Returns `""` if identical, the remaining suffix if prefixed, or `null` if user replaced text completely.
 */
export function stripSubmittedPrefixFromComposer(
  currentComposerText: string,
  submittedText: string,
): string | null {
  const submittedTrimmed = submittedText.trim();
  const currentTrimmedStart = currentComposerText.trimStart();
  const currentTrimmed = currentComposerText.trim();
  if (currentTrimmed === submittedTrimmed) {
    return '';
  }
  if (submittedTrimmed.length > 0 && currentTrimmedStart.startsWith(submittedTrimmed)) {
    return currentTrimmedStart.slice(submittedTrimmed.length).trimStart();
  }
  return null;
}

export interface CompareEvidenceEvaluation {
  /** True ONLY when target message is kind==='compare' AND its own refs contain >=2 valid distinct versions of the SAME document title */
  isValidCompare: boolean;
  /** True when target message is kind==='compare' but refs belong to different documents or lack >=2 valid distinct versions */
  isIncomparableCompareTurn: boolean;
  /** Refs referenced strictly by the selected compare turn */
  compareRefs: Ref[];
  /** Human-readable explanation when compare refs cannot be treated as a same-document version comparison */
  reason: string | null;
}

/**
 * Issue 08 FIX: Strictly evaluates whether a specific turn warrants side-by-side version comparison.
 * - NEVER treats two ordinary `quote` turns referencing different files as a version comparison!
 * - Resolves ONLY `targetMsg.refs` (never unrelated refs from earlier turns).
 * - Requires >=2 valid distinct versions sharing the SAME normalized document title before claiming version comparison.
 */
export function evaluateCompareEvidence(
  task: Task,
  targetTurnId?: string | null,
): CompareEvidenceEvaluation {
  const lastMsg = task.messages.length > 0 ? task.messages[task.messages.length - 1] : null;
  const isPendingUnanswered = Boolean(task.busy && lastMsg && lastMsg.role === 'user');

  const targetMsg = targetTurnId
    ? task.messages.find((m) => m.role === 'assistant' && m.client_turn_id === targetTurnId) || null
    : isPendingUnanswered
      ? null
      : [...task.messages].reverse().find((m) => m.role === 'assistant') || null;

  if (!targetMsg || targetMsg.result?.kind !== 'compare') {
    return {
      isValidCompare: false,
      isIncomparableCompareTurn: false,
      compareRefs: [],
      reason: null,
    };
  }

  const seenCompareCodes = new Set<string>();
  const turnRefs: Ref[] = [];
  for (const rawCode of targetMsg.refs || []) {
    const code = (rawCode || '').trim();
    if (!code || seenCompareCodes.has(code)) continue;
    seenCompareCodes.add(code);
    const matched = task.refs.find((r) => r.ref === code);
    if (matched) turnRefs.push(matched);
  }

  const validRefs = turnRefs.filter((r) => r.valid && r.version.trim().length > 0);
  const distinctVersions = new Set(validRefs.map((r) => r.version.trim()));
  const distinctTitles = new Set(validRefs.map((r) => r.title.trim()).filter(Boolean));

  if (validRefs.length >= 2 && distinctVersions.size >= 2 && distinctTitles.size === 1) {
    return {
      isValidCompare: true,
      isIncomparableCompareTurn: false,
      compareRefs: turnRefs,
      reason: null,
    };
  }

  const reason =
    distinctTitles.size > 1
      ? '本轮引用来自不同文件，未合并为同一事项的新旧版本比对，已按独立来源列示。'
      : '本轮缺少至少两个可对照的有效版本，未宣称完成版本比对，已按独立来源列示。';

  return {
    isValidCompare: false,
    isIncomparableCompareTurn: true,
    compareRefs: turnRefs,
    reason,
  };
}

/**
 * 10-cut-check FIX pure guard: checks whether an unconfirmed turn (e.g. after a dropped
 * POST /ask response) has been echoed by the server in `task.messages`, so the client can
 * reset one-shot draft/export authorization back to read-only discussion and clear the old
 * sent text ONLY when the user has not typed newer text!
 */
export function evaluatePendingTurnReconciliation(params: PendingTurnCheckInput): {
  accepted: boolean;
  shouldResetAuth: boolean;
  shouldClearComposer: boolean;
  /** When non-null, exact next composer text ("" if identical, or newly appended suffix if user kept typing after cut). */
  nextComposerText: string | null;
} {
  if (!params.pending || params.pending.taskId !== params.task.id) {
    return {
      accepted: false,
      shouldResetAuth: false,
      shouldClearComposer: false,
      nextComposerText: null,
    };
  }
  const seenOnServer = params.task.messages.some(
    (m) => m.client_turn_id === params.pending!.clientTurnId,
  );
  if (!seenOnServer) {
    return {
      accepted: false,
      shouldResetAuth: false,
      shouldClearComposer: false,
      nextComposerText: null,
    };
  }
  const stripped = stripSubmittedPrefixFromComposer(
    params.currentComposerText,
    params.pending.submittedText,
  );
  return {
    accepted: true,
    shouldResetAuth: true,
    shouldClearComposer: stripped === '',
    nextComposerText: stripped,
  };
}

/** Browser helper: trigger real Blob download using server-provided filename */
export function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
