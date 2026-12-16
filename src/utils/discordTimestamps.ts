export type DiscordTimestampStyle = 't' | 'T' | 'd' | 'D' | 'f' | 'F' | 'R';

export interface ParsedDiscordTimestamp {
  raw: string;
  unixSeconds: number;
  style: DiscordTimestampStyle;
  explicitStyle?: DiscordTimestampStyle;
}

export interface DiscordTimestampStyleOption {
  style: DiscordTimestampStyle;
  label: string;
  description: string;
}

export const DISCORD_TIMESTAMP_STYLE_OPTIONS: ReadonlyArray<DiscordTimestampStyleOption> = [
  { style: 'F', label: 'Long Date/Time', description: 'Weekday, date, and time' },
  { style: 'f', label: 'Short Date/Time', description: 'Date and time (Discord default)' },
  { style: 'R', label: 'Relative Time', description: 'Live countdown or elapsed time' },
  { style: 'D', label: 'Long Date', description: 'Full month name, day, and year' },
  { style: 'd', label: 'Short Date', description: 'Numeric date' },
  { style: 't', label: 'Short Time', description: 'Hour and minutes' },
  { style: 'T', label: 'Long Time', description: 'Hour, minutes, and seconds' },
];

export const DISCORD_TIMESTAMP_REGEX = /<t:(-?\d{1,13})(?::([tTdDfFR]))?>/g;
export const DISCORD_TIMESTAMP_SINGLE_REGEX = /^<t:(-?\d{1,13})(?::([tTdDfFR]))?>$/;

const VALID_STYLES = new Set<DiscordTimestampStyle>(['t', 'T', 'd', 'D', 'f', 'F', 'R']);

/**
 * Parse a single `<t:UNIX>` or `<t:UNIX:STYLE>` token into structured fields.
 */
export function parseDiscordTimestampToken(token: string): ParsedDiscordTimestamp | null {
  const match = token.match(DISCORD_TIMESTAMP_SINGLE_REGEX);
  if (!match) return null;

  const unixSeconds = Number(match[1]);
  if (!Number.isFinite(unixSeconds) || !Number.isInteger(unixSeconds)) {
    return null;
  }

  const ms = unixSeconds * 1000;
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;

  const explicitStyle =
    match[2] && VALID_STYLES.has(match[2] as DiscordTimestampStyle)
      ? (match[2] as DiscordTimestampStyle)
      : undefined;

  return {
    raw: token,
    unixSeconds,
    style: explicitStyle ?? 'f',
    explicitStyle,
  };
}

/**
 * Build a Discord `<t:UNIX:STYLE>` timestamp tag string.
 */
export function buildDiscordTimestampTag(
  unixSeconds: number,
  style: DiscordTimestampStyle = 'f'
): string {
  return `<t:${Math.trunc(unixSeconds)}:${style}>`;
}

function formatRelativeFallback(diffSeconds: number): string {
  const abs = Math.abs(diffSeconds);
  const isFuture = diffSeconds >= 0;
  const formatUnit = (value: number, singular: string, plural: string) => {
    const rounded = Math.round(value);
    const unit = rounded === 1 ? singular : plural;
    return isFuture ? `in ${rounded} ${unit}` : `${rounded} ${unit} ago`;
  };

  if (abs < 45) return formatUnit(Math.max(1, abs), 'second', 'seconds');
  const mins = abs / 60;
  if (mins < 45) return formatUnit(mins, 'minute', 'minutes');
  const hours = mins / 60;
  if (hours < 22) return formatUnit(hours, 'hour', 'hours');
  const days = hours / 24;
  if (days < 26) return formatUnit(days, 'day', 'days');
  const months = days / 30;
  if (days < 320) return formatUnit(months, 'month', 'months');
  return formatUnit(days / 365, 'year', 'years');
}

