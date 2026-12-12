import React, { useState } from 'react';
import { ArrowLeft, Camera, CheckCircle2, ChevronDown, ChevronRight, Search } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { INDUSTRIES } from '../data/mockData';

export const MobileLedgerScreen: React.FC = () => {
  const { industry, reports, setSelectedReportId, setMobileRoute } = useApp();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [query, setQuery] = useState('');

  const currentInd = INDUSTRIES.find((i) => i.key === industry) || INDUSTRIES[0];

  const counts = {
    all: reports.length,
    pending_recheck: reports.filter((r) => r.status === 'pending_recheck' || r.status === 'pending_review').length,
    overdue: reports.filter((r) => r.status === 'overdue').length,
    closed: reports.filter((r) => r.status === 'closed').length,
  };

  const filtered = reports.filter((r) => {
    const matchText =
      !query.trim() ||
      r.enterpriseName.includes(query.trim()) ||
      r.workshop.includes(query.trim()) ||
      r.id.toLowerCase().includes(query.trim().toLowerCase());
    if (!matchText) return false;
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending_recheck') {
      return r.status === 'pending_recheck' || r.status === 'pending_review' || r.status === 'investigating';
    }
    return r.status === statusFilter;
  });

  const majorTotal = reports.reduce(
    (sum, r) => sum + r.hazards.filter((h) => h.level === 'major').length,
    0,
  );

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5]">
      {/* Sticky Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 pt-3 pb-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h1 className="text-[16px] font-semibold text-[#18181B]">上报台账</h1>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#E5E5E3] text-[12px] text-[#18181B]">
            {currentInd.label} <ChevronDown className="w-3 h-3 text-[#71717A]" />
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜企业名称、车间或单号..."
            className="w-full h-9 pl-9 pr-3 rounded-[10px] bg-[#F7F7F5] border border-[#E5E5E3] text-[12.5px] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { key: 'all', label: `全部 ${counts.all}` },
            { key: 'pending_recheck', label: `待复核/复查 ${counts.pending_recheck}` },
            { key: 'overdue', label: `逾期预警 ${counts.overdue}` },
            { key: 'closed', label: `已闭环 ${counts.closed}` },
          ].map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`shrink-0 px-3 py-1 rounded-full text-[12px] font-medium tabular-nums transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#18181B] text-white'
                    : 'bg-white border border-[#E5E5E3] text-[#71717A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 px-4 pt-3.5 pb-24 space-y-3">
        {/* Compact 3-Column KPI Strip */}
        <section className="bg-white border border-[#E5E5E3] rounded-[12px] grid grid-cols-3 divide-x divide-[#E5E5E3] py-2.5 text-center">
          <div>
            <div className="text-[11px] text-[#71717A]">累计上报</div>
            <div className="text-[17px] font-semibold text-[#18181B] tabular-nums mt-0.5">{reports.length}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#71717A]">重大隐患</div>
            <div className="text-[17px] font-semibold text-[#B91C1C] tabular-nums mt-0.5">{majorTotal}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#71717A]">待复查/核销</div>
            <div className="text-[17px] font-semibold text-[#DF5A2B] tabular-nums mt-0.5">
              {counts.pending_recheck + counts.overdue}
            </div>
          </div>
        </section>

        {/* Ledger Cards */}
        <div className="space-y-2.5">
          {filtered.map((rep) => {
            const hasMajor = rep.hazards.some((h) => h.level === 'major');
            const isClosed = rep.status === 'closed';
            const isOverdue = rep.status === 'overdue';
            return (
              <article
                key={rep.id}
                onClick={() => {
                  setSelectedReportId(rep.id);
                  setMobileRoute('recheck');
                }}
                className={`bg-white border border-[#E5E5E3] rounded-[16px] p-3.5 space-y-2 hover:bg-[#FAFAFA] transition-colors cursor-pointer ${
                  hasMajor && !isClosed ? 'border-l-[3px] border-l-[#DF5A2B]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-[#71717A] tabular-nums">{rep.id}</span>
                  <span
                    className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium ${
                      isClosed
                        ? 'bg-[#ECFDF5] text-[#16A34A]'
                        : isOverdue || hasMajor
                          ? 'bg-[#FEF2F2] text-[#B91C1C]'
                          : 'bg-[#FFF4F0] text-[#DF5A2B]'
                    }`}
                  >
                    {isClosed ? '• 已闭环' : rep.countdownText}
                  </span>
                </div>

                <div>
                  <h3 className="text-[14px] font-semibold text-[#18181B] leading-snug">
                    {rep.enterpriseName} · {rep.workshop}
                  </h3>
                  <p className="text-[12px] text-[#71717A] mt-0.5 line-clamp-1">
                    {rep.hazards.map((h) => h.title).join('、')}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#E5E5E3] flex items-center justify-between text-[11.5px]">
                  <span className="text-[#71717A]">
                    {rep.source === 'pc'
                      ? '来源：PC 工作台'
                      : rep.status === 'investigating'
                        ? '已同步 PC 深度核查中'
                        : rep.gridName}
                  </span>
                  <span className="text-[#DF5A2B] font-medium inline-flex items-center">
                    {isClosed ? '查看归档' : '去复查核销'} <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
};

export const MobileRecheckScreen: React.FC = () => {
  const { reports, selectedReportId, setMobileRoute, completeMobileRecheck, showToast } = useApp();
  const report = reports.find((r) => r.id === selectedReportId) || reports[0];
  const primaryHazard = report.hazards[0];
  const isClosed = report.status === 'closed';
  const [retaken, setRetaken] = useState(false);

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5]">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 h-13 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileRoute('ledger')}
          className="p-1.5 -ml-1.5 rounded-lg text-[#18181B] hover:bg-[#EFEFED]"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-semibold text-[#18181B]">隐患复查核销</h1>
        <span className="text-[11.5px] font-mono text-[#71717A] tabular-nums">{report.id.slice(-7)}</span>
      </header>

      <main className="flex-1 px-4 pt-3.5 pb-28 space-y-3.5">
        {/* Hazard Overview Card */}
        <section className="bg-white border border-[#E5E5E3] border-l-[3px] border-l-[#DF5A2B] rounded-[16px] p-4 space-y-2.5">
          <div className="flex items-center flex-wrap gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium ${
                primaryHazard?.level === 'major'
                  ? 'bg-[#FEF2F2] text-[#B91C1C]'
                  : 'bg-[#FFF4F0] text-[#DF5A2B]'
              }`}
            >
              {primaryHazard?.level === 'major' ? '重大隐患' : '一般隐患'}
            </span>
            <span className="px-2 py-0.5 rounded-[6px] bg-[#F3F3F1] border border-[#E5E5E3] text-[11px] text-[#71717A]">
              {isClosed ? '双端已闭环归档' : '已同步 PC 工作台复核'}
            </span>
          </div>

          <h2 className="text-[14.5px] font-semibold text-[#18181B] leading-snug">
            ① {primaryHazard?.title}
          </h2>
          <div className="text-[12px] text-[#71717A] space-y-0.5">
            <div>
              {report.enterpriseName} · {report.workshop}
            </div>
            <div>{primaryHazard?.lawCitation}</div>
          </div>

          {report.pcExpertNote && (
            <div className="rounded-[10px] bg-[#F7F7F5] border border-[#E5E5E3] p-3 text-[12px] text-[#18181B] leading-relaxed">
              {report.pcExpertNote}
            </div>
          )}
        </section>

        {/* Before vs After Photo Comparison Card */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-[#18181B]">整改前后现场对比</h3>
            <button
              type="button"
              onClick={() => {
                setRetaken(true);
                showToast('已重新拍摄复查实景图并完成智能比对');
              }}
              className="inline-flex items-center gap-1 text-[12px] text-[#DF5A2B] font-medium cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              {retaken ? '已更新复查图' : '重新拍复查图'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="relative aspect-[4/3] rounded-[10px] overflow-hidden border border-[#E5E5E3] bg-[#18181B]">
              <img src={report.beforePhoto} alt="整改前现场" className="w-full h-full object-cover" />
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-medium">
                整改前
              </span>
              <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[9.5px] px-1.5 py-0.5 tabular-nums">
                12-12 19:52
              </span>
            </div>

            <div className="relative aspect-[4/3] rounded-[10px] overflow-hidden border border-[#E5E5E3] bg-[#18181B]">
              <img
                src={report.afterPhoto || '/images/workshop-after.jpg'}
                alt="整改后现场"
                className="w-full h-full object-cover"
              />
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#16A34A] text-white text-[10px] font-medium">
                整改后
              </span>
              <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[9.5px] px-1.5 py-0.5 tabular-nums">
                {retaken ? '刚刚实拍' : '12-13 09:15'}
              </span>
            </div>
          </div>

          <div className="rounded-[10px] bg-[#ECFDF5] border border-[#BBF7D0] px-3 py-2.5 flex items-start gap-2 text-[12px] text-[#15803D]">
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
            <span>智能比对通过 · 原堆放纸箱已彻底清理，安全出口及疏散通道畅通无阻</span>
          </div>
        </section>

        {/* Closed-Loop Timeline */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] p-4 space-y-3">
          <h3 className="text-[14px] font-semibold text-[#18181B]">双端闭环流转记录</h3>
          <ol className="relative border-l border-[#E5E5E3] ml-2 space-y-3 pl-4">
            {report.timeline.map((ev, idx) => (
              <li key={idx} className="relative">
                <span
                  className={`absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full ${
                    ev.active
                      ? 'bg-[#DF5A2B] ring-4 ring-[#FFF4F0]'
                      : ev.done
                        ? 'bg-[#16A34A]'
                        : 'bg-white border-2 border-[#D4D4D2]'
                  }`}
                />
                <div className="text-[11px] font-mono text-[#71717A] tabular-nums">{ev.time}</div>
                <div className="text-[12.5px] text-[#18181B] leading-snug mt-0.5">{ev.text}</div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      {/* Bottom Action Bar */}
      {!isClosed && (
        <footer className="sticky bottom-0 z-20 bg-white border-t border-[#E5E5E3] px-4 py-3 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => completeMobileRecheck(report.id, false)}
            className="h-[46px] px-4 rounded-[12px] border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[13px] font-medium text-[#18181B] shrink-0 cursor-pointer"
          >
            退回重改
          </button>
          <button
            type="button"
            onClick={() => completeMobileRecheck(report.id, true)}
            className="flex-1 h-[46px] rounded-[12px] bg-[#DF5A2B] hover:bg-[#C94B20] text-[13.5px] font-semibold text-white cursor-pointer"
          >
            确认复查通过并核销
          </button>
        </footer>
      )}
    </div>
  );
};
