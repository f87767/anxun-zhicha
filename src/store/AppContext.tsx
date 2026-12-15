import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveScenarioContext,
  AppPlatform,
  BusinessSubjectMode,
  CoalWindowInput,
  ConsultationRecord,
  DraftItem,
  DraftPatchRecord,
  DustCriterionInput,
  EvidenceRef,
  IndustryKey,
  InspectionCase,
  InspectionItem,
  IntakeDraft,
  IntakeEntryMode,
  ItemSeverity,
  ItemVerificationStatus,
  KnowledgeDetailResponse,
  MobileRoute,
  OfflineQueuedDraft,
  PcRoute,
  QueryCategory,
} from '../types';
import { FICTIONAL_ENTERPRISES, INDUSTRIES, INITIAL_INSPECTION_CASES } from '../data/mockData';
import { DEEP_SCENE_WORKBENCHES, ENTERPRISE_MAP_PROFILES } from '../data/enterpriseMapDemoData';
import type {
  CommonCauseDecisionRecord,
  ConditionVersionRecord,
  DemoRoleKey,
  EnterpriseGovernanceProgram,
  GeneratedArtifactRecord,
  MapLayerKey,
  MapNavigationContext,
  MapSubView,
  ProToolKey,
  SavedAnalysisRecord,
} from '../types/proDomain';
import { getKnowledgeDetail } from '../services/knowledgeApi';
import { runSimulatedConsultation } from '../services/mockDomainService';
import { isCaseClosed, validateDraftForSubmission } from '../services/metricsEngine';
import {
  clearPersistedDomainState,
  createBaselineDomainState,
  loadPersistedDomainState,
  savePersistedDomainState,
  type RuntimeSettings,
} from '../services/domainRepository';
import { resolveValidatedCase } from '../services/mapSelectors';
import { executeAgentTask, type AgentTaskRun, type TaskEnvelope } from '../services/agentClient';

export interface LedgerFilterState {
  status: 'all' | 'open' | 'pending_verify' | 'confirmed_active' | 'overdue' | 'closed';
  industry: 'all' | IndustryKey;
  query: string;
}

interface AppContextValue {
  platform: AppPlatform;
  setPlatform: (p: AppPlatform) => void;
  mobileRoute: MobileRoute;
  setMobileRoute: (r: MobileRoute) => void;
  pcRoute: PcRoute;
  setPcRoute: (r: PcRoute) => void;

  /** Business subject mode */
  subjectMode: BusinessSubjectMode;
  setSubjectMode: (m: BusinessSubjectMode) => void;
  offlineMode: boolean;
  setOfflineMode: (v: boolean) => void;

  /** A. Independent Query State (NEVER mutates cases!) */
  queryCategory: QueryCategory;
  setQueryCategory: (c: QueryCategory) => void;
  queryIndustry: IndustryKey;
  setQueryIndustry: (k: IndustryKey) => void;
  queryDate: string;
  setQueryDate: (d: string) => void;
  useEnterpriseArchive: boolean;
  setUseEnterpriseArchive: (v: boolean) => void;
  queryEnterpriseId: string | null;
  setQueryEnterpriseId: (id: string | null) => void;
  consultations: ConsultationRecord[];
  activeConsultationId: string | null;
  setActiveConsultationId: (id: string | null) => void;
  queryLoading: boolean;
  runQuery: (params: {
    category: QueryCategory;
    queryText: string;
    sampleId?: ConsultationRecord['sampleId'];
    customPhotoUrl?: string;
    coalInput?: CoalWindowInput;
    dustInput?: DustCriterionInput;
    genericSupplementNote?: string;
    existingConsultationId?: string;
    overrideIndustry?: IndustryKey;
    overrideEnterpriseId?: string | null;
    overrideDate?: string;
    scenarioContext?: ActiveScenarioContext | null;
  }) => Promise<void>;
  activeScenarioContext: ActiveScenarioContext | null;
  setActiveScenarioContext: (ctx: ActiveScenarioContext | null) => void;
  togglePreCheckItem: (consultationId: string, itemId: string) => void;
  cancelStaleQueryAndClearConclusion: () => void;

  /** Mid-intake query jump (preserves draft without creating duplicate) */
  returnToDraftAfterQuery: boolean;
  jumpFromDraftToQuery: (initialLawQuery?: string) => void;
  returnToActiveDraft: () => void;

  /** B. Intake Draft State (NOT counted in statistics until submitted) */
  activeDraft: IntakeDraft | null;
  setActiveDraft: React.Dispatch<React.SetStateAction<IntakeDraft | null>>;
  savedDrafts: IntakeDraft[];
  restoreSavedDraft: (draftId: string) => void;
  startDirectDraft: (
    mode: IntakeEntryMode,
    presetIndustry?: IndustryKey,
    scenarioCtx?: ActiveScenarioContext | null,
    preserveExistingToShelf?: boolean,
  ) => void;
  convertConsultationToDraft: (
    consultation: ConsultationRecord,
    selectedCandidateIds: string[],
    targetMode?: 'merge_into_active' | 'create_new_preserve_old',
  ) => boolean;
  appendDraftPatch: (params: {
    sourceLabel: string;
    diffSummary: string;
    targetEnterpriseId?: string;
    newItems: DraftItem[];
    newEvidences?: EvidenceRef[];
  }) => { ok: boolean; patchId?: string; error?: string };
  undoDraftPatch: (patchId: string) => void;
  submitActiveDraft: () => InspectionCase | null;
  discardActiveDraft: () => void;

  /** Offline queue (preserves full payload, idempotent dedupe by clientDraftId) */
  offlineQueue: OfflineQueuedDraft[];
  syncOfflineQueuedDraft: (clientDraftId: string) => void;

  /** Formal Inspection Cases & Item-Level Review/Governance */
  cases: InspectionCase[];
  selectedCaseId: string | null;
  setSelectedCaseId: (id: string | null) => void;
  caseLinkError: string | null;
  clearCaseLinkError: () => void;
  openValidatedCase: (caseId: string, expectedEnterpriseId?: string) => boolean;
  ledgerFilters: LedgerFilterState;
  setLedgerFilters: React.Dispatch<React.SetStateAction<LedgerFilterState>>;
  selectedEnterpriseId: string;
  setSelectedEnterpriseId: (id: string) => void;

  /** Item-level operations */
  verifyItemDecision: (params: {
    caseId: string;
    itemId: string;
    actor: string;
    verificationStatus: ItemVerificationStatus;
    severity: ItemSeverity;
    reason: string;
    newBasis?: string;
    duplicateOfItemId?: string;
    ownerName?: string;
    rectificationRequirement?: string;
    dueDate?: string;
  }) => void;
  addSupplementalEvidence: (caseId: string, itemId: string, evidence: EvidenceRef, provesWhat: string) => void;
  markItemMilestone: (
    caseId: string,
    itemId: string,
    milestone: 'notified' | 'signed',
    actor: string,
  ) => void;
  submitItemRectification: (
    caseId: string,
    itemId: string,
    feedback: string,
    actor: string,
    evidence?: EvidenceRef,
  ) => void;
  reviewItemRecheck: (
    caseId: string,
    itemId: string,
    passed: boolean,
    note: string,
    actor: string,
  ) => void;

  /** Knowledge original-text modal & Notice preview modal */
  knowledgeModal: { detail: KnowledgeDetailResponse | null; refreshedNote?: string } | null;
  openKnowledgeCitation: (snapshot: string, ref: string, fallbackQuery?: string) => Promise<void>;
  closeKnowledgeModal: () => void;
  previewNoticeCaseId: string | null;
  setPreviewNoticeCaseId: (id: string | null) => void;

  /** Professional Industry Modules, Role Perspectives, Enterprise Map, Persisted Analyses & Programs */
  demoRole: DemoRoleKey;
  setDemoRole: (r: DemoRoleKey) => void;
  queryViewMode: 'ask' | 'catalog';
  setQueryViewMode: (m: 'ask' | 'catalog') => void;
  workbenchViewMode: 'cases' | 'pro_scene';
  setWorkbenchViewMode: (m: 'cases' | 'pro_scene') => void;
  activeSceneId: string;
  setActiveSceneId: (id: string) => void;
  activeToolKey: ProToolKey;
  setActiveToolKey: (k: ProToolKey) => void;
  ledgerViewMode: 'list' | 'map' | 'programs';
  setLedgerViewMode: (m: 'list' | 'map' | 'programs') => void;

  /** Map navigation context preserved cleanly across drilldown & return */
  mapNavContext: MapNavigationContext;
  updateMapNavContext: (patch: Partial<MapNavigationContext>) => void;
  activeEnterpriseMapId: string;
  setActiveEnterpriseMapId: (id: string) => void;
  mapSubView: MapSubView;
  setMapSubView: (v: MapSubView) => void;
  mapLayer: MapLayerKey;
  setMapLayer: (l: MapLayerKey) => void;

  /** Generic common-cause decisions (persisted with real actor/evidence/history) */
  commonCauseDecisions: Record<string, CommonCauseDecisionRecord>;
  recordCommonCauseDecision: (params: {
    relationKey: string;
    enterpriseId: string;
    state: 'ai_pending' | 'confirmed' | 'rejected';
    actorName: string;
    actorRole: string;
    evidenceSummary: string;
    conclusionNote: string;
  }) => void;
  /** Convenience derived getters for D-02 (backwards-compatible) */
  d02CauseState: 'ai_pending' | 'confirmed' | 'rejected';
  d02DecisionNote: string;

  /** Versioned operating condition changes (marks prior analyses stale for recheck) */
  conditionVersions: Record<string, ConditionVersionRecord>;
  conditionChangedScenes: Record<string, boolean>;
  recordSceneConditionChange: (sceneId: string, changeReason: string, actorName: string) => void;
  restoreSceneBaselineCondition: (sceneId: string, actorName: string) => void;

