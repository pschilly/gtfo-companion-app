import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  Check,
  Crop,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { HeroImageCropper } from './HeroImageCropper';
import {
  buildOptimizedFilename,
  DEFAULT_HERO_CROP_TRANSFORM,
  formatFileSize,
  HeroCropTransform,
  renderCroppedOptimizedHeroImage,
} from '../utils/heroImageProcessing';

export interface AnnouncementImageCropResult {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface AnnouncementImageCropModalProps {
  isOpen: boolean;
  filename: string;
  sourceDataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  originalSizeBytes: number;
  isAlreadyCropped?: boolean;
  onClose: () => void;
  onResetOriginal?: () => void;
  onApply: (result: AnnouncementImageCropResult) => void;
}

type AspectPresetKey = 'original' | '16:9' | '4:3' | '1:1' | '21:9' | '5:2';
type ResizePresetValue = 'original' | 1920 | 1280 | 800;

const ASPECT_PRESETS: Array<{ key: AspectPresetKey; label: string; ratio?: number }> = [
  { key: 'original', label: 'Original' },
  { key: '16:9', label: '16:9', ratio: 16 / 9 },
  { key: '4:3', label: '4:3', ratio: 4 / 3 },
  { key: '1:1', label: '1:1', ratio: 1 },
  { key: '21:9', label: '21:9', ratio: 21 / 9 },
  { key: '5:2', label: '5:2 Banner', ratio: 5 / 2 },
];

const RESIZE_PRESETS: Array<{ value: ResizePresetValue; label: string }> = [
  { value: 'original', label: 'Original Size' },
  { value: 1920, label: '1920px (1080p)' },
  { value: 1280, label: '1280px (720p)' },
  { value: 800, label: '800px (Compact)' },
];

export const AnnouncementImageCropModal: React.FC<AnnouncementImageCropModalProps> = ({
  isOpen,
  filename,
  sourceDataUrl,
  naturalWidth,
  naturalHeight,
  originalSizeBytes,
  isAlreadyCropped = false,
  onClose,
  onResetOriginal,
  onApply,
}) => {
  const [aspectKey, setAspectKey] = useState<AspectPresetKey>('original');
  const [maxWidthPreset, setMaxWidthPreset] = useState<ResizePresetValue>('original');
  const [transform, setTransform] = useState<HeroCropTransform>(DEFAULT_HERO_CROP_TRANSFORM);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAspectKey('original');
    setMaxWidthPreset('original');
    setTransform(DEFAULT_HERO_CROP_TRANSFORM);
    setErrorMsg(null);
  }, [isOpen, sourceDataUrl]);

  // Escape closes ONLY this modal without closing parent composer
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (!isProcessing) onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isProcessing, onClose]);

  const resolvedAspectRatio = useMemo(() => {
    const preset = ASPECT_PRESETS.find((p) => p.key === aspectKey);
    if (preset?.ratio) return preset.ratio;
    return Math.max(1, naturalWidth) / Math.max(1, naturalHeight);
  }, [aspectKey, naturalHeight, naturalWidth]);

  const resolvedAspectLabel = useMemo(() => {
    if (aspectKey === 'original') {
      return `${naturalWidth}×${naturalHeight}`;
    }
    return aspectKey;
  }, [aspectKey, naturalHeight, naturalWidth]);

  const maxOutputWidth = maxWidthPreset === 'original' ? undefined : maxWidthPreset;

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const handleSelectAspect = (nextKey: AspectPresetKey) => {
    setAspectKey(nextKey);
    setTransform(DEFAULT_HERO_CROP_TRANSFORM);
  };

  const handleApply = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    setErrorMsg(null);
    try {
      const result = await renderCroppedOptimizedHeroImage(
        sourceDataUrl,
        transform,
        originalSizeBytes,
        resolvedAspectRatio,
        { maxOutputWidth }
      );
      onApply({
        dataUrl: result.dataUrl,
        filename: buildOptimizedFilename(filename, result.format),
        width: result.width,
        height: result.height,
        sizeBytes: result.sizeBytes,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process cropped image.');
    } finally {
      setIsProcessing(false);
    }
  };

  return createPortal(
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 !m-0 w-screen h-screen z-[1520] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Crop and Resize Announcement Image"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-3xl border border-stone-700/90 bg-stone-900 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
              <Crop className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base text-stone-100 truncate">
                Crop &amp; Resize: {filename}
              </h3>
              <p className="text-xs text-stone-400 truncate">
                Original: {naturalWidth}&times;{naturalHeight}px ({formatFileSize(originalSizeBytes)})
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center cursor-pointer disabled:opacity-40"
            aria-label="Close crop dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Aspect Ratio & Max Width Resize Presets */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Aspect Ratio
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleSelectAspect(preset.key)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      aspectKey === preset.key
                        ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                        : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Max Output Width (Resize)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RESIZE_PRESETS.map((preset) => (
                  <button
                    key={String(preset.value)}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setMaxWidthPreset(preset.value)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      maxWidthPreset === preset.value
                        ? 'bg-emerald-500 text-stone-950 border-emerald-400 font-bold'
                        : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <HeroImageCropper
            src={sourceDataUrl}
            naturalWidth={naturalWidth}
            naturalHeight={naturalHeight}
            transform={transform}
            onChange={setTransform}
            aspectRatio={resolvedAspectRatio}
            maxOutputWidth={maxOutputWidth}
            minRecommendedWidth={0}
            minRecommendedHeight={0}
            showBannerGuideToggle={false}
            frameLabel={aspectKey === 'original' ? 'ORIGINAL' : aspectKey.toUpperCase()}
            aspectLabel={resolvedAspectLabel}
            disabled={isProcessing}
            stageHeightClass="h-[300px] sm:h-[340px]"
          />
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-stone-800 bg-stone-950/75 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div>
            {isAlreadyCropped && onResetOriginal && (
              <button
                type="button"
                disabled={isProcessing}
                onClick={onResetOriginal}
                className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 hover:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowCounterClockwise className="w-3.5 h-3.5" />
                <span>Revert to Original</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={isProcessing}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleApply()}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer disabled:opacity-50"
            >
              {isProcessing ? (
                <>
                  <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" weight="bold" />
                  <span>Apply Crop &amp; Resize</span>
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
