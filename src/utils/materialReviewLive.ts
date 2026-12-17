import type { Attachment, Task } from '../types/swaProtocol.ts';
import type {
  MaterialFileKind,
  MaterialInventoryFile,
  MaterialPurposeTag,
  MaterialQualityTag,
  MaterialReadStatus,
  MaterialRecommendation,
  MaterialSourceHighlight,
} from '../types/materialReview.ts';

/**
 * LIVE-SAFE Material Review Mapper (used in `npm run build:live` and real SWA-4.1联调).
 *
 * - Strictly ZERO demo datasets, ZERO fixture enterprises, ZERO fake parsers, ZERO new HTTP paths!
 * - Maps ONLY real SWA-4.1 `Task.attachments`, `Task.refs`, and `GET /parts` responses.
 * - Honestly explains what live SWA-4.1 currently supports (TXT/DOCX/PDF) and blocks unsupported
 *   formats (Excel/JSON/folders/images) client-side before calling `/upload`.
 */

export const LIVE_SUPPORTED_EXTENSIONS = ['.txt', '.docx', '.pdf'] as const;

export function inferLiveFileKind(filename: string): MaterialFileKind {
  const lower = (filename || '').toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'xlsx';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'txt';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pdf')) return 'pdf';
  return 'unknown';
}

