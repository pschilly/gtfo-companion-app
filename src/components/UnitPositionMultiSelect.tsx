import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CaretDown, Check, X } from '@phosphor-icons/react';

export interface UnitPositionMultiSelectProps {
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  className?: string;
}

export const UnitPositionMultiSelect: React.FC<UnitPositionMultiSelectProps> = ({
  options,
  value,
  onChange,
  placeholder = 'All Units / Positions',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [draftSelected, setDraftSelected] = useState<string[]>(value);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const mergedOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of options) {
      const cleaned = opt.trim();
      if (cleaned && !map.has(cleaned.toLowerCase())) {
        map.set(cleaned.toLowerCase(), cleaned);
      }
    }
    for (const sel of value) {
      const cleaned = sel.trim();
      if (cleaned && !map.has(cleaned.toLowerCase())) {
        map.set(cleaned.toLowerCase(), cleaned);
      }
    }
    return Array.from(map.values());
  }, [options, value]);

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mergedOptions;
    return mergedOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [mergedOptions, searchQuery]);

  const openDropdown = () => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    setDraftSelected(value);
    setSearchQuery('');
    setIsOpen(true);
  };

  const toggleDraftOption = (opt: string) => {
    setDraftSelected((prev) => {
      const lower = opt.toLowerCase();
      const exists = prev.some((item) => item.toLowerCase() === lower);
      if (exists) {
        return prev.filter((item) => item.toLowerCase() !== lower);
      }
      return [...prev, opt];
    });
  };

  const isDraftChecked = (opt: string): boolean => {
    const lower = opt.toLowerCase();
    return draftSelected.some((item) => item.toLowerCase() === lower);
  };

  const triggerLabel =
    value.length === 0
      ? placeholder
      : value.length === 1
        ? value[0]
        : `${value.length} Selected`;

  const hasValue = value.length > 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <button
          type="button"
          onClick={openDropdown}
          title={hasValue ? value.join(', ') : placeholder}
          className={`w-full h-9 pl-2.5 ${
            hasValue ? 'pr-12' : 'pr-8'
          } rounded-lg bg-stone-900 hover:bg-stone-900/90 border border-stone-800 hover:border-stone-700 text-xs text-left flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none focus:border-amber-500/60`}
        >
          <span
            className={`truncate ${
              hasValue ? 'text-stone-100 font-medium' : 'text-stone-300'
            }`}
          >
            {triggerLabel}
          </span>
        </button>

        {hasValue && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
              setIsOpen(false);
            }}
            aria-label="Clear selected units or positions"
            className="absolute right-7 p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}

        <CaretDown
          className={`w-3.5 h-3.5 text-stone-400 pointer-events-none absolute right-2.5 transition-transform ${
            isOpen ? 'rotate-180 text-amber-400' : ''
          }`}
        />
      </div>

      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-full min-w-[260px] z-[120] rounded-xl border border-stone-700 bg-stone-900 shadow-2xl overflow-hidden flex flex-col">
          {/* Quick Header */}
          <div className="px-3 py-2 border-b border-stone-800 bg-stone-950/85 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-stone-300">
              {draftSelected.length === 0
                ? 'All Units / Positions'
                : `${draftSelected.length} selected`}
            </span>
            <div className="flex items-center gap-2">
              {mergedOptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftSelected(mergedOptions)}
                  className="text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
                >
                  Select All
                </button>
              )}
              {draftSelected.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftSelected([])}
                  className="text-stone-400 hover:text-stone-200 font-medium cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Search input when list is large */}
          {mergedOptions.length > 6 && (
            <div className="p-2 border-b border-stone-800/80 bg-stone-950/50">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter units / positions..."
                className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
          )}

          {/* Checkbox list */}
          <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="py-4 px-2 text-center text-xs text-stone-500">
                No matching units / positions
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = isDraftChecked(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggleDraftOption(opt)}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs text-left flex items-center gap-2 transition-colors cursor-pointer ${
                      checked
                        ? 'bg-amber-500/15 text-amber-200'
                        : 'text-stone-300 hover:bg-stone-800/80'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-amber-500 border-amber-400 text-stone-950'
                          : 'border-stone-700 bg-stone-950'
                      }`}
                    >
                      {checked && <Check className="w-2.5 h-2.5" weight="bold" />}
                    </span>
                    <span className="font-mono truncate">{opt}</span>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-3 py-2 border-t border-stone-800 bg-stone-950/85 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDraftSelected([]);
                onChange([]);
                setIsOpen(false);
              }}
              className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[11px] font-medium text-stone-400 hover:text-stone-200 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-stone-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(draftSelected);
                setIsOpen(false);
              }}
              className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-[11px] cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
