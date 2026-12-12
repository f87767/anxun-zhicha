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
        className="w-full max-w-2xl rounded-2xl border border-[#E5E5E3] bg-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E5E3] px-6 py-4 bg-[#FAFAFA]">
          <div className="flex items-center gap-2">
            <FileText className="w-4.5 h-4.5 text-[#DF5A2B]" />
            <span className="text-[16px] font-semibold text-[#18181B]">
              {isInternal ? '内部整改通知单' : '现场隐患整改告知书（演示）'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPreviewNoticeCaseId(null)}
            className="p-1.5 rounded-md text-[#71717A] hover:bg-[#EFEFED] hover:text-[#18181B]"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="p-6 max-h-[74vh] overflow-y-auto space-y-4 text-[14.5px]">
          {!targetCase.generateNotice ? (
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 flex items-start gap-2.5 text-[14px] text-[#71717A]">
              <AlertCircle className="w-4.5 h-4.5 text-[#DF5A2B] shrink-0 mt-0.5" />
              <div>
                该检查单提交时未勾选生成通知单，当前无已生成的文书。
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] px-3.5 py-2.5 text-[13.5px] text-[#71717A]">
                当前为本地预览模板，暂未接入签章与外部文书通道。
              </div>

              <div className="text-center border-b border-[#E5E5E3] pb-4">
                <div className="text-[13.5px] text-[#71717A]">
                  {isInternal ? '企业内部安全巡查记录' : '监管检查文书（演示）'}
                </div>
                <h3 className="text-[20px] font-bold text-[#18181B] mt-1">
                  {isInternal ? '内部隐患整改通知单' : '现场隐患整改告知书'}
                </h3>
                <div className="text-[13.5px] font-mono text-[#71717A] mt-1 tabular-nums">
                  单号：{targetCase.id} · 生成于 {targetCase.noticeGeneratedAt}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5 text-[14px] bg-[#F7F7F5] rounded-xl p-4 border border-[#E5E5E3]">
                <div>
                  <div className="text-[#71717A] text-[13px]">检查对象</div>
                  <div className="font-medium text-[#18181B] mt-0.5">{targetCase.enterpriseName}</div>
                </div>
                <div>
                  <div className="text-[#71717A] text-[13px]">检查区域 / 单元</div>
                  <div className="font-medium text-[#18181B] mt-0.5">{targetCase.areaOrUnit}</div>
                </div>
                <div>
                  <div className="text-[#71717A] text-[13px]">流转复核部门</div>
                  <div className="font-medium text-[#18181B] mt-0.5">{targetCase.routingTarget}</div>
                </div>
                <div>
                  <div className="text-[#71717A] text-[13px]">登记人与时间</div>
                  <div className="font-medium text-[#18181B] mt-0.5 tabular-nums">
                    {targetCase.inspectorName} · {targetCase.createdAt}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-[14.5px] font-semibold text-[#18181B]">
                  需整改隐患项（共 {confirmedItems.length} 项）
                </div>
                {confirmedItems.length === 0 ? (
                  <div className="text-[14px] text-[#71717A] rounded-xl border border-[#E5E5E3] p-3.5">
                    当前尚无已确认成立的分项（所有分项处于待核查或已排除状态）。
                  </div>
                ) : (
                  confirmedItems.map((it) => (
                    <div key={it.id} className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5 text-[14px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#18181B]">
                          {it.id} · {it.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[12.5px] font-medium shrink-0 ${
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
                      <div className="text-[13px] text-[#71717A] tabular-nums">
                        通知：{it.notifiedAt || '未记录'} ｜ 签收：{it.signedAt || '未签收'} ｜ 整改反馈：{it.rectificationSubmittedAt || '未反馈'} ｜ 复查通过：{it.recheckPassedAt || '未通过'}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="text-[13px] text-[#71717A] border-t border-[#E5E5E3] pt-3">
                如涉及现场紧急险情，请先立即处置并按规定履行报告义务。
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E5E3] px-6 py-3.5 bg-[#FAFAFA]">
          <button
            type="button"
            onClick={() => {
              exportSingleCaseJson(targetCase);
              showToast(`已下载检查单 ${targetCase.id} 结构化 JSON 档案`);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E5E3] bg-white text-[14px] font-medium text-[#18181B] hover:bg-[#EFEFED] cursor-pointer"
          >
            <Download className="w-4 h-4" />
            导出结构化 JSON
          </button>
          <button
            type="button"
            onClick={() => setPreviewNoticeCaseId(null)}
            className="px-4.5 py-2 rounded-lg bg-[#18181B] text-[14px] font-medium text-white hover:bg-[#27272A] cursor-pointer"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};
