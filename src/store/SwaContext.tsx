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
 * Application-level SWA-4.1 Workspace Store (R4-fix1).
 * Fixes verified against host integration return (UI-RETURN.md):
 * - 08-switch: Per-task isolated composer drafts (`composerByTask`) so creating/switching tasks
 *   never copies Task A's unsent text into Task B, while returning to Task A restores it.
 * - 10-late: Monotonic `selectionSeqRef` + `desiredTaskIdRef` guards prevent late `GET state`
 *   responses for an older selected task from hijacking the active task or URL!
 * - 10-cut-check: Tracks unconfirmed `client_turn_id` + submitted text in `pendingTurnsRef` and
 *   reconciles on EVERY server state refresh (auto recovery, manual refresh, poll): once the server
 *   echoes that `client_turn_id`, resets one-shot `allowDraft/draftFields/allowExport` back to
 *   read-only discussion and clears the already-sent text (preserving any newer edits!).
 * - 02-transfer: Persists independent read-only transfer provenance keyed by target `task.id` in
 *   isolated localStorage (`anxun_zhicha_swa_transfer_trace_v4`), surviving page refreshes without
 *   copying old `E` ref codes or violating SWA-4.1 `/new` contract.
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

interface PendingTurnRecord {
  taskId: string;
  clientTurnId: string;
  submittedText: string;
  composerKeyAtSubmit: string;
}

export const SWA_TRANSFER_TRACE_STORAGE_KEY = 'anxun_zhicha_swa_transfer_trace_v4';
const BLANK_COMPOSER_KEY = '__blank__';

interface SwaContextValue {
  isLiveBuild: boolean;
  connection: SwaConnectionStatus;
  refreshCapabilitiesAndState: () => Promise<void>;

  /** Tasks & active task (single app-level shared task!) */
  tasks: TaskBrief[];
  activeTask: Task | null;
  library: { total: number; readable: number } | null;
  selectTask: (taskId: string | null) => Promise<void>;
  createNewTask: (params: { name: string; context: Context }) => Promise<Task | null>;
  refreshActiveTask: (forceAcceptRev?: boolean) => Promise<void>;

  /** Read-only transfer provenance (02-transfer, browser-local isolated storage) */
  activeTransferProvenance: SwaTransferProvenance | null;
  recordTransferProvenance: (provenance: SwaTransferProvenance) => void;

  /** Shared Dual-Perspective State (NEVER unmounts chat or loses edits!) */
  perspective: SwaPerspective;
  setPerspective: (p: SwaPerspective) => void;
  chatCollapsedInProcess: boolean;
  setChatCollapsedInProcess: (v: boolean) => void;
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

  const [connection, setConnection] = useState<SwaConnectionStatus>({
    phase: 'loading',
    capabilities: null,
    errorMessage: null,
  });

  const [tasks, setTasks] = useState<TaskBrief[]>([]);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [library, setLibrary] = useState<{ total: number; readable: number } | null>(null);

  const [perspective, setPerspective] = useState<SwaPerspective>('process');
  const [chatCollapsedInProcess, setChatCollapsedInProcess] = useState(false);
  const [focusedRefCode, setFocusedRefCode] = useState<string | null>(null);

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

