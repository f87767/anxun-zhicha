import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderPlus,
  HelpCircle,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Tag,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  ALL_MATERIAL_PURPOSE_TAGS,
  QUALITY_TAG_CLS,
  READ_STATUS_META,
  type MaterialInventoryFile,
  type MaterialPurposeTag,
  type MaterialRecommendation,
  type MaterialReviewSessionState,
  type MaterialSourceHighlight,
  type RecommendationGroupKey,
} from '../../types/materialReview';
import {
  buildGoalOnlyGuidance,
  buildLiveInventoryFromTask,
  buildLiveRecommendations,
  isSupportedInLiveSwa,
} from '../../utils/materialReviewLive';
import { buildEntitlementScopeSignature } from '../../utils/productRouting';
import { useSwa } from '../../store/SwaContext';
import { MaterialSourceDrawer } from './MaterialSourceDrawer';

const S02_STORAGE_PREFIX = 'anxun_zhicha_s02_material_review_v1::';

interface PersistedScopeStore {
  sessions: Record<string, MaterialReviewSessionState>;
  taskOrder: string[];
}

interface Props {
  onOpenDraftTab: () => void;
  onOpenAssistant?: () => void;
  onSelectSavedTask?: (taskId: string) => void;
}

function loadScopedStore(scopeSig: string): PersistedScopeStore {
  try {
    const raw = globalThis.localStorage?.getItem(`${S02_STORAGE_PREFIX}${scopeSig}`);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedScopeStore;
      if (parsed && parsed.sessions && Array.isArray(parsed.taskOrder)) {
        return parsed;
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { sessions: {}, taskOrder: [] };
}

function sanitizeSessionForStorage(s: MaterialReviewSessionState): MaterialReviewSessionState {
  // Never persist verbatim content for revoked files (B09)!
  return {
    ...s,
    files: s.files.map((f) =>
      f.revoked
        ? {
            ...f,
            excelSheets: undefined,
            jsonPreview: undefined,
            textParagraphs: undefined,
            highlights: [],
          }
        : f,
    ),
  };
}

function saveScopedStore(scopeSig: string, data: PersistedScopeStore): void {
  try {
    const sanitized: PersistedScopeStore = {
      taskOrder: data.taskOrder,
      sessions: Object.fromEntries(
        Object.entries(data.sessions).map(([k, v]) => [k, sanitizeSessionForStorage(v)]),
      ),
    };
    globalThis.localStorage?.setItem(`${S02_STORAGE_PREFIX}${scopeSig}`, JSON.stringify(sanitized));
  } catch {
    /* ignore quota errors */
  }
}

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatShortStamp(iso: string | null): string {
  if (!iso) return '';
  const n = iso.replace('T', ' ');
  return n.length >= 16 ? n.slice(5, 16) : n;
}

const GROUP_META: Record<
  RecommendationGroupKey,
  { title: string; badgeCls: string; emptyText: string }
> = {
  ready: {
    title: '可直接做',
    badgeCls: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]',
    emptyText: '当前暂无完整齐备的核对项',
  },
  partial: {
    title: '可先做一部分',
    badgeCls: 'bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]',
    emptyText: '当前暂无部分覆盖项',
  },
  missing_material: {
    title: '还缺材料',
    badgeCls: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]',
    emptyText: '当前未发现缺失关键材料',
  },
};

/**
 * Section 02《资料协同排查》Workspace (Screens 1, 2, 3 + Screen 4 Source Viewer).
 *
 * - Strictly isolated by `(enterpriseId, userId, taskId)`.
 * - In `live` build (`__SWA_APP_MODE__ === 'live'`): uses ONLY `materialReviewLive.ts` + real SWA-4.1
 *   attachments (`TXT/DOCX/PDF`) & `GET /parts`, with ZERO demo datasets or fixture parser imported!
 * - In `fixture` mode: dynamically loads `src/dev/materialFileParser.ts` to parse real user-uploaded
 *   `.xlsx`, `.json`, `.txt`, folders, OR clearly-labeled demo bundles (`甲厂首次` / `乙厂独立核对`).
 */
