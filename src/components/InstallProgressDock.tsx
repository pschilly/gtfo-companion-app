import React, { useEffect, useState } from 'react';
import {
  ArrowsClockwise,
  CaretDown,
  CaretUp,
  CheckCircle,
  CircleNotch,
  Package,
  PaintBrush,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { InstallQueueItem } from '../types';
import { formatBytes } from '../utils/formatters';

function getStageBadgeClasses(stage: string): string {
  switch (stage) {
    case 'verifying':
      return 'bg-sky-500/15 border-sky-500/40 text-sky-300';
    case 'extracting':
      return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
    case 'error':
      return 'bg-red-500/15 border-red-500/40 text-red-300';
    case 'completed':
      return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
    default:
      return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
  }
}

export const InstallProgressDock: React.FC = () => {
  const { installBatch, activeDownloads, dismissInstallBatch, retryFailedInstalls } = useApp();
  const [isExpanded, setIsExpanded] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const items: InstallQueueItem[] = installBatch?.items ?? [];
  const totalCount = items.length;
  const completedCount = items.filter((i) => i.status === 'completed').length;
  const errorCount = items.filter((i) => i.status === 'error').length;
  const queuedCount = items.filter((i) => i.status === 'queued').length;
  const activeItem = items.find((i) => i.status === 'active') ?? null;
  const isFinished =
    Boolean(installBatch) &&
    installBatch!.completedAt !== null &&
    !activeItem &&
    queuedCount === 0;

  // Reset expansion when a brand new batch starts
  useEffect(() => {
    setIsExpanded(false);
  }, [installBatch?.id]);

  // Auto-expand if the batch finished with errors so failures are immediately visible
  useEffect(() => {
    if (isFinished && errorCount > 0) {
      setIsExpanded(true);
    }
  }, [isFinished, errorCount]);

  // Auto-dismiss cleanly 5s after all items succeed (unless expanded or hovered)
  useEffect(() => {
    if (!isFinished || errorCount > 0 || isExpanded || isHovered) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissInstallBatch();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [isFinished, errorCount, isExpanded, isHovered, dismissInstallBatch]);

  if (!installBatch || totalCount === 0) {
    return null;
  }

  const activeProgress = activeItem ? activeDownloads[activeItem.assetId] : undefined;
  const doneCount = completedCount + errorCount;

  const overallPercent = isFinished
    ? 100
    : Math.min(
        100,
        Math.max(
          0,
          Math.round(
            items.reduce((sum, item) => {
              if (item.status === 'completed' || item.status === 'error') {
                return sum + 100;
              }
              if (item.status === 'active') {
                return sum + (activeDownloads[item.assetId]?.percent ?? 0);
              }
              return sum;
            }, 0) / totalCount
          )
        )
      );

  const hasErrors = errorCount > 0;
  const allFailed = isFinished && errorCount === totalCount;

  const containerBorderClass = isFinished
    ? hasErrors
      ? 'border-red-500/50 ring-1 ring-red-500/20'
      : 'border-emerald-500/50 ring-1 ring-emerald-500/20'
    : 'border-amber-500/50 ring-1 ring-amber-500/20';

  const progressBarClass = isFinished
    ? allFailed
      ? 'bg-red-500'
      : hasErrors
      ? 'bg-amber-400'
      : 'bg-emerald-400'
    : 'bg-gradient-to-r from-amber-500 via-amber-400 to-emerald-400';

  const headline = isFinished
    ? allFailed
      ? 'Installation Failed'
      : hasErrors
      ? `Completed with ${errorCount} Error${errorCount === 1 ? '' : 's'}`
      : totalCount === 1
      ? `Installed ${items[0].name}`
      : `Installed ${completedCount} Package${completedCount === 1 ? '' : 's'}`
    : activeItem
    ? totalCount === 1
      ? activeItem.name
      : installBatch.label
    : installBatch.label;

  const subtitle = isFinished
    ? allFailed
      ? items.find((i) => i.status === 'error')?.errorMessage ||
        'All package deployments failed. Expand to inspect details.'
      : hasErrors
      ? `${completedCount} installed, ${errorCount} failed. Expand to inspect or retry.`
      : 'All packages deployed and verified in DCS Saved Games.'
    : activeItem
    ? totalCount > 1
      ? `${activeItem.name} — ${activeProgress?.message || 'Preparing deployment...'}`
      : activeProgress?.message || 'Preparing deployment...'
    : 'Queued for deployment...';

  const activeStage = activeProgress?.stage || (queuedCount > 0 ? 'queued' : 'connecting');
  const showBytes =
    !isFinished &&
    activeProgress &&
    activeProgress.totalBytes > 1 &&
    (activeProgress.stage === 'downloading' || activeProgress.stage === 'verifying');
  const showToggle = totalCount > 1 || hasErrors;

  return (
    <div
      className="pointer-events-none absolute bottom-4 inset-x-3 sm:inset-x-6 z-[45] flex justify-center"
      role="status"
      aria-live="polite"
    >
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`pointer-events-auto w-full max-w-2xl rounded-2xl bg-stone-950/95 backdrop-blur-xl border shadow-2xl shadow-black/80 overflow-hidden animate-dock-enter ${containerBorderClass}`}
      >
        {/* Expandable Queue List (pops upward from bottom dock) */}
        {isExpanded && (
          <div className="max-h-56 overflow-y-auto divide-y divide-stone-800/70 border-b border-stone-800/80 bg-stone-900/60">
            {items.map((item) => {
              const itemProgress = activeDownloads[item.assetId];
              const isItemActive = item.status === 'active';
              const isItemDone = item.status === 'completed';
              const isItemError = item.status === 'error';
              const isLivery = item.category === 'livery';
              const showAirframe =
                item.aircraftOrModule &&
                !item.aircraftOrModule.toLowerCase().includes('agnostic');

              return (
                <div key={item.assetId} className="px-4 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                          isItemDone
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                            : isItemError
                            ? 'bg-red-500/15 border-red-500/35 text-red-400'
                            : isItemActive
                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                            : 'bg-stone-800/80 border-stone-700 text-stone-400'
                        }`}
                      >
                        {isLivery ? (
                          <PaintBrush className="w-3.5 h-3.5" />
                        ) : (
                          <Package className="w-3.5 h-3.5" />
                        )}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-semibold text-stone-100 truncate">
                            {item.name}
                          </span>
                          {item.version && (
                            <span className="text-[10px] font-mono text-stone-500 shrink-0">
                              v{item.version}
                            </span>
                          )}
                          {showAirframe && (
                            <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-stone-950 border border-stone-800 text-[10px] font-semibold text-stone-300 shrink-0">
                              {item.aircraftOrModule}
                            </span>
                          )}
                        </div>
                        {isItemActive && itemProgress?.message && (
                          <p className="text-[11px] text-stone-400 truncate mt-0.5">
                            {itemProgress.message}
                          </p>
                        )}
                        {isItemError && item.errorMessage && (
                          <p className="text-[11px] text-red-400 truncate mt-0.5" title={item.errorMessage}>
                            {item.errorMessage}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      {isItemDone && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold uppercase">
                          <CheckCircle className="w-3 h-3" />
                          Done
                        </span>
                      )}
                      {isItemError && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 border border-red-500/35 text-red-300 text-[10px] font-bold uppercase">
                          <WarningCircle className="w-3 h-3" />
                          Failed
                        </span>
                      )}
                      {isItemActive && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-amber-300 tabular-nums">
                          <CircleNotch className="w-3.5 h-3.5 animate-spin text-amber-400" />
                          {itemProgress?.percent ?? 0}%
                        </span>
                      )}
                      {item.status === 'queued' && (
                        <span className="px-2 py-0.5 rounded-md bg-stone-800 border border-stone-700 text-stone-400 text-[10px] font-bold uppercase">
                          Queued
                        </span>
                      )}
                    </div>
                  </div>

                  {isItemActive && (
                    <div className="w-full h-1.5 rounded-full bg-stone-950 overflow-hidden border border-stone-800">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-200"
                        style={{ width: `${itemProgress?.percent ?? 0}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Compact Summary Bar */}
        <div className="px-4 py-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {/* Status Icon */}
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  isFinished
                    ? hasErrors
                      ? 'bg-red-500/15 border-red-500/40 text-red-400'
                      : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                }`}
              >
                {isFinished ? (
                  hasErrors ? (
                    <WarningCircle className="w-5 h-5" weight="duotone" />
                  ) : (
                    <CheckCircle className="w-5 h-5" weight="duotone" />
                  )
                ) : (
                  <CircleNotch className="w-5 h-5 animate-spin" />
                )}
              </div>

              {/* Title & Live Message */}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display font-bold text-sm text-stone-100 truncate">
                    {headline}
                  </span>

                  {totalCount > 1 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-stone-900 border border-stone-700 text-[11px] font-mono font-semibold text-stone-300 tabular-nums shrink-0">
                      {isFinished ? doneCount : Math.min(doneCount + 1, totalCount)} / {totalCount}
                    </span>
                  )}

                  {!isFinished && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider shrink-0 ${getStageBadgeClasses(
                        activeStage
                      )}`}
                    >
                      {activeStage}
                    </span>
                  )}
                </div>

                <p className="text-xs text-stone-400 truncate mt-0.5" title={subtitle}>
                  {subtitle}
                </p>
              </div>
            </div>

            {/* Right Controls & Metrics */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden sm:flex flex-col items-end">
                <span className="text-xs font-mono font-bold text-stone-100 tabular-nums">
                  {overallPercent}%
                </span>
                {showBytes && activeProgress && (
                  <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                    {formatBytes(activeProgress.bytesDownloaded)} /{' '}
                    {formatBytes(activeProgress.totalBytes)}
                  </span>
                )}
              </div>

              {isFinished && hasErrors && (
                <button
                  type="button"
                  onClick={() => void retryFailedInstalls()}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowsClockwise className="w-3.5 h-3.5" />
                  <span>Retry Failed</span>
                </button>
              )}

              {showToggle && (
                <button
                  type="button"
                  onClick={() => setIsExpanded((prev) => !prev)}
                  title={isExpanded ? 'Hide install queue' : 'Show install queue'}
                  aria-label={isExpanded ? 'Hide install queue' : 'Show install queue'}
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  {isExpanded ? (
                    <CaretDown className="w-4 h-4" />
                  ) : (
                    <CaretUp className="w-4 h-4" />
                  )}
                </button>
              )}

              {isFinished && (
                <button
                  type="button"
                  onClick={dismissInstallBatch}
                  title="Dismiss"
                  aria-label="Dismiss install progress"
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Progress Bar Track */}
          <div className="flex items-center gap-2.5">
            <div className="w-full h-2 rounded-full bg-stone-900 overflow-hidden border border-stone-800/90">
              <div
                className={`h-full rounded-full transition-all duration-200 ${progressBarClass}`}
                style={{ width: `${overallPercent}%` }}
              />
            </div>
            <span className="sm:hidden text-[11px] font-mono font-bold text-stone-200 tabular-nums shrink-0">
              {overallPercent}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
