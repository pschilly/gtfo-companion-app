import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export type MonthlyRecapSectionKey =
  | 'awards'
  | 'promotions'
  | 'transfers'
  | 'bravo_zulus'
  | 'enlistments'
  | 'certificates'
  | 'callsign_changes'
  | 'elections'
  | 'ops_snapshot'
  | 'campaign_update'
  | 'hero_image';

export type MonthlyRecapCustomSection =
  | 'awards'
  | 'promotions'
  | 'transfers'
  | 'bravo_zulus'
  | 'enlistments'
  | 'certificates'
  | 'callsign_changes'
  | 'elections'
  | 'campaign_update'
  | 'general';

export interface MonthlyRecapSummary {
  id: number;
  period_year: number;
  period_month: number;
  period_label: string;
  status: 'draft' | 'published';
  title: string;
  announcement_id: number | null;
  announcement_discord_jump_url: string | null;
  published_at: string | null;
  published_by_name: string | null;
  custom_item_count: number;
}

export interface MonthlyRecapCustomItem {
  id: string;
  section: MonthlyRecapCustomSection;
  title: string;
  body: string;
  author_id: number;
  author_name: string;
  created_at: string;
}

export interface MonthlyRecapHeroImage {
  id: number;
  title: string | null;
  credit: string;
  theatre: string | null;
  caption: string | null;
  image_url: string;
  approved_at: string | null;
  in_period: boolean;
}

export interface MonthlyRecapOpsSnapshot {
  operation_sorties: number;
  training_sorties: number;
  opfor_sorties: number;
  augmentee_sorties: number;
  calendar_events: number;
  active_members: number;
}

export interface MonthlyRecapCampaignUpdate {
  campaign: {
    id: number;
    name: string;
    theatre_name: string | null;
    era: string | null;
    status: string;
    progress_percentage: number;
    earned_points: number;
    total_missions: number;
    completed_missions_total: number;
    started_at: string | null;
  };
  completed_missions: Array<{
    key: string;
    id: number;
    excluded: boolean;
    name: string;
    type: string | null;
    objectives_completed: number;
    objectives_total: number;
    sorties_in_period: number;
    total_sorties: number;
    occurred_at: string | null;
  }>;
  active_missions: Array<{
    key: string;
    id: number;
    excluded: boolean;
    name: string;
    status: string;
    type: string | null;
    next_sortie_at: string | null;
    occurred_at: string | null;
  }>;
  sorties_flown: Array<{
    id: number;
    mission_id: number;
    mission_name: string;
    name: string;
    has_aar: boolean;
    aar_excerpt: string | null;
    scheduled_at: string | null;
  }>;
}

export interface MonthlyRecapPeriodData {
  period: {
    year: number;
    month: number;
    label: string;
    start: string;
    end: string;
  };
  awards: Array<{
    key: string;
    id: number;
    excluded: boolean;
    member_id: number;
    member_name: string;
    award_name: string;
    xp_value: number;
    citation: string | null;
    issued_by: string | null;
    occurred_at: string | null;
  }>;
  promotions: Array<{
    key: string;
    id: number;
    excluded: boolean;
    member_id: number;
    member_name: string;
    rank_name: string | null;
    details: string;
    occurred_at: string | null;
  }>;
  transfers: Array<{
    key: string;
    id: number;
    excluded: boolean;
    member_id: number;
    member_name: string;
    transfer_type: string;
    target: string;
    occurred_at: string | null;
  }>;
  bravo_zulus: Array<{
    key: string;
    id: number;
    excluded: boolean;
    member_id: number;
    member_name: string;
    author_name: string;
    title: string | null;
    body: string;
    occurred_at: string | null;
  }>;
  enlistments: Array<{
    key: string;
    id: number;
    excluded: boolean;
    member_id: number;
    member_name: string;
    details: string;
    occurred_at: string | null;
  }>;
  certificates: Array<{
    key: string;
    id: number;
    excluded: boolean;
    member_id: number;
    member_name: string;
    certificate_name: string;
    occurred_at: string | null;
  }>;
  callsign_changes: Array<{
    key: string;
    id: number;
    excluded: boolean;
    member_id: number;
    member_name: string;
    details: string;
    occurred_at: string | null;
  }>;
  elections: Array<{
    key: string;
    id: number;
    excluded: boolean;
    title: string;
    term_year: number | null;
    results_snapshot: unknown;
    occurred_at: string | null;
  }>;
  ops_snapshot: MonthlyRecapOpsSnapshot;
  campaign_update: MonthlyRecapCampaignUpdate | null;
  hero_images: MonthlyRecapHeroImage[];
}

