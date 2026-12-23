import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AirplaneTakeoff,
  ArrowsClockwise,
  ArrowsLeftRight,
  CaretDown,
  Check,
  Copy,
  CrosshairSimple,
  GlobeHemisphereWest,
  Images,
  LockSimple,
  MapPin,
  MapTrifold,
  Path,
  Plus,
  Ruler,
  ShieldCheck,
  Stack,
} from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  deleteAirbaseProcedure,
  fetchAirbaseOperationsBootstrap,
  fetchAirbaseOperationsTheatre,
} from '../services/airbaseProcedureService';
import { fetchTerrainElevation } from '../services/campaignMapService';
import {
  AirbaseChartItem,
  AirbaseOpsTheatreSummary,
  CampaignMapAirbase,
  CampaignMapNavaid,
  CampaignMapProcedure,
} from '../types';
import { AirbaseChartsDrawer } from './campaigns/map/AirbaseChartsDrawer';
import { ActiveMeasureLayerController } from './campaigns/map/activeMeasureLayer';
import {
  ActiveProcedureMapController,
  buildDraftFromProcedure,
  buildNewProcedureDraft,
  ProcedureEditorDraft,
} from './campaigns/map/activeProcedureLayer';
import { CampaignMapHudFooter } from './campaigns/map/CampaignMapHudFooter';
import { CoordinateConverterDrawer } from './campaigns/map/CoordinateConverterDrawer';
import {
  formatCoordinateDdm,
  formatCoordinateDms,
  lookupTerrariumElevationFt,
  toMgrs,
} from './campaigns/map/geodesy';
import { MeasurePoint, MeasureToolDrawer } from './campaigns/map/MeasureToolDrawer';
import {
  createDcsTileLayers,
  renderAirbaseProceduresLayer,
  renderNavaidsLayer,
  renderTheatreBounds,
  SVG_ATC_TOWER,
} from './campaigns/map/portalLayers';
import { ProcedurePlannerDrawer } from './campaigns/map/ProcedurePlannerDrawer';

type OpsToolKey = 'procedures' | 'charts' | 'measure' | 'converter';

interface AirbaseOpsLayerStates {
  airbases: boolean;
  departure: boolean;
  arrival: boolean;
  approach: boolean;
  overhead_pattern: boolean;
  navaids: boolean;
  showInactive: boolean;
}

const DEFAULT_LAYERS: AirbaseOpsLayerStates = {
  airbases: true,
  departure: true,
  arrival: true,
  approach: true,
  overhead_pattern: true,
  navaids: false,
  showInactive: false,
};

const DEFAULT_OPEN_WINDOWS: Record<OpsToolKey, boolean> = {
  procedures: true,
  charts: false,
  measure: false,
  converter: false,
};

