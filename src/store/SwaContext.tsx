import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  SWA_CONTRACT_VERSION,
  SWA_FIELDS,
  type Ask,
  type Capabilities,
  type Category,
  type Context,
  type Field,
  type Ref,
  type State,
  type Task,
  type TaskBrief,
} from '../types/swaProtocol';
import {
  createSwaHttpTransport,
  evaluateCompareEvidence,
  evaluatePendingTurnReconciliation,
  generateClientTurnId,
  shouldApplySelectedTaskResponse,
  stripSubmittedPrefixFromComposer,
  SwaClientError,
  triggerBrowserBlobDownload,
  validateCapabilitiesContract,
  validateUploadBatch,
  type SwaPartsResponse,
  type SwaTransport,
} from '../services/swaClient';
import type { FixtureFaultMode, SwaFixtureController } from '../dev/swaFixtureAdapter';
import type { SwaOperationKind } from '../utils/errorRecovery';
import {
  createLegacyCompatEntitlements,
  type ProductEntitlementSnapshot,
} from '../types/productShell';
import {
  buildEntitlementScopeSignature,
  buildScopedTransferKey,
  reconcileLoadedTaskWithEntitlement,
  shouldInitializeSwaSession,
} from '../utils/productRouting';

/**
 * Hardened Application-level SWA-4.1 Workspace Store (Pre-Integration Audit Fixes 01-08 + UI-RETURN 4 Regressions).
 *
 * Strict data-isolation & concurrency guarantees:
 * - Issue 01: `dirtyDraftByTask`, `turnAuthByTask`, and `switchingToTaskId` freeze outgoing task writes during
 *   switch, isolate dirty edits & authorizations by `taskId`, reset auth on actual task switch, and restore
 *   the original task cleanly when loading the target fails.
 * - Issue 02: `pasteDraftByTask` isolates pending paste text/name/category/version per `taskId`, protects unsaved
 *   paste content via the unified navigation guard, and binds async upload/paste/parts callbacks to `origTaskId`.
 * - Issue 03: Captures `origTaskId`, `clientTurnId`, and `selectionSeq` before `/ask`; locks ALL sends on
 *   `origTaskId` while receipt is unconfirmed; immediately resets one-shot auth so `allow_export`/`allow_draft`
 *   cannot be silently reused; scopes errors strictly to `origTaskId`; provides explicit non-deadlocking recovery.
 * - Issue 04: `saveDirtyDraft` clears ONLY fields in `dirtyDraftByTask[origTaskId]` still equal to the submitted
 *   snapshot (preserving newer typing); `navGuardTokenRef` makes in-flight "Save & Continue" genuinely cancellable.
 * - Issue 05: First query from blank home migrates LIVE blank composer text after `POST /new`, checks stale
 *   selection before hijacking, and strips ONLY the submitted prefix so continued typing survives `/new` + `/ask`.
 * - Issue 06: Synchronous `inFlightCreateRef` mutex + `creatingTask` state prevent double `POST /new`; errors on
 *   blank/start pages surface via `errorByTask[BLANK_COMPOSER_KEY]`.
 * - Issue 08: Tracks `focusedTurnId` and delegates compare eligibility strictly to `evaluateCompareEvidence`.
 */

export interface SwaTurnAuth {
  publicSearch: boolean;
  allowDraft: boolean;
  draftFields: Field[];
  allowExport: boolean;
}

export interface SwaPasteDraft {
  open: boolean;
  name: string;
  text: string;
  category: Category;
  version: string;
}

export interface SwaTaskError {
  message: string;
  status?: number;
  code?: string;
  isRevConflict?: boolean;
  isNetworkOrTimeout?: boolean;
  operation?: SwaOperationKind;
  retryExportNumber?: number;
}

export interface SwaUnconfirmedTurnState {
  taskId: string;
  clientTurnId: string;
  submittedText: string;
  composerKeyAtSubmit: string;
  status: 'unknown' | 'not_found_after_check';
  checking: boolean;
  lastCheckedAt?: string;
}

export interface SwaConnectionStatus {
  phase: 'loading' | 'ready' | 'degraded' | 'offline';
  capabilities: Capabilities | null;
  errorMessage: string | null;
  errorCode?: string;
  errorStatus?: number;
}

export interface SwaTransferRefSnapshot {
  title: string;
  version: string;
  location: string;
  location_summary?: string | null;
  location_count?: number | null;
  quote?: string;
  grade: Ref['grade'];
  validAtTransfer: boolean;
}

export interface SwaTransferProvenance {
  targetTaskId: string;
  transferredAt: string;
  enterpriseId?: string | null;
  userId?: string | null;
  sourceTaskId: string;
  sourceTaskName: string;
  sourceTurnId: string;
  sourceQuestion: string;
  sourceAnswerSummary: string;
  sourceRefs: SwaTransferRefSnapshot[];
  pendingConditions: string[];
}

export interface UnsavedNavGuardPrompt {
  actionLabel: string;
  hasDraftChanges: boolean;
  hasPasteChanges: boolean;
}

interface PendingTurnRecord {
  taskId: string;
  clientTurnId: string;
  submittedText: string;
  composerKeyAtSubmit: string;
}

export const SWA_TRANSFER_TRACE_STORAGE_KEY = 'anxun_zhicha_swa_transfer_trace_v4';
const BLANK_COMPOSER_KEY = '__blank__';

const GENERIC_TASK_NAMES = new Set([
  '新法规查询',
  '新隐患核查任务',
  '新建咨询任务',
  '新建核查任务',
  '已知隐患登记',
  '疑似问题待核',
  '资料协同排查',
]);

function makeDefaultAuth(isQuery: boolean): SwaTurnAuth {
  return {
    publicSearch: isQuery,
    allowDraft: false,
    draftFields: [],
    allowExport: false,
  };
}

export function makeDefaultPasteDraft(): SwaPasteDraft {
  return {
    open: false,
    name: '',
    text: '',
    category: '现场记录',
    version: 'V1.0',
  };
}

interface SwaContextValue {
  isLiveBuild: boolean;
  /** Non-empty ONLY in `npm run dev:live` when Vite proxies `/inspection/api/*` to fixed `127.0.0.1:18106` */
  devProxyTarget: string;
  entitlements: ProductEntitlementSnapshot;
  swaSessionEnabled: boolean;
  retryEntitlements?: () => void;
  connection: SwaConnectionStatus;
  restoringUrlTask: boolean;
  unauthorizedTaskError: string | null;
  clearUnauthorizedTaskError: () => void;
  switchingToTaskId: string | null;
  creatingTask: boolean;
  refreshCapabilitiesAndState: (explicitTaskId?: string | null) => Promise<void>;

  /** Tasks & active task */
  tasks: TaskBrief[];
  activeTask: Task | null;
  library: { total: number; readable: number } | null;
  localDisplaySummaryByTask: Record<string, string>;
  /** Strictly verified task kinds (ONLY from server-loaded full tasks or trusted server metadata — NEVER guessed from titles!) */
  knownKindByTaskId: Record<string, 'query' | 'inspection'>;
  selectTask: (taskId: string | null) => Promise<void>;
  cancelPendingTransitions: () => void;
  startBlankQuery: () => void;
  createNewTask: (params: {
    name: string;
    context: Context;
    initialComposerText?: string;
  }) => Promise<Task | null>;
  refreshActiveTask: (forceAcceptRev?: boolean) => Promise<void>;

  /** A05 FIX: Coordinated single-listener mobile bottom sheet history helper */
  mobileSheetHistory: {
    pushIfMobile: (taskId: string | null) => void;
    popOnManualClose: () => void;
    clearWithoutPop: () => void;
    handlePopState: () => 'ignored' | 'closed_sheet' | 'pass_through';
  };

  /** Issue 03: Per-task unconfirmed turn receipt lock & explicit recovery */
  activeUnconfirmedTurn: SwaUnconfirmedTurnState | null;
  hasUnconfirmedPendingTurn: boolean;
  verifyUnconfirmedTurn: () => Promise<void>;
  abandonUnconfirmedTurnAndUnlock: () => void;

  /** Unified unsaved-edit navigation guard (covers BOTH dirty draft AND unsaved paste material!) */
  pendingNavGuard: UnsavedNavGuardPrompt | null;
  requestGuardedAction: (
    actionLabel: string,
    action: () => void | Promise<void>,
    onCancel?: () => void,
  ) => void;
  cancelUnsavedGuard: () => void;
  discardAndProceedUnsavedGuard: () => void;
  saveAndProceedUnsavedGuard: () => Promise<void>;

  /** Read-only transfer provenance (02-transfer, strictly scoped by enterprise + user + targetTaskId!) */
  activeTransferProvenance: SwaTransferProvenance | null;
  recordTransferProvenance: (provenance: SwaTransferProvenance) => void;

  /** Section 01: On-Demand Business Assistant Drawer (PC side drawer / Mobile bottom sheet; default closed!) & Legal Evidence Drawer */
  assistantOpen: boolean;
  setAssistantOpen: React.Dispatch<React.SetStateAction<boolean>>;
  queryEvidenceOpen: boolean;
  openQueryEvidence: (refCode?: string | null, turnId?: string | null) => void;
  closeQueryEvidence: () => void;
  focusedRefCode: string | null;
  setFocusedRefCode: (ref: string | null) => void;
  focusedTurnId: string | null;
  setFocusedTurnId: (turnId: string | null) => void;

  /** Per-Task Isolated Composer & Per-Turn Independent Authorization */
  composerText: string;
  setComposerText: (v: string) => void;
  turnAuth: SwaTurnAuth;
  setTurnAuth: React.Dispatch<React.SetStateAction<SwaTurnAuth>>;
  submittingAsk: boolean;
  stoppingTask: boolean;
  exportingWord: boolean;
  savingDraft: boolean;
  pastingMaterial: boolean;
  isLongWaitBusy: boolean;
  lastError: SwaTaskError | null;
  clearLastError: () => void;

  /** Per-Task Isolated Unsaved Local Draft Edits (Issues 01 & 04) */
  dirtyDraft: Partial<Record<Field, string>>;
  setDirtyDraftField: (field: Field, value: string) => void;
  clearDirtyDraft: () => void;
  hasDirtyDraft: boolean;

  /** Per-Task Isolated Unsaved Paste Form Draft (Issue 02) */
  pasteDraft: SwaPasteDraft;
  updatePasteDraft: (patch: Partial<SwaPasteDraft>) => void;
  clearPasteDraft: () => void;
  hasUnsavedPaste: boolean;

  /** Core SWA-4.1 Mutations */
  submitAsk: (opts?: {
    overrideQuestion?: string;
    autoCreateContext?: Context;
    forceReadOnly?: boolean;
  }) => Promise<boolean>;
  stopCurrentTask: () => Promise<void>;
  uploadFiles: (params: { category: Category; version: string; files: File[] }) => Promise<boolean>;
  pasteMaterial: (params: {
    name: string;
    text: string;
    category: Category;
    version: string;
  }) => Promise<boolean>;
  fetchAttachmentParts: (attachmentId: string) => Promise<SwaPartsResponse | null>;
  removeAttachment: (attachmentId: string) => Promise<boolean>;
  saveDirtyDraft: (explicitDelta?: Partial<Record<Field, string>>) => Promise<boolean>;
  decideProposals: (fields: Field[]) => Promise<boolean>;
  restoreVersion: (versionNumber: number) => Promise<boolean>;
  triggerManualExport: () => Promise<boolean>;
  downloadExport: (exportNumber: number) => Promise<boolean>;

  /** Fixture-only dev controls (always null in live build!) */
  fixtureController: SwaFixtureController | null;
  fixtureFaultMode: FixtureFaultMode;
  setFixtureFaultMode: (mode: FixtureFaultMode) => void;
  loadFixtureSample: (sampleId: string) => Promise<void>;
  seedFixtureDrillFiles: () => Promise<void>;
  resetFixtureWorkspace: () => void;
}

const SwaContext = createContext<SwaContextValue | null>(null);

function readTaskIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('task');
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export interface SwaProviderProps {
  children: React.ReactNode;
  /** Optional entitlement snapshot; defaults to live SWA-4.1 legacy_compat transition mode */
  entitlements?: ProductEntitlementSnapshot;
  /** Optional retry callback when formal entitlement loading fails (E01) */
  onRetryEntitlements?: () => void;
}

function loadTransferTraceMap(): Record<string, SwaTransferProvenance> {
  try {
    const raw = globalThis.localStorage?.getItem(SWA_TRANSFER_TRACE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, SwaTransferProvenance>;
    }
  } catch {
    /* ignore corrupt trace cache */
  }
  return {};
}

