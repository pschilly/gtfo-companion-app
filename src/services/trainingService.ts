import { invoke } from '@tauri-apps/api/core';
import { normalizePortalCdnUrl } from '../data/portalData';
import {
  CalendarEventItem,
  CalendarRsvpOptions,
  TrainingMapItem,
  TrainingMapsResponse,
  TrainingPingSquadronOption,
  TrainingSortiesPermissions,
  TrainingSortiesResponse,
  TrainingSortieWritePayload,
} from '../types';
import { stripHtml } from '../utils/formatters';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { isTauriRuntime, notifyPortalUnauthorized, resolveBrowserAuthToken, sendPortalApiRequest } from './tauriBridge';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

export function normalizeTrainingMapItem(raw: unknown): TrainingMapItem {
  const m = asRecord(raw);
  const rawCover = m.coverImageUrl ?? m.cover_image_url;
  const coverImageUrl = rawCover ? normalizePortalCdnUrl(String(rawCover), '') : null;

  const descriptionHtml =
    m.descriptionHtml || m.description_html
      ? String(m.descriptionHtml || m.description_html)
      : null;

  const rawSummary = m.descriptionSummary ?? m.description_summary;
  const descriptionSummary = rawSummary
    ? String(rawSummary)
    : descriptionHtml
      ? stripHtml(descriptionHtml)
      : null;

  const status = String(m.status || 'active');
  const isActive = Boolean(m.isActive ?? m.is_active ?? status === 'active');

  const rawName = String(m.name || 'Training Map');
  const derivedAbbr = rawName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return {
    id: Number(m.id || 0),
    slug: String(m.slug || ''),
    name: rawName,
    abbreviation: String(m.abbreviation || derivedAbbr || 'TRG'),
    era: m.era ? String(m.era) : null,
    status,
    statusLabel: String(m.statusLabel ?? m.status_label ?? (isActive ? 'Active' : status)),
    statusColor: String(m.statusColor ?? m.status_color ?? (isActive ? 'success' : 'primary')),
    isActive,
    isTraining: true,
    theatre: m.theatre ? String(m.theatre) : null,
    theatreId:
      m.theatreId !== null && m.theatreId !== undefined
        ? Number(m.theatreId)
        : m.theatre_id !== null && m.theatre_id !== undefined
          ? Number(m.theatre_id)
          : null,
    dcsServer: m.dcsServer || m.dcs_server ? String(m.dcsServer || m.dcs_server) : null,
    coverImageUrl: coverImageUrl || null,
    descriptionHtml,
    descriptionSummary: descriptionSummary || null,
    flightPlansCount: Number(m.flightPlansCount ?? m.flight_plans_count ?? 0),
    upcomingSortiesCount: Number(m.upcomingSortiesCount ?? m.upcoming_sorties_count ?? 0),
    totalSortiesCount: Number(m.totalSortiesCount ?? m.total_sorties_count ?? 0),
    portalUrl: m.portalUrl || m.portal_url ? String(m.portalUrl || m.portal_url) : null,
    mapUrl: m.mapUrl || m.map_url ? String(m.mapUrl || m.map_url) : null,
    updatedAt: m.updatedAt || m.updated_at ? String(m.updatedAt || m.updated_at) : null,
  };
}

async function fetchPortalGetEndpoint<T>(endpoint: string, token?: string): Promise<T | null> {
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
      notifyPortalUnauthorized('Portal training request returned HTTP 401.');
    }
    throw new Error(`HTTP ${resp.status}`);
  }
  return (await resp.json()) as T;
}

/**
 * GET /api/v1/companion/training/maps
 */
export async function fetchTrainingMaps(
  portalBaseUrl: string,
  token?: string
): Promise<TrainingMapsResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const endpoint = `${cleanBase}/training/maps`;

  try {
    const data = await fetchPortalGetEndpoint<Record<string, unknown>>(endpoint, token);
    const rawMaps = data?.trainingMaps ?? data?.training_maps;
    if (Array.isArray(rawMaps)) {
      const trainingMaps = rawMaps.map(normalizeTrainingMapItem);
      const rawDefaultId = data?.defaultTrainingMapId ?? data?.default_training_map_id;
      const parsedDefaultId = Number(rawDefaultId);
      const defaultTrainingMapId =
        rawDefaultId !== null &&
        rawDefaultId !== undefined &&
        Number.isFinite(parsedDefaultId) &&
        trainingMaps.some((m) => m.id === parsedDefaultId)
          ? parsedDefaultId
          : trainingMaps[0]?.id ?? null;

      return {
        trainingMaps,
        defaultTrainingMapId,
        total: trainingMaps.length,
      };
    }
  } catch (err) {
    console.warn('fetchTrainingMaps error:', err);
  }

  return {
    trainingMaps: [],
    defaultTrainingMapId: null,
    total: 0,
  };
}

