import React, { useEffect, useRef, useState } from 'react';
import {
  KneeboardDataPayload,
  KneeboardPageDescriptor,
  KneeboardTheme,
} from '../../types/kneeboard';
import { RouteScreenshotChunk } from '../../views/campaigns/map/mapScreenshot';
import { AirfieldChartPage, RouteMapPage } from './KneeboardChartPage';
import { LoadoutPage, RoutePage, SummaryPage, TargetsPage } from './KneeboardCorePages';
import { StandardKneeboardPage } from './KneeboardStandardPage';
import {
  CmdsPage,
  CommPage,
  RecoveryPage,
  SupportPage,
  WeatherPage,
} from './KneeboardSystemsPages';
import { KNEEBOARD_PAGE_HEIGHT, KNEEBOARD_PAGE_WIDTH } from './KneeboardTheme';

const WAYPOINTS_PER_ROUTE_PAGE = 20;

export interface BuildKneeboardPagesOptions {
  includeCharts?: boolean;
  selectedChartIds?: Set<number> | number[] | null;
  includeStandardPages?: boolean;
  selectedStandardPageIds?: Set<number> | number[] | null;
  routeMapChunks?: RouteScreenshotChunk[];
}

export function buildKneeboardPageList(
  data: KneeboardDataPayload,
  options: BuildKneeboardPagesOptions = {}
): KneeboardPageDescriptor[] {
  const {
    includeCharts = true,
    selectedChartIds = null,
    includeStandardPages = true,
    selectedStandardPageIds = null,
    routeMapChunks = [],
  } = options;
  const pages: KneeboardPageDescriptor[] = [];

  pages.push({
    id: 'summary',
    kind: 'summary',
    title: 'Overview',
  });

  const totalWaypoints = data.points?.length ?? 0;
  if (totalWaypoints <= WAYPOINTS_PER_ROUTE_PAGE) {
    pages.push({
      id: 'route-1',
      kind: 'route',
      title: 'Route',
      routeSlice: { start: 0, end: totalWaypoints, part: 1, totalParts: 1 },
    });
  } else {
    const totalParts = Math.ceil(totalWaypoints / WAYPOINTS_PER_ROUTE_PAGE);
    for (let part = 1; part <= totalParts; part++) {
      const start = (part - 1) * WAYPOINTS_PER_ROUTE_PAGE;
      const end = Math.min(totalWaypoints, part * WAYPOINTS_PER_ROUTE_PAGE);
      pages.push({
        id: `route-${part}`,
        kind: 'route',
        title: `Route (${part}/${totalParts})`,
        routeSlice: { start, end, part, totalParts },
      });
    }
  }

  if (data.target_points?.length > 0) {
    pages.push({
      id: 'targets',
      kind: 'targets',
      title: 'Targets',
    });
  }

  pages.push({
    id: 'loadout',
    kind: 'loadout',
    title: 'Loadout',
  });

  if (data.has_cmds && data.cmds_settings) {
    pages.push({
      id: 'cmds',
      kind: 'cmds',
      title: 'CMDS',
    });
  }

  pages.push({
    id: 'comm1',
    kind: 'comm1',
    title: 'COMM 1',
  });

  pages.push({
    id: 'comm2',
    kind: 'comm2',
    title: data.has_mids ? 'COMM 2 / MIDS' : 'COMM 2',
  });

  if (data.recovery_pattern) {
    pages.push({
      id: 'recovery',
      kind: 'recovery',
      title: 'Recovery',
    });
  }

  pages.push({
    id: 'support',
    kind: 'support',
    title: 'Support',
  });

  pages.push({
    id: 'weather',
    kind: 'weather',
    title: 'Weather',
  });

  // Insert route map chunks directly before trailing airfield chart pages
  if (Array.isArray(routeMapChunks) && routeMapChunks.length > 0) {
    routeMapChunks.forEach((chunk, idx) => {
      pages.push({
        id: `route-map-${chunk.id}`,
        kind: 'route_map',
        title: chunk.label || `Route Map ${idx + 1}`,
        isRouteMap: true,
        routeChunkIndex: idx,
        routeMapChunk: chunk,
      });
    });
  }

  if (includeCharts && Array.isArray(data.airfield_charts) && data.airfield_charts.length > 0) {
    const idFilter =
      selectedChartIds === null
        ? null
        : selectedChartIds instanceof Set
          ? selectedChartIds
          : new Set(selectedChartIds);

    for (const chart of data.airfield_charts) {
      if (idFilter !== null && !idFilter.has(chart.id)) {
        continue;
      }
      pages.push({
        id: `chart-${chart.id}`,
        kind: 'chart',
        title: chart.title || `${chart.airbase_icao || 'Airfield'} - ${chart.type_short}`,
        isChart: true,
        chart,
      });
    }
  }

  if (
    includeStandardPages &&
    Array.isArray(data.standard_pages) &&
    data.standard_pages.length > 0
  ) {
    const stdFilter =
      selectedStandardPageIds === null
        ? null
        : selectedStandardPageIds instanceof Set
          ? selectedStandardPageIds
          : new Set(selectedStandardPageIds);

    for (const standardPage of data.standard_pages) {
      if (stdFilter !== null && !stdFilter.has(standardPage.id)) {
        continue;
      }
      pages.push({
        id: `std-${standardPage.id}`,
        kind: 'standard',
        title: standardPage.title || 'Standard Page',
        standardPage,
      });
    }
  }

  return pages;
}

