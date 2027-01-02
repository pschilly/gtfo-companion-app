import {
  CalendarEventItem,
  CampaignMapPayload,
  CampaignMapPermissions,
  CompanionPermissions,
  DevImpersonatedUser,
  DevPermissionOverrides,
  DevRosterPermissions,
  DevTrainingPermissions,
  TrainingSortiesPermissions,
  UserTier,
} from '../types';

export const DEV_PERMISSION_STORAGE_KEY = 'gtfo_dev_permission_overrides_v1';

export const DEFAULT_DEV_PERMISSION_OVERRIDES: DevPermissionOverrides = {
  enabled: false,
  presetId: 'default',
  tierOverride: 'default',
  mapPermissions: {},
  trainingPermissions: {},
  rosterPermissions: {},
  forceRecordsReadOnly: false,
  impersonatedUser: null,
  impersonatedPermissions: null,
};

/**
 * Build DevPermissionOverrides from a real user's server-computed CompanionPermissions payload.
 */
export function buildImpersonatedDevOverrides(
  user: DevImpersonatedUser,
  tier: UserTier,
  permissions: CompanionPermissions
): DevPermissionOverrides {
  const cm = permissions.crud.campaign_map;
  const fp = permissions.crud.flight_plans;
  const ts = permissions.crud.training_sorties;
  const cal = permissions.crud.calendar;
  const st = permissions.crud.statistics;
  const ro = permissions.crud.roster;

  return {
    enabled: true,
    presetId: `impersonate:${user.id}`,
    tierOverride: tier,
    isSquadronLeader: Boolean(permissions.is_squadron_leader),
    mapPermissions: {
      canViewMap: Boolean(permissions.views.campaign_map),
      canCreateFlightPlan: Boolean(fp?.can_create),
      canManageFlightPlans: Boolean(fp?.can_manage_any),
      canManageBothCoalitions: Boolean(fp?.can_manage_both_coalitions),
      canManageThreats: Boolean(cm?.can_manage_threats),
      canManageSupportAssets: Boolean(cm?.can_manage_support_assets),
      canCreateTacticalMarkings: Boolean(cm?.can_create_tactical_markings),
      canManageCampaignTacticalMarkings: Boolean(cm?.can_manage_campaign_tactical_markings),
      canManageMissionTacticalMarkings: Boolean(cm?.can_manage_mission_tactical_markings),
      canManageSortieTacticalMarkings: Boolean(cm?.can_manage_sortie_tactical_markings),
      canManageSharedTacticalMarkings: Boolean(cm?.can_manage_shared_tactical_markings),
      canManageSharedCmdsPresets: Boolean(permissions.is_super_admin || permissions.is_council || permissions.is_specialist),
      canViewIsr: Boolean(cm?.can_view_isr),
      canRequestIsr: Boolean(cm?.can_request_isr),
      canManageIsr: Boolean(cm?.can_manage_isr),
      canMarkupIsr: Boolean(cm?.can_markup_isr),
      canEditMissionAor: Boolean(cm?.can_edit_mission_aor),
      canManageProcedures: Boolean(cm?.can_manage_procedures),
      canManageMissionDrawings: Boolean(permissions.is_super_admin || permissions.is_council),
      canManageMapSettings: Boolean(permissions.is_super_admin || permissions.is_council),
      isSuperAdmin: Boolean(permissions.is_super_admin),
      isCouncil: Boolean(permissions.is_council),
    },
    trainingPermissions: {
      canCreateTrainingSortie: Boolean(ts?.can_create),
      canCompleteTrainingSortie: Boolean(ts?.can_complete),
      canCompleteCampaignSortie: Boolean(cal?.can_complete_campaign_sortie),
      canManageSortieCallsigns: Boolean(ts?.can_manage_callsigns || cal?.can_manage_callsigns),
      canEditTrainingSortie: Boolean(ts?.can_edit),
      canDeleteTrainingSortie: Boolean(ts?.can_delete),
      canInvalidateLsoPass: Boolean(st?.can_manage_lso),
      canInvalidateRsoPass: Boolean(st?.can_manage_rso),
    },
    rosterPermissions: {
      canManageMember: Boolean(ro?.can_manage_member),
      canUpdateUser: Boolean(ro?.can_update_user),
      canAssignSquadron: Boolean(ro?.can_assign_squadron),
      canDismissSquadron: Boolean(ro?.can_dismiss_squadron),
      canOverrideSquadronQualification: Boolean(ro?.can_override_squadron_qualification),
    },
    forceRecordsReadOnly: false,
    impersonatedUser: user,
    impersonatedPermissions: permissions,
  };
}