export function isSupportedInLiveSwa(filename: string): boolean {
  const lower = (filename || '').toLowerCase();
  return LIVE_SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function mapAttachmentReadStatus(att: Attachment): {
  status: MaterialReadStatus;
  note: string;
} {
  const s = (att.status || '').toLowerCase();
  if (s === 'readable' || s === 'ok' || s === 'ready') {
    if (att.count === 0) {
      return { status: 'empty', note: att.message || '服务端未提取到可读文本段落' };
    }
    return {
      status: 'full_detail',
      note: att.message || `已读取 ${att.count} 段文本，可随时展开核对原件`,
    };
  }
  if (s === 'partial' || s === 'warning') {
    return {
      status: 'sampled',
      note: att.message || `部分段落可读（共 ${att.count} 段），其余部分需核对原件`,
    };
  }
  if (s === 'failed' || s === 'error' || s === 'unreadable') {
    return { status: 'failed', note: att.message || '服务端解析失败，请核对原件或重新上传' };
  }
  if (s === 'forbidden' || s === 'revoked') {
    return { status: 'no_permission', note: att.message || '当前无权读取此原件' };
  }
  return { status: 'metadata_only', note: att.message || '当前仅见题录信息，待读取明细' };
}

function mapCategoryToPurpose(category: Attachment['category']): MaterialPurposeTag[] {
  switch (category) {
    case '企业制度':
      return ['制度或纪要'];
    case '现场记录':
      return ['现场记录'];
    case '分工材料':
      return ['口径说明'];
    default:
      return ['待定'];
  }
}

function mapVersionToQualityTags(version: string): MaterialQualityTag[] {
  const tags: MaterialQualityTag[] = [];
  if (/草案|征求意见稿|讨论稿|未签字/.test(version)) {
    tags.push('草案');
  } else if (/正式|已发|生效/.test(version)) {
    tags.push('正式发布');
  }
  if (/待核/.test(version)) {
    tags.push('口径待核');
  }
  return tags;
}

export function buildLiveInventoryFromTask(
  task: Task,
  overrides?: Record<
    string,
    {
      purposeTags?: MaterialPurposeTag[];
      purposeEditedByUser?: boolean;
      skipped?: boolean;
    }
  >,
): MaterialInventoryFile[] {
  return (task.attachments || []).map((att) => {
    const read = mapAttachmentReadStatus(att);
    const suggestedPurpose = mapCategoryToPurpose(att.category);
    const ov = overrides?.[att.id];
    const qualityTags = mapVersionToQualityTags(att.version || '');
    const relatedRefs = (task.refs || []).filter(
      (r) => r.source_id === att.id || r.title === att.name,
    );
    const highlights: MaterialSourceHighlight[] = relatedRefs.map((r, idx) => ({
      id: `live-hl-${att.id}-${idx}`,
      fileId: att.id,
      fileName: att.name,
      locationLabel: `${att.name} · ${r.location_summary || r.location || '原文引用'}`,
      excerpt: r.quote || '',
      explanation: r.valid ? `本任务引用 [${r.ref}]（${r.version || att.version}）` : '引用已失效',
    }));

    const gaps: string[] = [];
    if (read.status === 'empty') gaps.push('未提取到可读文本内容，需核对原件或重新上传');
    if (read.status === 'failed') gaps.push('服务端解析失败，当前内容不可作为依据');
    if (qualityTags.includes('草案')) gaps.push('版本标识含草案/未签字提示，暂不能作为最终生效依据');
    if (qualityTags.includes('口径待核')) gaps.push('版本现行有效性待核');

    return {
      id: att.id,
      name: att.name,
      relativePath: att.name,
      fileKind: inferLiveFileKind(att.name),
      sizeBytes: 0,
      contentDigest: `live:${att.id}:${att.count}:${att.status}`,
      liveAttachmentId: att.id,
      readStatus: read.status,
      readStatusNote: read.note,
      qualityTags,
      suggestedPurposeTags: suggestedPurpose,
      purposeTags: ov?.purposeTags || suggestedPurpose,
      purposeEditedByUser: Boolean(ov?.purposeEditedByUser),
      coveragePeriod: att.version || '以原件正文为准',
      summary: `${att.category} · ${att.message || `已入卷 ${att.count} 段`}`,
      readScope:
        att.count > 0
          ? `服务端已入卷 ${att.count} 个分段（点击查看原件可实时调取分段正文）`
          : '服务端暂无可读分段',
      evidenceGaps: gaps,
      skipped: Boolean(ov?.skipped),
      revoked: read.status === 'no_permission',
      sourceOrigin: 'live_server',
      highlights,
    };
  });
}

export function buildLiveRecommendations(
  goal: string,
  files: MaterialInventoryFile[],
): MaterialRecommendation[] {
  const activeFiles = files.filter((f) => !f.skipped && !f.revoked);
  const readable = activeFiles.filter(
    (f) => f.readStatus === 'full_detail' || f.readStatus === 'sampled',
  );
  const broken = activeFiles.filter(
    (f) => f.readStatus === 'empty' || f.readStatus === 'failed' || f.readStatus === 'no_permission',
  );
  const drafts = readable.filter((f) => f.qualityTags.includes('草案'));
  const trimmedGoal = goal.trim();

  const recs: MaterialRecommendation[] = [];

  if (readable.length > 0) {
    recs.push({
      id: 'live-rec-ready-review',
      group: 'ready',
      title: trimmedGoal ? `围绕「${trimmedGoal.slice(0, 22)}」开展已入卷资料核对` : '核对已入卷资料的事实与口径依据',
      summary: `当前已有 ${readable.length} 份可读资料完成入卷，可逐份查看原件分段，或在右侧协办助手中围绕原件提问（默认仅讨论，不自动改底稿）。`,
      matchesUserGoal: Boolean(trimmedGoal),
      supportingHighlights: readable.slice(0, 3).map((f) => ({
        id: `live-sup-${f.id}`,
        fileId: f.id,
        fileName: f.name,
        locationLabel: `${f.name} · 服务端分段`,
        excerpt: f.summary,
        explanation: f.readScope,
      })),
      missingItems: [],
      gapImpact: '',
      suggestedNextAction: '查看原件分段或打开协办助手提问',
    });
  }

  if (drafts.length > 0) {
    recs.push({
      id: 'live-rec-partial-drafts',
      group: 'partial',
      title: '核验草案/待核版本文件的正式生效状态',
      summary: `已入卷资料中包含 ${drafts.length} 份标注为草案或版本待核的文件，需先确认是否有正式发布版后再写入核查底稿。`,
      matchesUserGoal: /版本|正式|发布|口径|制度/.test(trimmedGoal),
      supportingHighlights: drafts.map((f) => ({
        id: `live-draft-${f.id}`,
        fileId: f.id,
        fileName: f.name,
        locationLabel: `${f.name} · 版本状态`,
        excerpt: f.summary,
        explanation: '含草案或版本待核标记',
      })),
      missingItems: ['对应制度/文件的正式发布版或签认记录'],
      gapImpact: '未核实正式版本前，仅可记录待核条件，不可直接定责或作为最终依据。',
      suggestedNextAction: '补充正式发布文件或记录待核条件',
    });
  }

  if (broken.length > 0 || readable.length === 0) {
    recs.push({
      id: 'live-rec-missing-files',
      group: 'missing_material',
      title: readable.length === 0 ? '补充本次核查所需的可读原始资料' : '重新核对或替换无法读取的文件',
      summary:
        readable.length === 0
          ? '本任务尚未入卷可读资料（当前线上联调支持 TXT、DOCX、PDF）。补充原件后即可逐段查看并辅助梳理事实与缺口。'
          : `有 ${broken.length} 份资料处于空件或解析失败状态，无法作为有效核查依据。`,
      matchesUserGoal: true,
      supportingHighlights: broken.map((f) => ({
        id: `live-broken-${f.id}`,
        fileId: f.id,
        fileName: f.name,
        locationLabel: `${f.name} · 状态异常`,
        excerpt: f.readStatusNote,
        explanation: '原件未提取到可读文本',
      })),
      missingItems:
        readable.length === 0
          ? ['现场巡查记录、制度文件或说明文档（TXT / DOCX / PDF）']
          : broken.map((f) => `${f.name}（${f.readStatusNote}）`),
      gapImpact: '缺少可读原件时，系统不会编造企业数据或自动生成隐患结论。',
      suggestedNextAction: '上传可读原件（TXT / DOCX / PDF）',
    });
  }

  return recs;
}

export function buildGoalOnlyGuidance(goal: string): {
  headline: string;
  suggestedMaterials: string[];
  caveat: string;
} {
  const g = goal.trim();
  const materials: string[] = [];
  if (/季度|每月|单数|数量|统计|产量|台账/.test(g)) {
    materials.push('覆盖完整目标期间的原始导出台账（例如逐月明细表及口径说明页）');
    materials.push('现行正式发布的统计口径或执行说明（注意区分正式发布版与征求意见稿）');
    materials.push('如涉及多系统导出，补充来源系统说明以便识别重复单号');
  } else if (/正式|发布|版本|制度|口径|修订/.test(g)) {
    materials.push('相关制度、会议纪要或执行通知的正式发布原件');
    materials.push('如有修订稿或征求意见稿，可一并放入以便对照确认生效版本');
  } else if (/覆盖率|应查|清单|漏查/.test(g)) {
    materials.push('当期应查对象清单（全量对象名录）');
    materials.push('当期实际检查记录或巡查台账');
  } else {
    materials.push('与本次核对主题直接相关的原始记录、导出台账或现场说明');
    materials.push('现行有效的制度、口径说明或分工文件');
  }
  return {
    headline: g ? `围绕「${g}」，建议先准备以下资料后再开始盘点` : '建议先准备本次核对所需的基础资料',
    suggestedMaterials: materials,
    caveat: '当前未上传任何企业资料，系统仅提供所需材料准备清单，不会编造企业数值、覆盖期间或核查结论。',
  };
}
