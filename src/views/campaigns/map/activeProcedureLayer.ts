import L from 'leaflet';
import { sanitizeCssColor } from '../../../utils/sanitizeHtml';
import {
  CampaignMapAirbase,
  CampaignMapProcedure,
  CampaignMapProcedureWaypoint,
} from '../../../types';
import {
  calculateBearingDegrees,
  calculateDistanceKm,
  calculateDistanceNm,
  computeDestinationPoint,
  formatCoordinateDdm,
  toMgrs,
  trueToMagnetic,
} from './geodesy';

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type CanonicalProcedureType =
  | 'departure'
  | 'arrival'
  | 'approach'
  | 'overhead_pattern';

export interface ProcedureTypeMeta {
  value: CanonicalProcedureType;
  label: string;
  shortLabel: string;
  defaultColor: string;
  dashArray: string;
}

export const PROCEDURE_TYPE_DEFAULTS: Record<CanonicalProcedureType, ProcedureTypeMeta> = {
  departure: {
    value: 'departure',
    label: 'Departure (SID)',
    shortLabel: 'SID',
    defaultColor: '#38bdf8',
    dashArray: '8, 6',
  },
  arrival: {
    value: 'arrival',
    label: 'Arrival (STAR)',
    shortLabel: 'STAR',
    defaultColor: '#06b6d4',
    dashArray: '12, 6',
  },
  approach: {
    value: 'approach',
    label: 'Instrument Approach (IAP)',
    shortLabel: 'IAP',
    defaultColor: '#10b981',
    dashArray: '4, 6',
  },
  overhead_pattern: {
    value: 'overhead_pattern',
    label: 'Overhead / Tactical Pattern',
    shortLabel: 'OVHD',
    defaultColor: '#a855f7',
    dashArray: '2, 6',
  },
};

export function normalizeProcedureType(raw?: string | null): CanonicalProcedureType {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'arrival' || clean === 'star') return 'arrival';
  if (clean === 'approach' || clean === 'iap') return 'approach';
  if (clean === 'overhead_pattern' || clean === 'overhead') return 'overhead_pattern';
  return 'departure';
}

export type OverheadStageKey = 'INITIAL' | 'BREAK' | 'DOWNWIND' | 'BASE' | 'FINAL';

export interface OverheadStageParams {
  alt: number | null;
  speed: number | null;
  remarks?: string | null;
}

export interface OverheadPatternDraftConfig {
  p0: { lat: number; lng: number };
  course: number;
  lengthNm: number;
  widthNm: number;
  turnDir: 'Left' | 'Right';
  stages: Record<OverheadStageKey, OverheadStageParams>;
}

export interface ProcedureEditorDraft {
  id: number | null;
  airbase_id: number | null;
  airbase_name: string;
  name: string;
  type: CanonicalProcedureType;
  runway: string;
  initial_altitude: number | null;
  color: string;
  description: string;
  is_active: boolean;
  fixes: CampaignMapProcedureWaypoint[];
  overhead: OverheadPatternDraftConfig;
}

export function createDefaultOverheadStages(
  initialAlt: number | null = 3000,
  fieldElevation: number | null = 0
): Record<OverheadStageKey, OverheadStageParams> {
  const fieldElev = typeof fieldElevation === 'number' && Number.isFinite(fieldElevation) ? fieldElevation : 0;
  return {
    INITIAL: { alt: initialAlt ?? 3000, speed: 250, remarks: null },
    BREAK: { alt: 1500, speed: 250, remarks: null },
    DOWNWIND: { alt: 1500, speed: 200, remarks: null },
    BASE: { alt: 1200, speed: 180, remarks: null },
    FINAL: { alt: fieldElev, speed: 140, remarks: null },
  };
}

export function parseRunwayCourse(runway?: string | null): number | null {
  const match = String(runway || '').match(/(\d{1,2})/);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  if (!Number.isFinite(num) || num < 1 || num > 36) return null;
  return (num * 10) % 360;
}

export function generateProcedureArcPoints(
  center: { lat: number; lng: number },
  radiusNm: number,
  startAngleDeg: number,
  endAngleDeg: number,
  isCounterClockwise: boolean,
  stepCount = 18
): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  let diff = endAngleDeg - startAngleDeg;
  if (isCounterClockwise) {
    while (diff > 0) diff -= 360;
  } else {
    while (diff < 0) diff += 360;
  }
  for (let i = 0; i <= stepCount; i++) {
    const fraction = i / stepCount;
    const angle = (startAngleDeg + diff * fraction + 360) % 360;
    const pt = computeDestinationPoint(center.lat, center.lng, angle, radiusNm);
    points.push([pt.lat, pt.lng]);
  }
  return points;
}

export interface OverheadPatternGeometry {
  circuitPts: Array<[number, number]>;
  p0: { lat: number; lng: number };
  p1: { lat: number; lng: number };
  p2: { lat: number; lng: number };
  p3: { lat: number; lng: number };
  initialIndex: number;
  breakIndex: number;
  downwindIndex: number;
  baseIndex: number;
  finalIndex: number;
  midInitial: { lat: number; lng: number };
  midDownwind: { lat: number; lng: number };
  rotateHandlePos: { lat: number; lng: number };
}

/**
 * Compute spherical racetrack geometry for an overhead pattern (matching legacy portal logic).
 */