export interface DevPermissionPreset {
  id: string;
  label: string;
  description: string;
  tierOverride: 'default' | UserTier;
  isSquadronLeader?: boolean;
  mapPermissions: Partial<CampaignMapPermissions>;
  trainingPermissions: Partial<DevTrainingPermissions>;
  rosterPermissions: Partial<DevRosterPermissions>;
  forceRecordsReadOnly: boolean;
}

export const DEV_PERMISSION_PRESETS: DevPermissionPreset[] = [
  {
    id: 'default',
    label: 'Default (Live)',
    description: 'Use your real pulled Discord role tier & server permissions.',
    tierOverride: 'default',
    mapPermissions: {},
    trainingPermissions: {},
    rosterPermissions: {},
    forceRecordsReadOnly: false,
  },
  {
    id: 'member',
    label: 'Member',
    description: 'Standard community member — personal flight plans, markings, and own transfer requests.',
    tierOverride: 'community',
    isSquadronLeader: false,
    mapPermissions: {
      canViewMap: true,
      canCreateFlightPlan: true,
      canManageFlightPlans: true,
      canManageBothCoalitions: false,
      canManageThreats: false,
      canManageSupportAssets: false,
      canCreateTacticalMarkings: true,
      canManageCampaignTacticalMarkings: false,
      canManageMissionTacticalMarkings: false,
      canManageSortieTacticalMarkings: false,
      canManageSharedTacticalMarkings: false,
      canManageSharedCmdsPresets: false,
      canViewIsr: false,
      canRequestIsr: false,
      canManageIsr: false,
      canMarkupIsr: false,
      canEditMissionAor: false,
      canManageProcedures: false,
      canManageMissionDrawings: false,
      canManageMapSettings: false,
      isSuperAdmin: false,
      isCouncil: false,
    },
    trainingPermissions: {
      canCreateTrainingSortie: false,
      canCompleteTrainingSortie: false,
      canCompleteCampaignSortie: false,
      canManageSortieCallsigns: false,
      canEditTrainingSortie: false,
      canDeleteTrainingSortie: false,
      canInvalidateLsoPass: false,
      canInvalidateRsoPass: false,
    },
    rosterPermissions: {
      canManageMember: false,
      canUpdateUser: false,
      canAssignSquadron: false,
      canDismissSquadron: false,
      canOverrideSquadronQualification: false,
    },
    forceRecordsReadOnly: false,
  },
  {
    id: 'core',
    label: 'CORE',
    description: 'CORE squadron member — CORE assets, sortie/shared markings, intel reports, and own transfers.',
    tierOverride: 'core',
    isSquadronLeader: false,
    mapPermissions: {
      canViewMap: true,
      canCreateFlightPlan: true,
      canManageFlightPlans: true,
      canManageBothCoalitions: false,
      canManageThreats: false,
      canManageSupportAssets: false,
      canCreateTacticalMarkings: true,
      canManageCampaignTacticalMarkings: false,
      canManageMissionTacticalMarkings: false,
      canManageSortieTacticalMarkings: true,
      canManageSharedTacticalMarkings: true,
      canManageSharedCmdsPresets: false,
      canViewIsr: true,
      canRequestIsr: true,
      canManageIsr: false,
      canMarkupIsr: true,
      canEditMissionAor: false,
      canManageProcedures: false,
      canManageMissionDrawings: false,
      canManageMapSettings: false,
      isSuperAdmin: false,
      isCouncil: false,
    },
    trainingPermissions: {
      canCreateTrainingSortie: false,
      canCompleteTrainingSortie: false,
      canCompleteCampaignSortie: false,
      canManageSortieCallsigns: false,
      canEditTrainingSortie: false,
      canDeleteTrainingSortie: false,
      canInvalidateLsoPass: false,
      canInvalidateRsoPass: false,
    },
    rosterPermissions: {
      canManageMember: false,
      canUpdateUser: false,
      canAssignSquadron: false,
      canDismissSquadron: false,
      canOverrideSquadronQualification: false,
    },
    forceRecordsReadOnly: false,
  },
  {
    id: 'specialist',
    label: 'Specialist',
    description: 'CORE specialist / S3 training staff — training sorties, callsigns, and mission markings.',
    tierOverride: 'core',
    isSquadronLeader: false,
    mapPermissions: {
      canViewMap: true,
      canCreateFlightPlan: true,
      canManageFlightPlans: true,
      canManageBothCoalitions: false,
      canManageThreats: false,
      canManageSupportAssets: false,
      canCreateTacticalMarkings: true,
      canManageCampaignTacticalMarkings: false,
      canManageMissionTacticalMarkings: true,
      canManageSortieTacticalMarkings: true,
      canManageSharedTacticalMarkings: true,
      canManageSharedCmdsPresets: true,
      canViewIsr: true,
      canRequestIsr: true,
      canManageIsr: false,
      canMarkupIsr: true,
      canEditMissionAor: false,
      canManageProcedures: false,
      canManageMissionDrawings: false,
      canManageMapSettings: false,
      isSuperAdmin: false,
      isCouncil: false,
    },
    trainingPermissions: {
      canCreateTrainingSortie: true,
      canCompleteTrainingSortie: true,
      canCompleteCampaignSortie: false,
      canManageSortieCallsigns: true,
      canEditTrainingSortie: true,
      canDeleteTrainingSortie: true,
      canInvalidateLsoPass: false,
      canInvalidateRsoPass: false,
    },
    rosterPermissions: {
      canManageMember: false,
      canUpdateUser: false,
      canAssignSquadron: false,
      canDismissSquadron: false,
      canOverrideSquadronQualification: false,
    },
    forceRecordsReadOnly: false,
  },
  {
    id: 'squadron_leadership',
    label: 'Squadron Leadership',
    description: 'Squadron CO/XO — leadership transfer approval queue, qualifications CRUD, and training sorties.',
    tierOverride: 'core',
    isSquadronLeader: true,
    mapPermissions: {
      canViewMap: true,
      canCreateFlightPlan: true,
      canManageFlightPlans: true,
      canManageBothCoalitions: false,
      canManageThreats: false,
      canManageSupportAssets: false,
      canCreateTacticalMarkings: true,
      canManageCampaignTacticalMarkings: false,
      canManageMissionTacticalMarkings: true,
      canManageSortieTacticalMarkings: true,
      canManageSharedTacticalMarkings: true,
      canManageSharedCmdsPresets: true,
      canViewIsr: true,
      canRequestIsr: true,
      canManageIsr: false,
      canMarkupIsr: true,
      canEditMissionAor: false,
      canManageProcedures: false,
      canManageMissionDrawings: false,
      canManageMapSettings: false,
      isSuperAdmin: false,
      isCouncil: false,
    },
    trainingPermissions: {
      canCreateTrainingSortie: true,
      canCompleteTrainingSortie: true,
      canCompleteCampaignSortie: true,
      canManageSortieCallsigns: true,
      canEditTrainingSortie: true,
      canDeleteTrainingSortie: true,
      canInvalidateLsoPass: false,
      canInvalidateRsoPass: false,
    },
    rosterPermissions: {
      canManageMember: false,
      canUpdateUser: false,
      canAssignSquadron: false,
      canDismissSquadron: false,
      canOverrideSquadronQualification: false,
    },
    forceRecordsReadOnly: false,
  },
  {
    id: 'council_member',
    label: 'Council Member',
    description: 'Full Council permissions across S1–S5, transfer processing, roster, awards, and campaigns.',
    tierOverride: 'core',
    isSquadronLeader: false,
    mapPermissions: {
      canViewMap: true,
      canCreateFlightPlan: true,
      canManageFlightPlans: true,
      canManageBothCoalitions: true,
      canManageThreats: true,
      canManageSupportAssets: true,
      canCreateTacticalMarkings: true,
      canManageCampaignTacticalMarkings: true,
      canManageMissionTacticalMarkings: true,
      canManageSortieTacticalMarkings: true,
      canManageSharedTacticalMarkings: true,
      canManageSharedCmdsPresets: true,
      canViewIsr: true,
      canRequestIsr: true,
      canManageIsr: true,
      canMarkupIsr: true,
      canEditMissionAor: true,
      canManageProcedures: true,
      canManageMissionDrawings: true,
      canManageMapSettings: true,
      isSuperAdmin: false,
      isCouncil: true,
    },
    trainingPermissions: {
      canCreateTrainingSortie: true,
      canCompleteTrainingSortie: true,
      canCompleteCampaignSortie: true,
      canManageSortieCallsigns: true,
      canEditTrainingSortie: true,
      canDeleteTrainingSortie: true,
      canInvalidateLsoPass: true,
      canInvalidateRsoPass: true,
    },
    rosterPermissions: {
      canManageMember: true,
      canUpdateUser: true,
      canAssignSquadron: true,
      canDismissSquadron: true,
      canOverrideSquadronQualification: true,
    },
    forceRecordsReadOnly: false,
  },
  {
    id: 'super_admin',
    label: 'Super Admin',
    description: 'Unrestricted access to every section, including Super Admin catalog management.',
    tierOverride: 'core',
    isSquadronLeader: true,
    mapPermissions: {
      canViewMap: true,
      canCreateFlightPlan: true,
      canManageFlightPlans: true,
      canManageBothCoalitions: true,
      canManageThreats: true,
      canManageSupportAssets: true,
      canCreateTacticalMarkings: true,
      canManageCampaignTacticalMarkings: true,
      canManageMissionTacticalMarkings: true,
      canManageSortieTacticalMarkings: true,
      canManageSharedTacticalMarkings: true,
      canManageSharedCmdsPresets: true,
      canViewIsr: true,
      canRequestIsr: true,
      canManageIsr: true,
      canMarkupIsr: true,
      canEditMissionAor: true,
      canManageProcedures: true,
      canManageMissionDrawings: true,
      canManageMapSettings: true,
      isSuperAdmin: true,
      isCouncil: true,
    },
    trainingPermissions: {
      canCreateTrainingSortie: true,
      canCompleteTrainingSortie: true,
      canCompleteCampaignSortie: true,
      canManageSortieCallsigns: true,
      canEditTrainingSortie: true,
      canDeleteTrainingSortie: true,
      canInvalidateLsoPass: true,
      canInvalidateRsoPass: true,
    },
    rosterPermissions: {
      canManageMember: true,
      canUpdateUser: true,
      canAssignSquadron: true,
      canDismissSquadron: true,
      canOverrideSquadronQualification: true,
    },
    forceRecordsReadOnly: false,
  },
];

