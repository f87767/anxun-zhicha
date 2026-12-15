import type {
  ConsultationRecord,
  IndustryKey,
  InspectionCase,
  IntakeDraft,
  OfflineQueuedDraft,
  RuntimeServiceMode,
} from '../types';
import type {
  CommonCauseDecisionRecord,
  ConditionVersionRecord,
  EnterpriseGovernanceProgram,
  GeneratedArtifactRecord,
  SavedAnalysisRecord,
} from '../types/proDomain';
import { INITIAL_INSPECTION_CASES } from '../data/mockData.ts';
import {
  DEEP_SCENE_WORKBENCHES,
  INITIAL_ENTERPRISE_PROGRAMS,
} from '../data/enterpriseMapDemoData.ts';

export const STORAGE_KEY_V3 = 'anxun_zhicha_v3_domain_state';
export const LEGACY_STORAGE_KEYS = ['anxun_zhicha_state_v1', 'anxun_zhicha_v2_state'];

export interface RuntimeSettings {
  mode: RuntimeServiceMode;
  qwenPawBaseUrl: string;
  qwenPawAgentId: string;
  knowledgeApiBase: string;
  domainApiBase: string;
}

export const DEFAULT_RUNTIME_SETTINGS: RuntimeSettings = {
  mode: 'demo',
  qwenPawBaseUrl: 'http://127.0.0.1:8088',
  qwenPawAgentId: 'anxun-safety-agent',
  knowledgeApiBase: '',
  domainApiBase: '',
};

export interface PersistedDomainState {
  version: 3;
  cases: InspectionCase[];
  consultations: ConsultationRecord[];
  activeDraft: IntakeDraft | null;
  offlineQueue: OfflineQueuedDraft[];
  analysisRecords: SavedAnalysisRecord[];
  conditionVersions: Record<string, ConditionVersionRecord>;
  commonCauseDecisions: Record<string, CommonCauseDecisionRecord>;
  enterprisePrograms: EnterpriseGovernanceProgram[];
  artifacts: GeneratedArtifactRecord[];
  runtimeSettings: RuntimeSettings;
}

const VALID_INDUSTRIES: IndustryKey[] = [
  'industrial',
  'coal',
  'chemical',
  'power',
  'construction',
  'non_coal_mine',
  'venue_special',
];

/** Normalizes legacy industry codes (e.g. old 'grid' -> 'venue_special', never wrongly mapped to 'power') */
export function normalizeIndustryKey(raw: string | undefined): IndustryKey {
  if (!raw) return 'industrial';
  if (raw === 'grid') return 'venue_special';
  if (VALID_INDUSTRIES.includes(raw as IndustryKey)) {
    return raw as IndustryKey;
  }
  return 'industrial';
}

export function createInitialConditionVersions(): Record<string, ConditionVersionRecord> {
  const map: Record<string, ConditionVersionRecord> = {};
  for (const scene of DEEP_SCENE_WORKBENCHES) {
    map[scene.id] = {
      sceneId: scene.id,
      enterpriseId: scene.enterpriseId,
      version: 1,
      versionLabel: 'v1',
      activeConditionLabel: scene.operatingCondition,
      isChangedFromBaseline: false,
      history: [
        {
          versionLabel: 'v1',
          changedAt: '2026-12-12 09:00',
          changedBy: '企业档案初始建档',
          summary: scene.operatingCondition,
        },
      ],
    };
  }
  return map;
}

export function createInitialCommonCauseDecisions(): Record<string, CommonCauseDecisionRecord> {
  return {
    'rel-huasheng-d02': {
      relationKey: 'rel-huasheng-d02',
      enterpriseId: 'ent-huasheng-demo',
      state: 'ai_pending',
      actorName: '系统关联提示（未核实）',
      actorRole: 'AI 建议',
      evidenceSummary: '档案显示 D-02 风管连接 #1/#2/#3 工位，且近 3 日压差偏高（2.4 kPa）；缺支管风速仪实测数据。',
      conclusionNote: 'AI 建议待核：根据档案风管连接关系与压差偏高日志提出共因假设，待设备与安全工程师录入实测证据后定论。',
      decidedAt: '2026-12-12 10:15',
      history: [
        {
          id: 'cc-init-1',
          state: 'ai_pending',
          actorName: '系统关联提示',
          evidenceSummary: '设施档案风管拓扑 + D-02 压差运行日志',
          conclusionNote: '提出共用设施共因假设，标记为待核实状态',
          decidedAt: '2026-12-12 10:15',
        },
      ],
    },
  };
}

