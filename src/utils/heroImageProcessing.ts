import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '../services/tauriBridge';

export const HERO_ASPECT_RATIO = 16 / 9;
export const DISCORD_EVENT_COVER_ASPECT_RATIO = 800 / 320; // 5:2 Discord Scheduled Event banner
export const DISCORD_EVENT_MIN_WIDTH_PX = 800;
export const DISCORD_EVENT_MIN_HEIGHT_PX = 320;

export const ALLOWED_HERO_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_HERO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;

export const HERO_FILE_ACCEPT = '.jpg,.jpeg,.png,.webp';

export const MAX_RAW_HERO_BYTES = 20 * 1024 * 1024; // 20 MB raw input cap (supports 4K DCS PNGs)
export const MAX_OPTIMIZED_WIDTH_PX = 3840; // 4K UHD 16:9 ceiling (3840x2160)
export const MAX_OPTIMIZED_HEIGHT_PX = 2160;
export const MAX_LOSSLESS_PNG_BYTES = 6 * 1024 * 1024; // Keep 100% lossless PNG when <= 6 MB
export const TARGET_MAX_OUTPUT_BYTES = 7 * 1024 * 1024; // ~7 MB binary (~9.3 MB base64) ceiling for max fidelity
export const MIN_RECOMMENDED_WIDTH_PX = 1280;
export const MIN_CROP_DIMENSION_PX = 160;

/**
 * Transform describing how the source image is framed inside the 16:9 reference container.
 * - offsetX / offsetY: pan offset as a fraction of viewport width / height (0, 0 = centered)
 * - zoom: scale multiplier >= 1.0 applied on top of the rotation-aware cover scale
 * - rotation: degrees in [-180, 180]
 * - flipX: horizontal mirror
 */
export interface HeroCropTransform {
  offsetX: number;
  offsetY: number;
  zoom: number;
  rotation: number;
  flipX: boolean;
}

export const DEFAULT_HERO_CROP_TRANSFORM: HeroCropTransform = {
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
  rotation: 0,
  flipX: false,
};

export const MAX_HERO_CROP_ZOOM = 5;

export interface PreparedHeroImage {
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  format: 'png' | 'webp' | 'jpeg';
  quality: number;
  originalSizeBytes?: number;
  optimized: boolean;
}

export interface LoadedHeroSourceImage {
  src: string;
  filename: string;
  naturalWidth: number;
  naturalHeight: number;
  originalSizeBytes: number;
  detectedFormat: 'jpeg' | 'png' | 'webp';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx).toLowerCase();
}

/**
 * Extracts the dropped image File from a DragEvent's DataTransfer, checking
 * both `dataTransfer.files` and `dataTransfer.items` for cross-webview reliability.
 */
export function extractDroppedImageFile(
  dataTransfer: DataTransfer | null | undefined
): File | null {
  if (!dataTransfer) return null;

  const files = Array.from(dataTransfer.files || []);
  if (files.length > 0) {
    const preferred = files.find((file) => {
      const mime = (file.type || '').toLowerCase();
      const ext = getFileExtension(file.name || '');
      return (
        ALLOWED_HERO_MIME_TYPES.includes(mime as (typeof ALLOWED_HERO_MIME_TYPES)[number]) ||
        ALLOWED_HERO_EXTENSIONS.includes(ext as (typeof ALLOWED_HERO_EXTENSIONS)[number]) ||
        mime.startsWith('image/')
      );
    });
    return preferred || files[0];
  }

  const items = Array.from(dataTransfer.items || []);
  for (const item of items) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) {
        return file;
      }
    }
  }

  return null;
}

