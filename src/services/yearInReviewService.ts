import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export type YearInReviewSectionKey =
  | 'teaser_video'
  | 'servers'
  | 'tempo'
  | 'combat'
  | 'airframes'
  | 'taxpayer_bill'
  | 'refueling'
  | 'lso_rso'
  | 'superlatives'
  | 'squadrons'
  | 'taskforce'
  | 'council_highlights'
  | 'gallery';

export type YearInReviewPhotoSection =
  | 'gallery'
  | 'teaser_video'
  | 'servers'
  | 'tempo'
  | 'combat'
  | 'airframes'
  | 'refueling'
  | 'lso_rso'
  | 'superlatives'
  | 'taskforce';

export interface YearInReviewTeaserVideo {
  title: string;
  subtitle?: string | null;
  video_url: string;
  poster_url?: string | null;
  caption?: string | null;
  placement: 'after_cover' | 'before_archive';
}

export type YearInReviewNoteSection =
  | 'general'
  | 'servers'
  | 'tempo'
  | 'combat'
  | 'airframes'
  | 'refueling'
  | 'lso_rso'
  | 'superlatives'
  | 'squadrons'
  | 'taskforce';

export interface YearInReviewVisibilitySummary {
  has_visible: boolean;
  visible_years: number[];
  active_year: number | null;
  can_view: boolean;
  can_edit: boolean;
  can_toggle_visibility: boolean;
}

export interface YearInReviewListItem {
  id: number;
  year: number;
  is_visible: boolean;
  title: string;
  subtitle: string;
  notes_count: number;
  photos_count: number;
  announcement_id: number | null;
  announcement_discord_jump_url: string | null;
  announced_at: string | null;
  announced_by_name: string | null;
  updated_at: string | null;
}

export interface YearInReviewNote {
  id: string;
  section: YearInReviewNoteSection;
  title: string;
  body: string;
  image_url?: string | null;
  author_id: number;
  author_name: string;
  created_at: string;
}

export interface YearInReviewPhoto {
  id: string;
  section: YearInReviewPhotoSection;
  image_url: string;
  title: string;
  caption?: string | null;
  credit?: string | null;
  theatre?: string | null;
  author_id: number;
  author_name: string;
  created_at: string;
}

export interface YearInReviewAvailableHeroImage {
  id: number;
  title: string;
  credit: string;
  theatre: string | null;
  image_url: string;
  in_year: boolean;
}

export interface YearInReviewServerRow {
  server_name: string;
  total_sorties: number;
  total_takeoffs: number;
  total_landings: number;
  total_crashes: number;
  total_deaths: number;
  total_ejections: number;
  total_kills: number;
  total_refuelings: number;
  stops_with_lbs: number;
  refueling_lbs: number;
  unique_pilots: number;
  flight_hours: number;
}

export interface YearInReviewAirframeRow {
  slot: string;
  name: string;
  is_crew: boolean;
  sorties: number;
  flight_hours: number;
  kills: number;
  crashes: number;
  takeoffs: number;
  landings: number;
  unique_pilots: number;
  unit_cost_usd: number;
  loss_cost_usd: number;
}

