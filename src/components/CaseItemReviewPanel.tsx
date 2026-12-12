import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  EvidenceRef,
  InspectionCase,
  InspectionItem,
  ItemSeverity,
  ItemVerificationStatus,
} from '../types';
import { DEMO_TODAY, getCaseDisplayStatus, isCaseClosed, isItemOverdue } from '../services/metricsEngine';
import { exportSingleCaseJson } from '../services/mockDomainService';

interface Props {
  targetCase: InspectionCase;
  compact?: boolean;
  actorName?: string;
}

export const CaseItemReviewPanel: React.FC<Props> = ({
  targetCase,
  compact = false,
  actorName = '张工（专业复核员）',
}) => {
  const {
    cases,
    verifyItemDecision,
    addSupplementalEvidence,
    markItemMilestone,
    submitItemRectification,
    reviewItemRecheck,
    openKnowledgeCitation,
    setPreviewNoticeCaseId,
    showToast,
  } = useApp();

  // Per-item local editor state keyed by item.id so switching cases NEVER leaks stale input across cases!
  const [decisionMap, setDecisionMap] = useState<
    Record<
      string,
      {
        verificationStatus: ItemVerificationStatus;
        severity: ItemSeverity;
        reason: string;
        newBasis: string;
        duplicateOfItemId: string;
      }
    >
  >({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [recheckNoteMap, setRecheckNoteMap] = useState<Record<string, string>>({});

  const caseClosed = isCaseClosed(targetCase);
  const caseBadge = getCaseDisplayStatus(targetCase, DEMO_TODAY);
  const allOtherItems = cases
    .flatMap((c) => c.items)
    .filter((i) => i.caseId !== targetCase.id);

  const getDecisionState = (item: InspectionItem) =>
    decisionMap[item.id] || {
      verificationStatus: item.verificationStatus === 'confirmed' ? 'confirmed' : 'confirmed',
      severity: item.severity === 'undetermined' ? 'general' : item.severity,
      reason: '',
      newBasis: '',
      duplicateOfItemId: allOtherItems[0]?.id || '',
    };

  const setItemDecisionState = (
    item: InspectionItem,
    patch: Partial<{
      verificationStatus: ItemVerificationStatus;
      severity: ItemSeverity;
      reason: string;
      newBasis: string;
      duplicateOfItemId: string;
    }>,
  ) => {
    setDecisionMap((prev) => ({
      ...prev,
      [item.id]: { ...getDecisionState(item), ...patch },
    }));
  };

  const handleSupplementDemoPhoto = (item: InspectionItem, kind: 'ok_green' | 'low_red' | 'coal_oct') => {
    if (kind === 'ok_green') {
      const ev: EvidenceRef = {
        id: `ev-supp-ok-${Date.now()}`,
        type: 'photo',
        label: '补拍近景：灭火器点位畅通且压力表位于绿区（模拟样例）',
        url: '/images/workshop-after.jpg',
        capturedAt: '刚刚补证',
        isDemoSample: true,
        sourceNote: '现场补拍近景证实灭火器指针处于绿区、在有效期内且前方货箱已移走',
      };
      addSupplementalEvidence(
        targetCase.id,
        item.id,
        ev,
        '补证证明灭火器压力表处于绿区、在有效期内且无取用遮挡，具备排除条件。',
      );
      setItemDecisionState(item, {
        verificationStatus: 'excluded',
        severity: 'undetermined',
        reason: '经现场补拍近景核实，灭火器压力处于绿区且在有效期内，旁侧周转箱未妨碍取用，排除隐患线索。',
      });
    } else if (kind === 'low_red') {
      const ev: EvidenceRef = {
        id: `ev-supp-red-${Date.now()}`,
        type: 'photo',
        label: '补拍近景：灭火器压力表指针处于红区欠压（模拟样例）',
        url: '/images/extinguisher-closeup.jpg',
        capturedAt: '刚刚补证',
        isDemoSample: true,
        sourceNote: '近景清晰拍到压力表指针指向红区欠压',
      };
      addSupplementalEvidence(
        targetCase.id,
        item.id,
        ev,
        '补证证明灭火器压力表指针落入红区，确属欠压失效，符合成立条件。',
      );
      setItemDecisionState(item, {
        verificationStatus: 'confirmed',
        severity: 'general',
        reason: '补拍近景确认灭火器压力表指向红区欠压，依据《消防法》第十六条第一款确认成立为一般隐患。',
        newBasis: '《中华人民共和国消防法》第十六条第一款第二项',
      });
    } else {
      const ev: EvidenceRef = {
        id: `ev-supp-coal-${Date.now()}`,
        type: 'ledger_record',
        label: '补充凭证：2026年10月调度月报 QH-2026-10（实产 31.0 万吨，模拟）',
        capturedAt: '刚刚补证',
        isDemoSample: true,
        sourceNote: '三个自然月合计 28.0 + 31.2 + 31.0 = 90.2 万吨 > 90.0 万吨（核定年产能 300 × 30%）',
      };
      addSupplementalEvidence(
        targetCase.id,
        item.id,
        ev,
        '补齐 10 月自产原煤 31.0 万吨原始记录，8—10 月合计 90.2 万吨超过第21号令 30% 阈值。',
      );
      setItemDecisionState(item, {
        verificationStatus: 'confirmed',
        severity: 'major',
        reason: '2026年8—10月连续三个自然月合计 90.2 万吨超过核定年产能 30%（90.0 万吨），按第21号令第四条第一项确认成立。',
        newBasis: '《煤矿重大事故隐患判定标准》（应急管理部令第21号）第四条第一项',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Case Summary Header */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[13px] font-semibold text-[#18181B] tabular-nums">
                {targetCase.id}
              </span>
              <span
                className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium ${
                  caseClosed
                    ? 'bg-[#ECFDF5] text-[#16A34A]'
                    : caseBadge.tone === 'crimson'
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : 'bg-[#FFF4F0] text-[#DF5A2B]'
                }`}
              >
                {caseBadge.label}
              </span>
              {caseBadge.hasOverdue && (
                <span className="px-2 py-0.5 rounded-[6px] bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium">
                  含逾期项（动态计算）
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-[#F3F3F1] text-[11px] text-[#71717A]">
                {targetCase.subjectMode === 'enterprise_internal' ? '企业内部巡查' : '监管检查演示'}
              </span>
            </div>
            <h2 className="text-[16px] font-semibold text-[#18181B]">
              {targetCase.enterpriseName} · {targetCase.areaOrUnit}
            </h2>
            <div className="text-[12px] text-[#71717A] space-x-2">
              <span>流转至：{targetCase.routingTarget}</span>
              <span>·</span>
              <span>登记人：{targetCase.inspectorName}</span>
              {targetCase.sourceConsultationId && (
                <>
                  <span>·</span>
                  <span className="font-mono">来源咨询：{targetCase.sourceConsultationId}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {targetCase.generateNotice ? (
              <button
                type="button"
                onClick={() => setPreviewNoticeCaseId(targetCase.id)}
                className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#DF5A2B]" />
                模拟通知单预览
              </button>
            ) : (
              <span className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[11.5px] text-[#71717A] inline-flex items-center">
                未生成告知单
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                exportSingleCaseJson(targetCase);
                showToast(`已导出 ${targetCase.id} 结构化 JSON`);
              }}
              className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#71717A]" />
              导出 JSON
            </button>
          </div>
        </div>

        <div className="text-[11.5px] text-[#71717A] bg-[#FAFAFA] border border-[#E5E5E3] rounded-lg px-3 py-2">
          整单办结规则：仅当本单全部 {targetCase.items.length} 个分项均已有核查决定，且所有确认成立的隐患项均已复查通过时，整单才标记为「整单已办结」。现场紧急处置不因等待复核而推迟。
        </div>
      </div>

      {/* Independent Item Cards */}
      {targetCase.items.map((item) => {
        const overdue = isItemOverdue(item, DEMO_TODAY);
        const dec = getDecisionState(item);
        const isConfirmed = item.verificationStatus === 'confirmed';
        const isPending =
          item.verificationStatus === 'pending_verification' ||
          item.verificationStatus === 'needs_evidence';
        const isResolvedNonHazard =
          item.verificationStatus === 'excluded' || item.verificationStatus === 'duplicate';

        return (
          <article
            key={item.id}
            className={`bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden ${
              isConfirmed && item.severity === 'major' ? 'border-l-[3px] border-l-[#B91C1C]' : ''
            }`}
          >
            {/* Item Header */}
            <div className="px-4 py-3 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-start justify-between gap-2 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono text-[11.5px] font-semibold text-[#18181B]">{item.id}</span>
                  {/* Verification Status Badge */}
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      item.verificationStatus === 'confirmed'
                        ? 'bg-[#ECFDF5] text-[#16A34A]'
                        : isResolvedNonHazard
                          ? 'bg-[#F3F3F1] text-[#71717A]'
                          : 'bg-[#FFF4F0] text-[#DF5A2B]'
                    }`}
                  >
                    {item.verificationStatus === 'confirmed'
                      ? '已确认成立'
                      : item.verificationStatus === 'excluded'
                        ? '已排除（不计入确认隐患）'
                        : item.verificationStatus === 'duplicate'
                          ? '重复线索（不重复计数）'
                          : item.verificationStatus === 'needs_evidence'
                            ? '需补证'
                            : '待核查'}
                  </span>

                  {/* Separate Severity Badge */}
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      item.severity === 'major'
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : item.severity === 'general'
                          ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                          : 'bg-white border border-[#E5E5E3] text-[#71717A]'
                    }`}
                  >
                    {item.severity === 'major'
                      ? '重大事故隐患'
                      : item.severity === 'general'
                        ? '一般隐患'
                        : '级别待判定'}
                  </span>

                  {/* Governance Status + Computed Overdue Badge */}
                  {isConfirmed && (
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        item.governanceStatus === 'recheck_passed'
                          ? 'bg-[#ECFDF5] text-[#16A34A]'
                          : item.governanceStatus === 'returned'
                            ? 'bg-[#FEF2F2] text-[#B91C1C]'
                            : 'bg-[#F3F3F1] text-[#18181B]'
                      }`}
                    >
                      {item.governanceStatus === 'recheck_passed'
                        ? '复查通过'
                        : item.governanceStatus === 'submitted_for_recheck'
                          ? '已反馈整改·待复查'
                          : item.governanceStatus === 'returned'
                            ? '退回重改'
                            : '整改中'}
                    </span>
                  )}

                  {overdue && (
                    <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[11px] font-medium inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" /> 已逾期（期限 {item.dueDate}）
                    </span>
                  )}
                </div>

                <h3 className="text-[14.5px] font-semibold text-[#18181B]">{item.title}</h3>
                <p className="text-[12.5px] text-[#71717A] leading-relaxed">{item.description}</p>
              </div>
            </div>

            {/* Fact / Evidence / Citation / Gaps Breakdown (True Independent Review View) */}
            <div className="p-4 space-y-3 text-[12px]">
              <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <div className="rounded-xl border border-[#E5E5E3] p-3 space-y-1.5">
                  <div className="font-semibold text-[#18181B]">已核实事实与绑定依据</div>
                  {item.verifiedFacts.map((f, i) => (
                    <div key={i} className="text-[#18181B] leading-relaxed">
                      • {f}
                    </div>
                  ))}
                  {item.inferredHints.map((h, i) => (
                    <div key={i} className="text-[#DF5A2B] bg-[#FFF4F0] rounded px-2 py-1 leading-relaxed">
                      {h}
                    </div>
                  ))}
                  <div className="pt-1 border-t border-[#E5E5E3] flex items-center justify-between gap-2">
                    <span className="text-[#71717A]">
                      依据：{item.lawRef ? `${item.lawRef.code} ${item.lawRef.title}` : item.manualBasisText || '待核'}
                    </span>
                    {item.lawRef && (
                      <button
                        type="button"
                        onClick={() =>
                          void openKnowledgeCitation(item.lawRef!.snapshot, item.lawRef!.ref, item.title)
                        }
                        className="shrink-0 text-[#DF5A2B] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3" /> 原文
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5E5E3] p-3 space-y-1.5">
                  <div className="font-semibold text-[#18181B]">关联证据（本项证明范围）与缺口</div>
                  {item.evidenceLinks.map((lnk, i) => {
                    const ev = targetCase.evidencePool.find((e) => e.id === lnk.evidenceId);
                    return (
                      <div key={i} className="flex items-start gap-2 rounded-lg bg-[#FAFAFA] p-2 border border-[#E5E5E3]">
                        {ev?.url && (
                          <img
                            src={ev.url}
                            alt={ev.label}
                            className="w-14 h-14 rounded object-cover shrink-0 border border-[#E5E5E3]"
                          />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-medium text-[#18181B] truncate">{ev?.label || lnk.evidenceId}</div>
                          <div className="text-[#71717A] leading-snug">本项证明：{lnk.provesWhat}</div>
                        </div>
                      </div>
                    );
                  })}

                  {item.missingConditions.length > 0 && (
                    <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] p-2 text-[#B91C1C] space-y-0.5">
                      <div className="font-semibold">待补条件 / 缺口：</div>
                      {item.missingConditions.map((m, i) => (
                        <div key={i}>• {m}</div>
                      ))}
                    </div>
                  )}

                  {item.exclusionOrDuplicateReason && (
                    <div className="rounded-lg bg-[#F3F3F1] p-2 text-[#18181B]">
                      <strong>排除/重复说明：</strong>
                      {item.exclusionOrDuplicateReason}
                    </div>
                  )}
                </div>
              </div>

              {/* Independent Verification & Severity Override Box */}
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#DF5A2B]" />
                    独立专业核查 / 补证 / 改判（留痕记录原结论、理由与新依据）
                  </span>
                  {isPending && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {item.recheckMode === 'photo_field' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSupplementDemoPhoto(item, 'ok_green')}
                            className="px-2 py-1 rounded-lg border border-[#16A34A] bg-[#ECFDF5] text-[#16A34A] text-[11px] font-medium cursor-pointer"
                          >
                            补证样例：近景绿区完好（准备排除）
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSupplementDemoPhoto(item, 'low_red')}
                            className="px-2 py-1 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] text-[11px] font-medium cursor-pointer"
                          >
                            补证样例：近景红区欠压（准备成立）
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSupplementDemoPhoto(item, 'coal_oct')}
                          className="px-2 py-1 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] text-[11px] font-medium cursor-pointer"
                        >
                          补证样例：补齐10月产量凭证（31.0万吨）
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className={`grid gap-2 ${compact ? 'grid-cols-1' : 'grid-cols-3'}`}>
                  <select
                    value={dec.verificationStatus}
                    onChange={(e) =>
                      setItemDecisionState(item, {
                        verificationStatus: e.target.value as ItemVerificationStatus,
                      })
                    }
                    className="h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white"
                  >
                    <option value="confirmed">决定：确认成立（入治理台账）</option>
                    <option value="needs_evidence">决定：需补证（保持待核）</option>
                    <option value="excluded">决定：排除线索（不计入隐患）</option>
                    <option value="duplicate">决定：重复线索（归并已有项）</option>
                  </select>

                  <select
                    disabled={dec.verificationStatus !== 'confirmed'}
                    value={dec.verificationStatus === 'confirmed' ? dec.severity : 'undetermined'}
                    onChange={(e) => setItemDecisionState(item, { severity: e.target.value as ItemSeverity })}
                    className="h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white disabled:opacity-50"
                  >
                    <option value="general">定级：一般隐患</option>
                    <option value="major">定级：重大事故隐患</option>
                    {dec.verificationStatus !== 'confirmed' && <option value="undetermined">级别待判定</option>}
                  </select>

                  <input
                    value={dec.newBasis}
                    onChange={(e) => setItemDecisionState(item, { newBasis: e.target.value })}
                    placeholder="新依据/补充条款（改判时必填）"
                    className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                  />
                </div>

                {dec.verificationStatus === 'duplicate' && (
                  <select
                    value={dec.duplicateOfItemId}
                    onChange={(e) => setItemDecisionState(item, { duplicateOfItemId: e.target.value })}
                    className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white"
                  >
                    {allOtherItems.map((other) => (
                      <option key={other.id} value={other.id}>
                        归并至已有分项：{other.id} · {other.title}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex items-center gap-2">
                  <input
                    value={dec.reason}
                    onChange={(e) => setItemDecisionState(item, { reason: e.target.value })}
                    placeholder="填写独立复核/排除/改判理由..."
                    className="flex-1 h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const reason = dec.reason.trim() || '经专业复核确认当前处理结论';
                      verifyItemDecision({
                        caseId: targetCase.id,
                        itemId: item.id,
                        actor: actorName,
                        verificationStatus: dec.verificationStatus,
                        severity: dec.severity,
                        reason,
                        newBasis: dec.newBasis.trim() || undefined,
                        duplicateOfItemId: dec.duplicateOfItemId || undefined,
                      });
                    }}
                    className="h-8 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white font-medium shrink-0 cursor-pointer"
                  >
                    保存本项核查决定
                  </button>
                </div>
              </div>

              {/* Governance & Recheck Section (STRICTLY guarded: only for confirmed items!) */}
              {isPending ? (
                <div className="rounded-xl border border-dashed border-[#DF5A2B] bg-[#FFF4F0]/50 px-3 py-2.5 text-[#DF5A2B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>本项尚处于「待核查/需补证」，禁止直接核销；须先在上方核实事实并决定成立或排除。</span>
                </div>
              ) : isConfirmed ? (
                <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="font-semibold text-[#18181B]">
                      治理跟进与复查闭环（责任人：{item.ownerName} · 期限：{item.dueDate}）
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A]">
                      {item.recheckMode === 'record_audit'
                        ? '复核方式：原始记录/凭证/治理材料复核'
                        : '复核方式：现场照片证据复核'}
                    </span>
                  </div>

                  {/* 4 Separate Milestones (Sign-off NEVER completes rectification!) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    {[
                      { label: '1. 已通知', val: item.notifiedAt },
                      { label: '2. 已签收（非完工）', val: item.signedAt },
                      { label: '3. 已反馈整改', val: item.rectificationSubmittedAt },
                      { label: '4. 复查通过', val: item.recheckPassedAt },
                    ].map((ms) => (
                      <div
                        key={ms.label}
                        className={`rounded-lg border p-2 ${
                          ms.val ? 'border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]' : 'border-[#E5E5E3] bg-[#FAFAFA] text-[#71717A]'
                        }`}
                      >
                        <div className="font-medium">{ms.label}</div>
                        <div className="tabular-nums mt-0.5 truncate">{ms.val || '未完成'}</div>
                      </div>
                    ))}
                  </div>

                  {item.recheckMode === 'record_audit' && (
                    <div className="rounded-lg bg-[#FFF4F0] border border-[#F5D0C5] px-3 py-2 text-[11.5px] text-[#DF5A2B]">
                      台账/产量类核查约束：须按原始计量记录、检定凭证或治理验收材料复核；历史产量超限事实不能通过单张整改后照片抹去。
                    </div>
                  )}

                  {/* Field Before/After Preview for photo_field items */}
                  {item.recheckMode === 'photo_field' && item.recheckEvidence?.url && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-[#E5E5E3] overflow-hidden">
                        <img
                          src={
                            targetCase.evidencePool.find((e) => e.id === item.evidenceLinks[0]?.evidenceId)?.url ||
                            '/images/workshop-before.jpg'
                          }
                          alt="整改前"
                          className="w-full h-28 object-cover"
                        />
                        <div className="px-2 py-1 text-[10.5px] bg-[#FAFAFA] text-[#71717A]">整改前现场证据</div>
                      </div>
                      <div className="rounded-lg border border-[#BBF7D0] overflow-hidden">
                        <img src={item.recheckEvidence.url} alt="整改后" className="w-full h-28 object-cover" />
                        <div className="px-2 py-1 text-[10.5px] bg-[#ECFDF5] text-[#15803D]">整改反馈复查照片</div>
                      </div>
                    </div>
                  )}

                  {/* Action Controls */}
                  {item.governanceStatus !== 'recheck_passed' && (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {!item.signedAt && (
                          <button
                            type="button"
                            onClick={() => markItemMilestone(targetCase.id, item.id, 'signed', item.ownerName)}
                            className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12px] font-medium text-[#18181B] cursor-pointer"
                          >
                            模拟记录：责任人已签收（不自动完成整改）
                          </button>
                        )}
                      </div>

                      {(item.governanceStatus === 'rectifying' || item.governanceStatus === 'returned') && (
                        <div className="flex items-center gap-2">
                          <input
                            value={feedbackMap[item.id] || ''}
                            onChange={(e) =>
                              setFeedbackMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder={
                              item.recheckMode === 'record_audit'
                                ? '填写治理凭证编号与整改完成说明...'
                                : '填写现场整改完成反馈（可附清理后样例图）...'
                            }
                            className="flex-1 h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const fb =
                                feedbackMap[item.id]?.trim() ||
                                (item.recheckMode === 'record_audit'
                                  ? '已提交原始计量调整台账与产能治理验收材料，申请专业复核。'
                                  : '已按要求完成现场整改并拍摄整改后照片，申请复查。');
                              const ev: EvidenceRef =
                                item.recheckMode === 'photo_field'
                                  ? {
                                      id: `ev-rect-${Date.now()}`,
                                      type: 'photo',
                                      label: '整改后现场实拍（模拟样例）',
                                      url: '/images/workshop-after.jpg',
                                      capturedAt: '刚刚反馈',
                                      isDemoSample: true,
                                      sourceNote: '责任方提交的整改后现场照',
                                    }
                                  : {
                                      id: `ev-rect-doc-${Date.now()}`,
                                      type: 'document',
                                      label: '原始记录与整改验收材料包（模拟）',
                                      capturedAt: '刚刚反馈',
                                      isDemoSample: true,
                                      sourceNote: fb,
                                    };
                              submitItemRectification(targetCase.id, item.id, fb, item.ownerName, ev);
                              setFeedbackMap((prev) => ({ ...prev, [item.id]: '' }));
                            }}
                            className="h-8 px-3 rounded-lg bg-[#18181B] text-white font-medium shrink-0 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            提交整改反馈
                          </button>
                        </div>
                      )}

                      {item.governanceStatus === 'submitted_for_recheck' && (
                        <div className="space-y-2 rounded-xl bg-[#FAFAFA] border border-[#E5E5E3] p-3">
                          <div className="text-[12px] text-[#18181B]">
                            <strong>责任方反馈：</strong>
                            {item.rectificationFeedback}
                          </div>
                          <input
                            value={recheckNoteMap[item.id] || ''}
                            onChange={(e) =>
                              setRecheckNoteMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder="填写复查结论或退回重改原因..."
                            className="w-full h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                reviewItemRecheck(
                                  targetCase.id,
                                  item.id,
                                  false,
                                  recheckNoteMap[item.id]?.trim() || '现场核验未达到整改标准，退回重新整改',
                                  actorName,
                                )
                              }
                              className="h-8 px-3 rounded-lg border border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C] font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              逐项退回重改
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                reviewItemRecheck(
                                  targetCase.id,
                                  item.id,
                                  true,
                                  recheckNoteMap[item.id]?.trim() || '复查证据完整且符合要求，本分项复查通过',
                                  actorName,
                                )
                              }
                              className="h-8 px-3.5 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              本项复查通过
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Judgment History & Audit Disposition Log */}
              <details className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2">
                <summary className="cursor-pointer font-medium text-[#71717A] text-[11.5px]">
                  查看本项处置留痕（{item.dispositionLog.length} 条）与改判记录（{item.judgmentHistory.length} 条）
                </summary>
                <div className="mt-2 space-y-2 pt-2 border-t border-[#E5E5E3]">
                  {item.judgmentHistory.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-[#DF5A2B] text-[11px]">改判记录</div>
                      {item.judgmentHistory.map((j) => (
                        <div key={j.id} className="text-[11px] bg-white border border-[#E5E5E3] rounded p-2">
                          <span className="font-mono text-[#71717A]">{j.changedAt}</span> · {j.actor}：
                          {j.fromVerification}/{j.fromSeverity} → <strong>{j.toVerification}/{j.toSeverity}</strong>
                          <div>理由：{j.reason} ｜ 依据：{j.newBasis}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1">
                    {item.dispositionLog.map((d) => (
                      <div key={d.id} className="text-[11px] text-[#71717A]">
                        <span className="font-mono">{d.time}</span> · <strong className="text-[#18181B]">{d.actor}</strong> ·{' '}
                        <span className="text-[#18181B]">{d.action}</span>：{d.detail}
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            </div>
          </article>
        );
      })}
    </div>
  );
};
