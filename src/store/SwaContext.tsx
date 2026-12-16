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
  type State,
  type Task,
  type TaskBrief,
} from '../types/swaProtocol';
import {
  createSwaHttpTransport,
  generateClientTurnId,
  SwaClientError,
  triggerBrowserBlobDownload,
  validateCapabilitiesContract,
  validateUploadBatch,
  type SwaPartsResponse,
  type SwaTransport,
} from '../services/swaClient';
import type { FixtureFaultMode, SwaFixtureController } from '../dev/swaFixtureAdapter';

/**
 * Application-level SWA-4.1 Workspace Store.
 * - Live build (`__SWA_APP_MODE__ === 'live'`): STRICTLY uses same-origin HTTP `/inspection/api/` with ZERO fixture fallback!
 * - Fixture build (`__SWA_APP_MODE__ === 'fixture'`): dynamically loads `swaFixtureAdapter` for standalone walkthroughs.
 * - Single active 1000ms poller while `task.busy` is true.
 * - Preserves composer text, unsaved field edits, scroll refs, selected ref/attachment, and pending per-turn auth across perspective flips!
 * - Prevents duplicate ask submissions, cross-task late response clobbering, and stale lower-rev overwrites.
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

export interface SwaTransferPayload {
  sourceTaskId: string;
  sourceTaskName: string;
  sourceTurnId: string;
  question: string;
  summaryText: string;
  refs: { title: string; version: string; location: string; quote: string; valid: boolean }[];
  pendingWarnings: string[];
}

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

  /** Shared Dual-Perspective State (NEVER unmounts chat or loses edits!) */
  perspective: SwaPerspective;
  setPerspective: (p: SwaPerspective) => void;
  chatCollapsedInProcess: boolean;
  setChatCollapsedInProcess: (v: boolean) => void;
  focusedRefCode: string | null;
  setFocusedRefCode: (ref: string | null) => void;

  /** Composer & Per-Turn Independent Authorization */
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
  saveDirtyDraft: () => Promise<boolean>;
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

  const [composerText, setComposerText] = useState('');
  const [turnAuth, setTurnAuth] = useState<SwaTurnAuth>(DEFAULT_AUTH);
  const [dirtyDraft, setDirtyDraft] = useState<Partial<Record<Field, string>>>({});

  const [submittingAsk, setSubmittingAsk] = useState(false);
  const [stoppingTask, setStoppingTask] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastError, setLastError] = useState<SwaContextValue['lastError']>(null);

  // Refs for strict concurrency, anti-stale rev, and single-poller guarantees
  const activeTaskIdRef = useRef<string | null>(null);
  const activeRevRef = useRef<number>(0);
  const inFlightAskRef = useRef<boolean>(false);
  const inFlightExportRef = useRef<boolean>(false);
  const pendingTurnByTaskRef = useRef<Record<string, string>>({});
  const pollTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const clearPoller = useCallback(() => {
    if (pollTimerRef.current !== null) {
      globalThis.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  /**
   * Apply incoming server State safely:
   * - Always refreshes `tasks` list and `library`.
   * - NEVER allows a late response for an old taskId to clobber the currently selected task!
   * - NEVER allows a stale lower-rev response to overwrite a newer rev of the same task (unless `forceAcceptRev`).
   */
  const applyServerState = useCallback(
    (incoming: State, opts?: { selectIfReturned?: boolean; forceAcceptRev?: boolean }) => {
      setTasks(incoming.tasks || []);
      if (incoming.library) {
        setLibrary(incoming.library);
      }

      if (!incoming.task) {
        if (opts?.selectIfReturned) {
          activeTaskIdRef.current = null;
          activeRevRef.current = 0;
          setActiveTask(null);
          writeTaskIdToUrl(null);
        }
        return;
      }

      const t = incoming.task;
      if (opts?.selectIfReturned) {
        activeTaskIdRef.current = t.id;
        activeRevRef.current = t.rev;
        setActiveTask(t);
        writeTaskIdToUrl(t.id);
        return;
      }

      // Guard 1: cross-task late response MUST NOT overwrite current task!
      if (activeTaskIdRef.current && t.id !== activeTaskIdRef.current) {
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
      activeRevRef.current = t.rev;
      setActiveTask(t);
      writeTaskIdToUrl(t.id);
    },
    [],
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

      const requestedTaskId = activeTaskIdRef.current || readTaskIdFromUrl();
      const st = await tr.getState(requestedTaskId);
      applyServerState(st, { selectIfReturned: Boolean(st.task), forceAcceptRev: true });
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
    let alive = true;

    const tick = async () => {
      if (!alive || activeTaskIdRef.current !== targetId || !transportRef.current) return;
      try {
        const st = await transportRef.current.getState(targetId);
        if (!alive || activeTaskIdRef.current !== targetId) return;
        applyServerState(st);
        if (st.task && st.task.busy) {
          pollTimerRef.current = globalThis.setTimeout(tick, 1000);
        }
      } catch (err) {
        if (!alive) return;
        handleApiError(err);
        // Back off gently to 1500ms on transient poll error without blind resend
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
      // Switching to a different task MUST reset pending per-turn authorization & dirty edits!
      if (taskId !== activeTaskIdRef.current) {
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
        applyServerState(st, { selectIfReturned: true, forceAcceptRev: true });
      } catch (err) {
        handleApiError(err);
      }
    },
    [applyServerState, clearPoller, handleApiError],
  );

  const createNewTask = useCallback(
    async (params: { name: string; context: Context }): Promise<Task | null> => {
      const tr = transportRef.current;
      if (!tr) return null;
      setLastError(null);
      try {
        const st = await tr.createTask(params);
        setTurnAuth({
          publicSearch: params.context.kind === 'query',
          allowDraft: false,
          draftFields: [],
          allowExport: false,
        });
        setDirtyDraft({});
        setFocusedRefCode(null);
        applyServerState(st, { selectIfReturned: true, forceAcceptRev: true });
        return st.task;
      } catch (err) {
        handleApiError(err);
        return null;
      }
    },
    [applyServerState, handleApiError],
  );

  const refreshActiveTask = useCallback(
    async (forceAcceptRev = true) => {
      const tr = transportRef.current;
      const tid = activeTaskIdRef.current;
      if (!tr) return;
      try {
        const st = await tr.getState(tid);
        applyServerState(st, { selectIfReturned: Boolean(tid), forceAcceptRev });
        setLastError(null);
      } catch (err) {
        handleApiError(err);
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

      const q = (opts?.overrideQuestion ?? composerText).trim();
      if (!q) return false;

      inFlightAskRef.current = true;
      setSubmittingAsk(true);
      setLastError(null);

      try {
        let targetTask = activeTask;
        if (!targetTask) {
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
          applyServerState(created, { selectIfReturned: true, forceAcceptRev: true });
          targetTask = created.task;
        }
        if (!targetTask) {
          throw new SwaClientError('无法建立会话任务，请检查服务连接。');
        }

        const isQueryOnly = targetTask.context.kind === 'query' || Boolean(opts?.forceReadOnly);
        const turnId = generateClientTurnId();
        pendingTurnByTaskRef.current[targetTask.id] = turnId;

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

        const nextState = await tr.ask(payload);
        applyServerState(nextState);

        // Clear composer ONLY after server confirms acceptance!
        if (opts?.overrideQuestion === undefined) {
          setComposerText('');
        }
        // Per-turn authorization MUST reset immediately after submitting this turn!
        setTurnAuth((prev) => ({
          publicSearch: prev.publicSearch,
          allowDraft: false,
          draftFields: [],
          allowExport: false,
        }));
        return true;
      } catch (err) {
        const e = handleApiError(err);
        // Network / timeout recovery: inspect server state FIRST before allowing retry (never blind resend!)
        if (e.isNetworkOrTimeout && activeTaskIdRef.current) {
          try {
            const recovered = await tr.getState(activeTaskIdRef.current);
            applyServerState(recovered);
          } catch {
            /* keep original network error visible & composerText preserved */
          }
        }
        return false;
      } finally {
        inFlightAskRef.current = false;
        setSubmittingAsk(false);
      }
    },
    [activeTask, applyServerState, composerText, handleApiError, turnAuth],
  );

  const stopCurrentTask = useCallback(async () => {
    const tr = transportRef.current;
    if (!tr || !activeTask) return;
    setStoppingTask(true);
    try {
      const st = await tr.stop({ task: activeTask.id, rev: activeTask.rev });
      applyServerState(st);
      // Confirm stopped via GET state if still busy
      if (st.task?.busy) {
        const refreshed = await tr.getState(activeTask.id);
        applyServerState(refreshed);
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
      setLastError(null);
      try {
        const st = await tr.upload({
          task: activeTask.id,
          rev: activeTask.rev,
          category: params.category,
          version: params.version,
          files: params.files,
        });
        applyServerState(st);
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
      setLastError(null);
      try {
        const st = await tr.paste({
          task: activeTask.id,
          rev: activeTask.rev,
          name: params.name,
          text: params.text,
          category: params.category,
          version: params.version,
        });
        applyServerState(st);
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
      setLastError(null);
      try {
        const st = await tr.removeAttachment({
          task: activeTask.id,
          rev: activeTask.rev,
          attachment: attachmentId,
        });
        applyServerState(st);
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

  const saveDirtyDraft = useCallback(async (): Promise<boolean> => {
    const tr = transportRef.current;
    if (!tr || !activeTask) return false;
    // Submit ONLY manually changed fields — NEVER full overwrite!
    const delta: Partial<Record<Field, string>> = {};
    let count = 0;
    for (const f of SWA_FIELDS) {
      if (dirtyDraft[f] !== undefined && dirtyDraft[f] !== activeTask.draft[f]) {
        delta[f] = dirtyDraft[f];
        count += 1;
      }
    }
    if (count === 0) return true;
    setSavingDraft(true);
    setLastError(null);
    try {
      const st = await tr.saveDraft({ task: activeTask.id, rev: activeTask.rev, draft: delta });
      applyServerState(st);
      setDirtyDraft({});
      return true;
    } catch (err) {
      handleApiError(err);
      return false;
    } finally {
      setSavingDraft(false);
    }
  }, [activeTask, applyServerState, dirtyDraft, handleApiError]);

  const decideProposals = useCallback(
    async (fields: Field[]): Promise<boolean> => {
      const tr = transportRef.current;
      if (!tr || !activeTask) return false;
      setLastError(null);
      try {
        const st = await tr.decideProposals({
          task: activeTask.id,
          rev: activeTask.rev,
          fields,
        });
        applyServerState(st);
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
      setLastError(null);
      try {
        const st = await tr.restoreVersion({
          task: activeTask.id,
          rev: activeTask.rev,
          number: versionNumber,
        });
        applyServerState(st);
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
    inFlightExportRef.current = true;
    setExportingWord(true);
    setLastError(null);
    try {
      const st = await tr.exportWord({ task: activeTask.id, rev: activeTask.rev });
      applyServerState(st);
      return true;
    } catch (err) {
      const e = handleApiError(err);
      if (e.isNetworkOrTimeout && activeTaskIdRef.current) {
        // Recover export version list from server instead of blind duplicate generation!
        try {
          const recovered = await tr.getState(activeTaskIdRef.current);
          applyServerState(recovered);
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
      setLastError(null);
      const st = fixtureCtrlRef.current.loadSampleSnapshot(sampleId);
      setTurnAuth(DEFAULT_AUTH);
      setDirtyDraft({});
      setFocusedRefCode(null);
      applyServerState(st, { selectIfReturned: true, forceAcceptRev: true });
    },
    [applyServerState],
  );

  const seedFixtureDrillFiles = useCallback(async () => {
    if (!fixtureCtrlRef.current || !activeTask) return;
    setLastError(null);
    try {
      const st = await fixtureCtrlRef.current.seedEnterpriseDrillFiles(activeTask.id);
      applyServerState(st);
    } catch (err) {
      handleApiError(err);
    }
  }, [activeTask, applyServerState, handleApiError]);

  const resetFixtureWorkspace = useCallback(() => {
    if (!fixtureCtrlRef.current) return;
    clearPoller();
    const st = fixtureCtrlRef.current.resetFixtureWorkspace();
    setFixtureFaultModeState('none');
    setTurnAuth(DEFAULT_AUTH);
    setDirtyDraft({});
    setComposerText('');
    setFocusedRefCode(null);
    setLastError(null);
    applyServerState(st, { selectIfReturned: true, forceAcceptRev: true });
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
      perspective,
      chatCollapsedInProcess,
      focusedRefCode,
      composerText,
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
