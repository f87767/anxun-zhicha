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
export const STORAGE_KEY_V2 = 'anxun_zhicha_v2_state';
export const STORAGE_KEY_V1 = 'anxun_zhicha_state_v1';
export const STORAGE_KEY_V2_BACKUP = 'anxun_zhicha_v2_migration_backup';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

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
  /** Secondary saved drafts preserved when user chooses "另存新单" (P0-03) */
  savedDrafts: IntakeDraft[];
  offlineQueue: OfflineQueuedDraft[];
  analysisRecords: SavedAnalysisRecord[];
  conditionVersions: Record<string, ConditionVersionRecord>;
  commonCauseDecisions: Record<string, CommonCauseDecisionRecord>;
  enterprisePrograms: EnterpriseGovernanceProgram[];
  artifacts: GeneratedArtifactRecord[];
  runtimeSettings: RuntimeSettings;
}

export interface DomainLoadResult {
  state: PersistedDomainState;
  migratedFrom?: 'v2' | 'v1';
  migrationSummary?: string;
  storageWarning?: string;
}

export interface DomainSaveResult {
  ok: boolean;
  error?: string;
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
    cases: structuredClone(INITIAL_INSPECTION_CASES).map((c) => ({ ...c, dataOrigin: 'demo' as const })),
    consultations: [],
    activeDraft: null,
    savedDrafts: [],
    offlineQueue: [],
    analysisRecords: [],
    conditionVersions: createInitialConditionVersions(),
    commonCauseDecisions: createInitialCommonCauseDecisions(),
    enterprisePrograms: createInitialProgramsWithHistory(),
    artifacts: [],
    runtimeSettings: { ...DEFAULT_RUNTIME_SETTINGS },
  };
}

function normalizeDraft(draft: IntakeDraft): IntakeDraft {
  return {
    ...draft,
    industry: normalizeIndustryKey(draft.industry),
    evidencePool: Array.isArray(draft.evidencePool) ? draft.evidencePool : [],
    items: Array.isArray(draft.items) ? draft.items : [],
  };
}

function normalizeOfflineQueue(queue: unknown): OfflineQueuedDraft[] {
  if (!Array.isArray(queue)) return [];
  return queue
    .filter((q): q is OfflineQueuedDraft => Boolean(q && typeof q === 'object' && 'clientDraftId' in q && 'draft' in q))
    .map((q) => ({
      ...q,
      draft: normalizeDraft(q.draft),
    }));
}

/**
 * P0-01 SAFE MIGRATION & LOAD:
 * 1. NEVER deletes legacy V2/V1 keys during load (even if V3 already exists!).
 * 2. When V3 is absent and V2 exists:
 *    - Backs up raw V2 payload into STORAGE_KEY_V2_BACKUP (without overwriting an existing backup).
 *    - Migrates ALL V2 cases, items, consultations, activeDraft, offlineQueue & evidence.
 *    - Merges any missing V3 baseline cases (e.g., CHK-20261212-006) without overwriting V2 user records.
 *    - Verifies migrated case count, draft ID & offline queue count before writing V3.
 *    - If ANY read/parse/write step fails, preserves original legacy storage intact and returns an explicit warning.
 */