export const DEV_ROSTER_PERMISSION_ITEMS: Array<{
  key: keyof DevRosterPermissions;
  label: string;
}> = [
  { key: 'canManageMember', label: 'MemberManagement Section' },
  { key: 'canUpdateUser', label: 'Update:User (Status/Group/Callsign/XP)' },
  { key: 'canAssignSquadron', label: 'AssignUserSquadron' },
  { key: 'canDismissSquadron', label: 'DismissUserSquadron' },
  { key: 'canOverrideSquadronQualification', label: 'OverrideSquadronQualification' },
];

export const DEV_TRAINING_PERMISSION_ITEMS: Array<{
  key: keyof DevTrainingPermissions;
  label: string;
}> = [
  { key: 'canCreateTrainingSortie', label: 'Create Training Missions' },
  { key: 'canCompleteTrainingSortie', label: 'Complete / Edit Training AAR' },
  { key: 'canCompleteCampaignSortie', label: 'Complete / Edit Campaign AAR' },
  { key: 'canManageSortieCallsigns', label: 'Edit RSVP Callsigns' },
  { key: 'canEditTrainingSortie', label: 'Edit Training Missions' },
  { key: 'canDeleteTrainingSortie', label: 'Delete Training Missions' },
  { key: 'canInvalidateLsoPass', label: 'Invalidate / Restore LSO Passes' },
  { key: 'canInvalidateRsoPass', label: 'Invalidate / Restore RSO Passes' },
];

