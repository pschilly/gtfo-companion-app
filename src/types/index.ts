export type UserTier = 'guest' | 'community' | 'core';

export type AssetCategory = 'livery' | 'mod' | 'tool';

export type RequiredTier = 'community' | 'core';

/**
 * Defines whether an asset is mandatory or optional:
 * - 'required_all': Mandatory for all GTFO members (Community Members & CORE Members)
 * - 'required_core': Mandatory for CORE Members
 * - 'optional': Optional modification or livery package
 */
export type RequirementLevel = 'required_all' | 'required_core' | 'optional';

export type NavigationTab =
  | 'home'
  | 'news'
  | 'servers'
  | 'dashboard'
  | 'transfer_requests'
  | 'flight_log'
  | 'dossier_replays'
  | 'checklist'
  | 'airframes'
  | 'qualifications'
  | 'awards'
  | 'service_record'
  | 'evaluation_reports'
  | 'atc'
  | 'efb'
  | 'airbase_operations'
  | 'campaigns'
  | 'calendar'
  | 'liveries'
  | 'mods'
  | 'library'
  | 'settings'
  | 'squadrons'
  | 'roster'
  | 'elections'
  | 'training_overview'
  | 'qualifications_zone'
  | 'lesson_library'
  | 'instructors'
  | 'training_missions'
  | 'training_maps'
  | 'instructor_zone'
  | 'statistics'
  | 'replays'
  | 'hero_images'
  | 'awards_manage'
  | 'admin_dashboard'
  | 'admin_campaign_assets'
  | 'admin_airframes'
  | 'admin_ranks'
  | 'admin_rack_badges'
  | 'admin_dcs_servers'
  | 'admin_notification_templates'
  | 'admin_companion_assets'
  | 'admin_adoption'
  | 'admin_roles'
  | 'admin_discord_sync'
  | 'admin_year_in_review'
  | 'year_in_review';

export type StatisticsSubTab = 'overview' | 'lso_board' | 'rso_board';

export type MemberPosition = string;

export interface SquadronAssignment {
  code: string; // e.g., '507th FS', '449th TFS', 'VF-141', '19th AAB'
  name: string;
  nickname: string;
  role: string;
  primaryAirframe: string;
  radioCallsign: string;
  emblemUrl: string;
  rosterUrl?: string;
}

export interface QualifiedAirframe {
  id: number;
  name: string;
  abbreviation: string;
  dcsEntity: string;
  imageUrl?: string | null;
  isPrimary: boolean;
  isPilot: boolean;
  isCrew: boolean;
  isInstructor: boolean;
  role: string;
  roleLabel: string;
  status: string;
  discordRole?: string | number;
  squadron?: string;
}

export interface CertificateRequirement {
  skill: string;
  benchmarks: string;
}

export interface MemberCertificate {
  id: number;
  code: string;
  name: string;
  slug: string;
  description: string;
  requirements?: CertificateRequirement[];
  xpValue: number;
  airframe: string;
  airframeAbbreviation?: string;
  airframes?: string[];
  awardedRole?: string;
  awardsCampaignAirframe?: boolean;
  status: string;
  isIssued: boolean;
  progress?: number | null;
  startedAt?: string;
  completedAt?: string;
  issuedAt?: string;
  issuedBy?: string;
}

export interface AwardRequirement {
  requirement: string;
}

export interface AwardIssuance {
  id: number;
  issuedAt: string;
  issuedBy?: string;
  citation?: string | null;
}

export interface MemberAward {
  id: number;
  name: string;
  category: string;
  description: string;
  citation?: string | null;
  requirements?: AwardRequirement[];
  xpValue: number;
  issuedAt: string;
  issuedBy?: string;
  ribbonUrl?: string | null;
  medalUrl?: string | null;
  issueCount: number;
  numeralAlignment?: string;
  numeralType?: string;
  numeralUrl?: string | null;
  issuances?: AwardIssuance[];
}

export interface AdminPositionDetail {
  id: number;
  name: string;
  slug: string;
  discordRole?: string | number;
}

export type ServiceRecordType =
  | 'note'
  | 'enlistment'
  | 'squadron'
  | 'grade'
  | 'certificate'
  | 'xp_award'
  | 'xp_penalty'
  | 'callsign_change'
  | 'operation-sortie'
  | 'opfor-sortie'
  | 'training-sortie'
  | 'augmentee-sortie'
  | string;

export interface ServiceRecordEntry {
  id: number;
  type: ServiceRecordType;
  typeLabel: string;
  color: 'gray' | 'success' | 'warning' | 'info' | 'danger' | string;
  details: string;
  isAugmentee?: boolean;
  createdAt?: string | null;
}

export interface ServiceRecordStats {
  totalRsvps: number;
  attended: number;
  absent: number;
  pending: number;
  rate: number | null;
  rateFormatted: string;
  totalEntries: number;
}

export type WalkthroughStatus = 'shown' | 'dismissed' | 'completed';

export interface WalkthroughState {
  seen: boolean;
  version: number;
  status: WalkthroughStatus;
  seenAt: string | null;
}

export interface MemberPortalProfile {
  discordId: string;
  callsign: string;
  avatarUrl?: string | null;
  dcsUcid?: string | null;
  flightIdentifier?: string | null;
  rosterTier: 'CORE' | 'Community';
  /** Grade abbreviation exactly as the API sends it, e.g. 'G12'. */
  grade: string;
  gradeTitle: string;
  /** Empty when the API sends no insignia. */
  gradeIconUrl: string;
  xp: number;
  /** Null when the API sends no threshold. */
  currentGradeXpRequired: number | null;
  remainingXp?: number;
  /** Null when progress is not known. */
  tierPercentage?: number | null;
  isMaxGrade?: boolean;
  timeServedMonths: number;
  timeServedLabel: string;
  joinedAt: string;
  adminPosition?: string | null;
  adminPositions?: string[];
  primaryAdminPosition?: string | null;
  adminPositionDetails?: AdminPositionDetail[];
  isCouncilMember?: boolean;
  isSquadronLeader?: boolean;
  isSpecialist?: boolean;
  nextGrade?: {
    grade: string;
    title?: string;
    /** Null when the API sends no threshold. */
    xpRequired: number | null;
    insigniaUrl?: string;
  };
  position: MemberPosition;
  squadronAssignment: SquadronAssignment | null;
  secondarySquadronAssignment?: SquadronAssignment | null;
  qualifiedAirframes: QualifiedAirframe[];
  certificates: MemberCertificate[];
  awards: MemberAward[];
  awardsCount: number;
  ribbonRackBadges?: RibbonRackBadge[];
  ribbonRackUrl?: string | null;
  serviceRecords?: ServiceRecordEntry[];
  serviceRecordStats?: ServiceRecordStats;
  bravoZulu?: MemberNoteItem[];
  evaluationReports?: MemberNoteItem[];
  flightHoursLogged: number;
  homeLayout?: HomeLayoutPreferences | null;
  walkthroughState?: WalkthroughState | null;
  permissions?: CompanionPermissions | null;
  portalSyncSource: 'portal_api' | 'discord_fallback';
  lastPortalSyncAt: string;
}

export type CompanionSectionKey =
  | 'news'
  | 'servers'
  | 'calendar'
  | 'squadrons'
  | 'squadron_manage'
  | 'roster'
  | 'elections'
  | 'transfer_requests'
  | 'campaigns'
  | 'campaign_map'
  | 'atc'
  | 'airbase_operations'
  | 'qualifications'
  | 'training_maps'
  | 'training_missions'
  | 'instructor_zone'
  | 'statistics'
  | 'statistics_lso'
  | 'statistics_rso'
  | 'assets'
  | 'core_assets'
  | 'hero_images'
  | 'awards_manage'
  | 'admin_campaign_assets'
  | 'admin_airframes'
  | 'admin_ranks'
  | 'admin_rack_badges'
  | 'admin_dcs_servers'
  | 'admin_notification_templates'
  | 'admin_companion_assets'
  | 'admin_squadrons'
  | 'admin_adoption'
  | 'admin_roles'
  | 'admin_discord_sync'
  | 'admin_year_in_review';

export type CompanionViewPermissions = Record<CompanionSectionKey, boolean>;

export interface HeroImagesPermissions {
  can_submit: boolean;
  can_manage: boolean;
  can_approve: boolean;
  can_update: boolean;
  can_delete: boolean;
}

export interface AwardsManagePermissions {
  can_view: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
  can_reorder: boolean;
  can_manage: boolean;
}

export interface SquadronManagementPermissions {
  can_view_management: boolean;
  can_manage_leadership: boolean;
  can_manage_admin: boolean;
  can_assign_all_positions: boolean;
  can_manage_roster_membership: boolean;
  managed_squadron_ids: number[];
}

export interface TransferRequestsPermissions {
  can_submit: boolean;
  can_approve_departing: boolean;
  can_approve_incoming: boolean;
  can_process: boolean;
  can_reject: boolean;
  can_view_queue: boolean;
  can_view_all: boolean;
}

export type TransferRequestStatus =
  | 'pending'
  | 'approved_by_leadership'
  | 'processed'
  | 'rejected'
  | 'cancelled';

export type TransferRequestType = 'squadron_transfer' | 'group_transfer';

export type TransferRequestApprovalState = 'pending' | 'approved';

export type TransferRequestScope = 'mine' | 'queue' | 'process' | 'all';

export type TransferRequestGroupValue = 'core' | 'community';

export interface TransferRequestSquadronRef {
  id: number;
  name: string;
  slug?: string | null;
  image_url?: string | null;
}

export interface TransferRequestUserRef {
  id: number;
  name: string;
  discord_id?: string | null;
  avatar_url?: string | null;
}

export interface TransferRequestApproverRef {
  id: number;
  name: string;
}

export interface TransferRequestItem {
  id: number;
  type: TransferRequestType;
  status: TransferRequestStatus;
  departing_approval: TransferRequestApprovalState;
  incoming_approval: TransferRequestApprovalState;
  user_note: string | null;
  admin_note: string | null;
  created_at: string | null;
  updated_at: string | null;
  processed_at: string | null;
  requester: TransferRequestUserRef | null;
  current_squadron: TransferRequestSquadronRef | null;
  target_squadron: TransferRequestSquadronRef | null;
  target_group: TransferRequestGroupValue | null;
  departing_approver: TransferRequestApproverRef | null;
  incoming_approver: TransferRequestApproverRef | null;
  can_cancel: boolean;
  can_approve_departing: boolean;
  can_approve_incoming: boolean;
  can_reject: boolean;
  can_process: boolean;
}

export interface TransferOptionsResponse {
  success: boolean;
  current_squadron: TransferRequestSquadronRef | null;
  current_group: TransferRequestGroupValue | null;
  target_squadrons: TransferRequestSquadronRef[];
  target_groups: Array<{ value: TransferRequestGroupValue; label: string }>;
  active_requests: {
    squadron_transfer: boolean;
    group_transfer: boolean;
  };
}

export interface TransferRequestListResponse {
  success: boolean;
  requests: TransferRequestItem[];
  total: number;
}

export interface TransferRequestDetailResponse {
  success: boolean;
  request: TransferRequestItem;
}

export interface TransferRequestActionResponse {
  success: boolean;
  request?: TransferRequestItem;
  note?: string;
}

export type MemberNoteCategory =
  | 'administrative'
  | 'leadership'
  | 'instructor'
  | 'instructor_note'
  | 'kudos';

export type MemberNoteVisibility =
  | 'private_admin'
  | 'private_leadership'
  | 'private_instructor'
  | 'public';

export type MemberNoteStatus = 'pending_review' | 'approved' | 'rejected' | 'hidden';

export interface MemberNoteUserRef {
  id: number;
  name: string;
  callsign: string;
  discord_id?: string | null;
  avatar_url?: string | null;
}

export interface MemberNoteItem {
  id: number;
  user_id: number;
  author_id: number;
  category: MemberNoteCategory;
  category_label: string;
  visibility: MemberNoteVisibility;
  visibility_label: string;
  status: MemberNoteStatus;
  status_label: string;
  title: string | null;
  body: string;
  is_pinned: boolean;
  created_at: string | null;
  updated_at: string | null;
  edited_at?: string | null;
  is_edited?: boolean;
  edited_by?: number | null;
  editor?: MemberNoteUserRef | null;
  deleted_at: string | null;
  is_deleted: boolean;
  subject: MemberNoteUserRef | null;
  author: MemberNoteUserRef | null;
  reviewed_by: number | null;
  reviewer: MemberNoteUserRef | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  vetoed_by: number | null;
  vetoer: MemberNoteUserRef | null;
  vetoed_at: string | null;
  veto_reason: string | null;
  notified_at: string | null;
  can_edit: boolean;
  can_pin: boolean;
  can_approve: boolean;
  can_reject: boolean;
  can_veto: boolean;
  can_restore: boolean;
  can_delete: boolean;
  can_comment?: boolean;
  comments?: MemberNoteComment[];
}

export interface MemberNoteComment {
  id: number;
  member_note_id: number;
  author_id: number;
  body: string;
  mentioned_user_ids: number[];
  author: MemberNoteUserRef | null;
  created_at: string | null;
  edited_at?: string | null;
  is_edited?: boolean;
  edited_by?: number | null;
  editor?: MemberNoteUserRef | null;
  can_edit?: boolean;
  can_delete: boolean;
}

export interface MemberNotesPermissions {
  can_view_admin_notes: boolean;
  can_view_leadership_notes: boolean;
  can_view_instructor_notes: boolean;
  can_create_admin_note: boolean;
  can_create_leadership_note: boolean;
  can_create_instructor_note: boolean;
  can_nominate_kudos: boolean;
  can_create_direct_kudos: boolean;
  can_review_kudos_queue: boolean;
  can_veto: boolean;
  can_restore: boolean;
  can_view_audit: boolean;
}

export interface MemberNotesSubjectPermissions extends MemberNotesPermissions {
  is_self: boolean;
  can_view_staff_notes: boolean;
  allowed_categories: MemberNoteCategory[];
}

export interface MemberNotesCounts {
  all: number;
  administrative: number;
  leadership: number;
  instructor: number;
  instructor_note: number;
  kudos: number;
  pinned: number;
  pending_review: number;
  rejected: number;
  hidden: number;
  deleted: number;
}

export interface MemberNotesListResponse {
  success: boolean;
  notes: MemberNoteItem[];
  counts: MemberNotesCounts;
  subject_permissions: MemberNotesSubjectPermissions;
  viewer_permissions: MemberNotesPermissions;
}

export interface KudosReviewQueueCounts {
  pending: number;
  vetoed: number;
  rejected: number;
  deleted: number;
  all_audit: number;
}

export interface KudosReviewQueueResponse {
  success: boolean;
  notes: MemberNoteItem[];
  counts: KudosReviewQueueCounts;
}

export interface CompanionPermissions {
  roles: string[];
  is_super_admin: boolean;
  is_council: boolean;
  is_strict_council: boolean;
  is_squadron_leader: boolean;
  is_squadron_leadership?: boolean;
  is_instructor?: boolean;
  is_specialist?: boolean;
  is_core: boolean;
  views: CompanionViewPermissions;
  crud: {
    announcements: AnnouncementPermissions;
    elections: {
      can_view: boolean;
      can_create: boolean;
      can_update: boolean;
      can_manage_nominations: boolean;
      can_manage_phases: boolean;
      can_manage_elections: boolean;
    };
    training_sorties: {
      can_create: boolean;
      can_edit: boolean;
      can_delete: boolean;
      can_complete: boolean;
      can_rsvp: boolean;
      can_manage_callsigns: boolean;
    };
    calendar: {
      can_complete_campaign_sortie: boolean;
      can_rsvp_campaign_blufor: boolean;
      can_rsvp_campaign_opfor: boolean;
      can_manage_callsigns: boolean;
      can_create_event: boolean;
      can_manage_events: boolean;
      can_manage_event_attendance: boolean;
      allowed_event_categories?: CalendarEventCategory[];
    };
    flight_plans: {
      can_create: boolean;
      can_manage_any: boolean;
      can_manage_both_coalitions: boolean;
    };
    campaign_map: {
      can_manage_threats: boolean;
      can_manage_support_assets: boolean;
      can_create_tactical_markings: boolean;
      can_manage_campaign_tactical_markings: boolean;
      can_manage_mission_tactical_markings: boolean;
      can_manage_sortie_tactical_markings: boolean;
      can_manage_shared_tactical_markings: boolean;
      can_view_isr: boolean;
      can_request_isr: boolean;
      can_markup_isr: boolean;
      can_manage_isr: boolean;
      can_edit_mission_aor: boolean;
      can_manage_procedures?: boolean;
      can_refresh_warehouse: boolean;
    };
    statistics: {
      can_manage_lso: boolean;
      can_manage_rso: boolean;
    };
    roster: {
      can_manage_member: boolean;
      can_update_user: boolean;
      can_assign_squadron: boolean;
      can_dismiss_squadron: boolean;
      can_override_squadron_qualification: boolean;
      can_view_applicants?: boolean;
      can_process_applicants?: boolean;
    };
    hero_images: HeroImagesPermissions;
    awards: AwardsManagePermissions;
    qualifications?: {
      can_create: boolean;
      can_update: boolean;
      can_delete: boolean;
      can_manage: boolean;
    };
    missions?: {
      can_create: boolean;
      can_update: boolean;
      can_delete: boolean;
      can_manage: boolean;
    };
    airbase_procedures?: {
      can_view: boolean;
      can_create: boolean;
      can_update: boolean;
      can_delete: boolean;
      can_manage: boolean;
    };
    intel_reports?: {
      can_create: boolean;
      can_manage_any: boolean;
    };
    super_admin?: {
      can_manage_campaign_assets: boolean;
      can_manage_airframes: boolean;
      can_manage_ranks: boolean;
      can_manage_dcs_servers?: boolean;
      can_manage_notification_templates?: boolean;
      can_manage_companion_assets?: boolean;
      can_manage_squadrons?: boolean;
      can_view_adoption?: boolean;
      can_manage_roles?: boolean;
      can_manage_discord_sync?: boolean;
    };
    squadrons?: SquadronManagementPermissions;
    transfer_requests: TransferRequestsPermissions;
    member_notes?: MemberNotesPermissions;
  };
}

