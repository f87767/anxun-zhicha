import React from 'react';
import { ArrowRight, BookOpen, CheckCircle2, FilePlus2, ShieldAlert } from 'lucide-react';
import type { TaskBrief } from '../../types/swaProtocol';
import type { ProductEntitlementSnapshot, ShellViewKey } from '../../types/productShell';

interface Props {
  entitlements: ProductEntitlementSnapshot;
  hazardTasks: TaskBrief[];
  localDisplaySummaryByTask: Record<string, string>;
  onNavigateView: (view: ShellViewKey) => void;
  onSelectHazardTask: (taskId: string) => void;
}

function formatShortTime(iso: string): string {
  if (!iso) return '';
  const normalized = iso.replace('T', ' ');
  return normalized.length >= 16 ? normalized.slice(5, 16) : normalized;
}

/**
 * Multi-Product Personal Todo Landing (Section 01-A: ONLY shown when BOTH Risk & Hazard are enabled — C04 / C07).
 * - Strictly separates Hazard vs Risk work by source.
 * - NEVER counts legal Q&A sessions as business todos.
 * - NEVER shows unimplemented Risk service counts as `0` — explicitly states "尚未接入".
 */
export const PersonalTodoView: React.FC<Props> = ({
  entitlements,
  hazardTasks,
  localDisplaySummaryByTask,
  onNavigateView,
  onSelectHazardTask,
}) => {
  const hasLegal = entitlements.products.legal;

  return (
    <div
      data-testid="personal-todo-view"
      className="flex-1 min-h-0 overflow-y-auto bg-[#F7F7F5] px-4 py-5 sm:px-8 sm:py-8"
    >
      <div className="max-w-[920px] mx-auto space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-1">
            <h1 className="text-[22px] sm:text-[24px] font-semibold text-[#18181B] tracking-tight">
              个人待办
            </h1>
            <p className="text-[14px] text-[#52525B]">
              按已开通业务产品分别列出可继续办理的工作。
              {hasLegal ? '法规查询会话独立管理，不计入业务待办。' : ''}
            </p>
          </div>
          {entitlements.enterpriseName && (
            <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E3] text-[12.5px] text-[#52525B]">
              当前企业：{entitlements.enterpriseName}
              {entitlements.roleLabel ? ` · ${entitlements.roleLabel}` : ''}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Group 1: Hazard Inspection & Governance */}
          <section
            data-testid="todo-group-hazard"
            className="bg-white border border-[#E5E5E3] rounded-2xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#FFF4F0] text-[#DF5A2B] flex items-center justify-center shrink-0">
                    <FilePlus2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[15.5px] font-semibold text-[#18181B]">隐患排查治理</h2>
                    <div className="text-[12px] text-[#71717A]">核查任务与待补核底稿</div>
                  </div>
                </div>
                <span
                  data-testid="todo-hazard-count"
                  className="px-2 py-0.5 rounded-md bg-[#FFF4F0] text-[#DF5A2B] text-[12px] font-semibold tabular-nums shrink-0"
                >
                  {hazardTasks.length} 项核查
                </span>
              </div>

              {hazardTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] px-4 py-5 text-[13.5px] text-[#71717A] text-center">
                  当前范围暂无可继续的核查任务，可前往隐患排查治理发起新核查。
                </div>
              ) : (
                <div className="divide-y divide-[#EFEFED]">
                  {hazardTasks.slice(0, 5).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`todo-hazard-task-${t.id}`}
                      onClick={() => onSelectHazardTask(t.id)}
                      className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-[#FAFAFA] flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]"
                    >
                      <div className="min-w-0">
                        <div className="text-[14px] font-medium text-[#18181B] truncate">
                          {t.name}
                        </div>
                        {localDisplaySummaryByTask[t.id] &&
                          localDisplaySummaryByTask[t.id] !== t.name && (
                            <div className="text-[12px] text-[#71717A] truncate">
                              {localDisplaySummaryByTask[t.id]}
                            </div>
                          )}
                      </div>
                      <span className="text-[12px] text-[#A1A1AA] tabular-nums shrink-0">
                        {formatShortTime(t.updated)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[#F1F1EE] flex items-center justify-between gap-2">
              <span className="text-[12px] text-[#71717A] inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
                {entitlements.permissions.hazardCreate ? '支持新建与继续核查' : '当前仅支持只读查看'}
              </span>
              <button
                type="button"
                data-testid="todo-enter-hazard-btn"
                onClick={() => onNavigateView('hazard')}
                className="min-h-[40px] sm:min-h-[34px] px-3 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <span>进入隐患治理</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>

          {/* Group 2: Risk Grading & Control (Honest Unconnected Status — NEVER displays fake 0!) */}
          <section
            data-testid="todo-group-risk"
            className="bg-white border border-[#E5E5E3] rounded-2xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#F3F3F1] text-[#52525B] flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[15.5px] font-semibold text-[#18181B]">风险分级管控</h2>
                    <div className="text-[12px] text-[#71717A]">辨识、措施验证与异常跟踪</div>
                  </div>
                </div>
                <span
                  data-testid="todo-risk-status"
                  className="px-2 py-0.5 rounded-md bg-[#F3F3F1] text-[#52525B] text-[12px] font-medium shrink-0"
                >
                  尚未接入
                </span>
              </div>

              <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] px-4 py-5 space-y-1.5 text-[13.5px] text-[#52525B]">
                <div className="font-medium text-[#18181B]">风险待办接口尚未接入</div>
                <p className="text-[12.5px] text-[#71717A] leading-relaxed">
                  未接入前不将风险待办显示为 0，也不生成演示数据或替代性核查任务。接入后将按风险情景与措施验证周期单独汇总。
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-[#F1F1EE] flex items-center justify-between gap-2">
              <span className="text-[12px] text-[#71717A]">独立风险工作区</span>
              <button
                type="button"
                data-testid="todo-enter-risk-btn"
                onClick={() => onNavigateView('risk')}
                className="min-h-[40px] sm:min-h-[34px] px-3 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[#18181B] text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <span>查看风险入口</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        </div>

        {/* Optional Legal Query Entry Strip ONLY when Q is also enabled (C07 R+H+Q) */}
        {hasLegal && (
          <section
            data-testid="todo-legal-shortcut"
            className="bg-white border border-[#E5E5E3] rounded-2xl px-5 py-4 flex items-center justify-between gap-3 flex-wrap"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] text-[#DF5A2B] flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[14.5px] font-semibold text-[#18181B]">法规查询助手</div>
                <div className="text-[12.5px] text-[#71717A]">
                  查法规原文、比对新旧版本与核对条款出处（独立会话，不计入业务待办）
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid="todo-enter-legal-btn"
              onClick={() => onNavigateView('legal')}
              className="min-h-[40px] sm:min-h-[34px] px-3.5 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[13px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>进入法规查询</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </section>
        )}
      </div>
    </div>
  );
};
