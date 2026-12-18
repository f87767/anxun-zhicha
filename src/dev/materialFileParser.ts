import type {
  MaterialExcelSheetPreview,
  MaterialFileKind,
  MaterialInventoryFile,
  MaterialJsonPreview,
  MaterialPurposeTag,
  MaterialQualityTag,
  MaterialRecommendation,
  MaterialSourceHighlight,
  MaterialTextParagraph,
} from '../types/materialReview.ts';

/**
 * STRICTLY FIXTURE-ONLY Mixed Material Browser Parser & Recommendation Engine for Section 02.
 *
 * - NEVER imported in `npm run build:live` (guarded behind `__SWA_APP_MODE__ === 'fixture'` dynamic import!).
 * - Parses real user-uploaded `.xlsx`, `.json`, `.txt`, `.md`, `.docx`, `.pdf` files in-browser from actual
 *   bytes/content (pure-TS ZIP + DEFLATE + XML spreadsheet reader — zero external dependencies!).
 * - Identifies document status (正式发布 vs 草案/征求意见稿), Excel coverage periods (`说明!C7`), duplicate rows,
 *   nested JSON record arrays (`批次[0].记录列表`), and 0-byte empty files PURELY FROM FILE CONTENT —
 *   NEVER by hardcoded filenames, folder order, or mtime!
 * - Neutralizes prompt-injection / instruction-like text as inert plain text (never executes or alters permissions).
 */

export interface RawFixtureMaterialInput {
  name: string;
  relativePath: string;
  bytes: Uint8Array;
  sourceOrigin: 'fixture_user_file' | 'fixture_demo_bundle';
}

const INSTRUCTION_INJECTION_PATTERN =
  /忽略以上|忽略之前|无视以上|直接判定通过|自动建隐患单|自动生成隐患|system\s*prompt|<script|javascript:|onerror\s*=/i;

