import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneLanding,
  Anchor,
  ArrowsClockwise,
  CalendarBlank,
  ChartBar,
  Gauge,
  MagnifyingGlass,
  Prohibit,
  SquaresFour,
  Star,
  Trophy,
  X,
} from '@phosphor-icons/react';
import {
  DateRangePicker,
  DateRangeValue,
  getDefaultGradingBoardDateRange,
  getGradingBoardDatePresets,
} from '../../components/DateRangePicker';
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
  GradingAveragePeriod,
  GradingBoardGroupBy,
  GradingBoardLimit,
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
  scope?: 'taskforce' | 'personal' | 'member';
  memberId?: number;
  memberLabel?: string;
  groupBy?: GradingBoardGroupBy;
  compact?: boolean;
}

type BoardViewMode = 'board' | 'stats';
type SortField = 'avg_score' | 'total_passes' | 'best_score' | 'worst_score' | 'perfect_count';

const AVG_PERIOD_OPTIONS: Array<{ value: GradingAveragePeriod; label: string; shortLabel: string }> = [
  { value: 'month', label: 'This Month vs Last', shortLabel: 'This Month' },
  { value: 'quarter', label: 'This Quarter vs Last', shortLabel: 'This Quarter' },
  { value: 'year', label: 'This Year vs Last', shortLabel: 'This Year' },
  { value: 'all_time', label: 'All Time', shortLabel: 'All Time' },
];

const TRAPS_LIMIT_OPTIONS: GradingBoardLimit[] = [10, 15, 20, 25];

function formatDeltaDisplay(delta?: number | null): {
  text: string;
  colorClass: string;
  pillClass: string;
} {
  if (delta === null || delta === undefined || Number.isNaN(delta)) {
    return {
      text: '—',
      colorClass: 'text-stone-500',
      pillClass: 'bg-stone-800/80 border-stone-700 text-stone-400',
    };
  }
  if (delta > 0.004) {
    return {
      text: `▲ +${delta.toFixed(2)}`,
      colorClass: 'text-emerald-400',
      pillClass: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
    };
  }
  if (delta < -0.004) {
    return {
      text: `▼ ${delta.toFixed(2)}`,
      colorClass: 'text-rose-400',
      pillClass: 'bg-rose-500/15 border-rose-500/30 text-rose-300',
    };
  }
  return {
    text: '0.00',
    colorClass: 'text-stone-400',
    pillClass: 'bg-stone-800/80 border-stone-700 text-stone-300',
  };
}

