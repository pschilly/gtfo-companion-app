import type { FlightPlanDetail } from '../../../../types';

/** Option values are the list positions stored in the DCS AH-64D DTC, not the displayed numbers. */
export interface Ah64MapPoint {
  lat: number;
  lng: number;
}

export interface Ah64Line {
  type: number;
  text: string;
  name: string;
  points: Ah64MapPoint[];
}

export interface Ah64Area {
  name: string;
  points: Ah64MapPoint[];
}

export interface Ah64Net {
  unit_id?: string;
  callsign?: string;
  primary?: number;
  dlnet?: boolean;
}

export type Ah64SeatSettings = Record<string, number | boolean>;

export interface Ah64IffMode {
  Enable?: boolean;
  Code?: string | number;
  FlightID?: string;
  Address?: string;
}

export type Ah64IffModeKey = 'Mode1' | 'Mode2' | 'Mode3A' | 'Mode4' | 'ModeC' | 'ModeS';

export interface Ah64Message {
  /** 0 is a custom message, 1 to 10 are the standard DCS messages. */
  option: number;
  title?: string;
  lines?: string[];
}

export interface Ah64AdfPreset {
  id: string;
  freq: number;
}

export interface Ah64Settings {
  /** Flight plan exported into the cartridge's Mission 2 navigation database. */
  mission_2_plan_id: number | null;
  front_line: boolean;
  route_names: Record<string, string>;
  lines: Ah64Line[];
  areas: Ah64Area[];
  pfz: Ah64Area[];
  nfz: Ah64Area[];
  laser: { codes: Record<string, string>; devices: Record<string, number> };
  weapon: {
    channels: Record<string, number>;
    selected: Record<string, number>;
    plt: Ah64SeatSettings;
    cpg: Ah64SeatSettings;
  };
  ase: {
    enabled: boolean;
    chaff: Record<string, number>;
    flares: Record<string, number>;
    settings: Record<string, number>;
  };
  nets: Record<string, Ah64Net>;
  iff: Partial<Record<Ah64IffModeKey, Ah64IffMode>>;
  perf: Record<string, number | boolean>;
  messages: Record<string, Ah64Message>;
  adf: Record<string, Ah64AdfPreset>;
  /** `order` lists only the threats moved to the top. The rest follow in the DCS default order. */
  rlwr: { order: string[]; display: Record<string, boolean> };
}

export type Ah64AreaGroup = 'areas' | 'pfz' | 'nfz';

export interface Ah64PointType {
  id: number;
  code: string;
  label: string;
}

export const AH64_MAX_LINES = 15;
export const AH64_MAX_FRONT_LINES = 5;
export const AH64_MAX_SHAPE_POINTS = 4;
export const AH64_MAX_ROUTES = 10;
export const AH64_DEFAULT_ROUTE_POINT_TYPE = 6;
export const AH64_DEFAULT_TARGET_TYPE = 1;
export const AH64_PHASE_LINE_TYPE = 7;
export const AH64_NO_MISSILE_CHANNEL = 5;

export const AH64_ROUTE_NAMES = [
  'ALPHA',
  'BRAVO',
  'DELTA',
  'ECHO',
  'HOTEL',
  'INDIA',
  'LIMA',
  'OSCAR',
  'ROMEO',
  'TANGO',
];

export const AH64_LINE_TYPES: Record<number, { code: string; label: string; color: string }> = {
  1: { code: 'BL', label: 'Boundary line', color: '#22c55e' },
  2: { code: 'FEBA', label: 'Forward edge of battle area', color: '#f5f5f4' },
  3: { code: 'FLET', label: 'Forward line of enemy troops', color: '#ef4444' },
  4: { code: 'FLOT', label: 'Forward line of own troops', color: '#38bdf8' },
  5: { code: 'FSCL', label: 'Fire support coordination line', color: '#f5f5f4' },
  6: { code: 'LD', label: 'Line of departure', color: '#22c55e' },
  7: { code: 'PL', label: 'Phase line', color: '#22c55e' },
};

