import { invoke } from '@tauri-apps/api/core';
import { HeroImagesPermissions } from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { isTauriRuntime, sendPortalApiRequest } from './tauriBridge';

export interface HeroImageItem {
  id: number;
  title: string;
  credit: string;
  caption?: string | null;
  theatre?: string | null;
  image_url: string;
  created_at?: string;
}

export interface HeroImagesResponse {
  success: boolean;
  images: HeroImageItem[];
  randomized?: boolean;
  total_available?: number;
}

export interface FetchHeroImagesOptions {
  randomize?: boolean;
  limit?: number;
  excludeIds?: number[];
}

export interface HeroImagesFetchResult {
  images: HeroImageItem[];
  totalAvailable: number;
  randomized: boolean;
}

export type HeroImageStatus = 'pending' | 'approved' | 'rejected';
export type HeroImageAlterationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface HeroImageAlterationRequestItem {
  id: number;
  hero_image_id: number;
  title: string | null;
  callsign_credit: string | null;
  theatre: string | null;
  caption: string | null;
  image_url: string | null;
  has_image_change: boolean;
  request_note: string | null;
  status: HeroImageAlterationStatus | string;
  requested_by_name: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ManagedHeroImageItem {
  id: number;
  title: string;
  callsign_credit: string | null;
  credit: string;
  caption: string | null;
  theatre: string | null;
  image_url: string;
  status: HeroImageStatus | string;
  is_active: boolean;
  sort_order: number;
  rejection_reason: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  submitted_by_name: string | null;
  submitted_by_id: number | null;
  created_at: string | null;
  updated_at: string | null;
  pending_alteration_request?: HeroImageAlterationRequestItem | null;
  latest_alteration_request?: HeroImageAlterationRequestItem | null;
}

export interface HeroImagesCounts {
  all: number;
  pending: number;
  approved: number;
  active: number;
  benched: number;
  rejected: number;
  alteration_requests?: number;
}

export interface ManagedHeroImagesResponse {
  success: boolean;
  images: ManagedHeroImageItem[];
  counts: HeroImagesCounts;
  theatres: string[];
  permissions?: HeroImagesPermissions;
}

export interface MyHeroImagesResponse {
  success: boolean;
  images: ManagedHeroImageItem[];
  permissions?: HeroImagesPermissions;
}

export interface HeroGalleryResponse {
  success: boolean;
  images: ManagedHeroImageItem[];
  my_submissions: ManagedHeroImageItem[];
  theatres: string[];
  permissions?: HeroImagesPermissions;
}

export interface HeroImageSubmitPayload {
  title: string;
  callsign_credit?: string | null;
  theatre?: string | null;
  caption?: string | null;
  image_data_url: string;
  filename?: string | null;
  auto_approve?: boolean;
  is_active?: boolean;
  sort_order?: number;
}

export interface HeroImageUpdatePayload {
  title?: string;
  callsign_credit?: string | null;
  theatre?: string | null;
  caption?: string | null;
  is_active?: boolean;
  sort_order?: number;
  status?: HeroImageStatus;
  rejection_reason?: string | null;
  image_data_url?: string;
  filename?: string | null;
}

export interface HeroImageAlterationPayload {
  title: string;
  callsign_credit?: string | null;
  theatre?: string | null;
  caption?: string | null;
  image_data_url?: string | null;
  filename?: string | null;
  request_note?: string | null;
  clear_proposed_image?: boolean;
}

export interface HeroImageMutationResponse {
  success: boolean;
  message?: string;
  image: ManagedHeroImageItem;
  alteration_request?: HeroImageAlterationRequestItem;
  permissions?: HeroImagesPermissions;
}

export async function fetchHeroImagesWithMeta(
  baseUrl: string,
  token?: string,
  options: FetchHeroImagesOptions = {}
): Promise<HeroImagesFetchResult> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const shouldRandomize = options.randomize !== false;
  const params = new URLSearchParams();
  params.set('randomize', shouldRandomize ? '1' : '0');

  if (typeof options.limit === 'number' && Number.isInteger(options.limit) && options.limit > 0) {
    params.set('limit', String(options.limit));
  }

  if (Array.isArray(options.excludeIds) && options.excludeIds.length > 0) {
    const uniqueExcludeIds = Array.from(
      new Set(options.excludeIds.filter((id) => Number.isInteger(id) && id > 0))
    ).slice(0, 200);
    if (uniqueExcludeIds.length > 0) {
      params.set('exclude_ids', uniqueExcludeIds.join(','));
    }
  }

  const endpoint = `${cleanBase}/hero-images?${params.toString()}`;

  const toResult = (res: HeroImagesResponse | null | undefined): HeroImagesFetchResult => {
    const images = res && Array.isArray(res.images) ? res.images : [];
    const totalAvailable =
      res && typeof res.total_available === 'number' ? res.total_available : images.length;
    const randomized = res && typeof res.randomized === 'boolean' ? res.randomized : shouldRandomize;
    return { images, totalAvailable, randomized };
  };

  if (isTauriRuntime()) {
    try {
      const res = await invoke<HeroImagesResponse>('fetch_portal_api', {
        endpointUrl: endpoint,
        accessToken: token || null,
      });
      if (res && Array.isArray(res.images)) {
        return toResult(res);
      }
    } catch (err) {
      console.warn('Native fetch hero images failed, trying fallback:', err);
    }
  }

  try {
    const res = await sendPortalApiRequest<HeroImagesResponse>(
      endpoint,
      'GET',
      undefined,
      token
    );
    return toResult(res);
  } catch (err) {
    console.warn('Fallback fetch hero images failed:', err);
    return { images: [], totalAvailable: 0, randomized: shouldRandomize };
  }
}

