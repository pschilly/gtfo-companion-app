import { invoke } from '@tauri-apps/api/core';
import { STATIC_CONFIG } from '../config/constants';
import { isTrustedPortalAuthUrl } from '../utils/sanitizeHtml';
import {
  ActiveSortieResponse,
  FileAtcResponse,
  FiledFlightPlansResponse,
  FlightPlanDetail,
  FlightPlanSummary,
  MemberFlightPlansResponse,
} from '../types';
import { isTauriRuntime, isUnauthorizedError, notifyPortalUnauthorized, resolveBrowserAuthToken, sendPortalApiRequest } from './tauriBridge';

export interface RoutePresetInstallResult {
  filePath: string;
  directoryPath: string;
  action: string;
  theatre: string;
  presetNames: string[];
}

/**
 * Normalizes user-configured base URL to standard companion API base:
 * e.g. 'https://members.globaltaskforceoverlord.org' -> 'https://members.globaltaskforceoverlord.org/api/v1/companion'
 */
export function normalizeCompanionBaseUrl(rawUrl?: string): string {
  const url = (rawUrl || STATIC_CONFIG.portalBaseUrl)
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/manifest$/i, '');
  if (!url) {
    return 'https://members.globaltaskforceoverlord.org/api/v1/companion';
  }
  if (url.includes('/api/v1/companion')) {
    return url;
  }
  return `${url}/api/v1/companion`;
}

/**
 * A. GET /api/v1/companion/member/{discord_id}/flight-plans (?detailed=1)
 */
export async function fetchMemberFlightPlans(
  baseUrl: string,
  discordId: string,
  detailed = false,
  token?: string
): Promise<MemberFlightPlansResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/member/${encodeURIComponent(discordId)}/flight-plans${
    detailed ? '?detailed=1' : ''
  }`;

  if (isTauriRuntime()) {
    try {
      const res = await invoke<MemberFlightPlansResponse>('fetch_portal_api', {
        endpointUrl: endpoint,
        accessToken: token || null,
      });
      if (res && Array.isArray(res.plans)) {
        return res;
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
        throw err;
      }
      console.warn('Native fetch member flight-plans failed:', err);
    }
    return {
      total: 0,
      plans: [],
      missions_count: 0,
      authored_count: 0,
      private_count: 0,
    };
  }

  // Web fetch fallback
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const effectiveToken = resolveBrowserAuthToken(token);
    if (effectiveToken && isTrustedPortalAuthUrl(endpoint)) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const resp = await fetch(endpoint, { headers });
    if (resp.status === 401) {
      notifyPortalUnauthorized('Member flight plans returned HTTP 401.');
    } else if (resp.ok) {
      const data = (await resp.json()) as MemberFlightPlansResponse;
      if (data && Array.isArray(data.plans)) {
        return data;
      }
    }
  } catch (err) {
    console.warn('Fetch member flight-plans HTTP error:', err);
  }

  return {
    total: 0,
    plans: [],
    missions_count: 0,
    authored_count: 0,
    private_count: 0,
  };
}

/**
 * B. GET /api/v1/companion/sorties/active/flight-plans
 */
export async function fetchActiveSortieFlightPlans(
  baseUrl: string,
  token?: string
): Promise<ActiveSortieResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/sorties/active/flight-plans`;

  if (isTauriRuntime()) {
    try {
      const res = await invoke<ActiveSortieResponse>('fetch_portal_api', {
        endpointUrl: endpoint,
        accessToken: token || null,
      });
      if (res && Array.isArray(res.plans)) {
        return res;
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
        throw err;
      }
      console.warn('Native fetch active sortie flight-plans failed:', err);
    }
    return {
      active_sortie: null,
      total: 0,
      plans: [],
    };
  }

  // Web fetch fallback
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const effectiveToken = resolveBrowserAuthToken(token);
    if (effectiveToken && isTrustedPortalAuthUrl(endpoint)) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const resp = await fetch(endpoint, { headers });
    if (resp.status === 401) {
      notifyPortalUnauthorized('Active sortie flight plans returned HTTP 401.');
    } else if (resp.ok) {
      const data = (await resp.json()) as ActiveSortieResponse;
      if (data && Array.isArray(data.plans)) {
        return data;
      }
    }
  } catch (err) {
    console.warn('Fetch active sortie flight-plans HTTP error:', err);
  }

  return {
    active_sortie: null,
    total: 0,
    plans: [],
  };
}

export interface FetchFiledFlightPlansOptions {
  sortie_id?: number;
  mission_id?: number;
  discord_id?: string;
  detailed?: boolean;
  limit?: number;
}

/**
 * C. GET /api/v1/companion/flight-plans/filed
 * Pull all filed flight plans with optional filters.
 */
