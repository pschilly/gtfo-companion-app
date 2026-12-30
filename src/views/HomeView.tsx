import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowCounterClockwise,
  ArrowRight,
  ArrowsClockwise,
  ArrowsOut,
  Camera,
  CameraPlus,
  CaretLeft,
  CaretRight,
  Check,
  CloudCheck,
  DotsSixVertical,
  EyeSlash,
  ListChecks,
  Plus,
  Scales,
  Shuffle,
  SlidersHorizontal,
  SquaresFour,
  X,
} from '@phosphor-icons/react';
import { HeroImageSubmitModal } from '../components/HeroImageSubmitModal';
import { SortieCheckInBanner } from '../components/SortieCheckInBanner';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { GTFO_GRADE_META } from '../data/portalData';
import { fetchHeroImagesWithMeta, HeroImageItem } from '../services/heroService';
import { HOME_WIDGET_CATALOG } from '../services/homeLayoutService';
import { CompanionSectionKey, HomeWidgetColSpan, HomeWidgetId, HomeWidgetItem } from '../types';
import {
  arrangeRandomizedHeroImages,
  getLastHeroImageId,
  getRecentHeroImageIds,
  recordViewedHeroImage,
  resetRecentHeroImageIds,
  shuffleHeroImagesAvoidingFirst,
} from '../utils/heroRandomizer';
import { getWidgetIcon, HomeWidgetRenderer } from './widgets';

const COL_SPAN_CLASS: Record<HomeWidgetColSpan, string> = {
  4: 'lg:col-span-4',
  6: 'lg:col-span-6',
  8: 'lg:col-span-8',
  12: 'lg:col-span-12',
};

const COL_SPAN_OPTIONS: { span: HomeWidgetColSpan; label: string }[] = [
  { span: 4, label: '1/3' },
  { span: 6, label: '1/2' },
  { span: 8, label: '2/3' },
  { span: 12, label: 'Full' },
];

const WIDGET_SECTION_MAP: Partial<Record<HomeWidgetId, CompanionSectionKey>> = {
  task_force_news: 'news',
  upcoming_sorties: 'calendar',
  filed_flight_plans: 'atc',
  my_flight_plans: 'atc',
  pinned_campaign: 'campaigns',
  tracked_qualifications: 'qualifications',
};

