import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneTakeoff,
  ArrowsClockwise,
  BookmarkSimple,
  BookmarksSimple,
  BookOpen,
  Broadcast,
  CaretLeft,
  CaretRight,
  CheckCircle,
  CircleNotch,
  Compass,
  DeviceTablet,
  Flag,
  Images,
  List,
  MagnifyingGlass,
  MapTrifold,
  Power,
  PushPin,
  User,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  EfbChartPage,
  EfbCmdsPage,
  EfbCommPage,
  EfbLoadoutPage,
  EfbOverviewPage,
  EfbRecoveryPage,
  EfbRoutePage,
  EfbStandardPage,
  EfbSupportPage,
  EfbTargetsPage,
  EfbTocEntry,
  EfbWeatherPage,
} from '../components/efb/EfbKneeboardPages';
import { EfbMissionPage } from '../components/efb/EfbMissionPage';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { searchFlightPlans } from '../services/flightPlanService';
import {
  fetchFlightPlanKneeboardData,
  resolveChartImageDataUrl,
} from '../services/kneeboardRenderService';
import { FlightPlanDetail, FlightPlanSummary } from '../types';
import { KneeboardAirfieldChart, KneeboardDataPayload, KneeboardStandardPage } from '../types/kneeboard';
import {
  getEfbStandardPageGroupLabel,
  resolveStandardPageImageDataUrl,
} from '../services/efbStandardPageService';
import { ReadOnlyFlightPlanMap } from './campaigns/map/ReadOnlyFlightPlanMap';

const EFB_BOOKMARKS_STORAGE_KEY = 'gtfo_efb_bookmarks_v1';
const EFB_LAST_PAGE_STORAGE_KEY = 'gtfo_efb_last_page_v1';
const QUICK_SELECT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function isPlanWithinLastMonth(p: FlightPlanSummary): boolean {
  const rawDate = p.filed_at ?? p.updated_at ?? p.created_at;
  if (!rawDate) return false;
  const ts = Date.parse(rawDate);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= QUICK_SELECT_MAX_AGE_MS;
}

type EfbPageKind =
  | 'mission'
  | 'overview'
  | 'route'
  | 'targets'
  | 'loadout'
  | 'cmds'
  | 'comm1'
  | 'comm2'
  | 'recovery'
  | 'support'
  | 'weather'
  | 'track_map'
  | 'chart'
  | 'standard';

interface EfbPageDescriptor {
  id: string;
  kind: EfbPageKind;
  title: string;
  shortLabel: string;
  scope: string;
  accentClass?: string;
  isChart?: boolean;
  chart?: KneeboardAirfieldChart;
  group?: string;
  standardPage?: KneeboardStandardPage;
}