export function computeOverheadPatternGeometry(
  p0: { lat: number; lng: number },
  course: number,
  lengthNm: number,
  widthNm: number,
  turnDir: 'Left' | 'Right'
): OverheadPatternGeometry {
  const safeLength = Math.max(0.5, Math.min(20, Number.isFinite(lengthNm) ? lengthNm : 3));
  const safeWidth = Math.max(0.3, Math.min(10, Number.isFinite(widthNm) ? widthNm : 1.5));
  const safeCourse = ((Math.round(course) % 360) + 360) % 360;
  const radiusNm = safeWidth / 2;

  const p1 = computeDestinationPoint(p0.lat, p0.lng, safeCourse, safeLength);
  let breakCenter: { lat: number; lng: number };
  let p2: { lat: number; lng: number };
  let baseCenter: { lat: number; lng: number };
  let p3: { lat: number; lng: number };
  let breakStartAngle: number;
  let breakEndAngle: number;
  let baseStartAngle: number;
  let baseEndAngle: number;
  let isCcw: boolean;

  if (turnDir === 'Left') {
    isCcw = true;
    const perpLeft = (safeCourse - 90 + 360) % 360;
    breakCenter = computeDestinationPoint(p1.lat, p1.lng, perpLeft, radiusNm);
    p2 = computeDestinationPoint(p1.lat, p1.lng, perpLeft, safeWidth);
    breakStartAngle = (safeCourse + 90) % 360;
    breakEndAngle = perpLeft;

    p3 = computeDestinationPoint(p2.lat, p2.lng, (safeCourse + 180) % 360, safeLength);

    baseCenter = computeDestinationPoint(p0.lat, p0.lng, perpLeft, radiusNm);
    baseStartAngle = perpLeft;
    baseEndAngle = (safeCourse + 90) % 360;
  } else {
    isCcw = false;
    const perpRight = (safeCourse + 90) % 360;
    breakCenter = computeDestinationPoint(p1.lat, p1.lng, perpRight, radiusNm);
    p2 = computeDestinationPoint(p1.lat, p1.lng, perpRight, safeWidth);
    breakStartAngle = (safeCourse - 90 + 360) % 360;
    breakEndAngle = perpRight;

    p3 = computeDestinationPoint(p2.lat, p2.lng, (safeCourse + 180) % 360, safeLength);

    baseCenter = computeDestinationPoint(p0.lat, p0.lng, perpRight, radiusNm);
    baseStartAngle = perpRight;
    baseEndAngle = (safeCourse - 90 + 360) % 360;
  }

  const circuitPts: Array<[number, number]> = [];
  circuitPts.push([p0.lat, p0.lng]); // 0: INITIAL
  circuitPts.push([p1.lat, p1.lng]); // 1: BREAK

  const breakArc = generateProcedureArcPoints(
    breakCenter,
    radiusNm,
    breakStartAngle,
    breakEndAngle,
    isCcw,
    18
  );
  for (let i = 1; i < breakArc.length - 1; i++) {
    circuitPts.push(breakArc[i]);
  }

  const downwindIndex = circuitPts.length;
  circuitPts.push([p2.lat, p2.lng]);
  const baseIndex = circuitPts.length;
  circuitPts.push([p3.lat, p3.lng]);

  const finalArc = generateProcedureArcPoints(
    baseCenter,
    radiusNm,
    baseStartAngle,
    baseEndAngle,
    isCcw,
    18
  );
  for (let i = 1; i < finalArc.length - 1; i++) {
    circuitPts.push(finalArc[i]);
  }

  const finalIndex = circuitPts.length;
  circuitPts.push([p0.lat, p0.lng]);

  return {
    circuitPts,
    p0,
    p1,
    p2,
    p3,
    initialIndex: 0,
    breakIndex: 1,
    downwindIndex,
    baseIndex,
    finalIndex,
    midInitial: { lat: (p0.lat + p1.lat) / 2, lng: (p0.lng + p1.lng) / 2 },
    midDownwind: { lat: (p2.lat + p3.lat) / 2, lng: (p2.lng + p3.lng) / 2 },
    rotateHandlePos: p1,
  };
}

/**
 * Convert an overhead pattern draft into canonical waypoints preserving CURVE vs FIX markers.
 */
export function buildOverheadPatternWaypoints(
  draft: ProcedureEditorDraft
): CampaignMapProcedureWaypoint[] {
  const { p0, course, lengthNm, widthNm, turnDir, stages } = draft.overhead;
  const geom = computeOverheadPatternGeometry(p0, course, lengthNm, widthNm, turnDir);
  const procName = draft.name.trim() || `${draft.airbase_name} Overhead`;

  return geom.circuitPts.map((pt, i) => {
    let stageKey: OverheadStageKey | null = null;
    if (i === geom.initialIndex) stageKey = 'INITIAL';
    else if (i === geom.breakIndex) stageKey = 'BREAK';
    else if (i === geom.downwindIndex) stageKey = 'DOWNWIND';
    else if (i === geom.baseIndex) stageKey = 'BASE';
    else if (i === geom.finalIndex) stageKey = 'FINAL';

    const stage = stageKey ? stages[stageKey] : null;
    const isKeyFix = stageKey !== null;

    return {
      name: stageKey || `PT ${i + 1}`,
      lat: Number(pt[0].toFixed(6)),
      lng: Number(pt[1].toFixed(6)),
      alt: isKeyFix ? stage?.alt ?? draft.initial_altitude ?? 1500 : draft.initial_altitude ?? 1500,
      speed: isKeyFix ? stage?.speed ?? 250 : 250,
      type: isKeyFix ? 'FIX' : 'CURVE',
      is_fix: isKeyFix,
      is_curve: !isKeyFix,
      remarks:
        stage?.remarks && stage.remarks.trim()
          ? stage.remarks.trim()
          : `${procName} (${turnDir} Turn)`,
    };
  });
}

