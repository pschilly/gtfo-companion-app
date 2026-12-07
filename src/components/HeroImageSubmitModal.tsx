import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsClockwise,
  Camera,
  CameraPlus,
  CheckCircle,
  Clock,
  Image as ImageIcon,
  Images,
  Sparkle,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  fetchMyHeroImages,
  ManagedHeroImageItem,
  submitHeroImage,
} from '../services/heroService';
import { formatShortDate } from '../utils/formatters';

export interface HeroImageSubmitModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'submit' | 'mine';
  allowAutoApprove?: boolean;
  defaultAutoApprove?: boolean;
  onSubmitted?: (image: ManagedHeroImageItem) => void;
  onOpenManagement?: () => void;
}

const STANDARD_DCS_THEATRES = [
  'Caucasus',
  'Persian Gulf',
  'Syria',
  'Sinai',
  'Marianas',
  'Kola',
  'Afghanistan',
  'Iraq',
  'Nevada',
  'South Atlantic',
  'Germany',
];

const MAX_RAW_BYTES = 15 * 1024 * 1024;
const OPTIMIZE_THRESHOLD_BYTES = 4 * 1024 * 1024;
const MAX_DIMENSION_PX = 3840;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode selected image file.'));
    img.src = src;
  });
}

async function prepareHeroScreenshot(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  optimized: boolean;
}> {
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Screenshot must be 15 MB or smaller.');
  }

  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (file.type && !allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Please choose a PNG, JPEG, or WEBP screenshot.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const needsResize = naturalWidth > MAX_DIMENSION_PX || naturalHeight > MAX_DIMENSION_PX;
  const needsOptimize = file.size > OPTIMIZE_THRESHOLD_BYTES || needsResize;

  if (!needsOptimize) {
    return {
      dataUrl: rawDataUrl,
      width: naturalWidth,
      height: naturalHeight,
      sizeBytes: file.size,
      optimized: false,
    };
  }

  const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(naturalWidth, naturalHeight));
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: rawDataUrl,
      width: naturalWidth,
      height: naturalHeight,
      sizeBytes: file.size,
      optimized: false,
    };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let encoded = canvas.toDataURL('image/webp', 0.9);
  if (!encoded.startsWith('data:image/webp')) {
    encoded = canvas.toDataURL('image/jpeg', 0.9);
  }

  const base64Part = encoded.split(',')[1] || '';
  const estimatedBytes = Math.floor((base64Part.length * 3) / 4);

  if (estimatedBytes >= file.size && !needsResize) {
    return {
      dataUrl: rawDataUrl,
      width: naturalWidth,
      height: naturalHeight,
      sizeBytes: file.size,
      optimized: false,
    };
  }

  return {
    dataUrl: encoded,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: estimatedBytes,
    optimized: true,
  };
}