export interface KneeboardPageRendererProps {
  page: KneeboardPageDescriptor;
  data: KneeboardDataPayload;
  pages: KneeboardPageDescriptor[];
  pageIndex: number;
  theme: KneeboardTheme;
  chartSrcOverrides?: Record<number, string>;
  standardSrcOverrides?: Record<number, string>;
}

export const KneeboardPageRenderer: React.FC<KneeboardPageRendererProps> = ({
  page,
  data,
  pages,
  pageIndex,
  theme,
  chartSrcOverrides,
  standardSrcOverrides,
}) => {
  const pageNumber = pageIndex + 1;
  const totalPages = pages.length;

  switch (page.kind) {
    case 'summary':
      return (
        <SummaryPage
          data={data}
          pages={pages}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'route':
      return (
        <RoutePage
          data={data}
          slice={page.routeSlice}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'targets':
      return (
        <TargetsPage
          data={data}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'loadout':
      return (
        <LoadoutPage
          data={data}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'cmds':
      return (
        <CmdsPage
          data={data}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'comm1':
      return (
        <CommPage
          data={data}
          radioKey="comm1"
          radio={data.radios.comm1}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'comm2':
      return (
        <CommPage
          data={data}
          radioKey="comm2"
          radio={data.radios.comm2}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'recovery':
      return (
        <RecoveryPage
          data={data}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'support':
      return (
        <SupportPage
          data={data}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'weather':
      return (
        <WeatherPage
          data={data}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      );
    case 'route_map':
      return page.routeMapChunk ? (
        <RouteMapPage chunk={page.routeMapChunk} theme={theme} />
      ) : null;
    case 'chart':
      return page.chart ? (
        <AirfieldChartPage
          data={data}
          chart={page.chart}
          chartSrcOverride={chartSrcOverrides?.[page.chart.id]}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      ) : null;
    case 'standard':
      return page.standardPage ? (
        <StandardKneeboardPage
          data={data}
          page={page.standardPage}
          srcOverride={standardSrcOverrides?.[page.standardPage.id]}
          theme={theme}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      ) : null;
    default:
      return null;
  }
};

export const KneeboardScaledThumbnail: React.FC<KneeboardPageRendererProps> = (props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.16);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(w / KNEEBOARD_PAGE_WIDTH);
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: `${KNEEBOARD_PAGE_WIDTH} / ${KNEEBOARD_PAGE_HEIGHT}`,
        overflow: 'hidden',
        backgroundColor: props.theme === 'dark' ? '#0c0a09' : '#ffffff',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: `${KNEEBOARD_PAGE_WIDTH}px`,
          height: `${KNEEBOARD_PAGE_HEIGHT}px`,
          transformOrigin: 'top left',
          transform: `scale(${scale})`,
          pointerEvents: 'none',
        }}
      >
        <KneeboardPageRenderer {...props} />
      </div>
    </div>
  );
};