/**
 * Recover editable overhead pattern geometry from a saved procedure.
 */
export function extractOverheadParamsFromProcedure(
  proc: CampaignMapProcedure,
  airbase?: CampaignMapAirbase | null
): OverheadPatternDraftConfig {
  const wps = Array.isArray(proc.waypoints) ? proc.waypoints : [];
  const hasRightTurn = wps.some((w) =>
    String(w.remarks || w.notes || '')
      .toLowerCase()
      .includes('right turn')
  );
  const turnDir: 'Left' | 'Right' = hasRightTurn ? 'Right' : 'Left';

  const findStage = (key: OverheadStageKey) =>
    wps.find((w) => String(w.name || '').trim().toUpperCase() === key);

  const p0Wp = findStage('INITIAL') || wps[0];
  const p1Wp = findStage('BREAK') || wps[1];
  const p2Wp = findStage('DOWNWIND');

  const p0 =
    p0Wp && Number.isFinite(Number(p0Wp.lat)) && Number.isFinite(Number(p0Wp.lng))
      ? { lat: Number(p0Wp.lat), lng: Number(p0Wp.lng) }
      : { lat: Number(airbase?.lat || 0), lng: Number(airbase?.lng || 0) };

  let course = parseRunwayCourse(proc.runway) ?? 90;
  let lengthNm = 3.0;
  let widthNm = 1.5;

  if (
    p0Wp &&
    p1Wp &&
    Number.isFinite(Number(p0Wp.lat)) &&
    Number.isFinite(Number(p0Wp.lng)) &&
    Number.isFinite(Number(p1Wp.lat)) &&
    Number.isFinite(Number(p1Wp.lng))
  ) {
    const d = calculateDistanceNm(Number(p0Wp.lat), Number(p0Wp.lng), Number(p1Wp.lat), Number(p1Wp.lng));
    if (d >= 0.4) {
      course = Math.round(
        calculateBearingDegrees(Number(p0Wp.lat), Number(p0Wp.lng), Number(p1Wp.lat), Number(p1Wp.lng))
      );
      lengthNm = Math.max(0.5, Math.min(20, Math.round(d * 10) / 10));
    }
  }

  if (
    p1Wp &&
    p2Wp &&
    Number.isFinite(Number(p1Wp.lat)) &&
    Number.isFinite(Number(p1Wp.lng)) &&
    Number.isFinite(Number(p2Wp.lat)) &&
    Number.isFinite(Number(p2Wp.lng))
  ) {
    const w = calculateDistanceNm(Number(p1Wp.lat), Number(p1Wp.lng), Number(p2Wp.lat), Number(p2Wp.lng));
    if (w >= 0.3 && w <= 10) {
      widthNm = Math.round(w * 10) / 10;
    }
  }

  const fieldElev = airbase?.elevation ?? 0;
  const initAlt = proc.initial_altitude !== null && proc.initial_altitude !== undefined
    ? Number(proc.initial_altitude)
    : 3000;
  const defaults = createDefaultOverheadStages(Number.isFinite(initAlt) ? initAlt : 3000, fieldElev);

  const stageKeys: OverheadStageKey[] = ['INITIAL', 'BREAK', 'DOWNWIND', 'BASE', 'FINAL'];
  const stages = { ...defaults };
  stageKeys.forEach((key) => {
    const wp = findStage(key);
    if (wp) {
      stages[key] = {
        alt:
          wp.alt !== undefined && wp.alt !== null && String(wp.alt) !== ''
            ? Number(wp.alt)
            : defaults[key].alt,
        speed:
          wp.speed !== undefined && wp.speed !== null && String(wp.speed) !== ''
            ? Number(wp.speed)
            : defaults[key].speed,
        remarks: wp.remarks ?? wp.notes ?? null,
      };
    }
  });

  return { p0, course, lengthNm, widthNm, turnDir, stages };
}