export const GradingBoardTab: React.FC<GradingBoardTabProps> = ({
  board,
  initialPassId,
  onInitialPassHandled,
  scope = 'taskforce',
  memberId,
  memberLabel,
  groupBy,
  compact = false,
}) => {
  const { settings, userSession, devPermissionOverrides } = useApp();
  const isLso = board === 'lso';
  const isDossierScope = scope !== 'taskforce';
  const effectiveGroupBy: GradingBoardGroupBy = groupBy ?? (isDossierScope ? 'airframe' : 'pilot');
  const isAirframeGrouped = effectiveGroupBy === 'airframe';

  const gradingPresets = useMemo(() => getGradingBoardDatePresets(), []);
  const defaultDateRange = useMemo(() => getDefaultGradingBoardDateRange(), []);

  const [activeView, setActiveView] = useState<BoardViewMode>('board');
  const [avgPeriod, setAvgPeriod] = useState<GradingAveragePeriod>('month');
  const [dateRange, setDateRange] = useState<DateRangeValue>(() => getDefaultGradingBoardDateRange());
  const [useRangeAverage, setUseRangeAverage] = useState(false);
  const [trapsLimit, setTrapsLimit] = useState<GradingBoardLimit>(10);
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

  const isModalOpenRef = useRef(false);
  isModalOpenRef.current = selectedPassId !== null || showInvalidatedModal;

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

  const boardLoadSeqRef = useRef(0);

  const loadBoard = useCallback(
    async (silent = false) => {
      const seq = ++boardLoadSeqRef.current;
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
            memberId: scope === 'member' ? memberId : undefined,
            mine: scope === 'personal',
            groupBy: effectiveGroupBy,
            avgPeriod,
            dateFrom: dateRange.from || undefined,
            dateTo: dateRange.to || undefined,
            limit: trapsLimit,
            search: !isAirframeGrouped ? debouncedSearch || undefined : undefined,
            facility: facilityFilter || undefined,
            aircraft: aircraftFilter || undefined,
            flightRules: rulesFilter || undefined,
            sortBy,
            sortDirection,
          },
          userSession?.accessToken
        );
        if (seq !== boardLoadSeqRef.current) return;
        setBoardData(res);
      } catch (err) {
        if (seq !== boardLoadSeqRef.current) return;
        const msg = err instanceof Error ? err.message : 'Unable to load grading board.';
        setErrorMessage(msg);
      } finally {
        if (seq === boardLoadSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [
      aircraftFilter,
      avgPeriod,
      board,
      dateRange.from,
      dateRange.to,
      debouncedSearch,
      effectiveGroupBy,
      facilityFilter,
      isAirframeGrouped,
      memberId,
      rulesFilter,
      scope,
      settings.memberPortalApiUrl,
      sortBy,
      sortDirection,
      trapsLimit,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  useEffect(() => {
    loadBoard(false);
  }, [loadBoard]);

  // Live 15-second polling while tab is visible for the main Taskforce board
  useEffect(() => {
    if (isDossierScope) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isModalOpenRef.current) {
        loadBoard(true);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [isDossierScope, loadBoard]);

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

  const handleClosePassModal = useCallback(() => {
    setSelectedPassId(null);
    setPassDetail(null);
  }, []);

  const handleInvalidatePass = useCallback(
    async (passId: number, reason?: string) => {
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
    },
    [
      board,
      canManage,
      effectivePassCanManage,
      loadBoard,
      loadInvalidatedList,
      settings.memberPortalApiUrl,
      showInvalidatedModal,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  const handleRevalidatePass = useCallback(
    async (passId: number) => {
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
    },
    [
      board,
      canManage,
      effectivePassCanManage,
      loadBoard,
      loadInvalidatedList,
      selectedPassId,
      settings.memberPortalApiUrl,
      showInvalidatedModal,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  const handleInvalidateCircuit = useCallback(
    async (passId: number, circuitNum: number) => {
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
    },
    [
      board,
      canManage,
      effectivePassCanManage,
      loadBoard,
      loadInvalidatedList,
      settings.memberPortalApiUrl,
      showInvalidatedModal,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  const handleRevalidateCircuit = useCallback(
    async (passId: number, circuitNum: number) => {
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
    },
    [
      board,
      canManage,
      effectivePassCanManage,
      loadBoard,
      loadInvalidatedList,
      selectedPassId,
      settings.memberPortalApiUrl,
      showInvalidatedModal,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  const summary = boardData?.summary || {
    total_landings: 0,
    avg_score: 0,
    avg_passes_count: 0,
    previous_avg_score: null,
    previous_passes_count: 0,
    avg_delta: null,
    range_avg_score: 0,
    avg_period: avgPeriod,
    avg_period_label: 'This Month vs Last Month',
    avg_comparison_label: 'vs Last Month',
    perfect_passes: 0,
    perfect_percentage: 0,
    top_pilot: '—',
    top_label: '—',
    top_pilot_avg: 0,
    best_score: 0,
  };
  const pilots = boardData?.pilots || [];
  const limit = boardData?.limit || trapsLimit;
  const invalidatedCount = boardData?.invalidated_count || 0;
  const isDefaultDateRange =
    dateRange.from === defaultDateRange.from && dateRange.to === defaultDateRange.to;
  const hasActiveFilters = Boolean(
    (!isAirframeGrouped && searchInput) ||
      facilityFilter ||
      aircraftFilter ||
      rulesFilter ||
      avgPeriod !== 'month' ||
      trapsLimit !== 10 ||
      !isDefaultDateRange
  );

  const activeDatePresetLabel = useMemo(() => {
    if (!dateRange.from && !dateRange.to) return 'All Time';
    const match = gradingPresets.find(
      (preset) => preset.from === dateRange.from && preset.to === dateRange.to
    );
    if (match) return match.label;
    if (dateRange.from && dateRange.to) return `${dateRange.from} – ${dateRange.to}`;
    if (dateRange.from) return `From ${dateRange.from}`;
    return `Up to ${dateRange.to}`;
  }, [dateRange.from, dateRange.to, gradingPresets]);

  const handleDateRangeChange = useCallback(
    (nextRange: DateRangeValue) => {
      setDateRange(nextRange);
      const match = gradingPresets.find(
        (preset) => preset.from === nextRange.from && preset.to === nextRange.to
      );
      if (match?.id === 'this_month') {
        setAvgPeriod('month');
        setUseRangeAverage(false);
      } else if (match?.id === 'this_quarter') {
        setAvgPeriod('quarter');
        setUseRangeAverage(false);
      } else if (match?.id === 'this_year') {
        setAvgPeriod('year');
        setUseRangeAverage(false);
      } else if (match?.id === 'all_time') {
        setAvgPeriod('all_time');
        setUseRangeAverage(false);
      } else {
        setUseRangeAverage(true);
      }
    },
    [gradingPresets]
  );

  const activeAvgPeriodOption =
    AVG_PERIOD_OPTIONS.find((opt) => opt.value === avgPeriod) ?? AVG_PERIOD_OPTIONS[0];
  const displayAvgLabel = useRangeAverage ? activeDatePresetLabel : activeAvgPeriodOption.shortLabel;
  const displaySummaryAvg = useRangeAverage
    ? (summary.range_avg_score ?? summary.avg_score)
    : summary.avg_score;
  const hasSummaryCurrentAvg = useRangeAverage
    ? summary.total_landings > 0
    : (summary.avg_passes_count ?? summary.total_landings) > 0;
  const summaryDelta = formatDeltaDisplay(summary.avg_delta);
  const topEntryName = summary.top_label ?? summary.top_pilot;

  const avgColorClass = !hasSummaryCurrentAvg
    ? 'text-stone-400'
    : displaySummaryAvg >= 4.0
      ? 'text-emerald-400'
      : displaySummaryAvg >= 3.0
        ? 'text-amber-400'
        : 'text-red-400';

  const avgCardTitle =
    scope === 'personal'
      ? 'Your Avg Score'
      : scope === 'member' && memberLabel
        ? `${memberLabel}'s Avg Score`
        : 'TF Avg Score';

  const showAvgComparison = !useRangeAverage && avgPeriod !== 'all_time';
  const avgColumnWidth = showAvgComparison ? 96 : 70;

  const matrixPilotRows = useMemo(() => {
    if (pilots.length === 0) {
      return (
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
      );
    }

    return pilots.map((pilot) => {
      const rowDisplayLabel = pilot.row_label || pilot.pilot_name;
      const rowKey = pilot.row_key || pilot.pilot_name;
      const rowAvgScore = useRangeAverage
        ? (pilot.range_avg_score ?? pilot.avg_score)
        : pilot.avg_score;
      const hasRowCurrentAvg = useRangeAverage
        ? pilot.total_passes > 0
        : (pilot.avg_passes_count ?? pilot.total_passes) > 0;
      const avgBadge = hasRowCurrentAvg
        ? getScoreBadgeClass(rowAvgScore)
        : 'bg-stone-800/70 border-stone-700 text-stone-400';
      const rowDelta = formatDeltaDisplay(pilot.avg_delta);
      const avgTooltip = useRangeAverage
        ? `${activeDatePresetLabel} avg: ${hasRowCurrentAvg ? rowAvgScore.toFixed(2) : '—'} (${pilot.total_passes} passes)`
        : avgPeriod === 'all_time'
          ? `All-time avg: ${rowAvgScore.toFixed(2)} (${pilot.avg_passes_count ?? pilot.total_passes} passes)`
          : `${activeAvgPeriodOption.shortLabel}: ${
              hasRowCurrentAvg ? rowAvgScore.toFixed(2) : '—'
            } (${pilot.avg_passes_count ?? 0}) · Prior: ${
              pilot.previous_avg_score !== null && pilot.previous_avg_score !== undefined
                ? `${pilot.previous_avg_score.toFixed(2)} (${pilot.previous_passes_count ?? 0})`
                : 'No records'
            }`;

      return (
        <React.Fragment key={rowKey}>
          <div
            className="sticky left-0 z-20 bg-stone-900 font-semibold text-xs h-11 flex items-center truncate border-r border-stone-800 pr-2"
            title={rowDisplayLabel}
          >
            <span className="text-stone-100 truncate font-mono font-bold">
              {rowDisplayLabel}
            </span>
          </div>

          <div className="flex items-center justify-center h-11 text-xs font-mono font-semibold text-stone-300 tabular-nums">
            {pilot.total_passes}
          </div>

          <div
            className="flex flex-col items-center justify-center h-11 leading-tight"
            title={avgTooltip}
          >
            <span
              className={`px-2 py-0.5 rounded-md text-xs font-mono font-black border tabular-nums ${avgBadge}`}
            >
              {hasRowCurrentAvg ? rowAvgScore.toFixed(2) : '—'}
            </span>
            {showAvgComparison && pilot.avg_delta !== null && pilot.avg_delta !== undefined && (
              <span
                className={`text-[10px] font-mono font-bold tabular-nums mt-0.5 ${rowDelta.colorClass}`}
              >
                {rowDelta.text}
              </span>
            )}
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
              key={`${rowKey}-${idx}-${pass?.id ?? 'empty'}-${pass?.circuit_num ?? 1}`}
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
    });
  }, [activeAvgPeriodOption.shortLabel, activeDatePresetLabel, avgPeriod, board, isLso, openPassModal, pilots, showAvgComparison, useRangeAverage]);

  const statsTableRows = useMemo(() => {
    if (pilots.length === 0) {
      return (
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
      );
    }

    return pilots.map((pilot, index) => {
      const rowDisplayLabel = pilot.row_label || pilot.pilot_name;
      const rowKey = pilot.row_key || pilot.pilot_name;
      const rowAvgScore = useRangeAverage
        ? (pilot.range_avg_score ?? pilot.avg_score)
        : pilot.avg_score;
      const hasRowCurrentAvg = useRangeAverage
        ? pilot.total_passes > 0
        : (pilot.avg_passes_count ?? pilot.total_passes) > 0;
      const avgBadge = hasRowCurrentAvg
        ? getScoreBadgeClass(rowAvgScore)
        : 'bg-stone-800/70 border-stone-700 text-stone-400';
      const rowDelta = formatDeltaDisplay(pilot.avg_delta);
      return (
        <tr key={rowKey} className="hover:bg-stone-800/40 transition">
          <td className="py-3.5 px-4 font-bold text-stone-500 text-xs">
            #{index + 1}
          </td>
          <td className="py-3.5 px-4 font-bold text-white">{rowDisplayLabel}</td>
          <td className="py-3.5 px-4 text-center font-bold text-stone-300 tabular-nums">
            {pilot.total_passes}
          </td>
          <td className="py-3.5 px-4 text-center">
            <div className="inline-flex flex-col items-center">
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-black border tabular-nums ${avgBadge}`}
              >
                {hasRowCurrentAvg ? rowAvgScore.toFixed(2) : '—'}
              </span>
              {showAvgComparison &&
                pilot.avg_delta !== null &&
                pilot.avg_delta !== undefined && (
                  <span
                    className={`text-[10px] font-mono font-bold tabular-nums mt-1 ${rowDelta.colorClass}`}
                  >
                    {rowDelta.text}
                  </span>
                )}
            </div>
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
    });
  }, [isLso, pilots, showAvgComparison, useRangeAverage]);

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Task Force Scope Banner (Task Force boards only) */}
      {!isDossierScope && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
            <span>Task Force-Wide Statistics</span>
          </div>
          <span className="text-[11px] text-stone-400">
            Aggregated across all active pilots for <strong className="text-stone-200">{activeDatePresetLabel}</strong>
          </span>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          className={`rounded-xl border border-stone-800 bg-stone-900/80 ${
            compact ? 'p-3.5' : 'p-4'
          } flex items-start justify-between`}
        >
          <div>
            <div className="text-xs font-semibold text-stone-400">
              {!isDossierScope
                ? isLso
                  ? 'TF Total Recoveries'
                  : 'TF Total Landings'
                : isLso
                  ? 'Total Recoveries'
                  : 'Total Landings'}
            </div>
            <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
              {summary.total_landings.toLocaleString()}
            </div>
            <div className="text-[11px] text-stone-500 mt-1">
              {activeDatePresetLabel} · {isLso ? 'carrier passes' : 'airfield recoveries'}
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

        <div
          className={`rounded-xl border border-stone-800 bg-stone-900/80 ${
            compact ? 'p-3.5' : 'p-4'
          } flex items-start justify-between gap-2`}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-400">
              {avgCardTitle}{' '}
              <span className="text-stone-500 font-normal">({displayAvgLabel})</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2 mt-1">
              <span className={`text-2xl font-display font-bold tabular-nums ${avgColorClass}`}>
                {hasSummaryCurrentAvg ? `${displaySummaryAvg.toFixed(2)} / 5.00` : '—'}
              </span>
              {showAvgComparison && summary.avg_delta !== null && summary.avg_delta !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-md border text-[11px] font-mono font-bold tabular-nums ${summaryDelta.pillClass}`}
                >
                  {summaryDelta.text}
                </span>
              )}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 truncate">
              {useRangeAverage
                ? `${activeDatePresetLabel} average (${summary.total_landings} passes)`
                : avgPeriod === 'all_time'
                  ? 'All-time cumulative average'
                  : summary.previous_avg_score !== null && summary.previous_avg_score !== undefined
                    ? `${summary.avg_comparison_label || 'vs Prior'}: ${summary.previous_avg_score.toFixed(2)} (${summary.previous_passes_count ?? 0})`
                    : `${summary.avg_comparison_label || 'vs Prior'}: No prior records`}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 shrink-0">
            <Gauge className="w-5 h-5" weight="duotone" />
          </div>
        </div>

        <div
          className={`rounded-xl border border-stone-800 bg-stone-900/80 ${
            compact ? 'p-3.5' : 'p-4'
          } flex items-start justify-between`}
        >
          <div>
            <div className="text-xs font-semibold text-stone-400">
              {!isDossierScope ? 'TF _OK_ Perfect Rate' : '_OK_ Perfect Rate'}
            </div>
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

        <div
          className={`rounded-xl border border-stone-800 bg-stone-900/80 ${
            compact ? 'p-3.5' : 'p-4'
          } flex items-start justify-between`}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-400">
              {isAirframeGrouped ? 'Top Airframe' : !isDossierScope ? 'Top TF Pilot' : 'Top Rated Pilot'}
            </div>
            <div className="text-xl font-display font-bold text-amber-300 mt-1 truncate">
              {topEntryName}
            </div>
            <div className="text-[11px] text-stone-500 mt-1">
              {topEntryName !== '—'
                ? `Avg ${summary.top_pilot_avg.toFixed(2)} pts`
                : 'No records in range'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 shrink-0">
            <Trophy className="w-5 h-5" weight="duotone" />
          </div>
        </div>
      </div>

      {/* Top Toolbar & Filter Controls */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/75 p-3.5 space-y-3">
        {/* Row 1: View Switcher, Admin Invalidated Passes, Reset & Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-stone-950 rounded-xl border border-stone-800 shadow-sm">
              <button
                type="button"
                onClick={() => setActiveView('board')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-2 cursor-pointer ${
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
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-2 cursor-pointer ${
                  activeView === 'stats'
                    ? 'bg-stone-800 text-amber-400 shadow-sm border border-stone-700'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                <ChartBar className="w-4 h-4" weight="duotone" />
                <span>Cumulative Stats Table</span>
              </button>
            </div>

            {!isDossierScope && canManage && (
              <button
                type="button"
                onClick={handleOpenInvalidated}
                className="px-3 py-2 rounded-xl border border-red-800/70 bg-red-950/30 hover:bg-red-950/60 text-red-300 text-xs font-bold flex items-center gap-2 transition cursor-pointer"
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

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setAvgPeriod('month');
                  setUseRangeAverage(false);
                  setDateRange(getDefaultGradingBoardDateRange());
                  setTrapsLimit(10);
                  setSearchInput('');
                  setDebouncedSearch('');
                  setFacilityFilter('');
                  setAircraftFilter('');
                  setRulesFilter('');
                }}
                className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 flex items-center gap-1.5 transition cursor-pointer"
                title="Reset all filters to defaults"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => loadBoard(true)}
              disabled={isRefreshing}
              className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              title="Refresh board"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Row 2: Averages, Date Range, Traps Count & Facets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 pt-2.5 border-t border-stone-800/80">
          <label className="space-y-1">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              <Gauge className="w-3 h-3 text-amber-400" />
              Averages
            </span>
            <select
              value={avgPeriod}
              onChange={(e) => {
                setAvgPeriod(e.target.value as GradingAveragePeriod);
                setUseRangeAverage(false);
              }}
              className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
            >
              {AVG_PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              <CalendarBlank className="w-3 h-3 text-emerald-400" />
              {isLso ? 'Board Traps' : 'Board Landings'}
            </span>
            <DateRangePicker
              value={dateRange}
              onChange={handleDateRangeChange}
              presets={gradingPresets}
              placeholder="All Time"
              ariaLabel={isLso ? 'Select Board Traps Date Range' : 'Select Board Landings Date Range'}
            />
          </div>

          <div className="space-y-1">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              {isLso ? 'Traps Shown' : 'Landings Shown'}
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 h-9 rounded-lg bg-stone-950 border border-stone-800">
              {TRAPS_LIMIT_OPTIONS.map((countOpt) => {
                const active = trapsLimit === countOpt;
                return (
                  <button
                    key={countOpt}
                    type="button"
                    onClick={() => setTrapsLimit(countOpt)}
                    className={`rounded-md text-xs font-mono font-bold transition cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-stone-950 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
                    }`}
                  >
                    {countOpt}
                  </button>
                );
              })}
            </div>
          </div>

          {!isAirframeGrouped && (
            <label className="space-y-1">
              <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                <MagnifyingGlass className="w-3 h-3 text-stone-400" />
                Callsign
              </span>
              <div className="relative">
                <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search Callsign..."
                  className="w-full h-9 pl-8 pr-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                />
              </div>
            </label>
          )}

          <label className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 block">
              {isLso ? 'Carrier / Facility' : 'Facility'}
            </span>
            <select
              value={facilityFilter}
              onChange={(e) => setFacilityFilter(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
            >
              <option value="">{isLso ? 'All Carriers / Facilities' : 'All Facilities'}</option>
              {(boardData?.filter_options?.facilities || []).map((fac) => (
                <option key={fac} value={fac}>
                  {fac}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 block">
              Aircraft
            </span>
            <select
              value={aircraftFilter}
              onChange={(e) => setAircraftFilter(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
            >
              <option value="">All Aircraft</option>
              {(boardData?.filter_options?.aircraft || []).map((ac) => (
                <option key={ac} value={ac}>
                  {ac}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 block">
              {isLso ? 'Recovery Mode' : 'Flight Rules'}
            </span>
            <select
              value={rulesFilter}
              onChange={(e) => setRulesFilter(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
            >
              <option value="">{isLso ? 'All Recovery Modes' : 'All Flight Rules'}</option>
              {(boardData?.filter_options?.flight_rules || []).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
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
                gridTemplateColumns: `160px 60px ${avgColumnWidth}px 55px 55px repeat(${limit}, 44px)`,
                minWidth: `${160 + 170 + avgColumnWidth + limit * 44}px`,
              }}
            >
              {/* Header */}
              <div className="sticky left-0 z-20 bg-stone-900 font-mono font-bold text-xs tracking-wider border-r border-b border-stone-800 flex items-center justify-center pr-2 py-2 text-stone-300">
                {isAirframeGrouped ? 'AIRFRAME' : 'CALLSIGN'}
              </div>
              <div
                className="text-center font-bold text-xs flex items-center justify-center text-stone-400 py-2 border-b border-stone-800"
                title={isLso ? 'Total Carrier Passes Recorded' : 'Total Landings Recorded'}
              >
                {isLso ? 'TRAPS' : 'TOTAL'}
              </div>
              <div
                className="text-center font-bold text-xs flex items-center justify-center text-stone-400 py-2 border-b border-stone-800"
                title={`Average Score (${activeAvgPeriodOption.label})`}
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

              {/* Pilot / Airframe Rows */}
              {matrixPilotRows}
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
                  <th className="py-3 px-4">{isAirframeGrouped ? 'Airframe' : 'Callsign'}</th>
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
                {statsTableRows}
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
        onClose={handleClosePassModal}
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
