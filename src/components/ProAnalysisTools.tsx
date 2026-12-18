import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FilePlus2,
  GitBranch,
  History,
  MapPin,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { DEEP_SCENE_WORKBENCHES } from '../data/enterpriseMapDemoData';
import { DEMO_ROLE_PROFILES } from '../data/industryCatalogData';
import type {
  BowtieControlNode,
  FmeaRow,
  HazopRow,
  JsaStepRow,
  JudgmentSourceType,
  LotoPointRow,
  ProToolKey,
} from '../types/proDomain';
import { useApp } from '../store/AppContext';
import {
  buildBowtieReportArtifact,
  buildFmeaTableArtifact,
  buildHazopTableArtifact,
  buildJsaChecklistArtifact,
  buildLotoSheetArtifact,
  downloadArtifactFile,
} from '../services/artifactClient';
import {
  resolveSceneBowtieControls,
  type ResolvedBowtieControlNode,
} from '../services/mapSelectors';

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

// A study embedded in the enterprise desk receives its exact scene and tool
// from the parent. Keep the standalone workspace navigation out of that view.
export const ProSceneWorkbenchPanel: React.FC<{ embeddedStudy?: boolean }> = ({ embeddedStudy }) => {
  const { activeSceneId, setActiveSceneId, setActiveToolKey, setReturnToMapAfterDrilldown } = useApp();
  const scene = DEEP_SCENE_WORKBENCHES.find((item) => item.id === activeSceneId);
  if (scene) {
    return <SelectedScene key={scene.id} scene={scene} embeddedStudy={embeddedStudy} />;
  }
  return (
    <section className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-3" data-testid="pro-scene-list">
      <h2 className="text-lg font-semibold">分析对象清单</h2>
      <p className="text-sm text-[#52525B]">
        {activeSceneId ? '未找到该对象的分析结果，请核对对象编号或选择独立示范案例。' : '选择行业示范场景，查看该对象的分析工具。'}
      </p>
      {DEEP_SCENE_WORKBENCHES.map((item) => (
        <button
          key={item.id}
          type="button"
          className="w-full flex items-center justify-between gap-3 text-left p-3 rounded-xl border border-[#E5E5E3] hover:bg-[#FAFAFA]"
          onClick={() => {
            setReturnToMapAfterDrilldown(false);
            setActiveSceneId(item.id);
            setActiveToolKey(item.recommendedTools[0] || item.allApplicableTools[0]);
          }}
        >
          <span>
            <strong className="block">{item.enterpriseName} · {item.objectPath}</strong>
            <span className="text-sm text-[#52525B]">{item.operatingCondition}</span>
          </span>
          <span className="shrink-0 text-sm">查看样例 →</span>
        </button>
      ))}
    </section>
  );
};