export async function fetchHeroImages(
  baseUrl: string,
  token?: string,
  options?: FetchHeroImagesOptions
): Promise<HeroImageItem[]> {
  const res = await fetchHeroImagesWithMeta(baseUrl, token, options);
  return res.images;
}

export async function submitHeroImage(
  baseUrl: string,
  payload: HeroImageSubmitPayload,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images`,
    'POST',
    payload,
    token
  );
}

export async function fetchMyHeroImages(
  baseUrl: string,
  token?: string
): Promise<MyHeroImagesResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MyHeroImagesResponse>(
    `${cleanBase}/hero-images/mine`,
    'GET',
    undefined,
    token
  );
}

export async function fetchHeroGallery(
  baseUrl: string,
  token?: string
): Promise<HeroGalleryResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroGalleryResponse>(
    `${cleanBase}/hero-images/gallery`,
    'GET',
    undefined,
    token
  );
}

export async function fetchManagedHeroImages(
  baseUrl: string,
  options: { status?: string; search?: string } = {},
  token?: string
): Promise<ManagedHeroImagesResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const params = new URLSearchParams();
  if (options.status && options.status !== 'all') {
    params.set('status', options.status);
  }
  if (options.search && options.search.trim()) {
    params.set('search', options.search.trim());
  }
  const qs = params.toString();
  const endpoint = `${cleanBase}/hero-images/manage${qs ? `?${qs}` : ''}`;

  return await sendPortalApiRequest<ManagedHeroImagesResponse>(
    endpoint,
    'GET',
    undefined,
    token
  );
}

export async function updateHeroImage(
  baseUrl: string,
  id: number,
  payload: HeroImageUpdatePayload,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images/${id}`,
    'PATCH',
    payload,
    token
  );
}

export async function approveHeroImage(
  baseUrl: string,
  id: number,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images/${id}/approve`,
    'POST',
    undefined,
    token
  );
}

export async function rejectHeroImage(
  baseUrl: string,
  id: number,
  rejectionReason: string,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images/${id}/reject`,
    'POST',
    { rejection_reason: rejectionReason },
    token
  );
}

export async function deleteHeroImage(
  baseUrl: string,
  id: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean; deleted_id: number }>(
    `${cleanBase}/hero-images/${id}`,
    'DELETE',
    undefined,
    token
  );
}

export async function reorderHeroImages(
  baseUrl: string,
  orderedIds: number[],
  token?: string
): Promise<{ success: boolean; ordered_ids: number[] }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean; ordered_ids: number[] }>(
    `${cleanBase}/hero-images/reorder`,
    'POST',
    { ordered_ids: orderedIds },
    token
  );
}

export async function requestHeroImageAlteration(
  baseUrl: string,
  id: number,
  payload: HeroImageAlterationPayload,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images/${id}/alteration-request`,
    'POST',
    payload,
    token
  );
}

export async function cancelHeroImageAlteration(
  baseUrl: string,
  id: number,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images/${id}/alteration-request`,
    'DELETE',
    undefined,
    token
  );
}

export async function approveHeroImageAlteration(
  baseUrl: string,
  id: number,
  reviewNote?: string,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images/${id}/alteration-request/approve`,
    'POST',
    reviewNote && reviewNote.trim() ? { review_note: reviewNote.trim() } : {},
    token
  );
}

export async function rejectHeroImageAlteration(
  baseUrl: string,
  id: number,
  reviewNote: string,
  token?: string
): Promise<HeroImageMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<HeroImageMutationResponse>(
    `${cleanBase}/hero-images/${id}/alteration-request/reject`,
    'POST',
    { review_note: reviewNote },
    token
  );
}
