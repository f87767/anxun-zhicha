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
  evaluatePendingTurnReconciliation,
  generateClientTurnId,
  shouldApplySelectedTaskResponse,
  SwaClientError,
  triggerBrowserBlobDownload,
  validateCapabilitiesContract,
  validateUploadBatch,
  type SwaPartsResponse,
  type SwaTransport,
} from '../services/swaClient';
import type { FixtureFaultMode, SwaFixtureController } from '../dev/swaFixtureAdapter';

/**
 * Application-level SWA-4.1 Workspace Store (R4 Layout Redesign).
 * Preserves ALL UI-RETURN fixes (08-switch, 10-late, 10-cut-check, 02-transfer) AND adds:
 * - Blank query local editing state (`activeTask === null` NEVER pre-creates empty tasks via POST /new).
 * - URL task restoration loading flag (`restoringUrlTask`) so deep links don't flash blank home.
 * - Per-task query evidence drawer state (`queryEvidenceOpen`) with manual-control guard so
 *   polling & new messages NEVER hijack panels/tabs/scroll the user manually adjusted.
 * - Shared unsaved-draft protection (`pendingNavGuard`) across task switch, new query/inspection,
 *   entry switch, and query-to-inspection transfer (cancel keeps URL, selection & edits intact!).
 * - Local display summaries derived ONLY from already-loaded first user message (never batch-fetches).
 */

export type SwaPerspective = 'process' | 'assistant';

export interface SwaTurnAuth {
  publicSearch: boolean;
  allowDraft: boolean;
  draftFields: Field[];
  allowExport: boolean;
}

export interface SwaConnectionStatus {
  phase: 'loading' | 'ready' | 'degraded' | 'offline';
  capabilities: Capabilities | null;
  errorMessage: string | null;
}

export interface SwaTransferRefSnapshot {
  title: string;
  version: string;
  location: string;
  quote: string;
  grade: Ref['grade'];
  validAtTransfer: boolean;
}

export interface SwaTransferProvenance {
  targetTaskId: string;
  transferredAt: string;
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

interface SwaContextValue {
  isLiveBuild: boolean;
  connection: SwaConnectionStatus;
  restoringUrlTask: boolean;
  refreshCapabilitiesAndState: () => Promise<void>;

  /** Tasks & active task (single app-level shared task!) */
  tasks: TaskBrief[];
  activeTask: Task | null;
  library: { total: number; readable: number } | null;
  localDisplaySummaryByTask: Record<string, string>;
  selectTask: (taskId: string | null) => Promise<void>;
  startBlankQuery: () => void;
  createNewTask: (params: {
    name: string;
    context: Context;
    initialComposerText?: string;
  }) => Promise<Task | null>;
  refreshActiveTask: (forceAcceptRev?: boolean) => Promise<void>;
  hasUnconfirmedPendingTurn: boolean;

  /** Unified unsaved-edit navigation guard */
  pendingNavGuard: UnsavedNavGuardPrompt | null;
  requestGuardedAction: (actionLabel: string, action: () => void | Promise<void>) => void;
  cancelUnsavedGuard: () => void;
  discardAndProceedUnsavedGuard: () => void;
  saveAndProceedUnsavedGuard: () => Promise<void>;

  /** Read-only transfer provenance (02-transfer, browser-local isolated storage) */
  activeTransferProvenance: SwaTransferProvenance | null;
  recordTransferProvenance: (provenance: SwaTransferProvenance) => void;

  /** Dual-Perspective & Progressive Query Evidence Drawer State */
  perspective: SwaPerspective;
  setPerspective: (p: SwaPerspective) => void;
  chatCollapsedInProcess: boolean;
  setChatCollapsedInProcess: (v: boolean) => void;
  queryEvidenceOpen: boolean;
  openQueryEvidence: (refCode?: string | null) => void;
  closeQueryEvidence: () => void;
  focusedRefCode: string | null;
  setFocusedRefCode: (ref: string | null) => void;

  /** Per-Task Isolated Composer & Per-Turn Independent Authorization */
  composerText: string;
  setComposerText: (v: string) => void;
  turnAuth: SwaTurnAuth;
  setTurnAuth: React.Dispatch<React.SetStateAction<SwaTurnAuth>>;
  submittingAsk: boolean;
  stoppingTask: boolean;
  exportingWord: boolean;
  savingDraft: boolean;
  lastError: { message: string; status?: number; code?: string; isRevConflict?: boolean } | null;
  clearLastError: () => void;

