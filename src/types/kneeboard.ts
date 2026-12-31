import type { RouteScreenshotChunk } from '../views/campaigns/map/mapScreenshot';

export type KneeboardTheme = 'light' | 'dark';

export interface KneeboardRouteMetrics {
  total_distance_nm: number;
  total_distance_km: number;
  avg_speed_kts: number;
  ete_formatted: string;
  max_altitude_ft: number;
  sequence_counts: Record<string, number>;
}

export interface KneeboardWaypoint {
  name?: string | null;
  display_name: string;
  lat: number;
  lng: number;
  alt?: number | string | null;
  speed?: number | string | null;
  tot?: string | number | null;
  mgrs?: string | null;
  remarks?: string | null;
  sequence?: number | string | null;
  resolved_sequence: number;
  is_divert: boolean;
  formatted_coord: string;
}

export interface KneeboardLantirnPoint {
  name?: string | null;
  display_name: string;
  lat: number;
  lng: number;
  alt?: number | string | null;
  mgrs?: string | null;
  remarks?: string | null;
  sequence?: number | string | null;
  resolved_sequence: number;
  formatted_coord: string;
}

export interface KneeboardTargetPoint {
  name?: string | null;
  display_name: string;
  lat: number;
  lng: number;
  ddm: string;
  mgrs?: string | null;
  elev?: number | null;
  drop_alt?: number | null;
  attack_heading?: number | null;
  weapon: string;
  station?: string | null;
  station_label: string;
  remarks?: string | null;
}

export interface KneeboardDivert {
  name?: string | null;
  code?: string | null;
  icao?: string | null;
  elevation?: number | string | null;
  alt?: number | string | null;
  tacan?: string | null;
  frequencies?: Array<string | { freq?: string; frequency?: string }>;
  runways?: Array<string | { name?: string; heading?: string }>;
  notes?: string | null;
  wp_number?: number | null;
}

export interface KneeboardStation {
  number: number | string;
  name?: string | null;
  short_name?: string | null;
  side?: string | null;
  type?: string | null;
  pylon_x?: number | null;
  pylon_y?: number | null;
  clsid?: string | null;
  store_name?: string | null;
  qty?: number;
  category?: string | null;
  is_clean?: boolean;
  stock_status?: {
    available?: boolean;
    quantity?: number | null;
    label?: string;
    badge?: string;
  };
}

export interface KneeboardDepartureWarehouse {
  resolved_airbase?: string | null;
  is_unlimited?: boolean;
  weapons?: Record<string, number>;
}

export interface KneeboardCommChannel {
  channel?: number | string;
  name?: string | null;
  frequency?: string | null;
  modulation?: string | null;
  band?: string | null;
  notes?: string | null;
  source?: string | null;
}

export interface KneeboardCommRadio {
  title: string;
  bands: string;
  preset_count: number;
  channels: KneeboardCommChannel[];
}

export interface KneeboardMidsSettings {
  mids_a_channel?: number | string | null;
  mids_a_name?: string | null;
  mids_a_notes?: string | null;
  mids_b_channel?: number | string | null;
  mids_b_name?: string | null;
  mids_b_notes?: string | null;
}

export interface KneeboardCmdsProgram {
  label?: string | null;
  priority?: number | null;
  chaff?: {
    quantity?: number;
    interval?: number;
    repeat?: number;
    burst_qty?: number;
    burst_interval?: number;
    salvo_qty?: number;
    salvo_interval?: number;
  };
  flare?: {
    quantity?: number;
    burst_qty?: number;
    burst_interval?: number;
    salvo_qty?: number;
    salvo_interval?: number;
  };
}

export interface KneeboardCmdsSettings {
  type?: string;
  bingo?: {
    ChaffNum?: number;
    FlaresNum?: number;
    FDBK?: boolean;
    REQCTR?: boolean;
  };
  delay_between_programs?: number | null;
  auto_programs?: Record<string, { program?: number; threshold?: number }>;
  programs?: Record<string, KneeboardCmdsProgram>;
}

export interface KneeboardRecoveryPatternStage {
  key?: string;
  name: string;
  track: string;
  alt: string;
  speed: string;
  config: string;
  action: string;
}

export interface KneeboardRecoveryPattern {
  airbase_name: string;
  icao?: string | null;
  elevation: number;
  tacan?: string | null;
  ils?: string | null;
  tower_freq?: string | null;
  runway: string;
  course: number;
  downwind_heading: number;
  turn_direction: string;
  initial_alt: number;
  break_alt: number;
  pattern_alt: number;
  base_alt: number;
  final_alt: number;
  initial_speed: number;
  break_speed: number;
  downwind_speed: number;
  base_speed: number;
  final_speed: number;
  stages: KneeboardRecoveryPatternStage[];
  diagram_base64?: string | null;
}

export interface KneeboardSupportAsset {
  title: string;
  type?: string | null;
  type_label?: string | null;
  aircraft_type?: string | null;
  frequency?: string | null;
  tacan?: string | null;
  altitude?: string | null;
  speed?: string | null;
  orbit?: string | null;
  description?: string | null;
  mgrs?: string | null;
  lat?: number | null;
  lng?: number | null;
  sam_name?: string | null;
  sam_rwr?: string | null;
  sam_range?: string | null;
  sam_alt_envelope?: string | null;
}

