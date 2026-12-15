import type { IndustryKey } from '../types';
import type { GeneratedArtifactRecord } from '../types/proDomain';
import type { RuntimeSettings } from './domainRepository.ts';
import { FICTIONAL_ENTERPRISES, INDUSTRIES } from '../data/mockData.ts';
import { searchKnowledge } from './knowledgeApi.ts';
import { isHypotheticalPrompt } from './mockDomainService.ts';

/**
 * Application-layer Agent & Task Protocol (Section 6.4 + P1-09 + P1-10).
 * - P1-09 FIX: Locks full task context (enterpriseId, caseId, itemId, sceneId, contextVersion, inputRefs, parentTaskId)
 *   so switching to another enterprise/scene never contaminates a follow-up!
 * - P1-10 FIX: In 'live' mode, an empty SSE stream (only [DONE]) MUST mark state='failed' (NEVER 'completed'!);
 *   parses structured citations/artifacts/proposed_changes; only reports file generated when a verified download_url exists.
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
  parentTaskId?: string;
  enterpriseId?: string;
  enterpriseName?: string;
  industry: IndustryKey;
  specialtyName?: string;
  sceneId?: string;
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
      citationCode?: string;
      citationTitle?: string;
      citationSnapshot?: string;
      citationVersionLabel?: string;
      missingConditions: string[];
      zoneId?: string;
      isHypothetical?: boolean;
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
  outcomeCategory:
    | 'answered'
    | 'file_generated'
    | 'needs_material'
    | 'needs_verification'
    | 'failed';
  isHypotheticalAnalysis?: boolean;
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
  fetchImpl?: typeof fetch;
  skipDelay?: boolean;
}

function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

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
    return executeLiveQwenPawTask(current, settings, callbacks, previousArtifactCount);
  }
  return executeSimulatedDemoTask(current, settings, callbacks, previousArtifactCount);
}

async function executeLiveQwenPawTask(
  initial: AgentTaskRun,
  settings: RuntimeSettings,
  callbacks: RunAgentTaskCallbacks,
  previousArtifactCount: number,
): Promise<AgentTaskRun> {
  let run = { ...initial, state: 'running' as TaskState };
  callbacks.onUpdate(run);

  const base = settings.qwenPawBaseUrl.trim().replace(/\/$/, '');
  const fetchFn = callbacks.fetchImpl ?? globalThis.fetch;

  if (!base) {
    run = {
      ...run,
      state: 'failed',
      errorMessage: '未配置 QwenPaw 服务地址，请前往「运行设置」填写或切回演示模式。',
      progressSteps: run.progressSteps.map((s) => ({ ...s, status: 'error' as const })),
    };
    callbacks.onUpdate(run);
    return run;
  }

  const endpoint = `${base}/api/console/chat`;
  const requestedFile = /excel|csv|表格|清单|报告|word|导出|生成|分组/i.test(
    run.envelope.userRequest,
  );

  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Agent-Id': settings.qwenPawAgentId || 'anxun-safety-agent',
      },
      body: JSON.stringify({
        session_id: run.envelope.sessionId,
        task_id: run.envelope.taskId,
        run_id: run.envelope.runId,
        parent_task_id: run.envelope.parentTaskId,
        stream: true,
        message: run.envelope.userRequest,
        context: {
          enterpriseId: run.envelope.enterpriseId,
          industry: run.envelope.industry,
          specialtyName: run.envelope.specialtyName,
          sceneId: run.envelope.sceneId,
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
        progressSteps: run.progressSteps.map((s) => ({ ...s, status: 'error' as const })),
      };
      callbacks.onUpdate(run);
      return run;
    }

    const contentType = res.headers.get('content-type') || '';
    const seenCallIds = new Set<string>();
    const parsedCitations: ResultEnvelope['sourceRefs'] = [];
    const parsedArtifacts: GeneratedArtifactRecord[] = [];
    const parsedChanges: ProposedBusinessChange[] = [];
    const parsedMissing: string[] = [];

    const consumeStructuredEvent = (evt: Record<string, unknown>) => {
      if (typeof evt.call_id === 'string' && !seenCallIds.has(evt.call_id)) {
        seenCallIds.add(evt.call_id);
        run = {
          ...run,
          progressSteps: [
            ...run.progressSteps,
            {
              id: `call-${evt.call_id}`,
              callId: evt.call_id,
              label: `工具调用：${String(evt.tool_name || evt.type || '执行中')}`,
              detail: typeof evt.message === 'string' ? evt.message : undefined,
              status: 'running',
              time: nowTimeStr(),
              isTechnicalLog: true,
            },
          ],
        };
      }
      const chunk =
        (typeof evt.delta === 'string' ? evt.delta : '') ||
        (typeof evt.content === 'string' ? evt.content : '');
      if (chunk) {
        run = { ...run, streamedText: run.streamedText + chunk };
      }
      if (Array.isArray(evt.citations)) {
        for (const c of evt.citations) {
          if (c && typeof c === 'object' && 'ref' in c && 'title' in c) {
            const cit = c as Record<string, unknown>;
            parsedCitations.push({
              snapshot: String(cit.snapshot || ''),
              ref: String(cit.ref),
              code: String(cit.code || cit.ref),
              title: String(cit.title),
              versionLabel: String(cit.versionLabel || cit.version_label || '服务端返回'),
            });
          }
        }
      }
      if (Array.isArray(evt.artifacts)) {
        for (const rawArt of evt.artifacts) {
          if (rawArt && typeof rawArt === 'object') {
            const a = rawArt as Record<string, unknown>;
            const dlUrl = typeof a.download_url === 'string' ? a.download_url.trim() : '';
            const fileName = typeof a.file_name === 'string' ? a.file_name : '未命名产物';
            // P1-10: ONLY mark ready_remote when a real accessible download_url is confirmed by server!
            if (dlUrl) {
              parsedArtifacts.push({
                id: String(a.artifact_id || `ART-LIVE-${Date.now()}-${parsedArtifacts.length + 1}`),
                dataOrigin: 'live',
                fileName,
                format: (String(a.format || 'csv') as GeneratedArtifactRecord['format']),
                mimeType: String(a.mime_type || 'application/octet-stream'),
                content: '',
                downloadUrl: dlUrl,
                taskId: run.envelope.taskId,
                enterpriseId: run.envelope.enterpriseId,
                caseId: run.envelope.caseId,
                createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
                createdBy: `QwenPaw（${settings.qwenPawAgentId}）`,
                version: previousArtifactCount + parsedArtifacts.length + 1,
                availabilityStatus: 'ready_remote',
                verificationState: {
                  systemReadable: true,
                  modelChecked: Boolean(a.model_checked),
                  humanConfirmed: false,
                },
                sourceSummary: `服务端任务 ${run.envelope.taskId} 返回文件（需人工核对内容）`,
              });
            } else {
              parsedMissing.push(`文件「${fileName}」未返回可访问下载入口（本地磁盘路径不构成交付证据）`);
            }
          }
        }
      }
      if (Array.isArray(evt.proposed_changes)) {
        for (const rawChg of evt.proposed_changes) {
          if (rawChg && typeof rawChg === 'object' && 'title' in rawChg) {
            const chg = rawChg as Record<string, unknown>;
            parsedChanges.push({
              changeType: 'create_draft_candidate',
              title: String(chg.title),
              rationale: String(chg.rationale || ''),
              citationRef: typeof chg.citation_ref === 'string' ? chg.citation_ref : undefined,
              missingConditions: Array.isArray(chg.missing_conditions)
                ? chg.missing_conditions.map(String)
                : ['待现场核实补充证据'],
            });
          }
        }
      }
      if (typeof evt.error === 'string' && evt.error) {
        run = { ...run, errorMessage: evt.error };
      }
    };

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
            const evt = JSON.parse(payloadStr) as Record<string, unknown>;
            consumeStructuredEvent(evt);
            callbacks.onUpdate(run);
          } catch {
            run = { ...run, streamedText: run.streamedText + payloadStr };
            callbacks.onUpdate(run);
          }
        }
      }
    } else {
      const text = (await res.text()).trim();
      if (text) {
        try {
          const parsed = JSON.parse(text) as Record<string, unknown>;
          consumeStructuredEvent(parsed);
        } catch {
          run = { ...run, streamedText: text };
        }
      }
    }

    const hasMeaningfulOutput =
      run.streamedText.trim().length > 0 ||
      parsedArtifacts.length > 0 ||
      parsedCitations.length > 0;

    // P1-10 FIX: Empty stream (e.g. only [DONE]) MUST NEVER show as 'completed'!
    if (!hasMeaningfulOutput) {
      run = {
        ...run,
        state: 'failed',
        errorMessage:
          run.errorMessage ||
          '真实服务返回空流（仅收到结束标记，未产生有效回答或可访问文件），请检查执行器日志后点击重试。',
        progressSteps: run.progressSteps.map((s) => ({ ...s, status: 'error' as const })),
      };
      callbacks.onUpdate(run);
      return run;
    }

    if (requestedFile && parsedArtifacts.length === 0) {
      parsedMissing.push('本轮请求包含表格/文件导出，但服务端未返回可验证的下载文件，未标示“已生成文件”。');
    }

    const outcomeCategory: ResultEnvelope['outcomeCategory'] =
      parsedArtifacts.length > 0
        ? 'file_generated'
        : parsedMissing.length > 0
          ? 'needs_material'
          : run.errorMessage
            ? 'failed'
            : 'answered';

    run = {
      ...run,
      state: run.errorMessage || (requestedFile && parsedArtifacts.length === 0) ? 'partial' : 'completed',
      generatedArtifacts: parsedArtifacts,
      progressSteps: run.progressSteps.map((s) => ({ ...s, status: 'done' as const })),
      result: {
        taskId: run.envelope.taskId,
        runId: run.envelope.runId,
        resultId: `RES-${Date.now()}`,
        schemaVersion: '1.0',
        kind: parsedArtifacts.length > 0 ? 'file' : 'answer',
        outcomeCategory,
        summaryText: run.streamedText,
        sourceRefs: parsedCitations,
        artifactIds: parsedArtifacts.map((a) => a.id),
        assumptions: ['真实接口返回结果需结合现场证据由专业人员确认后方可写入正式台账。'],
        missingConditions: parsedMissing,
        followUpQuestions: [],
        proposedBusinessChanges: parsedChanges,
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
    callbacks.skipDelay
      ? Promise.resolve()
      : new Promise<void>((resolve, reject) => {
          const timer = globalThis.setTimeout(resolve, ms);
          callbacks.signal?.addEventListener(
            'abort',
            () => {
              globalThis.clearTimeout(timer);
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
  const isHypothetical = isHypotheticalPrompt(reqText);

  try {
    await sleep(140);
    run = {
      ...run,
      progressSteps: [
        { ...run.progressSteps[0], status: 'done' },
        {
          id: `stp-read-${Date.now()}`,
          callId: `call-read-${Date.now()}`,
          label: `锁定任务上下文：${ent ? ent.name : '未绑定企业'} · ${indLabel}${
            run.envelope.caseId ? ` · 单号 ${run.envelope.caseId}` : ''
          } · 工况 ${run.envelope.contextVersion}`,
          detail:
            run.envelope.inputRefs.length > 0
              ? `继承引用：${run.envelope.inputRefs.join('、')}`
              : '未跨企业或跨任务自动混用上下文',
          status: 'running',
          time: nowTimeStr(),
        },
      ],
    };
    callbacks.onUpdate(run);

    const searchRes = await searchKnowledge(
      { query: reqText, limit: 4 },
      { mode: settings.mode, apiBase: settings.knowledgeApiBase, fetchImpl: callbacks.fetchImpl },
    );

    await sleep(160);
    const wantsFile =
      !isHypothetical && /excel|csv|表格|清单|报告|word|导出|生成|分组/i.test(reqText);
    const groupBySpecialty = /按专业|分组|分类/i.test(reqText);

    run = {
      ...run,
      progressSteps: [
        ...run.progressSteps.map((s) => ({ ...s, status: 'done' as const })),
        {
          id: `stp-synth-${Date.now()}`,
          callId: `call-synth-${Date.now()}`,
          label: isHypothetical
            ? '正在进行假设情景推演（仅更新分析区，不改动现场事实记录）'
            : wantsFile
              ? '正在整理结构化表格与可下载文件产物（保留前序产物不覆盖）'
              : '正在比对条文适用边界并梳理待补充条件',
          status: 'running',
          time: nowTimeStr(),
        },
      ],
    };
    callbacks.onUpdate(run);

    await sleep(160);

    const matchedRefs = searchRes.candidates.slice(0, 3).map((c) => ({
      snapshot: searchRes.snapshot,
      ref: c.ref,
      code: c.code,
      title: c.title,
      versionLabel: c.versionLabel,
    }));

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
        dataOrigin: 'demo',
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
        sourceSummary: `任务 ${run.envelope.taskId}（${ent ? ent.name : indLabel} · 工况 ${run.envelope.contextVersion}）生成`,
      });
    }

    const summaryText = isHypothetical
      ? `【假设情景推演 · 仅分析不改现场事实】围绕「${reqText}」：若该假设条件成立，对应工位积尘与共用除尘风管共因关联强度会显著下降，需改按其余工位局部清扫执行情况或单独支管堵塞排查；当前已登记的现场事实与分项数量保持不变。`
      : matchedRefs.length
        ? `已完成本轮整理（演示任务 ${run.envelope.taskId}）：锁定「${ent ? ent.name : indLabel}」${
            run.envelope.caseId ? `（单号 ${run.envelope.caseId}）` : ''
          }工况 ${run.envelope.contextVersion}，匹配 ${matchedRefs.length} 条可回看原文的依据${
            generatedArtifacts.length > 0
              ? `，并已生成可下载文件《${generatedArtifacts[0].fileName}》（历史产物已保留）`
              : ''
          }。本轮执行完成不等于隐患成立，写入草稿须人工确认。`
        : `已完成本轮检索（演示任务 ${run.envelope.taskId}）：在当前本地演示库中未命中完全匹配的专属条文，已保留上下文与待核清项，未编造条款。`;

    // P0-03 FIX: Never emit a draft candidate that turns a hypothetical question into a confirmed fact; attach full citation & missing conditions!
    const proposedBusinessChanges: ProposedBusinessChange[] = isHypothetical
      ? []
      : matchedRefs[0]
        ? [
            {
              changeType: 'create_draft_candidate',
              title: /D-02|除尘|积尘/i.test(reqText)
                ? 'D-02 集中除尘支管风速与压差核查项（待核实共因）'
                : `围绕「${reqText.slice(0, 26)}」形成待核检查线索`,
              rationale: `依据 ${matchedRefs[0].code}，需现场补充核实条件后确认`,
              citationRef: matchedRefs[0].ref,
              citationCode: matchedRefs[0].code,
              citationTitle: matchedRefs[0].title,
              citationSnapshot: matchedRefs[0].snapshot,
              citationVersionLabel: matchedRefs[0].versionLabel,
              missingConditions: ['待现场实测数据（如风速/压差）与原始检测凭证核实'],
            },
          ]
        : [];

    run = {
      ...run,
      state: 'completed',
      streamedText: summaryText,
      generatedArtifacts,
      progressSteps: [
        ...run.progressSteps.map((s) => ({ ...s, status: 'done' as const })),
        {
          id: `stp-done-${Date.now()}`,
          label: isHypothetical
            ? '假设推演完成 · 现场事实与分项数未变更'
            : generatedArtifacts.length > 0
              ? `任务完成 · 已校验产物可读（${generatedArtifacts[0].fileName}）`
              : '任务完成 · 依据与待补条件已整理',
          status: 'done',
          time: nowTimeStr(),
        },
      ],
      result: {
        taskId: run.envelope.taskId,
        runId: run.envelope.runId,
        resultId: `RES-${Date.now()}`,
        schemaVersion: '1.0',
        kind: generatedArtifacts.length > 0 ? 'file' : isHypothetical ? 'analysis' : 'table',
        outcomeCategory:
          generatedArtifacts.length > 0
            ? 'file_generated'
            : isHypothetical
              ? 'answered'
              : 'needs_verification',
        isHypotheticalAnalysis: isHypothetical,
        summaryText,
        sourceRefs: matchedRefs,
        artifactIds: generatedArtifacts.map((a) => a.id),
        tablePreview: isHypothetical ? undefined : { headers, rows },
        assumptions: isHypothetical
          ? ['本轮为假设情景推演，绝不改写现场已核事实、不自动建单或更改隐患认定状态。']
          : ['当前处于本地演示模式；切换至「真实服务模式」后将直连配置的 QwenPaw 端点。'],
        missingConditions: isHypothetical
          ? []
          : [
              ...(ent?.hasConflictDemo
                ? [`企业档案提示材料矛盾：${ent.conflictDescription}`]
                : []),
              '尚缺现场实拍证据或原始检测/运行凭证，暂不自动定性隐患。',
            ],
        followUpQuestions: ent
          ? ['是否需针对当前对象的实测数据或变更工况继续追问，或保留旧表再按专业分组生成新表？']
          : ['如需结合企业内部制度与历史台账核对，可先选择对应企业后发起新任务。'],
        proposedBusinessChanges,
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