  /** Persisted professional analysis records & real downloadable artifacts */
  analysisRecords: SavedAnalysisRecord[];
  saveAnalysisRecord: (record: Omit<SavedAnalysisRecord, 'id' | 'savedAt' | 'staleByConditionChange'>) => SavedAnalysisRecord;
  artifacts: GeneratedArtifactRecord[];
  addGeneratedArtifact: (artifact: GeneratedArtifactRecord) => void;
  confirmArtifactHumanCheck: (artifactId: string, actorName: string) => void;

  /** Generic multi-program governance */
  enterprisePrograms: EnterpriseGovernanceProgram[];
  activeProgramId: string | null;
  setActiveProgramId: (id: string | null) => void;
  createGovernanceProgram: (params: {
    enterpriseId: string;
    enterpriseMapId: string;
    enterpriseName: string;
    linkedSceneId?: string;
    sourceRelationKey?: string;
    title: string;
    triggerType: EnterpriseGovernanceProgram['triggerType'];
    triggerBasis: string;
    linkedOriginalItemIds: string[];
    majorHazardIndependentNote?: string;
  }) => EnterpriseGovernanceProgram;
  toggleProgramTaskStatus: (programId: string, taskId: string) => void;
  updateProgramMgmtDecision: (programId: string, decisionText: string, deciderName?: string) => void;

  returnToMapAfterDrilldown: boolean;
  setReturnToMapAfterDrilldown: (v: boolean) => void;
  openSceneWorkbench: (sceneId: string, toolKey?: ProToolKey, fromMap?: boolean) => void;
  openEnterpriseMap: (mapId: string, subView?: MapSubView) => void;
  openGovernanceProgram: (programId?: string) => void;

  /** Package B: Continuous Agent Task Runner, Dual-Perspective Workspace & Runtime Settings */
  runtimeSettings: RuntimeSettings;
  setRuntimeSettings: (next: RuntimeSettings) => void;
  settingsModalOpen: boolean;
  setSettingsModalOpen: (v: boolean) => void;
  storageBanner: { tone: 'warning' | 'info'; message: string } | null;
  dismissStorageBanner: () => void;
  workspacePerspective: 'process' | 'assistant';
  setWorkspacePerspective: (p: 'process' | 'assistant') => void;
  copilotInputText: string;
  setCopilotInputText: (v: string) => void;
  agentDrawerOpen: boolean;
  setAgentDrawerOpen: (v: boolean) => void;
  agentTasks: AgentTaskRun[];
  activeTaskId: string | null;
  setActiveTaskId: (id: string | null) => void;
  startAgentTask: (params: {
    userRequest: string;
    industry?: IndustryKey;
    enterpriseId?: string;
    specialtyName?: string;
    sceneId?: string;
    caseId?: string;
    itemId?: string;
    contextVersion?: string;
    parentTaskId?: string;
    inputRefs?: string[];
  }) => Promise<void>;
  retryAgentTask: (taskId: string) => Promise<void>;
  cancelAgentTask: (taskId: string) => void;

  /** Toast & Complete Clean Reset */
  toast: string | null;
  showToast: (msg: string) => void;
  resetDemoData: () => void;
}

const DEFAULT_FILTERS: LedgerFilterState = {
  status: 'all',
  industry: 'all',
  query: '',
};

const AppContext = createContext<AppContextValue | null>(null);

