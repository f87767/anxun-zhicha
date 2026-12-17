import React, { useMemo } from 'react';
import {
  parseSafeMarkdownToAst,
  type SafeMdBlock,
  type SafeMdInline,
} from '../../utils/safeMarkdown';

interface SafeMarkdownViewProps {
  content: string;
  /** Verified `[E1]` ref codes belonging strictly to THIS message turn (`msg.refs` ∩ `task.refs`) */
  verifiedRefCodes?: ReadonlySet<string>;
  /** Click handler invoked ONLY for verified `[E1]` citation pills */
  onClickCitation?: (refCode: string) => void;
  /** Compact spacing for narrow assistant rail (320-420px) */
  compact?: boolean;
}

interface BoundaryState {
  hasError: boolean;
}

/**
 * Local per-message ErrorBoundary: if any unexpected parsing or rendering exception ever occurs
 * on a single message, ONLY that message degrades safely to escaped readable plain text.
 */
class MarkdownErrorBoundary extends React.Component<
  { fallbackText: string; children: React.ReactNode },
  BoundaryState
> {
  constructor(props: { fallbackText: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { fallbackText: string }) {
    if (prevProps.fallbackText !== this.props.fallbackText && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="text-[#18181B] text-[15px] leading-[1.7] whitespace-pre-wrap break-words">
          {this.props.fallbackText}
        </div>
      );
    }
    return this.props.children;
  }
}

function renderInlineNodes(
  nodes: SafeMdInline[],
  keyPrefix: string,
  onClickCitation?: (refCode: string) => void,
): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-[#18181B]">
            {renderInlineNodes(node.children, `${key}-b`, onClickCitation)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic text-[#27272A]">
            {renderInlineNodes(node.children, `${key}-i`, onClickCitation)}
          </em>
        );
      case 'code':
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 mx-0.5 rounded bg-[#F3F3F1] border border-[#E5E5E3] text-[#18181B] font-mono text-[0.88em] break-all"
          >
            {node.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#DF5A2B] underline decoration-[#DF5A2B]/40 underline-offset-2 hover:decoration-[#DF5A2B] break-all"
          >
            {node.label}
          </a>
        );
      case 'citation':
        return (
          <button
            key={key}
            type="button"
            data-testid={`inline-citation-${node.refCode}`}
            onClick={() => onClickCitation?.(node.refCode)}
            title={`查看来源依据 ${node.refCode}`}
            className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded bg-[#FFF4F0] border border-[#F5D0C5] hover:border-[#DF5A2B] hover:bg-[#FDE8E0] text-[#DF5A2B] font-mono text-[12px] font-semibold leading-snug align-baseline cursor-pointer transition-colors"
          >
            {node.refCode}
          </button>
        );
    }
  });
}

