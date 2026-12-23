import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowsLeftRight,
  CaretDown,
  CaretUp,
  CircleNotch,
  Copy,
  Crosshair,
  DotsSixVertical,
  Eye,
  EyeSlash,
  FloppyDisk,
  MagnifyingGlass,
  MapPin,
  MapPinArea,
  Path,
  Plus,
  Trash,
  X,
} from '@phosphor-icons/react';
import {
  createAirbaseProcedure,
  deleteAirbaseProcedure,
  duplicateAirbaseProcedure,
  updateAirbaseProcedure,
} from '../../../services/airbaseProcedureService';
import {
  CampaignMapAirbase,
  CampaignMapNavaid,
  CampaignMapProcedure,
  CampaignMapProcedureWaypoint,
} from '../../../types';
import {
  buildDraftFromProcedure,
  buildNewProcedureDraft,
  buildOverheadPatternWaypoints,
  CanonicalProcedureType,
  normalizeProcedureType,
  OverheadStageKey,
  parseRunwayCourse,
  PROCEDURE_TYPE_DEFAULTS,
  ProcedureEditorDraft,
} from './activeProcedureLayer';
import { autoParseCoordinateOrLocation } from './flightPlanner/helpers';
import { FloatingToolWindow } from './FloatingToolWindow';
import {
  calculateDistanceKm,
  calculateDistanceNm,
  formatCoordinateDdm,
  parseAnyCoordinate,
  toMgrs,
} from './geodesy';

const QUICK_COLOR_SWATCHES = ['#38bdf8', '#06b6d4', '#10b981', '#a855f7', '#f59e0b', '#ef4444'];

const OVERHEAD_STAGES: Array<{ key: OverheadStageKey; label: string; desc: string }> = [
  { key: 'INITIAL', label: 'INITIAL', desc: 'Threshold / entry' },
  { key: 'BREAK', label: 'BREAK', desc: 'Break point P1' },
  { key: 'DOWNWIND', label: 'DOWNWIND', desc: 'Abeam break' },
  { key: 'BASE', label: 'BASE', desc: 'Start base turn' },
  { key: 'FINAL', label: 'FINAL', desc: 'Roll out final' },
];

type FixSearchSuggestion =
  | { kind: 'airfield'; name: string; code: string; lat: number; lng: number }
  | { kind: 'navaid'; ident: string; mgrs: string; lat: number; lng: number };

interface ProcedurePlannerDrawerProps {
  presentation: 'floating' | 'docked';
  isOpen: boolean;
  onClose: () => void;
  zIndex?: number;
  onFocus?: () => void;
  apiBaseUrl: string;
  discordId?: string | null;
  token?: string | null;
  campaignId?: number | null;
  airbases: CampaignMapAirbase[];
  navaids: CampaignMapNavaid[];
  unit: 'nm' | 'km';
  showInactiveDefault?: boolean;
  showInactive?: boolean;
  onToggleShowInactive?: (next: boolean) => void;
  hiddenProcedureIds?: Set<number>;
  onToggleHideProcedure?: (procedureId: number) => void;
  onSetHiddenProcedureIds?: (next: Set<number>) => void;
  draft: ProcedureEditorDraft | null;
  onDraftChange: React.Dispatch<React.SetStateAction<ProcedureEditorDraft | null>>;
  isPlacingOnMap: boolean;
  onTogglePlacingOnMap: () => void;
  mapCenterFallback?: { lat: number; lng: number };
  onPanToPoint: (lat: number, lng: number, zoom?: number) => void;
  onPanToFixIndex: (idx: number) => void;
  onSaved: (proc: CampaignMapProcedure, isNew: boolean) => void;
  onDeleted: (procedureId: number, airbaseId: number) => void;
  onNotify: (level: 'info' | 'success' | 'warning' | 'error', msg: string) => void;
}

