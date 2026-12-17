/**
 * Section 02《资料协同排查》Shared UI Display Model.
 *
 * Pure frontend display types — NEVER adds fields to SWA-4.1 wire protocol (`src/types/swaProtocol.ts`).
 * Strictly separates:
 * - `readStatus` (reading state: unread / metadata_only / sampled / full_detail / empty / failed / no_permission)
 * - `qualityTags` (content nature: 正式发布 / 草案 / 辅助资料 / 重复候选 / 口径待核)
 * - `purposeTags` (editable multi-tag business purpose with original suggestion + adopt/undo preservation)
 */

export type MaterialReadStatus =
  | 'unread'
  | 'metadata_only'
  | 'sampled'
  | 'full_detail'
  | 'empty'
  | 'failed'
  | 'no_permission';

export type MaterialQualityTag =
  | '正式发布'
  | '草案'
  | '辅助资料'
  | '重复候选'
  | '口径待核';

export type MaterialPurposeTag =
  | '台账主表'
  | '口径说明'
  | '辅助抽样'
  | '制度或纪要'
  | '现场记录'
  | '检查对象清单'
  | '待定';

export const ALL_MATERIAL_PURPOSE_TAGS: MaterialPurposeTag[] = [
  '台账主表',
  '口径说明',
  '辅助抽样',
  '制度或纪要',
  '现场记录',
  '检查对象清单',
  '待定',
];

export type MaterialFileKind = 'xlsx' | 'json' | 'txt' | 'docx' | 'pdf' | 'unknown';

export interface MaterialExcelSheetPreview {
  name: string;
  headers: string[];
  rows: { rowNumber: number; cells: Record<string, string> }[];
  totalRows: number;
  highlightedCells: { cell: string; label: string; value: string }[];
}

export interface MaterialJsonPreview {
  rootPath: string;
  recordCount: number;
  sampleRecords: { path: string; summary: string; rawText: string }[];
  metaEntries: { key: string; value: string }[];
}

export interface MaterialTextParagraph {
  index: number;
  label: string;
  text: string;
  highlight?: boolean;
}

export interface MaterialSourceHighlight {
  id: string;
  fileId: string;
  fileName: string;
  locationLabel: string; // e.g. "原始01.xlsx / 说明 / C7" or "纪要_已发.txt · 第 1 段"
  sheetName?: string;
  cellRef?: string;
  jsonPath?: string;
  paragraphIndex?: number;
  excerpt: string;
  explanation: string;
}

export interface MaterialInventoryFile {
  id: string;
  /** Original uploaded filename (never overwritten when renaming/editing tags) */
  name: string;
  /** Relative folder path if selected via folder upload or demo bundle */
  relativePath: string;
  fileKind: MaterialFileKind;
  sizeBytes: number;
  /** Content digest so analysis follows file content even if renamed or replaced under same name */
  contentDigest: string;
  /** Live SWA-4.1 attachment ID when backed by real server attachment */
  liveAttachmentId?: string;
  /** Strictly separated read state */
  readStatus: MaterialReadStatus;
  readStatusNote: string;
  /** Strictly separated content quality/nature tags */
  qualityTags: MaterialQualityTag[];
  /** Suggested content purposes (preserved so user can adopt or undo anytime) */
  suggestedPurposeTags: MaterialPurposeTag[];
  /** Active displayed purpose tags (starts from suggested; user editable) */
  purposeTags: MaterialPurposeTag[];
  /** True when user explicitly edited purpose tags */
  purposeEditedByUser: boolean;
  /** Coverage period discovered from content (e.g. "2026-01 至 2026-02（3 月未知）") */
  coveragePeriod: string;
  /** Concise factual summary of what this file actually contains */
  summary: string;
  /** Honest read scope note (e.g. "已读取全部 2 个工作表，共 22 条记录" or "仅试读题录") */
  readScope: string;
  /** Specific gaps discovered inside this file */
  evidenceGaps: string[];
  /** Whether user marked this file skipped for current check */
  skipped: boolean;
  /** Whether permission to read this file was revoked (hides verbatim content immediately!) */
  revoked: boolean;
  /** Whether content came from fixture demo dataset vs user upload vs live server */
  sourceOrigin: 'live_server' | 'fixture_user_file' | 'fixture_demo_bundle';
  /** Flag when adversarial/instruction-like text was neutralized as plain text */
  containsInstructionLikeText?: boolean;
  /** Structured previews (ALWAYS omitted/cleared when revoked === true!) */
  excelSheets?: MaterialExcelSheetPreview[];
  jsonPreview?: MaterialJsonPreview;
  textParagraphs?: MaterialTextParagraph[];
  highlights: MaterialSourceHighlight[];
}

export type RecommendationGroupKey = 'ready' | 'partial' | 'missing_material';

export interface MaterialRecommendation {
  id: string;
  group: RecommendationGroupKey;
  title: string;
  summary: string;
  /** Direct relevance boost when matching user's stated goal */
  matchesUserGoal: boolean;
  /** Verbatim citations referencing inventory files & exact locations */
  supportingHighlights: MaterialSourceHighlight[];
  /** Missing conditions or files that block full conclusion */
  missingItems: string[];
  /** Plain-language explanation of what this gap prevents */
  gapImpact: string;
  /** Suggested user action label */
  suggestedNextAction: string;
  /** User can defer / dismiss secondary suggestions without losing data */
  deferred?: boolean;
}

export interface MaterialReviewSessionState {
  taskId: string;
  goal: string;
  /** Whether the user has executed inventory (or only checked required materials) */
  phase: 'intake' | 'goal_guidance' | 'inventoried';
  lastInventoriedAt: string | null;
  files: MaterialInventoryFile[];
  recommendations: MaterialRecommendation[];
  deferredRecommendationIds: string[];
  /** Label shown when fixture demo dataset is loaded (NEVER used in live build!) */
  demoBundleLabel?: string | null;
}

export const READ_STATUS_META: Record<
  MaterialReadStatus,
  { label: string; cls: string }
> = {
  unread: {
    label: '未读',
    cls: 'bg-[#F3F3F1] text-[#52525B] border border-[#E5E5E3]',
  },
  metadata_only: {
    label: '仅题录',
    cls: 'bg-[#F4F4F5] text-[#52525B] border border-[#D4D4D8]',
  },
  sampled: {
    label: '已试读',
    cls: 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]',
  },
  full_detail: {
    label: '已读明细',
    cls: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]',
  },
  empty: {
    label: '空件',
    cls: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]',
  },
  failed: {
    label: '失败',
    cls: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
  },
  no_permission: {
    label: '缺权限',
    cls: 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]',
  },
};

export const QUALITY_TAG_CLS: Record<MaterialQualityTag, string> = {
  正式发布: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]',
  草案: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]',
  辅助资料: 'bg-[#F3F3F1] text-[#52525B] border border-[#E5E5E3]',
  重复候选: 'bg-[#FFF4F0] text-[#DF5A2B] border border-[#F5D0C5]',
  口径待核: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
};
