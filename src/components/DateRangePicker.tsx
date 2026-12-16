import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarBlank, CaretLeft, CaretRight, X } from '@phosphor-icons/react';

export interface DateRangeValue {
  from: string;
  to: string;
}

export interface DateRangePreset {
  id: string;
  label: string;
  from: string;
  to: string;
}

export interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  placeholder?: string;
  presets?: DateRangePreset[];
  ariaLabel?: string;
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

function toYmd(year: number, monthIndex: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

function dateToYmd(date: Date): string {
  return toYmd(date.getFullYear(), date.getMonth(), date.getDate());
}

function getCalendarPeriodBounds(reference: Date = new Date()): {
  todayStr: string;
  thisMonthStart: string;
  thisMonthEnd: string;
  lastMonthStart: string;
  lastMonthEnd: string;
  thisQuarterStart: string;
  thisQuarterEnd: string;
  lastQuarterStart: string;
  lastQuarterEnd: string;
  thisYearStart: string;
  thisYearEnd: string;
} {
  const year = reference.getFullYear();
  const month = reference.getMonth();
  const today = new Date(year, month, reference.getDate());
  const todayStr = dateToYmd(today);

  const thisMonthStart = toYmd(year, month, 1);
  const thisMonthEnd = dateToYmd(new Date(year, month + 1, 0));

  const lastMonthEndDate = new Date(year, month, 0);
  const lastMonthStart = toYmd(lastMonthEndDate.getFullYear(), lastMonthEndDate.getMonth(), 1);
  const lastMonthEnd = dateToYmd(lastMonthEndDate);

  const currentQuarterStartMonth = Math.floor(month / 3) * 3;
  const thisQuarterStart = toYmd(year, currentQuarterStartMonth, 1);
  const thisQuarterEnd = dateToYmd(new Date(year, currentQuarterStartMonth + 3, 0));

  const lastQuarterEndDate = new Date(year, currentQuarterStartMonth, 0);
  const lastQuarterStartDate = new Date(
    lastQuarterEndDate.getFullYear(),
    lastQuarterEndDate.getMonth() - 2,
    1
  );
  const lastQuarterStart = dateToYmd(lastQuarterStartDate);
  const lastQuarterEnd = dateToYmd(lastQuarterEndDate);

  const thisYearStart = toYmd(year, 0, 1);
  const thisYearEnd = toYmd(year, 11, 31);

  return {
    todayStr,
    thisMonthStart,
    thisMonthEnd,
    lastMonthStart,
    lastMonthEnd,
    thisQuarterStart,
    thisQuarterEnd,
    lastQuarterStart,
    lastQuarterEnd,
    thisYearStart,
    thisYearEnd,
  };
}

export function getGradingBoardDatePresets(reference: Date = new Date()): DateRangePreset[] {
  const b = getCalendarPeriodBounds(reference);

  return [
    { id: 'this_month', label: 'This Month', from: b.thisMonthStart, to: b.thisMonthEnd },
    { id: 'last_month', label: 'Last Month', from: b.lastMonthStart, to: b.lastMonthEnd },
    { id: 'this_quarter', label: 'This Quarter', from: b.thisQuarterStart, to: b.thisQuarterEnd },
    { id: 'last_quarter', label: 'Last Quarter', from: b.lastQuarterStart, to: b.lastQuarterEnd },
    { id: 'this_year', label: 'This Year', from: b.thisYearStart, to: b.thisYearEnd },
    { id: 'all_time', label: 'All Time', from: '', to: '' },
  ];
}

export function getDefaultGradingBoardDateRange(reference: Date = new Date()): DateRangeValue {
  const presets = getGradingBoardDatePresets(reference);
  const first = presets[0];
  return { from: first.from, to: first.to };
}

function shiftMonth(coord: MonthCoord, delta: number): MonthCoord {
  const total = coord.year * 12 + coord.month + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return { year: nextYear, month: nextMonth };
}

function formatReadableYmd(ymd: string): string {
  const parsed = parseYmd(ymd);
  if (!parsed) return ymd;
  const d = new Date(parsed.year, parsed.month, parsed.day);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function daysBetweenInclusive(fromYmd: string, toYmdStr: string): number | null {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmdStr);
  if (!a || !b) return null;
  const msA = Date.UTC(a.year, a.month, a.day);
  const msB = Date.UTC(b.year, b.month, b.day);
  return Math.round(Math.abs(msB - msA) / 86_400_000) + 1;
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

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  value,
  onChange,
  placeholder = 'All Dates',
  presets: customPresets,
  ariaLabel = 'Select Date Range',
  className = '',
}) => {
  const todayYmd = useMemo(() => dateToYmd(new Date()), []);
  const currentYear = useMemo(() => new Date().getFullYear(), []);

  const [isOpen, setIsOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(value.from);
  const [draftTo, setDraftTo] = useState(value.to);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [leftMonth, setLeftMonth] = useState<MonthCoord>(() => {
    const now = new Date();
    return shiftMonth({ year: now.getFullYear(), month: now.getMonth() }, -1);
  });

  const rightMonth = useMemo(() => shiftMonth(leftMonth, 1), [leftMonth]);

  const openModal = () => {
    setDraftFrom(value.from || '');
    setDraftTo(value.to || '');
    setHoverDate(null);

    const anchor = parseYmd(value.to || value.from || todayYmd);
    if (anchor) {
      setLeftMonth(shiftMonth({ year: anchor.year, month: anchor.month }, -1));
    } else {
      const now = new Date();
      setLeftMonth(shiftMonth({ year: now.getFullYear(), month: now.getMonth() }, -1));
    }
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const defaultPresets = useMemo<DateRangePreset[]>(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const daysAgo = (n: number) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - n);
      return dateToYmd(d);
    };
    const b = getCalendarPeriodBounds(now);

    return [
      { id: '7d', label: 'Last 7 Days', from: daysAgo(6), to: b.todayStr },
      { id: '30d', label: 'Last 30 Days', from: daysAgo(29), to: b.todayStr },
      { id: '90d', label: 'Last 90 Days', from: daysAgo(89), to: b.todayStr },
      { id: 'this_month', label: 'This Month', from: b.thisMonthStart, to: b.todayStr },
      { id: 'last_month', label: 'Last Month', from: b.lastMonthStart, to: b.lastMonthEnd },
      { id: 'this_quarter', label: 'This Quarter', from: b.thisQuarterStart, to: b.thisQuarterEnd },
      { id: 'last_quarter', label: 'Last Quarter', from: b.lastQuarterStart, to: b.lastQuarterEnd },
      { id: 'this_year', label: 'This Year', from: b.thisYearStart, to: b.todayStr },
      { id: 'all', label: 'All Time', from: '', to: '' },
    ];
  }, []);

  const activePresets = customPresets && customPresets.length > 0 ? customPresets : defaultPresets;

  const matchedPreset = useMemo(() => {
    if (!value.from && !value.to) return null;
    return (
      activePresets.find((preset) => preset.from === value.from && preset.to === value.to) ?? null
    );
  }, [activePresets, value.from, value.to]);

  const rawRangeLabel = useMemo(() => {
    if (value.from && value.to) {
      if (value.from === value.to) {
        return formatReadableYmd(value.from);
      }
      return `${formatReadableYmd(value.from)} – ${formatReadableYmd(value.to)}`;
    }
    if (value.from) {
      return `From ${formatReadableYmd(value.from)}`;
    }
    if (value.to) {
      return `Up to ${formatReadableYmd(value.to)}`;
    }
    return placeholder;
  }, [placeholder, value.from, value.to]);

  const triggerLabel = matchedPreset ? matchedPreset.label : rawRangeLabel;
  const triggerTitle = matchedPreset ? `${matchedPreset.label}: ${rawRangeLabel}` : rawRangeLabel;

  const hasValue = Boolean(value.from || value.to);

  // Ordered preview bounds while hovering or once range is complete
  const previewBounds = useMemo(() => {
    if (!draftFrom) {
      return { start: '', end: '' };
    }
    if (draftTo) {
      return draftFrom <= draftTo
        ? { start: draftFrom, end: draftTo }
        : { start: draftTo, end: draftFrom };
    }
    if (hoverDate) {
      return draftFrom <= hoverDate
        ? { start: draftFrom, end: hoverDate }
        : { start: hoverDate, end: draftFrom };
    }
    return { start: draftFrom, end: draftFrom };
  }, [draftFrom, draftTo, hoverDate]);

  const handleDayClick = (ymd: string) => {
    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftFrom(ymd);
      setDraftTo('');
      setHoverDate(null);
      return;
    }

    if (ymd < draftFrom) {
      setDraftTo(draftFrom);
      setDraftFrom(ymd);
    } else {
      setDraftTo(ymd);
    }
    setHoverDate(null);
  };

  const applyPresetRange = (from: string, to: string) => {
    setDraftFrom(from);
    setDraftTo(to);
    setHoverDate(null);
    const anchor = parseYmd(to || from || todayYmd);
    if (anchor) {
      setLeftMonth(shiftMonth({ year: anchor.year, month: anchor.month }, -1));
    }
  };

  const presets = activePresets;

  const yearOptions = useMemo(() => {
    const list: number[] = [];
    for (let y = Math.max(currentYear, 2026); y >= 2020; y--) {
      list.push(y);
    }
    return list;
  }, [currentYear]);

  const draftSummary = useMemo(() => {
    if (!draftFrom && !draftTo) {
      return 'All dates selected';
    }
    if (draftFrom && !draftTo) {
      return `${formatReadableYmd(draftFrom)} → Select end date (or Apply for single day)`;
    }
    const start = draftFrom <= draftTo ? draftFrom : draftTo;
    const end = draftFrom <= draftTo ? draftTo : draftFrom;
    const days = daysBetweenInclusive(start, end);
    return `${formatReadableYmd(start)} → ${formatReadableYmd(end)}${days ? ` (${days} day${days === 1 ? '' : 's'})` : ''}`;
  }, [draftFrom, draftTo]);

  const handleApply = () => {
    if (!draftFrom && !draftTo) {
      onChange({ from: '', to: '' });
      setIsOpen(false);
      return;
    }
    const rawFrom = draftFrom || draftTo;
    const rawTo = draftTo || draftFrom;
    if (rawFrom <= rawTo) {
      onChange({ from: rawFrom, to: rawTo });
    } else {
      onChange({ from: rawTo, to: rawFrom });
    }
    setIsOpen(false);
  };

  const handleClearAndClose = () => {
    setDraftFrom('');
    setDraftTo('');
    onChange({ from: '', to: '' });
    setIsOpen(false);
  };

  const renderCalendarPane = (coord: MonthCoord, pane: 'left' | 'right') => {
    const cells = getMonthGrid(coord);

    return (
      <div className="flex-1 min-w-[260px] space-y-2.5">
        {/* Month Header */}
        <div className="flex items-center justify-between gap-2 px-1">
          {pane === 'left' ? (
            <button
              type="button"
              onClick={() => setLeftMonth((m) => shiftMonth(m, -1))}
              className="w-7 h-7 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 flex items-center justify-center cursor-pointer"
              aria-label="Previous month"
            >
              <CaretLeft className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="w-7" />
          )}

          {pane === 'left' ? (
            <div className="flex items-center gap-1.5">
              <select
                value={coord.month}
                onChange={(e) =>
                  setLeftMonth((m) => ({ ...m, month: Number(e.target.value) }))
                }
                aria-label="Select month"
                className="h-7 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs font-semibold text-stone-200 focus:outline-none focus:border-amber-500/60"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={coord.year}
                onChange={(e) =>
                  setLeftMonth((m) => ({ ...m, year: Number(e.target.value) }))
                }
                aria-label="Select year"
                className="h-7 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs font-semibold text-stone-200 focus:outline-none focus:border-amber-500/60"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="text-xs font-display font-bold text-stone-200">
              {MONTH_NAMES[coord.month]} {coord.year}
            </span>
          )}

          {pane === 'right' ? (
            <button
              type="button"
              onClick={() => setLeftMonth((m) => shiftMonth(m, 1))}
              className="w-7 h-7 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 flex items-center justify-center cursor-pointer"
              aria-label="Next month"
            >
              <CaretRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="w-7" />
          )}
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-0.5 text-center">
          {WEEKDAY_LABELS.map((wd) => (
            <div
              key={wd}
              className="py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500"
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div
          className="grid grid-cols-7 gap-y-1 text-center"
          onMouseLeave={() => setHoverDate(null)}
        >
          {cells.map((ymd, idx) => {
            if (!ymd) {
              return <div key={`empty-${idx}`} className="h-8" />;
            }

            const dayNum = Number(ymd.slice(8, 10));
            const isStart = Boolean(previewBounds.start && ymd === previewBounds.start);
            const isEnd = Boolean(previewBounds.end && ymd === previewBounds.end);
            const isCap = isStart || isEnd;
            const isInRange = Boolean(
              previewBounds.start &&
                previewBounds.end &&
                ymd > previewBounds.start &&
                ymd < previewBounds.end
            );
            const isToday = ymd === todayYmd;

            return (
              <button
                key={ymd}
                type="button"
                onClick={() => handleDayClick(ymd)}
                onMouseEnter={() => {
                  if (draftFrom && !draftTo) {
                    setHoverDate(ymd);
                  }
                }}
                className={`h-8 text-xs font-mono tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                  isCap
                    ? 'bg-amber-500 text-stone-950 font-bold rounded-lg shadow-sm shadow-amber-500/20'
                    : isInRange
                      ? 'bg-amber-500/15 text-amber-100 rounded-none'
                      : 'text-stone-300 hover:bg-stone-800 rounded-lg'
                } ${isToday && !isCap ? 'ring-1 ring-amber-400/50' : ''}`}
              >
                {dayNum}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className={`relative flex items-center ${className}`}>
        <button
          type="button"
          onClick={openModal}
          title={triggerTitle}
          className={`w-full h-9 pl-3 ${
            hasValue ? 'pr-8' : 'pr-3'
          } rounded-lg bg-stone-900 hover:bg-stone-900/90 border border-stone-800 hover:border-stone-700 text-xs text-left flex items-center gap-2 transition-colors cursor-pointer focus:outline-none focus:border-amber-500/60`}
        >
          <CalendarBlank className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className={`truncate ${hasValue ? 'text-stone-100 font-medium' : 'text-stone-400'}`}>
            {triggerLabel}
          </span>
        </button>

        {hasValue && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange({ from: '', to: '' });
            }}
            aria-label="Clear date range"
            className="absolute right-2 p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1490] bg-stone-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl rounded-2xl border border-stone-800 bg-stone-900 shadow-2xl overflow-hidden flex flex-col"
            >
              {/* Modal Header */}
              <div className="px-5 py-3.5 border-b border-stone-800 bg-stone-950/85 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CalendarBlank className="w-4 h-4 text-emerald-400" weight="duotone" />
                  <h3 className="font-display font-bold text-sm text-stone-100">
                    Select Date Range
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-7 h-7 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center cursor-pointer"
                  aria-label="Close date picker"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Dual Picker Body */}
              <div className="p-5 flex flex-col md:flex-row gap-5">
                {/* Quick Presets */}
                <div className="md:w-40 shrink-0 md:border-r md:border-stone-800 md:pr-4 flex flex-wrap md:flex-col gap-1.5">
                  <span className="w-full text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-0.5">
                    Presets
                  </span>
                  {presets.map((preset) => {
                    const isActive =
                      draftFrom === preset.from && draftTo === preset.to;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPresetRange(preset.from, preset.to)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs text-left font-medium transition-colors cursor-pointer border ${
                          isActive
                            ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                            : 'bg-stone-950/60 border-stone-800/80 text-stone-300 hover:bg-stone-800'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {/* Side-by-Side Calendars */}
                <div className="flex-1 flex flex-col sm:flex-row gap-5 overflow-x-auto">
                  {renderCalendarPane(leftMonth, 'left')}
                  {renderCalendarPane(rightMonth, 'right')}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 border-t border-stone-800 bg-stone-950/85 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-mono text-stone-300">{draftSummary}</span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearAndClose}
                    className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-medium text-stone-400 hover:text-stone-200 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApply}
                    className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs shadow-sm shadow-amber-500/20 cursor-pointer"
                  >
                    Apply Range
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