export interface MonthlyRecapDetail {
  id: number;
  period_year: number;
  period_month: number;
  period_label: string;
  status: 'draft' | 'published';
  title: string;
  intro_markdown: string;
  outro_markdown: string;
  section_settings: Record<MonthlyRecapSectionKey, boolean>;
  excluded_keys: string[];
  custom_items: MonthlyRecapCustomItem[];
  featured_hero_image_id: number | null;
  announcement_id: number | null;
  announcement_discord_jump_url: string | null;
  published_at: string | null;
  published_by_name: string | null;
  compiled_markdown: string;
  data: MonthlyRecapPeriodData;
}

export interface MonthlyRecapUpdatePayload {
  title?: string;
  intro_markdown?: string | null;
  outro_markdown?: string | null;
  section_settings?: Partial<Record<MonthlyRecapSectionKey, boolean>>;
  excluded_keys?: string[];
  featured_hero_image_id?: number | null;
}

export async function fetchMonthlyRecaps(
  baseUrl: string,
  token?: string
): Promise<{
  success: boolean;
  current_period: { year: number; month: number };
  recaps: MonthlyRecapSummary[];
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(`${cleanBase}/monthly-recaps`, 'GET', undefined, token);
}

export async function fetchMonthlyRecap(
  baseUrl: string,
  year: number,
  month: number,
  token?: string
): Promise<{ success: boolean; recap: MonthlyRecapDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/monthly-recaps/${year}/${month}`,
    'GET',
    undefined,
    token
  );
}

export async function updateMonthlyRecap(
  baseUrl: string,
  year: number,
  month: number,
  payload: MonthlyRecapUpdatePayload,
  token?: string
): Promise<{ success: boolean; recap: MonthlyRecapDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/monthly-recaps/${year}/${month}`,
    'PATCH',
    payload,
    token
  );
}

export async function addMonthlyRecapItem(
  baseUrl: string,
  year: number,
  month: number,
  payload: { section: MonthlyRecapCustomSection; title?: string; body?: string },
  token?: string
): Promise<{ success: boolean; recap: MonthlyRecapDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/monthly-recaps/${year}/${month}/items`,
    'POST',
    payload,
    token
  );
}

export async function updateMonthlyRecapItem(
  baseUrl: string,
  year: number,
  month: number,
  itemId: string,
  payload: { section: MonthlyRecapCustomSection; title?: string; body?: string },
  token?: string
): Promise<{ success: boolean; recap: MonthlyRecapDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/monthly-recaps/${year}/${month}/items/${encodeURIComponent(itemId)}`,
    'PATCH',
    payload,
    token
  );
}

export async function removeMonthlyRecapItem(
  baseUrl: string,
  year: number,
  month: number,
  itemId: string,
  token?: string
): Promise<{ success: boolean; recap: MonthlyRecapDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/monthly-recaps/${year}/${month}/items/${encodeURIComponent(itemId)}`,
    'DELETE',
    undefined,
    token
  );
}

export async function publishMonthlyRecap(
  baseUrl: string,
  year: number,
  month: number,
  color = '#deb553',
  token?: string
): Promise<{
  success: boolean;
  announcement_id: number;
  posted_to_discord: boolean;
  discord_jump_url: string | null;
  recap: MonthlyRecapDetail;
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/monthly-recaps/${year}/${month}/publish`,
    'POST',
    { color },
    token
  );
}
