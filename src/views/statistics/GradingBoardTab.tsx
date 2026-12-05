import React, { useCallback, useEffect, useState } from 'react';
import {
  AirplaneLanding,
  Anchor,
  ArrowsClockwise,
  ChartBar,
  Gauge,
  MagnifyingGlass,
  Prohibit,
  SquaresFour,
  Star,
  Trophy,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../../context/AppContext';
import {
  fetchGradingBoard,
  fetchInvalidatedPasses,
  fetchPassDetail,
  invalidatePass,
  invalidatePassCircuit,
  revalidatePass,
  revalidatePassCircuit,
} from '../../services/statisticsService';
import {
  GradingBoardResponse,
  GradingBoardType,
  GradingPassDetail,
  InvalidatedPassRecord,
} from '../../types';
import { InvalidatedPassesModal } from './InvalidatedPassesModal';
import { PassChip } from './PassChip';
import { PassDetailModal } from './PassDetailModal';
import { formatRelativeTime, getScoreBadgeClass } from './passFormatting';

interface GradingBoardTabProps {
  board: GradingBoardType;
  initialPassId?: number | null;
  onInitialPassHandled?: () => void;
}

type BoardViewMode = 'board' | 'stats';
type SortField = 'avg_score' | 'total_passes' | 'best_score' | 'worst_score' | 'perfect_count';

export const GradingBoardTab: React.FC<GradingBoardTabProps> = ({
  board,
  initialPassId,
  onInitialPassHandled,
}) => {
  const { settings, userSession, devPermissionOverrides } = useApp();
  const isLso = board === 'lso';

  const [activeView, setActiveView] = useState<BoardViewMode>('board');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [facilityFilter, setFacilityFilter] = useState('');
  const [aircraftFilter, setAircraftFilter] = useState('');
  const [rulesFilter, setRulesFilter] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('avg_score');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  const [boardData, setBoardData] = useState<GradingBoardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Pass detail modal state
  const [selectedPassId, setSelectedPassId] = useState<number | null>(null);
  const [passDetail, setPassDetail] = useState<GradingPassDetail | null>(null);
  const [passTimezone, setPassTimezone] = useState('UTC');
  const [passCanManage, setPassCanManage] = useState(false);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  // Invalidated modal state
  const [showInvalidatedModal, setShowInvalidatedModal] = useState(false);
  const [invalidatedPasses, setInvalidatedPasses] = useState<InvalidatedPassRecord[]>([]);
  const [isLoadingInvalidated, setIsLoadingInvalidated] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset filters when switching between LSO and RSO
  useEffect(() => {
    setFacilityFilter('');
    setAircraftFilter('');
    setRulesFilter('');
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedPassId(null);
    setPassDetail(null);
    setPassCanManage(false);
    setShowInvalidatedModal(false);
  }, [board]);

  const loadBoard = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);
      try {
        const res = await fetchGradingBoard(
          settings.memberPortalApiUrl,
          board,
          {
            discordId: userSession?.id,
            search: debouncedSearch || undefined,
            facility: facilityFilter || undefined,
            aircraft: aircraftFilter || undefined,
            flightRules: rulesFilter || undefined,
            sortBy,
            sortDirection,
          },
          userSession?.accessToken
        );
        setBoardData(res);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load grading board.';
        setErrorMessage(msg);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      aircraftFilter,
      board,
      debouncedSearch,
      facilityFilter,
      rulesFilter,
      settings.memberPortalApiUrl,
      sortBy,
      sortDirection,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  useEffect(() => {
    loadBoard(false);
  }, [loadBoard]);

  // Live 15-second polling while tab is visible (matching portal wire:poll)
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadBoard(true);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [loadBoard]);

  const openPassModal = useCallback(
    async (passId: number) => {
      setSelectedPassId(passId);
      setIsLoadingDetail(true);
      setDetailError(null);
      setPassCanManage(false);
      try {
        const res = await fetchPassDetail(
          settings.memberPortalApiUrl,
          board,
          passId,
          userSession?.id,
          userSession?.accessToken
        );
        setPassDetail(res.pass);
        setPassTimezone(res.timezone || 'UTC');
        setPassCanManage(Boolean(res.permissions?.can_manage));
      } catch (err) {
        setDetailError(err instanceof Error ? err.message : 'Failed to load pass details.');
        setPassDetail(null);
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [board, settings.memberPortalApiUrl, userSession?.accessToken, userSession?.id]
  );

  useEffect(() => {
    if (initialPassId && initialPassId > 0) {
      openPassModal(initialPassId);
      onInitialPassHandled?.();
    }
  }, [initialPassId, onInitialPassHandled, openPassModal]);

  const loadInvalidatedList = useCallback(async () => {
    setIsLoadingInvalidated(true);
    try {
      const res = await fetchInvalidatedPasses(
        settings.memberPortalApiUrl,
        board,
        userSession?.id,
        userSession?.accessToken
      );
      setInvalidatedPasses(res.passes || []);
    } catch {
      setInvalidatedPasses([]);
    } finally {
      setIsLoadingInvalidated(false);
    }
  }, [board, settings.memberPortalApiUrl, userSession?.accessToken, userSession?.id]);

  const handleOpenInvalidated = () => {
    setShowInvalidatedModal(true);
    loadInvalidatedList();
  };

  const resolveEffectiveCanManage = useCallback(
    (liveValue: boolean): boolean => {
      if (!import.meta.env.DEV || !devPermissionOverrides.enabled) {
        return liveValue;
      }

      const key = isLso ? 'canInvalidateLsoPass' : 'canInvalidateRsoPass';
      const explicit = devPermissionOverrides.trainingPermissions?.[key];
      if (explicit !== undefined) {
        return Boolean(explicit);
      }

      if (devPermissionOverrides.forceRecordsReadOnly) {
        return false;
      }

      if (
        devPermissionOverrides.mapPermissions.isSuperAdmin === false &&
        devPermissionOverrides.mapPermissions.isCouncil === false
      ) {
        return false;
      }

      return liveValue;
    },
    [devPermissionOverrides, isLso]
  );

  const canManage = resolveEffectiveCanManage(Boolean(boardData?.permissions?.can_manage));
  const effectivePassCanManage = resolveEffectiveCanManage(
    passDetail ? passCanManage : Boolean(boardData?.permissions?.can_manage)
  );

  useEffect(() => {
    if (!canManage) {
      setShowInvalidatedModal(false);
    }
  }, [canManage]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(field);
      setSortDirection('desc');
    }
  };

  const handleInvalidatePass = async (passId: number, reason?: string) => {
    if (!userSession?.id || (!canManage && !effectivePassCanManage)) return;
    setIsMutating(true);
    setDetailError(null);
    try {
      const res = await invalidatePass(
        settings.memberPortalApiUrl,
        board,
        passId,
        userSession.id,
        reason,
        userSession.accessToken
      );
      setPassDetail(res.pass);
      await loadBoard(true);
      if (showInvalidatedModal) await loadInvalidatedList();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to invalidate pass.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleRevalidatePass = async (passId: number) => {
    if (!userSession?.id || (!canManage && !effectivePassCanManage)) return;
    setIsMutating(true);
    setDetailError(null);
    try {
      const res = await revalidatePass(
        settings.memberPortalApiUrl,
        board,
        passId,
        userSession.id,
        userSession.accessToken
      );
      if (selectedPassId === passId) {
        setPassDetail(res.pass);
      }
      await loadBoard(true);
      if (showInvalidatedModal) await loadInvalidatedList();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to revalidate pass.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleInvalidateCircuit = async (passId: number, circuitNum: number) => {
    if (!userSession?.id || (!canManage && !effectivePassCanManage)) return;
    setIsMutating(true);
    setDetailError(null);
    try {
      const res = await invalidatePassCircuit(
        settings.memberPortalApiUrl,
        board,
        passId,
        circuitNum,
        userSession.id,
        undefined,
        userSession.accessToken
      );
      setPassDetail(res.pass);
      await loadBoard(true);
      if (showInvalidatedModal) await loadInvalidatedList();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to invalidate circuit.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleRevalidateCircuit = async (passId: number, circuitNum: number) => {
    if (!userSession?.id || (!canManage && !effectivePassCanManage)) return;
    setIsMutating(true);
    setDetailError(null);
    try {
      const res = await revalidatePassCircuit(
        settings.memberPortalApiUrl,
        board,
        passId,
        circuitNum,
        userSession.id,
        userSession.accessToken
      );
      if (selectedPassId === passId) {
        setPassDetail(res.pass);
      }
      await loadBoard(true);
      if (showInvalidatedModal) await loadInvalidatedList();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to revalidate circuit.');
    } finally {
      setIsMutating(false);
    }
  };

  const summary = boardData?.summary || {
    total_landings: 0,
    avg_score: 0,
    perfect_passes: 0,
    perfect_percentage: 0,
    top_pilot: '—',
    top_pilot_avg: 0,
    best_score: 0,
  };
  const pilots = boardData?.pilots || [];
  const limit = boardData?.limit || 15;
  const invalidatedCount = boardData?.invalidated_count || 0;
  const hasActiveFilters = Boolean(
    searchInput || facilityFilter || aircraftFilter || rulesFilter
  );

  const avgColorClass =
    summary.avg_score >= 4.0
      ? 'text-emerald-400'
      : summary.avg_score >= 3.0
        ? 'text-amber-400'
        : summary.total_landings === 0
          ? 'text-stone-400'
          : 'text-red-400';

  return (
    <div className="space-y-5">
      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-stone-800 bg-stone-900/80 p-4 flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-stone-400">
              {isLso ? 'Total Recoveries' : 'Total Landings'}
            </div>
            <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
              {summary.total_landings.toLocaleString()}
            </div>
            <div className="text-[11px] text-stone-500 mt-1">
              {isLso ? 'Carrier traps & passes recorded' : 'Airfield recoveries recorded'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400">
            {isLso ? (
              <Anchor className="w-5 h-5" weight="duotone" />
            ) : (
              <AirplaneLanding className="w-5 h-5" weight="duotone" />
            )}
          </div>
        </div>

        <div className="rounded-xl border border-stone-800 bg-stone-900/80 p-4 flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-stone-400">TF Avg Score</div>
            <div className={`text-2xl font-display font-bold mt-1 tabular-nums ${avgColorClass}`}>
              {summary.avg_score.toFixed(2)} / 5.00
            </div>
            <div className="text-[11px] text-stone-500 mt-1">
              {isLso ? 'Cumulative score across carrier sorties' : 'Cumulative score across sorties'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Gauge className="w-5 h-5" weight="duotone" />
          </div>
        </div>

        <div className="rounded-xl border border-stone-800 bg-stone-900/80 p-4 flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-stone-400">_OK_ Perfect Rate</div>
            <div className="text-2xl font-display font-bold text-emerald-400 mt-1 tabular-nums">
              {summary.perfect_percentage.toFixed(1)}%
            </div>
            <div className="text-[11px] text-stone-500 mt-1">
              {summary.perfect_passes} perfect passes recorded
            </div>
          </div>
          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Star className="w-5 h-5" weight="duotone" />
          </div>
        </div>

        <div className="rounded-xl border border-stone-800 bg-stone-900/80 p-4 flex items-start justify-between">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-400">Top Rated Pilot</div>
            <div className="text-xl font-display font-bold text-amber-300 mt-1 truncate">
              {summary.top_pilot}
            </div>
            <div className="text-[11px] text-stone-500 mt-1">
              {summary.top_pilot !== '—'
                ? `Avg ${summary.top_pilot_avg.toFixed(2)} pts`
                : 'No records yet'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 shrink-0">
            <Trophy className="w-5 h-5" weight="duotone" />
          </div>
        </div>
      </div>

      {/* Top Toolbar: View Switcher, Filters & Admin Invalidated Passes */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-stone-900 rounded-xl border border-stone-800 shadow-sm">
            <button
              type="button"
              onClick={() => setActiveView('board')}
              className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 ${
                activeView === 'board'
                  ? 'bg-stone-800 text-amber-400 shadow-sm border border-stone-700'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              <SquaresFour className="w-4 h-4" weight="duotone" />
              <span>{isLso ? 'LSO Board Matrix' : 'RSO Board Matrix'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('stats')}
              className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 ${
                activeView === 'stats'
                  ? 'bg-stone-800 text-amber-400 shadow-sm border border-stone-700'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              <ChartBar className="w-4 h-4" weight="duotone" />
              <span>Cumulative Stats Table</span>
            </button>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={handleOpenInvalidated}
              className="px-3 py-2 rounded-xl border border-red-800/70 bg-red-950/30 hover:bg-red-950/60 text-red-300 text-xs font-bold flex items-center gap-2 transition"
            >
              <Prohibit className="w-4 h-4 text-red-400" weight="duotone" />
              <span>Invalidated Passes</span>
              {invalidatedCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-mono tabular-nums leading-none">
                  {invalidatedCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial min-w-[180px]">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Callsign..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <select
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="">{isLso ? 'All Carriers / Facilities' : 'All Facilities'}</option>
            {(boardData?.filter_options?.facilities || []).map((fac) => (
              <option key={fac} value={fac}>
                {fac}
              </option>
            ))}
          </select>

          <select
            value={aircraftFilter}
            onChange={(e) => setAircraftFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="">All Aircraft</option>
            {(boardData?.filter_options?.aircraft || []).map((ac) => (
              <option key={ac} value={ac}>
                {ac}
              </option>
            ))}
          </select>

          <select
            value={rulesFilter}
            onChange={(e) => setRulesFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="">{isLso ? 'All Recovery Modes' : 'All Flight Rules'}</option>
            {(boardData?.filter_options?.flight_rules || []).map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setFacilityFilter('');
                setAircraftFilter('');
                setRulesFilter('');
              }}
              className="px-2.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 flex items-center gap-1 transition"
              title="Reset filters"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => loadBoard(true)}
            disabled={isRefreshing}
            className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-400 transition"
            title="Refresh board"
          >
            <ArrowsClockwise className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Grade Legend */}
      <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border border-stone-800 bg-stone-900/70 text-xs font-medium">
        <span className="font-bold text-stone-400 uppercase tracking-wider mr-1 text-[11px]">
          Legend:
        </span>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-emerald-500 ring-1 ring-emerald-300" />
          <span className="font-bold text-stone-100">_OK_ (5.0 pts)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-green-500" />
          <span className="font-bold text-stone-100">OK (4.0 pts)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-yellow-400" />
          <span className="font-bold text-stone-100">(OK) (3.0 pts)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-amber-600" />
          <span className="font-bold text-stone-100">(C) (2.0 pts)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-blue-600" />
          <span className="font-bold text-stone-100">
            {isLso ? '--- / BOLTER (1.0 pt)' : '--- (1.0 pt)'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3.5 h-3.5 rounded bg-red-600" />
          <span className="font-bold text-stone-100">WO / CUT (0.0 pts)</span>
        </div>
        <div className="flex items-center gap-1.5 md:ml-auto">
          <div className="w-3.5 h-3.5 rounded-full bg-indigo-950 border border-indigo-500 flex items-center justify-center text-[7px] text-indigo-300 font-bold">
            {isLso ? 'C' : 'I'}
          </div>
          <span className="text-stone-400">
            {isLso ? 'CASE II / III / Night' : 'IFR Pass'}
          </span>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-red-800/70 bg-red-950/30 p-4 text-xs text-red-300">
          Failed to load {board.toUpperCase()} board: {errorMessage}
        </div>
      )}

      {/* Main Content */}
      {isLoading && !boardData ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 py-16 text-center text-sm text-stone-400">
          Loading {board.toUpperCase()} board data...
        </div>
      ) : activeView === 'board' ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-4">
          <div className="overflow-x-auto">
            <div
              className="grid gap-2 pb-2"
              style={{
                gridTemplateColumns: `160px 60px 70px 55px 55px repeat(${limit}, 44px)`,
                minWidth: `${160 + 240 + limit * 44}px`,
              }}
            >
              {/* Header */}
              <div className="sticky left-0 z-20 bg-stone-900 font-mono font-bold text-xs tracking-wider border-r border-b border-stone-800 flex items-center justify-center pr-2 py-2 text-stone-300">
                CALLSIGN
              </div>
              <div
                className="text-center font-bold text-xs flex items-center justify-center text-stone-400 py-2 border-b border-stone-800"
                title={isLso ? 'Total Carrier Passes Recorded' : 'Total Landings Recorded'}
              >
                {isLso ? 'TRAPS' : 'TOTAL'}
              </div>
              <div
                className="text-center font-bold text-xs flex items-center justify-center text-stone-400 py-2 border-b border-stone-800"
                title="Cumulative Average Score"
              >
                AVG
              </div>
              <div
                className="text-center font-bold text-xs flex items-center justify-center text-emerald-400 py-2 border-b border-stone-800"
                title="Best Score"
              >
                BEST
              </div>
              <div
                className="text-center font-bold text-xs flex items-center justify-center text-rose-400 py-2 border-r border-b border-stone-800 pr-2"
                title="Worst Score"
              >
                WORST
              </div>

              {Array.from({ length: limit }, (_, idx) => (
                <div
                  key={idx}
                  className="text-center font-bold text-xs flex items-center justify-center text-stone-500 py-2 border-b border-stone-800"
                >
                  #{idx + 1}
                </div>
              ))}

              {/* Pilot Rows */}
              {pilots.length === 0 ? (
                <div className="col-span-full py-12 text-center text-sm text-stone-400">
                  {isLso ? (
                    <Anchor className="w-12 h-12 mx-auto mb-3 opacity-30" weight="duotone" />
                  ) : (
                    <AirplaneLanding className="w-12 h-12 mx-auto mb-3 opacity-30" weight="duotone" />
                  )}
                  <p className="font-medium">
                    No {board.toUpperCase()} landing records found matching current filters.
                  </p>
                </div>
              ) : (
                pilots.map((pilot) => {
                  const avgBadge = getScoreBadgeClass(pilot.avg_score);
                  return (
                    <React.Fragment key={pilot.pilot_name}>
                      <div
                        className="sticky left-0 z-20 bg-stone-900 font-semibold text-xs h-11 flex items-center truncate border-r border-stone-800 pr-2"
                        title={pilot.pilot_name}
                      >
                        <span className="text-stone-100 truncate font-mono font-bold">
                          {pilot.pilot_name}
                        </span>
                      </div>

                      <div className="flex items-center justify-center h-11 text-xs font-mono font-semibold text-stone-300 tabular-nums">
                        {pilot.total_passes}
                      </div>

                      <div className="flex items-center justify-center h-11">
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-mono font-black border tabular-nums ${avgBadge}`}
                        >
                          {pilot.avg_score.toFixed(2)}
                        </span>
                      </div>

                      <div
                        className="flex items-center justify-center h-11 text-xs font-mono font-bold text-emerald-400 tabular-nums"
                        title={`Best: ${pilot.best_grade} (${pilot.best_score} pts)`}
                      >
                        {pilot.best_score.toFixed(1)}
                      </div>

                      <div
                        className="flex items-center justify-center h-11 text-xs font-mono font-bold text-rose-400 border-r border-stone-800 pr-2 tabular-nums"
                        title={`Worst: ${pilot.worst_grade} (${pilot.worst_score} pts)`}
                      >
                        {pilot.worst_score.toFixed(1)}
                      </div>

                      {pilot.passes.map((pass, idx) => (
                        <div
                          key={`${pilot.pilot_name}-${idx}-${pass?.id ?? 'empty'}-${pass?.circuit_num ?? 1}`}
                          className="flex items-center justify-center h-11"
                        >
                          {pass ? (
                            <PassChip pass={pass} board={board} onSelect={openPassModal} />
                          ) : (
                            <div className="w-9 h-9 rounded-lg border border-dashed border-stone-800 opacity-40" />
                          )}
                        </div>
                      ))}
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Cumulative Stats Table */
        <div className="rounded-2xl border border-stone-800 bg-stone-900/70 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-stone-800 text-xs font-bold uppercase tracking-wider text-stone-400 bg-stone-950/70">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Callsign</th>
                  <th
                    className="py-3 px-4 text-center cursor-pointer hover:text-amber-400 transition select-none"
                    onClick={() => handleSort('total_passes')}
                  >
                    <span className="inline-flex items-center gap-1">
                      {isLso ? 'Traps' : 'Landings'}
                      {sortBy === 'total_passes' && (
                        <span>{sortDirection === 'desc' ? '▼' : '▲'}</span>
                      )}
                    </span>
                  </th>
                  <th
                    className="py-3 px-4 text-center cursor-pointer hover:text-amber-400 transition select-none"
                    onClick={() => handleSort('avg_score')}
                  >
                    <span className="inline-flex items-center gap-1">
                      Avg Score
                      {sortBy === 'avg_score' && (
                        <span>{sortDirection === 'desc' ? '▼' : '▲'}</span>
                      )}
                    </span>
                  </th>
                  <th
                    className="py-3 px-4 text-center cursor-pointer hover:text-amber-400 transition select-none"
                    onClick={() => handleSort('best_score')}
                  >
                    <span className="inline-flex items-center gap-1">
                      {isLso ? 'Best Trap' : 'Best Landing'}
                      {sortBy === 'best_score' && (
                        <span>{sortDirection === 'desc' ? '▼' : '▲'}</span>
                      )}
                    </span>
                  </th>
                  <th
                    className="py-3 px-4 text-center cursor-pointer hover:text-amber-400 transition select-none"
                    onClick={() => handleSort('worst_score')}
                  >
                    <span className="inline-flex items-center gap-1">
                      {isLso ? 'Worst Trap' : 'Worst Landing'}
                      {sortBy === 'worst_score' && (
                        <span>{sortDirection === 'desc' ? '▼' : '▲'}</span>
                      )}
                    </span>
                  </th>
                  <th
                    className="py-3 px-4 text-center cursor-pointer hover:text-amber-400 transition select-none"
                    onClick={() => handleSort('perfect_count')}
                  >
                    <span className="inline-flex items-center gap-1">
                      _OK_ Perfect
                      {sortBy === 'perfect_count' && (
                        <span>{sortDirection === 'desc' ? '▼' : '▲'}</span>
                      )}
                    </span>
                  </th>
                  <th className="py-3 px-4 text-center">Avg Sink Rate</th>
                  <th className="py-3 px-4 text-center">Avg Centerline</th>
                  {isLso && <th className="py-3 px-4 text-center">Primary Wire</th>}
                  <th className="py-3 px-4 text-right">Last Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/80 font-mono">
                {pilots.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isLso ? 11 : 10}
                      className="py-10 text-center text-sm text-stone-400 font-sans"
                    >
                      {isLso
                        ? 'No carrier recovery records found.'
                        : 'No pilot landing records found.'}
                    </td>
                  </tr>
                ) : (
                  pilots.map((pilot, index) => {
                    const avgBadge = getScoreBadgeClass(pilot.avg_score);
                    return (
                      <tr
                        key={pilot.pilot_name}
                        className="hover:bg-stone-800/40 transition"
                      >
                        <td className="py-3.5 px-4 font-bold text-stone-500 text-xs">
                          #{index + 1}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-white">{pilot.pilot_name}</td>
                        <td className="py-3.5 px-4 text-center font-bold text-stone-300 tabular-nums">
                          {pilot.total_passes}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`px-2.5 py-1 rounded-lg text-xs font-black border tabular-nums ${avgBadge}`}
                          >
                            {pilot.avg_score.toFixed(2)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-emerald-400 tabular-nums">
                          {pilot.best_grade} ({pilot.best_score.toFixed(1)})
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-rose-400 tabular-nums">
                          {pilot.worst_grade} ({pilot.worst_score.toFixed(1)})
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-amber-400 tabular-nums">
                          {pilot.perfect_count}
                        </td>
                        <td className="py-3.5 px-4 text-center text-xs text-stone-300 tabular-nums">
                          {pilot.avg_sink_rate !== null ? `${pilot.avg_sink_rate} fpm` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-center text-xs text-stone-300 tabular-nums">
                          {pilot.avg_centerline_dev !== null
                            ? `±${pilot.avg_centerline_dev}m`
                            : '—'}
                        </td>
                        {isLso && (
                          <td className="py-3.5 px-4 text-center font-bold text-xs text-indigo-400">
                            {pilot.top_wire ? `Wire #${pilot.top_wire}` : '—'}
                          </td>
                        )}
                        <td className="py-3.5 px-4 text-right text-xs text-stone-400 font-sans">
                          {formatRelativeTime(pilot.last_time)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pass Details Modal */}
      <PassDetailModal
        isOpen={selectedPassId !== null}
        board={board}
        pass={passDetail}
        timezone={passTimezone}
        canManage={effectivePassCanManage}
        isLoading={isLoadingDetail}
        isMutating={isMutating}
        errorMessage={detailError}
        onClose={() => {
          setSelectedPassId(null);
          setPassDetail(null);
        }}
        onInvalidatePass={handleInvalidatePass}
        onRevalidatePass={handleRevalidatePass}
        onInvalidateCircuit={handleInvalidateCircuit}
        onRevalidateCircuit={handleRevalidateCircuit}
      />

      {/* Admin Invalidated Passes Modal */}
      <InvalidatedPassesModal
        isOpen={showInvalidatedModal}
        board={board}
        passes={invalidatedPasses}
        isLoading={isLoadingInvalidated}
        isSubmitting={isMutating}
        onClose={() => setShowInvalidatedModal(false)}
        onInspect={(id) => openPassModal(id)}
        onRestorePass={handleRevalidatePass}
        onRestoreCircuit={handleRevalidateCircuit}
      />
    </div>
  );
};
