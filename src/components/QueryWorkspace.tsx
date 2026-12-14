import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Database,
  FileSearch,
  History,
  Loader2,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { FICTIONAL_ENTERPRISES, INDUSTRIES, SAMPLE_PHOTO_BOXES } from '../data/mockData';
import { CoalWindowInput, DustCriterionInput, QueryCategory } from '../types';

interface Props {
  compact?: boolean;
}

const KIND_TAG: Record<string, { label: string; cls: string }> = {
  legal_requirement: { label: '法规要求', cls: 'bg-[#F3F3F1] text-[#18181B] border border-[#E5E5E3]' },
  major_criterion: { label: '重大事故隐患判定条件', cls: 'bg-[#FEF2F2] text-[#B91C1C]' },
  illustrative_case: { label: '解释性案例', cls: 'bg-[#FFF4F0] text-[#DF5A2B]' },
  enterprise_policy: { label: '企业制度', cls: 'bg-[#F3F3F1] text-[#71717A]' },
  enterprise_fact: { label: '企业实际事实', cls: 'bg-[#ECFDF5] text-[#16A34A]' },
};

const ENTERPRISE_QUICK_PROMPTS = [
  {
    label: '煤矿月产 31.2 万吨是否构成重大隐患？',
    text: '某井工煤矿一个月产量 31.2 万吨，能确认构成重大事故隐患吗？',
    industry: 'coal' as const,
    enterpriseId: 'ent-qinghe-coal-demo',
    date: '2026-10-15',
    sampleId: 'sample_coal_window' as const,
  },
  {
    label: '金属抛光干式除尘是否构成重大隐患？',
    text: '金属抛光车间使用干式除尘器，能直接判定构成重大事故隐患吗？',
    industry: 'industrial' as const,
    enterpriseId: 'ent-huasheng-demo',
    date: '2026-10-15',
    sampleId: 'sample_dust_criterion' as const,
  },
];