export const MaterialReviewWorkspace: React.FC<Props> = ({
  onOpenDraftTab,
  onOpenAssistant,
  onSelectSavedTask,
}) => {
  const {
    isLiveBuild,
    entitlements,
    activeTask,
    tasks,
    switchingToTaskId,
    uploadFiles,
    fetchAttachmentParts,
  } = useSwa();

  const scopeSig = buildEntitlementScopeSignature(entitlements);
  const canWrite =
    entitlements.status === 'ready' &&
    entitlements.products.hazard &&
    entitlements.permissions.hazardWrite;
  const isSwitching = Boolean(switchingToTaskId);
  const taskId = activeTask?.id || '';

  const [scopeStore, setScopeStore] = useState<PersistedScopeStore>(() => loadScopedStore(scopeSig));
  const [goalDraft, setGoalDraft] = useState<string>('');
  const [editingGoalInline, setEditingGoalInline] = useState<boolean>(false);
  const [processingFiles, setProcessingFiles] = useState<boolean>(false);
  const [intakeNotice, setIntakeNotice] = useState<string | null>(null);
  const [editingTagsFileId, setEditingTagsFileId] = useState<string | null>(null);
  const [viewerTarget, setViewerTarget] = useState<{
    fileId: string;
    highlight: MaterialSourceHighlight | null;
  } | null>(null);
  const [replacingFileId, setReplacingFileId] = useState<string | null>(null);
  const [liveOverrides, setLiveOverrides] = useState<
    Record<
      string,
      {
        purposeTags?: MaterialPurposeTag[];
        purposeEditedByUser?: boolean;
        skipped?: boolean;
      }
    >
  >({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  // Immediately isolate & reload store whenever enterprise/user scope changes (B07!)
  useEffect(() => {
    const loaded = loadScopedStore(scopeSig);
    setScopeStore(loaded);
    setViewerTarget(null);
    setEditingTagsFileId(null);
    setIntakeNotice(null);
    setLiveOverrides({});
  }, [scopeSig]);

  // Sync goal input & reset transient drawers when switching tasks
  const storedSession: MaterialReviewSessionState | null = taskId
    ? scopeStore.sessions[taskId] || null
    : null;

  useEffect(() => {
    setViewerTarget(null);
    setEditingTagsFileId(null);
    setEditingGoalInline(false);
    setIntakeNotice(null);
    setGoalDraft(storedSession?.goal || '');
  }, [taskId, scopeSig]);

  const persistSession = useCallback(
    (nextSession: MaterialReviewSessionState) => {
      setScopeStore((prev) => {
        const nextOrder = [
          nextSession.taskId,
          ...prev.taskOrder.filter((id) => id !== nextSession.taskId),
        ];
        const next: PersistedScopeStore = {
          sessions: { ...prev.sessions, [nextSession.taskId]: nextSession },
          taskOrder: nextOrder,
        };
        saveScopedStore(scopeSig, next);
        return next;
      });
    },
    [scopeSig],
  );

  // In live build, inventory files derive strictly from real `activeTask.attachments`!
  const effectiveSession = useMemo<MaterialReviewSessionState | null>(() => {
    if (!activeTask) return null;
    if (isLiveBuild) {
      const liveFiles = buildLiveInventoryFromTask(activeTask, liveOverrides);
      const baseGoal = storedSession?.goal ?? '';
      const hasFiles = liveFiles.length > 0;
      const phase =
        storedSession?.phase === 'inventoried' || hasFiles
          ? 'inventoried'
          : storedSession?.phase || 'intake';
      return {
        taskId: activeTask.id,
        goal: baseGoal,
        phase,
        lastInventoriedAt:
          storedSession?.lastInventoriedAt || (hasFiles ? activeTask.updated : null),
        files: liveFiles,
        recommendations: buildLiveRecommendations(baseGoal, liveFiles),
        deferredRecommendationIds: storedSession?.deferredRecommendationIds || [],
        demoBundleLabel: null,
      };
    }

    if (storedSession) return storedSession;
    return {
      taskId: activeTask.id,
      goal: '',
      phase: 'intake',
      lastInventoriedAt: null,
      files: [],
      recommendations: [],
      deferredRecommendationIds: [],
      demoBundleLabel: null,
    };
  }, [activeTask, isLiveBuild, liveOverrides, storedSession]);

  // Helper to recompute recommendations in fixture mode after any file/goal/revocation mutation
  const recomputeFixtureSession = useCallback(
    async (
      base: MaterialReviewSessionState,
      nextFiles: MaterialInventoryFile[],
      nextGoal: string,
      nextPhase: MaterialReviewSessionState['phase'],
      demoLabel?: string | null,
    ) => {
      if (__SWA_APP_MODE__ !== 'fixture') return;
      const mod = await import('../../dev/materialFileParser');
      const recs = mod.buildFixtureRecommendations(nextGoal, nextFiles);
      const updated: MaterialReviewSessionState = {
        ...base,
        goal: nextGoal,
        phase: nextPhase,
        lastInventoriedAt:
          nextPhase === 'inventoried' ? new Date().toISOString() : base.lastInventoriedAt,
        files: nextFiles,
        recommendations: recs,
        demoBundleLabel: demoLabel !== undefined ? demoLabel : base.demoBundleLabel,
      };
      persistSession(updated);
    },
    [persistSession],
  );

  // Handle adding real browser files (multiple files OR folder selection!)
  const handleAddFiles = async (fileList: FileList | File[], autoInventory = false) => {
    if (!activeTask || !effectiveSession || !canWrite || isSwitching) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setIntakeNotice(null);

    if (isLiveBuild) {
      // STRICT LIVE GUARD (B11): Only upload TXT/DOCX/PDF to real SWA-4.1 `/upload`; refuse Excel/JSON/folders honestly!
      const supported = files.filter((f) => isSupportedInLiveSwa(f.name));
      const unsupported = files.filter((f) => !isSupportedInLiveSwa(f.name));
      if (unsupported.length > 0) {
        setIntakeNotice(
          `当前线上联调版本暂不支持上传 ${unsupported
            .map((f) => f.name)
            .join('、')}（目前服务端仅支持 TXT、DOCX、PDF；Excel / JSON / 文件夹盘点正在后端 R6-01 联调准备中，已拦截未发往服务端）。`,
        );
      }
      if (supported.length === 0) return;
      setProcessingFiles(true);
      try {
        const ok = await uploadFiles({
          category: '现场记录',
          version: '待核版本',
          files: supported,
        });
        if (ok) {
          persistSession({
            ...effectiveSession,
            goal: goalDraft.trim() || effectiveSession.goal,
            phase: 'inventoried',
            lastInventoriedAt: new Date().toISOString(),
          });
        }
      } finally {
        setProcessingFiles(false);
      }
      return;
    }

    // FIXTURE MODE: Genuine browser parsing for TXT / JSON / XLSX / DOCX / PDF
    if (__SWA_APP_MODE__ === 'fixture') {
      setProcessingFiles(true);
      try {
        const mod = await import('../../dev/materialFileParser');
        const parsedBatch: MaterialInventoryFile[] = [];
        for (let i = 0; i < files.length; i += 1) {
          const f = files[i];
          const buf = new Uint8Array(await f.arrayBuffer());
          const rel =
            (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
          const item = await mod.parseSingleFixtureMaterial(
            {
              name: f.name,
              relativePath: rel,
              bytes: buf,
              sourceOrigin: 'fixture_user_file',
            },
            Date.now() + i,
          );
          parsedBatch.push(item);
        }

        // B10: Replace same-name/same-path files when re-uploaded with updated content (never keep stale digest!)
        const merged = [...effectiveSession.files];
        for (const incoming of parsedBatch) {
          const sameIdx = merged.findIndex(
            (existing) =>
              existing.relativePath === incoming.relativePath || existing.name === incoming.name,
          );
          if (sameIdx >= 0) {
            merged[sameIdx] = incoming;
          } else {
            merged.push(incoming);
          }
        }
        const nextPhase =
          autoInventory || effectiveSession.phase === 'inventoried'
            ? 'inventoried'
            : effectiveSession.phase;
        await recomputeFixtureSession(
          effectiveSession,
          merged,
          goalDraft.trim() || effectiveSession.goal,
          nextPhase,
        );
      } finally {
        setProcessingFiles(false);
      }
    }
  };

  // Single-file replace (B09 / B10) without wiping other files!
  const handleReplaceSingleFile = async (targetFileId: string, file: File) => {
    if (!effectiveSession || !canWrite || isSwitching) return;
    if (isLiveBuild) {
      await handleAddFiles([file], true);
      return;
    }
    if (__SWA_APP_MODE__ !== 'fixture') return;
    setProcessingFiles(true);
    try {
      const mod = await import('../../dev/materialFileParser');
      const buf = new Uint8Array(await file.arrayBuffer());
      const parsed = await mod.parseSingleFixtureMaterial(
        {
          name: file.name,
          relativePath: file.name,
          bytes: buf,
          sourceOrigin: 'fixture_user_file',
        },
        Date.now(),
      );
      const nextFiles = effectiveSession.files.map((f) => (f.id === targetFileId ? parsed : f));
      await recomputeFixtureSession(
        effectiveSession,
        nextFiles,
        effectiveSession.goal,
        'inventoried',
      );
      if (viewerTarget?.fileId === targetFileId) {
        setViewerTarget({ fileId: parsed.id, highlight: parsed.highlights[0] || null });
      }
      setIntakeNotice(`已替换文件「${file.name}」并重新盘点（其余资料保持不变）。`);
    } finally {
      setProcessingFiles(false);
    }
  };

  // Fixture-only demo bundle loader (`甲厂首次` / `乙厂独立核对`) — 100% dead-code-eliminated in live build!
  const handleLoadDemoBundle = async (bundleKey: 'alpha' | 'beta') => {
    if (__SWA_APP_MODE__ !== 'fixture' || !effectiveSession || !canWrite || isSwitching) return;
    setProcessingFiles(true);
    setIntakeNotice(null);
    try {
      const mod = await import('../../dev/materialFileParser');
      const bundle = mod.buildDemoBundleInputs(bundleKey);
      const parsed: MaterialInventoryFile[] = [];
      for (let i = 0; i < bundle.inputs.length; i += 1) {
        parsed.push(await mod.parseSingleFixtureMaterial(bundle.inputs[i], i + 1));
      }
      const nextGoal = goalDraft.trim() || bundle.defaultGoal;
      setGoalDraft(nextGoal);
      await recomputeFixtureSession(
        effectiveSession,
        parsed,
        nextGoal,
        'inventoried',
        bundle.label,
      );
    } finally {
      setProcessingFiles(false);
    }
  };

  // Start inventory OR show goal-only required materials guidance
  const handlePrimaryStart = async () => {
    if (!effectiveSession || isSwitching) return;
    const trimmedGoal = goalDraft.trim();
    const hasFiles = effectiveSession.files.length > 0;
    if (!trimmedGoal && !hasFiles) return;

    if (!hasFiles && trimmedGoal) {
      persistSession({
        ...effectiveSession,
        goal: trimmedGoal,
        phase: 'goal_guidance',
      });
      return;
    }

    if (isLiveBuild) {
      persistSession({
        ...effectiveSession,
        goal: trimmedGoal,
        phase: 'inventoried',
        lastInventoriedAt: new Date().toISOString(),
      });
      return;
    }

    await recomputeFixtureSession(
      effectiveSession,
      effectiveSession.files,
      trimmedGoal,
      'inventoried',
    );
  };

  // Update inline goal after inventory (re-orders recommendations immediately!)
  const handleApplyUpdatedGoal = async () => {
    if (!effectiveSession) return;
    const nextGoal = goalDraft.trim();
    setEditingGoalInline(false);
    if (isLiveBuild) {
      persistSession({ ...effectiveSession, goal: nextGoal });
      return;
    }
    await recomputeFixtureSession(
      effectiveSession,
      effectiveSession.files,
      nextGoal,
      effectiveSession.phase,
    );
  };

  // Edit multi-tag content purpose with adopt / undo preservation (B06!)
  const handleTogglePurposeTag = async (fileId: string, tag: MaterialPurposeTag) => {
    if (!effectiveSession || !canWrite) return;
    if (isLiveBuild) {
      setLiveOverrides((prev) => {
        const curFile = effectiveSession.files.find((f) => f.id === fileId);
        const curTags = prev[fileId]?.purposeTags || curFile?.purposeTags || ['待定'];
        const exists = curTags.includes(tag);
        const nextTags = exists
          ? curTags.filter((t) => t !== tag)
          : [...curTags.filter((t) => t !== '待定'), tag];
        return {
          ...prev,
          [fileId]: {
            ...prev[fileId],
            purposeTags: nextTags.length > 0 ? nextTags : ['待定'],
            purposeEditedByUser: true,
          },
        };
      });
      return;
    }
    const nextFiles = effectiveSession.files.map((f) => {
      if (f.id !== fileId) return f;
      const exists = f.purposeTags.includes(tag);
      const nextTags = exists
        ? f.purposeTags.filter((t) => t !== tag)
        : [...f.purposeTags.filter((t) => t !== '待定'), tag];
      return {
        ...f,
        purposeTags: nextTags.length > 0 ? nextTags : (['待定'] as MaterialPurposeTag[]),
        purposeEditedByUser: true,
      };
    });
    await recomputeFixtureSession(
      effectiveSession,
      nextFiles,
      effectiveSession.goal,
      effectiveSession.phase,
    );
  };

  const handleResetPurposeTags = async (fileId: string) => {
    if (!effectiveSession || !canWrite) return;
    if (isLiveBuild) {
      setLiveOverrides((prev) => {
        const next = { ...prev };
        if (next[fileId]) {
          delete next[fileId].purposeTags;
          next[fileId].purposeEditedByUser = false;
        }
        return next;
      });
      return;
    }
    const nextFiles = effectiveSession.files.map((f) =>
      f.id === fileId
        ? { ...f, purposeTags: [...f.suggestedPurposeTags], purposeEditedByUser: false }
        : f,
    );
    await recomputeFixtureSession(
      effectiveSession,
      nextFiles,
      effectiveSession.goal,
      effectiveSession.phase,
    );
  };

  const handleToggleSkipFile = async (fileId: string) => {
    if (!effectiveSession || !canWrite) return;
    if (isLiveBuild) {
      setLiveOverrides((prev) => ({
        ...prev,
        [fileId]: { ...prev[fileId], skipped: !prev[fileId]?.skipped },
      }));
      return;
    }
    const nextFiles = effectiveSession.files.map((f) =>
      f.id === fileId ? { ...f, skipped: !f.skipped } : f,
    );
    await recomputeFixtureSession(
      effectiveSession,
      nextFiles,
      effectiveSession.goal,
      effectiveSession.phase,
    );
  };

  const handleRemoveFile = async (fileId: string) => {
    if (!effectiveSession || !canWrite || isLiveBuild) return;
    const nextFiles = effectiveSession.files.filter((f) => f.id !== fileId);
    if (viewerTarget?.fileId === fileId) setViewerTarget(null);
    await recomputeFixtureSession(
      effectiveSession,
      nextFiles,
      effectiveSession.goal,
      nextFiles.length === 0 ? 'intake' : effectiveSession.phase,
    );
  };

  // Fixture-only permission revocation simulator (B09): immediately clears verbatim preview & marks `缺权限`!
  const handleToggleSimulateRevoke = async (fileId: string) => {
    if (__SWA_APP_MODE__ !== 'fixture' || !effectiveSession || !canWrite) return;
    const nextFiles = effectiveSession.files.map((f) => {
      if (f.id !== fileId) return f;
      if (!f.revoked) {
        return {
          ...f,
          revoked: true,
          readStatus: 'no_permission' as const,
          readStatusNote: '原件读取权限已收回，正文缓存已清除且不可作为依据',
          excelSheets: undefined,
          jsonPreview: undefined,
          textParagraphs: undefined,
          highlights: [],
        };
      }
      return {
        ...f,
        revoked: false,
        readStatus: 'unread' as const,
        readStatusNote: '权限已恢复，请重新选择或重新载入原件以读取明细',
      };
    });
    await recomputeFixtureSession(
      effectiveSession,
      nextFiles,
      effectiveSession.goal,
      effectiveSession.phase,
    );
  };

  const handleToggleDeferRec = (recId: string) => {
    if (!effectiveSession) return;
    const cur = effectiveSession.deferredRecommendationIds || [];
    const next = cur.includes(recId) ? cur.filter((x) => x !== recId) : [...cur, recId];
    persistSession({ ...effectiveSession, deferredRecommendationIds: next });
  };

  const openSourceForHighlight = (hl: MaterialSourceHighlight) => {
    setViewerTarget({ fileId: hl.fileId, highlight: hl });
  };

  const openSourceForFile = (file: MaterialInventoryFile) => {
    setViewerTarget({ fileId: file.id, highlight: file.highlights[0] || null });
  };

  // Saved sessions strictly inside the current enterprise scope (for "也可以从上次工作继续", B07/B09)
  const resumableSessions = useMemo(() => {
    const validTaskIds = new Set(tasks.map((t) => t.id));
    return scopeStore.taskOrder
      .filter((id) => id !== taskId && validTaskIds.has(id))
      .map((id) => {
        const s = scopeStore.sessions[id];
        const brief = tasks.find((t) => t.id === id);
        if (!s || !brief) return null;
        return { session: s, brief };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .slice(0, 4);
  }, [scopeStore, taskId, tasks]);

  if (!activeTask || !effectiveSession) return null;

  const viewedFile = viewerTarget
    ? effectiveSession.files.find((f) => f.id === viewerTarget.fileId) || null
    : null;

  const readableCount = effectiveSession.files.filter(
    (f) => !f.skipped && !f.revoked && (f.readStatus === 'full_detail' || f.readStatus === 'sampled'),
  ).length;
  const issueFileCount = effectiveSession.files.filter(
    (f) =>
      f.readStatus === 'empty' ||
      f.readStatus === 'failed' ||
      f.readStatus === 'no_permission' ||
      f.revoked,
  ).length;

  const groupedRecs: Record<RecommendationGroupKey, MaterialRecommendation[]> = {
    ready: effectiveSession.recommendations.filter((r) => r.group === 'ready'),
    partial: effectiveSession.recommendations.filter((r) => r.group === 'partial'),
    missing_material: effectiveSession.recommendations.filter((r) => r.group === 'missing_material'),
  };

  // Mobile Top Priority Gap Card (Concept PDF Page 3!)
  const mobileTopGap =
    groupedRecs.partial[0] || groupedRecs.missing_material[0] || groupedRecs.ready[0] || null;
  const mobileEmptyOrFailedFiles = effectiveSession.files.filter(
    (f) => f.readStatus === 'empty' || f.readStatus === 'failed',
  );

  const goalGuidance = buildGoalOnlyGuidance(effectiveSession.goal || goalDraft);

  return (
    <div
      data-testid="material-review-workspace"
      className="flex flex-col h-full min-h-0 bg-[#F7F7F5] overflow-y-auto"
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        data-testid="s02-file-input"
        type="file"
        multiple
        disabled={!canWrite}
        accept={isLiveBuild ? '.txt,.docx,.pdf' : '.txt,.md,.json,.xlsx,.docx,.pdf'}
        className="hidden"
        onChange={(e) => {
          const inputEl = e.currentTarget;
          const picked = inputEl.files ? Array.from(inputEl.files) : [];
          if (picked.length > 0) {
            void handleAddFiles(picked, effectiveSession.phase === 'inventoried').finally(() => {
              inputEl.value = '';
            });
          } else {
            inputEl.value = '';
          }
        }}
      />
      {!isLiveBuild && (
        <input
          ref={folderInputRef}
          data-testid="s02-folder-input"
          type="file"
          multiple
          disabled={!canWrite}
          webkitdirectory=""
          className="hidden"
          onChange={(e) => {
            const inputEl = e.currentTarget;
            const picked = inputEl.files ? Array.from(inputEl.files) : [];
            if (picked.length > 0) {
              void handleAddFiles(picked, effectiveSession.phase === 'inventoried').finally(() => {
                inputEl.value = '';
              });
            } else {
              inputEl.value = '';
            }
          }}
        />
      )}
      <input
        ref={replaceInputRef}
        data-testid="s02-replace-file-input"
        type="file"
        disabled={!canWrite}
        accept={isLiveBuild ? '.txt,.docx,.pdf' : '.txt,.md,.json,.xlsx,.docx,.pdf'}
        className="hidden"
        onChange={(e) => {
          const targetId = replacingFileId;
          setReplacingFileId(null);
          if (targetId && e.target.files?.[0]) {
            void handleReplaceSingleFile(targetId, e.target.files[0]);
          }
          e.target.value = '';
        }}
      />

      {/* ==================== SCREEN 1: 给资料或提任务 ==================== */}
      {effectiveSession.phase !== 'inventoried' ? (
        <div className="max-w-[820px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5] text-[12px] font-medium">
                  资料协同排查
                </span>
                {entitlements.enterpriseName && (
                  <span className="text-[12.5px] text-[#71717A]">
                    当前范围：{entitlements.enterpriseName}
                  </span>
                )}
              </div>
              <h2 className="text-[20px] sm:text-[22px] font-semibold text-[#18181B] tracking-tight">
                先给资料或先说问题，盘点清楚再动手核对
              </h2>
              <p className="text-[13.5px] text-[#71717A] leading-relaxed">
                无须提前建企业档案、无须统一表头；盘点阶段只看范围、口径与缺口，不会自动建隐患单。
              </p>
            </div>

            <button
              type="button"
              data-testid="s02-goto-draft-btn"
              onClick={onOpenDraftTab}
              className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#18181B] text-[13px] font-medium text-[#18181B] cursor-pointer shrink-0"
            >
              切换至核查底稿
            </button>
          </div>

          {!canWrite && (
            <div
              data-testid="s02-readonly-banner"
              className="rounded-xl border border-[#E5E5E3] bg-white px-4 py-2.5 text-[13px] text-[#52525B]"
            >
              当前账号为只读权限，仅可查看已有资料盘点与原件，无法新增、替换文件或修改用途标签。
            </div>
          )}

          {intakeNotice && (
            <div
              data-testid="s02-intake-notice"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#92400E] flex items-start justify-between gap-2"
            >
              <span className="leading-relaxed">{intakeNotice}</span>
              <button
                type="button"
                onClick={() => setIntakeNotice(null)}
                className="text-[#92400E] hover:text-[#78350F] cursor-pointer shrink-0"
                aria-label="关闭提示"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Block 1: 这次想核对什么？ */}
          <section className="bg-white border border-[#E5E5E3] rounded-2xl p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="s02-goal-input"
                className="text-[15px] font-semibold text-[#18181B]"
              >
                这次想核对什么？
                <span className="ml-1.5 text-[12.5px] font-normal text-[#71717A]">
                  （选填，也可先直接选资料）
                </span>
              </label>
              {goalDraft.trim() && (
                <button
                  type="button"
                  data-testid="s02-clear-goal-btn"
                  onClick={() => setGoalDraft('')}
                  className="text-[12.5px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                >
                  清空问题
                </button>
              )}
            </div>
            <textarea
              id="s02-goal-input"
              data-testid="s02-goal-textarea"
              rows={2}
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              placeholder="例如：核对一季度每月确认单数，或先看看手头这批资料哪份口径已正式发布…"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white focus:border-[#18181B] focus:outline-none text-[14.5px] text-[#18181B] leading-relaxed"
            />
          </section>

          {/* Block 2: 本次使用的资料 */}
          <section className="bg-white border border-[#E5E5E3] rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-[15px] font-semibold text-[#18181B]">本次使用的资料</h3>
                <p className="text-[12.5px] text-[#71717A] mt-0.5">
                  {isLiveBuild
                    ? '当前线上联调支持 TXT、DOCX、PDF 原件入卷（文件夹、Excel 与 JSON 混合盘点正在后端 R6-01 联调准备中）。'
                    : '演练模式支持本地读取 TXT、JSON、Excel（.xlsx）及文件夹（真实解析文件内容，不按文件名猜测）。'}
                </p>
              </div>
              <span className="text-[12.5px] text-[#71717A] tabular-nums">
                已选 {effectiveSession.files.length} 份
              </span>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                data-testid="s02-pick-files-btn"
                disabled={!canWrite || processingFiles || isSwitching}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] hover:text-[#DF5A2B] disabled:opacity-50 disabled:cursor-not-allowed text-[13.5px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#DF5A2B]" />
                选文件
              </button>

              {!isLiveBuild ? (
                <button
                  type="button"
                  data-testid="s02-pick-folder-btn"
                  disabled={!canWrite || processingFiles || isSwitching}
                  onClick={() => folderInputRef.current?.click()}
                  className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] hover:text-[#DF5A2B] disabled:opacity-50 disabled:cursor-not-allowed text-[13.5px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4 text-[#DF5A2B]" />
                  选文件夹
                </button>
              ) : (
                <span className="text-[12px] text-[#71717A] px-2.5 py-1 rounded-lg bg-[#FAFAFA] border border-[#EFEFED]">
                  文件夹与 Excel/JSON 盘点待后端 R6-01 接通后开放
                </span>
              )}
            </div>

            {/* Fixture-Only Clearly-Labeled Demo Bundles (ZERO bytes in live build!) */}
            {!isLiveBuild && (
              <div
                data-testid="s02-demo-bundles-bar"
                className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] px-3.5 py-2.5 flex items-center justify-between gap-2.5 flex-wrap"
              >
                <div className="text-[12.5px] text-[#52525B]">
                  <span className="font-semibold text-[#DF5A2B] mr-1.5">演示资料 · 预置试读</span>
                  快速载入虚构企业混合资料，体验自动盘点与依据回看：
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    data-testid="s02-load-demo-alpha-btn"
                    disabled={!canWrite || processingFiles}
                    onClick={() => void handleLoadDemoBundle('alpha')}
                    className="h-8 px-3 rounded-lg border border-[#DF5A2B] bg-white hover:bg-[#FFF4F0] disabled:opacity-50 text-[12.5px] font-medium text-[#DF5A2B] cursor-pointer"
                  >
                    载入甲厂首次（5 份）
                  </button>
                  <button
                    type="button"
                    data-testid="s02-load-demo-beta-btn"
                    disabled={!canWrite || processingFiles}
                    onClick={() => void handleLoadDemoBundle('beta')}
                    className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#18181B] disabled:opacity-50 text-[12.5px] font-medium text-[#18181B] cursor-pointer"
                  >
                    载入乙厂独立核对（2 份）
                  </button>
                </div>
              </div>
            )}

            {/* Selected Pending Files Preview */}
            {effectiveSession.files.length > 0 && (
              <div className="divide-y divide-[#EFEFED] border border-[#E5E5E3] rounded-xl overflow-hidden">
                {effectiveSession.files.map((f) => (
                  <div
                    key={f.id}
                    className="px-3.5 py-2.5 bg-[#FAFAFA] flex items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                      <span className="font-medium text-[#18181B] truncate">{f.relativePath}</span>
                      <span className="text-[12px] text-[#71717A] tabular-nums shrink-0">
                        {formatSize(f.sizeBytes)}
                      </span>
                    </div>
                    {!isLiveBuild && canWrite && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveFile(f.id)}
                        className="text-[#71717A] hover:text-[#B91C1C] cursor-pointer p-1"
                        title="移出本次资料"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Primary CTA Row */}
            <div className="pt-1 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-[12.5px] text-[#71717A]">
                {effectiveSession.files.length > 0
                  ? '点击「开始盘点」梳理每份资料的范围、口径与缺口'
                  : goalDraft.trim()
                    ? '暂未选资料时，可先查看围绕该问题建议准备的材料清单'
                    : '请先输入想核对的问题，或先选择本次资料'}
              </span>
              <button
                type="button"
                data-testid="s02-primary-start-btn"
                disabled={
                  processingFiles ||
                  isSwitching ||
                  (!goalDraft.trim() && effectiveSession.files.length === 0)
                }
                onClick={() => void handlePrimaryStart()}
                className="min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[14px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                {processingFiles ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : effectiveSession.files.length > 0 ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <HelpCircle className="w-4 h-4" />
                )}
                {processingFiles
                  ? '正在盘点资料…'
                  : effectiveSession.files.length > 0
                    ? '开始盘点'
                    : '查看所需资料'}
              </button>
            </div>
          </section>

          {/* Goal-Only Required Materials Guidance Card (NO fabricated enterprise data!) */}
          {effectiveSession.phase === 'goal_guidance' && effectiveSession.files.length === 0 && (
            <section
              data-testid="s02-goal-guidance-card"
              className="bg-white border border-[#F5D0C5] rounded-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <h3 className="text-[15px] font-semibold text-[#18181B]">
                  {goalGuidance.headline}
                </h3>
                <span className="px-2 py-0.5 rounded bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A] text-[12px] font-medium">
                  尚未放入企业资料
                </span>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-[13.5px] text-[#3F3F46] leading-relaxed">
                {goalGuidance.suggestedMaterials.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
              <div className="rounded-xl bg-[#FAFAFA] border border-[#EFEFED] px-3 py-2 text-[12.5px] text-[#71717A]">
                {goalGuidance.caveat}
              </div>
              <div className="flex items-center gap-2 flex-wrap pt-1">
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-3.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-medium cursor-pointer"
                  >
                    现在选择资料开始盘点
                  </button>
                )}
                {onOpenAssistant && (
                  <button
                    type="button"
                    onClick={onOpenAssistant}
                    className="h-9 px-3.5 rounded-xl border border-[#F5D0C5] bg-[#FFF4F0] text-[#DF5A2B] text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    在协办助手中继续讨论
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Resume Last Work (Strictly isolated within current enterprise scope!) */}
          {resumableSessions.length > 0 && (
            <section
              data-testid="s02-resume-last-work"
              className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2.5"
            >
              <div className="text-[13.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#71717A]" />
                也可以从上次工作继续
              </div>
              <div className="divide-y divide-[#EFEFED] border border-[#EFEFED] rounded-xl overflow-hidden">
                {resumableSessions.map(({ session, brief }) => (
                  <button
                    key={brief.id}
                    type="button"
                    data-testid={`s02-resume-task-${brief.id}`}
                    onClick={() => onSelectSavedTask?.(brief.id)}
                    className="w-full px-3.5 py-2.5 bg-white hover:bg-[#FAFAFA] text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[13.5px] font-medium text-[#18181B] truncate">
                        {session.goal || brief.name}
                      </div>
                      <div className="text-[12px] text-[#71717A] tabular-nums">
                        {session.files.length} 份资料
                        {session.lastInventoriedAt
                          ? ` · 上次盘点 ${formatShortStamp(session.lastInventoriedAt)}`
                          : ''}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#A1A1AA] shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* ==================== SCREEN 2 + SCREEN 3: 资料盘点与推荐核对 ==================== */
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-5 py-4 pb-24 lg:pb-6 space-y-4">
          {/* Compact Single-Line Goal & Toolbar */}
          <div className="bg-white border border-[#E5E5E3] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0 flex-1 space-y-1">
              {editingGoalInline ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    data-testid="s02-inline-goal-input"
                    value={goalDraft}
                    onChange={(e) => setGoalDraft(e.target.value)}
                    placeholder="输入本次想核对的问题…"
                    className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-[#18181B] bg-white text-[14px]"
                  />
                  <button
                    type="button"
                    data-testid="s02-inline-goal-save-btn"
                    onClick={() => void handleApplyUpdatedGoal()}
                    className="h-9 px-3 rounded-lg bg-[#18181B] text-white text-[13px] font-medium cursor-pointer"
                  >
                    更新并重排建议
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGoalDraft(effectiveSession.goal);
                      setEditingGoalInline(false);
                    }}
                    className="h-9 px-2.5 rounded-lg border border-[#E5E5E3] text-[13px] text-[#52525B] cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[12.5px] font-medium text-[#71717A]">核对目标：</span>
                  <span
                    data-testid="s02-active-goal-text"
                    className="text-[14.5px] font-semibold text-[#18181B] break-words"
                  >
                    {effectiveSession.goal || '未指定单一目标（按全部已选资料自动盘点）'}
                  </span>
                  <button
                    type="button"
                    data-testid="s02-edit-goal-btn"
                    onClick={() => {
                      setGoalDraft(effectiveSession.goal);
                      setEditingGoalInline(true);
                    }}
                    className="text-[12.5px] text-[#DF5A2B] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> 修改问题
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 text-[12px] text-[#71717A] flex-wrap tabular-nums">
                <span>共 {effectiveSession.files.length} 份资料</span>
                <span>·</span>
                <span className="text-[#15803D]">可读 {readableCount} 份</span>
                {issueFileCount > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-[#B45309]">待补/异常 {issueFileCount} 份</span>
                  </>
                )}
                {effectiveSession.lastInventoriedAt && (
                  <>
                    <span>·</span>
                    <span>盘点于 {formatShortStamp(effectiveSession.lastInventoriedAt)}</span>
                  </>
                )}
                {effectiveSession.demoBundleLabel && (
                  <span
                    data-testid="s02-demo-mode-badge"
                    className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5] font-medium"
                  >
                    {effectiveSession.demoBundleLabel}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                data-testid="s02-supplement-files-btn"
                disabled={!canWrite || processingFiles || isSwitching}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                补充资料
              </button>
              {!isLiveBuild && (
                <button
                  type="button"
                  disabled={!canWrite || processingFiles || isSwitching}
                  onClick={() => folderInputRef.current?.click()}
                  className="hidden sm:inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#18181B] disabled:opacity-50 text-[13px] text-[#18181B] cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#71717A]" />
                  选文件夹
                </button>
              )}
              <button
                type="button"
                onClick={onOpenDraftTab}
                className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E3] bg-white hover:border-[#18181B] text-[13px] text-[#18181B] cursor-pointer"
              >
                核查底稿
              </button>
            </div>
          </div>

          {!canWrite && (
            <div className="rounded-xl border border-[#E5E5E3] bg-white px-4 py-2.5 text-[13px] text-[#52525B]">
              只读权限：可查看全部资料盘点与原件详情，禁止补充、替换或修改用途标签。
            </div>
          )}

          {intakeNotice && (
            <div
              data-testid="s02-inventory-notice"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-[13px] text-[#92400E] flex items-center justify-between gap-2"
            >
              <span>{intakeNotice}</span>
              <button
                type="button"
                onClick={() => setIntakeNotice(null)}
                className="cursor-pointer shrink-0"
                aria-label="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ==================== MOBILE PRIORITY VIEW (< 1024px, Concept PDF Page 3) ==================== */}
          <div className="lg:hidden space-y-3.5" data-testid="s02-mobile-priority-stack">
            {mobileTopGap && (
              <section
                data-testid="s02-mobile-top-gap-card"
                className="bg-white border-2 border-[#DF5A2B] rounded-2xl p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[12px] font-medium ${GROUP_META[mobileTopGap.group].badgeCls}`}
                  >
                    {mobileTopGap.group === 'partial'
                      ? '还有一份关键材料待补'
                      : GROUP_META[mobileTopGap.group].title}
                  </span>
                </div>
                <h3 className="text-[16px] font-semibold text-[#18181B] leading-snug">
                  {mobileTopGap.title}
                </h3>
                <p className="text-[13.5px] text-[#52525B] leading-relaxed">
                  {mobileTopGap.summary}
                </p>
                {mobileTopGap.missingItems.length > 0 && (
                  <div className="rounded-xl bg-[#FFFBF9] border border-[#F5D0C5] p-3 space-y-1 text-[13px]">
                    <div className="font-semibold text-[#DF5A2B]">待补充材料：</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#18181B]">
                      {mobileTopGap.missingItems.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {mobileTopGap.supportingHighlights.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {mobileTopGap.supportingHighlights.map((hl) => (
                      <button
                        key={hl.id}
                        type="button"
                        data-testid="s02-mobile-citation-btn"
                        onClick={() => openSourceForHighlight(hl)}
                        className="min-h-[38px] px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] text-[12.5px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#DF5A2B]" />
                        查看：{hl.locationLabel}
                      </button>
                    ))}
                  </div>
                )}
                {canWrite && (
                  <button
                    type="button"
                    data-testid="s02-mobile-primary-supplement-btn"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full min-h-[46px] rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[14.5px] font-semibold cursor-pointer"
                  >
                    选择补充资料
                  </button>
                )}
              </section>
            )}

            {mobileEmptyOrFailedFiles.length > 0 && (
              <section className="bg-white border border-[#FDE68A] rounded-2xl p-3.5 space-y-2">
                <div className="text-[13px] font-semibold text-[#92400E]">
                  需要重新确认的文件（{mobileEmptyOrFailedFiles.length}）
                </div>
                {mobileEmptyOrFailedFiles.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 text-[13px] pt-1 border-t border-[#FEF3C7] first:border-t-0 first:pt-0"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#18181B] truncate">{f.name}</div>
                      <div className="text-[12px] text-[#92400E]">{f.readStatusNote}</div>
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          setReplacingFileId(f.id);
                          replaceInputRef.current?.click();
                        }}
                        className="min-h-[38px] px-3 rounded-lg border border-[#DF5A2B] text-[#DF5A2B] text-[12.5px] font-medium shrink-0 cursor-pointer"
                      >
                        重选
                      </button>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>

          {/* ==================== MAIN 2-COLUMN WORKSPACE (PC Left Inventory + Right Recommendations) ==================== */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_410px] gap-4 items-start">
            {/* LEFT: 资料清单 (Screen 2) */}
            <section
              data-testid="s02-inventory-list"
              className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[#E5E5E3] flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#18181B]">
                    资料清单（哪些资料已经看过）
                  </h3>
                  <p className="text-[12.5px] text-[#71717A] mt-0.5">
                    每份文件独立区分「读取状态」「内容定性」与「用途标签」，点击可随时回看原件单元格或段落。
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#EFEFED]">
                {effectiveSession.files.map((f) => {
                  const rsMeta = READ_STATUS_META[f.readStatus];
                  const isEditingTags = editingTagsFileId === f.id;
                  return (
                    <article
                      key={f.id}
                      data-testid={`s02-file-row-${f.name}`}
                      className={`p-4 space-y-2.5 transition-colors ${
                        f.skipped ? 'bg-[#FAFAFA] opacity-70' : 'bg-white'
                      }`}
                    >
                      {/* Row Top: File Identity + Status Badges + Primary Actions */}
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {f.fileKind === 'xlsx' ? (
                              <FileSpreadsheet className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                            ) : f.fileKind === 'json' ? (
                              <FileJson className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                            )}
                            <span className="text-[14.5px] font-semibold text-[#18181B] break-all">
                              {f.name}
                            </span>
                            {f.skipped && (
                              <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] text-[11.5px]">
                                已跳过
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[12px] text-[#71717A] flex-wrap">
                            {f.relativePath !== f.name && (
                              <span className="truncate max-w-[260px]">{f.relativePath}</span>
                            )}
                            {f.sizeBytes > 0 && (
                              <span className="tabular-nums">{formatSize(f.sizeBytes)}</span>
                            )}
                            <span>期间：{f.coveragePeriod}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <button
                            type="button"
                            data-testid={`s02-view-source-${f.name}`}
                            onClick={() => openSourceForFile(f)}
                            className="min-h-[36px] px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[12.5px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            查看原件
                          </button>

                          {canWrite && (
                            <button
                              type="button"
                              data-testid={`s02-replace-btn-${f.name}`}
                              onClick={() => {
                                setReplacingFileId(f.id);
                                replaceInputRef.current?.click();
                              }}
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#18181B] text-[12.5px] text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
                              title="单独重选替换此文件（不影响其他文件）"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              重选
                            </button>
                          )}

                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleToggleSkipFile(f.id)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12.5px] text-[#71717A] cursor-pointer"
                            >
                              {f.skipped ? '恢复纳入' : '跳过'}
                            </button>
                          )}

                          {!isLiveBuild && canWrite && (
                            <button
                              type="button"
                              data-testid={`s02-revoke-toggle-${f.name}`}
                              onClick={() => void handleToggleSimulateRevoke(f.id)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#B91C1C] hover:text-[#B91C1C] text-[12px] text-[#71717A] inline-flex items-center gap-1 cursor-pointer"
                              title="演练权限收回后立即隐藏原件正文并标记缺权限"
                            >
                              {f.revoked ? (
                                <>
                                  <Unlock className="w-3.5 h-3.5" /> 恢复权限
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3.5 h-3.5" /> 模拟撤权
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Strict 2-Track Badges: Read Status + Content Quality Tags + Purpose Tags */}
                      <div className="flex items-center gap-1.5 flex-wrap text-[12px]">
                        <span
                          data-testid={`s02-read-status-${f.name}`}
                          className={`px-2 py-0.5 rounded-md font-medium ${rsMeta.cls}`}
                        >
                          {rsMeta.label}
                        </span>

                        {f.qualityTags.map((qt) => (
                          <span
                            key={qt}
                            data-testid={`s02-quality-tag-${f.name}-${qt}`}
                            className={`px-2 py-0.5 rounded-md font-medium ${QUALITY_TAG_CLS[qt]}`}
                          >
                            {qt}
                          </span>
                        ))}

                        <span className="text-[#D4D4D2]">|</span>

                        {f.purposeTags.map((pt) => (
                          <span
                            key={pt}
                            className="px-2 py-0.5 rounded-md bg-[#F7F7F5] border border-[#E5E5E3] text-[#3F3F46]"
                          >
                            用途：{pt}
                          </span>
                        ))}

                        {f.purposeEditedByUser && (
                          <span className="text-[11.5px] text-[#DF5A2B]">（已人工调整）</span>
                        )}

                        {canWrite && (
                          <button
                            type="button"
                            data-testid={`s02-edit-tags-btn-${f.name}`}
                            onClick={() => setEditingTagsFileId(isEditingTags ? null : f.id)}
                            className="px-2 py-0.5 rounded-md text-[#71717A] hover:text-[#18181B] hover:bg-[#F3F3F1] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Tag className="w-3 h-3" />
                            {isEditingTags ? '完成标签' : '改用途'}
                          </button>
                        )}
                      </div>

                      {/* Editable Multi-Tag Purpose Editor (Preserves original suggestions with adopt/undo!) */}
                      {isEditingTags && canWrite && (
                        <div
                          data-testid={`s02-tag-editor-${f.name}`}
                          className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-2 text-[12.5px]"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[#52525B]">
                              系统建议用途：{f.suggestedPurposeTags.join('、')}（可多选，仅调整归类，不改变权限）
                            </span>
                            {f.purposeEditedByUser && (
                              <button
                                type="button"
                                data-testid={`s02-undo-tags-btn-${f.name}`}
                                onClick={() => void handleResetPurposeTags(f.id)}
                                className="text-[#DF5A2B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" /> 恢复系统建议
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {ALL_MATERIAL_PURPOSE_TAGS.map((tag) => {
                              const active = f.purposeTags.includes(tag);
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => void handleTogglePurposeTag(f.id, tag)}
                                  className={`px-2.5 py-1 rounded-lg border text-[12px] cursor-pointer ${
                                    active
                                      ? 'border-[#18181B] bg-[#18181B] text-white font-medium'
                                      : 'border-[#E5E5E3] bg-white text-[#52525B] hover:border-[#18181B]'
                                  }`}
                                >
                                  {tag}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Factual Summary & Key Highlights */}
                      <p className="text-[13px] text-[#3F3F46] leading-relaxed break-words">
                        {f.summary}
                      </p>

                      {f.evidenceGaps.length > 0 && (
                        <div className="text-[12.5px] text-[#92400E] bg-[#FFFBEB] border border-[#FEF3C7] rounded-xl px-3 py-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                          {f.evidenceGaps.join('；')}
                        </div>
                      )}

                      {!f.revoked && f.highlights.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {f.highlights.slice(0, 3).map((hl) => (
                            <button
                              key={hl.id}
                              type="button"
                              data-testid={`s02-hl-pill-${hl.cellRef || hl.paragraphIndex || hl.id}`}
                              onClick={() => openSourceForHighlight(hl)}
                              className="px-2.5 py-1 rounded-lg border border-[#F5D0C5] bg-[#FFFBF9] hover:bg-[#FFF4F0] text-[12px] text-[#DF5A2B] font-medium cursor-pointer"
                            >
                              定位：{hl.locationLabel}
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>

            {/* RIGHT RAIL: 可以开展的核对 (Screen 3 — grouped into 可直接做 / 可先做一部分 / 还缺材料) */}
            <aside
              data-testid="s02-recommendations-rail"
              className="space-y-3.5"
            >
              <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#18181B]">
                    可以开展的核对（能做什么，还缺什么）
                  </h3>
                  <p className="text-[12.5px] text-[#71717A] mt-0.5">
                    按当前已读原件实事求是分组；不提前做缺月计算，也不自动跨产品生成隐患单。
                  </p>
                </div>

                {(['ready', 'partial', 'missing_material'] as RecommendationGroupKey[]).map(
                  (groupKey) => {
                    const list = groupedRecs[groupKey];
                    if (list.length === 0) return null;
                    const gMeta = GROUP_META[groupKey];
                    return (
                      <div
                        key={groupKey}
                        data-testid={`s02-rec-group-${groupKey}`}
                        className="space-y-2 pt-2 border-t border-[#EFEFED] first:border-t-0 first:pt-0"
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${gMeta.badgeCls}`}
                          >
                            {gMeta.title}（{list.length}）
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {list.map((rec) => {
                            const isDeferred = effectiveSession.deferredRecommendationIds.includes(
                              rec.id,
                            );
                            return (
                              <div
                                key={rec.id}
                                data-testid={`s02-rec-card-${rec.id}`}
                                className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                                  isDeferred
                                    ? 'border-[#EFEFED] bg-[#FAFAFA] opacity-65'
                                    : rec.matchesUserGoal && effectiveSession.goal
                                      ? 'border-[#F5D0C5] bg-[#FFFBF9]'
                                      : 'border-[#E5E5E3] bg-white'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="text-[14px] font-semibold text-[#18181B] leading-snug">
                                    {rec.title}
                                  </div>
                                  {rec.matchesUserGoal && effectiveSession.goal && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#DF5A2B] text-white text-[11px] font-medium shrink-0">
                                      贴合目标
                                    </span>
                                  )}
                                </div>

                                <p className="text-[13px] text-[#52525B] leading-relaxed">
                                  {rec.summary}
                                </p>

                                {rec.missingItems.length > 0 && (
                                  <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-2 space-y-1 text-[12.5px]">
                                    <div className="font-semibold text-[#92400E]">尚缺材料：</div>
                                    <ul className="list-disc pl-4 space-y-0.5 text-[#78350F]">
                                      {rec.missingItems.map((m, i) => (
                                        <li key={i}>{m}</li>
                                      ))}
                                    </ul>
                                    {rec.gapImpact && (
                                      <div className="text-[#92400E] pt-0.5">{rec.gapImpact}</div>
                                    )}
                                  </div>
                                )}

                                {rec.supportingHighlights.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {rec.supportingHighlights.map((hl) => (
                                      <button
                                        key={hl.id}
                                        type="button"
                                        data-testid={`s02-rec-cite-${hl.cellRef || hl.fileName}`}
                                        onClick={() => openSourceForHighlight(hl)}
                                        className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[12px] text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Eye className="w-3 h-3 text-[#DF5A2B]" />
                                        {hl.locationLabel}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                <div className="flex items-center justify-between gap-2 pt-1 text-[12px]">
                                  <span className="text-[#71717A]">{rec.suggestedNextAction}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleDeferRec(rec.id)}
                                    className="text-[#71717A] hover:text-[#18181B] shrink-0 cursor-pointer"
                                  >
                                    {isDeferred ? '恢复建议' : '暂不处理'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  },
                )}

                {onOpenAssistant && (
                  <div className="pt-2 border-t border-[#EFEFED] flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="text-[#71717A]">需要围绕盘点结果追问？</span>
                    <button
                      type="button"
                      onClick={onOpenAssistant}
                      className="px-3 py-1.5 rounded-lg border border-[#F5D0C5] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[#DF5A2B] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      打开协办助手
                    </button>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* Screen 4: Original Source Detail Drawer (PC Closable / Mobile Full-Screen 1-Tap Return) */}
      <MaterialSourceDrawer
        file={viewedFile}
        highlight={viewerTarget?.highlight || null}
        onClose={() => setViewerTarget(null)}
        onFetchLiveParts={isLiveBuild ? fetchAttachmentParts : undefined}
        onReplaceFile={(fid) => {
          setReplacingFileId(fid);
          replaceInputRef.current?.click();
        }}
        canWrite={canWrite}
      />
    </div>
  );
};