export interface YearInReviewStats {
  year: number;
  generated_at: string;
  dcs_available: boolean;
  summary: {
    total_sorties: number;
    total_takeoffs: number;
    total_landings: number;
    total_crashes: number;
    total_deaths: number;
    total_ejections: number;
    total_kills: number;
    total_teamkills: number;
    pvp_kills: number;
    total_refuelings: number;
    stops_with_lbs: number;
    refueling_lbs: number;
    earliest_lbs_date: string | null;
    flight_hours: number;
    unique_pilots: number;
    total_shots: number;
  };
  servers: YearInReviewServerRow[];
  combat: {
    kills_ground: number;
    kills_sams: number;
    kills_planes: number;
    kills_helicopters: number;
    kills_ships: number;
    pvp_kills: number;
    teamkills: number;
    ejections: number;
    crashes: number;
    deaths: number;
    takeoffs: number;
    landings: number;
    total_shots: number;
    nemesis: Array<{ unit: string; weapon: string; kills: number }>;
    weapons: Array<{ weapon: string; raw_weapon: string; shots: number; kills: number }>;
  };
  tempo: {
    monthly: Array<{
      month: number;
      label: string;
      sorties: number;
      flight_hours: number;
      unique_pilots: number;
      kills: number;
      takeoffs: number;
    }>;
    peak_month: {
      month: number;
      label: string;
      sorties: number;
      flight_hours: number;
      unique_pilots: number;
      kills: number;
      takeoffs: number;
    } | null;
    busiest_days: Array<{
      date: string;
      date_label: string;
      unique_pilots: number;
      sorties: number;
      flight_hours: number;
    }>;
    day_of_week: Array<{
      dow: number;
      label: string;
      sorties: number;
      flight_hours: number;
    }>;
    utc_hours: Array<{
      hour: number;
      label: string;
      sorties: number;
    }>;
    peak_utc_hour: { hour: number; label: string; sorties: number } | null;
    peak_concurrent_players: number;
  };
  theatres: Array<{
    raw_name: string;
    name: string;
    sorties: number;
    flight_hours: number;
    unique_pilots: number;
    kills: number;
  }>;
  airframes: {
    by_hours: YearInReviewAirframeRow[];
    by_sorties: YearInReviewAirframeRow[];
    by_kills: YearInReviewAirframeRow[];
  };
  taxpayer_bill: {
    total_cost_usd: number;
    total_aircraft_crashes: number;
    top_losses: YearInReviewAirframeRow[];
  };
  refueling: {
    total_stops: number;
    stops_with_lbs: number;
    total_lbs: number;
    earliest_lbs_date: string | null;
    tankers: Array<{
      tanker: string;
      refuel_stops: number;
      total_lbs: number;
      max_single_lbs: number;
    }>;
    biggest_transfer: {
      pilot_name: string;
      airframe: string;
      tanker: string;
      server_name: string;
      lbs: number;
      secs: number;
      date_label: string;
    } | null;
    top_pilots: Array<{
      pilot_name: string;
      refuel_stops: number;
      total_lbs: number;
    }>;
  };
  superlatives: Array<{
    title: string;
    badge: string;
    pilot_name: string;
    value: string;
    detail: string;
    accent: 'amber' | 'cyan' | 'red' | 'emerald';
  }>;
  squadrons: Array<{
    name: string;
    abbreviation: string;
    nickname: string | null;
    is_opfor: boolean;
    image_url: string | null;
    active_pilots: number;
    flight_hours: number;
    sorties: number;
    kills: number;
    landings: number;
  }>;
  lso: {
    total_passes: number;
    avg_score: number;
    wires: Record<'1' | '2' | '3' | '4' | 'none', number>;
    flight_rules: Array<{ label: string; count: number }>;
    top_pilots: Array<{ pilot_name: string; passes: number; avg_score: number }>;
    top_volume: { pilot_name: string; passes: number; avg_score: number } | null;
  };
  rso: {
    total_passes: number;
    avg_score: number;
    flight_rules: Array<{ label: string; count: number }>;
    airfields: Array<{ name: string; count: number }>;
    top_pilots: Array<{ pilot_name: string; passes: number; avg_score: number }>;
  };
  taskforce: {
    enlistments: number;
    promotions: number;
    awards_issued: number;
    top_awards: Array<{ name: string; count: number }>;
    certs_issued: number;
    top_certs: Array<{ name: string; count: number }>;
    op_sorties: number;
    training_sorties: number;
    missions_completed: number;
    flight_plans: number;
    logistics_deliveries: number;
    campaigns: Array<{
      name: string;
      status: string;
      era: string | null;
      started_label: string | null;
      ended_label: string | null;
    }>;
  };
  hero_gallery: Array<{
    title: string;
    credit: string;
    theatre: string | null;
    caption: string | null;
    image_url: string;
    approved_label: string | null;
  }>;
}

export interface YearInReviewDetail {
  id: number;
  year: number;
  is_visible: boolean;
  title: string;
  subtitle: string;
  intro_markdown: string;
  outro_markdown: string;
  teaser_video: YearInReviewTeaserVideo | null;
  section_settings: Record<YearInReviewSectionKey, boolean>;
  custom_notes: YearInReviewNote[];
  custom_photos: YearInReviewPhoto[];
  featured_hero_image_id: number | null;
  featured_hero_image_url: string | null;
  announcement_id: number | null;
  announcement_discord_jump_url: string | null;
  announced_at: string | null;
  announced_by_name: string | null;
  updated_at: string | null;
  stats: YearInReviewStats;
  available_hero_images?: YearInReviewAvailableHeroImage[];
}

export async function fetchYearInReviewIndex(
  baseUrl: string,
  token?: string
): Promise<{
  success: boolean;
  default_year: number;
  visibility: YearInReviewVisibilitySummary;
  reviews: YearInReviewListItem[];
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(`${cleanBase}/year-in-review`, 'GET', undefined, token);
}

export async function fetchYearInReview(
  baseUrl: string,
  year: number,
  token?: string
): Promise<{
  success: boolean;
  review: YearInReviewDetail;
  visibility: YearInReviewVisibilitySummary;
  permissions: { can_edit: boolean; can_toggle_visibility: boolean };
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}`,
    'GET',
    undefined,
    token
  );
}

export async function updateYearInReview(
  baseUrl: string,
  year: number,
  patch: {
    title?: string;
    subtitle?: string | null;
    intro_markdown?: string | null;
    outro_markdown?: string | null;
    teaser_video?: YearInReviewTeaserVideo | null;
    section_settings?: Partial<Record<YearInReviewSectionKey, boolean>>;
    featured_hero_image_id?: number | null;
  },
  token?: string
): Promise<{ success: boolean; review: YearInReviewDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}`,
    'PATCH',
    patch,
    token
  );
}

