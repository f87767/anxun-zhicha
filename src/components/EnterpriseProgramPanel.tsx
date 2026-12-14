import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  GitBranch,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppContext';

export const EnterpriseProgramPanel: React.FC = () => {
  const {
    enterprisePrograms,
    toggleProgramTaskStatus,
    updateProgramMgmtDecision,
    d02CauseState,
    openEnterpriseMap,
    openSceneWorkbench,
    setSelectedCaseId,
    setWorkbenchViewMode,
    setPcRoute,
  } = useApp();

  const [decisionDraftMap, setDecisionDraftMap] = useState<Record<string, string>>({});

  return (
    <div className="h-full overflow-y-auto bg-[#F7F7F5] p-7">
      <div className="max-w-[1200px] mx-auto space-y-5">
        <header className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[22px] font-semibold text-[#18181B]">
              企业专项治理与管理改进
            </h1>
            <p className="text-[14px] text-[#71717A] mt-1">
              承接企业隐患地图中的共用系统缺陷与反复问题，直接关联原检查分项（不删除、不复制、不重复计数）。
            </p>
          </div>
          <button
            type="button"
            onClick={() => openEnterpriseMap('map-huasheng', 'topology')}
            className="h-10 px-4 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[14px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-[#DF5A2B]" />
            返回企业隐患地图
          </button>
        </header>

        {enterprisePrograms.map((prg) => {
          const isCancelled = prg.status === 'cancelled_by_rejection';
          const verifiedTasks = prg.tasks.filter((t) => t.status === 'verified').length;

          return (
            <article
              key={prg.id}
              className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden divide-y divide-[#E5E5E3]"
            >
              {/* Program Header */}
              <div className="p-6 space-y-3">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[13px] px-2.5 py-0.5 rounded bg-[#F3F3F1] text-[#18181B]">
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
                            ? '系统任务完成 · 待工位逐项复验'
                            : `跨部门治理推进中（${verifiedTasks}/${prg.tasks.length} 已验）`}
                      </span>
                    </div>
                    <h2 className="text-[19px] font-semibold text-[#18181B]">{prg.title}</h2>
                    <div className="text-[14px] text-[#71717A] inline-flex items-center gap-1.5">
                      <Building2 className="w-4 h-4" />
                      {prg.enterpriseName}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openSceneWorkbench('scene-huasheng-dust', 'bowtie', false)}
                      className="h-9.5 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13.5px] font-medium text-[#18181B] cursor-pointer"
                    >
                      查看 Bowtie / FMEA 分析
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-3.5 text-[14px] text-[#52525B]">
                  <strong className="text-[#18181B]">触发依据：</strong>
                  {prg.triggerBasis}
                </div>

                {isCancelled && (
                  <div className="rounded-xl border border-[#D4D4D2] bg-[#F3F3F1] p-3.5 text-[13.5px] text-[#52525B] flex items-start gap-2">
                    <AlertCircle className="w-4.5 h-4.5 text-[#71717A] shrink-0 mt-0.5" />
                    <span>
                      当前已在企业地图中凭现场风速实测证据否定了 D-02 共因假设（状态：{d02CauseState}），本跨部门专项已中止留痕，原关联检查分项继续按独立整改流程处理。
                    </span>
                  </div>
                )}

                <div className="rounded-xl border border-[#F5D0C5] bg-[#FFF4F0]/60 px-4 py-2.5 text-[13.5px] text-[#DF5A2B] flex items-start gap-2">
                  <ShieldCheck className="w-4.5 h-4.5 shrink-0 mt-0.5" />
                  <span>{prg.majorHazardIndependentNote}</span>
                </div>
              </div>

              {/* Linked Original Inspection Items (NO duplication / NO deletion) */}
              <div className="p-6 space-y-3 bg-[#FAFAFA]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-[15.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-[#DF5A2B]" />
                    关联原检查分项（直接挂载，全局去重只计一次）
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCaseId('CHK-20261212-001');
                      setWorkbenchViewMode('cases');
                      setPcRoute('workbench');
                    }}
                    className="text-[13.5px] font-medium text-[#DF5A2B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    前往原检查单逐项复查 <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {prg.linkedItemSummaries.map((it) => (
                    <div
                      key={it.itemId}
                      className="rounded-xl border border-[#E5E5E3] bg-white p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[12.5px] font-semibold text-[#18181B]">
                            {it.itemId}
                          </span>
                          <span className="text-[12px] text-[#71717A]">{it.area}</span>
                        </div>
                        <div className="text-[14px] font-medium text-[#18181B]">{it.title}</div>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12px] font-medium">
                        {it.recheckStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cross-Department Tasks */}
              <div className="p-6 space-y-3.5">
                <h3 className="text-[15.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#DF5A2B]" />
                  跨部门协同任务与效果验证（点击状态切换模拟推进）
                </h3>

                <div className="space-y-2.5">
                  {prg.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-[#E5E5E3] p-4 flex items-start justify-between gap-4 flex-wrap"
                    >
                      <div className="space-y-1.5 flex-1 min-w-0 text-[14px]">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded bg-[#18181B] text-white text-[12.5px] font-medium">
                            {task.dept}
                          </span>
                          <span className="font-semibold text-[#18181B]">{task.owner}</span>
                          <span className="text-[12.5px] text-[#71717A] tabular-nums inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> 期限：{task.dueDate}
                          </span>
                        </div>
                        <div className="text-[#18181B] leading-relaxed">{task.measure}</div>
                        <div className="text-[13px] text-[#71717A]">
                          验收标准：{task.verificationEvidence}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isCancelled}
                        onClick={() => toggleProgramTaskStatus(prg.id, task.id)}
                        className={`shrink-0 h-9.5 px-3.5 rounded-xl font-medium text-[13px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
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
                            ? '执行中（点此标记已验）'
                            : '待启动（点此推进）'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Management Decision Record (Separate from Technical Facts!) */}
              <div className="p-6 bg-[#FAFAFA] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] text-[12.5px] font-semibold">
                    管理决定记录（单列留痕 · 不改写技术事实）
                  </span>
                  <span className="text-[12.5px] text-[#71717A] tabular-nums">
                    {prg.mgmtDecisionRecord.decider} · {prg.mgmtDecisionRecord.decidedAt}
                  </span>
                </div>
                <p className="text-[14.5px] text-[#18181B] leading-relaxed">
                  {prg.mgmtDecisionRecord.decisionText}
                </p>
                <div className="text-[12.5px] text-[#71717A]">{prg.mgmtDecisionRecord.note}</div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    value={decisionDraftMap[prg.id] || ''}
                    onChange={(e) =>
                      setDecisionDraftMap((prev) => ({ ...prev, [prg.id]: e.target.value }))
                    }
                    placeholder="录入新的管理层资源协调或排期批示..."
                    className="flex-1 h-10 px-3.5 rounded-xl border border-[#E5E5E3] bg-white text-[14px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = decisionDraftMap[prg.id]?.trim();
                      if (!val) return;
                      updateProgramMgmtDecision(prg.id, val);
                      setDecisionDraftMap((prev) => ({ ...prev, [prg.id]: '' }));
                    }}
                    className="h-10 px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-medium cursor-pointer shrink-0"
                  >
                    记录管理决定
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