export const AH64_AREA_GROUPS: Record<
  Ah64AreaGroup,
  { code: string; title: string; item: string; max: number; color: string; description: string }
> = {
  areas: {
    code: 'EA',
    title: 'Engagement Areas',
    item: 'Engagement area',
    max: 12,
    color: '#f59e0b',
    description: 'Four-corner areas shown on the TSD.',
  },
  pfz: {
    code: 'PFZ',
    title: 'Priority Fire Zones',
    item: 'Priority fire zone',
    max: 8,
    color: '#22c55e',
    description: 'Targets inside these zones are engaged first.',
  },
  nfz: {
    code: 'NFZ',
    title: 'No Fire Zones',
    item: 'No fire zone',
    max: 8,
    color: '#ef4444',
    description: 'Targets inside these zones are not prioritized for engagement.',
  },
};

export const AH64_LASER_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'Q', 'R',
];

export const AH64_DEFAULT_LASER_CODES: Record<string, string> = {
  A: '1688',
  B: '2111',
  C: '4121',
  D: '4311',
  E: '4511',
  F: '4711',
  G: '5111',
  H: '5311',
  J: '5511',
  K: '5711',
  L: '1621',
  M: '1111',
  N: '1732',
  P: '1777',
  Q: '1782',
  R: '1788',
};

export const AH64_IFF_DEFAULTS: Record<Ah64IffModeKey, Ah64IffMode> = {
  Mode1: { Enable: false, Code: '00' },
  Mode2: { Enable: false, Code: '0000' },
  Mode3A: { Enable: true, Code: '0000' },
  Mode4: { Enable: true, Code: 0 },
  ModeC: { Enable: true },
  ModeS: { Enable: false, FlightID: 'ENFLD 11', Address: '00000000' },
};

/** Default, lowest and highest value of each performance field. */
export const AH64_PERFORMANCE_FIELDS: Record<string, { value: number; min: number; max: number }> = {
  PLAN_PA: { value: 0, min: -2300, max: 20000 },
  PLAN_FAT: { value: 20, min: -60, max: 60 },
  PLAN_GWT: { value: 16500, min: 10000, max: 25000 },
  MAX_PA: { value: 0, min: -2300, max: 20000 },
  MAX_FAT: { value: 20, min: -60, max: 60 },
  MAX_GWT: { value: 16500, min: 10000, max: 25000 },
};

export const AH64_ADF_FREQUENCY = { value: 100, min: 100, max: 2199.5 };

export const AH64_DEFAULTS = {
  devices: { LRFD_Code: 1, LST_Code: 1, LRFD_Mode: 1 } as Record<string, number>,
  channels: { Ch1: 1, Ch2: 2, Ch3: 3, Ch4: 4 } as Record<string, number>,
  selected: { Priority: 1, Alternate: 2 } as Record<string, number>,
  plt: {
    GunMode: 1,
    GunBurstLimit: 1,
    RocketSalvoQuantity: 1,
    ManualRange: 1500,
    ACQ_Selection: 5,
    ACQ_Cueing: true,
  } as Ah64SeatSettings,
  cpg: {
    GunMode: 1,
    GunBurstLimit: 2,
    RocketSalvoQuantity: 2,
    ManualRange: 3000,
    ACQ_Selection: 4,
  } as Ah64SeatSettings,
  chaff: { BurstCount: 2, BurstInterval: 1, SalvoCount: 1, SalvoInterval: 1 } as Record<string, number>,
  flares: {
    BurstCount: 2,
    BurstInterval: 1,
    SalvoCount: 1,
    SalvoInterval: 1,
    ProgramDelay: 4,
  } as Record<string, number>,
  ase: { ChaffMode: 1, RLWRMode: 1, PLT_Autopage: 2, CPG_Autopage: 2 } as Record<string, number>,
};

