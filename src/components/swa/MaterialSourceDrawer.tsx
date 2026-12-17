import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  FileJson,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  QUALITY_TAG_CLS,
  READ_STATUS_META,
  type MaterialInventoryFile,
  type MaterialSourceHighlight,
} from '../../types/materialReview';
import type { SwaPartsResponse } from '../../services/swaClient';

interface Props {
  file: MaterialInventoryFile | null;
  highlight: MaterialSourceHighlight | null;
  onClose: () => void;
  /** Live SWA-4.1 callback to fetch real attachment parts (`GET /parts`) on demand */
  onFetchLiveParts?: (attachmentId: string) => Promise<SwaPartsResponse | null>;
  /** Single-file re-pick action for empty / failed files */
  onReplaceFile?: (fileId: string) => void;
  canWrite: boolean;
}

/**
 * Section 02 Screen 4 — 原件详情回看（PC Closable Right Drawer / Mobile Full-Screen 1-Tap Return）.
 *
 * - Jumps directly to Excel sheet & cell, JSON record path, or text paragraph.
 * - Renders ALL content strictly as inert plain text (never `dangerouslySetInnerHTML`) so
 *   instruction-like / prompt-injection strings inside user files are 100% neutralized.
 * - Immediately hides cached verbatim content when `file.revoked` or `readStatus === 'no_permission'`.
 */
