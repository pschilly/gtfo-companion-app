import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTakeoff,
  ArrowDown,
  ArrowUp,
  CaretDown,
  CaretRight,
  CircleDashed,
  CircleNotch,
  Crosshair,
  DotsSixVertical,
  FileText,
  MapPin,
  MapTrifold,
  Plus,
  Polygon,
  Radio,
  Square,
  Target,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { useApp } from '../../context/AppContext';
import {
  MissionAorInput,
  MissionFrequencyInput,
  MissionMutationPayload,
  MissionOptionsResponse,
} from '../../services/campaignCrudService';
import { CampaignMissionAor, CampaignMissionItem } from '../../types';
import { AorMapDrawModal, AorMapDrawResult } from './AorMapDrawModal';
import { fromMgrs, parseAnyCoordinate, toMgrs } from './map/geodesy';
import { fromDatetimeLocalToIso, toDatetimeLocalValue } from './utils';

interface CampaignMissionCrudModalProps {
  isOpen: boolean;
  campaignId?: number | null;
  theatreName?: string | null;
  editingMission: CampaignMissionItem | null;
  initialCoords?: { lat: number; lng: number } | null;
  options: MissionOptionsResponse | null;
  isSaving: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSubmit: (payload: MissionMutationPayload) => Promise<void>;
}

type EditorSection = 'overview' | 'smeac' | 'objectives' | 'comms';

const FALLBACK_RESOURCE_TYPES = [
  { value: 'command_points', label: 'Credits', short_label: 'CR' },
  { value: 'airframe_credits', label: 'Fleet Acquisition Credits', short_label: 'AC' },
  { value: 'isr_credits', label: 'ISR Tasking Credits', short_label: 'ISR' },
  { value: 'logistics_points', label: 'Logistics & Supply Points', short_label: 'LP' },
];

const FALLBACK_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'open', label: 'Open' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const SMEAC_FIELDS: Array<{
  key: 'situation' | 'mission' | 'execution' | 'admin_logistics' | 'command_signals';
  label: string;
  placeholder: string;
}> = [
  { key: 'situation', label: '1. Situation', placeholder: 'Enemy forces, friendly forces, terrain & threat picture...' },
  { key: 'mission', label: '2. Mission', placeholder: 'Who, what, when, where, and why...' },
  { key: 'execution', label: '3. Execution', placeholder: 'Commander intent, scheme of maneuver, taskings, ROE...' },
  { key: 'admin_logistics', label: '4. Admin & Logistics', placeholder: 'Tankers, airbases, loadouts, diverts, CSAR...' },
  { key: 'command_signals', label: '5. Command & Signals', placeholder: 'Package lead, frequencies, tactical nets, brevity...' },
];

