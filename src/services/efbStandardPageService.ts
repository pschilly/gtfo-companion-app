import { invoke } from '@tauri-apps/api/core';
import type { KneeboardStandardPage, KneeboardStandardPageScope } from '../types/kneeboard';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { isTauriRuntime, resolveBrowserAuthToken, sendPortalApiRequest } from './tauriBridge';

export type EfbStandardPageScope = KneeboardStandardPageScope;
export type EfbStandardPageType = 'content' | 'image';

/** Serialized page as returned by the companion API (`EfbStandardPagePayload`). */
export type EfbStandardPagePayload = KneeboardStandardPage;

export interface EfbStandardPagePermissions {
  can_manage: boolean;
  can_manage_all: boolean;
  can_manage_taskforce: boolean;
  managed_squadron_ids: number[];
  managed_airframe_ids: number[];
}

export interface EfbStandardPageSquadronOption {
  id: number;
  name: string;
  abbreviation?: string | null;
  image_url?: string | null;
}

export interface EfbStandardPageAirframeOption {
  id: number;
  name: string;
  abbreviation?: string | null;
  squadron_id?: number | null;
  image_url?: string | null;
}

export interface EfbStandardPageManageListResponse {
  success: boolean;
  pages: EfbStandardPagePayload[];
  permissions: EfbStandardPagePermissions;
  squadron_options: EfbStandardPageSquadronOption[];
  airframe_options: EfbStandardPageAirframeOption[];
}

export interface EfbStandardPageListParams {
  scope_type?: EfbStandardPageScope | null;
  squadron_id?: number | null;
  airframe_id?: number | null;
  search?: string | null;
  include_inactive?: boolean;
}

export interface EfbStandardPageSavePayload {
  scope_type: EfbStandardPageScope;
  squadron_id: number | null;
  airframe_id: number | null;
  title: string;
  page_type: EfbStandardPageType;
  content_markdown?: string | null;
  content_json?: Record<string, unknown> | null;
  image_base64?: string | null;
  original_filename?: string | null;
  sort_order?: number;
  is_active?: boolean;
}

export async function fetchManageEfbStandardPages(
  baseUrl: string,
  portalToken?: string,
  params?: EfbStandardPageListParams
): Promise<EfbStandardPageManageListResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = new URLSearchParams();
  if (params?.scope_type) qs.set('scope_type', params.scope_type);
  if (params?.squadron_id) qs.set('squadron_id', String(params.squadron_id));
  if (params?.airframe_id) qs.set('airframe_id', String(params.airframe_id));
  if (params?.search) qs.set('search', params.search);
  if (params?.include_inactive) qs.set('include_inactive', '1');
  const query = qs.toString() ? `?${qs.toString()}` : '';

  return await sendPortalApiRequest<EfbStandardPageManageListResponse>(
    `${cleanBase}/instructor-zone/efb-pages${query}`,
    'GET',
    undefined,
    portalToken
  );
}

export async function createEfbStandardPage(
  baseUrl: string,
  payload: EfbStandardPageSavePayload,
  portalToken?: string
): Promise<EfbStandardPagePayload> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const data = await sendPortalApiRequest<{ success: boolean; page: EfbStandardPagePayload }>(
    `${cleanBase}/instructor-zone/efb-pages`,
    'POST',
    payload,
    portalToken
  );
  return data.page;
}

export async function updateEfbStandardPage(
  baseUrl: string,
  id: number,
  payload: Partial<EfbStandardPageSavePayload>,
  portalToken?: string
): Promise<EfbStandardPagePayload> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const data = await sendPortalApiRequest<{ success: boolean; page: EfbStandardPagePayload }>(
    `${cleanBase}/instructor-zone/efb-pages/${id}`,
    'PUT',
    payload,
    portalToken
  );
  return data.page;
}

export async function deleteEfbStandardPage(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  await sendPortalApiRequest(
    `${cleanBase}/instructor-zone/efb-pages/${id}`,
    'DELETE',
    undefined,
    portalToken
  );
}

const standardPageDataUrlCache = new Map<string, string>();

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image blob as data URL.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image blob.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Resolves an image-type EFB standard page into a CORS-safe data URI (for html2canvas captures and
 * the EFB viewer). Mirrors `resolveChartImageDataUrl`: direct Tauri binary fetch, then the
 * authenticated `/efb-standard-pages/{id}/image` proxy. Results are cached per id + updated_at/url.
 */
export async function resolveStandardPageImageDataUrl(
  page: KneeboardStandardPage,
  baseUrl: string,
  token?: string
): Promise<string | null> {
  if (page.page_type !== 'image') {
    return null;
  }
  if (page.image_base64) {
    return page.image_base64;
  }

  const cacheKey = `${page.id}:${page.updated_at || page.url || ''}`;
  const cached = standardPageDataUrlCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const proxyUrl = `${cleanBase}/efb-standard-pages/${page.id}/image`;
  const mime = page.mime_type || 'image/png';

  if (isTauriRuntime()) {
    if (page.url) {
      try {
        const b64 = await invoke<string>('fetch_portal_binary', {
          endpointUrl: page.url,
          accessToken: null,
        });
        if (b64 && b64.length > 0) {
          const dataUrl = `data:${mime};base64,${b64}`;
          standardPageDataUrlCache.set(cacheKey, dataUrl);
          return dataUrl;
        }
      } catch {
        // Fall through to authenticated API proxy
      }
    }

    try {
      const b64 = await invoke<string>('fetch_portal_binary', {
        endpointUrl: proxyUrl,
        accessToken: token || null,
      });
      if (b64 && b64.length > 0) {
        const dataUrl = `data:${mime};base64,${b64}`;
        standardPageDataUrlCache.set(cacheKey, dataUrl);
        return dataUrl;
      }
    } catch {
      return page.url || null;
    }
  }

  try {
    const headers: Record<string, string> = {};
    const effectiveToken = resolveBrowserAuthToken(token);
    if (effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const resp = await fetch(proxyUrl, { headers });
    if (resp.ok) {
      const blob = await resp.blob();
      const dataUrl = await blobToDataUrl(blob);
      standardPageDataUrlCache.set(cacheKey, dataUrl);
      return dataUrl;
    }
  } catch {
    // Fall back to direct URL
  }

  return page.url || null;
}

export function getEfbStandardPageGroupLabel(page: KneeboardStandardPage): string {
  switch (page.scope_type) {
    case 'taskforce':
      return 'Task Force Standard Pages';
    case 'squadron':
      return `Squadron SOPs · ${page.scope_short_label || page.scope_label}`;
    case 'airframe':
      return `${page.scope_short_label || page.scope_label} Reference`;
    default:
      return page.scope_label || 'Standard Pages';
  }
}
