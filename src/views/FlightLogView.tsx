import React, { useCallback, useEffect, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneLanding,
  Anchor,
  ArrowRight,
  ArrowsClockwise,
  ChartBar,
  Scroll,
  SquaresFour,
} from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import { PersonalFlightRecordSection } from '../components/PersonalFlightRecordSection';
import { PlayerSortiesSection } from '../components/PlayerSortiesSection';
import { useApp } from '../context/AppContext';
import { fetchStatisticsOverview } from '../services/statisticsService';
import { StatisticsOverviewResponse } from '../types';

export const FlightLogView: React.FC = () => {
  const {
    settings,
    userSession,
    memberProfile,
    setActiveTab,
    setActiveStatisticsSubTab,
  } = useApp();

  const [selectedServers, setSelectedServers] = useState<string[]>([]);
  const [overview, setOverview] = useState<StatisticsOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadFlightStats = useCallback(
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
            discordId: userSession?.id || memberProfile.discordId,
            servers: selectedServers,
          },
          userSession?.accessToken
        );
        setOverview(res);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load personal flight telemetry.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      memberProfile.discordId,
      selectedServers,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  useEffect(() => {
    loadFlightStats(false);
  }, [loadFlightStats]);

  const toggleServer = (serverVal: string) => {
    setSelectedServers((prev) =>
      prev.includes(serverVal) ? prev.filter((s) => s !== serverVal) : [...prev, serverVal]
    );
  };

  const personal = overview?.personal ?? null;

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Flight Log breadcrumb"
        breadcrumbs={[
          {
            label: 'Your Dossier',
            icon: <SquaresFour className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('dashboard'),
          },
          {
            label: 'Flight Log',
            icon: <AirplaneInFlight className="w-3.5 h-3.5" />,
            badge: personal ? `${personal.flight_hours.toLocaleString()}h` : undefined,
          },
        ]}
        title="Personal Flight Log"
        subtitle="DCSServerBot flight telemetry, combat record, and operational sortie attendance across GTFO servers."
        actions={
          <>
            <button
              type="button"
              onClick={() => loadFlightStats(true)}
              disabled={isRefreshing}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveStatisticsSubTab('overview');
                setActiveTab('statistics');
              }}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-500/40 text-sky-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <ChartBar className="w-3.5 h-3.5" />
              <span>Statistics Centre</span>
            </button>
          </>
        }
      />

      {/* Server Scope Filter Bar */}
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
      </div>

      {/* Expanded Personal Flight Record */}
      <PersonalFlightRecordSection
        personal={personal}
        dcsAvailable={overview?.dcs_available ?? true}
        isLoading={isLoading && !overview}
        errorMessage={errorMessage}
        variant="expanded"
      />

      {/* Individual Sortie Log */}
      <PlayerSortiesSection
        discordId={userSession?.id || memberProfile.discordId}
        hasUcid={personal?.has_ucid ?? true}
        defaultServer={selectedServers.length === 1 ? selectedServers[0] : ''}
        serverOptions={overview?.servers}
      />

      {/* Quick Navigation Footer Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          onClick={() => setActiveTab('service_record')}
          className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 cursor-pointer transition-all flex flex-col justify-between space-y-3 group shadow-lg"
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Scroll className="w-5 h-5 text-amber-400" weight="duotone" />
              </div>
              <div>
                <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-amber-400 transition-colors">
                  Service Record
                </h3>
                <p className="text-xs text-stone-400">Sorties, Promotions &amp; Citations</p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-amber-300 font-mono text-xs font-bold shrink-0">
              {memberProfile.serviceRecordStats?.totalEntries ??
                memberProfile.serviceRecords?.length ??
                0}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400 pt-2.5 border-t border-stone-800/80">
            <span>
              Attendance:{' '}
              <strong className="text-stone-200">
                {memberProfile.serviceRecordStats?.rateFormatted || 'N/A'}
              </strong>
            </span>
            <span className="text-amber-400 flex items-center gap-1 font-semibold group-hover:translate-x-0.5 transition-transform">
              View Record <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        <div
          onClick={() => {
            setActiveStatisticsSubTab('lso_board');
            setActiveTab('statistics');
          }}
          className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-sky-500/50 cursor-pointer transition-all flex flex-col justify-between space-y-3 group shadow-lg"
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0">
                <Anchor className="w-5 h-5 text-sky-400" weight="duotone" />
              </div>
              <div>
                <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-sky-300 transition-colors">
                  LSO Carrier Board
                </h3>
                <p className="text-xs text-stone-400">Carrier traps &amp; deck replays</p>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400 pt-2.5 border-t border-stone-800/80">
            <span>TF Avg: {(overview?.boards_summary?.lso?.avg_score ?? 0).toFixed(2)}</span>
            <span className="text-sky-400 flex items-center gap-1 font-semibold group-hover:translate-x-0.5 transition-transform">
              Open LSO Board <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        <div
          onClick={() => {
            setActiveStatisticsSubTab('rso_board');
            setActiveTab('statistics');
          }}
          className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 cursor-pointer transition-all flex flex-col justify-between space-y-3 group shadow-lg"
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AirplaneLanding className="w-5 h-5 text-amber-400" weight="duotone" />
              </div>
              <div>
                <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-amber-400 transition-colors">
                  RSO Airfield Board
                </h3>
                <p className="text-xs text-stone-400">Runway patterns &amp; radar replays</p>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400 pt-2.5 border-t border-stone-800/80">
            <span>TF Avg: {(overview?.boards_summary?.rso?.avg_score ?? 0).toFixed(2)}</span>
            <span className="text-amber-400 flex items-center gap-1 font-semibold group-hover:translate-x-0.5 transition-transform">
              Open RSO Board <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
