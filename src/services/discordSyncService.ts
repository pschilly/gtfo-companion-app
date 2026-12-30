import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export type DiscordRoleCategory = 'group' | 'rank' | 'squadron' | 'role' | 'tag' | 'training';

export interface DiscordRoleReason {
  category: DiscordRoleCategory | string;
  label: string;
}

export interface DiscordExpectedRoleItem {
  role_id: string;
  label: string;
  discord_name: string | null;
  color_hex: string | null;
  exists_in_discord: boolean;
  managed: boolean;
  reasons: DiscordRoleReason[];
}

export interface DiscordExtraRoleItem {
  role_id: string;
  label: string;
  discord_name: string | null;
  color_hex: string | null;
  categories: string[];
  sources: DiscordRoleReason[];
}

export interface DiscordMemberBrief {
  id: string;
  username: string;
  global_name: string | null;
  nick: string | null;
  avatar_url: string | null;
  joined_at: string | null;
  all_roles_count?: number;
}

export interface DiscordSyncMemberRow {
  user_id: number;
  name: string;
  discord_id: string | null;
  avatar_url: string | null;
  group: 'core' | 'community' | string;
  status: 'active' | 'inactive' | 'reserve' | 'awol' | string;
  rank_name: string | null;
  rank_abbreviation: string | null;
  squadrons: Array<{ id: number; name: string; abbreviation: string | null }>;
  roles: string[];
  is_super_admin: boolean;
  match_status: 'verified' | 'id_sync_candidate' | 'missing_from_discord';
  match_source: string | null;
  discord_member: DiscordMemberBrief | null;
  suggested_discord_member: DiscordMemberBrief | null;
  expected_role_count: number;
  actual_managed_role_count: number;
  missing_roles: DiscordExpectedRoleItem[];
  extra_roles: DiscordExtraRoleItem[];
  invalid_config_roles: DiscordExpectedRoleItem[];
  has_role_drift: boolean;
  expected_nick: string;
  nickname_matches: boolean | null;
  avatar_outdated: boolean;
  can_remove: boolean;
}

export interface DiscordOnlyMemberRow {
  discord_id: string;
  username: string;
  global_name: string | null;
  nick: string | null;
  avatar_url: string | null;
  joined_at: string | null;
  has_member_role: boolean;
  has_core_role: boolean;
  managed_roles: Array<{
    role_id: string;
    label: string;
    color_hex: string | null;
    categories: string[];
  }>;
  all_roles_count: number;
}

export interface DiscordManagedRoleMapRow {
  role_id: string;
  label: string;
  discord_name: string | null;
  color_hex: string | null;
  position: number;
  managed: boolean;
  exists_in_discord: boolean;
  categories: string[];
  sources: Array<{ category: string; label: string; entity_id: number | string }>;
  expected_member_count: number;
  actual_member_count: number;
}

export interface DiscordSyncApiProtection {
  from_cache: boolean;
  snapshot_fetched_at: string | null;
  snapshot_expires_at: string | null;
  snapshot_ttl_seconds: number;
  refresh_cooldown_seconds: number;
  api_calls_used: number;
  cooldown_blocked: boolean;
  cooldown_remaining_seconds: number;
  rate_limited: boolean;
  retry_after_seconds: number;
  backoff_seconds_remaining: number;
  posting_enabled: boolean;
  warning: string | null;
}

