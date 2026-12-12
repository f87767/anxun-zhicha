import React, { useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Keyboard,
  Mic,
  WifiOff,
  Check,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { INDUSTRIES } from '../data/mockData';

export const MobileHomeScreen: React.FC = () => {
  const {
    industry,
    setIndustry,
    offlineMode,
    reports,
    offlineDrafts,
    startNewMobileAnalysis,
    setMobileRoute,
    setSelectedReportId,
    showToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [industrySheetOpen, setIndustrySheetOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [textValue, setTextValue] = useState('');
  const [analyzingStep, setAnalyzingStep] = useState<number | null>(null);

  const currentInd = INDUSTRIES.find((i) => i.key === industry) || INDUSTRIES[0];

  const triggerAnalysisFlow = (prompt?: string, customPhoto?: string) => {
    setVoiceModalOpen(false);
    setTextModalOpen(false);
    setAnalyzingStep(1);
    window.setTimeout(() => setAnalyzingStep(2), 450);
    window.setTimeout(() => setAnalyzingStep(3), 900);
    window.setTimeout(() => {
      setAnalyzingStep(null);
      startNewMobileAnalysis(prompt, customPhoto);
    }, 1300);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    triggerAnalysisFlow('现场上传实拍图核查', url);
  };

  const todayRecords = reports.slice(0, 3);

  const statusBadge = (status: string) => {
    if (status === 'closed') {
      return (
        <span className="shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[#ECFDF5] text-[#16A34A]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
          已闭环
        </span>
      );
    }
    if (status === 'pending_recheck') {
      return (
        <span className="shrink-0 inline-flex items-center px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[#FFF4F0] text-[#DF5A2B]">
          待复查
        </span>
      );
    }
    if (status === 'overdue') {
      return (
        <span className="shrink-0 inline-flex items-center px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[#FEF2F2] text-[#B91C1C]">
          已逾期
        </span>
      );
    }
    return (
      <span className="shrink-0 inline-flex items-center px-2 py-1 rounded-[6px] text-[11px] font-medium bg-[#FFF4F0] text-[#DF5A2B]">
        待复核
      </span>
    );
  };

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5] relative">
      {/* Top Header (Clean, uncrowded 390px) */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 h-13 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIndustrySheetOpen(true)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#E5E5E3] bg-white text-[13px] font-medium text-[#18181B] hover:bg-[#EFEFED] transition-colors shrink-0"
        >
          <span>{currentInd.label}</span>
          <ChevronDown className="w-3.5 h-3.5 text-[#71717A]" />
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          {offlineMode ? (
            <span className="inline-flex items-center gap-1 text-[12px] text-[#D97706] font-medium">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              离线暂存模式
            </span>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0" />
              <span className="text-[12px] text-[#71717A] truncate tabular-nums">{currentInd.grid}</span>
            </>
          )}
        </div>
      </header>

      {/* Optional Offline Sync Hint */}
      {offlineDrafts.length > 0 && (
        <button
          type="button"
          onClick={() => setMobileRoute('profile')}
          className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-[#FFF4F0] border border-[#E5E5E3] flex items-center justify-between text-left"
        >
          <span className="text-[12px] text-[#DF5A2B] font-medium">
            有 {offlineDrafts.length} 条弱网离线记录待同步至 PC 台账
          </span>
          <span className="text-[12px] text-[#DF5A2B] inline-flex items-center">
            去同步 <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4 pb-24 space-y-5">
        {/* Hero Capture Card */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] p-4 space-y-3.5">
          <div className="space-y-1">
            <div className="text-[11px] font-medium text-[#71717A] tracking-wide">安巡智查 · 现场移动巡查</div>
            <h1 className="text-[20px] font-semibold text-[#18181B] leading-snug tracking-tight">
              现场随手拍，秒出法规核查表
            </h1>
            <p className="text-[13px] text-[#71717A] leading-relaxed">
              拍张隐患图或说一句话，自动匹配行业标准与整改建议
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handlePhotoUpload}
          />

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => triggerAnalysisFlow('车间现场拍照识别')}
              className="w-full h-[50px] rounded-[12px] bg-[#DF5A2B] hover:bg-[#C94B20] active:scale-[0.99] text-white text-[14px] font-medium inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>拍现场图 / 演示实景识别</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                className="h-[44px] rounded-[8px] border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[#18181B] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4 text-[#71717A]" />
                <span>按住语音描述</span>
              </button>
              <button
                type="button"
                onClick={() => setTextModalOpen(true)}
                className="h-[44px] rounded-[8px] border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-[#18181B] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Keyboard className="w-4 h-4 text-[#71717A]" />
                <span>文字输入</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-[10px] bg-[#F7F7F5] border border-[#E5E5E3] px-3 py-2.5">
            <button
              type="button"
              onClick={() => setTextModalOpen(true)}
              className="text-left text-[12px] text-[#71717A] truncate flex-1"
            >
              {currentInd.placeholder}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="shrink-0 text-[11px] font-medium text-[#DF5A2B] hover:underline"
            >
              本地传图
            </button>
          </div>
        </section>

        {/* Quick Scenario Chips */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#18181B]">高频场景速查</h2>
            <span className="text-[11px] text-[#71717A]">{currentInd.label}专属红线</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {currentInd.scenarios.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => triggerAnalysisFlow(`高频场景速查：${chip}`)}
                className="shrink-0 px-3.5 py-1.5 rounded-full bg-white border border-[#E5E5E3] text-[12px] font-medium text-[#18181B] hover:border-[#DF5A2B] hover:text-[#DF5A2B] transition-colors cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        </section>

        {/* Today's Field Records */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#18181B]">今日巡查记录</h2>
            <button
              type="button"
              onClick={() => setMobileRoute('ledger')}
              className="text-[12px] text-[#71717A] hover:text-[#18181B] inline-flex items-center gap-0.5"
            >
              全部 <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {todayRecords.map((rec) => {
              const majorCount = rec.hazards.filter((h) => h.level === 'major').length;
              return (
                <article
                  key={rec.id}
                  onClick={() => {
                    setSelectedReportId(rec.id);
                    setMobileRoute('recheck');
                  }}
                  className="bg-white border border-[#E5E5E3] rounded-[16px] p-4 flex items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-[14px] font-semibold text-[#18181B] truncate">
                      {rec.enterpriseName} · {rec.workshop}
                    </h3>
                    <p className="text-[12px] text-[#71717A] tabular-nums truncate">
                      {rec.hazards.length}项隐患
                      {majorCount > 0 ? `（含${majorCount}项重大）` : ''} · {rec.createdAt}
                    </p>
                  </div>
                  {statusBadge(rec.status)}
                </article>
              );
            })}
          </div>
        </section>
      </main>

      {/* Industry Switcher Bottom Sheet */}
      {industrySheetOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setIndustrySheetOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-[#18181B]">切换排查行业口径</h3>
                <p className="text-[12px] text-[#71717A] mt-0.5">同步联动高频场景、法规标准与上报归属部门</p>
              </div>
              <button
                type="button"
                onClick={() => setIndustrySheetOpen(false)}
                className="p-1 text-[#71717A] hover:text-[#18181B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {INDUSTRIES.map((ind) => {
                const active = ind.key === industry;
                return (
                  <button
                    key={ind.key}
                    type="button"
                    onClick={() => {
                      setIndustry(ind.key);
                      setIndustrySheetOpen(false);
                      showToast(`已切换至「${ind.label}」，法规库与归属部门已联动`);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between ${
                      active
                        ? 'border-[#DF5A2B] bg-[#FFF4F0]'
                        : 'border-[#E5E5E3] bg-white hover:bg-[#F7F7F5]'
                    }`}
                  >
                    <div>
                      <div className={`text-[14px] font-medium ${active ? 'text-[#DF5A2B]' : 'text-[#18181B]'}`}>
                        {ind.label}
                      </div>
                      <div className="text-[11px] text-[#71717A] mt-0.5">{ind.department}</div>
                    </div>
                    {active && <Check className="w-4 h-4 text-[#DF5A2B] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Voice Input Bottom Sheet */}
      {voiceModalOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setVoiceModalOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold text-[#18181B]">语音现场口述转写中…</span>
              <button type="button" onClick={() => setVoiceModalOpen(false)} className="text-[#71717A]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[#F7F7F5] border border-[#E5E5E3] p-3.5 text-[13px] text-[#18181B] leading-relaxed">
              “2号车间东侧安全出口堆满了纸箱，把通道堵死了；旁边的干粉灭火器也被货物挡住，压力表指针掉到红区了。”
            </div>
            <div className="flex items-center justify-center gap-1.5 py-2">
              {[16, 28, 20, 34, 24, 30, 18, 26, 14].map((h, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full bg-[#DF5A2B] animate-pulse"
                  style={{ height: `${h}px`, animationDelay: `${i * 80}ms` }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => triggerAnalysisFlow('2号车间东侧安全出口堆满纸箱，灭火器被遮挡且压力不足')}
              className="w-full h-[48px] rounded-[12px] bg-[#DF5A2B] text-white text-[14px] font-medium hover:bg-[#C94B20]"
            >
              结束口述，立即生成法规核查表
            </button>
          </div>
        </div>
      )}

      {/* Text Input Bottom Sheet */}
      {textModalOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setTextModalOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold text-[#18181B]">文字描述现场隐患</span>
              <button type="button" onClick={() => setTextModalOpen(false)} className="text-[#71717A]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder={currentInd.placeholder}
              className="w-full rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] p-3 text-[13px] text-[#18181B] focus:outline-none focus:border-[#18181B]"
            />
            <button
              type="button"
              onClick={() => triggerAnalysisFlow(textValue || '安全出口堆满纸箱、灭火器被遮挡且压力不足')}
              className="w-full h-[46px] rounded-[12px] bg-[#DF5A2B] text-white text-[14px] font-medium hover:bg-[#C94B20]"
            >
              智能匹配法规与整改建议
            </button>
          </div>
        </div>
      )}

      {/* Step-by-Step Smart Analysis Overlay */}
      {analyzingStep !== null && (
        <div className="absolute inset-0 z-50 bg-black/35 flex items-center justify-center px-6">
          <div className="w-full bg-white rounded-2xl border border-[#E5E5E3] p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Loader2 className="w-5 h-5 text-[#DF5A2B] animate-spin shrink-0" />
              <div>
                <div className="text-[14px] font-semibold text-[#18181B]">正在生成结构化法规核查表</div>
                <div className="text-[11px] text-[#71717A]">已关联 PC 四维专业知识库 · {currentInd.label}</div>
              </div>
            </div>
            <div className="space-y-2 text-[12px]">
              {[
                { step: 1, text: '识别现场画面隐患目标与空间遮挡关系' },
                { step: 2, text: `交叉匹配《${currentInd.label}重大事故隐患判定标准》` },
                { step: 3, text: '生成法条原文、整改建议与避坑核查要点' },
              ].map((item) => (
                <div key={item.step} className="flex items-center gap-2">
                  {analyzingStep > item.step ? (
                    <span className="w-4 h-4 rounded-full bg-[#16A34A] text-white flex items-center justify-center text-[10px]">
                      ✓
                    </span>
                  ) : analyzingStep === item.step ? (
                    <Sparkles className="w-4 h-4 text-[#DF5A2B]" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-[#E5E5E3]" />
                  )}
                  <span className={analyzingStep >= item.step ? 'text-[#18181B] font-medium' : 'text-[#A1A1AA]'}>
                    {item.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
