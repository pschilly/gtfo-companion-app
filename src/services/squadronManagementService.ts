import { normalizePortalCdnUrl } from '../data/portalData';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export type SquadronPositionCode = 'co' | 'xo' | 'fl' | 'fi' | 'av';

export interface SquadronPositionOption {
  value: SquadronPositionCode;
  label: string;
  color: string;
  leadership_allowed: boolean;
}

export interface SquadronRosterMember {
  id: number;
  name: string;
  callsign: string;
  discord_id?: string | null;
  avatar?: string | null;
  status: string;
  status_label: string;
  status_color: string;
  grade: string;
  grade_name: string;
  insignia_url?: string | null;
  primary_airframe?: string | null;
  primary_airframe_abbreviation?: string | null;
  position: SquadronPositionCode;
  position_label: string;
  position_color: string;
  flight_identifier?: string | null;
  dcs_last_seen?: string | null;
  xp: number;
  enlisted_at?: string | null;
  can_edit_position: boolean;
  can_edit_flight_identifier: boolean;
}

export interface LeadershipManagedSquadron {
  id: number;
  slug: string;
  abbreviation: string;
  name: string;
  nickname?: string | null;
  is_opfor: boolean;
  emblem_url?: string | null;
  pilots_count: number;
  airframes: Array<{
    id: number;
    name: string;
    abbreviation?: string | null;
  }>;
  roster: SquadronRosterMember[];
}

export interface LeadershipSquadronsResponse {
  success: boolean;
  squadrons: LeadershipManagedSquadron[];
  permissions: {
    is_super_admin: boolean;
    is_council: boolean;
    is_squadron_leadership: boolean;
    allowed_positions: SquadronPositionCode[];
  };
  position_options: SquadronPositionOption[];
}

export interface AdminSquadronCallsign {
  callsign: string;
  airframe?: number | string | null;
  purpose?: string | null;
}

export interface AdminSquadronFrequency {
  name: string;
  frequency: string;
  modulation: string;
  band: string;
  notes?: string | null;
}

export interface AdminSquadronQualificationRule {
  name: string;
  logic: 'all' | 'any';
  certificate_ids: number[];
}

export interface AdminSquadronRecord {
  id: number;
  slug: string;
  abbreviation: string;
  name: string;
  nickname?: string | null;
  is_opfor: boolean;
  sort_order: number;
  image_path?: string | null;
  image_url?: string | null;
  description?: string | null;
  discord_role: string;
  discord_webhook?: string | null;
  qualification_rules_operator: 'AND' | 'OR';
  qualification_rules: AdminSquadronQualificationRule[];
  certificate_ids: number[];
  airframe_ids: number[];
  airframes: Array<{
    id: number;
    name: string;
    abbreviation?: string | null;
  }>;
  callsigns: AdminSquadronCallsign[];
  frequencies: AdminSquadronFrequency[];
  liveries: string[];
  users_count: number;
  roster: SquadronRosterMember[];
}

export interface AdminSquadronOptions {
  airframes: Array<{
    id: number;
    name: string;
    abbreviation?: string | null;
    squadron_id?: number | null;
    squadron_name?: string | null;
  }>;
  certificates: Array<{
    id: number;
    code?: string | null;
    name: string;
    airframe_label: string;
  }>;
  users: Array<{
    id: number;
    name: string;
    discord_id?: string | null;
    avatar?: string | null;
    grade: string;
    status: string;
    group: string;
    squadron_ids: number[];
    squadron_names: string[];
  }>;
  positions: SquadronPositionOption[];
  radio_bands: string[];
  radio_modulations: Array<{ value: string; label: string }>;
}

export interface AdminSquadronsResponse {
  success: boolean;
  items: AdminSquadronRecord[];
  options: AdminSquadronOptions;
}

export interface AdminSquadronPayload {
  abbreviation: string;
  name: string;
  nickname?: string | null;
  is_opfor?: boolean;
  sort_order?: number;
  description?: string | null;
  image_data_url?: string | null;
  remove_image?: boolean;
  discord_role: string;
  discord_webhook?: string | null;
  airframe_ids?: number[];
  qualification_rules_operator?: 'AND' | 'OR';
  qualification_rules?: AdminSquadronQualificationRule[];
  certificate_ids?: number[];
  callsigns?: AdminSquadronCallsign[];
  frequencies?: AdminSquadronFrequency[];
  liveries?: string[];
}

function normalizeRosterRow(row: SquadronRosterMember): SquadronRosterMember {
  return {
    ...row,
    avatar: row.avatar ? normalizePortalCdnUrl(row.avatar, '') : null,
    insignia_url: row.insignia_url ? normalizePortalCdnUrl(row.insignia_url, '') : null,
  };
}

function normalizeAdminSquadron(item: AdminSquadronRecord): AdminSquadronRecord {
  return {
    ...item,
    image_url: item.image_url ? normalizePortalCdnUrl(item.image_url, '') : null,
    roster: Array.isArray(item.roster) ? item.roster.map(normalizeRosterRow) : [],
  };
}