export async function setYearInReviewVisibility(
  baseUrl: string,
  year: number,
  isVisible: boolean,
  token?: string
): Promise<{
  success: boolean;
  year: number;
  is_visible: boolean;
  visibility: YearInReviewVisibilitySummary;
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/visibility`,
    'PATCH',
    { is_visible: isVisible },
    token
  );
}

export async function addYearInReviewNote(
  baseUrl: string,
  year: number,
  payload: {
    section: YearInReviewNoteSection;
    title?: string;
    body?: string;
    image_url?: string | null;
  },
  token?: string
): Promise<{ success: boolean; review: YearInReviewDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/notes`,
    'POST',
    payload,
    token
  );
}

export async function removeYearInReviewNote(
  baseUrl: string,
  year: number,
  noteId: string,
  token?: string
): Promise<{ success: boolean; review: YearInReviewDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/notes/${encodeURIComponent(noteId)}`,
    'DELETE',
    undefined,
    token
  );
}

export async function addYearInReviewPhoto(
  baseUrl: string,
  year: number,
  payload: {
    section?: YearInReviewPhotoSection;
    image_url: string;
    title: string;
    caption?: string;
    credit?: string;
    theatre?: string;
  },
  token?: string
): Promise<{ success: boolean; review: YearInReviewDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/photos`,
    'POST',
    payload,
    token
  );
}

export async function addYearInReviewPhotosBatch(
  baseUrl: string,
  year: number,
  payload: {
    section?: YearInReviewPhotoSection;
    photos: Array<{
      section?: YearInReviewPhotoSection;
      image_url: string;
      title: string;
      caption?: string;
      credit?: string;
      theatre?: string;
    }>;
  },
  token?: string
): Promise<{ success: boolean; added_count: number; review: YearInReviewDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/photos/batch`,
    'POST',
    payload,
    token
  );
}

export async function updateYearInReviewPhoto(
  baseUrl: string,
  year: number,
  photoId: string,
  patch: {
    section?: YearInReviewPhotoSection;
    title?: string;
    caption?: string | null;
    credit?: string | null;
    theatre?: string | null;
  },
  token?: string
): Promise<{ success: boolean; review: YearInReviewDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/photos/${encodeURIComponent(photoId)}`,
    'PATCH',
    patch,
    token
  );
}

export async function removeYearInReviewPhoto(
  baseUrl: string,
  year: number,
  photoId: string,
  token?: string
): Promise<{ success: boolean; review: YearInReviewDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/photos/${encodeURIComponent(photoId)}`,
    'DELETE',
    undefined,
    token
  );
}

export async function announceYearInReview(
  baseUrl: string,
  year: number,
  payload: { message?: string; color?: string },
  token?: string
): Promise<{
  success: boolean;
  announcement_id: number;
  posted_to_discord: boolean;
  discord_jump_url: string | null;
  review: YearInReviewDetail;
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/year-in-review/${year}/announce`,
    'POST',
    payload,
    token
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadYearInReviewMedia(
  baseUrl: string,
  file: File,
  token?: string
): Promise<{ url: string; kind: 'image' | 'video'; original_name: string }> {
  const dataUrl = await readFileAsDataUrl(file);
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const parsed = await sendPortalApiRequest<{
    success: boolean;
    media: { url: string; kind: 'image' | 'video'; original_name: string };
  }>(
    `${cleanBase}/media/upload`,
    'POST',
    {
      file_data_url: dataUrl,
      filename: file.name,
      scope: 'year_in_review',
    },
    token
  );
  return {
    url: parsed.media.url,
    kind: parsed.media.kind,
    original_name: parsed.media.original_name,
  };
}

export async function uploadYearInReviewImage(
  baseUrl: string,
  file: File,
  token?: string
): Promise<{ url: string; original_name: string }> {
  const uploaded = await uploadYearInReviewMedia(baseUrl, file, token);
  return {
    url: uploaded.url,
    original_name: uploaded.original_name,
  };
}

export type ResolvedVideoEmbed =
  | { kind: 'iframe'; embedUrl: string; provider: 'YouTube' | 'Vimeo' }
  | { kind: 'video'; src: string; provider: 'Direct Video' }
  | null;

export function resolveVideoEmbed(rawUrl?: string | null): ResolvedVideoEmbed {
  const url = (rawUrl || '').trim();
  if (!url) return null;
  if (!/^https?:\/\//i.test(url)) return null;

  const ytMatch = url.match(
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?/ ]{11})/i
  );
  if (ytMatch?.[1]) {
    return {
      kind: 'iframe',
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0&modestbranding=1`,
      provider: 'YouTube',
    };
  }

  const vimeoMatch = url.match(/(?:vimeo\.com\/(?:video\/)?)(\d{6,12})/i);
  if (vimeoMatch?.[1]) {
    return {
      kind: 'iframe',
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
      provider: 'Vimeo',
    };
  }

  return {
    kind: 'video',
    src: url,
    provider: 'Direct Video',
  };
}
