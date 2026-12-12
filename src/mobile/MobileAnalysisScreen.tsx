import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  Sparkles,
  X,
  BookOpen,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { DEFAULT_BOXES, INDUSTRIES } from '../data/mockData';
import { HazardItem, HazardLevel } from '../types';

export const MobileAnalysisScreen: React.FC = () => {
  const {
    industry,
    draftPhoto,
    draftDetailPhoto,
    draftHazards,
    setMobileRoute,
    toggleHazardSelect,
    changeHazardLevel,
    updateHazardItem,
    addCustomHazard,
    showToast,
  } = useApp();

  const [photoIdx, setPhotoIdx] = useState<0 | 1>(0);
  const [lawSheetHazard, setLawSheetHazard] = useState<HazardItem | null>(null);
  const [pitfallSheetHazard, setPitfallSheetHazard] = useState<HazardItem | null>(null);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newLevel, setNewLevel] = useState<HazardLevel>('general');

  const currentInd = INDUSTRIES.find((i) => i.key === industry) || INDUSTRIES[0];
  const selectedHazards = draftHazards.filter((h) => h.selected);
  const majorSelected = selectedHazards.filter((h) => h.level === 'major').length;
  const generalSelected = selectedHazards.filter((h) => h.level === 'general').length;

  const handleAddHazard = () => {
    if (!newTitle.trim()) return;
    addCustomHazard({
      title: newTitle.trim(),
      level: newLevel,
      selected: true,
      description: newDesc.trim() || '巡查员现场人工增补记录，已拍照留痕',
      lawCitation:
        newLevel === 'major'
          ? '《工贸企业重大事故隐患判定标准》相关条款'
          : '《中华人民共和国安全生产法》相关条款',
      lawCode: 'MANUAL-ADD',
      lawFullText: '生产经营单位应当及时发现并消除生产安全事故隐患，如实记录并限期闭环整改。',
      rectificationAdvice: newLevel === 'major' ? '立即采取隔离措施并限期彻底整改' : '3日内完成现场规范整改',
      deadline: newLevel === 'major' ? '立即整改' : '3日内',
      knowledgeId: 'kb-exit-block',
      pitfalls: ['请同步补拍整改前近景证据图'],
      similarCases: [],
    });
    setNewTitle('');
    setNewDesc('');
    setEditDrawerOpen(false);
  };

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5] relative">
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 h-13 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileRoute('home')}
          className="p-1.5 -ml-1.5 rounded-lg text-[#18181B] hover:bg-[#EFEFED]"
          aria-label="返回"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-semibold text-[#18181B]">隐患识别结果</h1>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#E5E5E3] text-[12px] text-[#18181B] bg-white">
          {currentInd.label}
          <ChevronDown className="w-3 h-3 text-[#71717A]" />
        </span>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 px-4 pt-3.5 pb-28 space-y-3.5">
        {/* Annotated Photo Card */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] overflow-hidden">
          <div className="relative aspect-[16/10] bg-[#18181B] overflow-hidden">
            <img
              src={photoIdx === 0 ? draftPhoto : draftDetailPhoto}
              alt="现场隐患标注图"
              className="w-full h-full object-cover"
            />
            {photoIdx === 0 &&
              DEFAULT_BOXES.map((box) => (
                <div
                  key={box.id}
                  style={{
                    left: `${box.x}%`,
                    top: `${box.y}%`,
                    width: `${box.w}%`,
                    height: `${box.h}%`,
                  }}
                  className="absolute border-2 border-[#DF5A2B] rounded-[6px] pointer-events-none"
                >
                  <span className="absolute -top-6 left-0 px-2 py-0.5 rounded-[5px] bg-[#DF5A2B] text-white text-[11px] font-medium whitespace-nowrap">
                    {box.label}
                  </span>
                </div>
              ))}

            {/* Photo Counter Badge */}
            <button
              type="button"
              onClick={() => setPhotoIdx(photoIdx === 0 ? 1 : 0)}
              className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/60 text-white text-[11px] font-medium tabular-nums"
            >
              {photoIdx === 0 ? '1/2 全景' : '2/2 细节'}
            </button>

            {/* Supplement Detail Photo Button */}
            <button
              type="button"
              onClick={() => {
                setPhotoIdx(photoIdx === 0 ? 1 : 0);
                showToast(photoIdx === 0 ? '已切换查看灭火器压力表近景细节图' : '已切回车间出口全景标注图');
              }}
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 border border-[#E5E5E3] text-[11px] font-medium text-[#18181B] hover:bg-white cursor-pointer"
            >
              <Camera className="w-3 h-3 text-[#DF5A2B]" />
              {photoIdx === 0 ? '+ 查看/补拍细节' : '返回全景标注'}
            </button>
          </div>

          <div className="px-3.5 py-2.5 border-t border-[#E5E5E3] flex items-center gap-1.5 text-[12px] text-[#18181B] tabular-nums">
            <Sparkles className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0" />
            <span>
              智能识别 <strong>{draftHazards.length}</strong> 项隐患 · 含{' '}
              <strong className="text-[#B91C1C]">
                {draftHazards.filter((h) => h.level === 'major').length}
              </strong>{' '}
              项重大隐患 · 匹配 <strong>{draftHazards.length}</strong> 条法规
            </span>
          </div>
        </section>

        {/* Structured Legal Compliance Table Cards */}
        {draftHazards.map((hazard) => {
          const isMajor = hazard.level === 'major';
          return (
            <article
              key={hazard.id}
              className={`bg-white border border-[#E5E5E3] rounded-[16px] overflow-hidden ${
                isMajor ? 'border-l-[3px] border-l-[#DF5A2B]' : ''
              }`}
            >
              {/* Card Header */}
              <div className="p-3.5 pb-3 border-b border-[#E5E5E3] flex items-start gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleHazardSelect(hazard.id)}
                  className={`mt-0.5 w-5 h-5 rounded-[5px] flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    hazard.selected
                      ? 'bg-[#DF5A2B] text-white border border-[#DF5A2B]'
                      : 'bg-white border border-[#D4D4D2]'
                  }`}
                  aria-label="勾选隐患"
                >
                  {hazard.selected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                </button>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => changeHazardLevel(hazard.id, isMajor ? 'general' : 'major')}
                      title="点击人工切换隐患等级"
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-[6px] text-[11px] font-medium cursor-pointer ${
                        isMajor
                          ? 'bg-[#FEF2F2] text-[#B91C1C]'
                          : 'bg-[#FFF4F0] text-[#DF5A2B]'
                      }`}
                    >
                      <span>{isMajor ? '重大隐患' : '一般隐患'}</span>
                      <ChevronDown className="w-3 h-3" />
                    </button>
                    <span className="text-[11px] text-[#A1A1AA]">点击标签可人工改判</span>
                  </div>
                  <h2 className="text-[14px] font-semibold text-[#18181B] leading-snug">
                    {hazard.index === 1 ? '①' : hazard.index === 2 ? '②' : `#${hazard.index}`} {hazard.title}
                  </h2>
                </div>
              </div>

              {/* Clean 2-column 1px Hairline Table (Compact 68px left label for 390px) */}
              <div className="divide-y divide-[#E5E5E3] text-[12.5px]">
                <div className="grid grid-cols-[68px_1fr] gap-2.5 px-3.5 py-2.5">
                  <span className="text-[#71717A] shrink-0">现场描述</span>
                  <span className="text-[#18181B] leading-relaxed">{hazard.description}</span>
                </div>

                <div className="grid grid-cols-[68px_1fr] gap-2.5 px-3.5 py-2.5">
                  <span className="text-[#71717A] shrink-0">违反法规</span>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[#18181B] leading-relaxed">{hazard.lawCitation}</span>
                    <button
                      type="button"
                      onClick={() => setLawSheetHazard(hazard)}
                      className="shrink-0 inline-flex items-center text-[11px] font-medium text-[#DF5A2B] hover:underline mt-0.5"
                    >
                      原文 <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {hazard.judgmentBasis && (
                  <div className="grid grid-cols-[68px_1fr] gap-2.5 px-3.5 py-2.5">
                    <span className="text-[#71717A] shrink-0">判定依据</span>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[#18181B] leading-relaxed">{hazard.judgmentBasis}</span>
                      <button
                        type="button"
                        onClick={() => setLawSheetHazard(hazard)}
                        className="shrink-0 inline-flex items-center text-[11px] font-medium text-[#71717A] hover:text-[#18181B] mt-0.5"
                      >
                        原文 <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-[68px_1fr] gap-2.5 px-3.5 py-2.5">
                  <span className="text-[#71717A] shrink-0">整改建议</span>
                  <span className="text-[#18181B] leading-relaxed">{hazard.rectificationAdvice}</span>
                </div>

                <div className="grid grid-cols-[68px_1fr] gap-2.5 px-3.5 py-2.5">
                  <span className="text-[#71717A] shrink-0">建议时限</span>
                  <span className={`font-medium ${isMajor ? 'text-[#B91C1C]' : 'text-[#18181B]'}`}>
                    {hazard.deadline}
                    {isMajor ? '（现场责令）' : ''}
                  </span>
                </div>
              </div>

              {/* Link to PC 4D Knowledge Base */}
              <button
                type="button"
                onClick={() => setPitfallSheetHazard(hazard)}
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border-t border-[#E5E5E3] flex items-center justify-between text-[12px] hover:bg-[#F3F3F1] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-[#71717A]">
                  <BookOpen className="w-3.5 h-3.5 text-[#DF5A2B]" />
                  PC 四维知识库：避坑要点 ({hazard.pitfalls.length}) · 典型案例 ({hazard.similarCases.length})
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[#71717A]" />
              </button>
            </article>
          );
        })}
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 bg-white border-t border-[#E5E5E3] px-4 py-3 flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#18181B] tabular-nums">
            已选 {selectedHazards.length} 项隐患
          </div>
          <div className="text-[11px] text-[#71717A] tabular-nums">
            {majorSelected}项重大 · {generalSelected}项一般
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setEditDrawerOpen(true)}
            className="h-[44px] px-3 rounded-[8px] border border-[#E5E5E3] bg-white text-[13px] font-medium text-[#18181B] hover:bg-[#F7F7F5] cursor-pointer"
          >
            编辑/增补
          </button>
          <button
            type="button"
            disabled={selectedHazards.length === 0}
            onClick={() => setMobileRoute('submit')}
            className="h-[44px] px-4 rounded-[12px] bg-[#DF5A2B] hover:bg-[#C94B20] disabled:opacity-40 text-white text-[13px] font-semibold tabular-nums cursor-pointer"
          >
            一键上报 ({selectedHazards.length})
          </button>
        </div>
      </footer>

      {/* Law Original Text Half-Screen Drawer */}
      {lawSheetHazard && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setLawSheetHazard(null)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] text-[11px] font-mono">
                {lawSheetHazard.lawCode}
              </span>
              <button type="button" onClick={() => setLawSheetHazard(null)} className="text-[#71717A]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-[15px] font-semibold text-[#18181B]">{lawSheetHazard.lawCitation}</h3>
            <div className="rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] p-3.5 text-[13px] text-[#18181B] leading-relaxed">
              {lawSheetHazard.lawFullText}
            </div>
            {lawSheetHazard.judgmentBasis && (
              <div className="text-[12px] text-[#B91C1C] bg-[#FEF2F2] rounded-lg px-3 py-2">
                重大隐患红线依据：{lawSheetHazard.judgmentBasis}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                showToast('已复制法条原文，可现场出示给企业负责人');
                setLawSheetHazard(null);
              }}
              className="w-full h-[44px] rounded-[10px] bg-[#18181B] text-white text-[13px] font-medium"
            >
              复制条款原文 / 现场出示
            </button>
          </div>
        </div>
      )}

      {/* 4D Pitfalls & Similar Cases Sheet */}
      {pitfallSheetHazard && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setPitfallSheetHazard(null)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-5 space-y-3.5 max-h-[70%] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-[#18181B]">四维专业参考 · 现场避坑与案例</h3>
              <button type="button" onClick={() => setPitfallSheetHazard(null)} className="text-[#71717A]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[#DF5A2B]">现场核查避坑要点</div>
              {pitfallSheetHazard.pitfalls.map((p, idx) => (
                <div
                  key={idx}
                  className="text-[12.5px] text-[#18181B] bg-[#F7F7F5] border border-[#E5E5E3] rounded-lg p-2.5 leading-relaxed"
                >
                  {idx + 1}. {p}
                </div>
              ))}
            </div>
            {pitfallSheetHazard.similarCases.length > 0 && (
              <div className="space-y-2">
                <div className="text-[12px] font-semibold text-[#18181B]">同类典型执法案例</div>
                {pitfallSheetHazard.similarCases.map((c, idx) => (
                  <div
                    key={idx}
                    className="text-[12.5px] text-[#71717A] border border-[#E5E5E3] rounded-lg p-2.5 leading-relaxed"
                  >
                    • {c}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit / Add Hazard Drawer */}
      {editDrawerOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setEditDrawerOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-4 space-y-3 max-h-[78%] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-[#18181B]">编辑或人工增补隐患</h3>
              <button type="button" onClick={() => setEditDrawerOpen(false)} className="text-[#71717A]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 border-b border-[#E5E5E3] pb-3">
              <div className="text-[12px] font-medium text-[#71717A]">快速调整已有项描述</div>
              {draftHazards.map((h) => (
                <div key={h.id} className="rounded-xl border border-[#E5E5E3] p-2.5 space-y-1.5">
                  <input
                    value={h.title}
                    onChange={(e) => updateHazardItem({ ...h, title: e.target.value })}
                    className="w-full text-[13px] font-medium text-[#18181B] bg-transparent focus:outline-none"
                  />
                  <input
                    value={h.description}
                    onChange={(e) => updateHazardItem({ ...h, description: e.target.value })}
                    className="w-full text-[12px] text-[#71717A] bg-[#F7F7F5] rounded px-2 py-1 focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[#18181B] inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5 text-[#DF5A2B]" /> 人工增补一条漏检隐患
              </div>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="例：安全出口绿色应急指示灯未通电"
                className="w-full h-10 px-3 rounded-lg border border-[#E5E5E3] text-[13px] focus:outline-none focus:border-[#18181B]"
              />
              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="补充现场位置与具体情况..."
                className="w-full p-2.5 rounded-lg border border-[#E5E5E3] text-[12.5px] focus:outline-none focus:border-[#18181B]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNewLevel('general')}
                  className={`flex-1 h-9 rounded-lg border text-[12px] font-medium ${
                    newLevel === 'general'
                      ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                      : 'border-[#E5E5E3] text-[#71717A]'
                  }`}
                >
                  一般隐患
                </button>
                <button
                  type="button"
                  onClick={() => setNewLevel('major')}
                  className={`flex-1 h-9 rounded-lg border text-[12px] font-medium ${
                    newLevel === 'major'
                      ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                      : 'border-[#E5E5E3] text-[#71717A]'
                  }`}
                >
                  重大隐患
                </button>
              </div>
              <button
                type="button"
                onClick={handleAddHazard}
                className="w-full h-11 rounded-[10px] bg-[#DF5A2B] text-white text-[13px] font-medium hover:bg-[#C94B20]"
              >
                确认添加至核查明细
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