export async function fetchLeadershipSquadrons(
  portalBaseUrl: string,
  token?: string
): Promise<LeadershipSquadronsResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<LeadershipSquadronsResponse>(
    `${base}/squadrons/manage`,
    'GET',
    undefined,
    token
  );
  return {
    ...res,
    squadrons: (res.squadrons || []).map((sq) => ({
      ...sq,
      emblem_url: sq.emblem_url ? normalizePortalCdnUrl(sq.emblem_url, '') : null,
      roster: Array.isArray(sq.roster) ? sq.roster.map(normalizeRosterRow) : [],
    })),
  };
}

export async function updateLeadershipRosterMember(
  portalBaseUrl: string,
  squadronId: number,
  memberId: number,
  payload: { position?: SquadronPositionCode; flight_identifier?: string | null },
  token?: string
): Promise<{
  success: boolean;
  message?: string;
  member?: SquadronRosterMember;
  roster?: SquadronRosterMember[];
}> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    message?: string;
    member?: SquadronRosterMember;
    roster?: SquadronRosterMember[];
  }>(`${base}/squadrons/manage/${squadronId}/roster/${memberId}`, 'PATCH', payload, token);

  return {
    ...res,
    member: res.member ? normalizeRosterRow(res.member) : undefined,
    roster: Array.isArray(res.roster) ? res.roster.map(normalizeRosterRow) : undefined,
  };
}

export async function fetchAdminSquadrons(
  portalBaseUrl: string,
  token?: string
): Promise<AdminSquadronsResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<AdminSquadronsResponse>(
    `${base}/admin/squadrons`,
    'GET',
    undefined,
    token
  );
  return {
    ...res,
    items: (res.items || []).map(normalizeAdminSquadron),
    options: {
      ...res.options,
      users: (res.options?.users || []).map((u) => ({
        ...u,
        avatar: u.avatar ? normalizePortalCdnUrl(u.avatar, '') : null,
      })),
    },
  };
}

export async function createAdminSquadron(
  portalBaseUrl: string,
  payload: AdminSquadronPayload,
  token?: string
): Promise<{ success: boolean; message?: string; item: AdminSquadronRecord }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    message?: string;
    item: AdminSquadronRecord;
  }>(`${base}/admin/squadrons`, 'POST', payload, token);
  return { ...res, item: normalizeAdminSquadron(res.item) };
}

export async function updateAdminSquadron(
  portalBaseUrl: string,
  squadronId: number,
  payload: AdminSquadronPayload,
  token?: string
): Promise<{ success: boolean; message?: string; item: AdminSquadronRecord }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    message?: string;
    item: AdminSquadronRecord;
  }>(`${base}/admin/squadrons/${squadronId}`, 'PUT', payload, token);
  return { ...res, item: normalizeAdminSquadron(res.item) };
}

export async function deleteAdminSquadron(
  portalBaseUrl: string,
  squadronId: number,
  token?: string
): Promise<{ success: boolean; message?: string; deleted_id: number }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(`${base}/admin/squadrons/${squadronId}`, 'DELETE', undefined, token);
}

export async function addAdminSquadronRosterMember(
  portalBaseUrl: string,
  squadronId: number,
  payload: {
    user_id: number;
    position?: SquadronPositionCode;
    flight_identifier?: string | null;
    override_qualifications?: boolean;
    replace_existing?: boolean;
  },
  token?: string
): Promise<{
  success: boolean;
  message?: string;
  error?: string;
  requires_override?: boolean;
  missing_qualifications?: string[];
  member?: SquadronRosterMember;
  roster?: SquadronRosterMember[];
}> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    message?: string;
    error?: string;
    requires_override?: boolean;
    missing_qualifications?: string[];
    member?: SquadronRosterMember;
    roster?: SquadronRosterMember[];
  }>(`${base}/admin/squadrons/${squadronId}/roster`, 'POST', payload, token);

  return {
    ...res,
    member: res.member ? normalizeRosterRow(res.member) : undefined,
    roster: Array.isArray(res.roster) ? res.roster.map(normalizeRosterRow) : undefined,
  };
}

export async function updateAdminSquadronRosterMember(
  portalBaseUrl: string,
  squadronId: number,
  memberId: number,
  payload: { position?: SquadronPositionCode; flight_identifier?: string | null },
  token?: string
): Promise<{
  success: boolean;
  message?: string;
  member?: SquadronRosterMember;
  roster?: SquadronRosterMember[];
}> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    message?: string;
    member?: SquadronRosterMember;
    roster?: SquadronRosterMember[];
  }>(`${base}/admin/squadrons/${squadronId}/roster/${memberId}`, 'PATCH', payload, token);

  return {
    ...res,
    member: res.member ? normalizeRosterRow(res.member) : undefined,
    roster: Array.isArray(res.roster) ? res.roster.map(normalizeRosterRow) : undefined,
  };
}

export async function removeAdminSquadronRosterMember(
  portalBaseUrl: string,
  squadronId: number,
  memberId: number,
  token?: string
): Promise<{
  success: boolean;
  message?: string;
  removed_user_id: number;
  roster?: SquadronRosterMember[];
}> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    message?: string;
    removed_user_id: number;
    roster?: SquadronRosterMember[];
  }>(`${base}/admin/squadrons/${squadronId}/roster/${memberId}`, 'DELETE', undefined, token);

  return {
    ...res,
    roster: Array.isArray(res.roster) ? res.roster.map(normalizeRosterRow) : undefined,
  };
}