export interface DevMapPermissionToggleDef {
  key: keyof CampaignMapPermissions;
  label: string;
}

export interface DevMapPermissionGroupDef {
  groupLabel: string;
  items: DevMapPermissionToggleDef[];
}

export const DEV_MAP_PERMISSION_GROUPS: DevMapPermissionGroupDef[] = [
  {
    groupLabel: 'Flight Planner',
    items: [
      { key: 'canCreateFlightPlan', label: 'Create Flight Plans' },
      { key: 'canManageFlightPlans', label: 'Access / Edit Flight Plans' },
      { key: 'canManageBothCoalitions', label: 'Manage Both Coalitions' },
    ],
  },
  {
    groupLabel: 'Threats & Support',
    items: [
      { key: 'canManageThreats', label: 'Manage SAMs / Threats' },
      { key: 'canManageSupportAssets', label: 'Manage Support Assets' },
    ],
  },
  {
    groupLabel: 'Tactical Markings',
    items: [
      { key: 'canCreateTacticalMarkings', label: 'Create Personal Markings' },
      { key: 'canManageCampaignTacticalMarkings', label: 'Campaign Scope Markings' },
      { key: 'canManageMissionTacticalMarkings', label: 'Mission Scope Markings' },
      { key: 'canManageSortieTacticalMarkings', label: 'Sortie Scope Markings' },
      { key: 'canManageSharedTacticalMarkings', label: 'Manage Shared Markings' },
      { key: 'canEditMissionAor', label: 'Assign Marking as Mission/Obj AOR' },
    ],
  },
  {
    groupLabel: 'CMDS Presets',
    items: [{ key: 'canManageSharedCmdsPresets', label: 'Manage Shared CMDS Presets' }],
  },
  {
    groupLabel: 'Admin Roles',
    items: [
      { key: 'canManageProcedures', label: 'Manage Airbase Procedures' },
      { key: 'canManageMissionDrawings', label: 'Manage Mission Drawings' },
      { key: 'canManageMapSettings', label: 'Manage Map Settings' },
      { key: 'isCouncil', label: 'Council Member' },
      { key: 'isSuperAdmin', label: 'Super Admin' },
    ],
  },
];

