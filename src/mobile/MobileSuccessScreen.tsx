import React from 'react';
import { ArrowLeft, CheckCircle2, FileText, MessageSquare, Monitor } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { QrCodeSvg } from '../components/QrCodeSvg';

export const MobileSuccessScreen: React.FC = () => {
  const {
    reports,
    lastSubmittedReportId,
    setMobileRoute,
    setPlatform,
    setPcRoute,
    setSelectedReportId,
    setPreviewNoticeReportId,
    showToast,
  } = useApp();

  const report = reports.find((r) => r.id === lastSubmittedReportId) || reports[0];
  const majorCount = report.hazards.filter((h) => h.level === 'major').length;

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5]">
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 h-13 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileRoute('home')}
          className="p-1.5 -ml-1.5 rounded-lg text-[#18181B] hover:bg-[#EFEFED]"
          aria-label="返回"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-semibold text-[#18181B]">上报成功</h1>
        <button
          type="button"
          onClick={() => setMobileRoute('home')}
          className="text-[13px] font-medium text-[#71717A] hover:text-[#18181B]"
        >
          完成
        </button>
      </header>

      {/* Body */}
      <main className="flex-1 px-4 pt-4 pb-28 space-y-3.5">
        {/* Success Hero Card */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] p-4 space-y-4">
          <div className="flex flex-col items-center text-center pt-1">
            <div className="w-11 h-11 rounded-full bg-[#ECFDF5] flex items-center justify-center mb-2.5">
              <CheckCircle2 className="w-6 h-6 text-[#16A34A]" />
            </div>
            <h2 className="text-[16px] font-semibold text-[#18181B]">隐患单已上报并同步监管台账</h2>
            <p className="text-[11.5px] font-mono text-[#71717A] mt-1 tabular-nums">
              单号 {report.id} · 已实时同步至 PC 端台账
            </p>
          </div>

          <div className="border-t border-[#E5E5E3] pt-3 space-y-2.5 text-[12.5px]">
            <div>
              <div className="text-[11px] text-[#71717A]">检查对象</div>
              <div className="text-[#18181B] font-medium mt-0.5">
                {report.enterpriseName} · {report.workshop}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#71717A]">上报归属</div>
              <div className="text-[#18181B] font-medium mt-0.5">{report.department}</div>
            </div>
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[#71717A]">隐患概况</span>
              <div className="flex items-center gap-1.5">
                <span className="text-[#18181B] font-medium tabular-nums">{report.hazards.length} 项隐患</span>
                {majorCount > 0 && (
                  <span className="px-2 py-0.5 rounded-[6px] bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium">
                    含 {majorCount} 项重大
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Direct cross-platform demo jump */}
          <button
            type="button"
            onClick={() => {
              setSelectedReportId(report.id);
              setPcRoute('ledger');
              setPlatform('pc');
            }}
            className="w-full py-2 px-3 rounded-[10px] bg-[#F7F7F5] border border-[#E5E5E3] hover:bg-[#EFEFED] text-[12px] font-medium text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5 text-[#DF5A2B]" />
            <span>去 PC「矿安智查」台账查看该笔实时上报单 →</span>
          </button>
        </section>

        {/* Electronic Notice & QR Sign-Off Card */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-[#18181B]">《现场隐患整改告知书》签收</h3>
            <span className="px-2 py-0.5 rounded-[6px] bg-[#ECFDF5] text-[#16A34A] text-[11px] font-medium shrink-0">
              已生成 PDF
            </span>
          </div>
          <p className="text-[12px] text-[#71717A]">
            请企业现场负责人（{report.enterpriseContact.split('·')[0].trim()}）扫码核验明细并电子签收
          </p>

          <div className="flex flex-col items-center py-1">
            <div className="p-3 rounded-xl border border-[#E5E5E3] bg-white">
              <QrCodeSvg size={136} />
            </div>
            <span className="text-[11px] text-[#71717A] mt-2">支持微信 / 政务端扫码手写电子签名</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPreviewNoticeReportId(report.id)}
              className="h-[42px] rounded-[8px] border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12.5px] font-medium text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#71717A]" />
              <span>预览 PDF 告知书</span>
            </button>
            <button
              type="button"
              onClick={() => showToast(`已向 ${report.enterpriseContact} 发送短信签收链接`)}
              className="h-[42px] rounded-[8px] border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12.5px] font-medium text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#71717A]" />
              <span>短信发送签收链接</span>
            </button>
          </div>
          <p className="text-[11px] text-[#71717A] text-center">
            如负责人暂不在现场，可发送短信链接远程签收留痕
          </p>
        </section>
      </main>

      {/* Sticky Bottom Actions */}
      <footer className="sticky bottom-0 z-20 bg-white border-t border-[#E5E5E3] px-4 py-3 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setMobileRoute('ledger')}
          className="h-[46px] rounded-[12px] border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[13.5px] font-medium text-[#18181B] cursor-pointer"
        >
          查看上报台账
        </button>
        <button
          type="button"
          onClick={() => setMobileRoute('home')}
          className="h-[46px] rounded-[12px] bg-[#DF5A2B] hover:bg-[#C94B20] text-[13.5px] font-semibold text-white cursor-pointer"
        >
          继续排查下一处
        </button>
      </footer>
    </div>
  );
};
