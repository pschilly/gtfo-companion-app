import {
  CampaignOrbatSummary,
  DcsUnitCatalogItem,
  IntelObservationInput,
  TelemetryPreviewResponse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface MissionOptionsResponse {
  success: boolean;
  campaign_id: number;
  taskings: Array<{ id: number; slug: string; label: string; color?: string | null; icon?: string | null }>;
  squadrons: Array<{ id: number; name: string; abbreviation?: string | null }>;
  statuses: Array<{ value: string; label: string }>;
  resource_types?: Array<{ value: string; label: string; short_label: string }>;
  permissions: {
    can_create: boolean;
    can_update: boolean;
    can_delete: boolean;
    can_manage: boolean;
  };
}

export interface MissionAorInput {
  type: 'circle' | 'box' | 'polygon';
  label?: string | null;
  color?: string | null;
  center_lat?: number | null;
  center_lng?: number | null;
  radius_nm?: number | null;
  north?: number | null;
  south?: number | null;
  east?: number | null;
  west?: number | null;
  coordinates?: Array<[number, number]>;
}

export interface MissionObjectiveInput {
  objective?: string;
  name?: string;
  title?: string;
  description?: string | null;
  priority?: 'low' | 'medium' | 'high';
  points?: number;
  resource_type?: string;
  status?: string;
  completed?: boolean;
  mgrs?: string | null;
  aor?: MissionAorInput | null;
  squadron_ids?: number[];
}

export interface MissionFrequencyInput {
  name: string;
  frequency: string;
  modulation?: string;
  band?: string;
  notes?: string | null;
}

export interface MissionMutationPayload {
  name?: string;
  type?: string | null;
  status?: string;
  squadron_id?: number | null;
  description?: string | null;
  start_time?: string | null;
  points?: number;
  weather?: string | null;
  lat?: number | null;
  lng?: number | null;
  aor?: MissionAorInput | null;
  objectives?: MissionObjectiveInput[];
  frequencies?: MissionFrequencyInput[];
  smeac?: {
    situation?: string | null;
    mission?: string | null;
    execution?: string | null;
    admin_logistics?: string | null;
    command_signals?: string | null;
  };
}

export interface SortieMutationPayload {
  name?: string;
  scheduled_at?: string | null;
  signup_cutoff_at?: string | null;
  allow_opfor?: boolean;
  opfor_slots?: number | null;
  game_master_slots?: number;
  jtac_slots?: number;
  atc_slots?: number;
  gci_slots?: number;
  notes?: string | null;
  xp_reward?: number;
  check_in_enabled?: boolean;
}

export interface IntelAttachmentInput {
  filename: string;
  data_url: string;
}

export interface IntelMutationPayload {
  title: string;
  notes?: string | null;
  mission_id?: number | null;
  sortie_id?: number | null;
  video_url?: string | null;
  type?: 'note' | 'image' | 'video' | 'audio' | 'document' | null;
  attachments?: IntelAttachmentInput[];
  observations?: IntelObservationInput[];
}

export async function fetchCampaignMissionOptions(
  portalBaseUrl: string,
  campaignId: number,
  token?: string
): Promise<MissionOptionsResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<MissionOptionsResponse>(
    `${base}/campaigns/${campaignId}/missions/options`,
    'GET',
    undefined,
    token
  );
}

export async function createCampaignMission(
  portalBaseUrl: string,
  campaignId: number,
  payload: MissionMutationPayload,
  token?: string
): Promise<{ success: boolean; mission: Record<string, unknown> }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/missions`,
    'POST',
    payload,
    token
  );
}

export async function updateCampaignMission(
  portalBaseUrl: string,
  campaignId: number,
  missionId: number,
  payload: MissionMutationPayload,
  token?: string
): Promise<{ success: boolean; mission: Record<string, unknown> }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/missions/${missionId}`,
    'PUT',
    payload,
    token
  );
}

export async function deleteCampaignMission(
  portalBaseUrl: string,
  campaignId: number,
  missionId: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/missions/${missionId}`,
    'DELETE',
    undefined,
    token
  );
}

export interface PublishMissionDiscordResponse {
  success: boolean;
  action: 'published' | 'synced';
  mission_id: number;
  discord_thread_id?: string | null;
  discord_thread_url?: string | null;
  message?: string;
}

export async function publishCampaignMissionToDiscord(
  portalBaseUrl: string,
  campaignId: number,
  missionId: number,
  token?: string
): Promise<PublishMissionDiscordResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<PublishMissionDiscordResponse>(
    `${base}/campaigns/${campaignId}/missions/${missionId}/publish-discord`,
    'POST',
    undefined,
    token
  );
}

export async function createMissionSortie(
  portalBaseUrl: string,
  campaignId: number,
  missionId: number,
  payload: SortieMutationPayload,
  token?: string
): Promise<{ success: boolean; sortie: Record<string, unknown>; discord_synced?: boolean }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/missions/${missionId}/sorties`,
    'POST',
    payload,
    token
  );
}