export interface DiscordSyncBatchJob {
  batch_id: string;
  actor_user_id: number;
  status: 'queued' | 'running' | 'paused_rate_limit' | 'completed' | 'failed';
  total: number;
  processed: number;
  succeeded: number;
  unchanged: number;
  failed: number;
  api_calls_used: number;
  remaining_user_ids: number[];
  retry_after_seconds: number;
  errors: Array<{ user_id: number; name: string; error: string }>;
  started_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface DiscordSyncOverviewResponse {
  success: boolean;
  generated_at: string;
  summary: {
    total_db_members: number;
    total_discord_members: number;
    verified_in_discord: number;
    id_sync_candidates: number;
    missing_from_discord: number;
    role_drift_count: number;
    nickname_drift_count: number;
    outdated_avatars_count: number;
    discord_only_total: number;
    discord_only_with_gtfo_roles: number;
    managed_roles_count: number;
  };
  api_protection: DiscordSyncApiProtection;
  active_batch_job: DiscordSyncBatchJob | null;
  members: DiscordSyncMemberRow[];
  discord_only_members: DiscordOnlyMemberRow[];
  role_map: DiscordManagedRoleMapRow[];
  error?: string;
}

export interface DiscordSyncLinkInput {
  user_id: number;
  discord_id: string;
}

export interface DiscordSyncActionResult {
  success: boolean;
  message?: string;
  error?: string;
  updated?: Array<{ user_id: number; name: string; discord_id?: string }>;
  removed?: Array<{ user_id: number; name: string }>;
  skipped?: Array<{ user_id: number; name?: string; discord_id?: string; reason: string }>;
}

export interface DiscordSingleRoleSyncResponse {
  success: boolean;
  message?: string;
  error?: string;
  result?: {
    success: boolean;
    changed: boolean;
    user_id: number;
    name: string;
    added_roles: string[];
    removed_roles: string[];
    skipped_roles: Array<{ role_id: string; reason: string }>;
    api_calls_used: number;
    rate_limited: boolean;
    retry_after_seconds: number;
    error: string | null;
  };
}

export interface DiscordAvatarSyncResponse {
  success: boolean;
  message?: string;
  error?: string;
  result?: {
    checked: number;
    updated: number;
    unchanged: number;
    skipped_custom: number;
    not_in_guild: number;
  };
}

export interface DiscordBatchJobResponse {
  success: boolean;
  message?: string;
  error?: string;
  job?: DiscordSyncBatchJob;
}

export async function fetchDiscordSyncOverview(
  portalBaseUrl: string,
  token?: string
): Promise<DiscordSyncOverviewResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordSyncOverviewResponse>(
    `${base}/admin/discord-sync`,
    'GET',
    undefined,
    token
  );
}

export async function refreshDiscordSyncSnapshot(
  portalBaseUrl: string,
  token?: string
): Promise<DiscordSyncOverviewResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordSyncOverviewResponse>(
    `${base}/admin/discord-sync/refresh`,
    'POST',
    {},
    token
  );
}

export async function syncMemberDiscordIds(
  portalBaseUrl: string,
  links: DiscordSyncLinkInput[],
  token?: string
): Promise<DiscordSyncActionResult> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordSyncActionResult>(
    `${base}/admin/discord-sync/sync-ids`,
    'POST',
    { links },
    token
  );
}

export async function syncMemberAvatarsFromDiscord(
  portalBaseUrl: string,
  userIds?: number[],
  token?: string
): Promise<DiscordAvatarSyncResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordAvatarSyncResponse>(
    `${base}/admin/discord-sync/sync-avatars`,
    'POST',
    userIds && userIds.length > 0 ? { user_ids: userIds } : {},
    token
  );
}

export async function markDepartedMembersAwol(
  portalBaseUrl: string,
  userIds: number[],
  token?: string
): Promise<DiscordSyncActionResult> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordSyncActionResult>(
    `${base}/admin/discord-sync/members/mark-awol`,
    'POST',
    { user_ids: userIds },
    token
  );
}

export async function removeDepartedMembers(
  portalBaseUrl: string,
  userIds: number[],
  token?: string
): Promise<DiscordSyncActionResult> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordSyncActionResult>(
    `${base}/admin/discord-sync/members/remove`,
    'POST',
    { user_ids: userIds },
    token
  );
}

export async function syncSingleMemberDiscordRoles(
  portalBaseUrl: string,
  userId: number,
  token?: string
): Promise<DiscordSingleRoleSyncResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordSingleRoleSyncResponse>(
    `${base}/admin/discord-sync/members/${encodeURIComponent(String(userId))}/sync-roles`,
    'POST',
    {},
    token
  );
}

export async function startBulkDiscordRoleSync(
  portalBaseUrl: string,
  userIds: number[],
  token?: string
): Promise<DiscordBatchJobResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordBatchJobResponse>(
    `${base}/admin/discord-sync/bulk-sync-roles`,
    'POST',
    { user_ids: userIds },
    token
  );
}

export async function fetchDiscordSyncBatchJob(
  portalBaseUrl: string,
  batchId: string,
  token?: string
): Promise<DiscordBatchJobResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<DiscordBatchJobResponse>(
    `${base}/admin/discord-sync/jobs/${encodeURIComponent(batchId)}`,
    'GET',
    undefined,
    token
  );
}
