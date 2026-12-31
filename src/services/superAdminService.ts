import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface AdminSamSystem {
  id: number;
  name: string;
  brevity?: string | null;
  min_range: number;
  max_range: number;
  min_alt: number;
  max_alt: number;
  lock_time?: string | null;
  guidance: string;
  type: string;
  rwr_symbol?: string | null;
  harm_track?: number | null;
  harm_search?: number | null;
  ecm: string;
  chaff: string;
  flare: string;
  notes?: string | null;
  countering_techniques?: string | null;
}

export interface AdminWarehouseItem {
  id: number;
  name: string;
  dcs_entity?: string | null;
  clsid?: string | null;
  category?: string | null;
  wsType?: string | null;
  cost_usd?: number | null;
  credit_cost?: number | null;
  weight?: number | null;
}

export interface AdminTheatre {
  id: number;
  name: string;
  metar_icao?: string | null;
  description?: string | null;
  magnetic_declination: number;
  bounds_json?: unknown;
  sort_order: number;
  users_count?: number;
}

export interface AdminAirbaseFrequency {
  name: string;
  frequency: string;
  modulation: string;
  band: string;
  notes?: string | null;
}

export interface AdminAirbaseDcsFrequency {
  frequency: string;
  modulation: string;
}

export interface AdminAirbase {
  id: number;
  name: string;
  slug: string;
  icao?: string | null;
  theatre_id: number;
  theatre_name?: string | null;
  tacan?: string | null;
  elevation?: number | null;
  ils?: string | null;
  lat?: number | null;
  lng?: number | null;
  description?: string | null;
  runways: string[];
  frequencies: AdminAirbaseDcsFrequency[];
  custom_frequencies: AdminAirbaseFrequency[];
  airbase_image?: string | null;
  airbase_image_url?: string | null;
  procedures_count?: number;
  charts_count?: number;
}

export interface AdminTasking {
  id: number;
  slug: string;
  label: string;
  description?: string | null;
  color?: string | null;
  icon?: string | null;
  sort_order: number;
}

export interface AdminAirframe {
  id: number;
  name: string;
  abbreviation?: string | null;
  dcs_entity?: string | null;
  squadron_id?: number | null;
  squadron_name?: string | null;
  discord_role?: string | null;
  description?: string | null;
  image_url?: string | null;
  cost_usd?: number | null;
  credit_cost?: number | null;
  sort_order: number;
  pilots_count?: number;
  instructors_count?: number;
}

export interface AdminRank {
  id: number;
  name: string;
  abbreviation?: string | null;
  xp_required: number;
  discord_role?: string | null;
  description?: string | null;
  image_url?: string | null;
  perks: string[];
  users_count?: number;
}

export interface AdminDcsServer {
  id: number;
  server_name: string;
  display_name?: string | null;
  host?: string | null;
  port: number;
  password?: string | null;
  srs_address?: string | null;
  srs_eam_password?: string | null;
  access_tier: 'community' | 'core';
  category?: string | null;
  description?: string | null;
  max_players?: number | null;
  is_enabled: boolean;
  sort_order: number;
}

export interface AdminBotServerCandidate {
  name: string;
  node?: string | null;
  status?: string | null;
  map?: string | null;
  mission?: string | null;
}

export interface AdminNotificationTemplate {
  id: number;
  name: string;
  slug: string;
  description?: string | null;
  is_dm: boolean;
  discord_channel_id?: string | null;
  discord_channel_label?: string | null;
  webhook_url?: string | null;
  embed_title?: string | null;
  embed_color?: string | null;
  thumbnail_url?: string | null;
  message_body: string;
  is_enabled: boolean;
  updated_at?: string | null;
}

export interface AdminNotificationTemplateOptions {
  channels: Array<{ value: string; label: string; group: string }>;
  placeholders: Array<{ tag: string; description: string }>;
  colors: Array<{ value: string; label: string }>;
}

export type AdminResourceSlug =
  | 'sam-systems'
  | 'warehouse-items'
  | 'theatres'
  | 'airbases'
  | 'taskings'
  | 'airframes'
  | 'ranks'
  | 'dcs-servers'
  | 'notification-templates';

