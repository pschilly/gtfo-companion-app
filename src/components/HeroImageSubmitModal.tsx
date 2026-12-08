import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsClockwise,
  Camera,
  CameraPlus,
  Check,
  CheckCircle,
  Clock,
  Crop,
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
import {
  buildOptimizedFilename,
  DEFAULT_HERO_CROP_TRANSFORM,
  formatFileSize,
  HERO_FILE_ACCEPT,
  HeroCropTransform,
  LoadedHeroSourceImage,
  loadHeroSourceFromFile,
  PreparedHeroImage,
  renderCroppedOptimizedHeroImage,
} from '../utils/heroImageProcessing';
import { HeroImageCropper } from './HeroImageCropper';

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

  const [sourceImage, setSourceImage] = useState<LoadedHeroSourceImage | null>(null);
  const [cropTransform, setCropTransform] = useState<HeroCropTransform>({
    ...DEFAULT_HERO_CROP_TRANSFORM,
  });
  const [isCropping, setIsCropping] = useState(false);

  const [selectedFile, setSelectedFile] = useState<
    (PreparedHeroImage & { filename: string }) | null
  >(null);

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
    setSourceImage(null);
    setCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
    setIsCropping(false);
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
      const loaded = await loadHeroSourceFromFile(file);
      setSourceImage(loaded);
      setCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
      setSelectedFile(null);
      setIsCropping(true);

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

  const handleApplyCrop = async () => {
    if (!sourceImage || isPreparingImage) return;
    setErrorMsg(null);
    setIsPreparingImage(true);
    try {
      const prepared = await renderCroppedOptimizedHeroImage(
        sourceImage.src,
        cropTransform,
        sourceImage.originalSizeBytes
      );
      setSelectedFile({
        ...prepared,
        filename: buildOptimizedFilename(sourceImage.filename, prepared.format),
      });
      setIsCropping(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to apply crop and optimize image.');
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleClearImage = () => {
    setSourceImage(null);
    setSelectedFile(null);
    setIsCropping(false);
    setErrorMsg(null);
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

    if (!sourceImage && !selectedFile) {
      setErrorMsg('Please select a JPG, PNG, or WEBP screenshot to submit.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Please provide a title for your screenshot.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      let fileToUpload = selectedFile;
      if (!fileToUpload || isCropping) {
        if (!sourceImage) {
          throw new Error('Please select a valid screenshot before submitting.');
        }
        const prepared = await renderCroppedOptimizedHeroImage(
          sourceImage.src,
          cropTransform,
          sourceImage.originalSizeBytes
        );
        fileToUpload = {
          ...prepared,
          filename: buildOptimizedFilename(sourceImage.filename, prepared.format),
        };
        setSelectedFile(fileToUpload);
        setIsCropping(false);
      }

      const res = await submitHeroImage(
        baseUrl,
        {
          title: title.trim(),
          callsign_credit: callsignCredit.trim() || null,
          theatre: theatre.trim() || null,
          caption: caption.trim() || null,
          image_data_url: fileToUpload.dataUrl,
          filename: fileToUpload.filename,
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

              {/* Dropzone / Interactive 16:9 Cropper / Live Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                    DCS Screenshot <span className="text-amber-400">*</span>
                  </label>
                  <span className="text-[11px] text-stone-500">
                    16:9 crop &bull; JPG, PNG, WEBP only (up to 20 MB)
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept={HERO_FILE_ACCEPT}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void handleFileChosen(file);
                  }}
                  className="hidden"
                />

                {!sourceImage && !selectedFile ? (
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
                          Validating &amp; loading screenshot...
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
                            JPG, PNG, or WEBP images only. You can crop to the 16:9 banner frame before uploading; screenshots are preserved at up to 4K UHD in lossless PNG or maximum-quality WEBP.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                ) : isCropping && sourceImage ? (
                  <div className="rounded-2xl border border-amber-500/35 bg-stone-950/70 p-3.5 space-y-3 shadow-xl">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[11px] font-bold text-amber-300">
                          <Crop className="w-3.5 h-3.5" />
                          Frame 16:9 Hero Crop
                        </span>
                        <span className="text-[11px] text-stone-400 truncate font-mono">
                          {sourceImage.filename} ({sourceImage.naturalWidth}&times;
                          {sourceImage.naturalHeight})
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isSubmitting || isPreparingImage}
                          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-stone-200 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={handleClearImage}
                          disabled={isSubmitting || isPreparingImage}
                          className="p-1.5 rounded-lg bg-stone-900 hover:bg-rose-950/80 border border-stone-700 hover:border-rose-500/50 text-stone-300 hover:text-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                          title="Remove screenshot"
                          aria-label="Remove screenshot"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <HeroImageCropper
                      src={sourceImage.src}
                      naturalWidth={sourceImage.naturalWidth}
                      naturalHeight={sourceImage.naturalHeight}
                      transform={cropTransform}
                      onChange={setCropTransform}
                      disabled={isSubmitting || isPreparingImage}
                    />

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {selectedFile && (
                        <button
                          type="button"
                          onClick={() => setIsCropping(false)}
                          disabled={isPreparingImage}
                          className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 transition-colors cursor-pointer"
                        >
                          Cancel Re-crop
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleApplyCrop()}
                        disabled={isPreparingImage || isSubmitting}
                        className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isPreparingImage ? (
                          <>
                            <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                            <span>Optimizing...</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" weight="bold" />
                            <span>Apply Crop &amp; Preview</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : selectedFile ? (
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
                        {sourceImage && (
                          <button
                            type="button"
                            onClick={() => setIsCropping(true)}
                            disabled={isSubmitting}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/90 hover:bg-amber-400 text-stone-950 text-[11px] font-bold inline-flex items-center gap-1 backdrop-blur-md transition-colors cursor-pointer"
                          >
                            <Crop className="w-3.5 h-3.5" />
                            <span>Re-crop</span>
                          </button>
                        )}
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
                          onClick={handleClearImage}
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
                        {formatFileSize(selectedFile.sizeBytes)} {selectedFile.format.toUpperCase()}
                        {!selectedFile.optimized
                          ? ' (Original)'
                          : selectedFile.format === 'png'
                            ? ' (Lossless)'
                            : selectedFile.originalSizeBytes &&
                                selectedFile.originalSizeBytes > selectedFile.sizeBytes
                              ? ` (High-Res from ${formatFileSize(selectedFile.originalSizeBytes)})`
                              : ' (High-Res)'}
                      </span>
                    </div>
                  </div>
                ) : null}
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
                    disabled={
                      isSubmitting ||
                      isPreparingImage ||
                      (!sourceImage && !selectedFile) ||
                      !title.trim()
                    }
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
