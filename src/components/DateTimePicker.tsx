import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarBlank, CaretLeft, CaretRight, Clock, X } from '@phosphor-icons/react';

export interface DateTimePickerProps {
  mode?: 'datetime' | 'date';
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minDate?: string; // YYYY-MM-DD
  clearable?: boolean;
  className?: string;
}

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

const QUICK_TIME_PRESETS: Array<{ hour: string; minute: string; label: string }> = [
  { hour: '18', minute: '00', label: '18:00' },
  { hour: '19', minute: '00', label: '19:00' },
  { hour: '19', minute: '30', label: '19:30' },
  { hour: '20', minute: '00', label: '20:00' },
  { hour: '20', minute: '30', label: '20:30' },
  { hour: '21', minute: '00', label: '21:00' },
  { hour: '22', minute: '00', label: '22:00' },
];

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function toYmd(year: number, monthIndex: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateToYmd(date: Date): string {
  return toYmd(date.getFullYear(), date.getMonth(), date.getDate());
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

function parsePickerValue(raw: string): {
  datePart: string;
  hour: string;
  minute: string;
} {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { datePart: '', hour: '20', minute: '00' };
  }
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!match) {
    return { datePart: '', hour: '20', minute: '00' };
  }
  return {
    datePart: match[1],
    hour: match[2] || '20',
    minute: match[3] || '00',
  };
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

function formatReadableDateTime(datePart: string, hour: string, minute: string, mode: 'datetime' | 'date'): string {
  const parsed = parseYmd(datePart);
  if (!parsed) return datePart;
  const d = new Date(parsed.year, parsed.month, parsed.day);
  const dateStr = d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (mode === 'date') {
    return dateStr;
  }
  return `${dateStr} • ${hour}:${minute}`;
}

function formatUtcEquivalent(datePart: string, hour: string, minute: string): string | null {
  const parsed = parseYmd(datePart);
  if (!parsed) return null;
  const d = new Date(parsed.year, parsed.month, parsed.day, Number(hour), Number(minute), 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  const utcH = String(d.getUTCHours()).padStart(2, '0');
  const utcM = String(d.getUTCMinutes()).padStart(2, '0');
  return `${utcH}:${utcM}Z`;
}

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  mode = 'datetime',
  value,
  onChange,
  placeholder,
  disabled = false,
  minDate,
  clearable = false,
  className = '',
}) => {
  const todayYmd = useMemo(() => dateToYmd(new Date()), []);
  const currentYear = useMemo(() => new Date().getFullYear(), []);

  const [isOpen, setIsOpen] = useState(false);
  const [draftDate, setDraftDate] = useState('');
  const [draftHour, setDraftHour] = useState('20');
  const [draftMinute, setDraftMinute] = useState('00');
  const [viewMonth, setViewMonth] = useState<MonthCoord>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const parsedValue = useMemo(() => parsePickerValue(value), [value]);

  const openModal = () => {
    if (disabled) return;
    const parsed = parsePickerValue(value);
    const initialDate = parsed.datePart || (minDate && minDate > todayYmd ? minDate : todayYmd);
    setDraftDate(initialDate);
    setDraftHour(parsed.hour);
    setDraftMinute(parsed.minute);

    const anchor = parseYmd(initialDate);
    if (anchor) {
      setViewMonth({ year: anchor.year, month: anchor.month });
    } else {
      const now = new Date();
      setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
    }
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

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

  const triggerText = useMemo(() => {
    if (!parsedValue.datePart) {
      return placeholder || (mode === 'date' ? 'Select date...' : 'Select date & time...');
    }
    return formatReadableDateTime(parsedValue.datePart, parsedValue.hour, parsedValue.minute, mode);
  }, [mode, parsedValue, placeholder]);

  const utcTimeText = useMemo(() => {
    if (mode !== 'datetime' || !draftDate) return null;
    return formatUtcEquivalent(draftDate, draftHour, draftMinute);
  }, [draftDate, draftHour, draftMinute, mode]);

  const handleQuickJump = (daysOffset: number) => {
    const target = new Date();
    target.setDate(target.getDate() + daysOffset);
    const ymd = dateToYmd(target);
    const clampedYmd = minDate && ymd < minDate ? minDate : ymd;
    setDraftDate(clampedYmd);
    const parsed = parseYmd(clampedYmd);
    if (parsed) {
      setViewMonth({ year: parsed.year, month: parsed.month });
    }
  };

  const handleApply = () => {
    if (!draftDate) {
      onChange('');
      setIsOpen(false);
      return;
    }
    if (mode === 'date') {
      onChange(draftDate);
    } else {
      onChange(`${draftDate}T${draftHour}:${draftMinute}`);
    }
    setIsOpen(false);
  };

  const handleClear = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    onChange('');
    setIsOpen(false);
  };

  return (
    <>
      <div className={`relative flex items-center ${className}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={openModal}
          className={`w-full px-3 py-2 rounded-xl bg-stone-950 border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            parsedValue.datePart
              ? 'border-stone-800 hover:border-amber-500/60 text-stone-100'
              : 'border-stone-800 hover:border-stone-700 text-stone-400'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <CalendarBlank className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate font-medium">{triggerText}</span>
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            {clearable && parsedValue.datePart && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                onClick={handleClear}
                title="Clear date"
                className="p-0.5 rounded hover:bg-stone-800 text-stone-500 hover:text-stone-200"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            {mode === 'datetime' && <Clock className="w-3.5 h-3.5 text-stone-500" />}
          </span>
        </button>
      </div>

      {isOpen &&
        createPortal(
          <div
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
            }}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1600] flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden flex flex-col"
            >
              {/* Header */}
              <div className="px-5 py-4 bg-stone-950/90 border-b border-stone-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                    <CalendarBlank className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-display font-bold uppercase tracking-wider text-stone-100">
                      {mode === 'date' ? 'Select Date' : 'Select Date & Local Time'}
                    </h4>
                    <p className="text-[11px] text-stone-400">
                      {draftDate
                        ? formatReadableDateTime(draftDate, draftHour, draftMinute, mode)
                        : 'Choose a date below'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4">
                {/* Quick date shortcuts */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: 'Today', days: 0 },
                      { label: 'Tomorrow', days: 1 },
                      { label: '+7 Days', days: 7 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleQuickJump(preset.days)}
                        className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[11px] font-medium text-stone-300 cursor-pointer transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setViewMonth((m) => shiftMonth(m, -1))}
                      className="p-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                      title="Previous month"
                    >
                      <CaretLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMonth((m) => shiftMonth(m, 1))}
                      className="p-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                      title="Next month"
                    >
                      <CaretRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Month & Year selectors */}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={viewMonth.month}
                    onChange={(e) =>
                      setViewMonth((m) => ({ ...m, month: Number(e.target.value) }))
                    }
                    className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs font-semibold text-stone-100 focus:outline-none focus:border-amber-500"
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
                    className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs font-semibold text-stone-100 focus:outline-none focus:border-amber-500"
                  >
                    {yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Weekday headers + Day cells */}
                <div className="p-3 rounded-2xl bg-stone-950/75 border border-stone-800/90 space-y-2">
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
                      const isSelected = cellYmd === draftDate;
                      const isToday = cellYmd === todayYmd;
                      const isDisabled = Boolean(minDate && cellYmd < minDate);

                      return (
                        <button
                          key={cellYmd}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => setDraftDate(cellYmd)}
                          onDoubleClick={() => {
                            if (mode === 'date' && !isDisabled) {
                              onChange(cellYmd);
                              setIsOpen(false);
                            }
                          }}
                          className={`h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                            isDisabled
                              ? 'text-stone-700 cursor-not-allowed'
                              : isSelected
                                ? 'bg-amber-500 text-stone-950 font-bold shadow cursor-pointer'
                                : isToday
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/45 hover:bg-amber-500/25 cursor-pointer'
                                  : 'text-stone-200 hover:bg-stone-800 cursor-pointer'
                          }`}
                        >
                          {dayNum}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time selector */}
                {mode === 'datetime' && (
                  <div className="p-3.5 rounded-2xl bg-stone-950/75 border border-stone-800/90 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                        <span>Time (Local)</span>
                      </span>
                      {utcTimeText && (
                        <span className="text-[11px] font-mono text-stone-400">
                          UTC: {utcTimeText}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          Hour
                        </label>
                        <select
                          value={draftHour}
                          onChange={(e) => setDraftHour(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500"
                        >
                          {HOUR_OPTIONS.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          Minute
                        </label>
                        <select
                          value={draftMinute}
                          onChange={(e) => setDraftMinute(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500"
                        >
                          {MINUTE_OPTIONS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_TIME_PRESETS.map((preset) => {
                        const active =
                          draftHour === preset.hour && draftMinute === preset.minute;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setDraftHour(preset.hour);
                              setDraftMinute(preset.minute);
                            }}
                            className={`px-2 py-1 rounded-lg border text-[11px] font-mono font-medium cursor-pointer transition-colors ${
                              active
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                                : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 bg-stone-950 border-t border-stone-800 flex items-center justify-between gap-2">
                {clearable ? (
                  <button
                    type="button"
                    onClick={() => handleClear()}
                    className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-medium text-stone-300 cursor-pointer"
                  >
                    Clear
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApply}
                    className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
