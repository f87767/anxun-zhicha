import type { NoticeSeverity } from './noticeSystem.ts';

/**
 * Unified Exception Classification, Copy & Recovery Engine (Section 五.6 & 五.7).
 *
 * Maps every operational failure (connect, ask, stop, upload, paste, parts, remove, save,
 * decide, restore, export, download, create, switch, refresh, copy) and HTTP/network fault
 * (`400`, `403`, `404` [path vs resource], `409` [rev conflict vs busy], `413`, `429`, `5xx`,
 * network drop, timeout, degraded model, contract mismatch) into:
 *   - Plain-Chinese user copy ("发生了什么 / 影响什么 / 怎么继续")
 *   - Recommended recovery action
 *   - Sanitized collapsible technical details (NEVER leaks stack traces, full host URLs,
 *     local filesystem paths, bearer tokens, secrets, or raw response bodies).
 */

export type SwaOperationKind =
  | 'connect'
  | 'ask'
  | 'stop'
  | 'upload'
  | 'paste'
  | 'parts'
  | 'remove'
  | 'save'
  | 'decide'
  | 'restore'
  | 'export'
  | 'download'
  | 'create'
  | 'switch'
  | 'refresh'
  | 'copy'
  | 'general';

export type RecoveryActionKind =
  | 'refresh'
  | 'reconnect'
  | 'check_receipt'
  | 'retry_download'
  | 'stop_task'
  | 'dismiss';

export interface OperationErrorInput {
  operation?: SwaOperationKind;
  status?: number;
  code?: string;
  message?: string;
  isNetworkOrTimeout?: boolean;
  currentRev?: number;
}

export interface ErrorPresentation {
  severity: Extract<NoticeSeverity, 'warning' | 'danger'>;
  badgeLabel: string;
  title: string;
  impact: string;
  nextStep: string;
  recommendedAction: RecoveryActionKind;
  actionLabel?: string;
  /** Sanitized, single-screen technical diagnostic text safe for collapsible disclosure */
  techDetails?: string;
}

const OPERATION_LABEL: Record<SwaOperationKind, string> = {
  connect: '连接服务',
  ask: '发送提问',
  stop: '停止处理',
  upload: '上传资料',
  paste: '保存粘贴资料',
  parts: '读取资料分段',
  remove: '移除附件',
  save: '保存底稿',
  decide: '审批底稿建议',
  restore: '恢复历史稿件',
  export: '生成 Word',
  download: '下载 Word 文件',
  create: '新建任务',
  switch: '切换任务',
  refresh: '核对最新状态',
  copy: '复制内容',
  general: '执行操作',
};

/**
 * Strips stack traces, host URLs, local filesystem paths, tokens/secrets, and raw JSON payloads
 * so collapsible technical details remain helpful for troubleshooting without leaking sensitive info.
 */
