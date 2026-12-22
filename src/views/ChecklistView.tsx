import React from 'react';
import {
  ArrowSquareOut,
  ArrowsClockwise,
  CheckCircle,
  House,
  ListChecks,
  ShieldWarning,
} from '@phosphor-icons/react';
import { NewMemberChecklist } from '../components/NewMemberChecklist';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { isTauriRuntime } from '../services/tauriBridge';

export const ChecklistView: React.FC = () => {
  const isDesktop = isTauriRuntime();
  const {
    checklistSummary,
    syncMemberPortal,
    syncManifest,
    refreshDcsNickname,
    setActiveTab,
  } = useApp();
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const handleRefreshAll = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        syncMemberPortal(),
        syncManifest(),
        refreshDcsNickname(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="space-y-6 pb-24 w-full max-w-[2400px] mx-auto">
      {/* Hero Header Card */}
      <PageHeader
        ariaLabel="Member Readiness breadcrumb"
        breadcrumbs={[
          {
            label: 'GTFO',
            icon: <House className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('home'),
          },
          {
            label: 'Member Readiness',
            icon: <ListChecks className="w-3.5 h-3.5" />,
          },
        ]}
        badges={
          checklistSummary.allComplete ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
              <CheckCircle className="w-3 h-3 text-emerald-400" />
              Combat Ready ({checklistSummary.completedSteps}/{checklistSummary.totalSteps})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider animate-pulse">
              <ShieldWarning className="w-3 h-3 text-amber-400" />
              {checklistSummary.pendingCount} Action Item{checklistSummary.pendingCount === 1 ? '' : 's'} Pending
            </span>
          )
        }
        title="Member Readiness"
        subtitle={
          isDesktop
            ? 'Complete these 4 mandatory onboarding steps to prepare your DCS World simulator environment for official GTFO squadron sorties, training missions, and automated sortie logging.'
            : 'Verify your DCS Server Bot linkage and readiness status. Local DCS mod, livery, and callsign sync are managed through the Windows Companion Desktop App.'
        }
        actions={
          <>
            <button
              onClick={handleRefreshAll}
              disabled={isRefreshing}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span>{isRefreshing ? 'Re-checking...' : 'Re-check Status'}</span>
            </button>

            <a
              href={STATIC_CONFIG.kbUrl}
              target="_blank"
              rel="noreferrer"
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-amber-400 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <span>Onboarding SOP</span>
              <ArrowSquareOut className="w-3.5 h-3.5" />
            </a>
          </>
        }
      />

      {/* Main Checklist Card (Always Open on dedicated view) */}
      <NewMemberChecklist alwaysOpen={true} />
    </div>
  );
};
