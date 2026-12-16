import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  Check,
  CheckCircle,
  Crop,
  Image as ImageIcon,
  Megaphone,
  PaperPlaneTilt,
  Trash,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  createAnnouncement,
  fetchAnnouncements,
  updateAnnouncement,
} from '../services/announcementService';
import {
  AnnouncementColorOption,
  AnnouncementImage,
  AnnouncementItem,
  AnnouncementMentionOption,
} from '../types';
import {
  formatFileSize,
  loadImageElement,
  MAX_RAW_HERO_BYTES,
  readFileAsDataUrl,
} from '../utils/heroImageProcessing';
import { AnnouncementImageCropModal } from './AnnouncementImageCropModal';
import { FloatingModalWindow } from './FloatingModalWindow';
import { MarkdownEditor } from './MarkdownEditor';

const DEFAULT_COLORS: AnnouncementColorOption[] = [
  { value: '#deb553', label: 'GTFO Branding Gold' },
  { value: '#770000', label: 'Red' },
  { value: '#52DE80', label: 'Green' },
  { value: '#52A9DE', label: 'Blue' },
];

function toLocalDateTimeInputValue(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 3600 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export interface PendingAnnouncementImage {
  id: string;
  filename: string;
  data_url: string;
  original_data_url: string;
  original_filename: string;
  original_width: number;
  original_height: number;
  original_size_bytes: number;
  width: number;
  height: number;
  size_bytes: number;
  is_gif: boolean;
  is_cropped: boolean;
}

export interface AnnouncementFormModalProps {
  isOpen: boolean;
  editingArticle: AnnouncementItem | null;
  canPublish?: boolean;
  mentionOptions?: AnnouncementMentionOption[];
  colorOptions?: AnnouncementColorOption[];
  focusSignal?: number;
  onClose: () => void;
  onSaved: (announcement: AnnouncementItem, isEditing: boolean) => void | Promise<void>;
}

export const AnnouncementFormModal: React.FC<AnnouncementFormModalProps> = ({
  isOpen,
  editingArticle,
  canPublish,
  mentionOptions,
  colorOptions,
  focusSignal,
  onClose,
  onSaved,
}) => {
  const {
    memberProfile,
    userSession,
    settings,
    addNotification,
    markAnnouncementSeen,
    setSelectedAnnouncementId,
    permissions: portalPermissions,
    devPermissionOverrides,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const discordId = userSession?.id || memberProfile.discordId;
  const authToken = userSession?.accessToken;

  const [fetchedMentionOptions, setFetchedMentionOptions] = useState<AnnouncementMentionOption[]>(
    []
  );
  const [fetchedColorOptions, setFetchedColorOptions] = useState<AnnouncementColorOption[]>([]);
  const [fetchedCanPublish, setFetchedCanPublish] = useState<boolean | undefined>(undefined);

  const [formTitle, setFormTitle] = useState('');
  const [formColor, setFormColor] = useState('#deb553');
  const [formMentions, setFormMentions] = useState<string[]>([]);
  const [formPublishMode, setFormPublishMode] = useState<'now' | 'schedule' | 'draft'>('now');
  const [formScheduledAt, setFormScheduledAt] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formExistingImages, setFormExistingImages] = useState<AnnouncementImage[]>([]);
  const [formNewImages, setFormNewImages] = useState<PendingAnnouncementImage[]>([]);
  const [imageProcessingProgress, setImageProcessingProgress] = useState<{
    current: number;
    total: number;
    filename: string;
  } | null>(null);
  const [imageUploadNotice, setImageUploadNotice] = useState<string | null>(null);
  const [isDraggingImages, setIsDraggingImages] = useState(false);
  const [croppingImageId, setCroppingImageId] = useState<string | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [isSavingComposer, setIsSavingComposer] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initializedKeyRef = useRef<string | null>(null);
  const loadedMetaRef = useRef(false);

  const isDevNewsRestricted = Boolean(
    import.meta.env.DEV &&
      devPermissionOverrides.enabled &&
      (devPermissionOverrides.forceRecordsReadOnly ||
        devPermissionOverrides.mapPermissions.isCouncil === false)
  );

  const effectiveCanPublish = useMemo(() => {
    if (isDevNewsRestricted) return false;
    if (typeof canPublish === 'boolean') return canPublish;
    if (typeof fetchedCanPublish === 'boolean') return fetchedCanPublish;
    const perms = portalPermissions.crud.announcements;
    return Boolean(perms?.canPublish ?? perms?.canUpdate);
  }, [canPublish, fetchedCanPublish, isDevNewsRestricted, portalPermissions.crud.announcements]);

  const effectiveMentionOptions = useMemo(() => {
    if (mentionOptions && mentionOptions.length > 0) return mentionOptions;
    return fetchedMentionOptions;
  }, [mentionOptions, fetchedMentionOptions]);

  const effectiveColorOptions = useMemo(() => {
    if (colorOptions && colorOptions.length > 0) return colorOptions;
    if (fetchedColorOptions.length > 0) return fetchedColorOptions;
    return DEFAULT_COLORS;
  }, [colorOptions, fetchedColorOptions]);

  useEffect(() => {
    if (!isOpen) {
      loadedMetaRef.current = false;
      return;
    }
    if ((mentionOptions && mentionOptions.length > 0) || loadedMetaRef.current) {
      return;
    }
    loadedMetaRef.current = true;
    let cancelled = false;
    fetchAnnouncements(baseUrl, { page: 1, perPage: 1 }, authToken)
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res.mention_options) && res.mention_options.length > 0) {
          setFetchedMentionOptions(res.mention_options);
        }
        if (Array.isArray(res.color_options) && res.color_options.length > 0) {
          setFetchedColorOptions(res.color_options);
        }
        if (res.permissions) {
          setFetchedCanPublish(
            Boolean(res.permissions.canPublish ?? res.permissions.canUpdate)
          );
        }
      })
      .catch(() => {
        // Ignore metadata fetch failure; composer remains usable with defaults
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, mentionOptions, baseUrl, authToken]);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }
    const initKey = editingArticle ? `edit:${editingArticle.id}` : 'create';
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;

    setImageProcessingProgress(null);
    setImageUploadNotice(null);
    setIsDraggingImages(false);
    setCroppingImageId(null);
    setComposerError(null);

    if (editingArticle) {
      setFormTitle(editingArticle.title);
      setFormColor(editingArticle.color || '#deb553');
      setFormMentions(editingArticle.mentions || []);
      const desiredMode =
        editingArticle.status === 'scheduled'
          ? 'schedule'
          : editingArticle.status === 'draft'
            ? 'draft'
            : 'now';
      setFormPublishMode(effectiveCanPublish ? desiredMode : 'draft');
      setFormScheduledAt(toLocalDateTimeInputValue(editingArticle.published_at));
      setFormContent(editingArticle.content || '');
      setFormExistingImages(editingArticle.images || []);
      setFormNewImages([]);
    } else {
      setFormTitle('');
      setFormColor('#deb553');
      setFormMentions([]);
      setFormPublishMode(effectiveCanPublish ? 'now' : 'draft');
      setFormScheduledAt(toLocalDateTimeInputValue());
      setFormContent('');
      setFormExistingImages([]);
      setFormNewImages([]);
    }
  }, [isOpen, editingArticle, effectiveCanPublish]);

  const groupedMentions = useMemo(() => {
    const groups = new Map<string, AnnouncementMentionOption[]>();
    effectiveMentionOptions.forEach((opt) => {
      const list = groups.get(opt.group) || [];
      list.push(opt);
      groups.set(opt.group, list);
    });
    return Array.from(groups.entries());
  }, [effectiveMentionOptions]);

  const processSelectedImageFiles = async (files: File[]) => {
    if (files.length === 0) return;

    const remaining = Math.max(0, 10 - (formExistingImages.length + formNewImages.length));
    if (remaining === 0) {
      setComposerError('Maximum of 10 images per announcement reached.');
      return;
    }

    const picked = files.slice(0, remaining);
    const added: PendingAnnouncementImage[] = [];
    const failures: string[] = [];

    setComposerError(null);
    setImageUploadNotice(null);

    for (let i = 0; i < picked.length; i++) {
      const file = picked[i];
      setImageProcessingProgress({
        current: i + 1,
        total: picked.length,
        filename: file.name,
      });

      try {
        const lowerName = (file.name || '').toLowerCase();
        const isAllowedType =
          (file.type && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) ||
          /\.(png|jpe?g|webp|gif)$/i.test(lowerName);
        if (!isAllowedType) {
          failures.push(`${file.name}: unsupported type (use PNG, JPG, WEBP, or GIF)`);
          continue;
        }
        if (file.size <= 0) {
          failures.push(`${file.name}: file is empty`);
          continue;
        }
        if (file.size > MAX_RAW_HERO_BYTES) {
          failures.push(`${file.name}: exceeds ${formatFileSize(MAX_RAW_HERO_BYTES)} limit`);
          continue;
        }

        const dataUrl = await readFileAsDataUrl(file);
        const imgEl = await loadImageElement(dataUrl);
        const width = imgEl.naturalWidth || imgEl.width;
        const height = imgEl.naturalHeight || imgEl.height;
        const isGif = file.type === 'image/gif' || lowerName.endsWith('.gif');

        added.push({
          id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
          filename: file.name,
          data_url: dataUrl,
          original_data_url: dataUrl,
          original_filename: file.name,
          original_width: width,
          original_height: height,
          original_size_bytes: file.size,
          width,
          height,
          size_bytes: file.size,
          is_gif: isGif,
          is_cropped: false,
        });
      } catch (err: unknown) {
        failures.push(
          `${file.name}: ${err instanceof Error ? err.message : 'failed to load image'}`
        );
      }
    }

    setImageProcessingProgress(null);

    if (added.length > 0) {
      setFormNewImages((prev) => [...prev, ...added]);
      setImageUploadNotice(
        `Added ${added.length} image${added.length === 1 ? '' : 's'} ready to upload${
          files.length > remaining ? ` (${files.length - remaining} skipped — 10 image max)` : ''
        }.`
      );
    }
    if (failures.length > 0) {
      setComposerError(failures.join(' • '));
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await processSelectedImageFiles(files);
  };

  const handleSaveComposer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingComposer) return;

    if (!formTitle.trim()) {
      setComposerError('Please enter a headline title.');
      return;
    }
    if (!formContent.trim()) {
      setComposerError('Please write the announcement body.');
      return;
    }
    if (formPublishMode === 'schedule' && !formScheduledAt) {
      setComposerError('Please choose a publish date and time.');
      return;
    }

    setIsSavingComposer(true);
    setComposerError(null);

    try {
      const scheduledIso =
        formPublishMode === 'schedule' && formScheduledAt
          ? new Date(formScheduledAt).toISOString()
          : null;

      if (editingArticle) {
        const res = await updateAnnouncement(
          baseUrl,
          editingArticle.id,
          {
            discord_id: discordId,
            title: formTitle.trim(),
            content: formContent.trim(),
            color: formColor,
            mentions: formMentions,
            publish_mode: formPublishMode,
            published_at: scheduledIso,
            existing_images: formExistingImages.map((img) => img.path),
            new_images: formNewImages.map((img) => ({
              filename: img.filename,
              data_url: img.data_url,
            })),
          },
          authToken
        );
        setSelectedAnnouncementId(res.announcement.id);
        if (res.announcement.is_published) {
          markAnnouncementSeen(res.announcement);
        }
        addNotification({
          title: 'Announcement Updated',
          message: `"${res.announcement.title}" has been saved and synced.`,
          category: 'announcement',
          actionTab: 'news',
          actionAnnouncementId: res.announcement.id,
        });
        await onSaved(res.announcement, true);
        onClose();
      } else {
        const res = await createAnnouncement(
          baseUrl,
          {
            discord_id: discordId,
            title: formTitle.trim(),
            content: formContent.trim(),
            color: formColor,
            mentions: formMentions,
            publish_mode: formPublishMode,
            published_at: scheduledIso,
            new_images: formNewImages.map((img) => ({
              filename: img.filename,
              data_url: img.data_url,
            })),
          },
          authToken
        );
        setSelectedAnnouncementId(res.announcement.id);
        if (res.announcement.is_published) {
          markAnnouncementSeen(res.announcement);
        }
        addNotification({
          title:
            formPublishMode === 'now'
              ? 'Announcement Published'
              : formPublishMode === 'schedule'
                ? 'Announcement Scheduled'
                : 'Draft Saved',
          message:
            formPublishMode === 'now'
              ? `"${res.announcement.title}" was posted to Discord and Task Force News.`
              : `"${res.announcement.title}" was saved.`,
          category: 'announcement',
          actionTab: 'news',
          actionAnnouncementId: res.announcement.id,
        });
        await onSaved(res.announcement, false);
        onClose();
      }
    } catch (err: unknown) {
      setComposerError(
        err instanceof Error ? err.message : 'Failed to save announcement.'
      );
    } finally {
      setIsSavingComposer(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const croppingTarget = formNewImages.find((img) => img.id === croppingImageId);

  return (
    <>
      <FloatingModalWindow
        isOpen={isOpen}
        onClose={() => {
          if (!isSavingComposer) onClose();
        }}
        onSubmit={handleSaveComposer}
        closeDisabled={isSavingComposer}
        focusSignal={focusSignal}
        defaultWidth={1040}
        defaultHeight={840}
        minWidth={600}
        minHeight={460}
        title={editingArticle ? 'Edit Announcement' : 'New Task Force Announcement'}
        subtitle="Council-only dispatch composer — automatically posts & syncs with Discord."
        icon={
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
            <Megaphone className="w-5 h-5" />
          </div>
        }
      >
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-stone-200">
          {composerError && (
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-center gap-2 text-xs text-rose-200">
              <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{composerError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-300">
              Announcement Headline *
            </label>
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              maxLength={255}
              placeholder="e.g. Operation Northern Shield Briefing & Mod Update"
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-600 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          {/* Color & Publication Timing */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5 space-y-1.5">
              <label className="text-xs font-semibold text-stone-300">
                Embed Accent Color
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {effectiveColorOptions.map((opt) => {
                  const selected =
                    formColor.toLowerCase() === opt.value.toLowerCase();
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFormColor(opt.value)}
                      title={opt.label}
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer transition-all ${
                        selected
                          ? 'bg-stone-800 border-amber-400 text-stone-100'
                          : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: opt.value }}
                      />
                      <span>{opt.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-7 space-y-1.5">
              <label className="text-xs font-semibold text-stone-300">
                Publication Timing
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  (effectiveCanPublish
                    ? [
                        { key: 'now', label: 'Publish Now' },
                        { key: 'schedule', label: 'Schedule' },
                        { key: 'draft', label: 'Save as Draft' },
                      ]
                    : [{ key: 'draft', label: 'Save as Draft' }]) as ReadonlyArray<{
                    key: 'now' | 'schedule' | 'draft';
                    label: string;
                  }>
                ).map((mode) => (
                  <button
                    key={mode.key}
                    type="button"
                    onClick={() => setFormPublishMode(mode.key)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                      formPublishMode === mode.key
                        ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                        : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}

                {formPublishMode === 'schedule' && (
                  <input
                    type="datetime-local"
                    value={formScheduledAt}
                    onChange={(e) => setFormScheduledAt(e.target.value)}
                    className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Group Mentions */}
          {groupedMentions.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-semibold text-stone-300">
                Discord Group Mentions
              </label>
              <div className="p-3 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-2.5">
                {groupedMentions.map(([group, opts]) => (
                  <div key={group} className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                      {group}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {opts.map((opt) => {
                        const active = formMentions.includes(opt.value);
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setFormMentions((prev) =>
                                prev.includes(opt.value)
                                  ? prev.filter((id) => id !== opt.value)
                                  : [...prev, opt.value]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                              active
                                ? 'bg-amber-500/20 border-amber-500/50 text-amber-200 font-semibold'
                                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {active && <Check className="w-3 h-3 text-amber-400" />}
                            <span>@{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Markdown Editor + Preview */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-stone-300">
              Announcement Body (Markdown) *
            </label>
            <MarkdownEditor
              value={formContent}
              onChange={setFormContent}
              placeholder="Write your announcement in Markdown..."
              minHeightClass="min-h-[240px]"
            />
          </div>

          {/* Image Attachments */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-stone-300">
                Image Attachments ({formExistingImages.length + formNewImages.length}/10)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                onChange={(e) => void handleImagePick(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={
                  isSavingComposer ||
                  imageProcessingProgress !== null ||
                  formExistingImages.length + formNewImages.length >= 10
                }
                className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {imageProcessingProgress ? (
                  <>
                    <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading Images...</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Add Images</span>
                  </>
                )}
              </button>
            </div>

            {/* Drag-and-drop + Click Dropzone */}
            {formExistingImages.length + formNewImages.length < 10 && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!isDraggingImages) setIsDraggingImages(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingImages(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingImages(false);
                  const droppedFiles = Array.from(e.dataTransfer?.files || []);
                  void processSelectedImageFiles(droppedFiles);
                }}
                onClick={() => {
                  if (!isSavingComposer && !imageProcessingProgress) {
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-2xl border-2 border-dashed px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors cursor-pointer ${
                  isDraggingImages
                    ? 'border-amber-400 bg-amber-500/10 text-amber-200'
                    : 'border-stone-800 hover:border-amber-500/45 bg-stone-950/60 text-stone-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center text-amber-400 shrink-0">
                    <UploadSimple className="w-4 h-4" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-semibold text-stone-200">
                      {isDraggingImages
                        ? 'Drop images here to attach'
                        : 'Drag & drop screenshots here, or click to browse'}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      PNG, JPG, WEBP, or GIF (up to 20 MB each) &bull; Crop &amp; resize supported per image
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Active Image Processing Progress Bar */}
            {imageProcessingProgress && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-amber-200">
                  <span className="flex items-center gap-2 font-medium truncate">
                    <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                    <span className="truncate">
                      Processing image {imageProcessingProgress.current} of{' '}
                      {imageProcessingProgress.total} — {imageProcessingProgress.filename}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-amber-300 shrink-0">
                    {Math.round(
                      (imageProcessingProgress.current /
                        Math.max(1, imageProcessingProgress.total)) *
                        100
                    )}
                    %
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-900 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-200 rounded-full"
                    style={{
                      width: `${Math.round(
                        (imageProcessingProgress.current /
                          Math.max(1, imageProcessingProgress.total)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Ready Notice */}
            {imageUploadNotice && !imageProcessingProgress && (
              <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle className="w-3.5 h-3.5 shrink-0" weight="fill" />
                <span>{imageUploadNotice}</span>
              </div>
            )}

            {(formExistingImages.length > 0 || formNewImages.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {formExistingImages.map((img) => (
                  <div
                    key={img.path}
                    className="relative rounded-xl overflow-hidden border border-stone-800 bg-stone-950 flex flex-col"
                  >
                    <div className="relative h-28 bg-stone-900">
                      <img
                        src={img.url}
                        alt={img.path}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-stone-950/90 border border-stone-700 text-stone-300 text-[10px] font-semibold">
                        SAVED
                      </span>
                      <button
                        type="button"
                        disabled={isSavingComposer}
                        onClick={() =>
                          setFormExistingImages((prev) =>
                            prev.filter((item) => item.path !== img.path)
                          )
                        }
                        className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-stone-950/90 hover:bg-rose-600 text-stone-200 border border-stone-700 cursor-pointer disabled:opacity-50"
                        title="Remove existing image"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {formNewImages.map((img) => (
                  <div
                    key={img.id}
                    className={`relative rounded-xl overflow-hidden border bg-stone-950 flex flex-col ${
                      img.is_cropped ? 'border-emerald-500/45' : 'border-amber-500/40'
                    }`}
                  >
                    <div className="relative h-28 bg-stone-900">
                      <img
                        src={img.data_url}
                        alt={img.filename}
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          img.is_gif
                            ? 'bg-sky-500 text-stone-950'
                            : img.is_cropped
                              ? 'bg-emerald-500 text-stone-950'
                              : 'bg-amber-500 text-stone-950'
                        }`}
                      >
                        {img.is_gif ? 'GIF' : img.is_cropped ? 'CROPPED' : 'NEW'}
                      </span>
                      <button
                        type="button"
                        disabled={isSavingComposer}
                        onClick={() =>
                          setFormNewImages((prev) =>
                            prev.filter((item) => item.id !== img.id)
                          )
                        }
                        className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-stone-950/90 hover:bg-rose-600 text-stone-200 border border-stone-700 cursor-pointer disabled:opacity-50"
                        title="Remove new image"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-stone-950 border-t border-stone-800/80">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-stone-200 truncate">
                          {img.filename}
                        </div>
                        <div className="text-[10px] font-mono text-stone-400">
                          {img.width}&times;{img.height} &bull; {formatFileSize(img.size_bytes)}
                        </div>
                      </div>

                      {!img.is_gif && (
                        <button
                          type="button"
                          disabled={isSavingComposer}
                          onClick={() => setCroppingImageId(img.id)}
                          className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/45 text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                          title="Crop or resize image"
                        >
                          <Crop className="w-3 h-3" />
                          <span>Crop</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Active Upload / Publishing Progress Banner */}
        {isSavingComposer && (
          <div className="px-5 sm:px-6 py-2.5 border-t border-amber-500/30 bg-amber-500/10 space-y-1.5 shrink-0">
            <div className="flex items-center gap-2 text-xs text-amber-200 font-medium">
              <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
              <span>
                {formNewImages.length > 0
                  ? `Uploading ${formNewImages.length} image${
                      formNewImages.length === 1 ? '' : 's'
                    } & saving announcement...`
                  : 'Saving announcement & syncing with Discord...'}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-stone-900 overflow-hidden">
              <div className="h-full w-1/2 bg-gradient-to-r from-amber-500 via-amber-300 to-amber-500 animate-pulse rounded-full" />
            </div>
          </div>
        )}

        <div className="p-4 sm:px-6 border-t border-stone-800 bg-stone-950/80 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSavingComposer}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSavingComposer || imageProcessingProgress !== null}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/15 cursor-pointer disabled:opacity-50"
          >
            {isSavingComposer ? (
              <>
                <ArrowsClockwise className="w-4 h-4 animate-spin" />
                <span>
                  {formNewImages.length > 0 ? 'Uploading & Saving...' : 'Saving...'}
                </span>
              </>
            ) : editingArticle ? (
              <>
                <CheckCircle className="w-4 h-4" weight="bold" />
                <span>Save Changes</span>
              </>
            ) : (
              <>
                <PaperPlaneTilt className="w-4 h-4" weight="bold" />
                <span>
                  {formPublishMode === 'now'
                    ? 'Publish Announcement'
                    : formPublishMode === 'schedule'
                      ? 'Schedule Announcement'
                      : 'Save Draft'}
                </span>
              </>
            )}
          </button>
        </div>
      </FloatingModalWindow>

      {croppingTarget && (
        <AnnouncementImageCropModal
          isOpen
          filename={croppingTarget.original_filename}
          sourceDataUrl={croppingTarget.original_data_url}
          naturalWidth={croppingTarget.original_width}
          naturalHeight={croppingTarget.original_height}
          originalSizeBytes={croppingTarget.original_size_bytes}
          isAlreadyCropped={croppingTarget.is_cropped}
          onClose={() => setCroppingImageId(null)}
          onResetOriginal={() => {
            setFormNewImages((prev) =>
              prev.map((img) =>
                img.id === croppingTarget.id
                  ? {
                      ...img,
                      data_url: img.original_data_url,
                      filename: img.original_filename,
                      width: img.original_width,
                      height: img.original_height,
                      size_bytes: img.original_size_bytes,
                      is_cropped: false,
                    }
                  : img
              )
            );
            setCroppingImageId(null);
          }}
          onApply={(res) => {
            setFormNewImages((prev) =>
              prev.map((img) =>
                img.id === croppingTarget.id
                  ? {
                      ...img,
                      data_url: res.dataUrl,
                      filename: res.filename,
                      width: res.width,
                      height: res.height,
                      size_bytes: res.sizeBytes,
                      is_cropped: true,
                    }
                  : img
              )
            );
            setCroppingImageId(null);
          }}
        />
      )}
    </>
  );
};
