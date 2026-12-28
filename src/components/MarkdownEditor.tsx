import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTilt,
  ArrowsClockwise,
  At,
  CaretDown,
  ChatText,
  Clock,
  Code,
  CodeBlock,
  Eye,
  FilmStrip,
  GraduationCap,
  Image as ImageIcon,
  LinkSimple,
  ListBullets,
  ListNumbers,
  MagnifyingGlass,
  PencilSimple,
  Quotes,
  Shield,
  TextB,
  TextHOne,
  TextHThree,
  TextHTwo,
  TextItalic,
  TextStrikethrough,
  TextSubscript,
  TextUnderline,
  User,
  UsersThree,
  WarningCircle,
  YoutubeLogo,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { ensureMentionCatalogLoaded, useMentionCatalog } from '../services/mentionService';
import {
  ActiveMentionTrigger,
  detectActiveMentionQuery,
  filterMentionOptions,
  getTextareaCaretViewportCoords,
  MentionCategory,
  MentionOption,
} from '../utils/discordMentions';
import { DiscordTimestampPickerModal } from './DiscordTimestampPickerModal';
import { MarkdownImageMeta, MarkdownViewer } from './MarkdownViewer';
import {
  DiscordTimestampStyle,
  findDiscordTimestampAtSelection,
} from '../utils/discordTimestamps';

export interface MarkdownEditorMediaConfig {
  onUploadImage?: (file: File) => Promise<{ url: string; original_name?: string }>;
  onUploadVideo?: (file: File) => Promise<{ url: string; original_name?: string }>;
  allowYouTubeEmbed?: boolean;
}

export interface MarkdownEditorSelectionAnchor {
  quote: string;
  start: number;
  end: number;
  line: number;
}

export interface MarkdownEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  disabled?: boolean;
  required?: boolean;
  maxLength?: number;
  compactPreview?: boolean;
  media?: MarkdownEditorMediaConfig;
  onCommentSelection?: (anchor: MarkdownEditorSelectionAnchor) => void;
}

interface CodeLanguageOption {
  id: string;
  label: string;
  hint?: string;
  badge?: string;
}

const CODE_BLOCK_LANGUAGES: CodeLanguageOption[] = [
  { id: '', label: 'Plain', hint: 'No language highlight' },
  { id: 'diff', label: 'Diff', hint: '+ add, - remove, ! warn', badge: 'DIFF' },
  { id: 'lua', label: 'Lua', hint: 'DCS Scripting' },
  { id: 'json', label: 'JSON', hint: 'Config & payloads' },
  { id: 'yaml', label: 'YAML', hint: 'Structured configs' },
  { id: 'php', label: 'PHP', hint: 'PHP' },
  { id: 'js', label: 'JS', hint: 'JavaScript' },
];

type MentionFilterTab = 'all' | MentionCategory;

const MENTION_FILTER_TABS: ReadonlyArray<{ id: MentionFilterTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'group', label: 'Groups' },
  { id: 'squadron', label: 'Squadrons' },
  { id: 'airframe', label: 'Airframes' },
  { id: 'qualification', label: 'Qualifications' },
  { id: 'user', label: 'Users' },
];

const MENTION_SECTION_LABELS: Record<MentionCategory, string> = {
  group: 'Groups',
  squadron: 'Squadrons',
  airframe: 'Airframes',
  qualification: 'Qualifications',
  user: 'Users',
};

const MENTION_BADGE_STYLES: Record<MentionCategory, string> = {
  group: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
  squadron: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
  airframe: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300',
  qualification: 'bg-violet-500/15 border-violet-500/35 text-violet-300',
  user: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
};

const MENTION_BADGE_LABELS: Record<MentionCategory, string> = {
  group: 'Group',
  squadron: 'Squadron',
  airframe: 'Airframe',
  qualification: 'Qualification',
  user: 'User',
};

