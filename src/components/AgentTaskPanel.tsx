import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FilePlus2,
  Loader2,
  Lock,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  StopCircle,
  X,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { downloadArtifactFile } from '../services/artifactClient';
import type { DraftItem } from '../types';

/**
 * Package B: Expandable Continuous Agent Task & Artifact Drawer.
 * - Supports QwenPaw SSE ('live' mode) and explicit local simulator ('demo' mode).
 * - Multi-turn follow-ups create new taskId/runId and NEW versioned downloadable artifacts without overwriting prior files.
 * - Strictly separates Task Execution Completion vs Business Confirmation!
 */
export const AgentTaskPanel: React.FC = () => {
  const {
    agentDrawerOpen,
    setAgentDrawerOpen,
    agentTasks,
    activeTaskId,
    setActiveTaskId,
    startAgentTask,
    retryAgentTask,
    cancelAgentTask,
    runtimeSettings,
    setSettingsModalOpen,
    queryIndustry,
    queryEnterpriseId,
    activeScenarioContext,
    openKnowledgeCitation,
    artifacts,
    confirmArtifactHumanCheck,
    activeDraft,
    setActiveDraft,
    appendDraftPatch,
    startDirectDraft,
    setPcRoute,
    showToast,
  } = useApp();

  const [promptInput, setPromptInput] = useState('');
  const [showTechLogs, setShowTechLogs] = useState(false);

  if (!agentDrawerOpen) return null;

  const activeRun =
    agentTasks.find((t) => t.envelope.taskId === activeTaskId) || agentTasks[0] || null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed) return;
    setPromptInput('');
    // P1-09 FIX: Strictly inherit enterprise, case, item, scene, conditionVersion, and input/artifact refs!
    const inheritedRefs = activeRun
      ? Array.from(
          new Set([
            ...activeRun.envelope.inputRefs,
            ...activeRun.generatedArtifacts.map((a) => a.id),
          ]),
        )
      : [];
    void startAgentTask({
      userRequest: trimmed,
      industry: activeRun?.envelope.industry || queryIndustry,
      enterpriseId: activeRun ? activeRun.envelope.enterpriseId : queryEnterpriseId || undefined,
      specialtyName: activeRun ? activeRun.envelope.specialtyName : activeScenarioContext?.specialtyName,
      sceneId: activeRun?.envelope.sceneId,
      caseId: activeRun?.envelope.caseId,
      itemId: activeRun?.envelope.itemId,
      contextVersion: activeRun?.envelope.contextVersion,
      parentTaskId: activeRun?.envelope.taskId,
      inputRefs: inheritedRefs,
    });
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-[520px] bg-white border-l border-[#E5E5E3] flex flex-col">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4.5 h-4.5 text-[#DF5A2B] shrink-0" />
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-[#18181B] truncate">
              连续任务与文件产物区
            </div>
            <div className="text-[11.5px] text-[#71717A] flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  runtimeSettings.mode === 'live' ? 'bg-[#16A34A]' : 'bg-[#DF5A2B]'
                }`}
              />
              {runtimeSettings.mode === 'live'
                ? `真实服务模式（${runtimeSettings.qwenPawBaseUrl}）`
                : '本地演示模式（可验证连续追问与多版本文件导出）'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" /> 运行设置
          </button>
          <button
            type="button"
            onClick={() => setAgentDrawerOpen(false)}
            className="p-1.5 rounded-lg text-[#71717A] hover:bg-[#EFEFED] hover:text-[#18181B] cursor-pointer"
            aria-label="关闭任务区"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Task History Pills */}
      {agentTasks.length > 0 && (
        <div className="px-4 py-2 border-b border-[#E5E5E3] bg-white flex items-center gap-1.5 overflow-x-auto">
          {agentTasks.map((t) => (
            <button
              key={t.envelope.taskId}
              type="button"
              onClick={() => setActiveTaskId(t.envelope.taskId)}
              className={`px-2.5 py-1 rounded-lg border text-[12px] whitespace-nowrap cursor-pointer ${
                activeRun?.envelope.taskId === t.envelope.taskId
                  ? 'border-[#18181B] bg-[#18181B] text-white'
                  : 'border-[#E5E5E3] bg-[#FAFAFA] text-[#52525B]'
              }`}
            >
              {t.envelope.taskId} · {t.envelope.userRequest.slice(0, 12)}
              {t.envelope.userRequest.length > 12 ? '…' : ''}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[13px]">
        {!activeRun ? (
          <div className="rounded-2xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-6 space-y-3 text-center">
            <div className="font-semibold text-[#18181B] text-[14.5px]">
              发起连续分析、法规比对或表格导出任务
            </div>
            <p className="text-[12.5px] text-[#71717A] leading-relaxed">
              支持连续追问（例如“上一份保留，再按专业分组生成表格”）；任务执行完成与正式隐患确认严格分开，不会自动创建台账记录。
            </p>
            <div className="flex flex-col gap-2 pt-1">
              {[
                '查《安全生产法》第四十二条与涉爆粉尘第十一条适用边界，并生成核查表',
                '上一份保留，再按专业分组生成 CSV 排查表',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    void startAgentTask({
                      userRequest: preset,
                      industry: queryIndustry,
                      enterpriseId: queryEnterpriseId || undefined,
                      specialtyName: activeScenarioContext?.specialtyName,
                    })
                  }
                  className="px-3 py-2 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-left text-[12.5px] text-[#18181B] cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Locked Context Snapshot Header */}
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11.5px] text-[#71717A]">
                  {activeRun.envelope.taskId} / {activeRun.envelope.runId}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11.5px] font-medium ${
                    activeRun.state === 'completed'
                      ? 'bg-[#ECFDF5] text-[#15803D]'
                      : activeRun.state === 'failed'
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : activeRun.state === 'cancel_requested'
                          ? 'bg-[#F3F3F1] text-[#52525B]'
                          : 'bg-[#FFF4F0] text-[#DF5A2B]'
                  }`}
                >
                  {activeRun.state === 'completed'
                    ? '任务已完成（业务待确认）'
                    : activeRun.state === 'failed'
                      ? '执行失败'
                      : activeRun.state === 'cancel_requested'
                        ? '已发起取消请求'
                        : activeRun.state === 'partial'
                          ? '部分完成'
                          : '执行中'}
                </span>
              </div>
              <div className="font-semibold text-[#18181B]">{activeRun.envelope.userRequest}</div>
              <div className="text-[11.5px] text-[#71717A] space-y-0.5">
                <div className="inline-flex items-center gap-1 text-[#52525B] font-medium">
                  <Lock className="w-3 h-3 text-[#DF5A2B]" />
                  锁定上下文：{activeRun.envelope.enterpriseName || '通用范围（未绑定企业）'} · 工况{' '}
                  {activeRun.envelope.contextVersion}
                  {activeRun.envelope.caseId ? ` · 单号 ${activeRun.envelope.caseId}` : ''}
                </div>
                {activeRun.envelope.parentTaskId && (
                  <div>
                    延续自 {activeRun.envelope.parentTaskId} · 继承材料 {activeRun.envelope.inputRefs.length} 份
                  </div>
                )}
                {queryEnterpriseId &&
                  activeRun.envelope.enterpriseId &&
                  queryEnterpriseId !== activeRun.envelope.enterpriseId && (
                    <div className="text-[#DF5A2B]">
                      页面已切至其他企业，但本任务继续锁定「{activeRun.envelope.enterpriseName}」，不会跨企业串单。
                    </div>
                  )}
              </div>
              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                {activeRun.state === 'running' && (
                  <button
                    type="button"
                    onClick={() => cancelAgentTask(activeRun.envelope.taskId)}
                    className="h-7 px-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-[12px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <StopCircle className="w-3.5 h-3.5" /> 停止监听 / 发起取消
                  </button>
                )}
                {(activeRun.state === 'failed' ||
                  activeRun.state === 'partial' ||
                  activeRun.state === 'cancel_requested') && (
                  <button
                    type="button"
                    onClick={() => void retryAgentTask(activeRun.envelope.taskId)}
                    className="h-7 px-2.5 rounded-lg border border-[#18181B] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#DF5A2B]" /> 重试本轮任务
                  </button>
                )}
              </div>
            </div>

            {/* Honest Error / Cancel Banner (NEVER silently masked!) */}
            {(activeRun.errorMessage || activeRun.cancelNote) && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-[#B91C1C] flex items-start gap-2 text-[12.5px]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeRun.errorMessage || activeRun.cancelNote}</span>
              </div>
            )}

            {/* Business Progress Timeline */}
            <div className="rounded-xl border border-[#E5E5E3] bg-white p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#18181B] text-[12.5px]">执行进度</span>
                <button
                  type="button"
                  onClick={() => setShowTechLogs((v) => !v)}
                  className="text-[11.5px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-0.5 cursor-pointer"
                >
                  处理记录
                  {showTechLogs ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
              <div className="space-y-1.5">
                {activeRun.progressSteps
                  .filter((s) => showTechLogs || !s.isTechnicalLog)
                  .map((s) => (
                    <div key={s.id} className="flex items-start gap-2 text-[12.5px]">
                      {s.status === 'running' ? (
                        <Loader2 className="w-3.5 h-3.5 text-[#DF5A2B] animate-spin mt-0.5 shrink-0" />
                      ) : s.status === 'error' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-[#B91C1C] mt-0.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[#18181B]">{s.label}</div>
                        {s.detail && <div className="text-[11.5px] text-[#71717A]">{s.detail}</div>}
                      </div>
                      <span className="font-mono text-[11px] text-[#A1A1AA] shrink-0">{s.time}</span>
                    </div>
                  ))}
              </div>
            </div>

            {/* Result Card */}
            {activeRun.result && (
              <div className="rounded-xl border border-[#E5E5E3] bg-white p-4 space-y-3">
                {activeRun.result.isHypotheticalAnalysis && (
                  <div className="rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-1.5 text-[12px] text-[#1D4ED8] font-medium">
                    假设情景推演：仅用于方案比对与推演，未改动任何现场事实、草稿或台账状态。
                  </div>
                )}
                <div className="text-[#18181B] leading-relaxed">{activeRun.result.summaryText}</div>

                {/* Citations */}
                {activeRun.result.sourceRefs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold text-[#71717A]">关联依据（可回看原文）</div>
                    {activeRun.result.sourceRefs.map((ref) => (
                      <button
                        key={ref.ref}
                        type="button"
                        onClick={() => void openKnowledgeCitation(ref.snapshot, ref.ref, ref.title)}
                        className="w-full text-left rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-[12.5px] text-[#18181B] truncate">{ref.title}</span>
                        <BookOpen className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Table Preview */}
                {activeRun.result.tablePreview && (
                  <div className="overflow-x-auto border border-[#E5E5E3] rounded-lg">
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead>
                        <tr className="bg-[#FAFAFA] border-b border-[#E5E5E3] text-[#71717A]">
                          {activeRun.result.tablePreview.headers.map((h) => (
                            <th key={h} className="py-1.5 px-2.5 font-medium">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E3]">
                        {activeRun.result.tablePreview.rows.map((row, idx) => (
                          <tr key={idx}>
                            {row.map((cell, ci) => (
                              <td key={ci} className="py-1.5 px-2.5 text-[#18181B]">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Missing conditions & Proposed Business Actions */}
                {activeRun.result.missingConditions.length > 0 && (
                  <div className="rounded-lg bg-[#FFFBF9] border border-[#F5D0C5] p-2.5 text-[12px] text-[#B91C1C]">
                    <strong>待补条件：</strong>
                    {activeRun.result.missingConditions.join('；')}
                  </div>
                )}

                {activeRun.result.proposedBusinessChanges.map((chg, idx) => {
                  if (chg.changeType !== 'create_draft_candidate') return null;
                  const canMergeActive = Boolean(
                    activeDraft &&
                      (!activeDraft.enterpriseId ||
                        !activeRun.envelope.enterpriseId ||
                        activeDraft.enterpriseId === activeRun.envelope.enterpriseId),
                  );
                  const buildCandidateDraftItem = (): DraftItem => ({
                    tempId: `tmp-agent-${Date.now()}-${idx}`,
                    title: chg.title,
                    description: chg.rationale,
                    entryMode: 'suspected',
                    adopted: true,
                    initialVerificationStatus: 'pending_verification',
                    proposedSeverity: 'undetermined',
                    verifiedFacts: [],
                    inferredHints: [`任务建议（待人工核实 · 来源 ${activeRun.envelope.taskId}）`],
                    missingConditions:
                      chg.missingConditions && chg.missingConditions.length > 0
                        ? chg.missingConditions
                        : ['需现场核实并补充对应证据后方可定性'],
                    lawRef: chg.citationRef
                      ? {
                          snapshot: chg.citationSnapshot || 'live-or-verified',
                          ref: chg.citationRef,
                          code: chg.citationCode || 'REF',
                          title: chg.citationTitle || chg.citationRef,
                          versionLabel: chg.citationVersionLabel || '现行有效',
                        }
                      : null,
                    manualBasisText: chg.citationRef ? '' : chg.citationTitle || '',
                    confirmerName: '',
                    findingSource: `任务建议转入（${activeRun.envelope.taskId}）`,
                    ownerName: activeDraft?.responsibleContact || '',
                    rectificationRequirement: '核实成立后明确整改要求与期限',
                    dueDate: '2026-12-20',
                    recheckMode: activeRun.envelope.industry === 'coal' ? 'record_audit' : 'photo_field',
                    evidenceLinks: [],
                    zoneId: chg.zoneId,
                  });
                  return (
                    <div key={idx} className="space-y-1.5 pt-1">
                      {canMergeActive && activeDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            const res = appendDraftPatch({
                              sourceLabel: `任务建议（${activeRun.envelope.taskId}）`,
                              diffSummary: `新增待核查分项：${chg.title}`,
                              targetEnterpriseId: activeRun.envelope.enterpriseId,
                              newItems: [buildCandidateDraftItem()],
                            });
                            if (res.ok) {
                              setAgentDrawerOpen(false);
                              setPcRoute('intake');
                            }
                          }}
                          className="w-full h-9 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" /> 补到当前草稿（{activeDraft.id}）：{chg.title}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          startDirectDraft(
                            'suspected',
                            activeRun.envelope.industry,
                            {
                              domainId: activeRun.envelope.industry,
                              domainLabel: activeRun.envelope.industry,
                              specialtyName: activeRun.envelope.specialtyName,
                              scenarioTitle: chg.title,
                              enterpriseId: activeRun.envelope.enterpriseId,
                            },
                            true,
                          );
                          const enriched = buildCandidateDraftItem();
                          setActiveDraft((prev) =>
                            prev ? { ...prev, items: [enriched] } : prev,
                          );
                          setAgentDrawerOpen(false);
                          setPcRoute('intake');
                        }}
                        className="w-full h-9 rounded-xl border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[#DF5A2B] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        {activeDraft ? '另存新待核草稿（保留原草稿）' : `显式转为待核草稿：${chg.title}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* All Retained Versioned Artifacts (Never overwritten by follow-ups!) */}
        {artifacts.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[#E5E5E3]">
            <div className="text-[12.5px] font-semibold text-[#18181B]">
              已保留的可下载文件产物（共 {artifacts.length} 份 · 追问新生成不覆盖旧版）
            </div>
            {artifacts.slice(0, 6).map((art) => (
              <div
                key={art.id}
                className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-1.5 text-[12px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#18181B] truncate">{art.fileName}</span>
                  <span className="font-mono text-[11px] text-[#71717A] shrink-0">v{art.version}</span>
                </div>
                <div className="text-[#71717A]">{art.sourceSummary}</div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] text-[11px]">
                      校验可读
                    </span>
                    {art.verificationState.humanConfirmed ? (
                      <span className="px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] text-[11px]">
                        已人工核对
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => confirmArtifactHumanCheck(art.id, '安全专员')}
                        className="text-[#DF5A2B] hover:underline cursor-pointer text-[11px]"
                      >
                        确认内容已核
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const res = downloadArtifactFile(art);
                      if (!res.ok) showToast(res.error || '下载失败');
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3 text-[#DF5A2B]" /> 下载
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Continuous Follow-up Composer */}
      <form onSubmit={handleSubmit} className="p-3.5 border-t border-[#E5E5E3] bg-[#FAFAFA] space-y-2">
        <div className="flex items-center gap-2">
          <input
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            placeholder="继续追问（如：上一份保留，再按专业分组生成表格）..."
            className="flex-1 h-10 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px]"
          />
          <button
            type="submit"
            className="h-10 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" /> 执行
          </button>
        </div>
      </form>
    </div>
  );
};
