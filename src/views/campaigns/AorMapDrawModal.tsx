import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { escapeHtml } from '../../utils/sanitizeHtml';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import {
  ArrowCounterClockwise,
  Check,
  CircleDashed,
  CircleNotch,
  Crosshair,
  MapTrifold,
  Polygon as PolygonIcon,
  Square,
  Trash,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import { MissionAorInput } from '../../services/campaignCrudService';
import { fetchCampaignMapPayload } from '../../services/campaignMapService';
import { CampaignMapPayload } from '../../types';
import { calculateDistanceNm, toMgrs } from './map/geodesy';
import {
  createDcsTileLayers,
  renderBullseyesLayer,
  renderFrontLineLayer,
  renderTheatreBounds,
} from './map/portalLayers';

export type AorDrawShapeType = 'polygon' | 'circle' | 'box';

export interface AorMapDrawResult {
  aor: MissionAorInput;
  centerLat: number;
  centerLng: number;
  centerMgrs: string;
}

interface AorMapDrawModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  campaignId?: number | null;
  theatreName?: string | null;
  initialAor?: MissionAorInput | null;
  defaultShape?: AorDrawShapeType;
  missionCoords?: { lat: number; lng: number } | null;
  missionAor?: MissionAorInput | null;
  onClose: () => void;
  onApply: (result: AorMapDrawResult) => void;
}

