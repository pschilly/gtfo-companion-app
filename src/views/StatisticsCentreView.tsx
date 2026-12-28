import React, { useEffect } from 'react';
import { AirplaneLanding, Anchor, ChartBar, FilmStrip, GraduationCap } from '@phosphor-icons/react';
import { PageBreadcrumbItem, PageHeader } from '../components/PageHeader';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { useApp } from '../context/AppContext';
import { StatisticsSubTab } from '../types';
import { GradingBoardTab } from './statistics/GradingBoardTab';
import { StatisticsOverviewTab } from './statistics/StatisticsOverviewTab';

export const StatisticsCentreView: React.FC = () => {
  const {
    activeStatisticsSubTab,
    setActiveStatisticsSubTab,
    setActiveTab,
    canViewSection,
    pendingStatisticsPass,
    clearPendingStatisticsPass,
  } = useApp();

  const tabs: Array<{
    id: StatisticsSubTab;
    label: string;
    icon: React.ReactNode;
    breadcrumbIcon: React.ReactNode;
  }> = [
    ...(canViewSection('statistics')
      ? [
          {
            id: 'overview' as StatisticsSubTab,
            label: 'Overview',
            icon: <ChartBar className="w-4 h-4" />,
            breadcrumbIcon: <ChartBar className="w-3.5 h-3.5" />,
          },
        ]
      : []),
    ...(canViewSection('statistics_lso')
      ? [
          {
            id: 'lso_board' as StatisticsSubTab,
            label: 'LSO Board',
            icon: <Anchor className="w-4 h-4" />,
            breadcrumbIcon: <Anchor className="w-3.5 h-3.5" />,
          },
        ]
      : []),
    ...(canViewSection('statistics_rso')
      ? [
          {
            id: 'rso_board' as StatisticsSubTab,
            label: 'RSO Board',
            icon: <AirplaneLanding className="w-4 h-4" />,
            breadcrumbIcon: <AirplaneLanding className="w-3.5 h-3.5" />,
          },
        ]
      : []),
  ];

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((tab) => tab.id === activeStatisticsSubTab)) {
      setActiveStatisticsSubTab(tabs[0].id);
    }
  }, [activeStatisticsSubTab, setActiveStatisticsSubTab, tabs]);

  const activeTabMeta = tabs.find((tab) => tab.id === activeStatisticsSubTab) ?? tabs[0];

  const breadcrumbs: PageBreadcrumbItem[] = [
    { label: 'S3 - Training', icon: <GraduationCap className="w-3.5 h-3.5" /> },
    ...(activeTabMeta
      ? [
          {
            label: 'Statistical Analysis Centre',
            onClick: () => setActiveStatisticsSubTab(tabs[0].id),
          },
          {
            label: activeTabMeta.label,
            icon: activeTabMeta.breadcrumbIcon,
          },
        ]
      : [
          {
            label: 'Statistical Analysis Centre',
            icon: <ChartBar className="w-3.5 h-3.5" />,
          },
        ]),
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
      <PageHeader
        ariaLabel="Statistical Analysis Centre breadcrumb"
        breadcrumbs={breadcrumbs}
        title="Statistical Analysis Centre"
        subtitle={subtitle}
        actions={
          <>
            {tabs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-stone-950/90 border border-stone-800 shadow-sm w-fit">
                {tabs.map((tab) => {
                  const active = activeStatisticsSubTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveStatisticsSubTab(tab.id)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                          : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
                      }`}
                    >
                      <span className={active ? 'text-stone-950' : 'text-amber-400'}>
                        {tab.icon}
                      </span>
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setActiveTab('replays')}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer text-stone-400 hover:text-stone-200 hover:bg-stone-800/80"
                >
                  <span className="text-amber-400">
                    <FilmStrip className="w-4 h-4" />
                  </span>
                  <span>Tacview Replays</span>
                </button>
              </div>
            )}

            <ShareLinkButton
              target={{
                type: 'statistics',
                subTab: activeStatisticsSubTab,
              }}
              label="Share"
              className="h-10"
            />
          </>
        }
      />

      {/* Sub-tab Body */}
      {activeStatisticsSubTab === 'overview' && canViewSection('statistics') && (
        <StatisticsOverviewTab onNavigateBoard={setActiveStatisticsSubTab} />
      )}

      {activeStatisticsSubTab === 'lso_board' && canViewSection('statistics_lso') && (
        <GradingBoardTab
          board="lso"
          initialPassId={
            pendingStatisticsPass?.board === 'lso' ? pendingStatisticsPass.passId : null
          }
          onInitialPassHandled={clearPendingStatisticsPass}
        />
      )}

      {activeStatisticsSubTab === 'rso_board' && canViewSection('statistics_rso') && (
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
