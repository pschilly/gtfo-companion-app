import React from 'react';
import { openExternalUrl } from '../services/tauriBridge';
import { DiscordTimestampBadge } from './DiscordTimestampBadge';
import {
  formatDiscordTimestampsInText,
  parseDiscordTimestampToken,
} from '../utils/discordTimestamps';

interface MarkdownViewerProps {
  content: string;
  className?: string;
  compact?: boolean;
}

/**
 * Lightweight, zero-dependency Markdown & HTML renderer tailored for GTFO mod/livery descriptions.
 * Safely parses Headings, Bold, Italic, Lists, Links, Blockquotes, Inline Code, and Paragraphs.
 */
export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  content,
  className = '',
  compact = false,
}) => {
  if (!content) return null;

  // Split into block tokens by double newlines or structural markers
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let currentList: { type: 'ul' | 'ol'; items: Array<{ text: string; indent: number }> } | null = null;
  let inCodeBlock = false;
  let codeBlockLines: string[] = [];
  let blockKey = 0;

  const flushCodeBlock = () => {
    if (!inCodeBlock) return;
    blocks.push(
      <pre
        key={`code-${blockKey++}`}
        className="my-2.5 p-3.5 rounded-xl bg-stone-950 border border-stone-800 text-amber-300 font-mono text-xs overflow-x-auto leading-relaxed"
      >
        <code>{codeBlockLines.join('\n')}</code>
      </pre>
    );
    codeBlockLines = [];
    inCodeBlock = false;
  };

  const flushList = () => {
    if (!currentList) return;
    const ListTag = currentList.type;
    const listClasses =
      currentList.type === 'ul'
        ? compact
          ? 'list-disc list-outside ml-4 space-y-1 my-1 text-xs text-stone-300'
          : 'list-disc list-outside ml-4 space-y-1 my-2 text-stone-300'
        : compact
        ? 'list-decimal list-outside ml-4 space-y-1 my-1 text-xs text-stone-300'
        : 'list-decimal list-outside ml-4 space-y-1 my-2 text-stone-300';

    blocks.push(
      <ListTag key={`list-${blockKey++}`} className={listClasses}>
        {currentList.items.map((item, idx) => (
          <li
            key={idx}
            className={`leading-relaxed ${
              item.indent > 0
                ? currentList?.type === 'ul'
                  ? 'ml-4 list-[circle]'
                  : 'ml-4'
                : ''
            }`}
          >
            {renderInlineMarkdown(item.text, compact)}
          </li>
        ))}
      </ListTag>
    );
    currentList = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const leadingSpaces = (rawLine.match(/^(\s*)/)?.[1] || '').replace(/\t/g, '  ').length;
    const indent = leadingSpaces >= 2 ? 1 : 0;
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      if (inCodeBlock) {
        flushCodeBlock();
      } else {
        flushList();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(rawLine);
      continue;
    }

    // Empty line separates paragraphs / lists
    if (!trimmed) {
      flushList();
      continue;
    }

    // Unordered list item: - or *
    const ulMatch = trimmed.match(/^[-*+]\s+(.*)$/);
    if (ulMatch) {
      if (!currentList || currentList.type !== 'ul') {
        flushList();
        currentList = { type: 'ul', items: [] };
      }
      currentList.items.push({ text: ulMatch[1], indent });
      continue;
    }

    // Ordered list item: 1.
    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (!currentList || currentList.type !== 'ol') {
        flushList();
        currentList = { type: 'ol', items: [] };
      }
      currentList.items.push({ text: olMatch[1], indent });
      continue;
    }

    // Flush any ongoing list before non-list elements
    flushList();

    // Headings
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h3
          key={`h3-${blockKey++}`}
          className={
            compact
              ? 'text-xs font-display font-bold text-amber-300 uppercase tracking-wide mt-2.5 first:mt-0 mb-1'
              : 'text-base font-display font-bold text-amber-300 mt-4 mb-1.5'
          }
        >
          {renderInlineMarkdown(trimmed.slice(4), compact)}
        </h3>
      );
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h2
          key={`h2-${blockKey++}`}
          className={
            compact
              ? 'text-sm font-display font-bold text-stone-100 mt-3 first:mt-0 mb-1 border-b border-stone-800 pb-1'
              : 'text-lg font-display font-bold text-stone-100 mt-4 mb-2 border-b border-stone-800 pb-1'
          }
        >
          {renderInlineMarkdown(trimmed.slice(3), compact)}
        </h2>
      );
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h1
          key={`h1-${blockKey++}`}
          className={
            compact
              ? 'text-base font-display font-bold text-amber-400 mt-3 first:mt-0 mb-1.5 border-b border-stone-800/80 pb-1'
              : 'text-xl font-display font-bold text-amber-400 mt-5 mb-2 border-b border-stone-800/80 pb-1.5'
          }
        >
          {renderInlineMarkdown(trimmed.slice(2), compact)}
        </h1>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={`quote-${blockKey++}`}
          className="border-l-2 border-amber-500/60 bg-stone-950/50 pl-3.5 py-1.5 my-2 italic text-stone-400 text-xs rounded-r"
        >
          {renderInlineMarkdown(trimmed.slice(2), compact)}
        </blockquote>
      );
      continue;
    }

    // Horizontal Rule
    if (/^(\*\*\*|---|___)$/.test(trimmed)) {
      blocks.push(
        <hr key={`hr-${blockKey++}`} className="border-stone-800 my-4" />
      );
      continue;
    }

    // Standard paragraph
    blocks.push(
      <p
        key={`p-${blockKey++}`}
        className={
          compact
            ? 'text-xs text-stone-300 leading-relaxed mb-1.5 last:mb-0'
            : 'text-sm text-stone-300 leading-relaxed mb-2 last:mb-0'
        }
      >
        {renderInlineMarkdown(trimmed, compact)}
      </p>
    );
  }

  flushList();
  flushCodeBlock();

  return (
    <div
      className={`prose-gtfo ${
        compact ? 'space-y-1.5 text-xs' : 'space-y-2'
      } text-stone-300 ${className}`}
    >
      {blocks}
    </div>
  );
};

function isSafeMarkdownUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('gtfo://')
  );
}

function renderMarkdownLink(
  href: string,
  labelNode: React.ReactNode,
  key: string
): React.ReactNode {
  const cleanHref = href.trim();
  if (!isSafeMarkdownUrl(cleanHref)) {
    return <React.Fragment key={key}>{labelNode}</React.Fragment>;
  }

  return (
    <a
      key={key}
      href={cleanHref}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        e.preventDefault();
        void openExternalUrl(cleanHref);
      }}
      className="text-amber-400 hover:text-amber-300 underline underline-offset-2 decoration-amber-500/50 hover:decoration-amber-400 transition-colors cursor-pointer"
    >
      {labelNode}
    </a>
  );
}

/**
 * Parses inline formatting:
 * **bold**, *italic*, ***bold italic***, ~~strikethrough~~, `code`, [link](url), and autolinks
 */
function renderInlineMarkdown(
  text: string,
  compact = false,
  depth = 0
): React.ReactNode {
  if (!text || depth > 5) return text;

  // Ordered from highest precedence (code/timestamps/links) to formatting wrappers to bare URLs
  const pattern =
    /(`[^`]+`|<t:-?\d{1,13}(?::[tTdDfFR])?>|\[(?:[^\[\]]|\[[^\]]*\])+\]\((?:[^()\s]+|\([^()\s]*\))+(?:\s+"[^"]*")?\)|<https?:\/\/[^>\s]+>|\*\*\*(.+?)\*\*\*|(?<!\w)___(?!\s)(.+?)(?<!\s)___(?!\w)|\*\*(.+?)\*\*|(?<!\w)__(?!\s)(.+?)(?<!\s)__(?!\w)|~~(.+?)~~|(?<!\*)\*(?!\s)([^*]+?)(?<!\s)\*(?!\*)|(?<!\w)_(?!\s)([^_]+?)(?<!\s)_(?!\w)|https?:\/\/[^\s<]+|<br\s*\/?>)/g;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `inline-${depth}-${match.index}`;

    if (/^<br\s*\/?>$/i.test(token)) {
      parts.push(<br key={key} />);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key}
          className={`px-1.5 py-0.5 rounded bg-stone-950 border border-stone-800 text-amber-300 font-mono ${
            compact ? 'text-[11px]' : 'text-xs'
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('<t:') && token.endsWith('>')) {
      const parsedTimestamp = parseDiscordTimestampToken(token);
      if (parsedTimestamp) {
        parts.push(
          <DiscordTimestampBadge
            key={key}
            unixSeconds={parsedTimestamp.unixSeconds}
            style={parsedTimestamp.style}
            compact={compact}
          />
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('[') && token.includes('](')) {
      const linkMatch = token.match(
        /^\[((?:[^\[\]]|\[[^\]]*\])+)\]\((.+?)(?:\s+"[^"]*")?\)$/
      );
      if (linkMatch) {
        parts.push(
          renderMarkdownLink(
            linkMatch[2],
            renderInlineMarkdown(linkMatch[1], compact, depth + 1),
            key
          )
        );
      } else {
        parts.push(token);
      }
    } else if (
      (token.startsWith('<http://') || token.startsWith('<https://')) &&
      token.endsWith('>')
    ) {
      const href = token.slice(1, -1);
      parts.push(renderMarkdownLink(href, href, key));
    } else if (match[2] !== undefined || match[3] !== undefined) {
      const inner = match[2] ?? match[3];
      parts.push(
        <strong key={key} className="font-semibold text-stone-100">
          <em className="italic">
            {renderInlineMarkdown(inner, compact, depth + 1)}
          </em>
        </strong>
      );
    } else if (match[4] !== undefined || match[5] !== undefined) {
      const inner = match[4] ?? match[5];
      parts.push(
        <strong key={key} className="font-semibold text-stone-100">
          {renderInlineMarkdown(inner, compact, depth + 1)}
        </strong>
      );
    } else if (match[6] !== undefined) {
      parts.push(
        <del key={key} className="line-through text-stone-400">
          {renderInlineMarkdown(match[6], compact, depth + 1)}
        </del>
      );
    } else if (match[7] !== undefined || match[8] !== undefined) {
      const inner = match[7] ?? match[8];
      parts.push(
        <em key={key} className="italic text-stone-200">
          {renderInlineMarkdown(inner, compact, depth + 1)}
        </em>
      );
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      let url = token;
      let trailing = '';
      while (/[.,;:!?)]$/.test(url)) {
        if (url.endsWith(')')) {
          const opens = (url.match(/\(/g) || []).length;
          const closes = (url.match(/\)/g) || []).length;
          if (closes <= opens) break;
        }
        trailing = url.slice(-1) + trailing;
        url = url.slice(0, -1);
      }
      parts.push(renderMarkdownLink(url, url, key));
      if (trailing) {
        parts.push(trailing);
      }
    } else {
      parts.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

/**
 * Strips markdown symbols for short plain-text previews (e.g. Card descriptions)
 */
export function stripMarkdown(markdown: string): string {
  if (!markdown) return '';
  return formatDiscordTimestampsInText(markdown)
    .replace(/^#+\s+/gm, '') // Remove headers
    .replace(/^[-*+]\s+/gm, '') // Remove list bullets
    .replace(/^\d+\.\s+/gm, '') // Remove numbered lists
    .replace(/^>\s+/gm, '') // Remove blockquotes
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // [link](url) -> link
    .replace(/(\*\*|__)(.*?)\1/g, '$2') // bold
    .replace(/(\*|_)(.*?)\1/g, '$2') // italic
    .replace(/`([^`]+)`/g, '$1') // code
    .replace(/<[^>]+>/g, '') // html tags
    .replace(/\s+/g, ' ') // collapse whitespace
    .trim();
}
