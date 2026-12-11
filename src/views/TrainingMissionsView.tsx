import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTakeoff,
  AirplaneTilt,
  ArrowClockwise,
  ArrowSquareOut,
  CalendarBlank,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Clock,
  DiscordLogo,
  Funnel,
  GraduationCap,
  ListBullets,
  Lock,
  MagnifyingGlass,
  MapPin,
  MapTrifold,
  Note,
  PencilSimple,
  Plus,
  Radio,
  ShieldCheck,
  ShieldWarning,
  SquaresFour,
  Trash,
  UserCheck,
  Users,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { AttendeeCallsignControl } from '../components/AttendeeCallsignControl';
import { PageHeader } from '../components/PageHeader';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { AugmenteeBadge, SortieAarWorkbench } from '../components/SortieAarWorkbench';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  fetchCalendarEventDetail,
  submitCalendarEventRsvp,
} from '../services/calendarService';
import {
  createTrainingSortie,
  deleteTrainingSortie,
  fetchTrainingSorties,
  updateTrainingSortie,
} from '../services/trainingService';
import { openExternalUrl } from '../services/tauriBridge';
import {
  CalendarAuthorizedCallsignOption,
  CalendarEventItem,
  CalendarRsvpAirframeOption,
  CalendarRsvpOptions,
  TrainingPingSquadronOption,
} from '../types';
import {
  compareFlightCallsigns,
  computeNextAvailableCallsign,
  getAuthorizedCallsignsForOption,
  getRoleBadgeStyle,
  getTakenSlotsForBaseCallsign,
  parseFlightCallsign,
  resolveAttendeeCallsignMap,
} from '../utils/sortieCallsigns';
import {
  applyDevOverridesToCalendarEvent,
  applyDevOverridesToTrainingPermissions,
} from '../utils/devPermissions';

type StatusFilter = 'upcoming' | 'all' | 'attending' | 'completed';
type LayoutMode = 'list' | 'calendar';