export type DcsTheatre =
  | 'Caucasus'
  | 'PersianGulf'
  | 'Syria'
  | 'SinaiMap'
  | 'MarianaIslands'
  | 'Kola'
  | 'Afghanistan'
  | 'Iraq'
  | 'Nevada';

export interface RouteWaypoint {
  index: number;
  name: string;
  lat: number;
  lon: number;
  altFeet: number;
  speedKnots: number;
  x?: number;
  y?: number;
  action?: string;
  notes?: string;
}

export interface FlightPlanAirframe {
  id: number;
  name: string;
  abbreviation: string;
  dcs_entity: string;
  image_url?: string | null;
  is_dtc_compatible?: boolean;
}

export interface FlightPlanSquadron {
  id: number;
  name: string;
  abbreviation: string;
  patch_url?: string | null;
}

export interface RouteSummary {
  waypoint_count: number;
  min_altitude_feet: number | null;
  max_altitude_feet: number | null;
  min_speed_knots: number | null;
  max_speed_knots: number | null;
  total_distance_nm?: number | null;
  estimated_flight_time_formatted?: string | null;
  leg_count?: number | null;
}

export type FlightPlanRouteSummary = RouteSummary;

export interface FlightPlanDownloadUrls {
  dtc: string | null;       // null if airframe is not DTC-compatible
  dcs_route: string;        // .lua route preset file
  pdf: string;              // PDF kneeboard packet
  custom_airspace?: string | null; // JF-17 Custom Airspace (.ini)
  jf17_airspace?: string | null;   // alias
}

export interface FlightPlanDivert {
  name: string;
  icao?: string;
}

export interface FlightPlanRoutePoint {
  index: number;
  name: string;
  lat: number;
  lng: number;
  alt: number;
  speed: number;
  tot?: string | null;
  mgrs?: string | null;
  ddm?: string | null;
  lldm?: string | null;
  dms?: string | null;
  remarks?: string | null;
  notes?: string | null;
  action?: string | null;
  type?: string | null;
  sequence?: number | 'divert';
  is_divert?: boolean;
  is_lantirn?: boolean;
  is_additional?: boolean;
  is_target?: boolean;
  is_fix?: boolean;
  procedure_type?: string | null;
  procedure_name?: string | null;
  elev?: number | string | null;
  drop_alt?: number | string | null;
  drop_spd?: number | string | null;
  attack_heading?: number | string | null;
  weapon?: string | null;
  station?: string | null;
  activity?: string | null;
  color?: string | null;
  /** AH-64D DTC point type id and three-character ident. */
  ah64_type?: number | null;
  ah64_ident?: string | null;
  transitSpeed?: number | null;
  R1?: boolean;
  R2?: boolean;
  R3?: boolean;
  x?: number;
  y?: number;
}

export interface FlightPlanSummary {
  id: number;
  identifier: string;             // Permanent FP ID (e.g. "FP-B7K9Q") - READ ONLY
  name: string;                   // Display / custom name or callsign
  callsign: string;
  description: string | null;
  color: string;
  is_opfor: boolean;
  is_private: boolean;
  is_assigned_to_mission: boolean;
  is_creator: boolean;
  is_slotted: boolean;
  is_signed_up: boolean;
  is_filed: boolean;              // true if filed with ATC
  filed_at: string | null;        // ISO 8601 timestamp (e.g. "2026-10-22T14:02:18+00:00")
  departure_airfield: string | null;
  destination_airfield: string | null;
  diverts: Array<FlightPlanDivert | string>;
  launch_time: string | null;
  fuel_amount: string | null;
  flight_rules: 'VFR' | 'IFR' | string;
  coordinate_format?: 'LATLON' | 'MGRS' | string;
  remarks: string | null;
  formatted_loadout: string | null;
  route_summary: RouteSummary;
  airframe_id?: number | null;
  airframe: {
    id: number;
    name: string;
    abbreviation: string;
    dcs_entity: string;
    image_url?: string | null;
    is_dtc_compatible: boolean;
  } | null;
  squadron_id?: number | null;
  squadron: {
    id: number;
    name: string;
    abbreviation: string;
    patch_url?: string | null;
  } | null;
  campaign_id?: number | null;
  campaign?: {
    id: number;
    name: string;
    slug?: string;
    theatre?: string | null;
    is_training?: boolean;
  } | null;
  mission_id?: number | null;
  mission?: {
    id: number;
    name: string;
    status: string;
    start_time?: string | null;
    mission_time?: string | null;
  } | null;
  sortie_id?: number | null;
  sortie?: {
    id: number;
    name: string;
    sortie_number: number;
    scheduled_at?: string | null;
    has_aar?: boolean;
  } | null;
  flight_id?: number | null;
  flight?: {
    id: number;
    callsign: string;
  } | null;
  creator?: {
    id: number;
    name: string;
    callsign: string;
    discord_id: string | null;
  } | null;
  is_dtc_compatible: boolean;
  can_edit?: boolean;
  can_delete?: boolean;
  can_file_atc?: boolean;
  detail_url?: string;
  download_urls: FlightPlanDownloadUrls;
  file_atc_url?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface FlightPlanCommsEntry {
  type?: string;
  label?: string;
  name?: string;
  frequency: string;
  channel?: string | number;
  modulation?: string;
  notes?: string;
  [key: string]: any;
}

export interface FlightPlanDetail extends FlightPlanSummary {
  tasking_id?: number | null;
  tasking?: Record<string, any> | null;
  route_points: Array<FlightPlanRoutePoint>;
  loadout?: Record<string, unknown> | string | null;
  station_loadout?: Record<string, string>;
  comms_ladder?: FlightPlanCommsEntry[] | Record<string, any> | null;
  default_comms_ladder?: {
    task_force?: FlightPlanCommsEntry[] | Record<string, any>;
    squadron?: FlightPlanCommsEntry[] | Record<string, any>;
    support?: FlightPlanCommsEntry[] | Record<string, any>;
    tankers?: FlightPlanCommsEntry[] | Record<string, any>;
    awacs?: FlightPlanCommsEntry[] | Record<string, any>;
    [key: string]: any;
  };
  /**
   * Optional airfield charts returned on detailed flight plan payload.
   */
  airfield_charts?: FlightPlanAirfieldChartsResponse;
  airfield_frequencies?: Record<string, FlightPlanCommsEntry[]> | Array<any>;
  avionics?: {
    mids: Record<string, unknown> | null;
    cmds: Record<string, unknown> | null;
    sa: Record<string, unknown> | null;
    geolines: Record<string, unknown> | null;
    dest_points: Record<string, unknown> | null;
  };
  mids_settings?: {
    mids_a_channel?: string | number | null;
    mids_a_name?: string | null;
    mids_a_notes?: string | null;
    mids_b_channel?: string | number | null;
    mids_b_name?: string | null;
    mids_b_notes?: string | null;
    net_label?: string | null;
    lead_stn?: string | null;
    [key: string]: any;
  } | null;
  cmds_settings?: Record<string, any> | Array<any> | null;
  sa_settings?: Record<string, any> | null;
  geo_lines_settings?: Record<string, any> | null;
  dest_points_settings?: Array<Record<string, any>> | Record<string, any> | null;
  f14_plot_lines_settings?: Record<string, any> | null;
  jf17_airspace_settings?: Record<string, any> | null;
  ah64_settings?: Record<string, any> | null;
  overhead_pattern?: Record<string, any> | null;
  sequence_colors?: Record<number, string> | null;
  comm1?: FlightPlanCommsEntry[];
  comm2?: FlightPlanCommsEntry[];
  comms_ladder_by_radio?: Record<string, FlightPlanCommsEntry[]>;
  gun_loadout?: string | null;
  countermeasures_loadout?: string | null;
  flight_plan_id?: number;
  can_edit?: boolean;
  can_delete?: boolean;
  can_file_atc?: boolean;
  is_f18?: boolean;
  is_f16?: boolean;
  is_f14?: boolean;
  is_f14_bu?: boolean;
  is_jf17?: boolean;
  is_ah64?: boolean;
  has_cmds?: boolean;
  has_mids?: boolean;
  metadata?: Record<string, unknown> | null;
}

export interface FiledFlightPlansResponse {
  total: number;
  plans: FlightPlanSummary[];
}

export interface FileAtcResponse {
  success: boolean;
  message: string;
  filed_at?: string | null;
  plan?: FlightPlanSummary | FlightPlanDetail;
}

export interface ActiveSortie {
  id: number;
  name: string;
  sortie_number: number;
  scheduled_at: string;
  signup_cutoff_at?: string | null;
  is_signup_open: boolean;
  has_aar: boolean;
  mission_id?: number | null;
  mission_name: string;
  mission_status?: string | null;
  campaign_name: string;
  theatre: string;
  notes?: string | null;
}

export interface ActiveSortieResponse {
  active_sortie: ActiveSortie | null;
  total: number;
  plans: FlightPlanSummary[];
}

export interface MemberFlightPlansResponse {
  member?: {
    id: number;
    callsign: string;
    discord_id: string;
    dcs_ucid?: string | null;
  };
  total: number;
  missions_count: number;
  authored_count: number;
  private_count: number;
  plans: FlightPlanSummary[];
}

export interface DcsDtcData {
  format: 'dcs_native_dtc' | 'dcs_dtc_mod';
  fileName: string;
  aircraft: string;
  targetSubfolder: 'DataCartridge' | 'DTC';
  radioPresets: {
    radioName: string;
    channels: { channel: number; frequencyMhz: string; label: string }[];
  }[];
  waypoints: RouteWaypoint[];
  cmsProgram?: string;
  bingoFuelLbs?: number;
  rawPayload: Record<string, unknown>;
}

export interface RouteToolPresetData {
  presetName: string;
  theatre: DcsTheatre;
  aircraft: string;
  waypoints: RouteWaypoint[];
}

export interface AtcKneeboardItem {
  id: string;
  title: string;
  fileName: string;
  aircraftFolder: string; // e.g. 'F-16C_50', 'FA-18C_hornet', or 'ALL' (root Kneeboard)
  pageType: 'briefing_card' | 'comms_matrix' | 'approach_plate' | 'mission_miz';
  downloadUrl?: string;
  generatedSvgContent?: string;
}

export interface AtcFlightPlanPackage {
  id: string;
  operationName: string;
  missionTitle: string;
  missionDate: string;
  zuluTime: string;
  theatre: DcsTheatre;
  squadron: string;
  callsign: string;
  aircraft: string;
  tasking: string;
  depAirfield: string;
  arrAirfield: string;
  altAirfield?: string;
  cruiseAlt: string;
  packageCommander: string;
  tacticalSummary: string;
  requiredTier: RequiredTier;
  dtcPackage: DcsDtcData;
  routePreset: RouteToolPresetData;
  kneeboards: AtcKneeboardItem[];
}

export interface InstalledAtcState {
  installedDtcIds: Record<string, { installedPath: string; installedAt: string }>;
  mergedRoutePresets: Record<string, { theatre: DcsTheatre; filePath: string; mergedAt: string }>;
  installedKneeboardIds: Record<string, { installedPath: string; installedAt: string }>;
}

export interface AssetItem {
  id: string;
  name: string;
  description: string;
  category: AssetCategory;
  aircraftOrModule: string;
  version: string;
  author: string;
  imagePreviewUrl: string;
  previewGallery?: { label: string; url: string }[];
  targetFolder: string;
  installFolderName: string;
  githubRepo?: string;
  githubBranch?: string;
  githubPathPrefixes?: string[];
  fileCount?: number;
  requiredTier: RequiredTier;
  requirementLevel: RequirementLevel;
  downloadUrl: string;
  archiveSubfolder?: string;
  sha256: string;
  fileSizeBytes: number;
  updatedAt: string;
  changelog?: string[];
  tags?: string[];
  featured?: boolean;
  isExternal?: boolean;
  externalUrl?: string;
  detectionPath?: string;
}

export interface AssetManifest {
  schemaVersion: number;
  communityName: string;
  manifestVersion: string;
  generatedAt: string;
  announcement?: {
    title: string;
    message: string;
    type: 'info' | 'warning' | 'tactical';
  };
  assets: AssetItem[];
}

export interface InstalledAssetRecord {
  assetId: string;
  name: string;
  category: AssetCategory;
  aircraftOrModule: string;
  installedVersion: string;
  targetFolder: string;
  installFolderName: string;
  installedPath: string;
  installedAt: string;
  sha256: string;
  extractedFiles: string[];
}

export interface DiscordUserSession {
  id: string;
  username: string;
  globalName: string;
  discriminator: string;
  avatarUrl: string | null;
  guildId: string;
  isGuildMember: boolean;
  roleIds: string[];
  tier: UserTier;
  accessToken?: string;
  hasPortalToken?: boolean;
  portalTokenExpiresAt?: string | null;
  serverNickname?: string | null;
  authenticatedAt: string;
}

export interface DcsPathCandidate {
  label: string;
  path: string;
  exists: boolean;
  variant: 'openbeta' | 'release' | 'custom';
}

export interface DcsEnvironmentInfo {
  activeSavedGamesPath: string;
  detectedCandidates: DcsPathCandidate[];
  savedGamesRoot: string;
  activeWorldRootPath: string;
  detectedWorldCandidates: DcsPathCandidate[];
}

export interface Jf17AirspaceInstallResult {
  filePath: string;
  directoryPath: string;
  fileName: string;
  fileSizeBytes?: number;
}

export interface DownloadProgressEvent {
  assetId: string;
  stage: 'queued' | 'connecting' | 'downloading' | 'verifying' | 'extracting' | 'completed' | 'error';
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
  message: string;
}

export type InstallQueueItemStatus = 'queued' | 'active' | 'completed' | 'error';

export interface InstallQueueItem {
  assetId: string;
  name: string;
  category: AssetCategory;
  aircraftOrModule: string;
  version: string;
  fileSizeBytes: number;
  status: InstallQueueItemStatus;
  errorMessage?: string;
}

export interface InstallBatchState {
  id: string;
  label: string;
  items: InstallQueueItem[];
  startedAt: number;
  completedAt: number | null;
}

export interface ManualDownloadResult {
  outputPath: string;
  openFolderPath: string;
  fileCount: number;
  totalBytes: number;
  savedAsArchive: boolean;
}

export interface TelemetryLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warn' | 'error';
  source: 'SYSTEM' | 'AUTH' | 'MANIFEST' | 'INSTALLER' | 'PORTAL' | 'ATC';
  message: string;
}

export interface WindowPreferences {
  startMinimized: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
}

export type NotificationCategory = 'app' | 'livery' | 'mod' | 'flight_plan' | 'calendar' | 'announcement' | 'download';

export interface AppNotification {
  id: string;
  serverId?: string;
  fingerprint?: string;
  title: string;
  message: string;
  category: NotificationCategory;
  timestamp: string; // ISO string
  read: boolean;
  actionTab?: NavigationTab;
  actionAssetId?: string;
  actionEventUid?: string;
  actionFlightPlanId?: string | number;
  actionAnnouncementId?: number;
  metadata?: Record<string, unknown>;
}

export interface EnlistmentApplicant {
  id: number;
  name: string;
  callsign: string;
  discord_id: string | null;
  email: string | null;
  avatar: string | null;
  applied_at: string | null;
  timezone: string;
  airframe_id: number | null;
  airframe_name: string | null;
  how_found: string | null;
  how_found_detail: string | null;
  source: 'discord_modal' | 'portal' | string;
  application_thread_id: string | null;
  agreements: {
    over_18: boolean;
    english_proficiency: boolean;
    read_charter: boolean;
    agreed_coc: boolean;
  };
}