export function sanitizeTechDetails(input: {
  operation?: SwaOperationKind;
  status?: number;
  code?: string;
  message?: string;
}): string | undefined {
  const parts: string[] = [];
  if (input.operation && input.operation !== 'general') {
    parts.push(`操作：${OPERATION_LABEL[input.operation]}`);
  }
  if (typeof input.status === 'number' && input.status > 0) {
    parts.push(`HTTP ${input.status}`);
  }
  if (input.code && /^[A-Z0-9_.-]{2,48}$/i.test(input.code.trim())) {
    parts.push(`错误码：${input.code.trim()}`);
  }

  let cleanedMsg = (input.message || '').replace(/\r\n?/g, '\n');
  // Drop stack trace lines (`at FunctionName (...)`)
  cleanedMsg = cleanedMsg
    .split('\n')
    .filter((ln) => !/^\s*at\s+\S+/.test(ln))
    .join(' ')
    .trim();

  // Scrub URLs with host/port (keep only relative endpoint if present)
  cleanedMsg = cleanedMsg.replace(/https?:\/\/[^\s/）)]+(\/[^\s）)]*)?/gi, (_m, pathPart) =>
    pathPart ? `[同源路径 ${String(pathPart).slice(0, 48)}]` : '[已脱敏服务地址]',
  );
  // Scrub Windows & POSIX filesystem paths
  cleanedMsg = cleanedMsg.replace(/[A-Za-z]:\\[^\s"'，。；）)]+/g, '[已脱敏本地路径]');
  cleanedMsg = cleanedMsg.replace(
    /(?:\/(?:Users|home|var|opt|etc|tmp|srv|root|mnt|app)\/[^\s"'，。；）)]+)/g,
    '[已脱敏服务路径]',
  );
  // Scrub tokens, keys, credentials
  cleanedMsg = cleanedMsg.replace(
    /(?:Bearer\s+[A-Za-z0-9._-]+|sk-[A-Za-z0-9_-]{8,}|(?:token|secret|password|apikey|api_key)\s*[=:]\s*[^\s,&;]+)/gi,
    '[已脱敏凭据]',
  );
  // Scrub raw JSON blobs
  if (cleanedMsg.includes('{') && cleanedMsg.includes('}') && cleanedMsg.length > 120) {
    cleanedMsg = cleanedMsg.replace(/\{[\s\S]*\}/g, '[已省略原始响应体]');
  }
  cleanedMsg = cleanedMsg.replace(/\s+/g, ' ').trim();
  if (cleanedMsg.length > 140) {
    cleanedMsg = `${cleanedMsg.slice(0, 140)}…`;
  }
  if (cleanedMsg) {
    parts.push(`说明：${cleanedMsg}`);
  }
  return parts.length > 0 ? parts.join(' ｜ ') : undefined;
}

/**
 * Classifies any SWA operation or HTTP/network error into plain user guidance + safe recovery.
 * Evaluates actual error `code`, `operation`, and `message` together rather than guessing solely by HTTP status.
 */
export function classifyOperationError(input: OperationErrorInput): ErrorPresentation {
  const op: SwaOperationKind = input.operation || 'general';
  const status = input.status ?? 0;
  const code = (input.code || '').toUpperCase();
  const rawMsg = (input.message || '').trim();
  const techDetails = sanitizeTechDetails({
    operation: op,
    status,
    code: input.code,
    message: rawMsg,
  });

  // 1. Copy failure (local browser clipboard restriction)
  if (op === 'copy') {
    return {
      severity: 'warning',
      badgeLabel: '复制未完成',
      title: '浏览器未允许自动写入剪贴板',
      impact: '页面内容未受影响，但剪贴板中尚未更新为本次文本。',
      nextStep: '请手动选中所需文字后按 Ctrl+C 复制，或检查当前站点剪贴板权限。',
      recommendedAction: 'dismiss',
      techDetails,
    };
  }

  // 2. Contract or mode mismatch
  if (
    code === 'CONTRACT_MISMATCH' ||
    code === 'MODE_MISMATCH' ||
    /接口契约版本不符|拒绝接入非 live 模式|未知运行模式|缺少 local_ready/.test(rawMsg)
  ) {
    return {
      severity: 'danger',
      badgeLabel: '协议不符',
      title: '前端与服务端接口版本或运行模式不匹配',
      impact: '为避免数据结构错位，当前已暂停接入该服务响应。',
      nextStep: '请核对服务端已升级至 SWA-4.1 并以正确模式启动，完成后点击重新检测连接。',
      recommendedAction: 'reconnect',
      actionLabel: '重新检测连接',
      techDetails,
    };
  }

  // 3. Model degraded (service reachable, local_ready=false)
  if (code === 'MODEL_NOT_READY' || /local_ready=false|本机模型尚未就绪/.test(rawMsg)) {
    return {
      severity: 'warning',
      badgeLabel: '模型未就绪',
      title: '助手服务已连通，但本机模型尚未就绪',
      impact: '您仍可查看历史记录、核对原文与编辑底稿；发送新提问可能暂时失败。',
      nextStep: '待本机模型加载完成后，点击重新检测连接即可恢复提问。',
      recommendedAction: 'reconnect',
      actionLabel: '重新检测连接',
      techDetails,
    };
  }

  // 3.5. Vite live dev proxy cannot reach fixed backend (HTTP 502 / 504)
  if (code === 'UPSTREAM_UNREACHABLE') {
    return {
      severity: 'danger',
      badgeLabel: '后端不可达',
      title: '无法连接目标后端服务，未自动切换模拟数据',
      impact: '当前已保持真实联调模式，不会伪造或回退演练回答，您输入的内容已保留。',
      nextStep: '请确认 18106 后端服务处于运行状态，完成后点击「重试连接」。',
      recommendedAction: 'reconnect',
      actionLabel: '重试连接',
      techDetails,
    };
  }

  if (code === 'UPSTREAM_TIMEOUT') {
    return {
      severity: 'warning',
      badgeLabel: '后端超时',
      title: '等待本机后端服务响应超时',
      impact: '当前内容与未发送输入已保留，未切换模拟数据。',
      nextStep: '请先核对服务端状态，再决定是否重新发起操作。',
      recommendedAction: op === 'ask' ? 'check_receipt' : 'refresh',
      actionLabel: op === 'ask' ? '核对收件状态' : '核对最新状态',
      techDetails,
    };
  }

  // 4. Network interruption or request timeout
  if (
    input.isNetworkOrTimeout ||
    status === 0 ||
    code === 'NETWORK_ERROR' ||
    code === 'TIMEOUT'
  ) {
    if (op === 'connect') {
      return {
        severity: 'danger',
        badgeLabel: '服务未连接',
        title: '暂无法连接安全助手服务',
        impact: '当前页面已保留您输入的内容，不会丢失未提交文字。',
        nextStep: '请确认本机或同源安全助手服务已启动且网络正常，然后点击重试连接。',
        recommendedAction: 'reconnect',
        actionLabel: '重试连接',
        techDetails,
      };
    }
    if (op === 'ask') {
      return {
        severity: 'warning',
        badgeLabel: '收件状态未知',
        title: '发送提问时连接中断或响应超时，暂无法确认服务端是否已收到',
        impact: '已锁定当前任务继续发送，并重置本轮敏感授权为仅讨论，未发送文字已保留。',
        nextStep: '请先点击「核对收件状态」确认服务端是否已接收本轮提问，切勿盲目重复授权。',
        recommendedAction: 'check_receipt',
        actionLabel: '核对收件状态',
        techDetails,
      };
    }
    if (op === 'save' || op === 'decide' || op === 'restore') {
      return {
        severity: 'warning',
        badgeLabel: '保存结果待核',
        title: `${OPERATION_LABEL[op]}时网络中断，暂无法确认服务端是否已保存`,
        impact: '您的本地编辑内容仍保留在页面中，不会直接宣称已保存或未保存。',
        nextStep: '请先点击「核对最新状态」确认服务端版本后，再决定是否重新提交。',
        recommendedAction: 'refresh',
        actionLabel: '核对最新状态',
        techDetails,
      };
    }
    if (op === 'download') {
      return {
        severity: 'danger',
        badgeLabel: '下载中断',
        title: '下载 Word 文件时网络连接中断或超时',
        impact: '已生成的 Word 版本仍保留在版本列表中，本次重试不会重新生成新版本。',
        nextStep: '网络恢复后，请直接再次点击对应版本的「下载」按钮。',
        recommendedAction: 'retry_download',
        techDetails,
      };
    }
    return {
      severity: 'danger',
      badgeLabel: '连接中断',
      title: `${OPERATION_LABEL[op]}时连接中断或超时`,
      impact: '当前已填写的输入与未保存修改均保留在本地页面。',
      nextStep: '请先核对服务端最新状态，确认后再决定下一步操作。',
      recommendedAction: 'refresh',
      actionLabel: '核对最新状态',
      techDetails,
    };
  }

  // 5. HTTP 400 — Invalid input / parameter validation
  if (status === 400 || code === 'INVALID_PARAM' || code === 'VALIDATION_ERROR') {
    const specificHint = rawMsg && rawMsg.length <= 80 ? `（${rawMsg}）` : '';
    return {
      severity: 'warning',
      badgeLabel: '输入待调整',
      title: `${OPERATION_LABEL[op]}参数或内容不符合要求${specificHint}`,
      impact: '本次请求未写入服务端，您的原输入内容已保留。',
      nextStep:
        op === 'upload'
          ? '请确认仅选择 TXT、DOCX、PDF 文件，单件不超过 10 MiB、单批不超过 12 件且合计不超过 32 MiB。'
          : '请检查必填项、文本长度或格式后重新提交。',
      recommendedAction: 'dismiss',
      techDetails,
    };
  }

  // 6. HTTP 403 — Permission / read-only boundary
  if (status === 403 || code === 'FORBIDDEN' || code === 'QUERY_READONLY') {
    return {
      severity: 'danger',
      badgeLabel: '权限受限',
      title:
        code === 'QUERY_READONLY'
          ? '当前处于只读查询模式，禁止修改底稿或生成文件'
          : `当前无权执行「${OPERATION_LABEL[op]}」`,
      impact: '服务端已拒绝本次写入或受限访问，原数据未被改动。',
      nextStep:
        code === 'QUERY_READONLY'
          ? '请保持只读咨询，或从对应回答点击「转入隐患核查」后在新核查任务中按需授权操作。'
          : '请确认当前账号权限范围及本轮授权选项，或仅以只读方式继续核对。',
      recommendedAction: 'dismiss',
      techDetails,
    };
  }

  // 7. HTTP 404 — Strictly distinguish service route missing vs resource missing!
  if (status === 404) {
    const isRouteMissing =
      code === 'API_PATH_NOT_FOUND' ||
      /后端接口不存在|Unknown API path|Cannot (?:GET|POST)/i.test(rawMsg);
    if (isRouteMissing) {
      return {
        severity: 'danger',
        badgeLabel: '接口路径异常',
        title: '安全助手接口路径不可用，未能找到对应服务入口',
        impact: '当前无法完成与服务端的请求通信，本地已填写内容仍保留。',
        nextStep: '请确认 SWA-4.1 同源服务已按预期路径挂载并正常运行，然后点击重新检测连接。',
        recommendedAction: 'reconnect',
        actionLabel: '重新检测连接',
        techDetails,
      };
    }
    if (op === 'download' || code === 'EXPORT_NOT_FOUND') {
      return {
        severity: 'danger',
        badgeLabel: '文件不存在',
        title: '未能找到该版本的 Word 文件，下载失败',
        impact: '不会自动为您重新生成 Word，当前底稿内容不受影响。',
        nextStep: '请先刷新核对当前可下载版本；确需重新产出时，请手动点击「手动生成 Word 版本」。',
        recommendedAction: 'refresh',
        actionLabel: '刷新版本列表',
        techDetails,
      };
    }
    return {
      severity: 'danger',
      badgeLabel: '对象不存在',
      title: '目标任务或资料在服务端已不存在或已移除',
      impact: '当前操作未能执行，原有本地草稿内容尚未丢弃。',
      nextStep: '请刷新任务列表核对最新记录，再选择有效任务继续处理。',
      recommendedAction: 'refresh',
      actionLabel: '刷新最新状态',
      techDetails,
    };
  }

  // 8. HTTP 409 — Strictly distinguish version conflict (`rev`) vs task busy!
  if (status === 409) {
    const isBusy =
      code === 'TASK_BUSY' || /任务正忙|正在处理|busy/i.test(rawMsg);
    if (isBusy) {
      return {
        severity: 'warning',
        badgeLabel: '任务正忙',
        title: '当前任务仍在处理上一条请求，暂无法同时受理新操作',
        impact: '本次新请求未提交，您的输入与本地修改均已保留。',
        nextStep: '请等待当前处理完成、点击「核对最新状态」，或先停止正在运行的处理后再操作。',
        recommendedAction: 'refresh',
        actionLabel: '核对最新状态',
        techDetails,
      };
    }
    const revNote =
      typeof input.currentRev === 'number' && input.currentRev > 0
        ? `（本地原基于修订版 rev ${input.currentRev}）`
        : '';
    return {
      severity: 'warning',
      badgeLabel: '版本冲突',
      title: `当前任务在服务端已有更新版本${revNote}，为防覆盖已拦截提交`,
      impact: '您的本地编辑与未发送输入已完整保留，不会自动覆盖或丢弃。',
      nextStep: '请点击「刷新最新状态」核对服务端当前内容，确认无误后再决定保存或重发。',
      recommendedAction: 'refresh',
      actionLabel: '刷新核对最新版本',
      techDetails,
    };
  }

  // 9. HTTP 413 — Payload / File size limit
  if (status === 413 || code === 'PAYLOAD_TOO_LARGE') {
    return {
      severity: 'warning',
      badgeLabel: '文件超限',
      title: '上传文件体积超出服务端允许上限',
      impact: '超出限制的批次未写入本任务，已有资料不受影响。',
      nextStep: '请拆分或压缩文件（单件 ≤ 10 MiB，单批 ≤ 32 MiB）后分批重新上传。',
      recommendedAction: 'dismiss',
      techDetails,
    };
  }

  // 10. HTTP 429 — Rate limited
  if (status === 429 || code === 'RATE_LIMITED') {
    return {
      severity: 'warning',
      badgeLabel: '请求过频',
      title: '当前操作频率较高，服务端暂时限流',
      impact: '本次请求未生效，您的输入与底稿内容已保留。',
      nextStep: '请稍候片刻后再试，无需反复连续点击。',
      recommendedAction: 'dismiss',
      techDetails,
    };
  }

  // 11. HTTP 5xx — Server / Model / Storage temporary failure
  if (status >= 500 && status <= 599) {
    if (op === 'download') {
      return {
        severity: 'danger',
        badgeLabel: '下载失败',
        title: '下载 Word 文件时服务端暂时不可用',
        impact: '已生成的 Word 版本仍然有效，系统不会自动重新生成新版本。',
        nextStep: '请稍后再次点击对应版本的「下载」按钮重试。',
        recommendedAction: 'retry_download',
        techDetails,
      };
    }
    if (op === 'export') {
      return {
        severity: 'danger',
        badgeLabel: '生成失败',
        title: '生成 Word 版本失败，服务端暂时不可用',
        impact: '当前底稿已保存内容与未保存编辑均未丢失。',
        nextStep: '请核对是否存在失效引用后，稍后重新点击「手动生成 Word 版本」。',
        recommendedAction: 'refresh',
        actionLabel: '核对最新状态',
        techDetails,
      };
    }
    if (op === 'save') {
      return {
        severity: 'danger',
        badgeLabel: '保存失败',
        title: '保存底稿时服务端暂时不可用',
        impact: '您的本地修改已保留在输入框中，未丢失。',
        nextStep: '请先刷新核对服务端是否已更新，确认后再重新保存。',
        recommendedAction: 'refresh',
        actionLabel: '核对最新状态',
        techDetails,
      };
    }
    if (op === 'switch') {
      return {
        severity: 'danger',
        badgeLabel: '切换失败',
        title: '读取目标任务失败，已自动保持在原任务页面',
        impact: '原任务的编辑状态与输入均已安全保留，未发生串单。',
        nextStep: '请稍后重试切换，或先刷新当前任务状态。',
        recommendedAction: 'refresh',
        actionLabel: '核对最新状态',
        techDetails,
      };
    }
    return {
      severity: 'danger',
      badgeLabel: '服务暂不可用',
      title: `${OPERATION_LABEL[op]}失败，相关服务暂时不可用`,
      impact: '您当前输入与已打开的工作内容已保留。',
      nextStep: '请稍后核对最新状态或重试当前操作。',
      recommendedAction: 'refresh',
      actionLabel: '核对最新状态',
      techDetails,
    };
  }

  // 12. Fallback for unknown errors (never blank, never technical stack dump)
  return {
    severity: 'danger',
    badgeLabel: '操作未完成',
    title: `${OPERATION_LABEL[op]}未能完成`,
    impact: '当前页面中的输入与底稿内容已保留。',
    nextStep: '请先核对服务端最新状态后再决定下一步操作。',
    recommendedAction: 'refresh',
    actionLabel: '核对最新状态',
    techDetails,
  };
}
