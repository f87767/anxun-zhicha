import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CloudUpload,
  Map,
  Monitor,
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
import { searchKnowledge } from '../services/knowledgeApi';
import { KnowledgeSearchCandidate } from '../types';
import { CaseItemReviewPanel } from '../components/CaseItemReviewPanel';

export const MobileLedgerView: React.FC = () => {
  const {
    cases,
    ledgerFilters,
    setLedgerFilters,
    setSelectedCaseId,
    setMobileRoute,
    setPlatform,
    openEnterpriseMap,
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
      {/* Header & Search (Clean mobile-native layout, wrapped filter chips with ZERO right clipping) */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3">
        <div>
          <h1 className="text-[17px] font-semibold text-[#18181B]">治理台账</h1>
          <p className="text-[12.5px] text-[#71717A] mt-0.5">仅统计已确认成立的隐患项</p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={ledgerFilters.query}
            onChange={(e) => setLedgerFilters((prev) => ({ ...prev, query: e.target.value }))}
            placeholder="搜单号、企业或隐患描述..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] text-[13.5px]"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { k: 'all', l: '全部' },
            { k: 'pending_verify', l: '含待核查' },
            { k: 'confirmed_active', l: '治理中' },
            { k: 'overdue', l: '含逾期' },
            { k: 'closed', l: '已办结' },
          ].map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() =>
                setLedgerFilters((prev) => ({ ...prev, status: f.k as typeof prev.status }))
              }
              className={`px-3 py-1 rounded-full text-[12.5px] font-medium cursor-pointer ${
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

      {/* Crisp 3-Column Mobile Metrics Bar (Zero mid-word wrapping!) */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-3 grid grid-cols-3 divide-x divide-[#E5E5E3] text-center tabular-nums">
        <div className="px-1">
          <div className="text-[12px] text-[#71717A]">检查单办结</div>
          <div className="text-[16px] font-semibold text-[#18181B] mt-0.5">
            {metrics.closedCases}/{metrics.totalCases}
          </div>
        </div>
        <div className="px-1">
          <div className="text-[12px] text-[#71717A]">确认隐患项</div>
          <div className="text-[16px] font-semibold text-[#DF5A2B] mt-0.5">
            {metrics.confirmedHazardItems}
          </div>
        </div>
        <div className="px-1">
          <div className="text-[12px] text-[#71717A]">待核 / 逾期</div>
          <div className="text-[16px] font-semibold mt-0.5">
            <span className="text-[#18181B]">{metrics.pendingVerificationItems}</span>
            <span className="text-[#D4D4D2] mx-1">/</span>
            <span className={metrics.overdueConfirmedItems > 0 ? 'text-[#B91C1C]' : 'text-[#16A34A]'}>
              {metrics.overdueConfirmedItems}
            </span>
          </div>
        </div>
      </div>

      {/* Case List */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-6 text-center text-[13.5px] text-[#71717A]">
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
                className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2 hover:bg-[#FAFAFA] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[12px] text-[#71717A] tabular-nums">{c.id}</span>
                  <div className="flex items-center gap-1.5">
                    {st.hasOverdue && (
                      <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-medium">
                        含逾期
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[12px] font-medium ${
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
                <div className="text-[14.5px] font-semibold text-[#18181B]">
                  {c.enterpriseName} · {c.areaOrUnit}
                </div>
                <div className="text-[12.5px] text-[#71717A] tabular-nums">
                  共 {c.items.length} 项（确认成立 {confirmedCnt} · 待核 {pendingCnt}）· {c.industryLabel}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Light PC Handoff Hint (keeps 390px focused on field inspection) */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-3.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
            <Map className="w-4 h-4 text-[#DF5A2B] shrink-0" />
            企业隐患地图与专业分析
          </div>
          <div className="text-[12px] text-[#71717A] mt-0.5 leading-snug">
            空间图、系统关联、矩阵与 Bowtie/HAZOP 请在 PC 端使用
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setPlatform('pc');
            openEnterpriseMap('map-huasheng', 'spatial');
          }}
          className="px-3 py-1.5 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[12.5px] font-medium text-[#18181B] inline-flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <Monitor className="w-3.5 h-3.5 text-[#DF5A2B]" />
          去 PC 看图
        </button>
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
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-3.5 h-13 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileRoute('ledger')}
          className="inline-flex items-center gap-1 text-[14px] font-medium text-[#18181B] cursor-pointer"
        >
          <ArrowLeft className="w-4.5 h-4.5" /> 返回台账
        </button>
        <span className="font-mono text-[13px] text-[#71717A]">{target.id}</span>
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
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h1 className="text-[17px] font-semibold text-[#18181B]">专业知识库</h1>
          <span className="text-[12.5px] text-[#71717A]">现行法规与标准</span>
        </div>
        <p className="text-[12.5px] text-[#71717A]">
          检索现行安全法规、重大隐患判定标准与现场排查要点
        </p>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜安全生产法、第21号令、粉尘、消防..."
          className="w-full h-10 px-3.5 rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] text-[13.5px]"
        />
      </div>

      <div className="space-y-2.5">
        {items.map((cand) => (
          <article
            key={cand.ref}
            onClick={() => void openKnowledgeCitation(snapshot, cand.ref, q)}
            className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2 hover:bg-[#FAFAFA] cursor-pointer"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[12px] font-medium text-[#DF5A2B] whitespace-nowrap">
                  {cand.code}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[12px] text-[#71717A]">
                  {cand.industryLabel}
                </span>
              </div>
              <div className="text-[12px] text-[#16A34A] leading-snug">{cand.versionLabel}</div>
            </div>
            <div className="text-[14.5px] font-semibold text-[#18181B] leading-snug">{cand.title}</div>
            <div className="text-[13px] text-[#71717A] line-clamp-2 leading-relaxed">{cand.excerpt}</div>
            <div className="text-[13px] text-[#DF5A2B] font-medium inline-flex items-center gap-1 pt-0.5">
              <BookOpen className="w-3.5 h-3.5" /> 查看原文与版本位置 →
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
            <div className="text-[16px] font-semibold text-[#18181B]">陈志明</div>
            <div className="text-[13px] text-[#71717A] mt-0.5">一线安全巡查员 · 华盛安环部</div>
          </div>
          <span className="px-2.5 py-0.5 rounded bg-[#F3F3F1] text-[12px] text-[#71717A]">
            本地演示
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E5E5E3] text-center tabular-nums text-[12.5px]">
          <div>
            <div className="text-[#71717A]">检查单办结</div>
            <div className="font-semibold text-[#18181B] text-[15.5px] mt-0.5">
              {metrics.closedCases}/{metrics.totalCases}
            </div>
          </div>
          <div>
            <div className="text-[#71717A]">确认隐患项</div>
            <div className="font-semibold text-[#DF5A2B] text-[15.5px] mt-0.5">
              {metrics.confirmedHazardItems}
            </div>
          </div>
          <div>
            <div className="text-[#71717A]">隐患项闭环</div>
            <div className="font-semibold text-[#16A34A] text-[15.5px] mt-0.5">
              {metrics.closedConfirmedItems}/{metrics.confirmedHazardItems}
            </div>
          </div>
        </div>
      </div>

      {/* Offline Queue */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#18181B]">离线待同步队列</h2>
          <label className="inline-flex items-center gap-1.5 text-[13px] text-[#18181B] cursor-pointer">
            <input
              type="checkbox"
              checked={offlineMode}
              onChange={(e) => {
                setOfflineMode(e.target.checked);
                showToast(e.target.checked ? '已切换为离线模式' : '已恢复在线模式');
              }}
              className="accent-[#DF5A2B] w-4 h-4"
            />
            离线模式
          </label>
        </div>
        <p className="text-[13px] text-[#71717A] leading-relaxed">
          弱网或离线环境下提交的检查记录会暂存在本机，恢复网络后可一键补传。
        </p>

        {offlineQueue.length === 0 ? (
          <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-4 text-center text-[13px] text-[#71717A]">
            <WifiOff className="w-4.5 h-4.5 mx-auto mb-1 text-[#A1A1AA]" />
            暂无待同步的离线记录
          </div>
        ) : (
          <div className="space-y-2.5">
            {offlineQueue.map((entry) => (
              <div
                key={entry.clientDraftId}
                className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-2 text-[13px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#18181B]">
                    {entry.draft.enterpriseName} · {entry.draft.areaOrUnit}
                  </span>
                  <span className="font-mono text-[12px] text-[#71717A]">{entry.queuedAt}</span>
                </div>
                <div className="text-[#71717A] leading-relaxed">
                  共 {entry.draft.items.length} 项、{entry.draft.evidencePool.length} 份证据：
                  {entry.draft.items.map((i) => i.title || '未命名').join(' / ')}
                </div>
                {entry.syncedCaseId ? (
                  <div className="text-[#16A34A] inline-flex items-center gap-1 text-[13px]">
                    <CheckCircle2 className="w-4 h-4" /> 已同步（{entry.syncedCaseId}）
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => syncOfflineQueuedDraft(entry.clientDraftId)}
                    className="w-full h-10 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4" /> 立即同步至台账
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Subtle local demo note */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl px-4 py-3 text-[12.5px] text-[#71717A] flex items-start gap-2 leading-relaxed">
        <AlertCircle className="w-4 h-4 text-[#A1A1AA] shrink-0 mt-0.5" />
        <span>当前为本地演示版，手机端与电脑端数据保存在本浏览器中，不向外部发送通知。</span>
      </div>
    </div>
  );
};