export function buildDraftFromProcedure(
  proc: CampaignMapProcedure,
  airbases: CampaignMapAirbase[]
): ProcedureEditorDraft {
  const matchedAirbase =
    airbases.find(
      (ab) =>
        (proc.airbase_id && ab.id === proc.airbase_id) ||
        (proc.airbase_name && ab.name.toLowerCase() === proc.airbase_name.toLowerCase())
    ) || null;
  const normType = normalizeProcedureType(proc.type);
  const typeMeta = PROCEDURE_TYPE_DEFAULTS[normType];
  const initAlt =
    proc.initial_altitude !== undefined && proc.initial_altitude !== null && String(proc.initial_altitude) !== ''
      ? Number(proc.initial_altitude)
      : matchedAirbase?.elevation ?? 3000;

  const cleanFixes =
    normType === 'overhead_pattern'
      ? []
      : (proc.waypoints || [])
          .filter((wp) => wp.type !== 'CURVE' && wp.is_curve !== true)
          .map((wp, idx) => ({
            name: wp.name || `FIX ${idx + 1}`,
            lat: Number(wp.lat),
            lng: Number(wp.lng),
            alt:
              wp.alt !== undefined && wp.alt !== null && String(wp.alt) !== ''
                ? Number(wp.alt)
                : null,
            speed:
              wp.speed !== undefined && wp.speed !== null && String(wp.speed) !== ''
                ? Number(wp.speed)
                : null,
            type: wp.type || 'FIX',
            is_fix: true,
            remarks: wp.remarks ?? wp.notes ?? null,
          }));

  return {
    id: proc.id,
    airbase_id: proc.airbase_id ?? matchedAirbase?.id ?? null,
    airbase_name: proc.airbase_name || matchedAirbase?.name || 'Airbase',
    name: proc.name || 'Procedure',
    type: normType,
    runway: proc.runway || '',
    initial_altitude: Number.isFinite(initAlt) ? initAlt : 3000,
    color: proc.color || typeMeta.defaultColor,
    description: proc.description || '',
    is_active: proc.is_active !== false,
    fixes: cleanFixes,
    overhead:
      normType === 'overhead_pattern'
        ? extractOverheadParamsFromProcedure(proc, matchedAirbase)
        : {
            p0: {
              lat: Number(matchedAirbase?.lat || 0),
              lng: Number(matchedAirbase?.lng || 0),
            },
            course: parseRunwayCourse(proc.runway) ?? 90,
            lengthNm: 3.0,
            widthNm: 1.5,
            turnDir: 'Left',
            stages: createDefaultOverheadStages(Number.isFinite(initAlt) ? initAlt : 3000, matchedAirbase?.elevation ?? 0),
          },
  };
}

export function buildNewProcedureDraft(
  airbase: CampaignMapAirbase | null,
  fallbackCenter: { lat: number; lng: number },
  type: CanonicalProcedureType = 'departure'
): ProcedureEditorDraft {
  const typeMeta = PROCEDURE_TYPE_DEFAULTS[type];
  const prefix = (airbase?.code || airbase?.icao || airbase?.name || 'PROC')
    .replace(/\s+/g, '')
    .substring(0, 5)
    .toUpperCase();
  const baseElev = airbase?.elevation ?? 3000;
  const initAlt = type === 'overhead_pattern' ? 3000 : Math.max(baseElev, 3000);
  const p0 =
    airbase && Number.isFinite(airbase.lat) && Number.isFinite(airbase.lng) && (airbase.lat !== 0 || airbase.lng !== 0)
      ? { lat: airbase.lat, lng: airbase.lng }
      : { lat: fallbackCenter.lat, lng: fallbackCenter.lng };

  return {
    id: null,
    airbase_id: airbase?.id ?? null,
    airbase_name: airbase?.name || '',
    name: `${prefix} 1 ${typeMeta.shortLabel}`,
    type,
    runway: '',
    initial_altitude: initAlt,
    color: typeMeta.defaultColor,
    description: '',
    is_active: true,
    fixes: [],
    overhead: {
      p0,
      course: 90,
      lengthNm: 3.0,
      widthNm: 1.5,
      turnDir: 'Left',
      stages: createDefaultOverheadStages(initAlt, airbase?.elevation ?? 0),
    },
  };
}

export interface ActiveProcedureControllerCallbacks {
  onMoveFix: (index: number, lat: number, lng: number) => void;
  onUpdateFix: (index: number, patch: Partial<CampaignMapProcedureWaypoint>) => void;
  onDeleteFix: (index: number) => void;
  onInsertFixAt: (insertIndex: number, lat: number, lng: number) => void;
  onMoveOverheadP0: (lat: number, lng: number) => void;
  onUpdateOverheadHandle: (course: number, lengthNm: number) => void;
}

export interface ActiveProcedureSyncParams {
  draft: ProcedureEditorDraft | null;
  unit: 'nm' | 'km';
  magneticDeclination?: number | null;
}

