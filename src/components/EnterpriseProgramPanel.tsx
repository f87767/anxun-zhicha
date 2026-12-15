import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  GitBranch,
  History,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { resolveProgramLinkedItems } from '../services/mapSelectors';

export const EnterpriseProgramPanel: React.FC = () => {
  const {
    cases,
    enterprisePrograms,
    activeProgramId,
    setActiveProgramId,
    toggleProgramTaskStatus,
    updateProgramMgmtDecision,
    commonCauseDecisions,
    openEnterpriseMap,
    openSceneWorkbench,
    openValidatedCase,
  } = useApp();

  const [decisionDraftMap, setDecisionDraftMap] = useState<Record<string, string>>({});
  const [deciderDraftMap, setDeciderDraftMap] = useState<Record<string, string>>({});

  const visiblePrograms =
    activeProgramId && enterprisePrograms.some((p) => p.id === activeProgramId)
      ? [
          ...enterprisePrograms.filter((p) => p.id === activeProgramId),
          ...enterprisePrograms.filter((p) => p.id !== activeProgramId),
        ]
      : enterprisePrograms;

  return (
    <div className="h-full overflow-y-auto bg-[#F7F7F5] p-6">
      <div className="max-w-[1180px] mx-auto space-y-5">
        <header className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[21px] font-semibold text-[#18181B]">
              企业专项治理与跨部门协同（共 {enterprisePrograms.length} 项）
            </h1>
            <p className="text-[13.5px] text-[#71717A] mt-1">
              承接企业隐患地图中确认的共用系统缺陷与重复隐患；关联原检查分项实时同步，不复制、不重命名、不重复计数。
            </p>
          </div>
          {enterprisePrograms.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {enterprisePrograms.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveProgramId(p.id)}
                  className={`px-3 py-1.5 rounded-xl text-[13px] font-medium cursor-pointer border ${
                    activeProgramId === p.id
                      ? 'bg-[#18181B] text-white border-[#18181B]'
                      : 'bg-white text-[#52525B] border-[#E5E5E3] hover:text-[#18181B]'
                  }`}
                >
                  {p.id} · {p.enterpriseName}
                </button>
              ))}
            </div>
          )}
        </header>

        {visiblePrograms.map((prg) => {
          const isCancelled = prg.status === 'cancelled_by_rejection';
          const verifiedTasks = prg.tasks.filter((t) => t.status === 'verified').length;
          // F04 FIX: Derive every linked item's title, area & live status directly from `cases`!
          const liveLinkedItems = resolveProgramLinkedItems(prg, cases);
          const allOriginalItemsClosed =
            liveLinkedItems.length > 0 &&
            liveLinkedItems.every(
              (li) =>
                li.found &&
                (li.governanceStatus === 'recheck_passed' ||
                  li.verificationStatus === 'excluded' ||
                  li.verificationStatus === 'duplicate'),
            );
          const relationDecision = prg.sourceRelationKey
            ? commonCauseDecisions[prg.sourceRelationKey]
            : undefined;
          const decisionHistory = prg.mgmtDecisionHistory || [
            {
              id: 'md-default',
              ...prg.mgmtDecisionRecord,
            },
          ];

          return (
            <article
              key={prg.id}
              className={`bg-white border rounded-2xl overflow-hidden divide-y divide-[#E5E5E3] ${
                activeProgramId === prg.id ? 'border-[#DF5A2B]' : 'border-[#E5E5E3]'
              }`}
            >
              {/* Program Header */}
              <div className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[12.5px] px-2.5 py-0.5 rounded bg-[#F3F3F1] text-[#18181B]">
                        {prg.id}
                      </span>
                      <span className="px-2.5 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12.5px] font-medium">
                        {prg.triggerType}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-[12.5px] font-medium ${
                          isCancelled
                            ? 'bg-[#F3F3F1] text-[#71717A]'
                            : prg.status === 'verifying'
                              ? 'bg-[#ECFDF5] text-[#15803D]'
                              : 'bg-[#EFF6FF] text-[#1D4ED8]'
                        }`}
                      >
                        {isCancelled
                          ? '已中止（共因关联已被证据否定）'
                          : prg.status === 'verifying'
                            ? allOriginalItemsClosed
                              ? '专项任务与关联分项均已复验'
                              : '专项任务完成 · 待原分项逐项复查通过'
                            : `跨部门治理推进中（${verifiedTasks}/${prg.tasks.length} 已验）`}
                      </span>
                    </div>
                    <h2 className="text-[18.5px] font-semibold text-[#18181B]">{prg.title}</h2>
                    <div className="text-[13.5px] text-[#71717A] inline-flex items-center gap-1.5">
                      <Building2 className="w-4 h-4" />
                      {prg.enterpriseName}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openEnterpriseMap(prg.enterpriseMapId, 'topology')}
                      className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#DF5A2B]" />
                      查看企业地图
                    </button>
                    {prg.linkedSceneId && (
                      <button
                        type="button"
                        onClick={() => openSceneWorkbench(prg.linkedSceneId!, 'bowtie', false)}
                        className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] font-medium text-[#18181B] cursor-pointer"
                      >
                        查看关联专业分析
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-3.5 text-[13.5px] text-[#52525B]">
                  <strong className="text-[#18181B]">触发依据：</strong>
                  {prg.triggerBasis}
                </div>

                {isCancelled && (
                  <div className="rounded-xl border border-[#D4D4D2] bg-[#F3F3F1] p-3.5 text-[13.5px] text-[#52525B] flex items-start gap-2">
                    <AlertCircle className="w-4.5 h-4.5 text-[#71717A] shrink-0 mt-0.5" />
                    <span>
                      当前已在企业地图中由 {relationDecision?.actorName || '核实人员'} 凭实测证据否定了共因假设（
                      {relationDecision?.evidenceSummary || '见地图关联研判历史'}
                      ），本跨部门专项已中止留痕，下方原检查分项继续按独立整改流程处理。
                    </span>
                  </div>
                )}

                <div className="rounded-xl border border-[#F5D0C5] bg-[#FFF4F0]/60 px-4 py-2.5 text-[13px] text-[#DF5A2B] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{prg.majorHazardIndependentNote}</span>
                </div>
              </div>

              {/* Linked Original Inspection Items — LIVE derived from `cases` (F04 FIX!) */}
              <div className="p-5 space-y-3 bg-[#FAFAFA]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-[15px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-[#DF5A2B]" />
                    关联原检查分项（实时同步台账原文，按唯一编号统计）
                  </h3>
                  <span className="text-[12.5px] text-[#71717A]">
                    专项完成与原分项复查独立核算，不会自动核销单条隐患
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {liveLinkedItems.map((it) => (
                    <div
                      key={it.itemId}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        it.found ? 'border-[#E5E5E3] bg-white' : 'border-[#FECACA] bg-[#FEF2F2]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] font-semibold text-[#18181B]">
                          {it.itemId}
                        </span>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded text-[11.5px] font-medium ${
                            !it.found
                              ? 'bg-[#FEF2F2] text-[#B91C1C]'
                              : it.governanceStatus === 'recheck_passed'
                                ? 'bg-[#ECFDF5] text-[#15803D]'
                                : it.verificationStatus === 'confirmed'
                                  ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                                  : 'bg-[#F3F3F1] text-[#52525B]'
                          }`}
                        >
                          {it.verificationLabel} · {it.governanceLabel}
                        </span>
                      </div>
                      <div className="text-[13.5px] font-medium text-[#18181B] leading-snug">
                        {it.title}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 text-[12px] text-[#71717A]">
                        <span className="truncate">{it.area}</span>
                        {it.found && it.caseId && (
                          <button
                            type="button"
                            onClick={() => openValidatedCase(it.caseId!, prg.enterpriseId)}
                            className="text-[#DF5A2B] font-medium hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                          >
                            去核查原单 <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cross-Department Tasks */}
              <div className="p-5 space-y-3">
                <h3 className="text-[15px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#DF5A2B]" />
                  跨部门协同任务与效果验证
                </h3>

                <div className="space-y-2.5">
                  {prg.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-[#E5E5E3] p-4 flex items-start justify-between gap-4 flex-wrap"
                    >
                      <div className="space-y-1 flex-1 min-w-0 text-[13.5px]">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-[#18181B] text-white text-[12px] font-medium">
                            {task.dept}
                          </span>
                          <span className="font-semibold text-[#18181B]">{task.owner}</span>
                          <span className="text-[12.5px] text-[#71717A] tabular-nums inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> 期限：{task.dueDate}
                          </span>
                        </div>
                        <div className="text-[#18181B] leading-relaxed">{task.measure}</div>
                        <div className="text-[12.5px] text-[#71717A]">
                          验证材料要求：{task.verificationEvidence}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isCancelled}
                        onClick={() => toggleProgramTaskStatus(prg.id, task.id)}
                        className={`shrink-0 h-9 px-3.5 rounded-xl font-medium text-[13px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                          task.status === 'verified'
                            ? 'bg-[#16A34A] text-white'
                            : task.status === 'in_progress'
                              ? 'border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                              : 'border border-[#E5E5E3] bg-white text-[#52525B] hover:bg-[#EFEFED]'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {task.status === 'verified'
                          ? '已复验完成'
                          : task.status === 'in_progress'
                            ? '执行中（点击标记已验）'
                            : '待启动（点击推进）'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Management Decision Record (Append-only History, Separate from Technical Facts!) */}
              <div className="p-5 bg-[#FAFAFA] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] text-[12.5px] font-semibold inline-flex items-center gap-1">
                    <History className="w-3.5 h-3.5" />
                    管理协调决定记录（追加留痕 · 共 {decisionHistory.length} 条 · 不改写技术事实）
                  </span>
                </div>

                <div className="space-y-2">
                  {decisionHistory.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className={`rounded-xl border p-3 text-[13.5px] space-y-1 ${
                        idx === decisionHistory.length - 1
                          ? 'border-[#FDE68A] bg-white'
                          : 'border-[#E5E5E3] bg-[#F7F7F5]/70 text-[#52525B]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[12px] text-[#71717A] tabular-nums">
                        <span className="font-medium text-[#18181B]">{entry.decider}</span>
                        <span>{entry.decidedAt}</span>
                      </div>
                      <div className="text-[#18181B] leading-relaxed">{entry.decisionText}</div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <input
                    value={deciderDraftMap[prg.id] || ''}
                    onChange={(e) =>
                      setDeciderDraftMap((prev) => ({ ...prev, [prg.id]: e.target.value }))
                    }
                    placeholder="决定人/岗位（如：分管副总）"
                    className="h-9.5 w-48 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13.5px]"
                  />
                  <input
                    value={decisionDraftMap[prg.id] || ''}
                    onChange={(e) =>
                      setDecisionDraftMap((prev) => ({ ...prev, [prg.id]: e.target.value }))
                    }
                    placeholder="追加新的管理层资源协调、停线窗口或备件审批记录..."
                    className="flex-1 min-w-[240px] h-9.5 px-3.5 rounded-xl border border-[#E5E5E3] bg-white text-[13.5px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = decisionDraftMap[prg.id]?.trim();
                      if (!val) return;
                      updateProgramMgmtDecision(
                        prg.id,
                        val,
                        deciderDraftMap[prg.id]?.trim() || '企业负责人（资源协调）',
                      );
                      setDecisionDraftMap((prev) => ({ ...prev, [prg.id]: '' }));
                    }}
                    className="h-9.5 px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-medium cursor-pointer shrink-0"
                  >
                    追加管理决定
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