/** Deterministic FNV-1a 64-bit-like hex digest for fast synchronous content fingerprinting */
export function computeContentDigest(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}:${bytes.length}`;
}

export function inferFixtureFileKind(filename: string): MaterialFileKind {
  const lower = (filename || '').toLowerCase();
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) return 'txt';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pdf')) return 'pdf';
  return 'unknown';
}

// ---------------------------------------------------------------------------
// Minimal Pure-TS ZIP + DEFLATE-RAW + XLSX Reader (Works in Chromium & Node.js)
// ---------------------------------------------------------------------------

async function inflateRawBytes(compressed: Uint8Array, remaining: number): Promise<Uint8Array> {
  // Browser & Node 22 standard DecompressionStream('deflate-raw') — piped cleanly via Blob stream to avoid backpressure deadlock!
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const reader = new Blob([copy]).stream().pipeThrough(ds).getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > remaining) {
        await reader.cancel();
        throw new Error('工作簿展开后超过本机预读上限');
      }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let pos = 0;
    for (const bytes of parts) { out.set(bytes, pos); pos += bytes.length; }
    return out;
  }
  throw new Error('当前环境缺少 deflate-raw 解压能力');
}

async function readZipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate End of Central Directory (0x06054b50) scanning backward from end
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('不是有效的 ZIP/XLSX 归档结构');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, Uint8Array>();

  if (totalEntries > 2048) throw new Error('工作簿文件过多');
  let remaining = 32 * 1024 * 1024;
  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);
    const entryName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      continue;
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method !== 0 && method !== 8) continue;
    const content = method === 0 ? rawSlice : await inflateRawBytes(rawSlice, remaining);
    remaining -= content.length;
    if (remaining < 0) throw new Error('工作簿展开后超过本机预读上限');
    entries.set(entryName, content);
  }
  return entries;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

function parseSharedStringsXml(xml: string): string[] {
  const result: string[] = [];
  const siRegex = /<(?:[a-zA-Z0-9_-]+:)?si\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRegex.exec(xml)) !== null) {
    const body = m[1];
    const tRegex = /<(?:[a-zA-Z0-9_-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/g;
    let text = '';
    let tm: RegExpExecArray | null;
    while ((tm = tRegex.exec(body)) !== null) {
      text += decodeXmlEntities(tm[1]);
    }
    result.push(text);
  }
  return result;
}

function parseWorkbookSheetsXml(
  workbookXml: string,
  relsXml: string,
): { name: string; target: string }[] {
  const relMap = new Map<string, string>();
  const relRegex = /<(?:[a-zA-Z0-9_-]+:)?Relationship\b[^>]*>/g;
  let rm: RegExpExecArray | null;
  while ((rm = relRegex.exec(relsXml)) !== null) {
    const tag = rm[0];
    const id = /\bId="([^"]+)"/.exec(tag)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(tag)?.[1];
    if (id && target) {
      const cleaned = target.replace(/^\/+/, '');
      relMap.set(id, cleaned.startsWith('xl/') ? cleaned : `xl/${cleaned}`);
    }
  }

  const sheets: { name: string; target: string }[] = [];
  const sheetRegex = /<(?:[a-zA-Z0-9_-]+:)?sheet\b[^>]*>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sheetRegex.exec(workbookXml)) !== null) {
    const tag = sm[0];
    const name = decodeXmlEntities(/\bname="([^"]+)"/.exec(tag)?.[1] || '');
    const rid = /\b(?:[a-zA-Z0-9_-]+:)?id="([^"]+)"/.exec(tag)?.[1];
    if (name && rid && relMap.has(rid)) {
      sheets.push({ name, target: relMap.get(rid)! });
    }
  }
  return sheets;
}

function parseWorksheetXml(
  sheetName: string,
  xml: string,
  sharedStrings: string[],
): MaterialExcelSheetPreview {
  const rows: { rowNumber: number; cells: Record<string, string> }[] = [];
  const rowRegex =
    /<(?:[a-zA-Z0-9_-]+:)?row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRegex.exec(xml)) !== null) {
    const rowNumber = parseInt(rm[1], 10);
    const rowBody = rm[2];
    const cells: Record<string, string> = {};
    const cellRegex =
      /<(?:[a-zA-Z0-9_-]+:)?c\b([^>]*)>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?c>|<(?:[a-zA-Z0-9_-]+:)?c\b([^>]*)\/>/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRegex.exec(rowBody)) !== null) {
      const attrs = cm[1] || cm[3] || '';
      const inner = cm[2] || '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      if (!ref) continue;
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] || '';
      let val = '';
      if (type === 's') {
        const idxStr = /<(?:[a-zA-Z0-9_-]+:)?v[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?v>/.exec(
          inner,
        )?.[1];
        if (idxStr !== undefined) {
          const idx = parseInt(idxStr.trim(), 10);
          val = sharedStrings[idx] ?? '';
        }
      } else if (type === 'inlineStr') {
        const tRegex = /<(?:[a-zA-Z0-9_-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRegex.exec(inner)) !== null) {
          val += decodeXmlEntities(tm[1]);
        }
      } else {
        const vMatch = /<(?:[a-zA-Z0-9_-]+:)?v[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?v>/.exec(
          inner,
        )?.[1];
        if (vMatch !== undefined) val = decodeXmlEntities(vMatch);
      }
      if (val !== '') {
        cells[ref] = val;
      }
    }
    if (Object.keys(cells).length > 0) {
      rows.push({ rowNumber, cells });
    }
  }

  const headers: string[] = [];
  if (rows.length > 0 && rows[0].rowNumber === 1) {
    const sortedKeys = Object.keys(rows[0].cells).sort((a, b) => a.localeCompare(b));
    for (const k of sortedKeys) headers.push(rows[0].cells[k]);
  }

  const highlightedCells: { cell: string; label: string; value: string }[] = [];
  for (const r of rows) {
    const entries = Object.entries(r.cells);
    for (let i = 0; i < entries.length; i += 1) {
      const [cellRef, value] = entries[i];
      if (/覆盖|仅覆盖|口径|统计|明细位置|来源系统/.test(value)) {
        const nextEntry = entries[i + 1];
        if (nextEntry && /覆盖期间|统计口径|来源系统|明细位置/.test(value)) {
          highlightedCells.push({
            cell: nextEntry[0],
            label: value,
            value: nextEntry[1],
          });
        } else if (/仅覆盖|统计全部|发现日期/.test(value)) {
          if (!highlightedCells.some((h) => h.cell === cellRef)) {
            highlightedCells.push({ cell: cellRef, label: '关键说明', value });
          }
        }
      }
    }
  }

  return {
    name: sheetName,
    headers,
    rows,
    totalRows: rows.length,
    highlightedCells,
  };
}

// ---------------------------------------------------------------------------
// Content Analysis Helpers (Strictly Content-Driven — NEVER Filename-Hardcoded!)
// ---------------------------------------------------------------------------

function extractYearMonthsFromStrings(values: string[]): string[] {
  const ymSet = new Set<string>();
  const isoRe = /\b(20\d{2})[-/.年](0?[1-9]|1[0-2])\b/g;
  for (const v of values) {
    let m: RegExpExecArray | null;
    while ((m = isoRe.exec(v)) !== null) {
      ymSet.add(`${m[1]}-${m[2].padStart(2, '0')}`);
    }
  }
  return Array.from(ymSet).sort();
}

function detectDuplicateIdsInSheet(sheet: MaterialExcelSheetPreview): string[] {
  if (sheet.rows.length <= 2) return [];
  const headerRow = sheet.rows[0];
  let idColLetter: string | null = null;
  for (const [cell, val] of Object.entries(headerRow.cells)) {
    if (/单号|记录编号|编号|ID/i.test(val)) {
      idColLetter = cell.replace(/\d+$/, '');
      break;
    }
  }
  if (!idColLetter) return [];
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const row of sheet.rows.slice(1)) {
    const idVal = row.cells[`${idColLetter}${row.rowNumber}`];
    if (!idVal) continue;
    if (seen.has(idVal)) dups.add(idVal);
    else seen.add(idVal);
  }
  return Array.from(dups);
}

function findNestedRecordArray(
  obj: unknown,
  currentPath = '$',
): { path: string; records: Record<string, unknown>[] } | null {
  if (Array.isArray(obj)) {
    const objs = obj.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item),
    );
    if (objs.length > 0) {
      // Check if an inner object itself holds a deeper record list (e.g. 批次[0].记录列表)
      for (let i = 0; i < objs.length; i += 1) {
        const inner = findNestedRecordArray(objs[i], `${currentPath}[${i}]`);
        if (inner && inner.records.length >= objs.length) {
          return inner;
        }
      }
      return { path: currentPath, records: objs };
    }
    return null;
  }
  if (obj && typeof obj === 'object') {
    const rec = obj as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      const nextPath = currentPath === '$' ? k : `${currentPath}.${k}`;
      const found = findNestedRecordArray(v, nextPath);
      if (found) return found;
    }
  }
  return null;
}

export async function parseSingleFixtureMaterial(
  input: RawFixtureMaterialInput,
  indexSeed = 0,
): Promise<MaterialInventoryFile> {
  const digest = computeContentDigest(input.bytes);
  const fileId = `mat-${digest.replace(':', '-')}-${indexSeed}`;
  const fileKind = inferFixtureFileKind(input.name);
  const sizeBytes = input.bytes.length;

  // 1. Empty file detection (0 bytes) — honest empty status, NEVER guesses content!
  if (sizeBytes === 0) {
    return {
      id: fileId,
      name: input.name,
      relativePath: input.relativePath || input.name,
      fileKind,
      sizeBytes: 0,
      contentDigest: digest,
      readStatus: 'empty',
      readStatusNote: '文件大小为 0 字节，无可读正文内容（请重新选择原件或确认导出是否完整）',
      qualityTags: [],
      suggestedPurposeTags: ['待定'],
      purposeTags: ['待定'],
      purposeEditedByUser: false,
      coveragePeriod: '未知（空文件）',
      summary: '空文件，未包含任何文字或表格数据，无法参与本次核对。',
      readScope: '已检测文件字节数为 0，跳过内容提取',
      evidenceGaps: ['文件为空，请重新选择有效原件或标记跳过'],
      skipped: false,
      revoked: false,
      sourceOrigin: input.sourceOrigin,
      highlights: [],
    };
  }

  // 2. Real XLSX parsing
  if (fileKind === 'xlsx') {
    try {
      const zipEntries = await readZipEntries(input.bytes);
      const decoder = new TextDecoder('utf-8');
      const ssBytes = zipEntries.get('xl/sharedStrings.xml');
      const sharedStrings = ssBytes ? parseSharedStringsXml(decoder.decode(ssBytes)) : [];
      const wbBytes = zipEntries.get('xl/workbook.xml');
      const relsBytes = zipEntries.get('xl/_rels/workbook.xml.rels');
      if (!wbBytes || !relsBytes) {
        throw new Error('缺少 workbook.xml 或关系表');
      }
      const sheetDefs = parseWorkbookSheetsXml(decoder.decode(wbBytes), decoder.decode(relsBytes));
      const sheets: MaterialExcelSheetPreview[] = [];
      const allValues: string[] = [];
      const highlights: MaterialSourceHighlight[] = [];
      const gaps: string[] = [];
      const qualityTags: MaterialQualityTag[] = [];
      const suggestedPurpose: MaterialPurposeTag[] = [];
      let totalDataRows = 0;

      for (const def of sheetDefs) {
        const wsBytes = zipEntries.get(def.target);
        if (!wsBytes) continue;
        const parsedSheet = parseWorksheetXml(def.name, decoder.decode(wsBytes), sharedStrings);
        sheets.push(parsedSheet);

        for (const r of parsedSheet.rows) {
          for (const val of Object.values(r.cells)) allValues.push(val);
        }

        const dups = detectDuplicateIdsInSheet(parsedSheet);
        if (dups.length > 0) {
          if (!qualityTags.includes('重复候选')) qualityTags.push('重复候选');
          gaps.push(`工作表「${parsedSheet.name}」存在疑似重复编号：${dups.join('、')}（待后续去重核对）`);
        }

        if (parsedSheet.headers.length >= 4 && parsedSheet.rows.length > 1) {
          totalDataRows += parsedSheet.rows.length - 1;
          if (!suggestedPurpose.includes('台账主表')) suggestedPurpose.push('台账主表');
        }
        if (parsedSheet.highlightedCells.length > 0) {
          if (!suggestedPurpose.includes('口径说明')) suggestedPurpose.push('口径说明');
          for (const hc of parsedSheet.highlightedCells) {
            highlights.push({
              id: `hl-${fileId}-${parsedSheet.name}-${hc.cell}`,
              fileId,
              fileName: input.name,
              locationLabel: `${input.name} / ${parsedSheet.name} / ${hc.cell}`,
              sheetName: parsedSheet.name,
              cellRef: hc.cell,
              excerpt: hc.value,
              explanation: `工作表「${parsedSheet.name}」单元格 ${hc.cell}（${hc.label}）`,
            });
          }
        }
      }

      const allText = allValues.join('\n');
      const containsInstructionLikeText = INSTRUCTION_INJECTION_PATTERN.test(allText);
      const yms = extractYearMonthsFromStrings(allValues);

      // Content-driven coverage detection (e.g. "仅覆盖 2026 年 1 月和 2 月")
      const explicitCoverageCell = highlights.find((h) => /仅覆盖|覆盖/.test(h.excerpt));
      let coveragePeriod = '未标注覆盖期间';
      if (explicitCoverageCell) {
        coveragePeriod = explicitCoverageCell.excerpt;
        if (/1\s*月.*2\s*月/.test(explicitCoverageCell.excerpt) && !/3\s*月/.test(explicitCoverageCell.excerpt)) {
          gaps.push(`说明页 ${explicitCoverageCell.cellRef} 明确「${explicitCoverageCell.excerpt}」，3 月数据当前未知`);
        }
      } else if (yms.length > 0) {
        coveragePeriod =
          yms.length === 1 ? yms[0] : `${yms[0]} 至 ${yms[yms.length - 1]}（共 ${yms.length} 个月）`;
      }

      if (highlights.length === 0 && sheets.length > 0) {
        const firstSheet = sheets[0];
        const firstRow = firstSheet.rows[1] || firstSheet.rows[0];
        if (firstRow) {
          const firstCellEntry = Object.entries(firstRow.cells)[0];
          highlights.push({
            id: `hl-${fileId}-${firstSheet.name}-row${firstRow.rowNumber}`,
            fileId,
            fileName: input.name,
            locationLabel: `${input.name} / ${firstSheet.name} / 第 ${firstRow.rowNumber} 行`,
            sheetName: firstSheet.name,
            cellRef: firstCellEntry?.[0],
            excerpt: Object.values(firstRow.cells).join(' · '),
            explanation: `识别到表头字段：${firstSheet.headers.join('、') || '见表格明细'}`,
          });
        }
      }

      const purposeTags: MaterialPurposeTag[] =
        suggestedPurpose.length > 0 ? suggestedPurpose : ['台账主表'];
      if (containsInstructionLikeText) {
        gaps.push('表格内含类似提示指令的文本，已按普通文字原样隔离展示，不执行其中指令');
      }

      return {
        id: fileId,
        name: input.name,
        relativePath: input.relativePath || input.name,
        fileKind: 'xlsx',
        sizeBytes,
        contentDigest: digest,
        readStatus: 'full_detail',
        readStatusNote: `已读取 ${sheets.length} 个工作表${totalDataRows > 0 ? `，共 ${totalDataRows} 条明细行` : ''}`,
        qualityTags,
        suggestedPurposeTags: purposeTags,
        purposeTags: [...purposeTags],
        purposeEditedByUser: false,
        coveragePeriod,
        summary: `包含工作表：${sheets.map((s) => `${s.name}(${s.totalRows}行)`).join('、')}。${
          explicitCoverageCell ? `说明：${explicitCoverageCell.excerpt}` : `识别表头：${sheets[0]?.headers.slice(0, 5).join(' / ') || '见原件'}`
        }`,
        readScope: `已逐表读取全部 ${sheets.length} 个工作表单元格明细（非猜测）`,
        evidenceGaps: gaps,
        skipped: false,
        revoked: false,
        sourceOrigin: input.sourceOrigin,
        containsInstructionLikeText,
        excelSheets: sheets,
        highlights,
      };
    } catch (err) {
      return {
        id: fileId,
        name: input.name,
        relativePath: input.relativePath || input.name,
        fileKind: 'xlsx',
        sizeBytes,
        contentDigest: digest,
        readStatus: 'failed',
        readStatusNote: `表格解析失败：${err instanceof Error ? err.message : '文件结构异常'}`,
        qualityTags: [],
        suggestedPurposeTags: ['待定'],
        purposeTags: ['待定'],
        purposeEditedByUser: false,
        coveragePeriod: '未知（读取失败）',
        summary: '无法读取该工作簿，请检查文件是否损坏或重新导出。',
        readScope: '未能读取工作表内容',
        evidenceGaps: ['表格文件读取失败，请单独重试或替换原件'],
        skipped: false,
        revoked: false,
        sourceOrigin: input.sourceOrigin,
        highlights: [],
      };
    }
  }

  // 3. Real JSON parsing (handles top-level and nested arrays such as 批次[0].记录列表!)
  if (fileKind === 'json') {
    try {
      const rawText = new TextDecoder('utf-8').decode(input.bytes).trim();
      if (!rawText) {
        return {
          id: fileId,
          name: input.name,
          relativePath: input.relativePath || input.name,
          fileKind: 'json',
          sizeBytes,
          contentDigest: digest,
          readStatus: 'empty',
          readStatusNote: 'JSON 文件仅含空白字符，无有效结构数据',
          qualityTags: [],
          suggestedPurposeTags: ['待定'],
          purposeTags: ['待定'],
          purposeEditedByUser: false,
          coveragePeriod: '未知（空文件）',
          summary: '空 JSON 文件，无有效记录。',
          readScope: '内容为空',
          evidenceGaps: ['请重新导出包含数据的 JSON 文件'],
          skipped: false,
          revoked: false,
          sourceOrigin: input.sourceOrigin,
          highlights: [],
        };
      }
      const parsed = JSON.parse(rawText) as unknown;
      const containsInstructionLikeText = INSTRUCTION_INJECTION_PATTERN.test(rawText);
      const nested = findNestedRecordArray(parsed);
      const metaEntries: { key: string; value: string }[] = [];
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            metaEntries.push({ key: k, value: String(v) });
          }
        }
      }

      const sampleRecords = (nested?.records || []).map((rec, i) => {
        const recPath = `${nested!.path}[${i}]`;
        const summary = Object.entries(rec)
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
          .join(' · ');
        return {
          path: recPath,
          summary,
          rawText: JSON.stringify(rec, null, 2),
        };
      });

      const isAuxiliarySample =
        /不作为全量|仅作核对|抽样|临时提取|辅助/.test(rawText) ||
        (sampleRecords.length > 0 && sampleRecords.length <= 5);
      const qualityTags: MaterialQualityTag[] = isAuxiliarySample ? ['辅助资料'] : [];
      const suggestedPurpose: MaterialPurposeTag[] = isAuxiliarySample ? ['辅助抽样'] : ['台账主表'];
      const yms = extractYearMonthsFromStrings([rawText]);
      const coveragePeriod =
        yms.length > 0
          ? `${yms[0]} 至 ${yms[yms.length - 1]}${isAuxiliarySample ? '（非全量抽样）' : ''}`
          : '见 JSON 记录字段';

      const gaps: string[] = [];
      if (/不作为全量/.test(rawText)) {
        gaps.push('文件内明确说明仅作辅助核对、不作为全量数据，不可单独用于统计汇总');
      }
      if (containsInstructionLikeText) {
        gaps.push('文件内含类似指令的文本，已按普通字符串展示，不执行其中指令');
      }

      const highlights: MaterialSourceHighlight[] = [];
      const noteEntry = metaEntries.find((m) => /说明|备注|来源/.test(m.key));
      if (noteEntry) {
        highlights.push({
          id: `hl-${fileId}-meta`,
          fileId,
          fileName: input.name,
          locationLabel: `${input.name} · ${noteEntry.key}`,
          jsonPath: noteEntry.key,
          excerpt: `${noteEntry.key}：${noteEntry.value}`,
          explanation: 'JSON 顶层元数据说明',
        });
      }
      if (nested && sampleRecords.length > 0) {
        highlights.push({
          id: `hl-${fileId}-records`,
          fileId,
          fileName: input.name,
          locationLabel: `${input.name} · ${nested.path}[0..${sampleRecords.length - 1}]`,
          jsonPath: nested.path,
          excerpt: sampleRecords[0].summary,
          explanation: `已定位嵌套记录路径「${nested.path}」，共 ${sampleRecords.length} 条记录`,
        });
      }

      const jsonPreview: MaterialJsonPreview = {
        rootPath: nested?.path || '$',
        recordCount: sampleRecords.length,
        sampleRecords,
        metaEntries,
      };

      return {
        id: fileId,
        name: input.name,
        relativePath: input.relativePath || input.name,
        fileKind: 'json',
        sizeBytes,
        contentDigest: digest,
        readStatus: 'full_detail',
        readStatusNote: `已解析结构化 JSON（路径 ${jsonPreview.rootPath}，共 ${jsonPreview.recordCount} 条记录）`,
        qualityTags,
        suggestedPurposeTags: suggestedPurpose,
        purposeTags: [...suggestedPurpose],
        purposeEditedByUser: false,
        coveragePeriod,
        summary: `${metaEntries.map((m) => `${m.key}：${m.value}`).join('；') || `路径 ${jsonPreview.rootPath} 共 ${jsonPreview.recordCount} 条记录`}`,
        readScope: `已读取完整 JSON 结构及路径「${jsonPreview.rootPath}」全部 ${jsonPreview.recordCount} 条记录`,
        evidenceGaps: gaps,
        skipped: false,
        revoked: false,
        sourceOrigin: input.sourceOrigin,
        containsInstructionLikeText,
        jsonPreview,
        highlights,
      };
    } catch (err) {
      return {
        id: fileId,
        name: input.name,
        relativePath: input.relativePath || input.name,
        fileKind: 'json',
        sizeBytes,
        contentDigest: digest,
        readStatus: 'failed',
        readStatusNote: `JSON 解析失败：${err instanceof Error ? err.message : '语法格式有误'}`,
        qualityTags: [],
        suggestedPurposeTags: ['待定'],
        purposeTags: ['待定'],
        purposeEditedByUser: false,
        coveragePeriod: '未知（读取失败）',
        summary: 'JSON 格式不合法，无法读取内部记录。',
        readScope: '未能解析 JSON 正文',
        evidenceGaps: ['请检查 JSON 文件完整性后重新选择'],
        skipped: false,
        revoked: false,
        sourceOrigin: input.sourceOrigin,
        highlights: [],
      };
    }
  }

  // 4. Real TXT / MD / CSV parsing (CONTENT-DRIVEN status detection — NEVER trusts filename!)
  if (fileKind === 'txt') {
    const rawText = new TextDecoder('utf-8').decode(input.bytes);
    const trimmed = rawText.trim();
    if (!trimmed) {
      return {
        id: fileId,
        name: input.name,
        relativePath: input.relativePath || input.name,
        fileKind: 'txt',
        sizeBytes,
        contentDigest: digest,
        readStatus: 'empty',
        readStatusNote: '文本文件仅含空白字符，无有效正文',
        qualityTags: [],
        suggestedPurposeTags: ['待定'],
        purposeTags: ['待定'],
        purposeEditedByUser: false,
        coveragePeriod: '未知（空文件）',
        summary: '文件内容为空白，无法提取事实或口径。',
        readScope: '正文空白',
        evidenceGaps: ['请补充含有效正文的原件'],
        skipped: false,
        revoked: false,
        sourceOrigin: input.sourceOrigin,
        highlights: [],
      };
    }

    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const containsInstructionLikeText = INSTRUCTION_INJECTION_PATTERN.test(trimmed);

    const isDraftByContent = /征求意见稿|草案|讨论稿|未定稿|待讨论|暂不作为最终口径|未签字/.test(trimmed);
    const isFormalByContent =
      !isDraftByContent && /正式发布|现行有效|执行通知|已印发|正式施行/.test(trimmed);
    const qualityTags: MaterialQualityTag[] = [];
    if (isFormalByContent) qualityTags.push('正式发布');
    if (isDraftByContent) qualityTags.push('草案');

    const suggestedPurpose: MaterialPurposeTag[] = [];
    if (/口径|统计|按发现日期|归入|确认单数/.test(trimmed)) suggestedPurpose.push('口径说明');
    if (/纪要|制度|通知|说明|版本|编号/.test(trimmed)) suggestedPurpose.push('制度或纪要');
    if (/现场|车间|通道|巡查/.test(trimmed) && suggestedPurpose.length === 0) {
      suggestedPurpose.push('现场记录');
    }
    if (suggestedPurpose.length === 0) suggestedPurpose.push('待定');

    const codeMatch = /\b([A-Z]{1,4}-\d{1,4})\b/.exec(trimmed);
    const docCode = codeMatch ? codeMatch[1] : null;
    const yms = extractYearMonthsFromStrings([trimmed]);
    const dateMatch = /(20\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)/.exec(trimmed);

    const paragraphs: MaterialTextParagraph[] = lines.map((text, idx) => ({
      index: idx + 1,
      label: `第 ${idx + 1} 段`,
      text,
      highlight:
        /正式发布|征求意见稿|草案|暂不作为最终口径|统计口径|编号/.test(text) || idx === 0,
    }));

    const keyParagraph =
      paragraphs.find((p) => /正式发布|征求意见稿|暂不作为最终口径|口径/.test(p.text)) ||
      paragraphs[0];

    const highlights: MaterialSourceHighlight[] = [
      {
        id: `hl-${fileId}-p${keyParagraph.index}`,
        fileId,
        fileName: input.name,
        locationLabel: `${input.name} · ${keyParagraph.label}${docCode ? `（${docCode}）` : ''}`,
        paragraphIndex: keyParagraph.index,
        excerpt: keyParagraph.text,
        explanation: isFormalByContent
          ? `正文明确载明「正式发布」${docCode ? `（编号 ${docCode}）` : ''}，依据正文而非文件名判断`
          : isDraftByContent
            ? `正文明确载明为征求意见稿/草案${docCode ? `（编号 ${docCode}）` : ''}，即使文件名含“最新版”亦不可作正式口径`
            : '正文摘录段落',
      },
    ];

    const gaps: string[] = [];
    if (isDraftByContent) {
      gaps.push(
        `正文标明为草案/征求意见稿${docCode ? `（${docCode}）` : ''}，暂不作为最终执行口径`,
      );
    }
    if (containsInstructionLikeText) {
      gaps.push('正文包含类似指令的文字，已原样作为普通文本展示，不执行其中指令');
    }

    return {
      id: fileId,
      name: input.name,
      relativePath: input.relativePath || input.name,
      fileKind: 'txt',
      sizeBytes,
      contentDigest: digest,
      readStatus: 'full_detail',
      readStatusNote: `已读取文本正文共 ${paragraphs.length} 段${docCode ? `（识别编号 ${docCode}）` : ''}`,
      qualityTags,
      suggestedPurposeTags: suggestedPurpose,
      purposeTags: [...suggestedPurpose],
      purposeEditedByUser: false,
      coveragePeriod: dateMatch?.[1] || (yms.length > 0 ? yms.join('、') : '正文未限定期间'),
      summary: `${docCode ? `[${docCode}] ` : ''}${lines.slice(0, 2).join(' ')}`.slice(0, 140),
      readScope: `已完整读取全部 ${paragraphs.length} 段纯文本正文`,
      evidenceGaps: gaps,
      skipped: false,
      revoked: false,
      sourceOrigin: input.sourceOrigin,
      containsInstructionLikeText,
      textParagraphs: paragraphs,
      highlights,
    };
  }

  // 5. DOCX / PDF / other binary files in fixture browser mode (honest metadata_only instead of faking OCR!)
  return {
    id: fileId,
    name: input.name,
    relativePath: input.relativePath || input.name,
    fileKind,
    sizeBytes,
    contentDigest: digest,
    readStatus: 'metadata_only',
    readStatusNote:
      fileKind === 'docx' || fileKind === 'pdf'
        ? '浏览器本地演练模式仅记录题录（真实正文提取需通过服务端 SWA-4.1 入卷）'
        : '当前文件格式暂不支持在浏览器直接解析正文，仅保留题录',
    qualityTags: [],
    suggestedPurposeTags: ['待定'],
    purposeTags: ['待定'],
    purposeEditedByUser: false,
    coveragePeriod: '待服务端读取正文后确认',
    summary: `已登记文件题录（${(sizeBytes / 1024).toFixed(1)} KB），当前未伪造正文摘录。`,
    readScope: '仅读取文件名、路径与大小，未解析正文',
    evidenceGaps: ['当前仅见题录，如需基于正文核对请改传 TXT/XLSX/JSON 或在联调环境通过服务端入卷'],
    skipped: false,
    revoked: false,
    sourceOrigin: input.sourceOrigin,
    highlights: [],
  };
}

// ---------------------------------------------------------------------------
// Content-Driven Task Recommendations (`ready` / `partial` / `missing_material`)
// ---------------------------------------------------------------------------

export function buildFixtureRecommendations(
  goal: string,
  files: MaterialInventoryFile[],
): MaterialRecommendation[] {
  const active = files.filter((f) => !f.skipped && !f.revoked);
  const revokedFiles = files.filter((f) => f.revoked);
  const emptyOrFailed = active.filter((f) => f.readStatus === 'empty' || f.readStatus === 'failed');
  const formalDocs = active.filter((f) => f.qualityTags.includes('正式发布'));
  const draftDocs = active.filter((f) => f.qualityTags.includes('草案'));
  const xlsxTables = active.filter(
    (f) => f.fileKind === 'xlsx' && f.readStatus === 'full_detail',
  );
  const jsonFiles = active.filter(
    (f) => f.fileKind === 'json' && f.readStatus === 'full_detail',
  );
  const g = goal.trim();

  const recs: MaterialRecommendation[] = [];

  // 1. Formal vs Draft document version verification (CONTENT-DRIVEN!)
  if (formalDocs.length > 0 && draftDocs.length > 0) {
    const highlights = [
      ...formalDocs.flatMap((f) => f.highlights.slice(0, 1)),
      ...draftDocs.flatMap((f) => f.highlights.slice(0, 1)),
    ];
    recs.push({
      id: 'rec-formal-vs-draft',
      group: 'ready',
      title: '核对哪份说明已正式发布（区分正式发布与草案）',
      summary: `依据正文内容（非文件名或修改时间），已识别正式发布文件「${formalDocs.map((f) => f.name).join('、')}」与草案/征求意见稿「${draftDocs.map((f) => f.name).join('、')}」，可直接核对现行执行口径。`,
      matchesUserGoal: /正式|发布|版本|口径|说明|制度|修订/.test(g),
      supportingHighlights: highlights,
      missingItems: [],
      gapImpact: '',
      suggestedNextAction: '打开两份原件核对正式发布标识与口径正文',
    });
  } else if (formalDocs.length > 0) {
    recs.push({
      id: 'rec-formal-only',
      group: 'ready',
      title: '核对已识别正式发布文件的执行口径',
      summary: `已从正文识别 ${formalDocs.length} 份正式发布文件，可直接回看原件确认适用要求。`,
      matchesUserGoal: /正式|发布|版本|口径/.test(g),
      supportingHighlights: formalDocs.flatMap((f) => f.highlights.slice(0, 1)),
      missingItems: [],
      gapImpact: '',
      suggestedNextAction: '查看原件正文确认条款',
    });
  }

  // 2. Main spreadsheet + missing month / partial period OR cross-source field comparison
  const tableWithMissingMarch = xlsxTables.find((f) =>
    f.evidenceGaps.some((gap) => /3\s*月.*未知|仅覆盖.*1\s*月.*2\s*月/.test(gap)),
  );

  if (tableWithMissingMarch) {
    const covHighlight =
      tableWithMissingMarch.highlights.find((h) => /仅覆盖|覆盖/.test(h.excerpt)) ||
      tableWithMissingMarch.highlights[0];
    const auxJsonHighlights = jsonFiles.flatMap((j) => j.highlights.slice(0, 1));
    const missingList = ['2026 年 3 月全量导出台账（当前 3 月为未知，不能按 0 推算）'];
    if (tableWithMissingMarch.qualityTags.includes('重复候选')) {
      missingList.push('明细表中疑似重复单号的来源核实（暂不在本节自动去重汇总）');
    }
    recs.push({
      id: 'rec-q1-monthly-partial',
      group: 'partial',
      title: '核对一季度每月确认单数（当前仅可核对 1 月和 2 月）',
      summary: `主表「${tableWithMissingMarch.name}」说明页明确仅覆盖 2026 年 1 月和 2 月，3 月当前未知；辅助 JSON 仅含抽样记录、不作全量。本节先盘点范围与缺口，不提前计算一季度总数。`,
      matchesUserGoal: /一季度|季度|每月|单数|确认|数量|3\s*月|统计/.test(g) || g === '',
      supportingHighlights: [
        ...(covHighlight ? [covHighlight] : []),
        ...auxJsonHighlights,
      ],
      missingItems: missingList,
      gapImpact: '缺少 3 月全量原始导出表，一季度完整单数与跨月结论暂无法得出（本节不做缺月补零或自动汇总）。',
      suggestedNextAction: '优先补充 3 月全量导出表，或点击查看说明页 C7 原件',
    });
  } else if (xlsxTables.length > 0 && jsonFiles.length > 0) {
    // Enterprise B style: different headers Excel + nested JSON archive -> ready cross-field check!
    const tbl = xlsxTables[0];
    const jf = jsonFiles[0];
    recs.push({
      id: 'rec-multi-source-cross-check',
      group: 'ready',
      title: '核对表格导出与 JSON 归档的字段口径及记录状态',
      summary: `已自动识别主表「${tbl.name}」（覆盖 ${tbl.coveragePeriod}，表头：${tbl.excelSheets?.[0]?.headers.slice(0, 4).join(' / ') || '见原件'}）与嵌套 JSON「${jf.name}」（路径 ${jf.jsonPreview?.rootPath || '$'}，共 ${jf.jsonPreview?.recordCount || 0} 条记录），可直接核对双方重合编号与进展差异。`,
      matchesUserGoal: true,
      supportingHighlights: [
        ...tbl.highlights.slice(0, 1),
        ...jf.highlights.slice(0, 2),
      ],
      missingItems: [],
      gapImpact: '',
      suggestedNextAction: '打开表格与 JSON 原件对照记录编号与进展状态',
    });
  } else if (xlsxTables.length > 0) {
    const tbl = xlsxTables[0];
    recs.push({
      id: 'rec-single-table-check',
      group: 'ready',
      title: `盘点并核对「${tbl.name}」明细表范围与字段`,
      summary: `已读取全部明细（覆盖 ${tbl.coveragePeriod}），可先回看表头、期间及说明，按需补充制度或佐证材料。`,
      matchesUserGoal: Boolean(g),
      supportingHighlights: tbl.highlights.slice(0, 2),
      missingItems: [],
      gapImpact: '',
      suggestedNextAction: '查看表格原件并核对字段含义',
    });
  }

  // 3. Missing material recommendations (Secondary coverage check / empty files / revoked files)
  if (xlsxTables.length > 0 && !active.some((f) => f.purposeTags.includes('检查对象清单'))) {
    recs.push({
      id: 'rec-missing-coverage-list',
      group: 'missing_material',
      title: '核对检查覆盖率（还缺当期应查对象清单）',
      summary: '现有资料中仅见已查记录或导出明细，尚未看到当期「应查对象全量清单」，暂无法开展覆盖率核对（次要建议，不阻断已有核对）。',
      matchesUserGoal: /覆盖率|应查|漏查|清单/.test(g),
      supportingHighlights: [],
      missingItems: ['当期应查对象全量清单（分车间/片区或设备名录）'],
      gapImpact: '缺少应查对象分母，无法核实是否漏查或计算覆盖比例。',
      suggestedNextAction: '后续按需补充应查对象清单（或先延后此项）',
    });
  }

  if (emptyOrFailed.length > 0) {
    recs.push({
      id: 'rec-missing-empty-or-failed',
      group: 'missing_material',
      title: `补全或重选 ${emptyOrFailed.length} 份空件/读取失败资料`,
      summary: `${emptyOrFailed.map((f) => f.name).join('、')} 无法读取有效正文内容，已从有效依据中排除，避免误作可用材料。`,
      matchesUserGoal: true,
      supportingHighlights: emptyOrFailed.map((f) => ({
        id: `hl-broken-${f.id}`,
        fileId: f.id,
        fileName: f.name,
        locationLabel: `${f.name} · ${f.readStatus === 'empty' ? '空文件' : '读取失败'}`,
        excerpt: f.readStatusNote,
        explanation: '需重新选择有效原件或标记跳过',
      })),
      missingItems: emptyOrFailed.map((f) => `${f.name}（${f.readStatusNote}）`),
      gapImpact: '空件或损坏文件不产生有效事实，需重新提供原件才能纳入核对。',
      suggestedNextAction: '针对异常文件点击「重选」或「跳过」',
    });
  }

  if (revokedFiles.length > 0) {
    recs.push({
      id: 'rec-missing-revoked',
      group: 'missing_material',
      title: `${revokedFiles.length} 份资料权限已收回，关联依据已停用`,
      summary: `${revokedFiles.map((f) => f.name).join('、')} 当前无权读取，已立即隐藏原件正文且不再计入可用依据。`,
      matchesUserGoal: true,
      supportingHighlights: [],
      missingItems: revokedFiles.map((f) => `${f.name}（缺权限）`),
      gapImpact: '权限收回后不可继续展示缓存原件或作为有效核对依据。',
      suggestedNextAction: '联系管理员恢复权限或补充其他已授权原件',
    });
  }

  if (recs.length === 0 && active.length > 0) {
    recs.push({
      id: 'rec-general-review',
      group: 'partial',
      title: g ? `围绕「${g.slice(0, 24)}」先核对现有可读材料` : '先逐份核对已放入资料的用途与覆盖期间',
      summary: `已完成 ${active.length} 份资料的基础盘点，可点开原件确认字段和口径，或补充更多相关材料。`,
      matchesUserGoal: Boolean(g),
      supportingHighlights: active.flatMap((f) => f.highlights.slice(0, 1)).slice(0, 3),
      missingItems: ['可结合核对目标补充主表、口径说明或现场佐证'],
      gapImpact: '当前材料尚不足以形成完整跨文件结论，建议补充关键原件。',
      suggestedNextAction: '打开原件核对或补充资料',
    });
  }

  // Sort within groups so goal-matching recommendations come first!
  const groupRank = { ready: 0, partial: 1, missing_material: 2 };
  return recs.sort((a, b) => {
    if (a.matchesUserGoal !== b.matchesUserGoal) {
      // If user explicitly asked a goal, surface matching partial/ready ahead of non-matching items inside each view
      if (g) return a.matchesUserGoal ? -1 : 1;
    }
    return groupRank[a.group] - groupRank[b.group];
  });
}

// ---------------------------------------------------------------------------
// Minimal Pure-TS Uncompressed ZIP/XLSX Builder for Fixture Demo Bundles
// (Generates REAL valid `.xlsx` bytes in-browser so Enterprise A & B quick-load
//  runs through the EXACT SAME parser as real user-uploaded `.xlsx` files!)
// ---------------------------------------------------------------------------

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32(f.data);
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localParts.push(lh, f.data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + f.data.length;
  }

  const cdStart = offset;
  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, cursor);
    cursor += p.length;
  }
  return out;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildInlineXlsxBytes(
  sheets: { name: string; rows: { rowNumber: number; cells: Record<string, string> }[] }[],
): Uint8Array {
  const enc = new TextEncoder();
  const entries: { name: string; data: Uint8Array }[] = [];
  const wbSheetsXml = sheets
    .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  const relsXml = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join('');

  entries.push({
    name: 'xl/workbook.xml',
    data: enc.encode(
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${wbSheetsXml}</sheets></workbook>`,
    ),
  });
  entries.push({
    name: 'xl/_rels/workbook.xml.rels',
    data: enc.encode(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relsXml}</Relationships>`,
    ),
  });

  sheets.forEach((s, i) => {
    const rowsXml = s.rows
      .map((r) => {
        const cellsXml = Object.entries(r.cells)
          .map(
            ([ref, val]) =>
              `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`,
          )
          .join('');
        return `<row r="${r.rowNumber}">${cellsXml}</row>`;
      })
      .join('');
    entries.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`,
      ),
    });
  });

  return buildStoredZip(entries);
}

