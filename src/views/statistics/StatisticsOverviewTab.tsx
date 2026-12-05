import React, { useCallback, useEffect, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneLanding,
  AirplaneTakeoff,
  Anchor,
  ArrowRight,
  ArrowsClockwise,
  CalendarCheck,
  Crosshair,
  Fire,
  GasPump,
  Parachute,
  Skull,
  UserCircle,
  Users,
  Warning,
} from '@phosphor-icons/react';
import { useApp } from '../../context/AppContext';
import { fetchStatisticsOverview } from '../../services/statisticsService';
import { StatisticsOverviewResponse, StatisticsSubTab } from '../../types';

interface StatisticsOverviewTabProps {
  onNavigateBoard: (tab: StatisticsSubTab) => void;
}

export const StatisticsOverviewTab: React.FC<StatisticsOverviewTabProps> = ({
  onNavigateBoard,
}) => {
  const { settings, userSession } = useApp();
  const [selectedServers, setSelectedServers] = useState<string[]>([]);
  const [overview, setOverview] = useState<StatisticsOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetchStatisticsOverview(
          settings.memberPortalApiUrl,
          {
            discordId: userSession?.id,
            servers: selectedServers,
          },
          userSession?.accessToken
        );
        setOverview(res);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load statistical overview.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      selectedServers,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  const toggleServer = (serverVal: string) => {
    setSelectedServers((prev) =>
      prev.includes(serverVal) ? prev.filter((s) => s !== serverVal) : [...prev, serverVal]
    );
  };

  if (isLoading && !overview) {
    return (
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 py-16 text-center text-sm text-stone-400">
        Loading Task Force flight statistics...
      </div>
    );
  }

  const tf = overview?.taskforce;
  const personal = overview?.personal;
  const lsoSummary = overview?.boards_summary?.lso;
  const rsoSummary = overview?.boards_summary?.rso;

  const taskforceCards = [
    {
      label: 'Flight Hours',
      value: (tf?.flight_hours ?? 0).toLocaleString(),
      icon: <AirplaneInFlight className="w-5 h-5 text-sky-400" weight="duotone" />,
      accent: 'border-sky-500/20 bg-sky-500/10',
    },
    {
      label: 'Takeoffs',
      value: (tf?.takeoffs ?? 0).toLocaleString(),
      icon: <AirplaneTakeoff className="w-5 h-5 text-amber-400" weight="duotone" />,
      accent: 'border-amber-500/20 bg-amber-500/10',
    },
    {
      label: 'Landings',
      value: (tf?.landings ?? 0).toLocaleString(),
      icon: <AirplaneLanding className="w-5 h-5 text-emerald-400" weight="duotone" />,
      accent: 'border-emerald-500/20 bg-emerald-500/10',
    },
    {
      label: 'Ejections',
      value: (tf?.ejections ?? 0).toLocaleString(),
      icon: <Parachute className="w-5 h-5 text-orange-400" weight="duotone" />,
      accent: 'border-orange-500/20 bg-orange-500/10',
    },
    {
      label: 'Crashes',
      value: (tf?.crashes ?? 0).toLocaleString(),
      icon: <Fire className="w-5 h-5 text-red-400" weight="duotone" />,
      accent: 'border-red-500/20 bg-red-500/10',
    },
    {
      label: 'Kills',
      value: (tf?.kills ?? 0).toLocaleString(),
      icon: <Crosshair className="w-5 h-5 text-rose-400" weight="duotone" />,
      accent: 'border-rose-500/20 bg-rose-500/10',
    },
    {
      label: 'Deaths',
      value: (tf?.deaths ?? 0).toLocaleString(),
      icon: <Skull className="w-5 h-5 text-stone-300" weight="duotone" />,
      accent: 'border-stone-700 bg-stone-800/80',
    },
    {
      label: 'Aerial Refuelings',
      value: (tf?.refuelings ?? 0).toLocaleString(),
      icon: <GasPump className="w-5 h-5 text-cyan-400" weight="duotone" />,
      accent: 'border-cyan-500/20 bg-cyan-500/10',
    },
  ];

  const personalCards = [
    {
      label: 'Flight Hours',
      value: (personal?.flight_hours ?? 0).toLocaleString(),
      icon: <AirplaneInFlight className="w-4 h-4 text-sky-400" weight="duotone" />,
    },
    {
      label: 'Takeoffs',
      value: (personal?.takeoffs ?? 0).toLocaleString(),
      icon: <AirplaneTakeoff className="w-4 h-4 text-amber-400" weight="duotone" />,
    },
    {
      label: 'Landings',
      value: (personal?.landings ?? 0).toLocaleString(),
      icon: <AirplaneLanding className="w-4 h-4 text-emerald-400" weight="duotone" />,
    },
    {
      label: 'Ejections',
      value: (personal?.ejections ?? 0).toLocaleString(),
      icon: <Parachute className="w-4 h-4 text-orange-400" weight="duotone" />,
    },
    {
      label: 'Crashes',
      value: (personal?.crashes ?? 0).toLocaleString(),
      icon: <Fire className="w-4 h-4 text-red-400" weight="duotone" />,
    },
    {
      label: 'Kills',
      value: (personal?.kills ?? 0).toLocaleString(),
      icon: <Crosshair className="w-4 h-4 text-rose-400" weight="duotone" />,
    },
    {
      label: 'Deaths',
      value: (personal?.deaths ?? 0).toLocaleString(),
      icon: <Skull className="w-4 h-4 text-stone-300" weight="duotone" />,
    },
    {
      label: 'Refuelings',
      value: (personal?.refuelings ?? 0).toLocaleString(),
      icon: <GasPump className="w-4 h-4 text-cyan-400" weight="duotone" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Server Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-400 mr-1">
            Server Scope:
          </span>
          <button
            type="button"
            onClick={() => setSelectedServers([])}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
              selectedServers.length === 0
                ? 'bg-amber-500 text-stone-950 border-amber-400'
                : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
            }`}
          >
            All Servers
          </button>
          {(overview?.servers || []).map((srv) => {
            const active = selectedServers.includes(srv.value);
            return (
              <button
                key={srv.value}
                type="button"
                onClick={() => toggleServer(srv.value)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  active
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                    : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                }`}
              >
                {srv.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => loadOverview(true)}
          disabled={isRefreshing}
          className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 flex items-center gap-1.5 transition"
        >
          <ArrowsClockwise
            className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-red-800/70 bg-red-950/30 p-4 text-xs text-red-300">
          {errorMessage}
        </div>
      )}

      {overview && !overview.dcs_available && (
        <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3.5 flex items-center gap-3 text-xs text-amber-300">
          <Warning className="w-5 h-5 text-amber-400 shrink-0" weight="duotone" />
          <span>
            DCSServerBot live telemetry database is currently unreachable from this portal
            environment. RSO &amp; LSO grading boards remain fully available below.
          </span>
        </div>
      )}

      {/* Task Force Flight Operations Overview */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" weight="duotone" />
            <h2 className="font-display font-bold text-base text-stone-100">
              Task Force Flight Statistics
            </h2>
          </div>
          {tf && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-stone-400 font-mono">
              <span>
                Pilots: <strong className="text-stone-200">{tf.total_players.toLocaleString()}</strong>
              </span>
              <span>•</span>
              <span>
                Sorties: <strong className="text-stone-200">{tf.total_sorties.toLocaleString()}</strong>
              </span>
              <span>•</span>
              <span>
                Avg Sortie: <strong className="text-stone-200">{tf.avg_playtime_minutes}m</strong>
              </span>
              <span>•</span>
              <span>
                PvP K/D:{' '}
                <strong className="text-stone-200">
                  {tf.pvp_kills} / {tf.pvp_deaths}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {taskforceCards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-stone-800 bg-stone-900/80 p-4 flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-stone-400">{card.label}</div>
                <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
                  {card.value}
                </div>
              </div>
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${card.accent}`}>
                {card.icon}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Personal Flight Record */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/75 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <UserCircle className="w-5 h-5 text-sky-400" weight="duotone" />
            <div>
              <h2 className="font-display font-bold text-base text-stone-100">
                Your Flight Record
              </h2>
              <p className="text-xs text-stone-400">
                Personal DCSServerBot flight telemetry &amp; sortie attendance across selected servers
              </p>
            </div>
          </div>

          {personal && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs">
              <CalendarCheck className="w-4 h-4 text-amber-400" weight="duotone" />
              <span className="text-stone-400">Operational Attendance:</span>
              <span className="font-mono font-bold text-stone-100">
                {personal.attendance.attended} / {personal.attendance.total_rsvps}
              </span>
              {personal.attendance.rate_formatted && personal.attendance.rate_formatted !== 'N/A' && (
                <span className="text-emerald-400 font-mono font-semibold">
                  ({personal.attendance.rate_formatted})
                </span>
              )}
            </div>
          )}
        </div>

        {personal && !personal.has_ucid ? (
          <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 text-xs text-stone-400">
            Your portal account does not have a linked DCS UCID yet. Link your DCS account via the
            DCS Server Bot to track your personal flight hours, takeoffs, landings, kills, and
            refuelings here.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {personalCards.map((c) => (
                <div
                  key={c.label}
                  className="rounded-xl border border-stone-800 bg-stone-950/80 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-stone-400 truncate">{c.label}</span>
                    {c.icon}
                  </div>
                  <div className="text-lg font-display font-bold text-stone-100 tabular-nums">
                    {c.value}
                  </div>
                </div>
              ))}
            </div>

            {personal && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-stone-800/80 text-xs text-stone-400 font-mono">
                <span>
                  Air-to-Air: <strong className="text-stone-200">{personal.kills_planes}</strong>
                </span>
                <span>
                  Helicopters: <strong className="text-stone-200">{personal.kills_helicopters}</strong>
                </span>
                <span>
                  Ground: <strong className="text-stone-200">{personal.kills_ground}</strong>
                </span>
                <span>
                  SAMs: <strong className="text-stone-200">{personal.kills_sams}</strong>
                </span>
                <span>
                  Ships: <strong className="text-stone-200">{personal.kills_ships}</strong>
                </span>
                <span>
                  PvP Kills: <strong className="text-emerald-400">{personal.pvp_kills}</strong>
                </span>
                <span>
                  Teamkills:{' '}
                  <strong className={personal.teamkills > 0 ? 'text-amber-400' : 'text-stone-200'}>
                    {personal.teamkills}
                  </strong>
                </span>
              </div>
            )}
          </>
        )}
      </section>

      {/* LSO & RSO Grading Boards Quick Access */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LSO Board Card */}
        <div
          onClick={() => onNavigateBoard('lso_board')}
          className="rounded-2xl border border-stone-800 bg-stone-900/80 hover:border-amber-500/50 p-5 cursor-pointer transition-all group space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0">
                <Anchor className="w-6 h-6 text-sky-400" weight="duotone" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-stone-100 group-hover:text-amber-400 transition-colors">
                  LSO Carrier Board
                </h3>
                <p className="text-xs text-stone-400">
                  Carrier traps, bolters, wires, groove &amp; deck replay analytics
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-amber-400 flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform">
              Open Board <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-3 border-t border-stone-800/80 text-center">
            <div>
              <div className="text-[11px] text-stone-400">Recoveries</div>
              <div className="text-sm font-mono font-bold text-stone-100 tabular-nums">
                {(lsoSummary?.total_landings ?? 0).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">TF Avg</div>
              <div className="text-sm font-mono font-bold text-amber-300 tabular-nums">
                {(lsoSummary?.avg_score ?? 0).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">_OK_ Rate</div>
              <div className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
                {(lsoSummary?.perfect_percentage ?? 0).toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">Top Pilot</div>
              <div className="text-sm font-mono font-bold text-stone-200 truncate">
                {lsoSummary?.top_pilot || '—'}
              </div>
            </div>
          </div>
        </div>

        {/* RSO Board Card */}
        <div
          onClick={() => onNavigateBoard('rso_board')}
          className="rounded-2xl border border-stone-800 bg-stone-900/80 hover:border-amber-500/50 p-5 cursor-pointer transition-all group space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AirplaneLanding className="w-6 h-6 text-amber-400" weight="duotone" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-stone-100 group-hover:text-amber-400 transition-colors">
                  RSO Airfield Board
                </h3>
                <p className="text-xs text-stone-400">
                  Runway patterns, multi-circuit touch-and-goes &amp; glideslope replays
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-amber-400 flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform">
              Open Board <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-3 border-t border-stone-800/80 text-center">
            <div>
              <div className="text-[11px] text-stone-400">Landings</div>
              <div className="text-sm font-mono font-bold text-stone-100 tabular-nums">
                {(rsoSummary?.total_landings ?? 0).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">TF Avg</div>
              <div className="text-sm font-mono font-bold text-amber-300 tabular-nums">
                {(rsoSummary?.avg_score ?? 0).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">_OK_ Rate</div>
              <div className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
                {(rsoSummary?.perfect_percentage ?? 0).toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">Top Pilot</div>
              <div className="text-sm font-mono font-bold text-stone-200 truncate">
                {rsoSummary?.top_pilot || '—'}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
