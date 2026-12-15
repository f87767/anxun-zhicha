import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  GitBranch,
  Grid,
  HelpCircle,
  History,
  Layers,
  Map as MapIcon,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ENTERPRISE_MAP_PROFILES } from '../data/enterpriseMapDemoData';
import type {
  CoverageMatrixCell,
  EnterpriseInsightItem,
  JudgmentSourceType,
  MapLayerKey,
  MapSubView,
  MatrixCellStatus,
} from '../types/proDomain';
import { useApp } from '../store/AppContext';
import {
  computeEnterpriseMapSnapshot,
  resolveInsightTraceableItems,
  type DerivedZoneMetrics,
} from '../services/mapSelectors';
import { DEMO_TODAY } from '../services/metricsEngine';

const LAYER_OPTIONS: { key: MapLayerKey; label: string }[] = [
  { key: 'confirmed_hazards', label: '确认隐患' },
  { key: 'pending_clues', label: '待核线索' },
  { key: 'active_work', label: '当前作业' },
  { key: 'key_controls', label: '关键控制状态' },
  { key: 'overdue', label: '逾期整改' },
  { key: 'uncovered', label: '未覆盖区域' },
];

const MATRIX_STATUS_META: Record<MatrixCellStatus, { label: string; cls: string }> = {
  checked_clean: { label: '已查无隐患', cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' },
  confirmed_hazard: { label: '存在确认隐患', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] font-semibold' },
  pending_verify: { label: '待核实', cls: 'bg-[#FFF4F0] text-[#DF5A2B] border-[#F5D0C5] font-medium' },
  rectifying: { label: '整改中', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  expired_material: { label: '材料过期', cls: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A] border-dashed' },
  uncovered: { label: '未覆盖(未知)', cls: 'bg-[#F3F3F1] text-[#52525B] border-[#D4D4D2] border-dashed' },
  not_applicable: { label: '不适用', cls: 'bg-white text-[#A1A1AA] border-[#EFEFED]' },
};

const SOURCE_BADGE: Record<JudgmentSourceType, { label: string; cls: string }> = {
  system_rule: { label: '系统统计', cls: 'bg-[#F3F3F1] text-[#18181B]' },
  ai_suggestion: { label: 'AI 待核建议', cls: 'bg-[#FFF4F0] text-[#DF5A2B]' },
  field_confirmed: { label: '现场已确认', cls: 'bg-[#ECFDF5] text-[#15803D]' },
  pro_conclusion: { label: '专业结论', cls: 'bg-[#EFF6FF] text-[#1D4ED8]' },
  mgmt_decision: { label: '管理协调', cls: 'bg-[#FEF3C7] text-[#B45309]' },
};

export const EnterpriseHazardMap: React.FC = () => {
  const {
    cases,
    analysisRecords,
    conditionVersions,
    commonCauseDecisions,
    recordCommonCauseDecision,
    d02CauseState,
    mapNavContext,
    updateMapNavContext,
    openSceneWorkbench,
    openGovernanceProgram,
    createGovernanceProgram,
    openValidatedCase,
    showToast,
  } = useApp();

  const profile =
    ENTERPRISE_MAP_PROFILES.find((p) => p.id === mapNavContext.activeEnterpriseMapId) ||
    ENTERPRISE_MAP_PROFILES[0];

  const selectedStage = mapNavContext.selectedStage || profile.defaultStage || '主体结构阶段';
  const mapSubView = mapNavContext.mapSubView;
  const mapLayer = mapNavContext.mapLayer;

  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);
  const [expandedInsightIds, setExpandedInsightIds] = useState<string[]>([]);
  // P1-08 FIX: Interactive preview/confirm panel for creating governance program with strictly traceable items!
  const [pendingProgramDraft, setPendingProgramDraft] = useState<{
    insight: EnterpriseInsightItem;
    title: string;
    traceableItems: ReturnType<typeof resolveInsightTraceableItems>;
    selectedItemIds: string[];
  } | null>(null);

  // F10 FIX: Explicit operator + evidence form for confirming/rejecting D-02 common cause (NO hardcoded fake engineer!)
  const [ccActorName, setCcActorName] = useState<string>('张工');
  const [ccActorRole, setCcActorRole] = useState<string>('设备/安全工程师');
  const [ccEvidenceInput, setCcEvidenceInput] = useState<string>(
    '实测 #1-#3 支管吸风口风速与 D-02 滤筒压差（2.4 kPa）及拆检记录',
  );
  const [showCcHistory, setShowCcHistory] = useState<boolean>(false);

  // F06 + Section 8.3 FIX: Compute ALL map metrics LIVE from unified `cases`, `analysisRecords`, `conditionVersions`!
  const mapSnapshot = useMemo(
    () =>
      computeEnterpriseMapSnapshot(
        profile,
        cases,
        analysisRecords,
        conditionVersions,
        DEMO_TODAY,
        profile.stages ? selectedStage : undefined,
      ),
    [profile, cases, analysisRecords, conditionVersions, selectedStage],
  );

  const activeZoneDerived: DerivedZoneMetrics | null =
    mapSnapshot.zones.find((dz) => dz.zone.id === mapNavContext.selectedZoneId) ||
    mapSnapshot.zones[0] ||
    null;

  const activeTopoNode =
    profile.topologyNodes.find((n) => n.id === mapNavContext.selectedTopoNodeId) ||
    profile.topologyNodes[0] ||
    null;

  // Restore matrix cell selection from mapNavContext across drilldowns!
  const selectedCell: { area: string; cell: CoverageMatrixCell } | null = useMemo(() => {
    if (!mapNavContext.selectedMatrixCellKey) return null;
    const [rowId, specialty] = mapNavContext.selectedMatrixCellKey.split('::');
    const row = profile.matrixRows.find((r) => r.rowId === rowId);
    const cell = row?.cells.find((c) => c.specialty === specialty);
    if (!row || !cell) return null;
    return { area: row.areaOrSystem, cell };
  }, [mapNavContext.selectedMatrixCellKey, profile]);

  const d02DecisionRecord = commonCauseDecisions['rel-huasheng-d02'];

  const getResolvedEdgeType = (
    edge: (typeof profile.topologyEdges)[number],
  ): 'archive_confirmed' | 'field_confirmed' | 'ai_suggested_pending' | 'rejected' => {
    if (!edge.isD02CommonCauseEdge) return edge.relationType;
    if (d02CauseState === 'confirmed') return 'field_confirmed';
    if (d02CauseState === 'rejected') return 'rejected';
    return 'ai_suggested_pending';
  };

  // Single-layer zone visual styling — STRICTLY separates unverified/unrecorded controls from verified effective!
  const getZoneVisual = (dz: DerivedZoneMetrics) => {
    const z = dz.zone;
    if (z.isUncovered) {
      return {
        bg:
          mapLayer === 'uncovered'
            ? 'bg-[#E5E5E3] border-2 border-[#18181B] border-dashed'
            : 'bg-[#F3F3F1] border border-[#D4D4D2] border-dashed',
        badge: '未覆盖（未知）',
        badgeCls: 'bg-[#18181B] text-white',
      };
    }

    if (mapLayer === 'confirmed_hazards') {
      if (dz.confirmedHazardCount > 0) {
        return {
          bg: 'bg-[#FEF2F2] border-2 border-[#B91C1C]',
          badge: `确认隐患 ${dz.confirmedHazardCount}`,
          badgeCls: 'bg-[#B91C1C] text-white',
        };
      }
      return {
        bg: 'bg-white border border-[#E5E5E3]',
        badge: '暂无未闭环确认隐患',
        badgeCls: 'bg-[#F3F3F1] text-[#71717A]',
      };
    }
    if (mapLayer === 'pending_clues') {
      if (dz.pendingClueCount > 0) {
        return {
          bg: 'bg-[#FFF4F0] border-2 border-[#DF5A2B]',
          badge: `待核线索 ${dz.pendingClueCount}`,
          badgeCls: 'bg-[#DF5A2B] text-white',
        };
      }
      return {
        bg: 'bg-white border border-[#E5E5E3]',
        badge: '无待核线索',
        badgeCls: 'bg-[#F3F3F1] text-[#71717A]',
      };
    }
    if (mapLayer === 'active_work') {
      return z.activeWorkLabel
        ? {
            bg: 'bg-[#EFF6FF] border-2 border-[#1D4ED8]',
            badge: z.activeWorkLabel,
            badgeCls: 'bg-[#1D4ED8] text-white',
          }
        : {
            bg: 'bg-white border border-[#E5E5E3]',
            badge: '常规运行',
            badgeCls: 'bg-[#F3F3F1] text-[#71717A]',
          };
    }
    if (mapLayer === 'key_controls') {
      if (dz.controlStatusSummary === 'failed') {
        return {
          bg: 'bg-[#FEF2F2] border-2 border-[#B91C1C]',
          badge: `控制失效 ${dz.failedControlCount} · 待验 ${dz.pendingVerifyControlCount}`,
          badgeCls: 'bg-[#B91C1C] text-white',
        };
      }
      if (dz.controlStatusSummary === 'pending_recheck_condition') {
        return {
          bg: 'bg-[#FFF4F0] border-2 border-dashed border-[#B91C1C]',
          badge: '工况变更待复核 · 旧有效已暂停',
          badgeCls: 'bg-[#B91C1C] text-white',
        };
      }
      if (dz.controlStatusSummary === 'pending_verify') {
        return {
          bg: 'bg-[#FFF4F0] border-2 border-[#DF5A2B]',
          badge: `控制待验证 ${dz.pendingVerifyControlCount}`,
          badgeCls: 'bg-[#DF5A2B] text-white',
        };
      }
      if (dz.controlStatusSummary === 'verified_effective') {
        return {
          bg: 'bg-[#ECFDF5]/70 border border-[#BBF7D0]',
          badge: `已核控制有效（${dz.effectiveControlCount}）`,
          badgeCls: 'bg-[#ECFDF5] text-[#15803D]',
        };
      }
      // CRITICAL Section 8.3 rule: ZERO control verification records MUST NEVER turn green!
      return {
        bg: 'bg-[#F7F7F5] border border-dashed border-[#D4D4D2]',
        badge: '暂无控制验证记录（待核）',
        badgeCls: 'bg-[#EFEFED] text-[#52525B]',
      };
    }
    if (mapLayer === 'overdue') {
      if (dz.overdueCount > 0) {
        return {
          bg: 'bg-[#FEF2F2] border-2 border-[#B91C1C]',
          badge: `逾期整改 ${dz.overdueCount}`,
          badgeCls: 'bg-[#B91C1C] text-white',
        };
      }
      return {
        bg: 'bg-white border border-[#E5E5E3]',
        badge: '无逾期项',
        badgeCls: 'bg-[#F3F3F1] text-[#71717A]',
      };
    }
    return {
      bg: 'bg-white/80 border border-[#E5E5E3] opacity-80',
      badge: '本周期已覆盖',
      badgeCls: 'bg-[#ECFDF5] text-[#15803D]',
    };
  };

  return (
    <div className="flex h-full overflow-hidden bg-[#F7F7F5]">
      {/* Main Map Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto p-5 space-y-4">
        {/* Top Control Bar */}
        <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <Building2 className="w-4.5 h-4.5 text-[#DF5A2B]" />
                <h2 className="text-[19px] font-semibold text-[#18181B]">
                  {profile.enterpriseName} · 企业隐患地图
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] text-[12px]">
                  {profile.industryLabel}
                </span>
              </div>
              <p className="text-[13px] text-[#71717A]">
                {profile.knownObjectCountLabel}（与台账共用同一份记录；无验证记录与未覆盖区域均不标绿）
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={profile.id}
                onChange={(e) =>
                  updateMapNavContext({ activeEnterpriseMapId: e.target.value })
                }
                className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px] font-medium text-[#18181B]"
              >
                {ENTERPRISE_MAP_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    切换企业：{p.enterpriseName}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[13px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {drawerOpen ? (
                  <PanelRightClose className="w-4 h-4 text-[#71717A]" />
                ) : (
                  <PanelRightOpen className="w-4 h-4 text-[#DF5A2B]" />
                )}
                {drawerOpen ? '收起企业研判' : `展开企业研判（${profile.insights.length}）`}
              </button>
            </div>
          </div>

          {/* Synchronized Condition-Change Alert */}
          {mapSnapshot.isConditionChanged && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 flex items-center justify-between gap-3 text-[13px] text-[#B91C1C] flex-wrap">
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                该企业已记录设备型式或运行工况变更，受波及点位已同步提示待复核
                {mapSnapshot.staleAnalysisCount > 0
                  ? `（${mapSnapshot.staleAnalysisCount} 份历史专业分析待重核）`
                  : ''}
                。
              </span>
            </div>
          )}

          {/* LIVE Reconcilable Metrics Bar (Derived directly from `cases` + `analysisRecords`) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2">
              <div className="text-[12px] text-[#71717A] whitespace-nowrap">未闭环确认隐患</div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-[19px] font-semibold text-[#B91C1C]">
                  {mapSnapshot.uniqueConfirmedCount}
                </span>
                <span className="text-[11.5px] text-[#71717A] whitespace-nowrap">
                  重大 {mapSnapshot.uniqueMajorCount} · 总项 {mapSnapshot.uniqueItemIds.length}
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2">
              <div className="text-[12px] text-[#71717A] whitespace-nowrap">待核线索（未定性）</div>
              <div className="text-[19px] font-semibold text-[#DF5A2B] mt-0.5">
                {mapSnapshot.uniquePendingCount}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2">
              <div className="text-[12px] text-[#71717A] whitespace-nowrap">控制失效 / 待验 / 无记录区</div>
              <div className="text-[15px] font-semibold text-[#18181B] mt-1">
                <span className="text-[#B91C1C]">{mapSnapshot.failedControlCount}</span>
                <span className="text-[#D4D4D2] mx-1">/</span>
                <span className="text-[#DF5A2B]">{mapSnapshot.pendingVerifyControlCount}</span>
                <span className="text-[#D4D4D2] mx-1">/</span>
                <span className="text-[#71717A]">{mapSnapshot.unrecordedControlZoneCount}区</span>
              </div>
            </div>
            <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#F3F3F1] px-3.5 py-2">
              <div className="text-[12px] text-[#52525B] inline-flex items-center gap-1 whitespace-nowrap">
                <HelpCircle className="w-3.5 h-3.5 shrink-0" /> 未覆盖区域（未知）
              </div>
              <div className="text-[19px] font-semibold text-[#18181B] mt-0.5">
                {mapSnapshot.uncoveredZoneCount} 个
              </div>
            </div>
          </div>

          {/* 3 Linked Sub-Views Switcher + Construction Stage Filter */}
          <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-[#E5E5E3]">
            <div className="inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-1">
              {(
                [
                  { k: 'spatial', label: '视图一：空间分布', icon: MapIcon },
                  { k: 'topology', label: '视图二：系统关联', icon: Network },
                  { k: 'matrix', label: '视图三：专业覆盖矩阵', icon: Grid },
                ] as { k: MapSubView; label: string; icon: React.ElementType }[]
              ).map((v) => {
                const Icon = v.icon;
                const active = mapSubView === v.k;
                return (
                  <button
                    key={v.k}
                    type="button"
                    onClick={() => updateMapNavContext({ mapSubView: v.k })}
                    className={`px-3 py-1.5 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {v.label}
                  </button>
                );
              })}
            </div>

            {profile.stages && (
              <div className="flex items-center gap-1.5 text-[12.5px]">
                <span className="text-[#71717A] font-medium">施工阶段：</span>
                {profile.stages.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateMapNavContext({ selectedStage: st })}
                    className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                      selectedStage === st
                        ? 'border-[#18181B] bg-[#18181B] text-white'
                        : 'border-[#E5E5E3] bg-white text-[#52525B] hover:bg-[#EFEFED]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ==================== SUB-VIEW 1: 空间分布（单图层高亮 + 未知区独立斜线） ==================== */}
        {mapSubView === 'spatial' && (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[12.5px] font-semibold text-[#71717A] inline-flex items-center gap-1 mr-0.5">
                  <Layers className="w-3.5 h-3.5" /> 统计图层：
                </span>
                {LAYER_OPTIONS.map((layer) => (
                  <button
                    key={layer.key}
                    type="button"
                    onClick={() => updateMapNavContext({ mapLayer: layer.key })}
                    className={`px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer border transition-colors ${
                      mapLayer === layer.key
                        ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                        : 'border-[#E5E5E3] bg-white text-[#52525B] hover:bg-[#FAFAFA]'
                    }`}
                  >
                    {layer.label}
                  </button>
                ))}
              </div>
              <span className="text-[12px] text-[#71717A]">{profile.mapKindLabel}</span>
            </div>

            {/* Interactive Schematic Floorplan / Mine Topology */}
            <div className="relative w-full h-[350px] rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] overflow-hidden">
              <div
                className="absolute inset-0 opacity-40 pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle, #D4D4D2 1px, transparent 1px)',
                  backgroundSize: '20px 20px',
                }}
              />

              {mapSnapshot.zones.map((dz) => {
                const z = dz.zone;
                const vis = getZoneVisual(dz);
                const selected = activeZoneDerived?.zone.id === z.id;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => updateMapNavContext({ selectedZoneId: z.id })}
                    style={{
                      left: `${z.x}%`,
                      top: `${z.y}%`,
                      width: `${z.w}%`,
                      height: `${z.h}%`,
                    }}
                    className={`absolute rounded-xl p-3 text-left flex flex-col justify-between transition-all cursor-pointer ${vis.bg} ${
                      selected ? 'ring-2 ring-[#18181B] ring-offset-1 z-10' : 'hover:border-[#18181B]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${vis.badgeCls}`}
                        >
                          {vis.badge}
                        </span>
                        {dz.hasStaleAnalysisByCondition &&
                          !(
                            mapLayer === 'key_controls' &&
                            dz.controlStatusSummary === 'pending_recheck_condition'
                          ) && (
                            <span className="px-1.5 py-0.5 rounded bg-[#B91C1C] text-white text-[10.5px] font-medium shrink-0">
                              工况变更待复核
                            </span>
                          )}
                      </div>
                      <div className="text-[13.5px] font-semibold text-[#18181B] leading-snug">
                        {z.name}
                      </div>
                    </div>

                    <div className="text-[11.5px] text-[#71717A] tabular-nums truncate">
                      {z.isUncovered
                        ? '本周期未检查 · 禁止标绿'
                        : `确认隐患 ${dz.confirmedHazardCount} · 待核 ${dz.pendingClueCount}${
                            dz.overdueCount > 0 ? ` · 逾期 ${dz.overdueCount}` : ''
                          }`}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="text-[12px] text-[#A1A1AA] flex items-center justify-between gap-2 flex-wrap">
              <span>{profile.coordinateDisclaimer}</span>
              <span className="tabular-nums text-[#71717A]">
                地图对账：唯一分项 {mapSnapshot.uniqueItemIds.length} 项（已定位{' '}
                {mapSnapshot.uniqueItemIds.length - mapSnapshot.unlocatedItems.length} · 未定位{' '}
                {mapSnapshot.unlocatedItems.length}）
              </span>
            </div>

            {/* P1-07 FIX: Unlocated Enterprise Items Panel (Guarantees 100% reconciliation with total uniqueItemIds!) */}
            {mapSnapshot.unlocatedItems.length > 0 && (
              <div className="rounded-xl border border-dashed border-[#DF5A2B] bg-[#FFFBF9] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-[13.5px] font-semibold text-[#18181B]">
                    未定位空间分区的检查分项（{mapSnapshot.unlocatedItems.length} 项 · 已计入本企业汇总总数）
                  </div>
                  <span className="text-[12px] text-[#71717A]">
                    新建草稿未选空间分区时归于此处，便于与各分区总数逐项对账
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {mapSnapshot.unlocatedItems.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => openValidatedCase(it.caseId, profile.enterpriseId)}
                      className="rounded-lg border border-[#F5D0C5] bg-white hover:border-[#DF5A2B] px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11.5px] text-[#71717A]">
                          {it.id} · {it.caseId}
                        </div>
                        <div className="text-[13px] font-medium text-[#18181B] truncate">
                          {it.title}
                        </div>
                      </div>
                      <span className="text-[11.5px] px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] shrink-0">
                        {it.verificationStatus === 'confirmed'
                          ? it.governanceStatus === 'recheck_passed'
                            ? '已闭环'
                            : '确认隐患'
                          : it.verificationStatus === 'excluded'
                            ? '已排除'
                            : '待核查'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Selected Zone Detail & Live Linked Items Strip */}
            {activeZoneDerived && (
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-3">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="text-[15px] font-semibold text-[#18181B]">
                      {activeZoneDerived.zone.name}
                    </div>
                    {activeZoneDerived.zone.isUncovered ? (
                      <div className="text-[13.5px] text-[#52525B]">
                        盲区说明：{activeZoneDerived.zone.uncoveredReason}
                      </div>
                    ) : (
                      <div className="text-[13px] text-[#52525B] tabular-nums">
                        实时关联分项 {activeZoneDerived.linkedItems.length} 条 ｜ 确认隐患{' '}
                        {activeZoneDerived.confirmedHazardCount} ｜ 待核线索{' '}
                        {activeZoneDerived.pendingClueCount} ｜ 控制失效/待验{' '}
                        {activeZoneDerived.failedControlCount}/{activeZoneDerived.pendingVerifyControlCount}
                        {activeZoneDerived.zone.activeWorkLabel
                          ? ` ｜ 当前作业：${activeZoneDerived.zone.activeWorkLabel}`
                          : ''}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {activeZoneDerived.zone.linkedSceneId && (
                      <button
                        type="button"
                        onClick={() =>
                          openSceneWorkbench(activeZoneDerived.zone.linkedSceneId!, undefined, true)
                        }
                        className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        进入专业场景分析
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateMapNavContext({ mapSubView: 'topology' })}
                      className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[13px] font-medium cursor-pointer"
                    >
                      查看系统关联
                    </button>
                  </div>
                </div>

                {/* Reconcilable Live Items inside this Zone */}
                {activeZoneDerived.linkedItems.length > 0 && (
                  <div className="pt-2 border-t border-[#E5E5E3] space-y-1.5">
                    <div className="text-[12px] font-semibold text-[#71717A]">
                      该区域实时关联检查分项（点击可核查原单，台账状态变动实时同步）：
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {activeZoneDerived.linkedItems.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => openValidatedCase(it.caseId, profile.enterpriseId)}
                          className="rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-[11.5px] text-[#71717A]">{it.id}</div>
                            <div className="text-[13px] font-medium text-[#18181B] truncate">
                              {it.title}
                            </div>
                          </div>
                          <span className="text-[11.5px] px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] shrink-0">
                            {it.verificationStatus === 'confirmed'
                              ? it.governanceStatus === 'recheck_passed'
                                ? '已闭环'
                                : '确认隐患'
                              : it.verificationStatus === 'excluded'
                                ? '已排除'
                                : '待核查'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== SUB-VIEW 2: 系统关联（含真实人工核实表单与历史） ==================== */}
        {mapSubView === 'topology' && (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-[16px] font-semibold text-[#18181B]">
                  共用设施与工艺系统关联图
                </h3>
                <p className="text-[12.5px] text-[#71717A] mt-0.5">
                  区分档案/现场已确认关联（实线）与 AI 建议待核共因（橙色虚线）；确认或否定须填写核实人与实测依据。
                </p>
              </div>
              <div className="flex items-center gap-3 text-[12px] text-[#52525B] flex-wrap">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-5 h-0.5 bg-[#18181B] inline-block" /> 档案/现场已确认
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-5 border-t-2 border-dashed border-[#DF5A2B] inline-block" /> AI 建议待核
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-5 border-t-2 border-dotted border-[#A1A1AA] inline-block" /> 已否定关联
                </span>
              </div>
            </div>

            {/* Interactive SVG Topology Graph (cleanly layered: lines -> nodes -> edge pills) */}
            <div className="rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 overflow-hidden">
              <svg viewBox="0 0 840 340" className="w-full h-auto block">
                {profile.topologyEdges.map((edge) => {
                  const fromNode = profile.topologyNodes.find((n) => n.id === edge.from);
                  const toNode = profile.topologyNodes.find((n) => n.id === edge.to);
                  if (!fromNode || !toNode) return null;
                  const rType = getResolvedEdgeType(edge);
                  const stroke =
                    rType === 'ai_suggested_pending'
                      ? '#DF5A2B'
                      : rType === 'rejected'
                        ? '#A1A1AA'
                        : rType === 'field_confirmed'
                          ? '#16A34A'
                          : '#52525B';
                  const dash =
                    rType === 'ai_suggested_pending'
                      ? '7 5'
                      : rType === 'rejected'
                        ? '3 5'
                        : undefined;
                  return (
                    <line
                      key={edge.id}
                      x1={fromNode.x}
                      y1={fromNode.y}
                      x2={toNode.x}
                      y2={toNode.y}
                      stroke={stroke}
                      strokeWidth={rType === 'rejected' ? 1.5 : 2.5}
                      strokeDasharray={dash}
                      opacity={rType === 'rejected' ? 0.55 : 0.9}
                    />
                  );
                })}

                {profile.topologyNodes.map((node) => {
                  const selected = activeTopoNode?.id === node.id;
                  const fill =
                    node.status === 'critical'
                      ? '#FEF2F2'
                      : node.status === 'warning'
                        ? '#FFF4F0'
                        : node.status === 'normal'
                          ? '#ECFDF5'
                          : '#FFFFFF';
                  const stroke = selected
                    ? '#18181B'
                    : node.status === 'critical'
                      ? '#B91C1C'
                      : node.status === 'warning'
                        ? '#DF5A2B'
                        : '#D4D4D2';
                  return (
                    <g
                      key={node.id}
                      onClick={() => updateMapNavContext({ selectedTopoNodeId: node.id })}
                      className="cursor-pointer"
                    >
                      <rect
                        x={node.x - 86}
                        y={node.y - 28}
                        width={172}
                        height={56}
                        rx={12}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={selected ? 2.5 : 1.5}
                      />
                      <text
                        x={node.x}
                        y={node.y - 6}
                        textAnchor="middle"
                        fontSize="10.5"
                        fill="#71717A"
                      >
                        {node.nodeKind === 'shared_system'
                          ? '共用设施 / 工艺系统'
                          : node.nodeKind === 'key_control'
                            ? '关键控制屏障'
                            : '作业工位 / 单元'}
                      </text>
                      <text
                        x={node.x}
                        y={node.y + 13}
                        textAnchor="middle"
                        fontSize="12"
                        fontWeight={600}
                        fill="#18181B"
                      >
                        {node.label}
                      </text>
                    </g>
                  );
                })}

                {profile.topologyEdges.map((edge) => {
                  const fromNode = profile.topologyNodes.find((n) => n.id === edge.from);
                  const toNode = profile.topologyNodes.find((n) => n.id === edge.to);
                  if (!fromNode || !toNode) return null;
                  const rType = getResolvedEdgeType(edge);
                  const stroke =
                    rType === 'ai_suggested_pending'
                      ? '#DF5A2B'
                      : rType === 'rejected'
                        ? '#A1A1AA'
                        : rType === 'field_confirmed'
                          ? '#16A34A'
                          : '#52525B';
                  const midX = (fromNode.x + toNode.x) / 2;
                  const midY = (fromNode.y + toNode.y) / 2;
                  const displayLabel =
                    edge.isD02CommonCauseEdge && d02CauseState === 'confirmed'
                      ? '已核实共因'
                      : edge.isD02CommonCauseEdge && d02CauseState === 'rejected'
                        ? '已否定共因'
                        : edge.label;
                  const pillW = Math.min(126, Math.max(82, displayLabel.length * 10 + 14));
                  return (
                    <g key={`${edge.id}-lbl`} className="pointer-events-none">
                      <rect
                        x={midX - pillW / 2}
                        y={midY - 11}
                        width={pillW}
                        height={20}
                        rx={6}
                        fill="#FFFFFF"
                        stroke={stroke}
                        strokeWidth={1}
                        opacity={rType === 'rejected' ? 0.8 : 1}
                      />
                      <text
                        x={midX}
                        y={midY + 2.5}
                        textAnchor="middle"
                        fontSize="10"
                        fill={rType === 'rejected' ? '#71717A' : stroke}
                        fontWeight={600}
                      >
                        {displayLabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* F10 FIX: Explicit Real Operator + Evidence Verification Panel for D-02 Common Cause */}
            {profile.id === 'map-huasheng' && (
              <div className="rounded-2xl border border-[#F5D0C5] bg-[#FFFBF9] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded text-[12px] font-semibold bg-[#18181B] text-white">
                        D-02 集中除尘共因核实记录
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-[12px] font-medium ${
                          d02CauseState === 'confirmed'
                            ? 'bg-[#ECFDF5] text-[#15803D]'
                            : d02CauseState === 'rejected'
                              ? 'bg-[#F3F3F1] text-[#52525B]'
                              : 'bg-[#FFF4F0] text-[#DF5A2B]'
                        }`}
                      >
                        {d02CauseState === 'confirmed'
                          ? `已核实共因（${d02DecisionRecord?.actorName} · ${d02DecisionRecord?.decidedAt}）`
                          : d02CauseState === 'rejected'
                            ? `已否定共因（${d02DecisionRecord?.actorName} · ${d02DecisionRecord?.decidedAt}）`
                            : 'AI 建议待核（等待专业人员录入核实依据）'}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#52525B] leading-relaxed">
                      {d02DecisionRecord?.conclusionNote}
                    </p>
                    <p className="text-[12.5px] text-[#71717A]">
                      依据记录：{d02DecisionRecord?.evidenceSummary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {d02CauseState === 'confirmed' && (
                      <button
                        type="button"
                        onClick={() => openGovernanceProgram('PRG-20261212-D02')}
                        className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <GitBranch className="w-4 h-4" />
                        进入 D-02 专项治理 →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCcHistory((v) => !v)}
                      className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[12.5px] text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      历史（{d02DecisionRecord?.history.length || 0}）
                    </button>
                  </div>
                </div>

                {/* Operator & Field Evidence Inputs (NO hardcoded fake conclusion!) */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-1">
                  <input
                    value={ccActorName}
                    onChange={(e) => setCcActorName(e.target.value)}
                    placeholder="核实人姓名（必填）"
                    className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px]"
                  />
                  <input
                    value={ccActorRole}
                    onChange={(e) => setCcActorRole(e.target.value)}
                    placeholder="专业/岗位（如 设备工程师）"
                    className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px]"
                  />
                  <input
                    value={ccEvidenceInput}
                    onChange={(e) => setCcEvidenceInput(e.target.value)}
                    placeholder="请填写现场风速/压差实测证据或否定理由..."
                    className="md:col-span-2 h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px]"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      if (!ccActorName.trim() || !ccEvidenceInput.trim()) {
                        showToast('请先填写核实人与实测依据后再记录专业结论');
                        return;
                      }
                      recordCommonCauseDecision({
                        relationKey: 'rel-huasheng-d02',
                        enterpriseId: profile.enterpriseId,
                        state: 'confirmed',
                        actorName: ccActorName.trim(),
                        actorRole: ccActorRole.trim() || '专业工程师',
                        evidenceSummary: ccEvidenceInput.trim(),
                        conclusionNote: `经 ${ccActorName.trim()}（${ccActorRole.trim() || '专业工程师'}）依据现场证据核实，确认三工位积尘与 D-02 存在共同设施原因，已挂接跨部门专项治理（重大隐患判定仍按工贸第11条独立核对）。`,
                      });
                    }}
                    className="h-9 px-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    记录实测证据并确认共因关联
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!ccActorName.trim() || !ccEvidenceInput.trim()) {
                        showToast('请先填写核实人与否定证据后再记录');
                        return;
                      }
                      recordCommonCauseDecision({
                        relationKey: 'rel-huasheng-d02',
                        enterpriseId: profile.enterpriseId,
                        state: 'rejected',
                        actorName: ccActorName.trim(),
                        actorRole: ccActorRole.trim() || '专业工程师',
                        evidenceSummary: ccEvidenceInput.trim(),
                        conclusionNote: `经 ${ccActorName.trim()} 凭现场证据否定 D-02 共因假设：${ccEvidenceInput.trim()}。原三个工位分项继续独立核查整改，不合并删除。`,
                      });
                    }}
                    className="h-9 px-3.5 rounded-xl border border-[#D4D4D2] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4 text-[#71717A]" />
                    凭证据否定共因假设
                  </button>
                </div>

                {showCcHistory && d02DecisionRecord && (
                  <div className="pt-2 border-t border-[#F5D0C5] space-y-1.5 text-[12px]">
                    {d02DecisionRecord.history.map((h) => (
                      <div key={h.id} className="rounded-lg bg-white border border-[#E5E5E3] px-3 py-2">
                        <span className="font-medium text-[#18181B]">{h.actorName}</span> ·{' '}
                        <span className="text-[#71717A] tabular-nums">{h.decidedAt}</span> —{' '}
                        <span className="text-[#52525B]">{h.conclusionNote}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Selected Topology Node Details */}
            {activeTopoNode && (
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-2 text-[13px]">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="font-semibold text-[15px] text-[#18181B]">
                    当前节点：{activeTopoNode.label}
                  </div>
                  {activeTopoNode.linkedSceneId && (
                    <button
                      type="button"
                      onClick={() =>
                        openSceneWorkbench(activeTopoNode.linkedSceneId!, 'bowtie', true)
                      }
                      className="text-[13px] font-medium text-[#DF5A2B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      下钻查看该节点专业分析 <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[#52525B]">{activeTopoNode.summary}</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-lg bg-white border border-[#E5E5E3] p-2.5">
                    <div className="text-[11.5px] font-semibold text-[#71717A]">影响区域</div>
                    <div className="text-[#18181B] mt-0.5">
                      {activeTopoNode.affectedAreas.join('、')}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-[#E5E5E3] p-2.5">
                    <div className="text-[11.5px] font-semibold text-[#71717A]">涉及专业与部门</div>
                    <div className="text-[#18181B] mt-0.5">
                      {activeTopoNode.requiredSpecialties.join('、')} ｜{' '}
                      {activeTopoNode.responsibleDepts.join('、')}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-[#E5E5E3] p-2.5">
                    <div className="text-[11.5px] font-semibold text-[#71717A]">关联分项编号</div>
                    <div className="font-mono text-[12px] text-[#18181B] mt-0.5">
                      {activeTopoNode.linkedItemIds.length > 0
                        ? activeTopoNode.linkedItemIds.join(', ')
                        : '暂无已关联检查分项'}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== SUB-VIEW 3: 专业覆盖矩阵（7态分离 + 上下文保留） ==================== */}
        {mapSubView === 'matrix' && (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-[16px] font-semibold text-[#18181B]">
                  区域/系统 × 技术专业覆盖矩阵
                </h3>
                <p className="text-[12.5px] text-[#71717A] mt-0.5">
                  区分“已查无隐患 / 确认隐患 / 待核实 / 整改中 / 材料过期 / 未覆盖(未知) / 不适用”，点击单元格查看范围并可下钻返回。
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E5E5E3] rounded-xl">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[#71717A]">
                    <th className="py-2.5 px-3 font-medium">区域 / 系统</th>
                    {profile.matrixSpecialties.map((sp) => (
                      <th key={sp} className="py-2.5 px-2.5 font-medium text-center">
                        {sp}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E3]">
                  {profile.matrixRows.map((row) => (
                    <tr key={row.rowId}>
                      <td className="py-2.5 px-3 font-medium text-[#18181B] bg-[#FAFAFA]/60">
                        {row.areaOrSystem}
                      </td>
                      {row.cells.map((cell) => {
                        const meta = MATRIX_STATUS_META[cell.status];
                        const cellKey = `${row.rowId}::${cell.specialty}`;
                        const active = mapNavContext.selectedMatrixCellKey === cellKey;
                        return (
                          <td key={cell.specialty} className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                updateMapNavContext({ selectedMatrixCellKey: cellKey })
                              }
                              className={`w-full rounded-lg border px-2 py-2 text-[12px] cursor-pointer transition-all ${meta.cls} ${
                                active ? 'ring-2 ring-[#18181B]' : 'hover:opacity-90'
                              }`}
                            >
                              <div>{meta.label}</div>
                              {cell.lastCheckedAt && (
                                <div className="text-[10.5px] opacity-75 tabular-nums mt-0.5">
                                  {cell.lastCheckedAt}
                                </div>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedCell && (
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1 text-[13px]">
                  <div className="font-semibold text-[#18181B]">
                    {selectedCell.area} · {selectedCell.cell.specialty}（
                    {MATRIX_STATUS_META[selectedCell.cell.status].label}）
                  </div>
                  <div className="text-[#52525B]">检查范围：{selectedCell.cell.scopeSummary}</div>
                  <div className="text-[#52525B]">材料状态：{selectedCell.cell.materialNote}</div>
                  <div className="text-[#18181B]">当前结论/发现：{selectedCell.cell.findingsSummary}</div>
                </div>
                {selectedCell.cell.linkedSceneId && (
                  <button
                    type="button"
                    onClick={() =>
                      openSceneWorkbench(selectedCell.cell.linkedSceneId!, undefined, true)
                    }
                    className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    进入单项分析 <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Right Enterprise Insights Drawer */}
      {drawerOpen && (
        <aside className="w-[310px] xl:w-[340px] shrink-0 border-l border-[#E5E5E3] bg-white overflow-y-auto p-4 space-y-3.5">
          <div>
            <h3 className="text-[15.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
              <ShieldAlert className="w-4.5 h-4.5 text-[#DF5A2B]" />
              企业级研判列表（{profile.insights.length}）
            </h3>
            <p className="text-[12px] text-[#71717A] mt-0.5">
              默认展示发现、对象、判断来源与下一步；支持进入已有专项或基于当前研判新建专项治理。
            </p>
          </div>

          {/* P1-08 FIX: Traceable Item Confirmation Card before creating Governance Program */}
          {pendingProgramDraft && (
            <div className="rounded-xl border-2 border-[#DF5A2B] bg-[#FFFBF9] p-3.5 space-y-2.5 text-[12.5px]">
              <div className="font-semibold text-[#18181B]">
                确认创建专项治理（核对可追溯原分项）
              </div>
              <input
                value={pendingProgramDraft.title}
                onChange={(e) =>
                  setPendingProgramDraft((prev) =>
                    prev ? { ...prev, title: e.target.value } : null,
                  )
                }
                className="w-full h-8.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[12.5px] text-[#18181B]"
              />
              {pendingProgramDraft.traceableItems.length === 0 ? (
                <div className="rounded-lg bg-white border border-dashed border-[#D4D4D2] p-2.5 text-[#52525B] leading-relaxed">
                  当前研判（{pendingProgramDraft.insight.categoryLabel}）无直接可追溯的既有检查分项，将创建为<strong>「待关联专项」</strong>，不会误挂其他区域隐患。
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="text-[#71717A]">
                    勾选与本研判直接相关的既有分项（共 {pendingProgramDraft.traceableItems.length} 项）：
                  </div>
                  {pendingProgramDraft.traceableItems.map((it) => {
                    const checked = pendingProgramDraft.selectedItemIds.includes(it.id);
                    return (
                      <label
                        key={it.id}
                        className="flex items-start gap-2 rounded-lg bg-white border border-[#E5E5E3] p-2 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setPendingProgramDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    selectedItemIds: checked
                                      ? prev.selectedItemIds.filter((id) => id !== it.id)
                                      : [...prev.selectedItemIds, it.id],
                                  }
                                : null,
                            )
                          }
                          className="mt-0.5 accent-[#DF5A2B]"
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] text-[#71717A]">{it.id}</div>
                          <div className="text-[#18181B] leading-snug">{it.title}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingProgramDraft(null)}
                  className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#52525B] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { insight: ins, title, selectedItemIds } = pendingProgramDraft;
                    createGovernanceProgram({
                      enterpriseId: profile.enterpriseId,
                      enterpriseMapId: profile.id,
                      enterpriseName: profile.enterpriseName,
                      linkedSceneId: ins.linkedSceneId,
                      title: title.trim() || `${profile.enterpriseName}专项治理`,
                      triggerType:
                        ins.category === 'shared_system'
                          ? '共用系统缺陷'
                          : ins.category === 'repeat_issue'
                            ? '反复发生问题'
                            : '跨部门专项治理',
                      triggerBasis: `${ins.title}（${ins.facts.join('；')}）`,
                      linkedOriginalItemIds: selectedItemIds,
                    });
                    setPendingProgramDraft(null);
                  }}
                  className="h-8 px-3 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white font-medium cursor-pointer"
                >
                  确认创建专项（关联 {pendingProgramDraft.selectedItemIds.length} 项）
                </button>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {profile.insights.map((ins) => {
              const expanded = expandedInsightIds.includes(ins.id);
              const badge = SOURCE_BADGE[ins.source];
              return (
                <article
                  key={ins.id}
                  className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[12px] font-medium text-[#71717A]">
                      {ins.categoryLabel}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[11.5px] font-medium ${badge.cls}`}>
                      {ins.isD02Related && d02CauseState === 'confirmed'
                        ? '专业已确认'
                        : ins.isD02Related && d02CauseState === 'rejected'
                          ? '已否定共因'
                          : badge.label}
                    </span>
                  </div>

                  <div className="text-[13.5px] font-semibold text-[#18181B] leading-snug">
                    {ins.title}
                  </div>
                  <div className="text-[12px] text-[#71717A]">对象：{ins.scope}</div>

                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedInsightIds((prev) =>
                          prev.includes(ins.id)
                            ? prev.filter((x) => x !== ins.id)
                            : [...prev, ins.id],
                        )
                      }
                      className="text-[12px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                    >
                      {expanded ? '收起依据' : '展开事实与缺口'}
                    </button>

                    <div className="flex items-center gap-2">
                      {ins.linkedSceneId && (
                        <button
                          type="button"
                          onClick={() => openSceneWorkbench(ins.linkedSceneId!, undefined, true)}
                          className="text-[12px] font-medium text-[#DF5A2B] hover:underline cursor-pointer"
                        >
                          看分析
                        </button>
                      )}
                      {ins.linkedProgramId ? (
                        <button
                          type="button"
                          onClick={() => openGovernanceProgram(ins.linkedProgramId)}
                          className="text-[12px] font-medium text-[#18181B] hover:underline cursor-pointer"
                        >
                          去专项 →
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const traceable = resolveInsightTraceableItems(ins, profile, cases);
                            setPendingProgramDraft({
                              insight: ins,
                              title: `${profile.enterpriseName}：${ins.title.slice(0, 26)}专项治理`,
                              traceableItems: traceable,
                              selectedItemIds: traceable.map((t) => t.id),
                            });
                          }}
                          className="text-[12px] font-medium text-[#18181B] hover:text-[#DF5A2B] inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> 发起专项
                        </button>
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="pt-2 border-t border-[#E5E5E3] space-y-1.5 text-[12px]">
                      <div className="text-[#52525B]">
                        <strong>涉及专业：</strong>
                        {ins.specialties.join('、')}
                      </div>
                      <div className="text-[#18181B]">
                        <strong>已核事实：</strong>
                        {ins.facts.join('；')}
                      </div>
                      <div className="text-[#DF5A2B]">
                        <strong>待确认：</strong>
                        {ins.pendingConfirmations.join('；')}
                      </div>
                      <div className="text-[#A1A1AA]">{ins.analysisVersion}</div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
};
