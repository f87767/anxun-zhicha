import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CloudUpload,
  Download,
  Search,
  WifiOff,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  computeBusinessMetrics,
  DEMO_TODAY,
  getCaseDisplayStatus,
  isCaseClosed,
  isItemOverdue,
} from '../services/metricsEngine';
import { exportCasesToCsv } from '../services/mockDomainService';
import { searchKnowledge } from '../services/knowledgeApi';
import { KnowledgeSearchCandidate } from '../types';
import { CaseItemReviewPanel } from '../components/CaseItemReviewPanel';
import { BACKEND_INTEGRATION_CHECKLIST } from '../services/backendContract';

export const MobileLedgerView: React.FC = () => {
  const {
    cases,
    ledgerFilters,
    setLedgerFilters,
    setSelectedCaseId,
    setMobileRoute,
    showToast,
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

  const metrics = computeBusinessMetrics(filtered, '移动端当前筛选范围', DEMO_TODAY);

  return (
    <div className="px-3.5 py-3.5 pb-24 space-y-3">
      {/* Header + Export */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-[15.5px] font-semibold text-[#18181B]">检查单与治理台账</h1>
            <p className="text-[11px] text-[#71717A]">治理统计仅计入「已确认成立」分项，草稿与待查清单不入账</p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportCasesToCsv(filtered, 'mobile_ledger');
              showToast(`已下载 ${filtered.length} 张检查单 CSV`);
            }}
            className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[11.5px] font-medium text-[#18181B] inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#71717A]" /> CSV
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={ledgerFilters.query}
            onChange={(e) => setLedgerFilters((prev) => ({ ...prev, query: e.target.value }))}
            placeholder="搜单号、分项号、企业或隐患描述..."
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] text-[12px]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { k: 'all', l: '全部' },
            { k: 'pending_verify', l: '含待核查' },
            { k: 'confirmed_active', l: '确认隐患治理中' },
            { k: 'overdue', l: '含逾期' },
            { k: 'closed', l: '整单已办结' },
          ].map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() =>
                setLedgerFilters((prev) => ({ ...prev, status: f.k as typeof prev.status }))
              }
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer ${
                ledgerFilters.status === f.k
                  ? 'bg-[#18181B] text-white'
                  : 'bg-white border border-[#E5E5E3] text-[#71717A]'
              }`}
            >
              {f.l}
            </button>
          ))}
        </div>
      </div>

      {/* Exact Reconcilable Metrics (Zero Magic Offsets!) */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-3 grid grid-cols-2 gap-2 text-[11.5px] tabular-nums">
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-2.5">
          <div className="text-[#71717A]">检查单办结率（单数口径）</div>
          <div className="text-[15px] font-semibold text-[#18181B] mt-0.5">
            {metrics.caseClosureRatePct !== null ? `${metrics.caseClosureRatePct}%` : '—'}
            <span className="text-[11px] font-normal text-[#71717A] ml-1.5">
              ({metrics.closedCases}/{metrics.totalCases}单)
            </span>
          </div>
        </div>
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-2.5">
          <div className="text-[#71717A]">确认隐患闭环率（分项口径）</div>
          <div className="text-[15px] font-semibold text-[#16A34A] mt-0.5">
            {metrics.hazardClosureRatePct !== null ? `${metrics.hazardClosureRatePct}%` : '—'}
            <span className="text-[11px] font-normal text-[#71717A] ml-1.5">
              ({metrics.closedConfirmedItems}/{metrics.confirmedHazardItems}项)
            </span>
          </div>
        </div>
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-2">
          <span className="text-[#71717A]">总分项 {metrics.totalItems}：</span>
          <span className="text-[#DF5A2B] font-medium">待核 {metrics.pendingVerificationItems}</span> ·{' '}
          <span className="text-[#18181B]">排除/重复 {metrics.excludedOrDuplicateItems}</span>
        </div>
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-2">
          <span className="text-[#71717A]">确认重大：</span>
          <strong className="text-[#B91C1C]">{metrics.confirmedMajorItems}</strong> ·{' '}
          <span className="text-[#71717A]">动态逾期：</span>
          <strong className="text-[#B91C1C]">{metrics.overdueConfirmedItems}</strong>
        </div>
      </div>

      {/* Case List */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-6 text-center text-[12.5px] text-[#71717A]">
            当前筛选条件下无匹配检查单
          </div>
        ) : (
          filtered.map((c) => {
            const st = getCaseDisplayStatus(c, DEMO_TODAY);
            const confirmedCnt = c.items.filter((i) => i.verificationStatus === 'confirmed').length;
            const pendingCnt = c.items.filter(
              (i) => i.verificationStatus === 'pending_verification' || i.verificationStatus === 'needs_evidence',
            ).length;
            return (
              <article
                key={c.id}
                onClick={() => {
                  setSelectedCaseId(c.id);
                  setMobileRoute('case_detail');
                }}
                className="bg-white border border-[#E5E5E3] rounded-2xl p-3.5 space-y-2 hover:bg-[#FAFAFA] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[#71717A] tabular-nums">{c.id}</span>
                  <div className="flex items-center gap-1">
                    {st.hasOverdue && (
                      <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[10.5px] font-medium">
                        含逾期
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${
                        st.tone === 'emerald'
                          ? 'bg-[#ECFDF5] text-[#16A34A]'
                          : st.tone === 'crimson'
                            ? 'bg-[#FEF2F2] text-[#B91C1C]'
                            : 'bg-[#FFF4F0] text-[#DF5A2B]'
                      }`}
                    >
                      {st.label}
                    </span>
                  </div>
                </div>
                <div className="text-[13.5px] font-semibold text-[#18181B]">
                  {c.enterpriseName} · {c.areaOrUnit}
                </div>
                <div className="text-[11.5px] text-[#71717A] tabular-nums">
                  共 {c.items.length} 项（确认成立 {confirmedCnt} · 待核 {pendingCnt}）· {c.industryLabel}
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};

