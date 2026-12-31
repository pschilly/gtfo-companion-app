import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTakeoff,
  AirplaneTilt,
  ArrowSquareOut,
  ArrowsClockwise,
  BookOpen,
  CaretDown,
  CaretUp,
  Certificate,
  ChalkboardTeacher,
  ChartBar,
  ChatText,
  Check,
  CircleNotch,
  Clock,
  Copy,
  DeviceTablet,
  FileText,
  Funnel,
  GlobeHemisphereWest,
  GraduationCap,
  MagnifyingGlass,
  MapTrifold,
  PencilSimple,
  PushPin,
  Sparkle,
  User,
  UsersFour,
  UsersThree,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import {
  InstructorStudentNotesModal,
  InstructorStudentNotesTarget,
} from '../components/InstructorStudentNotesModal';
import { InstructorLessonPlansTab } from '../components/InstructorLessonPlansTab';
import { InstructorEfbPagesTab } from '../components/InstructorEfbPagesTab';
import {
  QuickIssueMemberTarget,
  QuickIssueQualificationModal,
} from '../components/QuickIssueQualificationModal';
import { PageHeader } from '../components/PageHeader';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  fetchInstructorZoneReport,
  pinInstructorZoneStudent,
  unpinInstructorZoneStudent,
  updateInstructorZonePinNote,
} from '../services/instructorZoneService';
import {
  InstructorZoneAirframeItem,
  InstructorZoneAirframeTrainee,
  InstructorZoneMemberRow,
  InstructorZonePinnedStudent,
  InstructorZoneQualificationItem,
  InstructorZoneReportResponse,
  InstructorZoneSubTab,
  InstructorZoneTraineeBase,
} from '../types';
import { formatShortDate } from '../utils/formatters';

type ReportViewMode = 'by_airframe' | 'by_member' | 'by_qualification';
type GroupFilterMode = 'all' | 'core' | 'community';

function matchesGroupFilter(isCore: boolean, filter: GroupFilterMode): boolean {
  if (filter === 'core') return isCore;
  if (filter === 'community') return !isCore;
  return true;
}

function getStatusBadgeClass(status: string): string {
  switch ((status || '').toLowerCase()) {
    case 'active':
      return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
    case 'reserve':
      return 'bg-amber-500/15 border-amber-500/35 text-amber-300';
    case 'awol':
      return 'bg-rose-500/15 border-rose-500/35 text-rose-300';
    default:
      return 'bg-stone-800 border-stone-700 text-stone-400';
  }
}

interface TraineeIdentityCellProps {
  member: InstructorZoneTraineeBase;
  onSelect: (memberId: number) => void;
}

