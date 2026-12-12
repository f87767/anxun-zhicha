import React from 'react';
import { X, Printer, CheckCircle2, FileText } from 'lucide-react';
import { useApp } from '../store/AppContext';

export const NoticeModal: React.FC = () => {
  const { previewNoticeReportId, setPreviewNoticeReportId, reports, showToast } = useApp();
  if (!previewNoticeReportId) return null;

  const report = reports.find((r) => r.id === previewNoticeReportId);
  if (!report) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      onClick={() => setPreviewNoticeReportId(null)}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#E5E5E3] bg-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E5E3] px-5 py-3.5 bg-[#FAFAFA]">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#DF5A2B]" />
            <span className="text-sm font-semibold text-[#18181B]">《现场隐患整改告知书》PDF 预览</span>
          </div>
          <button
            type="button"
            onClick={() => setPreviewNoticeReportId(null)}
            className="p-1 rounded-md text-[#71717A] hover:bg-[#EFEFED] hover:text-[#18181B]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[72vh] overflow-y-auto space-y-4 text-sm">
          <div className="text-center border-b border-[#E5E5E3] pb-4">
            <div className="text-xs text-[#71717A] tracking-widest">安全生产现场检查文书</div>
            <h3 className="text-lg font-bold text-[#18181B] mt-1">现场隐患整改告知书</h3>
            <div className="text-xs font-mono text-[#71717A] mt-1 tabular-nums">编号：{report.id}</div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs bg-[#F7F7F5] rounded-xl p-3.5 border border-[#E5E5E3]">
            <div>
              <div className="text-[#71717A]">被检查单位</div>
              <div className="font-medium text-[#18181B] mt-0.5">{report.enterpriseName}</div>
            </div>
            <div>
              <div className="text-[#71717A]">检查区域</div>
              <div className="font-medium text-[#18181B] mt-0.5">{report.workshop}</div>
            </div>
            <div>
              <div className="text-[#71717A]">监管归属部门</div>
              <div className="font-medium text-[#18181B] mt-0.5">{report.department}</div>
            </div>
            <div>
              <div className="text-[#71717A]">检查时间与网格</div>
              <div className="font-medium text-[#18181B] mt-0.5 tabular-nums">
                {report.createdAt} · {report.inspectorName}
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[#18181B]">一、现场查明隐患及法规依据</div>
            {report.hazards.map((h) => (
              <div key={h.id} className="rounded-xl border border-[#E5E5E3] p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                      h.level === 'major'
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : 'bg-[#FFF4F0] text-[#DF5A2B]'
                    }`}
                  >
                    {h.level === 'major' ? '重大隐患' : '一般隐患'}
                  </span>
                  <span className="font-medium text-[#18181B] text-xs">
                    {h.index}. {h.title}
                  </span>
                </div>
                <p className="text-xs text-[#71717A] leading-relaxed">现场情况：{h.description}</p>
                <p className="text-xs text-[#18181B]">违反法规：{h.lawCitation}</p>
                <p className="text-xs text-[#18181B]">
                  整改要求：{h.rectificationAdvice}（时限：<span className="font-semibold text-[#DF5A2B]">{h.deadline}</span>）
                </p>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-[#E5E5E3] pt-3 text-xs">
            <div className="text-[#71717A]">企业现场负责人：{report.enterpriseContact}</div>
            <div className="flex items-center gap-1 text-[#16A34A] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {report.noticeSigned ? '已完成电子签收' : '待扫码签收'}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E5E3] px-5 py-3 bg-[#FAFAFA]">
          <button
            type="button"
            onClick={() => {
              showToast('已下载告知书 PDF 文件');
              setPreviewNoticeReportId(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E5E3] bg-white text-xs font-medium text-[#18181B] hover:bg-[#EFEFED]"
          >
            <Printer className="w-3.5 h-3.5" />
            导出 / 打印 PDF
          </button>
          <button
            type="button"
            onClick={() => setPreviewNoticeReportId(null)}
            className="px-4 py-2 rounded-lg bg-[#DF5A2B] text-xs font-medium text-white hover:bg-[#C94B20]"
          >
            关闭预览
          </button>
        </div>
      </div>
    </div>
  );
};
