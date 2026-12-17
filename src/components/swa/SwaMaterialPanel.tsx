import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  History,
  Loader2,
  PanelRightClose,
  Paperclip,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  SWA_CATEGORIES,
  SWA_FIELD_META,
  SWA_FIELDS,
  type Category,
  type Field,
} from '../../types/swaProtocol';
import { evaluateCompareEvidence } from '../../services/swaClient';
import { useSwa } from '../../store/SwaContext';
import { NoticeBanner, type NoticeBannerAction } from './NoticeBanner';
import { EvidenceRefCard } from './EvidenceRefCard';
import {
  classifyAndGroupWarnings,
  dedupeTaskWarningsAgainstMessages,
} from '../../utils/noticeSystem';
import { classifyMissingCause } from '../../utils/responsePresenter';
import { classifyOperationError, type SwaOperationKind } from '../../utils/errorRecovery';
import { formatRefLocation, resolveTurnEvidence } from '../../utils/evidenceLocation';
import { MaterialReviewWorkspace } from './MaterialReviewWorkspace';

export type MaterialTabKey = 'inventory' | 'evidence' | 'draft' | 'attachments' | 'exports';

interface Props {
  activeTab: MaterialTabKey;
  onTabChange: (tab: MaterialTabKey) => void;
  entryKind: 'query' | 'inspection';
  /** Optional explicit callback to bring verified items into local V3 draft (explicit diff-reviewed only!) */
  onBackfillToLocalDraft?: () => void;
  /** Optional callback to switch to another saved task ("也可以从上次工作继续") */
  onSelectSavedTask?: (taskId: string) => void;
  /** Optional collapse button callback (shown in Legal Query split evidence view to return to wide conversation!) */
  onClosePanel?: () => void;
  /** Optional callback to open on-demand business assistant drawer on Hazard Inspection */
  onOpenAssistant?: () => void;
}

/** Field ordering prioritizing field facts, pending conditions & next actions upfront for Process-First workflow */
const ORDERED_DRAFT_FIELDS: Field[] = [
  'facts',
  'location',
  'pending',
  'next',
  'division',
  'origin',
  'notes',
];

const MATERIAL_PANEL_OPS = new Set<SwaOperationKind>([
  'save',
  'decide',
  'restore',
  'upload',
  'paste',
  'parts',
  'remove',
  'export',
  'download',
]);

function getAttachmentStatusMeta(status: string): { label: string; cls: string } {
  const lower = (status || '').toLowerCase();
  if (lower === 'readable' || lower === 'ok' || lower === 'ready') {
    return { label: '已可读', cls: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]' };
  }
  if (lower === 'partial' || lower === 'warning') {
    return { label: '部分解析', cls: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]' };
  }
  if (lower === 'failed' || lower === 'error' || lower === 'unreadable') {
    return { label: '解析失败', cls: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]' };
  }
  return { label: status || '状态待核', cls: 'bg-[#F3F3F1] text-[#52525B] border border-[#E5E5E3]' };
}

/**
 * Contextual Business Draft, Evidence Comparison, Draft Diff Approval, Attachment Parts & Word Export Panel.
 * - Mounted ONCE as the stable primary workspace on Hazard Inspection (and progressive evidence split on Legal Query)
 *   so unsaved edits, selected attachment parts, focused field, and scroll state stay rock-steady when toggling assistant!
 */
