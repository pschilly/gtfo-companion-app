import React, { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { Plus, Trash } from '@phosphor-icons/react';
import {
  DcsUnitCatalogItem,
  IntelAffiliation,
  IntelObservationCategory,
  IntelObservationConfidence,
  IntelObservationInput,
  IntelObservationStatus,
} from '../../../types';
import {
  INTEL_AFFILIATION_OPTIONS,
  INTEL_CATEGORY_OPTIONS,
  INTEL_CONFIDENCE_OPTIONS,
  INTEL_STATUS_OPTIONS,
} from './intelBadges';
import { parseAnyCoordinate, toMgrs } from '../map/geodesy';

interface IntelObservationEditorProps {
  rows: IntelObservationInput[];
  onChange: (next: IntelObservationInput[]) => void;
  unitCatalog: DcsUnitCatalogItem[];
  defaultAffiliation?: IntelAffiliation;
  defaultStatus?: IntelObservationStatus;
  title?: string;
  subtitle?: string;
  datalistId?: string;
}

export interface IntelObservationEditorHandle {
  /** Commits any typed quick-add row into `rows` and returns the full list for immediate submission. */
  flushDraft: () => IntelObservationInput[];
}

export const IntelObservationEditor = forwardRef<
  IntelObservationEditorHandle,
  IntelObservationEditorProps
>(({
  rows,
  onChange,
  unitCatalog,
  defaultAffiliation = 'hostile',
  defaultStatus = 'observed',
  title = 'Structured Contacts & BDA',
  subtitle = 'Log enemy airframes, SAMs, ground forces, or friendly losses for the live ORBAT ledger',
  datalistId = 'dcs-unit-catalog-list',
}, ref) => {
  const [draftName, setDraftName] = useState('');
  const [draftAffiliation, setDraftAffiliation] = useState<IntelAffiliation>(defaultAffiliation);
  const [draftCategory, setDraftCategory] = useState<IntelObservationCategory>('ground');
  const [draftStatus, setDraftStatus] = useState<IntelObservationStatus>(defaultStatus);
  const [draftQty, setDraftQty] = useState(1);
  const [draftConfidence, setDraftConfidence] = useState<IntelObservationConfidence>('confirmed');
  const [draftSector, setDraftSector] = useState('');
  const [draftWeapon, setDraftWeapon] = useState('');
  const [draftCoord, setDraftCoord] = useState('');

  const parsedCoord = useMemo(() => parseAnyCoordinate(draftCoord), [draftCoord]);

  const catalogByLower = useMemo(() => {
    const map = new Map<string, DcsUnitCatalogItem>();
    unitCatalog.forEach((u) => {
      map.set(u.displayName.toLowerCase(), u);
      map.set(u.dcsType.toLowerCase(), u);
    });
    return map;
  }, [unitCatalog]);

  const handleUnitNameChange = (val: string) => {
    setDraftName(val);
    const match = catalogByLower.get(val.trim().toLowerCase());
    if (match) {
      setDraftCategory(match.category);
      if (match.defaultAffiliation === 'friendly') {
        setDraftAffiliation('friendly');
      }
    }
  };

  const buildDraftRow = (): IntelObservationInput | null => {
    const trimmed = draftName.trim();
    if (!trimmed) return null;
    const match = catalogByLower.get(trimmed.toLowerCase());
    return {
      unit_name: match ? match.displayName : trimmed,
      dcs_entity: match ? match.dcsType : trimmed,
      affiliation: draftAffiliation,
      category: draftCategory,
      status: draftStatus,
      quantity: Math.max(1, draftQty || 1),
      quantity_qualifier: 'exact',
      confidence: draftConfidence,
      sector_label: draftSector.trim() || null,
      weapon: draftWeapon.trim() || null,
      lat: parsedCoord ? parsedCoord.lat : null,
      lng: parsedCoord ? parsedCoord.lng : null,
      source: 'manual',
    };
  };

  const clearDraft = () => {
    setDraftName('');
    setDraftQty(1);
    setDraftSector('');
    setDraftWeapon('');
    setDraftCoord('');
  };

  const handleAdd = () => {
    const nextRow = buildDraftRow();
    if (!nextRow) return;
    onChange([...rows, nextRow]);
    clearDraft();
  };

  useImperativeHandle(ref, () => ({
    flushDraft: () => {
      const pending = buildDraftRow();
      if (!pending) return rows;
      const merged = [...rows, pending];
      onChange(merged);
      clearDraft();
      return merged;
    },
  }));

  const handleRemove = (index: number) => {
    onChange(rows.filter((_, idx) => idx !== index));
  };

  const handleRowPatch = (index: number, patch: Partial<IntelObservationInput>) => {
    onChange(rows.map((r, idx) => (idx === index ? { ...r, ...patch } : r)));
  };

  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-3.5 space-y-3">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-200">
          {title}
        </div>
        <p className="text-[11px] text-stone-500 mt-0.5">{subtitle}</p>
      </div>

      <datalist id={datalistId}>
        {unitCatalog.map((u) => (
          <option key={u.id} value={u.displayName}>
            {u.maxRangeNm ? `${u.dcsType} • ${u.maxRangeNm} NM ring` : u.dcsType}
          </option>
        ))}
      </datalist>

      {/* Quick-add bar */}
      <div className="grid grid-cols-12 gap-2 items-end">
        <div className="col-span-12 sm:col-span-4">
          <label className="block text-[10px] uppercase tracking-wider text-stone-500 mb-0.5">
            Unit / Airframe
          </label>
          <input
            type="text"
            list={datalistId}
            value={draftName}
            onChange={(e) => handleUnitNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="e.g. SA-10, Su-30SM, T-72B..."
            className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-emerald-500/60"
          />
        </div>
        <div className="col-span-6 sm:col-span-2">
          <label className="block text-[10px] uppercase tracking-wider text-stone-500 mb-0.5">
            Side
          </label>
          <select
            value={draftAffiliation}
            onChange={(e) => setDraftAffiliation(e.target.value as IntelAffiliation)}
            className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-stone-100"
          >
            {INTEL_AFFILIATION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-6 sm:col-span-2">
          <label className="block text-[10px] uppercase tracking-wider text-stone-500 mb-0.5">
            Domain
          </label>
          <select
            value={draftCategory}
            onChange={(e) => setDraftCategory(e.target.value as IntelObservationCategory)}
            className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-stone-100"
          >
            {INTEL_CATEGORY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.shortLabel}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-6 sm:col-span-2">
          <label className="block text-[10px] uppercase tracking-wider text-stone-500 mb-0.5">
            Status / BDA
          </label>
          <select
            value={draftStatus}
            onChange={(e) => setDraftStatus(e.target.value as IntelObservationStatus)}
            className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-stone-100"
          >
            {INTEL_STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-3 sm:col-span-1">
          <label className="block text-[10px] uppercase tracking-wider text-stone-500 mb-0.5">
            Qty
          </label>
          <input
            type="number"
            min={1}
            max={999}
            value={draftQty}
            onChange={(e) => setDraftQty(Math.max(1, Number(e.target.value) || 1))}
            className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 tabular-nums"
          />
        </div>
        <div className="col-span-3 sm:col-span-1">
          <button
            type="button"
            onClick={handleAdd}
            disabled={!draftName.trim()}
            className="w-full h-8 rounded-lg bg-emerald-500/90 hover:bg-emerald-400 text-stone-950 font-bold text-[11px] inline-flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-40"
            title="Add observation row"
          >
            <Plus className="w-3 h-3" weight="bold" />
            <span>Add</span>
          </button>
        </div>

        <div className="col-span-6 sm:col-span-4">
          <select
            value={draftConfidence}
            onChange={(e) => setDraftConfidence(e.target.value as IntelObservationConfidence)}
            className="w-full h-7 px-2 rounded-lg bg-stone-900/80 border border-stone-800 text-[11px] text-stone-300"
            aria-label="Confidence level"
          >
            {INTEL_CONFIDENCE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                Confidence: {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-12 sm:col-span-5 relative">
          <input
            type="text"
            value={draftCoord}
            onChange={(e) => setDraftCoord(e.target.value)}
            placeholder="Coords: MGRS, Lat/Lon, LLDMS, or LLDM"
            title="Accepts MGRS (e.g. 40R BQ 12345 67890), Decimal (25.63, 57.79), LLDMS (N25°37'48&quot; E57°47'24&quot;), or LLDM (N25°37.8' E57°47.4')"
            className={`w-full h-7 px-2.5 pr-16 rounded-lg bg-stone-900/80 border text-[11px] text-stone-200 placeholder:text-stone-600 font-mono ${
              draftCoord.trim() === ''
                ? 'border-stone-800'
                : parsedCoord
                  ? 'border-emerald-500/50'
                  : 'border-rose-500/50'
            }`}
          />
          {draftCoord.trim() !== '' && (
            <span
              className={`absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase ${
                parsedCoord ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {parsedCoord ? `${parsedCoord.detectedFormat} ✓` : 'Invalid'}
            </span>
          )}
        </div>
        <div className="col-span-6 sm:col-span-3">
          <input
            type="text"
            value={draftWeapon}
            onChange={(e) => setDraftWeapon(e.target.value)}
            placeholder="Weapon (opt)"
            className="w-full h-7 px-2 rounded-lg bg-stone-900/80 border border-stone-800 text-[11px] text-stone-300 placeholder:text-stone-600"
          />
        </div>
      </div>

      {/* Existing rows */}
      {rows.length > 0 && (
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          {rows.map((row, idx) => (
            <div
              key={`${row.external_event_id || row.id || idx}-${row.unit_name}`}
              className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-[11px]"
            >
              <span
                className={`px-1.5 py-0.5 rounded font-semibold uppercase tracking-wide border ${
                  row.affiliation === 'friendly'
                    ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                    : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                }`}
              >
                {row.affiliation === 'friendly' ? 'BLU' : row.affiliation === 'hostile' ? 'OPFOR' : row.affiliation}
              </span>
              <span className="font-semibold text-stone-100 tabular-nums">{row.quantity}×</span>
              <span className="font-medium text-stone-100">{row.unit_name}</span>
              {row.source === 'dcs_bot' && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-semibold uppercase tracking-wide">
                  DCS
                </span>
              )}
              <select
                value={row.status}
                onChange={(e) =>
                  handleRowPatch(idx, { status: e.target.value as IntelObservationStatus })
                }
                className="h-6 px-1.5 rounded bg-stone-950 border border-stone-700 text-[10px] text-stone-200"
              >
                {INTEL_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                value={row.confidence}
                onChange={(e) =>
                  handleRowPatch(idx, { confidence: e.target.value as IntelObservationConfidence })
                }
                className="h-6 px-1.5 rounded bg-stone-950 border border-stone-700 text-[10px] text-stone-300"
              >
                {INTEL_CONFIDENCE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {row.lat !== null && row.lat !== undefined && row.lng !== null && row.lng !== undefined && (
                <span
                  title={`Plots on Campaign Map at ${row.lat.toFixed(5)}, ${row.lng.toFixed(5)}`}
                  className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-300 font-mono text-[10px]"
                >
                  MAP {toMgrs(row.lat, row.lng, 4)}
                </span>
              )}
              {row.weapon && (
                <span className="text-amber-300 font-mono text-[10px]">{row.weapon}</span>
              )}
              {row.sector_label && (
                <span className="text-stone-400 truncate max-w-[140px]">• {row.sector_label}</span>
              )}
              <button
                type="button"
                onClick={() => handleRemove(idx)}
                className="ml-auto text-stone-500 hover:text-rose-300 cursor-pointer"
                title="Remove row"
              >
                <Trash className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

IntelObservationEditor.displayName = 'IntelObservationEditor';
