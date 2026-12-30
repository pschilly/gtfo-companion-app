import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneTilt,
  Anchor,
  ArrowRight,
  ArrowSquareOut,
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  ChartBar,
  Crosshair,
  Eye,
  EyeSlash,
  FilmSlate,
  Flame,
  GasPump,
  Images,
  List,
  NotePencil,
  Pause,
  Play,
  ShieldWarning,
  Slideshow,
  Sparkle,
  Trophy,
  UsersThree,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { YearInReviewCouncilEditor } from '../components/YearInReviewCouncilEditor';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { openExternalUrl } from '../services/tauriBridge';
import {
  fetchYearInReview,
  fetchYearInReviewIndex,
  resolveVideoEmbed,
  YearInReviewAirframeRow,
  YearInReviewDetail,
  YearInReviewListItem,
  YearInReviewNote,
  YearInReviewNoteSection,
  YearInReviewPhoto,
  YearInReviewPhotoSection,
} from '../services/yearInReviewService';

type ViewMode = 'walkthrough' | 'scroll' | 'studio';
type TempoMetric = 'sorties' | 'flight_hours' | 'unique_pilots';
type AirframeMetric = 'hours' | 'sorties' | 'kills';

const AUTOPLAY_SECONDS_STORAGE_KEY = 'gtfo_yir_autoplay_sec_v1';
const MIN_AUTOPLAY_SECONDS = 3;
const MAX_AUTOPLAY_SECONDS = 60;
const DEFAULT_AUTOPLAY_SECONDS = 9;

function clampAutoPlaySeconds(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_AUTOPLAY_SECONDS;
  return Math.max(MIN_AUTOPLAY_SECONDS, Math.min(MAX_AUTOPLAY_SECONDS, Math.round(val)));
}

interface ChapterDef {
  id: string;
  code: string;
  title: string;
  shortLabel: string;
  noteSection?: YearInReviewNoteSection;
}

interface GalleryItem {
  id: string;
  title: string;
  credit: string;
  theatre: string | null;
  caption: string | null;
  image_url: string;
  source: 'council' | 'hero';
}