const TraineeIdentityCell: React.FC<TraineeIdentityCellProps> = ({ member, onSelect }) => {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <AvatarImage
        src={member.avatar_url}
        alt={member.callsign}
        className="w-9 h-9 rounded-xl object-cover border border-stone-700 shrink-0 bg-stone-950"
        fallback={
          <div className="w-9 h-9 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-stone-500" />
          </div>
        }
      />

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelect(member.id)}
            className="font-display font-bold text-sm text-stone-100 hover:text-amber-300 transition-colors truncate cursor-pointer text-left"
          >
            {member.callsign}
          </button>

          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-stone-950 border border-stone-700 text-amber-300 font-mono text-[10px] font-bold shrink-0">
            {member.insignia_url && (
              <img src={member.insignia_url} alt={member.grade_name || member.grade} className="w-3 h-3 object-contain" />
            )}
            <span>{member.grade}</span>
          </span>

          <span
            className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase tracking-wider border shrink-0 ${
              member.is_core
                ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                : 'bg-stone-800 border-stone-700 text-stone-300'
            }`}
          >
            {member.group}
          </span>

          <span
            className={`px-1.5 py-0.2 rounded text-[10px] font-semibold border shrink-0 ${getStatusBadgeClass(
              member.status
            )}`}
          >
            {member.status_label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-400 mt-0.5">
          <span>{member.squadron || 'Unassigned Squadron'}</span>
          {member.timezone && (
            <span className="inline-flex items-center gap-1 text-stone-400">
              <GlobeHemisphereWest className="w-3 h-3 text-stone-500" />
              <span>{member.timezone}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const InstructorZoneView: React.FC = () => {
  const {
    settings,
    userSession,
    permissions,
    setActiveTab,
    openRosterMember,
  } = useApp();

  const [subTab, setSubTab] = useState<InstructorZoneSubTab>('report');
  const [viewMode, setViewMode] = useState<ReportViewMode>('by_airframe');
  const [groupFilter, setGroupFilter] = useState<GroupFilterMode>('all');
  const [selectedAirframeId, setSelectedAirframeId] = useState<string>('all');
  const [onlyMyAirframes, setOnlyMyAirframes] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [showZeroDemand, setShowZeroDemand] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [trackedSearch, setTrackedSearch] = useState('');
  const [expandedAirframes, setExpandedAirframes] = useState<Record<number, boolean>>({});

  const [report, setReport] = useState<InstructorZoneReportResponse | null>(null);
  const [pinnedStudents, setPinnedStudents] = useState<InstructorZonePinnedStudent[]>([]);
  const [pinBusyIds, setPinBusyIds] = useState<Record<number, boolean>>({});
  const [editingWipStudentId, setEditingWipStudentId] = useState<number | null>(null);
  const [editingWipNote, setEditingWipNote] = useState('');
  const [savingWipStudentId, setSavingWipStudentId] = useState<number | null>(null);
  const [notesTarget, setNotesTarget] = useState<InstructorStudentNotesTarget | null>(null);
  const [issueQualTarget, setIssueQualTarget] = useState<QuickIssueMemberTarget | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const loadReport = useCallback(
    async (silent = false) => {
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetchInstructorZoneReport(baseUrl, userSession?.accessToken);
        setReport(res);
        setPinnedStudents(res.pinned_students || []);
        setExpandedAirframes((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const initial: Record<number, boolean> = {};
          (res.airframes || []).forEach((af) => {
            if (af.trainee_count > 0) {
              initial[af.id] = true;
            }
          });
          return initial;
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load Instructor Zone training report.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [baseUrl, userSession?.accessToken]
  );

  useEffect(() => {
    void loadReport(false);
  }, [loadReport]);

  const instructedSet = useMemo(
    () => new Set<number>(report?.viewer?.instructed_airframe_ids || []),
    [report?.viewer?.instructed_airframe_ids]
  );

  const pinnedIdSet = useMemo(
    () => new Set<number>(pinnedStudents.map((student) => student.id)),
    [pinnedStudents]
  );

  const viewerUserId = report?.viewer?.user_id ?? null;

  const handleTogglePinStudent = useCallback(
    async (student: InstructorZoneTraineeBase) => {
      if (pinBusyIds[student.id] || (viewerUserId !== null && student.id === viewerUserId)) {
        return;
      }

      setActionError(null);
      setPinBusyIds((prev) => ({ ...prev, [student.id]: true }));
      const currentlyPinned = pinnedIdSet.has(student.id);

      try {
        if (currentlyPinned) {
          await unpinInstructorZoneStudent(baseUrl, student.id, userSession?.accessToken);
          setPinnedStudents((prev) => prev.filter((item) => item.id !== student.id));
          if (editingWipStudentId === student.id) {
            setEditingWipStudentId(null);
            setEditingWipNote('');
          }
        } else {
          const res = await pinInstructorZoneStudent(
            baseUrl,
            student.id,
            undefined,
            userSession?.accessToken
          );
          setPinnedStudents((prev) => [
            res.pin,
            ...prev.filter((item) => item.id !== res.pin.id),
          ]);
        }
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Unable to update Tracked Students list.'
        );
      } finally {
        setPinBusyIds((prev) => ({ ...prev, [student.id]: false }));
      }
    },
    [baseUrl, editingWipStudentId, pinBusyIds, pinnedIdSet, userSession?.accessToken, viewerUserId]
  );

  const handleStartEditWipNote = (student: InstructorZonePinnedStudent) => {
    setActionError(null);
    setEditingWipStudentId(student.id);
    setEditingWipNote(student.wip_note || '');
  };

  const handleSaveWipNote = async (studentId: number) => {
    if (savingWipStudentId !== null) return;
    setActionError(null);
    setSavingWipStudentId(studentId);
    try {
      const res = await updateInstructorZonePinNote(
        baseUrl,
        studentId,
        editingWipNote.trim() || null,
        userSession?.accessToken
      );
      setPinnedStudents((prev) =>
        prev.map((item) => (item.id === studentId ? res.pin : item))
      );
      setEditingWipStudentId(null);
      setEditingWipNote('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save personal note.');
    } finally {
      setSavingWipStudentId(null);
    }
  };

  const handleNotesCountChanged = useCallback(
    (memberId: number, instructorNotesCount: number) => {
      setPinnedStudents((prev) =>
        prev.map((item) =>
          item.id === memberId ? { ...item, instructor_notes_count: instructorNotesCount } : item
        )
      );
      setReport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          airframes: prev.airframes.map((af) => ({
            ...af,
            trainees: af.trainees.map((t) =>
              t.id === memberId ? { ...t, instructor_notes_count: instructorNotesCount } : t
            ),
          })),
          qualifications: prev.qualifications.map((q) => ({
            ...q,
            trainees: q.trainees.map((t) =>
              t.id === memberId ? { ...t, instructor_notes_count: instructorNotesCount } : t
            ),
          })),
          trainees: prev.trainees.map((m) =>
            m.id === memberId ? { ...m, instructor_notes_count: instructorNotesCount } : m
          ),
        };
      });
    },
    []
  );

  const hasInstructedAirframes = instructedSet.size > 0;
  const normalizedSearch = searchQuery.trim().toLowerCase();

  const traineeMatchesSearch = useCallback(
    (t: InstructorZoneTraineeBase, extraStrings: Array<string | null | undefined> = []): boolean => {
      if (!normalizedSearch) return true;
      const haystack = [
        t.callsign,
        t.name,
        t.squadron,
        t.squadron_abbreviation,
        t.timezone,
        t.grade,
        ...extraStrings,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    },
    [normalizedSearch]
  );

  const filteredAirframes = useMemo<InstructorZoneAirframeItem[]>(() => {
    if (!report) return [];

    return report.airframes
      .filter((af) => {
        if (selectedAirframeId !== 'all' && String(af.id) !== selectedAirframeId) {
          return false;
        }
        if (onlyMyAirframes && !instructedSet.has(af.id)) {
          return false;
        }
        return true;
      })
      .map((af) => {
        const airframeMatchesSelf =
          !normalizedSearch ||
          af.name.toLowerCase().includes(normalizedSearch) ||
          af.abbreviation.toLowerCase().includes(normalizedSearch) ||
          (af.squadron || '').toLowerCase().includes(normalizedSearch);

        const matchingTrainees = af.trainees.filter((t) => {
          if (!matchesGroupFilter(t.is_core, groupFilter)) return false;
          if (pinnedOnly && !pinnedIdSet.has(t.id)) return false;
          if (airframeMatchesSelf) return true;
          const qualNames = t.tracked_qualifications.flatMap((q) => [q.code, q.name]);
          return traineeMatchesSearch(t, qualNames);
        });

        return {
          ...af,
          trainees: matchingTrainees,
          trainee_count: matchingTrainees.length,
          active_trainee_count: af.active_trainee_count,
        };
      })
      .filter((af) => {
        if (af.trainees.length > 0) return true;
        if (!showZeroDemand) return false;
        if (!normalizedSearch) return true;
        return (
          af.name.toLowerCase().includes(normalizedSearch) ||
          af.abbreviation.toLowerCase().includes(normalizedSearch) ||
          (af.squadron || '').toLowerCase().includes(normalizedSearch)
        );
      })
      .sort((a, b) => {
        if (a.trainees.length !== b.trainees.length) {
          return b.trainees.length - a.trainees.length;
        }
        if (a.sort_order !== b.sort_order) {
          return a.sort_order - b.sort_order;
        }
        return a.name.localeCompare(b.name);
      });
  }, [
    report,
    selectedAirframeId,
    onlyMyAirframes,
    pinnedOnly,
    pinnedIdSet,
    instructedSet,
    normalizedSearch,
    groupFilter,
    traineeMatchesSearch,
    showZeroDemand,
  ]);

  const filteredMembers = useMemo<InstructorZoneMemberRow[]>(() => {
    if (!report) return [];

    return report.trainees.filter((member) => {
      if (!matchesGroupFilter(member.is_core, groupFilter)) return false;
      if (pinnedOnly && !pinnedIdSet.has(member.id)) return false;

      if (selectedAirframeId !== 'all') {
        const hasSelectedAf = member.in_training_airframes.some(
          (af) => String(af.airframe_id) === selectedAirframeId
        );
        if (!hasSelectedAf) return false;
      }

      if (onlyMyAirframes) {
        const hasInstructedAf = member.in_training_airframes.some((af) =>
          instructedSet.has(af.airframe_id)
        );
        if (!hasInstructedAf) return false;
      }

      if (!normalizedSearch) return true;
      const extra = [
        ...member.in_training_airframes.flatMap((af) => [af.name, af.abbreviation, af.squadron]),
        ...member.tracked_qualifications.flatMap((q) => [q.code, q.name, q.airframe_name]),
      ];
      return traineeMatchesSearch(member, extra);
    });
  }, [
    report,
    groupFilter,
    selectedAirframeId,
    onlyMyAirframes,
    pinnedOnly,
    pinnedIdSet,
    instructedSet,
    normalizedSearch,
    traineeMatchesSearch,
  ]);

  const filteredQualifications = useMemo<InstructorZoneQualificationItem[]>(() => {
    if (!report) return [];

    return report.qualifications
      .filter((qual) => {
        if (selectedAirframeId !== 'all' && String(qual.airframe_id ?? '') !== selectedAirframeId) {
          return false;
        }
        if (onlyMyAirframes && (!qual.airframe_id || !instructedSet.has(qual.airframe_id))) {
          return false;
        }
        return true;
      })
      .map((qual) => {
        const qualMatchesSelf =
          !normalizedSearch ||
          qual.code.toLowerCase().includes(normalizedSearch) ||
          qual.name.toLowerCase().includes(normalizedSearch) ||
          (qual.airframe_name || '').toLowerCase().includes(normalizedSearch);

        const trainees = qual.trainees.filter((t) => {
          if (!matchesGroupFilter(t.is_core, groupFilter)) return false;
          if (pinnedOnly && !pinnedIdSet.has(t.id)) return false;
          if (qualMatchesSelf) return true;
          return traineeMatchesSearch(t);
        });

        return {
          ...qual,
          trainees,
          trainee_count: trainees.length,
        };
      })
      .filter((qual) => qual.trainees.length > 0);
  }, [
    report,
    selectedAirframeId,
    onlyMyAirframes,
    pinnedOnly,
    pinnedIdSet,
    instructedSet,
    normalizedSearch,
    groupFilter,
    traineeMatchesSearch,
  ]);

  const filteredTrackedStudents = useMemo<InstructorZonePinnedStudent[]>(() => {
    const query = trackedSearch.trim().toLowerCase();
    if (!query) return pinnedStudents;
    return pinnedStudents.filter((student) => {
      const haystack = [
        student.callsign,
        student.name,
        student.squadron,
        student.squadron_abbreviation,
        student.timezone,
        student.wip_note,
        ...student.in_training_airframes.flatMap((af) => [af.name, af.abbreviation]),
        ...student.tracked_qualifications.flatMap((q) => [q.code, q.name]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [pinnedStudents, trackedSearch]);

  const clearanceBadges = useMemo(() => {
    const badges: Array<{ label: string; className: string }> = [];
    const viewer = report?.viewer;
    const isSuperAdmin = viewer ? viewer.is_super_admin : permissions.is_super_admin;
    const isCouncil = viewer ? viewer.is_council : permissions.is_council;
    const isSqLead = viewer
      ? viewer.is_squadron_leadership
      : permissions.is_squadron_leader;
    const isSpec = viewer ? viewer.is_specialist : Boolean(permissions.is_specialist);
    const specPositions = viewer?.specialist_positions || [];

    if (specPositions.length > 0) {
      specPositions.forEach((pos) => {
        badges.push({
          label: pos,
          className: 'bg-purple-500/15 border-purple-500/40 text-purple-300',
        });
      });
    } else if (isSpec) {
      badges.push({
        label: 'Specialist',
        className: 'bg-purple-500/15 border-purple-500/40 text-purple-300',
      });
    }

    if (isSqLead) {
      badges.push({
        label: 'Squadron Leadership',
        className: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
      });
    }
    if (isCouncil) {
      badges.push({
        label: 'Council Member',
        className: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
      });
    }
    if (isSuperAdmin) {
      badges.push({
        label: 'Super Admin',
        className: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
      });
    }
    return badges;
  }, [report?.viewer, permissions]);

  const toggleAirframeExpand = (id: number) => {
    setExpandedAirframes((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const expandAllAirframes = () => {
    const next: Record<number, boolean> = {};
    filteredAirframes.forEach((af) => {
      next[af.id] = true;
    });
    setExpandedAirframes(next);
  };

  const collapseAllAirframes = () => {
    setExpandedAirframes({});
  };

  const isAllExpanded =
    filteredAirframes.length > 0 && filteredAirframes.every((af) => expandedAirframes[af.id]);

  const handleCopyDiscordSummary = async () => {
    const lines: string[] = ['**S3 Instructor Zone — In-Training Airframes Report**'];

    const nonEmpty = filteredAirframes.filter((af) => af.trainees.length > 0);
    if (nonEmpty.length === 0) {
      lines.push('_No matching in-training airframe entries._');
    } else {
      nonEmpty.forEach((af) => {
        const names = af.trainees
          .map((t) => `${t.callsign} (${t.group}${t.timezone ? `, ${t.timezone}` : ''})`)
          .join(', ');
        const instructorNote =
          af.instructor_count === 0 ? ' [Needs Instructor]' : '';
        lines.push(`- **${af.name}** (${af.trainees.length})${instructorNote}: ${names}`);
      });
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Ignore clipboard write errors in restricted webviews
    }
  };

  const summary = report?.summary;

  const renderStudentActions = (student: InstructorZoneTraineeBase) => {
    const isSelf = viewerUserId !== null && student.id === viewerUserId;
    const isCouncilOrAdmin = Boolean(permissions?.crud?.member_notes?.can_view_admin_notes);
    if (isSelf && !isCouncilOrAdmin) {
      return null;
    }

    const isPinned = pinnedIdSet.has(student.id);
    const isBusy = Boolean(pinBusyIds[student.id]);
    const notesCount = student.instructor_notes_count ?? 0;

    return (
      <div className="inline-flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            setIssueQualTarget({
              id: student.id,
              callsign: student.callsign,
            })
          }
          title="Issue a qualification & attach evaluation"
          className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
        >
          <GraduationCap className="w-3.5 h-3.5" weight="duotone" />
          <span>Issue</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setNotesTarget({
              id: student.id,
              callsign: student.callsign,
              avatar_url: student.avatar_url,
            })
          }
          title="View or post instructor comments & notes"
          className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-teal-500/50 text-stone-200 hover:text-teal-300 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <ChatText className="w-3.5 h-3.5 text-teal-400" />
          <span>Notes</span>
          {notesCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-teal-500/20 border border-teal-500/40 text-teal-300 text-[10px] font-mono font-bold tabular-nums">
              {notesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleTogglePinStudent(student)}
          title={isPinned ? 'Remove from Tracked Students' : 'Pin to Tracked Students'}
          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
            isPinned
              ? 'bg-amber-500/20 border-amber-500/50 text-amber-200 hover:bg-amber-500/30'
              : 'bg-stone-950 border-stone-700 text-stone-300 hover:text-amber-300 hover:border-amber-500/40'
          }`}
        >
          {isBusy ? (
            <CircleNotch className="w-3.5 h-3.5 animate-spin text-amber-400" />
          ) : (
            <PushPin weight={isPinned ? 'fill' : 'regular'} className="w-3.5 h-3.5 text-amber-400" />
          )}
          <span>{isPinned ? 'Tracked' : 'Track'}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Instructor Desk breadcrumb"
        breadcrumbs={[
          { label: 'S3 - Training', icon: <GraduationCap className="w-3.5 h-3.5" /> },
          {
            label: 'Instructor Desk',
            icon: <ChalkboardTeacher className="w-3.5 h-3.5" />,
            badge: summary?.total_unique_trainees || undefined,
          },
        ]}
        title="Instructor Desk"
        subtitle="Central S3 workspace for Specialists, Squadron Leadership, and Council to manage lesson plans, track in-training demand, and review student notes."
        actions={
          <>
            <ShareLinkButton target={{ type: 'instructor_zone' }} label="Share" className="h-10" />

            <button
              type="button"
              onClick={() => void loadReport(true)}
              disabled={isLoading || isRefreshing}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-2 transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${
                  isLoading || isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </>
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSubTab('report')}
                className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  subTab === 'report'
                    ? 'bg-amber-500 text-stone-950 shadow'
                    : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                }`}
              >
                <UsersThree className="w-4 h-4" />
                <span>Training Demand Report</span>
                {summary && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                      subTab === 'report'
                        ? 'bg-stone-950/20 text-stone-950'
                        : 'bg-stone-800 text-stone-300'
                    }`}
                  >
                    {summary.total_in_training_assignments}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSubTab('tracked')}
                className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  subTab === 'tracked'
                    ? 'bg-amber-500 text-stone-950 shadow'
                    : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                }`}
              >
                <PushPin weight={subTab === 'tracked' ? 'fill' : 'duotone'} className="w-4 h-4" />
                <span>Tracked Students</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                    subTab === 'tracked'
                      ? 'bg-stone-950/20 text-stone-950'
                      : 'bg-stone-800 text-stone-300'
                  }`}
                >
                  {pinnedStudents.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('lessons')}
                className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  subTab === 'lessons'
                    ? 'bg-amber-500 text-stone-950 shadow'
                    : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Lesson Plans</span>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('efb_pages')}
                className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  subTab === 'efb_pages'
                    ? 'bg-amber-500 text-stone-950 shadow'
                    : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                }`}
              >
                <DeviceTablet className="w-4 h-4" />
                <span>EFB Pages</span>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('resources')}
                className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  subTab === 'resources'
                    ? 'bg-amber-500 text-stone-950 shadow'
                    : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>Training Resources</span>
              </button>
            </div>

            {report?.generated_at && (
              <div className="text-[11px] text-stone-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-stone-500" />
                <span>Snapshot: {formatShortDate(report.generated_at)}</span>
              </div>
            )}
          </div>
        }
      />

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-300/80 hover:text-rose-200 text-[11px] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {subTab === 'lessons' ? (
        <InstructorLessonPlansTab />
      ) : subTab === 'efb_pages' ? (
        <InstructorEfbPagesTab />
      ) : subTab === 'tracked' ? (
        isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
            <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
            <span>Loading your Tracked Students...</span>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800 flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div className="space-y-0.5">
                <h2 className="font-display font-bold text-sm text-stone-100 flex items-center gap-2">
                  <PushPin weight="fill" className="w-4 h-4 text-amber-400" />
                  <span>Personal Tracked Students</span>
                </h2>
                <p className="text-xs text-stone-400">
                  Private instructor work-in-progress list. Pin students from the Training Demand Report, jot down personal focus notes, and post comments directly.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={trackedSearch}
                  onChange={(e) => setTrackedSearch(e.target.value)}
                  placeholder="Filter tracked students or notes..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                />
                {trackedSearch && (
                  <button
                    type="button"
                    onClick={() => setTrackedSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {pinnedStudents.length === 0 ? (
              <div className="p-10 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-center space-y-3">
                <PushPin className="w-9 h-9 text-amber-400/70 mx-auto" />
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-sm text-stone-200">
                    No Tracked Students Yet
                  </h3>
                  <p className="text-xs text-stone-400 max-w-md mx-auto">
                    Use the <span className="text-amber-300 font-semibold">Track</span> button on any trainee row in the Training Demand Report to pin them to your personal Tracked Students list.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('report')}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold cursor-pointer"
                >
                  Browse Training Demand Report
                </button>
              </div>
            ) : filteredTrackedStudents.length === 0 ? (
              <div className="p-10 rounded-2xl bg-stone-900/75 border border-stone-800 text-center space-y-1.5">
                <h3 className="font-display font-bold text-sm text-stone-200">
                  No Tracked Students Match &ldquo;{trackedSearch}&rdquo;
                </h3>
                <p className="text-xs text-stone-400">Try clearing the filter above.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTrackedStudents.map((student) => {
                  const isEditingWip = editingWipStudentId === student.id;
                  const isSavingWip = savingWipStudentId === student.id;

                  return (
                    <div
                      key={`tracked-${student.id}`}
                      className="rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/35 p-4 sm:p-5 space-y-3.5 shadow-lg transition-colors"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <TraineeIdentityCell member={student} onSelect={openRosterMember} />

                        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                          {student.pinned_at && (
                            <span className="text-[11px] text-stone-400 tabular-nums">
                              Tracked {formatShortDate(student.pinned_at)}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => openRosterMember(student.id)}
                            className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>Profile</span>
                            <ArrowSquareOut className="w-3.5 h-3.5" />
                          </button>

                          {renderStudentActions(student)}
                        </div>
                      </div>

                      {/* Training Context Badges */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {student.in_training_airframes.length === 0 &&
                        student.tracked_qualifications.length === 0 ? (
                          <span className="text-xs text-stone-500 italic">
                            No active in-training airframes or syllabi
                          </span>
                        ) : (
                          <>
                            {student.in_training_airframes.map((af) => (
                              <span
                                key={`tracked-${student.id}-af-${af.airframe_id}`}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                                  af.is_primary
                                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                    : 'bg-stone-950 border-stone-700 text-stone-200'
                                }`}
                              >
                                <AirplaneTilt className="w-3.5 h-3.5 text-amber-400" />
                                <span>{af.name}</span>
                              </span>
                            ))}
                            {student.tracked_qualifications.map((q) => (
                              <span
                                key={`tracked-${student.id}-q-${q.certificate_id}`}
                                title={q.name}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-200 text-xs font-semibold"
                              >
                                <Certificate className="w-3.5 h-3.5 text-sky-400" />
                                <span className="font-mono">{q.code}</span>
                              </span>
                            ))}
                          </>
                        )}
                      </div>

                      {/* Personal WIP Focus Note */}
                      <div className="rounded-xl bg-stone-950/75 border border-stone-800/90 p-3">
                        {isEditingWip ? (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-[11px] text-stone-400">
                              <span className="font-semibold uppercase tracking-wider text-amber-400">
                                Personal Focus Note (Only visible to you)
                              </span>
                              <span className="font-mono">{editingWipNote.length}/280</span>
                            </div>
                            <input
                              type="text"
                              value={editingWipNote}
                              onChange={(e) => setEditingWipNote(e.target.value)}
                              maxLength={280}
                              placeholder="e.g. Needs Case I pattern debrief and AAR practice..."
                              className="w-full px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 placeholder:text-stone-500"
                              autoFocus
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingWipStudentId(null);
                                  setEditingWipNote('');
                                }}
                                disabled={isSavingWip}
                                className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isSavingWip}
                                onClick={() => void handleSaveWipNote(student.id)}
                                className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isSavingWip && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                                <span>Save Note</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 block">
                                Personal Focus Note
                              </span>
                              {student.wip_note ? (
                                <p className="text-xs text-stone-200 leading-relaxed">
                                  {student.wip_note}
                                </p>
                              ) : (
                                <p className="text-xs text-stone-500 italic">
                                  No focus note yet — jot down what to cover next with {student.callsign}.
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleStartEditWipNote(student)}
                              className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <PencilSimple className="w-3.5 h-3.5" />
                              <span>{student.wip_note ? 'Edit' : 'Add Note'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      ) : subTab === 'resources' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('qualifications_zone')}
              className="text-left p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 transition-all space-y-2 group cursor-pointer shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <span className="text-xs text-amber-400 font-semibold group-hover:translate-x-0.5 transition-transform">
                  Open Qualifications →
                </span>
              </div>
              <h3 className="font-display font-bold text-base text-stone-100">
                S3 Qualifications &amp; Syllabi
              </h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Review check-ride requirements, skill benchmarks, and topic instructors across all Task Force platforms and support specialties.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('training_missions')}
              className="text-left p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-sky-500/50 transition-all space-y-2 group cursor-pointer shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400">
                  <AirplaneTakeoff className="w-5 h-5" />
                </div>
                <span className="text-xs text-sky-400 font-semibold group-hover:translate-x-0.5 transition-transform">
                  Open Training Missions →
                </span>
              </div>
              <h3 className="font-display font-bold text-base text-stone-100">
                Schedule Training Sorties
              </h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Create and manage upcoming training sorties, assign flight callsigns, and complete training After Action Reports.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('training_maps')}
              className="text-left p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-emerald-500/50 transition-all space-y-2 group cursor-pointer shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
                  <MapTrifold className="w-5 h-5" />
                </div>
                <span className="text-xs text-emerald-400 font-semibold group-hover:translate-x-0.5 transition-transform">
                  Open Training Maps →
                </span>
              </div>
              <h3 className="font-display font-bold text-base text-stone-100">
                Training Maps &amp; Ranges
              </h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Inspect range airspace, navaids, and training flight plans across official Task Force training theatres.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('statistics')}
              className="text-left p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-purple-500/50 transition-all space-y-2 group cursor-pointer shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/35 flex items-center justify-center text-purple-400">
                  <ChartBar className="w-5 h-5" />
                </div>
                <span className="text-xs text-purple-400 font-semibold group-hover:translate-x-0.5 transition-transform">
                  Open Statistics →
                </span>
              </div>
              <h3 className="font-display font-bold text-base text-stone-100">
                Statistical Analysis Centre
              </h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Evaluate carrier trap grades on the LSO Board and airfield landing metrics on the RSO Board.
              </p>
            </button>

            <a
              href={STATIC_CONFIG.kbUrl}
              target="_blank"
              rel="noreferrer"
              className="text-left p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 transition-all space-y-2 group shadow-lg"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                  <BookOpen className="w-5 h-5" />
                </div>
                <span className="text-xs text-amber-400 font-semibold inline-flex items-center gap-1">
                  <span>Knowledge Base</span>
                  <ArrowSquareOut className="w-3.5 h-3.5" />
                </span>
              </div>
              <h3 className="font-display font-bold text-base text-stone-100">
                Task Force SOPs &amp; Manuals
              </h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                External Knowledge Base containing squadron SOPs, comms brevity, carrier procedures, and training references.
              </p>
            </a>
          </div>

          <div className="p-6 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <FileText className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2">
                <h3 className="font-display font-bold text-base text-stone-100">
                  Planned Instructor Resources
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold uppercase tracking-wider">
                  Roadmap
                </span>
              </div>
              <p className="text-xs text-stone-400 leading-relaxed max-w-3xl">
                This space is reserved for additional instructor-only tools such as check-ride grading rubrics, standardized briefing templates, and kneeboard packs as S3 training workflows expand. Lesson plans now live in the Lesson Plans tab above.
              </p>
            </div>
          </div>
        </div>
      ) : isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
          <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
          <span>Loading S3 Instructor Zone training demand report...</span>
        </div>
      ) : errorMsg ? (
        <div className="p-6 rounded-2xl bg-rose-950/30 border border-rose-500/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <WarningCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-display font-bold text-sm text-rose-200">
                Unable to Load Instructor Zone Report
              </h3>
              <p className="text-xs text-rose-300/90">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadReport(false)}
            className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  In-Training Airframes
                </p>
                <p className="text-2xl font-bold font-display tabular-nums text-amber-300 mt-1">
                  {summary?.total_airframes_with_trainees ?? 0}
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  {summary?.total_in_training_assignments ?? 0} total platform signups
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AirplaneTilt className="w-5 h-5 text-amber-400" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Pilots In Training
                </p>
                <p className="text-2xl font-bold font-display tabular-nums text-emerald-400 mt-1">
                  {summary?.unique_airframe_trainees ?? 0}
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  {summary?.total_unique_trainees ?? 0} total unique members
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <UsersFour className="w-5 h-5 text-emerald-400" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Tracked Qualifications
                </p>
                <p className="text-2xl font-bold font-display tabular-nums text-sky-400 mt-1">
                  {summary?.total_tracked_qualifications ?? 0}
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  {summary?.unique_qualification_trainees ?? 0} members with pinned syllabi
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0">
                <Certificate className="w-5 h-5 text-sky-400" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Coverage Gaps
                </p>
                <p
                  className={`text-2xl font-bold font-display tabular-nums mt-1 ${
                    (summary?.airframes_needing_instructors ?? 0) > 0
                      ? 'text-rose-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {summary?.airframes_needing_instructors ?? 0}
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  Active platforms with 0 instructors
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center shrink-0">
                <Sparkle className="w-5 h-5 text-rose-400" />
              </div>
            </div>
          </div>

          {/* Filter & Mode Toolbar */}
          <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* View Mode Segmented Control */}
              <div className="flex flex-wrap items-center gap-1.5 bg-stone-950 p-1 rounded-xl border border-stone-800">
                {(
                  [
                    { id: 'by_airframe', label: 'By Airframe' },
                    { id: 'by_member', label: 'By Member' },
                    { id: 'by_qualification', label: 'By Qualification' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold transition-all cursor-pointer ${
                      viewMode === mode.id
                        ? 'bg-amber-500 text-stone-950 shadow'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {viewMode === 'by_airframe' && filteredAirframes.length > 0 && (
                  <button
                    type="button"
                    onClick={isAllExpanded ? collapseAllAirframes : expandAllAirframes}
                    className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-medium cursor-pointer"
                  >
                    {isAllExpanded ? 'Collapse All' : 'Expand All'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyDiscordSummary()}
                  className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Discord Summary</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative flex-1 min-w-[220px]">
                <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search callsign, airframe, squadron, timezone, or qualification..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Airframe Filter */}
              {(viewMode === 'by_airframe' || viewMode === 'by_member') && (
                <div className="flex items-center gap-1.5">
                  <Funnel className="w-3.5 h-3.5 text-stone-500" />
                  <select
                    value={selectedAirframeId}
                    onChange={(e) => setSelectedAirframeId(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs focus:outline-none focus:border-amber-500/60"
                  >
                    <option value="all">All Airframes</option>
                    {(report?.airframes || []).map((af) => (
                      <option key={af.id} value={String(af.id)}>
                        {af.name} ({af.trainee_count})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Group Filter Pills */}
              <div className="flex items-center gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'core', label: 'CORE' },
                    { id: 'community', label: 'Community' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGroupFilter(g.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      groupFilter === g.id
                        ? 'bg-stone-800 text-sky-300'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              {hasInstructedAirframes && (
                <button
                  type="button"
                  title="Filter to airframes you are endorsed to instruct"
                  onClick={() => setOnlyMyAirframes((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    onlyMyAirframes
                      ? 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                      : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  My Airframes
                </button>
              )}

              <button
                type="button"
                title="Show only students pinned to your Tracked Students list"
                onClick={() => setPinnedOnly((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  pinnedOnly
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                    : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                <PushPin weight={pinnedOnly ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
                <span>Tracked Only</span>
              </button>

              {viewMode === 'by_airframe' && (
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showZeroDemand}
                    onChange={(e) => setShowZeroDemand(e.target.checked)}
                    className="rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500/40"
                  />
                  <span>Show zero-demand airframes</span>
                </label>
              )}
            </div>
          </div>

          {/* Report View Modes */}
          {viewMode === 'by_airframe' && (
            <div className="space-y-4">
              {filteredAirframes.length === 0 ? (
                <div className="p-10 rounded-2xl bg-stone-900/75 border border-stone-800 text-center space-y-2">
                  <AirplaneTilt className="w-8 h-8 text-stone-500 mx-auto" />
                  <h3 className="font-display font-bold text-sm text-stone-200">
                    No Matching In-Training Airframes
                  </h3>
                  <p className="text-xs text-stone-400 max-w-md mx-auto">
                    Adjust your group or search filters — or toggle &ldquo;Show zero-demand airframes&rdquo; to inspect platforms with no current trainees.
                  </p>
                </div>
              ) : (
                filteredAirframes.map((af) => {
                  const isExpanded = Boolean(expandedAirframes[af.id]);
                  return (
                    <div
                      key={af.id}
                      className="rounded-2xl bg-stone-900/90 border border-stone-800 overflow-hidden shadow-lg"
                    >
                      <button
                        type="button"
                        onClick={() => toggleAirframeExpand(af.id)}
                        className="w-full p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-stone-800/35 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {af.image_url ? (
                            <img
                              src={af.image_url}
                              alt={af.name}
                              className="w-12 h-12 rounded-xl object-cover border border-stone-700 bg-stone-950 shrink-0"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
                              <AirplaneTilt className="w-6 h-6 text-amber-400" />
                            </div>
                          )}

                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display font-bold text-base text-stone-100 truncate">
                                {af.name}
                              </h3>
                              {af.abbreviation && (
                                <span className="px-2 py-0.2 rounded-md bg-stone-950 border border-stone-800 text-stone-400 font-mono text-[11px]">
                                  {af.abbreviation}
                                </span>
                              )}
                              {instructedSet.has(af.id) && (
                                <span className="px-2 py-0.2 rounded-full bg-purple-500/15 border border-purple-500/35 text-purple-300 text-[10px] font-bold uppercase tracking-wider">
                                  Your Endorsement
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-stone-400 truncate">
                              {af.squadron || 'General Community Platform'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          {af.instructor_count === 0 ? (
                            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold">
                              No Endorsed Instructors
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/35 text-purple-300 text-xs font-semibold">
                              {af.instructor_count} Instructor{af.instructor_count === 1 ? '' : 's'}
                            </span>
                          )}

                          <span
                            className={`px-3 py-1 rounded-lg text-xs font-bold tabular-nums border ${
                              af.trainees.length > 0
                                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                                : 'bg-stone-950 border-stone-800 text-stone-500'
                            }`}
                          >
                            {af.trainees.length} Trainee{af.trainees.length === 1 ? '' : 's'}
                          </span>

                          <span className="text-stone-400">
                            {isExpanded ? (
                              <CaretUp className="w-4 h-4" />
                            ) : (
                              <CaretDown className="w-4 h-4" />
                            )}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-stone-800/80 bg-stone-950/45 p-4 sm:p-5 space-y-4">
                          {/* Endorsed Instructors Strip */}
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold uppercase tracking-wider text-stone-400 text-[11px]">
                              Endorsed Instructors:
                            </span>
                            {af.instructors.length === 0 ? (
                              <span className="text-amber-300/90">
                                None currently endorsed on this airframe
                              </span>
                            ) : (
                              af.instructors.map((inst) => (
                                <button
                                  key={inst.id}
                                  type="button"
                                  onClick={() => openRosterMember(inst.id)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-800 hover:border-purple-500/45 text-stone-200 hover:text-purple-200 transition-colors cursor-pointer"
                                >
                                  <ChalkboardTeacher className="w-3.5 h-3.5 text-purple-400" />
                                  <span>{inst.callsign}</span>
                                  {inst.rank && (
                                    <span className="text-[10px] text-stone-400 font-mono">
                                      ({inst.rank})
                                    </span>
                                  )}
                                </button>
                              ))
                            )}
                          </div>

                          {/* Trainees List */}
                          {af.trainees.length === 0 ? (
                            <p className="text-xs text-stone-500 italic">
                              No trainees matching current filters on this airframe.
                            </p>
                          ) : (
                            <div className="divide-y divide-stone-800/70 rounded-xl border border-stone-800/80 bg-stone-900/60">
                              {af.trainees.map((trainee: InstructorZoneAirframeTrainee) => (
                                <div
                                  key={`${af.id}-${trainee.id}`}
                                  className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                                >
                                  <TraineeIdentityCell
                                    member={trainee}
                                    onSelect={openRosterMember}
                                  />

                                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                                    <span
                                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                                        trainee.qualified_airframes_count === 0
                                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                          : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                                      }`}
                                    >
                                      {trainee.qualified_airframes_count === 0
                                        ? 'New Pilot'
                                        : `Cross-Training (${trainee.qualified_airframes_count} qual)`}
                                    </span>

                                    {trainee.is_primary && (
                                      <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-semibold">
                                        Primary Interest
                                      </span>
                                    )}

                                    {trainee.tracked_qualifications.map((q) => (
                                      <span
                                        key={q.certificate_id}
                                        title={q.name}
                                        className="px-2 py-0.5 rounded-lg bg-purple-500/15 border border-purple-500/35 text-purple-200 text-[11px] font-mono font-semibold"
                                      >
                                        {q.code}
                                      </span>
                                    ))}

                                    {trainee.started_at && (
                                      <span className="text-[11px] text-stone-400 tabular-nums">
                                        Since {formatShortDate(trainee.started_at)}
                                      </span>
                                    )}

                                    {renderStudentActions(trainee)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {viewMode === 'by_member' && (
            <div className="rounded-2xl bg-stone-900/90 border border-stone-800 overflow-hidden shadow-lg">
              {filteredMembers.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <UsersFour className="w-8 h-8 text-stone-500 mx-auto" />
                  <h3 className="font-display font-bold text-sm text-stone-200">
                    No Matching Trainees Found
                  </h3>
                  <p className="text-xs text-stone-400">
                    Try adjusting the group, airframe, or search filters above.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-800 bg-stone-950/70 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        <th className="py-3 px-4">Member</th>
                        <th className="py-3 px-4">In-Training Airframes</th>
                        <th className="py-3 px-4">Tracked Qualifications</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-800/70">
                      {filteredMembers.map((member) => (
                        <tr key={member.id} className="hover:bg-stone-800/30 transition-colors">
                          <td className="py-3.5 px-4 align-top">
                            <TraineeIdentityCell member={member} onSelect={openRosterMember} />
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            {member.in_training_airframes.length === 0 ? (
                              <span className="text-xs text-stone-500">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {member.in_training_airframes.map((af) => (
                                  <span
                                    key={`${member.id}-af-${af.airframe_id}`}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                                      af.is_primary
                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                        : 'bg-stone-950 border-stone-700 text-stone-200'
                                    }`}
                                  >
                                    <AirplaneTilt className="w-3.5 h-3.5 text-amber-400" />
                                    <span>{af.name}</span>
                                    {af.started_at && (
                                      <span className="text-[10px] text-stone-400 font-normal">
                                        ({formatShortDate(af.started_at)})
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            {member.tracked_qualifications.length === 0 ? (
                              <span className="text-xs text-stone-500">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {member.tracked_qualifications.map((q) => (
                                  <span
                                    key={`${member.id}-q-${q.certificate_id}`}
                                    title={q.name}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-200 text-xs font-semibold"
                                  >
                                    <Certificate className="w-3.5 h-3.5 text-sky-400" />
                                    <span className="font-mono">{q.code}</span>
                                    <span className="text-[11px] text-sky-300/80 truncate max-w-[180px]">
                                      {q.name}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-top text-right">
                            <div className="flex justify-end">
                              {renderStudentActions(member)}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {viewMode === 'by_qualification' && (
            <div className="space-y-4">
              {filteredQualifications.length === 0 ? (
                <div className="p-10 rounded-2xl bg-stone-900/75 border border-stone-800 text-center space-y-2">
                  <Certificate className="w-8 h-8 text-stone-500 mx-auto" />
                  <h3 className="font-display font-bold text-sm text-stone-200">
                    No Tracked Qualifications Match Filters
                  </h3>
                  <p className="text-xs text-stone-400">
                    No members currently have matching qualifications pinned as In Training.
                  </p>
                </div>
              ) : (
                filteredQualifications.map((qual) => (
                  <div
                    key={qual.id}
                    className="rounded-2xl bg-stone-900/90 border border-stone-800 overflow-hidden shadow-lg"
                  >
                    <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-stone-800/80">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono text-xs font-bold">
                            {qual.code}
                          </span>
                          <h3 className="font-display font-bold text-base text-stone-100 truncate">
                            {qual.name}
                          </h3>
                        </div>
                        {qual.airframe_name && (
                          <p className="text-xs text-stone-400">{qual.airframe_name}</p>
                        )}
                      </div>

                      <span className="px-3 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 text-xs font-bold tabular-nums">
                        {qual.trainees.length} Interested
                      </span>
                    </div>

                    <div className="divide-y divide-stone-800/70 bg-stone-950/35">
                      {qual.trainees.map((trainee) => (
                        <div
                          key={`${qual.id}-${trainee.id}`}
                          className="p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <TraineeIdentityCell member={trainee} onSelect={openRosterMember} />
                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-stone-400 shrink-0">
                            {trainee.started_at && (
                              <span>Pinned {formatShortDate(trainee.started_at)}</span>
                            )}
                            {renderStudentActions(trainee)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      <InstructorStudentNotesModal
        isOpen={Boolean(notesTarget)}
        student={notesTarget}
        onClose={() => setNotesTarget(null)}
        onOpenProfile={openRosterMember}
        onNotesCountChanged={handleNotesCountChanged}
      />

      <QuickIssueQualificationModal
        isOpen={Boolean(issueQualTarget)}
        preselectedMember={issueQualTarget}
        onClose={() => setIssueQualTarget(null)}
        onIssued={() => void loadReport()}
      />
    </div>
  );
};
