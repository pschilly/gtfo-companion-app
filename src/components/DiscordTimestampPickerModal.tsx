import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarBlank,
  CaretLeft,
  CaretRight,
  Check,
  Clock,
  Copy,
  Globe,
  X,
} from '@phosphor-icons/react';
import {
  DISCORD_TIMESTAMP_STYLE_OPTIONS,
  DiscordTimestampStyle,
  buildDiscordTimestampTag,
  formatDiscordTimestamp,
} from '../utils/discordTimestamps';

export interface DiscordTimestampPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (timestampMarkdown: string) => void;
  initialUnixSeconds?: number | null;
  initialStyle?: DiscordTimestampStyle;
  isEditingExisting?: boolean;
}

type TimezoneInputMode = 'local' | 'utc';

interface MonthCoord {
  year: number;
  month: number; // 0..11
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTE_SECOND_OPTIONS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

const QUICK_TIME_PRESETS: Array<{ hour: string; minute: string; label: string }> = [
  { hour: '18', minute: '00', label: '18:00' },
  { hour: '18', minute: '30', label: '18:30' },
  { hour: '19', minute: '00', label: '19:00' },
  { hour: '19', minute: '30', label: '19:30' },
  { hour: '20', minute: '00', label: '20:00' },
  { hour: '20', minute: '30', label: '20:30' },
  { hour: '21', minute: '00', label: '21:00' },
  { hour: '21', minute: '30', label: '21:30' },
  { hour: '22', minute: '00', label: '22:00' },
];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toYmd(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const match = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function shiftMonth(coord: MonthCoord, delta: number): MonthCoord {
  const total = coord.year * 12 + coord.month + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return { year: nextYear, month: nextMonth };
}

function getMonthGrid(coord: MonthCoord): Array<string | null> {
  const firstDow = new Date(coord.year, coord.month, 1).getDay();
  const daysInMonth = new Date(coord.year, coord.month + 1, 0).getDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < firstDow; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(toYmd(coord.year, coord.month, d));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

function getLocalTzShortName(): string {
  try {
    const parts = new Intl.DateTimeFormat(undefined, {
      timeZoneName: 'short',
    }).formatToParts(new Date());
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value;
    return tzPart || 'Local';
  } catch {
    return 'Local';
  }
}

function splitDateToInputs(
  date: Date,
  mode: TimezoneInputMode
): {
  dateStr: string;
  hour: string;
  minute: string;
  second: string;
} {
  if (mode === 'utc') {
    return {
      dateStr: `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
        date.getUTCDate()
      )}`,
      hour: pad2(date.getUTCHours()),
      minute: pad2(date.getUTCMinutes()),
      second: pad2(date.getUTCSeconds()),
    };
  }

  return {
    dateStr: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
    hour: pad2(date.getHours()),
    minute: pad2(date.getMinutes()),
    second: pad2(date.getSeconds()),
  };
}

function inputsToUnixSeconds(
  dateStr: string,
  hour: string,
  minute: string,
  second: string,
  mode: TimezoneInputMode
): number | null {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const h = Number(hour);
  const m = Number(minute);
  const s = Number(second);

  if (
    !Number.isInteger(year) ||
    month < 0 ||
    month > 11 ||
    day < 1 ||
    day > 31 ||
    h < 0 ||
    h > 23 ||
    m < 0 ||
    m > 59 ||
    s < 0 ||
    s > 59
  ) {
    return null;
  }

  const ms =
    mode === 'utc'
      ? Date.UTC(year, month, day, h, m, s, 0)
      : new Date(year, month, day, h, m, s, 0).getTime();

  if (!Number.isFinite(ms)) return null;
  return Math.floor(ms / 1000);
}

function getDefaultInitialDate(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

export const DiscordTimestampPickerModal: React.FC<DiscordTimestampPickerModalProps> = ({
  isOpen,
  onClose,
  onInsert,
  initialUnixSeconds = null,
  initialStyle = 'F',
  isEditingExisting = false,
}) => {
  const localTzLabel = useMemo(() => getLocalTzShortName(), []);
  const currentYear = useMemo(() => new Date().getFullYear(), []);

  const [tzMode, setTzMode] = useState<TimezoneInputMode>('local');
  const [dateStr, setDateStr] = useState('');
  const [hour, setHour] = useState('20');
  const [minute, setMinute] = useState('00');
  const [second, setSecond] = useState('00');
  const [viewMonth, setViewMonth] = useState<MonthCoord>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedStyle, setSelectedStyle] = useState<DiscordTimestampStyle>('F');
  const [appendRelative, setAppendRelative] = useState(false);
  const [copied, setCopied] = useState(false);

  // Sync modal state when opened
  useEffect(() => {
    if (!isOpen) return;

    const initialDate =
      initialUnixSeconds !== null &&
      initialUnixSeconds !== undefined &&
      Number.isFinite(initialUnixSeconds)
        ? new Date(initialUnixSeconds * 1000)
        : getDefaultInitialDate();

    const safeDate = Number.isNaN(initialDate.getTime())
      ? getDefaultInitialDate()
      : initialDate;

    const parts = splitDateToInputs(safeDate, 'local');
    setTzMode('local');
    setDateStr(parts.dateStr);
    setHour(parts.hour);
    setMinute(parts.minute);
    setSecond(parts.second);
    const parsed = parseYmd(parts.dateStr);
    if (parsed) {
      setViewMonth({ year: parsed.year, month: parsed.month });
    }
    setSelectedStyle(initialStyle || 'F');
    setAppendRelative(false);
    setCopied(false);
  }, [isOpen, initialUnixSeconds, initialStyle]);

  // Close only this modal on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const resolvedUnixSeconds = useMemo(
    () => inputsToUnixSeconds(dateStr, hour, minute, second, tzMode),
    [dateStr, hour, minute, second, tzMode]
  );

  const todayYmd = useMemo(() => {
    const now = new Date();
    return tzMode === 'utc'
      ? toYmd(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      : toYmd(now.getFullYear(), now.getMonth(), now.getDate());
  }, [tzMode]);

  const calendarCells = useMemo(() => getMonthGrid(viewMonth), [viewMonth]);

  const yearOptions = useMemo(() => {
    const startYear = Math.min(currentYear - 1, viewMonth.year - 1);
    const endYear = Math.max(currentYear + 5, viewMonth.year + 2);
    const years: number[] = [];
    for (let y = startYear; y <= endYear; y++) {
      years.push(y);
    }
    return years;
  }, [currentYear, viewMonth.year]);

  const handleTimezoneModeChange = (nextMode: TimezoneInputMode) => {
    if (nextMode === tzMode) return;
    const currentUnix = inputsToUnixSeconds(dateStr, hour, minute, second, tzMode);
    if (currentUnix !== null) {
      const converted = splitDateToInputs(new Date(currentUnix * 1000), nextMode);
      setDateStr(converted.dateStr);
      setHour(converted.hour);
      setMinute(converted.minute);
      setSecond(converted.second);
      const parsed = parseYmd(converted.dateStr);
      if (parsed) {
        setViewMonth({ year: parsed.year, month: parsed.month });
      }
    }
    setTzMode(nextMode);
  };

  const applyInstant = (targetDate: Date) => {
    const parts = splitDateToInputs(targetDate, tzMode);
    setDateStr(parts.dateStr);
    setHour(parts.hour);
    setMinute(parts.minute);
    setSecond(parts.second);
    const parsed = parseYmd(parts.dateStr);
    if (parsed) {
      setViewMonth({ year: parsed.year, month: parsed.month });
    }
  };

  const nudgeMinutes = (deltaMinutes: number) => {
    const baseMs =
      resolvedUnixSeconds !== null ? resolvedUnixSeconds * 1000 : Date.now();
    applyInstant(new Date(baseMs + deltaMinutes * 60 * 1000));
  };

  const handleQuickJump = (preset: 'now' | 'plus1h' | 'tonight20' | 'tomorrow') => {
    const now = new Date();
    if (preset === 'now') {
      applyInstant(now);
    } else if (preset === 'plus1h') {
      const target = new Date(now.getTime() + 3600 * 1000);
      target.setSeconds(0, 0);
      applyInstant(target);
    } else if (preset === 'tonight20') {
      const target = new Date(now);
      if (tzMode === 'utc') {
        target.setUTCHours(20, 0, 0, 0);
      } else {
        target.setHours(20, 0, 0, 0);
      }
      applyInstant(target);
    } else if (preset === 'tomorrow') {
      const target = new Date(now.getTime() + 24 * 3600 * 1000);
      if (tzMode === 'utc') {
        target.setUTCHours(20, 0, 0, 0);
      } else {
        target.setHours(20, 0, 0, 0);
      }
      applyInstant(target);
    }
  };

  const generatedTag = useMemo(() => {
    if (resolvedUnixSeconds === null) return '';
    const primary = buildDiscordTimestampTag(resolvedUnixSeconds, selectedStyle);
    if (appendRelative && selectedStyle !== 'R') {
      return `${primary} (${buildDiscordTimestampTag(resolvedUnixSeconds, 'R')})`;
    }
    return primary;
  }, [resolvedUnixSeconds, selectedStyle, appendRelative]);

  const dualSummary = useMemo(() => {
    if (resolvedUnixSeconds === null) return null;
    const d = new Date(resolvedUnixSeconds * 1000);
    if (Number.isNaN(d.getTime())) return null;

    let localDisplay: string;
    try {
      localDisplay = new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
      }).format(d);
    } catch {
      localDisplay = d.toLocaleString();
    }

    const zuluDisplay = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(
      d.getUTCDate()
    )} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}Z`;

    return { localDisplay, zuluDisplay };
  }, [resolvedUnixSeconds]);

  const handleCopy = async () => {
    if (!generatedTag) return;
    try {
      await navigator.clipboard.writeText(generatedTag);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored if unavailable
    }
  };

  const handleConfirmInsert = () => {
    if (!generatedTag) return;
    onInsert(generatedTag);
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 !m-0 w-screen h-screen z-[1600] flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-sm animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-3xl bg-stone-900 border border-stone-700 shadow-2xl overflow-hidden text-stone-200"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-stone-950/90 border-b border-stone-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-display font-bold text-stone-100">
                {isEditingExisting ? 'Edit Discord Timestamp' : 'Insert Discord Timestamp'}
              </h4>
              <p className="text-xs text-stone-400">
                Displays in each reader&apos;s local timezone in both Discord and the Companion App.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer"
            aria-label="Close timestamp builder"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Input Mode + Quick Jumps */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-stone-950 border border-stone-800 text-xs">
              <button
                type="button"
                onClick={() => handleTimezoneModeChange('local')}
                className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  tzMode === 'local'
                    ? 'bg-amber-500 text-stone-950 font-bold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Local ({localTzLabel})</span>
              </button>
              <button
                type="button"
                onClick={() => handleTimezoneModeChange('utc')}
                className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  tzMode === 'utc'
                    ? 'bg-amber-500 text-stone-950 font-bold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>UTC / Zulu (Z)</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'now', label: 'Now' },
                  { id: 'plus1h', label: '+1h' },
                  { id: 'tonight20', label: 'Tonight 20:00' },
                  { id: 'tomorrow', label: 'Tomorrow 20:00' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleQuickJump(preset.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[11px] font-medium text-stone-300 hover:text-amber-300 cursor-pointer transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Date Calendar + Side-by-Side Time Picker */}
          <div className="p-4 rounded-2xl bg-stone-950/75 border border-stone-800/90 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              {/* Left: Inline Calendar Picker */}
              <div className="md:col-span-7 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                    <CalendarBlank className="w-3.5 h-3.5 text-amber-400" />
                    <span>Date ({tzMode === 'utc' ? 'UTC' : localTzLabel})</span>
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewMonth((m) => shiftMonth(m, -1))}
                      className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                      title="Previous month"
                      aria-label="Previous month"
                    >
                      <CaretLeft className="w-3.5 h-3.5" />
                    </button>

                    <select
                      value={viewMonth.month}
                      onChange={(e) =>
                        setViewMonth((m) => ({ ...m, month: Number(e.target.value) }))
                      }
                      aria-label="Calendar month"
                      className="px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-800 text-xs font-semibold text-stone-100 focus:outline-none focus:border-amber-500/70"
                    >
                      {MONTH_NAMES.map((name, idx) => (
                        <option key={name} value={idx}>
                          {name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={viewMonth.year}
                      onChange={(e) =>
                        setViewMonth((m) => ({ ...m, year: Number(e.target.value) }))
                      }
                      aria-label="Calendar year"
                      className="px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-800 text-xs font-semibold text-stone-100 focus:outline-none focus:border-amber-500/70"
                    >
                      {yearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setViewMonth((m) => shiftMonth(m, 1))}
                      className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                      title="Next month"
                      aria-label="Next month"
                    >
                      <CaretRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-2.5 rounded-2xl bg-stone-900/70 border border-stone-800/90 space-y-1.5">
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {WEEKDAY_LABELS.map((wd) => (
                      <div
                        key={wd}
                        className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 py-1"
                      >
                        {wd}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {calendarCells.map((cellYmd, idx) => {
                      if (!cellYmd) {
                        return <div key={`empty-${idx}`} className="h-8" />;
                      }
                      const dayNum = Number(cellYmd.slice(8, 10));
                      const isSelected = cellYmd === dateStr;
                      const isToday = cellYmd === todayYmd;

                      return (
                        <button
                          key={cellYmd}
                          type="button"
                          onClick={() => setDateStr(cellYmd)}
                          className={`h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-amber-500 text-stone-950 font-bold shadow'
                              : isToday
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/45 hover:bg-amber-500/25'
                              : 'text-stone-200 hover:bg-stone-800'
                          }`}
                        >
                          {dayNum}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Time Panel */}
              <div className="md:col-span-5 p-3.5 rounded-2xl bg-stone-900/75 border border-stone-800/90 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400" />
                      <span>Time ({tzMode === 'utc' ? 'UTC / Z' : localTzLabel})</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                      {hour}:{minute}
                      {second !== '00' || selectedStyle === 'T' ? `:${second}` : ''}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 text-center">
                        Hour
                      </label>
                      <select
                        value={hour}
                        onChange={(e) => setHour(e.target.value)}
                        aria-label="Hour"
                        className="w-full px-2 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-center text-stone-100 focus:outline-none focus:border-amber-500/70"
                      >
                        {HOUR_OPTIONS.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 text-center">
                        Min
                      </label>
                      <select
                        value={minute}
                        onChange={(e) => setMinute(e.target.value)}
                        aria-label="Minute"
                        className="w-full px-2 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-center text-stone-100 focus:outline-none focus:border-amber-500/70"
                      >
                        {MINUTE_SECOND_OPTIONS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 text-center">
                        Sec
                      </label>
                      <select
                        value={second}
                        onChange={(e) => setSecond(e.target.value)}
                        aria-label="Second"
                        className="w-full px-2 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-center text-stone-100 focus:outline-none focus:border-amber-500/70"
                      >
                        {MINUTE_SECOND_OPTIONS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Fine-adjust nudge buttons */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: '-30m', delta: -30 },
                      { label: '-15m', delta: -15 },
                      { label: '+15m', delta: 15 },
                      { label: '+30m', delta: 30 },
                    ].map((nudge) => (
                      <button
                        key={nudge.label}
                        type="button"
                        onClick={() => nudgeMinutes(nudge.delta)}
                        className="py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[11px] font-mono text-stone-300 hover:text-amber-300 cursor-pointer transition-colors"
                      >
                        {nudge.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Time Presets */}
                <div className="space-y-1.5 pt-2 border-t border-stone-800/80">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Quick Time Presets
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {QUICK_TIME_PRESETS.map((preset) => {
                      const active =
                        hour === preset.hour && minute === preset.minute && second === '00';
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setHour(preset.hour);
                            setMinute(preset.minute);
                            setSecond('00');
                          }}
                          className={`py-1.5 rounded-lg border text-[11px] font-mono font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Dual Local + Zulu Summary Strip */}
            {dualSummary && (
              <div className="pt-2.5 border-t border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]">
                <span className="text-stone-300">
                  <span className="text-stone-500 uppercase font-semibold mr-1.5">Local:</span>
                  <span className="font-mono text-amber-200">{dualSummary.localDisplay}</span>
                </span>
                <span className="text-stone-300">
                  <span className="text-stone-500 uppercase font-semibold mr-1.5">Zulu:</span>
                  <span className="font-mono text-sky-300">{dualSummary.zuluDisplay}</span>
                </span>
              </div>
            )}
          </div>

          {/* Style Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-stone-300">
                Display Format Style
              </label>
              <span className="text-[11px] text-stone-500">
                Click a style to preview &amp; select
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DISCORD_TIMESTAMP_STYLE_OPTIONS.map((opt) => {
                const isSelected = selectedStyle === opt.style;
                const preview =
                  resolvedUnixSeconds !== null
                    ? formatDiscordTimestamp(resolvedUnixSeconds, opt.style)
                    : 'Invalid date';
                return (
                  <button
                    key={opt.style}
                    type="button"
                    onClick={() => setSelectedStyle(opt.style)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 shadow-sm'
                        : 'bg-stone-950/75 border-stone-800 hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          isSelected ? 'text-amber-300' : 'text-stone-200'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${
                          isSelected
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-stone-900 border-stone-800 text-stone-400'
                        }`}
                      >
                        :{opt.style}
                      </span>
                    </div>
                    <div className="text-xs text-stone-100 font-medium truncate">
                      {preview}
                    </div>
                    <div className="text-[10px] text-stone-500">{opt.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Relative Countdown Combo */}
          {selectedStyle !== 'R' && (
            <label className="p-3 rounded-xl bg-stone-950/65 border border-stone-800 flex items-start gap-2.5 cursor-pointer hover:border-stone-700 transition-colors">
              <input
                type="checkbox"
                checked={appendRelative}
                onChange={(e) => setAppendRelative(e.target.checked)}
                className="mt-0.5 rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500/40"
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-stone-200">
                  Also append relative countdown
                </div>
                {resolvedUnixSeconds !== null && (
                  <div className="text-[11px] text-stone-400">
                    Preview:{' '}
                    <span className="text-amber-200 font-medium">
                      {formatDiscordTimestamp(resolvedUnixSeconds, selectedStyle)} (
                      {formatDiscordTimestamp(resolvedUnixSeconds, 'R')})
                    </span>
                  </div>
                )}
              </div>
            </label>
          )}

          {/* Generated Syntax Pill */}
          <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Discord Syntax Output
              </div>
              <code className="block text-xs font-mono text-amber-300 truncate">
                {generatedTag || 'Select a valid date and time'}
              </code>
            </div>

            <button
              type="button"
              disabled={!generatedTag}
              onClick={() => void handleCopy()}
              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-amber-400" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-stone-950/90 border-t border-stone-800 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!generatedTag}
            onClick={handleConfirmInsert}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shadow-lg shadow-amber-500/15"
          >
            <Clock className="w-3.5 h-3.5" weight="bold" />
            <span>{isEditingExisting ? 'Update Timestamp' : 'Insert Timestamp'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
