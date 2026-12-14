import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneInFlight,
  ArrowsClockwise,
  CalendarBlank,
  Clock,
  Crosshair,
  Funnel,
  GasPump,
  HardDrives,
  Warning,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { fetchPlayerSorties } from '../services/statisticsService';
import { PlayerSortieRecord, StatisticsServerOption } from '../types';
import { PaginationBar } from './PaginationBar';

export interface PlayerSortiesSectionProps {
  memberId?: number;
  discordId?: string;
  hasUcid?: boolean;
  title?: string;
  subtitle?: string;
  emptyUcidMessage?: string;
  defaultServer?: string;
  serverOptions?: StatisticsServerOption[];
}

const PAGE_SIZE = 10;

function formatSortieDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return '—';
  }
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${secs}s`;
}

function formatSortieTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSortieTimeOnly(iso: string | null | undefined): string {
  if (!iso) return 'In Flight';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderOutcomeBadge(outcome: string): React.ReactNode {
  const normalized = (outcome || 'completed').toLowerCase();
  const styles: Record<string, { label: string; cls: string }> = {
    landed: {
      label: 'Landed',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    },
    landing: {
      label: 'Landed',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    },
    active: {
      label: 'In Flight',
      cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    },
    ejected: {
      label: 'Ejected',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    },
    eject: {
      label: 'Ejected',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    },
    crashed: {
      label: 'Crashed',
      cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    },
    crash: {
      label: 'Crashed',
      cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    },
    kia: {
      label: 'KIA',
      cls: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
    },
    pilot_dead: {
      label: 'KIA',
      cls: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
    },
    disconnect: {
      label: 'Disconnect',
      cls: 'bg-slate-800/80 text-slate-300 border-slate-600/70',
    },
    completed: {
      label: 'Completed',
      cls: 'bg-stone-800 text-stone-300 border-stone-700',
    },
  };

  const badge = styles[normalized] || {
    label: outcome || 'Completed',
    cls: 'bg-stone-800 text-stone-300 border-stone-700',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${badge.cls}`}
    >
      {badge.label}
    </span>
  );
}

function buildCombatBreakdownTitle(sortie: PlayerSortieRecord): string {
  const parts: string[] = [];
  if (sortie.kills_planes > 0) parts.push(`A2A: ${sortie.kills_planes}`);
  if (sortie.kills_helicopters > 0) parts.push(`Heli: ${sortie.kills_helicopters}`);
  if (sortie.kills_ground > 0) parts.push(`Ground: ${sortie.kills_ground}`);
  if (sortie.kills_sams > 0) parts.push(`SAM: ${sortie.kills_sams}`);
  if (sortie.kills_ships > 0) parts.push(`Ship: ${sortie.kills_ships}`);
  if (sortie.pvp_kills > 0 || sortie.pvp_deaths > 0) {
    parts.push(`PvP: ${sortie.pvp_kills}K/${sortie.pvp_deaths}D`);
  }
  if (sortie.teamkills > 0) parts.push(`Teamkills: ${sortie.teamkills}`);
  return parts.join(' | ');
}

