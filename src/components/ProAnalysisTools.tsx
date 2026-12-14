import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  GitBranch,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Wrench,
} from 'lucide-react';
import { DEEP_SCENE_WORKBENCHES } from '../data/enterpriseMapDemoData';
import { DEMO_ROLE_PROFILES } from '../data/industryCatalogData';
import type {
  BowtieControlNode,
  JudgmentSourceType,
  ProToolKey,
} from '../types/proDomain';
import { useApp } from '../store/AppContext';

const SOURCE_STYLE: Record<JudgmentSourceType, { label: string; cls: string }> = {
  system_rule: { label: '系统计算', cls: 'bg-[#F3F3F1] text-[#18181B] border border-[#E5E5E3]' },
  ai_suggestion: { label: 'AI 分析建议', cls: 'bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]' },
  field_confirmed: { label: '现场已确认', cls: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]' },
  pro_conclusion: { label: '专业结论', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]' },
  mgmt_decision: { label: '管理决定', cls: 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]' },
};

const TOOL_META: Record<ProToolKey, { title: string; subtitle: string }> = {
  jsa: { title: '作业步骤排查', subtitle: 'JSA / JHA' },
  bowtie: { title: '风险路径与关键控制', subtitle: 'Bowtie 蝴蝶图' },
  hazop: { title: '工艺偏差分析', subtitle: 'HAZOP' },
  fmea: { title: '设备失效分析', subtitle: 'FMEA' },
  loto: { title: '危险能量隔离核对', subtitle: 'LOTO' },
  control_compare: { title: '整改方案比较', subtitle: '控制层级' },
};

const CONTROL_STATUS_STYLE: Record<
  BowtieControlNode['status'],
  { label: string; cls: string; border: string }
> = {
  effective: { label: '有效', cls: 'bg-[#ECFDF5] text-[#15803D]', border: 'border-[#BBF7D0]' },
  failed: { label: '失效', cls: 'bg-[#FEF2F2] text-[#B91C1C]', border: 'border-[#FECACA]' },
  pending_verify: { label: '待验证', cls: 'bg-[#FFF4F0] text-[#DF5A2B]', border: 'border-[#F5D0C5]' },
  not_applicable: { label: '不适用', cls: 'bg-[#F3F3F1] text-[#71717A]', border: 'border-[#E5E5E3]' },
};