export async function previewAdminNotificationTemplate(
  portalBaseUrl: string,
  id: number,
  token?: string
): Promise<{ success: boolean; message?: string }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/admin/notification-templates/${id}/preview`,
    'POST',
    undefined,
    token
  );
}

export async function fetchAdminList<T, Extra = Record<string, unknown>>(
  portalBaseUrl: string,
  resource: AdminResourceSlug,
  token?: string
): Promise<{ success: boolean; items: T[] } & Extra> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(`${base}/admin/${resource}`, 'GET', undefined, token);
}

export async function createAdminRecord<T>(
  portalBaseUrl: string,
  resource: AdminResourceSlug,
  payload: Record<string, unknown>,
  token?: string
): Promise<{ success: boolean; item: T }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(`${base}/admin/${resource}`, 'POST', payload, token);
}

export async function updateAdminRecord<T>(
  portalBaseUrl: string,
  resource: AdminResourceSlug,
  id: number,
  payload: Record<string, unknown>,
  token?: string
): Promise<{ success: boolean; item: T }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(`${base}/admin/${resource}/${id}`, 'PUT', payload, token);
}

export async function deleteAdminRecord(
  portalBaseUrl: string,
  resource: AdminResourceSlug,
  id: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(`${base}/admin/${resource}/${id}`, 'DELETE', undefined, token);
}

export interface AdoptionClientMetrics {
  first_seen_at: string | null;
  last_seen_at: string | null;
  last_login_at: string | null;
  login_count: number;
  session_windows_count: number;
  app_version: string | null;
  platform: string | null;
  device_name: string | null;
}

export interface AdoptionMemberRecord {
  id: number;
  name: string;
  discord_id: string | null;
  avatar_url: string | null;
  status: string | null;
  group: string | null;
  rank_name: string | null;
  rank_abbr: string | null;
  squadrons: string[];
  usage_segment: 'desktop_only' | 'both' | 'web_only' | 'never';
  primary_client: 'desktop' | 'web' | null;
  desktop: AdoptionClientMetrics | null;
  web: AdoptionClientMetrics | null;
  last_seen_at: string | null;
  last_login_at: string | null;
  total_logins: number;
}

export interface AdoptionDailyTrendPoint {
  date: string;
  desktop: number;
  web: number;
  both: number;
  total: number;
}

export interface AdoptionVersionStat {
  version: string;
  users_count: number;
  active_30d_count: number;
  last_seen_at: string | null;
}

export interface AdoptionSquadronStat {
  squadron_id: number;
  squadron_name: string;
  total_members: number;
  desktop_ever: number;
  desktop_30d: number;
  web_only: number;
  never_seen: number;
  desktop_adoption_rate: number;
}

export interface AdoptionWindowCounts {
  desktop: number;
  web: number;
  total: number;
}

export interface CompanionAdoptionResponse {
  success: boolean;
  generated_at: string;
  days: number;
  summary: {
    total_members: number;
    active_roster_members: number;
    core_members_count: number;
    desktop_ever_users: number;
    web_ever_users: number;
    both_ever_users: number;
    desktop_only_ever_users: number;
    web_only_ever_users: number;
    never_seen_users: number;
    desktop_adoption_rate: number;
    desktop_active_30d_rate: number;
    active_24h: AdoptionWindowCounts;
    active_7d: AdoptionWindowCounts;
    active_30d: AdoptionWindowCounts;
    latest_desktop_version: string | null;
    min_required_version: string | null;
    outdated_desktop_users: number;
  };
  daily_trend: AdoptionDailyTrendPoint[];
  version_breakdown: AdoptionVersionStat[];
  squadron_breakdown: AdoptionSquadronStat[];
  members: AdoptionMemberRecord[];
}

export async function fetchCompanionAdoption(
  portalBaseUrl: string,
  days = 30,
  token?: string
): Promise<CompanionAdoptionResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<CompanionAdoptionResponse>(
    `${base}/admin/adoption?days=${encodeURIComponent(String(days))}`,
    'GET',
    undefined,
    token
  );
}

export type RackBadgeCategory = 'service_stripe' | 'council' | 'special';
export type RackBadgeRuleType = 'time_served' | 'council' | 'position_tag' | 'role' | 'manual';

export interface AdminRackBadge {
  id: number;
  slug: string;
  name: string;
  category: RackBadgeCategory;
  rule_type: RackBadgeRuleType;
  min_months: number | null;
  rule_value: string | null;
  image_path: string | null;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
  assigned_user_ids: number[];
  assigned_users_count: number;
  updated_at?: string | null;
}

export interface AdminRackBadgeOptions {
  categories: RackBadgeCategory[];
  rule_types: RackBadgeRuleType[];
  position_tags: string[];
  roles: string[];
  members: Array<{ id: number; name: string }>;
}

export interface AdminRackBadgesResponse {
  success: boolean;
  items: AdminRackBadge[];
  options: AdminRackBadgeOptions;
}

export interface AdminRackBadgePayload {
  name: string;
  slug?: string | null;
  category: RackBadgeCategory;
  rule_type: RackBadgeRuleType;
  min_months?: number | null;
  rule_value?: string | null;
  sort_order?: number;
  is_active?: boolean;
  image_data_url?: string | null;
  remove_image?: boolean;
  assigned_user_ids?: number[];
}

export async function fetchAdminRackBadges(
  portalBaseUrl: string,
  token?: string
): Promise<AdminRackBadgesResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<AdminRackBadgesResponse>(
    `${base}/admin/rack-badges`,
    'GET',
    undefined,
    token
  );
}

export async function createAdminRackBadge(
  portalBaseUrl: string,
  payload: AdminRackBadgePayload,
  token?: string
): Promise<{ success: boolean; item: AdminRackBadge }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/admin/rack-badges`,
    'POST',
    payload,
    token
  );
}

export async function updateAdminRackBadge(
  portalBaseUrl: string,
  id: number,
  payload: AdminRackBadgePayload,
  token?: string
): Promise<{ success: boolean; item: AdminRackBadge }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/admin/rack-badges/${id}`,
    'PUT',
    payload,
    token
  );
}

export async function deleteAdminRackBadge(
  portalBaseUrl: string,
  id: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/admin/rack-badges/${id}`,
    'DELETE',
    undefined,
    token
  );
}

export async function syncAdminServiceStripes(
  portalBaseUrl: string,
  overwrite = false,
  token?: string
): Promise<{ success: boolean; output: string; items: AdminRackBadge[] }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/admin/rack-badges/sync-service-stripes`,
    'POST',
    { overwrite },
    token
  );
}

export async function syncAdminRackBadges(
  portalBaseUrl: string,
  overwrite = false,
  token?: string
): Promise<{ success: boolean; output: string; items: AdminRackBadge[] }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/admin/rack-badges/sync-rack-badges`,
    'POST',
    { overwrite },
    token
  );
}