interface CalendarDayCell {
  dateKey: string;
  date: Date;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  events: CalendarEventItem[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toLocalDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hh}:${mm}`;
}

function defaultScheduledDatetimeLocal(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return toDatetimeLocalValue(d.toISOString());
}

function formatLocalTime(iso: string | null | undefined): string {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBD';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatFullDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not set';
  return d.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return '';
  const diffMs = target - Date.now();
  const absMins = Math.round(Math.abs(diffMs) / 60000);
  if (absMins < 60) {
    return diffMs >= 0 ? `in ${absMins}m` : `${absMins}m ago`;
  }
  const absHours = Math.round(absMins / 60);
  if (absHours < 48) {
    return diffMs >= 0 ? `in ${absHours}h` : `${absHours}h ago`;
  }
  const absDays = Math.round(absHours / 24);
  return diffMs >= 0 ? `in ${absDays}d` : `${absDays}d ago`;
}

export const TrainingMissionsView: React.FC = () => {
  const {
    userSession,
    memberProfile,
    settings,
    addLog,
    trainingSortiesList,
    trainingSortiesPermissions,
    trainingRsvpOptions,
    trainingMapsList,
    squadronsList,
    selectedTrainingSortieId,
    setSelectedTrainingSortieId,
    isLoadingTrainingSorties,
    refreshTrainingSorties,
    refreshTrainingMaps,
    syncCalendarEvents,
    syncMemberPortal,
    openTrainingMap,
    setActiveTab,
    effectiveTier,
    devPermissionOverrides,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;
  const discordId = userSession?.id || memberProfile.discordId;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('upcoming');
  const [selectedMapFilterId, setSelectedMapFilterId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('list');

  // Calendar grid month state
  const now = useMemo(() => new Date(), []);
  const [currentYear, setCurrentYear] = useState<number>(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(now.getMonth() + 1);

  // Detail modal state
  const [activeSortieId, setActiveSortieId] = useState<number | null>(null);
  const [detailEvent, setDetailEvent] = useState<CalendarEventItem | null>(null);
  const [rsvpOptions, setRsvpOptions] = useState<CalendarRsvpOptions>({
    campaign_airframes: [],
    training_airframes: [],
  });
  const [hasLoadedRsvpOptions, setHasLoadedRsvpOptions] = useState(false);

  // RSVP form state
  const [rsvpAirframeId, setRsvpAirframeId] = useState<number | ''>('');
  const [rsvpRole, setRsvpRole] = useState<string>('pilot');
  const [rsvpCallsign, setRsvpCallsign] = useState<string>('');
  const [rsvpNotes, setRsvpNotes] = useState<string>('');
  const [isSubmittingRsvp, setIsSubmittingRsvp] = useState(false);
  const [rsvpFeedback, setRsvpFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Delete confirmation inside modal
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Create / Edit modal state
  const [editorMode, setEditorMode] = useState<'create' | 'edit' | null>(null);
  const [editingSortieId, setEditingSortieId] = useState<number | null>(null);
  const [formName, setFormName] = useState('');
  const [formTrainingMapId, setFormTrainingMapId] = useState<string>('');
  const [formTheatre, setFormTheatre] = useState('');
  const [formServer, setFormServer] = useState('');
  const [formScheduledAt, setFormScheduledAt] = useState('');
  const [formEnableCutoff, setFormEnableCutoff] = useState(false);
  const [formCutoffAt, setFormCutoffAt] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formPingTargets, setFormPingTargets] = useState<string[]>([]);
  const [formPingedTargets, setFormPingedTargets] = useState<string[]>([]);
  const [fallbackPingSquadrons, setFallbackPingSquadrons] = useState<TrainingPingSquadronOption[]>([]);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (trainingRsvpOptions) {
      setRsvpOptions(trainingRsvpOptions);
      setHasLoadedRsvpOptions(true);
    }
  }, [trainingRsvpOptions]);

  // Auto-open mission modal when navigated via deep link or search
  useEffect(() => {
    if (!selectedTrainingSortieId) return;
    setActiveSortieId(selectedTrainingSortieId);
    const match = trainingSortiesList.find((s) => s.id === selectedTrainingSortieId);
    if (match?.scheduled_at) {
      const dt = new Date(match.scheduled_at);
      if (!Number.isNaN(dt.getTime())) {
        setCurrentYear(dt.getFullYear());
        setCurrentMonth(dt.getMonth() + 1);
      }
    }
  }, [selectedTrainingSortieId, trainingSortiesList]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([refreshTrainingSorties(), refreshTrainingMaps(), syncCalendarEvents()]);
  }, [refreshTrainingMaps, refreshTrainingSorties, syncCalendarEvents]);

  const effectiveTrainingPermissions = useMemo(
    () =>
      applyDevOverridesToTrainingPermissions(
        trainingSortiesPermissions,
        devPermissionOverrides,
        effectiveTier
      ),
    [trainingSortiesPermissions, devPermissionOverrides, effectiveTier]
  );

  const selectedSortie = useMemo<CalendarEventItem | null>(() => {
    if (!activeSortieId) return null;
    const raw =
      detailEvent && detailEvent.id === activeSortieId
        ? detailEvent
        : trainingSortiesList.find((s) => s.id === activeSortieId) || null;
    return raw
      ? applyDevOverridesToCalendarEvent(raw, devPermissionOverrides, effectiveTier)
      : null;
  }, [
    activeSortieId,
    detailEvent,
    trainingSortiesList,
    devPermissionOverrides,
    effectiveTier,
  ]);

  // Fetch full sortie details when modal opens
  useEffect(() => {
    if (!activeSortieId) {
      setDetailEvent(null);
      return;
    }

    let cancelled = false;
    setRsvpFeedback(null);
    setConfirmDeleteId(null);

    fetchCalendarEventDetail(baseUrl, 'training', activeSortieId, discordId, authToken)
      .then((res) => {
        if (cancelled) return;
        if (res.event) {
          setDetailEvent(res.event);
        }
        if (res.rsvp_options) {
          setRsvpOptions(res.rsvp_options);
          setHasLoadedRsvpOptions(true);
        }
      })
      .catch((err) => {
        console.warn('fetchCalendarEventDetail(training) failed:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSortieId, authToken, baseUrl, discordId]);

  const hasBasicMembership = useMemo(() => {
    if (
      import.meta.env.DEV &&
      devPermissionOverrides.enabled &&
      devPermissionOverrides.tierOverride !== 'default'
    ) {
      return effectiveTier === 'core' || effectiveTier === 'community';
    }
    if (selectedSortie?.has_basic_membership !== undefined) {
      return Boolean(selectedSortie.has_basic_membership);
    }
    if (rsvpOptions.has_basic_membership !== undefined) {
      return Boolean(rsvpOptions.has_basic_membership);
    }
    return (
      memberProfile.rosterTier === 'CORE' || memberProfile.rosterTier === 'Community'
    );
  }, [
    devPermissionOverrides.enabled,
    devPermissionOverrides.tierOverride,
    effectiveTier,
    memberProfile.rosterTier,
    rsvpOptions.has_basic_membership,
    selectedSortie?.has_basic_membership,
  ]);

  const availableAirframes = useMemo<CalendarRsvpAirframeOption[]>(() => {
    if (!hasBasicMembership) return [];
    if (hasLoadedRsvpOptions && (rsvpOptions.training_airframes || []).length > 0) {
      return rsvpOptions.training_airframes || [];
    }
    return (memberProfile.qualifiedAirframes || [])
      .filter((af) => typeof af.id === 'number')
      .map((af) => {
        const status = (af.status || 'qualified').toLowerCase();
        const roles: Array<{ value: string; label: string }> = [];
        if (af.isPilot) roles.push({ value: 'pilot', label: 'Pilot' });
        if (af.isCrew) roles.push({ value: 'crew', label: 'Aircrew / RIO / WSO / CPG' });
        if (af.isInstructor) roles.push({ value: 'instructor', label: 'Instructor / Lead' });
        if (status === 'in_training') {
          roles.push({ value: 'student', label: 'Student / Trainee' });
        }
        return {
          id: af.id as number,
          name: af.name,
          abbreviation: af.abbreviation || af.name,
          is_primary: Boolean(af.isPrimary),
          status: af.status || 'qualified',
          allowed_roles:
            roles.length > 0 ? roles : [{ value: 'student', label: 'Student / Trainee' }],
        };
      });
  }, [
    hasBasicMembership,
    hasLoadedRsvpOptions,
    memberProfile.qualifiedAirframes,
    rsvpOptions.training_airframes,
  ]);

  const availableRolesForSelectedAirframe = useMemo(() => {
    const found = availableAirframes.find((a) => a.id === Number(rsvpAirframeId));
    return found?.allowed_roles || [];
  }, [availableAirframes, rsvpAirframeId]);

  const authorizedCallsignsForSelectedAirframe = useMemo<
    CalendarAuthorizedCallsignOption[]
  >(() => {
    const found = availableAirframes.find((a) => a.id === Number(rsvpAirframeId));
    return getAuthorizedCallsignsForOption(found, false);
  }, [availableAirframes, rsvpAirframeId]);

  const parsedRsvpCallsign = useMemo(
    () => parseFlightCallsign(rsvpCallsign),
    [rsvpCallsign]
  );

  const takenSlotsForCurrentPrefix = useMemo(() => {
    if (!selectedSortie) return new Map<string, string>();
    return getTakenSlotsForBaseCallsign(
      parsedRsvpCallsign.prefix,
      selectedSortie.attendees || [],
      discordId
    );
  }, [discordId, parsedRsvpCallsign.prefix, selectedSortie]);

  const resolvedAttendeeCallsigns = useMemo(() => {
    if (!selectedSortie) return new Map<number, string>();
    return resolveAttendeeCallsignMap(selectedSortie.attendees || []);
  }, [selectedSortie]);

  // Seed RSVP & Completion form state when selectedSortie changes
  useEffect(() => {
    if (!selectedSortie) return;

    const myRsvp = selectedSortie.my_rsvp;
    if (myRsvp) {
      setRsvpAirframeId(myRsvp.airframe_id ?? availableAirframes[0]?.id ?? '');
      setRsvpRole(myRsvp.role || 'pilot');
      setRsvpNotes(myRsvp.notes || '');
      const existingCs = (myRsvp.flight_callsign || myRsvp.callsign || '').trim();
      if (existingCs) {
        setRsvpCallsign(existingCs);
      } else {
        const af = availableAirframes.find((a) => a.id === myRsvp.airframe_id);
        const authList = getAuthorizedCallsignsForOption(af, false);
        setRsvpCallsign(
          computeNextAvailableCallsign(
            authList[0]?.callsign || 'Overlord',
            selectedSortie.attendees || [],
            discordId
          )
        );
      }
    } else {
      const firstAf = availableAirframes.find((a) => a.is_primary) || availableAirframes[0];
      setRsvpAirframeId(firstAf ? firstAf.id : '');
      setRsvpRole(firstAf?.allowed_roles?.[0]?.value || 'pilot');
      setRsvpNotes('');
      const authList = getAuthorizedCallsignsForOption(firstAf, false);
      setRsvpCallsign(
        computeNextAvailableCallsign(
          authList[0]?.callsign || 'Overlord',
          selectedSortie.attendees || [],
          discordId
        )
      );
    }
  }, [selectedSortie, availableAirframes, discordId]);

  const handleCloseDetailModal = () => {
    setActiveSortieId(null);
    setDetailEvent(null);
    setSelectedTrainingSortieId(null);
    setConfirmDeleteId(null);
  };

  const handleAirframeChange = (newIdStr: string) => {
    const newId = newIdStr ? Number(newIdStr) : '';
    setRsvpAirframeId(newId);
    const af = availableAirframes.find((a) => a.id === Number(newId));
    if (af && af.allowed_roles && af.allowed_roles.length > 0) {
      const stillValid = af.allowed_roles.some((r) => r.value === rsvpRole);
      if (!stillValid) {
        setRsvpRole(af.allowed_roles[0].value);
      }
    }
    if (selectedSortie && af) {
      const authList = getAuthorizedCallsignsForOption(af, false);
      const base = authList[0]?.callsign || 'Overlord';
      setRsvpCallsign(
        computeNextAvailableCallsign(base, selectedSortie.attendees || [], discordId)
      );
    }
  };

  const handleSubmitRsvp = async (action: 'attend' | 'cancel') => {
    if (!selectedSortie) return;
    if (!discordId) {
      setRsvpFeedback({
        type: 'error',
        message: 'Discord account must be signed in before submitting an RSVP.',
      });
      return;
    }

    setIsSubmittingRsvp(true);
    setRsvpFeedback(null);

    try {
      const res = await submitCalendarEventRsvp(
        baseUrl,
        'training',
        selectedSortie.id,
        {
          discord_id: discordId,
          action,
          airframe_id:
            action === 'attend' && rsvpAirframeId ? Number(rsvpAirframeId) : null,
          role: action === 'attend' ? rsvpRole : undefined,
          callsign:
            action === 'attend' && rsvpCallsign.trim() ? rsvpCallsign.trim() : null,
          notes:
            action === 'attend' && rsvpNotes.trim() ? rsvpNotes.trim() : null,
        },
        authToken
      );

      if (res.event) {
        setDetailEvent(res.event);
      }
      setRsvpFeedback({
        type: 'success',
        message:
          res.message ||
          (action === 'cancel' ? 'RSVP cancelled.' : 'Training RSVP confirmed!'),
      });
      addLog(
        'success',
        'PORTAL',
        `${action === 'cancel' ? 'Cancelled RSVP for' : 'Confirmed RSVP for'} ${selectedSortie.name}`
      );
      await Promise.all([refreshTrainingSorties(), syncCalendarEvents()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit training RSVP.';
      setRsvpFeedback({ type: 'error', message: msg });
    } finally {
      setIsSubmittingRsvp(false);
    }
  };

  useEffect(() => {
    if (!editorMode || squadronsList.length > 0 || fallbackPingSquadrons.length > 0) {
      return;
    }

    let cancelled = false;
    fetchTrainingSorties(baseUrl, { discord_id: discordId || undefined }, authToken)
      .then((res) => {
        if (!cancelled && res.ping_squadrons && res.ping_squadrons.length > 0) {
          setFallbackPingSquadrons(res.ping_squadrons);
        }
      })
      .catch(() => {
        // ignore fallback load failure
      });

    return () => {
      cancelled = true;
    };
  }, [authToken, baseUrl, discordId, editorMode, fallbackPingSquadrons.length, squadronsList.length]);

  const availablePingSquadrons = useMemo(() => {
    if (squadronsList.length > 0) {
      return [...squadronsList]
        .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name))
        .map((sq) => ({
          id: sq.id,
          name: sq.name,
          abbreviation: sq.abbreviation || null,
          nickname: sq.nickname || null,
          emblemUrl: sq.emblemUrl || null,
        }));
    }

    return fallbackPingSquadrons.map((sq) => ({
      id: sq.id,
      name: sq.name,
      abbreviation: sq.abbreviation || null,
      nickname: sq.nickname || null,
      emblemUrl: sq.emblem_url || null,
    }));
  }, [fallbackPingSquadrons, squadronsList]);

  const togglePingTarget = (targetKey: string) => {
    if (editorMode === 'edit' && formPingedTargets.includes(targetKey)) {
      return;
    }

    setFormPingTargets((prev) =>
      prev.includes(targetKey) ? prev.filter((item) => item !== targetKey) : [...prev, targetKey]
    );
  };

  const openCreateModal = () => {
    const defaultMapId =
      selectedMapFilterId !== 'all'
        ? selectedMapFilterId
        : trainingMapsList[0]?.id
          ? String(trainingMapsList[0].id)
          : '';
    const defaultMap = trainingMapsList.find((m) => String(m.id) === defaultMapId);

    setEditorMode('create');
    setEditingSortieId(null);
    setFormName('');
    setFormTrainingMapId(defaultMapId);
    setFormTheatre(defaultMap?.theatre || '');
    setFormServer(defaultMap?.dcsServer || '');
    setFormScheduledAt(defaultScheduledDatetimeLocal());
    setFormEnableCutoff(false);
    setFormCutoffAt('');
    setFormNotes('');
    setFormPingTargets([]);
    setFormPingedTargets([]);
    setFormError(null);
  };

  const openEditModal = (sortie: CalendarEventItem) => {
    const mapId = sortie.training_map_id ?? sortie.campaign_id ?? null;
    const resolvedTargets =
      Array.isArray(sortie.ping_targets) && sortie.ping_targets.length > 0
        ? sortie.ping_targets
        : sortie.ping_core
          ? ['core']
          : [];
    const resolvedPinged =
      Array.isArray(sortie.pinged_targets) && sortie.pinged_targets.length > 0
        ? sortie.pinged_targets
        : sortie.core_pinged_at
          ? ['core']
          : [];

    setEditorMode('edit');
    setEditingSortieId(sortie.id);
    setFormName(sortie.name || '');
    setFormTrainingMapId(mapId ? String(mapId) : '');
    setFormTheatre(sortie.theatre || '');
    setFormServer(sortie.server || '');
    setFormScheduledAt(toDatetimeLocalValue(sortie.scheduled_at));
    setFormEnableCutoff(Boolean(sortie.signup_cutoff_at));
    setFormCutoffAt(toDatetimeLocalValue(sortie.signup_cutoff_at));
    setFormNotes(sortie.notes || '');
    setFormPingTargets(Array.from(new Set([...resolvedPinged, ...resolvedTargets])));
    setFormPingedTargets(resolvedPinged);
    setFormError(null);
  };

  const handleEditorMapChange = (nextMapIdStr: string) => {
    setFormTrainingMapId(nextMapIdStr);
    const chosen = trainingMapsList.find((m) => String(m.id) === nextMapIdStr);
    if (chosen) {
      if (!formTheatre.trim()) setFormTheatre(chosen.theatre || '');
      if (!formServer.trim()) setFormServer(chosen.dcsServer || '');
    }
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discordId) {
      setFormError('Discord account must be signed in.');
      return;
    }
    if (!formName.trim()) {
      setFormError('Training mission name is required.');
      return;
    }
    if (!formScheduledAt) {
      setFormError('Scheduled date and time is required.');
      return;
    }

    const scheduledDate = new Date(formScheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      setFormError('Invalid scheduled date and time.');
      return;
    }

    let cutoffIso: string | null = null;
    if (formEnableCutoff && formCutoffAt) {
      const cutoffDate = new Date(formCutoffAt);
      if (Number.isNaN(cutoffDate.getTime())) {
        setFormError('Invalid sign-up cut-off date and time.');
        return;
      }
      cutoffIso = cutoffDate.toISOString();
    }

    setIsSavingForm(true);
    setFormError(null);

    const payload = {
      discord_id: discordId,
      name: formName.trim(),
      training_map_id: formTrainingMapId ? Number(formTrainingMapId) : null,
      theatre: formTheatre.trim() || null,
      server: formServer.trim() || null,
      scheduled_at: scheduledDate.toISOString(),
      signup_cutoff_at: formEnableCutoff ? cutoffIso : null,
      notes: formNotes.trim() || null,
      ping_core: formPingTargets.includes('core'),
      ping_targets: formPingTargets,
    };

    try {
      if (editorMode === 'create') {
        const res = await createTrainingSortie(baseUrl, payload, authToken);
        addLog('success', 'PORTAL', `Scheduled training mission: ${res.sortie.name}`);
        setEditorMode(null);
        await Promise.all([refreshTrainingSorties(), refreshTrainingMaps(), syncCalendarEvents()]);
        setActiveSortieId(res.sortie.id);
      } else if (editorMode === 'edit' && editingSortieId) {
        const res = await updateTrainingSortie(baseUrl, editingSortieId, payload, authToken);
        addLog('success', 'PORTAL', `Updated training mission: ${res.sortie.name}`);
        if (activeSortieId === editingSortieId) {
          setDetailEvent(res.sortie);
        }
        setEditorMode(null);
        await Promise.all([refreshTrainingSorties(), refreshTrainingMaps(), syncCalendarEvents()]);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save training mission.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleDeleteSortie = async (sortieId: number) => {
    if (!discordId) return;
    setIsDeleting(true);
    try {
      await deleteTrainingSortie(baseUrl, sortieId, discordId, authToken);
      addLog('info', 'PORTAL', `Deleted training mission #${sortieId}`);
      handleCloseDetailModal();
      await Promise.all([refreshTrainingSorties(), refreshTrainingMaps(), syncCalendarEvents()]);
    } catch (err) {
      setRsvpFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to delete training mission.',
      });
    } finally {
      setIsDeleting(false);
      setConfirmDeleteId(null);
    }
  };

  const resolveLinkedMapId = useCallback(
    (ev: CalendarEventItem): number | null => {
      const candidate = ev.training_map_id ?? ev.campaign_id ?? null;
      if (!candidate) return null;
      return trainingMapsList.some((m) => m.id === Number(candidate)) ? Number(candidate) : null;
    },
    [trainingMapsList]
  );

  // Summary counts
  const upcomingCount = useMemo(
    () => trainingSortiesList.filter((s) => !s.is_concluded).length,
    [trainingSortiesList]
  );
  const concludedCount = useMemo(
    () => trainingSortiesList.filter((s) => s.is_concluded).length,
    [trainingSortiesList]
  );
  const attendingCount = useMemo(
    () => trainingSortiesList.filter((s) => s.is_attending).length,
    [trainingSortiesList]
  );

  // Filtered & sorted sorties
  const filteredSorties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = trainingSortiesList.filter((s) => {
      if (statusFilter === 'upcoming' && s.is_concluded) return false;
      if (statusFilter === 'completed' && !s.is_concluded) return false;
      if (statusFilter === 'attending' && !s.is_attending) return false;

      if (selectedMapFilterId !== 'all') {
        const mapId = s.training_map_id ?? s.campaign_id ?? null;
        if (String(mapId ?? '') !== selectedMapFilterId) return false;
      }

      if (q) {
        const hay = [
          s.name,
          s.title,
          s.trainer_name,
          s.theatre,
          s.server,
          s.training_map_name,
          s.campaign_name,
          s.notes,
          ...(s.attendees || []).map((a) => `${a.callsign} ${a.airframe_name || ''}`),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const ta = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
      const tb = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
      if (statusFilter === 'upcoming') {
        return ta - tb;
      }
      if (statusFilter === 'completed') {
        return tb - ta;
      }
      // For 'all' or 'attending': upcoming first (ASC), then concluded (DESC)
      if (a.is_concluded !== b.is_concluded) {
        return a.is_concluded ? 1 : -1;
      }
      return a.is_concluded ? tb - ta : ta - tb;
    });
  }, [searchQuery, selectedMapFilterId, statusFilter, trainingSortiesList]);

  // Calendar grid weeks for calendar layout mode
  const calendarWeeks = useMemo<CalendarDayCell[][]>(() => {
    const firstOfMonth = new Date(currentYear, currentMonth - 1, 1);
    const lastOfMonth = new Date(currentYear, currentMonth, 0);

    const gridStart = new Date(firstOfMonth);
    gridStart.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());

    const gridEnd = new Date(lastOfMonth);
    gridEnd.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()));

    const byDate = new Map<string, CalendarEventItem[]>();
    filteredSorties.forEach((ev) => {
      if (!ev.scheduled_at) return;
      const d = new Date(ev.scheduled_at);
      if (Number.isNaN(d.getTime())) return;
      const key = toLocalDateKey(d);
      const list = byDate.get(key) || [];
      list.push(ev);
      byDate.set(key, list);
    });

    const todayKey = toLocalDateKey(new Date());
    const weeks: CalendarDayCell[][] = [];
    let currentWeek: CalendarDayCell[] = [];
    const cursor = new Date(gridStart);

    while (cursor <= gridEnd) {
      const dateKey = toLocalDateKey(cursor);
      const dayEvents = (byDate.get(dateKey) || []).sort((a, b) => {
        const ta = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        const tb = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
        return ta - tb;
      });
      currentWeek.push({
        dateKey,
        date: new Date(cursor),
        dayNumber: cursor.getDate(),
        isCurrentMonth: cursor.getMonth() + 1 === currentMonth,
        isToday: dateKey === todayKey,
        events: dayEvents,
      });
      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    return weeks;
  }, [currentMonth, currentYear, filteredSorties]);

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(12);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-6 pb-10 w-full max-w-[2400px] mx-auto">
      {/* HEADER CARD */}
      <PageHeader
        ariaLabel="Training missions breadcrumb"
        breadcrumbs={[
          { label: 'S3 - Training', icon: <GraduationCap className="w-3.5 h-3.5" /> },
          {
            label: 'Training Missions',
            icon: <AirplaneTakeoff className="w-3.5 h-3.5" />,
            badge: upcomingCount,
          },
        ]}
        badges={
          <>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold tabular-nums">
              {upcomingCount} Upcoming
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold tabular-nums">
              {attendingCount} My RSVPs
            </span>
            <span className="px-2 py-0.5 rounded-full bg-stone-800 border border-stone-700 text-stone-300 text-[11px] font-semibold tabular-nums">
              {concludedCount} Completed
            </span>
          </>
        }
        title="S3 Training Missions & Sorties"
        subtitle="Scheduled flight clinics, carrier qualification hops, checkrides, and tactical training sorties. Inspect syllabus notes, RSVP with your aircraft, or jump straight into the Training Map flight planner."
        actions={
          <>
            {effectiveTrainingPermissions.can_create && (
              <button
                type="button"
                onClick={openCreateModal}
                className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
              >
                <Plus weight="bold" className="w-3.5 h-3.5" />
                <span>Schedule Training Mission</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('training_maps')}
              className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-500/40 text-stone-300 hover:text-sky-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <MapTrifold className="w-3.5 h-3.5 text-sky-400" />
              <span>Training Maps</span>
              {trainingMapsList.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-sky-500/20 text-sky-300 text-[11px] font-bold tabular-nums">
                  {trainingMapsList.length}
                </span>
              )}
            </button>

            <ShareLinkButton target={{ type: 'training_missions' }} label="Share" className="h-10" />

            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              disabled={isLoadingTrainingSorties}
              className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-all disabled:opacity-60 cursor-pointer"
            >
              <ArrowClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${
                  isLoadingTrainingSorties ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {/* FILTER & VIEW TOOLBAR */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mr-1 flex items-center gap-1">
            <Funnel className="w-3.5 h-3.5" />
            <span>Status</span>
          </span>
          {(
            [
              { id: 'upcoming', label: `Upcoming (${upcomingCount})` },
              { id: 'all', label: `All (${trainingSortiesList.length})` },
              { id: 'attending', label: `My RSVPs (${attendingCount})` },
              { id: 'completed', label: `Completed (${concludedCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50 shadow-sm'
                  : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search + Map Filter + Layout Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] sm:w-64">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search missions, instructors, aircraft..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <select
            value={selectedMapFilterId}
            onChange={(e) => setSelectedMapFilterId(e.target.value)}
            className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-sky-500"
          >
            <option value="all">All Training Maps</option>
            {trainingMapsList.map((tm) => (
              <option key={tm.id} value={String(tm.id)}>
                {tm.name} {tm.dcsServer ? `(${tm.dcsServer})` : ''}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl bg-stone-950 border border-stone-800 p-0.5">
            <button
              type="button"
              onClick={() => setLayoutMode('list')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                layoutMode === 'list'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <ListBullets className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('calendar')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                layoutMode === 'calendar'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <SquaresFour className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>
        </div>
      </div>

      {/* BODY: LIST OR CALENDAR */}
      {layoutMode === 'list' ? (
        filteredSorties.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-stone-800 bg-stone-900/60 p-12 text-center space-y-3">
            <GraduationCap className="w-12 h-12 text-stone-600 mx-auto" />
            <div className="space-y-1">
              <h2 className="font-display font-bold text-base text-stone-200">
                {isLoadingTrainingSorties
                  ? 'Loading Training Missions...'
                  : 'No Training Missions Match This Filter'}
              </h2>
              <p className="text-xs text-stone-400 max-w-md mx-auto">
                {isLoadingTrainingSorties
                  ? 'Synchronizing scheduled sorties, syllabi, and RSVP rosters from the Member Portal.'
                  : 'Try switching to "All" or clearing your search/map filter to see past or upcoming training missions.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {statusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer"
                >
                  Show All Missions
                </button>
              )}
              {effectiveTrainingPermissions.can_create && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold cursor-pointer"
                >
                  Schedule Training Mission
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4">
            {filteredSorties.map((sortie) => {
              const linkedMapId = resolveLinkedMapId(sortie);
              const linkedMap = linkedMapId
                ? trainingMapsList.find((m) => m.id === linkedMapId)
                : null;
              const relTime = formatRelativeTime(sortie.scheduled_at);

              return (
                <div
                  key={sortie.uid}
                  onClick={() => setActiveSortieId(sortie.id)}
                  className={`rounded-3xl border p-5 shadow-xl flex flex-col justify-between gap-4 transition-all cursor-pointer group ${
                    sortie.is_attending
                      ? 'bg-emerald-950/15 border-emerald-500/40 hover:border-emerald-400'
                      : 'bg-stone-900/90 border-stone-800 hover:border-sky-500/50'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Badges Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sortie.has_aar ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            AAR Filed
                          </span>
                        ) : sortie.is_concluded ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-stone-800 text-stone-400 border border-stone-700">
                            Concluded
                          </span>
                        ) : sortie.is_signup_open ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            Sign-up Open
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-red-500/20 text-red-300 border border-red-500/40">
                            Cut-off Passed
                          </span>
                        )}

                        {sortie.is_attending && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            ✓ Attending{sortie.my_rsvp?.airframe_abbreviation ? ` • ${sortie.my_rsvp.airframe_abbreviation}` : ''}
                          </span>
                        )}
                      </div>

                      {relTime && (
                        <span className="text-[11px] font-mono text-stone-400">{relTime}</span>
                      )}
                    </div>

                    {/* Title & Instructor */}
                    <div>
                      <h3 className="font-display font-bold text-base text-stone-100 group-hover:text-sky-300 transition-colors leading-snug">
                        {sortie.name}
                      </h3>
                      <p className="text-xs text-stone-400 mt-0.5">
                        Instructor:{' '}
                        <span className="text-stone-200 font-medium">
                          {sortie.trainer_name || 'S3 Staff'}
                        </span>
                      </p>
                    </div>

                    {/* Schedule / Theatre / Server / Training Map */}
                    <div className="space-y-1.5 text-xs text-stone-300">
                      <div className="flex items-center gap-1.5 font-mono">
                        <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">
                          {formatFullDateTime(sortie.scheduled_at)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {sortie.theatre && (
                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-300 inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-amber-400" />
                            {sortie.theatre}
                          </span>
                        )}
                        {sortie.server && (
                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-sky-300 inline-flex items-center gap-1">
                            <Radio className="w-3 h-3 text-sky-400" />
                            {sortie.server}
                          </span>
                        )}
                        {(linkedMap || sortie.training_map_name) && (
                          <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-semibold inline-flex items-center gap-1">
                            <MapTrifold className="w-3 h-3" />
                            {linkedMap?.name || sortie.training_map_name}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Notes Preview */}
                    {sortie.notes && (
                      <p className="text-xs text-stone-400 line-clamp-2 leading-relaxed">
                        {sortie.notes}
                      </p>
                    )}

                    {/* Attendees Preview */}
                    {sortie.attendees.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {sortie.attendees.slice(0, 4).map((att, idx) => (
                          <span
                            key={`${att.callsign}-${idx}`}
                            className="px-2 py-0.5 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-300 truncate max-w-[160px]"
                          >
                            {att.callsign}
                            {att.airframe_abbreviation ? ` (${att.airframe_abbreviation})` : ''}
                          </span>
                        ))}
                        {sortie.attendees.length > 4 && (
                          <span className="text-[11px] text-stone-500 font-medium">
                            +{sortie.attendees.length - 4} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="pt-3 border-t border-stone-800/80 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-stone-400 flex items-center gap-1.5 tabular-nums">
                      <Users className="w-3.5 h-3.5 text-stone-500" />
                      <span>
                        {sortie.attendee_count} Pilot{sortie.attendee_count === 1 ? '' : 's'}
                      </span>
                    </span>

                    <div className="flex items-center gap-2">
                      {linkedMapId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openTrainingMap(linkedMapId);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <MapTrifold className="w-3.5 h-3.5" />
                          <span>Map</span>
                        </button>
                      )}
                      <span className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 group-hover:border-amber-500/40 text-xs font-semibold text-amber-300">
                        Inspect &amp; RSVP &rarr;
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* ==================== MONTHLY CALENDAR GRID ==================== */
        <div className="rounded-3xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-xl">
          <div className="px-4 py-3 bg-stone-950/80 border-b border-stone-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarBlank className="w-4 h-4 text-sky-400" />
              <h2 className="font-display font-bold text-sm sm:text-base text-stone-100">
                {MONTH_NAMES[currentMonth - 1]} {currentYear}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                aria-label="Previous month"
              >
                <CaretLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const today = new Date();
                  setCurrentYear(today.getFullYear());
                  setCurrentMonth(today.getMonth() + 1);
                }}
                className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                aria-label="Next month"
              >
                <CaretRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-stone-800 bg-stone-950/50">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-2 text-center text-[11px] font-bold uppercase tracking-wider text-stone-400"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="divide-y divide-stone-800/80">
            {calendarWeeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-cols-7 divide-x divide-stone-800/80">
                {week.map((cell) => (
                  <div
                    key={cell.dateKey}
                    className={`min-h-[115px] p-2 flex flex-col gap-1.5 ${
                      cell.isCurrentMonth ? 'bg-stone-900/40' : 'bg-stone-950/60 opacity-60'
                    } ${cell.isToday ? 'ring-1 ring-inset ring-sky-500/60 bg-sky-950/10' : ''}`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-mono font-bold ${
                          cell.isToday
                            ? 'px-1.5 py-0.5 rounded bg-sky-500 text-stone-950'
                            : cell.isCurrentMonth
                              ? 'text-stone-300'
                              : 'text-stone-600'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {cell.events.length > 0 && (
                        <span className="text-[10px] font-mono text-stone-500">
                          {cell.events.length}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 overflow-y-auto max-h-[120px]">
                      {cell.events.map((ev) => (
                        <button
                          key={ev.uid}
                          type="button"
                          onClick={() => setActiveSortieId(ev.id)}
                          className={`w-full text-left p-1.5 rounded-lg border text-[11px] transition-all cursor-pointer ${
                            ev.is_attending
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:border-emerald-400'
                              : ev.is_concluded
                                ? 'bg-stone-950/80 border-stone-800 text-stone-400 hover:border-stone-700'
                                : 'bg-sky-500/15 border-sky-500/35 text-sky-200 hover:border-sky-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-mono text-[10px] opacity-85">
                            <span>{formatLocalTime(ev.scheduled_at)}</span>
                            <span>{ev.attendee_count}p</span>
                          </div>
                          <div className="font-semibold truncate mt-0.5">{ev.name}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TRAINING MISSION DETAIL & RSVP MODAL ==================== */}
      {selectedSortie &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 !m-0 w-screen h-screen z-[1400] flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-md animate-in fade-in duration-150"
            onClick={handleCloseDetailModal}
          >
            <div
              className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-3xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="p-5 sm:p-6 bg-stone-950/90 border-b border-stone-800 flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border bg-sky-500/20 text-sky-300 border-sky-500/40">
                      <GraduationCap className="w-3 h-3" />
                      <span>S3 Training</span>
                    </span>

                    {selectedSortie.has_aar ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        AAR Filed
                      </span>
                    ) : selectedSortie.is_concluded ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-stone-800 text-stone-400 border border-stone-700">
                        Concluded
                      </span>
                    ) : selectedSortie.is_signup_open ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        Sign-up Open
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-red-500/20 text-red-300 border border-red-500/40">
                        Sign-up Cut-off Passed
                      </span>
                    )}

                    {selectedSortie.is_attending && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        ✓ Attending
                      </span>
                    )}
                  </div>

                  <h2 className="font-display font-bold text-xl sm:text-2xl text-stone-100 leading-tight">
                    {selectedSortie.name}
                  </h2>
                  <p className="text-xs text-stone-400">
                    Lead Instructor:{' '}
                    <span className="text-stone-200 font-medium">
                      {selectedSortie.trainer_name || 'S3 Staff'}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <ShareLinkButton
                    target={{ type: 'training_missions', sortieId: selectedSortie.id }}
                    label="Share"
                    size="sm"
                  />

                  {selectedSortie.can_edit && (
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedSortie)}
                      title="Edit Training Mission"
                      className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
                    >
                      <PencilSimple className="w-4 h-4" />
                    </button>
                  )}

                  {selectedSortie.can_delete && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteId((prev) =>
                          prev === selectedSortie.id ? null : selectedSortie.id
                        )
                      }
                      title="Delete Training Mission"
                      className="p-2 rounded-xl bg-stone-900 hover:bg-red-500/20 border border-stone-800 hover:border-red-500/40 text-stone-400 hover:text-red-300 transition-colors cursor-pointer"
                    >
                      <Trash className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCloseDetailModal}
                    className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                {/* Delete confirmation bar */}
                {confirmDeleteId === selectedSortie.id && (
                  <div className="p-3.5 rounded-2xl bg-red-950/40 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <span className="text-red-200 font-medium">
                      Delete <strong>{selectedSortie.name}</strong>? This removes the sortie and updates Discord.
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDeleteSortie(selectedSortie.id)}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Linked Training Map Callout Bar */}
                {(() => {
                  const linkedMapId = resolveLinkedMapId(selectedSortie);
                  if (!linkedMapId) return null;
                  const linkedMap = trainingMapsList.find((m) => m.id === linkedMapId);
                  return (
                    <div className="p-4 rounded-2xl bg-sky-950/30 border border-sky-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                          Linked Training Server &amp; Map
                        </div>
                        <div className="font-display font-bold text-sm text-stone-100 truncate">
                          {linkedMap?.name || selectedSortie.training_map_name}
                        </div>
                        <div className="text-xs text-stone-400 flex flex-wrap items-center gap-2">
                          {(linkedMap?.theatre || selectedSortie.training_map_theatre) && (
                            <span>
                              {linkedMap?.theatre || selectedSortie.training_map_theatre}
                            </span>
                          )}
                          {(linkedMap?.dcsServer || selectedSortie.training_map_dcs_server) && (
                            <span className="text-sky-300 font-semibold">
                              &bull; {linkedMap?.dcsServer || selectedSortie.training_map_dcs_server}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleCloseDetailModal();
                          openTrainingMap(linkedMapId);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                      >
                        <MapTrifold weight="duotone" className="w-4 h-4" />
                        <span>Open Training Map &amp; Flight Planner</span>
                      </button>
                    </div>
                  );
                })()}

                {/* Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Scheduled Date &amp; Time
                    </div>
                    <div className="text-xs font-mono text-stone-100">
                      {formatFullDateTime(selectedSortie.scheduled_at)}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Sign-up Cut-off
                    </div>
                    <div className="text-xs font-mono text-stone-100">
                      {selectedSortie.signup_cutoff_at
                        ? formatFullDateTime(selectedSortie.signup_cutoff_at)
                        : 'No cut-off deadline'}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Theatre / Map
                    </div>
                    <div className="text-xs text-stone-100">
                      {selectedSortie.theatre || selectedSortie.training_map_theatre || 'Not specified'}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Server / Comms / Preset
                    </div>
                    <div className="text-xs text-sky-300 font-medium">
                      {selectedSortie.server || selectedSortie.training_map_dcs_server || 'Standard S3 Comms'}
                    </div>
                  </div>
                </div>

                {/* Syllabus & Briefing Notes */}
                {(selectedSortie.notes_html || selectedSortie.notes) && (
                  <div className="p-4 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
                      <Note className="w-4 h-4" />
                      <span>Syllabus &amp; Briefing Notes</span>
                    </div>
                    {selectedSortie.notes_html ? (
                      <div
                        className="prose prose-invert prose-xs max-w-none text-stone-300 leading-relaxed"
                        dangerouslySetInnerHTML={{ __html: selectedSortie.notes_html }}
                      />
                    ) : (
                      <p className="text-xs text-stone-300 whitespace-pre-line leading-relaxed">
                        {selectedSortie.notes}
                      </p>
                    )}
                  </div>
                )}

                {/* RSVP PANEL */}
                {!selectedSortie.is_concluded && (
                  <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-800/80">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-sky-400" />
                        <h3 className="font-display font-bold text-sm text-stone-100">
                          {selectedSortie.is_attending
                            ? 'Manage My Training RSVP'
                            : 'RSVP for This Training Mission'}
                        </h3>
                      </div>
                      {!selectedSortie.is_signup_open && !selectedSortie.is_attending && (
                        <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/30 text-[11px] font-semibold flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          <span>Cut-off Passed</span>
                        </span>
                      )}
                    </div>

                    {rsvpFeedback && (
                      <div
                        className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                          rsvpFeedback.type === 'success'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-red-500/15 text-red-300 border border-red-500/30'
                        }`}
                      >
                        {rsvpFeedback.type === 'success' ? (
                          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
                        )}
                        <span>{rsvpFeedback.message}</span>
                      </div>
                    )}

                    {!hasBasicMembership || selectedSortie.can_rsvp_training === false ? (
                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-center gap-2">
                        <ShieldWarning className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>
                          {selectedSortie.rsvp_ineligibility_reason ||
                            'Community Member or CORE Member role is required to RSVP for Training Missions.'}
                        </span>
                      </div>
                    ) : (
                      <>
                        {selectedSortie.is_signup_open && (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                                  Aircraft
                                </label>
                                <select
                                  value={rsvpAirframeId}
                                  onChange={(e) => handleAirframeChange(e.target.value)}
                                  className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-sky-500"
                                >
                                  <option value="">Select Airframe...</option>
                                  {availableAirframes.map((af) => (
                                    <option key={af.id} value={af.id}>
                                      {af.abbreviation ? `${af.abbreviation} — ` : ''}
                                      {af.name}
                                      {af.status === 'in_training' ? ' (In Training)' : ''}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                                  Training Role
                                </label>
                                <select
                                  value={rsvpRole}
                                  onChange={(e) => setRsvpRole(e.target.value)}
                                  className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-sky-500"
                                >
                                  {availableRolesForSelectedAirframe.length === 0 ? (
                                    <option value="">Select airframe first</option>
                                  ) : (
                                    availableRolesForSelectedAirframe.map((r) => (
                                      <option key={r.value} value={r.value}>
                                        {r.label}
                                      </option>
                                    ))
                                  )}
                                </select>
                              </div>
                            </div>

                            {/* Flight Callsign Selector */}
                            <div className="p-3 rounded-xl bg-stone-900/80 border border-stone-800 space-y-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mr-1">
                                  Callsign Base:
                                </span>
                                {authorizedCallsignsForSelectedAirframe.map((opt) => {
                                  const isSel =
                                    parsedRsvpCallsign.prefix.toLowerCase() ===
                                    opt.callsign.toLowerCase();
                                  return (
                                    <button
                                      key={opt.callsign}
                                      type="button"
                                      onClick={() =>
                                        setRsvpCallsign(
                                          computeNextAvailableCallsign(
                                            opt.callsign,
                                            selectedSortie.attendees || [],
                                            discordId
                                          )
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                                        isSel
                                          ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                                          : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
                                      }`}
                                    >
                                      {opt.callsign}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div className="space-y-1">
                                  <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-400">
                                    Flight &amp; Position
                                  </label>
                                  <select
                                    value={`${parsedRsvpCallsign.flight}-${parsedRsvpCallsign.pos}`}
                                    onChange={(e) => {
                                      const [fStr, pStr] = e.target.value.split('-');
                                      setRsvpCallsign(
                                        `${parsedRsvpCallsign.prefix || 'Overlord'} ${Number(fStr) || 1}-${Number(pStr) || 1}`
                                      );
                                    }}
                                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500"
                                  >
                                    {[1, 2, 3, 4].map((fNum) => (
                                      <optgroup
                                        key={`tf-${fNum}`}
                                        label={`${parsedRsvpCallsign.prefix || 'Flight'} ${fNum}`}
                                      >
                                        {[1, 2, 3, 4].map((pNum) => {
                                          const slotKey = `${fNum}-${pNum}`;
                                          const takenBy =
                                            takenSlotsForCurrentPrefix.get(slotKey);
                                          return (
                                            <option key={slotKey} value={slotKey}>
                                              {parsedRsvpCallsign.prefix} {slotKey}
                                              {takenBy ? ` — Taken: ${takenBy}` : ''}
                                            </option>
                                          );
                                        })}
                                      </optgroup>
                                    ))}
                                  </select>
                                </div>

                                <div className="space-y-1">
                                  <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-400">
                                    Assigned Callsign (Editable)
                                  </label>
                                  <input
                                    type="text"
                                    value={rsvpCallsign}
                                    onChange={(e) => setRsvpCallsign(e.target.value)}
                                    maxLength={64}
                                    placeholder="e.g. Logan 1-1"
                                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-amber-500/40 text-xs font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                                Training Objectives / Remarks (Optional)
                              </label>
                              <input
                                type="text"
                                value={rsvpNotes}
                                onChange={(e) => setRsvpNotes(e.target.value)}
                                maxLength={500}
                                placeholder="e.g. Working on Case I traps, AAR proficiency, or checkride prep..."
                                className="w-full px-3.5 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-sky-500"
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                          {selectedSortie.is_attending && (
                            <button
                              type="button"
                              disabled={isSubmittingRsvp}
                              onClick={() => void handleSubmitRsvp('cancel')}
                              className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-semibold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" />
                              <span>Cancel RSVP</span>
                            </button>
                          )}

                          {selectedSortie.is_signup_open && (
                            <button
                              type="button"
                              disabled={
                                isSubmittingRsvp ||
                                !rsvpAirframeId ||
                                !rsvpRole ||
                                availableRolesForSelectedAirframe.length === 0
                              }
                              onClick={() => void handleSubmitRsvp('attend')}
                              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle weight="bold" className="w-4 h-4" />
                              <span>
                                {isSubmittingRsvp
                                  ? 'Saving RSVP...'
                                  : selectedSortie.is_attending
                                    ? 'Update RSVP'
                                    : 'Confirm RSVP'}
                              </span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* DEBRIEF / AAR SUMMARY */}
                {selectedSortie.has_aar && (
                  <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/35 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                          After Action Report &amp; Debrief
                        </span>
                        {selectedSortie.attendees.some((a) => a.is_augmentee) && (
                          <span className="px-2 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 text-[11px] font-semibold">
                            {selectedSortie.attendees.filter((a) => a.is_augmentee).length}{' '}
                            Augmentee
                            {selectedSortie.attendees.filter((a) => a.is_augmentee).length === 1
                              ? ''
                              : 's'}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono text-emerald-400 tabular-nums">
                        {
                          selectedSortie.attendees.filter((a) => a.is_present === true)
                            .length
                        }{' '}
                        Attended (+100 XP)
                      </span>
                    </div>
                    {selectedSortie.aar_notes ? (
                      <p className="text-xs text-stone-200 whitespace-pre-line leading-relaxed">
                        {selectedSortie.aar_notes}
                      </p>
                    ) : (
                      <p className="text-xs text-stone-400 italic">
                        Sortie marked concluded with no written debrief notes.
                      </p>
                    )}
                  </div>
                )}

                {/* INSTRUCTOR COMPLETION & ATTENDANCE PANEL */}
                {selectedSortie.can_complete && (
                  <SortieAarWorkbench
                    event={selectedSortie}
                    collapsible
                    onCompleted={async (updatedEvent) => {
                      if (updatedEvent) {
                        setDetailEvent(updatedEvent);
                      }
                      await Promise.all([
                        refreshTrainingSorties(),
                        refreshTrainingMaps(),
                        syncCalendarEvents(),
                        syncMemberPortal(),
                      ]);
                    }}
                  />
                )}

                {/* REGISTERED ATTENDEE ROSTER */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm text-stone-100 flex items-center gap-2">
                      <Users className="w-4 h-4 text-sky-400" />
                      <span>Registered Training Roster ({selectedSortie.attendee_count})</span>
                    </h3>
                  </div>

                  {selectedSortie.attendees.length === 0 ? (
                    <div className="p-5 rounded-2xl bg-stone-950/60 border border-stone-800 text-center text-xs text-stone-400">
                      No pilots or students have signed up yet.
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-stone-950/80 border border-stone-800 divide-y divide-stone-800/70 overflow-hidden">
                      {[...selectedSortie.attendees]
                        .sort((a, b) =>
                          compareFlightCallsigns(
                            a.flight_callsign ||
                              (a.id ? resolvedAttendeeCallsigns.get(a.id) : null),
                            b.flight_callsign ||
                              (b.id ? resolvedAttendeeCallsigns.get(b.id) : null),
                            a.role,
                            b.role,
                            a.callsign,
                            b.callsign
                          )
                        )
                        .map((att, idx) => {
                        const cs =
                          att.flight_callsign ||
                          (att.id ? resolvedAttendeeCallsigns.get(att.id) : undefined);
                        const isAbsent = selectedSortie.has_aar && att.is_present === false;
                        return (
                          <div
                            key={`${att.callsign}-${idx}`}
                            className={`px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                              isAbsent ? 'opacity-65' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <AirplaneTilt className="w-4 h-4 text-stone-400 shrink-0" />
                              {(cs || selectedSortie.can_manage_callsigns) && (
                                <AttendeeCallsignControl
                                  eventType="training"
                                  sortieId={selectedSortie.id}
                                  attendeeId={att.id}
                                  pilotName={att.callsign}
                                  currentCallsign={cs}
                                  canManage={Boolean(selectedSortie.can_manage_callsigns)}
                                  isAbsent={isAbsent}
                                  onSaved={async (newCallsign, updatedEvent) => {
                                    if (updatedEvent) {
                                      setDetailEvent(updatedEvent);
                                    } else {
                                      setDetailEvent((prev) =>
                                        prev && prev.id === selectedSortie.id
                                          ? {
                                              ...prev,
                                              attendees: prev.attendees.map((row) =>
                                                row.id === att.id
                                                  ? { ...row, flight_callsign: newCallsign }
                                                  : row
                                              ),
                                            }
                                          : prev
                                      );
                                    }
                                    await Promise.all([
                                      refreshTrainingSorties(),
                                      syncCalendarEvents(),
                                    ]);
                                  }}
                                />
                              )}
                              <span
                                className={`font-display font-semibold ${
                                  isAbsent ? 'line-through text-stone-500' : 'text-stone-100'
                                }`}
                              >
                                {att.callsign}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${getRoleBadgeStyle(
                                  att.role
                                )}`}
                              >
                                {att.role_label}
                              </span>
                              {att.squadron_abbreviation && (
                                <span className="text-[11px] text-stone-500">
                                  {att.squadron_abbreviation}
                                </span>
                              )}
                              {att.is_augmentee && <AugmenteeBadge />}
                              {selectedSortie.has_aar && (
                                att.is_present === false ? (
                                  <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px] font-semibold">
                                    Absent
                                  </span>
                                ) : att.xp_awarded ? (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-mono font-bold">
                                    +100 XP
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
                                    Attended
                                  </span>
                                )
                              )}
                            </div>

                            <div className="flex items-center gap-2.5">
                              {att.notes && (
                                <span className="text-xs text-stone-400 italic truncate max-w-xs">
                                  &ldquo;{att.notes}&rdquo;
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] font-medium text-amber-300">
                                {att.airframe_name || att.airframe_abbreviation || 'TBD'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-4 sm:px-6 bg-stone-950 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedSortie.discord_event_url && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(selectedSortie.discord_event_url!)}
                      className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <DiscordLogo className="w-4 h-4" />
                      <span>Discord Event</span>
                      <ArrowSquareOut className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {selectedSortie.discord_thread_url && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(selectedSortie.discord_thread_url!)}
                      className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <DiscordLogo className="w-4 h-4" />
                      <span>Briefing Thread</span>
                      <ArrowSquareOut className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {selectedSortie.aar_discord_url && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(selectedSortie.aar_discord_url!)}
                      className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <DiscordLogo className="w-4 h-4" />
                      <span>Discord AAR</span>
                      <ArrowSquareOut className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {selectedSortie.portal_url && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(selectedSortie.portal_url!)}
                      className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Open in Portal</span>
                      <ArrowSquareOut className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCloseDetailModal}
                  className="px-4 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ==================== CREATE / EDIT TRAINING MISSION MODAL ==================== */}
      {editorMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 !m-0 w-screen h-screen z-[1450] flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-md"
            onClick={() => setEditorMode(null)}
          >
            <form
              onSubmit={(e) => void handleSaveEditor(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden"
            >
              <div className="p-5 bg-stone-950/90 border-b border-stone-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-amber-400" />
                  <h2 className="font-display font-bold text-lg text-stone-100">
                    {editorMode === 'create'
                      ? 'Schedule Training Mission'
                      : 'Edit Training Mission'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorMode(null)}
                  className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                {formError && (
                  <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 flex items-center gap-2">
                    <WarningCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Mission Name / Objective *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={255}
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g. Case I Carrier Quals, BFM Practice, Radar Clinic"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Training Map / Server
                    </label>
                    <select
                      value={formTrainingMapId}
                      onChange={(e) => handleEditorMapChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    >
                      <option value="">— No Linked Training Map —</option>
                      {trainingMapsList.map((tm) => (
                        <option key={tm.id} value={String(tm.id)}>
                          {tm.name} {tm.dcsServer ? `(${tm.dcsServer})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Theatre / Map
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={formTheatre}
                      onChange={(e) => setFormTheatre(e.target.value)}
                      placeholder="e.g. Caucasus, Nevada, Syria, Marianas"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Server / Comms / Preset
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={formServer}
                      onChange={(e) => setFormServer(e.target.value)}
                      placeholder="e.g. GTFO | TN1 / SRS 251.000"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Scheduled Date &amp; Time (Local) *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={formScheduledAt}
                      onChange={(e) => setFormScheduledAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={formEnableCutoff}
                        onChange={(e) => setFormEnableCutoff(e.target.checked)}
                        className="accent-amber-500 rounded"
                      />
                      <span>Enable Sign-up Cut-off</span>
                    </label>
                    {formEnableCutoff && (
                      <input
                        type="datetime-local"
                        value={formCutoffAt}
                        onChange={(e) => setFormCutoffAt(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                    )}
                  </div>

                  <div className="sm:col-span-2 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        Discord Ping Targets (Optional)
                      </label>
                      <span className="text-[11px] text-stone-500">
                        {formPingTargets.length === 0
                          ? 'Default: no pings'
                          : `${formPingTargets.length} selected`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        {
                          key: 'member',
                          label: 'Member',
                          subtitle: '@Member • Community & CORE',
                          icon: Users,
                        },
                        {
                          key: 'core',
                          label: 'CORE',
                          subtitle: '@CORE • CORE Group',
                          icon: ShieldCheck,
                        },
                      ].map((group) => {
                        const isSelected = formPingTargets.includes(group.key);
                        const isLocked = editorMode === 'edit' && formPingedTargets.includes(group.key);
                        const IconComp = group.icon;

                        return (
                          <button
                            key={group.key}
                            type="button"
                            disabled={isLocked}
                            onClick={() => togglePingTarget(group.key)}
                            className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                              isSelected
                                ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                                : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                            } ${isLocked ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-stone-900 text-stone-400'
                              }`}
                            >
                              <IconComp className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold truncate">{group.label}</span>
                                {isLocked && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-300">
                                    Pinged
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-stone-400 truncate">{group.subtitle}</p>
                            </div>
                            {isSelected && (
                              <CheckCircle className="w-4 h-4 text-amber-400 shrink-0" weight="fill" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {availablePingSquadrons.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          Individual Squadrons
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {availablePingSquadrons.map((sq) => {
                            const targetKey = `squadron:${sq.id}`;
                            const isSelected = formPingTargets.includes(targetKey);
                            const isLocked =
                              editorMode === 'edit' && formPingedTargets.includes(targetKey);
                            const primaryLabel = sq.abbreviation || sq.name;
                            const secondaryLabel =
                              sq.abbreviation && sq.abbreviation !== sq.name
                                ? sq.name
                                : sq.nickname || '';

                            return (
                              <button
                                key={sq.id}
                                type="button"
                                disabled={isLocked}
                                onClick={() => togglePingTarget(targetKey)}
                                title={sq.name}
                                className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-colors ${
                                  isSelected
                                    ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                                    : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                                } ${isLocked ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                              >
                                {sq.emblemUrl ? (
                                  <img
                                    src={sq.emblemUrl}
                                    alt={sq.name}
                                    className="w-8 h-8 object-contain shrink-0 rounded-md"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-md bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0 text-[10px] font-bold text-stone-400">
                                    {(sq.abbreviation || sq.name.slice(0, 3)).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1">
                                    <span className="text-[11px] font-semibold truncate">
                                      {primaryLabel}
                                    </span>
                                    {isLocked && (
                                      <span className="px-1 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-medium text-emerald-300 shrink-0">
                                        Pinged
                                      </span>
                                    )}
                                  </div>
                                  {secondaryLabel && (
                                    <p className="text-[10px] text-stone-400 truncate">
                                      {secondaryLabel}
                                    </p>
                                  )}
                                </div>
                                {isSelected && (
                                  <CheckCircle
                                    className="w-3.5 h-3.5 text-amber-400 shrink-0"
                                    weight="fill"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-stone-500">
                      {editorMode === 'edit'
                        ? 'Already-pinged groups stay locked. Check additional groups or squadrons and save to ping them in the Discord thread.'
                        : 'Leave unchecked to post quietly, or select Member, CORE, and/or individual squadrons to ping on Discord.'}
                    </p>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Syllabus, Objectives &amp; Briefing Notes
                    </label>
                    <textarea
                      rows={5}
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="Topics covered, prerequisites, checkride criteria, required loadouts..."
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              <div className="p-4 sm:px-6 bg-stone-950 border-t border-stone-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditorMode(null)}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {isSavingForm
                    ? 'Saving...'
                    : editorMode === 'create'
                      ? 'Schedule Mission'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
