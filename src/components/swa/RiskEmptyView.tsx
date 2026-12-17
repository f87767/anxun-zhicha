import React from 'react';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import type { ProductEntitlementSnapshot, ShellViewKey } from '../../types/productShell';
import { canAccessPersonalTodo, getEnabledProducts, getViewDisplayName } from '../../utils/productRouting';

interface Props {
  entitlements: ProductEntitlementSnapshot;
  onNavigateView: (view: ShellViewKey) => void;
}

/**
 * Independent Risk Grading & Control (`风险分级管控`) Empty State (Section 01-B).
 * - Strictly honest: declares "尚未接入风险清单", never fabricates risk records,
 *   never renders broken create/approve/assistant buttons, and never triggers SWA calls.
 */
export const RiskEmptyView: React.FC<Props> = ({ entitlements, onNavigateView }) => {
  const enabledProducts = getEnabledProducts(entitlements);
  const canTodo = canAccessPersonalTodo(entitlements);
  const switchTargets: ShellViewKey[] = [
    ...(canTodo ? (['todo'] as ShellViewKey[]) : []),
    ...enabledProducts.filter((k) => k !== 'risk'),
  ];

  return (
    <div
      data-testid="risk-empty-state"
      className="flex-1 min-h-0 overflow-y-auto bg-[#F7F7F5] px-4 py-6 sm:px-8 sm:py-10"
    >
      <div className="max-w-[760px] mx-auto space-y-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[#71717A]">
            <span className="px-2 py-0.5 rounded-md bg-white border border-[#E5E5E3] text-[#18181B]">
              风险分级管控
            </span>
            <span>独立产品入口 · 服务状态说明</span>
          </div>
          <h1 className="text-[22px] sm:text-[24px] font-semibold text-[#18181B] tracking-tight">
            尚未接入风险清单
          </h1>
          <p className="text-[14px] text-[#52525B] leading-relaxed">
            当前版本仅演示「风险分级管控」的独立入口、授权边界与服务状态，尚未接入真实风险清单接口，因此不展示虚构风险数据，也不提供无法执行的登记、审批或助手按钮。
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFF4F0] text-[#DF5A2B] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="text-[15px] font-semibold text-[#18181B]">接入风险服务后可在本区办理</div>
              <p className="text-[13.5px] text-[#52525B] leading-relaxed">
                风险清单与辨识、评价、验证、复评均独立编号和留痕，未购买隐患模块也可单独跟踪异常与外部回执。
              </p>
            </div>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13.5px] text-[#3F3F46]">
            <li className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
              风险点、作业步骤与情景辨识
            </li>
            <li className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
              按方法版本开展初评、复核与审核
            </li>
            <li className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
              管控措施落实验证、异常跟踪与外部回执
            </li>
            <li className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
              换版影响核对与周期复评历史留痕
            </li>
          </ul>

          <div className="pt-1 border-t border-[#F1F1EE] flex items-center justify-between gap-3 flex-wrap text-[12.5px] text-[#71717A]">
            <span>服务状态：风险清单接口待后端接入（未调用隐患或法规助手历史接口）</span>
            {switchTargets.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                {switchTargets.map((target) => (
                  <button
                    key={target}
                    type="button"
                    data-testid={`risk-switch-to-${target}`}
                    onClick={() => onNavigateView(target)}
                    className="min-h-[40px] sm:min-h-[34px] px-3 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[13px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>前往{getViewDisplayName(target)}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
