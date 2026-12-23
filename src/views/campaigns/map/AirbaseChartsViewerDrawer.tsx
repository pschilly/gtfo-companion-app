import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneLanding,
  AirplaneTakeoff,
  ArrowsClockwise,
  ArrowSquareOut,
  Images,
  MagnifyingGlass,
  RoadHorizon,
  X,
} from '@phosphor-icons/react';
import { fetchAirbaseActiveCharts } from '../../../services/airbaseProcedureService';
import { openExternalUrl } from '../../../services/tauriBridge';
import { AirbaseChartItem, AirbaseChartType, CampaignMapAirbase } from '../../../types';
import { FloatingToolWindow } from './FloatingToolWindow';

const CHART_TYPE_META: Record<
  AirbaseChartType,
  { shortLabel: string; badgeClass: string; activeClass: string }
> = {
  ground: {
    shortLabel: 'Ground',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    activeClass: 'bg-amber-500/20 border-amber-400 text-amber-200',
  },
  departure: {
    shortLabel: 'Departure',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    activeClass: 'bg-sky-500/20 border-sky-400 text-sky-200',
  },
  arrival: {
    shortLabel: 'Arrival',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    activeClass: 'bg-emerald-500/20 border-emerald-400 text-emerald-200',
  },
};

const CHART_TYPE_ORDER: AirbaseChartType[] = ['ground', 'departure', 'arrival'];

function formatRunwayBadge(chart: AirbaseChartItem): string | null {
  const list =
    Array.isArray(chart.runways) && chart.runways.length > 0
      ? chart.runways
      : chart.runway
        ? chart.runway
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean)
        : [];
  if (list.length === 0) return null;
  return `${list.length > 1 ? 'RWYS' : 'RWY'} ${list.join(', ')}`;
}

interface AirbaseChartsViewerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  zIndex?: number;
  onFocus?: () => void;
  apiBaseUrl: string;
  airbase: CampaignMapAirbase | null;
  airbases: CampaignMapAirbase[];
  onSelectAirbase: (airbase: CampaignMapAirbase) => void;
  token?: string | null;
}

