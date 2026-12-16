import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CaretDown,
  Clock,
  Code,
  CodeBlock,
  Eye,
  LinkSimple,
  ListBullets,
  ListNumbers,
  PencilSimple,
  Quotes,
  TextB,
  TextHOne,
  TextHThree,
  TextHTwo,
  TextItalic,
  TextStrikethrough,
  TextSubscript,
  TextUnderline,
} from '@phosphor-icons/react';
import { DiscordTimestampPickerModal } from './DiscordTimestampPickerModal';
import { MarkdownViewer } from './MarkdownViewer';
import {
  DiscordTimestampStyle,
  findDiscordTimestampAtSelection,
} from '../utils/discordTimestamps';

export interface MarkdownEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  disabled?: boolean;
  required?: boolean;
  maxLength?: number;
  compactPreview?: boolean;
}

interface CodeLanguageOption {
  id: string;
  label: string;
  hint?: string;
  badge?: string;
}

const CODE_BLOCK_LANGUAGES: CodeLanguageOption[] = [
  { id: 'diff', label: 'Diff (Discord Colors)', hint: '+ add, - remove, ! warn', badge: 'DIFF' },
  { id: '', label: 'Plain Code Block', hint: 'No language highlight' },
  { id: 'lua', label: 'Lua', hint: 'DCS scripts & triggers' },
  { id: 'json', label: 'JSON', hint: 'Config & payloads' },
  { id: 'bash', label: 'Bash / Shell', hint: 'CLI & server commands' },
  { id: 'yaml', label: 'YAML', hint: 'Structured configs' },
  { id: 'ini', label: 'INI', hint: 'Mission & server INI' },
  { id: 'sql', label: 'SQL', hint: 'Queries' },
  { id: 'typescript', label: 'TypeScript', hint: 'TS / TSX' },
  { id: 'javascript', label: 'JavaScript', hint: 'JS / Node' },
  { id: 'php', label: 'PHP', hint: 'Laravel / PHP' },
  { id: 'xml', label: 'XML / HTML', hint: 'Markup' },
  { id: 'css', label: 'CSS', hint: 'Stylesheets' },
];

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write Discord-compatible Markdown...',
  minHeightClass = 'min-h-[130px]',
  disabled = false,
  required = false,
  maxLength,
  compactPreview = false,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const codeBlockBtnRef = useRef<HTMLButtonElement | null>(null);
  const codeMenuRef = useRef<HTMLDivElement | null>(null);

  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [codeMenuOpen, setCodeMenuOpen] = useState(false);
  const [codeMenuPos, setCodeMenuPos] = useState<{
    top: number;
    left: number;
    openUpwards: boolean;
  } | null>(null);

  const [timestampPickerOpen, setTimestampPickerOpen] = useState(false);
  const [timestampTargetRange, setTimestampTargetRange] = useState<{
    start: number;
    end: number;
    unixSeconds?: number;
    style?: DiscordTimestampStyle;
    isEditingExisting?: boolean;
  } | null>(null);

  const updateCodeMenuPosition = useCallback(() => {
    const btn = codeBlockBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 248;
    const estimatedHeight = 360;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpwards = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    const top = openUpwards ? rect.top - 6 : rect.bottom + 6;
    setCodeMenuPos({ top, left, openUpwards });
  }, []);

  useEffect(() => {
    if (!codeMenuOpen) return;
    updateCodeMenuPosition();

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        codeBlockBtnRef.current?.contains(target) ||
        codeMenuRef.current?.contains(target)
      ) {
        return;
      }
      setCodeMenuOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setCodeMenuOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      setCodeMenuOpen(false);
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [codeMenuOpen, updateCodeMenuPosition]);

  const wrapSelection = (before: string, after = before, fallback = 'text') => {
    if (disabled) return;
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const toggleLinePrefix = (prefix: string, fallback: string) => {
    if (disabled) return;
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const nextNewline = value.indexOf('\n', end);
    const lineEnd = nextNewline === -1 ? value.length : nextNewline;

    const selectedBlock = value.slice(lineStart, lineEnd);
    const lines = (selectedBlock || fallback).split('\n');
    const headingOrSubtextRegex = /^(#{1,3}|-#)\s+/;

    const allAlreadyPrefixed =
      selectedBlock.length > 0 && lines.every((line) => line.startsWith(prefix));

    const transformed = lines
      .map((line) => {
        if (allAlreadyPrefixed) {
          return line.slice(prefix.length);
        }
        const stripped = line.replace(headingOrSubtextRegex, '');
        return `${prefix}${stripped}`;
      })
      .join('\n');

    const next = value.slice(0, lineStart) + transformed + value.slice(lineEnd);
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + transformed.length);
    });
  };

  const prefixLines = (mode: 'bullet' | 'ordered' | 'quote') => {
    if (disabled) return;
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const selectedBlock = value.slice(lineStart, end) || (mode === 'quote' ? 'Quote' : 'item');
    const transformed = selectedBlock
      .split('\n')
      .map((line, idx) => {
        if (mode === 'ordered') return `${idx + 1}. ${line}`;
        if (mode === 'quote') return `> ${line}`;
        return `- ${line}`;
      })
      .join('\n');
    const next = value.slice(0, lineStart) + transformed + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + transformed.length);
    });
  };

  const insertLink = () => {
    if (disabled) return;
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);

    if (/^https?:\/\/\S+$/i.test(selected.trim())) {
      const url = selected.trim();
      const label = 'link text';
      const insertion = `[${label}](${url})`;
      const next = value.slice(0, start) + insertion + value.slice(end);
      onChange(next);
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + 1, start + 1 + label.length);
      });
      return;
    }

    const label = selected || 'link text';
    const placeholderUrl = 'https://';
    const insertion = `[${label}](${placeholderUrl})`;
    const next = value.slice(0, start) + insertion + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const urlStart = start + label.length + 3;
      el.setSelectionRange(urlStart, urlStart + placeholderUrl.length);
    });
  };

  const insertCodeBlock = (lang: string) => {
    setCodeMenuOpen(false);
    if (disabled) return;
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const defaultBody =
      lang === 'diff'
        ? '+ Added / confirmed item\n- Removed / lost item\n! Warning or caution note'
        : 'code here';
    const body = selected || defaultBody;

    const needsLeadingNewline = start > 0 && value[start - 1] !== '\n';
    const needsTrailingNewline = end < value.length && value[end] !== '\n';
    const lead = needsLeadingNewline ? '\n' : '';
    const trail = needsTrailingNewline ? '\n' : '';

    const openFence = `\`\`\`${lang}\n`;
    const closeFence = '\n```';
    const insertion = `${lead}${openFence}${body}${closeFence}${trail}`;
    const next = value.slice(0, start) + insertion + value.slice(end);
    onChange(next);

    window.requestAnimationFrame(() => {
      el.focus();
      const bodyStart = start + lead.length + openFence.length;
      el.setSelectionRange(bodyStart, bodyStart + body.length);
    });
  };

  const openTimestampPicker = () => {
    if (disabled) return;
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const existing = findDiscordTimestampAtSelection(value, start, end);

    if (existing) {
      setTimestampTargetRange({
        start: existing.start,
        end: existing.end,
        unixSeconds: existing.parsed.unixSeconds,
        style: existing.parsed.style,
        isEditingExisting: true,
      });
    } else {
      setTimestampTargetRange({
        start,
        end,
        isEditingExisting: false,
      });
    }
    setTimestampPickerOpen(true);
  };

  const handleInsertTimestamp = (tag: string) => {
    const el = textareaRef.current;
    const target = timestampTargetRange;
    if (!target) {
      onChange(value ? `${value} ${tag}` : tag);
      setTimestampPickerOpen(false);
      return;
    }

    const next = value.slice(0, target.start) + tag + value.slice(target.end);
    const nextCaret = target.start + tag.length;
    onChange(next);
    setTimestampPickerOpen(false);
    setTimestampTargetRange(null);

    window.requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      wrapSelection('**', '**', 'bold');
    } else if (key === 'i') {
      e.preventDefault();
      wrapSelection('*', '*', 'italic');
    } else if (key === 'u') {
      e.preventDefault();
      wrapSelection('__', '__', 'underlined');
    } else if (key === 'k') {
      e.preventDefault();
      insertLink();
    } else if (key === 'e') {
      e.preventDefault();
      wrapSelection('`', '`', 'code');
    }
  };

  const toolbarBtn =
    'p-1.5 rounded-lg text-stone-400 hover:text-emerald-300 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none';

  return (
    <div className="rounded-xl bg-stone-950 border border-stone-800 focus-within:border-emerald-500/50 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1.5 border-b border-stone-800/90 bg-stone-900/80">
        <div className="flex flex-wrap items-center gap-0.5">
          {tab === 'write' ? (
            <>
              {/* Text Emphasis */}
              <button
                type="button"
                disabled={disabled}
                onClick={() => wrapSelection('**', '**', 'bold')}
                title="Bold (**text**) — Ctrl+B"
                className={toolbarBtn}
              >
                <TextB className="w-3.5 h-3.5" weight="bold" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => wrapSelection('*', '*', 'italic')}
                title="Italic (*text*) — Ctrl+I"
                className={toolbarBtn}
              >
                <TextItalic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => wrapSelection('__', '__', 'underlined')}
                title="Underline (__text__) — Ctrl+U"
                className={toolbarBtn}
              >
                <TextUnderline className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => wrapSelection('~~', '~~', 'strikethrough')}
                title="Strikethrough (~~text~~)"
                className={toolbarBtn}
              >
                <TextStrikethrough className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-stone-800 mx-0.5" />

              {/* Headings & Discord Subtext */}
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleLinePrefix('# ', 'Heading 1')}
                title="Heading 1 (# )"
                className={toolbarBtn}
              >
                <TextHOne className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleLinePrefix('## ', 'Heading 2')}
                title="Heading 2 (## )"
                className={toolbarBtn}
              >
                <TextHTwo className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleLinePrefix('### ', 'Heading 3')}
                title="Heading 3 (### )"
                className={toolbarBtn}
              >
                <TextHThree className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleLinePrefix('-# ', 'Subtext note')}
                title="Subtext (-# Discord small text)"
                className={toolbarBtn}
              >
                <TextSubscript className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-stone-800 mx-0.5" />

              {/* Lists & Quote */}
              <button
                type="button"
                disabled={disabled}
                onClick={() => prefixLines('bullet')}
                title="Unordered List (- )"
                className={toolbarBtn}
              >
                <ListBullets className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => prefixLines('ordered')}
                title="Ordered List (1. )"
                className={toolbarBtn}
              >
                <ListNumbers className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => prefixLines('quote')}
                title="Quote (> )"
                className={toolbarBtn}
              >
                <Quotes className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-stone-800 mx-0.5" />

              {/* Code, Block Code & Link */}
              <button
                type="button"
                disabled={disabled}
                onClick={() => wrapSelection('`', '`', 'code')}
                title="Inline Code (`code`) — Ctrl+E"
                className={toolbarBtn}
              >
                <Code className="w-3.5 h-3.5" />
              </button>
              <button
                ref={codeBlockBtnRef}
                type="button"
                disabled={disabled}
                onClick={() => setCodeMenuOpen((prev) => !prev)}
                title="Block Code (Diff / Highlighted Languages)"
                aria-expanded={codeMenuOpen}
                aria-haspopup="menu"
                className={`${toolbarBtn} inline-flex items-center gap-0.5 ${
                  codeMenuOpen ? 'bg-stone-800 text-emerald-300' : ''
                }`}
              >
                <CodeBlock className="w-3.5 h-3.5" />
                <CaretDown className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={insertLink}
                title="Link ([text](url)) — Ctrl+K"
                className={toolbarBtn}
              >
                <LinkSimple className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-stone-800 mx-0.5" />

              {/* Discord Timestamp */}
              <button
                type="button"
                disabled={disabled}
                onClick={openTimestampPicker}
                title="Insert or edit Discord Timestamp (<t:UNIX:STYLE>)"
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Timestamp</span>
              </button>
            </>
          ) : (
            <span className="px-2 text-[11px] font-semibold text-emerald-300">
              Markdown Preview (Discord-compatible)
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 bg-stone-950 p-0.5 rounded-lg border border-stone-800 text-[11px]">
          <button
            type="button"
            onClick={() => {
              setCodeMenuOpen(false);
              setTab('write');
            }}
            className={`px-2 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
              tab === 'write'
                ? 'bg-emerald-500 text-stone-950 font-bold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <PencilSimple className="w-3 h-3" />
            <span>Write</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCodeMenuOpen(false);
              setTab('preview');
            }}
            className={`px-2 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
              tab === 'preview'
                ? 'bg-emerald-500 text-stone-950 font-bold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {tab === 'write' ? (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleTextareaKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          maxLength={maxLength}
          className={`w-full ${minHeightClass} p-3 bg-stone-950 text-xs font-mono text-stone-100 placeholder:text-stone-500 focus:outline-none resize-y disabled:opacity-60`}
        />
      ) : (
        <div className={`${minHeightClass} p-3 bg-stone-950/70 max-h-72 overflow-y-auto text-xs`}>
          {value.trim() ? (
            <MarkdownViewer content={value} compact={compactPreview} />
          ) : (
            <p className="text-stone-500 italic">Nothing to preview yet.</p>
          )}
        </div>
      )}

      {codeMenuOpen &&
        codeMenuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={codeMenuRef}
            role="menu"
            style={{
              top: codeMenuPos.top,
              left: codeMenuPos.left,
              transform: codeMenuPos.openUpwards ? 'translateY(-100%)' : undefined,
            }}
            className="fixed z-[1650] w-[248px] max-h-[340px] overflow-y-auto rounded-xl bg-stone-900 border border-stone-700 shadow-2xl p-1.5 space-y-0.5 text-stone-200"
          >
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400 border-b border-stone-800 mb-1">
              Insert Block Code
            </div>
            {CODE_BLOCK_LANGUAGES.map((opt) => (
              <button
                key={opt.id || 'plain'}
                type="button"
                role="menuitem"
                onClick={() => insertCodeBlock(opt.id)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-stone-800/90 flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-stone-100 flex items-center gap-1.5">
                    <span className="truncate">{opt.label}</span>
                  </div>
                  {opt.hint && (
                    <div className="text-[10px] text-stone-400 truncate">{opt.hint}</div>
                  )}
                </div>
                {opt.badge ? (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[10px] font-bold shrink-0">
                    {opt.badge}
                  </span>
                ) : opt.id ? (
                  <span className="font-mono text-[10px] text-stone-500 shrink-0">{opt.id}</span>
                ) : null}
              </button>
            ))}
          </div>,
          document.body
        )}

      <DiscordTimestampPickerModal
        isOpen={timestampPickerOpen}
        onClose={() => {
          setTimestampPickerOpen(false);
          setTimestampTargetRange(null);
        }}
        onInsert={handleInsertTimestamp}
        initialUnixSeconds={timestampTargetRange?.unixSeconds}
        initialStyle={timestampTargetRange?.style}
        isEditingExisting={Boolean(timestampTargetRange?.isEditingExisting)}
      />
    </div>
  );
};