function readJsonRecord<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeJsonRecord<T>(key: string, value: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const EfbView: React.FC = () => {
  const {
    settings,
    userSession,
    efbFlightPlanId,
    setEfbFlightPlanId,
    setSelectedFlightPlanId,
    setActiveTab,
    memberFlightPlans,
    activeSortieFlightPlans,
    filedFlightPlans,
    fetchFiledPlans,
    loadFlightPlanDetail,
    campaignsList,
    refreshCampaigns,
    trainingMapsList,
    upcomingCalendarEvents,
    isLoadingFlightPlans,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;

  const [detail, setDetail] = useState<FlightPlanDetail | null>(null);
  const [kneeboardData, setKneeboardData] = useState<KneeboardDataPayload | null>(null);
  const [chartSrcOverrides, setChartSrcOverrides] = useState<Record<number, string>>({});
  const [standardSrcOverrides, setStandardSrcOverrides] = useState<Record<number, string>>({});
  const [isLoadingPlan, setIsLoadingPlan] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unfiledWarningPlan, setUnfiledWarningPlan] = useState<FlightPlanDetail | null>(null);
  const [showPicker, setShowPicker] = useState(false);

  // Picker search state
  const [pickerQuery, setPickerQuery] = useState('');
  const [remoteFiledResults, setRemoteFiledResults] = useState<FlightPlanSummary[]>([]);
  const [isSearchingPicker, setIsSearchingPicker] = useState(false);
  const searchSeqRef = useRef(0);

  // Reader UI state
  const [activePageId, setActivePageId] = useState<string>('mission');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarFilter, setSidebarFilter] = useState<'all' | 'pinned'>('all');
  const [bookmarksByPlan, setBookmarksByPlan] = useState<Record<string, string[]>>(() =>
    readJsonRecord<string[]>(EFB_BOOKMARKS_STORAGE_KEY)
  );
  const [lastPageByPlan, setLastPageByPlan] = useState<Record<string, string>>(() =>
    readJsonRecord<string>(EFB_LAST_PAGE_STORAGE_KEY)
  );

  const loadSeqRef = useRef(0);

  // Ensure filed plans and campaigns are available for picker & mission details
  useEffect(() => {
    void fetchFiledPlans({ limit: 50 });
    if (campaignsList.length === 0) {
      void refreshCampaigns();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced server-side search for ATC-filed flight plans when picker is visible
  const isShowingPicker = showPicker || !efbFlightPlanId || Boolean(unfiledWarningPlan) || !detail;

  useEffect(() => {
    if (!isShowingPicker) return;
    const clean = pickerQuery.trim().replace(/^#/, '');
    if (clean.length < 2 && !/^\d+$/.test(clean)) {
      searchSeqRef.current += 1;
      setRemoteFiledResults([]);
      setIsSearchingPicker(false);
      return;
    }

    const reqSeq = ++searchSeqRef.current;
    setIsSearchingPicker(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchFlightPlans(baseUrl, clean, 15, authToken);
        if (searchSeqRef.current === reqSeq) {
          setRemoteFiledResults(res.filter((p) => Boolean(p.is_filed)));
        }
      } catch {
        if (searchSeqRef.current === reqSeq) {
          setRemoteFiledResults([]);
        }
      } finally {
        if (searchSeqRef.current === reqSeq) {
          setIsSearchingPicker(false);
        }
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [authToken, baseUrl, isShowingPicker, pickerQuery]);

  // Load selected flight plan detail + kneeboard payload ONLY if filed with ATC
  const loadEfbPlan = useCallback(
    async (planId: string | number) => {
      const seq = ++loadSeqRef.current;
      setIsLoadingPlan(true);
      setLoadError(null);
      setUnfiledWarningPlan(null);
      setChartSrcOverrides({});
      setStandardSrcOverrides({});

      try {
        const loadedDetail = await loadFlightPlanDetail(planId);
        if (seq !== loadSeqRef.current) return;

        // STRICT ATC-FILED GATE: never populate the EFB for a draft / unfiled plan
        if (!loadedDetail.is_filed) {
          setDetail(null);
          setKneeboardData(null);
          setUnfiledWarningPlan(loadedDetail);
          setShowPicker(true);
          return;
        }

        setDetail(loadedDetail);
        setShowPicker(false);

        const kb = await fetchFlightPlanKneeboardData(
          baseUrl,
          loadedDetail.id || loadedDetail.identifier,
          authToken
        );
        if (seq !== loadSeqRef.current) return;
        setKneeboardData(kb);

        // Pre-resolve airfield charts + image-type standard pages into CORS-safe data URIs
        const charts = kb.airfield_charts || [];
        const standardImagePages = (kb.standard_pages || []).filter(
          (p) => p.page_type === 'image'
        );
        const resolveCharts = async () => {
          if (charts.length === 0) return;
          const resolvedEntries = await Promise.all(
            charts.map(async (chart) => {
              const src = await resolveChartImageDataUrl(chart, baseUrl, authToken);
              return src ? ([chart.id, src] as const) : null;
            })
          );
          if (seq !== loadSeqRef.current) return;
          const nextMap: Record<number, string> = {};
          resolvedEntries.forEach((entry) => {
            if (entry) nextMap[entry[0]] = entry[1];
          });
          setChartSrcOverrides(nextMap);
        };
        const resolveStandardPages = async () => {
          if (standardImagePages.length === 0) return;
          const resolvedEntries = await Promise.all(
            standardImagePages.map(async (stdPage) => {
              const src = await resolveStandardPageImageDataUrl(stdPage, baseUrl, authToken);
              return src ? ([stdPage.id, src] as const) : null;
            })
          );
          if (seq !== loadSeqRef.current) return;
          const nextMap: Record<number, string> = {};
          resolvedEntries.forEach((entry) => {
            if (entry) nextMap[entry[0]] = entry[1];
          });
          setStandardSrcOverrides(nextMap);
        };
        await Promise.all([resolveCharts(), resolveStandardPages()]);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setDetail(null);
        setKneeboardData(null);
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load the selected flight plan.'
        );
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoadingPlan(false);
        }
      }
    },
    [authToken, baseUrl, loadFlightPlanDetail]
  );

  const handleDeactivateEfb = useCallback(() => {
    loadSeqRef.current += 1;
    setDetail(null);
    setKneeboardData(null);
    setChartSrcOverrides({});
    setStandardSrcOverrides({});
    setLoadError(null);
    setUnfiledWarningPlan(null);
    setIsLoadingPlan(false);
    setShowPicker(false);
    setEfbFlightPlanId(null);
  }, [setEfbFlightPlanId]);

  useEffect(() => {
    if (!efbFlightPlanId) {
      loadSeqRef.current += 1;
      setDetail(null);
      setKneeboardData(null);
      setChartSrcOverrides({});
      setStandardSrcOverrides({});
      setLoadError(null);
      setUnfiledWarningPlan(null);
      setIsLoadingPlan(false);
      return;
    }
    void loadEfbPlan(efbFlightPlanId);
  }, [efbFlightPlanId, loadEfbPlan]);

  // Match campaign, training map, mission, sortie & calendar event linked to this plan
  const linkedContext = useMemo(() => {
    if (!detail) {
      return {
        campaign: null,
        trainingMap: null,
        mission: null,
        sortie: null,
        calendarEvent: null,
      };
    }

    const campaignId = detail.campaign_id ?? detail.campaign?.id ?? null;
    const missionId = detail.mission_id ?? detail.mission?.id ?? null;
    const sortieId = detail.sortie_id ?? detail.sortie?.id ?? null;

    let campaign =
      campaignId !== null
        ? campaignsList.find((c) => c.id === Number(campaignId)) || null
        : null;
    const trainingMap =
      campaignId !== null
        ? trainingMapsList.find((tm) => tm.id === Number(campaignId)) || null
        : null;

    let mission =
      campaign && missionId !== null
        ? campaign.missions.find((m) => m.id === Number(missionId)) || null
        : null;

    if (!mission && missionId !== null) {
      for (const c of campaignsList) {
        const hit = c.missions.find((m) => m.id === Number(missionId));
        if (hit) {
          campaign = campaign || c;
          mission = hit;
          break;
        }
      }
    }

    let sortie =
      mission && sortieId !== null
        ? mission.sorties.find((s) => s.id === Number(sortieId)) || null
        : null;

    if (!sortie && sortieId !== null) {
      for (const c of campaignsList) {
        for (const m of c.missions) {
          const hit = m.sorties.find((s) => s.id === Number(sortieId));
          if (hit) {
            campaign = campaign || c;
            mission = mission || m;
            sortie = hit;
            break;
          }
        }
        if (sortie) break;
      }
    }

    const calendarEvent =
      sortieId !== null
        ? upcomingCalendarEvents.find(
            (ev) => ev.id === Number(sortieId) && (ev.type === 'campaign' || ev.type === 'training')
          ) || null
        : null;

    return { campaign, trainingMap, mission, sortie, calendarEvent };
  }, [campaignsList, detail, trainingMapsList, upcomingCalendarEvents]);

  // Build unified native responsive EFB pages list:
  //   1. Mission Details
  //   2. Native Kneeboard content pages (Overview, Route, Targets, Loadout, CMDS, COMM 1, COMM 2, Recovery, Support, Weather)
  //   3. Waypoint Track (interactive read-only tactical map) — immediately before Airfield Charts
  //   4. Airfield Chart pages
  const efbPages = useMemo<EfbPageDescriptor[]>(() => {
    if (!detail) return [];

    const pages: EfbPageDescriptor[] = [
      {
        id: 'mission',
        kind: 'mission',
        title: 'Mission Details',
        shortLabel: 'Mission',
        scope: linkedContext.mission?.name || detail.mission?.name || 'Operation & Sortie Briefing',
        accentClass: 'text-amber-300',
      },
    ];

    if (kneeboardData) {
      const metrics = kneeboardData.route_metrics;
      pages.push({
        id: 'overview',
        kind: 'overview',
        title: 'Overview',
        shortLabel: 'Overview',
        scope: `${kneeboardData.flight_rules || 'VFR'} Specifications · ${metrics?.total_distance_nm ?? 0} NM · Index`,
        accentClass: 'text-amber-300',
      });

      pages.push({
        id: 'route',
        kind: 'route',
        title: 'Route',
        shortLabel: 'Route',
        scope: `${kneeboardData.points?.length ?? 0} Waypoints · ${kneeboardData.diverts?.length ?? 0} Divert/Recovery Fields`,
        accentClass: 'text-sky-300',
      });

      if ((kneeboardData.target_points?.length ?? 0) > 0) {
        pages.push({
          id: 'targets',
          kind: 'targets',
          title: 'Targets',
          shortLabel: 'Targets',
          scope: `${kneeboardData.target_points.length} Designated Ground Targets · Release Parameters`,
          accentClass: 'text-rose-300',
        });
      }

      pages.push({
        id: 'loadout',
        kind: 'loadout',
        title: 'Loadout',
        shortLabel: 'Loadout',
        scope: `${kneeboardData.detailed_stations?.length ?? 0} Stations · Gun & Countermeasures · Warehouse Stock`,
        accentClass: 'text-amber-300',
      });

      if (kneeboardData.has_cmds && kneeboardData.cmds_settings) {
        pages.push({
          id: 'cmds',
          kind: 'cmds',
          title: 'CMDS',
          shortLabel: 'CMDS',
          scope: 'Countermeasure Programs · Chaff/Flare Bingo Reserves',
          accentClass: 'text-purple-300',
        });
      }

      pages.push({
        id: 'comm1',
        kind: 'comm1',
        title: 'COMM 1',
        shortLabel: 'COMM 1',
        scope: `${kneeboardData.radios?.comm1?.title || 'COMM 1'} · ${kneeboardData.radios?.comm1?.channels?.length ?? 0} Presets`,
        accentClass: 'text-sky-300',
      });

      pages.push({
        id: 'comm2',
        kind: 'comm2',
        title: kneeboardData.has_mids ? 'COMM 2 / MIDS' : 'COMM 2',
        shortLabel: kneeboardData.has_mids ? 'COMM 2/MIDS' : 'COMM 2',
        scope: `${kneeboardData.radios?.comm2?.title || 'COMM 2'} · ${kneeboardData.radios?.comm2?.channels?.length ?? 0} Presets${kneeboardData.has_mids ? ' + Link 16' : ''}`,
        accentClass: 'text-emerald-300',
      });

      if (kneeboardData.recovery_pattern) {
        pages.push({
          id: 'recovery',
          kind: 'recovery',
          title: 'Recovery',
          shortLabel: 'Recovery',
          scope: `${kneeboardData.recovery_pattern.airbase_name} · RWY ${kneeboardData.recovery_pattern.runway}`,
          accentClass: 'text-indigo-300',
        });
      }

      pages.push({
        id: 'support',
        kind: 'support',
        title: 'Support',
        shortLabel: 'Support',
        scope: `${kneeboardData.support_assets?.length ?? 0} Tanker, AWACS & Friendly Air Defense Assets`,
        accentClass: 'text-purple-300',
      });

      pages.push({
        id: 'weather',
        kind: 'weather',
        title: 'Weather',
        shortLabel: 'Weather',
        scope: `CAT ${kneeboardData.detailed_weather?.flight_category || kneeboardData.flight_rules || 'VFR'} · METAR, ATIS & Winds Aloft`,
        accentClass: 'text-amber-300',
      });
    }

    pages.push({
      id: 'waypoint-track',
      kind: 'track_map',
      title: 'Waypoint Track',
      shortLabel: 'Track Map',
      scope: 'Interactive Read-Only Tactical Map · Measure & Coordinates',
      accentClass: 'text-emerald-300',
    });

    if (kneeboardData?.airfield_charts?.length) {
      for (const chart of kneeboardData.airfield_charts) {
        const abLabel = chart.airbase_icao || chart.airbase_name || 'Chart';
        const typeLabel = chart.type_short || 'Chart';
        pages.push({
          id: `chart-${chart.id}`,
          kind: 'chart',
          title: chart.title || `${abLabel} - ${typeLabel}`,
          shortLabel: `${abLabel} ${typeLabel}`.trim(),
          scope: `${chart.airbase_name || 'Airfield'}${chart.runway ? ` · RWY ${chart.runway}` : ''} · ${chart.type_label}`,
          accentClass: 'text-sky-300',
          isChart: true,
          chart,
          group: 'Airfield Charts',
        });
      }
    }

    if (kneeboardData?.standard_pages?.length) {
      for (const stdPage of kneeboardData.standard_pages) {
        const rawTitle = stdPage.title || 'Standard Page';
        const shortLabel = rawTitle.length > 22 ? `${rawTitle.slice(0, 21).trimEnd()}…` : rawTitle;
        const accentClass =
          stdPage.scope_type === 'taskforce'
            ? 'text-amber-300'
            : stdPage.scope_type === 'squadron'
              ? 'text-purple-300'
              : 'text-teal-300';
        pages.push({
          id: `std-${stdPage.id}`,
          kind: 'standard',
          title: rawTitle,
          shortLabel,
          scope: `${stdPage.scope_label} · ${stdPage.page_type === 'image' ? 'Reference Image' : 'Standard Page'}`,
          accentClass,
          group: getEfbStandardPageGroupLabel(stdPage),
          standardPage: stdPage,
        });
      }
    }

    return pages;
  }, [detail, kneeboardData, linkedContext.mission?.name]);

  const tocEntries = useMemo<EfbTocEntry[]>(
    () =>
      efbPages.map((p, idx) => ({
        id: p.id,
        pageNumber: idx + 1,
        title: p.title,
        scope: p.scope,
        accentClass: p.accentClass,
      })),
    [efbPages]
  );

  const planStorageKey = detail ? String(detail.id || detail.identifier) : '';

  // Restore last viewed page when a flight plan loads
  useEffect(() => {
    if (!planStorageKey || efbPages.length === 0) return;
    const savedPageId = lastPageByPlan[planStorageKey];
    if (savedPageId && efbPages.some((p) => p.id === savedPageId)) {
      setActivePageId(savedPageId);
    } else if (!efbPages.some((p) => p.id === activePageId)) {
      setActivePageId(efbPages[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planStorageKey, efbPages.length]);

  const selectPage = useCallback(
    (pageId: string) => {
      setActivePageId(pageId);
      if (planStorageKey) {
        setLastPageByPlan((prev) => {
          const next = { ...prev, [planStorageKey]: pageId };
          writeJsonRecord(EFB_LAST_PAGE_STORAGE_KEY, next);
          return next;
        });
      }
    },
    [planStorageKey]
  );

  const pinnedIds = useMemo(
    () => (planStorageKey ? bookmarksByPlan[planStorageKey] || [] : []),
    [bookmarksByPlan, planStorageKey]
  );
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const toggleBookmark = useCallback(
    (pageId: string) => {
      if (!planStorageKey) return;
      setBookmarksByPlan((prev) => {
        const current = prev[planStorageKey] || [];
        const exists = current.includes(pageId);
        const nextList = exists
          ? current.filter((id) => id !== pageId)
          : [...current, pageId];
        const next = { ...prev, [planStorageKey]: nextList };
        writeJsonRecord(EFB_BOOKMARKS_STORAGE_KEY, next);
        return next;
      });
    },
    [planStorageKey]
  );

  const activeIndex = useMemo(() => {
    const idx = efbPages.findIndex((p) => p.id === activePageId);
    return idx >= 0 ? idx : 0;
  }, [activePageId, efbPages]);

  const activePage = efbPages[activeIndex] || null;
  const prevPage = activeIndex > 0 ? efbPages[activeIndex - 1] : null;
  const nextPage = activeIndex < efbPages.length - 1 ? efbPages[activeIndex + 1] : null;
  const isCurrentPinned = activePage ? pinnedSet.has(activePage.id) : false;

  const pinnedPageEntries = useMemo(
    () =>
      efbPages
        .map((page, index) => ({ page, index }))
        .filter(({ page }) => pinnedSet.has(page.id)),
    [efbPages, pinnedSet]
  );

  const visibleSidebarEntries = useMemo(() => {
    const all = efbPages.map((page, index) => ({ page, index }));
    return sidebarFilter === 'pinned' ? all.filter(({ page }) => pinnedSet.has(page.id)) : all;
  }, [efbPages, pinnedSet, sidebarFilter]);

  const handleGoPrev = useCallback(() => {
    if (prevPage) selectPage(prevPage.id);
  }, [prevPage, selectPage]);

  const handleGoNext = useCallback(() => {
    if (nextPage) selectPage(nextPage.id);
  }, [nextPage, selectPage]);

  // Keyboard shortcuts: PageUp/PageDown always flip pages; ArrowLeft/ArrowRight when not typing or inside Leaflet; 'B' toggles dog-ear
  useEffect(() => {
    if (!detail || showPicker) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable = Boolean(
        target &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      );

      if (e.key === 'PageUp') {
        e.preventDefault();
        handleGoPrev();
        return;
      }
      if (e.key === 'PageDown') {
        e.preventDefault();
        handleGoNext();
        return;
      }

      if (isEditable || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key.toLowerCase() === 'b' && activePage) {
        e.preventDefault();
        toggleBookmark(activePage.id);
        return;
      }

      if (target?.closest('.leaflet-container')) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleGoPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleGoNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePage, detail, handleGoNext, handleGoPrev, showPicker, toggleBookmark]);

  // Picker lists (strictly ATC-filed plans only; quick-select limited to last 30 days, search covers all ages)
  const hasPickerQuery = pickerQuery.trim().length > 0;

  const filterPlan = useCallback(
    (p: FlightPlanSummary) => {
      if (!p.is_filed) return false;
      const q = pickerQuery.trim().toLowerCase();
      if (!q) return isPlanWithinLastMonth(p);
      const cleanQ = q.replace(/^#/, '');
      return (
        (p.identifier || '').toLowerCase().includes(cleanQ) ||
        String(p.id).includes(cleanQ) ||
        (p.callsign || '').toLowerCase().includes(q) ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.airframe?.name || '').toLowerCase().includes(q) ||
        (p.airframe?.abbreviation || '').toLowerCase().includes(q) ||
        (p.mission?.name || '').toLowerCase().includes(q) ||
        (p.sortie?.name || '').toLowerCase().includes(q) ||
        (p.departure_airfield || '').toLowerCase().includes(q) ||
        (p.destination_airfield || '').toLowerCase().includes(q)
      );
    },
    [pickerQuery]
  );

  const { myFiledPlans, hiddenMyFiledCount } = useMemo(() => {
    const map = new Map<number | string, FlightPlanSummary>();
    [...memberFlightPlans, ...activeSortieFlightPlans].forEach((p) => {
      if (!p.is_filed) return;
      const key = p.id || p.identifier;
      if (!map.has(key)) map.set(key, p);
    });
    const all = Array.from(map.values());
    const filtered = all.filter(filterPlan);
    return {
      myFiledPlans: filtered,
      hiddenMyFiledCount: hasPickerQuery ? 0 : all.length - filtered.length,
    };
  }, [activeSortieFlightPlans, filterPlan, hasPickerQuery, memberFlightPlans]);

  const { atcFiledPlans, hiddenAtcFiledCount } = useMemo(() => {
    const map = new Map<number | string, FlightPlanSummary>();
    [...filedFlightPlans, ...remoteFiledResults].forEach((p) => {
      if (!p.is_filed) return;
      const key = p.id || p.identifier;
      if (!map.has(key)) map.set(key, p);
    });
    const all = Array.from(map.values());
    const filtered = all.filter(filterPlan);
    return {
      atcFiledPlans: filtered,
      hiddenAtcFiledCount: hasPickerQuery ? 0 : all.length - filtered.length,
    };
  }, [filedFlightPlans, filterPlan, hasPickerQuery, remoteFiledResults]);

  const renderPageIcon = (page: EfbPageDescriptor, className = 'w-4 h-4') => {
    if (page.kind === 'mission') return <Flag className={className} weight="duotone" />;
    if (page.kind === 'track_map') return <MapTrifold className={className} weight="duotone" />;
    if (page.isChart) return <Images className={className} weight="duotone" />;
    if (page.kind === 'standard') {
      return page.standardPage?.page_type === 'image' ? (
        <Images className={className} weight="duotone" />
      ) : (
        <BookOpen className={className} weight="duotone" />
      );
    }
    return <DeviceTablet className={className} weight="duotone" />;
  };

  // --- STANDBY / ATC-FILED PLAN PICKER VIEW ---
  if (isShowingPicker) {
    const renderPickerCard = (p: FlightPlanSummary) => {
      const isActiveLoaded =
        detail && (Number(detail.id) === Number(p.id) || detail.identifier === p.identifier);
      return (
        <button
          key={`${p.id}-${p.identifier}`}
          type="button"
          onClick={() => {
            setShowPicker(false);
            setEfbFlightPlanId(p.id || p.identifier);
            if (isActiveLoaded) {
              void loadEfbPlan(p.id || p.identifier);
            }
          }}
          className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer group flex flex-col gap-2 ${
            isActiveLoaded
              ? 'bg-emerald-950/30 border-emerald-500/60 ring-1 ring-emerald-500/25'
              : 'bg-stone-900/80 hover:bg-stone-900 border-stone-800 hover:border-amber-500/50'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span className="px-2 py-0.5 rounded-md bg-stone-950 border border-amber-500/40 font-mono text-xs font-bold text-amber-300">
                  #{p.identifier}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-bold uppercase">
                  <CheckCircle className="w-3 h-3" weight="fill" />
                  <span>ATC Filed</span>
                </span>
                {p.is_opfor && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 text-[10px] font-mono font-bold">
                    OPFOR
                  </span>
                )}
              </div>
              <div className="font-display font-bold text-base text-stone-100 group-hover:text-amber-300 transition truncate">
                {p.callsign || p.name}
                {p.callsign && p.name && p.callsign !== p.name ? (
                  <span className="text-stone-400 font-normal text-sm"> · {p.name}</span>
                ) : null}
              </div>
            </div>
            <span className="text-xs font-mono text-stone-400 shrink-0">
              {p.airframe?.abbreviation || p.airframe?.name || 'Aircraft'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
            <span className="font-mono text-stone-200 font-semibold">
              {p.departure_airfield || 'DEP'} → {p.destination_airfield || 'ARR'}
            </span>
            <span className="truncate">
              {p.mission?.name || p.sortie?.name || 'Standalone Plan'}
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-stone-500 pt-1.5 border-t border-stone-800/80">
            <span>{p.route_summary?.waypoint_count || 0} WPTs</span>
            <span>{p.filed_at ? `Filed ${formatShortTime(p.filed_at)}` : 'Filed'}</span>
          </div>
        </button>
      );
    };

    return (
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto w-full max-w-6xl mx-auto p-2 sm:p-4 space-y-5">
        {/* Header */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <DeviceTablet className="w-8 h-8" weight="duotone" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-stone-100">
                Electronic Flight Bag
              </h1>
              <p className="text-sm text-stone-400">
                Select an <strong className="text-emerald-300">ATC-filed flight plan</strong> to
                populate mission details, kneeboard pages, interactive waypoint track, and charts.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {detail && (
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <span>Return to {detail.callsign}</span>
              </button>
            )}
            {(detail || efbFlightPlanId) && (
              <button
                type="button"
                onClick={handleDeactivateEfb}
                title="Deactivate EFB and unload current flight plan"
                className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-rose-950/60 border border-stone-800 hover:border-rose-500/60 text-stone-200 hover:text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Power className="w-4 h-4 text-rose-400" weight="bold" />
                <span>Deactivate EFB</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void fetchFiledPlans({ limit: 50 })}
              disabled={isLoadingFlightPlans}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-200 text-xs font-semibold flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <ArrowsClockwise
                className={`w-4 h-4 text-amber-400 ${isLoadingFlightPlans ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Loading state while verifying a stored/deep-linked plan */}
        {isLoadingPlan && (
          <div className="rounded-2xl border border-amber-500/35 bg-stone-900/90 p-5 flex items-center gap-3 text-sm text-amber-200">
            <CircleNotch className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
            <span>Loading flight plan &amp; verifying ATC filing status...</span>
          </div>
        )}

        {/* Strict ATC-Filed Gate Warning */}
        {unfiledWarningPlan && (
          <div className="rounded-2xl border border-amber-500/50 bg-amber-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <WarningCircle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" weight="duotone" />
              <div className="space-y-1">
                <div className="font-display font-bold text-base text-amber-200">
                  Flight Plan Not Filed with ATC
                </div>
                <p className="text-sm text-amber-100/85">
                  <strong>
                    #{unfiledWarningPlan.identifier} ({unfiledWarningPlan.callsign || unfiledWarningPlan.name})
                  </strong>{' '}
                  is currently a draft. The Electronic Flight Bag only loads flight plans that have
                  been filed with ATC.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedFlightPlanId(unfiledWarningPlan.id || unfiledWarningPlan.identifier);
                  setActiveTab('atc');
                }}
                className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs cursor-pointer"
              >
                View in Flight Plans
              </button>
              <button
                type="button"
                onClick={() => {
                  setUnfiledWarningPlan(null);
                  setEfbFlightPlanId(null);
                }}
                className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {loadError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-4 flex items-center justify-between gap-3 text-sm text-rose-200">
            <div className="flex items-center gap-2.5">
              <WarningCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setEfbFlightPlanId(null)}
              className="px-3 py-1 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Search Input */}
        <div className="relative">
          <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
            placeholder="Search ATC-filed plans by #FP-ID, callsign, airframe, mission, or airfield..."
            className="w-full h-12 pl-11 pr-10 rounded-2xl bg-stone-900 border border-stone-800 focus:border-amber-500/70 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none shadow-inner"
          />
          {isSearchingPicker ? (
            <CircleNotch className="w-4 h-4 text-amber-400 animate-spin absolute right-4 top-1/2 -translate-y-1/2" />
          ) : pickerQuery ? (
            <button
              type="button"
              onClick={() => setPickerQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-stone-400 hover:text-stone-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        {/* Section 1: My Filed & Assigned Plans */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
              <User className="w-4 h-4" weight="duotone" />
              <span>My Filed &amp; Assigned Plans ({myFiledPlans.length})</span>
              {!hasPickerQuery && (
                <span className="px-2 py-0.5 rounded-md bg-stone-900 border border-stone-800 text-[10px] font-semibold text-stone-400 normal-case tracking-normal">
                  Last 30 days
                </span>
              )}
            </div>
            {hiddenMyFiledCount > 0 && (
              <span className="text-[11px] text-stone-500">
                {hiddenMyFiledCount} older plan{hiddenMyFiledCount === 1 ? '' : 's'} hidden — use search above
              </span>
            )}
          </div>
          {myFiledPlans.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {myFiledPlans.map(renderPickerCard)}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-stone-800 bg-stone-900/40 p-6 text-center text-sm text-stone-500">
              {hasPickerQuery
                ? 'No matching personal or sortie-assigned ATC-filed plans found.'
                : hiddenMyFiledCount > 0
                  ? 'No personal or sortie-assigned ATC-filed plans from the last 30 days. Use search above to find older filed plans.'
                  : 'No personal or sortie-assigned flight plans are currently filed with ATC.'}
            </div>
          )}
        </div>

        {/* Section 2: All ATC Filed Clearances */}
        <div className="space-y-3 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
              <Broadcast className="w-4 h-4" weight="duotone" />
              <span>ATC Filed Clearances ({atcFiledPlans.length})</span>
              {!hasPickerQuery && (
                <span className="px-2 py-0.5 rounded-md bg-stone-900 border border-stone-800 text-[10px] font-semibold text-stone-400 normal-case tracking-normal">
                  Last 30 days
                </span>
              )}
            </div>
            {hiddenAtcFiledCount > 0 && (
              <span className="text-[11px] text-stone-500">
                {hiddenAtcFiledCount} older plan{hiddenAtcFiledCount === 1 ? '' : 's'} hidden — use search above
              </span>
            )}
          </div>
          {atcFiledPlans.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {atcFiledPlans.map(renderPickerCard)}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-stone-800 bg-stone-900/40 p-8 text-center space-y-2">
              <AirplaneTakeoff className="w-10 h-10 text-stone-600 mx-auto" />
              <div className="text-sm font-semibold text-stone-300">
                {hasPickerQuery
                  ? 'No matching ATC-filed flight plans found'
                  : hiddenAtcFiledCount > 0
                    ? 'No ATC-filed flight plans from the last 30 days'
                    : 'No ATC-filed flight plans found'}
              </div>
              <p className="text-xs text-stone-500">
                {hiddenAtcFiledCount > 0 && !hasPickerQuery
                  ? 'Older filed plans are hidden from quick-select — use the search bar above to find any filed plan.'
                  : 'Once a flight plan is filed with ATC in Flight Plans, it will appear here.'}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('atc')}
                className="mt-2 px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Compass className="w-4 h-4 text-amber-400" />
                <span>Open Flight Plans</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- POPULATED EFB COCKPIT BINDER ---
  const currentDogEarButton = activePage ? (
    <button
      type="button"
      onClick={() => toggleBookmark(activePage.id)}
      title={
        isCurrentPinned
          ? 'Remove dog-ear bookmark from this page (B)'
          : 'Dog-ear / bookmark this page (B)'
      }
      aria-label={isCurrentPinned ? 'Remove bookmark' : 'Bookmark page'}
      className="group relative w-16 h-16 cursor-pointer focus:outline-none"
    >
      {/* Folded corner triangle */}
      <svg viewBox="0 0 64 64" className="w-16 h-16 drop-shadow-lg">
        {isCurrentPinned ? (
          <>
            <polygon points="0,0 64,0 64,64" fill="#f59e0b" />
            <polygon points="0,0 0,64 64,64" fill="#78350f" fillOpacity="0.95" />
            <line x1="0" y1="0" x2="64" y2="64" stroke="#fde68a" strokeWidth="1.5" />
          </>
        ) : (
          <>
            <polygon
              points="0,0 64,0 64,64"
              className="fill-stone-800/70 group-hover:fill-amber-500/40 transition-colors"
            />
            <polygon
              points="28,0 64,0 64,36"
              className="fill-stone-900/60 group-hover:fill-amber-500/70 transition-colors"
            />
            <line
              x1="0"
              y1="0"
              x2="64"
              y2="64"
              className="stroke-stone-600/80 group-hover:stroke-amber-300 transition-colors"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
          </>
        )}
      </svg>
      <span
        className={`absolute top-2 right-2 transition-transform group-hover:scale-110 ${
          isCurrentPinned ? 'text-stone-950' : 'text-stone-400 group-hover:text-amber-100'
        }`}
      >
        <BookmarkSimple className="w-4 h-4" weight={isCurrentPinned ? 'fill' : 'bold'} />
      </span>
    </button>
  ) : null;

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full overflow-hidden rounded-2xl border border-stone-800 bg-stone-950 shadow-2xl">
      {/* TOP COCKPIT HEADER BAR */}
      <header className="shrink-0 bg-stone-900/95 border-b border-stone-800 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition ${
              sidebarOpen
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
            }`}
            title={sidebarOpen ? 'Hide page index' : 'Show page index'}
          >
            <List className="w-5 h-5" weight="bold" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-stone-950 border border-amber-500/40 text-amber-300 shrink-0">
                #{detail.identifier}
              </span>
              <span className="font-display font-bold text-base sm:text-lg text-stone-100 truncate">
                {detail.callsign || detail.name}
              </span>
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-bold uppercase shrink-0">
                <CheckCircle className="w-3 h-3" weight="fill" />
                <span>ATC Filed</span>
              </span>
            </div>
            <div className="text-xs text-stone-400 truncate flex items-center gap-2">
              <span>{detail.airframe?.abbreviation || detail.airframe?.name}</span>
              <span>•</span>
              <span className="font-mono text-stone-300">
                {detail.departure_airfield || 'DEP'} → {detail.destination_airfield || 'ARR'}
              </span>
              {detail.mission?.name && (
                <>
                  <span className="hidden sm:inline">•</span>
                  <span className="hidden sm:inline text-amber-300/90 truncate">
                    {detail.mission.name}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Dog-Ear Bookmark Button */}
          {activePage && (
            <button
              type="button"
              onClick={() => toggleBookmark(activePage.id)}
              className={`h-10 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isCurrentPinned
                  ? 'bg-amber-500 text-stone-950 border-amber-400 shadow-md shadow-amber-500/20'
                  : 'bg-stone-950 hover:bg-stone-800 border-stone-700 text-stone-200 hover:text-amber-300'
              }`}
              title="Pin / dog-ear this page for quick access (B)"
            >
              <BookmarkSimple className="w-4 h-4" weight={isCurrentPinned ? 'fill' : 'bold'} />
              <span className="hidden sm:inline">{isCurrentPinned ? 'Dog-Eared' : 'Dog-Ear'}</span>
            </button>
          )}

          <ShareLinkButton
            target={{ type: 'efb', flightPlanId: detail.identifier || detail.id }}
            label="Share"
            size="sm"
            className="h-10"
          />

          <button
            type="button"
            onClick={() => setShowPicker(true)}
            className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-stone-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Compass className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Change Plan</span>
          </button>

          <button
            type="button"
            onClick={handleDeactivateEfb}
            title="Deactivate EFB and unload current flight plan"
            className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-rose-950/60 border border-stone-700 hover:border-rose-500/60 text-stone-200 hover:text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Power className="w-4 h-4 text-rose-400" weight="bold" />
            <span className="hidden sm:inline">Deactivate</span>
          </button>
        </div>
      </header>

      {/* PINNED / DOG-EARED QUICK-JUMP RIBBON */}
      {pinnedPageEntries.length > 0 && (
        <div className="shrink-0 bg-stone-950 border-b border-amber-500/25 px-3 sm:px-4 py-1.5 flex items-center gap-2 overflow-x-auto">
          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 shrink-0 pr-1">
            <BookmarksSimple className="w-4 h-4" weight="duotone" />
            <span>Pinned</span>
          </span>
          {pinnedPageEntries.map(({ page, index }) => {
            const isActive = page.id === activePage?.id;
            return (
              <div
                key={page.id}
                className={`inline-flex items-center rounded-lg border text-xs font-semibold shrink-0 transition ${
                  isActive
                    ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                    : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/35 text-amber-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectPage(page.id)}
                  className="pl-2.5 pr-1.5 py-1 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <span className="font-mono opacity-80">P{index + 1}</span>
                  <span>{page.shortLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleBookmark(page.id)}
                  title="Unpin page"
                  className="pr-2 pl-0.5 py-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" weight="bold" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* MAIN BODY: COLLAPSIBLE INDEX RAIL + PAGE STAGE */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Left Collapsible Page Index */}
        {sidebarOpen && (
          <aside className="w-60 sm:w-64 shrink-0 bg-stone-900/80 border-r border-stone-800 flex flex-col min-h-0">
            <div className="p-2.5 border-b border-stone-800 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSidebarFilter('all')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  sidebarFilter === 'all'
                    ? 'bg-stone-800 text-stone-100'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                All ({efbPages.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarFilter('pinned')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  sidebarFilter === 'pinned'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-stone-400 hover:text-amber-300'
                }`}
              >
                <PushPin className="w-3.5 h-3.5" weight={sidebarFilter === 'pinned' ? 'fill' : 'regular'} />
                <span>Pinned ({pinnedPageEntries.length})</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {visibleSidebarEntries.length === 0 ? (
                <div className="p-4 text-center text-xs text-stone-500 space-y-1">
                  <BookmarkSimple className="w-6 h-6 mx-auto text-stone-600" />
                  <div>No pinned pages yet.</div>
                  <div className="text-[11px]">Click the dog-ear corner or press B to pin any page.</div>
                </div>
              ) : (
                visibleSidebarEntries.map(({ page, index }, entryIdx) => {
                  const isActive = page.id === activePage?.id;
                  const isPinned = pinnedSet.has(page.id);
                  const prevGroup =
                    entryIdx > 0 ? visibleSidebarEntries[entryIdx - 1].page.group : undefined;
                  const showGroupHeader =
                    sidebarFilter === 'all' && Boolean(page.group) && page.group !== prevGroup;
                  return (
                    <React.Fragment key={page.id}>
                    {showGroupHeader && (
                      <div
                        className={`px-2 pt-2.5 pb-0.5 text-[10px] font-mono font-bold uppercase tracking-wider truncate ${
                          page.accentClass || 'text-stone-400'
                        }`}
                        title={page.group}
                      >
                        {page.group}
                      </div>
                    )}
                    <div
                      className={`group flex items-center gap-1 rounded-xl border transition ${
                        isActive
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                          : 'bg-stone-950/50 hover:bg-stone-800/80 border-stone-800/80 text-stone-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectPage(page.id)}
                        className="flex-1 min-w-0 px-2.5 py-2.5 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <span
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-amber-500 text-stone-950'
                              : 'bg-stone-900 border border-stone-800 text-stone-400'
                          }`}
                        >
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={`shrink-0 ${
                            page.kind === 'track_map'
                              ? 'text-emerald-400'
                              : page.kind === 'mission'
                                ? 'text-amber-400'
                                : page.isChart
                                  ? 'text-sky-400'
                                  : page.kind === 'standard'
                                    ? page.standardPage?.scope_type === 'taskforce'
                                      ? 'text-amber-400'
                                      : page.standardPage?.scope_type === 'squadron'
                                        ? 'text-purple-400'
                                        : 'text-teal-400'
                                    : 'text-stone-400'
                          }`}
                        >
                          {renderPageIcon(page, 'w-4 h-4')}
                        </span>
                        <span className="text-xs font-semibold truncate">{page.title}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleBookmark(page.id);
                        }}
                        title={isPinned ? 'Remove dog-ear pin' : 'Dog-ear / pin page'}
                        className={`p-2 mr-1 rounded-lg transition cursor-pointer shrink-0 ${
                          isPinned
                            ? 'text-amber-400 hover:text-amber-300'
                            : 'text-stone-600 opacity-60 group-hover:opacity-100 hover:text-amber-300'
                        }`}
                      >
                        <BookmarkSimple className="w-4 h-4" weight={isPinned ? 'fill' : 'regular'} />
                      </button>
                    </div>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Active Page Stage */}
        <div className="flex-1 min-w-0 min-h-0 relative overflow-hidden bg-stone-950 flex flex-col">
          {/* Interactive Dog-Ear Fold Corner */}
          {activePage && activePage.kind !== 'track_map' && (
            <div className="absolute top-0 right-0 z-30">{currentDogEarButton}</div>
          )}

          {activePage?.kind === 'mission' && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbMissionPage
                plan={detail}
                kneeboardData={kneeboardData}
                campaign={linkedContext.campaign}
                trainingMap={linkedContext.trainingMap}
                mission={linkedContext.mission}
                sortie={linkedContext.sortie}
                calendarEvent={linkedContext.calendarEvent}
              />
            </div>
          )}

          {activePage?.kind === 'overview' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbOverviewPage
                data={kneeboardData}
                tocEntries={tocEntries}
                onSelectPage={selectPage}
              />
            </div>
          )}

          {activePage?.kind === 'route' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbRoutePage data={kneeboardData} />
            </div>
          )}

          {activePage?.kind === 'targets' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbTargetsPage data={kneeboardData} />
            </div>
          )}

          {activePage?.kind === 'loadout' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbLoadoutPage
                data={kneeboardData}
                airframe={detail.airframe}
                apiBaseUrl={baseUrl}
              />
            </div>
          )}

          {activePage?.kind === 'cmds' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbCmdsPage data={kneeboardData} />
            </div>
          )}

          {activePage?.kind === 'comm1' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbCommPage
                data={kneeboardData}
                radioKey="comm1"
                radio={kneeboardData.radios.comm1}
              />
            </div>
          )}

          {activePage?.kind === 'comm2' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbCommPage
                data={kneeboardData}
                radioKey="comm2"
                radio={kneeboardData.radios.comm2}
              />
            </div>
          )}

          {activePage?.kind === 'recovery' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbRecoveryPage data={kneeboardData} />
            </div>
          )}

          {activePage?.kind === 'support' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbSupportPage data={kneeboardData} />
            </div>
          )}

          {activePage?.kind === 'weather' && kneeboardData && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <EfbWeatherPage data={kneeboardData} />
            </div>
          )}

          {activePage?.kind === 'track_map' && (
            <div className="flex-1 min-h-0 p-2 sm:p-3 flex flex-col">
              <ReadOnlyFlightPlanMap plan={detail} heightClass="h-full flex-1" />
            </div>
          )}

          {activePage?.kind === 'chart' && kneeboardData && activePage.chart && (
            <div className="flex-1 min-h-0 flex flex-col">
              <EfbChartPage
                data={kneeboardData}
                chart={activePage.chart}
                chartSrcOverride={chartSrcOverrides[activePage.chart.id]}
              />
            </div>
          )}

          {activePage?.kind === 'standard' && activePage.standardPage && (
            <div className="flex-1 min-h-0 flex flex-col">
              <EfbStandardPage
                page={activePage.standardPage}
                srcOverride={standardSrcOverrides[activePage.standardPage.id]}
              />
            </div>
          )}
        </div>
      </div>

      {/* LARGE COCKPIT PREV / NEXT NAVIGATION PADDLES */}
      <footer className="shrink-0 bg-stone-900/95 border-t border-stone-800 px-3 sm:px-4 py-2.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleGoPrev}
          disabled={!prevPage}
          className="h-14 sm:h-16 min-w-[140px] sm:min-w-[230px] px-4 sm:px-5 rounded-2xl bg-stone-950 hover:bg-stone-800 border-2 border-stone-700 hover:border-amber-500/70 disabled:opacity-35 disabled:hover:bg-stone-950 disabled:hover:border-stone-700 flex items-center justify-start gap-3 transition cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          <CaretLeft className="w-7 h-7 sm:w-8 sm:h-8 text-amber-400 shrink-0" weight="bold" />
          <div className="text-left min-w-0">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-stone-400">
              Previous
            </div>
            <div className="font-display font-bold text-sm sm:text-base text-stone-100 truncate max-w-[140px] sm:max-w-[180px]">
              {prevPage ? prevPage.shortLabel : 'Start'}
            </div>
          </div>
        </button>

        <div className="flex flex-col items-center justify-center min-w-0 px-2 text-center">
          <div className="flex items-center gap-2">
            <span className="font-mono font-black text-sm sm:text-base text-amber-300 tracking-wide">
              PAGE {activeIndex + 1} / {efbPages.length}
            </span>
            {isCurrentPinned && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/45 text-amber-300 font-mono text-[10px] font-bold uppercase">
                <BookmarkSimple className="w-3 h-3" weight="fill" />
                <span>Dog-Eared</span>
              </span>
            )}
          </div>
          <div className="font-display font-semibold text-xs sm:text-sm text-stone-300 truncate max-w-full">
            {activePage?.title}
          </div>
        </div>

        <button
          type="button"
          onClick={handleGoNext}
          disabled={!nextPage}
          className="h-14 sm:h-16 min-w-[140px] sm:min-w-[230px] px-4 sm:px-5 rounded-2xl bg-stone-950 hover:bg-stone-800 border-2 border-stone-700 hover:border-amber-500/70 disabled:opacity-35 disabled:hover:bg-stone-950 disabled:hover:border-stone-700 flex items-center justify-end gap-3 transition cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          <div className="text-right min-w-0">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-stone-400">
              Next
            </div>
            <div className="font-display font-bold text-sm sm:text-base text-stone-100 truncate max-w-[140px] sm:max-w-[180px]">
              {nextPage ? nextPage.shortLabel : 'End'}
            </div>
          </div>
          <CaretRight className="w-7 h-7 sm:w-8 sm:h-8 text-amber-400 shrink-0" weight="bold" />
        </button>
      </footer>
    </div>
  );
};
