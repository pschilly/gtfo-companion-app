import React, { useCallback, useEffect, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneLanding,
  Anchor,
  ArrowRight,
  ArrowsClockwise,
  ChartBar,
  ListBullets,
  Scroll,
  SquaresFour,
} from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import { PersonalFlightRecordSection } from '../components/PersonalFlightRecordSection';
import { PlayerSortiesSection } from '../components/PlayerSortiesSection';
import { useApp } from '../context/AppContext';
import { fetchStatisticsOverview } from '../services/statisticsService';
import { StatisticsOverviewResponse } from '../types';
import { GradingBoardTab } from './statistics/GradingBoardTab';

type FlightLogSubTab = 'overview' | 'sorties' | 'lso_board' | 'rso_board';

export const FlightLogView: React.FC = () => {
  const {
    settings,
    userSession,
    memberProfile,
    setActiveTab,
    setActiveStatisticsSubTab,
    canViewSection,
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<FlightLogSubTab>('overview');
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

  const tabs: Array<{
    id: FlightLogSubTab;
    label: string;
    icon: React.ReactNode;
    breadcrumbIcon: React.ReactNode;
    subtitle: string;
  }> = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <AirplaneInFlight className="w-4 h-4" />,
      breadcrumbIcon: <AirplaneInFlight className="w-3.5 h-3.5" />,
      subtitle:
        'DCSServerBot flight telemetry, combat record, and operational sortie attendance across GTFO servers.',
    },
    {
      id: 'sorties',
      label: 'Sortie Log',
      icon: <ListBullets className="w-4 h-4" />,
      breadcrumbIcon: <ListBullets className="w-3.5 h-3.5" />,
      subtitle:
        'Individual DCSServerBot flight sorties, weapons usage, and aerial refueling logs across GTFO servers.',
    },
    {
      id: 'lso_board',
      label: 'LSO Board',
      icon: <Anchor className="w-4 h-4" />,
      breadcrumbIcon: <Anchor className="w-3.5 h-3.5" />,
      subtitle:
        'Your personal carrier landing grades, traps, and interactive deck replays grouped by airframe.',
    },
    {
      id: 'rso_board',
      label: 'RSO Board',
      icon: <AirplaneLanding className="w-4 h-4" />,
      breadcrumbIcon: <AirplaneLanding className="w-3.5 h-3.5" />,
      subtitle:
        'Your personal airfield landing grades, pattern analytics, and radar replays grouped by airframe.',
    },
  ];

  const activeTabMeta = tabs.find((t) => t.id === activeSubTab) ?? tabs[0];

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
            onClick: () => setActiveSubTab('overview'),
          },
          {
            label: activeTabMeta.label,
            icon: activeTabMeta.breadcrumbIcon,
            badge:
              activeSubTab === 'overview' && personal
                ? `${personal.flight_hours.toLocaleString()}h`
                : undefined,
          },
        ]}
        title="Personal Flight Log"
        subtitle={activeTabMeta.subtitle}
        actions={
          <>
            {activeSubTab === 'overview' && (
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
            )}

            {activeSubTab === 'lso_board' && canViewSection('statistics_lso') && (
              <button
                type="button"
                onClick={() => {
                  setActiveStatisticsSubTab('lso_board');
                  setActiveTab('statistics');
                }}
                className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-500/40 text-sky-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Anchor className="w-3.5 h-3.5" />
                <span>Full LSO Board</span>
              </button>
            )}

            {activeSubTab === 'rso_board' && canViewSection('statistics_rso') && (
              <button
                type="button"
                onClick={() => {
                  setActiveStatisticsSubTab('rso_board');
                  setActiveTab('statistics');
                }}
                className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <AirplaneLanding className="w-3.5 h-3.5" />
                <span>Full RSO Board</span>
              </button>
            )}

            {(activeSubTab === 'overview' || activeSubTab === 'sorties') &&
              canViewSection('statistics') && (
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
              )}
          </>
        }
        footer={
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-stone-950/90 border border-stone-800 shadow-sm w-fit">
            {tabs.map((tab) => {
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
                  }`}
                >
                  <span className={isActive ? 'text-stone-950' : 'text-amber-400'}>
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {activeSubTab === 'overview' && (
        <>
          {/* Server Scope Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-400 mr-1">
                Server Scope:
              </span>
              <button
                type="button"
                onClick={() => setSelectedServers([])}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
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

          {/* Service Record Quick Navigation Footer Card */}
          <div
            onClick={() => setActiveTab('service_record')}
            className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group shadow-lg"
          >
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

            <div className="flex items-center gap-4 text-xs text-stone-400">
              <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-amber-300 font-mono font-bold shrink-0">
                {memberProfile.serviceRecordStats?.totalEntries ??
                  memberProfile.serviceRecords?.length ??
                  0}{' '}
                Entries
              </span>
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
        </>
      )}

      {activeSubTab === 'sorties' && (
        <PlayerSortiesSection
          discordId={userSession?.id || memberProfile.discordId}
          hasUcid={personal?.has_ucid ?? true}
          defaultServer={selectedServers.length === 1 ? selectedServers[0] : ''}
          serverOptions={overview?.servers}
        />
      )}

      {activeSubTab === 'lso_board' && (
        <GradingBoardTab board="lso" scope="personal" groupBy="airframe" />
      )}

      {activeSubTab === 'rso_board' && (
        <GradingBoardTab board="rso" scope="personal" groupBy="airframe" />
      )}
    </div>
  );
};
