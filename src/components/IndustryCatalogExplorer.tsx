import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  FilePlus2,
  Layers,
  MapPin,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { INDUSTRY_DOMAIN_CATALOG, PRO_METHOD_CATALOG } from '../data/industryCatalogData';
import { DEEP_SCENE_WORKBENCHES } from '../data/enterpriseMapDemoData';
import { FICTIONAL_ENTERPRISES } from '../data/mockData';
import type { ActiveScenarioContext } from '../types';
import type { ProIndustryDomainId, ProToolKey } from '../types/proDomain';
import { useApp } from '../store/AppContext';

const TOOL_LABELS: Record<ProToolKey, string> = {
  jsa: '作业步骤排查（JSA）',
  bowtie: '风险路径与关键控制（Bowtie）',
  hazop: '工艺偏差分析（HAZOP）',
  fmea: '设备失效分析（FMEA）',
  loto: '危险能量隔离（LOTO）',
  control_compare: '整改方案比较',
};

const CONSTRUCTION_STAGES = ['基坑支护阶段', '主体结构阶段', '装饰装修阶段'];

export const IndustryCatalogExplorer: React.FC = () => {
  const {
    openSceneWorkbench,
    openEnterpriseMap,
    setQueryViewMode,
    setQueryCategory,
    setQueryIndustry,
    queryEnterpriseId,
    setQueryEnterpriseId,
    setActiveScenarioContext,
    runQuery,
    startDirectDraft,
    setPcRoute,
  } = useApp();

  const [domainId, setDomainId] = useState<ProIndustryDomainId>('industrial');
  const [subSectorId, setSubSectorId] = useState<string>('ind_machinery');
  const [selectedSpecialtyId, setSelectedSpecialtyId] = useState<string>('all');
  const [constructionStage, setConstructionStage] = useState<string>('主体结构阶段');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  const activeDomain =
    INDUSTRY_DOMAIN_CATALOG.find((d) => d.id === domainId) || INDUSTRY_DOMAIN_CATALOG[0];

  const activeSubSector =
    activeDomain.subSectors.find((s) => s.id === subSectorId) || activeDomain.subSectors[0];

  const handleSelectDomain = (nextId: ProIndustryDomainId) => {
    setDomainId(nextId);
    const nextDomain = INDUSTRY_DOMAIN_CATALOG.find((d) => d.id === nextId);
    if (nextDomain && nextDomain.subSectors[0]) {
      setSubSectorId(nextDomain.subSectors[0].id);
    }
    setSelectedSpecialtyId('all');
    setSearchKeyword('');
  };

  const filteredSpecialties = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return activeSubSector.specialties.filter((sp) => {
      if (!q) return true;
      return (
        sp.name.toLowerCase().includes(q) ||
        sp.checkThemes.some((t) => t.toLowerCase().includes(q)) ||
        sp.typicalObjects.some((o) => o.toLowerCase().includes(q))
      );
    });
  }, [activeSubSector, searchKeyword]);

  const filteredScenarios = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return activeSubSector.scenarios.filter((sc) => {
      if (selectedSpecialtyId !== 'all' && sc.specialtyId !== selectedSpecialtyId) return false;
      if (domainId === 'construction' && constructionStage) {
        const hay = `${sc.title} ${sc.whatToCheck}`.toLowerCase();
        if (constructionStage === '基坑支护阶段' && hay.includes('装修')) return false;
        if (constructionStage === '装饰装修阶段' && hay.includes('深基坑') && !hay.includes('装修')) return false;
      }
      if (!q) return true;
      return (
        sc.title.toLowerCase().includes(q) ||
        sc.whatToCheck.toLowerCase().includes(q) ||
        sc.expectedOutput.toLowerCase().includes(q)
      );
    });
  }, [activeSubSector, selectedSpecialtyId, searchKeyword, domainId, constructionStage]);

  const buildScenarioContext = (sc: (typeof activeSubSector.scenarios)[number]): ActiveScenarioContext => {
    const sp = activeSubSector.specialties.find((x) => x.id === sc.specialtyId);
    // P0-04 FIX: Resolve enterprise deterministically:
    // 1) Deep demo scenario binds its exact enterprise (e.g. R-101 -> 恒安化工, NOT 恒信化工仓储)
    // 2) Else reuse currently selected queryEnterpriseId if it belongs to this domain
    // 3) Else bind ONLY when exactly 1 enterprise exists in this domain; NEVER guess Huasheng or first item!
    const deepScene = sc.deepScenarioId
      ? DEEP_SCENE_WORKBENCHES.find((d) => d.id === sc.deepScenarioId)
      : undefined;
    let resolvedEnterpriseId: string | undefined = deepScene?.enterpriseId;
    if (!resolvedEnterpriseId && queryEnterpriseId) {
      const currentEnt = FICTIONAL_ENTERPRISES.find(
        (e) => e.id === queryEnterpriseId && e.industry === domainId,
      );
      if (currentEnt) resolvedEnterpriseId = currentEnt.id;
    }
    if (!resolvedEnterpriseId) {
      const domainMatches = FICTIONAL_ENTERPRISES.filter((e) => e.industry === domainId);
      if (domainMatches.length === 1) {
        resolvedEnterpriseId = domainMatches[0].id;
      }
    }
    return {
      domainId,
      domainLabel: activeDomain.label,
      subSectorId: activeSubSector.id,
      subSectorLabel: activeSubSector.label,
      specialtyId: sp?.id,
      specialtyName: sp?.name,
      scenarioId: sc.id,
      scenarioTitle: sc.title,
      constructionStage: domainId === 'construction' ? constructionStage : undefined,
      enterpriseId: resolvedEnterpriseId,
      isDemoScenario: Boolean(sc.deepScenarioId),
    };
  };

  const linkedDeepMapId =
    domainId === 'industrial'
      ? 'map-huasheng'
      : domainId === 'coal'
        ? 'map-qinghe'
        : domainId === 'chemical'
          ? 'map-hengan'
          : domainId === 'power'
            ? 'map-binhai'
            : domainId === 'construction'
              ? 'map-jincheng'
              : null;

  return (
    <div className="space-y-5">
      {/* Top Industry Domain Selector + Search */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-[19px] font-semibold text-[#18181B]">
              行业与场所专业目录
            </h2>
            <p className="text-[13.5px] text-[#71717A] mt-0.5">
              按行业/场所、子类与专业浏览典型排查任务；发起咨询或登记时自动保留完整专业上下文。
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="relative">
              <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="搜索专业、对象或场景..."
                className="h-9.5 w-60 pl-9 pr-3 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[13.5px]"
              />
            </div>
            {linkedDeepMapId && (
              <button
                type="button"
                onClick={() => openEnterpriseMap(linkedDeepMapId, 'spatial')}
                className="h-9.5 px-3.5 rounded-xl border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FFE8DE] text-[#DF5A2B] text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                查看该行业示范企业地图
              </button>
            )}
          </div>
        </div>

        {/* 7 Industry Domain Pills */}
        <div className="flex items-center gap-2 flex-wrap">
          {INDUSTRY_DOMAIN_CATALOG.map((dom) => {
            const active = dom.id === domainId;
            return (
              <button
                key={dom.id}
                type="button"
                onClick={() => handleSelectDomain(dom.id)}
                className={`px-3.5 py-2 rounded-xl text-[14px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#18181B] bg-[#18181B] text-white'
                    : 'border-[#E5E5E3] bg-white text-[#52525B] hover:bg-[#F7F7F5] hover:text-[#18181B]'
                }`}
              >
                {dom.label}
              </button>
            );
          })}
        </div>

        {/* Sub-sector / Business Type Selector */}
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-3.5 space-y-2.5">
          <div className="text-[13px] text-[#71717A]">{activeDomain.subSectorPrompt}</div>
          <div className="flex items-center gap-2 flex-wrap">
            {activeDomain.subSectors.map((sub) => {
              const active = sub.id === activeSubSector.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setSubSectorId(sub.id);
                    setSelectedSpecialtyId('all');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[13.5px] font-medium border cursor-pointer transition-colors ${
                    active
                      ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                      : 'border-[#E5E5E3] bg-white text-[#18181B] hover:bg-[#EFEFED]'
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>

          {/* Construction Stage Filter (Explicitly required for Construction domain) */}
          {domainId === 'construction' && (
            <div className="flex items-center gap-2 flex-wrap pt-1.5 border-t border-[#E5E5E3]">
              <span className="text-[13px] font-medium text-[#18181B]">当前施工阶段筛选：</span>
              {CONSTRUCTION_STAGES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setConstructionStage(st)}
                  className={`px-2.5 py-1 rounded-lg text-[12.5px] border cursor-pointer ${
                    constructionStage === st
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : 'border-[#E5E5E3] bg-white text-[#71717A]'
                  }`}
                >
                  {st}
                </button>
              ))}
              <span className="text-[12.5px] text-[#71717A]">
                （{constructionStage === '基坑支护阶段'
                  ? '突出深基坑支护监测与降排水'
                  : constructionStage === '主体结构阶段'
                    ? '突出群塔交叉吊装、模架与高处临边'
                    : '突出外架/吊篮拆除、室内动火与临时消防'}）
              </span>
            </div>
          )}

          {/* Active Sub-sector Description & Cross Topics */}
          <div className="text-[13.5px] text-[#18181B] pt-1">{activeSubSector.description}</div>
          <div className="flex items-center gap-1.5 flex-wrap text-[12.5px]">
            <span className="text-[#71717A] font-medium">关联专项/专题：</span>
            {activeSubSector.crossTopics.map((tp) => (
              <span
                key={tp}
                className="px-2 py-0.5 rounded bg-white border border-[#E5E5E3] text-[#52525B]"
              >
                {tp}
              </span>
            ))}
          </div>
          <div className="text-[12.5px] text-[#71717A]">
            地图呈现差异：{activeSubSector.mapFeatureNote}
          </div>
        </div>
      </div>

      {/* Main Content Split: Left Specialty Directory + Right Actionable Scenario Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 5 cols: Specialty Catalog */}
        <div className="lg:col-span-5 bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between">
            <span className="text-[14.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#DF5A2B]" />
              {activeSubSector.label} · 技术专业目录（{filteredSpecialties.length}）
            </span>
            {selectedSpecialtyId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedSpecialtyId('all')}
                className="text-[12.5px] text-[#DF5A2B] hover:underline cursor-pointer"
              >
                查看全部专业
              </button>
            )}
          </div>

          <div className="divide-y divide-[#E5E5E3]">
            {filteredSpecialties.map((sp) => {
              const selected = selectedSpecialtyId === sp.id;
              return (
                <div
                  key={sp.id}
                  onClick={() => setSelectedSpecialtyId(selected ? 'all' : sp.id)}
                  className={`px-4 py-3 space-y-1.5 cursor-pointer transition-colors ${
                    selected ? 'bg-[#FFF4F0]/70' : 'hover:bg-[#FAFAFA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14.5px] font-semibold text-[#18181B]">{sp.name}</span>
                    <span className="text-[12px] text-[#71717A] shrink-0">
                      {selected ? '已展开 · 筛选中' : '展开详情'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {sp.checkThemes.slice(0, 3).map((th) => (
                      <span
                        key={th}
                        className="px-2 py-0.5 rounded bg-[#F7F7F5] text-[12px] text-[#52525B]"
                      >
                        {th}
                      </span>
                    ))}
                  </div>
                  {selected && (
                    <div className="text-[12.5px] text-[#71717A] space-y-1 pt-1.5 border-t border-[#E5E5E3]/70">
                      <div>
                        <span className="text-[#18181B] font-medium">典型对象：</span>
                        {sp.typicalObjects.join('、')}
                      </div>
                      <div>
                        <span className="text-[#18181B] font-medium">所需材料：</span>
                        {sp.requiredMaterials.join('、')}
                      </div>
                      <div>
                        <span className="text-[#18181B] font-medium">形成输出：</span>
                        {sp.expectedOutput}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 7 cols: Actionable Scenario Task Cards */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[16px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
              <Compass className="w-4.5 h-4.5 text-[#DF5A2B]" />
              可执行专业场景（{filteredScenarios.length}）
            </h3>
            <span className="text-[13px] text-[#71717A]">
              明确查什么、需要什么、可以得到什么
            </span>
          </div>

          {filteredScenarios.length === 0 ? (
            <div className="bg-white border border-[#E5E5E3] rounded-2xl p-8 text-center text-[14px] text-[#71717A]">
              当前专业筛选下暂无预置代表场景，可切换为“查看全部专业”或直接切回提问模式检索。
            </div>
          ) : (
            filteredScenarios.map((sc) => {
              const hasDeep = Boolean(sc.deepScenarioId);
              return (
                <article
                  key={sc.id}
                  className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {hasDeep ? (
                          <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12px] font-medium inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3" /> 行业示范场景（可交互）
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#52525B] text-[12px]">
                            方法指引模板
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] text-[12px]">
                          主责：{sc.ownerRole}
                        </span>
                      </div>
                      <h4 className="text-[16px] font-semibold text-[#18181B]">{sc.title}</h4>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[13px]">
                    <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] px-3 py-2.5 space-y-0.5">
                      <div className="text-[12px] font-semibold text-[#71717A]">排查任务与重点</div>
                      <div className="text-[#18181B] leading-relaxed">{sc.whatToCheck}</div>
                    </div>
                    <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] px-3 py-2.5 space-y-0.5">
                      <div className="text-[12px] font-semibold text-[#71717A]">可形成结果与材料要求</div>
                      <div className="text-[#18181B] leading-relaxed">
                        {sc.expectedOutput}（需：{sc.requiredInputs.slice(0, 2).join('、')}）
                      </div>
                    </div>
                  </div>

                  {/* Recommended Tools */}
                  {domainId !== 'venue_special' && (
                    <div className="flex items-center gap-1.5 flex-wrap text-[12.5px]">
                      <span className="text-[#71717A] inline-flex items-center gap-1">
                        <Wrench className="w-3.5 h-3.5" /> 推荐工具：
                      </span>
                      {sc.recommendedTools.map((tk) => (
                        <span
                          key={tk}
                          className="px-2 py-0.5 rounded-md bg-[#F7F7F5] border border-[#E5E5E3] text-[#18181B] font-medium"
                        >
                          {TOOL_LABELS[tk]}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Actions (F01 FIX: ALWAYS carries full 7-domain industry + sub-sector + specialty + stage context!) */}
                  <div className="flex items-center justify-between gap-2.5 flex-wrap pt-2 border-t border-[#E5E5E3]">
                    <div className="flex items-center gap-2 flex-wrap">
                      {sc.deepScenarioId && (
                        <button
                          type="button"
                          onClick={() =>
                            openSceneWorkbench(sc.deepScenarioId!, sc.recommendedTools[0])
                          }
                          className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          打开行业示范工具
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const ctx = buildScenarioContext(sc);
                          const nextCat =
                            sc.id === 'sc-coal-output' || sc.id === 'sc-mach-dust-d02'
                              ? 'enterprise_fact'
                              : 'method';
                          setActiveScenarioContext(ctx);
                          setQueryIndustry(domainId);
                          setQueryEnterpriseId(ctx.enterpriseId ?? null);
                          setQueryCategory(nextCat);
                          setQueryViewMode('ask');
                          void runQuery({
                            category: nextCat,
                            queryText: sc.quickQueryPrompt,
                            sampleId:
                              sc.id === 'sc-coal-output'
                                ? 'sample_coal_window'
                                : sc.id === 'sc-mach-dust-d02'
                                  ? 'sample_dust_criterion'
                                  : undefined,
                            overrideIndustry: domainId,
                            overrideEnterpriseId: ctx.enterpriseId ?? null,
                            scenarioContext: ctx,
                          });
                        }}
                        className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[13.5px] font-medium cursor-pointer"
                      >
                        带入法规/方法咨询
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const ctx = buildScenarioContext(sc);
                        setActiveScenarioContext(ctx);
                        startDirectDraft('suspected', domainId, ctx);
                        setPcRoute('intake');
                      }}
                      className="h-9 px-3 rounded-lg text-[13px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      按此场景登记发现
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export const ProMethodOverviewPanel: React.FC = () => {
  const { openSceneWorkbench } = useApp();
  const [filterText, setFilterText] = useState('');

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return PRO_METHOD_CATALOG;
    return PRO_METHOD_CATALOG.filter(
      (m) =>
        m.productName.toLowerCase().includes(q) ||
        m.methodologyName.toLowerCase().includes(q) ||
        m.primaryOutput.toLowerCase().includes(q) ||
        m.applicableIndustries.some((i) => i.toLowerCase().includes(q)),
    );
  }, [filterText]);

  const demoSceneForTool = (tk: ProToolKey): string => {
    const match = DEEP_SCENE_WORKBENCHES.find((s) => s.recommendedTools.includes(tk));
    return match?.id || 'scene-huasheng-dust';
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-[19px] font-semibold text-[#18181B]">
            专业分析与咨询能力总览（共 20 项）
          </h2>
          <p className="text-[13.5px] text-[#71717A] mt-0.5">
            日常场景页仅推荐 2–3 项最适配工具；此处完整呈现平台全部专业方法，按需直接体验交互工具。
          </p>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="搜 JSA、HAZOP、FMEA、蝴蝶图、隔离..."
            className="h-10 w-72 pl-9 pr-3 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[14px]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((m) => (
          <article
            key={m.id}
            className="bg-white border border-[#E5E5E3] rounded-2xl p-5 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[12px] px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A]">
                      #{String(m.seq).padStart(2, '0')}
                    </span>
                    <span className="text-[13px] text-[#DF5A2B] font-medium">
                      {m.methodologyName}
                    </span>
                  </div>
                  <h3 className="text-[16.5px] font-semibold text-[#18181B] mt-1">
                    {m.productName}
                  </h3>
                </div>
                {m.interactiveToolKey && (
                  <button
                    type="button"
                    onClick={() =>
                      openSceneWorkbench(demoSceneForTool(m.interactiveToolKey!), m.interactiveToolKey)
                    }
                    className="shrink-0 px-3 py-1.5 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FFE8DE] text-[#DF5A2B] text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    体验工具 <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="text-[13.5px] text-[#18181B] leading-relaxed">
                <span className="text-[#71717A]">交互形态：</span>
                {m.uiForm}
              </div>
              <div className="text-[13.5px] text-[#18181B] leading-relaxed">
                <span className="text-[#71717A]">核心输出：</span>
                {m.primaryOutput}
              </div>
              <div className="text-[13px] text-[#71717A] space-y-1">
                <div>适用行业：{m.applicableIndustries.join(' · ')}</div>
                <div>典型使用者：{m.typicalUsers.join(' / ')} ｜ 所需输入：{m.requiredInputs.join('、')}</div>
              </div>
            </div>

            {m.caveatNote && (
              <div className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] px-3 py-2 text-[12.5px] text-[#71717A]">
                边界说明：{m.caveatNote}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
};
