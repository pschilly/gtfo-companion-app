import React, { useEffect, useState } from 'react';
import { ShieldWarning } from '@phosphor-icons/react';
import { AppUpdateModal } from './components/AppUpdateModal';
import { AppWalkthrough } from './components/AppWalkthrough';
import { AssetDetailsModal } from './components/AssetDetailsModal';
import { BugReportModal } from './components/BugReportModal';
import { CampaignMissionBriefingHost } from './components/CampaignMissionBriefingHost';
import { FloatingWindowHost } from './components/FloatingWindowHost';
import { InstallProgressDock } from './components/InstallProgressDock';
import { SrsMiniDock } from './components/SrsMiniDock';
import { SrsRadioDrawer } from './components/SrsRadioDrawer';
import { LoginModal } from './components/LoginModal';
import { ManualDownloadModal } from './components/ManualDownloadModal';
import { PathOnboardingModal } from './components/PathOnboardingModal';
import { RepairPromptModal } from './components/RepairPromptModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { AppProvider, useApp } from './context/AppContext';
import { FloatingWindowsProvider } from './context/FloatingWindowsContext';
import { SrsRadioProvider } from './context/SrsRadioContext';
import { isTauriRuntime, openExternalUrl } from './services/tauriBridge';
import { CompanionSectionKey, NavigationTab } from './types';
import { AirframesView } from './views/AirframesView';
import { AssetManagerView } from './views/AssetManagerView';
import { AwardsManageView } from './views/AwardsManageView';
import { SuperAdminDashboardView } from './views/SuperAdminDashboardView';
import { AwardsView } from './views/AwardsView';
import { ChecklistView } from './views/ChecklistView';
import { DashboardView } from './views/DashboardView';
import { FlightLogView } from './views/FlightLogView';
import { HomeView } from './views/HomeView';
import { LoginGateView } from './views/LoginGateView';
import { NewsView } from './views/NewsView';
import { QualificationsView } from './views/QualificationsView';
import { ServiceRecordView } from './views/ServiceRecordView';
import { EvaluationReportsView } from './views/EvaluationReportsView';
import { SettingsView } from './views/SettingsView';
import { AtcView } from './views/AtcView';
import { EfbView } from './views/EfbView';
import { CampaignsView } from './views/CampaignsView';
import { EventCalendarView } from './views/EventCalendarView';
import { TrainingOverviewView } from './views/TrainingOverviewView';
import { LessonLibraryView } from './views/LessonLibraryView';
import { InstructorsView } from './views/InstructorsView';
import { QualificationsZoneView } from './views/QualificationsZoneView';
import { InstructorZoneView } from './views/InstructorZoneView';
import { SquadronsView } from './views/SquadronsView';
import { TaskForceRosterView } from './views/TaskForceRosterView';
import { ElectionsView } from './views/ElectionsView';
import { TrainingMapsView } from './views/TrainingMapsView';
import { TrainingMissionsView } from './views/TrainingMissionsView';
import { TransferRequestsView } from './views/TransferRequestsView';
import { StatisticsCentreView } from './views/StatisticsCentreView';
import { ReplaysView } from './views/ReplaysView';
import { HeroGalleryManageView } from './views/HeroGalleryManageView';
import { ServersView } from './views/ServersView';
import { AirbaseOperationsView } from './views/AirbaseOperationsView';
import { OpenKneeboardView } from './views/OpenKneeboardView';
import { YearInReviewView } from './views/YearInReviewView';

