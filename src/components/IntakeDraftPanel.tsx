import React, { useRef } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FilePlus2,
  HelpCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { FICTIONAL_ENTERPRISES, INDUSTRIES } from '../data/mockData';
import { DraftItem, EvidenceRef, IntakeEntryMode } from '../types';

interface Props {
  compact?: boolean;
}

export const IntakeDraftPanel: React.FC<Props> = ({ compact = false }) => {
  const {
    subjectMode,
    setSubjectMode,
    offlineMode,
    activeDraft,
    setActiveDraft,
    startDirectDraft,
    submitActiveDraft,
    discardActiveDraft,
    jumpFromDraftToQuery,
    cases,
    showToast,
  } = useApp();

  const fileRef = useRef<HTMLInputElement | null>(null);

  const allExistingItems = cases.flatMap((c) => c.items);

  const updateDraftItem = (tempId: string, patch: Partial<DraftItem>) => {
    setActiveDraft((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it)),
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
      label: `上传照片：${file.name}`,
      url,
      capturedAt: '刚刚上传',
      isDemoSample: false,
      isCustomUpload: true,
      sourceNote: '已上传现场照片，请人工补充画面事实与证明说明',
    };
    setActiveDraft({
      ...activeDraft,
      evidencePool: [...activeDraft.evidencePool, ev],
    });
    showToast('照片已添加到本单证据列表');
    e.target.value = '';
  };

  const attachBuiltInSamplePhotoToDraft = () => {
    if (!activeDraft) return;
    const ev: EvidenceRef = {
      id: `ev-sample-wide-${Date.now()}`,
      type: 'photo',
      label: '2号车间东侧安全出口全景图（示例照片）',
      url: '/images/workshop-before.jpg',
      capturedAt: '刚刚',
      isDemoSample: true,
      sourceNote: '示例现场全景照片，可由多条分项共同引用',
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
      inferredHints: ['系统辅助提示（未确认）：涉及《安全生产法》第四十二条第二款，不可套用工贸第11条粉尘条款。'],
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
      description: '全景图可见灭火器旁有货物，但仅凭全景无法断定压力不足，需补拍压力表近景。',
      entryMode: 'assisted',
      adopted: true,
      initialVerificationStatus: 'pending_verification',
      proposedSeverity: 'undetermined',
      verifiedFacts: ['全景照片右侧墙面可见红色灭火器，周边有货箱靠近。'],
      inferredHints: ['系统辅助提示（未确认）：不可仅凭全景断定压力不足。'],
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
    showToast('已载入 2 条示例候选线索，可逐项采纳、修改或排除');
  };

  return (
    <div className={compact ? 'px-3.5 py-3.5 pb-24 space-y-3.5' : 'max-w-[1280px] mx-auto px-7 py-6 space-y-5'}>
      {/* Business Subject Mode Banner */}
      <div className={`bg-white border border-[#E5E5E3] rounded-2xl ${compact ? 'p-3.5 space-y-2' : 'p-6 space-y-3.5'}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            {!compact && (
              <div className="inline-flex items-center gap-1.5 font-medium text-[#18181B] bg-[#F3F3F1] px-2.5 py-0.5 rounded text-[13px]">
                隐患登记与核查
              </div>
            )}
            <h1 className={compact ? 'text-[17px] font-semibold text-[#18181B]' : 'text-[22px] font-semibold text-[#18181B] mt-1.5'}>
              登记现场检查发现
            </h1>
          </div>

          <div className={`inline-flex rounded-lg border border-[#E5E5E3] bg-[#F7F7F5] p-0.5 ${compact ? 'text-[12px]' : 'text-[13.5px]'}`}>
            <button
              type="button"
              onClick={() => {
                setSubjectMode('enterprise_internal');
                if (activeDraft) setActiveDraft({ ...activeDraft, subjectMode: 'enterprise_internal' });
              }}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                subjectMode === 'enterprise_internal'
                  ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                  : 'text-[#71717A]'
              }`}
            >
              {compact ? '企业巡查' : '企业内部巡查'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSubjectMode('regulatory_inspection');
                if (activeDraft) setActiveDraft({ ...activeDraft, subjectMode: 'regulatory_inspection' });
              }}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                subjectMode === 'regulatory_inspection'
                  ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                  : 'text-[#71717A]'
              }`}
            >
              {compact ? '监管检查' : '监管检查（演示）'}
            </button>
          </div>
        </div>

        {!compact && (
          <div className="text-[#71717A] bg-[#FAFAFA] border border-[#E5E5E3] rounded-xl px-3.5 py-2.5 text-[14px]">
            {subjectMode === 'enterprise_internal'
              ? '当前模式：企业内部安全巡查与复核，提交后流转至企业安环部门处理。'
              : '当前模式：监管检查场景（本地演示，不向外部系统发送通知）。'}
          </div>
        )}
      </div>

      {/* Entry Point Chooser when no draft is active */}
      {!activeDraft ? (
        <div className={compact ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-3 gap-4'}>
          {(
            [
              {
                mode: 'confirmed' as IntakeEntryMode,
                title: '1. 已查明隐患（直接登记）',
                desc: compact
                  ? '按已有结论直接登记依据与确认人，无须重复识别。'
                  : '按已有检查结论直接登记，填写依据、确认人与来源，无须重新走辅助识别。',
                icon: CheckCircle2,
              },
              {
                mode: 'suspected' as IntakeEntryMode,
                title: '2. 疑似问题（先记事实待核）',
                desc: compact
                  ? '先记现场事实与照片，进入待核查，不默认判为一般隐患。'
                  : '记录现场事实与材料，暂时不能确定的进入“待核查”，绝不默认判为一般隐患。',
                icon: HelpCircle,
              },
              {
                mode: 'assisted' as IntakeEntryMode,
                title: '3. 辅助排查（逐项筛选）',
                desc: compact
                  ? '使用示例图或上传照片拆项，逐条采纳、修改或排除。'
                  : '使用内置标注样例或上传图片手动拆项，支持逐项采纳、修改、排除、补充或关联已有事项。',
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
                  compact ? 'p-3.5 flex items-start gap-3' : 'p-5 space-y-2.5'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-[#FFF4F0] text-[#DF5A2B] flex items-center justify-center shrink-0">
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className={compact ? 'text-[14.5px] font-semibold text-[#18181B]' : 'text-[16px] font-semibold text-[#18181B]'}>{card.title}</div>
                  <p className={`text-[#71717A] leading-relaxed ${compact ? 'text-[12.5px]' : 'text-[14px]'}`}>{card.desc}</p>
                  <div className={`font-medium text-[#DF5A2B] ${compact ? 'text-[12.5px] pt-0.5' : 'text-[14px] pt-1'}`}>开始创建草稿 →</div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        /* Active Draft Form */
        <div className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden divide-y divide-[#E5E5E3]">
          {/* Draft Status Header */}
          <div className={`${compact ? 'px-4 py-3' : 'px-6 py-4'} bg-[#FFF4F0]/60 flex items-center justify-between gap-2.5 flex-wrap`}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`font-mono font-semibold text-[#DF5A2B] ${compact ? 'text-[13px]' : 'text-[14.5px]'}`}>{activeDraft.id}</span>
              <span className={`px-2.5 py-0.5 rounded bg-white border border-[#E5E5E3] text-[#18181B] ${compact ? 'text-[12px]' : 'text-[13px]'}`}>
                {activeDraft.entryMode === 'confirmed'
                  ? '起点：已查明隐患直接登记'
                  : activeDraft.entryMode === 'suspected'
                    ? '起点：疑似问题登记待核'
                    : '起点：辅助排查逐项筛选'}
              </span>
              {activeDraft.sourceConsultationId && (
                <span className={`px-2.5 py-0.5 rounded bg-[#ECFDF5] text-[#16A34A] font-mono ${compact ? 'text-[12px]' : 'text-[13px]'}`}>
                  来源咨询 {activeDraft.sourceConsultationId}
                </span>
              )}
              <span className={compact ? 'text-[12.5px] text-[#71717A]' : 'text-[13.5px] text-[#71717A]'}>草稿 · 未提交</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  jumpFromDraftToQuery(activeDraft.items[0]?.title || '安全出口前堆放纸箱涉及哪些规定？')
                }
                className={`px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer ${
                  compact ? 'h-9 text-[13px]' : 'h-9 text-[13.5px]'
                }`}
              >
                <Search className="w-4 h-4 text-[#DF5A2B]" />
                查法规（保留草稿）
              </button>
              <button
                type="button"
                onClick={discardActiveDraft}
                className={`px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#FEF2F2] text-[#71717A] hover:text-[#B91C1C] cursor-pointer ${
                  compact ? 'h-9 text-[13px]' : 'h-9 text-[13.5px]'
                }`}
              >
                放弃草稿
              </button>
            </div>
          </div>

          {/* Case Metadata */}
          <div className={`${compact ? 'p-4 grid-cols-1 text-[13.5px]' : 'p-6 grid-cols-1 sm:grid-cols-2 text-[14.5px]'} grid gap-3.5`}>
            <label className="space-y-1.5">
              <span className={`text-[#71717A] block ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>检查对象</span>
              <select
                value={activeDraft.enterpriseId}
                onChange={(e) => {
                  const ent = FICTIONAL_ENTERPRISES.find((x) => x.id === e.target.value);
                  if (!ent) return;
                  setActiveDraft({
                    ...activeDraft,
                    enterpriseId: ent.id,
                    enterpriseName: ent.name,
                    industry: ent.industry,
                    locationNote: ent.address,
                    responsibleContact: ent.contact,
                  });
                }}
                className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'}`}
              >
                {FICTIONAL_ENTERPRISES.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}（{e.industryLabel}）
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className={`text-[#71717A] block ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>检查区域 / 单元 / 核查窗口</span>
              <input
                value={activeDraft.areaOrUnit}
                onChange={(e) => setActiveDraft({ ...activeDraft, areaOrUnit: e.target.value })}
                className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'}`}
              />
            </label>

            <label className="space-y-1.5">
              <span className={`text-[#71717A] block ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>登记人 / 检查人</span>
              <input
                value={activeDraft.inspectorName}
                onChange={(e) => setActiveDraft({ ...activeDraft, inspectorName: e.target.value })}
                className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'}`}
              />
            </label>

            <label className="space-y-1.5">
              <span className={`text-[#71717A] block ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>现场责任人</span>
              <input
                value={activeDraft.responsibleContact}
                onChange={(e) => setActiveDraft({ ...activeDraft, responsibleContact: e.target.value })}
                className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] ${compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'}`}
              />
            </label>
          </div>

          {/* Evidence Pool Management */}
          <div className={`${compact ? 'p-4' : 'p-6'} bg-[#FAFAFA] space-y-3`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={compact ? 'text-[13.5px] font-semibold text-[#18181B]' : 'text-[15px] font-semibold text-[#18181B]'}>
                现场证据材料（{activeDraft.evidencePool.length} 份）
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
                    载入示例照片与候选线索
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
                  上传现场照片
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
                        : 'shrink-0 w-56 rounded-xl border border-[#E5E5E3] bg-white overflow-hidden'
                    }
                  >
                    {ev.url && (
                      <img
                        src={ev.url}
                        alt={ev.label}
                        className={
                          compact
                            ? 'w-16 h-16 rounded-lg object-cover bg-[#18181B] shrink-0'
                            : 'w-full h-28 object-cover bg-[#18181B]'
                        }
                      />
                    )}
                    <div className={compact ? 'min-w-0 text-[12px] space-y-0.5' : 'p-2.5 text-[13px]'}>
                      <div className="font-medium text-[#18181B] truncate">{ev.label}</div>
                      <div className="text-[#71717A] line-clamp-2">{ev.sourceNote}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Independent Findings / Items List */}
          <div className={`${compact ? 'p-4' : 'p-6'} space-y-4`}>
            <div className="flex items-center justify-between">
              <div className={compact ? 'text-[14px] font-semibold text-[#18181B]' : 'text-[15.5px] font-semibold text-[#18181B]'}>
                检查发现明细（共 {activeDraft.items.length} 项）
              </div>
              <button
                type="button"
                onClick={addBlankDraftItem}
                className={`px-3.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer ${
                  compact ? 'h-9 text-[13px]' : 'h-9 text-[14px]'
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
                    <span className={`font-mono font-semibold text-[#18181B] ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>分项 #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => updateDraftItem(item.tempId, { adopted: !item.adopted })}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${compact ? 'text-[12px]' : 'text-[13px]'} ${
                        item.adopted
                          ? 'bg-[#ECFDF5] text-[#16A34A]'
                          : 'bg-[#F3F3F1] text-[#71717A]'
                      }`}
                    >
                      {item.adopted ? '采纳入单' : '已排除 / 归并'}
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
                        <option value="pending_verification">待核查（暂不定级）</option>
                        <option value="confirmed">已查明成立</option>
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

                {/* Title & Description */}
                <input
                  value={item.title}
                  onChange={(e) => updateDraftItem(item.tempId, { title: e.target.value })}
                  placeholder="填写具体发现标题（例：东侧安全出口前方堆放纸箱占用疏散通道）"
                  className={`w-full px-3 rounded-lg border border-[#E5E5E3] bg-white font-medium text-[#18181B] ${compact ? 'h-9.5 text-[14px]' : 'h-10 text-[15px]'}`}
                />
                <textarea
                  rows={2}
                  value={item.description}
                  onChange={(e) => updateDraftItem(item.tempId, { description: e.target.value })}
                  placeholder="填写已核实的现场事实、位置与缺失待补条件..."
                  className={`w-full p-3 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] leading-relaxed ${compact ? 'text-[13px]' : 'text-[14px]'}`}
                />

                {/* Separated Inferred Hints (NEVER auto-promoted to verified facts!) */}
                {item.inferredHints.length > 0 && (
                  <div className={`rounded-lg bg-[#FFF4F0] border border-[#F5D0C5] px-3 py-2 text-[#DF5A2B] ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                    {item.inferredHints.join('；')}
                  </div>
                )}

                {/* Exclude Reason OR Link Existing Item when not adopted */}
                {!item.adopted && (
                  <div className={compact ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}>
                    <input
                      value={item.excludedReason || ''}
                      onChange={(e) => updateDraftItem(item.tempId, { excludedReason: e.target.value })}
                      placeholder="填写排除理由（如：现场复看非遮挡）"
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

                {/* Confirmed Direct-Entry Metadata + Basis + Governance Fields (Collapsible secondary fields on Mobile!) */}
                {item.adopted &&
                  (compact ? (
                    <div className="space-y-2.5 text-[13px]">
                      <div className="space-y-1">
                        <span className="text-[12px] text-[#71717A] block">依据条款 / 人工记录依据</span>
                        {item.lawRef ? (
                          <div className="px-3 py-2 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] text-[12.5px] text-[#18181B] leading-snug">
                            <BookOpen className="w-3.5 h-3.5 inline mr-1.5 text-[#DF5A2B]" />
                            {item.lawRef.title}
                          </div>
                        ) : (
                          <input
                            value={item.manualBasisText}
                            onChange={(e) => updateDraftItem(item.tempId, { manualBasisText: e.target.value })}
                            placeholder="输入法规条款或制度依据（留空则待核）"
                            className="w-full h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
                          />
                        )}
                      </div>

                      <details className="rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2">
                        <summary className="cursor-pointer text-[12.5px] font-medium text-[#71717A]">
                          更多登记项（责任人：{item.ownerName || '未填'} · 期限：{item.dueDate}）
                        </summary>
                        <div className="mt-2.5 pt-2.5 border-t border-[#E5E5E3] space-y-2.5">
                          <label className="space-y-1 block">
                            <span className="text-[12px] text-[#71717A] block">复核方式</span>
                            <select
                              value={item.recheckMode}
                              onChange={(e) =>
                                updateDraftItem(item.tempId, {
                                  recheckMode: e.target.value as 'photo_field' | 'record_audit',
                                })
                              }
                              className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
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
                                  className="w-full h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
                                />
                              </label>
                              <label className="space-y-1 block">
                                <span className="text-[12px] text-[#71717A] block">发现来源</span>
                                <input
                                  value={item.findingSource}
                                  onChange={(e) => updateDraftItem(item.tempId, { findingSource: e.target.value })}
                                  className="w-full h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
                                />
                              </label>
                            </>
                          )}

                          <label className="space-y-1 block">
                            <span className="text-[12px] text-[#71717A] block">整改责任人</span>
                            <input
                              value={item.ownerName}
                              onChange={(e) => updateDraftItem(item.tempId, { ownerName: e.target.value })}
                              className="w-full h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px]"
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[12px] text-[#71717A] block">整改 / 核查期限</span>
                            <input
                              type="date"
                              value={item.dueDate}
                              onChange={(e) => updateDraftItem(item.tempId, { dueDate: e.target.value })}
                              className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white tabular-nums text-[13px]"
                            />
                          </label>
                        </div>
                      </details>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[14px]">
                      <div className="space-y-1">
                        <span className="text-[13px] text-[#71717A] block">依据条款 / 人工记录依据</span>
                        {item.lawRef ? (
                          <div className="h-10 px-3 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2 text-[13.5px]">
                            <span className="truncate text-[#18181B]">
                              <BookOpen className="w-3.5 h-3.5 inline mr-1.5 text-[#DF5A2B]" />
                              {item.lawRef.code} · {item.lawRef.title}
                            </span>
                          </div>
                        ) : (
                          <input
                            value={item.manualBasisText}
                            onChange={(e) => updateDraftItem(item.tempId, { manualBasisText: e.target.value })}
                            placeholder="输入法规条款或制度依据（无依据时留空待核）"
                            className="w-full h-10 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[14px]"
                          />
                        )}
                      </div>

                      <label className="space-y-1">
                        <span className="text-[13px] text-[#71717A] block">复核方式</span>
                        <select
                          value={item.recheckMode}
                          onChange={(e) =>
                            updateDraftItem(item.tempId, {
                              recheckMode: e.target.value as 'photo_field' | 'record_audit',
                            })
                          }
                          className="w-full h-10 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[14px]"
                        >
                          <option value="photo_field">现场照片证据复核</option>
                          <option value="record_audit">原始记录 / 凭证 / 治理材料复核</option>
                        </select>
                      </label>

                      {item.initialVerificationStatus === 'confirmed' && (
                        <>
                          <label className="space-y-1">
                            <span className="text-[13px] text-[#71717A] block">确认人</span>
                            <input
                              value={item.confirmerName}
                              onChange={(e) => updateDraftItem(item.tempId, { confirmerName: e.target.value })}
                              placeholder="填写确认人姓名"
                              className="w-full h-10 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[14px]"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[13px] text-[#71717A] block">发现来源</span>
                            <input
                              value={item.findingSource}
                              onChange={(e) => updateDraftItem(item.tempId, { findingSource: e.target.value })}
                              className="w-full h-10 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[14px]"
                            />
                          </label>
                        </>
                      )}

                      <label className="space-y-1">
                        <span className="text-[13px] text-[#71717A] block">整改责任人</span>
                        <input
                          value={item.ownerName}
                          onChange={(e) => updateDraftItem(item.tempId, { ownerName: e.target.value })}
                          className="w-full h-10 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[14px]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[13px] text-[#71717A] block">整改 / 核查期限</span>
                        <input
                          type="date"
                          value={item.dueDate}
                          onChange={(e) => updateDraftItem(item.tempId, { dueDate: e.target.value })}
                          className="w-full h-10 px-2.5 rounded-lg border border-[#E5E5E3] bg-white tabular-nums text-[14px]"
                        />
                      </label>
                    </div>
                  ))}

                {/* Per-item evidence link explanation (Human-friendly label, NO raw internal ID!) */}
                {item.evidenceLinks.length > 0 && (
                  <div className="space-y-1.5">
                    {item.evidenceLinks.map((lnk, li) => {
                      const evObj = activeDraft.evidencePool.find((e) => e.id === lnk.evidenceId);
                      return (
                        <div key={li} className={`rounded-lg bg-[#F7F7F5] px-3 py-2 text-[#71717A] leading-relaxed ${compact ? 'text-[12px]' : 'text-[13.5px]'}`}>
                          关联证据：<span className="font-medium text-[#18181B]">{evObj?.label || '现场照片证据'}</span>
                          <div>证明说明：<span className="text-[#18181B]">{lnk.provesWhat}</span></div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Notice Toggle & Submit Footer */}
          <div className={`${compact ? 'p-4' : 'p-6'} bg-[#FAFAFA] space-y-3.5`}>
            <label className={`flex items-center justify-between gap-3 cursor-pointer ${compact ? 'text-[13.5px]' : 'text-[14.5px]'}`}>
              <div>
                <div className="font-medium text-[#18181B]">
                  {activeDraft.subjectMode === 'enterprise_internal'
                    ? '同步生成《内部隐患整改通知单》'
                    : '同步生成《现场隐患整改告知书》'}
                </div>
                <div className={compact ? 'text-[12px] text-[#71717A]' : 'text-[13px] text-[#71717A]'}>
                  可按需开关，关闭时不生成通知单
                </div>
              </div>
              <input
                type="checkbox"
                checked={activeDraft.generateNotice}
                onChange={(e) => setActiveDraft({ ...activeDraft, generateNotice: e.target.checked })}
                className="w-4.5 h-4.5 accent-[#DF5A2B]"
              />
            </label>

            <div className={`rounded-lg bg-white border border-[#E5E5E3] px-3.5 py-2.5 flex items-start gap-2 text-[#71717A] ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
              <AlertTriangle className="w-4 h-4 text-[#DF5A2B] shrink-0 mt-0.5" />
              <span>如涉及现场紧急险情，请先立即处置并按规定履行报告义务。</span>
            </div>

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
          </div>
        </div>
      )}
    </div>
  );
};