export type ReleaseChannel = 'live' | 'beta';

export interface AppSettings {
  dcsSavedGamesPath: string;
  dcsWorldRootPath: string;
  autoDetectDcsPath: boolean;
  autoSyncOnStartup: boolean;
  verifyFileHash: boolean;
  memberPortalApiUrl: string;
  releaseChannel: ReleaseChannel;
  hasConfirmedDcsPath?: boolean;
  startMinimized: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
  enableDesktopNotifications: boolean;
  notifyAppUpdates: boolean;
  notifyAssetUpdates: boolean;
  notifyFlightPlans: boolean;
  notifyCalendarEvents: boolean;
  notifyAnnouncements: boolean;
  calendarReminderMinutes: number[];
  calendarRemindOnlyAttending: boolean;
  pollingIntervalMinutes: number;
  /** S3: User-tracked qualification IDs in progress in the LMS */
  trackedQualificationIds: number[];
  /** S3: Interactive checklist checkpoints keyed by `${certId}_${skillIdx}_${itemIdx}` */
  completedQualificationCheckpoints: Record<string, boolean>;
  /** Home: Optional campaign ID pinned to the Home page dashboard widget */
  pinnedCampaignId?: number | null;
  /** Map: Default distance unit used when the Campaign Map opens */
  mapDistanceUnit: MapDistanceUnit;
  /** Map: Flight path route tick marks (time in minutes, range in the active distance unit) */
  mapRouteTicks: MapRouteTickConfig;
  /** Map: Show leg doghouses (heading / distance / ETE boxes) along flight paths */
  mapDoghouses: 'on' | 'off';
  /** Optional executable path for opening kneeboard PDFs (empty string = System Default) */
  pdfViewerPath: string;
  /** Auto-clean exported FP-* PDFs & kneeboards older than N days on startup (0 = Off) */
  kneeboardAutoCleanDays: number;
  tacviewExecutablePath?: string;
  replaysDownloadPath?: string;
}

export interface KneeboardExportFileEntry {
  path: string;
  fileName: string;
  folder: string;
  folderLabel: string;
  planPrefix: string;
  extension: string;
  sizeBytes: number;
  modifiedMs: number;
}

export interface KneeboardExportStats {
  kneeboardRoot: string;
  exportFileCount: number;
  exportPlanCount: number;
  exportTotalBytes: number;
  tempPdfDir: string;
  tempPdfCount: number;
  tempPdfBytes: number;
  files: KneeboardExportFileEntry[];
}

export interface ClearKneeboardExportsResult {
  deletedFiles: number;
  freedBytes: number;
  remainingFiles: number;
  deletedTempPdfs: number;
  freedTempBytes: number;
}

export interface DetectedPdfViewer {
  id: string;
  name: string;
  path: string;
  kind: 'browser' | 'viewer' | string;
}

export interface TacviewDetectionResult {
  installed: boolean;
  executablePath: string | null;
  versionLabel: string | null;
  defaultReplayDir: string;
}

export interface ReplayDownloadResult {
  filePath: string;
  fileName: string;
  bytesWritten: number;
  launchedTacview: boolean;
}

export interface ReplayCacheStats {
  cacheDir: string;
  fileCount: number;
  totalBytes: number;
}

export interface ClearReplayCacheResult {
  deletedFiles: number;
  freedBytes: number;
  remainingFiles: number;
}

export interface TacviewReplayRecord {
  id: string;
  node_name: string | null;
  server_name: string | null;
  path: string | null;
  filename: string | null;
  size: number;
  duration: number;
  title: string;
  reference_time: string | null;
  recording_time: string | null;
  data_source: string | null;
  data_recorder: string | null;
  aircraft_count: number;
}

export interface TacviewReplayAircraft {
  object_id: number | string | null;
  type: string | null;
  name: string | null;
  pilot: string | null;
  group_name: string | null;
  created_offset: number | null;
  deleted_offset: number | null;
  duration_seconds: number | null;
}

export interface TacviewReplayListResponse {
  replays: TacviewReplayRecord[];
  total: number;
  offset: number;
  limit: number;
  indexed: boolean;
  servers: string[];
  scope: 'all' | 'mine';
  resolved_pilot: string | null;
  pilot_source: 'dcs_nickname' | 'callsign' | 'custom' | null;
  dcs_nickname: string | null;
  callsign: string | null;
  available: boolean;
  error: string | null;
}

export interface TacviewReplayDetailResponse {
  recording: TacviewReplayRecord;
  aircraft: TacviewReplayAircraft[];
  flights: string[];
}

export interface TacviewReplayPilotsResponse {
  pilots: string[];
  query: string;
  available: boolean;
  error: string | null;
}

export type MapDistanceUnit = 'nm' | 'km';

export interface MapRouteTickConfig {
  type: 'off' | 'time' | 'range';
  interval: number;
}

export interface RibbonRackBadge {
  id: number;
  code: string;
  name: string;
  badgeUrl: string;
  variant?: 'standard' | 'instructor' | 'xo' | 'co';
  location: 'above' | 'below' | 'bottom';
  alignment: 'left' | 'center' | 'right';
  precedence: number;
  kind: 'flight' | 'support' | 'service' | 'special';
  category?: string | null;
  supportSpecialty?: string | null;
  airframe?: string | null;
  issuedAt?: string | null;
}

export interface TaskForceRibbon {
  id: number;
  name: string;
  description?: string | null;
  ribbonUrl: string;
  medalUrl?: string | null;
  issueCount?: number;
  numeralAlignment?: 'left' | 'center' | 'right' | string;
  numeralUrl?: string | null;
}

export interface TaskForceMember {
  id: number;
  name: string;
  callsign: string;
  discordId?: string | number | null;
  group: 'CORE' | 'Community' | string;
  tier: 'CORE' | 'Community' | string;
  isCore: boolean;
  status: string;
  avatar?: string | null;
  grade: string;
  gradeName: string;
  rank: string;
  insigniaUrl?: string | null;
  squadron?: string | null;
  squadronAbbreviation?: string | null;
  squadronEmblemUrl?: string | null;
  position?: string | null;
  flightIdentifier?: string | null;
  primaryAirframe?: string | null;
  primaryAirframeAbbreviation?: string | null;
  adminPositions?: string[];
  primaryAdminPosition?: string | null;
  isCouncil?: boolean;
  isCouncilMember?: boolean;
  isLeadership?: boolean;
  isSquadronLeader?: boolean;
  isSpecialist?: boolean;
  ribbons?: TaskForceRibbon[];
  ribbonRackBadges?: RibbonRackBadge[];
  ribbonRackUrl?: string | null;
  xp: number;
  enlistedAt?: string | null;
  certificatesCount?: number;
  awardsCount?: number;
}

export interface RosterMemberPermissions {
  can_manage_member: boolean;
  can_update_status: boolean;
  can_update_group: boolean;
  can_change_callsign: boolean;
  can_manage_xp: boolean;
  can_manage_positions?: boolean;
  can_assign_squadron: boolean;
  can_dismiss_squadron: boolean;
  can_override_squadron_qualification: boolean;
  can_issue_award?: boolean;
  can_add_service_record?: boolean;
  can_delete_service_record?: boolean;
  can_issue_certificate?: boolean;
  can_remove_certificate?: boolean;
  can_manage_airframes?: boolean;
  is_council: boolean;
  is_super_admin: boolean;
}

export interface RosterManagementOptions {
  awards: Array<{
    id: number;
    name: string;
    xp_value: number;
    ribbon_url?: string | null;
    citation_template?: string | null;
  }>;
  squadrons: Array<{
    id: number;
    name: string;
    abbreviation?: string | null;
    required_certificates: Array<{ id: number; name: string }>;
  }>;
  certificates: Array<{
    id: number;
    code?: string | null;
    name: string;
    airframe_label: string;
    xp_value: number;
  }>;
  service_record_types: Array<{
    value: string;
    label: string;
  }>;
  available_positions?: string[];
  airframes?: Array<{
    id: number;
    name: string;
    abbreviation?: string | null;
    squadron_name?: string | null;
    image_url?: string | null;
  }>;
}

export interface RosterMemberSquadronEntry {
  id: number;
  name: string;
  abbreviation?: string | null;
  nickname?: string | null;
  role?: string | null;
  emblemUrl?: string | null;
  position: string;
  positionCode?: string | null;
  flightIdentifier?: string | null;
}

export interface RosterMemberGradeProgression {
  currentGrade: string;
  currentGradeName: string;
  currentXp: number;
  currentGradeXp: number;
  currentInsigniaUrl?: string | null;
  nextGrade?: string | null;
  nextGradeName?: string | null;
  nextGradeXp?: number | null;
  nextInsigniaUrl?: string | null;
  remainingXp: number;
  percentage: number;
  tierPercentage: number;
  isMaxGrade: boolean;
  perks?: string[];
  nextPerks?: string[];
}

export interface RosterMemberDetail extends TaskForceMember {
  slug?: string | null;
  hasDcsUcid?: boolean;
  statusLabel?: string;
  statusColor?: string;
  appliedAt?: string | null;
  timeServedMonths?: number;
  timeServedLabel?: string;
  squadronId?: number | null;
  squadronNickname?: string | null;
  squadronRole?: string | null;
  positionCode?: string | null;
  squadrons?: RosterMemberSquadronEntry[];
  adminPositionDetails?: AdminPositionDetail[];
  roles?: string[];
  gradeProgression?: RosterMemberGradeProgression | null;
  qualifiedAirframes: QualifiedAirframe[];
  certificates: MemberCertificate[];
  awards: MemberAward[];
  serviceRecords: ServiceRecordEntry[];
  serviceRecordStats: ServiceRecordStats;
  flightStats?: PersonalFlightStats | null;
  dcsAvailable?: boolean;
  bravoZulu?: MemberNoteItem[];
  bravoZuluCount?: number;
  evaluationReports?: MemberNoteItem[];
  evaluationReportsCount?: number;
  portalUrl?: string | null;
}

export interface RosterMemberDetailResponse {
  success: boolean;
  member: RosterMemberDetail;
  viewer_permissions: RosterMemberPermissions;
  portal_url?: string | null;
}

export interface SquadronOperatedAirframe {
  id: number;
  name: string;
  abbreviation: string;
  dcsEntity?: string;
  imageUrl?: string | null;
}

export interface SquadronCallsignEntry {
  callsign: string;
  purpose?: string | null;
  airframe?: string | null;
}

export interface SquadronDetail {
  id: number;
  slug: string;
  code: string;
  abbreviation: string;
  name: string;
  nickname?: string | null;
  role: string;
  primaryAirframe?: string | null;
  description?: string | null;
  emblemUrl: string;
  callsigns?: SquadronCallsignEntry[];
  frequencies?: Array<{
    name?: string;
    frequency?: string;
    modulation?: string;
    description?: string;
    notes?: string;
  }>;
  liveries?: string[];
  discordRole?: string | number | null;
  pilotsCount?: number;
  airframes?: SquadronOperatedAirframe[];
  sortOrder?: number;
}

export interface QualificationInstructor {
  id: number;
  name: string;
  callsign: string;
  discord_id?: string | null;
  avatar_url?: string | null;
  rank?: string | null;
  squadron?: string | null;
  is_primary?: boolean;
}

export interface InstructorTopicGroup {
  airframe_id: number;
  specialty_key?: string | null;
  topic: string;
  abbreviation?: string | null;
  squadron?: string | null;
  instructors: QualificationInstructor[];
  instructor_count: number;
}

export interface QualificationAirframeOption {
  id: number;
  name: string;
  abbreviation?: string | null;
  squadron?: string | null;
}

export interface QualificationCourse {
  id: number;
  code: string;
  name: string;
  slug: string;
  category: string;
  supportSpecialty?: string | null;
  description?: string | null;
  airframeId?: number | null;
  airframeIds?: number[];
  airframe?: string | null;
  airframeAbbreviation?: string | null;
  airframes?: string[];
  awardsCampaignAirframe?: boolean;
  awardedRole?: string | null;
  inTrainingDiscordRole?: string | null;
  in_training_discord_role?: string | null;
  badgeUrl?: string | null;
  instructorBadgeUrl?: string | null;
  xoBadgeUrl?: string | null;
  coBadgeUrl?: string | null;
  badgeLocation?: 'above' | 'below';
  badgeAlignment?: 'left' | 'center' | 'right';
  badgePrecedence?: number;
  xpValue: number;
  requirements: CertificateRequirement[];
  evaluationTemplate?: Array<{
    id?: string;
    category?: string | null;
    metric: string;
    required?: boolean;
  }>;
  totalHops?: number;
  sortOrder?: number;
  publishedAt?: string | null;
  instructors?: QualificationInstructor[];
}

export interface IntegrityCheckResult {
  valid: boolean;
  missingFiles: string[];
  modifiedFiles: string[];
  checkedCount: number;
}

export interface DcsNicknameInfo {
  currentNickname: string | null;
  nicknames: string[];
  filePath: string;
  fileExists: boolean;
}

export interface ChecklistSummary {
  isModsComplete: boolean;
  isLiveriesComplete: boolean;
  isNickComplete: boolean;
  isDcsBotLinked: boolean;
  completedSteps: number;
  totalSteps: number;
  pendingCount: number;
  allComplete: boolean;
}

export type CalendarEventType = 'campaign' | 'training' | 'event';

export type CalendarEventCategory = 'meeting' | 'community' | 'administrative' | 'briefing';

export type EventXpRewardOption = 0 | 100 | 500 | 1000 | 2500 | 5000;

export const EVENT_XP_REWARD_OPTIONS: readonly EventXpRewardOption[] = [
  0,
  100,
  500,
  1000,
  2500,
  5000,
] as const;

export interface CalendarEventAttendee {
  id: number;
  user_id: number;
  callsign: string;
  flight_callsign?: string | null;
  discord_id?: string | null;
  airframe_id?: number | null;
  airframe_name?: string | null;
  airframe_abbreviation?: string | null;
  role: string;
  role_label: string;
  is_support?: boolean;
  is_opfor: boolean;
  is_present?: boolean | null;
  xp_awarded?: boolean;
  is_augmentee?: boolean;
  checked_in_at?: string | null;
  squadron_name?: string | null;
  squadron_abbreviation?: string | null;
  notes?: string | null;
}

export interface CalendarEventMyRsvp {
  id: number;
  airframe_id?: number | null;
  airframe_name?: string | null;
  airframe_abbreviation?: string | null;
  role: string;
  role_label: string;
  is_support?: boolean;
  is_opfor: boolean;
  callsign?: string | null;
  flight_callsign?: string | null;
  checked_in_at?: string | null;
  notes?: string | null;
}

export interface CalendarRsvpRoleOption {
  value: string;
  label: string;
}

export interface CalendarAuthorizedCallsignOption {
  callsign: string;
  purpose?: string | null;
  airframe_id?: number | null;
  is_primary_for_airframe?: boolean;
  label?: string | null;
}

export interface CalendarRsvpAirframeOption {
  id: number;
  name: string;
  abbreviation: string;
  label?: string;
  dcs_entity?: string;
  image_url?: string | null;
  is_primary?: boolean;
  status?: string;
  squadron_id?: number | null;
  squadron_name?: string | null;
  squadron_abbreviation?: string | null;
  authorized_callsigns?: CalendarAuthorizedCallsignOption[];
  allowed_roles: CalendarRsvpRoleOption[];
}

export interface CalendarSupportRoleOption {
  value: string;
  label: string;
  short_label?: string;
  eligible: boolean;
}

export interface CalendarRsvpOptions {
  is_core_member?: boolean;
  has_basic_membership?: boolean;
  is_opfor_squadron_member?: boolean;
  is_squadron_777?: boolean;
  can_rsvp_campaign_blufor?: boolean;
  can_rsvp_campaign_opfor?: boolean;
  can_rsvp_training?: boolean;
  campaign_airframes: CalendarRsvpAirframeOption[];
  training_airframes: CalendarRsvpAirframeOption[];
  support_roles?: CalendarSupportRoleOption[];
}

