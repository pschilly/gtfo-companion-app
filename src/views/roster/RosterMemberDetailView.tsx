import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneLanding,
  AirplaneTakeoff,
  AirplaneTilt,
  Anchor,
  ArrowLeft,
  ArrowRight,
  ArrowsClockwise,
  Briefcase,
  Calendar,
  CalendarCheck,
  CaretDown,
  CaretUp,
  Certificate,
  CheckCircle,
  CircleNotch,
  Crosshair,
  Crown,
  GraduationCap,
  IdentificationBadge,
  ListBullets,
  MagnifyingGlass,
  Medal,
  NotePencil,
  Plus,
  Scroll,
  Shield,
  ShieldCheck,
  ShieldStar,
  Sparkle,
  SquaresFour,
  Star,
  Trash,
  TrendDown,
  TrendUp,
  User,
  UserCheck,
  UserPlus,
  Users,
  UsersFour,
  X,
  XCircle,
} from '@phosphor-icons/react';
import { AvatarImage } from '../../components/AvatarImage';
import { PageHeader } from '../../components/PageHeader';
import { PaginationBar } from '../../components/PaginationBar';
import { PersonalFlightRecordSection } from '../../components/PersonalFlightRecordSection';
import { PlayerSortiesSection } from '../../components/PlayerSortiesSection';
import { QuickIssueQualificationModal } from '../../components/QuickIssueQualificationModal';
import { GradingBoardTab } from '../statistics/GradingBoardTab';
import { RIBBON_RACK_FELT_STYLE, RibbonRack } from '../../components/RibbonRack';
import { ShareLinkButton } from '../../components/ShareLinkButton';
import { AugmenteeBadge } from '../../components/SortieAarWorkbench';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import { computeGradeTierPercentage } from '../../data/portalData';
import { fetchQualificationsFull } from '../../services/qualificationService';
import {
  fetchRosterMemberDetail,
  removeMemberAirframe,
  updateMemberAirframe,
} from '../../services/taskforceService';
import {
  MemberCertificate,
  QualificationCourse,
  QualifiedAirframe,
  RosterMemberDetail,
  RosterMemberPermissions,
  ServiceRecordEntry,
  TaskForceMember,
} from '../../types';
import { formatShortDate, stripHtml } from '../../utils/formatters';
import { resolveAirframeImageUrl } from '../../utils/airframeImages';
import {
  partitionMemberCertificates,
  resolveAirframeQualificationOptions,
} from '../../utils/qualifications';
import {
  MemberManagementControls,
  MemberManagementModalType,
} from './MemberManagementControls';
import { BravoZuluNominationModal } from './BravoZuluNominationModal';
import { BravoZuluSection } from './BravoZuluSection';
import { EvaluationReportsSection } from '../../components/EvaluationReportsSection';
import { MemberNotesPanel } from './MemberNotesPanel';

type MemberDetailSubTab =
  | 'overview'
  | 'airframes'
  | 'certificates'
  | 'awards'
  | 'service_record'
  | 'flight_log'
  | 'evaluations'
  | 'notes';

type ServiceFilterGroup =
  | 'all'
  | 'sorties'
  | 'progression'
  | 'certifications'
  | 'squadron'
  | 'admin';

const DEFAULT_VIEWER_PERMISSIONS: RosterMemberPermissions = {
  can_manage_member: false,
  can_update_status: false,
  can_update_group: false,
  can_change_callsign: false,
  can_manage_xp: false,
  can_assign_squadron: false,
  can_dismiss_squadron: false,
  can_override_squadron_qualification: false,
  can_issue_award: false,
  can_add_service_record: false,
  can_delete_service_record: false,
  can_issue_certificate: false,
  can_remove_certificate: false,
  can_manage_airframes: false,
  is_council: false,
  is_super_admin: false,
};

function getServiceRecordVisuals(entry: ServiceRecordEntry): {
  icon: React.ReactNode;
  badgeClass: string;
  iconBoxClass: string;
  group: ServiceFilterGroup;
} {
  const type = (entry.type || 'note').toLowerCase();
  switch (type) {
    case 'enlistment':
      return {
        icon: <UserCheck weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        iconBoxClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        group: 'squadron',
      };
    case 'squadron':
      return {
        icon: <UsersFour weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        iconBoxClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        group: 'squadron',
      };
    case 'grade':
      return {
        icon: <Shield weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        iconBoxClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        group: 'progression',
      };
    case 'certificate':
      return {
        icon: <Certificate weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        iconBoxClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
        group: 'certifications',
      };
    case 'xp_award':
      return {
        icon: <TrendUp weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        iconBoxClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        group: 'progression',
      };
    case 'xp_penalty':
      return {
        icon: <TrendDown weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        iconBoxClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
        group: 'progression',
      };
    case 'callsign_change':
      return {
        icon: <IdentificationBadge weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        iconBoxClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
        group: 'admin',
      };
    case 'operation-sortie':
      return {
        icon: <AirplaneTakeoff weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        iconBoxClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
        group: 'sorties',
      };
    case 'opfor-sortie':
      return {
        icon: <Crosshair weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        iconBoxClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
        group: 'sorties',
      };
    case 'training-sortie':
      return {
        icon: <GraduationCap weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        iconBoxClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        group: 'sorties',
      };
    case 'augmentee-sortie':
      return {
        icon: <UserPlus weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
        iconBoxClass: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
        group: 'sorties',
      };
    default:
      return {
        icon: <NotePencil weight="duotone" className="w-4 h-4" />,
        badgeClass: 'bg-stone-800 text-stone-300 border-stone-700',
        iconBoxClass: 'bg-stone-800 text-stone-300 border-stone-700',
        group: 'admin',
      };
  }
}

export interface RosterMemberDetailViewProps {
  memberId: number;
  summaryMember?: TaskForceMember | null;
  onBack: () => void;
  onFilterBySquadron: (squadronName: string) => void;
  onFilterByAdminPosition: (position: string) => void;
}

const AIRFRAMES_PER_PAGE = 9;
const CERTS_PER_PAGE = 9;
const AWARD_ISSUANCES_PER_PAGE = 4;
const SERVICE_RECORDS_PER_PAGE = 10;