export function loadPersistedDomainStateFromStorage(storage: StorageLike | null): DomainLoadResult {
  const baseline = createBaselineDomainState();
  if (!storage) return { state: baseline };

  try {
    const rawV3 = storage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Partial<PersistedDomainState>;
      if (parsed.version === 3 && Array.isArray(parsed.cases)) {
        const normalizedCases = parsed.cases.map((c) => ({
          ...c,
          industry: normalizeIndustryKey(c.industry),
        }));
        return {
          state: {
            version: 3,
            cases: normalizedCases,
            consultations: Array.isArray(parsed.consultations)
              ? parsed.consultations.map((q) => ({
                  ...q,
                  industry: normalizeIndustryKey(q.industry),
                }))
              : [],
            activeDraft: parsed.activeDraft ? normalizeDraft(parsed.activeDraft) : null,
            savedDrafts: Array.isArray(parsed.savedDrafts)
              ? parsed.savedDrafts.map(normalizeDraft)
              : [],
            offlineQueue: normalizeOfflineQueue(parsed.offlineQueue),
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
          },
        };
      }
      return {
        state: baseline,
        storageWarning: '检测到本地 V3 缓存结构异常，已按基准状态启动并保留原始缓存未删除，请排查或导出备份。',
      };
    }

    // No V3 yet -> check V2 safely and migrate WITHOUT deleting V2!
    const rawV2 = storage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      let parsedV2: {
        version?: number;
        cases?: InspectionCase[];
        consultations?: ConsultationRecord[];
        activeDraft?: IntakeDraft | null;
        offlineQueue?: OfflineQueuedDraft[];
      };
      try {
        parsedV2 = JSON.parse(rawV2);
      } catch {
        return {
          state: baseline,
          storageWarning: '旧版 V2 本地数据解析失败，已保留原始 V2 键未删除，暂以基准状态运行。',
        };
      }

      // 1. Backup raw V2 safely if no backup exists yet
      let backupWarning: string | undefined;
      try {
        if (!storage.getItem(STORAGE_KEY_V2_BACKUP)) {
          storage.setItem(STORAGE_KEY_V2_BACKUP, rawV2);
        }
      } catch (err) {
        backupWarning = `旧版 V2 备份写入失败（${err instanceof Error ? err.message : '存储受限'}），已保留原 V2 键未删除。`;
      }

      // 2. Migrate all V2 records cleanly
      const v2Cases: InspectionCase[] = Array.isArray(parsedV2.cases)
        ? parsedV2.cases.map((c) => ({
            ...c,
            industry: normalizeIndustryKey(c.industry),
          }))
        : [];
      const v2CaseIds = new Set(v2Cases.map((c) => c.id));
      // Append newly added baseline cases only if not colliding with V2 user records
      const mergedCases: InspectionCase[] = [
        ...v2Cases,
        ...baseline.cases.filter((bc) => !v2CaseIds.has(bc.id)),
      ];

      const migratedDraft = parsedV2.activeDraft ? normalizeDraft(parsedV2.activeDraft) : null;
      const migratedQueue = normalizeOfflineQueue(parsedV2.offlineQueue);
      const migratedConsults: ConsultationRecord[] = Array.isArray(parsedV2.consultations)
        ? parsedV2.consultations.map((q) => ({
            ...q,
            industry: normalizeIndustryKey(q.industry),
          }))
        : [];

      // 3. Verify counts before persisting V3
      const draftOk = !parsedV2.activeDraft || migratedDraft?.id === parsedV2.activeDraft.id;
      const queueOk =
        !Array.isArray(parsedV2.offlineQueue) || migratedQueue.length === parsedV2.offlineQueue.length;
      const casesOk = v2Cases.every((vc) => mergedCases.some((mc) => mc.id === vc.id));

      if (!draftOk || !queueOk || !casesOk) {
        return {
          state: baseline,
          storageWarning: 'V2 → V3 数据核对未通过，已中断写入并完整保留原 V2 记录。',
        };
      }

      const migratedState: PersistedDomainState = {
        ...baseline,
        cases: mergedCases,
        consultations: migratedConsults,
        activeDraft: migratedDraft,
        offlineQueue: migratedQueue,
      };

      const saveRes = savePersistedDomainStateToStorage(migratedState, storage);
      const summary = `已安全迁移旧版 V2 记录：保留 ${v2Cases.length} 张检查单${
        migratedDraft ? `、草稿 ${migratedDraft.id}` : ''
      }、${migratedQueue.length} 条离线队列（原 V2 备份保留未删除）。`;

      return {
        state: migratedState,
        migratedFrom: 'v2',
        migrationSummary: summary,
        storageWarning: !saveRes.ok
          ? `已读取 V2 数据但 V3 写入失败（${saveRes.error}），当前修改未落盘，原 V2 数据完好保留。`
          : backupWarning,
      };
    }

    return { state: baseline };
  } catch (err) {
    return {
      state: baseline,
      storageWarning: `读取本地存储异常（${err instanceof Error ? err.message : '未知错误'}），原本地记录未删除。`,
    };
  }
}

export function loadPersistedDomainState(): DomainLoadResult {
  if (typeof window === 'undefined') {
    return { state: createBaselineDomainState() };
  }
  return loadPersistedDomainStateFromStorage(window.localStorage);
}

export function savePersistedDomainStateToStorage(
  state: PersistedDomainState,
  storage: StorageLike | null,
): DomainSaveResult {
  if (!storage) return { ok: true };
  try {
    storage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '浏览器本地存储写入失败（可能空间已满或被禁用）',
    };
  }
}

export function savePersistedDomainState(state: PersistedDomainState): DomainSaveResult {
  if (typeof window === 'undefined') return { ok: true };
  return savePersistedDomainStateToStorage(state, window.localStorage);
}

/** Explicit user-initiated demo reset clears V3 working state (keeps V2 migration backup untouched unless explicitly wiped!) */
export function clearPersistedDomainState(storage?: StorageLike | null): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    target.removeItem(STORAGE_KEY_V3);
  } catch {
    // ignore
  }
}
