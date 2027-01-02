import React, { useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  ArrowsLeftRight,
  Certificate,
  CheckCircle,
  CircleNotch,
  IdentificationBadge,
  LockKey,
  Medal,
  NotePencil,
  Plus,
  ShieldCheck,
  Tag,
  Trash,
  TrendDown,
  TrendUp,
  UserSwitch,
  UsersFour,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { EvaluationFormBuilder } from '../../components/EvaluationFormBuilder';
import { FloatingModalWindow } from '../../components/FloatingModalWindow';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import { createMemberNote } from '../../services/memberNotesService';
import { fetchAdminUserPermissions, syncAdminUserRoles } from '../../services/rolesAdminService';
import { buildImpersonatedDevOverrides } from '../../utils/devPermissions';
import {
  EvaluationTemplateMetric,
  fetchQualificationsFull,
} from '../../services/qualificationService';
import {
  addMemberServiceRecord,
  adjustMemberXp,
  assignMemberAirframe,
  assignMemberSquadron,
  changeMemberCallsign,
  deleteAdminMember,
  deleteMemberServiceRecord,
  dismissMemberSquadron,
  fetchAdminMember,
  fetchRosterManagementOptions,
  syncAdminMemberUcid,
  updateAdminMember,
  issueMemberAward,
  issueMemberCertificate,
  removeMemberAirframe,
  removeMemberCertificate,
  updateMemberAirframe,
  updateMemberRosterGroup,
  updateMemberRosterPositions,
} from '../../services/taskforceService';
import {
  AdminMemberOptions,
  AdminMemberRecord,
  AdminMemberUpdatePayload,
  MemberCertificate,
  QualificationCourse,
  QualifiedAirframe,
  RosterManagementOptions,
  RosterMemberDetail,
  RosterMemberPermissions,
  ServiceRecordEntry,
} from '../../types';

export type MemberManagementModalType =
  | null
  | 'group'
  | 'positions'
  | 'squadron'
  | 'airframes'
  | 'callsign'
  | 'xp'
  | 'award'
  | 'certificate'
  | 'service_record'
  | 'delete_service_record'
  | 'remove_certificate'
  | 'admin_override'
  | 'roles';

interface MemberManagementControlsProps {
  member: RosterMemberDetail;
  permissions: RosterMemberPermissions;
  externalModal: MemberManagementModalType;
  pendingDeleteEntry: ServiceRecordEntry | null;
  pendingRemoveCertificate?: MemberCertificate | null;
  onCloseExternalModal: () => void;
  /** Actions that move an in-training airframe to qualified, shared with the dossier's airframe cards. */
  renderQualifyActions: (
    af: QualifiedAirframe,
    isBusy: boolean,
    onMarkQualified: (patch: { status: 'qualified'; is_pilot?: boolean }) => void,
    onIssueStart?: () => void
  ) => React.ReactNode;
  onActionSuccess: (message: string, refreshRoster?: boolean) => Promise<void>;
  onMemberDeleted?: () => Promise<void> | void;
}

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

function interpolateCitationTemplate(
  template: string,
  context: {
    callsign: string;
    name: string;
    grade: string;
    squadron: string;
    award: string;
    date: string;
  }
): string {
  return template.replace(/\{(callsign|name|grade|squadron|award|date)\}/gi, (_, key: string) => {
    const normalized = key.toLowerCase() as keyof typeof context;
    return context[normalized] ?? '';
  });
}

export const MemberManagementControls: React.FC<MemberManagementControlsProps> = ({
  member,
  permissions,
  externalModal,
  pendingDeleteEntry,
  pendingRemoveCertificate = null,
  onCloseExternalModal,
  renderQualifyActions,
  onActionSuccess,
  onMemberDeleted,
}) => {
  const {
    settings,
    userSession,
    memberProfile,
    addLog,
    setActiveTab,
    devPermissionOverrides,
    setDevPermissionOverrides,
    resetDevPermissionOverrides,
  } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const isLiveSuperAdmin = Boolean(memberProfile?.permissions?.is_super_admin);
  const isImpersonatingThisMember = Boolean(
    devPermissionOverrides.enabled && devPermissionOverrides.impersonatedUser?.id === member.id
  );
  const [isImpersonating, setIsImpersonating] = useState(false);

  const handleToggleImpersonate = async () => {
    if (isImpersonatingThisMember) {
      resetDevPermissionOverrides();
      setStatusBanner('Returned to your live permissions.');
      return;
    }

    setIsImpersonating(true);
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      const res = await fetchAdminUserPermissions(baseUrl, member.id, userSession?.accessToken);
      setDevPermissionOverrides(
        buildImpersonatedDevOverrides(
          {
            id: res.user.id,
            name: res.user.name,
            discord_id: res.user.discord_id,
            avatar_url: res.user.avatar_url,
            rank_abbr: res.user.rank_abbr,
            group: res.user.group,
            roles: res.user.roles,
          },
          res.tier,
          res.permissions
        )
      );
      setStatusBanner(
        `Now previewing the app as ${res.user.name} (${res.tier.toUpperCase()} · ${res.user.roles.length} roles).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load member permissions.';
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Impersonation failed for ${member.callsign}: ${msg}`);
    } finally {
      setIsImpersonating(false);
    }
  };

  const [activeModal, setActiveModal] = useState<MemberManagementModalType>(null);
  const [options, setOptions] = useState<RosterManagementOptions | null>(null);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Transfer Group state
  const [targetGroup, setTargetGroup] = useState<'core' | 'community'>(
    member.isCore ? 'community' : 'core'
  );

  // Administrative Positions state
  const [selectedPositions, setSelectedPositions] = useState<string[]>(member.adminPositions ?? []);
  const [customPositionInput, setCustomPositionInput] = useState('');

  // Super Admin override state
  const [adminRecord, setAdminRecord] = useState<AdminMemberRecord | null>(null);
  const [adminOptions, setAdminOptions] = useState<AdminMemberOptions>({ roles: [], positions: [] });
  const [isLoadingAdmin, setIsLoadingAdmin] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminDiscordId, setAdminDiscordId] = useState('');
  const [adminUcid, setAdminUcid] = useState('');
  const [adminXp, setAdminXp] = useState('0');
  const [adminReason, setAdminReason] = useState('');
  const [adminRoles, setAdminRoles] = useState<string[]>([]);
  const [adminPositions, setAdminPositions] = useState<string[]>([]);
  const [adminCustomPosition, setAdminCustomPosition] = useState('');
  const [isSyncingUcid, setIsSyncingUcid] = useState(false);
  const [roleQuickSearch, setRoleQuickSearch] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingMember, setIsDeletingMember] = useState(false);

  // Squadron state
  const [selectedSquadronId, setSelectedSquadronId] = useState<string>('');
  const [overrideQualifications, setOverrideQualifications] = useState(false);
  const [requiresOverridePrompt, setRequiresOverridePrompt] = useState(false);
  const [confirmDismissSquadron, setConfirmDismissSquadron] = useState(false);

  // Callsign state
  const [newCallsign, setNewCallsign] = useState(member.callsign);
  const [callsignReason, setCallsignReason] = useState('');
  const [updateDiscordNick, setUpdateDiscordNick] = useState(true);

  // XP state
  const [xpMode, setXpMode] = useState<'add' | 'deduct'>('add');
  const [xpAmount, setXpAmount] = useState('100');
  const [xpReason, setXpReason] = useState('');

  // Award state
  const [selectedAwardId, setSelectedAwardId] = useState('');
  const [awardIssuedAt, setAwardIssuedAt] = useState(todayIsoDate);
  const [awardCitation, setAwardCitation] = useState('');
  const [awardCitationDirty, setAwardCitationDirty] = useState(false);
  const [announceAwardDiscord, setAnnounceAwardDiscord] = useState(false);

  // Certificate state
  const [selectedCertificateId, setSelectedCertificateId] = useState('');
  const [certStartedAt, setCertStartedAt] = useState(todayIsoDate);
  const [certCompletedAt, setCertCompletedAt] = useState(todayIsoDate);
  const [certIssuedAt, setCertIssuedAt] = useState(todayIsoDate);
  const [certFilterText, setCertFilterText] = useState('');
  const [certEvalTitle, setCertEvalTitle] = useState('');
  const [certEvalMarkdown, setCertEvalMarkdown] = useState('');
  const [evalQualifications, setEvalQualifications] = useState<QualificationCourse[]>([]);
  const [defaultEvalTemplate, setDefaultEvalTemplate] = useState<EvaluationTemplateMetric[]>([]);

  // Add Service Record state
  const [srType, setSrType] = useState('note');
  const [srDetails, setSrDetails] = useState('');

  // Airframe Assignment state
  const [selectedAirframeId, setSelectedAirframeId] = useState('');
  const [airframeFilterText, setAirframeFilterText] = useState('');
  const [assignAfStatus, setAssignAfStatus] = useState<'qualified' | 'in_training'>('qualified');
  const [assignAfPrimary, setAssignAfPrimary] = useState(false);
  const [assignAfPilot, setAssignAfPilot] = useState(true);
  const [assignAfCrew, setAssignAfCrew] = useState(false);
  const [assignAfInstructor, setAssignAfInstructor] = useState(false);
  const [airframeBusyId, setAirframeBusyId] = useState<number | null>(null);
  const [confirmRemoveAirframeId, setConfirmRemoveAirframeId] = useState<number | null>(null);

  const effectiveModal = externalModal ?? activeModal;

  useEffect(() => {
    if (effectiveModal !== 'certificate' || evalQualifications.length > 0) return;
    fetchQualificationsFull(baseUrl, userSession?.accessToken)
      .then((res) => {
        setEvalQualifications(res.qualifications || []);
        setDefaultEvalTemplate(res.default_evaluation_template || []);
      })
      .catch(() => {});
  }, [effectiveModal, evalQualifications.length, baseUrl, userSession?.accessToken]);

  const hasAnyAction = Boolean(
    permissions.can_update_group ||
      permissions.can_manage_positions ||
      permissions.can_assign_squadron ||
      permissions.can_manage_airframes ||
      permissions.can_change_callsign ||
      permissions.can_manage_xp ||
      permissions.can_issue_award ||
      permissions.can_issue_certificate ||
      permissions.can_add_service_record ||
      permissions.is_super_admin
  );

  const applyAdminRecord = (rec: AdminMemberRecord) => {
    setAdminRecord(rec);
    setAdminName(rec.name ?? '');
    setAdminDiscordId(rec.discord_id ?? '');
    setAdminUcid(rec.dcs_ucid ?? '');
    setAdminXp(String(rec.xp ?? 0));
    setAdminReason('');
    setAdminRoles(rec.roles ?? []);
    setAdminPositions(rec.positions ?? []);
    setAdminCustomPosition('');
    setShowDeleteConfirm(false);
    setDeleteConfirmText('');
  };

  const loadAdminMember = async () => {
    if (!userSession?.hasPortalToken) return;
    setIsLoadingAdmin(true);
    setErrorMsg(null);
    try {
      const res = await fetchAdminMember(baseUrl, member.id, userSession.accessToken);
      if (!res.success || !res.member) {
        throw new Error(res.error || 'Unable to load member record.');
      }
      setAdminOptions({
        roles: res.options?.roles ?? [],
        positions: res.options?.positions ?? [],
      });
      applyAdminRecord(res.member);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load member record.');
    } finally {
      setIsLoadingAdmin(false);
    }
  };

  const handleSyncUcid = async () => {
    setIsSyncingUcid(true);
    setErrorMsg(null);
    try {
      const res = await syncAdminMemberUcid(baseUrl, member.id, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || res.message || 'UCID sync failed.');
      }
      setAdminUcid(res.dcs_ucid ?? '');
      setAdminRecord((prev) => (prev ? { ...prev, dcs_ucid: res.dcs_ucid ?? null } : prev));
      const msg = res.message || (res.changed ? 'UCID updated.' : 'UCID already up to date.');
      addLog('success', 'PORTAL', msg);
      setStatusBanner(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `UCID sync failed: ${msg}`);
    } finally {
      setIsSyncingUcid(false);
    }
  };

  const adminPayload = (): AdminMemberUpdatePayload => {
    const payload: AdminMemberUpdatePayload = {};
    if (!adminRecord) return payload;
    const sameSet = (a: string[], b: string[]) =>
      a.length === b.length && a.every((v) => b.includes(v));
    if (adminName.trim() !== adminRecord.name) payload.name = adminName.trim();
    if (adminDiscordId.trim() !== adminRecord.discord_id) payload.discord_id = adminDiscordId.trim();
    if ((adminUcid.trim() || null) !== (adminRecord.dcs_ucid || null)) {
      payload.dcs_ucid = adminUcid.trim() || null;
    }
    const xpNum = Math.floor(Number(adminXp));
    if (xpNum !== adminRecord.xp) {
      payload.xp = xpNum;
      if (adminReason.trim()) payload.reason = adminReason.trim();
    }
    if (!sameSet(adminRoles, adminRecord.roles)) payload.roles = adminRoles;
    if (!sameSet(adminPositions, adminRecord.positions)) payload.positions = adminPositions;
    return payload;
  };

  const adminFormValid =
    adminRecord !== null &&
    adminName.trim().length >= 2 &&
    /^\d+$/.test(adminDiscordId.trim()) &&
    Number.isFinite(Number(adminXp)) &&
    Number(adminXp) >= 0;
  const adminHasChanges = Object.keys(adminPayload()).length > 0;

  const addAdminCustomPosition = () => {
    const trimmed = adminCustomPosition.trim();
    if (trimmed && !adminPositions.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setAdminPositions((prev) => [...prev, trimmed]);
    }
    setAdminCustomPosition('');
  };

  const ensureOptionsLoaded = async () => {
    if (options || isLoadingOptions || !userSession?.hasPortalToken) return;
    setIsLoadingOptions(true);
    try {
      const loaded = await fetchRosterManagementOptions(baseUrl, userSession.accessToken);
      setOptions(loaded);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load management options.');
    } finally {
      setIsLoadingOptions(false);
    }
  };

  useEffect(() => {
    if (
      effectiveModal &&
      ['positions', 'squadron', 'airframes', 'award', 'certificate', 'service_record'].includes(
        effectiveModal
      )
    ) {
      void ensureOptionsLoaded();
    }
    if ((effectiveModal === 'admin_override' || effectiveModal === 'roles') && permissions.is_super_admin) {
      void loadAdminMember();
    }
    if (externalModal === 'award') {
      setSelectedAwardId('');
      setAwardIssuedAt(todayIsoDate());
      setAwardCitation('');
      setAwardCitationDirty(false);
      setAnnounceAwardDiscord(false);
    }
    if (externalModal === 'airframes') {
      setSelectedAirframeId('');
      setAirframeFilterText('');
      setAssignAfStatus('qualified');
      setAssignAfPrimary(false);
      setAssignAfPilot(true);
      setAssignAfCrew(false);
      setAssignAfInstructor(false);
      setConfirmRemoveAirframeId(null);
    }
  }, [effectiveModal, externalModal]);

  const closeModal = () => {
    if (isSubmitting || isDeletingMember || airframeBusyId !== null) return;
    setActiveModal(null);
    onCloseExternalModal();
    setErrorMsg(null);
    setRequiresOverridePrompt(false);
    setConfirmDismissSquadron(false);
    setConfirmRemoveAirframeId(null);
    setShowDeleteConfirm(false);
    setDeleteConfirmText('');
  };

  const handleConfirmDeleteMember = async () => {
    if (!adminRecord || isDeletingMember) return;
    if (deleteConfirmText.trim().toLowerCase() !== adminRecord.name.trim().toLowerCase()) {
      return;
    }

    setIsDeletingMember(true);
    setErrorMsg(null);
    try {
      const res = await deleteAdminMember(baseUrl, member.id, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to delete user.');
      }
      const msg = res.message || `Deleted member ${adminRecord.name}.`;
      addLog('success', 'PORTAL', msg);
      setShowDeleteConfirm(false);
      setDeleteConfirmText('');
      setActiveModal(null);
      onCloseExternalModal();
      await onMemberDeleted?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Failed to delete ${adminRecord.name}: ${msg}`);
    } finally {
      setIsDeletingMember(false);
    }
  };

  const openModal = (type: MemberManagementModalType) => {
    setErrorMsg(null);
    setStatusBanner(null);
    setRequiresOverridePrompt(false);
    setConfirmDismissSquadron(false);

    if (type === 'admin_override' || type === 'roles') {
      setAdminRecord(null);
      setRoleQuickSearch('');
    } else if (type === 'group') {
      setTargetGroup(member.isCore ? 'community' : 'core');
    } else if (type === 'positions') {
      setSelectedPositions(member.adminPositions ?? []);
      setCustomPositionInput('');
    } else if (type === 'squadron') {
      setSelectedSquadronId(member.squadronId ? String(member.squadronId) : '');
      setOverrideQualifications(false);
    } else if (type === 'callsign') {
      setNewCallsign(member.callsign);
      setCallsignReason('');
      setUpdateDiscordNick(Boolean(member.discordId));
    } else if (type === 'xp') {
      setXpMode('add');
      setXpAmount('100');
      setXpReason('');
    } else if (type === 'award') {
      setSelectedAwardId('');
      setAwardIssuedAt(todayIsoDate());
      setAwardCitation('');
      setAwardCitationDirty(false);
      setAnnounceAwardDiscord(false);
    } else if (type === 'certificate') {
      setSelectedCertificateId('');
      const today = todayIsoDate();
      setCertStartedAt(today);
      setCertCompletedAt(today);
      setCertIssuedAt(today);
      setCertFilterText('');
    } else if (type === 'service_record') {
      setSrType('note');
      setSrDetails('');
    } else if (type === 'airframes') {
      setSelectedAirframeId('');
      setAirframeFilterText('');
      setAssignAfStatus('qualified');
      setAssignAfPrimary(false);
      setAssignAfPilot(true);
      setAssignAfCrew(false);
      setAssignAfInstructor(false);
      setConfirmRemoveAirframeId(null);
    }

    setActiveModal(type);
  };

  const unassignedAirframes = useMemo(() => {
    const all = options?.airframes ?? [];
    const assignedIds = new Set((member.qualifiedAirframes ?? []).map((af) => af.id));
    const q = airframeFilterText.trim().toLowerCase();
    return all.filter((af) => {
      if (assignedIds.has(af.id)) return false;
      if (!q) return true;
      return (
        af.name.toLowerCase().includes(q) ||
        (af.abbreviation && af.abbreviation.toLowerCase().includes(q)) ||
        (af.squadron_name && af.squadron_name.toLowerCase().includes(q))
      );
    });
  }, [options?.airframes, member.qualifiedAirframes, airframeFilterText]);

  const handleAssignNewAirframe = async () => {
    if (!selectedAirframeId) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await assignMemberAirframe(
        baseUrl,
        member.id,
        {
          airframe_id: Number(selectedAirframeId),
          status: assignAfStatus,
          is_primary: assignAfPrimary,
          is_pilot: assignAfPilot,
          is_crew: assignAfCrew,
          is_instructor: assignAfInstructor,
        },
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to assign airframe.');
      }
      const msg = res.message || 'Airframe assigned.';
      addLog('success', 'PORTAL', msg);
      setStatusBanner(msg);
      setSelectedAirframeId('');
      setAssignAfPrimary(false);
      await onActionSuccess(msg, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Airframe assignment failed: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleAirframeField = async (
    af: QualifiedAirframe,
    patch: Partial<{
      status: 'qualified' | 'in_training';
      is_primary: boolean;
      is_pilot: boolean;
      is_crew: boolean;
      is_instructor: boolean;
    }>
  ) => {
    setAirframeBusyId(af.id);
    setErrorMsg(null);
    try {
      const res = await updateMemberAirframe(
        baseUrl,
        member.id,
        af.id,
        patch,
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to update airframe.');
      }
      const msg = res.message || `Updated ${af.name}.`;
      addLog('success', 'PORTAL', msg);
      setStatusBanner(msg);
      await onActionSuccess(msg, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Airframe update failed: ${msg}`);
    } finally {
      setAirframeBusyId(null);
    }
  };

  const handleRemoveAssignedAirframe = async (af: QualifiedAirframe) => {
    setAirframeBusyId(af.id);
    setErrorMsg(null);
    try {
      const res = await removeMemberAirframe(
        baseUrl,
        member.id,
        af.id,
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to remove airframe.');
      }
      const msg = res.message || `Removed ${af.name}.`;
      addLog('success', 'PORTAL', msg);
      setStatusBanner(msg);
      setConfirmRemoveAirframeId(null);
      await onActionSuccess(msg, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Airframe removal failed: ${msg}`);
    } finally {
      setAirframeBusyId(null);
    }
  };

  // Certificates not already issued to this member
  const availableCertificates = useMemo(() => {
    const all = options?.certificates ?? [];
    const heldIds = new Set(
      (member.certificates ?? []).filter((c) => c.isIssued).map((c) => c.id)
    );
    const q = certFilterText.trim().toLowerCase();
    return all.filter((c) => {
      if (heldIds.has(c.id)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code && c.code.toLowerCase().includes(q)) ||
        c.airframe_label.toLowerCase().includes(q)
      );
    });
  }, [options?.certificates, member.certificates, certFilterText]);

  const selectedSquadronObj = useMemo(() => {
    const id = Number(selectedSquadronId);
    if (!id || !options?.squadrons) return null;
    return options.squadrons.find((s) => s.id === id) ?? null;
  }, [selectedSquadronId, options?.squadrons]);

  const missingSquadronCerts = useMemo(() => {
    if (!selectedSquadronObj) return [];
    const heldIds = new Set(
      (member.certificates ?? []).filter((c) => c.isIssued).map((c) => c.id)
    );
    return selectedSquadronObj.required_certificates.filter((rc) => !heldIds.has(rc.id));
  }, [selectedSquadronObj, member.certificates]);

  const runAction = async (
    fn: () => Promise<{ success: boolean; message?: string; error?: string; requires_override?: boolean }>,
    refreshRoster = false
  ) => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fn();
      if (!res.success) {
        if (res.requires_override) {
          setRequiresOverridePrompt(true);
        }
        throw new Error(res.error || 'Action failed.');
      }
      const successMessage = res.message || 'Member record updated.';
      addLog('success', 'PORTAL', successMessage);
      setStatusBanner(successMessage);
      setActiveModal(null);
      onCloseExternalModal();
      await onActionSuccess(successMessage, refreshRoster);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Member action failed: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!hasAnyAction && !effectiveModal) {
    return null;
  }

  const authorityLabel = permissions.is_super_admin
    ? 'Super Admin'
    : permissions.is_council
    ? 'Council Authority'
    : 'Leadership / Specialist';

  return (
    <>
      {hasAnyAction && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-950/20 px-5 py-4 space-y-3 shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-display font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-400" weight="duotone" />
                <span>Member Record Management</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px] font-bold uppercase tracking-wider">
                {authorityLabel}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.can_update_group && (
              <button
                type="button"
                onClick={() => openModal('group')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowsLeftRight className="w-3.5 h-3.5 text-amber-400" />
                <span>Transfer {member.isCore ? '→ Community' : '→ CORE'}</span>
              </button>
            )}

            {(permissions.can_manage_positions || permissions.is_council) && (
              <button
                type="button"
                onClick={() => openModal('positions')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5 text-amber-400" />
                <span>Admin Positions</span>
              </button>
            )}

            {permissions.can_assign_squadron && (
              <button
                type="button"
                onClick={() => openModal('squadron')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <UsersFour className="w-3.5 h-3.5 text-amber-400" />
                <span>{member.squadron ? 'Squadron Assignment' : 'Assign Squadron'}</span>
              </button>
            )}

            {permissions.can_manage_airframes && (
              <button
                type="button"
                onClick={() => openModal('airframes')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-emerald-500/50 text-xs font-semibold text-stone-200 hover:text-emerald-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <AirplaneTilt className="w-3.5 h-3.5 text-emerald-400" />
                <span>Manage Airframes</span>
              </button>
            )}

            {permissions.can_change_callsign && (
              <button
                type="button"
                onClick={() => openModal('callsign')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <IdentificationBadge className="w-3.5 h-3.5 text-sky-400" />
                <span>Change Callsign</span>
              </button>
            )}

            {permissions.can_manage_xp && (
              <button
                type="button"
                onClick={() => openModal('xp')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <TrendUp className="w-3.5 h-3.5 text-emerald-400" />
                <span>Adjust XP</span>
              </button>
            )}

            {permissions.can_issue_award && (
              <button
                type="button"
                onClick={() => openModal('award')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Medal className="w-3.5 h-3.5 text-amber-400" />
                <span>Issue Award</span>
              </button>
            )}

            {permissions.can_issue_certificate && (
              <button
                type="button"
                onClick={() => openModal('certificate')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-sky-500/50 text-xs font-semibold text-stone-200 hover:text-sky-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Certificate className="w-3.5 h-3.5 text-sky-400" />
                <span>Issue Certificate</span>
              </button>
            )}

            {permissions.is_super_admin && (
              <button
                type="button"
                onClick={() => openModal('roles')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-amber-500/40 hover:border-amber-400/70 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LockKey className="w-3.5 h-3.5 text-amber-400" />
                <span>Manage Roles</span>
              </button>
            )}

            {permissions.is_super_admin && (
              <button
                type="button"
                onClick={() => openModal('admin_override')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-red-500/40 hover:border-red-400/70 text-xs font-semibold text-stone-200 hover:text-red-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-red-400" />
                <span>Admin Override</span>
              </button>
            )}

            {isLiveSuperAdmin && (
              <button
                type="button"
                onClick={handleToggleImpersonate}
                disabled={isImpersonating}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                  isImpersonatingThisMember
                    ? 'bg-violet-500/20 hover:bg-violet-500/30 border-violet-400/70 text-violet-200'
                    : 'bg-stone-950 hover:bg-stone-800 border-violet-500/40 hover:border-violet-400/70 text-stone-200 hover:text-violet-300'
                }`}
              >
                {isImpersonating ? (
                  <CircleNotch className="w-3.5 h-3.5 text-violet-400 animate-spin" />
                ) : (
                  <UserSwitch className="w-3.5 h-3.5 text-violet-400" />
                )}
                <span>
                  {isImpersonatingThisMember ? 'Stop Impersonating' : 'Impersonate'}
                </span>
              </button>
            )}

            {permissions.can_add_service_record && (
              <button
                type="button"
                onClick={() => openModal('service_record')}
                className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <NotePencil className="w-3.5 h-3.5 text-stone-300" />
                <span>Add Service Record</span>
              </button>
            )}
          </div>

          {statusBanner && (
            <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
                <span>{statusBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-stone-400 hover:text-stone-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Action Modal Portal */}
      <FloatingModalWindow
        isOpen={Boolean(effectiveModal)}
        onClose={closeModal}
        closeDisabled={isSubmitting}
        defaultWidth={700}
        defaultHeight={660}
        minWidth={480}
        minHeight={360}
        title={
          effectiveModal === 'roles'
            ? `Manage Roles — ${member.callsign}`
            : effectiveModal === 'admin_override'
            ? `Admin Override — ${member.callsign}`
            : effectiveModal === 'group'
            ? `Transfer Roster Tier — ${member.callsign}`
            : effectiveModal === 'positions'
              ? `Administrative Positions — ${member.callsign}`
              : effectiveModal === 'squadron'
                ? `Squadron Assignment — ${member.callsign}`
                : effectiveModal === 'airframes'
                  ? `Manage Airframes — ${member.callsign}`
                  : effectiveModal === 'callsign'
                  ? `Change Callsign — ${member.callsign}`
                  : effectiveModal === 'xp'
                    ? `Adjust Experience Points — ${member.callsign}`
                    : effectiveModal === 'award'
                      ? `Issue Award — ${member.callsign}`
                      : effectiveModal === 'certificate'
                        ? `Issue Certification — ${member.callsign}`
                        : effectiveModal === 'service_record'
                          ? `Add Service Record Entry — ${member.callsign}`
                          : effectiveModal === 'delete_service_record'
                            ? 'Remove Service Record Entry'
                            : effectiveModal === 'remove_certificate'
                              ? `Remove Certification — ${member.callsign}`
                              : 'Manage Member'
        }
      >
        {effectiveModal && (
          <>

              {/* Modal Body */}
              <div className="p-5 space-y-4 overflow-y-auto">
                {errorMsg && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
                    <WarningCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {isLoadingOptions &&
                  ['positions', 'squadron', 'airframes', 'award', 'certificate', 'service_record'].includes(
                    effectiveModal
                  ) && (
                    <div className="py-6 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
                      <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
                      <span>Loading options...</span>
                    </div>
                  )}

                {/* 0. Super Admin Override */}
                {(effectiveModal === 'admin_override' || effectiveModal === 'roles') && isLoadingAdmin && (
                  <div className="py-6 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
                    <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
                    <span>Loading member record...</span>
                  </div>
                )}
                {effectiveModal === 'roles' && !isLoadingAdmin && adminRecord && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
                      <span>
                        Assigned roles for <strong className="text-stone-100">{member.callsign}</strong> ({adminRoles.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          closeModal();
                          setActiveTab('admin_roles');
                        }}
                        className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                      >
                        Open Roles &amp; Permissions →
                      </button>
                    </div>
                    <input
                      type="text"
                      value={roleQuickSearch}
                      onChange={(e) => setRoleQuickSearch(e.target.value)}
                      placeholder="Filter roles..."
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                    />
                    <div className="rounded-xl bg-stone-950 border border-stone-800 divide-y divide-stone-800/70 max-h-72 overflow-y-auto">
                      {Array.from(new Set([...adminOptions.roles, ...adminRoles]))
                        .filter((role) => {
                          const q = roleQuickSearch.trim().toLowerCase();
                          return !q || role.toLowerCase().includes(q);
                        })
                        .map((role) => {
                          const checked = adminRoles.includes(role);
                          const lockSelf = Boolean(
                            role === 'super_admin' &&
                              checked &&
                              adminRecord.discord_id &&
                              adminRecord.discord_id === userSession?.id
                          );
                          return (
                            <label
                              key={role}
                              className={`flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-stone-200 ${
                                lockSelf ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer hover:bg-stone-900'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={lockSelf}
                                onChange={(e) =>
                                  setAdminRoles((prev) =>
                                    e.target.checked
                                      ? [...prev, role]
                                      : prev.filter((r) => r !== role)
                                  )
                                }
                                className="accent-amber-500"
                              />
                              <span className="font-semibold">{role}</span>
                              {lockSelf && (
                                <span className="text-[10px] text-amber-300">(Locked)</span>
                              )}
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}
                {effectiveModal === 'admin_override' && !isLoadingAdmin && adminRecord && (
                  <div className="space-y-4">
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                      Only changed fields are sent. Adding a <strong>Specialist: *</strong> position auto-grants
                      the Specialist role; <strong>Director</strong> / <strong>Senior Director</strong> auto-grants
                      Council Member; a <strong>Squadron Leadership</strong> position auto-grants the squadron
                      leadership role. Roles are additive only and are never auto-removed.
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-stone-200">Name</label>
                        <input
                          type="text"
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          maxLength={100}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        />
                        {adminName.trim().length < 2 && (
                          <p className="text-[11px] text-red-300">Name must be at least 2 characters.</p>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-stone-200">Discord ID</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={adminDiscordId}
                          onChange={(e) => setAdminDiscordId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono"
                        />
                        {!/^\d+$/.test(adminDiscordId.trim()) && (
                          <p className="text-[11px] text-red-300">Discord ID must be digits only.</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">DCS UCID</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={adminUcid}
                          onChange={(e) => setAdminUcid(e.target.value)}
                          placeholder="None"
                          className="flex-1 px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono"
                        />
                        <button
                          type="button"
                          disabled={isSyncingUcid || isSubmitting}
                          onClick={() => void handleSyncUcid()}
                          className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                        >
                          <CircleNotch className={`w-3.5 h-3.5 ${isSyncingUcid ? 'animate-spin' : 'hidden'}`} />
                          <span>Sync UCID now</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-stone-200">
                          XP (absolute value)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={adminXp}
                          onChange={(e) => setAdminXp(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 tabular-nums"
                        />
                        {(!Number.isFinite(Number(adminXp)) || Number(adminXp) < 0) && (
                          <p className="text-[11px] text-red-300">XP must be 0 or greater.</p>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-stone-200">
                          XP Change Reason (optional)
                        </label>
                        <input
                          type="text"
                          value={adminReason}
                          onChange={(e) => setAdminReason(e.target.value)}
                          maxLength={255}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Roles ({adminRoles.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-3 rounded-xl bg-stone-950 border border-stone-800 max-h-48 overflow-y-auto">
                        {Array.from(new Set([...adminOptions.roles, ...adminRoles])).map((role) => (
                          <label key={role} className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={adminRoles.includes(role)}
                              onChange={(e) =>
                                setAdminRoles((prev) =>
                                  e.target.checked ? [...prev, role] : prev.filter((r) => r !== role)
                                )
                              }
                              className="accent-amber-500"
                            />
                            <span>{role}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Positions ({adminPositions.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(new Set([...adminOptions.positions, ...adminPositions])).map((pos) => {
                          const active = adminPositions.some((p) => p.toLowerCase() === pos.toLowerCase());
                          return (
                            <button
                              key={pos}
                              type="button"
                              onClick={() =>
                                setAdminPositions((prev) =>
                                  active
                                    ? prev.filter((p) => p.toLowerCase() !== pos.toLowerCase())
                                    : [...prev, pos]
                                )
                              }
                              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                                  : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600 hover:text-stone-100'
                              }`}
                            >
                              {active ? '✓ ' : '+ '}
                              {pos}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={adminCustomPosition}
                          onChange={(e) => setAdminCustomPosition(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addAdminCustomPosition();
                            }
                          }}
                          maxLength={100}
                          placeholder="Custom position, e.g. Specialist: ATC"
                          className="flex-1 px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        />
                        <button
                          type="button"
                          onClick={addAdminCustomPosition}
                          disabled={!adminCustomPosition.trim()}
                          className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>

                    {selectedCertificateId && (
                      <div className="pt-2 border-t border-stone-800 space-y-2.5">
                        <div className="text-xs text-sky-300 font-semibold flex items-center gap-1.5">
                          <span>Qualification Evaluation</span>
                          <span className="text-rose-400">*</span>
                          <span className="text-[11px] font-normal text-stone-400">
                            (Required — attached to member&apos;s Staff Notes)
                          </span>
                        </div>
                        <EvaluationFormBuilder
                          qualifications={evalQualifications}
                          defaultTemplate={defaultEvalTemplate}
                          lockedQualificationId={selectedCertificateId}
                          lockedOutcome="Pass"
                          studentCallsign={member.callsign}
                          onChangeMarkdown={setCertEvalMarkdown}
                          onChangeSuggestedTitle={setCertEvalTitle}
                        />
                      </div>
                    )}

                    {/* Danger Zone: Delete User */}
                    {(() => {
                      const isSelfTarget = Boolean(
                        adminRecord.discord_id && adminRecord.discord_id === userSession?.id
                      );
                      const isTargetSuperAdmin = adminRecord.roles.includes('super_admin');
                      const deleteBlockedReason = isSelfTarget
                        ? 'You cannot delete your own account.'
                        : isTargetSuperAdmin
                          ? 'Remove the super_admin role before deleting this account.'
                          : null;
                      const confirmMatches =
                        deleteConfirmText.trim().toLowerCase() ===
                        adminRecord.name.trim().toLowerCase();

                      return (
                        <div className="mt-2 p-3.5 rounded-xl border border-rose-500/35 bg-rose-950/20 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                                Danger Zone
                              </div>
                              <p className="text-[11px] text-rose-200/80 mt-0.5">
                                {deleteBlockedReason ??
                                  'Permanently delete this user account and associated database records.'}
                              </p>
                            </div>
                            {!deleteBlockedReason && !showDeleteConfirm && (
                              <button
                                type="button"
                                disabled={isSubmitting || isDeletingMember}
                                onClick={() => {
                                  setShowDeleteConfirm(true);
                                  setDeleteConfirmText('');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                              >
                                <Trash className="w-3.5 h-3.5" />
                                <span>Delete User</span>
                              </button>
                            )}
                          </div>

                          {!deleteBlockedReason && showDeleteConfirm && (
                            <div className="pt-2 border-t border-rose-500/25 space-y-2.5">
                              <label className="block text-[11px] text-rose-200">
                                Type <strong className="font-mono text-white">{adminRecord.name}</strong> to
                                confirm permanent deletion:
                              </label>
                              <input
                                type="text"
                                value={deleteConfirmText}
                                onChange={(e) => setDeleteConfirmText(e.target.value)}
                                placeholder={adminRecord.name}
                                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-rose-500/40 focus:border-rose-400 focus:outline-none text-xs text-stone-100"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={isDeletingMember}
                                  onClick={() => {
                                    setShowDeleteConfirm(false);
                                    setDeleteConfirmText('');
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={!confirmMatches || isDeletingMember || isSubmitting}
                                  onClick={() => void handleConfirmDeleteMember()}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  {isDeletingMember ? (
                                    <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash className="w-3.5 h-3.5" />
                                  )}
                                  <span>Permanently Delete User</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* 1. Transfer CORE / Community */}
                {effectiveModal === 'group' && (
                  <div className="space-y-3">
                    <p className="text-xs text-stone-300">
                      Current Roster Tier:{' '}
                      <strong className="text-amber-300">{member.tier}</strong>. Select the new
                      roster tier for {member.callsign}.
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(
                        [
                          { id: 'core', label: 'CORE Roster', desc: 'Primary operational roster' },
                          {
                            id: 'community',
                            label: 'Community Roster',
                            desc: 'Community / casual flight roster',
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTargetGroup(opt.id)}
                          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                            targetGroup === opt.id
                              ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
                          }`}
                        >
                          <div className="font-display font-bold text-sm">{opt.label}</div>
                          <div className="text-[11px] text-stone-400 mt-0.5">{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 1b. Administrative Positions */}
                {effectiveModal === 'positions' && !isLoadingOptions && (
                  <div className="space-y-4">
                    <p className="text-xs text-stone-300 leading-relaxed">
                      Assign or remove Administrative Position tags (such as{' '}
                      <span className="text-amber-300 font-semibold">Specialist: ATC</span>,{' '}
                      <span className="text-amber-300 font-semibold">Specialist: GCI</span>, or{' '}
                      <span className="text-amber-300 font-semibold">Specialist: JTAC</span>) for{' '}
                      <strong className="text-stone-100">{member.callsign}</strong>.
                    </p>

                    {/* Currently Assigned Tags */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Assigned Positions ({selectedPositions.length})
                      </div>
                      {selectedPositions.length === 0 ? (
                        <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-500 italic">
                          No administrative positions assigned.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 p-3 rounded-xl bg-stone-950 border border-stone-800">
                          {selectedPositions.map((pos) => (
                            <span
                              key={pos}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-semibold"
                            >
                              <span>{pos}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedPositions((prev) =>
                                    prev.filter((p) => p.toLowerCase() !== pos.toLowerCase())
                                  )
                                }
                                className="text-amber-300/70 hover:text-amber-100 cursor-pointer"
                                title={`Remove ${pos}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Quick-Toggle Known Positions */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Available Positions (Click to Toggle)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(options?.available_positions ?? []).map((pos) => {
                          const active = selectedPositions.some(
                            (p) => p.toLowerCase() === pos.toLowerCase()
                          );
                          return (
                            <button
                              key={pos}
                              type="button"
                              onClick={() => {
                                setSelectedPositions((prev) =>
                                  active
                                    ? prev.filter((p) => p.toLowerCase() !== pos.toLowerCase())
                                    : [...prev, pos]
                                );
                              }}
                              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                                  : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-600 hover:text-stone-100'
                              }`}
                            >
                              {active ? '✓ ' : '+ '}
                              {pos}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Add Custom Position */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Add Custom Position Tag
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={customPositionInput}
                          onChange={(e) => setCustomPositionInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const trimmed = customPositionInput.trim();
                              if (
                                trimmed &&
                                !selectedPositions.some(
                                  (p) => p.toLowerCase() === trimmed.toLowerCase()
                                )
                              ) {
                                setSelectedPositions((prev) => [...prev, trimmed]);
                              }
                              setCustomPositionInput('');
                            }
                          }}
                          maxLength={100}
                          placeholder="e.g. Specialist: ATC"
                          className="flex-1 px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const trimmed = customPositionInput.trim();
                            if (
                              trimmed &&
                              !selectedPositions.some(
                                (p) => p.toLowerCase() === trimmed.toLowerCase()
                              )
                            ) {
                              setSelectedPositions((prev) => [...prev, trimmed]);
                            }
                            setCustomPositionInput('');
                          }}
                          disabled={!customPositionInput.trim()}
                          className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>

                    {selectedCertificateId && (
                      <div className="pt-2 border-t border-stone-800 space-y-2.5">
                        <div className="text-xs text-sky-300 font-semibold flex items-center gap-1.5">
                          <span>Qualification Evaluation</span>
                          <span className="text-rose-400">*</span>
                          <span className="text-[11px] font-normal text-stone-400">
                            (Required — attached to member&apos;s Staff Notes)
                          </span>
                        </div>
                        <EvaluationFormBuilder
                          qualifications={evalQualifications}
                          defaultTemplate={defaultEvalTemplate}
                          lockedQualificationId={selectedCertificateId}
                          lockedOutcome="Pass"
                          studentCallsign={member.callsign}
                          onChangeMarkdown={setCertEvalMarkdown}
                          onChangeSuggestedTitle={setCertEvalTitle}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Squadron Assignment / Dismissal */}
                {effectiveModal === 'squadron' && !isLoadingOptions && (
                  <div className="space-y-4">
                    {member.squadron && (
                      <div className="p-3.5 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-3">
                        <div className="text-xs">
                          <div className="text-stone-400">Current Squadron</div>
                          <div className="font-display font-bold text-sm text-amber-300 mt-0.5">
                            {member.squadron}
                          </div>
                        </div>
                        {permissions.can_dismiss_squadron &&
                          (!confirmDismissSquadron ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDismissSquadron(true)}
                              className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" />
                              <span>Dismiss</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() =>
                                void runAction(
                                  () =>
                                    dismissMemberSquadron(
                                      baseUrl,
                                      member.id,
                                      userSession?.accessToken
                                    ),
                                  true
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Confirm Dismiss
                            </button>
                          ))}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        Assign to Squadron
                      </label>
                      <select
                        value={selectedSquadronId}
                        onChange={(e) => {
                          setSelectedSquadronId(e.target.value);
                          setRequiresOverridePrompt(false);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      >
                        <option value="">Select a squadron...</option>
                        {(options?.squadrons ?? []).map((sq) => (
                          <option key={sq.id} value={sq.id}>
                            {sq.abbreviation ? `${sq.abbreviation} — ${sq.name}` : sq.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {(missingSquadronCerts.length > 0 || requiresOverridePrompt) && (
                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2.5 text-xs">
                        <div className="text-amber-300 font-semibold">
                          Baseline Qualification Requirement Not Met
                        </div>
                        {missingSquadronCerts.length > 0 && (
                          <p className="text-stone-300">
                            Missing:{' '}
                            <span className="text-amber-200 font-medium">
                              {missingSquadronCerts.map((c) => c.name).join(', ')}
                            </span>
                          </p>
                        )}
                        <label className="flex items-center gap-2 cursor-pointer text-stone-200">
                          <input
                            type="checkbox"
                            checked={overrideQualifications}
                            onChange={(e) => setOverrideQualifications(e.target.checked)}
                            className="rounded border-stone-700 bg-stone-950 text-amber-500"
                          />
                          <span>Override baseline qualification requirements (Council)</span>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {/* 2b. Airframes Assignment & Role Flags */}
                {effectiveModal === 'airframes' && !isLoadingOptions && (
                  <div className="space-y-5">
                    {/* Assign New Airframe */}
                    <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                        <Plus className="w-3.5 h-3.5" />
                        <span>Assign New Airframe</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={airframeFilterText}
                          onChange={(e) => setAirframeFilterText(e.target.value)}
                          placeholder="Filter airframes..."
                          className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        />
                        <select
                          value={selectedAirframeId}
                          onChange={(e) => setSelectedAirframeId(e.target.value)}
                          className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        >
                          <option value="">
                            Select airframe ({unassignedAirframes.length} available)...
                          </option>
                          {unassignedAirframes.map((af) => (
                            <option key={af.id} value={af.id}>
                              {af.name}
                              {af.squadron_name ? ` (${af.squadron_name})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <div className="inline-flex rounded-lg border border-stone-800 overflow-hidden text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() => setAssignAfStatus('qualified')}
                            className={`px-2.5 py-1 cursor-pointer transition-colors ${
                              assignAfStatus === 'qualified'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-stone-900 text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            Qualified
                          </button>
                          <button
                            type="button"
                            onClick={() => setAssignAfStatus('in_training')}
                            className={`px-2.5 py-1 cursor-pointer transition-colors ${
                              assignAfStatus === 'in_training'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-stone-900 text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            In Training
                          </button>
                        </div>

                        {(
                          [
                            {
                              label: 'Primary',
                              active: assignAfPrimary,
                              toggle: () => setAssignAfPrimary((v) => !v),
                              activeClass: 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300',
                            },
                            {
                              label: 'Pilot',
                              active: assignAfPilot,
                              toggle: () => setAssignAfPilot((v) => !v),
                              activeClass: 'bg-sky-500/20 border-sky-500/50 text-sky-300',
                            },
                            {
                              label: 'Crew',
                              active: assignAfCrew,
                              toggle: () => setAssignAfCrew((v) => !v),
                              activeClass: 'bg-violet-500/20 border-violet-500/50 text-violet-300',
                            },
                            {
                              label: 'Instructor',
                              active: assignAfInstructor,
                              toggle: () => setAssignAfInstructor((v) => !v),
                              activeClass: 'bg-amber-500/20 border-amber-500/50 text-amber-300',
                            },
                          ] as const
                        ).map((flag) => (
                          <button
                            key={flag.label}
                            type="button"
                            onClick={flag.toggle}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                              flag.active
                                ? flag.activeClass
                                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {flag.active ? '✓ ' : ''}
                            {flag.label}
                          </button>
                        ))}

                        <button
                          type="button"
                          disabled={isSubmitting || !selectedAirframeId}
                          onClick={() => void handleAssignNewAirframe()}
                          className="ml-auto px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                        >
                          {isSubmitting ? (
                            <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Assign</span>
                        </button>
                      </div>
                    </div>

                    {/* Assigned Airframes List */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Assigned Airframes ({(member.qualifiedAirframes ?? []).length})
                      </div>

                      {(member.qualifiedAirframes ?? []).length === 0 ? (
                        <div className="p-4 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-500 text-center">
                          No airframes assigned yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {(member.qualifiedAirframes ?? []).map((af) => {
                            const isBusy = airframeBusyId === af.id;
                            const isTraining = (af.status || 'qualified').toLowerCase() === 'in_training';

                            return (
                              <div
                                key={af.id}
                                className={`p-3 rounded-xl border bg-stone-950/90 space-y-2.5 ${
                                  af.isPrimary ? 'border-emerald-500/45' : 'border-stone-800'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-display font-bold text-xs text-stone-100 truncate">
                                        {af.name}
                                      </span>
                                      {af.abbreviation && (
                                        <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-800 text-[10px] font-mono text-amber-300">
                                          {af.abbreviation}
                                        </span>
                                      )}
                                      {isBusy && (
                                        <CircleNotch className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                                      )}
                                    </div>
                                    {af.squadron && (
                                      <div className="text-[11px] text-stone-400 truncate">
                                        {af.squadron}
                                      </div>
                                    )}
                                  </div>

                                  {confirmRemoveAirframeId === af.id ? (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleRemoveAssignedAirframe(af)}
                                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => setConfirmRemoveAirframeId(null)}
                                        className="px-2 py-1 rounded-lg bg-stone-800 text-stone-300 text-[11px] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setConfirmRemoveAirframeId(af.id)}
                                      className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-40"
                                    >
                                      <Trash className="w-3 h-3" />
                                      <span>Remove</span>
                                    </button>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-stone-800/80">
                                  {isTraining ? (
                                    renderQualifyActions(
                                      af,
                                      isBusy,
                                      (patch) => void handleToggleAirframeField(af, patch),
                                      closeModal
                                    )
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      title="Move to training"
                                      onClick={() =>
                                        void handleToggleAirframeField(af, { status: 'in_training' })
                                      }
                                      className="px-2 py-0.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-40 bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                    >
                                      Qualified
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleToggleAirframeField(af, {
                                        is_primary: !af.isPrimary,
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                                      af.isPrimary
                                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {af.isPrimary ? '✓ Primary' : 'Primary'}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleToggleAirframeField(af, {
                                        is_pilot: !af.isPilot,
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                                      af.isPilot
                                        ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {af.isPilot ? '✓ Pilot' : 'Pilot'}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleToggleAirframeField(af, {
                                        is_crew: !af.isCrew,
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                                      af.isCrew
                                        ? 'bg-violet-500/20 border-violet-500/50 text-violet-300'
                                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {af.isCrew ? '✓ Crew' : 'Crew'}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleToggleAirframeField(af, {
                                        is_instructor: !af.isInstructor,
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-40 ${
                                      af.isInstructor
                                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {af.isInstructor ? '✓ Instructor' : 'Instructor'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. Callsign Change */}
                {effectiveModal === 'callsign' && (
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        New Callsign <span className="text-amber-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={newCallsign}
                        onChange={(e) => setNewCallsign(e.target.value)}
                        maxLength={20}
                        placeholder="Max 20 characters"
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        Reason <span className="text-amber-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={callsignReason}
                        onChange={(e) => setCallsignReason(e.target.value)}
                        maxLength={500}
                        placeholder="Logged in member's service record"
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={updateDiscordNick}
                        onChange={(e) => setUpdateDiscordNick(e.target.checked)}
                        className="rounded border-stone-700 bg-stone-950 text-amber-500"
                      />
                      <span>Also update Discord nickname to GTFO | {newCallsign || '...'}</span>
                    </label>
                  </div>
                )}

                {/* 4. XP Adjustment */}
                {effectiveModal === 'xp' && (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setXpMode('add')}
                        className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          xpMode === 'add'
                            ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                            : 'bg-stone-950 border-stone-800 text-stone-400'
                        }`}
                      >
                        <TrendUp className="w-4 h-4" />
                        <span>Grant XP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setXpMode('deduct')}
                        className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          xpMode === 'deduct'
                            ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                            : 'bg-stone-950 border-stone-800 text-stone-400'
                        }`}
                      >
                        <TrendDown className="w-4 h-4" />
                        <span>Deduct XP</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        XP Amount (Current: {member.xp.toLocaleString()} XP)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={xpAmount}
                        onChange={(e) => setXpAmount(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        Reason <span className="text-amber-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={xpReason}
                        onChange={(e) => setXpReason(e.target.value)}
                        maxLength={500}
                        placeholder="Logged in member's service record"
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                  </div>
                )}

                {/* 5. Issue Award */}
                {effectiveModal === 'award' && !isLoadingOptions && (() => {
                  const selectedAwardObj = (options?.awards ?? []).find(
                    (a) => String(a.id) === selectedAwardId
                  );
                  const buildTemplateCitation = (
                    awardObj: RosterManagementOptions['awards'][number] | undefined,
                    dateStr: string
                  ) => {
                    if (!awardObj?.citation_template) return '';
                    return interpolateCitationTemplate(awardObj.citation_template, {
                      callsign: member.callsign || member.name || 'Aviator',
                      name: member.name || member.callsign || 'Aviator',
                      grade: member.gradeName || member.grade || '',
                      squadron: member.squadron || 'Global Task Force Overlord',
                      award: awardObj.name,
                      date: dateStr || todayIsoDate(),
                    });
                  };

                  return (
                    <div className="space-y-3.5">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-stone-200">
                          Award <span className="text-amber-400">*</span>
                        </label>
                        <select
                          value={selectedAwardId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSelectedAwardId(nextId);
                            const nextAward = (options?.awards ?? []).find(
                              (a) => String(a.id) === nextId
                            );
                            if (!awardCitationDirty || !awardCitation.trim()) {
                              setAwardCitation(buildTemplateCitation(nextAward, awardIssuedAt));
                              setAwardCitationDirty(false);
                            }
                          }}
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        >
                          <option value="">Select an award...</option>
                          {(options?.awards ?? []).map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} (+{a.xp_value} XP)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-stone-200">
                          Issued Date
                        </label>
                        <input
                          type="date"
                          value={awardIssuedAt}
                          onChange={(e) => setAwardIssuedAt(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-xs font-semibold text-stone-200">
                            Citation
                          </label>
                          {selectedAwardObj?.citation_template && (
                            <button
                              type="button"
                              onClick={() => {
                                setAwardCitation(
                                  buildTemplateCitation(selectedAwardObj, awardIssuedAt)
                                );
                                setAwardCitationDirty(false);
                              }}
                              className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                            >
                              Reset to Template
                            </button>
                          )}
                        </div>
                        <textarea
                          rows={4}
                          value={awardCitation}
                          onChange={(e) => {
                            setAwardCitation(e.target.value);
                            setAwardCitationDirty(true);
                          }}
                          maxLength={2000}
                          placeholder={
                            selectedAwardObj?.citation_template
                              ? 'Citation pre-filled from award template...'
                              : 'Optional commendation citation (logged on the award, Service Record, and Discord announcement)...'
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 leading-relaxed resize-y"
                        />
                        <p className="text-[11px] text-stone-400">
                          Saved on the award issuance and Service Record, and included in the member notification.
                        </p>
                      </div>

                      <label className="flex items-start gap-2.5 p-3 rounded-xl bg-stone-950/70 border border-stone-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={announceAwardDiscord}
                          onChange={(e) => setAnnounceAwardDiscord(e.target.checked)}
                          className="mt-0.5 rounded border-stone-700 bg-stone-950 text-amber-500"
                        />
                        <span className="space-y-0.5">
                          <span className="block text-xs font-semibold text-stone-200">
                            Post to Discord Announcements
                          </span>
                          <span className="block text-[11px] text-stone-400">
                            Off by default so awards are collected into the Monthly Recap brief. Check to immediately publish this award to Discord announcements.
                          </span>
                        </span>
                      </label>
                    </div>
                  );
                })()}

                {/* 6. Issue Certificate */}
                {effectiveModal === 'certificate' && !isLoadingOptions && (
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        Filter Courses
                      </label>
                      <input
                        type="text"
                        value={certFilterText}
                        onChange={(e) => setCertFilterText(e.target.value)}
                        placeholder="Filter by course name, code, or airframe..."
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        Course / Qualification <span className="text-amber-400">*</span>
                      </label>
                      <select
                        value={selectedCertificateId}
                        onChange={(e) => setSelectedCertificateId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      >
                        <option value="">
                          Select a qualification ({availableCertificates.length} available)...
                        </option>
                        {availableCertificates.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.airframe_label}] {c.code ? `${c.code} — ` : ''}
                            {c.name}
                            {c.xp_value > 0 ? ` (+${c.xp_value} XP)` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-stone-400">
                          Started
                        </label>
                        <input
                          type="date"
                          value={certStartedAt}
                          onChange={(e) => setCertStartedAt(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-stone-400">
                          Completed
                        </label>
                        <input
                          type="date"
                          value={certCompletedAt}
                          onChange={(e) => setCertCompletedAt(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-stone-400">
                          Issued
                        </label>
                        <input
                          type="date"
                          value={certIssuedAt}
                          onChange={(e) => setCertIssuedAt(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        />
                      </div>
                    </div>

                    {selectedCertificateId && (
                      <div className="pt-2 border-t border-stone-800 space-y-2.5">
                        <div className="text-xs text-sky-300 font-semibold flex items-center gap-1.5">
                          <span>Qualification Evaluation</span>
                          <span className="text-rose-400">*</span>
                          <span className="text-[11px] font-normal text-stone-400">
                            (Required — attached to member&apos;s Staff Notes)
                          </span>
                        </div>
                        <EvaluationFormBuilder
                          qualifications={evalQualifications}
                          defaultTemplate={defaultEvalTemplate}
                          lockedQualificationId={selectedCertificateId}
                          lockedOutcome="Pass"
                          studentCallsign={member.callsign}
                          onChangeMarkdown={setCertEvalMarkdown}
                          onChangeSuggestedTitle={setCertEvalTitle}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* 7. Add Service Record Entry */}
                {effectiveModal === 'service_record' && !isLoadingOptions && (
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        Entry Type <span className="text-amber-400">*</span>
                      </label>
                      <select
                        value={srType}
                        onChange={(e) => setSrType(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      >
                        {(options?.service_record_types ?? [{ value: 'note', label: 'Note' }]).map(
                          (t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-stone-200">
                        Details <span className="text-amber-400">*</span>
                      </label>
                      <textarea
                        value={srDetails}
                        onChange={(e) => setSrDetails(e.target.value)}
                        rows={4}
                        maxLength={2000}
                        placeholder="Enter service record details..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                  </div>
                )}

                {/* 8. Super Admin: Delete Service Record Entry */}
                {effectiveModal === 'delete_service_record' && pendingDeleteEntry && (
                  <div className="space-y-3 text-xs">
                    <p className="text-stone-300">
                      Are you sure you want to permanently remove this service record entry for{' '}
                      <strong className="text-stone-100">{member.callsign}</strong>? This cannot be
                      undone.
                    </p>
                    <div className="p-3 rounded-xl bg-stone-950 border border-red-500/30 space-y-1">
                      <div className="text-[11px] font-semibold text-red-300">
                        {pendingDeleteEntry.typeLabel}
                      </div>
                      <p className="text-stone-300">{pendingDeleteEntry.details}</p>
                    </div>
                  </div>
                )}

                {/* 9. Council: Remove Certification */}
                {effectiveModal === 'remove_certificate' &&
                  pendingRemoveCertificate &&
                  (() => {
                    const grantedAirframes =
                      pendingRemoveCertificate.airframes &&
                      pendingRemoveCertificate.airframes.length > 0
                        ? pendingRemoveCertificate.airframes
                        : pendingRemoveCertificate.airframe
                          ? [pendingRemoveCertificate.airframe]
                          : [];

                    return (
                      <div className="space-y-3 text-xs">
                        <p className="text-stone-300">
                          Are you sure you want to remove this certification from{' '}
                          <strong className="text-stone-100">{member.callsign}</strong>?
                        </p>

                        <div className="p-3.5 rounded-xl bg-stone-950 border border-red-500/30 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold border ${
                                  pendingRemoveCertificate.isIssued
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                    : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                                }`}
                              >
                                {pendingRemoveCertificate.code}
                              </span>
                              <span className="font-semibold text-stone-100 truncate">
                                {pendingRemoveCertificate.name}
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border shrink-0 ${
                                pendingRemoveCertificate.isIssued
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                  : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                              }`}
                            >
                              {pendingRemoveCertificate.isIssued ? 'QUALIFIED' : 'IN TRAINING'}
                            </span>
                          </div>
                          {pendingRemoveCertificate.isIssued &&
                            pendingRemoveCertificate.issuedAt && (
                              <div className="text-[11px] text-stone-400">
                                Issued {new Date(pendingRemoveCertificate.issuedAt).toLocaleDateString()}
                                {pendingRemoveCertificate.issuedBy
                                  ? ` by ${pendingRemoveCertificate.issuedBy}`
                                  : ''}
                              </div>
                            )}
                        </div>

                        {pendingRemoveCertificate.isIssued ? (
                          <div className="space-y-2">
                            {pendingRemoveCertificate.awardsCampaignAirframe &&
                              grantedAirframes.length > 0 && (
                                <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 text-amber-200 flex items-start gap-2">
                                  <WarningCircle
                                    className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                                    weight="fill"
                                  />
                                  <p className="leading-relaxed">
                                    Removing this qualification will also remove{' '}
                                    <strong className="text-amber-100">
                                      {grantedAirframes.join(', ')}
                                    </strong>{' '}
                                    from {member.callsign}&apos;s airframe list (unless another
                                    issued qualification also grants it).
                                  </p>
                                </div>
                              )}
                            {pendingRemoveCertificate.xpValue > 0 && (
                              <p className="text-[11px] text-stone-400 px-1">
                                <strong className="text-rose-300 font-mono">
                                  -{pendingRemoveCertificate.xpValue.toLocaleString()} XP
                                </strong>{' '}
                                will be deducted from {member.callsign}&apos;s record.
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="p-3 rounded-xl bg-sky-950/25 border border-sky-500/35 text-sky-200">
                            This will remove {member.callsign}&apos;s in-training goal and detach
                            any unqualified in-training airframe or Discord role tied solely to it.
                          </div>
                        )}
                      </div>
                    );
                  })()}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 bg-stone-950 border-t border-stone-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting || airframeBusyId !== null}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-300 cursor-pointer disabled:opacity-40"
                >
                  {effectiveModal === 'airframes' ? 'Close' : 'Cancel'}
                </button>

                {effectiveModal === 'group' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      void runAction(
                        () =>
                          updateMemberRosterGroup(
                            baseUrl,
                            member.id,
                            targetGroup,
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Transfer</span>
                  </button>
                )}

                {effectiveModal === 'squadron' && (
                  <button
                    type="button"
                    disabled={isSubmitting || !selectedSquadronId}
                    onClick={() =>
                      void runAction(
                        () =>
                          assignMemberSquadron(
                            baseUrl,
                            member.id,
                            Number(selectedSquadronId),
                            overrideQualifications,
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Assign Squadron</span>
                  </button>
                )}

                {effectiveModal === 'callsign' && (
                  <button
                    type="button"
                    disabled={
                      isSubmitting ||
                      newCallsign.trim().length < 2 ||
                      callsignReason.trim().length < 2
                    }
                    onClick={() =>
                      void runAction(
                        () =>
                          changeMemberCallsign(
                            baseUrl,
                            member.id,
                            {
                              name: newCallsign.trim(),
                              reason: callsignReason.trim(),
                              update_discord: updateDiscordNick,
                            },
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Update Callsign</span>
                  </button>
                )}

                {effectiveModal === 'xp' && (
                  <button
                    type="button"
                    disabled={
                      isSubmitting ||
                      !Number.isFinite(Number(xpAmount)) ||
                      Number(xpAmount) < 1 ||
                      xpReason.trim().length < 2
                    }
                    onClick={() =>
                      void runAction(
                        () =>
                          adjustMemberXp(
                            baseUrl,
                            member.id,
                            {
                              mode: xpMode,
                              amount: Math.floor(Number(xpAmount)),
                              reason: xpReason.trim(),
                            },
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                      xpMode === 'deduct'
                        ? 'bg-rose-600 hover:bg-rose-500 text-white'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
                    }`}
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>{xpMode === 'deduct' ? 'Deduct XP' : 'Grant XP'}</span>
                  </button>
                )}

                {effectiveModal === 'award' && (
                  <button
                    type="button"
                    disabled={isSubmitting || !selectedAwardId}
                    onClick={() =>
                      void runAction(
                        () =>
                            issueMemberAward(
                              baseUrl,
                              member.id,
                              {
                                award_id: Number(selectedAwardId),
                                issued_at: awardIssuedAt || undefined,
                                citation: awardCitation.trim() || undefined,
                                announce_discord: announceAwardDiscord,
                              },
                              userSession?.accessToken
                            ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Issue Award</span>
                  </button>
                )}

                {effectiveModal === 'certificate' && (
                  <button
                    type="button"
                    disabled={isSubmitting || !selectedCertificateId || certEvalMarkdown.trim().length < 3}
                    onClick={() =>
                      void runAction(
                        async () => {
                          const res = await issueMemberCertificate(
                            baseUrl,
                            member.id,
                            {
                              certificate_id: Number(selectedCertificateId),
                              started_at: certStartedAt || undefined,
                              completed_at: certCompletedAt || undefined,
                              issued_at: certIssuedAt || undefined,
                            },
                            userSession?.accessToken
                          );

                          await createMemberNote(
                            baseUrl,
                            member.id,
                            {
                              category: 'instructor',
                              title: certEvalTitle.trim() || 'Qualification Evaluation',
                              body: certEvalMarkdown.trim(),
                              is_pinned: false,
                            },
                            userSession?.accessToken
                          );

                          return res;
                        },
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Issue Certification</span>
                  </button>
                )}

                {effectiveModal === 'service_record' && (
                  <button
                    type="button"
                    disabled={isSubmitting || srDetails.trim().length < 2}
                    onClick={() =>
                      void runAction(() =>
                        addMemberServiceRecord(
                          baseUrl,
                          member.id,
                          {
                            type: srType,
                            details: srDetails.trim(),
                          },
                          userSession?.accessToken
                        )
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Add Entry</span>
                  </button>
                )}

                {effectiveModal === 'roles' && (
                  <button
                    type="button"
                    disabled={isSubmitting || isLoadingAdmin || !adminRecord}
                    onClick={() =>
                      void runAction(
                        () =>
                          syncAdminUserRoles(
                            baseUrl,
                            member.id,
                            adminRoles,
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Roles</span>
                  </button>
                )}

                {effectiveModal === 'admin_override' && (
                  <button
                    type="button"
                    disabled={isSubmitting || isLoadingAdmin || !adminFormValid || !adminHasChanges}
                    onClick={() =>
                      void runAction(
                        () =>
                          updateAdminMember(
                            baseUrl,
                            member.id,
                            adminPayload(),
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Changes</span>
                  </button>
                )}

                {effectiveModal === 'positions' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      void runAction(
                        () =>
                          updateMemberRosterPositions(
                            baseUrl,
                            member.id,
                            selectedPositions,
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Positions</span>
                  </button>
                )}

                {effectiveModal === 'delete_service_record' && pendingDeleteEntry && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      void runAction(() =>
                        deleteMemberServiceRecord(
                          baseUrl,
                          member.id,
                          pendingDeleteEntry.id,
                          userSession?.accessToken
                        )
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Remove Entry</span>
                  </button>
                )}

                {effectiveModal === 'remove_certificate' && pendingRemoveCertificate && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      void runAction(
                        () =>
                          removeMemberCertificate(
                            baseUrl,
                            member.id,
                            pendingRemoveCertificate.id,
                            userSession?.accessToken
                          ),
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>Remove Certification</span>
                  </button>
                )}
              </div>
          </>
        )}
      </FloatingModalWindow>
    </>
  );
};