export interface FetchTrainingSortiesOptions {
  discord_id?: string;
  scope?: 'all' | 'upcoming' | 'past' | 'attending';
  training_map_id?: number;
}

/**
 * GET /api/v1/companion/training/sorties
 */
export async function fetchTrainingSorties(
  portalBaseUrl: string,
  options: FetchTrainingSortiesOptions = {},
  token?: string
): Promise<TrainingSortiesResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const params = new URLSearchParams();
  if (options.discord_id) params.set('discord_id', options.discord_id);
  if (options.scope && options.scope !== 'all') params.set('scope', options.scope);
  if (options.training_map_id) params.set('training_map_id', String(options.training_map_id));

  const query = params.toString() ? `?${params.toString()}` : '';
  const endpoint = `${cleanBase}/training/sorties${query}`;

  const data = await fetchPortalGetEndpoint<Record<string, unknown>>(endpoint, token);
  const sorties = Array.isArray(data?.sorties) ? (data.sorties as CalendarEventItem[]) : [];
  const rawMaps = data?.training_maps ?? data?.trainingMaps;
  const training_maps = Array.isArray(rawMaps) ? rawMaps.map(normalizeTrainingMapItem) : undefined;
  const rawPerms = asRecord(data?.permissions);
  const permissions: TrainingSortiesPermissions = {
    can_create: Boolean(rawPerms.can_create),
    can_rsvp: Boolean(rawPerms.can_rsvp),
  };

  const rawPingSquadrons = data?.ping_squadrons;
  const ping_squadrons: TrainingPingSquadronOption[] | undefined = Array.isArray(rawPingSquadrons)
    ? rawPingSquadrons
        .map((item) => {
          const sq = asRecord(item);
          const rawEmblem = sq.emblem_url ?? sq.emblemUrl;
          const normalizedEmblem = rawEmblem ? normalizePortalCdnUrl(String(rawEmblem), '') : null;

          return {
            id: Number(sq.id || 0),
            name: String(sq.name || ''),
            abbreviation: sq.abbreviation ? String(sq.abbreviation) : null,
            nickname: sq.nickname ? String(sq.nickname) : null,
            emblem_url: normalizedEmblem || null,
            discord_role:
              sq.discord_role !== undefined && sq.discord_role !== null
                ? (sq.discord_role as string | number)
                : null,
            is_opfor: Boolean(sq.is_opfor),
          };
        })
        .filter((sq) => sq.id > 0 && sq.name !== '')
    : undefined;

  return {
    sorties,
    total: Number(data?.total ?? sorties.length),
    upcoming_count: Number(data?.upcoming_count ?? 0),
    concluded_count: Number(data?.concluded_count ?? 0),
    attending_count: Number(data?.attending_count ?? 0),
    permissions,
    rsvp_options: data?.rsvp_options as CalendarRsvpOptions | undefined,
    training_maps,
    ping_squadrons,
  };
}

/**
 * POST /api/v1/companion/training/sorties
 */
export async function createTrainingSortie(
  portalBaseUrl: string,
  payload: TrainingSortieWritePayload,
  token?: string
): Promise<{ success: boolean; message: string; sortie: CalendarEventItem }> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const endpoint = `${cleanBase}/training/sorties`;

  return await sendPortalApiRequest<{
    success: boolean;
    message: string;
    sortie: CalendarEventItem;
  }>(endpoint, 'POST', payload, token);
}

/**
 * PATCH /api/v1/companion/training/sorties/{id}
 */
export async function updateTrainingSortie(
  portalBaseUrl: string,
  id: number,
  payload: Partial<TrainingSortieWritePayload> & { discord_id: string },
  token?: string
): Promise<{ success: boolean; message: string; sortie: CalendarEventItem }> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const endpoint = `${cleanBase}/training/sorties/${id}`;

  return await sendPortalApiRequest<{
    success: boolean;
    message: string;
    sortie: CalendarEventItem;
  }>(endpoint, 'PATCH', payload, token);
}

/**
 * DELETE /api/v1/companion/training/sorties/{id}
 */
export async function deleteTrainingSortie(
  portalBaseUrl: string,
  id: number,
  discordId: string,
  token?: string
): Promise<{ success: boolean; message: string }> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const endpoint = `${cleanBase}/training/sorties/${id}?discord_id=${encodeURIComponent(discordId)}`;

  return await sendPortalApiRequest<{ success: boolean; message: string }>(
    endpoint,
    'DELETE',
    { discord_id: discordId },
    token
  );
}
