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
      sourceNote: '自定义上传图片（未接入视觉识别，不自动套用样例结论，请人工填写各分项证明内容）',
    };
    setActiveDraft({
      ...activeDraft,
      evidencePool: [...activeDraft.evidencePool, ev],
    });
    showToast('已加入本单证据池（自定义图不自动生成假隐患，请人工填写分项）');
    e.target.value = '';
  };

  const attachBuiltInSamplePhotoToDraft = () => {
    if (!activeDraft) return;
    const ev: EvidenceRef = {
      id: `ev-sample-wide-${Date.now()}`,
      type: 'photo',
      label: '【内置样例 A】2号车间东侧安全出口全景图',
      url: '/images/workshop-before.jpg',
      capturedAt: '刚刚（内置样例）',
      isDemoSample: true,
      sourceNote: '内置演示样例图片，可用于测试“同一张照片被两项分项分别引用并说明证明范围”',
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
      findingSource: '内置样例辅助排查候选（待核实）',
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
      findingSource: '内置样例辅助排查候选（待补证）',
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
    showToast('已载入内置样例 A 的 2 条候选线索（默认待核实，可逐项采纳、修改、排除或关联已有事项）');
  };

  return (
    <div className={compact ? 'px-3.5 py-3.5 pb-24 space-y-3.5' : 'max-w-[1040px] mx-auto px-6 py-6 space-y-5'}>
      {/* Business Subject Mode Banner */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#18181B] bg-[#F3F3F1] px-2 py-0.5 rounded">
              独立业务 B · 隐患录入与核查
            </div>
            <h1 className={compact ? 'text-[16px] font-semibold text-[#18181B] mt-1' : 'text-[20px] font-semibold text-[#18181B] mt-1'}>
              登记真实检查发现 · 三种起点独立录入
            </h1>
          </div>

          <div className="inline-flex rounded-lg border border-[#E5E5E3] bg-[#F7F7F5] p-0.5 text-[11.5px]">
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
              企业内部巡查与复核（默认）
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
              监管检查场景（演示）
            </button>
          </div>
        </div>

        <div className="text-[12px] text-[#71717A] bg-[#FAFAFA] border border-[#E5E5E3] rounded-xl px-3 py-2">
          {subjectMode === 'enterprise_internal'
            ? '当前业务主体：企业内部安全巡查与专业复核。提交后流转至企业内部安环复核组，不会默认上报监管部门、不会自动生成正式行政执法文书。'
            : '当前业务主体：监管检查场景（演示模拟）。所有文书与上报流转仅在本地演示，不发送真实外部通知。'}
        </div>
      </div>

      {/* Entry Point Chooser when no draft is active */}
      {!activeDraft ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              {
                mode: 'confirmed' as IntakeEntryMode,
                title: '1. 已查明隐患（直接登记）',
                desc: '按已有检查结论直接登记，填写依据、确认人与来源，无须重新走辅助识别。',
                icon: CheckCircle2,
              },
              {
                mode: 'suspected' as IntakeEntryMode,
                title: '2. 疑似问题（先记事实待核）',
                desc: '记录现场事实与材料，暂时不能确定的进入“待核查”，绝不默认判为一般隐患。',
                icon: HelpCircle,
              },
              {
                mode: 'assisted' as IntakeEntryMode,
                title: '3. 辅助排查（逐项筛选）',
                desc: '使用内置标注样例或上传图片手动拆项，支持逐项采纳、修改、排除、补充或关联已有事项。',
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
                className="text-left bg-white border border-[#E5E5E3] hover:border-[#DF5A2B] rounded-2xl p-4 space-y-2 transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-[#FFF4F0] text-[#DF5A2B] flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="text-[14px] font-semibold text-[#18181B]">{card.title}</div>
                <p className="text-[12px] text-[#71717A] leading-relaxed">{card.desc}</p>
                <div className="text-[12px] font-medium text-[#DF5A2B] pt-1">开始创建草稿 →</div>
              </button>
            );
          })}
        </div>
      ) : (
        /* Active Draft Form */
        <div className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden divide-y divide-[#E5E5E3]">
          {/* Draft Status Header */}
          <div className="px-4 py-3 bg-[#FFF4F0]/60 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[12px] font-semibold text-[#DF5A2B]">{activeDraft.id}</span>
              <span className="px-2 py-0.5 rounded bg-white border border-[#E5E5E3] text-[11px] text-[#18181B]">
                {activeDraft.entryMode === 'confirmed'
                  ? '起点：已查明隐患直接登记'
                  : activeDraft.entryMode === 'suspected'
                    ? '起点：疑似问题登记待核'
                    : '起点：辅助排查逐项筛选'}
              </span>
              {activeDraft.sourceConsultationId && (
                <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#16A34A] font-mono text-[11px]">
                  来源咨询 {activeDraft.sourceConsultationId}
                </span>
              )}
              <span className="text-[11.5px] text-[#71717A]">草稿未提交，不影响任何统计</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  jumpFromDraftToQuery(activeDraft.items[0]?.title || '安全出口前堆放纸箱涉及哪些规定？')
                }
                className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-[#DF5A2B]" />
                查法规（保留草稿）
              </button>
              <button
                type="button"
                onClick={discardActiveDraft}
                className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#FEF2F2] text-[12px] text-[#71717A] hover:text-[#B91C1C] cursor-pointer"
              >
                放弃草稿
              </button>
            </div>
          </div>

          {/* Case Metadata */}
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
            <label className="space-y-1">
              <span className="text-[#71717A] text-[11.5px] block">检查对象（虚构演示企业）</span>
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
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B]"
              >
                {FICTIONAL_ENTERPRISES.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}（{e.industryLabel}）
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[#71717A] text-[11.5px] block">检查区域 / 单元 / 核查窗口</span>
              <input
                value={activeDraft.areaOrUnit}
                onChange={(e) => setActiveDraft({ ...activeDraft, areaOrUnit: e.target.value })}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[#71717A] text-[11.5px] block">登记人 / 检查人</span>
              <input
                value={activeDraft.inspectorName}
                onChange={(e) => setActiveDraft({ ...activeDraft, inspectorName: e.target.value })}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[#71717A] text-[11.5px] block">现场责任人</span>
              <input
                value={activeDraft.responsibleContact}
                onChange={(e) => setActiveDraft({ ...activeDraft, responsibleContact: e.target.value })}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B]"
              />
            </label>
          </div>

          {/* Evidence Pool Management */}
          <div className="p-4 bg-[#FAFAFA] space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[12.5px] font-semibold text-[#18181B]">
                本单共享证据池（共 {activeDraft.evidencePool.length} 份；多条分项可引用同一张照片并各自说明证明内容）
              </span>
              <div className="flex items-center gap-2">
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
                    className="h-8 px-2.5 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] text-[11.5px] font-medium cursor-pointer"
                  >
                    载入内置样例 A（拆出2条待核候选）
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  上传自定义照片（人工补充）
                </button>
              </div>
            </div>

            {activeDraft.evidencePool.length > 0 && (
              <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
                {activeDraft.evidencePool.map((ev) => (
                  <div
                    key={ev.id}
                    className="shrink-0 w-52 rounded-xl border border-[#E5E5E3] bg-white overflow-hidden"
                  >
                    {ev.url && (
                      <img src={ev.url} alt={ev.label} className="w-full h-24 object-cover bg-[#18181B]" />
                    )}
                    <div className="p-2 text-[11px]">
                      <div className="font-medium text-[#18181B] truncate">{ev.label}</div>
                      <div className="text-[#71717A] line-clamp-2 mt-0.5">{ev.sourceNote}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Independent Findings / Items List */}
          <div className="p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold text-[#18181B]">
                检查分项清单（每项将生成独立编号、独立状态与独立处置记录）
              </div>
              <button
                type="button"
                onClick={addBlankDraftItem}
                className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[12px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#DF5A2B]" />
                新增一项
              </button>
            </div>

            {activeDraft.items.map((item, idx) => (
              <div
                key={item.tempId}
                className={`rounded-xl border p-3.5 space-y-2.5 text-[12.5px] ${
                  item.adopted ? 'border-[#E5E5E3] bg-white' : 'border-dashed border-[#D4D4D2] bg-[#FAFAFA] opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11.5px] font-semibold text-[#18181B]">分项 #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => updateDraftItem(item.tempId, { adopted: !item.adopted })}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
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
                        className="h-7 px-2 rounded border border-[#E5E5E3] bg-[#FAFAFA] text-[11.5px]"
                      >
                        <option value="pending_verification">待核查（证据不足时不判级）</option>
                        <option value="confirmed">已查明确认成立（直接进治理台账）</option>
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
                        className="h-7 px-2 rounded border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] text-[11.5px] font-medium"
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
                      className="text-[#A1A1AA] hover:text-[#B91C1C] p-1 cursor-pointer"
                      aria-label="删除草稿分项"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Title & Description */}
                <input
                  value={item.title}
                  onChange={(e) => updateDraftItem(item.tempId, { title: e.target.value })}
                  placeholder="填写具体发现标题（例：东侧安全出口前方堆放纸箱占用疏散通道）"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white font-medium text-[#18181B]"
                />
                <textarea
                  rows={2}
                  value={item.description}
                  onChange={(e) => updateDraftItem(item.tempId, { description: e.target.value })}
                  placeholder="填写已核实的现场事实、位置与缺失待补条件..."
                  className="w-full p-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[12px] text-[#18181B]"
                />

                {/* Separated Inferred Hints (NEVER auto-promoted to verified facts!) */}
                {item.inferredHints.length > 0 && (
                  <div className="rounded-lg bg-[#FFF4F0] border border-[#F5D0C5] px-2.5 py-2 text-[11.5px] text-[#DF5A2B]">
                    {item.inferredHints.join('；')}
                  </div>
                )}

                {/* Exclude Reason OR Link Existing Item when not adopted */}
                {!item.adopted && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={item.excludedReason || ''}
                      onChange={(e) => updateDraftItem(item.tempId, { excludedReason: e.target.value })}
                      placeholder="填写排除理由（如：现场复看非遮挡）"
                      className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[12px]"
                    />
                    <select
                      value={item.linkedExistingItemId || ''}
                      onChange={(e) =>
                        updateDraftItem(item.tempId, { linkedExistingItemId: e.target.value || undefined })
                      }
                      className="h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white text-[12px]"
                    >
                      <option value="">或关联已有分项（标记重复，不重复计数）</option>
                      {allExistingItems.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.id} · {ex.title.slice(0, 18)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Confirmed Direct-Entry Metadata + Basis + Governance Fields */}
                {item.adopted && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                    <div className="space-y-1">
                      <span className="text-[11px] text-[#71717A] block">依据条款 / 人工记录依据</span>
                      {item.lawRef ? (
                        <div className="h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2 text-[11.5px]">
                          <span className="truncate text-[#18181B]">
                            <BookOpen className="w-3 h-3 inline mr-1 text-[#DF5A2B]" />
                            {item.lawRef.code} · {item.lawRef.title}
                          </span>
                        </div>
                      ) : (
                        <input
                          value={item.manualBasisText}
                          onChange={(e) => updateDraftItem(item.tempId, { manualBasisText: e.target.value })}
                          placeholder="输入法规条款或制度依据（无依据时留空待核）"
                          className="w-full h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                        />
                      )}
                    </div>

                    <label className="space-y-1">
                      <span className="text-[11px] text-[#71717A] block">
                        复核方式（产量/台账类不可仅凭照片核销）
                      </span>
                      <select
                        value={item.recheckMode}
                        onChange={(e) =>
                          updateDraftItem(item.tempId, {
                            recheckMode: e.target.value as 'photo_field' | 'record_audit',
                          })
                        }
                        className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white"
                      >
                        <option value="photo_field">现场照片证据复核</option>
                        <option value="record_audit">原始记录 / 凭证 / 治理材料复核</option>
                      </select>
                    </label>

                    {item.initialVerificationStatus === 'confirmed' && (
                      <>
                        <label className="space-y-1">
                          <span className="text-[11px] text-[#71717A] block">确认人</span>
                          <input
                            value={item.confirmerName}
                            onChange={(e) => updateDraftItem(item.tempId, { confirmerName: e.target.value })}
                            placeholder="填写确认人姓名"
                            className="w-full h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] text-[#71717A] block">发现来源</span>
                          <input
                            value={item.findingSource}
                            onChange={(e) => updateDraftItem(item.tempId, { findingSource: e.target.value })}
                            className="w-full h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                          />
                        </label>
                      </>
                    )}

                    <label className="space-y-1">
                      <span className="text-[11px] text-[#71717A] block">整改责任人</span>
                      <input
                        value={item.ownerName}
                        onChange={(e) => updateDraftItem(item.tempId, { ownerName: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-lg border border-[#E5E5E3] bg-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[#71717A] block">整改 / 核查期限</span>
                      <input
                        type="date"
                        value={item.dueDate}
                        onChange={(e) => updateDraftItem(item.tempId, { dueDate: e.target.value })}
                        className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white tabular-nums"
                      />
                    </label>
                  </div>
                )}

                {/* Per-item evidence link explanation */}
                {item.evidenceLinks.length > 0 && (
                  <div className="space-y-1">
                    {item.evidenceLinks.map((lnk, li) => (
                      <div key={li} className="rounded-lg bg-[#F7F7F5] px-2.5 py-1.5 text-[11.5px] text-[#71717A]">
                        引用证据 <span className="font-mono text-[#18181B]">{lnk.evidenceId}</span> — 本项证明说明：
                        <span className="text-[#18181B]">{lnk.provesWhat}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Notice Toggle & Submit Footer */}
          <div className="p-4 bg-[#FAFAFA] space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer text-[12.5px]">
              <div>
                <div className="font-medium text-[#18181B]">
                  {activeDraft.subjectMode === 'enterprise_internal'
                    ? '同时生成模拟《内部隐患整改通知单》'
                    : '同时生成模拟《监管检查整改告知书》（演示）'}
                </div>
                <div className="text-[11px] text-[#71717A]">
                  关闭时不会生成告知单，且详情页如实显示“未生成”
                </div>
              </div>
              <input
                type="checkbox"
                checked={activeDraft.generateNotice}
                onChange={(e) => setActiveDraft({ ...activeDraft, generateNotice: e.target.checked })}
                className="w-4 h-4 accent-[#DF5A2B]"
              />
            </label>

            <div className="rounded-lg bg-white border border-[#E5E5E3] px-3 py-2 flex items-start gap-2 text-[11.5px] text-[#71717A]">
              <AlertTriangle className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0 mt-0.5" />
              <span>现场紧急处置和既有法定报告义务不因等待系统复核而推迟。</span>
            </div>

            <button
              type="button"
              onClick={submitActiveDraft}
              className="w-full h-11 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              {offlineMode
                ? '模拟弱网：暂存至离线队列（保留原企业与全部分项）'
                : `正式提交检查单（共 ${activeDraft.items.length} 个独立分项）`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
