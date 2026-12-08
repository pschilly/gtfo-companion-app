import React, { useEffect, useRef, useState } from 'react';
import {
  Code,
  LinkSimple,
  ListBullets,
  ListNumbers,
  Quotes,
  TextB,
  TextHThree,
  TextHTwo,
  TextItalic,
  TextStrikethrough,
  TextUnderline,
} from '@phosphor-icons/react';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  required?: boolean;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write formatted content...',
  minHeightClass = 'min-h-[110px]',
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [sourceMode, setSourceMode] = useState(false);

  // Sync external value changes (e.g. opening modal for a different record)
  useEffect(() => {
    if (sourceMode) return;
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML !== (value || '')) {
      el.innerHTML = value || '';
    }
  }, [value, sourceMode]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const raw = el.innerHTML;
    const textOnly = el.textContent?.trim() || '';
    onChange(textOnly === '' && !raw.includes('<img') ? '' : raw);
  };

  const exec = (command: string, commandValue?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, commandValue);
    emitChange();
  };

  const handleInsertLink = () => {
    const url = window.prompt('Enter URL (https://...):', 'https://');
    if (url && url.trim()) {
      exec('createLink', url.trim());
    }
  };

  const toolbarBtn =
    'p-1.5 rounded-lg text-stone-400 hover:text-amber-300 hover:bg-stone-800 transition-colors cursor-pointer';

  return (
    <div className="rounded-xl bg-stone-950 border border-stone-800 focus-within:border-amber-500/50 overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1.5 border-b border-stone-800/90 bg-stone-900/80">
        <div className="flex flex-wrap items-center gap-0.5">
          {!sourceMode && (
            <>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('bold');
                }}
                title="Bold"
                className={toolbarBtn}
              >
                <TextB className="w-3.5 h-3.5" weight="bold" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('italic');
                }}
                title="Italic"
                className={toolbarBtn}
              >
                <TextItalic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('underline');
                }}
                title="Underline"
                className={toolbarBtn}
              >
                <TextUnderline className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('strikeThrough');
                }}
                title="Strikethrough"
                className={toolbarBtn}
              >
                <TextStrikethrough className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-stone-800 mx-1" />

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('formatBlock', 'h2');
                }}
                title="Heading 2"
                className={toolbarBtn}
              >
                <TextHTwo className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('formatBlock', 'h3');
                }}
                title="Heading 3"
                className={toolbarBtn}
              >
                <TextHThree className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-stone-800 mx-1" />

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('insertUnorderedList');
                }}
                title="Bullet List"
                className={toolbarBtn}
              >
                <ListBullets className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('insertOrderedList');
                }}
                title="Numbered List"
                className={toolbarBtn}
              >
                <ListNumbers className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec('formatBlock', 'blockquote');
                }}
                title="Blockquote"
                className={toolbarBtn}
              >
                <Quotes className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleInsertLink();
                }}
                title="Insert Link"
                className={toolbarBtn}
              >
                <LinkSimple className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {sourceMode && (
            <span className="px-2 text-[11px] font-mono text-amber-300">HTML Source</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setSourceMode((prev) => !prev)}
          title={sourceMode ? 'Switch to Visual WYSIWYG Editor' : 'View / Edit HTML Source'}
          className={`px-2 py-1 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
            sourceMode
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
          }`}
        >
          <Code className="w-3 h-3" />
          <span>{sourceMode ? 'Visual' : 'HTML'}</span>
        </button>
      </div>

      {/* Editor Surface */}
      {sourceMode ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full ${minHeightClass} p-3 bg-stone-950 text-xs font-mono text-stone-200 placeholder:text-stone-600 focus:outline-none resize-y`}
        />
      ) : (
        <div className="relative">
          {!value && (
            <div className="pointer-events-none absolute top-3 left-3 text-xs text-stone-500">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={emitChange}
            className={`${minHeightClass} p-3 text-xs text-stone-100 leading-relaxed focus:outline-none max-h-72 overflow-y-auto [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-amber-300 [&_h2]:mt-2 [&_h2]:mb-1 [&_h3]:text-xs [&_h3]:font-bold [&_h3]:text-stone-100 [&_h3]:mt-1.5 [&_h3]:mb-0.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-1 [&_blockquote]:border-l-2 [&_blockquote]:border-amber-500/50 [&_blockquote]:pl-3 [&_blockquote]:text-stone-400 [&_blockquote]:italic [&_a]:text-sky-400 [&_a]:underline [&_strong]:text-amber-200`}
          />
        </div>
      )}
    </div>
  );
};