export interface CalendarEventItem {
  uid: string; // e.g., "campaign-12" or "training-5"
  id: number;
  type: CalendarEventType;
  type_label: string;
  category_badge: string;
  name: string;
  title: string;
  subtitle?: string | null;
  scheduled_at: string;
  signup_cutoff_at?: string | null;
  has_cutoff: boolean;
  is_signup_open: boolean;
  is_concluded: boolean;
  has_aar: boolean;
  theatre?: string | null;
  server?: string | null;
  notes?: string | null;
  campaign_id?: number | null;
  campaign_name?: string | null;
  campaign_abbreviation?: string | null;
  mission_id?: number | null;
  mission_name?: string | null;
  sortie_number?: number | null;
  trainer_name?: string | null;
  trainer_discord_id?: string | null;
  allow_opfor: boolean;
  opfor_slots?: number | null;
  opfor_count?: number;
  is_opfor_eligible: boolean;
  has_available_opfor_slots: boolean;
  observations?: IntelObservationItem[];
  munitions?: SortieMunitionItem[];
  is_core_member?: boolean;
  is_opfor_squadron_member?: boolean;
  is_squadron_777?: boolean;
  has_basic_membership?: boolean;
  can_rsvp_blufor?: boolean;
  can_rsvp_opfor?: boolean;
  can_rsvp_campaign?: boolean;
  can_rsvp_training?: boolean;
  rsvp_ineligibility_reason?: string | null;
  game_master_slots?: number;
  game_master_count?: number;
  has_available_game_master_slots?: boolean;
  can_rsvp_game_master?: boolean;
  jtac_slots?: number;
  jtac_count?: number;
  has_available_jtac_slots?: boolean;
  can_rsvp_jtac?: boolean;
  atc_slots?: number;
  atc_count?: number;
  has_available_atc_slots?: boolean;
  can_rsvp_atc?: boolean;
  gci_slots?: number;
  gci_count?: number;
  has_available_gci_slots?: boolean;
  can_rsvp_gci?: boolean;
  attendee_count: number;
  blufor_count: number;
  is_attending: boolean;
  my_rsvp?: CalendarEventMyRsvp | null;
  attendees: CalendarEventAttendee[];
  discord_event_url?: string | null;
  discord_thread_url?: string | null;
  aar_discord_url?: string | null;
  portal_url?: string | null;
  our_losses?: string | null;
  enemy_losses?: string | null;
  aar_notes?: string | null;
  concluded_at?: string | null;
  ping_core?: boolean;
  core_pinged_at?: string | null;
  ping_targets?: string[];
  pinged_targets?: string[];
  can_complete?: boolean;
  can_manage_callsigns?: boolean;
  training_map_id?: number | null;
  training_map_name?: string | null;
  training_map_slug?: string | null;
  training_map_dcs_server?: string | null;
  training_map_theatre?: string | null;
  notes_html?: string | null;
  can_edit?: boolean;
  can_delete?: boolean;
  event_category?: CalendarEventCategory | null;
  category_color?: string | null;
  ends_at?: string | null;
  location?: string | null;
  hero_image_mode?: CalendarEventHeroImageMode | null;
  hero_image_url?: string | null;
  description?: string | null;
  xp_reward?: number;
  check_in_enabled?: boolean;
  requires_aar?: boolean;
  recurrence_group_id?: string | null;
  recurrence_frequency?: string | null;
  discord_scheduled_event_id?: string | null;
  post_discord_announcement?: boolean;
  discord_announcement_channel?: string | null;
  discord_announcement_mentions?: string[];
  creator_name?: string | null;
  creator_discord_id?: string | null;
  can_manage_attendance?: boolean;
  can_rsvp_event?: boolean;
}

export interface CalendarAugmenteeSubmission {
  user_id: number;
  discord_id?: string | null;
  airframe_id?: number | null;
  role?: string;
  is_opfor?: boolean;
  flight_callsign?: string | null;
  notes?: string | null;
}

export type IntelAffiliation = 'hostile' | 'friendly' | 'neutral' | 'unknown';
export type IntelObservationCategory =
  | 'air'
  | 'rotary'
  | 'air_defense'
  | 'ground'
  | 'naval'
  | 'infrastructure';
export type IntelObservationStatus =
  | 'observed'
  | 'engaged'
  | 'damaged'
  | 'destroyed'
  | 'relocated'
  | 'inactive';
export type IntelObservationConfidence =
  | 'confirmed'
  | 'probable'
  | 'possible'
  | 'unverified';
export type IntelQuantityQualifier = 'exact' | 'estimated' | 'at_least';

export type IntelFreshnessTier = 'fresh' | 'aging' | 'stale' | 'faded' | 'permanent';

export interface IntelObservationItem {
  id?: number;
  campaignId?: number;
  missionId?: number | null;
  missionIntelId?: number | null;
  sortieId?: number | null;
  reportedByUserId?: number | null;
  reportedByName?: string | null;
  affiliation: IntelAffiliation;
  category: IntelObservationCategory;
  unitName: string;
  dcsEntity?: string | null;
  callsignOrDesignation?: string | null;
  status: IntelObservationStatus;
  quantity: number;
  quantityQualifier?: IntelQuantityQualifier;
  confidence: IntelObservationConfidence;
  weapon?: string | null;
  sectorLabel?: string | null;
  lat?: number | null;
  lng?: number | null;
  observedAt?: string | null;
  ageDays?: number;
  freshnessScore?: number;
  freshnessTier?: IntelFreshnessTier;
  source?: 'manual' | 'dcs_bot' | 'ai_draft' | string;
  externalEventId?: string | null;
  isPvp?: boolean;
  isTeamkill?: boolean;
  notes?: string | null;
}

export interface IntelObservationInput {
  id?: number;
  unit_name: string;
  dcs_entity?: string | null;
  affiliation: IntelAffiliation;
  category: IntelObservationCategory;
  status: IntelObservationStatus;
  quantity: number;
  quantity_qualifier?: IntelQuantityQualifier;
  confidence: IntelObservationConfidence;
  weapon?: string | null;
  sector_label?: string | null;
  lat?: number | null;
  lng?: number | null;
  observed_at?: string | null;
  source?: 'manual' | 'dcs_bot' | 'ai_draft';
  external_event_id?: string | null;
  reported_by_user_id?: number | null;
  is_pvp?: boolean;
  is_teamkill?: boolean;
  notes?: string | null;
}

export interface SortieMunitionItem {
  id?: number;
  campaignId?: number;
  missionId?: number | null;
  sortieId?: number;
  userId?: number | null;
  pilotName?: string | null;
  airframe?: string | null;
  weaponName: string;
  shots: number;
  hits: number;
  kills: number;
  hitRate?: number | null;
  pkRate?: number | null;
  source?: 'manual' | 'dcs_bot' | string;
}

export interface SortieMunitionInput {
  user_id?: number | null;
  airframe?: string | null;
  weapon_name: string;
  shots: number;
  hits: number;
  kills: number;
  source?: 'manual' | 'dcs_bot';
}

export interface DcsUnitCatalogItem {
  id: number;
  dcsType: string;
  displayName: string;
  category: IntelObservationCategory;
  defaultAffiliation: IntelAffiliation;
  samSystemId?: number | null;
  maxRangeNm?: number | null;
  source: string;
  isVerified: boolean;
}

export interface CampaignOrbatUnitGroup {
  unitName: string;
  dcsEntity?: string | null;
  category: IntelObservationCategory;
  observed: number;
  engaged: number;
  damaged: number;
  destroyed: number;
  inactive: number;
  relocated: number;
  confirmedCount: number;
  dcsVerifiedCount: number;
  lastSeenAt?: string | null;
  lastSector?: string | null;
  weaponsUsed: string[];
  ageDays?: number;
  freshnessScore?: number;
  freshnessTier?: IntelFreshnessTier;
}

export interface CampaignOrbatSummary {
  success: boolean;
  campaignId: number;
  summary: {
    activeHostileAir: number;
    activeHostileIads: number;
    activeHostileGround: number;
    activeHostileNaval: number;
    activeHostileInfra: number;
    confirmedEnemyKillsAir: number;
    confirmedEnemyKillsIads: number;
    confirmedEnemyKillsGround: number;
    confirmedEnemyKillsTotal: number;
    damagedEnemyTotal: number;
    friendlyLossesTotal: number;
    friendlyLossesAir: number;
    dcsVerifiedCount: number;
    manualCount: number;
    totalObservations: number;
    totalMunitionsFired: number;
    totalMunitionsHits: number;
    totalMunitionsKills: number;
    staleHostileCount?: number;
    exchangeRatio?: number | null;
    airExchangeRatio?: number | null;
  };
  hostileUnits: CampaignOrbatUnitGroup[];
  friendlyLosses: CampaignOrbatUnitGroup[];
  munitionsExpended: Array<{
    weaponName: string;
    shots: number;
    hits: number;
    kills: number;
    hitRate?: number | null;
    pkRate?: number | null;
  }>;
}

export interface TelemetryPreviewResponse {
  success: boolean;
  dcsAvailable: boolean;
  serverName?: string;
  windowStart?: string;
  windowEnd?: string;
  pilotsScanned?: number;
  sortiesMatched?: number;
  missingUcidCount?: number;
  teamkillsExcluded?: number;
  newUnitsRegistered?: string[];
  observations?: Array<IntelObservationItem & { selected?: boolean }>;
  munitions?: SortieMunitionItem[];
  warnings?: string[];
  error?: string;
}

export interface SubmitCalendarCompletePayload {
  discord_id?: string;
  notes?: string | null;
  aar_notes?: string | null;
  our_losses?: string | null;
  enemy_losses?: string | null;
  attendance?: Record<number, boolean>;
  augmentees?: CalendarAugmenteeSubmission[];
  observations?: IntelObservationInput[];
  munitions?: SortieMunitionInput[];
}

export interface CalendarEventsResponse {
  year: number;
  month: number;
  month_name: string;
  range_start: string;
  range_end: string;
  latest_event_date?: string | null;
  latest_event_year?: number | null;
  latest_event_month?: number | null;
  total: number;
  campaign_count: number;
  training_count: number;
  event_count?: number;
  attending_count: number;
  rsvp_options: CalendarRsvpOptions;
  events: CalendarEventItem[];
}

export interface CalendarRsvpResponse {
  success: boolean;
  message?: string;
  error?: string;
  event?: CalendarEventItem;
  rsvp_options?: CalendarRsvpOptions;
}

export interface CalendarDiscordChannelOption {
  value: string;
  key: string;
  label: string;
  group: string;
  image_url?: string | null;
}

export interface CalendarDiscordRoleMentionOption {
  target_key: string;
  label: string;
  description?: string | null;
}

export interface CalendarDiscordSquadronOption {
  id: number;
  target_key: string;
  name: string;
  abbreviation?: string | null;
  nickname?: string | null;
  emblem_url?: string | null;
  has_discord_role: boolean;
}

export interface CalendarDiscordMemberOption {
  id: number;
  target_key: string;
  name: string;
  discord_id: string;
  squadron_abbreviation?: string | null;
}

export interface CalendarDiscordOptionsResponse {
  success: boolean;
  channels: CalendarDiscordChannelOption[];
  role_mentions: CalendarDiscordRoleMentionOption[];
  squadrons: CalendarDiscordSquadronOption[];
  members: CalendarDiscordMemberOption[];
  xp_options: number[];
  default_hero_image_url?: string;
  event_categories: Array<{
    value: CalendarEventCategory;
    label: string;
    badge: string;
    color: string;
  }>;
}

export type RecurrenceFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly';

export type CalendarEventHeroImageMode = 'default' | 'custom' | 'none';

export interface CalendarEventWritePayload {
  type: CalendarEventCategory;
  title: string;
  description?: string | null;
  location?: string | null;
  hero_image_mode?: CalendarEventHeroImageMode;
  hero_image_data_url?: string | null;
  scheduled_at: string;
  ends_at?: string | null;
  signup_cutoff_at?: string | null;
  xp_reward: number;
  is_recurring?: boolean;
  recurrence_frequency?: RecurrenceFrequency | null;
  recurrence_end_mode?: 'count' | 'until' | null;
  recurrence_count?: number | null;
  recurrence_until?: string | null;
  post_discord_announcement?: boolean;
  discord_announcement_channel?: string | null;
  discord_announcement_mentions?: string[];
  scope?: 'single' | 'future';
}

export interface CalendarEventAttendancePayload {
  attendance: Record<number, boolean>;
  additional_user_ids?: number[];
  finalize?: boolean;
}

export interface UpcomingCheckInFlightPlan {
  id: number;
  identifier: string;
  name: string;
  callsign?: string | null;
  airframe_id?: number | null;
  airframe_name?: string | null;
  airframe_abbreviation?: string | null;
  squadron_id?: number | null;
  squadron_name?: string | null;
  squadron_abbreviation?: string | null;
  departure_airfield?: string | null;
  destination_airfield?: string | null;
  theatre?: string | null;
  match_reason: 'assigned' | 'airframe' | 'squadron' | 'sortie';
  is_dtc_compatible: boolean;
  is_jf17_airspace_compatible: boolean;
  dtc_url?: string | null;
  dcs_route_url?: string | null;
  custom_airspace_url?: string | null;
  pdf_url?: string | null;
}

export interface UpcomingSortieCheckInItem {
  uid: string;
  type: 'campaign' | 'training';
  event_id: number;
  title: string;
  subtitle?: string | null;
  scheduled_at: string;
  theatre?: string | null;
  server?: string | null;
  checked_in_at?: string | null;
  is_checked_in: boolean;
  rsvp: {
    id: number;
    role: string;
    role_label: string;
    callsign?: string | null;
    is_opfor: boolean;
    airframe_id?: number | null;
    airframe_name?: string | null;
    airframe_abbreviation?: string | null;
    squadron_id?: number | null;
    squadron_name?: string | null;
    squadron_abbreviation?: string | null;
  };
  mission_assets: {
    briefing: {
      campaign_id?: number | null;
      campaign_name?: string | null;
      campaign_slug?: string | null;
      mission_id?: number | null;
      mission_name?: string | null;
      training_map_id?: number | null;
      training_map_name?: string | null;
      portal_url?: string | null;
      discord_thread_url?: string | null;
      discord_event_url?: string | null;
    };
    flight_plans: UpcomingCheckInFlightPlan[];
  };
}

export interface UpcomingCheckInsResponse {
  checkins: UpcomingSortieCheckInItem[];
  count: number;
  window_hours: number;
}

export interface SortieCheckInResponse {
  success: boolean;
  message: string;
  checkin?: UpcomingSortieCheckInItem;
}

export type HomeWidgetId =
  | 'task_force_news'
  | 'upcoming_sorties'
  | 'filed_flight_plans'
  | 'pinned_campaign'
  | 'my_flight_plans'
  | 'dossier_summary'
  | 'tracked_qualifications'
  | 'qualified_airframes';

export type HomeWidgetColSpan = 4 | 6 | 8 | 12;

export interface HomeWidgetItem {
  id: HomeWidgetId;
  enabled: boolean;
  colSpan: HomeWidgetColSpan;
  order: number;
}

export interface HomeLayoutPreferences {
  version: number;
  updatedAt: string;
  pinnedCampaignId?: number | null;
  widgets: HomeWidgetItem[];
}

export interface CampaignResourcePool {
  key: 'command_points' | 'airframe_credits' | 'isr_credits' | 'logistics_points' | string;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  balance: number;
}

export interface CampaignSortieAttendeeItem {
  id: number;
  userId?: number | null;
  callsign: string;
  flightCallsign?: string | null;
  discordId?: string | null;
  airframeId?: number | null;
  airframeName?: string | null;
  airframeAbbreviation?: string | null;
  role: string;
  roleLabel: string;
  isSupport: boolean;
  isOpfor: boolean;
  isPresent?: boolean | null;
  xpAwarded: boolean;
  isAugmentee?: boolean;
  squadronName?: string | null;
  squadronAbbreviation?: string | null;
}

export interface CampaignSortieBdaMediaItem {
  url: string;
  isVideo: boolean;
  extension: string;
  filename: string;
}

export interface CampaignMissionSortieBrief {
  id: number;
  calendarEventUid: string;
  sortieNumber: number;
  name: string;
  scheduledAt?: string | null;
  signupCutoffAt?: string | null;
  isSignupOpen: boolean;
  isConcluded: boolean;
  hasAar: boolean;
  canComplete?: boolean;
  canManageCallsigns?: boolean;
  notes?: string | null;
  notesHtml?: string | null;
  allowOpfor: boolean;
  opforSlots?: number | null;
  opforCount: number;
  bluforCount: number;
  gameMasterSlots: number;
  gameMasterCount: number;
  jtacSlots: number;
  jtacCount: number;
  atcSlots: number;
  atcCount: number;
  gciSlots: number;
  gciCount: number;
  xpReward?: number;
  checkInEnabled?: boolean;
  attendeesCount: number;
  attendedCount: number;
  absentCount: number;
  observations?: IntelObservationItem[];
  munitions?: SortieMunitionItem[];
  attendees: CampaignSortieAttendeeItem[];
  ourLosses?: string | null;
  ourLossesHtml?: string | null;
  enemyLosses?: string | null;
  enemyLossesHtml?: string | null;
  aarNotes?: string | null;
  aarNotesHtml?: string | null;
  bdaMediaItems: CampaignSortieBdaMediaItem[];
  discordEventUrl?: string | null;
  discordMessageUrl?: string | null;
  aarDiscordMessageUrl?: string | null;
}