function persistTransferTraceMap(map: Record<string, SwaTransferProvenance>): void {
  try {
    globalThis.localStorage?.setItem(SWA_TRANSFER_TRACE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore quota errors */
  }
}

export const SwaProvider: React.FC<SwaProviderProps> = ({
  children,
  entitlements: incomingEntitlements,
  onRetryEntitlements,
}) => {
  const isLiveBuild =
    typeof __SWA_APP_MODE__ !== 'undefined' ? __SWA_APP_MODE__ === 'live' : false;
  const devProxyTarget =
    typeof __SWA_DEV_PROXY_TARGET__ !== 'undefined' ? __SWA_DEV_PROXY_TARGET__ : '';

  const entitlements = useMemo<ProductEntitlementSnapshot>(
    () => incomingEntitlements || createLegacyCompatEntitlements(),
    [incomingEntitlements],
  );
  const entitlementsRef = useRef<ProductEntitlementSnapshot>(entitlements);
  entitlementsRef.current = entitlements;
  const swaSessionEnabled = shouldInitializeSwaSession(entitlements);
  const entitlementScopeSig = buildEntitlementScopeSignature(entitlements);

  const transportRef = useRef<SwaTransport | null>(null);
  const fixtureCtrlRef = useRef<SwaFixtureController | null>(null);
  const [fixtureReady, setFixtureReady] = useState<boolean>(isLiveBuild);
  const [fixtureFaultMode, setFixtureFaultModeState] = useState<FixtureFaultMode>('none');

  const initialUrlTaskId = useRef<string | null>(readTaskIdFromUrl()).current;
  const [restoringUrlTask, setRestoringUrlTask] = useState<boolean>(
    Boolean(initialUrlTaskId && swaSessionEnabled),
  );
  const [unauthorizedTaskError, setUnauthorizedTaskError] = useState<string | null>(null);
  const [switchingToTaskId, setSwitchingToTaskId] = useState<string | null>(null);
  const [creatingTask, setCreatingTask] = useState<boolean>(false);

  const [connection, setConnection] = useState<SwaConnectionStatus>({
    phase: 'loading',
    capabilities: null,
    errorMessage: null,
  });

  const [tasks, setTasks] = useState<TaskBrief[]>([]);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [library, setLibrary] = useState<{ total: number; readable: number } | null>(null);
  const [localDisplaySummaryByTask, setLocalDisplaySummaryByTask] = useState<
    Record<string, string>
  >({});
  const [loadedKindByTaskId, setLoadedKindByTaskId] = useState<
    Record<string, 'query' | 'inspection'>
  >({});

  // Section 01-C: Perspective flip removed; business assistant opens on demand (default closed!)
  const [assistantOpen, setAssistantOpen] = useState<boolean>(false);
  const [focusedRefCode, setFocusedRefCode] = useState<string | null>(null);
  const [focusedTurnId, setFocusedTurnId] = useState<string | null>(null);

  // Progressive query evidence panel state per task
  const [evidenceOpenByTask, setEvidenceOpenByTask] = useState<Record<string, boolean>>({});
  const evidenceTouchedByUserRef = useRef<Record<string, boolean>>({});
  const autoOpenedCompareTurnRef = useRef<Record<string, string>>({});

  // STRICT PER-TASK ISOLATED STATE MAPS (Refs updated SYNCHRONOUSLY before setState so React 19 batching never leaves stale refs!)
  const [composerByTask, setComposerByTask] = useState<Record<string, string>>({});
  const composerByTaskRef = useRef<Record<string, string>>({});

  const [dirtyDraftByTask, setDirtyDraftByTask] = useState<
    Record<string, Partial<Record<Field, string>>>
  >({});
  const dirtyDraftByTaskRef = useRef<Record<string, Partial<Record<Field, string>>>>({});

  const [pasteDraftByTask, setPasteDraftByTask] = useState<Record<string, SwaPasteDraft>>({});
  const pasteDraftByTaskRef = useRef<Record<string, SwaPasteDraft>>({});

  const [turnAuthByTask, setTurnAuthByTask] = useState<Record<string, SwaTurnAuth>>({});
  const turnAuthByTaskRef = useRef<Record<string, SwaTurnAuth>>({});

  const [errorByTask, setErrorByTask] = useState<Record<string, SwaTaskError>>({});
  const [unconfirmedTurnsByTask, setUnconfirmedTurnsByTask] = useState<
    Record<string, SwaUnconfirmedTurnState>
  >({});
  const [savingDraftByTask, setSavingDraftByTask] = useState<Record<string, boolean>>({});
  const [pastingByTask, setPastingByTask] = useState<Record<string, boolean>>({});
  const [submittingAskByTask, setSubmittingAskByTask] = useState<Record<string, boolean>>({});

  // 02-transfer: Isolated read-only provenance records keyed by target task.id
  const [transferTraceMap, setTransferTraceMap] = useState<Record<string, SwaTransferProvenance>>(
    () => loadTransferTraceMap(),
  );

  // Cancellable unified unsaved-edit guard (Issues 02 & 04 + Section 01-D popstate cancel recovery)
  const [pendingNavGuard, setPendingNavGuard] = useState<UnsavedNavGuardPrompt | null>(null);
  const pendingNavActionRef = useRef<(() => void | Promise<void>) | null>(null);
  const pendingNavCancelRef = useRef<(() => void) | null>(null);
  const navGuardTokenRef = useRef<number>(0);

  const [stoppingTask, setStoppingTask] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [isLongWaitBusy, setIsLongWaitBusy] = useState(false);

  // Authoritative concurrency refs
  const activeTaskRef = useRef<Task | null>(null);
  activeTaskRef.current = activeTask;
  const activeTaskIdRef = useRef<string | null>(null);
  const desiredTaskIdRef = useRef<string | null>(initialUrlTaskId);
  const switchingToTaskIdRef = useRef<string | null>(null);
  const selectionSeqRef = useRef<number>(0);
  const activeRevRef = useRef<number>(0);
  const inFlightAskTasksRef = useRef<Record<string, boolean>>({});
  const inFlightSaveTasksRef = useRef<Record<string, boolean>>({});
  const inFlightPasteTasksRef = useRef<Record<string, boolean>>({});
  const inFlightCreateRef = useRef<boolean>(false);
  const inFlightExportRef = useRef<boolean>(false);
  const pendingTurnsRef = useRef<Record<string, PendingTurnRecord>>({});
  const pollTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);
  const mobileSheetHistoryActiveRef = useRef<boolean>(false);
  const mobileSheetIgnorePopCountRef = useRef<number>(0);

  const activeScopeKey = activeTask?.id || BLANK_COMPOSER_KEY;
  const composerText = composerByTask[activeScopeKey] ?? '';
  const dirtyDraft = useMemo(
    () => (activeTask ? dirtyDraftByTask[activeTask.id] || {} : {}),
    [activeTask, dirtyDraftByTask],
  );
  const pasteDraft = useMemo(
    () => (activeTask ? pasteDraftByTask[activeTask.id] || makeDefaultPasteDraft() : makeDefaultPasteDraft()),
    [activeTask, pasteDraftByTask],
  );
  const turnAuth = useMemo(() => {
    const existing = turnAuthByTask[activeScopeKey];
    if (existing) return existing;
    return makeDefaultAuth(!activeTask || activeTask.context.kind === 'query');
  }, [activeScopeKey, activeTask, turnAuthByTask]);
  const lastError = errorByTask[activeScopeKey] ?? null;
  const activeUnconfirmedTurn = activeTask ? unconfirmedTurnsByTask[activeTask.id] ?? null : null;
  const savingDraft = Boolean(activeTask && savingDraftByTask[activeTask.id]);
  const pastingMaterial = Boolean(activeTask && pastingByTask[activeTask.id]);
  const submittingAsk = Boolean(submittingAskByTask[activeScopeKey]);

  const queryEvidenceOpen = Boolean(activeTask && evidenceOpenByTask[activeTask.id]);

  // Scoped state helpers
  const setTaskError = useCallback((scopeKey: string, err: SwaTaskError | null) => {
    setErrorByTask((prev) => {
      if (!err) {
        if (!prev[scopeKey]) return prev;
        const next = { ...prev };
        delete next[scopeKey];
        return next;
      }
      return { ...prev, [scopeKey]: err };
    });
  }, []);

  const clearLastError = useCallback(() => {
    const key = activeTaskIdRef.current || BLANK_COMPOSER_KEY;
    setTaskError(key, null);
  }, [setTaskError]);

  const setTurnAuthForKey = useCallback((key: string, nextAuth: SwaTurnAuth) => {
    const next = { ...turnAuthByTaskRef.current, [key]: nextAuth };
    turnAuthByTaskRef.current = next;
    setTurnAuthByTask(next);
  }, []);

  const resetAuthToReadOnlyForKey = useCallback((key: string, publicSearch?: boolean) => {
    const cur = turnAuthByTaskRef.current[key];
    const nextAuth: SwaTurnAuth = {
      publicSearch: publicSearch !== undefined ? publicSearch : (cur?.publicSearch ?? true),
      allowDraft: false,
      draftFields: [],
      allowExport: false,
    };
    const next = { ...turnAuthByTaskRef.current, [key]: nextAuth };
    turnAuthByTaskRef.current = next;
    setTurnAuthByTask(next);
  }, []);

  const setTurnAuth: React.Dispatch<React.SetStateAction<SwaTurnAuth>> = useCallback(
    (updater) => {
      // Issue 01 FIX: Freeze authorization edits while switching to another task!
      if (switchingToTaskIdRef.current) return;
      const key = activeTaskIdRef.current || BLANK_COMPOSER_KEY;
      const curTask = activeTaskRef.current;
      const ent = entitlementsRef.current;
      const base =
        turnAuthByTaskRef.current[key] || makeDefaultAuth(!curTask || curTask.context.kind === 'query');
      const rawResolved = typeof updater === 'function' ? updater(base) : updater;
      // A02 FIX: Clamp write authorizations whenever inspection write permission is absent!
      const canMutate =
        Boolean(curTask && curTask.context.kind === 'inspection') &&
        ent.status === 'ready' &&
        ent.products.hazard &&
        ent.permissions.hazardWrite;
      const resolved: SwaTurnAuth = canMutate
        ? rawResolved
        : {
            publicSearch: rawResolved.publicSearch,
            allowDraft: false,
            draftFields: [],
            allowExport: false,
          };
      const next = { ...turnAuthByTaskRef.current, [key]: resolved };
      turnAuthByTaskRef.current = next;
      setTurnAuthByTask(next);
    },
    [],
  );

  // A02 FIX: Immediately strip draft/export turn authorizations when write permission is revoked or absent!
  useEffect(() => {
    if (entitlements.status === 'ready' && entitlements.products.hazard && entitlements.permissions.hazardWrite) {
      return;
    }
    const prevMap = turnAuthByTaskRef.current;
    let changed = false;
    const nextMap: Record<string, SwaTurnAuth> = {};
    for (const [k, v] of Object.entries(prevMap)) {
      if (v.allowDraft || v.allowExport || v.draftFields.length > 0) {
        changed = true;
        nextMap[k] = {
          publicSearch: v.publicSearch,
          allowDraft: false,
          draftFields: [],
          allowExport: false,
        };
      } else {
        nextMap[k] = v;
      }
    }
    if (changed) {
      turnAuthByTaskRef.current = nextMap;
      setTurnAuthByTask(nextMap);
    }
  }, [entitlements.status, entitlements.products.hazard, entitlements.permissions.hazardWrite]);

  const mobileSheetHistory = useMemo(
    () => ({
      pushIfMobile(taskId: string | null) {
        if (
          typeof window !== 'undefined' &&
          window.innerWidth < 1024 &&
          !mobileSheetHistoryActiveRef.current
        ) {
          try {
            window.history.pushState(
              { ...(window.history.state || {}), swaAssistantSheet: true, swaSheetTaskId: taskId },
              '',
              window.location.href,
            );
            mobileSheetHistoryActiveRef.current = true;
          } catch {
            /* ignore history errors */
          }
        }
      },
      popOnManualClose() {
        if (!mobileSheetHistoryActiveRef.current) return;
        mobileSheetHistoryActiveRef.current = false;
        if (typeof window !== 'undefined') {
          try {
            mobileSheetIgnorePopCountRef.current += 1;
            window.history.back();
          } catch {
            mobileSheetIgnorePopCountRef.current = Math.max(
              0,
              mobileSheetIgnorePopCountRef.current - 1,
            );
          }
        }
      },
      clearWithoutPop() {
        mobileSheetHistoryActiveRef.current = false;
      },
      handlePopState(): 'ignored' | 'closed_sheet' | 'pass_through' {
        if (mobileSheetIgnorePopCountRef.current > 0) {
          mobileSheetIgnorePopCountRef.current -= 1;
          return 'ignored';
        }
        if (mobileSheetHistoryActiveRef.current) {
          mobileSheetHistoryActiveRef.current = false;
          setAssistantOpen(false);
          return 'closed_sheet';
        }
        return 'pass_through';
      },
    }),
    [],
  );

  const openQueryEvidence = useCallback((refCode?: string | null, turnId?: string | null) => {
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    evidenceTouchedByUserRef.current[tid] = true;
    setEvidenceOpenByTask((prev) => ({ ...prev, [tid]: true }));
    if (refCode) setFocusedRefCode(refCode);
    if (turnId !== undefined) setFocusedTurnId(turnId);
  }, []);

  const closeQueryEvidence = useCallback(() => {
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    evidenceTouchedByUserRef.current[tid] = true;
    setEvidenceOpenByTask((prev) => ({ ...prev, [tid]: false }));
  }, []);

  const setComposerTextForKey = useCallback((key: string, value: string) => {
    if ((composerByTaskRef.current[key] ?? '') === value) return;
    const next = { ...composerByTaskRef.current, [key]: value };
    composerByTaskRef.current = next;
    setComposerByTask(next);
  }, []);

  const setComposerText = useCallback(
    (value: string) => {
      if (switchingToTaskIdRef.current) return;
      const key = activeTaskIdRef.current || BLANK_COMPOSER_KEY;
      setComposerTextForKey(key, value);
    },
    [setComposerTextForKey],
  );

  const recordTransferProvenance = useCallback((prov: SwaTransferProvenance) => {
    const ent = entitlementsRef.current;
    const scopedKey = buildScopedTransferKey(ent, prov.targetTaskId);
    const enriched: SwaTransferProvenance = {
      ...prov,
      enterpriseId: ent.enterpriseId,
      userId: ent.userId,
    };
    setTransferTraceMap((prev) => {
      const next = { ...prev, [scopedKey]: enriched };
      persistTransferTraceMap(next);
      return next;
    });
  }, []);

  const activeTransferProvenance = useMemo(() => {
    if (!activeTask) return null;
    const scopedKey = buildScopedTransferKey(entitlements, activeTask.id);
    const scoped = transferTraceMap[scopedKey];
    if (scoped) {
      // Strictly verify enterprise & user boundary (01-D)
      if (
        (scoped.enterpriseId ?? null) === (entitlements.enterpriseId ?? null) &&
        (scoped.userId ?? null) === (entitlements.userId ?? null)
      ) {
        return scoped;
      }
      return null;
    }
    // Legacy compatibility read fallback ONLY when in legacy_compat (never cross-enterprise in entitled mode!)
    if (entitlements.source === 'legacy_compat') {
      const legacy = transferTraceMap[activeTask.id];
      if (legacy && !legacy.enterpriseId && !legacy.userId) {
        return legacy;
      }
    }
    return null;
  }, [activeTask, entitlements, transferTraceMap]);

  const knownKindByTaskId = useMemo<Record<string, 'query' | 'inspection'>>(() => {
    // In fixture mode the scoped adapter owns full task contexts. After a refresh
    // the wire TaskBrief still has no kind, so restore the local index separately.
    const fixtureKinds = __SWA_APP_MODE__ === 'fixture'
      ? fixtureCtrlRef.current?.getScopedKinds(entitlementScopeSig)
      : undefined;
    return {
      ...(entitlements.trustedTaskKinds || {}),
      ...fixtureKinds,
      ...loadedKindByTaskId,
    };
  }, [entitlements.trustedTaskKinds, entitlementScopeSig, loadedKindByTaskId, tasks]);

  const clearUnauthorizedTaskError = useCallback(() => {
    setUnauthorizedTaskError(null);
  }, []);

  const clearPoller = useCallback(() => {
    if (pollTimerRef.current !== null) {
      globalThis.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const hasDirtyDraftForTask = useCallback((task: Task | null): boolean => {
    if (!task) return false;
    const d = dirtyDraftByTaskRef.current[task.id];
    if (!d) return false;
    return SWA_FIELDS.some((f) => d[f] !== undefined && d[f] !== task.draft[f]);
  }, []);

  const hasUnsavedPasteForTaskId = useCallback((taskId: string | null): boolean => {
    if (!taskId) return false;
    const p = pasteDraftByTaskRef.current[taskId];
    return Boolean(p && p.text.trim().length > 0);
  }, []);

  const hasDirtyDraft = useMemo(() => {
    if (!activeTask) return false;
    const d = dirtyDraftByTask[activeTask.id];
    if (!d) return false;
    return SWA_FIELDS.some((f) => d[f] !== undefined && d[f] !== activeTask.draft[f]);
  }, [activeTask, dirtyDraftByTask]);

  const hasUnsavedPaste = useMemo(() => {
    if (!activeTask) return false;
    const p = pasteDraftByTask[activeTask.id];
    return Boolean(p && p.text.trim().length > 0);
  }, [activeTask, pasteDraftByTask]);

  const handleApiErrorForScope = useCallback(
    (
      scopeKey: string,
      err: unknown,
      operation: SwaOperationKind = 'general',
      extra?: { retryExportNumber?: number },
    ): SwaClientError => {
      if (err instanceof SwaClientError) {
        const resolvedOp = err.operation || operation;
        const isBusyConflict =
          err.status === 409 &&
          (err.code === 'TASK_BUSY' || /任务正忙|正在处理|busy/i.test(err.message));
        setTaskError(scopeKey, {
          message: err.message,
          status: err.status,
          code: err.code,
          isRevConflict: (err.status === 409 && !isBusyConflict) || err.code === 'REV_CONFLICT',
          isNetworkOrTimeout: err.isNetworkOrTimeout,
          operation: resolvedOp,
          retryExportNumber: extra?.retryExportNumber,
        });
        return err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setTaskError(scopeKey, {
        message: msg,
        operation,
        retryExportNumber: extra?.retryExportNumber,
      });
      return new SwaClientError(msg, { operation });
    },
    [setTaskError],
  );

  /**
   * 10-cut-check & Issue 03 FIX: Reconcile any unconfirmed `client_turn_id` strictly against `task.id`.
   */
  const reconcileAcceptedTurn = useCallback(
    (task: Task): boolean => {
      const pending = pendingTurnsRef.current[task.id];
      if (!pending) return false;

      const currentText = composerByTaskRef.current[pending.composerKeyAtSubmit] ?? '';
      const check = evaluatePendingTurnReconciliation({
        pending,
        task,
        currentComposerText: currentText,
      });

      if (!check.accepted) return false;

      delete pendingTurnsRef.current[task.id];
      setUnconfirmedTurnsByTask((prev) => {
        if (!prev[task.id]) return prev;
        const next = { ...prev };
        delete next[task.id];
        return next;
      });

      if (check.nextComposerText !== null) {
        setComposerTextForKey(pending.composerKeyAtSubmit, check.nextComposerText);
      } else if (check.shouldClearComposer) {
        setComposerTextForKey(pending.composerKeyAtSubmit, '');
      }
      if (pending.composerKeyAtSubmit !== task.id) {
        const taskKeyText = composerByTaskRef.current[task.id] ?? '';
        const stripped = stripSubmittedPrefixFromComposer(taskKeyText, pending.submittedText);
        if (stripped !== null) {
          setComposerTextForKey(task.id, stripped);
        }
      }
      if (check.shouldResetAuth) {
        resetAuthToReadOnlyForKey(task.id);
        setErrorByTask((prev) => {
          const curErr = prev[task.id];
          if (
            curErr &&
            (curErr.status === 0 || curErr.code === 'NETWORK_ERROR' || curErr.code === 'TIMEOUT')
          ) {
            const next = { ...prev };
            delete next[task.id];
            return next;
          }
          return prev;
        });
      }
      return true;
    },
    [resetAuthToReadOnlyForKey, setComposerTextForKey],
  );

  // Track latest assistant turn & busy transitions per task so new turns automatically update focus
  // without wiping a user's explicit historical selection during idle polling!
  const lastKnownTurnSigByTaskRef = useRef<Record<string, string>>({});

  const updateDerivedTaskSignals = useCallback((t: Task) => {
    const latestAssistant = [...t.messages].reverse().find((m) => m.role === 'assistant');
    const lastMsg = t.messages.length > 0 ? t.messages[t.messages.length - 1] : null;
    const isPendingNewTurn = Boolean(t.busy && lastMsg && lastMsg.role === 'user');
    const turnSig = `${latestAssistant?.client_turn_id || 'none'}::${isPendingNewTurn ? 'pending' : 'settled'}`;
    const prevSig = lastKnownTurnSigByTaskRef.current[t.id];
    lastKnownTurnSigByTaskRef.current[t.id] = turnSig;
    if (prevSig !== undefined && prevSig !== turnSig && activeTaskIdRef.current === t.id) {
      setFocusedTurnId(null);
      setFocusedRefCode(null);
    }

    if (GENERIC_TASK_NAMES.has(t.name.trim())) {
      const firstUser = t.messages.find((m) => m.role === 'user' && m.text.trim());
      if (firstUser) {
        const summary =
          firstUser.text.trim().slice(0, 20) + (firstUser.text.trim().length > 20 ? '…' : '');
        setLocalDisplaySummaryByTask((prev) =>
          prev[t.id] === summary ? prev : { ...prev, [t.id]: summary },
        );
      }
    }

    // Issue 08 FIX: ONLY auto-open compare when the latest assistant message itself is a valid same-document compare turn!
    if (t.context.kind === 'query' && !evidenceTouchedByUserRef.current[t.id]) {
      const latestAssistant = [...t.messages].reverse().find((m) => m.role === 'assistant');
      if (
        latestAssistant &&
        autoOpenedCompareTurnRef.current[t.id] !== latestAssistant.client_turn_id
      ) {
        const cmp = evaluateCompareEvidence(t, latestAssistant.client_turn_id);
        if (cmp.isValidCompare) {
          autoOpenedCompareTurnRef.current[t.id] = latestAssistant.client_turn_id;
          setFocusedTurnId(latestAssistant.client_turn_id);
          setEvidenceOpenByTask((prev) => ({ ...prev, [t.id]: true }));
        }
      }
    }
  }, []);

  /**
   * Apply incoming server State safely with 10-late, rev monotonicity, and actual-switch auth reset!
   */
  const applyServerState = useCallback(
    (
      incoming: State,
      opts?: {
        selectIfReturned?: boolean;
        forceAcceptRev?: boolean;
        expectedSelectionSeq?: number;
        expectedTaskId?: string | null;
      },
    ) => {
      setTasks(incoming.tasks || []);
      if (incoming.library) {
        setLibrary(incoming.library);
      }

      // Always reconcile pending turn for incoming.task.id even if user already switched away!
      if (incoming.task) {
        reconcileAcceptedTurn(incoming.task);
      }

      if (opts?.expectedSelectionSeq !== undefined) {
        const ok = shouldApplySelectedTaskResponse({
          requestSeq: opts.expectedSelectionSeq,
          currentSelectionSeq: selectionSeqRef.current,
          requestedTaskId: opts.expectedTaskId ?? null,
          desiredTaskId: desiredTaskIdRef.current,
          returnedTaskId: incoming.task?.id ?? null,
        });
        if (!ok) {
          return;
        }
      }

      if (!incoming.task) {
        if (opts?.selectIfReturned) {
          activeTaskRef.current = null;
          activeTaskIdRef.current = null;
          desiredTaskIdRef.current = null;
          activeRevRef.current = 0;
          setActiveTask(null);
          setFocusedRefCode(null);
          setFocusedTurnId(null);
        }
        return;
      }

      const t = incoming.task;
      setLoadedKindByTaskId((prev) =>
        prev[t.id] === t.context.kind ? prev : { ...prev, [t.id]: t.context.kind },
      );

      // Section 01-A & 01-D: Verify server task against entitlements BEFORE rendering title/attachments/refs!
      const entCheck = reconcileLoadedTaskWithEntitlement(entitlementsRef.current, t);
      if (!entCheck.allowed) {
        activeTaskRef.current = null;
        activeTaskIdRef.current = null;
        desiredTaskIdRef.current = null;
        activeRevRef.current = 0;
        setActiveTask(null);
        setFocusedRefCode(null);
        setFocusedTurnId(null);
        setAssistantOpen(false);
        setUnauthorizedTaskError(
          entCheck.reason || '当前权限范围不允许访问该历史任务，已拦截并清理会话状态。',
        );
        return;
      }

      const prevTaskId = activeTaskIdRef.current;

      if (opts?.selectIfReturned) {
        const changedTask = prevTaskId !== t.id;
        activeTaskRef.current = t;
        activeTaskIdRef.current = t.id;
        desiredTaskIdRef.current = t.id;
        activeRevRef.current = t.rev;
        if (changedTask) {
          // Issue 01 FIX: Guarantee newly arrived target task starts with clean read-only authorization!
          resetAuthToReadOnlyForKey(t.id, t.context.kind === 'query');
          setFocusedRefCode(null);
          setFocusedTurnId(null);
          setUnauthorizedTaskError(null);
        }
        setActiveTask(t);
        updateDerivedTaskSignals(t);
        return;
      }

      if (activeTaskIdRef.current && t.id !== activeTaskIdRef.current) {
        return;
      }
      if (desiredTaskIdRef.current && t.id !== desiredTaskIdRef.current) {
        return;
      }
      if (
        !opts?.forceAcceptRev &&
        activeTaskIdRef.current === t.id &&
        t.rev < activeRevRef.current
      ) {
        return;
      }

      activeTaskRef.current = t;
      activeTaskIdRef.current = t.id;
      desiredTaskIdRef.current = t.id;
      activeRevRef.current = t.rev;
      setActiveTask(t);
      updateDerivedTaskSignals(t);
    },
    [reconcileAcceptedTurn, resetAuthToReadOnlyForKey, updateDerivedTaskSignals],
  );

  // Initialize transport
  useEffect(() => {
    let cancelled = false;
    if (isLiveBuild) {
      transportRef.current = createSwaHttpTransport();
      setFixtureReady(true);
    } else if (__SWA_APP_MODE__ === 'fixture') {
      void import('../dev/swaFixtureAdapter').then((mod) => {
        if (cancelled) return;
        const ctrl = mod.createSwaFixtureController({ persistInLocalStorage: true });
        const curEnt = entitlementsRef.current;
        ctrl.setScope(buildEntitlementScopeSignature(curEnt), curEnt.enterpriseId);
        fixtureCtrlRef.current = ctrl;
        transportRef.current = ctrl.transport;
        setFixtureReady(true);
      });
    } else {
      transportRef.current = createSwaHttpTransport();
      setFixtureReady(true);
    }
    return () => {
      cancelled = true;
    };
  }, [isLiveBuild]);

  const purgeAllScopedSessionData = useCallback(
    (opts?: { keepTasks?: boolean }) => {
      clearPoller();
      selectionSeqRef.current += 1;
      activeTaskRef.current = null;
      activeTaskIdRef.current = null;
      desiredTaskIdRef.current = null;
      activeRevRef.current = 0;
      switchingToTaskIdRef.current = null;
      setSwitchingToTaskId(null);
      pendingTurnsRef.current = {};
      evidenceTouchedByUserRef.current = {};
      autoOpenedCompareTurnRef.current = {};
      navGuardTokenRef.current += 1;
      pendingNavActionRef.current = null;
      pendingNavCancelRef.current = null;
      setPendingNavGuard(null);
      setActiveTask(null);
      if (!opts?.keepTasks) {
        setTasks([]);
        setLibrary(null);
        setLoadedKindByTaskId({});
      }
      setComposerByTask({});
      composerByTaskRef.current = {};
      setDirtyDraftByTask({});
      dirtyDraftByTaskRef.current = {};
      setPasteDraftByTask({});
      pasteDraftByTaskRef.current = {};
      setTurnAuthByTask({});
      turnAuthByTaskRef.current = {};
      setErrorByTask({});
      setUnconfirmedTurnsByTask({});
      setEvidenceOpenByTask({});
      setLocalDisplaySummaryByTask({});
      setFocusedRefCode(null);
      setFocusedTurnId(null);
      setAssistantOpen(false);
      mobileSheetHistory.clearWithoutPop();
    },
    [clearPoller, mobileSheetHistory],
  );

  const refreshCapabilitiesAndState = useCallback(
    async (explicitTaskId?: string | null) => {
      // Section 01-A & 01-D: NEVER fetch SWA capabilities or task history when SWA session is disallowed (e.g. C01 Risk-only, loading, error, unsubscribed)!
      if (!shouldInitializeSwaSession(entitlementsRef.current)) {
        setRestoringUrlTask(false);
        return;
      }
      const tr = transportRef.current;
      if (!tr) return;
      const requestedTaskId =
        explicitTaskId !== undefined
          ? explicitTaskId
          : activeTaskIdRef.current || readTaskIdFromUrl();
      const mySeq = ++selectionSeqRef.current;
      desiredTaskIdRef.current = requestedTaskId;
      setUnauthorizedTaskError(null);

      setConnection((prev) => ({ ...prev, phase: 'loading', errorMessage: null }));
      try {
        const rawCaps = await tr.getCapabilities();
        if (mySeq !== selectionSeqRef.current || !shouldInitializeSwaSession(entitlementsRef.current)) {
          return;
        }
        const checked = validateCapabilitiesContract(rawCaps, isLiveBuild);
        if (!checked.ok) {
          setConnection({
            phase: 'offline',
            capabilities: null,
            errorMessage: checked.error,
            errorCode: checked.code,
            errorStatus: 200,
          });
          setRestoringUrlTask(false);
          return;
        }
        const caps = checked.capabilities;
        setConnection({
          phase: caps.local_ready ? 'ready' : 'degraded',
          capabilities: caps,
          errorMessage: caps.local_ready
            ? null
            : '后端服务已连通，但本机模型尚未就绪（local_ready=false），发送问题可能返回 503。',
          errorCode: caps.local_ready ? undefined : 'MODEL_NOT_READY',
          errorStatus: undefined,
        });

        const st = await tr.getState(requestedTaskId);
        if (mySeq !== selectionSeqRef.current || !shouldInitializeSwaSession(entitlementsRef.current)) {
          return;
        }
        // If deep-link requested a specific taskId that the server did NOT return (404 / deleted / unauthorized)
        if (requestedTaskId && (!st.task || st.task.id !== requestedTaskId)) {
          setUnauthorizedTaskError('未找到该历史任务或当前账号无权查看，已安全退出该链接。');
        }
        applyServerState(st, {
          selectIfReturned: Boolean(st.task),
          forceAcceptRev: true,
          expectedSelectionSeq: mySeq,
          expectedTaskId: requestedTaskId,
        });
        setTaskError(requestedTaskId || BLANK_COMPOSER_KEY, null);
      } catch (err) {
        if (mySeq !== selectionSeqRef.current) return;
        const e = err instanceof SwaClientError ? err : new SwaClientError(String(err));
        if (requestedTaskId && (e.status === 403 || e.status === 404)) {
          setUnauthorizedTaskError(
            e.status === 403
              ? '当前账号无权查看该历史任务，已拦截访问。'
              : '链接对应的历史任务不存在或已被移除，已安全返回。',
          );
          try {
            const listOnly = await tr.getState(null);
            if (mySeq === selectionSeqRef.current) {
              setTasks(listOnly.tasks || []);
              if (listOnly.library) setLibrary(listOnly.library);
            }
          } catch {
            /* ignore fallback list fetch */
          }
          setRestoringUrlTask(false);
          return;
        }
        setConnection({
          phase: 'offline',
          capabilities: null,
          errorMessage: e.message,
          errorCode: e.code,
          errorStatus: e.status,
        });
      } finally {
        setRestoringUrlTask(false);
      }
    },
    [applyServerState, isLiveBuild, setTaskError],
  );

  // Track enterprise/user scope switches & permission revocations (01-A & 01-D)
  const prevScopeSigRef = useRef<string>(entitlementScopeSig);
  const hasInitializedSwaRef = useRef<boolean>(false);

  useEffect(() => {
    const scopeChanged = prevScopeSigRef.current !== entitlementScopeSig;
    prevScopeSigRef.current = entitlementScopeSig;

    if (fixtureReady && fixtureCtrlRef.current) {
      fixtureCtrlRef.current.setScope(entitlementScopeSig, entitlements.enterpriseId);
    }

    if (!swaSessionEnabled) {
      // Risk-only (C01), loading, error, or unsubscribed: immediately isolate/purge & NEVER fetch SWA!
      hasInitializedSwaRef.current = false;
      purgeAllScopedSessionData();
      setUnauthorizedTaskError(null);
      setRestoringUrlTask(false);
      setConnection({ phase: 'loading', capabilities: null, errorMessage: null });
      return;
    }

    if (scopeChanged) {
      // Enterprise or user changed: immediately clear old enterprise's drafts, composer, tasks, and re-init cleanly!
      purgeAllScopedSessionData();
      setUnauthorizedTaskError(null);
      hasInitializedSwaRef.current = false;
    } else if (activeTaskRef.current) {
      // Product subset revoked within same enterprise (e.g. hazard or legal turned off): immediately isolate restricted task!
      const check = reconcileLoadedTaskWithEntitlement(entitlements, activeTaskRef.current);
      if (!check.allowed) {
        purgeAllScopedSessionData({ keepTasks: true });
        setUnauthorizedTaskError(check.reason || '当前模块访问权限已收回，已关闭原页面并清理未发内容。');
      }
    }

    if (fixtureReady && !hasInitializedSwaRef.current) {
      hasInitializedSwaRef.current = true;
      void refreshCapabilitiesAndState(scopeChanged ? null : undefined);
    }
  }, [
    entitlementScopeSig,
    entitlements,
    fixtureReady,
    purgeAllScopedSessionData,
    refreshCapabilitiesAndState,
    swaSessionEnabled,
  ]);

  // Track genuine long wait (>15s continuous busy) without fabricating percentages or ETA
  useEffect(() => {
    setIsLongWaitBusy(false);
    if (!activeTask?.busy) return;
    const t = globalThis.setTimeout(() => setIsLongWaitBusy(true), 15000);
    return () => globalThis.clearTimeout(t);
  }, [activeTask?.id, activeTask?.busy]);

  // Single active poller while `activeTask?.busy === true`
  useEffect(() => {
    clearPoller();
    if (!activeTask?.busy || !transportRef.current) return;

    const targetId = activeTask.id;
    const capturedSeq = selectionSeqRef.current;
    let alive = true;

    const tick = async () => {
      if (
        !alive ||
        activeTaskIdRef.current !== targetId ||
        selectionSeqRef.current !== capturedSeq ||
        !transportRef.current
      ) {
        return;
      }
      try {
        const st = await transportRef.current.getState(targetId);
        if (
          !alive ||
          activeTaskIdRef.current !== targetId ||
          selectionSeqRef.current !== capturedSeq
        ) {
          return;
        }
        // Auto-clear recovered transient poll/connection error (Section 五.3)
        setErrorByTask((prev) => {
          const cur = prev[targetId];
          if (cur && (cur.isNetworkOrTimeout || cur.status === 0 || cur.operation === 'refresh')) {
            const next = { ...prev };
            delete next[targetId];
            return next;
          }
          return prev;
        });
        applyServerState(st, {
          expectedSelectionSeq: capturedSeq,
          expectedTaskId: targetId,
        });
        if (st.task && st.task.busy) {
          pollTimerRef.current = globalThis.setTimeout(tick, 1000);
        }
      } catch (err) {
        if (!alive || selectionSeqRef.current !== capturedSeq) return;
        handleApiErrorForScope(targetId, err, 'refresh');
        pollTimerRef.current = globalThis.setTimeout(tick, 1500);
      }
    };

    pollTimerRef.current = globalThis.setTimeout(tick, 900);
    return () => {
      alive = false;
      clearPoller();
    };
  }, [activeTask?.id, activeTask?.busy, applyServerState, clearPoller, handleApiErrorForScope]);

  const selectTask = useCallback(
    async (taskId: string | null) => {
      // Settled same-task click is a no-op; clicking back to currently displayed task while another switch is in-flight MUST cancel the slow switch (10-late + Issue 01)!
      if (
        taskId === activeTaskIdRef.current &&
        taskId === desiredTaskIdRef.current &&
        switchingToTaskIdRef.current === null
      ) {
        return;
      }
      clearPoller();
      const mySeq = ++selectionSeqRef.current;
      desiredTaskIdRef.current = taskId;

      if (!taskId) {
        switchingToTaskIdRef.current = null;
        setSwitchingToTaskId(null);
        activeTaskRef.current = null;
        activeTaskIdRef.current = null;
        activeRevRef.current = 0;
        setActiveTask(null);
        setFocusedRefCode(null);
        setFocusedTurnId(null);
        setAssistantOpen(false);
        resetAuthToReadOnlyForKey(BLANK_COMPOSER_KEY, true);
        return;
      }

      if (!shouldInitializeSwaSession(entitlementsRef.current)) {
        return;
      }

      // If clicking back to the ALREADY-LOADED current task (e.g., A -> B(slow) -> A):
      // Immediately unfreeze A and supersede B's in-flight request!
      if (taskId === activeTaskIdRef.current && activeTaskRef.current?.id === taskId) {
        switchingToTaskIdRef.current = null;
        setSwitchingToTaskId(null);
        setTaskError(taskId, null);
      } else {
        // Issue 01 FIX: Freeze outgoing task writes while target task loads!
        switchingToTaskIdRef.current = taskId;
        setSwitchingToTaskId(taskId);
      }

      const tr = transportRef.current;
      if (!tr) {
        switchingToTaskIdRef.current = null;
        setSwitchingToTaskId(null);
        return;
      }
      const capturedScopeSig = buildEntitlementScopeSignature(entitlementsRef.current);
      try {
        const st = await tr.getState(taskId);
        if (
          mySeq !== selectionSeqRef.current ||
          buildEntitlementScopeSignature(entitlementsRef.current) !== capturedScopeSig
        ) {
          return;
        }
        switchingToTaskIdRef.current = null;
        setSwitchingToTaskId(null);
        setTaskError(taskId, null);
        if (!st.task || st.task.id !== taskId) {
          activeTaskRef.current = null;
          activeTaskIdRef.current = null;
          desiredTaskIdRef.current = null;
          activeRevRef.current = 0;
          setActiveTask(null);
          setAssistantOpen(false);
          setUnauthorizedTaskError('未找到该历史任务或当前企业/账号无权查看，已拦截访问。');
          return;
        }
        applyServerState(st, {
          selectIfReturned: true,
          forceAcceptRev: true,
          expectedSelectionSeq: mySeq,
          expectedTaskId: taskId,
        });
      } catch (err) {
        if (
          mySeq === selectionSeqRef.current &&
          buildEntitlementScopeSignature(entitlementsRef.current) === capturedScopeSig
        ) {
          const e = err instanceof SwaClientError ? err : new SwaClientError(String(err));
          if (e.status === 403 || e.status === 404) {
            // A01 FIX: Reject cross-enterprise or unauthorized task without revealing stale content!
            activeTaskRef.current = null;
            activeTaskIdRef.current = null;
            desiredTaskIdRef.current = null;
            activeRevRef.current = 0;
            switchingToTaskIdRef.current = null;
            setSwitchingToTaskId(null);
            setActiveTask(null);
            setAssistantOpen(false);
            setUnauthorizedTaskError(
              e.status === 403
                ? e.message || '该历史任务不属于当前企业或账号权限范围，已拦截访问。'
                : '该历史任务不存在或不属于当前企业范围，已安全返回。',
            );
            return;
          }
          // Issue 01 FIX: Target load failed -> restore desiredTaskId to the still-displayed original task and unfreeze it!
          const fallbackId = activeTaskIdRef.current;
          desiredTaskIdRef.current = fallbackId;
          switchingToTaskIdRef.current = null;
          setSwitchingToTaskId(null);
          handleApiErrorForScope(fallbackId || BLANK_COMPOSER_KEY, err, 'switch');
        }
      }
    },
    [applyServerState, clearPoller, handleApiErrorForScope, resetAuthToReadOnlyForKey, setTaskError],
  );

  // A06 FIX: Explicit transition cancellation even when activeTask === null (aborts in-flight blank /new!)
  const cancelPendingTransitions = useCallback(() => {
    clearPoller();
    selectionSeqRef.current += 1;
    if (!activeTaskIdRef.current) {
      desiredTaskIdRef.current = null;
    }
    switchingToTaskIdRef.current = null;
    setSwitchingToTaskId(null);
  }, [clearPoller]);

  const startBlankQuery = useCallback(() => {
    const cur = activeTaskRef.current;
    if (cur && cur.context.kind === 'query' && cur.messages.length === 0) {
      return;
    }
    setComposerTextForKey(BLANK_COMPOSER_KEY, '');
    setTaskError(BLANK_COMPOSER_KEY, null);
    void selectTask(null);
  }, [selectTask, setComposerTextForKey, setTaskError]);

  const createNewTask = useCallback(
    async (params: {
      name: string;
      context: Context;
      initialComposerText?: string;
    }): Promise<Task | null> => {
      const ent = entitlementsRef.current;
      const originErrorKey = activeTaskIdRef.current || BLANK_COMPOSER_KEY;
      // Section 01-A: Enforce product & create permission BEFORE firing POST /new!
      if (params.context.kind === 'inspection') {
        if (!ent.products.hazard || !ent.permissions.hazardCreate || ent.status !== 'ready') {
          setTaskError(originErrorKey, {
            message: '当前角色无隐患核查创建权限，无法新建核查任务。',
            status: 403,
            code: 'FORBIDDEN',
            operation: 'create',
          });
          return null;
        }
      } else if (params.context.kind === 'query') {
        if (!ent.products.legal || !ent.permissions.legalQuery || ent.status !== 'ready') {
          setTaskError(originErrorKey, {
            message: '当前角色未开通法规查询权限，无法发起法规查询。',
            status: 403,
            code: 'FORBIDDEN',
            operation: 'create',
          });
          return null;
        }
      }
      const tr = transportRef.current;
      // Issue 06 FIX: Synchronous mutex prevents double-click duplicate POST /new!
      if (!tr || inFlightCreateRef.current || switchingToTaskIdRef.current) return null;
      inFlightCreateRef.current = true;
      setCreatingTask(true);
      clearPoller();
      const mySeq = ++selectionSeqRef.current;
      const capturedScopeSig = buildEntitlementScopeSignature(ent);
      setTaskError(originErrorKey, null);
      try {
        const st = await tr.createTask({ name: params.name, context: params.context });
        if (buildEntitlementScopeSignature(entitlementsRef.current) !== capturedScopeSig) {
          return null;
        }
        if (mySeq !== selectionSeqRef.current) {
          setTasks(st.tasks || []);
          return null;
        }
        const createdId = st.task?.id ?? null;
        desiredTaskIdRef.current = createdId;
        if (createdId) {
          // 08-switch: New task starts cleanly empty (or with explicit preset strictly scoped to THIS new task)
          setComposerTextForKey(createdId, params.initialComposerText || '');
          setTurnAuthForKey(createdId, makeDefaultAuth(params.context.kind === 'query'));
        }
        setFocusedRefCode(null);
        setFocusedTurnId(null);
        applyServerState(st, {
          selectIfReturned: true,
          forceAcceptRev: true,
          expectedSelectionSeq: mySeq,
          expectedTaskId: createdId,
        });
        return st.task;
      } catch (err) {
        if (mySeq === selectionSeqRef.current) {
          handleApiErrorForScope(originErrorKey, err, 'create');
        }
        return null;
      } finally {
        inFlightCreateRef.current = false;
        setCreatingTask(false);
      }
    },
    [
      applyServerState,
      clearPoller,
      handleApiErrorForScope,
      setComposerTextForKey,
      setTaskError,
      setTurnAuthForKey,
    ],
  );

  const refreshActiveTask = useCallback(
    async (forceAcceptRev = true) => {
      const tr = transportRef.current;
      const tid = activeTaskIdRef.current;
      const capturedSeq = selectionSeqRef.current;
      if (!tr || switchingToTaskIdRef.current) return;
      try {
        const st = await tr.getState(tid);
        applyServerState(st, {
          selectIfReturned: Boolean(tid),
          forceAcceptRev,
          expectedSelectionSeq: capturedSeq,
          expectedTaskId: tid,
        });
        if (capturedSeq === selectionSeqRef.current) {
          setTaskError(tid || BLANK_COMPOSER_KEY, null);
        }
      } catch (err) {
        if (capturedSeq === selectionSeqRef.current) {
          handleApiErrorForScope(tid || BLANK_COMPOSER_KEY, err, 'refresh');
        }
      }
    },
    [applyServerState, handleApiErrorForScope, setTaskError],
  );

  /**
   * Issue 03 FIX: Explicitly verify receipt of an unconfirmed turn strictly on `origTaskId`.
   * - Never assumes a single "not seen" means rejected!
   * - If network fails again, stays retryable (no deadlock).
   * - If seen on server, reconciles cleanly (strips sent prefix, keeps follow-up, auth already read-only).
   */
  const verifyUnconfirmedTurn = useCallback(async () => {
    const tr = transportRef.current;
    const origTaskId = activeTaskIdRef.current;
    if (!tr || !origTaskId || switchingToTaskIdRef.current) return;
    const pending = pendingTurnsRef.current[origTaskId];
    if (!pending) return;

    const capturedSeq = selectionSeqRef.current;
    setUnconfirmedTurnsByTask((prev) =>
      prev[origTaskId] ? { ...prev, [origTaskId]: { ...prev[origTaskId], checking: true } } : prev,
    );
    try {
      const st = await tr.getState(origTaskId);
      const accepted = st.task ? reconcileAcceptedTurn(st.task) : false;
      applyServerState(st, {
        selectIfReturned: false,
        forceAcceptRev: true,
        expectedSelectionSeq: capturedSeq,
        expectedTaskId: origTaskId,
      });
      if (!accepted && pendingTurnsRef.current[origTaskId]) {
        // Server responded 200 but did NOT show client_turn_id yet: DO NOT silently assume rejected!
        setUnconfirmedTurnsByTask((prev) =>
          prev[origTaskId]
            ? {
                ...prev,
                [origTaskId]: {
                  ...prev[origTaskId],
                  checking: false,
                  status: 'not_found_after_check',
                  lastCheckedAt: new Date().toISOString(),
                },
              }
            : prev,
        );
      }
    } catch (err) {
      handleApiErrorForScope(origTaskId, err, 'refresh');
      setUnconfirmedTurnsByTask((prev) =>
        prev[origTaskId] ? { ...prev, [origTaskId]: { ...prev[origTaskId], checking: false } } : prev,
      );
    }
  }, [applyServerState, handleApiErrorForScope, reconcileAcceptedTurn]);

  /**
   * Issue 03 FIX: Explicit user-confirmed unlock ONLY after checking receipt, forcibly resetting auth to read-only.
   */
  const abandonUnconfirmedTurnAndUnlock = useCallback(() => {
    const origTaskId = activeTaskIdRef.current;
    if (!origTaskId) return;
    delete pendingTurnsRef.current[origTaskId];
    setUnconfirmedTurnsByTask((prev) => {
      if (!prev[origTaskId]) return prev;
      const next = { ...prev };
      delete next[origTaskId];
      return next;
    });
    resetAuthToReadOnlyForKey(origTaskId);
    setTaskError(origTaskId, null);
  }, [resetAuthToReadOnlyForKey, setTaskError]);

  const submitAsk = useCallback(
    async (opts?: {
      overrideQuestion?: string;
      autoCreateContext?: Context;
      forceReadOnly?: boolean;
    }): Promise<boolean> => {
      const tr = transportRef.current;
      // Issue 01 FIX: Never submit while switching to another task or when unauthorized!
      const ent = entitlementsRef.current;
      if (!tr || switchingToTaskIdRef.current || !shouldInitializeSwaSession(ent)) return false;

      const curActive = activeTaskRef.current;
      const origScopeKey = curActive ? curActive.id : BLANK_COMPOSER_KEY;

      // Enforce per-kind entitlement before auto-creating or asking
      const targetKind = curActive ? curActive.context.kind : (opts?.autoCreateContext?.kind ?? 'query');
      if (targetKind === 'query' && (!ent.products.legal || !ent.permissions.legalQuery)) {
        setTaskError(origScopeKey, {
          message: '当前账号未开通法规查询权限，无法提交提问。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'ask',
        });
        return false;
      }
      if (targetKind === 'inspection' && !ent.products.hazard) {
        setTaskError(origScopeKey, {
          message: '当前账号未开通隐患排查治理权限，无法在该任务中提问。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'ask',
        });
        return false;
      }

      // Issue 01 FIX: Verify task identity matches desired target
      if (curActive && (curActive.id !== activeTaskIdRef.current || curActive.id !== desiredTaskIdRef.current)) {
        return false;
      }

      // Issue 03 FIX: HARD-LOCK ALL sends on a task with an unconfirmed pending turn!
      if (curActive && pendingTurnsRef.current[curActive.id]) {
        setTaskError(curActive.id, {
          message: '当前任务上一轮提问尚未确认服务端收件，已锁定发送；请先点击「核对收件状态」。',
        });
        return false;
      }

      // Prevent duplicate concurrent submissions on the same task/blank scope
      if (inFlightAskTasksRef.current[origScopeKey]) return false;

      const snapshotRaw = composerByTaskRef.current[origScopeKey] ?? '';
      const submittedText = (opts?.overrideQuestion ?? snapshotRaw).trim();
      if (!submittedText) return false;

      // Capture exact per-task auth snapshot BEFORE any async boundary (Issues 01 & 03)
      const capturedAuth: SwaTurnAuth =
        turnAuthByTaskRef.current[origScopeKey] ||
        makeDefaultAuth(!curActive || curActive.context.kind === 'query');

      const submitSelectionSeq = selectionSeqRef.current;
      const capturedScopeSig = buildEntitlementScopeSignature(ent);
      inFlightAskTasksRef.current[origScopeKey] = true;
      setSubmittingAskByTask((prev) => ({ ...prev, [origScopeKey]: true }));
      setTaskError(origScopeKey, null);

      let targetTask: Task | null = curActive;
      let targetTaskId: string | null = curActive?.id ?? null;
      let composerKeyAtSubmit = origScopeKey;
      let capturedSeqForAsk = submitSelectionSeq;

      try {
        // Issue 05 & A06 FIX: Auto-create from blank query without losing continued typing OR hijacking if user switched!
        if (!targetTask) {
          if (inFlightCreateRef.current) return false;
          inFlightCreateRef.current = true;
          setCreatingTask(true);
          let created: State;
          try {
            const ctx: Context = opts?.autoCreateContext || {
              kind: 'query',
              enterprise_id: ent.source === 'entitled' ? ent.enterpriseId : null,
              case_id: null,
              item_id: null,
              condition_version: null,
            };
            if (ent.source === 'entitled' && ent.enterpriseId && !ctx.enterprise_id) {
              ctx.enterprise_id = ent.enterpriseId;
            }
            created = await tr.createTask({
              name: submittedText.slice(0, 18) + (submittedText.length > 18 ? '…' : ''),
              context: ctx,
            });
          } finally {
            inFlightCreateRef.current = false;
            setCreatingTask(false);
          }

          // A01 & A06 FIX: If enterprise changed OR user navigated away while POST /new was in-flight, DO NOT hijack or send /ask!
          if (buildEntitlementScopeSignature(entitlementsRef.current) !== capturedScopeSig) {
            return false;
          }
          if (selectionSeqRef.current !== submitSelectionSeq || desiredTaskIdRef.current !== null) {
            setTasks(created.tasks || []);
            return false;
          }

          const createdId = created.task?.id ?? null;
          if (!createdId || !created.task) {
            throw new SwaClientError('无法建立会话任务，请检查服务连接。');
          }

          // Issue 05 FIX: Migrate LIVE blank composer text (preserving characters typed during slow /new!)
          if (opts?.overrideQuestion === undefined) {
            const liveBlankText = composerByTaskRef.current[BLANK_COMPOSER_KEY] ?? '';
            setComposerTextForKey(createdId, liveBlankText);
            setComposerTextForKey(BLANK_COMPOSER_KEY, '');
            composerKeyAtSubmit = createdId;
          }

          const newSeq = ++selectionSeqRef.current;
          capturedSeqForAsk = newSeq;
          desiredTaskIdRef.current = createdId;
          applyServerState(created, {
            selectIfReturned: true,
            forceAcceptRev: true,
            expectedSelectionSeq: newSeq,
            expectedTaskId: createdId,
          });
          targetTask = created.task;
          targetTaskId = createdId;
          inFlightAskTasksRef.current[createdId] = true;
          setSubmittingAskByTask((prev) => ({ ...prev, [createdId]: true }));
        }

        if (!targetTask || !targetTaskId) {
          throw new SwaClientError('无法建立会话任务，请检查服务连接。');
        }

        const liveEnt = entitlementsRef.current;
        const isQueryOnly = targetTask.context.kind === 'query' || Boolean(opts?.forceReadOnly);
        // A02 FIX: Re-verify live write permission immediately before firing /ask so revoked auth NEVER leaks!
        const canMutateThisTurn =
          !isQueryOnly &&
          liveEnt.status === 'ready' &&
          liveEnt.products.hazard &&
          liveEnt.permissions.hazardWrite;
        const turnId = generateClientTurnId();

        pendingTurnsRef.current[targetTaskId] = {
          taskId: targetTaskId,
          clientTurnId: turnId,
          submittedText,
          composerKeyAtSubmit:
            opts?.overrideQuestion === undefined ? composerKeyAtSubmit : '__override__',
        };

        const payload: Ask = {
          task: targetTaskId,
          rev: targetTask.rev,
          client_turn_id: turnId,
          question: submittedText,
          model: 'local',
          public: capturedAuth.publicSearch,
          allow_draft: canMutateThisTurn ? capturedAuth.allowDraft : false,
          draft_fields:
            canMutateThisTurn && capturedAuth.allowDraft ? [...capturedAuth.draftFields] : [],
          allow_export: canMutateThisTurn ? capturedAuth.allowExport : false,
        };

        const nextState = await tr.ask(payload);

        // Apply state strictly guarded by original taskId & selectionSeq
        applyServerState(nextState, {
          expectedSelectionSeq: capturedSeqForAsk,
          expectedTaskId: targetTaskId,
        });

        // Clean pending turn & strip ONLY submittedText prefix from LIVE composer text (preserving continued typing!)
        delete pendingTurnsRef.current[targetTaskId];
        setUnconfirmedTurnsByTask((prev) => {
          if (!prev[targetTaskId!]) return prev;
          const next = { ...prev };
          delete next[targetTaskId!];
          return next;
        });

        if (opts?.overrideQuestion === undefined) {
          const liveText = composerByTaskRef.current[composerKeyAtSubmit] ?? '';
          const stripped = stripSubmittedPrefixFromComposer(liveText, submittedText);
          if (stripped !== null) {
            setComposerTextForKey(composerKeyAtSubmit, stripped);
          }
        }
        resetAuthToReadOnlyForKey(targetTaskId, capturedAuth.publicSearch);
        return true;
      } catch (err) {
        const errScope = targetTaskId || origScopeKey;
        const e = handleApiErrorForScope(errScope, err, 'ask');

        // Issue 03 FIX: Always reconcile against ORIGINAL `targetTaskId` — NEVER `activeTaskIdRef.current`!
        if (e.isNetworkOrTimeout && targetTaskId) {
          // Immediately reset one-shot authorization on origTaskId so allow_export/allow_draft can NEVER be reused!
          resetAuthToReadOnlyForKey(targetTaskId, capturedAuth.publicSearch);

          const pendingRec = pendingTurnsRef.current[targetTaskId];
          if (pendingRec) {
            setUnconfirmedTurnsByTask((prev) => ({
              ...prev,
              [targetTaskId!]: {
                taskId: targetTaskId!,
                clientTurnId: pendingRec.clientTurnId,
                submittedText: pendingRec.submittedText,
                composerKeyAtSubmit: pendingRec.composerKeyAtSubmit,
                status: 'unknown',
                checking: true,
              },
            }));
          }

          try {
            const recovered = await tr.getState(targetTaskId);
            const accepted = recovered.task ? reconcileAcceptedTurn(recovered.task) : false;
            applyServerState(recovered, {
              forceAcceptRev: true,
              expectedSelectionSeq: capturedSeqForAsk,
              expectedTaskId: targetTaskId,
            });
            if (!accepted && pendingTurnsRef.current[targetTaskId]) {
              setUnconfirmedTurnsByTask((prev) =>
                prev[targetTaskId!]
                  ? {
                      ...prev,
                      [targetTaskId!]: {
                        ...prev[targetTaskId!],
                        checking: false,
                        status: 'not_found_after_check',
                        lastCheckedAt: new Date().toISOString(),
                      },
                    }
                  : prev,
              );
            }
          } catch {
            // /state check also failed -> stay in 'unknown' with checking=false so user can re-check without deadlock!
            setUnconfirmedTurnsByTask((prev) =>
              prev[targetTaskId!]
                ? {
                    ...prev,
                    [targetTaskId!]: {
                      ...prev[targetTaskId!],
                      checking: false,
                      status: 'unknown',
                    },
                  }
                : prev,
            );
          }
        } else if (targetTaskId && !e.isNetworkOrTimeout) {
          // Definitive server HTTP rejection (400/403/409/503) — turn was NOT accepted
          delete pendingTurnsRef.current[targetTaskId];
          setUnconfirmedTurnsByTask((prev) => {
            if (!prev[targetTaskId!]) return prev;
            const next = { ...prev };
            delete next[targetTaskId!];
            return next;
          });
        }
        return false;
      } finally {
        delete inFlightAskTasksRef.current[origScopeKey];
        if (targetTaskId) delete inFlightAskTasksRef.current[targetTaskId];
        setSubmittingAskByTask((prev) => {
          const next = { ...prev };
          delete next[origScopeKey];
          if (targetTaskId) delete next[targetTaskId];
          return next;
        });
      }
    },
    [
      applyServerState,
      handleApiErrorForScope,
      reconcileAcceptedTurn,
      resetAuthToReadOnlyForKey,
      setComposerTextForKey,
      setTaskError,
    ],
  );

  const stopCurrentTask = useCallback(async () => {
    const tr = transportRef.current;
    const task = activeTaskRef.current;
    if (!tr || !task || switchingToTaskIdRef.current) return;
    const tid = task.id;
    const capturedSeq = selectionSeqRef.current;
    setStoppingTask(true);
    try {
      const st = await tr.stop({ task: tid, rev: task.rev });
      applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
      if (st.task?.busy) {
        const refreshed = await tr.getState(tid);
        applyServerState(refreshed, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
      }
    } catch (err) {
      handleApiErrorForScope(tid, err, 'stop');
    } finally {
      setStoppingTask(false);
    }
  }, [applyServerState, handleApiErrorForScope]);

  const uploadFiles = useCallback(
    async (params: { category: Category; version: string; files: File[] }): Promise<boolean> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      const ent = entitlementsRef.current;
      if (!tr || !task || switchingToTaskIdRef.current) return false;
      if (
        task.context.kind === 'inspection' &&
        (ent.status !== 'ready' || !ent.products.hazard || !ent.permissions.hazardWrite)
      ) {
        setTaskError(task.id, {
          message: '当前角色为只读权限，无隐患核查资料上传权限。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'upload',
        });
        return false;
      }
      if (task.id !== activeTaskIdRef.current || task.id !== desiredTaskIdRef.current) return false;
      const check = validateUploadBatch(params.files, task.attachments.length);
      if (!check.ok) {
        setTaskError(task.id, { message: check.error, status: 400, operation: 'upload' });
        return false;
      }
      const tid = task.id;
      const capturedSeq = selectionSeqRef.current;
      setTaskError(tid, null);
      try {
        const st = await tr.upload({
          task: tid,
          rev: task.rev,
          category: params.category,
          version: params.version,
          files: params.files,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        return true;
      } catch (err) {
        handleApiErrorForScope(tid, err, 'upload');
        return false;
      }
    },
    [applyServerState, handleApiErrorForScope, setTaskError],
  );

  // Issue 02 FIX: Per-task isolated paste draft helpers (synchronous ref sync!)
  const updatePasteDraft = useCallback((patch: Partial<SwaPasteDraft>) => {
    if (switchingToTaskIdRef.current) return;
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    const cur = pasteDraftByTaskRef.current[tid] || makeDefaultPasteDraft();
    const next = { ...pasteDraftByTaskRef.current, [tid]: { ...cur, ...patch } };
    pasteDraftByTaskRef.current = next;
    setPasteDraftByTask(next);
  }, []);

  const clearPasteDraftForTaskId = useCallback((tid: string) => {
    if (!pasteDraftByTaskRef.current[tid]) return;
    const next = { ...pasteDraftByTaskRef.current };
    delete next[tid];
    pasteDraftByTaskRef.current = next;
    setPasteDraftByTask(next);
  }, []);

  const clearPasteDraft = useCallback(() => {
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    clearPasteDraftForTaskId(tid);
  }, [clearPasteDraftForTaskId]);

  const pasteMaterial = useCallback(
    async (params: {
      name: string;
      text: string;
      category: Category;
      version: string;
    }): Promise<boolean> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      const ent = entitlementsRef.current;
      // Issue 01, 02 & A02 FIX: Bind strictly to active task, block during switch, and enforce hazardWrite!
      if (!tr || !task || switchingToTaskIdRef.current) return false;
      if (
        task.context.kind === 'inspection' &&
        (ent.status !== 'ready' || !ent.products.hazard || !ent.permissions.hazardWrite)
      ) {
        setTaskError(task.id, {
          message: '当前角色为只读权限，禁止新增或粘贴核查资料。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'paste',
        });
        return false;
      }
      if (task.id !== activeTaskIdRef.current || task.id !== desiredTaskIdRef.current) return false;
      const tid = task.id;
      if (inFlightPasteTasksRef.current[tid]) return false;
      if (!params.text.trim()) {
        setTaskError(tid, { message: '粘贴内容不能为空。', status: 400, operation: 'paste' });
        return false;
      }

      const submittedTextSnapshot = params.text;
      const capturedSeq = selectionSeqRef.current;
      inFlightPasteTasksRef.current[tid] = true;
      setPastingByTask((prev) => ({ ...prev, [tid]: true }));
      setTaskError(tid, null);
      try {
        const st = await tr.paste({
          task: tid,
          rev: task.rev,
          name: params.name,
          text: submittedTextSnapshot,
          category: params.category,
          version: params.version,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        // Clear paste draft strictly for `tid` synchronously ONLY if user hasn't typed different text during save!
        const curPaste = pasteDraftByTaskRef.current[tid];
        if (curPaste && curPaste.text === submittedTextSnapshot) {
          const next = { ...pasteDraftByTaskRef.current };
          delete next[tid];
          pasteDraftByTaskRef.current = next;
          setPasteDraftByTask(next);
        }
        return true;
      } catch (err) {
        handleApiErrorForScope(tid, err, 'paste');
        return false;
      } finally {
        delete inFlightPasteTasksRef.current[tid];
        setPastingByTask((prev) => {
          const next = { ...prev };
          delete next[tid];
          return next;
        });
      }
    },
    [applyServerState, handleApiErrorForScope, setTaskError],
  );

  const fetchAttachmentParts = useCallback(
    async (attachmentId: string): Promise<SwaPartsResponse | null> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      if (!tr || !task || switchingToTaskIdRef.current) return null;
      const tid = task.id;
      const capturedSeq = selectionSeqRef.current;
      try {
        const res = await tr.getParts(tid, attachmentId);
        // Issue 02 FIX: Discard late parts response if user switched away from `tid`!
        if (activeTaskIdRef.current !== tid || selectionSeqRef.current !== capturedSeq) {
          return null;
        }
        return res;
      } catch (err) {
        handleApiErrorForScope(tid, err, 'parts');
        return null;
      }
    },
    [handleApiErrorForScope],
  );

  const removeAttachment = useCallback(
    async (attachmentId: string): Promise<boolean> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      const ent = entitlementsRef.current;
      if (!tr || !task || switchingToTaskIdRef.current) return false;
      if (
        task.context.kind === 'inspection' &&
        (ent.status !== 'ready' || !ent.products.hazard || !ent.permissions.hazardWrite)
      ) {
        setTaskError(task.id, {
          message: '当前角色为只读权限，禁止移除核查资料附件。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'remove',
        });
        return false;
      }
      if (task.id !== activeTaskIdRef.current || task.id !== desiredTaskIdRef.current) return false;
      const tid = task.id;
      const capturedSeq = selectionSeqRef.current;
      setTaskError(tid, null);
      try {
        const st = await tr.removeAttachment({
          task: tid,
          rev: task.rev,
          attachment: attachmentId,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        return true;
      } catch (err) {
        handleApiErrorForScope(tid, err, 'remove');
        return false;
      }
    },
    [applyServerState, handleApiErrorForScope, setTaskError],
  );

  // Issue 01 & 04 FIX: Per-task dirty draft edits frozen during switch (synchronous ref sync!)
  const setDirtyDraftField = useCallback((field: Field, value: string) => {
    if (switchingToTaskIdRef.current) return;
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    const taskDirty = dirtyDraftByTaskRef.current[tid] || {};
    const next = { ...dirtyDraftByTaskRef.current, [tid]: { ...taskDirty, [field]: value } };
    dirtyDraftByTaskRef.current = next;
    setDirtyDraftByTask(next);
  }, []);

  const clearDirtyDraftForTaskId = useCallback((tid: string) => {
    if (!dirtyDraftByTaskRef.current[tid]) return;
    const next = { ...dirtyDraftByTaskRef.current };
    delete next[tid];
    dirtyDraftByTaskRef.current = next;
    setDirtyDraftByTask(next);
  }, []);

  const clearDirtyDraft = useCallback(() => {
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    clearDirtyDraftForTaskId(tid);
  }, [clearDirtyDraftForTaskId]);

  /**
   * Issue 01 & 04 FIX: Snapshot-bound save!
   * - Binds to `origTaskId`, `capturedRev`, and `submittedSnapshot`.
   * - On success, clears ONLY fields in `dirtyDraftByTask[origTaskId]` that STILL equal `submittedSnapshot[f]`.
   * - Any newer typing entered while `/save` was in-flight is 100% preserved!
   * - Never clears another task's dirty draft!
   */
  const saveDirtyDraft = useCallback(
    async (explicitDelta?: Partial<Record<Field, string>>): Promise<boolean> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      const ent = entitlementsRef.current;
      if (!tr || !task || switchingToTaskIdRef.current) return false;
      if (task.context.kind === 'inspection' && (!ent.products.hazard || !ent.permissions.hazardWrite)) {
        setTaskError(task.id, {
          message: '当前角色无隐患核查底稿编辑权限，已阻止保存。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'save',
        });
        return false;
      }
      if (task.id !== activeTaskIdRef.current || task.id !== desiredTaskIdRef.current) return false;

      const origTaskId = task.id;
      if (inFlightSaveTasksRef.current[origTaskId]) return false;

      const taskDirtyNow = dirtyDraftByTaskRef.current[origTaskId] || {};
      const delta: Partial<Record<Field, string>> = {};
      let count = 0;
      if (explicitDelta) {
        for (const f of SWA_FIELDS) {
          if (explicitDelta[f] !== undefined) {
            delta[f] = explicitDelta[f];
            count += 1;
          }
        }
      } else {
        for (const f of SWA_FIELDS) {
          if (taskDirtyNow[f] !== undefined && taskDirtyNow[f] !== task.draft[f]) {
            delta[f] = taskDirtyNow[f];
            count += 1;
          }
        }
      }
      if (count === 0) return true;

      const submittedSnapshot: Partial<Record<Field, string>> = { ...delta };
      const capturedRev = task.rev;
      const capturedSeq = selectionSeqRef.current;
      inFlightSaveTasksRef.current[origTaskId] = true;
      setSavingDraftByTask((prev) => ({ ...prev, [origTaskId]: true }));
      setTaskError(origTaskId, null);
      try {
        const st = await tr.saveDraft({ task: origTaskId, rev: capturedRev, draft: submittedSnapshot });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: origTaskId });
        if (!explicitDelta) {
          const latestTaskDirty = dirtyDraftByTaskRef.current[origTaskId];
          if (latestTaskDirty) {
            const remaining: Partial<Record<Field, string>> = {};
            let hasRemaining = false;
            for (const f of SWA_FIELDS) {
              const curVal = latestTaskDirty[f];
              if (curVal === undefined) continue;
              // ONLY clear fields whose live value STILL matches the exact saved snapshot!
              if (submittedSnapshot[f] !== undefined && curVal === submittedSnapshot[f]) {
                continue;
              }
              remaining[f] = curVal;
              hasRemaining = true;
            }
            const next = { ...dirtyDraftByTaskRef.current };
            if (hasRemaining) {
              next[origTaskId] = remaining;
            } else {
              delete next[origTaskId];
            }
            dirtyDraftByTaskRef.current = next;
            setDirtyDraftByTask(next);
          }
        }
        return true;
      } catch (err) {
        handleApiErrorForScope(origTaskId, err, 'save');
        return false;
      } finally {
        delete inFlightSaveTasksRef.current[origTaskId];
        setSavingDraftByTask((prev) => {
          const next = { ...prev };
          delete next[origTaskId];
          return next;
        });
      }
    },
    [applyServerState, handleApiErrorForScope, setTaskError],
  );

  // Unified unsaved-edit navigation guard covering BOTH dirty draft AND unsaved paste material (Issues 02 & 04 + 01-D popstate cancel)
  const requestGuardedAction = useCallback(
    (actionLabel: string, action: () => void | Promise<void>, onCancel?: () => void) => {
      const task = activeTaskRef.current;
      const draftDirty = hasDirtyDraftForTask(task);
      const pasteDirty = hasUnsavedPasteForTaskId(task?.id ?? null);
      if (!draftDirty && !pasteDirty) {
        void action();
        return;
      }
      navGuardTokenRef.current += 1;
      pendingNavActionRef.current = action;
      pendingNavCancelRef.current = onCancel || null;
      setPendingNavGuard({
        actionLabel,
        hasDraftChanges: draftDirty,
        hasPasteChanges: pasteDirty,
      });
    },
    [hasDirtyDraftForTask, hasUnsavedPasteForTaskId],
  );

  const cancelUnsavedGuard = useCallback(() => {
    // Issue 04 FIX: Incrementing token IMMEDIATELY cancels any in-flight saveAndProceedUnsavedGuard!
    const onCancel = pendingNavCancelRef.current;
    navGuardTokenRef.current += 1;
    pendingNavActionRef.current = null;
    pendingNavCancelRef.current = null;
    setPendingNavGuard(null);
    if (onCancel) onCancel();
  }, []);

  const discardAndProceedUnsavedGuard = useCallback(() => {
    const tid = activeTaskIdRef.current;
    // Do not discard while a save is actively in flight for this task
    if (tid && (inFlightSaveTasksRef.current[tid] || inFlightPasteTasksRef.current[tid])) {
      return;
    }
    const act = pendingNavActionRef.current;
    navGuardTokenRef.current += 1;
    pendingNavActionRef.current = null;
    pendingNavCancelRef.current = null;
    setPendingNavGuard(null);
    if (tid) {
      clearDirtyDraftForTaskId(tid);
      clearPasteDraftForTaskId(tid);
    }
    if (act) void act();
  }, [clearDirtyDraftForTaskId, clearPasteDraftForTaskId]);

  const saveAndProceedUnsavedGuard = useCallback(async () => {
    const capturedToken = navGuardTokenRef.current;
    const guardTaskId = activeTaskIdRef.current;
    const act = pendingNavActionRef.current;
    if (!guardTaskId || !act) return;

    // 1. Save dirty draft fields if any
    if (hasDirtyDraftForTask(activeTaskRef.current)) {
      const savedDraft = await saveDirtyDraft();
      if (!savedDraft) return;
    }
    // Issue 04 FIX: Abort immediately if user clicked "留在当前任务" (or switched) while saving!
    if (navGuardTokenRef.current !== capturedToken || activeTaskIdRef.current !== guardTaskId) {
      return;
    }

    // 2. Save unsaved paste material if any (strictly to `guardTaskId`!)
    if (hasUnsavedPasteForTaskId(guardTaskId)) {
      const pd = pasteDraftByTaskRef.current[guardTaskId];
      if (pd && pd.text.trim()) {
        const savedPaste = await pasteMaterial({
          name: pd.name.trim() || '粘贴资料.txt',
          text: pd.text,
          category: pd.category,
          version: pd.version.trim() || '待核版本',
        });
        if (!savedPaste) return;
      }
    }
    // Check cancellation AGAIN after async paste
    if (navGuardTokenRef.current !== capturedToken || activeTaskIdRef.current !== guardTaskId) {
      return;
    }

    // Issue 04 FIX: If user typed BRAND-NEW edits during the slow save, do NOT jump away and lose them!
    if (hasDirtyDraftForTask(activeTaskRef.current) || hasUnsavedPasteForTaskId(guardTaskId)) {
      navGuardTokenRef.current += 1;
      pendingNavActionRef.current = null;
      pendingNavCancelRef.current = null;
      setPendingNavGuard(null);
      return;
    }

    navGuardTokenRef.current += 1;
    pendingNavActionRef.current = null;
    pendingNavCancelRef.current = null;
    setPendingNavGuard(null);
    void act();
  }, [hasDirtyDraftForTask, hasUnsavedPasteForTaskId, pasteMaterial, saveDirtyDraft]);

  const decideProposals = useCallback(
    async (fields: Field[]): Promise<boolean> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      const ent = entitlementsRef.current;
      if (!tr || !task || switchingToTaskIdRef.current) return false;
      if (task.context.kind === 'inspection' && (!ent.products.hazard || !ent.permissions.hazardWrite)) {
        setTaskError(task.id, {
          message: '当前角色无隐患底稿审批权限。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'decide',
        });
        return false;
      }
      if (task.id !== activeTaskIdRef.current || task.id !== desiredTaskIdRef.current) return false;
      const tid = task.id;
      const capturedSeq = selectionSeqRef.current;
      setTaskError(tid, null);
      try {
        const st = await tr.decideProposals({
          task: tid,
          rev: task.rev,
          fields,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        return true;
      } catch (err) {
        handleApiErrorForScope(tid, err, 'decide');
        return false;
      }
    },
    [applyServerState, handleApiErrorForScope, setTaskError],
  );

  const restoreVersion = useCallback(
    async (versionNumber: number): Promise<boolean> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      const ent = entitlementsRef.current;
      if (!tr || !task || switchingToTaskIdRef.current) return false;
      if (
        task.context.kind === 'inspection' &&
        (ent.status !== 'ready' || !ent.products.hazard || !ent.permissions.hazardWrite)
      ) {
        setTaskError(task.id, {
          message: '当前角色为只读权限，禁止恢复历史底稿版本。',
          status: 403,
          code: 'FORBIDDEN',
          operation: 'restore',
        });
        return false;
      }
      if (task.id !== activeTaskIdRef.current || task.id !== desiredTaskIdRef.current) return false;
      const tid = task.id;
      const capturedSeq = selectionSeqRef.current;
      setTaskError(tid, null);
      try {
        const st = await tr.restoreVersion({
          task: tid,
          rev: task.rev,
          number: versionNumber,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        clearDirtyDraftForTaskId(tid);
        return true;
      } catch (err) {
        handleApiErrorForScope(tid, err, 'restore');
        return false;
      }
    },
    [applyServerState, clearDirtyDraftForTaskId, handleApiErrorForScope, setTaskError],
  );

  const triggerManualExport = useCallback(async (): Promise<boolean> => {
    const tr = transportRef.current;
    const task = activeTaskRef.current;
    const ent = entitlementsRef.current;
    if (!tr || !task || inFlightExportRef.current || switchingToTaskIdRef.current) return false;
    if (task.context.kind === 'query' || !ent.products.hazard || !ent.permissions.hazardWrite) {
      setTaskError(task.id, {
        message:
          task.context.kind === 'query'
            ? '法规查询会话不支持 Word 核查底稿导出。'
            : '当前角色无隐患核查导出权限。',
        status: 403,
        code: 'FORBIDDEN',
        operation: 'export',
      });
      return false;
    }
    if (task.id !== activeTaskIdRef.current || task.id !== desiredTaskIdRef.current) return false;
    const tid = task.id;
    const capturedSeq = selectionSeqRef.current;
    inFlightExportRef.current = true;
    setExportingWord(true);
    setTaskError(tid, null);
    try {
      const st = await tr.exportWord({ task: tid, rev: task.rev });
      applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
      return true;
    } catch (err) {
      const e = handleApiErrorForScope(tid, err, 'export');
      if (e.isNetworkOrTimeout && tid) {
        try {
          const recovered = await tr.getState(tid);
          applyServerState(recovered, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        } catch {
          /* ignore */
        }
      }
      return false;
    } finally {
      inFlightExportRef.current = false;
      setExportingWord(false);
    }
  }, [applyServerState, handleApiErrorForScope, setTaskError]);

  const downloadExport = useCallback(
    async (exportNumber: number): Promise<boolean> => {
      const tr = transportRef.current;
      const task = activeTaskRef.current;
      if (!tr || !task || switchingToTaskIdRef.current) return false;
      const tid = task.id;
      setTaskError(tid, null);
      try {
        const res = await tr.downloadExportFile(tid, exportNumber);
        triggerBrowserBlobDownload(res.blob, res.filename);
        return true;
      } catch (err) {
        handleApiErrorForScope(tid, err, 'download', { retryExportNumber: exportNumber });
        return false;
      }
    },
    [handleApiErrorForScope, setTaskError],
  );

  // Fixture-only helpers (100% tree-shaken to no-op in live build via compile-time constant!)
  const setFixtureFaultMode = useCallback(
    (mode: FixtureFaultMode) => {
      if (__SWA_APP_MODE__ !== 'fixture' || !fixtureCtrlRef.current) return;
      fixtureCtrlRef.current.setFaultMode(mode);
      setFixtureFaultModeState(mode);
      if (mode !== 'delay_first_get_state' && mode !== 'drop_ask_after_accept') {
        void refreshCapabilitiesAndState();
      }
    },
    [refreshCapabilitiesAndState],
  );

  const loadFixtureSample = useCallback(
    async (sampleId: string) => {
      if (__SWA_APP_MODE__ !== 'fixture' || !fixtureCtrlRef.current) return;
      const mySeq = ++selectionSeqRef.current;
      const st = fixtureCtrlRef.current.loadSampleSnapshot(sampleId);
      const tid = st.task?.id ?? null;
      desiredTaskIdRef.current = tid;
      switchingToTaskIdRef.current = null;
      setSwitchingToTaskId(null);
      if (tid) {
        resetAuthToReadOnlyForKey(tid, st.task?.context.kind === 'query');
        setTaskError(tid, null);
      }
      setFocusedRefCode(null);
      setFocusedTurnId(null);
      applyServerState(st, {
        selectIfReturned: true,
        forceAcceptRev: true,
        expectedSelectionSeq: mySeq,
        expectedTaskId: tid,
      });
    },
    [applyServerState, resetAuthToReadOnlyForKey, setTaskError],
  );

  const seedFixtureDrillFiles = useCallback(async () => {
    if (__SWA_APP_MODE__ !== 'fixture' || !fixtureCtrlRef.current || !activeTaskRef.current) return;
    const task = activeTaskRef.current;
    const ent = entitlementsRef.current;
    if (
      task.context.kind === 'inspection' &&
      (ent.status !== 'ready' || !ent.products.hazard || !ent.permissions.hazardWrite)
    ) {
      setTaskError(task.id, {
        message: '当前角色为只读权限，禁止载入或写入核查资料。',
        status: 403,
        code: 'FORBIDDEN',
        operation: 'upload',
      });
      return;
    }
    const tid = task.id;
    const capturedSeq = selectionSeqRef.current;
    setTaskError(tid, null);
    try {
      const st = await fixtureCtrlRef.current.seedEnterpriseDrillFiles(tid);
      applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
    } catch (err) {
      handleApiErrorForScope(tid, err);
    }
  }, [applyServerState, handleApiErrorForScope, setTaskError]);

  const resetFixtureWorkspace = useCallback(() => {
    if (__SWA_APP_MODE__ !== 'fixture' || !fixtureCtrlRef.current) return;
    clearPoller();
    const mySeq = ++selectionSeqRef.current;
    desiredTaskIdRef.current = null;
    switchingToTaskIdRef.current = null;
    setSwitchingToTaskId(null);
    pendingTurnsRef.current = {};
    evidenceTouchedByUserRef.current = {};
    autoOpenedCompareTurnRef.current = {};
    navGuardTokenRef.current += 1;
    pendingNavActionRef.current = null;
    const st = fixtureCtrlRef.current.resetFixtureWorkspace();
    setFixtureFaultModeState('none');
    setComposerByTask({});
    composerByTaskRef.current = {};
    setDirtyDraftByTask({});
    dirtyDraftByTaskRef.current = {};
    setPasteDraftByTask({});
    pasteDraftByTaskRef.current = {};
    setTurnAuthByTask({});
    turnAuthByTaskRef.current = {};
    setErrorByTask({});
    setUnconfirmedTurnsByTask({});
    setEvidenceOpenByTask({});
    setLocalDisplaySummaryByTask({});
    setFocusedRefCode(null);
    setFocusedTurnId(null);
    setPendingNavGuard(null);
    applyServerState(st, {
      selectIfReturned: true,
      forceAcceptRev: true,
      expectedSelectionSeq: mySeq,
      expectedTaskId: null,
    });
  }, [applyServerState, clearPoller]);

  const value = useMemo<SwaContextValue>(
    () => ({
      isLiveBuild,
      devProxyTarget,
      entitlements,
      swaSessionEnabled,
      retryEntitlements: onRetryEntitlements,
      connection,
      restoringUrlTask,
      unauthorizedTaskError,
      clearUnauthorizedTaskError,
      switchingToTaskId,
      creatingTask,
      refreshCapabilitiesAndState,
      tasks,
      activeTask,
      library,
      localDisplaySummaryByTask,
      knownKindByTaskId,
      selectTask,
      cancelPendingTransitions,
      startBlankQuery,
      createNewTask,
      refreshActiveTask,
      mobileSheetHistory,
      activeUnconfirmedTurn,
      hasUnconfirmedPendingTurn: Boolean(activeUnconfirmedTurn),
      verifyUnconfirmedTurn,
      abandonUnconfirmedTurnAndUnlock,
      pendingNavGuard,
      requestGuardedAction,
      cancelUnsavedGuard,
      discardAndProceedUnsavedGuard,
      saveAndProceedUnsavedGuard,
      activeTransferProvenance,
      recordTransferProvenance,
      assistantOpen,
      setAssistantOpen,
      queryEvidenceOpen,
      openQueryEvidence,
      closeQueryEvidence,
      focusedRefCode,
      setFocusedRefCode,
      focusedTurnId,
      setFocusedTurnId,
      composerText,
      setComposerText,
      turnAuth,
      setTurnAuth,
      submittingAsk,
      stoppingTask,
      exportingWord,
      savingDraft,
      pastingMaterial,
      isLongWaitBusy,
      lastError,
      clearLastError,
      dirtyDraft,
      setDirtyDraftField,
      clearDirtyDraft,
      hasDirtyDraft,
      pasteDraft,
      updatePasteDraft,
      clearPasteDraft,
      hasUnsavedPaste,
      submitAsk,
      stopCurrentTask,
      uploadFiles,
      pasteMaterial,
      fetchAttachmentParts,
      removeAttachment,
      saveDirtyDraft,
      decideProposals,
      restoreVersion,
      triggerManualExport,
      downloadExport,
      fixtureController: fixtureCtrlRef.current,
      fixtureFaultMode,
      setFixtureFaultMode,
      loadFixtureSample,
      seedFixtureDrillFiles,
      resetFixtureWorkspace,
    }),
    [
      isLiveBuild,
      devProxyTarget,
      entitlements,
      swaSessionEnabled,
      onRetryEntitlements,
      connection,
      restoringUrlTask,
      unauthorizedTaskError,
      clearUnauthorizedTaskError,
      switchingToTaskId,
      creatingTask,
      refreshCapabilitiesAndState,
      tasks,
      activeTask,
      library,
      localDisplaySummaryByTask,
      knownKindByTaskId,
      selectTask,
      cancelPendingTransitions,
      startBlankQuery,
      createNewTask,
      refreshActiveTask,
      mobileSheetHistory,
      activeUnconfirmedTurn,
      verifyUnconfirmedTurn,
      abandonUnconfirmedTurnAndUnlock,
      pendingNavGuard,
      requestGuardedAction,
      cancelUnsavedGuard,
      discardAndProceedUnsavedGuard,
      saveAndProceedUnsavedGuard,
      activeTransferProvenance,
      recordTransferProvenance,
      assistantOpen,
      queryEvidenceOpen,
      openQueryEvidence,
      closeQueryEvidence,
      focusedRefCode,
      focusedTurnId,
      composerText,
      setComposerText,
      turnAuth,
      setTurnAuth,
      submittingAsk,
      stoppingTask,
      exportingWord,
      savingDraft,
      pastingMaterial,
      isLongWaitBusy,
      lastError,
      clearLastError,
      dirtyDraft,
      setDirtyDraftField,
      clearDirtyDraft,
      hasDirtyDraft,
      pasteDraft,
      updatePasteDraft,
      clearPasteDraft,
      hasUnsavedPaste,
      submitAsk,
      stopCurrentTask,
      uploadFiles,
      pasteMaterial,
      fetchAttachmentParts,
      removeAttachment,
      saveDirtyDraft,
      decideProposals,
      restoreVersion,
      triggerManualExport,
      downloadExport,
      fixtureFaultMode,
      setFixtureFaultMode,
      loadFixtureSample,
      seedFixtureDrillFiles,
      resetFixtureWorkspace,
    ],
  );

  return <SwaContext.Provider value={value}>{children}</SwaContext.Provider>;
};

export function useSwa(): SwaContextValue {
  const ctx = useContext(SwaContext);
  if (!ctx) throw new Error('useSwa must be used inside SwaProvider');
  return ctx;
}

export { SWA_CONTRACT_VERSION };
