import type { IndustryKey } from '../types';
import type { GeneratedArtifactRecord } from '../types/proDomain';
import type { RuntimeSettings } from './domainRepository';
import { FICTIONAL_ENTERPRISES, INDUSTRIES } from '../data/mockData';
import { searchKnowledge } from './knowledgeApi';

/**
 * Application-layer Agent & Task Protocol (Section 6.4).
 * - Decouples UI from QwenPaw runtime specifics via a clean SSE adapter.
 * - Strict runtime mode separation:
 *   * 'live': calls POST {qwenPawBaseUrl}/api/console/chat with X-Agent-Id & stream=true;
 *             surfaces genuine HTTP/network/parse errors without silently falling back to demo success.
 *   * 'demo': runs an explicit local simulated task lifecycle for UI validation & demonstrations,
 *             producing real versioned local CSV/MD deliverables while preserving prior turn artifacts.
 */

export type TaskState =
  | 'queued'
  | 'running'
  | 'needs_input'
  | 'partial'
  | 'completed'
  | 'failed'
  | 'cancel_requested'
  | 'cancelled';

export interface TaskEnvelope {
  sessionId: string;
  taskId: string;
  runId: string;
  enterpriseId?: string;
  enterpriseName?: string;
  industry: IndustryKey;
  specialtyName?: string;
  caseId?: string;
  itemId?: string;
  contextVersion: string;
  userRequest: string;
  inputRefs: string[];
  createdAt: string;
}

export type ProposedBusinessChange =
  | {
      changeType: 'create_draft_candidate';
      title: string;
      rationale: string;
      citationRef?: string;
      missingConditions: string[];
    }
  | {
      changeType: 'attach_artifact_to_case';
      artifactId: string;
      targetCaseId?: string;
      note: string;
    }
  | {
      changeType: 'flag_condition_recheck';
      sceneId: string;
      reason: string;
    };

export interface ResultEnvelope {
  taskId: string;
  runId: string;
  resultId: string;
  schemaVersion: string;
  kind: 'answer' | 'table' | 'file' | 'analysis' | 'checklist' | 'enterprise_finding';
  summaryText: string;
  sourceRefs: { snapshot: string; ref: string; code: string; title: string; versionLabel: string }[];
  artifactIds: string[];
  tablePreview?: { headers: string[]; rows: string[][] };
  assumptions: string[];
  missingConditions: string[];
  followUpQuestions: string[];
  proposedBusinessChanges: ProposedBusinessChange[];
}

export interface AgentProgressStep {
  id: string;
  callId?: string;
  label: string;
  status: 'running' | 'done' | 'error';
  detail?: string;
  time: string;
  isTechnicalLog?: boolean;
}

export interface AgentTaskRun {
  envelope: TaskEnvelope;
  runtimeMode: 'demo' | 'live';
  state: TaskState;
  progressSteps: AgentProgressStep[];
  streamedText: string;
  result?: ResultEnvelope;
  generatedArtifacts: GeneratedArtifactRecord[];
  errorMessage?: string;
  cancelNote?: string;
}

export interface RunAgentTaskCallbacks {
  onUpdate: (run: AgentTaskRun) => void;
  signal?: AbortSignal;
}

function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

/**
 * Executes a task via QwenPaw SSE ('live' mode) or explicit local simulator ('demo' mode).
 * NOTE: Disconnecting an SSE stream sets state to 'cancel_requested' (NOT pretending the server confirmed cancellation).
 */
export async function executeAgentTask(
  envelope: TaskEnvelope,
  settings: RuntimeSettings,
  callbacks: RunAgentTaskCallbacks,
  previousArtifactCount: number,
): Promise<AgentTaskRun> {
  let current: AgentTaskRun = {
    envelope,
    runtimeMode: settings.mode,
    state: 'queued',
    progressSteps: [
      {
        id: `stp-init-${Date.now()}`,
        label:
          settings.mode === 'live'
            ? `已向 QwenPaw（${settings.qwenPawBaseUrl}）提交任务`
            : '本地演示执行器已受理任务（非真实远端模型）',
        status: 'running',
        time: nowTimeStr(),
      },
    ],
    streamedText: '',
    generatedArtifacts: [],
  };
  callbacks.onUpdate(current);

  if (settings.mode === 'live') {
    return executeLiveQwenPawTask(current, settings, callbacks);
  }
  return executeSimulatedDemoTask(current, settings, callbacks, previousArtifactCount);
}