function nowTimestamp(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `2026-12-12 ${hh}:${mm}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoad = useMemo(() => loadPersistedDomainState(), []);
  const initialRepo = initialLoad.state;

  const [platform, setPlatform] = useState<AppPlatform>('pc');
  const [mobileRoute, setMobileRoute] = useState<MobileRoute>('query');
  const [pcRoute, setPcRoute] = useState<PcRoute>('query');

  const [subjectMode, setSubjectMode] = useState<BusinessSubjectMode>('enterprise_internal');
  const [offlineMode, setOfflineMode] = useState(false);

  // Query state
  const [queryCategory, setQueryCategory] = useState<QueryCategory>('law');
  const [queryIndustry, setQueryIndustry] = useState<IndustryKey>('industrial');
  const [queryDate, setQueryDate] = useState<string>('2026-10-15');
  const [useEnterpriseArchive, setUseEnterpriseArchive] = useState<boolean>(true);
  const [queryEnterpriseId, setQueryEnterpriseId] = useState<string | null>(null);
  const [activeScenarioContext, setActiveScenarioContext] = useState<ActiveScenarioContext | null>(null);
  const [consultations, setConsultations] = useState<ConsultationRecord[]>(initialRepo.consultations);
  const [activeConsultationId, setActiveConsultationId] = useState<string | null>(null);
  const [queryLoading, setQueryLoading] = useState(false);
  const queryReqSeqRef = useRef(0);

  // Mid-intake return flag
  const [returnToDraftAfterQuery, setReturnToDraftAfterQuery] = useState(false);

  // Persisted domain records (v3 unified store)
  const [activeDraft, setActiveDraft] = useState<IntakeDraft | null>(initialRepo.activeDraft);
  const [savedDrafts, setSavedDrafts] = useState<IntakeDraft[]>(initialRepo.savedDrafts || []);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedDraft[]>(initialRepo.offlineQueue);
  const [cases, setCases] = useState<InspectionCase[]>(initialRepo.cases);
  const [analysisRecords, setAnalysisRecords] = useState<SavedAnalysisRecord[]>(initialRepo.analysisRecords);
  const [conditionVersions, setConditionVersions] = useState<Record<string, ConditionVersionRecord>>(
    initialRepo.conditionVersions,
  );
  const [commonCauseDecisions, setCommonCauseDecisions] = useState<
    Record<string, CommonCauseDecisionRecord>
  >(initialRepo.commonCauseDecisions);
  const [enterprisePrograms, setEnterprisePrograms] = useState<EnterpriseGovernanceProgram[]>(
    initialRepo.enterprisePrograms,
  );
  const [artifacts, setArtifacts] = useState<GeneratedArtifactRecord[]>(initialRepo.artifacts);
  const [runtimeSettings, setRuntimeSettings] = useState<RuntimeSettings>(initialRepo.runtimeSettings);

  // Storage health & migration banner (P0-01 FIX)
  const [storageBanner, setStorageBanner] = useState<{
    tone: 'warning' | 'info';
    message: string;
  } | null>(() => {
    if (initialLoad.storageWarning) {
      return { tone: 'warning', message: initialLoad.storageWarning };
    }
    if (initialLoad.migrationSummary) {
      return { tone: 'info', message: initialLoad.migrationSummary };
    }
    return null;
  });
  const dismissStorageBanner = () => setStorageBanner(null);

  // Dual-Perspective Workspace shared UI state (layout switch preserves unsent input & edits!)
  const [workspacePerspective, setWorkspacePerspective] = useState<'process' | 'assistant'>('process');
  const [copilotInputText, setCopilotInputText] = useState<string>('');

  // UI Selection & Navigation State (strictly separated from persisted domain records)
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(
    initialRepo.cases[0]?.id || INITIAL_INSPECTION_CASES[0].id,
  );
  const [caseLinkError, setCaseLinkError] = useState<string | null>(null);
  const [ledgerFilters, setLedgerFilters] = useState<LedgerFilterState>(DEFAULT_FILTERS);
  const [selectedEnterpriseId, setSelectedEnterpriseId] = useState<string>(FICTIONAL_ENTERPRISES[0].id);

  // Modals & Toast
  const [knowledgeModal, setKnowledgeModal] = useState<{
    detail: KnowledgeDetailResponse | null;
    refreshedNote?: string;
  } | null>(null);
  const [previewNoticeCaseId, setPreviewNoticeCaseId] = useState<string | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Professional Workbench & Map Navigation State (default workbench to 'cases' so real items open directly!)
  const [demoRole, setDemoRole] = useState<DemoRoleKey>('safety_officer');
  const [queryViewMode, setQueryViewMode] = useState<'ask' | 'catalog'>('ask');
  const [workbenchViewMode, setWorkbenchViewMode] = useState<'cases' | 'pro_scene'>('cases');
  const [activeSceneId, setActiveSceneId] = useState<string>('scene-huasheng-dust');
  const [activeToolKey, setActiveToolKey] = useState<ProToolKey>('bowtie');
  const [ledgerViewMode, setLedgerViewMode] = useState<'list' | 'map' | 'programs'>('list');
  const [activeProgramId, setActiveProgramId] = useState<string | null>(
    initialRepo.enterprisePrograms[0]?.id || null,
  );
  const [mapNavContext, setMapNavContext] = useState<MapNavigationContext>({
    activeEnterpriseMapId: 'map-huasheng',
    mapSubView: 'spatial',
    mapLayer: 'confirmed_hazards',
    selectedStage: '主体结构阶段',
    selectedZoneId: 'zn-hs-2',
    selectedTopoNodeId: 'tn-d02',
    selectedMatrixCellKey: null,
  });
  const [returnToMapAfterDrilldown, setReturnToMapAfterDrilldown] = useState<boolean>(false);

  // Package B: Continuous Agent Task State
  const [agentDrawerOpen, setAgentDrawerOpen] = useState<boolean>(false);
  const [agentTasks, setAgentTasks] = useState<AgentTaskRun[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const agentAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const sessionIdRef = useRef<string>(`SES-${Date.now()}`);

  // Persist unified v3 domain state cleanly; surface visible warning if write fails (P0-01 FIX!)
  useEffect(() => {
    const res = savePersistedDomainState({
      version: 3,
      cases,
      consultations,
      activeDraft,
      savedDrafts,
      offlineQueue,
      analysisRecords,
      conditionVersions,
      commonCauseDecisions,
      enterprisePrograms,
      artifacts,
      runtimeSettings,
    });
    if (!res.ok) {
      setStorageBanner({
        tone: 'warning',
        message: `本地保存失败（未落盘）：${res.error || '浏览器存储不可写'}。请检查空间或及时导出记录。`,
      });
    }
  }, [
    cases,
    consultations,
    activeDraft,
    savedDrafts,
    offlineQueue,
    analysisRecords,
    conditionVersions,
    commonCauseDecisions,
    enterprisePrograms,
    artifacts,
    runtimeSettings,
  ]);

  const updateMapNavContext = (patch: Partial<MapNavigationContext>) => {
    setMapNavContext((prev) => {
      const next = { ...prev, ...patch };
      if (patch.activeEnterpriseMapId && patch.activeEnterpriseMapId !== prev.activeEnterpriseMapId) {
        const targetProfile = ENTERPRISE_MAP_PROFILES.find((p) => p.id === patch.activeEnterpriseMapId);
        if (targetProfile) {
          next.selectedStage = patch.selectedStage || targetProfile.defaultStage || '主体结构阶段';
          next.selectedZoneId = patch.selectedZoneId || targetProfile.spatialZones[0]?.id || '';
          next.selectedTopoNodeId = patch.selectedTopoNodeId || targetProfile.topologyNodes[0]?.id || '';
          next.selectedMatrixCellKey = null;
        }
      }
      return next;
    });
  };

  const activeEnterpriseMapId = mapNavContext.activeEnterpriseMapId;
  const setActiveEnterpriseMapId = (id: string) => updateMapNavContext({ activeEnterpriseMapId: id });
  const mapSubView = mapNavContext.mapSubView;
  const setMapSubView = (v: MapSubView) => updateMapNavContext({ mapSubView: v });
  const mapLayer = mapNavContext.mapLayer;
  const setMapLayer = (l: MapLayerKey) => updateMapNavContext({ mapLayer: l });

  const d02Record = commonCauseDecisions['rel-huasheng-d02'];
  const d02CauseState = d02Record?.state || 'ai_pending';
  const d02DecisionNote =
    d02Record?.conclusionNote ||
    'AI 建议待核：根据档案风管连接关系与压差偏高日志提出共因假设，待设备与安全工程师录入实测证据后定论。';

  const conditionChangedScenes = useMemo(() => {
    const out: Record<string, boolean> = {};
    for (const [k, rec] of Object.entries(conditionVersions)) {
      out[k] = rec.isChangedFromBaseline;
    }
    return out;
  }, [conditionVersions]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  /** Guard against stale async responses whenever context changes */
  const cancelStaleQueryAndClearConclusion = () => {
    queryReqSeqRef.current += 1;
    setQueryLoading(false);
    setActiveConsultationId(null);
  };

  const runQuery: AppContextValue['runQuery'] = async (params) => {
    const seq = ++queryReqSeqRef.current;
    setQueryLoading(true);
    const ctx = params.scenarioContext !== undefined ? params.scenarioContext : activeScenarioContext;
    try {
      const result = await runSimulatedConsultation({
        category: params.category,
        industry: params.overrideIndustry ?? queryIndustry,
        subSectorLabel: ctx?.subSectorLabel,
        specialtyName: ctx?.specialtyName,
        constructionStage: ctx?.constructionStage,
        queryText: params.queryText,
        queryDate: params.overrideDate ?? queryDate,
        useEnterpriseArchive,
        enterpriseId:
          params.overrideEnterpriseId !== undefined ? params.overrideEnterpriseId : queryEnterpriseId,
        sampleId: params.sampleId,
        customPhotoUrl: params.customPhotoUrl,
        coalInput: params.coalInput,
        dustInput: params.dustInput,
        genericSupplementNote: params.genericSupplementNote,
        existingConsultationId: params.existingConsultationId,
        knowledgeConfig: {
          mode: runtimeSettings.mode,
          apiBase: runtimeSettings.knowledgeApiBase,
        },
      });

      // Discard stale response if user switched enterprise / industry / date / started newer query
      if (seq !== queryReqSeqRef.current) return;

      setConsultations((prev) => {
        if (params.existingConsultationId) {
          const exists = prev.some((c) => c.id === params.existingConsultationId);
          if (exists) {
            return prev.map((c) => (c.id === params.existingConsultationId ? result : c));
          }
        }
        return [result, ...prev.slice(0, 19)];
      });
      setActiveConsultationId(result.id);
      setQueryLoading(false);
    } catch {
      if (seq !== queryReqSeqRef.current) return;
      setQueryLoading(false);
      showToast('查询请求未完成，请重试');
    }
  };

  const togglePreCheckItem = (consultationId: string, itemId: string) => {
    setConsultations((prev) =>
      prev.map((c) =>
        c.id === consultationId
          ? {
              ...c,
              preCheckList: c.preCheckList.map((it) =>
                it.id === itemId ? { ...it, checked: !it.checked } : it,
              ),
            }
          : c,
      ),
    );
  };

  const jumpFromDraftToQuery = (initialLawQuery?: string) => {
    setReturnToDraftAfterQuery(true);
    setQueryCategory('law');
    if (platform === 'mobile') setMobileRoute('query');
    else setPcRoute('query');
    if (initialLawQuery) {
      void runQuery({ category: 'law', queryText: initialLawQuery });
    }
  };

  const returnToActiveDraft = () => {
    setReturnToDraftAfterQuery(false);
    if (platform === 'mobile') setMobileRoute('intake');
    else setPcRoute('intake');
  };

  /** Helper (P0-04 FIX): Resolve enterprise strictly without falling back to FICTIONAL_ENTERPRISES[0]! */
  const resolveExplicitOrUniqueEnterprise = (
    explicitId: string | null | undefined,
    industry: IndustryKey,
  ) => {
    if (explicitId) {
      return FICTIONAL_ENTERPRISES.find((e) => e.id === explicitId) || null;
    }
    const matching = FICTIONAL_ENTERPRISES.filter((e) => e.industry === industry);
    // Only prefill when unambiguously unique; if 0 or multiple enterprises match, let user choose explicitly!
    return matching.length === 1 ? matching[0] : null;
  };

  /** Restore a secondary saved draft from shelf without losing the current activeDraft */
  const restoreSavedDraft = (draftId: string) => {
    const target = savedDrafts.find((d) => d.id === draftId);
    if (!target) return;
    setSavedDrafts((prev) => {
      const rest = prev.filter((d) => d.id !== draftId);
      return activeDraft ? [activeDraft, ...rest] : rest;
    });
    setActiveDraft(target);
    showToast(`已切换回保留草稿 ${target.id}`);
  };

  /** Start a fresh direct intake draft (P0-04: no fallback to Huasheng; P0-03: preserves existing draft to shelf if requested!) */
  const startDirectDraft = (
    mode: IntakeEntryMode,
    presetIndustry?: IndustryKey,
    scenarioCtx?: ActiveScenarioContext | null,
    preserveExistingToShelf = true,
  ) => {
    const ind = scenarioCtx?.domainId || presetIndustry || queryIndustry;
    const ent = resolveExplicitOrUniqueEnterprise(scenarioCtx?.enterpriseId, ind);
    const now = nowTimestamp();
    const draftId = `DFT-${String(Date.now()).slice(-6)}`;

    if (preserveExistingToShelf && activeDraft) {
      setSavedDrafts((prev) => [
        activeDraft,
        ...prev.filter((d) => d.id !== activeDraft.id),
      ]);
    }

    const defaultItem: DraftItem = {
      tempId: `tmp-${Date.now()}`,
      title: scenarioCtx?.scenarioTitle ? `${scenarioCtx.scenarioTitle}（待补充现场描述）` : '',
      description: '',
      entryMode: mode,
      adopted: true,
      initialVerificationStatus: mode === 'confirmed' ? 'confirmed' : 'pending_verification',
      proposedSeverity: mode === 'confirmed' ? 'general' : 'undetermined',
      verifiedFacts: [],
      inferredHints: [],
      missingConditions: mode === 'confirmed' ? [] : ['待现场核实补充证据'],
      lawRef: null,
      manualBasisText: '',
      confirmerName: mode === 'confirmed' ? '陈志明（巡查员）' : '',
      findingSource:
        mode === 'confirmed'
          ? '已查明隐患直接登记'
          : mode === 'suspected'
            ? scenarioCtx?.specialtyName
              ? `按专业场景登记（${scenarioCtx.specialtyName}）`
              : '疑似问题现场登记'
            : '辅助排查录入',
      ownerName: ent?.contact || '',
      rectificationRequirement: '',
      dueDate: '2026-12-16',
      recheckMode: ind === 'coal' || ind === 'chemical' ? 'record_audit' : 'photo_field',
      evidenceLinks: [],
    };

    // P0-04 FIX: Keep specialtyName and physical areaOrUnit strictly separated!
    const defaultArea =
      ind === 'construction' && scenarioCtx?.constructionStage
        ? `${scenarioCtx.constructionStage}施工区域（待明确楼栋/区段）`
        : '';

    setActiveDraft({
      id: draftId,
      clientDraftId: `CID-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      dataOrigin: runtimeSettings.mode,
      createdAt: now,
      updatedAt: now,
      entryMode: mode,
      subjectMode,
      industry: ind,
      subSectorLabel: scenarioCtx?.subSectorLabel,
      specialtyName: scenarioCtx?.specialtyName,
      constructionStage: scenarioCtx?.constructionStage,
      enterpriseId: ent?.id || '',
      enterpriseName: ent?.name || '',
      areaOrUnit: defaultArea,
      locationNote: ent?.address || '',
      inspectorName: '陈志明（巡查员）',
      responsibleContact: ent?.contact || '',
      generateNotice: false,
      evidencePool: [],
      items: [defaultItem],
      patchHistory: [],
    });
    setReturnToDraftAfterQuery(false);
    if (platform === 'mobile') setMobileRoute('intake');
    else setPcRoute('intake');
  };

  /** P0-03 FIX: Appends items/evidences into activeDraft with same-enterprise check & undoable patch tracking! */
  const appendDraftPatch: AppContextValue['appendDraftPatch'] = ({
    sourceLabel,
    diffSummary,
    targetEnterpriseId,
    newItems,
    newEvidences = [],
  }) => {
    if (!activeDraft) {
      return { ok: false, error: '当前没有正在编辑的草稿单，请先创建或选择草稿。' };
    }
    // Cross-enterprise merge guard!
    if (
      targetEnterpriseId &&
      activeDraft.enterpriseId &&
      targetEnterpriseId !== activeDraft.enterpriseId
    ) {
      const msg = '当前草稿归属另一家企业，不同企业禁止合并补录，请使用「另存新单」。';
      showToast(msg);
      return { ok: false, error: msg };
    }

    const patchId = `PAT-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const now = nowTimestamp();
    const taggedItems: DraftItem[] = newItems.map((it) => ({
      ...it,
      patchId,
      patchSourceLabel: sourceLabel,
      manuallyEditedAfterPatch: false,
    }));

    const existingEvIds = new Set(activeDraft.evidencePool.map((e) => e.id));
    const freshEvidences = newEvidences.filter((e) => !existingEvIds.has(e.id));

    const patchRec: DraftPatchRecord = {
      id: patchId,
      createdAt: now,
      sourceLabel,
      diffSummary,
      addedItemTempIds: taggedItems.map((i) => i.tempId),
      addedEvidenceIds: freshEvidences.map((e) => e.id),
      undone: false,
    };

    setActiveDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        updatedAt: now,
        evidencePool: [...prev.evidencePool, ...freshEvidences],
        items: [...prev.items, ...taggedItems],
        patchHistory: [patchRec, ...(prev.patchHistory || [])],
      };
    });
    showToast(`已补入当前草稿 ${activeDraft.id}（原分项与照片完整保留，可随时撤销）`);
    return { ok: true, patchId };
  };

  /** P0-03 FIX: Undo ONLY unedited items/evidence added by a specific patch — NEVER undoes subsequent manual edits! */
  const undoDraftPatch = (patchId: string) => {
    if (!activeDraft) return;
    const patch = (activeDraft.patchHistory || []).find((p) => p.id === patchId);
    if (!patch || patch.undone) return;

    let skippedManualEditCount = 0;
    setActiveDraft((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.filter((it) => {
        if (!patch.addedItemTempIds.includes(it.tempId)) return true;
        if (it.manuallyEditedAfterPatch) {
          skippedManualEditCount += 1;
          return true; // Preserve manually edited item!
        }
        return false;
      });
      const stillReferencedEvIds = new Set(
        nextItems.flatMap((i) => i.evidenceLinks.map((l) => l.evidenceId)),
      );
      const nextEvidencePool = prev.evidencePool.filter(
        (ev) => !patch.addedEvidenceIds.includes(ev.id) || stillReferencedEvIds.has(ev.id),
      );
      return {
        ...prev,
        updatedAt: nowTimestamp(),
        items: nextItems,
        evidencePool: nextEvidencePool,
        patchHistory: (prev.patchHistory || []).map((p) =>
          p.id === patchId ? { ...p, undone: true } : p,
        ),
      };
    });

    if (skippedManualEditCount > 0) {
      showToast(`已撤销助手回填（已保留你后续人工编辑过的 ${skippedManualEditCount} 条记录）`);
    } else {
      showToast('已撤销本次助手回填，原分项与原照片不受影响');
    }
  };

  /** Explicit user-triggered conversion from Query -> Intake Draft (P0-03 & P0-04 FIX!) */
  const convertConsultationToDraft = (
    consultation: ConsultationRecord,
    selectedCandidateIds: string[],
    targetMode: 'merge_into_active' | 'create_new_preserve_old' = 'create_new_preserve_old',
  ): boolean => {
    const selectedCands = consultation.candidateFindings.filter((c) =>
      selectedCandidateIds.includes(c.id),
    );
    const ent = resolveExplicitOrUniqueEnterprise(consultation.enterpriseId, consultation.industry);
    const now = nowTimestamp();
    const draftId = `DFT-${String(Date.now()).slice(-6)}`;

    // Build draft items strictly separating verified_fact/visible_fact from user_hypothesis/user_prompt!
    const draftItems: DraftItem[] =
      selectedCands.length > 0
        ? selectedCands.map((cand, idx) => ({
            tempId: `tmp-${cand.id}-${Date.now()}-${idx}`,
            title: cand.title,
            description: `${consultation.queryText} — ${cand.visibleFacts.join('；')}`,
            entryMode: 'assisted',
            adopted: true,
            initialVerificationStatus: 'pending_verification',
            proposedSeverity: 'undetermined',
            verifiedFacts: [...cand.visibleFacts],
            inferredHints:
              cand.proposedLevel !== 'undetermined'
                ? [`系统辅助提示（未确认）：建议重点核查是否属「${cand.proposedLevel === 'major' ? '重大事故隐患' : '一般隐患'}」`]
                : ['系统辅助提示（未确认）：当前证据不足，暂不推断隐患级别'],
            missingConditions: [...cand.missingConditions],
            lawRef: cand.boundRef
              ? {
                  snapshot: cand.boundRef.snapshot,
                  ref: cand.boundRef.ref,
                  code: cand.boundRef.code,
                  title: cand.boundRef.title,
                  versionLabel: cand.boundRef.versionLabel,
                }
              : null,
            manualBasisText: '',
            confirmerName: '',
            findingSource: `由咨询 ${consultation.id} 显式转入（待核实）`,
            ownerName: ent?.contact || activeDraft?.responsibleContact || '',
            rectificationRequirement: cand.rectificationHint,
            dueDate: '2026-12-16',
            recheckMode: cand.recheckMode,
            evidenceLinks: cand.evidenceId
              ? [{ evidenceId: cand.evidenceId, provesWhat: cand.provesWhat || '引用咨询阶段原始证据' }]
              : [],
          }))
        : [
            {
              tempId: `tmp-manual-${Date.now()}`,
              title: consultation.queryText.slice(0, 36),
              description: consultation.queryText,
              entryMode: 'suspected',
              adopted: true,
              initialVerificationStatus: 'pending_verification',
              proposedSeverity: 'undetermined',
              // P0-03 FIX: ONLY real verified_fact / visible_fact enter verifiedFacts (NEVER user_hypothesis / user_prompt!)
              verifiedFacts: consultation.knownFacts
                .filter((f) => f.kind === 'verified_fact' || f.kind === 'visible_fact')
                .map((f) => f.text),
              inferredHints: consultation.knownFacts
                .filter((f) => f.kind === 'system_inference' || f.kind === 'user_hypothesis')
                .map((f) => f.text),
              missingConditions: [...consultation.missingConditions],
              lawRef: consultation.citations[0]
                ? {
                    snapshot: consultation.citations[0].snapshot,
                    ref: consultation.citations[0].ref,
                    code: consultation.citations[0].code,
                    title: consultation.citations[0].title,
                    versionLabel: consultation.citations[0].versionLabel,
                  }
                : null,
              manualBasisText: '',
              confirmerName: '',
              findingSource: `由咨询 ${consultation.id} 显式转入`,
              ownerName: ent?.contact || activeDraft?.responsibleContact || '',
              rectificationRequirement: consultation.rectificationAndRecheckAdvice[0] || '',
              dueDate: '2026-12-16',
              recheckMode: consultation.industry === 'coal' || consultation.industry === 'chemical' ? 'record_audit' : 'photo_field',
              evidenceLinks: consultation.evidenceRefs[0]
                ? [
                    {
                      evidenceId: consultation.evidenceRefs[0].id,
                      provesWhat: '引用咨询阶段上传/选定证据，具体证明范围待人工补充',
                    },
                  ]
                : [],
            },
          ];

    // P0-03: Merge into existing activeDraft when requested and same enterprise!
    if (targetMode === 'merge_into_active' && activeDraft) {
      const mergeRes = appendDraftPatch({
        sourceLabel: `咨询 ${consultation.id} 补入`,
        diffSummary: `新增 ${draftItems.length} 条待核线索${
          consultation.evidenceRefs.length > 0 ? `及 ${consultation.evidenceRefs.length} 份证据` : ''
        }`,
        targetEnterpriseId: ent?.id || consultation.enterpriseId || undefined,
        newItems: draftItems,
        newEvidences: consultation.evidenceRefs,
      });
      if (!mergeRes.ok) return false;
      setReturnToDraftAfterQuery(false);
      if (platform === 'mobile') setMobileRoute('intake');
      else setPcRoute('intake');
      return true;
    }

    // Create new draft while preserving previous activeDraft onto savedDrafts shelf (NEVER destroy existing draft!)
    if (activeDraft) {
      setSavedDrafts((prev) => [
        activeDraft,
        ...prev.filter((d) => d.id !== activeDraft.id),
      ]);
    }

    // P0-04 FIX: Never hardcode '2号机加工车间' for chemical/power/etc.; preserve specialtyName separately!
    const areaDefault =
      consultation.industry === 'coal' && consultation.sampleId === 'sample_coal_window'
        ? '2026年8—10月产量核查窗口'
        : consultation.sampleId === 'sample_exit_photo'
          ? '2号机加工车间 · 东侧安全出口'
          : '';

    setActiveDraft({
      id: draftId,
      clientDraftId: `CID-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      dataOrigin: consultation.dataOrigin || runtimeSettings.mode,
      createdAt: now,
      updatedAt: now,
      entryMode: selectedCands.length > 0 ? 'assisted' : 'suspected',
      subjectMode,
      industry: consultation.industry,
      subSectorLabel: consultation.subSectorLabel || activeScenarioContext?.subSectorLabel,
      specialtyName: consultation.specialtyName || activeScenarioContext?.specialtyName,
      constructionStage: consultation.constructionStage || activeScenarioContext?.constructionStage,
      enterpriseId: ent?.id || '',
      enterpriseName: ent?.name || '',
      areaOrUnit: areaDefault,
      locationNote: ent?.address || '',
      inspectorName: '陈志明（巡查员）',
      responsibleContact: ent?.contact || '',
      generateNotice: false,
      sourceConsultationId: consultation.id,
      originalQueryText: consultation.queryText,
      evidencePool: [...consultation.evidenceRefs],
      items: draftItems,
      patchHistory: [],
    });
    setReturnToDraftAfterQuery(false);
    if (platform === 'mobile') setMobileRoute('intake');
    else setPcRoute('intake');
    showToast(
      activeDraft
        ? `已另存新草稿 ${draftId}（原草稿 ${activeDraft.id} 已保留在暂存栏）`
        : `已由咨询 ${consultation.id} 创建草稿 ${draftId}`,
    );
    return true;
  };

  /** Internal helper to commit a validated IntakeDraft into a formal InspectionCase (with idempotency check) */
  const commitDraftToCase = (draft: IntakeDraft): InspectionCase => {
    // Idempotency guard: never create duplicate case for same clientDraftId
    const existing = cases.find((c) => c.sourceClientDraftId === draft.clientDraftId);
    if (existing) {
      return existing;
    }

    const adoptedItems = draft.items.filter((it) => it.adopted || it.excludedReason || it.linkedExistingItemId);
    const seqNum = String(cases.length + 1).padStart(3, '0');
    const caseId = `CHK-20261212-${seqNum}`;
    const indMeta = INDUSTRIES.find((i) => i.key === draft.industry) || INDUSTRIES[0];
    const ent = FICTIONAL_ENTERPRISES.find((e) => e.id === draft.enterpriseId);
    const now = nowTimestamp();

    const routingTarget =
      draft.subjectMode === 'enterprise_internal'
        ? ent?.internalUnit || indMeta.defaultInternalUnit
        : ent?.regulatoryDeptDemo || indMeta.defaultRegulatoryDemo;

    const formalItems: InspectionItem[] = adoptedItems.map((dItem, idx) => {
      const itemId = `ITM-20261212-${seqNum}-${idx + 1}`;
      let verificationStatus: ItemVerificationStatus = dItem.initialVerificationStatus;
      let exclusionOrDuplicateReason: string | undefined;
      if (!dItem.adopted && dItem.linkedExistingItemId) {
        verificationStatus = 'duplicate';
        exclusionOrDuplicateReason = `已归并至已有事项 ${dItem.linkedExistingItemId}`;
      } else if (!dItem.adopted) {
        verificationStatus = 'excluded';
        exclusionOrDuplicateReason = dItem.excludedReason || '录入时人工排除';
      }

      const isConfirmed = verificationStatus === 'confirmed';
      // Guard: non-confirmed items keep severity = undetermined unless explicitly confirmed!
      const severity: ItemSeverity = isConfirmed
        ? dItem.proposedSeverity === 'undetermined'
          ? 'general'
          : dItem.proposedSeverity
        : 'undetermined';

      return {
        id: itemId,
        caseId,
        seq: idx + 1,
        title: dItem.title.trim() || `未命名检查分项 #${idx + 1}`,
        description: dItem.description.trim() || '现场检查记录',
        findingSource: dItem.findingSource,
        confirmerName: isConfirmed ? dItem.confirmerName || draft.inspectorName : undefined,
        verificationStatus,
        severity,
        exclusionOrDuplicateReason,
        duplicateOfItemId: dItem.linkedExistingItemId,
        verifiedFacts: dItem.verifiedFacts,
        inferredHints: dItem.inferredHints,
        missingConditions: isConfirmed ? [] : dItem.missingConditions,
        lawRef: dItem.lawRef,
        manualBasisText: dItem.manualBasisText || undefined,
        evidenceLinks: dItem.evidenceLinks,
        governanceStatus: isConfirmed ? 'rectifying' : 'not_applicable',
        ownerName: dItem.ownerName || draft.responsibleContact,
        rectificationRequirement: dItem.rectificationRequirement || '待明确具体整改要求',
        dueDate: dItem.dueDate || '2026-12-16',
        notifiedAt: isConfirmed ? now : undefined,
        recheckMode: dItem.recheckMode,
        zoneId: dItem.zoneId || draft.zoneId,
        specialtyName: draft.specialtyName,
        judgmentHistory: [],
        dispositionLog: [
          {
            id: `log-${itemId}-0`,
            time: now,
            actor: draft.inspectorName,
            action: isConfirmed
              ? `直接登记确认成立（${severity === 'major' ? '重大事故隐患' : '一般隐患'}）`
              : verificationStatus === 'excluded'
                ? '录入时排除线索'
                : verificationStatus === 'duplicate'
                  ? '录入时归并重复事项'
                  : '登记待核查',
            detail:
              exclusionOrDuplicateReason ||
              (isConfirmed
                ? `确认人：${dItem.confirmerName || draft.inspectorName}；依据：${dItem.lawRef?.title || dItem.manualBasisText || '人工记录依据'}`
                : '进入核查工作台核实事实与证据后再决定成立或排除'),
          },
        ],
      };
    });

    const newCase: InspectionCase = {
      id: caseId,
      dataOrigin: draft.dataOrigin || runtimeSettings.mode,
      sourceClientDraftId: draft.clientDraftId,
      sourceConsultationId: draft.sourceConsultationId,
      entryMode: draft.entryMode,
      subjectMode: draft.subjectMode,
      industry: draft.industry,
      industryLabel: indMeta.label,
      subSectorLabel: draft.subSectorLabel,
      specialtyName: draft.specialtyName,
      constructionStage: draft.constructionStage,
      enterpriseId: draft.enterpriseId,
      enterpriseName: draft.enterpriseName,
      areaOrUnit: draft.areaOrUnit || '待明确区域',
      zoneId: draft.zoneId,
      locationNote: draft.locationNote,
      inspectorName: draft.inspectorName,
      responsibleContact: draft.responsibleContact,
      createdAt: now,
      generateNotice: draft.generateNotice,
      noticeGeneratedAt: draft.generateNotice ? now : undefined,
      routingTarget,
      evidencePool: draft.evidencePool,
      items: formalItems,
    };

    setCases((prev) => [newCase, ...prev]);
    setSelectedCaseId(caseId);
    return newCase;
  };

  /** P1-06 FIX: Shared validation prevents 0-item empty submissions & switches workbench directly to the new case! */
  const submitActiveDraft = (): InspectionCase | null => {
    if (!activeDraft) return null;
    const check = validateDraftForSubmission(activeDraft);
    if (!check.ok) {
      showToast(check.error || '请完善草稿必填信息后再提交');
      return null;
    }

    const sanitizedDraft: IntakeDraft = {
      ...activeDraft,
      items: check.submittableItems,
    };

    if (offlineMode) {
      const alreadyQueued = offlineQueue.some(
        (q) => q.clientDraftId === sanitizedDraft.clientDraftId,
      );
      if (!alreadyQueued) {
        setOfflineQueue((prev) => [
          {
            clientDraftId: sanitizedDraft.clientDraftId,
            queuedAt: nowTimestamp(),
            draft: sanitizedDraft,
          },
          ...prev,
        ]);
      }
      setActiveDraft(null);
      setReturnToDraftAfterQuery(false);
      showToast('当前离线，已校验并暂存至本地待同步队列');
      if (platform === 'mobile') setMobileRoute('profile');
      return null;
    }

    const created = commitDraftToCase(sanitizedDraft);
    setActiveDraft(null);
    setReturnToDraftAfterQuery(false);
    // P1-06 FIX: ALWAYS clear stale error & land directly on the newly submitted case (never stay on an old pro scene!)
    setCaseLinkError(null);
    setReturnToMapAfterDrilldown(false);
    setSelectedCaseId(created.id);
    setWorkbenchViewMode('cases');
    showToast(`已提交检查单 ${created.id}（共 ${created.items.length} 项）`);
    if (platform === 'mobile') setMobileRoute('case_detail');
    else setPcRoute('workbench');
    return created;
  };

  const discardActiveDraft = () => {
    setActiveDraft(null);
    setReturnToDraftAfterQuery(false);
    showToast('已放弃草稿（未创建检查单）');
  };

  /** P1-06 FIX: Offline sync runs the EXACT same draft validation as online submission! */
  const syncOfflineQueuedDraft = (clientDraftId: string) => {
    const entry = offlineQueue.find((q) => q.clientDraftId === clientDraftId);
    if (!entry) return;
    if (entry.syncedCaseId || cases.some((c) => c.sourceClientDraftId === clientDraftId)) {
      showToast('该离线记录已完成同步，无需重复提交');
      return;
    }
    const check = validateDraftForSubmission(entry.draft);
    if (!check.ok) {
      showToast(`离线记录校验未通过：${check.error}`);
      return;
    }
    const created = commitDraftToCase({ ...entry.draft, items: check.submittableItems });
    setOfflineQueue((prev) =>
      prev.map((q) =>
        q.clientDraftId === clientDraftId ? { ...q, syncedCaseId: created.id } : q,
      ),
    );
    setCaseLinkError(null);
    setSelectedCaseId(created.id);
    setWorkbenchViewMode('cases');
    showToast(`离线记录已同步，生成检查单 ${created.id}`);
  };

  /** Independent per-item verification & severity override (PC or Mobile) */
  const verifyItemDecision: AppContextValue['verifyItemDecision'] = ({
    caseId,
    itemId,
    actor,
    verificationStatus,
    severity,
    reason,
    newBasis,
    duplicateOfItemId,
    ownerName,
    rectificationRequirement,
    dueDate,
  }) => {
    const now = nowTimestamp();
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          items: c.items.map((it) => {
            if (it.id !== itemId) return it;

            // Rule: evidence insufficient -> NEVER default to general hazard
            const finalSeverity: ItemSeverity =
              verificationStatus === 'confirmed'
                ? severity === 'undetermined'
                  ? 'general'
                  : severity
                : 'undetermined';

            const changed =
              it.severity !== finalSeverity || it.verificationStatus !== verificationStatus;

            const nextGovernance =
              verificationStatus === 'confirmed'
                ? it.governanceStatus === 'not_applicable'
                  ? 'rectifying'
                  : it.governanceStatus
                : 'not_applicable';

            const updated: InspectionItem = {
              ...it,
              verificationStatus,
              severity: finalSeverity,
              confirmerName: verificationStatus === 'confirmed' ? actor : it.confirmerName,
              exclusionOrDuplicateReason:
                verificationStatus === 'excluded' || verificationStatus === 'duplicate'
                  ? reason
                  : undefined,
              duplicateOfItemId:
                verificationStatus === 'duplicate' ? duplicateOfItemId : undefined,
              manualBasisText: newBasis?.trim() ? newBasis.trim() : it.manualBasisText,
              ownerName: ownerName || it.ownerName,
              rectificationRequirement: rectificationRequirement || it.rectificationRequirement,
              dueDate: dueDate || it.dueDate,
              governanceStatus: nextGovernance,
              notifiedAt:
                verificationStatus === 'confirmed' && !it.notifiedAt ? now : it.notifiedAt,
              missingConditions:
                verificationStatus === 'confirmed' || verificationStatus === 'excluded'
                  ? []
                  : verificationStatus === 'needs_evidence' && reason
                    ? Array.from(new Set([...it.missingConditions, reason]))
                    : it.missingConditions,
              judgmentHistory: changed
                ? [
                    ...it.judgmentHistory,
                    {
                      id: `jdg-${Date.now()}`,
                      changedAt: now,
                      actor,
                      fromSeverity: it.severity,
                      toSeverity: finalSeverity,
                      fromVerification: it.verificationStatus,
                      toVerification: verificationStatus,
                      reason: reason || '专业复核更新结论',
                      newBasis: newBasis || it.lawRef?.title || it.manualBasisText || '维持原依据',
                    },
                  ]
                : it.judgmentHistory,
              dispositionLog: [
                ...it.dispositionLog,
                {
                  id: `log-${Date.now()}`,
                  time: now,
                  actor,
                  action:
                    verificationStatus === 'confirmed'
                      ? `核查成立（${finalSeverity === 'major' ? '重大事故隐患' : '一般隐患'}）`
                      : verificationStatus === 'excluded'
                        ? '排除线索'
                        : verificationStatus === 'duplicate'
                          ? '标记重复'
                          : '要求补证',
                  detail: `${reason}${newBasis ? `；依据：${newBasis}` : ''}`,
                },
              ],
            };
            return updated;
          }),
        };
      }),
    );
    showToast(`分项 ${itemId} 核查结论已更新`);
  };

  const addSupplementalEvidence = (
    caseId: string,
    itemId: string,
    evidence: EvidenceRef,
    provesWhat: string,
  ) => {
    const now = nowTimestamp();
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          evidencePool: [...c.evidencePool, evidence],
          items: c.items.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  evidenceLinks: [...it.evidenceLinks, { evidenceId: evidence.id, provesWhat }],
                  verifiedFacts: [...it.verifiedFacts, `补证材料（${evidence.label}）：${provesWhat}`],
                  dispositionLog: [
                    ...it.dispositionLog,
                    {
                      id: `log-ev-${Date.now()}`,
                      time: now,
                      actor: '现场巡查员',
                      action: '补充证据材料',
                      detail: `${evidence.label} — ${provesWhat}`,
                    },
                  ],
                }
              : it,
          ),
        };
      }),
    );
    showToast(`已为分项 ${itemId} 补充证据材料`);
  };

  const markItemMilestone = (
    caseId: string,
    itemId: string,
    milestone: 'notified' | 'signed',
    actor: string,
  ) => {
    const now = nowTimestamp();
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          items: c.items.map((it) => {
            if (it.id !== itemId || it.verificationStatus !== 'confirmed') return it;
            return {
              ...it,
              notifiedAt: milestone === 'notified' ? now : it.notifiedAt || now,
              signedAt: milestone === 'signed' ? now : it.signedAt,
              // CRITICAL: signing NEVER auto-completes rectification!
              dispositionLog: [
                ...it.dispositionLog,
                {
                  id: `log-ms-${Date.now()}`,
                  time: now,
                  actor,
                  action: milestone === 'notified' ? '记录已通知整改' : '记录已签收通知',
                  detail:
                    milestone === 'signed'
                      ? '责任方已签收整改通知'
                      : '已发出整改通知',
                },
              ],
            };
          }),
        };
      }),
    );
    showToast(milestone === 'signed' ? '已记录签收' : '已记录通知');
  };

  const submitItemRectification = (
    caseId: string,
    itemId: string,
    feedback: string,
    actor: string,
    evidence?: EvidenceRef,
  ) => {
    const now = nowTimestamp();
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          evidencePool: evidence ? [...c.evidencePool, evidence] : c.evidencePool,
          items: c.items.map((it) => {
            if (it.id !== itemId || it.verificationStatus !== 'confirmed') return it;
            return {
              ...it,
              governanceStatus: 'submitted_for_recheck',
              rectificationSubmittedAt: now,
              rectificationFeedback: feedback,
              recheckEvidence: evidence || it.recheckEvidence,
              dispositionLog: [
                ...it.dispositionLog,
                {
                  id: `log-rect-${Date.now()}`,
                  time: now,
                  actor,
                  action: '提交整改反馈（待复查）',
                  detail: feedback,
                },
              ],
            };
          }),
        };
      }),
    );
    showToast(`分项 ${itemId} 已提交整改反馈，进入待复查`);
  };

  const reviewItemRecheck = (
    caseId: string,
    itemId: string,
    passed: boolean,
    note: string,
    actor: string,
  ) => {
    const targetCase = cases.find((c) => c.id === caseId);
    const targetItem = targetCase?.items.find((it) => it.id === itemId);
    if (!targetItem) return;

    // STRICT GUARD: Pending verification items CANNOT be directly verified/closed!
    if (targetItem.verificationStatus !== 'confirmed') {
      showToast('请先完成本项核查确认，再进行复查核销');
      return;
    }

    const now = nowTimestamp();
    let caseClosedAfter = false;

    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        const nextCase: InspectionCase = {
          ...c,
          items: c.items.map((it) => {
            if (it.id !== itemId) return it;
            return {
              ...it,
              governanceStatus: passed ? 'recheck_passed' : 'returned',
              recheckPassedAt: passed ? now : undefined,
              recheckNote: note,
              dispositionLog: [
                ...it.dispositionLog,
                {
                  id: `log-rc-${Date.now()}`,
                  time: now,
                  actor,
                  action: passed ? '复查通过' : '复查退回重改',
                  detail: note,
                },
              ],
            };
          }),
        };
        caseClosedAfter = isCaseClosed(nextCase);
        return nextCase;
      }),
    );

    if (passed) {
      showToast(
        caseClosedAfter
          ? `分项 ${itemId} 复查通过，整单 ${caseId} 已办结`
          : `分项 ${itemId} 已复查通过（该单仍有其他待处理项）`,
      );
    } else {
      showToast(`分项 ${itemId} 已退回重改`);
    }
  };

  const openKnowledgeCitation = async (snapshot: string, ref: string, fallbackQuery?: string) => {
    const { detail, versionWarning, errorMessage } = await getKnowledgeDetail(
      { snapshot, ref },
      fallbackQuery,
      { mode: runtimeSettings.mode, apiBase: runtimeSettings.knowledgeApiBase },
    );
    setKnowledgeModal({
      detail,
      refreshedNote: errorMessage || versionWarning,
    });
  };

  const closeKnowledgeModal = () => setKnowledgeModal(null);

  const clearCaseLinkError = () => setCaseLinkError(null);

  /** F03 FIX: Strict case link validation — never silently falls back to another enterprise's cases[0]! */
  const openValidatedCase = (caseId: string, expectedEnterpriseId?: string): boolean => {
    const check = resolveValidatedCase(cases, caseId, expectedEnterpriseId);
    setWorkbenchViewMode('cases');
    setPcRoute('workbench');
    if (!check.targetCase) {
      setSelectedCaseId(caseId);
      setCaseLinkError(check.errorReason || `关联检查单 ${caseId} 不可用`);
      showToast(check.errorReason || '关联检查单不存在，未跳转至其他企业');
      return false;
    }
    setCaseLinkError(null);
    setSelectedCaseId(check.targetCase.id);
    return true;
  };

  /** F10 FIX: Records real operator, role, field evidence & history instead of hardcoded fake engineer strings! */
  const recordCommonCauseDecision: AppContextValue['recordCommonCauseDecision'] = (params) => {
    const now = nowTimestamp();
    setCommonCauseDecisions((prev) => {
      const existing = prev[params.relationKey];
      const nextHistory = [
        ...(existing?.history || []),
        {
          id: `cc-${Date.now()}`,
          state: params.state,
          actorName: `${params.actorName}（${params.actorRole}）`,
          evidenceSummary: params.evidenceSummary,
          conclusionNote: params.conclusionNote,
          decidedAt: now,
        },
      ];
      return {
        ...prev,
        [params.relationKey]: {
          relationKey: params.relationKey,
          enterpriseId: params.enterpriseId,
          state: params.state,
          actorName: params.actorName,
          actorRole: params.actorRole,
          evidenceSummary: params.evidenceSummary,
          conclusionNote: params.conclusionNote,
          decidedAt: now,
          history: nextHistory,
        },
      };
    });

    setEnterprisePrograms((prev) =>
      prev.map((p) =>
        p.sourceRelationKey === params.relationKey
          ? {
              ...p,
              status: params.state === 'rejected' ? 'cancelled_by_rejection' : 'active',
            }
          : p,
      ),
    );

    if (params.state === 'confirmed') {
      showToast(`已记录 ${params.actorName} 确认共因结论，关联专项状态已同步`);
    } else if (params.state === 'rejected') {
      showToast(`已记录 ${params.actorName} 凭证据否定共因假设，原分项继续独立处理`);
    } else {
      showToast('已恢复关联研判为“待核实”状态');
    }
  };

  /** F09 FIX: Versioned operating condition change — increments version & marks prior analyses stale for recheck! */
  const recordSceneConditionChange = (sceneId: string, changeReason: string, actorName: string) => {
    const scene = DEEP_SCENE_WORKBENCHES.find((s) => s.id === sceneId);
    if (!scene) return;
    const now = nowTimestamp();
    const summary = changeReason.trim() || scene.alternateConditionLabel || '运行工况或设备型式变更';

    setConditionVersions((prev) => {
      const cur = prev[sceneId] || {
        sceneId,
        enterpriseId: scene.enterpriseId,
        version: 1,
        versionLabel: 'v1',
        activeConditionLabel: scene.operatingCondition,
        isChangedFromBaseline: false,
        history: [],
      };
      const nextVer = cur.version + 1;
      const nextLabel = `v${nextVer}`;
      return {
        ...prev,
        [sceneId]: {
          ...cur,
          version: nextVer,
          versionLabel: nextLabel,
          activeConditionLabel: `变更后工况（${nextLabel}）：${summary}`,
          isChangedFromBaseline: true,
          changedAt: now,
          changedBy: actorName,
          changeReason: summary,
          history: [
            ...cur.history,
            {
              versionLabel: nextLabel,
              changedAt: now,
              changedBy: actorName,
              summary,
            },
          ],
        },
      };
    });

    setAnalysisRecords((prev) =>
      prev.map((rec) =>
        rec.sceneId === sceneId ? { ...rec, staleByConditionChange: true } : rec,
      ),
    );
    showToast(`已记录工况变更并升级版本，受影响分析与企业地图已标示待复核`);
  };

  const restoreSceneBaselineCondition = (sceneId: string, actorName: string) => {
    const scene = DEEP_SCENE_WORKBENCHES.find((s) => s.id === sceneId);
    if (!scene) return;
    const now = nowTimestamp();
    setConditionVersions((prev) => {
      const cur = prev[sceneId];
      const nextVer = (cur?.version || 1) + 1;
      const nextLabel = `v${nextVer}`;
      return {
        ...prev,
        [sceneId]: {
          sceneId,
          enterpriseId: scene.enterpriseId,
          version: nextVer,
          versionLabel: nextLabel,
          activeConditionLabel: scene.operatingCondition,
          isChangedFromBaseline: false,
          changedAt: now,
          changedBy: actorName,
          changeReason: '恢复基准运行工况',
          history: [
            ...(cur?.history || []),
            {
              versionLabel: nextLabel,
              changedAt: now,
              changedBy: actorName,
              summary: '恢复基准运行工况（原变更历史已保留）',
            },
          ],
        },
      };
    });
    showToast('已记录恢复基准工况版本（历史变更记录保留可查）');
  };

  /** F07/F08 FIX: Persist professional analysis records cleanly with version & timestamp */
  const saveAnalysisRecord: AppContextValue['saveAnalysisRecord'] = (input) => {
    const now = nowTimestamp();
    const record: SavedAnalysisRecord = {
      ...input,
      id: `ANL-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      savedAt: now,
      staleByConditionChange: false,
    };
    setAnalysisRecords((prev) => [record, ...prev]);
    showToast(`已保存分析记录（${record.title} · 工况 ${record.conditionVersion}）`);
    return record;
  };

  const addGeneratedArtifact = (artifact: GeneratedArtifactRecord) => {
    setArtifacts((prev) => [artifact, ...prev]);
  };

  const confirmArtifactHumanCheck = (artifactId: string, actorName: string) => {
    const now = nowTimestamp();
    setArtifacts((prev) =>
      prev.map((a) =>
        a.id === artifactId
          ? {
              ...a,
              verificationState: {
                ...a.verificationState,
                humanConfirmed: true,
                humanConfirmedBy: actorName,
                humanConfirmedAt: now,
              },
            }
          : a,
      ),
    );
    showToast(`已记录 ${actorName} 人工核对文件内容`);
  };

  /** F12 FIX: Generic multi-program creation */
  const createGovernanceProgram: AppContextValue['createGovernanceProgram'] = (params) => {
    const now = nowTimestamp();
    const newId = `PRG-20261212-${String(enterprisePrograms.length + 1).padStart(2, '0')}`;
    const program: EnterpriseGovernanceProgram = {
      id: newId,
      enterpriseId: params.enterpriseId,
      enterpriseMapId: params.enterpriseMapId,
      enterpriseName: params.enterpriseName,
      linkedSceneId: params.linkedSceneId,
      sourceRelationKey: params.sourceRelationKey,
      title: params.title,
      triggerType: params.triggerType,
      triggerBasis: params.triggerBasis,
      status: 'active',
      linkedOriginalItemIds: params.linkedOriginalItemIds,
      majorHazardIndependentNote:
        params.majorHazardIndependentNote ||
        '合规提示：专项治理仅统筹跨部门协同，是否构成重大事故隐患仍须按对应行业现行判定标准逐项独立核定。',
      tasks: [
        {
          id: `pt-${Date.now()}-1`,
          dept: '设备/技术部门',
          owner: '待指派专业工程师',
          measure: '开展共用系统或重复问题根因核查并落实工程治理措施',
          dueDate: '2026-12-20',
          status: 'pending',
          verificationEvidence: '需上传工程复测记录与现场验收材料',
        },
        {
          id: `pt-${Date.now()}-2`,
          dept: '安环部门',
          owner: '待指派安全专员',
          measure: '组织受影响点位逐项复验并核对原检查分项闭环状态',
          dueDate: '2026-12-22',
          status: 'pending',
          verificationEvidence: '需关联各原始分项复查通过凭证',
        },
      ],
      mgmtDecisionRecord: {
        decider: '待管理层协调',
        decisionText: '已由企业隐患地图研判发起专项治理，待明确停产检修窗口与跨部门资源支持。',
        decidedAt: now,
        note: '管理协调记录单列，不改写技术核查事实。',
      },
      mgmtDecisionHistory: [
        {
          id: `md-${Date.now()}`,
          decider: '专项发起记录',
          decisionText: '已由企业隐患地图研判发起专项治理，待明确停产检修窗口与跨部门资源支持。',
          decidedAt: now,
          note: '管理协调记录单列，不改写技术核查事实。',
        },
      ],
    };
    setEnterprisePrograms((prev) => [program, ...prev]);
    setActiveProgramId(program.id);
    setLedgerViewMode('programs');
    setPcRoute('ledger');
    showToast(`已新建企业专项治理 ${program.id}`);
    return program;
  };

  const toggleProgramTaskStatus = (programId: string, taskId: string) => {
    setEnterprisePrograms((prev) =>
      prev.map((p) => {
        if (p.id !== programId) return p;
        const nextTasks = p.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const nextSt: typeof t.status =
            t.status === 'pending' ? 'in_progress' : t.status === 'in_progress' ? 'verified' : 'pending';
          return { ...t, status: nextSt };
        });
        const allVerified = nextTasks.every((t) => t.status === 'verified');
        return {
          ...p,
          tasks: nextTasks,
          status: p.status === 'cancelled_by_rejection' ? p.status : allVerified ? 'verifying' : 'active',
        };
      }),
    );
    showToast('已更新跨部门专项任务进度（持久化保存）');
  };

  const updateProgramMgmtDecision = (
    programId: string,
    decisionText: string,
    deciderName = '企业负责人（资源协调）',
  ) => {
    const trimmed = decisionText.trim();
    if (!trimmed) return;
    const now = nowTimestamp();
    setEnterprisePrograms((prev) =>
      prev.map((p) => {
        if (p.id !== programId) return p;
        const entry = {
          id: `md-${Date.now()}`,
          decider: deciderName,
          decisionText: trimmed,
          decidedAt: now,
          note: '追加记录管理协调批示，保留全部历史决策与原始技术事实。',
        };
        return {
          ...p,
          mgmtDecisionRecord: {
            decider: entry.decider,
            decisionText: entry.decisionText,
            decidedAt: entry.decidedAt,
            note: entry.note,
          },
          mgmtDecisionHistory: [...(p.mgmtDecisionHistory || []), entry],
        };
      }),
    );
    showToast('已追加管理层协调决定（保留历史记录，不改写技术事实）');
  };

  const openSceneWorkbench = (sceneId: string, toolKey?: ProToolKey, fromMap = false) => {
    setActiveSceneId(sceneId);
    if (toolKey) setActiveToolKey(toolKey);
    setWorkbenchViewMode('pro_scene');
    setReturnToMapAfterDrilldown(fromMap);
    setPcRoute('workbench');
  };

  const openEnterpriseMap = (mapId: string, subView?: MapSubView) => {
    updateMapNavContext({
      activeEnterpriseMapId: mapId,
      ...(subView ? { mapSubView: subView } : {}),
    });
    setLedgerViewMode('map');
    setReturnToMapAfterDrilldown(false);
    setPcRoute('ledger');
  };

  const openGovernanceProgram = (programId?: string) => {
    if (programId) {
      setActiveProgramId(programId);
    }
    setLedgerViewMode('programs');
    setReturnToMapAfterDrilldown(false);
    setPcRoute('ledger');
  };

  /** Package B + P1-09 FIX: Locks full task context (enterprise, case, item, scene, conditionVersion, inputRefs)! */
  const startAgentTask: AppContextValue['startAgentTask'] = async (params) => {
    const taskId = `TSK-${String(Date.now()).slice(-6)}`;
    const runId = `RUN-${Math.floor(Math.random() * 9000 + 1000)}`;
    const targetEntId =
      params.enterpriseId !== undefined ? params.enterpriseId : queryEnterpriseId || undefined;
    const targetEnt = targetEntId
      ? FICTIONAL_ENTERPRISES.find((e) => e.id === targetEntId)
      : undefined;

    // P1-09 FIX: NEVER silently read an unrelated screen's activeSceneId!
    // Use explicit contextVersion from parent task if provided; otherwise look up ONLY the task's own sceneId!
    const boundSceneId = params.sceneId;
    const lockedContextVersion =
      params.contextVersion ||
      (boundSceneId ? conditionVersions[boundSceneId]?.versionLabel : undefined) ||
      'v1';

    const envelope: TaskEnvelope = {
      sessionId: sessionIdRef.current,
      taskId,
      runId,
      parentTaskId: params.parentTaskId,
      enterpriseId: targetEntId,
      enterpriseName: targetEnt?.name,
      industry: params.industry || queryIndustry,
      specialtyName: params.specialtyName || activeScenarioContext?.specialtyName,
      sceneId: boundSceneId,
      caseId: params.caseId,
      itemId: params.itemId,
      contextVersion: lockedContextVersion,
      userRequest: params.userRequest.trim(),
      inputRefs: params.inputRefs || [],
      createdAt: nowTimestamp(),
    };

    const controller = new AbortController();
    agentAbortMapRef.current.set(taskId, controller);
    setAgentDrawerOpen(true);
    setActiveTaskId(taskId);

    const priorArtifactCount = artifacts.length;

    const finalRun = await executeAgentTask(
      envelope,
      runtimeSettings,
      {
        signal: controller.signal,
        onUpdate: (updatedRun) => {
          setAgentTasks((prev) => {
            const exists = prev.some((t) => t.envelope.taskId === updatedRun.envelope.taskId);
            if (exists) {
              return prev.map((t) =>
                t.envelope.taskId === updatedRun.envelope.taskId ? updatedRun : t,
              );
            }
            return [updatedRun, ...prev];
          });
        },
      },
      priorArtifactCount,
    );

    agentAbortMapRef.current.delete(taskId);

    if (finalRun.generatedArtifacts.length > 0) {
      setArtifacts((prev) => [...finalRun.generatedArtifacts, ...prev]);
    }
  };

  /** P1-10: Retry a failed or cancelled task preserving its exact original envelope context */
  const retryAgentTask = async (taskId: string) => {
    const prevRun = agentTasks.find((t) => t.envelope.taskId === taskId);
    if (!prevRun) return;
    await startAgentTask({
      userRequest: prevRun.envelope.userRequest,
      industry: prevRun.envelope.industry,
      enterpriseId: prevRun.envelope.enterpriseId,
      specialtyName: prevRun.envelope.specialtyName,
      sceneId: prevRun.envelope.sceneId,
      caseId: prevRun.envelope.caseId,
      itemId: prevRun.envelope.itemId,
      contextVersion: prevRun.envelope.contextVersion,
      parentTaskId: prevRun.envelope.parentTaskId || prevRun.envelope.taskId,
      inputRefs: prevRun.envelope.inputRefs,
    });
  };

  const cancelAgentTask = (taskId: string) => {
    const controller = agentAbortMapRef.current.get(taskId);
    if (controller) {
      controller.abort();
      agentAbortMapRef.current.delete(taskId);
    }
  };

  /** Complete clean reset — restores unified v3 baseline cleanly */
  const resetDemoData = () => {
    queryReqSeqRef.current += 1;
    agentAbortMapRef.current.forEach((ctrl) => ctrl.abort());
    agentAbortMapRef.current.clear();
    clearPersistedDomainState();
    const fresh = createBaselineDomainState();

    setSubjectMode('enterprise_internal');
    setOfflineMode(false);
    setQueryCategory('law');
    setQueryIndustry('industrial');
    setQueryDate('2026-10-15');
    setUseEnterpriseArchive(true);
    setQueryEnterpriseId(null);
    setActiveScenarioContext(null);
    setConsultations([]);
    setActiveConsultationId(null);
    setQueryLoading(false);
    setReturnToDraftAfterQuery(false);
    setActiveDraft(null);
    setSavedDrafts([]);
    setOfflineQueue([]);
    setCases(fresh.cases);
    setSelectedCaseId(fresh.cases[0].id);
    setCaseLinkError(null);
    setLedgerFilters(DEFAULT_FILTERS);
    setSelectedEnterpriseId(FICTIONAL_ENTERPRISES[0].id);
    setKnowledgeModal(null);
    setPreviewNoticeCaseId(null);
    setStorageBanner(null);
    setWorkspacePerspective('process');
    setCopilotInputText('');
    setDemoRole('safety_officer');
    setQueryViewMode('ask');
    setWorkbenchViewMode('cases');
    setActiveSceneId('scene-huasheng-dust');
    setActiveToolKey('bowtie');
    setLedgerViewMode('list');
    setActiveProgramId(fresh.enterprisePrograms[0]?.id || null);
    setMapNavContext({
      activeEnterpriseMapId: 'map-huasheng',
      mapSubView: 'spatial',
      mapLayer: 'confirmed_hazards',
      selectedStage: '主体结构阶段',
      selectedZoneId: 'zn-hs-2',
      selectedTopoNodeId: 'tn-d02',
      selectedMatrixCellKey: null,
    });
    setAnalysisRecords([]);
    setConditionVersions(fresh.conditionVersions);
    setCommonCauseDecisions(fresh.commonCauseDecisions);
    setEnterprisePrograms(fresh.enterprisePrograms);
    setArtifacts([]);
    setRuntimeSettings(fresh.runtimeSettings);
    setAgentTasks([]);
    setActiveTaskId(null);
    setAgentDrawerOpen(false);
    setReturnToMapAfterDrilldown(false);
    showToast('全部业务与演示数据已重置为基准状态');
  };

  return (
    <AppContext.Provider
      value={{
        platform,
        setPlatform,
        mobileRoute,
        setMobileRoute,
        pcRoute,
        setPcRoute,
        subjectMode,
        setSubjectMode,
        offlineMode,
        setOfflineMode,
        queryCategory,
        setQueryCategory,
        queryIndustry,
        setQueryIndustry,
        queryDate,
        setQueryDate,
        useEnterpriseArchive,
        setUseEnterpriseArchive,
        queryEnterpriseId,
        setQueryEnterpriseId,
        activeScenarioContext,
        setActiveScenarioContext,
        consultations,
        activeConsultationId,
        setActiveConsultationId,
        queryLoading,
        runQuery,
        togglePreCheckItem,
        cancelStaleQueryAndClearConclusion,
        returnToDraftAfterQuery,
        jumpFromDraftToQuery,
        returnToActiveDraft,
        activeDraft,
        setActiveDraft,
        savedDrafts,
        restoreSavedDraft,
        startDirectDraft,
        convertConsultationToDraft,
        appendDraftPatch,
        undoDraftPatch,
        submitActiveDraft,
        discardActiveDraft,
        offlineQueue,
        syncOfflineQueuedDraft,
        cases,
        selectedCaseId,
        setSelectedCaseId,
        caseLinkError,
        clearCaseLinkError,
        openValidatedCase,
        ledgerFilters,
        setLedgerFilters,
        selectedEnterpriseId,
        setSelectedEnterpriseId,
        verifyItemDecision,
        addSupplementalEvidence,
        markItemMilestone,
        submitItemRectification,
        reviewItemRecheck,
        knowledgeModal,
        openKnowledgeCitation,
        closeKnowledgeModal,
        previewNoticeCaseId,
        setPreviewNoticeCaseId,
        demoRole,
        setDemoRole,
        queryViewMode,
        setQueryViewMode,
        workbenchViewMode,
        setWorkbenchViewMode,
        activeSceneId,
        setActiveSceneId,
        activeToolKey,
        setActiveToolKey,
        ledgerViewMode,
        setLedgerViewMode,
        mapNavContext,
        updateMapNavContext,
        activeEnterpriseMapId,
        setActiveEnterpriseMapId,
        mapSubView,
        setMapSubView,
        mapLayer,
        setMapLayer,
        commonCauseDecisions,
        recordCommonCauseDecision,
        d02CauseState,
        d02DecisionNote,
        conditionVersions,
        conditionChangedScenes,
        recordSceneConditionChange,
        restoreSceneBaselineCondition,
        analysisRecords,
        saveAnalysisRecord,
        artifacts,
        addGeneratedArtifact,
        confirmArtifactHumanCheck,
        enterprisePrograms,
        activeProgramId,
        setActiveProgramId,
        createGovernanceProgram,
        toggleProgramTaskStatus,
        updateProgramMgmtDecision,
        returnToMapAfterDrilldown,
        setReturnToMapAfterDrilldown,
        openSceneWorkbench,
        openEnterpriseMap,
        openGovernanceProgram,
        runtimeSettings,
        setRuntimeSettings,
        settingsModalOpen,
        setSettingsModalOpen,
        storageBanner,
        dismissStorageBanner,
        workspacePerspective,
        setWorkspacePerspective,
        copilotInputText,
        setCopilotInputText,
        agentDrawerOpen,
        setAgentDrawerOpen,
        agentTasks,
        activeTaskId,
        setActiveTaskId,
        startAgentTask,
        retryAgentTask,
        cancelAgentTask,
        toast,
        showToast,
        resetDemoData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