const TAB_SECTION_MAP: Partial<Record<NavigationTab, CompanionSectionKey>> = {
  news: 'news',
  servers: 'servers',
  calendar: 'calendar',
  training_overview: 'qualifications',
  qualifications_zone: 'qualifications',
  lesson_library: 'qualifications',
  instructors: 'qualifications',
  training_missions: 'training_missions',
  training_maps: 'training_maps',
  instructor_zone: 'instructor_zone',
  statistics: 'statistics',
  squadrons: 'squadrons',
  roster: 'roster',
  elections: 'elections',
  campaigns: 'campaigns',
  atc: 'atc',
  efb: 'atc',
  airbase_operations: 'airbase_operations',
  library: 'assets',
  liveries: 'assets',
  mods: 'assets',
  awards_manage: 'awards_manage',
  admin_dashboard: 'admin_adoption',
  admin_campaign_assets: 'admin_campaign_assets',
  admin_airframes: 'admin_airframes',
  admin_ranks: 'admin_ranks',
  admin_rack_badges: 'admin_rack_badges',
  admin_dcs_servers: 'admin_dcs_servers',
  admin_notification_templates: 'admin_notification_templates',
  admin_companion_assets: 'admin_companion_assets',
  admin_adoption: 'admin_adoption',
  admin_roles: 'admin_roles',
  admin_discord_sync: 'admin_discord_sync',
  admin_year_in_review: 'admin_year_in_review',
};

