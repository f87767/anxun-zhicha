import React from 'react';
import { X, Download, FileText, AlertCircle } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { exportSingleCaseJson } from '../services/mockDomainService';

export const NoticeModal: React.FC = () => {
  const { previewNoticeCaseId, setPreviewNoticeCaseId, cases, showToast } = useApp();
  if (!previewNoticeCaseId) return null;

  const targetCase = cases.find((c) => c.id === previewNoticeCaseId);
  if (!targetCase) return null;

  const confirmedItems = targetCase.items.filter((i) => i.verificationStatus === 'confirmed');
  const isInternal = targetCase.subjectMode === 'enterprise_internal';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      onClick={() => setPreviewNoticeCaseId(null)}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#E5E5E3] bg-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E5E3] px-5 py-3.5 bg-[#FAFAFA]">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#DF5A2B]" />
            <span className="text-sm font-semibold text-[#18181B]">
              {isInternal ? '企业内部整改通知单（模拟预览）' : '监管检查整改告知书（演示模拟）'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPreviewNoticeCaseId(null)}
            className="p-1 rounded-md text-[#71717A] hover:bg-[#EFEFED] hover:text-[#18181B]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[72vh] overflow-y-auto space-y-4 text-sm">
          {!targetCase.generateNotice ? (
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 flex items-start gap-2.5 text-xs text-[#71717A]">
              <AlertCircle className="w-4 h-4 text-[#DF5A2B] shrink-0 mt-0.5" />
              <div>
                该检查单在提交时已关闭“生成告知单”，当前**未生成**任何告知书文书，系统不会虚假展示为“已生成”。
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-lg bg-[#FFF4F0] border border-[#F5D0C5] px-3 py-2 text-[11.5px] text-[#DF5A2B]">
                模拟能力说明：当前为前端本地预览模板，未接通真实 PDF 签章引擎与外部监管文书系统，不构成正式行政执法文书。
              </div>

              <div className="text-center border-b border-[#E5E5E3] pb-3.5">
                <div className="text-xs text-[#71717A]">
                  {isInternal ? '企业内部安全巡查与专业复核记录' : '监管检查演示场景文书'}
                </div>
                <h3 className="text-base font-bold text-[#18181B] mt-1">
                  {isInternal ? '内部隐患整改通知单' : '现场隐患整改告知书（模拟）'}
                </h3>
                <div className="text-xs font-mono text-[#71717A] mt-1 tabular-nums">
                  单号：{targetCase.id} · 生成于 {targetCase.noticeGeneratedAt}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs bg-[#F7F7F5] rounded-xl p-3.5 border border-[#E5E5E3]">
                <div>
                  <div className="text-[#71717A]">检查对象</div>
                  <div className="font-medium text-[#18181B] mt-0.5">{targetCase.enterpriseName}</div>
                </div>
                <div>
                  <div className="text-[#71717A]">检查区域 / 单元</div>
                  <div className="font-medium text-[#18181B] mt-0.5">{targetCase.areaOrUnit}</div>
                </div>
                <div>
                  <div className="text-[#71717A]">流转复核部门</div>
                  <div className="font-medium text-[#18181B] mt-0.5">{targetCase.routingTarget}</div>
                </div>
                <div>
                  <div className="text-[#71717A]">登记人与时间</div>
                  <div className="font-medium text-[#18181B] mt-0.5 tabular-nums">
                    {targetCase.inspectorName} · {targetCase.createdAt}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#18181B]">
                  已确认成立的整改项（共 {confirmedItems.length} 项；待核查/排除项不列入正式整改通知）
                </div>
                {confirmedItems.length === 0 ? (
                  <div className="text-xs text-[#71717A] rounded-xl border border-[#E5E5E3] p-3">
                    当前尚无已确认成立的分项（所有分项处于待核查或已排除状态）。
                  </div>
                ) : (
                  confirmedItems.map((it) => (
                    <div key={it.id} className="rounded-xl border border-[#E5E5E3] p-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#18181B]">
                          {it.id} · {it.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                            it.severity === 'major'
                              ? 'bg-[#FEF2F2] text-[#B91C1C]'
                              : 'bg-[#FFF4F0] text-[#DF5A2B]'
                          }`}
                        >
                          {it.severity === 'major' ? '重大事故隐患' : '一般隐患'}
                        </span>
                      </div>
                      <div className="text-[#71717A]">
                        依据：{it.lawRef ? `${it.lawRef.code} ${it.lawRef.title}` : it.manualBasisText || '待补充'}
                      </div>
                      <div className="text-[#18181B]">
                        整改要求：{it.rectificationRequirement}（期限：<span className="tabular-nums font-medium">{it.dueDate}</span> · 责任人：{it.ownerName}）
                      </div>
                      <div className="text-[11px] text-[#71717A] tabular-nums">
                        通知：{it.notifiedAt || '未记录'} ｜ 签收：{it.signedAt || '未签收'} ｜ 整改反馈：{it.rectificationSubmittedAt || '未反馈'} ｜ 复查通过：{it.recheckPassedAt || '未通过'}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="text-[11px] text-[#71717A] border-t border-[#E5E5E3] pt-2.5">
                提示：现场紧急处置和既有法定报告义务不因等待系统复核或文书流转而推迟。
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E5E3] px-5 py-3 bg-[#FAFAFA]">
          <button
            type="button"
            onClick={() => {
              exportSingleCaseJson(targetCase);
              showToast(`已下载检查单 ${targetCase.id} 结构化 JSON 档案`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E5E3] bg-white text-xs font-medium text-[#18181B] hover:bg-[#EFEFED] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出结构化 JSON
          </button>
          <button
            type="button"
            onClick={() => setPreviewNoticeCaseId(null)}
            className="px-4 py-2 rounded-lg bg-[#18181B] text-xs font-medium text-white hover:bg-[#27272A] cursor-pointer"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};