export async function updateMissionSortie(
  portalBaseUrl: string,
  campaignId: number,
  missionId: number,
  sortieId: number,
  payload: SortieMutationPayload,
  token?: string
): Promise<{ success: boolean; sortie: Record<string, unknown> }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/missions/${missionId}/sorties/${sortieId}`,
    'PUT',
    payload,
    token
  );
}

export async function deleteMissionSortie(
  portalBaseUrl: string,
  campaignId: number,
  missionId: number,
  sortieId: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/missions/${missionId}/sorties/${sortieId}`,
    'DELETE',
    undefined,
    token
  );
}

export async function createCampaignIntelReport(
  portalBaseUrl: string,
  campaignId: number,
  payload: IntelMutationPayload,
  token?: string
): Promise<{ success: boolean; intel: Record<string, unknown> }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/intel`,
    'POST',
    payload,
    token
  );
}

export async function updateCampaignIntelReport(
  portalBaseUrl: string,
  campaignId: number,
  intelId: number,
  payload: Omit<IntelMutationPayload, 'attachments'>,
  token?: string
): Promise<{ success: boolean; intel: Record<string, unknown> }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/intel/${intelId}`,
    'PUT',
    payload,
    token
  );
}

export async function deleteCampaignIntelReport(
  portalBaseUrl: string,
  campaignId: number,
  intelId: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/intel/${intelId}`,
    'DELETE',
    undefined,
    token
  );
}

export async function invalidateCampaignIntelReport(
  portalBaseUrl: string,
  campaignId: number,
  intelId: number,
  reason?: string | null,
  token?: string
): Promise<{ success: boolean; intel_id: number; is_invalidated: boolean }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/intel/${intelId}/invalidate`,
    'POST',
    { reason: reason || null },
    token
  );
}

export async function revalidateCampaignIntelReport(
  portalBaseUrl: string,
  campaignId: number,
  intelId: number,
  token?: string
): Promise<{ success: boolean; intel_id: number; is_invalidated: boolean }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/intel/${intelId}/revalidate`,
    'POST',
    undefined,
    token
  );
}

export async function fetchCampaignUnitCatalog(
  portalBaseUrl: string,
  campaignId: number,
  search?: string,
  token?: string
): Promise<{ success: boolean; units: DcsUnitCatalogItem[] }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const qs = search && search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/intel/units${qs}`,
    'GET',
    undefined,
    token
  );
}

export async function fetchCampaignOrbat(
  portalBaseUrl: string,
  campaignId: number,
  params: {
    window?: 'current' | '14d' | 'all';
    missionId?: string | number | null;
    category?: string;
    confidence?: string;
  } = {},
  token?: string
): Promise<CampaignOrbatSummary> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const query = new URLSearchParams();
  if (params.window) query.set('window', params.window);
  if (params.missionId && params.missionId !== 'all' && params.missionId !== 'campaign_wide') {
    query.set('mission_id', String(params.missionId));
  }
  if (params.category && params.category !== 'all') query.set('category', params.category);
  if (params.confidence && params.confidence !== 'all') query.set('confidence', params.confidence);
  const qs = query.toString() ? `?${query.toString()}` : '';
  return await sendPortalApiRequest<CampaignOrbatSummary>(
    `${base}/campaigns/${campaignId}/intel/orbat${qs}`,
    'GET',
    undefined,
    token
  );
}

export async function previewSortieTelemetry(
  portalBaseUrl: string,
  campaignId: number,
  sortieId: number,
  params: { beforeMinutes?: number; afterMinutes?: number; includeOpfor?: boolean } = {},
  token?: string
): Promise<TelemetryPreviewResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const query = new URLSearchParams();
  if (params.beforeMinutes !== undefined) query.set('before_minutes', String(params.beforeMinutes));
  if (params.afterMinutes !== undefined) query.set('after_minutes', String(params.afterMinutes));
  if (params.includeOpfor) query.set('include_opfor', '1');
  const qs = query.toString() ? `?${query.toString()}` : '';
  return await sendPortalApiRequest<TelemetryPreviewResponse>(
    `${base}/campaigns/${campaignId}/sorties/${sortieId}/telemetry-preview${qs}`,
    'GET',
    undefined,
    token
  );
}

export async function updateCampaignIntelObservation(
  portalBaseUrl: string,
  campaignId: number,
  observationId: number,
  payload: Partial<IntelObservationInput>,
  token?: string
): Promise<{ success: boolean; observation: Record<string, unknown> }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/campaigns/${campaignId}/intel/observations/${observationId}`,
    'PUT',
    payload,
    token
  );
}
