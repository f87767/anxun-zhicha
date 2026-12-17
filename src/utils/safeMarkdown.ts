/**
 * Zero-dependency, XSS-safe Markdown AST parser built specifically for Chinese regulatory
 * & safety-inspection prose (安巡智查).
 *
 * Design guarantees:
 * 1. Full Chinese full-width punctuation flanking compatibility (`**表 A.1～A.8**`, `**《安全生产法》**`, `**（一）**`).
 * 2. Preserves exact original ordered list numbers & skips (`1., 3., 5.` stay `1., 3., 5.`).
 * 3. Protects regulatory numbering & technical quantities (`5.1`, `5.1.2`, `（一）`, `第十条`, `表 A.1`, `A.1～A.8`, `-15℃`, `110%`).
 * 4. Supports lists without preceding blank lines, nested lists, headings, soft breaks, blockquotes, GFM tables, inline code, and fenced code blocks (including unclosed streaming fragments).
 * 5. Never deletes unclosed markers with blind regex — ambiguous or unclosed markers remain literal text.
 * 6. Zero raw HTML execution, zero external `<img>` auto-loading, dangerous URL schemes (`javascript:`, `data:`, `vbscript:`) neutralized to plain text.
 * 7. Only `[E\d+]` codes present in `verifiedRefCodes` become clickable citation tokens; model-fabricated `[E99]` remains plain text.
 */

export type SafeMdInline =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: SafeMdInline[] }
  | { type: 'em'; children: SafeMdInline[] }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string }
  | { type: 'citation'; refCode: string };

export interface SafeMdListItem {
  marker: string;
  lines: SafeMdInline[][];
  children: SafeMdBlock[];
}

export type SafeMdBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: SafeMdInline[] }
  | { type: 'paragraph'; lines: SafeMdInline[][] }
  | { type: 'list'; ordered: boolean; items: SafeMdListItem[] }
  | { type: 'blockquote'; blocks: SafeMdBlock[] }
  | { type: 'codeblock'; lang: string; code: string; unclosed?: boolean }
  | {
      type: 'table';
      headers: SafeMdInline[][];
      alignments: ('left' | 'center' | 'right')[];
      rows: SafeMdInline[][][];
    }
  | { type: 'hr' };

export interface ParseMarkdownOptions {
  /** Exact verified `[E1]` ref codes belonging to THIS turn (from `msg.refs` ∩ `task.refs`). */
  verifiedRefCodes?: ReadonlySet<string>;
}

const HEADING_RE = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const HR_RE = /^[ \t]{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const FENCE_OPEN_RE = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*)[ \t]*$/;
const BLOCKQUOTE_RE = /^[ \t]{0,3}>[ \t]?(.*)$/;
// Ordered list: 1-3 digits + `.` + whitespace (NEVER matches `5.1` or `5.1.2` because of `\s+` after single `.`!)
const ORDERED_LIST_RE = /^([ \t]*)(\d{1,3}\.)[ \t]+(.*)$/;
// Unordered list: `-`, `*`, `+`, or Chinese bullet `•` + whitespace
const UNORDERED_LIST_RE = /^([ \t]*)([-*+•])[ \t]+(.*)$/;
const TABLE_SEP_CELL_RE = /^:?-{2,}:?$/;

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https?:\/\/[^\s<>"]+$/i.test(trimmed);
}

function getIndentWidth(ws: string): number {
  let width = 0;
  for (let i = 0; i < ws.length; i += 1) {
    width += ws[i] === '\t' ? 2 : 1;
  }
  return width;
}

function matchListLine(line: string): {
  indent: number;
  ordered: boolean;
  marker: string;
  content: string;
} | null {
  const ul = UNORDERED_LIST_RE.exec(line);
  if (ul) {
    return {
      indent: getIndentWidth(ul[1]),
      ordered: false,
      marker: ul[2],
      content: ul[3],
    };
  }
  const ol = ORDERED_LIST_RE.exec(line);
  if (ol) {
    return {
      indent: getIndentWidth(ol[1]),
      ordered: true,
      marker: ol[2],
      content: ol[3],
    };
  }
  return null;
}

function splitTableCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      cur += '|';
      i += 1;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableAlignments(sepLine: string, expectedCols: number): ('left' | 'center' | 'right')[] | null {
  if (!sepLine.includes('|') || !sepLine.includes('-')) return null;
  const cells = splitTableCells(sepLine);
  if (cells.length < 2 || cells.length !== expectedCols) return null;
  const aligns: ('left' | 'center' | 'right')[] = [];
  for (const c of cells) {
    const s = c.trim();
    if (!TABLE_SEP_CELL_RE.test(s)) return null;
    const left = s.startsWith(':');
    const right = s.endsWith(':');
    if (left && right) aligns.push('center');
    else if (right) aligns.push('right');
    else aligns.push('left');
  }
  return aligns;
}

