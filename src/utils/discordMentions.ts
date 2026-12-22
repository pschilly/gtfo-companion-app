export type MentionCategory = 'group' | 'squadron' | 'airframe' | 'qualification' | 'user';
export type MentionLookupRoleCategory = MentionCategory | 'role';

export interface MentionOption {
  category: MentionCategory;
  id: string;
  token: string;
  label: string;
  abbreviation?: string | null;
  subtitle?: string | null;
  imageUrl?: string | null;
  avatarUrl?: string | null;
  keywords: string[];
}

export interface MentionLookup {
  users: Record<string, string>;
  roles: Record<string, { label: string; category: MentionLookupRoleCategory }>;
}

export interface MentionCatalog {
  groups: MentionOption[];
  squadrons: MentionOption[];
  airframes: MentionOption[];
  qualifications: MentionOption[];
  users: MentionOption[];
  allItems: MentionOption[];
  lookup: MentionLookup;
}

export interface ParsedDiscordMention {
  raw: string;
  kind: 'user' | 'role';
  id: string;
}

export interface ActiveMentionTrigger {
  start: number;
  end: number;
  query: string;
}

export const EMPTY_MENTION_CATALOG: MentionCatalog = {
  groups: [],
  squadrons: [],
  airframes: [],
  qualifications: [],
  users: [],
  allItems: [],
  lookup: {
    users: {},
    roles: {},
  },
};

export const DISCORD_MENTION_REGEX = /<@(!?)(\d+)>|<@&(\d+)>/g;
export const DISCORD_MENTION_SINGLE_REGEX = /^<@(&|!)?(\d+)>$/;

/**
 * Parse a single `<@ID>`, `<@!ID>`, or `<@&ROLE_ID>` token.
 */
export function parseDiscordMentionToken(token: string): ParsedDiscordMention | null {
  const match = token.match(DISCORD_MENTION_SINGLE_REGEX);
  if (!match) return null;

  const isRole = match[1] === '&';
  const id = match[2];
  if (!id) return null;

  return {
    raw: token,
    kind: isRole ? 'role' : 'user',
    id,
  };
}

/**
 * Detect whether the textarea caret is currently inside an active `@query` mention trigger.
 */
export function detectActiveMentionQuery(
  text: string,
  selectionStart: number,
  selectionEnd: number
): ActiveMentionTrigger | null {
  if (selectionStart !== selectionEnd || selectionStart < 1) {
    return null;
  }

  const scanLimit = Math.max(0, selectionStart - 40);
  let atIndex = -1;

  for (let i = selectionStart - 1; i >= scanLimit; i--) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r' || ch === '<' || ch === '>') {
      return null;
    }
    if (ch === '@') {
      const prevChar = i > 0 ? text[i - 1] : '';
      if (prevChar && /[A-Za-z0-9_<]/.test(prevChar)) {
        return null;
      }
      atIndex = i;
      break;
    }
  }

  if (atIndex === -1) {
    return null;
  }

  const query = text.slice(atIndex + 1, selectionStart);
  if (/^\s/.test(query) || /\s{2,}/.test(query) || query.length > 32) {
    return null;
  }

  return {
    start: atIndex,
    end: selectionStart,
    query,
  };
}

const CATEGORY_ORDER: Record<MentionCategory, number> = {
  group: 0,
  squadron: 1,
  airframe: 2,
  qualification: 3,
  user: 4,
};

function scoreMentionMatch(item: MentionOption, needle: string): number | null {
  if (!needle) {
    return 0;
  }

  const label = item.label.toLowerCase();
  const abbr = (item.abbreviation ?? '').toLowerCase();
  const subtitle = (item.subtitle ?? '').toLowerCase();

  if (label === needle || (abbr && abbr === needle)) return 0;
  if (label.startsWith(needle) || (abbr && abbr.startsWith(needle))) return 1;
  if (label.includes(needle) || (abbr && abbr.includes(needle))) return 2;
  if (subtitle.includes(needle)) return 3;
  if (item.keywords.some((kw) => kw.includes(needle))) return 4;
  return null;
}

