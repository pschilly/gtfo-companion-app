import React, { useMemo, useState } from 'react';
import { TaskForceRibbon } from '../types';
import { stripHtml } from '../utils/formatters';

/**
 * Splits ribbons into military-standard rows:
 * - Max 3 ribbons per row.
 * - If total is not a multiple of 3, the TOP row holds the remainder (centered).
 * - Matching the GTFO web portal generator User::renderRibbonRackPng().
 */
export function getMilitaryRibbonRows<T>(items: T[], maxColumns = 3): T[][] {
  if (!items || items.length === 0) return [];
  const entryCount = items.length;
  const rowsLayout: number[] = [];

  if (entryCount <= maxColumns) {
    rowsLayout.push(entryCount);
  } else {
    const remainder = entryCount % maxColumns;
    if (remainder > 0) {
      rowsLayout.push(remainder);
    }
    let remaining = entryCount - (remainder > 0 ? remainder : 0);
    while (remaining > 0) {
      rowsLayout.push(maxColumns);
      remaining -= maxColumns;
    }
  }

  const result: T[][] = [];
  let currentIndex = 0;
  for (const count of rowsLayout) {
    result.push(items.slice(currentIndex, currentIndex + count));
    currentIndex += count;
  }
  return result;
}

export interface RibbonRackProps {
  ribbons: TaskForceRibbon[];
  rackUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

export const RibbonRack: React.FC<RibbonRackProps> = ({ ribbons, rackUrl, size = 'sm' }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const rows = useMemo(() => getMilitaryRibbonRows(ribbons, 3), [ribbons]);

  if (!ribbons || ribbons.length === 0) return null;

  // If a pre-rendered rack PNG from User::renderRibbonRackPng() is available and hasn't errored
  if (rackUrl && !imageFailed) {
    const heightStyle =
      size === '2xl' ? 'h-28 sm:h-32' : size === 'xl' ? 'h-24 sm:h-28' : size === 'lg' ? 'h-14 sm:h-16' : size === 'md' ? 'h-10 sm:h-12' : 'h-8 sm:h-9';
    return (
      <div className="flex justify-center items-center py-0.5">
        <img
          src={rackUrl}
          alt="Military Ribbon Rack"
          className={`${heightStyle} max-w-full object-contain filter drop-shadow`}
          onError={() => setImageFailed(true)}
          loading="lazy"
        />
      </div>
    );
  }

  // Fallback: stacked dynamic CSS ribbon tiles matching military order of precedence
  // Aspect ratio is 220:56 (~3.93:1) with seamless 0px gap between tiles
  const tileDims =
    size === '2xl'
      ? 'w-40 h-10 text-base'
      : size === 'xl'
      ? 'w-32 h-8 text-sm'
      : size === 'lg'
      ? 'w-24 h-6 text-xs'
      : size === 'md'
      ? 'w-[72px] h-[18px] text-[11px] leading-none'
      : 'w-14 h-3.5 text-[10px] leading-none';

  const numeralHeight =
    size === '2xl'
      ? 'h-6'
      : size === 'xl'
      ? 'h-5'
      : size === 'lg'
      ? 'h-4'
      : size === 'md'
      ? 'h-3.5'
      : 'h-3';

  return (
    <div className="flex flex-col items-center justify-center gap-0 py-0.5">
      {rows.map((row, rIdx) => (
        <div key={rIdx} className="flex justify-center items-center gap-0">
          {row.map((ribbon, cIdx) => (
            <div
              key={ribbon.id || `${rIdx}-${cIdx}`}
              title={`${ribbon.name}${ribbon.description ? `: ${stripHtml(ribbon.description)}` : ''}${
                ribbon.issueCount && ribbon.issueCount > 1 ? ` (${ribbon.issueCount}x)` : ''
              }`}
              className={`relative ${tileDims} overflow-hidden border border-stone-800/80 shadow-sm shrink-0 bg-stone-900 group/ribbon cursor-help`}
            >
              <img
                src={ribbon.ribbonUrl}
                alt={ribbon.name}
                className="w-full h-full object-fill"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              {ribbon.issueCount && ribbon.issueCount > 1 && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  {ribbon.numeralUrl ? (
                    <img
                      src={ribbon.numeralUrl}
                      alt={`${ribbon.issueCount}x`}
                      className={`${numeralHeight} max-w-full object-contain filter drop-shadow`}
                    />
                  ) : (
                    <span className="font-mono font-black text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                      {ribbon.issueCount}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};
