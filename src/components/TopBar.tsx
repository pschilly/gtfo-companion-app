import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Airplane,
  AirplaneTilt,
  ArrowCircleUp,
  ArrowLeft,
  ArrowRight,
  Bug,
  CalendarBlank,
  Certificate,
  Check,
  CheckCircle,
  CircleNotch,
  Compass,
  Cpu,
  Crosshair,
  GraduationCap,
  List,
  ListChecks,
  MagnifyingGlass,
  MapTrifold,
  Medal,
  Package,
  PaintBrush,
  Radio,
  Sparkle,
  Users,
  UsersFour,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { useSrsRadio } from '../context/SrsRadioContext';
import { searchFlightPlans } from '../services/flightPlanService';
import { isTauriRuntime } from '../services/tauriBridge';
import { partitionMemberCertificates } from '../utils/qualifications';
import { AvatarImage } from './AvatarImage';
import { DevPermissionsDropdown, ImpersonationBanner } from './DevPermissionsDropdown';
import { NotificationCenterDropdown } from './NotificationCenterDropdown';
import {
  AssetItem,
  CalendarEventItem,
  CampaignItem,
  FlightPlanSummary,
  MemberAward,
  QualifiedAirframe,
  SquadronDetail,
  TaskForceMember,
  TrainingMapItem,
} from '../types';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenMobileNav?: () => void;
}

type SearchCategoryFilter =
  | 'all'
  | 'flight_plans'
  | 'campaigns'
  | 'qualifications'
  | 'members'
  | 'squadrons'
  | 'training'
  | 'liveries'
  | 'mods'
  | 'awards';