function renderMentionCategoryIcon(category: MentionCategory): React.ReactNode {
  switch (category) {
    case 'group':
      return <UsersThree className="w-3.5 h-3.5 text-emerald-300" weight="bold" />;
    case 'squadron':
      return <Shield className="w-3.5 h-3.5 text-amber-300" weight="bold" />;
    case 'airframe':
      return <AirplaneTilt className="w-3.5 h-3.5 text-cyan-300" weight="bold" />;
    case 'qualification':
      return <GraduationCap className="w-3.5 h-3.5 text-violet-300" weight="bold" />;
    case 'user':
    default:
      return <User className="w-3.5 h-3.5 text-sky-300" weight="bold" />;
  }
}

type MentionMenuState =
  | {
      mode: 'toolbar';
      top: number;
      left: number;
      openUpwards: boolean;
    }
  | {
      mode: 'inline';
      trigger: ActiveMentionTrigger;
      top: number;
      left: number;
      openUpwards: boolean;
    };

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write Discord-compatible Markdown...',
  minHeightClass = 'min-h-[130px]',
  disabled = false,
  required = false,
  maxLength,
  compactPreview = false,
  media,
  onCommentSelection,
}) => {
  const { settings, userSession } = useApp();
  const {
    catalog: mentionCatalog,
    loaded: mentionLoaded,
    loading: mentionLoading,
    error: mentionError,
  } = useMentionCatalog();

  const portalBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const portalToken = userSession?.accessToken;

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const codeBlockBtnRef = useRef<HTMLButtonElement | null>(null);
  const codeMenuRef = useRef<HTMLDivElement | null>(null);
  const mentionBtnRef = useRef<HTMLButtonElement | null>(null);
  const mentionMenuRef = useRef<HTMLDivElement | null>(null);
  const mentionSearchInputRef = useRef<HTMLInputElement | null>(null);
  const mentionRowRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const toolbarSelectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const dismissedMentionOffsetRef = useRef<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const [mediaUploading, setMediaUploading] = useState<'image' | 'video' | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [tab, setTab] = useState<'write' | 'split' | 'preview'>('write');
  const [codeMenuOpen, setCodeMenuOpen] = useState(false);
  const [codeMenuPos, setCodeMenuPos] = useState<{
    top: number;
    left: number;
    openUpwards: boolean;
  } | null>(null);

  const [mentionMenu, setMentionMenu] = useState<MentionMenuState | null>(null);
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionCategory, setMentionCategory] = useState<MentionFilterTab>('all');
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);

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
    const estimatedHeight = 300;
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

    const handleScrollOrResize = (e: Event) => {
      if (
        e.type === 'scroll' &&
        e.target instanceof Node &&
        codeMenuRef.current?.contains(e.target)
      ) {
        return;
      }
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

  const computePopupAnchor = useCallback(
    (anchorTop: number, anchorBottom: number, anchorLeft: number) => {
      const menuWidth = 368;
      const estimatedHeight = 350;
      const spaceBelow = window.innerHeight - anchorBottom;
      const openUpwards = spaceBelow < estimatedHeight && anchorTop > estimatedHeight;
      const left = Math.max(8, Math.min(anchorLeft, window.innerWidth - menuWidth - 8));
      const top = openUpwards ? Math.max(8, anchorTop - 6) : anchorBottom + 6;
      return { top, left, openUpwards };
    },
    []
  );

  const closeMentionMenu = useCallback((dismissOffset?: number | null) => {
    if (dismissOffset !== undefined) {
      dismissedMentionOffsetRef.current = dismissOffset;
    }
    setMentionMenu(null);
  }, []);

  const openToolbarMentionMenu = useCallback(() => {
    if (disabled) return;
    setCodeMenuOpen(false);
    if (mentionMenu?.mode === 'toolbar') {
      closeMentionMenu(null);
      return;
    }

    const el = textareaRef.current;
    toolbarSelectionRef.current = {
      start: el?.selectionStart ?? value.length,
      end: el?.selectionEnd ?? value.length,
    };

    const btn = mentionBtnRef.current;
    const rect = btn
      ? btn.getBoundingClientRect()
      : { top: 80, bottom: 112, left: 16 };
    const pos = computePopupAnchor(rect.top, rect.bottom, rect.left);

    setMentionSearch('');
    setMentionCategory('all');
    setMentionActiveIndex(0);
    setMentionMenu({ mode: 'toolbar', ...pos });

    if (!mentionLoaded && !mentionLoading) {
      void ensureMentionCatalogLoaded(portalBaseUrl, portalToken);
    }

    window.requestAnimationFrame(() => {
      mentionSearchInputRef.current?.focus();
    });
  }, [
    closeMentionMenu,
    computePopupAnchor,
    disabled,
    mentionLoaded,
    mentionLoading,
    mentionMenu?.mode,
    portalBaseUrl,
    portalToken,
    value.length,
  ]);

  const syncInlineMentionFromTextarea = useCallback(
    (text: string, selectionStart: number, selectionEnd: number) => {
      if (disabled || tab !== 'write') return;
      const el = textareaRef.current;
      if (!el) return;

      const trigger = detectActiveMentionQuery(text, selectionStart, selectionEnd);
      if (!trigger) {
        dismissedMentionOffsetRef.current = null;
        if (mentionMenu?.mode === 'inline') {
          setMentionMenu(null);
        }
        return;
      }

      if (dismissedMentionOffsetRef.current === trigger.start) {
        return;
      }

      const coords = getTextareaCaretViewportCoords(el, trigger.start);
      const pos = computePopupAnchor(coords.top, coords.top + coords.lineHeight, coords.left);
      setMentionActiveIndex(0);
      setMentionMenu({
        mode: 'inline',
        trigger,
        ...pos,
      });

      if (!mentionLoaded && !mentionLoading) {
        void ensureMentionCatalogLoaded(portalBaseUrl, portalToken);
      }
    },
    [
      computePopupAnchor,
      disabled,
      mentionLoaded,
      mentionLoading,
      mentionMenu?.mode,
      portalBaseUrl,
      portalToken,
      tab,
    ]
  );

  useEffect(() => {
    if (!mentionMenu) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        mentionBtnRef.current?.contains(target) ||
        mentionMenuRef.current?.contains(target) ||
        (mentionMenu.mode === 'inline' && textareaRef.current?.contains(target))
      ) {
        return;
      }
      closeMentionMenu(mentionMenu.mode === 'inline' ? mentionMenu.trigger.start : null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const isInline = mentionMenu.mode === 'inline';
        closeMentionMenu(isInline ? mentionMenu.trigger.start : null);
        window.requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
      }
    };

    const handleScrollOrResize = (e: Event) => {
      if (
        e.type === 'scroll' &&
        e.target instanceof Node &&
        mentionMenuRef.current?.contains(e.target)
      ) {
        return;
      }
      closeMentionMenu();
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
  }, [closeMentionMenu, mentionMenu]);

  const activeMentionQuery =
    mentionMenu?.mode === 'inline' ? mentionMenu.trigger.query : mentionSearch;

  const filteredMentions = useMemo(
    () => filterMentionOptions(mentionCatalog, activeMentionQuery, mentionCategory),
    [mentionCatalog, activeMentionQuery, mentionCategory]
  );

  const groupedMentionSections = useMemo(() => {
    if (filteredMentions.length === 0) {
      return [];
    }

    if (mentionCategory !== 'all') {
      return [
        {
          category: mentionCategory,
          label: MENTION_SECTION_LABELS[mentionCategory],
          items: filteredMentions.map((item, idx) => ({ item, flatIndex: idx })),
        },
      ];
    }

    const order: MentionCategory[] = ['group', 'squadron', 'airframe', 'qualification', 'user'];
    const map = new Map<
      MentionCategory,
      Array<{ item: MentionOption; flatIndex: number }>
    >();
    filteredMentions.forEach((item, flatIndex) => {
      const bucket = map.get(item.category) ?? [];
      bucket.push({ item, flatIndex });
      map.set(item.category, bucket);
    });

    return order
      .map((cat) => {
        const items = map.get(cat);
        if (!items || items.length === 0) return null;
        return {
          category: cat,
          label: MENTION_SECTION_LABELS[cat],
          items,
        };
      })
      .filter(
        (
          sec
        ): sec is {
          category: MentionCategory;
          label: string;
          items: Array<{ item: MentionOption; flatIndex: number }>;
        } => sec !== null
      );
  }, [filteredMentions, mentionCategory]);

  useEffect(() => {
    if (filteredMentions.length === 0) {
      setMentionActiveIndex(0);
      return;
    }
    if (mentionActiveIndex >= filteredMentions.length) {
      setMentionActiveIndex(0);
    }
  }, [filteredMentions.length, mentionActiveIndex]);

  useEffect(() => {
    if (!mentionMenu || filteredMentions.length === 0) return;
    const activeEl = mentionRowRefs.current[mentionActiveIndex];
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [mentionActiveIndex, mentionMenu, filteredMentions.length]);

  const insertMention = useCallback(
    (item: MentionOption) => {
      if (disabled) return;
      const el = textareaRef.current;

      const start =
        mentionMenu?.mode === 'inline'
          ? mentionMenu.trigger.start
          : el && document.activeElement === el
          ? el.selectionStart ?? value.length
          : toolbarSelectionRef.current.start;
      const end =
        mentionMenu?.mode === 'inline'
          ? mentionMenu.trigger.end
          : el && document.activeElement === el
          ? el.selectionEnd ?? value.length
          : toolbarSelectionRef.current.end;

      const charAfter = value.slice(end, end + 1);
      const needsTrailingSpace = !charAfter || !/^[\s,.!?)\]]/.test(charAfter);
      const insertion = needsTrailingSpace ? `${item.token} ` : item.token;
      const next = value.slice(0, start) + insertion + value.slice(end);
      const nextCaret = start + insertion.length;

      dismissedMentionOffsetRef.current = null;
      setMentionMenu(null);
      onChange(next);

      window.requestAnimationFrame(() => {
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [disabled, mentionMenu, onChange, value]
  );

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
    if (disabled) return;

    if (mentionMenu?.mode === 'inline') {
      if (e.key === 'ArrowDown' && filteredMentions.length > 0) {
        e.preventDefault();
        setMentionActiveIndex((prev) => (prev + 1) % filteredMentions.length);
        return;
      }
      if (e.key === 'ArrowUp' && filteredMentions.length > 0) {
        e.preventDefault();
        setMentionActiveIndex(
          (prev) => (prev - 1 + filteredMentions.length) % filteredMentions.length
        );
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && filteredMentions.length > 0) {
        const chosen = filteredMentions[mentionActiveIndex] ?? filteredMentions[0];
        if (chosen) {
          e.preventDefault();
          insertMention(chosen);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMentionMenu(mentionMenu.trigger.start);
        return;
      }
    }

    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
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
          {tab === 'write' || tab === 'split' ? (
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
                onClick={() => {
                  closeMentionMenu();
                  setCodeMenuOpen((prev) => !prev);
                }}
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
                onClick={() => {
                  closeMentionMenu();
                  openTimestampPicker();
                }}
                title="Insert or edit Discord Timestamp (<t:UNIX:STYLE>)"
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Timestamp</span>
              </button>

              {/* Discord Mention */}
              <button
                ref={mentionBtnRef}
                type="button"
                disabled={disabled}
                onClick={openToolbarMentionMenu}
                title="Insert Discord Mention (@Users, Squadrons, Airframes, Qualifications, Groups) — or type @ in editor"
                aria-expanded={mentionMenu?.mode === 'toolbar'}
                aria-haspopup="listbox"
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold text-sky-300 border inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:pointer-events-none ${
                  mentionMenu?.mode === 'toolbar'
                    ? 'bg-sky-500/30 border-sky-400/60'
                    : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/35'
                }`}
              >
                <At className="w-3.5 h-3.5" weight="bold" />
                <span>Mention</span>
              </button>

              {(media?.onUploadImage || media?.onUploadVideo || media?.allowYouTubeEmbed) && (
                <>
                  <span className="w-px h-4 bg-stone-800 mx-0.5" />
                  {media.onUploadImage && (
                    <button
                      type="button"
                      disabled={disabled || mediaUploading !== null}
                      onClick={() => imageInputRef.current?.click()}
                      title="Upload & embed image (or drag-and-drop / paste)"
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60 disabled:pointer-events-none"
                    >
                      {mediaUploading === 'image' ? (
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5" />
                      )}
                      <span>{mediaUploading === 'image' ? 'Uploading…' : 'Image'}</span>
                    </button>
                  )}
                  {media.onUploadVideo && (
                    <button
                      type="button"
                      disabled={disabled || mediaUploading !== null}
                      onClick={() => videoInputRef.current?.click()}
                      title="Upload & embed MP4/WebM video"
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold text-violet-300 bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60 disabled:pointer-events-none"
                    >
                      {mediaUploading === 'video' ? (
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FilmStrip className="w-3.5 h-3.5" />
                      )}
                      <span>{mediaUploading === 'video' ? 'Uploading…' : 'Video'}</span>
                    </button>
                  )}
                  {media.allowYouTubeEmbed && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        const url = window.prompt('Paste YouTube URL to embed:');
                        if (!url || !url.trim()) return;
                        const caption = window.prompt('Optional caption (leave blank for none):') || '';
                        const el = textareaRef.current;
                        const start = el?.selectionStart ?? value.length;
                        const end = el?.selectionEnd ?? value.length;
                        const block = `\n::youtube[${caption.trim()}](${url.trim()})\n`;
                        onChange(value.slice(0, start) + block + value.slice(end));
                      }}
                      title="Embed YouTube video"
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <YoutubeLogo className="w-3.5 h-3.5" />
                      <span>YouTube</span>
                    </button>
                  )}
                </>
              )}

              {onCommentSelection && (
                <>
                  <span className="w-px h-4 bg-stone-800 mx-0.5" />
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      const el = textareaRef.current;
                      const start = el?.selectionStart ?? 0;
                      const end = el?.selectionEnd ?? 0;
                      const quote = value.slice(start, end).trim();
                      const line = value.slice(0, start).split('\n').length;
                      onCommentSelection({ quote, start, end, line });
                    }}
                    title="Comment on selected text or current line"
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <ChatText className="w-3.5 h-3.5" />
                    <span>Comment</span>
                  </button>
                </>
              )}

              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !media?.onUploadImage) return;
                  const start = textareaRef.current?.selectionStart ?? value.length;
                  const end = textareaRef.current?.selectionEnd ?? value.length;
                  const baseVal = value;
                  setMediaError(null);
                  setMediaUploading('image');
                  try {
                    const uploaded = await media.onUploadImage(file);
                    const alt = (uploaded.original_name || file.name).replace(/\.[^.]+$/, '');
                    onChange(baseVal.slice(0, start) + `\n![${alt}](${uploaded.url})\n` + baseVal.slice(end));
                  } catch (err) {
                    setMediaError(err instanceof Error ? err.message : 'Image upload failed.');
                  } finally {
                    setMediaUploading(null);
                  }
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !media?.onUploadVideo) return;
                  const start = textareaRef.current?.selectionStart ?? value.length;
                  const end = textareaRef.current?.selectionEnd ?? value.length;
                  const baseVal = value;
                  setMediaError(null);
                  setMediaUploading('video');
                  try {
                    const uploaded = await media.onUploadVideo(file);
                    const caption = (uploaded.original_name || file.name).replace(/\.[^.]+$/, '');
                    onChange(baseVal.slice(0, start) + `\n::video[${caption}](${uploaded.url})\n` + baseVal.slice(end));
                  } catch (err) {
                    setMediaError(err instanceof Error ? err.message : 'Video upload failed.');
                  } finally {
                    setMediaUploading(null);
                  }
                }}
              />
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
              closeMentionMenu();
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
              closeMentionMenu();
              setTab('split');
            }}
            className={`px-2 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
              tab === 'split'
                ? 'bg-emerald-500 text-stone-950 font-bold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <span>Split</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCodeMenuOpen(false);
              closeMentionMenu();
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

      {mediaUploading && (
        <div className="px-3 py-1.5 bg-amber-950/40 border-b border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
          <ArrowsClockwise className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>Uploading {mediaUploading}… please wait.</span>
        </div>
      )}

      {mediaError && (
        <div className="px-3 py-1.5 bg-rose-950/60 border-b border-rose-500/30 text-[11px] text-rose-300 flex items-center justify-between gap-2">
          <span>{mediaError}</span>
          <button type="button" onClick={() => setMediaError(null)} className="text-rose-200 hover:text-white cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

          {tab === 'write' || tab === 'split' ? (
            <div className={tab === 'split' ? 'grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stone-800' : ''}>
        <textarea
          ref={textareaRef}
          value={value}
          onPaste={async (e) => {
            if (!media?.onUploadImage) return;
            const imgItem = Array.from(e.clipboardData.items).find((item) => item.type.startsWith('image/'));
            if (!imgItem) return;
            const file = imgItem.getAsFile();
            if (!file) return;
            e.preventDefault();
            const start = e.currentTarget.selectionStart ?? value.length;
            const end = e.currentTarget.selectionEnd ?? value.length;
            const baseVal = value;
            setMediaError(null);
            setMediaUploading('image');
            try {
              const uploaded = await media.onUploadImage(file);
              onChange(baseVal.slice(0, start) + `\n![Screenshot](${uploaded.url})\n` + baseVal.slice(end));
            } catch (err) {
              setMediaError(err instanceof Error ? err.message : 'Image upload failed.');
            } finally {
              setMediaUploading(null);
            }
          }}
          onDragOver={(e) => {
            if (media?.onUploadImage || media?.onUploadVideo) {
              e.preventDefault();
            }
          }}
          onDrop={async (e) => {
            const file = e.dataTransfer.files?.[0];
            if (!file) return;
            const isImage = file.type.startsWith('image/');
            const isVideo = file.type.startsWith('video/');
            if ((isImage && !media?.onUploadImage) || (isVideo && !media?.onUploadVideo) || (!isImage && !isVideo)) {
              return;
            }
            e.preventDefault();
            const start = e.currentTarget.selectionStart ?? value.length;
            const end = e.currentTarget.selectionEnd ?? value.length;
            const baseVal = value;
            setMediaError(null);
            setMediaUploading(isImage ? 'image' : 'video');
            try {
              const uploader = isImage ? media!.onUploadImage! : media!.onUploadVideo!;
              const uploaded = await uploader(file);
              const label = (uploaded.original_name || file.name).replace(/\.[^.]+$/, '');
              const snippet = isImage ? `\n![${label}](${uploaded.url})\n` : `\n::video[${label}](${uploaded.url})\n`;
              onChange(baseVal.slice(0, start) + snippet + baseVal.slice(end));
            } catch (err) {
              setMediaError(err instanceof Error ? err.message : 'Upload failed.');
            } finally {
              setMediaUploading(null);
            }
          }}
          onChange={(e) => {
            const nextVal = e.target.value;
            const selStart = e.target.selectionStart ?? nextVal.length;
            const selEnd = e.target.selectionEnd ?? nextVal.length;
            onChange(nextVal);
            syncInlineMentionFromTextarea(nextVal, selStart, selEnd);
          }}
          onClick={(e) => {
            const el = e.currentTarget;
            syncInlineMentionFromTextarea(
              el.value,
              el.selectionStart ?? el.value.length,
              el.selectionEnd ?? el.value.length
            );
          }}
          onKeyUp={(e) => {
            if (
              mentionMenu?.mode === 'inline' &&
              (e.key === 'ArrowDown' ||
                e.key === 'ArrowUp' ||
                e.key === 'Enter' ||
                e.key === 'Tab' ||
                e.key === 'Escape')
            ) {
              return;
            }
            const el = e.currentTarget;
            syncInlineMentionFromTextarea(
              el.value,
              el.selectionStart ?? el.value.length,
              el.selectionEnd ?? el.value.length
            );
          }}
          onKeyDown={handleTextareaKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          maxLength={maxLength}
          className={`w-full ${minHeightClass} p-3 bg-stone-950 text-xs font-mono text-stone-100 placeholder:text-stone-500 focus:outline-none resize-y disabled:opacity-60`}
        />
              {tab === 'split' && (
                <div className={`${minHeightClass} p-3 bg-stone-950/70 max-h-[520px] overflow-y-auto text-xs`}>
                  {value.trim() ? (
                    <MarkdownViewer
                      content={value}
                      compact={compactPreview}
                      onUpdateImage={(meta: MarkdownImageMeta, next) => {
                        const parts = [next.alt.replace(/\|/g, ' ').trim()];
                        if (next.widthPercent !== 100) parts.push(`w=${next.widthPercent}`);
                        if (next.align !== 'center') parts.push(`align=${next.align}`);
                        const nextToken = `![${parts.filter((p, idx) => idx === 0 || Boolean(p)).join('|')}](${meta.url})`;
                        onChange(value.replace(meta.rawToken, nextToken));
                      }}
                      onDeleteImage={(rawToken: string) => {
                        onChange(value.replace(rawToken, '').replace(/\n{3,}/g, '\n\n'));
                      }}
                    />
                  ) : (
                    <p className="text-stone-500 italic">Live preview appears here as you type.</p>
                  )}
                </div>
              )}
            </div>
          ) : (
        <div className={`${minHeightClass} p-3 bg-stone-950/70 max-h-[520px] overflow-y-auto text-xs`}>
          {value.trim() ? (
            <MarkdownViewer
              content={value}
              compact={compactPreview}
              onUpdateImage={(meta: MarkdownImageMeta, next) => {
                const parts = [next.alt.replace(/\|/g, ' ').trim()];
                if (next.widthPercent !== 100) parts.push(`w=${next.widthPercent}`);
                if (next.align !== 'center') parts.push(`align=${next.align}`);
                const nextToken = `![${parts.filter((p, idx) => idx === 0 || Boolean(p)).join('|')}](${meta.url})`;
                onChange(value.replace(meta.rawToken, nextToken));
              }}
              onDeleteImage={(rawToken: string) => {
                onChange(value.replace(rawToken, '').replace(/\n{3,}/g, '\n\n'));
              }}
            />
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

      {mentionMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={mentionMenuRef}
            role="listbox"
            style={{
              top: mentionMenu.top,
              left: mentionMenu.left,
              transform: mentionMenu.openUpwards ? 'translateY(-100%)' : undefined,
            }}
            className="fixed z-[1650] w-[368px] rounded-xl bg-stone-900 border border-stone-700 shadow-2xl overflow-hidden text-stone-200 flex flex-col"
          >
            {/* Header / Search */}
            <div className="p-2 border-b border-stone-800 bg-stone-950/75 space-y-2">
              {mentionMenu.mode === 'toolbar' ? (
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={mentionSearchInputRef}
                      type="text"
                      value={mentionSearch}
                      onChange={(e) => {
                        setMentionSearch(e.target.value);
                        setMentionActiveIndex(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown' && filteredMentions.length > 0) {
                          e.preventDefault();
                          setMentionActiveIndex((prev) => (prev + 1) % filteredMentions.length);
                        } else if (e.key === 'ArrowUp' && filteredMentions.length > 0) {
                          e.preventDefault();
                          setMentionActiveIndex(
                            (prev) =>
                              (prev - 1 + filteredMentions.length) % filteredMentions.length
                          );
                        } else if (e.key === 'Enter' && filteredMentions.length > 0) {
                          const chosen =
                            filteredMentions[mentionActiveIndex] ?? filteredMentions[0];
                          if (chosen) {
                            e.preventDefault();
                            insertMention(chosen);
                          }
                        }
                      }}
                      placeholder="Search users, squadrons, airframes, qualifications, groups..."
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-sky-500/60"
                    />
                  </div>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      void ensureMentionCatalogLoaded(portalBaseUrl, portalToken, true);
                    }}
                    disabled={mentionLoading}
                    title="Refresh mention catalog"
                    aria-label="Refresh mention catalog"
                    className="h-7 w-7 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ArrowsClockwise
                      className={`w-3.5 h-3.5 ${mentionLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[11px] font-semibold text-sky-300 flex items-center gap-1 truncate">
                    <At className="w-3.5 h-3.5 shrink-0" weight="bold" />
                    <span className="truncate font-mono">
                      {mentionMenu.trigger.query || 'Mention'}
                    </span>
                  </span>
                  <span className="text-[10px] text-stone-500 shrink-0">
                    ↑↓ select • Enter insert
                  </span>
                </div>
              )}

              {/* Category Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1">
                {MENTION_FILTER_TABS.map((filterTab) => {
                  const isActive = mentionCategory === filterTab.id;
                  return (
                    <button
                      key={filterTab.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setMentionCategory(filterTab.id);
                        setMentionActiveIndex(0);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer shrink-0 ${
                        isActive
                          ? 'bg-sky-500 text-stone-950 font-bold'
                          : 'bg-stone-900 text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                      }`}
                    >
                      {filterTab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Results List */}
            <div className="max-h-[260px] overflow-y-auto p-1.5 space-y-1">
              {mentionLoading && !mentionLoaded ? (
                <div className="px-3 py-6 text-center text-xs text-stone-400">
                  Loading mention targets...
                </div>
              ) : mentionError && mentionCatalog.allItems.length === 0 ? (
                <div className="px-3 py-4 text-center space-y-2">
                  <div className="text-xs text-rose-300 flex items-center justify-center gap-1.5">
                    <WarningCircle className="w-4 h-4 shrink-0" />
                    <span>Failed to load mention catalog</span>
                  </div>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      void ensureMentionCatalogLoaded(portalBaseUrl, portalToken, true);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-semibold text-stone-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowsClockwise className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : groupedMentionSections.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-stone-500">
                  {mentionCategory === 'qualification' && !activeMentionQuery.trim()
                    ? 'No qualification training roles configured yet. Assign an In Training Discord Role ID or run sync:qualification-roles.'
                    : 'No matching users, squadrons, airframes, qualifications, or groups.'}
                </div>
              ) : (
                groupedMentionSections.map((section) => (
                  <div key={section.category} className="space-y-0.5">
                    {mentionCategory === 'all' && (
                      <div className="px-2 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                        {section.label}
                      </div>
                    )}
                    {section.items.map(({ item, flatIndex }) => {
                      const isHighlighted = flatIndex === mentionActiveIndex;
                      const thumbUrl = item.avatarUrl || item.imageUrl;
                      return (
                        <button
                          key={`${item.category}:${item.id}`}
                          ref={(el) => {
                            mentionRowRefs.current[flatIndex] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setMentionActiveIndex(flatIndex)}
                          onClick={() => insertMention(item)}
                          className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-sky-500/20 border border-sky-500/40'
                              : 'hover:bg-stone-800/90 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-md bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0 overflow-hidden">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt=""
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                renderMentionCategoryIcon(item.category)
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-stone-100 truncate">
                                @{item.label}
                              </div>
                              {item.subtitle && (
                                <div className="text-[10px] text-stone-400 truncate">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                              MENTION_BADGE_STYLES[item.category]
                            }`}
                          >
                            {MENTION_BADGE_LABELS[item.category]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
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