export interface KneeboardAtisRow {
  role?: string;
  label?: string;
  active_runways?: string[];
  wind_text?: string | null;
  qnh_inhg?: string | null;
  qnh_hpa?: string | null;
  qfe_inhg?: string | null;
  qfe_hpa?: string | null;
  temp_c?: string | null;
  vis_km?: string | null;
}

export interface KneeboardCloudLayer {
  code: string;
  name: string;
  base_ft?: number | null;
  tops_ft?: number | null;
  thickness_ft?: number | null;
}

export interface KneeboardWeatherData {
  flight_category?: string | null;
  data_source?: string | null;
  cloud_preset?: string | null;
  weather_name?: string | null;
  metar_source?: string | null;
  raw_metar?: string | null;
  departure_atis?: KneeboardAtisRow | null;
  destination_atis?: KneeboardAtisRow | null;
  surface_wind?: string | null;
  wind_2000?: string | null;
  wind_8000?: string | null;
  temp_c?: string | null;
  temp_f?: string | null;
  dew_c?: string | null;
  qnh_inhg?: string | null;
  qnh_hpa?: string | null;
  vis_km?: string | null;
  vis_sm?: string | null;
  vis_nm?: string | null;
  lowest_ceiling?: string | null;
  cloud_layers?: KneeboardCloudLayer[];
  precipitation?: string | null;
  fog_enabled?: boolean;
  fog_vis?: string | null;
  fog_thick?: string | null;
  dust_density?: string | null;
  turbulence?: string | null;
}

export interface KneeboardAirfieldChart {
  id: number;
  airbase_id: number;
  airbase_name?: string | null;
  airbase_icao?: string | null;
  type: 'ground' | 'departure' | 'arrival' | string;
  type_label: string;
  type_short: string;
  color: string;
  title: string;
  runway?: string | null;
  runways: string[];
  notes?: string | null;
  url?: string | null;
  role: 'departure' | 'arrival' | 'both' | string;
  role_label: string;
  mime_type: string;
  updated_at?: string | null;
  image_base64?: string | null;
  image_width?: number;
  image_height?: number;
}

export type KneeboardStandardPageScope = 'taskforce' | 'squadron' | 'airframe';

export interface KneeboardStandardPageUserRef {
  id: number;
  name?: string | null;
  callsign?: string | null;
}

export interface KneeboardStandardPage {
  id: number;
  scope_type: KneeboardStandardPageScope | string;
  squadron_id: number | null;
  airframe_id: number | null;
  scope_label: string;
  scope_short_label: string;
  title: string;
  page_type: 'content' | 'image' | string;
  sort_order: number;
  is_active: boolean;
  content_markdown?: string | null;
  content_json?: Record<string, unknown> | null;
  content_html?: string | null;
  url?: string | null;
  mime_type?: string | null;
  original_filename?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  image_base64?: string | null;
  created_by?: KneeboardStandardPageUserRef | null;
  updated_by?: KneeboardStandardPageUserRef | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface KneeboardDataPayload {
  callsign: string;
  identifier: string;
  campaign_name: string;
  theatre_name?: string | null;
  mission_name: string;
  squadron_name?: string | null;
  squadron_nickname?: string | null;
  airframe_name?: string | null;
  flight_rules: string;
  departure_airfield?: string | null;
  destination_airfield?: string | null;
  launch_time: string;
  mission_time: string;
  server_name?: string | null;
  coordinate_format: string;
  coord_label: string;
  formatted_fuel: string;
  loadout?: string | null;
  gun_loadout?: string | null;
  countermeasures_loadout?: string | null;
  description_html?: string | null;
  remarks_html?: string | null;
  route_metrics: KneeboardRouteMetrics;
  points: KneeboardWaypoint[];
  lantirn_points: KneeboardLantirnPoint[];
  target_points: KneeboardTargetPoint[];
  diverts: KneeboardDivert[];
  detailed_stations: KneeboardStation[];
  departure_warehouse: KneeboardDepartureWarehouse;
  radios: {
    comm1: KneeboardCommRadio;
    comm2: KneeboardCommRadio;
  };
  mids_settings?: KneeboardMidsSettings | null;
  cmds_settings?: KneeboardCmdsSettings | null;
  recovery_pattern?: KneeboardRecoveryPattern | null;
  support_assets: KneeboardSupportAsset[];
  detailed_weather: KneeboardWeatherData;
  weather?: string | null;
  airfield_charts: KneeboardAirfieldChart[];
  standard_pages?: KneeboardStandardPage[];
  is_f18: boolean;
  is_f16: boolean;
  is_f14: boolean;
  is_jf17: boolean;
  has_mids: boolean;
  has_cmds: boolean;
  logo_base64?: string | null;
  squadron_logo_base64?: string | null;
  loadout_image_base64?: string | null;
}

export type KneeboardPageKind =
  | 'summary'
  | 'route'
  | 'targets'
  | 'loadout'
  | 'cmds'
  | 'comm1'
  | 'comm2'
  | 'recovery'
  | 'support'
  | 'weather'
  | 'route_map'
  | 'chart'
  | 'standard';

export interface KneeboardPageDescriptor {
  id: string;
  kind: KneeboardPageKind;
  title: string;
  isChart?: boolean;
  isRouteMap?: boolean;
  routeChunkIndex?: number;
  routeSlice?: {
    start: number;
    end: number;
    part: number;
    totalParts: number;
  };
  chart?: KneeboardAirfieldChart;
  standardPage?: KneeboardStandardPage;
  routeMapChunk?: RouteScreenshotChunk;
}
