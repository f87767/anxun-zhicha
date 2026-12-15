import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  Database,
  Map,
  Search,
  Wrench,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { FICTIONAL_ENTERPRISES } from '../data/mockData';
import { searchKnowledge } from '../services/knowledgeApi';
import { KnowledgeSearchCandidate } from '../types';
import { ProMethodOverviewPanel } from '../components/IndustryCatalogExplorer';

export const PcEnterpriseScreen: React.FC = () => {
  const {
    selectedEnterpriseId,
    setSelectedEnterpriseId,
    cases,
    setQueryCategory,
    setQueryIndustry,
    setQueryEnterpriseId,
    setUseEnterpriseArchive,
    setPcRoute,
    openValidatedCase,
    setQueryViewMode,
    openEnterpriseMap,
    cancelStaleQueryAndClearConclusion,
  } = useApp();

  const activeEnt =
    FICTIONAL_ENTERPRISES.find((e) => e.id === selectedEnterpriseId) || FICTIONAL_ENTERPRISES[0];
  const relatedCases = cases.filter((c) => c.enterpriseId === activeEnt.id);
  // F02 FIX: Bind map strictly by enterpriseArchive.enterpriseMapId — NEVER guess by industry!
  const enterpriseMapId = activeEnt.enterpriseMapId;

  return (
    <div className="flex h-full overflow-hidden bg-white">
      <div className="w-[300px] shrink-0 border-r border-[#E5E5E3] bg-[#FAFAFA] flex flex-col">
        <div className="p-5 border-b border-[#E5E5E3] bg-white">
          <h2 className="text-[17px] font-semibold text-[#18181B]">企业档案</h2>
          <p className="text-[13.5px] text-[#71717A] mt-1">
            查看企业基础信息、制度及生产台账（当前均为示例企业数据）
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {FICTIONAL_ENTERPRISES.map((ent) => {
            const active = ent.id === activeEnt.id;
            return (
              <button
                key={ent.id}
                type="button"
                onClick={() => setSelectedEnterpriseId(ent.id)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#DF5A2B] bg-[#FFF4F0]'
                    : 'border-[#E5E5E3] bg-white hover:bg-[#F7F7F5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-semibold text-[#18181B] truncate">{ent.name}</span>
                  <span className="font-mono text-[12.5px] text-[#71717A] shrink-0">{ent.archiveCode}</span>
                </div>
                <div className="text-[13.5px] text-[#71717A] mt-1">{ent.industryLabel}</div>
                {ent.hasConflictDemo && (
                  <div className="text-[13px] text-[#B91C1C] mt-1 font-medium">台账材料存在不一致</div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-7 space-y-6">
        <header className="flex items-start justify-between gap-4 border-b border-[#E5E5E3] pb-5 flex-wrap">
          <div>
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-[#DF5A2B]" />
              <h1 className="text-[22px] font-semibold text-[#18181B]">{activeEnt.name}</h1>
              <span className="font-mono text-[13px] px-2.5 py-0.5 rounded bg-[#F3F3F1] text-[#71717A]">
                {activeEnt.archiveCode}
              </span>
            </div>
            <p className="text-[14.5px] text-[#71717A] mt-1.5">
              {activeEnt.address} · 责任联系：{activeEnt.contact} · 内部复核部门：{activeEnt.internalUnit}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {enterpriseMapId ? (
              <button
                type="button"
                onClick={() => openEnterpriseMap(enterpriseMapId, 'spatial')}
                className="h-10 px-4 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[14px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Map className="w-4 h-4 text-[#DF5A2B]" />
                查看企业隐患地图
              </button>
            ) : (
              <span
                className="h-10 px-3.5 rounded-xl border border-dashed border-[#D4D4D2] bg-[#F7F7F5] text-[#71717A] text-[13px] inline-flex items-center gap-1.5"
                title="该企业尚未建立空间与系统对象档案，不会借用同行业其他企业地图"
              >
                <Map className="w-4 h-4 text-[#A1A1AA]" />
                暂未建档企业地图（待补对象清单）
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                cancelStaleQueryAndClearConclusion();
                setUseEnterpriseArchive(true);
                setQueryEnterpriseId(activeEnt.id);
                setQueryIndustry(activeEnt.industry);
                setQueryCategory(activeEnt.industry === 'coal' ? 'enterprise_fact' : 'law');
                setQueryViewMode('ask');
                setPcRoute('query');
              }}
              className="h-10 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[14px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              带入查询分析 <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </header>

        {activeEnt.hasConflictDemo && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 flex items-start gap-2.5 text-[14.5px] text-[#B91C1C] leading-relaxed">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">企业材料存在不一致</div>
              <div className="mt-1">{activeEnt.conflictDescription}</div>
            </div>
          </div>
        )}

        <section className="rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 space-y-2.5">
          <div className="text-[15px] font-semibold text-[#18181B]">
            企业内部安全制度
          </div>
          {activeEnt.enterprisePolicies.map((p, i) => (
            <div key={i} className="text-[14.5px] text-[#52525B] leading-relaxed">
              • {p}
            </div>
          ))}
        </section>

        {activeEnt.monthlyRecords2026 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-[16px] font-semibold text-[#18181B]">
                2026年8—10月产量台账（应急管理部令第21号 · 井工煤矿连续三个自然月 &gt; 30%）
              </h3>
              <span className="text-[13.5px] text-[#71717A] inline-flex items-center gap-1.5">
                <Database className="w-4 h-4 text-[#16A34A]" /> {activeEnt.capacityPeriodNote}
              </span>
            </div>
            <div className="border border-[#E5E5E3] rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse text-[14.5px] tabular-nums">
                <thead>
                  <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[13.5px] text-[#71717A]">
                    <th className="py-3 px-4">自然月</th>
                    <th className="py-3 px-4 text-right">核实自产原煤（万吨）</th>
                    <th className="py-3 px-4">数据来源凭证</th>
                    <th className="py-3 px-4">坐标</th>
                    <th className="py-3 px-4">备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E3]">
                  {activeEnt.monthlyRecords2026.map((r) => (
                    <tr key={r.month} className={r.outputWanTon === null ? 'bg-[#FFF4F0]/60' : ''}>
                      <td className="py-3 px-4 font-medium text-[#18181B]">{r.month}</td>
                      <td className="py-3 px-4 text-right font-semibold text-[#18181B]">
                        {r.outputWanTon !== null ? r.outputWanTon.toFixed(1) : '待补充'}
                      </td>
                      <td className="py-3 px-4 text-[#52525B]">{r.sourceDoc}</td>
                      <td className="py-3 px-4 font-mono text-[13.5px] text-[#71717A]">{r.cellCoord}</td>
                      <td className="py-3 px-4 text-[13.5px] text-[#71717A]">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeEnt.monthlyRecords2025 && (
          <section className="space-y-2 rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] p-5">
            <div className="text-[15px] font-semibold text-[#18181B]">
              2025 年历史产量归档（当时适用应急管理部令第4号）
            </div>
            {activeEnt.monthlyRecords2025.map((r) => (
              <div key={r.month} className="text-[14px] text-[#52525B] tabular-nums leading-relaxed">
                {r.month} · 实产 {r.outputWanTon} 万吨 · {r.sourceDoc}（{r.cellCoord}）— {r.note}
              </div>
            ))}
          </section>
        )}

        <section className="space-y-2.5">
          <h3 className="text-[16px] font-semibold text-[#18181B]">
            本企业检查单（共 {relatedCases.length} 单）
          </h3>
          {relatedCases.length === 0 ? (
            <div className="rounded-2xl border border-[#E5E5E3] p-6 text-center text-[14px] text-[#71717A]">
              该企业暂无已登记检查单
            </div>
          ) : (
            <div className="border border-[#E5E5E3] rounded-2xl divide-y divide-[#E5E5E3]">
              {relatedCases.map((c) => (
                <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-[13.5px] text-[#71717A]">{c.id}</div>
                    <div className="text-[15px] font-medium text-[#18181B] mt-0.5">
                      {c.areaOrUnit}（共 {c.items.length} 项）
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openValidatedCase(c.id, activeEnt.id)}
                    className="text-[14px] font-medium text-[#DF5A2B] hover:underline cursor-pointer"
                  >
                    在核查工作台打开 →
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export const PcKnowledgeScreen: React.FC = () => {
  const { openKnowledgeCitation, runtimeSettings } = useApp();
  const [activeTab, setActiveTab] = useState<'laws' | 'methods'>('laws');
  const [query, setQuery] = useState('');
  const [snapshot, setSnapshot] = useState('');
  const [candidates, setCandidates] = useState<KnowledgeSearchCandidate[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void searchKnowledge(
      { query, limit: 15 },
      { mode: runtimeSettings.mode, apiBase: runtimeSettings.knowledgeApiBase },
    ).then((res) => {
      if (!active) return;
      setSnapshot(res.snapshot);
      setCandidates(res.candidates);
      setSearchError(res.errorMessage || null);
    });
    return () => {
      active = false;
    };
  }, [query, runtimeSettings.mode, runtimeSettings.knowledgeApiBase]);

  return (
    <div className="h-full overflow-y-auto bg-[#F7F7F5] px-7 py-6">
      <div className="max-w-[1220px] mx-auto space-y-5">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div className="space-y-1">
            <h1 className="text-[22px] font-semibold text-[#18181B]">专业知识库</h1>
            <p className="text-[14px] text-[#71717A]">
              检索现行安全生产法规、重大事故隐患判定标准，以及 20 项产品化安全专业分析能力
            </p>
          </div>
          <div className="inline-flex items-center rounded-xl border border-[#E5E5E3] bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('laws')}
              className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'laws'
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              法规与判定标准
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('methods')}
              className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'methods'
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              <Wrench className="w-4 h-4" />
              专业能力总览（20项）
            </button>
          </div>
        </div>

        {activeTab === 'methods' ? (
          <ProMethodOverviewPanel />
        ) : (
          <div className="space-y-5">
            <div className="relative">
              <Search className="w-4.5 h-4.5 text-[#A1A1AA] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="输入法规关键词（如 安全出口、21号令、4号令、粉尘、化工、26860、塔吊）..."
                className="w-full h-12 pl-11 pr-4 rounded-xl border border-[#E5E5E3] bg-white text-[15px]"
              />
            </div>

            {searchError && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#B91C1C] flex items-start gap-2">
                <AlertTriangle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
                <span>{searchError}</span>
              </div>
            )}

            <div className="space-y-4">
              {candidates.map((cand) => (
                <article
                  key={cand.ref}
                  className="rounded-2xl border border-[#E5E5E3] bg-white p-5 space-y-2.5 hover:border-[#D4D4D2]"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-[13.5px] text-[#DF5A2B]">{cand.code}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-[13px] font-medium ${
                          cand.kind === 'major_criterion'
                            ? 'bg-[#FEF2F2] text-[#B91C1C]'
                            : 'bg-[#F3F3F1] text-[#18181B]'
                        }`}
                      >
                        {cand.kind === 'major_criterion' ? '重大事故隐患判定条件' : '法规要求'}
                      </span>
                      <span className="text-[13px] text-[#16A34A]">{cand.versionLabel}</span>
                    </div>
                    <span className="text-[13px] text-[#71717A]">{cand.industryLabel}</span>
                  </div>
                  <h2 className="text-[17px] font-semibold text-[#18181B] leading-snug">{cand.title}</h2>
                  <p className="text-[14.5px] text-[#52525B] leading-relaxed">{cand.excerpt}</p>
                  <div className="pt-3 border-t border-[#E5E5E3] flex items-center justify-between text-[13.5px]">
                    <span className="text-[#71717A]">{cand.authority}</span>
                    <button
                      type="button"
                      onClick={() => void openKnowledgeCitation(snapshot, cand.ref, query)}
                      className="text-[#DF5A2B] font-medium hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4" /> 查看原文详情 →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