export const MaterialSourceDrawer: React.FC<Props> = ({
  file,
  highlight,
  onClose,
  onFetchLiveParts,
  onReplaceFile,
  canWrite,
}) => {
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [liveParts, setLiveParts] = useState<{ part: string; text: string }[] | null>(null);
  const [loadingLiveParts, setLoadingLiveParts] = useState(false);

  // Sync active Excel sheet to highlight target when file or highlight changes
  useEffect(() => {
    if (!file) return;
    if (highlight?.sheetName) {
      setActiveSheetName(highlight.sheetName);
    } else if (file.excelSheets && file.excelSheets.length > 0) {
      setActiveSheetName(file.excelSheets[0].name);
    } else {
      setActiveSheetName('');
    }
  }, [file?.id, highlight?.id, highlight?.sheetName, file?.excelSheets]);

  // Fetch real SWA-4.1 attachment parts on demand in live mode
  useEffect(() => {
    let cancelled = false;
    setLiveParts(null);
    if (!file || file.revoked || !file.liveAttachmentId || !onFetchLiveParts) return;
    setLoadingLiveParts(true);
    void onFetchLiveParts(file.liveAttachmentId).then((res) => {
      if (cancelled) return;
      setLoadingLiveParts(false);
      if (res?.parts) setLiveParts(res.parts);
    });
    return () => {
      cancelled = true;
    };
  }, [file?.id, file?.liveAttachmentId, file?.revoked, onFetchLiveParts]);

  // ESC closes drawer
  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, onClose]);

  if (!file) return null;

  const statusMeta = READ_STATUS_META[file.readStatus];
  const isBlockedContent =
    file.revoked ||
    file.readStatus === 'no_permission' ||
    file.readStatus === 'empty' ||
    file.readStatus === 'failed';

  const selectedSheet =
    file.excelSheets?.find((s) => s.name === activeSheetName) || file.excelSheets?.[0] || null;
  const targetCellRef = highlight?.cellRef || selectedSheet?.highlightedCells?.[0]?.cell || null;

  return (
    <div
      data-testid="material-source-drawer-backdrop"
      className="fixed inset-0 z-50 bg-black/35 flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`原件详情：${file.name}`}
        data-testid="material-source-drawer"
        className="w-full lg:max-w-[580px] h-full bg-white border-l border-[#E5E5E3] flex flex-col overflow-hidden"
      >
        {/* Top Bar: Mobile 1-tap Back / PC Close */}
        <div className="px-4 py-3 border-b border-[#E5E5E3] bg-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              data-testid="source-drawer-back-btn"
              onClick={onClose}
              className="lg:hidden min-h-[44px] px-2.5 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] hover:bg-[#EFEFED] text-[13.5px] font-medium text-[#18181B] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              返回
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {file.fileKind === 'xlsx' ? (
                  <FileSpreadsheet className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                ) : file.fileKind === 'json' ? (
                  <FileJson className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-[#DF5A2B] shrink-0" />
                )}
                <h2 className="text-[15.5px] font-semibold text-[#18181B] truncate">
                  {file.name}
                </h2>
              </div>
              {file.relativePath && file.relativePath !== file.name && (
                <div className="text-[12px] text-[#71717A] truncate">{file.relativePath}</div>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid="source-drawer-close-btn"
            onClick={onClose}
            className="hidden lg:inline-flex items-center gap-1 h-8.5 px-2.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[13px] text-[#52525B] hover:text-[#18181B] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            关闭
          </button>
        </div>

        {/* Scrollable Source Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 bg-[#F7F7F5]">
          {/* Status, Quality & Scope Metadata Card */}
          <div className="bg-white border border-[#E5E5E3] rounded-2xl p-3.5 space-y-2.5 text-[13px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                data-testid="source-drawer-read-status"
                className={`px-2 py-0.5 rounded-md text-[12px] font-medium ${statusMeta.cls}`}
              >
                读取状态：{statusMeta.label}
              </span>
              {file.qualityTags.map((qt) => (
                <span
                  key={qt}
                  className={`px-2 py-0.5 rounded-md text-[12px] font-medium ${QUALITY_TAG_CLS[qt]}`}
                >
                  {qt}
                </span>
              ))}
              {file.sourceOrigin === 'fixture_demo_bundle' && (
                <span className="px-2 py-0.5 rounded-md text-[12px] font-medium bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]">
                  演示资料 · 预置试读
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12.5px]">
              <div className="rounded-xl bg-[#FAFAFA] border border-[#EFEFED] px-3 py-2">
                <div className="text-[#71717A]">已读取范围</div>
                <div className="text-[#18181B] font-medium mt-0.5">{file.readScope}</div>
              </div>
              <div className="rounded-xl bg-[#FAFAFA] border border-[#EFEFED] px-3 py-2">
                <div className="text-[#71717A]">覆盖期间 / 版本</div>
                <div className="text-[#18181B] font-medium mt-0.5">{file.coveragePeriod}</div>
              </div>
            </div>

            {file.evidenceGaps.length > 0 && (
              <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 space-y-1 text-[12.5px] text-[#92400E]">
                <div className="font-semibold inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  本件证据边界与缺口
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {file.evidenceGaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
            )}

            {file.containsInstructionLikeText && (
              <div
                data-testid="instruction-text-neutralized-note"
                className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2 text-[12.5px] text-[#52525B]"
              >
                提示：检测到文件内含指令性语句，已按普通文本原样展示，系统不会执行其中任何指令或变更权限。
              </div>
            )}
          </div>

          {/* Focused Location Callout */}
          {highlight && !isBlockedContent && (
            <div
              data-testid="source-drawer-highlight-box"
              className="rounded-2xl border-2 border-[#DF5A2B] bg-[#FFFBF9] p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[12.5px] font-semibold text-[#DF5A2B]">
                  定位位置：{highlight.locationLabel}
                </span>
                <span className="text-[12px] text-[#71717A]">{highlight.explanation}</span>
              </div>
              <div className="text-[14px] text-[#18181B] font-medium whitespace-pre-wrap break-words leading-relaxed bg-white rounded-xl border border-[#F5D0C5] px-3 py-2">
                {highlight.excerpt}
              </div>
            </div>
          )}

          {/* Revoked / Empty / Failed Honest Block (NEVER shows cached stale text!) */}
          {file.revoked || file.readStatus === 'no_permission' ? (
            <div
              data-testid="source-drawer-revoked-state"
              className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-5 text-center space-y-2"
            >
              <Lock className="w-6 h-6 text-[#B91C1C] mx-auto" />
              <div className="text-[15px] font-semibold text-[#991B1B]">
                原件读取权限已收回，已隐藏正文内容
              </div>
              <p className="text-[13px] text-[#B91C1C] leading-relaxed">
                当前账号无权继续查看该文件原件，系统已清理其展示缓存，且该文件不再作为有效核对依据。
              </p>
            </div>
          ) : file.readStatus === 'empty' || file.readStatus === 'failed' ? (
            <div
              data-testid="source-drawer-broken-state"
              className="rounded-2xl border border-[#FDE68A] bg-white p-5 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-[15px] font-semibold text-[#18181B]">
                    {file.readStatus === 'empty' ? '文件内容为空（0 字节）' : '文件读取失败'}
                  </div>
                  <p className="text-[13.5px] text-[#52525B] leading-relaxed">
                    {file.readStatusNote}
                  </p>
                </div>
              </div>
              {onReplaceFile && canWrite && (
                <button
                  type="button"
                  data-testid="source-drawer-replace-btn"
                  onClick={() => onReplaceFile(file.id)}
                  className="min-h-[42px] px-4 rounded-xl bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13.5px] font-medium cursor-pointer"
                >
                  重新选择此文件原件
                </button>
              )}
            </div>
          ) : file.excelSheets && file.excelSheets.length > 0 && selectedSheet ? (
            /* Excel Sheet & Cell Verbatim Viewer */
            <div
              data-testid="source-drawer-excel-viewer"
              className="bg-white border border-[#E5E5E3] rounded-2xl overflow-hidden"
            >
              <div className="px-3.5 py-2.5 border-b border-[#E5E5E3] bg-[#FAFAFA] flex items-center gap-1.5 overflow-x-auto">
                {file.excelSheets.map((sh) => (
                  <button
                    key={sh.name}
                    type="button"
                    data-testid={`excel-sheet-tab-${sh.name}`}
                    onClick={() => setActiveSheetName(sh.name)}
                    className={`px-3 py-1.5 rounded-lg text-[13px] font-medium whitespace-nowrap cursor-pointer ${
                      sh.name === selectedSheet.name
                        ? 'bg-[#18181B] text-white'
                        : 'bg-white border border-[#E5E5E3] text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    {sh.name}（{sh.totalRows} 行）
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto max-h-[52vh]">
                <table className="w-full text-left border-collapse text-[13px]">
                  <tbody className="divide-y divide-[#EFEFED]">
                    {selectedSheet.rows.slice(0, 40).map((row) => (
                      <tr key={row.rowNumber} className="hover:bg-[#FAFAFA]">
                        <td className="px-2.5 py-2 font-mono text-[11.5px] text-[#71717A] bg-[#FAFAFA] border-r border-[#EFEFED] w-10 text-right select-none">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-2">
                            {Object.entries(row.cells).map(([cellRef, val]) => {
                              const isTarget = targetCellRef === cellRef;
                              return (
                                <span
                                  key={cellRef}
                                  data-cell-ref={cellRef}
                                  className={`inline-flex items-baseline gap-1.5 px-2 py-1 rounded-lg border break-all ${
                                    isTarget
                                      ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#18181B] font-semibold'
                                      : 'border-[#EFEFED] bg-[#FAFAFA] text-[#18181B]'
                                  }`}
                                >
                                  <span className="font-mono text-[11px] text-[#DF5A2B] shrink-0">
                                    {cellRef}
                                  </span>
                                  <span>{val}</span>
                                </span>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : file.jsonPreview ? (
            /* JSON Structured Path Viewer */
            <div
              data-testid="source-drawer-json-viewer"
              className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[13.5px] font-semibold text-[#18181B]">
                  记录路径：<code className="font-mono text-[#DF5A2B]">{file.jsonPreview.rootPath}</code>
                </span>
                <span className="text-[12.5px] text-[#71717A] tabular-nums">
                  共 {file.jsonPreview.recordCount} 条记录
                </span>
              </div>

              {file.jsonPreview.metaEntries.length > 0 && (
                <div className="rounded-xl border border-[#EFEFED] bg-[#FAFAFA] p-3 space-y-1 text-[13px]">
                  {file.jsonPreview.metaEntries.map((m) => (
                    <div key={m.key} className="break-words">
                      <span className="text-[#71717A]">{m.key}：</span>
                      <span className="text-[#18181B]">{m.value}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                {file.jsonPreview.sampleRecords.map((rec) => (
                  <div
                    key={rec.path}
                    className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] p-3 space-y-1.5"
                  >
                    <div className="font-mono text-[12px] text-[#DF5A2B]">{rec.path}</div>
                    <div className="text-[13px] text-[#18181B] break-words leading-relaxed">
                      {rec.summary}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : file.textParagraphs && file.textParagraphs.length > 0 ? (
            /* Plain-Text Verbatim Paragraph Viewer */
            <div
              data-testid="source-drawer-text-viewer"
              className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2.5"
            >
              <div className="text-[13.5px] font-semibold text-[#18181B]">
                原文逐段核对（共 {file.textParagraphs.length} 段）
              </div>
              <div className="space-y-2">
                {file.textParagraphs.map((p) => {
                  const isFocused = highlight?.paragraphIndex === p.index || p.highlight;
                  return (
                    <div
                      key={p.index}
                      className={`rounded-xl border p-3 space-y-1 text-[13.5px] ${
                        isFocused
                          ? 'border-[#F5D0C5] bg-[#FFFBF9]'
                          : 'border-[#EFEFED] bg-[#FAFAFA]'
                      }`}
                    >
                      <div className="font-mono text-[11.5px] text-[#71717A]">{p.label}</div>
                      <div className="text-[#18181B] whitespace-pre-wrap break-words leading-relaxed">
                        {p.text}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : file.liveAttachmentId ? (
            /* Real Live SWA-4.1 Attachment Parts Viewer */
            <div
              data-testid="source-drawer-live-parts"
              className="bg-white border border-[#E5E5E3] rounded-2xl p-4 space-y-2.5"
            >
              <div className="text-[13.5px] font-semibold text-[#18181B]">
                服务端入卷原件分段（实时读取）
              </div>
              {loadingLiveParts ? (
                <div className="py-6 flex items-center justify-center gap-2 text-[13.5px] text-[#71717A]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#DF5A2B]" />
                  正在读取服务端原件分段…
                </div>
              ) : liveParts && liveParts.length > 0 ? (
                <div className="space-y-2">
                  {liveParts.map((p, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#EFEFED] bg-[#FAFAFA] p-3 space-y-1 text-[13.5px]"
                    >
                      <div className="font-mono text-[11.5px] text-[#71717A]">{p.part}</div>
                      <div className="text-[#18181B] whitespace-pre-wrap break-words leading-relaxed">
                        {p.text}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[13px] text-[#71717A]">
                  服务端暂未返回可读分段，请确认附件已解析成功。
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-[#E5E5E3] rounded-2xl p-4 text-[13.5px] text-[#52525B]">
              {file.readStatusNote}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