function renderBlockNodes(
  blocks: SafeMdBlock[],
  keyPrefix: string,
  onClickCitation?: (refCode: string) => void,
  depth = 0,
): React.ReactNode[] {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-blk-${idx}`;
    switch (block.type) {
      case 'heading': {
        const cls =
          block.level <= 2
            ? 'text-[17.5px] font-semibold text-[#18181B] leading-[1.45] mt-1.5 mb-0.5 tracking-tight break-words'
            : block.level === 3
              ? 'text-[16px] font-semibold text-[#18181B] leading-[1.5] mt-1 mb-0.5 break-words'
              : 'text-[15px] font-semibold text-[#18181B] leading-[1.5] mt-1 break-words';
        const content = renderInlineNodes(block.inlines, `${key}-h`, onClickCitation);
        if (block.level === 1) return <h2 key={key} className={cls}>{content}</h2>;
        if (block.level === 2) return <h3 key={key} className={cls}>{content}</h3>;
        if (block.level === 3) return <h4 key={key} className={cls}>{content}</h4>;
        return <h5 key={key} className={cls}>{content}</h5>;
      }

      case 'paragraph':
        return (
          <p key={key} className="leading-[1.72] text-[#18181B] break-words">
            {block.lines.map((ln, lineIdx) => (
              <React.Fragment key={`${key}-ln-${lineIdx}`}>
                {lineIdx > 0 && <br />}
                {renderInlineNodes(ln, `${key}-ln-${lineIdx}`, onClickCitation)}
              </React.Fragment>
            ))}
          </p>
        );

      case 'list': {
        if (block.ordered) {
          // Semantic <ol> with explicit original marker span so skipped numbers (`1., 3., 5.`) NEVER get renumbered!
          return (
            <ol
              key={key}
              className={`list-none p-0 m-0 space-y-1.5 ${depth > 0 ? 'mt-1.5 pl-4' : 'pl-0.5'}`}
            >
              {block.items.map((item, itemIdx) => (
                <li
                  key={`${key}-oi-${itemIdx}`}
                  className="flex items-start gap-2 leading-[1.7] text-[#18181B]"
                >
                  <span
                    aria-hidden="true"
                    className="shrink-0 min-w-[1.5rem] text-[#52525B] font-medium tabular-nums select-none"
                  >
                    {item.marker}
                  </span>
                  <div className="min-w-0 flex-1 break-words space-y-1">
                    <div>
                      {item.lines.map((ln, li) => (
                        <React.Fragment key={`${key}-oi-${itemIdx}-l-${li}`}>
                          {li > 0 && <br />}
                          {renderInlineNodes(ln, `${key}-oi-${itemIdx}-l-${li}`, onClickCitation)}
                        </React.Fragment>
                      ))}
                    </div>
                    {item.children.length > 0 &&
                      renderBlockNodes(item.children, `${key}-oi-${itemIdx}-ch`, onClickCitation, depth + 1)}
                  </div>
                </li>
              ))}
            </ol>
          );
        }

        // Semantic <ul> with explicit visible bullet marker so Tailwind Preflight NEVER hides markers!
        return (
          <ul
            key={key}
            className={`list-none p-0 m-0 space-y-1.5 ${depth > 0 ? 'mt-1.5 pl-4' : 'pl-0.5'}`}
          >
            {block.items.map((item, itemIdx) => (
              <li
                key={`${key}-ui-${itemIdx}`}
                className="flex items-start gap-2.5 leading-[1.7] text-[#18181B]"
              >
                <span
                  aria-hidden="true"
                  className={`shrink-0 mt-[0.62em] rounded-full select-none ${
                    depth === 0
                      ? 'w-1.5 h-1.5 bg-[#52525B]'
                      : 'w-1.5 h-1.5 border border-[#71717A] bg-transparent'
                  }`}
                />
                <div className="min-w-0 flex-1 break-words space-y-1">
                  <div>
                    {item.lines.map((ln, li) => (
                      <React.Fragment key={`${key}-ui-${itemIdx}-l-${li}`}>
                        {li > 0 && <br />}
                        {renderInlineNodes(ln, `${key}-ui-${itemIdx}-l-${li}`, onClickCitation)}
                      </React.Fragment>
                    ))}
                  </div>
                  {item.children.length > 0 &&
                    renderBlockNodes(item.children, `${key}-ui-${itemIdx}-ch`, onClickCitation, depth + 1)}
                </div>
              </li>
            ))}
          </ul>
        );
      }

      case 'blockquote':
        // Subtle editorial quote styling — deliberately distinct from verified verbatim regulation quote boxes!
        return (
          <blockquote
            key={key}
            className="border-l-[3px] border-[#D4D4D2] bg-[#FAFAFA] rounded-r-lg pl-3.5 pr-3 py-2 text-[#52525B] space-y-1.5 text-[14.5px]"
          >
            {renderBlockNodes(block.blocks, `${key}-bq`, onClickCitation, depth + 1)}
          </blockquote>
        );

      case 'codeblock':
        return (
          <div key={key} className="rounded-xl border border-[#E5E5E3] bg-[#F7F7F5] overflow-hidden max-w-full">
            {block.lang && (
              <div className="px-3 py-1 border-b border-[#E5E5E3] text-[11.5px] font-mono text-[#71717A]">
                {block.lang}
              </div>
            )}
            <pre className="p-3 overflow-x-auto max-w-full text-[13.5px] leading-relaxed font-mono text-[#18181B] m-0">
              <code>{block.code}</code>
            </pre>
          </div>
        );

      case 'table':
        // Horizontal scrolling strictly confined inside `.swa-md-table-wrap` — NEVER causes page overflow!
        return (
          <div
            key={key}
            data-testid="swa-md-table-wrap"
            className="w-full max-w-full overflow-x-auto rounded-xl border border-[#E5E5E3] bg-white"
          >
            <table className="w-full border-collapse text-[13.5px] text-left">
              <thead>
                <tr className="bg-[#F7F7F5] border-b border-[#E5E5E3]">
                  {block.headers.map((header, hi) => (
                    <th
                      key={`${key}-th-${hi}`}
                      style={{ textAlign: block.alignments[hi] || 'left' }}
                      className="px-3 py-2 font-semibold text-[#18181B] whitespace-nowrap border-r last:border-r-0 border-[#E5E5E3]"
                    >
                      {renderInlineNodes(header, `${key}-th-${hi}`, onClickCitation)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFED]">
                {block.rows.map((row, ri) => (
                  <tr key={`${key}-tr-${ri}`} className="hover:bg-[#FAFAFA]">
                    {row.map((cell, ci) => (
                      <td
                        key={`${key}-td-${ri}-${ci}`}
                        style={{ textAlign: block.alignments[ci] || 'left' }}
                        className="px-3 py-2 text-[#18181B] align-top border-r last:border-r-0 border-[#EFEFED] min-w-[84px] break-words leading-relaxed"
                      >
                        {renderInlineNodes(cell, `${key}-td-${ri}-${ci}`, onClickCitation)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'hr':
        return <hr key={key} className="border-0 border-t border-[#E5E5E3] my-2" />;
    }
  });
}

const SafeMarkdownInner: React.FC<SafeMarkdownViewProps> = ({
  content,
  verifiedRefCodes,
  onClickCitation,
  compact = false,
}) => {
  const blocks = useMemo(
    () => parseSafeMarkdownToAst(content, { verifiedRefCodes }),
    [content, verifiedRefCodes],
  );

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div
      className={`swa-markdown-body min-w-0 max-w-full text-[#18181B] ${
        compact ? 'text-[14.5px] space-y-2' : 'text-[15.5px] space-y-2.5'
      }`}
    >
      {renderBlockNodes(blocks, 'md', onClickCitation, 0)}
    </div>
  );
};

export const SafeMarkdownView: React.FC<SafeMarkdownViewProps> = (props) => (
  <MarkdownErrorBoundary fallbackText={props.content}>
    <SafeMarkdownInner {...props} />
  </MarkdownErrorBoundary>
);
