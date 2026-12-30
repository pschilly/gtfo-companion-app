import React, { useMemo, useState } from 'react';
import { RibbonRackBadge, TaskForceRibbon } from '../types';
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

function chunkRows<T>(items: T[], maxColumns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += maxColumns) {
    rows.push(items.slice(i, i + maxColumns));
  }
  return rows;
}

export const RIBBON_RACK_FELT_STYLE: React.CSSProperties = {
  backgroundColor: '#261e18',
  backgroundImage:
    "radial-gradient(ellipse at center, rgba(38, 30, 24, 0.42) 0%, rgba(18, 13, 10, 0.78) 100%), url('/images/ribbon-rack-felt.jpg?v=2')",
  backgroundSize: '100% 100%, 340px auto',
  backgroundRepeat: 'no-repeat, repeat',
  backgroundPosition: 'center, center',
};

export interface RibbonRackProps {
  ribbons: TaskForceRibbon[];
  badges?: RibbonRackBadge[];
  rackUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

function getBadgeTooltip(badge: RibbonRackBadge): string {
  if (badge.kind === 'service' || badge.kind === 'special') {
    return badge.name;
  }
  const variantSuffix =
    badge.variant === 'co'
      ? ' [CO]'
      : badge.variant === 'xo'
      ? ' [XO]'
      : badge.variant === 'instructor'
      ? ' [Instructor]'
      : '';
  return `${badge.code} — ${badge.name}${variantSuffix}`;
}

function renderCenteredBadgeRows(
  bandBadges: RibbonRackBadge[],
  maxCols: number,
  heightClass: string,
  gapClass: string,
  wrapperClassName: string
): React.ReactNode {
  if (!bandBadges || bandBadges.length === 0) return null;

  const rows = chunkRows(bandBadges, maxCols);

  return (
    <div className={`flex flex-col items-center justify-center ${gapClass} w-full ${wrapperClassName}`}>
      {rows.map((row, rIdx) => (
        <div key={rIdx} className={`flex items-center justify-center ${gapClass} flex-nowrap max-w-full`}>
          {row.map((badge) => {
            const label = getBadgeTooltip(badge);
            return (
              <img
                key={`${badge.kind}-${badge.id}-${badge.code}`}
                src={badge.badgeUrl}
                alt={label}
                title={label}
                className={`${heightClass} w-auto max-w-full object-contain filter drop-shadow cursor-help shrink`}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export const RibbonRack: React.FC<RibbonRackProps> = ({ ribbons, badges, rackUrl, size = 'sm' }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const rows = useMemo(() => getMilitaryRibbonRows(ribbons || [], 3), [ribbons]);

  const flightBadges = useMemo(
    () => (badges || []).filter((b) => b.badgeUrl && b.kind === 'flight').slice(0, 1),
    [badges]
  );
  const middleBadges = useMemo(() => {
    const support = (badges || []).filter((b) => b.badgeUrl && b.kind === 'support');
    let special = (badges || []).filter((b) => b.badgeUrl && b.kind === 'special');

    const isFounder = (b: RibbonRackBadge) =>
      /found(er|ing)/i.test(b.code || '') || /found(er|ing)/i.test(b.name || '');

    if (special.some(isFounder)) {
      special = special.filter((b) => isFounder(b) || b.category !== 'council');
    }

    return [...support, ...special];
  }, [badges]);
  const serviceBadges = useMemo(
    () => (badges || []).filter((b) => b.badgeUrl && b.kind === 'service'),
    [badges]
  );

  const hasRibbons = Boolean(ribbons && ribbons.length > 0);
  const hasBadges = flightBadges.length > 0 || middleBadges.length > 0 || serviceBadges.length > 0;

  if (!hasRibbons && !hasBadges) return null;

  // If a pre-rendered rack PNG from User::renderRibbonRackPng() is available and hasn't errored
  if (rackUrl && !imageFailed) {
    const heightStyle =
      size === '2xl'
        ? hasBadges
          ? 'max-h-[460px]'
          : 'h-28 sm:h-32'
        : size === 'xl'
        ? hasBadges
          ? 'max-h-96'
          : 'h-24 sm:h-28'
        : size === 'lg'
        ? hasBadges
          ? 'max-h-72'
          : 'h-14 sm:h-16'
        : size === 'md'
        ? hasBadges
          ? 'max-h-48'
          : 'h-10 sm:h-12'
        : hasBadges
        ? 'max-h-36'
        : 'h-8 sm:h-9';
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

  // Fallback: stacked dynamic CSS 4-tier layout:
  // 1) Flight Qualification Badge (centered, max 1)
  // 2) Award Ribbons (centered, max 3 wide, top remainder centered)
  // 3) Support Badges | Council / Founder / Special Badges (centered, max 3 wide, uniform size)
  // 4) Time Served Service Stripe (centered alone on bottom row)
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

  const flightBadgeHeight =
    size === '2xl'
      ? 'h-56'
      : size === 'xl'
      ? 'h-48'
      : size === 'lg'
      ? 'h-36'
      : size === 'md'
      ? 'h-24'
      : 'h-16';

  const supportBadgeHeight =
    size === '2xl'
      ? 'h-[116px]'
      : size === 'xl'
      ? 'h-24'
      : size === 'lg'
      ? 'h-[78px]'
      : size === 'md'
      ? 'h-[58px]'
      : 'h-11';

  const bottomBadgeHeight =
    size === '2xl'
      ? 'h-20'
      : size === 'xl'
      ? 'h-16'
      : size === 'lg'
      ? 'h-14'
      : size === 'md'
      ? 'h-10'
      : 'h-8';

  const stackMaxWidth =
    size === '2xl'
      ? 'max-w-[540px]'
      : size === 'xl'
      ? 'max-w-[460px]'
      : size === 'lg'
      ? 'max-w-[340px]'
      : size === 'md'
      ? 'max-w-[240px]'
      : 'max-w-[180px]';

  const isLarge = size === '2xl' || size === 'xl' || size === 'lg';
  const flightGapClass = hasRibbons || middleBadges.length > 0 || serviceBadges.length > 0 ? (isLarge ? 'mb-2.5' : 'mb-1.5') : '';
  const supportGapTopClass = hasRibbons ? (isLarge ? 'mt-2.5' : 'mt-1.5') : '';
  const bottomGapTopClass = hasRibbons || middleBadges.length > 0 ? (isLarge ? 'mt-4' : 'mt-2') : '';
  const itemGapClass = isLarge ? 'gap-3' : 'gap-2';
  const bottomGapClass = isLarge ? 'gap-4' : 'gap-2.5';

  return (
    <div className="flex justify-center w-full py-0.5">
      <div className={`flex flex-col items-center justify-center gap-0 w-full ${stackMaxWidth}`}>
        {/* Tier 1: Flight Qualification Badge */}
        {renderCenteredBadgeRows(flightBadges, 1, flightBadgeHeight, itemGapClass, flightGapClass)}

        {/* Tier 2: Award Ribbons (max 3 wide) */}
        {hasRibbons &&
          rows.map((row, rIdx) => (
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
                    <div
                      className={`absolute inset-0 flex items-center pointer-events-none ${
                        ribbon.numeralAlignment === 'left'
                          ? 'justify-start pl-[10%]'
                          : ribbon.numeralAlignment === 'right'
                          ? 'justify-end pr-[10%]'
                          : 'justify-center'
                      }`}
                    >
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

        {/* Tier 3: Support Badges | Council / Founder / Special Badges (centered, max 3 wide, uniform size) */}
        {renderCenteredBadgeRows(middleBadges, 3, supportBadgeHeight, itemGapClass, supportGapTopClass)}

        {/* Tier 4: Time Served Service Stripe (centered alone on bottom row) */}
        {renderCenteredBadgeRows(serviceBadges, 1, bottomBadgeHeight, bottomGapClass, bottomGapTopClass)}
      </div>
    </div>
  );
};
