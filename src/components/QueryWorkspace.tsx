import React, { useRef, useState } from 'react';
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
  Scale,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { FICTIONAL_ENTERPRISES, INDUSTRIES, SAMPLE_PHOTO_BOXES } from '../data/mockData';
import { CoalWindowInput, QueryCategory } from '../types';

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

  // Case B Coal Window interactive inputs
  const [coalMineType, setCoalMineType] = useState<'underground' | 'opencast'>('underground');
  const [coalRatedCap, setCoalRatedCap] = useState<number>(300);
  const [coalAug, setCoalAug] = useState<string>('28');
  const [coalSep, setCoalSep] = useState<string>('31.2');
  const [coalOct, setCoalOct] = useState<string>('');
  const [coalCaliberVerified, setCoalCaliberVerified] = useState<boolean>(true);
  const [coalCapUnchanged, setCoalCapUnchanged] = useState<boolean>(true);

  const activeConsultation =
    consultations.find((c) => c.id === activeConsultationId) || null;

  const parseNullableNum = (s: string): number | null => {
    const trimmed = s.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  const buildCoalInput = (overrideOct?: string, overrideDate?: string, overrideMineType?: 'underground' | 'opencast'): CoalWindowInput => ({
    mineType: overrideMineType ?? coalMineType,
    queryDate: overrideDate ?? queryDate,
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
    sampleId?: 'sample_exit_photo' | 'sample_coal_window' | 'sample_dust_method' | 'sample_exit_law' | 'custom';
    customPhotoUrl?: string;
    coalInput?: CoalWindowInput;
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
      coalInput: cat === 'enterprise_fact' ? (opts?.coalInput ?? buildCoalInput()) : undefined,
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

  const runCoalScenario = (nextOct: string, nextDate = queryDate, nextMine = coalMineType) => {
    setCoalOct(nextOct);
    setQueryDate(nextDate);
    setCoalMineType(nextMine);
    cancelStaleQueryAndClearConclusion();
    void handleRunStandardQuery({
      category: 'enterprise_fact',
      text: '某井工煤矿一个月产量 31.2 万吨，能确认构成重大事故隐患吗？',
      sampleId: 'sample_coal_window',
      coalInput: buildCoalInput(nextOct, nextDate, nextMine),
      overrideIndustry: 'coal',
      overrideEnterpriseId: 'ent-qinghe-coal-demo',
      overrideDate: nextDate,
    });
  };

  return (
    <div className={compact ? 'px-3.5 py-3.5 pb-24 space-y-3.5' : 'max-w-[1040px] mx-auto px-6 py-6 space-y-5'}>
      {/* Return-to-Draft Sticky Banner when user jumped from Intake to Query */}
      {returnToDraftAfterQuery && activeDraft && (
        <div className="rounded-xl border border-[#DF5A2B] bg-[#FFF4F0] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="text-[12px] text-[#18181B]">
            已保留原录入草稿 <span className="font-mono font-semibold text-[#DF5A2B]">{activeDraft.id}</span>（{activeDraft.items.length} 项），查询法规不会另建新单。
          </div>
          <button
            type="button"
            onClick={returnToActiveDraft}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-[#DF5A2B] text-white text-[12px] font-medium hover:bg-[#C94B20] cursor-pointer"
          >
            返回原草稿 →
          </button>
        </div>
      )}

      {/* Business A Header */}
      <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#DF5A2B] bg-[#FFF4F0] px-2 py-0.5 rounded">
              独立业务 A · 隐患与法规查询
            </div>
            <h1 className={compact ? 'text-[16px] font-semibold text-[#18181B] mt-1' : 'text-[20px] font-semibold text-[#18181B] mt-1'}>
              查规定、查方法、看图咨询与事实分析
            </h1>
            <p className="text-[12px] text-[#71717A] mt-0.5">
              纯查询不会自动建单或改变台账统计；仅在您明确点击「转为检查事项」后才生成录入草稿。
            </p>
          </div>
        </div>

        {/* 4 Query Category Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { key: 'law', label: '1. 查法规', icon: Scale },
              { key: 'method', label: '2. 查方法', icon: ClipboardCheck },
              { key: 'photo', label: '3. 看图咨询', icon: Camera },
              { key: 'enterprise_fact', label: '4. 企业事实分析', icon: FileSearch },
            ] as { key: QueryCategory; label: string; icon: React.ElementType }[]
          ).map((t) => {
            const Icon = t.icon;
            const active = queryCategory === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => handleCategoryChange(t.key)}
                className={`px-3 py-2 rounded-xl border text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                    : 'border-[#E5E5E3] bg-white text-[#18181B] hover:bg-[#F7F7F5]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Context Controls: Industry, Query Date, Optional Enterprise Archive */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px] bg-[#FAFAFA] border border-[#E5E5E3] rounded-xl p-3">
          <label className="space-y-1">
            <span className="text-[#71717A] block">行业范围</span>
            <select
              value={queryIndustry}
              onChange={(e) => {
                setQueryIndustry(e.target.value as typeof queryIndustry);
                cancelStaleQueryAndClearConclusion();
              }}
              className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B]"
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
              className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] tabular-nums"
            />
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#71717A]">企业档案（按需可选）</span>
              <label className="inline-flex items-center gap-1 cursor-pointer text-[11px] text-[#18181B]">
                <input
                  type="checkbox"
                  checked={useEnterpriseArchive}
                  onChange={(e) => {
                    setUseEnterpriseArchive(e.target.checked);
                    cancelStaleQueryAndClearConclusion();
                  }}
                  className="accent-[#DF5A2B]"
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
              className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white text-[#18181B] disabled:opacity-50"
            >
              <option value="">不选企业（纯通用查询）</option>
              {FICTIONAL_ENTERPRISES.map((ent) => (
                <option key={ent.id} value={ent.id}>
                  {ent.name}
                </option>
              ))}
              <option value="ent-missing-test">未建档测试企业（模拟查无记录）</option>
            </select>
          </div>
        </div>

        {/* Category-Specific Input Area */}
        {queryCategory === 'photo' && (
          <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[12px] font-medium text-[#18181B]">
                看图咨询素材（仅内置标注样例启用模拟拆解；自定义上传图片不套用样例答案）
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleCustomPhotoUpload}
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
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
                className="h-9 px-3.5 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                运行案例 A：内置车间全景样例看图咨询
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[#18181B] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#71717A]" />
                上传自定义图片（测试人工补充）
              </button>
            </div>
          </div>
        )}

        {queryCategory === 'enterprise_fact' && (
          <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-3 text-[12px]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-semibold text-[#18181B]">
                案例 B：虚构清河煤矿 · 2026年8—10月产量窗口试算（前端演示规则隔离模块）
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => runCoalScenario(coalOct, '2026-10-15', 'underground')}
                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                    coalMineType === 'underground' && queryDate >= '2026-07-01'
                      ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium'
                      : 'border-[#E5E5E3] bg-white text-[#71717A]'
                  }`}
                >
                  井工 · 2026第21号令
                </button>
                <button
                  type="button"
                  onClick={() => runCoalScenario(coalOct, '2026-10-15', 'opencast')}
                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                    coalMineType === 'opencast'
                      ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium'
                      : 'border-[#E5E5E3] bg-white text-[#71717A]'
                  }`}
                >
                  改为露天煤矿
                </button>
                <button
                  type="button"
                  onClick={() => runCoalScenario(coalOct, '2025-04-10', 'underground')}
                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                    queryDate < '2026-07-01'
                      ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] font-medium'
                      : 'border-[#E5E5E3] bg-white text-[#71717A]'
                  }`}
                >
                  切回 2025第4号令
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-[#71717A] block">核定年产能（万吨）</span>
                <input
                  type="number"
                  step="0.1"
                  value={coalRatedCap}
                  onChange={(e) => {
                    setCoalRatedCap(Number(e.target.value) || 300);
                    cancelStaleQueryAndClearConclusion();
                  }}
                  className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#71717A] block">8月产量（万吨）</span>
                <input
                  type="text"
                  value={coalAug}
                  onChange={(e) => {
                    setCoalAug(e.target.value);
                    cancelStaleQueryAndClearConclusion();
                  }}
                  className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#71717A] block">9月产量（万吨）</span>
                <input
                  type="text"
                  value={coalSep}
                  onChange={(e) => {
                    setCoalSep(e.target.value);
                    cancelStaleQueryAndClearConclusion();
                  }}
                  className="w-full h-8 px-2 rounded-lg border border-[#E5E5E3] bg-white tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#71717A] block">10月产量（留空=未知）</span>
                <input
                  type="text"
                  value={coalOct}
                  placeholder="未知（严禁按0）"
                  onChange={(e) => {
                    setCoalOct(e.target.value);
                    cancelStaleQueryAndClearConclusion();
                  }}
                  className="w-full h-8 px-2 rounded-lg border border-[#DF5A2B] bg-white tabular-nums"
                />
              </label>
            </div>

            {/* 1-Click Boundary Test Buttons */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[#71717A]">快速验证边界：</span>
              {[
                { label: '10月未知（缺月）', oct: '' },
                { label: '10月=30（合计89.2）', oct: '30' },
                { label: '10月=30.8（正好90.0）', oct: '30.8' },
                { label: '10月=31（合计90.2超阈值）', oct: '31' },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => runCoalScenario(b.oct)}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] tabular-nums cursor-pointer ${
                    coalOct === b.oct
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : 'border-[#E5E5E3] bg-white text-[#18181B] hover:bg-[#EFEFED]'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-4 text-[11.5px] text-[#71717A]">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={coalCaliberVerified}
                  onChange={(e) => {
                    setCoalCaliberVerified(e.target.checked);
                    cancelStaleQueryAndClearConclusion();
                  }}
                  className="accent-[#DF5A2B]"
                />
                产量取值口径已核实
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={coalCapUnchanged}
                  onChange={(e) => {
                    setCoalCapUnchanged(e.target.checked);
                    cancelStaleQueryAndClearConclusion();
                  }}
                  className="accent-[#DF5A2B]"
                />
                期间核定产能未变更
              </label>
            </div>
          </div>
        )}

        {/* Query Input + Execute Button */}
        <div className="flex items-center gap-2">
          <input
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleRunStandardQuery()}
            placeholder="输入法规问题、排查方法问题或具体情景..."
            className="flex-1 h-10 px-3.5 rounded-xl border border-[#E5E5E3] bg-white text-[13px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
          />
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
                        : 'sample_coal_window',
              })
            }
            className="h-10 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] disabled:opacity-50 text-white text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {queryLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>开始查询</span>
          </button>
        </div>
      </div>

      {/* Saved Consultation History Strip */}
      {consultations.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11.5px] text-[#71717A] inline-flex items-center gap-1 shrink-0">
            <History className="w-3.5 h-3.5" /> 咨询历史（不建单）：
          </span>
          {consultations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setActiveConsultationId(c.id);
                setSelectedCandidateIds([]);
              }}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-mono border cursor-pointer ${
                activeConsultation?.id === c.id
                  ? 'border-[#18181B] bg-[#18181B] text-white'
                  : 'border-[#E5E5E3] bg-white text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {c.id} · {c.queryText.slice(0, 10)}…
            </button>
          ))}
        </div>
      )}

      {/* Structured Query Result Card */}
      {activeConsultation && (
        <div className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden divide-y divide-[#E5E5E3]">
          {/* Result Banner */}
          <div className="px-4 py-3 bg-[#FAFAFA] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[11.5px] px-2 py-0.5 rounded bg-white border border-[#E5E5E3] text-[#18181B]">
                {activeConsultation.id}
              </span>
              <span className="text-[11.5px] font-medium text-[#16A34A] bg-[#ECFDF5] px-2 py-0.5 rounded">
                纯查询咨询 · 零建单 · 不改变台账统计
              </span>
            </div>
            <span className="text-[11.5px] text-[#71717A] tabular-nums">
              适用查询日期：{activeConsultation.queryDate}
            </span>
          </div>

          {/* Concise Answer & Scope */}
          <div className="p-4 space-y-2.5">
            <div className="text-[12px] font-semibold text-[#71717A]">简明回答</div>
            <p className="text-[13.5px] text-[#18181B] leading-relaxed font-medium">
              {activeConsultation.conciseAnswer}
            </p>
            <div className="text-[12px] text-[#71717A]">
              适用对象与期间：{activeConsultation.applicableScopeAndPeriod}
            </div>

            {/* Enterprise Archive Lookup Status (Honest Reporting) */}
            <div
              className={`rounded-xl px-3 py-2 text-[12px] flex items-start gap-2 border ${
                activeConsultation.enterpriseLookupStatus === 'conflict'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                  : 'bg-[#F7F7F5] border-[#E5E5E3] text-[#71717A]'
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div>
                <span className="font-medium text-[#18181B]">企业档案联查说明：</span>
                {activeConsultation.enterpriseLookupNote}
              </div>
            </div>
          </div>

          {/* Photo Preview if Photo Consultation */}
          {activeConsultation.evidenceRefs.some((e) => e.url) && (
            <div className="p-4 space-y-2">
              <div className="text-[12px] font-semibold text-[#18181B]">咨询关联照片证据</div>
              {activeConsultation.evidenceRefs
                .filter((e) => e.url)
                .map((ev) => (
                  <div key={ev.id} className="rounded-xl border border-[#E5E5E3] overflow-hidden bg-[#18181B]">
                    <div className="relative aspect-[16/9] max-h-[300px] mx-auto">
                      <img src={ev.url} alt={ev.label} className="w-full h-full object-cover" />
                      {ev.isDemoSample &&
                        SAMPLE_PHOTO_BOXES.map((b) => (
                          <div
                            key={b.id}
                            style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }}
                            className="absolute border-2 border-[#DF5A2B] rounded pointer-events-none"
                          >
                            <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[#DF5A2B] text-white text-[10px] whitespace-nowrap">
                              {b.label}
                            </span>
                          </div>
                        ))}
                    </div>
                    <div className="px-3 py-2 bg-[#FAFAFA] text-[11.5px] text-[#71717A]">
                      {ev.label} — {ev.sourceNote}
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* Case B Coal Boundary Calculation Breakdown */}
          {activeConsultation.coalEvaluation && (
            <div className="p-4 space-y-2.5 bg-[#FAFAFA]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[12.5px] font-semibold text-[#18181B]">
                  核查窗口计算过程与版本口径（{activeConsultation.coalEvaluation.windowLabel}）
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                    activeConsultation.coalEvaluation.status === 'exceeds_threshold'
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : activeConsultation.coalEvaluation.status === 'missing_data' ||
                          activeConsultation.coalEvaluation.status === 'rule_not_applicable'
                        ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                        : 'bg-[#ECFDF5] text-[#16A34A]'
                  }`}
                >
                  {activeConsultation.coalEvaluation.status === 'exceeds_threshold'
                    ? '超过本窗口阈值 · 建议专业复核'
                    : activeConsultation.coalEvaluation.status === 'at_threshold'
                      ? '正好等于阈值 · 未超过'
                      : activeConsultation.coalEvaluation.status === 'within_threshold'
                        ? '未超过本窗口阈值'
                        : activeConsultation.coalEvaluation.status === 'rule_not_applicable'
                          ? '该条款不适用于露天煤矿'
                          : '缺月待补 · 严禁按零或直接判重'}
                </span>
              </div>
              <div className="rounded-xl bg-white border border-[#E5E5E3] p-3 space-y-1 text-[12px] text-[#18181B] tabular-nums">
                {activeConsultation.coalEvaluation.calculationSteps.map((s, i) => (
                  <div key={i}>{s}</div>
                ))}
              </div>
              <div className="text-[11.5px] text-[#71717A]">
                数据来源：{activeConsultation.coalEvaluation.dataSources.join(' ｜ ')}
              </div>
              <div className="text-[11.5px] text-[#DF5A2B] bg-[#FFF4F0] rounded-lg px-3 py-1.5">
                适用边界：{activeConsultation.coalEvaluation.scopeBoundaryNote}
              </div>
            </div>
          )}

          {/* Bound Legal Citations (Click -> POST /api/v1/search/detail) */}
          <div className="p-4 space-y-2">
            <div className="text-[12px] font-semibold text-[#18181B]">依据及原文位置</div>
            {activeConsultation.citations.length === 0 ? (
              <div className="text-[12px] text-[#71717A] flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-[#DF5A2B]" />
                待核：未匹配到明确法规条文，系统不编造依据。
              </div>
            ) : (
              <div className="space-y-2">
                {activeConsultation.citations.map((cit) => (
                  <div
                    key={cit.ref}
                    className="rounded-xl border border-[#E5E5E3] p-3 flex items-start justify-between gap-3 bg-[#FAFAFA]"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium ${KIND_TAG[cit.kind]?.cls}`}>
                          {KIND_TAG[cit.kind]?.label}
                        </span>
                        <span className="font-mono text-[11px] text-[#71717A]">{cit.code}</span>
                        <span className="text-[11px] text-[#16A34A]">{cit.versionLabel}</span>
                      </div>
                      <div className="text-[13px] font-medium text-[#18181B]">{cit.title}</div>
                      <div className="text-[11.5px] text-[#71717A]">原文位置：{cit.originalLocation}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void openKnowledgeCitation(cit.snapshot, cit.ref, activeConsultation.queryText)}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12px] font-medium text-[#DF5A2B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      回看原文
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Known Facts vs System Inference vs Missing Conditions */}
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[#18181B]">已知事实 / 制度 / 推测区分</div>
              <div className="space-y-1.5">
                {activeConsultation.knownFacts.map((f) => (
                  <div key={f.id} className="rounded-lg border border-[#E5E5E3] p-2.5 text-[12px] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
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
                      <span className="text-[10.5px] text-[#A1A1AA]">{f.sourceLabel}</span>
                    </div>
                    <div className="text-[#18181B] leading-relaxed">{f.text}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[#B91C1C]">尚缺条件（只追问会改变判断的缺失事实）</div>
              <div className="space-y-1.5">
                {activeConsultation.missingConditions.length === 0 ? (
                  <div className="text-[12px] text-[#71717A]">当前问题关键条件完整。</div>
                ) : (
                  activeConsultation.missingConditions.map((m, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] p-2.5 text-[12px] text-[#B91C1C] leading-relaxed"
                    >
                      {i + 1}. {m}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Pre-Inspection Checklist (For Method / Law queries — NEVER counted as confirmed hazards!) */}
          {activeConsultation.preCheckList.length > 0 && (
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                  <CheckSquare className="w-4 h-4 text-[#DF5A2B]" />
                  待查项目清单（仅用于查前准备，不统计为已发现隐患）
                </div>
                <span className="text-[11px] text-[#71717A] tabular-nums">
                  已勾选 {activeConsultation.preCheckList.filter((i) => i.checked).length} /{' '}
                  {activeConsultation.preCheckList.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {activeConsultation.preCheckList.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => togglePreCheckItem(activeConsultation.id, item.id)}
                    className="w-full text-left flex items-start gap-2.5 p-2.5 rounded-lg border border-[#E5E5E3] hover:bg-[#FAFAFA] text-[12.5px] cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        item.checked ? 'bg-[#18181B] text-white' : 'border border-[#D4D4D2] bg-white'
                      }`}
                    >
                      {item.checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#F3F3F1] text-[10.5px] text-[#71717A] shrink-0">
                      {item.category}
                    </span>
                    <span className={item.checked ? 'line-through text-[#71717A]' : 'text-[#18181B]'}>
                      {item.text}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Inspection Methods + On-Demand Collapsible Cases/Pitfalls/Advice */}
          <div className="p-4 space-y-2.5">
            {activeConsultation.inspectionMethods.length > 0 && (
              <div className="space-y-1">
                <div className="text-[12px] font-semibold text-[#18181B]">排查方法</div>
                {activeConsultation.inspectionMethods.map((m, i) => (
                  <div key={i} className="text-[12.5px] text-[#71717A] leading-relaxed">
                    {i + 1}. {m}
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowOptionalSections(!showOptionalSections)}
              className="text-[12px] font-medium text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-1 cursor-pointer"
            >
              {showOptionalSections ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {showOptionalSections ? '收起' : '按需展开'}：解释性案例、易错点、整改与复查建议
            </button>

            {showOptionalSections && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-[12px]">
                <div className="rounded-xl border border-[#E5E5E3] p-3 space-y-1">
                  <div className="font-semibold text-[#DF5A2B]">易错点提示</div>
                  {activeConsultation.pitfalls.map((p, i) => (
                    <div key={i} className="text-[#18181B] leading-relaxed">
                      • {p}
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#E5E5E3] p-3 space-y-1">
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
                <div className="rounded-xl border border-[#E5E5E3] p-3 space-y-1">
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
          <div className="p-4 bg-[#FAFAFA] space-y-3">
            {activeConsultation.candidateFindings.length > 0 && (
              <div className="space-y-2">
                <div className="text-[12.5px] font-semibold text-[#18181B]">
                  可选转为检查事项的候选线索（每项单独绑定依据；转入后均为“待核实草稿”，不会自动变为已确认事实）
                </div>
                {activeConsultation.candidateFindings.map((cand) => {
                  const checked = selectedCandidateIds.includes(cand.id);
                  return (
                    <div
                      key={cand.id}
                      onClick={() => toggleCandidateSelection(cand.id)}
                      className={`rounded-xl border p-3 flex items-start gap-2.5 cursor-pointer transition-colors ${
                        checked ? 'border-[#DF5A2B] bg-[#FFF4F0]/50' : 'border-[#E5E5E3] bg-white hover:bg-[#F7F7F5]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                          checked ? 'bg-[#DF5A2B] text-white' : 'border border-[#D4D4D2] bg-white'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </span>
                      <div className="flex-1 min-w-0 space-y-1 text-[12px]">
                        <div className="font-semibold text-[#18181B]">{cand.title}</div>
                        <div className="text-[#71717A]">
                          绑定依据：{cand.boundRef ? `${cand.boundRef.code} · ${cand.boundRef.title}` : '待核（无依据）'}
                        </div>
                        <div className="text-[#B91C1C]">
                          未决缺口：{cand.missingConditions.join('；')}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <span className="text-[11.5px] text-[#71717A]">
                仅当您主动点击右侧按钮时，才带入来源咨询号 <span className="font-mono">{activeConsultation.id}</span> 创建录入草稿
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
                className="h-9 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>
                  {activeConsultation.candidateFindings.length > 0
                    ? `将选定线索转为检查事项（${selectedCandidateIds.length || activeConsultation.candidateFindings.length}项）`
                    : '将本次咨询转为检查草稿'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