const AnimatedNumber: React.FC<{
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}> = ({ value, decimals = 0, prefix = '', suffix = '', durationMs = 900, className }) => {
  const [display, setDisplay] = useState(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || durationMs <= 0) {
      setDisplay(value);
      return;
    }

    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(value * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [durationMs, value]);

  const formatted = display.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className={className}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

function formatUsdCompact(usd: number): string {
  if (usd >= 1_000_000_000) {
    return `$${(usd / 1_000_000_000).toFixed(2)}B`;
  }
  if (usd >= 1_000_000) {
    return `$${(usd / 1_000_000).toFixed(1)}M`;
  }
  return `$${usd.toLocaleString('en-US')}`;
}

const ACCENT_CLASSES: Record<
  'amber' | 'cyan' | 'red' | 'emerald',
  { border: string; bg: string; text: string; pill: string }
> = {
  amber: {
    border: 'border-amber-500/35',
    bg: 'from-amber-500/12 to-stone-950/90',
    text: 'text-amber-300',
    pill: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  cyan: {
    border: 'border-sky-500/35',
    bg: 'from-sky-500/12 to-stone-950/90',
    text: 'text-sky-300',
    pill: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
  red: {
    border: 'border-rose-500/35',
    bg: 'from-rose-500/12 to-stone-950/90',
    text: 'text-rose-300',
    pill: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  },
  emerald: {
    border: 'border-emerald-500/35',
    bg: 'from-emerald-500/12 to-stone-950/90',
    text: 'text-emerald-300',
    pill: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
};

const PageFlarePhotos: React.FC<{
  photos: YearInReviewPhoto[];
  onOpenPhoto: (photo: YearInReviewPhoto) => void;
}> = ({ photos, onOpenPhoto }) => {
  if (!photos.length) return null;

  if (photos.length === 1) {
    const photo = photos[0];
    return (
      <button
        type="button"
        onClick={() => onOpenPhoto(photo)}
        className="group relative w-full h-56 sm:h-72 rounded-2xl overflow-hidden border border-amber-500/25 bg-stone-950 text-left yir-fade-up"
      >
        <img
          src={photo.image_url}
          alt={photo.title}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="font-display font-bold text-base text-stone-50 truncate">
              {photo.title}
            </div>
            {(photo.caption || photo.credit || photo.theatre) && (
              <div className="text-xs text-stone-300 truncate">
                {photo.caption || photo.credit || photo.author_name}
                {photo.theatre ? ` · ${photo.theatre}` : ''}
              </div>
            )}
          </div>
          {photo.theatre && (
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-black/60 border border-amber-500/35 text-amber-300 shrink-0">
              {photo.theatre}
            </span>
          )}
        </div>
      </button>
    );
  }

  return (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 ${
        photos.length >= 3 ? 'lg:grid-cols-3' : ''
      } gap-3`}
    >
      {photos.map((photo, idx) => (
        <button
          key={photo.id}
          type="button"
          onClick={() => onOpenPhoto(photo)}
          className="group relative aspect-video rounded-2xl overflow-hidden border border-stone-800 hover:border-amber-500/45 bg-stone-950 text-left yir-fade-up transition-colors"
          style={{ animationDelay: `${idx * 70}ms` }}
        >
          <img
            src={photo.image_url}
            alt={photo.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-3">
            <div className="text-xs font-bold text-stone-100 truncate">{photo.title}</div>
            <div className="text-[10px] text-stone-300 truncate">
              {photo.credit || photo.author_name}
              {photo.theatre ? ` · ${photo.theatre}` : ''}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
};

const CouncilNotesStrip: React.FC<{ notes: YearInReviewNote[] }> = ({ notes }) => {
  if (!notes.length) return null;
  return (
    <div className="space-y-3 pt-2">
      <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400/90 flex items-center gap-1.5">
        <Sparkle className="w-3.5 h-3.5" weight="duotone" />
        Council Commentary
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {notes.map((note) => (
          <div
            key={note.id}
            className="rounded-2xl border border-amber-500/25 bg-amber-950/15 p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display font-bold text-sm text-amber-200">
                {note.title || 'Council Note'}
              </h4>
              <span className="text-[10px] font-mono text-stone-400">{note.author_name}</span>
            </div>
            {note.body && (
              <div className="text-xs text-stone-200 leading-relaxed">
                <MarkdownViewer content={note.body} />
              </div>
            )}
            {note.image_url && (
              <img
                src={note.image_url}
                alt={note.title}
                className="w-full max-h-52 object-cover rounded-xl border border-stone-800"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const YearInReviewView: React.FC = () => {
  const {
    settings,
    userSession,
    selectedYearInReviewYear,
    setSelectedYearInReviewYear,
    refreshYearInReviewVisibility,
    setActiveTab,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;

  const [availableYears, setAvailableYears] = useState<YearInReviewListItem[]>([]);
  const [activeYear, setActiveYear] = useState<number | null>(selectedYearInReviewYear);
  const [review, setReview] = useState<YearInReviewDetail | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [canToggleVisibility, setCanToggleVisibility] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<ViewMode>('walkthrough');
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [autoPlaySeconds, setAutoPlaySeconds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(AUTOPLAY_SECONDS_STORAGE_KEY);
      if (saved !== null) {
        return clampAutoPlaySeconds(Number(saved));
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_AUTOPLAY_SECONDS;
  });

  const updateAutoPlaySeconds = useCallback((next: number) => {
    const clamped = clampAutoPlaySeconds(next);
    setAutoPlaySeconds(clamped);
    try {
      localStorage.setItem(AUTOPLAY_SECONDS_STORAGE_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  }, []);

  const [tempoMetric, setTempoMetric] = useState<TempoMetric>('sorties');
  const [airframeMetric, setAirframeMetric] = useState<AirframeMetric>('hours');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const loadIndex = useCallback(async () => {
    try {
      const res = await fetchYearInReviewIndex(baseUrl, token);
      if (res.success) {
        setAvailableYears(res.reviews);
        setCanEdit(res.visibility.can_edit);
        setCanToggleVisibility(res.visibility.can_toggle_visibility);
        const resolved =
          selectedYearInReviewYear ??
          res.visibility.active_year ??
          res.reviews[0]?.year ??
          res.default_year;
        setActiveYear((prev) => prev ?? resolved);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Year in Review.');
      setIsLoading(false);
    }
  }, [baseUrl, selectedYearInReviewYear, token]);

  useEffect(() => {
    if (selectedYearInReviewYear && selectedYearInReviewYear !== activeYear) {
      setActiveYear(selectedYearInReviewYear);
    }
  }, [activeYear, selectedYearInReviewYear]);

  useEffect(() => {
    void loadIndex();
  }, [loadIndex]);

  const loadYear = useCallback(
    async (year: number) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchYearInReview(baseUrl, year, token);
        if (res.success) {
          setReview(res.review);
          setCanEdit(res.permissions.can_edit);
          setCanToggleVisibility(res.permissions.can_toggle_visibility);
          setSlideIndex(0);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : `Unable to load ${year} Year in Review.`);
        setReview(null);
      } finally {
        setIsLoading(false);
      }
    },
    [baseUrl, token]
  );

  useEffect(() => {
    if (activeYear !== null) {
      void loadYear(activeYear);
    }
  }, [activeYear, loadYear]);

  const galleryItems = useMemo<GalleryItem[]>(() => {
    if (!review) return [];
    const custom: GalleryItem[] = review.custom_photos.map((p) => ({
      id: `custom-${p.id}`,
      title: p.title,
      credit: p.credit || p.author_name,
      theatre: p.theatre || null,
      caption: p.caption || null,
      image_url: p.image_url,
      source: 'council',
    }));
    const heroes: GalleryItem[] = review.stats.hero_gallery.map((h, i) => ({
      id: `hero-${i}-${h.title}`,
      title: h.title,
      credit: h.credit,
      theatre: h.theatre,
      caption: h.caption,
      image_url: h.image_url,
      source: 'hero',
    }));
    return [...custom, ...heroes];
  }, [review]);

  const photosFor = useCallback(
    (section: YearInReviewPhotoSection): YearInReviewPhoto[] => {
      if (!review) return [];
      return review.custom_photos.filter((p) => (p.section || 'gallery') === section);
    },
    [review]
  );

  const openCustomPhotoLightbox = useCallback(
    (photo: YearInReviewPhoto) => {
      const idx = galleryItems.findIndex((item) => item.id === `custom-${photo.id}`);
      if (idx >= 0) {
        setLightboxIndex(idx);
      }
    },
    [galleryItems]
  );

  const chapters = useMemo<ChapterDef[]>(() => {
    if (!review) return [];
    const s = review.section_settings;
    const hasTeaserVideo = Boolean(s.teaser_video && review.teaser_video?.video_url);
    const teaserPlacement = review.teaser_video?.placement || 'after_cover';
    const teaserChapter: ChapterDef = {
      id: 'teaser_video',
      code: 'REEL',
      title: review.teaser_video?.title || `${review.year} Teaser Reel`,
      shortLabel: 'Teaser',
    };

    const list: ChapterDef[] = [
      { id: 'cover', code: 'CH-01', title: 'Cover & Briefing', shortLabel: 'Briefing' },
    ];
    if (hasTeaserVideo && teaserPlacement === 'after_cover') {
      list.push(teaserChapter);
    }
    if (s.servers) {
      list.push({
        id: 'servers',
        code: 'CH-02',
        title: 'Fleet Telemetry',
        shortLabel: 'Servers',
        noteSection: 'servers',
      });
    }
    if (s.tempo) {
      list.push({
        id: 'tempo',
        code: 'CH-03',
        title: 'Operational Tempo',
        shortLabel: 'Tempo',
        noteSection: 'tempo',
      });
    }
    if (s.combat) {
      list.push({
        id: 'combat',
        code: 'CH-04',
        title: 'Combat & Nemesis',
        shortLabel: 'Combat',
        noteSection: 'combat',
      });
    }
    if (s.airframes || s.taxpayer_bill) {
      list.push({
        id: 'airframes',
        code: 'CH-05',
        title: 'Airframes & Theatres',
        shortLabel: 'Fleet',
        noteSection: 'airframes',
      });
    }
    if (s.refueling) {
      list.push({
        id: 'refueling',
        code: 'CH-06',
        title: 'Tanker Command',
        shortLabel: 'Tankers',
        noteSection: 'refueling',
      });
    }
    if (s.lso_rso) {
      list.push({
        id: 'lso_rso',
        code: 'CH-07',
        title: 'Carrier & Airfield Grading',
        shortLabel: 'LSO / RSO',
        noteSection: 'lso_rso',
      });
    }
    if (s.superlatives || s.squadrons) {
      list.push({
        id: 'superlatives',
        code: 'CH-08',
        title: 'Superlatives & Squadrons',
        shortLabel: 'Pilots',
        noteSection: 'superlatives',
      });
    }
    if (s.taskforce || s.council_highlights) {
      list.push({
        id: 'taskforce',
        code: 'CH-09',
        title: 'Growth & Campaigns',
        shortLabel: 'Taskforce',
        noteSection: 'taskforce',
      });
    }
    if (hasTeaserVideo && teaserPlacement === 'before_archive') {
      list.push(teaserChapter);
    }
    if (s.gallery) {
      list.push({
        id: 'gallery',
        code: 'CH-10',
        title: 'Visual Archive & Sign-Off',
        shortLabel: 'Archive',
      });
    }
    return list;
  }, [review]);

  const clampedSlide = Math.min(slideIndex, Math.max(0, chapters.length - 1));

  const goToSlide = useCallback(
    (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= chapters.length) return;
      setSlideDirection(targetIdx >= clampedSlide ? 'next' : 'prev');
      setSlideIndex(targetIdx);
    },
    [chapters.length, clampedSlide]
  );

  // Auto-play progression (automatically pauses on teaser_video slide)
  useEffect(() => {
    if (!isAutoPlaying || mode !== 'walkthrough' || chapters.length <= 1) return;
    if (chapters[clampedSlide]?.id === 'teaser_video') {
      setIsAutoPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setSlideDirection('next');
      setSlideIndex((prev) => (prev + 1 >= chapters.length ? 0 : prev + 1));
    }, autoPlaySeconds * 1000);
    return () => window.clearInterval(timer);
  }, [autoPlaySeconds, chapters, clampedSlide, isAutoPlaying, mode]);

  // Keyboard navigation for Walkthrough & Lightbox
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }

      if (lightboxIndex !== null) {
        if (e.key === 'Escape') {
          setLightboxIndex(null);
        } else if (e.key === 'ArrowRight') {
          setLightboxIndex((prev) =>
            prev === null ? null : (prev + 1) % Math.max(1, galleryItems.length)
          );
        } else if (e.key === 'ArrowLeft') {
          setLightboxIndex((prev) =>
            prev === null
              ? null
              : (prev - 1 + Math.max(1, galleryItems.length)) % Math.max(1, galleryItems.length)
          );
        }
        return;
      }

      if (mode === 'walkthrough') {
        if (e.key === 'ArrowRight' && clampedSlide < chapters.length - 1) {
          e.preventDefault();
          setIsAutoPlaying(false);
          goToSlide(clampedSlide + 1);
        } else if (e.key === 'ArrowLeft' && clampedSlide > 0) {
          e.preventDefault();
          setIsAutoPlaying(false);
          goToSlide(clampedSlide - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chapters.length, clampedSlide, galleryItems.length, goToSlide, lightboxIndex, mode]);

  const notesFor = useCallback(
    (section: YearInReviewNoteSection) => {
      if (!review) return [];
      return review.custom_notes.filter((n) => n.section === section);
    },
    [review]
  );

  const coverImageUrl =
    review?.featured_hero_image_url || galleryItems[0]?.image_url || null;

  const renderChapter = (chapter: ChapterDef) => {
    if (!review) return null;
    const stats = review.stats;
    const sum = stats.summary;

    switch (chapter.id) {
      case 'cover':
        return (
          <div className="relative rounded-3xl overflow-hidden border border-amber-500/30 bg-stone-950 min-h-[500px] flex flex-col justify-between p-6 sm:p-10 shadow-2xl shadow-black/60">
            {coverImageUrl && (
              <img
                src={coverImageUrl}
                alt={review.title}
                className="absolute inset-0 w-full h-full object-cover opacity-30 scale-105"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-br from-stone-950/90 via-stone-950/75 to-amber-950/50" />
            {/* Decorative Radar Rings */}
            <svg
              className="pointer-events-none absolute -right-24 -top-24 w-[420px] h-[420px] opacity-15 yir-radar-spin"
              viewBox="0 0 200 200"
            >
              <circle cx="100" cy="100" r="90" fill="none" stroke="#f59e0b" strokeWidth="0.6" />
              <circle cx="100" cy="100" r="65" fill="none" stroke="#f59e0b" strokeWidth="0.5" strokeDasharray="4 4" />
              <circle cx="100" cy="100" r="40" fill="none" stroke="#f59e0b" strokeWidth="0.4" />
              <line x1="100" y1="100" x2="100" y2="10" stroke="#fbbf24" strokeWidth="1.2" />
            </svg>

            <div className="relative z-10 space-y-4 max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono text-[11px] font-bold uppercase tracking-widest">
                <Sparkle className="w-3.5 h-3.5" weight="duotone" />
                GTFO // {review.year} Annual Report
              </div>
              <h1 className="font-display font-extrabold text-4xl sm:text-6xl text-stone-50 tracking-tight leading-[1.05]">
                {review.title}
              </h1>
              {review.subtitle && (
                <p className="text-base sm:text-lg text-stone-300 font-medium">{review.subtitle}</p>
              )}
              {review.intro_markdown && (
                <div className="rounded-2xl border border-stone-800/80 bg-stone-950/70 backdrop-blur p-4 text-sm text-stone-200 max-w-2xl">
                  <MarkdownViewer content={review.intro_markdown} />
                </div>
              )}
            </div>

            <div className="relative z-10 space-y-6 mt-8">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  {
                    label: 'Total Sorties',
                    value: sum.total_sorties,
                    decimals: 0,
                    color: 'text-amber-300',
                    icon: <AirplaneTilt className="w-4 h-4 text-amber-400" />,
                  },
                  {
                    label: 'Flight Hours',
                    value: sum.flight_hours,
                    decimals: 1,
                    color: 'text-sky-300',
                    icon: <AirplaneInFlight className="w-4 h-4 text-sky-400" />,
                  },
                  {
                    label: 'Total Kills',
                    value: sum.total_kills,
                    decimals: 0,
                    color: 'text-rose-300',
                    icon: <Crosshair className="w-4 h-4 text-rose-400" />,
                  },
                  {
                    label: 'Active Pilots',
                    value: sum.unique_pilots,
                    decimals: 0,
                    color: 'text-emerald-300',
                    icon: <UsersThree className="w-4 h-4 text-emerald-400" />,
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-2xl border border-stone-800/90 bg-stone-950/80 backdrop-blur px-4 py-3.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-stone-400">
                      {kpi.icon}
                      {kpi.label}
                    </div>
                    <div className={`font-display font-extrabold text-2xl sm:text-3xl mt-1 ${kpi.color}`}>
                      <AnimatedNumber value={kpi.value} decimals={kpi.decimals} />
                    </div>
                  </div>
                ))}
              </div>

              {mode === 'walkthrough' && chapters.length > 1 && (
                <button
                  type="button"
                  onClick={() => goToSlide(1)}
                  className="px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-sm inline-flex items-center gap-2 shadow-lg shadow-amber-500/25 transition-all hover:translate-x-0.5"
                >
                  Start Walkthrough
                  <ArrowRight className="w-4 h-4" weight="bold" />
                </button>
              )}
            </div>
          </div>
        );

      case 'teaser_video': {
        const tv = review.teaser_video;
        const embed = resolveVideoEmbed(tv?.video_url);
        if (!tv || !embed) return null;
        return (
          <div className="rounded-3xl border border-amber-500/35 bg-gradient-to-br from-stone-950 via-stone-900/95 to-amber-950/20 p-6 sm:p-8 space-y-6 shadow-2xl shadow-black/50">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400 flex items-center gap-1.5">
                  <FilmSlate className="w-4 h-4" weight="duotone" />
                  // {review.year} Teaser Reel · {embed.provider}
                </div>
                <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-stone-50">
                  {tv.title}
                </h2>
                {tv.subtitle && <p className="text-sm text-stone-300">{tv.subtitle}</p>}
              </div>
              {embed.kind === 'iframe' && (
                <button
                  type="button"
                  onClick={() => openExternalUrl(tv.video_url)}
                  className="px-3.5 py-2 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <ArrowSquareOut className="w-4 h-4" />
                  Open on {embed.provider}
                </button>
              )}
            </div>

            <div className="rounded-2xl overflow-hidden border border-amber-500/40 bg-black shadow-2xl shadow-amber-500/10 aspect-video w-full">
              {embed.kind === 'iframe' ? (
                <iframe
                  src={embed.embedUrl}
                  title={tv.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (
                <video
                  src={embed.src}
                  poster={tv.poster_url || coverImageUrl || undefined}
                  controls
                  preload="metadata"
                  className="w-full h-full object-contain bg-black"
                />
              )}
            </div>

            {tv.caption && (
              <p className="text-center text-xs sm:text-sm text-stone-300 max-w-2xl mx-auto">
                {tv.caption}
              </p>
            )}

            <PageFlarePhotos
              photos={photosFor('teaser_video')}
              onOpenPhoto={openCustomPhotoLightbox}
            />
          </div>
        );
      }

      case 'servers': {
        const maxSorties = Math.max(1, ...stats.servers.map((s) => s.total_sorties));
        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400">
                // {chapter.code} · Fleet Telemetry
              </div>
              <h2 className="font-display font-bold text-3xl text-stone-100">
                Server-by-Server Breakdown
              </h2>
              <p className="text-xs text-stone-400">
                Using the standard GTFO <code className="text-amber-300">totalSorties</code> formula
                (excluding observer/CA slots and BCF).
              </p>
            </div>

            {stats.servers.length === 0 ? (
              <div className="rounded-2xl border border-stone-800 bg-stone-950/60 p-8 text-center text-sm text-stone-400">
                No server telemetry available for {review.year}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-stone-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-950 text-stone-400 font-mono uppercase text-[10px] tracking-wider">
                      <th className="py-3.5 px-4">Server</th>
                      <th className="py-3.5 px-3 text-right">Sorties</th>
                      <th className="py-3.5 px-3 text-right">Landings</th>
                      <th className="py-3.5 px-3 text-right">Crashes</th>
                      <th className="py-3.5 px-3 text-right">Deaths</th>
                      <th className="py-3.5 px-3 text-right">Refuelings</th>
                      <th className="py-3.5 px-3 text-right">Refuel lbs*</th>
                      <th className="py-3.5 px-4 text-right">Flight Hours</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/80">
                    {stats.servers.map((row) => {
                      const sharePct = Math.round((row.total_sorties / maxSorties) * 100);
                      return (
                        <tr key={row.server_name} className="hover:bg-stone-800/35 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-mono font-bold text-stone-100">
                              {row.server_name}
                            </div>
                            <div className="mt-1.5 h-1.5 w-36 bg-stone-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-amber-500 to-amber-300 rounded-full yir-bar-x"
                                style={{ width: `${sharePct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono font-bold text-amber-300">
                            {row.total_sorties.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-emerald-300">
                            {row.total_landings.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-stone-200">
                            {row.total_crashes.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-rose-300">
                            {row.total_deaths.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-sky-300">
                            {row.total_refuelings.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-sky-200">
                            {row.refueling_lbs.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-stone-100">
                            {row.flight_hours.toLocaleString('en-US', {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-amber-500/10 border-t-2 border-amber-500/40 font-mono font-bold text-stone-100">
                      <td className="py-3.5 px-4 text-amber-300">FLEET TOTAL</td>
                      <td className="py-3.5 px-3 text-right text-amber-300">
                        {sum.total_sorties.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3 text-right text-emerald-300">
                        {sum.total_landings.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        {sum.total_crashes.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3 text-right text-rose-300">
                        {sum.total_deaths.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sky-300">
                        {sum.total_refuelings.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sky-200">
                        {sum.refueling_lbs.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {sum.flight_hours.toLocaleString('en-US', {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            <p className="text-[11px] text-stone-400">
              *Refueling lbs sums the <code className="text-stone-300">lbs</code> telemetry field
              recorded on {sum.stops_with_lbs.toLocaleString()} of{' '}
              {sum.total_refuelings.toLocaleString()} <code className="text-stone-300">S_EVENT_REFUELING_STOP</code>{' '}
              events
              {sum.earliest_lbs_date ? ` (telemetry started ${sum.earliest_lbs_date})` : ''}.
            </p>

            <PageFlarePhotos photos={photosFor('servers')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('servers')} />
          </div>
        );
      }

      case 'tempo': {
        const monthly = stats.tempo.monthly;
        const maxVal = Math.max(
          1,
          ...monthly.map((m) =>
            tempoMetric === 'sorties'
              ? m.sorties
              : tempoMetric === 'flight_hours'
              ? m.flight_hours
              : m.unique_pilots
          )
        );
        const maxDow = Math.max(1, ...stats.tempo.day_of_week.map((d) => d.sorties));
        const maxHour = Math.max(1, ...stats.tempo.utc_hours.map((h) => h.sorties));

        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400">
                  // {chapter.code} · Operational Tempo
                </div>
                <h2 className="font-display font-bold text-3xl text-stone-100">
                  When We Flew in {review.year}
                </h2>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-950 border border-stone-800">
                {(
                  [
                    { id: 'sorties', label: 'Sorties' },
                    { id: 'flight_hours', label: 'Flight Hours' },
                    { id: 'unique_pilots', label: 'Pilots' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTempoMetric(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      tempoMetric === tab.id
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Monthly Bar Chart */}
            <div className="rounded-2xl border border-stone-800 bg-stone-950/75 p-5">
              <div className="grid grid-cols-12 gap-1.5 sm:gap-3 items-end h-52">
                {monthly.map((m) => {
                  const val =
                    tempoMetric === 'sorties'
                      ? m.sorties
                      : tempoMetric === 'flight_hours'
                      ? m.flight_hours
                      : m.unique_pilots;
                  const pct = Math.max(val > 0 ? 4 : 0, Math.round((val / maxVal) * 100));
                  const isPeak = stats.tempo.peak_month?.month === m.month && val > 0;
                  return (
                    <div key={m.month} className="flex flex-col items-center h-full justify-end group">
                      <span className="text-[9px] font-mono text-stone-400 opacity-0 group-hover:opacity-100 transition-opacity mb-1">
                        {tempoMetric === 'flight_hours' ? val.toFixed(0) : val}
                      </span>
                      <div
                        className={`w-full rounded-t-md yir-bar-y transition-colors ${
                          isPeak
                            ? 'bg-gradient-to-t from-amber-600 to-amber-300 shadow-lg shadow-amber-500/20'
                            : 'bg-gradient-to-t from-stone-700 to-amber-500/70 group-hover:to-amber-300'
                        }`}
                        style={{ height: `${pct}%` }}
                        title={`${m.label}: ${val} ${tempoMetric.replace('_', ' ')}`}
                      />
                      <span className="text-[10px] font-mono text-stone-400 mt-2">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Highlights & Day/Hour Strips */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-stone-800 bg-stone-950/60 p-4 space-y-3">
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                  Peak Metrics
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] text-stone-500">Peak Month</div>
                    <div className="font-display font-bold text-xl text-amber-300">
                      {stats.tempo.peak_month?.label ?? '—'}
                    </div>
                    <div className="text-[11px] font-mono text-stone-400">
                      {stats.tempo.peak_month?.sorties.toLocaleString() ?? 0} sorties
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-stone-500">Peak Concurrent</div>
                    <div className="font-display font-bold text-xl text-sky-300">
                      {stats.tempo.peak_concurrent_players}
                    </div>
                    <div className="text-[11px] font-mono text-stone-400">pilots online</div>
                  </div>
                </div>
                <div className="pt-2 border-t border-stone-800">
                  <div className="text-[10px] text-stone-500 mb-1.5">Busiest Flight Days</div>
                  <div className="space-y-1.5">
                    {stats.tempo.busiest_days.slice(0, 3).map((d, i) => (
                      <div key={d.date} className="flex items-center justify-between text-xs">
                        <span className="text-stone-300">
                          <span className="font-mono text-amber-400 mr-1.5">#{i + 1}</span>
                          {d.date_label}
                        </span>
                        <span className="font-mono text-stone-400">
                          {d.flight_hours.toFixed(1)}h · {d.sorties}s
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-800 bg-stone-950/60 p-4 space-y-3">
                <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                  Sorties by Day of Week
                </div>
                <div className="space-y-2">
                  {stats.tempo.day_of_week.map((d) => (
                    <div key={d.dow} className="flex items-center gap-2.5 text-xs">
                      <span className="w-8 font-mono text-stone-400">{d.label}</span>
                      <div className="flex-1 h-2 bg-stone-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-sky-600 to-sky-300 rounded-full yir-bar-x"
                          style={{ width: `${Math.round((d.sorties / maxDow) * 100)}%` }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono text-stone-300">
                        {d.sorties.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-stone-800 bg-stone-950/60 p-4 space-y-3">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-stone-400">
                  <span>Activity by UTC Hour</span>
                  {stats.tempo.peak_utc_hour && (
                    <span className="text-amber-300">
                      Peak: {stats.tempo.peak_utc_hour.label}:00Z
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-12 gap-1 items-end h-28">
                  {stats.tempo.utc_hours.map((h) => {
                    const pct = Math.max(h.sorties > 0 ? 8 : 2, Math.round((h.sorties / maxHour) * 100));
                    return (
                      <div
                        key={h.hour}
                        className="h-full flex flex-col justify-end"
                        title={`${h.label}:00Z — ${h.sorties} sorties`}
                      >
                        <div
                          className="w-full rounded-sm bg-amber-500/75 hover:bg-amber-300 transition-colors yir-bar-y"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-between text-[10px] font-mono text-stone-500">
                  <span>00Z</span>
                  <span>06Z</span>
                  <span>12Z</span>
                  <span>18Z</span>
                  <span>23Z</span>
                </div>
              </div>
            </div>

            <PageFlarePhotos photos={photosFor('tempo')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('tempo')} />
          </div>
        );
      }

      case 'combat': {
        const c = stats.combat;
        const killCats = [
          { label: 'Ground Units', value: c.kills_ground, color: 'from-amber-600 to-amber-300' },
          { label: 'SAM Systems', value: c.kills_sams, color: 'from-emerald-600 to-emerald-300' },
          { label: 'Fixed-Wing', value: c.kills_planes, color: 'from-sky-600 to-sky-300' },
          { label: 'Helicopters', value: c.kills_helicopters, color: 'from-indigo-500 to-indigo-300' },
          { label: 'Naval Vessels', value: c.kills_ships, color: 'from-cyan-600 to-cyan-300' },
          { label: 'PvP Kills', value: c.pvp_kills, color: 'from-rose-600 to-rose-300' },
        ];
        const maxKillCat = Math.max(1, ...killCats.map((k) => k.value));
        const maxShots = Math.max(1, ...c.weapons.map((w) => w.shots));

        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-rose-400">
                // {chapter.code} · Combat &amp; Lethality
              </div>
              <h2 className="font-display font-bold text-3xl text-stone-100">
                Ordnance, Kills &amp; Our {review.year} Nemesis
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Kills Breakdown */}
              <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase text-stone-400">Kills by Category</span>
                  <span className="font-display font-bold text-xl text-amber-300">
                    <AnimatedNumber value={sum.total_kills} /> total
                  </span>
                </div>
                <div className="space-y-3">
                  {killCats.map((k) => (
                    <div key={k.label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-stone-300 font-medium">{k.label}</span>
                        <span className="font-mono font-bold text-stone-100">
                          {k.value.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-2.5 bg-stone-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full bg-gradient-to-r ${k.color} rounded-full yir-bar-x`}
                          style={{ width: `${Math.round((k.value / maxKillCat) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-3 border-t border-stone-800 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="font-mono font-bold text-sm text-amber-300">
                      {c.total_shots.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-stone-500">Shots Fired</div>
                  </div>
                  <div>
                    <div className="font-mono font-bold text-sm text-rose-300">
                      {c.ejections.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-stone-500">Ejections</div>
                  </div>
                  <div>
                    <div className="font-mono font-bold text-sm text-stone-300">
                      {c.teamkills.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-stone-500">Teamkills</div>
                  </div>
                </div>
              </div>

              {/* Nemesis */}
              <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-rose-950/30 via-stone-950/85 to-stone-950/90 p-5 space-y-3">
                <div className="flex items-center gap-2 text-rose-300">
                  <ShieldWarning className="w-5 h-5" weight="duotone" />
                  <h3 className="font-display font-bold text-lg">
                    {review.year} Nemesis — What Killed Us Most
                  </h3>
                </div>
                <div className="space-y-2">
                  {c.nemesis.map((n, i) => (
                    <div
                      key={`${n.unit}-${n.weapon}-${i}`}
                      className="rounded-xl border border-rose-500/20 bg-stone-950/75 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-stone-100 truncate">
                          <span className="font-mono text-rose-400 mr-2">#{i + 1}</span>
                          {n.unit}
                        </div>
                        <div className="text-[11px] font-mono text-stone-400 truncate">
                          {n.weapon}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-sm text-rose-300 shrink-0">
                        {n.kills} kills
                      </span>
                    </div>
                  ))}
                  {c.nemesis.length === 0 && (
                    <p className="text-xs text-stone-500 py-4 text-center">No enemy kill records.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Top Munitions */}
            {c.weapons.length > 0 && (
              <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-5 space-y-3">
                <h3 className="text-xs font-mono uppercase tracking-wider text-stone-400">
                  Top Munitions Expended
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
                  {c.weapons.map((w) => (
                    <div key={w.raw_weapon} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-mono font-semibold text-stone-200 truncate">
                          {w.weapon}
                        </span>
                        <span className="font-mono text-stone-400 shrink-0 ml-2">
                          {w.shots.toLocaleString()} shots ·{' '}
                          <span className="text-amber-300">{w.kills.toLocaleString()} kills</span>
                        </span>
                      </div>
                      <div className="h-1.5 bg-stone-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 to-rose-400 rounded-full yir-bar-x"
                          style={{ width: `${Math.round((w.shots / maxShots) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <PageFlarePhotos photos={photosFor('combat')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('combat')} />
          </div>
        );
      }

      case 'airframes': {
        const list: YearInReviewAirframeRow[] =
          airframeMetric === 'hours'
            ? stats.airframes.by_hours
            : airframeMetric === 'sorties'
            ? stats.airframes.by_sorties
            : stats.airframes.by_kills;
        const maxAirframeVal = Math.max(
          1,
          ...list.map((a) =>
            airframeMetric === 'hours'
              ? a.flight_hours
              : airframeMetric === 'sorties'
              ? a.sorties
              : a.kills
          )
        );
        const maxTheatreHours = Math.max(1, ...stats.theatres.map((t) => t.flight_hours));

        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400">
                // {chapter.code} · Airframes &amp; Theatres
              </div>
              <h2 className="font-display font-bold text-3xl text-stone-100">
                What We Flew &amp; Where We Deployed
              </h2>
            </div>

            {review.section_settings.taxpayer_bill && stats.taxpayer_bill.total_cost_usd > 0 && (
              <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-950/35 via-stone-950/90 to-rose-950/25 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-1">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5" weight="duotone" />
                    Estimated Taxpayer Bill
                  </div>
                  <div className="font-display font-extrabold text-4xl sm:text-5xl text-amber-300">
                    {formatUsdCompact(stats.taxpayer_bill.total_cost_usd)}
                  </div>
                  <div className="text-xs text-stone-400">
                    Across{' '}
                    <span className="font-mono text-stone-200">
                      {stats.taxpayer_bill.total_aircraft_crashes.toLocaleString()}
                    </span>{' '}
                    crashed aircraft ·{' '}
                    <span className="font-mono text-rose-300">
                      {sum.total_ejections.toLocaleString()}
                    </span>{' '}
                    Martin-Baker ejections
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {stats.taxpayer_bill.top_losses.slice(0, 6).map((loss) => (
                    <div
                      key={loss.slot}
                      className="rounded-xl border border-stone-800 bg-stone-950/75 px-3 py-2 text-xs"
                    >
                      <div className="font-semibold text-stone-200 truncate">{loss.name}</div>
                      <div className="font-mono text-[11px] text-amber-300">
                        {formatUsdCompact(loss.loss_cost_usd)} ({loss.crashes}×)
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Top Airframes */}
              {review.section_settings.airframes && (
                <div className="lg:col-span-2 rounded-2xl border border-stone-800 bg-stone-950/70 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-stone-400">
                      Top Airframes
                    </h3>
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-900 border border-stone-800">
                      {(
                        [
                          { id: 'hours', label: 'Hours' },
                          { id: 'sorties', label: 'Sorties' },
                          { id: 'kills', label: 'Kills' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setAirframeMetric(tab.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            airframeMetric === tab.id
                              ? 'bg-amber-500 text-stone-950 font-bold'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    {list.slice(0, 10).map((af, idx) => {
                      const val =
                        airframeMetric === 'hours'
                          ? af.flight_hours
                          : airframeMetric === 'sorties'
                          ? af.sorties
                          : af.kills;
                      return (
                        <div key={af.slot} className="flex items-center gap-3 text-xs">
                          <span className="w-5 font-mono text-stone-500">#{idx + 1}</span>
                          <span className="w-40 sm:w-48 font-semibold text-stone-200 truncate">
                            {af.name}
                          </span>
                          <div className="flex-1 h-2 bg-stone-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-amber-500 to-sky-400 rounded-full yir-bar-x"
                              style={{ width: `${Math.round((val / maxAirframeVal) * 100)}%` }}
                            />
                          </div>
                          <span className="w-20 text-right font-mono font-bold text-stone-100">
                            {airframeMetric === 'hours'
                              ? `${val.toFixed(1)}h`
                              : val.toLocaleString()}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Theatres */}
              <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-5 space-y-4">
                <h3 className="text-xs font-mono uppercase tracking-wider text-stone-400">
                  Theatres Flown ({stats.theatres.length})
                </h3>
                <div className="space-y-3">
                  {stats.theatres.map((t) => (
                    <div key={t.raw_name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-stone-200 truncate">{t.name}</span>
                        <span className="font-mono text-sky-300 shrink-0 ml-2">
                          {t.flight_hours.toFixed(1)}h
                        </span>
                      </div>
                      <div className="h-2 bg-stone-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-sky-600 to-emerald-400 rounded-full yir-bar-x"
                          style={{
                            width: `${Math.round((t.flight_hours / maxTheatreHours) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <PageFlarePhotos photos={photosFor('airframes')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('airframes')} />
          </div>
        );
      }

      case 'refueling': {
        const ref = stats.refueling;
        const maxTankerStops = Math.max(1, ...ref.tankers.map((t) => t.refuel_stops));
        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-sky-400">
                // {chapter.code} · Tanker Command
              </div>
              <h2 className="font-display font-bold text-3xl text-stone-100">
                Passing Gas at 25,000 Feet
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-sky-500/35 bg-gradient-to-br from-sky-950/35 to-stone-950/90 p-5 space-y-1">
                <div className="text-[11px] font-mono uppercase text-sky-300 flex items-center gap-1.5">
                  <GasPump className="w-4 h-4" weight="duotone" />
                  Fuel Transferred*
                </div>
                <div className="font-display font-extrabold text-4xl text-sky-200">
                  <AnimatedNumber value={ref.total_lbs} suffix=" lbs" />
                </div>
                <div className="text-xs text-stone-400">
                  Across {ref.total_stops.toLocaleString()} total refueling stops (
                  {ref.stops_with_lbs.toLocaleString()} with lbs logged)
                </div>
              </div>

              {ref.biggest_transfer && (
                <div className="md:col-span-2 rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-950/25 to-stone-950/90 p-5 flex flex-col justify-between gap-2">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400">
                    Biggest Single Drink of {review.year}
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <div className="font-display font-extrabold text-3xl text-stone-100">
                        {ref.biggest_transfer.pilot_name}
                      </div>
                      <div className="text-xs text-stone-400 mt-0.5">
                        {ref.biggest_transfer.airframe} off {ref.biggest_transfer.tanker} ·{' '}
                        {ref.biggest_transfer.server_name} · {ref.biggest_transfer.date_label}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-display font-extrabold text-4xl text-amber-300">
                        {ref.biggest_transfer.lbs.toLocaleString()} lbs
                      </div>
                      {ref.biggest_transfer.secs > 0 && (
                        <div className="text-[11px] font-mono text-stone-400">
                          in {ref.biggest_transfer.secs}s on the boom/basket
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-5 space-y-3">
                <h3 className="text-xs font-mono uppercase tracking-wider text-stone-400">
                  Tanker Fleet Breakdown
                </h3>
                <div className="space-y-3">
                  {ref.tankers.map((t) => (
                    <div key={t.tanker} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-mono font-semibold text-stone-200">{t.tanker}</span>
                        <span className="font-mono text-stone-400">
                          {t.refuel_stops.toLocaleString()} stops ·{' '}
                          <span className="text-sky-300">{t.total_lbs.toLocaleString()} lbs</span>
                        </span>
                      </div>
                      <div className="h-2 bg-stone-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 rounded-full yir-bar-x"
                          style={{
                            width: `${Math.round((t.refuel_stops / maxTankerStops) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-5 space-y-3">
                <h3 className="text-xs font-mono uppercase tracking-wider text-stone-400">
                  Top Fuel Hogs
                </h3>
                <div className="space-y-2">
                  {ref.top_pilots.map((p, idx) => (
                    <div
                      key={p.pilot_name}
                      className="rounded-xl border border-stone-800 bg-stone-900/60 px-3.5 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-stone-200">
                        <span className="font-mono text-sky-400 mr-2">#{idx + 1}</span>
                        {p.pilot_name}
                      </span>
                      <span className="font-mono text-stone-400">
                        {p.total_lbs.toLocaleString()} lbs · {p.refuel_stops} stops
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <PageFlarePhotos photos={photosFor('refueling')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('refueling')} />
          </div>
        );
      }

      case 'lso_rso': {
        const lso = stats.lso;
        const rso = stats.rso;
        const maxWire = Math.max(
          1,
          lso.wires['1'],
          lso.wires['2'],
          lso.wires['3'],
          lso.wires['4'],
          lso.wires.none
        );
        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-emerald-400">
                // {chapter.code} · Grading Boards
              </div>
              <h2 className="font-display font-bold text-3xl text-stone-100">
                Carrier &amp; Airfield Precision
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* LSO Greenie Board */}
              <div className="rounded-2xl border border-sky-500/30 bg-stone-950/75 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Anchor className="w-5 h-5 text-sky-400" weight="duotone" />
                    <h3 className="font-display font-bold text-xl text-stone-100">
                      LSO Greenie Board
                    </h3>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-lg text-sky-300">
                      {lso.total_passes} passes
                    </div>
                    <div className="text-[10px] font-mono text-stone-400">
                      AVG {lso.avg_score.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Stylized 4-Wire Arresting Gear Diagram */}
                <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-4 space-y-2.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                    Arresting Wire Distribution (Deck View)
                  </div>
                  {(
                    [
                      { key: '4' as const, label: 'WIRE 4 (Long)', color: 'from-amber-500 to-amber-300' },
                      { key: '3' as const, label: 'WIRE 3 (Target)', color: 'from-emerald-500 to-emerald-300' },
                      { key: '2' as const, label: 'WIRE 2', color: 'from-sky-500 to-sky-300' },
                      { key: '1' as const, label: 'WIRE 1 (Early)', color: 'from-orange-500 to-amber-400' },
                      { key: 'none' as const, label: 'Bolter / Waveoff', color: 'from-rose-600 to-rose-400' },
                    ]
                  ).map((wire) => {
                    const count = lso.wires[wire.key];
                    const pct = lso.total_passes > 0 ? Math.round((count / lso.total_passes) * 100) : 0;
                    return (
                      <div key={wire.key} className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="text-stone-300">{wire.label}</span>
                          <span className="text-stone-200 font-bold">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-stone-950 rounded-full overflow-hidden border border-stone-800">
                          <div
                            className={`h-full bg-gradient-to-r ${wire.color} rounded-full yir-bar-x`}
                            style={{ width: `${Math.round((count / maxWire) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {lso.top_pilots.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-stone-400">
                      Top Carrier Aviators
                    </div>
                    {lso.top_pilots.map((p, i) => (
                      <div
                        key={p.pilot_name}
                        className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-stone-900/60"
                      >
                        <span className="font-semibold text-stone-200">
                          <span className="font-mono text-sky-400 mr-2">#{i + 1}</span>
                          {p.pilot_name}
                        </span>
                        <span className="font-mono text-stone-400">
                          <span className="text-emerald-300 font-bold">
                            {p.avg_score.toFixed(2)}
                          </span>{' '}
                          ({p.passes})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* RSO Airfield Board */}
              <div className="rounded-2xl border border-emerald-500/30 bg-stone-950/75 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ChartBar className="w-5 h-5 text-emerald-400" weight="duotone" />
                    <h3 className="font-display font-bold text-xl text-stone-100">
                      RSO Airfield Board
                    </h3>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-lg text-emerald-300">
                      {rso.total_passes} passes
                    </div>
                    <div className="text-[10px] font-mono text-stone-400">
                      AVG {rso.avg_score.toFixed(2)}
                    </div>
                  </div>
                </div>

                {rso.flight_rules.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {rso.flight_rules.map((fr) => (
                      <span
                        key={fr.label}
                        className="px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-800 font-mono text-[11px] text-stone-200"
                      >
                        {fr.label}: <span className="text-emerald-300 font-bold">{fr.count}</span>
                      </span>
                    ))}
                  </div>
                )}

                {rso.airfields.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-stone-400">
                      Busiest Airfields
                    </div>
                    {rso.airfields.map((af) => (
                      <div
                        key={af.name}
                        className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-stone-900/60"
                      >
                        <span className="text-stone-200 truncate">{af.name}</span>
                        <span className="font-mono text-amber-300 font-bold">{af.count}</span>
                      </div>
                    ))}
                  </div>
                )}

                {rso.top_pilots.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-stone-400">
                      Top Runway Graders
                    </div>
                    {rso.top_pilots.map((p, i) => (
                      <div
                        key={p.pilot_name}
                        className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-stone-900/60"
                      >
                        <span className="font-semibold text-stone-200">
                          <span className="font-mono text-emerald-400 mr-2">#{i + 1}</span>
                          {p.pilot_name}
                        </span>
                        <span className="font-mono text-stone-400">
                          <span className="text-emerald-300 font-bold">
                            {p.avg_score.toFixed(2)}
                          </span>{' '}
                          ({p.passes})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <PageFlarePhotos photos={photosFor('lso_rso')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('lso_rso')} />
          </div>
        );
      }

      case 'superlatives':
        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400">
                // {chapter.code} · Superlatives &amp; Squadrons
              </div>
              <h2 className="font-display font-bold text-3xl text-stone-100">
                {review.year} Standouts &amp; Squadron Rollup
              </h2>
            </div>

            {review.section_settings.superlatives && stats.superlatives.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {stats.superlatives.map((card, i) => {
                  const accent = ACCENT_CLASSES[card.accent] ?? ACCENT_CLASSES.amber;
                  return (
                    <div
                      key={card.title}
                      className={`rounded-2xl border bg-gradient-to-br p-4 space-y-2 yir-fade-up ${accent.border} ${accent.bg}`}
                      style={{ animationDelay: `${i * 55}ms` }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border ${accent.pill}`}
                        >
                          {card.title}
                        </span>
                        <Trophy className={`w-4 h-4 ${accent.text}`} weight="duotone" />
                      </div>
                      <div className="text-[10px] text-stone-400">{card.badge}</div>
                      <div className="font-display font-bold text-lg text-stone-100 truncate">
                        {card.pilot_name}
                      </div>
                      <div className={`font-display font-extrabold text-2xl ${accent.text}`}>
                        {card.value}
                      </div>
                      <div className="text-[11px] text-stone-400 truncate">{card.detail}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {review.section_settings.squadrons && stats.squadrons.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-mono uppercase tracking-wider text-stone-400">
                  Squadron Performance
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {stats.squadrons.map((sq) => (
                    <div
                      key={sq.abbreviation + sq.name}
                      className="rounded-2xl border border-stone-800 bg-stone-950/75 p-4 space-y-3"
                    >
                      <div className="flex items-center gap-3">
                        {sq.image_url ? (
                          <img
                            src={sq.image_url}
                            alt={sq.name}
                            className="w-11 h-11 rounded-xl object-contain bg-stone-900 border border-stone-800 p-1 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center font-mono font-bold text-xs text-amber-300 shrink-0">
                            {sq.abbreviation.slice(0, 4)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-stone-100 truncate">
                            {sq.name}
                          </div>
                          <div className="text-[11px] text-stone-400 truncate">
                            {sq.nickname ? `"${sq.nickname}" · ` : ''}
                            {sq.active_pilots} active pilots
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-stone-800 text-center">
                        <div>
                          <div className="font-mono font-bold text-sm text-sky-300">
                            {sq.flight_hours.toFixed(1)}h
                          </div>
                          <div className="text-[10px] text-stone-500">Hours</div>
                        </div>
                        <div>
                          <div className="font-mono font-bold text-sm text-amber-300">
                            {sq.sorties.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-stone-500">Sorties</div>
                        </div>
                        <div>
                          <div className="font-mono font-bold text-sm text-rose-300">
                            {sq.kills.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-stone-500">Kills</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <PageFlarePhotos photos={photosFor('superlatives')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('superlatives')} />
            <CouncilNotesStrip notes={notesFor('squadrons')} />
          </div>
        );

      case 'taskforce': {
        const tf = stats.taskforce;
        const milestones = [
          { label: 'New Enlistments', value: tf.enlistments, color: 'text-emerald-300' },
          { label: 'Promotions', value: tf.promotions, color: 'text-amber-300' },
          { label: 'Certifications', value: tf.certs_issued, color: 'text-sky-300' },
          { label: 'Awards Issued', value: tf.awards_issued, color: 'text-amber-200' },
          { label: 'Missions Completed', value: tf.missions_completed, color: 'text-emerald-200' },
          { label: 'Op Sorties', value: tf.op_sorties, color: 'text-rose-300' },
          { label: 'Training Sorties', value: tf.training_sorties, color: 'text-sky-200' },
          { label: 'Flight Plans Filed', value: tf.flight_plans, color: 'text-stone-100' },
          { label: 'Logistics Deliveries', value: tf.logistics_deliveries, color: 'text-amber-300' },
        ];
        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400">
                // {chapter.code} · Task Force Milestones
              </div>
              <h2 className="font-display font-bold text-3xl text-stone-100">
                Growth, Campaigns &amp; Highlights
              </h2>
            </div>

            {review.section_settings.taskforce && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {milestones.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-2xl border border-stone-800 bg-stone-950/75 p-4 text-center"
                    >
                      <div className={`font-display font-extrabold text-3xl ${m.color}`}>
                        <AnimatedNumber value={m.value} />
                      </div>
                      <div className="text-[11px] text-stone-400 mt-1">{m.label}</div>
                    </div>
                  ))}
                </div>

                {tf.campaigns.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-stone-400">
                      {review.year} Campaigns
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {tf.campaigns.map((camp) => (
                        <div
                          key={camp.name}
                          className="rounded-xl border border-stone-800 bg-stone-950/70 px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-display font-bold text-sm text-stone-100 truncate">
                              {camp.name}
                            </div>
                            <div className="text-[11px] text-stone-400">
                              {camp.era || 'Modern'}
                              {camp.started_label ? ` · Started ${camp.started_label}` : ''}
                              {camp.ended_label ? ` · Ended ${camp.ended_label}` : ''}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border shrink-0 ${
                              camp.status === 'completed'
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            {camp.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(tf.top_awards.length > 0 || tf.top_certs.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {tf.top_awards.length > 0 && (
                      <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-2">
                        <div className="text-[10px] font-mono uppercase text-stone-400">
                          Most Awarded Medals
                        </div>
                        {tf.top_awards.map((a) => (
                          <div key={a.name} className="flex justify-between text-xs">
                            <span className="text-stone-200 truncate">{a.name}</span>
                            <span className="font-mono text-amber-300 font-bold">{a.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {tf.top_certs.length > 0 && (
                      <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-2">
                        <div className="text-[10px] font-mono uppercase text-stone-400">
                          Top Qualifications Earned
                        </div>
                        {tf.top_certs.map((c) => (
                          <div key={c.name} className="flex justify-between text-xs">
                            <span className="text-stone-200 truncate">{c.name}</span>
                            <span className="font-mono text-sky-300 font-bold">{c.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <PageFlarePhotos photos={photosFor('taskforce')} onOpenPhoto={openCustomPhotoLightbox} />
            <CouncilNotesStrip notes={notesFor('taskforce')} />
            {review.section_settings.council_highlights && (
              <CouncilNotesStrip notes={notesFor('general')} />
            )}
          </div>
        );
      }

      case 'gallery':
        return (
          <div className="rounded-3xl border border-stone-800 bg-stone-900/85 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400">
                  // {chapter.code} · Visual Archive
                </div>
                <h2 className="font-display font-bold text-3xl text-stone-100">
                  {review.year} Captured Moments
                </h2>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-stone-400">
                <Images className="w-4 h-4 text-amber-400" />
                {galleryItems.length} photos
              </div>
            </div>

            {galleryItems.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {galleryItems.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="group relative aspect-video rounded-2xl overflow-hidden border border-stone-800 bg-stone-950 hover:border-amber-500/50 transition-all text-left"
                  >
                    <img
                      src={item.image_url}
                      alt={item.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-2.5">
                      <div className="text-xs font-semibold text-stone-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-[10px] text-stone-300 truncate">
                        {item.credit}
                        {item.theatre ? ` · ${item.theatre}` : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-stone-800 bg-stone-950/60 p-8 text-center text-sm text-stone-400">
                No screenshots archived for {review.year} yet.
              </div>
            )}

            {/* Closing Sign-Off */}
            <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-950/30 via-stone-950/90 to-stone-950/90 p-6 text-center space-y-4">
              {review.outro_markdown && (
                <div className="max-w-2xl mx-auto text-sm text-stone-200">
                  <MarkdownViewer content={review.outro_markdown} />
                </div>
              )}
              <div className="font-display font-extrabold text-2xl sm:text-3xl text-amber-300 tracking-wide">
                SEE YOU IN THE SKIES OF {review.year + 1}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {mode === 'walkthrough' && (
                  <button
                    type="button"
                    onClick={() => goToSlide(0)}
                    className="px-4 py-2 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <ArrowsClockwise className="w-3.5 h-3.5" />
                    Replay Walkthrough
                  </button>
                )}
                <ShareLinkButton
                  target={{ type: 'year_in_review', year: review.year }}
                  label="Copy In-App Link"
                />
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  if (isLoading && !review) {
    return (
      <div className="max-w-5xl mx-auto py-16 text-center space-y-3">
        <Sparkle className="w-8 h-8 text-amber-400 animate-pulse mx-auto" weight="duotone" />
        <p className="text-sm text-stone-400">Assembling your Year in Review telemetry...</p>
      </div>
    );
  }

  if (error || !review) {
    return (
      <div className="max-w-xl mx-auto mt-16 rounded-3xl border border-stone-800 bg-stone-900/90 p-8 text-center space-y-4">
        <WarningCircle className="w-10 h-10 text-amber-400 mx-auto" weight="duotone" />
        <h2 className="font-display font-bold text-xl text-stone-100">Year in Review Unavailable</h2>
        <p className="text-sm text-stone-400">
          {error || 'No Year in Review edition is currently visible.'}
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs"
        >
          Return Home
        </button>
      </div>
    );
  }

  const activeChapter = chapters[clampedSlide];
  const progressPct =
    chapters.length > 1 ? Math.round(((clampedSlide + 1) / chapters.length) * 100) : 100;

  return (
    <div className="max-w-[1440px] mx-auto space-y-4 pb-10">
      {/* Sticky Top Control Bar */}
      <div className="rounded-2xl border border-stone-800 bg-stone-950/90 backdrop-blur px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {availableYears.length > 1 ? (
            <select
              value={review.year}
              onChange={(e) => {
                const yr = Number(e.target.value);
                setSelectedYearInReviewYear(yr);
                setActiveYear(yr);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 font-mono font-bold text-xs text-amber-300 focus:outline-none focus:border-amber-500"
            >
              {availableYears.map((y) => (
                <option key={y.year} value={y.year}>
                  {y.year}
                </option>
              ))}
            </select>
          ) : (
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 font-mono font-bold text-xs text-amber-300">
              {review.year}
            </span>
          )}

          {canEdit && (
            <span
              className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                review.is_visible
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-stone-800 border-stone-700 text-stone-400'
              }`}
            >
              {review.is_visible ? (
                <>
                  <Eye className="w-3 h-3" /> Live
                </>
              ) : (
                <>
                  <EyeSlash className="w-3 h-3" /> Hidden Draft
                </>
              )}
            </span>
          )}

          {mode === 'walkthrough' && activeChapter && (
            <span className="hidden md:inline text-xs font-mono text-stone-400 truncate">
              {activeChapter.code} · {activeChapter.title}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-900 border border-stone-800">
            <button
              type="button"
              onClick={() => setMode('walkthrough')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                mode === 'walkthrough'
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <Slideshow className="w-3.5 h-3.5" />
              Walkthrough
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                setMode('scroll');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                mode === 'scroll'
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Full Report
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setIsAutoPlaying(false);
                  setMode('studio');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                  mode === 'studio'
                    ? 'bg-amber-500 text-stone-950 font-bold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <NotePencil className="w-3.5 h-3.5" />
                Council Studio
              </button>
            )}
          </div>

          {canToggleVisibility && (
            <button
              type="button"
              onClick={() => setActiveTab('admin_year_in_review')}
              className="px-2.5 py-1.5 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-300 text-xs font-semibold"
              title="Open Super Admin visibility controls"
            >
              Visibility
            </button>
          )}

          <ShareLinkButton target={{ type: 'year_in_review', year: review.year }} label="Share" />
        </div>
      </div>

      {!review.stats.dcs_available && mode !== 'studio' && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>
            DCSServerBot statistics database is temporarily unreachable. Showing Task Force portal
            records and Council content.
          </span>
        </div>
      )}

      {/* Mode Content */}
      {mode === 'studio' && canEdit ? (
        <YearInReviewCouncilEditor
          baseUrl={baseUrl}
          token={token}
          review={review}
          onUpdated={(next) => {
            setReview(next);
            void refreshYearInReviewVisibility();
          }}
        />
      ) : mode === 'walkthrough' ? (
        <div className="space-y-4">
          {/* Progress Bar + Waypoints */}
          <div className="space-y-2">
            <div className="h-1 bg-stone-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {chapters.map((ch, idx) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setIsAutoPlaying(false);
                    goToSlide(idx);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all ${
                    idx === clampedSlide
                      ? 'bg-amber-500/20 border border-amber-500/50 text-amber-300 font-bold'
                      : idx < clampedSlide
                      ? 'bg-stone-900 border border-stone-700 text-stone-300 hover:text-stone-100'
                      : 'bg-stone-950 border border-stone-800/80 text-stone-500 hover:text-stone-300'
                  }`}
                >
                  {ch.shortLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Animated Slide Stage */}
          <div
            key={`${review.year}-${activeChapter?.id}`}
            className={slideDirection === 'next' ? 'yir-slide-next' : 'yir-slide-prev'}
          >
            {activeChapter && renderChapter(activeChapter)}
          </div>

          {/* Bottom Walkthrough Transport Controls */}
          <div className="relative overflow-hidden rounded-2xl border border-stone-800 bg-stone-950/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            {isAutoPlaying && (
              <div
                key={`ap-progress-${clampedSlide}-${autoPlaySeconds}`}
                className="pointer-events-none absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-amber-500 to-amber-300 yir-autoplay-bar"
                style={{ animationDuration: `${autoPlaySeconds}s` }}
              />
            )}

            <button
              type="button"
              disabled={clampedSlide === 0}
              onClick={() => {
                setIsAutoPlaying(false);
                goToSlide(clampedSlide - 1);
              }}
              className="px-4 py-2 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-35"
            >
              <CaretLeft className="w-4 h-4" weight="bold" />
              Previous
            </button>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setIsAutoPlaying((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                  isAutoPlaying
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'bg-stone-900 border-stone-700 text-stone-300 hover:text-stone-100'
                }`}
              >
                {isAutoPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" weight="fill" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" weight="fill" /> Auto-Play
                  </>
                )}
              </button>

              <div
                className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-stone-800 bg-stone-900/80"
                title="Adjust time per slide (3s–60s)"
              >
                <button
                  type="button"
                  disabled={autoPlaySeconds <= MIN_AUTOPLAY_SECONDS}
                  onClick={() => updateAutoPlaySeconds(autoPlaySeconds - 1)}
                  className="w-5 h-5 rounded-md bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center justify-center disabled:opacity-35"
                  aria-label="Decrease slide duration"
                >
                  −
                </button>
                <input
                  type="range"
                  min={MIN_AUTOPLAY_SECONDS}
                  max={MAX_AUTOPLAY_SECONDS}
                  step={1}
                  value={autoPlaySeconds}
                  onChange={(e) => updateAutoPlaySeconds(Number(e.target.value))}
                  className="w-20 sm:w-24 accent-amber-500 cursor-pointer"
                  aria-label="Seconds per slide"
                />
                <button
                  type="button"
                  disabled={autoPlaySeconds >= MAX_AUTOPLAY_SECONDS}
                  onClick={() => updateAutoPlaySeconds(autoPlaySeconds + 1)}
                  className="w-5 h-5 rounded-md bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center justify-center disabled:opacity-35"
                  aria-label="Increase slide duration"
                >
                  +
                </button>
                <input
                  type="number"
                  min={MIN_AUTOPLAY_SECONDS}
                  max={MAX_AUTOPLAY_SECONDS}
                  value={autoPlaySeconds}
                  onChange={(e) => updateAutoPlaySeconds(Number(e.target.value))}
                  className="w-10 px-1 py-0.5 rounded bg-stone-950 border border-stone-700 text-center font-mono text-[11px] font-bold text-amber-300 focus:outline-none focus:border-amber-500"
                  aria-label="Exact seconds per slide"
                />
                <span className="font-mono text-[10px] text-stone-400 pr-0.5">s/slide</span>
              </div>

              <span className="font-mono text-xs text-stone-400">
                {clampedSlide + 1} / {chapters.length}
              </span>
            </div>

            <button
              type="button"
              disabled={clampedSlide >= chapters.length - 1}
              onClick={() => {
                setIsAutoPlaying(false);
                goToSlide(clampedSlide + 1);
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-35"
            >
              Next
              <CaretRight className="w-4 h-4" weight="bold" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {chapters.map((ch) => (
            <div key={ch.id} className="yir-fade-up">
              {renderChapter(ch)}
            </div>
          ))}
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {lightboxIndex !== null && galleryItems[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="relative max-w-5xl w-full rounded-2xl border border-stone-800 bg-stone-950 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              className="absolute top-3 right-3 z-10 p-2 rounded-xl bg-black/75 border border-stone-700 text-stone-200 hover:text-amber-300"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={galleryItems[lightboxIndex].image_url}
              alt={galleryItems[lightboxIndex].title}
              className="w-full max-h-[75vh] object-contain bg-black"
            />
            <div className="p-4 flex items-center justify-between gap-4 border-t border-stone-800">
              <div className="min-w-0">
                <div className="font-display font-bold text-base text-stone-100 truncate">
                  {galleryItems[lightboxIndex].title}
                </div>
                <div className="text-xs text-stone-400">
                  {galleryItems[lightboxIndex].credit}
                  {galleryItems[lightboxIndex].theatre
                    ? ` · ${galleryItems[lightboxIndex].theatre}`
                    : ''}
                  {galleryItems[lightboxIndex].caption
                    ? ` — ${galleryItems[lightboxIndex].caption}`
                    : ''}
                </div>
              </div>
              {galleryItems.length > 1 && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex - 1 + galleryItems.length) % galleryItems.length
                      )
                    }
                    className="p-2 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200"
                  >
                    <CaretLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % galleryItems.length)}
                    className="p-2 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200"
                  >
                    <CaretRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
