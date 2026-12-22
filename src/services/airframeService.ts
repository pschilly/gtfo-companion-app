import { normalizePortalCdnUrl } from '../data/portalData';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface AirframeCatalogItem {
  id: number;
  name: string;
  abbreviation: string;
  dcsEntity?: string | null;
  imageUrl?: string | null;
  squadron?: string | null;
}

export interface TrainingAirframeMutationResult {
  success: boolean;
  alreadyAdded?: boolean;
  message?: string;
}

/**
 * Fetch selectable DCS airframes from the portal catalog.
 */
export async function fetchAirframesCatalog(
  baseUrl: string,
  token?: string
): Promise<AirframeCatalogItem[]> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airframes`;

  const res = await sendPortalApiRequest<{
    success?: boolean;
    airframes?: Array<Record<string, unknown>>;
  }>(endpoint, 'GET', undefined, token);

  if (!res || !Array.isArray(res.airframes)) {
    return [];
  }

  return res.airframes.map((item) => ({
    id: Number(item.id || 0),
    name: String(item.name || 'Airframe'),
    abbreviation: String(item.abbreviation || ''),
    dcsEntity: (item.dcsEntity ?? item.dcs_entity) ? String(item.dcsEntity ?? item.dcs_entity) : null,
    imageUrl: normalizePortalCdnUrl(item.imageUrl ?? item.image_url, '') || null,
    squadron: item.squadron ? String(item.squadron) : null,
  }));
}

/**
 * Attach an airframe to the member's dossier with status='in_training'.
 */
export async function addMemberTrainingAirframe(
  baseUrl: string,
  discordId: string,
  airframeId: number,
  token?: string
): Promise<TrainingAirframeMutationResult> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/member/${encodeURIComponent(discordId)}/training-airframes`;

  return await sendPortalApiRequest<TrainingAirframeMutationResult>(
    endpoint,
    'POST',
    { airframe_id: airframeId },
    token
  );
}

/**
 * Remove an In Training airframe (without flight qualifications) from the member's dossier.
 */
export async function removeMemberTrainingAirframe(
  baseUrl: string,
  discordId: string,
  airframeId: number,
  token?: string
): Promise<TrainingAirframeMutationResult> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/member/${encodeURIComponent(discordId)}/training-airframes/${airframeId}`;

  return await sendPortalApiRequest<TrainingAirframeMutationResult>(
    endpoint,
    'DELETE',
    undefined,
    token
  );
}