export const HomeView: React.FC = () => {
  const {
    memberProfile,
    setActiveTab,
    canViewSection,
    checklistSummary,
    activeElectionSummary,
    userSession,
    settings,
    permissions,
    refreshPendingHeroImagesCount,
    openMyHeroSubmissionsRequested,
    setOpenMyHeroSubmissionsRequested,
    homeLayout,
    updateHomeLayout,
    resetHomeLayout,
    isSyncingHomeLayout,
  } = useApp();

  // Hero gallery images
  const [heroImages, setHeroImages] = useState<HeroImageItem[]>([]);
  const [totalHeroImages, setTotalHeroImages] = useState(0);
  const [isShufflingHero, setIsShufflingHero] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isSpotlightLightboxOpen, setIsSpotlightLightboxOpen] = useState(false);
  const [isSubmitHeroModalOpen, setIsSubmitHeroModalOpen] = useState(false);
  const [heroModalInitialTab, setHeroModalInitialTab] = useState<'submit' | 'mine'>('submit');
  const heroFetchSeqRef = useRef(0);
  const currentHeroIdRef = useRef<number | null>(null);

  const canSubmitHero = Boolean(permissions.crud.hero_images?.can_submit);
  const canApproveHero = Boolean(
    permissions.crud.hero_images?.can_manage && permissions.crud.hero_images?.can_approve
  );
  const portalBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  // Home customization state
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draggedWidgetId, setDraggedWidgetId] = useState<HomeWidgetId | null>(null);
  const [dragOverWidgetId, setDragOverWidgetId] = useState<HomeWidgetId | null>(null);
  const [dragPointer, setDragPointer] = useState<{ x: number; y: number } | null>(null);
  const dragStartRef = useRef<{
    widgetId: HomeWidgetId;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const dragOverWidgetIdRef = useRef<HomeWidgetId | null>(null);
  const handleDropWidgetRef = useRef<(fromId: HomeWidgetId, targetId: HomeWidgetId) => void>(
    () => {}
  );

  const loadHeroImages = useCallback(
    async (opts?: { avoidId?: number | null; showSpinner?: boolean }) => {
      const seq = heroFetchSeqRef.current + 1;
      heroFetchSeqRef.current = seq;
      if (opts?.showSpinner) {
        setIsShufflingHero(true);
      }

      try {
        const recentIds = getRecentHeroImageIds();
        const avoidId = opts?.avoidId ?? getLastHeroImageId();
        const res = await fetchHeroImagesWithMeta(portalBaseUrl, userSession?.accessToken, {
          randomize: true,
          excludeIds: recentIds,
        });

        if (seq !== heroFetchSeqRef.current) return;

        if (res.images.length > 0) {
          const recentSet = new Set(recentIds);
          const allReturnedSeen = res.images.every((img) => recentSet.has(img.id));
          if (
            (res.totalAvailable > 0 && recentIds.length >= res.totalAvailable) ||
            allReturnedSeen
          ) {
            resetRecentHeroImageIds(avoidId);
          }

          const arranged = arrangeRandomizedHeroImages(res.images, recentIds, avoidId);
          setHeroImages(arranged);
          setTotalHeroImages(Math.max(res.totalAvailable, arranged.length));
          setActiveSlide(0);
        }
      } catch {
        // ignore transient network errors
      } finally {
        if (seq === heroFetchSeqRef.current) {
          setIsShufflingHero(false);
        }
      }
    },
    [portalBaseUrl, userSession?.accessToken]
  );

  const reloadHeroImages = useCallback(async () => {
    await loadHeroImages({ avoidId: currentHeroIdRef.current });
  }, [loadHeroImages]);

  useEffect(() => {
    void loadHeroImages();
    return () => {
      heroFetchSeqRef.current += 1;
    };
  }, [loadHeroImages]);

  useEffect(() => {
    if (!openMyHeroSubmissionsRequested) return;
    if (canSubmitHero) {
      setHeroModalInitialTab('mine');
      setIsSubmitHeroModalOpen(true);
    }
    setOpenMyHeroSubmissionsRequested(false);
  }, [canSubmitHero, openMyHeroSubmissionsRequested, setOpenMyHeroSubmissionsRequested]);

  const handleShuffleHeroImages = useCallback(() => {
    if (isShufflingHero || (heroImages.length <= 1 && totalHeroImages <= 1)) return;
    if (totalHeroImages > heroImages.length) {
      void loadHeroImages({ avoidId: currentHeroIdRef.current, showSpinner: true });
    } else {
      setHeroImages((prev) => shuffleHeroImagesAvoidingFirst(prev, currentHeroIdRef.current));
      setActiveSlide(0);
    }
  }, [heroImages.length, isShufflingHero, loadHeroImages, totalHeroImages]);

  // Auto-advance hero slides every 20 seconds if multiple (paused while lightbox is open)
  useEffect(() => {
    if (heroImages.length <= 1 || isSpotlightLightboxOpen) return;
    const timer = setTimeout(() => {
      if (activeSlide < heroImages.length - 1) {
        setActiveSlide((prev) => prev + 1);
      } else if (totalHeroImages > heroImages.length) {
        void loadHeroImages({ avoidId: currentHeroIdRef.current });
      } else {
        setHeroImages((prev) => shuffleHeroImagesAvoidingFirst(prev, currentHeroIdRef.current));
        setActiveSlide(0);
      }
    }, 20000);
    return () => clearTimeout(timer);
  }, [heroImages.length, activeSlide, isSpotlightLightboxOpen, loadHeroImages, totalHeroImages]);

  // Keyboard navigation while hero spotlight lightbox is open
  useEffect(() => {
    if (!isSpotlightLightboxOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSpotlightLightboxOpen(false);
      } else if (e.key === 'ArrowLeft' && heroImages.length > 1) {
        setActiveSlide((prev) => (prev - 1 + heroImages.length) % heroImages.length);
      } else if (e.key === 'ArrowRight' && heroImages.length > 1) {
        setActiveSlide((prev) => (prev + 1) % heroImages.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSpotlightLightboxOpen, heroImages.length]);

  const currentGradeMeta = GTFO_GRADE_META[memberProfile.grade] || GTFO_GRADE_META.G1;

  const currentHero = heroImages.length > 0 ? heroImages[activeSlide] : null;

  useEffect(() => {
    currentHeroIdRef.current = currentHero?.id ?? null;
    if (currentHero?.id != null) {
      recordViewedHeroImage(currentHero.id);
    }
  }, [currentHero?.id]);

  const handleSpotlightBannerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentHero) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    setIsSpotlightLightboxOpen(true);
  };

  // Ordered widgets from preferences
  const orderedWidgets = useMemo(() => {
    return [...homeLayout.widgets].sort((a, b) => a.order - b.order);
  }, [homeLayout.widgets]);

  const permittedWidgetCatalog = useMemo(() => {
    return HOME_WIDGET_CATALOG.filter((entry) => {
      const section = WIDGET_SECTION_MAP[entry.id];
      return !section || canViewSection(section);
    });
  }, [canViewSection]);

  const enabledWidgets = useMemo(() => {
    return orderedWidgets.filter((w) => {
      if (!w.enabled) return false;
      const section = WIDGET_SECTION_MAP[w.id];
      return !section || canViewSection(section);
    });
  }, [canViewSection, orderedWidgets]);

  const catalogById = useMemo(() => {
    return new Map(HOME_WIDGET_CATALOG.map((c) => [c.id, c]));
  }, []);

  // Layout mutation helpers
  const handleToggleWidget = (id: HomeWidgetId) => {
    const nextWidgets: HomeWidgetItem[] = orderedWidgets.map((w) =>
      w.id === id ? { ...w, enabled: !w.enabled } : w
    );
    updateHomeLayout(nextWidgets);
  };

  const handleSetColSpan = (id: HomeWidgetId, colSpan: HomeWidgetColSpan) => {
    const nextWidgets: HomeWidgetItem[] = orderedWidgets.map((w) =>
      w.id === id ? { ...w, colSpan } : w
    );
    updateHomeLayout(nextWidgets);
  };

  const handleMoveWidget = (id: HomeWidgetId, direction: -1 | 1) => {
    const enabled = [...enabledWidgets];
    const currentIdx = enabled.findIndex((w) => w.id === id);
    if (currentIdx === -1) return;
    const targetIdx = currentIdx + direction;
    if (targetIdx < 0 || targetIdx >= enabled.length) return;

    const [moved] = enabled.splice(currentIdx, 1);
    enabled.splice(targetIdx, 0, moved);

    const disabled = orderedWidgets.filter((w) => !w.enabled);
    updateHomeLayout([...enabled, ...disabled]);
  };

  const handleDropWidget = (fromId: HomeWidgetId, targetId: HomeWidgetId) => {
    if (!fromId || fromId === targetId) {
      dragOverWidgetIdRef.current = null;
      setDraggedWidgetId(null);
      setDragOverWidgetId(null);
      setDragPointer(null);
      return;
    }

    const enabled = [...enabledWidgets];
    const fromIdx = enabled.findIndex((w) => w.id === fromId);
    const toIdx = enabled.findIndex((w) => w.id === targetId);
    if (fromIdx === -1 || toIdx === -1) {
      dragOverWidgetIdRef.current = null;
      setDraggedWidgetId(null);
      setDragOverWidgetId(null);
      setDragPointer(null);
      return;
    }

    const [moved] = enabled.splice(fromIdx, 1);
    enabled.splice(toIdx, 0, moved);

    const disabled = orderedWidgets.filter((w) => !w.enabled);
    updateHomeLayout([...enabled, ...disabled]);
    dragOverWidgetIdRef.current = null;
    setDraggedWidgetId(null);
    setDragOverWidgetId(null);
    setDragPointer(null);
  };

  handleDropWidgetRef.current = handleDropWidget;

  useEffect(() => {
    const clearDragState = () => {
      dragStartRef.current = null;
      dragOverWidgetIdRef.current = null;
      setDraggedWidgetId(null);
      setDragOverWidgetId(null);
      setDragPointer(null);
    };

    if (!isCustomizing) {
      clearDragState();
      return;
    }

    const resolveWidgetIdAtPoint = (clientX: number, clientY: number): HomeWidgetId | null => {
      const target = document.elementFromPoint(clientX, clientY);
      const card = target?.closest('[data-home-widget-id]') as HTMLElement | null;
      const widgetId = card?.getAttribute('data-home-widget-id');
      return widgetId ? (widgetId as HomeWidgetId) : null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const state = dragStartRef.current;
      if (!state) return;

      if (!state.active) {
        if (Math.hypot(e.clientX - state.startX, e.clientY - state.startY) < 4) {
          return;
        }
        state.active = true;
        setDraggedWidgetId(state.widgetId);
        window.getSelection()?.removeAllRanges();
      }

      setDragPointer({ x: e.clientX, y: e.clientY });

      const mainEl = document.querySelector('main');
      if (mainEl) {
        const rect = mainEl.getBoundingClientRect();
        const edgeThreshold = 72;
        if (e.clientY < rect.top + edgeThreshold) {
          mainEl.scrollTop -= 12;
        } else if (e.clientY > rect.bottom - edgeThreshold) {
          mainEl.scrollTop += 12;
        }
      }

      const hoveredId = resolveWidgetIdAtPoint(e.clientX, e.clientY);
      const nextOverId = hoveredId && hoveredId !== state.widgetId ? hoveredId : null;
      if (dragOverWidgetIdRef.current !== nextOverId) {
        dragOverWidgetIdRef.current = nextOverId;
        setDragOverWidgetId(nextOverId);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const state = dragStartRef.current;
      if (!state) return;

      if (state.active) {
        const pointTargetId = resolveWidgetIdAtPoint(e.clientX, e.clientY);
        const targetId =
          (pointTargetId && pointTargetId !== state.widgetId ? pointTargetId : null) ??
          dragOverWidgetIdRef.current;
        if (targetId && targetId !== state.widgetId) {
          dragStartRef.current = null;
          handleDropWidgetRef.current(state.widgetId, targetId);
          return;
        }
        clearDragState();
        return;
      }

      dragStartRef.current = null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearDragState();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', clearDragState);
    window.addEventListener('blur', clearDragState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', clearDragState);
      window.removeEventListener('blur', clearDragState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCustomizing]);

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    widgetId: HomeWidgetId
  ) => {
    if (!isCustomizing || e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-no-widget-drag]')) {
      return;
    }

    if (target?.closest('[data-widget-drag-handle]')) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      dragStartRef.current = {
        widgetId,
        startX: e.clientX,
        startY: e.clientY,
        active: true,
      };
      setDraggedWidgetId(widgetId);
      setDragPointer({ x: e.clientX, y: e.clientY });
      return;
    }

    dragStartRef.current = {
      widgetId,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
    };
  };

  return (
    <div className="space-y-8 pb-10 w-full max-w-[2400px] mx-auto">
      {/* WELCOME BACK & HERO SPOTLIGHT BANNER */}
      <div className="hero-spotlight-layout w-full">
        <div
          onClick={handleSpotlightBannerClick}
          className={`relative rounded-3xl overflow-hidden border border-stone-800 bg-stone-950 shadow-2xl w-full flex flex-col justify-between group ${
            heroImages.length > 0
              ? 'hero-spotlight-banner cursor-zoom-in'
              : 'min-h-[220px] sm:min-h-[260px]'
          }`}
        >
          {/* Background Hero Images (if available) with smooth opacity crossfade */}
          {heroImages.length > 0 ? (
            <>
              {heroImages.map((hero, idx) => (
                <img
                  key={hero.id}
                  src={hero.image_url}
                  alt={hero.title}
                  className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-1000 ease-in-out select-none ${
                    idx === activeSlide ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                />
              ))}
              {/* Subtle edge scrims for text legibility without darkening the showcase center */}
              <div className="absolute inset-x-0 top-0 h-24 sm:h-32 bg-gradient-to-b from-stone-950/65 via-stone-950/25 to-transparent pointer-events-none" />
              <div className="absolute inset-x-0 bottom-0 h-24 sm:h-28 bg-gradient-to-t from-stone-950/75 via-stone-950/25 to-transparent pointer-events-none" />
            </>
          ) : (
            <>
              {/* Ambient glows when no hero image is present */}
              <div className="absolute -top-32 -left-28 w-[450px] h-[450px] rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-32 -right-28 w-[450px] h-[450px] rounded-full bg-red-500/10 blur-3xl pointer-events-none" />
            </>
          )}

          {/* Top Section: Always shows "Welcome back" */}
          <div className="relative z-10 p-4 sm:p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-stone-100 leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                Welcome back,{' '}
                <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent">
                  {memberProfile.callsign || 'Pilot'}
                </span>
              </h1>
            </div>
          </div>

          {/* Bottom Section: Discreet, tasteful Hero Photo Credit Bar & Navigation/Submission Controls */}
          {(currentHero || canSubmitHero) && (
            <div className="relative z-10 p-3 sm:p-5 pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {currentHero ? (
                <div className="flex flex-wrap items-center gap-2 bg-stone-950/80 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-stone-800/80 shadow-lg text-xs">
                  <span className="inline-flex items-center gap-1 text-amber-400 text-[11px] uppercase font-bold tracking-wider">
                    <Camera className="w-3.5 h-3.5" />
                    Spotlight
                  </span>
                  {currentHero.caption && (
                    <>
                      <span className="text-stone-600 hidden md:inline">•</span>
                      <span className="text-stone-400 hidden md:inline text-xs max-w-xs truncate">
                        {currentHero.caption}
                      </span>
                    </>
                  )}
                  <span className="text-stone-600">•</span>
                  <span className="text-stone-400 text-xs">
                    Shot by{' '}
                    <strong className="text-amber-300 font-semibold">{currentHero.credit}</strong>
                  </span>
                </div>
              ) : (
                <div />
              )}

              {/* Slide Navigation Dots, Arrows, Fullscreen Expand & Submit Trigger */}
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                {currentHero && heroImages.length > 1 && (
                  <>
                    <div className="flex items-center gap-1 bg-stone-950/80 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-stone-800/80 shadow-lg">
                      {heroImages.map((_, idx) => (
                        <button
                          type="button"
                          key={idx}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveSlide(idx);
                          }}
                          className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                            activeSlide === idx
                              ? 'w-5 bg-amber-400'
                              : 'w-1.5 bg-stone-600 hover:bg-stone-400'
                          }`}
                          title={`Slide ${idx + 1}`}
                          aria-label={`Go to slide ${idx + 1}`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveSlide(
                            (prev) => (prev - 1 + heroImages.length) % heroImages.length
                          );
                        }}
                        className="w-7 h-7 rounded-full bg-stone-950/80 hover:bg-stone-900 text-stone-300 border border-stone-800/80 flex items-center justify-center transition backdrop-blur-md shadow-lg cursor-pointer"
                        title="Previous Slide"
                        aria-label="Previous slide"
                      >
                        <CaretLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveSlide((prev) => (prev + 1) % heroImages.length);
                        }}
                        className="w-7 h-7 rounded-full bg-stone-950/80 hover:bg-stone-900 text-stone-300 border border-stone-800/80 flex items-center justify-center transition backdrop-blur-md shadow-lg cursor-pointer"
                        title="Next Slide"
                        aria-label="Next slide"
                      >
                        <CaretRight className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}

                {currentHero && (heroImages.length > 1 || totalHeroImages > 1) && (
                  <button
                    type="button"
                    disabled={isShufflingHero}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleShuffleHeroImages();
                    }}
                    className="w-7 h-7 rounded-full bg-stone-950/80 hover:bg-stone-900 text-stone-300 hover:text-amber-300 border border-stone-800/80 flex items-center justify-center transition backdrop-blur-md shadow-lg cursor-pointer disabled:opacity-50"
                    title="Shuffle Spotlight Photos"
                    aria-label="Shuffle spotlight photos"
                  >
                    <Shuffle className={`w-3.5 h-3.5 ${isShufflingHero ? 'animate-spin' : ''}`} />
                  </button>
                )}

                {currentHero && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsSpotlightLightboxOpen(true);
                    }}
                    className="w-7 h-7 rounded-full bg-stone-950/80 hover:bg-stone-900 text-stone-300 hover:text-amber-300 border border-stone-800/80 flex items-center justify-center transition backdrop-blur-md shadow-lg cursor-pointer"
                    title="View Full Image"
                    aria-label="View full spotlight image"
                  >
                    <ArrowsOut className="w-3.5 h-3.5" />
                  </button>
                )}

                {canSubmitHero && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHeroModalInitialTab('submit');
                      setIsSubmitHeroModalOpen(true);
                    }}
                    className="h-7 px-3 rounded-full bg-stone-950/85 hover:bg-stone-900 text-stone-200 hover:text-amber-300 border border-stone-800/90 hover:border-amber-500/45 flex items-center gap-1.5 text-[11px] font-semibold transition backdrop-blur-md shadow-lg cursor-pointer"
                    title="Submit a screenshot for the Hero Spotlight"
                    aria-label="Submit a Hero Spotlight screenshot"
                  >
                    <CameraPlus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Submit</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 24-HOUR SORTIE CHECK-IN ALERT BANNER */}
      <SortieCheckInBanner />

      {/* PENDING ONBOARDING ACTION NOTIFICATION (If incomplete) */}
      {!checklistSummary.allComplete && (
        <div
          onClick={() => setActiveTab('checklist')}
          className="relative rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-amber-500/15 via-stone-900/95 to-stone-900/90 border border-amber-500/40 shadow-xl hover:border-amber-400 cursor-pointer transition-all group flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-md shadow-amber-500/10">
              <ListChecks className="w-5 h-5 text-amber-400" />
            </div>

            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-bold text-stone-100 text-base">
                  Member Readiness: Action Required
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-bold uppercase tracking-wide border border-amber-500/30 tabular-nums">
                  {checklistSummary.pendingCount} Item
                  {checklistSummary.pendingCount === 1 ? '' : 's'} Pending
                </span>
              </div>
              <p className="text-xs text-stone-300">
                You have {checklistSummary.pendingCount} incomplete onboarding step
                {checklistSummary.pendingCount === 1 ? '' : 's'}. Review required flight mods,
                liveries, DCS callsign tag, and bot linkage.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab('checklist');
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-500/20 group-hover:translate-x-0.5"
            >
              <span>View Checklist</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE ELECTION NOTICE BANNER */}
      {canViewSection('elections') &&
        activeElectionSummary &&
        (activeElectionSummary.status === 'nominations_open' ||
          activeElectionSummary.status === 'voting_open' ||
          (activeElectionSummary.status === 'concluded' &&
            activeElectionSummary.concluded_at &&
            Date.now() - new Date(activeElectionSummary.concluded_at).getTime() <=
              14 * 24 * 60 * 60 * 1000)) && (
          <div
            onClick={() => setActiveTab('elections')}
            className={`cursor-pointer group rounded-2xl p-4 sm:p-5 border transition-all shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              activeElectionSummary.status === 'voting_open'
                ? 'bg-gradient-to-r from-sky-500/15 via-stone-900/90 to-stone-900/90 border-sky-500/40 hover:border-sky-400/60 shadow-sky-500/5'
                : activeElectionSummary.status === 'concluded'
                ? 'bg-gradient-to-r from-emerald-500/15 via-stone-900/90 to-stone-900/90 border-emerald-500/40 hover:border-emerald-400/60 shadow-emerald-500/5'
                : 'bg-gradient-to-r from-amber-500/15 via-stone-900/90 to-stone-900/90 border-amber-500/40 hover:border-amber-400/60 shadow-amber-500/5'
            }`}
          >
            <div className="flex items-start sm:items-center gap-4">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                  activeElectionSummary.status === 'voting_open'
                    ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                    : activeElectionSummary.status === 'concluded'
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                }`}
              >
                <Scales className="w-6 h-6" weight="duotone" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                      activeElectionSummary.status === 'voting_open'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : activeElectionSummary.status === 'concluded'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    }`}
                  >
                    {activeElectionSummary.status_label}
                  </span>
                  <h3 className="font-display font-bold text-sm sm:text-base text-stone-100">
                    {activeElectionSummary.title} — {activeElectionSummary.open_seats} Open Seats
                  </h3>
                </div>
                <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                  {activeElectionSummary.status === 'nominations_open'
                    ? 'Nominations are open! CORE Members (Grade 5+) may self-nominate, and members may submit candidate vouches.'
                    : activeElectionSummary.status === 'voting_open'
                    ? `Polls are open! Every member in good standing receives 1 secret ballot to pick up to ${activeElectionSummary.open_seats} candidates.`
                    : `Voting has concluded for the ${activeElectionSummary.term_year} GTFO Council term. View official results and elected Directors.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTab('elections');
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-500/20 group-hover:translate-x-0.5"
              >
                <span>Open Elections</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* HOME PAGE CUSTOMIZATION BAR & DRAWER */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isSyncingHomeLayout && (
              <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                <ArrowsClockwise className="w-3 h-3 animate-spin" />
                <span>Syncing layout...</span>
              </span>
            )}
          </div>

          <div data-tour="home-customize" className="flex items-center gap-2">
            {isCustomizing ? (
              <>
                <button
                  type="button"
                  onClick={resetHomeLayout}
                  className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <ArrowCounterClockwise className="w-3.5 h-3.5" />
                  <span>Reset to Default</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCustomizing(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-colors"
                >
                  <Check weight="bold" className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setIsCustomizing(true)}
                className="px-3 py-1.5 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-all"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                <span>Customize Home</span>
              </button>
            )}
          </div>
        </div>

        {/* Customize Home Drawer */}
        {isCustomizing && (
          <div className="p-5 rounded-3xl bg-stone-900/95 border border-amber-500/30 shadow-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-800">
              <div>
                <h2 className="font-display font-bold text-base text-stone-100">
                  Customize Home Widgets
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Toggle widgets on or off, drag cards or use arrows to reorder, and adjust column widths.
                </p>
              </div>

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-400 shrink-0 self-start sm:self-center">
                {isSyncingHomeLayout ? (
                  <>
                    <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                    <span className="text-amber-300">Syncing to profile...</span>
                  </>
                ) : (
                  <>
                    <CloudCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Saved to profile &amp; local cache</span>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
              {permittedWidgetCatalog.map((entry) => {
                const stateItem = orderedWidgets.find((w) => w.id === entry.id);
                const isEnabled = stateItem?.enabled ?? entry.defaultEnabled;
                const colSpan = stateItem?.colSpan ?? entry.defaultColSpan;
                const widthLabel =
                  COL_SPAN_OPTIONS.find((opt) => opt.span === colSpan)?.label || '1/2';

                return (
                  <div
                    key={entry.id}
                    className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                      isEnabled
                        ? 'bg-stone-950/90 border-amber-500/40'
                        : 'bg-stone-950/50 border-stone-800/80'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0">
                            {getWidgetIcon(entry.id)}
                          </div>
                          <span className="font-display font-bold text-sm text-stone-100 truncate">
                            {entry.title}
                          </span>
                        </div>
                        {isEnabled && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] font-mono text-amber-300 shrink-0">
                            {widthLabel} width
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-400 leading-relaxed">
                        {entry.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleWidget(entry.id)}
                      className={`w-full py-1.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                        isEnabled
                          ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300'
                          : 'bg-stone-900 hover:bg-amber-500/15 border-stone-700 hover:border-amber-500/40 text-stone-300 hover:text-amber-300'
                      }`}
                    >
                      {isEnabled ? (
                        <>
                          <Check weight="bold" className="w-3.5 h-3.5" />
                          <span>Active on Home</span>
                        </>
                      ) : (
                        <>
                          <Plus weight="bold" className="w-3.5 h-3.5" />
                          <span>Add to Home</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* CUSTOMIZABLE 12-COLUMN WIDGET GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {enabledWidgets.length === 0 ? (
            <div className="lg:col-span-12 p-10 rounded-3xl bg-stone-900/80 border border-dashed border-stone-700 text-center space-y-3">
              <SquaresFour className="w-10 h-10 text-stone-600 mx-auto" />
              <div className="space-y-1">
                <h3 className="font-display font-bold text-stone-200 text-base">
                  No widgets enabled on your Home page
                </h3>
                <p className="text-xs text-stone-400 max-w-md mx-auto">
                  Enable widgets from the customization drawer or reset back to the default layout.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCustomizing(true)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Customize Widgets</span>
                </button>
                <button
                  type="button"
                  onClick={resetHomeLayout}
                  className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-medium flex items-center gap-1.5"
                >
                  <ArrowCounterClockwise className="w-3.5 h-3.5" />
                  <span>Reset to Default</span>
                </button>
              </div>
            </div>
          ) : (
            enabledWidgets.map((widget, idx) => {
              const meta = catalogById.get(widget.id);
              const isDragTarget =
                isCustomizing && dragOverWidgetId === widget.id && draggedWidgetId !== widget.id;

              return (
                <div
                  key={widget.id}
                  data-home-widget-id={widget.id}
                  onDragStart={(e) => {
                    if (isCustomizing) e.preventDefault();
                  }}
                  onPointerDown={(e) => handleWidgetPointerDown(e, widget.id)}
                  className={`${COL_SPAN_CLASS[widget.colSpan]} p-5 rounded-3xl bg-stone-900/90 border shadow-xl flex flex-col justify-between transition-all ${
                    isCustomizing ? 'select-none cursor-grab active:cursor-grabbing' : ''
                  } ${
                    isDragTarget
                      ? 'border-amber-400 ring-2 ring-amber-400/60 scale-[1.01]'
                      : isCustomizing
                      ? 'border-amber-500/30 ring-1 ring-amber-500/15'
                      : 'border-stone-800'
                  } ${draggedWidgetId === widget.id ? 'opacity-60' : ''}`}
                >
                  {isCustomizing && (
                    <div className="mb-4 pb-2.5 border-b border-stone-800/90 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs text-amber-300">
                        <span
                          data-widget-drag-handle="true"
                          className="p-1 rounded bg-stone-950 border border-stone-800 cursor-grab active:cursor-grabbing text-stone-400 hover:text-amber-300"
                          title="Drag to reorder"
                        >
                          <DotsSixVertical className="w-3.5 h-3.5" />
                        </span>
                        <span className="font-semibold truncate max-w-[140px]">
                          {meta?.title || widget.id}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Move Left / Right */}
                        <div className="flex items-center bg-stone-950 rounded-lg border border-stone-800 p-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveWidget(widget.id, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded text-stone-400 hover:text-amber-300 disabled:opacity-30 disabled:pointer-events-none"
                            title="Move earlier"
                            aria-label="Move earlier"
                          >
                            <CaretLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveWidget(widget.id, 1)}
                            disabled={idx === enabledWidgets.length - 1}
                            className="p-1 rounded text-stone-400 hover:text-amber-300 disabled:opacity-30 disabled:pointer-events-none"
                            title="Move later"
                            aria-label="Move later"
                          >
                            <CaretRight className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Column Width Selector */}
                        <div
                          className="flex items-center bg-stone-950 rounded-lg border border-stone-800 p-0.5 text-[11px] font-mono"
                          title="Adjust widget width"
                        >
                          {COL_SPAN_OPTIONS.map((opt) => (
                            <button
                              key={opt.span}
                              type="button"
                              onClick={() => handleSetColSpan(widget.id, opt.span)}
                              className={`px-1.5 py-0.5 rounded transition-colors ${
                                widget.colSpan === opt.span
                                  ? 'bg-amber-500 text-stone-950 font-bold'
                                  : 'text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        {/* Hide Widget */}
                        <button
                          type="button"
                          onClick={() => handleToggleWidget(widget.id)}
                          className="p-1.5 rounded-lg bg-stone-950 hover:bg-rose-950/40 border border-stone-800 hover:border-rose-500/40 text-stone-400 hover:text-rose-300 transition-colors"
                          title="Hide widget from Home"
                          aria-label="Hide widget from Home"
                        >
                          <EyeSlash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className={draggedWidgetId ? 'pointer-events-none select-none' : ''}>
                    <HomeWidgetRenderer widget={widget} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {isCustomizing && draggedWidgetId && dragPointer && (
        <div
          className="pointer-events-none fixed z-50 flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-stone-950/95 border border-amber-400/70 shadow-2xl shadow-black/60 backdrop-blur-md text-xs text-stone-100"
          style={{
            left: dragPointer.x + 14,
            top: dragPointer.y + 14,
          }}
        >
          {getWidgetIcon(draggedWidgetId)}
          <span className="font-semibold text-amber-300">
            {catalogById.get(draggedWidgetId)?.title || draggedWidgetId}
          </span>
          {dragOverWidgetId && dragOverWidgetId !== draggedWidgetId && (
            <span className="text-stone-400">
              &rarr; {catalogById.get(dragOverWidgetId)?.title || dragOverWidgetId}
            </span>
          )}
        </div>
      )}

      {isSpotlightLightboxOpen &&
        currentHero &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1450] bg-stone-950/92 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8 gap-4"
            role="dialog"
            aria-modal="true"
            aria-label={currentHero.title || 'Spotlight image preview'}
          >
            {/* Top Header Row */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-6xl flex items-center justify-between gap-3 shrink-0"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-900/90 border border-stone-800 text-amber-400 text-[11px] uppercase font-bold tracking-wider">
                  <Camera className="w-3.5 h-3.5" />
                  Spotlight
                </span>
                {currentHero.theatre && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-stone-900/90 border border-stone-800 text-stone-300 text-xs font-medium">
                    {currentHero.theatre}
                  </span>
                )}
                {heroImages.length > 1 && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-stone-900/90 border border-stone-800 text-stone-400 text-xs tabular-nums">
                    {activeSlide + 1} / {heroImages.length}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsSpotlightLightboxOpen(false)}
                className="w-9 h-9 rounded-full bg-stone-900/90 hover:bg-stone-800 text-stone-300 hover:text-stone-100 border border-stone-800 flex items-center justify-center transition shadow-lg"
                title="Close (Esc)"
                aria-label="Close spotlight lightbox"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Center Full-Image Stage */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex-1 flex items-center justify-center max-w-6xl w-full min-h-0"
            >
              {heroImages.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlide((prev) => (prev - 1 + heroImages.length) % heroImages.length)
                  }
                  className="absolute left-2 sm:left-4 z-10 w-10 h-10 rounded-full bg-stone-950/85 hover:bg-stone-900 text-stone-200 hover:text-amber-300 border border-stone-700/80 flex items-center justify-center transition backdrop-blur-md shadow-xl"
                  title="Previous Image"
                  aria-label="Previous spotlight image"
                >
                  <CaretLeft className="w-5 h-5" />
                </button>
              )}

              <img
                src={currentHero.image_url}
                alt={currentHero.title}
                className="max-w-full max-h-full w-auto h-auto object-contain rounded-2xl border border-stone-800/80 shadow-2xl select-none"
              />

              {heroImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setActiveSlide((prev) => (prev + 1) % heroImages.length)}
                  className="absolute right-2 sm:right-4 z-10 w-10 h-10 rounded-full bg-stone-950/85 hover:bg-stone-900 text-stone-200 hover:text-amber-300 border border-stone-700/80 flex items-center justify-center transition backdrop-blur-md shadow-xl"
                  title="Next Image"
                  aria-label="Next spotlight image"
                >
                  <CaretRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Bottom Metadata Bar */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl bg-stone-900/85 border border-stone-800/90 rounded-2xl px-4 py-3 backdrop-blur-md shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0"
            >
              <div className="space-y-0.5 min-w-0">
                {currentHero.title && (
                  <div className="text-sm font-semibold text-stone-100">{currentHero.title}</div>
                )}
                {currentHero.caption && (
                  <p className="text-xs text-stone-300 leading-relaxed">{currentHero.caption}</p>
                )}
              </div>
              <div className="text-xs text-stone-400 shrink-0">
                Shot by <strong className="text-amber-300 font-semibold">{currentHero.credit}</strong>
              </div>
            </div>
          </div>,
          document.body
        )}

      <HeroImageSubmitModal
        isOpen={isSubmitHeroModalOpen}
        onClose={() => setIsSubmitHeroModalOpen(false)}
        initialTab={heroModalInitialTab}
        allowAutoApprove={canApproveHero}
        defaultAutoApprove={false}
        onSubmitted={(img) => {
          if (img.status === 'approved') {
            void reloadHeroImages();
          }
          if (canViewSection('hero_images')) {
            void refreshPendingHeroImagesCount();
          }
        }}
        onOpenManagement={() => setActiveTab('hero_images')}
      />
    </div>
  );
};