function computePolygonAreaSqNm(coords: Array<[number, number]>): number {
  if (coords.length < 3) return 0;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371008.8;
  let area = 0;
  for (let i = 0; i < coords.length; i++) {
    const [lat1, lng1] = coords[i];
    const [lat2, lng2] = coords[(i + 1) % coords.length];
    area += toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  const sqMeters = Math.abs((area * R * R) / 2);
  return sqMeters / (1852 * 1852);
}

const CIRCLE_PRESETS_NM = [3, 5, 10, 15, 20, 30];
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

export const AorMapDrawModal: React.FC<AorMapDrawModalProps> = ({
  isOpen,
  title,
  subtitle,
  campaignId,
  theatreName,
  initialAor,
  defaultShape = 'polygon',
  missionCoords,
  missionAor,
  onClose,
  onApply,
}) => {
  const { settings, userSession } = useApp();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileMapRef = useRef<Record<string, L.Layer>>({});
  const activeTileLayerRef = useRef<L.Layer | null>(null);
  const contextGroupRef = useRef<L.LayerGroup | null>(null);
  const missionRefGroupRef = useRef<L.LayerGroup | null>(null);
  const drawGroupRef = useRef<L.LayerGroup | null>(null);
  const previewLayerRef = useRef<L.Layer | null>(null);
  const fittedRef = useRef(false);

  const [mapData, setMapData] = useState<CampaignMapPayload | null>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(false);
  const [tileNames, setTileNames] = useState<string[]>([]);
  const [activeTileName, setActiveTileName] = useState<string>('');

  const [shapeType, setShapeType] = useState<AorDrawShapeType>(defaultShape);
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#38bdf8');
  const [polyPoints, setPolyPoints] = useState<Array<[number, number]>>([]);
  const [polyClosed, setPolyClosed] = useState(false);
  const [circleCenter, setCircleCenter] = useState<[number, number] | null>(null);
  const [circleRadiusNm, setCircleRadiusNm] = useState<number>(5);
  const [boxCorner1, setBoxCorner1] = useState<[number, number] | null>(null);
  const [boxCorner2, setBoxCorner2] = useState<[number, number] | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Refs to keep Leaflet event handlers synced with latest React state
  const stateRef = useRef({
    shapeType,
    polyPoints,
    polyClosed,
    circleCenter,
    circleRadiusNm,
    boxCorner1,
    boxCorner2,
  });
  stateRef.current = {
    shapeType,
    polyPoints,
    polyClosed,
    circleCenter,
    circleRadiusNm,
    boxCorner1,
    boxCorner2,
  };

  // Initialize state whenever modal opens
  useEffect(() => {
    if (!isOpen) {
      fittedRef.current = false;
      return;
    }

    setLabel(initialAor?.label || '');
    setColor(initialAor?.color || '#38bdf8');
    if (initialAor?.type === 'polygon' && Array.isArray(initialAor.coordinates) && initialAor.coordinates.length > 0) {
      setShapeType('polygon');
      const pts = initialAor.coordinates.map(([la, ln]) => [Number(la), Number(ln)] as [number, number]);
      setPolyPoints(pts);
      setPolyClosed(pts.length >= 3);
      setCircleCenter(null);
      setBoxCorner1(null);
      setBoxCorner2(null);
    } else if (
      initialAor?.type === 'circle' &&
      initialAor.center_lat !== null &&
      initialAor.center_lat !== undefined &&
      initialAor.center_lng !== null &&
      initialAor.center_lng !== undefined
    ) {
      setShapeType('circle');
      setCircleCenter([Number(initialAor.center_lat), Number(initialAor.center_lng)]);
      setCircleRadiusNm(Number(initialAor.radius_nm) || 5);
      setPolyPoints([]);
      setBoxCorner1(null);
      setBoxCorner2(null);
    } else if (
      initialAor?.type === 'box' &&
      initialAor.north !== null &&
      initialAor.north !== undefined &&
      initialAor.south !== null &&
      initialAor.south !== undefined &&
      initialAor.east !== null &&
      initialAor.east !== undefined &&
      initialAor.west !== null &&
      initialAor.west !== undefined
    ) {
      setShapeType('box');
      setBoxCorner1([Number(initialAor.north), Number(initialAor.west)]);
      setBoxCorner2([Number(initialAor.south), Number(initialAor.east)]);
      setPolyPoints([]);
      setCircleCenter(null);
    } else {
      setShapeType(defaultShape);
      setPolyPoints([]);
      setPolyClosed(false);
      setCircleCenter(null);
      setCircleRadiusNm(5);
      setBoxCorner1(null);
      setBoxCorner2(null);
    }
  }, [isOpen, initialAor, defaultShape]);

  // Fetch campaign map context (theatre bounds, airbases, bullseyes, frontline)
  useEffect(() => {
    if (!isOpen || !campaignId) return;
    let cancelled = false;
    setIsLoadingContext(true);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    fetchCampaignMapPayload(baseUrl, campaignId, {
      token: userSession?.accessToken,
      discordId: userSession?.id,
    })
      .then((res) => {
        if (!cancelled) {
          setMapData(res);
        }
      })
      .catch(() => {
        // Fallback to default tiles without tactical overlays
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingContext(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, campaignId, settings.memberPortalApiUrl, userSession?.accessToken, userSession?.id]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  // Initialize Leaflet map instance when modal opens
  useEffect(() => {
    if (!isOpen || !mapContainerRef.current) return;

    const initialCenter: [number, number] = missionCoords
      ? [missionCoords.lat, missionCoords.lng]
      : [35.5, 37.5];

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: missionCoords ? 9 : 7,
      minZoom: 3,
      maxZoom: 18,
      zoomControl: true,
      doubleClickZoom: false,
    });

    mapRef.current = map;
    contextGroupRef.current = L.layerGroup().addTo(map);
    missionRefGroupRef.current = L.layerGroup().addTo(map);
    drawGroupRef.current = L.layerGroup().addTo(map);

    const built = createDcsTileLayers(theatreName, undefined, undefined);
    tileMapRef.current = built.layers;
    setTileNames(built.names);
    const defaultLayer = built.layers[built.defaultName];
    if (defaultLayer) {
      defaultLayer.addTo(map);
      activeTileLayerRef.current = defaultLayer;
      setActiveTileName(built.defaultName);
    }

    const handleMapClick = (ev: L.LeafletMouseEvent) => {
      const lat = Number(ev.latlng.lat.toFixed(6));
      const lng = Number(ev.latlng.lng.toFixed(6));
      const cur = stateRef.current;

      if (cur.shapeType === 'polygon') {
        if (cur.polyClosed) return;
        setPolyPoints((prev) => [...prev, [lat, lng]]);
      } else if (cur.shapeType === 'circle') {
        if (!cur.circleCenter) {
          setCircleCenter([lat, lng]);
        } else {
          const distNm = calculateDistanceNm(cur.circleCenter[0], cur.circleCenter[1], lat, lng);
          setCircleRadiusNm(Math.max(0.5, Number(distNm.toFixed(1))));
        }
      } else if (cur.shapeType === 'box') {
        if (!cur.boxCorner1 || (cur.boxCorner1 && cur.boxCorner2)) {
          setBoxCorner1([lat, lng]);
          setBoxCorner2(null);
        } else {
          setBoxCorner2([lat, lng]);
        }
      }
    };

    const handleMouseMove = (ev: L.LeafletMouseEvent) => {
      const lat = ev.latlng.lat;
      const lng = ev.latlng.lng;
      setCursorCoords({ lat, lng });

      // Update live rubber-band preview
      if (previewLayerRef.current && map.hasLayer(previewLayerRef.current)) {
        map.removeLayer(previewLayerRef.current);
        previewLayerRef.current = null;
      }

      const cur = stateRef.current;
      if (cur.shapeType === 'polygon' && !cur.polyClosed && cur.polyPoints.length > 0) {
        const last = cur.polyPoints[cur.polyPoints.length - 1];
        const previewCoords: L.LatLngExpression[] =
          cur.polyPoints.length >= 2
            ? [last, [lat, lng], cur.polyPoints[0]]
            : [last, [lat, lng]];
        previewLayerRef.current = L.polyline(previewCoords, {
          color: '#38bdf8',
          weight: 2,
          dashArray: '5, 6',
          opacity: 0.75,
          interactive: false,
        }).addTo(map);
      } else if (cur.shapeType === 'box' && cur.boxCorner1 && !cur.boxCorner2) {
        previewLayerRef.current = L.rectangle([cur.boxCorner1, [lat, lng]], {
          color: '#38bdf8',
          weight: 2,
          dashArray: '5, 6',
          fillColor: '#38bdf8',
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(map);
      }
    };

    const handleDblClick = (ev: L.LeafletMouseEvent) => {
      const cur = stateRef.current;
      if (cur.shapeType === 'polygon' && !cur.polyClosed && cur.polyPoints.length >= 3) {
        L.DomEvent.stop(ev);
        setPolyClosed(true);
      }
    };

    map.on('click', handleMapClick);
    map.on('dblclick', handleDblClick);
    map.on('mousemove', handleMouseMove);

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 80);

    return () => {
      window.clearTimeout(resizeTimer);
      map.off('click', handleMapClick);
      map.off('dblclick', handleDblClick);
      map.off('mousemove', handleMouseMove);
      map.remove();
      mapRef.current = null;
      activeTileLayerRef.current = null;
      contextGroupRef.current = null;
      missionRefGroupRef.current = null;
      drawGroupRef.current = null;
      previewLayerRef.current = null;
      tileMapRef.current = {};
    };
  }, [isOpen, theatreName]);

  // Apply theatre tiles & tactical context layers when mapData loads
  useEffect(() => {
    const map = mapRef.current;
    const ctxGroup = contextGroupRef.current;
    if (!isOpen || !map || !ctxGroup || !mapData?.campaign) return;

    const header = mapData.campaign;
    const built = createDcsTileLayers(header.theatre, header.theatreDcsName, header.bounds);
    tileMapRef.current = built.layers;
    setTileNames(built.names);

    const chosen = built.layers[activeTileName] ? activeTileName : built.defaultName;
    if (activeTileLayerRef.current && map.hasLayer(activeTileLayerRef.current)) {
      map.removeLayer(activeTileLayerRef.current);
    }
    const nextLayer = built.layers[chosen];
    if (nextLayer) {
      nextLayer.addTo(map);
      activeTileLayerRef.current = nextLayer;
      setActiveTileName(chosen);
    }

    ctxGroup.clearLayers();
    renderTheatreBounds(ctxGroup, header.bounds, header.theatre);
    if (mapData.frontLine?.length) {
      renderFrontLineLayer(ctxGroup, mapData.frontLine);
    }
    if (mapData.bullseyes?.length) {
      renderBullseyesLayer(ctxGroup, mapData.bullseyes);
    }
    if (mapData.airbases?.length) {
      mapData.airbases.forEach((ab) => {
        if (!Number.isFinite(ab.lat) || !Number.isFinite(ab.lng)) return;
        const coal = String(ab.coalition || '').toLowerCase();
        const color = coal === 'blue' ? '#38bdf8' : coal === 'red' ? '#f87171' : '#a8a29e';
        L.circleMarker([ab.lat, ab.lng], {
          radius: 4,
          color,
          fillColor: color,
          fillOpacity: 0.7,
          weight: 1.5,
          interactive: false,
        })
          .bindTooltip(escapeHtml(ab.name), { direction: 'top', opacity: 0.85 })
          .addTo(ctxGroup);
      });
    }

    // Fit map view once on initial open (prefer existing AOR > mission coords > theatre bounds)
    if (!fittedRef.current) {
      fittedRef.current = true;
      if (initialAor?.type === 'polygon' && initialAor.coordinates && initialAor.coordinates.length >= 3) {
        const b = L.latLngBounds(initialAor.coordinates as L.LatLngExpression[]);
        if (b.isValid()) {
          map.fitBounds(b, { padding: [50, 50], maxZoom: 12 });
          return;
        }
      } else if (
        initialAor?.type === 'circle' &&
        initialAor.center_lat != null &&
        initialAor.center_lng != null
      ) {
        map.setView([Number(initialAor.center_lat), Number(initialAor.center_lng)], 10);
        return;
      } else if (
        initialAor?.type === 'box' &&
        initialAor.north != null &&
        initialAor.south != null &&
        initialAor.east != null &&
        initialAor.west != null
      ) {
        const b = L.latLngBounds(
          [Number(initialAor.south), Number(initialAor.west)],
          [Number(initialAor.north), Number(initialAor.east)]
        );
        if (b.isValid()) {
          map.fitBounds(b, { padding: [50, 50], maxZoom: 12 });
          return;
        }
      } else if (missionCoords) {
        map.setView([missionCoords.lat, missionCoords.lng], 10);
        return;
      }

      if (Array.isArray(header.bounds) && header.bounds.length > 0) {
        try {
          const b = L.latLngBounds(header.bounds as L.LatLngExpression[]);
          if (b.isValid()) {
            map.fitBounds(b, { padding: [30, 30] });
            return;
          }
        } catch {
          // fallback below
        }
      }
      if (header.center && Number.isFinite(header.center.lat) && Number.isFinite(header.center.lng)) {
        map.setView([header.center.lat, header.center.lng], header.center.zoom || 7);
      }
    }
  }, [isOpen, mapData, initialAor, missionCoords]);

  // Render reference Mission Pin & Mission AOR underneath when drawing
  useEffect(() => {
    const group = missionRefGroupRef.current;
    if (!isOpen || !group) return;
    group.clearLayers();

    if (missionCoords) {
      L.circleMarker([missionCoords.lat, missionCoords.lng], {
        radius: 6,
        color: '#f59e0b',
        fillColor: '#f59e0b',
        fillOpacity: 0.9,
        weight: 2,
        interactive: false,
      })
        .bindTooltip('Primary Mission Pin', { direction: 'top', opacity: 0.9 })
        .addTo(group);
    }

    if (missionAor && missionAor.type) {
      const style: L.PathOptions = {
        color: '#f59e0b',
        weight: 1.5,
        dashArray: '6, 6',
        fillColor: '#f59e0b',
        fillOpacity: 0.06,
        interactive: false,
      };
      if (missionAor.type === 'circle' && missionAor.center_lat != null && missionAor.center_lng != null) {
        L.circle([missionAor.center_lat, missionAor.center_lng], {
          ...style,
          radius: (missionAor.radius_nm || 10) * 1852,
        }).addTo(group);
      } else if (
        missionAor.type === 'box' &&
        missionAor.north != null &&
        missionAor.south != null &&
        missionAor.east != null &&
        missionAor.west != null
      ) {
        L.rectangle(
          [
            [missionAor.south, missionAor.west],
            [missionAor.north, missionAor.east],
          ],
          style
        ).addTo(group);
      } else if (missionAor.type === 'polygon' && missionAor.coordinates && missionAor.coordinates.length >= 3) {
        L.polygon(missionAor.coordinates, style).addTo(group);
      }
    }
  }, [isOpen, missionCoords, missionAor]);

  // Render active drawn AOR shape + draggable vertex handles
  useEffect(() => {
    const map = mapRef.current;
    const group = drawGroupRef.current;
    if (!isOpen || !map || !group) return;

    group.clearLayers();
    if (previewLayerRef.current && map.hasLayer(previewLayerRef.current)) {
      map.removeLayer(previewLayerRef.current);
      previewLayerRef.current = null;
    }

    const activeColor = color || '#38bdf8';
    const createVertexIcon = (text: string) =>
      L.divIcon({
        className: 'aor-draw-vertex',
        html: `<div style="width:20px;height:20px;border-radius:9999px;background:${activeColor};border:2px solid #ffffff;color:#09090b;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.6);cursor:grab;">${text}</div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });

    if (shapeType === 'polygon') {
      if (polyPoints.length >= 3) {
        L.polygon(polyPoints, {
          color: activeColor,
          weight: 2.5,
          fillColor: activeColor,
          fillOpacity: 0.2,
        }).addTo(group);
      } else if (polyPoints.length === 2) {
        L.polyline(polyPoints, {
          color: activeColor,
          weight: 2.5,
          dashArray: '6, 4',
        }).addTo(group);
      }

      polyPoints.forEach((pt, idx) => {
        const isFirstClosable = idx === 0 && !polyClosed && polyPoints.length >= 3;
        const marker = L.marker(pt, {
          draggable: true,
          icon: isFirstClosable
            ? L.divIcon({
                className: 'aor-draw-vertex',
                html: `<div style="width:22px;height:22px;border-radius:9999px;background:#10b981;border:2px solid #ffffff;color:#022c22;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 4px rgba(16,185,129,0.35);cursor:pointer;">1</div>`,
                iconSize: [22, 22],
                iconAnchor: [11, 11],
              })
            : createVertexIcon(String(idx + 1)),
        }).addTo(group);

        if (isFirstClosable) {
          marker.bindTooltip('Click #1 to finish & close polygon', { direction: 'top', offset: [0, -10] });
        }

        marker.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          if (isFirstClosable) {
            setPolyClosed(true);
          }
        });

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          setPolyPoints((prev) =>
            prev.map((p, i) =>
              i === idx ? [Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))] : p
            )
          );
        });

        marker.on('contextmenu', (ev) => {
          L.DomEvent.stopPropagation(ev);
          setPolyPoints((prev) => {
            const next = prev.filter((_, i) => i !== idx);
            if (next.length < 3) setPolyClosed(false);
            return next;
          });
        });
      });
    } else if (shapeType === 'circle' && circleCenter) {
      L.circle(circleCenter, {
        radius: Math.max(0.5, circleRadiusNm) * 1852,
        color: activeColor,
        weight: 2.5,
        dashArray: '6, 5',
        fillColor: activeColor,
        fillOpacity: 0.2,
      }).addTo(group);

      const centerMarker = L.marker(circleCenter, {
        draggable: true,
        icon: createVertexIcon('+'),
      }).addTo(group);

      centerMarker.on('dragend', () => {
        const pos = centerMarker.getLatLng();
        setCircleCenter([Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))]);
      });
    } else if (shapeType === 'box') {
      if (boxCorner1 && boxCorner2) {
        L.rectangle([boxCorner1, boxCorner2], {
          color: activeColor,
          weight: 2.5,
          fillColor: activeColor,
          fillOpacity: 0.2,
        }).addTo(group);
      }
      if (boxCorner1) {
        const m1 = L.marker(boxCorner1, {
          draggable: true,
          icon: createVertexIcon('1'),
        }).addTo(group);
        m1.on('dragend', () => {
          const pos = m1.getLatLng();
          setBoxCorner1([Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))]);
        });
      }
      if (boxCorner2) {
        const m2 = L.marker(boxCorner2, {
          draggable: true,
          icon: createVertexIcon('2'),
        }).addTo(group);
        m2.on('dragend', () => {
          const pos = m2.getLatLng();
          setBoxCorner2([Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))]);
        });
      }
    }
  }, [isOpen, shapeType, color, polyPoints, polyClosed, circleCenter, circleRadiusNm, boxCorner1, boxCorner2]);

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

  const handleClear = () => {
    setPolyPoints([]);
    setPolyClosed(false);
    setCircleCenter(null);
    setBoxCorner1(null);
    setBoxCorner2(null);
  };

  const handleUndo = () => {
    if (shapeType === 'polygon') {
      setPolyPoints((prev) => {
        const next = prev.slice(0, -1);
        if (next.length < 3) setPolyClosed(false);
        return next;
      });
    } else if (shapeType === 'box') {
      if (boxCorner2) setBoxCorner2(null);
      else setBoxCorner1(null);
    } else if (shapeType === 'circle') {
      setCircleCenter(null);
    }
  };

  const builtResult = useMemo<AorMapDrawResult | null>(() => {
    const trimmedLabel = label.trim() || null;
    const activeColor = color || null;

    if (shapeType === 'polygon' && polyPoints.length >= 3) {
      const avgLat = polyPoints.reduce((acc, p) => acc + p[0], 0) / polyPoints.length;
      const avgLng = polyPoints.reduce((acc, p) => acc + p[1], 0) / polyPoints.length;
      return {
        aor: {
          type: 'polygon',
          label: trimmedLabel,
          color: activeColor,
          coordinates: polyPoints,
        },
        centerLat: Number(avgLat.toFixed(6)),
        centerLng: Number(avgLng.toFixed(6)),
        centerMgrs: toMgrs(avgLat, avgLng, 4),
      };
    }

    if (shapeType === 'circle' && circleCenter) {
      return {
        aor: {
          type: 'circle',
          label: trimmedLabel,
          color: activeColor,
          center_lat: circleCenter[0],
          center_lng: circleCenter[1],
          radius_nm: Math.max(0.5, circleRadiusNm),
        },
        centerLat: circleCenter[0],
        centerLng: circleCenter[1],
        centerMgrs: toMgrs(circleCenter[0], circleCenter[1], 4),
      };
    }

    if (shapeType === 'box' && boxCorner1 && boxCorner2) {
      const north = Math.max(boxCorner1[0], boxCorner2[0]);
      const south = Math.min(boxCorner1[0], boxCorner2[0]);
      const east = Math.max(boxCorner1[1], boxCorner2[1]);
      const west = Math.min(boxCorner1[1], boxCorner2[1]);
      const cLat = (north + south) / 2;
      const cLng = (east + west) / 2;
      return {
        aor: {
          type: 'box',
          label: trimmedLabel,
          color: activeColor,
          north: Number(north.toFixed(6)),
          south: Number(south.toFixed(6)),
          east: Number(east.toFixed(6)),
          west: Number(west.toFixed(6)),
        },
        centerLat: Number(cLat.toFixed(6)),
        centerLng: Number(cLng.toFixed(6)),
        centerMgrs: toMgrs(cLat, cLng, 4),
      };
    }

    return null;
  }, [shapeType, label, color, polyPoints, circleCenter, circleRadiusNm, boxCorner1, boxCorner2]);

  const areaSummary = useMemo(() => {
    if (shapeType === 'polygon' && polyPoints.length >= 3) {
      return `${polyPoints.length} vertices • ~${computePolygonAreaSqNm(polyPoints).toFixed(1)} NM²`;
    }
    if (shapeType === 'circle' && circleCenter) {
      const sqNm = Math.PI * circleRadiusNm * circleRadiusNm;
      return `${circleRadiusNm} NM radius • ~${sqNm.toFixed(1)} NM²`;
    }
    if (shapeType === 'box' && boxCorner1 && boxCorner2) {
      const north = Math.max(boxCorner1[0], boxCorner2[0]);
      const south = Math.min(boxCorner1[0], boxCorner2[0]);
      const east = Math.max(boxCorner1[1], boxCorner2[1]);
      const west = Math.min(boxCorner1[1], boxCorner2[1]);
      const sqNm = computePolygonAreaSqNm([
        [north, west],
        [north, east],
        [south, east],
        [south, west],
      ]);
      return `Box • ~${sqNm.toFixed(1)} NM²`;
    }
    return null;
  }, [shapeType, polyPoints, circleCenter, circleRadiusNm, boxCorner1, boxCorner2]);

  const instructionText = useMemo(() => {
    if (shapeType === 'polygon') {
      if (polyPoints.length === 0) return 'Click on the map to place Polygon vertices (min 3 points).';
      if (polyPoints.length < 3)
        return `Placed ${polyPoints.length}/3 vertices — click to add more.`;
      if (polyClosed)
        return `Polygon locked (${polyPoints.length} pts). Drag markers to adjust, or click "Apply AOR".`;
      return `Placed ${polyPoints.length} vertices — click green #1, double-click, or click "Finish Shape" to stop placing points.`;
    }
    if (shapeType === 'circle') {
      if (!circleCenter) return 'Click on the map to place the Circle AOR center.';
      return 'Click again on the map to set the radius edge, drag the center marker to move, or choose a NM preset.';
    }
    if (!boxCorner1) return 'Click on the map to set the first corner of the Bounding Box.';
    if (!boxCorner2) return 'Click a second point to lock the opposite corner of the Bounding Box.';
    return 'Bounding Box ready. Drag corner markers to adjust or click anywhere to redraw.';
  }, [shapeType, polyPoints.length, circleCenter, boxCorner1, boxCorner2]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1500] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-6xl h-[90vh] rounded-3xl bg-stone-900 border border-stone-700/80 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-5 py-3.5 border-b border-stone-800 bg-stone-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400 shrink-0">
              <MapTrifold className="w-5 h-5" weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-bold text-base text-stone-100 truncate">
                  {title}
                </h3>
                {isLoadingContext && (
                  <CircleNotch className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
                )}
              </div>
              <p className="text-xs text-stone-400 truncate">
                {subtitle || 'Click on the tactical map to draw the AOR boundary'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tileNames.length > 1 && (
              <select
                value={activeTileName}
                onChange={(e) => handleSelectTile(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 cursor-pointer"
                title="Switch base map layer"
              >
                {tileNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawing Toolbar */}
        <div className="px-5 py-2.5 border-b border-stone-800 bg-stone-950/50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'polygon', label: 'Polygon', icon: <PolygonIcon className="w-3.5 h-3.5" /> },
                { id: 'circle', label: 'Circle / Orbit', icon: <CircleDashed className="w-3.5 h-3.5" /> },
                { id: 'box', label: 'Box', icon: <Square className="w-3.5 h-3.5" /> },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setShapeType(opt.id)}
                className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  shapeType === opt.id
                    ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                    : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}

            <span className="w-px h-5 bg-stone-800 mx-1" />

            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="AOR Label (e.g. SA-10 WEZ, CAP BOX)"
              className="h-8 w-52 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500"
            />

            <div className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-stone-900 border border-stone-800" title="AOR Color">
              {AOR_COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => setColor(sw.hex)}
                  title={sw.name}
                  style={{ backgroundColor: sw.hex }}
                  className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                    color.toLowerCase() === sw.hex.toLowerCase()
                      ? 'ring-2 ring-white scale-110'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>

            {shapeType === 'circle' && (
              <div className="flex items-center gap-1 ml-1">
                {CIRCLE_PRESETS_NM.map((nm) => (
                  <button
                    key={nm}
                    type="button"
                    onClick={() => setCircleRadiusNm(nm)}
                    className={`h-7 px-2 rounded-md text-[11px] font-mono font-semibold border cursor-pointer ${
                      circleRadiusNm === nm
                        ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {nm}NM
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {shapeType === 'polygon' && polyPoints.length >= 3 && (
              <button
                type="button"
                onClick={() => setPolyClosed((c) => !c)}
                className={`h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  polyClosed
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 hover:bg-amber-500/30'
                    : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 hover:bg-emerald-500/30'
                }`}
              >
                <Check className="w-3.5 h-3.5" weight="bold" />
                <span>{polyClosed ? 'Add Points' : 'Finish Shape'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleUndo}
              className="h-8 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              title="Undo last point"
            >
              <ArrowCounterClockwise className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="h-8 px-2.5 rounded-lg bg-stone-900 hover:bg-red-500/20 border border-stone-800 hover:border-red-500/40 text-stone-300 hover:text-red-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              title="Clear drawn shape"
            >
              <Trash className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {/* Interactive Leaflet Map Canvas */}
        <div className="relative flex-1 min-h-0 bg-stone-950">
          <div ref={mapContainerRef} className="w-full h-full cursor-crosshair" />

          {/* Floating Instruction Pill */}
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[500] max-w-xl px-3.5 py-1.5 rounded-full bg-stone-950/90 border border-sky-500/35 text-xs text-sky-100 shadow-xl backdrop-blur-md flex items-center gap-2">
            <Crosshair className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{instructionText}</span>
          </div>

          {/* Cursor Coordinate HUD */}
          {cursorCoords && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-[500] px-3 py-1.5 rounded-xl bg-stone-950/90 border border-stone-800 text-[11px] font-mono text-stone-300 shadow-lg backdrop-blur-md flex items-center gap-3">
              <span>
                {cursorCoords.lat.toFixed(5)}°, {cursorCoords.lng.toFixed(5)}°
              </span>
              <span className="text-sky-300">
                {toMgrs(cursorCoords.lat, cursorCoords.lng, 4)}
              </span>
            </div>
          )}

          {/* Live Area Readout */}
          {areaSummary && (
            <div className="pointer-events-none absolute bottom-3 right-3 z-[500] px-3 py-1.5 rounded-xl bg-sky-950/90 border border-sky-500/40 text-[11px] font-mono font-semibold text-sky-200 shadow-lg backdrop-blur-md">
              {areaSummary}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-stone-800 bg-stone-950/85 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-stone-400 font-mono truncate">
            {builtResult ? (
              <span>
                Center MGRS: <strong className="text-sky-300">{builtResult.centerMgrs}</strong>
              </span>
            ) : (
              <span>Draw a valid shape on the map to apply.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!builtResult}
              onClick={() => {
                if (builtResult) {
                  onApply(builtResult);
                  onClose();
                }
              }}
              className="h-9 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-md shadow-sky-500/20"
            >
              <Check className="w-4 h-4" weight="bold" />
              <span>Apply AOR</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
