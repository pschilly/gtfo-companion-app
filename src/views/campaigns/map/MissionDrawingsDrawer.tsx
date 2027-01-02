import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  Check,
  Crosshair,
  FloppyDisk,
  LineSegment,
  MagnifyingGlass,
  Plus,
  Polygon,
  SlidersHorizontal,
  TextT,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  fetchCampaignMissionDrawings,
  saveCampaignMissionDrawings,
} from '../../../services/campaignMapService';
import {
  AvailableMissionDrawing,
  CampaignMapPayload,
  CampaignMapPolygonGroup,
  ConfiguredMissionDrawingEntry,
} from '../../../types';
import { FloatingToolWindow } from './FloatingToolWindow';

interface MissionDrawingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  zIndex?: number;
  onFocus?: () => void;
  apiBaseUrl: string;
  discordId?: string | null;
  token?: string | null;
  mapData: CampaignMapPayload;
  onPolygonGroupsChange: (polygonGroups: CampaignMapPolygonGroup[]) => void;
  onPreviewDrawing: (drawing: AvailableMissionDrawing | null) => void;
  onFocusDrawingBounds: (points: Array<{ lat: number; lng: number }>) => void;
  onNotify: (level: 'info' | 'success' | 'warning' | 'error', msg: string) => void;
}

const PRESET_COLORS = [
  '#3388ff',
  '#10b981',
  '#ef4444',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#ec4899',
  '#f8fafc',
];

const LINE_STYLES: Array<{ value: ConfiguredMissionDrawingEntry['line_style']; label: string }> = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
  { value: 'dashdot', label: 'Dash-Dot' },
];

type FilterMode = 'all' | 'added' | 'available';

function normalizeKey(name: string): string {
  return name.trim().toLowerCase();
}

