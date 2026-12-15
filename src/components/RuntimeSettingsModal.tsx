import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Server, Settings, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { BACKEND_INTEGRATION_CHECKLIST } from '../services/backendContract';
import type { RuntimeSettings } from '../services/domainRepository';

/**
 * Centralized Runtime & Service Connection Settings Modal (Section 6.6).
 * Explicitly separates 'demo' vs 'live' modes so live network failures NEVER silently fall back to demo data.
 */
export const RuntimeSettingsModal: React.FC = () => {
  const { settingsModalOpen, setSettingsModalOpen, runtimeSettings, setRuntimeSettings, showToast } =
    useApp();

  const [draft, setDraft] = useState<RuntimeSettings>(runtimeSettings);

  if (!settingsModalOpen) return null;

  const handleSave = () => {
    setRuntimeSettings({
      ...draft,
      qwenPawBaseUrl: draft.qwenPawBaseUrl.trim(),
      qwenPawAgentId: draft.qwenPawAgentId.trim() || 'anxun-safety-agent',
      knowledgeApiBase: draft.knowledgeApiBase.trim(),
      domainApiBase: draft.domainApiBase.trim(),
    });
    setSettingsModalOpen(false);
    showToast(
      draft.mode === 'live'
        ? '已切换为「真实服务模式」（服务不可达时将明确报错，不回落演示库）'
        : '已切换为「本地演示模式」',
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      onClick={() => setSettingsModalOpen(false)}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[#E5E5E3] bg-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#DF5A2B]" />
            <span className="text-[16px] font-semibold text-[#18181B]">
              运行模式与服务接入设置
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            className="p-1 rounded-lg text-[#71717A] hover:bg-[#EFEFED] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[78vh] overflow-y-auto space-y-5 text-[13.5px]">
          {/* Mode Switch */}
          <div className="space-y-2">
            <div className="font-semibold text-[#18181B]">运行模式（明确隔离，绝不静默切换）</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, mode: 'demo' }))}
                className={`p-3.5 rounded-xl border text-left space-y-1 cursor-pointer ${
                  draft.mode === 'demo'
                    ? 'border-[#DF5A2B] bg-[#FFF4F0]'
                    : 'border-[#E5E5E3] bg-white hover:bg-[#FAFAFA]'
                }`}
              >
                <div className="font-semibold text-[#18181B]">本地演示模式（默认）</div>
                <div className="text-[12px] text-[#52525B]">
                  使用合成企业档案、本地合规条文库与同浏览器持久化存储，支持完整离线演示。
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, mode: 'live' }))}
                className={`p-3.5 rounded-xl border text-left space-y-1 cursor-pointer ${
                  draft.mode === 'live'
                    ? 'border-[#16A34A] bg-[#ECFDF5]'
                    : 'border-[#E5E5E3] bg-white hover:bg-[#FAFAFA]'
                }`}
              >
                <div className="font-semibold text-[#18181B]">真实服务模式（直连联调）</div>
                <div className="text-[12px] text-[#52525B]">
                  直连下方 QwenPaw 与知识库接口；若网络中断或返回错误，如实提示失败，不静默回落演示数据。
                </div>
              </button>
            </div>
          </div>

          {/* Endpoints */}
          <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-4 space-y-3">
            <div className="font-semibold text-[#18181B] inline-flex items-center gap-1.5">
              <Server className="w-4 h-4 text-[#DF5A2B]" />
              服务连接地址（应用、执行器、资料与模型位置配置）
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[12px] text-[#71717A] block">
                  QwenPaw 执行器地址（POST /api/console/chat）
                </span>
                <input
                  value={draft.qwenPawBaseUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, qwenPawBaseUrl: e.target.value }))}
                  placeholder="http://127.0.0.1:8088"
                  className="w-full h-9.5 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[12px] text-[#71717A] block">QwenPaw X-Agent-Id</span>
                <input
                  value={draft.qwenPawAgentId}
                  onChange={(e) => setDraft((p) => ({ ...p, qwenPawAgentId: e.target.value }))}
                  placeholder="anxun-safety-agent"
                  className="w-full h-9.5 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[12px] text-[#71717A] block">
                  只读知识库服务（POST /api/v1/search）
                </span>
                <input
                  value={draft.knowledgeApiBase}
                  onChange={(e) => setDraft((p) => ({ ...p, knowledgeApiBase: e.target.value }))}
                  placeholder="留空则仅在演示模式查本地样例库"
                  className="w-full h-9.5 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[12px] text-[#71717A] block">业务记录服务（可选预留）</span>
                <input
                  value={draft.domainApiBase}
                  onChange={(e) => setDraft((p) => ({ ...p, domainApiBase: e.target.value }))}
                  placeholder="当前由浏览器 v3 统一仓持久化"
                  className="w-full h-9.5 px-3 rounded-lg border border-[#E5E5E3] bg-white text-[13px] font-mono"
                />
              </label>
            </div>
          </div>

          {/* Capability Readiness Table */}
          <div className="space-y-2">
            <div className="font-semibold text-[#18181B]">当前端侧已接通与待联调能力清单</div>
            <div className="border border-[#E5E5E3] rounded-xl divide-y divide-[#E5E5E3]">
              {BACKEND_INTEGRATION_CHECKLIST.map((item, i) => (
                <div key={i} className="p-3 flex items-start justify-between gap-3 text-[12.5px]">
                  <div className="space-y-0.5">
                    <div className="font-medium text-[#18181B]">{item.capability}</div>
                    <div className="text-[#71717A]">{item.note}</div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[11.5px] font-medium inline-flex items-center gap-1 ${
                      item.status === 'api_contract_ready_mock_fallback'
                        ? 'bg-[#ECFDF5] text-[#15803D]'
                        : item.status === 'simulated_local'
                          ? 'bg-[#FFF4F0] text-[#DF5A2B]'
                          : 'bg-[#F3F3F1] text-[#71717A]'
                    }`}
                  >
                    {item.status === 'api_contract_ready_mock_fallback' ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> 协议就绪
                      </>
                    ) : item.status === 'simulated_local' ? (
                      '本地模拟'
                    ) : (
                      <>
                        <AlertCircle className="w-3 h-3" /> 待后端接入
                      </>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E5E3]">
            <button
              type="button"
              onClick={() => setSettingsModalOpen(false)}
              className="h-9.5 px-4 rounded-xl border border-[#E5E5E3] bg-white text-[#52525B] cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-9.5 px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white font-medium cursor-pointer"
            >
              保存设置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
