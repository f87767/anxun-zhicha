import {
  inlinesToPlainText,
  parseSafeMarkdownToAst,
  type SafeMdBlock,
} from './safeMarkdown.ts';

/**
 * Unified copy engine for 安巡智查 answers & verbatim references.
 *
 * Copy modes:
 * 1. `formatAnswerForOfficeCopy`: Default readable plain text suitable for Word / WPS / WeCom / DingTalk.
 *    Preserves headings, list numbering/indentation, tables, and essential completeness warnings;
 *    excludes UI chrome, timestamps, diagnostic logs, and raw hidden line-number lists.
 * 2. `formatAnswerForMarkdownCopy`: Secondary raw Markdown copy (with completeness warning when incomplete).
 * 3. `formatVerbatimQuoteCopy`: Independent character-for-character original quote copy.
 * 4. `copyTextWithFeedback`: Clipboard write with textarea fallback and explicit ok/error result (never silent).
 */

export interface CopyFormatOptions {
  /** Essential incompleteness/omission banner text when answer is partial or interrupted */
  completenessNotice?: string | null;
}

function renderBlocksToOfficeText(blocks: SafeMdBlock[], indentLevel = 0): string {
  const indent = '  '.repeat(indentLevel);
  const parts: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        parts.push(`${indent}${inlinesToPlainText(block.inlines)}`);
        break;
      }
      case 'paragraph': {
        const text = block.lines
          .map((line) => `${indent}${inlinesToPlainText(line)}`)
          .join('\n');
        parts.push(text);
        break;
      }
      case 'list': {
        const itemStrings = block.items.map((item) => {
          const bullet = block.ordered ? item.marker : '•';
          const firstLine = `${indent}${bullet} ${inlinesToPlainText(item.lines[0] || [])}`;
          const extraLines = item.lines
            .slice(1)
            .map((ln) => `${indent}  ${inlinesToPlainText(ln)}`);
          const childText =
            item.children.length > 0
              ? renderBlocksToOfficeText(item.children, indentLevel + 1)
              : '';
          return [firstLine, ...extraLines, childText].filter(Boolean).join('\n');
        });
        parts.push(itemStrings.join('\n'));
        break;
      }
      case 'blockquote': {
        const inner = renderBlocksToOfficeText(block.blocks, indentLevel);
        parts.push(
          inner
            .split('\n')
            .map((ln) => `${indent}｜${ln}`)
            .join('\n'),
        );
        break;
      }
      case 'codeblock': {
        parts.push(block.code);
        break;
      }
      case 'table': {
        const headerRow = block.headers.map((h) => inlinesToPlainText(h)).join('\t');
        const bodyRows = block.rows.map((r) =>
          r.map((cell) => inlinesToPlainText(cell)).join('\t'),
        );
        parts.push([headerRow, ...bodyRows].join('\n'));
        break;
      }
      case 'hr': {
        parts.push(`${indent}--------`);
        break;
      }
    }
  }

  return parts.join('\n\n');
}

export function formatAnswerForOfficeCopy(
  rawMarkdown: string,
  options: CopyFormatOptions = {},
): string {
  const trimmed = (rawMarkdown || '').trim();
  const ast = parseSafeMarkdownToAst(trimmed);
  const body = ast.length > 0 ? renderBlocksToOfficeText(ast) : trimmed;
  if (options.completenessNotice && options.completenessNotice.trim()) {
    return `【提示】${options.completenessNotice.trim()}\n\n${body}`;
  }
  return body;
}

export function formatAnswerForMarkdownCopy(
  rawMarkdown: string,
  options: CopyFormatOptions = {},
): string {
  const trimmed = (rawMarkdown || '').trim();
  if (options.completenessNotice && options.completenessNotice.trim()) {
    return `> ${options.completenessNotice.trim()}\n\n${trimmed}`;
  }
  return trimmed;
}

/** Character-for-character verbatim quote copy — never alters punctuation, numbering, or whitespace */
export function formatVerbatimQuoteCopy(quote: string): string {
  return quote;
}

export interface CopyOperationResult {
  ok: boolean;
  error?: string;
}

/**
 * Copies text to clipboard and ALWAYS reports explicit outcome so callers can display
 * actionable feedback if clipboard permissions or browser environment block copying.
 */
export async function copyTextWithFeedback(text: string): Promise<CopyOperationResult> {
  if (!text) {
    return { ok: false, error: '当前没有可复制的内容。' };
  }

  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    }
  } catch {
    // Fall through to legacy execCommand fallback
  }

  try {
    if (typeof document !== 'undefined' && document.body) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(ta);
      if (copied) {
        return { ok: true };
      }
    }
  } catch {
    /* ignore and return structured failure */
  }

  return {
    ok: false,
    error: '浏览器限制了自动复制，请手动选中正文后按 Ctrl+C 复制。',
  };
}
