import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export type CompanionAssetCategory =
  | 'livery'
  | 'mod'
  | 'kneeboard'
  | 'sound'
  | 'preset'
  | 'tool';

export type CompanionAssetTier = 'community' | 'core';
export type CompanionAssetRequirement = 'required_all' | 'required_core' | 'optional';
export type CompanionAssetSourceType = 'github' | 'zip' | 'external';
export type CompanionAnnouncementType = 'info' | 'warning' | 'critical';

export interface AdminCompanionAsset {
  id: number;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  category: CompanionAssetCategory;
  is_external: boolean;
  external_url?: string | null;
  detection_path?: string | null;
  aircraft?: string | null;
  squadron?: string | null;
  version: string;
  required_tier: CompanionAssetTier;
  requirement_level: CompanionAssetRequirement;
  target_folder?: string | null;
  install_folder_name?: string | null;
  source_type?: CompanionAssetSourceType | null;
  github_repo?: string | null;
  github_branch?: string | null;
  github_path_prefixes: string[];
  zip_file_path?: string | null;
  download_url?: string | null;
  sha256: string;
  file_size_bytes: number;
  formatted_file_size: string;
  file_count: number;
  thumbnail_url?: string | null;
  thumbnail_cdn_url?: string | null;
  gallery_urls: string[];
  author: string;
  tags: string[];
  changelog: string[];
  featured: boolean;
  is_published: boolean;
  sort_order: number;
  released_at?: string | null;
  updated_at?: string | null;
}

export interface AdminCompanionSettings {
  manifest_version: string;
  announcement_id: string;
  announcement_title?: string | null;
  announcement_message?: string | null;
  announcement_type: CompanionAnnouncementType;
  announcement_enabled: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface AdminCompanionAssetOptions {
  categories: SelectOption[];
  tiers: SelectOption[];
  requirement_levels: SelectOption[];
  source_types: SelectOption[];
  announcement_types: SelectOption[];
  airframes: SelectOption[];
  squadrons: SelectOption[];
}

export interface AdminCompanionAssetsResponse {
  success: boolean;
  items: AdminCompanionAsset[];
  settings: AdminCompanionSettings;
  options: AdminCompanionAssetOptions;
}

export interface CompanionAssetPayload {
  name: string;
  slug: string;
  short_description: string;
  description: string;
  category: CompanionAssetCategory;
  is_external: boolean;
  external_url?: string | null;
  detection_path?: string | null;
  aircraft?: string | null;
  squadron?: string | null;
  version: string;
  required_tier: CompanionAssetTier;
  requirement_level: CompanionAssetRequirement;
  target_folder?: string | null;
  install_folder_name?: string | null;
  source_type?: CompanionAssetSourceType | null;
  github_repo?: string | null;
  github_branch?: string | null;
  github_path_prefixes?: string[];
  download_url?: string | null;
  sha256?: string;
  file_size_bytes?: number;
  file_count?: number;
  thumbnail_url?: string | null;
  author: string;
  tags?: string[];
  changelog?: string[];
  featured: boolean;
  is_published: boolean;
  sort_order: number;
}

function buildUrl(baseUrl: string, path: string): string {
  const clean = normalizeCompanionBaseUrl(baseUrl);
  return `${clean}/admin/companion-assets${path}`;
}

export async function fetchAdminCompanionAssets(
  baseUrl: string,
  portalToken?: string
): Promise<AdminCompanionAssetsResponse> {
  return await sendPortalApiRequest<AdminCompanionAssetsResponse>(
    buildUrl(baseUrl, ''),
    'GET',
    undefined,
    portalToken
  );
}

export async function createAdminCompanionAsset(
  baseUrl: string,
  payload: CompanionAssetPayload,
  portalToken?: string
): Promise<AdminCompanionAsset> {
  const res = await sendPortalApiRequest<{ success: boolean; item: AdminCompanionAsset }>(
    buildUrl(baseUrl, ''),
    'POST',
    payload,
    portalToken
  );
  return res.item;
}

export async function updateAdminCompanionAsset(
  baseUrl: string,
  id: number,
  payload: Partial<CompanionAssetPayload>,
  portalToken?: string
): Promise<AdminCompanionAsset> {
  const res = await sendPortalApiRequest<{ success: boolean; item: AdminCompanionAsset }>(
    buildUrl(baseUrl, `/${id}`),
    'PATCH',
    payload,
    portalToken
  );
  return res.item;
}

export async function deleteAdminCompanionAsset(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<void> {
  await sendPortalApiRequest<{ success: boolean; deleted_id: number }>(
    buildUrl(baseUrl, `/${id}`),
    'DELETE',
    undefined,
    portalToken
  );
}

export async function syncAdminCompanionAssetGitHub(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<AdminCompanionAsset> {
  const res = await sendPortalApiRequest<{ success: boolean; item: AdminCompanionAsset }>(
    buildUrl(baseUrl, `/${id}/sync-github`),
    'POST',
    undefined,
    portalToken
  );
  return res.item;
}

export async function syncAllAdminCompanionAssetsGitHub(
  baseUrl: string,
  portalToken?: string
): Promise<{ synced: number; failed: number; errors: Array<{ slug: string; error: string }> }> {
  return await sendPortalApiRequest<{
    synced: number;
    failed: number;
    errors: Array<{ slug: string; error: string }>;
  }>(buildUrl(baseUrl, '/sync-all-github'), 'POST', undefined, portalToken);
}

export async function fetchGitHubTreePreview(
  baseUrl: string,
  payload: { github_repo: string; github_branch: string; github_path_prefixes: string[] },
  portalToken?: string
): Promise<{ sha256: string; file_count: number; file_size_bytes: number; download_url: string }> {
  return await sendPortalApiRequest<{
    sha256: string;
    file_count: number;
    file_size_bytes: number;
    download_url: string;
  }>(buildUrl(baseUrl, '/fetch-github-preview'), 'POST', payload, portalToken);
}

export async function publishCompanionManifest(
  baseUrl: string,
  portalToken?: string
): Promise<{ success: boolean; disk: string; path: string; url: string; asset_count: number }> {
  return await sendPortalApiRequest<{
    success: boolean;
    disk: string;
    path: string;
    url: string;
    asset_count: number;
  }>(buildUrl(baseUrl, '/publish-manifest'), 'POST', undefined, portalToken);
}

export async function previewCompanionManifest(
  baseUrl: string,
  portalToken?: string
): Promise<Record<string, unknown>> {
  const res = await sendPortalApiRequest<{ success: boolean; manifest: Record<string, unknown> }>(
    buildUrl(baseUrl, '/preview-manifest'),
    'GET',
    undefined,
    portalToken
  );
  return res.manifest;
}

export async function updateAdminCompanionSettings(
  baseUrl: string,
  payload: AdminCompanionSettings,
  portalToken?: string
): Promise<AdminCompanionSettings> {
  const res = await sendPortalApiRequest<{ success: boolean; settings: AdminCompanionSettings }>(
    buildUrl(baseUrl, '/settings'),
    'PUT',
    payload,
    portalToken
  );
  return res.settings;
}
