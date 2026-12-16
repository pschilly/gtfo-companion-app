import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  Crop,
  Eye,
  EyeSlash,
  FlipHorizontal,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  clampHeroCropTransform,
  computeCoverScale,
  computeTargetOutputDimensions,
  DEFAULT_HERO_CROP_TRANSFORM,
  HERO_ASPECT_RATIO,
  HeroCropTransform,
  MAX_HERO_CROP_ZOOM,
  MIN_RECOMMENDED_WIDTH_PX,
} from '../utils/heroImageProcessing';

export interface HeroImageCropperProps {
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  transform: HeroCropTransform;
  onChange: (next: HeroCropTransform) => void;
  aspectRatio?: number;
  stageHeightClass?: string;
  disabled?: boolean;
  frameLabel?: string;
  aspectLabel?: string;
  minRecommendedWidth?: number;
  minRecommendedHeight?: number;
  maxOutputWidth?: number;
  maxOutputHeight?: number;
  showBannerGuideToggle?: boolean;
  lowResWarningText?: string;
}

interface DragState {
  startClientX: number;
  startClientY: number;
  startOffsetX: number;
  startOffsetY: number;
  viewportW: number;
  viewportH: number;
}

export const HeroImageCropper: React.FC<HeroImageCropperProps> = ({
  src,
  naturalWidth,
  naturalHeight,
  transform,
  onChange,
  aspectRatio = HERO_ASPECT_RATIO,
  stageHeightClass = 'h-[320px] sm:h-[360px]',
  disabled = false,
  frameLabel = '16:9 FRAME',
  aspectLabel = '16:9',
  minRecommendedWidth = MIN_RECOMMENDED_WIDTH_PX,
  minRecommendedHeight = Math.round(MIN_RECOMMENDED_WIDTH_PX / HERO_ASPECT_RATIO),
  maxOutputWidth,
  maxOutputHeight,
  showBannerGuideToggle = true,
  lowResWarningText,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 600,
    height: 340,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [showBannerSafeZone, setShowBannerSafeZone] = useState(showBannerGuideToggle);

  const clampedTransform = useMemo(
    () => clampHeroCropTransform(transform, naturalWidth, naturalHeight, aspectRatio),
    [transform, naturalWidth, naturalHeight, aspectRatio]
  );

  // Measure the stage container so the 16:9 reference box stays centered with surrounding margin
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute centered 16:9 reference viewport size inside the stage (leaving ~12% outer preview margin)
  const viewport = useMemo(() => {
    const padX = Math.max(24, stageSize.width * 0.08);
    const padY = Math.max(20, stageSize.height * 0.1);
    const availW = Math.max(120, stageSize.width - padX * 2);
    const availH = Math.max(80, stageSize.height - padY * 2);

    let width = availW;
    let height = width / aspectRatio;
    if (height > availH) {
      height = availH;
      width = height * aspectRatio;
    }

    return { width, height };
  }, [stageSize.width, stageSize.height, aspectRatio]);

  // Compute rendered image pixel dimensions matching the exact canvas export math
  const renderedImage = useMemo(() => {
    const { coverScale } = computeCoverScale(
      naturalWidth,
      naturalHeight,
      clampedTransform.rotation,
      aspectRatio
    );
    const effectiveScale = coverScale * clampedTransform.zoom;
    return {
      width: naturalWidth * effectiveScale * viewport.height,
      height: naturalHeight * effectiveScale * viewport.height,
    };
  }, [
    naturalWidth,
    naturalHeight,
    clampedTransform.rotation,
    clampedTransform.zoom,
    aspectRatio,
    viewport.height,
  ]);

  const applyUpdate = useCallback(
    (patch: Partial<HeroCropTransform>) => {
      if (disabled) return;
      const merged: HeroCropTransform = {
        ...clampedTransform,
        ...patch,
      };
      onChange(clampHeroCropTransform(merged, naturalWidth, naturalHeight, aspectRatio));
    },
    [aspectRatio, clampedTransform, disabled, naturalHeight, naturalWidth, onChange]
  );

  // Mouse-wheel zoom over the crop stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el || disabled) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = -e.deltaY * 0.0018;
      const nextZoom = Math.max(1, Math.min(MAX_HERO_CROP_ZOOM, clampedTransform.zoom + delta));
      onChange(
        clampHeroCropTransform(
          { ...clampedTransform, zoom: nextZoom },
          naturalWidth,
          naturalHeight,
          aspectRatio
        )
      );
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [aspectRatio, clampedTransform, disabled, naturalHeight, naturalWidth, onChange]);

  // Pointer drag-to-pan
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: clampedTransform.offsetX,
      startOffsetY: clampedTransform.offsetY,
      viewportW: Math.max(1, viewport.width),
      viewportH: Math.max(1, viewport.height),
    };
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const session = dragRef.current;
      if (!session) return;
      const dx = (e.clientX - session.startClientX) / session.viewportW;
      const dy = (e.clientY - session.startClientY) / session.viewportH;
      onChange(
        clampHeroCropTransform(
          {
            ...clampedTransform,
            offsetX: session.startOffsetX + dx,
            offsetY: session.startOffsetY + dy,
          },
          naturalWidth,
          naturalHeight,
          aspectRatio
        )
      );
    };

    const handlePointerUp = () => {
      dragRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [aspectRatio, clampedTransform, isDragging, naturalHeight, naturalWidth, onChange]);

  const outputDims = useMemo(
    () =>
      computeTargetOutputDimensions(
        naturalWidth,
        naturalHeight,
        clampedTransform,
        aspectRatio,
        { maxOutputWidth, maxOutputHeight }
      ),
    [naturalWidth, naturalHeight, clampedTransform, aspectRatio, maxOutputWidth, maxOutputHeight]
  );

  const isLowResCrop =
    outputDims.outputWidth < minRecommendedWidth ||
    outputDims.outputHeight < minRecommendedHeight;
  const isModified =
    Math.abs(clampedTransform.offsetX) > 0.001 ||
    Math.abs(clampedTransform.offsetY) > 0.001 ||
    Math.abs(clampedTransform.zoom - 1) > 0.01 ||
    Math.abs(clampedTransform.rotation) > 0.05 ||
    clampedTransform.flipX;

  return (
    <div className="space-y-3">
      {/* Interactive Stage: Pan / Zoom / Rotate Image Under Fixed 16:9 Container Reference */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onDragStart={(e) => e.preventDefault()}
        className={`relative w-full ${stageHeightClass} rounded-2xl border border-stone-800 bg-stone-950 overflow-hidden select-none touch-none ${
          disabled ? 'cursor-default' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Transformed Source Image */}
        <img
          src={src}
          alt="Crop source preview"
          draggable={false}
          style={{
            width: `${renderedImage.width}px`,
            height: `${renderedImage.height}px`,
            transform: `translate(-50%, -50%) translate(${clampedTransform.offsetX * viewport.width}px, ${clampedTransform.offsetY * viewport.height}px) rotate(${clampedTransform.rotation}deg) scaleX(${clampedTransform.flipX ? -1 : 1})`,
          }}
          className="absolute left-1/2 top-1/2 max-w-none pointer-events-none select-none will-change-transform"
        />

        {/* Centered 16:9 Reference Frame with Outer Dimmed Mask */}
        <div
          style={{
            width: `${viewport.width}px`,
            height: `${viewport.height}px`,
            boxShadow: '0 0 0 9999px rgba(12, 10, 9, 0.74)',
          }}
          className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none border-2 rounded-lg transition-colors ${
            isDragging ? 'border-amber-300' : 'border-amber-400'
          }`}
        >
          {/* Corner Brackets */}
          <div className="absolute -top-0.5 -left-0.5 w-4 h-4 border-t-[3px] border-l-[3px] border-amber-300 rounded-tl" />
          <div className="absolute -top-0.5 -right-0.5 w-4 h-4 border-t-[3px] border-r-[3px] border-amber-300 rounded-tr" />
          <div className="absolute -bottom-0.5 -left-0.5 w-4 h-4 border-b-[3px] border-l-[3px] border-amber-300 rounded-bl" />
          <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 border-b-[3px] border-r-[3px] border-amber-300 rounded-br" />

          {/* Rule-of-Thirds Grid */}
          <div className="absolute inset-0">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/20" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/20" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/20" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/20" />
          </div>

          {/* Optional Home Banner Safe-Zone Guides */}
          {showBannerSafeZone && (
            <div className="absolute inset-0">
              <div className="absolute inset-x-0 top-0 h-[15%] bg-stone-950/35 border-b border-dashed border-amber-300/55 flex items-start justify-start p-1.5">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-amber-200/85 bg-stone-950/70 px-1.5 py-0.5 rounded">
                  Banner Header Area
                </span>
              </div>
              <div className="absolute inset-x-0 bottom-0 h-[15%] bg-stone-950/35 border-t border-dashed border-amber-300/55 flex items-end justify-start p-1.5">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-amber-200/85 bg-stone-950/70 px-1.5 py-0.5 rounded">
                  Credit Pill &amp; Controls
                </span>
              </div>
            </div>
          )}

          {/* Frame Reference Badge */}
          <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-stone-950/85 border border-amber-400/50 text-[10px] font-mono font-bold text-amber-300">
            {frameLabel}
          </div>
        </div>
      </div>

      {/* Transform Controls Panel: Scale, Rotate, Flip, Guide, Reset */}
      <div className="rounded-xl border border-stone-800 bg-stone-950/80 p-3 space-y-2.5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Scale / Zoom Control */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-12 shrink-0">
              Scale
            </span>
            <button
              type="button"
              onClick={() => applyUpdate({ zoom: clampedTransform.zoom - 0.15 })}
              disabled={disabled || clampedTransform.zoom <= 1.01}
              className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 disabled:opacity-40 cursor-pointer shrink-0"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <MagnifyingGlassMinus className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={1}
              max={MAX_HERO_CROP_ZOOM}
              step={0.02}
              value={clampedTransform.zoom}
              disabled={disabled}
              onChange={(e) => applyUpdate({ zoom: Number(e.target.value) })}
              aria-label="Image scale"
              className="flex-1 min-w-0 accent-amber-400 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
            />
            <button
              type="button"
              onClick={() => applyUpdate({ zoom: clampedTransform.zoom + 0.15 })}
              disabled={disabled || clampedTransform.zoom >= MAX_HERO_CROP_ZOOM - 0.01}
              className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 disabled:opacity-40 cursor-pointer shrink-0"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <MagnifyingGlassPlus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono tabular-nums text-stone-300 w-11 text-right shrink-0">
              {clampedTransform.zoom.toFixed(2)}&times;
            </span>
          </div>

          {/* Rotation / Straighten Control */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-12 shrink-0">
              Rotate
            </span>
            <button
              type="button"
              onClick={() => applyUpdate({ rotation: clampedTransform.rotation - 90 })}
              disabled={disabled}
              className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 disabled:opacity-40 cursor-pointer shrink-0"
              title="Rotate 90° counter-clockwise"
              aria-label="Rotate 90 degrees left"
            >
              <ArrowCounterClockwise className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={-180}
              max={180}
              step={0.5}
              value={clampedTransform.rotation}
              disabled={disabled}
              onChange={(e) => applyUpdate({ rotation: Number(e.target.value) })}
              aria-label="Image rotation angle"
              className="flex-1 min-w-0 accent-amber-400 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
            />
            <button
              type="button"
              onClick={() => applyUpdate({ rotation: clampedTransform.rotation + 90 })}
              disabled={disabled}
              className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 disabled:opacity-40 cursor-pointer shrink-0"
              title="Rotate 90° clockwise"
              aria-label="Rotate 90 degrees right"
            >
              <ArrowClockwise className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyUpdate({ rotation: 0 })}
              disabled={disabled || Math.abs(clampedTransform.rotation) < 0.05}
              className="text-[11px] font-mono tabular-nums text-stone-300 hover:text-amber-300 w-11 text-right shrink-0 cursor-pointer disabled:cursor-default disabled:hover:text-stone-300"
              title="Click to reset angle to 0°"
            >
              {clampedTransform.rotation > 0 ? '+' : ''}
              {clampedTransform.rotation.toFixed(0)}&deg;
            </button>
          </div>
        </div>

        {/* Quick Action Buttons Row */}
        <div className="pt-2 border-t border-stone-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyUpdate({ flipX: !clampedTransform.flipX })}
              disabled={disabled}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
                clampedTransform.flipX
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-stone-900 border-stone-800 text-stone-300 hover:text-stone-100 hover:bg-stone-800'
              }`}
              title="Flip image horizontally"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>Flip H</span>
            </button>

            {showBannerGuideToggle && (
              <button
                type="button"
                onClick={() => setShowBannerSafeZone((prev) => !prev)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showBannerSafeZone
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
                title="Toggle Home Banner safe-zone guides"
              >
                {showBannerSafeZone ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeSlash className="w-3.5 h-3.5" />
                )}
                <span>Banner Guide</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_HERO_CROP_TRANSFORM })}
              disabled={disabled || !isModified}
              className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[11px] font-semibold text-stone-300 hover:text-stone-100 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              title="Reset pan, scale, rotation, and flip"
            >
              <ArrowCounterClockwise className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <span className="text-[11px] font-mono tabular-nums text-stone-300">
            Output: {outputDims.outputWidth}&times;{outputDims.outputHeight} px
          </span>
        </div>
      </div>

      {/* Helper Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400 px-1">
        <span className="inline-flex items-center gap-1.5">
          <Crop className="w-3.5 h-3.5 text-amber-400" />
          <span>
            Drag image to position &bull; Scroll wheel or use sliders to scale &amp; rotate inside
            the <strong className="text-stone-200">{aspectLabel}</strong> container
          </span>
        </span>
      </div>

      {isLowResCrop && (
        <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {lowResWarningText ||
              `Current zoom produces ${outputDims.outputWidth}×${outputDims.outputHeight}px. Scaling out slightly for at least ${minRecommendedWidth}×${minRecommendedHeight}px is recommended so the banner stays crisp.`}
          </span>
        </div>
      )}
    </div>
  );
};
