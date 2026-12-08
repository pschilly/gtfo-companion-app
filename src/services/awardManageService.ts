import { AwardsManagePermissions } from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface ManagedAwardRequirement {
  requirement: string;
}

export interface ManagedAwardItem {
  id: number;
  sort_order: number;
  name: string;
  category: string;
  xp_value: number;
  description: string | null;
  citation_template: string | null;
  requirements: ManagedAwardRequirement[];
  numeral_alignment: 'left' | 'center' | 'right' | string;
  numeral_type: 'gold' | 'silver' | string;
  ribbon_url: string | null;
  medal_url: string | null;
  issuances_count: number;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ManagedAwardsResponse {
  success: boolean;
  awards: ManagedAwardItem[];
  categories: string[];
  permissions?: AwardsManagePermissions;
}

export interface AwardMutationPayload {
  name?: string;
  category?: string;
  xp_value?: number;
  description?: string | null;
  citation_template?: string | null;
  requirements?: ManagedAwardRequirement[];
  numeral_alignment?: 'left' | 'center' | 'right';
  numeral_type?: 'gold' | 'silver';
  published_at?: string | null;
  ribbon_data_url?: string | null;
  medal_data_url?: string | null;
  remove_ribbon?: boolean;
  remove_medal?: boolean;
}

export interface AwardMutationResponse {
  success: boolean;
  message?: string;
  award: ManagedAwardItem;
  permissions?: AwardsManagePermissions;
}

export async function fetchManagedAwards(
  baseUrl: string,
  options: { category?: string; search?: string } = {},
  token?: string
): Promise<ManagedAwardsResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const params = new URLSearchParams();
  if (options.category && options.category !== 'all') {
    params.set('category', options.category);
  }
  if (options.search && options.search.trim()) {
    params.set('search', options.search.trim());
  }
  const qs = params.toString();
  return await sendPortalApiRequest<ManagedAwardsResponse>(
    `${cleanBase}/awards/manage${qs ? `?${qs}` : ''}`,
    'GET',
    undefined,
    token
  );
}

export async function createManagedAward(
  baseUrl: string,
  payload: AwardMutationPayload,
  token?: string
): Promise<AwardMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<AwardMutationResponse>(
    `${cleanBase}/awards`,
    'POST',
    payload,
    token
  );
}

export async function updateManagedAward(
  baseUrl: string,
  id: number,
  payload: AwardMutationPayload,
  token?: string
): Promise<AwardMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<AwardMutationResponse>(
    `${cleanBase}/awards/${id}`,
    'PATCH',
    payload,
    token
  );
}

export async function deleteManagedAward(
  baseUrl: string,
  id: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number; message?: string }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean; deleted_id: number; message?: string }>(
    `${cleanBase}/awards/${id}`,
    'DELETE',
    undefined,
    token
  );
}

export async function reorderManagedAwards(
  baseUrl: string,
  orderedIds: number[],
  token?: string
): Promise<{ success: boolean; ordered_ids: number[] }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean; ordered_ids: number[] }>(
    `${cleanBase}/awards/reorder`,
    'POST',
    { ordered_ids: orderedIds },
    token
  );
}
