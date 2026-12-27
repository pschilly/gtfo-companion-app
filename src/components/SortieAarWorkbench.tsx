import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowClockwise,
  CaretDown,
  CaretUp,
  CheckCircle,
  GraduationCap,
  MagnifyingGlass,
  Plus,
  Sword,
  Trash,
  UserPlus,
  Users,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { MarkdownEditor } from './MarkdownEditor';
import { useApp } from '../context/AppContext';
import { AirframeCatalogItem, fetchAirframesCatalog } from '../services/airframeService';
import { submitCalendarEventComplete } from '../services/calendarService';
import {
  fetchCampaignUnitCatalog,
  previewSortieTelemetry,
} from '../services/campaignCrudService';
import {
  CalendarAugmenteeSubmission,
  CalendarEventAttendee,
  CalendarEventItem,
  DcsUnitCatalogItem,
  IntelObservationInput,
  SortieMunitionInput,
  SubmitCalendarCompletePayload,
  TaskForceMember,
} from '../types';
import {
  IntelObservationEditor,
  IntelObservationEditorHandle,
} from '../views/campaigns/components/IntelObservationEditor';

const SUPPORT_ROLE_VALUES = new Set(['game_master', 'gm', 'jtac', 'atc', 'gci']);

interface RoleChoice {
  value: string;
  label: string;
}

const CAMPAIGN_AUGMENTEE_ROLES: RoleChoice[] = [
  { value: 'pilot', label: 'Pilot' },
  { value: 'crew', label: 'Crew / WSO / RIO' },
  { value: 'game_master', label: 'Game Master' },
  { value: 'jtac', label: 'JTAC' },
  { value: 'atc', label: 'ATC' },
  { value: 'gci', label: 'GCI' },
];

const TRAINING_AUGMENTEE_ROLES: RoleChoice[] = [
  { value: 'pilot', label: 'Pilot' },
  { value: 'crew', label: 'Crew / WSO / RIO' },
  { value: 'student', label: 'Student' },
  { value: 'instructor', label: 'Instructor' },
  { value: 'game_master', label: 'Game Master' },
  { value: 'jtac', label: 'JTAC' },
  { value: 'atc', label: 'ATC' },
  { value: 'gci', label: 'GCI' },
];

interface StagedAugmentee {
  localId: string;
  member: TaskForceMember;
  role: string;
  roleLabel: string;
  isOpfor: boolean;
  airframeId: number | '';
  airframeLabel: string | null;
  flightCallsign: string;
}

export interface AugmenteeBadgeProps {
  size?: 'xs' | 'sm';
  className?: string;
}

export const AugmenteeBadge: React.FC<AugmenteeBadgeProps> = ({
  size = 'xs',
  className = '',
}) => {
  return (
    <span
      title="Last-minute augmentee fill-in"
      className={`inline-flex items-center gap-1 rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 font-semibold uppercase tracking-wide shrink-0 ${
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-0.2 text-[11px]'
      } ${className}`}
    >
      <UserPlus className="w-3 h-3 text-violet-300 shrink-0" />
      <span>Augmentee</span>
    </span>
  );
};

function matchMemberPrimaryAirframe(
  member: TaskForceMember,
  catalog: AirframeCatalogItem[]
): number | '' {
  if (!catalog.length) return '';
  const primary = (member.primaryAirframe || '').trim().toLowerCase();
  const primaryAbbr = (member.primaryAirframeAbbreviation || '').trim().toLowerCase();
  if (!primary && !primaryAbbr) return '';

  const exact = catalog.find(
    (af) =>
      (primary && af.name.toLowerCase() === primary) ||
      (primaryAbbr && af.abbreviation.toLowerCase() === primaryAbbr)
  );
  if (exact) return exact.id;

  if (primary) {
    const partial = catalog.find(
      (af) =>
        af.name.toLowerCase().includes(primary) ||
        primary.includes(af.name.toLowerCase())
    );
    if (partial) return partial.id;
  }

  return '';
}

function buildInitialAttendance(event: CalendarEventItem): Record<number, boolean> {
  const next: Record<number, boolean> = {};
  (event.attendees || []).forEach((att: CalendarEventAttendee) => {
    if (att.id) {
      next[att.id] = event.is_concluded
        ? Boolean(att.is_present)
        : att.is_present !== false;
    }
  });
  return next;
}