export const QueryWorkspace: React.FC<Props> = ({ compact = false }) => {
  const {
    queryCategory,
    setQueryCategory,
    queryIndustry,
    setQueryIndustry,
    queryDate,
    setQueryDate,
    useEnterpriseArchive,
    setUseEnterpriseArchive,
    queryEnterpriseId,
    setQueryEnterpriseId,
    consultations,
    activeConsultationId,
    setActiveConsultationId,
    queryLoading,
    runQuery,
    togglePreCheckItem,
    cancelStaleQueryAndClearConclusion,
    returnToDraftAfterQuery,
    activeDraft,
    returnToActiveDraft,
    convertConsultationToDraft,
    openKnowledgeCitation,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [queryInput, setQueryInput] = useState('安全出口前堆放纸箱涉及哪些规定？');
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [showOptionalSections, setShowOptionalSections] = useState(false);
  const [showMobileContextDrawer, setShowMobileContextDrawer] = useState(false);

  // Dynamically hydrated form state synced ONLY to the active consultation's generated schema
  const [coalMineType, setCoalMineType] = useState<'underground' | 'opencast'>('underground');
  const [coalRatedCap, setCoalRatedCap] = useState<number>(300);
  const [coalAug, setCoalAug] = useState<string>('28');
  const [coalSep, setCoalSep] = useState<string>('31.2');
  const [coalOct, setCoalOct] = useState<string>('');
  const [coalCaliberVerified, setCoalCaliberVerified] = useState<boolean>(true);
  const [coalCapUnchanged, setCoalCapUnchanged] = useState<boolean>(true);
  const [coalRuleDate, setCoalRuleDate] = useState<string>('2026-10-15');

  const [dustForm, setDustForm] = useState<DustCriterionInput>({
    isExplosiveDustSite: 'yes',
    dustCollectorType: 'unknown',
    sharedAcrossIncompatibleDusts: 'unknown',
    dustCleaningRecordOk: 'unknown',
  });
  const [genericSupp, setGenericSupp] = useState('');

  const activeConsultation =
    consultations.find((c) => c.id === activeConsultationId) || null;

  // Sync dynamic form inputs whenever active consultation updates or switches
  useEffect(() => {
    if (!activeConsultation) return;
    if (activeConsultation.coalInput) {
      setCoalMineType(activeConsultation.coalInput.mineType);
      setCoalRatedCap(activeConsultation.coalInput.ratedAnnualCapacity);
      setCoalAug(
        activeConsultation.coalInput.augOutput !== null
          ? String(activeConsultation.coalInput.augOutput)
          : '',
      );
      setCoalSep(
        activeConsultation.coalInput.sepOutput !== null
          ? String(activeConsultation.coalInput.sepOutput)
          : '',
      );
      setCoalOct(
        activeConsultation.coalInput.octOutput !== null
          ? String(activeConsultation.coalInput.octOutput)
          : '',
      );
      setCoalCaliberVerified(activeConsultation.coalInput.caliberVerified);
      setCoalCapUnchanged(activeConsultation.coalInput.capacityUnchanged);
      setCoalRuleDate(activeConsultation.coalInput.queryDate);
    }
    if (activeConsultation.dustInput) {
      setDustForm(activeConsultation.dustInput);
    }
    if (activeConsultation.genericSupplementNote !== undefined) {
      setGenericSupp(activeConsultation.genericSupplementNote);
    }
  }, [activeConsultation?.id, activeConsultation?.coalInput, activeConsultation?.dustInput]);

  const parseNullableNum = (s: string): number | null => {
    const trimmed = s.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  const buildCoalInput = (
    overrideOct?: string,
    overrideDate?: string,
    overrideMineType?: 'underground' | 'opencast',
  ): CoalWindowInput => ({
    mineType: overrideMineType ?? coalMineType,
    queryDate: overrideDate ?? coalRuleDate,
    ratedAnnualCapacity: coalRatedCap,
    augOutput: parseNullableNum(coalAug),
    sepOutput: parseNullableNum(coalSep),
    octOutput: parseNullableNum(overrideOct !== undefined ? overrideOct : coalOct),
    caliberVerified: coalCaliberVerified,
    capacityUnchanged: coalCapUnchanged,
  });

  const handleCategoryChange = (cat: QueryCategory) => {
    setQueryCategory(cat);
    cancelStaleQueryAndClearConclusion();
    setSelectedCandidateIds([]);
    if (cat === 'law') {
      setQueryInput('安全出口前堆放纸箱涉及哪些规定？');
      setQueryIndustry('industrial');
      setQueryEnterpriseId(null);
    } else if (cat === 'method') {
      setQueryInput('去金属抛光企业检查，重点查什么，需查看哪些资料？');
      setQueryIndustry('industrial');
    } else if (cat === 'photo') {
      setQueryInput('照片里可能有哪些问题？哪些还不能确定？');
      setQueryIndustry('industrial');
      setQueryEnterpriseId('ent-huasheng-demo');
    } else if (cat === 'enterprise_fact') {
      setQueryInput('某井工煤矿一个月产量 31.2 万吨，能确认构成重大事故隐患吗？');
      setQueryIndustry('coal');
      setQueryEnterpriseId('ent-qinghe-coal-demo');
      setQueryDate('2026-10-15');
    }
  };

  const handleRunStandardQuery = async (opts?: {
    category?: QueryCategory;
    text?: string;
    sampleId?:
      | 'sample_exit_photo'
      | 'sample_coal_window'
      | 'sample_dust_criterion'
      | 'sample_dust_method'
      | 'sample_exit_law'
      | 'custom';
    customPhotoUrl?: string;
    coalInput?: CoalWindowInput;
    dustInput?: DustCriterionInput;
    genericSupplementNote?: string;
    existingConsultationId?: string;
    overrideIndustry?: typeof queryIndustry;
    overrideEnterpriseId?: string | null;
    overrideDate?: string;
  }) => {
    const cat = opts?.category ?? queryCategory;
    const txt = opts?.text ?? queryInput;
    setSelectedCandidateIds([]);
    await runQuery({
      category: cat,
      queryText: txt,
      sampleId: opts?.sampleId,
      customPhotoUrl: opts?.customPhotoUrl,
      coalInput: opts?.coalInput,
      dustInput: opts?.dustInput,
      genericSupplementNote: opts?.genericSupplementNote,
      existingConsultationId: opts?.existingConsultationId,
      overrideIndustry: opts?.overrideIndustry,
      overrideEnterpriseId: opts?.overrideEnterpriseId,
      overrideDate: opts?.overrideDate,
    });
  };

  const handleCustomPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    void handleRunStandardQuery({
      category: 'photo',
      text: '上传自定义现场图片进行看图咨询',
      sampleId: 'custom',
      customPhotoUrl: url,
    });
    e.target.value = '';
  };

  const toggleCandidateSelection = (candId: string) => {
    setSelectedCandidateIds((prev) =>
      prev.includes(candId) ? prev.filter((id) => id !== candId) : [...prev, candId],
    );
  };

  // Re-evaluate inside the dynamically generated coal form (updates same consultation in-place!)
  const reEvaluateCoalForm = (
    nextOct = coalOct,
    nextDate = coalRuleDate,
    nextMine = coalMineType,
  ) => {
    setCoalOct(nextOct);
    setCoalRuleDate(nextDate);
    setCoalMineType(nextMine);
    setQueryDate(nextDate);
    void handleRunStandardQuery({
      category: 'enterprise_fact',
      text: activeConsultation?.queryText || queryInput,
      sampleId: 'sample_coal_window',
      coalInput: buildCoalInput(nextOct, nextDate, nextMine),
      existingConsultationId: activeConsultation?.id,
      overrideIndustry: 'coal',
      overrideEnterpriseId: activeConsultation?.enterpriseId ?? 'ent-qinghe-coal-demo',
      overrideDate: nextDate,
    });
  };

  // Re-evaluate inside the dynamically generated dust form
  const reEvaluateDustForm = (nextDust = dustForm) => {
    setDustForm(nextDust);
    void handleRunStandardQuery({
      category: 'enterprise_fact',
      text: activeConsultation?.queryText || queryInput,
      sampleId: 'sample_dust_criterion',
      dustInput: nextDust,
      existingConsultationId: activeConsultation?.id,
      overrideIndustry: 'industrial',
      overrideEnterpriseId: activeConsultation?.enterpriseId ?? 'ent-huasheng-demo',
    });
  };

  const currentIndustryLabel =
    INDUSTRIES.find((i) => i.key === queryIndustry)?.label || '工贸行业';
  const currentEnterpriseLabel = !useEnterpriseArchive
    ? '不联查档案'
    : queryEnterpriseId
      ? FICTIONAL_ENTERPRISES.find((e) => e.id === queryEnterpriseId)?.name.slice(0, 6) ||
        '其他未建档'
      : '不关联企业';

  return (
    <div
      className={
        compact
          ? 'px-3.5 py-3.5 pb-24 space-y-3.5'
          : 'max-w-[1280px] mx-auto px-7 py-6 space-y-5'
      }
    >
      {/* Return-to-Draft Sticky Banner when user jumped from Intake to Query */}
      {returnToDraftAfterQuery && activeDraft && (
        <div className="rounded-xl border border-[#DF5A2B] bg-[#FFF4F0] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className={compact ? 'text-[12.5px] text-[#18181B]' : 'text-[14px] text-[#18181B]'}>
            已暂存草稿{' '}
            <span className="font-mono font-semibold text-[#DF5A2B]">{activeDraft.id}</span>（
            {activeDraft.items.length} 项）
          </div>
          <button
            type="button"
            onClick={returnToActiveDraft}
            className={`shrink-0 px-3 py-1.5 rounded-lg bg-[#DF5A2B] text-white font-medium hover:bg-[#C94B20] cursor-pointer ${
              compact ? 'text-[12.5px]' : 'text-[14px]'
            }`}
          >
            返回原草稿 →
          </button>
        </div>
      )}

      {/* Business A Header & Clean Question-First Input */}
      <div
        className={`bg-white border border-[#E5E5E3] rounded-2xl ${
          compact ? 'p-4 space-y-3' : 'p-6 space-y-4'
        }`}
      >
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            {!compact && (
              <div className="inline-flex items-center gap-1.5 font-medium text-[#DF5A2B] bg-[#FFF4F0] px-2.5 py-0.5 rounded text-[13px]">
                法规与隐患查询
              </div>
            )}
            <h1
              className={
                compact
                  ? 'text-[17px] font-semibold text-[#18181B]'
                  : 'text-[22px] font-semibold text-[#18181B] mt-1.5'
              }
            >
              {compact ? '法规与隐患查询' : '查规定、查方法、看图咨询与情况分析'}
            </h1>
            <p
              className={
                compact
                  ? 'text-[12.5px] text-[#71717A] mt-0.5'
                  : 'text-[14px] text-[#71717A] mt-1'
              }
            >
              仅用于查询参考，需要时再转为检查事项。
            </p>
          </div>
        </div>

        {/* 4 Query Category Tabs */}
        <div className={compact ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 sm:grid-cols-4 gap-2.5'}>
          {(
            [
              { key: 'law', label: compact ? '查法规' : '1. 查法规', icon: Scale },
              { key: 'method', label: compact ? '查方法' : '2. 查方法', icon: ClipboardCheck },
              { key: 'photo', label: compact ? '看图咨询' : '3. 看图咨询', icon: Camera },
              {
                key: 'enterprise_fact',
                label: compact ? '企业情况分析' : '4. 企业情况分析',
                icon: FileSearch,
              },
            ] as { key: QueryCategory; label: string; icon: React.ElementType }[]
          ).map((t) => {
            const Icon = t.icon;
            const active = queryCategory === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => handleCategoryChange(t.key)}
                className={`rounded-xl border font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  compact ? 'px-2.5 py-2 text-[13px]' : 'px-3.5 py-2.5 text-[14.5px]'
                } ${
                  active
                    ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                    : 'border-[#E5E5E3] bg-white text-[#18181B] hover:bg-[#F7F7F5]'
                }`}
              >
                <Icon className={compact ? 'w-4 h-4 shrink-0' : 'w-4.5 h-4.5 shrink-0'} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Context Controls: Collapsed Summary Pill on Mobile, Inline 3-Col Bar on PC */}
        {compact ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowMobileContextDrawer((v) => !v)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2 text-[12.5px] cursor-pointer"
            >
              <span className="text-[#18181B] truncate tabular-nums">
                {currentIndustryLabel} · {queryDate} · {currentEnterpriseLabel}
              </span>
              <span className="shrink-0 inline-flex items-center gap-1 text-[#DF5A2B] font-medium">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {showMobileContextDrawer ? '收起' : '筛选'}
              </span>
            </button>

            {showMobileContextDrawer && (
              <div className="grid grid-cols-1 gap-2.5 bg-[#FAFAFA] border border-[#E5E5E3] rounded-xl p-3 text-[13px]">
                <label className="space-y-1">
                  <span className="text-[#71717A] block">行业范围</span>
                  <select
                    value={queryIndustry}
                    onChange={(e) => {
                      setQueryIndustry(e.target.value as typeof queryIndustry);
                      cancelStaleQueryAndClearConclusion();
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] text-[13.5px]"
                  >
                    {INDUSTRIES.map((ind) => (
                      <option key={ind.key} value={ind.key}>
                        {ind.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[#71717A] block">核查适用日期（决定法规版本）</span>
                  <input
                    type="date"
                    value={queryDate}
                    onChange={(e) => {
                      setQueryDate(e.target.value);
                      cancelStaleQueryAndClearConclusion();
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] tabular-nums text-[13.5px]"
                  />
                </label>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#71717A]">关联企业（选填）</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[12.5px] text-[#18181B]">
                      <input
                        type="checkbox"
                        checked={useEnterpriseArchive}
                        onChange={(e) => {
                          setUseEnterpriseArchive(e.target.checked);
                          cancelStaleQueryAndClearConclusion();
                        }}
                        className="accent-[#DF5A2B] w-4 h-4"
                      />
                      联查档案
                    </label>
                  </div>
                  <select
                    disabled={!useEnterpriseArchive}
                    value={queryEnterpriseId || ''}
                    onChange={(e) => {
                      setQueryEnterpriseId(e.target.value || null);
                      cancelStaleQueryAndClearConclusion();
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] disabled:opacity-50 text-[13.5px]"
                  >
                    <option value="">不关联企业</option>
                    {FICTIONAL_ENTERPRISES.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.name}
                      </option>
                    ))}
                    <option value="ent-missing-test">其他未建档企业</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAFAFA] border border-[#E5E5E3] rounded-xl p-4 text-[14px]">
            <label className="space-y-1.5">
              <span className="text-[#71717A] block">行业范围</span>
              <select
                value={queryIndustry}
                onChange={(e) => {
                  setQueryIndustry(e.target.value as typeof queryIndustry);
                  cancelStaleQueryAndClearConclusion();
                }}
                className="w-full h-10 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] text-[14px]"
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind.key} value={ind.key}>
                    {ind.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-[#71717A] block">核查适用日期（决定法规版本）</span>
              <input
                type="date"
                value={queryDate}
                onChange={(e) => {
                  setQueryDate(e.target.value);
                  cancelStaleQueryAndClearConclusion();
                }}
                className="w-full h-10 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] tabular-nums text-[14px]"
              />
            </label>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#71717A]">关联企业（选填）</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[13.5px] text-[#18181B]">
                  <input
                    type="checkbox"
                    checked={useEnterpriseArchive}
                    onChange={(e) => {
                      setUseEnterpriseArchive(e.target.checked);
                      cancelStaleQueryAndClearConclusion();
                    }}
                    className="accent-[#DF5A2B] w-4 h-4"
                  />
                  联查档案
                </label>
              </div>
              <select
                disabled={!useEnterpriseArchive}
                value={queryEnterpriseId || ''}
                onChange={(e) => {
                  setQueryEnterpriseId(e.target.value || null);
                  cancelStaleQueryAndClearConclusion();
                }}
                className="w-full h-10 px-2.5 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] disabled:opacity-50 text-[14px]"
              >
                <option value="">不关联企业</option>
                {FICTIONAL_ENTERPRISES.map((ent) => (
                  <option key={ent.id} value={ent.id}>
                    {ent.name}
                  </option>
                ))}
                <option value="ent-missing-test">其他未建档企业</option>
              </select>
            </div>
          </div>
        )}

        {/* Photo Upload Action Strip (Only for Photo category) */}
        {queryCategory === 'photo' && (
          <div className={`rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] space-y-2.5 ${compact ? 'p-3' : 'p-4'}`}>
            <div className={compact ? 'text-[13px] font-medium text-[#18181B]' : 'text-[14px] font-medium text-[#18181B]'}>
              选择示例照片体验，或上传现场照片人工记录
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleCustomPhotoUpload}
            />
            <div className={compact ? 'grid grid-cols-2 gap-2' : 'flex items-center gap-2.5 flex-wrap'}>
              <button
                type="button"
                onClick={() =>
                  void handleRunStandardQuery({
                    category: 'photo',
                    text: '照片里可能有哪些问题？哪些还不能确定？',
                    sampleId: 'sample_exit_photo',
                    overrideIndustry: 'industrial',
                    overrideEnterpriseId: 'ent-huasheng-demo',
                  })
                }
                className={`rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  compact ? 'h-10 px-2.5 text-[13px]' : 'h-10 px-4 text-[14px]'
                }`}
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>{compact ? '示例车间照' : '使用示例车间照片'}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  compact ? 'h-10 px-2.5 text-[13px]' : 'h-10 px-3.5 text-[14px]'
                }`}
              >
                <Upload className="w-4 h-4 text-[#71717A] shrink-0" />
                <span>上传现场照</span>
              </button>
            </div>
          </div>
        )}

        {/* Query Input + Execute Button (Cleanly stacked on Mobile so text never truncates!) */}
        <div className={compact ? 'space-y-2' : 'flex items-center gap-2.5'}>
          {compact ? (
            <textarea
              rows={2}
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="描述你想核查的法规、现场情况或企业问题..."
              className="w-full p-3 rounded-xl border border-[#E5E5E3] bg-white text-[14px] text-[#18181B] leading-relaxed focus:outline-none focus:border-[#18181B] resize-none"
            />
          ) : (
            <input
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleRunStandardQuery()}
              placeholder="描述你想核查的法规、排查方法或具体企业情况（提交后按命中条款动态生成补参表单）..."
              className="flex-1 h-11 px-4 rounded-xl border border-[#E5E5E3] bg-white text-[15px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
            />
          )}
          <button
            type="button"
            disabled={queryLoading}
            onClick={() =>
              void handleRunStandardQuery({
                sampleId:
                  queryCategory === 'law'
                    ? 'sample_exit_law'
                    : queryCategory === 'method'
                      ? 'sample_dust_method'
                      : queryCategory === 'photo'
                        ? 'sample_exit_photo'
                        : undefined,
              })
            }
            className={`rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:opacity-50 text-white font-medium inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
              compact ? 'w-full h-11 text-[14.5px]' : 'h-11 px-5 text-[15px]'
            }`}
          >
            {queryLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>开始查询</span>
          </button>
        </div>

        {/* Clean Prompt Suggestions for Enterprise Analysis (NO upfront static form!) */}
        {queryCategory === 'enterprise_fact' && (
          <div className="space-y-1.5 pt-0.5">
            <div className={`text-[#71717A] ${compact ? 'text-[12px]' : 'text-[13px]'}`}>
              常见情景示例（提交问题后，系统再根据命中的法规条款动态生成补充表单）：
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {ENTERPRISE_QUICK_PROMPTS.map((item) => (
                <button
                  key={item.sampleId}
                  type="button"
                  onClick={() => {
                    setQueryInput(item.text);
                    setQueryIndustry(item.industry);
                    setQueryEnterpriseId(item.enterpriseId);
                    setQueryDate(item.date);
                    void handleRunStandardQuery({
                      category: 'enterprise_fact',
                      text: item.text,
                      sampleId: item.sampleId,
                      overrideIndustry: item.industry,
                      overrideEnterpriseId: item.enterpriseId,
                      overrideDate: item.date,
                    });
                  }}
                  className={`px-3 py-1.5 rounded-lg border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] hover:bg-[#FFF4F0] text-[#18181B] text-left cursor-pointer transition-colors ${
                    compact ? 'text-[12.5px]' : 'text-[13.5px]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Saved Consultation History Strip */}
      {consultations.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span
            className={`text-[#71717A] inline-flex items-center gap-1 shrink-0 ${
              compact ? 'text-[12px]' : 'text-[13.5px]'
            }`}
          >
            <History className="w-3.5 h-3.5" /> 历史：
          </span>
          {consultations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setActiveConsultationId(c.id);
                setSelectedCandidateIds([]);
              }}
              className={`shrink-0 px-3 py-1 rounded-full font-mono border cursor-pointer truncate ${
                compact ? 'max-w-[230px] text-[12px]' : 'max-w-[320px] text-[13px]'
              } ${
                activeConsultation?.id === c.id
                  ? 'border-[#18181B] bg-[#18181B] text-white'
                  : 'border-[#E5E5E3] bg-white text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {compact ? c.queryText.slice(0, 14) : `${c.id} · ${c.queryText.slice(0, 12)}`}
            </button>
          ))}
        </div>
      )}

      {/* Structured Query Result Card */}
      {activeConsultation && (
        <div className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden divide-y divide-[#E5E5E3]">
          {/* Result Banner */}
          <div
            className={`${
              compact ? 'px-4 py-3' : 'px-6 py-3.5'
            } bg-[#FAFAFA] flex items-center justify-between gap-2 flex-wrap`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`font-mono px-2 py-0.5 rounded bg-white border border-[#E5E5E3] text-[#18181B] ${
                  compact ? 'text-[12px]' : 'text-[13px]'
                }`}
              >
                {activeConsultation.id}
              </span>
              <span
                className={`font-medium text-[#16A34A] bg-[#ECFDF5] px-2 py-0.5 rounded ${
                  compact ? 'text-[12px]' : 'text-[13px]'
                }`}
              >
                仅咨询
              </span>
            </div>
            <span
              className={`text-[#71717A] tabular-nums ${
                compact ? 'text-[12px]' : 'text-[13.5px]'
              }`}
            >
              适用日期：{activeConsultation.queryDate}
            </span>
          </div>

          {/* Concise Answer & Scope */}
          <div className={compact ? 'p-4 space-y-2.5' : 'p-6 space-y-3'}>
            <div
              className={
                compact
                  ? 'text-[12.5px] font-semibold text-[#71717A]'
                  : 'text-[14px] font-semibold text-[#71717A]'
              }
            >
              简明回答
            </div>
            <p
              className={
                compact
                  ? 'text-[14.5px] text-[#18181B] leading-relaxed font-medium'
                  : 'text-[16px] text-[#18181B] leading-relaxed font-medium'
              }
            >
              {activeConsultation.conciseAnswer}
            </p>
            <div className={compact ? 'text-[12.5px] text-[#71717A]' : 'text-[14px] text-[#71717A]'}>
              适用对象与期间：{activeConsultation.applicableScopeAndPeriod}
            </div>

            {/* Enterprise Archive Lookup Status (Inline on PC, collapsible or compact on Mobile) */}
            {!compact && (
              <div
                className={`rounded-xl px-3.5 py-2.5 flex items-start gap-2 border text-[14px] ${
                  activeConsultation.enterpriseLookupStatus === 'conflict'
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                    : 'bg-[#F7F7F5] border-[#E5E5E3] text-[#71717A]'
                }`}
              >
                <Database className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium text-[#18181B]">企业档案联查说明：</span>
                  {activeConsultation.enterpriseLookupNote}
                </div>
              </div>
            )}
          </div>

          {/* DYNAMICALLY GENERATED FOLLOW-UP FORM (Born from the matched clause & missing facts!) */}
          {activeConsultation.dynamicFormType && (
            <div className={`${compact ? 'p-4 space-y-3' : 'p-6 space-y-3.5'} bg-[#FFFBF9]`}>
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#DF5A2B] bg-[#FFF4F0] border border-[#F5D0C5] px-2.5 py-0.5 rounded-md">
                  <Sparkles className="w-3.5 h-3.5" />
                  按当前问题命中条款动态生成
                </div>
                <div
                  className={
                    compact
                      ? 'text-[14.5px] font-semibold text-[#18181B]'
                      : 'text-[16px] font-semibold text-[#18181B]'
                  }
                >
                  {activeConsultation.dynamicFormTitle}
                </div>
                {activeConsultation.dynamicFormSubtitle && (
                  <p className={compact ? 'text-[12.5px] text-[#71717A]' : 'text-[13.5px] text-[#71717A]'}>
                    {activeConsultation.dynamicFormSubtitle}
                  </p>
                )}
              </div>

              {/* Dynamic Schema 1: Coal Overproduction Window Form */}
              {activeConsultation.dynamicFormType === 'coal_window' && (
                <div className="space-y-3">
                  {/* Mine Type & Decree Version Controls */}
                  <div className={compact ? 'grid grid-cols-1 gap-2' : 'flex items-center gap-2 flex-wrap'}>
                    <div className={compact ? 'grid grid-cols-3 gap-1.5' : 'flex items-center gap-2 flex-wrap'}>
                      <button
                        type="button"
                        onClick={() => reEvaluateCoalForm(coalOct, '2026-10-15', 'underground')}
                        className={`px-2.5 py-1.5 rounded-lg border cursor-pointer text-center ${
                          compact ? 'text-[12px]' : 'text-[13.5px]'
                        } ${
                          coalMineType === 'underground' && coalRuleDate >= '2026-07-01'
                            ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium'
                            : 'border-[#E5E5E3] bg-white text-[#71717A]'
                        }`}
                      >
                        {compact ? '井工·21号令' : '井工 · 2026第21号令'}
                      </button>
                      <button
                        type="button"
                        onClick={() => reEvaluateCoalForm(coalOct, '2026-10-15', 'opencast')}
                        className={`px-2.5 py-1.5 rounded-lg border cursor-pointer text-center ${
                          compact ? 'text-[12px]' : 'text-[13.5px]'
                        } ${
                          coalMineType === 'opencast'
                            ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium'
                            : 'border-[#E5E5E3] bg-white text-[#71717A]'
                        }`}
                      >
                        {compact ? '改露天煤矿' : '改为露天煤矿'}
                      </button>
                      <button
                        type="button"
                        onClick={() => reEvaluateCoalForm(coalOct, '2025-04-10', 'underground')}
                        className={`px-2.5 py-1.5 rounded-lg border cursor-pointer text-center ${
                          compact ? 'text-[12px]' : 'text-[13.5px]'
                        } ${
                          coalRuleDate < '2026-07-01'
                            ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium'
                            : 'border-[#E5E5E3] bg-white text-[#71717A]'
                        }`}
                      >
                        {compact ? '2025第4号令' : '切回 2025第4号令'}
                      </button>
                    </div>
                  </div>

                  {/* Numeric Inputs */}
                  <div className={compact ? 'grid grid-cols-2 gap-2.5 text-[13px]' : 'grid grid-cols-4 gap-3 text-[14px]'}>
                    <label className="space-y-1">
                      <span className="text-[#71717A] block">核定年产能（万吨）</span>
                      <input
                        type="number"
                        step="0.1"
                        value={coalRatedCap}
                        onChange={(e) => setCoalRatedCap(Number(e.target.value) || 300)}
                        className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white tabular-nums ${
                          compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'
                        }`}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#71717A] block">8月产量（万吨）</span>
                      <input
                        type="text"
                        value={coalAug}
                        onChange={(e) => setCoalAug(e.target.value)}
                        className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white tabular-nums ${
                          compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'
                        }`}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#71717A] block">9月产量（万吨）</span>
                      <input
                        type="text"
                        value={coalSep}
                        onChange={(e) => setCoalSep(e.target.value)}
                        className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white tabular-nums ${
                          compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'
                        }`}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#DF5A2B] font-medium block">10月产量（待补项）</span>
                      <input
                        type="text"
                        value={coalOct}
                        placeholder="填入后重算"
                        onChange={(e) => setCoalOct(e.target.value)}
                        className={`w-full px-2.5 rounded-lg border-2 border-[#DF5A2B] bg-white tabular-nums ${
                          compact ? 'h-9 text-[13.5px]' : 'h-10 text-[14.5px]'
                        }`}
                      />
                    </label>
                  </div>

                  {/* Quick-Fill Boundary Buttons (Clean 2x2 Grid on Mobile, Inline Row on PC) */}
                  <div className="space-y-1.5">
                    <div className={compact ? 'text-[12px] text-[#71717A]' : 'text-[13px] text-[#71717A]'}>
                      常用试算数值：
                    </div>
                    <div className={compact ? 'grid grid-cols-2 gap-2' : 'flex items-center gap-2 flex-wrap'}>
                      {[
                        { label: '10月待补', oct: '' },
                        { label: compact ? '10月=30（89.2）' : '10月=30（合计89.2）', oct: '30' },
                        { label: compact ? '10月=30.8（90.0）' : '10月=30.8（合计90.0）', oct: '30.8' },
                        { label: compact ? '10月=31（90.2）' : '10月=31（合计90.2）', oct: '31' },
                      ].map((b) => (
                        <button
                          key={b.label}
                          type="button"
                          onClick={() => reEvaluateCoalForm(b.oct)}
                          className={`px-2.5 py-1.5 rounded-lg border tabular-nums cursor-pointer text-center ${
                            compact ? 'text-[12px]' : 'text-[13.5px]'
                          } ${
                            coalOct === b.oct
                              ? 'border-[#18181B] bg-[#18181B] text-white'
                              : 'border-[#E5E5E3] bg-white text-[#18181B] hover:bg-[#EFEFED]'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    className={`flex items-center justify-between gap-3 flex-wrap pt-1 ${
                      compact ? 'text-[12.5px]' : 'text-[13.5px]'
                    }`}
                  >
                    <div className="flex items-center gap-4 flex-wrap text-[#71717A]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={coalCaliberVerified}
                          onChange={(e) => setCoalCaliberVerified(e.target.checked)}
                          className="accent-[#DF5A2B] w-4 h-4"
                        />
                        产量口径已核实
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={coalCapUnchanged}
                          onChange={(e) => setCoalCapUnchanged(e.target.checked)}
                          className="accent-[#DF5A2B] w-4 h-4"
                        />
                        核定产能未变更
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={() => reEvaluateCoalForm()}
                      className={`px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        compact ? 'w-full h-10 text-[13.5px]' : 'h-10 text-[14px]'
                      }`}
                    >
                      <RefreshCw className="w-4 h-4" />
                      按补充条件重新核对
                    </button>
                  </div>
                </div>
              )}

              {/* Dynamic Schema 2: Dust Explosion Criterion Form */}
              {activeConsultation.dynamicFormType === 'dust_criterion' && (
                <div className="space-y-3">
                  <div className={compact ? 'grid grid-cols-1 gap-2.5 text-[13px]' : 'grid grid-cols-2 gap-3 text-[14px]'}>
                    <label className="space-y-1">
                      <span className="text-[#71717A] block">1. 是否存在可燃性粉尘爆炸危险</span>
                      <select
                        value={dustForm.isExplosiveDustSite}
                        onChange={(e) =>
                          setDustForm((prev) => ({
                            ...prev,
                            isExplosiveDustSite: e.target.value as DustCriterionInput['isExplosiveDustSite'],
                          }))
                        }
                        className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white ${
                          compact ? 'h-9 text-[13px]' : 'h-10 text-[14px]'
                        }`}
                      >
                        <option value="unknown">尚未确认</option>
                        <option value="yes">是（存在铝镁/金属抛光等涉爆粉尘）</option>
                        <option value="no">否（非可燃性粉尘爆炸危险场所）</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#DF5A2B] font-medium block">2. 除尘系统型式与控爆措施（关键）</span>
                      <select
                        value={dustForm.dustCollectorType}
                        onChange={(e) =>
                          setDustForm((prev) => ({
                            ...prev,
                            dustCollectorType: e.target.value as DustCriterionInput['dustCollectorType'],
                          }))
                        }
                        className={`w-full px-2.5 rounded-lg border-2 border-[#DF5A2B] bg-white ${
                          compact ? 'h-9 text-[13px]' : 'h-10 text-[14px]'
                        }`}
                      >
                        <option value="unknown">待现场核实控爆措施</option>
                        <option value="dry_no_explosion_control">干式除尘系统且未采取泄爆/惰化/抑爆/抗爆措施</option>
                        <option value="positive_pressure_no_spark">正压吹送粉尘且未采取防范点燃源措施</option>
                        <option value="dry_with_control">干式除尘系统，已按规范采取控爆措施</option>
                        <option value="wet">湿式除尘系统</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#71717A] block">3. 不同类别可燃性粉尘是否共用除尘系统</span>
                      <select
                        value={dustForm.sharedAcrossIncompatibleDusts}
                        onChange={(e) =>
                          setDustForm((prev) => ({
                            ...prev,
                            sharedAcrossIncompatibleDusts:
                              e.target.value as DustCriterionInput['sharedAcrossIncompatibleDusts'],
                          }))
                        }
                        className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white ${
                          compact ? 'h-9 text-[13px]' : 'h-10 text-[14px]'
                        }`}
                      >
                        <option value="unknown">待现场核实</option>
                        <option value="no">未共用</option>
                        <option value="yes">不同类别粉尘共用同一套系统</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#71717A] block">4. 粉尘清扫制度与积尘情况</span>
                      <select
                        value={dustForm.dustCleaningRecordOk}
                        onChange={(e) =>
                          setDustForm((prev) => ({
                            ...prev,
                            dustCleaningRecordOk: e.target.value as DustCriterionInput['dustCleaningRecordOk'],
                          }))
                        }
                        className={`w-full px-2.5 rounded-lg border border-[#E5E5E3] bg-white ${
                          compact ? 'h-9 text-[13px]' : 'h-10 text-[14px]'
                        }`}
                      >
                        <option value="unknown">待核查记录与现场</option>
                        <option value="yes">已落实清扫制度，无严重积尘</option>
                        <option value="no">未落实清扫制度且作业现场积尘严重</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => reEvaluateDustForm()}
                      className={`px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        compact ? 'w-full h-10 text-[13.5px]' : 'h-10 text-[14px]'
                      }`}
                    >
                      <RefreshCw className="w-4 h-4" />
                      按补充条件重新核对
                    </button>
                  </div>
                </div>
              )}

              {/* Dynamic Schema 3: Generic Facts Supplement */}
              {activeConsultation.dynamicFormType === 'generic_facts' && (
                <div className="space-y-2.5">
                  <textarea
                    rows={2}
                    value={genericSupp}
                    onChange={(e) => setGenericSupp(e.target.value)}
                    placeholder="补充具体工艺类型、设备参数、台账数值或核查时间范围..."
                    className={`w-full p-3 rounded-xl border border-[#E5E5E3] bg-white ${
                      compact ? 'text-[13px]' : 'text-[14px]'
                    }`}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        void handleRunStandardQuery({
                          category: 'enterprise_fact',
                          text: activeConsultation.queryText,
                          genericSupplementNote: genericSupp,
                          existingConsultationId: activeConsultation.id,
                        })
                      }
                      className={`px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        compact ? 'w-full h-10 text-[13.5px]' : 'h-10 text-[14px]'
                      }`}
                    >
                      <RefreshCw className="w-4 h-4" />
                      补充并重新核对
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Photo Preview if Photo Consultation (Smart right-aligned labels to NEVER clip on 390px!) */}
          {activeConsultation.evidenceRefs.some((e) => e.url) && (
            <div className={compact ? 'p-4 space-y-2.5' : 'p-6 space-y-3'}>
              <div
                className={
                  compact
                    ? 'text-[13.5px] font-semibold text-[#18181B]'
                    : 'text-[15px] font-semibold text-[#18181B]'
                }
              >
                现场照片证据
              </div>
              {activeConsultation.evidenceRefs
                .filter((e) => e.url)
                .map((ev) => (
                  <div key={ev.id} className="rounded-xl border border-[#E5E5E3] overflow-hidden bg-[#18181B]">
                    <div
                      className={`relative aspect-[16/9] mx-auto overflow-hidden ${
                        compact ? 'max-h-[240px]' : 'max-h-[380px]'
                      }`}
                    >
                      <img src={ev.url} alt={ev.label} className="w-full h-full object-cover" />
                      {ev.isDemoSample &&
                        SAMPLE_PHOTO_BOXES.map((b) => {
                          const alignRight = b.x > 45;
                          return (
                            <div
                              key={b.id}
                              style={{
                                left: `${b.x}%`,
                                top: `${b.y}%`,
                                width: `${b.w}%`,
                                height: `${b.h}%`,
                              }}
                              className="absolute border-2 border-[#DF5A2B] rounded pointer-events-none"
                            >
                              <span
                                className={`absolute -top-6 px-2 py-0.5 rounded bg-[#DF5A2B] text-white whitespace-nowrap ${
                                  alignRight ? 'right-0' : 'left-0'
                                } ${compact ? 'text-[11px]' : 'text-[12.5px]'}`}
                              >
                                {compact ? b.label.replace('（压力待核）', '') : b.label}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                    <div
                      className={`px-3.5 py-2.5 bg-[#FAFAFA] text-[#71717A] ${
                        compact ? 'text-[12px]' : 'text-[13.5px]'
                      }`}
                    >
                      {ev.label} — {ev.sourceNote}
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* Case B Coal Boundary Calculation Breakdown */}
          {activeConsultation.coalEvaluation && (
            <div className={`${compact ? 'p-4 space-y-2.5' : 'p-6 space-y-3'} bg-[#FAFAFA]`}>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div
                  className={
                    compact
                      ? 'text-[13.5px] font-semibold text-[#18181B]'
                      : 'text-[15.5px] font-semibold text-[#18181B]'
                  }
                >
                  核查窗口计算过程
                  {!compact && `（${activeConsultation.coalEvaluation.windowLabel}）`}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded font-medium ${compact ? 'text-[12px]' : 'text-[13px]'} ${
                    activeConsultation.coalEvaluation.status === 'exceeds_threshold'
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : activeConsultation.coalEvaluation.status === 'missing_data' ||
                          activeConsultation.coalEvaluation.status === 'rule_not_applicable'
                        ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                        : 'bg-[#ECFDF5] text-[#16A34A]'
                  }`}
                >
                  {activeConsultation.coalEvaluation.status === 'exceeds_threshold'
                    ? '超过阈值 · 建议复核'
                    : activeConsultation.coalEvaluation.status === 'at_threshold'
                      ? '等于阈值 · 未超过'
                      : activeConsultation.coalEvaluation.status === 'within_threshold'
                        ? '未超过阈值'
                        : activeConsultation.coalEvaluation.status === 'rule_not_applicable'
                          ? '不适用露天煤矿'
                          : '待补 10 月产量'}
                </span>
              </div>
              <div
                className={`rounded-xl bg-white border border-[#E5E5E3] p-3.5 space-y-1.5 text-[#18181B] tabular-nums ${
                  compact ? 'text-[13px]' : 'text-[14.5px]'
                }`}
              >
                {activeConsultation.coalEvaluation.calculationSteps.map((s, i) => (
                  <div key={i} className="leading-relaxed">
                    {s}
                  </div>
                ))}
              </div>
              <div
                className={`text-[#71717A] space-y-1 ${compact ? 'text-[12px]' : 'text-[13.5px]'}`}
              >
                <div className="font-medium text-[#18181B]">数据来源：</div>
                {activeConsultation.coalEvaluation.dataSources.map((src, i) => (
                  <div key={i}>• {src}</div>
                ))}
              </div>
              <div
                className={`text-[#DF5A2B] bg-[#FFF4F0] rounded-lg px-3 py-2 leading-relaxed ${
                  compact ? 'text-[12px]' : 'text-[13.5px]'
                }`}
              >
                适用边界：{activeConsultation.coalEvaluation.scopeBoundaryNote}
              </div>
            </div>
          )}

          {/* Dust Criterion Evaluation Breakdown */}
          {activeConsultation.dustEvaluation && (
            <div className={`${compact ? 'p-4 space-y-2.5' : 'p-6 space-y-3'} bg-[#FAFAFA]`}>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div
                  className={
                    compact
                      ? 'text-[13.5px] font-semibold text-[#18181B]'
                      : 'text-[15.5px] font-semibold text-[#18181B]'
                  }
                >
                  涉爆粉尘判定核对过程
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded font-medium ${compact ? 'text-[12px]' : 'text-[13px]'} ${
                    activeConsultation.dustEvaluation.status === 'triggers_major_review'
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : activeConsultation.dustEvaluation.status === 'missing_data'
                        ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                        : 'bg-[#ECFDF5] text-[#16A34A]'
                  }`}
                >
                  {activeConsultation.dustEvaluation.status === 'triggers_major_review'
                    ? '命中判定情形 · 建议复核'
                    : activeConsultation.dustEvaluation.status === 'missing_data'
                      ? '关键条件待补充'
                      : '未命中第十一条情形'}
                </span>
              </div>
              <div
                className={`rounded-xl bg-white border border-[#E5E5E3] p-3.5 space-y-1.5 text-[#18181B] ${
                  compact ? 'text-[13px]' : 'text-[14.5px]'
                }`}
              >
                {activeConsultation.dustEvaluation.calculationSteps.map((s, i) => (
                  <div key={i} className="leading-relaxed">
                    {s}
                  </div>
                ))}
              </div>
              <div
                className={`text-[#DF5A2B] bg-[#FFF4F0] rounded-lg px-3 py-2 leading-relaxed ${
                  compact ? 'text-[12px]' : 'text-[13.5px]'
                }`}
              >
                适用边界：{activeConsultation.dustEvaluation.scopeBoundaryNote}
              </div>
            </div>
          )}

          {/* Bound Legal Citations (Stacked cleanly on Mobile so title is NEVER squeezed!) */}
          <div className={compact ? 'p-4 space-y-2.5' : 'p-6 space-y-3'}>
            <div
              className={
                compact
                  ? 'text-[13.5px] font-semibold text-[#18181B]'
                  : 'text-[15px] font-semibold text-[#18181B]'
              }
            >
              依据及原文位置
            </div>
            {activeConsultation.citations.length === 0 ? (
              <div
                className={`text-[#71717A] flex items-center gap-1.5 ${
                  compact ? 'text-[13px]' : 'text-[14px]'
                }`}
              >
                <AlertCircle className="w-4 h-4 text-[#DF5A2B]" />
                暂未匹配到直接对应的法规条文，请换关键词检索或人工核对。
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeConsultation.citations.map((cit) => (
                  <div
                    key={cit.ref}
                    className={`rounded-xl border border-[#E5E5E3] p-3.5 bg-[#FAFAFA] ${
                      compact ? 'space-y-2' : 'flex items-start justify-between gap-3'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded font-medium ${
                            compact ? 'text-[12px]' : 'text-[12.5px]'
                          } ${KIND_TAG[cit.kind]?.cls}`}
                        >
                          {KIND_TAG[cit.kind]?.label}
                        </span>
                        <span
                          className={`font-mono text-[#71717A] ${
                            compact ? 'text-[12px]' : 'text-[13px]'
                          }`}
                        >
                          {cit.code}
                        </span>
                        <span
                          className={`text-[#16A34A] ${
                            compact ? 'text-[12px]' : 'text-[13px]'
                          }`}
                        >
                          {cit.versionLabel}
                        </span>
                      </div>
                      <div
                        className={
                          compact
                            ? 'text-[14px] font-medium text-[#18181B] leading-snug'
                            : 'text-[15px] font-medium text-[#18181B]'
                        }
                      >
                        {cit.title}
                      </div>
                      <div
                        className={
                          compact
                            ? 'text-[12.5px] text-[#71717A]'
                            : 'text-[13.5px] text-[#71717A]'
                        }
                      >
                        原文位置：{cit.originalLocation}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void openKnowledgeCitation(
                          cit.snapshot,
                          cit.ref,
                          activeConsultation.queryText,
                        )
                      }
                      className={`shrink-0 px-3 py-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] font-medium text-[#DF5A2B] inline-flex items-center gap-1.5 cursor-pointer ${
                        compact ? 'text-[12.5px]' : 'text-[14px]'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      回看原文
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Missing Conditions (Always visible) + Known Facts (Side-by-side on PC, Collapsible on Mobile) */}
          {compact ? (
            <div className="p-4 space-y-3">
              {activeConsultation.missingConditions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[13.5px] font-semibold text-[#B91C1C]">待补充信息</div>
                  {activeConsultation.missingConditions.map((m, i) => (
                    <div
                      key={i}
                      className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-2.5 text-[13px] text-[#B91C1C] leading-relaxed"
                    >
                      {i + 1}. {m}
                    </div>
                  ))}
                </div>
              )}

              <details className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5">
                <summary className="cursor-pointer text-[13px] font-medium text-[#18181B]">
                  查看已知事实、制度与联查说明（{activeConsultation.knownFacts.length} 条）
                </summary>
                <div className="mt-2.5 pt-2.5 border-t border-[#E5E5E3] space-y-2 text-[12.5px]">
                  <div className="rounded-lg bg-white border border-[#E5E5E3] px-2.5 py-2 text-[#71717A]">
                    <span className="font-medium text-[#18181B]">档案联查：</span>
                    {activeConsultation.enterpriseLookupNote}
                  </div>
                  {activeConsultation.knownFacts.map((f) => (
                    <div key={f.id} className="rounded-lg bg-white border border-[#E5E5E3] p-2.5 space-y-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[12px] font-medium ${
                          f.kind === 'system_inference'
                            ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                            : f.kind === 'enterprise_policy'
                              ? 'bg-[#F3F3F1] text-[#71717A]'
                              : 'bg-[#ECFDF5] text-[#16A34A]'
                        }`}
                      >
                        {f.kind === 'system_inference'
                          ? '辅助推测'
                          : f.kind === 'enterprise_policy'
                            ? '企业制度'
                            : f.kind === 'visible_fact'
                              ? '画面可见'
                              : '已知事实'}
                      </span>
                      <div className="text-[#18181B] leading-relaxed">{f.text}</div>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          ) : (
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <div className="text-[15px] font-semibold text-[#18181B]">已知事实 / 制度 / 推测区分</div>
                <div className="space-y-2">
                  {activeConsultation.knownFacts.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-xl border border-[#E5E5E3] p-3 space-y-1.5 text-[14px]"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded font-medium text-[12.5px] ${
                            f.kind === 'system_inference'
                              ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                              : f.kind === 'enterprise_policy'
                                ? 'bg-[#F3F3F1] text-[#71717A]'
                                : 'bg-[#ECFDF5] text-[#16A34A]'
                          }`}
                        >
                          {f.kind === 'system_inference'
                            ? '辅助推测（非已确认事实）'
                            : f.kind === 'enterprise_policy'
                              ? '企业制度'
                              : f.kind === 'visible_fact'
                                ? '画面可见事实'
                                : '已提供事实'}
                        </span>
                        <span className="text-[13px] text-[#71717A]">{f.sourceLabel}</span>
                      </div>
                      <div className="text-[#18181B] leading-relaxed">{f.text}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-[15px] font-semibold text-[#B91C1C]">待补充信息</div>
                <div className="space-y-2">
                  {activeConsultation.missingConditions.length === 0 ? (
                    <div className="text-[14px] text-[#71717A]">当前问题关键条件完整。</div>
                  ) : (
                    activeConsultation.missingConditions.map((m, i) => (
                      <div
                        key={i}
                        className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-[#B91C1C] leading-relaxed text-[14px]"
                      >
                        {i + 1}. {m}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Pre-Inspection Checklist (For Method / Law queries) */}
          {activeConsultation.preCheckList.length > 0 && (
            <div className={compact ? 'p-4 space-y-2.5' : 'p-6 space-y-3'}>
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`font-semibold text-[#18181B] inline-flex items-center gap-1.5 ${
                    compact ? 'text-[13.5px]' : 'text-[15px]'
                  }`}
                >
                  <CheckSquare className="w-4 h-4 text-[#DF5A2B]" />
                  待查项目清单
                </div>
                <span
                  className={`text-[#71717A] tabular-nums ${
                    compact ? 'text-[12px]' : 'text-[13.5px]'
                  }`}
                >
                  已勾选 {activeConsultation.preCheckList.filter((i) => i.checked).length} /{' '}
                  {activeConsultation.preCheckList.length}
                </span>
              </div>
              <div className="space-y-2">
                {activeConsultation.preCheckList.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => togglePreCheckItem(activeConsultation.id, item.id)}
                    className={`w-full text-left flex items-start gap-2.5 p-3 rounded-xl border border-[#E5E5E3] hover:bg-[#FAFAFA] cursor-pointer ${
                      compact ? 'text-[13px]' : 'text-[14.5px]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4.5 h-4.5 rounded flex items-center justify-center shrink-0 ${
                        item.checked
                          ? 'bg-[#18181B] text-white'
                          : 'border border-[#D4D4D2] bg-white'
                      }`}
                    >
                      {item.checked && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded bg-[#F3F3F1] text-[#71717A] ${
                          compact ? 'text-[12px]' : 'text-[13px]'
                        }`}
                      >
                        {item.category}
                      </span>
                      <div className={item.checked ? 'line-through text-[#71717A]' : 'text-[#18181B]'}>
                        {item.text}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Inspection Methods + On-Demand Collapsible Cases/Pitfalls/Advice */}
          <div className={compact ? 'p-4 space-y-2.5' : 'p-6 space-y-3.5'}>
            {!compact && activeConsultation.inspectionMethods.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[15px] font-semibold text-[#18181B]">排查方法</div>
                {activeConsultation.inspectionMethods.map((m, i) => (
                  <div key={i} className="text-[#71717A] leading-relaxed text-[14.5px]">
                    {i + 1}. {m}
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowOptionalSections(!showOptionalSections)}
              className={`font-medium text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer ${
                compact ? 'text-[13px]' : 'text-[14px]'
              }`}
            >
              {showOptionalSections ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
              {showOptionalSections ? '收起' : '展开'}：
              {compact ? '排查方法、易错点与参考案例' : '参考案例、易错点与复查建议'}
            </button>

            {showOptionalSections && (
              <div
                className={`grid gap-3 pt-1 ${
                  compact ? 'grid-cols-1 text-[13px]' : 'grid-cols-1 sm:grid-cols-3 text-[14px]'
                }`}
              >
                {compact && activeConsultation.inspectionMethods.length > 0 && (
                  <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                    <div className="font-semibold text-[#18181B]">排查方法</div>
                    {activeConsultation.inspectionMethods.map((m, i) => (
                      <div key={i} className="text-[#71717A] leading-relaxed">
                        {i + 1}. {m}
                      </div>
                    ))}
                  </div>
                )}
                <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                  <div className="font-semibold text-[#DF5A2B]">易错点提示</div>
                  {activeConsultation.pitfalls.map((p, i) => (
                    <div key={i} className="text-[#18181B] leading-relaxed">
                      • {p}
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                  <div className="font-semibold text-[#18181B]">解释性案例（非当前企业证据）</div>
                  {activeConsultation.illustrativeCases.length === 0 ? (
                    <div className="text-[#71717A]">暂无</div>
                  ) : (
                    activeConsultation.illustrativeCases.map((c, i) => (
                      <div key={i} className="text-[#71717A] leading-relaxed">
                        <strong className="text-[#18181B]">{c.title}</strong>：{c.note}
                      </div>
                    ))
                  )}
                </div>
                <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                  <div className="font-semibold text-[#18181B]">整改与复查建议</div>
                  {activeConsultation.rectificationAndRecheckAdvice.map((a, i) => (
                    <div key={i} className="text-[#71717A] leading-relaxed">
                      • {a}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Explicit Candidate Selection & User-Triggered Conversion to Intake Draft */}
          <div className={`${compact ? 'p-4' : 'p-6'} bg-[#FAFAFA] space-y-3`}>
            {activeConsultation.candidateFindings.length > 0 && (
              <div className="space-y-2.5">
                <div
                  className={
                    compact
                      ? 'text-[13.5px] font-semibold text-[#18181B]'
                      : 'text-[15px] font-semibold text-[#18181B]'
                  }
                >
                  可选转为检查事项的线索（转入后默认待核）
                </div>
                {activeConsultation.candidateFindings.map((cand) => {
                  const checked = selectedCandidateIds.includes(cand.id);
                  return (
                    <div
                      key={cand.id}
                      onClick={() => toggleCandidateSelection(cand.id)}
                      className={`rounded-xl border p-3.5 flex items-start gap-2.5 cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#DF5A2B] bg-[#FFF4F0]/50'
                          : 'border-[#E5E5E3] bg-white hover:bg-[#F7F7F5]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4.5 h-4.5 rounded flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-[#DF5A2B] text-white'
                            : 'border border-[#D4D4D2] bg-white'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </span>
                      <div
                        className={`flex-1 min-w-0 space-y-1 ${
                          compact ? 'text-[13px]' : 'text-[14px]'
                        }`}
                      >
                        <div className="font-semibold text-[#18181B] leading-snug">{cand.title}</div>
                        <div className="text-[#71717A] leading-snug">
                          依据：{cand.boundRef ? cand.boundRef.title : '待核（无依据）'}
                        </div>
                        <div className="text-[#B91C1C] leading-snug">
                          待核缺口：{cand.missingConditions.join('；')}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div
              className={
                compact
                  ? 'space-y-2 pt-1'
                  : 'flex items-center justify-between gap-2.5 flex-wrap pt-1'
              }
            >
              <span
                className={`block ${compact ? 'text-[12px] text-[#71717A]' : 'text-[13.5px] text-[#71717A]'}`}
              >
                来源咨询：<span className="font-mono">{activeConsultation.id}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  const chosen =
                    activeConsultation.candidateFindings.length > 0
                      ? selectedCandidateIds.length > 0
                        ? selectedCandidateIds
                        : activeConsultation.candidateFindings.map((c) => c.id)
                      : [];
                  convertConsultationToDraft(activeConsultation, chosen);
                }}
                className={`px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  compact ? 'w-full h-11 text-[14px]' : 'h-10 text-[14.5px]'
                }`}
              >
                <span>
                  {activeConsultation.candidateFindings.length > 0
                    ? `将选定线索转为检查事项（${
                        selectedCandidateIds.length || activeConsultation.candidateFindings.length
                      }项）`
                    : '将本次咨询转为检查草稿'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
