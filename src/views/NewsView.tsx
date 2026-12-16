import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowSquareOut,
  ArrowsClockwise,
  Calendar,
  Check,
  CheckCircle,
  Clock,
  Eye,
  EyeSlash,
  House,
  Image as ImageIcon,
  MagnifyingGlass,
  Megaphone,
  Newspaper,
  PaperPlaneTilt,
  PencilSimple,
  Plus,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { DiscordTimestampText } from '../components/DiscordTimestampBadge';
import { DiscordTimestampPickerModal } from '../components/DiscordTimestampPickerModal';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { PageHeader } from '../components/PageHeader';
import { ShareLinkButton } from '../components/ShareLinkButton';
import {
  DiscordTimestampStyle,
  findDiscordTimestampAtSelection,
} from '../utils/discordTimestamps';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  createAnnouncement,
  deleteAnnouncement,
  fetchAnnouncementDetail,
  fetchAnnouncements,
  publishAnnouncement,
  syncAnnouncementDiscord,
  unpublishAnnouncement,
  updateAnnouncement,
} from '../services/announcementService';
import {
  AnnouncementColorOption,
  AnnouncementImage,
  AnnouncementItem,
  AnnouncementMentionOption,
  AnnouncementNeighbors,
  AnnouncementPermissions,
  AnnouncementsPagination,
} from '../types';

const DEFAULT_COLORS: AnnouncementColorOption[] = [
  { value: '#deb553', label: 'GTFO Branding Gold' },
  { value: '#770000', label: 'Red' },
  { value: '#52DE80', label: 'Green' },
  { value: '#52A9DE', label: 'Blue' },
];

const DEFAULT_PERMISSIONS: AnnouncementPermissions = {
  canView: true,
  canCreate: false,
  canUpdate: false,
  canDelete: false,
  canPublish: false,
  canManage: false,
  canViewDrafts: false,
};