const MainShell: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    canViewSection,
    activeCampaignSubTab,
    trainingMapsList,
    userSession,
    appUpdate,
    goBack,
    goForward,
  } = useApp();
  const isDesktop = isTauriRuntime();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const requiredSection = TAB_SECTION_MAP[activeTab];
  const isTabRestricted = Boolean(requiredSection && !canViewSection(requiredSection));
  const isFullHeightMapView =
    !isTabRestricted &&
    ((activeTab === 'campaigns' && activeCampaignSubTab === 'map') ||
      (activeTab === 'training_maps' && trainingMapsList.length > 0) ||
      activeTab === 'airbase_operations' ||
      activeTab === 'efb');

  useEffect(() => {
    if (!isDesktop && (activeTab === 'library' || activeTab === 'liveries' || activeTab === 'mods')) {
      setActiveTab('home');
    }
  }, [isDesktop, activeTab, setActiveTab]);

  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
        e.preventDefault();
        openExternalUrl(href);
      }
    };
    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, []);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
      }
    };

    const handleAuxClick = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        goBack();
      } else if (e.button === 4) {
        e.preventDefault();
        goForward();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'BrowserBack') {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.key === 'BrowserForward') {
        e.preventDefault();
        goForward();
        return;
      }
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        if (e.key === 'ArrowLeft') {
          goBack();
        } else {
          goForward();
        }
      }
    };

    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('auxclick', handleAuxClick, true);
    window.addEventListener('mouseup', handleMouseUp, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('auxclick', handleAuxClick, true);
      window.removeEventListener('mouseup', handleMouseUp, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [goBack, goForward]);

  // Block both login gate and main app when a mandatory update is required
  if (isDesktop && appUpdate?.available && appUpdate.required) {
    return <AppUpdateModal blocking />;
  }

  // Require an authenticated Discord session with a verified GTFO role (Community or CORE)
  // and a valid exchanged portal token before rendering any part of the application.
  const baseRoleVerified =
    userSession &&
    userSession.isGuildMember &&
    userSession.tier !== 'guest' &&
    Boolean(userSession.hasPortalToken);

  if (!baseRoleVerified) {
    return <LoginGateView />;
  }

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
  };

  return (
    <div className="h-[100dvh] w-screen flex overflow-hidden bg-stone-950 text-stone-200">
      <Sidebar mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />

      <div className="relative flex-1 flex flex-col min-w-0 overflow-hidden bg-topo">
        <TopBar
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main
          className={
            isFullHeightMapView
              ? 'flex-1 overflow-hidden p-2 sm:p-4 flex flex-col min-h-0'
              : 'flex-1 overflow-y-auto p-3 sm:p-6'
          }
        >
          {isTabRestricted ? (
            <div className="max-w-xl mx-auto mt-16 rounded-3xl border border-amber-500/30 bg-stone-900/90 p-8 text-center space-y-4 shadow-xl">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
                <ShieldWarning className="w-6 h-6" weight="duotone" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display font-bold text-lg text-stone-100">
                  Access Restricted
                </h2>
                <p className="text-sm text-stone-400">
                  Your current Member Portal role and permissions do not grant access to this section.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs transition-colors cursor-pointer"
              >
                Return to Home
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'home' && <HomeView />}
              {activeTab === 'news' && <NewsView />}
              {activeTab === 'servers' && <ServersView />}
              {activeTab === 'year_in_review' && <YearInReviewView />}
              {activeTab === 'calendar' && <EventCalendarView />}
              {activeTab === 'dashboard' && <DashboardView />}
              {activeTab === 'flight_log' && <FlightLogView />}
              {activeTab === 'dossier_replays' && <ReplaysView mode="dossier" />}
              {activeTab === 'checklist' && <ChecklistView />}
              {activeTab === 'airframes' && <AirframesView />}
              {activeTab === 'qualifications' && <QualificationsView />}
              {activeTab === 'training_overview' && <TrainingOverviewView />}
              {activeTab === 'qualifications_zone' && <QualificationsZoneView />}
              {activeTab === 'lesson_library' && <LessonLibraryView />}
              {activeTab === 'instructors' && <InstructorsView />}
              {activeTab === 'instructor_zone' && <InstructorZoneView />}
              {activeTab === 'training_missions' && <TrainingMissionsView />}
              {activeTab === 'training_maps' && <TrainingMapsView />}
              {activeTab === 'statistics' && <StatisticsCentreView />}
              {activeTab === 'replays' && <ReplaysView mode="taskforce" />}
              {activeTab === 'squadrons' && <SquadronsView />}
              {activeTab === 'roster' && <TaskForceRosterView />}
              {activeTab === 'elections' && <ElectionsView />}
              {activeTab === 'transfer_requests' && <TransferRequestsView />}
              {activeTab === 'awards' && <AwardsView />}
              {activeTab === 'service_record' && <ServiceRecordView />}
              {activeTab === 'evaluation_reports' && <EvaluationReportsView />}
              {activeTab === 'campaigns' && <CampaignsView />}
              {activeTab === 'atc' && <AtcView />}
              {activeTab === 'efb' && <EfbView />}
              {activeTab === 'airbase_operations' && <AirbaseOperationsView />}
              {(activeTab === 'library' || activeTab === 'liveries' || activeTab === 'mods') &&
                (isDesktop ? <AssetManagerView searchQuery={searchQuery} /> : <HomeView />)}
              {activeTab === 'hero_images' && <HeroGalleryManageView />}
              {activeTab === 'awards_manage' && <AwardsManageView />}
              {(activeTab === 'admin_dashboard' ||
                activeTab === 'admin_campaign_assets' ||
                activeTab === 'admin_airframes' ||
                activeTab === 'admin_ranks' ||
                activeTab === 'admin_rack_badges' ||
                activeTab === 'admin_dcs_servers' ||
                activeTab === 'admin_notification_templates' ||
                activeTab === 'admin_companion_assets' ||
                activeTab === 'admin_adoption' ||
                activeTab === 'admin_roles' ||
                activeTab === 'admin_discord_sync' ||
                activeTab === 'admin_year_in_review') && (
                <SuperAdminDashboardView activeSubTab={activeTab} />
              )}
              {activeTab === 'settings' && <SettingsView />}
            </>
          )}
        </main>

        {isDesktop && <InstallProgressDock />}
        {isDesktop && <SrsMiniDock />}
        {isDesktop && <SrsRadioDrawer />}
      </div>

      {isDesktop && <AssetDetailsModal />}
      {isDesktop && <ManualDownloadModal />}
      {isDesktop && <RepairPromptModal />}
      <LoginModal />
      {isDesktop && <PathOnboardingModal />}
      {isDesktop && <AppUpdateModal />}
      <BugReportModal />
      <FloatingWindowHost />
      <CampaignMissionBriefingHost />
      <AppWalkthrough />
    </div>
  );
};

function extractOpenKneeboardToken(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/kneeboard\/k\/([A-Za-z0-9_-]{32,128})\/?$/);
  return match ? match[1] : null;
}

export function App() {
  const openKneeboardToken = extractOpenKneeboardToken();
  if (openKneeboardToken) {
    return <OpenKneeboardView token={openKneeboardToken} />;
  }

  return (
    <AppProvider>
      <FloatingWindowsProvider>
        <SrsRadioProvider>
          <MainShell />
        </SrsRadioProvider>
      </FloatingWindowsProvider>
    </AppProvider>
  );
}

export default App;
