import React, { useState } from 'react';
import { ArrowsClockwise, GraduationCap, SquaresFour } from '@phosphor-icons/react';
import { EvaluationReportsSection } from '../components/EvaluationReportsSection';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';

export const EvaluationReportsView: React.FC = () => {
  const { memberProfile, setActiveTab, syncMemberPortal } = useApp();
  const [isSyncing, setIsSyncing] = useState(false);

  const reports = memberProfile.evaluationReports || [];

  const handleRefresh = async () => {
    setIsSyncing(true);
    try {
      await syncMemberPortal();
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Evaluation Reports breadcrumb"
        breadcrumbs={[
          {
            label: 'Your Dossier',
            icon: <SquaresFour className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('dashboard'),
          },
          {
            label: 'Evaluation Reports',
            icon: <GraduationCap className="w-3.5 h-3.5" />,
            badge: reports.length || undefined,
          },
        ]}
        title="Evaluation Reports"
        subtitle="Qualification evaluations and checkride reports filed on your record."
        actions={
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isSyncing}
            className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            title="Sync latest evaluation reports from Member Portal"
          >
            <ArrowsClockwise
              className={`w-3.5 h-3.5 text-amber-400 ${isSyncing ? 'animate-spin' : ''}`}
            />
            <span>Sync</span>
          </button>
        }
      />

      <EvaluationReportsSection
        items={reports}
        memberCallsign={memberProfile.callsign}
        isOwnProfile={true}
      />
    </div>
  );
};