interface SearchQualificationItem {
  id: number;
  code: string;
  name: string;
  airframe: string | null;
  category: string;
  awardedRole: string | null;
  xpValue: number;
  status: 'qualified' | 'in_training' | 'available';
  inCatalog: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  searchQuery,
  onSearchChange,
  onOpenMobileNav,
}) => {
  const isDesktop = isTauriRuntime();
  const {
    activeTab,
    manifest,
    outdatedAssets,
    updateAllOutdated,
    setActiveTab,
    appUpdate,
    setIsUpdateModalOpen,
    setIsBugReportModalOpen,
    memberFlightPlans,
    activeSortieFlightPlans,
    filedFlightPlans,
    memberProfile,
    setSelectedAsset,
    setSelectedFlightPlanId,
    setHighlightedCertId,
    upcomingCalendarEvents,
    checklistSummary,
    campaignsList,
    setSelectedCampaignId,
    setActiveCampaignSubTab,
    trainingMapsList,
    trainingSortiesList,
    openTrainingMap,
    openTrainingMission,
    canViewSection,
    settings,
    userSession,
    qualificationsCatalog,
    setSelectedQualificationTarget,
    isQualificationTracked,
    taskForceRoster,
    openRosterMember,
    squadronsList,
    openSquadron,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
    releaseChannel,
    currentAppVersion,
  } = useApp();
  const {
    isMonitoring: isSrsMonitoring,
    isDrawerOpen: isSrsDrawerOpen,
    activeRxCount: srsActiveRxCount,
    toggleDrawer: toggleSrsDrawer,
  } = useSrsRadio();

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<SearchCategoryFilter>('all');
  const [remoteFlightPlans, setRemoteFlightPlans] = useState<FlightPlanSummary[]>([]);
  const [isSearchingFlightPlans, setIsSearchingFlightPlans] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const flightPlanSearchSeqRef = useRef(0);

  const q = searchQuery.trim().toLowerCase();
  const cleanQ = q.replace(/^#/, '');

  const canViewAtc = canViewSection('atc');
  const canViewCampaigns = canViewSection('campaigns');
  const canViewQualificationsZone = canViewSection('qualifications');
  const canViewRoster = canViewSection('roster');
  const canViewSquadrons = canViewSection('squadrons');
  const canViewTrainingMaps = canViewSection('training_maps');
  const canViewTrainingMissions = canViewSection('training_missions');
  const canViewAssets = canViewSection('assets');

  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced server-side flight plan search (covers all visible plans beyond the 50-item filed cache)
  useEffect(() => {
    const eligible =
      isSearchOpen && canViewAtc && (cleanQ.length >= 2 || /^\d+$/.test(cleanQ));

    if (!eligible) {
      flightPlanSearchSeqRef.current += 1;
      setRemoteFlightPlans([]);
      setIsSearchingFlightPlans(false);
      return;
    }

    const reqSeq = ++flightPlanSearchSeqRef.current;
    setIsSearchingFlightPlans(true);

    const timer = window.setTimeout(async () => {
      try {
        const plans = await searchFlightPlans(
          settings.memberPortalApiUrl,
          cleanQ,
          10,
          userSession?.accessToken
        );
        if (flightPlanSearchSeqRef.current === reqSeq) {
          setRemoteFlightPlans(plans);
        }
      } catch {
        if (flightPlanSearchSeqRef.current === reqSeq) {
          setRemoteFlightPlans([]);
        }
      } finally {
        if (flightPlanSearchSeqRef.current === reqSeq) {
          setIsSearchingFlightPlans(false);
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    isSearchOpen,
    canViewAtc,
    cleanQ,
    settings.memberPortalApiUrl,
    userSession?.accessToken,
  ]);

  // 1. Matching Flight Plans (name, callsign, permanent FP identifier, or numeric ID)
  const allMatchingFlightPlans = useMemo<FlightPlanSummary[]>(() => {
    if (!q || !canViewAtc) return [];
    const map = new Map<string, FlightPlanSummary>();
    const isNumericQuery = /^\d+$/.test(cleanQ);

    [
      ...memberFlightPlans,
      ...activeSortieFlightPlans,
      ...filedFlightPlans,
      ...remoteFlightPlans,
    ].forEach((plan) => {
      const key = plan.id ? `id:${plan.id}` : `ident:${plan.identifier}`;
      if (map.has(key)) return;

      const idStr = plan.id !== undefined && plan.id !== null ? String(plan.id) : '';
      const identLower = (plan.identifier || '').toLowerCase();
      const nameLower = (plan.name || '').toLowerCase();
      const callsignLower = (plan.callsign || '').toLowerCase();

      const match =
        (isNumericQuery && (idStr === cleanQ || idStr.startsWith(cleanQ))) ||
        (cleanQ.length > 0 && identLower.includes(cleanQ)) ||
        nameLower.includes(q) ||
        callsignLower.includes(q) ||
        plan.departure_airfield?.toLowerCase().includes(q) ||
        plan.destination_airfield?.toLowerCase().includes(q) ||
        plan.airframe?.name?.toLowerCase().includes(q) ||
        plan.airframe?.abbreviation?.toLowerCase().includes(q) ||
        plan.remarks?.toLowerCase().includes(q) ||
        plan.description?.toLowerCase().includes(q);

      if (match) {
        map.set(key, plan);
      }
    });

    const rankPlan = (plan: FlightPlanSummary): number => {
      const idStr = plan.id !== undefined && plan.id !== null ? String(plan.id) : '';
      const identLower = (plan.identifier || '').toLowerCase();
      const nameLower = (plan.name || '').toLowerCase();
      const callsignLower = (plan.callsign || '').toLowerCase();
      if ((isNumericQuery && idStr === cleanQ) || identLower === cleanQ) return 0;
      if (
        (cleanQ.length > 0 && identLower.startsWith(cleanQ)) ||
        nameLower.startsWith(q) ||
        callsignLower.startsWith(q)
      ) {
        return 1;
      }
      return 2;
    };

    return Array.from(map.values()).sort((a, b) => rankPlan(a) - rankPlan(b));
  }, [
    q,
    cleanQ,
    canViewAtc,
    memberFlightPlans,
    activeSortieFlightPlans,
    filedFlightPlans,
    remoteFlightPlans,
  ]);

  // 2. Matching Campaigns (prioritizing campaign name)
  const allMatchingCampaigns = useMemo<CampaignItem[]>(() => {
    if (!q || !canViewCampaigns) return [];
    const matched = campaignsList.filter((camp) => {
      return (
        camp.name?.toLowerCase().includes(q) ||
        camp.abbreviation?.toLowerCase().includes(q) ||
        camp.theatre?.toLowerCase().includes(q) ||
        camp.era?.toLowerCase().includes(q) ||
        camp.dcsServer?.toLowerCase().includes(q) ||
        camp.statusLabel?.toLowerCase().includes(q) ||
        camp.descriptionSummary?.toLowerCase().includes(q)
      );
    });

    const rankCampaign = (camp: CampaignItem): number => {
      const nameLower = (camp.name || '').toLowerCase();
      if (nameLower === q) return 0;
      if (nameLower.startsWith(q)) return 1;
      if (nameLower.includes(q)) return 2;
      return 3;
    };

    return matched.sort((a, b) => rankCampaign(a) - rankCampaign(b));
  }, [q, canViewCampaigns, campaignsList]);

  // 3. Matching Qualifications (full S3 catalog + personal certificates, by name or code)
  const allMatchingQualifications = useMemo<SearchQualificationItem[]>(() => {
    if (!q) return [];

    const { issued, inTraining } = partitionMemberCertificates(memberProfile?.certificates);
    const issuedIds = new Set(issued.map((c) => c.id));
    const issuedCodes = new Set(issued.map((c) => c.code.toUpperCase()).filter(Boolean));
    const inTrainingIds = new Set(inTraining.map((c) => c.id));
    const inTrainingCodes = new Set(inTraining.map((c) => c.code.toUpperCase()).filter(Boolean));

    const items: SearchQualificationItem[] = [];
    const seenIds = new Set<number>();
    const seenCodes = new Set<string>();

    if (canViewQualificationsZone) {
      for (const course of qualificationsCatalog) {
        const codeUpper = (course.code || '').toUpperCase();
        const isIssued =
          issuedIds.has(course.id) || (Boolean(codeUpper) && issuedCodes.has(codeUpper));
        const isTraining =
          !isIssued &&
          (inTrainingIds.has(course.id) ||
            (Boolean(codeUpper) && inTrainingCodes.has(codeUpper)) ||
            isQualificationTracked(course.id));

        seenIds.add(course.id);
        if (codeUpper) seenCodes.add(codeUpper);

        items.push({
          id: course.id,
          code: course.code,
          name: course.name,
          airframe: course.airframe || null,
          category: course.category || 'Qualification',
          awardedRole: course.awardedRole || null,
          xpValue: course.xpValue || 0,
          status: isIssued ? 'qualified' : isTraining ? 'in_training' : 'available',
          inCatalog: true,
        });
      }
    }

    for (const cert of memberProfile?.certificates || []) {
      const codeUpper = (cert.code || '').toUpperCase();
      if (seenIds.has(cert.id) || (codeUpper && seenCodes.has(codeUpper))) {
        continue;
      }
      seenIds.add(cert.id);
      if (codeUpper) seenCodes.add(codeUpper);

      const isIssued = issuedIds.has(cert.id);
      items.push({
        id: cert.id,
        code: cert.code,
        name: cert.name,
        airframe: cert.airframe || null,
        category: 'Personal Certification',
        awardedRole: cert.awardedRole || null,
        xpValue: cert.xpValue || 0,
        status: isIssued ? 'qualified' : 'in_training',
        inCatalog: false,
      });
    }

    const matched = items.filter((item) => {
      return (
        item.code?.toLowerCase().includes(q) ||
        item.name?.toLowerCase().includes(q) ||
        item.airframe?.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.awardedRole?.toLowerCase().includes(q)
      );
    });

    const rankQualification = (item: SearchQualificationItem): number => {
      const codeLower = (item.code || '').toLowerCase();
      const nameLower = (item.name || '').toLowerCase();
      if (codeLower === q || nameLower === q) return 0;
      if (codeLower.startsWith(q)) return 1;
      if (nameLower.startsWith(q)) return 2;
      if (codeLower.includes(q) || nameLower.includes(q)) return 3;
      return 4;
    };

    return matched.sort((a, b) => rankQualification(a) - rankQualification(b));
  }, [
    q,
    canViewQualificationsZone,
    qualificationsCatalog,
    memberProfile?.certificates,
    isQualificationTracked,
  ]);

  // 4. Matching Members (Task Force roster by name / callsign)
  const allMatchingMembers = useMemo<TaskForceMember[]>(() => {
    if (!q || !canViewRoster) return [];
    const matched = taskForceRoster.filter((member) => {
      return (
        member.name?.toLowerCase().includes(q) ||
        member.callsign?.toLowerCase().includes(q)
      );
    });

    const rankMember = (member: TaskForceMember): number => {
      const callLower = (member.callsign || '').toLowerCase();
      const nameLower = (member.name || '').toLowerCase();
      if (callLower === q || nameLower === q) return 0;
      if (callLower.startsWith(q) || nameLower.startsWith(q)) return 1;
      return 2;
    };

    return matched.sort((a, b) => rankMember(a) - rankMember(b));
  }, [q, canViewRoster, taskForceRoster]);

  // 5. Matching Squadrons (by name, abbreviation/code, or nickname)
  const allMatchingSquadrons = useMemo<SquadronDetail[]>(() => {
    if (!q || !canViewSquadrons) return [];
    const matched = squadronsList.filter((sq) => {
      return (
        sq.name?.toLowerCase().includes(q) ||
        sq.abbreviation?.toLowerCase().includes(q) ||
        sq.code?.toLowerCase().includes(q) ||
        sq.nickname?.toLowerCase().includes(q)
      );
    });

    const rankSquadron = (sq: SquadronDetail): number => {
      const nameLower = (sq.name || '').toLowerCase();
      const codeLower = (sq.code || '').toLowerCase();
      const abbrLower = (sq.abbreviation || '').toLowerCase();
      const nickLower = (sq.nickname || '').toLowerCase();
      if (nameLower === q || codeLower === q || abbrLower === q) return 0;
      if (nameLower.startsWith(q) || codeLower.startsWith(q) || abbrLower.startsWith(q)) return 1;
      if (nickLower.startsWith(q)) return 2;
      return 3;
    };

    return matched.sort((a, b) => rankSquadron(a) - rankSquadron(b));
  }, [q, canViewSquadrons, squadronsList]);

  // 6. Matching Awards & Commendations
  const matchingAwards = useMemo<MemberAward[]>(() => {
    if (!q) return [];
    const awards = memberProfile?.awards || [];
    return awards
      .filter((award) => {
        return (
          award.name?.toLowerCase().includes(q) ||
          award.category?.toLowerCase().includes(q) ||
          award.description?.toLowerCase().includes(q) ||
          award.citation?.toLowerCase().includes(q)
        );
      })
      .slice(0, 4);
  }, [q, memberProfile?.awards]);

  // 7. Matching Liveries
  const matchingLiveries = useMemo<AssetItem[]>(() => {
    if (!isDesktop || !canViewAssets || !q) return [];
    return manifest.assets
      .filter((asset) => {
        if (asset.category !== 'livery') return false;
        return (
          asset.name?.toLowerCase().includes(q) ||
          asset.aircraftOrModule?.toLowerCase().includes(q) ||
          asset.author?.toLowerCase().includes(q) ||
          asset.tags?.some((t) => t.toLowerCase().includes(q)) ||
          asset.description?.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [isDesktop, canViewAssets, q, manifest.assets]);

  // 8. Matching Technical Mods
  const matchingMods = useMemo<AssetItem[]>(() => {
    if (!isDesktop || !canViewAssets || !q) return [];
    return manifest.assets
      .filter((asset) => {
        if (asset.category !== 'mod') return false;
        return (
          asset.name?.toLowerCase().includes(q) ||
          asset.author?.toLowerCase().includes(q) ||
          asset.tags?.some((t) => t.toLowerCase().includes(q)) ||
          asset.description?.toLowerCase().includes(q)
        );
      })
      .slice(0, 4);
  }, [isDesktop, canViewAssets, q, manifest.assets]);

  // 9. Matching Airframes
  const matchingAirframes = useMemo<QualifiedAirframe[]>(() => {
    if (!q) return [];
    const airframes = memberProfile?.qualifiedAirframes || [];
    return airframes
      .filter((af) => {
        return (
          af.name?.toLowerCase().includes(q) ||
          af.abbreviation?.toLowerCase().includes(q) ||
          af.dcsEntity?.toLowerCase().includes(q)
        );
      })
      .slice(0, 3);
  }, [q, memberProfile?.qualifiedAirframes]);

  // 10. Matching S3 Training Maps & Training Missions
  const matchingTrainingMaps = useMemo<TrainingMapItem[]>(() => {
    if (!q || !canViewTrainingMaps) return [];
    return trainingMapsList
      .filter((tm) => {
        return (
          tm.name?.toLowerCase().includes(q) ||
          tm.theatre?.toLowerCase().includes(q) ||
          tm.dcsServer?.toLowerCase().includes(q) ||
          tm.descriptionSummary?.toLowerCase().includes(q)
        );
      })
      .slice(0, 4);
  }, [q, canViewTrainingMaps, trainingMapsList]);

  const matchingTrainingSorties = useMemo<CalendarEventItem[]>(() => {
    if (!q || !canViewTrainingMissions) return [];
    return trainingSortiesList
      .filter((s) => {
        return (
          s.name?.toLowerCase().includes(q) ||
          s.trainer_name?.toLowerCase().includes(q) ||
          s.theatre?.toLowerCase().includes(q) ||
          s.server?.toLowerCase().includes(q) ||
          s.training_map_name?.toLowerCase().includes(q) ||
          s.notes?.toLowerCase().includes(q)
        );
      })
      .slice(0, 4);
  }, [q, canViewTrainingMissions, trainingSortiesList]);

  const matchingTrainingCount =
    matchingTrainingMaps.length + matchingTrainingSorties.length;

  const totalMatchesCount =
    allMatchingFlightPlans.length +
    allMatchingCampaigns.length +
    allMatchingQualifications.length +
    allMatchingMembers.length +
    allMatchingSquadrons.length +
    matchingTrainingCount +
    matchingAwards.length +
    matchingLiveries.length +
    matchingMods.length +
    matchingAirframes.length;

  const effectiveCategoryFilter = useMemo<SearchCategoryFilter>(() => {
    if (categoryFilter === 'all') return 'all';
    const counts: Record<Exclude<SearchCategoryFilter, 'all'>, number> = {
      flight_plans: allMatchingFlightPlans.length,
      campaigns: allMatchingCampaigns.length,
      qualifications: allMatchingQualifications.length,
      members: allMatchingMembers.length,
      squadrons: allMatchingSquadrons.length,
      training: matchingTrainingCount,
      liveries: matchingLiveries.length,
      mods: matchingMods.length,
      awards: matchingAwards.length,
    };
    if (categoryFilter === 'flight_plans' && isSearchingFlightPlans) {
      return 'flight_plans';
    }
    return counts[categoryFilter] > 0 ? categoryFilter : 'all';
  }, [
    categoryFilter,
    allMatchingFlightPlans.length,
    allMatchingCampaigns.length,
    allMatchingQualifications.length,
    allMatchingMembers.length,
    allMatchingSquadrons.length,
    matchingTrainingCount,
    matchingLiveries.length,
    matchingMods.length,
    matchingAwards.length,
    isSearchingFlightPlans,
  ]);

  const visibleFlightPlans = useMemo(
    () =>
      allMatchingFlightPlans.slice(
        0,
        effectiveCategoryFilter === 'flight_plans' ? 10 : 6
      ),
    [allMatchingFlightPlans, effectiveCategoryFilter]
  );

  const visibleCampaigns = useMemo(
    () =>
      allMatchingCampaigns.slice(
        0,
        effectiveCategoryFilter === 'campaigns' ? 10 : 5
      ),
    [allMatchingCampaigns, effectiveCategoryFilter]
  );

  const visibleQualifications = useMemo(
    () =>
      allMatchingQualifications.slice(
        0,
        effectiveCategoryFilter === 'qualifications' ? 12 : 6
      ),
    [allMatchingQualifications, effectiveCategoryFilter]
  );

  const visibleMembers = useMemo(
    () =>
      allMatchingMembers.slice(
        0,
        effectiveCategoryFilter === 'members' ? 12 : 6
      ),
    [allMatchingMembers, effectiveCategoryFilter]
  );

  const visibleSquadrons = useMemo(
    () =>
      allMatchingSquadrons.slice(
        0,
        effectiveCategoryFilter === 'squadrons' ? 12 : 6
      ),
    [allMatchingSquadrons, effectiveCategoryFilter]
  );

  const closeAndResetSearch = () => {
    setIsSearchOpen(false);
    setCategoryFilter('all');
    onSearchChange('');
  };

  const handleSelectTrainingMapResult = (tm: TrainingMapItem) => {
    openTrainingMap(tm.id);
    closeAndResetSearch();
  };

  const handleSelectTrainingSortieResult = (sortie: CalendarEventItem) => {
    openTrainingMission(sortie.id);
    closeAndResetSearch();
  };

  const handleSelectCampaign = (camp: CampaignItem) => {
    setSelectedCampaignId(camp.id);
    setActiveCampaignSubTab('overview');
    setActiveTab('campaigns');
    closeAndResetSearch();
  };

  const handleSelectFlightPlan = (plan: FlightPlanSummary) => {
    setSelectedFlightPlanId(plan.id || plan.identifier);
    setActiveTab('atc');
    closeAndResetSearch();
  };

  const handleSelectQualification = (item: SearchQualificationItem) => {
    if (item.inCatalog && canViewQualificationsZone) {
      setSelectedQualificationTarget(item.code || String(item.id));
      setActiveTab('qualifications_zone');
    } else {
      setHighlightedCertId(item.id);
      setActiveTab('qualifications');
    }
    closeAndResetSearch();
  };

  const handleSelectMember = (member: TaskForceMember) => {
    openRosterMember(member.id);
    closeAndResetSearch();
  };

  const handleSelectSquadron = (sq: SquadronDetail) => {
    openSquadron(sq.id);
    closeAndResetSearch();
  };

  const handleSelectAward = () => {
    setActiveTab('awards');
    closeAndResetSearch();
  };

  const handleSelectAirframe = () => {
    setActiveTab('airframes');
    closeAndResetSearch();
  };

  const handleSelectAsset = (asset: AssetItem) => {
    setSelectedAsset(asset);
    closeAndResetSearch();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeAndResetSearch();
      searchInputRef.current?.blur();
    }
  };

  return (
    <header className="relative z-40 h-16 bg-stone-950/95 backdrop-blur-md border-b border-stone-800/80 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
      <div className="flex items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            title="Open navigation menu"
            aria-label="Open navigation menu"
            className="lg:hidden w-9 h-9 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <List className="w-5 h-5" />
          </button>
        )}

        {/* History Back / Forward Buttons */}
        <div className="hidden md:flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={goBack}
            disabled={!canGoBack}
            title="Back (Mouse Back / Alt+Left)"
            aria-label="Go Back"
            className="w-8 h-8 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 flex items-center justify-center transition-colors disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goForward}
            disabled={!canGoForward}
            title="Forward (Mouse Forward / Alt+Right)"
            aria-label="Go Forward"
            className="w-8 h-8 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 flex items-center justify-center transition-colors disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Global Omnisearch Search Bar */}
        <div
          ref={searchContainerRef}
          data-tour="topbar-search"
          className="relative flex-1 max-w-2xl 2xl:max-w-3xl"
        >
        <MagnifyingGlass className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onFocus={() => {
            if (q) setIsSearchOpen(true);
          }}
          onChange={(e) => {
            onSearchChange(e.target.value);
            if (e.target.value.trim()) {
              setIsSearchOpen(true);
            } else {
              setIsSearchOpen(false);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search flight plans, campaigns, qualifications, members, squadrons..."
          className="w-full pl-9 sm:pl-10 pr-8 sm:pr-10 py-2 rounded-xl bg-stone-900/90 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60 focus:ring-1 focus:ring-amber-500/30 transition-all font-sans"
        />
        {searchQuery ? (
          <button
            onClick={() => {
              closeAndResetSearch();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-stone-400 hover:text-stone-200 p-1"
            title="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <span className="hidden sm:inline absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-500 border border-stone-800 bg-stone-950 px-1.5 py-0.5 rounded">
            ESC
          </span>
        )}

        {/* Global Omnisearch Results Dropdown */}
        {isSearchOpen && q && (
          <div className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-full sm:min-w-[560px] max-w-2xl bg-stone-950/98 backdrop-blur-xl border border-stone-800 rounded-2xl shadow-2xl shadow-stone-950/90 overflow-hidden z-50 divide-y divide-stone-800/80 animate-in fade-in zoom-in-95 duration-100">
            {/* Filter Tabs Header */}
            <div className="p-2.5 bg-stone-900/95 border-b border-stone-800 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                <button
                  onClick={() => setCategoryFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                    effectiveCategoryFilter === 'all'
                      ? 'bg-amber-500 text-stone-950 font-bold'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                  }`}
                >
                  <span>All</span>
                  <span className="text-[11px] tabular-nums opacity-75">({totalMatchesCount})</span>
                </button>
                {(allMatchingFlightPlans.length > 0 || isSearchingFlightPlans) && (
                  <button
                    onClick={() => setCategoryFilter('flight_plans')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'flight_plans'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    {isSearchingFlightPlans ? (
                      <CircleNotch className="w-3 h-3 animate-spin" />
                    ) : (
                      <Compass className="w-3 h-3" />
                    )}
                    <span>Flight Plans</span>
                    <span className="text-[11px] tabular-nums opacity-75">({allMatchingFlightPlans.length})</span>
                  </button>
                )}
                {allMatchingCampaigns.length > 0 && (
                  <button
                    onClick={() => setCategoryFilter('campaigns')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'campaigns'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>Campaigns</span>
                    <span className="text-[11px] tabular-nums opacity-75">({allMatchingCampaigns.length})</span>
                  </button>
                )}
                {allMatchingQualifications.length > 0 && (
                  <button
                    onClick={() => setCategoryFilter('qualifications')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'qualifications'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Certificate className="w-3 h-3" />
                    <span>Qualifications</span>
                    <span className="text-[11px] tabular-nums opacity-75">({allMatchingQualifications.length})</span>
                  </button>
                )}
                {allMatchingMembers.length > 0 && (
                  <button
                    onClick={() => setCategoryFilter('members')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'members'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Users className="w-3 h-3" />
                    <span>Members</span>
                    <span className="text-[11px] tabular-nums opacity-75">({allMatchingMembers.length})</span>
                  </button>
                )}
                {allMatchingSquadrons.length > 0 && (
                  <button
                    onClick={() => setCategoryFilter('squadrons')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'squadrons'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <UsersFour className="w-3 h-3" />
                    <span>Squadrons</span>
                    <span className="text-[11px] tabular-nums opacity-75">({allMatchingSquadrons.length})</span>
                  </button>
                )}
                {matchingTrainingCount > 0 && (
                  <button
                    onClick={() => setCategoryFilter('training')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'training'
                        ? 'bg-sky-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <GraduationCap className="w-3 h-3" />
                    <span>S3 Training</span>
                    <span className="text-[11px] tabular-nums opacity-75">({matchingTrainingCount})</span>
                  </button>
                )}
                {matchingLiveries.length > 0 && (
                  <button
                    onClick={() => setCategoryFilter('liveries')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'liveries'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <PaintBrush className="w-3 h-3" />
                    <span>Liveries</span>
                    <span className="text-[11px] tabular-nums opacity-75">({matchingLiveries.length})</span>
                  </button>
                )}
                {matchingMods.length > 0 && (
                  <button
                    onClick={() => setCategoryFilter('mods')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'mods'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Cpu className="w-3 h-3" />
                    <span>Mods</span>
                    <span className="text-[11px] tabular-nums opacity-75">({matchingMods.length})</span>
                  </button>
                )}
                {matchingAwards.length > 0 && (
                  <button
                    onClick={() => setCategoryFilter('awards')}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 ${
                      effectiveCategoryFilter === 'awards'
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Medal className="w-3 h-3" />
                    <span>Awards</span>
                    <span className="text-[11px] tabular-nums opacity-75">({matchingAwards.length})</span>
                  </button>
                )}
              </div>
              <span className="text-xs text-stone-500 tabular-nums shrink-0 hidden sm:inline">
                {isSearchingFlightPlans && totalMatchesCount === 0
                  ? 'Searching...'
                  : `${totalMatchesCount} result${totalMatchesCount === 1 ? '' : 's'}`}
              </span>
            </div>

            {/* Scrollable Results List */}
            <div className="max-h-[460px] overflow-y-auto divide-y divide-stone-800/80 bg-stone-950/90">
              {totalMatchesCount === 0 ? (
                isSearchingFlightPlans ? (
                  <div className="py-10 px-6 text-center space-y-2">
                    <CircleNotch className="w-7 h-7 text-amber-400 mx-auto animate-spin" />
                    <p className="text-sm font-semibold text-stone-300">
                      Searching flight plans for &ldquo;{searchQuery}&rdquo;...
                    </p>
                  </div>
                ) : (
                  <div className="py-10 px-6 text-center space-y-2">
                    <MagnifyingGlass className="w-8 h-8 text-stone-600 mx-auto" />
                    <p className="text-sm font-semibold text-stone-300">
                      No results found for &ldquo;{searchQuery}&rdquo;
                    </p>
                    <p className="text-xs text-stone-500 max-w-md mx-auto">
                      Try searching by flight plan name or ID (e.g. FP-B7K9Q, 42), campaign name, qualification name or code (e.g. TQC), member name, or squadron name.
                    </p>
                  </div>
                )
              ) : (
                <>
                  {/* Category: Flight Plans */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'flight_plans') &&
                    visibleFlightPlans.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Compass className="w-3.5 h-3.5 text-amber-400" />
                            <span>Flight Plans</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">
                            {allMatchingFlightPlans.length} match{allMatchingFlightPlans.length === 1 ? '' : 'es'}
                          </span>
                        </div>
                        {visibleFlightPlans.map((plan) => (
                          <div
                            key={plan.id || plan.identifier}
                            onClick={() => handleSelectFlightPlan(plan)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-400 group-hover:scale-105 transition-transform">
                                <AirplaneTilt className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs font-bold text-amber-300 bg-stone-900 px-1.5 py-0.5 rounded border border-stone-800 shrink-0">
                                    #{plan.identifier}
                                  </span>
                                  {plan.id !== undefined && plan.id !== null && (
                                    <span className="font-mono text-[11px] text-stone-500 shrink-0">
                                      ID {plan.id}
                                    </span>
                                  )}
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {plan.callsign || plan.name}
                                    {plan.name && plan.callsign && plan.name !== plan.callsign
                                      ? ` (${plan.name})`
                                      : ''}
                                  </h4>
                                  {plan.is_filed ? (
                                    <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                                      FILED
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded text-[11px] text-stone-400 bg-stone-900 border border-stone-800 shrink-0">
                                      DRAFT
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5 font-mono">
                                  {plan.airframe?.name || 'Aircraft'} &bull; {plan.departure_airfield || 'DEP'} ➔ {plan.destination_airfield || 'ARR'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">Open Plan</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Campaigns */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'campaigns') &&
                    visibleCampaigns.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                            <span>Operations // Campaigns</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">
                            {allMatchingCampaigns.length} match{allMatchingCampaigns.length === 1 ? '' : 'es'}
                          </span>
                        </div>
                        {visibleCampaigns.map((camp) => (
                          <div
                            key={camp.id}
                            onClick={() => handleSelectCampaign(camp)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-400">
                                <Crosshair className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {camp.name}
                                  </h4>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-stone-900 border border-stone-800 text-amber-300 shrink-0">
                                    {camp.statusLabel}
                                  </span>
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {camp.theatre || 'Active Theatre'} &bull; {camp.progressPercentage}% complete
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">Overview</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Qualifications & Certifications */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'qualifications') &&
                    visibleQualifications.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Certificate className="w-3.5 h-3.5 text-amber-400" />
                            <span>Qualifications &amp; Certifications</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">
                            {allMatchingQualifications.length} match{allMatchingQualifications.length === 1 ? '' : 'es'}
                          </span>
                        </div>
                        {visibleQualifications.map((qual) => (
                          <div
                            key={`${qual.id}-${qual.code}`}
                            onClick={() => handleSelectQualification(qual)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                                  qual.status === 'qualified'
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                    : qual.status === 'in_training'
                                    ? 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                                    : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                                }`}
                              >
                                <Certificate className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  {qual.code && (
                                    <span className="font-mono text-xs font-bold text-amber-300 bg-stone-900 px-1.5 py-0.5 rounded border border-stone-800 shrink-0">
                                      {qual.code}
                                    </span>
                                  )}
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {qual.name}
                                  </h4>
                                  {qual.status === 'qualified' && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                                      <CheckCircle className="w-3 h-3" />
                                      <span>QUALIFIED</span>
                                    </span>
                                  )}
                                  {qual.status === 'in_training' && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">
                                      <span>IN TRAINING</span>
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {qual.airframe || qual.category} &bull; +{qual.xpValue || 0} XP
                                  {qual.awardedRole ? ` • Role: ${qual.awardedRole}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">
                                {qual.inCatalog && canViewQualificationsZone ? 'Open Syllabus' : 'View Dossier'}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Task Force Members */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'members') &&
                    visibleMembers.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-amber-400" />
                            <span>S1 // Members</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">
                            {allMatchingMembers.length} match{allMatchingMembers.length === 1 ? '' : 'es'}
                          </span>
                        </div>
                        {visibleMembers.map((member) => (
                          <div
                            key={member.id}
                            onClick={() => handleSelectMember(member)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <AvatarImage
                                src={member.avatar}
                                alt={member.callsign}
                                className="w-9 h-9 rounded-xl object-cover border border-stone-800 shrink-0"
                                fallback={
                                  <div className="w-9 h-9 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center font-display font-bold text-xs text-amber-400 shrink-0">
                                    {(member.callsign || member.name || 'AV').slice(0, 2).toUpperCase()}
                                  </div>
                                }
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {member.callsign || member.name}
                                  </h4>
                                  <span className="font-mono text-[11px] font-bold text-amber-300 bg-stone-900 px-1.5 py-0.5 rounded border border-stone-800 shrink-0">
                                    {member.grade}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[11px] font-bold uppercase shrink-0 ${
                                      member.isCore
                                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                        : 'bg-stone-900 text-stone-400 border border-stone-800'
                                    }`}
                                  >
                                    {member.isCore ? 'CORE' : 'Community'}
                                  </span>
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {[
                                    member.squadronAbbreviation || member.squadron || 'Task Force',
                                    member.position,
                                    member.primaryAirframe,
                                  ]
                                    .filter(Boolean)
                                    .join(' • ')}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">View Dossier</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Squadrons */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'squadrons') &&
                    visibleSquadrons.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <UsersFour className="w-3.5 h-3.5 text-amber-400" />
                            <span>S1 // Squadrons</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">
                            {allMatchingSquadrons.length} match{allMatchingSquadrons.length === 1 ? '' : 'es'}
                          </span>
                        </div>
                        {visibleSquadrons.map((sq) => (
                          <div
                            key={sq.id || sq.code}
                            onClick={() => handleSelectSquadron(sq)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-stone-900 border border-stone-800 p-1 flex items-center justify-center shrink-0">
                                {sq.emblemUrl ? (
                                  <img
                                    src={sq.emblemUrl}
                                    alt={sq.name}
                                    onError={(e) => {
                                      const target = e.currentTarget;
                                      if (
                                        target.src !==
                                        'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
                                      ) {
                                        target.src =
                                          'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png';
                                      }
                                    }}
                                    className="max-h-full max-w-full object-contain"
                                  />
                                ) : (
                                  <AirplaneTilt className="w-5 h-5 text-amber-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  {(sq.abbreviation || sq.code) && (
                                    <span className="font-mono text-xs font-bold text-amber-300 bg-stone-900 px-1.5 py-0.5 rounded border border-stone-800 shrink-0">
                                      {sq.abbreviation || sq.code}
                                    </span>
                                  )}
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {sq.name}
                                  </h4>
                                  {sq.nickname && (
                                    <span className="text-xs text-amber-400/90 truncate hidden sm:inline">
                                      &ldquo;{sq.nickname}&rdquo;
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {[sq.primaryAirframe, sq.role].filter(Boolean).join(' • ')}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">Inspect</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: S3 Training (Maps & Missions) */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'training') &&
                    matchingTrainingCount > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-sky-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <GraduationCap className="w-3.5 h-3.5 text-sky-400" />
                            <span>S3 - Training</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">
                            {matchingTrainingCount} match{matchingTrainingCount === 1 ? '' : 'es'}
                          </span>
                        </div>
                        {matchingTrainingMaps.map((tm) => (
                          <div
                            key={`tm-${tm.id}`}
                            onClick={() => handleSelectTrainingMapResult(tm)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-sky-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0 text-sky-400">
                                <MapTrifold className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-sky-300 transition-colors">
                                    {tm.name}
                                  </h4>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-stone-900 border border-stone-800 text-sky-300">
                                    Training Map
                                  </span>
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {tm.theatre || 'Training Theatre'}
                                  {tm.dcsServer ? ` • ${tm.dcsServer}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-sky-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">Open Map</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                        {matchingTrainingSorties.map((sortie) => (
                          <div
                            key={`ts-${sortie.id}`}
                            onClick={() => handleSelectTrainingSortieResult(sortie)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-sky-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0 text-sky-400">
                                <GraduationCap className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-sky-300 transition-colors">
                                    {sortie.name}
                                  </h4>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-stone-900 border border-stone-800 text-amber-300">
                                    Training Mission
                                  </span>
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {sortie.trainer_name || 'S3 Staff'}
                                  {sortie.theatre ? ` • ${sortie.theatre}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-sky-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">Inspect</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Liveries & Skins */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'liveries') &&
                    matchingLiveries.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <PaintBrush className="w-3.5 h-3.5 text-amber-400" />
                            <span>Liveries &amp; Aircraft Skins</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">{matchingLiveries.length} match{matchingLiveries.length === 1 ? '' : 'es'}</span>
                        </div>
                        {matchingLiveries.map((asset) => (
                          <div
                            key={asset.id}
                            onClick={() => handleSelectAsset(asset)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {asset.imagePreviewUrl ? (
                                <img
                                  src={asset.imagePreviewUrl}
                                  alt={asset.name}
                                  className="w-9 h-9 rounded-xl object-cover border border-stone-800 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0 text-amber-400">
                                  <PaintBrush className="w-5 h-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {asset.name}
                                  </h4>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] bg-stone-900 border border-stone-800 text-stone-400">
                                    {asset.aircraftOrModule || 'Livery'}
                                  </span>
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {asset.author ? `by ${asset.author}` : ''} {asset.tags?.length ? `• ${asset.tags.join(', ')}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">Inspect</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Technical Mods */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'mods') &&
                    matchingMods.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5 text-amber-400" />
                            <span>Technical Mods &amp; Utilities</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">{matchingMods.length} match{matchingMods.length === 1 ? '' : 'es'}</span>
                        </div>
                        {matchingMods.map((mod) => (
                          <div
                            key={mod.id}
                            onClick={() => handleSelectAsset(mod)}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0 text-cyan-400">
                                <Package className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {mod.name}
                                  </h4>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-mono bg-stone-900 border border-stone-800 text-cyan-400">
                                    v{mod.version}
                                  </span>
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {mod.description || 'DCS technical modification package'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">Inspect</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Awards & Medals */}
                  {(effectiveCategoryFilter === 'all' || effectiveCategoryFilter === 'awards') &&
                    matchingAwards.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Medal className="w-3.5 h-3.5 text-amber-400" />
                            <span>Awards &amp; Decorations</span>
                          </span>
                          <span className="text-stone-500 tabular-nums">{matchingAwards.length} match{matchingAwards.length === 1 ? '' : 'es'}</span>
                        </div>
                        {matchingAwards.map((award) => (
                          <div
                            key={award.id}
                            onClick={handleSelectAward}
                            className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-400">
                                <Medal className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                    {award.name}
                                  </h4>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] tabular-nums bg-stone-900 border border-stone-800 text-amber-400">
                                    {award.issueCount}x Awarded
                                  </span>
                                </div>
                                <p className="text-xs text-stone-400 truncate mt-0.5">
                                  {award.category} • +{award.xpValue || 0} XP
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                              <span className="hidden sm:inline text-xs font-medium">View Awards</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Category: Airframes */}
                  {effectiveCategoryFilter === 'all' && matchingAirframes.length > 0 && (
                    <div className="p-2 space-y-1">
                      <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Airplane className="w-3.5 h-3.5 text-amber-400" />
                          <span>Airframes</span>
                        </span>
                        <span className="text-stone-500 tabular-nums">{matchingAirframes.length} match{matchingAirframes.length === 1 ? '' : 'es'}</span>
                      </div>
                      {matchingAirframes.map((af) => (
                        <div
                          key={af.name}
                          onClick={handleSelectAirframe}
                          className="group p-2.5 rounded-xl hover:bg-stone-900/90 cursor-pointer transition-all flex items-center justify-between gap-3 border border-transparent hover:border-amber-500/30"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0 text-stone-300">
                              <Airplane className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <h4 className="text-sm font-semibold text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                {af.name} ({af.abbreviation})
                              </h4>
                              <p className="text-xs text-stone-400 truncate mt-0.5 font-mono">
                                DCS Entity: {af.dcsEntity}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-stone-500 group-hover:text-amber-400 shrink-0">
                            <span className="hidden sm:inline text-xs font-medium">View Fleet</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Dropdown Footer */}
            <div className="p-2.5 bg-stone-900/95 border-t border-stone-800 text-xs text-stone-500 flex items-center justify-between">
              <span>Click any result to open its workbench or details</span>
              <span className="hidden sm:inline text-stone-600">Press ESC to dismiss</span>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Right Action Controls */}
      <div
        data-tour="topbar-actions"
        className="flex items-center gap-1.5 sm:gap-3 shrink-0"
      >
        {/* App Update Available Alert Button */}
        {isDesktop && appUpdate?.available && (
          <button
            onClick={() => setIsUpdateModalOpen(true)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-md ${
              appUpdate.required
                ? 'bg-red-500 hover:bg-red-400 text-white shadow-red-500/25'
                : 'bg-amber-500 hover:bg-amber-400 text-stone-950 shadow-amber-500/20'
            }`}
          >
            <Sparkle className={`w-3.5 h-3.5 ${appUpdate.required ? 'text-white' : 'text-stone-950'}`} />
            <span>
              {appUpdate.required
                ? `REQUIRED UPDATE v${appUpdate.version || appUpdate.minRequiredVersion || ''}`
                : `APP v${appUpdate.version} READY`}
            </span>
          </button>
        )}

        {/* Outdated Assets Alert Button */}
        {isDesktop && outdatedAssets.length > 0 && (
          <button
            onClick={() => {
              setActiveTab('library');
              updateAllOutdated();
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 text-xs font-semibold transition-all"
          >
            <ArrowCircleUp className="w-4 h-4 text-amber-400 animate-bounce" />
            <span>{outdatedAssets.length} UPDATE(S) AVAILABLE</span>
          </button>
        )}

        {/* Flight Plans & ATC Navigation Button */}
        {/* <button
          onClick={() => setActiveTab('atc')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
            activeTab === 'atc'
              ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 shadow-sm shadow-amber-500/10'
              : 'bg-stone-900/90 hover:bg-stone-800 border-stone-800 text-stone-300 hover:text-amber-400'
          }`}
          title="Air Traffic Control & Flight Plans"
        >
          <Compass className="w-4 h-4 text-amber-400" />
          <span className="hidden sm:inline">ATC DISPATCH</span>
          {memberFlightPlans && memberFlightPlans.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-stone-950 font-bold text-[11px]">
              {memberFlightPlans.length}
            </span>
          )}
        </button> */}

        {(releaseChannel === 'beta' || /-/.test(currentAppVersion)) && (
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            title={
              releaseChannel === 'beta'
                ? 'You are on the BETA release channel. Open Settings to switch back to Live.'
                : 'You are currently running a BETA build. Install the Live update in Settings to return to Live.'
            }
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-500/50 text-fuchsia-300 font-mono text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 animate-pulse" />
            <span>Beta</span>
            <span className="text-fuchsia-400/70">v{currentAppVersion}</span>
          </button>
        )}

        {/* Active User Impersonation Indicator (Dev & Prod Super Admin) */}
        <ImpersonationBanner />

        {/* Dev-Only Permission Switcher */}
        {import.meta.env.DEV && <DevPermissionsDropdown />}

        {/* Desktop-Only SRS Radio Scanner Trigger */}
        {isDesktop && (
          <button
            type="button"
            onClick={toggleSrsDrawer}
            className={`relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
              isSrsDrawerOpen
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : isSrsMonitoring
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300'
                : 'bg-stone-900/90 hover:bg-stone-800 border-stone-800 text-stone-300 hover:text-amber-400'
            }`}
            title="SRS Radio Scanner (Listen-Only)"
            aria-label="Open SRS Radio Scanner"
          >
            <Radio
              className="w-4 h-4"
              weight={isSrsMonitoring ? 'fill' : 'regular'}
            />
            {isSrsMonitoring && (
              <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-wider font-mono">
                {srsActiveRxCount > 0 ? `RX ${srsActiveRxCount}` : 'ON'}
              </span>
            )}
            {isSrsMonitoring && srsActiveRxCount > 0 && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
            )}
          </button>
        )}

        {/* Member Readiness Shortcut Button */}
        <button
          onClick={() => setActiveTab('checklist')}
          className={`relative p-2 rounded-xl border transition-all ${
            activeTab === 'checklist'
              ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
              : checklistSummary.pendingCount > 0
              ? 'bg-stone-900/90 hover:bg-stone-800 border-amber-500/40 text-amber-300 hover:text-amber-200'
              : 'bg-stone-900/90 hover:bg-stone-800 border-stone-800 text-stone-300 hover:text-amber-400'
          }`}
          title={
            checklistSummary.pendingCount > 0
              ? `Member Readiness (${checklistSummary.pendingCount} action item${
                  checklistSummary.pendingCount === 1 ? '' : 's'
                } pending)`
              : 'Member Readiness (All 4 checks complete)'
          }
          aria-label="Open Member Readiness"
        >
          <ListChecks className="w-4 h-4" />
          {checklistSummary.pendingCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] px-1 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold tabular-nums text-stone-950 shadow-sm">
              {checklistSummary.pendingCount}
            </span>
          ) : (
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-stone-950 shadow-sm">
              <Check weight="bold" className="w-2.5 h-2.5" />
            </span>
          )}
        </button>

        {/* Event Calendar Shortcut Button */}
        <button
          onClick={() => setActiveTab('calendar')}
          className={`relative p-2 rounded-xl border transition-all ${
            activeTab === 'calendar'
              ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
              : 'bg-stone-900/90 hover:bg-stone-800 border-stone-800 text-stone-300 hover:text-amber-400'
          }`}
          title={
            upcomingCalendarEvents.length > 0
              ? `Event Calendar (${upcomingCalendarEvents.length} upcoming sortie${
                  upcomingCalendarEvents.length === 1 ? '' : 's'
                })`
              : 'Event Calendar'
          }
          aria-label="Open Event Calendar"
        >
          <CalendarBlank className="w-4 h-4" />
          {upcomingCalendarEvents.length > 0 && (
            <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] px-1 items-center justify-center rounded-full bg-sky-500 text-[10px] font-bold tabular-nums text-stone-950 shadow-sm">
              {upcomingCalendarEvents.length > 99 ? '99+' : upcomingCalendarEvents.length}
            </span>
          )}
        </button>

        {/* Report a Bug Shortcut Button */}
        <button
          type="button"
          onClick={() => setIsBugReportModalOpen(true)}
          className="relative p-2 rounded-xl border bg-stone-900/90 hover:bg-stone-800 border-stone-800 text-stone-300 hover:text-amber-400 transition-all cursor-pointer"
          title="Report a Bug"
          aria-label="Report a Bug"
        >
          <Bug className="w-4 h-4" />
        </button>

        {/* Tactical In-App & OS Notification Center */}
        <NotificationCenterDropdown />
      </div>
    </header>
  );
};