export const AH64_PRIMARY_RADIOS = ['None', 'VHF', 'UHF', 'FM1', 'FM2'];
export const AH64_ENCRYPTION_OPTIONS = ['Plain', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6'];

export function isValidLaserCode(code: string): boolean {
  return /^[1245][1-7][1-8][1-8]$/.test(code);
}

/** Matches the characters DCS accepts in cockpit text fields. */
export function cleanAh64Text(value: string, maxLength: number, allowSpaces = true): string {
  return value
    .toUpperCase()
    .replace(allowSpaces ? /[^A-Z0-9 ]/g : /[^A-Z0-9]/g, '')
    .slice(0, maxLength);
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}

function asPoints(value: unknown): Ah64MapPoint[] {
  return Array.isArray(value)
    ? value
        .map((p) => ({ lat: Number(p?.lat), lng: Number(p?.lng) }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
    : [];
}

function asAreas(value: unknown): Ah64Area[] {
  return Array.isArray(value)
    ? value.map((a) => ({ name: String(a?.name ?? ''), points: asPoints(a?.points) }))
    : [];
}

/** Fill in every group, including the empty PHP arrays the API returns in place of empty objects. */
export function getAh64Settings(plan: FlightPlanDetail | null): Ah64Settings {
  const raw = asRecord(plan?.ah64_settings);
  const laser = asRecord(raw.laser);
  const weapon = asRecord(raw.weapon);
  const ase = asRecord(raw.ase);
  const rlwr = asRecord(raw.rlwr);
  return {
    mission_2_plan_id: Number(raw.mission_2_plan_id) || null,
    front_line: raw.front_line !== false,
    route_names: asRecord(raw.route_names),
    lines: Array.isArray(raw.lines)
      ? raw.lines.map((l) => ({
          type: AH64_LINE_TYPES[Number(l?.type)] ? Number(l.type) : AH64_PHASE_LINE_TYPE,
          text: String(l?.text ?? ''),
          name: String(l?.name ?? ''),
          points: asPoints(l?.points),
        }))
      : [],
    areas: asAreas(raw.areas),
    pfz: asAreas(raw.pfz),
    nfz: asAreas(raw.nfz),
    laser: { codes: asRecord(laser.codes), devices: asRecord(laser.devices) },
    weapon: {
      channels: asRecord(weapon.channels),
      selected: asRecord(weapon.selected),
      plt: asRecord(weapon.plt),
      cpg: asRecord(weapon.cpg),
    },
    ase: {
      enabled: ase.enabled === true,
      chaff: asRecord(ase.chaff),
      flares: asRecord(ase.flares),
      settings: asRecord(ase.settings),
    },
    nets: asRecord(raw.nets),
    iff: asRecord(raw.iff),
    perf: asRecord(raw.perf),
    messages: asRecord(raw.messages),
    adf: asRecord(raw.adf),
    rlwr: {
      order: Array.isArray(rlwr.order) ? rlwr.order.map(String) : [],
      display: asRecord(rlwr.display),
    },
  };
}

export function updateAh64Settings(
  plan: FlightPlanDetail,
  update: (settings: Ah64Settings) => Ah64Settings
): FlightPlanDetail {
  return { ...plan, ah64_settings: update(getAh64Settings(plan)) };
}

/** Change the points of one drawn line or area. Returns the plan unchanged when it no longer exists. */
export function updateAh64ShapePoints(
  plan: FlightPlanDetail,
  group: 'lines' | Ah64AreaGroup,
  index: number,
  update: (points: Ah64MapPoint[]) => Ah64MapPoint[]
): FlightPlanDetail {
  return updateAh64Settings(plan, (settings) => ({
    ...settings,
    [group]: (settings[group] as Array<Ah64Line | Ah64Area>).map((shape, i) =>
      i === index ? { ...shape, points: update(shape.points) } : shape
    ),
  }));
}

export function getAh64RouteName(settings: Ah64Settings, sequence: number): string {
  return settings.route_names[String(sequence)] || AH64_ROUTE_NAMES[sequence - 1] || `RTE ${sequence}`;
}

/**
 * Reduce an outline to four corners by repeatedly dropping the corner that changes its area least.
 * A triangle gains the midpoint of its longest side. Returns null when there is no area to outline.
 */
export function reduceToFourCorners(outline: Ah64MapPoint[]): Ah64MapPoint[] | null {
  const points = outline.map((p) => ({ lat: p.lat, lng: p.lng }));
  const last = points[points.length - 1];
  if (points.length > 1 && points[0].lat === last.lat && points[0].lng === last.lng) points.pop();
  if (points.length < 3) return null;

  const lngScale = Math.cos((points[0].lat * Math.PI) / 180);
  const at = (i: number) => points[(i + points.length) % points.length];
  const sideLength = (i: number) =>
    Math.hypot(at(i + 1).lat - at(i).lat, (at(i + 1).lng - at(i).lng) * lngScale);
  const cornerArea = (i: number) =>
    Math.abs(
      (at(i).lng - at(i - 1).lng) * (at(i + 1).lat - at(i - 1).lat) -
        (at(i + 1).lng - at(i - 1).lng) * (at(i).lat - at(i - 1).lat)
    );
  const indexOfBest = (score: (i: number) => number) =>
    points.reduce((best, _, i) => (score(i) < score(best) ? i : best), 0);

  if (points.length === 3) {
    const side = indexOfBest((i) => -sideLength(i));
    const a = at(side);
    const b = at(side + 1);
    points.splice(side + 1, 0, { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 });
  }
  while (points.length > AH64_MAX_SHAPE_POINTS) {
    points.splice(indexOfBest(cornerArea), 1);
  }
  return points;
}

export const AH64_ROUTE_POINT_GROUPS: Array<{ label: string; types: Ah64PointType[] }> = [
  {
    label: 'Waypoints',
    types: [
      { id: 6, code: 'WP', label: 'Waypoint' },
      { id: 2, code: 'CC', label: 'Communications Checkpoint' },
      { id: 1, code: 'LZ', label: 'Landing Zone' },
      { id: 3, code: 'PP', label: 'Passage Point' },
      { id: 4, code: 'RP', label: 'Release Point' },
      { id: 5, code: 'SP', label: 'Start Point' },
    ],
  },
  {
    label: 'Hazards',
    types: [
      { id: 7, code: 'TO', label: 'Tower, Over 1000\'' },
      { id: 8, code: 'TU', label: 'Tower, Under 1000\'' },
      { id: 9, code: 'WL', label: 'Wires, Power' },
      { id: 10, code: 'WS', label: 'Wires, Telephone/Electric' },
    ],
  },
  {
    label: 'Control measures',
    types: [
      { id: 58, code: 'AP', label: 'Air Control Point' },
      { id: 62, code: 'AG', label: 'Airfield, General' },
      { id: 63, code: 'AI', label: 'Airfield, Instrumented' },
      { id: 64, code: 'AL', label: 'Airport, Lighted' },
      { id: 66, code: 'F1', label: 'Artillery Firing Point 1' },
      { id: 67, code: 'F2', label: 'Artillery Firing Point 2' },
      { id: 57, code: 'AA', label: 'Assembly Area' },
      { id: 73, code: 'BN', label: 'Battalion' },
      { id: 59, code: 'BP', label: 'Battle Position' },
      { id: 53, code: 'BR', label: 'Bridge/Gap' },
      { id: 72, code: 'BD', label: 'Brigade' },
      { id: 54, code: 'CP', label: 'Checkpoint' },
      { id: 74, code: 'CO', label: 'Company' },
      { id: 75, code: 'CR', label: 'Corps' },
      { id: 76, code: 'DI', label: 'Division' },
      { id: 69, code: 'FF', label: 'FARP, Fuel only' },
      { id: 70, code: 'FM', label: 'FARP, Ammo only' },
      { id: 68, code: 'FC', label: 'FARP, Fuel and Ammo' },
      { id: 60, code: 'FA', label: 'Forward Assembly Area' },
      { id: 65, code: 'GL', label: 'Ground Light/Small Town' },
      { id: 61, code: 'HA', label: 'Holding Area' },
      { id: 71, code: 'ID', label: 'Datalink Subscriber' },
      { id: 78, code: 'NB', label: 'NBC Area' },
      { id: 55, code: 'BE', label: 'NDB Symbol' },
      { id: 56, code: 'RH', label: 'Railhead' },
      { id: 77, code: 'GP', label: 'Regiment/Group' },
      { id: 79, code: 'US', label: 'U.S. Army' },
    ],
  },
  {
    label: 'Friendly units',
    types: [
      { id: 12, code: 'AD', label: 'Friendly Air Defense' },
      { id: 15, code: 'AS', label: 'Friendly Air Assault' },
      { id: 16, code: 'AV', label: 'Friendly Air Cavalry' },
      { id: 11, code: 'AB', label: 'Friendly Airborne' },
      { id: 14, code: 'AM', label: 'Friendly Armor' },
      { id: 17, code: 'CA', label: 'Friendly Armored Cavalry' },
      { id: 27, code: 'MA', label: 'Friendly Aviation Maintenance' },
      { id: 18, code: 'CF', label: 'Friendly Chemical' },
      { id: 19, code: 'DF', label: 'Friendly Decontamination' },
      { id: 20, code: 'EN', label: 'Friendly Engineers' },
      { id: 25, code: 'FW', label: 'Friendly Electronic Warfare' },
      { id: 31, code: 'WF', label: 'Friendly Fixed Wing' },
      { id: 23, code: 'FL', label: 'Friendly Field Artillery' },
      { id: 13, code: 'AH', label: 'Friendly Attack Helicopter' },
      { id: 21, code: 'FG', label: 'Friendly Helicopter, General' },
      { id: 26, code: 'HO', label: 'Friendly Hospital' },
      { id: 22, code: 'FI', label: 'Friendly Infantry' },
      { id: 29, code: 'MI', label: 'Friendly Mechanized Infantry' },
      { id: 28, code: 'MD', label: 'Friendly Medical' },
      { id: 30, code: 'TF', label: 'Friendly Tactical Operations Center' },
      { id: 24, code: 'FU', label: 'Friendly Unit' },
    ],
  },
  {
    label: 'Enemy units',
    types: [
      { id: 44, code: 'ES', label: 'Enemy Air Assault' },
      { id: 47, code: 'EV', label: 'Enemy Air Cavalry' },
      { id: 37, code: 'ED', label: 'Enemy Air Defense' },
      { id: 35, code: 'EB', label: 'Enemy Airborne' },
      { id: 36, code: 'EC', label: 'Enemy Armored Cavalry' },
      { id: 34, code: 'AE', label: 'Enemy Armor' },
      { id: 50, code: 'ME', label: 'Enemy Aviation Maintenance' },
      { id: 32, code: 'CE', label: 'Enemy Chemical' },
      { id: 33, code: 'DE', label: 'Enemy Decontamination' },
      { id: 38, code: 'EE', label: 'Enemy Engineers' },
      { id: 52, code: 'WR', label: 'Enemy Electronic Warfare' },
      { id: 39, code: 'EF', label: 'Enemy Field Artillery' },
      { id: 51, code: 'WE', label: 'Enemy Fixed Wing' },
      { id: 42, code: 'EK', label: 'Enemy Attack Helicopter' },
      { id: 49, code: 'HG', label: 'Enemy Helicopter, General' },
      { id: 40, code: 'EH', label: 'Enemy Hospital' },
      { id: 41, code: 'EI', label: 'Enemy Infantry' },
      { id: 43, code: 'EM', label: 'Enemy Mechanized Infantry' },
      { id: 48, code: 'EX', label: 'Enemy Medical' },
      { id: 45, code: 'ET', label: 'Enemy Tactical Operations Center' },
      { id: 46, code: 'EU', label: 'Enemy Unit' },
    ],
  },
];

export const AH64_TARGET_TYPES: Ah64PointType[] = [
  { id: 1, code: 'TG', label: 'Target Point' },
  { id: 60, code: 'AX', label: 'AMX-13 Air Defense Gun' },
  { id: 22, code: 'AS', label: 'Aspide SAM System' },
  { id: 61, code: 'AD', label: 'Friendly Air Defense Unit' },
  { id: 56, code: 'GP', label: 'Gepard Air Defense Gun' },
  { id: 39, code: 'G1', label: 'Growth 1' },
  { id: 40, code: 'G2', label: 'Growth 2' },
  { id: 41, code: 'G3', label: 'Growth 3' },
  { id: 42, code: 'G4', label: 'Growth 4' },
  { id: 48, code: 'SD', label: 'Spada SAM System' },
  { id: 23, code: '83', label: 'M1983 Air Defense Gun' },
  { id: 33, code: 'U', label: 'Unknown Air Defense Unit' },
  { id: 20, code: 'S6', label: '2S6/SA-19 Air Defense Unit' },
  { id: 26, code: 'AA', label: 'Air Defense Gun' },
  { id: 2, code: 'GU', label: 'Generic Air Defense Unit' },
  { id: 58, code: 'MK', label: 'Marksman Air Defense Gun' },
  { id: 59, code: 'SB', label: 'Sabre Air Defense Gun' },
  { id: 31, code: 'GS', label: 'Self-Propelled Air Defense Gun' },
  { id: 30, code: 'GT', label: 'Towed Air Defense Gun' },
  { id: 21, code: 'ZU', label: 'ZSU-23-4 Air Defense Gun' },
  { id: 38, code: 'NV', label: 'Naval Air Defense System' },
  { id: 37, code: 'SR', label: 'Battlefield Surveillance Radar' },
  { id: 32, code: 'TR', label: 'Target Acquisition Radar' },
  { id: 36, code: '70', label: 'RBS-70 SAM System' },
  { id: 52, code: 'BP', label: 'Blowpipe SAM System' },
  { id: 49, code: 'BH', label: 'Bloodhound SAM System' },
  { id: 46, code: 'CH', label: 'Chapparal SAM System' },
  { id: 28, code: 'CT', label: 'Crotale SAM System' },
  { id: 27, code: 'C2', label: 'CSA-2/1/X SAM System' },
  { id: 24, code: 'HK', label: 'Hawk SAM System' },
  { id: 51, code: 'JA', label: 'Javelin SAM System' },
  { id: 43, code: 'PT', label: 'Patriot SAM System' },
  { id: 45, code: 'RE', label: 'Redeye SAM System' },
  { id: 29, code: 'RA', label: 'Rapier SAM System' },
  { id: 25, code: 'RO', label: 'Roland SAM System' },
  { id: 3, code: '1', label: 'SA-1 SAM System' },
  { id: 4, code: '2', label: 'SA-2 SAM System' },
  { id: 5, code: '3', label: 'SA-3 SAM System' },
  { id: 6, code: '4', label: 'SA-4 SAM System' },
  { id: 7, code: '5', label: 'SA-5 SAM System' },
  { id: 8, code: '6', label: 'SA-6 SAM System' },
  { id: 9, code: '7', label: 'SA-7 SAM System' },
  { id: 10, code: '8', label: 'SA-8 SAM System' },
  { id: 11, code: '9', label: 'SA-9 SAM System' },
  { id: 12, code: '10', label: 'SA-10 SAM System' },
  { id: 13, code: '11', label: 'SA-11 SAM System' },
  { id: 14, code: '12', label: 'SA-12 SAM System' },
  { id: 15, code: '13', label: 'SA-13 SAM System' },
  { id: 16, code: '14', label: 'SA-14 SAM System' },
  { id: 17, code: '15', label: 'SA-15 SAM System' },
  { id: 18, code: '16', label: 'SA-16 SAM System' },
  { id: 19, code: '17', label: 'SA-17 SAM System' },
  { id: 53, code: 'SM', label: 'SAMP SAM System' },
  { id: 54, code: 'SC', label: 'SATCP SAM System' },
  { id: 35, code: 'SP', label: 'Self-Propelled SAM System' },
  { id: 55, code: 'SH', label: 'Shahine/R440 SAM System' },
  { id: 50, code: 'SS', label: 'Starstreak SAM System' },
  { id: 47, code: 'TC', label: 'Tigercat SAM System' },
  { id: 44, code: 'ST', label: 'Stinger SAM System' },
  { id: 34, code: 'SA', label: 'Towed SAM System' },
  { id: 57, code: 'VU', label: 'Vulcan Air Defense Gun' },
];