  const [submittingAsk, setSubmittingAsk] = useState(false);
  const [stoppingTask, setStoppingTask] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastError, setLastError] = useState<SwaContextValue['lastError']>(null);

  // Refs for strict concurrency, anti-stale rev, 10-late selection sequencing & 10-cut-check reconciliation
  const activeTaskIdRef = useRef<string | null>(null);
  const desiredTaskIdRef = useRef<string | null>(null);
  const selectionSeqRef = useRef<number>(0);
  const activeRevRef = useRef<number>(0);
  const inFlightAskRef = useRef<boolean>(false);
  const inFlightExportRef = useRef<boolean>(false);
  const pendingTurnsRef = useRef<Record<string, PendingTurnRecord>>({});
  const pollTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const activeComposerKey = activeTask?.id || BLANK_COMPOSER_KEY;
  const composerText = composerByTask[activeComposerKey] ?? '';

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

  /**
   * 10-cut-check FIX: Reconcile any unconfirmed `client_turn_id` against freshly synced server messages.
   * Once the server confirms receipt (via normal POST, auto recovery, manual sync, or poll):
   * - Reset one-shot draft/export authorization back to default read-only discussion.
   * - Clear composer ONLY if it still holds the exact sent text (never wipe newer user edits!).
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

      if (check.shouldClearComposer) {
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

  /**
   * Apply incoming server State safely:
   * - Always refreshes `tasks` list and `library`.
   * - 10-late FIX: When `expectedSelectionSeq` is provided, rejects late responses from older selections!
   * - NEVER allows a late response for an old taskId to clobber the currently selected task!
   * - NEVER allows a stale lower-rev response to overwrite a newer rev of the same task (unless `forceAcceptRev`).
   * - 10-cut-check FIX: Always reconciles `pendingTurnsRef` whenever a matching task state arrives!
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

      // 10-late FIX: Drop late responses belonging to superseded selection requests!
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
        return;
      }

      // Guard 1: cross-task late response MUST NOT overwrite current task!
      if (activeTaskIdRef.current && t.id !== activeTaskIdRef.current) {
        return;
      }
      if (desiredTaskIdRef.current && t.id !== desiredTaskIdRef.current) {
        return;
      }
      // Guard 2: lower-rev stale response MUST NOT overwrite newer rev!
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
    },
    [reconcileAcceptedTurn],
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
    }
  }, [applyServerState, isLiveBuild]);

  useEffect(() => {
    if (!fixtureReady) return;
    void refreshCapabilitiesAndState();
  }, [fixtureReady, refreshCapabilitiesAndState]);

  // Single active poller (1000ms, within 800-1500ms contract) while `activeTask?.busy === true`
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
      clearPoller();
      // 10-late FIX: Increment selection sequence & record latest desired target BEFORE async GET!
      const mySeq = ++selectionSeqRef.current;
      const switchingTask = taskId !== activeTaskIdRef.current;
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

  const createNewTask = useCallback(
    async (params: { name: string; context: Context }): Promise<Task | null> => {
      const tr = transportRef.current;
      if (!tr) return null;
      clearPoller();
      const mySeq = ++selectionSeqRef.current;
      setLastError(null);
      try {
        const st = await tr.createTask(params);
        if (mySeq !== selectionSeqRef.current) {
          // User switched elsewhere while creating; refresh sidebar list only!
          setTasks(st.tasks || []);
          return st.task;
        }
        const createdId = st.task?.id ?? null;
        desiredTaskIdRef.current = createdId;
        // 08-switch FIX: New task starts with clean empty composer (never inherits previous task text!)
        if (createdId) {
          setComposerTextForKey(createdId, '');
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
          desiredTaskIdRef.current = created.task?.id ?? null;
          applyServerState(created, {
            selectIfReturned: true,
            forceAcceptRev: true,
            expectedSelectionSeq: mySeq,
            expectedTaskId: created.task?.id ?? null,
          });
          targetTask = created.task;
          composerKeyAtSubmit = BLANK_COMPOSER_KEY;
        }
        if (!targetTask) {
          throw new SwaClientError('无法建立会话任务，请检查服务连接。');
        }

        const isQueryOnly = targetTask.context.kind === 'query' || Boolean(opts?.forceReadOnly);
        const turnId = generateClientTurnId();

        // 10-cut-check FIX: Register pending turn BEFORE network call so recovery via GET state reconciles it!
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

        // Clear composer & per-turn auth immediately on confirmed acceptance
        delete pendingTurnsRef.current[targetTask.id];
        if (opts?.overrideQuestion === undefined) {
          setComposerTextForKey(composerKeyAtSubmit, '');
          if (composerKeyAtSubmit !== targetTask.id) {
            setComposerTextForKey(targetTask.id, '');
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
        // Network / dropped-response recovery: inspect server state FIRST & reconcile accepted turn!
        const tid = activeTaskIdRef.current;
        const capturedSeq = selectionSeqRef.current;
        if (e.isNetworkOrTimeout && tid) {
          try {
            const recovered = await tr.getState(tid);
            applyServerState(recovered, {
              forceAcceptRev: true,
              expectedSelectionSeq: capturedSeq,
              expectedTaskId: tid,
            });
          } catch {
            /* keep original network error visible, composer preserved, and pendingTurnsRef intact for manual sync! */
          }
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

  const hasDirtyDraft = useMemo(() => {
    if (!activeTask) return false;
    return SWA_FIELDS.some(
      (f) => dirtyDraft[f] !== undefined && dirtyDraft[f] !== activeTask.draft[f],
    );
  }, [activeTask, dirtyDraft]);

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

  // Fixture-only helpers (no-op in live build)
  const setFixtureFaultMode = useCallback(
    (mode: FixtureFaultMode) => {
      if (!fixtureCtrlRef.current) return;
      fixtureCtrlRef.current.setFaultMode(mode);
      setFixtureFaultModeState(mode);
      void refreshCapabilitiesAndState();
    },
    [refreshCapabilitiesAndState],
  );

  const loadFixtureSample = useCallback(
    async (sampleId: string) => {
      if (!fixtureCtrlRef.current) return;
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
    if (!fixtureCtrlRef.current || !activeTask) return;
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
    if (!fixtureCtrlRef.current) return;
    clearPoller();
    const mySeq = ++selectionSeqRef.current;
    desiredTaskIdRef.current = null;
    pendingTurnsRef.current = {};
    const st = fixtureCtrlRef.current.resetFixtureWorkspace();
    setFixtureFaultModeState('none');
    setTurnAuth(DEFAULT_AUTH);
    setDirtyDraft({});
    setComposerByTask({});
    composerByTaskRef.current = {};
    setFocusedRefCode(null);
    setLastError(null);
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
      refreshCapabilitiesAndState,
      tasks,
      activeTask,
      library,
      selectTask,
      createNewTask,
      refreshActiveTask,
      activeTransferProvenance,
      recordTransferProvenance,
      perspective,
      setPerspective,
      chatCollapsedInProcess,
      setChatCollapsedInProcess,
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
      refreshCapabilitiesAndState,
      tasks,
      activeTask,
      library,
      selectTask,
      createNewTask,
      refreshActiveTask,
      activeTransferProvenance,
      recordTransferProvenance,
      perspective,
      chatCollapsedInProcess,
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
