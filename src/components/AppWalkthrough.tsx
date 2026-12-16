import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Compass,
  Crosshair,
  Gear,
  GraduationCap,
  Info,
  MagnifyingGlass,
  SidebarSimple,
  SlidersHorizontal,
  Sparkle,
  SquaresFour,
  Warehouse,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import {
  buildWalkthroughSteps,
  WalkthroughIconKey,
  WalkthroughPlacement,
} from '../data/walkthroughSteps';
import { isTauriRuntime } from '../services/tauriBridge';

interface HighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface PopoverCoords {
  top: number;
  left: number;
}

const SPOTLIGHT_PADDING = 6;
const VIEWPORT_MARGIN = 16;
const POPOVER_GAP = 16;

function renderStepIcon(iconKey: WalkthroughIconKey): React.ReactNode {
  switch (iconKey) {
    case 'welcome':
      return <Sparkle className="w-5 h-5" weight="duotone" />;
    case 'nav':
      return <SidebarSimple className="w-5 h-5" weight="duotone" />;
    case 'search':
      return <MagnifyingGlass className="w-5 h-5" weight="duotone" />;
    case 'actions':
      return <Bell className="w-5 h-5" weight="duotone" />;
    case 'home':
      return <SlidersHorizontal className="w-5 h-5" weight="duotone" />;
    case 'dossier':
      return <SquaresFour className="w-5 h-5" weight="duotone" />;
    case 'ops':
      return <Crosshair className="w-5 h-5" weight="duotone" />;
    case 'training':
      return <GraduationCap className="w-5 h-5" weight="duotone" />;
    case 'logistics':
      return <Warehouse className="w-5 h-5" weight="duotone" />;
    case 'settings':
      return <Gear className="w-5 h-5" weight="duotone" />;
    default:
      return <Compass className="w-5 h-5" weight="duotone" />;
  }
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function computePopoverCoords(
  rect: HighlightRect | null,
  cardWidth: number,
  cardHeight: number,
  preferredPlacement: WalkthroughPlacement = 'right'
): PopoverCoords {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (!rect) {
    return {
      top: clamp((vh - cardHeight) / 2, VIEWPORT_MARGIN, vh - cardHeight - VIEWPORT_MARGIN),
      left: clamp((vw - cardWidth) / 2, VIEWPORT_MARGIN, vw - cardWidth - VIEWPORT_MARGIN),
    };
  }

  const paddedTop = rect.top - SPOTLIGHT_PADDING;
  const paddedLeft = rect.left - SPOTLIGHT_PADDING;
  const paddedRight = rect.left + rect.width + SPOTLIGHT_PADDING;
  const paddedBottom = rect.top + rect.height + SPOTLIGHT_PADDING;

  const fitsRight = paddedRight + POPOVER_GAP + cardWidth <= vw - VIEWPORT_MARGIN;
  const fitsLeft = paddedLeft - POPOVER_GAP - cardWidth >= VIEWPORT_MARGIN;
  const fitsBottom = paddedBottom + POPOVER_GAP + cardHeight <= vh - VIEWPORT_MARGIN;
  const fitsTop = paddedTop - POPOVER_GAP - cardHeight >= VIEWPORT_MARGIN;

  const orderMap: Record<WalkthroughPlacement, WalkthroughPlacement[]> = {
    right: ['right', 'left', 'bottom', 'top'],
    left: ['left', 'right', 'bottom', 'top'],
    bottom: ['bottom', 'top', 'right', 'left'],
    top: ['top', 'bottom', 'right', 'left'],
  };

  const fitsMap: Record<WalkthroughPlacement, boolean> = {
    right: fitsRight,
    left: fitsLeft,
    bottom: fitsBottom,
    top: fitsTop,
  };

  const chosenPlacement =
    orderMap[preferredPlacement].find((dir) => fitsMap[dir]) ?? preferredPlacement;

  let rawTop = (vh - cardHeight) / 2;
  let rawLeft = (vw - cardWidth) / 2;

  if (chosenPlacement === 'right') {
    rawLeft = paddedRight + POPOVER_GAP;
    rawTop = rect.top + rect.height / 2 - cardHeight / 2;
  } else if (chosenPlacement === 'left') {
    rawLeft = paddedLeft - POPOVER_GAP - cardWidth;
    rawTop = rect.top + rect.height / 2 - cardHeight / 2;
  } else if (chosenPlacement === 'bottom') {
    rawTop = paddedBottom + POPOVER_GAP;
    rawLeft = rect.left + rect.width / 2 - cardWidth / 2;
  } else if (chosenPlacement === 'top') {
    rawTop = paddedTop - POPOVER_GAP - cardHeight;
    rawLeft = rect.left + rect.width / 2 - cardWidth / 2;
  }

  return {
    top: clamp(rawTop, VIEWPORT_MARGIN, vh - cardHeight - VIEWPORT_MARGIN),
    left: clamp(rawLeft, VIEWPORT_MARGIN, vw - cardWidth - VIEWPORT_MARGIN),
  };
}

export const AppWalkthrough: React.FC = () => {
  const {
    isWalkthroughOpen,
    dismissWalkthrough,
    completeWalkthrough,
    canViewSection,
    memberProfile,
    userSession,
  } = useApp();

  const isDesktop = isTauriRuntime();
  const maskId = useId();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const prevOpenRef = useRef(false);

  const steps = useMemo(
    () =>
      buildWalkthroughSteps({
        isDesktop,
        canViewSection,
        callsign: memberProfile.callsign || userSession?.globalName || userSession?.username,
      }),
    [canViewSection, isDesktop, memberProfile.callsign, userSession?.globalName, userSession?.username]
  );

  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<HighlightRect | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoords>({ top: 80, left: 80 });

  useEffect(() => {
    if (isWalkthroughOpen && !prevOpenRef.current) {
      setStepIndex(0);
    }
    prevOpenRef.current = isWalkthroughOpen;
  }, [isWalkthroughOpen]);

  useEffect(() => {
    if (stepIndex >= steps.length && steps.length > 0) {
      setStepIndex(steps.length - 1);
    }
  }, [stepIndex, steps.length]);

  const currentStep = steps[stepIndex] ?? steps[0];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex >= steps.length - 1;

  const measureTarget = useCallback(() => {
    if (!isWalkthroughOpen || !currentStep?.targetSelector) {
      setTargetRect(null);
      return;
    }

    const el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      setTargetRect(null);
      return;
    }

    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [currentStep?.targetSelector, isWalkthroughOpen]);

  useEffect(() => {
    if (!isWalkthroughOpen) return;

    const selector = currentStep?.targetSelector;
    const el = selector ? (document.querySelector(selector) as HTMLElement | null) : null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }

    measureTarget();
    const timer1 = window.setTimeout(measureTarget, 120);
    const timer2 = window.setTimeout(measureTarget, 320);

    let resizeObserver: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        measureTarget();
      });
      resizeObserver.observe(el);
    }

    const handleReposition = () => {
      measureTarget();
    };

    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [currentStep?.id, currentStep?.targetSelector, isWalkthroughOpen, measureTarget]);

  useLayoutEffect(() => {
    if (!isWalkthroughOpen) return;

    const updateCardPosition = () => {
      const cardEl = cardRef.current;
      const cardWidth = cardEl ? cardEl.offsetWidth : Math.min(420, window.innerWidth - 32);
      const cardHeight = cardEl ? cardEl.offsetHeight : 300;
      setPopoverCoords(
        computePopoverCoords(
          targetRect,
          cardWidth,
          cardHeight,
          currentStep?.preferredPlacement
        )
      );
    };

    updateCardPosition();
    window.addEventListener('resize', updateCardPosition);
    return () => window.removeEventListener('resize', updateCardPosition);
  }, [currentStep?.id, currentStep?.preferredPlacement, isWalkthroughOpen, targetRect]);

  const handleNext = useCallback(() => {
    if (isLastStep) {
      completeWalkthrough();
    } else {
      setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
    }
  }, [completeWalkthrough, isLastStep, steps.length]);

  const handleBack = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  useEffect(() => {
    if (!isWalkthroughOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissWalkthrough();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' && !isFirstStep) {
        e.preventDefault();
        handleBack();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dismissWalkthrough, handleBack, handleNext, isFirstStep, isWalkthroughOpen]);

  if (!isWalkthroughOpen || !currentStep || typeof document === 'undefined') {
    return null;
  }

  const spotlightTop = targetRect ? Math.max(4, targetRect.top - SPOTLIGHT_PADDING) : 0;
  const spotlightLeft = targetRect ? Math.max(4, targetRect.left - SPOTLIGHT_PADDING) : 0;
  const spotlightWidth = targetRect ? targetRect.width + SPOTLIGHT_PADDING * 2 : 0;
  const spotlightHeight = targetRect ? targetRect.height + SPOTLIGHT_PADDING * 2 : 0;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gtfo-walkthrough-title"
    >
      {/* Backdrop with Spotlight Cutout */}
      {targetRect ? (
        <svg
          className="fixed inset-0 w-full h-full z-[90]"
          aria-hidden="true"
          onClick={(e) => e.stopPropagation()}
        >
          <defs>
            <mask id={maskId}>
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              <rect
                x={spotlightLeft}
                y={spotlightTop}
                width={spotlightWidth}
                height={spotlightHeight}
                rx="14"
                ry="14"
                fill="black"
              />
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="rgba(12, 10, 9, 0.78)"
            mask={`url(#${maskId})`}
          />
        </svg>
      ) : (
        <div
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm"
          onClick={(e) => e.stopPropagation()}
          aria-hidden="true"
        />
      )}

      {/* Animated Amber Spotlight Ring */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="fixed z-[91] pointer-events-none rounded-[14px] border-2 border-amber-400/90 shadow-[0_0_0_4px_rgba(245,158,11,0.18),0_0_28px_rgba(245,158,11,0.35)] transition-all duration-300 ease-out"
          style={{
            top: spotlightTop,
            left: spotlightLeft,
            width: spotlightWidth,
            height: spotlightHeight,
          }}
        />
      )}

      {/* Walkthrough Popover Card */}
      <div
        ref={cardRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          top: popoverCoords.top,
          left: popoverCoords.left,
        }}
        className="fixed z-[92] w-[min(430px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] flex flex-col rounded-2xl bg-stone-900/95 backdrop-blur-xl border border-stone-700/90 shadow-2xl shadow-black ring-1 ring-amber-500/20 overflow-hidden transition-[top,left] duration-200 ease-out"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-4 border-b border-stone-800/90 bg-stone-950/70 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0 shadow-sm shadow-amber-500/10">
              {renderStepIcon(currentStep.iconKey)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {currentStep.eyebrow}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-800 text-[10px] font-mono font-semibold text-stone-400 tabular-nums">
                  {stepIndex + 1} / {steps.length}
                </span>
              </div>
              <h2
                id="gtfo-walkthrough-title"
                className="font-display font-bold text-lg text-stone-100 leading-snug mt-0.5"
              >
                {currentStep.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissWalkthrough}
            title="Dismiss Walkthrough (ESC)"
            aria-label="Dismiss Walkthrough"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto">
          <p className="text-xs sm:text-[13px] text-stone-300 leading-relaxed">
            {currentStep.description}
          </p>

          {currentStep.highlights && currentStep.highlights.length > 0 && (
            <ul className="space-y-2 rounded-xl bg-stone-950/75 border border-stone-800/80 p-3.5">
              {currentStep.highlights.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs text-stone-300 leading-relaxed"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          {currentStep.tip && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200/95 leading-relaxed">
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{currentStep.tip}</span>
            </div>
          )}

          {/* Segmented Progress Bar */}
          <div className="pt-1 flex items-center gap-1.5" aria-label="Walkthrough progress">
            {steps.map((step, idx) => {
              const isActive = idx === stepIndex;
              const isPast = idx < stepIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  title={`Step ${idx + 1}: ${step.title}`}
                  aria-label={`Go to step ${idx + 1}: ${step.title}`}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'flex-[2] bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]'
                      : isPast
                        ? 'flex-1 bg-amber-500/45 hover:bg-amber-400/70'
                        : 'flex-1 bg-stone-800 hover:bg-stone-700'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 border-t border-stone-800/90 bg-stone-950/80 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={dismissWalkthrough}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-400 hover:text-stone-200 hover:bg-stone-900 transition-colors cursor-pointer"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            {!isFirstStep && (
              <button
                type="button"
                onClick={handleBack}
                className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-200 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              {isLastStep ? (
                <>
                  <Check className="w-3.5 h-3.5" weight="bold" />
                  <span>Finish Walkthrough</span>
                </>
              ) : (
                <>
                  <span>{isFirstStep ? 'Start Walkthrough' : 'Next'}</span>
                  <ArrowRight className="w-3.5 h-3.5" weight="bold" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
