import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowsClockwise, CaretLeft, CaretRight, WarningCircle } from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import {
  buildKneeboardPageList,
  KneeboardPageRenderer,
} from '../components/kneeboard/KneeboardPageRenderer';
import {
  KNEEBOARD_PAGE_HEIGHT,
  KNEEBOARD_PAGE_WIDTH,
} from '../components/kneeboard/KneeboardTheme';
import {
  fetchPublicKneeboardData,
  fetchPublicKneeboardFeed,
  PublicOpenKneeboardFeed,
} from '../services/openKneeboardService';
import {
  KneeboardDataPayload,
  KneeboardPageDescriptor,
  KneeboardTheme,
} from '../types/kneeboard';
import {
  captureKneeboardRoutePages,
  RouteScreenshotChunk,
} from './campaigns/map/mapScreenshot';

interface OpenKneeboardPageDescriptor {
  guid: string;
  pixelSize: { width: number; height: number };
  extraData?: Record<string, unknown>;
}

interface OpenKneeboardGlobalApi {
  EnableExperimentalFeatures?: (
    features: Array<{ name: string; version: number }>
  ) => Promise<unknown>;
  SetCursorEventsMode?: (mode: 'MouseEmulation' | 'DoodlesOnly') => Promise<unknown>;
  GetPages?: () => Promise<OpenKneeboardPageDescriptor[]>;
  SetPages?: (pages: OpenKneeboardPageDescriptor[]) => Promise<unknown>;
  addEventListener?: (
    type: string,
    listener: (ev: CustomEvent<{ page?: { guid?: string } }>) => void
  ) => void;
  removeEventListener?: (
    type: string,
    listener: (ev: CustomEvent<{ page?: { guid?: string } }>) => void
  ) => void;
}

declare global {
  interface Window {
    OpenKneeboard?: OpenKneeboardGlobalApi;
  }
}

interface IndexedOpenKneeboardPage {
  guid: string;
  descriptor: KneeboardPageDescriptor;
  width: number;
  height: number;
}

const POLL_INTERVAL_MS = 30_000;
/** High-DPI A4 portrait pixel dimensions reported to OpenKneeboard. */
const OKB_PAGE_WIDTH = 1488;
const OKB_PAGE_HEIGHT = 2105;

function makeStableGuid(seed: string): string {
  // Deterministic UUID-v4-shaped GUID so OpenKneeboard keeps doodle/page state stable across refreshes
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const p3 = (Math.imul(h1 ^ h2, 2246822507) >>> 0).toString(16).padStart(8, '0');
  const p4 = (Math.imul(h2 ^ h1, 3266489909) >>> 0).toString(16).padStart(8, '0');
  return `${p1}-${p2.slice(0, 4)}-4${p2.slice(5, 8)}-a${p3.slice(1, 4)}-${p3.slice(4, 8)}${p4}`;
}

export interface OpenKneeboardViewProps {
  token: string;
}

