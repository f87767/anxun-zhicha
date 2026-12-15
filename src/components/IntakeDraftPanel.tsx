import React, { useRef } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FilePlus2,
  HelpCircle,
  History,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { FICTIONAL_ENTERPRISES } from '../data/mockData';
import { ENTERPRISE_MAP_PROFILES } from '../data/enterpriseMapDemoData';
import { validateDraftForSubmission } from '../services/metricsEngine';
import { DraftItem, EvidenceRef, IntakeEntryMode } from '../types';

interface Props {
  compact?: boolean;
  embedded?: boolean;
}

export const IntakeDraftPanel: React.FC<Props> = ({ compact = false, embedded = false }) => {
  const {
    subjectMode,
    setSubjectMode,
    offlineMode,
    activeDraft,
    setActiveDraft,
    savedDrafts,
    restoreSavedDraft,
    undoDraftPatch,
    startDirectDraft,
    submitActiveDraft,
    discardActiveDraft,
    jumpFromDraftToQuery,
    cases,
    showToast,
  } = useApp();

  const fileRef = useRef<HTMLInputElement | null>(null);
  const allExistingItems = cases.flatMap((c) => c.items);
  const activeMapProfile = activeDraft?.enterpriseId
    ? ENTERPRISE_MAP_PROFILES.find((m) => m.enterpriseId === activeDraft.enterpriseId) || null
    : null;
  const submissionCheck = activeDraft ? validateDraftForSubmission(activeDraft) : null;

  const updateDraftItem = (tempId: string, patch: Partial<DraftItem>) => {
    const marksManualEdit =
      patch.title !== undefined ||
      patch.description !== undefined ||
      patch.manualBasisText !== undefined ||
      patch.rectificationRequirement !== undefined ||
      patch.verifiedFacts !== undefined;
    setActiveDraft((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) =>
              it.tempId === tempId
                ? {
                    ...it,
                    ...patch,
                    manuallyEditedAfterPatch:
                      it.patchId && marksManualEdit ? true : it.manuallyEditedAfterPatch,
                  }
                : it,
            ),
          }
        : null,
    );
  };

  const addBlankDraftItem = () => {
    if (!activeDraft) return;
    const isConfirmedMode = activeDraft.entryMode === 'confirmed';
    const next: DraftItem = {
      tempId: `tmp-${Date.now()}`,
      title: '',
      description: '',
      entryMode: activeDraft.entryMode,
      adopted: true,
      initialVerificationStatus: isConfirmedMode ? 'confirmed' : 'pending_verification',
      proposedSeverity: isConfirmedMode ? 'general' : 'undetermined',
      verifiedFacts: [],
      inferredHints: [],
      missingConditions: isConfirmedMode ? [] : ['待现场核实补充证据'],
      lawRef: null,
      manualBasisText: '',
      confirmerName: isConfirmedMode ? activeDraft.inspectorName : '',
      findingSource: isConfirmedMode ? '已查明隐患直接登记' : '现场新增分项',
      ownerName: activeDraft.responsibleContact,
      rectificationRequirement: '',
      dueDate: '2026-12-16',
      recheckMode: activeDraft.industry === 'coal' ? 'record_audit' : 'photo_field',
      evidenceLinks: [],
    };
    setActiveDraft({ ...activeDraft, items: [...activeDraft.items, next] });
  };

  const handleAttachCustomPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeDraft) return;
    const url = URL.createObjectURL(file);
    const ev: EvidenceRef = {
      id: `ev-upload-${Date.now()}`,
      type: 'photo',
      label: file.name,
      url,
      capturedAt: '刚刚上传',
      isDemoSample: false,
      isCustomUpload: true,
      sourceNote: '现场上传照片',
    };
    setActiveDraft({
      ...activeDraft,
      evidencePool: [...activeDraft.evidencePool, ev],
    });
    showToast('照片已添加到本单证据');
    e.target.value = '';
  };

  const attachBuiltInSamplePhotoToDraft = () => {
    if (!activeDraft) return;
    const ev: EvidenceRef = {
      id: `ev-sample-wide-${Date.now()}`,
      type: 'photo',
      label: '2号车间东侧安全出口全景图',
      url: '/images/workshop-before.jpg',
      capturedAt: '刚刚',
      isDemoSample: true,
      sourceNote: '示例现场照片',
    };
    const item1: DraftItem = {
      tempId: `tmp-a1-${Date.now()}`,
      title: '东侧安全出口前方堆放纸箱占用疏散通道',
      description: '全景图显示东侧安全出口门前堆放纸箱，需现场核实净宽及门扇锁闭情况。',
      entryMode: 'assisted',
      adopted: true,
      initialVerificationStatus: 'pending_verification',
      proposedSeverity: 'undetermined',
      verifiedFacts: ['全景照片显示东侧绿色安全出口门前堆放多层纸箱。'],
      inferredHints: ['辅助提示（待核实）：涉及《安全生产法》第四十二条第二款，不可套用工贸第11条粉尘条款。'],
      missingConditions: ['待核实通道有效净宽与门扇是否锁闭'],
      lawRef: {
        snapshot: 'snap-2026-12-12-v2',
        ref: 'ref/law-safe-42-2',
        code: 'LAW-SAFE-042-2',
        title: '《中华人民共和国安全生产法》第四十二条第二款',
        versionLabel: '2021年修正 · 现行有效',
      },
      manualBasisText: '',
      confirmerName: '',
      findingSource: '辅助排查候选（待核实）',
      ownerName: activeDraft.responsibleContact,
      rectificationRequirement: '核实成立后立即清理出口堆放纸箱并保持畅通',
      dueDate: '2026-12-14',
      recheckMode: 'photo_field',
      evidenceLinks: [{ evidenceId: ev.id, provesWhat: '证明东侧绿色安全出口门前堆放纸箱占用通道。' }],
    };
    const item2: DraftItem = {
      tempId: `tmp-a2-${Date.now() + 1}`,
      title: '右侧墙面灭火器侧前方疑似被货箱遮挡（压力待核）',
      description: '全景图可见灭火器旁有货物，仅凭全景无法断定压力不足，需补拍压力表近景。',
      entryMode: 'assisted',
      adopted: true,
      initialVerificationStatus: 'pending_verification',
      proposedSeverity: 'undetermined',
      verifiedFacts: ['全景照片右侧墙面可见红色灭火器，周边有货箱靠近。'],
      inferredHints: ['辅助提示（待核实）：不可仅凭全景断定压力不足。'],
      missingConditions: ['缺少灭火器压力表近景照片及有效期核验记录'],
      lawRef: {
        snapshot: 'snap-2026-12-12-v2',
        ref: 'ref/law-fire-16-1',
        code: 'LAW-FIRE-016-1',
        title: '《中华人民共和国消防法》第十六条第一款第二项',
        versionLabel: '2021年修正 · 现行有效',
      },
      manualBasisText: '',
      confirmerName: '',
      findingSource: '辅助排查候选（待补证）',
      ownerName: activeDraft.responsibleContact,
      rectificationRequirement: '补证核实后再决定是否整改或排除',
      dueDate: '2026-12-15',
      recheckMode: 'photo_field',
      evidenceLinks: [
        {
          evidenceId: ev.id,
          provesWhat: '仅能说明灭火器旁有货箱靠近，不能证明压力不足，需补拍近景。',
        },
      ],
    };

    setActiveDraft({
      ...activeDraft,
      evidencePool: [...activeDraft.evidencePool, ev],
      items: [item1, item2],
    });
    showToast('已载入 2 条示例线索，可逐项确认或调整');
  };

  return (
    <div
      className={
        compact
          ? 'px-3.5 py-3.5 pb-24 space-y-3.5'
          : embedded
            ? 'p-5 space-y-4'
            : 'max-w-[1280px] mx-auto px-7 py-6 space-y-5'
      }
    >
      {/* Saved Drafts Shelf (P0-03 FIX: Preserved drafts never silently lost!) */}
      {savedDrafts.length > 0 && (
        <div className="rounded-xl border border-[#E5E5E3] bg-white px-4 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 text-[13px] text-[#52525B]">
            <History className="w-4 h-4 text-[#DF5A2B] shrink-0" />
            <span className="font-medium text-[#18181B]">暂存草稿箱（{savedDrafts.length} 份已保留）</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {savedDrafts.map((sd) => (
              <button
                key={sd.id}
                type="button"
                onClick={() => restoreSavedDraft(sd.id)}
                className="px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] hover:bg-[#FFF4F0] text-[12.5px] text-[#18181B] cursor-pointer"
              >
                切回 {sd.id} · {sd.enterpriseName || '待选企业'}（{sd.items.length}项）
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Single Clean Header (Mode Toggle tucked neatly on the right — no redundant hint card!) */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className={compact ? 'text-[17px] font-semibold text-[#18181B]' : 'text-[22px] font-semibold text-[#18181B]'}>
            {activeDraft?.sourceConsultationId ? '由咨询转入隐患登记' : '隐患登记'}
          </h1>
        </div>

        <div className={`inline-flex rounded-lg border border-[#E5E5E3] bg-white p-0.5 ${compact ? 'text-[12px]' : 'text-[13.5px]'}`}>
          <button
            type="button"
            onClick={() => {
              setSubjectMode('enterprise_internal');
              if (activeDraft) setActiveDraft({ ...activeDraft, subjectMode: 'enterprise_internal' });
            }}
            className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
              subjectMode === 'enterprise_internal'
                ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            企业巡查
          </button>
          <button
            type="button"
            onClick={() => {
              setSubjectMode('regulatory_inspection');
              if (activeDraft) setActiveDraft({ ...activeDraft, subjectMode: 'regulatory_inspection' });
            }}
            className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
              subjectMode === 'regulatory_inspection'
                ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            监管检查
          </button>
        </div>
      </div>

      {/* Entry Point Chooser when no draft is active */}
      {!activeDraft ? (
        <div className={compact ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-3 gap-4'}>
          {(
            [
              {
                mode: 'confirmed' as IntakeEntryMode,
                title: '已查明隐患',
                desc: '按已有检查结论直接登记依据与确认人，无须重复识别。',
                icon: CheckCircle2,
              },
              {
                mode: 'suspected' as IntakeEntryMode,
                title: '疑似问题',
                desc: '先记录现场事实与照片，进入待核查，不默认判为一般隐患。',
                icon: HelpCircle,
              },
              {
                mode: 'assisted' as IntakeEntryMode,
                title: '拍照辅助排查',
                desc: '上传照片或用示例图拆项，逐条确认、修改或排除。',
                icon: Sparkles,
              },
            ]
          ).map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.mode}
                type="button"
                onClick={() => startDirectDraft(card.mode)}
                className={`text-left bg-white border border-[#E5E5E3] hover:border-[#DF5A2B] rounded-2xl transition-colors cursor-pointer ${
                  compact ? 'p-4 flex items-start gap-3' : 'p-5 space-y-2.5'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-[#FFF4F0] text-[#DF5A2B] flex items-center justify-center shrink-0">
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className={compact ? 'text-[15px] font-semibold text-[#18181B]' : 'text-[16px] font-semibold text-[#18181B]'}>
                    {card.title}
                  </div>
                  <p className={`text-[#71717A] leading-relaxed ${compact ? 'text-[12.5px]' : 'text-[14px]'}`}>
                    {card.desc}
                  </p>
                  <div className={`font-medium text-[#DF5A2B] ${compact ? 'text-[12.5px] pt-0.5' : 'text-[14px] pt-1'}`}>
                    去登记 →
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        /* Active Draft Form (Streamlined: Essentials upfront, Pre-filled management fields folded!) */
        <div className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden divide-y divide-[#E5E5E3]">
          {/* Concise Draft Header */}
          <div className={`${compact ? 'px-4 py-3' : 'px-6 py-3.5'} bg-[#FFF4F0]/50 flex items-center justify-between gap-2 flex-wrap`}>
            <div className={`flex items-center gap-2 flex-wrap ${compact ? 'text-[12.5px]' : 'text-[14px]'}`}>
              <span className="font-semibold text-[#DF5A2B]">草稿</span>
              {activeDraft.sourceConsultationId ? (
                <span className="text-[#71717A]">
                  来源咨询 <span className="font-mono text-[#18181B]">{activeDraft.sourceConsultationId}</span>
                </span>
              ) : (
                <span className="text-[#71717A]">未提交（暂不计入台账）</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  jumpFromDraftToQuery(activeDraft.items[0]?.title || '安全出口前堆放纸箱涉及哪些规定？')
                }
                className={`px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer ${
                  compact ? 'h-8.5 text-[12.5px]' : 'h-9 text-[13.5px]'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-[#DF5A2B]" />
                查法规（保留草稿）
              </button>
              <button
                type="button"
                onClick={discardActiveDraft}
                className={`px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#FEF2F2] text-[#71717A] hover:text-[#B91C1C] cursor-pointer ${
                  compact ? 'h-8.5 text-[12.5px]' : 'h-9 text-[13.5px]'
                }`}
              >
                放弃
              </button>
            </div>
          </div>

          {/* Essential Case Target (P0-04 + P1-07 FIX: Explicit Enterprise Required + Separated Specialty + Optional Spatial Zone!) */}
          <div className={compact ? 'p-4 space-y-3' : 'p-6 space-y-3.5'}>
            <div className={`${compact ? 'grid-cols-1 text-[13.5px]' : 'grid-cols-2 text-[14.5px]'} grid gap-3.5`}>
              <label className="space-y-1.5">
                <span className={`block ${compact ? 'text-[12.5px]' : 'text-[13.5px]'} ${!activeDraft.enterpriseId ? 'text-[#B91C1C] font-medium' : 'text-[#71717A]'}`}>
                  检查对象（必填）
                </span>
                <select
                  value={activeDraft.enterpriseId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      setActiveDraft({
                        ...activeDraft,
                        enterpriseId: '',
                        enterpriseName: '',
                        zoneId: undefined,
                      });
                      return;
                    }
                    const ent = FICTIONAL_ENTERPRISES.find((x) => x.id === val);
                    if (!ent) return;
                    setActiveDraft({
                      ...activeDraft,
                      enterpriseId: ent.id,
                      enterpriseName: ent.name,
                      industry: ent.industry,
                      locationNote: ent.address,
                      responsibleContact: ent.contact,
                      zoneId: undefined,
                    });
                  }}
                  className={`w-full px-3 rounded-lg border bg-white text-[#18181B] ${
                    !activeDraft.enterpriseId ? 'border-[#DF5A2B] ring-1 ring-[#DF5A2B]/30' : 'border-[#E5E5E3]'
                  } ${compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'}`}
                >
                  <option value="">— 请明确选择检查企业（不自动归属示范企业）—</option>
                  {FICTIONAL_ENTERPRISES.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}（{e.industryLabel}）
                    </option>
                  ))}
                </select>
                {!activeDraft.enterpriseId && (
                  <span className="block text-[12px] text-[#B91C1C]">
                    当前场景未绑定唯一归档企业，请手动选择后再提交。
                  </span>
                )}
              </label>

              <label className="space-y-1.5">
                <span className={`text-[#71717A] block ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>检查区域 / 物理单元</span>
                <input
                  value={activeDraft.areaOrUnit}
                  onChange={(e) => setActiveDraft({ ...activeDraft, areaOrUnit: e.target.value })}
                  placeholder="例：2号车间（铝镁抛光区）"
                  className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'}`}
                />
              </label>
            </div>

            {/* P0-04 + P1-07: Separate Specialty Name + Optional Enterprise Map Spatial Zone Selector */}
            <div className={`${compact ? 'grid-cols-1 text-[13px]' : 'grid-cols-2 text-[14px]'} grid gap-3.5`}>
              <label className="space-y-1">
                <span className="text-[#71717A] block text-[12.5px]">涉及专业分类（与物理区域分开记录）</span>
                <input
                  value={activeDraft.specialtyName || ''}
                  onChange={(e) => setActiveDraft({ ...activeDraft, specialtyName: e.target.value || undefined })}
                  placeholder="例：粉尘涉爆 / 工艺安全 / 电气防爆（选填）"
                  className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9 text-[13px]' : 'h-9.5 text-[13.5px]'}`}
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#71717A] block text-[12.5px] inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#DF5A2B]" />
                  企业地图空间分区（提交后实时上屏对账）
                </span>
                <select
                  disabled={!activeMapProfile}
                  value={activeDraft.zoneId || ''}
                  onChange={(e) =>
                    setActiveDraft({
                      ...activeDraft,
                      zoneId: e.target.value || undefined,
                    })
                  }
                  className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] disabled:bg-[#FAFAFA] disabled:text-[#A1A1AA] ${compact ? 'h-9 text-[13px]' : 'h-9.5 text-[13.5px]'}`}
                >
                  <option value="">
                    {activeMapProfile
                      ? '未指定分区（提交后列于地图「未定位分项」）'
                      : '该企业暂未配置平面分区（提交后计入台账）'}
                  </option>
                  {activeMapProfile?.spatialZones
                    .filter((z) => !z.isUncovered)
                    .map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            <details className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2">
              <summary className={`cursor-pointer text-[#71717A] ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                登记人：{activeDraft.inspectorName || '未填'} · 现场责任人：{activeDraft.responsibleContact || '未填'}
                <span className="text-[#DF5A2B] ml-2">修改</span>
              </summary>
              <div className={`mt-2.5 pt-2.5 border-t border-[#E5E5E3] grid gap-3 ${compact ? 'grid-cols-1 text-[13px]' : 'grid-cols-2 text-[14px]'}`}>
                <label className="space-y-1">
                  <span className="text-[#71717A] block text-[12.5px]">登记人 / 检查人</span>
                  <input
                    value={activeDraft.inspectorName}
                    onChange={(e) => setActiveDraft({ ...activeDraft, inspectorName: e.target.value })}
                    className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9' : 'h-10'}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#71717A] block text-[12.5px]">现场责任人</span>
                  <input
                    value={activeDraft.responsibleContact}
                    onChange={(e) => setActiveDraft({ ...activeDraft, responsibleContact: e.target.value })}
                    className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9' : 'h-10'}`}
                  />
                </label>
              </div>
            </details>
          </div>

          {/* Evidence Pool (Thumbnail + Short Title only) */}
          <div className={`${compact ? 'p-4' : 'p-6'} bg-[#FAFAFA] space-y-3`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={compact ? 'text-[13.5px] font-semibold text-[#18181B]' : 'text-[15px] font-semibold text-[#18181B]'}>
                现场照片与证据（{activeDraft.evidencePool.length}）
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAttachCustomPhoto}
                />
                {activeDraft.entryMode === 'assisted' && (
                  <button
                    type="button"
                    onClick={attachBuiltInSamplePhotoToDraft}
                    className={`px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium cursor-pointer ${
                      compact ? 'h-8.5 text-[12.5px]' : 'h-9 text-[13.5px]'
                    }`}
                  >
                    载入示例照片
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className={`px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    compact ? 'h-8.5 text-[12.5px]' : 'h-9 text-[13.5px]'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  上传照片
                </button>
              </div>
            </div>

            {activeDraft.evidencePool.length > 0 && (
              <div className={compact ? 'space-y-2' : 'flex items-center gap-3 overflow-x-auto no-scrollbar'}>
                {activeDraft.evidencePool.map((ev) => (
                  <div
                    key={ev.id}
                    className={
                      compact
                        ? 'rounded-xl border border-[#E5E5E3] bg-white overflow-hidden flex items-center gap-2.5 p-2'
                        : 'shrink-0 w-48 rounded-xl border border-[#E5E5E3] bg-white overflow-hidden'
                    }
                  >
                    {ev.url && (
                      <img
                        src={ev.url}
                        alt={ev.label}
                        className={
                          compact
                            ? 'w-14 h-14 rounded-lg object-cover bg-[#18181B] shrink-0'
                            : 'w-full h-24 object-cover bg-[#18181B]'
                        }
                      />
                    )}
                    <div className={compact ? 'min-w-0 text-[12.5px] font-medium text-[#18181B] truncate' : 'px-2.5 py-2 text-[13px] font-medium text-[#18181B] truncate'}>
                      {ev.label}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Independent Findings / Items List */}
          <div className={`${compact ? 'p-4' : 'p-6'} space-y-4`}>
            {/* P0-03 Patch History & Undo Strip (Undo never wipes manual edits!) */}
            {activeDraft.patchHistory && activeDraft.patchHistory.length > 0 && (
              <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] p-3 space-y-2">
                <div className="text-[12.5px] font-semibold text-[#18181B]">
                  本单结构化补充记录（可按次撤销，且保留您手工编辑的内容）
                </div>
                <div className="space-y-1.5">
                  {activeDraft.patchHistory.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 flex-wrap rounded-lg bg-white border border-[#E5E5E3] px-3 py-2 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] font-medium mr-1.5">
                          {p.sourceLabel}
                        </span>
                        <span className="text-[#18181B]">{p.diffSummary}</span>
                        <span className="text-[#A1A1AA] ml-2 tabular-nums">{p.createdAt}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => undoDraftPatch(p.id)}
                        className="shrink-0 px-2.5 py-1 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#FEF2F2] hover:text-[#B91C1C] text-[#52525B] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        撤销本次回填
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <div className={compact ? 'text-[14px] font-semibold text-[#18181B]' : 'text-[15.5px] font-semibold text-[#18181B]'}>
                检查发现（共 {activeDraft.items.length} 项）
              </div>
              <button
                type="button"
                onClick={addBlankDraftItem}
                className={`px-3.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer ${
                  compact ? 'h-8.5 text-[12.5px]' : 'h-9 text-[14px]'
                }`}
              >
                <Plus className="w-4 h-4 text-[#DF5A2B]" />
                新增一项
              </button>
            </div>

            {activeDraft.items.map((item, idx) => (
              <div
                key={item.tempId}
                className={`rounded-xl border space-y-3 ${
                  compact ? 'p-3.5 text-[13.5px]' : 'p-5 text-[14.5px]'
                } ${
                  item.adopted ? 'border-[#E5E5E3] bg-white' : 'border-dashed border-[#D4D4D2] bg-[#FAFAFA] opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                    <span className={`font-mono font-semibold text-[#18181B] ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                      #{idx + 1}
                    </span>
                    {item.patchSourceLabel && (
                      <span className="px-2 py-0.5 rounded bg-[#FFF4F0] border border-[#F5D0C5] text-[#DF5A2B] text-[11.5px] font-medium">
                        来源：{item.patchSourceLabel}
                        {item.manuallyEditedAfterPatch ? ' · 已手工修改' : ''}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => updateDraftItem(item.tempId, { adopted: !item.adopted })}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${compact ? 'text-[12px]' : 'text-[13px]'} ${
                        item.adopted
                          ? 'bg-[#ECFDF5] text-[#16A34A]'
                          : 'bg-[#F3F3F1] text-[#71717A]'
                      }`}
                    >
                      {item.adopted ? '计入本单' : '不计入（排除/重复）'}
                    </button>

                    {item.adopted && (
                      <select
                        value={item.initialVerificationStatus}
                        onChange={(e) => {
                          const nextVer = e.target.value as 'pending_verification' | 'confirmed';
                          updateDraftItem(item.tempId, {
                            initialVerificationStatus: nextVer,
                            proposedSeverity: nextVer === 'confirmed' ? 'general' : 'undetermined',
                          });
                        }}
                        className={`px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] ${compact ? 'h-8 text-[12px]' : 'h-9 text-[13.5px]'}`}
                      >
                        <option value="pending_verification">待核查</option>
                        <option value="confirmed">确认成立</option>
                      </select>
                    )}

                    {item.adopted && item.initialVerificationStatus === 'confirmed' && (
                      <select
                        value={item.proposedSeverity}
                        onChange={(e) =>
                          updateDraftItem(item.tempId, {
                            proposedSeverity: e.target.value as DraftItem['proposedSeverity'],
                          })
                        }
                        className={`px-2.5 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium ${compact ? 'h-8 text-[12px]' : 'h-9 text-[13.5px]'}`}
                      >
                        <option value="general">一般隐患</option>
                        <option value="major">重大事故隐患</option>
                      </select>
                    )}
                  </div>

                  {activeDraft.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveDraft({
                          ...activeDraft,
                          items: activeDraft.items.filter((x) => x.tempId !== item.tempId),
                        })
                      }
                      className="shrink-0 text-[#A1A1AA] hover:text-[#B91C1C] p-1 cursor-pointer"
                      aria-label="删除草稿分项"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Essential: Title & Fact Description */}
                <input
                  value={item.title}
                  onChange={(e) => updateDraftItem(item.tempId, { title: e.target.value })}
                  placeholder="填写具体发现（例：东侧安全出口前方堆放纸箱占用通道）"
                  className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white font-medium text-[#18181B] ${compact ? 'h-9.5 text-[14px]' : 'h-10 text-[15px]'}`}
                />
                <textarea
                  rows={2}
                  value={item.description}
                  onChange={(e) => updateDraftItem(item.tempId, { description: e.target.value })}
                  placeholder="填写现场事实、具体位置或待补核条件..."
                  className={`w-full p-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] leading-relaxed ${compact ? 'text-[13px]' : 'text-[14px]'}`}
                />

                {/* Concise Unconfirmed Hint (Only if present) */}
                {item.inferredHints.length > 0 && (
                  <div className={`rounded-lg bg-[#FFF4F0] border border-[#F5D0C5] px-3 py-2 text-[#DF5A2B] ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                    {item.inferredHints.join('；')}
                  </div>
                )}

                {/* Exclude Reason OR Link Existing Item when not adopted */}
                {!item.adopted && (
                  <div className={compact ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2.5'}>
                    <input
                      value={item.excludedReason || ''}
                      onChange={(e) => updateDraftItem(item.tempId, { excludedReason: e.target.value })}
                      placeholder="填写排除理由（如：现场复看未遮挡）"
                      className={`px-3 rounded-lg border border-[#E5E5E3] bg-white ${compact ? 'h-9 text-[13px]' : 'h-10 text-[14px]'}`}
                    />
                    <select
                      value={item.linkedExistingItemId || ''}
                      onChange={(e) =>
                        updateDraftItem(item.tempId, { linkedExistingItemId: e.target.value || undefined })
                      }
                      className={`px-2.5 rounded-lg border border-[#E5E5E3] bg-white ${compact ? 'h-9 text-[13px]' : 'h-10 text-[14px]'}`}
                    >
                      <option value="">或关联已有记录（归并重复）</option>
                      {allExistingItems.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.id} · {ex.title.slice(0, 18)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Essential Basis + Folded Secondary Management Fields (Consistent on BOTH PC & Mobile!) */}
                {item.adopted && (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <span className={`text-[#71717A] block ${compact ? 'text-[12px]' : 'text-[13px]'}`}>法规依据</span>
                      {item.lawRef ? (
                        <div className={`px-3 py-2 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[#18181B] leading-snug ${compact ? 'text-[12.5px]' : 'text-[14px]'}`}>
                          <BookOpen className="w-3.5 h-3.5 inline mr-1.5 text-[#DF5A2B]" />
                          {item.lawRef.title}
                        </div>
                      ) : (
                        <input
                          value={item.manualBasisText}
                          onChange={(e) => updateDraftItem(item.tempId, { manualBasisText: e.target.value })}
                          placeholder="输入法规条款或制度依据（留空则待核）"
                          className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white ${compact ? 'h-9 text-[13px]' : 'h-10 text-[14px]'}`}
                        />
                      )}
                    </div>

                    <details className="rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2">
                      <summary className={`cursor-pointer text-[#71717A] ${compact ? 'text-[12px]' : 'text-[13px]'}`}>
                        更多信息（责任人：{item.ownerName || '未填'} · 期限：{item.dueDate} ·{' '}
                        {item.recheckMode === 'record_audit' ? '凭证复核' : '照片复核'}）
                      </summary>
                      <div className={`mt-2.5 pt-2.5 border-t border-[#E5E5E3] space-y-2.5 ${compact ? 'text-[13px]' : 'text-[14px]'}`}>
                        <div className={compact ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-2 gap-3'}>
                          <label className="space-y-1 block">
                            <span className="text-[12px] text-[#71717A] block">整改责任人</span>
                            <input
                              value={item.ownerName}
                              onChange={(e) => updateDraftItem(item.tempId, { ownerName: e.target.value })}
                              className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white ${compact ? 'h-9' : 'h-10'}`}
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[12px] text-[#71717A] block">整改 / 核查期限</span>
                            <input
                              type="date"
                              value={item.dueDate}
                              onChange={(e) => updateDraftItem(item.tempId, { dueDate: e.target.value })}
                              className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white tabular-nums ${compact ? 'h-9' : 'h-10'}`}
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[12px] text-[#71717A] block">复核方式</span>
                            <select
                              value={item.recheckMode}
                              onChange={(e) =>
                                updateDraftItem(item.tempId, {
                                  recheckMode: e.target.value as 'photo_field' | 'record_audit',
                                })
                              }
                              className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white ${compact ? 'h-9' : 'h-10'}`}
                            >
                              <option value="photo_field">现场照片证据复核</option>
                              <option value="record_audit">原始记录 / 凭证 / 治理材料复核</option>
                            </select>
                          </label>

                          {item.initialVerificationStatus === 'confirmed' && (
                            <>
                              <label className="space-y-1 block">
                                <span className="text-[12px] text-[#71717A] block">确认人</span>
                                <input
                                  value={item.confirmerName}
                                  onChange={(e) => updateDraftItem(item.tempId, { confirmerName: e.target.value })}
                                  placeholder="填写确认人姓名"
                                  className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white ${compact ? 'h-9' : 'h-10'}`}
                                />
                              </label>
                              <label className="space-y-1 block">
                                <span className="text-[12px] text-[#71717A] block">发现来源</span>
                                <input
                                  value={item.findingSource}
                                  onChange={(e) => updateDraftItem(item.tempId, { findingSource: e.target.value })}
                                  className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white ${compact ? 'h-9' : 'h-10'}`}
                                />
                              </label>
                            </>
                          )}
                        </div>

                        {item.evidenceLinks.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-[#E5E5E3]">
                            {item.evidenceLinks.map((lnk, li) => {
                              const evObj = activeDraft.evidencePool.find((e) => e.id === lnk.evidenceId);
                              return (
                                <div key={li} className="text-[12.5px] text-[#71717A] leading-relaxed">
                                  证据说明（{evObj?.label || '现场照片'}）：<span className="text-[#18181B]">{lnk.provesWhat}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </details>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Clean Submit Footer */}
          <div className={`${compact ? 'p-4' : 'p-6'} bg-[#FAFAFA] space-y-3`}>
            <label className={`flex items-center justify-between gap-3 cursor-pointer ${compact ? 'text-[13.5px]' : 'text-[14.5px]'}`}>
              <span className="font-medium text-[#18181B]">
                {activeDraft.subjectMode === 'enterprise_internal'
                  ? '同步生成《内部隐患整改通知单》'
                  : '同步生成《现场隐患整改告知书》'}
              </span>
              <input
                type="checkbox"
                checked={activeDraft.generateNotice}
                onChange={(e) => setActiveDraft({ ...activeDraft, generateNotice: e.target.checked })}
                className="w-4.5 h-4.5 accent-[#DF5A2B]"
              />
            </label>

            {/* P1-06 FIX: Inline submission readiness check */}
            {submissionCheck && !submissionCheck.ok && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-[13px] text-[#B91C1C] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submissionCheck.error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={submitActiveDraft}
              className={`w-full rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer ${
                compact ? 'h-11 text-[14.5px]' : 'h-12 text-[15.5px]'
              }`}
            >
              <FilePlus2 className="w-4.5 h-4.5" />
              {offlineMode
                ? '离线暂存至本地队列'
                : `提交检查单（共 ${activeDraft.items.length} 项）`}
            </button>

            <p className={`text-center text-[#A1A1AA] ${compact ? 'text-[12px]' : 'text-[13px]'}`}>
              如涉及现场紧急险情，请先立即处置并按规定履行报告义务。
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
