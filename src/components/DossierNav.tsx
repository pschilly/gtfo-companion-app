import React from 'react';
import {
  AirplaneInFlight,
  AirplaneTilt,
  Certificate,
  Check,
  FilmStrip,
  GraduationCap,
  ListChecks,
  Medal,
  Scroll,
  SquaresFour,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { NavigationTab } from '../types';
import { partitionMemberCertificates } from '../utils/qualifications';

export const DossierNav: React.FC = () => {
  const { activeTab, setActiveTab, memberProfile, checklistSummary } = useApp();

  const tabs: {
    id: NavigationTab;
    label: string;
    icon: React.ReactNode;
    count?: React.ReactNode;
    badgeColor?: string;
  }[] = [
    {
      id: 'dashboard',
      label: 'Dossier Overview',
      icon: <SquaresFour className="w-4 h-4" />,
    },
    {
      id: 'flight_log',
      label: 'Flight Log',
      icon: <AirplaneInFlight className="w-4 h-4" />,
    },
    {
      id: 'dossier_replays',
      label: 'My Replays',
      icon: <FilmStrip className="w-4 h-4" />,
    },
    {
      id: 'airframes',
      label: 'Airframes',
      icon: <AirplaneTilt className="w-4 h-4" />,
      count: memberProfile.qualifiedAirframes?.length || 0,
    },
    {
      id: 'qualifications',
      label: 'Certifications',
      icon: <Certificate className="w-4 h-4" />,
      count: partitionMemberCertificates(memberProfile.certificates).issued.length,
    },
    {
      id: 'awards',
      label: 'Awards & Ribbons',
      icon: <Medal className="w-4 h-4" />,
      count: memberProfile.awards?.length || 0,
    },
    {
      id: 'service_record',
      label: 'Service Record',
      icon: <Scroll className="w-4 h-4" />,
      count: memberProfile.serviceRecords?.length || 0,
    },
    {
      id: 'evaluation_reports',
      label: 'Evaluations',
      icon: <GraduationCap className="w-4 h-4" />,
      count: memberProfile.evaluationReports?.length || 0,
    },
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-md">
      {tabs.map((t) => {
        const isActive = activeTab === t.id;
        return (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all ${
              isActive
                ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
            }`}
          >
            <span className={isActive ? 'text-stone-950' : 'text-amber-400'}>
              {t.icon}
            </span>
            <span>{t.label}</span>
            {t.count !== undefined && (
              <span
                className={`min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full text-[11px] font-bold leading-none tabular-nums ${
                  isActive
                    ? 'bg-stone-950 text-amber-300'
                    : t.badgeColor || 'bg-stone-800 text-stone-300 border border-stone-700'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