export const SwaMaterialPanel: React.FC<Props> = ({
  activeTab,
  onTabChange,
  entryKind,
  onBackfillToLocalDraft,
  onSelectSavedTask,
  onClosePanel,
  onOpenAssistant,
}) => {
  const {
    isLiveBuild,
    entitlements,
    connection,
    switchingToTaskId,
    activeTask,
    activeTransferProvenance,
    selectTask,
    requestGuardedAction,
    focusedRefCode,
    setFocusedRefCode,
    focusedTurnId,
    setFocusedTurnId,
    dirtyDraft,
    setDirtyDraftField,
    clearDirtyDraft,
    hasDirtyDraft,
    pasteDraft,
    updatePasteDraft,
    clearPasteDraft,
    hasUnsavedPaste,
    savingDraft,
    pastingMaterial,
    exportingWord,
    lastError,
    clearLastError,
    refreshActiveTask,
    saveDirtyDraft,
    decideProposals,
    restoreVersion,
    uploadFiles,
    pasteMaterial,
    fetchAttachmentParts,
    removeAttachment,
    triggerManualExport,
    downloadExport,
    seedFixtureDrillFiles,
  } = useSwa();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refCardElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const mountedTaskIdRef = useRef<string | null>(activeTask?.id ?? null);
  mountedTaskIdRef.current = activeTask?.id ?? null;

  const [selectedProposalFields, setSelectedProposalFields] = useState<Field[]>([]);
  const [confirmRestoreNum, setConfirmRestoreNum] = useState<number | null>(null);
  const [confirmRemoveAttId, setConfirmRemoveAttId] = useState<string | null>(null);
  const [versionsExpanded, setVersionsExpanded] = useState(false);
  const [partsModalData, setPartsModalData] = useState<{
    attId: string;
    attName: string;
    parts: { part: string; text: string }[];
  } | null>(null);
  const [loadingPartsId, setLoadingPartsId] = useState<string | null>(null);
  const [otherRefsExpanded, setOtherRefsExpanded] = useState(false);
  const [localSuccessNote, setLocalSuccessNote] = useState<string | null>(null);

  const isSwitching = Boolean(switchingToTaskId);
  const caps = connection.capabilities;
  const features = caps?.features;
  const isInspection = (activeTask ? activeTask.context.kind : entryKind) === 'inspection';
  const canWriteHazard = !isInspection || entitlements.permissions.hazardWrite;

  const proposalFields = useMemo(
    () =>
      activeTask
        ? SWA_FIELDS.filter(
            (f) => activeTask.proposals[f] !== undefined && activeTask.proposals[f] !== '',
          )
        : [],
    [activeTask],
  );

  // Sync selectedProposalFields when proposals change
  useEffect(() => {
    setSelectedProposalFields(proposalFields);
  }, [activeTask?.id, activeTask?.rev, proposalFields.join(',')]);

  // Smoothly locate the clicked ref card ONLY when focusedRefCode changes explicitly
  useEffect(() => {
    if (!focusedRefCode || activeTab !== 'evidence') return;
    const el = refCardElsRef.current[focusedRefCode];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [focusedRefCode, activeTab]);

  // Strictly scope displayed evidence to (activeTask.id, focusedTurnId) and separate "任务内其他资料"
  const turnEvidence = useMemo(
    () => (activeTask ? resolveTurnEvidence(activeTask, focusedTurnId) : null),
    [activeTask, focusedTurnId],
  );

  // Reset collapsible "任务内其他资料" cleanly on task/turn switch or entering pending busy state
  useEffect(() => {
    setOtherRefsExpanded(false);
  }, [activeTask?.id, turnEvidence?.selectedTurnId, turnEvidence?.isPendingNewTurn]);

  const selectedAssistantMsg = useMemo(() => {
    if (!activeTask || !turnEvidence?.selectedTurnId) return null;
    return (
      activeTask.messages.find(
        (m) => m.role === 'assistant' && m.client_turn_id === turnEvidence.selectedTurnId,
      ) || null
    );
  }, [activeTask, turnEvidence?.selectedTurnId]);

  // Issue 08 FIX: Evaluate compare strictly on the selected compare turn's own refs & same-document comparability!
  const compareEval = useMemo(
    () => (activeTask ? evaluateCompareEvidence(activeTask, focusedTurnId) : null),
    [activeTask, focusedTurnId],
  );
  const isCompareMode = Boolean(compareEval?.isValidCompare);

  const hasInvalidatedRefs = Boolean(activeTask?.refs.some((r) => !r.valid));

  // Cross-view warning deduplication (Section 五.3 & 六): never re-dump 12+ identical message warnings at panel top!
  const { uniqueTaskGroups, mirroredInMessagesCount } = useMemo(() => {
    if (!activeTask) return { uniqueTaskGroups: [], mirroredInMessagesCount: 0 };
    const deduped = dedupeTaskWarningsAgainstMessages(activeTask.warnings, activeTask.messages);
    return {
      uniqueTaskGroups: classifyAndGroupWarnings(deduped.uniqueTaskWarnings, `task:${activeTask.id}`),
      mirroredInMessagesCount: deduped.mirroredInMessagesCount,
    };
  }, [activeTask]);

  // Grouped provenance pending conditions for clean UI display (raw provenance data remains intact underneath!)
  const groupedProvenancePending = useMemo(() => {
    if (!activeTransferProvenance || !activeTask) return [];
    return classifyAndGroupWarnings(
      activeTransferProvenance.pendingConditions,
      `prov:${activeTask.id}`,
    );
  }, [activeTask, activeTransferProvenance]);

  const panelErrorView = useMemo(() => {
    if (!lastError || !lastError.operation || !MATERIAL_PANEL_OPS.has(lastError.operation)) {
      return null;
    }
    return classifyOperationError({
      operation: lastError.operation,
      status: lastError.status,
      code: lastError.code,
      message: lastError.message,
      isNetworkOrTimeout: lastError.isNetworkOrTimeout,
      currentRev: activeTask?.rev,
    });
  }, [activeTask?.rev, lastError]);

  const panelErrorActions = useMemo<NoticeBannerAction[]>(() => {
    if (!panelErrorView || !lastError) return [];
    if (
      panelErrorView.recommendedAction === 'retry_download' &&
      typeof lastError.retryExportNumber === 'number'
    ) {
      const targetNum = lastError.retryExportNumber;
      return [
        {
          label: `重试下载 v${targetNum}（不重新生成）`,
          variant: 'primary',
          testId: 'material-retry-download-btn',
          onClick: () => void downloadExport(targetNum),
        },
      ];
    }
    if (panelErrorView.recommendedAction === 'refresh') {
      return [
        {
          label: lastError.isRevConflict
            ? '刷新核对最新版本（保留本地修改）'
            : panelErrorView.actionLabel || '核对最新状态',
          variant: 'primary',
          onClick: () => void refreshActiveTask(true),
        },
      ];
    }
    return [];
  }, [downloadExport, lastError, panelErrorView, refreshActiveTask]);

  const missingEvidenceGuidance = useMemo(() => {
    if (!activeTask || selectedAssistantMsg?.result?.kind !== 'missing') return null;
    const refsForMsg = (selectedAssistantMsg.refs || [])
      .map((code) => activeTask.refs.find((r) => r.ref === code))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    return classifyMissingCause(
      selectedAssistantMsg.text || '',
      selectedAssistantMsg.result.warnings || [],
      refsForMsg,
    );
  }, [activeTask, selectedAssistantMsg]);

  const hasPartialOrFailedAttachments = Boolean(
    activeTask?.attachments.some((a) => {
      const s = (a.status || '').toLowerCase();
      return s === 'partial' || s === 'failed' || s === 'error' || s === 'unreadable';
    }),
  );

  if (!activeTask) {
    return null;
  }

  const currentTurnEvidenceCount = turnEvidence
    ? turnEvidence.currentItems.length + turnEvidence.missingRefCodes.length
    : 0;

  const tabs: { key: MaterialTabKey; label: string; count?: number; show: boolean }[] = [
    {
      key: 'inventory',
      label: '资料盘点',
      show: isInspection,
    },
    {
      key: 'draft',
      label: '核查底稿',
      count: proposalFields.length > 0 ? proposalFields.length : undefined,
      show: Boolean(features?.draft ?? true) && (isInspection || proposalFields.length > 0),
    },
    {
      key: 'evidence',
      label: isCompareMode ? '版本对比与原文' : '原文依据',
      count: currentTurnEvidenceCount,
      show: true,
    },
    {
      key: 'attachments',
      label: '任务资料',
      count: activeTask.attachments.length,
      show: Boolean(features?.attachments ?? true),
    },
    {
      key: 'exports',
      label: 'Word 版本',
      count: activeTask.exports.length,
      show: Boolean(features?.word ?? true) && (isInspection || activeTask.exports.length > 0),
    },
  ];

  const visibleTabs = tabs.filter((t) => t.show);
  const effectiveTab: MaterialTabKey = visibleTabs.some((t) => t.key === activeTab)
    ? activeTab
    : visibleTabs[0]?.key || 'evidence';

  const handleOpenParts = async (attId: string, attName: string) => {
    const capturedTaskId = activeTask.id;
    setLoadingPartsId(attId);
    const res = await fetchAttachmentParts(attId);
    // Issue 02 FIX: Async callback must ONLY update its own task!
    if (mountedTaskIdRef.current !== capturedTaskId) return;
    setLoadingPartsId(null);
    if (res) {
      setPartsModalData({ attId, attName, parts: res.parts });
    }
  };

  const affectedRefsForRemoval = confirmRemoveAttId
    ? activeTask.refs.filter((r) => {
        const att = activeTask.attachments.find((a) => a.id === confirmRemoveAttId);
        return r.source_id === confirmRemoveAttId || (att && r.title === att.name);
      })
    : [];

  const effectiveFacts = dirtyDraft.facts !== undefined ? dirtyDraft.facts : activeTask.draft.facts;
  const effectivePending =
    dirtyDraft.pending !== undefined ? dirtyDraft.pending : activeTask.draft.pending;
  const effectiveNext = dirtyDraft.next !== undefined ? dirtyDraft.next : activeTask.draft.next;

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F7F7F5] overflow-hidden">
      {/* Material Sub-Tabs Strip */}
      <div className="px-4 py-2 border-b border-[#E5E5E3] bg-white flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {visibleTabs.map((t) => {
            const active = effectiveTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                data-testid={`material-tab-${t.key}`}
                onClick={() => onTabChange(t.key)}
                className={`px-3 py-1.5 rounded-lg text-[13.5px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                    : 'text-[#52525B] hover:bg-[#F7F7F5] hover:text-[#18181B]'
                }`}
              >
                <span>{t.label}</span>
                {t.count !== undefined && t.count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[11.5px] tabular-nums ${
                      active ? 'bg-[#DF5A2B] text-white' : 'bg-[#F3F3F1] text-[#52525B]'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {onClosePanel && (
          <button
            type="button"
            data-testid="material-close-btn"
            onClick={onClosePanel}
            className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] text-[#52525B] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <PanelRightClose className="w-3.5 h-3.5" />
            收起资料
          </button>
        )}
      </div>

      {/* Deduplicated Task-Level Warnings & Local Material Operation Errors */}
      {(uniqueTaskGroups.length > 0 || mirroredInMessagesCount > 0 || panelErrorView || localSuccessNote) && (
        <div className="mx-4 mt-3 space-y-2 shrink-0">
          {panelErrorView && (
            <NoticeBanner
              testId="material-error-banner"
              severity={panelErrorView.severity}
              badgeLabel={panelErrorView.badgeLabel}
              title={panelErrorView.title}
              description={panelErrorView.impact}
              nextStep={panelErrorView.nextStep}
              techDetails={panelErrorView.techDetails}
              actions={panelErrorActions}
              onDismiss={clearLastError}
              compact
            />
          )}

          {localSuccessNote && (
            <NoticeBanner
              testId="material-success-banner"
              severity="success"
              badgeLabel="已完成"
              title={localSuccessNote}
              onDismiss={() => setLocalSuccessNote(null)}
              compact
            />
          )}

          {uniqueTaskGroups.map((group) => (
            <NoticeBanner
              key={group.id}
              testId={`task-warning-${group.category}`}
              severity={group.severity}
              badgeLabel={group.badgeLabel}
              title={group.title}
              description={group.summary}
              details={group.rawItems.length > 1 ? group.rawItems : undefined}
              detailToggleLabel={`查看任务待核详情（${group.rawItems.length}）`}
              compact
            />
          ))}

          {uniqueTaskGroups.length === 0 && mirroredInMessagesCount > 0 && (
            <div
              data-testid="mirrored-warnings-compact-note"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-[12.5px] text-[#92400E] flex items-center justify-between gap-2"
            >
              <span>对话记录中包含已折叠的核验省略提示，可在对应回答上方展开核对详情。</span>
            </div>
          )}
        </div>
      )}

      {/* Section 02《资料协同排查》dedicated full-height business canvas when 'inventory' tab is active */}
      {effectiveTab === 'inventory' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <MaterialReviewWorkspace
            onOpenDraftTab={() => onTabChange('draft')}
            onOpenAssistant={onOpenAssistant}
            onSelectSavedTask={onSelectSavedTask}
          />
        </div>
      ) : (
      /* Scrollable Main Content (extra bottom clearance on mobile so bottom assistant pill never blocks actions!) */
      <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-24 lg:pb-6 space-y-4">
        {/* 02-transfer: Persistent Independent Read-Only Transfer Provenance Card */}
        {activeTransferProvenance && (
          <section
            data-testid="transfer-provenance-card"
            className="rounded-2xl border border-[#F5D0C5] bg-white p-4 space-y-2.5 text-[13.5px]"
          >
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] font-semibold text-[12px]">
                    来源查询只读追溯
                  </span>
                  <span className="font-mono text-[12px] text-[#71717A]">
                    源任务 {activeTransferProvenance.sourceTaskId.slice(0, 8)} · 轮次{' '}
                    {activeTransferProvenance.sourceTurnId.slice(0, 8)}
                  </span>
                </div>
                <div className="text-[14.5px] font-semibold text-[#18181B]">
                  关联原问题：{activeTransferProvenance.sourceQuestion}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                {entitlements.products.legal && (
                  <button
                    type="button"
                    onClick={() =>
                      requestGuardedAction('回看源查询任务', () =>
                        selectTask(activeTransferProvenance.sourceTaskId),
                      )
                    }
                    className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] text-[12.5px] text-[#18181B] cursor-pointer"
                  >
                    回看源查询任务
                  </button>
                )}
                {Boolean(features?.draft ?? true) && (
                  <button
                    type="button"
                    disabled={!canWriteHazard || savingDraft || activeTask.busy || isSwitching}
                    onClick={() => {
                      const refSummary = activeTransferProvenance.sourceRefs
                        .map((r) => {
                          const shortLoc =
                            r.location_summary ||
                            formatRefLocation({
                              ref: '',
                              title: r.title,
                              version: r.version,
                              category: '',
                              location: r.location,
                              quote: r.quote || '',
                              grade: r.grade,
                              valid: r.validAtTransfer,
                              restriction: '',
                            }).displayLabel;
                          return `《${r.title}》（${r.version}，${shortLoc}）`;
                        })
                        .join('；');
                      const originText =
                        `来源查询任务 ${activeTransferProvenance.sourceTaskId.slice(0, 8)}（轮次 ${activeTransferProvenance.sourceTurnId.slice(0, 8)}）：` +
                        `原问题「${activeTransferProvenance.sourceQuestion}」` +
                        (refSummary ? `；参考线索：${refSummary}` : '') +
                        '（原查询只读来源，新任务须重新核引）。';
                      void saveDirtyDraft({ origin: originText });
                    }}
                    className="h-8 px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] disabled:opacity-50 disabled:cursor-not-allowed text-[12.5px] text-[#DF5A2B] font-medium cursor-pointer"
                  >
                    写入「问题来源」
                  </button>
                )}
              </div>
            </div>

            {activeTransferProvenance.sourceAnswerSummary && (
              <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] px-3 py-2 text-[13px] text-[#3F3F46] leading-relaxed">
                原查询回答摘要：{activeTransferProvenance.sourceAnswerSummary}
              </div>
            )}

            {activeTransferProvenance.sourceRefs.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[12.5px] font-semibold text-[#71717A]">
                  来源题名、版本与定位（仅只读摘录，未沿用旧 E 编号，新任务须重新核引）：
                </div>
                <div className="space-y-1.5">
                  {activeTransferProvenance.sourceRefs.map((sr, i) => {
                    const srShortLoc =
                      sr.location_summary ||
                      formatRefLocation({
                        ref: '',
                        title: sr.title,
                        version: sr.version,
                        category: '',
                        location: sr.location,
                        quote: sr.quote || '',
                        grade: sr.grade,
                        valid: sr.validAtTransfer,
                        restriction: '',
                      }).displayLabel;
                    return (
                      <div
                        key={i}
                        className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[13px]">
                          <span className="font-semibold text-[#18181B]">
                            {sr.title} · {sr.version}
                          </span>
                          <span className="text-[#71717A]">
                            {srShortLoc}
                            {sr.location_count ? `（${sr.location_count} 条定位）` : ''}
                          </span>
                        </div>
                        {sr.quote && (
                          <div className="text-[13px] text-[#52525B] whitespace-pre-wrap leading-relaxed line-clamp-4">
                            “{sr.quote}”
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {groupedProvenancePending.length > 0 && (
              <div className="space-y-1.5">
                {groupedProvenancePending.map((g) => (
                  <NoticeBanner
                    key={g.id}
                    testId={`provenance-pending-${g.category}`}
                    severity={g.severity}
                    badgeLabel={`转入${g.badgeLabel}`}
                    title={g.title}
                    description={g.summary}
                    details={g.rawItems.length > 1 ? g.rawItems : undefined}
                    detailToggleLabel={`查看转入待核明细（${g.rawItems.length}）`}
                    compact
                  />
                ))}
              </div>
            )}

            <div className="text-[12.5px] text-[#71717A] leading-snug">
              本只读追溯卡片保存在当前浏览器本地，刷新仍可查看；如需同步服务端，可点击上方「写入问题来源」。新任务不沿用旧引用编号，也不自动复制照片。
            </div>
          </section>
        )}

        {/* ==================== TAB 1: 原文依据与版本比对 ==================== */}
        {effectiveTab === 'evidence' && turnEvidence && (
          <div className="space-y-4">
            {/* Missing Material Explicit Card (Scoped to selected turn — NEVER hijacked during busy pending turn!) */}
            {selectedAssistantMsg?.result?.kind === 'missing' && missingEvidenceGuidance && (
              <NoticeBanner
                testId="evidence-missing-guidance"
                severity={missingEvidenceGuidance.cause === 'no_permission' ? 'danger' : 'warning'}
                badgeLabel={missingEvidenceGuidance.badgeLabel}
                title={missingEvidenceGuidance.title}
                description={selectedAssistantMsg.text || missingEvidenceGuidance.impact}
                nextStep={missingEvidenceGuidance.nextStep}
              />
            )}

            {/* Issue 08 FIX: Side-by-Side Comparison ONLY when selected compare turn has >=2 valid comparable versions of the SAME document! */}
            {compareEval?.isIncomparableCompareTurn && compareEval.reason && (
              <div
                data-testid="incomparable-compare-notice"
                className="rounded-2xl border border-[#F5D0C5] bg-[#FFFBF9] p-4 text-[13.5px] text-[#92400E] leading-relaxed"
              >
                {compareEval.reason}
              </div>
            )}

            {isCompareMode && compareEval && compareEval.compareRefs.length >= 2 && (
              <div
                data-testid="version-compare-card"
                className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#18181B]">
                      并排原文与版本比对
                    </h3>
                    <p className="text-[13px] text-[#71717A] mt-0.5">
                      按本轮引用顺序分别展示同一文件的不同版本；未提及条款不代表已比对完成，缺失版本不以他版补齐。
                    </p>
                  </div>
                  {compareEval.compareRefs.some((r) => r.grade !== 'full') && (
                    <span className="px-2.5 py-0.5 rounded-md bg-[#FFF4F0] border border-[#F5D0C5] text-[#DF5A2B] text-[12px] font-medium">
                      含节选或题录材料 · 非全文比对
                    </span>
                  )}
                </div>

                <div
                  data-testid="version-compare-grid"
                  className="grid grid-cols-1 xl:grid-cols-2 gap-3"
                >
                  {compareEval.compareRefs.map((r, idx) => (
                    <EvidenceRefCard
                      key={`${activeTask.id}::${turnEvidence.selectedTurnId || 'latest'}::cmp::${r.ref}::${idx}`}
                      scopeKey={`${activeTask.id}::${turnEvidence.selectedTurnId || 'latest'}::cmp::${r.ref}::${idx}`}
                      refItem={r}
                      focused={focusedRefCode === r.ref}
                      taskBusy={activeTask.busy}
                      compact
                      testId={`compare-ref-card-${r.ref}`}
                      onFocus={() => setFocusedRefCode(r.ref)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Section 1: Current Turn Scoped References ("本轮引用") */}
            <div
              data-testid="current-turn-evidence-section"
              className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3
                    data-testid="current-turn-refs-heading"
                    className="text-[15px] font-semibold text-[#18181B] inline-flex items-center gap-1.5"
                  >
                    <BookOpen className="w-4 h-4 text-[#DF5A2B]" />
                    本轮引用（{currentTurnEvidenceCount}）
                  </h3>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      data-testid="evidence-turn-badge"
                      className={`px-2 py-0.5 rounded-md text-[12px] font-medium ${
                        turnEvidence.isPendingNewTurn
                          ? 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]'
                          : turnEvidence.isHistoricalSelection
                            ? 'bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]'
                            : 'bg-[#F3F3F1] text-[#52525B]'
                      }`}
                    >
                      {turnEvidence.isPendingNewTurn
                        ? '新一轮回答核验中'
                        : turnEvidence.isHistoricalSelection && turnEvidence.selectedTurnOrder
                          ? `历史轮次 · 第 ${turnEvidence.selectedTurnOrder} 轮`
                          : turnEvidence.selectedTurnOrder
                            ? `最近一轮回答（第 ${turnEvidence.selectedTurnOrder} 轮）`
                            : '当前任务'}
                    </span>

                    {turnEvidence.isHistoricalSelection && (
                      <button
                        type="button"
                        data-testid="return-latest-turn-btn"
                        onClick={() => {
                          setFocusedTurnId(null);
                          setFocusedRefCode(null);
                        }}
                        className="h-7 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[12px] font-medium text-[#52525B] cursor-pointer"
                      >
                        切回最近一轮
                      </button>
                    )}
                  </div>
                </div>

                {turnEvidence.selectedQuestion && (
                  <div className="text-[12.5px] text-[#71717A] truncate">
                    对应问题：{turnEvidence.selectedQuestion}
                  </div>
                )}
              </div>

              {turnEvidence.isPendingNewTurn ? (
                <div
                  data-testid="pending-turn-evidence-notice"
                  className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-1.5 text-[13.5px] text-[#92400E]"
                >
                  <div className="font-semibold inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 text-[#DF5A2B] animate-spin shrink-0" />
                    新一轮回答正在核验来源，暂不沿用上一轮引用或旧引文缓存
                  </div>
                  <div className="text-[12.5px] text-[#92400E]/90 leading-relaxed">
                    {activeTask.progress.trim()
                      ? `当前进度：${activeTask.progress.trim()}。`
                      : '核验完成后将按本轮实际引用自动更新。'}
                    {turnEvidence.otherItems.length > 0
                      ? '历史轮次或任务内其余资料已收起至下方「任务内其他资料」，核验期间禁止复制旧缓存。'
                      : ''}
                  </div>
                </div>
              ) : turnEvidence.currentItems.length === 0 && turnEvidence.missingRefCodes.length === 0 ? (
                <div
                  data-testid="empty-current-turn-evidence"
                  className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-5 text-center space-y-1 text-[13.5px] text-[#71717A]"
                >
                  <div className="font-medium text-[#52525B]">
                    {turnEvidence.selectedTurnOrder !== null
                      ? '本轮回答未关联原文依据'
                      : '当前暂无已绑定的原件引用'}
                  </div>
                  <div className="text-[12.5px]">
                    {turnEvidence.selectedTurnOrder !== null
                      ? turnEvidence.otherItems.length > 0
                        ? '本轮不会借用历史轮次或任务内其他资料；如需翻阅历史资料，可展开下方「任务内其他资料」。'
                        : '未查到对应原文时不会借用其他轮次材料。'
                      : '查询具体条款或基于本任务已上传资料提问后，核验依据会显示在此处。'}
                  </div>
                </div>
              ) : (
                <div data-testid="current-turn-refs-list" className="space-y-3">
                  {turnEvidence.currentItems.map((item) => (
                    <EvidenceRefCard
                      key={item.itemKey}
                      scopeKey={item.itemKey}
                      refItem={item.ref}
                      locationInfo={item.locationInfo}
                      focused={focusedRefCode === item.ref.ref}
                      taskBusy={activeTask.busy}
                      isDuplicateCode={item.isDuplicateCode}
                      onFocus={() => setFocusedRefCode(item.ref.ref)}
                      cardRef={(el) => {
                        refCardElsRef.current[item.ref.ref] = el;
                      }}
                    />
                  ))}

                  {turnEvidence.missingRefCodes.length > 0 && (
                    <div
                      data-testid="missing-ref-codes-notice"
                      className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] text-[#92400E] flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="min-w-0 leading-relaxed">
                        本轮提及的引用编号{' '}
                        <span className="font-mono font-semibold">
                          {turnEvidence.missingRefCodes.map((c) => `[${c}]`).join('、')}
                        </span>{' '}
                        暂未在当前任务的原件列表中返回明细，不计作可核对原文，请点击顶部刷新核对最新状态。
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Section 2: Collapsible "任务内其他资料" (Default Collapsed — Never dumped into current turn!) */}
            {turnEvidence.otherItems.length > 0 && (
              <div
                data-testid="other-refs-section"
                className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden"
              >
                <button
                  type="button"
                  data-testid="toggle-other-refs-btn"
                  aria-expanded={otherRefsExpanded}
                  onClick={() => setOtherRefsExpanded((prev) => !prev)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[14px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-[#71717A] shrink-0" />
                      <span>任务内其他资料（{turnEvidence.otherItems.length}）</span>
                    </div>
                    <div className="text-[12px] text-[#71717A]">
                      未在本轮直接引用的任务历史资料，默认收起以避免干扰当前核对
                    </div>
                  </div>
                  <span className="text-[12.5px] font-medium text-[#52525B] inline-flex items-center gap-1 shrink-0">
                    <span>{otherRefsExpanded ? '收起' : '展开'}</span>
                    {otherRefsExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {otherRefsExpanded && (
                  <div
                    data-testid="other-refs-list"
                    className="px-4 pb-4 pt-2 border-t border-[#EFEFED] bg-[#FAFAFA]/60 space-y-3"
                  >
                    {turnEvidence.otherItems.map((item) => (
                      <EvidenceRefCard
                        key={item.itemKey}
                        scopeKey={item.itemKey}
                        refItem={item.ref}
                        locationInfo={item.locationInfo}
                        focused={focusedRefCode === item.ref.ref}
                        taskBusy={activeTask.busy}
                        isDuplicateCode={item.isDuplicateCode}
                        testId={`other-ref-card-${item.ref.ref}`}
                        onFocus={() => setFocusedRefCode(item.ref.ref)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: 核查底稿与建议差异审批 ==================== */}
        {effectiveTab === 'draft' && (
          <div className="space-y-4">
            {/* Process-First Priority Summary Strip: 现场描述 · 已确认内容 · 待核条件 · 附件与下一步 */}
            <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-[15px] font-semibold text-[#18181B]">当前核查要点</h3>
                <div className="flex items-center gap-2 text-[12.5px] text-[#71717A] flex-wrap">
                  <span>已上传资料 {activeTask.attachments.length} 份</span>
                  <span>·</span>
                  <span>已确认字段 {activeTask.confirmed.length} 项</span>
                  {!canWriteHazard && (
                    <>
                      <span>·</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#F3F3F1] text-[#52525B] font-medium">
                        只读权限
                      </span>
                    </>
                  )}
                  {!features?.images && (
                    <>
                      <span>·</span>
                      <span className="text-[#B45309]">未接入视觉识图（口述照片须人工核验）</span>
                    </>
                  )}
                </div>
              </div>

              {/* V0.2 Dual-Start Quick Strip for Inspection (Attach files OR ask assistant directly — zero forced archive/industry gate!) */}
              {isInspection && (
                <div
                  data-testid="inspection-dual-start-strip"
                  className="rounded-xl border border-[#EFEFED] bg-[#FAFAFA] px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-[12.5px]"
                >
                  <span className="text-[#52525B]">
                    支持先写要核对的问题，或先附上手头的资料（TXT/DOCX/PDF，仅归属本任务，无须先建企业档案）。
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {Boolean(features?.attachments ?? true) && (
                      <button
                        type="button"
                        data-testid="quick-goto-attachments-btn"
                        onClick={() => onTabChange('attachments')}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] hover:text-[#DF5A2B] text-[#18181B] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-[#DF5A2B]" />
                        附加手头资料
                      </button>
                    )}
                    {onOpenAssistant && (
                      <button
                        type="button"
                        data-testid="quick-open-assistant-btn"
                        onClick={onOpenAssistant}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#F5D0C5] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[#DF5A2B] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        打开协办助手
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[13.5px]">
                <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-1">
                  <div className="text-[12px] font-semibold text-[#71717A]">现场描述（事实）</div>
                  <div className="text-[#18181B] leading-relaxed whitespace-pre-wrap">
                    {effectiveFacts || '尚未填写现场事实（仅对话口述或假设不会自动写入底稿）'}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-1">
                  <div className="text-[12px] font-semibold text-[#71717A]">待核条件与下一步</div>
                  <div className="text-[#18181B] leading-relaxed whitespace-pre-wrap">
                    {effectivePending || effectiveNext
                      ? [effectivePending ? `待核：${effectivePending}` : '', effectiveNext ? `下一步：${effectiveNext}` : '']
                          .filter(Boolean)
                          .join('\n')
                      : '暂无待核条件，可结合右侧助手梳理缺口后人工确认。'}
                  </div>
                </div>
              </div>
            </div>

            {/* Pending Assistant Proposals Diff & Approval Card */}
            {proposalFields.length > 0 && (
              <div
                data-testid="pending-proposals-card"
                className="rounded-2xl border-2 border-[#DF5A2B] bg-white p-4 space-y-3"
              >
                <div>
                  <h3 className="text-[15px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-[#DF5A2B]" />
                    本轮助手修改建议（{proposalFields.length} 项待决定）
                  </h3>
                  <p className="text-[13px] text-[#71717A] mt-0.5">
                    仅在您勾选采纳后写入底稿；选择「全部保留原值」将拒绝并清空本轮建议，已确认字段不会被自动覆盖。
                  </p>
                </div>

                <div className="space-y-2.5">
                  {proposalFields.map((f) => {
                    const checked = selectedProposalFields.includes(f);
                    const originalVal = activeTask.draft[f];
                    const proposedVal = activeTask.proposals[f] || '';
                    const isConfirmed = activeTask.confirmed.includes(f);
                    return (
                      <div
                        key={f}
                        className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-2 text-[14px]"
                      >
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span className="inline-flex items-center gap-2 font-semibold text-[#18181B]">
                            <input
                              type="checkbox"
                              disabled={!canWriteHazard || isSwitching || activeTask.busy}
                              checked={checked}
                              onChange={() =>
                                setSelectedProposalFields((prev) =>
                                  checked ? prev.filter((x) => x !== f) : [...prev, f],
                                )
                              }
                              className="w-4 h-4 accent-[#DF5A2B] disabled:opacity-50"
                            />
                            {SWA_FIELD_META[f].label}
                            {isConfirmed && (
                              <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] text-[12px] font-medium">
                                原值已人工确认
                              </span>
                            )}
                          </span>
                          <span className="text-[12.5px] text-[#DF5A2B]">
                            {checked ? '将采纳建议' : '将保留原值'}
                          </span>
                        </label>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[13.5px]">
                          <div className="rounded-lg border border-[#E5E5E3] bg-white p-3 space-y-1">
                            <div className="text-[12px] font-semibold text-[#71717A]">当前原值</div>
                            <div className="text-[#52525B] whitespace-pre-wrap leading-relaxed">
                              {originalVal || '（空白）'}
                            </div>
                          </div>
                          <div className="rounded-lg border border-[#F5D0C5] bg-[#FFFBF9] p-3 space-y-1">
                            <div className="text-[12px] font-semibold text-[#DF5A2B]">助手建议值</div>
                            <div className="text-[#18181B] whitespace-pre-wrap leading-relaxed">
                              {proposedVal}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-end gap-2 flex-wrap pt-1">
                  <button
                    type="button"
                    data-testid="reject-all-proposals-btn"
                    disabled={!canWriteHazard || isSwitching || activeTask.busy}
                    onClick={() => void decideProposals([])}
                    className="h-9.5 px-4 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] disabled:opacity-50 disabled:cursor-not-allowed text-[13.5px] font-medium text-[#18181B] cursor-pointer"
                  >
                    全部保留原值
                  </button>
                  <button
                    type="button"
                    data-testid="accept-selected-proposals-btn"
                    disabled={
                      !canWriteHazard ||
                      selectedProposalFields.length === 0 ||
                      isSwitching ||
                      activeTask.busy
                    }
                    onClick={() => void decideProposals(selectedProposalFields)}
                    className="h-9.5 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[13.5px] font-medium cursor-pointer"
                  >
                    采纳所选建议（{selectedProposalFields.length} 项）
                  </button>
                </div>
              </div>
            )}

            {/* 7 Editable SWA-4.1 Fields (Delta Save Only!) */}
            <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#18181B]">核查底稿编辑</h3>
                  <p className="text-[13px] text-[#71717A] mt-0.5">
                    保存时仅提交改动字段并标记为「人工已确认」，保留随后继续编辑能力。
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {onBackfillToLocalDraft && (
                    <button
                      type="button"
                      onClick={onBackfillToLocalDraft}
                      className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[13px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 text-[#DF5A2B]" />
                      回填至本地草稿
                    </button>
                  )}
                  {hasDirtyDraft && (
                    <button
                      type="button"
                      disabled={isSwitching || savingDraft}
                      onClick={clearDirtyDraft}
                      className="h-9 px-3 rounded-xl border border-[#E5E5E3] bg-white disabled:opacity-50 text-[13px] text-[#71717A] cursor-pointer"
                    >
                      放弃未保存改动
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="save-draft-btn"
                    disabled={!canWriteHazard || !hasDirtyDraft || savingDraft || activeTask.busy || isSwitching}
                    onClick={() => {
                      setLocalSuccessNote(null);
                      void saveDirtyDraft().then((ok) => {
                        if (ok) {
                          setLocalSuccessNote('已保存本次修改的底稿字段并标记为人工已确认。');
                        }
                      });
                    }}
                    className="min-h-[40px] sm:min-h-[36px] px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingDraft ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    保存已修改字段
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {ORDERED_DRAFT_FIELDS.map((f) => {
                  const serverVal = activeTask.draft[f] || '';
                  const currentVal = dirtyDraft[f] !== undefined ? dirtyDraft[f]! : serverVal;
                  const isDirty = dirtyDraft[f] !== undefined && dirtyDraft[f] !== serverVal;
                  const isConfirmed = activeTask.confirmed.includes(f);
                  const hasProposal = Boolean(activeTask.proposals[f]);
                  return (
                    <label
                      key={f}
                      className={`block rounded-xl border p-3.5 space-y-1.5 ${
                        isDirty
                          ? 'border-[#DF5A2B] bg-[#FFFBF9]'
                          : 'border-[#E5E5E3] bg-[#FAFAFA]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[14px] font-semibold text-[#18181B]">
                          {SWA_FIELD_META[f].label}
                        </span>
                        <div className="flex items-center gap-1.5 text-[12px]">
                          {isConfirmed && (
                            <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] font-medium inline-flex items-center gap-0.5">
                              <CheckCircle2 className="w-3.5 h-3.5" /> 人工已确认
                            </span>
                          )}
                          {hasProposal && (
                            <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] font-medium">
                              有待审建议
                            </span>
                          )}
                          {isDirty && (
                            <span className="px-2 py-0.5 rounded bg-[#18181B] text-white font-medium">
                              未保存修改
                            </span>
                          )}
                        </div>
                      </div>
                      <textarea
                        data-testid={`draft-field-${f}`}
                        disabled={isSwitching || !canWriteHazard}
                        rows={f === 'location' || f === 'origin' ? 1 : 2}
                        value={currentVal}
                        onChange={(e) => setDirtyDraftField(f, e.target.value)}
                        placeholder={SWA_FIELD_META[f].placeholder}
                        className="w-full px-3 py-2 rounded-lg border border-[#E5E5E3] bg-white focus:border-[#18181B] focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed text-[14.5px] text-[#18181B] leading-relaxed"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Historical Draft Versions & Protected Restore */}
            {activeTask.versions.length > 0 && (
              <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setVersionsExpanded((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 text-[14.5px] font-semibold text-[#18181B] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#DF5A2B]" />
                    历史稿件版本（{activeTask.versions.length}）
                  </span>
                  {versionsExpanded ? (
                    <ChevronUp className="w-4 h-4 text-[#71717A]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#71717A]" />
                  )}
                </button>

                {versionsExpanded && (
                  <div className="space-y-2 pt-1">
                    {[...activeTask.versions].reverse().map((v) => (
                      <div
                        key={v.number}
                        className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap text-[13.5px]"
                      >
                        <div>
                          <span className="font-mono font-semibold text-[#18181B] mr-2">
                            v{v.number}
                          </span>
                          <span className="text-[#18181B]">{v.label}</span>
                          <span className="text-[#A1A1AA] ml-2 tabular-nums">
                            {v.created.slice(0, 16)}
                          </span>
                        </div>
                        {confirmRestoreNum === v.number ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#B91C1C]">
                              {hasDirtyDraft ? '存在未保存改动，确认覆盖恢复？' : '确认恢复到此版？'}
                            </span>
                            <button
                              type="button"
                              disabled={!canWriteHazard || isSwitching || activeTask.busy}
                              onClick={() => {
                                setConfirmRestoreNum(null);
                                void restoreVersion(v.number);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#B91C1C] disabled:bg-[#D4D4D2] text-white text-[12.5px] font-medium cursor-pointer"
                            >
                              确认恢复
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreNum(null)}
                              className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white text-[12.5px] cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canWriteHazard || isSwitching || activeTask.busy}
                            onClick={() => setConfirmRestoreNum(v.number)}
                            className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] disabled:opacity-50 disabled:cursor-not-allowed text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> 恢复此版
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: 任务资料附件 ==================== */}
        {effectiveTab === 'attachments' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                    <Paperclip className="w-4 h-4 text-[#DF5A2B]" />
                    本任务资料附件（{activeTask.attachments.length} / 30）
                  </h3>
                  <p className="text-[13px] text-[#71717A] mt-0.5">
                    支持 TXT、DOCX、PDF（单次 1–12 件，单件 ≤ 10 MiB，合计 ≤ 32 MiB）。图片、Excel、ZIP 暂不支持上传。
                  </p>
                </div>

                {!isLiveBuild && (
                  <button
                    type="button"
                    disabled={!canWriteHazard || isSwitching || activeTask.busy}
                    onClick={() => void seedFixtureDrillFiles()}
                    className="h-9 px-3 rounded-xl border border-[#DF5A2B] bg-[#FFF4F0] hover:bg-[#FDE8E0] disabled:opacity-50 disabled:cursor-not-allowed text-[#DF5A2B] text-[13px] font-medium cursor-pointer shrink-0"
                  >
                    载入 3 份企业演练材料
                  </button>
                )}
              </div>

              {!canWriteHazard && (
                <div
                  data-testid="attachments-readonly-notice"
                  className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2 text-[12.5px] text-[#52525B]"
                >
                  当前角色为只读权限，仅可查看已有资料分段原文，禁止上传、粘贴或移除本任务资料。
                </div>
              )}

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="资料类别"
                  disabled={!canWriteHazard || isSwitching}
                  value={pasteDraft.category}
                  onChange={(e) => updatePasteDraft({ category: e.target.value as Category })}
                  className="h-9.5 px-2.5 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] text-[13.5px] disabled:opacity-60"
                >
                  {SWA_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  disabled={!canWriteHazard || isSwitching}
                  value={pasteDraft.version}
                  onChange={(e) => updatePasteDraft({ version: e.target.value })}
                  placeholder="版本号/标识（如 V1.2）"
                  className="h-9.5 w-44 px-3 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[13.5px] disabled:opacity-60"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  disabled={!canWriteHazard}
                  accept=".txt,.docx,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    if (canWriteHazard && e.target.files?.length) {
                      void uploadFiles({
                        category: pasteDraft.category,
                        version: pasteDraft.version.trim() || '待核版本',
                        files: Array.from(e.target.files),
                      });
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={!canWriteHazard || isSwitching || activeTask.busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9.5 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> 选择文件上传
                </button>
                <button
                  type="button"
                  disabled={!canWriteHazard || isSwitching}
                  onClick={() => updatePasteDraft({ open: !pasteDraft.open })}
                  className="h-9.5 px-3 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] disabled:opacity-50 disabled:cursor-not-allowed text-[13.5px] text-[#18181B] cursor-pointer"
                >
                  {pasteDraft.open ? '收起粘贴区' : '粘贴文本资料'}
                </button>
              </div>

              {canWriteHazard && (pasteDraft.open || hasUnsavedPaste) && (
                <div
                  data-testid="paste-material-form"
                  className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="font-medium text-[#52525B]">
                      本任务待粘贴资料（仅归属当前任务 {activeTask.name}）
                    </span>
                    {hasUnsavedPaste && (
                      <span className="px-2 py-0.5 rounded bg-[#18181B] text-white text-[11.5px] font-medium">
                        未保存待粘贴内容
                      </span>
                    )}
                  </div>
                  <input
                    data-testid="paste-name-input"
                    disabled={!canWriteHazard || isSwitching || pastingMaterial}
                    value={pasteDraft.name}
                    onChange={(e) => updatePasteDraft({ name: e.target.value })}
                    placeholder="资料名称（例：现场记录-01.txt）"
                    className="w-full h-9.5 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13.5px] disabled:opacity-60"
                  />
                  <textarea
                    data-testid="paste-text-textarea"
                    disabled={!canWriteHazard || isSwitching || pastingMaterial}
                    rows={3}
                    value={pasteDraft.text}
                    onChange={(e) => updatePasteDraft({ text: e.target.value })}
                    placeholder="粘贴文本内容作为本任务可检索资料…"
                    className="w-full p-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[14px] disabled:opacity-60"
                  />
                  <div className="flex items-center justify-end gap-2">
                    {hasUnsavedPaste && (
                      <button
                        type="button"
                        disabled={!canWriteHazard || isSwitching || pastingMaterial}
                        onClick={clearPasteDraft}
                        className="h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#71717A] text-[13px] cursor-pointer"
                      >
                        清空未保存内容
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="paste-save-btn"
                      disabled={
                        !canWriteHazard ||
                        isSwitching ||
                        pastingMaterial ||
                        !pasteDraft.text.trim()
                      }
                      onClick={() =>
                        void pasteMaterial({
                          name: pasteDraft.name.trim() || '粘贴资料.txt',
                          text: pasteDraft.text,
                          category: pasteDraft.category,
                          version: pasteDraft.version.trim() || '待核版本',
                        })
                      }
                      className="h-9 px-4 rounded-lg bg-[#18181B] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[13px] font-medium cursor-pointer"
                    >
                      {pastingMaterial ? '保存中…' : '保存为本任务资料'}
                    </button>
                  </div>
                </div>
              )}

              {confirmRemoveAttId && (
                <div className="rounded-xl border-2 border-[#B91C1C] bg-[#FEF2F2] p-3.5 space-y-2 text-[13px] text-[#B91C1C]">
                  <div className="font-semibold inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    确认移除附件（移除后关联引用将立即失效并阻止导出）
                  </div>
                  <div>
                    受影响的引用：
                    {affectedRefsForRemoval.length > 0
                      ? affectedRefsForRemoval
                          .map((r) => `[${r.ref}] ${r.title}（${formatRefLocation(r).displayLabel}）`)
                          .join('；')
                      : '当前无已生成引用依赖此附件。'}
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        const id = confirmRemoveAttId;
                        setConfirmRemoveAttId(null);
                        void removeAttachment(id);
                      }}
                      className="h-8.5 px-3 rounded-lg bg-[#B91C1C] text-white font-medium cursor-pointer"
                    >
                      确认移除
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveAttId(null)}
                      className="h-8.5 px-3 rounded-lg border border-[#FECACA] bg-white text-[#18181B] cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}

              {hasPartialOrFailedAttachments && (
                <NoticeBanner
                  testId="attachments-partial-warning"
                  severity="warning"
                  badgeLabel="部分文件异常"
                  title="当前任务存在部分解析或解析失败的文件，已可读文件不受影响"
                  description="可正常核对已可读文件的分段原文；解析失败的文件可单独移除后重新上传。"
                  compact
                />
              )}

              {activeTask.attachments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-6 text-center text-[14px] text-[#71717A]">
                  本任务尚未上传资料附件。可直接拖拽 TXT/DOCX/PDF 到对话区，或点击上方上传。
                </div>
              ) : (
                <div className="divide-y divide-[#E5E5E3] border border-[#E5E5E3] rounded-xl overflow-hidden">
                  {activeTask.attachments.map((att) => {
                    const stMeta = getAttachmentStatusMeta(att.status);
                    const isFailedAtt = stMeta.label === '解析失败';
                    return (
                      <div
                        key={att.id}
                        data-testid={`attachment-row-${att.id}`}
                        className="p-3.5 bg-white flex items-center justify-between gap-3 flex-wrap text-[14px]"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <FileText className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                            <span className="font-semibold text-[#18181B] break-all">
                              {att.name}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[11.5px] font-medium shrink-0 ${stMeta.cls}`}>
                              {stMeta.label}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[#52525B] text-[12px]">
                              {att.category}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12px]">
                              {att.version}
                            </span>
                          </div>
                          <div
                            className={`text-[13px] break-words ${
                              isFailedAtt ? 'text-[#B91C1C]' : 'text-[#71717A]'
                            }`}
                          >
                            {att.message} · 片段 {att.count} 段
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {att.count > 0 && (
                            <button
                              type="button"
                              disabled={loadingPartsId === att.id || isSwitching}
                              onClick={() => void handleOpenParts(att.id, att.name)}
                              className="h-8.5 px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] disabled:opacity-50 text-[13px] text-[#18181B] cursor-pointer"
                            >
                              {loadingPartsId === att.id ? '读取中…' : '核对分段原文'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canWriteHazard || isSwitching || activeTask.busy}
                            onClick={() => setConfirmRemoveAttId(att.id)}
                            className="h-8.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#FEF2F2] disabled:opacity-50 disabled:cursor-not-allowed text-[#71717A] hover:text-[#B91C1C] cursor-pointer"
                            title={canWriteHazard ? '移除附件' : '只读权限，禁止移除附件'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {partsModalData && (
              <div className="bg-white border border-[#18181B] rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[14.5px] font-semibold text-[#18181B]">
                    服务端原始分段：{partsModalData.attName}（共 {partsModalData.parts.length} 段）
                  </div>
                  <button
                    type="button"
                    onClick={() => setPartsModalData(null)}
                    className="text-[13px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                  >
                    关闭预览
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto space-y-2">
                  {partsModalData.parts.map((p, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] p-3 text-[13.5px] space-y-1"
                    >
                      <div className="font-mono text-[12px] text-[#71717A]">{p.part}</div>
                      <div className="text-[#18181B] whitespace-pre-wrap leading-relaxed">
                        {p.text}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: Word 版本与下载区 ==================== */}
        {effectiveTab === 'exports' && (
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-[15px] font-semibold text-[#18181B]">
                  Word 核查草稿版本区（由服务端生成与回读校验）
                </h3>
                <p className="text-[13px] text-[#71717A] mt-0.5">
                  仅由您手动触发「生成 Word」，不会顺带改动任何底稿字段；历史版本只读保留。
                </p>
              </div>
              <button
                type="button"
                disabled={!canWriteHazard || exportingWord || activeTask.busy || hasInvalidatedRefs || isSwitching}
                onClick={() => void triggerManualExport()}
                className="min-h-[40px] sm:min-h-[38px] px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:bg-[#D4D4D2] disabled:cursor-not-allowed text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {exportingWord ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                {exportingWord ? '生成中…' : '手动生成 Word 版本'}
              </button>
            </div>

            {hasInvalidatedRefs && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#B91C1C]">
                当前任务存在已失效引用，已禁止生成 Word 稿件；请先补全有效原件并重新核实。
              </div>
            )}

            {activeTask.exports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-6 text-center text-[14px] text-[#71717A]">
                尚未生成 Word 版本。核对完底稿字段与待核提示后，可点击上方按钮生成正式版本。
              </div>
            ) : (
              <div className="space-y-2">
                {[...activeTask.exports].reverse().map((exp) => (
                  <div
                    key={exp.number}
                    className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-[14px]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[12px] font-semibold px-1.5 py-0.5 rounded bg-[#18181B] text-white">
                          v{exp.number}
                        </span>
                        <span className="font-semibold text-[#18181B] truncate">
                          {exp.filename}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[12px] font-medium ${
                            exp.exact
                              ? 'bg-[#ECFDF5] text-[#15803D]'
                              : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {exp.exact ? '服务端校验通过' : '未通过校验'}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#71717A] tabular-nums">
                        {exp.sha256 ? `SHA256: ${exp.sha256}` : ''}
                        {!isLiveBuild ? ' 演练文件状态样例（无真实 DOCX 字节）' : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!exp.exact}
                      onClick={() => void downloadExport(exp.number)}
                      className="h-9 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] disabled:bg-[#D4D4D2] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" /> 下载 DOCX
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