export const RosterMemberDetailView: React.FC<RosterMemberDetailViewProps> = ({
  memberId,
  summaryMember,
  onBack,
  onFilterBySquadron,
  onFilterByAdminPosition,
}) => {
  const {
    settings,
    userSession,
    manifest,
    setActiveTab,
    devPermissionOverrides,
    refreshTaskforceData,
    syncMemberPortal,
    permissions,
    refreshPendingKudosCount,
  } = useApp();

  const [externalMgmtModal, setExternalMgmtModal] = useState<MemberManagementModalType>(null);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<ServiceRecordEntry | null>(null);
  const [pendingRemoveCertificate, setPendingRemoveCertificate] = useState<MemberCertificate | null>(
    null
  );
  const [kudosModalOpen, setKudosModalOpen] = useState(false);
  const [kudosBanner, setKudosBanner] = useState<string | null>(null);

  const [detail, setDetail] = useState<RosterMemberDetail | null>(null);
  const [viewerPermissions, setViewerPermissions] =
    useState<RosterMemberPermissions>(DEFAULT_VIEWER_PERMISSIONS);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<MemberDetailSubTab>('overview');
  const [flightLogSection, setFlightLogSection] = useState<
    'overview' | 'sorties' | 'lso_board' | 'rso_board'
  >('overview');
  const [certSearch, setCertSearch] = useState('');
  const [recordFilter, setRecordFilter] = useState<ServiceFilterGroup>('all');
  const [recordSearch, setRecordSearch] = useState('');
  const [airframesPage, setAirframesPage] = useState(1);
  const [certsPage, setCertsPage] = useState(1);
  const [awardsPage, setAwardsPage] = useState(1);
  const [recordsPage, setRecordsPage] = useState(1);
  const [airframeActionBusyId, setAirframeActionBusyId] = useState<number | null>(null);
  const [confirmRemoveAirframeId, setConfirmRemoveAirframeId] = useState<number | null>(null);
  const [airframeActionError, setAirframeActionError] = useState<string | null>(null);
  const [qualificationCourses, setQualificationCourses] = useState<QualificationCourse[] | null>(null);
  const [qualificationCoursesFailed, setQualificationCoursesFailed] = useState(false);
  const [issueCourse, setIssueCourse] = useState<QualificationCourse | null>(null);

  const loadMemberDetail = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetchRosterMemberDetail(
          settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl,
          memberId,
          {
            viewerDiscordId: userSession?.id,
            fallbackSummary: summaryMember,
            token: userSession?.accessToken,
          }
        );
        setDetail(res.member);
        setViewerPermissions(res.viewer_permissions);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load member dossier.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      memberId,
      settings.memberPortalApiUrl,
      summaryMember,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  useEffect(() => {
    setDetail(null);
    setActiveSubTab('overview');
    setFlightLogSection('overview');
    setCertSearch('');
    setRecordFilter('all');
    setRecordSearch('');
    loadMemberDetail(false);
  }, [memberId, loadMemberDetail]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      onBack();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack]);

  const effectivePermissions = useMemo<RosterMemberPermissions>(() => {
    if (!import.meta.env.DEV || !devPermissionOverrides.enabled) {
      return viewerPermissions;
    }
    if (devPermissionOverrides.forceRecordsReadOnly) {
      return { ...DEFAULT_VIEWER_PERMISSIONS };
    }
    const mp = devPermissionOverrides.mapPermissions || {};
    let resolved: RosterMemberPermissions = { ...viewerPermissions };
    if (mp.isCouncil === true || mp.isSuperAdmin === true) {
      resolved = {
        can_manage_member: true,
        can_update_status: true,
        can_update_group: true,
        can_change_callsign: true,
        can_manage_xp: true,
        can_assign_squadron: true,
        can_dismiss_squadron: true,
        can_override_squadron_qualification: true,
        can_issue_award: true,
        can_add_service_record: true,
        can_delete_service_record: Boolean(mp.isSuperAdmin),
        can_issue_certificate: true,
        can_remove_certificate: Boolean(mp.isCouncil || mp.isSuperAdmin),
        can_manage_airframes: true,
        is_council: Boolean(mp.isCouncil || mp.isSuperAdmin),
        is_super_admin: Boolean(mp.isSuperAdmin),
      };
    } else if (mp.isCouncil === false && mp.isSuperAdmin === false) {
      // Mirror the API: leadership and Specialists issue qualifications, only Council edits airframes.
      const previewed = devPermissionOverrides.impersonatedPermissions;
      const canIssueCertificate = previewed
        ? Boolean(
            previewed.is_squadron_leader || previewed.is_squadron_leadership || previewed.is_specialist
          )
        : Boolean(devPermissionOverrides.isSquadronLeader) ||
          devPermissionOverrides.presetId === 'specialist';
      resolved = {
        ...DEFAULT_VIEWER_PERMISSIONS,
        can_issue_certificate: canIssueCertificate,
      };
    }

    const rp = devPermissionOverrides.rosterPermissions || {};
    if (typeof rp.canManageMember === 'boolean') {
      resolved.can_manage_member = rp.canManageMember;
    }
    if (typeof rp.canUpdateUser === 'boolean') {
      resolved.can_update_status = rp.canUpdateUser;
      resolved.can_update_group = rp.canUpdateUser;
      resolved.can_change_callsign = rp.canUpdateUser;
      resolved.can_manage_xp = rp.canUpdateUser;
    }
    if (typeof rp.canAssignSquadron === 'boolean') {
      resolved.can_assign_squadron = rp.canAssignSquadron;
    }
    if (typeof rp.canDismissSquadron === 'boolean') {
      resolved.can_dismiss_squadron = rp.canDismissSquadron;
    }
    if (typeof rp.canOverrideSquadronQualification === 'boolean') {
      resolved.can_override_squadron_qualification = rp.canOverrideSquadronQualification;
    }
    return resolved;
  }, [devPermissionOverrides, viewerPermissions]);

  const displayMember = detail || summaryMember || null;

  const isOwnDossier = Boolean(
    displayMember?.discordId &&
      userSession?.id &&
      String(displayMember.discordId) === String(userSession.id)
  );

  const canIssueQualification = Boolean(effectivePermissions.can_issue_certificate) && !isOwnDossier;
  const canEditAirframes = Boolean(effectivePermissions.can_manage_airframes);
  const needsQualificationCourses = canIssueQualification || canEditAirframes;

  const loadQualificationCourses = useCallback(async () => {
    setQualificationCoursesFailed(false);
    try {
      const res = await fetchQualificationsFull(
        settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl,
        userSession?.accessToken
      );
      setQualificationCourses(res.qualifications || []);
    } catch {
      setQualificationCoursesFailed(true);
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken]);

  useEffect(() => {
    if (needsQualificationCourses) {
      void loadQualificationCourses();
    }
  }, [needsQualificationCourses, loadQualificationCourses]);

  const issueTargetId = detail?.id ?? null;
  const issueTargetCallsign = detail?.callsign ?? '';
  const issueTarget = useMemo(
    () => (issueTargetId === null ? null : { id: issueTargetId, callsign: issueTargetCallsign }),
    [issueTargetId, issueTargetCallsign]
  );

  const renderQualifyActions = (
    af: QualifiedAirframe,
    isBusy: boolean,
    onMarkQualified: (patch: { status: 'qualified'; is_pilot?: boolean }) => void,
    onIssueStart?: () => void
  ) => {
    const buttonClass =
      'px-2 py-0.5 rounded border font-semibold text-[11px] cursor-pointer transition-colors disabled:opacity-40';

    if (!qualificationCourses) {
      return qualificationCoursesFailed ? (
        <button
          type="button"
          onClick={() => void loadQualificationCourses()}
          className={`${buttonClass} bg-stone-900 border-stone-800 text-stone-300`}
        >
          Retry loading qualifications
        </button>
      ) : (
        <span className="text-[11px] text-stone-500">Loading qualifications...</span>
      );
    }

    const { issuable, canMarkQualified } = resolveAirframeQualificationOptions(
      af.id,
      qualificationCourses,
      detail?.certificates
    );

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {canIssueQualification &&
          issuable.map((course) => (
            <button
              key={course.id}
              type="button"
              disabled={isBusy}
              onClick={() => {
                onIssueStart?.();
                setIssueCourse(course);
              }}
              className={`${buttonClass} bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-300 text-left`}
            >
              Issue {course.name}
            </button>
          ))}
        {isOwnDossier && issuable.length > 0 && (
          <span className="text-[11px] text-stone-500">
            Someone else must issue your qualification.
          </span>
        )}
        {!canEditAirframes && issuable.length === 0 && (
          <span className="text-[11px] text-stone-500">
            Only Council can mark this airframe qualified.
          </span>
        )}
        {canEditAirframes && canMarkQualified && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              onMarkQualified(
                af.isPilot || af.isCrew
                  ? { status: 'qualified' }
                  : { status: 'qualified', is_pilot: true }
              )
            }
            className={`${buttonClass} bg-amber-500/15 border-amber-500/40 text-amber-300`}
          >
            Mark Qualified
          </button>
        )}
      </div>
    );
  };

  const gradeProgression = detail?.gradeProgression || null;

  const xpProgressPercent = useMemo(() => {
    if (!gradeProgression) return 0;
    if (
      gradeProgression.isMaxGrade ||
      gradeProgression.nextGradeXp === null ||
      gradeProgression.nextGradeXp === undefined
    ) {
      return 100;
    }
    if (
      typeof gradeProgression.tierPercentage === 'number' &&
      Number.isFinite(gradeProgression.tierPercentage)
    ) {
      return Math.min(100, Math.max(0, gradeProgression.tierPercentage));
    }
    return computeGradeTierPercentage(
      gradeProgression.currentXp,
      gradeProgression.currentGradeXp,
      gradeProgression.nextGradeXp
    );
  }, [gradeProgression]);

  const airframes = detail?.qualifiedAirframes || [];
  const qualifiedAirframes = airframes.filter(
    (af) => (af.status || 'qualified').toLowerCase() !== 'in_training'
  );
  const trainingAirframes = airframes.filter(
    (af) => (af.status || 'qualified').toLowerCase() === 'in_training'
  );
  const primaryAirframe =
    qualifiedAirframes.find((a) => a.isPrimary) ||
    airframes.find((a) => a.isPrimary) ||
    qualifiedAirframes[0] ||
    null;
  const assignedDisplayAirframe =
    primaryAirframe?.name || displayMember?.primaryAirframe || '';

  const certificates = detail?.certificates || [];
  const { issued: issuedCertificates, inTraining: inTrainingCertificates } = useMemo(
    () => partitionMemberCertificates(certificates),
    [certificates]
  );
  const awards = detail?.awards || [];
  const serviceRecords = detail?.serviceRecords || [];
  const serviceStats = detail?.serviceRecordStats;

  const filteredIssuedCertificates = useMemo(() => {
    if (!certSearch.trim()) return issuedCertificates;
    const q = certSearch.toLowerCase();
    return issuedCertificates.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.airframe && c.airframe.toLowerCase().includes(q)) ||
        (c.description && c.description.toLowerCase().includes(q))
    );
  }, [issuedCertificates, certSearch]);

  const filteredInTrainingCertificates = useMemo(() => {
    if (!certSearch.trim()) return inTrainingCertificates;
    const q = certSearch.toLowerCase();
    return inTrainingCertificates.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.airframe && c.airframe.toLowerCase().includes(q)) ||
        (c.description && c.description.toLowerCase().includes(q))
    );
  }, [inTrainingCertificates, certSearch]);

  const filteredServiceRecords = useMemo(() => {
    return serviceRecords.filter((entry) => {
      if (recordFilter !== 'all') {
        const { group } = getServiceRecordVisuals(entry);
        if (group !== recordFilter) return false;
      }
      if (!recordSearch.trim()) return true;
      const q = recordSearch.toLowerCase();
      return (
        entry.typeLabel.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q)
      );
    });
  }, [serviceRecords, recordFilter, recordSearch]);

  const sortedAwardIssuances = useMemo(() => {
    const entries: Array<{
      key: string;
      award: (typeof awards)[number];
      issuedAt: string;
      issuedBy?: string | null;
      citation?: string | null;
    }> = [];

    awards.forEach((aw) => {
      if (aw.issuances && aw.issuances.length > 0) {
        aw.issuances.forEach((iss, idx) => {
          entries.push({
            key: `${aw.id}-${iss.id ?? idx}`,
            award: aw,
            issuedAt: iss.issuedAt || aw.issuedAt || '',
            issuedBy: iss.issuedBy || aw.issuedBy || null,
            citation: iss.citation || null,
          });
        });
      } else {
        entries.push({
          key: `${aw.id}-single`,
          award: aw,
          issuedAt: aw.issuedAt || '',
          issuedBy: aw.issuedBy || null,
          citation: aw.citation || null,
        });
      }
    });

    return entries.sort((a, b) => {
      const ta = a.issuedAt ? Date.parse(a.issuedAt) : 0;
      const tb = b.issuedAt ? Date.parse(b.issuedAt) : 0;
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });
  }, [awards]);

  useEffect(() => {
    setAirframesPage(1);
    setCertsPage(1);
    setAwardsPage(1);
    setRecordsPage(1);
  }, [memberId]);

  useEffect(() => {
    setCertsPage(1);
  }, [certSearch, filteredIssuedCertificates.length]);

  useEffect(() => {
    setRecordsPage(1);
  }, [recordFilter, recordSearch, filteredServiceRecords.length]);

  const paginatedAirframes = useMemo(() => {
    const start = (airframesPage - 1) * AIRFRAMES_PER_PAGE;
    return qualifiedAirframes.slice(start, start + AIRFRAMES_PER_PAGE);
  }, [qualifiedAirframes, airframesPage]);

  const paginatedCertificates = useMemo(() => {
    const start = (certsPage - 1) * CERTS_PER_PAGE;
    return filteredIssuedCertificates.slice(start, start + CERTS_PER_PAGE);
  }, [filteredIssuedCertificates, certsPage]);

  const paginatedAwardIssuances = useMemo(() => {
    const start = (awardsPage - 1) * AWARD_ISSUANCES_PER_PAGE;
    return sortedAwardIssuances.slice(start, start + AWARD_ISSUANCES_PER_PAGE);
  }, [sortedAwardIssuances, awardsPage]);

  const paginatedServiceRecords = useMemo(() => {
    const start = (recordsPage - 1) * SERVICE_RECORDS_PER_PAGE;
    return filteredServiceRecords.slice(start, start + SERVICE_RECORDS_PER_PAGE);
  }, [filteredServiceRecords, recordsPage]);

  if (!displayMember) {
    return (
      <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
        <PageHeader
          ariaLabel="Roster Member breadcrumb"
          breadcrumbs={[
            { label: 'S1 - Personnel', icon: <UsersFour className="w-3.5 h-3.5" /> },
            { label: 'Taskforce Roster', onClick: onBack },
            { label: 'Member Dossier' },
          ]}
          title={isLoading ? 'Loading Member Dossier...' : 'Member Not Found'}
          actions={
            <button
              type="button"
              onClick={onBack}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
              <span>Back to Roster</span>
            </button>
          }
        />
        {errorMessage && (
          <div className="rounded-xl border border-red-800/70 bg-red-950/30 p-4 text-xs text-red-300">
            {errorMessage}
          </div>
        )}
      </div>
    );
  }

  const isCouncil = Boolean(displayMember.isCouncil || displayMember.isCouncilMember);
  const isLeadership = Boolean(displayMember.isLeadership || displayMember.isSquadronLeader);
  const isSpecialist = Boolean(displayMember.isSpecialist);
  const memberNotesPerms = permissions.crud.member_notes;
  const isCouncilOrSuperAdmin = Boolean(memberNotesPerms?.can_view_admin_notes);
  const canViewStaffNotes =
    (isCouncilOrSuperAdmin || !isOwnDossier) &&
    Boolean(
      memberNotesPerms?.can_view_admin_notes ||
        memberNotesPerms?.can_view_leadership_notes ||
        memberNotesPerms?.can_view_instructor_notes
    );
  const canNominateKudos =
    (isCouncilOrSuperAdmin || !isOwnDossier) && Boolean(memberNotesPerms?.can_nominate_kudos ?? true);
  const canDirectKudos = Boolean(memberNotesPerms?.can_create_direct_kudos);
  const bravoZuluItems = detail?.bravoZulu || [];
  const evaluationReports = detail?.evaluationReports || [];
  const statusLabel = detail?.statusLabel || displayMember.status || 'Active';
  const statusColor = detail?.statusColor || 'success';

  const statusBadgeClass =
    statusColor === 'success'
      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
      : statusColor === 'warning'
        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
        : statusColor === 'danger'
          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          : 'bg-stone-800 border-stone-700 text-stone-300';

  const subTabs: Array<{
    id: MemberDetailSubTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <SquaresFour className="w-4 h-4" />,
    },
    {
      id: 'airframes',
      label: 'Airframes',
      icon: <AirplaneTilt className="w-4 h-4" />,
      count: airframes.length,
    },
    {
      id: 'certificates',
      label: 'Certifications',
      icon: <Certificate className="w-4 h-4" />,
      count: detail ? issuedCertificates.length : displayMember.certificatesCount || 0,
    },
    {
      id: 'awards',
      label: 'Awards & Ribbons',
      icon: <Medal className="w-4 h-4" />,
      count: awards.length || displayMember.ribbons?.length || 0,
    },
    {
      id: 'service_record',
      label: 'Service Record',
      icon: <Scroll className="w-4 h-4" />,
      count: serviceRecords.length,
    },
    {
      id: 'flight_log',
      label: 'Flight Log',
      icon: <AirplaneInFlight className="w-4 h-4" />,
    },
    ...(isOwnDossier
      ? [
          {
            id: 'evaluations' as MemberDetailSubTab,
            label: 'Evaluations',
            icon: <GraduationCap className="w-4 h-4" />,
            count: evaluationReports.length,
          },
        ]
      : []),
    ...(canViewStaffNotes
      ? [
          {
            id: 'notes' as MemberDetailSubTab,
            label: 'Staff Notes',
            icon: <NotePencil className="w-4 h-4" />,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Member Dossier breadcrumb"
        breadcrumbs={[
          { label: 'S1 - Personnel', icon: <UsersFour className="w-3.5 h-3.5" /> },
          { label: 'Taskforce Roster', onClick: onBack },
          {
            label: displayMember.callsign,
            icon: <User className="w-3.5 h-3.5" />,
            badge: displayMember.grade,
          },
        ]}
        badges={
          <>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${statusBadgeClass}`}
            >
              {statusLabel}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border flex items-center gap-1 ${
                displayMember.isCore
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                  : 'bg-stone-800 border-stone-700 text-stone-300'
              }`}
            >
              {displayMember.isCore && <Star className="w-3 h-3 text-amber-400" weight="fill" />}
              <span>{displayMember.tier} Member</span>
            </span>
            {isCouncil && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1">
                <Crown className="w-3 h-3 text-amber-400" weight="fill" />
                <span>Council Member</span>
              </span>
            )}
            {isLeadership && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1">
                <ShieldStar className="w-3 h-3 text-emerald-400" weight="fill" />
                <span>Squadron Leadership</span>
              </span>
            )}
            {isSpecialist && (
              <span className="px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/40 text-orange-300 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1">
                <Sparkle className="w-3 h-3 text-orange-400" />
                <span>Specialist</span>
              </span>
            )}
          </>
        }
        title={displayMember.callsign}
        subtitle={`${displayMember.gradeName} • ${displayMember.squadron || '42nd Holding Squadron'} • ${displayMember.position || 'Aviator'}`}
        actions={
          <>
            <button
              type="button"
              onClick={onBack}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
              <span>Back to Roster</span>
            </button>

            <button
              type="button"
              onClick={() => loadMemberDetail(true)}
              disabled={isRefreshing}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>

            <ShareLinkButton target={{ type: 'roster', memberId }} size="md" />

            {canNominateKudos && (
              <button
                type="button"
                onClick={() => setKudosModalOpen(true)}
                className="h-10 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-display font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkle weight="fill" className="w-3.5 h-3.5 text-amber-400" />
                <span>{canDirectKudos ? 'Give Bravo Zulu' : 'Nominate Bravo Zulu'}</span>
              </button>
            )}

            {isOwnDossier && (
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
              >
                <SquaresFour className="w-3.5 h-3.5" />
                <span>My Dossier</span>
              </button>
            )}
          </>
        }
      />

      {errorMessage && (
        <div className="rounded-xl border border-red-800/70 bg-red-950/30 p-4 text-xs text-red-300">
          {errorMessage}
        </div>
      )}

      {kudosBanner && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{kudosBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setKudosBanner(null)}
            className="text-emerald-300/80 hover:text-emerald-200 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Member Record Management Controls (strictly permission-gated) */}
      {detail && (
        <MemberManagementControls
          member={detail}
          permissions={effectivePermissions}
          externalModal={externalMgmtModal}
          renderQualifyActions={renderQualifyActions}
          pendingDeleteEntry={pendingDeleteEntry}
          pendingRemoveCertificate={pendingRemoveCertificate}
          onCloseExternalModal={() => {
            setExternalMgmtModal(null);
            setPendingDeleteEntry(null);
            setPendingRemoveCertificate(null);
          }}
          onActionSuccess={async (_msg, refreshRoster) => {
            await loadMemberDetail(true);
            if (refreshRoster) {
              await refreshTaskforceData();
            }
            if (isOwnDossier) {
              await syncMemberPortal();
            }
          }}
          onMemberDeleted={async () => {
            await refreshTaskforceData();
            onBack();
          }}
        />
      )}

      {/* Persistent 3-Column Hero Card */}
      <div className="relative rounded-2xl overflow-hidden border border-stone-800 bg-stone-900/90 shadow-2xl">
        <div className="absolute -top-28 -left-24 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 -right-24 w-96 h-96 rounded-full bg-red-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Column 1: Pilot Identity & Appointments */}
          <div className="lg:col-span-4 flex flex-col justify-between p-5 rounded-xl bg-stone-950/75 border border-stone-800/90 space-y-4">
            <div className="flex items-center gap-4">
              <AvatarImage
                src={displayMember.avatar}
                alt={displayMember.callsign}
                className="w-16 h-16 rounded-xl object-cover border-2 border-amber-500/50 shadow-lg shrink-0"
                fallback={
                  displayMember.insigniaUrl ? (
                    <div className="w-16 h-16 rounded-xl bg-stone-900 border-2 border-amber-500/40 p-2 flex items-center justify-center shrink-0">
                      <img
                        src={displayMember.insigniaUrl}
                        alt={displayMember.gradeName}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-stone-900 border-2 border-amber-500/50 flex items-center justify-center font-display font-bold text-xl text-amber-400 shrink-0">
                      {displayMember.callsign.slice(0, 2).toUpperCase()}
                    </div>
                  )
                }
              />

              <div className="min-w-0 flex-1 space-y-0.5">
                <h2 className="font-display text-2xl font-bold bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent truncate">
                  {displayMember.callsign}
                </h2>
                <div className="text-xs font-semibold text-amber-400 truncate">
                  {displayMember.primaryAdminPosition || displayMember.position || 'Aviator'}
                </div>
                <div className="text-xs text-stone-400 truncate">{displayMember.gradeName}</div>
              </div>
            </div>

            {displayMember.adminPositions && displayMember.adminPositions.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-stone-800/70">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-stone-400 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-amber-400" />
                  <span>Appointments</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {displayMember.adminPositions.map((pos, idx) => {
                    const lower = pos.toLowerCase();
                    const isDir = lower.includes('director');
                    const isSpec = lower.includes('specialist');
                    const isLead = lower.includes('leadership') || lower.includes('command');

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onFilterByAdminPosition(pos)}
                        title={`Filter roster by "${pos}"`}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border flex items-center gap-1 transition-all cursor-pointer hover:brightness-125 ${
                          isDir
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : isSpec
                              ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                              : isLead
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-stone-900 border-stone-800 text-stone-300'
                        }`}
                      >
                        {isDir && <Crown className="w-3 h-3 text-amber-400 shrink-0" weight="fill" />}
                        {isSpec && <Sparkle className="w-3 h-3 text-orange-400 shrink-0" />}
                        {isLead && <ShieldStar className="w-3 h-3 text-emerald-400 shrink-0" />}
                        <span>{pos}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {viewerPermissions.is_super_admin && detail?.roles && detail.roles.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-stone-800/70">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-stone-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-red-400" />
                  <span>Assigned Roles</span>
                  <span className="text-[10px] font-normal text-stone-500">(Super Admin view)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {detail.roles.map((role) => (
                    <span
                      key={role}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                        role === 'super_admin'
                          ? 'bg-red-500/15 border-red-500/40 text-red-300'
                          : 'bg-stone-900 border-stone-700 text-stone-300'
                      }`}
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2.5 border-t border-stone-800/80 flex items-center justify-between text-xs gap-2 flex-wrap">
              <span className="text-stone-400">
                Time Served:{' '}
                <strong className="text-stone-200 tabular-nums">
                  {detail?.timeServedLabel ||
                    (displayMember.enlistedAt ? formatShortDate(displayMember.enlistedAt) : 'N/A')}
                </strong>
              </span>
              <span className="text-stone-400 flex items-center gap-1.5">
                {detail?.hasDcsUcid ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                    <span className="text-stone-300">DCS Server Bot Linked</span>
                  </>
                ) : displayMember.enlistedAt ? (
                  <span>Enlisted {formatShortDate(displayMember.enlistedAt)}</span>
                ) : (
                  <span>Active Personnel</span>
                )}
              </span>
            </div>
          </div>

          {/* Column 2: Service Grade & Seniority */}
          <div className="lg:col-span-4 flex flex-col justify-between p-5 rounded-xl bg-stone-950/75 border border-stone-800/90 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Medal className="w-4 h-4" />
                <span>Service Grade &amp; Seniority</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] font-mono text-amber-300 font-bold shrink-0">
                {displayMember.grade}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl bg-stone-900 border border-stone-800 p-2 flex items-center justify-center shrink-0 shadow-inner">
                {displayMember.insigniaUrl ? (
                  <img
                    src={displayMember.insigniaUrl}
                    alt={displayMember.gradeName}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Medal className="w-8 h-8 text-stone-500" />
                )}
              </div>
              <div className="space-y-1 min-w-0">
                <div className="font-display text-xl font-bold text-stone-100 truncate">
                  {displayMember.gradeName}
                </div>
                <div className="text-xs font-mono text-amber-400 tabular-nums">
                  {(displayMember.xp || 0).toLocaleString()} XP Earned
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-stone-800/80">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-stone-400">
                  Current: <strong className="text-stone-200 font-mono">{displayMember.grade}</strong>
                </span>
                <span className="text-stone-400">
                  {gradeProgression ? (
                    gradeProgression.isMaxGrade || !gradeProgression.nextGrade ? (
                      <strong className="text-amber-400">Maximum Grade Achieved</strong>
                    ) : (
                      <>
                        Next:{' '}
                        <strong className="text-amber-400 font-mono">
                          {gradeProgression.nextGrade} (
                          {(gradeProgression.nextGradeXp ?? 0).toLocaleString()} XP)
                        </strong>{' '}
                        <span className="text-stone-300">
                          &bull; {Math.round(xpProgressPercent)}%
                        </span>
                      </>
                    )
                  ) : isLoading ? (
                    <span className="text-stone-500">Syncing progression...</span>
                  ) : (
                    <span className="text-stone-500">Progression unavailable</span>
                  )}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-stone-900 overflow-hidden border border-stone-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-amber-300 rounded-full transition-all duration-300"
                  style={{ width: `${xpProgressPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* Column 3: Squadron Assignment */}
          <div className="lg:col-span-4 flex flex-col justify-between p-5 rounded-xl bg-stone-950/75 border border-stone-800/90 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                <span>Squadron Assignment</span>
              </span>
              {displayMember.squadronAbbreviation || displayMember.squadron ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-bold uppercase shrink-0">
                  {displayMember.squadronAbbreviation || displayMember.squadron}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-stone-800 text-stone-400 text-[11px] font-semibold uppercase shrink-0">
                  UNASSIGNED
                </span>
              )}
            </div>

            {displayMember.squadron ? (
              <>
                <div className="flex items-center gap-4">
                  <img
                    src={
                      displayMember.squadronEmblemUrl ||
                      'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
                    }
                    alt={displayMember.squadron}
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src !== 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png') {
                        target.src = 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png';
                      }
                    }}
                    className="w-16 h-16 rounded-xl object-contain bg-stone-900 p-1.5 border border-stone-800 shrink-0"
                  />
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="font-display text-lg font-bold text-stone-100 truncate">
                      {displayMember.squadron}
                    </div>
                    {detail?.squadronNickname && (
                      <div className="text-xs text-amber-400 font-semibold truncate">
                        &quot;{detail.squadronNickname}&quot;
                      </div>
                    )}
                    {assignedDisplayAirframe && (
                      <div className="text-xs text-stone-400 truncate">
                        {assignedDisplayAirframe}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-stone-800/80 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-stone-400 truncate">
                      Billet: <strong className="text-stone-200">{displayMember.position || 'Aviator'}</strong>
                    </span>
                    {displayMember.flightIdentifier && (
                      <span className="text-stone-400 shrink-0">
                        Flight ID:{' '}
                        <strong className="text-amber-400 font-mono">
                          {displayMember.flightIdentifier}
                        </strong>
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onFilterBySquadron(displayMember.squadron!)}
                    className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-[11px] font-semibold flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                  >
                    <span>View Squadron Roster</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-3.5 rounded-xl bg-stone-900/60 border border-stone-800/80 text-xs text-stone-400 space-y-1.5">
                  <div className="flex items-center gap-2 text-stone-200 font-display font-semibold">
                    <AirplaneTilt className="w-4 h-4 text-amber-400" />
                    <span>General Community Aviation Wing</span>
                  </div>
                  <p className="leading-relaxed">
                    Flying without a fixed CORE operational squadron billet.
                  </p>
                </div>
                <div className="pt-2.5 border-t border-stone-800/80 flex items-center justify-between text-xs text-stone-400">
                  <span>Status: Community Wing</span>
                  <span className="text-amber-400">Unassigned</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Sub-Section Tab Bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-md">
        {subTabs.map((t) => {
          const active = activeSubTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
              }`}
            >
              <span className={active ? 'text-stone-950' : 'text-amber-400'}>{t.icon}</span>
              <span>{t.label}</span>
              {t.count !== undefined && (
                <span
                  className={`min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full text-[11px] font-bold leading-none tabular-nums ${
                    active
                      ? 'bg-stone-950 text-amber-300'
                      : 'bg-stone-800 text-stone-300 border border-stone-700'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sub-Section Body */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          {/* Personal Flight Record */}
          <PersonalFlightRecordSection
            title={`${displayMember.callsign}'s Flight Record`}
            subtitle="Personal DCSServerBot flight telemetry & operational sortie attendance across GTFO servers"
            personal={detail?.flightStats ?? null}
            dcsAvailable={detail?.dcsAvailable ?? true}
            isLoading={isLoading && !detail}
            emptyUcidMessage="This member has not linked a DCS UCID via the DCS Server Bot yet."
            variant="compact"
            headerAction={
              <button
                type="button"
                onClick={() => setActiveSubTab('flight_log')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-xs font-semibold text-amber-400 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Full Flight Log</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            }
          />

          {/* Official Ribbon Rack Showcase */}
          {((displayMember.ribbons?.length || 0) > 0 || (displayMember.ribbonRackBadges?.length || 0) > 0) && (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-800/80">
                <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
                  <Medal className="w-4 h-4" />
                  <span>Awards & Recognition</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('awards')}
                  className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>All Awards ({awards.length || displayMember.ribbons?.length || 0})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div
                className="p-4 rounded-xl bg-stone-900 border border-stone-800/90 shadow-[inset_0_2px_16px_rgba(0,0,0,0.65)] flex items-center justify-center"
                style={RIBBON_RACK_FELT_STYLE}
              >
                <RibbonRack
                  ribbons={displayMember.ribbons || []}
                  badges={displayMember.ribbonRackBadges}
                  rackUrl={displayMember.ribbonRackUrl}
                  size="lg"
                />
              </div>
            </div>
          )}

          {/* 2-Column Summary Grid: Airframes + Latest Certifications | Recent Service Record */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            <div className="space-y-6">
              {/* Airframes Summary */}
              <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-lg">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-800/80">
                  <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
                    <AirplaneTilt className="w-4 h-4" />
                    <span>Qualified &amp; Training Airframes</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('airframes')}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <span>View All ({airframes.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isLoading && !detail ? (
                  <p className="text-xs text-stone-400 py-4 text-center">Loading airframes...</p>
                ) : airframes.length === 0 ? (
                  <p className="text-xs text-stone-500 py-4 text-center">
                    No qualified or in-training airframes recorded yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {airframes.map((af) => {
                      const isTraining = (af.status || '').toLowerCase() === 'in_training';
                      return (
                        <div
                          key={`${af.id}-${af.status}`}
                          className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-2 ${
                            af.isPrimary
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                              : isTraining
                                ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                                : 'bg-stone-950 border-stone-800 text-stone-200'
                          }`}
                        >
                          <span className="font-semibold">{af.name}</span>
                          {af.isPrimary && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                              Primary
                            </span>
                          )}
                          {isTraining && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                              Training
                            </span>
                          )}
                          {!isTraining && af.isInstructor && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold uppercase">
                              IP
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Latest Certifications */}
              <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-lg">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-800/80">
                  <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
                    <Certificate className="w-4 h-4" />
                    <span>Latest Certifications</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('certificates')}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <span>View All ({issuedCertificates.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isLoading && !detail ? (
                  <p className="text-xs text-stone-400 py-4 text-center">Loading certifications...</p>
                ) : issuedCertificates.length === 0 ? (
                  <p className="text-xs text-stone-500 py-4 text-center">
                    No qualified certifications on file yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {issuedCertificates.slice(0, 4).map((cert) => (
                      <div
                        key={cert.id}
                        className="p-3 rounded-xl bg-stone-950/80 border border-stone-800/90 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] font-bold shrink-0">
                              {cert.code}
                            </span>
                            <span className="font-semibold text-stone-100 truncate">
                              {cert.name}
                            </span>
                          </div>
                          {cert.airframe && (
                            <div className="text-[11px] text-stone-400 truncate">
                              {cert.airframe}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                          {cert.issuedAt ? formatShortDate(cert.issuedAt) : 'Qualified'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {inTrainingCertificates.length > 0 && (
                  <div className="pt-3 border-t border-stone-800/80 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                      In Training / Pinned (Not Yet Qualified)
                    </div>
                    <div className="space-y-2">
                      {inTrainingCertificates.slice(0, 3).map((cert) => (
                        <div
                          key={`training-${cert.id}`}
                          className="p-2.5 rounded-xl bg-sky-950/15 border border-dashed border-sky-500/30 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-300 font-mono text-[11px] font-bold shrink-0">
                              {cert.code}
                            </span>
                            <span className="font-medium text-stone-200 truncate">
                              {cert.name}
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[10px] font-bold uppercase shrink-0">
                            IN TRAINING
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Recent Service Record */}
            <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-lg">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-800/80">
                <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
                  <Scroll className="w-4 h-4" />
                  <span>Recent Service Record</span>
                </div>
                <div className="flex items-center gap-3">
                  {serviceStats && (
                    <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-[11px] font-mono text-emerald-300">
                      Attendance: {serviceStats.rateFormatted}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('service_record')}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <span>View Full Record</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {isLoading && !detail ? (
                <p className="text-xs text-stone-400 py-4 text-center">Loading service record...</p>
              ) : serviceRecords.length === 0 ? (
                <p className="text-xs text-stone-500 py-4 text-center">
                  No service record entries logged yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {serviceRecords.slice(0, 6).map((entry) => {
                    const visuals = getServiceRecordVisuals(entry);
                    return (
                      <div
                        key={entry.id}
                        className="p-3 rounded-xl bg-stone-950/80 border border-stone-800/90 flex items-start gap-3 text-xs"
                      >
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${visuals.iconBoxClass}`}
                        >
                          {visuals.icon}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${visuals.badgeClass}`}
                              >
                                {entry.typeLabel}
                              </span>
                              {entry.isAugmentee && <AugmenteeBadge />}
                            </div>
                            {entry.createdAt && (
                              <span className="text-[11px] text-stone-500 font-mono shrink-0">
                                {formatShortDate(entry.createdAt)}
                              </span>
                            )}
                          </div>
                          <p className="text-stone-300 leading-relaxed">{entry.details}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Public Bravo Zulu & Commendations */}
          <BravoZuluSection
            items={bravoZuluItems}
            memberCallsign={displayMember.callsign}
            isOwnProfile={isOwnDossier}
            canNominate={canNominateKudos}
            canDirectPublish={canDirectKudos}
            isLoading={isLoading && !detail}
            onNominateClick={() => setKudosModalOpen(true)}
          />
        </div>
      )}

      {activeSubTab === 'airframes' && (() => {
        const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        const handleInlineAirframeToggle = async (
          af: QualifiedAirframe,
          patch: Partial<{
            status: 'qualified' | 'in_training';
            is_primary: boolean;
            is_pilot: boolean;
            is_crew: boolean;
            is_instructor: boolean;
          }>
        ) => {
          setAirframeActionBusyId(af.id);
          setAirframeActionError(null);
          try {
            const res = await updateMemberAirframe(
              baseUrl,
              detail?.id ?? memberId,
              af.id,
              patch,
              userSession?.accessToken
            );
            if (!res.success) {
              throw new Error(res.error || 'Failed to update airframe.');
            }
            await loadMemberDetail(true);
            await refreshTaskforceData();
          } catch (err) {
            setAirframeActionError(err instanceof Error ? err.message : 'Failed to update airframe.');
          } finally {
            setAirframeActionBusyId(null);
          }
        };

        const handleInlineAirframeRemove = async (af: QualifiedAirframe) => {
          setAirframeActionBusyId(af.id);
          setAirframeActionError(null);
          try {
            const res = await removeMemberAirframe(
              baseUrl,
              detail?.id ?? memberId,
              af.id,
              userSession?.accessToken
            );
            if (!res.success) {
              throw new Error(res.error || 'Failed to remove airframe.');
            }
            setConfirmRemoveAirframeId(null);
            await loadMemberDetail(true);
            await refreshTaskforceData();
          } catch (err) {
            setAirframeActionError(err instanceof Error ? err.message : 'Failed to remove airframe.');
          } finally {
            setAirframeActionBusyId(null);
          }
        };

        const renderAirframeRoleControls = (af: QualifiedAirframe) => {
          const isBusy = airframeActionBusyId === af.id;
          const isTraining = (af.status || 'qualified').toLowerCase() === 'in_training';

          if (!canEditAirframes) {
            return (
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-stone-800/80 text-[11px]">
                {af.isPrimary && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold uppercase">
                    Primary
                  </span>
                )}
                {af.isPilot && (
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-300 font-semibold">
                    Pilot
                  </span>
                )}
                {af.isCrew && (
                  <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-300 font-semibold">
                    Crew
                  </span>
                )}
                {af.isInstructor && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold">
                    Instructor
                  </span>
                )}
                {isTraining && canIssueQualification && renderQualifyActions(af, isBusy, () => undefined)}
              </div>
            );
          }

          return (
            <div className="space-y-2 pt-2 border-t border-stone-800/80 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleInlineAirframeToggle(af, { is_primary: !af.isPrimary })}
                  className={`px-2 py-0.5 rounded border font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                    af.isPrimary
                      ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300'
                      : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {af.isPrimary ? '✓ Primary' : 'Primary'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleInlineAirframeToggle(af, { is_pilot: !af.isPilot })}
                  className={`px-2 py-0.5 rounded border font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                    af.isPilot
                      ? 'bg-sky-500/20 border-sky-500/45 text-sky-300'
                      : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {af.isPilot ? '✓ Pilot' : 'Pilot'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleInlineAirframeToggle(af, { is_crew: !af.isCrew })}
                  className={`px-2 py-0.5 rounded border font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                    af.isCrew
                      ? 'bg-violet-500/20 border-violet-500/45 text-violet-300'
                      : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {af.isCrew ? '✓ Crew' : 'Crew'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleInlineAirframeToggle(af, { is_instructor: !af.isInstructor })}
                  className={`px-2 py-0.5 rounded border font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                    af.isInstructor
                      ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                      : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {af.isInstructor ? '✓ Instructor' : 'Instructor'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                {isTraining ? (
                  renderQualifyActions(af, isBusy, (patch) => void handleInlineAirframeToggle(af, patch))
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleInlineAirframeToggle(af, { status: 'in_training' })}
                    className="px-2 py-0.5 rounded border font-semibold cursor-pointer transition-colors disabled:opacity-40 bg-stone-900 border-stone-800 text-stone-300 hover:border-amber-500/40"
                  >
                    Move to Training
                  </button>
                )}
                {confirmRemoveAirframeId === af.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleInlineAirframeRemove(af)}
                      className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold cursor-pointer disabled:opacity-40"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmRemoveAirframeId(null)}
                      className="px-2 py-0.5 rounded bg-stone-800 text-stone-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmRemoveAirframeId(af.id)}
                    className="px-2 py-0.5 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Trash className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
          );
        };

        return (
        <div className="space-y-6">
          {airframeActionError && (
            <div className="rounded-xl border border-red-800/70 bg-red-950/30 p-3 text-xs text-red-300 flex items-center justify-between gap-2">
              <span>{airframeActionError}</span>
              <button
                type="button"
                onClick={() => setAirframeActionError(null)}
                className="text-red-300 hover:text-red-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-lg">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-800/80">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" weight="duotone" />
                <h3 className="font-display font-bold text-base text-stone-100">
                  Qualified Airframes ({qualifiedAirframes.length})
                </h3>
              </div>
              {canEditAirframes && (
                <button
                  type="button"
                  onClick={() => setExternalMgmtModal('airframes')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Assign / Manage Airframes</span>
                </button>
              )}
            </div>

            {qualifiedAirframes.length === 0 ? (
              <p className="text-xs text-stone-500 py-6 text-center">
                No qualified airframes on record.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {paginatedAirframes.map((af) => {
                    const afImageUrl = resolveAirframeImageUrl(af, manifest.assets);
                    return (
                    <div
                      key={af.id}
                      className={`rounded-xl border p-4 bg-stone-950/80 space-y-3 ${
                        af.isPrimary ? 'border-emerald-500/45' : 'border-stone-800'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {afImageUrl ? (
                          <img
                            src={afImageUrl}
                            alt={af.name}
                            className="w-16 h-12 rounded-lg object-cover border border-stone-800 shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-12 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0">
                            <AirplaneTilt className="w-6 h-6 text-amber-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-display font-bold text-sm text-stone-100 truncate">
                              {af.name}
                            </h4>
                            {af.abbreviation && (
                              <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-800 text-[10px] font-mono text-amber-300 shrink-0">
                                {af.abbreviation}
                              </span>
                            )}
                            {airframeActionBusyId === af.id && (
                              <CircleNotch className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                            )}
                          </div>
                          {af.squadron && (
                            <div className="text-xs text-stone-400 truncate mt-0.5">{af.squadron}</div>
                          )}
                        </div>
                      </div>
                      {renderAirframeRoleControls(af)}
                    </div>
                    );
                  })}
                </div>

                <PaginationBar
                  currentPage={airframesPage}
                  totalItems={qualifiedAirframes.length}
                  pageSize={AIRFRAMES_PER_PAGE}
                  onPageChange={setAirframesPage}
                  itemLabel="airframes"
                />
              </>
            )}
          </section>

          {trainingAirframes.length > 0 && (
            <section className="rounded-2xl border border-amber-500/30 bg-stone-900/90 p-5 space-y-4 shadow-lg">
              <div className="flex items-center gap-2 pb-3 border-b border-stone-800/80">
                <GraduationCap className="w-5 h-5 text-amber-400" weight="duotone" />
                <h3 className="font-display font-bold text-base text-stone-100">
                  In-Training Airframes ({trainingAirframes.length})
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {trainingAirframes.map((af) => {
                  const afImageUrl = resolveAirframeImageUrl(af, manifest.assets);
                  return (
                  <div
                    key={`train-${af.id}`}
                    className="rounded-xl border border-amber-500/30 p-4 bg-stone-950/80 space-y-3"
                  >
                    <div className="flex items-center gap-3">
                      {afImageUrl ? (
                        <img
                          src={afImageUrl}
                          alt={af.name}
                          className="w-16 h-12 rounded-lg object-cover border border-stone-800 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-12 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0">
                          <GraduationCap className="w-6 h-6 text-amber-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="font-display font-bold text-sm text-stone-100 truncate">
                            {af.name}
                          </h4>
                          {airframeActionBusyId === af.id && (
                            <CircleNotch className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase">
                            In Training
                          </span>
                          {af.squadron && (
                            <span className="text-xs text-stone-400 truncate">{af.squadron}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {(canEditAirframes || canIssueQualification) && renderAirframeRoleControls(af)}
                  </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
        );
      })()}

      {activeSubTab === 'certificates' && (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-6 shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-800/80">
            <div className="flex items-center gap-2">
              <Certificate className="w-5 h-5 text-emerald-400" weight="duotone" />
              <h3 className="font-display font-bold text-base text-stone-100">
                Qualified Certifications ({filteredIssuedCertificates.length})
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter certifications..."
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                />
                {certSearch && (
                  <button
                    type="button"
                    onClick={() => setCertSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('qualifications_zone')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Qualifications Zone</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          {filteredIssuedCertificates.length === 0 ? (
            <p className="text-xs text-stone-500 py-6 text-center">
              {issuedCertificates.length === 0
                ? 'No qualified certifications recorded yet.'
                : 'No qualified certifications match your filter.'}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {paginatedCertificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="rounded-2xl border border-emerald-500/30 bg-stone-950/80 p-4 flex flex-col justify-between gap-3 hover:border-emerald-500/50 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono text-[11px] font-bold">
                          {cert.code}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-emerald-500/15 border-emerald-500/35 text-emerald-300">
                          QUALIFIED
                        </span>
                      </div>

                      <h4 className="font-display font-bold text-sm text-stone-100 leading-snug">
                        {cert.name}
                      </h4>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
                        {cert.airframes && cert.airframes.length > 0 && (
                          <span className="truncate">{cert.airframes.join(' • ')}</span>
                        )}
                        {cert.xpValue > 0 && (
                          <span className="text-emerald-400 font-mono font-semibold">
                            +{cert.xpValue.toLocaleString()} XP
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-stone-800/80 flex items-center justify-between gap-2 text-[11px] text-stone-400">
                      <span className="truncate">
                        {cert.issuedAt
                          ? `Issued ${formatShortDate(cert.issuedAt)}${cert.issuedBy ? ` by ${cert.issuedBy}` : ''}`
                          : 'Issued'}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {effectivePermissions.can_remove_certificate && (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingRemoveCertificate(cert);
                              setExternalMgmtModal('remove_certificate');
                            }}
                            title="Remove Certification (Council Only)"
                            aria-label={`Remove ${cert.name}`}
                            className="px-2 py-0.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 hover:border-red-500/50 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveTab('qualifications_zone')}
                          className="text-amber-400 hover:text-amber-300 font-semibold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                        >
                          <span>Syllabus</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <PaginationBar
                currentPage={certsPage}
                totalItems={filteredIssuedCertificates.length}
                pageSize={CERTS_PER_PAGE}
                onPageChange={setCertsPage}
                itemLabel="certifications"
              />
            </>
          )}

          {inTrainingCertificates.length > 0 && (
            <div className="pt-4 border-t border-stone-800/80 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <GraduationCap className="w-4 h-4 text-sky-400" />
                <h4 className="font-display font-bold text-sm text-stone-100 uppercase tracking-wide">
                  In Training &amp; Pinned
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[11px] font-mono font-bold tabular-nums">
                  {filteredInTrainingCertificates.length}
                </span>
                <span className="text-xs text-stone-400">
                  Active training goals — not yet qualified
                </span>
              </div>

              {filteredInTrainingCertificates.length === 0 ? (
                <p className="text-xs text-stone-500 py-4 text-center">
                  No in-training goals match your filter.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredInTrainingCertificates.map((cert) => (
                    <div
                      key={`training-${cert.id}`}
                      className="rounded-2xl border border-dashed border-sky-500/35 bg-sky-950/15 p-4 flex flex-col justify-between gap-3 hover:border-sky-500/55 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-300 font-mono text-[11px] font-bold">
                            {cert.code}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-sky-500/15 border-sky-500/35 text-sky-300">
                            IN TRAINING
                          </span>
                        </div>

                        <h4 className="font-display font-bold text-sm text-stone-100 leading-snug">
                          {cert.name}
                        </h4>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
                          {cert.airframes && cert.airframes.length > 0 && (
                            <span className="truncate">{cert.airframes.join(' • ')}</span>
                          )}
                          {cert.xpValue > 0 && (
                            <span className="text-stone-300 font-mono">
                              Target: +{cert.xpValue.toLocaleString()} XP
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-sky-500/20 flex items-center justify-between gap-2 text-[11px] text-stone-400">
                        <span className="truncate text-sky-300/90">
                          {cert.startedAt
                            ? `Started ${formatShortDate(cert.startedAt)} • Not yet qualified`
                            : 'Pinned goal • Not yet qualified'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {effectivePermissions.can_remove_certificate && (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingRemoveCertificate(cert);
                                setExternalMgmtModal('remove_certificate');
                              }}
                              title="Remove Certification (Council Only)"
                              aria-label={`Remove ${cert.name}`}
                              className="px-2 py-0.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 hover:border-red-500/50 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveTab('qualifications_zone')}
                            className="text-sky-400 hover:text-sky-300 font-semibold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                          >
                            <span>Syllabus</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'awards' && (
        <div className="space-y-6">
          {((displayMember.ribbons?.length || 0) > 0 || (displayMember.ribbonRackBadges?.length || 0) > 0) && (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between pb-3 border-b border-stone-800/80">
                <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
                  <Medal className="w-4 h-4" />
                  <span>Official Ribbon Rack</span>
                </div>
                <span className="text-xs text-stone-400">Order of Precedence</span>
              </div>
              <div
                className="p-5 rounded-xl bg-stone-900 border border-stone-800/90 shadow-[inset_0_2px_16px_rgba(0,0,0,0.65)] flex justify-center"
                style={RIBBON_RACK_FELT_STYLE}
              >
                <RibbonRack
                  ribbons={displayMember.ribbons || []}
                  badges={displayMember.ribbonRackBadges}
                  rackUrl={displayMember.ribbonRackUrl}
                  size="lg"
                />
              </div>
            </div>
          )}

          {sortedAwardIssuances.length === 0 ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-8 text-center text-xs text-stone-500">
              No decorations or awards recorded for this member yet.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm uppercase tracking-wider text-stone-300">
                  Award Issuances &amp; Citations ({sortedAwardIssuances.length})
                </h3>
                <span className="text-xs text-stone-400">Most recent first</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {paginatedAwardIssuances.map((entry) => {
                  const aw = entry.award;
                  return (
                    <div
                      key={entry.key}
                      className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3 shadow-lg flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {aw.medalUrl ? (
                              <img
                                src={aw.medalUrl}
                                alt={aw.name}
                                className="w-12 h-12 object-contain shrink-0"
                              />
                            ) : aw.ribbonUrl ? (
                              <img
                                src={aw.ribbonUrl}
                                alt={aw.name}
                                className="w-16 h-5 object-fill rounded border border-stone-700 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                                <Medal className="w-5 h-5 text-amber-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <h4 className="font-display font-bold text-base text-stone-100 truncate">
                                {aw.name}
                              </h4>
                              <div className="flex items-center gap-2 text-xs text-stone-400">
                                <span className="capitalize">{aw.category}</span>
                                {aw.xpValue > 0 && (
                                  <span className="text-amber-400 font-mono">
                                    +{aw.xpValue.toLocaleString()} XP
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          {aw.issueCount > 1 && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold shrink-0">
                              {aw.issueCount}x
                            </span>
                          )}
                        </div>

                        {aw.description && (
                          <p className="text-xs text-stone-400 leading-relaxed line-clamp-2">
                            {aw.description}
                          </p>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-stone-800/80">
                        <div className="p-2.5 rounded-lg bg-stone-950/80 border border-stone-800/80 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2 text-stone-400">
                            <span>{entry.issuedBy ? `Issued by ${entry.issuedBy}` : 'Awarded'}</span>
                            <span className="font-mono shrink-0">
                              {formatShortDate(entry.issuedAt)}
                            </span>
                          </div>
                          {entry.citation ? (
                            <p className="text-stone-200 italic whitespace-pre-line leading-relaxed">
                              &ldquo;{entry.citation}&rdquo;
                            </p>
                          ) : (
                            <p className="text-stone-500 italic">No individual citation recorded.</p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                currentPage={awardsPage}
                totalItems={sortedAwardIssuances.length}
                pageSize={AWARD_ISSUANCES_PER_PAGE}
                onPageChange={setAwardsPage}
                itemLabel="issuances"
              />
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'service_record' && (
        <div className="space-y-5">
          {/* Sortie Attendance KPI Strip */}
          {serviceStats && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3.5 rounded-xl bg-stone-900/90 border border-stone-800">
                <div className="text-[11px] uppercase tracking-wider text-stone-400">
                  Total RSVPs
                </div>
                <div className="text-xl font-display font-bold text-stone-100 mt-0.5 tabular-nums">
                  {serviceStats.totalRsvps}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-900/90 border border-stone-800">
                <div className="text-[11px] uppercase tracking-wider text-stone-400">Attended</div>
                <div className="text-xl font-display font-bold text-emerald-400 mt-0.5 tabular-nums">
                  {serviceStats.attended}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-900/90 border border-stone-800">
                <div className="text-[11px] uppercase tracking-wider text-stone-400">Absent</div>
                <div className="text-xl font-display font-bold text-rose-400 mt-0.5 tabular-nums">
                  {serviceStats.absent}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-900/90 border border-stone-800">
                <div className="text-[11px] uppercase tracking-wider text-stone-400">Pending</div>
                <div className="text-xl font-display font-bold text-amber-300 mt-0.5 tabular-nums">
                  {serviceStats.pending}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-900/90 border border-stone-800 col-span-2 sm:col-span-1">
                <div className="text-[11px] uppercase tracking-wider text-stone-400 flex items-center gap-1">
                  <CalendarCheck className="w-3.5 h-3.5 text-amber-400" />
                  <span>Attendance Rate</span>
                </div>
                <div className="text-xl font-display font-bold text-sky-300 mt-0.5 tabular-nums">
                  {serviceStats.rateFormatted}
                </div>
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-2xl bg-stone-900/80 border border-stone-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'sorties', label: 'Sorties' },
                  { id: 'progression', label: 'Progression' },
                  { id: 'certifications', label: 'Certifications' },
                  { id: 'squadron', label: 'Squadron' },
                  { id: 'admin', label: 'Admin' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRecordFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    recordFilter === f.id
                      ? 'bg-amber-500 text-stone-950 font-bold'
                      : 'bg-stone-950 text-stone-400 hover:text-stone-200 border border-stone-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 w-full lg:w-auto">
              <div className="relative flex-1 lg:w-72">
                <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search service record..."
                  value={recordSearch}
                  onChange={(e) => setRecordSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                />
                {recordSearch && (
                  <button
                    type="button"
                    onClick={() => setRecordSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {effectivePermissions.can_add_service_record && (
                <button
                  type="button"
                  onClick={() => setExternalMgmtModal('service_record')}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                >
                  <NotePencil className="w-3.5 h-3.5" weight="bold" />
                  <span>Add Entry</span>
                </button>
              )}
            </div>
          </div>

          {/* Chronological Timeline */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3 shadow-lg">
            {filteredServiceRecords.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-500 space-y-2">
                <XCircle className="w-8 h-8 text-stone-600 mx-auto" />
                <p>No service record entries match your filter.</p>
              </div>
            ) : (
              <>
                {paginatedServiceRecords.map((entry) => {
                  const visuals = getServiceRecordVisuals(entry);
                  return (
                    <div
                      key={entry.id}
                      className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800/90 flex items-start gap-3.5 text-xs"
                    >
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${visuals.iconBoxClass}`}
                      >
                        {visuals.icon}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${visuals.badgeClass}`}
                            >
                              {entry.typeLabel}
                            </span>
                            {entry.isAugmentee && <AugmenteeBadge />}
                          </div>
                          <div className="flex items-center gap-2">
                            {entry.createdAt && (
                              <span className="text-[11px] font-mono text-stone-500">
                                {formatShortDate(entry.createdAt)}
                              </span>
                            )}
                            {effectivePermissions.can_delete_service_record && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingDeleteEntry(entry);
                                  setExternalMgmtModal('delete_service_record');
                                }}
                                title="Remove Service Record Entry (Super Admin)"
                                aria-label="Remove service record entry"
                                className="p-1 rounded-lg bg-stone-900 hover:bg-red-950/80 border border-stone-800 hover:border-red-500/50 text-stone-400 hover:text-red-300 transition-colors cursor-pointer"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-stone-200 leading-relaxed whitespace-pre-line">
                          {entry.details}
                        </p>
                      </div>
                    </div>
                  );
                })}

                <PaginationBar
                  currentPage={recordsPage}
                  totalItems={filteredServiceRecords.length}
                  pageSize={SERVICE_RECORDS_PER_PAGE}
                  onPageChange={setRecordsPage}
                  itemLabel="records"
                />
              </>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'flight_log' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-sm w-fit">
            {(
              [
                {
                  id: 'overview',
                  label: 'Overview',
                  icon: <AirplaneInFlight className="w-4 h-4" />,
                },
                {
                  id: 'sorties',
                  label: 'Sortie Log',
                  icon: <ListBullets className="w-4 h-4" />,
                },
                {
                  id: 'lso_board',
                  label: 'LSO Board',
                  icon: <Anchor className="w-4 h-4" />,
                },
                {
                  id: 'rso_board',
                  label: 'RSO Board',
                  icon: <AirplaneLanding className="w-4 h-4" />,
                },
              ] as const
            ).map((tab) => {
              const isActive = flightLogSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFlightLogSection(tab.id)}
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

          {flightLogSection === 'overview' && (
            <PersonalFlightRecordSection
              title={`${displayMember.callsign}'s Flight Log`}
              subtitle="DCSServerBot flight telemetry, combat record, and operational sortie attendance"
              personal={detail?.flightStats ?? null}
              dcsAvailable={detail?.dcsAvailable ?? true}
              isLoading={isLoading && !detail}
              emptyUcidMessage="This member has not linked a DCS UCID via the DCS Server Bot yet."
              variant="expanded"
            />
          )}

          {flightLogSection === 'sorties' && (
            <PlayerSortiesSection
              memberId={detail?.id ?? memberId}
              hasUcid={detail?.flightStats?.has_ucid ?? detail?.hasDcsUcid ?? true}
              title={`${displayMember.callsign}'s Sortie Log`}
              subtitle="Individual DCSServerBot flight sorties across GTFO servers"
              emptyUcidMessage="This member has not linked a DCS UCID via the DCS Server Bot yet."
            />
          )}

          {flightLogSection === 'lso_board' && (
            <GradingBoardTab
              board="lso"
              scope="member"
              memberId={detail?.id ?? memberId}
              memberLabel={displayMember.callsign}
              groupBy="airframe"
            />
          )}

          {flightLogSection === 'rso_board' && (
            <GradingBoardTab
              board="rso"
              scope="member"
              memberId={detail?.id ?? memberId}
              memberLabel={displayMember.callsign}
              groupBy="airframe"
            />
          )}
        </div>
      )}

      {activeSubTab === 'evaluations' && isOwnDossier && (
        <EvaluationReportsSection
          items={evaluationReports}
          memberCallsign={displayMember.callsign}
          isOwnProfile={true}
        />
      )}

      {activeSubTab === 'notes' && canViewStaffNotes && (
        <MemberNotesPanel
          memberId={detail?.id ?? memberId}
          memberCallsign={displayMember.callsign}
          onChanged={async () => {
            await loadMemberDetail(true);
          }}
        />
      )}

      <QuickIssueQualificationModal
        isOpen={Boolean(issueCourse && issueTarget)}
        preselectedMember={issueTarget}
        preselectedQualification={issueCourse}
        onClose={() => setIssueCourse(null)}
        onIssued={async () => {
          await loadMemberDetail(true);
          await refreshTaskforceData();
        }}
      />

      {canNominateKudos && (
        <BravoZuluNominationModal
          isOpen={kudosModalOpen}
          memberId={detail?.id ?? memberId}
          memberCallsign={displayMember.callsign}
          canDirectPublish={canDirectKudos}
          onClose={() => setKudosModalOpen(false)}
          onSubmitted={async (msg) => {
            setKudosBanner(msg);
            await loadMemberDetail(true);
            await refreshPendingKudosCount();
          }}
        />
      )}
    </div>
  );
};