export interface CampaignMissionObjectiveSquadron {
  id: number;
  name: string;
  abbreviation: string;
  emblemUrl?: string | null;
}

export interface CampaignMissionAor {
  type: string;
  label?: string | null;
  color?: string | null;
  center_lat?: number | null;
  center_lng?: number | null;
  radius_nm?: number | null;
  north?: number | null;
  south?: number | null;
  east?: number | null;
  west?: number | null;
  coordinates?: unknown[];
}

export interface CampaignMissionObjective {
  index?: number;
  name: string;
  objective?: string;
  priority?: string;
  status: string;
  isCompleted: boolean;
  points?: number;
  resourceType?: string;
  resourceLabel?: string;
  resourceShortLabel?: string;
  mgrs?: string | null;
  aor?: CampaignMissionAor | null;
  squadrons?: CampaignMissionObjectiveSquadron[];
}

export interface CampaignMissionFrequencyItem {
  name: string;
  frequency: string;
  modulation: string;
  band: string;
  notes?: string | null;
}

export interface CampaignMissionRewardBreakdownItem {
  type: string;
  label: string;
  shortLabel: string;
  color: string;
  total: number;
  earned: number;
  missionAmount: number;
  objectiveAmount: number;
  isFullyEarned: boolean;
}

export interface CampaignMissionFlightSlotItem {
  position: number;
  status: string;
  pilotName?: string | null;
}

export interface CampaignMissionFlightItem {
  id: number;
  callsign: string;
  task?: string | null;
  frequency?: string | null;
  packageName?: string | null;
  slotsCount: number;
  squadronName?: string | null;
  airframeName?: string | null;
  slots: CampaignMissionFlightSlotItem[];
}

export interface CampaignMissionFlightPlanBrief {
  id: number;
  identifier: string;
  name: string;
  callsign: string;
  authorName?: string | null;
  airframeName?: string | null;
  squadronName?: string | null;
  departureAirfield?: string | null;
  destinationAirfield?: string | null;
  launchTime?: string | null;
  flightRules: string;
  isFiled: boolean;
  isOpfor: boolean;
  waypointsCount: number;
}

export interface CampaignMissionRewardBadge {
  type: string;
  label: string;
  shortLabel: string;
  amount: number;
}

export type CampaignSubTab =
  | 'overview'
  | 'map'
  | 'lore'
  | 'missions'
  | 'intel'
  | 'airframes'
  | 'campaigns_grid';

export interface CampaignMissionSmeac {
  situation?: string | null;
  mission?: string | null;
  execution?: string | null;
  admin_logistics?: string | null;
  command_signals?: string | null;
}

export interface CampaignLorePageItem {
  id: number;
  pageNumber: number;
  title?: string | null;
  contentHtml?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  audioTitle?: string | null;
  videoUrl?: string | null;
  videoEmbedUrl?: string | null;
  videoTitle?: string | null;
}

export interface CampaignLoreChapter {
  id: number;
  title: string;
  slug: string;
  order: number;
  author?: string | null;
  summary?: string | null;
  coverImageUrl?: string | null;
  totalPages: number;
  pages: CampaignLorePageItem[];
  updatedAt?: string | null;
}

export interface CampaignIntelReportItem {
  id: number;
  title: string;
  type: 'image' | 'video' | 'audio' | 'document' | 'note' | string;
  missionId?: number | null;
  missionName?: string | null;
  sortieId?: number | null;
  sortieName?: string | null;
  reporterName?: string | null;
  userId?: number | null;
  notes?: string | null;
  isInvalidated?: boolean;
  invalidatedAt?: string | null;
  invalidationReason?: string | null;
  invalidatedByName?: string | null;
  fileUrls: string[];
  videoUrl?: string | null;
  discordMessageUrl?: string | null;
  portalUrl?: string | null;
  observations?: IntelObservationItem[];
  createdAt?: string | null;
}

export interface CampaignTrackedAirframeEntry {
  dcsEntity: string;
  name: string;
  abbreviation: string;
  imageUrl?: string | null;
  totalCount: number;
  airbaseBreakdown: Record<string, number>;
}

export interface CampaignAirframeSquadronGroup {
  id?: number | null;
  name: string;
  nickname?: string | null;
  abbreviation?: string | null;
  imageUrl?: string | null;
  totalCount: number;
  airframes: CampaignTrackedAirframeEntry[];
}

export interface CampaignMissionItem {
  id: number;
  name: string;
  status: string;
  statusLabel: string;
  type?: string | null;
  taskingName: string;
  squadronName?: string | null;
  planningUserName?: string | null;
  descriptionHtml?: string | null;
  smeac?: CampaignMissionSmeac;
  weather?: string | null;
  missionTime?: string | null;
  startTime?: string | null;
  lat?: number | null;
  lng?: number | null;
  aor?: CampaignMissionAor | null;
  frequencies: CampaignMissionFrequencyItem[];
  images: string[];
  flightsCount: number;
  flights: CampaignMissionFlightItem[];
  flightPlans: CampaignMissionFlightPlanBrief[];
  objectivesCount: number;
  completedObjectivesCount: number;
  objectives: CampaignMissionObjective[];
  sorties: CampaignMissionSortieBrief[];
  totalRewards: Record<string, number>;
  earnedRewards: Record<string, number>;
  totalRewardsSummary: string;
  earnedRewardsSummary: string;
  rewardBadges: CampaignMissionRewardBadge[];
  rewardsBreakdown: CampaignMissionRewardBreakdownItem[];
  discordThreadUrl?: string | null;
  mapUrl?: string | null;
}

export interface CampaignSupplyOrderManifestItem {
  id: number;
  name: string;
  quantity: number;
  unitWeightLbs: number;
  totalWeightLbs: number;
  requestedBy?: string | null;
  notes?: string | null;
}

export interface CampaignSupplyOrderItem {
  id: number;
  identifier: string;
  flightCallsign: string;
  airframeType: string;
  airframeShortName: string;
  airframeLabel: string;
  status: string;
  statusLabel: string;
  statusColor: string;
  isOpen: boolean;
  originName: string;
  originIcao?: string | null;
  destinationName: string;
  distanceNm: number;
  costLogisticsPoints: number;
  totalWeightLbs: number;
  maxPayloadLbs: number;
  remainingPayloadLbs: number;
  payloadPercentage: number;
  totalItemsCount: number;
  notes?: string | null;
  createdBy?: string | null;
  items: CampaignSupplyOrderManifestItem[];
}

export interface CampaignResourceTransactionItem {
  id: number;
  resourceType: string;
  resourceLabel: string;
  resourceShortLabel: string;
  transactionType: string;
  transactionTypeLabel: string;
  amount: number;
  description?: string | null;
  userName?: string | null;
  createdAt?: string | null;
}

export interface CampaignItem {
  id: number;
  slug: string;
  name: string;
  abbreviation: string;
  era?: string | null;
  status: string;
  statusLabel: string;
  statusColor: string;
  isActive: boolean;
  isCompleted: boolean;
  theatre?: string | null;
  theatreId?: number | null;
  dcsServer?: string | null;
  coverImageUrl?: string | null;
  descriptionHtml?: string | null;
  descriptionSummary?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  publishedAt?: string | null;
  progressPercentage: number;
  totalMissions: number;
  activeMissionsCount: number;
  targetMissions: number;
  earnedMissionPoints: number;
  totalObjectivesCount: number;
  completedObjectivesCount: number;
  resourceBalances: Record<string, number>;
  resourcePools: CampaignResourcePool[];
  activeMissions: CampaignMissionItem[];
  missions: CampaignMissionItem[];
  lores: CampaignLoreChapter[];
  loresCount: number;
  intelReports: CampaignIntelReportItem[];
  intelReportsCount: number;
  airframeSquadronGroups: CampaignAirframeSquadronGroup[];
  totalTrackedAirframes: number;
  pendingSupplyOrders: CampaignSupplyOrderItem[];
  pendingSupplyOrdersCount: number;
  recentTransactions: CampaignResourceTransactionItem[];
  portalUrl?: string | null;
  mapUrl?: string | null;
  updatedAt?: string | null;
}

export interface CampaignsResponse {
  campaigns: CampaignItem[];
  activeCampaignId: number | null;
  total: number;
  activeCount: number;
}

export interface CampaignMapPermissions {
  canViewMap: boolean;
  canCreateFlightPlan: boolean;
  canManageFlightPlans: boolean;
  canManageBothCoalitions: boolean;
  canManageThreats: boolean;
  canManageSupportAssets: boolean;
  canCreateTacticalMarkings: boolean;
  canManageCampaignTacticalMarkings: boolean;
  canManageMissionTacticalMarkings: boolean;
  canManageSortieTacticalMarkings: boolean;
  canManageSharedTacticalMarkings: boolean;
  canViewIsr: boolean;
  canRequestIsr: boolean;
  canManageIsr: boolean;
  canMarkupIsr: boolean;
  canEditMissionAor: boolean;
  canManageProcedures?: boolean;
  canManageMissionDrawings?: boolean;
  canManageMapSettings?: boolean;
  canManageSharedCmdsPresets: boolean;
  isSuperAdmin: boolean;
  isCouncil: boolean;
}

export interface DevTrainingPermissions {
  canCreateTrainingSortie: boolean;
  canCompleteTrainingSortie: boolean;
  canCompleteCampaignSortie?: boolean;
  canManageSortieCallsigns?: boolean;
  canEditTrainingSortie: boolean;
  canDeleteTrainingSortie: boolean;
  canInvalidateLsoPass?: boolean;
  canInvalidateRsoPass?: boolean;
}

export interface DevRosterPermissions {
  canManageMember: boolean;
  canUpdateUser: boolean;
  canAssignSquadron: boolean;
  canDismissSquadron: boolean;
  canOverrideSquadronQualification: boolean;
}

export interface DevImpersonatedUser {
  id: number;
  name: string;
  discord_id: string | null;
  avatar_url: string | null;
  rank_abbr: string | null;
  group: string | null;
  roles: string[];
}

export interface DevPermissionOverrides {
  enabled: boolean;
  presetId: string;
  tierOverride: 'default' | UserTier;
  isSquadronLeader?: boolean;
  mapPermissions: Partial<CampaignMapPermissions>;
  trainingPermissions: Partial<DevTrainingPermissions>;
  rosterPermissions?: Partial<DevRosterPermissions>;
  forceRecordsReadOnly: boolean;
  impersonatedUser?: DevImpersonatedUser | null;
  impersonatedPermissions?: CompanionPermissions | null;
}

export interface CampaignMapHeader {
  id: number;
  name: string;
  slug: string;
  theatre?: string | null;
  theatreDcsName?: string | null;
  dcsServer?: string | null;
  isTraining: boolean;
  magneticDeclination?: number | null;
  campaignDate?: string | null;
  missionStartTime?: string | null;
  weather?: string | null;
  missionTime?: string | null;
  center: {
    lat: number;
    lng: number;
    zoom: number;
  };
  bounds?: any;
  isrCreditsBalance: number;
}

export interface CampaignMapProcedureWaypoint {
  name?: string;
  lat: number;
  lng: number;
  alt?: number | string | null;
  speed?: number | string | null;
  type?: string;
  is_fix?: boolean;
  is_curve?: boolean;
  remarks?: string | null;
  notes?: string | null;
}

export interface CampaignMapProcedure {
  id: number;
  airbase_id: number;
  airbase_name?: string;
  name: string;
  type: 'departure' | 'arrival' | 'approach' | 'overhead_pattern' | 'sid' | 'star' | 'iap' | 'overhead' | string;
  type_label?: string;
  runway?: string | null;
  initial_altitude?: number | string | null;
  color?: string | null;
  waypoints: CampaignMapProcedureWaypoint[];
  description?: string | null;
  is_active?: boolean;
  updated_at?: string | null;
}

export interface AirbaseProcedureTypeOption {
  value: 'departure' | 'arrival' | 'approach' | 'overhead_pattern';
  label: string;
  defaultColor: string;
}

export type AirbaseChartType = 'ground' | 'departure' | 'arrival';

export interface AirbaseChartTypeOption {
  value: AirbaseChartType;
  label: string;
  shortLabel: string;
  defaultColor: string;
}

export interface AirbaseChartItem {
  id: number;
  airbase_id: number;
  airbase_name?: string | null;
  airbase_icao?: string | null;
  type: AirbaseChartType;
  type_label: string;
  type_short: string;
  color: string;
  title: string;
  runway?: string | null;
  runways?: string[];
  notes?: string | null;
  url?: string | null;
  mime_type: string;
  original_filename?: string | null;
  file_size?: number | null;
  sort_order: number;
  is_active: boolean;
  uploaded_by?: number | null;
  updated_at?: string | null;
}

export interface AirbaseChartWritePayload {
  airbase_id: number;
  type: AirbaseChartType;
  title: string;
  runway?: string | null;
  runways?: string[];
  notes?: string | null;
  sort_order?: number;
  is_active?: boolean;
  original_filename?: string | null;
  image_base64?: string;
}

export interface FlightPlanLinkedChart extends AirbaseChartItem {
  role: 'departure' | 'arrival' | 'both';
  role_label: string;
}

export interface FlightPlanAirfieldChartsResponse {
  success?: boolean;
  departure_airbase: { id: number; name: string; icao?: string | null } | null;
  destination_airbase: { id: number; name: string; icao?: string | null } | null;
  charts: FlightPlanLinkedChart[];
}

export interface AirbaseOpsTheatreSummary {
  id: number;
  name: string;
  dcs_name?: string | null;
  magnetic_declination?: number | null;
  bounds_json?: unknown;
  airbases_count: number;
  procedures_count: number;
  charts_count?: number;
  center: {
    lat: number;
    lng: number;
    zoom: number;
  };
}

export interface AirbaseOpsBootstrapResponse {
  success: boolean;
  theatres: AirbaseOpsTheatreSummary[];
  procedureTypes: AirbaseProcedureTypeOption[];
  chartTypes?: AirbaseChartTypeOption[];
}

export interface AirbaseOpsTheatrePayload {
  success: boolean;
  theatre: AirbaseOpsTheatreSummary;
  airbases: CampaignMapAirbase[];
  navaids: CampaignMapNavaid[];
}

export interface AirbaseProcedurePayload {
  airbase_id?: number | null;
  campaign_id?: number | null;
  airbase_name?: string | null;
  name: string;
  type: 'departure' | 'arrival' | 'approach' | 'overhead_pattern';
  runway?: string | null;
  initial_altitude?: number | null;
  color?: string | null;
  description?: string | null;
  is_active?: boolean;
  waypoints: CampaignMapProcedureWaypoint[];
}

export interface CampaignMapAirbase {
  id?: number | null;
  dcs_id?: number | string | null;
  name: string;
  icao?: string | null;
  code?: string | null;
  coalition: 'blue' | 'red' | 'neutral' | number | string | null;
  lat: number;
  lng: number;
  category?: string;
  runways?: Array<any>;
  frequencies?: Array<any>;
  custom_frequencies?: Array<any>;
  dcs_frequencies?: Array<any>;
  tacan?: string | null;
  elevation?: number | null;
  ils?: any;
  description?: string | null;
  status?: string | null;
  procedures: CampaignMapProcedure[];
  charts?: AirbaseChartItem[];
}

export interface AirbaseAtisPressure {
  pressureIN?: number | string | null;
  pressureHPA?: number | string | null;
  pressureMM?: number | string | null;
}

export interface AirbaseAtisWind {
  dir?: number | string | null;
  speed?: number | string | null;
}

export interface AirbaseAtisCloudLayer {
  altitudeMin?: number | string | null;
  altitudeMax?: number | string | null;
}

export interface AirbaseAtisCloudPreset {
  readableName?: string | null;
  thumbnailName?: string | null;
  layers?: AirbaseAtisCloudLayer[] | null;
}

export interface AirbaseAtisData {
  temp?: number | string | null;
  wind?: AirbaseAtisWind | null;
  turbulence?: number | string | Array<number | string> | null;
  visibility?: number | string | null;
  active_runways?: string[] | null;
  qfe?: AirbaseAtisPressure | null;
  qnh?: AirbaseAtisPressure | null;
  preset?: AirbaseAtisCloudPreset | string | null;
  clouds?: {
    base?: number | string | null;
    density?: number | string | null;
    thickness?: number | string | null;
    thickenss?: number | string | null;
    preset?: AirbaseAtisCloudPreset | string | null;
  } | null;
  weather?: {
    name?: string | null;
    visibility?: { distance?: number | string | null } | null;
    clouds?: {
      base?: number | string | null;
      density?: number | string | null;
    } | null;
    wind?: Record<string, AirbaseAtisWind> | null;
  } | null;
}