export function createInitialProgramsWithHistory(): EnterpriseGovernanceProgram[] {
  return INITIAL_ENTERPRISE_PROGRAMS.map((p) => ({
    ...p,
    mgmtDecisionHistory: p.mgmtDecisionHistory?.length
      ? p.mgmtDecisionHistory
      : [
          {
            id: `md-init-${p.id}`,
            decider: p.mgmtDecisionRecord.decider,
            decisionText: p.mgmtDecisionRecord.decisionText,
            decidedAt: p.mgmtDecisionRecord.decidedAt,
            note: p.mgmtDecisionRecord.note,
          },
        ],
  }));
}

export function createBaselineDomainState(): PersistedDomainState {
  return {
    version: 3,
    cases: structuredClone(INITIAL_INSPECTION_CASES),
    consultations: [],
    activeDraft: null,
    offlineQueue: [],
    analysisRecords: [],
    conditionVersions: createInitialConditionVersions(),
    commonCauseDecisions: createInitialCommonCauseDecisions(),
    enterprisePrograms: createInitialProgramsWithHistory(),
    artifacts: [],
    runtimeSettings: { ...DEFAULT_RUNTIME_SETTINGS },
  };
}

export function loadPersistedDomainState(): PersistedDomainState {
  const baseline = createBaselineDomainState();
  if (typeof window === 'undefined') return baseline;

  try {
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(legacyKey);
    }
    const raw = window.localStorage.getItem(STORAGE_KEY_V3);
    if (!raw) return baseline;
    const parsed = JSON.parse(raw) as Partial<PersistedDomainState>;
    if (parsed.version !== 3 || !Array.isArray(parsed.cases)) {
      return baseline;
    }

    // Normalize industry keys safely
    const normalizedCases = parsed.cases.map((c) => ({
      ...c,
      industry: normalizeIndustryKey(c.industry),
    }));

    return {
      version: 3,
      cases: normalizedCases,
      consultations: Array.isArray(parsed.consultations)
        ? parsed.consultations.map((q) => ({
            ...q,
            industry: normalizeIndustryKey(q.industry),
          }))
        : [],
      activeDraft: parsed.activeDraft
        ? {
            ...parsed.activeDraft,
            industry: normalizeIndustryKey(parsed.activeDraft.industry),
          }
        : null,
      offlineQueue: Array.isArray(parsed.offlineQueue) ? parsed.offlineQueue : [],
      analysisRecords: Array.isArray(parsed.analysisRecords) ? parsed.analysisRecords : [],
      conditionVersions:
        parsed.conditionVersions && typeof parsed.conditionVersions === 'object'
          ? { ...baseline.conditionVersions, ...parsed.conditionVersions }
          : baseline.conditionVersions,
      commonCauseDecisions:
        parsed.commonCauseDecisions && typeof parsed.commonCauseDecisions === 'object'
          ? { ...baseline.commonCauseDecisions, ...parsed.commonCauseDecisions }
          : baseline.commonCauseDecisions,
      enterprisePrograms:
        Array.isArray(parsed.enterprisePrograms) && parsed.enterprisePrograms.length > 0
          ? parsed.enterprisePrograms
          : baseline.enterprisePrograms,
      artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : [],
      runtimeSettings: parsed.runtimeSettings
        ? { ...DEFAULT_RUNTIME_SETTINGS, ...parsed.runtimeSettings }
        : { ...DEFAULT_RUNTIME_SETTINGS },
    };
  } catch {
    return baseline;
  }
}

export function savePersistedDomainState(state: PersistedDomainState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearPersistedDomainState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY_V3);
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(legacyKey);
    }
  } catch {
    // ignore
  }
}
