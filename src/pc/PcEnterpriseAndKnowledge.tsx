import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  Database,
  Search,
  Server,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { FICTIONAL_ENTERPRISES } from '../data/mockData';
import { searchKnowledge } from '../services/knowledgeApi';
import { KnowledgeSearchCandidate } from '../types';
import { BACKEND_INTEGRATION_CHECKLIST } from '../services/backendContract';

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
    setSelectedCaseId,
    cancelStaleQueryAndClearConclusion,
  } = useApp();

  const activeEnt =
    FICTIONAL_ENTERPRISES.find((e) => e.id === selectedEnterpriseId) || FICTIONAL_ENTERPRISES[1];
  const relatedCases = cases.filter((c) => c.enterpriseId === activeEnt.id);

  return (
    <div className="flex h-full overflow-hidden bg-white">
      <div className="w-[300px] shrink-0 border-r border-[#E5E5E3] bg-[#FAFAFA] flex flex-col">
        <div className="p-4 border-b border-[#E5E5E3] bg-white">
          <h2 className="text-[15px] font-semibold text-[#18181B]">企业档案（按需事实来源）</h2>
          <p className="text-[11.5px] text-[#71717A] mt-0.5">
            全部为虚构演示样例企业，不得用真实企业名称拼接未经核实的重大事故隐患案例
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {FICTIONAL_ENTERPRISES.map((ent) => {
            const active = ent.id === activeEnt.id;
            return (
              <button
                key={ent.id}
                type="button"
                onClick={() => setSelectedEnterpriseId(ent.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#DF5A2B] bg-[#FFF4F0]'
                    : 'border-[#E5E5E3] bg-white hover:bg-[#F7F7F5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#18181B] truncate">{ent.name}</span>
                  <span className="font-mono text-[10.5px] text-[#71717A] shrink-0">{ent.archiveCode}</span>
                </div>
                <div className="text-[11.5px] text-[#71717A] mt-0.5">{ent.industryLabel}</div>
                {ent.hasConflictDemo && (
                  <div className="text-[11px] text-[#B91C1C] mt-1 font-medium">存在台账材料矛盾样例</div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        <header className="flex items-start justify-between gap-4 border-b border-[#E5E5E3] pb-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#DF5A2B]" />
              <h1 className="text-[18px] font-semibold text-[#18181B]">{activeEnt.name}</h1>
              <span className="font-mono text-[11.5px] px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A]">
                {activeEnt.archiveCode}
              </span>
            </div>
            <p className="text-[12.5px] text-[#71717A] mt-1">
              {activeEnt.address} · 责任联系：{activeEnt.contact} · 内部复核部门：{activeEnt.internalUnit}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              cancelStaleQueryAndClearConclusion();
              setUseEnterpriseArchive(true);
              setQueryEnterpriseId(activeEnt.id);
              setQueryIndustry(activeEnt.industry);
              setQueryCategory(activeEnt.industry === 'coal' ? 'enterprise_fact' : 'law');
              setPcRoute('query');
            }}
            className="h-9 px-3.5 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            在独立查询中按需联查该企业（不建单） <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </header>

        {activeEnt.hasConflictDemo && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 flex items-start gap-2.5 text-[13px] text-[#B91C1C]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">企业材料自相矛盾提示</div>
              <div className="mt-0.5">{activeEnt.conflictDescription}</div>
            </div>
          </div>
        )}

        {/* Enterprise Policies (Strictly separated from legal requirements!) */}
        <section className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-2">
          <div className="text-[13px] font-semibold text-[#18181B]">
            企业制度（与国家法规要求严格区分）
          </div>
          {activeEnt.enterprisePolicies.map((p, i) => (
            <div key={i} className="text-[12.5px] text-[#71717A]">
              • {p}
            </div>
          ))}
        </section>

        {/* Coal 2026 Order 21 Window Records */}
        {activeEnt.monthlyRecords2026 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-[14px] font-semibold text-[#18181B]">
                2026年8—10月产量事实台账（适用应急管理部令第21号 · 井工煤矿连续三个自然月 &gt; 30%）
              </h3>
              <span className="text-[12px] text-[#71717A] inline-flex items-center gap-1">
                <Database className="w-3.5 h-3.5 text-[#16A34A]" /> {activeEnt.capacityPeriodNote}
              </span>
            </div>
            <div className="border border-[#E5E5E3] rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-[13px] tabular-nums">
                <thead>
                  <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[12px] text-[#71717A]">
                    <th className="py-2.5 px-4">自然月</th>
                    <th className="py-2.5 px-4 text-right">核实自产原煤（万吨）</th>
                    <th className="py-2.5 px-4">数据来源凭证</th>
                    <th className="py-2.5 px-4">坐标</th>
                    <th className="py-2.5 px-4">备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E3]">
                  {activeEnt.monthlyRecords2026.map((r) => (
                    <tr key={r.month} className={r.outputWanTon === null ? 'bg-[#FFF4F0]/60' : ''}>
                      <td className="py-2.5 px-4 font-medium text-[#18181B]">{r.month}</td>
                      <td className="py-2.5 px-4 text-right font-semibold text-[#18181B]">
                        {r.outputWanTon !== null ? r.outputWanTon.toFixed(1) : '未知（待补录）'}
                      </td>
                      <td className="py-2.5 px-4 text-[#71717A]">{r.sourceDoc}</td>
                      <td className="py-2.5 px-4 font-mono text-[12px] text-[#71717A]">{r.cellCoord}</td>
                      <td className="py-2.5 px-4 text-[12px] text-[#71717A]">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Separated 2025 Historical Example (Explicit Order No. 4!) */}
        {activeEnt.monthlyRecords2025 && (
          <section className="space-y-2 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4">
            <div className="text-[13px] font-semibold text-[#18181B]">
              2025年历史归档示例（适用当时施行的应急管理部令第4号，严禁混入2026年新版第21号令窗口）
            </div>
            {activeEnt.monthlyRecords2025.map((r) => (
              <div key={r.month} className="text-[12.5px] text-[#71717A] tabular-nums">
                {r.month} · 实产 {r.outputWanTon} 万吨 · {r.sourceDoc}（{r.cellCoord}）— {r.note}
              </div>
            ))}
          </section>
        )}

        {/* Linked Inspection Cases for THIS Enterprise Only */}
        <section className="space-y-2">
          <h3 className="text-[14px] font-semibold text-[#18181B]">
            本企业关联检查单（共 {relatedCases.length} 单，按 enterpriseId 严格隔离）
          </h3>
          {relatedCases.length === 0 ? (
            <div className="rounded-xl border border-[#E5E5E3] p-5 text-center text-[12.5px] text-[#71717A]">
              该企业暂无已登记检查单
            </div>
          ) : (
            <div className="border border-[#E5E5E3] rounded-xl divide-y divide-[#E5E5E3]">
              {relatedCases.map((c) => (
                <div key={c.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-[12px] text-[#71717A]">{c.id}</div>
                    <div className="text-[13.5px] font-medium text-[#18181B]">
                      {c.areaOrUnit}（共 {c.items.length} 个分项）
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCaseId(c.id);
                      setPcRoute('workbench');
                    }}
                    className="text-[12.5px] font-medium text-[#DF5A2B] hover:underline cursor-pointer"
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
  const { openKnowledgeCitation } = useApp();
  const [query, setQuery] = useState('');
  const [snapshot, setSnapshot] = useState('');
  const [isSimulated, setIsSimulated] = useState(true);
  const [candidates, setCandidates] = useState<KnowledgeSearchCandidate[]>([]);

  useEffect(() => {
    let active = true;
    void searchKnowledge({ query, limit: 10 }).then((res) => {
      if (!active) return;
      setSnapshot(res.snapshot);
      setIsSimulated(res.isSimulated);
      setCandidates(res.candidates);
    });
    return () => {
      active = false;
    };
  }, [query]);

  return (
    <div className="h-full overflow-y-auto bg-white px-8 py-6">
      <div className="max-w-[980px] mx-auto space-y-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <h1 className="text-[21px] font-semibold text-[#18181B]">专业知识库（两项业务共用依据）</h1>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A]">
              snapshot: {snapshot || '...'} {isSimulated ? '· 本地合规模拟适配' : '· 已接通线上知识引擎'}
            </span>
          </div>
          <p className="text-[13px] text-[#71717A]">
            只读对接 POST /api/v1/search 与 POST /api/v1/search/detail；不把知识后台上传/发布接口当作隐患录入通道。
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入法规关键词（如 安全出口、21号令、4号令、粉尘、消防法）..."
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[13.5px]"
          />
        </div>

        <div className="space-y-3">
          {candidates.map((cand) => (
            <article
              key={cand.ref}
              className="rounded-xl border border-[#E5E5E3] bg-white p-4 space-y-2 hover:border-[#D4D4D2]"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[12px] text-[#DF5A2B]">{cand.code}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      cand.kind === 'major_criterion'
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : 'bg-[#F3F3F1] text-[#18181B]'
                    }`}
                  >
                    {cand.kind === 'major_criterion' ? '重大事故隐患判定条件' : '法规要求'}
                  </span>
                  <span className="text-[11.5px] text-[#16A34A]">{cand.versionLabel}</span>
                </div>
                <span className="font-mono text-[11px] text-[#A1A1AA]">{cand.ref}</span>
              </div>
              <h2 className="text-[15px] font-semibold text-[#18181B]">{cand.title}</h2>
              <p className="text-[13px] text-[#71717A] leading-relaxed">{cand.excerpt}</p>
              <div className="pt-2 border-t border-[#E5E5E3] flex items-center justify-between text-[12px]">
                <span className="text-[#71717A]">{cand.authority}</span>
                <button
                  type="button"
                  onClick={() => void openKnowledgeCitation(snapshot, cand.ref, query)}
                  className="text-[#DF5A2B] font-medium hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" /> 调取原文详情 →
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Backend Integration Contract Checklist */}
        <section className="rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 space-y-3">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#18181B]">
            <Server className="w-4 h-4 text-[#DF5A2B]" />
            前后端能力边界与待对接服务清单
          </div>
          <div className="divide-y divide-[#E5E5E3] text-[12.5px]">
            {BACKEND_INTEGRATION_CHECKLIST.map((row) => (
              <div key={row.capability} className="py-2.5 grid grid-cols-1 sm:grid-cols-[220px_240px_1fr] gap-2">
                <div className="font-medium text-[#18181B]">{row.capability}</div>
                <div className="font-mono text-[11.5px] text-[#DF5A2B]">{row.endpointOrContract}</div>
                <div className="text-[#71717A]">{row.note}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