export interface CampaignMapAirbaseWeatherReport {
  available: boolean;
  airbase: string | null;
  server?: string | null;
  fetched_at?: string | null;
  cached?: boolean;
  reason?: string | null;
  preset_thumbnail_url?: string | null;
  fallback_metar?: string | null;
  atis?: AirbaseAtisData | null;
}

export interface CampaignMapBullseye {
  name: string;
  coalition?: number | string;
  lat: number;
  lng: number;
}

export interface CampaignMapFrontLine {
  group_name?: string;
  name?: string;
  source_type?: string;
  label?: string | null;
  line_style?: string;
  weight?: number;
  color?: string;
  points: Array<{ lat: number; lng: number } | [number, number]>;
}

export interface CampaignMapPolygonGroup {
  group_name?: string;
  name?: string;
  source_type?: string;
  label?: string | null;
  line_style?: string;
  weight?: number;
  color?: string;
  fill_color?: string;
  fill_opacity?: number;
  render_as?: 'polygon' | 'line' | 'text';
  points: Array<{ lat: number; lng: number; mgrs?: string } | [number, number]>;
}

export interface AvailableMissionDrawing {
  key: string;
  name: string;
  layer: string | null;
  primitiveType: 'polygon' | 'line' | 'text';
  shapeLabel?: string;
  text?: string | null;
  pointCount: number;
  center: { lat: number; lng: number };
  points: Array<{ lat: number; lng: number; mgrs?: string }>;
  defaultColor: string;
  defaultFillColor: string;
  defaultFillOpacity: number;
  isAdded: boolean;
}

export interface ConfiguredMissionDrawingEntry {
  source_type: 'drawing' | 'unit';
  name: string;
  type?: string | null;
  label?: string;
  line_style: 'solid' | 'dashed' | 'dotted' | 'dashdot';
  weight: number;
  color: string;
  fill_color: string;
  fill_opacity: number;
  render_as?: 'polygon' | 'line' | 'text';
}

export interface MissionDrawingsCatalogResponse {
  dcsServer: string | null;
  hasDcsServer: boolean;
  availableDrawings: AvailableMissionDrawing[];
  configuredEntries: ConfiguredMissionDrawingEntry[];
  polygonGroups: CampaignMapPolygonGroup[];
  fetchedAt: string;
}

export interface CampaignMapSettingsBullseye {
  name: string;
  lat: number;
  lng: number;
}

export interface CampaignMapSettingsFrontLineGroup {
  source_type: 'drawing' | 'unit';
  name: string;
  type?: string | null;
  label?: string;
  line_style: 'solid' | 'dashed' | 'dotted' | 'dashdot';
  weight: number;
  color: string;
}

export interface CampaignMapSettingsSquadronCoalition {
  squadron_id: number;
  coalition: number;
}

export interface CampaignMapSettingsValues {
  id: number;
  is_training: boolean;
  name: string;
  description: string;
  status: string;
  dcs_server: string;
  theatre_id: number | null;
  era: string;
  started_at: string | null;
  ended_at: string | null;
  discord_channel_id: string;
  discord_updates_channel_id: string;
  discord_tag_id: string;
  total_missions: number | null;
  progress_percentage: number | null;
  flying_coalitions: number[];
  squadron_coalitions: CampaignMapSettingsSquadronCoalition[];
  tracked_airframes: string[];
  custom_airfields: string[];
  bullseyes: CampaignMapSettingsBullseye[];
  front_line_groups: CampaignMapSettingsFrontLineGroup[];
}

export interface CampaignMapSettingsOptions {
  statuses: Array<{ value: string; label: string }>;
  dcsServers: string[];
  theatres: Array<{ id: number; name: string }>;
  coalitions: Array<{ value: number; label: string }>;
  squadrons: Array<{ id: number; name: string; abbreviation: string }>;
  airframes: Array<{ dcs_entity: string; name: string; abbreviation: string }>;
  discordChannels: Array<{ value: string; label: string; group: string }>;
}

export interface CampaignMapSettingsResponse {
  settings: CampaignMapSettingsValues;
  options: CampaignMapSettingsOptions;
}

export interface CampaignMapThreat {
  id?: number;
  type: string;
  sam_system_id?: number | null;
  sam_name?: string | null;
  range: number;
  max_range_nm?: number;
  range_m: number;
  color?: string;
  title?: string | null;
  description?: string | null;
  image_url?: string | null;
  heading?: number | null;
  lat: number;
  lng: number;
  is_visible?: boolean;
}

export interface CampaignMapThreatTypeOption {
  value: string;
  label: string;
  category?: string | null;
  icon?: string;
}

export interface CampaignMapSamSystem {
  id: number;
  name: string;
  type?: string;
  range: number;
  max_range: number;
  range_m: number;
  color?: string;
}

export interface CampaignMapSupportAsset {
  id?: number;
  type: string;
  sam_system_id?: number | null;
  sam_name?: string | null;
  range?: number;
  range_m?: number;
  color?: string;
  title?: string | null;
  description?: string | null;
  lat: number;
  lng: number;
  heading?: number | null;
  leg_length?: number | null;
  altitude?: number | string | null;
  aircraft_type?: string | null;
  speed?: number | null;
  tacan_channel?: string | null;
  radio_freq?: string | null;
  dcs_group_name?: string | null;
  dcs_group_type?: string | null;
  waypoints?: Array<{ lat: number; lng: number }> | null;
  dcs_lat?: number | null;
  dcs_lng?: number | null;
  dcs_heading?: number | null;
  dcs_altitude?: number | null;
  dcs_speed?: number | null;
  is_dcs_tracked?: boolean;
  status?: string | null;
  mission_file?: string | null;
  image_url?: string | null;
}

export interface CampaignMapSupportAssetTypeOption {
  value: string;
  label: string;
  icon?: string;
}

export interface CampaignMapTacticalMarking {
  id: number;
  marking_type: string;
  geometry: Record<string, any>;
  properties: Record<string, any>;
  visibility: 'personal' | 'campaign' | 'mission' | 'sortie' | string;
  mission_id?: number | null;
  mission_name?: string | null;
  sortie_id?: number | null;
  sortie_name?: string | null;
  user_id?: number | null;
  creator_name?: string | null;
  can_edit: boolean;
}

export interface CampaignMapTacticalIcon {
  id?: string;
  key?: string;
  name?: string;
  label?: string;
  category?: string;
  defaultColor?: string;
  bladeIcon?: string;
  svg?: string;
  url?: string;
  [key: string]: any;
}

export interface CampaignMapIsrTarget {
  id: number;
  user_id?: number | null;
  user_name?: string;
  label: string;
  label_text?: string;
  notes?: string | null;
  lat: number;
  lon: number;
  bbox?: any;
  created_at?: string | null;
}

export interface CampaignMapIsrImageVariant {
  type?: string;
  label?: string;
  path?: string;
  url: string;
}

export interface CampaignMapIsrRequest {
  id: number;
  campaign_id: number;
  mission_id?: number | null;
  mission_name?: string | null;
  user_id?: number | null;
  user_name?: string;
  mission_file?: string | null;
  is_current_mission?: boolean;
  lat: number;
  lon: number;
  km_size: number;
  sensor: 'eo' | 'flir_white' | 'flir_black' | 'whot' | 'bhot' | 'nvg' | string;
  sensor_label?: string;
  cost: number;
  status: string;
  status_label?: string;
  is_expired?: boolean;
  image_url?: string | null;
  image_urls?: Array<CampaignMapIsrImageVariant | string> | null;
  targets: CampaignMapIsrTarget[];
  created_at?: string | null;
  created_at_human?: string | null;
}

export interface CampaignMapLogisticsItem {
  id: number;
  name: string;
  quantity: number;
  delivered_quantity: number;
  progress_percent: number;
  is_completed: boolean;
  completed_by?: string | null;
  category?: string;
  xp_reward?: number;
  xp_awarded?: number;
}

export interface CampaignMapLogisticsRequest {
  id: number;
  identifier: string;
  type?: string;
  status: string;
  status_label?: string;
  pilot?: string | null;
  contributing_pilots?: string[];
  delivering_pilots_summary?: string | null;
  requester?: string;
  distance_nm?: number | null;
  xp_reward?: number | null;
  created_at?: string | null;
  origin?: { id?: number; name: string; lat: number; lng: number } | null;
  destination?: { id?: number; name: string; lat: number; lng: number } | null;
  total_units: number;
  delivered_units: number;
  progress_percent: number;
  items_count?: number;
  items_lines_count?: number;
  items_completed_count?: number;
  items_summary?: string;
  items?: CampaignMapLogisticsItem[];
}

export interface CampaignMapNavaid {
  id?: number | string;
  name?: string;
  ident?: string;
  mgrs?: string;
  type?: string;
  frequency?: string | null;
  tacan?: string | null;
  channel?: string | null;
  lat?: number;
  lng?: number;
  coordinates?: { lat: number; lon: number; lng?: number };
  elevation?: number | null;
  [key: string]: any;
}

export interface CampaignMapMissionObjective {
  index: number;
  priority: string;
  status: string;
  objective: string;
  squadron_id?: number | null;
  squadron_name?: string | null;
  squadron_abbreviation?: string | null;
  squadron_ids?: number[];
  squadrons?: Array<{ id: number; name: string; abbreviation?: string; logo?: string | null }>;
  resource_type?: string | null;
  points?: number | null;
  lat?: number | null;
  lng?: number | null;
  mgrs?: string | null;
  aor?: any;
}

export interface CampaignMapMissionSortie {
  id: number;
  mission_id: number;
  sortie_number: number;
  name: string;
  scheduled_at?: string | null;
  scheduled_at_human?: string | null;
  flight_plans_count: number;
}

export interface CampaignMapMission {
  id: number;
  name: string;
  lat?: number | null;
  lng?: number | null;
  aor?: any;
  status: string;
  status_label?: string;
  tasking_id?: number | null;
  tasking_label?: string;
  type?: string;
  color_hex: string;
  color: string;
  icon_html?: string;
  squadron_name?: string | null;
  squadron_abbreviation?: string | null;
  squadron_nickname?: string | null;
  squadron_logo?: string | null;
  planning_user_name?: string | null;
  scheduled_date?: string | null;
  scheduled_date_relative?: string | null;
  objective_mgrs?: string | null;
  objectives: CampaignMapMissionObjective[];
  total_objectives?: number;
  completed_objectives?: number;
  high_priority_count?: number;
  medium_priority_count?: number;
  low_priority_count?: number;
  high_priority_pending?: number;
  progress_percent?: number;
  rewards_summary?: string | null;
  earned_rewards_summary?: string | null;
  description?: string | null;
  remarks?: string | null;
  weather?: string | null;
  mission_time?: string | null;
  sorties: CampaignMapMissionSortie[];
}

export interface CampaignMapFlightPlanBrief {
  id: number;
  flight_plan_id: number;
  flight_id?: number | null;
  identifier: string;
  callsign?: string | null;
  name?: string | null;
  airframe_id?: number | null;
  airframe_name?: string | null;
  airframe_abbr?: string | null;
  squadron_id?: number | null;
  squadron_name?: string | null;
  squadron_logo?: string | null;
  mission_id?: number | null;
  mission_name?: string | null;
  sortie_id?: number | null;
  sortie_name?: string | null;
  tasking_id?: number | null;
  tasking_label?: string | null;
  user_id?: number | null;
  creator_name?: string | null;
  is_opfor: boolean;
  is_filed: boolean;
  filed_at?: string | null;
  can_edit: boolean;
  can_delete: boolean;
  can_file_atc?: boolean;
  color: string;
  route_points: Array<any>;
  points_count: number;
  has_plan: boolean;
  updated_at?: string | null;
}

export interface CampaignMapAirframeCatalogItem {
  id: number;
  name: string;
  abbreviation: string;
  dcs_entity: string;
  squadron_id?: number | null;
  squadron_name?: string | null;
  squadron_abbreviation?: string | null;
  squadron_sort_order?: number | null;
  squadron_logo?: string | null;
  is_qualified: boolean;
  is_f18: boolean;
  is_f16: boolean;
  is_f14: boolean;
  is_f14_bu?: boolean;
  is_jf17: boolean;
  has_mids: boolean;
  has_cmds: boolean;
  is_dtc_compatible: boolean;
  loadout_config?: Record<string, any> | null;
  radios_config?: Record<string, any> | null;
  default_cmds?: Record<string, any> | null;
}

export interface CampaignMapLoadoutPreset {
  id: number;
  name: string;
  description?: string | null;
  airframe_id?: number | null;
  airframe_key?: string | null;
  stations?: Record<string, any> | null;
  gun?: string | null;
  countermeasures?: string | null;
}

export interface CampaignMapCmdsPreset {
  id: number;
  name: string;
  description?: string | null;
  scope: 'personal' | 'airframe';
  airframe_id?: number | null;
  airframe_key?: string | null;
  author_name?: string | null;
  config: Record<string, any>;
  can_delete: boolean;
}

export interface CampaignMapTasking {
  id: number;
  name: string;
  slug: string;
  label: string;
  description?: string | null;
  color?: string | null;
  color_hex?: string;
  icon?: string | null;
  icon_html?: string;
}

export interface CampaignMapWarehouseItem {
  dcs_entity: string;
  name: string;
  category: 'bombs' | 'nurs' | 'missiles' | 'containers' | 'droptanks' | string;
  category_label: string;
  quantity: number;
}

export interface CampaignMapWarehouseAirframe {
  dcs_entity: string;
  name: string;
  abbreviation?: string | null;
  squadron_id?: number | null;
  squadron_name?: string | null;
  squadron_abbreviation?: string | null;
  squadron_sort_order?: number | null;
  squadron_logo?: string | null;
  is_known?: boolean;
  quantity: number;
}

export interface CampaignMapWarehouseCategorySummary {
  value: string;
  label: string;
  count: number;
  total_quantity: number;
}

export interface CampaignMapWarehouseInventory {
  available?: boolean;
  restricted?: boolean;
  reason?: string | null;
  airbase?: string | null;
  server?: string | null;
  fetched_at?: string;
  cached?: boolean;
  is_unlimited: boolean;
  is_aircraft_unlimited?: boolean;
  weapons: Record<string, number> | Array<any>;
  items?: CampaignMapWarehouseItem[];
  aircraft?: Record<string, number> | Array<any>;
  airframes?: CampaignMapWarehouseAirframe[];
  categories?: CampaignMapWarehouseCategorySummary[];
}

export interface CampaignMapPayload {
  campaign: CampaignMapHeader;
  permissions: CampaignMapPermissions;
  airbases: CampaignMapAirbase[];
  bullseyes: CampaignMapBullseye[];
  frontLine: CampaignMapFrontLine[];
  polygonGroups: CampaignMapPolygonGroup[];
  threats: CampaignMapThreat[];
  threatTypes: CampaignMapThreatTypeOption[];
  samSystems: CampaignMapSamSystem[];
  supportAssets: CampaignMapSupportAsset[];
  supportAssetTypes: CampaignMapSupportAssetTypeOption[];
  tacticalMarkings: CampaignMapTacticalMarking[];
  tacticalIcons: Record<string, CampaignMapTacticalIcon> | CampaignMapTacticalIcon[];
  isrRequests: CampaignMapIsrRequest[];
  isrTargetTypes: Record<string, string> | Array<{ value: string; label: string }>;
  logisticsRequests: CampaignMapLogisticsRequest[];
  navaids: CampaignMapNavaid[];
  missions: CampaignMapMission[];
  flightPlans: {
    allPlans: CampaignMapFlightPlanBrief[];
    myPlans: CampaignMapFlightPlanBrief[];
  };
  airframesCatalog: CampaignMapAirframeCatalogItem[];
  loadoutPresets: CampaignMapLoadoutPreset[];
  cmdsPresets?: CampaignMapCmdsPreset[];
  warehouseItems?: Array<{ id: number; name: string; dcs_entity?: string | null }>;
  aorPresets?: Array<{
    id: string;
    name: string;
    source: string;
    points: Array<{ lat: number; lng: number }>;
  }>;
  taskings: CampaignMapTasking[];
  fetchedAt?: string;
}

export interface TrainingMapItem {
  id: number;
  slug: string;
  name: string;
  abbreviation: string;
  era?: string | null;
  status: string;
  statusLabel: string;
  statusColor: string;
  isActive: boolean;
  isTraining: true;
  theatre?: string | null;
  theatreId?: number | null;
  dcsServer?: string | null;
  coverImageUrl?: string | null;
  descriptionHtml?: string | null;
  descriptionSummary?: string | null;
  flightPlansCount: number;
  upcomingSortiesCount: number;
  totalSortiesCount: number;
  portalUrl?: string | null;
  mapUrl?: string | null;
  updatedAt?: string | null;
}

export interface TrainingMapsResponse {
  trainingMaps: TrainingMapItem[];
  defaultTrainingMapId: number | null;
  total: number;
}