function detectImageFormatFromBytes(bytes: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

/**
 * Strictly validates that a File is a JPG, PNG, or WEBP image using:
 * 1. File size cap
 * 2. Extension allow-list
 * 3. MIME type allow-list
 * 4. Binary magic-byte header inspection
 */
export async function validateHeroImageFile(
  file: File
): Promise<{ detectedFormat: 'jpeg' | 'png' | 'webp' }> {
  if (!file) {
    throw new Error('No image file selected.');
  }

  if (file.size <= 0) {
    throw new Error('The selected file is empty.');
  }

  if (file.size > MAX_RAW_HERO_BYTES) {
    throw new Error(
      `Screenshot must be ${formatFileSize(MAX_RAW_HERO_BYTES)} or smaller (selected file is ${formatFileSize(file.size)}).`
    );
  }

  const mime = (file.type || '').toLowerCase().trim();
  if (mime) {
    if (mime.startsWith('video/')) {
      throw new Error(
        'Video files are not supported yet. Please upload a JPG, PNG, or WEBP image.'
      );
    }
    if (!ALLOWED_HERO_MIME_TYPES.includes(mime as (typeof ALLOWED_HERO_MIME_TYPES)[number])) {
      throw new Error(
        `Unsupported file type (${mime}). Only JPG, PNG, and WEBP images are allowed.`
      );
    }
  }

  const ext = getFileExtension(file.name || '');
  if (
    ext &&
    !ALLOWED_HERO_EXTENSIONS.includes(ext as (typeof ALLOWED_HERO_EXTENSIONS)[number])
  ) {
    throw new Error(
      `Unsupported file extension (${ext}). Only .jpg, .jpeg, .png, and .webp images are allowed.`
    );
  }

  if (!mime && !ext) {
    throw new Error('Unable to verify file type. Only JPG, PNG, and WEBP images are allowed.');
  }

  const headerBuffer = await file.slice(0, 12).arrayBuffer();
  const detectedFormat = detectImageFormatFromBytes(new Uint8Array(headerBuffer));
  if (!detectedFormat) {
    throw new Error(
      'Invalid or unsupported image file. Only genuine JPG, PNG, and WEBP images are allowed.'
    );
  }

  return { detectedFormat };
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export function loadImageElement(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode selected image.'));
    img.src = src;
  });
}

/**
 * Validates and loads a local File into a source object ready for the interactive cropper.
 */
export async function loadHeroSourceFromFile(file: File): Promise<LoadedHeroSourceImage> {
  const { detectedFormat } = await validateHeroImageFile(file);
  const src = await readFileAsDataUrl(file);
  const img = await loadImageElement(src);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  if (naturalWidth < MIN_CROP_DIMENSION_PX || naturalHeight < MIN_CROP_DIMENSION_PX) {
    throw new Error(
      `Image is too small (${naturalWidth}×${naturalHeight}). Please choose a higher-resolution screenshot.`
    );
  }

  return {
    src,
    filename: file.name,
    naturalWidth,
    naturalHeight,
    originalSizeBytes: file.size,
    detectedFormat,
  };
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Loads an existing remote hero image URL as a canvas-safe data URL so it can be cropped
 * and re-encoded without tainting the HTML canvas (handles CORS via fetch or Tauri native bridge).
 */
export async function loadRemoteHeroSource(
  imageUrl: string,
  fallbackFilename = 'hero-image.webp',
  accessToken?: string
): Promise<LoadedHeroSourceImage> {
  const cleanUrl = (imageUrl || '').trim();
  if (!cleanUrl) {
    throw new Error('Image URL is missing.');
  }

  let dataUrl: string | null = null;
  let byteLength = 0;
  let detectedFormat: 'jpeg' | 'png' | 'webp' = 'webp';

  // 1. Try standard CORS-enabled fetch first
  try {
    const resp = await fetch(cleanUrl, { mode: 'cors', cache: 'no-store' });
    if (resp.ok) {
      const blob = await resp.blob();
      byteLength = blob.size;
      const headerBuf = await blob.slice(0, 12).arrayBuffer();
      detectedFormat = detectImageFormatFromBytes(new Uint8Array(headerBuf)) || 'webp';
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to convert remote image to data URL.'));
        reader.readAsDataURL(blob);
      });
    }
  } catch {
    // Fall through to Tauri native binary fetch
  }

  // 2. Fallback to Tauri native HTTP client (bypasses browser CORS restrictions on R2/CDN)
  if (!dataUrl && isTauriRuntime()) {
    try {
      const base64 = await invoke<string>('fetch_portal_binary', {
        endpointUrl: cleanUrl,
        accessToken: accessToken || null,
      });
      const bytes = base64ToUint8Array(base64);
      byteLength = bytes.length;
      const fmt = detectImageFormatFromBytes(bytes) || 'webp';
      detectedFormat = fmt;
      const mime = fmt === 'png' ? 'image/png' : fmt === 'jpeg' ? 'image/jpeg' : 'image/webp';
      dataUrl = `data:${mime};base64,${base64}`;
    } catch (err) {
      throw new Error(
        err instanceof Error
          ? `Unable to load image for cropping: ${err.message}`
          : 'Unable to load remote image for cropping.'
      );
    }
  }

  if (!dataUrl) {
    throw new Error(
      'Unable to load this remote image for cropping due to browser CORS restrictions. Try opening the desktop app or replacing the image from your computer.'
    );
  }

  const img = await loadImageElement(dataUrl);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const urlPathName = cleanUrl.split('?')[0].split('/').pop() || fallbackFilename;

  return {
    src: dataUrl,
    filename: urlPathName,
    naturalWidth,
    naturalHeight,
    originalSizeBytes: byteLength,
    detectedFormat,
  };
}

