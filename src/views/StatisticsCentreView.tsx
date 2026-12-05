import React from 'react';
import { AirplaneLanding, Anchor, ChartBar } from '@phosphor-icons/react';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { useApp } from '../context/AppContext';
import { StatisticsSubTab } from '../types';
import { GradingBoardTab } from './statistics/GradingBoardTab';
import { StatisticsOverviewTab } from './statistics/StatisticsOverviewTab';

export const StatisticsCentreView: React.FC = () => {
  const {
    activeStatisticsSubTab,
    setActiveStatisticsSubTab,
    pendingStatisticsPass,
    clearPendingStatisticsPass,
  } = useApp();

  const tabs: Array<{ id: StatisticsSubTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <ChartBar className="w-4 h-4" weight="duotone" />,
    },
    {
      id: 'lso_board',
      label: 'LSO Board',
      icon: <Anchor className="w-4 h-4" weight="duotone" />,
    },
    {
      id: 'rso_board',
      label: 'RSO Board',
      icon: <AirplaneLanding className="w-4 h-4" weight="duotone" />,
    },
  ];

  const subtitle =
    activeStatisticsSubTab === 'lso_board'
      ? 'Carrier Landing Signal Officer (LSO) grading board, trap history, and interactive deck replays.'
      : activeStatisticsSubTab === 'rso_board'
        ? 'Airfield Runway Safety Officer (RSO) grading board, pattern analytics, and radar replays.'
        : 'Global Task Force Overlord Statistical Analysis Centre providing flight analytics and grading boards.';

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      {/* Header & Sub-Tab Bar */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/85 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-bold uppercase tracking-wider">
              S3 — Training
            </span>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-stone-100">
              Statistical Analysis Centre
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-stone-400">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-stone-950 rounded-xl border border-stone-800">
            {tabs.map((tab) => {
              const active = activeStatisticsSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveStatisticsSubTab(tab.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition ${
                    active
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm'
                      : 'text-stone-400 hover:text-stone-200 border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <ShareLinkButton
            target={{
              type: 'statistics',
              subTab: activeStatisticsSubTab,
            }}
            size="md"
          />
        </div>
      </div>

      {/* Sub-tab Body */}
      {activeStatisticsSubTab === 'overview' && (
        <StatisticsOverviewTab onNavigateBoard={setActiveStatisticsSubTab} />
      )}

      {activeStatisticsSubTab === 'lso_board' && (
        <GradingBoardTab
          board="lso"
          initialPassId={
            pendingStatisticsPass?.board === 'lso' ? pendingStatisticsPass.passId : null
          }
          onInitialPassHandled={clearPendingStatisticsPass}
        />
      )}

      {activeStatisticsSubTab === 'rso_board' && (
        <GradingBoardTab
          board="rso"
          initialPassId={
            pendingStatisticsPass?.board === 'rso' ? pendingStatisticsPass.passId : null
          }
          onInitialPassHandled={clearPendingStatisticsPass}
        />
      )}
    </div>
  );
};