export interface TrainingSortiesPermissions {
  can_create: boolean;
  can_rsvp: boolean;
}

export interface TrainingPingSquadronOption {
  id: number;
  name: string;
  abbreviation?: string | null;
  nickname?: string | null;
  emblem_url?: string | null;
  discord_role?: string | number | null;
  is_opfor?: boolean;
}

export interface TrainingSortiesResponse {
  sorties: CalendarEventItem[];
  total: number;
  upcoming_count: number;
  concluded_count: number;
  attending_count: number;
  permissions: TrainingSortiesPermissions;
  rsvp_options?: CalendarRsvpOptions;
  training_maps?: TrainingMapItem[];
  ping_squadrons?: TrainingPingSquadronOption[];
}

export interface TrainingSortieWritePayload {
  discord_id: string;
  name: string;
  scheduled_at: string;
  training_map_id?: number | null;
  theatre?: string | null;
  server?: string | null;
  signup_cutoff_at?: string | null;
  notes?: string | null;
  xp_reward?: number;
  check_in_enabled?: boolean;
  is_concluded?: boolean;
  ping_core?: boolean;
  ping_targets?: string[];
}

export type ElectionStatus = 'draft' | 'nominations_open' | 'voting_open' | 'concluded' | 'cancelled';

export type ElectionNominationStatus = 'pending' | 'qualified' | 'withdrawn' | 'disqualified';

export type ElectionVoterEligibility = 'all_members' | 'core_only';

export interface ElectionSummary {
  id: number;
  title: string;
  term_year: number;
  status: ElectionStatus;
  status_label: string;
  open_seats: number;
  nominations_close_at?: string | null;
  voting_close_at?: string | null;
  concluded_at?: string | null;
  qualified_count: number;
  total_ballots_cast: number;
}

export interface ElectionMemberSummary {
  id: number;
  name: string;
  discord_id?: string | null;
  avatar_url?: string | null;
  grade: string;
  grade_name: string;
  grade_number: number;
  squadron: string;
  squadron_id?: number | null;
  seat_role?: string | null;
}

export interface ElectionVouchItem {
  id: number;
  voucher_user_id: number;
  voucher_name: string;
  voucher_discord_id?: string | null;
  voucher_grade: string;
  voucher_squadron?: string | null;
  is_same_squadron: boolean;
  statement?: string | null;
  created_at?: string | null;
}

export interface ElectionNominationItem {
  id: number;
  election_id: number;
  user_id: number;
  status: ElectionNominationStatus;
  status_label: string;
  statement: string;
  candidate: ElectionMemberSummary | null;
  squadron?: {
    id: number;
    name: string;
    abbreviation?: string | null;
  } | null;
  qualified_at?: string | null;
  qualified_by_name?: string | null;
  withdrawn_at?: string | null;
  disqualification_reason?: string | null;
  vouches_count: number;
  same_squadron_vouches_count: number;
  min_vouches_required: number;
  max_same_squadron_vouches: number;
  vouch_threshold_met: boolean;
  vouches: ElectionVouchItem[];
  viewer_has_vouched: boolean;
  can_vouch: boolean;
  vouch_ineligibility_reason?: string | null;
  is_same_squadron_for_viewer: boolean;
  can_qualify: boolean;
  can_step_down: boolean;
  can_disqualify: boolean;
  votes_count?: number | null;
  vote_share_of_ballots?: number | null;
  is_winner: boolean;
  created_at?: string | null;
}

export interface ElectionResultsTallyRow {
  rank: number;
  nomination_id: number;
  user_id: number;
  discord_id?: string | null;
  name: string;
  grade: string;
  squadron: string;
  votes: number;
  vote_share_of_ballots: number;
  is_winner: boolean;
}

export interface ElectionResultsSnapshot {
  total_ballots: number;
  eligible_voters: number;
  turnout_percentage: number;
  open_seats: number;
  has_cutoff_tie: boolean;
  winner_nomination_ids: number[];
  winner_user_ids: number[];
  tally: ElectionResultsTallyRow[];
}

export interface ElectionDetail {
  id: number;
  title: string;
  term_year: number;
  description?: string | null;
  description_html?: string | null;
  status: ElectionStatus;
  status_label: string;
  total_council_seats: number;
  senior_seats: number;
  open_seats: number;
  rules: {
    nomination_min_grade: number;
    nomination_require_core: boolean;
    vouch_min_grade: number;
    vouch_require_core: boolean;
    disallow_council_vouches: boolean;
    min_vouches_required: number;
    max_same_squadron_vouches: number;
    voter_eligibility: ElectionVoterEligibility;
    voter_eligibility_label: string;
    voter_min_grade: number;
  };
  nominations_open_at?: string | null;
  nominations_close_at?: string | null;
  voting_open_at?: string | null;
  voting_close_at?: string | null;
  concluded_at?: string | null;
  director_tags_applied_at?: string | null;
  discord_channel_id: string;
  total_ballots_cast: number;
  eligible_voters_count: number;
  results?: ElectionResultsSnapshot | null;
  nominations: ElectionNominationItem[];
  viewer: {
    can_create?: boolean;
    can_update?: boolean;
    can_manage_nominations?: boolean;
    can_manage_phases?: boolean;
    can_manage_elections: boolean;
    is_strict_council: boolean;
    is_senior_director: boolean;
    grade_number: number;
    is_core: boolean;
    is_good_standing: boolean;
    can_nominate: boolean;
    nomination_ineligibility_reason?: string | null;
    my_nomination_id?: number | null;
    can_vote: boolean;
    voter_ineligibility_reason?: string | null;
    has_voted: boolean;
    ballot_cast_at?: string | null;
  };
}

export interface ElectionCouncilComposition {
  total_seats: number;
  senior_seats: number;
  elected_seats: number;
  open_seats?: number;
  senior_directors: ElectionMemberSummary[];
  elected_directors: ElectionMemberSummary[];
}

export interface ElectionsApiResponse {
  success: boolean;
  elections: ElectionSummary[];
  active_election: ElectionDetail | null;
  council: ElectionCouncilComposition;
  /** Highest grade number stored in the API. */
  max_grade?: number;
  viewer_permissions: {
    can_create?: boolean;
    can_update?: boolean;
    can_manage_nominations?: boolean;
    can_manage_phases?: boolean;
    can_manage_elections: boolean;
  };
}

export interface CallElectionPayload {
  discord_id?: string;
  title?: string;
  term_year: number;
  description?: string | null;
  total_council_seats?: number;
  senior_seats?: number;
  open_seats?: number;
  nomination_min_grade?: number;
  nomination_require_core?: boolean;
  vouch_min_grade?: number;
  vouch_require_core?: boolean;
  disallow_council_vouches?: boolean;
  min_vouches_required?: number;
  max_same_squadron_vouches?: number;
  voter_eligibility?: ElectionVoterEligibility;
  voter_min_grade?: number;
  nominations_close_at?: string | null;
  voting_close_at?: string | null;
  discord_channel_id?: string;
  open_immediately?: boolean;
}

export interface AnnouncementImage {
  path: string;
  url: string;
}