export function normalizeRotationDegrees(deg: number): number {
  let wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
  if (Object.is(wrapped, -0) || Math.abs(wrapped) < 0.001) wrapped = 0;
  return Number(wrapped.toFixed(1));
}

/**
 * Computes the minimum scale (in viewport-height-normalized units, where V_h = 1 and V_w = aspectRatio)
 * required so the rotated source image completely covers all 4 corners of the target aspect container.
 */
export function computeCoverScale(
  naturalWidth: number,
  naturalHeight: number,
  rotationDeg: number,
  aspectRatio = HERO_ASPECT_RATIO
): { coverScale: number; rotatedBoxW: number; rotatedBoxH: number } {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const rad = (rotationDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));

  const rotatedBoxW = aspectRatio * absCos + 1 * absSin;
  const rotatedBoxH = aspectRatio * absSin + 1 * absCos;
  const coverScale = Math.max(rotatedBoxW / safeW, rotatedBoxH / safeH);

  return { coverScale, rotatedBoxW, rotatedBoxH };
}

/**
 * Clamps a HeroCropTransform so the image always covers the entire 16:9 viewport
 * with zero empty corners regardless of rotation angle or pan offset.
 */
export function clampHeroCropTransform(
  transform: HeroCropTransform,
  naturalWidth: number,
  naturalHeight: number,
  aspectRatio = HERO_ASPECT_RATIO
): HeroCropTransform {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const rotation = normalizeRotationDegrees(transform.rotation);
  const zoom = Math.max(1, Math.min(MAX_HERO_CROP_ZOOM, Number(transform.zoom) || 1));

  const { coverScale, rotatedBoxW, rotatedBoxH } = computeCoverScale(
    safeW,
    safeH,
    rotation,
    aspectRatio
  );
  const effectiveScale = coverScale * zoom;

  const maxLocalU = Math.max(0, (effectiveScale * safeW - rotatedBoxW) / 2);
  const maxLocalV = Math.max(0, (effectiveScale * safeH - rotatedBoxH) / 2);

  // Convert viewport-fraction offset into normalized viewport units (V_w = aspectRatio, V_h = 1)
  const tx = (Number(transform.offsetX) || 0) * aspectRatio;
  const ty = Number(transform.offsetY) || 0;

  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  // Rotate pan into image-local axes, clamp, then rotate back
  const u = tx * cos + ty * sin;
  const v = -tx * sin + ty * cos;

  const clampedU = Math.max(-maxLocalU, Math.min(maxLocalU, u));
  const clampedV = Math.max(-maxLocalV, Math.min(maxLocalV, v));

  const clampedTx = clampedU * cos - clampedV * sin;
  const clampedTy = clampedU * sin + clampedV * cos;

  return {
    offsetX: clampedTx / aspectRatio,
    offsetY: clampedTy,
    zoom,
    rotation,
    flipX: Boolean(transform.flipX),
  };
}

/**
 * Computes the target output pixel dimensions for a given HeroCropTransform without upscaling.
 */
