import React, { useEffect } from 'react';
import {
  ArrowRight,
  ClipboardList,
  Download,
  FilePlus2,
  Layers,
  ListChecks,
  Map,
  Search,
  Wrench,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { INDUSTRIES } from '../data/mockData';
import {
  computeBusinessMetrics,
  DEMO_TODAY,
  getCaseDisplayStatus,
  isCaseClosed,
  isItemOverdue,
} from '../services/metricsEngine';
import { exportCasesToCsv } from '../services/mockDomainService';
import { CaseItemReviewPanel } from '../components/CaseItemReviewPanel';
import { DualPerspectiveWorkspace } from '../components/DualPerspectiveWorkspace';
import { EnterpriseHazardMap } from '../components/EnterpriseHazardMap';
import { EnterpriseProgramPanel } from '../components/EnterpriseProgramPanel';
import { ProSceneWorkbenchPanel } from '../components/ProAnalysisTools';
import { IndustryKey } from '../types';

export const PcLedgerScreen: React.FC = () => {
  const {
    cases,
    selectedCaseId,
    setSelectedCaseId,
    ledgerFilters,
    setLedgerFilters,
    setPcRoute,
    startDirectDraft,
    showToast,
    ledgerViewMode,
    setLedgerViewMode,
    setWorkbenchViewMode,
    enterprisePrograms,
  } = useApp();

  const filtered = cases.filter((c) => {
    if (ledgerFilters.industry !== 'all' && c.industry !== ledgerFilters.industry) return false;
    const closed = isCaseClosed(c);
    const hasPending = c.items.some(
      (i) => i.verificationStatus === 'pending_verification' || i.verificationStatus === 'needs_evidence',
    );
    const hasConfirmedActive = c.items.some(
      (i) => i.verificationStatus === 'confirmed' && i.governanceStatus !== 'recheck_passed',
    );
    const hasOverdue = c.items.some((i) => isItemOverdue(i, DEMO_TODAY));

    if (ledgerFilters.status === 'closed' && !closed) return false;
    if (ledgerFilters.status === 'open' && closed) return false;
    if (ledgerFilters.status === 'pending_verify' && !hasPending) return false;
    if (ledgerFilters.status === 'confirmed_active' && !hasConfirmedActive) return false;
    if (ledgerFilters.status === 'overdue' && !hasOverdue) return false;

    if (ledgerFilters.query.trim()) {
      const q = ledgerFilters.query.trim().toLowerCase();
      return (
        c.id.toLowerCase().includes(q) ||
        c.enterpriseName.toLowerCase().includes(q) ||
        c.areaOrUnit.toLowerCase().includes(q) ||
        c.items.some((i) => i.title.toLowerCase().includes(q) || i.id.toLowerCase().includes(q))
      );
    }
    return true;
  });

  // CRITICAL BUG FIX #1: Never keep selectedCaseId pointing to a case hidden by current filters!
  useEffect(() => {
    if (filtered.length === 0) {
      if (selectedCaseId !== null) setSelectedCaseId(null);
      return;
    }
    if (!filtered.some((c) => c.id === selectedCaseId)) {
      setSelectedCaseId(filtered[0].id);
    }
  }, [filtered, selectedCaseId, setSelectedCaseId]);

  const activeCase = filtered.find((c) => c.id === selectedCaseId) || null;
  const scopeDesc = `${ledgerFilters.industry === 'all' ? '全部行业' : INDUSTRIES.find((i) => i.key === ledgerFilters.industry)?.label} · 截至 ${DEMO_TODAY}`;
  const metrics = computeBusinessMetrics(filtered, scopeDesc, DEMO_TODAY);

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white">
      {/* Sub-Navigation Bar: 台账列表 | 企业隐患地图 | 企业专项治理 */}
      <div className="bg-white border-b border-[#E5E5E3] px-6 py-2.5 flex items-center justify-between gap-3 shrink-0 flex-wrap">
        <div className="inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-1">
          <button
            type="button"
            onClick={() => setLedgerViewMode('list')}
            className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              ledgerViewMode === 'list'
                ? 'bg-white text-[#18181B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <ClipboardList className="w-4 h-4 text-[#DF5A2B]" />
            台账列表
          </button>
          <button
            type="button"
            onClick={() => setLedgerViewMode('map')}
            className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              ledgerViewMode === 'map'
                ? 'bg-white text-[#18181B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <Map className="w-4 h-4 text-[#DF5A2B]" />
            企业隐患地图
          </button>
          <button
            type="button"
            onClick={() => setLedgerViewMode('programs')}
            className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              ledgerViewMode === 'programs'
                ? 'bg-white text-[#18181B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <Layers className="w-4 h-4 text-[#DF5A2B]" />
            企业专项治理
            <span className="px-1.5 py-0.2 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[11.5px] font-semibold tabular-nums">
              {enterprisePrograms.length}
            </span>
          </button>
        </div>

        <span className="text-[12.5px] text-[#71717A]">
          统计范围按唯一分项编号汇总，台账、企业地图与专项治理实时同步
        </span>
      </div>

      {ledgerViewMode === 'map' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <EnterpriseHazardMap />
        </div>
      ) : ledgerViewMode === 'programs' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <EnterpriseProgramPanel />
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 overflow-hidden bg-white">
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="px-7 py-5 border-b border-[#E5E5E3] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h1 className="text-[22px] font-semibold text-[#18181B]">治理台账</h1>
            <p className="text-[14px] text-[#71717A] mt-1">
              汇总检查单进度与确认成立的隐患治理情况
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                exportCasesToCsv(filtered, 'pc_governance_ledger');
                showToast(`已导出 ${filtered.length} 张检查单 CSV`);
              }}
              className="h-10 px-4 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[14px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#71717A]" />
              导出 CSV
            </button>
            <button
              type="button"
              onClick={() => startDirectDraft('confirmed')}
              className="h-10 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[14px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              直接登记已查明隐患
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
          <section className="space-y-2">
            <div className="text-[13.5px] text-[#71717A] tabular-nums">
              统计范围：{metrics.scopeLabel}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E5E5E3] rounded-2xl divide-x divide-[#E5E5E3] bg-white tabular-nums">
              <div className="p-4">
                <div className="text-[13.5px] text-[#71717A]">检查单办结率</div>
                <div className="flex items-baseline gap-2 mt-1.5">
                  <span className="text-[26px] font-semibold text-[#18181B]">
                    {metrics.caseClosureRatePct !== null ? `${metrics.caseClosureRatePct}%` : '—'}
                  </span>
                  <span className="text-[14px] text-[#71717A]">
                    {metrics.closedCases} / {metrics.totalCases} 单
                  </span>
                </div>
              </div>
              <div className="p-4">
                <div className="text-[13.5px] text-[#71717A]">确认隐患闭环率</div>
                <div className="flex items-baseline gap-2 mt-1.5">
                  <span className="text-[26px] font-semibold text-[#16A34A]">
                    {metrics.hazardClosureRatePct !== null ? `${metrics.hazardClosureRatePct}%` : '—'}
                  </span>
                  <span className="text-[14px] text-[#71717A]">
                    {metrics.closedConfirmedItems} / {metrics.confirmedHazardItems} 项
                  </span>
                </div>
              </div>
              <div className="p-4">
                <div className="text-[13.5px] text-[#71717A]">检查项分布（共 {metrics.totalItems} 项）</div>
                <div className="text-[14.5px] text-[#18181B] mt-2 space-x-2.5">
                  <span>
                    待核 <strong className="text-[#DF5A2B]">{metrics.pendingVerificationItems}</strong>
                  </span>
                  <span>
                    确认 <strong className="text-[#18181B]">{metrics.confirmedHazardItems}</strong>
                  </span>
                  <span>
                    排除/重复 <strong className="text-[#71717A]">{metrics.excludedOrDuplicateItems}</strong>
                  </span>
                </div>
              </div>
              <div className="p-4">
                <div className="text-[13.5px] text-[#71717A]">重大隐患与逾期</div>
                <div className="text-[14.5px] text-[#18181B] mt-2 space-x-3">
                  <span>
                    重大 <strong className="text-[#B91C1C]">{metrics.confirmedMajorItems}</strong> 项
                  </span>
                  <span>
                    逾期 <strong className="text-[#B91C1C]">{metrics.overdueConfirmedItems}</strong> 项
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Filter Toolbar */}
          <section className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {[
                { k: 'all', l: '全部检查单' },
                { k: 'pending_verify', l: '含待核查/补证' },
                { k: 'confirmed_active', l: '含未闭环确认隐患' },
                { k: 'overdue', l: '含逾期项' },
                { k: 'closed', l: '整单已办结' },
              ].map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() =>
                    setLedgerFilters((prev) => ({ ...prev, status: t.k as typeof prev.status }))
                  }
                  className={`px-3.5 py-2 rounded-xl text-[14px] font-medium cursor-pointer ${
                    ledgerFilters.status === t.k
                      ? 'bg-[#18181B] text-white'
                      : 'bg-white border border-[#E5E5E3] text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {t.l}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <select
                value={ledgerFilters.industry}
                onChange={(e) =>
                  setLedgerFilters((prev) => ({
                    ...prev,
                    industry: e.target.value as 'all' | IndustryKey,
                  }))
                }
                className="h-10 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[14px]"
              >
                <option value="all">全部行业</option>
                {INDUSTRIES.map((i) => (
                  <option key={i.key} value={i.key}>
                    {i.label}
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={ledgerFilters.query}
                  onChange={(e) => setLedgerFilters((prev) => ({ ...prev, query: e.target.value }))}
                  placeholder="搜单号、分项号、企业..."
                  className="h-10 w-60 pl-9 pr-3.5 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[14px]"
                />
              </div>
            </div>
          </section>

          {/* Table */}
          <section className="border border-[#E5E5E3] rounded-2xl overflow-x-auto bg-white">
            {filtered.length === 0 ? (
              <div className="p-12 text-center text-[15px] text-[#71717A]">
                暂无符合条件的检查单
              </div>
            ) : (
              <table className="w-full min-w-[780px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[13.5px] font-medium text-[#71717A]">
                    <th className="py-3 px-4">检查单号与主体</th>
                    <th className="py-3 px-4">企业与区域</th>
                    <th className="py-3 px-4">检查项明细</th>
                    <th className="py-3 px-4">整单状态</th>
                    <th className="py-3 px-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E3] text-[14.5px]">
                  {filtered.map((c) => {
                    const selected = activeCase?.id === c.id;
                    const st = getCaseDisplayStatus(c, DEMO_TODAY);
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedCaseId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-[#FFF4F0]/60' : 'hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-mono text-[14px] font-medium text-[#18181B] tabular-nums">{c.id}</div>
                          <div className="text-[13px] text-[#71717A] mt-1">
                            {c.subjectMode === 'enterprise_internal' ? '企业内部巡查' : '监管检查'} · {c.industryLabel}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-medium text-[#18181B]">{c.enterpriseName}</div>
                          <div className="text-[13.5px] text-[#71717A] mt-0.5">{c.areaOrUnit}</div>
                        </td>
                        <td className="py-3.5 px-4 align-top space-y-1.5">
                          {c.items.map((it) => (
                            <div key={it.id} className="flex items-center gap-2 text-[14px]">
                              <span className="font-mono text-[13px] text-[#71717A]">{it.seq}.</span>
                              <span
                                className={`px-2 py-0.5 rounded text-[12.5px] font-medium shrink-0 ${
                                  it.verificationStatus === 'confirmed'
                                    ? it.severity === 'major'
                                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                      : 'bg-[#FFF4F0] text-[#DF5A2B]'
                                    : it.verificationStatus === 'excluded' || it.verificationStatus === 'duplicate'
                                      ? 'bg-[#F3F3F1] text-[#71717A]'
                                      : 'bg-[#FFF4F0] text-[#DF5A2B]'
                                }`}
                              >
                                {it.verificationStatus === 'confirmed'
                                  ? it.severity === 'major'
                                    ? '确认·重大'
                                    : '确认·一般'
                                  : it.verificationStatus === 'excluded'
                                    ? '已排除'
                                    : it.verificationStatus === 'duplicate'
                                      ? '重复'
                                      : '待核查'}
                              </span>
                              <span className="text-[#18181B] truncate max-w-[280px]">{it.title}</span>
                            </div>
                          ))}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-md text-[13px] font-medium ${
                              st.tone === 'emerald'
                                ? 'bg-[#ECFDF5] text-[#16A34A]'
                                : st.tone === 'crimson'
                                  ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                  : 'bg-[#FFF4F0] text-[#DF5A2B]'
                            }`}
                          >
                            {st.label}
                          </span>
                          {st.hasOverdue && (
                            <div className="text-[13px] text-[#B91C1C] mt-1 font-medium">含逾期分项</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCaseId(c.id);
                              setWorkbenchViewMode('cases');
                              setPcRoute('workbench');
                            }}
                            className="inline-flex items-center gap-1 text-[14px] font-medium text-[#DF5A2B] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            进入核查工作台 <ArrowRight className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>

      {/* Right Selected Case Quick Summary */}
      <aside className="w-[356px] shrink-0 border-l border-[#E5E5E3] bg-[#FAFAFA] flex flex-col overflow-hidden">
        {!activeCase ? (
          <div className="p-6 text-center text-[14px] text-[#71717A] my-auto">
            当前筛选结果为空，无选中检查单。
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[14px]">
            <div className="space-y-1.5 border-b border-[#E5E5E3] pb-4">
              <div className="font-mono text-[13.5px] font-semibold text-[#18181B]">{activeCase.id}</div>
              <div className="font-semibold text-[16px] text-[#18181B]">{activeCase.enterpriseName}</div>
              <div className="text-[14px] text-[#52525B]">{activeCase.areaOrUnit}</div>
              <div className="text-[13.5px] text-[#71717A]">流转目标：{activeCase.routingTarget}</div>
            </div>

            <div className="space-y-2.5">
              <div className="font-semibold text-[15px] text-[#18181B]">本单检查项（{activeCase.items.length}项）</div>
              {activeCase.items.map((it) => {
                const verLabel =
                  it.verificationStatus === 'confirmed'
                    ? '已确认成立'
                    : it.verificationStatus === 'excluded'
                      ? '已排除'
                      : it.verificationStatus === 'duplicate'
                        ? '重复线索'
                        : it.verificationStatus === 'needs_evidence'
                          ? '需补证'
                          : '待核查';
                const sevLabel =
                  it.severity === 'major'
                    ? '重大隐患'
                    : it.severity === 'general'
                      ? '一般隐患'
                      : '级别待定';
                const govLabel =
                  it.governanceStatus === 'recheck_passed'
                    ? '复查通过'
                    : it.governanceStatus === 'submitted_for_recheck'
                      ? '待复查'
                      : it.governanceStatus === 'returned'
                        ? '退回重改'
                        : it.governanceStatus === 'rectifying'
                          ? '整改中'
                          : '未入整改';
                return (
                  <div key={it.id} className="rounded-xl border border-[#E5E5E3] bg-white p-3.5 space-y-1.5">
                    <div className="font-mono text-[13px] text-[#71717A]">{it.id}</div>
                    <div className="font-medium text-[14.5px] text-[#18181B] leading-snug">{it.title}</div>
                    <div className="text-[13px] text-[#71717A]">
                      {verLabel} ｜ {sevLabel} ｜ {govLabel}
                    </div>
                    {it.missingConditions.length > 0 && (
                      <div className="text-[13px] text-[#B91C1C]">待补：{it.missingConditions[0]}</div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setWorkbenchViewMode('cases');
                setPcRoute('workbench');
              }}
              className="w-full h-11 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              进入核查工作台 <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>
        </div>
      )}
    </div>
  );
};

export const PcWorkbenchScreen: React.FC = () => {
  const {
    cases,
    selectedCaseId,
    setSelectedCaseId,
    caseLinkError,
    clearCaseLinkError,
    workbenchViewMode,
    setWorkbenchViewMode,
  } = useApp();
  // F03 FIX: STRICTLY match selectedCaseId — NEVER silently fall back to another enterprise's cases[0]!
  const matchedCase = selectedCaseId ? cases.find((c) => c.id === selectedCaseId) || null : cases[0] || null;
  const activeCase = caseLinkError ? null : matchedCase;

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white">
      {/* Sub-Navigation Bar: 检查单逐项核查 (Default!) | 专业场景与分析工具 */}
      <div className="bg-white border-b border-[#E5E5E3] px-5 py-2 flex items-center justify-between gap-3 shrink-0 flex-wrap">
        <div className="inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-1">
          <button
            type="button"
            onClick={() => setWorkbenchViewMode('cases')}
            className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              workbenchViewMode === 'cases'
                ? 'bg-white text-[#18181B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <ListChecks className="w-4 h-4 text-[#DF5A2B]" />
            检查单逐项核查（{cases.length}）
          </button>
          <button
            type="button"
            onClick={() => setWorkbenchViewMode('pro_scene')}
            className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              workbenchViewMode === 'pro_scene'
                ? 'bg-white text-[#18181B] border border-[#E5E5E3]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <Wrench className="w-4 h-4 text-[#DF5A2B]" />
            专业分析工具与行业示范
          </button>
        </div>
        <span className="text-[12.5px] text-[#71717A]">
          按当前检查事项开展逐项核查与专业分析，保存结果实时同步台账与企业地图
        </span>
      </div>

      {workbenchViewMode === 'pro_scene' ? (
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#F7F7F5] px-5 py-4">
          <div className="max-w-[1320px] mx-auto">
            <ProSceneWorkbenchPanel />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 overflow-hidden bg-white">
          {/* Left Case Selector Column */}
          <div className="w-[290px] shrink-0 border-r border-[#E5E5E3] bg-[#FAFAFA] flex flex-col">
            <div className="p-4 border-b border-[#E5E5E3] bg-white">
              <h2 className="text-[16px] font-semibold text-[#18181B]">检查事项</h2>
              <p className="text-[12.5px] text-[#71717A] mt-0.5">
                选择检查单，逐项开展核查、补证与复查
              </p>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {cases.map((c) => {
                const active = activeCase?.id === c.id;
                const st = getCaseDisplayStatus(c, DEMO_TODAY);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      clearCaseLinkError();
                      setSelectedCaseId(c.id);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                      active
                        ? 'border-[#DF5A2B] bg-[#FFF4F0]'
                        : 'border-[#E5E5E3] bg-white hover:bg-[#F7F7F5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] text-[#71717A]">{c.id}</span>
                      <span className="text-[12px] font-medium text-[#DF5A2B]">{st.label}</span>
                    </div>
                    <div className="text-[14px] font-semibold text-[#18181B] truncate">
                      {c.enterpriseName}
                    </div>
                    <div className="text-[12.5px] text-[#71717A] truncate">
                      {c.areaOrUnit} · {c.items.length}项
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Full Per-Item Review & Recheck Workspace (with Dual-Perspective Toggle!) */}
          <div className="flex-1 min-w-0 overflow-hidden bg-[#F7F7F5]">
            {caseLinkError || (selectedCaseId && !matchedCase) ? (
              <div className="h-full overflow-y-auto p-5">
                <div className="max-w-[680px] mx-auto my-12 rounded-2xl border border-[#FECACA] bg-white p-6 space-y-3 text-center">
                  <div className="text-[16px] font-semibold text-[#B91C1C]">
                    关联检查单不可用或不存在
                  </div>
                  <p className="text-[13.5px] text-[#52525B] leading-relaxed">
                    {caseLinkError ||
                      `未能匹配检查单编号 ${selectedCaseId}。为防止误改其他企业记录，系统已阻止自动回落至首条检查单。`}
                  </p>
                  {cases[0] && (
                    <button
                      type="button"
                      onClick={() => {
                        clearCaseLinkError();
                        setSelectedCaseId(cases[0].id);
                      }}
                      className="h-9.5 px-4 rounded-xl bg-[#18181B] text-white text-[13.5px] font-medium cursor-pointer"
                    >
                      手动查看全部检查单首项（{cases[0].id}）
                    </button>
                  )}
                </div>
              </div>
            ) : !activeCase ? (
              <div className="text-center text-[15px] text-[#71717A] py-20">暂无可核查的检查单</div>
            ) : (
              <DualPerspectiveWorkspace mode="case" targetCase={activeCase}>
                <div className="p-5 max-w-[1060px] mx-auto">
                  <CaseItemReviewPanel
                    key={activeCase.id}
                    targetCase={activeCase}
                    actorName="张工（专业复核员）"
                  />
                </div>
              </DualPerspectiveWorkspace>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
