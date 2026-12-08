import {
  TacviewReplayDetailResponse,
  TacviewReplayListResponse,
  TacviewReplayPilotsResponse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import {
  isTauriRuntime,
  notifyPortalUnauthorized,
  resolveBrowserAuthToken,
  sendPortalApiRequest,
} from './tauriBridge';

async function fetchPortalGetEndpoint<T>(endpoint: string, token?: string): Promise<T> {
  if (isTauriRuntime()) {
    return await sendPortalApiRequest<T>(endpoint, 'GET', undefined, token);
  }

  try {
    return await sendPortalApiRequest<T>(endpoint, 'GET', undefined, token);
  } catch (err) {
    console.warn('sendPortalApiRequest failed, trying direct fetch:', err);
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  const effectiveToken = resolveBrowserAuthToken(token);
  if (effectiveToken) {
    headers.Authorization = `Bearer ${effectiveToken}`;
  }

  const resp = await fetch(endpoint, { headers, cache: 'no-cache' });
  if (!resp.ok) {
    if (resp.status === 401) {
      notifyPortalUnauthorized('Portal replay request returned HTTP 401.');
    }
    throw new Error(`HTTP ${resp.status}`);
  }

  return (await resp.json()) as T;
}

export interface FetchReplaysOptions {
  scope?: 'all' | 'mine';
  discordId?: string;
  pilot?: string;
  serverName?: string;
  dateFrom?: string;
  dateTo?: string;
  offset?: number;
  limit?: number;
}

export async function fetchReplays(
  portalBaseUrl: string,
  options: FetchReplaysOptions = {},
  token?: string
): Promise<TacviewReplayListResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (options.scope) params.set('scope', options.scope);
  if (options.discordId) params.set('discord_id', options.discordId);
  if (options.pilot?.trim()) params.set('pilot', options.pilot.trim());
  if (options.serverName?.trim()) params.set('server_name', options.serverName.trim());
  if (options.dateFrom?.trim()) params.set('date_from', options.dateFrom.trim());
  if (options.dateTo?.trim()) params.set('date_to', options.dateTo.trim());
  if (typeof options.offset === 'number') params.set('offset', String(Math.max(0, options.offset)));
  if (typeof options.limit === 'number') params.set('limit', String(options.limit));

  const query = params.toString() ? `?${params.toString()}` : '';
  return await fetchPortalGetEndpoint<TacviewReplayListResponse>(
    `${cleanBase}/replays${query}`,
    token
  );
}

export async function fetchReplayPilots(
  portalBaseUrl: string,
  query?: string,
  limit = 25,
  token?: string
): Promise<TacviewReplayPilotsResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (query?.trim()) params.set('query', query.trim());
  params.set('limit', String(limit));

  return await fetchPortalGetEndpoint<TacviewReplayPilotsResponse>(
    `${cleanBase}/replays/pilots?${params.toString()}`,
    token
  );
}

export async function fetchReplayDetail(
  portalBaseUrl: string,
  recordingId: string,
  token?: string
): Promise<TacviewReplayDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  return await fetchPortalGetEndpoint<TacviewReplayDetailResponse>(
    `${cleanBase}/replays/${encodeURIComponent(recordingId)}`,
    token
  );
}

export function buildReplayDownloadUrl(
  portalBaseUrl: string,
  recordingId: string,
  options: { flight?: string | null; filename?: string | null } = {}
): string {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (options.flight?.trim()) params.set('flight', options.flight.trim());
  if (options.filename?.trim()) params.set('filename', options.filename.trim());
  const query = params.toString() ? `?${params.toString()}` : '';
  return `${cleanBase}/replays/${encodeURIComponent(recordingId)}/download${query}`;
}

export async function downloadReplayInBrowser(
  downloadUrl: string,
  fallbackFileName: string,
  token?: string
): Promise<void> {
  const headers: Record<string, string> = {};
  const effectiveToken = resolveBrowserAuthToken(token);
  if (effectiveToken) {
    headers.Authorization = `Bearer ${effectiveToken}`;
  }

  const resp = await fetch(downloadUrl, { headers });
  if (!resp.ok) {
    if (resp.status === 401) {
      notifyPortalUnauthorized('Portal replay download returned HTTP 401.');
    }
    throw new Error(`HTTP ${resp.status}`);
  }

  const blob = await resp.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fallbackFileName || 'Tacview-replay.zip.acmi';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