export const AirbaseChartsViewerDrawer: React.FC<AirbaseChartsViewerDrawerProps> = ({
  isOpen,
  onClose,
  zIndex = 1190,
  onFocus,
  apiBaseUrl,
  airbase,
  airbases,
  onSelectAirbase,
  token,
}) => {
  const [charts, setCharts] = useState<AirbaseChartItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | AirbaseChartType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxChart, setLightboxChart] = useState<AirbaseChartItem | null>(null);

  const loadCharts = useCallback(
    async (target: CampaignMapAirbase | null) => {
      if (!target) {
        setCharts([]);
        setError(null);
        return;
      }

      // Immediately show cached charts bundled with the map payload
      setCharts(Array.isArray(target.charts) ? target.charts : []);
      setError(null);

      if (!target.id) {
        return;
      }

      setIsLoading(true);
      try {
        const fresh = await fetchAirbaseActiveCharts(apiBaseUrl, target.id, token);
        setCharts(fresh);
      } catch (err: any) {
        setError(err?.message || 'Unable to refresh airfield charts.');
      } finally {
        setIsLoading(false);
      }
    },
    [apiBaseUrl, token]
  );

  useEffect(() => {
    if (!isOpen) return;
    setTypeFilter('all');
    setSearchQuery('');
    void loadCharts(airbase);
  }, [isOpen, airbase, loadCharts]);

  useEffect(() => {
    if (!lightboxChart) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxChart(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxChart]);

  const sortedAirbases = useMemo(
    () =>
      [...airbases]
        .filter((ab) => Boolean(ab.name))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [airbases]
  );

  const countsByType = useMemo(() => {
    const counts: Record<'all' | AirbaseChartType, number> = {
      all: charts.length,
      ground: 0,
      departure: 0,
      arrival: 0,
    };
    charts.forEach((c) => {
      if (c.type in counts) {
        counts[c.type]++;
      }
    });
    return counts;
  }, [charts]);

  const filteredCharts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return charts.filter((chart) => {
      if (typeFilter !== 'all' && chart.type !== typeFilter) return false;
      if (q) {
        const hay = [chart.title, chart.runway || '', chart.notes || '', chart.type_label]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [charts, typeFilter, searchQuery]);

  const renderTypeIcon = (type: AirbaseChartType, className = 'w-3.5 h-3.5') => {
    if (type === 'ground') return <RoadHorizon className={className} weight="duotone" />;
    if (type === 'departure') return <AirplaneTakeoff className={className} weight="duotone" />;
    return <AirplaneLanding className={className} weight="duotone" />;
  };

  if (!isOpen) return null;

  return (
    <>
      <FloatingToolWindow
        title={airbase ? `${airbase.name} — Charts` : 'Airfield Charts'}
        subtitle={
          airbase?.icao
            ? `${airbase.icao} · Ground, Departure & Arrival Plates`
            : 'Ground, Departure & Arrival Plates'
        }
        icon={<Images className="w-4 h-4 text-emerald-400" weight="duotone" />}
        badge={
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold">
            {charts.length}
          </span>
        }
        headerActions={
          <button
            type="button"
            onClick={() => void loadCharts(airbase)}
            disabled={isLoading || !airbase?.id}
            title="Refresh Charts"
            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300 hover:text-emerald-300 disabled:opacity-40 cursor-pointer"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        }
        isOpen={isOpen}
        onClose={onClose}
        initialPos={{ x: 96, y: 108 }}
        widthClass="w-[430px] max-w-[94vw]"
        maxHeightClass="max-h-[calc(100vh-120px)]"
        minWidth={320}
        minHeight={260}
        zIndex={zIndex}
        onFocus={onFocus}
      >
        <div className="p-3 space-y-3 overflow-y-auto max-h-[calc(100vh-190px)] text-xs">
          {/* Airbase Switcher & Search */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={airbase?.name || ''}
              onChange={(e) => {
                const picked = sortedAirbases.find((ab) => ab.name === e.target.value);
                if (picked) {
                  onSelectAirbase(picked);
                }
              }}
              className="h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-emerald-500/70"
            >
              {sortedAirbases.map((ab) => {
                const count = (ab.charts || []).length;
                return (
                  <option key={`${ab.id || ab.name}`} value={ab.name}>
                    {ab.name}
                    {ab.icao ? ` (${ab.icao})` : ''}
                    {count > 0 ? ` — ${count}` : ''}
                  </option>
                );
              })}
            </select>

            <div className="relative">
              <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter title, runway..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 placeholder:text-stone-500 text-xs focus:outline-none focus:border-emerald-500/70"
              />
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                typeFilter === 'all'
                  ? 'bg-stone-700/80 border-stone-500 text-white'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              All ({countsByType.all})
            </button>
            {CHART_TYPE_ORDER.map((typeKey) => {
              const meta = CHART_TYPE_META[typeKey];
              const active = typeFilter === typeKey;
              return (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setTypeFilter(typeKey)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                    active
                      ? meta.activeClass
                      : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {renderTypeIcon(typeKey, 'w-3 h-3')}
                  <span>
                    {meta.shortLabel} ({countsByType[typeKey]})
                  </span>
                </button>
              );
            })}
          </div>

          {error && (
            <div className="p-2 rounded-lg bg-rose-950/50 border border-rose-500/40 text-rose-200 text-[11px]">
              {error}
            </div>
          )}

          {/* Chart Cards */}
          {filteredCharts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-700/80 bg-stone-950/60 p-6 text-center space-y-1.5">
              <Images className="w-8 h-8 text-stone-600 mx-auto" weight="duotone" />
              <p className="text-xs font-semibold text-stone-300">
                {charts.length === 0 ? 'No charts uploaded yet' : 'No matching charts'}
              </p>
              <p className="text-[11px] text-stone-500">
                {charts.length === 0
                  ? `${airbase?.name || 'This airfield'} does not have any active ground, departure, or arrival charts.`
                  : 'Adjust your category filter or search query.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredCharts.map((chart) => {
                const meta = CHART_TYPE_META[chart.type] || CHART_TYPE_META.ground;
                const rwyLabel = formatRunwayBadge(chart);
                return (
                  <button
                    key={chart.id}
                    type="button"
                    onClick={() => setLightboxChart(chart)}
                    className="w-full rounded-xl border border-stone-800 hover:border-emerald-500/60 bg-stone-950/80 hover:bg-stone-900/80 p-2 flex gap-2.5 text-left transition cursor-pointer"
                  >
                    <div className="w-16 h-20 rounded-lg border border-stone-700 bg-white overflow-hidden shrink-0">
                      {chart.url ? (
                        <img
                          src={chart.url}
                          alt={chart.title}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-stone-900 text-stone-500">
                          <Images className="w-5 h-5" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase inline-flex items-center gap-1 ${meta.badgeClass}`}
                        >
                          {renderTypeIcon(chart.type, 'w-2.5 h-2.5')}
                          {meta.shortLabel}
                        </span>
                        {rwyLabel && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-[10px] font-mono font-bold text-stone-200">
                            {rwyLabel}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-stone-100 leading-tight">{chart.title}</div>
                      {chart.notes && (
                        <p className="text-[11px] text-stone-400 line-clamp-2">{chart.notes}</p>
                      )}
                      <span className="text-[10px] text-emerald-400/90 font-semibold block pt-0.5">
                        Click to view full-screen
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </FloatingToolWindow>

      {/* Lightbox Full-Screen Preview */}
      {lightboxChart &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setLightboxChart(null)}
            className="fixed inset-0 !m-0 z-[1550] bg-stone-950/92 backdrop-blur-md flex flex-col p-4 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={lightboxChart.title}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between gap-3 pb-3 border-b border-stone-800 shrink-0"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                      (CHART_TYPE_META[lightboxChart.type] || CHART_TYPE_META.ground).badgeClass
                    }`}
                  >
                    {lightboxChart.type_short}
                  </span>
                  <h3 className="font-display font-bold text-base text-stone-100 truncate">
                    {lightboxChart.title}
                  </h3>
                </div>
                <p className="text-xs text-stone-400 truncate mt-0.5">
                  {airbase?.name || lightboxChart.airbase_name || 'Airbase'}
                  {(airbase?.icao || lightboxChart.airbase_icao)
                    ? ` (${airbase?.icao || lightboxChart.airbase_icao})`
                    : ''}
                  {formatRunwayBadge(lightboxChart) ? ` • ${formatRunwayBadge(lightboxChart)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {lightboxChart.url && (
                  <button
                    type="button"
                    onClick={() => void openExternalUrl(lightboxChart.url!)}
                    className="h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowSquareOut className="w-4 h-4 text-emerald-400" />
                    <span>Open External</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxChart(null)}
                  className="w-9 h-9 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-white flex items-center justify-center cursor-pointer"
                  aria-label="Close chart preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto pt-4">
              {lightboxChart.url && (
                <img
                  src={lightboxChart.url}
                  alt={lightboxChart.title}
                  onClick={(e) => e.stopPropagation()}
                  className="max-w-full max-h-full object-contain rounded-lg bg-white shadow-2xl"
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
