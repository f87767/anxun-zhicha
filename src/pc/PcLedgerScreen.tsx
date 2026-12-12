import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Download,
  FileText,
  Plus,
  Search,
  Send,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { DEFAULT_BOXES, ENTERPRISE_ARCHIVES } from '../data/mockData';

export const PcLedgerScreen: React.FC = () => {
  const {
    reports,
    selectedReportId,
    setSelectedReportId,
    setPcRoute,
    setSelectedEnterpriseId,
    setSelectedKnowledgeId,
    setPreviewNoticeReportId,
    pushReportToPcWorkbench,
    dispatchRecheckToMobile,
    setPlatform,
    setMobileRoute,
    showToast,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'mobile' | 'pc'>('all');
  const [query, setQuery] = useState('');
  const [expertNoteInput, setExpertNoteInput] = useState('');

  const mobileCount = reports.filter((r) => r.source === 'mobile').length;
  const majorPending = reports.filter(
    (r) => r.status !== 'closed' && r.hazards.some((h) => h.level === 'major'),
  ).length;
  const overdueCount = reports.filter((r) => r.status === 'overdue').length;
  const closedCount = reports.filter((r) => r.status === 'closed').length;
  const closeRate = Math.round(((closedCount + 10) / (reports.length + 10)) * 1000) / 10;

  const filtered = reports.filter((r) => {
    if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
    if (statusFilter === 'major' && !r.hazards.some((h) => h.level === 'major')) return false;
    if (
      statusFilter !== 'all' &&
      statusFilter !== 'major' &&
      r.status !== statusFilter
    ) {
      return false;
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        r.id.toLowerCase().includes(q) ||
        r.enterpriseName.toLowerCase().includes(q) ||
        r.workshop.toLowerCase().includes(q) ||
        r.hazards.some((h) => h.title.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const selected = reports.find((r) => r.id === selectedReportId) || filtered[0] || reports[0];
  const linkedEnterprise =
    ENTERPRISE_ARCHIVES.find((e) => e.id === selected?.enterpriseId) || ENTERPRISE_ARCHIVES[0];

  return (
    <div className="flex h-full overflow-hidden bg-white">
      {/* Center Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="px-6 py-4 border-b border-[#E5E5E3] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h1 className="text-[19px] font-semibold text-[#18181B] tracking-tight">
              隐患上报台账与复核调度中心
            </h1>
            <p className="text-[12.5px] text-[#71717A] mt-0.5">
              统一承接移动端「安巡智查」现场随手拍上报与 PC 端核查单，支持一键带入三栏主工作台深度联查
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => showToast(`已导出当前 ${filtered.length} 条隐患台账（Excel）`)}
              className="h-9 px-3.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#71717A]" />
              批量导出台账
            </button>
            <button
              type="button"
              onClick={() => setPcRoute('new_check')}
              className="h-9 px-4 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              新建 PC 排查
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {/* 4-Column Tabular KPI Strip */}
          <section className="grid grid-cols-4 border border-[#E5E5E3] rounded-xl divide-x divide-[#E5E5E3] bg-white">
            <div className="p-4">
              <div className="text-[12px] text-[#71717A]">今日移动上报</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-[24px] font-semibold text-[#18181B] tabular-nums">
                  {14 + mobileCount}
                </span>
                <span className="text-[11.5px] text-[#16A34A] tabular-nums">实时同步中</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-[12px] text-[#71717A]">重大隐患待处置</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-[24px] font-semibold text-[#B91C1C] tabular-nums">{majorPending}</span>
                <span className="text-[11.5px] text-[#B91C1C]">需优先复核</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-[12px] text-[#71717A]">逾期未整改</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-[24px] font-semibold text-[#DF5A2B] tabular-nums">{overdueCount}</span>
                <span className="text-[11.5px] text-[#71717A]">已触发督办</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-[12px] text-[#71717A]">复查闭环率</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-[24px] font-semibold text-[#16A34A] tabular-nums">{closeRate}%</span>
                <span className="text-[11.5px] text-[#71717A]">双端实时归档</span>
              </div>
            </div>
          </section>

          {/* Filter Toolbar */}
          <section className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { key: 'all', label: `全部 (${reports.length})` },
                { key: 'pending_review', label: '待复核' },
                { key: 'major', label: '重大隐患' },
                { key: 'investigating', label: '三栏核查中' },
                { key: 'pending_recheck', label: '待现场复查' },
                { key: 'overdue', label: '已逾期' },
                { key: 'closed', label: '已闭环' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setStatusFilter(t.key)}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium tabular-nums transition-colors cursor-pointer ${
                    statusFilter === t.key
                      ? 'bg-[#18181B] text-white'
                      : 'bg-white border border-[#E5E5E3] text-[#71717A] hover:text-[#18181B] hover:bg-[#F7F7F5]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | 'mobile' | 'pc')}
                className="h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[12.5px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
              >
                <option value="all">来源：全部</option>
                <option value="mobile">移动端随手拍</option>
                <option value="pc">PC 端新建排查</option>
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜单号、企业/矿井、隐患..."
                  className="h-9 w-56 pl-8 pr-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[12.5px] text-[#18181B] focus:bg-white focus:outline-none focus:border-[#18181B]"
                />
              </div>
            </div>
          </section>

          {/* High-Density 1px Hairline Data Table */}
          <section className="border border-[#E5E5E3] rounded-xl overflow-hidden bg-white">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[12px] font-medium text-[#71717A]">
                  <th className="py-2.5 px-4">单号与来源</th>
                  <th className="py-2.5 px-4">企业 / 矿井与位置</th>
                  <th className="py-2.5 px-4">隐患概况与等级</th>
                  <th className="py-2.5 px-4">状态与时限</th>
                  <th className="py-2.5 px-4 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E3] text-[13px]">
                {filtered.map((rep) => {
                  const active = selected?.id === rep.id;
                  const hasMajor = rep.hazards.some((h) => h.level === 'major');
                  const firstH = rep.hazards[0];
                  return (
                    <tr
                      key={rep.id}
                      onClick={() => setSelectedReportId(rep.id)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-[#FFF4F0]/60' : 'hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono text-[12px] font-medium text-[#18181B] tabular-nums">
                          {rep.id}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium ${
                            rep.source === 'mobile'
                              ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                              : 'bg-[#F3F3F1] text-[#71717A]'
                          }`}
                        >
                          {rep.source === 'mobile' ? '移动端随手拍' : 'PC 排查'}
                        </span>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-[#18181B]">{rep.enterpriseName}</div>
                        <div className="text-[12px] text-[#71717A] mt-0.5">
                          {rep.workshop} · {rep.industryLabel}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top max-w-[260px]">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10.5px] font-medium ${
                              hasMajor
                                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                : 'bg-[#FFF4F0] text-[#DF5A2B]'
                            }`}
                          >
                            {hasMajor ? '重大隐患' : '一般隐患'}
                          </span>
                          <span className="text-[#18181B] truncate">{firstH?.title}</span>
                        </div>
                        <div className="text-[11.5px] text-[#71717A] mt-0.5 truncate">
                          {firstH?.lawCitation}
                          {rep.hazards.length > 1 ? ` 等 ${rep.hazards.length} 项` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11.5px] font-medium ${
                            rep.status === 'closed'
                              ? 'bg-[#ECFDF5] text-[#16A34A]'
                              : rep.status === 'overdue'
                                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                : 'bg-[#FFF4F0] text-[#DF5A2B]'
                          }`}
                        >
                          {rep.status === 'closed' ? '• 已复查闭环' : rep.countdownText}
                        </span>
                        <div className="text-[11px] text-[#A1A1AA] mt-1 tabular-nums">{rep.createdAt}</div>
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            pushReportToPcWorkbench(rep.id);
                          }}
                          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#DF5A2B] hover:text-[#C94B20] cursor-pointer"
                        >
                          深度核查 <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      </div>

      {/* Right Inspector Rail (360px, #FAFAFA) */}
      {selected && (
        <aside className="w-[360px] shrink-0 border-l border-[#E5E5E3] bg-[#FAFAFA] flex flex-col overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#E5E5E3] bg-white space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[13px] font-semibold text-[#18181B] tabular-nums">
                {selected.id}
              </span>
              <div className="flex items-center gap-1.5">
                {selected.hazards.some((h) => h.level === 'major') && (
                  <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium">
                    含重大隐患
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#16A34A] text-[11px] font-medium">
                  {selected.noticeSigned ? '已签收告知书' : '待签收'}
                </span>
              </div>
            </div>
            <div className="text-[12px] text-[#71717A]">
              上报人：{selected.inspectorName} · {selected.gridName}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Field Photo Evidence */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#18181B]">现场取证照片（来自移动端）</div>
              <div className="rounded-xl overflow-hidden border border-[#E5E5E3] bg-white">
                <div className="relative aspect-[16/10] bg-[#18181B]">
                  <img src={selected.beforePhoto} alt="现场照片" className="w-full h-full object-cover" />
                  {selected.source === 'mobile' &&
                    DEFAULT_BOXES.map((b) => (
                      <div
                        key={b.id}
                        style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }}
                        className="absolute border-2 border-[#DF5A2B] rounded pointer-events-none"
                      >
                        <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[#DF5A2B] text-white text-[10px]">
                          {b.label}
                        </span>
                      </div>
                    ))}
                </div>
                <div className="px-3 py-2 text-[11.5px] text-[#71717A] tabular-nums">
                  {selected.gpsLocation}
                </div>
              </div>
            </div>

            {/* Linked Enterprise Archive Card */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#18181B]">关联企业档案（企业数据工作台）</div>
              <div className="rounded-xl border border-[#E5E5E3] bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#71717A]" />
                    {linkedEnterprise.name}
                  </span>
                  <span className="font-mono text-[11px] text-[#71717A]">{linkedEnterprise.archiveCode}</span>
                </div>
                <div className="text-[12px] text-[#71717A]">
                  近90天历史隐患 <strong className="text-[#18181B]">{linkedEnterprise.historyCount90d}</strong> 条 ·
                  MCP 档案已关联
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEnterpriseId(linkedEnterprise.id);
                    setPcRoute('enterprise');
                  }}
                  className="text-[12px] font-medium text-[#DF5A2B] hover:underline cursor-pointer"
                >
                  打开企业数据工作台档案 →
                </button>
              </div>
            </div>

            {/* Matched Clauses & 4D References */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#18181B]">初筛法规与四维参考</div>
              <div className="rounded-xl border border-[#E5E5E3] bg-white divide-y divide-[#E5E5E3]">
                {selected.hazards.map((h) => (
                  <div key={h.id} className="p-3 space-y-1">
                    <div className="text-[12.5px] font-medium text-[#18181B]">
                      {h.index}. {h.title}
                    </div>
                    <div className="text-[11.5px] text-[#71717A]">{h.lawCitation}</div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedKnowledgeId(h.knowledgeId);
                          setPcRoute('knowledge_detail');
                        }}
                        className="text-[11px] text-[#DF5A2B] hover:underline cursor-pointer"
                      >
                        查四维知识详情 →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Dispatch Note to Mobile */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#18181B]">下发给移动端的复查备注</div>
              <textarea
                rows={2}
                value={expertNoteInput}
                onChange={(e) => setExpertNoteInput(e.target.value)}
                placeholder={selected.pcExpertNote || '输入复查重点，将实时同步至网格员手机端...'}
                className="w-full rounded-lg border border-[#E5E5E3] bg-white p-2.5 text-[12px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
              />
            </div>
          </div>

          {/* Sticky Inspector Footer */}
          <div className="p-4 border-t border-[#E5E5E3] bg-white space-y-2">
            <button
              type="button"
              onClick={() => pushReportToPcWorkbench(selected.id)}
              className="w-full h-10 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              带入三栏主工作台深度核查 <ArrowRight className="w-4 h-4" />
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  dispatchRecheckToMobile(selected.id, expertNoteInput || undefined);
                  setExpertNoteInput('');
                }}
                className="h-9 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12px] font-medium text-[#18181B] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-[#DF5A2B]" />
                下发复查至手机
              </button>
              <button
                type="button"
                onClick={() => setPreviewNoticeReportId(selected.id)}
                className="h-9 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12px] font-medium text-[#18181B] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#71717A]" />
                告知书 PDF
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedReportId(selected.id);
                setMobileRoute('recheck');
                setPlatform('mobile');
              }}
              className="w-full py-1.5 text-[11.5px] text-[#71717A] hover:text-[#DF5A2B] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              切到移动端查看此单的复查核销视角 →
            </button>
          </div>
        </aside>
      )}
    </div>
  );
};
