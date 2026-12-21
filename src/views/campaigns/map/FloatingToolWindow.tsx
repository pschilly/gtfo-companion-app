import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowsOutSimple, X } from '@phosphor-icons/react';

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

interface FloatingToolWindowProps {
  title: string;
  titleClassName?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  headerActions?: React.ReactNode;
  isOpen: boolean;
  onClose: () => void;
  initialPos?: { x: number; y: number };
  widthClass?: string;
  maxHeightClass?: string;
  minWidth?: number;
  minHeight?: number;
  zIndex?: number;
  onFocus?: () => void;
  children: React.ReactNode;
}

/**
 * Replicates the Member Portal's floating draggable tool windows (`x-data` drag containers
 * with header mousedown drag + 8-way resize handles + viewport clamping) rendered via portal
 * so drawers can float freely anywhere across the app window above the isolated Leaflet canvas.
 */
export const FloatingToolWindow: React.FC<FloatingToolWindowProps> = ({
  title,
  titleClassName = 'text-stone-100',
  subtitle,
  icon,
  badge,
  headerActions,
  isOpen,
  onClose,
  initialPos = { x: 24, y: 68 },
  widthClass = 'w-[420px] max-w-[94vw]',
  maxHeightClass = 'max-h-[calc(100vh-88px)]',
  minWidth = 300,
  minHeight = 220,
  zIndex = 1100,
  onFocus,
  children,
}) => {
  const [pos, setPos] = useState(initialPos);
  const [customSize, setCustomSize] = useState<{ width: number; height: number } | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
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
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);
  const winRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncViewport = () => {
      setIsMobileViewport(window.innerWidth < 640);
    };
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const clampToViewport = () => {
      if (window.innerWidth < 640) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const winWidth = winRef.current?.offsetWidth || 380;
      const maxX = Math.max(8, vw - Math.min(winWidth, 240));
      const maxY = Math.max(8, vh - 52);
      setPos((prev) => {
        const clampedX = Math.max(8, Math.min(maxX, prev.x));
        const clampedY = Math.max(8, Math.min(maxY, prev.y));
        if (clampedX === prev.x && clampedY === prev.y) return prev;
        return { x: clampedX, y: clampedY };
      });
      setCustomSize((prev) => {
        if (!prev) return prev;
        const nextW = Math.max(Math.min(minWidth, vw - 16), Math.min(vw - 16, prev.width));
        const nextH = Math.max(Math.min(minHeight, vh - 16), Math.min(vh - 16, prev.height));
        if (nextW === prev.width && nextH === prev.height) return prev;
        return { width: nextW, height: nextH };
      });
    };

    const rafId = window.requestAnimationFrame(clampToViewport);

    const handleMove = (e: MouseEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (dragStateRef.current.active) {
        const winWidth = winRef.current?.offsetWidth || 380;
        const maxX = Math.max(8, vw - Math.min(winWidth, 240));
        const maxY = Math.max(8, vh - 52);
        const nextX = Math.max(8, Math.min(maxX, e.clientX - dragStateRef.current.offsetX));
        const nextY = Math.max(8, Math.min(maxY, e.clientY - dragStateRef.current.offsetY));
        setPos({ x: nextX, y: nextY });
        return;
      }

      const rs = resizeStateRef.current;
      if (rs && rs.active) {
        const dx = e.clientX - rs.startClientX;
        const dy = e.clientY - rs.startClientY;
        const effMinW = Math.min(minWidth, Math.max(240, vw - 16));
        const effMinH = Math.min(minHeight, Math.max(180, vh - 16));

        let nextX = rs.startX;
        let nextY = rs.startY;
        let nextW = rs.startW;
        let nextH = rs.startH;

        if (rs.dir.includes('e')) {
          nextW = Math.max(effMinW, Math.min(vw - nextX - 8, rs.startW + dx));
        }
        if (rs.dir.includes('s')) {
          nextH = Math.max(effMinH, Math.min(vh - nextY - 8, rs.startH + dy));
        }
        if (rs.dir.includes('w')) {
          const maxLeft = rs.startX + rs.startW - effMinW;
          nextX = Math.max(8, Math.min(maxLeft, rs.startX + dx));
          nextW = rs.startW + (rs.startX - nextX);
        }
        if (rs.dir.includes('n')) {
          const maxTop = rs.startY + rs.startH - effMinH;
          nextY = Math.max(8, Math.min(maxTop, rs.startY + dy));
          nextH = rs.startH + (rs.startY - nextY);
        }

        setPos({ x: nextX, y: nextY });
        setCustomSize({ width: nextW, height: nextH });
      }
    };
    const handleUp = () => {
      if (dragStateRef.current.active || resizeStateRef.current?.active) {
        dragStateRef.current.active = false;
        resizeStateRef.current = null;
        document.body.style.userSelect = '';
      }
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('resize', clampToViewport);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('resize', clampToViewport);
      document.body.style.userSelect = '';
    };
  }, [isOpen, minWidth, minHeight]);

  if (!isOpen) return null;

  const startResize = (dir: ResizeDirection) => (e: React.MouseEvent<HTMLDivElement>) => {
    if (isMobileViewport || minimized) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus?.();
    const rect = winRef.current?.getBoundingClientRect();
    resizeStateRef.current = {
      active: true,
      dir,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: rect ? rect.left : pos.x,
      startY: rect ? rect.top : pos.y,
      startW: rect ? rect.width : customSize?.width ?? 420,
      startH: rect ? rect.height : customSize?.height ?? 520,
    };
    document.body.style.userSelect = 'none';
  };

  const desktopStyle: React.CSSProperties = minimized
    ? { left: pos.x, top: pos.y, zIndex, ...(customSize ? { width: customSize.width } : {}) }
    : customSize
      ? { left: pos.x, top: pos.y, width: customSize.width, height: customSize.height, zIndex }
      : { left: pos.x, top: pos.y, zIndex };

  return createPortal(
    <div
      ref={winRef}
      onMouseDown={() => onFocus?.()}
      style={isMobileViewport ? { zIndex } : desktopStyle}
      className={
        isMobileViewport
          ? `fixed inset-x-2 top-16 ${
              minimized ? '' : 'bottom-2'
            } bg-stone-900/95 backdrop-blur-md border border-stone-700/90 rounded-xl shadow-[0_18px_50px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden`
          : `fixed ${customSize ? 'max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)]' : widthClass} bg-stone-900/95 backdrop-blur-md border border-stone-700/90 rounded-xl shadow-[0_18px_50px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden ${
              minimized || customSize ? '' : maxHeightClass
            }`
      }
    >
      <div
        onMouseDown={(e) => {
          if (isMobileViewport) return;
          if ((e.target as HTMLElement).closest('button')) return;
          onFocus?.();
          dragStateRef.current = {
            active: true,
            offsetX: e.clientX - pos.x,
            offsetY: e.clientY - pos.y,
          };
          document.body.style.userSelect = 'none';
        }}
        className={`px-3.5 py-2.5 bg-stone-950/85 border-b border-stone-800 flex items-center justify-between gap-2 select-none shrink-0 ${
          isMobileViewport ? '' : 'cursor-move'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <div className="min-w-0">
            <div className={`text-xs font-bold uppercase tracking-wider truncate ${titleClassName}`}>
              {title}
            </div>
            {subtitle && (
              <div className="text-[11px] text-stone-400 truncate">{subtitle}</div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {headerActions}
          {badge}
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800"
            title={minimized ? 'Expand Window' : 'Minimize Window'}
          >
            <ArrowsOutSimple className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-stone-400 hover:text-rose-400 hover:bg-stone-800"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!minimized && <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>}

      {!minimized && !isMobileViewport && (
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
            className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-30"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('ne')}
            className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-30"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('sw')}
            className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-30"
            aria-hidden="true"
          />
          <div
            onMouseDown={startResize('se')}
            className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-0.5"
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