function isOverrideAllowed(overrides: DevPermissionOverrides): boolean {
  return Boolean(import.meta.env.DEV || overrides.impersonatedUser);
}

/**
 * Load persisted dev-only permission overrides when running under Vite dev server (`tauri:dev`).
 */
export function loadDevPermissionOverrides(): DevPermissionOverrides {
  if (!import.meta.env.DEV) {
    return DEFAULT_DEV_PERMISSION_OVERRIDES;
  }
  try {
    const raw = localStorage.getItem(DEV_PERMISSION_STORAGE_KEY);
    if (!raw) return DEFAULT_DEV_PERMISSION_OVERRIDES;
    const parsed = JSON.parse(raw) as Partial<DevPermissionOverrides>;
    return {
      enabled: Boolean(parsed.enabled),
      presetId: typeof parsed.presetId === 'string' ? parsed.presetId : 'default',
      tierOverride:
        parsed.tierOverride === 'guest' ||
        parsed.tierOverride === 'community' ||
        parsed.tierOverride === 'core' ||
        parsed.tierOverride === 'default'
          ? parsed.tierOverride
          : 'default',
      mapPermissions: {
        ...(DEV_PERMISSION_PRESETS.find((p) => p.id === parsed.presetId)?.mapPermissions ?? {}),
        ...(parsed.mapPermissions && typeof parsed.mapPermissions === 'object'
          ? parsed.mapPermissions
          : {}),
      },
      trainingPermissions:
        parsed.trainingPermissions && typeof parsed.trainingPermissions === 'object'
          ? parsed.trainingPermissions
          : {},
      rosterPermissions:
        parsed.rosterPermissions && typeof parsed.rosterPermissions === 'object'
          ? parsed.rosterPermissions
          : {},
      forceRecordsReadOnly: Boolean(parsed.forceRecordsReadOnly),
      impersonatedUser:
        parsed.impersonatedUser && typeof parsed.impersonatedUser === 'object'
          ? parsed.impersonatedUser
          : null,
      impersonatedPermissions:
        parsed.impersonatedPermissions && typeof parsed.impersonatedPermissions === 'object'
          ? parsed.impersonatedPermissions
          : null,
    };
  } catch {
    return DEFAULT_DEV_PERMISSION_OVERRIDES;
  }
}

