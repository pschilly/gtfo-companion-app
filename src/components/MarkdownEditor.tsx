import React, { useRef, useState } from 'react';
import {
  Code,
  Eye,
  LinkSimple,
  ListBullets,
  ListNumbers,
  PencilSimple,
  Quotes,
  TextB,
  TextHTwo,
  TextItalic,
} from '@phosphor-icons/react';
import { MarkdownViewer } from './MarkdownViewer';

interface MarkdownEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  minHeightClass?: string;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write Discord-compatible Markdown...',
  minHeightClass = 'min-h-[130px]',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [tab, setTab] = useState<'write' | 'preview'>('write');

  const wrapSelection = (before: string, after = before, fallback = 'text') => {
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

  const prefixLines = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const selectedBlock = value.slice(lineStart, end) || 'item';
    const transformed = selectedBlock
      .split('\n')
      .map((line) => `${prefix}${line}`)
      .join('\n');
    const next = value.slice(0, lineStart) + transformed + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + transformed.length);
    });
  };

  const toolbarBtn =
    'p-1.5 rounded-lg text-stone-400 hover:text-emerald-300 hover:bg-stone-800 transition-colors cursor-pointer';

  return (
    <div className="rounded-xl bg-stone-950 border border-stone-800 focus-within:border-emerald-500/50 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1.5 border-b border-stone-800/90 bg-stone-900/80">
        <div className="flex flex-wrap items-center gap-0.5">
          {tab === 'write' ? (
            <>
              <button
                type="button"
                onClick={() => wrapSelection('**', '**', 'bold')}
                title="Bold (**text**)"
                className={toolbarBtn}
              >
                <TextB className="w-3.5 h-3.5" weight="bold" />
              </button>
              <button
                type="button"
                onClick={() => wrapSelection('*', '*', 'italic')}
                title="Italic (*text*)"
                className={toolbarBtn}
              >
                <TextItalic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => prefixLines('## ')}
                title="Heading (## )"
                className={toolbarBtn}
              >
                <TextHTwo className="w-3.5 h-3.5" />
              </button>
              <span className="w-px h-4 bg-stone-800 mx-1" />
              <button
                type="button"
                onClick={() => prefixLines('- ')}
                title="Bullet List"
                className={toolbarBtn}
              >
                <ListBullets className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => prefixLines('1. ')}
                title="Numbered List"
                className={toolbarBtn}
              >
                <ListNumbers className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => prefixLines('> ')}
                title="Quote"
                className={toolbarBtn}
              >
                <Quotes className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapSelection('`', '`', 'code')}
                title="Inline Code"
                className={toolbarBtn}
              >
                <Code className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapSelection('[', '](https://)', 'link text')}
                title="Link"
                className={toolbarBtn}
              >
                <LinkSimple className="w-3.5 h-3.5" />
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
            onClick={() => setTab('write')}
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
            onClick={() => setTab('preview')}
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
          placeholder={placeholder}
          className={`w-full ${minHeightClass} p-3 bg-stone-950 text-xs font-mono text-stone-100 placeholder:text-stone-500 focus:outline-none resize-y`}
        />
      ) : (
        <div className={`${minHeightClass} p-3 bg-stone-950/70 max-h-72 overflow-y-auto text-xs`}>
          {value.trim() ? (
            <MarkdownViewer content={value} />
          ) : (
            <p className="text-stone-500 italic">Nothing to preview yet.</p>
          )}
        </div>
      )}
    </div>
  );
};