async function executeLiveQwenPawTask(
  initial: AgentTaskRun,
  settings: RuntimeSettings,
  callbacks: RunAgentTaskCallbacks,
): Promise<AgentTaskRun> {
  let run = { ...initial, state: 'running' as TaskState };
  callbacks.onUpdate(run);

  const base = settings.qwenPawBaseUrl.trim().replace(/\/$/, '');
  if (!base) {
    run = {
      ...run,
      state: 'failed',
      errorMessage: '未配置 QwenPaw 服务地址，请前往「运行设置」填写或切回演示模式。',
      progressSteps: [
        ...run.progressSteps.map((s) => ({ ...s, status: 'error' as const })),
      ],
    };
    callbacks.onUpdate(run);
    return run;
  }

  const endpoint = `${base}/api/console/chat`;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Agent-Id': settings.qwenPawAgentId || 'anxun-safety-agent',
      },
      body: JSON.stringify({
        session_id: run.envelope.sessionId,
        task_id: run.envelope.taskId,
        run_id: run.envelope.runId,
        stream: true,
        message: run.envelope.userRequest,
        context: {
          enterpriseId: run.envelope.enterpriseId,
          industry: run.envelope.industry,
          specialtyName: run.envelope.specialtyName,
          caseId: run.envelope.caseId,
          itemId: run.envelope.itemId,
          contextVersion: run.envelope.contextVersion,
          inputRefs: run.envelope.inputRefs,
        },
      }),
      signal: callbacks.signal,
    });

    if (!res.ok) {
      run = {
        ...run,
        state: 'failed',
        errorMessage: `QwenPaw 接口返回 HTTP ${res.status}（${endpoint}）。当前处于真实服务模式，未静默回落为本地演示结果。`,
        progressSteps: [
          ...run.progressSteps.map((s) => ({ ...s, status: 'error' as const })),
        ],
      };
      callbacks.onUpdate(run);
      return run;
    }

    const contentType = res.headers.get('content-type') || '';
    const seenCallIds = new Set<string>();

    if (contentType.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr || payloadStr === '[DONE]') continue;

          try {
            const evt = JSON.parse(payloadStr) as {
              type?: string;
              call_id?: string;
              tool_name?: string;
              delta?: string;
              content?: string;
              message?: string;
              error?: string;
            };
            if (evt.call_id && !seenCallIds.has(evt.call_id)) {
              seenCallIds.add(evt.call_id);
              run = {
                ...run,
                progressSteps: [
                  ...run.progressSteps,
                  {
                    id: `call-${evt.call_id}`,
                    callId: evt.call_id,
                    label: `工具调用：${evt.tool_name || evt.type || '执行中'}`,
                    detail: evt.message,
                    status: 'running',
                    time: nowTimeStr(),
                    isTechnicalLog: true,
                  },
                ],
              };
            }
            const chunk = evt.delta || evt.content || '';
            if (chunk) {
              run = { ...run, streamedText: run.streamedText + chunk };
            }
            if (evt.error) {
              run = { ...run, errorMessage: evt.error };
            }
            callbacks.onUpdate(run);
          } catch {
            // Non-JSON SSE text delta
            run = { ...run, streamedText: run.streamedText + payloadStr };
            callbacks.onUpdate(run);
          }
        }
      }
    } else {
      const text = await res.text();
      run = { ...run, streamedText: text };
    }

    run = {
      ...run,
      state: run.errorMessage ? 'partial' : 'completed',
      progressSteps: run.progressSteps.map((s) => ({ ...s, status: 'done' as const })),
      result: {
        taskId: run.envelope.taskId,
        runId: run.envelope.runId,
        resultId: `RES-${Date.now()}`,
        schemaVersion: '1.0',
        kind: 'answer',
        summaryText: run.streamedText || '服务端已返回空文本响应，请检查 QwenPaw 日志。',
        sourceRefs: [],
        artifactIds: [],
        assumptions: ['真实接口返回的原始文本已直接呈现；涉及专业结论与业务登记仍须人工确认。'],
        missingConditions: [],
        followUpQuestions: [],
        proposedBusinessChanges: [],
      },
    };
    callbacks.onUpdate(run);
    return run;
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    run = {
      ...run,
      state: isAbort ? 'cancel_requested' : 'failed',
      cancelNote: isAbort
        ? '前端已断开本地 SSE 监听（已发起取消请求），当前接口尚未确认服务端任务是否已终止。'
        : undefined,
      errorMessage: isAbort
        ? undefined
        : `无法连接 QwenPaw 服务（${endpoint}）：${err instanceof Error ? err.message : '网络中断'}。已按真实失败状态保留，未回落演示模式。`,
      progressSteps: run.progressSteps.map((s) => ({
        ...s,
        status: isAbort ? 'done' : 'error',
      })),
    };
    callbacks.onUpdate(run);
    return run;
  }
}