/**
 * Persist dev-only permission overrides in localStorage when running in dev mode.
 */
export function saveDevPermissionOverrides(overrides: DevPermissionOverrides): void {
  if (!import.meta.env.DEV) {
    return;
  }
  try {
    if (!overrides.enabled) {
      localStorage.removeItem(DEV_PERMISSION_STORAGE_KEY);
    } else {
      localStorage.setItem(DEV_PERMISSION_STORAGE_KEY, JSON.stringify(overrides));
    }
  } catch {
    // Ignore storage errors in dev helper
  }
}

/**
 * Merge live server CampaignMapPermissions with active dev/impersonation overrides.
 */
export function applyDevMapPermissions(
  live: CampaignMapPermissions,
  overrides: DevPermissionOverrides
): CampaignMapPermissions {
  if (!isOverrideAllowed(overrides) || !overrides.enabled) {
    return live;
  }
  return {
    ...live,
    ...overrides.mapPermissions,
  };
}

/**
 * Return a copy of CampaignMapPayload with dev/impersonation permission overrides applied.
 */
export function applyDevOverridesToMapPayload(
  payload: CampaignMapPayload,
  overrides: DevPermissionOverrides
): CampaignMapPayload {
  if (!isOverrideAllowed(overrides) || !overrides.enabled) {
    return payload;
  }
  const permissions = applyDevMapPermissions(payload.permissions, overrides);
  const tacticalMarkings = overrides.forceRecordsReadOnly
    ? (payload.tacticalMarkings || []).map((m) => ({ ...m, can_edit: false }))
    : payload.tacticalMarkings;

  const cmdsPresets = payload.cmdsPresets?.map((p) =>
    p.scope === 'airframe' ? { ...p, can_delete: Boolean(permissions.canManageSharedCmdsPresets) } : p
  );

  return {
    ...payload,
    permissions,
    tacticalMarkings,
    cmdsPresets,
  };
}

/**
 * Apply active dev permission overrides to a CalendarEventItem (Event Calendar & Training Missions).
 */