export function htmlToSimpleMarkdown(html?: string | null): string {
  if (!html) return '';
  return html
    .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '# $1\n\n')
    .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n\n')
    .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n\n')
    .replace(/<h4[^>]*>(.*?)<\/h4>/gi, '#### $1\n\n')
    .replace(/<(strong|b)[^>]*>(.*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>(.*?)<\/\1>/gi, '*$2*')
    .replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const AOR_COLOR_SWATCHES = [
  { hex: '#38bdf8', name: 'Sky Blue' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#ef4444', name: 'Red' },
  { hex: '#22c55e', name: 'Emerald' },
  { hex: '#a855f7', name: 'Purple' },
  { hex: '#f97316', name: 'Orange' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#ec4899', name: 'Magenta' },
];

interface AorDraft {
  type: '' | 'circle' | 'box' | 'polygon';
  label: string;
  color: string;
  center_lat: string;
  center_lng: string;
  radius_nm: string;
  north: string;
  south: string;
  east: string;
  west: string;
  coordinates: Array<{ lat: string; lng: string }>;
}

const EMPTY_AOR_DRAFT: AorDraft = {
  type: '',
  label: '',
  color: '#38bdf8',
  center_lat: '',
  center_lng: '',
  radius_nm: '10',
  north: '',
  south: '',
  east: '',
  west: '',
  coordinates: [],
};

function aorToDraft(aor?: CampaignMissionAor | null, defaultRadius = '10'): AorDraft {
  if (!aor || !aor.type) {
    return { ...EMPTY_AOR_DRAFT, radius_nm: defaultRadius };
  }
  const normalizedType =
    aor.type === 'circle' || aor.type === 'box' || aor.type === 'polygon' ? aor.type : '';
  const coords: Array<{ lat: string; lng: string }> = Array.isArray(aor.coordinates)
    ? aor.coordinates
        .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
        .map((pt) => ({ lat: String(pt[0]), lng: String(pt[1]) }))
    : [];

  return {
    type: normalizedType,
    label: aor.label || '',
    color: aor.color || '#38bdf8',
    center_lat: aor.center_lat !== null && aor.center_lat !== undefined ? String(aor.center_lat) : '',
    center_lng: aor.center_lng !== null && aor.center_lng !== undefined ? String(aor.center_lng) : '',
    radius_nm: aor.radius_nm !== null && aor.radius_nm !== undefined ? String(aor.radius_nm) : defaultRadius,
    north: aor.north !== null && aor.north !== undefined ? String(aor.north) : '',
    south: aor.south !== null && aor.south !== undefined ? String(aor.south) : '',
    east: aor.east !== null && aor.east !== undefined ? String(aor.east) : '',
    west: aor.west !== null && aor.west !== undefined ? String(aor.west) : '',
    coordinates: coords,
  };
}

function draftToAor(draft: AorDraft): MissionAorInput | null {
  if (!draft.type) return null;
  const label = draft.label.trim() || null;
  const color = draft.color?.trim() || null;

  if (draft.type === 'circle') {
    const cLat = Number(draft.center_lat);
    const cLng = Number(draft.center_lng);
    if (!draft.center_lat.trim() || !draft.center_lng.trim() || !Number.isFinite(cLat) || !Number.isFinite(cLng)) {
      return null;
    }
    const r = Number(draft.radius_nm);
    return {
      type: 'circle',
      label,
      color,
      center_lat: Number(cLat.toFixed(6)),
      center_lng: Number(cLng.toFixed(6)),
      radius_nm: Number.isFinite(r) && r > 0 ? r : 5,
    };
  }

  if (draft.type === 'box') {
    const north = Number(draft.north);
    const south = Number(draft.south);
    const east = Number(draft.east);
    const west = Number(draft.west);
    if (
      !draft.north.trim() ||
      !draft.south.trim() ||
      !draft.east.trim() ||
      !draft.west.trim() ||
      !Number.isFinite(north) ||
      !Number.isFinite(south) ||
      !Number.isFinite(east) ||
      !Number.isFinite(west)
    ) {
      return null;
    }
    return {
      type: 'box',
      label,
      color,
      north: Number(north.toFixed(6)),
      south: Number(south.toFixed(6)),
      east: Number(east.toFixed(6)),
      west: Number(west.toFixed(6)),
    };
  }

  if (draft.type === 'polygon') {
    const coords: Array<[number, number]> = draft.coordinates
      .map((pt) => [Number(pt.lat), Number(pt.lng)] as [number, number])
      .filter(([la, ln], i) => draft.coordinates[i].lat.trim() !== '' && draft.coordinates[i].lng.trim() !== '' && Number.isFinite(la) && Number.isFinite(ln))
      .map(([la, ln]) => [Number(la.toFixed(6)), Number(ln.toFixed(6))]);

    if (coords.length < 3) {
      return null;
    }
    return {
      type: 'polygon',
      label,
      color,
      coordinates: coords,
    };
  }

  return null;
}

function summarizeAor(draft: AorDraft): string | null {
  if (!draft.type) return null;
  if (draft.type === 'circle') {
    const r = Number(draft.radius_nm);
    const base = Number.isFinite(r) && r > 0 ? `${r} NM Circle` : 'Circle AOR';
    return draft.label.trim() ? `${base} — ${draft.label.trim()}` : base;
  }
  if (draft.type === 'box') {
    return draft.label.trim() ? `Box — ${draft.label.trim()}` : 'Bounding Box AOR';
  }
  if (draft.type === 'polygon') {
    const pts = draft.coordinates.filter((p) => p.lat.trim() && p.lng.trim()).length;
    const base = `Polygon (${pts} pts)`;
    return draft.label.trim() ? `${base} — ${draft.label.trim()}` : base;
  }
  return null;
}

interface AorEditorPanelProps {
  value: AorDraft;
  onChange: (next: AorDraft) => void;
  missionLat: string;
  missionLng: string;
  objectiveMgrs?: string;
  radiusPresets: number[];
  defaultRadius: string;
  onDrawOnMap?: () => void;
}

const AorEditorPanel: React.FC<AorEditorPanelProps> = ({
  value,
  onChange,
  missionLat,
  missionLng,
  objectiveMgrs,
  radiusPresets,
  defaultRadius,
  onDrawOnMap,
}) => {
  const [quickCoordInput, setQuickCoordInput] = useState('');
  const [quickCoordError, setQuickCoordError] = useState<string | null>(null);

  const hasMissionCoords =
    missionLat.trim() !== '' &&
    missionLng.trim() !== '' &&
    Number.isFinite(Number(missionLat)) &&
    Number.isFinite(Number(missionLng));

  const handleSelectType = (nextType: AorDraft['type']) => {
    if (nextType === '') {
      onChange({ ...EMPTY_AOR_DRAFT, radius_nm: defaultRadius });
      return;
    }
    if (nextType === 'circle') {
      let cLat = value.center_lat;
      let cLng = value.center_lng;
      if (!cLat && !cLng) {
        if (objectiveMgrs?.trim()) {
          const decoded = fromMgrs(objectiveMgrs.trim());
          if (decoded) {
            cLat = decoded.lat.toFixed(6);
            cLng = decoded.lng.toFixed(6);
          }
        }
        if (!cLat && !cLng && hasMissionCoords) {
          cLat = Number(missionLat).toFixed(6);
          cLng = Number(missionLng).toFixed(6);
        }
      }
      onChange({
        ...value,
        type: 'circle',
        center_lat: cLat,
        center_lng: cLng,
        radius_nm: value.radius_nm || defaultRadius,
      });
      return;
    }
    if (nextType === 'polygon') {
      const existingCoords =
        value.coordinates.length >= 3
          ? value.coordinates
          : [
              ...value.coordinates,
              ...Array.from({ length: Math.max(0, 3 - value.coordinates.length) }, () => ({
                lat: '',
                lng: '',
              })),
            ];
      onChange({ ...value, type: 'polygon', coordinates: existingCoords });
      return;
    }
    onChange({ ...value, type: nextType });
  };

  const applyQuickCenter = () => {
    setQuickCoordError(null);
    const parsed = parseAnyCoordinate(quickCoordInput.trim());
    if (!parsed) {
      setQuickCoordError('Could not parse coordinate (try MGRS e.g. 37T EE 1234 5678 or Lat, Lng).');
      return;
    }
    onChange({
      ...value,
      type: 'circle',
      center_lat: parsed.lat.toFixed(6),
      center_lng: parsed.lng.toFixed(6),
      radius_nm: value.radius_nm || defaultRadius,
    });
    setQuickCoordInput('');
  };

  const circleAreaSqNm =
    value.type === 'circle' && Number(value.radius_nm) > 0
      ? (Math.PI * Math.pow(Number(value.radius_nm), 2)).toFixed(1)
      : null;

  return (
    <div className="space-y-3">
      {/* Geometry Type Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: '', label: 'None', icon: null },
              { id: 'circle', label: 'Circle / Orbit', icon: <CircleDashed className="w-3.5 h-3.5" /> },
              { id: 'box', label: 'Box (N/S/E/W)', icon: <Square className="w-3.5 h-3.5" /> },
              { id: 'polygon', label: 'Polygon', icon: <Polygon className="w-3.5 h-3.5" /> },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id || 'none'}
              type="button"
              onClick={() => handleSelectType(opt.id)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                value.type === opt.id
                  ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                  : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {onDrawOnMap && (
            <button
              type="button"
              onClick={onDrawOnMap}
              className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <MapTrifold className="w-3.5 h-3.5" weight="duotone" />
              <span>Draw on Map</span>
            </button>
          )}
          {value.type !== '' && (
            <button
              type="button"
              onClick={() => handleSelectType('')}
              className="text-[11px] font-medium text-red-400 hover:text-red-300 cursor-pointer"
            >
              Clear AOR
            </button>
          )}
        </div>
      </div>

      {value.type !== '' && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                AOR Label / Sector Callout
              </label>
              <input
                type="text"
                value={value.label}
                onChange={(e) => onChange({ ...value, label: e.target.value })}
                placeholder="e.g. CAP STATION EAST, RECCE BOX ALPHA, SA-10 WEZ"
                className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                AOR Color
              </label>
              <div className="h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 flex items-center gap-1.5">
                {AOR_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() => onChange({ ...value, color: sw.hex })}
                    title={sw.name}
                    style={{ backgroundColor: sw.hex }}
                    className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                      (value.color || '#38bdf8').toLowerCase() === sw.hex.toLowerCase()
                        ? 'ring-2 ring-white scale-110'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {value.type === 'circle' && (
            <div className="space-y-2.5">
              {/* Quick center fill actions */}
              <div className="flex flex-wrap items-center gap-1.5">
                {objectiveMgrs?.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      const decoded = fromMgrs(objectiveMgrs.trim());
                      if (decoded) {
                        onChange({
                          ...value,
                          center_lat: decoded.lat.toFixed(6),
                          center_lng: decoded.lng.toFixed(6),
                        });
                        setQuickCoordError(null);
                      } else {
                        setQuickCoordError('Objective MGRS could not be decoded.');
                      }
                    }}
                    className="px-2 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-[10px] font-semibold cursor-pointer"
                  >
                    Center from Objective MGRS
                  </button>
                )}
                {hasMissionCoords && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange({
                        ...value,
                        center_lat: Number(missionLat).toFixed(6),
                        center_lng: Number(missionLng).toFixed(6),
                      });
                      setQuickCoordError(null);
                    }}
                    className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-semibold cursor-pointer"
                  >
                    Use Mission Lat/Lng
                  </button>
                )}
                <div className="flex items-center gap-1 flex-1 min-w-[200px]">
                  <input
                    type="text"
                    value={quickCoordInput}
                    onChange={(e) => {
                      setQuickCoordInput(e.target.value);
                      setQuickCoordError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyQuickCenter();
                      }
                    }}
                    placeholder="Paste MGRS / DDM / Lat,Lng to set center..."
                    className="flex-1 h-7 px-2 rounded-md bg-stone-900 border border-stone-800 text-[11px] font-mono text-stone-200 placeholder:text-stone-500"
                  />
                  <button
                    type="button"
                    onClick={applyQuickCenter}
                    disabled={!quickCoordInput.trim()}
                    className="h-7 px-2 rounded-md bg-stone-800 hover:bg-stone-700 text-stone-200 text-[10px] font-semibold cursor-pointer disabled:opacity-40"
                  >
                    Set
                  </button>
                </div>
              </div>
              {quickCoordError && (
                <p className="text-[11px] text-amber-300">{quickCoordError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                    Center Lat (DD)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={value.center_lat}
                    onChange={(e) => onChange({ ...value, center_lat: e.target.value })}
                    placeholder="35.123456"
                    className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                    Center Lng (DD)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={value.center_lng}
                    onChange={(e) => onChange({ ...value, center_lng: e.target.value })}
                    placeholder="37.654321"
                    className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                    Radius (NM) {circleAreaSqNm ? `• ~${circleAreaSqNm} NM²` : ''}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={value.radius_nm}
                    onChange={(e) => onChange({ ...value, radius_nm: e.target.value })}
                    placeholder="10"
                    className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-sky-300"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-stone-500 mr-1">
                  Presets:
                </span>
                {radiusPresets.map((nm) => (
                  <button
                    key={nm}
                    type="button"
                    onClick={() => onChange({ ...value, radius_nm: String(nm) })}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border cursor-pointer transition-colors ${
                      Number(value.radius_nm) === nm
                        ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {nm} NM
                  </button>
                ))}
              </div>
            </div>
          )}

          {value.type === 'box' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                  North Lat (Max)
                </label>
                <input
                  type="number"
                  step="any"
                  value={value.north}
                  onChange={(e) => onChange({ ...value, north: e.target.value })}
                  placeholder="35.5000"
                  className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                  South Lat (Min)
                </label>
                <input
                  type="number"
                  step="any"
                  value={value.south}
                  onChange={(e) => onChange({ ...value, south: e.target.value })}
                  placeholder="35.0000"
                  className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                  East Lng (Max)
                </label>
                <input
                  type="number"
                  step="any"
                  value={value.east}
                  onChange={(e) => onChange({ ...value, east: e.target.value })}
                  placeholder="38.0000"
                  className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                  West Lng (Min)
                </label>
                <input
                  type="number"
                  step="any"
                  value={value.west}
                  onChange={(e) => onChange({ ...value, west: e.target.value })}
                  placeholder="37.2000"
                  className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                />
              </div>
            </div>
          )}

          {value.type === 'polygon' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-stone-400">
                  Polygon vertices (min 3 points — Lat / Lng decimal degrees)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      coordinates: [...value.coordinates, { lat: '', lng: '' }],
                    })
                  }
                  className="px-2 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Vertex</span>
                </button>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {value.coordinates.map((pt, pIdx) => (
                  <div key={pIdx} className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-stone-500 w-5 shrink-0">
                      #{pIdx + 1}
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={pt.lat}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          coordinates: value.coordinates.map((c, ci) =>
                            ci === pIdx ? { ...c, lat: e.target.value } : c
                          ),
                        })
                      }
                      placeholder="Latitude"
                      className="flex-1 h-7 px-2 rounded-md bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                    />
                    <input
                      type="number"
                      step="any"
                      value={pt.lng}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          coordinates: value.coordinates.map((c, ci) =>
                            ci === pIdx ? { ...c, lng: e.target.value } : c
                          ),
                        })
                      }
                      placeholder="Longitude"
                      className="flex-1 h-7 px-2 rounded-md bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...value,
                          coordinates: value.coordinates.filter((_, ci) => ci !== pIdx),
                        })
                      }
                      className="p-1 rounded-md bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                      title="Remove vertex"
                    >
                      <Trash className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const CampaignMissionCrudModal: React.FC<CampaignMissionCrudModalProps> = ({
  isOpen,
  campaignId = null,
  theatreName = null,
  editingMission,
  initialCoords = null,
  options,
  isSaving,
  errorMsg,
  onClose,
  onSubmit,
}) => {
  const { squadronsList } = useApp();
  const [activeSection, setActiveSection] = useState<EditorSection>('overview');
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('open');
  const [squadronId, setSquadronId] = useState('');
  const [startTime, setStartTime] = useState('');
  const [points, setPoints] = useState('0');
  const [weather, setWeather] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [missionAor, setMissionAor] = useState<AorDraft>(EMPTY_AOR_DRAFT);
  const [missionAorOpen, setMissionAorOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [smeac, setSmeac] = useState<Record<string, string>>({
    situation: '',
    mission: '',
    execution: '',
    admin_logistics: '',
    command_signals: '',
  });
  const [objectives, setObjectives] = useState<
    Array<{
      title: string;
      points: string;
      priority: 'low' | 'medium' | 'high';
      resource_type: string;
      status: string;
      mgrs: string;
      aor: AorDraft;
      aorOpen: boolean;
      squadron_ids: number[];
    }>
  >([]);
  const [frequencies, setFrequencies] = useState<MissionFrequencyInput[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [draggingObjIdx, setDraggingObjIdx] = useState<number | null>(null);
  const [dragOverObjIdx, setDragOverObjIdx] = useState<number | null>(null);
  const [mapDrawTarget, setMapDrawTarget] = useState<
    { kind: 'mission' } | { kind: 'objective'; index: number } | null
  >(null);

  const moveObjective = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= objectives.length || fromIdx === toIdx) return;
    setObjectives((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };
  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      setLocalError(null);
      return;
    }

    const initKey = editingMission
      ? `edit:${editingMission.id}`
      : `create:${initialCoords ? `${initialCoords.lat.toFixed(6)},${initialCoords.lng.toFixed(6)}` : 'none'}`;

    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;

    setActiveSection('overview');
    setLocalError(null);
    if (editingMission) {
      setName(editingMission.name || '');
      setType(editingMission.type || '');
      setStatus((editingMission.status || 'open').toLowerCase());
      const matchedSq = (options?.squadrons || []).find(
        (sq) => sq.name === editingMission.squadronName
      );
      setSquadronId(matchedSq ? String(matchedSq.id) : '');
      setStartTime(toDatetimeLocalValue(editingMission.startTime));
      setPoints('0');
      setWeather(editingMission.weather || '');
      setLat(editingMission.lat !== null && editingMission.lat !== undefined ? String(editingMission.lat) : '');
      setLng(editingMission.lng !== null && editingMission.lng !== undefined ? String(editingMission.lng) : '');
      const parsedMissionAor = aorToDraft(editingMission.aor, '10');
      setMissionAor(parsedMissionAor);
      setMissionAorOpen(Boolean(parsedMissionAor.type));
      setDescription(htmlToSimpleMarkdown(editingMission.descriptionHtml));
      setSmeac({
        situation: htmlToSimpleMarkdown(editingMission.smeac?.situation),
        mission: htmlToSimpleMarkdown(editingMission.smeac?.mission),
        execution: htmlToSimpleMarkdown(editingMission.smeac?.execution),
        admin_logistics: htmlToSimpleMarkdown(editingMission.smeac?.admin_logistics),
        command_signals: htmlToSimpleMarkdown(editingMission.smeac?.command_signals),
      });
      setObjectives(
        (editingMission.objectives || []).map((obj) => {
          const objAorDraft = aorToDraft(obj.aor, '5');
          return {
            title: obj.name || obj.objective || '',
            points: String(obj.points ?? 0),
            priority:
              obj.priority === 'high' || obj.priority === 'low' ? obj.priority : 'medium',
            resource_type: obj.resourceType || 'command_points',
            status: obj.isCompleted ? 'completed' : obj.status || 'pending',
            mgrs: obj.mgrs || '',
            aor: objAorDraft,
            aorOpen: false,
            squadron_ids: (obj.squadrons || []).map((sq) => sq.id),
          };
        })
      );
      setFrequencies(
        (editingMission.frequencies || []).map((f) => ({
          name: f.name || '',
          frequency: f.frequency || '',
          modulation: f.modulation || 'AM',
          band: f.band || 'UHF',
          notes: f.notes || '',
        }))
      );
    } else {
      setName('');
      setType(options?.taskings?.[0]?.slug || '');
      setStatus('open');
      setSquadronId('');
      setStartTime('');
      setPoints('0');
      setWeather('');
      setLat(initialCoords ? String(Number(initialCoords.lat.toFixed(6))) : '');
      setLng(initialCoords ? String(Number(initialCoords.lng.toFixed(6))) : '');
      setMissionAor({ ...EMPTY_AOR_DRAFT, radius_nm: '10' });
      setMissionAorOpen(false);
      setDescription('');
      setSmeac({
        situation: '',
        mission: '',
        execution: '',
        admin_logistics: '',
        command_signals: '',
      });
      setObjectives([]);
      setFrequencies([]);
    }
  }, [isOpen, editingMission, initialCoords, options]);

  if (!isOpen) return null;

  const statuses = options?.statuses?.length ? options.statuses : FALLBACK_STATUSES;
  const filledSmeacCount = SMEAC_FIELDS.filter((f) => Boolean(smeac[f.key]?.trim())).length;
  const displayedError = localError || errorMsg;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!name.trim()) {
      setActiveSection('overview');
      setLocalError('Mission Name is required before saving.');
      return;
    }

    await onSubmit({
      name: name.trim(),
      type: type || null,
      status,
      squadron_id: squadronId ? Number(squadronId) : null,
      start_time: fromDatetimeLocalToIso(startTime),
      points: Math.round(Math.max(0, Number(points) || 0)),
      weather: weather.trim() || null,
      lat: lat.trim() !== '' ? Number(lat) : null,
      lng: lng.trim() !== '' ? Number(lng) : null,
      aor: draftToAor(missionAor),
      description: description.trim() || null,
      smeac: {
        situation: smeac.situation?.trim() || null,
        mission: smeac.mission?.trim() || null,
        execution: smeac.execution?.trim() || null,
        admin_logistics: smeac.admin_logistics?.trim() || null,
        command_signals: smeac.command_signals?.trim() || null,
      },
      objectives: objectives
        .map((o) => ({
          objective: o.title.trim(),
          name: o.title.trim(),
          title: o.title.trim(),
          points: Math.max(0, Number(o.points) || 0),
          priority: o.priority,
          resource_type: o.resource_type || 'command_points',
          status: o.status || 'pending',
          completed: o.status === 'completed',
          mgrs: o.mgrs.trim() || null,
          aor: draftToAor(o.aor),
          squadron_ids: o.squadron_ids,
        }))
        .filter((o) => o.title.length > 0),
      frequencies: frequencies
        .map((f) => ({
          name: f.name.trim(),
          frequency: f.frequency.trim(),
          modulation: f.modulation || 'AM',
          band: f.band || 'UHF',
          notes: f.notes?.trim() || null,
        }))
        .filter((f) => f.name.length > 0 && f.frequency.length > 0),
    });
  };

  const navItems: Array<{
    id: EditorSection;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    {
      id: 'overview',
      label: 'Overview & Location',
      icon: <FileText className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'smeac',
      label: 'SMEAC Orders',
      icon: <Crosshair className="w-4 h-4 shrink-0" />,
      badge: `${filledSmeacCount}/5`,
    },
    {
      id: 'objectives',
      label: 'Objectives',
      icon: <Target className="w-4 h-4 shrink-0" />,
      badge: objectives.length > 0 ? String(objectives.length) : undefined,
    },
    {
      id: 'comms',
      label: 'Comms & Freqs',
      icon: <Radio className="w-4 h-4 shrink-0" />,
      badge: frequencies.length > 0 ? String(frequencies.length) : undefined,
    },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-stone-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={(e) => e.stopPropagation()}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-5xl h-[88vh] rounded-3xl bg-stone-900 border border-stone-700/80 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dossier-style Header */}
        <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/70 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
              <AirplaneTakeoff className="w-5 h-5" weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-display font-bold text-stone-100 truncate">
                  {editingMission ? `Edit Mission — ${editingMission.name}` : 'Create Campaign Mission'}
                </h2>
                {lat && lng && (
                  <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-mono inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {Number(lat).toFixed(4)}°, {Number(lng).toFixed(4)}°
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-400">
                Mission Dossier Builder — Markdown supported across Briefing &amp; SMEAC sections
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-Pane Body matching CampaignMissionModal */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Section Rail */}
          <aside className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-stone-800 bg-stone-950/50 p-3 flex md:flex-col gap-1.5 overflow-x-auto">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-all whitespace-nowrap shrink-0 text-left cursor-pointer ${
                    isActive
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300 font-bold shadow-sm'
                      : 'bg-transparent border-transparent text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="px-1.5 py-0.5 rounded-md bg-stone-900 border border-stone-800 text-[10px] font-mono text-stone-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Right Pane Content */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {activeSection === 'overview' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    Mission Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Operation Iron Hammer — SEAD Sweep"
                    className="w-full h-10 px-3.5 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/50"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Tasking / Type
                    </label>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      <option value="">Unspecified</option>
                      {(options?.taskings || []).map((t) => (
                        <option key={t.id} value={t.slug}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Status *
                    </label>
                    <select
                      required
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      {statuses.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Lead Squadron
                    </label>
                    <select
                      value={squadronId}
                      onChange={(e) => setSquadronId(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      <option value="">All / Joint</option>
                      {(options?.squadrons || []).map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {sq.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Start Time (Local)
                    </label>
                    <input
                      type="datetime-local"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={lat}
                      onChange={(e) => setLat(e.target.value)}
                      placeholder="35.123456"
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={lng}
                      onChange={(e) => setLng(e.target.value)}
                      placeholder="37.654321"
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                    />
                  </div>
                </div>

                {/* Mission Area of Responsibility (AOR) */}
                <div className="rounded-2xl bg-stone-950/60 border border-stone-800 overflow-hidden">
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setMissionAorOpen((prev) => !prev)}
                      className="flex-1 flex items-center gap-2 min-w-0 text-left hover:text-sky-200 transition-colors cursor-pointer"
                    >
                      {missionAorOpen ? (
                        <CaretDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      ) : (
                        <CaretRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      )}
                      <CircleDashed className="w-4 h-4 text-sky-400 shrink-0" weight="duotone" />
                      <span className="text-xs font-semibold uppercase tracking-wider text-stone-200">
                        Mission Area of Responsibility (AOR)
                      </span>
                      {summarizeAor(missionAor) ? (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[10px] font-mono font-semibold truncate max-w-[220px]">
                          {summarizeAor(missionAor)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-stone-500">Optional</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setMapDrawTarget({ kind: 'mission' })}
                      className="h-7 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <MapTrifold className="w-3.5 h-3.5" weight="duotone" />
                      <span>Draw on Map</span>
                    </button>
                  </div>

                  {missionAorOpen && (
                    <div className="px-4 pb-4 pt-2 border-t border-stone-800/80">
                      <AorEditorPanel
                        value={missionAor}
                        onChange={setMissionAor}
                        missionLat={lat}
                        missionLng={lng}
                        radiusPresets={[5, 10, 15, 20, 30]}
                        defaultRadius="10"
                        onDrawOnMap={() => setMapDrawTarget({ kind: 'mission' })}
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Weather Summary
                    </label>
                    <input
                      type="text"
                      value={weather}
                      onChange={(e) => setWeather(e.target.value)}
                      placeholder="e.g. FEW040 270/08KT QNH 29.92"
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Points / XP
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={points}
                      onChange={(e) => setPoints(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-400 mb-1.5">
                    General Overview Briefing (Markdown)
                  </label>
                  <MarkdownEditor
                    value={description}
                    onChange={setDescription}
                    placeholder="Mission overview, tasking summary, and commander intent..."
                    minHeightClass="min-h-[150px]"
                  />
                </div>
              </div>
            )}

            {activeSection === 'smeac' && (
              <div className="space-y-4">
                {SMEAC_FIELDS.map((field) => (
                  <div
                    key={field.key}
                    className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 space-y-2"
                  >
                    <label className="block text-xs font-semibold uppercase tracking-wider text-amber-300">
                      {field.label}
                    </label>
                    <MarkdownEditor
                      value={smeac[field.key] || ''}
                      onChange={(val) =>
                        setSmeac((prev) => ({ ...prev, [field.key]: val }))
                      }
                      placeholder={field.placeholder}
                      minHeightClass="min-h-[100px]"
                    />
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'objectives' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-display font-bold text-stone-100">
                      Mission Objectives
                    </h3>
                    <p className="text-xs text-stone-400">
                      Define tactical objectives pilots need to accomplish during this mission.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setObjectives((prev) => [
                        ...prev,
                        {
                          title: '',
                          points: '25',
                          priority: 'medium',
                          resource_type: 'command_points',
                          status: 'pending',
                          mgrs: '',
                          aor: { ...EMPTY_AOR_DRAFT, radius_nm: '5' },
                          aorOpen: false,
                          squadron_ids: [],
                        },
                      ])
                    }
                    className="h-8 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Objective</span>
                  </button>
                </div>

                {objectives.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-stone-950/60 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                    No objectives added yet. Click &ldquo;Add Objective&rdquo; above.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {objectives.map((obj, idx) => (
                      <div
                        key={idx}
                        draggable
                        onDragStart={() => setDraggingObjIdx(idx)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverObjIdx !== idx) setDragOverObjIdx(idx);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggingObjIdx !== null && draggingObjIdx !== idx) {
                            moveObjective(draggingObjIdx, idx);
                          }
                          setDraggingObjIdx(null);
                          setDragOverObjIdx(null);
                        }}
                        onDragEnd={() => {
                          setDraggingObjIdx(null);
                          setDragOverObjIdx(null);
                        }}
                        className={`p-3.5 rounded-xl bg-stone-950/80 border space-y-2.5 transition-colors ${
                          dragOverObjIdx === idx && draggingObjIdx !== idx
                            ? 'border-amber-400 bg-amber-500/5'
                            : 'border-stone-800'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="p-1 text-stone-500 hover:text-stone-300 cursor-grab active:cursor-grabbing shrink-0"
                            title="Drag to reorder objective"
                          >
                            <DotsSixVertical className="w-4 h-4" weight="bold" />
                          </span>
                          <span className="text-[10px] font-mono font-bold text-stone-500 w-6 text-center shrink-0">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={obj.title}
                            onChange={(e) =>
                              setObjectives((prev) =>
                                prev.map((o, i) =>
                                  i === idx ? { ...o, title: e.target.value } : o
                                )
                              )
                            }
                            placeholder={`Objective #${idx + 1} description`}
                            className="flex-1 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                          />
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveObjective(idx, idx - 1)}
                            title="Move up"
                            className="p-2 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === objectives.length - 1}
                            onClick={() => moveObjective(idx, idx + 1)}
                            title="Move down"
                            className="p-2 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setObjectives((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-2 rounded-lg bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                            title="Remove objective"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Points</label>
                            <input
                              type="number"
                              min={0}
                              value={obj.points}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx ? { ...o, points: e.target.value } : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-amber-300 font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Resource</label>
                            <select
                              value={obj.resource_type}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx ? { ...o, resource_type: e.target.value } : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                            >
                              {(options?.resource_types || FALLBACK_RESOURCE_TYPES).map((rt) => (
                                <option key={rt.value} value={rt.value}>
                                  {rt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Priority</label>
                            <select
                              value={obj.priority}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx
                                      ? { ...o, priority: e.target.value as 'low' | 'medium' | 'high' }
                                      : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                            >
                              <option value="high">High</option>
                              <option value="medium">Medium</option>
                              <option value="low">Low</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Status</label>
                            <select
                              value={obj.status}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx ? { ...o, status: e.target.value } : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                            >
                              <option value="pending">Pending</option>
                              <option value="active">Active</option>
                              <option value="completed">Completed</option>
                              <option value="failed">Failed</option>
                            </select>
                          </div>
                        </div>

                        {/* Tasked Squadrons multi-select pills */}
                        {((options?.squadrons && options.squadrons.length > 0) || squadronsList.length > 0) && (
                          <div className="pt-2 border-t border-stone-800/70 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="block text-[10px] uppercase text-stone-500">
                                Tasked Squadrons {obj.squadron_ids.length === 0 ? '(Any / Joint)' : `(${obj.squadron_ids.length} selected)`}
                              </label>
                              {obj.squadron_ids.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setObjectives((prev) =>
                                      prev.map((o, i) => (i === idx ? { ...o, squadron_ids: [] } : o))
                                    )
                                  }
                                  className="text-[10px] text-stone-400 hover:text-stone-200 cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(options?.squadrons?.length ? options.squadrons : squadronsList).map((sq) => {
                                const isSelected = obj.squadron_ids.includes(sq.id);
                                const detail = squadronsList.find((s) => s.id === sq.id);
                                return (
                                  <button
                                    key={sq.id}
                                    type="button"
                                    onClick={() =>
                                      setObjectives((prev) =>
                                        prev.map((o, i) =>
                                          i === idx
                                            ? {
                                                ...o,
                                                squadron_ids: isSelected
                                                  ? o.squadron_ids.filter((id) => id !== sq.id)
                                                  : [...o.squadron_ids, sq.id],
                                              }
                                            : o
                                        )
                                      )
                                    }
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                      isSelected
                                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200 font-semibold'
                                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                                    }`}
                                    title={sq.name}
                                  >
                                    {detail?.emblemUrl && (
                                      <img
                                        src={detail.emblemUrl}
                                        alt={sq.abbreviation || sq.name}
                                        className="w-3.5 h-3.5 object-contain shrink-0"
                                      />
                                    )}
                                    <span>{sq.abbreviation || sq.name}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Objective Target MGRS & Individual AOR */}
                        <div className="pt-2 border-t border-stone-800/70 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                            <div className="flex-1">
                              <label className="block text-[10px] uppercase text-stone-500 mb-0.5">
                                Target MGRS Grid (Optional)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={obj.mgrs}
                                  onChange={(e) =>
                                    setObjectives((prev) =>
                                      prev.map((o, i) =>
                                        i === idx ? { ...o, mgrs: e.target.value } : o
                                      )
                                    )
                                  }
                                  placeholder="e.g. 37T EE 1234 5678"
                                  className="flex-1 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-mono text-stone-200 placeholder:text-stone-500"
                                />
                                {lat.trim() !== '' &&
                                  lng.trim() !== '' &&
                                  Number.isFinite(Number(lat)) &&
                                  Number.isFinite(Number(lng)) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const computed = toMgrs(Number(lat), Number(lng), 4);
                                        if (computed && computed !== '---') {
                                          setObjectives((prev) =>
                                            prev.map((o, i) =>
                                              i === idx ? { ...o, mgrs: computed } : o
                                            )
                                          );
                                        }
                                      }}
                                      title="Fill MGRS from primary Mission Lat/Lng"
                                      className="h-8 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[10px] font-semibold text-amber-300 whitespace-nowrap cursor-pointer"
                                    >
                                      From Mission
                                    </button>
                                  )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setMapDrawTarget({ kind: 'objective', index: idx })
                                }
                                className="h-8 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-sky-200 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                                title="Click on the tactical map to draw Polygon, Circle, or Box AOR"
                              >
                                <MapTrifold className="w-3.5 h-3.5" weight="duotone" />
                                <span>Draw on Map</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setObjectives((prev) =>
                                    prev.map((o, i) =>
                                      i === idx ? { ...o, aorOpen: !o.aorOpen } : o
                                    )
                                  )
                                }
                                className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                                  obj.aor.type
                                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25'
                                    : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-sky-500/40 hover:text-sky-300'
                                }`}
                              >
                                <CircleDashed className="w-3.5 h-3.5" />
                                <span>
                                  {summarizeAor(obj.aor) || 'AOR Details'}
                                </span>
                                {obj.aorOpen ? (
                                  <CaretDown className="w-3 h-3" />
                                ) : (
                                  <CaretRight className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </div>

                          {obj.aorOpen && (
                            <div className="p-3 rounded-xl bg-stone-900/70 border border-stone-800">
                              <AorEditorPanel
                                value={obj.aor}
                                onChange={(nextAor) =>
                                  setObjectives((prev) =>
                                    prev.map((o, i) =>
                                      i === idx ? { ...o, aor: nextAor } : o
                                    )
                                  )
                                }
                                missionLat={lat}
                                missionLng={lng}
                                objectiveMgrs={obj.mgrs}
                                radiusPresets={[3, 5, 10, 15]}
                                defaultRadius="5"
                                onDrawOnMap={() =>
                                  setMapDrawTarget({ kind: 'objective', index: idx })
                                }
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeSection === 'comms' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-display font-bold text-stone-100">
                      Package &amp; Net Frequencies
                    </h3>
                    <p className="text-xs text-stone-400">
                      Configure mission comms nets, frequencies (MHz), modulation, and band.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFrequencies((prev) => [
                        ...prev,
                        { name: '', frequency: '', modulation: 'AM', band: 'UHF', notes: '' },
                      ])
                    }
                    className="h-8 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Frequency</span>
                  </button>
                </div>

                {frequencies.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-stone-950/60 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                    No frequencies configured yet. Click &ldquo;Add Frequency&rdquo; above.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {frequencies.map((freq, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-2"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={freq.name}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, name: e.target.value } : f))
                              )
                            }
                            placeholder="Net Name (e.g. Strike Common)"
                            className="sm:col-span-4 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                          />
                          <input
                            type="text"
                            value={freq.frequency}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, frequency: e.target.value } : f))
                              )
                            }
                            placeholder="305.000"
                            className="sm:col-span-3 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-amber-300 font-mono"
                          />
                          <select
                            value={freq.modulation || 'AM'}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, modulation: e.target.value } : f))
                              )
                            }
                            className="sm:col-span-2 h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                          >
                            <option value="AM">AM</option>
                            <option value="FM">FM</option>
                          </select>
                          <select
                            value={freq.band || 'UHF'}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, band: e.target.value } : f))
                              )
                            }
                            className="sm:col-span-2 h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                          >
                            <option value="UHF">UHF</option>
                            <option value="VHF">VHF</option>
                            <option value="FM">FM</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setFrequencies((prev) => prev.filter((_, i) => i !== idx))}
                            className="sm:col-span-1 p-1.5 rounded-lg bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer justify-self-end"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={freq.notes || ''}
                          onChange={(e) =>
                            setFrequencies((prev) =>
                              prev.map((f, i) => (i === idx ? { ...f, notes: e.target.value } : f))
                            )
                          }
                          placeholder="Optional notes (e.g. Check-in, AWACS, Tanker)"
                          className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-300"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Pinned Error Banner (always visible regardless of scroll/tab) */}
        {displayedError && (
          <div className="px-6 py-2.5 border-t border-red-500/30 bg-red-950/60 flex items-center gap-2.5 text-xs text-red-200 shrink-0">
            <WarningCircle className="w-4 h-4 text-red-400 shrink-0" weight="fill" />
            <span className="leading-snug">{displayedError}</span>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-stone-800 bg-stone-950/70 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="h-9 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
            <span>{editingMission ? 'Save Mission' : 'Create Mission'}</span>
          </button>
        </div>
      </form>

      <AorMapDrawModal
        isOpen={Boolean(mapDrawTarget)}
        title={
          mapDrawTarget?.kind === 'objective'
            ? `Draw Objective #${mapDrawTarget.index + 1} AOR`
            : 'Draw Mission Area of Responsibility (AOR)'
        }
        subtitle={
          mapDrawTarget?.kind === 'objective'
            ? objectives[mapDrawTarget.index]?.title?.trim() ||
              'Click vertices on the map to define the objective AOR polygon, circle, or box'
            : name.trim() || 'Click vertices on the map to define the mission AOR polygon, circle, or box'
        }
        campaignId={campaignId}
        theatreName={theatreName}
        initialAor={
          mapDrawTarget?.kind === 'objective'
            ? draftToAor(objectives[mapDrawTarget.index]?.aor || EMPTY_AOR_DRAFT)
            : draftToAor(missionAor)
        }
        defaultShape="polygon"
        missionCoords={
          lat.trim() !== '' &&
          lng.trim() !== '' &&
          Number.isFinite(Number(lat)) &&
          Number.isFinite(Number(lng))
            ? { lat: Number(lat), lng: Number(lng) }
            : null
        }
        missionAor={mapDrawTarget?.kind === 'objective' ? draftToAor(missionAor) : null}
        onClose={() => setMapDrawTarget(null)}
        onApply={(result: AorMapDrawResult) => {
          if (!mapDrawTarget) return;
          if (mapDrawTarget.kind === 'mission') {
            setMissionAor(aorToDraft(result.aor, '10'));
            setMissionAorOpen(true);
            if (!lat.trim() && !lng.trim()) {
              setLat(String(result.centerLat));
              setLng(String(result.centerLng));
            }
          } else {
            const targetIdx = mapDrawTarget.index;
            setObjectives((prev) =>
              prev.map((o, i) =>
                i === targetIdx
                  ? {
                      ...o,
                      aor: aorToDraft(result.aor, '5'),
                      mgrs: o.mgrs.trim() ? o.mgrs : result.centerMgrs !== '---' ? result.centerMgrs : o.mgrs,
                      aorOpen: true,
                    }
                  : o
              )
            );
          }
        }}
      />
    </div>,
    document.body
  );
};
