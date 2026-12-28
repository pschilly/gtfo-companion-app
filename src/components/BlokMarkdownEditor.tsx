import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Blok, OutputBlockData, OutputData, ToolConstructable } from '@bloklabs/core';
import { markdownToBlocks } from '@bloklabs/core/markdown';
import {
  Callout,
  Code,
  Columns,
  Divider,
  Embed,
  Header,
  Image as BlokImage,
  List,
  Paragraph,
  Quote,
  Table,
  Tabs,
  Toggle,
  Video as BlokVideo,
} from '@bloklabs/core/tools';
import { BlokEditor, useBlokHandle } from '@bloklabs/react';
import {
  AirplaneTilt,
  At,
  ChatText,
  Clock,
  Code as CodeIcon,
  GraduationCap,
  MagnifyingGlass,
  Shield,
  User,
  UsersThree,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { ensureMentionCatalogLoaded, useMentionCatalog } from '../services/mentionService';
import { filterMentionOptions, MentionCategory, MentionOption } from '../utils/discordMentions';
import { DiscordTimestampPickerModal } from './DiscordTimestampPickerModal';
import {
  MarkdownEditor,
  MarkdownEditorMediaConfig,
  MarkdownEditorSelectionAnchor,
} from './MarkdownEditor';

export interface BlokMarkdownEditorProps {
  /** Stable key identifying the document/page being edited (forces clean re-seed when switching pages). */
  documentKey?: string | number;
  value: string;
  onChange: (markdown: string) => void;
  /** Optional native Blok JSON (source of truth for lossless Callout, Toggle, Columns, Tabs, Image markup). */
  jsonValue?: Record<string, unknown> | null;
  onChangeJson?: (json: Record<string, unknown>) => void;
  placeholder?: string;
  minHeightClass?: string;
  readOnly?: boolean;
  media?: MarkdownEditorMediaConfig;
  onCommentSelection?: (anchor: MarkdownEditorSelectionAnchor) => void;
  /** Optional extra Blok tools to merge in for future sections. */
  extraTools?: Record<string, ToolConstructable | { class: ToolConstructable; config?: Record<string, unknown> }>;
  /** Hide the raw Markdown toggle if a section should be Visual-only. */
  allowRawToggle?: boolean;
}

const MENTION_TABS: ReadonlyArray<{ id: 'all' | MentionCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'group', label: 'Groups' },
  { id: 'squadron', label: 'Squadrons' },
  { id: 'airframe', label: 'Airframes' },
  { id: 'qualification', label: 'Quals' },
  { id: 'user', label: 'Users' },
];

function renderMentionIcon(category: MentionCategory): React.ReactNode {
  switch (category) {
    case 'group':
      return <UsersThree className="w-3.5 h-3.5 text-emerald-300" />;
    case 'squadron':
      return <Shield className="w-3.5 h-3.5 text-amber-300" />;
    case 'airframe':
      return <AirplaneTilt className="w-3.5 h-3.5 text-cyan-300" />;
    case 'qualification':
      return <GraduationCap className="w-3.5 h-3.5 text-violet-300" />;
    default:
      return <User className="w-3.5 h-3.5 text-sky-300" />;
  }
}

function parseImageAltMeta(rawAlt: string): {
  alt: string;
  widthPercent: number;
  alignment: 'left' | 'center' | 'right';
} {
  const parts = rawAlt.split('|');
  let alt = parts[0]?.trim() || '';
  let widthPercent = 100;
  let alignment: 'left' | 'center' | 'right' = 'center';

  for (let i = 1; i < parts.length; i++) {
    const part = parts[i].trim();
    const wMatch = part.match(/^w=(\d{1,3})$/i);
    const aMatch = part.match(/^align=(left|center|right)$/i);
    if (wMatch) {
      widthPercent = Math.max(15, Math.min(100, Number(wMatch[1])));
    } else if (aMatch) {
      alignment = aMatch[1].toLowerCase() as 'left' | 'center' | 'right';
    } else if (part) {
      alt = alt ? `${alt} | ${part}` : part;
    }
  }

  return { alt, widthPercent, alignment };
}