export interface AnnouncementMentionLabel {
  id: string;
  label: string;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  content: string;
  content_display: string;
  excerpt: string;
  reading_time_minutes: number;
  color: string;
  channel_id: string;
  channel_label: string;
  channel_group: string;
  thumbnail_url: string;
  cover_image_url: string | null;
  images: AnnouncementImage[];
  mentions: string[];
  mention_labels: AnnouncementMentionLabel[];
  status: 'published' | 'scheduled' | 'draft';
  is_published: boolean;
  is_scheduled: boolean;
  discord_message_id: string | null;
  discord_jump_url: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AnnouncementNeighbor {
  id: number;
  title: string;
  published_at: string | null;
  created_at: string | null;
  status: 'published' | 'scheduled' | 'draft';
}

export interface AnnouncementNeighbors {
  newer: AnnouncementNeighbor | null;
  older: AnnouncementNeighbor | null;
}

export interface AnnouncementMentionOption {
  value: string;
  label: string;
  group: string;
}

export interface AnnouncementColorOption {
  value: string;
  label: string;
}

export interface AnnouncementPermissions {
  canView?: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canPublish?: boolean;
  canManage: boolean;
  canViewDrafts: boolean;
}

export interface AnnouncementsPagination {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  from: number | null;
  to: number | null;
}

export interface AnnouncementsListResponse {
  success: boolean;
  announcements: AnnouncementItem[];
  pagination: AnnouncementsPagination;
  counts: {
    published: number;
    scheduled: number;
    draft: number;
  };
  permissions: AnnouncementPermissions;
  mention_options: AnnouncementMentionOption[];
  color_options: AnnouncementColorOption[];
}

export interface AnnouncementSavePayload {
  discord_id?: string;
  title: string;
  content: string;
  color?: string;
  mentions?: string[];
  publish_mode?: 'now' | 'schedule' | 'draft';
  published_at?: string | null;
  existing_images?: string[];
  new_images?: Array<{ filename: string; data_url: string }>;
}

export type GradingBoardType = 'lso' | 'rso';

export type GradingAveragePeriod = 'month' | 'quarter' | 'year' | 'all_time';

export type GradingBoardGroupBy = 'pilot' | 'airframe';

export type GradingBoardLimit = 10 | 15 | 20 | 25;

export interface StatisticsServerOption {
  value: string;
  label: string;
}

export interface TaskforceFlightStats {
  total_players: number;
  flight_hours: number;
  avg_playtime_minutes: number;
  total_sorties: number;
  takeoffs: number;
  landings: number;
  ejections: number;
  crashes: number;
  kills: number;
  deaths: number;
  pvp_kills: number;
  pvp_deaths: number;
  refuelings: number;
}

export interface PersonalAttendanceStats {
  attended: number;
  absent: number;
  pending: number;
  total_rsvps: number;
  rate: number | null;
  rate_formatted: string;
}

export interface PersonalFlightStats {
  has_ucid: boolean;
  dcs_ucid?: string | null;
  flight_hours: number;
  takeoffs: number;
  landings: number;
  ejections: number;
  crashes: number;
  kills: number;
  deaths: number;
  pvp_kills: number;
  pvp_deaths: number;
  kills_planes: number;
  kills_helicopters: number;
  kills_ground: number;
  kills_ships: number;
  kills_sams: number;
  deaths_planes: number;
  deaths_helicopters: number;
  deaths_ground: number;
  deaths_ships: number;
  deaths_sams: number;
  teamkills: number;
  refuelings: number;
  attendance: PersonalAttendanceStats;
}

export interface GradingBoardSummary {
  total_landings: number;
  avg_score: number;
  avg_passes_count?: number;
  previous_avg_score?: number | null;
  previous_passes_count?: number;
  avg_delta?: number | null;
  range_avg_score?: number;
  avg_period?: GradingAveragePeriod;
  avg_period_label?: string;
  avg_comparison_label?: string | null;
  perfect_passes: number;
  perfect_percentage: number;
  top_pilot: string;
  top_label?: string;
  top_pilot_avg: number;
  best_score: number;
}

export interface StatisticsOverviewResponse {
  success: boolean;
  dcs_available: boolean;
  servers: StatisticsServerOption[];
  selected_servers: string[];
  taskforce: TaskforceFlightStats;
  personal: PersonalFlightStats;
  boards_summary: {
    lso: GradingBoardSummary;
    rso: GradingBoardSummary;
  };
  permissions: {
    can_manage_lso: boolean;
    can_manage_rso: boolean;
  };
}

export interface PlayerSortieKillEvent {
  id: string | null;
  time: string | null;
  target_type: string | null;
  target_cat: string | null;
  weapon: string | null;
  place: string | null;
  is_pvp: boolean;
  is_teamkill: boolean;
}

export interface PlayerSortieRefuelingEvent {
  id: string | null;
  time: string | null;
  tanker: string | null;
  fuel_taken_lbs: number | null;
  transfer_time_seconds: number | null;
  transfer_complete: boolean | null;
  total_fuel_lbs: number | null;
  gauge_from: number | null;
  gauge_to: number | null;
  external_bags: boolean | null;
}

export interface PlayerSortieWeaponSummary {
  weapon: string;
  shots: number;
  hits: number;
  kills: number;
}

export interface PlayerSortieFuelMeta {
  lbs: number | null;
  total_lbs: number | null;
  secs: number | null;
  gauge_from: number | null;
  gauge_to: number | null;
  bags: boolean | null;
}

export interface PlayerSortieTimelineEvent {
  id: string | null;
  time: string | null;
  event: string;
  target_type: string | null;
  target_cat: string | null;
  weapon: string | null;
  place: string | null;
  comment: string | null;
  is_pvp: boolean;
  is_teamkill: boolean;
  fuel_meta: PlayerSortieFuelMeta | null;
}

export interface PlayerSortieRecord {
  id: string;
  mission_id?: number | null;
  side?: string | null;
  server_name: string | null;
  mission_name: string | null;
  theatre: string | null;
  airframe: string | null;
  departure?: string | null;
  arrival?: string | null;
  hop_on: string | null;
  hop_off: string | null;
  duration_seconds: number;
  takeoffs: number;
  landings: number;
  ejections: number;
  crashes: number;
  kills: number;
  deaths: number;
  pvp_kills: number;
  pvp_deaths: number;
  kills_planes: number;
  kills_helicopters: number;
  kills_ground: number;
  kills_ships: number;
  kills_sams: number;
  teamkills: number;
  refuelings?: number;
  total_fuel_taken_lbs?: number;
  shots_fired?: number;
  hits_landed?: number;
  kill_events?: PlayerSortieKillEvent[];
  refueling_events?: PlayerSortieRefuelingEvent[];
  weapons_employed?: PlayerSortieWeaponSummary[];
  timeline_events?: PlayerSortieTimelineEvent[];
  outcome: 'landed' | 'active' | 'ejected' | 'crashed' | 'kia' | 'disconnect' | 'completed' | string;
}

export interface PlayerSortiesResponse {
  success: boolean;
  dcs_available: boolean;
  has_ucid: boolean;
  dcs_ucid?: string | null;
  sorties: PlayerSortieRecord[];
  total: number;
  limit: number;
  offset: number;
  servers: StatisticsServerOption[];
  airframes: string[];
  error?: string | null;
}

export interface GradingPassMetrics {
  touchdown_sink_rate_fpm?: number | null;
  touchdown_centerline_dev_m?: number | null;
  touchdown_dist_m?: number | null;
  touchdown_eval?: string | null;
  touchdown_pitch_deg?: number | null;
  final_lineup_rms_m?: number | null;
  final_glidepath_rms_ft?: number | null;
  max_turn_g?: number | null;
  max_turn_bank_deg?: number | null;
  wire?: number | null;
  groove_time_s?: number | null;
  groove_time_str?: string | null;
  pattern_time_str?: string | null;
  pattern_time_s?: number | null;
  initial_speed_kts?: number | null;
  downwind_speed_kts?: number | null;
  base_speed_kts?: number | null;
  final_speed_kts?: number | null;
  threshold_speed_kts?: number | null;
  touchdown_speed_kts?: number | null;
  [key: string]: unknown;
}

export interface GradingPassChip {
  id: number;
  circuit_num: number;
  total_circuits: number;
  pilot_name: string;
  user_id?: number | null;
  aircraft_type?: string | null;
  facility_type?: string | null;
  facility_name?: string | null;
  runway?: string | null;
  wire?: number | null;
  theatre?: string | null;
  flight_rules?: string | null;
  grade: string;
  score: number;
  pass_type?: string | null;
  details?: string | null;
  metrics?: GradingPassMetrics;
  callouts?: string[];
  pass_timestamp?: string | null;
  created_at?: string | null;
  is_valid: boolean;
}

export interface GradingBoardPilotRow {
  row_key?: string;
  row_label?: string;
  airframe?: string | null;
  pilot_name: string;
  user_id?: number | null;
  total_passes: number;
  avg_score: number;
  avg_passes_count?: number;
  previous_avg_score?: number | null;
  previous_passes_count?: number;
  avg_delta?: number | null;
  range_avg_score?: number;
  best_score: number;
  best_grade: string;
  worst_score: number;
  worst_grade: string;
  perfect_count: number;
  avg_sink_rate: number | null;
  avg_centerline_dev: number | null;
  top_wire?: number | null;
  passes: Array<GradingPassChip | null>;
  last_time?: string | null;
}

export interface GradingBoardResponse {
  success: boolean;
  board: GradingBoardType;
  limit: number;
  group_by?: GradingBoardGroupBy;
  avg_period?: GradingAveragePeriod;
  date_from?: string | null;
  date_to?: string | null;
  summary: GradingBoardSummary;
  pilots: GradingBoardPilotRow[];
  filter_options: {
    facilities: string[];
    aircraft: string[];
    flight_rules: Array<{ value: string; label: string }>;
  };
  invalidated_count: number;
  permissions: {
    can_manage: boolean;
  };
}

export interface TelemetryPoint {
  rx?: number;
  ry?: number;
  local_x_m?: number;
  local_y_m?: number;
  x?: number;
  y?: number;
  z?: number;
  alt_agl_m?: number;
  alt_msl_m?: number;
  alt_agl_ft?: number;
  alt_msl_ft?: number;
  alt?: number;
  speed_knots?: number;
  speed_kts?: number;
  speed?: number;
  bank_deg?: number;
  bank?: number;
  section?: string;
  section_detail?: string;
  phase?: string;
  leg?: string;
  circuit_num?: number;
  circuitNum?: number;
  is_touchdown?: boolean;
}

export interface LsoReplayConfig {
  carrierName: string;
  carrierClass: string;
  carrierBrc: number;
  carrierFb: number;
  carrierSpeed: number;
  deckAngle: number;
  deckLength: number;
  deckWidth: number;
  wodKts: number;
  wodDir: number;
  wire?: number | null;
  passType: string;
  flightRules: string;
  touchdownDist: number;
  centerlineDev: number;
  touchdownSink: number;
  touchdownPitch: number;
  speeds: {
    initial: number;
    downwind: number;
    base: number;
    final: number;
    touchdown: number;
  };
  altitudes: {
    initial: number;
    downwind: number;
    base: number;
    final: number;
  };
  grade: string;
  score: number;
  pilot: string;
  aircraft: string;
  carrierImageUrl?: string;
  carrierRawImageUrl?: string;
  telemetry?: TelemetryPoint[] | null;
  carrierInfo?: {
    glideslope_deg?: number;
    [key: string]: unknown;
  };
}

export interface RsoCircuitConfig {
  circuitNum: number;
  passType: string;
  grade: string;
  score: number;
  spacingM: number;
  maxBank: number;
  touchdownDist: number;
  centerlineDev: number;
  touchdownSink: number;
  speeds: {
    initial: number;
    downwind: number;
    base: number;
    final: number;
    touchdown: number;
  };
  altitudes: {
    initial: number;
    downwind: number;
    base: number;
    final: number;
  };
  callouts?: string[];
}

export interface RsoReplayConfig {
  runwayId: string;
  reciprocalId?: string | null;
  parallelRunwayId?: string | null;
  latOffsetM?: number;
  runwayLength: number;
  runwayWidth: number;
  runwayHeading: number;
  reciprocalHeading: number;
  facilityName: string;
  entryType: string;
  trafficType: string;
  patternType: 'LEFT' | 'RIGHT' | 'STRAIGHT_IN' | string;
  spacingM: number;
  maxBank: number;
  touchdownDist: number;
  centerlineDev: number;
  touchdownSink: number;
  touchdownPitch: number;
  speeds: {
    initial: number;
    downwind: number;
    base: number;
    final: number;
    threshold: number;
    touchdown: number;
  };
  altitudes: {
    initial: number;
    downwind: number;
    base: number;
    final: number;
  };
  grade: string;
  score: number;
  pilot: string;
  aircraft: string;
  passType: string;
  circuits: RsoCircuitConfig[];
  telemetry?: TelemetryPoint[] | null;
}

export interface GradingPassDetail {
  id: number;
  user_id?: number | null;
  pilot_name: string;
  aircraft_type?: string | null;
  facility_type?: string | null;
  facility_name?: string | null;
  runway?: string | null;
  wire?: number | null;
  theatre?: string | null;
  flight_rules?: string | null;
  mission_time?: string | null;
  pass_number: number;
  grade: string;
  score: number;
  details?: string | null;
  metrics: GradingPassMetrics;
  callouts: string[];
  waveoff_reasons: string[];
  pass_timestamp?: string | null;
  duration_seconds: number;
  image_url?: string | null;
  grade_icon_url?: string | null;
  pass_type_label?: string | null;
  is_valid: boolean;
  invalidated_circuits: number[];
  invalidated_at?: string | null;
  invalidated_by_name?: string | null;
  invalidation_reason?: string | null;
  created_at?: string | null;
  individual_passes: GradingPassChip[];
  replay_config: LsoReplayConfig | RsoReplayConfig;
}

export interface GradingPassDetailResponse {
  success: boolean;
  board: GradingBoardType;
  timezone: string;
  permissions: {
    can_manage: boolean;
  };
  pass: GradingPassDetail;
}

export interface InvalidatedPassRecord {
  id: number;
  pilot_name: string;
  aircraft_type?: string | null;
  facility_name?: string | null;
  runway?: string | null;
  wire?: number | null;
  flight_rules?: string | null;
  grade?: string | null;
  score?: number | null;
  pass_timestamp?: string | null;
  created_at?: string | null;
  is_valid: boolean;
  invalidated_circuits: number[];
  invalidated_at?: string | null;
  invalidated_by_name?: string | null;
  invalidation_reason?: string | null;
}

export interface DcsExecutableInfo {
  found: boolean;
  executablePath: string | null;
  resolvedRoot: string;
}

export interface DcsLaunchResult {
  executablePath: string;
  serverAddress: string;
  usedPassword: boolean;
  pid: number | null;
  mode?: 'launched' | 'connected_running' | string;
  hookPath?: string;
  launcherBypassedInOptions?: boolean;
}

export interface DcsLaunchStatusEvent {
  serverName?: string | null;
  serverAddress: string;
  stage:
    | 'installing_hook'
    | 'launching'
    | 'waiting_for_dcs'
    | 'warming_up'
    | 'connecting'
    | 'connected'
    | 'error'
    | string;
  message: string;
  pid?: number | null;
}

export interface DcsServerLinkedOperation {
  id: number;
  name: string;
  slug: string;
  status: string;
  is_active: boolean;
  is_training: boolean;
  theatre_name?: string | null;
}

export interface DcsServerIntegrityCheck {
  require_pure_clients?: boolean | null;
  require_pure_models?: boolean | null;
  require_pure_scripts?: boolean | null;
  require_pure_textures?: boolean | null;
}

export interface DcsServerEntry {
  id?: number | null;
  server_name: string;
  display_name: string;
  is_configured: boolean;
  node?: string | null;
  status: string;
  mission?: string | null;
  map?: string | null;
  players_online: number;
  max_players?: number | null;
  host?: string | null;
  port: number;
  connect_address?: string | null;
  has_password: boolean;
  password?: string | null;
  srs_address?: string | null;
  has_srs_eam_password?: boolean;
  srs_eam_password?: string | null;
  access_tier: 'community' | 'core';
  access_locked: boolean;
  can_connect: boolean;
  category?: string | null;
  description?: string | null;
  sort_order: number;
  restart_in?: number | null;
  restart_at?: string | null;
  integrity_check?: DcsServerIntegrityCheck | null;
  linked_campaigns: DcsServerLinkedOperation[];
  linked_training_maps: DcsServerLinkedOperation[];
}

export interface DcsServerBrowserSummary {
  total_servers: number;
  online_servers: number;
  running_servers: number;
  paused_servers: number;
  offline_servers: number;
  total_players_online: number;
  bot_online: boolean;
  bot_error?: string | null;
  fetched_at: string;
}

export interface DcsServerBrowserResponse {
  success: boolean;
  servers: DcsServerEntry[];
  summary: DcsServerBrowserSummary;
}

export interface DcsServerMissionPlayer {
  name: string;
  side?: string | null;
  unit_type?: string | null;
  unit_name?: string | null;
  group?: string | null;
  slot?: string | null;
  ping?: number | null;
  ucid?: string | null;
}

export interface DcsServerMissionDetail {
  name?: string | null;
  filename?: string | null;
  map?: string | null;
  start_time?: unknown;
  mission_time?: unknown;
  uptime_seconds?: number | null;
  date?: string | null;
  description?: string | null;
  players: DcsServerMissionPlayer[];
  raw?: Record<string, unknown>;
}

export interface DcsServerWeatherWind {
  speed: number | null;
  dir: number | null;
}

export interface DcsServerWeather {
  temperature_c?: number | null;
  qnh_mmhg?: number | null;
  qnh_inhg?: number | null;
  qnh_hpa?: number | null;
  wind_ground?: DcsServerWeatherWind | null;
  wind_2000?: DcsServerWeatherWind | null;
  wind_8000?: DcsServerWeatherWind | null;
  clouds_preset?: string | null;
  clouds_base_m?: number | null;
  clouds_thickness_m?: number | null;
  clouds_density?: number | null;
  fog_enabled: boolean;
  fog_visibility_m?: number | null;
  visibility_m?: number | null;
  turbulence?: number | null;
  metar?: string | null;
  raw?: Record<string, unknown>;
}

export interface DcsServerRotationItem {
  index: number;
  name: string;
  filename?: string | null;
  is_active: boolean;
}

export interface DcsServerStats {
  total_players?: number | null;
  active_players?: number | null;
  total_sorties?: number | null;
  total_playtime_hours?: number | null;
  avg_playtime_hours?: number | null;
  kills?: number | null;
  deaths?: number | null;
  raw?: Record<string, unknown>;
}

export interface DcsServerTopAircraft {
  name: string;
  playtime_hours?: number | null;
  sorties?: number | null;
  kills?: number | null;
}

export interface DcsServerExtension {
  name: string;
  version?: string | null;
  value?: string | null;
  status?: string | null;
  enabled?: boolean | null;
  running?: boolean | null;
}

export interface DcsServerDetailResponse {
  success: boolean;
  server: DcsServerEntry;
  mission_detail?: DcsServerMissionDetail | null;
  weather?: DcsServerWeather | null;
  mission_rotation?: {
    active_index?: number | null;
    missions: DcsServerRotationItem[];
  } | null;
  stats?: DcsServerStats | null;
  top_aircraft?: DcsServerTopAircraft[];
  players?: DcsServerMissionPlayer[];
  extensions?: DcsServerExtension[];
  fetched_at: string;
}

export type LearningZoneSubTab = 'home' | 'all' | 'tracked' | 'issued' | 'lessons' | 'instructors';

export type InstructorZoneSubTab = 'report' | 'tracked' | 'lessons' | 'efb_pages' | 'resources';

export interface InstructorZoneViewerContext {
  user_id: number;
  is_super_admin: boolean;
  is_council: boolean;
  is_squadron_leadership: boolean;
  is_specialist: boolean;
  specialist_positions: string[];
  instructed_airframe_ids: number[];
}

export interface InstructorZoneSummary {
  total_airframes_with_trainees: number;
  total_in_training_assignments: number;
  unique_airframe_trainees: number;
  active_airframe_trainees: number;
  unique_qualification_trainees: number;
  total_tracked_qualifications: number;
  total_unique_trainees: number;
  airframes_needing_instructors: number;
  pinned_students_count?: number;
}

export interface InstructorZoneInstructor {
  id: number;
  name: string;
  callsign: string;
  discord_id: string | null;
  avatar_url: string | null;
  rank: string | null;
  squadron: string | null;
  is_primary: boolean;
}

export interface InstructorZoneTrackedQualificationRef {
  certificate_id: number;
  code: string;
  name: string;
  airframe_name?: string | null;
  started_at: string | null;
}

export interface InstructorZoneTraineeBase {
  id: number;
  name: string;
  callsign: string;
  discord_id: string | null;
  avatar_url: string | null;
  grade: string;
  grade_name: string;
  insignia_url: string | null;
  group: 'CORE' | 'Community' | string;
  is_core: boolean;
  status: string;
  status_label: string;
  status_color: string;
  squadron: string | null;
  squadron_abbreviation: string | null;
  timezone: string | null;
  enlisted_at: string | null;
  qualified_airframes_count: number;
  instructor_notes_count?: number;
}

export interface InstructorZoneAirframeTrainee extends InstructorZoneTraineeBase {
  is_primary: boolean;
  is_pilot: boolean;
  is_crew: boolean;
  started_at: string | null;
  tracked_qualifications: InstructorZoneTrackedQualificationRef[];
}

export interface InstructorZoneAirframeItem {
  id: number;
  name: string;
  abbreviation: string;
  dcs_entity: string | null;
  image_url: string | null;
  squadron_id: number | null;
  squadron: string | null;
  squadron_abbreviation: string | null;
  sort_order: number;
  trainee_count: number;
  active_trainee_count: number;
  instructor_count: number;
  instructors: InstructorZoneInstructor[];
  trainees: InstructorZoneAirframeTrainee[];
}

export interface InstructorZoneQualificationTrainee extends InstructorZoneTraineeBase {
  started_at: string | null;
}

export interface InstructorZoneQualificationItem {
  id: number;
  code: string;
  name: string;
  airframe_id: number | null;
  airframe_name: string | null;
  airframe_abbreviation: string | null;
  trainee_count: number;
  active_trainee_count: number;
  trainees: InstructorZoneQualificationTrainee[];
}

export interface InstructorZoneMemberAirframeRef {
  airframe_id: number;
  name: string;
  abbreviation: string;
  squadron: string | null;
  image_url: string | null;
  is_primary: boolean;
  started_at: string | null;
}

export interface InstructorZoneMemberRow extends InstructorZoneTraineeBase {
  in_training_airframes: InstructorZoneMemberAirframeRef[];
  tracked_qualifications: InstructorZoneTrackedQualificationRef[];
}

export interface InstructorZonePinnedStudent extends InstructorZoneMemberRow {
  pinned_at: string | null;
  wip_note: string | null;
}

export interface InstructorZoneReportResponse {
  success: boolean;
  generated_at: string;
  viewer: InstructorZoneViewerContext;
  summary: InstructorZoneSummary;
  airframes: InstructorZoneAirframeItem[];
  qualifications: InstructorZoneQualificationItem[];
  trainees: InstructorZoneMemberRow[];
  pinned_students?: InstructorZonePinnedStudent[];
  pinned_student_ids?: number[];
}



/** Super Admin member override (GET/PATCH admin/members/{id}). */
export interface AdminMemberRecord {
  id: number;
  name: string;
  discord_id: string;
  dcs_ucid: string | null;
  xp: number;
  roles: string[];
  positions: string[];
}

export interface AdminMemberOptions {
  roles: string[];
  positions: string[];
}

export interface AdminMemberDetailResponse {
  success: boolean;
  member: AdminMemberRecord;
  options: AdminMemberOptions;
  error?: string;
}

export interface AdminMemberUpdatePayload {
  name?: string;
  discord_id?: string;
  dcs_ucid?: string | null;
  xp?: number;
  reason?: string;
  roles?: string[];
  positions?: string[];
}

export interface AdminMemberUpdateResponse {
  success: boolean;
  message?: string;
  error?: string;
  member?: AdminMemberRecord;
}

export interface AdminMemberUcidSyncResponse {
  success: boolean;
  changed?: boolean;
  dcs_ucid?: string | null;
  message?: string;
  error?: string;
}

export interface AdminDcsUcidSyncResponse {
  success: boolean;
  checked?: number;
  updated?: number;
  message?: string;
  error?: string;
}

export type SrsModulation = 'AM' | 'FM';
export type SrsCoalition = 'spectator' | 'blue' | 'red';

export interface SrsServerTarget {
  serverKey: string;
  label: string;
  address: string;
  enabled: boolean;
  coalition: SrsCoalition;
  useEam: boolean;
  eamPassword?: string | null;
  isCustom?: boolean;
  hasApiEamPassword?: boolean;
  hasKeyringEamPassword?: boolean;
  accessLocked?: boolean;
}

export interface SrsFreqPreset {
  id: string;
  label: string;
  frequencyMhz: string;
  freqHz: number;
  modulation: SrsModulation;
  enabled: boolean;
  volume: number;
  muted: boolean;
  solo: boolean;
  source: 'default' | 'custom' | 'portal';
}

export interface SrsAudioDevice {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface SrsAudioConfig {
  outputDeviceId: string | null;
  masterVolume: number;
  masterMuted: boolean;
  radioFxEnabled: boolean;
  radioFxIntensity: number;
}

export interface SrsServerStatusEvent {
  serverKey: string;
  label: string;
  address: string;
  state: 'connecting' | 'connected' | 'error' | 'stopped';
  error?: string | null;
  eamAuthenticated?: boolean | null;
  diag?: string | null;
}

export interface SrsRxActivityEvent {
  serverKey: string;
  serverLabel: string;
  presetId?: string | null;
  freqHz: number;
  modulation: string;
  senderGuid: string;
  senderName: string;
  isActive: boolean;
  timestampMs: number;
}

export interface SrsLogEntry {
  id: string;
  serverKey: string;
  serverLabel: string;
  freqMhz: string;
  modulation: string;
  senderName: string;
  timestampMs: number;
}

export interface SrsRuntimeSnapshot {
  isMonitoring: boolean;
  activeServerKeys: string[];
}

export interface TaskforceFrequencyItem {
  id: number;
  name: string;
  frequency: string;
  modulation: string;
  band: string;
  notes?: string | null;
  sort_order: number;
}