function createPatternArrowIcon(heading: number, color: string, size = 22): L.DivIcon {
  const safeColor = sanitizeCssColor(color, '#c084fc');
  return L.divIcon({
    className: 'proc-pattern-arrow-icon bg-transparent border-0',
    html: `<div style="transform: rotate(${heading}deg); width: ${size}px; height: ${size}px;" class="flex items-center justify-center select-none pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
      <svg viewBox="0 0 24 24" class="w-full h-full" style="color: ${safeColor}; filter: drop-shadow(0 0 3px rgba(0,0,0,0.9));" fill="currentColor">
        <path d="M12 2L4 18h6v4h4v-4h6L12 2z"/>
      </svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createPatternRotateIcon(course: number, lengthNm: number): L.DivIcon {
  const cStr = String(((Math.round(course) % 360) + 360) % 360).padStart(3, '0');
  return L.divIcon({
    className: 'proc-pattern-rotate-icon bg-transparent border-0',
    html: `<div class="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-stone-900/95 border-2 border-amber-400 text-amber-300 font-mono text-[11px] font-black shadow-[0_0_10px_rgba(251,191,36,0.7)] hover:scale-110 transition-transform cursor-grab active:cursor-grabbing select-none whitespace-nowrap">
      <svg class="w-3.5 h-3.5 text-amber-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
      </svg>
      <span class="proc-rotate-label">${cStr}° · ${lengthNm.toFixed(1)}NM</span>
    </div>`,
    iconSize: [116, 24],
    iconAnchor: [58, 12],
  });
}

/**
 * Interactive Leaflet overlay controller for authoring SIDs, STARs, IAPs, and Overhead Patterns.
 */
export class ActiveProcedureMapController {
  private map: L.Map;
  private rootGroup: L.LayerGroup;
  private linesGroup: L.LayerGroup;
  private labelsGroup: L.LayerGroup;
  private markersGroup: L.LayerGroup;
  private callbacks: ActiveProcedureControllerCallbacks;

  private lastSyncParams: ActiveProcedureSyncParams | null = null;
  private workingFixes: CampaignMapProcedureWaypoint[] = [];
  private markerList: L.Marker[] = [];
  private activePolyline: L.Polyline | null = null;
  private isDragging = false;
  private lastInteractTime = 0;

  constructor(
    map: L.Map,
    rootGroup: L.LayerGroup,
    callbacks: ActiveProcedureControllerCallbacks
  ) {
    this.map = map;
    this.rootGroup = rootGroup;
    this.callbacks = callbacks;
    this.linesGroup = L.layerGroup().addTo(this.rootGroup);
    this.labelsGroup = L.layerGroup().addTo(this.rootGroup);
    this.markersGroup = L.layerGroup().addTo(this.rootGroup);
  }

  public setCallbacks(callbacks: ActiveProcedureControllerCallbacks): void {
    this.callbacks = callbacks;
  }

  public wasInteractedRecently(): boolean {
    return Date.now() - this.lastInteractTime < 350;
  }

  public getIsDragging(): boolean {
    return this.isDragging;
  }

  public panAndOpenPopup(fixIndex: number): void {
    const marker = this.markerList[fixIndex];
    if (marker && this.map) {
      this.map.panTo(marker.getLatLng());
      marker.openPopup();
    }
  }

  public clear(): void {
    this.linesGroup.clearLayers();
    this.labelsGroup.clearLayers();
    this.markersGroup.clearLayers();
    this.markerList = [];
    this.workingFixes = [];
    this.activePolyline = null;
  }

  public sync(params: ActiveProcedureSyncParams): void {
    this.lastSyncParams = params;
    if (this.isDragging) {
      return;
    }

    this.clear();
    const { draft } = params;
    if (!draft) {
      return;
    }

    if (draft.type === 'overhead_pattern') {
      this.renderOverhead(draft);
    } else {
      this.workingFixes = draft.fixes.map((f) => ({ ...f }));
      this.renderLinear(draft, params.unit, params.magneticDeclination ?? null);
    }
  }

  private buildFixIcon(fix: CampaignMapProcedureWaypoint, idx: number, color: string): L.DivIcon {
    const safeColor = sanitizeCssColor(color, '#38bdf8');
    const fixName = fix.name || `FIX ${idx + 1}`;
    const altPill =
      fix.alt !== undefined && fix.alt !== null && String(fix.alt) !== ''
        ? `<span class="text-sky-300 border-l border-stone-700 pl-1">${escapeHtml(fix.alt)}ft</span>`
        : '';

    return L.divIcon({
      className: 'proc-draw-marker bg-transparent border-0',
      html: `<div class="group relative flex items-center justify-center cursor-grab active:cursor-grabbing" style="width:20px;height:20px;">
        <div class="w-4 h-4 rotate-45 rounded-[2px] border-2 border-white shadow-lg flex items-center justify-center transition-transform group-hover:scale-115" style="background-color:${safeColor}">
          <span class="-rotate-45 font-mono text-[9px] font-black text-stone-950 leading-none">${idx + 1}</span>
        </div>
        <span class="absolute left-5 top-1/2 -translate-y-1/2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-950/95 border border-stone-600/90 text-[10px] font-mono font-bold text-white whitespace-nowrap shadow-xl pointer-events-none">
          <span>${escapeHtml(fixName)}</span>
          ${altPill}
        </span>
      </div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });
  }

  private createFixPopupContent(idx: number, marker: L.Marker): HTMLElement {
    const fix = this.workingFixes[idx];
    const container = document.createElement('div');
    if (!fix) return container;

    const ll = marker.getLatLng();
    const ddm = formatCoordinateDdm(ll.lat, ll.lng);
    const mgrs = toMgrs(ll.lat, ll.lng, 5);

    container.className = 'p-1.5 min-w-[240px] space-y-2 text-xs text-stone-200 font-sans';
    container.innerHTML = `
      <div class="flex items-center justify-between border-b border-stone-800 pb-1.5">
        <span class="font-bold text-cyan-300 uppercase tracking-wider text-[11px]">Fix #${idx + 1}</span>
        <button type="button" class="proc-popup-del px-1.5 py-0.5 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-800/60 text-rose-300 font-bold text-[10px] cursor-pointer">Remove Fix</button>
      </div>
      <div class="text-[10px] font-mono text-stone-400 space-y-0.5">
        <div>${escapeHtml(ddm)}</div>
        <div>MGRS: <span class="text-stone-200">${escapeHtml(mgrs)}</span></div>
      </div>
      <div>
        <label class="block text-[10px] font-bold text-stone-400 uppercase mb-0.5">Fix Name</label>
        <input type="text" class="proc-popup-name w-full bg-stone-900 border border-stone-700 focus:border-cyan-400 rounded px-2 py-1 text-xs text-white font-mono font-bold" value="${escapeHtml(fix.name || '')}" />
      </div>
      <div class="grid grid-cols-2 gap-1.5">
        <div>
          <label class="block text-[10px] font-bold text-stone-400 uppercase mb-0.5">Alt (ft)</label>
          <input type="number" class="proc-popup-alt w-full bg-stone-900 border border-stone-700 focus:border-cyan-400 rounded px-2 py-1 text-xs text-white font-mono" value="${escapeHtml(fix.alt ?? '')}" placeholder="e.g. 3000" />
        </div>
        <div>
          <label class="block text-[10px] font-bold text-stone-400 uppercase mb-0.5">Speed (kts)</label>
          <input type="number" class="proc-popup-spd w-full bg-stone-900 border border-stone-700 focus:border-cyan-400 rounded px-2 py-1 text-xs text-white font-mono" value="${escapeHtml(fix.speed ?? '')}" placeholder="e.g. 250" />
        </div>
      </div>
      <div>
        <label class="block text-[10px] font-bold text-stone-400 uppercase mb-0.5">Restrictions / Remarks</label>
        <input type="text" class="proc-popup-remarks w-full bg-stone-900 border border-stone-700 focus:border-cyan-400 rounded px-2 py-1 text-xs text-white" value="${escapeHtml(fix.remarks ?? fix.notes ?? '')}" placeholder="e.g. At or above 3000ft" />
      </div>
    `;

    const nameInput = container.querySelector<HTMLInputElement>('.proc-popup-name');
    const altInput = container.querySelector<HTMLInputElement>('.proc-popup-alt');
    const spdInput = container.querySelector<HTMLInputElement>('.proc-popup-spd');
    const remarksInput = container.querySelector<HTMLInputElement>('.proc-popup-remarks');
    const delBtn = container.querySelector<HTMLButtonElement>('.proc-popup-del');

    nameInput?.addEventListener('change', (e) => {
      const value = (e.target as HTMLInputElement).value.trim();
      this.callbacks.onUpdateFix(idx, { name: value || `FIX ${idx + 1}` });
    });
    altInput?.addEventListener('change', (e) => {
      const raw = (e.target as HTMLInputElement).value.trim();
      this.callbacks.onUpdateFix(idx, { alt: raw === '' ? null : Number(raw) });
    });
    spdInput?.addEventListener('change', (e) => {
      const raw = (e.target as HTMLInputElement).value.trim();
      this.callbacks.onUpdateFix(idx, { speed: raw === '' ? null : Number(raw) });
    });
    remarksInput?.addEventListener('change', (e) => {
      const raw = (e.target as HTMLInputElement).value.trim();
      this.callbacks.onUpdateFix(idx, { remarks: raw || null });
    });
    delBtn?.addEventListener('click', () => {
      this.lastInteractTime = Date.now();
      this.map.closePopup();
      this.callbacks.onDeleteFix(idx);
    });

    return container;
  }

  private drawLinearLinesAndLabels(
    color: string,
    dashArray: string,
    unit: 'nm' | 'km',
    magneticDeclination: number | null
  ): void {
    this.linesGroup.clearLayers();
    this.labelsGroup.clearLayers();

    const safeColor = sanitizeCssColor(color, '#38bdf8');
    const latlngs: L.LatLng[] = this.workingFixes
      .filter((f) => Number.isFinite(Number(f.lat)) && Number.isFinite(Number(f.lng)))
      .map((f) => L.latLng(Number(f.lat), Number(f.lng)));

    if (latlngs.length < 2) {
      this.activePolyline = null;
      return;
    }

    this.activePolyline = L.polyline(latlngs, {
      color: safeColor,
      weight: 3.5,
      opacity: 0.95,
      dashArray,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(this.linesGroup);

    // Wide invisible per-segment hit targets so clicking a leg inserts a fix mid-route
    for (let i = 0; i < latlngs.length - 1; i++) {
      const a = latlngs[i];
      const b = latlngs[i + 1];
      const hitLine = L.polyline([a, b], {
        color: safeColor,
        weight: 16,
        opacity: 0,
        interactive: true,
      }).addTo(this.linesGroup);

      hitLine.bindTooltip('Click segment to insert a fix', {
        sticky: true,
        direction: 'top',
        className: 'procedure-tooltip',
      });

      hitLine.on('click', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(ev);
        if (ev.originalEvent) ev.originalEvent.stopPropagation();
        this.lastInteractTime = Date.now();
        this.callbacks.onInsertFixAt(
          i + 1,
          Number(ev.latlng.lat.toFixed(6)),
          Number(ev.latlng.lng.toFixed(6))
        );
      });

      // Bearing & distance midpoint badge
      const trueBrg = Math.round(calculateBearingDegrees(a.lat, a.lng, b.lat, b.lng)) % 360;
      const brgStr =
        magneticDeclination !== null && Number.isFinite(magneticDeclination)
          ? `${String(trueToMagnetic(trueBrg, magneticDeclination) || 360).padStart(3, '0')}°M`
          : `${String(trueBrg || 360).padStart(3, '0')}°T`;
      const dist =
        unit === 'km'
          ? `${calculateDistanceKm(a.lat, a.lng, b.lat, b.lng).toFixed(1)} km`
          : `${calculateDistanceNm(a.lat, a.lng, b.lat, b.lng).toFixed(1)} NM`;

      const mid = L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
      const labelIcon = L.divIcon({
        className: 'segment-measure-label bg-transparent border-0',
        html: `<div class="px-1.5 py-0.5 rounded bg-stone-950/90 border border-stone-700/80 text-[10px] font-mono font-semibold text-stone-200 whitespace-nowrap shadow pointer-events-none" style="transform: translate(-50%, -50%);">
          <span class="text-cyan-300">${brgStr}</span> · <span>${dist}</span>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker(mid, { icon: labelIcon, interactive: false, zIndexOffset: 650 }).addTo(this.labelsGroup);
    }
  }

  private renderLinear(
    draft: ProcedureEditorDraft,
    unit: 'nm' | 'km',
    magneticDeclination: number | null
  ): void {
    const typeMeta = PROCEDURE_TYPE_DEFAULTS[draft.type] || PROCEDURE_TYPE_DEFAULTS.departure;
    const color = draft.color || typeMeta.defaultColor;

    this.drawLinearLinesAndLabels(color, typeMeta.dashArray, unit, magneticDeclination);

    this.workingFixes.forEach((fix, idx) => {
      const lat = Number(fix.lat);
      const lng = Number(fix.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const marker = L.marker([lat, lng], {
        icon: this.buildFixIcon(fix, idx, color),
        draggable: true,
        zIndexOffset: 1100 + idx,
      });

      marker.bindPopup(() => this.createFixPopupContent(idx, marker), { maxWidth: 280 });

      marker.on('click', (ev: L.LeafletMouseEvent) => {
        this.lastInteractTime = Date.now();
        if (ev.originalEvent?.altKey) {
          L.DomEvent.stopPropagation(ev);
          if (ev.originalEvent) ev.originalEvent.stopPropagation();
          marker.closePopup();
          this.callbacks.onDeleteFix(idx);
        }
      });

      marker.on('dragstart', () => {
        this.isDragging = true;
        this.lastInteractTime = Date.now();
      });

      marker.on('drag', (ev: L.LeafletEvent) => {
        const pos = (ev.target as L.Marker).getLatLng();
        this.workingFixes[idx] = {
          ...this.workingFixes[idx],
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        };
        if (this.activePolyline) {
          this.activePolyline.setLatLngs(
            this.workingFixes.map((f) => L.latLng(Number(f.lat), Number(f.lng)))
          );
        }
      });

      marker.on('dragend', (ev: L.DragEndEvent) => {
        const pos = (ev.target as L.Marker).getLatLng();
        this.isDragging = false;
        this.lastInteractTime = Date.now();
        this.callbacks.onMoveFix(idx, Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });

      marker.addTo(this.markersGroup);
      this.markerList.push(marker);
    });
  }

  private renderOverhead(draft: ProcedureEditorDraft): void {
    const { p0, course, lengthNm, widthNm, turnDir } = draft.overhead;
    if (!Number.isFinite(p0.lat) || !Number.isFinite(p0.lng)) return;

    const color = sanitizeCssColor(draft.color || '#a855f7', '#a855f7');
    let liveP0 = { ...p0 };
    let liveCourse = course;
    let liveLengthNm = lengthNm;

    const geom = computeOverheadPatternGeometry(liveP0, liveCourse, liveLengthNm, widthNm, turnDir);

    const circuitPoly = L.polyline(geom.circuitPts, {
      color,
      weight: 3.5,
      opacity: 0.95,
      dashArray: '2, 6',
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(this.linesGroup);

    const initialArrow = L.marker([geom.midInitial.lat, geom.midInitial.lng], {
      icon: createPatternArrowIcon(liveCourse, color, 22),
      zIndexOffset: 1200,
    }).addTo(this.markersGroup);
    initialArrow.bindTooltip(
      `<b>Initial / Run-in Track</b><br><span class="text-[11px] text-purple-300">Heading ${Math.round(liveCourse)}°</span>`,
      { direction: 'top', offset: [0, -8], className: 'procedure-tooltip' }
    );

    const downwindHdg = (liveCourse + 180) % 360;
    const downwindArrow = L.marker([geom.midDownwind.lat, geom.midDownwind.lng], {
      icon: createPatternArrowIcon(downwindHdg, color, 22),
      zIndexOffset: 1200,
    }).addTo(this.markersGroup);
    downwindArrow.bindTooltip(
      `<b>Downwind Track (${turnDir} Side)</b><br><span class="text-[11px] text-purple-300">Heading ${Math.round(downwindHdg)}°</span>`,
      { direction: 'top', offset: [0, -8], className: 'procedure-tooltip' }
    );

    // P0 Initial / Threshold Anchor
    const anchorIcon = L.divIcon({
      className: 'proc-pattern-anchor-icon bg-transparent border-0',
      html: `<div class="flex flex-col items-center justify-center font-mono select-none cursor-move drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] hover:scale-110 transition-transform">
        <div class="w-6 h-6 rounded-full border-2 border-white bg-purple-950 flex items-center justify-center text-[10px] text-white font-black leading-none shadow-[0_0_8px_rgba(168,85,247,0.8)]">P0</div>
        <div class="text-[9px] text-purple-200 font-extrabold tracking-wider leading-none mt-0.5 bg-stone-900/90 px-1 py-0.5 rounded border border-purple-500/50">INITIAL</div>
      </div>`,
      iconSize: [44, 40],
      iconAnchor: [22, 16],
    });

    const anchorMarker = L.marker([liveP0.lat, liveP0.lng], {
      icon: anchorIcon,
      draggable: true,
      zIndexOffset: 1400,
    }).addTo(this.markersGroup);
    anchorMarker.bindTooltip(
      '<b>Initial / Threshold Anchor</b><br><span class="text-[11px] text-purple-300">Drag to reposition circuit</span>',
      { direction: 'top', offset: [0, -14], className: 'procedure-tooltip' }
    );

    // Break / Rotate Handle
    const rotateMarker = L.marker([geom.rotateHandlePos.lat, geom.rotateHandlePos.lng], {
      icon: createPatternRotateIcon(liveCourse, liveLengthNm),
      draggable: true,
      zIndexOffset: 1450,
    }).addTo(this.markersGroup);
    rotateMarker.bindTooltip(
      '<b>Break Point &amp; Heading Control</b><br><span class="text-[11px] text-amber-300">Drag to rotate course &amp; length</span>',
      { direction: 'top', offset: [0, -12], className: 'procedure-tooltip' }
    );

    const refreshLiveGeometry = () => {
      const g = computeOverheadPatternGeometry(liveP0, liveCourse, liveLengthNm, widthNm, turnDir);
      circuitPoly.setLatLngs(g.circuitPts);
      initialArrow.setLatLng([g.midInitial.lat, g.midInitial.lng]);
      const initRot = initialArrow.getElement()?.querySelector('div');
      if (initRot) initRot.style.transform = `rotate(${liveCourse}deg)`;
      downwindArrow.setLatLng([g.midDownwind.lat, g.midDownwind.lng]);
      const dwRot = downwindArrow.getElement()?.querySelector('div');
      if (dwRot) dwRot.style.transform = `rotate(${(liveCourse + 180) % 360}deg)`;
      rotateMarker.setLatLng([g.rotateHandlePos.lat, g.rotateHandlePos.lng]);
      const labelSpan = rotateMarker.getElement()?.querySelector('.proc-rotate-label');
      if (labelSpan) {
        const cStr = String(((Math.round(liveCourse) % 360) + 360) % 360).padStart(3, '0');
        labelSpan.textContent = `${cStr}° · ${liveLengthNm.toFixed(1)}NM`;
      }
    };

    anchorMarker.on('dragstart', () => {
      this.isDragging = true;
      this.lastInteractTime = Date.now();
    });
    anchorMarker.on('drag', (ev: L.LeafletEvent) => {
      const pos = (ev.target as L.Marker).getLatLng();
      liveP0 = { lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) };
      refreshLiveGeometry();
    });
    anchorMarker.on('dragend', (ev: L.DragEndEvent) => {
      const pos = (ev.target as L.Marker).getLatLng();
      this.isDragging = false;
      this.lastInteractTime = Date.now();
      this.callbacks.onMoveOverheadP0(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });

    rotateMarker.on('dragstart', () => {
      this.isDragging = true;
      this.lastInteractTime = Date.now();
    });
    rotateMarker.on('drag', (ev: L.LeafletEvent) => {
      const pos = (ev.target as L.Marker).getLatLng();
      const dist = calculateDistanceNm(liveP0.lat, liveP0.lng, pos.lat, pos.lng);
      if (dist < 0.5) return;
      liveLengthNm = Math.max(0.5, Math.min(20, Math.round(dist * 10) / 10));
      liveCourse = Math.round(calculateBearingDegrees(liveP0.lat, liveP0.lng, pos.lat, pos.lng)) % 360;
      const g = computeOverheadPatternGeometry(liveP0, liveCourse, liveLengthNm, widthNm, turnDir);
      circuitPoly.setLatLngs(g.circuitPts);
      initialArrow.setLatLng([g.midInitial.lat, g.midInitial.lng]);
      const initRot = initialArrow.getElement()?.querySelector('div');
      if (initRot) initRot.style.transform = `rotate(${liveCourse}deg)`;
      downwindArrow.setLatLng([g.midDownwind.lat, g.midDownwind.lng]);
      const dwRot = downwindArrow.getElement()?.querySelector('div');
      if (dwRot) dwRot.style.transform = `rotate(${(liveCourse + 180) % 360}deg)`;
      const labelSpan = rotateMarker.getElement()?.querySelector('.proc-rotate-label');
      if (labelSpan) {
        const cStr = String(((Math.round(liveCourse) % 360) + 360) % 360).padStart(3, '0');
        labelSpan.textContent = `${cStr}° · ${liveLengthNm.toFixed(1)}NM`;
      }
    });
    rotateMarker.on('dragend', () => {
      this.isDragging = false;
      this.lastInteractTime = Date.now();
      this.callbacks.onUpdateOverheadHandle(liveCourse, liveLengthNm);
    });

    this.markerList.push(anchorMarker, rotateMarker);
  }
}
