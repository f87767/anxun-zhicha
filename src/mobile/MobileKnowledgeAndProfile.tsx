import React, { useState } from 'react';
import { ChevronRight, Search, CloudUpload, X, Monitor } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { INDUSTRIES, KNOWLEDGE_ARTICLES } from '../data/mockData';
import { IndustryKey, KnowledgeArticle } from '../types';

export const MobileKnowledgeScreen: React.FC = () => {
  const { setPlatform, setPcRoute, setSelectedKnowledgeId } = useApp();
  const [indTab, setIndTab] = useState<'all' | IndustryKey>('all');
  const [query, setQuery] = useState('');
  const [activeArticle, setActiveArticle] = useState<KnowledgeArticle | null>(null);

  const filtered = KNOWLEDGE_ARTICLES.filter((a) => {
    const matchInd = indTab === 'all' || a.industry === indTab;
    const matchText =
      !query.trim() ||
      a.title.includes(query.trim()) ||
      a.summary.includes(query.trim()) ||
      a.code.toLowerCase().includes(query.trim().toLowerCase());
    return matchInd && matchText;
  });

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5] relative">
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 pt-3 pb-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[16px] font-semibold text-[#18181B]">法规与标准库</h1>
          <span className="px-2 py-0.5 rounded-[6px] bg-[#F3F3F1] border border-[#E5E5E3] text-[10.5px] text-[#71717A]">
            已同步 PC 四维知识库
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜法规条文、重大隐患关键词、令号..."
            className="w-full h-9 pl-9 pr-3 rounded-[10px] bg-[#F7F7F5] border border-[#E5E5E3] text-[12.5px] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { key: 'all', label: '全部行业' },
            { key: 'industrial', label: '工贸行业' },
            { key: 'coal', label: '煤矿安全' },
            { key: 'grid', label: '消防与街道' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setIndTab(tab.key as 'all' | IndustryKey)}
              className={`shrink-0 px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer ${
                indTab === tab.key
                  ? 'bg-[#18181B] text-white'
                  : 'bg-white border border-[#E5E5E3] text-[#71717A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 px-4 pt-3.5 pb-24 space-y-3">
        {/* Featured Major Redline Card */}
        <section
          onClick={() => setActiveArticle(KNOWLEDGE_ARTICLES[1])}
          className="bg-white border border-[#E5E5E3] border-l-[3px] border-l-[#B91C1C] rounded-[16px] p-4 space-y-1.5 cursor-pointer hover:bg-[#FAFAFA]"
        >
          <div className="flex items-center justify-between">
            <span className="px-2 py-0.5 rounded-[5px] bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium">
              重大事故隐患红线
            </span>
            <span className="text-[11px] text-[#71717A]">2026 现行有效</span>
          </div>
          <h2 className="text-[14.5px] font-semibold text-[#18181B]">工贸 / 煤矿重大事故隐患判定标准速查</h2>
          <p className="text-[12px] text-[#71717A] leading-relaxed">
            覆盖应急管理部令第10号、2026年第21号令核心条款，支持现场快速出示原文
          </p>
          <div className="text-[12px] font-medium text-[#DF5A2B] inline-flex items-center pt-0.5">
            按条款速查 <ChevronRight className="w-3.5 h-3.5" />
          </div>
        </section>

        <div className="text-[13px] font-semibold text-[#18181B]">常用法规与四维参考</div>

        <div className="space-y-2.5">
          {filtered.map((art) => (
            <article
              key={art.id}
              onClick={() => setActiveArticle(art)}
              className="bg-white border border-[#E5E5E3] rounded-[16px] p-3.5 space-y-2 hover:bg-[#FAFAFA] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[#71717A]">{art.code}</span>
                <span className="text-[11px] text-[#71717A]">{art.industryLabel}</span>
              </div>
              <h3 className="text-[13.5px] font-semibold text-[#18181B] leading-snug">{art.title}</h3>
              <p className="text-[12px] text-[#71717A] line-clamp-2 leading-relaxed">{art.summary}</p>
              <div className="flex items-center flex-wrap gap-1.5 pt-1">
                <span
                  className={`px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium ${
                    art.isMajorRedline
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : 'bg-[#F7F7F5] border border-[#E5E5E3] text-[#71717A]'
                  }`}
                >
                  {art.isMajorRedline ? '重大判定' : '法规依据'}
                </span>
                <span className="px-2 py-0.5 rounded-[5px] bg-[#F7F7F5] border border-[#E5E5E3] text-[10.5px] text-[#71717A]">
                  典型案例 {art.typicalCases.length}
                </span>
                <span className="px-2 py-0.5 rounded-[5px] bg-[#F7F7F5] border border-[#E5E5E3] text-[10.5px] text-[#71717A]">
                  避坑要点 {art.pitfalls.length}
                </span>
                <span className="px-2 py-0.5 rounded-[5px] bg-[#F7F7F5] border border-[#E5E5E3] text-[10.5px] text-[#71717A]">
                  排查方法
                </span>
              </div>
            </article>
          ))}
        </div>
      </main>

      {/* Mobile Knowledge Quick Drawer */}
      {activeArticle && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setActiveArticle(null)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-5 space-y-3.5 max-h-[80%] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-[#DF5A2B] bg-[#FFF4F0] px-2 py-0.5 rounded">
                {activeArticle.code}
              </span>
              <button type="button" onClick={() => setActiveArticle(null)} className="text-[#71717A]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-[15px] font-semibold text-[#18181B] leading-snug">{activeArticle.title}</h3>
            <div className="text-[11.5px] text-[#71717A]">{activeArticle.authority}</div>
            <div className="rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] p-3 text-[12.5px] text-[#18181B] leading-relaxed">
              {activeArticle.lawOriginal}
            </div>
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#18181B]">现场避坑要点</div>
              {activeArticle.pitfalls.map((p, idx) => (
                <div key={idx} className="text-[12px] text-[#71717A] leading-relaxed">
                  {idx + 1}. {p}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedKnowledgeId(activeArticle.id);
                setPcRoute('knowledge_detail');
                setPlatform('pc');
                setActiveArticle(null);
              }}
              className="w-full h-10 rounded-[10px] border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12.5px] font-medium text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5 text-[#DF5A2B]" />
              在 PC 端打开全维度详情页 →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const MobileProfileScreen: React.FC = () => {
  const {
    industry,
    reports,
    offlineDrafts,
    offlineMode,
    setOfflineMode,
    watermarkEnabled,
    setWatermarkEnabled,
    syncOfflineDraft,
    setPlatform,
    setPcRoute,
    showToast,
  } = useApp();

  const currentInd = INDUSTRIES.find((i) => i.key === industry) || INDUSTRIES[0];
  const majorCount = reports.reduce(
    (sum, r) => sum + r.hazards.filter((h) => h.level === 'major').length,
    0,
  );
  const closedCount = reports.filter((r) => r.status === 'closed').length;
  const closeRate = Math.round(((closedCount + 12) / (reports.length + 12)) * 1000) / 10;

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5]">
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 h-13 flex items-center justify-between">
        <h1 className="text-[16px] font-semibold text-[#18181B]">我的</h1>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#16A34A] text-[11px] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
          已连接 PC 工作台
        </span>
      </header>

      <main className="flex-1 px-4 pt-4 pb-24 space-y-3.5">
        {/* Profile & KPI Card */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] overflow-hidden">
          <div className="p-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#18181B] text-white font-semibold text-[16px] flex items-center justify-center shrink-0">
              陈
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-semibold text-[#18181B]">陈志明</span>
                <span className="px-1.5 py-0.5 rounded bg-[#F3F3F1] text-[10.5px] text-[#71717A]">
                  一线巡查员
                </span>
              </div>
              <div className="text-[11.5px] text-[#71717A] mt-0.5 tabular-nums truncate">
                滨江街道应急管理办 · 第04网格 · AJ-0418
              </div>
            </div>
          </div>

          <div className="border-t border-[#E5E5E3] grid grid-cols-3 divide-x divide-[#E5E5E3] py-3 text-center">
            <div>
              <div className="text-[11px] text-[#71717A]">本月排查</div>
              <div className="text-[17px] font-semibold text-[#18181B] tabular-nums mt-0.5">
                {33 + reports.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#71717A]">发现重大</div>
              <div className="text-[17px] font-semibold text-[#B91C1C] tabular-nums mt-0.5">{majorCount}</div>
            </div>
            <div>
              <div className="text-[11px] text-[#71717A]">复查闭环率</div>
              <div className="text-[17px] font-semibold text-[#16A34A] tabular-nums mt-0.5">{closeRate}%</div>
            </div>
          </div>
        </section>

        {/* Weak-Network Offline Sync Queue */}
        <section className="bg-white border border-[#E5E5E3] border-l-[3px] border-l-[#DF5A2B] rounded-[16px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#18181B]">离线待同步队列</h2>
            <span
              className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium tabular-nums ${
                offlineDrafts.length > 0
                  ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                  : 'bg-[#ECFDF5] text-[#16A34A]'
              }`}
            >
              {offlineDrafts.length > 0 ? `${offlineDrafts.length} 条待传` : '已全部同步'}
            </span>
          </div>
          <p className="text-[12px] text-[#71717A]">
            车间或井下弱网环境下拍摄的记录自动安全暂存本地，有网后一键补传至 PC 台账
          </p>

          {offlineDrafts.length === 0 ? (
            <div className="rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] py-3 text-center text-[12px] text-[#71717A]">
              暂无待同步离线记录
            </div>
          ) : (
            <div className="space-y-2.5">
              {offlineDrafts.map((d) => (
                <div key={d.id} className="rounded-xl border border-[#E5E5E3] p-3 space-y-2.5 bg-[#FAFAFA]">
                  <div>
                    <div className="text-[13px] font-semibold text-[#18181B]">
                      {d.enterpriseName} · {d.workshop}
                    </div>
                    <div className="text-[11.5px] text-[#71717A] mt-0.5">
                      {d.hazardSummary} · 含照片 {d.photoCount} 张 · {d.savedAt}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => syncOfflineDraft(d.id)}
                    className="w-full h-[40px] rounded-[10px] bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4" />
                    立即同步至 PC 监管台账
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Preferences & PC Link */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] divide-y divide-[#E5E5E3] text-[13px]">
          <div className="px-4 py-3 flex items-center justify-between">
            <span className="text-[#18181B]">默认行业口径</span>
            <span className="text-[#71717A]">{currentInd.label}</span>
          </div>

          <div className="px-4 py-3 flex items-center justify-between">
            <span className="text-[#18181B]">现场照片时间与 GPS 水印</span>
            <button
              type="button"
              onClick={() => setWatermarkEnabled(!watermarkEnabled)}
              className={`w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer ${
                watermarkEnabled ? 'bg-[#DF5A2B]' : 'bg-[#D4D4D2]'
              }`}
            >
              <span
                className={`block w-4.5 h-4.5 rounded-full bg-white transition-transform ${
                  watermarkEnabled ? 'translate-x-4.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="px-4 py-3 flex items-center justify-between">
            <div>
              <div className="text-[#18181B]">模拟弱网离线模式</div>
              <div className="text-[11px] text-[#71717A]">开启后上报将自动落入离线待同步队列</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOfflineMode(!offlineMode);
                showToast(!offlineMode ? '已切换至弱网离线演示模式' : '已恢复在线实时同步');
              }}
              className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                offlineMode ? 'bg-[#DF5A2B]' : 'bg-[#D4D4D2]'
              }`}
            >
              <span
                className={`block w-4.5 h-4.5 rounded-full bg-white transition-transform ${
                  offlineMode ? 'translate-x-4.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setPcRoute('ledger');
              setPlatform('pc');
            }}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-[#FAFAFA] cursor-pointer"
          >
            <span className="text-[#18181B]">关联 PC 端工作台</span>
            <span className="text-[#DF5A2B] inline-flex items-center gap-0.5 text-[12.5px] font-medium">
              矿安智查工作台 <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </section>
      </main>
    </div>
  );
};
