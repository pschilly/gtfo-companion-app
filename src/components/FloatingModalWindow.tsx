import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsOutSimple,
  CornersIn,
  CornersOut,
  DotsSixVertical,
  Minus,
  X,
} from '@phosphor-icons/react';

const MIN_FLOATING_Z = 1420;
const MAX_FLOATING_Z = 1485;

let currentFloatingZ = MIN_FLOATING_Z;
const openWindowSetters = new Map<symbol, (z: number) => void>();
const minimizedDockOrder: symbol[] = [];
const dockListeners = new Set<() => void>();

function notifyDockListeners(): void {
  dockListeners.forEach((listener) => listener());
}

function registerMinimizedWindow(id: symbol): void {
  if (!minimizedDockOrder.includes(id)) {
    minimizedDockOrder.push(id);
    notifyDockListeners();
  }
}

function unregisterMinimizedWindow(id: symbol): void {
  const idx = minimizedDockOrder.indexOf(id);
  if (idx !== -1) {
    minimizedDockOrder.splice(idx, 1);
    notifyDockListeners();
  }
}

function subscribeDock(listener: () => void): () => void {
  dockListeners.add(listener);
  return () => {
    dockListeners.delete(listener);
  };
}

function getMinimizedDockIndex(id: symbol): number {
  return minimizedDockOrder.indexOf(id);
}

const DOCK_ITEM_WIDTH = 296;
const DOCK_GAP = 10;
const DOCK_RIGHT_MARGIN = 16;
const DOCK_BOTTOM_MARGIN = 14;
const DOCK_ROW_HEIGHT = 54;

function allocateFloatingZ(id: symbol): number {
  if (currentFloatingZ >= MAX_FLOATING_Z) {
    // Rebase open windows cleanly within [1420..1485] so sub-pickers (>= 1490) always stay on top
    let z = MIN_FLOATING_Z;
    openWindowSetters.forEach((setter, key) => {
      if (key !== id) {
        setter(z);
        z = Math.min(MAX_FLOATING_Z - 1, z + 1);
      }
    });
    currentFloatingZ = z;
  }
  currentFloatingZ += 1;
  return currentFloatingZ;
}

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloatingModalWindowProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  headerBadges?: React.ReactNode;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  noValidate?: boolean;
  defaultWidth?: number;
  defaultHeight?: number;
  minWidth?: number;
  minHeight?: number;
  minimizedWidth?: number;
  closeDisabled?: boolean;
  focusSignal?: number;
  minimizedSignal?: number;
  ariaLabel?: string;
  borderClassName?: string;
}

