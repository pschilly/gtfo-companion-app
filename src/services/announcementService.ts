import {
  AnnouncementItem,
  AnnouncementNeighbors,
  AnnouncementPermissions,
  AnnouncementsListResponse,
  AnnouncementSavePayload,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface FetchAnnouncementsParams {
  discordId?: string;
  page?: number;
  perPage?: number;
  search?: string;
  status?: 'all' | 'published' | 'scheduled' | 'draft';
}

export interface AnnouncementMutationResponse {
  success: boolean;
  error?: string;
  posted_to_discord?: boolean;
  synced?: boolean;
  announcement: AnnouncementItem;
  permissions?: AnnouncementPermissions;
}

export async function fetchAnnouncements(
  baseUrl: string,
  params: FetchAnnouncementsParams = {},
  token?: string
): Promise<AnnouncementsListResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = new URLSearchParams();
  if (params.discordId) qs.set('discord_id', params.discordId);
  if (params.page && params.page > 0) qs.set('page', String(params.page));
  if (params.perPage && params.perPage > 0) qs.set('per_page', String(params.perPage));
  if (params.search && params.search.trim()) qs.set('search', params.search.trim());
  if (params.status) qs.set('status', params.status);

  const queryStr = qs.toString();
  const endpoint = `${cleanBase}/announcements${queryStr ? `?${queryStr}` : ''}`;

  return await sendPortalApiRequest<AnnouncementsListResponse>(
    endpoint,
    'GET',
    undefined,
    token
  );
}

export async function fetchAnnouncementDetail(
  baseUrl: string,
  announcementId: number,
  discordId?: string,
  token?: string
): Promise<{
  success: boolean;
  announcement: AnnouncementItem;
  neighbors?: AnnouncementNeighbors;
  permissions?: AnnouncementPermissions;
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = discordId ? `?discord_id=${encodeURIComponent(discordId)}` : '';
  const endpoint = `${cleanBase}/announcements/${announcementId}${qs}`;

  return await sendPortalApiRequest(endpoint, 'GET', undefined, token);
}

export async function createAnnouncement(
  baseUrl: string,
  payload: AnnouncementSavePayload,
  token?: string
): Promise<AnnouncementMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/announcements`;

  return await sendPortalApiRequest<AnnouncementMutationResponse>(
    endpoint,
    'POST',
    payload,
    token
  );
}

export async function updateAnnouncement(
  baseUrl: string,
  announcementId: number,
  payload: Partial<AnnouncementSavePayload>,
  token?: string
): Promise<AnnouncementMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/announcements/${announcementId}`;

  return await sendPortalApiRequest<AnnouncementMutationResponse>(
    endpoint,
    'PATCH',
    payload,
    token
  );
}

export async function publishAnnouncement(
  baseUrl: string,
  announcementId: number,
  discordId?: string,
  token?: string
): Promise<AnnouncementMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/announcements/${announcementId}/publish`;

  return await sendPortalApiRequest<AnnouncementMutationResponse>(
    endpoint,
    'POST',
    discordId ? { discord_id: discordId } : {},
    token
  );
}

export async function unpublishAnnouncement(
  baseUrl: string,
  announcementId: number,
  discordId?: string,
  token?: string
): Promise<AnnouncementMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/announcements/${announcementId}/unpublish`;

  return await sendPortalApiRequest<AnnouncementMutationResponse>(
    endpoint,
    'POST',
    discordId ? { discord_id: discordId } : {},
    token
  );
}

export async function syncAnnouncementDiscord(
  baseUrl: string,
  announcementId: number,
  discordId?: string,
  token?: string
): Promise<AnnouncementMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/announcements/${announcementId}/sync-discord`;

  return await sendPortalApiRequest<AnnouncementMutationResponse>(
    endpoint,
    'POST',
    discordId ? { discord_id: discordId } : {},
    token
  );
}

export async function deleteAnnouncement(
  baseUrl: string,
  announcementId: number,
  discordId?: string,
  token?: string
): Promise<{ success: boolean }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = discordId ? `?discord_id=${encodeURIComponent(discordId)}` : '';
  const endpoint = `${cleanBase}/announcements/${announcementId}${qs}`;

  return await sendPortalApiRequest<{ success: boolean }>(
    endpoint,
    'DELETE',
    undefined,
    token
  );
}