const SelectedScene: React.FC<{
  scene: (typeof DEEP_SCENE_WORKBENCHES)[number];
  embeddedStudy?: boolean;
}> = ({ scene, embeddedStudy }) => {
  const {
    demoRole,
    setActiveSceneId,
    activeToolKey,
    setActiveToolKey,
    conditionVersions,
    recordSceneConditionChange,
    restoreSceneBaselineCondition,
    analysisRecords,
    saveAnalysisRecord,
    artifacts,
    addGeneratedArtifact,
    confirmArtifactHumanCheck,
    returnToMapAfterDrilldown,
    setReturnToMapAfterDrilldown,
    openEnterpriseMap,
    openGovernanceProgram,
    openKnowledgeCitation,
    openValidatedCase,
    startDirectDraft,
    setPcRoute,
    d02CauseState,
    startAgentTask,
    showToast,
  } = useApp();

  const roleProfile =
    DEMO_ROLE_PROFILES.find((r) => r.key === demoRole) || DEMO_ROLE_PROFILES[2];
  const condRecord = conditionVersions[scene.id];
  const condVersionLabel = condRecord?.versionLabel || 'v1';
  const isConditionChanged = Boolean(condRecord?.isChangedFromBaseline);

  const sceneAnalyses = useMemo(
    () => analysisRecords.filter((r) => r.sceneId === scene.id),
    [analysisRecords, scene.id],
  );
  const sceneArtifacts = useMemo(
    () => artifacts.filter((a) => a.sceneId === scene.id),
    [artifacts, scene.id],
  );

  const latestByTool = (tk: ProToolKey) =>
    sceneAnalyses.find((r) => r.toolKey === tk) || null;

  const [sceneTab, setSceneTab] = useState<'inspect' | 'analyze' | 'rectify' | 'basis'>('analyze');
  const [showAllTools, setShowAllTools] = useState(false);
  const [wideTableMode, setWideTableMode] = useState(false);
  const [showCondChangeBox, setShowCondChangeBox] = useState(false);
  const [condChangeReason, setCondChangeReason] = useState('');
  const [expandedJudgmentIds, setExpandedJudgmentIds] = useState<string[]>([]);
  const [showSupportDetails, setShowSupportDetails] = useState(false);

  // Editable tool working states hydrated from persisted `analysisRecords` (F07/F08 FIX!)
  const [selectedControlId, setSelectedControlId] = useState<string | null>(null);
  const [verifierName, setVerifierName] = useState<string>('张工（专业工程师）');
  const [bowtieEvidenceNote, setBowtieEvidenceNote] = useState<string>('');
  const [bowtieOverrides, setBowtieOverrides] = useState<
    Record<string, { status: BowtieControlNode['status']; verifier: string; verifiedAt: string; evidenceNote: string }>
  >({});

  const [jsaDraftSteps, setJsaDraftSteps] = useState<JsaStepRow[]>([]);
  const [hazopDraftRows, setHazopDraftRows] = useState<HazopRow[]>([]);
  const [fmeaDraftRows, setFmeaDraftRows] = useState<FmeaRow[]>([]);
  const [lotoChecks, setLotoChecks] = useState<
    Record<string, { status: LotoPointRow['status']; verifier: string; verifiedAt: string; fieldNote: string }>
  >({});
  const [lotoVerifier, setLotoVerifier] = useState<string>('林峰（工作负责人）');

  const [chosenControlOptionId, setChosenControlOptionId] = useState<string | null>(null);
  const [adoptOwner, setAdoptOwner] = useState<string>('设备部 · 李强');
  const [adoptDueDate, setAdoptDueDate] = useState<string>('2026-12-20');
  const [adoptNote, setAdoptNote] = useState<string>('');

  // Re-hydrate working editors from persisted analysis records whenever scene or persisted records change
  useEffect(() => {
    const available = showAllTools || embeddedStudy ? scene.allApplicableTools : scene.recommendedTools;
    if (!available.includes(activeToolKey)) {
      setActiveToolKey(scene.recommendedTools[0]);
    }
    setSelectedControlId(scene.bowtie?.controls[0]?.id || null);

    const freshBowtie = sceneAnalyses.find(
      (r) =>
        r.toolKey === 'bowtie' &&
        !r.staleByConditionChange &&
        r.conditionVersion === condVersionLabel,
    );
    setBowtieOverrides(freshBowtie?.bowtieControlOverrides || {});

    const savedJsa = sceneAnalyses.find((r) => r.toolKey === 'jsa');
    setJsaDraftSteps(savedJsa?.jsaSteps ? structuredClone(savedJsa.jsaSteps) : structuredClone(scene.jsaSteps || []));

    const savedHazop = sceneAnalyses.find((r) => r.toolKey === 'hazop');
    setHazopDraftRows(
      savedHazop?.hazopRows ? structuredClone(savedHazop.hazopRows) : structuredClone(scene.hazopRows || []),
    );

    const savedFmea = sceneAnalyses.find((r) => r.toolKey === 'fmea');
    setFmeaDraftRows(
      savedFmea?.fmeaRows ? structuredClone(savedFmea.fmeaRows) : structuredClone(scene.fmeaRows || []),
    );

    const savedLoto = sceneAnalyses.find((r) => r.toolKey === 'loto');
    setLotoChecks(savedLoto?.lotoChecks || {});

    const savedCtrl = sceneAnalyses.find((r) => r.toolKey === 'control_compare');
    setChosenControlOptionId(
      savedCtrl?.adoptedControlOption?.optionId ||
        scene.controlOptions?.find((o) => o.recommended)?.id ||
        null,
    );
    if (savedCtrl?.adoptedControlOption) {
      setAdoptOwner(savedCtrl.adoptedControlOption.ownerName);
      setAdoptDueDate(savedCtrl.adoptedControlOption.dueDate);
      setAdoptNote(savedCtrl.adoptedControlOption.note);
    } else {
      setAdoptNote('');
    }
  }, [scene.id, analysisRecords.length, condVersionLabel]);

  const resolvedBowtieControls: ResolvedBowtieControlNode[] = useMemo(
    () => resolveSceneBowtieControls(scene.id, analysisRecords, conditionVersions),
    [scene.id, analysisRecords, conditionVersions],
  );

  const toggleJudgmentExpand = (id: string) => {
    setExpandedJudgmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const getControlStatus = (ctrl: ResolvedBowtieControlNode): BowtieControlNode['status'] =>
    bowtieOverrides[ctrl.id]?.status ?? ctrl.status;

  const visibleToolKeys = showAllTools ? scene.allApplicableTools : scene.recommendedTools;
  const activeBowtieControl =
    resolvedBowtieControls.find((c) => c.id === selectedControlId) ||
    resolvedBowtieControls[0] ||
    null;

  const activeToolSaved = latestByTool(activeToolKey);

  // ---- Save & Real Export Handlers (F07/F08 + P0-05) ----
  const handleSaveBowtie = () => {
    const mergedOverrides: NonNullable<
      Parameters<typeof saveAnalysisRecord>[0]['bowtieControlOverrides']
    > = {};
    const ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
    for (const ctrl of resolvedBowtieControls) {
      if (bowtieOverrides[ctrl.id]) {
        mergedOverrides[ctrl.id] = bowtieOverrides[ctrl.id];
      } else {
        mergedOverrides[ctrl.id] = {
          status: ctrl.status,
          verifier: verifierName.trim() || roleProfile.label,
          verifiedAt: ts,
          evidenceNote: ctrl.evidenceSummary,
        };
      }
    }
    saveAnalysisRecord({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      caseId: scene.linkedCaseId,
      toolKey: 'bowtie',
      title: `${scene.enterpriseName} · Bowtie 关键控制核验`,
      conditionVersion: condVersionLabel,
      savedBy: verifierName.trim() || roleProfile.label,
      summaryNote: `已在工况 ${condVersionLabel} 下保存 ${Object.keys(mergedOverrides).length} 项控制屏障核验状态，同步至企业隐患地图控制图层。`,
      bowtieControlOverrides: mergedOverrides,
    });
  };

  const handleExportBowtie = () => {
    if (!scene.bowtie) return;
    const mergedControls = resolvedBowtieControls.map((c) => {
      const ov = bowtieOverrides[c.id];
      return ov
        ? { ...c, status: ov.status, evidenceSummary: `${ov.evidenceNote || c.evidenceSummary}（${ov.verifier}）` }
        : c;
    });
    const art = buildBowtieReportArtifact({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      enterpriseName: scene.enterpriseName,
      objectPath: scene.objectPath,
      conditionVersion: condVersionLabel,
      hazardSource: scene.bowtie.hazardSource,
      topEvent: scene.bowtie.topEvent,
      controls: mergedControls,
      createdBy: verifierName.trim() || roleProfile.label,
      version: sceneArtifacts.length + 1,
    });
    addGeneratedArtifact(art);
    const dl = downloadArtifactFile(art);
    showToast(dl.ok ? `已生成并下载 ${art.fileName}` : dl.error || '下载失败');
  };

  const handleSaveJsa = () => {
    saveAnalysisRecord({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      caseId: scene.linkedCaseId,
      toolKey: 'jsa',
      title: `${scene.enterpriseName} · JSA 作业步骤检查计划`,
      conditionVersion: condVersionLabel,
      savedBy: verifierName.trim() || roleProfile.label,
      summaryNote: `已保存 ${jsaDraftSteps.filter((s) => s.checkedForTask).length}/${jsaDraftSteps.length} 项行前检查步骤（不等同已成立隐患）。`,
      jsaSteps: structuredClone(jsaDraftSteps),
    });
  };

  const handleExportJsa = () => {
    const art = buildJsaChecklistArtifact({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      enterpriseName: scene.enterpriseName,
      objectPath: scene.objectPath,
      conditionVersion: condVersionLabel,
      steps: jsaDraftSteps,
      createdBy: verifierName.trim() || roleProfile.label,
      version: sceneArtifacts.length + 1,
      caseId: scene.linkedCaseId,
    });
    addGeneratedArtifact(art);
    const dl = downloadArtifactFile(art);
    showToast(dl.ok ? `已生成并下载真实检查表 ${art.fileName}` : dl.error || '下载失败');
  };

  const handleSaveHazop = () => {
    saveAnalysisRecord({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      caseId: scene.linkedCaseId,
      toolKey: 'hazop',
      title: `${scene.enterpriseName} · HAZOP 工艺偏差分析`,
      conditionVersion: condVersionLabel,
      savedBy: verifierName.trim() || roleProfile.label,
      summaryNote: `共 ${hazopDraftRows.length} 行偏差分析，其中 ${hazopDraftRows.filter((r) => r.needsEngineeringReview).length} 行待专业工程复核。`,
      hazopRows: structuredClone(hazopDraftRows),
    });
  };

  const handleExportHazop = () => {
    const art = buildHazopTableArtifact({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      enterpriseName: scene.enterpriseName,
      objectPath: scene.objectPath,
      conditionVersion: condVersionLabel,
      rows: hazopDraftRows,
      createdBy: verifierName.trim() || roleProfile.label,
      version: sceneArtifacts.length + 1,
    });
    addGeneratedArtifact(art);
    const dl = downloadArtifactFile(art);
    showToast(dl.ok ? `已导出 HAZOP 表 ${art.fileName}` : dl.error || '下载失败');
  };

  const handleSaveFmea = () => {
    saveAnalysisRecord({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      caseId: scene.linkedCaseId,
      toolKey: 'fmea',
      title: `${scene.enterpriseName} · FMEA 设备失效分析`,
      conditionVersion: condVersionLabel,
      savedBy: verifierName.trim() || roleProfile.label,
      summaryNote: `共 ${fmeaDraftRows.length} 项失效模式（无编造 RPN，缺数据项保留待补标识）。`,
      fmeaRows: structuredClone(fmeaDraftRows),
    });
  };

  const handleExportFmea = () => {
    const art = buildFmeaTableArtifact({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      enterpriseName: scene.enterpriseName,
      objectPath: scene.objectPath,
      conditionVersion: condVersionLabel,
      rows: fmeaDraftRows,
      createdBy: verifierName.trim() || roleProfile.label,
      version: sceneArtifacts.length + 1,
    });
    addGeneratedArtifact(art);
    const dl = downloadArtifactFile(art);
    showToast(dl.ok ? `已导出 FMEA 表 ${art.fileName}` : dl.error || '下载失败');
  };

  const handleSaveLoto = () => {
    saveAnalysisRecord({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      caseId: scene.linkedCaseId,
      toolKey: 'loto',
      title: `${scene.enterpriseName} · LOTO 能量隔离核验记录`,
      conditionVersion: condVersionLabel,
      savedBy: lotoVerifier.trim() || roleProfile.label,
      summaryNote: `已留存 ${Object.keys(lotoChecks).length} 处隔离点核验记录（不替代现场上锁验电与作业许可）。`,
      lotoChecks: { ...lotoChecks },
    });
  };

  const handleExportLoto = () => {
    const mergedPoints = (scene.lotoPoints || []).map((pt) => {
      const ck = lotoChecks[pt.id];
      return ck
        ? {
            ...pt,
            status: ck.status,
            note: ck.fieldNote || pt.note,
            verifiedBy: ck.verifier,
            verifiedAt: ck.verifiedAt,
          }
        : pt;
    });
    const art = buildLotoSheetArtifact({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      enterpriseName: scene.enterpriseName,
      objectPath: scene.objectPath,
      conditionVersion: condVersionLabel,
      points: mergedPoints,
      createdBy: lotoVerifier.trim() || roleProfile.label,
      version: sceneArtifacts.length + 1,
    });
    addGeneratedArtifact(art);
    const dl = downloadArtifactFile(art);
    showToast(dl.ok ? `已导出 LOTO 核对表 ${art.fileName}` : dl.error || '下载失败');
  };

  const handleSaveControlAdoption = (createDraftToo: boolean) => {
    const opt = scene.controlOptions?.find((o) => o.id === chosenControlOptionId);
    if (!opt) return;
    saveAnalysisRecord({
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      caseId: scene.linkedCaseId,
      toolKey: 'control_compare',
      title: `${scene.enterpriseName} · 整改方案采纳记录`,
      conditionVersion: condVersionLabel,
      savedBy: verifierName.trim() || roleProfile.label,
      summaryNote: `已采纳「${opt.optionTitle}」（${opt.hierarchyLevel}），责任人：${adoptOwner}，期限：${adoptDueDate}（方案采纳不等同整改完成）。`,
      adoptedControlOption: {
        optionId: opt.id,
        optionTitle: opt.optionTitle,
        stage: createDraftToo ? 'linked_to_rectification' : 'adopted',
        ownerName: adoptOwner,
        dueDate: adoptDueDate,
        note: adoptNote || opt.verificationRequirement,
        linkedCaseId: scene.linkedCaseId,
      },
    });
    if (createDraftToo) {
      startDirectDraft('suspected', scene.domainId, {
        domainId: scene.domainId,
        domainLabel: scene.domainLabel,
        subSectorLabel: scene.subSectorLabel,
        scenarioTitle: `落实整改方案：${opt.optionTitle}`,
        enterpriseId: scene.enterpriseId,
      });
      setPcRoute('intake');
    }
  };

  return (
    <div className="space-y-4">
      {/* Slimmed 2-Line Unified Context Header (Section 5.4 & 5.6: puts analysis tools high in the viewport!) */}
      {!embeddedStudy && <div className="bg-white border border-[#E5E5E3] rounded-2xl px-4 py-3.5 space-y-2.5">
        {/* Line 1: Return breadcrumb + Scene Switcher + Condition Version + Primary Shortcuts */}
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            {returnToMapAfterDrilldown && (
              <button
                type="button"
                onClick={() => {
                  setReturnToMapAfterDrilldown(false);
                  openEnterpriseMap(scene.enterpriseMapId);
                }}
                className="h-8 px-2.5 rounded-lg bg-[#FFF4F0] border border-[#F5D0C5] text-[#DF5A2B] text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> 返回企业隐患地图
              </button>
            )}
            <button type="button" className="text-sm font-medium" onClick={() => {
              setActiveSceneId('');
              setReturnToMapAfterDrilldown(false);
            }}>
              返回分析清单
            </button>
            <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#52525B] text-[12px] font-medium">
              行业示范场景
            </span>
            <select
              aria-label="切换行业示范场景"
              value={scene.id}
              onChange={(e) => {
                setActiveSceneId(e.target.value);
                setReturnToMapAfterDrilldown(false);
              }}
              className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[13.5px] font-semibold text-[#18181B] cursor-pointer"
            >
              {DEEP_SCENE_WORKBENCHES.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.domainLabel} · {sc.enterpriseName}
                </option>
              ))}
            </select>
            <span
              className={`px-2 py-0.5 rounded text-[12px] font-mono tabular-nums ${
                isConditionChanged
                  ? 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                  : 'bg-[#F7F7F5] text-[#52525B] border border-[#E5E5E3]'
              }`}
            >
              工况 {condVersionLabel}
              {isConditionChanged ? '（已变更）' : ''}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() =>
                void startAgentTask({
                  userRequest: `围绕 ${scene.enterpriseName}（${scene.objectPath}，工况 ${condVersionLabel}）整理检查缺口、核对适用法规并生成核查表`,
                  industry: scene.domainId,
                  enterpriseId: scene.enterpriseId,
                  specialtyName: scene.subSectorLabel,
                  sceneId: scene.id,
                  caseId: scene.linkedCaseId,
                  contextVersion: condVersionLabel,
                })
              }
              className="h-8 px-2.5 rounded-lg border border-[#F5D0C5] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[#DF5A2B] text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              分析当前事项
            </button>
            <button
              type="button"
              onClick={() => setShowCondChangeBox((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                isConditionChanged
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                  : 'border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B]'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              记录工况/设备变更
            </button>
            <button
              type="button"
              onClick={() => openEnterpriseMap(scene.enterpriseMapId, 'spatial')}
              className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#DF5A2B]" />
              企业地图
            </button>
            {scene.linkedCaseId && (
              <button
                type="button"
                onClick={() => openValidatedCase(scene.linkedCaseId!, scene.enterpriseId)}
                className="h-8 px-2.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                打开关联检查单（{scene.linkedCaseId}）
              </button>
            )}
          </div>
        </div>

        {/* Line 2: Object Path + Role-Adaptive Focus Hint */}
        <div className="flex items-center justify-between gap-3 flex-wrap text-[12.5px] text-[#52525B] pt-1 border-t border-[#EFEFED]">
          <div className="truncate">
            <strong className="text-[#18181B]">对象与工况：</strong>
            {scene.objectPath} ｜ {condRecord?.activeConditionLabel || scene.operatingCondition}
          </div>
          <div className="inline-flex items-center gap-1.5 text-[#18181B] shrink-0">
            <span className="px-1.5 py-0.5 rounded bg-[#18181B] text-white text-[11px]">
              {roleProfile.shortLabel}
            </span>
            <span className="truncate max-w-[380px]">{scene.roleSpecificGuidance[demoRole].headline}</span>
          </div>
        </div>

        {/* Versioned Operating Condition Change Recorder (F09 FIX!) */}
        {showCondChangeBox && (
          <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] p-3.5 space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-semibold text-[#18181B]">
                记录运行工况 / 设备型式变更（升级工况版本，自动标示旧分析待复核，保留全部历史）
              </div>
              {isConditionChanged && (
                <button
                  type="button"
                  onClick={() => {
                    restoreSceneBaselineCondition(scene.id, verifierName.trim() || roleProfile.label);
                    setShowCondChangeBox(false);
                  }}
                  className="text-[12.5px] text-[#52525B] hover:text-[#18181B] underline cursor-pointer"
                >
                  记录恢复基准工况（生成新版本）
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                value={condChangeReason}
                onChange={(e) => setCondChangeReason(e.target.value)}
                placeholder={scene.alternateConditionLabel || '填写变更后的设备型式、参数或施工阶段...'}
                className="flex-1 min-w-[260px] h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
              />
              <button
                type="button"
                onClick={() => {
                  recordSceneConditionChange(
                    scene.id,
                    condChangeReason.trim() || scene.alternateConditionLabel || '运行工况变更',
                    verifierName.trim() || roleProfile.label,
                  );
                  setCondChangeReason('');
                  setShowCondChangeBox(false);
                }}
                className="h-9 px-3.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-[13px] font-medium cursor-pointer"
              >
                提交变更并标记受影响分析待复核
              </button>
            </div>
            {condRecord && condRecord.history.length > 0 && (
              <div className="text-[12px] text-[#71717A] space-y-0.5 pt-1 border-t border-[#F5D0C5]">
                {condRecord.history.map((h, i) => (
                  <div key={i}>
                    <span className="font-mono font-semibold text-[#18181B]">{h.versionLabel}</span> · {h.changedAt} ·{' '}
                    {h.changedBy}：{h.summary}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Condition Change Banner */}
        {isConditionChanged && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-[13px] text-[#B91C1C] flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <strong>工况已变更（{condVersionLabel}）：</strong>
              {scene.alternateConditionNote || condRecord?.changeReason}
            </span>
            <span className="text-[12px] font-medium">旧版分析已标示待复核，重新保存将生成新版本</span>
          </div>
        )}
      </div>}

      {/* Main 4-Tab Workspace */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden">
        {!embeddedStudy && <div className="border-b border-[#E5E5E3] px-4 flex items-center justify-between gap-3 flex-wrap bg-[#FAFAFA]">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { k: 'analyze', label: '专业分析工具' },
                { k: 'inspect', label: '事实与材料' },
                { k: 'rectify', label: `整改、记录与产物（${sceneAnalyses.length + sceneArtifacts.length}）` },
                { k: 'basis', label: '依据、历史与案例' },
              ] as const
            ).map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setSceneTab(t.k)}
                className={`px-3.5 py-2.5 text-[13.5px] font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  sceneTab === t.k
                    ? 'border-[#DF5A2B] text-[#DF5A2B]'
                    : 'border-transparent text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowSupportDetails((v) => !v)}
            className="text-[12.5px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer py-1.5"
          >
            审核与证据状态
            {showSupportDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>}

        {showSupportDetails && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 p-4 border-b border-[#E5E5E3] bg-[#FAFAFA] text-[12.5px]">
            <div className="rounded-lg bg-white border border-[#E5E5E3] p-2.5">
              <div className="font-semibold text-[#18181B]">专业审核</div>
              <div className="text-[#52525B] mt-0.5">{scene.supportBadges.reviewSummary}</div>
            </div>
            <div className="rounded-lg bg-white border border-[#E5E5E3] p-2.5">
              <div className="font-semibold text-[#18181B]">企业适配</div>
              <div className="text-[#52525B] mt-0.5">{scene.supportBadges.enterpriseFitSummary}</div>
            </div>
            <div className="rounded-lg bg-white border border-[#E5E5E3] p-2.5">
              <div className="font-semibold text-[#18181B]">证据核实</div>
              <div className="text-[#52525B] mt-0.5">{scene.supportBadges.evidenceStatusSummary}</div>
            </div>
            <div className="rounded-lg bg-white border border-[#E5E5E3] p-2.5">
              <div className="font-semibold text-[#18181B]">变更维护</div>
              <div className="text-[#52525B] mt-0.5">{scene.supportBadges.maintenanceSummary}</div>
            </div>
          </div>
        )}

        <div className="p-5">
          {/* ==================== TAB 1: 专业分析工具（6种异构工具 + 持久化保存 + 真实导出） ==================== */}
          {sceneTab === 'analyze' && (
            <div className="space-y-4">
              {/* Tool Selector Bar + Persistence Status Badge */}
              <div className="flex items-center justify-between gap-2.5 flex-wrap pb-3 border-b border-[#E5E5E3]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {embeddedStudy ? <strong>{TOOL_META[activeToolKey].title} · {TOOL_META[activeToolKey].subtitle}</strong> : visibleToolKeys.map((tk) => {
                    const meta = TOOL_META[tk];
                    const active = activeToolKey === tk;
                    const saved = latestByTool(tk);
                    return (
                      <button
                        key={tk}
                        type="button"
                        onClick={() => setActiveToolKey(tk)}
                        className={`px-3 py-1.5 rounded-xl border text-[13px] font-medium cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                          active
                            ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                            : 'border-[#E5E5E3] bg-white text-[#52525B] hover:text-[#18181B]'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>{meta.title}</span>
                        <span className="text-[11px] opacity-70">{meta.subtitle}</span>
                        {saved && (
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10.5px] ${
                              saved.staleByConditionChange
                                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                : 'bg-[#ECFDF5] text-[#15803D]'
                            }`}
                          >
                            {saved.staleByConditionChange ? '待复核' : '已保存'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {!embeddedStudy && scene.allApplicableTools.length > scene.recommendedTools.length && (
                    <button
                      type="button"
                      onClick={() => setShowAllTools((v) => !v)}
                      className="text-[12.5px] text-[#71717A] hover:text-[#18181B] px-2 cursor-pointer"
                    >
                      {showAllTools ? '仅看推荐工具' : `+ 更多工具（${scene.allApplicableTools.length}）`}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[12px]">
                  <span className="text-[#71717A]">操作人：</span>
                  <input
                    value={verifierName}
                    onChange={(e) => setVerifierName(e.target.value)}
                    className="h-8 w-36 px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[12.5px]"
                  />
                </div>
              </div>

              {/* Stale analysis warning if condition version changed after last save */}
              {activeToolSaved?.staleByConditionChange && (
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-[12.5px] text-[#B91C1C] flex items-center justify-between gap-2">
                  <span>
                    该工具上次保存于工况 <strong>{activeToolSaved.conditionVersion}</strong>（{activeToolSaved.savedAt} ·{' '}
                    {activeToolSaved.savedBy}），当前工况已变更为 <strong>{condVersionLabel}</strong>，请核对后重新保存新版本。
                  </span>
                </div>
              )}

              {/* 1. BOWTIE */}
              {activeToolKey === 'bowtie' && scene.bowtie && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[13px] text-[#52525B]">
                      {embeddedStudy ? '选择屏障，记录此行业案例的核验状态和证据。' : '点击屏障记录核验状态与证据，保存后同步更新企业隐患地图的关键控制状态图层。'}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSaveBowtie}
                        className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> 保存核验记录
                      </button>
                      <button
                        type="button"
                        onClick={handleExportBowtie}
                        className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#DF5A2B]" /> 导出报告 (.md)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-11 gap-3 items-stretch">
                    {/* Left: Causes & Prevention Barriers */}
                    <div className="xl:col-span-4 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-2.5">
                      <div className="text-[12.5px] font-semibold text-[#71717A]">
                        左侧：致因威胁 → 预防控制屏障
                      </div>
                      <div className="space-y-2">
                        {resolvedBowtieControls
                          .filter((c) => c.side === 'prevention')
                          .map((ctrl) => {
                            const st = getControlStatus(ctrl);
                            const style = CONTROL_STATUS_STYLE[st];
                            const selected = activeBowtieControl?.id === ctrl.id;
                            const suspended = Boolean(
                              ctrl.suspendedByConditionChange && !bowtieOverrides[ctrl.id],
                            );
                            return (
                              <button
                                key={ctrl.id}
                                type="button"
                                onClick={() => setSelectedControlId(ctrl.id)}
                                className={`w-full text-left rounded-xl border p-3 bg-white transition-all cursor-pointer space-y-1 ${
                                  selected
                                    ? 'border-[#18181B] ring-1 ring-[#18181B]'
                                    : suspended
                                      ? 'border-dashed border-[#B91C1C]'
                                      : `${style.border} hover:border-[#18181B]`
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11.5px] text-[#71717A]">{ctrl.branchTitle}</span>
                                  <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${style.cls}`}>
                                    {suspended ? '待复核（原有效已暂停）' : style.label}
                                  </span>
                                </div>
                                <div className="text-[13.5px] font-semibold text-[#18181B]">
                                  {ctrl.controlName}
                                </div>
                                <div className="text-[11.5px] text-[#71717A]">
                                  {ctrl.isKeyControl ? '关键控制 · ' : ''}责任：{ctrl.ownerRole}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    {/* Center: Hazard Source + Top Event */}
                    <div className="xl:col-span-3 flex flex-col justify-center gap-2.5">
                      <div className="rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-3.5 text-center space-y-1">
                        <div className="text-[11.5px] font-semibold text-[#71717A]">危险源 / 能量</div>
                        <div className="text-[13.5px] font-semibold text-[#18181B] leading-snug">
                          {scene.bowtie.hazardSource}
                        </div>
                      </div>
                      <div className="rounded-xl border-2 border-[#DF5A2B] bg-[#FFF4F0] p-4 text-center space-y-1">
                        <div className="text-[11.5px] font-semibold text-[#DF5A2B]">顶事件（失控临界）</div>
                        <div className="text-[14.5px] font-semibold text-[#18181B] leading-snug">
                          {scene.bowtie.topEvent}
                        </div>
                      </div>
                    </div>

                    {/* Right: Mitigation Barriers & Consequences */}
                    <div className="xl:col-span-4 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-2.5">
                      <div className="text-[12.5px] font-semibold text-[#71717A]">
                        右侧：减缓控制屏障 → 潜在后果
                      </div>
                      <div className="space-y-2">
                        {resolvedBowtieControls
                          .filter((c) => c.side === 'mitigation')
                          .map((ctrl) => {
                            const st = getControlStatus(ctrl);
                            const style = CONTROL_STATUS_STYLE[st];
                            const selected = activeBowtieControl?.id === ctrl.id;
                            const suspended = Boolean(
                              ctrl.suspendedByConditionChange && !bowtieOverrides[ctrl.id],
                            );
                            return (
                              <button
                                key={ctrl.id}
                                type="button"
                                onClick={() => setSelectedControlId(ctrl.id)}
                                className={`w-full text-left rounded-xl border p-3 bg-white transition-all cursor-pointer space-y-1 ${
                                  selected
                                    ? 'border-[#18181B] ring-1 ring-[#18181B]'
                                    : suspended
                                      ? 'border-dashed border-[#B91C1C]'
                                      : `${style.border} hover:border-[#18181B]`
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11.5px] text-[#71717A]">{ctrl.branchTitle}</span>
                                  <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${style.cls}`}>
                                    {suspended ? '待复核（原有效已暂停）' : style.label}
                                  </span>
                                </div>
                                <div className="text-[13.5px] font-semibold text-[#18181B]">
                                  {ctrl.controlName}
                                </div>
                                <div className="text-[11.5px] text-[#71717A]">
                                  {ctrl.isKeyControl ? '关键控制 · ' : ''}责任：{ctrl.ownerRole}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  </div>

                  {/* Selected Barrier Verification Editor */}
                  {activeBowtieControl && (
                    <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-3 text-[13px]">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div>
                          <div className="font-semibold text-[14.5px] text-[#18181B]">
                            屏障核验：{activeBowtieControl.controlName}
                          </div>
                          <div className="text-[#52525B] mt-0.5">
                            性能要求：{activeBowtieControl.performanceRequirement} ｜ 验证方法：
                            {activeBowtieControl.verificationMethod}
                          </div>
                          <div className="text-[#71717A] mt-0.5">
                            当前证据：{bowtieOverrides[activeBowtieControl.id]?.evidenceNote || activeBowtieControl.evidenceSummary}
                          </div>
                          {activeBowtieControl.priorVersionNote && !bowtieOverrides[activeBowtieControl.id] && (
                            <div className="text-[12px] text-[#B91C1C] mt-1 font-medium">
                              {activeBowtieControl.priorVersionNote}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {(
                            [
                              { k: 'effective', l: '有效' },
                              { k: 'failed', l: '失效' },
                              { k: 'pending_verify', l: '待验证' },
                              { k: 'not_applicable', l: '不适用' },
                            ] as { k: BowtieControlNode['status']; l: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.k}
                              type="button"
                              onClick={() =>
                                setBowtieOverrides((prev) => ({
                                  ...prev,
                                  [activeBowtieControl.id]: {
                                    status: opt.k,
                                    verifier: verifierName.trim() || roleProfile.label,
                                    verifiedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
                                    evidenceNote:
                                      bowtieEvidenceNote.trim() ||
                                      prev[activeBowtieControl.id]?.evidenceNote ||
                                      activeBowtieControl.evidenceSummary,
                                  },
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg border text-[12.5px] font-medium cursor-pointer ${
                                getControlStatus(activeBowtieControl) === opt.k
                                  ? 'border-[#18181B] bg-[#18181B] text-white'
                                  : 'border-[#E5E5E3] bg-white text-[#52525B] hover:text-[#18181B]'
                              }`}
                            >
                              {opt.l}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        value={bowtieEvidenceNote}
                        onChange={(e) => setBowtieEvidenceNote(e.target.value)}
                        placeholder="补充该屏障的现场实测依据或验收原件编号（点击上方状态与「保存核验记录」一并持久化）..."
                        className="w-full h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* 2. JSA / JHA (Editable + Persistent + Real CSV Export) */}
              {activeToolKey === 'jsa' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[13px] text-[#52525B]">
                      行前作业步骤排查表（勾选与步骤风险不直接等同已成立隐患，仅将实际发现转待核草稿）。
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          setJsaDraftSteps((prev) => [
                            ...prev,
                            {
                              id: `jsa-custom-${Date.now()}`,
                              stepNo: prev.length + 1,
                              stepName: '补充作业步骤（请编辑）',
                              personnelAndTools: '作业人员 / 待明确',
                              hazard: '待识别现场风险',
                              existingControls: '待补充控制措施',
                              gapStatus: 'pending',
                              gapNote: '现场核查后补充',
                              checkedForTask: true,
                            },
                          ])
                        }
                        className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> 增补步骤
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveJsa}
                        className="h-9 px-3.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> 保存检查计划
                      </button>
                      <button
                        type="button"
                        onClick={handleExportJsa}
                        className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> 导出真实检查表 (.csv)
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-[#E5E5E3] rounded-xl">
                    <table className="w-full min-w-[780px] text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[#71717A]">
                          <th className="py-2.5 px-3 w-12">纳入</th>
                          <th className="py-2.5 px-3">作业步骤与人员</th>
                          <th className="py-2.5 px-3">潜在危险源</th>
                          <th className="py-2.5 px-3">已有控制措施</th>
                          <th className="py-2.5 px-3">核实状态与缺口</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E3]">
                        {jsaDraftSteps.map((row) => (
                          <tr key={row.id} className="hover:bg-[#FAFAFA]/60 align-top">
                            <td className="py-2.5 px-3">
                              <input
                                type="checkbox"
                                checked={row.checkedForTask}
                                onChange={() =>
                                  setJsaDraftSteps((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id ? { ...r, checkedForTask: !r.checkedForTask } : r,
                                    ),
                                  )
                                }
                                className="w-4 h-4 accent-[#DF5A2B] cursor-pointer mt-1"
                              />
                            </td>
                            <td className="py-2.5 px-3 space-y-1">
                              <div className="font-semibold text-[#18181B]">
                                {row.stepNo}. {row.stepName}
                              </div>
                              <div className="text-[12px] text-[#71717A]">{row.personnelAndTools}</div>
                            </td>
                            <td className="py-2.5 px-3 text-[#18181B]">{row.hazard}</td>
                            <td className="py-2.5 px-3 text-[#52525B]">{row.existingControls}</td>
                            <td className="py-2.5 px-3 space-y-1">
                              <select
                                value={row.gapStatus}
                                onChange={(e) =>
                                  setJsaDraftSteps((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? { ...r, gapStatus: e.target.value as JsaStepRow['gapStatus'] }
                                        : r,
                                    ),
                                  )
                                }
                                className="h-7 px-2 rounded border border-[#E5E5E3] bg-white text-[12px]"
                              >
                                <option value="verified">已核实</option>
                                <option value="pending">待核实</option>
                                <option value="gap">存在缺口</option>
                              </select>
                              <input
                                value={row.gapNote}
                                onChange={(e) =>
                                  setJsaDraftSteps((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id ? { ...r, gapNote: e.target.value } : r,
                                    ),
                                  )
                                }
                                className="w-full px-2 py-1 rounded border border-[#EFEFED] bg-[#FAFAFA] focus:bg-white text-[12px]"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 3. HAZOP (Wide-screen toggle + Editable + Save + CSV Export) */}
              {activeToolKey === 'hazop' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[13px] text-[#52525B]">
                      材料不足处保留条件性提示，不补造装置参数；支持展开宽屏表格并导出真实分析表。
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setWideTableMode((v) => !v)}
                        className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {wideTableMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                        {wideTableMode ? '恢复常规宽' : '展开宽屏表格'}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveHazop}
                        className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> 保存分析版本
                      </button>
                      <button
                        type="button"
                        onClick={handleExportHazop}
                        className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#DF5A2B]" /> 导出 HAZOP (.csv)
                      </button>
                    </div>
                  </div>

                  <div
                    className={
                      wideTableMode
                        ? 'fixed inset-6 z-50 bg-white border border-[#18181B] rounded-2xl p-5 flex flex-col space-y-3 overflow-hidden'
                        : ''
                    }
                  >
                    {wideTableMode && (
                      <div className="flex items-center justify-between border-b border-[#E5E5E3] pb-3">
                        <span className="font-semibold text-[16px]">
                          {scene.enterpriseName} · HAZOP 工艺偏差宽屏分析表（工况 {condVersionLabel}）
                        </span>
                        <button
                          type="button"
                          onClick={() => setWideTableMode(false)}
                          className="h-8 px-3 rounded-lg bg-[#18181B] text-white text-[13px] cursor-pointer"
                        >
                          退出宽屏
                        </button>
                      </div>
                    )}
                    <div className="overflow-auto flex-1 border border-[#E5E5E3] rounded-xl">
                      <table className="w-full min-w-[920px] text-left border-collapse text-[13px]">
                        <thead>
                          <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[#71717A]">
                            <th className="py-2.5 px-3">节点与设计意图</th>
                            <th className="py-2.5 px-3">参数 / 偏差</th>
                            <th className="py-2.5 px-3">原因假设与后果</th>
                            <th className="py-2.5 px-3">现有保护层</th>
                            <th className="py-2.5 px-3">资料缺口 / 行动建议（可编辑）</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E3] align-top">
                          {hazopDraftRows.map((row) => (
                            <tr key={row.id}>
                              <td className="py-2.5 px-3 space-y-1">
                                <div className="font-semibold text-[#18181B]">{row.nodeName}</div>
                                <div className="text-[12px] text-[#71717A]">{row.designIntent}</div>
                              </td>
                              <td className="py-2.5 px-3 space-y-1">
                                <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12px] font-medium">
                                  {row.parameterGuideword}
                                </span>
                                <div className="text-[#18181B] font-medium">{row.deviation}</div>
                              </td>
                              <td className="py-2.5 px-3 space-y-1">
                                <div>
                                  <span className="text-[#71717A]">原因：</span>
                                  {row.possibleCauses}
                                </div>
                                <div className="text-[#B91C1C]">
                                  <span>后果：</span>
                                  {row.consequences}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-[#52525B]">{row.existingSafeguards}</td>
                              <td className="py-2.5 px-3 space-y-1.5">
                                <textarea
                                  rows={2}
                                  value={row.materialGapOrAction}
                                  onChange={(e) =>
                                    setHazopDraftRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id
                                          ? { ...r, materialGapOrAction: e.target.value }
                                          : r,
                                      ),
                                    )
                                  }
                                  className="w-full p-2 rounded border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[12.5px]"
                                />
                                {row.needsEngineeringReview && (
                                  <span className="inline-block px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] text-[11.5px]">
                                    需工艺/仪表工程师复核
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 4. FMEA (Zero fabricated RPN + Wide-screen toggle + Save + CSV Export) */}
              {activeToolKey === 'fmea' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[13px] text-[#52525B]">
                      仅展示基于工程机理与运行记录的失效模式；不编造故障率或 RPN 分值，缺少实测数据明确标示待补。
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setWideTableMode((v) => !v)}
                        className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {wideTableMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                        {wideTableMode ? '恢复常规宽' : '展开宽屏表格'}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveFmea}
                        className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> 保存 FMEA 分析
                      </button>
                      <button
                        type="button"
                        onClick={handleExportFmea}
                        className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#DF5A2B]" /> 导出 FMEA (.csv)
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-[#E5E5E3] rounded-xl">
                    <table className="w-full min-w-[880px] text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[#71717A]">
                          <th className="py-2.5 px-3">功能与组件</th>
                          <th className="py-2.5 px-3">失效模式</th>
                          <th className="py-2.5 px-3">局部与系统影响</th>
                          <th className="py-2.5 px-3">检测手段与现状</th>
                          <th className="py-2.5 px-3">建议维护/检查措施（可编辑）</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E3] align-top">
                        {fmeaDraftRows.map((row) => (
                          <tr key={row.id}>
                            <td className="py-2.5 px-3 space-y-1">
                              <div className="font-semibold text-[#18181B]">{row.component}</div>
                              <div className="text-[12px] text-[#71717A]">{row.functionName}</div>
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#B91C1C]">{row.failureMode}</td>
                            <td className="py-2.5 px-3 text-[#18181B]">{row.localAndSystemEffect}</td>
                            <td className="py-2.5 px-3 space-y-1">
                              <div className="text-[#52525B]">{row.detectionMethod}</div>
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[11.5px] font-medium ${
                                  row.dataStatus === 'verified'
                                    ? 'bg-[#ECFDF5] text-[#15803D]'
                                    : 'bg-[#FFF4F0] text-[#DF5A2B]'
                                }`}
                              >
                                {row.dataStatus === 'verified' ? '已有实测/运维记录' : '缺运行/检测数据待补'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <textarea
                                rows={2}
                                value={row.recommendedAction}
                                onChange={(e) =>
                                  setFmeaDraftRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id ? { ...r, recommendedAction: e.target.value } : r,
                                    ),
                                  )
                                }
                                className="w-full p-2 rounded border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[12.5px]"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 5. LOTO (Explicit Non-Substitution Banner + Persisted Verification + CSV Export) */}
              {activeToolKey === 'loto' && (
                <div className="space-y-3.5">
                  <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] px-4 py-2.5 text-[13px] text-[#B91C1C] flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>现场执行边界声明：</strong>
                      本页面仅用于隔离边界核对与核验台账留痕，点击记录绝不替代现场物理上锁、挂牌、验电、接地与正式作业许可签发。
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-[13px]">
                      <span className="text-[#71717A]">现场核验人：</span>
                      <input
                        value={lotoVerifier}
                        onChange={(e) => setLotoVerifier(e.target.value)}
                        className="h-9 w-48 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSaveLoto}
                        className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> 保存 LOTO 核验记录
                      </button>
                      <button
                        type="button"
                        onClick={handleExportLoto}
                        className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#DF5A2B]" /> 导出隔离核对表 (.csv)
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {(scene.lotoPoints || []).map((pt) => {
                      const savedPt = lotoChecks[pt.id];
                      const curStatus = savedPt?.status || pt.status;
                      return (
                        <div
                          key={pt.id}
                          className="rounded-xl border border-[#E5E5E3] p-4 flex items-start justify-between gap-4 flex-wrap"
                        >
                          <div className="space-y-1 text-[13px] flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-[#18181B] text-white text-[11.5px] font-medium">
                                {pt.energyType}
                              </span>
                              <span className="font-semibold text-[#18181B]">{pt.boundaryEquipment}</span>
                              <span className="text-[12px] text-[#71717A]">{pt.correspondingStep}</span>
                            </div>
                            <div className="text-[#18181B]">隔离点：{pt.isolationPoint}</div>
                            <div className="text-[#52525B]">核验方法：{pt.lockTagVerifyMethod}</div>
                            <div className="text-[12px] text-[#71717A]">
                              备注：{savedPt?.fieldNote || pt.note}
                              {savedPt ? `（记录人：${savedPt.verifier} · ${savedPt.verifiedAt}）` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {(
                              [
                                { k: 'confirmed', l: '已记录核验' },
                                { k: 'unconfirmed', l: '待现场确认' },
                                { k: 'gap', l: '存在缺口' },
                              ] as { k: LotoPointRow['status']; l: string }[]
                            ).map((st) => (
                              <button
                                key={st.k}
                                type="button"
                                onClick={() =>
                                  setLotoChecks((prev) => ({
                                    ...prev,
                                    [pt.id]: {
                                      status: st.k,
                                      verifier: lotoVerifier.trim() || roleProfile.label,
                                      verifiedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
                                      fieldNote: prev[pt.id]?.fieldNote || pt.note,
                                    },
                                  }))
                                }
                                className={`h-8 px-2.5 rounded-lg border text-[12px] font-medium cursor-pointer ${
                                  curStatus === st.k
                                    ? st.k === 'confirmed'
                                      ? 'border-[#16A34A] bg-[#ECFDF5] text-[#15803D]'
                                      : st.k === 'gap'
                                        ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                                        : 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                                    : 'border-[#E5E5E3] bg-white text-[#52525B]'
                                }`}
                              >
                                {st.l}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 6. CONTROL HIERARCHY COMPARISON (Separates Recommendation -> Adoption -> Rectification -> Verification!) */}
              {activeToolKey === 'control_compare' && (
                <div className="space-y-4">
                  <div className="text-[13px] text-[#52525B]">
                    按控制层级（消除/替代 → 工程控制 → 管理控制 → 个体防护）比较方案前提、约束与剩余风险；<strong>选定采纳不等于整改完成</strong>。
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(scene.controlOptions || []).map((opt) => {
                      const selected = chosenControlOptionId === opt.id;
                      return (
                        <div
                          key={opt.id}
                          onClick={() => setChosenControlOptionId(opt.id)}
                          className={`rounded-xl border p-4 space-y-2 cursor-pointer transition-all ${
                            selected
                              ? 'border-[#DF5A2B] bg-[#FFFBF9] ring-1 ring-[#DF5A2B]'
                              : 'border-[#E5E5E3] bg-white hover:border-[#18181B]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded bg-[#18181B] text-white text-[11.5px] font-medium">
                              {opt.hierarchyLevel}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {opt.recommended && (
                                <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] text-[11.5px] font-medium">
                                  推荐优先
                                </span>
                              )}
                              {selected && (
                                <span className="px-2 py-0.5 rounded bg-[#DF5A2B] text-white text-[11.5px] font-medium inline-flex items-center gap-0.5">
                                  <Check className="w-3 h-3" /> 当前选定
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-[14.5px] font-semibold text-[#18181B]">{opt.optionTitle}</div>
                          <div className="text-[12.5px] text-[#52525B] space-y-1">
                            <div>
                              <strong>适用前提：</strong>
                              {opt.applicableCondition}
                            </div>
                            <div>
                              <strong>实施约束：</strong>
                              {opt.implementationConstraint}
                            </div>
                            <div>
                              <strong>验证要求：</strong>
                              {opt.verificationRequirement}
                            </div>
                            <div className="text-[#B91C1C]">
                              <strong>剩余风险：</strong>
                              {opt.residualRiskNote}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Formal Adoption & Rectification Handoff Bar */}
                  <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-3">
                    <div className="text-[13.5px] font-semibold text-[#18181B]">
                      采纳方案并明确责任与期限（形成持久化的方案采纳记录）
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <input
                        value={adoptOwner}
                        onChange={(e) => setAdoptOwner(e.target.value)}
                        placeholder="落实责任部门 / 责任人"
                        className="h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
                      />
                      <input
                        type="date"
                        value={adoptDueDate}
                        onChange={(e) => setAdoptDueDate(e.target.value)}
                        className="h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px] tabular-nums"
                      />
                      <input
                        value={adoptNote}
                        onChange={(e) => setAdoptNote(e.target.value)}
                        placeholder="补充验收标准或停产协同要求..."
                        className="h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
                      />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleSaveControlAdoption(false)}
                        className="h-9 px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> 保存方案采纳记录
                      </button>
                      {!embeddedStudy && <button
                        type="button"
                        onClick={() => handleSaveControlAdoption(true)}
                        className="h-9 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" /> 采纳并转登记整改事项
                      </button>}
                    </div>
                  </div>
                </div>
              )}

              {/* Empty state if selected tool isn't pre-populated for a scene */}
              {!embeddedStudy && ((activeToolKey === 'bowtie' && !scene.bowtie) ||
                (activeToolKey === 'jsa' && jsaDraftSteps.length === 0) ||
                (activeToolKey === 'hazop' && hazopDraftRows.length === 0) ||
                (activeToolKey === 'fmea' && fmeaDraftRows.length === 0) ||
                (activeToolKey === 'loto' && !(scene.lotoPoints && scene.lotoPoints.length > 0)) ||
                (activeToolKey === 'control_compare' &&
                  !(scene.controlOptions && scene.controlOptions.length > 0))) && (
                <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-6 text-center space-y-2 text-[13.5px] text-[#71717A]">
                  <div>当前示范场景尚未预置该分析工具的模板数据，可切换推荐工具或发起任务分析生成结构化表格。</div>
                  <button
                    type="button"
                    onClick={() =>
                      void startAgentTask({
                        userRequest: `针对 ${scene.enterpriseName}（${scene.objectPath}，工况 ${condVersionLabel}）开展 ${TOOL_META[activeToolKey].title}（${TOOL_META[activeToolKey].subtitle}）并生成可下载核查表`,
                        industry: scene.domainId,
                        enterpriseId: scene.enterpriseId,
                        specialtyName: scene.subSectorLabel,
                        sceneId: scene.id,
                        caseId: scene.linkedCaseId,
                        contextVersion: condVersionLabel,
                      })
                    }
                    className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] text-white text-[13px] font-medium cursor-pointer"
                  >
                    在任务区生成该工具分析表
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 2: 事实与材料 ==================== */}
          {sceneTab === 'inspect' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 text-[13.5px] text-[#18181B] leading-relaxed">
                <strong>当前现场发现摘要：</strong>
                {scene.summaryFinding}
              </div>

              <div className="space-y-3">
                <h3 className="text-[15px] font-semibold text-[#18181B]">
                  阶段判断记录（区分 AI 建议、现场已确认、专业结论与管理决定）
                </h3>
                {scene.judgments.map((j) => {
                  const style = SOURCE_STYLE[j.source];
                  const expanded = expandedJudgmentIds.includes(j.id);
                  return (
                    <article
                      key={j.id}
                      className="rounded-xl border border-[#E5E5E3] bg-white p-4 space-y-2 text-[13.5px]"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[12px] font-medium ${style.cls}`}>
                          {style.label}
                        </span>
                        <span className="text-[12px] text-[#71717A] tabular-nums">
                          {j.ownerRole} · {j.judgedAt}
                        </span>
                      </div>
                      <div className="font-semibold text-[#18181B]">{j.conclusion}</div>
                      <div className="text-[#52525B]">核心依据/缺口：{j.keyBasisOrGap}</div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[12.5px] text-[#DF5A2B] font-medium">
                          下一步：{j.nextAction}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleJudgmentExpand(j.id)}
                          className="text-[12.5px] text-[#52525B] hover:text-[#18181B] cursor-pointer"
                        >
                          {expanded ? '收起完整细节' : '展开事实、假设与不确定项'}
                        </button>
                      </div>
                      {expanded && (
                        <div className="pt-2.5 border-t border-[#E5E5E3] grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[12.5px]">
                          <div>
                            <div className="font-semibold text-[#18181B]">已核事实</div>
                            <ul className="list-disc pl-4 text-[#52525B] space-y-0.5 mt-1">
                              {j.facts.map((f, idx) => (
                                <li key={idx}>{f}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <div className="font-semibold text-[#DF5A2B]">待确认与不确定项</div>
                            <ul className="list-disc pl-4 text-[#52525B] space-y-0.5 mt-1">
                              {j.uncertainties.map((u, idx) => (
                                <li key={idx}>{u}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 3: 整改、已保存分析记录与可下载产物 ==================== */}
          {sceneTab === 'rectify' && (
            <div className="space-y-5">
              {scene.id === 'scene-huasheng-dust' && (
                <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] p-4 flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-[13.5px]">
                    <div className="font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                      <GitBranch className="w-4 h-4 text-[#DF5A2B]" />
                      关联企业专项治理（PRG-20261212-D02 · 当前共因状态：{d02CauseState}）
                    </div>
                    <div className="text-[#52525B] mt-0.5">
                      直接挂接 CHK-20261212-006 下 3 个打磨工位分项，台账与地图实时同步。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openGovernanceProgram('PRG-20261212-D02')}
                    className="h-9 px-3.5 rounded-xl bg-[#DF5A2B] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    进入企业专项治理 <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Saved Analysis Records (Persisted across reloads!) */}
              <div className="space-y-2.5">
                <h3 className="text-[15px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#DF5A2B]" />
                  已保存的专业分析记录（刷新不丢失 · 共 {sceneAnalyses.length} 条）
                </h3>
                {sceneAnalyses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-5 text-center text-[13px] text-[#71717A]">
                    尚未保存本场景的分析记录；在「专业分析工具」中点击保存后将沉淀至此并持久化保存。
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sceneAnalyses.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 flex items-start justify-between gap-3 flex-wrap text-[13px]"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[12px] text-[#71717A]">{rec.id}</span>
                            <span className="font-semibold text-[#18181B]">{rec.title}</span>
                            <span className="px-2 py-0.5 rounded bg-white border border-[#E5E5E3] text-[11.5px] font-mono">
                              工况 {rec.conditionVersion}
                            </span>
                            {rec.staleByConditionChange && (
                              <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11.5px] font-medium">
                                工况已变 · 待复核
                              </span>
                            )}
                          </div>
                          <div className="text-[#52525B]">{rec.summaryNote}</div>
                          <div className="text-[12px] text-[#71717A]">
                            保存人：{rec.savedBy} · 时间：{rec.savedAt}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveToolKey(rec.toolKey);
                            setSceneTab('analyze');
                          }}
                          className="text-[#DF5A2B] font-medium hover:underline cursor-pointer shrink-0"
                        >
                          回到对应工具 →
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Generated Downloadable Artifacts */}
              <div className="space-y-2.5">
                <h3 className="text-[15px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-[#DF5A2B]" />
                  当前场景可下载产物文件（共 {sceneArtifacts.length} 份）
                </h3>
                {sceneArtifacts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-5 text-center text-[13px] text-[#71717A]">
                    暂无已生成的文件产物；可在工具栏导出 JSA/HAZOP/FMEA/LOTO 表格或 Bowtie 报告。
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sceneArtifacts.map((art) => (
                      <div
                        key={art.id}
                        className="rounded-xl border border-[#E5E5E3] bg-white p-3.5 flex items-center justify-between gap-3 flex-wrap text-[13px]"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold text-[#18181B] truncate">{art.fileName}</div>
                          <div className="text-[12px] text-[#71717A]">
                            v{art.version} · {art.createdAt} · {art.sourceSummary}
                          </div>
                          <div className="flex items-center gap-2 pt-0.5 text-[11.5px]">
                            <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[#15803D]">
                              系统校验可读
                            </span>
                            {art.verificationState.humanConfirmed ? (
                              <span className="px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8]">
                                人工已核对（{art.verificationState.humanConfirmedBy}）
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  confirmArtifactHumanCheck(art.id, verifierName.trim() || roleProfile.label)
                                }
                                className="text-[#DF5A2B] hover:underline cursor-pointer"
                              >
                                标记人工已核对内容
                              </button>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const r = downloadArtifactFile(art);
                            if (!r.ok) showToast(r.error || '下载失败');
                          }}
                          className="h-8.5 px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[#18181B] text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Download className="w-3.5 h-3.5 text-[#DF5A2B]" /> 重新下载
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== TAB 4: 依据与相似案例（F05：精确对应真实原文！） ==================== */}
          {sceneTab === 'basis' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <h3 className="text-[15px] font-semibold text-[#18181B]">
                  本场景绑定的精确法规与标准依据（点击核对真实原文，不借用跨行业条文）
                </h3>
                {scene.citationRefs.map((cit) => (
                  <div
                    key={cit.ref}
                    className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 flex items-center justify-between gap-3 flex-wrap"
                  >
                    <div className="space-y-0.5 text-[13.5px]">
                      <div className="font-semibold text-[#18181B]">{cit.title}</div>
                      <div className="text-[12.5px] text-[#71717A] font-mono">
                        {cit.ref} ｜ {cit.versionLabel} ｜ 快照 {cit.snapshot}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void openKnowledgeCitation(cit.snapshot, cit.ref, cit.title)}
                      className="h-9 px-3.5 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#DF5A2B] text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4" /> 回看精确原文
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[#E5E5E3] bg-white p-4 space-y-2.5 text-[13.5px]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#DF5A2B]" />
                  <span className="font-semibold text-[#18181B]">
                    相似行业案例对照（仅供参考，不作为本企业隐患证据）
                  </span>
                </div>
                <div className="font-medium text-[#18181B]">{scene.similarCaseComparison.caseTitle}</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12.5px]">
                  <div className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] p-3">
                    <div className="font-semibold text-[#18181B]">相似点</div>
                    <ul className="list-disc pl-4 text-[#52525B] mt-1 space-y-0.5">
                      {scene.similarCaseComparison.similarities.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg bg-[#FAFAFA] border border-[#E5E5E3] p-3">
                    <div className="font-semibold text-[#18181B]">差异点（不可机械套用）</div>
                    <ul className="list-disc pl-4 text-[#52525B] mt-1 space-y-0.5">
                      {scene.similarCaseComparison.differences.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg bg-[#FFFBF9] border border-[#F5D0C5] p-3">
                    <div className="font-semibold text-[#DF5A2B]">建议追加核查项</div>
                    <ul className="list-disc pl-4 text-[#18181B] mt-1 space-y-0.5">
                      {scene.similarCaseComparison.extraChecksToAdd.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="text-[12px] text-[#A1A1AA]">{scene.similarCaseComparison.disclaimer}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