export function computeTargetOutputDimensions(
  naturalWidth: number,
  naturalHeight: number,
  transform: HeroCropTransform,
  aspectRatio = HERO_ASPECT_RATIO,
  options?: {
    minOutputWidth?: number;
    minOutputHeight?: number;
    maxOutputWidth?: number;
    maxOutputHeight?: number;
  }
): {
  effectiveSourceWidth: number;
  effectiveSourceHeight: number;
  outputWidth: number;
  outputHeight: number;
} {
  const clamped = clampHeroCropTransform(transform, naturalWidth, naturalHeight, aspectRatio);
  const { coverScale } = computeCoverScale(
    naturalWidth,
    naturalHeight,
    clamped.rotation,
    aspectRatio
  );
  const effectiveScale = coverScale * clamped.zoom;

  const effectiveSourceHeight = Math.max(1, Math.round(1 / effectiveScale));
  const effectiveSourceWidth = Math.max(1, Math.round(aspectRatio / effectiveScale));

  const maxW = options?.maxOutputWidth
    ? Math.min(MAX_OPTIMIZED_WIDTH_PX, Math.max(1, options.maxOutputWidth))
    : MAX_OPTIMIZED_WIDTH_PX;
  const maxH = options?.maxOutputHeight
    ? Math.min(MAX_OPTIMIZED_HEIGHT_PX, Math.max(1, options.maxOutputHeight))
    : MAX_OPTIMIZED_HEIGHT_PX;

  // Never upscale unless an explicit minimum output size (e.g. Discord 800x320) is requested; cap at maxW x maxH
  let outputHeight = Math.max(1, Math.min(maxH, effectiveSourceHeight));
  let outputWidth = Math.max(1, Math.round(outputHeight * aspectRatio));
  if (outputWidth > maxW) {
    outputWidth = maxW;
    outputHeight = Math.max(1, Math.round(outputWidth / aspectRatio));
  }

  const minW = Math.max(0, options?.minOutputWidth ?? 0);
  const minH = Math.max(0, options?.minOutputHeight ?? 0);
  if (minW > 0 || minH > 0) {
    if (outputWidth < minW) {
      outputWidth = minW;
      outputHeight = Math.max(1, Math.round(outputWidth / aspectRatio));
    }
    if (outputHeight < minH) {
      outputHeight = minH;
      outputWidth = Math.max(1, Math.round(outputHeight * aspectRatio));
    }
  }

  return {
    effectiveSourceWidth,
    effectiveSourceHeight,
    outputWidth,
    outputHeight,
  };
}

function estimateDataUrlBytes(dataUrl: string): number {
  const base64Part = dataUrl.split(',')[1] || '';
  return Math.floor((base64Part.length * 3) / 4);
}

/**
 * Renders the transformed (panned, zoomed, rotated, flipped) 16:9 crop of the source image,
 * preserves resolution up to 4K UHD (3840x2160, never upscaling), and keeps untouched 16:9
 * PNG/WEBP/JPEG originals bit-for-bit when within the upload budget. For cropped/transformed
 * images, prefers 100% lossless PNG when within budget, falling back to maximum-fidelity WEBP
 * (or JPEG if WEBP is unsupported).
 */
