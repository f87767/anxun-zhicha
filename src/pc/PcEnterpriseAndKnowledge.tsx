import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, Database, Search, Table2, Grid3X3 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { ENTERPRISE_ARCHIVES, KNOWLEDGE_ARTICLES } from '../data/mockData';
import { IndustryKey } from '../types';

export const PcEnterpriseScreen: React.FC = () => {
  const { selectedEnterpriseId, setSelectedEnterpriseId, setPcRoute, reports } = useApp();
  const [viewMode, setViewMode] = useState<'table' | 'coord'>('table');

  const activeEnt =
    ENTERPRISE_ARCHIVES.find((e) => e.id === selectedEnterpriseId) || ENTERPRISE_ARCHIVES[1];
  const relatedReports = reports.filter((r) => r.enterpriseId === activeEnt.id);

  return (
    <div className="flex h-full overflow-hidden bg-white">
      {/* Left Inventory Column (300px) */}
      <div className="w-[300px] shrink-0 border-r border-[#E5E5E3] bg-[#FAFAFA] flex flex-col">
        <div className="p-4 border-b border-[#E5E5E3] bg-white">
          <h2 className="text-[15px] font-semibold text-[#18181B]">企业 / 矿井数据档案</h2>
          <p className="text-[11.5px] text-[#71717A] mt-0.5">
            已接入 MCP 台账，同步供移动端现场快选
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {ENTERPRISE_ARCHIVES.map((ent) => {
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
                <div className="flex items-center justify-between mt-1.5 text-[11px]">
                  <span className="text-[#16A34A] inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" /> MCP 在线
                  </span>
                  <span className="text-[#71717A] tabular-nums">90天隐患 {ent.historyCount90d} 条</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Data Workbench */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="px-6 py-4 border-b border-[#E5E5E3] flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#DF5A2B]" />
              <h1 className="text-[18px] font-semibold text-[#18181B]">{activeEnt.name}</h1>
              <span className="font-mono text-[11.5px] px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A]">
                {activeEnt.archiveCode}
              </span>
            </div>
            <p className="text-[12.5px] text-[#71717A] mt-0.5">
              {activeEnt.address} · 负责人 {activeEnt.contact} · 监管归属 {activeEnt.department}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E5E5E3] p-0.5 bg-[#F7F7F5]">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-[#18181B] border border-[#E5E5E3]' : 'text-[#71717A]'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" /> 台账表格视图
              </button>
              <button
                type="button"
                onClick={() => setViewMode('coord')}
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'coord' ? 'bg-white text-[#18181B] border border-[#E5E5E3]' : 'text-[#71717A]'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" /> 源单元格坐标视图
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPcRoute('workbench')}
              className="h-9 px-3.5 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              带入三栏工作台 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeEnt.cells ? (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-[#18181B]">
                  2025 年度分月自产原煤与核定产能（{activeEnt.ratedCapacity}）源表提取
                </h3>
                <span className="text-[12px] text-[#71717A] inline-flex items-center gap-1">
                  <Database className="w-3.5 h-3.5 text-[#16A34A]" /> MCP 自动抽取 · 精确到源单元格
                </span>
              </div>

              {viewMode === 'table' ? (
                <div className="border border-[#E5E5E3] rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[12px] text-[#71717A]">
                        <th className="py-2.5 px-4">月份</th>
                        <th className="py-2.5 px-4 text-right">实际自产原煤（万吨）</th>
                        <th className="py-2.5 px-4 text-right">剔除外购煤（万吨）</th>
                        <th className="py-2.5 px-4 text-right">占年核定产能比</th>
                        <th className="py-2.5 px-4">源单元格坐标</th>
                        <th className="py-2.5 px-4">合规状态</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E3] tabular-nums">
                      {activeEnt.cells.map((c) => (
                        <tr
                          key={c.coord}
                          className={
                            c.status === 'overlimit'
                              ? 'bg-[#FFF4F0] text-[#DF5A2B] font-medium'
                              : 'hover:bg-[#FAFAFA]'
                          }
                        >
                          <td className="py-2.5 px-4">{c.month}</td>
                          <td className="py-2.5 px-4 text-right">{c.actualOutput.toFixed(2)}</td>
                          <td className="py-2.5 px-4 text-right">{c.purchasedCoal.toFixed(2)}</td>
                          <td className="py-2.5 px-4 text-right">{c.ratio}</td>
                          <td className="py-2.5 px-4 font-mono text-[12px]">{c.coord}</td>
                          <td className="py-2.5 px-4">
                            {c.status === 'overlimit'
                              ? '超月度10%红线'
                              : c.status === 'warning'
                                ? '压线预警'
                                : '正常生产'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  {activeEnt.cells.map((c) => (
                    <div
                      key={c.coord}
                      className={`p-4 rounded-xl border ${
                        c.status === 'overlimit'
                          ? 'border-[#DF5A2B] bg-[#FFF4F0]'
                          : 'border-[#E5E5E3] bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[12px] font-semibold text-[#DF5A2B]">{c.coord}</span>
                        <span className="text-[11.5px] text-[#71717A]">{c.month}</span>
                      </div>
                      <div className="text-[22px] font-semibold text-[#18181B] tabular-nums mt-2">
                        {c.actualOutput.toFixed(2)} <span className="text-[12px] font-normal text-[#71717A]">万吨</span>
                      </div>
                      <div className="text-[12px] text-[#71717A] mt-1 tabular-nums">
                        占比 {c.ratio} · {c.status === 'overlimit' ? '触发重大红线' : '合规区间'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 space-y-2">
              <div className="text-[14px] font-semibold text-[#18181B]">工贸企业基础档案与风险画像</div>
              <div className="grid grid-cols-3 gap-4 pt-2 text-[13px]">
                <div className="bg-white border border-[#E5E5E3] rounded-lg p-3">
                  <div className="text-[11.5px] text-[#71717A]">风险等级</div>
                  <div className="font-semibold text-[#B91C1C] mt-1">{activeEnt.riskLevel}</div>
                </div>
                <div className="bg-white border border-[#E5E5E3] rounded-lg p-3">
                  <div className="text-[11.5px] text-[#71717A]">近90天历史隐患</div>
                  <div className="font-semibold text-[#18181B] mt-1 tabular-nums">
                    {activeEnt.historyCount90d} 条
                  </div>
                </div>
                <div className="bg-white border border-[#E5E5E3] rounded-lg p-3">
                  <div className="text-[11.5px] text-[#71717A]">所属监管网格</div>
                  <div className="font-semibold text-[#18181B] mt-1">{activeEnt.gridName}</div>
                </div>
              </div>
            </section>
          )}

          {/* Related Mobile + PC Reports */}
          <section className="space-y-2.5">
            <h3 className="text-[14px] font-semibold text-[#18181B]">
              该企业关联的隐患上报记录（共 {relatedReports.length} 条）
            </h3>
            {relatedReports.length === 0 ? (
              <div className="rounded-xl border border-[#E5E5E3] p-6 text-center text-[13px] text-[#71717A]">
                暂无未闭环隐患记录
              </div>
            ) : (
              <div className="border border-[#E5E5E3] rounded-xl divide-y divide-[#E5E5E3]">
                {relatedReports.map((r) => (
                  <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12px] text-[#71717A]">{r.id}</span>
                        <span className="text-[13.5px] font-medium text-[#18181B]">
                          {r.workshop} · {r.hazards[0]?.title}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#71717A] mt-0.5">
                        {r.createdAt} · {r.inspectorName} · {r.countdownText}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPcRoute('ledger')}
                      className="text-[12.5px] font-medium text-[#DF5A2B] hover:underline shrink-0 cursor-pointer"
                    >
                      去台账查看 →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export const PcKnowledgeListScreen: React.FC = () => {
  const { setSelectedKnowledgeId, setPcRoute } = useApp();
  const [ind, setInd] = useState<'all' | IndustryKey>('all');
  const [q, setQ] = useState('');

  const filtered = KNOWLEDGE_ARTICLES.filter((a) => {
    const mInd = ind === 'all' || a.industry === ind;
    const mQ =
      !q.trim() ||
      a.title.includes(q.trim()) ||
      a.summary.includes(q.trim()) ||
      a.code.toLowerCase().includes(q.trim().toLowerCase());
    return mInd && mQ;
  });

  return (
    <div className="h-full overflow-y-auto bg-white px-8 py-8">
      <div className="max-w-[960px] mx-auto space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-[22px] font-semibold text-[#18181B]">专业知识库检索主页（四维治理）</h1>
          <p className="text-[13.5px] text-[#71717A]">
            整合法规依据、典型执法案例、避坑注意事项与现场排查方法，与移动端「法规库」实时同源
          </p>
        </div>

        {/* Search + Industry Tabs */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="输入法规令号、重大隐患关键词或规则编码（如 RULE-COAL-004）..."
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[13.5px] focus:outline-none focus:border-[#18181B]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {[
              { k: 'all', l: '全部行业' },
              { k: 'coal', l: '煤矿安全' },
              { k: 'industrial', l: '工贸行业' },
              { k: 'grid', l: '消防与街道' },
            ].map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setInd(t.k as 'all' | IndustryKey)}
                className={`h-10 px-3.5 rounded-lg text-[13px] font-medium cursor-pointer ${
                  ind === t.k
                    ? 'bg-[#18181B] text-white'
                    : 'border border-[#E5E5E3] bg-white text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {t.l}
              </button>
            ))}
          </div>
        </div>

        {/* Knowledge Cards */}
        <div className="space-y-3.5">
          {filtered.map((art) => (
            <article
              key={art.id}
              className="rounded-xl border border-[#E5E5E3] bg-white p-5 space-y-3 hover:border-[#D4D4D2] transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] text-[#71717A]">{art.code}</span>
                    {art.isMajorRedline && (
                      <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium">
                        重大事故隐患红线
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] text-[11px]">
                      {art.industryLabel}
                    </span>
                  </div>
                  <h2 className="text-[16px] font-semibold text-[#18181B] mt-1.5">{art.title}</h2>
                </div>
                <span className="text-[12px] text-[#16A34A] shrink-0">{art.effectiveStatus}</span>
              </div>

              <p className="text-[13.5px] text-[#71717A] leading-relaxed">{art.summary}</p>

              <div className="pt-3 border-t border-[#E5E5E3] flex items-center justify-between gap-4">
                <div className="text-[12px] text-[#71717A]">
                  来源：{art.authority} · 典型案例 {art.typicalCases.length} · 避坑要点 {art.pitfalls.length}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedKnowledgeId(art.id);
                    setPcRoute('knowledge_detail');
                  }}
                  className="text-[13px] font-medium text-[#DF5A2B] hover:text-[#C94B20] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  查看全维度详情 <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
};

export const PcKnowledgeDetailScreen: React.FC = () => {
  const { selectedKnowledgeId, setPcRoute } = useApp();
  const [tab, setTab] = useState<'logic' | 'law' | 'cases' | 'steps'>('logic');
  const article = KNOWLEDGE_ARTICLES.find((a) => a.id === selectedKnowledgeId) || KNOWLEDGE_ARTICLES[0];

  return (
    <div className="h-full overflow-y-auto bg-white px-8 py-6">
      <div className="max-w-[920px] mx-auto space-y-6">
        <button
          type="button"
          onClick={() => setPcRoute('knowledge')}
          className="inline-flex items-center gap-1.5 text-[13px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回专业知识库检索主页
        </button>

        <header className="space-y-2 border-b border-[#E5E5E3] pb-5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[12px] px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B]">
              {article.code}
            </span>
            {article.isMajorRedline && (
              <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11.5px] font-medium">
                重大事故隐患判定标准
              </span>
            )}
            <span className="text-[12px] text-[#71717A]">{article.industryLabel}</span>
          </div>
          <h1 className="text-[22px] font-semibold text-[#18181B] leading-snug">{article.title}</h1>
          <p className="text-[13px] text-[#71717A]">权威依据：{article.authority}</p>
        </header>

        {/* 4D Dimension Tabs */}
        <div className="flex items-center gap-6 border-b border-[#E5E5E3]">
          {[
            { k: 'logic', l: '核查逻辑与红线' },
            { k: 'law', l: '法规原文' },
            { k: 'cases', l: `典型案例 (${article.typicalCases.length})` },
            { k: 'steps', l: `避坑要点与排查步骤 (${article.pitfalls.length})` },
          ].map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => setTab(t.k as typeof tab)}
              className={`py-3 text-[13.5px] font-medium border-b-2 transition-colors cursor-pointer ${
                tab === t.k
                  ? 'border-[#DF5A2B] text-[#18181B]'
                  : 'border-transparent text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {t.l}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {tab === 'logic' && (
          <div className="space-y-3">
            {article.judgmentLogic.map((line, i) => (
              <div
                key={i}
                className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 text-[13.5px] text-[#18181B] leading-relaxed"
              >
                <span className="font-mono text-[#DF5A2B] font-semibold mr-2">0{i + 1}.</span>
                {line}
              </div>
            ))}
          </div>
        )}

        {tab === 'law' && (
          <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 space-y-2">
            <div className="text-[12px] font-medium text-[#71717A]">{article.authority}</div>
            <p className="text-[14px] text-[#18181B] leading-loose">{article.lawOriginal}</p>
          </div>
        )}

        {tab === 'cases' && (
          <div className="space-y-3.5">
            {article.typicalCases.map((c, idx) => (
              <div key={idx} className="rounded-xl border border-[#E5E5E3] p-4 space-y-1.5 bg-white">
                <div className="text-[14.5px] font-semibold text-[#18181B]">{c.title}</div>
                <p className="text-[13px] text-[#71717A] leading-relaxed">{c.summary}</p>
                <div className="text-[12.5px] text-[#B91C1C] bg-[#FEF2F2] rounded-lg px-3 py-1.5 inline-block mt-1">
                  处置结果：{c.penalty}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'steps' && (
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E5E5E3] p-4 space-y-2.5">
              <div className="text-[13.5px] font-semibold text-[#DF5A2B]">常见避坑注意事项</div>
              {article.pitfalls.map((p, i) => (
                <div key={i} className="text-[13px] text-[#18181B] leading-relaxed">
                  • {p}
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-[#E5E5E3] p-4 space-y-2.5">
              <div className="text-[13.5px] font-semibold text-[#18181B]">标准现场排查步骤</div>
              {article.inspectionSteps.map((s, i) => (
                <div key={i} className="text-[13px] text-[#18181B] leading-relaxed">
                  <span className="font-mono text-[#71717A] mr-1.5">{i + 1}.</span>
                  {s}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
