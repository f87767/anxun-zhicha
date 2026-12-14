import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  AppPlatform,
  BusinessSubjectMode,
  CoalWindowInput,
  ConsultationRecord,
  DraftItem,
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
import { INITIAL_ENTERPRISE_PROGRAMS } from '../data/enterpriseMapDemoData';
import type {
  DemoRoleKey,
  EnterpriseGovernanceProgram,
  MapLayerKey,
  MapSubView,
  ProToolKey,
} from '../types/proDomain';
import { getKnowledgeDetail } from '../services/knowledgeApi';
import { runSimulatedConsultation } from '../services/mockDomainService';
import { isCaseClosed } from '../services/metricsEngine';

const STORAGE_KEY_V2 = 'anxun_zhicha_v2_state';
const LEGACY_STORAGE_KEY_V1 = 'anxun_zhicha_state_v1';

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
  }) => Promise<void>;
  togglePreCheckItem: (consultationId: string, itemId: string) => void;
  cancelStaleQueryAndClearConclusion: () => void;

  /** Mid-intake query jump (preserves draft without creating duplicate) */
  returnToDraftAfterQuery: boolean;
  jumpFromDraftToQuery: (initialLawQuery?: string) => void;
  returnToActiveDraft: () => void;

  /** B. Intake Draft State (NOT counted in statistics until submitted) */
  activeDraft: IntakeDraft | null;
  setActiveDraft: React.Dispatch<React.SetStateAction<IntakeDraft | null>>;
  startDirectDraft: (mode: IntakeEntryMode, presetIndustry?: IndustryKey) => void;
  convertConsultationToDraft: (consultation: ConsultationRecord, selectedCandidateIds: string[]) => void;
  submitActiveDraft: () => InspectionCase | null;
  discardActiveDraft: () => void;

  /** Offline queue (preserves full payload, idempotent dedupe by clientDraftId) */
  offlineQueue: OfflineQueuedDraft[];
  syncOfflineQueuedDraft: (clientDraftId: string) => void;

  /** Formal Inspection Cases & Item-Level Review/Governance */
  cases: InspectionCase[];
  selectedCaseId: string | null;
  setSelectedCaseId: (id: string | null) => void;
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

  /** Professional Industry Modules, Role Perspectives, Enterprise Map & Programs */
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
  activeEnterpriseMapId: string;
  setActiveEnterpriseMapId: (id: string) => void;
  mapSubView: MapSubView;
  setMapSubView: (v: MapSubView) => void;
  mapLayer: MapLayerKey;
  setMapLayer: (l: MapLayerKey) => void;
  d02CauseState: 'ai_pending' | 'confirmed' | 'rejected';
  d02DecisionNote: string;
  setD02CauseDecision: (state: 'ai_pending' | 'confirmed' | 'rejected', note: string) => void;
  conditionChangedScenes: Record<string, boolean>;
  toggleSceneConditionChange: (sceneId: string) => void;
  enterprisePrograms: EnterpriseGovernanceProgram[];
  toggleProgramTaskStatus: (programId: string, taskId: string) => void;
  updateProgramMgmtDecision: (programId: string, decisionText: string) => void;
  returnToMapAfterDrilldown: boolean;
  setReturnToMapAfterDrilldown: (v: boolean) => void;
  openSceneWorkbench: (sceneId: string, toolKey?: ProToolKey, fromMap?: boolean) => void;
  openEnterpriseMap: (mapId: string, subView?: MapSubView) => void;
  openGovernanceProgram: (programId?: string) => void;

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
  const [consultations, setConsultations] = useState<ConsultationRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_V2);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.consultations)) return parsed.consultations;
      }
    } catch {
      // ignore corrupted cache
    }
    return [];
  });
  const [activeConsultationId, setActiveConsultationId] = useState<string | null>(null);
  const [queryLoading, setQueryLoading] = useState(false);
  const queryReqSeqRef = useRef(0);

  // Mid-intake return flag
  const [returnToDraftAfterQuery, setReturnToDraftAfterQuery] = useState(false);

  // Intake draft
  const [activeDraft, setActiveDraft] = useState<IntakeDraft | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_V2);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.activeDraft) return parsed.activeDraft;
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Offline queue
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedDraft[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_V2);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.offlineQueue)) return parsed.offlineQueue;
      }
    } catch {
      // ignore
    }
    return [];
  });

  // Formal cases
  const [cases, setCases] = useState<InspectionCase[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_V2);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.cases) && parsed.cases.length > 0) return parsed.cases;
      }
    } catch {
      // ignore
    }
    return INITIAL_INSPECTION_CASES;
  });

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(INITIAL_INSPECTION_CASES[0].id);
  const [ledgerFilters, setLedgerFilters] = useState<LedgerFilterState>(DEFAULT_FILTERS);
  const [selectedEnterpriseId, setSelectedEnterpriseId] = useState<string>(FICTIONAL_ENTERPRISES[1].id);

  // Modals & Toast
  const [knowledgeModal, setKnowledgeModal] = useState<{
    detail: KnowledgeDetailResponse | null;
    refreshedNote?: string;
  } | null>(null);
  const [previewNoticeCaseId, setPreviewNoticeCaseId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Professional Industry Catalog, Scene Analysis, Enterprise Map & Programs State
  const [demoRole, setDemoRole] = useState<DemoRoleKey>('safety_officer');
  const [queryViewMode, setQueryViewMode] = useState<'ask' | 'catalog'>('ask');
  const [workbenchViewMode, setWorkbenchViewMode] = useState<'cases' | 'pro_scene'>('pro_scene');
  const [activeSceneId, setActiveSceneId] = useState<string>('scene-huasheng-dust');
  const [activeToolKey, setActiveToolKey] = useState<ProToolKey>('bowtie');
  const [ledgerViewMode, setLedgerViewMode] = useState<'list' | 'map' | 'programs'>('list');
  const [activeEnterpriseMapId, setActiveEnterpriseMapId] = useState<string>('map-huasheng');
  const [mapSubView, setMapSubView] = useState<MapSubView>('spatial');
  const [mapLayer, setMapLayer] = useState<MapLayerKey>('confirmed_hazards');
  const [d02CauseState, setD02CauseState] = useState<'ai_pending' | 'confirmed' | 'rejected'>('ai_pending');
  const [d02DecisionNote, setD02DecisionNote] = useState<string>(
    'AI 建议待核：根据档案风管连接关系与压差偏高日志提出共因假设，待设备与安全工程师核实支管风速后定论。',
  );
  const [conditionChangedScenes, setConditionChangedScenes] = useState<Record<string, boolean>>({});
  const [enterprisePrograms, setEnterprisePrograms] =
    useState<EnterpriseGovernanceProgram[]>(INITIAL_ENTERPRISE_PROGRAMS);
  const [returnToMapAfterDrilldown, setReturnToMapAfterDrilldown] = useState<boolean>(false);

  // Persist versioned v2 state cleanly (isolated from v1)
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_V2,
        JSON.stringify({
          version: 2,
          cases,
          consultations,
          activeDraft,
          offlineQueue,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [cases, consultations, activeDraft, offlineQueue]);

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
    try {
      const result = await runSimulatedConsultation({
        category: params.category,
        industry: params.overrideIndustry ?? queryIndustry,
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

  /** Start a fresh direct intake draft (no AI needed for confirmed or suspected entry!) */
  const startDirectDraft = (mode: IntakeEntryMode, presetIndustry?: IndustryKey) => {
    const ind = presetIndustry || queryIndustry;
    const ent =
      FICTIONAL_ENTERPRISES.find((e) => e.industry === ind) || FICTIONAL_ENTERPRISES[0];
    const now = nowTimestamp();
    const draftId = `DFT-${String(Date.now()).slice(-6)}`;

    const defaultItem: DraftItem = {
      tempId: `tmp-${Date.now()}`,
      title: '',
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
            ? '疑似问题现场登记'
            : '辅助排查录入',
      ownerName: ent.contact,
      rectificationRequirement: '',
      dueDate: '2026-12-16',
      recheckMode: ind === 'coal' ? 'record_audit' : 'photo_field',
      evidenceLinks: [],
    };

    setActiveDraft({
      id: draftId,
      clientDraftId: `CID-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: now,
      updatedAt: now,
      entryMode: mode,
      subjectMode,
      industry: ind,
      enterpriseId: ent.id,
      enterpriseName: ent.name,
      areaOrUnit: ind === 'coal' ? '生产调度核查窗口' : '2号车间',
      locationNote: ent.address,
      inspectorName: '陈志明（巡查员）',
      responsibleContact: ent.contact,
      generateNotice: false, // Default off unless user opts in
      evidencePool: [],
      items: [defaultItem],
    });
    setReturnToDraftAfterQuery(false);
    if (platform === 'mobile') setMobileRoute('intake');
    else setPcRoute('intake');
  };

  /** Explicit user-triggered conversion from Query -> Intake Draft (NEVER automatic!) */
  const convertConsultationToDraft = (
    consultation: ConsultationRecord,
    selectedCandidateIds: string[],
  ) => {
    const selectedCands = consultation.candidateFindings.filter((c) =>
      selectedCandidateIds.includes(c.id),
    );
    const ent =
      (consultation.enterpriseId
        ? FICTIONAL_ENTERPRISES.find((e) => e.id === consultation.enterpriseId)
        : null) ||
      FICTIONAL_ENTERPRISES.find((e) => e.industry === consultation.industry) ||
      FICTIONAL_ENTERPRISES[0];

    const now = nowTimestamp();
    const draftId = `DFT-${String(Date.now()).slice(-6)}`;

    const draftItems: DraftItem[] =
      selectedCands.length > 0
        ? selectedCands.map((cand) => ({
            tempId: `tmp-${cand.id}-${Date.now()}`,
            title: cand.title,
            description: `${consultation.queryText} — ${cand.visibleFacts.join('；')}`,
            entryMode: 'assisted',
            adopted: true,
            // CRITICAL: AI / system hints NEVER auto-become confirmed facts!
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
            ownerName: ent.contact,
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
              verifiedFacts: consultation.knownFacts
                .filter((f) => f.kind === 'verified_fact' || f.kind === 'visible_fact')
                .map((f) => f.text),
              inferredHints: consultation.knownFacts
                .filter((f) => f.kind === 'system_inference')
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
              ownerName: ent.contact,
              rectificationRequirement: consultation.rectificationAndRecheckAdvice[0] || '',
              dueDate: '2026-12-16',
              recheckMode: consultation.industry === 'coal' ? 'record_audit' : 'photo_field',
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

    setActiveDraft({
      id: draftId,
      clientDraftId: `CID-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: now,
      updatedAt: now,
      entryMode: selectedCands.length > 0 ? 'assisted' : 'suspected',
      subjectMode,
      industry: consultation.industry,
      enterpriseId: ent.id,
      enterpriseName: ent.name,
      areaOrUnit:
        consultation.industry === 'coal' ? '2026年8—10月产量核查窗口' : '2号机加工车间',
      locationNote: ent.address,
      inspectorName: '陈志明（巡查员）',
      responsibleContact: ent.contact,
      generateNotice: false,
      sourceConsultationId: consultation.id,
      originalQueryText: consultation.queryText,
      evidencePool: [...consultation.evidenceRefs],
      items: draftItems,
    });
    setReturnToDraftAfterQuery(false);
    if (platform === 'mobile') setMobileRoute('intake');
    else setPcRoute('intake');
    showToast(`已由咨询 ${consultation.id} 创建草稿 ${draftId}`);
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
      sourceClientDraftId: draft.clientDraftId,
      sourceConsultationId: draft.sourceConsultationId,
      entryMode: draft.entryMode,
      subjectMode: draft.subjectMode,
      industry: draft.industry,
      industryLabel: indMeta.label,
      enterpriseId: draft.enterpriseId,
      enterpriseName: draft.enterpriseName,
      areaOrUnit: draft.areaOrUnit,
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

  const submitActiveDraft = (): InspectionCase | null => {
    if (!activeDraft) return null;
    const validItems = activeDraft.items.filter(
      (it) => it.title.trim() || !it.adopted,
    );
    if (validItems.length === 0) {
      showToast('请至少填写 1 条检查分项标题后再提交');
      return null;
    }

    // Weak-network offline queueing: preserves EXACT enterprise, ALL items, timestamps, and evidence!
    if (offlineMode) {
      const alreadyQueued = offlineQueue.some(
        (q) => q.clientDraftId === activeDraft.clientDraftId,
      );
      if (!alreadyQueued) {
        setOfflineQueue((prev) => [
          {
            clientDraftId: activeDraft.clientDraftId,
            queuedAt: nowTimestamp(),
            draft: activeDraft,
          },
          ...prev,
        ]);
      }
      setActiveDraft(null);
      setReturnToDraftAfterQuery(false);
      showToast('当前离线，已暂存至本地待同步队列');
      if (platform === 'mobile') setMobileRoute('profile');
      return null;
    }

    const created = commitDraftToCase(activeDraft);
    setActiveDraft(null);
    setReturnToDraftAfterQuery(false);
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

  /** Idempotent offline sync: preserves exact original payload, never duplicates, never swaps to fake room! */
  const syncOfflineQueuedDraft = (clientDraftId: string) => {
    const entry = offlineQueue.find((q) => q.clientDraftId === clientDraftId);
    if (!entry) return;
    if (entry.syncedCaseId || cases.some((c) => c.sourceClientDraftId === clientDraftId)) {
      showToast('该离线记录已完成同步，无需重复提交');
      return;
    }
    const created = commitDraftToCase(entry.draft);
    setOfflineQueue((prev) =>
      prev.map((q) =>
        q.clientDraftId === clientDraftId ? { ...q, syncedCaseId: created.id } : q,
      ),
    );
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
    const { detail, refreshedSnapshot } = await getKnowledgeDetail({ snapshot, ref }, fallbackQuery);
    setKnowledgeModal({
      detail,
      refreshedNote: refreshedSnapshot ? '条文版本已自动更新为最新内容' : undefined,
    });
  };

  const closeKnowledgeModal = () => setKnowledgeModal(null);

  const setD02CauseDecision = (
    state: 'ai_pending' | 'confirmed' | 'rejected',
    note: string,
  ) => {
    setD02CauseState(state);
    setD02DecisionNote(note);
    setEnterprisePrograms((prev) =>
      prev.map((p) =>
        p.id === 'PRG-20261212-D02'
          ? {
              ...p,
              status: state === 'rejected' ? 'cancelled_by_rejection' : 'active',
            }
          : p,
      ),
    );
    if (state === 'confirmed') {
      showToast('已由专业人员确认 D-02 共因关联，企业专项治理已关联原 3 工位分项');
    } else if (state === 'rejected') {
      showToast('已凭证据否定 D-02 共因关联并保留记录，各工位分项继续独立处理');
    } else {
      showToast('已恢复 D-02 共因关联为“AI 建议 · 待核”状态');
    }
  };

  const toggleSceneConditionChange = (sceneId: string) => {
    setConditionChangedScenes((prev) => {
      const nextVal = !prev[sceneId];
      showToast(
        nextVal
          ? '已触发工况/设备变更：相关分析条件与企业地图受影响范围已同步提示重核'
          : '已恢复基准运行工况',
      );
      return { ...prev, [sceneId]: nextVal };
    });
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
    showToast('已更新跨部门专项任务进度');
  };

  const updateProgramMgmtDecision = (programId: string, decisionText: string) => {
    const trimmed = decisionText.trim();
    if (!trimmed) return;
    setEnterprisePrograms((prev) =>
      prev.map((p) =>
        p.id === programId
          ? {
              ...p,
              mgmtDecisionRecord: {
                ...p.mgmtDecisionRecord,
                decisionText: trimmed,
                decidedAt: nowTimestamp(),
              },
            }
          : p,
      ),
    );
    showToast('已记录管理层协调决定（技术事实保持原样不改写）');
  };

  const openSceneWorkbench = (sceneId: string, toolKey?: ProToolKey, fromMap = false) => {
    setActiveSceneId(sceneId);
    if (toolKey) setActiveToolKey(toolKey);
    setWorkbenchViewMode('pro_scene');
    setReturnToMapAfterDrilldown(fromMap);
    setPcRoute('workbench');
  };

  const openEnterpriseMap = (mapId: string, subView?: MapSubView) => {
    setActiveEnterpriseMapId(mapId);
    if (subView) setMapSubView(subView);
    setLedgerViewMode('map');
    setReturnToMapAfterDrilldown(false);
    setPcRoute('ledger');
  };

  const openGovernanceProgram = () => {
    setLedgerViewMode('programs');
    setReturnToMapAfterDrilldown(false);
    setPcRoute('ledger');
  };

  /** Complete clean reset — clears drafts, consultations, filters, review state, v1 & v2 cache */
  const resetDemoData = () => {
    queryReqSeqRef.current += 1;
    try {
      localStorage.removeItem(STORAGE_KEY_V2);
      localStorage.removeItem(LEGACY_STORAGE_KEY_V1);
    } catch {
      // ignore
    }
    setSubjectMode('enterprise_internal');
    setOfflineMode(false);
    setQueryCategory('law');
    setQueryIndustry('industrial');
    setQueryDate('2026-10-15');
    setUseEnterpriseArchive(true);
    setQueryEnterpriseId(null);
    setConsultations([]);
    setActiveConsultationId(null);
    setQueryLoading(false);
    setReturnToDraftAfterQuery(false);
    setActiveDraft(null);
    setOfflineQueue([]);
    setCases(INITIAL_INSPECTION_CASES);
    setSelectedCaseId(INITIAL_INSPECTION_CASES[0].id);
    setLedgerFilters(DEFAULT_FILTERS);
    setSelectedEnterpriseId(FICTIONAL_ENTERPRISES[1].id);
    setKnowledgeModal(null);
    setPreviewNoticeCaseId(null);
    setDemoRole('safety_officer');
    setQueryViewMode('ask');
    setWorkbenchViewMode('pro_scene');
    setActiveSceneId('scene-huasheng-dust');
    setActiveToolKey('bowtie');
    setLedgerViewMode('list');
    setActiveEnterpriseMapId('map-huasheng');
    setMapSubView('spatial');
    setMapLayer('confirmed_hazards');
    setD02CauseState('ai_pending');
    setD02DecisionNote(
      'AI 建议待核：根据档案风管连接关系与压差偏高日志提出共因假设，待设备与安全工程师核实支管风速后定论。',
    );
    setConditionChangedScenes({});
    setEnterprisePrograms(INITIAL_ENTERPRISE_PROGRAMS);
    setReturnToMapAfterDrilldown(false);
    showToast('演示数据已重置');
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
        startDirectDraft,
        convertConsultationToDraft,
        submitActiveDraft,
        discardActiveDraft,
        offlineQueue,
        syncOfflineQueuedDraft,
        cases,
        selectedCaseId,
        setSelectedCaseId,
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
        toggleSceneConditionChange,
        enterprisePrograms,
        toggleProgramTaskStatus,
        updateProgramMgmtDecision,
        returnToMapAfterDrilldown,
        setReturnToMapAfterDrilldown,
        openSceneWorkbench,
        openEnterpriseMap,
        openGovernanceProgram,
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