async function executeSimulatedDemoTask(
  initial: AgentTaskRun,
  settings: RuntimeSettings,
  callbacks: RunAgentTaskCallbacks,
  previousArtifactCount: number,
): Promise<AgentTaskRun> {
  const sleep = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(resolve, ms);
      callbacks.signal?.addEventListener(
        'abort',
        () => {
          window.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        { once: true },
      );
    });

  let run: AgentTaskRun = { ...initial, state: 'running' };
  const ent = run.envelope.enterpriseId
    ? FICTIONAL_ENTERPRISES.find((e) => e.id === run.envelope.enterpriseId) || null
    : null;
  const indLabel =
    INDUSTRIES.find((i) => i.key === run.envelope.industry)?.label || run.envelope.industry;
  const reqText = run.envelope.userRequest;

  try {
    await sleep(160);
    run = {
      ...run,
      progressSteps: [
        { ...run.progressSteps[0], status: 'done' },
        {
          id: `stp-read-${Date.now()}`,
          callId: `call-read-${Date.now()}`,
          label: `正在检索资料范围（${indLabel}${ent ? ` · ${ent.name}` : ' · 通用法规'}）`,
          detail: `上下文版本 ${run.envelope.contextVersion}，已锁定提交时企业范围`,
          status: 'running',
          time: nowTimeStr(),
        },
      ],
    };
    callbacks.onUpdate(run);

    const searchRes = await searchKnowledge(
      { query: reqText, limit: 4 },
      { mode: settings.mode, apiBase: settings.knowledgeApiBase },
    );

    await sleep(180);
    const wantsFile =
      /excel|csv|表格|清单|报告|word|导出|生成|分组/i.test(reqText);
    const groupBySpecialty = /按专业|分组|分类/i.test(reqText);

    run = {
      ...run,
      progressSteps: [
        ...run.progressSteps.map((s) => ({ ...s, status: 'done' as const })),
        {
          id: `stp-synth-${Date.now()}`,
          callId: `call-synth-${Date.now()}`,
          label: wantsFile
            ? '正在整理结构化表格与可下载文件产物（保留前序产物不覆盖）'
            : '正在比对条文适用边界并梳理待补充条件',
          status: 'running',
          time: nowTimeStr(),
        },
      ],
    };
    callbacks.onUpdate(run);

    await sleep(180);

    const matchedRefs = searchRes.candidates.slice(0, 3).map((c) => ({
      snapshot: searchRes.snapshot,
      ref: c.ref,
      code: c.code,
      title: c.title,
      versionLabel: c.versionLabel,
    }));

    // Build table preview
    const headers = groupBySpecialty
      ? ['专业分组', '核心核查要点', '对应依据编号', '当前资料状态']
      : ['事项/主题', '适用对象与边界', '对应依据', '待核实条件'];
    const rows =
      matchedRefs.length > 0
        ? matchedRefs.map((r, idx) =>
            groupBySpecialty
              ? [
                  run.envelope.specialtyName || (idx === 0 ? indLabel : '通用安全管理'),
                  r.title,
                  r.code,
                  ent ? `已关联企业档案 ${ent.archiveCode}` : '仅按通用条文梳理',
                ]
              : [
                  r.title,
                  `${indLabel}${ent ? ` · ${ent.name}` : ''}`,
                  `${r.code}（${r.versionLabel}）`,
                  '需结合现场实测记录与原始凭证复核',
                ],
          )
        : [
            [
              reqText.slice(0, 32),
              `${indLabel}（待补充具体对象）`,
              '当前演示库未命中专属条文',
              '请补充工艺/设备参数或接入正式知识库原文',
            ],
          ];

    const generatedArtifacts: GeneratedArtifactRecord[] = [];
    if (wantsFile) {
      const versionNum = previousArtifactCount + 1;
      const csvContent = [headers, ...rows]
        .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const fileLabel = groupBySpecialty ? '按专业分组核查表' : '安全核查与依据整理表';
      generatedArtifacts.push({
        id: `ART-TASK-${Date.now()}-${versionNum}`,
        fileName: `${ent ? ent.name : indLabel}_${fileLabel}_v${versionNum}.csv`,
        format: 'csv',
        mimeType: 'text/csv',
        content: csvContent,
        taskId: run.envelope.taskId,
        enterpriseId: run.envelope.enterpriseId,
        caseId: run.envelope.caseId,
        createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
        createdBy: '任务执行器（本地演示）',
        version: versionNum,
        availabilityStatus: 'ready_local',
        verificationState: {
          systemReadable: true,
          modelChecked: true,
          humanConfirmed: false,
        },
        sourceSummary: `任务 ${run.envelope.taskId} 生成（${groupBySpecialty ? '按专业分组新版本，已保留历史文件' : '标准整理表'}）`,
      });
    }

    const summaryText = matchedRefs.length
      ? `已完成本轮整理（演示任务 ${run.envelope.taskId}）：基于「${indLabel}」${ent ? `及企业档案「${ent.name}」` : ''}匹配 ${matchedRefs.length} 条可回看原文的依据${
          generatedArtifacts.length > 0
            ? `，并已生成可下载文件《${generatedArtifacts[0].fileName}》（历史产物已保留）`
            : ''
        }。注意：本轮任务执行完成不等于隐患成立，转入正式登记须由人工显式确认。`
      : `已完成本轮检索（演示任务 ${run.envelope.taskId}）：在当前本地演示库中未命中完全匹配的专属法规条文，已保留上下文与待核清项，未编造条款。`;

    const followUpQuestions = ent
      ? ['是否需针对当前对象的实测数据或变更工况补充核查，或导出为新的专业分组表格？']
      : ['如需结合企业内部制度与历史台账核对，可在上方勾选目标企业后继续追问。'];

    run = {
      ...run,
      state: 'completed',
      streamedText: summaryText,
      generatedArtifacts,
      progressSteps: [
        ...run.progressSteps.map((s) => ({ ...s, status: 'done' as const })),
        {
          id: `stp-done-${Date.now()}`,
          label:
            generatedArtifacts.length > 0
              ? `任务完成 · 已校验产物可读（${generatedArtifacts[0].fileName}）`
              : '任务完成 · 引用与待补条件已整理',
          status: 'done',
          time: nowTimeStr(),
        },
      ],
      result: {
        taskId: run.envelope.taskId,
        runId: run.envelope.runId,
        resultId: `RES-${Date.now()}`,
        schemaVersion: '1.0',
        kind: generatedArtifacts.length > 0 ? 'file' : 'table',
        summaryText,
        sourceRefs: matchedRefs,
        artifactIds: generatedArtifacts.map((a) => a.id),
        tablePreview: { headers, rows },
        assumptions: [
          '当前在本地演示模式下执行，展示连续任务、补问、版本保留与产物校验流程；切换至「真实服务模式」后将直连配置的 QwenPaw 端点。',
        ],
        missingConditions: [
          ...(ent?.hasConflictDemo
            ? [`企业档案提示材料矛盾：${ent.conflictDescription}`]
            : []),
          '尚缺现场实拍证据或原始检测/运行凭证，暂不自动定性隐患。',
        ],
        followUpQuestions,
        proposedBusinessChanges: matchedRefs[0]
          ? [
              {
                changeType: 'create_draft_candidate',
                title: `围绕「${reqText.slice(0, 26)}」形成待核检查线索`,
                rationale: `依据 ${matchedRefs[0].code}，需现场补充核实条件后确认`,
                citationRef: matchedRefs[0].ref,
                missingConditions: ['待现场核实实测数据与原始凭证'],
              },
            ]
          : [],
      },
    };
    callbacks.onUpdate(run);
    return run;
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    run = {
      ...run,
      state: isAbort ? 'cancel_requested' : 'failed',
      cancelNote: isAbort ? '已发出取消请求并停止当前演示执行。' : undefined,
      errorMessage: isAbort ? undefined : String(err),
      progressSteps: run.progressSteps.map((s) => ({ ...s, status: 'error' as const })),
    };
    callbacks.onUpdate(run);
    return run;
  }
}
