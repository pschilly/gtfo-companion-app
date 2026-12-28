import React from 'react';
import { openExternalUrl } from '../services/tauriBridge';
import { getCachedMentionLookup } from '../services/mentionService';
import { DiscordMentionBadge } from './DiscordMentionBadge';
import { DiscordTimestampBadge } from './DiscordTimestampBadge';
import {
  formatDiscordMentionsInText,
  parseDiscordMentionToken,
} from '../utils/discordMentions';
import {
  formatDiscordTimestampsInText,
  parseDiscordTimestampToken,
} from '../utils/discordTimestamps';

export interface MarkdownImageMeta {
  rawToken: string;
  alt: string;
  url: string;
  widthPercent: number;
  align: 'left' | 'center' | 'right';
}

interface MarkdownViewerProps {
  content: string;
  className?: string;
  compact?: boolean;
  onUpdateImage?: (meta: MarkdownImageMeta, next: { alt: string; widthPercent: number; align: 'left' | 'center' | 'right' }) => void;
  onDeleteImage?: (rawToken: string) => void;
}

const HIGHLIGHTABLE_LANGS = new Set([
  'lua',
  'json',
  'js',
  'javascript',
  'ts',
  'typescript',
  'php',
  'bash',
  'sh',
  'shell',
  'sql',
  'yaml',
  'yml',
  'ini',
  'xml',
  'html',
  'css',
  'py',
  'python',
  'rust',
  'rs',
  'c',
  'cpp',
  'cs',
]);

const CODE_KEYWORDS = new Set([
  'if',
  'then',
  'else',
  'elseif',
  'end',
  'for',
  'while',
  'do',
  'repeat',
  'until',
  'function',
  'local',
  'return',
  'break',
  'continue',
  'in',
  'and',
  'or',
  'not',
  'const',
  'let',
  'var',
  'async',
  'await',
  'import',
  'export',
  'from',
  'default',
  'class',
  'extends',
  'implements',
  'interface',
  'type',
  'enum',
  'struct',
  'fn',
  'pub',
  'impl',
  'match',
  'use',
  'mod',
  'mut',
  'public',
  'private',
  'protected',
  'static',
  'readonly',
  'new',
  'try',
  'catch',
  'finally',
  'throw',
  'switch',
  'case',
  'select',
  'where',
  'join',
  'on',
  'group',
  'order',
  'by',
  'limit',
  'insert',
  'into',
  'values',
  'update',
  'set',
  'delete',
  'create',
  'table',
  'alter',
  'drop',
  'def',
  'elif',
  'pass',
  'with',
  'as',
  'yield',
  'echo',
  'fi',
  'done',
  'esac',
  'namespace',
  'array',
  'foreach',
]);

const CODE_LITERALS = new Set([
  'true',
  'false',
  'null',
  'nil',
  'undefined',
  'none',
  'True',
  'False',
  'None',
  'self',
  'this',
]);