export function applyDevOverridesToCalendarEvent(
  event: CalendarEventItem,
  overrides: DevPermissionOverrides,
  effectiveTier: UserTier
): CalendarEventItem {
  if (!isOverrideAllowed(overrides) || !overrides.enabled) {
    return event;
  }

  const next: CalendarEventItem = { ...event };

  if (overrides.tierOverride !== 'default') {
    const simCore = effectiveTier === 'core';
    const simBasic = effectiveTier === 'core' || effectiveTier === 'community';
    next.is_core_member = simCore;
    next.has_basic_membership = simBasic;

    if (event.type === 'campaign' && !simCore) {
      next.can_rsvp_campaign = false;
      next.can_rsvp_blufor = false;
      next.can_rsvp_opfor = false;
      next.is_opfor_eligible = false;
      next.can_rsvp_game_master = false;
      next.can_rsvp_jtac = false;
      next.can_rsvp_atc = false;
      next.can_rsvp_gci = false;
      next.rsvp_ineligibility_reason =
        'CORE Member role is required to RSVP for Campaign Sorties.';
    } else if (event.type === 'training' && !simBasic) {
      next.can_rsvp_training = false;
      next.rsvp_ineligibility_reason =
        'Community Member or CORE Member role is required to RSVP for Training Sorties.';
    }
  }

  if (event.type === 'training') {
    const tp = overrides.trainingPermissions || {};
    next.can_complete =
      tp.canCompleteTrainingSortie !== undefined
        ? Boolean(tp.canCompleteTrainingSortie)
        : overrides.forceRecordsReadOnly
          ? false
          : event.can_complete;
    next.can_manage_callsigns =
      tp.canManageSortieCallsigns !== undefined
        ? Boolean(tp.canManageSortieCallsigns)
        : overrides.forceRecordsReadOnly
          ? false
          : event.can_manage_callsigns;
    next.can_edit =
      tp.canEditTrainingSortie !== undefined
        ? Boolean(tp.canEditTrainingSortie)
        : overrides.forceRecordsReadOnly
          ? false
          : event.can_edit;
    next.can_delete =
      tp.canDeleteTrainingSortie !== undefined
        ? Boolean(tp.canDeleteTrainingSortie)
        : overrides.forceRecordsReadOnly
          ? false
          : event.can_delete;
  } else if (event.type === 'campaign') {
    const tp = overrides.trainingPermissions || {};
    next.can_complete =
      tp.canCompleteCampaignSortie !== undefined
        ? Boolean(tp.canCompleteCampaignSortie)
        : overrides.forceRecordsReadOnly
          ? false
          : event.can_complete;
    next.can_manage_callsigns =
      tp.canManageSortieCallsigns !== undefined
        ? Boolean(tp.canManageSortieCallsigns)
        : overrides.forceRecordsReadOnly
          ? false
          : event.can_manage_callsigns;
  } else if (event.type === 'event') {
    const isManager =
      overrides.presetId === 'council_member' ||
      overrides.presetId === 'super_admin' ||
      overrides.presetId === 'squadron_leadership' ||
      overrides.mapPermissions?.isCouncil === true ||
      overrides.mapPermissions?.isSuperAdmin === true;
    const isSpecialistCommunity =
      overrides.presetId === 'specialist' && event.event_category === 'community';
    const canManageEvents = (isManager || isSpecialistCommunity) && !overrides.forceRecordsReadOnly;

    if (overrides.presetId !== 'default' || overrides.forceRecordsReadOnly) {
      next.can_edit = canManageEvents;
      next.can_delete = canManageEvents;
      next.can_manage_attendance = canManageEvents;
      next.can_complete = canManageEvents;
    }
    if (overrides.tierOverride !== 'default') {
      next.can_rsvp_event = effectiveTier === 'community' || effectiveTier === 'core';
    }
  }

  return next;
}

/**
 * Apply active dev permission overrides to S3 Training Sorties collection permissions.
 */
export function applyDevOverridesToTrainingPermissions(
  live: TrainingSortiesPermissions,
  overrides: DevPermissionOverrides,
  effectiveTier: UserTier
): TrainingSortiesPermissions {
  if (!isOverrideAllowed(overrides) || !overrides.enabled) {
    return live;
  }

  const tp = overrides.trainingPermissions || {};
  const can_create =
    tp.canCreateTrainingSortie !== undefined
      ? Boolean(tp.canCreateTrainingSortie)
      : overrides.forceRecordsReadOnly
        ? false
        : live.can_create;

  const can_rsvp =
    overrides.tierOverride !== 'default'
      ? effectiveTier === 'community' || effectiveTier === 'core'
      : live.can_rsvp;

  return {
    can_create,
    can_rsvp,
  };
}
