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

export type AdminResourceSlug =
  | 'sam-systems'
  | 'warehouse-items'
  | 'theatres'
  | 'taskings'
  | 'airframes'
  | 'ranks'
  | 'dcs-servers';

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
