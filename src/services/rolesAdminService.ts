import { CompanionPermissions, UserTier } from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface AdminRoleRecord {
  id: number;
  name: string;
  guard_name: string;
  discord_role: string | null;
  is_protected: boolean;
  permissions_count: number;
  users_count: number;
  permissions: string[];
  updated_at: string | null;
}

export interface CustomPermissionEntry {
  id: number;
  name: string;
  guard_name: string;
  description: string;
}

export interface ResourcePermissionAction {
  id: number;
  name: string;
  guard_name: string;
  action: string;
}

export interface ResourcePermissionGroup {
  subject: string;
  label: string;
  permissions: ResourcePermissionAction[];
}

export interface PagePermissionEntry {
  id: number;
  name: string;
  guard_name: string;
  label: string;
}

export interface OtherPermissionEntry {
  id: number;
  name: string;
  guard_name: string;
  label: string;
}

export interface PermissionCatalog {
  custom: CustomPermissionEntry[];
  resources: ResourcePermissionGroup[];
  pages: PagePermissionEntry[];
  other: OtherPermissionEntry[];
  total: number;
}

export interface RolesAdminOverviewResponse {
  success: boolean;
  roles: AdminRoleRecord[];
  permission_catalog: PermissionCatalog;
  guards: string[];
}

export interface RoleMutationResponse {
  success: boolean;
  role: AdminRoleRecord;
  message?: string;
  error?: string;
}

export interface RoleDeleteResponse {
  success: boolean;
  deleted_id: number;
  message?: string;
  error?: string;
}

export interface PermissionCreateResponse {
  success: boolean;
  permission: {
    id: number;
    name: string;
    guard_name: string;
  };
  message?: string;
  error?: string;
}

export interface RoleAdminUserRecord {
  id: number;
  name: string;
  discord_id: string | null;
  avatar_url: string | null;
  status: string | null;
  group: string | null;
  rank_abbr: string | null;
  squadrons: string[];
  roles: string[];
  positions: string[];
}

export interface RoleAdminUsersResponse {
  success: boolean;
  users: RoleAdminUserRecord[];
}

export interface UserPermissionsPreviewResponse {
  success: boolean;
  user: RoleAdminUserRecord;
  tier: UserTier;
  permissions: CompanionPermissions;
}

export interface SyncUserRolesResponse {
  success: boolean;
  user: RoleAdminUserRecord;
  message?: string;
  error?: string;
}

export interface SyncRoleMembersResponse {
  success: boolean;
  role: AdminRoleRecord;
  member_ids: number[];
  message?: string;
  error?: string;
}

export async function fetchRolesAdminOverview(
  portalBaseUrl: string,
  token?: string
): Promise<RolesAdminOverviewResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<RolesAdminOverviewResponse>(
    `${base}/admin/roles`,
    'GET',
    undefined,
    token
  );
}

export async function createAdminRole(
  portalBaseUrl: string,
  payload: {
    name: string;
    guard_name?: string;
    discord_role?: string | null;
    permissions?: string[];
  },
  token?: string
): Promise<RoleMutationResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<RoleMutationResponse>(
    `${base}/admin/roles`,
    'POST',
    payload,
    token
  );
}

export async function updateAdminRole(
  portalBaseUrl: string,
  roleId: number,
  payload: {
    name?: string;
    guard_name?: string;
    discord_role?: string | null;
    permissions?: string[];
  },
  token?: string
): Promise<RoleMutationResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<RoleMutationResponse>(
    `${base}/admin/roles/${roleId}`,
    'PUT',
    payload,
    token
  );
}

export async function deleteAdminRole(
  portalBaseUrl: string,
  roleId: number,
  token?: string
): Promise<RoleDeleteResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<RoleDeleteResponse>(
    `${base}/admin/roles/${roleId}`,
    'DELETE',
    undefined,
    token
  );
}

export async function createAdminPermission(
  portalBaseUrl: string,
  payload: {
    name: string;
    guard_name?: string;
  },
  token?: string
): Promise<PermissionCreateResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<PermissionCreateResponse>(
    `${base}/admin/roles/permissions`,
    'POST',
    payload,
    token
  );
}

export async function fetchRoleAdminUsers(
  portalBaseUrl: string,
  token?: string
): Promise<RoleAdminUsersResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<RoleAdminUsersResponse>(
    `${base}/admin/roles/users`,
    'GET',
    undefined,
    token
  );
}

export async function fetchAdminUserPermissions(
  portalBaseUrl: string,
  userId: number,
  token?: string
): Promise<UserPermissionsPreviewResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<UserPermissionsPreviewResponse>(
    `${base}/admin/roles/users/${userId}/permissions`,
    'GET',
    undefined,
    token
  );
}

export async function syncAdminUserRoles(
  portalBaseUrl: string,
  userId: number,
  roles: string[],
  token?: string
): Promise<SyncUserRolesResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<SyncUserRolesResponse>(
    `${base}/admin/roles/users/${userId}`,
    'PUT',
    { roles },
    token
  );
}

export async function syncAdminRoleMembers(
  portalBaseUrl: string,
  roleId: number,
  userIds: number[],
  token?: string
): Promise<SyncRoleMembersResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<SyncRoleMembersResponse>(
    `${base}/admin/roles/${roleId}/members`,
    'PUT',
    { user_ids: userIds },
    token
  );
}