function formatRelativeDiscordTimestamp(unixSeconds: number, nowMs: number): string {
  const diffSeconds = Math.round((unixSeconds * 1000 - nowMs) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  let value: number;
  let unit: Intl.RelativeTimeFormatUnit;

  if (absSeconds < 45) {
    value = diffSeconds;
    unit = 'second';
  } else {
    const diffMinutes = diffSeconds / 60;
    const absMinutes = Math.abs(diffMinutes);
    if (absMinutes < 45) {
      value = Math.round(diffMinutes);
      unit = 'minute';
    } else {
      const diffHours = diffMinutes / 60;
      const absHours = Math.abs(diffHours);
      if (absHours < 22) {
        value = Math.round(diffHours);
        unit = 'hour';
      } else {
        const diffDays = diffHours / 24;
        const absDays = Math.abs(diffDays);
        if (absDays < 26) {
          value = Math.round(diffDays);
          unit = 'day';
        } else if (absDays < 320) {
          value = Math.round(diffDays / 30);
          unit = 'month';
        } else {
          value = Math.round(diffDays / 365);
          unit = 'year';
        }
      }
    }
  }

  try {
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    return rtf.format(value, unit);
  } catch {
    return formatRelativeFallback(diffSeconds);
  }
}

/**
 * Format a Unix timestamp in seconds using the user's local timezone and Discord style rules.
 */
export function formatDiscordTimestamp(
  unixSeconds: number,
  style: DiscordTimestampStyle = 'f',
  nowMs: number = Date.now()
): string {
  const date = new Date(unixSeconds * 1000);
  if (Number.isNaN(date.getTime())) {
    return buildDiscordTimestampTag(unixSeconds, style);
  }

  if (style === 'R') {
    return formatRelativeDiscordTimestamp(unixSeconds, nowMs);
  }

  try {
    switch (style) {
      case 't':
        return new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(date);
      case 'T':
        return new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' }).format(date);
      case 'd':
        return new Intl.DateTimeFormat(undefined, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(date);
      case 'D':
        return new Intl.DateTimeFormat(undefined, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }).format(date);
      case 'F':
        return new Intl.DateTimeFormat(undefined, {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }).format(date);
      case 'f':
      default:
        return new Intl.DateTimeFormat(undefined, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }).format(date);
    }
  } catch {
    return date.toLocaleString();
  }
}

/**
 * Format a detailed tooltip showing local date/time with timezone name plus UTC/Zulu time.
 */
export function formatDiscordTimestampTooltip(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  let localStr: string;
  try {
    localStr = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    localStr = date.toLocaleString();
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const utcStr = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate()
  )} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}Z`;

  return `${localStr} • ${utcStr}`;
}

/**
 * Replace all valid `<t:UNIX>` / `<t:UNIX:STYLE>` tokens in plain text with localized strings.
 */
export function formatDiscordTimestampsInText(
  text: string,
  nowMs: number = Date.now()
): string {
  if (!text || !text.includes('<t:')) return text;

  return text.replace(DISCORD_TIMESTAMP_REGEX, (token) => {
    const parsed = parseDiscordTimestampToken(token);
    if (!parsed) return token;
    return formatDiscordTimestamp(parsed.unixSeconds, parsed.style, nowMs);
  });
}

/**
 * Return an appropriate refresh interval in milliseconds for live relative timestamps.
 */
export function getRelativeTimestampRefreshMs(
  unixSeconds: number,
  nowMs: number = Date.now()
): number {
  const absMs = Math.abs(unixSeconds * 1000 - nowMs);
  if (absMs < 2 * 60 * 1000) return 1000;
  if (absMs < 2 * 60 * 60 * 1000) return 15000;
  if (absMs < 2 * 24 * 60 * 60 * 1000) return 60000;
  return 300000;
}

/**
 * Detect whether the textarea selection/caret sits inside or selects a `<t:...>` token.
 */
export function findDiscordTimestampAtSelection(
  text: string,
  selectionStart: number,
  selectionEnd: number
): { start: number; end: number; parsed: ParsedDiscordTimestamp } | null {
  if (!text || !text.includes('<t:')) return null;

  const regex = new RegExp(DISCORD_TIMESTAMP_REGEX.source, 'g');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const overlaps =
      selectionStart === selectionEnd
        ? selectionStart >= start && selectionStart <= end
        : selectionStart < end && selectionEnd > start;

    if (overlaps) {
      const parsed = parseDiscordTimestampToken(match[0]);
      if (parsed) {
        return { start, end, parsed };
      }
    }
  }

  return null;
}