export const FloatingModalWindow: React.FC<FloatingModalWindowProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  headerBadges,
  headerActions,
  children,
  onSubmit,
  noValidate = false,
  defaultWidth = 940,
  defaultHeight = 780,
  minWidth = 520,
  minHeight = 360,
  minimizedWidth = 440,
  closeDisabled = false,
  focusSignal = 0,
  minimizedSignal,
  ariaLabel,
  borderClassName = 'border-stone-700/90',
}) => {
  const windowIdRef = useRef<symbol>(Symbol('floating-modal'));
  const winRef = useRef<HTMLDivElement | null>(null);
  const prevFocusSignalRef = useRef<number>(focusSignal);
  const prevMinimizeSignalRef = useRef<number>(minimizedSignal ?? 0);

  const computeCenteredBounds = useCallback((): WindowBounds => {
    if (typeof window === 'undefined') {
      return { x: 40, y: 40, width: defaultWidth, height: defaultHeight };
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(defaultWidth, Math.max(320, vw - 40));
    const height = Math.min(defaultHeight, Math.max(300, vh - 64));
    let nonMinimizedCount = 0;
    openWindowSetters.forEach((_, key) => {
      if (key !== windowIdRef.current && !minimizedDockOrder.includes(key)) {
        nonMinimizedCount += 1;
      }
    });
    const cascadeStep = nonMinimizedCount % 4;
    const offsetX = cascadeStep * 28;
    const offsetY = cascadeStep * 24;
    const x = Math.max(12, Math.min(vw - width - 12, Math.round((vw - width) / 2) + offsetX));
    const y = Math.max(12, Math.min(vh - height - 12, Math.round((vh - height) / 2) + offsetY));
    return { x, y, width, height };
  }, [defaultHeight, defaultWidth]);

  const [bounds, setBounds] = useState<WindowBounds>(() => computeCenteredBounds());
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [zIndex, setZIndex] = useState(MIN_FLOATING_Z);
  const [isInteracting, setIsInteracting] = useState(false);
  const [highlightPulse, setHighlightPulse] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [dockIndex, setDockIndex] = useState(-1);

  const dragStateRef = useRef<{
    active: boolean;
    offsetX: number;
    offsetY: number;
  }>({ active: false, offsetX: 0, offsetY: 0 });

  const resizeStateRef = useRef<{
    active: boolean;
    dir: ResizeDirection;
    startClientX: number;
    startClientY: number;
    startBounds: WindowBounds;
  } | null>(null);

  const bringToFront = useCallback(() => {
    setZIndex(allocateFloatingZ(windowIdRef.current));
  }, []);

  useEffect(() => {
    const syncViewport = () => {
      setViewportWidth(window.innerWidth);
      setIsMobileViewport(window.innerWidth < 640);
    };
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  useEffect(() => {
    const id = windowIdRef.current;
    const syncDock = () => {
      setDockIndex(getMinimizedDockIndex(id));
    };
    syncDock();
    return subscribeDock(syncDock);
  }, []);

  useEffect(() => {
    const id = windowIdRef.current;
    if (isOpen && minimized) {
      registerMinimizedWindow(id);
    } else {
      unregisterMinimizedWindow(id);
    }
    return () => {
      unregisterMinimizedWindow(id);
    };
  }, [isOpen, minimized]);

  useEffect(() => {
    if (!isOpen) {
      prevFocusSignalRef.current = focusSignal;
      setHighlightPulse(false);
      return;
    }
    if (focusSignal > prevFocusSignalRef.current) {
      prevFocusSignalRef.current = focusSignal;
      setMinimized(false);
      bringToFront();
      setHighlightPulse(true);
      const timer = window.setTimeout(() => setHighlightPulse(false), 650);
      return () => window.clearTimeout(timer);
    }
    prevFocusSignalRef.current = focusSignal;
  }, [isOpen, focusSignal, bringToFront]);

  // External minimize requests: when the minimizedSignal prop increases, dock the window
  useEffect(() => {
    if (minimizedSignal === undefined) return;
    if (minimizedSignal > prevMinimizeSignalRef.current) {
      prevMinimizeSignalRef.current = minimizedSignal;
      setMinimized(true);
    }
  }, [minimizedSignal]);

  // Register window & reset bounds/state when opened
  useEffect(() => {
    const id = windowIdRef.current;
    if (!isOpen) {
      openWindowSetters.delete(id);
      return;
    }

    openWindowSetters.set(id, setZIndex);
    setBounds(computeCenteredBounds());
    setMinimized(false);
    setMaximized(false);
    setZIndex(allocateFloatingZ(id));

    return () => {
      openWindowSetters.delete(id);
    };
  }, [isOpen, computeCenteredBounds]);

  // Global mousemove / mouseup for dragging and 8-way resizing
  useEffect(() => {
    if (!isOpen) return;

    const clampToViewport = () => {
      if (window.innerWidth < 640) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const effMinW = Math.min(minWidth, Math.max(300, vw - 24));
      const effMinH = Math.min(minHeight, Math.max(240, vh - 24));

      setBounds((prev) => {
        const width = Math.max(effMinW, Math.min(vw - 16, prev.width));
        const height = Math.max(effMinH, Math.min(vh - 16, prev.height));
        const maxX = Math.max(8, vw - (minimized ? Math.min(minimizedWidth, 280) : Math.min(width, 280)));
        const maxY = Math.max(8, vh - 56);
        const x = Math.max(8, Math.min(maxX, prev.x));
        const y = Math.max(8, Math.min(maxY, prev.y));
        if (x === prev.x && y === prev.y && width === prev.width && height === prev.height) {
          return prev;
        }
        return { x, y, width, height };
      });
    };

    const handleMove = (e: MouseEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (dragStateRef.current.active) {
        const activeWidth = minimized
          ? Math.min(minimizedWidth, Math.round(vw * 0.92))
          : bounds.width;
        const maxX = Math.max(8, vw - Math.min(activeWidth, 240));
        const maxY = Math.max(8, vh - 52);
        const nextX = Math.max(8, Math.min(maxX, e.clientX - dragStateRef.current.offsetX));
        const nextY = Math.max(8, Math.min(maxY, e.clientY - dragStateRef.current.offsetY));
        setBounds((prev) =>
          prev.x === nextX && prev.y === nextY ? prev : { ...prev, x: nextX, y: nextY }
        );
        return;
      }

      const rs = resizeStateRef.current;
      if (rs && rs.active) {
        const dx = e.clientX - rs.startClientX;
        const dy = e.clientY - rs.startClientY;
        const effMinW = Math.min(minWidth, Math.max(300, vw - 24));
        const effMinH = Math.min(minHeight, Math.max(240, vh - 24));

        let { x, y, width, height } = rs.startBounds;

        if (rs.dir.includes('e')) {
          width = Math.max(effMinW, Math.min(vw - x - 8, rs.startBounds.width + dx));
        }
        if (rs.dir.includes('s')) {
          height = Math.max(effMinH, Math.min(vh - y - 8, rs.startBounds.height + dy));
        }
        if (rs.dir.includes('w')) {
          const maxLeft = rs.startBounds.x + rs.startBounds.width - effMinW;
          const nextX = Math.max(8, Math.min(maxLeft, rs.startBounds.x + dx));
          width = rs.startBounds.width + (rs.startBounds.x - nextX);
          x = nextX;
        }
        if (rs.dir.includes('n')) {
          const maxTop = rs.startBounds.y + rs.startBounds.height - effMinH;
          const nextY = Math.max(8, Math.min(maxTop, rs.startBounds.y + dy));
          height = rs.startBounds.height + (rs.startBounds.y - nextY);
          y = nextY;
        }

        setBounds({ x, y, width, height });
      }
    };

    const handleUp = () => {
      if (dragStateRef.current.active || resizeStateRef.current?.active) {
        dragStateRef.current.active = false;
        resizeStateRef.current = null;
        setIsInteracting(false);
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('resize', clampToViewport);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('resize', clampToViewport);
      document.body.style.userSelect = '';
    };
  }, [isOpen, minimized, minimizedWidth, minHeight, minWidth, bounds.width]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const startDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isMobileViewport || minimized) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;

    bringToFront();

    let originX = bounds.x;
    let originY = bounds.y;

    if (maximized) {
      const vw = window.innerWidth;
      const restoredW = Math.min(bounds.width, vw - 24);
      originX = Math.max(8, Math.min(vw - restoredW - 8, Math.round(e.clientX - restoredW / 2)));
      originY = Math.max(8, e.clientY - 20);
      setMaximized(false);
      setBounds((prev) => ({ ...prev, x: originX, y: originY }));
    }

    dragStateRef.current = {
      active: true,
      offsetX: e.clientX - originX,
      offsetY: e.clientY - originY,
    };
    setIsInteracting(true);
    document.body.style.userSelect = 'none';
  };

  const startResize = (dir: ResizeDirection) => (e: React.MouseEvent<HTMLDivElement>) => {
    if (isMobileViewport || minimized || maximized) return;
    e.preventDefault();
    e.stopPropagation();
    bringToFront();
    resizeStateRef.current = {
      active: true,
      dir,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBounds: { ...bounds },
    };
    setIsInteracting(true);
    document.body.style.userSelect = 'none';
  };

  const effectiveDockIndex = Math.max(0, dockIndex);
  const dockCols = Math.max(
    1,
    Math.floor((viewportWidth - 32 + DOCK_GAP) / (DOCK_ITEM_WIDTH + DOCK_GAP))
  );
  const dockCol = effectiveDockIndex % dockCols;
  const dockRow = Math.floor(effectiveDockIndex / dockCols);
  const dockZIndex = 1486 + Math.min(effectiveDockIndex, 9);

  const computedStyle: React.CSSProperties = isMobileViewport
    ? minimized
      ? {
          left: 8,
          right: 8,
          bottom: 10 + effectiveDockIndex * DOCK_ROW_HEIGHT,
          zIndex: dockZIndex,
        }
      : { zIndex }
    : minimized
      ? {
          right: DOCK_RIGHT_MARGIN + dockCol * (DOCK_ITEM_WIDTH + DOCK_GAP),
          bottom: DOCK_BOTTOM_MARGIN + dockRow * DOCK_ROW_HEIGHT,
          width: DOCK_ITEM_WIDTH,
          zIndex: dockZIndex,
        }
      : maximized
        ? { left: 10, top: 10, width: 'calc(100vw - 20px)', height: 'calc(100vh - 20px)', zIndex }
        : { left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height, zIndex };

  const containerClasses = isMobileViewport
    ? minimized
      ? 'fixed rounded-2xl'
      : 'fixed inset-x-2 top-14 bottom-2 rounded-2xl'
    : `fixed ${
        minimized
          ? 'max-w-[calc(100vw-32px)] rounded-2xl'
          : maximized
            ? 'rounded-2xl'
            : 'max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] rounded-3xl'
      }`;

  const bodyContent = onSubmit ? (
    <form
      onSubmit={onSubmit}
      noValidate={noValidate}
      className={minimized ? 'hidden' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}
    >
      {children}
    </form>
  ) : (
    <div className={minimized ? 'hidden' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}>
      {children}
    </div>
  );

  return createPortal(
    <div
      ref={winRef}
      role="dialog"
      aria-label={ariaLabel || (typeof title === 'string' ? title : 'Window')}
      onMouseDown={bringToFront}
      onClick={(e) => e.stopPropagation()}
      style={computedStyle}
      className={`${containerClasses} flex flex-col bg-stone-900/95 backdrop-blur-md border ${
        minimized
          ? 'border-amber-500/40 hover:border-amber-400/70 shadow-[0_12px_36px_rgba(0,0,0,0.8)]'
          : `${borderClassName} shadow-[0_24px_70px_rgba(0,0,0,0.85)]`
      } overflow-hidden ${highlightPulse ? 'ring-2 ring-amber-400/70' : ''} ${
        isInteracting ? '' : 'transition-[width,height,border-radius,box-shadow] duration-150'
      }`}
    >
      {/* Draggable Title Bar / Docked Tray Item */}
      <div
        onMouseDown={startDrag}
        onClick={(e) => {
          if (!minimized) return;
          if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
          setMinimized(false);
          bringToFront();
        }}
        onDoubleClick={(e) => {
          if (isMobileViewport || minimized) return;
          if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
          setMinimized(true);
        }}
        title={
          minimized
            ? 'Click to restore window'
            : isMobileViewport
              ? undefined
              : 'Drag to move • Double-click to dock'
        }
        className={`${
          minimized ? 'px-3 py-2' : 'px-5 py-3.5 border-b border-stone-800'
        } bg-stone-950/95 flex items-center justify-between gap-2.5 shrink-0 ${
          minimized ? 'cursor-pointer' : isMobileViewport ? '' : 'cursor-move'
        } select-none`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {!isMobileViewport && !minimized && (
            <DotsSixVertical className="w-4 h-4 text-stone-500 shrink-0" weight="bold" />
          )}
          {minimized ? (
            icon ? (
              <div className="shrink-0 scale-75 origin-left -my-1.5">{icon}</div>
            ) : (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            )
          ) : (
            icon && <div className="shrink-0">{icon}</div>
          )}
          <div className="space-y-0.5 min-w-0 flex-1">
            {headerBadges && !minimized && (
              <div className="flex flex-wrap items-center gap-1.5 mb-0.5">{headerBadges}</div>
            )}
            <h2
              className={`font-display font-bold text-stone-100 leading-tight truncate ${
                minimized ? 'text-xs' : 'text-base sm:text-lg'
              }`}
            >
              {title}
            </h2>
            {subtitle && !minimized && (
              <div className="text-xs text-stone-400 truncate">{subtitle}</div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!minimized && headerActions}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMinimized((m) => {
                const next = !m;
                if (!next) {
                  bringToFront();
                }
                return next;
              });
            }}
            className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            title={minimized ? 'Restore Window' : 'Dock Window'}
            aria-label={minimized ? 'Restore Window' : 'Dock Window'}
          >
            {minimized ? (
              <ArrowsOutSimple className="w-3.5 h-3.5" />
            ) : (
              <Minus className="w-4 h-4" weight="bold" />
            )}
          </button>

          {!minimized && !isMobileViewport && (
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
              title={maximized ? 'Restore Window Size' : 'Maximize Window'}
              aria-label={maximized ? 'Restore Window Size' : 'Maximize Window'}
            >
              {maximized ? (
                <CornersIn className="w-4 h-4" />
              ) : (
                <CornersOut className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="button"
            disabled={closeDisabled}
            onClick={(e) => {
              e.stopPropagation();
              if (!closeDisabled) onClose();
            }}
            className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-rose-400 border border-stone-800 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            title="Close Window (ESC)"
            aria-label="Close Window"
          >
            <X className={minimized ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          </button>
        </div>
      </div>

      {/* Preserved Form / Content Body */}
      {bodyContent}

      {/* 8-Way Window Resize Handles */}
      {!minimized && !maximized && !isMobileViewport && (
        <>
          <div
            onMouseDown={startResize('n')}
            className="absolute top-0 left-3 right-3 h-1.5 cursor-ns-resize z-20"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('s')}
            className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize z-20"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('w')}
            className="absolute left-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('e')}
            className="absolute right-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('nw')}
            className="absolute top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize z-30"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('ne')}
            className="absolute top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize z-30"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('sw')}
            className="absolute bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize z-30"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('se')}
            className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-1"
            aria-hidden="true"
          >
            <svg
              className="w-2.5 h-2.5 text-stone-500/70 pointer-events-none"
              viewBox="0 0 10 10"
              fill="none"
            >
              <path
                d="M9 1L1 9M9 5L5 9"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </>
      )}
    </div>,
    document.body
  );
};
