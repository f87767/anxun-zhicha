import React from 'react';
import { BookOpen, ExternalLink, X, AlertTriangle } from 'lucide-react';
import { useApp } from '../store/AppContext';

const KIND_LABELS: Record<string, { text: string; cls: string }> = {
  legal_requirement: { text: '法规要求', cls: 'bg-[#F3F3F1] text-[#18181B] border border-[#E5E5E3]' },
  major_criterion: { text: '重大事故隐患判定条件', cls: 'bg-[#FEF2F2] text-[#B91C1C]' },
  illustrative_case: { text: '解释性案例', cls: 'bg-[#FFF4F0] text-[#DF5A2B]' },
  enterprise_policy: { text: '企业制度', cls: 'bg-[#F3F3F1] text-[#71717A]' },
  enterprise_fact: { text: '企业实际事实', cls: 'bg-[#ECFDF5] text-[#16A34A]' },
};

export const KnowledgeDetailModal: React.FC = () => {
  const { knowledgeModal, closeKnowledgeModal } = useApp();
  if (!knowledgeModal) return null;

  const { detail, refreshedNote } = knowledgeModal;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      onClick={closeKnowledgeModal}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[#E5E5E3] bg-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E5E3] px-5 py-3.5 bg-[#FAFAFA]">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-[#DF5A2B] shrink-0" />
            <span className="text-sm font-semibold text-[#18181B] truncate">
              条文原文与版本溯源（POST /api/v1/search/detail）
            </span>
          </div>
          <button
            type="button"
            onClick={closeKnowledgeModal}
            className="p-1 rounded-md text-[#71717A] hover:bg-[#EFEFED] hover:text-[#18181B]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[75vh] overflow-y-auto space-y-4 text-sm">
          {refreshedNote && (
            <div className="rounded-lg bg-[#FFF4F0] border border-[#F5D0C5] px-3 py-2 text-xs text-[#DF5A2B]">
              {refreshedNote}
            </div>
          )}

          {!detail ? (
            <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-5 text-center space-y-2">
              <AlertTriangle className="w-5 h-5 text-[#DF5A2B] mx-auto" />
              <div className="text-sm font-semibold text-[#18181B]">未在知识库中找到该引用原文</div>
              <p className="text-xs text-[#71717A]">
                当前知识引擎样例库无此条文快照，系统不编造原文，请核对官方正式文本。
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2 border-b border-[#E5E5E3] pb-3.5">
                <div className="flex items-center flex-wrap gap-2">
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B]">
                    {detail.code}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${
                      KIND_LABELS[detail.kind]?.cls || 'bg-[#F3F3F1] text-[#18181B]'
                    }`}
                  >
                    {KIND_LABELS[detail.kind]?.text || detail.kind}
                  </span>
                  <span className="text-xs text-[#16A34A] font-medium">{detail.versionLabel}</span>
                </div>
                <h3 className="text-base font-semibold text-[#18181B] leading-snug">{detail.title}</h3>
                <div className="text-xs text-[#71717A] space-y-0.5">
                  <div>发布机关：{detail.authority}</div>
                  <div>原文位置：{detail.originalLocation}</div>
                  <div>
                    适用对象与期间：{detail.applicableScope}（施行自 {detail.effectiveFrom}
                    {detail.effectiveUntil ? ` 至 ${detail.effectiveUntil}` : ' 起'}）
                  </div>
                  <div className="font-mono text-[11px] text-[#A1A1AA]">
                    snapshot: {detail.snapshot} · ref: {detail.ref}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#18181B]">条文原文</div>
                <div className="rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] p-3.5 text-[13.5px] text-[#18181B] leading-relaxed">
                  {detail.originalText}
                </div>
              </div>

              {detail.majorCriterionSummary && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-xs text-[#B91C1C] leading-relaxed">
                  <div className="font-semibold mb-1">适用边界与重大隐患判定提示</div>
                  {detail.majorCriterionSummary}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                  <div className="text-xs font-semibold text-[#18181B]">排查方法</div>
                  {detail.inspectionMethods.map((m, i) => (
                    <div key={i} className="text-xs text-[#71717A] leading-relaxed">
                      {i + 1}. {m}
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#E5E5E3] p-3.5 space-y-1.5">
                  <div className="text-xs font-semibold text-[#DF5A2B]">易错点与避坑提示</div>
                  {detail.pitfalls.map((p, i) => (
                    <div key={i} className="text-xs text-[#18181B] leading-relaxed">
                      • {p}
                    </div>
                  ))}
                </div>
              </div>

              {detail.illustrativeCases.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#18181B]">
                    解释性案例（仅供参考，非当前企业证据）
                  </div>
                  {detail.illustrativeCases.map((c, i) => (
                    <div key={i} className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 text-xs space-y-1">
                      <div className="font-medium text-[#18181B]">{c.title}</div>
                      <div className="text-[#71717A] leading-relaxed">{c.note}</div>
                      <div className="text-[11px] text-[#A1A1AA]">{c.disclaimer}</div>
                    </div>
                  ))}
                </div>
              )}

              {detail.sourceUrl && (
                <div className="pt-1">
                  <a
                    href={detail.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#DF5A2B] hover:underline"
                  >
                    查看官方公开原文链接 <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
