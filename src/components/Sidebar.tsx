import React, { useEffect, useRef, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneLanding,
  AirplaneTakeoff,
  AirplaneTilt,
  Anchor,
  ArrowSquareOut,
  ArrowsClockwise,
  Binoculars,
  BookOpen,
  CalendarBlank,
  CaretDown,
  CaretRight,
  Certificate,
  ChalkboardTeacher,
  ChartBar,
  ChatTeardropText,
  Check,
  Compass,
  Crosshair,
  Desktop,
  DeviceTablet,
  FilmStrip,
  Folder,
  Gear,
  GraduationCap,
  HardDrive,
  HardDrives,
  House,
  Images,
  ListChecks,
  Lock,
  LockKey,
  MapTrifold,
  Medal,
  Newspaper,
  Package,
  PaintBrush,
  Path,
  Power,
  Rows,
  Scales,
  Scroll,
  Shield,
  ShieldCheck,
  ShieldWarning,
  SidebarSimple,
  SignOut,
  Sparkle,
  SquaresFour,
  Swap,
  UserCheck,
  UserList,
  UsersFour,
  UsersThree,
  Warehouse,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { isTauriRuntime } from '../services/tauriBridge';
import { CampaignSubTab, CompanionSectionKey, NavigationTab, StatisticsSubTab } from '../types';
import { partitionMemberCertificates } from '../utils/qualifications';
import { getCampaignTotalIntelCount } from '../views/campaigns/utils';
import { AvatarImage } from './AvatarImage';
import { LogoutConfirmModal } from './LogoutConfirmModal';

const SIDEBAR_COLLAPSED_KEY = 'gtfo_sidebar_collapsed_v1';

const SECTION_TOUR_IDS: Record<string, string> = {
  'Your Dossier': 'sidebar-section-dossier',
  'S1 - Personnel': 'sidebar-section-s1',
  'S2 - Operations': 'sidebar-section-s2',
  'S3 - Training': 'sidebar-section-s3',
  'S4 - Logistics': 'sidebar-section-s4',
  'S5 - Administration': 'sidebar-section-s5',
};

function getSectionTourId(title: string): string | undefined {
  return SECTION_TOUR_IDS[title];
}

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen = false, onCloseMobile }) => {
  const isDesktop = isTauriRuntime();
  const {
    activeTab,
    setActiveTab,
    canViewSection,
    manifest,
    installedAssets,
    outdatedAssets,
    userSession,
    effectiveTier,
    memberProfile,
    setLoginModalOpen,
    logoutDiscord,
    dcsEnv,
    settings,
    checklistSummary,
    memberFlightPlans,
    efbFlightPlanId,
    setEfbFlightPlanId,
    filedFlightPlans,
    campaignsList,
    selectedCampaignId,
    activeCampaignSubTab,
    setActiveCampaignSubTab,
    trainingMapsList,
    selectedTrainingMapId,
    setSelectedTrainingMapId,
    trainingSortiesList,
    activeStatisticsSubTab,
    setActiveStatisticsSubTab,
    activeLearningZoneSubTab,
    setActiveLearningZoneSubTab,
    activeElectionSummary,
    currentAppVersion,
    setSelectedAnnouncementId,
    setSelectedRosterMemberId,
    pendingHeroImagesCount,
    pendingKudosCount,
    yearInReviewVisibility,
    setSelectedYearInReviewYear,
    permissions,
  } = useApp();

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  });
  const [hoveredSection, setHoveredSection] = useState<string | null>(null);
  const [pinnedSection, setPinnedSection] = useState<string | null>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isCollapsed) {
      setHoveredSection(null);
      setPinnedSection(null);
    }
  }, [isCollapsed]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(event.target as Node)) {
        setPinnedSection(null);
        setHoveredSection(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleSidebarCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      return next;
    });
  };
  const effectiveCollapsed = mobileOpen ? false : isCollapsed;
  const navigateToTab = (tab: NavigationTab) => {
    setActiveTab(tab);
    onCloseMobile?.();
  };
  // User manual collapse/expand overrides (collapsed by default unless active tab is inside)
  const [sectionOpenOverrides, setSectionOpenOverrides] = useState<Record<string, boolean>>({});

  const isTabMatch = (itemId?: NavigationTab, currentTab?: NavigationTab) => {
    if (!itemId || !currentTab) return false;
    if (itemId === currentTab) return true;
    if (
      itemId === 'library' &&
      (currentTab === 'library' || currentTab === 'liveries' || currentTab === 'mods')
    ) {
      return true;
    }
    if (
      itemId === 'admin_dashboard' &&
      (currentTab === 'admin_dashboard' ||
        currentTab === 'admin_campaign_assets' ||
        currentTab === 'admin_airframes' ||
        currentTab === 'admin_ranks' ||
        currentTab === 'admin_rack_badges' ||
        currentTab === 'admin_dcs_servers' ||
        currentTab === 'admin_notification_templates' ||
        currentTab === 'admin_companion_assets' ||
        currentTab === 'admin_adoption' ||
        currentTab === 'admin_roles' ||
        currentTab === 'admin_discord_sync' ||
        currentTab === 'admin_year_in_review')
    ) {
      return true;
    }
    return false;
  };

  const isSectionOpen = (sectionTitle: string, items: { id?: NavigationTab }[]) => {
    if (sectionOpenOverrides[sectionTitle] !== undefined) {
      return sectionOpenOverrides[sectionTitle];
    }
    // Collapsed by default; if activeTab is an item in this section, keep it expanded
    return items.some((item) => isTabMatch(item.id, activeTab));
  };

  const toggleSection = (title: string, items: { id?: NavigationTab }[]) => {
    setSectionOpenOverrides((prev) => {
      const currentlyOpen =
        prev[title] !== undefined
          ? prev[title]
          : items.some((item) => isTabMatch(item.id, activeTab));
      return {
        ...prev,
        [title]: !currentlyOpen,
      };
    });
  };

  const totalAssetsCount = manifest.assets.length;
  const activeCampaigns = campaignsList.filter((c) => c.isActive);
  const activeCampaignsCount = activeCampaigns.length;
  const activeSidebarCampaign =
    activeCampaigns.find((c) => c.id === selectedCampaignId) || activeCampaigns[0] || null;

  const upcomingTrainingSortiesCount = trainingSortiesList.filter((s) => !s.is_concluded).length;
  const activeSidebarTrainingMap =
    trainingMapsList.find((m) => m.id === selectedTrainingMapId) || trainingMapsList[0] || null;

  const campaignSubItems: Array<{
    subTab: CampaignSubTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      subTab: 'overview',
      label: 'Overview',
      icon: <Rows className="w-4 h-4" />,
    },
    ...(canViewSection('campaign_map')
      ? [
          {
            subTab: 'map' as CampaignSubTab,
            label: 'Campaign Map',
            icon: <MapTrifold className="w-4 h-4" />,
          },
        ]
      : []),
    {
      subTab: 'lore',
      label: 'Campaign Lore',
      icon: <BookOpen className="w-4 h-4" />,
      badge: activeSidebarCampaign?.loresCount || undefined,
    },
    {
      subTab: 'missions',
      label: 'Missions',
      icon: <AirplaneTakeoff className="w-4 h-4" />,
      badge: activeSidebarCampaign?.missions.length || undefined,
    },
    {
      subTab: 'intel',
      label: 'Campaign Intel',
      icon: <Binoculars className="w-4 h-4" />,
      badge: getCampaignTotalIntelCount(activeSidebarCampaign) || undefined,
    },
    {
      subTab: 'airframes',
      label: 'Airframes',
      icon: <AirplaneTilt className="w-4 h-4" />,
      badge:
        activeSidebarCampaign?.totalTrackedAirframes ||
        activeSidebarCampaign?.airframeSquadronGroups.length ||
        undefined,
    },
  ];

  const statisticsSubItems: Array<{
    subTab: StatisticsSubTab | 'replays';
    label: string;
    icon: React.ReactNode;
  }> = [
    ...(canViewSection('statistics')
      ? [
          {
            subTab: 'overview' as StatisticsSubTab,
            label: 'Overview',
            icon: <ChartBar className="w-4 h-4" />,
          },
        ]
      : []),
    ...(canViewSection('statistics_lso')
      ? [
          {
            subTab: 'lso_board' as StatisticsSubTab,
            label: 'LSO Board',
            icon: <Anchor className="w-4 h-4" />,
          },
        ]
      : []),
    ...(canViewSection('statistics_rso')
      ? [
          {
            subTab: 'rso_board' as StatisticsSubTab,
            label: 'RSO Board',
            icon: <AirplaneLanding className="w-4 h-4" />,
          },
        ]
      : []),
    {
      subTab: 'replays',
      label: 'Tacview Replays',
      icon: <FilmStrip className="w-4 h-4" />,
    },
  ];

  const activeEfbPlanMatch = efbFlightPlanId
    ? [...(memberFlightPlans || []), ...(filedFlightPlans || [])].find(
        (p) =>
          p.is_filed &&
          (String(p.id) === String(efbFlightPlanId) ||
            (p.identifier &&
              p.identifier.toLowerCase() === String(efbFlightPlanId).toLowerCase()))
      ) || null
    : null;
  const efbBadgeLabel = efbFlightPlanId ? (activeEfbPlanMatch ? 'ACTIVE' : 'READY') : undefined;

  const rawNavSections: {
    title: string;
    icon: React.ReactNode;
    items: {
      id?: NavigationTab;
      sectionKey?: CompanionSectionKey;
      label: string;
      icon: React.ReactNode;
      href?: string;
      badge?: React.ReactNode;
      badgeColor?: string;
    }[];
  }[] = [
    {
      title: 'Your Dossier',
      icon: <SquaresFour className="w-4 h-4" />,
      items: [
        {
          id: 'dashboard',
          label: 'Overview',
          icon: <SquaresFour className="w-[18px] h-[18px]" />,
          badge: memberProfile?.grade,
          badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
        },
        {
          id: 'flight_log',
          label: 'Flight Log',
          icon: <AirplaneInFlight className="w-[18px] h-[18px]" />,
        },
        {
          id: 'evaluation_reports',
          label: 'Evaluation Reports',
          icon: <GraduationCap className="w-[18px] h-[18px]" />,
          badge: memberProfile.evaluationReports?.length || undefined,
        },
        {
          id: 'dossier_replays',
          label: 'My Replays',
          icon: <FilmStrip className="w-[18px] h-[18px]" />,
        },
        {
          id: 'airframes',
          label: 'Airframes',
          icon: <AirplaneTilt className="w-[18px] h-[18px]" />,
          badge: memberProfile.qualifiedAirframes?.length || undefined,
        },
        {
          id: 'qualifications',
          label: 'Certifications',
          icon: <Certificate className="w-[18px] h-[18px]" />,
          badge: partitionMemberCertificates(memberProfile.certificates).issued.length || undefined,
        },
        {
          id: 'awards',
          label: 'Awards & Ribbons',
          icon: <Medal className="w-[18px] h-[18px]" />,
          badge: memberProfile.awards?.length || undefined,
        },
        {
          id: 'service_record',
          label: 'Service Record',
          icon: <Scroll className="w-[18px] h-[18px]" />,
          badge: memberProfile.serviceRecords?.length || undefined,
        },
      ],
    },
    {
      title: 'S1 - Personnel',
      icon: <UsersFour className="w-4 h-4" />,
      items: [
        {
          id: 'squadrons',
          sectionKey: 'squadrons',
          label: 'Squadrons',
          icon: <AirplaneTilt className="w-[18px] h-[18px]" />,
        },
        {
          id: 'roster',
          sectionKey: 'roster',
          label: 'Taskforce Roster',
          icon: <UserList className="w-[18px] h-[18px]" />,
          badge:
            permissions.crud.member_notes?.can_review_kudos_queue && pendingKudosCount > 0
              ? pendingKudosCount
              : undefined,
          badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold',
        },
        {
          id: 'elections',
          sectionKey: 'elections',
          label: 'Elections',
          icon: <Scales className="w-[18px] h-[18px]" />,
          badge:
            activeElectionSummary &&
            (activeElectionSummary.status === 'nominations_open' ||
              activeElectionSummary.status === 'voting_open')
              ? activeElectionSummary.status === 'voting_open'
                ? 'VOTE'
                : 'OPEN'
              : undefined,
          badgeColor:
            activeElectionSummary?.status === 'voting_open'
              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-bold'
              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold',
        },
        {
          id: 'transfer_requests',
          sectionKey: 'transfer_requests',
          label: 'Transfer Requests',
          icon: <Swap className="w-[18px] h-[18px]" />,
        },
      ],
    },
    {
      title: 'S2 - Operations',
      icon: <Crosshair className="w-4 h-4" />,
      items: [
        {
          id: 'campaigns',
          sectionKey: 'campaigns',
          label: 'Campaigns',
          icon: <Crosshair className="w-[18px] h-[18px]" />,
          badge: activeCampaignsCount > 0 ? activeCampaignsCount : undefined,
          badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
        },
        {
          id: 'atc',
          sectionKey: 'atc',
          label: 'Flight Plans',
          icon: <Compass className="w-[18px] h-[18px]" />,
          badge: memberFlightPlans?.length || undefined,
          badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
        },
      ],
    },
    {
      title: 'S3 - Training',
      icon: <GraduationCap className="w-4 h-4" />,
      items: [
        {
          id: 'training_overview',
          sectionKey: 'qualifications',
          label: 'Overview',
          icon: <SquaresFour className="w-[18px] h-[18px]" />,
        },
        {
          id: 'qualifications_zone',
          sectionKey: 'qualifications',
          label: 'Qualifications',
          icon: <Certificate className="w-[18px] h-[18px]" />,
          badge: (settings.trackedQualificationIds || []).length > 0
            ? `${(settings.trackedQualificationIds || []).length}`
            : undefined,
          badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold',
        },
        {
          id: 'lesson_library',
          sectionKey: 'qualifications',
          label: 'Lesson Library',
          icon: <BookOpen className="w-[18px] h-[18px]" />,
        },
        {
          id: 'instructors',
          sectionKey: 'qualifications',
          label: 'Instructors',
          icon: <UsersThree className="w-[18px] h-[18px]" />,
        },
        {
          id: 'training_missions',
          sectionKey: 'training_missions',
          label: 'Training Missions',
          icon: <AirplaneTakeoff className="w-[18px] h-[18px]" />,
          badge: upcomingTrainingSortiesCount > 0 ? upcomingTrainingSortiesCount : undefined,
          badgeColor: 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-bold',
        },
        {
          id: 'training_maps',
          sectionKey: 'training_maps',
          label: 'Training Maps',
          icon: <MapTrifold className="w-[18px] h-[18px]" />,
          badge: trainingMapsList.length > 0 ? trainingMapsList.length : undefined,
          badgeColor: 'bg-sky-500/20 text-sky-300 border border-sky-500/40',
        },
        {
          id: 'instructor_zone',
          sectionKey: 'instructor_zone',
          label: 'Instructor Desk',
          icon: <ChalkboardTeacher className="w-[18px] h-[18px]" />,
        },
        {
          id: 'statistics',
          sectionKey: 'statistics',
          label: 'Statistical Analysis Centre',
          icon: <ChartBar className="w-[18px] h-[18px]" />,
        },
        {
          label: 'Knowledge Base',
          icon: <BookOpen className="w-[18px] h-[18px]" />,
          href: STATIC_CONFIG.kbUrl,
        },
      ],
    },
    {
      title: 'S4 - Logistics',
      icon: <Warehouse className="w-4 h-4" />,
      items: [
        ...(isDesktop
          ? [
              {
                id: 'library' as NavigationTab,
                sectionKey: 'assets' as CompanionSectionKey,
                label: 'Asset Manager',
                icon: <Package className="w-[18px] h-[18px]" />,
                badge: outdatedAssets.length > 0 ? outdatedAssets.length : totalAssetsCount,
                badgeColor:
                  outdatedAssets.length > 0
                    ? 'bg-amber-500 text-stone-950 font-bold animate-pulse'
                    : 'bg-stone-800 text-stone-300',
              },
            ]
          : []),
        {
          id: 'hero_images',
          label: 'Hero Gallery',
          icon: <Images className="w-[18px] h-[18px]" />,
          badge:
            canViewSection('hero_images') && pendingHeroImagesCount > 0
              ? pendingHeroImagesCount
              : undefined,
          badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold',
        },
      ],
    },
    {
      title: 'S5 - Administration',
      icon: <ShieldCheck className="w-4 h-4" />,
      items: [
        {
          id: 'awards_manage',
          sectionKey: 'awards_manage',
          label: 'Awards',
          icon: <Medal className="w-[18px] h-[18px]" />,
        },
        {
          id: 'airbase_operations',
          sectionKey: 'airbase_operations',
          label: 'Airbase Operations',
          icon: <Path className="w-[18px] h-[18px]" />,
        },
        {
          id: 'admin_dashboard',
          sectionKey: 'admin_adoption',
          label: 'Super Admin Dashboard',
          icon: <ShieldCheck className="w-[18px] h-[18px]" />,
        },
      ],
    },
  ];

  const navSections = rawNavSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.sectionKey || canViewSection(item.sectionKey)),
    }))
    .filter((section) => section.items.length > 0);

  const activeDcsPath =
    settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath || 'Detecting...';

  const primaryAvatarUrl =
    (memberProfile.discordId && userSession && memberProfile.discordId === userSession.id
      ? memberProfile.avatarUrl
      : null) ||
    userSession?.avatarUrl ||
    null;
  const secondaryAvatarUrl =
    userSession?.avatarUrl && userSession.avatarUrl !== primaryAvatarUrl
      ? userSession.avatarUrl
      : null;

  return (
    <>
      {mobileOpen && (
        <div
          onClick={() => onCloseMobile?.()}
          className="fixed inset-0 z-[65] bg-black/65 backdrop-blur-sm lg:hidden"
          aria-hidden="true"
        />
      )}
      <aside
        ref={sidebarRef}
        className={`${
          mobileOpen
            ? 'fixed inset-y-0 left-0 z-[70] flex w-[280px] max-w-[85vw] lg:static'
            : 'hidden lg:flex'
        } ${
          effectiveCollapsed ? 'lg:w-[68px]' : 'lg:w-[272px]'
        } bg-stone-950/95 border-r border-stone-800/80 flex flex-col justify-between shrink-0 select-none transition-all duration-200 relative z-50`}
      >
        {/* Top Community Branding Header */}
        <div className="flex-1 flex flex-col min-h-0">
          {effectiveCollapsed ? (
          <div className="h-16 px-2 border-b border-stone-800/80 flex items-center justify-center shrink-0">
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              className="rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <img
                src={STATIC_CONFIG.logoUrl}
                alt={STATIC_CONFIG.fullName}
                className="size-10 object-contain"
              />
            </button>
          </div>
        ) : (
          <div className="h-16 px-4 border-b border-stone-800/80 flex items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="rounded-xl flex items-center justify-center relative overflow-hidden shrink-0">
                <img
                  src={STATIC_CONFIG.logoUrl}
                  alt={STATIC_CONFIG.fullName}
                  className="size-10 object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="font-display font-bold tracking-wide text-base bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent leading-tight">
                  {isDesktop ? 'GTFO Companion' : 'GTFO Member Portal'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              className="hidden lg:inline-flex p-1.5 rounded-lg bg-stone-900/80 hover:bg-stone-800 border border-stone-800/90 text-stone-400 hover:text-amber-400 transition-colors shrink-0"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <SidebarSimple className="w-4 h-4" />
            </button>

            {mobileOpen && (
              <button
                type="button"
                onClick={() => onCloseMobile?.()}
                className="lg:hidden p-1.5 rounded-lg bg-stone-900/80 hover:bg-stone-800 border border-stone-800/90 text-stone-400 hover:text-amber-400 transition-colors shrink-0"
                title="Close menu"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Navigation Links — Styled after kb.globaltaskforceoverlord.org left-border list */}
        <nav
          data-tour="sidebar-nav"
          className={`flex-1 ${
            effectiveCollapsed
              ? 'overflow-visible py-3 px-2 space-y-1.5'
              : 'overflow-y-auto overflow-x-hidden p-4 space-y-4'
          }`}
        >
          {effectiveCollapsed ? (
            <>
              {/* Expand Sidebar & Standalone Home / Event Calendar Icon Buttons */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  title="Expand sidebar"
                  aria-label="Expand sidebar"
                  className="w-10 h-10 mx-auto rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-amber-400 flex items-center justify-center transition-colors"
                >
                  <SidebarSimple className="w-4 h-4" />
                </button>

                <button
                  onClick={() => setActiveTab('home')}
                  title="Home"
                  aria-label="Home"
                  className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center relative transition-all duration-150 ${
                    activeTab === 'home'
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/40 shadow-sm'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                  }`}
                >
                  <House className="w-4 h-4" />
                </button>

                {canViewSection('calendar') && (
                  <button
                    onClick={() => setActiveTab('calendar')}
                    title="Event Calendar"
                    aria-label="Event Calendar"
                    className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center relative transition-all duration-150 ${
                      activeTab === 'calendar'
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/40 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <CalendarBlank className="w-4 h-4" />
                  </button>
                )}

                {canViewSection('news') && (
                  <button
                    onClick={() => {
                      setSelectedAnnouncementId(null);
                      setActiveTab('news');
                    }}
                    title="Task Force News"
                    aria-label="Task Force News"
                    className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center relative transition-all duration-150 ${
                      activeTab === 'news'
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/40 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <Newspaper className="w-4 h-4" />
                  </button>
                )}

                {canViewSection('servers') && (
                  <button
                    onClick={() => setActiveTab('servers')}
                    title="Task Force Servers"
                    aria-label="Task Force Servers"
                    className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center relative transition-all duration-150 ${
                      activeTab === 'servers'
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/40 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <HardDrives className="w-4 h-4" />
                  </button>
                )}

                {canViewSection('atc') && (
                  <button
                    onClick={() => setActiveTab('efb')}
                    title={
                      efbFlightPlanId
                        ? `Electronic Flight Bag (${activeEfbPlanMatch?.callsign || activeEfbPlanMatch?.identifier || 'Active'})`
                        : 'Electronic Flight Bag'
                    }
                    aria-label="Electronic Flight Bag"
                    className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center relative transition-all duration-150 ${
                      activeTab === 'efb'
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/40 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <DeviceTablet className="w-4 h-4" />
                    {efbFlightPlanId && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-stone-950" />
                    )}
                  </button>
                )}

                {yearInReviewVisibility?.can_view && (
                  <button
                    onClick={() => {
                      setSelectedYearInReviewYear(yearInReviewVisibility.active_year);
                      setActiveTab('year_in_review');
                    }}
                    title={`${yearInReviewVisibility.active_year ?? 2026} Year in Review`}
                    aria-label={`${yearInReviewVisibility.active_year ?? 2026} Year in Review`}
                    className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center relative transition-all duration-150 ${
                      activeTab === 'year_in_review'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow-sm shadow-amber-500/20'
                        : 'text-amber-400/90 hover:text-amber-300 hover:bg-amber-500/10 border border-amber-500/20'
                    }`}
                  >
                    <Sparkle className="w-4 h-4" weight="duotone" />
                  </button>
                )}
              </div>

              <div className="my-2 border-t border-stone-800/70 mx-2" />

              {/* Collapsed Category Icons with Hover / Click Popouts */}
              <div className="space-y-1.5">
                {navSections.map((section) => {
                  const isSectionActive = section.items.some((item) =>
                    isTabMatch(item.id, activeTab)
                  );
                  const isPopoutOpen =
                    hoveredSection === section.title || pinnedSection === section.title;
                  const hasOutdatedInSection = section.items.some(
                    (item) =>
                      (item.id === 'library' && outdatedAssets.length > 0) ||
                      (item.id === 'hero_images' && pendingHeroImagesCount > 0) ||
                      (item.id === 'roster' &&
                        Boolean(permissions.crud.member_notes?.can_review_kudos_queue) &&
                        pendingKudosCount > 0)
                  );

                  return (
                    <div
                      key={section.title}
                      className="relative"
                      onMouseEnter={() => setHoveredSection(section.title)}
                      onMouseLeave={() =>
                        setHoveredSection((prev) => (prev === section.title ? null : prev))
                      }
                    >
                      <button
                        type="button"
                        data-tour={getSectionTourId(section.title)}
                        onClick={() =>
                          setPinnedSection((prev) =>
                            prev === section.title ? null : section.title
                          )
                        }
                        title={section.title}
                        aria-label={section.title}
                        aria-expanded={isPopoutOpen}
                        className={`w-10 h-10 mx-auto rounded-xl flex items-center justify-center relative transition-all duration-150 cursor-pointer ${
                          isSectionActive || isPopoutOpen
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/40 shadow-sm'
                            : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                        }`}
                      >
                        {section.icon}
                        {hasOutdatedInSection && (
                          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                        )}
                      </button>

                      {isPopoutOpen && (
                        <div className="absolute left-full top-0 pl-2 z-50">
                          <div className="w-64 rounded-2xl bg-stone-950/95 backdrop-blur-xl border border-stone-800 shadow-2xl shadow-black p-2 space-y-1 ring-1 ring-white/10">
                            <div className="px-2.5 py-1.5 border-b border-stone-800/80 flex items-center gap-2 text-amber-400">
                              <span className="shrink-0">{section.icon}</span>
                              <span className="font-display uppercase tracking-wider text-[13px] font-bold truncate">
                                {section.title}
                              </span>
                            </div>

                            <div className="pt-0.5 space-y-1">
                              {section.items.map((item) => {
                                if (item.href) {
                                  return (
                                    <a
                                      key={item.label}
                                      href={item.href}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={() => {
                                        setPinnedSection(null);
                                        setHoveredSection(null);
                                      }}
                                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[15px] transition-all duration-150 text-stone-400 hover:text-stone-200 hover:bg-stone-900/80 group"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="text-stone-400 group-hover:text-amber-400 transition-colors shrink-0">
                                          {item.icon}
                                        </span>
                                        <span className="font-display text-[15px] group-hover:text-amber-300 transition-colors truncate">
                                          {item.label}
                                        </span>
                                      </div>
                                      <ArrowSquareOut className="w-3.5 h-3.5 text-stone-500 group-hover:text-amber-400 transition-colors shrink-0" />
                                    </a>
                                  );
                                }

                                const isActive = isTabMatch(item.id, activeTab);
                                return (
                                  <div key={item.id} className="space-y-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (item.id === 'roster') setSelectedRosterMemberId(null);
                                        if (item.id) setActiveTab(item.id);
                                        setPinnedSection(null);
                                        setHoveredSection(null);
                                      }}
                                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[15px] transition-all duration-150 ${
                                        isActive
                                          ? 'font-semibold text-amber-400 bg-amber-500/10'
                                          : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/80'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <span
                                          className={`shrink-0 ${
                                            isActive ? 'text-amber-400' : 'text-stone-400'
                                          }`}
                                        >
                                          {item.icon}
                                        </span>
                                        <span className="font-display text-[15px] truncate">
                                          {item.label}
                                        </span>
                                      </div>
                                      {item.badge !== undefined && item.badge !== 0 && (
                                        <span
                                          className={`min-w-5 h-5 px-1.5 flex items-center justify-center text-[11px] font-bold tabular-nums leading-none rounded-full shrink-0 ${
                                            item.badgeColor ||
                                            (isActive
                                              ? 'bg-amber-500/20 text-amber-300'
                                              : 'bg-stone-900 text-stone-400 border border-stone-800')
                                          }`}
                                        >
                                          {item.badge}
                                        </span>
                                      )}
                                    </button>
                                    {item.id === 'campaigns' && (
                                      <div className="ml-3 pl-2.5 border-l border-stone-800/90 space-y-0.5">
                                        {campaignSubItems.map((sub) => {
                                          const isSubActive =
                                            activeTab === 'campaigns' &&
                                            activeCampaignSubTab === sub.subTab;
                                          return (
                                            <button
                                              key={sub.subTab}
                                              type="button"
                                              onClick={() => {
                                                setActiveCampaignSubTab(sub.subTab);
                                                setActiveTab('campaigns');
                                                setPinnedSection(null);
                                                setHoveredSection(null);
                                              }}
                                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm transition-all ${
                                                isSubActive
                                                  ? 'text-amber-300 bg-amber-500/10 font-semibold'
                                                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                                              }`}
                                            >
                                              <span className="flex items-center gap-2 truncate">
                                                {sub.icon}
                                                <span className="truncate">{sub.label}</span>
                                              </span>
                                              {sub.badge !== undefined && sub.badge > 0 && (
                                                <span className="text-[11px] font-semibold tabular-nums text-stone-500">
                                                  {sub.badge}
                                                </span>
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                    {item.id === 'training_maps' && trainingMapsList.length > 0 && (
                                      <div className="ml-3 pl-2.5 border-l border-stone-800/90 space-y-0.5">
                                        {trainingMapsList.map((tm) => {
                                          const isSubActive =
                                            activeTab === 'training_maps' &&
                                            activeSidebarTrainingMap?.id === tm.id;
                                          return (
                                            <button
                                              key={tm.id}
                                              type="button"
                                              onClick={() => {
                                                setSelectedTrainingMapId(tm.id);
                                                setActiveTab('training_maps');
                                                setPinnedSection(null);
                                                setHoveredSection(null);
                                              }}
                                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm transition-all ${
                                                isSubActive
                                                  ? 'text-sky-300 bg-sky-500/10 font-semibold'
                                                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                                              }`}
                                            >
                                              <span className="flex items-center gap-2 truncate">
                                                <MapTrifold className="w-4 h-4 shrink-0" />
                                                <span className="truncate">{tm.name}</span>
                                              </span>
                                              {tm.upcomingSortiesCount > 0 && (
                                                <span
                                                  title="Upcoming training missions"
                                                  className="text-[11px] font-semibold tabular-nums text-stone-500"
                                                >
                                                  {tm.upcomingSortiesCount}
                                                </span>
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                    {item.id === 'statistics' && (
                                      <div className="ml-3 pl-2.5 border-l border-stone-800/90 space-y-0.5">
                                        {statisticsSubItems.map((sub) => {
                                          const isSubActive =
                                            sub.subTab === 'replays'
                                              ? activeTab === 'replays'
                                              : activeTab === 'statistics' &&
                                                activeStatisticsSubTab === sub.subTab;
                                          return (
                                            <button
                                              key={sub.subTab}
                                              type="button"
                                              onClick={() => {
                                                if (sub.subTab === 'replays') {
                                                  setActiveTab('replays');
                                                } else {
                                                  setActiveStatisticsSubTab(sub.subTab);
                                                  setActiveTab('statistics');
                                                }
                                                setPinnedSection(null);
                                                setHoveredSection(null);
                                              }}
                                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm transition-all ${
                                                isSubActive
                                                  ? 'text-sky-300 bg-sky-500/10 font-semibold'
                                                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                                              }`}
                                            >
                                              <span className="flex items-center gap-2 truncate">
                                                {sub.icon}
                                                <span className="truncate">{sub.label}</span>
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* Standalone Home & Event Calendar Navigation Items */}
              <div className="mb-1 space-y-1">
                <button
                  onClick={() => navigateToTab('home')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[15px] transition-all duration-150 relative ${
                    activeTab === 'home'
                      ? 'font-semibold text-amber-400 bg-amber-500/10 shadow-sm'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`shrink-0 ${activeTab === 'home' ? 'text-amber-400' : 'text-stone-400'}`}>
                      <House className="w-[18px] h-[18px]" />
                    </span>
                    <span className="font-display text-[15px] truncate">Home</span>
                  </div>
                </button>

                {canViewSection('calendar') && (
                  <button
                    onClick={() => navigateToTab('calendar')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[15px] transition-all duration-150 relative ${
                      activeTab === 'calendar'
                        ? 'font-semibold text-amber-400 bg-amber-500/10 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`shrink-0 ${activeTab === 'calendar' ? 'text-amber-400' : 'text-stone-400'}`}>
                        <CalendarBlank className="w-[18px] h-[18px]" />
                      </span>
                      <span className="font-display text-[15px] truncate">Event Calendar</span>
                    </div>
                  </button>
                )}

                {canViewSection('news') && (
                  <button
                    onClick={() => {
                      setSelectedAnnouncementId(null);
                      navigateToTab('news');
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[15px] transition-all duration-150 relative ${
                      activeTab === 'news'
                        ? 'font-semibold text-amber-400 bg-amber-500/10 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`shrink-0 ${activeTab === 'news' ? 'text-amber-400' : 'text-stone-400'}`}>
                        <Newspaper className="w-[18px] h-[18px]" />
                      </span>
                      <span className="font-display text-[15px] truncate">Task Force News</span>
                    </div>
                  </button>
                )}

                {canViewSection('servers') && (
                  <button
                    onClick={() => navigateToTab('servers')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[15px] transition-all duration-150 relative ${
                      activeTab === 'servers'
                        ? 'font-semibold text-amber-400 bg-amber-500/10 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`shrink-0 ${activeTab === 'servers' ? 'text-amber-400' : 'text-stone-400'}`}>
                        <HardDrives className="w-[18px] h-[18px]" />
                      </span>
                      <span className="font-display text-[15px] truncate">Task Force Servers</span>
                    </div>
                  </button>
                )}

                {canViewSection('atc') && (
                  <div
                    className={`w-full flex items-center justify-between rounded-lg text-[15px] transition-all duration-150 relative ${
                      activeTab === 'efb'
                        ? 'font-semibold text-amber-400 bg-amber-500/10 shadow-sm'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => navigateToTab('efb')}
                      className="flex-1 flex items-center justify-between gap-2 px-3 py-2 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`shrink-0 ${
                            activeTab === 'efb'
                              ? 'text-amber-400'
                              : efbFlightPlanId
                                ? 'text-emerald-400'
                                : 'text-stone-400'
                          }`}
                        >
                          <DeviceTablet className="w-[18px] h-[18px]" />
                        </span>
                        <span className="font-display text-[15px] truncate">
                          Electronic Flight Bag
                        </span>
                      </div>
                      {efbBadgeLabel && (
                        <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                          {efbBadgeLabel}
                        </span>
                      )}
                    </button>
                    {efbFlightPlanId && (
                      <button
                        type="button"
                        onClick={() => setEfbFlightPlanId(null)}
                        title="Deactivate EFB"
                        aria-label="Deactivate Electronic Flight Bag"
                        className="mr-2 p-1 rounded-md text-stone-500 hover:text-rose-300 hover:bg-rose-950/60 transition cursor-pointer shrink-0"
                      >
                        <Power className="w-3.5 h-3.5" weight="bold" />
                      </button>
                    )}
                  </div>
                )}

                {yearInReviewVisibility?.can_view && (
                  <button
                    onClick={() => {
                      setSelectedYearInReviewYear(yearInReviewVisibility.active_year);
                      navigateToTab('year_in_review');
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[15px] transition-all duration-150 relative border ${
                      activeTab === 'year_in_review'
                        ? 'font-semibold text-amber-300 bg-gradient-to-r from-amber-500/20 to-amber-600/10 border-amber-500/45 shadow-sm shadow-amber-500/10'
                        : 'text-amber-300/90 hover:text-amber-200 bg-amber-500/5 hover:bg-amber-500/10 border-amber-500/20'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="shrink-0 text-amber-400">
                        <Sparkle className="w-[18px] h-[18px]" weight="duotone" />
                      </span>
                      <span className="font-display text-[15px] truncate">
                        {yearInReviewVisibility.active_year ?? 2026} Year in Review
                      </span>
                    </div>
                    {!yearInReviewVisibility.has_visible && (
                      <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 text-stone-400 shrink-0">
                        Hidden
                      </span>
                    )}
                  </button>
                )}
              </div>

              {/* Collapsible Category Sections */}
              {navSections.map((section) => {
                const isOpen = isSectionOpen(section.title, section.items);
                const isSectionActive = section.items.some((item) => isTabMatch(item.id, activeTab));
                return (
                  <div key={section.title} className="space-y-1">
                    <button
                      type="button"
                      data-tour={getSectionTourId(section.title)}
                      onClick={() => toggleSection(section.title, section.items)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 text-[13px] font-semibold tracking-wide rounded-lg hover:bg-stone-900/60 transition-all group cursor-pointer ${
                        isSectionActive
                          ? 'text-amber-400 bg-amber-500/5'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-amber-400/80 group-hover:text-amber-300 transition-colors shrink-0">
                          {section.icon}
                        </span>
                        <span className="font-display uppercase tracking-wider text-[13px] truncate">
                          {section.title}
                        </span>
                        {!isOpen && isSectionActive && (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24] shrink-0" />
                        )}
                      </div>
                      <span className="text-stone-500 group-hover:text-amber-400 transition-colors shrink-0">
                        {isOpen ? (
                          <CaretDown className="w-3.5 h-3.5" />
                        ) : (
                          <CaretRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </button>

                    {isOpen && (
                      <ul className="space-y-1 border-l-2 border-stone-800 ml-2 pl-3 pt-0.5">
                        {section.items.map((item) => {
                          if (item.href) {
                            return (
                              <li key={item.label} className="relative">
                                <a
                                  href={item.href}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[15px] transition-all duration-150 text-stone-400 hover:text-stone-200 hover:bg-stone-900/70 group"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="text-stone-400 group-hover:text-amber-400 transition-colors shrink-0">
                                      {item.icon}
                                    </span>
                                    <span className="font-display text-[15px] group-hover:text-amber-300 transition-colors truncate">
                                      {item.label}
                                    </span>
                                  </div>
                                  <ArrowSquareOut className="w-3.5 h-3.5 text-stone-500 group-hover:text-amber-400 transition-colors shrink-0" />
                                </a>
                              </li>
                            );
                          }
                          const isActive = isTabMatch(item.id, activeTab);
                          return (
                            <li key={item.id} className="relative space-y-1">
                              <button
                                onClick={() => {
                                  if (item.id === 'roster') setSelectedRosterMemberId(null);
                                  if (item.id) navigateToTab(item.id);
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[15px] transition-all duration-150 relative ${
                                  isActive
                                    ? 'font-semibold text-amber-400 bg-amber-500/10 before:content-[""] before:absolute before:-left-[17px] before:top-1/2 before:-translate-y-1/2 before:h-2 before:w-2 before:rounded-full before:bg-amber-400 before:shadow-[0_0_8px_#fbbf24]'
                                    : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className={`shrink-0 ${isActive ? 'text-amber-400' : 'text-stone-400'}`}>
                                    {item.icon}
                                  </span>
                                  <span className="font-display text-[15px] truncate">{item.label}</span>
                                </div>
                                {item.badge !== undefined && item.badge !== 0 && (
                                  <span
                                    className={`min-w-5 h-5 px-1.5 flex items-center justify-center text-[11px] font-bold tabular-nums leading-none rounded-full shrink-0 ${
                                      item.badgeColor ||
                                      (isActive
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-stone-900 text-stone-400 border border-stone-800')
                                    }`}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                              </button>

                              {item.id === 'campaigns' && activeTab === 'campaigns' && (
                                <ul className="ml-3 pl-3 border-l border-stone-800 space-y-0.5 pt-0.5">
                                  {campaignSubItems.map((sub) => {
                                    const isSubActive = activeCampaignSubTab === sub.subTab;
                                    return (
                                      <li key={sub.subTab}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveCampaignSubTab(sub.subTab);
                                            navigateToTab('campaigns');
                                          }}
                                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm transition-all ${
                                            isSubActive
                                              ? 'font-semibold text-amber-300 bg-amber-500/10'
                                              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                                          }`}
                                        >
                                          <span className="flex items-center gap-2 truncate">
                                            <span
                                              className={
                                                isSubActive ? 'text-amber-400' : 'text-stone-500'
                                              }
                                            >
                                              {sub.icon}
                                            </span>
                                            <span className="truncate">{sub.label}</span>
                                          </span>
                                          {sub.badge !== undefined && sub.badge > 0 && (
                                            <span className="text-[11px] font-semibold tabular-nums text-stone-500">
                                              {sub.badge}
                                            </span>
                                          )}
                                        </button>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                              {item.id === 'training_maps' &&
                                activeTab === 'training_maps' &&
                                trainingMapsList.length > 0 && (
                                  <ul className="ml-3 pl-3 border-l border-stone-800 space-y-0.5 pt-0.5">
                                    {trainingMapsList.map((tm) => {
                                      const isSubActive = activeSidebarTrainingMap?.id === tm.id;
                                      return (
                                        <li key={tm.id}>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSelectedTrainingMapId(tm.id);
                                              navigateToTab('training_maps');
                                            }}
                                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm transition-all ${
                                              isSubActive
                                                ? 'font-semibold text-sky-300 bg-sky-500/10'
                                                : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                                            }`}
                                          >
                                            <span className="flex items-center gap-2 truncate">
                                              <span
                                                className={
                                                  isSubActive ? 'text-sky-400' : 'text-stone-500'
                                                }
                                              >
                                                <MapTrifold className="w-4 h-4" />
                                              </span>
                                              <span className="truncate">{tm.name}</span>
                                            </span>
                                            {tm.upcomingSortiesCount > 0 && (
                                              <span
                                                title="Upcoming training missions"
                                                className="text-[11px] font-semibold tabular-nums text-stone-500"
                                              >
                                                {tm.upcomingSortiesCount}
                                              </span>
                                            )}
                                          </button>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              {item.id === 'statistics' && (activeTab === 'statistics' || activeTab === 'replays') && (
                                <ul className="ml-3 pl-3 border-l border-stone-800 space-y-0.5 pt-0.5">
                                  {statisticsSubItems.map((sub) => {
                                    const isSubActive =
                                      sub.subTab === 'replays'
                                        ? activeTab === 'replays'
                                        : activeTab === 'statistics' &&
                                          activeStatisticsSubTab === sub.subTab;
                                    return (
                                      <li key={sub.subTab}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (sub.subTab === 'replays') {
                                              navigateToTab('replays');
                                            } else {
                                              setActiveStatisticsSubTab(sub.subTab);
                                              navigateToTab('statistics');
                                            }
                                          }}
                                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm transition-all ${
                                            isSubActive
                                              ? 'font-semibold text-sky-300 bg-sky-500/10'
                                              : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                                          }`}
                                        >
                                          <span className="flex items-center gap-2 truncate">
                                            <span
                                              className={
                                                isSubActive ? 'text-sky-400' : 'text-stone-500'
                                              }
                                            >
                                              {sub.icon}
                                            </span>
                                            <span className="truncate">{sub.label}</span>
                                          </span>
                                        </button>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </nav>
      </div>

      {/* Bottom Section: Settings Action + Member Identity Card */}
      {effectiveCollapsed ? (
        <div
          data-tour="sidebar-settings"
          className="p-2 space-y-2.5 border-t border-stone-800/80 bg-stone-950 shrink-0 flex flex-col items-center"
        >
          {!isDesktop && (
            <a
              href={STATIC_CONFIG.desktopDownloadUrl}
              target="_blank"
              rel="noreferrer"
              title="Download GTFO Companion Desktop App"
              aria-label="Download Desktop App"
              className="w-10 h-10 mx-auto rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 flex items-center justify-center transition-colors"
            >
              <ArrowSquareOut className="w-4 h-4" />
            </a>
          )}
          {/* Collapsed Settings Icon Button */}
          <button
            onClick={() => navigateToTab('settings')}
            className={`w-10 h-10 mx-auto rounded-xl border flex items-center justify-center transition-all group ${
              activeTab === 'settings'
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 shadow-md shadow-amber-500/10'
                : 'bg-stone-900/90 border-stone-800 hover:border-stone-700 text-stone-400 hover:text-amber-400 hover:bg-stone-900'
            }`}
            title={`Settings (v${currentAppVersion})`}
            aria-label="Settings"
          >
            <Gear className={`w-4 h-4 ${activeTab === 'settings' ? 'text-amber-400 animate-spin-slow' : ''}`} />
          </button>

          {/* Collapsed User Profile / Sign Out */}
          {userSession ? (
            <div className="flex flex-col items-center gap-1.5 w-full pt-1 border-t border-stone-800/70">
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                title={`${userSession.globalName} (${memberProfile.grade}) — Membership Clearance`}
                className="w-9 h-9 mx-auto rounded-lg overflow-hidden border border-stone-700 hover:border-amber-500/60 transition-colors cursor-pointer flex items-center justify-center bg-amber-500/20 text-amber-300 font-display font-bold text-xs"
              >
                <AvatarImage
                  src={primaryAvatarUrl}
                  fallbackSrc={secondaryAvatarUrl}
                  alt={userSession.globalName}
                  className="w-full h-full object-cover"
                  fallback={userSession.globalName.slice(0, 2).toUpperCase()}
                />
              </button>
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                title="Sign out of Discord"
                aria-label="Sign out of Discord"
                className="w-8 h-8 mx-auto rounded-lg text-stone-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-colors"
              >
                <SignOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              title="Sign in with Discord"
              aria-label="Sign in with Discord"
              className="w-10 h-10 mx-auto rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 flex items-center justify-center shadow-sm transition-all"
            >
              <UserCheck className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div
          data-tour="sidebar-settings"
          className="p-3 space-y-3 border-t border-stone-800/80 bg-stone-950 shrink-0"
        >
          {!isDesktop && (
            <a
              href={STATIC_CONFIG.desktopDownloadUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center justify-between transition-colors"
              title="Download Windows Desktop App for DCS Mod/Livery Sync & One-Click Launch"
            >
              <span>Get Desktop App</span>
              <ArrowSquareOut className="w-3.5 h-3.5 shrink-0" />
            </a>
          )}

          {/* Settings Navigation Button */}
          <button
            onClick={() => navigateToTab('settings')}
            className={`w-full p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all group ${
              activeTab === 'settings'
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 shadow-md shadow-amber-500/10'
                : 'bg-stone-900/90 border-stone-800 hover:border-stone-700 text-stone-300 hover:text-stone-100 hover:bg-stone-900'
            }`}
            title="Open Settings (DCS Configuration, Updates & About)"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  activeTab === 'settings'
                    ? 'bg-amber-500/30 text-amber-300'
                    : 'bg-stone-800/80 text-stone-400 group-hover:text-amber-400 group-hover:bg-stone-800'
                }`}
              >
                <Gear className={`w-4 h-4 ${activeTab === 'settings' ? 'text-amber-400 animate-spin-slow' : ''}`} />
              </div>
              <div className="text-left min-w-0">
                <span className="font-display font-bold text-[15px] block leading-tight text-stone-200 group-hover:text-amber-300">
                  Settings
                </span>
              </div>
            </div>
            <span className="text-[11px] font-mono text-stone-500 bg-stone-950 px-1.5 py-0.5 rounded border border-stone-800/80 shrink-0">
              v{currentAppVersion}
            </span>
          </button>

          {/* User Discord & Member Dossier Mini Card */}
          {userSession ? (
            <div className="p-3 rounded-xl bg-stone-900/95 border border-stone-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div
                  onClick={() => setLoginModalOpen(true)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group"
                  title="Click to view Membership Clearance & Discord Role Sync"
                >
                  <AvatarImage
                    src={primaryAvatarUrl}
                    fallbackSrc={secondaryAvatarUrl}
                    alt={userSession.globalName}
                    className="w-9 h-9 rounded-lg object-cover border border-stone-700 group-hover:border-amber-500/60 transition-colors shrink-0"
                    fallback={
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center font-display font-bold text-sm border bg-amber-500/20 border-amber-500/50 text-amber-300 shrink-0">
                        {userSession.globalName.slice(0, 2).toUpperCase()}
                      </div>
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-display font-semibold text-stone-100 group-hover:text-amber-400 transition-colors truncate">
                        {userSession.globalName}
                      </p>
                      <span className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-400 font-mono text-[11px] font-bold shrink-0">
                        {memberProfile.grade}
                      </span>
                    </div>
                    <p className="text-xs text-stone-400 truncate">
                      {memberProfile.adminPosition
                        ? memberProfile.adminPosition
                        : memberProfile.squadronAssignment
                        ? `${memberProfile.squadronAssignment.code} "${memberProfile.squadronAssignment.nickname}"`
                        : `@${userSession.username}`}
                    </p>
                  </div>
                </div>

                {/* Action Buttons: Role Sync & Sign Out */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setShowLogoutConfirm(true)}
                    title="Sign out of Discord"
                    className="p-1.5 rounded-lg text-stone-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                  >
                    <SignOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-stone-900 border border-stone-800 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-display font-medium text-amber-300">
                <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Discord Auth Required</span>
              </div>
              <p className="text-xs text-stone-400 leading-relaxed">
                Sign in with Discord to verify your Global Task Force Overlord membership roles.
              </p>
              <button
                onClick={() => setLoginModalOpen(true)}
                className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all"
              >
                <UserCheck className="w-4 h-4" />
                Sign in with Discord
              </button>
            </div>
          )}
        </div>
      )}

      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={logoutDiscord}
        callsign={userSession?.globalName || userSession?.username || 'Pilot'}
        avatarUrl={primaryAvatarUrl}
        fallbackAvatarUrl={secondaryAvatarUrl}
      />
    </aside>
    </>
  );
};