function highlightCodeLine(line: string, lang: string, lineIdx: number): React.ReactNode {
  if (!line) return '\u00A0';
  const normalizedLang = lang.toLowerCase();
  if (!HIGHLIGHTABLE_LANGS.has(normalizedLang)) {
    return line;
  }

  // Full-line comments for INI/YAML/Shell/Python/Lua/SQL
  const trimmed = line.trimStart();
  if (
    ((normalizedLang === 'ini' || normalizedLang === 'yaml' || normalizedLang === 'yml' || normalizedLang === 'bash' || normalizedLang === 'sh' || normalizedLang === 'shell' || normalizedLang === 'py' || normalizedLang === 'python') &&
      (trimmed.startsWith('#') || (normalizedLang === 'ini' && trimmed.startsWith(';')))) ||
    (normalizedLang === 'lua' && trimmed.startsWith('--')) ||
    (normalizedLang === 'sql' && trimmed.startsWith('--')) ||
    trimmed.startsWith('//')
  ) {
    return <span className="text-stone-500 italic">{line}</span>;
  }

  const tokenRegex =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/.*$|#.*$|--.*$|\[[^\]]+\]|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*(?=\s*:)|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const tok = match[0];
    const key = `${lineIdx}-${match.index}`;

    if (
      tok.startsWith('//') ||
      (tok.startsWith('--') && normalizedLang === 'lua') ||
      (tok.startsWith('--') && normalizedLang === 'sql') ||
      (tok.startsWith('#') &&
        (normalizedLang === 'bash' ||
          normalizedLang === 'sh' ||
          normalizedLang === 'shell' ||
          normalizedLang === 'yaml' ||
          normalizedLang === 'yml' ||
          normalizedLang === 'py' ||
          normalizedLang === 'python' ||
          normalizedLang === 'ini' ||
          normalizedLang === 'php'))
    ) {
      nodes.push(
        <span key={key} className="text-stone-500 italic">
          {tok}
        </span>
      );
      lastIndex = tokenRegex.lastIndex;
      continue;
    }

    if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      // JSON / JS object keys like "key":
      const after = line.slice(tokenRegex.lastIndex);
      if ((normalizedLang === 'json' || normalizedLang === 'js' || normalizedLang === 'javascript' || normalizedLang === 'ts' || normalizedLang === 'typescript') && /^\s*:/.test(after)) {
        nodes.push(
          <span key={key} className="text-sky-300">
            {tok}
          </span>
        );
      } else {
        nodes.push(
          <span key={key} className="text-emerald-300">
            {tok}
          </span>
        );
      }
    } else if (tok.startsWith('[') && tok.endsWith(']') && normalizedLang === 'ini') {
      nodes.push(
        <span key={key} className="text-amber-300 font-semibold">
          {tok}
        </span>
      );
    } else if (/^\d/.test(tok)) {
      nodes.push(
        <span key={key} className="text-amber-300">
          {tok}
        </span>
      );
    } else if (/^\s*:/.test(line.slice(tokenRegex.lastIndex)) && (normalizedLang === 'yaml' || normalizedLang === 'yml' || normalizedLang === 'js' || normalizedLang === 'javascript' || normalizedLang === 'ts' || normalizedLang === 'typescript' || normalizedLang === 'css')) {
      nodes.push(
        <span key={key} className="text-sky-300">
          {tok}
        </span>
      );
    } else if (CODE_LITERALS.has(tok)) {
      nodes.push(
        <span key={key} className="text-rose-300">
          {tok}
        </span>
      );
    } else if (CODE_KEYWORDS.has(tok.toLowerCase())) {
      nodes.push(
        <span key={key} className="text-violet-300 font-medium">
          {tok}
        </span>
      );
    } else {
      nodes.push(tok);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes;
}