export const MissionDrawingsDrawer: React.FC<MissionDrawingsDrawerProps> = ({
  isOpen,
  onClose,
  zIndex = 1145,
  onFocus,
  apiBaseUrl,
  discordId,
  token,
  mapData,
  onPolygonGroupsChange,
  onPreviewDrawing,
  onFocusDrawingBounds,
  onNotify,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [dcsServer, setDcsServer] = useState<string | null>(mapData.campaign.dcsServer ?? null);
  const [hasDcsServer, setHasDcsServer] = useState<boolean>(Boolean(mapData.campaign.dcsServer));
  const [availableDrawings, setAvailableDrawings] = useState<AvailableMissionDrawing[]>([]);
  const [configuredEntries, setConfiguredEntries] = useState<ConfiguredMissionDrawingEntry[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedLayer, setSelectedLayer] = useState<string>('all');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [styleDraft, setStyleDraft] = useState<ConfiguredMissionDrawingEntry | null>(null);

  const onPolygonGroupsChangeRef = useRef(onPolygonGroupsChange);
  onPolygonGroupsChangeRef.current = onPolygonGroupsChange;
  const onPreviewDrawingRef = useRef(onPreviewDrawing);
  onPreviewDrawingRef.current = onPreviewDrawing;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const loadCatalog = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const res = await fetchCampaignMissionDrawings(apiBaseUrl, mapData.campaign.id, {
          discordId,
          token,
          refresh: forceRefresh,
        });
        setDcsServer(res.dcsServer);
        setHasDcsServer(res.hasDcsServer);
        setAvailableDrawings(res.availableDrawings);
        setConfiguredEntries(res.configuredEntries);
        if (forceRefresh) {
          onPolygonGroupsChangeRef.current(res.polygonGroups);
          onNotifyRef.current(
            'success',
            `Synced ${res.availableDrawings.length} mission drawing${
              res.availableDrawings.length === 1 ? '' : 's'
            } from DCS.`
          );
        }
      } catch (err: any) {
        const msg = err?.message || 'Failed to fetch mission drawings from DCS.';
        setError(msg);
        if (forceRefresh) {
          onNotifyRef.current('error', msg);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [apiBaseUrl, discordId, mapData.campaign.id, token]
  );

  useEffect(() => {
    if (!isOpen) {
      onPreviewDrawingRef.current(null);
      return;
    }
    void loadCatalog(false);
  }, [isOpen, loadCatalog]);

  useEffect(() => {
    return () => {
      onPreviewDrawingRef.current(null);
    };
  }, []);

  const configuredDrawingMap = useMemo(() => {
    const map = new Map<string, ConfiguredMissionDrawingEntry>();
    configuredEntries.forEach((entry) => {
      if (entry.source_type === 'drawing') {
        map.set(normalizeKey(entry.name), entry);
      }
    });
    return map;
  }, [configuredEntries]);

  const availableNameSet = useMemo(() => {
    const set = new Set<string>();
    availableDrawings.forEach((d) => set.add(normalizeKey(d.name)));
    return set;
  }, [availableDrawings]);

  const layers = useMemo(() => {
    const set = new Set<string>();
    availableDrawings.forEach((d) => {
      if (d.layer) set.add(d.layer);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [availableDrawings]);

  const counts = useMemo(() => {
    let added = 0;
    availableDrawings.forEach((d) => {
      if (configuredDrawingMap.has(normalizeKey(d.name))) {
        added += 1;
      }
    });
    return {
      total: availableDrawings.length,
      added,
      available: availableDrawings.length - added,
    };
  }, [availableDrawings, configuredDrawingMap]);

  const filteredDrawings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableDrawings.filter((d) => {
      const isAdded = configuredDrawingMap.has(normalizeKey(d.name));
      if (filterMode === 'added' && !isAdded) return false;
      if (filterMode === 'available' && isAdded) return false;
      if (selectedLayer !== 'all' && (d.layer || '') !== selectedLayer) return false;
      if (!q) return true;
      const cfg = configuredDrawingMap.get(normalizeKey(d.name));
      return (
        d.name.toLowerCase().includes(q) ||
        (d.layer || '').toLowerCase().includes(q) ||
        (d.text || '').toLowerCase().includes(q) ||
        (d.shapeLabel || '').toLowerCase().includes(q) ||
        (cfg?.label || '').toLowerCase().includes(q)
      );
    });
  }, [availableDrawings, configuredDrawingMap, filterMode, searchQuery, selectedLayer]);

  const otherConfiguredEntries = useMemo(() => {
    return configuredEntries.filter((entry) => {
      if (entry.source_type === 'unit') return true;
      return !availableNameSet.has(normalizeKey(entry.name));
    });
  }, [availableNameSet, configuredEntries]);

  const persistEntries = useCallback(
    async (nextEntries: ConfiguredMissionDrawingEntry[], successMsg: string) => {
      const previous = configuredEntries;
      setConfiguredEntries(nextEntries);
      setIsSaving(true);
      try {
        const res = await saveCampaignMissionDrawings(
          apiBaseUrl,
          mapData.campaign.id,
          nextEntries,
          { discordId, token }
        );
        setConfiguredEntries(res.configuredEntries);
        onPolygonGroupsChangeRef.current(res.polygonGroups);
        onNotifyRef.current('success', successMsg);
      } catch (err: any) {
        setConfiguredEntries(previous);
        onNotifyRef.current('error', err?.message || 'Failed to update mission drawings.');
      } finally {
        setIsSaving(false);
      }
    },
    [apiBaseUrl, configuredEntries, discordId, mapData.campaign.id, token]
  );

  const handleToggleDrawing = (drawing: AvailableMissionDrawing) => {
    if (isSaving) return;
    const key = normalizeKey(drawing.name);
    const existing = configuredDrawingMap.get(key);

    if (existing) {
      const next = configuredEntries.filter(
        (e) => !(e.source_type === 'drawing' && normalizeKey(e.name) === key)
      );
      if (editingKey === `drawing::${key}`) {
        setEditingKey(null);
        setStyleDraft(null);
      }
      void persistEntries(next, `Removed "${drawing.name}" from map.`);
    } else {
      const newEntry: ConfiguredMissionDrawingEntry = {
        source_type: 'drawing',
        name: drawing.name,
        type: null,
        label: drawing.primitiveType === 'text' ? drawing.text || drawing.name : drawing.name,
        line_style: 'solid',
        weight: 3,
        color: drawing.defaultColor || '#3388ff',
        fill_color: drawing.defaultFillColor || drawing.defaultColor || '#3388ff',
        fill_opacity:
          drawing.primitiveType === 'line'
            ? 0
            : drawing.defaultFillOpacity > 0
              ? drawing.defaultFillOpacity
              : 0.2,
        render_as: drawing.primitiveType,
      };
      const next = [...configuredEntries, newEntry];
      void persistEntries(next, `Added "${drawing.name}" to map.`);
    }
  };

  const handleRemoveConfiguredEntry = (entry: ConfiguredMissionDrawingEntry) => {
    if (isSaving) return;
    const key = normalizeKey(entry.name);
    const next = configuredEntries.filter(
      (e) => !(e.source_type === entry.source_type && normalizeKey(e.name) === key)
    );
    if (editingKey === `${entry.source_type}::${key}`) {
      setEditingKey(null);
      setStyleDraft(null);
    }
    void persistEntries(next, `Removed "${entry.label || entry.name}" from map.`);
  };

  const handleOpenStyleEditor = (entry: ConfiguredMissionDrawingEntry) => {
    const id = `${entry.source_type}::${normalizeKey(entry.name)}`;
    if (editingKey === id) {
      setEditingKey(null);
      setStyleDraft(null);
      return;
    }
    setEditingKey(id);
    setStyleDraft({ ...entry });
  };

  const handleSaveStyleDraft = () => {
    if (!styleDraft || isSaving) return;
    const key = normalizeKey(styleDraft.name);
    const next = configuredEntries.map((entry) =>
      entry.source_type === styleDraft.source_type && normalizeKey(entry.name) === key
        ? { ...styleDraft }
        : entry
    );
    setEditingKey(null);
    setStyleDraft(null);
    void persistEntries(next, `Updated style for "${styleDraft.label || styleDraft.name}".`);
  };

  const renderStyleEditor = (canRenderAsPolygon: boolean) => {
    if (!styleDraft) return null;
    const isLine = styleDraft.render_as === 'line' || !canRenderAsPolygon;

    return (
      <div className="mt-2 pt-2.5 border-t border-stone-800 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Map Label
            </label>
            <input
              type="text"
              value={styleDraft.label || ''}
              onChange={(e) => setStyleDraft({ ...styleDraft, label: e.target.value })}
              placeholder="Optional map label..."
              className="w-full h-7 px-2 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Render As
            </label>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                disabled={!canRenderAsPolygon}
                onClick={() => setStyleDraft({ ...styleDraft, render_as: 'polygon' })}
                className={`h-7 rounded border text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 ${
                  !isLine
                    ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200'
                    : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
                }`}
              >
                Polygon
              </button>
              <button
                type="button"
                onClick={() => setStyleDraft({ ...styleDraft, render_as: 'line' })}
                className={`h-7 rounded border text-[11px] font-semibold transition cursor-pointer ${
                  isLine
                    ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200'
                    : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
                }`}
              >
                Line
              </button>
            </div>
          </div>
        </div>

        {/* Color swatches + custom picker */}
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
            Color
          </label>
          <div className="flex items-center gap-1.5 flex-wrap">
            {PRESET_COLORS.map((hex) => {
              const active = styleDraft.color.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() =>
                    setStyleDraft({ ...styleDraft, color: hex, fill_color: hex })
                  }
                  className={`w-5 h-5 rounded-md border transition cursor-pointer ${
                    active
                      ? 'border-white ring-2 ring-emerald-400/70 scale-110'
                      : 'border-stone-700 hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              );
            })}
            <input
              type="color"
              value={styleDraft.color}
              onChange={(e) =>
                setStyleDraft({
                  ...styleDraft,
                  color: e.target.value,
                  fill_color: e.target.value,
                })
              }
              title="Custom Stroke & Fill Color"
              className="w-6 h-5 rounded bg-stone-950 border border-stone-700 cursor-pointer p-0"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Line Style
            </label>
            <select
              value={styleDraft.line_style}
              onChange={(e) =>
                setStyleDraft({
                  ...styleDraft,
                  line_style: e.target.value as ConfiguredMissionDrawingEntry['line_style'],
                })
              }
              className="w-full h-7 px-1.5 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-emerald-500"
            >
              {LINE_STYLES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Width ({styleDraft.weight}px)
            </label>
            <input
              type="range"
              min={1}
              max={8}
              step={1}
              value={styleDraft.weight}
              onChange={(e) =>
                setStyleDraft({ ...styleDraft, weight: Number(e.target.value) })
              }
              className="w-full accent-emerald-500 cursor-pointer mt-1"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Fill ({Math.round((isLine ? 0 : styleDraft.fill_opacity) * 100)}%)
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              disabled={isLine}
              value={isLine ? 0 : styleDraft.fill_opacity}
              onChange={(e) =>
                setStyleDraft({ ...styleDraft, fill_opacity: Number(e.target.value) })
              }
              className="w-full accent-emerald-500 cursor-pointer mt-1 disabled:opacity-40"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => {
              setEditingKey(null);
              setStyleDraft(null);
            }}
            className="h-7 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveStyleDraft}
            className="h-7 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/60 text-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <FloppyDisk className="w-3.5 h-3.5" />
            <span>Apply Style</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <FloatingToolWindow
      title="Mission Drawings"
      subtitle={dcsServer ? `DCS Server: ${dcsServer}` : 'No DCS server linked'}
      icon={<Polygon className="w-4 h-4 text-emerald-400" weight="duotone" />}
      badge={
        configuredEntries.length > 0 ? (
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold tabular-nums">
            {configuredEntries.length} on map
          </span>
        ) : undefined
      }
      headerActions={
        <button
          type="button"
          onClick={() => void loadCatalog(true)}
          disabled={isRefreshing || isLoading || !hasDcsServer}
          title="Pull latest drawings from the running DCS mission"
          className="h-7 px-2 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-emerald-300 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer disabled:opacity-40"
        >
          <ArrowsClockwise
            className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-400' : ''}`}
          />
          <span>Sync DCS</span>
        </button>
      }
      isOpen={isOpen}
      onClose={onClose}
      initialPos={{ x: 96, y: 84 }}
      widthClass="w-[440px] max-w-[94vw]"
      zIndex={zIndex}
      onFocus={onFocus}
    >
      <div className="flex flex-col min-h-0 max-h-[calc(100vh-160px)] text-xs">
        {/* Search & Filters */}
        <div className="p-3 border-b border-stone-800/90 space-y-2 shrink-0 bg-stone-950/60">
          <div className="relative">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter mission drawings by name or layer..."
              className="w-full h-8 pl-8 pr-7 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-emerald-500/70"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded-lg bg-stone-900 border border-stone-800 p-0.5">
              {(
                [
                  { id: 'all', label: `All (${counts.total})` },
                  { id: 'added', label: `On Map (${counts.added})` },
                  { id: 'available', label: `Available (${counts.available})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                    filterMode === tab.id
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {layers.length > 1 && (
              <select
                value={selectedLayer}
                onChange={(e) => setSelectedLayer(e.target.value)}
                aria-label="Filter by DCS drawing layer"
                className="h-7 px-2 rounded-lg bg-stone-900 border border-stone-700 text-[11px] font-medium text-stone-200 focus:outline-none focus:border-emerald-500/70"
              >
                <option value="all">All Layers ({layers.length})</option>
                {layers.map((layer) => (
                  <option key={layer} value={layer}>
                    Layer: {layer}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-3 space-y-2.5 overflow-y-auto flex-1">
          {!hasDcsServer && (
            <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-800/50 text-amber-200 flex items-start gap-2">
              <WarningCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" weight="duotone" />
              <div className="space-y-0.5">
                <div className="font-bold">No DCS Server Linked</div>
                <p className="text-[11px] text-amber-200/80">
                  Link a DCS server to this {mapData.campaign.isTraining ? 'training map' : 'campaign'} to pull available mission drawings automatically.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-red-950/40 border border-red-800/60 text-red-200 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadCatalog(true)}
                className="px-2 py-1 rounded bg-red-900/60 hover:bg-red-800 text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="py-10 text-center text-stone-400 space-y-2">
              <ArrowsClockwise className="w-5 h-5 animate-spin text-emerald-400 mx-auto" />
              <div>Loading mission drawings from DCS...</div>
            </div>
          ) : filteredDrawings.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-xl border border-dashed border-stone-800 bg-stone-900/40 space-y-1.5">
              <Polygon className="w-7 h-7 text-stone-600 mx-auto" weight="duotone" />
              <div className="font-semibold text-stone-300">
                {availableDrawings.length === 0
                  ? 'No mission drawings found'
                  : 'No drawings match your filter'}
              </div>
              <p className="text-[11px] text-stone-400">
                {availableDrawings.length === 0
                  ? 'Add Polygon or Line drawings in the DCS Mission Editor, then click Sync DCS.'
                  : 'Try clearing your search or switching the layer/status filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[11px] text-stone-400 px-0.5">
                Hover a drawing to preview it on the map. Click <span className="text-emerald-300 font-semibold">+ Add</span> to publish it to all pilots.
              </div>
              {filteredDrawings.map((drawing) => {
                const key = normalizeKey(drawing.name);
                const configured = configuredDrawingMap.get(key);
                const isAdded = Boolean(configured);
                const editId = `drawing::${key}`;
                const isEditing = editingKey === editId;
                const displayColor = configured?.color || drawing.defaultColor || '#3388ff';

                return (
                  <div
                    key={drawing.key}
                    onMouseEnter={() => onPreviewDrawing(drawing)}
                    onMouseLeave={() => onPreviewDrawing(null)}
                    className={`rounded-xl border p-2.5 transition-all ${
                      isAdded
                        ? 'bg-emerald-950/20 border-emerald-500/40 hover:border-emerald-400/70'
                        : 'bg-stone-900/70 border-stone-800 hover:border-stone-600 hover:bg-stone-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className="w-3.5 h-3.5 rounded border shrink-0 shadow-sm"
                          style={{
                            backgroundColor: displayColor,
                            borderColor: displayColor,
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-stone-100 truncate">
                              {configured?.label && configured.label !== drawing.name
                                ? configured.label
                                : drawing.name}
                            </span>
                            {configured?.label && configured.label !== drawing.name && (
                              <span className="text-[10px] font-mono text-stone-400 truncate">
                                ({drawing.name})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-stone-400 flex-wrap">
                            {drawing.layer && (
                              <span className="px-1.5 py-0.2 rounded bg-stone-950 border border-stone-800 text-stone-300 font-medium">
                                {drawing.layer}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-0.5">
                              {drawing.primitiveType === 'line' ? (
                                <LineSegment className="w-3 h-3 text-sky-400" />
                              ) : drawing.primitiveType === 'text' ? (
                                <TextT className="w-3 h-3 text-yellow-400" />
                              ) : (
                                <Polygon className="w-3 h-3 text-amber-400" />
                              )}
                              <span>
                                {drawing.shapeLabel ||
                                  (drawing.primitiveType === 'line'
                                    ? 'Line'
                                    : drawing.primitiveType === 'text'
                                      ? 'TextBox'
                                      : 'Polygon')}
                              </span>
                            </span>
                            {drawing.primitiveType !== 'text' && (
                              <>
                                <span>&bull;</span>
                                <span className="tabular-nums">{drawing.pointCount} pts</span>
                              </>
                            )}
                          </div>
                          {drawing.text && (
                            <div className="text-[10px] text-amber-200/80 truncate mt-0.5">
                              &ldquo;{drawing.text.replace(/\s+/g, ' ')}&rdquo;
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onPreviewDrawing(drawing);
                            onFocusDrawingBounds(drawing.points);
                          }}
                          title="Zoom to drawing on map"
                          className="w-7 h-7 rounded-lg bg-stone-950/90 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 flex items-center justify-center transition cursor-pointer"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>

                        {isAdded && configured && (
                          <button
                            type="button"
                            onClick={() => handleOpenStyleEditor(configured)}
                            title="Customize label, color, line style & fill"
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                              isEditing
                                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                                : 'bg-stone-950/90 hover:bg-stone-800 border-stone-700 text-stone-300 hover:text-emerald-300'
                            }`}
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleToggleDrawing(drawing)}
                          className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                            isAdded
                              ? 'bg-emerald-500/20 hover:bg-red-500/20 border-emerald-500/50 hover:border-red-500/60 text-emerald-200 hover:text-red-200 group'
                              : 'bg-stone-950 hover:bg-emerald-500/20 border-stone-700 hover:border-emerald-500/60 text-stone-200 hover:text-emerald-200'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5 group-hover:hidden" weight="bold" />
                              <Trash className="w-3.5 h-3.5 hidden group-hover:inline" />
                              <span className="group-hover:hidden">Added</span>
                              <span className="hidden group-hover:inline">Remove</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" weight="bold" />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {isEditing && renderStyleEditor(drawing.pointCount >= 3)}
                  </div>
                );
              })}
            </div>
          )}

          {/* Other configured entries (legacy unit groups or drawings missing from active mission) */}
          {otherConfiguredEntries.length > 0 && (
            <div className="pt-2 border-t border-stone-800/80 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400 px-0.5">
                Other Configured Map Polygons ({otherConfiguredEntries.length})
              </div>
              {otherConfiguredEntries.map((entry) => {
                const editId = `${entry.source_type}::${normalizeKey(entry.name)}`;
                const isEditing = editingKey === editId;
                return (
                  <div
                    key={editId}
                    className="rounded-xl border border-stone-800 bg-stone-900/50 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className="w-3 h-3 rounded-sm border shrink-0"
                          style={{
                            backgroundColor: entry.fill_color || entry.color,
                            borderColor: entry.color,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-stone-200 truncate">
                            {entry.label || entry.name}
                          </div>
                          <div className="text-[10px] text-stone-400">
                            {entry.source_type === 'unit'
                              ? `DCS Unit Group${entry.type ? ` (${entry.type})` : ''}`
                              : 'Mission drawing (not in current mission)'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenStyleEditor(entry)}
                          title="Customize style"
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                            isEditing
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                              : 'bg-stone-950 hover:bg-stone-800 border-stone-700 text-stone-300'
                          }`}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleRemoveConfiguredEntry(entry)}
                          title="Remove from map"
                          className="w-7 h-7 rounded-lg bg-stone-950 hover:bg-red-500/20 border border-stone-700 hover:border-red-500/60 text-stone-400 hover:text-red-300 flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {isEditing && renderStyleEditor(true)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </FloatingToolWindow>
  );
};
