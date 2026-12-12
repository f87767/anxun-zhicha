import React, { useState } from 'react';
import { ArrowLeft, ChevronRight, MapPin, Plus, Pencil, Check, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { ENTERPRISE_ARCHIVES, INDUSTRIES } from '../data/mockData';

export const MobileSubmitScreen: React.FC = () => {
  const {
    industry,
    draftPhoto,
    draftDetailPhoto,
    draftHazards,
    draftEnterpriseId,
    setDraftEnterpriseId,
    draftWorkshop,
    setDraftWorkshop,
    draftContact,
    setDraftContact,
    draftGeneratePdf,
    setDraftGeneratePdf,
    watermarkEnabled,
    setMobileRoute,
    updateHazardDeadline,
    submitMobileReport,
    showToast,
  } = useApp();

  const [enterprisePickerOpen, setEnterprisePickerOpen] = useState(false);
  const [contactEditing, setContactEditing] = useState(false);

  const selected = draftHazards.filter((h) => h.selected);
  const majorCount = selected.filter((h) => h.level === 'major').length;
  const enterprise = ENTERPRISE_ARCHIVES.find((e) => e.id === draftEnterpriseId) || ENTERPRISE_ARCHIVES[0];
  const indMeta = INDUSTRIES.find((i) => i.key === industry) || INDUSTRIES[0];

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F5] relative">
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E5E5E3] px-4 h-13 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileRoute('analysis')}
          className="p-1.5 -ml-1.5 rounded-lg text-[#18181B] hover:bg-[#EFEFED]"
          aria-label="返回"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-semibold text-[#18181B]">确认上报隐患单</h1>
        <button
          type="button"
          onClick={() => {
            showToast('已保存至本地草稿');
            setMobileRoute('home');
          }}
          className="text-[13px] text-[#71717A] hover:text-[#18181B]"
        >
          存草稿
        </button>
      </header>

      {/* Body */}
      <main className="flex-1 px-4 pt-3.5 pb-28 space-y-3.5">
        {/* Card 1: Target & Location (Stacked long rows — ZERO 390px truncation!) */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] divide-y divide-[#E5E5E3]">
          {/* Enterprise Row */}
          <button
            type="button"
            onClick={() => setEnterprisePickerOpen(true)}
            className="w-full text-left px-4 py-3.5 hover:bg-[#FAFAFA] transition-colors flex items-start justify-between gap-2 cursor-pointer"
          >
            <div className="space-y-1 min-w-0">
              <div className="text-[11.5px] text-[#71717A]">检查对象（点击切换附近企业档案）</div>
              <div className="text-[14px] font-semibold text-[#18181B] leading-snug">
                {enterprise.name} · {draftWorkshop}
              </div>
              <div className="inline-flex items-center gap-1 text-[11.5px] text-[#DF5A2B]">
                <span>已关联 PC 企业档案 · 近90天历史隐患 {enterprise.historyCount90d} 条</span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#A1A1AA] shrink-0 mt-1" />
          </button>

          {/* Industry Row */}
          <div className="px-4 py-3 flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[#71717A] shrink-0">所属行业</span>
            <span className="text-[#18181B] font-medium text-right">{enterprise.industryLabel}</span>
          </div>

          {/* GPS Location Row (Stacked so full address never truncates) */}
          <div className="px-4 py-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-[#71717A]">GPS 定位</span>
              <span className="text-[11px] text-[#16A34A] font-medium">刚刚自动定位</span>
            </div>
            <div className="flex items-start gap-1.5 text-[13px] text-[#18181B] leading-snug">
              <MapPin className="w-3.5 h-3.5 text-[#DF5A2B] shrink-0 mt-0.5" />
              <span>{enterprise.address}（已写入执法经纬度坐标）</span>
            </div>
          </div>

          {/* Field Photos (REAL crisp workshop thumbnails + watermarks) */}
          <div className="px-4 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[#71717A]">现场照片</span>
              <span className="text-[11.5px] text-[#71717A] tabular-nums">已关联 2 张</span>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="relative w-20 h-20 rounded-[10px] overflow-hidden border border-[#E5E5E3] shrink-0 bg-[#18181B]">
                <img src={draftPhoto} alt="现场全景图" className="w-full h-full object-cover" />
                {watermarkEnabled && (
                  <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[9.5px] px-1 py-0.5 text-center tabular-nums truncate">
                    19:52 · {draftWorkshop}
                  </span>
                )}
              </div>
              <div className="relative w-20 h-20 rounded-[10px] overflow-hidden border border-[#E5E5E3] shrink-0 bg-[#18181B]">
                <img src={draftDetailPhoto} alt="细节特写图" className="w-full h-full object-cover" />
                {watermarkEnabled && (
                  <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[9.5px] px-1 py-0.5 text-center tabular-nums truncate">
                    19:53 · 细节图
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => showToast('演示模式已关联 2 张实拍水印图')}
                className="w-20 h-20 rounded-[10px] border border-dashed border-[#D4D4D2] bg-[#FAFAFA] hover:bg-[#EFEFED] flex flex-col items-center justify-center gap-1 text-[#71717A] shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span className="text-[10.5px]">补拍</span>
              </button>
            </div>
          </div>
        </section>

        {/* Card 2: Linked Hazards Summary */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E5E3] flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#18181B]">关联隐患明细</h2>
            <span className="text-[12px] text-[#71717A] tabular-nums">
              共 {selected.length} 项
              {majorCount > 0 && (
                <span className="text-[#B91C1C] font-medium"> · 含 {majorCount} 项重大</span>
              )}
            </span>
          </div>

          <div className="divide-y divide-[#E5E5E3]">
            {selected.map((h) => {
              const isMajor = h.level === 'major';
              return (
                <div key={h.id} className="px-4 py-3 space-y-2">
                  <div className="flex items-start gap-2">
                    <span
                      className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded-[5px] text-[10.5px] font-medium ${
                        isMajor
                          ? 'bg-[#FEF2F2] text-[#B91C1C]'
                          : 'bg-[#FFF4F0] text-[#DF5A2B]'
                      }`}
                    >
                      {isMajor ? '重大' : '一般'}
                    </span>
                    <span className="text-[13.5px] font-medium text-[#18181B] leading-snug">
                      {h.index === 1 ? '①' : h.index === 2 ? '②' : `#${h.index}`} {h.title}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pl-0.5">
                    <span className="text-[11.5px] text-[#71717A] truncate flex-1">{h.lawCitation}</span>
                    <select
                      value={h.deadline}
                      onChange={(e) => updateHazardDeadline(h.id, e.target.value)}
                      className="shrink-0 h-7 px-2 rounded-[6px] border border-[#E5E5E3] bg-[#FAFAFA] text-[11.5px] font-medium text-[#18181B] focus:outline-none focus:border-[#DF5A2B] cursor-pointer"
                    >
                      <option value="立即整改">立即整改</option>
                      <option value="24小时内">24小时内</option>
                      <option value="3日内">3日内</option>
                      <option value="7日内">7日内</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Card 3: Routing & Responsibility (Stacked 上报至 — ZERO truncation!) */}
        <section className="bg-white border border-[#E5E5E3] rounded-[16px] divide-y divide-[#E5E5E3]">
          <div className="px-4 py-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-[#71717A]">上报至监管部门</span>
              <span className="px-2 py-0.5 rounded-[5px] bg-[#F3F3F1] border border-[#E5E5E3] text-[10.5px] text-[#71717A]">
                自动匹配
              </span>
            </div>
            <div className="text-[13.5px] font-medium text-[#18181B] leading-snug">
              {enterprise.department || indMeta.department}
            </div>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-[12.5px] text-[#71717A] shrink-0">企业现场负责人</span>
            {contactEditing ? (
              <div className="flex items-center gap-1.5 flex-1 justify-end">
                <input
                  value={draftContact}
                  onChange={(e) => setDraftContact(e.target.value)}
                  className="w-40 h-7 px-2 rounded border border-[#18181B] text-[12.5px] text-[#18181B] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setContactEditing(false)}
                  className="text-[#16A34A] p-1"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setContactEditing(true)}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#18181B] tabular-nums cursor-pointer"
              >
                <span>{draftContact}</span>
                <Pencil className="w-3.5 h-3.5 text-[#A1A1AA]" />
              </button>
            )}
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="text-[13px] font-medium text-[#18181B] leading-snug">
              自动生成《现场隐患整改告知书》PDF
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draftGeneratePdf}
              onClick={() => setDraftGeneratePdf(!draftGeneratePdf)}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                draftGeneratePdf ? 'bg-[#DF5A2B]' : 'bg-[#D4D4D2]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                  draftGeneratePdf ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </section>
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 bg-white border-t border-[#E5E5E3] px-4 pt-3 pb-3.5 space-y-1.5">
        <button
          type="button"
          onClick={submitMobileReport}
          className="w-full h-[50px] rounded-[12px] bg-[#DF5A2B] hover:bg-[#C94B20] active:scale-[0.99] text-white text-[15px] font-semibold transition-all cursor-pointer"
        >
          确认一键上报
        </button>
        <p className="text-center text-[11px] text-[#71717A] leading-tight">
          提交后同步至 PC 监管台账，支持现场扫码签收或短信发送整改告知书
        </p>
      </footer>

      {/* Enterprise Quick Picker Bottom Sheet (Synced with PC 企业数据工作台) */}
      {enterprisePickerOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/30 flex items-end"
          onClick={() => setEnterprisePickerOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl border-t border-[#E5E5E3] p-4 space-y-3 max-h-[75%] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-[#18181B]">选择附近检查对象</h3>
                <p className="text-[11.5px] text-[#71717A]">数据同步自 PC「企业数据工作台」档案库</p>
              </div>
              <button type="button" onClick={() => setEnterprisePickerOpen(false)} className="text-[#71717A]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {ENTERPRISE_ARCHIVES.map((ent) => {
                const active = ent.id === draftEnterpriseId;
                return (
                  <button
                    key={ent.id}
                    type="button"
                    onClick={() => {
                      setDraftEnterpriseId(ent.id);
                      setDraftContact(ent.contact);
                      setDraftWorkshop(ent.industry === 'coal' ? '1203采煤工作面' : '2号车间');
                      setEnterprisePickerOpen(false);
                      showToast(`已关联企业档案：${ent.name}`);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      active ? 'border-[#DF5A2B] bg-[#FFF4F0]' : 'border-[#E5E5E3] hover:bg-[#F7F7F5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-[#18181B]">{ent.name}</span>
                      <span className="text-[11px] font-mono text-[#71717A]">{ent.archiveCode}</span>
                    </div>
                    <div className="text-[11.5px] text-[#71717A] mt-0.5">{ent.address}</div>
                    <div className="text-[11px] text-[#DF5A2B] mt-1">
                      {ent.industryLabel} · 近90天历史隐患 {ent.historyCount90d} 条
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