function renderDiffCodeBlock(lines: string[], key: string): React.ReactNode {
  return (
    <div
      key={key}
      className="my-2 rounded-xl border border-stone-800 bg-stone-950/95 overflow-hidden shadow-inner font-mono text-xs"
    >
      <div className="px-3 py-1.5 bg-stone-900/90 border-b border-stone-800 text-[10px] font-bold font-mono text-stone-400 uppercase tracking-wider flex items-center justify-between gap-2">
        <span>DIFF</span>
        <span className="flex items-center gap-2 font-normal text-[10px] normal-case">
          <span className="text-emerald-400">+ add</span>
          <span className="text-rose-400">- remove</span>
          <span className="text-amber-400">! warn</span>
        </span>
      </div>
      <div className="p-2 space-y-0.5 overflow-x-auto">
        {lines.map((line, idx) => {
          const firstChar = line.charAt(0);
          if (firstChar === '+') {
            return (
              <div
                key={idx}
                className="text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded-sm flex items-start gap-1.5 border-l-2 border-emerald-500"
              >
                <span className="select-none font-bold text-emerald-400 shrink-0">+</span>
                <span className="whitespace-pre-wrap break-words">{line.slice(1).trimStart() || '\u00A0'}</span>
              </div>
            );
          }
          if (firstChar === '-') {
            return (
              <div
                key={idx}
                className="text-rose-400 bg-rose-950/40 px-2 py-0.5 rounded-sm flex items-start gap-1.5 border-l-2 border-rose-500"
              >
                <span className="select-none font-bold text-rose-400 shrink-0">-</span>
                <span className="whitespace-pre-wrap break-words">{line.slice(1).trimStart() || '\u00A0'}</span>
              </div>
            );
          }
          if (firstChar === '!') {
            return (
              <div
                key={idx}
                className="text-amber-400 bg-amber-950/30 px-2 py-0.5 rounded-sm flex items-start gap-1.5 border-l-2 border-amber-500"
              >
                <span className="select-none font-bold text-amber-400 shrink-0">!</span>
                <span className="whitespace-pre-wrap break-words">{line.slice(1).trimStart() || '\u00A0'}</span>
              </div>
            );
          }
          if (
            line.startsWith('***') ||
            line.startsWith('---') ||
            line.startsWith('@@') ||
            line.startsWith('#')
          ) {
            return (
              <div key={idx} className="text-cyan-400 px-2 py-0.5 font-semibold whitespace-pre">
                {line || '\u00A0'}
              </div>
            );
          }
          return (
            <div key={idx} className="text-stone-300 px-2 py-0.5 whitespace-pre">
              {line || '\u00A0'}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function renderHighlightedCodeBlock(
  lines: string[],
  lang: string,
  key: string
): React.ReactNode {
  const cleanLang = lang.trim();
  const langLabel = cleanLang ? cleanLang.toUpperCase() : 'CODE';
  return (
    <div
      key={key}
      className="my-2 rounded-xl border border-stone-800 bg-stone-950/95 overflow-hidden shadow-inner font-mono text-xs"
    >
      <div className="px-3 py-1 bg-stone-900/90 border-b border-stone-800 text-[10px] font-bold font-mono text-stone-400 uppercase tracking-wider flex items-center justify-between">
        <span>{langLabel}</span>
      </div>
      <pre className="p-3 overflow-x-auto text-stone-200 font-mono text-xs leading-relaxed">
        <code>
          {lines.map((line, idx) => (
            <React.Fragment key={idx}>
              {highlightCodeLine(line, cleanLang, idx)}
              {idx < lines.length - 1 ? '\n' : null}
            </React.Fragment>
          ))}
        </code>
      </pre>
    </div>
  );
}

const EVALUATION_RATING_BADGE_CLASSES: Record<string, string> = {
  'N/A': 'bg-stone-700/45 border-stone-500/30 text-stone-200',
  '1 - Below Standard': 'bg-red-500/20 border-red-500/30 text-red-200',
  '2 - Barely Below Standard': 'bg-amber-500/20 border-amber-500/30 text-amber-200',
  '3 - At Standard': 'bg-sky-500/20 border-sky-500/30 text-sky-200',
  '4 - Outstanding': 'bg-emerald-600/25 border-emerald-600/35 text-emerald-200',
};

function renderEvaluationRatingCell(rawCell: string, compact: boolean): React.ReactNode {
  const cleaned = rawCell.replace(/^\*\*|\*\*$/g, '').trim();
  const badgeClass = EVALUATION_RATING_BADGE_CLASSES[cleaned];
  if (!badgeClass) {
    return renderInlineMarkdown(rawCell, compact);
  }
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${badgeClass}`}
    >
      {cleaned}
    </span>
  );
}

/**
 * Lightweight, zero-dependency Markdown renderer tailored for GTFO Companion App.
 * Supports Headings (H1-H3), Subtext (-#), Bold, Italic, Underline (__), Strikethrough (~~),
 * Lists, Links, Blockquotes, Inline Code, Diff/Highlighted Code Blocks, and Discord Timestamps.
 */
export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  content,
  className = '',
  compact = false,
  onUpdateImage,
  onDeleteImage,
}) => {
  if (!content) return null;

  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let currentList: { type: 'ul' | 'ol'; items: Array<{ text: string; indent: number }> } | null = null;
  let inCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockLines: string[] = [];
  let blockKey = 0;

  const flushCodeBlock = () => {
    if (!inCodeBlock) return;
    const key = `code-${blockKey++}`;
    if (codeBlockLang.toLowerCase() === 'diff') {
      blocks.push(renderDiffCodeBlock(codeBlockLines, key));
    } else {
      blocks.push(renderHighlightedCodeBlock(codeBlockLines, codeBlockLang, key));
    }
    codeBlockLines = [];
    codeBlockLang = '';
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
        const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_+-]*)/);
        codeBlockLang = fenceMatch?.[1] || '';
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

    // Embedded uploaded video: ::video[caption](https://...)
    const videoMatch = trimmed.match(/^::video\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (videoMatch && isSafeMarkdownUrl(videoMatch[2])) {
      flushList();
      const caption = videoMatch[1].trim();
      const videoUrl = videoMatch[2].trim();
      blocks.push(
        <figure
          key={`video-${blockKey++}`}
          className="my-3 rounded-xl overflow-hidden border border-stone-800 bg-stone-950/90"
        >
          <video
            src={videoUrl}
            controls
            preload="metadata"
            className="w-full max-h-[520px] bg-black"
          />
          {caption && (
            <figcaption className="px-3 py-2 text-[11px] text-stone-400 border-t border-stone-800/80">
              {caption}
            </figcaption>
          )}
        </figure>
      );
      continue;
    }

    // Embedded YouTube video: ::youtube[caption](https://youtube.com/...)
    const ytDirectiveMatch = trimmed.match(/^::youtube\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (ytDirectiveMatch) {
      const caption = ytDirectiveMatch[1].trim();
      const rawUrl = ytDirectiveMatch[2].trim();
      const embedUrl = extractYouTubeEmbedUrl(rawUrl);
      if (embedUrl) {
        flushList();
        blocks.push(
          <figure
            key={`yt-${blockKey++}`}
            className="my-3 rounded-xl overflow-hidden border border-stone-800 bg-stone-950/90"
          >
            <div className="relative w-full aspect-video bg-black">
              <iframe
                src={embedUrl}
                title={caption || 'YouTube video'}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
            <figcaption className="px-3 py-2 text-[11px] text-stone-400 border-t border-stone-800/80 flex items-center justify-between gap-2">
              <span className="truncate">{caption || 'Embedded YouTube Video'}</span>
              <a
                href={rawUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  void openExternalUrl(rawUrl);
                }}
                className="text-amber-400 hover:text-amber-300 underline shrink-0 cursor-pointer"
              >
                Open on YouTube
              </a>
            </figcaption>
          </figure>
        );
        continue;
      }
    }

    // Standalone Markdown image: ![alt](https://...) or ![alt|w=50|align=center](https://...)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgMatch && isSafeMarkdownUrl(imgMatch[2])) {
      flushList();
      const rawAlt = imgMatch[1].trim();
      const imgUrl = imgMatch[2].trim();
      const parts = rawAlt.split('|');
      let alt = parts[0].trim();
      let widthPercent = 100;
      let align: 'left' | 'center' | 'right' = 'center';
      for (let pIdx = 1; pIdx < parts.length; pIdx++) {
        const part = parts[pIdx].trim();
        const wMatch = part.match(/^w=(\d{1,3})$/i);
        const aMatch = part.match(/^align=(left|center|right)$/i);
        if (wMatch) {
          widthPercent = Math.max(15, Math.min(100, Number(wMatch[1])));
        } else if (aMatch) {
          align = aMatch[1].toLowerCase() as 'left' | 'center' | 'right';
        } else if (part) {
          alt = alt ? `${alt} | ${part}` : part;
        }
      }
      const meta: MarkdownImageMeta = {
        rawToken: trimmed,
        alt,
        url: imgUrl,
        widthPercent,
        align,
      };
      const alignClass =
        align === 'left' ? 'mr-auto' : align === 'right' ? 'ml-auto' : 'mx-auto';

      blocks.push(
        <figure
          key={`img-${blockKey++}`}
          style={{ width: `${widthPercent}%` }}
          className={`my-3 ${alignClass} max-w-full rounded-xl overflow-hidden border border-stone-800 bg-stone-950/80 group relative`}
        >
          {(onUpdateImage || onDeleteImage) && (
            <div className="px-2 py-1.5 bg-stone-900/95 border-b border-stone-800 flex flex-wrap items-center gap-1 text-[10px]">
              {onUpdateImage && (
                <>
                  <span className="text-stone-500 font-bold uppercase mr-0.5">Width</span>
                  {[25, 50, 75, 100].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onUpdateImage(meta, { alt, widthPercent: w, align })}
                      className={`px-1.5 py-0.5 rounded font-mono font-bold cursor-pointer ${
                        widthPercent === w
                          ? 'bg-amber-500 text-stone-950'
                          : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                      }`}
                    >
                      {w}%
                    </button>
                  ))}
                  <span className="w-px h-3 bg-stone-700 mx-1" />
                  {(['left', 'center', 'right'] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => onUpdateImage(meta, { alt, widthPercent, align: a })}
                      className={`px-1.5 py-0.5 rounded capitalize font-semibold cursor-pointer ${
                        align === a
                          ? 'bg-sky-500 text-stone-950'
                          : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                  <span className="w-px h-3 bg-stone-700 mx-1" />
                  <button
                    type="button"
                    onClick={() => {
                      const nextAlt = window.prompt('Image caption:', alt);
                      if (nextAlt === null) return;
                      onUpdateImage(meta, { alt: nextAlt.trim(), widthPercent, align });
                    }}
                    className="px-1.5 py-0.5 rounded bg-stone-800 text-stone-200 hover:bg-stone-700 cursor-pointer"
                  >
                    Caption
                  </button>
                </>
              )}
              {onDeleteImage && (
                <button
                  type="button"
                  onClick={() => onDeleteImage(trimmed)}
                  className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 cursor-pointer ml-auto"
                >
                  Remove
                </button>
              )}
            </div>
          )}
          <a
            href={imgUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              void openExternalUrl(imgUrl);
            }}
            className="block cursor-zoom-in"
            title="Click to open full image"
          >
            <img
              src={imgUrl}
              alt={alt || 'Embedded image'}
              loading="lazy"
              className="w-full max-h-[600px] object-contain bg-stone-950"
            />
          </a>
          {alt && (
            <figcaption className="px-3 py-2 text-[11px] text-stone-400 border-t border-stone-800/80">
              {alt}
            </figcaption>
          )}
        </figure>
      );
      continue;
    }

    // Discord Subtext (-# subtext)
    if (trimmed.startsWith('-# ')) {
      flushList();
      blocks.push(
        <p
          key={`sub-${blockKey++}`}
          className="text-[11px] text-stone-400/90 leading-snug my-0.5"
        >
          {renderInlineMarkdown(trimmed.slice(3), compact)}
        </p>
      );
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

    // GFM Tables (| col | col | followed by | --- | --- |)
    if (
      trimmed.startsWith('|') &&
      trimmed.endsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())
    ) {
      const splitTableRow = (row: string): string[] => {
        const inner = row.trim().replace(/^\|/, '').replace(/\|$/, '');
        return inner.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
      };

      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const candidate = lines[i].trim();
        if (!candidate.startsWith('|') || !candidate.endsWith('|')) {
          i -= 1;
          break;
        }
        rows.push(splitTableRow(candidate));
        i += 1;
      }

      blocks.push(
        <div
          key={`table-${blockKey++}`}
          className="overflow-x-auto rounded-lg border border-stone-800 bg-stone-950/60 my-2"
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-900/90 border-b border-stone-800">
                {headers.map((header, hIdx) => {
                  const isLineNumberCol = header.trim() === '#';
                  return (
                    <th
                      key={hIdx}
                      className={`${
                        compact
                          ? 'px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-300'
                          : 'px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-stone-300'
                      }${
                        isLineNumberCol
                          ? ' w-10 text-stone-400 font-mono tabular-nums whitespace-nowrap'
                          : ''
                      }`}
                    >
                      {renderInlineMarkdown(header, compact)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70">
              {rows.map((cells, rIdx) => (
                <tr key={rIdx} className="hover:bg-stone-900/40">
                  {headers.map((header, cIdx) => {
                    const headerTrimmed = header.trim();
                    const isLineNumberCol = headerTrimmed === '#';
                    const isRatingCol = headerTrimmed.toLowerCase() === 'rating';
                    const rawCell = cells[cIdx] ?? '';
                    return (
                      <td
                        key={cIdx}
                        className={`${
                          compact
                            ? 'px-2.5 py-1.5 text-xs text-stone-200 align-top'
                            : 'px-3 py-2 text-xs text-stone-200 align-top'
                        }${
                          isLineNumberCol
                            ? ' w-10 text-stone-400 font-mono tabular-nums whitespace-nowrap'
                            : ''
                        }`}
                      >
                        {isRatingCol
                          ? renderEvaluationRatingCell(rawCell, compact)
                          : renderInlineMarkdown(rawCell, compact)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    if (trimmed.startsWith('#### ')) {
      blocks.push(
        <h4
          key={`h4-${blockKey++}`}
          className={
            compact
              ? 'text-[11px] font-display font-bold text-sky-300 uppercase tracking-wider mt-2.5 first:mt-0 mb-1'
              : 'text-sm font-display font-bold text-sky-300 uppercase tracking-wider mt-3.5 mb-1'
          }
        >
          {renderInlineMarkdown(trimmed.slice(5), compact)}
        </h4>
      );
      continue;
    }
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

function extractYouTubeEmbedUrl(url: string): string | null {
  if (!isSafeMarkdownUrl(url)) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?/ ]{11})/i
  );
  return match?.[1] ? `https://www.youtube-nocookie.com/embed/${match[1]}` : null;
}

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
 * **bold**, *italic*, ***bold italic***, __underline__, ___underline italic___,
 * ~~strikethrough~~, `code`, <t:UNIX:STYLE>, <@ID>, <@&ROLE_ID>, [link](url), and autolinks.
 */
function renderInlineMarkdown(
  text: string,
  compact = false,
  depth = 0
): React.ReactNode {
  if (!text || depth > 5) return text;

  // Ordered from highest precedence (code/timestamps/mentions/links) to formatting wrappers to bare URLs
  const pattern =
    /(`[^`]+`|<t:-?\d{1,13}(?::[tTdDfFR])?>|<@!?\d+>|<@&\d+>|\[(?:[^\[\]]|\[[^\]]*\])+\]\((?:[^()\s]+|\([^()\s]*\))+(?:\s+"[^"]*")?\)|<https?:\/\/[^>\s]+>|\*\*\*(.+?)\*\*\*|(?<!\w)___(?!\s)(.+?)(?<!\s)___(?!\w)|\*\*(.+?)\*\*|(?<!\w)__(?!\s)(.+?)(?<!\s)__(?!\w)|~~(.+?)~~|(?<!\*)\*(?!\s)([^*]+?)(?<!\s)\*(?!\*)|(?<!\w)_(?!\s)([^_]+?)(?<!\s)_(?!\w)|https?:\/\/[^\s<]+|<br\s*\/?>)/g;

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
    } else if (token.startsWith('<@') && token.endsWith('>')) {
      const parsedMention = parseDiscordMentionToken(token);
      if (parsedMention) {
        parts.push(
          <DiscordMentionBadge
            key={key}
            kind={parsedMention.kind}
            id={parsedMention.id}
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
    } else if (match[2] !== undefined) {
      parts.push(
        <strong key={key} className="font-semibold text-stone-100">
          <em className="italic">
            {renderInlineMarkdown(match[2], compact, depth + 1)}
          </em>
        </strong>
      );
    } else if (match[3] !== undefined) {
      parts.push(
        <u key={key} className="underline underline-offset-2 decoration-stone-400">
          <em className="italic text-stone-200">
            {renderInlineMarkdown(match[3], compact, depth + 1)}
          </em>
        </u>
      );
    } else if (match[4] !== undefined) {
      parts.push(
        <strong key={key} className="font-semibold text-stone-100">
          {renderInlineMarkdown(match[4], compact, depth + 1)}
        </strong>
      );
    } else if (match[5] !== undefined) {
      parts.push(
        <u key={key} className="underline underline-offset-2 decoration-stone-400">
          {renderInlineMarkdown(match[5], compact, depth + 1)}
        </u>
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
  return formatDiscordMentionsInText(
    formatDiscordTimestampsInText(markdown),
    getCachedMentionLookup()
  )
    .replace(/^```[^\n]*$/gm, '') // Remove code fence markers
    .replace(/^-#\s+/gm, '') // Remove subtext prefix
    .replace(/^#+\s+/gm, '') // Remove headers
    .replace(/^[-*+]\s+/gm, '') // Remove list bullets
    .replace(/^\d+\.\s+/gm, '') // Remove numbered lists
    .replace(/^>\s+/gm, '') // Remove blockquotes
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // [link](url) -> link
    .replace(/(\*\*|__|~~)(.*?)\1/g, '$2') // bold, underline, strikethrough
    .replace(/(\*|_)(.*?)\1/g, '$2') // italic
    .replace(/`([^`]+)`/g, '$1') // code
    .replace(/<[^>]+>/g, '') // html tags
    .replace(/\s+/g, ' ') // collapse whitespace
    .trim();
}