function formatDisplayDate(iso?: string | null, withTime = false): string {
  if (!iso) return 'Unpublished Draft';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  if (withTime) {
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function toLocalDateTimeInputValue(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 3600 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function getStatusBadge(status: AnnouncementItem['status']): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'scheduled':
      return {
        label: 'Scheduled',
        classes: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
      };
    case 'draft':
      return {
        label: 'Draft',
        classes: 'bg-stone-800 border-stone-700 text-stone-300',
      };
    default:
      return {
        label: 'Published',
        classes: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
      };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const NewsView: React.FC = () => {
  const {
    memberProfile,
    userSession,
    settings,
    setActiveTab,
    addNotification,
    markAnnouncementSeen,
    selectedAnnouncementId,
    setSelectedAnnouncementId,
    openNewsComposerRequested,
    setOpenNewsComposerRequested,
    permissions: portalPermissions,
    devPermissionOverrides,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const discordId = userSession?.id || memberProfile.discordId;
  const authToken = userSession?.accessToken;

  // Feed & filter state
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [pagination, setPagination] = useState<AnnouncementsPagination>({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
    from: null,
    to: null,
  });
  const [counts, setCounts] = useState({ published: 0, scheduled: 0, draft: 0 });
  const [permissions, setPermissions] = useState<AnnouncementPermissions>(DEFAULT_PERMISSIONS);
  const [mentionOptions, setMentionOptions] = useState<AnnouncementMentionOption[]>([]);
  const [colorOptions, setColorOptions] = useState<AnnouncementColorOption[]>(DEFAULT_COLORS);

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'scheduled' | 'draft'>('published');

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Article page & image lightbox state
  const [activeArticle, setActiveArticle] = useState<AnnouncementItem | null>(null);
  const [serverNeighbors, setServerNeighbors] =
    useState<AnnouncementNeighbors | null>(null);
  const [isLoadingArticle, setIsLoadingArticle] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [isActionRunning, setIsActionRunning] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Composer / Editor modal state (Council-only)
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<AnnouncementItem | null>(null);
  const [composerTab, setComposerTab] = useState<'write' | 'preview'>('write');
  const [formTitle, setFormTitle] = useState('');
  const [formColor, setFormColor] = useState('#deb553');
  const [formMentions, setFormMentions] = useState<string[]>([]);
  const [formPublishMode, setFormPublishMode] = useState<'now' | 'schedule' | 'draft'>('now');
  const [formScheduledAt, setFormScheduledAt] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formExistingImages, setFormExistingImages] = useState<AnnouncementImage[]>([]);
  const [formNewImages, setFormNewImages] = useState<Array<{ filename: string; data_url: string }>>([]);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [isSavingComposer, setIsSavingComposer] = useState(false);
  const [timestampPickerOpen, setTimestampPickerOpen] = useState(false);
  const [timestampTargetRange, setTimestampTargetRange] = useState<{
    start: number;
    end: number;
    unixSeconds?: number;
    style?: DiscordTimestampStyle;
    isEditingExisting?: boolean;
  } | null>(null);

  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const announcementsRef = useRef<AnnouncementItem[]>([]);
  announcementsRef.current = announcements;

  const neighbors = useMemo<AnnouncementNeighbors>(() => {
    if (serverNeighbors !== null) {
      return serverNeighbors;
    }
    if (selectedAnnouncementId === null) {
      return { newer: null, older: null };
    }
    const idx = announcements.findIndex((a) => a.id === selectedAnnouncementId);
    if (idx < 0) {
      return { newer: null, older: null };
    }
    const toNeighbor = (item: AnnouncementItem | null) =>
      item
        ? {
            id: item.id,
            title: item.title,
            published_at: item.published_at,
            created_at: item.created_at,
            status: item.status,
          }
        : null;
    return {
      newer: toNeighbor(idx > 0 ? announcements[idx - 1] : null),
      older: toNeighbor(
        idx + 1 < announcements.length ? announcements[idx + 1] : null
      ),
    };
  }, [serverNeighbors, announcements, selectedAnnouncementId]);

  const isDevNewsRestricted = Boolean(
    import.meta.env.DEV &&
      devPermissionOverrides.enabled &&
      (devPermissionOverrides.forceRecordsReadOnly ||
        devPermissionOverrides.mapPermissions.isCouncil === false)
  );

  const effectivePermissions = useMemo(
    () => ({
      ...portalPermissions.crud.announcements,
      ...permissions,
    }),
    [permissions, portalPermissions.crud.announcements]
  );

  const canViewDraftNews = useMemo(
    () => !isDevNewsRestricted && Boolean(effectivePermissions.canViewDrafts),
    [effectivePermissions.canViewDrafts, isDevNewsRestricted]
  );

  const canCreateNews = useMemo(
    () => !isDevNewsRestricted && Boolean(effectivePermissions.canCreate),
    [effectivePermissions.canCreate, isDevNewsRestricted]
  );

  const canUpdateNews = useMemo(
    () => !isDevNewsRestricted && Boolean(effectivePermissions.canUpdate),
    [effectivePermissions.canUpdate, isDevNewsRestricted]
  );

  const canDeleteNews = useMemo(
    () => !isDevNewsRestricted && Boolean(effectivePermissions.canDelete),
    [effectivePermissions.canDelete, isDevNewsRestricted]
  );

  const canPublishNews = useMemo(
    () =>
      !isDevNewsRestricted &&
      Boolean(effectivePermissions.canPublish ?? effectivePermissions.canUpdate),
    [effectivePermissions.canPublish, effectivePermissions.canUpdate, isDevNewsRestricted]
  );

  const canOpenComposer = canCreateNews || canUpdateNews;

  // Debounce search query
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset status filter back to published if Draft viewing permissions are lost/toggled off
  useEffect(() => {
    if (!canViewDraftNews && statusFilter !== 'published') {
      setStatusFilter('published');
      setPage(1);
    }
  }, [canViewDraftNews, statusFilter]);

  const loadFeed = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetchAnnouncements(
        baseUrl,
        {
          discordId,
          page,
          perPage: 10,
          search: debouncedSearch || undefined,
          status: statusFilter,
        },
        authToken
      );

      setAnnouncements(Array.isArray(res.announcements) ? res.announcements : []);
      if (res.pagination) setPagination(res.pagination);
      if (res.counts) setCounts(res.counts);
      if (res.permissions) setPermissions(res.permissions);
      if (Array.isArray(res.mention_options)) setMentionOptions(res.mention_options);
      if (Array.isArray(res.color_options) && res.color_options.length > 0) {
        setColorOptions(res.color_options);
      }
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load Task Force News feed.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, discordId, page, debouncedSearch, statusFilter, authToken]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const openArticle = useCallback(
    (articleOrId: AnnouncementItem | number) => {
      if (typeof articleOrId === 'number') {
        setActiveArticle((prev) => (prev && prev.id === articleOrId ? prev : null));
        setSelectedAnnouncementId(articleOrId);
      } else {
        setActiveArticle(articleOrId);
        setSelectedAnnouncementId(articleOrId.id);
      }
      setConfirmDeleteId(null);
      if (typeof document !== 'undefined') {
        document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [setSelectedAnnouncementId]
  );

  // Open specific article requested from listing card, Home widget, Notification Center, or deep link
  useEffect(() => {
    if (!selectedAnnouncementId) {
      setActiveArticle(null);
      setServerNeighbors(null);
      setIsLoadingArticle(false);
      setConfirmDeleteId(null);
      return;
    }

    setServerNeighbors(null);

    const existing = announcementsRef.current.find(
      (a) => a.id === selectedAnnouncementId
    );

    if (existing) {
      setActiveArticle(existing);
      setConfirmDeleteId(null);
    } else {
      setActiveArticle((prev) =>
        prev && prev.id === selectedAnnouncementId ? prev : null
      );
    }

    let isMounted = true;
    if (!existing) {
      setIsLoadingArticle(true);
    }

    fetchAnnouncementDetail(baseUrl, selectedAnnouncementId, discordId, authToken)
      .then((res) => {
        if (!isMounted || !res.announcement) return;
        const fresh = res.announcement;
        setActiveArticle(fresh);
        if (res.neighbors) {
          setServerNeighbors(res.neighbors);
        }
        if (res.permissions) {
          setPermissions(res.permissions);
        }
        setConfirmDeleteId(null);
        if (fresh.is_published) {
          markAnnouncementSeen(fresh);
        }
        setAnnouncements((prev) =>
          prev.some((a) => a.id === fresh.id)
            ? prev.map((a) => (a.id === fresh.id ? fresh : a))
            : prev
        );
      })
      .catch((err: unknown) => {
        if (!isMounted || existing) return;
        addNotification({
          title: 'Announcement Unavailable',
          message:
            err instanceof Error
              ? err.message
              : 'That announcement could not be opened.',
          category: 'announcement',
        });
        setSelectedAnnouncementId(null);
      })
      .finally(() => {
        if (isMounted) setIsLoadingArticle(false);
      });

    return () => {
      isMounted = false;
    };
  }, [
    selectedAnnouncementId,
    baseUrl,
    discordId,
    authToken,
    addNotification,
    markAnnouncementSeen,
    setSelectedAnnouncementId,
  ]);

  const openComposerForNew = useCallback(() => {
    if (!canCreateNews) return;
    setEditingArticle(null);
    setComposerTab('write');
    setFormTitle('');
    setFormColor('#deb553');
    setFormMentions([]);
    setFormPublishMode(canPublishNews ? 'now' : 'draft');
    setFormScheduledAt(toLocalDateTimeInputValue());
    setFormContent('');
    setFormExistingImages([]);
    setFormNewImages([]);
    setComposerError(null);
    setComposerOpen(true);
  }, [canCreateNews, canPublishNews]);

  const openComposerForEdit = useCallback(
    (article: AnnouncementItem) => {
      if (!canUpdateNews) return;
      setEditingArticle(article);
      setComposerTab('write');
      setFormTitle(article.title);
      setFormColor(article.color || '#deb553');
      setFormMentions(article.mentions || []);
      const desiredMode =
        article.status === 'scheduled'
          ? 'schedule'
          : article.status === 'draft'
          ? 'draft'
          : 'now';
      setFormPublishMode(canPublishNews ? desiredMode : 'draft');
      setFormScheduledAt(toLocalDateTimeInputValue(article.published_at));
      setFormContent(article.content || '');
      setFormExistingImages(article.images || []);
      setFormNewImages([]);
      setComposerError(null);
      setComposerOpen(true);
    },
    [canPublishNews, canUpdateNews]
  );

  // Honor "+ Post" jump from Home widget once permissions are known
  useEffect(() => {
    if (!openNewsComposerRequested || isLoading) return;
    if (canCreateNews) {
      openComposerForNew();
    }
    setOpenNewsComposerRequested(false);
  }, [
    openNewsComposerRequested,
    isLoading,
    canCreateNews,
    openComposerForNew,
    setOpenNewsComposerRequested,
  ]);

  // Escape key closes lightbox / timestamp picker / composer safely
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxUrl) {
        setLightboxUrl(null);
      } else if (timestampPickerOpen) {
        setTimestampPickerOpen(false);
      } else if (composerOpen && !isSavingComposer) {
        setComposerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxUrl, timestampPickerOpen, composerOpen, isSavingComposer]);

  const groupedMentions = useMemo(() => {
    const groups = new Map<string, AnnouncementMentionOption[]>();
    mentionOptions.forEach((opt) => {
      const list = groups.get(opt.group) || [];
      list.push(opt);
      groups.set(opt.group, list);
    });
    return Array.from(groups.entries());
  }, [mentionOptions]);

  const insertFormatting = (prefix: string, suffix = '', placeholder = 'text') => {
    const el = contentTextareaRef.current;
    if (!el) {
      setFormContent((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? formContent.length;
    const end = el.selectionEnd ?? formContent.length;
    const selected = formContent.slice(start, end) || placeholder;
    const next =
      formContent.slice(0, start) + prefix + selected + suffix + formContent.slice(end);
    setFormContent(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const openTimestampPicker = () => {
    const el = contentTextareaRef.current;
    const start = el?.selectionStart ?? formContent.length;
    const end = el?.selectionEnd ?? formContent.length;
    const existing = findDiscordTimestampAtSelection(formContent, start, end);

    if (existing) {
      setTimestampTargetRange({
        start: existing.start,
        end: existing.end,
        unixSeconds: existing.parsed.unixSeconds,
        style: existing.parsed.style,
        isEditingExisting: true,
      });
    } else {
      setTimestampTargetRange({
        start,
        end,
        isEditingExisting: false,
      });
    }
    setTimestampPickerOpen(true);
  };

  const handleInsertTimestamp = (tag: string) => {
    const el = contentTextareaRef.current;
    const target = timestampTargetRange;
    if (!target) {
      setFormContent((prev) => (prev ? `${prev} ${tag}` : tag));
      setTimestampPickerOpen(false);
      return;
    }

    const next =
      formContent.slice(0, target.start) + tag + formContent.slice(target.end);
    const nextCaret = target.start + tag.length;
    setFormContent(next);
    setTimestampPickerOpen(false);
    setTimestampTargetRange(null);

    window.requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = Math.max(0, 10 - (formExistingImages.length + formNewImages.length));
    if (remaining === 0) {
      setComposerError('Maximum of 10 images per announcement reached.');
      return;
    }

    try {
      const picked = files.slice(0, remaining);
      const encoded = await Promise.all(
        picked.map(async (file) => ({
          filename: file.name,
          data_url: await readFileAsDataUrl(file),
        }))
      );
      setFormNewImages((prev) => [...prev, ...encoded]);
      setComposerError(null);
    } catch (err: unknown) {
      setComposerError(
        err instanceof Error ? err.message : 'Unable to load selected image.'
      );
    }
  };

  const handleSaveComposer = async (e: React.FormEvent) => {
    e.preventDefault();
    const canSubmit = editingArticle ? canUpdateNews : canCreateNews;
    if (!canSubmit || isSavingComposer) return;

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
            new_images: formNewImages,
          },
          authToken
        );
        setActiveArticle(res.announcement);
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
            new_images: formNewImages,
          },
          authToken
        );
        setActiveArticle(res.announcement);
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
      }

      setComposerOpen(false);
      await loadFeed();
    } catch (err: unknown) {
      setComposerError(
        err instanceof Error ? err.message : 'Failed to save announcement.'
      );
    } finally {
      setIsSavingComposer(false);
    }
  };

  const handleArticleAction = async (
    action: 'publish' | 'unpublish' | 'sync' | 'delete',
    article: AnnouncementItem
  ) => {
    const isPermitted =
      action === 'delete' ? canDeleteNews : canPublishNews;
    if (!isPermitted || isActionRunning) return;
    setIsActionRunning(true);
    try {
      if (action === 'publish') {
        const res = await publishAnnouncement(baseUrl, article.id, discordId, authToken);
        setActiveArticle(res.announcement);
        if (res.announcement.is_published) {
          markAnnouncementSeen(res.announcement);
        }
        addNotification({
          title: 'Announcement Published',
          message: res.posted_to_discord
            ? `"${res.announcement.title}" posted to Discord.`
            : `"${res.announcement.title}" published.`,
          category: 'announcement',
          actionTab: 'news',
          actionAnnouncementId: res.announcement.id,
        });
      } else if (action === 'unpublish') {
        const res = await unpublishAnnouncement(baseUrl, article.id, discordId, authToken);
        setActiveArticle(res.announcement);
        addNotification({
          title: 'Announcement Unpublished',
          message: `"${res.announcement.title}" was removed from Discord and moved to Drafts.`,
          category: 'announcement',
        });
      } else if (action === 'sync') {
        const res = await syncAnnouncementDiscord(baseUrl, article.id, discordId, authToken);
        setActiveArticle(res.announcement);
        addNotification({
          title: res.synced ? 'Discord Synced' : 'Sync Incomplete',
          message: res.synced
            ? `"${res.announcement.title}" embed was synced with Discord.`
            : 'Discord did not confirm the sync. Check bot logs.',
          category: 'announcement',
        });
      } else if (action === 'delete') {
        await deleteAnnouncement(baseUrl, article.id, discordId, authToken);
        setActiveArticle(null);
        setSelectedAnnouncementId(null);
        setConfirmDeleteId(null);
        addNotification({
          title: 'Announcement Deleted',
          message: `"${article.title}" was deleted from Task Force News and Discord.`,
          category: 'announcement',
        });
      }
      await loadFeed();
    } catch (err: unknown) {
      addNotification({
        title: 'Action Failed',
        message: err instanceof Error ? err.message : 'Unable to complete action.',
        category: 'announcement',
      });
    } finally {
      setIsActionRunning(false);
    }
  };

  const showLeadHero =
    page === 1 &&
    !debouncedSearch &&
    (statusFilter === 'published' || statusFilter === 'all') &&
    announcements.length > 0;

  const leadArticle = showLeadHero ? announcements[0] : null;
  const gridArticles = showLeadHero ? announcements.slice(1) : announcements;

  const closeReader = () => {
    setActiveArticle(null);
    setSelectedAnnouncementId(null);
    setServerNeighbors(null);
    setConfirmDeleteId(null);
    if (typeof document !== 'undefined') {
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      {/* Shared Header Banner */}
      <PageHeader
        ariaLabel="Task Force News breadcrumb"
        breadcrumbs={[
          {
            label: 'GTFO',
            icon: <House className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('home'),
          },
          ...(selectedAnnouncementId !== null
            ? [
                {
                  label: 'Task Force News',
                  onClick: closeReader,
                  title: 'Back to Task Force News',
                },
                {
                  label: activeArticle?.title || `Dispatch #${selectedAnnouncementId}`,
                  icon: <Megaphone className="w-3.5 h-3.5" />,
                },
              ]
            : [
                {
                  label: 'Task Force News',
                  icon: <Newspaper className="w-3.5 h-3.5" />,
                },
              ]),
        ]}
        title={
          selectedAnnouncementId !== null ? (
            <button
              type="button"
              onClick={closeReader}
              className="font-display font-bold text-stone-100 hover:text-amber-300 transition-colors text-left cursor-pointer"
              title="Back to Task Force News"
            >
              Task Force News
            </button>
          ) : (
            'Task Force News'
          )
        }
        subtitle="Official GTFO announcements, Council directives, and operational updates."
        actions={
          <>
            {selectedAnnouncementId !== null ? (
              <>
                {activeArticle && (
                  <ShareLinkButton
                    target={{ type: 'news', announcementId: activeArticle.id }}
                    label="Share"
                    title="Copy link to this announcement"
                    className="h-10"
                  />
                )}
                {activeArticle?.discord_jump_url && (
                  <a
                    href={activeArticle.discord_jump_url}
                    target="_blank"
                    rel="noreferrer"
                    className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-500/40 text-xs font-medium text-sky-300 inline-flex items-center gap-1.5 transition-colors"
                    title="Open in Discord"
                  >
                    <span>Discord</span>
                    <ArrowSquareOut className="w-3.5 h-3.5" />
                  </a>
                )}
              </>
            ) : (
              <>
                <ShareLinkButton target={{ type: 'news' }} label="Share" className="h-10" />

                <button
                  type="button"
                  onClick={() => void loadFeed()}
                  disabled={isLoading}
                  className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <ArrowsClockwise
                    className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </>
            )}

            {canCreateNews && (
              <button
                type="button"
                onClick={openComposerForNew}
                className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center gap-1.5 transition-colors shadow-lg shadow-amber-500/15 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" weight="bold" />
                <span>New Announcement</span>
              </button>
            )}
          </>
        }
      />

      {selectedAnnouncementId !== null ? (
        /* ==================== FULL-PAGE ARTICLE READER ==================== */
        <div className="space-y-6 animate-fadeIn">
          {/* Navigation Toolbar Bar */}
          <div className="p-3.5 rounded-2xl bg-stone-900/85 border border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap min-w-0">
              <button
                type="button"
                onClick={closeReader}
                className="px-3.5 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4 text-amber-400" weight="bold" />
                <span>Back to Task Force News</span>
              </button>

              <div className="hidden md:flex items-center gap-2 text-xs text-stone-500 font-mono min-w-0">
                <button
                  type="button"
                  onClick={closeReader}
                  className="hover:text-amber-300 transition-colors cursor-pointer shrink-0"
                >
                  Task Force News
                </button>
                <span>/</span>
                <span className="text-stone-300 truncate max-w-[380px]">
                  {activeArticle?.title || `Dispatch #${selectedAnnouncementId}`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={!neighbors.newer}
                onClick={() => neighbors.newer && openArticle(neighbors.newer.id)}
                title={neighbors.newer ? `Newer: ${neighbors.newer.title}` : 'No newer dispatch'}
                className="px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-xs font-medium text-stone-200 hover:text-amber-300 disabled:opacity-35 disabled:hover:bg-stone-950 disabled:hover:border-stone-800 disabled:hover:text-stone-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-default"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Newer</span>
              </button>

              <button
                type="button"
                disabled={!neighbors.older}
                onClick={() => neighbors.older && openArticle(neighbors.older.id)}
                title={neighbors.older ? `Older: ${neighbors.older.title}` : 'No older dispatch'}
                className="px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-xs font-medium text-stone-200 hover:text-amber-300 disabled:opacity-35 disabled:hover:bg-stone-950 disabled:hover:border-stone-800 disabled:hover:text-stone-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-default"
              >
                <span>Older</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Full-Width Two-Column Editorial Layout */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 2xl:col-span-9 space-y-6 min-w-0">
              {/* Inline Article Loading State */}
              {isLoadingArticle && !activeArticle ? (
                <div className="p-16 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-xl flex flex-col items-center justify-center gap-3 text-xs text-stone-400">
                  <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
                  <span>Loading dispatch...</span>
                </div>
              ) : activeArticle ? (
                <>
                  <article className="rounded-2xl bg-stone-900/90 border border-stone-800 shadow-xl overflow-hidden text-stone-200">
                    <div
                      className="h-1.5 w-full"
                      style={{ backgroundColor: activeArticle.color || '#deb553' }}
                    />

                    {/* Article Header */}
                    <header className="p-6 sm:p-8 border-b border-stone-800/80 space-y-4">
                      <div className="flex items-start gap-4">
                        {activeArticle.thumbnail_url ? (
                          <img
                            src={activeArticle.thumbnail_url}
                            alt={activeArticle.title}
                            className="w-12 h-12 rounded-xl object-contain bg-stone-950 border border-stone-800 p-1 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                            <Megaphone className="w-6 h-6 text-amber-400" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                              COUNCIL DISPATCH
                            </span>
                            {activeArticle.status !== 'published' && (
                              <span
                                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase ${
                                  getStatusBadge(activeArticle.status).classes
                                }`}
                              >
                                {getStatusBadge(activeArticle.status).label}
                              </span>
                            )}
                            <span className="text-stone-400 font-mono inline-flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-stone-500" />
                              <span>
                                {formatDisplayDate(
                                  activeArticle.published_at || activeArticle.created_at,
                                  true
                                )}
                              </span>
                            </span>
                            <span className="text-stone-600">•</span>
                            <span className="text-stone-400 inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-stone-500" />
                              <span>{activeArticle.reading_time_minutes} min read</span>
                            </span>
                          </div>

                          <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-100 leading-tight">
                            {activeArticle.title}
                          </h1>
                        </div>
                      </div>

                      {activeArticle.mention_labels.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                            Audience:
                          </span>
                          {activeArticle.mention_labels.map((m) => (
                            <span
                              key={m.id}
                              className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-semibold"
                            >
                              @{m.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </header>

                    {/* Article Body & Attached Imagery */}
                    <div className="p-6 sm:p-8 space-y-8">
                      <MarkdownViewer
                        content={activeArticle.content_display || activeArticle.content}
                      />

                      {activeArticle.images.length > 0 && (
                        <div className="pt-6 border-t border-stone-800/80 space-y-3">
                          <div className="text-xs font-bold uppercase tracking-wider text-stone-400 flex items-center gap-2">
                            <ImageIcon className="w-4 h-4 text-amber-400" />
                            <span>
                              Attached Imagery ({activeArticle.images.length})
                            </span>
                          </div>
                          <div
                            className={`grid gap-4 ${
                              activeArticle.images.length === 1
                                ? 'grid-cols-1'
                                : 'grid-cols-1 sm:grid-cols-2'
                            }`}
                          >
                            {activeArticle.images.map((img, idx) => (
                              <button
                                key={img.path || idx}
                                type="button"
                                onClick={() => setLightboxUrl(img.url)}
                                className="relative rounded-2xl overflow-hidden bg-stone-950 border border-stone-800 hover:border-amber-500/50 transition-all group cursor-zoom-in"
                              >
                                <img
                                  src={img.url}
                                  alt={`${activeArticle.title} attachment ${idx + 1}`}
                                  className="w-full max-h-[480px] object-contain bg-stone-950"
                                  loading="lazy"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Council Management Footer */}
                    {(canUpdateNews || canPublishNews || canDeleteNews) && (
                      <div className="p-4 sm:px-8 border-t border-stone-800/80 bg-stone-950/60 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {canUpdateNews && (
                            <button
                              type="button"
                              disabled={isActionRunning}
                              onClick={() => openComposerForEdit(activeArticle)}
                              className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <PencilSimple className="w-3.5 h-3.5 text-amber-400" />
                              <span>Edit</span>
                            </button>
                          )}

                          {canPublishNews && !activeArticle.is_published && (
                            <button
                              type="button"
                              disabled={isActionRunning}
                              onClick={() => void handleArticleAction('publish', activeArticle)}
                              className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Publish Now</span>
                            </button>
                          )}

                          {canPublishNews && activeArticle.is_published && (
                            <>
                              <button
                                type="button"
                                disabled={isActionRunning}
                                onClick={() => void handleArticleAction('sync', activeArticle)}
                                className="px-3.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-semibold text-sky-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <ArrowsClockwise
                                  className={`w-3.5 h-3.5 ${isActionRunning ? 'animate-spin' : ''}`}
                                />
                                <span>Sync Discord</span>
                              </button>

                              <button
                                type="button"
                                disabled={isActionRunning}
                                onClick={() =>
                                  void handleArticleAction('unpublish', activeArticle)
                                }
                                className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <EyeSlash className="w-3.5 h-3.5" />
                                <span>Unpublish</span>
                              </button>
                            </>
                          )}
                        </div>

                        {canDeleteNews && (
                          <div>
                            {confirmDeleteId === activeArticle.id ? (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-rose-300 font-semibold">
                                  Delete permanently?
                                </span>
                                <button
                                  type="button"
                                  disabled={isActionRunning}
                                  onClick={() => void handleArticleAction('delete', activeArticle)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  disabled={isActionRunning}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isActionRunning}
                                onClick={() => setConfirmDeleteId(activeArticle.id)}
                                className="px-3.5 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-xs font-semibold text-rose-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <Trash className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </article>

                  {/* Bottom Previous / Next Dispatch Navigation */}
                  <nav
                    aria-label="Adjacent Dispatches"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                  >
                    {neighbors.newer ? (
                      <button
                        type="button"
                        onClick={() => openArticle(neighbors.newer!.id)}
                        className="p-4 rounded-2xl bg-stone-900/90 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/45 text-left transition-all group cursor-pointer flex items-center gap-3.5 shadow-xl"
                      >
                        <div className="w-9 h-9 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center text-stone-400 group-hover:text-amber-400 group-hover:-translate-x-0.5 transition-all shrink-0">
                          <ArrowLeft className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400/90">
                            Newer Dispatch
                          </div>
                          <div className="font-display font-bold text-sm text-stone-100 group-hover:text-amber-300 truncate transition-colors">
                            {neighbors.newer.title}
                          </div>
                          <div className="text-[11px] font-mono text-stone-500">
                            {formatDisplayDate(
                              neighbors.newer.published_at || neighbors.newer.created_at
                            )}
                          </div>
                        </div>
                      </button>
                    ) : (
                      <div className="p-4 rounded-2xl bg-stone-900/40 border border-stone-800/70 flex items-center gap-3 text-xs text-stone-500">
                        <ArrowLeft className="w-4 h-4 text-stone-600 shrink-0" />
                        <div>
                          <div className="font-semibold text-stone-400">Latest Dispatch</div>
                          <div className="text-[11px] text-stone-500">You&apos;re up to date.</div>
                        </div>
                      </div>
                    )}

                    {neighbors.older ? (
                      <button
                        type="button"
                        onClick={() => openArticle(neighbors.older!.id)}
                        className="p-4 rounded-2xl bg-stone-900/90 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/45 text-right transition-all group cursor-pointer flex items-center justify-end gap-3.5 shadow-xl"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400/90">
                            Older Dispatch
                          </div>
                          <div className="font-display font-bold text-sm text-stone-100 group-hover:text-amber-300 truncate transition-colors">
                            {neighbors.older.title}
                          </div>
                          <div className="text-[11px] font-mono text-stone-500">
                            {formatDisplayDate(
                              neighbors.older.published_at || neighbors.older.created_at
                            )}
                          </div>
                        </div>
                        <div className="w-9 h-9 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center text-stone-400 group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all shrink-0">
                          <ArrowRight className="w-4 h-4" />
                        </div>
                      </button>
                    ) : (
                      <div className="p-4 rounded-2xl bg-stone-900/40 border border-stone-800/70 flex items-center justify-end gap-3 text-right text-xs text-stone-500">
                        <div>
                          <div className="font-semibold text-stone-400">Oldest Dispatch</div>
                          <div className="text-[11px] text-stone-500">Beginning of archive.</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-stone-600 shrink-0" />
                      </div>
                    )}
                  </nav>
                </>
              ) : null}
            </div>

            {/* Right Sidebar: Recent Dispatches */}
            <aside className="xl:col-span-4 2xl:col-span-3 space-y-4">
              <div className="rounded-2xl bg-stone-900/90 border border-stone-800 shadow-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-stone-800/80 flex items-center justify-between gap-2">
                  <div className="font-display font-bold text-sm text-stone-100 flex items-center gap-2">
                    <Newspaper className="w-4 h-4 text-amber-400" />
                    <span>Recent Dispatches</span>
                  </div>
                  <button
                    type="button"
                    onClick={closeReader}
                    className="text-xs text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                  >
                    All News
                  </button>
                </div>

                {isLoading && announcements.length === 0 ? (
                  <div className="px-5 py-8 flex items-center justify-center gap-2 text-xs text-stone-400">
                    <ArrowsClockwise className="w-4 h-4 text-amber-400 animate-spin" />
                    <span>Loading dispatches...</span>
                  </div>
                ) : announcements.length === 0 ? (
                  <div className="px-5 py-6 text-xs text-stone-500 text-center">
                    No recent dispatches available.
                  </div>
                ) : (
                  <div className="divide-y divide-stone-800/70">
                    {announcements.map((item) => {
                      const isCurrent = item.id === selectedAnnouncementId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => openArticle(item)}
                          className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer flex items-start gap-3 group border-l-2 ${
                            isCurrent
                              ? 'bg-amber-500/10 border-l-amber-400'
                              : 'hover:bg-stone-800/50 border-l-transparent'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-stone-500">
                              <span>
                                {formatDisplayDate(item.published_at || item.created_at)}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                {isCurrent && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase tracking-wider">
                                    Reading
                                  </span>
                                )}
                                <span>{item.reading_time_minutes} min</span>
                              </div>
                            </div>
                            <div
                              className={`font-display text-sm leading-snug line-clamp-2 transition-colors ${
                                isCurrent
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-stone-200 font-medium group-hover:text-amber-300'
                              }`}
                            >
                              {item.title}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      ) : (
        /* ==================== TASK FORCE NEWS LISTING ==================== */
        <>
      {/* Filter & Search Toolbar */}
      <div className="p-3.5 rounded-2xl bg-stone-900/85 border border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search headlines & dispatches..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Council-only Status Tabs */}
        {canViewDraftNews && (
          <div className="flex flex-wrap items-center gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800 text-xs font-medium self-start lg:self-auto">
            {(
              [
                {
                  key: 'all',
                  label: `All (${counts.published + counts.scheduled + counts.draft})`,
                },
                { key: 'published', label: `Published (${counts.published})` },
                { key: 'scheduled', label: `Scheduled (${counts.scheduled})` },
                { key: 'draft', label: `Drafts (${counts.draft})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-amber-500 text-stone-950 font-bold shadow'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Loading / Error / Empty States */}
      {isLoading ? (
        <div className="p-12 rounded-2xl bg-stone-900/75 border border-stone-800 flex flex-col items-center justify-center gap-3 text-xs text-stone-400">
          <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
          <span>Loading Task Force dispatches...</span>
        </div>
      ) : loadError ? (
        <div className="p-6 rounded-2xl bg-rose-950/30 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs text-rose-200">
            <WarningCircle className="w-5 h-5 text-rose-400 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadFeed()}
            className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-bold text-rose-200 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      ) : announcements.length === 0 ? (
        <div className="p-12 rounded-2xl bg-stone-900/70 border border-stone-800 text-center space-y-3">
          <Newspaper className="w-10 h-10 text-stone-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="font-display font-bold text-base text-stone-200">
              No Dispatches Found
            </h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              {debouncedSearch
                ? 'No announcements matched your search.'
                : 'No announcements are available in this view yet.'}
            </p>
          </div>
          {debouncedSearch && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setPage(1);
              }}
              className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Featured Lead Dispatch */}
          {leadArticle && (
            <article
              onClick={() => openArticle(leadArticle)}
              className="rounded-3xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 transition-all overflow-hidden shadow-2xl cursor-pointer group"
            >
              <div
                className="h-1.5 w-full"
                style={{ backgroundColor: leadArticle.color || '#deb553' }}
              />
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {leadArticle.cover_image_url && (
                  <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[280px] bg-stone-950 overflow-hidden border-b lg:border-b-0 lg:border-r border-stone-800/80">
                    <img
                      src={leadArticle.cover_image_url}
                      alt={leadArticle.title}
                      className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/75 via-transparent to-transparent" />
                  </div>
                )}

                <div
                  className={`${
                    leadArticle.cover_image_url ? 'lg:col-span-7' : 'lg:col-span-12'
                  } p-6 sm:p-8 flex flex-col justify-between gap-5`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                        Featured Dispatch
                      </span>
                      {leadArticle.status !== 'published' && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase ${
                            getStatusBadge(leadArticle.status).classes
                          }`}
                        >
                          {getStatusBadge(leadArticle.status).label}
                        </span>
                      )}
                      <span className="text-stone-400 font-mono text-[11px] flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-stone-500" />
                        <span>
                          {formatDisplayDate(
                            leadArticle.published_at || leadArticle.created_at
                          )}
                        </span>
                      </span>
                    </div>

                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-100 group-hover:text-amber-300 transition-colors leading-tight">
                      {leadArticle.title}
                    </h2>

                    <p className="text-sm text-stone-300 leading-relaxed line-clamp-3">
                      <DiscordTimestampText text={leadArticle.excerpt} variant="inline" />
                    </p>

                    {leadArticle.mention_labels.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {leadArticle.mention_labels.map((m) => (
                          <span
                            key={m.id}
                            className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-semibold"
                          >
                            @{m.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-stone-800/80 text-xs">
                    <div className="flex items-center gap-4 text-stone-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-stone-500" />
                        <span>{leadArticle.reading_time_minutes} min read</span>
                      </span>
                      {leadArticle.images.length > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-stone-500" />
                          <span>
                            {leadArticle.images.length}{' '}
                            {leadArticle.images.length === 1 ? 'image' : 'images'}
                          </span>
                        </span>
                      )}
                    </div>

                    <span className="text-amber-400 font-display font-bold inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
                      <span>Read Full Dispatch</span>
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              </div>
            </article>
          )}

          {/* Editorial Card Grid */}
          {gridArticles.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {gridArticles.map((article) => {
                const badge = getStatusBadge(article.status);
                return (
                  <article
                    key={article.id}
                    onClick={() => openArticle(article)}
                    className="rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/45 transition-all overflow-hidden shadow-xl cursor-pointer group flex flex-col justify-between"
                  >
                    <div>
                      <div
                        className="h-1 w-full"
                        style={{ backgroundColor: article.color || '#deb553' }}
                      />
                      {article.cover_image_url && (
                        <div className="relative h-40 w-full bg-stone-950 overflow-hidden border-b border-stone-800/80">
                          <img
                            src={article.cover_image_url}
                            alt={article.title}
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-stone-950/75 via-transparent to-transparent" />
                        </div>
                      )}

                      <div className="p-5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {article.status !== 'published' && (
                              <span
                                className={`px-2 py-0.5 rounded border font-bold uppercase ${badge.classes}`}
                              >
                                {badge.label}
                              </span>
                            )}
                          </div>
                          <span className="text-stone-400 font-mono shrink-0">
                            {formatDisplayDate(article.published_at || article.created_at)}
                          </span>
                        </div>

                        <h3 className="font-display font-bold text-lg text-stone-100 group-hover:text-amber-300 transition-colors leading-snug line-clamp-2">
                          {article.title}
                        </h3>

                        <p className="text-xs text-stone-400 leading-relaxed line-clamp-3">
                          <DiscordTimestampText text={article.excerpt} variant="inline" />
                        </p>
                      </div>
                    </div>

                    <div className="px-5 py-3.5 border-t border-stone-800/80 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3 text-stone-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-stone-500" />
                          <span>{article.reading_time_minutes} min</span>
                        </span>
                        {article.images.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon className="w-3.5 h-3.5 text-stone-500" />
                            <span>{article.images.length}</span>
                          </span>
                        )}
                      </div>

                      <span className="text-amber-400 font-semibold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                        <span>Read More</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination Bar */}
          {pagination.total > 0 && (
            <div className="p-3.5 rounded-2xl bg-stone-900/80 border border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-stone-400 tabular-nums">
                Showing{' '}
                <strong className="text-stone-200">
                  {pagination.from ?? 0}–{pagination.to ?? 0}
                </strong>{' '}
                of <strong className="text-stone-200">{pagination.total}</strong>{' '}
                {pagination.total === 1 ? 'dispatch' : 'dispatches'}
              </div>

              {pagination.last_page > 1 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={pagination.current_page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-default"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>

                  {Array.from({ length: pagination.last_page }, (_, idx) => idx + 1)
                    .filter(
                      (p) =>
                        p === 1 ||
                        p === pagination.last_page ||
                        Math.abs(p - pagination.current_page) <= 1
                    )
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1];
                      const showEllipsis = prev && p - prev > 1;
                      return (
                        <React.Fragment key={p}>
                          {showEllipsis && (
                            <span className="px-1.5 text-stone-500">…</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPage(p)}
                            className={`min-w-8 h-8 px-2 rounded-lg font-mono font-bold transition-colors cursor-pointer ${
                              p === pagination.current_page
                                ? 'bg-amber-500 text-stone-950'
                                : 'bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300'
                            }`}
                          >
                            {p}
                          </button>
                        </React.Fragment>
                      );
                    })}

                  <button
                    type="button"
                    disabled={pagination.current_page >= pagination.last_page}
                    onClick={() =>
                      setPage((p) => Math.min(pagination.last_page, p + 1))
                    }
                    className="px-3 py-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-default"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Image Zoom Lightbox */}
      {lightboxUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1500] bg-black/90 backdrop-blur-md flex items-center justify-center p-6 cursor-zoom-out"
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute top-5 right-5 p-2 rounded-full bg-stone-900/90 border border-stone-700 text-stone-200 hover:text-amber-300 cursor-pointer"
              aria-label="Close image preview"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxUrl}
              alt="Full size attachment"
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl cursor-default"
            />
          </div>,
          document.body
        )}

      {/* Council-only Announcement Composer / Editor Modal */}
      {canOpenComposer &&
        composerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => {
              if (!isSavingComposer) setComposerOpen(false);
            }}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1450] flex items-center justify-center p-4 bg-stone-950/85 backdrop-blur-md animate-fadeIn"
          >
            <form
              onSubmit={handleSaveComposer}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl bg-stone-900 border border-stone-700 shadow-2xl overflow-hidden text-stone-200"
            >
              <div className="p-5 border-b border-stone-800 bg-stone-950/75 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                    <Megaphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-lg text-stone-100">
                      {editingArticle ? 'Edit Announcement' : 'New Task Force Announcement'}
                    </h3>
                    <p className="text-xs text-stone-400">
                      Council-only dispatch composer — automatically posts &amp; syncs with Discord.
                    </p>
                  </div>
                </div>

                {!isSavingComposer && (
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="p-1.5 rounded-xl text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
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
                      {colorOptions.map((opt) => {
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
                        (canPublishNews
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-stone-300">
                      Announcement Body (Markdown) *
                    </label>
                    <div className="flex items-center gap-1 bg-stone-950 p-0.5 rounded-xl border border-stone-800 text-xs">
                      <button
                        type="button"
                        onClick={() => setComposerTab('write')}
                        className={`px-3 py-1 rounded-lg cursor-pointer ${
                          composerTab === 'write'
                            ? 'bg-amber-500 text-stone-950 font-bold'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        Write
                      </button>
                      <button
                        type="button"
                        onClick={() => setComposerTab('preview')}
                        className={`px-3 py-1 rounded-lg cursor-pointer ${
                          composerTab === 'preview'
                            ? 'bg-amber-500 text-stone-950 font-bold'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        Preview
                      </button>
                    </div>
                  </div>

                  {composerTab === 'write' ? (
                    <div className="rounded-2xl border border-stone-800 bg-stone-950 overflow-hidden">
                      <div className="px-3 py-2 border-b border-stone-800 bg-stone-900/70 flex flex-wrap items-center gap-1">
                        {[
                          { label: 'H1', action: () => insertFormatting('# ', '', 'Heading') },
                          { label: 'H2', action: () => insertFormatting('## ', '', 'Section') },
                          { label: 'H3', action: () => insertFormatting('### ', '', 'Subheading') },
                          { label: 'Bold', action: () => insertFormatting('**', '**', 'bold') },
                          { label: 'Italic', action: () => insertFormatting('*', '*', 'italic') },
                          { label: 'Strike', action: () => insertFormatting('~~', '~~', 'strike') },
                          { label: 'Underline', action: () => insertFormatting('__', '__', 'underline') },
                          {
                            label: 'Link',
                            action: () =>
                              insertFormatting('[', '](https://example.com)', 'link label'),
                          },
                          { label: 'Quote', action: () => insertFormatting('> ', '', 'Quote') },
                          { label: 'Code', action: () => insertFormatting('`', '`', 'code') },
                          { label: 'Bullets', action: () => insertFormatting('- ', '', 'List item') },
                          { label: 'Numbers', action: () => insertFormatting('1. ', '', 'List item') },
                        ].map((btn) => (
                          <button
                            key={btn.label}
                            type="button"
                            onClick={btn.action}
                            className="px-2 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[11px] font-mono text-stone-300 hover:text-amber-300 cursor-pointer"
                          >
                            {btn.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={openTimestampPicker}
                          title="Insert or edit a Discord localized timestamp (<t:UNIX:STYLE>)"
                          className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer ml-0.5"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Timestamp</span>
                        </button>
                      </div>

                      <textarea
                        ref={contentTextareaRef}
                        value={formContent}
                        onChange={(e) => setFormContent(e.target.value)}
                        rows={10}
                        placeholder="Write your announcement in Markdown..."
                        className="w-full p-4 bg-stone-950 text-sm text-stone-100 placeholder:text-stone-600 focus:outline-none font-mono leading-relaxed resize-y"
                      />
                    </div>
                  ) : (
                    <div className="p-5 rounded-2xl border border-stone-800 bg-stone-950 min-h-[240px]">
                      {formContent.trim() ? (
                        <MarkdownViewer content={formContent} />
                      ) : (
                        <p className="text-xs text-stone-500 italic">
                          Nothing written yet to preview.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Image Attachments */}
                <div className="space-y-2.5">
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
                      disabled={formExistingImages.length + formNewImages.length >= 10}
                      className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Add Images</span>
                    </button>
                  </div>

                  {(formExistingImages.length > 0 || formNewImages.length > 0) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {formExistingImages.map((img) => (
                        <div
                          key={img.path}
                          className="relative rounded-xl overflow-hidden border border-stone-800 bg-stone-950 group"
                        >
                          <img
                            src={img.url}
                            alt={img.path}
                            className="w-full h-24 object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setFormExistingImages((prev) =>
                                prev.filter((item) => item.path !== img.path)
                              )
                            }
                            className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-stone-950/90 hover:bg-rose-600 text-stone-200 border border-stone-700 cursor-pointer"
                            title="Remove existing image"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      {formNewImages.map((img, idx) => (
                        <div
                          key={`${img.filename}-${idx}`}
                          className="relative rounded-xl overflow-hidden border border-amber-500/40 bg-stone-950 group"
                        >
                          <img
                            src={img.data_url}
                            alt={img.filename}
                            className="w-full h-24 object-cover"
                          />
                          <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-amber-500 text-stone-950 text-[10px] font-bold">
                            NEW
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFormNewImages((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-stone-950/90 hover:bg-rose-600 text-stone-200 border border-stone-700 cursor-pointer"
                            title="Remove new image"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 sm:px-6 border-t border-stone-800 bg-stone-950/80 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={isSavingComposer}
                  onClick={() => setComposerOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingComposer}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/15 cursor-pointer disabled:opacity-50"
                >
                  {isSavingComposer ? (
                    <>
                      <ArrowsClockwise className="w-4 h-4 animate-spin" />
                      <span>Saving...</span>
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
            </form>
          </div>,
          document.body
        )}

      <DiscordTimestampPickerModal
        isOpen={timestampPickerOpen}
        onClose={() => {
          setTimestampPickerOpen(false);
          setTimestampTargetRange(null);
        }}
        onInsert={handleInsertTimestamp}
        initialUnixSeconds={timestampTargetRange?.unixSeconds}
        initialStyle={timestampTargetRange?.style}
        isEditingExisting={Boolean(timestampTargetRange?.isEditingExisting)}
      />
    </div>
  );
};