export interface SortieAarWorkbenchProps {
  event: CalendarEventItem;
  collapsible?: boolean;
  onCompleted?: (updatedEvent?: CalendarEventItem, message?: string) => Promise<void> | void;
}

export const SortieAarWorkbench: React.FC<SortieAarWorkbenchProps> = ({
  event,
  collapsible = false,
  onCompleted,
}) => {
  const {
    settings,
    userSession,
    memberProfile,
    taskForceRoster,
    refreshTaskforceData,
    addLog,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;
  const discordId = userSession?.id || memberProfile.discordId || '';

  const isCampaign = event.type === 'campaign';
  const xpAmount = isCampaign ? 500 : 100;
  const roleChoices = isCampaign ? CAMPAIGN_AUGMENTEE_ROLES : TRAINING_AUGMENTEE_ROLES;

  const [isExpanded, setIsExpanded] = useState(!collapsible);
  const [aarNotes, setAarNotes] = useState(event.aar_notes || '');
  const [ourLosses, setOurLosses] = useState(event.our_losses || '');
  const [enemyLosses, setEnemyLosses] = useState(event.enemy_losses || '');
  const [attendance, setAttendance] = useState<Record<number, boolean>>(() =>
    buildInitialAttendance(event)
  );

  const [airframesCatalog, setAirframesCatalog] = useState<AirframeCatalogItem[]>([]);
  const [isLoadingAirframes, setIsLoadingAirframes] = useState(false);
  const hasFetchedAirframesRef = useRef(false);
  const hasRequestedRosterRef = useRef(false);

  // Augmentee staging state
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [isMemberDropdownOpen, setIsMemberDropdownOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<TaskForceMember | null>(null);
  const [stagedRole, setStagedRole] = useState<string>('pilot');
  const [stagedIsOpfor, setStagedIsOpfor] = useState<boolean>(false);
  const [stagedAirframeId, setStagedAirframeId] = useState<number | ''>('');
  const [stagedCallsign, setStagedCallsign] = useState<string>('');
  const [pendingAugmentees, setPendingAugmentees] = useState<StagedAugmentee[]>([]);
  const memberPickerRef = useRef<HTMLDivElement | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [observations, setObservations] = useState<IntelObservationInput[]>([]);
  const [munitions, setMunitions] = useState<SortieMunitionInput[]>([]);
  const [unitCatalog, setUnitCatalog] = useState<DcsUnitCatalogItem[]>([]);
  const obsEditorRef = useRef<IntelObservationEditorHandle | null>(null);
  const [isSyncingTelemetry, setIsSyncingTelemetry] = useState(false);
  const [telemetrySummary, setTelemetrySummary] = useState<string | null>(null);
  const [telemetryWarnings, setTelemetryWarnings] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isCampaign || !event.campaign_id) return;
    let active = true;
    fetchCampaignUnitCatalog(baseUrl, event.campaign_id, undefined, authToken)
      .then((res) => {
        if (active && res.units) setUnitCatalog(res.units);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [isCampaign, event.campaign_id, baseUrl, authToken]);

  // Reset transient feedback & hydrate existing observations/munitions when switching events
  useEffect(() => {
    setFeedback(null);
    setObservations(
      (event.observations || []).map((o) => ({
        id: o.id,
        unit_name: o.unitName,
        dcs_entity: o.dcsEntity ?? null,
        affiliation: o.affiliation,
        category: o.category,
        status: o.status,
        quantity: o.quantity,
        quantity_qualifier: o.quantityQualifier || 'exact',
        confidence: o.confidence,
        weapon: o.weapon ?? null,
        sector_label: o.sectorLabel ?? null,
        lat: o.lat ?? null,
        lng: o.lng ?? null,
        observed_at: o.observedAt ?? null,
        source: (o.source === 'dcs_bot' || o.source === 'ai_draft' ? o.source : 'manual'),
        external_event_id: o.externalEventId ?? null,
        reported_by_user_id: o.reportedByUserId ?? null,
        is_pvp: Boolean(o.isPvp),
        is_teamkill: Boolean(o.isTeamkill),
        notes: o.notes ?? null,
      }))
    );
    setMunitions(
      (event.munitions || []).map((m) => ({
        user_id: m.userId ?? null,
        airframe: m.airframe ?? null,
        weapon_name: m.weaponName,
        shots: m.shots,
        hits: m.hits,
        kills: m.kills,
        source: m.source === 'dcs_bot' ? 'dcs_bot' : 'manual',
      }))
    );
    setTelemetrySummary(null);
    setTelemetryWarnings([]);
    setPendingAugmentees([]);
    setSelectedMember(null);
    setMemberSearchQuery('');
    setIsMemberDropdownOpen(false);
    setStagedRole('pilot');
    setStagedIsOpfor(false);
    setStagedAirframeId('');
    setStagedCallsign('');
  }, [event.uid]);

  // Keep form inputs & attendance synchronized with event data updates
  useEffect(() => {
    setAarNotes(event.aar_notes || '');
    setOurLosses(event.our_losses || '');
    setEnemyLosses(event.enemy_losses || '');
    setAttendance(buildInitialAttendance(event));
  }, [
    event.uid,
    event.aar_notes,
    event.our_losses,
    event.enemy_losses,
    event.is_concluded,
    event.attendees,
  ]);

  // Lazy-load airframes catalog and task force roster when workbench is open
  useEffect(() => {
    if (!isExpanded) return;

    if (taskForceRoster.length === 0 && !hasRequestedRosterRef.current) {
      hasRequestedRosterRef.current = true;
      void refreshTaskforceData();
    }

    if (!hasFetchedAirframesRef.current) {
      hasFetchedAirframesRef.current = true;
      setIsLoadingAirframes(true);
      fetchAirframesCatalog(baseUrl, authToken)
        .then((items) => {
          setAirframesCatalog(items);
        })
        .catch(() => {
          // Non-fatal: airframe remains optional when adding an augmentee
        })
        .finally(() => {
          setIsLoadingAirframes(false);
        });
    }
  }, [isExpanded, taskForceRoster.length, refreshTaskforceData, baseUrl, authToken]);

  // Close roster picker dropdown on outside click
  useEffect(() => {
    if (!isMemberDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        memberPickerRef.current &&
        !memberPickerRef.current.contains(e.target as Node)
      ) {
        setIsMemberDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isMemberDropdownOpen]);

  // Exclude members already on the sortie roster or already staged as augmentees
  const availableRosterMembers = useMemo(() => {
    const takenUserIds = new Set<number>();
    const takenDiscordIds = new Set<string>();

    (event.attendees || []).forEach((att) => {
      if (att.user_id && Number(att.user_id) > 0) {
        takenUserIds.add(Number(att.user_id));
      }
      if (att.discord_id && String(att.discord_id).trim()) {
        takenDiscordIds.add(String(att.discord_id).trim());
      }
    });

    pendingAugmentees.forEach((aug) => {
      if (aug.member.id && Number(aug.member.id) > 0) {
        takenUserIds.add(Number(aug.member.id));
      }
      if (aug.member.discordId && String(aug.member.discordId).trim()) {
        takenDiscordIds.add(String(aug.member.discordId).trim());
      }
    });

    const q = memberSearchQuery.trim().toLowerCase();

    return taskForceRoster
      .filter((member) => {
        if (member.id && takenUserIds.has(Number(member.id))) return false;
        if (member.discordId && takenDiscordIds.has(String(member.discordId).trim())) {
          return false;
        }
        if (!q) return true;
        const hay = `${member.callsign} ${member.name} ${member.squadron || ''} ${member.squadronAbbreviation || ''} ${member.grade || ''} ${member.primaryAirframe || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice()
      .sort((a, b) => a.callsign.localeCompare(b.callsign))
      .slice(0, 15);
  }, [taskForceRoster, event.attendees, pendingAugmentees, memberSearchQuery]);

  const isStagedSupportRole = SUPPORT_ROLE_VALUES.has(stagedRole);

  const handleSelectRosterMember = (member: TaskForceMember) => {
    setSelectedMember(member);
    setMemberSearchQuery('');
    setIsMemberDropdownOpen(false);
    setStagedRole('pilot');
    setStagedIsOpfor(false);
    setStagedAirframeId(matchMemberPrimaryAirframe(member, airframesCatalog));
    setStagedCallsign('');
  };

  const handleRoleChange = (nextRole: string) => {
    setStagedRole(nextRole);
    if (SUPPORT_ROLE_VALUES.has(nextRole)) {
      setStagedAirframeId('');
      setStagedIsOpfor(false);
    } else if (selectedMember && !stagedAirframeId) {
      setStagedAirframeId(matchMemberPrimaryAirframe(selectedMember, airframesCatalog));
    }
  };

  const handleStageAugmentee = () => {
    if (!selectedMember) return;
    const roleChoice = roleChoices.find((r) => r.value === stagedRole);
    const isSupport = SUPPORT_ROLE_VALUES.has(stagedRole);
    const selectedAirframe =
      !isSupport && stagedAirframeId
        ? airframesCatalog.find((af) => af.id === Number(stagedAirframeId)) || null
        : null;

    const staged: StagedAugmentee = {
      localId: `aug-${selectedMember.id}-${Date.now()}`,
      member: selectedMember,
      role: stagedRole,
      roleLabel: roleChoice?.label || 'Pilot',
      isOpfor: isCampaign && !isSupport ? stagedIsOpfor : false,
      airframeId: selectedAirframe ? selectedAirframe.id : '',
      airframeLabel: selectedAirframe
        ? selectedAirframe.abbreviation || selectedAirframe.name
        : null,
      flightCallsign: stagedCallsign.trim(),
    };

    setPendingAugmentees((prev) => [...prev, staged]);
    setSelectedMember(null);
    setMemberSearchQuery('');
    setStagedRole('pilot');
    setStagedIsOpfor(false);
    setStagedAirframeId('');
    setStagedCallsign('');
  };

  const handleRemoveStagedAugmentee = (localId: string) => {
    setPendingAugmentees((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleSyncDcsTelemetry = async () => {
    if (!event.campaign_id) {
      setFeedback({ type: 'error', message: 'This sortie is not linked to a campaign.' });
      return;
    }
    setIsSyncingTelemetry(true);
    setTelemetrySummary(null);
    setTelemetryWarnings([]);
    setFeedback(null);
    try {
      const preview = await previewSortieTelemetry(
        baseUrl,
        event.campaign_id,
        event.id,
        { beforeMinutes: 60, afterMinutes: 300 },
        authToken
      );
      if (!preview.success) {
        setFeedback({
          type: 'error',
          message: preview.error || 'Unable to pull DCS Server Bot telemetry.',
        });
        return;
      }

      const incomingObs: IntelObservationInput[] = (preview.observations || [])
        .filter((o) => o.selected !== false)
        .map((o) => ({
          unit_name: o.unitName,
          dcs_entity: o.dcsEntity ?? null,
          affiliation: o.affiliation,
          category: o.category,
          status: o.status,
          quantity: o.quantity,
          quantity_qualifier: o.quantityQualifier || 'exact',
          confidence: o.confidence,
          weapon: o.weapon ?? null,
          sector_label: o.sectorLabel ?? null,
          observed_at: o.observedAt ?? null,
          source: 'dcs_bot',
          external_event_id: o.externalEventId ?? null,
          reported_by_user_id: o.reportedByUserId ?? null,
          is_pvp: Boolean(o.isPvp),
          is_teamkill: Boolean(o.isTeamkill),
          notes: o.notes ?? null,
        }));

      setObservations((prev) => {
        const existingExtIds = new Set(
          prev.map((r) => r.external_event_id).filter(Boolean) as string[]
        );
        const deduped = incomingObs.filter(
          (r) => !r.external_event_id || !existingExtIds.has(r.external_event_id)
        );
        return [...prev, ...deduped];
      });

      const incomingMun: SortieMunitionInput[] = (preview.munitions || []).map((m) => ({
        user_id: m.userId ?? null,
        airframe: m.airframe ?? null,
        weapon_name: m.weaponName,
        shots: m.shots,
        hits: m.hits,
        kills: m.kills,
        source: 'dcs_bot',
      }));
      setMunitions(incomingMun);

      setTelemetryWarnings(preview.warnings || []);
      setTelemetrySummary(
        `Scanned ${preview.pilotsScanned || 0} pilot(s), matched ${preview.sortiesMatched || 0} DCS sortie(s), staged ${incomingObs.length} kill/loss event(s) and ${incomingMun.length} munition record(s).` +
          (preview.newUnitsRegistered && preview.newUnitsRegistered.length > 0
            ? ` Newly cataloged units: ${preview.newUnitsRegistered.join(', ')}.`
            : '')
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to sync DCS telemetry.',
      });
    } finally {
      setIsSyncingTelemetry(false);
    }
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setFeedback(null);

    const augmenteesPayload: CalendarAugmenteeSubmission[] = pendingAugmentees.map(
      (aug) => ({
        user_id: aug.member.id,
        discord_id: aug.member.discordId ? String(aug.member.discordId) : null,
        airframe_id: aug.airframeId ? Number(aug.airframeId) : null,
        role: aug.role,
        is_opfor: aug.isOpfor,
        flight_callsign: aug.flightCallsign.trim() || null,
        notes: null,
      })
    );

    const finalObservations =
      isCampaign && obsEditorRef.current
        ? obsEditorRef.current.flushDraft()
        : observations;

    const payload: SubmitCalendarCompletePayload = {
      discord_id: discordId,
      notes: aarNotes.trim() || null,
      aar_notes: aarNotes.trim() || null,
      attendance,
      ...(isCampaign
        ? {
            our_losses: ourLosses.trim() || null,
            enemy_losses: enemyLosses.trim() || null,
            observations: finalObservations,
            munitions,
          }
        : {}),
      ...(augmenteesPayload.length > 0 ? { augmentees: augmenteesPayload } : {}),
    };

    try {
      const response = await submitCalendarEventComplete(
        baseUrl,
        event.type,
        event.id,
        payload,
        authToken
      );

      setPendingAugmentees([]);
      setFeedback({
        type: 'success',
        message:
          response.message ||
          (isCampaign
            ? 'Campaign AAR filed and attendance recorded!'
            : 'Training sortie completed and attendance recorded!'),
      });

      addLog(
        'success',
        'PORTAL',
        `[AAR] ${
          response.message ||
          `${isCampaign ? 'Filed campaign AAR' : 'Completed training sortie'} for ${event.name}${
            augmenteesPayload.length > 0
              ? ` (+${augmenteesPayload.length} augmentee${augmenteesPayload.length === 1 ? '' : 's'})`
              : ''
          }.`
        }`
      );

      if (onCompleted) {
        await onCompleted(response.event, response.message);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : `Failed to submit ${isCampaign ? 'campaign AAR' : 'training sortie completion'}.`;
      setFeedback({
        type: 'error',
        message: msg,
      });
      addLog('error', 'PORTAL', `[AAR] ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const titleText = isCampaign
    ? event.is_concluded
      ? 'Edit Campaign AAR & Attendance'
      : 'File Campaign AAR & Record Attendance'
    : event.is_concluded
      ? 'Edit Sortie Debrief & Attendance'
      : 'Complete Sortie & Record Attendance';

  const headerSubtitle = isCampaign
    ? 'Record attendance (+500 XP), add last-minute augmentees, log losses, and publish the Campaign AAR to Discord.'
    : 'Mark attendance (+100 XP), add last-minute augmentees, and publish the training debrief AAR to Discord.';

  const workbenchBody = (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-red-500/15 text-red-300 border border-red-500/30'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Campaign Friendly / Enemy Losses & DCS Telemetry */}
      {isCampaign && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2">
            <div className="text-[11px] text-emerald-200/90">
              Pull confirmed enemy kills, friendly airframe losses, and munitions expended from{' '}
              <span className="font-semibold">DCS Server Bot</span> logs.
            </div>
            <button
              type="button"
              disabled={isSyncingTelemetry || !event.campaign_id}
              onClick={() => void handleSyncDcsTelemetry()}
              className="h-7 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowClockwise className={`w-3.5 h-3.5 ${isSyncingTelemetry ? 'animate-spin' : ''}`} />
              <span>{isSyncingTelemetry ? 'Scanning DCS...' : 'Sync DCS Telemetry'}</span>
            </button>
          </div>

          {telemetrySummary && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200">
              {telemetrySummary}
            </div>
          )}

          {telemetryWarnings.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 space-y-0.5">
              {telemetryWarnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          <IntelObservationEditor
            ref={obsEditorRef}
            rows={observations}
            onChange={setObservations}
            unitCatalog={unitCatalog}
            defaultAffiliation="hostile"
            defaultStatus="destroyed"
            title="Structured BDA & Friendly Losses"
            subtitle="Auto-populated from DCS Server Bot or entered manually for the Campaign ORBAT ledger"
            datalistId={`aar-unit-catalog-${event.id}`}
          />

          {munitions.length > 0 && (
            <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                Friendly Munitions Expended ({munitions.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {munitions.map((m, idx) => (
                  <span
                    key={`${m.weapon_name}-${idx}`}
                    className="px-2 py-0.5 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-stone-200 font-mono"
                  >
                    {m.weapon_name}: {m.shots} fired / {m.hits} hit / {m.kills} kill
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-rose-300 flex items-center justify-between">
              <span>Friendly Losses</span>
              <span className="text-[11px] text-stone-500 lowercase font-normal">
                optional
              </span>
            </label>
            <MarkdownEditor
              value={ourLosses}
              onChange={setOurLosses}
              placeholder="e.g. 1x F/A-18C (SA-10), 1x A-10C RTB damaged..."
              minHeightClass="min-h-[85px]"
              compactPreview
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center justify-between">
              <span>Estimated Enemy Losses</span>
              <span className="text-[11px] text-stone-500 lowercase font-normal">
                optional
              </span>
            </label>
            <MarkdownEditor
              value={enemyLosses}
              onChange={setEnemyLosses}
              placeholder="e.g. 2x MiG-29, SA-11 Battery neutralized, 4x Armor..."
              minHeightClass="min-h-[85px]"
              compactPreview
            />
          </div>
          </div>
        </div>
      )}

      {/* Debrief Notes */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-300 flex items-center justify-between">
          <span>Debrief Notes / AAR Remarks</span>
          <span className="text-[11px] text-stone-500 lowercase font-normal">
            optional
          </span>
        </label>
        <MarkdownEditor
          value={aarNotes}
          onChange={setAarNotes}
          placeholder={
            isCampaign
              ? 'Enter mission summary, package execution, threat assessment, and tactical notes...'
              : 'Enter training debrief, maneuvers practiced, radio comms evaluation, or notes...'
          }
          minHeightClass="min-h-[110px]"
          compactPreview
        />
      </div>

      {/* Existing Roster Attendance Checklist */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-300 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-amber-400" />
            <span>Pilot &amp; Crew Attendance ({event.attendees.length})</span>
          </label>
          {event.attendees.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const allTrue: Record<number, boolean> = {};
                  (event.attendees || []).forEach((a) => {
                    if (a.id) allTrue[a.id] = true;
                  });
                  setAttendance(allTrue);
                }}
                className="text-xs font-medium text-emerald-400 hover:underline cursor-pointer"
              >
                Mark All Present
              </button>
              <span className="text-stone-600">&bull;</span>
              <button
                type="button"
                onClick={() => {
                  const allFalse: Record<number, boolean> = {};
                  (event.attendees || []).forEach((a) => {
                    if (a.id) allFalse[a.id] = false;
                  });
                  setAttendance(allFalse);
                }}
                className="text-xs font-medium text-stone-400 hover:underline cursor-pointer"
              >
                Mark All Absent
              </button>
            </div>
          )}
        </div>

        {!event.attendees || event.attendees.length === 0 ? (
          <p className="text-xs text-stone-500 italic px-1">
            No pilots registered in advance. Use Augmentees below to record last-minute participants.
          </p>
        ) : (
          <div className="divide-y divide-stone-800/80 rounded-xl bg-stone-900/90 border border-stone-800 overflow-hidden max-h-60 overflow-y-auto">
            {event.attendees.map((att) => {
              const isPresent = attendance[att.id] !== false;
              return (
                <div
                  key={att.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    {att.flight_callsign && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 font-mono font-bold text-[11px] text-amber-300 shrink-0">
                        {att.flight_callsign}
                      </span>
                    )}
                    <span className="font-display font-semibold text-stone-100 truncate">
                      {att.callsign}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-stone-800 text-stone-300 border border-stone-700 shrink-0">
                      {att.role_label}
                    </span>
                    {att.is_opfor && (
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 shrink-0">
                        OPFOR
                      </span>
                    )}
                    {att.is_augmentee && <AugmenteeBadge />}
                    {att.airframe_name && (
                      <span className="text-xs text-stone-400 truncate">
                        {att.airframe_abbreviation || att.airframe_name}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setAttendance((prev) => ({
                        ...prev,
                        [att.id]: !isPresent,
                      }))
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold uppercase flex items-center gap-1.5 border transition-all shrink-0 cursor-pointer ${
                      isPresent
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                    }`}
                  >
                    {isPresent ? (
                      <>
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Present (+{xpAmount} XP)</span>
                      </>
                    ) : (
                      <>
                        <X className="w-3.5 h-3.5 text-rose-400" />
                        <span>Absent / No-Show</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Last-Minute Augmentees Section */}
      <div className="p-3.5 rounded-xl bg-violet-950/15 border border-violet-500/30 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
            <UserPlus className="w-3.5 h-3.5 text-violet-400" />
            <span>Add Augmentees (Last-Minute Fill-Ins)</span>
          </div>
          <span className="text-[11px] text-stone-400">
            Marked present with <strong className="text-emerald-400">+{xpAmount} XP</strong> &amp; Service Record badge
          </span>
        </div>

        {/* Searchable Member Picker */}
        {!selectedMember ? (
          <div ref={memberPickerRef} className="relative">
            <MagnifyingGlass className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={memberSearchQuery}
              onFocus={() => setIsMemberDropdownOpen(true)}
              onChange={(e) => {
                setMemberSearchQuery(e.target.value);
                setIsMemberDropdownOpen(true);
              }}
              placeholder={
                taskForceRoster.length === 0
                  ? 'Loading Task Force Roster...'
                  : 'Search Task Force member by callsign, squadron, or airframe...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-800 focus:border-violet-500/60 focus:outline-none text-xs text-stone-100 placeholder-stone-500"
            />

            {isMemberDropdownOpen && (
              <div className="absolute z-40 left-0 right-0 mt-1 rounded-xl bg-stone-950 border border-stone-700 shadow-2xl max-h-56 overflow-y-auto divide-y divide-stone-800/80">
                {availableRosterMembers.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs text-stone-400 text-center">
                    {taskForceRoster.length === 0
                      ? 'Roster is still syncing...'
                      : 'No matching Task Force members available to add.'}
                  </div>
                ) : (
                  availableRosterMembers.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => handleSelectRosterMember(member)}
                      className="w-full px-3.5 py-2 text-left hover:bg-violet-500/15 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-display font-semibold text-stone-100 truncate">
                          {member.callsign}
                        </span>
                        {member.squadronAbbreviation && (
                          <span className="px-1.5 py-0.2 rounded bg-stone-800 border border-stone-700 text-[11px] font-mono text-amber-300 shrink-0">
                            {member.squadronAbbreviation}
                          </span>
                        )}
                        <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-800 text-[11px] text-stone-400 shrink-0">
                          {member.tier}
                        </span>
                      </div>
                      <span className="text-[11px] text-stone-400 truncate max-w-[160px]">
                        {member.primaryAirframeAbbreviation || member.primaryAirframe || 'No primary airframe'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-stone-900/95 border border-violet-500/40 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <AugmenteeBadge />
                <span className="font-display font-bold text-xs sm:text-sm text-stone-100">
                  {selectedMember.callsign}
                </span>
                {selectedMember.squadronAbbreviation && (
                  <span className="px-1.5 py-0.2 rounded bg-stone-800 border border-stone-700 text-[11px] font-mono text-amber-300">
                    {selectedMember.squadronAbbreviation}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedMember(null);
                  setMemberSearchQuery('');
                }}
                className="text-xs text-stone-400 hover:text-stone-200 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Change</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Role
                </label>
                <select
                  value={stagedRole}
                  onChange={(e) => handleRoleChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-violet-500/60"
                >
                  {roleChoices.map((rc) => (
                    <option key={rc.value} value={rc.value}>
                      {rc.label}
                    </option>
                  ))}
                </select>
              </div>

              {isCampaign && !isStagedSupportRole && (
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Coalition
                  </label>
                  <div className="grid grid-cols-2 gap-1 bg-stone-950 p-0.5 rounded-lg border border-stone-800">
                    <button
                      type="button"
                      onClick={() => setStagedIsOpfor(false)}
                      className={`py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        !stagedIsOpfor
                          ? 'bg-sky-500/25 text-sky-200 border border-sky-500/50'
                          : 'text-stone-400 hover:text-stone-200 border border-transparent'
                      }`}
                    >
                      BLUFOR
                    </button>
                    <button
                      type="button"
                      onClick={() => setStagedIsOpfor(true)}
                      className={`py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        stagedIsOpfor
                          ? 'bg-rose-500/25 text-rose-200 border border-rose-500/50'
                          : 'text-stone-400 hover:text-stone-200 border border-transparent'
                      }`}
                    >
                      OPFOR
                    </button>
                  </div>
                </div>
              )}

              {!isStagedSupportRole && (
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Airframe (Optional)
                  </label>
                  <select
                    value={stagedAirframeId}
                    onChange={(e) =>
                      setStagedAirframeId(e.target.value ? Number(e.target.value) : '')
                    }
                    disabled={isLoadingAirframes}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-violet-500/60"
                  >
                    <option value="">Optional / Primary Airframe</option>
                    {airframesCatalog.map((af) => (
                      <option key={af.id} value={af.id}>
                        {af.name} ({af.abbreviation})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Flight Callsign (Optional)
                </label>
                <input
                  type="text"
                  value={stagedCallsign}
                  onChange={(e) => setStagedCallsign(e.target.value)}
                  placeholder="e.g. Dagger 1-4"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder-stone-500 focus:outline-none focus:border-violet-500/60"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleStageAugmentee}
                className="px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Augmentee</span>
              </button>
            </div>
          </div>
        )}

        {/* Staged Augmentees Queue */}
        {pendingAugmentees.length > 0 && (
          <div className="divide-y divide-violet-500/20 rounded-xl bg-stone-900/90 border border-violet-500/35 overflow-hidden">
            {pendingAugmentees.map((aug) => (
              <div
                key={aug.localId}
                className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <AugmenteeBadge />
                  {aug.flightCallsign && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 font-mono font-bold text-[11px] text-amber-300">
                      {aug.flightCallsign}
                    </span>
                  )}
                  <span className="font-display font-semibold text-stone-100 truncate">
                    {aug.member.callsign}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-[11px] font-semibold text-stone-300">
                    {aug.roleLabel}
                  </span>
                  {aug.isOpfor && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[11px] font-semibold text-rose-300">
                      OPFOR
                    </span>
                  )}
                  {aug.airframeLabel && (
                    <span className="text-[11px] font-mono text-stone-400">
                      {aug.airframeLabel}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 text-[11px] font-mono font-bold">
                    +{xpAmount} XP
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveStagedAugmentee(aug.localId)}
                    title="Remove staged augmentee"
                    className="p-1 rounded-lg text-stone-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                  >
                    <Trash className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Submit Completion / AAR Button */}
      <div className="pt-1 flex justify-end">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => void handleSubmit()}
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 shadow-lg shadow-amber-500/20 disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <ArrowClockwise className="w-4 h-4 animate-spin" />
              <span>Saving AAR &amp; Attendance...</span>
            </>
          ) : (
            <>
              {isCampaign ? (
                <Sword className="w-4 h-4" />
              ) : (
                <GraduationCap className="w-4 h-4" />
              )}
              <span>
                {event.is_concluded
                  ? isCampaign
                    ? 'Update Campaign AAR & Attendance'
                    : 'Update Attendance & Debrief'
                  : isCampaign
                    ? 'Submit Campaign AAR & Award XP'
                    : 'Complete Sortie & Award XP'}
                {pendingAugmentees.length > 0
                  ? ` (+${pendingAugmentees.length} Augmentee${pendingAugmentees.length === 1 ? '' : 's'})`
                  : ''}
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  if (collapsible) {
    return (
      <div className="rounded-2xl bg-amber-950/15 border border-amber-500/35 overflow-hidden">
        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-amber-500/5 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            {isCampaign ? (
              <Sword className="w-4 h-4 text-amber-400" />
            ) : (
              <GraduationCap className="w-4 h-4 text-amber-400" />
            )}
            <span className="font-display font-bold text-xs sm:text-sm text-amber-200">
              {titleText} (+{xpAmount} XP)
            </span>
          </div>
          <span className="text-xs text-amber-300 font-semibold inline-flex items-center gap-1">
            <span>{isExpanded ? 'Hide' : 'Open'}</span>
            {isExpanded ? (
              <CaretUp className="w-3.5 h-3.5" />
            ) : (
              <CaretDown className="w-3.5 h-3.5" />
            )}
          </span>
        </button>

        {isExpanded && (
          <div className="p-4 pt-3 border-t border-amber-500/20">
            {workbenchBody}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-5 rounded-2xl bg-amber-950/20 border border-amber-500/40 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-amber-500/20">
        <div>
          <h3 className="font-display font-bold text-sm sm:text-base text-amber-200 flex items-center gap-2">
            {isCampaign ? (
              <Sword className="w-5 h-5 text-amber-400" />
            ) : (
              <GraduationCap className="w-5 h-5 text-amber-400" />
            )}
            <span>{titleText}</span>
          </h3>
          <p className="text-xs text-stone-400 mt-0.5">{headerSubtitle}</p>
        </div>
        {event.is_concluded && (
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold uppercase tracking-wider shrink-0">
            &#10003; Sortie Concluded
          </span>
        )}
      </div>

      {workbenchBody}
    </div>
  );
};
