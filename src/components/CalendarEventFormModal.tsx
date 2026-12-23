import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  CalendarBlank,
  CalendarPlus,
  CheckCircle,
  Crop,
  Crown,
  DiscordLogo,
  Image as ImageIcon,
  Info,
  MagnifyingGlass,
  MapPin,
  Megaphone,
  Prohibit,
  Repeat,
  ShieldCheck,
  Sparkle,
  Star,
  UploadSimple,
  Users,
  WarningCircle,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { FloatingModalWindow } from './FloatingModalWindow';
import { MarkdownEditor } from './MarkdownEditor';
import { useApp } from '../context/AppContext';
import {
  fetchCalendarDiscordOptions,
  createCalendarEvent,
  updateCalendarEvent,
} from '../services/calendarService';
import {
  CalendarDiscordOptionsResponse,
  CalendarEventCategory,
  CalendarEventHeroImageMode,
  CalendarEventItem,
  CalendarEventWritePayload,
  EVENT_XP_REWARD_OPTIONS,
  RecurrenceFrequency,
} from '../types';
import {
  DEFAULT_HERO_CROP_TRANSFORM,
  DISCORD_EVENT_COVER_ASPECT_RATIO,
  DISCORD_EVENT_MIN_HEIGHT_PX,
  DISCORD_EVENT_MIN_WIDTH_PX,
  extractDroppedImageFile,
  formatFileSize,
  HERO_FILE_ACCEPT,
  HeroCropTransform,
  LoadedHeroSourceImage,
  loadHeroSourceFromFile,
  loadRemoteHeroSource,
  PreparedHeroImage,
  renderCroppedOptimizedHeroImage,
} from '../utils/heroImageProcessing';
import { DateTimePicker } from './DateTimePicker';
import { HeroImageCropper } from './HeroImageCropper';

interface CalendarEventFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  editingEvent?: CalendarEventItem | null;
  initialDate?: string | null;
  initialCategory?: CalendarEventCategory | null;
  portalBaseUrl: string;
  accessToken?: string;
  focusSignal?: number;
  onClose: () => void;
  onSaved: (result: {
    events: CalendarEventItem[];
    primaryEvent: CalendarEventItem;
    message: string;
  }) => void;
}