  /** Unsaved Local Draft Edits (NEVER clobbered by polling or 409!) */
  dirtyDraft: Partial<Record<Field, string>>;
  setDirtyDraftField: (field: Field, value: string) => void;
  clearDirtyDraft: () => void;
  hasDirtyDraft: boolean;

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

const DEFAULT_AUTH: SwaTurnAuth = {
  publicSearch: true,
  allowDraft: false,
  draftFields: [],
  allowExport: false,
};

const SwaContext = createContext<SwaContextValue | null>(null);

function readTaskIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('task');
  } catch {
    return null;
  }
}

function writeTaskIdToUrl(taskId: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (taskId) {
      url.searchParams.set('task', taskId);
    } else {
      url.searchParams.delete('task');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    /* ignore */
  }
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

export const SwaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isLiveBuild =
    typeof __SWA_APP_MODE__ !== 'undefined' ? __SWA_APP_MODE__ === 'live' : false;

  const transportRef = useRef<SwaTransport | null>(null);
  const fixtureCtrlRef = useRef<SwaFixtureController | null>(null);
  const [fixtureReady, setFixtureReady] = useState<boolean>(isLiveBuild);
  const [fixtureFaultMode, setFixtureFaultModeState] = useState<FixtureFaultMode>('none');

  const initialUrlTaskId = useRef<string | null>(readTaskIdFromUrl()).current;
  const [restoringUrlTask, setRestoringUrlTask] = useState<boolean>(Boolean(initialUrlTaskId));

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

  const [perspective, setPerspective] = useState<SwaPerspective>('process');
  const [chatCollapsedInProcess, setChatCollapsedInProcess] = useState(false);
  const [focusedRefCode, setFocusedRefCode] = useState<string | null>(null);

  // Progressive query evidence panel state per task (never auto-hijacks manual user choice!)
  const [evidenceOpenByTask, setEvidenceOpenByTask] = useState<Record<string, boolean>>({});
  const evidenceTouchedByUserRef = useRef<Record<string, boolean>>({});
  const autoOpenedCompareTurnRef = useRef<Record<string, string>>({});

  // 08-switch FIX: Per-task isolated composer text map (keyed by task.id or BLANK_COMPOSER_KEY)
  const [composerByTask, setComposerByTask] = useState<Record<string, string>>({});
  const composerByTaskRef = useRef<Record<string, string>>({});
  composerByTaskRef.current = composerByTask;

  // 02-transfer FIX: Isolated read-only provenance records keyed by target task.id (survives refresh!)
  const [transferTraceMap, setTransferTraceMap] = useState<Record<string, SwaTransferProvenance>>(
    () => loadTransferTraceMap(),
  );

  const [turnAuth, setTurnAuth] = useState<SwaTurnAuth>(DEFAULT_AUTH);
  const [dirtyDraft, setDirtyDraft] = useState<Partial<Record<Field, string>>>({});
  const [pendingNavGuard, setPendingNavGuard] = useState<UnsavedNavGuardPrompt | null>(null);
  const [unconfirmedTurnTaskIds, setUnconfirmedTurnTaskIds] = useState<Record<string, boolean>>({});
  const pendingNavActionRef = useRef<(() => void | Promise<void>) | null>(null);

  const [submittingAsk, setSubmittingAsk] = useState(false);
  const [stoppingTask, setStoppingTask] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastError, setLastError] = useState<SwaContextValue['lastError']>(null);

  // Refs for strict concurrency, anti-stale rev, 10-late selection sequencing & 10-cut-check reconciliation
  const activeTaskIdRef = useRef<string | null>(null);
  const desiredTaskIdRef = useRef<string | null>(initialUrlTaskId);
  const selectionSeqRef = useRef<number>(0);
  const activeRevRef = useRef<number>(0);
  const inFlightAskRef = useRef<boolean>(false);
  const inFlightExportRef = useRef<boolean>(false);
  const pendingTurnsRef = useRef<Record<string, PendingTurnRecord>>({});
  const pollTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const activeComposerKey = activeTask?.id || BLANK_COMPOSER_KEY;
  const composerText = composerByTask[activeComposerKey] ?? '';

  const queryEvidenceOpen = Boolean(activeTask && evidenceOpenByTask[activeTask.id]);

  const openQueryEvidence = useCallback((refCode?: string | null) => {
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    evidenceTouchedByUserRef.current[tid] = true;
    setEvidenceOpenByTask((prev) => ({ ...prev, [tid]: true }));
    if (refCode) setFocusedRefCode(refCode);
  }, []);

  const closeQueryEvidence = useCallback(() => {
    const tid = activeTaskIdRef.current;
    if (!tid) return;
    evidenceTouchedByUserRef.current[tid] = true;
    setEvidenceOpenByTask((prev) => ({ ...prev, [tid]: false }));
  }, []);

  const setComposerTextForKey = useCallback((key: string, value: string) => {
    setComposerByTask((prev) => {
      if ((prev[key] ?? '') === value) return prev;
      const next = { ...prev, [key]: value };
      composerByTaskRef.current = next;
      return next;
    });
  }, []);

  const setComposerText = useCallback(
    (value: string) => {
      const key = activeTaskIdRef.current || BLANK_COMPOSER_KEY;
      setComposerTextForKey(key, value);
    },
    [setComposerTextForKey],
  );

  const recordTransferProvenance = useCallback((prov: SwaTransferProvenance) => {
    setTransferTraceMap((prev) => {
      const next = { ...prev, [prov.targetTaskId]: prov };
      persistTransferTraceMap(next);
      return next;
    });
  }, []);

  const activeTransferProvenance = useMemo(
    () => (activeTask ? transferTraceMap[activeTask.id] || null : null),
    [activeTask, transferTraceMap],
  );

  const clearPoller = useCallback(() => {
    if (pollTimerRef.current !== null) {
      globalThis.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const hasDirtyDraft = useMemo(() => {
    if (!activeTask) return false;
    return SWA_FIELDS.some(
      (f) => dirtyDraft[f] !== undefined && dirtyDraft[f] !== activeTask.draft[f],
    );
  }, [activeTask, dirtyDraft]);

  /**
   * 10-cut-check FIX: Reconcile any unconfirmed `client_turn_id` against freshly synced server messages.
   */
  const reconcileAcceptedTurn = useCallback(
    (task: Task) => {
      const pending = pendingTurnsRef.current[task.id];
      if (!pending) return;

      const currentText = composerByTaskRef.current[pending.composerKeyAtSubmit] ?? '';
      const check = evaluatePendingTurnReconciliation({
        pending,
        task,
        currentComposerText: currentText,
      });

      if (!check.accepted) return;

      delete pendingTurnsRef.current[task.id];
      setUnconfirmedTurnTaskIds((prev) => {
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
        if (taskKeyText.trim() === pending.submittedText.trim()) {
          setComposerTextForKey(task.id, '');
        }
      }
      if (check.shouldResetAuth && activeTaskIdRef.current === task.id) {
        setTurnAuth((prev) => ({
          publicSearch: prev.publicSearch,
          allowDraft: false,
          draftFields: [],
          allowExport: false,
        }));
        setLastError((prev) =>
          prev && (prev.status === 0 || prev.code === 'NETWORK_ERROR' || prev.code === 'TIMEOUT')
            ? null
            : prev,
        );
      }
    },
    [setComposerTextForKey],
  );

  const updateDerivedTaskSignals = useCallback((t: Task) => {
    // Derive local summary ONLY from already-loaded first user message for generic titles (never batch-fetch!)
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

    // For query compare results with >=2 verifiable versions: auto-open evidence ONCE if user hasn't manually adjusted!
    if (t.context.kind === 'query' && !evidenceTouchedByUserRef.current[t.id]) {
      const latestAssistant = [...t.messages].reverse().find((m) => m.role === 'assistant');
      if (
        latestAssistant?.result?.kind === 'compare' &&
        autoOpenedCompareTurnRef.current[t.id] !== latestAssistant.client_turn_id
      ) {
        const validVersions = new Set(
          t.refs.filter((r) => r.valid && r.version.trim()).map((r) => r.version),
        );
        if (validVersions.size >= 2) {
          autoOpenedCompareTurnRef.current[t.id] = latestAssistant.client_turn_id;
          setEvidenceOpenByTask((prev) => ({ ...prev, [t.id]: true }));
        }
      }
    }
  }, []);

  /**
   * Apply incoming server State safely (preserving 10-late & 10-cut-check guards!).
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
          activeTaskIdRef.current = null;
          desiredTaskIdRef.current = null;
          activeRevRef.current = 0;
          setActiveTask(null);
          writeTaskIdToUrl(null);
        }
        return;
      }

      const t = incoming.task;
      if (opts?.selectIfReturned) {
        activeTaskIdRef.current = t.id;
        desiredTaskIdRef.current = t.id;
        activeRevRef.current = t.rev;
        setActiveTask(t);
        writeTaskIdToUrl(t.id);
        reconcileAcceptedTurn(t);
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

      activeTaskIdRef.current = t.id;
      desiredTaskIdRef.current = t.id;
      activeRevRef.current = t.rev;
      setActiveTask(t);
      writeTaskIdToUrl(t.id);
      reconcileAcceptedTurn(t);
      updateDerivedTaskSignals(t);
    },
    [reconcileAcceptedTurn, updateDerivedTaskSignals],
  );

  // Initialize transport: live HTTP directly in live builds; dynamic fixture import ONLY in fixture builds!
  useEffect(() => {
    let cancelled = false;
    if (isLiveBuild) {
      transportRef.current = createSwaHttpTransport();
      setFixtureReady(true);
    } else if (__SWA_APP_MODE__ === 'fixture') {
      void import('../dev/swaFixtureAdapter').then((mod) => {
        if (cancelled) return;
        const ctrl = mod.createSwaFixtureController({ persistInLocalStorage: true });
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

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof SwaClientError) {
      setLastError({
        message: err.message,
        status: err.status,
        code: err.code,
        isRevConflict: err.status === 409 || err.code === 'REV_CONFLICT',
      });
      return err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    setLastError({ message: msg });
    return new SwaClientError(msg);
  }, []);

  const refreshCapabilitiesAndState = useCallback(async () => {
    const tr = transportRef.current;
    if (!tr) return;
    const requestedTaskId = activeTaskIdRef.current || readTaskIdFromUrl();
    const mySeq = ++selectionSeqRef.current;
    desiredTaskIdRef.current = requestedTaskId;

    setConnection((prev) => ({ ...prev, phase: 'loading', errorMessage: null }));
    try {
      const rawCaps = await tr.getCapabilities();
      const checked = validateCapabilitiesContract(rawCaps, isLiveBuild);
      if (!checked.ok) {
        setConnection({ phase: 'offline', capabilities: null, errorMessage: checked.error });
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
      });

      const st = await tr.getState(requestedTaskId);
      applyServerState(st, {
        selectIfReturned: Boolean(st.task),
        forceAcceptRev: true,
        expectedSelectionSeq: mySeq,
        expectedTaskId: requestedTaskId,
      });
      setLastError(null);
    } catch (err) {
      const e = err instanceof SwaClientError ? err : new SwaClientError(String(err));
      setConnection({
        phase: 'offline',
        capabilities: null,
        errorMessage: e.message,
      });
    } finally {
      setRestoringUrlTask(false);
    }
  }, [applyServerState, isLiveBuild]);

  useEffect(() => {
    if (!fixtureReady) return;
    void refreshCapabilitiesAndState();
  }, [fixtureReady, refreshCapabilitiesAndState]);

  // Single active poller (1000ms) while `activeTask?.busy === true`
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
        applyServerState(st, {
          expectedSelectionSeq: capturedSeq,
          expectedTaskId: targetId,
        });
        if (st.task && st.task.busy) {
          pollTimerRef.current = globalThis.setTimeout(tick, 1000);
        }
      } catch (err) {
        if (!alive || selectionSeqRef.current !== capturedSeq) return;
        handleApiError(err);
        pollTimerRef.current = globalThis.setTimeout(tick, 1500);
      }
    };

    pollTimerRef.current = globalThis.setTimeout(tick, 900);
    return () => {
      alive = false;
      clearPoller();
    };
  }, [activeTask?.id, activeTask?.busy, applyServerState, clearPoller, handleApiError]);

  const selectTask = useCallback(
    async (taskId: string | null) => {
      if (taskId === activeTaskIdRef.current && taskId === desiredTaskIdRef.current) {
        return;
      }
      clearPoller();
      const mySeq = ++selectionSeqRef.current;
      const switchingTask = taskId !== activeTaskIdRef.current || taskId !== desiredTaskIdRef.current;
      desiredTaskIdRef.current = taskId;

      if (switchingTask) {
        setTurnAuth(DEFAULT_AUTH);
        setDirtyDraft({});
        setFocusedRefCode(null);
        setLastError(null);
      }
      if (!taskId) {
        activeTaskIdRef.current = null;
        activeRevRef.current = 0;
        setActiveTask(null);
        writeTaskIdToUrl(null);
        return;
      }
      const tr = transportRef.current;
      if (!tr) return;
      try {
        const st = await tr.getState(taskId);
        applyServerState(st, {
          selectIfReturned: true,
          forceAcceptRev: true,
          expectedSelectionSeq: mySeq,
          expectedTaskId: taskId,
        });
      } catch (err) {
        if (mySeq === selectionSeqRef.current) {
          handleApiError(err);
        }
      }
    },
    [applyServerState, clearPoller, handleApiError],
  );

  const startBlankQuery = useCallback(() => {
    const cur = activeTask;
    // Reuse an already-empty query task without creating a duplicate or wiping other tasks!
    if (cur && cur.context.kind === 'query' && cur.messages.length === 0) {
      return;
    }
    setComposerTextForKey(BLANK_COMPOSER_KEY, '');
    void selectTask(null);
  }, [activeTask, selectTask, setComposerTextForKey]);

  const createNewTask = useCallback(
    async (params: {
      name: string;
      context: Context;
      initialComposerText?: string;
    }): Promise<Task | null> => {
      const tr = transportRef.current;
      if (!tr) return null;
      clearPoller();
      const mySeq = ++selectionSeqRef.current;
      setLastError(null);
      try {
        const st = await tr.createTask({ name: params.name, context: params.context });
        if (mySeq !== selectionSeqRef.current) {
          setTasks(st.tasks || []);
          return st.task;
        }
        const createdId = st.task?.id ?? null;
        desiredTaskIdRef.current = createdId;
        if (createdId) {
          // 08-switch FIX: New task starts cleanly empty (or with explicit preset strictly scoped to THIS new task!)
          setComposerTextForKey(createdId, params.initialComposerText || '');
        }
        setTurnAuth({
          publicSearch: params.context.kind === 'query',
          allowDraft: false,
          draftFields: [],
          allowExport: false,
        });
        setDirtyDraft({});
        setFocusedRefCode(null);
        applyServerState(st, {
          selectIfReturned: true,
          forceAcceptRev: true,
          expectedSelectionSeq: mySeq,
          expectedTaskId: createdId,
        });
        return st.task;
      } catch (err) {
        if (mySeq === selectionSeqRef.current) {
          handleApiError(err);
        }
        return null;
      }
    },
    [applyServerState, clearPoller, handleApiError, setComposerTextForKey],
  );

  const refreshActiveTask = useCallback(
    async (forceAcceptRev = true) => {
      const tr = transportRef.current;
      const tid = activeTaskIdRef.current;
      const capturedSeq = selectionSeqRef.current;
      if (!tr) return;
      try {
        const st = await tr.getState(tid);
        applyServerState(st, {
          selectIfReturned: Boolean(tid),
          forceAcceptRev,
          expectedSelectionSeq: capturedSeq,
          expectedTaskId: tid,
        });
        if (capturedSeq === selectionSeqRef.current) {
          setLastError(null);
        }
      } catch (err) {
        if (capturedSeq === selectionSeqRef.current) {
          handleApiError(err);
        }
      }
    },
    [applyServerState, handleApiError],
  );

  const submitAsk = useCallback(
    async (opts?: {
      overrideQuestion?: string;
      autoCreateContext?: Context;
      forceReadOnly?: boolean;
    }): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr) return false;
      if (inFlightAskRef.current) return false;

      const currentKey = activeTaskIdRef.current || BLANK_COMPOSER_KEY;
      const currentDraftText = composerByTaskRef.current[currentKey] ?? '';
      const q = (opts?.overrideQuestion ?? currentDraftText).trim();
      if (!q) return false;

      inFlightAskRef.current = true;
      setSubmittingAsk(true);
      setLastError(null);

      try {
        let targetTask = activeTask;
        let composerKeyAtSubmit = currentKey;
        // Reuse existing empty task of same kind, or auto-create ONCE when on blank state!
        if (!targetTask) {
          const mySeq = ++selectionSeqRef.current;
          const ctx: Context = opts?.autoCreateContext || {
            kind: 'query',
            enterprise_id: null,
            case_id: null,
            item_id: null,
            condition_version: null,
          };
          const created = await tr.createTask({
            name: q.slice(0, 18) + (q.length > 18 ? '…' : ''),
            context: ctx,
          });
          const createdId = created.task?.id ?? null;
          if (createdId && opts?.overrideQuestion === undefined) {
            // Migrate draft from __blank__ to createdId so any ask failure keeps user's typed text visible!
            setComposerTextForKey(createdId, currentDraftText);
            setComposerTextForKey(BLANK_COMPOSER_KEY, '');
            composerKeyAtSubmit = createdId;
          }
          desiredTaskIdRef.current = createdId;
          applyServerState(created, {
            selectIfReturned: true,
            forceAcceptRev: true,
            expectedSelectionSeq: mySeq,
            expectedTaskId: createdId,
          });
          targetTask = created.task;
        }
        if (!targetTask) {
          throw new SwaClientError('无法建立会话任务，请检查服务连接。');
        }

        const isQueryOnly = targetTask.context.kind === 'query' || Boolean(opts?.forceReadOnly);
        const turnId = generateClientTurnId();

        pendingTurnsRef.current[targetTask.id] = {
          taskId: targetTask.id,
          clientTurnId: turnId,
          submittedText: q,
          composerKeyAtSubmit:
            opts?.overrideQuestion === undefined ? composerKeyAtSubmit : '__override__',
        };

        const payload: Ask = {
          task: targetTask.id,
          rev: targetTask.rev,
          client_turn_id: turnId,
          question: q,
          model: 'local',
          public: turnAuth.publicSearch,
          allow_draft: isQueryOnly ? false : turnAuth.allowDraft,
          draft_fields: isQueryOnly || !turnAuth.allowDraft ? [] : [...turnAuth.draftFields],
          allow_export: isQueryOnly ? false : turnAuth.allowExport,
        };

        const capturedSeq = selectionSeqRef.current;
        const nextState = await tr.ask(payload);
        applyServerState(nextState, {
          expectedSelectionSeq: capturedSeq,
          expectedTaskId: targetTask.id,
        });

        const latestDraft = composerByTaskRef.current[composerKeyAtSubmit] ?? '';
        const pendingRec = pendingTurnsRef.current[targetTask.id];
        delete pendingTurnsRef.current[targetTask.id];
        setUnconfirmedTurnTaskIds((prev) => {
          if (!prev[targetTask!.id]) return prev;
          const next = { ...prev };
          delete next[targetTask!.id];
          return next;
        });
        if (opts?.overrideQuestion === undefined && pendingRec) {
          const sameOrPrefix = latestDraft.trim();
          if (sameOrPrefix === q) {
            setComposerTextForKey(composerKeyAtSubmit, '');
          } else if (sameOrPrefix.startsWith(q)) {
            setComposerTextForKey(composerKeyAtSubmit, sameOrPrefix.slice(q.length).trimStart());
          }
        }
        if (activeTaskIdRef.current === targetTask.id) {
          setTurnAuth((prev) => ({
            publicSearch: prev.publicSearch,
            allowDraft: false,
            draftFields: [],
            allowExport: false,
          }));
        }
        return true;
      } catch (err) {
        const e = handleApiError(err);
        const tid = activeTaskIdRef.current;
        const capturedSeq = selectionSeqRef.current;
        if (e.isNetworkOrTimeout && tid) {
          setUnconfirmedTurnTaskIds((prev) => ({ ...prev, [tid]: true }));
          try {
            const recovered = await tr.getState(tid);
            applyServerState(recovered, {
              forceAcceptRev: true,
              expectedSelectionSeq: capturedSeq,
              expectedTaskId: tid,
            });
          } catch {
            /* preserve original error & pendingTurnsRef for later manual sync */
          }
        } else if (tid && !e.isNetworkOrTimeout) {
          // Definitive server rejection (e.g. 400/403/409/503) — turn was NOT silently accepted
          delete pendingTurnsRef.current[tid];
          setUnconfirmedTurnTaskIds((prev) => {
            if (!prev[tid]) return prev;
            const next = { ...prev };
            delete next[tid];
            return next;
          });
        }
        return false;
      } finally {
        inFlightAskRef.current = false;
        setSubmittingAsk(false);
      }
    },
    [activeTask, applyServerState, handleApiError, setComposerTextForKey, turnAuth],
  );

  const stopCurrentTask = useCallback(async () => {
    const tr = transportRef.current;
    if (!tr || !activeTask) return;
    const tid = activeTask.id;
    const capturedSeq = selectionSeqRef.current;
    setStoppingTask(true);
    try {
      const st = await tr.stop({ task: tid, rev: activeTask.rev });
      applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
      if (st.task?.busy) {
        const refreshed = await tr.getState(tid);
        applyServerState(refreshed, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setStoppingTask(false);
    }
  }, [activeTask, applyServerState, handleApiError]);

  const uploadFiles = useCallback(
    async (params: { category: Category; version: string; files: File[] }): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
      const check = validateUploadBatch(params.files, activeTask.attachments.length);
      if (!check.ok) {
        setLastError({ message: check.error, status: 400 });
        return false;
      }
      const tid = activeTask.id;
      const capturedSeq = selectionSeqRef.current;
      setLastError(null);
      try {
        const st = await tr.upload({
          task: tid,
          rev: activeTask.rev,
          category: params.category,
          version: params.version,
          files: params.files,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [activeTask, applyServerState, handleApiError],
  );

  const pasteMaterial = useCallback(
    async (params: {
      name: string;
      text: string;
      category: Category;
      version: string;
    }): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
      if (!params.text.trim()) {
        setLastError({ message: '粘贴内容不能为空。', status: 400 });
        return false;
      }
      const tid = activeTask.id;
      const capturedSeq = selectionSeqRef.current;
      setLastError(null);
      try {
        const st = await tr.paste({
          task: tid,
          rev: activeTask.rev,
          name: params.name,
          text: params.text,
          category: params.category,
          version: params.version,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [activeTask, applyServerState, handleApiError],
  );

  const fetchAttachmentParts = useCallback(
    async (attachmentId: string): Promise<SwaPartsResponse | null> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return null;
      try {
        return await tr.getParts(activeTask.id, attachmentId);
      } catch (err) {
        handleApiError(err);
        return null;
      }
    },
    [activeTask, handleApiError],
  );

  const removeAttachment = useCallback(
    async (attachmentId: string): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
      const tid = activeTask.id;
      const capturedSeq = selectionSeqRef.current;
      setLastError(null);
      try {
        const st = await tr.removeAttachment({
          task: tid,
          rev: activeTask.rev,
          attachment: attachmentId,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [activeTask, applyServerState, handleApiError],
  );

  const setDirtyDraftField = useCallback((field: Field, value: string) => {
    setDirtyDraft((prev) => ({ ...prev, [field]: value }));
  }, []);

  const clearDirtyDraft = useCallback(() => {
    setDirtyDraft({});
  }, []);

  const saveDirtyDraft = useCallback(
    async (explicitDelta?: Partial<Record<Field, string>>): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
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
          if (dirtyDraft[f] !== undefined && dirtyDraft[f] !== activeTask.draft[f]) {
            delta[f] = dirtyDraft[f];
            count += 1;
          }
        }
      }
      if (count === 0) return true;
      const tid = activeTask.id;
      const capturedSeq = selectionSeqRef.current;
      setSavingDraft(true);
      setLastError(null);
      try {
        const st = await tr.saveDraft({ task: tid, rev: activeTask.rev, draft: delta });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        if (!explicitDelta) {
          setDirtyDraft({});
        }
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      } finally {
        setSavingDraft(false);
      }
    },
    [activeTask, applyServerState, dirtyDraft, handleApiError],
  );

  // Unified unsaved-edit navigation guard (task switch, new query, switch entry, transfer)
  const requestGuardedAction = useCallback(
    (actionLabel: string, action: () => void | Promise<void>) => {
      if (!hasDirtyDraft) {
        void action();
        return;
      }
      pendingNavActionRef.current = action;
      setPendingNavGuard({ actionLabel });
    },
    [hasDirtyDraft],
  );

  const cancelUnsavedGuard = useCallback(() => {
    pendingNavActionRef.current = null;
    setPendingNavGuard(null);
  }, []);

  const discardAndProceedUnsavedGuard = useCallback(() => {
    const act = pendingNavActionRef.current;
    pendingNavActionRef.current = null;
    setPendingNavGuard(null);
    setDirtyDraft({});
    if (act) void act();
  }, []);

  const saveAndProceedUnsavedGuard = useCallback(async () => {
    const act = pendingNavActionRef.current;
    const saved = await saveDirtyDraft();
    if (!saved) return; // Keep guard open & stay on original task if save failed (e.g. 409)
    pendingNavActionRef.current = null;
    setPendingNavGuard(null);
    if (act) void act();
  }, [saveDirtyDraft]);

  const decideProposals = useCallback(
    async (fields: Field[]): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
      const tid = activeTask.id;
      const capturedSeq = selectionSeqRef.current;
      setLastError(null);
      try {
        const st = await tr.decideProposals({
          task: tid,
          rev: activeTask.rev,
          fields,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [activeTask, applyServerState, handleApiError],
  );

  const restoreVersion = useCallback(
    async (versionNumber: number): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
      const tid = activeTask.id;
      const capturedSeq = selectionSeqRef.current;
      setLastError(null);
      try {
        const st = await tr.restoreVersion({
          task: tid,
          rev: activeTask.rev,
          number: versionNumber,
        });
        applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
        setDirtyDraft({});
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [activeTask, applyServerState, handleApiError],
  );

  const triggerManualExport = useCallback(async (): Promise<boolean> => {
    const tr = transportRef.current;
    if (!tr || !activeTask || inFlightExportRef.current) return false;
    const tid = activeTask.id;
    const capturedSeq = selectionSeqRef.current;
    inFlightExportRef.current = true;
    setExportingWord(true);
    setLastError(null);
    try {
      const st = await tr.exportWord({ task: tid, rev: activeTask.rev });
      applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
      return true;
    } catch (err) {
      const e = handleApiError(err);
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
  }, [activeTask, applyServerState, handleApiError]);

  const downloadExport = useCallback(
    async (exportNumber: number): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
      setLastError(null);
      try {
        const res = await tr.downloadExportFile(activeTask.id, exportNumber);
        triggerBrowserBlobDownload(res.blob, res.filename);
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [activeTask, handleApiError],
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
      setLastError(null);
      const st = fixtureCtrlRef.current.loadSampleSnapshot(sampleId);
      desiredTaskIdRef.current = st.task?.id ?? null;
      setTurnAuth(DEFAULT_AUTH);
      setDirtyDraft({});
      setFocusedRefCode(null);
      applyServerState(st, {
        selectIfReturned: true,
        forceAcceptRev: true,
        expectedSelectionSeq: mySeq,
        expectedTaskId: st.task?.id ?? null,
      });
    },
    [applyServerState],
  );

  const seedFixtureDrillFiles = useCallback(async () => {
    if (__SWA_APP_MODE__ !== 'fixture' || !fixtureCtrlRef.current || !activeTask) return;
    const tid = activeTask.id;
    const capturedSeq = selectionSeqRef.current;
    setLastError(null);
    try {
      const st = await fixtureCtrlRef.current.seedEnterpriseDrillFiles(tid);
      applyServerState(st, { expectedSelectionSeq: capturedSeq, expectedTaskId: tid });
    } catch (err) {
      handleApiError(err);
    }
  }, [activeTask, applyServerState, handleApiError]);

  const resetFixtureWorkspace = useCallback(() => {
    if (__SWA_APP_MODE__ !== 'fixture' || !fixtureCtrlRef.current) return;
    clearPoller();
    const mySeq = ++selectionSeqRef.current;
    desiredTaskIdRef.current = null;
    pendingTurnsRef.current = {};
    evidenceTouchedByUserRef.current = {};
    autoOpenedCompareTurnRef.current = {};
    const st = fixtureCtrlRef.current.resetFixtureWorkspace();
    setFixtureFaultModeState('none');
    setTurnAuth(DEFAULT_AUTH);
    setDirtyDraft({});
    setComposerByTask({});
    composerByTaskRef.current = {};
    setEvidenceOpenByTask({});
    setLocalDisplaySummaryByTask({});
    setFocusedRefCode(null);
    setLastError(null);
    setPendingNavGuard(null);
    setUnconfirmedTurnTaskIds({});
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
      connection,
      restoringUrlTask,
      refreshCapabilitiesAndState,
      tasks,
      activeTask,
      library,
      localDisplaySummaryByTask,
      selectTask,
      startBlankQuery,
      createNewTask,
      refreshActiveTask,
      hasUnconfirmedPendingTurn: Boolean(activeTask && unconfirmedTurnTaskIds[activeTask.id]),
      pendingNavGuard,
      requestGuardedAction,
      cancelUnsavedGuard,
      discardAndProceedUnsavedGuard,
      saveAndProceedUnsavedGuard,
      activeTransferProvenance,
      recordTransferProvenance,
      perspective,
      setPerspective,
      chatCollapsedInProcess,
      setChatCollapsedInProcess,
      queryEvidenceOpen,
      openQueryEvidence,
      closeQueryEvidence,
      focusedRefCode,
      setFocusedRefCode,
      composerText,
      setComposerText,
      turnAuth,
      setTurnAuth,
      submittingAsk,
      stoppingTask,
      exportingWord,
      savingDraft,
      lastError,
      clearLastError: () => setLastError(null),
      dirtyDraft,
      setDirtyDraftField,
      clearDirtyDraft,
      hasDirtyDraft,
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
      connection,
      restoringUrlTask,
      refreshCapabilitiesAndState,
      tasks,
      activeTask,
      library,
      localDisplaySummaryByTask,
      selectTask,
      startBlankQuery,
      createNewTask,
      refreshActiveTask,
      unconfirmedTurnTaskIds,
      pendingNavGuard,
      requestGuardedAction,
      cancelUnsavedGuard,
      discardAndProceedUnsavedGuard,
      saveAndProceedUnsavedGuard,
      activeTransferProvenance,
      recordTransferProvenance,
      perspective,
      chatCollapsedInProcess,
      queryEvidenceOpen,
      openQueryEvidence,
      closeQueryEvidence,
      focusedRefCode,
      composerText,
      setComposerText,
      turnAuth,
      submittingAsk,
      stoppingTask,
      exportingWord,
      savingDraft,
      lastError,
      dirtyDraft,
      setDirtyDraftField,
      clearDirtyDraft,
      hasDirtyDraft,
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