export const AirbaseOperationsView: React.FC = () => {
  const { settings, userSession, memberProfile, permissions, addNotification } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;
  const discordId = userSession?.id || memberProfile?.discordId || null;

  const canManage = Boolean(
    permissions.is_super_admin ||
      permissions.is_council ||
      permissions.crud.airbase_procedures?.can_manage
  );

  // Theatre & data state
  const [theatres, setTheatres] = useState<AirbaseOpsTheatreSummary[]>([]);
  const [selectedTheatreId, setSelectedTheatreId] = useState<number | null>(null);
  const [activeTheatre, setActiveTheatre] = useState<AirbaseOpsTheatreSummary | null>(null);
  const [airbases, setAirbases] = useState<CampaignMapAirbase[]>([]);
  const [navaids, setNavaids] = useState<CampaignMapNavaid[]>([]);

  const [isLoadingBootstrap, setIsLoadingBootstrap] = useState(true);
  const [isLoadingTheatre, setIsLoadingTheatre] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // View & HUD state (matching CampaignMapTab)
  const [unit, setUnit] = useState<'nm' | 'km'>(() => settings.mapDistanceUnit);
  const [coordMode, setCoordMode] = useState<'ddm' | 'dms'>('ddm');
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [cursorElevFt, setCursorElevFt] = useState<number | null>(null);

  // Floating windows & z-order stacking
  const [openWindows, setOpenWindows] = useState<Record<OpsToolKey, boolean>>(DEFAULT_OPEN_WINDOWS);
  const [windowOrder, setWindowOrder] = useState<OpsToolKey[]>(['procedures']);

  // Procedure & Chart authoring state
  const [procedureDraft, setProcedureDraft] = useState<ProcedureEditorDraft | null>(null);
  const [isPlacingOnMap, setIsPlacingOnMap] = useState(true);
  const [hiddenProcedureIds, setHiddenProcedureIds] = useState<Set<number>>(() => new Set());
  const [chartsFilterAirbaseId, setChartsFilterAirbaseId] = useState<number | null>(null);

  // Measure & Coordinate Converter state
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([]);
  const [measureSpeedInput, setMeasureSpeedInput] = useState<string>(() =>
    settings.mapDistanceUnit === 'km' ? String(Math.round(350 * 1.852)) : '350'
  );
  const [converterPick, setConverterPick] = useState<{ lat: number; lng: number } | null>(null);
  const [converterPin, setConverterPin] = useState<{ lat: number; lng: number; seq: number } | null>(
    null
  );
  const [isPickingConverter, setIsPickingConverter] = useState(false);

  // Map chrome state
  const [tileNames, setTileNames] = useState<string[]>([
    'Carto Dark',
    'Carto Voyager',
    'Esri NatGeo World Map',
    'OpenTopoMap',
  ]);
  const [activeTileName, setActiveTileName] = useState<string>('Carto Dark');
  const [openMenu, setOpenMenu] = useState<'none' | 'theatre' | 'tiles' | 'layers'>('none');
  const [layers, setLayers] = useState<AirbaseOpsLayerStates>(DEFAULT_LAYERS);

  // Context menu & toast
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    lat: number;
    lng: number;
    airbase?: CampaignMapAirbase;
  } | null>(null);
  const [mapToast, setMapToast] = useState<{
    level: 'info' | 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const mapToastTimerRef = useRef<number | null>(null);

  // Map & controller refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileMapRef = useRef<Record<string, L.Layer>>({});
  const activeTileRef = useRef<L.Layer | null>(null);
  const tileSigRef = useRef<string | null>(null);
  const layersRef = useRef<{
    bounds: L.LayerGroup;
    airbases: L.LayerGroup;
    departure: L.LayerGroup;
    arrival: L.LayerGroup;
    approach: L.LayerGroup;
    overhead_pattern: L.LayerGroup;
    navaids: L.LayerGroup;
    activeProcedure: L.LayerGroup;
    measure: L.LayerGroup;
    converterPin: L.LayerGroup;
  } | null>(null);

  const procControllerRef = useRef<ActiveProcedureMapController | null>(null);
  const measureControllerRef = useRef<ActiveMeasureLayerController | null>(null);
  const lastAirbaseCtxAtRef = useRef(0);
  const elevTimerRef = useRef<number | null>(null);
  const elevSeqRef = useRef(0);

  // Synced refs for Leaflet event callbacks
  const draftRef = useRef<ProcedureEditorDraft | null>(null);
  draftRef.current = procedureDraft;
  const placingRef = useRef(true);
  placingRef.current = isPlacingOnMap;
  const openWindowsRef = useRef(openWindows);
  openWindowsRef.current = openWindows;
  const isPickingConverterRef = useRef(isPickingConverter);
  isPickingConverterRef.current = isPickingConverter;
  const unitRef = useRef<'nm' | 'km'>(unit);
  unitRef.current = unit;

  useEffect(() => {
    const nextUnit = settings.mapDistanceUnit;
    if (unitRef.current === nextUnit) return;
    setUnit(nextUnit);
    setMeasureSpeedInput((prev) => {
      const n = Number(prev);
      if (!Number.isFinite(n) || n <= 0) return prev;
      return nextUnit === 'km' ? String(Math.round(n * 1.852)) : String(Math.round(n / 1.852));
    });
  }, [settings.mapDistanceUnit]);

  useEffect(() => {
    return () => {
      if (mapToastTimerRef.current) window.clearTimeout(mapToastTimerRef.current);
      if (elevTimerRef.current) window.clearTimeout(elevTimerRef.current);
    };
  }, []);

  const handleNotify = useCallback(
    (level: 'info' | 'success' | 'warning' | 'error', message: string) => {
      setMapToast({ level, message });
      if (mapToastTimerRef.current) window.clearTimeout(mapToastTimerRef.current);
      mapToastTimerRef.current = window.setTimeout(() => setMapToast(null), 3500);

      if (level === 'success' || level === 'error') {
        addNotification({
          title: level === 'error' ? 'Airbase Operations Error' : 'Airbase Operations',
          message,
          category: 'flight_plan',
        });
      }
    },
    [addNotification]
  );

  const bringToFront = useCallback((key: OpsToolKey) => {
    setWindowOrder((prev) => [...prev.filter((k) => k !== key), key]);
  }, []);

  const getZIndex = useCallback(
    (key: OpsToolKey, fallback = 1120) => {
      const idx = windowOrder.indexOf(key);
      return idx >= 0 ? 1120 + idx * 10 : fallback;
    },
    [windowOrder]
  );

  const openWindow = useCallback(
    (key: OpsToolKey) => {
      if (key === 'measure') {
        setIsPickingConverter(false);
        setContextMenu(null);
      }
      if (key === 'procedures') {
        setIsPickingConverter(false);
        setContextMenu(null);
        setLayers((prev) => {
          const anyOn =
            prev.departure || prev.arrival || prev.approach || prev.overhead_pattern;
          return anyOn
            ? prev
            : {
                ...prev,
                departure: true,
                arrival: true,
                approach: true,
                overhead_pattern: true,
              };
        });
      }
      setOpenWindows((prev) => ({ ...prev, [key]: true }));
      bringToFront(key);
    },
    [bringToFront]
  );

  const closeWindow = useCallback((key: OpsToolKey) => {
    setOpenWindows((prev) => ({ ...prev, [key]: false }));
    if (key === 'procedures') {
      setProcedureDraft(null);
    }
    if (key === 'measure') {
      setMeasurePoints([]);
    }
    if (key === 'converter') {
      setIsPickingConverter(false);
      setConverterPin(null);
    }
  }, []);

  const toggleWindow = useCallback(
    (key: OpsToolKey) => {
      if (openWindowsRef.current[key]) {
        closeWindow(key);
      } else {
        openWindow(key);
      }
    },
    [openWindow, closeWindow]
  );

  const handleChangeUnit = useCallback(
    (nextUnit: 'nm' | 'km') => {
      if (nextUnit === unit) return;
      setUnit(nextUnit);
      setMeasureSpeedInput((prev) => {
        const n = Number(prev);
        if (!Number.isFinite(n) || n <= 0) return prev;
        return nextUnit === 'km' ? String(Math.round(n * 1.852)) : String(Math.round(n / 1.852));
      });
    },
    [unit]
  );

  const handleToggleHideProcedure = useCallback((procedureId: number) => {
    setHiddenProcedureIds((prev) => {
      const next = new Set(prev);
      if (next.has(procedureId)) {
        next.delete(procedureId);
      } else {
        next.add(procedureId);
      }
      return next;
    });
  }, []);

  const handleCenterMap = useCallback((lat: number, lng: number, zoom?: number) => {
    const map = mapRef.current;
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (typeof zoom === 'number') {
      map.setView([lat, lng], Math.max(map.getZoom(), zoom));
    } else {
      map.panTo([lat, lng]);
    }
  }, []);

  const handlePingConverterLocation = useCallback(
    (lat: number, lng: number) => {
      setConverterPin({ lat, lng, seq: Date.now() });
      handleCenterMap(lat, lng);
    },
    [handleCenterMap]
  );

  const handleResetPosition = useCallback(() => {
    const map = mapRef.current;
    if (!map || !activeTheatre) return;
    if (Array.isArray(activeTheatre.bounds_json) && activeTheatre.bounds_json.length > 0) {
      try {
        const b = L.latLngBounds(activeTheatre.bounds_json as any);
        if (b.isValid()) {
          map.fitBounds(b, { padding: [30, 30] });
          return;
        }
      } catch {
        // fallback below
      }
    }
    map.setView(
      [activeTheatre.center.lat, activeTheatre.center.lng],
      activeTheatre.center.zoom || 7
    );
  }, [activeTheatre]);

  const handleCopyText = useCallback(
    async (label: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        handleNotify('info', `Copied ${label}: ${text}`);
      } catch {
        handleNotify('warning', 'Clipboard access denied.');
      }
    },
    [handleNotify]
  );

  // Load theatres list
  const loadBootstrap = useCallback(async () => {
    if (!canManage) {
      setIsLoadingBootstrap(false);
      return;
    }
    setIsLoadingBootstrap(true);
    setError(null);
    try {
      const res = await fetchAirbaseOperationsBootstrap(baseUrl, { discordId, token: authToken });
      setTheatres(res.theatres);
      setSelectedTheatreId((prev) => {
        if (prev && res.theatres.some((t) => t.id === prev)) return prev;
        const withProcs = res.theatres.find((t) => t.procedures_count > 0);
        if (withProcs) return withProcs.id;
        const withAirbases = res.theatres.find((t) => t.airbases_count > 0);
        if (withAirbases) return withAirbases.id;
        return res.theatres[0]?.id ?? null;
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to load Airbase Operations directory.');
    } finally {
      setIsLoadingBootstrap(false);
    }
  }, [canManage, baseUrl, discordId, authToken]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Load selected theatre airbases, procedures & navaids
  const loadTheatre = useCallback(
    async (theatreId: number) => {
      setIsLoadingTheatre(true);
      setError(null);
      try {
        const res = await fetchAirbaseOperationsTheatre(baseUrl, theatreId, {
          discordId,
          token: authToken,
        });
        setActiveTheatre(res.theatre);
        setAirbases(res.airbases || []);
        setNavaids(res.navaids || []);
        setProcedureDraft(null);
        setHiddenProcedureIds(new Set());
        setMeasurePoints([]);
        setConverterPin(null);
      } catch (err: any) {
        setError(err?.message || 'Failed to load theatre airbases.');
      } finally {
        setIsLoadingTheatre(false);
      }
    },
    [baseUrl, discordId, authToken]
  );

  useEffect(() => {
    if (selectedTheatreId !== null && canManage) {
      loadTheatre(selectedTheatreId);
    }
  }, [selectedTheatreId, canManage, loadTheatre]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!canManage || !mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [35.0, 36.5],
      zoom: 7,
      minZoom: 3,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: false,
    });

    const groups = {
      bounds: L.layerGroup().addTo(map),
      airbases: L.layerGroup().addTo(map),
      departure: L.layerGroup().addTo(map),
      arrival: L.layerGroup().addTo(map),
      approach: L.layerGroup().addTo(map),
      overhead_pattern: L.layerGroup().addTo(map),
      navaids: L.layerGroup(),
      activeProcedure: L.layerGroup().addTo(map),
      measure: L.layerGroup().addTo(map),
      converterPin: L.layerGroup().addTo(map),
    };

    mapRef.current = map;
    layersRef.current = groups;

    measureControllerRef.current = new ActiveMeasureLayerController(map, groups.measure, {
      onChangePoints: (pts) => setMeasurePoints(pts),
      onDeletePoint: (index) => setMeasurePoints((prev) => prev.filter((_, i) => i !== index)),
      onInsertPoint: (index, lat, lng) =>
        setMeasurePoints((prev) => {
          const next = [...prev];
          next.splice(index, 0, { lat, lng });
          return next;
        }),
    });

    map.on('mousemove', (ev: L.LeafletMouseEvent) => {
      const lat = ev.latlng.lat;
      const lng = ev.latlng.lng;
      setCursorCoords({ lat, lng });

      const seq = ++elevSeqRef.current;
      if (elevTimerRef.current) window.clearTimeout(elevTimerRef.current);

      lookupTerrariumElevationFt(lat, lng, (elevFt, failed) => {
        if (elevSeqRef.current !== seq) return;
        if (!failed) {
          setCursorElevFt(elevFt);
          return;
        }
        elevTimerRef.current = window.setTimeout(async () => {
          if (elevSeqRef.current !== seq) return;
          try {
            const fallbackElev = await fetchTerrainElevation(baseUrl, lat, lng, authToken);
            if (elevSeqRef.current === seq) {
              setCursorElevFt(fallbackElev);
            }
          } catch {
            if (elevSeqRef.current === seq) {
              setCursorElevFt(null);
            }
          }
        }, 280);
      });
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const origTarget = ev.originalEvent?.target as HTMLElement | null;
      if (origTarget?.closest('.leaflet-popup')) return;
      setOpenMenu('none');
      setContextMenu(null);

      if (
        measureControllerRef.current?.wasInteractedRecently() ||
        procControllerRef.current?.wasInteractedRecently()
      ) {
        return;
      }

      const lat = Number(ev.latlng.lat.toFixed(6));
      const lng = Number(ev.latlng.lng.toFixed(6));

      if (isPickingConverterRef.current) {
        setConverterPick({ lat, lng });
        setConverterPin({ lat, lng, seq: Date.now() });
        setIsPickingConverter(false);
        return;
      }

      if (openWindowsRef.current.measure) {
        setMeasurePoints((prev) => [...prev, { lat, lng }]);
        return;
      }

      if (openWindowsRef.current.procedures && draftRef.current && placingRef.current) {
        setProcedureDraft((prev) => {
          if (!prev) return prev;
          if (prev.type === 'overhead_pattern') {
            return { ...prev, overhead: { ...prev.overhead, p0: { lat, lng } } };
          }
          const idx = prev.fixes.length + 1;
          let defaultName = `FIX ${idx}`;
          if (idx === 1 && prev.type === 'departure') defaultName = 'DEP';
          else if (idx === 1 && (prev.type === 'arrival' || prev.type === 'approach')) {
            defaultName = 'IAF';
          }
          return {
            ...prev,
            fixes: [
              ...prev.fixes,
              {
                name: defaultName,
                lat,
                lng,
                alt: prev.initial_altitude ?? 3000,
                speed: 250,
                type: 'FIX',
                is_fix: true,
                remarks: null,
              },
            ],
          };
        });
      }
    });

    map.on('contextmenu', (ev: L.LeafletMouseEvent) => {
      ev.originalEvent.preventDefault();
      if (Date.now() - lastAirbaseCtxAtRef.current < 50) return;
      if (measureControllerRef.current?.wasInteractedRecently()) return;
      const container = mapContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const rawX = ev.originalEvent.clientX - rect.left;
      const rawY = ev.originalEvent.clientY - rect.top;
      setOpenMenu('none');
      setContextMenu({
        x: Math.min(Math.max(12, rawX), Math.max(12, rect.width - 236)),
        y: Math.min(Math.max(12, rawY), Math.max(12, rect.height - 260)),
        lat: Number(ev.latlng.lat.toFixed(6)),
        lng: Number(ev.latlng.lng.toFixed(6)),
      });
    });

    const resizeObs = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObs.observe(mapContainerRef.current);

    return () => {
      resizeObs.disconnect();
      if (measureControllerRef.current) {
        measureControllerRef.current.clear();
        measureControllerRef.current = null;
      }
      if (procControllerRef.current) {
        procControllerRef.current.clear();
        procControllerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
      tileSigRef.current = null;
      tileMapRef.current = {};
      activeTileRef.current = null;
    };
  }, [canManage, baseUrl, authToken]);

  // Invalidate Leaflet size on Focus Mode toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = window.setTimeout(() => map.invalidateSize(), 120);
    return () => window.clearTimeout(t);
  }, [isFocusMode]);

  // Swap tile layers & center when activeTheatre changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeTheatre) return;

    const sig = `${activeTheatre.id}-${activeTheatre.name}`;
    if (tileSigRef.current !== sig) {
      tileSigRef.current = sig;
      if (activeTileRef.current && map.hasLayer(activeTileRef.current)) {
        map.removeLayer(activeTileRef.current);
      }
      const { layers: tileLayers, names, defaultName } = createDcsTileLayers(
        activeTheatre.name,
        activeTheatre.dcs_name,
        activeTheatre.bounds_json
      );
      tileMapRef.current = tileLayers;
      setTileNames(names);
      const nextLayer = tileLayers[defaultName];
      if (nextLayer) {
        nextLayer.addTo(map);
        activeTileRef.current = nextLayer;
        setActiveTileName(defaultName);
      }

      if (Array.isArray(activeTheatre.bounds_json) && activeTheatre.bounds_json.length > 0) {
        try {
          const b = L.latLngBounds(activeTheatre.bounds_json as any);
          if (b.isValid()) {
            map.fitBounds(b, { padding: [30, 30] });
            return;
          }
        } catch {
          // fallback below
        }
      }
      map.setView(
        [activeTheatre.center.lat, activeTheatre.center.lng],
        activeTheatre.center.zoom || 7
      );
    }
  }, [activeTheatre]);

  // Toggle layer visibility on map
  useEffect(() => {
    const map = mapRef.current;
    const g = layersRef.current;
    if (!map || !g) return;

    const pairs: Array<[boolean, L.LayerGroup]> = [
      [layers.airbases, g.airbases],
      [layers.departure, g.departure],
      [layers.arrival, g.arrival],
      [layers.approach, g.approach],
      [layers.overhead_pattern, g.overhead_pattern],
      [layers.navaids, g.navaids],
    ];
    pairs.forEach(([enabled, grp]) => {
      if (enabled && !map.hasLayer(grp)) grp.addTo(map);
      if (!enabled && map.hasLayer(grp)) map.removeLayer(grp);
    });
  }, [layers]);

  // Refresh zoom-dependent NAVAIDs layer on zoomend
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handleZoom = () => {
      const g = layersRef.current;
      if (!g) return;
      renderNavaidsLayer(map, g.navaids, navaids, layers.navaids);
    };
    map.on('zoomend', handleZoom);
    return () => {
      map.off('zoomend', handleZoom);
    };
  }, [navaids, layers.navaids]);

  // Cursor state when placing fixes
  useEffect(() => {
    const container = mapRef.current?.getContainer();
    if (!container) return;
    const isProcPlacing =
      openWindows.procedures &&
      Boolean(procedureDraft) &&
      isPlacingOnMap &&
      !openWindows.measure &&
      !isPickingConverter;
    if (isProcPlacing) {
      container.style.cursor = 'crosshair';
    } else if (container.style.cursor === 'crosshair') {
      container.style.cursor = '';
    }
  }, [openWindows.procedures, openWindows.measure, procedureDraft, isPlacingOnMap, isPickingConverter]);

  // Sync Measure polyline, midpoint labels & draggable markers
  useEffect(() => {
    measureControllerRef.current?.sync({
      points: measurePoints,
      isOpen: openWindows.measure,
      unit,
      speedInput: measureSpeedInput,
      theatreDeclination: activeTheatre?.magnetic_declination ?? undefined,
    });
  }, [measurePoints, openWindows.measure, unit, measureSpeedInput, activeTheatre?.magnetic_declination]);

  // Render Coordinate Converter Ping / Pin marker
  useEffect(() => {
    const g = layersRef.current;
    if (!g) return;
    g.converterPin.clearLayers();
    if (!converterPin) return;

    const icon = L.divIcon({
      className: 'bg-transparent border-0',
      iconSize: [40, 40],
      iconAnchor: [20, 20],
      html: `
        <div class="relative w-10 h-10 flex items-center justify-center pointer-events-none">
          <span class="absolute w-9 h-9 rounded-full border-2 border-sky-400 bg-sky-500/25 animate-ping"></span>
          <span class="absolute w-7 h-7 rounded-full border border-sky-400/70 bg-sky-500/15"></span>
          <span class="relative w-3 h-3 rounded-full bg-sky-500 border-2 border-white shadow-[0_0_12px_rgba(56,189,248,0.95)]"></span>
        </div>
      `,
    });

    const marker = L.marker([converterPin.lat, converterPin.lng], {
      icon,
      zIndexOffset: 1500,
    });
    marker.on('click', (ev) => {
      L.DomEvent.stopPropagation(ev);
    });
    marker.bindTooltip(
      `${formatCoordinateDdm(converterPin.lat, converterPin.lng)} • ${toMgrs(
        converterPin.lat,
        converterPin.lng,
        5
      )}`,
      { direction: 'top', offset: [0, -14], className: 'gtfo-map-tooltip' }
    );
    marker.addTo(g.converterPin);
  }, [converterPin]);

  const handleSelectTile = (name: string) => {
    const map = mapRef.current;
    const next = tileMapRef.current[name];
    if (!map || !next) return;
    if (activeTileRef.current && map.hasLayer(activeTileRef.current)) {
      map.removeLayer(activeTileRef.current);
    }
    next.addTo(map);
    activeTileRef.current = next;
    setActiveTileName(name);
    setOpenMenu('none');
  };

  const handleProcedureSaved = useCallback(
    (saved: CampaignMapProcedure, isNew: boolean) => {
      setAirbases((prev) =>
        prev.map((ab) => {
          if (ab.id !== saved.airbase_id) return ab;
          const list = ab.procedures || [];
          const idx = list.findIndex((p) => p.id === saved.id);
          const nextList =
            idx >= 0 ? list.map((p, i) => (i === idx ? saved : p)) : [...list, saved];
          return { ...ab, procedures: nextList };
        })
      );
      if (isNew && activeTheatre) {
        setTheatres((prev) =>
          prev.map((t) =>
            t.id === activeTheatre.id ? { ...t, procedures_count: t.procedures_count + 1 } : t
          )
        );
      }
    },
    [activeTheatre]
  );

  const handleProcedureDeleted = useCallback(
    (procedureId: number, airbaseId: number) => {
      setAirbases((prev) =>
        prev.map((ab) =>
          ab.id === airbaseId || (ab.procedures || []).some((p) => p.id === procedureId)
            ? { ...ab, procedures: (ab.procedures || []).filter((p) => p.id !== procedureId) }
            : ab
        )
      );
      if (activeTheatre) {
        setTheatres((prev) =>
          prev.map((t) =>
            t.id === activeTheatre.id
              ? { ...t, procedures_count: Math.max(0, t.procedures_count - 1) }
              : t
          )
        );
      }
    },
    [activeTheatre]
  );

  const handleChartSaved = useCallback(
    (saved: AirbaseChartItem, isNew: boolean) => {
      setAirbases((prev) =>
        prev.map((ab) => {
          if (ab.id !== saved.airbase_id) return ab;
          const list = ab.charts || [];
          const idx = list.findIndex((c) => c.id === saved.id);
          const nextList =
            idx >= 0 ? list.map((c, i) => (i === idx ? saved : c)) : [...list, saved];
          return { ...ab, charts: nextList };
        })
      );
      if (isNew && activeTheatre) {
        setTheatres((prev) =>
          prev.map((t) =>
            t.id === activeTheatre.id
              ? { ...t, charts_count: (t.charts_count ?? 0) + 1 }
              : t
          )
        );
      }
    },
    [activeTheatre]
  );

  const handleChartDeleted = useCallback(
    (chartId: number, airbaseId: number) => {
      setAirbases((prev) =>
        prev.map((ab) =>
          ab.id === airbaseId || (ab.charts || []).some((c) => c.id === chartId)
            ? { ...ab, charts: (ab.charts || []).filter((c) => c.id !== chartId) }
            : ab
        )
      );
      if (activeTheatre) {
        setTheatres((prev) =>
          prev.map((t) =>
            t.id === activeTheatre.id
              ? { ...t, charts_count: Math.max(0, (t.charts_count ?? 0) - 1) }
              : t
          )
        );
      }
    },
    [activeTheatre]
  );

  // Render bounds, airbases, static procedures & navaids
  useEffect(() => {
    const map = mapRef.current;
    const g = layersRef.current;
    if (!map || !g) return;

    renderTheatreBounds(g.bounds, activeTheatre?.bounds_json, activeTheatre?.name);
    renderNavaidsLayer(map, g.navaids, navaids, layers.navaids);

    g.airbases.clearLayers();
    airbases.forEach((ab) => {
      if (!Number.isFinite(ab.lat) || !Number.isFinite(ab.lng) || (ab.lat === 0 && ab.lng === 0)) {
        return;
      }
      const procCount = (ab.procedures || []).length;
      const towerColor = procCount > 0 ? 'text-cyan-400' : 'text-stone-300';
      const safeName = ab.name.replace(/[<>&"']/g, '');
      const safeIcao = ab.icao ? ab.icao.replace(/[<>&"']/g, '') : '';
      const icaoBadge = safeIcao
        ? `<span class="text-[10px] font-mono font-bold text-cyan-300 bg-stone-950/90 border border-stone-700/80 px-1 rounded leading-tight mb-0.5 whitespace-nowrap pointer-events-none">${safeIcao}</span>`
        : '';
      const countBadge =
        procCount > 0
          ? `<span class="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-cyan-500 text-stone-950 border border-stone-950 text-[10px] font-mono font-black flex items-center justify-center leading-none shadow shrink-0">${procCount}</span>`
          : '';
      const icon = L.divIcon({
        className: 'airbase-icon group',
        html: `<div class="flex flex-col items-center justify-center select-none cursor-pointer">
          ${icaoBadge}
          <div class="relative ${towerColor} transition-transform duration-200 group-hover:scale-110">
            ${SVG_ATC_TOWER}
            ${countBadge}
          </div>
          <span class="text-stone-100 font-bold text-xs bg-stone-900/90 border border-stone-700/90 px-1.5 py-0.5 rounded shadow-md mt-0.5 whitespace-nowrap pointer-events-none group-hover:border-cyan-400/80">${safeName}</span>
        </div>`,
        iconSize: [44, 52],
        iconAnchor: [22, 22],
      });

      const marker = L.marker([ab.lat, ab.lng], { icon });
      marker.on('contextmenu', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.preventDefault(ev.originalEvent);
        L.DomEvent.stopPropagation(ev.originalEvent);
        L.DomEvent.stopPropagation(ev);
        lastAirbaseCtxAtRef.current = Date.now();
        map.closePopup();
        const container = mapContainerRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const rawX = ev.originalEvent.clientX - rect.left;
        const rawY = ev.originalEvent.clientY - rect.top;
        setOpenMenu('none');
        setContextMenu({
          x: Math.min(Math.max(12, rawX), Math.max(12, rect.width - 246)),
          y: Math.min(Math.max(12, rawY), Math.max(12, rect.height - 290)),
          lat: Number(ab.lat.toFixed(6)),
          lng: Number(ab.lng.toFixed(6)),
          airbase: ab,
        });
      });

      marker.bindPopup(() => {
        const chartCount = (ab.charts || []).length;
        const container = document.createElement('div');
        container.className = 'p-2 text-xs text-stone-200 min-w-[220px] space-y-2';
        container.innerHTML = `
          <div>
            <div class="font-bold text-sm text-white">${safeName}</div>
            <div class="text-[11px] font-mono text-stone-400">
              ${
                [ab.icao, ab.elevation ? `${ab.elevation} ft` : null, ab.tacan ? `TCN ${ab.tacan}` : null]
                  .filter(Boolean)
                  .join(' · ') || 'Airbase'
              }
            </div>
          </div>
          <div class="text-[11px] text-stone-300">${procCount} procedure${
            procCount === 1 ? '' : 's'
          } · ${chartCount} chart${chartCount === 1 ? '' : 's'}</div>
          <div class="flex flex-col gap-1.5">
            <button type="button" class="ab-new-proc w-full px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs cursor-pointer">
              + Create Procedure Here
            </button>
            <button type="button" class="ab-manage-charts w-full px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs cursor-pointer">
              Manage Charts (${chartCount})
            </button>
          </div>
        `;
        const btn = container.querySelector('.ab-new-proc') as HTMLButtonElement | null;
        btn?.addEventListener('click', () => {
          marker.closePopup();
          setProcedureDraft(buildNewProcedureDraft(ab, { lat: ab.lat, lng: ab.lng }, 'departure'));
          setIsPlacingOnMap(true);
          openWindow('procedures');
        });
        const chartsBtn = container.querySelector('.ab-manage-charts') as HTMLButtonElement | null;
        chartsBtn?.addEventListener('click', () => {
          marker.closePopup();
          setChartsFilterAirbaseId(ab.id ?? null);
          openWindow('charts');
        });
        return container;
      });
      marker.addTo(g.airbases);
    });

    renderAirbaseProceduresLayer(
      {
        departure: g.departure,
        arrival: g.arrival,
        approach: g.approach,
        overhead_pattern: g.overhead_pattern,
      },
      airbases,
      () => {},
      {
        showApplyButtons: false,
        includeInactive: layers.showInactive,
        hiddenProcedureId: openWindows.procedures ? procedureDraft?.id ?? null : null,
        hiddenProcedureIds,
        canManageProcedures: true,
        onToggleHideProcedure: (proc) => handleToggleHideProcedure(proc.id),
        onEditProcedure: (proc) => {
          setProcedureDraft(buildDraftFromProcedure(proc, airbases));
          setIsPlacingOnMap(true);
          openWindow('procedures');
        },
        onDeleteProcedure: async (proc) => {
          try {
            await deleteAirbaseProcedure(baseUrl, proc.id, { discordId, token: authToken });
            handleProcedureDeleted(proc.id, proc.airbase_id);
            handleNotify('success', `Deleted procedure "${proc.name}".`);
          } catch (err: any) {
            handleNotify('error', err?.message || 'Failed to delete procedure.');
          }
        },
      }
    );
  }, [
    activeTheatre,
    airbases,
    navaids,
    layers.navaids,
    layers.showInactive,
    openWindows.procedures,
    procedureDraft?.id,
    hiddenProcedureIds,
    handleToggleHideProcedure,
    openWindow,
    baseUrl,
    discordId,
    authToken,
    handleProcedureDeleted,
    handleNotify,
  ]);

  // Sync interactive ActiveProcedureMapController
  useEffect(() => {
    const map = mapRef.current;
    const g = layersRef.current;
    if (!map || !g) return;

    const callbacks = {
      onMoveFix: (index: number, lat: number, lng: number) => {
        setProcedureDraft((prev) =>
          prev
            ? {
                ...prev,
                fixes: prev.fixes.map((f, i) => (i === index ? { ...f, lat, lng } : f)),
              }
            : prev
        );
      },
      onUpdateFix: (index: number, patch: Record<string, any>) => {
        setProcedureDraft((prev) =>
          prev
            ? {
                ...prev,
                fixes: prev.fixes.map((f, i) => (i === index ? { ...f, ...patch } : f)),
              }
            : prev
        );
      },
      onDeleteFix: (index: number) => {
        setProcedureDraft((prev) =>
          prev ? { ...prev, fixes: prev.fixes.filter((_, i) => i !== index) } : prev
        );
      },
      onInsertFixAt: (insertIndex: number, lat: number, lng: number) => {
        setProcedureDraft((prev) => {
          if (!prev) return prev;
          const next = [...prev.fixes];
          next.splice(insertIndex, 0, {
            name: `FIX ${insertIndex + 1}`,
            lat,
            lng,
            alt: prev.initial_altitude ?? 3000,
            speed: 250,
            type: 'FIX',
            is_fix: true,
            remarks: null,
          });
          return { ...prev, fixes: next };
        });
      },
      onMoveOverheadP0: (lat: number, lng: number) => {
        setProcedureDraft((prev) =>
          prev ? { ...prev, overhead: { ...prev.overhead, p0: { lat, lng } } } : prev
        );
      },
      onUpdateOverheadHandle: (course: number, lengthNm: number) => {
        setProcedureDraft((prev) =>
          prev
            ? { ...prev, overhead: { ...prev.overhead, course, lengthNm } }
            : prev
        );
      },
    };

    if (!procControllerRef.current) {
      procControllerRef.current = new ActiveProcedureMapController(
        map,
        g.activeProcedure,
        callbacks
      );
    } else {
      procControllerRef.current.setCallbacks(callbacks);
    }

    procControllerRef.current.sync({
      draft: openWindows.procedures ? procedureDraft : null,
      unit,
      magneticDeclination: activeTheatre?.magnetic_declination ?? null,
    });
  }, [procedureDraft, openWindows.procedures, unit, activeTheatre?.magnetic_declination]);

  // Keyboard shortcuts matching CampaignMapTab
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (openMenu !== 'none') {
          setOpenMenu('none');
          return;
        }
        if (isPickingConverter) {
          setIsPickingConverter(false);
          return;
        }
        if (openWindowsRef.current.measure) {
          closeWindow('measure');
          return;
        }
        if (isFocusMode) {
          setIsFocusMode(false);
        }
        return;
      }
      if (!e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'p') {
        e.preventDefault();
        toggleWindow('procedures');
      } else if (k === 'k') {
        e.preventDefault();
        toggleWindow('charts');
      } else if (k === 'm') {
        e.preventDefault();
        toggleWindow('measure');
      } else if (k === 'c') {
        e.preventDefault();
        toggleWindow('converter');
      } else if (k === 'u') {
        e.preventDefault();
        handleChangeUnit(unit === 'nm' ? 'km' : 'nm');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setIsFocusMode((f) => !f);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu, openMenu, isPickingConverter, isFocusMode, closeWindow, toggleWindow, handleChangeUnit, unit]);

  const totalProceduresInTheatre = useMemo(
    () => airbases.reduce((acc, ab) => acc + (ab.procedures || []).length, 0),
    [airbases]
  );

  const totalChartsInTheatre = useMemo(
    () => airbases.reduce((acc, ab) => acc + (ab.charts || []).length, 0),
    [airbases]
  );

  const activePickPrompt = isPickingConverter
    ? 'Click map to pick a coordinate for the Converter'
    : openWindows.measure
      ? 'Ruler active — click map to add waypoints, drag points to adjust'
      : openWindows.procedures && procedureDraft && isPlacingOnMap
        ? procedureDraft.type === 'overhead_pattern'
          ? 'Drag P0 anchor or Break handle · Click map to reposition P0'
          : 'Click map to append fix · Click leg to split · Alt+Click to remove'
        : null;

  if (!canManage) {
    return (
      <div className="p-10 text-center space-y-3 rounded-3xl border border-stone-800 bg-stone-900/60 max-w-xl mx-auto mt-12">
        <LockSimple className="w-10 h-10 text-amber-400 mx-auto" weight="duotone" />
        <h2 className="font-display font-bold text-lg text-stone-100">
          Council Clearance Required
        </h2>
        <p className="text-xs text-stone-400">
          Airbase Operations procedure authoring is currently restricted to Council Members.
        </p>
      </div>
    );
  }

  const wrapperClasses = isFocusMode
    ? 'fixed inset-0 !m-0 z-[1050] h-[100dvh] w-screen bg-stone-950 flex flex-col'
    : 'relative isolate z-0 w-full flex-1 min-h-[360px] sm:min-h-[480px] rounded-xl overflow-hidden border border-stone-800 bg-stone-950 flex flex-col shadow-2xl';

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full gap-3">
      <PageHeader
        compact
        className="relative z-30"
        ariaLabel="Airbase Operations breadcrumb"
        breadcrumbs={[
          { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { label: 'Airbase Operations', icon: <Path className="w-3.5 h-3.5" /> },
          ...(activeTheatre ? [{ label: activeTheatre.name }] : []),
        ]}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            <span>
              {activeTheatre
                ? `${activeTheatre.name} — Airbase Procedures`
                : 'Airbase Operations'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs font-mono font-semibold">
              {airbases.length} airbases · {totalProceduresInTheatre} procedures ·{' '}
              {totalChartsInTheatre} charts
            </span>
          </span>
        }
        actions={
          <>
            {theatres.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'theatre' ? 'none' : 'theatre'))}
                  className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-900 border border-stone-800 hover:border-cyan-500/60 flex items-center gap-2 text-xs font-bold text-stone-100 cursor-pointer"
                >
                  <GlobeHemisphereWest className="w-4 h-4 text-cyan-400" weight="duotone" />
                  <span>{activeTheatre?.name || 'Select Theatre'}</span>
                  <CaretDown className="w-3.5 h-3.5 text-stone-400" />
                </button>
                {openMenu === 'theatre' && (
                  <div className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-stone-700 bg-stone-950/95 backdrop-blur-xl shadow-2xl overflow-hidden z-50 p-1.5 space-y-1 max-h-80 overflow-y-auto">
                    {theatres.map((t) => {
                      const isSel = t.id === selectedTheatreId;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTheatreId(t.id);
                            setOpenMenu('none');
                          }}
                          className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                            isSel
                              ? 'bg-cyan-500/15 border border-cyan-500/50 text-cyan-200'
                              : 'hover:bg-stone-800 text-stone-200 border border-transparent'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{t.name}</div>
                            <div className="text-[11px] font-mono text-stone-400">
                              {t.airbases_count} airbases · {t.procedures_count} proc
                            </div>
                          </div>
                          {isSel && (
                            <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" weight="bold" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const defaultAb = airbases.find((a) => a.id) || null;
                setProcedureDraft(
                  buildNewProcedureDraft(
                    defaultAb,
                    activeTheatre?.center || { lat: 35.0, lng: 36.5 },
                    'departure'
                  )
                );
                setIsPlacingOnMap(true);
                openWindow('procedures');
              }}
              disabled={!activeTheatre || airbases.length === 0}
              className="h-10 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              <span>New Procedure</span>
            </button>

            <button
              type="button"
              onClick={() => selectedTheatreId && loadTheatre(selectedTheatreId)}
              disabled={isLoadingTheatre || isLoadingBootstrap}
              className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${
                  isLoadingTheatre || isLoadingBootstrap ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {error && (
        <div className="px-4 py-2 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200 text-xs">
          {error}
        </div>
      )}

      {/* Full Map Frame (Matching CampaignMapTab) */}
      <div className={wrapperClasses}>
        <div
          className={`campaign-map-canvas relative flex-1 w-full overflow-hidden ${
            activePickPrompt ? 'gtfo-map-picking' : ''
          }`}
        >
          <div ref={mapContainerRef} className="w-full h-full bg-[#09090b]" />

          {/* Top-Left Toolbar */}
          <div className="absolute top-3 left-3 z-[1000] pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleWindow('procedures')}
              title="Airbase Procedure Planner (Alt + P)"
              className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shadow-lg transition cursor-pointer ${
                openWindows.procedures
                  ? 'bg-cyan-600/25 border-cyan-500/80 text-cyan-200'
                  : 'bg-stone-900/90 border-stone-700 text-stone-200 hover:bg-stone-800'
              }`}
            >
              <Path className="w-4 h-4 text-cyan-400" weight="duotone" />
              <span>Procedures</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setChartsFilterAirbaseId(null);
                toggleWindow('charts');
              }}
              title="Airbase Charts Library (Alt + K)"
              className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shadow-lg transition cursor-pointer ${
                openWindows.charts
                  ? 'bg-emerald-600/25 border-emerald-500/80 text-emerald-200'
                  : 'bg-stone-900/90 border-stone-700 text-stone-200 hover:bg-stone-800'
              }`}
            >
              <Images className="w-4 h-4 text-emerald-400" weight="duotone" />
              <span>Charts</span>
              {totalChartsInTheatre > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-mono text-emerald-300">
                  {totalChartsInTheatre}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => toggleWindow('measure')}
              title="Ruler & Bearing Tool (Alt + M)"
              className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shadow-lg transition cursor-pointer ${
                openWindows.measure
                  ? 'bg-amber-600/25 border-amber-500/80 text-amber-200'
                  : 'bg-stone-900/90 border-stone-700 text-stone-200 hover:bg-stone-800'
              }`}
            >
              <Ruler className="w-4 h-4 text-amber-400" weight="duotone" />
              <span>Ruler</span>
            </button>

            <button
              type="button"
              onClick={() => toggleWindow('converter')}
              title="Coordinate Converter (Alt + C)"
              className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shadow-lg transition cursor-pointer ${
                openWindows.converter
                  ? 'bg-sky-600/25 border-sky-500/80 text-sky-200'
                  : 'bg-stone-900/90 border-stone-700 text-stone-200 hover:bg-stone-800'
              }`}
            >
              <ArrowsLeftRight className="w-4 h-4 text-stone-300" weight="duotone" />
              <span>Converter</span>
            </button>
          </div>

          {/* Top-Right Controls: Tiles / Layers / Refresh */}
          <div className="absolute top-3 right-3 z-[1000] pointer-events-auto flex items-center gap-1.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'tiles' ? 'none' : 'tiles'))}
                className="h-9 px-3 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 flex items-center gap-1.5 backdrop-blur-md shadow-lg cursor-pointer"
              >
                <MapTrifold className="w-4 h-4 text-amber-400" weight="duotone" />
                <span>Tiles</span>
                <CaretDown className="w-3 h-3 text-stone-400" />
              </button>
              {openMenu === 'tiles' && (
                <div className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-stone-700 bg-stone-950/95 backdrop-blur-md shadow-2xl p-1.5 space-y-1">
                  {tileNames.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => handleSelectTile(name)}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
                        activeTileName === name
                          ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30'
                          : 'text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      <span>{name}</span>
                      {activeTileName === name && <Check className="w-3.5 h-3.5" weight="bold" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'layers' ? 'none' : 'layers'))}
                className="h-9 px-3 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 flex items-center gap-1.5 backdrop-blur-md shadow-lg cursor-pointer"
              >
                <Stack className="w-4 h-4 text-cyan-400" weight="duotone" />
                <span>Layers</span>
                <CaretDown className="w-3 h-3 text-stone-400" />
              </button>
              {openMenu === 'layers' && (
                <div className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-stone-700 bg-stone-950/95 backdrop-blur-md shadow-2xl p-2 space-y-1 text-xs">
                  {(
                    [
                      { key: 'airbases', label: 'Airbases' },
                      { key: 'departure', label: 'Departures (SID)' },
                      { key: 'arrival', label: 'Arrivals (STAR)' },
                      { key: 'approach', label: 'Approaches (IAP)' },
                      { key: 'overhead_pattern', label: 'Overhead Patterns' },
                      { key: 'navaids', label: 'NAVAIDs' },
                      { key: 'showInactive', label: 'Show Inactive' },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-stone-800 cursor-pointer text-stone-200"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={layers[item.key]}
                        onChange={() =>
                          setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                        }
                        className="accent-cyan-500"
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => selectedTheatreId && loadTheatre(selectedTheatreId)}
              disabled={isLoadingTheatre || isLoadingBootstrap}
              title="Refresh Theatre Airbases & Procedures"
              className="h-9 w-9 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-stone-200 flex items-center justify-center backdrop-blur-md shadow-lg cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-4 h-4 text-amber-400 ${
                  isLoadingTheatre || isLoadingBootstrap ? 'animate-spin' : ''
                }`}
              />
            </button>
          </div>

          {/* Active Mode Banner */}
          {activePickPrompt && (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[1050] flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-stone-950/90 border border-cyan-500/60 text-cyan-200 text-xs font-semibold shadow-2xl backdrop-blur-md">
              {openWindows.procedures && procedureDraft ? (
                <AirplaneTakeoff className="w-3.5 h-3.5 text-cyan-400 shrink-0" weight="duotone" />
              ) : (
                <CrosshairSimple className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
              )}
              <span>{activePickPrompt}</span>
              {(isPickingConverter || openWindows.measure) && (
                <button
                  type="button"
                  onClick={() => {
                    if (isPickingConverter) setIsPickingConverter(false);
                    else if (openWindows.measure) closeWindow('measure');
                  }}
                  className="ml-1 px-2 py-0.5 rounded bg-stone-900/90 hover:bg-stone-800 text-[11px] font-bold text-stone-200 border border-stone-700 cursor-pointer"
                >
                  Done
                </button>
              )}
            </div>
          )}

          {/* Inline Map Toast */}
          {mapToast && (
            <div
              className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-[1100] px-3.5 py-2 rounded-xl border text-xs font-semibold shadow-2xl backdrop-blur-md ${
                mapToast.level === 'error'
                  ? 'bg-rose-950/95 border-rose-500/60 text-rose-200'
                  : mapToast.level === 'warning'
                    ? 'bg-amber-950/95 border-amber-500/60 text-amber-200'
                    : mapToast.level === 'success'
                      ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-200'
                      : 'bg-stone-950/95 border-stone-700 text-stone-200'
              }`}
            >
              {mapToast.message}
            </div>
          )}

          {/* Right-Click Context Menu */}
          {contextMenu && (
            <div
              style={{ left: contextMenu.x, top: contextMenu.y }}
              onContextMenu={(e) => e.preventDefault()}
              className="absolute z-[1300] w-60 rounded-xl bg-stone-950/95 border border-stone-700/90 shadow-2xl backdrop-blur-md py-1.5 text-xs text-stone-200"
            >
              <div className="px-3 py-1.5 border-b border-stone-800 space-y-0.5">
                {contextMenu.airbase && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-stone-100 truncate">
                      {contextMenu.airbase.name}
                    </span>
                    {contextMenu.airbase.icao && (
                      <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-700 text-[10px] font-mono font-bold text-cyan-300 shrink-0">
                        {contextMenu.airbase.icao}
                      </span>
                    )}
                  </div>
                )}
                <div className="text-[11px] font-mono text-amber-400/90">
                  {formatCoordinateDdm(contextMenu.lat, contextMenu.lng)}
                </div>
              </div>

              {contextMenu.airbase && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const ab = contextMenu.airbase!;
                      setContextMenu(null);
                      setProcedureDraft(
                        buildNewProcedureDraft(ab, { lat: ab.lat, lng: ab.lng }, 'departure')
                      );
                      setIsPlacingOnMap(true);
                      openWindow('procedures');
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 text-cyan-300 cursor-pointer"
                  >
                    <Path className="w-3.5 h-3.5 shrink-0" />
                    <span>Create Procedure...</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ab = contextMenu.airbase!;
                      setContextMenu(null);
                      setChartsFilterAirbaseId(ab.id ?? null);
                      openWindow('charts');
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 text-emerald-300 border-b border-stone-800 cursor-pointer"
                  >
                    <Images className="w-3.5 h-3.5 shrink-0" />
                    <span>Manage Charts...</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  void handleCopyText('LLDM', formatCoordinateDdm(contextMenu.lat, contextMenu.lng));
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copy LLDM</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCopyText('LLDMS', formatCoordinateDms(contextMenu.lat, contextMenu.lng));
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-sky-400" />
                <span>Copy LLDMS</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCopyText('MGRS', toMgrs(contextMenu.lat, contextMenu.lng, 5));
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-amber-400" />
                <span>Copy MGRS</span>
              </button>
              <div className="border-t border-stone-800 my-1" />
              <button
                type="button"
                onClick={() => {
                  setMeasurePoints((prev) => [
                    ...prev,
                    { lat: contextMenu.lat, lng: contextMenu.lng },
                  ]);
                  openWindow('measure');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 text-amber-300 cursor-pointer"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Measure from Here</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConverterPick({ lat: contextMenu.lat, lng: contextMenu.lng });
                  setConverterPin({ lat: contextMenu.lat, lng: contextMenu.lng, seq: Date.now() });
                  openWindow('converter');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-sky-400" />
                <span>Open in Converter</span>
              </button>
            </div>
          )}

          {/* Floating Tool Windows (Portaled over the map frame) */}
          <ProcedurePlannerDrawer
            presentation="floating"
            isOpen={openWindows.procedures}
            onClose={() => closeWindow('procedures')}
            zIndex={getZIndex('procedures', 1135)}
            onFocus={() => bringToFront('procedures')}
            apiBaseUrl={baseUrl}
            discordId={discordId}
            token={authToken}
            airbases={airbases}
            navaids={navaids}
            unit={unit}
            showInactiveDefault={layers.showInactive}
            showInactive={layers.showInactive}
            onToggleShowInactive={(next) => setLayers((prev) => ({ ...prev, showInactive: next }))}
            hiddenProcedureIds={hiddenProcedureIds}
            onToggleHideProcedure={handleToggleHideProcedure}
            onSetHiddenProcedureIds={setHiddenProcedureIds}
            draft={procedureDraft}
            onDraftChange={setProcedureDraft}
            isPlacingOnMap={isPlacingOnMap}
            onTogglePlacingOnMap={() => setIsPlacingOnMap((v) => !v)}
            mapCenterFallback={activeTheatre?.center || { lat: 35.0, lng: 36.5 }}
            onPanToPoint={handleCenterMap}
            onPanToFixIndex={(idx) => procControllerRef.current?.panAndOpenPopup(idx)}
            onSaved={handleProcedureSaved}
            onDeleted={handleProcedureDeleted}
            onNotify={handleNotify}
          />

          <AirbaseChartsDrawer
            isOpen={openWindows.charts}
            onClose={() => closeWindow('charts')}
            zIndex={getZIndex('charts', 1145)}
            onFocus={() => bringToFront('charts')}
            apiBaseUrl={baseUrl}
            discordId={discordId}
            token={authToken}
            airbases={airbases}
            initialAirbaseId={chartsFilterAirbaseId}
            onPanToPoint={handleCenterMap}
            onSaved={handleChartSaved}
            onDeleted={handleChartDeleted}
            onNotify={handleNotify}
          />

          <MeasureToolDrawer
            isOpen={openWindows.measure}
            onClose={() => closeWindow('measure')}
            zIndex={getZIndex('measure', 1170)}
            onFocus={() => bringToFront('measure')}
            points={measurePoints}
            unit={unit}
            onToggleUnit={handleChangeUnit}
            speedInput={measureSpeedInput}
            onSpeedChange={setMeasureSpeedInput}
            onUndoLast={() => setMeasurePoints((prev) => prev.slice(0, -1))}
            onRemovePoint={(idx) =>
              setMeasurePoints((prev) => prev.filter((_, i) => i !== idx))
            }
            onClear={() => setMeasurePoints([])}
            onCenterPoint={(lat, lng) => handleCenterMap(lat, lng)}
            theatreDeclination={activeTheatre?.magnetic_declination}
          />

          <CoordinateConverterDrawer
            isOpen={openWindows.converter}
            onClose={() => closeWindow('converter')}
            zIndex={getZIndex('converter', 1180)}
            onFocus={() => bringToFront('converter')}
            apiBaseUrl={baseUrl}
            token={authToken}
            pickedCoords={converterPick}
            activeBullseye={null}
            theatreDeclination={activeTheatre?.magnetic_declination}
            unit={unit}
            onCenterMap={handlePingConverterLocation}
            hasActivePin={Boolean(converterPin)}
            onClearPin={() => setConverterPin(null)}
            isPicking={isPickingConverter}
            onTogglePicking={() => {
              const next = !isPickingConverter;
              setContextMenu(null);
              setIsPickingConverter(next);
            }}
          />
        </div>

        {/* Bottom Portal Telemetry HUD Footer */}
        <CampaignMapHudFooter
          cursorCoords={cursorCoords}
          coordMode={coordMode}
          onToggleCoordMode={() => setCoordMode((m) => (m === 'ddm' ? 'dms' : 'ddm'))}
          bullseyes={[]}
          activeBullseyeIndex={0}
          onCycleBullseye={() => {}}
          braaFormatted={null}
          cursorElevFt={cursorElevFt}
          unit={unit}
          onToggleUnit={() => handleChangeUnit(unit === 'nm' ? 'km' : 'nm')}
          onResetPosition={handleResetPosition}
          isFocusMode={isFocusMode}
          onToggleFocusMode={() => setIsFocusMode((f) => !f)}
          navaidsEnabled={layers.navaids}
          onToggleNavaids={() => setLayers((prev) => ({ ...prev, navaids: !prev.navaids }))}
        />
      </div>
    </div>
  );
};
