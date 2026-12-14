import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneInFlight,
  ArrowsOutSimple,
  Clock,
  Crosshair,
  DotsSixVertical,
  GasPump,
  ListBullets,
  Minus,
  Warning,
  X,
} from '@phosphor-icons/react';
import { PlayerSortieRecord, PlayerSortieTimelineEvent } from '../types';
import { PaginationBar } from './PaginationBar';

export interface SortieDetailModalProps {
  sortie: PlayerSortieRecord | null;
  serverLabel?: string;
  onClose: () => void;
}

export function formatSortieDuration(seconds: number | null | undefined): string {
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

export function formatSortieTimestamp(iso: string | null | undefined): string {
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

export function formatSortieTimeOnly(iso: string | null | undefined, fallback = 'In Flight'): string {
  if (!iso) return fallback;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatSortieTimeWithSeconds(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function renderSortieOutcomeBadge(outcome: string): React.ReactNode {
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

export function formatWeaponLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return 'Gun / Unknown';
  return raw
    .trim()
    .replace(/^(AIM|AGM|GBU|CBU|MK|JDAM|JSOW|BDU|RIM|SM|KH|FAB|KAB|RBK)_([0-9])/i, '$1-$2')
    .replace(/_/g, ' ');
}

export function formatRelativeOffset(
  sortieStartIso: string | null | undefined,
  eventIso: string | null | undefined
): string | null {
  if (!sortieStartIso || !eventIso) return null;
  const startMs = new Date(sortieStartIso).getTime();
  const eventMs = new Date(eventIso).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(eventMs)) return null;
  const diffSecs = Math.max(0, Math.round((eventMs - startMs) / 1000));
  const hrs = Math.floor(diffSecs / 3600);
  const mins = Math.floor((diffSecs % 3600) / 60);
  const secs = diffSecs % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `T+${hrs}:${mm}:${ss}` : `T+${mm}:${ss}`;
}

export function formatLbs(lbs: number | null | undefined): string {
  if (lbs === null || lbs === undefined || !Number.isFinite(lbs)) return '—';
  return `${Math.round(lbs).toLocaleString()} lbs`;
}

function formatFuelPercent(ratio: number | null | undefined): string | null {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return null;
  return `${Math.round(ratio * 100)}%`;
}

function getCoalitionBadge(side: string | null | undefined): { label: string; cls: string } | null {
  if (side === '2') {
    return {
      label: 'BLUEFOR',
      cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    };
  }
  if (side === '1') {
    return {
      label: 'REDFOR',
      cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    };
  }
  return null;
}

const KEY_TIMELINE_EVENTS = new Set([
  'S_EVENT_TAKEOFF',
  'S_EVENT_KILL',
  'S_EVENT_REFUELING',
  'S_EVENT_REFUELING_STOP',
  'S_EVENT_RUNWAY_TOUCH',
  'S_EVENT_LAND',
  'S_EVENT_EJECTION',
  'S_EVENT_CRASH',
  'S_EVENT_PILOT_DEAD',
  'S_EVENT_PLAYER_LEAVE_UNIT',
  'S_EVENT_DISCONNECT',
]);

function describeTimelineEvent(ev: PlayerSortieTimelineEvent): {
  label: string;
  cls: string;
  detail: string;
} {
  const code = (ev.event || '').toUpperCase();
  const weaponLabel = ev.weapon ? formatWeaponLabel(ev.weapon) : null;

  switch (code) {
    case 'S_EVENT_TAKEOFF':
      return {
        label: 'Takeoff',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        detail: ev.place ? `Departed ${ev.place}` : 'Airborne',
      };
    case 'S_EVENT_LAND':
      return {
        label: 'Landed',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        detail: ev.place ? `Full stop at ${ev.place}` : 'Landed safely',
      };
    case 'S_EVENT_RUNWAY_TOUCH':
      return {
        label: 'Touchdown',
        cls: 'bg-emerald-500/10 text-emerald-200 border-emerald-500/30',
        detail: ev.place ? `Runway touch at ${ev.place}` : 'Wheels on runway',
      };
    case 'S_EVENT_SHOT':
      return {
        label: 'Weapon Fired',
        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
        detail: [
          weaponLabel || 'Ordnance',
          ev.target_type ? `at ${ev.target_type}` : null,
          ev.comment === 'unsupported' ? '(unsupported)' : null,
        ]
          .filter(Boolean)
          .join(' '),
      };
    case 'S_EVENT_HIT':
      return {
        label: 'Hit',
        cls: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
        detail: [
          ev.target_type || 'Target',
          weaponLabel ? `with ${weaponLabel}` : null,
        ]
          .filter(Boolean)
          .join(' '),
      };
    case 'S_EVENT_KILL':
      return {
        label: 'Kill',
        cls: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
        detail: [
          ev.target_type || 'Target destroyed',
          ev.target_cat ? `(${ev.target_cat})` : null,
          weaponLabel ? `• ${weaponLabel}` : null,
        ]
          .filter(Boolean)
          .join(' '),
      };
    case 'S_EVENT_REFUELING':
      return {
        label: 'AAR Contact',
        cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
        detail: ev.target_type ? `Connected to ${ev.target_type}` : 'Started aerial refueling',
      };
    case 'S_EVENT_REFUELING_STOP': {
      const parts: string[] = [];
      if (ev.target_type) parts.push(`Tanker ${ev.target_type}`);
      if (ev.fuel_meta?.lbs !== null && ev.fuel_meta?.lbs !== undefined) {
        parts.push(`+${formatLbs(ev.fuel_meta.lbs)}`);
      }
      if (ev.fuel_meta?.secs !== null && ev.fuel_meta?.secs !== undefined) {
        parts.push(`in ${formatSortieDuration(ev.fuel_meta.secs)}`);
      }
      if (ev.fuel_meta?.total_lbs !== null && ev.fuel_meta?.total_lbs !== undefined) {
        parts.push(`Total fuel ${formatLbs(ev.fuel_meta.total_lbs)}`);
      }
      return {
        label: 'AAR Complete',
        cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
        detail: parts.length > 0 ? parts.join(' • ') : 'Disconnected from tanker',
      };
    }
    case 'S_EVENT_EJECTION':
      return {
        label: 'Ejection',
        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/45',
        detail: ev.place ? `Ejected near ${ev.place}` : 'Pilot ejected',
      };
    case 'S_EVENT_CRASH':
      return {
        label: 'Crash',
        cls: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
        detail: ev.place ? `Aircraft lost at ${ev.place}` : 'Aircraft crashed',
      };
    case 'S_EVENT_PILOT_DEAD':
      return {
        label: 'KIA',
        cls: 'bg-rose-500/25 text-rose-200 border-rose-500/50',
        detail: 'Pilot killed in action',
      };
    case 'S_EVENT_PLAYER_LEAVE_UNIT':
      return {
        label: 'Left Cockpit',
        cls: 'bg-stone-800 text-stone-300 border-stone-700',
        detail: 'Returned to spectators / slot screen',
      };
    case 'S_EVENT_DISCONNECT':
      return {
        label: 'Disconnected',
        cls: 'bg-slate-800/80 text-slate-300 border-slate-600/70',
        detail: 'Disconnected from server',
      };
    default:
      return {
        label: code.replace(/^S_EVENT_/, '').replace(/_/g, ' '),
        cls: 'bg-stone-800 text-stone-300 border-stone-700',
        detail: [ev.target_type, weaponLabel, ev.place, ev.comment].filter(Boolean).join(' • ') || 'Recorded event',
      };
  }
}

export const SortieDetailModal: React.FC<SortieDetailModalProps> = ({
  sortie,
  serverLabel,
  onClose,
}) => {
  const [timelineScope, setTimelineScope] = useState<'key' | 'all'>('key');
  const [killsPage, setKillsPage] = useState(1);
  const [killsPageSize, setKillsPageSize] = useState<5 | 10>(5);
  const [timelinePage, setTimelinePage] = useState(1);
  const [timelinePageSize, setTimelinePageSize] = useState<5 | 10>(5);

  // Floating draggable / collapsible window state (matching CampaignMissionModal)
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 48, y: 56 };
    const defaultW = Math.min(960, window.innerWidth - 32);
    const defaultH = Math.min(Math.round(window.innerHeight * 0.84), 840);
    return {
      x: Math.max(16, Math.round((window.innerWidth - defaultW) / 2)),
      y: Math.max(16, Math.round((window.innerHeight - defaultH) / 2)),
    };
  });
  const winRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ active: boolean; offsetX: number; offsetY: number }>({
    active: false,
    offsetX: 0,
    offsetY: 0,
  });

  useEffect(() => {
    const clampToViewport = () => {
      const winWidth = winRef.current?.offsetWidth || 420;
      const maxX = Math.max(8, window.innerWidth - Math.min(winWidth, 260));
      const maxY = Math.max(8, window.innerHeight - 56);
      setPos((prev) => {
        const clampedX = Math.max(8, Math.min(maxX, prev.x));
        const clampedY = Math.max(8, Math.min(maxY, prev.y));
        if (clampedX === prev.x && clampedY === prev.y) return prev;
        return { x: clampedX, y: clampedY };
      });
    };

    const rafId = window.requestAnimationFrame(clampToViewport);

    const handleMove = (e: MouseEvent) => {
      if (!dragStateRef.current.active) return;
      const winWidth = winRef.current?.offsetWidth || 420;
      const maxX = Math.max(8, window.innerWidth - Math.min(winWidth, 260));
      const maxY = Math.max(8, window.innerHeight - 56);
      const nextX = Math.max(8, Math.min(maxX, e.clientX - dragStateRef.current.offsetX));
      const nextY = Math.max(8, Math.min(maxY, e.clientY - dragStateRef.current.offsetY));
      setPos({ x: nextX, y: nextY });
    };

    const handleUp = () => {
      dragStateRef.current.active = false;
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('resize', clampToViewport);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('resize', clampToViewport);
    };
  }, [minimized, sortie?.id]);

  useEffect(() => {
    setTimelineScope('key');
    setKillsPage(1);
    setTimelinePage(1);
    setMinimized(false);
  }, [sortie?.id]);

  useEffect(() => {
    setKillsPage(1);
  }, [killsPageSize]);

  useEffect(() => {
    setTimelinePage(1);
  }, [timelineScope, timelinePageSize]);

  useEffect(() => {
    if (!sortie) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, sortie]);

  const killEvents = sortie?.kill_events ?? [];
  const refuelEvents = sortie?.refueling_events ?? [];
  const weaponsEmployed = sortie?.weapons_employed ?? [];
  const timelineEvents = sortie?.timeline_events ?? [];

  const totalFuelTakenLbs = useMemo(() => {
    if (!sortie) return 0;
    if (typeof sortie.total_fuel_taken_lbs === 'number' && sortie.total_fuel_taken_lbs > 0) {
      return sortie.total_fuel_taken_lbs;
    }
    return refuelEvents.reduce((sum, ev) => sum + Math.max(0, ev.fuel_taken_lbs ?? 0), 0);
  }, [refuelEvents, sortie]);

  const tankersUsed = useMemo(() => {
    return Array.from(
      new Set(refuelEvents.map((ev) => ev.tanker).filter((t): t is string => Boolean(t && t.trim())))
    );
  }, [refuelEvents]);

  const keyTimelineEvents = useMemo(
    () =>
      timelineEvents.filter((ev) =>
        KEY_TIMELINE_EVENTS.has((ev.event || '').toUpperCase())
      ),
    [timelineEvents]
  );

  const visibleTimelineEvents =
    timelineScope === 'key' && keyTimelineEvents.length > 0
      ? keyTimelineEvents
      : timelineEvents;

  const killsTotalPages = Math.max(1, Math.ceil(killEvents.length / killsPageSize));
  const safeKillsPage = Math.min(Math.max(1, killsPage), killsTotalPages);
  const paginatedKillEvents = useMemo(
    () =>
      killEvents.slice(
        (safeKillsPage - 1) * killsPageSize,
        safeKillsPage * killsPageSize
      ),
    [killEvents, safeKillsPage, killsPageSize]
  );

  const timelineTotalPages = Math.max(
    1,
    Math.ceil(visibleTimelineEvents.length / timelinePageSize)
  );
  const safeTimelinePage = Math.min(Math.max(1, timelinePage), timelineTotalPages);
  const paginatedTimelineEvents = useMemo(
    () =>
      visibleTimelineEvents.slice(
        (safeTimelinePage - 1) * timelinePageSize,
        safeTimelinePage * timelinePageSize
      ),
    [visibleTimelineEvents, safeTimelinePage, timelinePageSize]
  );

  if (!sortie || typeof document === 'undefined') {
    return null;
  }

  const coalitionBadge = getCoalitionBadge(sortie.side);
  const displayServer = serverLabel || sortie.server_name || 'Unknown Server';
  const aarCount = sortie.refuelings ?? refuelEvents.length;

  return createPortal(
    <div
      ref={winRef}
      style={{ left: pos.x, top: pos.y, zIndex: 1410 }}
      role="dialog"
      aria-label="Sortie Debrief Details"
      className={`fixed flex flex-col bg-stone-900/95 backdrop-blur-md border border-stone-700/90 shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden transition-[width,height,border-radius] duration-150 ${
        minimized
          ? 'w-[420px] max-w-[92vw] rounded-2xl'
          : 'w-[960px] max-w-[95vw] h-[84vh] max-h-[860px] rounded-3xl'
      }`}
    >
      {/* Draggable Window Header */}
      <div
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button, a, input')) return;
          dragStateRef.current = {
            active: true,
            offsetX: e.clientX - pos.x,
            offsetY: e.clientY - pos.y,
          };
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button, a, input')) return;
          setMinimized((m) => !m);
        }}
        className={`${
          minimized ? 'px-3.5 py-2.5' : 'px-5 py-4 border-b border-stone-800'
        } bg-stone-950/95 flex items-center justify-between gap-3 shrink-0 cursor-move select-none`}
        title="Drag to move • Double-click to collapse/expand"
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <DotsSixVertical
            className={`w-4 h-4 text-stone-500 shrink-0 ${minimized ? 'mt-0.5' : 'mt-1'}`}
            weight="bold"
          />
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-900 border border-stone-700 font-mono text-[11px] text-amber-300">
                <AirplaneInFlight className="w-3.5 h-3.5" weight="duotone" />
                {sortie.airframe || 'Unknown Airframe'}
              </span>
              {coalitionBadge && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${coalitionBadge.cls}`}
                >
                  {coalitionBadge.label}
                </span>
              )}
              {renderSortieOutcomeBadge(sortie.outcome)}
            </div>

            <h2
              className={`font-display font-bold text-stone-100 leading-tight truncate ${
                minimized ? 'text-sm' : 'text-lg'
              }`}
            >
              {displayServer}
            </h2>

            {!minimized && (
              <p className="text-xs text-stone-400 truncate">
                {sortie.mission_name || 'Standard Mission'}
                {sortie.theatre ? ` · ${sortie.theatre}` : ''} &bull;{' '}
                {formatSortieTimestamp(sortie.hop_on)} &rarr; {formatSortieTimeOnly(sortie.hop_off)}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            title={minimized ? 'Expand Sortie Debrief' : 'Collapse to Header Bar'}
          >
            {minimized ? (
              <ArrowsOutSimple className="w-4 h-4" />
            ) : (
              <Minus className="w-4 h-4" weight="bold" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-rose-400 border border-stone-800 transition-colors cursor-pointer"
            title="Close Sortie Debrief (ESC)"
            aria-label="Close sortie details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      {!minimized && (
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* 4-up KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Route & Time */}
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-3.5 space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                Flight Time &amp; Route
              </span>
              <div className="font-mono text-lg font-bold text-stone-100 tabular-nums">
                {formatSortieDuration(sortie.duration_seconds)}
              </div>
              <div className="text-xs text-stone-300 truncate">
                {sortie.departure || sortie.arrival
                  ? `${sortie.departure || 'Unknown'} → ${sortie.arrival || '—'}`
                  : 'No airfield route logged'}
              </div>
            </div>

            {/* Combat */}
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-3.5 space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                Combat Engagement
              </span>
              <div className="font-mono text-lg font-bold text-stone-100 tabular-nums">
                {sortie.kills} {sortie.kills === 1 ? 'Kill' : 'Kills'}
                <span className="text-xs font-normal text-stone-400 ml-1.5">
                  / {sortie.deaths}D
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400 font-mono">
                <span>{sortie.shots_fired ?? 0} shots</span>
                <span>&bull;</span>
                <span>{sortie.hits_landed ?? 0} hits</span>
                {sortie.pvp_kills > 0 && (
                  <span className="px-1.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px]">
                    {sortie.pvp_kills} PvP
                  </span>
                )}
                {sortie.teamkills > 0 && (
                  <span className="px-1.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px]">
                    {sortie.teamkills} TK
                  </span>
                )}
              </div>
            </div>

            {/* Aerial Refueling */}
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-3.5 space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                <GasPump className="w-3.5 h-3.5 text-cyan-400" />
                Aerial Refueling
              </span>
              <div className="font-mono text-lg font-bold text-cyan-300 tabular-nums">
                {totalFuelTakenLbs > 0 ? formatLbs(totalFuelTakenLbs) : aarCount > 0 ? `${aarCount} AAR` : 'None'}
              </div>
              <div className="text-xs text-stone-400 truncate">
                {aarCount > 0
                  ? `${aarCount} contact${aarCount === 1 ? '' : 's'}${tankersUsed.length > 0 ? ` · ${tankersUsed.join(', ')}` : ''}`
                  : 'No tanker contacts'}
              </div>
            </div>

            {/* Ordnance */}
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-3.5 space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 block">
                Ordnance Employed
              </span>
              {weaponsEmployed.length > 0 ? (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {weaponsEmployed.slice(0, 4).map((w) => (
                    <span
                      key={w.weapon}
                      title={w.weapon}
                      className="px-2 py-0.5 rounded-md bg-stone-900 border border-stone-700/80 text-[11px] font-mono text-amber-300"
                    >
                      {formatWeaponLabel(w.weapon)}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-stone-500 pt-1">No weapons telemetry</div>
              )}
            </div>
          </div>

          {/* Kills Breakdown */}
          <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-300 flex items-center gap-2">
                <Crosshair className="w-4 h-4 text-rose-400" />
                <span>Kills &amp; Targets Destroyed ({killEvents.length || sortie.kills})</span>
              </h3>

              {killEvents.length > 0 && (
                <div className="inline-flex items-center rounded-xl border border-stone-800 bg-stone-900 p-0.5 text-[11px]">
                  {([5, 10] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setKillsPageSize(size)}
                      className={`px-2 py-1 rounded-lg font-mono font-semibold cursor-pointer transition-colors ${
                        killsPageSize === size
                          ? 'bg-amber-500 text-stone-950'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {size} / pg
                    </button>
                  ))}
                </div>
              )}
            </div>

            {killEvents.length > 0 ? (
              <>
                <div className="max-h-[300px] overflow-y-auto overflow-x-auto rounded-xl border border-stone-800/90 bg-stone-950/80">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-stone-800 bg-stone-950 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        <th className="py-2 px-3">Time</th>
                        <th className="py-2 px-3">Target</th>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3">Weapon</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-800/70">
                      {paginatedKillEvents.map((ke, idx) => {
                        const offset = formatRelativeOffset(sortie.hop_on, ke.time);
                        return (
                          <tr
                            key={ke.id || `kill-${(safeKillsPage - 1) * killsPageSize + idx}`}
                            className="hover:bg-stone-900/50"
                          >
                            <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">
                              <span className="text-stone-200">{offset || formatSortieTimeWithSeconds(ke.time)}</span>
                              {offset && ke.time && (
                                <span className="text-stone-500 ml-1.5">
                                  ({formatSortieTimeWithSeconds(ke.time)})
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-stone-100">
                                  {ke.target_type || 'Unknown Target'}
                                </span>
                                {ke.is_pvp && (
                                  <span className="px-1.5 py-0.2 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-mono">
                                    PvP
                                  </span>
                                )}
                                {ke.is_teamkill && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-mono">
                                    TK
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] text-stone-300">
                                {ke.target_cat || 'Unit'}
                              </span>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap font-mono text-amber-300" title={ke.weapon || undefined}>
                              {formatWeaponLabel(ke.weapon)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  currentPage={safeKillsPage}
                  totalItems={killEvents.length}
                  pageSize={killsPageSize}
                  onPageChange={setKillsPage}
                  itemLabel="kills"
                />
              </>
            ) : sortie.kills > 0 ? (
              <div className="p-3 rounded-xl bg-stone-900/60 border border-stone-800 text-xs text-stone-300 flex flex-wrap gap-3">
                <span>Recorded {sortie.kills} kill(s):</span>
                {sortie.kills_planes > 0 && <span>{sortie.kills_planes} Air</span>}
                {sortie.kills_helicopters > 0 && <span>{sortie.kills_helicopters} Helo</span>}
                {sortie.kills_sams > 0 && <span>{sortie.kills_sams} SAM/AAA</span>}
                {sortie.kills_ground > 0 && <span>{sortie.kills_ground} Ground</span>}
                {sortie.kills_ships > 0 && <span>{sortie.kills_ships} Naval</span>}
              </div>
            ) : (
              <p className="text-xs text-stone-500">No kills recorded on this sortie.</p>
            )}
          </div>

          {/* Aerial Refueling Log */}
          {(refuelEvents.length > 0 || aarCount > 0) && (
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-300 flex items-center gap-2">
                  <GasPump className="w-4 h-4 text-cyan-400" />
                  <span>Aerial Refueling ({aarCount})</span>
                </h3>
                {totalFuelTakenLbs > 0 && (
                  <span className="text-xs font-mono text-cyan-300">
                    Total Onloaded: <strong>{formatLbs(totalFuelTakenLbs)}</strong>
                  </span>
                )}
              </div>

              {refuelEvents.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {refuelEvents.map((ref, idx) => {
                    const offset = formatRelativeOffset(sortie.hop_on, ref.time);
                    const fromPct = formatFuelPercent(ref.gauge_from);
                    const toPct = formatFuelPercent(ref.gauge_to);
                    return (
                      <div
                        key={ref.id || `aar-${idx}`}
                        className="p-3 rounded-xl bg-stone-900/75 border border-stone-800 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-mono text-[11px] font-semibold">
                              {ref.tanker || 'Tanker'}
                            </span>
                            {ref.external_bags && (
                              <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-[10px] text-stone-300">
                                Ext. Bags
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-stone-400">
                            {offset || formatSortieTimeWithSeconds(ref.time)}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-stone-500">
                              Fuel Taken
                            </div>
                            <div className="font-mono font-bold text-cyan-300">
                              {formatLbs(ref.fuel_taken_lbs)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-stone-500">
                              Transfer Duration
                            </div>
                            <div className="font-mono text-stone-200">
                              {formatSortieDuration(ref.transfer_time_seconds)}
                            </div>
                          </div>
                          {(fromPct || toPct) && (
                            <div>
                              <div className="text-[10px] uppercase tracking-wider text-stone-500">
                                Internal Gauge
                              </div>
                              <div className="font-mono text-stone-300">
                                {fromPct || '?'} &rarr; {toPct || '?'}
                              </div>
                            </div>
                          )}
                          {ref.total_fuel_lbs !== null && (
                            <div>
                              <div className="text-[10px] uppercase tracking-wider text-stone-500">
                                Post-AAR Fuel
                              </div>
                              <div className="font-mono text-stone-200">
                                {formatLbs(ref.total_fuel_lbs)}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-stone-400">
                  {aarCount} refueling contact(s) recorded without per-contact fuel telemetry.
                </p>
              )}
            </div>
          )}

          {/* Weapons Employed Table */}
          {weaponsEmployed.length > 0 && (
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                Weapons Employed
              </h3>
              <div className="overflow-x-auto rounded-xl border border-stone-800/90 bg-stone-950/80">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-800 bg-stone-950 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      <th className="py-2 px-3">Weapon</th>
                      <th className="py-2 px-3 text-right">Shots</th>
                      <th className="py-2 px-3 text-right">Hits</th>
                      <th className="py-2 px-3 text-right">Kills</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/70">
                    {weaponsEmployed.map((w) => (
                      <tr key={w.weapon} className="hover:bg-stone-900/50">
                        <td className="py-2 px-3 font-mono text-amber-300" title={w.weapon}>
                          {formatWeaponLabel(w.weapon)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-300">
                          {w.shots}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-300">
                          {w.hits}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-rose-300">
                          {w.kills}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Chronological Timeline */}
          {timelineEvents.length > 0 ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-300 flex items-center gap-2">
                  <ListBullets className="w-4 h-4 text-amber-400" />
                  <span>Sortie Event Timeline</span>
                </h3>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-xl border border-stone-800 bg-stone-900 p-0.5 text-[11px]">
                    {([5, 10] as const).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setTimelinePageSize(size)}
                        className={`px-2 py-1 rounded-lg font-mono font-semibold cursor-pointer transition-colors ${
                          timelinePageSize === size
                            ? 'bg-amber-500 text-stone-950'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {size} / pg
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex rounded-xl border border-stone-800 bg-stone-900 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTimelineScope('key')}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                        timelineScope === 'key'
                          ? 'bg-amber-500 text-stone-950'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      Key Events ({keyTimelineEvents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimelineScope('all')}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                        timelineScope === 'all'
                          ? 'bg-amber-500 text-stone-950'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      All Events ({timelineEvents.length})
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                {paginatedTimelineEvents.map((ev, idx) => {
                  const info = describeTimelineEvent(ev);
                  const offset = formatRelativeOffset(sortie.hop_on, ev.time);
                  return (
                    <div
                      key={ev.id || `ev-${(safeTimelinePage - 1) * timelinePageSize + idx}`}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-3 py-2 rounded-xl bg-stone-900/60 border border-stone-800/80 text-xs"
                    >
                      <span className="font-mono text-[11px] text-stone-400 w-20 shrink-0 tabular-nums">
                        {offset || formatSortieTimeWithSeconds(ev.time)}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${info.cls}`}
                      >
                        {info.label}
                      </span>
                      <span className="text-stone-200 flex-1 min-w-[160px]">{info.detail}</span>
                      {ev.time && (
                        <span className="text-[10px] font-mono text-stone-500 shrink-0">
                          {formatSortieTimeWithSeconds(ev.time)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                currentPage={safeTimelinePage}
                totalItems={visibleTimelineEvents.length}
                pageSize={timelinePageSize}
                onPageChange={setTimelinePage}
                itemLabel="events"
              />
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-stone-950/60 border border-stone-800 text-xs text-stone-400 flex items-center gap-2">
              <Warning className="w-4 h-4 text-stone-500 shrink-0" />
              <span>Detailed event timeline is not available for this sortie.</span>
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      {!minimized && (
        <div className="px-6 py-3.5 border-t border-stone-800 bg-stone-950/85 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
          >
            Close
          </button>
        </div>
      )}
    </div>,
    document.body
  );
};