export async function fetchFiledFlightPlans(
  baseUrl: string,
  options: FetchFiledFlightPlansOptions = {},
  token?: string
): Promise<FiledFlightPlansResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const params = new URLSearchParams();
  if (options.sortie_id !== undefined) params.set('sortie_id', String(options.sortie_id));
  if (options.mission_id !== undefined) params.set('mission_id', String(options.mission_id));
  if (options.discord_id) params.set('discord_id', options.discord_id);
  if (options.detailed) params.set('detailed', '1');
  if (options.limit !== undefined) params.set('limit', String(options.limit));

  const query = params.toString() ? `?${params.toString()}` : '';
  const endpoint = `${cleanBase}/flight-plans/filed${query}`;

  try {
    const res = await sendPortalApiRequest<FiledFlightPlansResponse>(
      endpoint,
      'GET',
      undefined,
      token
    );
    if (res && Array.isArray(res.plans)) {
      return res;
    }
  } catch (err) {
    console.warn('Native/fetch filed flight-plans failed:', err);
  }

  return {
    total: 0,
    plans: [],
  };
}

/**
 * C2. GET /api/v1/companion/flight-plans/search?q=...
 * Server-side search across all visible flight plans by identifier, name, callsign, or ID.
 */
export async function searchFlightPlans(
  baseUrl: string,
  query: string,
  limit = 10,
  token?: string
): Promise<FlightPlanSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const params = new URLSearchParams({
    q: trimmed,
    limit: String(limit),
  });
  const endpoint = `${cleanBase}/flight-plans/search?${params.toString()}`;

  try {
    const res = await sendPortalApiRequest<FiledFlightPlansResponse>(
      endpoint,
      'GET',
      undefined,
      token
    );
    if (res && Array.isArray(res.plans)) {
      return res.plans;
    }
  } catch (err) {
    if (isUnauthorizedError(err)) {
      throw err;
    }
    console.warn('Flight plan search failed:', err);
  }

  return [];
}

/**
 * D. POST /api/v1/companion/flight-plans/{id}/file-atc
 * Files (or refiles) a flight plan with ATC and broadcasts to Discord ATC channel.
 */
export async function fileFlightPlanWithAtc(
  baseUrl: string,
  idOrIdentifier: string | number,
  discordId?: string,
  token?: string
): Promise<FileAtcResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}/file-atc`;
  const body = discordId ? { discord_id: discordId } : {};

  try {
    const res = await sendPortalApiRequest<FileAtcResponse>(
      endpoint,
      'POST',
      body,
      token
    );
    return res;
  } catch (err: any) {
    console.error('fileFlightPlanWithAtc API error:', err);
    throw new Error(err.message || 'Failed to file flight plan with ATC');
  }
}

/**
 * E. PATCH /api/v1/companion/flight-plans/{id}
 * Renames or appends a suffix to an existing flight plan.
 * Note: FP identifier is permanent and cannot be modified.
 */
export async function updateFlightPlanName(
  baseUrl: string,
  idOrIdentifier: string | number,
  payload: { name?: string; append?: string },
  token?: string
): Promise<{ success: boolean; plan: FlightPlanSummary | FlightPlanDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}`;

  try {
    const res = await sendPortalApiRequest<{
      success?: boolean;
      plan?: FlightPlanSummary | FlightPlanDetail;
    }>(endpoint, 'PATCH', payload, token);
    const plan = res.plan || (res as any);
    return {
      success: true,
      plan,
    };
  } catch (err: any) {
    console.error('updateFlightPlanName API error:', err);
    throw new Error(err.message || 'Failed to update flight plan name');
  }
}

/**
 * F. DELETE /api/v1/companion/flight-plans/{id}
 * Permanently deletes a flight plan (enforced by FlightPlanPolicy::delete).
 */
export async function deleteFlightPlan(
  baseUrl: string,
  idOrIdentifier: string | number,
  options: { discordId?: string | null; token?: string | null } = {}
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = options.discordId
    ? `?discord_id=${encodeURIComponent(options.discordId)}`
    : '';
  const endpoint = `${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}${qs}`;

  try {
    await sendPortalApiRequest(endpoint, 'DELETE', undefined, options.token || undefined);
  } catch (err: any) {
    console.error('deleteFlightPlan API error:', err);
    throw new Error(err?.message || 'Failed to delete flight plan');
  }
}

/**
 * C. GET /api/v1/companion/flight-plans/{id_or_identifier}
 */
export async function fetchFlightPlanDetail(
  baseUrl: string,
  idOrIdentifier: string | number,
  token?: string,
  discordId?: string | null
): Promise<FlightPlanDetail> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = discordId ? `?discord_id=${encodeURIComponent(discordId)}` : '';
  const endpoint = `${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}${qs}`;

  if (isTauriRuntime()) {
    try {
      const res = await invoke<any>('fetch_portal_api', {
        endpointUrl: endpoint,
        accessToken: token || null,
      });
      // The API response might wrap inside { plan: ... } or return plan directly
      const plan = res?.plan || res;
      if (plan && plan.identifier) {
        return plan as FlightPlanDetail;
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
        throw err;
      }
      console.warn('Native fetch flight-plan detail failed, trying web fallback:', err);
    }
  }

  // Web fetch fallback
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const effectiveToken = resolveBrowserAuthToken(token);
    if (effectiveToken && isTrustedPortalAuthUrl(endpoint)) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const resp = await fetch(endpoint, { headers });
    if (resp.status === 401) {
      notifyPortalUnauthorized('Flight plan detail returned HTTP 401.');
    } else if (resp.ok) {
      const data = await resp.json();
      const plan = data?.plan || data;
      if (plan && plan.identifier) {
        return plan as FlightPlanDetail;
      }
    }
  } catch (err) {
    console.warn('Fetch flight-plan detail HTTP error:', err);
  }

  throw new Error(`Failed to load flight plan detail for identifier "${idOrIdentifier}"`);
}