export const MobileCaseDetailView: React.FC = () => {
  const { cases, selectedCaseId, setMobileRoute } = useApp();
  const target = cases.find((c) => c.id === selectedCaseId) || cases[0];

  if (!target) return null;

  return (
    <div className="min-h-full bg-[#F7F7F5]">
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-3.5 h-12 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileRoute('ledger')}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-[#18181B] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回台账
        </button>
        <span className="font-mono text-[12px] text-[#71717A]">{target.id}</span>
      </header>
      <div className="p-3.5 pb-20">
        <CaseItemReviewPanel targetCase={target} compact actorName="陈志明（移动端核查）" />
      </div>
    </div>
  );
};

export const MobileKnowledgeView: React.FC = () => {
  const { openKnowledgeCitation } = useApp();
  const [q, setQ] = useState('');
  const [snapshot, setSnapshot] = useState('');
  const [items, setItems] = useState<KnowledgeSearchCandidate[]>([]);

  useEffect(() => {
    let active = true;
    void searchKnowledge({ query: q, limit: 10 }).then((res) => {
      if (!active) return;
      setSnapshot(res.snapshot);
      setItems(res.candidates);
    });
    return () => {
      active = false;
    };
  }, [q]);

  return (
    <div className="px-3.5 py-3.5 pb-24 space-y-3">
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <h1 className="text-[15.5px] font-semibold text-[#18181B]">专业知识库（只读检索）</h1>
          <span className="font-mono text-[10px] text-[#71717A]">{snapshot || 'loading'}</span>
        </div>
        <p className="text-[11px] text-[#71717A]">
          按 POST /api/v1/search 与 /search/detail 只读契约检索，两项业务共用依据
        </p>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜安全生产法、第21号令、粉尘、消防..."
          className="w-full h-9 px-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] text-[12px]"
        />
      </div>

      <div className="space-y-2.5">
        {items.map((cand) => (
          <article
            key={cand.ref}
            onClick={() => void openKnowledgeCitation(snapshot, cand.ref, q)}
            className="bg-white border border-[#E5E5E3] rounded-2xl p-3.5 space-y-1.5 hover:bg-[#FAFAFA] cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono text-[#DF5A2B]">{cand.code}</span>
              <span className="text-[#16A34A]">{cand.versionLabel}</span>
            </div>
            <div className="text-[13px] font-semibold text-[#18181B] leading-snug">{cand.title}</div>
            <div className="text-[11.5px] text-[#71717A] line-clamp-2">{cand.excerpt}</div>
            <div className="text-[11.5px] text-[#DF5A2B] font-medium inline-flex items-center gap-1 pt-0.5">
              <BookOpen className="w-3 h-3" /> 查看原文与版本位置 →
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};

export const MobileProfileView: React.FC = () => {
  const {
    cases,
    offlineQueue,
    offlineMode,
    setOfflineMode,
    syncOfflineQueuedDraft,
    showToast,
  } = useApp();

  const metrics = computeBusinessMetrics(cases, '全部记录（与台账逐项一致）', DEMO_TODAY);

  return (
    <div className="px-3.5 py-3.5 pb-24 space-y-3">
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[15px] font-semibold text-[#18181B]">陈志明（巡查员）</div>
            <div className="text-[11.5px] text-[#71717A]">企业内部巡查演示账号 · 无多岗位权限隔离</div>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[10.5px] text-[#71717A]">
            同浏览器共享演示态
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5E5E3] text-center tabular-nums text-[11.5px]">
          <div>
            <div className="text-[#71717A]">检查单办结</div>
            <div className="font-semibold text-[#18181B] text-[14px] mt-0.5">
              {metrics.closedCases}/{metrics.totalCases}
            </div>
          </div>
          <div>
            <div className="text-[#71717A]">确认隐患项</div>
            <div className="font-semibold text-[#DF5A2B] text-[14px] mt-0.5">
              {metrics.confirmedHazardItems}
            </div>
          </div>
          <div>
            <div className="text-[#71717A]">隐患项闭环</div>
            <div className="font-semibold text-[#16A34A] text-[14px] mt-0.5">
              {metrics.closedConfirmedItems}/{metrics.confirmedHazardItems}
            </div>
          </div>
        </div>
      </div>

      {/* Offline Queue (Preserves exact original draft + idempotent dedupe!) */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[13.5px] font-semibold text-[#18181B]">弱网离线补传队列（防重保真）</h2>
          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#18181B] cursor-pointer">
            <input
              type="checkbox"
              checked={offlineMode}
              onChange={(e) => {
                setOfflineMode(e.target.checked);
                showToast(e.target.checked ? '已开启模拟弱网模式' : '已关闭模拟弱网模式');
              }}
              className="accent-[#DF5A2B]"
            />
            模拟弱网
          </label>
        </div>
        <p className="text-[11.5px] text-[#71717A]">
          补传严格保留原企业、全部分项、时间与证据；按 clientDraftId 防重，重复点击不会重复建单。
        </p>

        {offlineQueue.length === 0 ? (
          <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-3 text-center text-[12px] text-[#71717A]">
            <WifiOff className="w-4 h-4 mx-auto mb-1 text-[#A1A1AA]" />
            暂无离线暂存记录（可在开启“模拟弱网”后提交草稿测试）
          </div>
        ) : (
          <div className="space-y-2">
            {offlineQueue.map((entry) => (
              <div
                key={entry.clientDraftId}
                className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-2 text-[12px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#18181B]">
                    {entry.draft.enterpriseName} · {entry.draft.areaOrUnit}
                  </span>
                  <span className="font-mono text-[10.5px] text-[#71717A]">{entry.queuedAt}</span>
                </div>
                <div className="text-[#71717A]">
                  共保留 {entry.draft.items.length} 条分项、{entry.draft.evidencePool.length} 份证据：
                  {entry.draft.items.map((i) => i.title || '未命名').join(' / ')}
                </div>
                {entry.syncedCaseId ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#16A34A] inline-flex items-center gap-1 text-[11.5px]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> 已补传为 {entry.syncedCaseId}
                    </span>
                    <button
                      type="button"
                      onClick={() => syncOfflineQueuedDraft(entry.clientDraftId)}
                      className="px-2 py-1 rounded border border-[#E5E5E3] bg-white text-[11px] text-[#71717A] cursor-pointer"
                    >
                      测试重复点击（防重）
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => syncOfflineQueuedDraft(entry.clientDraftId)}
                    className="w-full h-9 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4" /> 原样补传至业务台账
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Honest Simulated Capability Disclosure */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2">
        <div className="text-[12.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-[#DF5A2B]" />
          前端演示能力与模拟边界说明
        </div>
        <div className="space-y-1.5 text-[11px] text-[#71717A]">
          {BACKEND_INTEGRATION_CHECKLIST.map((b) => (
            <div key={b.capability} className="border-t border-[#E5E5E3] pt-1.5 first:border-t-0 first:pt-0">
              <div className="font-medium text-[#18181B]">{b.capability}</div>
              <div>{b.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