export const ProSceneWorkbenchPanel: React.FC = () => {
  const {
    demoRole,
    activeSceneId,
    setActiveSceneId,
    activeToolKey,
    setActiveToolKey,
    conditionChangedScenes,
    toggleSceneConditionChange,
    returnToMapAfterDrilldown,
    setReturnToMapAfterDrilldown,
    openEnterpriseMap,
    openGovernanceProgram,
    openKnowledgeCitation,
    setWorkbenchViewMode,
    setSelectedCaseId,
    startDirectDraft,
    setPcRoute,
    d02CauseState,
    showToast,
  } = useApp();

  const scene =
    DEEP_SCENE_WORKBENCHES.find((s) => s.id === activeSceneId) || DEEP_SCENE_WORKBENCHES[0];
  const roleProfile =
    DEMO_ROLE_PROFILES.find((r) => r.key === demoRole) || DEMO_ROLE_PROFILES[2];
  const isConditionChanged = Boolean(conditionChangedScenes[scene.id]);

  const [sceneTab, setSceneTab] = useState<'inspect' | 'analyze' | 'rectify' | 'basis'>('analyze');
  const [showAllTools, setShowAllTools] = useState(false);
  const [expandedJudgmentIds, setExpandedJudgmentIds] = useState<string[]>([]);
  const [selectedControlId, setSelectedControlId] = useState<string | null>(null);
  const [controlStatusOverrides, setControlStatusOverrides] = useState<
    Record<string, BowtieControlNode['status']>
  >({});
  const [jsaCheckedMap, setJsaCheckedMap] = useState<Record<string, boolean>>({});
  const [lotoConfirmedMap, setLotoConfirmedMap] = useState<Record<string, boolean>>({});
  const [chosenControlOptionId, setChosenControlOptionId] = useState<string | null>(null);
  const [showSupportDetails, setShowSupportDetails] = useState(false);

  // Ensure selected tool belongs to current scene when switching scenes
  useEffect(() => {
    const available = showAllTools ? scene.allApplicableTools : scene.recommendedTools;
    if (!available.includes(activeToolKey)) {
      setActiveToolKey(scene.recommendedTools[0]);
    }
    setSelectedControlId(scene.bowtie?.controls[0]?.id || null);
    setChosenControlOptionId(scene.controlOptions?.find((o) => o.recommended)?.id || null);
  }, [scene.id]);

  const toggleJudgmentExpand = (id: string) => {
    setExpandedJudgmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const getControlStatus = (ctrl: BowtieControlNode) =>
    controlStatusOverrides[ctrl.id] ?? ctrl.status;

  const visibleToolKeys = showAllTools ? scene.allApplicableTools : scene.recommendedTools;
  const activeBowtieControl =
    scene.bowtie?.controls.find((c) => c.id === selectedControlId) ||
    scene.bowtie?.controls[0] ||
    null;

  const roleGuidance = scene.roleSpecificGuidance[demoRole];

  return (
    <div className="max-w-[1280px] mx-auto px-7 py-6 space-y-5">
      {/* Return-to-Map Breadcrumb Bar if Drilled Down from Enterprise Map */}
      {returnToMapAfterDrilldown && (
        <div className="rounded-xl border border-[#DF5A2B] bg-[#FFF4F0] px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-[13.5px] text-[#18181B]">
            当前正从 <strong>{scene.enterpriseName} · 企业隐患地图</strong> 下钻查看单项场景分析（返回时保留地图图层与筛选）。
          </span>
          <button
            type="button"
            onClick={() => {
              setReturnToMapAfterDrilldown(false);
              openEnterpriseMap(scene.enterpriseMapId);
            }}
            className="shrink-0 h-8.5 px-3.5 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回企业隐患地图
          </button>
        </div>
      )}

      {/* 5 Representative Industry Scene Switcher Strip */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[13px] font-medium text-[#71717A] mr-1">示范行业场景：</span>
        {DEEP_SCENE_WORKBENCHES.map((sc) => {
          const active = sc.id === scene.id;
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => setActiveSceneId(sc.id)}
              className={`px-3 py-1.5 rounded-xl text-[13.5px] font-medium border cursor-pointer transition-colors ${
                active
                  ? 'border-[#18181B] bg-[#18181B] text-white'
                  : 'border-[#E5E5E3] bg-white text-[#52525B] hover:bg-[#F7F7F5] hover:text-[#18181B]'
              }`}
            >
              {sc.domainLabel} · {sc.enterpriseName.split('（')[0]}
            </button>
          );
        })}
      </div>

      {/* Scene Context Header */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12.5px] font-medium">
                {scene.domainLabel} · {scene.subSectorLabel}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] text-[12.5px]">
                演示数据
              </span>
              {isConditionChanged && (
                <span className="px-2.5 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[12.5px] font-medium inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> 工况已变更 · 分析范围同步更新
                </span>
              )}
            </div>
            <h1 className="text-[20px] font-semibold text-[#18181B]">{scene.objectPath}</h1>
            <div className="text-[14px] text-[#52525B]">{scene.operatingCondition}</div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {scene.alternateConditionLabel && (
              <button
                type="button"
                onClick={() => toggleSceneConditionChange(scene.id)}
                className={`h-9.5 px-3.5 rounded-xl border text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  isConditionChanged
                    ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                    : 'border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {isConditionChanged ? '恢复原基准工况' : '模拟工况/型式变更'}
              </button>
            )}
            <button
              type="button"
              onClick={() => openEnterpriseMap(scene.enterpriseMapId, 'topology')}
              className="h-9.5 px-3.5 rounded-xl border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FFE8DE] text-[#DF5A2B] text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MapPin className="w-4 h-4" />
              在企业地图查看系统关联
            </button>
          </div>
        </div>

        {/* Dynamic Path-Adjustment Banner when Condition/Equipment Type Changes */}
        {isConditionChanged && scene.alternateConditionNote && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 flex items-start gap-2.5 text-[13.5px] text-[#B91C1C]">
            <AlertTriangle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                {scene.alternateConditionLabel}（分析路径已动态调整，不继续沿用已失效规则）
              </div>
              <div className="leading-relaxed">{scene.alternateConditionNote}</div>
            </div>
          </div>
        )}

        {/* Role-Adaptive Focus Strip (Shows how different roles see different priorities!) */}
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 text-[13px]">
              <span className="px-2 py-0.5 rounded bg-[#18181B] text-white font-medium">
                {roleProfile.shortLabel}
              </span>
              <span className="font-semibold text-[#18181B]">{roleGuidance.headline}</span>
            </div>
            <div className="text-[13px] text-[#71717A]">
              当前推荐下一步：{roleGuidance.primaryAction}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSupportDetails((v) => !v)}
            className="text-[13px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Sliders className="w-3.5 h-3.5" />
            {showSupportDetails ? '收起四项支撑摘要' : '审核 · 适配 · 证据 · 维护摘要'}
          </button>
        </div>

        {/* Lightweight 4 Supporting Capabilities (Inline on-demand, NEVER 4 giant permanent cards) */}
        {showSupportDetails && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[13px] pt-1">
            <div className="rounded-xl border border-[#E5E5E3] bg-white px-3.5 py-2.5">
              <span className="font-semibold text-[#18181B]">专业审核：</span>
              <span className="text-[#52525B]">{scene.supportBadges.reviewSummary}</span>
            </div>
            <div className="rounded-xl border border-[#E5E5E3] bg-white px-3.5 py-2.5">
              <span className="font-semibold text-[#18181B]">企业适配：</span>
              <span className="text-[#52525B]">{scene.supportBadges.enterpriseFitSummary}</span>
            </div>
            <div className="rounded-xl border border-[#E5E5E3] bg-white px-3.5 py-2.5">
              <span className="font-semibold text-[#18181B]">证据核实：</span>
              <span className="text-[#52525B]">{scene.supportBadges.evidenceStatusSummary}</span>
            </div>
            <div className="rounded-xl border border-[#E5E5E3] bg-white px-3.5 py-2.5">
              <span className="font-semibold text-[#18181B]">持续维护：</span>
              <span className="text-[#52525B]">{scene.supportBadges.maintenanceSummary}</span>
            </div>
          </div>
        )}

        {/* 4 Task Tabs */}
        <div className="flex items-center gap-2 border-t border-[#E5E5E3] pt-3.5 flex-wrap">
          {(
            [
              { key: 'inspect', label: '1. 检查与材料' },
              { key: 'analyze', label: '2. 专业分析（推荐工具）' },
              { key: 'rectify', label: '3. 整改与验证' },
              { key: 'basis', label: '4. 依据与相似案例对照' },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSceneTab(t.key)}
              className={`px-4 py-2 rounded-xl text-[14px] font-medium cursor-pointer transition-colors ${
                sceneTab === t.key
                  ? 'bg-[#18181B] text-white'
                  : 'bg-[#F7F7F5] text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ==================== TAB 1: 检查与材料（含轻量 4 要素判断卡） ==================== */}
      {sceneTab === 'inspect' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-[16px] font-semibold text-[#18181B]">
                场景核心发现与协同判断（区分模型建议、规则计算与岗位结论）
              </h2>
              <div className="flex items-center gap-2">
                {scene.linkedCaseId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCaseId(scene.linkedCaseId!);
                      setWorkbenchViewMode('cases');
                    }}
                    className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13.5px] font-medium text-[#18181B] cursor-pointer"
                  >
                    打开关联检查单 {scene.linkedCaseId} →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    startDirectDraft('suspected', scene.domainId === 'coal' ? 'coal' : 'industrial');
                    setPcRoute('intake');
                  }}
                  className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4" />
                  按当前场景补充登记
                </button>
              </div>
            </div>
            <p className="text-[14.5px] text-[#52525B] leading-relaxed">{scene.summaryFinding}</p>
          </div>

          {/* Lightweight Judgment Cards (4 default elements + expandable full evidence chain) */}
          {scene.judgments.map((jd) => {
            const expanded = expandedJudgmentIds.includes(jd.id);
            const src = SOURCE_STYLE[jd.source];
            return (
              <article
                key={jd.id}
                className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2.5 py-0.5 rounded text-[12.5px] font-medium ${src.cls}`}>
                        {src.label}
                      </span>
                      <span className="text-[13px] text-[#71717A]">
                        负责角色：<strong className="text-[#18181B]">{jd.ownerRole}</strong>
                      </span>
                      <span className="text-[12.5px] text-[#A1A1AA] tabular-nums">{jd.judgedAt}</span>
                    </div>
                    <h3 className="text-[16px] font-semibold text-[#18181B] leading-snug">
                      {jd.conclusion}
                    </h3>
                    <div className="text-[14px] text-[#52525B]">
                      <span className="text-[#71717A]">关键依据 / 缺口：</span>
                      {jd.keyBasisOrGap}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleJudgmentExpand(jd.id)}
                    className="shrink-0 px-3 py-1.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[13px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    {expanded ? '收起依据链' : '展开事实、假设与依据'}
                  </button>
                </div>

                <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap text-[13.5px]">
                  <span className="text-[#18181B]">
                    <span className="text-[#DF5A2B] font-medium">下一步动作：</span>
                    {jd.nextAction}
                  </span>
                  {jd.reviewerNote && (
                    <span className="text-[12.5px] text-[#71717A]">{jd.reviewerNote}</span>
                  )}
                </div>

                {expanded && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#E5E5E3] text-[13.5px]">
                    <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                      <div className="font-semibold text-[#15803D]">已核实事实</div>
                      {jd.facts.map((f, i) => (
                        <div key={i} className="text-[#18181B]">• {f}</div>
                      ))}
                      <div className="font-semibold text-[#18181B] pt-2">分析方法与引用材料</div>
                      <div className="text-[#52525B]">方法：{jd.methodUsed}</div>
                      <div className="text-[#52525B]">材料：{jd.referencedMaterials.join(' ｜ ')}</div>
                    </div>
                    <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                      <div className="font-semibold text-[#DF5A2B]">前提假设与适用条件</div>
                      {jd.assumptions.map((a, i) => (
                        <div key={i} className="text-[#18181B]">• 假设：{a}</div>
                      ))}
                      {jd.applicableConditions.map((c, i) => (
                        <div key={i} className="text-[#52525B]">• 条件：{c}</div>
                      ))}
                      <div className="font-semibold text-[#B91C1C] pt-2">仍不确定项</div>
                      {jd.uncertainties.map((u, i) => (
                        <div key={i} className="text-[#B91C1C]">• {u}</div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* ==================== TAB 2: 专业分析（6 种异构工具，上下文共享） ==================== */}
      {sceneTab === 'analyze' && (
        <div className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden">
          {/* Tool Switcher Bar (Shows 2-3 recommended tools by default, expandable to all) */}
          <div className="px-5 py-4 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5 mr-1">
                <Wrench className="w-4 h-4 text-[#DF5A2B]" />
                本场景适用工具：
              </span>
              {visibleToolKeys.map((tk) => {
                const active = activeToolKey === tk;
                const isRec = scene.recommendedTools.includes(tk);
                return (
                  <button
                    key={tk}
                    type="button"
                    onClick={() => setActiveToolKey(tk)}
                    className={`px-3.5 py-2 rounded-xl border text-[13.5px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                        : 'border-[#E5E5E3] bg-white text-[#18181B] hover:bg-[#EFEFED]'
                    }`}
                  >
                    {TOOL_META[tk].title}
                    <span className="text-[12px] text-[#71717A] ml-1.5">
                      {TOOL_META[tk].subtitle}
                    </span>
                    {isRec && !active && (
                      <span className="ml-1.5 text-[11px] text-[#DF5A2B]">推荐</span>
                    )}
                  </button>
                );
              })}
            </div>

            {scene.allApplicableTools.length > scene.recommendedTools.length && (
              <button
                type="button"
                onClick={() => setShowAllTools((v) => !v)}
                className="text-[13px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
              >
                {showAllTools ? '仅看推荐工具' : `展开全部适用工具（${scene.allApplicableTools.length}）`}
              </button>
            )}
          </div>

          {/* Active Heterogeneous Tool Workspace */}
          <div className="p-6">
            {/* ---- TOOL 1: BOWTIE 风险路径与关键控制 ---- */}
            {activeToolKey === 'bowtie' && scene.bowtie && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-[17px] font-semibold text-[#18181B]">
                      风险路径与关键控制（Bowtie）
                    </h3>
                    <p className="text-[13.5px] text-[#71717A] mt-0.5">
                      危险源：{scene.bowtie.hazardSource} · 点击任意控制节点可查看验证证据并更新控制状态
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D]">有效</span>
                    <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C]">失效</span>
                    <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B]">待验证</span>
                    <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A]">不适用</span>
                  </div>
                </div>

                {/* 3-Column Interactive Bowtie Diagram */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                  {/* Left: Causes & Prevention Controls */}
                  <div className="lg:col-span-4 space-y-2.5">
                    <div className="text-[13px] font-semibold text-[#71717A] uppercase tracking-wide">
                      诱发原因与预防控制（左侧屏障）
                    </div>
                    {scene.bowtie.controls
                      .filter((c) => c.side === 'prevention')
                      .map((ctrl) => {
                        const st = getControlStatus(ctrl);
                        const stStyle = CONTROL_STATUS_STYLE[st];
                        const isSel = activeBowtieControl?.id === ctrl.id;
                        return (
                          <button
                            key={ctrl.id}
                            type="button"
                            onClick={() => setSelectedControlId(ctrl.id)}
                            className={`w-full text-left rounded-xl border p-3.5 space-y-1.5 transition-all cursor-pointer ${
                              isSel
                                ? 'border-[#18181B] bg-[#FAFAFA] ring-1 ring-[#18181B]'
                                : `${stStyle.border} bg-white hover:bg-[#FAFAFA]`
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] text-[#71717A]">{ctrl.branchTitle}</span>
                              <div className="flex items-center gap-1.5">
                                {ctrl.isKeyControl && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#18181B] text-white text-[11px]">
                                    关键控制
                                  </span>
                                )}
                                <span className={`px-2 py-0.5 rounded text-[11.5px] font-medium ${stStyle.cls}`}>
                                  {stStyle.label}
                                </span>
                              </div>
                            </div>
                            <div className="text-[14.5px] font-semibold text-[#18181B]">
                              {ctrl.controlName}
                            </div>
                            <div className="text-[12.5px] text-[#71717A] line-clamp-2">
                              {ctrl.evidenceSummary}
                            </div>
                          </button>
                        );
                      })}
                  </div>

                  {/* Center: Top Event */}
                  <div className="lg:col-span-4 flex flex-col justify-center">
                    <div className="rounded-2xl border-2 border-[#DF5A2B] bg-[#FFF4F0] p-5 text-center space-y-3">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-[#F5D0C5] text-[#DF5A2B] text-[12px] font-semibold">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        顶上失控事件
                      </div>
                      <div className="text-[16.5px] font-semibold text-[#18181B] leading-snug">
                        {scene.bowtie.topEvent}
                      </div>
                      <div className="text-left rounded-xl bg-white/80 border border-[#F5D0C5] p-3 text-[12.5px] text-[#52525B] space-y-1">
                        <div className="font-semibold text-[#18181B]">潜在诱因：</div>
                        {scene.bowtie.causes.map((c, i) => (
                          <div key={i}>• {c}</div>
                        ))}
                      </div>
                      <div className="text-left rounded-xl bg-white/80 border border-[#F5D0C5] p-3 text-[12.5px] text-[#B91C1C] space-y-1">
                        <div className="font-semibold">失控后果：</div>
                        {scene.bowtie.consequences.map((c, i) => (
                          <div key={i}>• {c}</div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right: Mitigation Controls */}
                  <div className="lg:col-span-4 space-y-2.5">
                    <div className="text-[13px] font-semibold text-[#71717A] uppercase tracking-wide">
                      减缓与应急控制（右侧屏障）
                    </div>
                    {scene.bowtie.controls
                      .filter((c) => c.side === 'mitigation')
                      .map((ctrl) => {
                        const st = getControlStatus(ctrl);
                        const stStyle = CONTROL_STATUS_STYLE[st];
                        const isSel = activeBowtieControl?.id === ctrl.id;
                        return (
                          <button
                            key={ctrl.id}
                            type="button"
                            onClick={() => setSelectedControlId(ctrl.id)}
                            className={`w-full text-left rounded-xl border p-3.5 space-y-1.5 transition-all cursor-pointer ${
                              isSel
                                ? 'border-[#18181B] bg-[#FAFAFA] ring-1 ring-[#18181B]'
                                : `${stStyle.border} bg-white hover:bg-[#FAFAFA]`
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] text-[#71717A]">{ctrl.branchTitle}</span>
                              <div className="flex items-center gap-1.5">
                                {ctrl.isKeyControl && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#18181B] text-white text-[11px]">
                                    关键控制
                                  </span>
                                )}
                                <span className={`px-2 py-0.5 rounded text-[11.5px] font-medium ${stStyle.cls}`}>
                                  {stStyle.label}
                                </span>
                              </div>
                            </div>
                            <div className="text-[14.5px] font-semibold text-[#18181B]">
                              {ctrl.controlName}
                            </div>
                            <div className="text-[12.5px] text-[#71717A] line-clamp-2">
                              {ctrl.evidenceSummary}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Selected Control Node Drilldown Drawer */}
                {activeBowtieControl && (
                  <div className="rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <span className="text-[12.5px] text-[#71717A]">当前选中控制节点下钻：</span>
                        <h4 className="text-[16px] font-semibold text-[#18181B]">
                          {activeBowtieControl.controlName}
                        </h4>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[12.5px] text-[#71717A]">核验状态更新：</span>
                        {(
                          [
                            { k: 'effective', l: '有效' },
                            { k: 'failed', l: '失效' },
                            { k: 'pending_verify', l: '待验证' },
                            { k: 'not_applicable', l: '不适用' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.k}
                            type="button"
                            onClick={() => {
                              setControlStatusOverrides((prev) => ({
                                ...prev,
                                [activeBowtieControl.id]: opt.k,
                              }));
                              showToast(`已将「${activeBowtieControl.controlName}」标记为：${opt.l}`);
                            }}
                            className={`px-2.5 py-1 rounded-lg border text-[12.5px] font-medium cursor-pointer ${
                              getControlStatus(activeBowtieControl) === opt.k
                                ? 'border-[#18181B] bg-[#18181B] text-white'
                                : 'border-[#E5E5E3] bg-white text-[#52525B] hover:bg-[#EFEFED]'
                            }`}
                          >
                            {opt.l}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13.5px]">
                      <div className="rounded-xl bg-white border border-[#E5E5E3] p-3">
                        <div className="text-[12px] text-[#71717A]">性能要求</div>
                        <div className="text-[#18181B] mt-1 leading-relaxed">
                          {activeBowtieControl.performanceRequirement}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white border border-[#E5E5E3] p-3">
                        <div className="text-[12px] text-[#71717A]">验证方法与责任角色</div>
                        <div className="text-[#18181B] mt-1 leading-relaxed">
                          {activeBowtieControl.verificationMethod}（责任：{activeBowtieControl.ownerRole}）
                        </div>
                      </div>
                      <div className="rounded-xl bg-white border border-[#E5E5E3] p-3">
                        <div className="text-[12px] text-[#71717A]">当前证据与缺口</div>
                        <div className="text-[#18181B] mt-1 leading-relaxed">
                          {activeBowtieControl.evidenceSummary}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ---- TOOL 2: JSA 作业步骤排查 ---- */}
            {activeToolKey === 'jsa' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-[17px] font-semibold text-[#18181B]">
                      作业步骤排查（JSA / JHA）
                    </h3>
                    <p className="text-[13.5px] text-[#71717A] mt-0.5">
                      将作业步骤与人员、工具、风险及现有控制逐一对应，勾选生成本次作业核查清单。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => showToast('已按勾选步骤生成本次作业现场核查清单（不自动创建隐患单）')}
                    className="h-9.5 px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-medium cursor-pointer"
                  >
                    生成本次作业检查清单
                  </button>
                </div>

                {scene.jsaSteps ? (
                  <div className="border border-[#E5E5E3] rounded-xl overflow-x-auto">
                    <table className="w-full min-w-[820px] text-left border-collapse text-[14px]">
                      <thead>
                        <tr className="bg-[#FAFAFA] border-b border-[#E5E5E3] text-[13px] text-[#71717A]">
                          <th className="py-3 px-3.5 w-16">纳入</th>
                          <th className="py-3 px-3.5">步骤与作业人员/工具</th>
                          <th className="py-3 px-3.5">主要风险</th>
                          <th className="py-3 px-3.5">现有控制与缺口说明</th>
                          <th className="py-3 px-3.5 w-28">核查状态</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E3]">
                        {scene.jsaSteps.map((row) => {
                          const checked = jsaCheckedMap[row.id] ?? row.checkedForTask;
                          return (
                            <tr key={row.id} className="hover:bg-[#FAFAFA]">
                              <td className="py-3.5 px-3.5 align-top">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setJsaCheckedMap((prev) => ({ ...prev, [row.id]: !checked }))
                                  }
                                  className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                                    checked
                                      ? 'bg-[#DF5A2B] text-white'
                                      : 'border border-[#D4D4D2] bg-white'
                                  }`}
                                >
                                  {checked && <Check className="w-3.5 h-3.5" />}
                                </button>
                              </td>
                              <td className="py-3.5 px-3.5 align-top space-y-1">
                                <div className="font-semibold text-[#18181B]">
                                  步骤 {row.stepNo}：{row.stepName}
                                </div>
                                <div className="text-[12.5px] text-[#71717A]">
                                  {row.personnelAndTools}
                                </div>
                              </td>
                              <td className="py-3.5 px-3.5 align-top text-[#18181B]">
                                {row.hazard}
                              </td>
                              <td className="py-3.5 px-3.5 align-top space-y-1">
                                <div className="text-[#52525B]">{row.existingControls}</div>
                                <div
                                  className={`text-[12.5px] ${
                                    row.gapStatus === 'gap'
                                      ? 'text-[#B91C1C] font-medium'
                                      : row.gapStatus === 'pending'
                                        ? 'text-[#DF5A2B]'
                                        : 'text-[#15803D]'
                                  }`}
                                >
                                  核查说明：{row.gapNote}
                                </div>
                              </td>
                              <td className="py-3.5 px-3.5 align-top">
                                <span
                                  className={`inline-block px-2.5 py-0.5 rounded text-[12px] font-medium ${
                                    row.gapStatus === 'gap'
                                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                      : row.gapStatus === 'pending'
                                        ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                                        : 'bg-[#ECFDF5] text-[#15803D]'
                                  }`}
                                >
                                  {row.gapStatus === 'gap'
                                    ? '存在缺口'
                                    : row.gapStatus === 'pending'
                                      ? '待补核实'
                                      : '已落实'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 text-[14px] text-[#52525B]">
                    当前场景默认重点为设备与风险路径分析；可切换到「煤矿 1203」「电力 110kV」「建筑群塔」体验完整预置 JSA 作业步骤表，或按当前工况直接新增作业步骤。
                  </div>
                )}
              </div>
            )}

            {/* ---- TOOL 3: HAZOP 工艺偏差分析 ---- */}
            {activeToolKey === 'hazop' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[17px] font-semibold text-[#18181B]">
                    工艺偏差分析（HAZOP）
                  </h3>
                  <p className="text-[13.5px] text-[#71717A] mt-0.5">
                    按工艺节点、设计意图与引导词逐项分析偏差原因、后果、现有保护与工程资料缺口（不编造 SIL/失效率）。
                  </p>
                </div>

                {scene.hazopRows ? (
                  <div className="border border-[#E5E5E3] rounded-xl overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left border-collapse text-[13.5px]">
                      <thead>
                        <tr className="bg-[#FAFAFA] border-b border-[#E5E5E3] text-[13px] text-[#71717A]">
                          <th className="py-3 px-3.5">工艺节点与设计意图</th>
                          <th className="py-3 px-3.5">参数 / 引导词与偏差</th>
                          <th className="py-3 px-3.5">原因与后果</th>
                          <th className="py-3 px-3.5">现有保护措施</th>
                          <th className="py-3 px-3.5">资料缺口与专业行动</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E3]">
                        {scene.hazopRows.map((hz) => (
                          <tr key={hz.id} className="hover:bg-[#FAFAFA]">
                            <td className="py-3.5 px-3.5 align-top space-y-1">
                              <div className="font-semibold text-[#18181B]">{hz.nodeName}</div>
                              <div className="text-[12.5px] text-[#71717A]">{hz.designIntent}</div>
                            </td>
                            <td className="py-3.5 px-3.5 align-top space-y-1">
                              <span className="inline-block px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12px] font-medium">
                                {hz.parameterGuideword}
                              </span>
                              <div className="font-medium text-[#18181B]">{hz.deviation}</div>
                            </td>
                            <td className="py-3.5 px-3.5 align-top space-y-1">
                              <div>
                                <strong className="text-[#18181B]">原因：</strong>
                                {hz.possibleCauses}
                              </div>
                              <div className="text-[#B91C1C]">
                                <strong>后果：</strong>
                                {hz.consequences}
                              </div>
                            </td>
                            <td className="py-3.5 px-3.5 align-top text-[#52525B]">
                              {hz.existingSafeguards}
                            </td>
                            <td className="py-3.5 px-3.5 align-top space-y-1.5">
                              <div className="text-[#18181B]">{hz.materialGapOrAction}</div>
                              {hz.needsEngineeringReview && (
                                <span className="inline-block px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-medium">
                                  需工艺/仪表工程论证
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 text-[14px] text-[#52525B]">
                    HAZOP 适用于连续/间歇反应工艺与煤气等管网场景；请切换上方「化工 · 恒安化工」查看完整的 R-101 放热反应釜冷却偏差分析表。
                  </div>
                )}
              </div>
            )}

            {/* ---- TOOL 4: FMEA 设备失效与影响分析 ---- */}
            {activeToolKey === 'fmea' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[17px] font-semibold text-[#18181B]">
                    设备失效与影响分析（FMEA）
                  </h3>
                  <p className="text-[13.5px] text-[#71717A] mt-0.5">
                    按功能—部件—失效模式—局部与系统影响—发现手段—处理对策展开；缺少历史运行数据时如实标为待补充，不编造虚假 RPN 评分。
                  </p>
                </div>

                {scene.fmeaRows ? (
                  <div className="border border-[#E5E5E3] rounded-xl overflow-x-auto">
                    <table className="w-full min-w-[880px] text-left border-collapse text-[13.5px]">
                      <thead>
                        <tr className="bg-[#FAFAFA] border-b border-[#E5E5E3] text-[13px] text-[#71717A]">
                          <th className="py-3 px-3.5">功能与部件</th>
                          <th className="py-3 px-3.5">失效模式</th>
                          <th className="py-3 px-3.5">局部与系统级影响</th>
                          <th className="py-3 px-3.5">发现手段与现状</th>
                          <th className="py-3 px-3.5">维护 / 改进对策</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E3]">
                        {scene.fmeaRows.map((fm) => (
                          <tr key={fm.id} className="hover:bg-[#FAFAFA]">
                            <td className="py-3.5 px-3.5 align-top space-y-1">
                              <div className="font-semibold text-[#18181B]">{fm.component}</div>
                              <div className="text-[12.5px] text-[#71717A]">{fm.functionName}</div>
                            </td>
                            <td className="py-3.5 px-3.5 align-top font-medium text-[#18181B]">
                              {fm.failureMode}
                            </td>
                            <td className="py-3.5 px-3.5 align-top text-[#B91C1C]">
                              {fm.localAndSystemEffect}
                            </td>
                            <td className="py-3.5 px-3.5 align-top space-y-1.5">
                              <div className="text-[#52525B]">{fm.detectionMethod}</div>
                              <div className="text-[12.5px] text-[#18181B]">{fm.currentCondition}</div>
                              {fm.dataStatus === 'missing_runtime_data' && (
                                <span className="inline-block px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[11.5px] font-medium">
                                  缺运行/检验记录（待补，不编造 RPN）
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-3.5 align-top text-[#18181B]">
                              {fm.recommendedAction}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 text-[14px] text-[#52525B]">
                    可切换至「工贸 · 华盛精密制造（D-02 除尘器）」或「电力 · 滨海变电站（开关柜五防）」查看完整设备 FMEA 失效分析表。
                  </div>
                )}
              </div>
            )}

            {/* ---- TOOL 5: LOTO 危险能量隔离核对 ---- */}
            {activeToolKey === 'loto' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[17px] font-semibold text-[#18181B]">
                    危险能量隔离条件核对（LOTO）
                  </h3>
                  <p className="text-[13.5px] text-[#71717A] mt-0.5">
                    逐项核对电能、气源、机械势能或介质隔离边界与锁定验电方式，未确认项明确阻断开工。
                  </p>
                </div>

                {scene.lotoPoints ? (
                  <div className="space-y-2.5">
                    {scene.lotoPoints.map((pt) => {
                      const confirmed = lotoConfirmedMap[pt.id] ?? pt.status === 'confirmed';
                      return (
                        <div
                          key={pt.id}
                          className={`rounded-xl border p-4 flex items-start justify-between gap-4 flex-wrap ${
                            confirmed
                              ? 'border-[#BBF7D0] bg-[#ECFDF5]/40'
                              : 'border-[#F5D0C5] bg-[#FFF4F0]/40'
                          }`}
                        >
                          <div className="space-y-1.5 flex-1 min-w-0 text-[14px]">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-[#18181B] text-white text-[12px] font-medium">
                                {pt.energyType}
                              </span>
                              <span className="font-semibold text-[#18181B]">
                                {pt.boundaryEquipment}
                              </span>
                              <span className="text-[12.5px] text-[#71717A]">
                                对应作业：{pt.correspondingStep}
                              </span>
                            </div>
                            <div className="text-[#18181B]">
                              <span className="text-[#71717A]">隔离点：</span>
                              {pt.isolationPoint}
                            </div>
                            <div className="text-[#52525B] text-[13.5px]">
                              <span className="text-[#71717A]">锁牌与验证方式：</span>
                              {pt.lockTagVerifyMethod}
                            </div>
                            <div className="text-[12.5px] text-[#71717A]">备注：{pt.note}</div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setLotoConfirmedMap((prev) => ({ ...prev, [pt.id]: !confirmed }));
                              showToast(
                                !confirmed
                                  ? `已现场确认隔离点：${pt.boundaryEquipment}`
                                  : `已将「${pt.boundaryEquipment}」改回未确认状态`,
                              );
                            }}
                            className={`shrink-0 h-9.5 px-3.5 rounded-xl font-medium text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer ${
                              confirmed
                                ? 'bg-[#16A34A] text-white'
                                : 'border border-[#DF5A2B] bg-white text-[#DF5A2B] hover:bg-[#FFF4F0]'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {confirmed ? '隔离已现场确认' : '点击确认隔离'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 text-[14px] text-[#52525B]">
                    可切换至「煤矿 · 清河煤矿 1203」或「电力 · 滨海 110kV 变电站」体验完整的一次/二次/机械势能隔离点核对清单。
                  </div>
                )}
              </div>
            )}

            {/* ---- TOOL 6: 整改方案比较（控制措施层级） ---- */}
            {activeToolKey === 'control_compare' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[17px] font-semibold text-[#18181B]">
                    整改方案并列比较（控制措施层级）
                  </h3>
                  <p className="text-[13.5px] text-[#71717A] mt-0.5">
                    按“消除/替代 → 工程控制 → 管理控制 → 个体防护”并列比较适用条件、实施约束、验证要求与剩余风险。
                  </p>
                </div>

                {scene.controlOptions ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {scene.controlOptions.map((opt) => {
                      const selected = chosenControlOptionId === opt.id;
                      return (
                        <div
                          key={opt.id}
                          className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                            selected
                              ? 'border-[#DF5A2B] bg-[#FFFBF9] ring-1 ring-[#DF5A2B]'
                              : 'border-[#E5E5E3] bg-white'
                          }`}
                        >
                          <div className="space-y-2 text-[13.5px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2.5 py-0.5 rounded bg-[#F3F3F1] text-[#18181B] text-[12.5px] font-semibold">
                                {opt.hierarchyLevel}
                              </span>
                              {opt.recommended && (
                                <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] text-[12px] font-medium">
                                  当前工况推荐
                                </span>
                              )}
                            </div>
                            <h4 className="text-[15.5px] font-semibold text-[#18181B]">
                              {opt.optionTitle}
                            </h4>
                            <div>
                              <span className="text-[#71717A]">适用条件：</span>
                              {opt.applicableCondition}
                            </div>
                            <div>
                              <span className="text-[#71717A]">实施约束：</span>
                              {opt.implementationConstraint}
                            </div>
                            <div>
                              <span className="text-[#71717A]">验证要求：</span>
                              {opt.verificationRequirement}
                            </div>
                            <div className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] px-3 py-2 text-[13px] text-[#52525B]">
                              剩余风险说明：{opt.residualRiskNote}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setChosenControlOptionId(opt.id);
                              showToast(`已选定「${opt.hierarchyLevel}」方案作为整改建议`);
                            }}
                            className={`h-9.5 px-3.5 rounded-xl text-[13.5px] font-medium cursor-pointer ${
                              selected
                                ? 'bg-[#DF5A2B] text-white'
                                : 'border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B]'
                            }`}
                          >
                            {selected ? '已选定为推荐整改方案' : '选定此方案'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 text-[14px] text-[#52525B]">
                    可切换至「工贸 · 华盛精密制造」「化工 · 恒安化工」或「建筑 · 锦程建设」体验四层级整改方案并列比较。
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: 整改与验证 ==================== */}
      {sceneTab === 'rectify' && (
        <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-[16.5px] font-semibold text-[#18181B]">
                整改联动与企业级专项挂接
              </h2>
              <p className="text-[13.5px] text-[#71717A] mt-0.5">
                单项整改遵循既有逐项核查、签收、反馈与复查闭环；若涉及共用设施缺陷，则直接关联至企业专项治理（不复制/删除原分项）。
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {scene.linkedCaseId && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCaseId(scene.linkedCaseId!);
                    setWorkbenchViewMode('cases');
                  }}
                  className="h-9.5 px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  前往逐项整改与复查（{scene.linkedCaseId}）
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              {scene.id === 'scene-huasheng-dust' && (
                <button
                  type="button"
                  onClick={() => openGovernanceProgram('PRG-20261212-D02')}
                  className="h-9.5 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <GitBranch className="w-4 h-4" />
                  查看 D-02 企业专项治理（状态：
                  {d02CauseState === 'confirmed'
                    ? '共因已确认'
                    : d02CauseState === 'rejected'
                      ? '已否定共因'
                      : '待核关联'}
                  ）
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-4 text-[14px] text-[#52525B] space-y-1.5">
            <div className="font-semibold text-[#18181B] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
              当前场景整改与复查边界说明
            </div>
            <div>• 专业分析通过不自动等于隐患成立；上传材料不自动等于采信。</div>
            <div>• 签收任务不自动完成整改；待核查分项在未核实前不能直接复查核销。</div>
            <div>• 若本次分析发现了共性设备/系统原因，可通过“企业隐患地图 → 系统关联”形成跨部门企业专项治理。</div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: 依据与相似案例对照 ==================== */}
      {sceneTab === 'basis' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3">
            <h2 className="text-[16px] font-semibold text-[#18181B]">适用法规与技术依据</h2>
            <div className="space-y-2.5">
              {scene.citationRefs.map((cit) => (
                <div
                  key={cit.ref + cit.title}
                  className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div>
                    <div className="text-[15px] font-medium text-[#18181B]">{cit.title}</div>
                    <div className="text-[13px] text-[#16A34A] mt-0.5">{cit.versionLabel}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openKnowledgeCitation(cit.snapshot, cit.ref, scene.objectPath)}
                    className="px-3 py-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13.5px] font-medium text-[#DF5A2B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    回看原文
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3.5">
            <div>
              <h2 className="text-[16px] font-semibold text-[#18181B]">
                相似案例对照（事件学习，非本企业证据）
              </h2>
              <div className="text-[14.5px] font-medium text-[#DF5A2B] mt-1">
                {scene.similarCaseComparison.caseTitle}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13.5px]">
              <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#18181B]">相似点</div>
                {scene.similarCaseComparison.similarities.map((s, i) => (
                  <div key={i} className="text-[#52525B]">• {s}</div>
                ))}
              </div>
              <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#18181B]">与本企业不同点</div>
                {scene.similarCaseComparison.differences.map((d, i) => (
                  <div key={i} className="text-[#52525B]">• {d}</div>
                ))}
              </div>
              <div className="rounded-xl border border-[#F5D0C5] bg-[#FFF4F0]/50 p-3.5 space-y-1.5">
                <div className="font-semibold text-[#DF5A2B]">本次应追加核查项</div>
                {scene.similarCaseComparison.extraChecksToAdd.map((e, i) => (
                  <div key={i} className="text-[#18181B]">• {e}</div>
                ))}
              </div>
            </div>

            <div className="text-[12.5px] text-[#71717A]">
              说明：{scene.similarCaseComparison.disclaimer}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