/**
 * D. File Downloads: DTC Cartridge (.dtc JSON)
 * GET /api/v1/companion/flight-plans/{id}/dtc
 */
export async function downloadFlightPlanDtc(
  baseUrl: string,
  idOrIdentifier: string | number,
  token?: string
): Promise<{ success: boolean; data?: any; rawText?: string; error?: string }> {
  const endpoint =
    typeof idOrIdentifier === 'string' && (idOrIdentifier.startsWith('http://') || idOrIdentifier.startsWith('https://'))
      ? idOrIdentifier
      : `${normalizeCompanionBaseUrl(baseUrl)}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}/dtc`;

  if (isTauriRuntime()) {
    try {
      const text = await invoke<string>('fetch_portal_text', {
        endpointUrl: endpoint,
        accessToken: token || null,
      });
      try {
        const parsed = JSON.parse(text);
        if (parsed.error) {
          return { success: false, error: parsed.error, rawText: text };
        }
        return { success: true, data: parsed, rawText: text };
      } catch {
        return { success: true, rawText: text };
      }
    } catch (err: any) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
      }
      return { success: false, error: String(err.message || err) };
    }
  }

  // Browser fetch fallback
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const effectiveToken = resolveBrowserAuthToken(token);
    if (effectiveToken && isTrustedPortalAuthUrl(endpoint)) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const resp = await fetch(endpoint, { headers });
    if (resp.status === 401) {
      notifyPortalUnauthorized('Flight plan DTC download returned HTTP 401.');
      return { success: false, error: 'HTTP 401: Unauthorized' };
    }
    if (resp.status === 422) {
      const errJson = await resp.json();
      return { success: false, error: errJson.error || 'DTC not compatible with this airframe' };
    }
    if (!resp.ok) {
      return { success: false, error: `HTTP ${resp.status}: Failed to download DTC` };
    }
    const text = await resp.text();
    try {
      const parsed = JSON.parse(text);
      return { success: true, data: parsed, rawText: text };
    } catch {
      return { success: true, rawText: text };
    }
  } catch (err: any) {
    return { success: false, error: String(err.message || err) };
  }
}

/**
 * D. File Downloads: DCS Route Preset (.lua)
 * GET /api/v1/companion/flight-plans/{id}/dcs-route
 */