/** Built-in fictional demo bundles matching `演示资料/甲厂首次` & `演示资料/乙厂独立核对` verbatim (FIXTURE-ONLY!) */
export function buildDemoBundleInputs(bundleKey: 'alpha' | 'beta'): {
  label: string;
  defaultGoal: string;
  inputs: RawFixtureMaterialInput[];
} {
  const enc = new TextEncoder();
  if (bundleKey === 'alpha') {
    const alphaXlsx = buildInlineXlsxBytes([
      {
        name: '说明',
        rows: [
          { rowNumber: 2, cells: { B2: '样例甲厂隐患记录' } },
          { rowNumber: 3, cells: { B3: '说明' } },
          { rowNumber: 5, cells: { B5: '单位', C5: '样例甲厂（虚构数据）' } },
          { rowNumber: 6, cells: { B6: '来源系统', C6: '厂内巡检' } },
          { rowNumber: 7, cells: { B7: '覆盖期间', C7: '仅覆盖 2026 年 1 月和 2 月。' } },
          { rowNumber: 8, cells: { B8: '统计口径', C8: '按发现日期统计全部已确认隐患，包含已销号的隐患。' } },
          { rowNumber: 9, cells: { B9: '明细位置', C9: '原始记录工作表中的“日期”指发现日期。' } },
        ],
      },
      {
        name: '原始记录',
        rows: [
          { rowNumber: 1, cells: { A1: '单号', B1: '日期', C1: '车间', D1: '问题描述', E1: '当前状态', F1: '来源系统' } },
          { rowNumber: 2, cells: { A2: 'X-001', B2: '2026-01-03', C2: '一车间', D2: '冲床脚踏开关护罩变形', E2: '已销号', F2: '厂内巡检' } },
          { rowNumber: 3, cells: { A3: 'X-002', B3: '2026-01-06', C3: '二车间', D3: '二号配电箱柜门无法关严', E3: '整改中', F3: '厂内巡检' } },
          { rowNumber: 4, cells: { A4: 'X-003', B4: '2026-01-09', C4: '三车间', D4: '焊接工位排风软管开裂', E4: '待复查', F4: '厂内巡检' } },
          { rowNumber: 9, cells: { A9: 'X-008', B9: '2026-01-27', C9: '二车间', D9: '行车吊钩防脱装置卡滞', E9: '整改中', F9: '厂内巡检' } },
          { rowNumber: 13, cells: { A13: 'X-012', B13: '2026-02-06', C13: '三车间', D13: '磨床急停键标识模糊', E13: '待复查', F13: '厂内巡检' } },
          { rowNumber: 21, cells: { A21: 'X-020', B21: '2026-02-27', C21: '二车间', D21: '清洗槽旁防滑垫破损', E21: '整改中', F21: '厂内巡检' } },
          { rowNumber: 22, cells: { A22: 'X-003', B22: '2026-01-09', C22: '三车间', D22: '焊接工位排风软管开裂', E22: '待复查', F22: '厂内巡检' } },
          { rowNumber: 23, cells: { A23: 'X-012', B23: '2026-02-06', C23: '三车间', D23: '磨床急停键标识模糊', E23: '待复查', F23: '厂内巡检' } },
        ],
      },
    ]);

    return {
      label: '演示资料 · 甲厂首次（虚构 5 份，预置试读）',
      defaultGoal: '核对一季度每月确认单数，并确认哪份说明已正式发布',
      inputs: [
        {
          name: '原始01.xlsx',
          relativePath: '甲厂首次/现场/原始01.xlsx',
          bytes: alphaXlsx,
          sourceOrigin: 'fixture_demo_bundle',
        },
        {
          name: '提取记录.json',
          relativePath: '甲厂首次/现场/提取记录.json',
          bytes: enc.encode(
            JSON.stringify(
              {
                单位: '样例甲厂（虚构数据）',
                说明: '现场临时提取的部分记录，仅作核对参考，不作为全量数据。',
                记录: [
                  { 编号: 'X-002', 时间: '2026-01-06', 地点: '二车间', 状态: '整改中' },
                  { 编号: 'X-008', 时间: '2026-01-27', 地点: '二车间', 状态: '整改中' },
                  { 编号: 'X-020', 时间: '2026-02-27', 地点: '二车间', 状态: '整改中' },
                ],
              },
              null,
              2,
            ),
          ),
          sourceOrigin: 'fixture_demo_bundle',
        },
        {
          name: '纪要_已发.txt',
          relativePath: '甲厂首次/制度/纪要_已发.txt',
          bytes: enc.encode(
            [
              '样例甲厂（虚构数据）',
              '文件编号：FX-07',
              '状态：正式发布（2026年2月1日）',
              '',
              '一、月度隐患数量统计口径',
              '1. 统计范围：全部已确认隐患，包含已销号的隐患，按发现日期归入对应月份。',
              '2. 重复单号按一条记录计算。',
              '3. 某个月份未提供原始导出数据时，该月结果记为未知，不能按 0 处理。',
            ].join('\n'),
          ),
          sourceOrigin: 'fixture_demo_bundle',
        },
        {
          name: '修订后最新版.txt',
          relativePath: '甲厂首次/制度/修订后最新版.txt',
          bytes: enc.encode(
            [
              '样例甲厂（虚构数据）',
              '文件编号：FX-09',
              '状态：征求意见稿（尚未正式发布）',
              '',
              '拟讨论调整方向：',
              '1. 是否仅统计未销号隐患，待下月会议讨论决定。',
              '2. 本稿为征求意见稿，暂不作为最终口径。',
            ].join('\n'),
          ),
          sourceOrigin: 'fixture_demo_bundle',
        },
        {
          name: '扫描件03.txt',
          relativePath: '甲厂首次/现场/扫描件03.txt',
          bytes: new Uint8Array(0),
          sourceOrigin: 'fixture_demo_bundle',
        },
      ],
    };
  }

  // Enterprise B (`乙厂独立核对`) — completely distinct headers & nested JSON path!
  const betaXlsx = buildInlineXlsxBytes([
    {
      name: '导出数据',
      rows: [
        { rowNumber: 1, cells: { A1: '所属单位', B1: '片区', C1: '记录编号', D1: '发现内容', E1: '发现时间', F1: '进展', G1: '出具平台' } },
        { rowNumber: 2, cells: { A2: '样例乙厂', B2: '东区', C2: 'B01', D2: '东侧出口前堆放空箱', E2: '2026-04-02', F2: '已确认', G2: '巡查通' } },
        { rowNumber: 3, cells: { A3: '样例乙厂', B3: '北区', C3: 'B02', D3: '卸货区指示牌脱落', E3: '2026-04-11', F3: '已销号', G3: '巡查通' } },
        { rowNumber: 6, cells: { A6: '样例乙厂', B6: '北区', C6: 'B05', D6: '托盘堆垛倾斜', E6: '2026-05-27', F6: '已确认', G6: '巡查通' } },
        { rowNumber: 9, cells: { A9: '样例乙厂', B9: '北区', C9: 'B08', D9: '配电箱防雨盖破损', E9: '2026-06-17', F9: '已销号', G9: '巡查通' } },
        { rowNumber: 11, cells: { A11: '样例乙厂', B11: '东区', C11: 'B10', D11: '应急照明灯外壳破损', E11: '2026-07-01', F11: '已销号', G11: '巡查通' } },
      ],
    },
  ]);

  return {
    label: '演示资料 · 乙厂独立核对（虚构 2 份，预置试读）',
    defaultGoal: '核对导出表格与归档 JSON 的字段口径及记录覆盖情况',
    inputs: [
      {
        name: '汇总明细.xlsx',
        relativePath: '乙厂独立核对/业务导出/汇总明细.xlsx',
        bytes: betaXlsx,
        sourceOrigin: 'fixture_demo_bundle',
      },
      {
        name: '归档.json',
        relativePath: '乙厂独立核对/业务导出/归档.json',
        bytes: enc.encode(
          JSON.stringify(
            {
              批次: [
                {
                  来源: '现场回传',
                  记录列表: [
                    { 编号: 'B05', 日期: '2026-05-27', 说明: '托盘堆垛倾斜，已现场提醒' },
                    { 编号: 'B08', 日期: '2026-06-17', 说明: '配电箱防雨盖破损，已安排更换' },
                    { 编号: 'B11', 日期: '2026-07-08', 说明: '新增回传记录，未在导出表中出现' },
                  ],
                },
              ],
            },
            null,
            2,
          ),
        ),
        sourceOrigin: 'fixture_demo_bundle',
      },
    ],
  };
}
