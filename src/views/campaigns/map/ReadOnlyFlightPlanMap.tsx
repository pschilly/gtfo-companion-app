import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowsClockwise,
  CaretRight,
  CheckCircle,
  CircleNotch,
  Compass,
  Copy,
  Crosshair,
  Eye,
  EyeSlash,
  Images,
  Info,
  LockSimple,
  MapPin,
  Path,
  Ruler,
  ShareNetwork,
  SlidersHorizontal,
  Warehouse,
  WarningCircle,
  Wind,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../../../config/constants';
import { useApp } from '../../../context/AppContext';
import {
  fetchCampaignMapPayload,
  fetchTerrainElevation,
} from '../../../services/campaignMapService';
import {
  CampaignMapAirbase,
  CampaignMapPayload,
  CampaignMapPolygonGroup,
  FlightPlanDetail,
  FlightPlanRoutePoint,
} from '../../../types';
import { copyShareLinkToClipboard } from '../../../utils/deepLinks';
import { ActiveFlightPlanMapController } from './activeFlightPlanLayer';
import { ActiveMeasureLayerController } from './activeMeasureLayer';
import { TacticalMarkingsMapController } from './activeTacticalMarkingsLayer';
import { AirbaseChartsViewerDrawer } from './AirbaseChartsViewerDrawer';
import { AirbaseWarehouseDrawer } from './AirbaseWarehouseDrawer';
import { AirbaseWeatherDrawer } from './AirbaseWeatherDrawer';
import { CampaignMapHudFooter } from './CampaignMapHudFooter';
import {
  CampaignMapLayerControls,
  DEFAULT_PORTAL_LAYER_STATES,
  PortalLayerStates,
} from './CampaignMapLayerControls';
import { CoordinateConverterDrawer } from './CoordinateConverterDrawer';
import {
  DoghouseConfig,
  TickConfig,
  getAvailableSequences,
  isAdditionalPoint,
  isDivertPoint,
  isAh64Airframe,
  isF14Airframe,
  isF16Airframe,
  isF18Airframe,
  isJf17Airframe,
  isTargetPoint,
} from './flightPlanner/helpers';
import {
  calculateBearingDegrees,
  calculateDistanceNm,
  formatCoordinateDdm,
  lookupTerrariumElevationFt,
  toMgrs,
} from './geodesy';
import { MapLegendModal } from './MapLegendModal';
import { MeasurePoint, MeasureToolDrawer } from './MeasureToolDrawer';
import {
  createDcsTileLayers,
  createGtfoHillshadeLayer,
  hasGtfoHillshade,
  matchAirbaseRole,
  renderAirbaseProceduresLayer,
  renderAirbasesLayer,
  renderBullseyesLayer,
  renderClusteredFlightPlansLayer,
  renderFrontLineLayer,
  renderMissionsLayer,
  renderNavaidsLayer,
  renderPolygonGroupsLayer,
  renderSupportAssetsLayer,
  renderTheatreBounds,
  renderThreatsLayer,
} from './portalLayers';

export interface ReadOnlyFlightPlanMapProps {
  plan: FlightPlanDetail;
  className?: string;
  /** Tailwind height class when embedded in a scrollable page (e.g. 'h-[680px]'). */
  heightClass?: string;
}

type ReadOnlyWindowKey = 'measure' | 'converter' | 'weather' | 'warehouse' | 'charts' | 'legend';

const READ_ONLY_DEFAULT_LAYERS: PortalLayerStates = {
  ...DEFAULT_PORTAL_LAYER_STATES,
  flightPlans: false,
  logistics: false,
};

function inferFallbackTheatre(plan: FlightPlanDetail): string {
  const rawTheatre =
    (typeof plan.campaign?.theatre === 'object' && plan.campaign?.theatre !== null
      ? (plan.campaign.theatre as { name?: string }).name
      : plan.campaign?.theatre) ||
    (plan as { theatre?: string | null }).theatre;
  if (rawTheatre && typeof rawTheatre === 'string' && rawTheatre.trim()) {
    return rawTheatre.trim();
  }
  const dep = (plan.departure_airfield || '').toLowerCase();
  if (dep.includes('incirlik') || dep.includes('ramat') || dep.includes('aleppo')) return 'Syria';
  if (dep.includes('nellis') || dep.includes('creech')) return 'Nevada';
  if (dep.includes('krymsk') || dep.includes('batumi') || dep.includes('senaki')) return 'Caucasus';
  if (dep.includes('andersen') || dep.includes('saipan') || dep.includes('rota')) {
    return 'Mariana Islands';
  }
  return 'Persian Gulf';
}

function getValidRoutePoints(plan: FlightPlanDetail): Array<{
  pt: FlightPlanRoutePoint;
  globalIdx: number;
  lat: number;
  lng: number;
}> {
  const out: Array<{ pt: FlightPlanRoutePoint; globalIdx: number; lat: number; lng: number }> = [];
  (plan.route_points || []).forEach((pt, idx) => {
    const lat = Number(pt.lat);
    const lng = Number(pt.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
      out.push({ pt, globalIdx: idx, lat, lng });
    }
  });
  return out;
}