export async function downloadFlightPlanDcsRoute(
  baseUrl: string,
  idOrIdentifier: string | number,
  fallbackPlan?: FlightPlanDetail,
  token?: string
): Promise<string> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}/dcs-route`;

  if (isTauriRuntime()) {
    try {
      const lua = await invoke<string>('fetch_portal_text', {
        endpointUrl: endpoint,
        accessToken: token || null,
      });
      if (lua && lua.trim().length > 0) {
        return lua;
      }
    } catch (err) {
      console.warn('Native fetch DCS route lua failed, using fallback generator:', err);
    }
  }

  try {
    const headers: Record<string, string> = {};
    const effectiveToken = resolveBrowserAuthToken(token);
    if (effectiveToken) headers['Authorization'] = `Bearer ${effectiveToken}`;
    const resp = await fetch(endpoint, { headers });
    if (resp.status === 401) {
      notifyPortalUnauthorized('Flight plan DCS route returned HTTP 401.');
    } else if (resp.ok) {
      const text = await resp.text();
      if (text && text.trim().length > 0) {
        return text;
      }
    }
  } catch (err) {
    console.warn('Fetch DCS route HTTP error, using fallback generator:', err);
  }

  if (fallbackPlan) {
    return formatFlightPlanToLuaPreset(fallbackPlan);
  }

  return `["${idOrIdentifier}"] = \n{\n    -- Route points placeholder\n},`;
}

/**
 * Gets the PDF download endpoint URL
 */
export function getFlightPlanPdfUrl(
  baseUrl: string,
  idOrIdentifier: string | number,
  theme?: 'light' | 'dark'
): string {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const basePdfUrl = `${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}/pdf`;
  return theme ? appendPdfThemeParam(basePdfUrl, theme) : basePdfUrl;
}

/**
 * Appends or updates the ?theme=dark|light query parameter on a flight plan PDF URL.
 */
export function appendPdfThemeParam(pdfUrl: string, theme: 'light' | 'dark'): string {
  if (!pdfUrl) return pdfUrl;
  try {
    const parsed = new URL(pdfUrl);
    if (theme === 'dark') {
      parsed.searchParams.set('theme', 'dark');
    } else {
      parsed.searchParams.delete('theme');
    }
    return parsed.toString();
  } catch {
    const sep = pdfUrl.includes('?') ? '&' : '?';
    return theme === 'dark' ? `${pdfUrl}${sep}theme=dark` : pdfUrl;
  }
}

/**
 * Appends or updates include_charts / chart_ids query parameters on a flight plan PDF URL.
 */
export function appendPdfChartParams(
  pdfUrl: string,
  options?: { includeCharts?: boolean; chartIds?: number[] | null }
): string {
  if (!pdfUrl || !options) return pdfUrl;
  const { includeCharts, chartIds } = options;

  try {
    const parsed = new URL(pdfUrl);
    parsed.searchParams.delete('include_charts');
    parsed.searchParams.delete('chart_ids');

    if (includeCharts === false || (Array.isArray(chartIds) && chartIds.length === 0)) {
      parsed.searchParams.set('include_charts', '0');
    } else if (Array.isArray(chartIds) && chartIds.length > 0) {
      const normalized = Array.from(
        new Set(chartIds.filter((id) => Number.isInteger(id) && id > 0))
      ).sort((a, b) => a - b);
      if (normalized.length === 0) {
        parsed.searchParams.set('include_charts', '0');
      } else {
        parsed.searchParams.set('chart_ids', normalized.join(','));
      }
    }

    return parsed.toString();
  } catch {
    const params: string[] = [];
    if (includeCharts === false || (Array.isArray(chartIds) && chartIds.length === 0)) {
      params.push('include_charts=0');
    } else if (Array.isArray(chartIds) && chartIds.length > 0) {
      const normalized = Array.from(
        new Set(chartIds.filter((id) => Number.isInteger(id) && id > 0))
      ).sort((a, b) => a - b);
      params.push(normalized.length > 0 ? `chart_ids=${normalized.join(',')}` : 'include_charts=0');
    }
    if (params.length === 0) return pdfUrl;
    const sep = pdfUrl.includes('?') ? '&' : '?';
    return `${pdfUrl}${sep}${params.join('&')}`;
  }
}

/**
 * Normalizes DCS theatre name into official DCS RouteToolPresets Lua file name
 * e.g., 'Persian Gulf' -> 'PersianGulf.lua' (no space)
 */
export function normalizeDcsTheatreFileName(theatre: string): string {
  const clean = (theatre || '').trim().replace(/\.lua$/i, '');
  const lowerNoSpace = clean.toLowerCase().replace(/[\s_-]+/g, '');
  if (lowerNoSpace === 'persiangulf') return 'PersianGulf.lua';
  if (lowerNoSpace === 'syria') return 'Syria.lua';
  if (lowerNoSpace === 'caucasus') return 'Caucasus.lua';
  if (lowerNoSpace === 'nevada') return 'Nevada.lua';
  if (lowerNoSpace === 'sinai' || lowerNoSpace === 'sinaimap') return 'SinaiMap.lua';
  if (
    lowerNoSpace === 'mariana' ||
    lowerNoSpace === 'marianas' ||
    lowerNoSpace === 'marianaislands'
  )
    return 'MarianaIslands.lua';
  if (lowerNoSpace === 'kola') return 'Kola.lua';
  if (lowerNoSpace === 'southatlantic') return 'SouthAtlantic.lua';
  if (lowerNoSpace === 'afghanistan') return 'Afghanistan.lua';
  if (lowerNoSpace === 'iraq') return 'Iraq.lua';
  if (lowerNoSpace === 'normandy') return 'Normandy.lua';
  return `${clean.replace(/\s+/g, '')}.lua`;
}

/**
 * 2. Desktop (Tauri / Rust) Native Integrations:
 * One-Click "Save Route to DCS":
 * Saves or prepends the route preset into %USERPROFILE%\Saved Games\DCS\Config\RouteToolPresets\<Theatre>.lua
 */
export async function installDcsRoutePresetCommand(
  theatre: string,
  luaContent: string,
  customDcsPath?: string
): Promise<RoutePresetInstallResult> {
  const theatreNormalized = normalizeDcsTheatreFileName(theatre);

  if (isTauriRuntime()) {
    return await invoke<RoutePresetInstallResult>('install_dcs_route_preset', {
      theatre: theatreNormalized,
      luaContent,
      customDcsPath: customDcsPath || null,
    });
  }

  // Browser dev simulation
  const theatreFile = theatreNormalized;
  const storageKey = `gtfo_sim_routetool_${theatreFile}`;
  const existing = localStorage.getItem(storageKey);
  const baseDcs = customDcsPath || 'C:\\Users\\Pilot\\Saved Games\\DCS';
  const presetsDir = `${baseDcs}\\Config\\RouteToolPresets`;

  let content = existing ? `${luaContent}\n${existing}` : `presets = \n{\n${luaContent}\n} -- end of presets\n`;
  localStorage.setItem(storageKey, content);

  return {
    filePath: `${presetsDir}\\${theatreFile}`,
    directoryPath: presetsDir,
    action: existing ? 'prepended' : 'created',
    theatre: theatreFile,
    presetNames: [theatre],
  };
}

/**
 * Gets the DCS Route Tool presets directory path for "Copy Path" button fallback
 */
export async function getDcsRoutePresetsPath(customDcsPath?: string): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('get_dcs_route_presets_path', {
      customDcsPath: customDcsPath || null,
    });
  }
  const baseDcs = customDcsPath || 'C:\\Users\\Pilot\\Saved Games\\DCS';
  return `${baseDcs}\\Config\\RouteToolPresets`;
}

/**
 * DTC Direct Install to %USERPROFILE%\Saved Games\DCS\DTC\<fileName>
 */
export async function installDtcCartridgeDirect(
  fileName: string,
  content: string,
  subfolder = 'DTC',
  customDcsPath?: string
): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('install_dtc_cartridge', {
      dcsSavedGamesPath: customDcsPath || null,
      fileName,
      content,
      subfolder,
    });
  }

  const baseDcs = customDcsPath || 'C:\\Users\\Pilot\\Saved Games\\DCS';
  const fullPath = `${baseDcs}\\${subfolder}\\${fileName}`;
  localStorage.setItem(`gtfo_sim_dtc_${fileName}`, content);
  return fullPath;
}

/**
 * Open PDF in default OS system viewer via Tauri shell/opener
 */
export async function openPdfExternalViewer(
  pdfUrl: string,
  fileName?: string,
  token?: string,
  viewerPath?: string
): Promise<string> {
  if (isTauriRuntime()) {
    try {
      return await invoke<string>('open_pdf_kneeboard', {
        pdfUrl,
        fileName: fileName || null,
        accessToken: token || null,
        viewerPath: viewerPath?.trim() ? viewerPath.trim() : null,
      });
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
      }
      throw err;
    }
  }

  const headers: Record<string, string> = { Accept: 'application/pdf, application/octet-stream, */*' };
  const effectiveToken = resolveBrowserAuthToken(token);
  if (effectiveToken && isTrustedPortalAuthUrl(pdfUrl)) {
    headers['Authorization'] = `Bearer ${effectiveToken}`;
  }

  const resp = await fetch(pdfUrl, { headers });
  if (!resp.ok) {
    if (resp.status === 401) {
      notifyPortalUnauthorized('Flight plan PDF returned HTTP 401.');
    }
    throw new Error(`Failed to open PDF: HTTP ${resp.status}`);
  }

  const blob = await resp.blob();
  const blobUrl = URL.createObjectURL(blob);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  return blobUrl;
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Open a local PDF byte buffer (e.g. subsetted pages) in the OS/configured PDF viewer or browser tab.
 */
export async function openPdfBytesExternalViewer(
  pdfBytes: Uint8Array,
  fileName?: string,
  viewerPath?: string
): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('open_pdf_bytes', {
      pdfBase64: encodeBytesToBase64(pdfBytes),
      fileName: fileName || null,
      viewerPath: viewerPath?.trim() ? viewerPath.trim() : null,
    });
  }

  const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  return blobUrl;
}

/**
 * Resolves the default DCS kneeboard directory for a given aircraft folder
 * (e.g., %USERPROFILE%\Saved Games\DCS\Kneeboard\<aircraftFolder>)
 */
export async function resolveAircraftKneeboardDirCommand(
  aircraftFolder: string,
  customDcsPath?: string
): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('resolve_aircraft_kneeboard_dir', {
      dcsSavedGamesPath: customDcsPath || null,
      aircraftFolder,
    });
  }

  const baseDcs = customDcsPath || 'C:\\Users\\Pilot\\Saved Games\\DCS';
  const trimmed = (aircraftFolder || '').trim();
  if (!trimmed || trimmed === 'ALL') {
    return `${baseDcs}\\Kneeboard`;
  }
  return `${baseDcs}\\Kneeboard\\${trimmed}`;
}

/**
 * Install kneeboard page image into %USERPROFILE%\Saved Games\DCS\Kneeboard\<aircraftFolder>\<fileName>
 * or an explicit customTargetDir when specified.
 */
export async function installAircraftKneeboardPageCommand(
  aircraftFolder: string,
  fileName: string,
  contentOrBase64: string,
  isBinary = false,
  customDcsPath?: string,
  customTargetDir?: string
): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('install_aircraft_kneeboard_page', {
      dcsSavedGamesPath: customDcsPath || null,
      aircraftFolder,
      fileName,
      contentOrBase64,
      isBinary,
      customTargetDir: customTargetDir?.trim() ? customTargetDir.trim() : null,
    });
  }

  if (customTargetDir?.trim()) {
    return `${customTargetDir.trim()}\\${fileName}`;
  }
  const baseDcs = customDcsPath || 'C:\\Users\\Pilot\\Saved Games\\DCS';
  const trimmed = (aircraftFolder || '').trim();
  if (!trimmed || trimmed === 'ALL') {
    return `${baseDcs}\\Kneeboard\\${fileName}`;
  }
  return `${baseDcs}\\Kneeboard\\${trimmed}\\${fileName}`;
}

/**
 * Browser-friendly download trigger for files
 */
export function triggerBrowserFileDownload(fileName: string, content: string, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const JF17_TERRAIN_NAMES = [
  'Caucasus',
  'Nevada',
  'PersianGulf',
  'Syria',
  'SinaiMap',
  'MarianaIslands',
  'Falklands',
  'Normandy',
  'TheChannel',
] as const;

export type Jf17TerrainName = (typeof JF17_TERRAIN_NAMES)[number];

/**
 * Normalizes any theatre / map string into the exact case-sensitive DCS JF-17 terrain name:
 * Caucasus, Nevada, PersianGulf, Syria, SinaiMap, MarianaIslands, Falklands, Normandy, TheChannel
 */
export function normalizeJf17TerrainName(theatre?: string): Jf17TerrainName {
  if (!theatre) return 'Syria';
  const clean = theatre.trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  if (clean.includes('caucasus') || clean.includes('blacksea') || clean.includes('georgia')) {
    return 'Caucasus';
  }
  if (clean.includes('persian') || clean.includes('gulf') || clean === 'pg') {
    return 'PersianGulf';
  }
  if (clean.includes('sinai')) {
    return 'SinaiMap';
  }
  if (clean.includes('mariana')) {
    return 'MarianaIslands';
  }
  if (clean.includes('falkland') || clean.includes('southatlantic') || clean.includes('malvinas')) {
    return 'Falklands';
  }
  if (clean.includes('normandy')) {
    return 'Normandy';
  }
  if (clean.includes('channel')) {
    return 'TheChannel';
  }
  if (clean.includes('nevada') || clean.includes('nttr')) {
    return 'Nevada';
  }
  if (clean.includes('syria')) {
    return 'Syria';
  }

  // Exact matching against known terrain names
  const directMatch = JF17_TERRAIN_NAMES.find(
    (name) => name.toLowerCase() === clean
  );
  if (directMatch) return directMatch;

  return 'Syria';
}

/**
 * Returns the exact case-sensitive DCS JF-17 Custom Airspace filename:
 * e.g. Custom_AirSpace_PersianGulf.lua
 */
export function getJf17AirspaceFileName(theatre?: string): string {
  const terrain = normalizeJf17TerrainName(theatre);
  return `Custom_AirSpace_${terrain}.lua`;
}

/**
 * Generates an authentic DCS JF-17 Custom Airspace (.lua) file
 * from flight plan route points and tactical coordinates.
 * Target location: <DCS World>\Mods\aircraft\JF-17\Customization\airspace\Custom_AirSpace_<Terrain>.lua
 */
function escapeLuaString(value: unknown): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\0/g, '');
}

function sanitizeLuaComment(value: unknown): string {
  return String(value ?? '').replace(/[\r\n\0]+/g, ' ').trim();
}

function sanitizeBaseFileName(raw: string, fallback: string): string {
  const base = raw.split(/[\\/]/).pop()?.trim() || '';
  const cleaned = base.replace(/[:*?"<>|\0]/g, '_');
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : fallback;
}

export function generateFallbackJf17Airspace(plan: FlightPlanDetail): string {
  const rawTheatre = plan.campaign?.theatre || (plan as any).theatre || 'Syria';
  const terrain = normalizeJf17TerrainName(rawTheatre);
  const targetFileName = `Custom_AirSpace_${terrain}.lua`;
  const callsign = plan.callsign.replace(/[^a-zA-Z0-9_-]/g, '_');
  const identifier = sanitizeLuaComment(plan.identifier || `FP-${plan.id}`);

  let out = `-- ==============================================================================\n`;
  out += `-- DCS JF-17 Thunder Custom Airspace Preset\n`;
  out += `-- Flight Plan: ${identifier} (${sanitizeLuaComment(plan.callsign)})\n`;
  out += `-- Terrain: ${terrain} (${sanitizeLuaComment(rawTheatre)}) | Generated by GTFO Companion\n`;
  out += `-- Target File: ${targetFileName}\n`;
  out += `-- Target Folder: <DCS World>\\Mods\\aircraft\\JF-17\\Customization\\airspace\\\n`;
  out += `-- ==============================================================================\n\n`;

  out += `local airspace = {\n`;

  // 1. Airspace A (RKYA) - Flight Plan Navigation Route Corridor (open polyline)
  if (plan.route_points && plan.route_points.length > 0) {
    const routePts = plan.route_points.slice(0, 10);
    out += `    -- Airspace A: Flight Plan Navigation Corridor\n`;
    out += `    RKYA = {\n`;
    out += `        name = "${callsign}_ROUTE",\n`;
    out += `        closed = false,\n`;
    out += `        color = { 0, 255, 128 },\n`;
    out += `        points = {\n`;
    routePts.forEach((pt) => {
      out += `            { lat = ${Number(pt.lat).toFixed(4)}, lon = ${Number(pt.lng).toFixed(4)} },\n`;
    });
    out += `        },\n`;
    out += `    },\n\n`;
  }

  // 2. Airspace B (RKYB) - Tactical Buffer / CAP Polygon / Safe Corridor (closed polygon)
  const rawAny = plan as any;
  const saPoints = rawAny.sa_points || rawAny.saData?.safeCorridors;
  if (Array.isArray(saPoints) && saPoints.length > 0) {
    const polyPts = saPoints.slice(0, 10);
    out += `    -- Airspace B: Designated Tactical Safe Corridor\n`;
    out += `    RKYB = {\n`;
    out += `        name = "SAFE_CORRIDOR",\n`;
    out += `        closed = true,\n`;
    out += `        color = { 0, 200, 255 },\n`;
    out += `        points = {\n`;
    polyPts.forEach((pt: any) => {
      const lat = pt.lat ?? pt.latitude ?? 36.0;
      const lng = pt.lng ?? pt.lon ?? pt.longitude ?? 36.0;
      out += `            { lat = ${Number(lat).toFixed(4)}, lon = ${Number(lng).toFixed(4)} },\n`;
    });
    out += `        },\n`;
    out += `    },\n`;
  } else if (plan.route_points && plan.route_points.length >= 3) {
    const mid = plan.route_points[Math.floor(plan.route_points.length / 2)];
    out += `    -- Airspace B: Tactical CAP Perimeter Station\n`;
    out += `    RKYB = {\n`;
    out += `        name = "CAP_STATION",\n`;
    out += `        closed = true,\n`;
    out += `        color = { 255, 64, 64 },\n`;
    out += `        points = {\n`;
    out += `            { lat = ${(mid.lat + 0.35).toFixed(4)}, lon = ${(mid.lng - 0.45).toFixed(4)} },\n`;
    out += `            { lat = ${(mid.lat + 0.35).toFixed(4)}, lon = ${(mid.lng + 0.45).toFixed(4)} },\n`;
    out += `            { lat = ${(mid.lat - 0.35).toFixed(4)}, lon = ${(mid.lng + 0.45).toFixed(4)} },\n`;
    out += `            { lat = ${(mid.lat - 0.35).toFixed(4)}, lon = ${(mid.lng - 0.45).toFixed(4)} },\n`;
    out += `        },\n`;
    out += `    },\n`;
  }

  out += `}\n\n`;
  out += `return airspace\n`;

  return out;
}

/**
 * Downloads JF-17 Custom Airspace from backend endpoints:
 * 1. Dedicated: GET /api/v1/companion/flight-plans/{flightPlan}/custom-airspace
 * 2. Dedicated alias: GET /api/v1/companion/flight-plans/{flightPlan}/jf17-airspace
 * 3. Generic export: GET /api/v1/companion/flight-plans/{flightPlan}/export/custom_airspace
 * 4. Generic export alias: GET /api/v1/companion/flight-plans/{flightPlan}/export/jf17_airspace
 */
export async function downloadFlightPlanJf17Airspace(
  baseUrl: string,
  idOrIdentifier: string | number,
  fallbackPlan?: FlightPlanDetail,
  token?: string
): Promise<{ success: boolean; content: string; fileName: string; error?: string }> {
  const isDirectUrl =
    typeof idOrIdentifier === 'string' &&
    (idOrIdentifier.startsWith('http://') || idOrIdentifier.startsWith('https://'));

  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const targetTheatre = fallbackPlan?.campaign?.theatre || (fallbackPlan as any)?.theatre;
  const defaultFileName = getJf17AirspaceFileName(targetTheatre);

  const endpointsToTry: string[] = [];
  if (isDirectUrl) {
    endpointsToTry.push(String(idOrIdentifier));
  } else {
    const targetId = encodeURIComponent(String(idOrIdentifier));
    endpointsToTry.push(
      `${cleanBase}/flight-plans/${targetId}/jf17-airspace`,
      `${cleanBase}/flight-plans/${targetId}/custom-airspace`,
      `${cleanBase}/flight-plans/${targetId}/export/jf17_airspace`,
      `${cleanBase}/flight-plans/${targetId}/export/custom_airspace`
    );
  }

  for (const ep of endpointsToTry) {
    if (isTauriRuntime()) {
      try {
        const res = await invoke<{ content: string; filename?: string }>('fetch_portal_download', {
          endpointUrl: ep,
          accessToken: token || null,
        });
        if (
          res &&
          res.content &&
          res.content.trim().length > 0 &&
          !res.content.includes('"message":"Not Found"') &&
          !res.content.includes('404 Not Found')
        ) {
          const fileName = sanitizeBaseFileName(res.filename?.trim() || '', defaultFileName);
          return { success: true, content: res.content, fileName };
        }
      } catch {
        // try next endpoint or fallback to fetch_portal_text
        try {
          const text = await invoke<string>('fetch_portal_text', {
            endpointUrl: ep,
            accessToken: token || null,
          });
          if (
            text &&
            text.trim().length > 0 &&
            !text.includes('"message":"Not Found"') &&
            !text.includes('404 Not Found')
          ) {
            return { success: true, content: text, fileName: defaultFileName };
          }
        } catch {
          // continue to next endpoint
        }
      }
    } else {
      try {
        const headers: Record<string, string> = { Accept: 'text/plain, application/json, */*' };
        const effectiveToken = resolveBrowserAuthToken(token);
        if (effectiveToken && isTrustedPortalAuthUrl(ep)) {
          headers['Authorization'] = `Bearer ${effectiveToken}`;
        }
        const resp = await fetch(ep, { headers });
        if (resp.status === 401) {
          notifyPortalUnauthorized('JF-17 airspace download returned HTTP 401.');
          break;
        }
        if (resp.ok) {
          const text = await resp.text();
          if (text && text.trim().length > 0) {
            let fileName = defaultFileName;
            const cd = resp.headers.get('content-disposition');
            if (cd && cd.includes('filename=')) {
              const match = cd.match(/filename="?([^";]+)"?/);
              if (match && match[1]) {
                fileName = sanitizeBaseFileName(match[1].trim(), defaultFileName);
              }
            }
            return { success: true, content: text, fileName };
          }
        }
      } catch {
        // try next endpoint
      }
    }
  }

  // Fallback to client-side generation if offline/demo
  if (fallbackPlan) {
    const generated = generateFallbackJf17Airspace(fallbackPlan);
    return { success: true, content: generated, fileName: defaultFileName };
  }

  return {
    success: false,
    content: '',
    fileName: defaultFileName,
    error: 'Custom airspace not available for this flight plan',
  };
}

/**
 * Direct install of JF-17 Custom Airspace into DCS World core folder
 */
export async function installJf17AirspaceDirect(
  fileName: string,
  content: string,
  customDcsWorldPath?: string
): Promise<string> {
  const { installJf17CustomAirspaceCommand } = await import('./tauriBridge');
  return await installJf17CustomAirspaceCommand(customDcsWorldPath, fileName, content);
}

/**
 * Formats a flight plan into a RouteToolPresets DCS Lua snippet
 */
export function formatFlightPlanToLuaPreset(plan: FlightPlanDetail): string {
  const safeCallsign = escapeLuaString(plan.callsign);
  const wpBlocks = plan.route_points
    .map((wp, idx) => {
      const luaIdx = idx + 1;
      const altMeters = Math.round(wp.alt * 0.3048);
      const speedMps = Number((wp.speed * 0.514444).toFixed(2));
      const xCoord = wp.x ?? Math.round(wp.lat * 10000);
      const yCoord = wp.y ?? Math.round(wp.lng * 10000);
      return [
        `        [${luaIdx}] = `,
        `        {`,
        `            ["alt"] = ${altMeters},`,
        `            ["alt_type"] = "BARO",`,
        `            ["name"] = "${escapeLuaString(wp.name)}",`,
        `            ["speed"] = ${speedMps},`,
        `            ["type"] = "Turning Point",`,
        `            ["action"] = "${escapeLuaString(wp.action || 'Turning Point')}",`,
        `            ["x"] = ${xCoord},`,
        `            ["y"] = ${yCoord},`,
        `        }, -- end of [${luaIdx}]`,
      ].join('\n');
    })
    .join('\n');

  return [
    `["${safeCallsign}"] = `,
    `{`,
    `${wpBlocks}`,
    `}, -- end of ["${safeCallsign}"]`,
  ].join('\n');
}

/**
 * Builds DTC JSON structure for .dtc export
 */
export function buildDtcJsonPayload(plan: FlightPlanDetail): Record<string, unknown> {
  const comm1List = (() => {
    if (!plan.comms_ladder) return [];
    if (Array.isArray(plan.comms_ladder)) {
      return plan.comms_ladder.map((c: any, i: number) => ({
        channel: c.channel || i + 1,
        frequency: c.frequency,
        name: c.label || c.name || `CH ${i + 1}`,
      }));
    }
    const c1 = Array.isArray((plan.comms_ladder as any).comm1) ? (plan.comms_ladder as any).comm1 : [];
    return c1.map((c: any, i: number) => ({
      channel: c.channel || i + 1,
      frequency: c.frequency,
      name: c.label || c.name || `CH ${i + 1}`,
    }));
  })();

  const comm2List = (() => {
    if (!plan.comms_ladder || Array.isArray(plan.comms_ladder)) return [];
    const c2 = Array.isArray((plan.comms_ladder as any).comm2) ? (plan.comms_ladder as any).comm2 : [];
    return c2.map((c: any, i: number) => ({
      channel: c.channel || i + 1,
      frequency: c.frequency,
      name: c.label || c.name || `CH ${i + 1}`,
    }));
  })();

  const radioPresets: any[] = [{ radio: 'COMM1', channels: comm1List }];
  if (comm2List.length > 0) {
    radioPresets.push({ radio: 'COMM2', channels: comm2List });
  }

  return {
    version: '1.2',
    aircraft: plan.airframe?.dcs_entity || 'FA-18C_hornet',
    callsign: plan.callsign,
    flight_plan_id: plan.identifier,
    created_at: new Date().toISOString(),
    radio_presets: radioPresets,
    waypoints: plan.route_points.map((wp) => ({
      index: wp.index,
      name: wp.name,
      lat: wp.lat,
      lng: wp.lng,
      alt_feet: wp.alt,
      speed_knots: wp.speed,
      mgrs: wp.mgrs,
      notes: wp.remarks,
    })),
    mids: plan.mids_settings || {},
    cmds: plan.cmds_settings || {},
  };
}