export const PlayerSortiesSection: React.FC<PlayerSortiesSectionProps> = ({
  memberId,
  discordId,
  hasUcid = true,
  title = 'Sortie Log',
  subtitle = 'Individual DCSServerBot flight sorties across GTFO servers',
  emptyUcidMessage = 'Your portal account does not have a linked DCS UCID yet. Link your DCS account via the DCS Server Bot to view individual sortie logs.',
  defaultServer = '',
  serverOptions,
}) => {
  const { settings, userSession } = useApp();

  const [selectedServer, setSelectedServer] = useState(defaultServer);
  const [selectedAirframe, setSelectedAirframe] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [sorties, setSorties] = useState<PlayerSortieRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [apiServers, setApiServers] = useState<StatisticsServerOption[]>([]);
  const [airframes, setAirframes] = useState<string[]>([]);
  const [dcsAvailable, setDcsAvailable] = useState(true);
  const [resolvedHasUcid, setResolvedHasUcid] = useState(hasUcid);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    setSelectedServer(defaultServer);
    setCurrentPage(1);
  }, [defaultServer]);

  useEffect(() => {
    setResolvedHasUcid(hasUcid);
  }, [hasUcid]);

  const loadSorties = useCallback(
    async (silent = false) => {
      if (!hasUcid) {
        setSorties([]);
        setTotal(0);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      const reqId = ++requestIdRef.current;

      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetchPlayerSorties(
          settings.memberPortalApiUrl,
          {
            memberId,
            discordId,
            serverName: selectedServer || undefined,
            airframe: selectedAirframe || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            limit: PAGE_SIZE,
            offset: (currentPage - 1) * PAGE_SIZE,
          },
          userSession?.accessToken
        );

        if (reqId !== requestIdRef.current) return;

        setSorties(Array.isArray(res.sorties) ? res.sorties : []);
        setTotal(typeof res.total === 'number' ? res.total : 0);
        setDcsAvailable(res.dcs_available ?? true);
        setResolvedHasUcid(res.has_ucid ?? hasUcid);
        if (Array.isArray(res.servers) && res.servers.length > 0) {
          setApiServers(res.servers);
        }
        if (Array.isArray(res.airframes)) {
          setAirframes(res.airframes);
        }
        if (res.error) {
          setErrorMessage(res.error);
        }
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load player sorties right now.'
        );
      } finally {
        if (reqId === requestIdRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [
      currentPage,
      dateFrom,
      dateTo,
      discordId,
      hasUcid,
      memberId,
      selectedAirframe,
      selectedServer,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
    ]
  );

  useEffect(() => {
    void loadSorties(false);
  }, [loadSorties]);

  const effectiveServers = useMemo(() => {
    const merged = new Map<string, string>();
    for (const srv of serverOptions || []) {
      merged.set(srv.value, srv.label);
    }
    for (const srv of apiServers) {
      if (!merged.has(srv.value)) {
        merged.set(srv.value, srv.label);
      }
    }
    return Array.from(merged.entries()).map(([value, label]) => ({ value, label }));
  }, [apiServers, serverOptions]);

  const hasActiveFilters = Boolean(selectedServer || selectedAirframe || dateFrom || dateTo);

  const handleClearFilters = () => {
    setSelectedServer('');
    setSelectedAirframe('');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
  };

  return (
    <section className="rounded-2xl border border-stone-800 bg-stone-900/75 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <AirplaneInFlight className="w-5 h-5 text-amber-400 shrink-0" weight="duotone" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-base text-stone-100 truncate">{title}</h2>
              {resolvedHasUcid && total > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-amber-300 font-mono text-[11px] font-bold tabular-nums">
                  {total.toLocaleString()}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSorties(true)}
            disabled={isRefreshing || isLoading}
            className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise
              className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {!resolvedHasUcid ? (
        <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 text-xs text-stone-400">
          {emptyUcidMessage}
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-stone-800/90 bg-stone-950/60 p-3.5">
            <label className="space-y-1">
              <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                <HardDrives className="w-3.5 h-3.5 text-sky-400" />
                Server
              </span>
              <select
                value={selectedServer}
                onChange={(e) => {
                  setSelectedServer(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
              >
                <option value="">All Servers</option>
                {effectiveServers.map((srv) => (
                  <option key={srv.value} value={srv.value}>
                    {srv.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                <Funnel className="w-3.5 h-3.5 text-amber-400" />
                Airframe
              </span>
              <select
                value={selectedAirframe}
                onChange={(e) => {
                  setSelectedAirframe(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
              >
                <option value="">All Airframes</option>
                {airframes.map((af) => (
                  <option key={af} value={af}>
                    {af}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                <CalendarBlank className="w-3.5 h-3.5 text-emerald-400" />
                Date From
              </span>
              <input
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
              />
            </label>

            <label className="space-y-1">
              <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                <CalendarBlank className="w-3.5 h-3.5 text-emerald-400" />
                Date To
              </span>
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
              />
            </label>
          </div>

          {!dcsAvailable && (
            <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3 flex items-center gap-2.5 text-xs text-amber-300">
              <Warning className="w-4 h-4 text-amber-400 shrink-0" weight="duotone" />
              <span>
                {errorMessage ||
                  'DCSServerBot sortie telemetry is temporarily unreachable. Try refreshing shortly.'}
              </span>
            </div>
          )}

          {dcsAvailable && errorMessage && (
            <div className="rounded-xl border border-red-800/70 bg-red-950/30 p-3 text-xs text-red-300">
              {errorMessage}
            </div>
          )}

          {isLoading ? (
            <div className="rounded-xl border border-stone-800 bg-stone-950/60 py-10 text-center text-xs text-stone-400">
              Loading player sorties...
            </div>
          ) : sorties.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 bg-stone-950/50 py-10 px-4 text-center space-y-2">
              <p className="text-sm font-semibold text-stone-300">No sorties found</p>
              <p className="text-xs text-stone-400">
                {hasActiveFilters
                  ? 'Try adjusting or clearing your server, airframe, or date range filters.'
                  : 'No recorded flight sorties were returned for this pilot yet.'}
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-stone-800 bg-stone-950/65">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-800 bg-stone-950/90 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      <th className="py-2.5 px-3.5">Date / Window</th>
                      <th className="py-2.5 px-3.5">Server &amp; Mission</th>
                      <th className="py-2.5 px-3.5">Airframe</th>
                      <th className="py-2.5 px-3.5">Duration</th>
                      <th className="py-2.5 px-3.5">Route</th>
                      <th className="py-2.5 px-3.5">Combat</th>
                      <th className="py-2.5 px-3.5 text-right">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/75">
                    {sorties.map((sortie) => {
                      const combatTitle = buildCombatBreakdownTitle(sortie);
                      const serverLabel =
                        effectiveServers.find((s) => s.value === sortie.server_name)?.label ||
                        sortie.server_name ||
                        'Unknown Server';

                      return (
                        <tr
                          key={sortie.id}
                          className="hover:bg-stone-900/60 transition-colors align-middle"
                        >
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <div className="font-medium text-stone-200">
                              {formatSortieTimestamp(sortie.hop_on)}
                            </div>
                            <div className="text-[11px] text-stone-500 font-mono">
                              End: {formatSortieTimeOnly(sortie.hop_off)}
                            </div>
                          </td>

                          <td className="py-2.5 px-3.5 min-w-[200px]">
                            <div className="font-semibold text-sky-300 truncate max-w-[260px]">
                              {serverLabel}
                            </div>
                            <div className="text-[11px] text-stone-400 truncate max-w-[280px]">
                              {sortie.mission_name || 'Standard Mission'}
                              {sortie.theatre ? ` · ${sortie.theatre}` : ''}
                            </div>
                          </td>

                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-stone-900 border border-stone-700/80 font-mono text-[11px] text-amber-300">
                              {sortie.airframe || 'Unknown'}
                            </span>
                          </td>

                          <td className="py-2.5 px-3.5 whitespace-nowrap font-mono text-stone-200 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-stone-500" />
                              {formatSortieDuration(sortie.duration_seconds)}
                            </span>
                          </td>

                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <div className="flex flex-col gap-0.5">
                              {sortie.departure || sortie.arrival ? (
                                <span className="text-stone-200 truncate max-w-[200px]">
                                  {sortie.departure || 'Unknown'} &rarr; {sortie.arrival || '—'}
                                </span>
                              ) : (
                                <span className="text-stone-500">—</span>
                              )}
                              {(sortie.refuelings ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-cyan-300">
                                  <GasPump className="w-3 h-3 shrink-0" />
                                  {sortie.refuelings} AAR
                                </span>
                              )}
                            </div>
                          </td>

                          <td
                            className="py-2.5 px-3.5 whitespace-nowrap"
                            title={combatTitle || undefined}
                          >
                            <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                              <Crosshair className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                              <span className="text-stone-100 font-semibold">
                                {sortie.kills}K
                              </span>
                              <span className="text-stone-500">/</span>
                              <span className="text-stone-300">{sortie.deaths}D</span>
                              {sortie.teamkills > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px]">
                                  {sortie.teamkills} TK
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            {renderOutcomeBadge(sortie.outcome)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                currentPage={currentPage}
                totalItems={total}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                itemLabel="sorties"
              />
            </>
          )}
        </>
      )}
    </section>
  );
};