export const ProcedurePlannerDrawer: React.FC<ProcedurePlannerDrawerProps> = ({
  presentation,
  isOpen,
  onClose,
  zIndex = 1150,
  onFocus,
  apiBaseUrl,
  discordId,
  token,
  campaignId = null,
  airbases,
  navaids,
  unit,
  showInactiveDefault = false,
  showInactive: controlledShowInactive,
  onToggleShowInactive,
  hiddenProcedureIds,
  onToggleHideProcedure,
  onSetHiddenProcedureIds,
  draft,
  onDraftChange,
  isPlacingOnMap,
  onTogglePlacingOnMap,
  mapCenterFallback = { lat: 35.0, lng: 36.5 },
  onPanToPoint,
  onPanToFixIndex,
  onSaved,
  onDeleted,
  onNotify,
}) => {
  // Library view filters
  const [searchQuery, setSearchQuery] = useState('');
  const [airbaseFilter, setAirbaseFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | CanonicalProcedureType>('all');
  const [internalShowInactive, setInternalShowInactive] = useState(showInactiveDefault);
  const showInactive = controlledShowInactive ?? internalShowInactive;
  const setShowInactive = (next: boolean) => {
    setInternalShowInactive(next);
    onToggleShowInactive?.(next);
  };

  // Busy / confirmation states
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Quick-add coordinate/location bar
  const [quickInput, setQuickInput] = useState('');
  const [quickFixName, setQuickFixName] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionIdx, setSuggestionIdx] = useState(0);
  const quickWrapRef = useRef<HTMLDivElement | null>(null);

  // Overhead P0 coordinate entry
  const [p0CoordInput, setP0CoordInput] = useState('');

  // Per-fix coordinate editor & drag reorder
  const [expandedCoordIdx, setExpandedCoordIdx] = useState<number | null>(null);
  const [coordEditText, setCoordEditText] = useState('');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  useEffect(() => {
    setExpandedCoordIdx(null);
    setCoordEditText('');
    setQuickInput('');
    setQuickFixName('');
    setP0CoordInput('');
  }, [draft?.id, draft?.type]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (quickWrapRef.current && !quickWrapRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const manageableAirbases = useMemo(
    () =>
      [...airbases]
        .filter((ab) => typeof ab.id === 'number' && ab.id > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [airbases]
  );

  const allProcedures = useMemo(() => {
    const rows: Array<{ proc: CampaignMapProcedure; airbase: CampaignMapAirbase }> = [];
    airbases.forEach((ab) => {
      (ab.procedures || []).forEach((proc) => {
        if (!showInactive && proc.is_active === false) return;
        rows.push({ proc, airbase: ab });
      });
    });
    return rows.sort((a, b) => {
      const abCmp = a.airbase.name.localeCompare(b.airbase.name);
      if (abCmp !== 0) return abCmp;
      return a.proc.name.localeCompare(b.proc.name);
    });
  }, [airbases, showInactive]);

  const filteredProcedures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allProcedures.filter(({ proc, airbase }) => {
      if (airbaseFilter !== 'all') {
        const matchesId = airbase.id && String(airbase.id) === airbaseFilter;
        const matchesName = airbase.name === airbaseFilter;
        if (!matchesId && !matchesName) return false;
      }
      if (typeFilter !== 'all' && normalizeProcedureType(proc.type) !== typeFilter) {
        return false;
      }
      if (q) {
        const hay = [proc.name, airbase.name, airbase.icao || '', proc.runway || '', proc.type_label || proc.type]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allProcedures, airbaseFilter, typeFilter, searchQuery]);

  const filteredHiddenCount = useMemo(() => {
    if (!hiddenProcedureIds || hiddenProcedureIds.size === 0) return 0;
    return filteredProcedures.filter(({ proc }) => hiddenProcedureIds.has(proc.id)).length;
  }, [filteredProcedures, hiddenProcedureIds]);

  const allFilteredHidden =
    filteredProcedures.length > 0 && filteredHiddenCount === filteredProcedures.length;

  const handleToggleAllFilteredVisibility = () => {
    if (!onSetHiddenProcedureIds) return;
    const next = new Set(hiddenProcedureIds || []);
    if (allFilteredHidden) {
      filteredProcedures.forEach(({ proc }) => next.delete(proc.id));
    } else {
      filteredProcedures.forEach(({ proc }) => next.add(proc.id));
    }
    onSetHiddenProcedureIds(next);
  };

  const detectedQuickCoord = useMemo(() => {
    const trimmed = quickInput.trim();
    if (!trimmed) return null;
    return parseAnyCoordinate(trimmed);
  }, [quickInput]);

  const quickSuggestions: FixSearchSuggestion[] = useMemo(() => {
    const q = quickInput.trim().toLowerCase();
    if (!q || detectedQuickCoord) return [];
    const results: FixSearchSuggestion[] = [];

    airbases
      .filter((a) => {
        const name = (a.name || '').toLowerCase();
        const code = (a.code || a.icao || '').toLowerCase();
        return name.includes(q) || code.includes(q);
      })
      .slice(0, 5)
      .forEach((a) => {
        if (Number.isFinite(a.lat) && Number.isFinite(a.lng)) {
          results.push({
            kind: 'airfield',
            name: a.name,
            code: a.code || a.icao || '',
            lat: Number(a.lat),
            lng: Number(a.lng),
          });
        }
      });

    (navaids || [])
      .filter((n) => (n.ident || n.name || '').toLowerCase().includes(q))
      .slice(0, 6)
      .forEach((n) => {
        const lat = Number(n.coordinates?.lat ?? n.lat ?? NaN);
        const lng = Number(n.coordinates?.lon ?? n.coordinates?.lng ?? n.lng ?? NaN);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          results.push({
            kind: 'navaid',
            ident: n.ident || n.name || 'NAVAID',
            mgrs: n.mgrs || '',
            lat,
            lng,
          });
        }
      });

    return results.slice(0, 10);
  }, [quickInput, detectedQuickCoord, airbases, navaids]);

  const totalDistanceDisplay = useMemo(() => {
    if (!draft || draft.type === 'overhead_pattern' || draft.fixes.length < 2) {
      return unit === 'km' ? '0.0 km' : '0.0 NM';
    }
    let total = 0;
    for (let i = 0; i < draft.fixes.length - 1; i++) {
      const a = draft.fixes[i];
      const b = draft.fixes[i + 1];
      total +=
        unit === 'km'
          ? calculateDistanceKm(Number(a.lat), Number(a.lng), Number(b.lat), Number(b.lng))
          : calculateDistanceNm(Number(a.lat), Number(a.lng), Number(b.lat), Number(b.lng));
    }
    return unit === 'km' ? `${total.toFixed(1)} km` : `${total.toFixed(1)} NM`;
  }, [draft, unit]);

  const handleStartNew = () => {
    const selectedAb =
      airbaseFilter !== 'all'
        ? manageableAirbases.find(
            (ab) => String(ab.id) === airbaseFilter || ab.name === airbaseFilter
          ) || manageableAirbases[0]
        : manageableAirbases[0] || airbases[0] || null;

    const nextDraft = buildNewProcedureDraft(
      selectedAb || null,
      mapCenterFallback,
      typeFilter === 'all' ? 'departure' : typeFilter
    );
    onDraftChange(nextDraft);
    if (selectedAb && Number.isFinite(selectedAb.lat) && Number.isFinite(selectedAb.lng)) {
      onPanToPoint(selectedAb.lat, selectedAb.lng, 10);
    }
  };

  const handleStartEdit = (proc: CampaignMapProcedure) => {
    const nextDraft = buildDraftFromProcedure(proc, airbases);
    onDraftChange(nextDraft);
    const firstPt =
      nextDraft.type === 'overhead_pattern'
        ? nextDraft.overhead.p0
        : nextDraft.fixes[0]
          ? { lat: Number(nextDraft.fixes[0].lat), lng: Number(nextDraft.fixes[0].lng) }
          : null;
    if (firstPt && Number.isFinite(firstPt.lat) && Number.isFinite(firstPt.lng)) {
      onPanToPoint(firstPt.lat, firstPt.lng, nextDraft.type === 'overhead_pattern' ? 12 : 10);
    }
  };

  const handleDuplicate = async (proc: CampaignMapProcedure) => {
    setBusyId(proc.id);
    try {
      const created = await duplicateAirbaseProcedure(apiBaseUrl, proc.id, { discordId, token });
      onSaved(created, true);
      onNotify('success', `Duplicated "${proc.name}" as "${created.name}".`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to duplicate procedure.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (proc: CampaignMapProcedure) => {
    setBusyId(proc.id);
    try {
      await deleteAirbaseProcedure(apiBaseUrl, proc.id, { discordId, token });
      setConfirmDeleteId(null);
      if (draft?.id === proc.id) {
        onDraftChange(null);
      }
      onDeleted(proc.id, proc.airbase_id);
      onNotify('success', `Deleted procedure "${proc.name}".`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to delete procedure.');
    } finally {
      setBusyId(null);
    }
  };

  const appendFix = (lat: number, lng: number, explicitName?: string) => {
    onDraftChange((prev) => {
      if (!prev) return prev;
      const idx = prev.fixes.length + 1;
      let defaultName = `FIX ${idx}`;
      if (idx === 1 && prev.type === 'departure') defaultName = 'DEP';
      else if (idx === 1 && (prev.type === 'arrival' || prev.type === 'approach')) defaultName = 'IAF';
      const newFix: CampaignMapProcedureWaypoint = {
        name: (explicitName || '').trim() || defaultName,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        alt: prev.initial_altitude ?? 3000,
        speed: 250,
        type: 'FIX',
        is_fix: true,
        remarks: null,
      };
      return { ...prev, fixes: [...prev.fixes, newFix] };
    });
    onPanToPoint(lat, lng);
  };

  const handleSelectSuggestion = (item: FixSearchSuggestion) => {
    const label =
      quickFixName.trim() ||
      (item.kind === 'airfield' ? (item.code ? `${item.name} (${item.code})` : item.name) : item.ident);
    appendFix(item.lat, item.lng, label);
    setQuickInput('');
    setQuickFixName('');
    setShowSuggestions(false);
  };

  const handleQuickAddSubmit = () => {
    const q = quickInput.trim();
    if (!q) return;

    if (!detectedQuickCoord && showSuggestions && quickSuggestions.length > 0) {
      const idx = Math.max(0, Math.min(suggestionIdx, quickSuggestions.length - 1));
      handleSelectSuggestion(quickSuggestions[idx]);
      return;
    }

    const parsed = autoParseCoordinateOrLocation(q, airbases, navaids);
    if (parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
      appendFix(parsed.lat, parsed.lng, quickFixName.trim() || parsed.name);
      setQuickInput('');
      setQuickFixName('');
      setShowSuggestions(false);
      return;
    }

    onNotify('warning', 'Could not parse coordinate (DDM, DMS, Decimal, MGRS) or find matching airfield/NAVAID.');
  };

  const handleApplyP0Coord = () => {
    const q = p0CoordInput.trim();
    if (!q) return;
    const parsed = autoParseCoordinateOrLocation(q, airbases, navaids);
    if (!parsed || !Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lng)) {
      onNotify('warning', 'Could not parse P0 coordinate or find matching location.');
      return;
    }
    const lat = Number(parsed.lat.toFixed(6));
    const lng = Number(parsed.lng.toFixed(6));
    onDraftChange((prev) =>
      prev ? { ...prev, overhead: { ...prev.overhead, p0: { lat, lng } } } : prev
    );
    setP0CoordInput('');
    onPanToPoint(lat, lng, 12);
    onNotify('info', `Moved P0 anchor to ${formatCoordinateDdm(lat, lng)}.`);
  };

  const handleUpdateFixCoordFromString = (idx: number) => {
    const parsed = parseAnyCoordinate(coordEditText);
    if (!parsed) {
      onNotify('warning', 'Enter a valid DDM, DMS, Decimal, or MGRS coordinate.');
      return;
    }
    const lat = Number(parsed.lat.toFixed(6));
    const lng = Number(parsed.lng.toFixed(6));
    onDraftChange((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        fixes: prev.fixes.map((f, i) => (i === idx ? { ...f, lat, lng } : f)),
      };
    });
    setCoordEditText('');
    onPanToPoint(lat, lng);
    onNotify('info', `Updated fix #${idx + 1} (${parsed.detectedFormat}).`);
  };

  const handleReorderFix = (fromIdx: number, toIdx: number) => {
    onDraftChange((prev) => {
      if (!prev || fromIdx === toIdx) return prev;
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.fixes.length || toIdx >= prev.fixes.length) {
        return prev;
      }
      const next = [...prev.fixes];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, fixes: next };
    });
  };

  const handleReverseFixes = () => {
    onDraftChange((prev) =>
      prev ? { ...prev, fixes: [...prev.fixes].reverse() } : prev
    );
  };

  const handleTypeChange = (nextType: CanonicalProcedureType) => {
    const nextMeta = PROCEDURE_TYPE_DEFAULTS[nextType];
    onDraftChange((prev) => {
      if (!prev) return prev;
      const ab = airbases.find((a) => (prev.airbase_id && a.id === prev.airbase_id) || a.name === prev.airbase_name);
      const nextP0 =
        prev.overhead.p0.lat !== 0 || prev.overhead.p0.lng !== 0
          ? prev.overhead.p0
          : ab && Number.isFinite(ab.lat) && Number.isFinite(ab.lng)
            ? { lat: ab.lat, lng: ab.lng }
            : mapCenterFallback;
      return {
        ...prev,
        type: nextType,
        color: nextMeta.defaultColor,
        overhead: {
          ...prev.overhead,
          p0: nextP0,
          course: parseRunwayCourse(prev.runway) ?? prev.overhead.course,
        },
      };
    });
  };

  const handleSave = async () => {
    if (!draft) return;

    const trimmedName = draft.name.trim();
    if (!trimmedName) {
      onNotify('warning', 'Please enter a procedure name.');
      return;
    }

    if (!draft.airbase_id && !draft.airbase_name.trim()) {
      onNotify('warning', 'Please select an airbase for this procedure.');
      return;
    }

    const waypoints =
      draft.type === 'overhead_pattern'
        ? buildOverheadPatternWaypoints(draft)
        : draft.fixes.map((f, i) => ({
            name: (f.name || '').trim() || `FIX ${i + 1}`,
            lat: Number(Number(f.lat).toFixed(6)),
            lng: Number(Number(f.lng).toFixed(6)),
            alt:
              f.alt !== undefined && f.alt !== null && String(f.alt) !== ''
                ? Math.round(Number(f.alt))
                : draft.initial_altitude ?? null,
            speed:
              f.speed !== undefined && f.speed !== null && String(f.speed) !== ''
                ? Math.round(Number(f.speed))
                : null,
            type: f.type || 'FIX',
            is_fix: true,
            remarks: f.remarks ? String(f.remarks).trim() : null,
          }));

    if (waypoints.length < 2) {
      onNotify('warning', 'Place or enter at least 2 fixes before saving.');
      return;
    }

    const payload = {
      airbase_id: draft.airbase_id || undefined,
      campaign_id: !draft.airbase_id && campaignId ? campaignId : undefined,
      airbase_name: !draft.airbase_id ? draft.airbase_name : undefined,
      name: trimmedName,
      type: draft.type,
      runway: draft.runway.trim() ? draft.runway.trim().toUpperCase() : null,
      initial_altitude:
        draft.initial_altitude !== null && Number.isFinite(draft.initial_altitude)
          ? Math.round(draft.initial_altitude)
          : null,
      color: draft.color || PROCEDURE_TYPE_DEFAULTS[draft.type].defaultColor,
      description: draft.description.trim() || null,
      is_active: draft.is_active,
      waypoints,
    };

    setIsSaving(true);
    try {
      const saved = draft.id
        ? await updateAirbaseProcedure(apiBaseUrl, draft.id, payload, { discordId, token })
        : await createAirbaseProcedure(apiBaseUrl, payload, { discordId, token });
      onSaved(saved, !draft.id);
      onDraftChange(null);
      onNotify(
        'success',
        `${draft.id ? 'Updated' : 'Created'} procedure "${saved.name}" for ${
          saved.airbase_name || draft.airbase_name
        }.`
      );
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to save procedure.');
    } finally {
      setIsSaving(false);
    }
  };

  const bodyContent = !draft ? (
    /* ======================== BROWSE / LIBRARY VIEW ======================== */
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="p-3 border-b border-stone-800 space-y-2.5 shrink-0 bg-stone-950/50">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SID, STAR, runway, airbase..."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-stone-900 border border-stone-700/80 text-xs text-stone-100 placeholder:text-stone-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleStartNew}
            disabled={manageableAirbases.length === 0}
            className="h-8 px-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" weight="bold" />
            <span>New</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={airbaseFilter}
            onChange={(e) => setAirbaseFilter(e.target.value)}
            className="flex-1 h-7 px-2 rounded-lg bg-stone-900 border border-stone-700/80 text-xs text-stone-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Airbases ({allProcedures.length})</option>
            {manageableAirbases.map((ab) => (
              <option key={ab.id} value={String(ab.id)}>
                {ab.name} {ab.icao ? `(${ab.icao})` : ''} — {(ab.procedures || []).length}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowInactive(!showInactive)}
            title="Toggle inactive procedures"
            className={`h-7 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
              showInactive
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-stone-900 border-stone-700/80 text-stone-400 hover:text-stone-200'
            }`}
          >
            {showInactive ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
            <span>Inactive</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'departure', label: 'SID' },
                { key: 'arrival', label: 'STAR' },
                { key: 'approach', label: 'IAP' },
                { key: 'overhead_pattern', label: 'Overhead' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setTypeFilter(chip.key)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                  typeFilter === chip.key
                    ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                    : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {onSetHiddenProcedureIds && filteredProcedures.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAllFilteredVisibility}
              title={
                allFilteredHidden
                  ? 'Show all listed procedures on map'
                  : 'Hide all listed procedures from map'
              }
              className="px-2 py-0.5 rounded-md text-[11px] font-semibold border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-300 flex items-center gap-1 cursor-pointer shrink-0"
            >
              {allFilteredHidden ? (
                <>
                  <Eye className="w-3 h-3 text-cyan-400" />
                  <span>Show All</span>
                </>
              ) : (
                <>
                  <EyeSlash className="w-3 h-3 text-stone-400" />
                  <span>Hide All</span>
                </>
              )}
              {filteredHiddenCount > 0 && (
                <span className="ml-0.5 px-1 rounded bg-stone-800 text-amber-300 font-mono text-[10px]">
                  {filteredHiddenCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
        {manageableAirbases.length === 0 ? (
          <div className="p-5 rounded-xl border border-dashed border-stone-800 bg-stone-900/50 text-center text-xs text-stone-400">
            No catalog airbases are configured for this theatre yet.
          </div>
        ) : filteredProcedures.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-stone-800 bg-stone-900/50 text-center space-y-2">
            <Path className="w-8 h-8 text-stone-600 mx-auto" />
            <p className="text-xs text-stone-400">
              No procedures match the current filter.
            </p>
            <button
              type="button"
              onClick={handleStartNew}
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              <span>Create First Procedure</span>
            </button>
          </div>
        ) : (
          filteredProcedures.map(({ proc, airbase }) => {
            const normType = normalizeProcedureType(proc.type);
            const meta = PROCEDURE_TYPE_DEFAULTS[normType];
            const procColor = proc.color || meta.defaultColor;
            const keyFixes =
              normType === 'overhead_pattern'
                ? (proc.waypoints || []).filter(
                    (w) => w.is_fix === true || w.type !== 'CURVE'
                  )
                : (proc.waypoints || []).filter((w) => w.type !== 'CURVE' && w.is_curve !== true);
            const firstFix = proc.waypoints?.[0];
            const isBusy = busyId === proc.id;
            const isHiddenOnMap = Boolean(hiddenProcedureIds?.has(proc.id));

            return (
              <div
                key={proc.id}
                className={`rounded-xl border p-2.5 space-y-2 transition ${
                  proc.is_active === false
                    ? 'bg-stone-900/40 border-stone-800/70 opacity-75'
                    : isHiddenOnMap
                      ? 'bg-stone-900/50 border-stone-800/80 opacity-80'
                      : 'bg-stone-900/80 border-stone-800 hover:border-stone-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="w-2.5 h-2.5 rotate-45 rounded-[1px] shrink-0"
                        style={{ backgroundColor: procColor }}
                      />
                      <span className="font-bold text-xs text-stone-100 truncate">
                        {proc.name}
                      </span>
                      <span
                        className="px-1.5 py-0.2 rounded text-[10px] font-bold uppercase border"
                        style={{
                          color: procColor,
                          borderColor: `${procColor}55`,
                          backgroundColor: `${procColor}1a`,
                        }}
                      >
                        {meta.shortLabel}
                      </span>
                      {proc.is_active === false && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold uppercase bg-stone-800 text-stone-400 border border-stone-700">
                          Inactive
                        </span>
                      )}
                      {isHiddenOnMap && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold uppercase bg-amber-500/10 text-amber-300/90 border border-amber-500/30">
                          Hidden on map
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-1 flex items-center gap-1.5 flex-wrap font-mono">
                      <span className="font-sans text-stone-300">{airbase.name}</span>
                      {proc.runway && <span>· RWY {proc.runway}</span>}
                      {proc.initial_altitude ? <span>· {proc.initial_altitude}ft</span> : null}
                      <span>· {keyFixes.length} fixes</span>
                    </div>
                  </div>
                  {onToggleHideProcedure && (
                    <button
                      type="button"
                      onClick={() => onToggleHideProcedure(proc.id)}
                      title={isHiddenOnMap ? 'Show on map' : 'Hide on map'}
                      className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                        isHiddenOnMap
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                          : 'bg-stone-800/80 border-stone-700 text-stone-300 hover:text-cyan-300 hover:border-cyan-500/40'
                      }`}
                    >
                      {isHiddenOnMap ? (
                        <EyeSlash className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {confirmDeleteId === proc.id ? (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-800">
                    <span className="text-[11px] text-rose-300 font-semibold">
                      Delete this procedure?
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-0.5 rounded bg-stone-800 text-stone-300 text-[11px] font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(proc)}
                        className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? 'Deleting...' : 'Confirm'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 pt-1.5 border-t border-stone-800/80">
                    <button
                      type="button"
                      onClick={() => {
                        if (firstFix && Number.isFinite(Number(firstFix.lat)) && Number.isFinite(Number(firstFix.lng))) {
                          onPanToPoint(Number(firstFix.lat), Number(firstFix.lng), 11);
                        } else if (Number.isFinite(airbase.lat) && Number.isFinite(airbase.lng)) {
                          onPanToPoint(airbase.lat, airbase.lng, 11);
                        }
                      }}
                      className="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      title="Pan map to procedure"
                    >
                      <Crosshair className="w-3 h-3 text-cyan-400" />
                      <span>Pan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(proc)}
                      className="flex-1 px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold cursor-pointer"
                    >
                      Edit Visually
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDuplicate(proc)}
                      className="p-1.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-amber-300 cursor-pointer disabled:opacity-40"
                      title="Duplicate procedure"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(proc.id)}
                      className="p-1.5 rounded bg-stone-800 hover:bg-rose-950 text-stone-400 hover:text-rose-400 cursor-pointer disabled:opacity-40"
                      title="Delete procedure"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  ) : (
    /* ======================== VISUAL EDITOR VIEW ======================== */
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Sub-header */}
      <div className="px-3 py-2 border-b border-stone-800 bg-stone-950/60 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onDraftChange(null)}
          className="text-xs text-stone-400 hover:text-stone-100 flex items-center gap-1 font-semibold cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Procedures</span>
        </button>
        <span className="text-[11px] font-mono font-bold text-cyan-300 truncate">
          {draft.id ? `Editing #${draft.id}` : 'New Procedure'}
        </span>
      </div>

      {/* Scrollable Editor Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
        {/* Details Section */}
        <div className="p-2.5 rounded-xl bg-stone-900/70 border border-stone-800 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-0.5">
                Airbase
              </label>
              {manageableAirbases.length > 0 ? (
                <select
                  value={draft.airbase_id ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const ab = manageableAirbases.find((a) => a.id === id) || null;
                    onDraftChange((prev) =>
                      prev
                        ? {
                            ...prev,
                            airbase_id: id,
                            airbase_name: ab?.name || prev.airbase_name,
                          }
                        : prev
                    );
                    if (ab && Number.isFinite(ab.lat) && Number.isFinite(ab.lng)) {
                      onPanToPoint(ab.lat, ab.lng, 10);
                    }
                  }}
                  className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:border-cyan-400 focus:outline-none"
                >
                  {!draft.airbase_id && (
                    <option value="">{draft.airbase_name || 'Select Airbase...'}</option>
                  )}
                  {manageableAirbases.map((ab) => (
                    <option key={ab.id} value={ab.id!}>
                      {ab.name} {ab.icao ? `(${ab.icao})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="h-7 px-2 rounded bg-stone-950 border border-stone-800 text-stone-300 flex items-center text-xs">
                  {draft.airbase_name || 'Unknown Airbase'}
                </div>
              )}
            </div>

            <div className="col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-0.5">
                Procedure Name / Identifier
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) =>
                  onDraftChange((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                placeholder="e.g. KOBLE 1A, OMAM 31L DEP"
                className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 text-stone-100 font-semibold text-xs focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-0.5">
                Type
              </label>
              <select
                value={draft.type}
                onChange={(e) => handleTypeChange(e.target.value as CanonicalProcedureType)}
                className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:border-cyan-400 focus:outline-none"
              >
                <option value="departure">Departure (SID)</option>
                <option value="arrival">Arrival (STAR)</option>
                <option value="approach">Approach (IAP)</option>
                <option value="overhead_pattern">Overhead Pattern</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-0.5">
                Runway
              </label>
              <input
                type="text"
                value={draft.runway}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  onDraftChange((prev) => {
                    if (!prev) return prev;
                    const parsedCourse = prev.type === 'overhead_pattern' ? parseRunwayCourse(val) : null;
                    return {
                      ...prev,
                      runway: val,
                      overhead:
                        parsedCourse !== null
                          ? { ...prev.overhead, course: parsedCourse }
                          : prev.overhead,
                    };
                  });
                }}
                placeholder="e.g. 21L, ALL"
                className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 text-stone-100 font-mono uppercase font-bold text-xs focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-0.5">
                Initial Alt (ft MSL)
              </label>
              <input
                type="number"
                value={draft.initial_altitude ?? ''}
                onChange={(e) =>
                  onDraftChange((prev) =>
                    prev
                      ? {
                          ...prev,
                          initial_altitude: e.target.value === '' ? null : Number(e.target.value),
                        }
                      : prev
                  )
                }
                placeholder="3000"
                className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 text-stone-100 font-mono text-xs focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-0.5">
                Status
              </label>
              <button
                type="button"
                onClick={() =>
                  onDraftChange((prev) => (prev ? { ...prev, is_active: !prev.is_active } : prev))
                }
                className={`w-full h-7 px-2 rounded border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  draft.is_active
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-stone-950 border-stone-700 text-stone-400'
                }`}
              >
                {draft.is_active ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                <span>{draft.is_active ? 'Active' : 'Hidden'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Route Color
            </span>
            <div className="flex items-center gap-1.5">
              {QUICK_COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() =>
                    onDraftChange((prev) => (prev ? { ...prev, color: hex } : prev))
                  }
                  style={{ backgroundColor: hex }}
                  className={`w-4 h-4 rounded-full cursor-pointer border transition ${
                    draft.color.toLowerCase() === hex.toLowerCase()
                      ? 'border-white scale-115'
                      : 'border-stone-700 opacity-80 hover:opacity-100'
                  }`}
                  title={hex}
                />
              ))}
              <input
                type="color"
                value={draft.color}
                onChange={(e) =>
                  onDraftChange((prev) => (prev ? { ...prev, color: e.target.value } : prev))
                }
                className="w-6 h-5 rounded border border-stone-700 bg-transparent cursor-pointer p-0"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-0.5">
              ATC Instructions / Description
            </label>
            <textarea
              rows={2}
              value={draft.description}
              onChange={(e) =>
                onDraftChange((prev) => (prev ? { ...prev, description: e.target.value } : prev))
              }
              placeholder="Climb runway heading to 2500 then turn left direct..."
              className="w-full px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:border-cyan-400 focus:outline-none resize-none"
            />
          </div>
        </div>

        {/* Click-to-place toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlacingOnMap}
            className={`flex-1 py-1.5 px-2.5 rounded-lg border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition ${
              isPlacingOnMap
                ? draft.type === 'overhead_pattern'
                  ? 'bg-purple-500/20 border-purple-400 text-purple-200'
                  : 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" weight="duotone" />
            <span>
              {isPlacingOnMap
                ? draft.type === 'overhead_pattern'
                  ? 'Map Click Moves P0 Anchor'
                  : 'Click Map to Place Fixes (Active)'
                : draft.type === 'overhead_pattern'
                  ? 'Click Map to Set P0'
                  : 'Enable Click-to-Place Fixes'}
            </span>
          </button>
        </div>

        {draft.type === 'overhead_pattern' ? (
          /* ======================== OVERHEAD PATTERN CONTROLS ======================== */
          <div className="p-2.5 rounded-xl bg-purple-950/25 border border-purple-500/40 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-purple-200">Pattern Geometry</span>
              <div className="flex items-center gap-1">
                {(['Left', 'Right'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() =>
                      onDraftChange((prev) =>
                        prev ? { ...prev, overhead: { ...prev.overhead, turnDir: dir } } : prev
                      )
                    }
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer ${
                      draft.overhead.turnDir === dir
                        ? 'bg-purple-600 text-white'
                        : 'bg-stone-900 text-stone-400 hover:text-stone-200 border border-stone-700'
                    }`}
                  >
                    {dir === 'Left' ? '↰ Left' : '↱ Right'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-stone-400 mb-0.5">
                  Course (°)
                </label>
                <input
                  type="number"
                  min={0}
                  max={360}
                  value={draft.overhead.course}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const norm = Number.isFinite(val) ? ((Math.round(val) % 360) + 360) % 360 : 0;
                    onDraftChange((prev) =>
                      prev ? { ...prev, overhead: { ...prev.overhead, course: norm } } : prev
                    );
                  }}
                  className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 font-mono text-stone-100 text-xs focus:border-purple-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-stone-400 mb-0.5">
                  Length (NM)
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={20}
                  step={0.1}
                  value={draft.overhead.lengthNm}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isFinite(val)) return;
                    onDraftChange((prev) =>
                      prev
                        ? {
                            ...prev,
                            overhead: {
                              ...prev.overhead,
                              lengthNm: Math.max(0.5, Math.min(20, val)),
                            },
                          }
                        : prev
                    );
                  }}
                  className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 font-mono text-stone-100 text-xs focus:border-purple-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-stone-400 mb-0.5">
                  Width (NM)
                </label>
                <input
                  type="number"
                  min={0.3}
                  max={10}
                  step={0.1}
                  value={draft.overhead.widthNm}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isFinite(val)) return;
                    onDraftChange((prev) =>
                      prev
                        ? {
                            ...prev,
                            overhead: {
                              ...prev.overhead,
                              widthNm: Math.max(0.3, Math.min(10, val)),
                            },
                          }
                        : prev
                    );
                  }}
                  className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 font-mono text-stone-100 text-xs focus:border-purple-400 focus:outline-none"
                />
              </div>
            </div>

            {/* P0 Anchor Coordinates */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-stone-400">
                <span className="font-bold uppercase">P0 Anchor Coordinate</span>
                <span className="font-mono text-purple-200">
                  {formatCoordinateDdm(draft.overhead.p0.lat, draft.overhead.p0.lng)}
                </span>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={p0CoordInput}
                  onChange={(e) => setP0CoordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyP0Coord();
                    }
                  }}
                  placeholder="Paste DDM, DMS, Decimal, MGRS, or Airfield..."
                  className="flex-1 h-7 px-2 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100 placeholder:text-stone-500 font-mono focus:border-purple-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyP0Coord}
                  className="h-7 px-2.5 rounded bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  Set P0
                </button>
              </div>
            </div>

            {/* 5 Stages Alt / Speed */}
            <div className="space-y-1 pt-1 border-t border-purple-500/30">
              <div className="grid grid-cols-12 gap-1 text-[10px] font-mono uppercase text-stone-400 px-1">
                <span className="col-span-5">Stage</span>
                <span className="col-span-3">Alt (ft)</span>
                <span className="col-span-4">Speed (kts)</span>
              </div>
              {OVERHEAD_STAGES.map((stg) => {
                const stgVal = draft.overhead.stages[stg.key];
                return (
                  <div key={stg.key} className="grid grid-cols-12 gap-1 items-center px-1">
                    <div className="col-span-5 min-w-0">
                      <div className="text-[11px] font-mono font-bold text-purple-200 leading-tight">
                        {stg.label}
                      </div>
                      <div className="text-[10px] text-stone-500 truncate">{stg.desc}</div>
                    </div>
                    <input
                      type="number"
                      value={stgVal?.alt ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        onDraftChange((prev) =>
                          prev
                            ? {
                                ...prev,
                                overhead: {
                                  ...prev.overhead,
                                  stages: {
                                    ...prev.overhead.stages,
                                    [stg.key]: {
                                      ...prev.overhead.stages[stg.key],
                                      alt: raw === '' ? null : Number(raw),
                                    },
                                  },
                                },
                              }
                            : prev
                        );
                      }}
                      className="col-span-3 h-6 px-1.5 rounded bg-stone-950 border border-stone-700 font-mono text-[11px] text-stone-100 focus:border-purple-400 focus:outline-none"
                    />
                    <input
                      type="number"
                      value={stgVal?.speed ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        onDraftChange((prev) =>
                          prev
                            ? {
                                ...prev,
                                overhead: {
                                  ...prev.overhead,
                                  stages: {
                                    ...prev.overhead.stages,
                                    [stg.key]: {
                                      ...prev.overhead.stages[stg.key],
                                      speed: raw === '' ? null : Number(raw),
                                    },
                                  },
                                },
                              }
                            : prev
                        );
                      }}
                      className="col-span-4 h-6 px-1.5 rounded bg-stone-950 border border-stone-700 font-mono text-[11px] text-stone-100 focus:border-purple-400 focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>

            <div className="text-[10px] text-purple-200/80 bg-purple-950/40 p-2 rounded border border-purple-800/40">
              Drag the <b>P0</b> anchor to move the threshold, or drag the amber <b>Break</b> handle to rotate heading and leg length.
            </div>
          </div>
        ) : (
          /* ======================== LINEAR FIXES PLANNER ======================== */
          <>
            {/* Quick Coordinate / Airfield / NAVAID Add Bar */}
            <div ref={quickWrapRef} className="p-2.5 rounded-xl bg-stone-900/70 border border-stone-800 space-y-2 relative">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Add Fix by Coordinate, Airfield, or NAVAID
                </span>
                {detectedQuickCoord && (
                  <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
                    {detectedQuickCoord.detectedFormat}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={quickFixName}
                  onChange={(e) => setQuickFixName(e.target.value)}
                  placeholder="Fix name (opt)"
                  className="w-28 h-8 px-2 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 font-mono placeholder:text-stone-500 focus:border-cyan-400 focus:outline-none shrink-0"
                />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={quickInput}
                    onFocus={() => setShowSuggestions(true)}
                    onChange={(e) => {
                      setQuickInput(e.target.value);
                      setShowSuggestions(true);
                      setSuggestionIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickAddSubmit();
                      } else if (e.key === 'ArrowDown' && quickSuggestions.length > 0) {
                        e.preventDefault();
                        setSuggestionIdx((i) => (i + 1) % quickSuggestions.length);
                      } else if (e.key === 'ArrowUp' && quickSuggestions.length > 0) {
                        e.preventDefault();
                        setSuggestionIdx((i) => (i - 1 + quickSuggestions.length) % quickSuggestions.length);
                      } else if (e.key === 'Escape') {
                        setShowSuggestions(false);
                      }
                    }}
                    placeholder="DDM, DMS, Decimal, MGRS, or search..."
                    className="w-full h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 font-mono placeholder:text-stone-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleQuickAddSubmit}
                  className="h-8 px-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shrink-0 cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" weight="bold" />
                </button>
              </div>

              {showSuggestions && quickSuggestions.length > 0 && (
                <div className="absolute left-2.5 right-2.5 top-full -mt-1 z-50 rounded-lg bg-stone-950 border border-stone-700 shadow-2xl max-h-48 overflow-y-auto divide-y divide-stone-800">
                  {quickSuggestions.map((item, idx) => (
                    <button
                      key={`${item.kind}-${idx}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectSuggestion(item);
                      }}
                      onMouseEnter={() => setSuggestionIdx(idx)}
                      className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between cursor-pointer ${
                        idx === suggestionIdx
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-stone-200 hover:bg-stone-800'
                      }`}
                    >
                      <span className="truncate font-semibold">
                        {item.kind === 'airfield' ? `✈ ${item.name}` : `▲ ${item.ident}`}
                      </span>
                      <span className="font-mono text-[10px] text-stone-400 ml-2 shrink-0">
                        {item.kind === 'airfield' ? item.code : item.mgrs}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="text-[10px] text-stone-500 flex items-center justify-between gap-2">
                <span>Click map to append · Click line to split · Drag to move · Alt+Click to remove</span>
              </div>
            </div>

            {/* Route Stats Bar */}
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-stone-900/80 border border-stone-800">
              <div className="flex items-center gap-3 text-[11px] font-mono">
                <span className="text-stone-300">
                  <strong className="text-cyan-300">{draft.fixes.length}</strong> fixes
                </span>
                <span className="text-stone-300">
                  <strong className="text-amber-300">{totalDistanceDisplay}</strong>
                </span>
              </div>
              <button
                type="button"
                disabled={draft.fixes.length < 2}
                onClick={handleReverseFixes}
                className="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                title="Reverse fix order"
              >
                <ArrowsLeftRight className="w-3 h-3" />
                <span>Reverse</span>
              </button>
            </div>

            {/* Fixes List */}
            <div className="space-y-1.5">
              {draft.fixes.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-stone-800 bg-stone-900/40 text-center text-xs text-stone-500 italic">
                  Click anywhere on the map or enter coordinates above to add fixes.
                </div>
              ) : (
                draft.fixes.map((fix, idx) => {
                  const isCoordOpen = expandedCoordIdx === idx;
                  return (
                    <div
                      key={`proc-fix-${idx}`}
                      draggable
                      onDragStart={(e) => {
                        if ((e.target as HTMLElement).closest('input, button, select, textarea')) {
                          e.preventDefault();
                          return;
                        }
                        setDraggedIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        setDraggedIdx(null);
                        setDragOverIdx(null);
                      }}
                      onDragOver={(e) => {
                        if (draggedIdx === null || draggedIdx === idx) return;
                        e.preventDefault();
                        setDragOverIdx(idx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedIdx !== null && draggedIdx !== idx) {
                          handleReorderFix(draggedIdx, idx);
                        }
                        setDraggedIdx(null);
                        setDragOverIdx(null);
                      }}
                      className={`rounded-lg border p-2 space-y-1.5 transition ${
                        dragOverIdx === idx
                          ? 'bg-cyan-950/30 border-cyan-400'
                          : 'bg-stone-900/80 border-stone-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <DotsSixVertical className="w-3.5 h-3.5 text-stone-500 cursor-grab shrink-0" weight="bold" />
                        <span
                          className="w-4 h-4 rotate-45 rounded-[1px] flex items-center justify-center shrink-0 border border-white/60"
                          style={{ backgroundColor: draft.color }}
                        >
                          <span className="-rotate-45 text-[9px] font-mono font-black text-stone-950 leading-none">
                            {idx + 1}
                          </span>
                        </span>
                        <input
                          type="text"
                          value={fix.name || ''}
                          onChange={(e) =>
                            onDraftChange((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    fixes: prev.fixes.map((f, i) =>
                                      i === idx ? { ...f, name: e.target.value } : f
                                    ),
                                  }
                                : prev
                            )
                          }
                          placeholder={`FIX ${idx + 1}`}
                          className="flex-1 min-w-0 h-6 px-1.5 rounded bg-stone-950 border border-stone-700 text-[11px] font-mono font-bold text-stone-100 focus:border-cyan-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleReorderFix(idx, idx - 1)}
                          className="p-0.5 text-stone-500 hover:text-amber-300 disabled:opacity-20 cursor-pointer"
                          title="Move up"
                        >
                          <CaretUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.fixes.length - 1}
                          onClick={() => handleReorderFix(idx, idx + 1)}
                          className="p-0.5 text-stone-500 hover:text-amber-300 disabled:opacity-20 cursor-pointer"
                          title="Move down"
                        >
                          <CaretDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPanToFixIndex(idx)}
                          className="p-0.5 text-cyan-400 hover:text-cyan-300 cursor-pointer"
                          title="Pan & open popup"
                        >
                          <MapPinArea className="w-3.5 h-3.5" weight="duotone" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDraftChange((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    fixes: prev.fixes.filter((_, i) => i !== idx),
                                  }
                                : prev
                            )
                          }
                          className="p-0.5 text-stone-500 hover:text-rose-400 cursor-pointer"
                          title="Delete fix"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-12 gap-1.5">
                        <input
                          type="number"
                          value={fix.alt ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            onDraftChange((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    fixes: prev.fixes.map((f, i) =>
                                      i === idx ? { ...f, alt: raw === '' ? null : Number(raw) } : f
                                    ),
                                  }
                                : prev
                            );
                          }}
                          placeholder="Alt ft"
                          className="col-span-3 h-6 px-1.5 rounded bg-stone-950 border border-stone-800 text-[11px] font-mono text-stone-200 focus:border-cyan-400 focus:outline-none"
                        />
                        <input
                          type="number"
                          value={fix.speed ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            onDraftChange((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    fixes: prev.fixes.map((f, i) =>
                                      i === idx
                                        ? { ...f, speed: raw === '' ? null : Number(raw) }
                                        : f
                                    ),
                                  }
                                : prev
                            );
                          }}
                          placeholder="Spd kts"
                          className="col-span-3 h-6 px-1.5 rounded bg-stone-950 border border-stone-800 text-[11px] font-mono text-stone-200 focus:border-cyan-400 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={fix.remarks ?? fix.notes ?? ''}
                          onChange={(e) =>
                            onDraftChange((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    fixes: prev.fixes.map((f, i) =>
                                      i === idx ? { ...f, remarks: e.target.value || null } : f
                                    ),
                                  }
                                : prev
                            )
                          }
                          placeholder="Restrictions / remarks..."
                          className="col-span-6 h-6 px-1.5 rounded bg-stone-950 border border-stone-800 text-[11px] text-stone-200 focus:border-cyan-400 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-stone-400 px-0.5">
                        <span className="truncate">
                          {formatCoordinateDdm(Number(fix.lat), Number(fix.lng))} ·{' '}
                          {toMgrs(Number(fix.lat), Number(fix.lng), 5)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedCoordIdx(isCoordOpen ? null : idx);
                            setCoordEditText('');
                          }}
                          className="text-cyan-400 hover:text-cyan-300 font-sans font-semibold shrink-0 cursor-pointer"
                        >
                          {isCoordOpen ? 'Hide' : 'Edit Coords'}
                        </button>
                      </div>

                      {isCoordOpen && (
                        <div className="pt-1.5 border-t border-stone-800 space-y-1.5">
                          <div className="flex gap-1">
                            <input
                              type="text"
                              value={coordEditText}
                              onChange={(e) => setCoordEditText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleUpdateFixCoordFromString(idx);
                                }
                              }}
                              placeholder="Paste DDM, DMS, Decimal, or MGRS..."
                              className="flex-1 h-6 px-1.5 rounded bg-stone-950 border border-stone-700 text-[11px] font-mono text-stone-100 focus:border-cyan-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateFixCoordFromString(idx)}
                              className="h-6 px-2 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Apply
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <label className="text-[9px] uppercase text-stone-500 block">Lat</label>
                              <input
                                type="number"
                                step="0.000001"
                                value={fix.lat}
                                onChange={(e) => {
                                  const lat = parseFloat(e.target.value);
                                  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return;
                                  onDraftChange((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          fixes: prev.fixes.map((f, i) =>
                                            i === idx ? { ...f, lat: Number(lat.toFixed(6)) } : f
                                          ),
                                        }
                                      : prev
                                  );
                                }}
                                className="w-full h-6 px-1.5 rounded bg-stone-950 border border-stone-700 text-[11px] font-mono text-stone-100"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] uppercase text-stone-500 block">Lng</label>
                              <input
                                type="number"
                                step="0.000001"
                                value={fix.lng}
                                onChange={(e) => {
                                  const lng = parseFloat(e.target.value);
                                  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return;
                                  onDraftChange((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          fixes: prev.fixes.map((f, i) =>
                                            i === idx ? { ...f, lng: Number(lng.toFixed(6)) } : f
                                          ),
                                        }
                                      : prev
                                  );
                                }}
                                className="w-full h-6 px-1.5 rounded bg-stone-950 border border-stone-700 text-[11px] font-mono text-stone-100"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>

      {/* Footer Action Bar */}
      <div className="px-3 py-2.5 border-t border-stone-800 bg-stone-950/80 flex items-center justify-between gap-2 shrink-0">
        {draft.type !== 'overhead_pattern' ? (
          <button
            type="button"
            disabled={draft.fixes.length === 0}
            onClick={() =>
              onDraftChange((prev) => (prev ? { ...prev, fixes: [] } : prev))
            }
            className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-300 text-xs font-semibold cursor-pointer"
          >
            Clear
          </button>
        ) : (
          <span className="text-[11px] font-mono text-purple-300">5 pattern stages</span>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onDraftChange(null)}
            className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            {isSaving ? (
              <CircleNotch className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FloppyDisk className="w-3.5 h-3.5" weight="bold" />
            )}
            <span>{draft.id ? 'Update Procedure' : 'Save Procedure'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (presentation === 'floating') {
    return (
      <FloatingToolWindow
        title={draft ? (draft.id ? `Edit: ${draft.name}` : 'New Procedure') : 'Airbase Procedures'}
        subtitle={draft ? draft.airbase_name : `${allProcedures.length} procedures`}
        icon={<Path className="w-4 h-4 text-cyan-400" weight="duotone" />}
        isOpen={isOpen}
        onClose={onClose}
        initialPos={{ x: 80, y: 84 }}
        widthClass="w-[440px] max-w-[94vw]"
        maxHeightClass="max-h-[calc(100vh-100px)]"
        minWidth={360}
        minHeight={360}
        zIndex={zIndex}
        onFocus={onFocus}
      >
        {bodyContent}
      </FloatingToolWindow>
    );
  }

  if (!isOpen) return null;

  return (
    <aside className="w-[380px] xl:w-[420px] max-w-[92vw] h-full min-h-0 flex flex-col bg-stone-950/95 border-r border-stone-800/90 shrink-0 overflow-hidden">
      <div className="px-3.5 py-2.5 bg-stone-950 border-b border-stone-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Path className="w-4 h-4 text-cyan-400 shrink-0" weight="duotone" />
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-stone-100 truncate">
              {draft ? (draft.id ? `Edit: ${draft.name}` : 'New Procedure') : 'Procedures'}
            </div>
            <div className="text-[11px] text-stone-400 truncate">
              {draft ? draft.airbase_name : `${allProcedures.length} in theatre`}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
          title="Collapse Panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {bodyContent}
    </aside>
  );
};