const CATEGORY_OPTIONS: Array<{
  value: CalendarEventCategory;
  label: string;
  badge: string;
  description: string;
  activeClass: string;
}> = [
  {
    value: 'meeting',
    label: 'Meeting',
    badge: 'MTG',
    description: 'Squadron, Council, or staff sync',
    activeClass: 'bg-violet-500/20 border-violet-500/60 text-violet-200',
  },
  {
    value: 'community',
    label: 'Community',
    badge: 'COM',
    description: 'Social night, Q&A, or open event',
    activeClass: 'bg-teal-500/20 border-teal-500/60 text-teal-200',
  },
  {
    value: 'administrative',
    label: 'Administrative',
    badge: 'ADM',
    description: 'Inspection, onboarding, or admin',
    activeClass: 'bg-slate-500/20 border-slate-400/60 text-slate-200',
  },
  {
    value: 'briefing',
    label: 'Briefing',
    badge: 'BRF',
    description: 'Non-flight briefing or town hall',
    activeClass: 'bg-indigo-500/20 border-indigo-500/60 text-indigo-200',
  },
];

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultStartDatetimeLocal(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(20, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalToIso(localStr: string): string | null {
  const trimmed = localStr.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function addHoursToDatetimeLocal(localStr: string, hours = 1): string {
  const d = new Date(localStr);
  if (Number.isNaN(d.getTime())) return '';
  d.setHours(d.getHours() + hours);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export const CalendarEventFormModal: React.FC<CalendarEventFormModalProps> = ({
  isOpen,
  mode,
  editingEvent,
  initialDate,
  initialCategory,
  portalBaseUrl,
  accessToken,
  focusSignal,
  onClose,
  onSaved,
}) => {
  const { squadronsList, settings, userSession, permissions, devPermissionOverrides } = useApp();
  const effectiveBaseUrl =
    portalBaseUrl || settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const effectiveToken = accessToken || userSession?.accessToken;

  const [category, setCategory] = useState<CalendarEventCategory>('meeting');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState(defaultStartDatetimeLocal());
  const [enableEndTime, setEnableEndTime] = useState(false);
  const [endsAt, setEndsAt] = useState('');
  const [enableCutoff, setEnableCutoff] = useState(false);
  const [signupCutoffAt, setSignupCutoffAt] = useState('');
  const [xpReward, setXpReward] = useState<number>(100);

  // Hero Image
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const [heroImageMode, setHeroImageMode] = useState<CalendarEventHeroImageMode>('default');
  const [existingHeroUrl, setExistingHeroUrl] = useState<string | null>(null);
  const [heroSourceImage, setHeroSourceImage] = useState<LoadedHeroSourceImage | null>(null);
  const [heroCropTransform, setHeroCropTransform] = useState<HeroCropTransform>({
    ...DEFAULT_HERO_CROP_TRANSFORM,
  });
  const [isCroppingHero, setIsCroppingHero] = useState(false);
  const [preparedHeroImage, setPreparedHeroImage] = useState<
    (PreparedHeroImage & { filename: string }) | null
  >(null);
  const [isPreparingHero, setIsPreparingHero] = useState(false);
  const [isOpeningFileDialog, setIsOpeningFileDialog] = useState(false);
  const [preparingHeroMessage, setPreparingHeroMessage] = useState('Loading image...');
  const [isDraggingHero, setIsDraggingHero] = useState(false);
  const [heroImageError, setHeroImageError] = useState<string | null>(null);

  // Recurrence (Create)
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<RecurrenceFrequency>('weekly');
  const [recurrenceEndMode, setRecurrenceEndMode] = useState<'count' | 'until'>('count');
  const [recurrenceCount, setRecurrenceCount] = useState<number>(4);
  const [recurrenceUntil, setRecurrenceUntil] = useState('');

  // Edit scope (for recurring series)
  const [editScope, setEditScope] = useState<'single' | 'future'>('single');

  // Discord Announcement
  const [postAnnouncement, setPostAnnouncement] = useState(false);
  const [discordChannel, setDiscordChannel] = useState('');
  const [discordMentions, setDiscordMentions] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [discordOptions, setDiscordOptions] = useState<CalendarDiscordOptionsResponse | null>(null);
  const [isLoadingDiscordOptions, setIsLoadingDiscordOptions] = useState(false);
  const [discordOptionsError, setDiscordOptionsError] = useState<string | null>(null);
  const [discordOptionsRetryNonce, setDiscordOptionsRetryNonce] = useState(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState<'cropping' | 'uploading' | 'saving' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const initializedKeyRef = useRef<string | null>(null);

  const allowedCategories = useMemo<CalendarEventCategory[]>(() => {
    const devOverrideCategories = permissions.crud.calendar.allowed_event_categories;
    if (import.meta.env.DEV && devPermissionOverrides.enabled && Array.isArray(devOverrideCategories)) {
      return devOverrideCategories;
    }
    if (discordOptions?.event_categories && discordOptions.event_categories.length > 0) {
      return discordOptions.event_categories.map((c) => c.value);
    }
    if (Array.isArray(devOverrideCategories) && devOverrideCategories.length > 0) {
      return devOverrideCategories;
    }
    return ['meeting', 'community', 'administrative', 'briefing'];
  }, [
    devPermissionOverrides.enabled,
    discordOptions?.event_categories,
    permissions.crud.calendar.allowed_event_categories,
  ]);

  const visibleCategoryOptions = useMemo(() => {
    return CATEGORY_OPTIONS.filter((opt) => allowedCategories.includes(opt.value));
  }, [allowedCategories]);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }
    const initKey =
      mode === 'edit' && editingEvent
        ? `edit:${editingEvent.id}`
        : `create:${initialDate || ''}:${initialCategory || ''}`;
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;
    setFormError(null);
    setSubmitStage(null);
    setIsOpeningFileDialog(false);

    if (mode === 'edit' && editingEvent) {
      setCategory((editingEvent.event_category as CalendarEventCategory) || 'meeting');
      setTitle(editingEvent.title || editingEvent.name || '');
      setLocation(editingEvent.location || editingEvent.server || '');
      setDescription(editingEvent.description || editingEvent.notes || '');
      setScheduledAt(toDatetimeLocalValue(editingEvent.scheduled_at));
      setEnableEndTime(Boolean(editingEvent.ends_at));
      setEndsAt(toDatetimeLocalValue(editingEvent.ends_at));
      setEnableCutoff(Boolean(editingEvent.signup_cutoff_at));
      setSignupCutoffAt(toDatetimeLocalValue(editingEvent.signup_cutoff_at));
      setXpReward(typeof editingEvent.xp_reward === 'number' ? editingEvent.xp_reward : 100);
      setHeroImageMode(
        (editingEvent.hero_image_mode as CalendarEventHeroImageMode) || 'default'
      );
      setExistingHeroUrl(editingEvent.hero_image_url || null);
      setHeroSourceImage(null);
      setHeroCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
      setIsCroppingHero(false);
      setPreparedHeroImage(null);
      setHeroImageError(null);
      setIsRecurring(false);
      setEditScope('single');
      setPostAnnouncement(false);
      setDiscordChannel(editingEvent.discord_announcement_channel || '');
      setDiscordMentions(editingEvent.discord_announcement_mentions || []);
    } else {
      setCategory(
        initialCategory && allowedCategories.includes(initialCategory)
          ? initialCategory
          : (allowedCategories[0] || 'community')
      );
      setTitle('');
      setLocation('GTFO Discord • Briefing Room');
      setDescription('');
      setScheduledAt(initialDate ? `${initialDate}T20:00` : defaultStartDatetimeLocal());
      setEnableEndTime(false);
      setEndsAt('');
      setEnableCutoff(false);
      setSignupCutoffAt('');
      setXpReward(100);
      setHeroImageMode('default');
      setExistingHeroUrl(null);
      setHeroSourceImage(null);
      setHeroCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
      setIsCroppingHero(false);
      setPreparedHeroImage(null);
      setHeroImageError(null);
      setIsRecurring(false);
      setRecurrenceFrequency('weekly');
      setRecurrenceEndMode('count');
      setRecurrenceCount(4);
      setRecurrenceUntil('');
      setEditScope('single');
      setPostAnnouncement(false);
      setDiscordChannel('');
      setDiscordMentions([]);
      setMemberSearch('');
    }
  }, [isOpen, mode, editingEvent, initialDate, initialCategory]);

  useEffect(() => {
    if (!isOpen || mode !== 'create' || allowedCategories.length === 0) {
      return;
    }
    if (!allowedCategories.includes(category)) {
      setCategory(allowedCategories[0]);
    }
  }, [isOpen, mode, allowedCategories, category]);

  useEffect(() => {
    if (!isOpen || mode !== 'create' || discordOptions) {
      if (!isOpen) {
        setIsLoadingDiscordOptions(false);
      }
      return;
    }

    let cancelled = false;
    setIsLoadingDiscordOptions(true);
    setDiscordOptionsError(null);

    fetchCalendarDiscordOptions(effectiveBaseUrl, effectiveToken, userSession?.id)
      .then((res) => {
        if (cancelled) return;
        setDiscordOptions(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setDiscordOptionsError(
          err instanceof Error ? err.message : 'Failed to load Discord channels and mention targets.'
        );
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingDiscordOptions(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    mode,
    discordOptions,
    effectiveBaseUrl,
    effectiveToken,
    userSession?.id,
    discordOptionsRetryNonce,
  ]);

  useEffect(() => {
    if (!isOpen || !postAnnouncement || discordChannel || !discordOptions?.channels?.length) {
      return;
    }
    const preferred =
      discordOptions.channels.find((c) => c.key === 'ANNOUNCEMENTS') ||
      discordOptions.channels[0];
    if (preferred) {
      setDiscordChannel(preferred.value);
    }
  }, [isOpen, postAnnouncement, discordChannel, discordOptions?.channels]);

  const channelsByGroup = useMemo(() => {
    const groups: Record<string, NonNullable<CalendarDiscordOptionsResponse['channels']>> = {};
    (discordOptions?.channels || []).forEach((ch) => {
      const grp = ch.group || 'Channels';
      if (!groups[grp]) groups[grp] = [];
      groups[grp].push(ch);
    });
    return groups;
  }, [discordOptions?.channels]);

  const availablePingSquadrons = useMemo(() => {
    if (discordOptions?.squadrons && discordOptions.squadrons.length > 0) {
      return discordOptions.squadrons;
    }

    return [...squadronsList]
      .sort(
        (a, b) =>
          (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name)
      )
      .map((sq) => ({
        id: sq.id,
        target_key: `squadron:${sq.id}`,
        name: sq.name,
        abbreviation: sq.abbreviation || null,
        nickname: sq.nickname || null,
        emblem_url: sq.emblemUrl || null,
        has_discord_role: true,
      }));
  }, [discordOptions?.squadrons, squadronsList]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = discordOptions?.members || [];
    if (!q) return list.slice(0, 12);
    return list
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (m.squadron_abbreviation || '').toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [discordOptions?.members, memberSearch]);

  const recurrencePreviewCount = useMemo(() => {
    if (mode !== 'create' || !isRecurring) return 1;
    if (recurrenceEndMode === 'count') {
      return Math.max(2, Math.min(52, Number(recurrenceCount) || 2));
    }
    if (!scheduledAt || !recurrenceUntil) return 1;
    const start = new Date(scheduledAt);
    const until = new Date(`${recurrenceUntil}T23:59:59`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(until.getTime()) || until < start) {
      return 1;
    }

    let count = 1;
    const cursor = new Date(start);
    while (count < 52) {
      if (recurrenceFrequency === 'daily') cursor.setDate(cursor.getDate() + 1);
      else if (recurrenceFrequency === 'biweekly') cursor.setDate(cursor.getDate() + 14);
      else if (recurrenceFrequency === 'monthly') cursor.setMonth(cursor.getMonth() + 1);
      else cursor.setDate(cursor.getDate() + 7);
      if (cursor > until) break;
      count += 1;
    }
    return count;
  }, [
    mode,
    isRecurring,
    recurrenceEndMode,
    recurrenceCount,
    scheduledAt,
    recurrenceUntil,
    recurrenceFrequency,
  ]);

  const toggleMention = (key: string) => {
    setDiscordMentions((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const openHeroFilePicker = () => {
    if (isPreparingHero || isSubmitting || !heroFileInputRef.current) return;
    const inputEl = heroFileInputRef.current;
    setIsOpeningFileDialog(true);

    let settled = false;
    const cleanup = () => {
      if (settled) return;
      settled = true;
      setIsOpeningFileDialog(false);
      inputEl.removeEventListener('cancel', handleCancel);
      window.removeEventListener('focus', handleWindowFocus);
    };
    const handleCancel = () => cleanup();
    const handleWindowFocus = () => {
      window.setTimeout(cleanup, 350);
    };

    inputEl.addEventListener('cancel', handleCancel, { once: true });
    window.addEventListener('focus', handleWindowFocus, { once: true });
    inputEl.click();
  };

  const handleHeroFileSelect = async (file: File | null | undefined) => {
    if (!file) return;
    setHeroImageError(null);
    setPreparingHeroMessage('Validating & loading image...');
    setIsPreparingHero(true);
    try {
      await nextAnimationFrame();
      const loaded = await loadHeroSourceFromFile(file);
      if (
        loaded.naturalWidth < DISCORD_EVENT_MIN_WIDTH_PX ||
        loaded.naturalHeight < DISCORD_EVENT_MIN_HEIGHT_PX
      ) {
        throw new Error(
          `Discord event cover images must be at least ${DISCORD_EVENT_MIN_WIDTH_PX}×${DISCORD_EVENT_MIN_HEIGHT_PX} px (selected image is ${loaded.naturalWidth}×${loaded.naturalHeight} px).`
        );
      }
      setHeroImageMode('custom');
      setHeroSourceImage(loaded);
      setHeroCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
      setPreparedHeroImage(null);
      setIsCroppingHero(true);
    } catch (err) {
      setHeroImageError(err instanceof Error ? err.message : 'Unable to load selected image.');
    } finally {
      setIsPreparingHero(false);
    }
  };

  const handleEditExistingHeroCrop = async () => {
    if (!existingHeroUrl) return;
    setHeroImageError(null);
    setPreparingHeroMessage('Loading existing cover image...');
    setIsPreparingHero(true);
    try {
      await nextAnimationFrame();
      const loaded = await loadRemoteHeroSource(
        existingHeroUrl,
        'event-cover.jpg',
        effectiveToken
      );
      setHeroSourceImage(loaded);
      setHeroCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
      setPreparedHeroImage(null);
      setIsCroppingHero(true);
    } catch (err) {
      setHeroImageError(
        err instanceof Error ? err.message : 'Unable to load existing cover image for cropping.'
      );
    } finally {
      setIsPreparingHero(false);
    }
  };

  const handleApplyHeroCrop = async () => {
    if (!heroSourceImage) return;
    setHeroImageError(null);
    setPreparingHeroMessage('Cropping & optimizing 5:2 cover...');
    setIsPreparingHero(true);
    try {
      await nextAnimationFrame();
      const rendered = await renderCroppedOptimizedHeroImage(
        heroSourceImage.src,
        heroCropTransform,
        heroSourceImage.originalSizeBytes,
        DISCORD_EVENT_COVER_ASPECT_RATIO,
        {
          minOutputWidth: DISCORD_EVENT_MIN_WIDTH_PX,
          minOutputHeight: DISCORD_EVENT_MIN_HEIGHT_PX,
        }
      );
      setPreparedHeroImage({
        ...rendered,
        filename: heroSourceImage.filename,
      });
      setIsCroppingHero(false);
    } catch (err) {
      setHeroImageError(err instanceof Error ? err.message : 'Failed to crop hero image.');
    } finally {
      setIsPreparingHero(false);
    }
  };

  const defaultHeroPreviewUrl =
    discordOptions?.default_hero_image_url ||
    'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png';

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isPreparingHero) return;
    setFormError(null);

    const startIso = fromDatetimeLocalToIso(scheduledAt);
    if (!startIso) {
      setFormError('Please provide a valid start date and time.');
      return;
    }

    const endsIso = enableEndTime ? fromDatetimeLocalToIso(endsAt) : null;
    if (enableEndTime && endsIso && new Date(endsIso) <= new Date(startIso)) {
      setFormError('End time must be after the scheduled start time.');
      return;
    }

    if (mode === 'create' && postAnnouncement && !discordChannel) {
      setFormError('Please select a target Discord channel for the announcement.');
      return;
    }

    const finalHeroMode: CalendarEventHeroImageMode = heroImageMode;
    let finalHeroDataUrl: string | null = preparedHeroImage?.dataUrl || null;

    if (
      finalHeroMode === 'custom' &&
      !finalHeroDataUrl &&
      !(isCroppingHero && heroSourceImage) &&
      !(mode === 'edit' && existingHeroUrl && editingEvent?.hero_image_mode === 'custom')
    ) {
      setFormError(
        'Please upload a custom hero image, or choose Default GTFO Banner / No Image.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (finalHeroMode === 'custom' && isCroppingHero && heroSourceImage) {
        setSubmitStage('cropping');
        await nextAnimationFrame();
        const rendered = await renderCroppedOptimizedHeroImage(
          heroSourceImage.src,
          heroCropTransform,
          heroSourceImage.originalSizeBytes,
          DISCORD_EVENT_COVER_ASPECT_RATIO,
          {
            minOutputWidth: DISCORD_EVENT_MIN_WIDTH_PX,
            minOutputHeight: DISCORD_EVENT_MIN_HEIGHT_PX,
          }
        );
        finalHeroDataUrl = rendered.dataUrl;
        setPreparedHeroImage({
          ...rendered,
          filename: heroSourceImage.filename,
        });
        setIsCroppingHero(false);
      }

      setSubmitStage(finalHeroMode === 'custom' && finalHeroDataUrl ? 'uploading' : 'saving');
      const payload: CalendarEventWritePayload = {
        type: category,
        title: title.trim(),
        description: description.trim() || null,
        location: location.trim() || null,
        hero_image_mode: finalHeroMode,
        ...(finalHeroMode === 'custom' && finalHeroDataUrl
          ? { hero_image_data_url: finalHeroDataUrl }
          : {}),
        scheduled_at: startIso,
        ends_at: endsIso,
        signup_cutoff_at: enableCutoff ? fromDatetimeLocalToIso(signupCutoffAt) : null,
        xp_reward: xpReward,
      };

      if (mode === 'create') {
        if (isRecurring) {
          payload.is_recurring = true;
          payload.recurrence_frequency = recurrenceFrequency;
          payload.recurrence_end_mode = recurrenceEndMode;
          if (recurrenceEndMode === 'count') {
            payload.recurrence_count = Math.max(2, Math.min(52, recurrenceCount));
          } else if (recurrenceUntil) {
            payload.recurrence_until = recurrenceUntil;
          }
        }
        payload.post_discord_announcement = postAnnouncement;
        if (postAnnouncement) {
          payload.discord_announcement_channel = discordChannel;
          payload.discord_announcement_mentions = discordMentions;
        }

        const res = await createCalendarEvent(effectiveBaseUrl, payload, effectiveToken);
        onSaved({
          events: res.events || [res.event],
          primaryEvent: res.event,
          message:
            res.message ||
            (res.count > 1
              ? `Created ${res.count} recurring calendar events.`
              : 'Calendar event created.'),
        });
      } else if (editingEvent) {
        payload.scope = editingEvent.recurrence_group_id ? editScope : 'single';
        const res = await updateCalendarEvent(
          effectiveBaseUrl,
          editingEvent.id,
          payload,
          effectiveToken
        );
        onSaved({
          events: [res.event],
          primaryEvent: res.event,
          message: res.message || 'Calendar event updated.',
        });
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save calendar event.');
    } finally {
      setIsSubmitting(false);
      setSubmitStage(null);
    }
  };

  return (
    <FloatingModalWindow
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={(e) => void handleSubmit(e)}
      closeDisabled={isSubmitting}
      focusSignal={focusSignal}
      defaultWidth={960}
      defaultHeight={820}
      minWidth={580}
      minHeight={440}
      title={mode === 'create' ? 'Schedule Taskforce Event' : 'Edit Calendar Event'}
      subtitle="Meetings, community events, briefings, and administrative schedules"
      icon={
        <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
          <CalendarPlus className="w-5 h-5" weight="duotone" />
        </div>
      }
    >
      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {formError && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 flex items-center gap-2">
              <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Event Category */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Event Category *
            </label>
            <div
              className={`grid gap-2 ${
                visibleCategoryOptions.length === 1
                  ? 'grid-cols-1 max-w-xs'
                  : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {visibleCategoryOptions.map((opt) => {
                const active = category === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCategory(opt.value)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? opt.activeClass
                        : 'bg-stone-950/80 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-xs">{opt.label}</span>
                      <span className="text-[10px] font-mono uppercase opacity-80">
                        {opt.badge}
                      </span>
                    </div>
                    <p className="text-[10px] opacity-75 mt-0.5 line-clamp-1">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Core Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Event Title *
              </label>
              <input
                type="text"
                required
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Monthly Squadron All-Hands, Council Town Hall, Wingman Workshop"
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Location / Voice Channel
              </label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={255}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. GTFO Discord • Briefing Room"
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                XP Award *
              </label>
              <div className="relative">
                <Sparkle className="w-3.5 h-3.5 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <select
                  value={xpReward}
                  onChange={(e) => setXpReward(Number(e.target.value))}
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                >
                  {EVENT_XP_REWARD_OPTIONS.map((xp) => (
                    <option key={xp} value={xp}>
                      {xp === 0 ? '0 XP (No XP Award)' : `${xp.toLocaleString()} XP`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Start Date &amp; Time (Local) *
              </label>
              <DateTimePicker
                mode="datetime"
                value={scheduledAt}
                onChange={setScheduledAt}
                placeholder="Select start date & time..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableEndTime}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setEnableEndTime(checked);
                    if (checked && !endsAt && scheduledAt) {
                      setEndsAt(addHoursToDatetimeLocal(scheduledAt, 1));
                    }
                  }}
                  className="accent-amber-500 rounded"
                />
                <span>Specify End Time</span>
              </label>
              {enableEndTime ? (
                <DateTimePicker
                  mode="datetime"
                  value={endsAt}
                  onChange={setEndsAt}
                  minDate={scheduledAt ? scheduledAt.slice(0, 10) : undefined}
                  placeholder="Select end date & time..."
                />
              ) : (
                <p className="text-[11px] text-stone-500 pt-1">
                  Defaults to 1 hour duration on Discord Scheduled Event.
                </p>
              )}
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableCutoff}
                  onChange={(e) => setEnableCutoff(e.target.checked)}
                  className="accent-amber-500 rounded"
                />
                <span>Enable RSVP Cut-off</span>
              </label>
              {enableCutoff && (
                <div className="sm:w-1/2">
                  <DateTimePicker
                    mode="datetime"
                    value={signupCutoffAt}
                    onChange={setSignupCutoffAt}
                    clearable
                    placeholder="Select RSVP cut-off date & time..."
                  />
                </div>
              )}
            </div>

            {/* Event Hero Image / Discord Banner */}
            <div className="sm:col-span-2 p-4 rounded-2xl bg-stone-950/75 border border-stone-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-300">
                  <ImageIcon className="w-4 h-4 text-amber-400" />
                  <span>Event Hero Banner &amp; Discord Event Cover</span>
                </label>
                <span className="text-[11px] text-stone-500">5:2 • Min 800×320 px (Discord Cover)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  {
                    value: 'default' as const,
                    label: 'Default GTFO Banner',
                    description: 'Taskforce logo banner',
                    icon: Sparkle,
                  },
                  {
                    value: 'custom' as const,
                    label: 'Upload Custom Image',
                    description: 'Crop & frame (min 800×320)',
                    icon: UploadSimple,
                  },
                  {
                    value: 'none' as const,
                    label: 'No Cover Image',
                    description: 'Omit banner & cover art',
                    icon: Prohibit,
                  },
                ].map((opt) => {
                  const active = heroImageMode === opt.value;
                  const IconComp = opt.icon;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setHeroImageMode(opt.value);
                        setHeroImageError(null);
                      }}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                          : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-stone-950 text-stone-400'
                        }`}
                      >
                        <IconComp className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{opt.label}</div>
                        <div className="text-[10px] text-stone-400 truncate">
                          {opt.description}
                        </div>
                      </div>
                      {active && (
                        <CheckCircle className="w-4 h-4 text-amber-400 shrink-0" weight="fill" />
                      )}
                    </button>
                  );
                })}
              </div>

              {heroImageError && (
                <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs flex items-center gap-2">
                  <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{heroImageError}</span>
                </div>
              )}

              {heroImageMode === 'default' && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-stone-900/90 border border-stone-800">
                  <div className="w-24 h-14 rounded-lg bg-gradient-to-br from-stone-950 via-stone-900 to-amber-950/30 border border-stone-800 flex items-center justify-center p-1.5 shrink-0">
                    <img
                      src={defaultHeroPreviewUrl}
                      onError={(e) => {
                        e.currentTarget.src = '/GTFO-Logo.png';
                      }}
                      alt="Default GTFO Event Banner"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="text-[11px] text-stone-400 leading-relaxed">
                    Uses the official <strong className="text-stone-200">GTFO Logo Banner</strong>{' '}
                    on the Event Calendar detail view and as the Discord Guild Scheduled Event cover image.
                  </div>
                </div>
              )}

              {heroImageMode === 'custom' && (
                <div className="space-y-3">
                  <input
                    ref={heroFileInputRef}
                    type="file"
                    accept={HERO_FILE_ACCEPT}
                    className="hidden"
                    onChange={(e) => {
                      setIsOpeningFileDialog(false);
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleHeroFileSelect(f);
                    }}
                  />

                  {isCroppingHero && heroSourceImage ? (
                    <div className="space-y-2.5">
                      <div className="relative">
                        <HeroImageCropper
                          src={heroSourceImage.src}
                          naturalWidth={heroSourceImage.naturalWidth}
                          naturalHeight={heroSourceImage.naturalHeight}
                          transform={heroCropTransform}
                          onChange={setHeroCropTransform}
                          aspectRatio={DISCORD_EVENT_COVER_ASPECT_RATIO}
                          frameLabel="5:2 DISCORD COVER"
                          aspectLabel="5:2 (800×320+)"
                          minRecommendedWidth={DISCORD_EVENT_MIN_WIDTH_PX}
                          minRecommendedHeight={DISCORD_EVENT_MIN_HEIGHT_PX}
                          showBannerGuideToggle={false}
                          lowResWarningText="Current zoom crops below 800×320 px. Zoom out slightly so the exported Discord event cover stays crisp (minimum output is 800×320 px)."
                          stageHeightClass="h-[220px] sm:h-[260px]"
                          disabled={isPreparingHero}
                        />
                        {(isPreparingHero || isOpeningFileDialog) && (
                          <div className="absolute inset-0 rounded-2xl bg-stone-950/70 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 z-10">
                            <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
                            <span className="text-xs font-semibold text-amber-200">
                              {isOpeningFileDialog ? 'Opening file browser...' : preparingHeroMessage}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={isPreparingHero || isSubmitting}
                          onClick={openHeroFilePicker}
                          className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[11px] font-medium text-stone-300 cursor-pointer disabled:opacity-50"
                        >
                          Choose Different File
                        </button>
                        <button
                          type="button"
                          disabled={isPreparingHero || isSubmitting}
                          onClick={() => void handleApplyHeroCrop()}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isPreparingHero ? (
                            <>
                              <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                              <span>Optimizing...</span>
                            </>
                          ) : (
                            <>
                              <Crop className="w-3.5 h-3.5" />
                              <span>Apply 5:2 Crop</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : preparedHeroImage ? (
                    <div className="space-y-2">
                      <div className="relative rounded-xl overflow-hidden border border-stone-800 bg-stone-900 aspect-[5/2] w-full max-w-xl">
                        <img
                          src={preparedHeroImage.dataUrl}
                          alt="Custom event hero preview"
                          className="w-full h-full object-cover object-center"
                        />
                        {isSubmitting && (submitStage === 'cropping' || submitStage === 'uploading') ? (
                          <div className="absolute inset-0 bg-stone-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 p-3 text-center">
                            <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
                            <span className="text-xs font-semibold text-stone-100">
                              {submitStage === 'cropping'
                                ? 'Optimizing 5:2 Discord cover...'
                                : 'Uploading cover image & creating event...'}
                            </span>
                            <div className="w-40 h-1 rounded-full bg-stone-800 overflow-hidden">
                              <div className="h-full w-2/3 bg-amber-400 rounded-full animate-pulse" />
                            </div>
                          </div>
                        ) : (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/45 text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1 backdrop-blur-sm">
                            <CheckCircle className="w-3 h-3 text-emerald-400" weight="fill" />
                            <span>Ready to upload</span>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
                        <span>
                          {preparedHeroImage.filename} • {preparedHeroImage.width}×
                          {preparedHeroImage.height} ({formatFileSize(preparedHeroImage.sizeBytes)})
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isSubmitting || isPreparingHero}
                            onClick={() => setIsCroppingHero(true)}
                            className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-200 font-medium cursor-pointer disabled:opacity-50"
                          >
                            Adjust Crop
                          </button>
                          <button
                            type="button"
                            disabled={isSubmitting || isPreparingHero}
                            onClick={openHeroFilePicker}
                            className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-200 font-medium cursor-pointer disabled:opacity-50"
                          >
                            Replace Image
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : mode === 'edit' && existingHeroUrl && editingEvent?.hero_image_mode === 'custom' ? (
                    <div className="space-y-2">
                      <div className="relative rounded-xl overflow-hidden border border-stone-800 bg-stone-900 aspect-[5/2] w-full max-w-xl">
                        <img
                          src={existingHeroUrl}
                          alt="Current event banner"
                          className="w-full h-full object-cover object-center"
                        />
                        {isPreparingHero && (
                          <div className="absolute inset-0 bg-stone-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2">
                            <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
                            <span className="text-xs font-semibold text-stone-200">
                              {preparingHeroMessage}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
                        <span>Current custom event banner</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isPreparingHero || isSubmitting}
                            onClick={() => void handleEditExistingHeroCrop()}
                            className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-200 font-medium cursor-pointer disabled:opacity-50"
                          >
                            {isPreparingHero ? 'Loading...' : 'Adjust Crop'}
                          </button>
                          <button
                            type="button"
                            disabled={isPreparingHero || isSubmitting}
                            onClick={openHeroFilePicker}
                            className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-200 font-medium cursor-pointer disabled:opacity-50"
                          >
                            Upload Replacement
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={openHeroFilePicker}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingHero(true);
                      }}
                      onDragLeave={() => setIsDraggingHero(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingHero(false);
                        const dropped = extractDroppedImageFile(e.dataTransfer);
                        void handleHeroFileSelect(dropped);
                      }}
                      className={`p-5 rounded-xl border-2 border-dashed text-center transition-colors ${
                        isPreparingHero || isOpeningFileDialog
                          ? 'bg-stone-900/90 border-amber-500/40 cursor-wait'
                          : isDraggingHero
                            ? 'bg-amber-500/10 border-amber-400 text-amber-200 cursor-pointer'
                            : 'bg-stone-900/70 border-stone-700/80 hover:border-amber-500/60 text-stone-300 cursor-pointer'
                      }`}
                    >
                      {isPreparingHero || isOpeningFileDialog ? (
                        <div className="space-y-1.5 py-1">
                          <ArrowsClockwise className="w-7 h-7 mx-auto text-amber-400 animate-spin" />
                          <div className="text-xs font-semibold text-amber-200">
                            {isOpeningFileDialog ? 'Opening file browser...' : preparingHeroMessage}
                          </div>
                        </div>
                      ) : (
                        <>
                          <UploadSimple className="w-6 h-6 mx-auto text-amber-400 mb-1.5" />
                          <div className="text-xs font-semibold text-stone-200">
                            Click to browse or drop an image (min 800×320 px)
                          </div>
                          <div className="text-[11px] text-stone-500 mt-0.5">
                            Supports PNG, JPG, or WEBP • Interactive 5:2 cropper for Discord Scheduled Events
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {isSubmitting && (submitStage === 'cropping' || submitStage === 'uploading') && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-center gap-2.5">
                      <ArrowsClockwise className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                      <span className="font-medium">
                        {submitStage === 'cropping'
                          ? 'Cropping & optimizing 5:2 Discord cover image...'
                          : 'Uploading custom cover image & syncing Discord event...'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Agenda &amp; Notes (Markdown)
              </label>
              <MarkdownEditor
                value={description}
                onChange={setDescription}
                placeholder="Topics to cover, attendance expectations, or prep links..."
                minHeightClass="min-h-[110px]"
                compactPreview
              />
            </div>
          </div>

          {/* Edit Scope (if recurring) */}
          {mode === 'edit' && editingEvent?.recurrence_group_id && (
            <div className="p-3.5 rounded-2xl bg-stone-950/75 border border-stone-800 space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                <Repeat className="w-3.5 h-3.5" />
                <span>Recurring Series Edit Scope</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-stone-900 border border-stone-800 cursor-pointer">
                  <input
                    type="radio"
                    name="editScope"
                    checked={editScope === 'single'}
                    onChange={() => setEditScope('single')}
                    className="accent-amber-500"
                  />
                  <span>Only this date</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-stone-900 border border-stone-800 cursor-pointer">
                  <input
                    type="radio"
                    name="editScope"
                    checked={editScope === 'future'}
                    onChange={() => setEditScope('future')}
                    className="accent-amber-500"
                  />
                  <span>This &amp; all future dates in series</span>
                </label>
              </div>
            </div>
          )}

          {/* Recurring Event Builder (Create only) */}
          {mode === 'create' && (
            <div className="p-4 rounded-2xl bg-stone-950/75 border border-stone-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="accent-amber-500 rounded"
                  />
                  <Repeat className="w-4 h-4 text-amber-400" />
                  <span className="font-semibold text-stone-100">Recurring Event Series</span>
                </label>
                {isRecurring && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-semibold tabular-nums">
                    Generates {recurrencePreviewCount} standalone events
                  </span>
                )}
              </div>

              {isRecurring && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-800/80">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Frequency
                    </label>
                    <select
                      value={recurrenceFrequency}
                      onChange={(e) =>
                        setRecurrenceFrequency(e.target.value as RecurrenceFrequency)
                      }
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="biweekly">Bi-Weekly (Every 2 Weeks)</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      End Condition
                    </label>
                    <select
                      value={recurrenceEndMode}
                      onChange={(e) =>
                        setRecurrenceEndMode(e.target.value as 'count' | 'until')
                      }
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    >
                      <option value="count">After N Occurrences</option>
                      <option value="until">Until Date</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    {recurrenceEndMode === 'count' ? (
                      <>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                          Occurrences (2–52)
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={52}
                          value={recurrenceCount}
                          onChange={(e) =>
                            setRecurrenceCount(
                              Math.max(2, Math.min(52, Number(e.target.value) || 2))
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                        />
                      </>
                    ) : (
                      <>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                          Repeat Until
                        </label>
                        <DateTimePicker
                          mode="date"
                          value={recurrenceUntil}
                          onChange={setRecurrenceUntil}
                          minDate={scheduledAt ? scheduledAt.slice(0, 10) : undefined}
                          placeholder="Select repeat end date..."
                        />
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Optional Discord Announcement / Reminder (Create only) */}
          {mode === 'create' && (
            <div className="p-4 rounded-2xl bg-stone-900/60 border border-stone-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postAnnouncement}
                    onChange={(e) => setPostAnnouncement(e.target.checked)}
                    className="accent-amber-500 rounded"
                  />
                  <Megaphone className="w-4 h-4 text-indigo-400" />
                  <span className="font-semibold text-stone-100">
                    Post Discord Announcement / Reminder
                  </span>
                </label>
                {postAnnouncement && (
                  <span className="text-[11px] text-stone-500">
                    {discordMentions.length === 0
                      ? 'Default: no pings'
                      : `${discordMentions.length} selected`}
                  </span>
                )}
              </div>

              {postAnnouncement && (
                <div className="space-y-4 pt-3 border-t border-stone-800/80">
                  {discordOptionsError && (
                    <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 flex items-center justify-between gap-2 text-xs">
                      <span>{discordOptionsError}</span>
                      <button
                        type="button"
                        onClick={() => setDiscordOptionsRetryNonce((n) => n + 1)}
                        className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-100 font-semibold shrink-0 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {/* Target Channel */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Target Discord Channel *
                    </label>
                    <select
                      value={discordChannel}
                      onChange={(e) => setDiscordChannel(e.target.value)}
                      disabled={isLoadingDiscordOptions && !discordOptions?.channels?.length}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500 disabled:opacity-60"
                    >
                      <option value="">
                        {isLoadingDiscordOptions && !discordOptions?.channels?.length
                          ? 'Loading Discord channels...'
                          : 'Select target channel...'}
                      </option>
                      {Object.entries(channelsByGroup).map(([groupName, groupChannels]) => (
                        <optgroup key={groupName} label={groupName}>
                          {groupChannels.map((ch) => (
                            <option key={ch.value} value={ch.value}>
                              # {ch.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  {/* Discord Ping Targets (matches TrainingMissionFormModal) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        Discord Ping Targets (Optional)
                      </label>
                      <span className="text-[11px] text-stone-500">
                        {discordMentions.length === 0
                          ? 'Default: no pings'
                          : `${discordMentions.length} selected`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        {
                          key: 'member',
                          label: 'Member',
                          subtitle: '@Member • Community & CORE',
                          icon: Users,
                        },
                        {
                          key: 'core',
                          label: 'CORE',
                          subtitle: '@CORE • CORE Group',
                          icon: ShieldCheck,
                        },
                        {
                          key: 'council',
                          label: 'Council',
                          subtitle: '@Council • GTFO Council',
                          icon: Crown,
                        },
                        {
                          key: 'squadron_leadership',
                          label: 'Squadron Leadership',
                          subtitle: 'Commanding & Executive Officers',
                          icon: Star,
                        },
                      ].map((group) => {
                        const isSelected = discordMentions.includes(group.key);
                        const IconComp = group.icon;

                        return (
                          <button
                            key={group.key}
                            type="button"
                            onClick={() => toggleMention(group.key)}
                            className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                            }`}
                          >
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-stone-900 text-stone-400'
                              }`}
                            >
                              <IconComp className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="text-xs font-semibold truncate block">
                                {group.label}
                              </span>
                              <p className="text-[11px] text-stone-400 truncate">
                                {group.subtitle}
                              </p>
                            </div>
                            {isSelected && (
                              <CheckCircle
                                className="w-4 h-4 text-amber-400 shrink-0"
                                weight="fill"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {availablePingSquadrons.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          Individual Squadrons
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {availablePingSquadrons.map((sq) => {
                            const isSelected = discordMentions.includes(sq.target_key);
                            const primaryLabel = sq.abbreviation || sq.name;
                            const secondaryLabel =
                              sq.abbreviation && sq.abbreviation !== sq.name
                                ? sq.name
                                : sq.nickname || '';

                            return (
                              <button
                                key={sq.id}
                                type="button"
                                onClick={() => toggleMention(sq.target_key)}
                                title={sq.name}
                                className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                                    : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                                }`}
                              >
                                {sq.emblem_url ? (
                                  <img
                                    src={sq.emblem_url}
                                    alt={sq.name}
                                    className="w-8 h-8 object-contain shrink-0 rounded-md"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-md bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0 text-[10px] font-bold text-stone-400">
                                    {(sq.abbreviation || sq.name.slice(0, 3)).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <span className="text-[11px] font-semibold truncate block">
                                    {primaryLabel}
                                  </span>
                                  {secondaryLabel && (
                                    <p className="text-[10px] text-stone-400 truncate">
                                      {secondaryLabel}
                                    </p>
                                  )}
                                </div>
                                {isSelected && (
                                  <CheckCircle
                                    className="w-3.5 h-3.5 text-amber-400 shrink-0"
                                    weight="fill"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Specific Member Mentions */}
                    {discordOptions?.members && discordOptions.members.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          Specific Members (Optional)
                        </span>
                        <div className="relative">
                          <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            placeholder="Search members by callsign or squadron..."
                            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-950/70 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                          {filteredMembers.map((member) => {
                            const selected = discordMentions.includes(member.target_key);
                            return (
                              <button
                                key={member.id}
                                type="button"
                                onClick={() => toggleMention(member.target_key)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                                    : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                                }`}
                              >
                                <span>@{member.name}</span>
                                {member.squadron_abbreviation && (
                                  <span className="text-[10px] text-stone-400">
                                    ({member.squadron_abbreviation})
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-stone-500">
                      Leave unchecked to post quietly, or select Member, CORE, leadership, individual squadrons, and/or specific members to ping in the selected Discord channel.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Discord Behavior Info */}
          <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/25 text-[11px] text-indigo-200/90 flex items-start gap-2">
            <DiscordLogo className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" weight="fill" />
            <span>
              {mode === 'create' && isRecurring
                ? `Each of the ${recurrencePreviewCount} dates is tracked independently on the Taskforce Calendar, while Discord receives a single recurring Guild Scheduled Event (automatically cleaned up after the final date).`
                : 'A Discord Guild Scheduled Event will be created automatically for this event.'}{' '}
              Non-sortie events do not create Discord briefing threads and do not require an After Action Report.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:px-6 bg-stone-950 border-t border-stone-800 flex items-center justify-between gap-3">
          <div className="text-[11px] text-stone-400 flex items-center gap-1.5 min-w-0">
            {isSubmitting ? (
              <>
                <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                <span className="text-amber-200 font-medium truncate">
                  {submitStage === 'cropping'
                    ? 'Optimizing 5:2 cover image...'
                    : submitStage === 'uploading'
                      ? 'Uploading cover image & saving event...'
                      : 'Saving event & syncing Discord...'}
                </span>
              </>
            ) : (
              <>
                <Info className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                <span>
                  {xpReward === 0 ? 'No XP awarded' : `${xpReward.toLocaleString()} XP on attendance`}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isPreparingHero}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-md shadow-amber-500/20"
            >
              {isSubmitting ? (
                <>
                  <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {submitStage === 'cropping'
                      ? 'Optimizing...'
                      : submitStage === 'uploading'
                        ? 'Uploading...'
                        : 'Saving...'}
                  </span>
                </>
              ) : (
                <>
                  <CalendarBlank className="w-3.5 h-3.5" weight="bold" />
                  <span>
                    {mode === 'create'
                      ? isRecurring
                        ? `Schedule ${recurrencePreviewCount} Events`
                        : 'Create Event'
                      : 'Save Changes'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
    </FloatingModalWindow>
  );
};