/**
 * Filter and rank mention items by category and query string.
 */
export function filterMentionOptions(
  catalog: MentionCatalog,
  query: string,
  category: 'all' | MentionCategory
): MentionOption[] {
  const pool =
    category === 'all'
      ? catalog.allItems
      : category === 'group'
      ? catalog.groups
      : category === 'squadron'
      ? catalog.squadrons
      : category === 'airframe'
      ? catalog.airframes
      : category === 'qualification'
      ? catalog.qualifications
      : catalog.users;

  const needle = query.trim().toLowerCase();
  if (!needle) {
    return pool;
  }

  const scored: Array<{ item: MentionOption; score: number; index: number }> = [];
  pool.forEach((item, index) => {
    const score = scoreMentionMatch(item, needle);
    if (score !== null) {
      scored.push({ item, score, index });
    }
  });

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (category === 'all') {
      const catDiff = CATEGORY_ORDER[a.item.category] - CATEGORY_ORDER[b.item.category];
      if (catDiff !== 0) return catDiff;
    }
    return a.index - b.index;
  });

  return scored.map((entry) => entry.item);
}

/**
 * Replace `<@ID>` / `<@&ROLE_ID>` tokens in plain text with human-readable `@Name` labels.
 */
export function formatDiscordMentionsInText(
  text: string,
  lookup?: MentionLookup | null
): string {
  if (!text || !text.includes('<@')) {
    return text;
  }

  return text
    .replace(/<@!?(\d+)>/g, (_m, id: string) => {
      const name = lookup?.users?.[id];
      return `@${name || 'User'}`;
    })
    .replace(/<@&(\d+)>/g, (_m, id: string) => {
      const roleEntry = lookup?.roles?.[id];
      return `@${roleEntry?.label || 'Role'}`;
    });
}

const MIRROR_STYLE_PROPS: ReadonlyArray<keyof CSSStyleDeclaration> = [
  'boxSizing',
  'width',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'textTransform',
  'wordSpacing',
  'textIndent',
  'lineHeight',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'tabSize',
];

/**
 * Measure approximate viewport coordinates for a given character offset in a `<textarea>`.
 */
export function getTextareaCaretViewportCoords(
  textarea: HTMLTextAreaElement,
  position: number
): { top: number; left: number; lineHeight: number } {
  const rect = textarea.getBoundingClientRect();
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { top: rect.top + 24, left: rect.left + 12, lineHeight: 18 };
  }

  const computed = window.getComputedStyle(textarea);
  const mirror = document.createElement('div');

  MIRROR_STYLE_PROPS.forEach((prop) => {
    const value = computed[prop];
    if (typeof value === 'string') {
      (mirror.style as unknown as Record<string, string>)[prop as string] = value;
    }
  });

  mirror.style.position = 'fixed';
  mirror.style.top = '-9999px';
  mirror.style.left = '-9999px';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordWrap = 'break-word';
  mirror.style.overflowWrap = 'break-word';
  mirror.style.height = 'auto';
  mirror.style.overflow = 'hidden';

  const safePos = Math.max(0, Math.min(position, textarea.value.length));
  mirror.textContent = textarea.value.slice(0, safePos);

  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);

  document.body.appendChild(mirror);

  const parsedLineHeight = Number.parseFloat(computed.lineHeight);
  const parsedFontSize = Number.parseFloat(computed.fontSize) || 12;
  const lineHeight = Number.isFinite(parsedLineHeight) ? parsedLineHeight : Math.round(parsedFontSize * 1.5);

  const relativeTop = marker.offsetTop - textarea.scrollTop;
  const relativeLeft = marker.offsetLeft - textarea.scrollLeft;

  document.body.removeChild(mirror);

  return {
    top: rect.top + Math.max(0, Math.min(relativeTop, rect.height)),
    left: rect.left + Math.max(0, Math.min(relativeLeft, rect.width - 16)),
    lineHeight,
  };
}
