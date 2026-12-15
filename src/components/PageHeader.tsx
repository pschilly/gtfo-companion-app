import React from 'react';
import { CaretRight } from '@phosphor-icons/react';

export interface PageBreadcrumbItem {
  label: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  title?: string;
  badge?: React.ReactNode;
}

export interface PageHeaderProps {
  breadcrumbs: PageBreadcrumbItem[];
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Shared top page header card modeled after the Campaign Overview header,
 * providing consistent GTFO branding, clickable breadcrumb navigation,
 * optional status badges, right-aligned action controls, and an optional footer bar.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  breadcrumbs,
  title,
  subtitle,
  badges,
  actions,
  footer,
  compact = false,
  className = '',
  ariaLabel = 'Page breadcrumb',
}) => {
  const lastIndex = breadcrumbs.length - 1;

  return (
    <div
      className={`${
        compact
          ? 'rounded-2xl border border-stone-800 bg-stone-900/90 px-4 py-3 shadow-xl space-y-2 shrink-0'
          : 'rounded-3xl border border-stone-800 bg-stone-900/90 p-5 sm:p-6 shadow-xl space-y-4'
      } ${className}`.trim()}
    >
      {breadcrumbs.length > 0 && (
        <nav
          aria-label={ariaLabel}
          className={`flex flex-wrap items-center gap-1.5 text-xs font-medium text-stone-400 border-b border-stone-800/70 ${
            compact ? 'pb-2' : 'pb-3'
          }`}
        >
          {breadcrumbs.map((item, index) => {
            const isLast = index === lastIndex;
            const isFirst = index === 0 && breadcrumbs.length > 1;

            return (
              <React.Fragment key={`${item.label}-${index}`}>
                {index > 0 && (
                  <CaretRight className="w-3 h-3 text-stone-600 shrink-0" />
                )}

                {isLast ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold max-w-[200px] sm:max-w-[340px]">
                    {item.icon && <span className="shrink-0">{item.icon}</span>}
                    <span className="truncate">{item.label}</span>
                    {item.badge !== undefined && item.badge !== null && (
                      <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-200 text-[11px] tabular-nums shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </span>
                ) : isFirst ? (
                  item.onClick ? (
                    <button
                      type="button"
                      onClick={item.onClick}
                      title={item.title}
                      className="inline-flex items-center gap-1.5 text-stone-300 font-semibold hover:text-amber-300 transition-colors cursor-pointer"
                    >
                      {item.icon && (
                        <span className="text-amber-400 shrink-0">{item.icon}</span>
                      )}
                      <span>{item.label}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-stone-300 font-semibold">
                      {item.icon && (
                        <span className="text-amber-400 shrink-0">{item.icon}</span>
                      )}
                      <span>{item.label}</span>
                    </span>
                  )
                ) : item.onClick ? (
                  <button
                    type="button"
                    onClick={item.onClick}
                    title={item.title}
                    className="px-1.5 py-0.5 rounded-md hover:bg-stone-800 text-stone-200 hover:text-amber-300 transition-colors max-w-[240px] truncate cursor-pointer"
                  >
                    {item.label}
                  </button>
                ) : (
                  <span className="px-1.5 py-0.5 text-stone-300 max-w-[240px] truncate">
                    {item.label}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          {!compact && badges && (
            <div className="flex items-center gap-2 flex-wrap">{badges}</div>
          )}

          <h1
            className={`font-display font-bold text-stone-100 ${
              compact ? 'text-lg sm:text-xl' : 'text-2xl sm:text-3xl'
            }`}
          >
            {title}
          </h1>

          {!compact && subtitle && (
            <p className="text-xs text-stone-400 max-w-3xl leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
        )}
      </div>

      {footer && (
        <div className="pt-4 border-t border-stone-800/80 overflow-x-auto max-w-full">
          {footer}
        </div>
      )}
    </div>
  );
};