function extractYouTubeEmbedUrl(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?/ ]{11})/i
  );
  return match?.[1] ? `https://www.youtube-nocookie.com/embed/${match[1]}` : null;
}

/**
 * Convert GTFO Markdown (including custom ::video, ::youtube, and sized ![alt|w=..|align=..](url))
 * into Blok OutputData blocks without losing Discord tokens (<t:...>, <@...>).
 */
async function importGtfoMarkdownToBlok(md: string): Promise<OutputData> {
  const trimmed = (md || '').trim();
  if (!trimmed) {
    return { blocks: [] };
  }

  const placeholders = new Map<string, OutputBlockData>();
  let idx = 0;

  // Replace standalone custom directives with unique tokens before Blok markdown parsing
  const preprocessed = trimmed
    .split('\n')
    .map((line) => {
      const t = line.trim();

      const ytMatch = t.match(/^::youtube\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (ytMatch) {
        const caption = ytMatch[1].trim();
        const url = ytMatch[2].trim();
        const embedUrl = extractYouTubeEmbedUrl(url);
        const token = `GTFOBLOKPLACEHOLDER${idx++}END`;
        placeholders.set(token, {
          type: 'embed',
          data: {
            service: embedUrl ? 'youtube' : 'link',
            source: url,
            embed: embedUrl || url,
            caption,
          },
        });
        return `\n${token}\n`;
      }

      const vidMatch = t.match(/^::video\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (vidMatch) {
        const token = `GTFOBLOKPLACEHOLDER${idx++}END`;
        placeholders.set(token, {
          type: 'video',
          data: {
            url: vidMatch[2].trim(),
            caption: vidMatch[1].trim(),
            width: 100,
            alignment: 'center',
          },
        });
        return `\n${token}\n`;
      }

      const imgMatch = t.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (imgMatch && imgMatch[1].includes('|')) {
        const meta = parseImageAltMeta(imgMatch[1]);
        const token = `GTFOBLOKPLACEHOLDER${idx++}END`;
        placeholders.set(token, {
          type: 'image',
          data: {
            url: imgMatch[2].trim(),
            caption: meta.alt,
            width: meta.widthPercent,
            alignment: meta.alignment,
          },
        });
        return `\n${token}\n`;
      }

      return line;
    })
    .join('\n');

  let blocks: OutputBlockData[] = [];
  try {
    blocks = await markdownToBlocks(preprocessed);
  } catch {
    blocks = [
      {
        type: 'paragraph',
        data: { text: trimmed },
      },
    ];
  }

  const hydrated: OutputBlockData[] = blocks.map((block) => {
    if (block.type === 'paragraph') {
      const text = richTextToMarkdown((block.data as { text?: unknown })?.text).trim();
      const replacement = placeholders.get(text);
      if (replacement) {
        return replacement;
      }
    }
    return block;
  });

  return { blocks: hydrated };
}

/**
 * Convert a Blok RichText segment array (or plain HTML string) cleanly to GTFO inline Markdown.
 * Prevents any "[object Object]" serialization from Blok v3 RichText outputs.
 */
function richTextToMarkdown(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return stripHtmlToInlineMarkdown(value);
  if (Array.isArray(value)) {
    return value
      .map((seg) => {
        if (typeof seg === 'string') return seg;
        if (!seg || typeof seg !== 'object') return '';
        const s = seg as {
          text?: unknown;
          embed?: { equation?: { expression?: string }; html?: string };
          marks?: {
            bold?: boolean;
            italic?: boolean;
            underline?: boolean;
            strikethrough?: boolean;
            code?: boolean;
            link?: { href?: string };
          };
        };

        if (s.embed) {
          if (s.embed.equation?.expression) {
            return `$${s.embed.equation.expression}$`;
          }
          if (typeof s.embed.html === 'string') {
            return stripHtmlToInlineMarkdown(s.embed.html);
          }
          return '';
        }

        let out = typeof s.text === 'string' ? s.text : '';
        if (!out) return '';
        const m = s.marks;
        if (!m) return out;
        if (m.code) out = `\`${out}\``;
        if (m.link?.href) out = `[${out}](${m.link.href})`;
        if (m.bold) out = `**${out}**`;
        if (m.italic) out = `*${out}*`;
        if (m.underline) out = `__${out}__`;
        if (m.strikethrough) out = `~~${out}~~`;
        return out;
      })
      .join('');
  }
  return '';
}

/**
 * Serialize Blok OutputData back into clean GTFO Markdown, preserving:
 * - Image width, alignment, and caption (![caption|w=50|align=left](url))
 * - Uploaded videos (::video[caption](url))
 * - YouTube embeds (::youtube[caption](url))
 * - Standard headings, lists, quotes, code, dividers, tables
 * - Discord mentions (<@ID>, <@&ROLE_ID>) & timestamps (<t:UNIX:STYLE>)
 */
async function exportBlokToGtfoMarkdown(editor: Blok): Promise<string> {
  const saved = await editor.save();
  const blocks = saved?.blocks || [];
  if (blocks.length === 0) return '';

  // For rich/custom blocks, emit exact GTFO directives; delegate everything else to Blok's markdown exporter
  const lines: string[] = [];

  for (const block of blocks) {
    const data = (block.data || {}) as Record<string, unknown>;

    if (block.type === 'image') {
      const url = String(data.url || (data.file as { url?: string } | undefined)?.url || '').trim();
      if (!url) continue;
      const caption = richTextToMarkdown(data.caption).replace(/\|/g, ' ').trim();
      const width = typeof data.width === 'number' ? Math.round(data.width) : 100;
      const align = String(data.alignment || 'center').toLowerCase();
      const parts = [caption];
      if (width > 0 && width < 100) parts.push(`w=${width}`);
      if (align === 'left' || align === 'right') parts.push(`align=${align}`);
      const altStr = parts.filter((p, i) => i === 0 || Boolean(p)).join('|');
      lines.push(`![${altStr}](${url})`);
      continue;
    }

    if (block.type === 'video') {
      const url = String(data.url || '').trim();
      if (!url) continue;
      const caption = richTextToMarkdown(data.caption).trim();
      lines.push(`::video[${caption}](${url})`);
      continue;
    }

    if (block.type === 'embed') {
      const source = String(data.source || data.embed || '').trim();
      if (!source) continue;
      const caption = richTextToMarkdown(data.caption).trim();
      if (extractYouTubeEmbedUrl(source)) {
        lines.push(`::youtube[${caption}](${source})`);
      } else {
        lines.push(caption ? `[${caption}](${source})` : source);
      }
      continue;
    }

    if (block.type === 'header') {
      const level = Math.max(1, Math.min(6, Number(data.level || 2)));
      const text = richTextToMarkdown(data.text);
      lines.push(`${'#'.repeat(level)} ${text}`);
      continue;
    }

    if (block.type === 'paragraph') {
      const text = richTextToMarkdown(data.text);
      lines.push(text);
      continue;
    }

    if (block.type === 'quote') {
      const text = richTextToMarkdown(data.text);
      lines.push(
        text
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')
      );
      continue;
    }

    if (block.type === 'code') {
      const code = typeof data.code === 'string' ? data.code : richTextToMarkdown(data.code);
      const lang = String(data.language || '').trim();
      lines.push(`\`\`\`${lang}\n${code}\n\`\`\``);
      continue;
    }

    if (block.type === 'delimiter' || block.type === 'divider') {
      lines.push('---');
      continue;
    }

    if (block.type === 'list') {
      const style = String(data.style || 'unordered');
      const depth = Math.max(0, Number(data.depth || 0));
      const indent = '  '.repeat(depth);
      if (Array.isArray(data.items) && data.items.length > 0) {
        const itemLines = data.items.map((item, i) => {
          const rawText =
            typeof item === 'string' || Array.isArray(item)
              ? item
              : (item as { content?: unknown; text?: unknown })?.content ??
                (item as { text?: unknown })?.text ??
                '';
          const clean = richTextToMarkdown(rawText);
          return style === 'ordered' ? `${indent}${i + 1}. ${clean}` : `${indent}- ${clean}`;
        });
        lines.push(itemLines.join('\n'));
      } else {
        const clean = richTextToMarkdown(data.text);
        if (style === 'ordered') {
          lines.push(`${indent}${Number(data.start || 1)}. ${clean}`);
        } else if (style === 'checklist') {
          lines.push(`${indent}- [${data.checked ? 'x' : ' '}] ${clean}`);
        } else {
          lines.push(`${indent}- ${clean}`);
        }
      }
      continue;
    }

    if (block.type === 'table') {
      const content = Array.isArray(data.content) ? (data.content as unknown[][]) : [];
      if (content.length > 0) {
        const fmtRow = (row: unknown[]) =>
          `| ${row.map((cell) => richTextToMarkdown(cell).replace(/\|/g, '\\|')).join(' | ')} |`;
        lines.push(fmtRow(content[0]));
        lines.push(`| ${content[0].map(() => '---').join(' | ')} |`);
        for (let r = 1; r < content.length; r++) {
          lines.push(fmtRow(content[r]));
        }
      }
      continue;
    }

    // Fallback for any other block (callout, toggle, etc.): keep text if present
    if (data.text !== undefined && data.text !== null) {
      const txt = richTextToMarkdown(data.text).trim();
      if (txt) {
        lines.push(txt);
      }
    }
  }

  return lines.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

function stripHtmlToInlineMarkdown(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<(b|strong)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(i|em)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<(s|del|strike)[^>]*>([\s\S]*?)<\/\1>/gi, '~~$2~~')
    .replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, '__$1__')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"');
}

export const BlokMarkdownEditor: React.FC<BlokMarkdownEditorProps> = ({
  documentKey = 'default',
  value,
  onChange,
  jsonValue = null,
  onChangeJson,
  placeholder = 'Type "/" for blocks (Headings, Images, Videos, Tables, Callouts, YouTube)...',
  minHeightClass = 'min-h-[340px]',
  readOnly = false,
  media,
  onCommentSelection,
  extraTools,
  allowRawToggle = true,
}) => {
  const { settings, userSession } = useApp();
  const portalBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const portalToken = userSession?.accessToken;

  const blok = useBlokHandle();
  const [mode, setMode] = useState<'visual' | 'raw'>('visual');
  const [initialData, setInitialData] = useState<OutputData | null>(null);
  const lastSeededKeyRef = useRef<string | null>(null);
  const lastEmittedMarkdownRef = useRef<string>(value);
  const saveTimerRef = useRef<number | null>(null);

  // Mention picker state
  const { catalog: mentionCatalog, loaded: mentionLoaded } = useMentionCatalog();
  const mentionBtnRef = useRef<HTMLButtonElement | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionPos, setMentionPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionCategory, setMentionCategory] = useState<'all' | MentionCategory>('all');

  // Timestamp picker state
  const [timestampOpen, setTimestampOpen] = useState(false);

  // Seed Blok blocks whenever the document/page identity changes
  useEffect(() => {
    const key = String(documentKey);
    if (lastSeededKeyRef.current === key && initialData !== null) {
      return;
    }

    let cancelled = false;
    lastSeededKeyRef.current = key;
    lastEmittedMarkdownRef.current = value;

    const hasNativeJson =
      jsonValue &&
      typeof jsonValue === 'object' &&
      Array.isArray((jsonValue as { blocks?: unknown }).blocks) &&
      ((jsonValue as { blocks: unknown[] }).blocks.length > 0 || !value.trim());

    if (hasNativeJson) {
      const data = jsonValue as unknown as OutputData;
      setInitialData(data);
      return;
    }

    void importGtfoMarkdownToBlok(value).then((data) => {
      if (!cancelled) {
        setInitialData(data);
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentKey]);

  const flushExport = useCallback(async () => {
    const editor = blok.current;
    if (!editor) return;
    try {
      if (onChangeJson) {
        const saved = await editor.save();
        if (saved) {
          onChangeJson(saved as unknown as Record<string, unknown>);
        }
      }
      const md = await exportBlokToGtfoMarkdown(editor);
      if (md !== lastEmittedMarkdownRef.current) {
        lastEmittedMarkdownRef.current = md;
        onChange(md);
      }
    } catch {
      // ignore transient save errors while typing
    }
  }, [blok, onChange, onChangeJson]);

  const handleEditorChange = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void flushExport();
    }, 250);
  }, [flushExport]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const tools = useMemo(() => {
    const base: Record<string, unknown> = {
      paragraph: Paragraph,
      header: Header,
      list: List,
      table: Table,
      toggle: Toggle,
      callout: Callout,
      quote: Quote,
      code: Code,
      divider: Divider,
      embed: Embed,
      columns: Columns,
      tabs: Tabs,
      image: {
        class: BlokImage,
        config: {
          uploader: media?.onUploadImage
            ? {
                uploadByFile: async (file: File) => {
                  const res = await media.onUploadImage!(file);
                  return { url: res.url, fileName: res.original_name || file.name };
                },
              }
            : undefined,
        },
      },
      video: {
        class: BlokVideo,
        config: {
          uploader: media?.onUploadVideo
            ? {
                uploadByFile: async (file: File) => {
                  const res = await media.onUploadVideo!(file);
                  return { url: res.url, fileName: res.original_name || file.name };
                },
              }
            : undefined,
        },
      },
    };

    return {
      ...base,
      ...(extraTools || {}),
    } as Record<string, ToolConstructable>;
  }, [media, extraTools]);

  const insertTokenIntoActiveBlock = useCallback(
    (token: string) => {
      const editor = blok.current;
      if (!editor) {
        onChange(value ? `${value} ${token}` : token);
        return;
      }

      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const anchorNode = sel.anchorNode;
        const insideEditor =
          anchorNode &&
          (anchorNode instanceof Element ? anchorNode : anchorNode.parentElement)?.closest(
            '.blok-editor-host'
          );
        if (insideEditor) {
          range.deleteContents();
          const textNode = document.createTextNode(token);
          range.insertNode(textNode);
          range.setStartAfter(textNode);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          handleEditorChange();
          return;
        }
      }

      void editor.blocks.insert('paragraph', { text: token });
      handleEditorChange();
    },
    [blok, handleEditorChange, onChange, value]
  );

  const openMentionPicker = () => {
    const rect = mentionBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setMentionPos({
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 320)),
      });
    }
    setMentionOpen((prev) => !prev);
    if (!mentionLoaded) {
      void ensureMentionCatalogLoaded(portalBaseUrl, portalToken);
    }
  };

  const filteredMentions = useMemo<MentionOption[]>(() => {
    return filterMentionOptions(mentionCatalog, mentionSearch, mentionCategory);
  }, [mentionCatalog, mentionSearch, mentionCategory]);

  const handleCommentFromSelection = () => {
    if (!onCommentSelection) return;
    const quote = (window.getSelection()?.toString() || '').trim();
    const start = quote ? Math.max(0, value.indexOf(quote)) : 0;
    const end = quote ? start + quote.length : 0;
    const line = start > 0 ? value.slice(0, start).split('\n').length : 1;
    onCommentSelection({ quote, start, end, line });
  };

  const switchMode = async (next: 'visual' | 'raw') => {
    if (next === mode) return;
    if (next === 'raw') {
      await flushExport();
      setMode('raw');
    } else {
      const data = await importGtfoMarkdownToBlok(value);
      setInitialData(data);
      setMode('visual');
      if (blok.current && typeof blok.current.render === 'function') {
        await blok.current.render(data);
      }
    }
  };

  return (
    <div className="rounded-xl bg-stone-950 border border-stone-800 focus-within:border-amber-500/50 overflow-hidden">
      {/* Compact Helper Toolbar preserving GTFO Mentions, Timestamps, YouTube & Comments */}
      {!readOnly && (
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-stone-800 bg-stone-900/90">
        <div className="flex flex-wrap items-center gap-1.5">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => setTimestampOpen(true)}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 inline-flex items-center gap-1 cursor-pointer"
                title="Insert Discord Timestamp (<t:UNIX:STYLE>)"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Timestamp</span>
              </button>

              <button
                ref={mentionBtnRef}
                type="button"
                onClick={openMentionPicker}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 inline-flex items-center gap-1 cursor-pointer"
                title="Insert Discord Mention (@Users, Squadrons, Airframes, Quals, Groups)"
              >
                <At className="w-3.5 h-3.5" weight="bold" />
                <span>Mention</span>
              </button>

              {onCommentSelection && (
                <button
                  type="button"
                  onClick={handleCommentFromSelection}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 inline-flex items-center gap-1 cursor-pointer"
                  title="Comment on highlighted text"
                >
                  <ChatText className="w-3.5 h-3.5" />
                  <span>Comment</span>
                </button>
              )}
            </>
          )}
        </div>

        {allowRawToggle && (
          <div className="flex items-center gap-1 bg-stone-950 p-0.5 rounded-lg border border-stone-800 text-[11px]">
            <button
              type="button"
              onClick={() => void switchMode('visual')}
              className={`px-2 py-0.5 rounded-md cursor-pointer ${
                mode === 'visual'
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Visual
            </button>
            <button
              type="button"
              onClick={() => void switchMode('raw')}
              className={`px-2 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                mode === 'raw'
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <CodeIcon className="w-3 h-3" />
              <span>Markdown</span>
            </button>
          </div>
        )}
      </div>
      )}

      {mode === 'visual' ? (
        <div className={`blok-editor-host w-full ${minHeightClass} p-4 bg-stone-950 text-stone-100`}>
          {initialData ? (
            <BlokEditor
              key={`${String(documentKey)}-${mode}`}
              ref={blok.ref}
              deps={[documentKey]}
              tools={tools}
              data={initialData}
              theme="dark"
              width="full"
              readOnly={readOnly}
              placeholder={placeholder}
              onChange={handleEditorChange}
            />
          ) : (
            <div className="text-xs text-stone-500 italic py-4">Loading editor…</div>
          )}
        </div>
      ) : (
        <MarkdownEditor
          value={value}
          onChange={onChange}
          minHeightClass={minHeightClass}
          disabled={readOnly}
          media={media}
          onCommentSelection={onCommentSelection}
          placeholder={placeholder}
        />
      )}

      {/* Mention Picker Portal */}
      {mentionOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{ position: 'fixed', top: mentionPos.top, left: mentionPos.left, zIndex: 9999 }}
            className="w-80 rounded-xl bg-stone-900 border border-stone-700 shadow-2xl overflow-hidden"
          >
            <div className="p-2 border-b border-stone-800 space-y-2">
              <div className="relative">
                <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={mentionSearch}
                  onChange={(e) => setMentionSearch(e.target.value)}
                  placeholder="Search @users, squadrons, airframes..."
                  className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-sky-500/60"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {MENTION_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMentionCategory(t.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                      mentionCategory === t.id
                        ? 'bg-sky-500 text-stone-950'
                        : 'bg-stone-800 text-stone-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-56 overflow-y-auto p-1 space-y-0.5">
              {filteredMentions.length === 0 ? (
                <div className="text-xs text-stone-500 text-center py-4">No matches</div>
              ) : (
                filteredMentions.slice(0, 40).map((opt) => (
                  <button
                    key={`${opt.category}-${opt.id}`}
                    type="button"
                    onClick={() => {
                      insertTokenIntoActiveBlock(opt.token);
                      setMentionOpen(false);
                      setMentionSearch('');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg hover:bg-stone-800 text-left flex items-center gap-2 text-xs text-stone-200 cursor-pointer"
                  >
                    {renderMentionIcon(opt.category)}
                    <span className="truncate font-semibold">{opt.label}</span>
                  </button>
                ))
              )}
            </div>
            <div className="px-2 py-1 border-t border-stone-800 flex justify-end">
              <button
                type="button"
                onClick={() => setMentionOpen(false)}
                className="text-[10px] text-stone-400 hover:text-stone-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Discord Timestamp Picker */}
      <DiscordTimestampPickerModal
        isOpen={timestampOpen}
        onClose={() => setTimestampOpen(false)}
        onInsert={(timestampMarkdown: string) => {
          insertTokenIntoActiveBlock(timestampMarkdown);
          setTimestampOpen(false);
        }}
      />
    </div>
  );
};
