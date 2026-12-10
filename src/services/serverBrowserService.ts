import { DcsServerBrowserResponse, DcsServerDetailResponse } from '../types';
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
      notifyPortalUnauthorized('Portal server browser request returned HTTP 401.');
    }
    throw new Error(`HTTP ${resp.status}`);
  }

  return (await resp.json()) as T;
}

export async function fetchTaskForceServers(
  portalBaseUrl: string,
  options: { refresh?: boolean } = {},
  token?: string
): Promise<DcsServerBrowserResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const query = options.refresh ? '?refresh=1' : '';
  return await fetchPortalGetEndpoint<DcsServerBrowserResponse>(
    `${cleanBase}/servers${query}`,
    token
  );
}

export async function fetchTaskForceServerDetails(
  portalBaseUrl: string,
  serverName: string,
  options: { refresh?: boolean } = {},
  token?: string
): Promise<DcsServerDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams({ server_name: serverName });
  if (options.refresh) {
    params.set('refresh', '1');
  }

  return await fetchPortalGetEndpoint<DcsServerDetailResponse>(
    `${cleanBase}/servers/details?${params.toString()}`,
    token
  );
}