export const HeroImageSubmitModal: React.FC<HeroImageSubmitModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'submit',
  allowAutoApprove = false,
  defaultAutoApprove = false,
  onSubmitted,
  onOpenManagement,
}) => {
  const { memberProfile, userSession, settings, permissions, addNotification } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [modalTab, setModalTab] = useState<'submit' | 'mine'>(initialTab);
  const [title, setTitle] = useState('');
  const [callsignCredit, setCallsignCredit] = useState('');
  const [theatre, setTheatre] = useState('');
  const [caption, setCaption] = useState('');
  const [autoApprove, setAutoApprove] = useState(defaultAutoApprove);

  const [selectedFile, setSelectedFile] = useState<{
    filename: string;
    dataUrl: string;
    width: number;
    height: number;
    sizeBytes: number;
    optimized: boolean;
  } | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedImage, setSubmittedImage] = useState<ManagedHeroImageItem | null>(null);

  const [mySubmissions, setMySubmissions] = useState<ManagedHeroImageItem[]>([]);
  const [isLoadingMine, setIsLoadingMine] = useState(false);
  const [mineError, setMineError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetForm = useCallback(() => {
    setTitle('');
    setCallsignCredit(memberProfile.callsign || '');
    setTheatre('');
    setCaption('');
    setAutoApprove(allowAutoApprove ? defaultAutoApprove : false);
    setSelectedFile(null);
    setErrorMsg(null);
    setSubmittedImage(null);
  }, [allowAutoApprove, defaultAutoApprove, memberProfile.callsign]);

  const loadMine = useCallback(async () => {
    if (!userSession?.hasPortalToken) return;
    setIsLoadingMine(true);
    setMineError(null);
    try {
      const res = await fetchMyHeroImages(baseUrl, userSession?.accessToken);
      setMySubmissions(Array.isArray(res.images) ? res.images : []);
    } catch (err) {
      setMineError(err instanceof Error ? err.message : 'Unable to load your submissions.');
    } finally {
      setIsLoadingMine(false);
    }
  }, [baseUrl, userSession?.accessToken, userSession?.hasPortalToken]);

  useEffect(() => {
    if (!isOpen) return;
    setModalTab(initialTab);
    resetForm();
    void loadMine();
  }, [initialTab, isOpen, loadMine, resetForm]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const handleFileChosen = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setIsPreparingImage(true);
    try {
      const prepared = await prepareHeroScreenshot(file);
      setSelectedFile({
        filename: file.name,
        ...prepared,
      });
      if (!title.trim()) {
        const cleanBase = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleanBase && !/^(screenshot|screen|dcs|img)\s*\d*$/i.test(cleanBase)) {
          setTitle(cleanBase.slice(0, 120));
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process selected screenshot.');
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleFileChosen(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isPreparingImage) return;

    if (!selectedFile) {
      setErrorMsg('Please select a DCS screenshot to submit.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Please provide a title for your screenshot.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const res = await submitHeroImage(
        baseUrl,
        {
          title: title.trim(),
          callsign_credit: callsignCredit.trim() || null,
          theatre: theatre.trim() || null,
          caption: caption.trim() || null,
          image_data_url: selectedFile.dataUrl,
          filename: selectedFile.filename,
          auto_approve: allowAutoApprove ? autoApprove : false,
        },
        userSession?.accessToken
      );

      setSubmittedImage(res.image);
      setMySubmissions((prev) => [res.image, ...prev.filter((item) => item.id !== res.image.id)]);
      const isManagementContext = Boolean(allowAutoApprove && permissions.views?.hero_images);
      addNotification({
        title:
          res.image.status === 'approved'
            ? 'Hero Screenshot Published'
            : 'Hero Screenshot Submitted',
        message:
          res.image.status === 'approved'
            ? `"${res.image.title}" is now live in the Home spotlight rotation.`
            : `"${res.image.title}" has been queued for Council vetting.`,
        category: 'app',
        actionTab: isManagementContext ? 'hero_images' : 'home',
        ...(isManagementContext ? {} : { metadata: { openHeroSubmissions: true } }),
      });
      onSubmitted?.(res.image);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to submit hero screenshot. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const canManageGallery = Boolean(permissions.views?.hero_images);
  const previewCredit = callsignCredit.trim() || memberProfile.callsign || 'Taskforce Pilot';

  return createPortal(
    <div
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
      className="fixed inset-0 !m-0 w-screen h-screen z-[1460] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Submit Hero Spotlight Screenshot"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-3xl border border-stone-800 bg-stone-900/95 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-stone-800/90 bg-stone-950/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
              <CameraPlus className="w-5 h-5" weight="duotone" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-lg text-stone-100 leading-tight">
                Hero Spotlight Submission
              </h2>
              <p className="text-xs text-stone-400 truncate">
                Suggest a DCS cockpit, formation, or combat screenshot for the Home spotlight banner.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canManageGallery && onOpenManagement && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenManagement();
                }}
                className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Images className="w-3.5 h-3.5" />
                <span>Manage Gallery</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!isSubmitting) onClose();
              }}
              className="w-8 h-8 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close submission dialog"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-6 pt-3 pb-0 border-b border-stone-800/70 bg-stone-950/35 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setModalTab('submit')}
              className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                modalTab === 'submit'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <UploadSimple className="w-3.5 h-3.5" />
              <span>Submit Screenshot</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setModalTab('mine');
                void loadMine();
              }}
              className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                modalTab === 'mine'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>My Submissions</span>
              {mySubmissions.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-stone-800 text-stone-300 text-[10px] font-mono tabular-nums">
                  {mySubmissions.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {modalTab === 'mine' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-stone-400">
                  Track vetting status for screenshots you have submitted to the Hero Gallery.
                </p>
                <button
                  type="button"
                  onClick={() => void loadMine()}
                  disabled={isLoadingMine}
                  className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ArrowsClockwise
                    className={`w-3.5 h-3.5 ${isLoadingMine ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>

              {mineError && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                  <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{mineError}</span>
                </div>
              )}

              {isLoadingMine && mySubmissions.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-400">
                  Loading your submissions...
                </div>
              ) : mySubmissions.length === 0 ? (
                <div className="py-12 px-6 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-center space-y-3">
                  <Camera className="w-9 h-9 text-stone-600 mx-auto" />
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-stone-200">
                      No submissions yet
                    </div>
                    <p className="text-xs text-stone-400 max-w-sm mx-auto">
                      Submit a clean widescreen screenshot from your latest sortie for a chance to be featured on the Home banner.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalTab('submit')}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CameraPlus className="w-3.5 h-3.5" />
                    <span>Submit Your First Screenshot</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {mySubmissions.map((item) => {
                    const statusBadge =
                      item.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                          <CheckCircle className="w-3 h-3" />
                          {item.is_active ? 'Approved & Live' : 'Approved (Benched)'}
                        </span>
                      ) : item.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/35">
                          <XCircle className="w-3 h-3" />
                          Rejected
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                          <Clock className="w-3 h-3" />
                          Pending Review
                        </span>
                      );

                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-2xl border border-stone-800 bg-stone-950/70 flex flex-col sm:flex-row gap-3.5"
                      >
                        <div className="w-full sm:w-44 aspect-video rounded-xl overflow-hidden border border-stone-800 bg-stone-900 shrink-0">
                          <img
                            src={item.image_url}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-display font-bold text-sm text-stone-100 truncate">
                              {item.title}
                            </h3>
                            {statusBadge}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-400">
                            <span>Credit: {item.credit}</span>
                            {item.theatre && (
                              <>
                                <span className="text-stone-600">&bull;</span>
                                <span>{item.theatre}</span>
                              </>
                            )}
                            {item.created_at && (
                              <>
                                <span className="text-stone-600">&bull;</span>
                                <span>Submitted {formatShortDate(item.created_at)}</span>
                              </>
                            )}
                          </div>
                          {item.caption && (
                            <p className="text-xs text-stone-300 line-clamp-2">{item.caption}</p>
                          )}
                          {item.status === 'rejected' && item.rejection_reason && (
                            <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200">
                              <span className="font-semibold text-rose-300">Review Note: </span>
                              {item.rejection_reason}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : submittedImage ? (
            <div className="py-6 space-y-5 text-center">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10">
                <CheckCircle className="w-8 h-8" weight="duotone" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="font-display font-bold text-lg text-stone-100">
                  {submittedImage.status === 'approved'
                    ? 'Screenshot Published to Spotlight'
                    : 'Screenshot Submitted for Review'}
                </h3>
                <p className="text-xs text-stone-400 leading-relaxed">
                  {submittedImage.status === 'approved'
                    ? `"${submittedImage.title}" is now approved and live in the Home hero rotation.`
                    : `"${submittedImage.title}" has been received and queued for GTFO Council vetting. You can monitor its status anytime under My Submissions.`}
                </p>
              </div>

              <div className="max-w-md mx-auto rounded-2xl overflow-hidden border border-stone-800 bg-stone-950 shadow-xl">
                <div className="relative aspect-video">
                  <img
                    src={submittedImage.image_url}
                    alt={submittedImage.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-stone-950/85 to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-left">
                    <span className="text-xs font-semibold text-stone-100 truncate">
                      {submittedImage.title}
                    </span>
                    <span className="text-[11px] text-amber-300 font-semibold shrink-0">
                      {submittedImage.credit}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CameraPlus className="w-3.5 h-3.5 text-amber-400" />
                  <span>Submit Another</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                  <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Dropzone / Live 16:9 Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                    DCS Screenshot <span className="text-amber-400">*</span>
                  </label>
                  <span className="text-[11px] text-stone-500">
                    16:9 widescreen recommended &bull; PNG, JPG, WEBP up to 15 MB
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void handleFileChosen(file);
                  }}
                  className="hidden"
                />

                {!selectedFile ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
                      isDragging
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-stone-700/90 hover:border-amber-500/50 bg-stone-950/60 hover:bg-stone-950/90'
                    }`}
                  >
                    {isPreparingImage ? (
                      <div className="space-y-2">
                        <ArrowsClockwise className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                        <p className="text-xs font-medium text-stone-300">
                          Preparing high-resolution preview...
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="w-12 h-12 rounded-2xl bg-stone-900 border border-stone-800 text-amber-400 flex items-center justify-center mx-auto">
                          <UploadSimple className="w-6 h-6" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-stone-200">
                            Drop your DCS screenshot here, or click to browse
                          </p>
                          <p className="text-xs text-stone-400">
                            Tip: Clean cockpit, formation, or combat shots without HUD clutter look best on the Home banner.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl overflow-hidden border border-stone-800 bg-stone-950 shadow-xl">
                    {/* Live Hero Banner Preview */}
                    <div className="relative aspect-video bg-stone-950">
                      <img
                        src={selectedFile.dataUrl}
                        alt={title || selectedFile.filename}
                        className="w-full h-full object-cover object-center"
                      />
                      <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-stone-950/65 to-transparent pointer-events-none" />
                      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-stone-950/85 via-stone-950/35 to-transparent pointer-events-none" />

                      <div className="absolute top-3 right-3 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isSubmitting}
                          className="px-2.5 py-1 rounded-lg bg-stone-950/85 hover:bg-stone-900 border border-stone-700 text-[11px] font-semibold text-stone-200 hover:text-amber-300 backdrop-blur-md transition-colors cursor-pointer"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedFile(null)}
                          disabled={isSubmitting}
                          className="p-1.5 rounded-lg bg-stone-950/85 hover:bg-rose-950/80 border border-stone-700 hover:border-rose-500/50 text-stone-300 hover:text-rose-200 backdrop-blur-md transition-colors cursor-pointer"
                          title="Remove screenshot"
                          aria-label="Remove screenshot"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Simulated Spotlight Credit Pill */}
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 bg-stone-950/80 backdrop-blur-md px-3 py-1 rounded-full border border-stone-800/80 text-xs max-w-full">
                          <span className="inline-flex items-center gap-1 text-amber-400 text-[10px] uppercase font-bold tracking-wider shrink-0">
                            <Camera className="w-3 h-3" />
                            Spotlight Preview
                          </span>
                          {caption.trim() && (
                            <>
                              <span className="text-stone-600">&bull;</span>
                              <span className="text-stone-300 truncate max-w-[200px]">
                                {caption.trim()}
                              </span>
                            </>
                          )}
                          <span className="text-stone-600">&bull;</span>
                          <span className="text-stone-400 shrink-0">
                            Shot by <strong className="text-amber-300">{previewCredit}</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="px-3.5 py-2 bg-stone-900/70 border-t border-stone-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
                      <span className="truncate font-mono">{selectedFile.filename}</span>
                      <span className="tabular-nums shrink-0">
                        {selectedFile.width}&times;{selectedFile.height} &bull;{' '}
                        {formatFileSize(selectedFile.sizeBytes)}
                        {selectedFile.optimized ? ' (Optimized)' : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Metadata Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="hero-submit-title"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                  >
                    Title <span className="text-amber-400">*</span>
                  </label>
                  <input
                    id="hero-submit-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    required
                    placeholder="e.g. Sunset Viper CAP over Latakia"
                    className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="hero-submit-credit"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                  >
                    Pilot Credit / Callsign
                  </label>
                  <input
                    id="hero-submit-credit"
                    type="text"
                    value={callsignCredit}
                    onChange={(e) => setCallsignCredit(e.target.value)}
                    maxLength={80}
                    placeholder={memberProfile.callsign || 'Leave blank for account callsign'}
                    className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="hero-submit-theatre"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                  >
                    DCS Theatre / Map
                  </label>
                  <input
                    id="hero-submit-theatre"
                    type="text"
                    list="gtfo-hero-theatre-options"
                    value={theatre}
                    onChange={(e) => setTheatre(e.target.value)}
                    maxLength={80}
                    placeholder="e.g. Syria, Caucasus, Kola"
                    className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                  />
                  <datalist id="gtfo-hero-theatre-options">
                    {STANDARD_DCS_THEATRES.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="hero-submit-caption"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                  >
                    Caption / Sortie Context
                  </label>
                  <textarea
                    id="hero-submit-caption"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    maxLength={1000}
                    rows={3}
                    placeholder="Describe the sortie, flight package, or tactical moment..."
                    className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60 resize-none"
                  />
                </div>
              </div>

              {allowAutoApprove && (
                <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoApprove}
                    onChange={(e) => setAutoApprove(e.target.checked)}
                    className="mt-0.5 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500/40"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                      <Sparkle className="w-3.5 h-3.5 text-amber-400" />
                      <span>Approve and publish immediately to Home rotation</span>
                    </div>
                    <p className="text-[11px] text-stone-400">
                      Uncheck to place this upload into the Pending Vetting queue first.
                    </p>
                  </div>
                </label>
              )}

              <div className="pt-2 border-t border-stone-800/80 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-stone-400">
                  {allowAutoApprove && autoApprove
                    ? 'Will appear immediately in the Home Spotlight banner.'
                    : 'Submissions are reviewed by GTFO Council before appearing on Home.'}
                </p>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isSubmitting}
                    className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || isPreparingImage || !selectedFile || !title.trim()}
                    className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                        <span>Uploading...</span>
                      </>
                    ) : (
                      <>
                        <CameraPlus className="w-3.5 h-3.5" />
                        <span>
                          {allowAutoApprove && autoApprove
                            ? 'Upload & Publish'
                            : 'Submit for Review'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
