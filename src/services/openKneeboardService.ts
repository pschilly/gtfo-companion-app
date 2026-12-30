import { STATIC_CONFIG } from '../config/constants';
import { CampaignMapPayload, FlightPlanDetail } from '../types';
import { KneeboardDataPayload } from '../types/kneeboard';
import { getPortalOrigin } from '../utils/deepLinks';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { PdfExportTheme } from './pdfKneeboardService';
import { sendPortalApiRequest } from './tauriBridge';

export interface MemberOpenKneeboardConfig {
  success: boolean;
  has_token: boolean;
  token: string;
  active_flight_plan_id: number | null;
  active_flight_plan_label: string | null;
  theme: PdfExportTheme;
  include_charts: boolean;
  updated_at: string | null;
}

export interface PublicOpenKneeboardFeed {
  success: boolean;
  revision: string;
  theme: PdfExportTheme;
  include_charts: boolean;
  member: {
    name: string;
    callsign: string;
  };
  flight_plan: FlightPlanDetail | null;
  map_data: CampaignMapPayload | null;
}

export interface PublicOpenKneeboardDataResponse {
  success: boolean;
  theme: PdfExportTheme;
  include_charts: boolean;
  kneeboard: KneeboardDataPayload;
}

/**
 * Build the private OpenKneeboard Web Dashboard URL for a member token using the
 * same configured share/portal origin as deepLinks.ts (never hardcoded).
 */
export function buildPublicKneeboardUrl(token: string, portalApiUrl?: string): string {
  const shareBase = STATIC_CONFIG.shareBaseUrl.trim();
  const origin = shareBase
    ? getPortalOrigin(shareBase)
    : typeof window !== 'undefined' &&
        /^https?:\/\//i.test(window.location?.origin || '') &&
        !(window.location?.origin || '').includes('tauri.localhost')
      ? window.location.origin
      : getPortalOrigin(portalApiUrl);
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/kneeboard/k/${encodeURIComponent(token.trim())}`;
}

export function getPublicKneeboardFeedUrl(baseUrl: string, token: string): string {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl || STATIC_CONFIG.portalBaseUrl);
  return `${cleanBase}/kneeboard/feed/${encodeURIComponent(token.trim())}`;
}

export function getPublicKneeboardPdfUrl(baseUrl: string, token: string): string {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl || STATIC_CONFIG.portalBaseUrl);
  return `${cleanBase}/kneeboard/feed/${encodeURIComponent(token.trim())}/pdf`;
}

export function getPublicKneeboardDataUrl(baseUrl: string, token: string): string {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl || STATIC_CONFIG.portalBaseUrl);
  return `${cleanBase}/kneeboard/feed/${encodeURIComponent(token.trim())}/data`;
}

export async function fetchPublicKneeboardData(
  baseUrl: string,
  kneeboardToken: string
): Promise<PublicOpenKneeboardDataResponse> {
  const url = getPublicKneeboardDataUrl(baseUrl, kneeboardToken);
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const json = await res.json();
      msg = json?.error || json?.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as PublicOpenKneeboardDataResponse;
}

export async function fetchMyKneeboardConfig(
  baseUrl: string,
  authToken?: string
): Promise<MemberOpenKneeboardConfig> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return sendPortalApiRequest<MemberOpenKneeboardConfig>(
    `${cleanBase}/kneeboard`,
    'GET',
    undefined,
    authToken
  );
}

export async function regenerateMyKneeboardToken(
  baseUrl: string,
  authToken?: string
): Promise<MemberOpenKneeboardConfig> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return sendPortalApiRequest<MemberOpenKneeboardConfig>(
    `${cleanBase}/kneeboard/regenerate`,
    'POST',
    {},
    authToken
  );
}

export async function setActiveKneeboardFlightPlan(
  baseUrl: string,
  payload: {
    flight_plan_id?: number | string | null;
    theme?: PdfExportTheme;
    include_charts?: boolean;
  },
  authToken?: string
): Promise<MemberOpenKneeboardConfig> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return sendPortalApiRequest<MemberOpenKneeboardConfig>(
    `${cleanBase}/kneeboard/active`,
    'POST',
    payload,
    authToken
  );
}

export async function fetchPublicKneeboardFeed(
  baseUrl: string,
  kneeboardToken: string
): Promise<PublicOpenKneeboardFeed> {
  const url = getPublicKneeboardFeedUrl(baseUrl, kneeboardToken);
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const json = await res.json();
      msg = json?.error || json?.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as PublicOpenKneeboardFeed;
}

export async function fetchPublicKneeboardPdfBytes(
  baseUrl: string,
  kneeboardToken: string
): Promise<Uint8Array> {
  const url = getPublicKneeboardPdfUrl(baseUrl, kneeboardToken);
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/pdf' },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch kneeboard PDF (HTTP ${res.status}).`);
  }
  return new Uint8Array(await res.arrayBuffer());
}