export async function renderCroppedOptimizedHeroImage(
  src: string,
  transform: HeroCropTransform,
  originalSizeBytes?: number,
  aspectRatio = HERO_ASPECT_RATIO,
  options?: {
    minOutputWidth?: number;
    minOutputHeight?: number;
    maxOutputWidth?: number;
    maxOutputHeight?: number;
  }
): Promise<PreparedHeroImage> {
  const img = await loadImageElement(src);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const clamped = clampHeroCropTransform(transform, naturalWidth, naturalHeight, aspectRatio);
  const maxW = options?.maxOutputWidth
    ? Math.min(MAX_OPTIMIZED_WIDTH_PX, Math.max(1, options.maxOutputWidth))
    : MAX_OPTIMIZED_WIDTH_PX;
  const maxH = options?.maxOutputHeight
    ? Math.min(MAX_OPTIMIZED_HEIGHT_PX, Math.max(1, options.maxOutputHeight))
    : MAX_OPTIMIZED_HEIGHT_PX;

  // If the user made no crop/pan/zoom/rotate/flip changes and the source is already a
  // cleanly-sized matching-aspect PNG, WEBP, or JPEG within our resolution and byte budget,
  // pass it through untouched to avoid any re-encoding quality loss.
  const isUntouchedTransform =
    Math.abs(clamped.offsetX) < 0.001 &&
    Math.abs(clamped.offsetY) < 0.001 &&
    Math.abs(clamped.zoom - 1) < 0.005 &&
    Math.abs(clamped.rotation) < 0.05 &&
    !clamped.flipX;
  const sourceAspect = naturalWidth / Math.max(1, naturalHeight);
  const isMatchingAspect = Math.abs(sourceAspect - aspectRatio) / aspectRatio < 0.01;
  const meetsMinDims =
    naturalWidth >= (options?.minOutputWidth ?? 0) &&
    naturalHeight >= (options?.minOutputHeight ?? 0);
  const isAlreadyPng = src.startsWith('data:image/png;base64,');
  const isAlreadyWebp = src.startsWith('data:image/webp;base64,');
  const isAlreadyJpeg =
    src.startsWith('data:image/jpeg;base64,') || src.startsWith('data:image/jpg;base64,');

  if (
    isUntouchedTransform &&
    isMatchingAspect &&
    meetsMinDims &&
    (isAlreadyPng || isAlreadyWebp || isAlreadyJpeg) &&
    naturalWidth <= maxW &&
    naturalHeight <= maxH
  ) {
    const srcBytes = estimateDataUrlBytes(src);
    if (srcBytes > 0 && srcBytes <= TARGET_MAX_OUTPUT_BYTES) {
      return {
        dataUrl: src,
        width: naturalWidth,
        height: naturalHeight,
        sizeBytes: srcBytes,
        format: isAlreadyPng ? 'png' : isAlreadyWebp ? 'webp' : 'jpeg',
        quality: 1,
        originalSizeBytes,
        optimized: false,
      };
    }
  }
  const { coverScale } = computeCoverScale(
    naturalWidth,
    naturalHeight,
    clamped.rotation,
    aspectRatio
  );
  const effectiveScale = coverScale * clamped.zoom;

  const { outputWidth, outputHeight } = computeTargetOutputDimensions(
    naturalWidth,
    naturalHeight,
    clamped,
    aspectRatio,
    options
  );

  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas for image optimization.');
  }

  // Fill with dark stone background in case a PNG had transparency
  ctx.fillStyle = '#0c0a09';
  ctx.fillRect(0, 0, outputWidth, outputHeight);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.translate(
    outputWidth / 2 + clamped.offsetX * outputWidth,
    outputHeight / 2 + clamped.offsetY * outputHeight
  );
  ctx.rotate((clamped.rotation * Math.PI) / 180);
  if (clamped.flipX) {
    ctx.scale(-1, 1);
  }

  const drawWidth = naturalWidth * effectiveScale * outputHeight;
  const drawHeight = naturalHeight * effectiveScale * outputHeight;
  ctx.drawImage(img, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();

  // 1. Prefer 100% lossless PNG when the cropped output fits comfortably within our upload budget
  const pngDataUrl = canvas.toDataURL('image/png');
  if (pngDataUrl.startsWith('data:image/png;base64,')) {
    const pngBytes = estimateDataUrlBytes(pngDataUrl);
    if (pngBytes > 0 && pngBytes <= MAX_LOSSLESS_PNG_BYTES) {
      return {
        dataUrl: pngDataUrl,
        width: outputWidth,
        height: outputHeight,
        sizeBytes: pngBytes,
        format: 'png',
        quality: 1,
        originalSizeBytes,
        optimized: true,
      };
    }
  }

  // 2. Otherwise encode at maximum-fidelity WEBP (with JPEG fallback if WEBP is unsupported)
  const testWebp = canvas.toDataURL('image/webp', 1.0);
  const supportsWebp = testWebp.startsWith('data:image/webp');
  const mime = supportsWebp ? 'image/webp' : 'image/jpeg';
  const format: 'webp' | 'jpeg' = supportsWebp ? 'webp' : 'jpeg';

  const qualitySteps = supportsWebp ? [1.0, 0.98, 0.96, 0.94] : [0.98, 0.96, 0.94];
  let bestDataUrl = supportsWebp ? testWebp : canvas.toDataURL(mime, qualitySteps[0]);
  let bestQuality = qualitySteps[0];
  let bestBytes = estimateDataUrlBytes(bestDataUrl);

  for (let i = 1; i < qualitySteps.length && bestBytes > TARGET_MAX_OUTPUT_BYTES; i++) {
    const q = qualitySteps[i];
    const candidate = canvas.toDataURL(mime, q);
    const candidateBytes = estimateDataUrlBytes(candidate);
    bestDataUrl = candidate;
    bestQuality = q;
    bestBytes = candidateBytes;
  }

  if (
    !bestDataUrl.startsWith('data:image/webp;base64,') &&
    !bestDataUrl.startsWith('data:image/jpeg;base64,')
  ) {
    throw new Error('Failed to encode image as PNG, WEBP, or JPEG.');
  }

  return {
    dataUrl: bestDataUrl,
    width: outputWidth,
    height: outputHeight,
    sizeBytes: bestBytes,
    format,
    quality: bestQuality,
    originalSizeBytes,
    optimized: true,
  };
}

export function buildOptimizedFilename(
  originalFilename: string,
  format: 'png' | 'webp' | 'jpeg'
): string {
  const base = (originalFilename || 'hero-screenshot')
    .replace(/\.[^/.]+$/, '')
    .trim();
  const safeBase = base || 'hero-screenshot';
  const ext = format === 'png' ? 'png' : format === 'webp' ? 'webp' : 'jpg';
  return `${safeBase}.${ext}`;
}
