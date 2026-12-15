import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Columns2,
  FilePlus2,
  GitBranch,
  MapPin,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { isHypotheticalPrompt } from '../services/mockDomainService';
import { ENTERPRISE_MAP_PROFILES } from '../data/enterpriseMapDemoData';
import type { DraftItem, InspectionCase, IntakeDraft } from '../types';

interface CopilotThreadEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  isHypothetical?: boolean;
  preservedFactCount?: number;
  citation?: {
    snapshot: string;
    ref: string;
    code: string;
    title: string;
    versionLabel: string;
  };
  suggestedPendingItem?: {
    title: string;
    description: string;
    missingConditions: string[];
    zoneId?: string;
    specialtyName?: string;
    commonCauseNote?: string;
  };
}

interface ParsedSupplementPreview {
  rawText: string;
  sourceLabel: string;
  timeHint?: string;
  stationHint?: string;
  item: DraftItem;
  diffSummary: string;
}

interface Props {
  mode: 'draft' | 'case';
  draft?: IntakeDraft | null;
  targetCase?: InspectionCase | null;
  children: React.ReactNode;
}

function nowTimeStr(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseFieldSupplementToPreview(
  rawText: string,
  draft: IntakeDraft,
): ParsedSupplementPreview {
  const trimmed = rawText.trim();
  const timeMatch = trimmed.match(/([今昨明]?天?[上下午早晚]?[0-9一二三四五六七八九十两]+点半?|[0-2]?\d:[0-5]\d)/);
  const stationMatch = trimmed.match(/(#?\s*[0-9一二三四五六七八九十]+\s*号?\s*工位|[0-9]+号车间|D-02|R-101)/i);
  const timeHint = timeMatch?.[1];
  const stationHint = stationMatch?.[1]?.replace(/\s+/g, '');
  const isDust = /积尘|粉尘|除尘|抛光/.test(trimmed);
  const title = stationHint
    ? `${stationHint}${isDust ? '发现粉尘积尘（口述补录·待核实）' : '补充现场发现（口述补录·待核实）'}`
    : `${trimmed.slice(0, 26)}${trimmed.length > 26 ? '…' : ''}（待核实）`;

  const descriptionParts = [trimmed];
  if (timeHint) descriptionParts.push(`发现时间线索：${timeHint}`);
  descriptionParts.push('来源：现场口述/文字增量补录，仅作待核查线索登记，未改动原单已有照片与手工填写项。');

  const item: DraftItem = {
    tempId: `tmp-supp-${Date.now()}`,
    title,
    description: descriptionParts.join('；'),
    entryMode: 'suspected',
    adopted: true,
    initialVerificationStatus: 'pending_verification',
    proposedSeverity: 'undetermined',
    verifiedFacts: [],
    inferredHints: [
      isDust
        ? '关联提示（待核实）：若涉及可燃性粉尘爆炸危险场所且共用除尘系统，需另行核实 D-02 压差与支管风速，不可直接认定重大隐患或共因。'
        : '口述/文字补充线索，需结合现场照片或测量记录核实后定性。',
    ],
    missingConditions: isDust
      ? ['待补拍该工位积尘近景及清扫记录', '待实测对应吸风口风速与除尘器压差']
      : ['待补充现场照片或核实依据'],
    lawRef: isDust
      ? {
          snapshot: 'snap-2026-12-12-v2',
          ref: 'ref/std-dust-11',
          code: 'MEM-10-2023-ART11',
          title: '《工贸企业重大事故隐患判定标准》第十一条（粉尘爆炸危险场所）',
          versionLabel: '应急管理部令第10号 · 2023-05-15起施行',
        }
      : null,
    manualBasisText: '',
    confirmerName: '',
    findingSource: '口述/文字增量补录',
    ownerName: draft.responsibleContact,
    rectificationRequirement: '核实事实后再确定整改要求与期限',
    dueDate: '2026-12-18',
    recheckMode: draft.industry === 'coal' ? 'record_audit' : 'photo_field',
    evidenceLinks: [],
    zoneId: isDust && draft.enterpriseId === 'ent-huasheng-demo' ? 'zn-hs-2' : draft.zoneId,
  };

  return {
    rawText: trimmed,
    sourceLabel: '口述/文字增量补录',
    timeHint,
    stationHint,
    item,
    diffSummary: `追加 1 项待核查发现「${title}」（保留原单全部照片与既有分项）`,
  };
}

/**
 * Dual-Perspective Collaborative Workspace:
 * - Process Perspective (流程视角 72% / 28%): Form / Case review primary + lightweight missing-item & dictation copilot rail.
 * - Assistant Perspective (助手视角 40% / 60%): Object-bound continuous discussion & hypothetical analysis + live preview / topology / basis tabs.
 *
 * Guarantees:
 * - Switching perspectives preserves `copilotInputText` & all unsaved edits without creating records or changing verification status.
 * - Hypothetical prompts ("假如...") NEVER alter field fact count or draft items.
 * - Incremental supplements append via `appendDraftPatch` onto the SAME draft ID and remain undoable without wiping manual edits.
 */
export const DualPerspectiveWorkspace: React.FC<Props> = ({
  mode,
  draft,
  targetCase,
  children,
}) => {
  const {
    workspacePerspective,
    setWorkspacePerspective,
    copilotInputText,
    setCopilotInputText,
    appendDraftPatch,
    undoDraftPatch,
    openKnowledgeCitation,
    openEnterpriseMap,
    startAgentTask,
    d02CauseState,
    showToast,
  } = useApp();

  const objectId = mode === 'draft' ? draft?.id || 'no-draft' : targetCase?.id || 'no-case';
  const enterpriseId = mode === 'draft' ? draft?.enterpriseId || '' : targetCase?.enterpriseId || '';
  const enterpriseName =
    mode === 'draft'
      ? draft?.enterpriseName || '待选择检查企业'
      : targetCase?.enterpriseName || '未关联企业';
  const areaOrUnit =
    mode === 'draft' ? draft?.areaOrUnit || '待填检查区域' : targetCase?.areaOrUnit || '';
  const itemsCount = mode === 'draft' ? draft?.items.length || 0 : targetCase?.items.length || 0;
  const evidenceCount =
    mode === 'draft' ? draft?.evidencePool.length || 0 : targetCase?.evidencePool.length || 0;

  const [parsedPreview, setParsedPreview] = useState<ParsedSupplementPreview | null>(null);
  const [hypotheticalGuardNote, setHypotheticalGuardNote] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'preview' | 'topology' | 'basis'>('preview');
  const [threadsByObject, setThreadsByObject] = useState<Record<string, CopilotThreadEntry[]>>({});

  const activeThread = threadsByObject[objectId] || [];

  const matchedMapProfile = useMemo(
    () => ENTERPRISE_MAP_PROFILES.find((p) => p.enterpriseId === enterpriseId) || null,
    [enterpriseId],
  );

  // Aggregate missing info/conditions ONLY for the active draft/case
  const missingPrompts = useMemo(() => {
    const list: string[] = [];
    if (mode === 'draft' && draft) {
      if (!draft.enterpriseId) list.push('尚未选择检查企业（提交前必填）');
      if (draft.evidencePool.length === 0) list.push('本单尚未上传现场照片或台账凭证');
      draft.items.forEach((it, idx) => {
        if (it.adopted && !it.title.trim()) list.push(`第 #${idx + 1} 项尚未填写发现标题`);
        if (it.adopted && it.missingConditions.length > 0) {
          list.push(`#${idx + 1} 待补：${it.missingConditions[0]}`);
        }
      });
    } else if (mode === 'case' && targetCase) {
      targetCase.items.forEach((it) => {
        if (
          (it.verificationStatus === 'pending_verification' ||
            it.verificationStatus === 'needs_evidence') &&
          it.missingConditions.length > 0
        ) {
          list.push(`${it.id} 待补：${it.missingConditions[0]}`);
        }
      });
    }
    return list;
  }, [mode, draft, targetCase]);

  const activeItemsCitations = useMemo(() => {
    const out: { title: string; snapshot: string; ref: string; versionLabel: string }[] = [];
    const seen = new Set<string>();
    const list = mode === 'draft' ? draft?.items || [] : targetCase?.items || [];
    for (const it of list) {
      const refObj = it.lawRef;
      if (refObj && !seen.has(refObj.ref)) {
        seen.add(refObj.ref);
        out.push({
          title: refObj.title,
          snapshot: refObj.snapshot,
          ref: refObj.ref,
          versionLabel: refObj.versionLabel,
        });
      }
    }
    return out;
  }, [mode, draft, targetCase]);

  const handleParseProcessSupplement = (overrideText?: string) => {
    const text = (overrideText ?? copilotInputText).trim();
    if (!text) return;
    if (isHypotheticalPrompt(text)) {
      setParsedPreview(null);
      setHypotheticalGuardNote(
        `检测到假设情景推演（「${text}」），系统已阻止将其写入当前单据；如需对比推演请切换至「助手视角」，现场发现数保持 ${itemsCount} 项不变。`,
      );
      return;
    }
    setHypotheticalGuardNote(null);
    if (mode === 'draft' && draft) {
      const preview = parseFieldSupplementToPreview(text, draft);
      setParsedPreview(preview);
    } else {
      void startAgentTask({
        userRequest: text,
        industry: targetCase?.industry,
        enterpriseId: targetCase?.enterpriseId,
        specialtyName: targetCase?.specialtyName,
        caseId: targetCase?.id,
      });
    }
  };

  const handleApplyParsedPreview = () => {
    if (!parsedPreview || mode !== 'draft' || !draft) return;
    const res = appendDraftPatch({
      sourceLabel: parsedPreview.sourceLabel,
      diffSummary: parsedPreview.diffSummary,
      targetEnterpriseId: draft.enterpriseId || undefined,
      newItems: [parsedPreview.item],
    });
    if (res.ok) {
      setParsedPreview(null);
      setCopilotInputText('');
    }
  };

  const handleSendAssistantMessage = (overrideText?: string) => {
    const text = (overrideText ?? copilotInputText).trim();
    if (!text) return;
    const ts = nowTimeStr();
    const userMsg: CopilotThreadEntry = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      createdAt: ts,
    };

    const hypothetical = isHypotheticalPrompt(text);
    const mentionsD02 = /D-02|除尘|风压|压差|共因|积尘|支管/i.test(text);

    let replyMsg: CopilotThreadEntry;
    if (hypothetical) {
      replyMsg = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        createdAt: ts,
        isHypothetical: true,
        preservedFactCount: itemsCount,
        text: `【仅假设情景推演 · 未改动现场记录】按您假设的“${text}”进行推演：即使某单工位暂未见积尘，仍需核查其余工位积尘成因与共享除尘支管风速平衡；该推演不计入企业现场已核实事实，当前单据（${objectId}）的现场发现数仍保持 ${itemsCount} 项不变。`,
        citation: {
          snapshot: 'snap-2026-12-12-v2',
          ref: 'ref/std-dust-11',
          code: 'MEM-10-2023-ART11',
          title: '《工贸企业重大事故隐患判定标准》第十一条',
          versionLabel: '应急管理部令第10号 · 现行有效',
        },
      };
    } else if (mentionsD02) {
      replyMsg = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        createdAt: ts,
        text: `围绕当前对象（${enterpriseName} · ${areaOrUnit}），建议将“D-02 集中除尘器压差与 #1-#3 支管吸风口风速实测”作为待核查排查项补入本单。注意：补入待核查项不会自动确认 D-02 共因关联，共因仍需专业人员凭实测数据人工确认。`,
        citation: {
          snapshot: 'snap-2026-12-12-v2',
          ref: 'ref/std-dust-11',
          code: 'MEM-10-2023-ART11',
          title: '《工贸企业重大事故隐患判定标准》第十一条（涉爆粉尘除尘系统）',
          versionLabel: '应急管理部令第10号 · 现行有效',
        },
        suggestedPendingItem: {
          title: '核查 D-02 集中除尘器压差表及 #1-#3 支管吸风口风速（待实测）',
          description:
            '针对多工位积尘线索开展共用除尘设施压差与风速核查；补入本单后保持待核查状态，不自动确认 D-02 共因关联或重大隐患。',
          missingConditions: [
            '待实测 D-02 滤筒压差及 #1-#3 支管吸风口风速',
            'D-02 共因关联仍待专业人员现场确认',
          ],
          zoneId: enterpriseId === 'ent-huasheng-demo' ? 'zn-hs-d02' : undefined,
          specialtyName: '粉尘涉爆',
          commonCauseNote: `当前 D-02 共因状态：${
            d02CauseState === 'confirmed'
              ? '专业已确认'
              : d02CauseState === 'rejected'
                ? '已否定'
                : 'AI 建议待核（未确认）'
          }`,
        },
      };
    } else {
      replyMsg = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        createdAt: ts,
        text: `已围绕「${enterpriseName} · ${objectId}」记录您的排查讨论。当前单据含 ${itemsCount} 项发现、${evidenceCount} 份证据；如需将新发现补录至本单，可切回「流程视角」解析为增量预览，或点击下方发起连续任务生成核查表。`,
      };
    }

    setThreadsByObject((prev) => ({
      ...prev,
      [objectId]: [...(prev[objectId] || []), userMsg, replyMsg],
    }));
    setCopilotInputText('');
  };

  const handleBringSuggestionIntoDraft = (
    suggestion: NonNullable<CopilotThreadEntry['suggestedPendingItem']>,
    citation?: CopilotThreadEntry['citation'],
  ) => {
    if (mode !== 'draft' || !draft) {
      showToast('当前为已提交检查单，已支持在任务区继续跟进');
      return;
    }
    const nextItem: DraftItem = {
      tempId: `tmp-asst-${Date.now()}`,
      title: suggestion.title,
      description: suggestion.description,
      entryMode: 'suspected',
      adopted: true,
      initialVerificationStatus: 'pending_verification',
      proposedSeverity: 'undetermined',
      verifiedFacts: [],
      inferredHints: ['助手排查建议（待现场实测 · 共因仍未确认）'],
      missingConditions: suggestion.missingConditions,
      lawRef: citation || null,
      manualBasisText: '',
      confirmerName: '',
      findingSource: '助手视角建议补回本单',
      ownerName: draft.responsibleContact,
      rectificationRequirement: '实测核实后再决定整改方案与共因归属',
      dueDate: '2026-12-19',
      recheckMode: 'record_audit',
      evidenceLinks: [],
      zoneId: suggestion.zoneId || draft.zoneId,
    };
    appendDraftPatch({
      sourceLabel: '助手视角排查建议',
      diffSummary: `新增待核查项「${suggestion.title}」（保持同一草稿 ${draft.id}，共因仍未确认）`,
      targetEnterpriseId: draft.enterpriseId || undefined,
      newItems: [nextItem],
    });
  };

  // If no draft/case is active yet (e.g. entry mode chooser on Intake), render children directly without split chrome
  if ((mode === 'draft' && !draft) || (mode === 'case' && !targetCase)) {
    return <div className="h-full overflow-y-auto bg-[#F7F7F5]">{children}</div>;
  }

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-[#F7F7F5]">
      {/* Persistent Top Context & Perspective Switcher Bar (Never hides across perspectives!) */}
      <div className="bg-white border-b border-[#E5E5E3] px-5 py-2.5 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2 text-[13px] min-w-0 flex-wrap">
          <span className="px-2 py-0.5 rounded bg-[#18181B] text-white font-mono text-[12px]">
            {objectId}
          </span>
          <span className="font-semibold text-[#18181B] truncate max-w-[240px]">
            {enterpriseName}
          </span>
          <span className="text-[#D4D4D2]">/</span>
          <span className="text-[#52525B] truncate max-w-[200px]">{areaOrUnit}</span>
          <span
            data-testid="active-fact-count"
            className="px-2 py-0.5 rounded bg-[#F7F7F5] border border-[#E5E5E3] text-[#18181B] text-[12px] tabular-nums"
          >
            现场发现 {itemsCount} 项 · 证据 {evidenceCount} 份
          </span>
          <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[12px] font-medium">
            {mode === 'draft' ? '草稿填写中' : '逐项核查中'}
          </span>
        </div>

        {/* Perspective Switcher: 流程视角 (72/28) ↔ 助手视角 (40/60) */}
        <div className="inline-flex items-center rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-1 shrink-0">
          <button
            type="button"
            onClick={() => setWorkspacePerspective('process')}
            className={`px-3 py-1 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              workspacePerspective === 'process'
                ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                : 'text-[#52525B] hover:text-[#18181B]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            流程视角（单据优先）
          </button>
          <button
            type="button"
            onClick={() => setWorkspacePerspective('assistant')}
            className={`px-3 py-1 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              workspacePerspective === 'assistant'
                ? 'bg-white text-[#DF5A2B] border border-[#E5E5E3]'
                : 'text-[#52525B] hover:text-[#18181B]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            助手视角（对话推演）
          </button>
        </div>
      </div>

      {/* ==================== PERSPECTIVE 1: 流程视角 (72% Left Form/Case + 28% Right Copilot) ==================== */}
      {workspacePerspective === 'process' ? (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left 72%: Primary Intake Form or Per-Item Case Review */}
          <div className="flex-1 xl:w-[72%] min-w-0 overflow-y-auto">{children}</div>

          {/* Right 28%: Context-Bound Lightweight Copilot Rail */}
          <aside className="hidden lg:flex w-[320px] xl:w-[28%] xl:min-w-[320px] xl:max-w-[400px] shrink-0 border-l border-[#E5E5E3] bg-white flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2">
              <div className="text-[13.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#DF5A2B]" />
                当前单据协办助手
              </div>
              <span className="text-[11.5px] text-[#71717A]">不覆盖已有填写</span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[13px]">
              {/* 1. Missing Info & Evidence Prompts */}
              <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-2">
                <div className="text-[12.5px] font-semibold text-[#18181B]">
                  本单缺项与证据提醒（{missingPrompts.length}）
                </div>
                {missingPrompts.length === 0 ? (
                  <div className="text-[12px] text-[#15803D] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> 当前必填对象与主要证据已齐备
                  </div>
                ) : (
                  <ul className="space-y-1 text-[12px] text-[#52525B]">
                    {missingPrompts.slice(0, 5).map((m, i) => (
                      <li key={i} className="leading-snug">
                        • {m}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 2. Dictation / Text Incremental Supplement Composer */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[#18181B]">
                    {mode === 'draft' ? '口述 / 文字增量补录' : '补充核查说明或追问'}
                  </span>
                  {mode === 'draft' && (
                    <button
                      type="button"
                      onClick={() => {
                        const sample = '今天九点，2 号工位也发现了积尘';
                        setCopilotInputText(sample);
                        handleParseProcessSupplement(sample);
                      }}
                      className="text-[11.5px] text-[#DF5A2B] hover:underline cursor-pointer"
                    >
                      填入示例口述
                    </button>
                  )}
                </div>

                <textarea
                  rows={3}
                  value={copilotInputText}
                  onChange={(e) => setCopilotInputText(e.target.value)}
                  placeholder={
                    mode === 'draft'
                      ? '输入现场口述或文字补录（例：今天九点，2 号工位也发现了积尘）...'
                      : '输入本单核查疑问或补充线索，提交至任务区分析...'
                  }
                  className="w-full p-2.5 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] focus:bg-white text-[13px] text-[#18181B] leading-relaxed resize-none"
                />

                <button
                  type="button"
                  onClick={() => handleParseProcessSupplement()}
                  className="w-full h-9 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#DF5A2B]" />
                  {mode === 'draft' ? '解析为增量补充预览' : '结合本单发起分析'}
                </button>
              </div>

              {/* Hypothetical guard inside Process Perspective */}
              {hypotheticalGuardNote && (
                <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 space-y-2 text-[12.5px] text-[#1D4ED8]">
                  <div className="leading-relaxed">{hypotheticalGuardNote}</div>
                  <button
                    type="button"
                    onClick={() => setWorkspacePerspective('assistant')}
                    className="h-7.5 px-3 rounded-lg bg-[#1D4ED8] text-white text-[12px] font-medium cursor-pointer"
                  >
                    切至助手视角推演（保留输入）→
                  </button>
                </div>
              )}

              {/* Structured Diff Preview Card BEFORE patching into draft */}
              {parsedPreview && mode === 'draft' && draft && (
                <div className="rounded-xl border-2 border-[#DF5A2B] bg-[#FFFBF9] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[11.5px] font-semibold">
                      来源：{parsedPreview.sourceLabel}
                    </span>
                    <span className="text-[11px] text-[#71717A]">追加预览（未写库）</span>
                  </div>
                  <div className="font-semibold text-[#18181B] text-[13px] leading-snug">
                    {parsedPreview.item.title}
                  </div>
                  <div className="text-[12px] text-[#52525B] leading-relaxed">
                    {parsedPreview.item.description}
                  </div>
                  <div className="rounded-lg bg-white border border-[#E5E5E3] px-2.5 py-1.5 text-[11.5px] text-[#71717A]">
                    变更差异：{parsedPreview.diffSummary}
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={handleApplyParsedPreview}
                      className="flex-1 h-8.5 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium cursor-pointer"
                    >
                      补到本单（{draft.id}）
                    </button>
                    <button
                      type="button"
                      onClick={() => setParsedPreview(null)}
                      className="h-8.5 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[#52525B] text-[12.5px] cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Undo of Most Recent Patch */}
              {mode === 'draft' && draft?.patchHistory && draft.patchHistory.length > 0 && (
                <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-1.5">
                  <div className="text-[12px] font-semibold text-[#18181B]">最近一次补录记录</div>
                  <div className="text-[12px] text-[#52525B] leading-snug">
                    {draft.patchHistory[0].sourceLabel}：{draft.patchHistory[0].diffSummary}
                  </div>
                  <button
                    type="button"
                    onClick={() => undoDraftPatch(draft.patchHistory![0].id)}
                    className="h-7.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#FEF2F2] hover:text-[#B91C1C] text-[12px] text-[#52525B] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> 撤销最近回填（保留手工编辑）
                  </button>
                </div>
              )}

              {/* 3. Explicit Action Shortcuts (View Basis / Escalate to Specialist) */}
              <div className="pt-2 border-t border-[#E5E5E3] space-y-2">
                <div className="text-[12px] font-semibold text-[#71717A]">快捷协办动作</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {activeItemsCitations[0] && (
                    <button
                      type="button"
                      onClick={() =>
                        void openKnowledgeCitation(
                          activeItemsCitations[0].snapshot,
                          activeItemsCitations[0].ref,
                          activeItemsCitations[0].title,
                        )
                      }
                      className="h-8.5 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] text-[#18181B] inline-flex items-center justify-between cursor-pointer"
                    >
                      <span className="truncate">查看依据：{activeItemsCitations[0].title.slice(0, 14)}…</span>
                      <BookOpen className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void startAgentTask({
                        userRequest: `交专业人员核实：针对 ${enterpriseName}（${areaOrUnit}，单号 ${objectId}）核对缺失证据与适用法规`,
                        industry: mode === 'draft' ? draft?.industry : targetCase?.industry,
                        enterpriseId: enterpriseId || undefined,
                        specialtyName:
                          mode === 'draft' ? draft?.specialtyName : targetCase?.specialtyName,
                        caseId: mode === 'case' ? targetCase?.id : undefined,
                      })
                    }
                    className="h-8.5 px-3 rounded-lg border border-[#F5D0C5] bg-[#FFF4F0] hover:bg-[#FDE8E0] text-[12.5px] text-[#DF5A2B] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    交专业人员核实（发任务区）
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        /* ==================== PERSPECTIVE 2: 助手视角 (40% Left Continuous Discussion + 60% Right Contextual Views) ==================== */
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left 40%: Continuous Discussion & Hypothetical Analysis */}
          <section className="w-full lg:w-[40%] lg:min-w-[360px] shrink-0 border-r border-[#E5E5E3] bg-white flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between gap-2">
              <div className="text-[13.5px] font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-[#DF5A2B]" />
                绑定单据连续讨论（{objectId}）
              </div>
              <span className="text-[11.5px] text-[#71717A]">假设推演不改现场事实</span>
            </div>

            {/* Thread Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[13px]">
              {activeThread.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D4D4D2] bg-[#FAFAFA] p-4 space-y-2.5 text-[12.5px] text-[#52525B]">
                  <div className="font-semibold text-[#18181B]">
                    围绕「{enterpriseName} · {areaOrUnit}」开展情景推演与排查核对
                  </div>
                  <p className="leading-relaxed">
                    在此进行“假如……”条件假设推演时，仅更新分析结论，绝不改动当前单据的现场事实数；若需把某项排查建议补回原草稿，须由您显式点击按钮采纳。
                  </p>
                  <div className="flex flex-col gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSendAssistantMessage('假如 3 号工位没有积尘呢？')}
                      className="text-left px-3 py-2 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[#18181B] cursor-pointer"
                    >
                      试试假设推演：假如 3 号工位没有积尘呢？
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSendAssistantMessage('给出 D-02 集中除尘风速与压差排查建议，便于补回本单')
                      }
                      className="text-left px-3 py-2 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[#18181B] cursor-pointer"
                    >
                      获取排查建议：D-02 集中除尘风速与压差排查建议
                    </button>
                  </div>
                </div>
              ) : (
                activeThread.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3.5 space-y-2 ${
                      msg.role === 'user'
                        ? 'bg-[#18181B] text-white ml-6'
                        : 'bg-[#FAFAFA] border border-[#E5E5E3] text-[#18181B] mr-2'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] opacity-75">
                      <span>{msg.role === 'user' ? '我的提问' : '业务助手分析'}</span>
                      <span className="tabular-nums">{msg.createdAt}</span>
                    </div>

                    {msg.isHypothetical && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] text-[11.5px] font-semibold">
                          假设推演（仅分析 · 非现场事实）
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E5E5E3] text-[#52525B] text-[11.5px] tabular-nums">
                          现场发现数不变：{msg.preservedFactCount} 项
                        </span>
                      </div>
                    )}

                    <div className="leading-relaxed">{msg.text}</div>

                    {msg.citation && (
                      <button
                        type="button"
                        onClick={() =>
                          void openKnowledgeCitation(
                            msg.citation!.snapshot,
                            msg.citation!.ref,
                            msg.citation!.title,
                          )
                        }
                        className="w-full text-left px-2.5 py-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:border-[#DF5A2B] text-[12px] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate text-[#18181B]">{msg.citation.title}</span>
                        <BookOpen className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0" />
                      </button>
                    )}

                    {msg.suggestedPendingItem && (
                      <div className="rounded-lg border border-[#F5D0C5] bg-[#FFFBF9] p-3 space-y-2">
                        <div className="text-[12.5px] font-semibold text-[#18181B]">
                          可带回本单的待核查建议：{msg.suggestedPendingItem.title}
                        </div>
                        {msg.suggestedPendingItem.commonCauseNote && (
                          <div className="text-[11.5px] text-[#B91C1C]">
                            {msg.suggestedPendingItem.commonCauseNote}
                          </div>
                        )}
                        {mode === 'draft' && draft && (
                          <button
                            type="button"
                            onClick={() =>
                              handleBringSuggestionIntoDraft(
                                msg.suggestedPendingItem!,
                                msg.citation,
                              )
                            }
                            className="w-full h-8.5 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <FilePlus2 className="w-3.5 h-3.5" />
                            加入待核查（补回本单 {draft.id}）
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Shared Composer (Preserves copilotInputText seamlessly across perspectives!) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendAssistantMessage();
              }}
              className="p-3.5 border-t border-[#E5E5E3] bg-[#FAFAFA] space-y-2"
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleSendAssistantMessage('假如 3 号工位没有积尘呢？')}
                  className="px-2 py-0.5 rounded bg-white border border-[#E5E5E3] hover:border-[#DF5A2B] text-[11.5px] text-[#52525B] cursor-pointer"
                >
                  假设：3号工位无积尘
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSendAssistantMessage('给出 D-02 集中除尘风速与压差排查建议')
                  }
                  className="px-2 py-0.5 rounded bg-white border border-[#E5E5E3] hover:border-[#DF5A2B] text-[11.5px] text-[#52525B] cursor-pointer"
                >
                  D-02 排查建议
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={copilotInputText}
                  onChange={(e) => setCopilotInputText(e.target.value)}
                  placeholder="继续追问、开展“假如...”推演或请求排查建议..."
                  className="flex-1 h-10 px-3 rounded-xl border border-[#E5E5E3] bg-white text-[13px]"
                />
                <button
                  type="submit"
                  className="h-10 px-3.5 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" /> 发送
                </button>
              </div>
            </form>
          </section>

          {/* Right 60%: Contextual Reference & Live Preview Tabs */}
          <section className="hidden lg:flex flex-1 min-w-0 flex-col overflow-hidden bg-[#F7F7F5]">
            <div className="px-5 py-2.5 border-b border-[#E5E5E3] bg-white flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1">
                {(
                  [
                    { k: 'preview', label: mode === 'draft' ? '当前草稿实时预览' : '当前检查单预览', icon: ClipboardList },
                    { k: 'topology', label: '系统关联与共因状态', icon: GitBranch },
                    { k: 'basis', label: `依据与待补条件（${activeItemsCitations.length}）`, icon: BookOpen },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.k}
                      type="button"
                      onClick={() => setRightTab(t.k)}
                      className={`px-3 py-1.5 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        rightTab === t.k
                          ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                          : 'text-[#52525B] hover:bg-[#F7F7F5]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setWorkspacePerspective('process')}
                className="text-[12.5px] text-[#DF5A2B] hover:underline font-medium cursor-pointer"
              >
                切回流程视角编辑 →
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {rightTab === 'preview' && (
                <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap border-b border-[#E5E5E3] pb-3.5">
                    <div>
                      <div className="font-mono text-[12px] text-[#71717A]">{objectId}</div>
                      <div className="text-[17px] font-semibold text-[#18181B] mt-0.5">
                        {enterpriseName} · {areaOrUnit}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#F7F7F5] border border-[#E5E5E3] text-[12.5px] font-medium text-[#18181B] tabular-nums">
                      当前共 {itemsCount} 项发现 · {evidenceCount} 份证据
                    </span>
                  </div>

                  {/* Live Items List */}
                  <div className="space-y-2.5">
                    {(mode === 'draft' ? draft?.items || [] : targetCase?.items || []).map(
                      (it, idx) => {
                        const key = 'tempId' in it ? it.tempId : it.id;
                        const statusLabel =
                          'initialVerificationStatus' in it
                            ? it.initialVerificationStatus === 'confirmed'
                              ? '确认成立'
                              : '待核查'
                            : it.verificationStatus === 'confirmed'
                              ? '确认成立'
                              : it.verificationStatus === 'excluded'
                                ? '已排除'
                                : '待核查';
                        const patchLabel = 'patchSourceLabel' in it ? it.patchSourceLabel : undefined;
                        return (
                          <div
                            key={key}
                            className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3.5 space-y-1.5 text-[13px]"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-[12px] font-semibold text-[#18181B]">
                                  #{idx + 1}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[11.5px] font-medium">
                                  {statusLabel}
                                </span>
                                {patchLabel && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-[#F5D0C5] text-[#DF5A2B] text-[11.5px]">
                                    来源：{patchLabel}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="font-semibold text-[#18181B]">
                              {it.title || '（未填标题）'}
                            </div>
                            {it.description && (
                              <div className="text-[12.5px] text-[#52525B] leading-relaxed">
                                {it.description}
                              </div>
                            )}
                            {it.missingConditions.length > 0 && (
                              <div className="text-[12px] text-[#B91C1C]">
                                待补条件：{it.missingConditions.join('；')}
                              </div>
                            )}
                          </div>
                        );
                      },
                    )}
                  </div>
                </div>
              )}

              {rightTab === 'topology' && (
                <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4 text-[13px]">
                  {matchedMapProfile ? (
                    <>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <div className="text-[15.5px] font-semibold text-[#18181B]">
                            {matchedMapProfile.enterpriseName} · 系统关联与共因状态
                          </div>
                          <div className="text-[12.5px] text-[#71717A] mt-0.5">
                            与企业隐患地图实时共用同一份核实状态
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEnterpriseMap(matchedMapProfile.id, 'topology')}
                          className="h-8.5 px-3 rounded-lg border border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B] text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5" /> 打开完整企业地图
                        </button>
                      </div>

                      {matchedMapProfile.id === 'map-huasheng' && (
                        <div className="rounded-xl border border-[#F5D0C5] bg-[#FFFBF9] p-3.5 space-y-1">
                          <div className="font-semibold text-[#18181B]">
                            D-02 集中除尘共因核实状态：
                            <span className="ml-1.5 text-[#DF5A2B]">
                              {d02CauseState === 'confirmed'
                                ? '已核实共因'
                                : d02CauseState === 'rejected'
                                  ? '已否定共因'
                                  : 'AI 建议待核（尚未确认）'}
                            </span>
                          </div>
                          <div className="text-[12px] text-[#52525B]">
                            补入待核查排查项或进行假设推演不会自动将共因改为已确认，须在地图系统关联视图由专业人员填写实测证据确认。
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {matchedMapProfile.topologyNodes.map((node) => (
                          <div
                            key={node.id}
                            className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-1"
                          >
                            <div className="font-semibold text-[#18181B]">{node.label}</div>
                            <div className="text-[12px] text-[#52525B]">{node.summary}</div>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="py-10 text-center text-[#71717A]">
                      当前企业尚未配置系统关联拓扑图。
                    </div>
                  )}
                </div>
              )}

              {rightTab === 'basis' && (
                <div className="bg-white border border-[#E5E5E3] rounded-2xl p-5 space-y-4 text-[13px]">
                  <div className="font-semibold text-[15px] text-[#18181B]">
                    本单关联法规依据与待补条件
                  </div>
                  {activeItemsCitations.length === 0 ? (
                    <div className="text-[#71717A] inline-flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-[#DF5A2B]" />
                      本单暂未绑定结构化法条，可按需在流程视角补充依据或发起查询。
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeItemsCitations.map((c) => (
                        <button
                          key={c.ref}
                          type="button"
                          onClick={() => void openKnowledgeCitation(c.snapshot, c.ref, c.title)}
                          className="w-full text-left rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:border-[#DF5A2B] p-3 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <div className="font-medium text-[#18181B]">{c.title}</div>
                            <div className="text-[12px] text-[#16A34A] mt-0.5">{c.versionLabel}</div>
                          </div>
                          <BookOpen className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}

                  {missingPrompts.length > 0 && (
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 space-y-1.5">
                      <div className="font-semibold text-[#B91C1C]">本单汇总待补条件</div>
                      {missingPrompts.map((m, idx) => (
                        <div key={idx} className="text-[#B91C1C] text-[12.5px]">
                          {idx + 1}. {m}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