export const ReadOnlyFlightPlanMap: React.FC<ReadOnlyFlightPlanMapProps> = ({
  plan,
  className = '',
  heightClass = 'h-full flex-1',
}) => {
  const {
    settings,
    userSession,
    memberProfile,
    campaignsList,
    trainingMapsList,
    openSettingsSubTab,
  } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;
  const discordId = userSession?.id || memberProfile?.discordId || null;

  const readOnlyPlan = useMemo<FlightPlanDetail>(
    () => ({
      ...plan,
      can_edit: false,
      can_delete: false,
      can_file_atc: false,
    }),
    [plan]
  );

  const resolvedCampaign = useMemo<{
    id: number;
    name: string;
    theatre?: string | null;
    isTraining: boolean;
  } | null>(() => {
    const directCampaignId = plan.campaign_id ?? plan.campaign?.id ?? null;
    if (directCampaignId) {
      const c = campaignsList.find((item) => item.id === Number(directCampaignId));
      if (c) {
        return { id: c.id, name: c.name, theatre: c.theatre, isTraining: false };
      }
      const tm = trainingMapsList.find((item) => item.id === Number(directCampaignId));
      if (tm) {
        return { id: tm.id, name: tm.name, theatre: tm.theatre, isTraining: true };
      }
      return {
        id: Number(directCampaignId),
        name: plan.campaign?.name || 'Campaign',
        theatre: plan.campaign?.theatre ?? null,
        isTraining: Boolean(plan.campaign?.is_training),
      };
    }

    const missionId = plan.mission_id ?? plan.mission?.id ?? null;
    if (missionId) {
      const matched = campaignsList.find((c) =>
        c.missions.some((m) => m.id === Number(missionId))
      );
      if (matched) {
        return { id: matched.id, name: matched.name, theatre: matched.theatre, isTraining: false };
      }
    }
    return null;
  }, [campaignsList, plan, trainingMapsList]);

  const [mapData, setMapData] = useState<CampaignMapPayload | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mapWarning, setMapWarning] = useState<string | null>(null);

  const [unit, setUnit] = useState<'nm' | 'km'>(() => settings.mapDistanceUnit);
  const [coordMode, setCoordMode] = useState<'ddm' | 'dms'>('ddm');
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [cursorElevFt, setCursorElevFt] = useState<number | null>(null);
  const [activeBullseyeIndex, setActiveBullseyeIndex] = useState(0);

  const [tileNames, setTileNames] = useState<string[]>([
    'Carto Dark',
    'Carto Voyager',
    'Esri NatGeo World Map',
    'OpenTopoMap',
  ]);
  const [activeTileName, setActiveTileName] = useState<string>('');
  const [layerStates, setLayerStates] = useState<PortalLayerStates>(READ_ONLY_DEFAULT_LAYERS);
  const [polygonGroupStates, setPolygonGroupStates] = useState<Record<string, boolean>>({});
  const [doghouseConfig, setDoghouseConfig] = useState<DoghouseConfig>(
    () => settings.mapDoghouses
  );
  const [tickConfig, setTickConfig] = useState<TickConfig>(() => settings.mapRouteTicks);

  useEffect(() => {
    setDoghouseConfig(settings.mapDoghouses);
  }, [settings.mapDoghouses]);

  useEffect(() => {
    setTickConfig(settings.mapRouteTicks);
  }, [settings.mapRouteTicks]);

  // Limited Pilot Tools
  const [measureOpen, setMeasureOpen] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([]);
  const [measureSpeedInput, setMeasureSpeedInput] = useState<string>(() =>
    settings.mapDistanceUnit === 'km' ? String(Math.round(350 * 1.852)) : '350'
  );
  const [converterOpen, setConverterOpen] = useState(false);
  const [converterPick, setConverterPick] = useState<{ lat: number; lng: number } | null>(null);
  const [converterPin, setConverterPin] = useState<{
    lat: number;
    lng: number;
    seq: number;
  } | null>(null);
  const [isPickingConverter, setIsPickingConverter] = useState(false);
  const [weatherAirbase, setWeatherAirbase] = useState<CampaignMapAirbase | null>(null);
  const [warehouseAirbase, setWarehouseAirbase] = useState<CampaignMapAirbase | null>(null);
  const [chartsAirbase, setChartsAirbase] = useState<CampaignMapAirbase | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [windowOrder, setWindowOrder] = useState<ReadOnlyWindowKey[]>([]);
  const [selectedWpJump, setSelectedWpJump] = useState<string>('fit');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    lat: number;
    lng: number;
    airbase?: CampaignMapAirbase;
    marker?: L.Marker;
    openSubmenuLeft?: boolean;
    openSubmenuUp?: boolean;
  } | null>(null);
  const [activeContextSubmenu, setActiveContextSubmenu] = useState<'map_tools' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    setActiveContextSubmenu(null);
  }, [contextMenu]);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const activePlanControllerRef = useRef<ActiveFlightPlanMapController | null>(null);
  const measureControllerRef = useRef<ActiveMeasureLayerController | null>(null);
  const tacticalMarkingsControllerRef = useRef<TacticalMarkingsMapController | null>(null);
  const lastLayerMeasureEventRef = useRef<Event | null>(null);
  const lastAirbaseContextMenuAtRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const tileMapRef = useRef<Record<string, L.Layer>>({});
  const activeTileLayerRef = useRef<L.Layer | null>(null);
  const activeTileNameRef = useRef<string>('');
  activeTileNameRef.current = activeTileName;
  const tileSignatureRef = useRef<string | null>(null);
  const fittedPlanKeyRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const elevTimerRef = useRef<number | null>(null);
  const elevReqSeqRef = useRef(0);
  const measureOpenRef = useRef(false);
  measureOpenRef.current = measureOpen;
  const isPickingConverterRef = useRef(false);
  isPickingConverterRef.current = isPickingConverter;

  const layerGroupsRef = useRef<{
    theatreBounds: L.LayerGroup;
    contourShading: L.LayerGroup;
    polygonGroups: L.LayerGroup;
    frontline: L.LayerGroup;
    bullseye: L.LayerGroup;
    navaids: L.LayerGroup;
    airbasesBlue: L.LayerGroup;
    airbasesRed: L.LayerGroup;
    airbasesNeutral: L.LayerGroup;
    airbaseProceduresDeparture: L.LayerGroup;
    airbaseProceduresArrival: L.LayerGroup;
    airbaseProceduresApproach: L.LayerGroup;
    airbaseProceduresPattern: L.LayerGroup;
    missions: L.LayerGroup;
    flightPlans: L.LayerGroup;
    threats: L.LayerGroup;
    supportAssets: L.LayerGroup;
    tacticalMarkings: L.LayerGroup;
    tacticalDraft: L.LayerGroup;
    activePlan: L.LayerGroup;
    measure: L.LayerGroup;
    converterPin: L.LayerGroup;
  } | null>(null);

  const bringToFront = useCallback((key: ReadOnlyWindowKey) => {
    setWindowOrder((prev) => [...prev.filter((k) => k !== key), key]);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const copyCoordToClipboard = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Copied ${label}: ${text}`);
      } catch {
        showToast('Clipboard access denied.');
      }
      setContextMenu(null);
    },
    [showToast]
  );

  const openCoordContextMenu = useCallback(
    (clientX: number, clientY: number, lat: number, lng: number) => {
      const container = mapContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const rawX = clientX - rect.left;
      const rawY = clientY - rect.top;
      setContextMenu({
        x: Math.min(Math.max(12, rawX), Math.max(12, rect.width - 236)),
        y: Math.min(Math.max(12, rawY), Math.max(12, rect.height - 260)),
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      });
    },
    []
  );

  const handleAirbaseContextMenu = useCallback(
    (airbase: CampaignMapAirbase, marker: L.Marker, ev: L.LeafletMouseEvent) => {
      lastAirbaseContextMenuAtRef.current = Date.now();
      mapRef.current?.closePopup();
      const container = mapContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const rawX = ev.originalEvent.clientX - rect.left;
      const rawY = ev.originalEvent.clientY - rect.top;
      const x = Math.min(Math.max(12, rawX), Math.max(12, rect.width - 256));
      const y = Math.min(Math.max(12, rawY), Math.max(12, rect.height - 250));
      setContextMenu({
        x,
        y,
        lat: Number(airbase.lat.toFixed(6)),
        lng: Number(airbase.lng.toFixed(6)),
        airbase,
        marker,
        openSubmenuLeft: x + 256 + 250 > rect.width - 12,
        openSubmenuUp: y > rect.height - 260,
      });
    },
    []
  );

  const getZIndex = useCallback(
    (key: ReadOnlyWindowKey, fallback = 1130) => {
      const idx = windowOrder.indexOf(key);
      return idx >= 0 ? 1130 + idx * 10 : fallback;
    },
    [windowOrder]
  );

  const validRoutePoints = useMemo(() => getValidRoutePoints(readOnlyPlan), [readOnlyPlan]);
  const planKey = `${readOnlyPlan.id || readOnlyPlan.identifier}:${readOnlyPlan.updated_at || ''}`;
  const fallbackTheatre = useMemo(() => inferFallbackTheatre(readOnlyPlan), [readOnlyPlan]);
  const isTrainingMap = Boolean(
    mapData?.campaign.isTraining ?? resolvedCampaign?.isTraining ?? readOnlyPlan.campaign?.is_training
  );

  const sequenceColors = useMemo<Record<number, string>>(
    () => ((readOnlyPlan as { sequence_colors?: Record<number, string> }).sequence_colors || {}),
    [readOnlyPlan]
  );

  const availSequences = useMemo(
    () => getAvailableSequences(readOnlyPlan.route_points || [], [1]),
    [readOnlyPlan.route_points]
  );

  const airframeCatalogItem = useMemo(() => {
    if (!mapData?.airframesCatalog) return null;
    return (
      mapData.airframesCatalog.find((a) => Number(a.id) === Number(readOnlyPlan.airframe_id)) ||
      null
    );
  }, [mapData?.airframesCatalog, readOnlyPlan.airframe_id]);

  const isF14 = useMemo(
    () => isF14Airframe(readOnlyPlan, airframeCatalogItem),
    [readOnlyPlan, airframeCatalogItem]
  );
  const isF16 = useMemo(
    () => isF16Airframe(readOnlyPlan, airframeCatalogItem),
    [readOnlyPlan, airframeCatalogItem]
  );
  const isF18 = useMemo(
    () => isF18Airframe(readOnlyPlan, airframeCatalogItem),
    [readOnlyPlan, airframeCatalogItem]
  );
  const isAh64 = useMemo(
    () => isAh64Airframe(readOnlyPlan, airframeCatalogItem),
    [readOnlyPlan, airframeCatalogItem]
  );
  const isJf17 = useMemo(
    () => isJf17Airframe(readOnlyPlan, airframeCatalogItem),
    [readOnlyPlan, airframeCatalogItem]
  );

  const loadMapData = useCallback(
    async (refresh = false) => {
      if (!resolvedCampaign?.id) {
        setMapData(null);
        setMapWarning(null);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      const seq = ++loadSeqRef.current;
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setMapWarning(null);

      try {
        const payload = await fetchCampaignMapPayload(baseUrl, resolvedCampaign.id, {
          discordId,
          token: authToken,
          refresh,
        });
        if (seq !== loadSeqRef.current) return;
        setMapData(payload);
        if (payload.polygonGroups?.length) {
          setPolygonGroupStates((prev) => {
            const next = { ...prev };
            payload.polygonGroups.forEach((pg: CampaignMapPolygonGroup, idx: number) => {
              const id = pg.group_name || pg.name || `ao_${idx}`;
              if (next[id] === undefined) next[id] = true;
            });
            return next;
          });
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setMapWarning(
          err instanceof Error
            ? `Campaign overlay unavailable (${err.message}). Showing waypoint track only.`
            : 'Campaign overlay unavailable. Showing waypoint track only.'
        );
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [authToken, baseUrl, discordId, resolvedCampaign?.id]
  );

  useEffect(() => {
    void loadMapData(false);
  }, [loadMapData]);

  // Fit bounds helper
  const fitRouteBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    if (validRoutePoints.length >= 2) {
      const bounds = L.latLngBounds(
        validRoutePoints.map((p) => [p.lat, p.lng] as [number, number])
      );
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [64, 64], maxZoom: 12 });
        return;
      }
    } else if (validRoutePoints.length === 1) {
      map.setView([validRoutePoints[0].lat, validRoutePoints[0].lng], 10);
      return;
    }

    const header = mapData?.campaign;
    if (Array.isArray(header?.bounds) && header.bounds.length > 0) {
      try {
        const b = L.latLngBounds(header.bounds as L.LatLngExpression[]);
        if (b.isValid()) {
          map.fitBounds(b, { padding: [36, 36] });
          return;
        }
      } catch {
        // fallback below
      }
    }
    if (header?.center && Number.isFinite(header.center.lat) && Number.isFinite(header.center.lng)) {
      map.setView([header.center.lat, header.center.lng], header.center.zoom || 8);
    }
  }, [mapData?.campaign, validRoutePoints]);

  // Initialize Leaflet Map once container mounts
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [36.0, 38.0],
      zoom: 8,
      minZoom: 6,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: false,
    });

    const groups = {
      theatreBounds: L.layerGroup().addTo(map),
      contourShading: L.layerGroup(),
      polygonGroups: L.layerGroup().addTo(map),
      frontline: L.layerGroup(),
      bullseye: L.layerGroup(),
      navaids: L.layerGroup(),
      airbasesBlue: L.layerGroup(),
      airbasesRed: L.layerGroup(),
      airbasesNeutral: L.layerGroup(),
      airbaseProceduresDeparture: L.layerGroup(),
      airbaseProceduresArrival: L.layerGroup(),
      airbaseProceduresApproach: L.layerGroup(),
      airbaseProceduresPattern: L.layerGroup(),
      missions: L.layerGroup(),
      flightPlans: L.layerGroup(),
      threats: L.layerGroup(),
      supportAssets: L.layerGroup(),
      tacticalMarkings: L.layerGroup(),
      tacticalDraft: L.layerGroup().addTo(map),
      activePlan: L.layerGroup().addTo(map),
      measure: L.layerGroup().addTo(map),
      converterPin: L.layerGroup().addTo(map),
    };

    layerGroupsRef.current = groups;
    mapRef.current = map;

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

    // Forward clicks over existing markers/polygons to Measure tool when active
    const handleLayerAdd = (ev: L.LayerEvent) => {
      const layer = ev.layer as L.Layer & {
        _ctrlClickAttached?: boolean;
        _isFlightRouteLine?: boolean;
        _isFlightPlanWaypoint?: boolean;
        _isMeasureLine?: boolean;
        _isMeasurePoint?: boolean;
        _isSpine?: boolean;
        closePopup?: () => void;
        getLatLng?: () => L.LatLng;
      };
      if (!layer || typeof layer.on !== 'function' || layer._ctrlClickAttached) return;
      if (layer instanceof L.TileLayer || layer instanceof L.Popup || layer instanceof L.Tooltip) {
        return;
      }
      if (
        layer._isFlightRouteLine ||
        layer._isFlightPlanWaypoint ||
        layer._isMeasureLine ||
        layer._isMeasurePoint ||
        layer._isSpine
      ) {
        return;
      }

      layer._ctrlClickAttached = true;
      if (layer instanceof L.Marker && !(layer as L.Evented).listens('contextmenu')) {
        layer.on('contextmenu', (ctxEv: L.LeafletMouseEvent) => {
          if (Date.now() - lastAirbaseContextMenuAtRef.current < 50) return;
          if (measureControllerRef.current?.wasInteractedRecently()) return;
          ctxEv.originalEvent.preventDefault();
          L.DomEvent.stopPropagation(ctxEv.originalEvent);
          L.DomEvent.stopPropagation(ctxEv);
          const latlng =
            typeof layer.getLatLng === 'function' ? layer.getLatLng() : ctxEv.latlng;
          if (latlng) {
            openCoordContextMenu(
              ctxEv.originalEvent.clientX,
              ctxEv.originalEvent.clientY,
              latlng.lat,
              latlng.lng
            );
          }
        });
      }
      layer.on('click', (clickEv: L.LeafletMouseEvent) => {
        if (
          measureOpenRef.current &&
          !isPickingConverterRef.current &&
          !measureControllerRef.current?.wasInteractedRecently()
        ) {
          if (clickEv.originalEvent && clickEv.originalEvent === lastLayerMeasureEventRef.current) {
            return;
          }
          lastLayerMeasureEventRef.current = clickEv.originalEvent ?? null;
          L.DomEvent.stopPropagation(clickEv);
          if (clickEv.originalEvent && typeof clickEv.originalEvent.stopPropagation === 'function') {
            clickEv.originalEvent.stopPropagation();
          }
          if (typeof layer.closePopup === 'function') {
            layer.closePopup();
          }
          map.closePopup();
          const clickLatLng =
            layer instanceof L.Marker && typeof layer.getLatLng === 'function'
              ? layer.getLatLng()
              : clickEv.latlng;
          if (clickLatLng) {
            setMeasurePoints((prev) => [
              ...prev,
              {
                lat: Number(clickLatLng.lat.toFixed(6)),
                lng: Number(clickLatLng.lng.toFixed(6)),
              },
            ]);
          }
        }
      });
    };

    map.on('layeradd', handleLayerAdd);

    return () => {
      map.off('layeradd', handleLayerAdd);
      measureControllerRef.current?.clear();
      measureControllerRef.current = null;
      activePlanControllerRef.current?.clear();
      activePlanControllerRef.current = null;
      tacticalMarkingsControllerRef.current?.clear();
      tacticalMarkingsControllerRef.current = null;
      map.remove();
      mapRef.current = null;
      layerGroupsRef.current = null;
      activeTileLayerRef.current = null;
      tileSignatureRef.current = null;
      tileMapRef.current = {};
      fittedPlanKeyRef.current = null;
    };
  }, [openCoordContextMenu]);

  // Toggle cursor inline without overwriting Leaflet's container className
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;
    container.style.cursor = measureOpen || isPickingConverter ? 'crosshair' : '';
  }, [isPickingConverter, measureOpen]);

  // ResizeObserver keeps Leaflet sharp across tab switches, EFB page flips, and window resizes
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        mapRef.current?.invalidateSize({ animate: false });
      });
    });
    observer.observe(container);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => map.invalidateSize(), 120);
    return () => window.clearTimeout(timer);
  }, [isFocusMode]);

  // Build base tile layers (works both with campaign mapData and standalone fallback theatre)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const theatre = mapData?.campaign.theatre ?? resolvedCampaign?.theatre ?? fallbackTheatre;
    const theatreDcs = mapData?.campaign.theatreDcsName ?? null;
    const bounds = mapData?.campaign.bounds ?? null;

    const sig = JSON.stringify([theatre, theatreDcs, bounds]);
    if (tileSignatureRef.current === sig && activeTileLayerRef.current) {
      return;
    }
    tileSignatureRef.current = sig;

    const built = createDcsTileLayers(theatre, theatreDcs, bounds);
    tileMapRef.current = built.layers;
    setTileNames(built.names);

    const chosen = built.layers[activeTileNameRef.current]
      ? activeTileNameRef.current
      : built.defaultName;
    setActiveTileName(chosen);

    if (activeTileLayerRef.current && map.hasLayer(activeTileLayerRef.current)) {
      map.removeLayer(activeTileLayerRef.current);
    }
    const nextLayer = built.layers[chosen];
    if (nextLayer) {
      nextLayer.addTo(map);
      activeTileLayerRef.current = nextLayer;
    }

    const g = layerGroupsRef.current;
    if (g) {
      g.contourShading.clearLayers();
      const hillshade = createGtfoHillshadeLayer(map, theatre, theatreDcs, bounds);
      if (hillshade) {
        hillshade.addTo(g.contourShading);
      }
    }
  }, [fallbackTheatre, mapData?.campaign, resolvedCampaign?.theatre]);

  const handleSelectTile = useCallback((name: string) => {
    const map = mapRef.current;
    const layer = tileMapRef.current[name];
    if (!map || !layer) return;
    if (activeTileLayerRef.current && map.hasLayer(activeTileLayerRef.current)) {
      map.removeLayer(activeTileLayerRef.current);
    }
    layer.addTo(map);
    activeTileLayerRef.current = layer;
    setActiveTileName(name);
  }, []);

  // Auto-fit once per flight plan (and again once mapData arrives if route had no waypoints)
  useEffect(() => {
    if (!mapRef.current) return;
    if (fittedPlanKeyRef.current === planKey) return;
    if (validRoutePoints.length > 0 || mapData) {
      fittedPlanKeyRef.current = planKey;
      setSelectedWpJump('fit');
      fitRouteBounds();
    }
  }, [fitRouteBounds, mapData, planKey, validRoutePoints.length]);

  // Sync Leaflet LayerGroup mount state to layerStates
  useEffect(() => {
    const map = mapRef.current;
    const g = layerGroupsRef.current;
    if (!map || !g) return;

    const pairs: Array<[keyof PortalLayerStates, L.LayerGroup]> = [
      ['airbasesBlue', g.airbasesBlue],
      ['airbasesRed', g.airbasesRed],
      ['airbasesNeutral', g.airbasesNeutral],
      ['airbaseProceduresDeparture', g.airbaseProceduresDeparture],
      ['airbaseProceduresArrival', g.airbaseProceduresArrival],
      ['airbaseProceduresApproach', g.airbaseProceduresApproach],
      ['airbaseProceduresPattern', g.airbaseProceduresPattern],
      ['tacticalMarkings', g.tacticalMarkings],
      ['contourShading', g.contourShading],
      ['navaids', g.navaids],
      ['bullseye', g.bullseye],
      ['frontline', g.frontline],
      ['supportAssets', g.supportAssets],
      ['threats', g.threats],
      ['missions', g.missions],
      ['flightPlans', g.flightPlans],
    ];

    pairs.forEach(([key, grp]) => {
      const enabled = layerStates[key];
      if (enabled && !map.hasLayer(grp)) grp.addTo(map);
      if (!enabled && map.hasLayer(grp)) map.removeLayer(grp);
    });
  }, [layerStates]);

  // Render read-only campaign overlay layers
  useEffect(() => {
    const map = mapRef.current;
    const g = layerGroupsRef.current;
    if (!map || !g) return;

    if (!mapData) {
      g.theatreBounds.clearLayers();
      g.polygonGroups.clearLayers();
      g.frontline.clearLayers();
      g.bullseye.clearLayers();
      g.navaids.clearLayers();
      g.airbasesBlue.clearLayers();
      g.airbasesRed.clearLayers();
      g.airbasesNeutral.clearLayers();
      g.airbaseProceduresDeparture.clearLayers();
      g.airbaseProceduresArrival.clearLayers();
      g.airbaseProceduresApproach.clearLayers();
      g.airbaseProceduresPattern.clearLayers();
      g.missions.clearLayers();
      g.flightPlans.clearLayers();
      g.threats.clearLayers();
      g.supportAssets.clearLayers();
      return;
    }

    renderTheatreBounds(g.theatreBounds, mapData.campaign.bounds, mapData.campaign.theatre);
    renderPolygonGroupsLayer(g.polygonGroups, mapData.polygonGroups || [], polygonGroupStates);
    renderFrontLineLayer(g.frontline, mapData.frontLine || []);
    renderBullseyesLayer(g.bullseye, mapData.bullseyes || []);
    renderNavaidsLayer(map, g.navaids, mapData.navaids || [], layerStates.navaids);

    renderAirbasesLayer(
      { blue: g.airbasesBlue, red: g.airbasesRed, neutral: g.airbasesNeutral },
      mapData.airbases || [],
      readOnlyPlan,
      {
        onAirbaseContextMenu: handleAirbaseContextMenu,
        onOpenWeather: (ab) => {
          setWeatherAirbase(ab);
          bringToFront('weather');
        },
        onOpenWarehouse: (ab) => {
          setWarehouseAirbase(ab);
          bringToFront('warehouse');
        },
        onOpenCharts: (ab) => {
          setChartsAirbase(ab);
          bringToFront('charts');
        },
      }
    );

    renderAirbaseProceduresLayer(
      {
        departure: g.airbaseProceduresDeparture,
        arrival: g.airbaseProceduresArrival,
        approach: g.airbaseProceduresApproach,
        overhead_pattern: g.airbaseProceduresPattern,
      },
      mapData.airbases || [],
      () => {},
      {
        canManageProcedures: false,
        showApplyButtons: false,
      }
    );

    renderMissionsLayer(map, g.missions, mapData.missions || [], unit, () => {});

    renderClusteredFlightPlansLayer(
      map,
      g.flightPlans,
      mapData.flightPlans?.allPlans || [],
      readOnlyPlan.id,
      readOnlyPlan.mission_id ?? readOnlyPlan.mission?.id ?? null,
      readOnlyPlan.sortie_id ?? readOnlyPlan.sortie?.id ?? null,
      unit,
      () => {}
    );

    renderThreatsLayer(
      g.threats,
      mapData.threats || [],
      mapData.threatTypes || [],
      mapData.samSystems || [],
      false
    );

    renderSupportAssetsLayer(
      g.supportAssets,
      mapData.supportAssets || [],
      mapData.supportAssetTypes || [],
      mapData.samSystems || [],
      unit,
      false
    );
  }, [
    bringToFront,
    handleAirbaseContextMenu,
    layerStates.navaids,
    mapData,
    polygonGroupStates,
    readOnlyPlan,
    unit,
  ]);

  // Zoom-dependent layer updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapData) return;

    const handleZoom = () => {
      const g = layerGroupsRef.current;
      if (!g) return;
      renderNavaidsLayer(map, g.navaids, mapData.navaids || [], layerStates.navaids);
      renderClusteredFlightPlansLayer(
        map,
        g.flightPlans,
        mapData.flightPlans?.allPlans || [],
        readOnlyPlan.id,
        readOnlyPlan.mission_id ?? readOnlyPlan.mission?.id ?? null,
        readOnlyPlan.sortie_id ?? readOnlyPlan.sortie?.id ?? null,
        unit,
        () => {}
      );
    };

    map.on('zoomend', handleZoom);
    return () => {
      map.off('zoomend', handleZoom);
    };
  }, [layerStates.navaids, mapData, readOnlyPlan, unit]);

  // Sync ActiveFlightPlanMapController strictly read-only
  useEffect(() => {
    const map = mapRef.current;
    const g = layerGroupsRef.current;
    if (!map || !g) return;

    const noop = () => {};
    const callbacks = {
      onInsertOrAppendWaypoint: noop,
      onCommitPoints: noop,
      onUpdatePoint: noop,
      onDeletePoint: noop,
      onAutoFetchPointElevation: noop,
      onMutatePlan: noop,
    };

    if (!activePlanControllerRef.current) {
      activePlanControllerRef.current = new ActiveFlightPlanMapController(
        map,
        g.activePlan,
        callbacks
      );
    } else {
      activePlanControllerRef.current.setCallbacks(callbacks);
    }

    activePlanControllerRef.current.sync({
      plan: readOnlyPlan,
      airframe: airframeCatalogItem,
      mapData,
      editable: false,
      isOpen: false,
      unit,
      activeSequence: 1,
      userCreatedSequences: availSequences,
      sequenceColors,
      tickConfig,
      doghouseConfig,
      activeDrawTarget: null,
      isF14,
      isF16,
      isF18,
      isJf17,
      isAh64,
    });
  }, [
    airframeCatalogItem,
    availSequences,
    doghouseConfig,
    isF14,
    isF16,
    isF18,
    isJf17,
    isAh64,
    mapData,
    readOnlyPlan,
    sequenceColors,
    tickConfig,
    unit,
  ]);

  // Sync TacticalMarkingsMapController strictly read-only
  useEffect(() => {
    const map = mapRef.current;
    const g = layerGroupsRef.current;
    if (!map || !g) return;

    const noop = () => {};
    if (!tacticalMarkingsControllerRef.current) {
      tacticalMarkingsControllerRef.current = new TacticalMarkingsMapController(
        map,
        g.tacticalMarkings,
        g.tacticalDraft,
        {
          onSelectMarking: noop,
          onDeselectMarking: noop,
          onCompleteDraw: noop,
          onCommitGeometry: noop,
          onDrawStateChange: noop,
        }
      );
    }

    tacticalMarkingsControllerRef.current.sync({
      markings: mapData?.tacticalMarkings || [],
      icons: mapData?.tacticalIcons || {},
      selectedMissionId: readOnlyPlan.mission_id ?? readOnlyPlan.mission?.id ?? null,
      selectedSortieId: readOnlyPlan.sortie_id ?? readOnlyPlan.sortie?.id ?? null,
      editingMarkingId: null,
      isModeActive: false,
    });
  }, [mapData?.tacticalIcons, mapData?.tacticalMarkings, readOnlyPlan.mission?.id, readOnlyPlan.mission_id, readOnlyPlan.sortie?.id, readOnlyPlan.sortie_id]);

  // Sync Measure polyline, badges & draggable pins
  useEffect(() => {
    measureControllerRef.current?.sync({
      points: measurePoints,
      isOpen: measureOpen,
      unit,
      speedInput: measureSpeedInput,
      campaignDate: mapData?.campaign.campaignDate,
      theatreDeclination: mapData?.campaign.magneticDeclination,
    });
  }, [
    mapData?.campaign.campaignDate,
    mapData?.campaign.magneticDeclination,
    measureOpen,
    measurePoints,
    measureSpeedInput,
    unit,
  ]);

  // Render Coordinate Converter Ping / Pin marker
  useEffect(() => {
    const g = layerGroupsRef.current;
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
      `${formatCoordinateDdm(converterPin.lat, converterPin.lng)} • ${toMgrs(converterPin.lat, converterPin.lng, 5)}`,
      { direction: 'top', offset: [0, -14], className: 'gtfo-map-tooltip' }
    );
    marker.addTo(g.converterPin);
  }, [converterPin]);

  // Pointer & Measure / Converter map click listeners
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleMouseMove = (e: L.LeafletMouseEvent) => {
      const lat = e.latlng.lat;
      const lng = e.latlng.lng;
      setCursorCoords({ lat, lng });

      const seq = ++elevReqSeqRef.current;
      if (elevTimerRef.current) window.clearTimeout(elevTimerRef.current);

      lookupTerrariumElevationFt(lat, lng, (elevFt, failed) => {
        if (elevReqSeqRef.current !== seq) return;
        if (!failed) {
          setCursorElevFt(elevFt);
          return;
        }
        elevTimerRef.current = window.setTimeout(async () => {
          if (elevReqSeqRef.current !== seq) return;
          try {
            const fallbackElev = await fetchTerrainElevation(baseUrl, lat, lng, authToken);
            if (elevReqSeqRef.current === seq) {
              setCursorElevFt(fallbackElev);
            }
          } catch {
            if (elevReqSeqRef.current === seq) {
              setCursorElevFt(null);
            }
          }
        }, 280);
      });
    };

    const handleClick = (e: L.LeafletMouseEvent) => {
      const origTarget = e.originalEvent?.target as HTMLElement | null;
      if (origTarget?.closest('.leaflet-popup')) return;
      setContextMenu(null);
      if (measureControllerRef.current?.wasInteractedRecently()) return;
      if (e.originalEvent && e.originalEvent === lastLayerMeasureEventRef.current) return;

      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));

      if (isPickingConverter) {
        setConverterPick({ lat, lng });
        setConverterPin({ lat, lng, seq: Date.now() });
        setIsPickingConverter(false);
        return;
      }

      if (measureOpen) {
        setMeasurePoints((prev) => [...prev, { lat, lng }]);
      }
    };

    const handleContextMenu = (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault();
      if (Date.now() - lastAirbaseContextMenuAtRef.current < 50) return;
      if (measureControllerRef.current?.wasInteractedRecently()) return;
      openCoordContextMenu(
        e.originalEvent.clientX,
        e.originalEvent.clientY,
        e.latlng.lat,
        e.latlng.lng
      );
    };

    const handleDismissMenu = () => setContextMenu(null);

    map.on('mousemove', handleMouseMove);
    map.on('click', handleClick);
    map.on('contextmenu', handleContextMenu);
    map.on('movestart', handleDismissMenu);
    map.on('zoomstart', handleDismissMenu);

    return () => {
      map.off('mousemove', handleMouseMove);
      map.off('click', handleClick);
      map.off('contextmenu', handleContextMenu);
      map.off('movestart', handleDismissMenu);
      map.off('zoomstart', handleDismissMenu);
      if (elevTimerRef.current) window.clearTimeout(elevTimerRef.current);
    };
  }, [authToken, baseUrl, isPickingConverter, measureOpen, openCoordContextMenu]);

  const handleToggleUnit = useCallback(() => {
    setUnit((prev) => {
      const next = prev === 'nm' ? 'km' : 'nm';
      setMeasureSpeedInput((s) => {
        const n = Number(s);
        if (!Number.isFinite(n) || n <= 0) return s;
        return next === 'km' ? String(Math.round(n * 1.852)) : String(Math.round(n / 1.852));
      });
      return next;
    });
  }, []);

  const handleSelectUnit = useCallback((nextUnit: 'nm' | 'km') => {
    setUnit((prev) => {
      if (prev === nextUnit) return prev;
      setMeasureSpeedInput((s) => {
        const n = Number(s);
        if (!Number.isFinite(n) || n <= 0) return s;
        return nextUnit === 'km' ? String(Math.round(n * 1.852)) : String(Math.round(n / 1.852));
      });
      return nextUnit;
    });
  }, []);

  const handleToggleMeasure = useCallback(() => {
    setContextMenu(null);
    setMeasureOpen((open) => {
      const next = !open;
      if (next) {
        setIsPickingConverter(false);
        bringToFront('measure');
      } else {
        setMeasurePoints([]);
      }
      return next;
    });
  }, [bringToFront]);

  const handleToggleConverter = useCallback(() => {
    setConverterOpen((open) => {
      const next = !open;
      if (next) {
        bringToFront('converter');
      } else {
        setIsPickingConverter(false);
        setConverterPin(null);
      }
      return next;
    });
  }, [bringToFront]);

  const handleJumpToWaypoint = useCallback(
    (value: string) => {
      setSelectedWpJump(value);
      if (value === 'fit') {
        fitRouteBounds();
        return;
      }
      const idx = Number(value);
      if (Number.isInteger(idx) && idx >= 0) {
        activePlanControllerRef.current?.panAndOpenPopup(idx);
      }
    },
    [fitRouteBounds]
  );

  const handleCenterMap = useCallback((lat: number, lng: number, zoom?: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo([lat, lng], zoom ?? Math.max(map.getZoom(), 11), { duration: 0.6 });
  }, []);

  const handlePingConverterLocation = useCallback(
    (lat: number, lng: number) => {
      setConverterPin({ lat, lng, seq: Date.now() });
      handleCenterMap(lat, lng);
    },
    [handleCenterMap]
  );

  const handleToggleLayer = useCallback((key: keyof PortalLayerStates) => {
    setLayerStates((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleToggleAllProcedures = useCallback((enabled: boolean) => {
    setLayerStates((prev) => ({
      ...prev,
      airbaseProceduresDeparture: enabled,
      airbaseProceduresArrival: enabled,
      airbaseProceduresApproach: enabled,
      airbaseProceduresPattern: enabled,
    }));
  }, []);

  const handleToggleSinglePolygonGroup = useCallback((id: string) => {
    setPolygonGroupStates((prev) => ({
      ...prev,
      [id]: prev[id] === false ? true : false,
    }));
  }, []);

  const handleToggleAllPolygonGroups = useCallback(
    (enabled: boolean) => {
      const next: Record<string, boolean> = {};
      (mapData?.polygonGroups || []).forEach((pg, idx) => {
        const id = pg.group_name || pg.name || `ao_${idx}`;
        next[id] = enabled;
      });
      setPolygonGroupStates(next);
    },
    [mapData?.polygonGroups]
  );

  // Escape closes context menu or exits pick modes / measure / focus mode cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (contextMenu) {
        setContextMenu(null);
      } else if (isPickingConverter) {
        setIsPickingConverter(false);
      } else if (measureOpen) {
        setMeasureOpen(false);
        setMeasurePoints([]);
      } else if (isFocusMode) {
        setIsFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu, isFocusMode, isPickingConverter, measureOpen]);

  const braaFormatted = useMemo(() => {
    const bullseyes = mapData?.bullseyes || [];
    if (!cursorCoords || bullseyes.length === 0) return null;
    const be = bullseyes[activeBullseyeIndex] || bullseyes[0];
    if (!be) return null;
    const brg = Math.round(
      calculateBearingDegrees(be.lat, be.lng, cursorCoords.lat, cursorCoords.lng)
    );
    const nm = calculateDistanceNm(be.lat, be.lng, cursorCoords.lat, cursorCoords.lng);
    const brgStr = String(brg === 0 ? 360 : brg).padStart(3, '0');
    const distStr = unit === 'km' ? `${(nm * 1.852).toFixed(1)} km` : `${Math.round(nm)} nm`;
    return `${brgStr}° / ${distStr}`;
  }, [activeBullseyeIndex, cursorCoords, mapData?.bullseyes, unit]);

  const activeBullseye = useMemo(() => {
    const bullseyes = mapData?.bullseyes || [];
    if (bullseyes.length === 0) return null;
    return bullseyes[activeBullseyeIndex] || bullseyes[0];
  }, [activeBullseyeIndex, mapData?.bullseyes]);

  const hasContour = hasGtfoHillshade(
    mapData?.campaign.theatre ?? resolvedCampaign?.theatre ?? fallbackTheatre,
    mapData?.campaign.theatreDcsName
  );

  return (
    <div
      className={`flex flex-col min-h-0 overflow-hidden bg-stone-950 border border-stone-800 rounded-2xl shadow-2xl ${
        isFocusMode ? 'fixed inset-2 z-[90] h-auto' : `relative w-full ${heightClass}`
      } ${className}`}
    >
      {/* Map Viewport */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <div
          ref={mapContainerRef}
          className="w-full h-full bg-[#09090b]"
        />

        {/* Top-Left Read-Only Controls & Limited Tools */}
        <div className="absolute top-3 left-3 z-[1050] flex flex-wrap items-center gap-2 max-w-[calc(100%-260px)]">
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-stone-900/90 border border-emerald-500/45 text-emerald-300 text-xs font-mono font-bold uppercase tracking-wider shadow-xl backdrop-blur-md select-none"
            title="Read-only waypoint track viewer — editing is disabled"
          >
            <LockSimple className="w-3.5 h-3.5 text-emerald-400" weight="bold" />
            <span>Read-Only</span>
          </div>

          <button
            type="button"
            onClick={() => handleJumpToWaypoint('fit')}
            disabled={validRoutePoints.length === 0}
            className="px-2.5 py-1.5 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700/80 text-stone-200 hover:text-amber-300 text-xs font-semibold flex items-center gap-1.5 shadow-xl backdrop-blur-md disabled:opacity-40 cursor-pointer"
            title="Fit entire flight plan route in view"
          >
            <Path className="w-3.5 h-3.5 text-amber-400" weight="bold" />
            <span>Fit Route</span>
          </button>

          {validRoutePoints.length > 0 && (
            <div className="flex items-center bg-stone-900/90 border border-stone-700/80 rounded-lg shadow-xl backdrop-blur-md overflow-hidden">
              <span className="pl-2 pr-1 text-stone-400">
                <MapPin className="w-3.5 h-3.5 text-amber-400" weight="duotone" />
              </span>
              <select
                value={selectedWpJump}
                onChange={(e) => handleJumpToWaypoint(e.target.value)}
                aria-label="Jump to waypoint"
                className="bg-transparent pr-2.5 py-1.5 text-xs font-semibold text-stone-200 focus:outline-none cursor-pointer max-w-[190px]"
              >
                <option value="fit" className="bg-stone-900 text-stone-200">
                  Full Track ({validRoutePoints.length} pts)
                </option>
                {validRoutePoints.map(({ pt, globalIdx }) => {
                  const tag = isTargetPoint(pt)
                    ? 'TGT'
                    : isAdditionalPoint(pt)
                      ? 'ADD'
                      : isDivertPoint(pt)
                        ? 'DIV'
                        : `WP${globalIdx + 1}`;
                  const name = (pt.name || '').trim();
                  return (
                    <option
                      key={`${globalIdx}-${name}`}
                      value={String(globalIdx)}
                      className="bg-stone-900 text-stone-200"
                    >
                      {tag}
                      {name ? ` · ${name}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleToggleMeasure}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 shadow-xl backdrop-blur-md transition cursor-pointer ${
              measureOpen
                ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                : 'bg-stone-900/90 hover:bg-stone-800 border-stone-700/80 text-stone-200 hover:text-amber-300'
            }`}
            title="Measure distance, magnetic/true bearing & ETE"
          >
            <Ruler className="w-3.5 h-3.5" weight={measureOpen ? 'bold' : 'duotone'} />
            <span>Measure</span>
          </button>

          <button
            type="button"
            onClick={handleToggleConverter}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 shadow-xl backdrop-blur-md transition cursor-pointer ${
              converterOpen
                ? 'bg-sky-500 text-stone-950 border-sky-400 font-bold'
                : 'bg-stone-900/90 hover:bg-stone-800 border-stone-700/80 text-stone-200 hover:text-sky-300'
            }`}
            title="Convert coordinates between DDM, DMS, MGRS & Decimal"
          >
            <Crosshair className="w-3.5 h-3.5" weight={converterOpen ? 'bold' : 'duotone'} />
            <span>Coords</span>
          </button>

          <button
            type="button"
            onClick={() => setDoghouseConfig((prev) => (prev === 'off' ? 'on' : 'off'))}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 shadow-xl backdrop-blur-md transition cursor-pointer ${
              doghouseConfig === 'on'
                ? 'bg-stone-800/95 border-amber-500/45 text-amber-200'
                : 'bg-stone-900/90 hover:bg-stone-800 border-stone-700/80 text-stone-400'
            }`}
            title="Toggle leg heading / distance doghouse callouts"
          >
            {doghouseConfig === 'on' ? (
              <Eye className="w-3.5 h-3.5 text-amber-400" weight="duotone" />
            ) : (
              <EyeSlash className="w-3.5 h-3.5" weight="duotone" />
            )}
            <span>Doghouses</span>
          </button>
        </div>

        {/* Top-Right Tiles, Layers & Refresh */}
        <div className="absolute top-3 right-3 z-[1050] flex items-center gap-2">
          <CampaignMapLayerControls
            missions={mapData?.missions || []}
            polygonGroups={mapData?.polygonGroups || []}
            polygonGroupStates={polygonGroupStates}
            onToggleSinglePolygonGroup={handleToggleSinglePolygonGroup}
            onToggleAllPolygonGroups={handleToggleAllPolygonGroups}
            selectedMissionId={readOnlyPlan.mission_id ?? readOnlyPlan.mission?.id ?? null}
            selectedSortieId={readOnlyPlan.sortie_id ?? readOnlyPlan.sortie?.id ?? null}
            onSelectSortie={() => {}}
            tileNames={tileNames}
            activeTileName={activeTileName}
            onSelectTile={handleSelectTile}
            layerStates={layerStates}
            hasContourShading={hasContour}
            onToggleLayer={handleToggleLayer}
            onToggleAllProcedures={handleToggleAllProcedures}
            isTraining={isTrainingMap}
            hideSortieSelector={true}
            onManualRefresh={() => void loadMapData(true)}
            isLoading={isLoading || isRefreshing}
          />
          {resolvedCampaign?.id && (
            <button
              type="button"
              onClick={() => void loadMapData(true)}
              disabled={isLoading || isRefreshing}
              title="Refresh tactical overlay data"
              className="p-2 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700/80 text-stone-300 hover:text-amber-300 shadow-xl backdrop-blur-md disabled:opacity-50 cursor-pointer"
            >
              <ArrowsClockwise
                className={`w-4 h-4 ${isLoading || isRefreshing ? 'animate-spin text-amber-400' : ''}`}
              />
            </button>
          )}
        </div>

        {/* Status / Warning Banners */}
        {(isLoading || mapWarning || validRoutePoints.length === 0) && (
          <div className="absolute bottom-3 left-3 z-[1040] flex flex-col gap-1.5 pointer-events-none max-w-md">
            {isLoading && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-stone-950/90 border border-stone-700 text-xs text-stone-200 backdrop-blur-md shadow-lg">
                <CircleNotch className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                <span>Loading campaign tactical overlays...</span>
              </div>
            )}
            {mapWarning && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-950/90 border border-amber-500/40 text-xs text-amber-200 backdrop-blur-md shadow-lg">
                <WarningCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{mapWarning}</span>
              </div>
            )}
            {validRoutePoints.length === 0 && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-stone-950/90 border border-stone-700 text-xs text-stone-300 backdrop-blur-md shadow-lg">
                <Path className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                <span>This flight plan has no valid route waypoints plotted yet.</span>
              </div>
            )}
          </div>
        )}

        {/* Active Mode Hint */}
        {(measureOpen || isPickingConverter) && (
          <div className="absolute bottom-3 right-3 z-[1040] pointer-events-none">
            <div className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/50 text-amber-200 text-xs font-semibold backdrop-blur-md shadow-lg">
              {isPickingConverter
                ? 'Click the map to pick coordinates for conversion'
                : 'Measure Active: Click map to drop points • Drag pins • Alt/Right-click to remove'}
            </div>
          </div>
        )}

        {/* Copy / Action Toast */}
        {toastMessage && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[1350] flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-950/95 border border-emerald-500/45 text-emerald-200 text-xs font-semibold shadow-2xl backdrop-blur-md">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="ml-1 text-stone-400 hover:text-stone-200 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Right-Click Tactical Context Menu (Read-Only) */}
        {contextMenu &&
          (() => {
            const renderMapToolsItems = () => (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void copyCoordToClipboard(
                      formatCoordinateDdm(contextMenu.lat, contextMenu.lng),
                      'LLDM'
                    )
                  }
                  className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-stone-400" />
                  <span>Copy LLDM Coordinates</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void copyCoordToClipboard(toMgrs(contextMenu.lat, contextMenu.lng), 'MGRS')
                  }
                  className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-sky-400" />
                  <span>Copy MGRS Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConverterPick({ lat: contextMenu.lat, lng: contextMenu.lng });
                    setConverterPin({
                      lat: contextMenu.lat,
                      lng: contextMenu.lng,
                      seq: Date.now(),
                    });
                    setConverterOpen(true);
                    bringToFront('converter');
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  <span>Open in Converter</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const shareTarget = resolvedCampaign?.id
                      ? isTrainingMap
                        ? {
                            type: 'training_maps' as const,
                            trainingMapId: resolvedCampaign.id,
                            lat: Number(contextMenu.lat.toFixed(5)),
                            lng: Number(contextMenu.lng.toFixed(5)),
                          }
                        : {
                            type: 'campaigns' as const,
                            campaignId: resolvedCampaign.id,
                            subTab: 'map' as const,
                            lat: Number(contextMenu.lat.toFixed(5)),
                            lng: Number(contextMenu.lng.toFixed(5)),
                          }
                      : {
                          type: 'efb' as const,
                          flightPlanId: readOnlyPlan.id || readOnlyPlan.identifier,
                        };
                    void copyShareLinkToClipboard(shareTarget, baseUrl)
                      .then(() => showToast('Map share link copied.'))
                      .catch(() => showToast('Unable to copy share link.'));
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
                >
                  <ShareNetwork className="w-3.5 h-3.5 text-amber-300" />
                  <span>Copy Map Share Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMeasurePoints((prev) => [
                      ...prev,
                      { lat: contextMenu.lat, lng: contextMenu.lng },
                    ]);
                    setIsPickingConverter(false);
                    setMeasureOpen(true);
                    bringToFront('measure');
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5 text-amber-400" />
                  <span>Add Measure Point Here</span>
                </button>
                <div className="border-t border-stone-800 mt-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      openSettingsSubTab('map');
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center justify-between text-stone-200 cursor-pointer"
                    title="Route ticks, doghouses and units are configured in Settings → Map"
                  >
                    <span className="flex items-center gap-2">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                      <span>Map Settings…</span>
                    </span>
                    <span className="text-[11px] text-stone-500">
                      {tickConfig.type === 'off'
                        ? 'Ticks off'
                        : tickConfig.type === 'time'
                          ? `${tickConfig.interval}m ticks`
                          : `${tickConfig.interval}${unit} ticks`}
                    </span>
                  </button>
                </div>
              </>
            );

            const flyoutHorizontalClass = contextMenu.openSubmenuLeft
              ? 'right-full pr-1.5'
              : 'left-full pl-1.5';
            const flyoutVerticalClass = contextMenu.openSubmenuUp ? 'bottom-0' : 'top-0';

            if (!contextMenu.airbase) {
              return (
                <div
                  style={{ left: contextMenu.x, top: contextMenu.y }}
                  onContextMenu={(e) => e.preventDefault()}
                  className="absolute z-[1300] w-56 rounded-xl bg-stone-950/95 border border-stone-700/90 shadow-2xl backdrop-blur-md py-1.5 text-xs text-stone-200"
                >
                  <div className="px-3 py-1 border-b border-stone-800 text-[11px] font-mono text-amber-400/90">
                    {formatCoordinateDdm(contextMenu.lat, contextMenu.lng)}
                  </div>
                  {renderMapToolsItems()}
                </div>
              );
            }

            const ab = contextMenu.airbase;
            const coalitionStr = String(ab.coalition ?? '').toLowerCase();
            const coalitionDotClass =
              coalitionStr === '2' || coalitionStr === 'blue'
                ? 'bg-sky-400'
                : coalitionStr === '1' || coalitionStr === 'red'
                  ? 'bg-red-500'
                  : 'bg-stone-300';
            const { isDeparture, isDestination, isDivert } = matchAirbaseRole(ab, readOnlyPlan);

            return (
              <div
                style={{ left: contextMenu.x, top: contextMenu.y }}
                onContextMenu={(e) => e.preventDefault()}
                onMouseLeave={() => setActiveContextSubmenu(null)}
                className="absolute z-[1300] w-60 overflow-visible rounded-xl bg-stone-950/95 border border-stone-700/90 shadow-2xl backdrop-blur-md py-1.5 text-xs text-stone-200"
              >
                {/* Airbase Header */}
                <div
                  onMouseEnter={() => setActiveContextSubmenu(null)}
                  className="px-3 py-1.5 border-b border-stone-800 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${coalitionDotClass}`} />
                      <span className="font-display font-bold text-xs text-stone-100 truncate">
                        {ab.name}
                      </span>
                    </div>
                    {ab.icao && (
                      <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-700 text-[10px] font-mono font-bold text-stone-300 shrink-0">
                        {ab.icao}
                      </span>
                    )}
                  </div>
                  {(isDeparture || isDestination || isDivert) && (
                    <div className="flex flex-wrap items-center gap-1">
                      {isDeparture && (
                        <span className="px-1.5 py-0.2 rounded bg-sky-500/20 border border-sky-500/40 text-[10px] font-bold uppercase text-sky-300">
                          DEP
                        </span>
                      )}
                      {isDestination && (
                        <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 border border-indigo-500/40 text-[10px] font-bold uppercase text-indigo-300">
                          DEST
                        </span>
                      )}
                      {isDivert && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-500/40 text-[10px] font-bold uppercase text-amber-300">
                          DIVERT
                        </span>
                      )}
                    </div>
                  )}
                  <div className="text-[11px] font-mono text-amber-400/90">
                    {formatCoordinateDdm(contextMenu.lat, contextMenu.lng)}
                  </div>
                </div>

                {/* Read-Only Airbase Quick Actions */}
                {mapData && (
                  <>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveContextSubmenu(null)}
                      onClick={() => {
                        setContextMenu(null);
                        setWeatherAirbase(ab);
                        bringToFront('weather');
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 text-cyan-300 cursor-pointer"
                    >
                      <Wind className="w-3.5 h-3.5 shrink-0" />
                      <span>Weather Report (ATIS)</span>
                    </button>

                    <button
                      type="button"
                      onMouseEnter={() => setActiveContextSubmenu(null)}
                      onClick={() => {
                        setContextMenu(null);
                        setWarehouseAirbase(ab);
                        bringToFront('warehouse');
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 text-amber-300 cursor-pointer"
                    >
                      <Warehouse className="w-3.5 h-3.5 shrink-0" />
                      <span>Warehouse (Munitions)</span>
                    </button>

                    <button
                      type="button"
                      onMouseEnter={() => setActiveContextSubmenu(null)}
                      onClick={() => {
                        setContextMenu(null);
                        setChartsAirbase(ab);
                        bringToFront('charts');
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center justify-between gap-2 text-emerald-300 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Images className="w-3.5 h-3.5 shrink-0" />
                        <span>Airfield Charts</span>
                      </span>
                      {(ab.charts || []).length > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-500/35 text-[10px] font-mono text-emerald-300">
                          {(ab.charts || []).length}
                        </span>
                      )}
                    </button>
                  </>
                )}

                {contextMenu.marker && (
                  <button
                    type="button"
                    onMouseEnter={() => setActiveContextSubmenu(null)}
                    onClick={() => {
                      const targetMarker = contextMenu.marker;
                      setContextMenu(null);
                      targetMarker?.openPopup();
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-stone-800/80 flex items-center gap-2 text-stone-200 cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span>Airbase Info &amp; Frequencies</span>
                  </button>
                )}

                {/* Map & Coordinates Cascading Flyout Submenu */}
                <div
                  className="relative border-t border-stone-800 mt-0.5 pt-0.5"
                  onMouseEnter={() => setActiveContextSubmenu('map_tools')}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setActiveContextSubmenu((prev) =>
                        prev === 'map_tools' ? null : 'map_tools'
                      )
                    }
                    className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                      activeContextSubmenu === 'map_tools'
                        ? 'bg-stone-800/90 text-stone-100'
                        : 'hover:bg-stone-800/80 text-stone-300'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Map &amp; Coordinates</span>
                    </span>
                    <CaretRight className="w-3 h-3 text-stone-400" />
                  </button>

                  {activeContextSubmenu === 'map_tools' && (
                    <div
                      className={`absolute z-[1310] ${flyoutHorizontalClass} ${flyoutVerticalClass}`}
                    >
                      <div className="w-60 max-h-80 overflow-y-auto rounded-xl bg-stone-950/95 border border-stone-700/90 shadow-2xl backdrop-blur-md py-1.5 text-xs text-stone-200">
                        {renderMapToolsItems()}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        {/* Limited Read-Only Floating Tool Windows */}
        <MeasureToolDrawer
          isOpen={measureOpen}
          onClose={() => {
            setMeasureOpen(false);
            setMeasurePoints([]);
          }}
          zIndex={getZIndex('measure', 1140)}
          onFocus={() => bringToFront('measure')}
          points={measurePoints}
          unit={unit}
          onToggleUnit={handleSelectUnit}
          speedInput={measureSpeedInput}
          onSpeedChange={setMeasureSpeedInput}
          onUndoLast={() => setMeasurePoints((prev) => prev.slice(0, -1))}
          onRemovePoint={(idx) => setMeasurePoints((prev) => prev.filter((_, i) => i !== idx))}
          onClear={() => setMeasurePoints([])}
          onCenterPoint={(lat, lng) => handleCenterMap(lat, lng)}
          campaignDate={mapData?.campaign.campaignDate}
          theatreDeclination={mapData?.campaign.magneticDeclination}
        />

        <CoordinateConverterDrawer
          isOpen={converterOpen}
          onClose={() => {
            setConverterOpen(false);
            setIsPickingConverter(false);
            setConverterPin(null);
          }}
          zIndex={getZIndex('converter', 1130)}
          onFocus={() => bringToFront('converter')}
          apiBaseUrl={baseUrl}
          token={authToken}
          pickedCoords={converterPick}
          activeBullseye={activeBullseye}
          campaignDate={mapData?.campaign.campaignDate}
          theatreDeclination={mapData?.campaign.magneticDeclination}
          unit={unit}
          onCenterMap={handlePingConverterLocation}
          hasActivePin={Boolean(converterPin)}
          onClearPin={() => setConverterPin(null)}
          isPicking={isPickingConverter}
          onTogglePicking={() => setIsPickingConverter((p) => !p)}
        />

        {mapData && weatherAirbase && (
          <AirbaseWeatherDrawer
            isOpen={Boolean(weatherAirbase)}
            onClose={() => setWeatherAirbase(null)}
            zIndex={getZIndex('weather', 1150)}
            onFocus={() => bringToFront('weather')}
            apiBaseUrl={baseUrl}
            campaignIdOrSlug={mapData.campaign.id}
            airbase={weatherAirbase}
            airbases={mapData.airbases || []}
            onSelectAirbase={setWeatherAirbase}
            discordId={discordId}
            token={authToken}
          />
        )}

        {mapData && warehouseAirbase && (
          <AirbaseWarehouseDrawer
            isOpen={Boolean(warehouseAirbase)}
            onClose={() => setWarehouseAirbase(null)}
            zIndex={getZIndex('warehouse', 1155)}
            onFocus={() => bringToFront('warehouse')}
            apiBaseUrl={baseUrl}
            campaignIdOrSlug={mapData.campaign.id}
            airbase={warehouseAirbase}
            airbases={mapData.airbases || []}
            onSelectAirbase={(ab) => {
              setWarehouseAirbase(ab);
              bringToFront('warehouse');
            }}
            warehouseCatalog={mapData.warehouseItems}
            airframesCatalog={mapData.airframesCatalog}
            canManageWarehouse={false}
            discordId={discordId}
            token={authToken}
          />
        )}

        {mapData && chartsAirbase && (
          <AirbaseChartsViewerDrawer
            isOpen={Boolean(chartsAirbase)}
            onClose={() => setChartsAirbase(null)}
            zIndex={getZIndex('charts', 1160)}
            onFocus={() => bringToFront('charts')}
            apiBaseUrl={baseUrl}
            airbase={chartsAirbase}
            airbases={mapData.airbases || []}
            onSelectAirbase={setChartsAirbase}
            token={authToken}
          />
        )}

        <MapLegendModal
          isOpen={legendOpen}
          onClose={() => setLegendOpen(false)}
          mapData={mapData}
          zIndex={getZIndex('legend', 1200)}
          onFocus={() => bringToFront('legend')}
        />
      </div>

      {/* Bottom HUD Footer */}
      <CampaignMapHudFooter
        cursorCoords={cursorCoords}
        coordMode={coordMode}
        onToggleCoordMode={() => setCoordMode((m) => (m === 'ddm' ? 'dms' : 'ddm'))}
        bullseyes={mapData?.bullseyes || []}
        activeBullseyeIndex={activeBullseyeIndex}
        onCycleBullseye={() => {
          const count = mapData?.bullseyes?.length || 0;
          if (count > 0) setActiveBullseyeIndex((i) => (i + 1) % count);
        }}
        braaFormatted={braaFormatted}
        cursorElevFt={cursorElevFt}
        unit={unit}
        onToggleUnit={handleToggleUnit}
        onResetPosition={fitRouteBounds}
        isFocusMode={isFocusMode}
        onToggleFocusMode={() => setIsFocusMode((f) => !f)}
        navaidsEnabled={layerStates.navaids}
        onToggleNavaids={() => handleToggleLayer('navaids')}
        legendOpen={legendOpen}
        onToggleLegend={() => {
          setLegendOpen((o) => {
            if (!o) bringToFront('legend');
            return !o;
          });
        }}
      />
    </div>
  );
};