function isTableStart(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const headerLine = lines[idx];
  const sepLine = lines[idx + 1];
  if (!headerLine.includes('|') || !sepLine.includes('|')) return false;
  const headerCells = splitTableCells(headerLine);
  if (headerCells.length < 2) return false;
  return parseTableAlignments(sepLine, headerCells.length) !== null;
}

function isBlockBoundary(lines: string[], idx: number): boolean {
  const line = lines[idx];
  if (line.trim() === '') return true;
  if (FENCE_OPEN_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (BLOCKQUOTE_RE.test(line)) return true;
  if (matchListLine(line) !== null) return true;
  if (isTableStart(lines, idx)) return true;
  return false;
}

/**
 * Parse inline tokens safely.
 * - Handles Chinese full-width punctuation inside/outside `**...**` and `*...*`.
 * - Leaves unclosed markers literally intact (never strips or swallows trailing prose).
 * - Neutralizes markdown images `![alt](url)` and dangerous link schemes (`javascript:`, `data:`).
 * - Promotes `[E1]` to a clickable citation ONLY when present in `verifiedRefCodes`.
 */
export function parseSafeInline(
  text: string,
  options: ParseMarkdownOptions = {},
  depth = 0,
): SafeMdInline[] {
  if (!text) return [];
  if (depth > 4) return [{ type: 'text', value: text }];

  const verified = options.verifiedRefCodes;
  const out: SafeMdInline[] = [];
  let buf = '';
  let i = 0;

  const flushBuf = () => {
    if (buf) {
      out.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // 1. Backslash escape of ASCII punctuation (`\*`, `\#`, `\[`, `\\`, etc.)
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!~|]/.test(text[i + 1])) {
      buf += text[i + 1];
      i += 2;
      continue;
    }

    // 2. Inline code (`...`)
    if (ch === '`') {
      let tickLen = 1;
      while (i + tickLen < text.length && text[i + tickLen] === '`') tickLen += 1;
      const delim = '`'.repeat(tickLen);
      const closeIdx = text.indexOf(delim, i + tickLen);
      if (closeIdx !== -1) {
        const inner = text.slice(i + tickLen, closeIdx);
        if (inner.length > 0) {
          flushBuf();
          out.push({ type: 'code', value: inner });
          i = closeIdx + tickLen;
          continue;
        }
      }
      // Unclosed backtick(s): keep verbatim
      buf += delim;
      i += tickLen;
      continue;
    }

    // 3. Markdown image `![alt](url)` -> NEVER load external image! Neutralize cleanly.
    if (ch === '!' && text[i + 1] === '[') {
      const closeBracket = text.indexOf(']', i + 2);
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const closeParen = text.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          const alt = text.slice(i + 2, closeBracket).trim();
          buf += alt ? `[未加载外链图片：${alt}]` : '[未加载外链图片]';
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 4. Verified turn citation `[E1]` OR Markdown link `[label](url)`
    if (ch === '[') {
      // 4a. Check `[E\d+]`
      const citeMatch = /^\[(E\d+)\]/.exec(text.slice(i));
      if (citeMatch) {
        const code = citeMatch[1];
        if (verified && verified.has(code)) {
          flushBuf();
          out.push({ type: 'citation', refCode: code });
          i += citeMatch[0].length;
          continue;
        }
        // Unverified / fabricated `[E99]` stays plain text!
        buf += citeMatch[0];
        i += citeMatch[0].length;
        continue;
      }

      // 4b. Check `[label](url)`
      const closeBracket = text.indexOf(']', i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const closeParen = text.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          const label = text.slice(i + 1, closeBracket);
          const rawHref = text.slice(closeBracket + 2, closeParen).trim();
          if (label.length > 0) {
            if (isSafeHttpUrl(rawHref)) {
              flushBuf();
              out.push({ type: 'link', label, href: rawHref });
            } else {
              // Dangerous scheme (`javascript:`, `data:`, etc.) or relative pseudo-link: neutralize to plain text!
              buf += label;
            }
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // 5. Bare safe HTTP(S) URL (`https://...` or `http://...`)
    if (
      (ch === 'h' || ch === 'H') &&
      (text.slice(i, i + 8).toLowerCase() === 'https://' ||
        text.slice(i, i + 7).toLowerCase() === 'http://')
    ) {
      const urlMatch = /^https?:\/\/[^\s<>()[\]'"，。；：！？、）】》」]+/i.exec(text.slice(i));
      if (urlMatch && isSafeHttpUrl(urlMatch[0])) {
        flushBuf();
        out.push({ type: 'link', label: urlMatch[0], href: urlMatch[0] });
        i += urlMatch[0].length;
        continue;
      }
    }

    // 6. Strong emphasis `**...**` (Chinese full-width punctuation friendly!)
    if (ch === '*' && text[i + 1] === '*') {
      // Do not treat `***` horizontal/triple ambiguity carelessly; find nearest closing `**`
      const closeIdx = findClosingDoubleStar(text, i + 2);
      if (closeIdx !== -1) {
        const inner = text.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushBuf();
          out.push({
            type: 'strong',
            children: parseSafeInline(inner, options, depth + 1),
          });
          i = closeIdx + 2;
          continue;
        }
      }
      // Unclosed `**`: keep literally!
      buf += '**';
      i += 2;
      continue;
    }

    // 7. Single-asterisk emphasis `*...*` (skip multiplication like `2 * 3` where space follows `*`)
    if (ch === '*' && text[i + 1] !== '*' && text[i + 1] !== undefined && !/\s/.test(text[i + 1])) {
      const closeIdx = findClosingSingleStar(text, i + 1);
      if (closeIdx !== -1) {
        const inner = text.slice(i + 1, closeIdx);
        if (inner.trim().length > 0 && !/\s$/.test(inner)) {
          flushBuf();
          out.push({
            type: 'em',
            children: parseSafeInline(inner, options, depth + 1),
          });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    buf += ch;
    i += 1;
  }

  flushBuf();
  return out;
}

function findClosingDoubleStar(text: string, start: number): number {
  let i = start;
  let inCode = false;
  while (i < text.length - 1) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      inCode = !inCode;
      i += 1;
      continue;
    }
    if (!inCode && text[i] === '*' && text[i + 1] === '*') {
      // Avoid empty `****`
      if (i > start) return i;
    }
    i += 1;
  }
  return -1;
}

function findClosingSingleStar(text: string, start: number): number {
  let i = start;
  let inCode = false;
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      inCode = !inCode;
      i += 1;
      continue;
    }
    if (!inCode && text[i] === '*') {
      // Skip `**` inside `*...*`
      if (text[i + 1] === '*') {
        i += 2;
        continue;
      }
      if (i > start) return i;
    }
    i += 1;
  }
  return -1;
}

function parseListBlock(
  lines: string[],
  startIdx: number,
  options: ParseMarkdownOptions,
): { block: SafeMdBlock; nextIdx: number } {
  const first = matchListLine(lines[startIdx])!;
  const baseIndent = first.indent;
  const ordered = first.ordered;
  const items: SafeMdListItem[] = [];

  let i = startIdx;
  while (i < lines.length) {
    const m = matchListLine(lines[i]);
    if (!m || m.indent !== baseIndent || m.ordered !== ordered) {
      break;
    }

    const itemLines: SafeMdInline[][] = [parseSafeInline(m.content, options)];
    const childRawLines: string[] = [];
    i += 1;

    // Collect nested list lines or indented continuation lines for this item
    while (i < lines.length) {
      const nextLine = lines[i];
      if (nextLine.trim() === '') {
        // Peek ahead: if next non-empty line is more indented, keep inside item; otherwise end list item
        let peek = i + 1;
        while (peek < lines.length && lines[peek].trim() === '') peek += 1;
        if (peek < lines.length) {
          const nextNonEmpty = lines[peek];
          const nextList = matchListLine(nextNonEmpty);
          if (nextList && nextList.indent > baseIndent) {
            childRawLines.push('');
            i += 1;
            continue;
          }
          if (nextList && nextList.indent === baseIndent && nextList.ordered === ordered) {
            // Loose list: allow blank line between same-level items
            i = peek;
            break;
          }
        }
        break;
      }

      const nextList = matchListLine(nextLine);
      if (nextList) {
        if (nextList.indent > baseIndent) {
          // Nested child list line
          childRawLines.push(nextLine);
          i += 1;
          continue;
        }
        // Same-level or parent-level list item -> finish current item
        break;
      }

      // Check if it's a hard block boundary at root level
      if (
        HEADING_RE.test(nextLine) ||
        HR_RE.test(nextLine) ||
        FENCE_OPEN_RE.test(nextLine) ||
        BLOCKQUOTE_RE.test(nextLine) ||
        isTableStart(lines, i)
      ) {
        break;
      }

      // Indented continuation paragraph or wrapped line inside the list item
      const leadingWs = /^([ \t]*)/.exec(nextLine)?.[1] ?? '';
      const lineIndent = getIndentWidth(leadingWs);
      if (lineIndent > baseIndent) {
        if (childRawLines.length > 0) {
          childRawLines.push(nextLine);
        } else {
          itemLines.push(parseSafeInline(nextLine.trim(), options));
        }
        i += 1;
        continue;
      }

      // Non-indented regular text line -> ends list so following paragraph renders cleanly!
      break;
    }

    const children =
      childRawLines.length > 0
        ? parseBlocks(dedentLines(childRawLines), options)
        : [];

    items.push({
      marker: m.marker,
      lines: itemLines,
      children,
    });
  }

  return {
    block: { type: 'list', ordered, items },
    nextIdx: i,
  };
}

function dedentLines(rawLines: string[]): string[] {
  let minIndent = Infinity;
  for (const line of rawLines) {
    if (!line.trim()) continue;
    const ws = /^([ \t]*)/.exec(line)?.[1] ?? '';
    minIndent = Math.min(minIndent, getIndentWidth(ws));
  }
  if (!Number.isFinite(minIndent) || minIndent <= 0) return rawLines;
  return rawLines.map((line) => {
    if (!line.trim()) return '';
    let removed = 0;
    let idx = 0;
    while (idx < line.length && removed < minIndent) {
      if (line[idx] === '\t') {
        removed += 2;
        idx += 1;
      } else if (line[idx] === ' ') {
        removed += 1;
        idx += 1;
      } else {
        break;
      }
    }
    return line.slice(idx);
  });
}

function parseBlocks(lines: string[], options: ParseMarkdownOptions): SafeMdBlock[] {
  const blocks: SafeMdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // 1. Fenced code block (tolerates unclosed fence for streaming/interrupted responses)
    const fenceOpen = FENCE_OPEN_RE.exec(line);
    if (fenceOpen) {
      const fenceChar = fenceOpen[1][0];
      const fenceLen = fenceOpen[1].length;
      const lang = fenceOpen[2] || '';
      const codeLines: string[] = [];
      let closed = false;
      i += 1;
      while (i < lines.length) {
        const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
        if (closeRe.test(lines[i])) {
          closed = true;
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({
        type: 'codeblock',
        lang,
        code: codeLines.join('\n'),
        unclosed: !closed,
      });
      continue;
    }

    // 2. Heading (`#`..`######` followed by space)
    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = heading[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      blocks.push({
        type: 'heading',
        level,
        inlines: parseSafeInline(heading[2], options),
      });
      i += 1;
      continue;
    }

    // 3. Horizontal rule
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // 4. Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const bm = BLOCKQUOTE_RE.exec(lines[i]);
        if (!bm) break;
        quoteLines.push(bm[1]);
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseBlocks(quoteLines, options),
      });
      continue;
    }

    // 5. GFM Pipe Table
    if (isTableStart(lines, i)) {
      const headerCells = splitTableCells(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1], headerCells.length)!;
      const headers = headerCells.map((c) => parseSafeInline(c, options));
      const rows: SafeMdInline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        const rawCells = splitTableCells(lines[i]);
        // Normalize column count cleanly
        const normalized: SafeMdInline[][] = [];
        for (let col = 0; col < headerCells.length; col += 1) {
          normalized.push(parseSafeInline(rawCells[col] ?? '', options));
        }
        rows.push(normalized);
        i += 1;
      }
      blocks.push({ type: 'table', headers, alignments, rows });
      continue;
    }

    // 6. Ordered or Unordered List
    if (matchListLine(line) !== null) {
      const { block, nextIdx } = parseListBlock(lines, i, options);
      blocks.push(block);
      i = nextIdx;
      continue;
    }

    // 7. Paragraph (stops immediately before lists, headings, tables, fences, blockquotes, or blank lines)
    const paraLines: SafeMdInline[][] = [];
    while (i < lines.length) {
      if (paraLines.length > 0 && isBlockBoundary(lines, i)) {
        break;
      }
      paraLines.push(parseSafeInline(lines[i], options));
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  return blocks;
}

/**
 * Main entry point: safely parses Markdown text into structured AST blocks.
 */
export function parseSafeMarkdownToAst(
  rawText: string,
  options: ParseMarkdownOptions = {},
): SafeMdBlock[] {
  if (!rawText) return [];
  const normalized = rawText.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  return parseBlocks(lines, options);
}

/**
 * Helper to extract plain text from inline tokens (used by copy formatter & directory omission detector).
 */
export function inlinesToPlainText(inlines: SafeMdInline[]): string {
  return inlines
    .map((node) => {
      switch (node.type) {
        case 'text':
          return node.value;
        case 'code':
          return node.value;
        case 'strong':
        case 'em':
          return inlinesToPlainText(node.children);
        case 'link':
          return node.label === node.href ? node.href : `${node.label}（${node.href}）`;
        case 'citation':
          return `[${node.refCode}]`;
      }
    })
    .join('');
}
