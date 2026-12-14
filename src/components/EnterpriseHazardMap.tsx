import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  GitBranch,
  Grid,
  HelpCircle,
  Layers,
  Map as MapIcon,
  Network,
  PanelRightClose,
  PanelRightOpen,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ENTERPRISE_MAP_PROFILES } from '../data/enterpriseMapDemoData';
import type {
  CoverageMatrixCell,
  JudgmentSourceType,
  MapLayerKey,
  MapSubView,
  MatrixCellStatus,
} from '../types/proDomain';
import { useApp } from '../store/AppContext';

const LAYER_OPTIONS: { key: MapLayerKey; label: string }[] = [
  { key: 'confirmed_hazards', label: '确认隐患' },
  { key: 'pending_clues', label: '待核线索' },
  { key: 'active_work', label: '当前作业' },
  { key: 'key_controls', label: '关键控制状态' },
  { key: 'overdue', label: '逾期整改' },
  { key: 'uncovered', label: '未覆盖区域' },
];

const MATRIX_STATUS_META: Record<
  MatrixCellStatus,
  { label: string; cls: string }
> = {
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
    activeEnterpriseMapId,
    setActiveEnterpriseMapId,
    mapSubView,
    setMapSubView,
    mapLayer,
    setMapLayer,
    d02CauseState,
    d02DecisionNote,
    setD02CauseDecision,
    conditionChangedScenes,
    openSceneWorkbench,
    openGovernanceProgram,
  } = useApp();

  const profile =
    ENTERPRISE_MAP_PROFILES.find((p) => p.id === activeEnterpriseMapId) ||
    ENTERPRISE_MAP_PROFILES[0];

  const [selectedStage, setSelectedStage] = useState<string>(
    profile.defaultStage || '主体结构阶段',
  );
  const [selectedZoneId, setSelectedZoneId] = useState<string>(profile.spatialZones[0]?.id || '');
  const [selectedTopoNodeId, setSelectedTopoNodeId] = useState<string>(
    profile.topologyNodes[0]?.id || '',
  );
  const [selectedCell, setSelectedCell] = useState<{
    area: string;
    cell: CoverageMatrixCell;
  } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);
  const [rejectReasonInput, setRejectReasonInput] = useState<string>(
    '现场风速仪实测三工位支管风速均达标，积尘系夜班未按制度清扫所致，排除 D-02 共同设施原因。',
  );
  const [expandedInsightIds, setExpandedInsightIds] = useState<string[]>([]);

  useEffect(() => {
    setSelectedStage(profile.defaultStage || '主体结构阶段');
    setSelectedZoneId(profile.spatialZones[0]?.id || '');
    setSelectedTopoNodeId(profile.topologyNodes[0]?.id || '');
    setSelectedCell(null);
  }, [profile.id]);

  // Visible spatial zones (respect construction stage filter if applicable)
  const visibleZones = profile.spatialZones.filter((z) => {
    if (!profile.stages || !z.stageFilter) return true;
    return z.stageFilter.includes(selectedStage);
  });

  const activeZone =
    visibleZones.find((z) => z.id === selectedZoneId) || visibleZones[0] || null;
  const activeTopoNode =
    profile.topologyNodes.find((n) => n.id === selectedTopoNodeId) ||
    profile.topologyNodes[0] ||
    null;

  // Deduplicated counts across unique item IDs + zone summaries
  const uniqueLinkedItemIds = new Set(
    profile.spatialZones.flatMap((z) => z.linkedItemIds),
  );
  const totalConfirmedInZones = profile.spatialZones.reduce(
    (sum, z) => sum + z.confirmedHazardCount,
    0,
  );
  const totalPendingClues = profile.spatialZones.reduce((sum, z) => sum + z.pendingClueCount, 0);
  const totalControlGaps = profile.spatialZones.reduce(
    (sum, z) => sum + z.keyControlIssueCount,
    0,
  );
  const uncoveredCount = visibleZones.filter((z) => z.isUncovered).length;

  const isConditionChangedForEnterprise =
    (profile.id === 'map-huasheng' && Boolean(conditionChangedScenes['scene-huasheng-dust'])) ||
    (profile.id === 'map-hengan' && Boolean(conditionChangedScenes['scene-chem-r101'])) ||
    (profile.id === 'map-qinghe' && Boolean(conditionChangedScenes['scene-coal-1203'])) ||
    (profile.id === 'map-jincheng' && Boolean(conditionChangedScenes['scene-build-tower']));

  // Resolve D-02 edge visual style based on live confirm/reject decision
  const getResolvedEdgeType = (
    edge: (typeof profile.topologyEdges)[number],
  ): 'archive_confirmed' | 'field_confirmed' | 'ai_suggested_pending' | 'rejected' => {
    if (!edge.isD02CommonCauseEdge) return edge.relationType;
    if (d02CauseState === 'confirmed') return 'field_confirmed';
    if (d02CauseState === 'rejected') return 'rejected';
    return 'ai_suggested_pending';
  };

  // Single-layer zone highlight styling (avoids conflicting multi-layer colors!)
  const getZoneVisual = (z: (typeof visibleZones)[number]) => {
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
      if (z.confirmedHazardCount > 0) {
        return {
          bg: 'bg-[#FEF2F2] border-2 border-[#B91C1C]',
          badge: `确认隐患 ${z.confirmedHazardCount}`,
          badgeCls: 'bg-[#B91C1C] text-white',
        };
      }
      return {
        bg: 'bg-white border border-[#E5E5E3]',
        badge: '无已确认隐患',
        badgeCls: 'bg-[#F3F3F1] text-[#71717A]',
      };
    }
    if (mapLayer === 'pending_clues') {
      if (z.pendingClueCount > 0) {
        return {
          bg: 'bg-[#FFF4F0] border-2 border-[#DF5A2B]',
          badge: `待核线索 ${z.pendingClueCount}`,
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
      if (z.keyControlIssueCount > 0) {
        return {
          bg: 'bg-[#FFF4F0] border-2 border-[#DF5A2B]',
          badge: `控制缺口/待验 ${z.keyControlIssueCount}`,
          badgeCls: 'bg-[#DF5A2B] text-white',
        };
      }
      return {
        bg: 'bg-[#ECFDF5]/60 border border-[#BBF7D0]',
        badge: '已核控制正常',
        badgeCls: 'bg-[#ECFDF5] text-[#15803D]',
      };
    }
    if (mapLayer === 'overdue') {
      if (z.overdueCount > 0) {
        return {
          bg: 'bg-[#FEF2F2] border-2 border-[#B91C1C]',
          badge: `逾期整改 ${z.overdueCount}`,
          badgeCls: 'bg-[#B91C1C] text-white',
        };
      }
      return {
        bg: 'bg-white border border-[#E5E5E3]',
        badge: '无逾期项',
        badgeCls: 'bg-[#F3F3F1] text-[#71717A]',
      };
    }
    // uncovered layer focused on normal zones
    return {
      bg: 'bg-white/80 border border-[#E5E5E3] opacity-75',
      badge: '本周期已覆盖',
      badgeCls: 'bg-[#ECFDF5] text-[#15803D]',
    };
  };

  return (
    <div className="flex h-full overflow-hidden bg-[#F7F7F5]">
      {/* Main Map Area (≥70% width; never squeezed by 3-4 fixed sidebars!) */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto p-6 space-y-5">
        {/* Top Control Bar */}
        <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Building2 className="w-5 h-5 text-[#DF5A2B]" />
                <h2 className="text-[20px] font-semibold text-[#18181B]">
                  {profile.enterpriseName} · 企业隐患地图
                </h2>
                <span className="px-2.5 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] text-[12.5px]">
                  {profile.industryLabel}
                </span>
              </div>
              <p className="text-[13.5px] text-[#71717A]">
                {profile.knownObjectCountLabel}（不自动生成企业官方安全等级；未覆盖区域绝不标绿）
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={profile.id}
                onChange={(e) => setActiveEnterpriseMapId(e.target.value)}
                className="h-9.5 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13.5px] font-medium text-[#18181B]"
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
                className="h-9.5 px-3 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[13.5px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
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
          {isConditionChangedForEnterprise && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 flex items-center justify-between gap-3 text-[13.5px] text-[#B91C1C]">
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                检测到该企业发生设备型式或运行工况变更，受波及点位与相关分析结论已同步标示待重核！
              </span>
            </div>
          )}

          {/* Deduplicated Metrics Bar (Separates confirmed / pending / control gaps / unknown!) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
              <div className="text-[12.5px] text-[#71717A] whitespace-nowrap">确认隐患点位</div>
              <div className="flex items-baseline gap-1.5 flex-wrap mt-0.5">
                <span className="text-[20px] font-semibold text-[#B91C1C]">
                  {totalConfirmedInZones}
                </span>
                <span className="text-[12px] text-[#71717A] whitespace-nowrap">
                  唯一分项 {uniqueLinkedItemIds.size || totalConfirmedInZones}
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
              <div className="text-[12.5px] text-[#71717A] whitespace-nowrap">待核线索（未定性）</div>
              <div className="text-[20px] font-semibold text-[#DF5A2B] mt-0.5">
                {totalPendingClues}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
              <div className="text-[12.5px] text-[#71717A] whitespace-nowrap">控制失效 / 待验</div>
              <div className="text-[20px] font-semibold text-[#18181B] mt-0.5">
                {totalControlGaps}
              </div>
            </div>
            <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#F3F3F1] px-3.5 py-2.5">
              <div className="text-[12.5px] text-[#52525B] inline-flex items-center gap-1 whitespace-nowrap">
                <HelpCircle className="w-3.5 h-3.5 shrink-0" /> 未覆盖（未知）
              </div>
              <div className="text-[20px] font-semibold text-[#18181B] mt-0.5">
                {uncoveredCount} 个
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
                    onClick={() => setMapSubView(v.k)}
                    className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {v.label}
                  </button>
                );
              })}
            </div>

            {profile.stages && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[13px] text-[#71717A]">施工阶段：</span>
                {profile.stages.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSelectedStage(st)}
                    className={`px-2.5 py-1 rounded-lg text-[12.5px] border cursor-pointer ${
                      selectedStage === st
                        ? 'border-[#18181B] bg-[#18181B] text-white'
                        : 'border-[#E5E5E3] bg-white text-[#71717A]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ==================== SUB-VIEW 1: 空间分布（单图层聚焦） ==================== */}
        {mapSubView === 'spatial' && (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[13px] font-medium text-[#71717A] inline-flex items-center gap-1 mr-1">
                  <Layers className="w-3.5 h-3.5" /> 主图层（单选聚焦）：
                </span>
                {LAYER_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setMapLayer(opt.key)}
                    className={`px-3 py-1 rounded-lg text-[13px] font-medium border cursor-pointer ${
                      mapLayer === opt.key
                        ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                        : 'border-[#E5E5E3] bg-white text-[#52525B] hover:bg-[#F7F7F5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-[12.5px] text-[#71717A]">{profile.mapKindLabel}</span>
            </div>

            {/* Interactive Spatial Canvas */}
            <div className="relative w-full h-[380px] rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] overflow-hidden">
              {/* Subtle gridlines */}
              <div
                className="absolute inset-0 pointer-events-none opacity-40"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, #E5E5E3 1px, transparent 1px), linear-gradient(to bottom, #E5E5E3 1px, transparent 1px)',
                  backgroundSize: '36px 36px',
                }}
              />

              {/* Mine surface vs underground divider for Qinghe */}
              {profile.id === 'map-qinghe' && (
                <div className="absolute left-0 right-0 top-[33%] border-t-2 border-dashed border-[#A1A1AA] pointer-events-none flex justify-end px-4">
                  <span className="-mt-3 px-2 bg-[#FAFAFA] text-[12px] text-[#71717A]">
                    地面设施 ↑ / 井下采掘示意 ↓
                  </span>
                </div>
              )}

              {visibleZones.map((zone) => {
                const vis = getZoneVisual(zone);
                const selected = activeZone?.id === zone.id;
                const showChangeFlag =
                  isConditionChangedForEnterprise && zone.affectedByConditionChange;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => setSelectedZoneId(zone.id)}
                    style={{
                      left: `${zone.x}%`,
                      top: `${zone.y}%`,
                      width: `${zone.w}%`,
                      height: `${zone.h}%`,
                    }}
                    className={`absolute rounded-xl p-3 text-left flex flex-col justify-between transition-all cursor-pointer ${
                      vis.bg
                    } ${selected ? 'ring-2 ring-[#18181B] z-10' : 'hover:z-10'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-[#18181B] leading-snug">
                        {zone.name}
                      </span>
                      {showChangeFlag && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#B91C1C] text-white text-[11px] font-medium">
                          工况已变
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[12px] font-medium truncate max-w-full ${vis.badgeCls}`}
                      >
                        {vis.badge}
                      </span>
                    </div>
                  </button>
                );
              })}

              <div className="absolute bottom-2 right-3 text-[11.5px] text-[#A1A1AA]">
                {profile.coordinateDisclaimer}
              </div>
            </div>

            {/* Selected Zone Detail & Drilldown Strip */}
            {activeZone && (
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 flex items-center justify-between gap-4 flex-wrap">
                <div className="space-y-1 min-w-0">
                  <div className="text-[15.5px] font-semibold text-[#18181B]">
                    选中区域：{activeZone.name}
                  </div>
                  {activeZone.isUncovered ? (
                    <div className="text-[13.5px] text-[#52525B]">
                      {activeZone.uncoveredReason}
                    </div>
                  ) : (
                    <div className="text-[13.5px] text-[#52525B] tabular-nums">
                      确认隐患 {activeZone.confirmedHazardCount} · 待核线索 {activeZone.pendingClueCount} ·
                      关键控制待验/失效 {activeZone.keyControlIssueCount} · 逾期 {activeZone.overdueCount}
                      {activeZone.activeWorkLabel ? ` ｜ 当前作业：${activeZone.activeWorkLabel}` : ''}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeZone.linkedSceneId && (
                    <button
                      type="button"
                      onClick={() => openSceneWorkbench(activeZone.linkedSceneId!, undefined, true)}
                      className="h-9.5 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      下钻至专业场景分析
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMapSubView('topology')}
                    className="h-9.5 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[13.5px] font-medium cursor-pointer"
                  >
                    查看系统关联
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== SUB-VIEW 2: 系统关联（含 D-02 共因确认/否定双分支） ==================== */}
        {mapSubView === 'topology' && (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-[16.5px] font-semibold text-[#18181B]">
                  共用设施与工艺系统关联图
                </h3>
                <p className="text-[13px] text-[#71717A] mt-0.5">
                  区分档案/现场已确认关联（实线）与 AI 建议待核共因（橙色虚线）；支持凭证据确认或否定关联。
                </p>
              </div>
              <div className="flex items-center gap-3 text-[12.5px] text-[#52525B] flex-wrap">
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

            {/* Interactive SVG Topology Graph */}
            <div className="rounded-2xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 overflow-hidden">
              <svg viewBox="0 0 840 340" className="w-full h-auto block">
                {/* Edges (lines first) */}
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

                {/* Nodes */}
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
                      onClick={() => setSelectedTopoNodeId(node.id)}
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

                {/* Edge labels (rendered cleanly above nodes with zero occlusion) */}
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
                      ? '工程师已确认共因'
                      : edge.isD02CommonCauseEdge && d02CauseState === 'rejected'
                        ? '已凭证据否定共因'
                        : edge.label;
                  const pillW = Math.min(126, Math.max(88, displayLabel.length * 10 + 14));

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

            {/* D-02 Interactive Common-Cause Confirmation / Rejection Panel (Core Enterprise Case!) */}
            {profile.id === 'map-huasheng' && (
              <div className="rounded-2xl border border-[#F5D0C5] bg-[#FFFBF9] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded text-[12px] font-semibold bg-[#18181B] text-white">
                        D-02 集中除尘共因研判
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
                        当前状态：
                        {d02CauseState === 'confirmed'
                          ? '专业人员已确认共因 → 已挂接企业专项治理'
                          : d02CauseState === 'rejected'
                            ? '已凭证据否定共因 → 三工位继续独立处理'
                            : 'AI 建议待核关联（等待工程师核实风速与压差）'}
                      </span>
                    </div>
                    <p className="text-[13.5px] text-[#52525B] leading-relaxed">
                      {d02DecisionNote}
                    </p>
                  </div>

                  {d02CauseState === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => openGovernanceProgram('PRG-20261212-D02')}
                      className="h-9.5 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <GitBranch className="w-4 h-4" />
                      进入 D-02 企业专项治理 →
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5 flex-wrap pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setD02CauseDecision(
                        'confirmed',
                        '专业结论（李强/设备工程师）：实测 #1-#3 支管风速均低于设计值且 D-02 压差达 2.4kPa，确认三工位积尘与 D-02 滤筒堵塞存在共同设施原因，已关联形成跨部门企业专项治理（是否构成重大隐患仍按工贸第11条独立核对）。',
                      )
                    }
                    className={`h-9 px-3.5 rounded-xl text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      d02CauseState === 'confirmed'
                        ? 'bg-[#16A34A] text-white'
                        : 'border border-[#16A34A] bg-[#ECFDF5] text-[#15803D] hover:bg-[#DCFCE7]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    确认 D-02 共因关联并推进专项治理
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setD02CauseDecision(
                        'rejected',
                        `已否定共因假设：${rejectReasonInput} 原三个工位分项继续独立核查与整改，不合并删除。`,
                      )
                    }
                    className={`h-9 px-3.5 rounded-xl text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      d02CauseState === 'rejected'
                        ? 'bg-[#18181B] text-white'
                        : 'border border-[#D4D4D2] bg-white text-[#52525B] hover:bg-[#EFEFED]'
                    }`}
                  >
                    <XCircle className="w-4 h-4" />
                    凭证据否定共因假设（各工位独立处理）
                  </button>

                  {d02CauseState !== 'ai_pending' && (
                    <button
                      type="button"
                      onClick={() =>
                        setD02CauseDecision(
                          'ai_pending',
                          'AI 建议待核：根据档案风管连接关系与压差偏高日志提出共因假设，待设备与安全工程师核实支管风速后定论。',
                        )
                      }
                      className="h-9 px-3 rounded-xl text-[12.5px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                    >
                      恢复待核状态
                    </button>
                  )}
                </div>

                <input
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder="填写否定共因的现场实测依据..."
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px] text-[#52525B]"
                />
              </div>
            )}

            {/* Selected Topology Node Details */}
            {activeTopoNode && (
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <div className="text-[15.5px] font-semibold text-[#18181B]">
                      节点详情：{activeTopoNode.label}
                    </div>
                    <div className="text-[13.5px] text-[#52525B] mt-0.5">
                      {activeTopoNode.summary}
                    </div>
                  </div>
                  {activeTopoNode.linkedSceneId && (
                    <button
                      type="button"
                      onClick={() => openSceneWorkbench(activeTopoNode.linkedSceneId!, 'bowtie', true)}
                      className="h-9 px-3.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      下钻专业分析 <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
                  <div className="rounded-lg bg-white border border-[#E5E5E3] p-3 space-y-1">
                    <div className="font-semibold text-[#18181B]">关联区域与责任部门</div>
                    <div className="text-[#52525B]">区域：{activeTopoNode.affectedAreas.join('、')}</div>
                    <div className="text-[#52525B]">专业：{activeTopoNode.requiredSpecialties.join('、')}</div>
                    <div className="text-[#52525B]">部门：{activeTopoNode.responsibleDepts.join('、')}</div>
                  </div>
                  <div className="rounded-lg bg-white border border-[#E5E5E3] p-3 space-y-1">
                    <div className="font-semibold text-[#B91C1C]">已确认 / 待核问题</div>
                    {activeTopoNode.confirmedProblems.map((p, i) => (
                      <div key={`c-${i}`} className="text-[#B91C1C]">• [已核] {p}</div>
                    ))}
                    {activeTopoNode.pendingProblems.map((p, i) => (
                      <div key={`p-${i}`} className="text-[#DF5A2B]">• [待核] {p}</div>
                    ))}
                  </div>
                  <div className="rounded-lg bg-white border border-[#E5E5E3] p-3 space-y-1">
                    <div className="font-semibold text-[#18181B]">受影响关键控制</div>
                    {activeTopoNode.affectedControls.map((c, i) => (
                      <div key={i} className="text-[#52525B]">• {c}</div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== SUB-VIEW 3: 专业覆盖矩阵 ==================== */}
        {mapSubView === 'matrix' && (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-[16.5px] font-semibold text-[#18181B]">
                  专业覆盖矩阵（行：区域/系统 × 列：适用专业）
                </h3>
                <p className="text-[13px] text-[#71717A] mt-0.5">
                  未检查或材料不足明确标为灰色虚线“未知”，绝不涂绿；不适用专业单独标识，不作缺失扣分。点击单元格可查看记录与下钻。
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E5E5E3] rounded-xl">
              <table className="w-full min-w-[740px] text-left border-collapse text-[13.5px]">
                <thead>
                  <tr className="bg-[#FAFAFA] border-b border-[#E5E5E3] text-[13px] text-[#71717A]">
                    <th className="py-3 px-4 w-52">区域 / 共用系统</th>
                    {profile.matrixSpecialties.map((sp) => (
                      <th key={sp} className="py-3 px-3 text-center">
                        {sp}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E3]">
                  {profile.matrixRows.map((row) => (
                    <tr key={row.rowId}>
                      <td className="py-3 px-4 font-semibold text-[#18181B] bg-[#FAFAFA]/60">
                        {row.areaOrSystem}
                      </td>
                      {row.cells.map((cell) => {
                        const meta = MATRIX_STATUS_META[cell.status];
                        const isSel =
                          selectedCell?.area === row.areaOrSystem &&
                          selectedCell?.cell.specialty === cell.specialty;
                        return (
                          <td key={cell.specialty} className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedCell({ area: row.areaOrSystem, cell })}
                              className={`w-full px-2.5 py-2.5 rounded-lg border text-[12.5px] cursor-pointer transition-all ${
                                meta.cls
                              } ${isSel ? 'ring-2 ring-[#18181B]' : 'hover:opacity-90'}`}
                            >
                              <div>{meta.label}</div>
                              {cell.lastCheckedAt && (
                                <div className="text-[11px] opacity-75 tabular-nums mt-0.5">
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
                <div className="space-y-1 text-[13.5px]">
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
            <h3 className="text-[16px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
              <ShieldAlert className="w-4.5 h-4.5 text-[#DF5A2B]" />
              企业级研判列表（{profile.insights.length}）
            </h3>
            <p className="text-[12.5px] text-[#71717A] mt-0.5">
              每条研判均标明来源、范围、依据与待确认项，支持进入原证据与专项治理。
            </p>
          </div>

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

                  <div className="text-[14px] font-semibold text-[#18181B] leading-snug">
                    {ins.title}
                  </div>
                  <div className="text-[12.5px] text-[#71717A]">范围：{ins.scope}</div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedInsightIds((prev) =>
                          prev.includes(ins.id)
                            ? prev.filter((x) => x !== ins.id)
                            : [...prev, ins.id],
                        )
                      }
                      className="text-[12.5px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                    >
                      {expanded ? '收起依据' : '展开事实与待确认项'}
                    </button>

                    <div className="flex items-center gap-2">
                      {ins.linkedSceneId && (
                        <button
                          type="button"
                          onClick={() => openSceneWorkbench(ins.linkedSceneId!, undefined, true)}
                          className="text-[12.5px] font-medium text-[#DF5A2B] hover:underline cursor-pointer"
                        >
                          看分析
                        </button>
                      )}
                      {ins.linkedProgramId && (
                        <button
                          type="button"
                          onClick={() => openGovernanceProgram(ins.linkedProgramId)}
                          className="text-[12.5px] font-medium text-[#18181B] hover:underline cursor-pointer"
                        >
                          去专项 →
                        </button>
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="pt-2 border-t border-[#E5E5E3] space-y-1.5 text-[12.5px]">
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
