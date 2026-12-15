import { invoke } from '@tauri-apps/api/core';
import {
  GradingAveragePeriod,
  GradingBoardGroupBy,
  GradingBoardResponse,
  GradingBoardType,
  GradingPassDetailResponse,
  InvalidatedPassRecord,
  PlayerSortiesResponse,
  StatisticsOverviewResponse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { isTauriRuntime, notifyPortalUnauthorized, resolveBrowserAuthToken, sendPortalApiRequest } from './tauriBridge';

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
      notifyPortalUnauthorized('Portal statistics request returned HTTP 401.');
    }
    throw new Error(`HTTP ${resp.status}`);
  }
  return (await resp.json()) as T;
}

export async function fetchStatisticsOverview(
  portalBaseUrl: string,
  options: { discordId?: string; servers?: string[] } = {},
  token?: string
): Promise<StatisticsOverviewResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (options.discordId) params.set('discord_id', options.discordId);
  if (options.servers && options.servers.length > 0) {
    params.set('servers', options.servers.join(','));
  }
  const query = params.toString() ? `?${params.toString()}` : '';
  return await fetchPortalGetEndpoint<StatisticsOverviewResponse>(
    `${cleanBase}/statistics/overview${query}`,
    token
  );
}

export interface FetchPlayerSortiesOptions {
  discordId?: string;
  memberId?: number;
  serverName?: string;
  airframe?: string;
  airframes?: string[];
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}

export async function fetchPlayerSorties(
  portalBaseUrl: string,
  options: FetchPlayerSortiesOptions = {},
  token?: string
): Promise<PlayerSortiesResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (options.discordId) params.set('discord_id', options.discordId);
  if (typeof options.memberId === 'number' && Number.isFinite(options.memberId)) {
    params.set('member_id', String(options.memberId));
  }
  if (options.serverName) params.set('server_name', options.serverName);
  if (options.airframes && options.airframes.length > 0) {
    params.set('airframes', options.airframes.join(','));
  } else if (options.airframe) {
    params.set('airframe', options.airframe);
  }
  if (options.dateFrom) params.set('date_from', options.dateFrom);
  if (options.dateTo) params.set('date_to', options.dateTo);
  if (typeof options.limit === 'number') params.set('limit', String(options.limit));
  if (typeof options.offset === 'number') params.set('offset', String(options.offset));

  const query = params.toString() ? `?${params.toString()}` : '';
  return await fetchPortalGetEndpoint<PlayerSortiesResponse>(
    `${cleanBase}/statistics/sorties${query}`,
    token
  );
}

export interface FetchGradingBoardOptions {
  discordId?: string;
  memberId?: number;
  mine?: boolean;
  groupBy?: GradingBoardGroupBy;
  avgPeriod?: GradingAveragePeriod;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  search?: string;
  facility?: string;
  aircraft?: string;
  flightRules?: string;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
}

export async function fetchGradingBoard(
  portalBaseUrl: string,
  board: GradingBoardType,
  options: FetchGradingBoardOptions = {},
  token?: string
): Promise<GradingBoardResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (options.discordId) params.set('discord_id', options.discordId);
  if (typeof options.memberId === 'number' && Number.isFinite(options.memberId)) {
    params.set('member_id', String(options.memberId));
  }
  if (options.mine) params.set('mine', '1');
  if (options.groupBy) params.set('group_by', options.groupBy);
  if (options.avgPeriod) params.set('avg_period', options.avgPeriod);
  if (options.dateFrom) params.set('date_from', options.dateFrom);
  if (options.dateTo) params.set('date_to', options.dateTo);
  if (typeof options.limit === 'number' && Number.isFinite(options.limit)) {
    params.set('limit', String(options.limit));
  }
  if (options.search) params.set('search', options.search);
  if (options.facility) params.set('facility', options.facility);
  if (options.aircraft) params.set('aircraft', options.aircraft);
  if (options.flightRules) params.set('flight_rules', options.flightRules);
  if (options.sortBy) params.set('sort_by', options.sortBy);
  if (options.sortDirection) params.set('sort_direction', options.sortDirection);

  const query = params.toString() ? `?${params.toString()}` : '';
  const path = board === 'lso' ? 'lso-board' : 'rso-board';
  return await fetchPortalGetEndpoint<GradingBoardResponse>(
    `${cleanBase}/statistics/${path}${query}`,
    token
  );
}

export async function fetchPassDetail(
  portalBaseUrl: string,
  board: GradingBoardType,
  passId: number,
  discordId?: string,
  token?: string
): Promise<GradingPassDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (discordId) params.set('discord_id', discordId);
  const query = params.toString() ? `?${params.toString()}` : '';
  const resource = board === 'lso' ? 'lso-passes' : 'rso-passes';

  return await fetchPortalGetEndpoint<GradingPassDetailResponse>(
    `${cleanBase}/statistics/${resource}/${passId}${query}`,
    token
  );
}

export async function fetchInvalidatedPasses(
  portalBaseUrl: string,
  board: GradingBoardType,
  discordId?: string,
  token?: string
): Promise<{ success: boolean; board: GradingBoardType; passes: InvalidatedPassRecord[] }> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (discordId) params.set('discord_id', discordId);
  const query = params.toString() ? `?${params.toString()}` : '';
  const resource = board === 'lso' ? 'lso-passes' : 'rso-passes';

  return await fetchPortalGetEndpoint<{
    success: boolean;
    board: GradingBoardType;
    passes: InvalidatedPassRecord[];
  }>(`${cleanBase}/statistics/${resource}/invalidated${query}`, token);
}

export async function invalidatePass(
  portalBaseUrl: string,
  board: GradingBoardType,
  passId: number,
  discordId: string,
  reason?: string,
  token?: string
): Promise<GradingPassDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const resource = board === 'lso' ? 'lso-passes' : 'rso-passes';
  return await sendPortalApiRequest<GradingPassDetailResponse>(
    `${cleanBase}/statistics/${resource}/${passId}/invalidate`,
    'POST',
    { discord_id: discordId, reason: reason || null },
    token
  );
}

export async function revalidatePass(
  portalBaseUrl: string,
  board: GradingBoardType,
  passId: number,
  discordId: string,
  token?: string
): Promise<GradingPassDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const resource = board === 'lso' ? 'lso-passes' : 'rso-passes';
  return await sendPortalApiRequest<GradingPassDetailResponse>(
    `${cleanBase}/statistics/${resource}/${passId}/revalidate`,
    'POST',
    { discord_id: discordId },
    token
  );
}

export async function invalidatePassCircuit(
  portalBaseUrl: string,
  board: GradingBoardType,
  passId: number,
  circuitNum: number,
  discordId: string,
  reason?: string,
  token?: string
): Promise<GradingPassDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const resource = board === 'lso' ? 'lso-passes' : 'rso-passes';
  return await sendPortalApiRequest<GradingPassDetailResponse>(
    `${cleanBase}/statistics/${resource}/${passId}/circuits/${circuitNum}/invalidate`,
    'POST',
    { discord_id: discordId, reason: reason || null },
    token
  );
}

export async function revalidatePassCircuit(
  portalBaseUrl: string,
  board: GradingBoardType,
  passId: number,
  circuitNum: number,
  discordId: string,
  token?: string
): Promise<GradingPassDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const resource = board === 'lso' ? 'lso-passes' : 'rso-passes';
  return await sendPortalApiRequest<GradingPassDetailResponse>(
    `${cleanBase}/statistics/${resource}/${passId}/circuits/${circuitNum}/revalidate`,
    'POST',
    { discord_id: discordId },
    token
  );
}