export const OpenKneeboardView: React.FC<OpenKneeboardViewProps> = ({ token }) => {
  const [kneeboardData, setKneeboardData] = useState<KneeboardDataPayload | null>(null);
  const [pages, setPages] = useState<IndexedOpenKneeboardPage[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [feedMeta, setFeedMeta] = useState<PublicOpenKneeboardFeed | null>(null);
  const [statusText, setStatusText] = useState<string>('Connecting to GTFO Kneeboard...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : KNEEBOARD_PAGE_WIDTH,
    h: typeof window !== 'undefined' ? window.innerHeight : KNEEBOARD_PAGE_HEIGHT,
  }));

  const isInsideOpenKneeboard =
    typeof window !== 'undefined' && Boolean(window.OpenKneeboard);
  const lastRevisionRef = useRef<string>('');
  const pagesRef = useRef<IndexedOpenKneeboardPage[]>([]);
  pagesRef.current = pages;
  const okbReadyPromiseRef = useRef<Promise<void> | null>(null);
  const routeChunkUrlsRef = useRef<string[]>([]);

  const baseUrl =
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('api')) ||
    STATIC_CONFIG.portalBaseUrl;

  useEffect(() => {
    const onResize = () => {
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      routeChunkUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      routeChunkUrlsRef.current = [];
    };
  }, []);

  // Initialize OpenKneeboard Experimental PageBasedContent + DoodlesOnly API separately
  // so an unsupported optional feature never blocks PageBasedContent.
  useEffect(() => {
    const okb = window.OpenKneeboard;
    if (!okb) return;

    let disposed = false;

    const init = async () => {
      if (okb.EnableExperimentalFeatures) {
        try {
          await okb.EnableExperimentalFeatures([
            { name: 'PageBasedContent', version: 2024073001 },
          ]);
        } catch (err) {
          console.warn('[OpenKneeboard] PageBasedContent enable failed:', err);
        }

        try {
          await okb.EnableExperimentalFeatures([
            { name: 'DoodlesOnly', version: 2024071802 },
            { name: 'SetCursorEventsMode', version: 2024071801 },
          ]);
          if (okb.SetCursorEventsMode) {
            await okb.SetCursorEventsMode('DoodlesOnly');
          }
        } catch (err) {
          console.warn('[OpenKneeboard] Optional DoodlesOnly/SetCursorEventsMode skipped:', err);
        }
      }
    };

    const handlePageChanged = (ev: CustomEvent<{ page?: { guid?: string } }>) => {
      if (disposed) return;
      const targetGuid = ev?.detail?.page?.guid;
      if (!targetGuid) return;
      const idx = pagesRef.current.findIndex((p) => p.guid === targetGuid);
      if (idx !== -1) {
        setActiveIndex(idx);
      }
    };

    okbReadyPromiseRef.current = init();
    okb.addEventListener?.('pageChanged', handlePageChanged);

    return () => {
      disposed = true;
      okb.removeEventListener?.('pageChanged', handlePageChanged);
    };
  }, []);

  // Push page descriptors to OpenKneeboard whenever pages update (after PageBasedContent is ready)
  useEffect(() => {
    const okb = window.OpenKneeboard;
    if (!okb || pages.length === 0) return;

    const syncPages = async () => {
      try {
        if (okbReadyPromiseRef.current) {
          await okbReadyPromiseRef.current;
        }
        const readyOkb = window.OpenKneeboard;
        if (!readyOkb || typeof readyOkb.SetPages !== 'function') {
          return;
        }
        if (typeof readyOkb.GetPages === 'function') {
          await readyOkb.GetPages();
        }
        await readyOkb.SetPages(
          pages.map((p) => ({
            guid: p.guid,
            pixelSize: {
              width: Math.max(1, Math.round(p.width || OKB_PAGE_WIDTH)),
              height: Math.max(1, Math.round(p.height || OKB_PAGE_HEIGHT)),
            },
            extraData: { title: p.descriptor.title },
          }))
        );
      } catch (err) {
        console.warn('[OpenKneeboard] SetPages failed:', err);
      }
    };

    void syncPages();
  }, [pages]);

  const loadFeed = useCallback(
    async (force = false) => {
      setIsRefreshing(true);
      try {
        const feed = await fetchPublicKneeboardFeed(baseUrl, token);
        setFeedMeta(feed);
        setErrorMsg(null);

        if (
          !force &&
          feed.revision &&
          feed.revision === lastRevisionRef.current &&
          pagesRef.current.length > 0
        ) {
          return;
        }

        if (!feed.flight_plan) {
          lastRevisionRef.current = feed.revision;
          setKneeboardData(null);
          setPages([]);
          setStatusText(
            'No active flight plan pinned. Use "Send to OpenKneeboard" in the GTFO Companion App.'
          );
          return;
        }

        setStatusText('Loading flight plan kneeboard data...');
        const dataRes = await fetchPublicKneeboardData(baseUrl, token);
        const kbData = dataRes.kneeboard;

        // Render 2x HiDPI offscreen route map pages when campaign map data & >=2 waypoints exist
        let routeChunks: RouteScreenshotChunk[] = [];
        const newBlobUrls: string[] = [];
        const validPts = (feed.flight_plan.route_points || []).filter(
          (p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))
        );
        if (feed.map_data && validPts.length >= 2) {
          setStatusText('Rendering high-DPI route map pages...');
          try {
            const captured = await captureKneeboardRoutePages({
              plan: feed.flight_plan,
              mapData: feed.map_data,
              selectedMissionId: (feed.flight_plan as any).mission_id ?? null,
              selectedSortieId: (feed.flight_plan as any).sortie_id ?? null,
              theme: feed.theme,
              pointsPerChunk: 3,
              showAirbasesBlue: true,
              showAirbasesRed: true,
              showAirbasesNeutral: false,
              showThreats: true,
              showSupportAssets: true,
              showFrontLine: true,
              showMissions: true,
              showBullseye: true,
              showMarkings: true,
              showContourShading: true,
              logoBase64: kbData.logo_base64 ?? null,
              squadronLogoBase64: kbData.squadron_logo_base64 ?? null,
            });
            routeChunks = captured.map((chunk) => {
              const url = URL.createObjectURL(
                new Blob([chunk.bytes.slice().buffer], { type: 'image/png' })
              );
              newBlobUrls.push(url);
              return { ...chunk, dataUrl: url };
            });
          } catch (mapErr) {
            console.warn('[OpenKneeboard] Route map capture skipped:', mapErr);
          }
        }

        const pageList = buildKneeboardPageList(kbData, {
          includeCharts: feed.include_charts,
          routeMapChunks: routeChunks,
        });

        const indexed: IndexedOpenKneeboardPage[] = pageList.map((desc) => ({
          guid: makeStableGuid(`fp:${feed.flight_plan!.id}:${desc.id}`),
          descriptor: desc,
          width: desc.routeMapChunk?.width || OKB_PAGE_WIDTH,
          height: desc.routeMapChunk?.height || OKB_PAGE_HEIGHT,
        }));

        routeChunkUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
        routeChunkUrlsRef.current = newBlobUrls;

        lastRevisionRef.current = feed.revision;
        setKneeboardData(kbData);
        setPages(indexed);
        setActiveIndex((prev) => (prev < indexed.length ? prev : 0));
        setStatusText('');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load OpenKneeboard feed.';
        if (pagesRef.current.length === 0) {
          setErrorMsg(msg);
        }
      } finally {
        setIsRefreshing(false);
      }
    },
    [baseUrl, token]
  );

  useEffect(() => {
    void loadFeed(true);
    const interval = window.setInterval(() => {
      void loadFeed(false);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [loadFeed]);

  // Keyboard left/right support for desktop browser preview
  useEffect(() => {
    if (isInsideOpenKneeboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        setActiveIndex((i) => Math.min(pagesRef.current.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isInsideOpenKneeboard]);

  const currentPage = pages[activeIndex] || null;
  const activeTheme: KneeboardTheme = feedMeta?.theme === 'light' ? 'light' : 'dark';
  const isDark = activeTheme === 'dark';
  const allDescriptors = pages.map((p) => p.descriptor);
  const fitScale = Math.min(
    viewportSize.w / KNEEBOARD_PAGE_WIDTH,
    viewportSize.h / KNEEBOARD_PAGE_HEIGHT
  );

  return (
    <div
      className={`w-screen h-screen overflow-hidden flex items-center justify-center relative select-none ${
        isDark ? 'bg-[#0c0a09] text-stone-100' : 'bg-stone-100 text-stone-900'
      }`}
    >
      {currentPage && kneeboardData ? (
        <div
          style={{
            width: `${KNEEBOARD_PAGE_WIDTH * fitScale}px`,
            height: `${KNEEBOARD_PAGE_HEIGHT * fitScale}px`,
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${KNEEBOARD_PAGE_WIDTH}px`,
              height: `${KNEEBOARD_PAGE_HEIGHT}px`,
              transformOrigin: 'top left',
              transform: `scale(${fitScale})`,
            }}
          >
            <KneeboardPageRenderer
              page={currentPage.descriptor}
              data={kneeboardData}
              pages={allDescriptors}
              pageIndex={activeIndex}
              theme={activeTheme}
            />
          </div>
        </div>
      ) : errorMsg ? (
        <div className="max-w-md p-6 rounded-2xl bg-stone-900/90 border border-rose-500/40 text-center space-y-2">
          <WarningCircle className="w-8 h-8 text-rose-400 mx-auto" />
          <div className="text-sm font-bold text-stone-100">OpenKneeboard Feed Error</div>
          <div className="text-xs text-rose-200">{errorMsg}</div>
        </div>
      ) : (
        <div className="max-w-md p-6 rounded-2xl bg-stone-900/90 border border-amber-500/30 text-center space-y-3">
          <ArrowsClockwise className="w-7 h-7 text-amber-400 animate-spin mx-auto" />
          <div className="text-sm font-bold text-amber-300 tracking-wide uppercase">
            GTFO OpenKneeboard
          </div>
          <div className="text-xs text-stone-300">{statusText}</div>
        </div>
      )}

      {/* Desktop browser preview navigation bar (hidden inside OpenKneeboard VR/overlay) */}
      {!isInsideOpenKneeboard && pages.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3 py-1.5 rounded-full bg-stone-950/90 border border-stone-700/90 shadow-2xl backdrop-blur-md text-xs font-mono text-stone-200">
          <button
            type="button"
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            disabled={activeIndex <= 0}
            className="p-1 rounded-full hover:bg-stone-800 disabled:opacity-35 cursor-pointer"
            title="Previous Page"
          >
            <CaretLeft className="w-4 h-4" />
          </button>
          <span className="px-2 font-semibold text-amber-300 whitespace-nowrap">
            P{activeIndex + 1}/{pages.length} — {currentPage?.descriptor.title}
          </span>
          <button
            type="button"
            onClick={() => setActiveIndex((i) => Math.min(pages.length - 1, i + 1))}
            disabled={activeIndex >= pages.length - 1}
            className="p-1 rounded-full hover:bg-stone-800 disabled:opacity-35 cursor-pointer"
            title="Next Page"
          >
            <CaretRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void loadFeed(true)}
            disabled={isRefreshing}
            className="p-1 rounded-full hover:bg-stone-800 text-stone-400 hover:text-amber-300 cursor-pointer"
            title="Force Refresh"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}
    </div>
  );
};
