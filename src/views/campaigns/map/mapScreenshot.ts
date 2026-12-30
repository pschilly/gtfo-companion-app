import L from 'leaflet';
import html2canvas from 'html2canvas-pro';
import {
  saveBinaryFileCommand,
  trackKneeboardExportFileCommand,
  isTauriRuntime,
} from '../../../services/tauriBridge';
import { uint8ArrayToBase64 } from '../../../services/pdfKneeboardService';
import {
  CampaignMapPayload,
  CampaignMapTacticalMarking,
  FlightPlanDetail,
} from '../../../types';
import { calculateDistanceNm } from './geodesy';
import {
  createDcsTileLayers,
  createGtfoHillshadeLayer,
  matchAirbaseRole,
  renderBullseyesLayer,
  renderFrontLineLayer,
  renderMissionsLayer,
  renderPolygonGroupsLayer,
  renderSupportAssetsLayer,
  renderTacticalMarkingsLayer,
  renderThreatsLayer,
  SVG_ATC_TOWER,
} from './portalLayers';

export interface RouteScreenshotPoint {
  lat: number;
  lng: number;
  name?: string | null;
  alt?: number | string | null;
  speed?: number | string | null;
}

export interface RouteScreenshotChunk {
  id: string;
  label: string;
  fileNameSuffix: string;
  bytes: Uint8Array;
  dataUrl: string;
  width: number;
  height: number;
}

export interface KneeboardRouteCaptureOptions {
  plan: FlightPlanDetail;
  mapData: CampaignMapPayload;
  activeTileName?: string;
  selectedMissionId?: number | null;
  selectedSortieId?: number | null;
  polygonGroupStates?: Record<string, boolean>;
  unit?: 'nm' | 'km';
  theme?: 'light' | 'dark';
  pointsPerChunk?: number;
  showAirbasesBlue?: boolean;
  showAirbasesRed?: boolean;
  showAirbasesNeutral?: boolean;
  showThreats?: boolean;
  showSupportAssets?: boolean;
  showFrontLine?: boolean;
  showMissions?: boolean;
  showBullseye?: boolean;
  showMarkings?: boolean;
  showContourShading?: boolean;
  logoBase64?: string | null;
  squadronLogoBase64?: string | null;
  onProgress?: (current: number, total: number, label: string) => void;
}

/** Exact A4 portrait kneeboard logical layout dimensions (210:297 ratio). */
const KNEEBOARD_WIDTH = 960;
const KNEEBOARD_HEIGHT = 1358;
const KNEEBOARD_HEADER_HEIGHT = 82;
const KNEEBOARD_FOOTER_HEIGHT = 236;
const KNEEBOARD_MAP_HEIGHT =
  KNEEBOARD_HEIGHT - KNEEBOARD_HEADER_HEIGHT - KNEEBOARD_FOOTER_HEIGHT;
/** Render kneeboard pages at 2x Retina HiDPI (1920 x 2716) for crisp VR/PDF clarity. */
const KNEEBOARD_PIXEL_RATIO = 2;

function nextFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) {
        resolve();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  });
}

function waitForMapTiles(map: L.Map, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let pendingLayers = 0;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };

    const timer = setTimeout(finish, timeoutMs);

    const checkLayers = () => {
      pendingLayers = 0;
      map.eachLayer((layer) => {
        if (layer instanceof L.TileLayer || layer instanceof L.GridLayer) {
          const anyLayer = layer as unknown as { _loading?: boolean };
          if (anyLayer._loading) {
            pendingLayers += 1;
            const onLoad = () => {
              layer.off('load', onLoad);
              pendingLayers -= 1;
              if (pendingLayers <= 0) {
                finish();
              }
            };
            layer.on('load', onLoad);
          }
        }
      });
    };

    checkLayers();
    if (pendingLayers === 0) {
      setTimeout(() => {
        checkLayers();
        if (pendingLayers === 0) {
          finish();
        }
      }, 220);
    }
  });
}

/**
 * Capture the Leaflet map DOM container to a Canvas using html2canvas-pro.
 * Temporarily hides Leaflet UI controls so only the map, tiles, drawings, and overlays are captured.
 */
export async function captureMapElement(
  mapEl: HTMLElement,
  opts?: { scale?: number }
): Promise<HTMLCanvasElement> {
  const controls = mapEl.querySelector<HTMLElement>('.leaflet-control-container');
  const prevDisplay = controls ? controls.style.display : '';
  if (controls) {
    controls.style.display = 'none';
  }

  try {
    await nextFrames(2);
    const scale = opts?.scale ?? Math.min(window.devicePixelRatio || 1, 2);
    return await html2canvas(mapEl, {
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#09090b',
      scale,
    });
  } finally {
    if (controls) {
      controls.style.display = prevDisplay;
    }
  }
}

export function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode map screenshot as PNG.'));
        return;
      }
      blob
        .arrayBuffer()
        .then((buf) => resolve(new Uint8Array(buf)))
        .catch(reject);
    }, 'image/png');
  });
}

export async function triggerBrowserPngDownload(bytes: Uint8Array, fileName: string): Promise<void> {
  const blob = new Blob([bytes.slice().buffer], { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveRouteChunkPng(
  bytes: Uint8Array,
  targetDir: string,
  fileName: string
): Promise<string> {
  if (isTauriRuntime() && targetDir.trim()) {
    const destDir = targetDir.trim().replace(/[\\/]+$/, '');
    const fullPath = `${destDir}\\${fileName}`;
    const saved = await saveBinaryFileCommand(fullPath, uint8ArrayToBase64(bytes));
    void trackKneeboardExportFileCommand(saved).catch(() => {});
    return saved;
  }
  await triggerBrowserPngDownload(bytes, fileName);
  return fileName;
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
}

function isMarkingVisibleForSortie(
  m: CampaignMapTacticalMarking,
  selectedMissionId: number | null,
  selectedSortieId: number | null
): boolean {
  const vis = String(m.visibility || 'personal').toLowerCase();
  const hasSortieLink = m.sortie_id != null && Number(m.sortie_id) > 0;
  if (vis === 'sortie' || hasSortieLink) {
    if (selectedSortieId != null) {
      return hasSortieLink && Number(m.sortie_id) === Number(selectedSortieId);
    }
    if (selectedMissionId != null) {
      return m.mission_id != null && Number(m.mission_id) === Number(selectedMissionId);
    }
    return false;
  }
  if (vis === 'mission') {
    if (selectedMissionId != null && m.mission_id != null && Number(m.mission_id) !== Number(selectedMissionId)) {
      return false;
    }
    return true;
  }
  return true;
}

function renderStaticTacticalMarkings(
  group: L.LayerGroup,
  markings: CampaignMapTacticalMarking[],
  selectedMissionId: number | null,
  selectedSortieId: number | null
): void {
  markings.forEach((m) => {
    if (!isMarkingVisibleForSortie(m, selectedMissionId, selectedSortieId)) return;
    const rawGeom = (m.geometry || {}) as Record<string, any>;
    const props = ((m as any).properties || rawGeom.properties || {}) as Record<string, any>;
    const color = String(props.color || rawGeom.color || '#3388ff');
    const fillColor = String(props.fillColor || rawGeom.fillColor || color);
    const fillOpacity =
      typeof props.fillOpacity === 'number'
        ? props.fillOpacity
        : typeof rawGeom.fillOpacity === 'number'
          ? rawGeom.fillOpacity
          : 0.2;
    const weight = Number(props.weight || rawGeom.weight || 2);
    const dashArray = props.dashArray || rawGeom.dashArray || undefined;
    const shapeType = String(m.marking_type || rawGeom.type || '').toLowerCase();

    const style: L.PathOptions = {
      color,
      fillColor,
      fillOpacity,
      weight,
      dashArray,
      interactive: false,
    };

    try {
      if (shapeType === 'circle' && rawGeom.center && Number.isFinite(Number(rawGeom.radius))) {
        const c = rawGeom.center;
        const lat = Array.isArray(c) ? Number(c[0]) : Number(c.lat);
        const lng = Array.isArray(c) ? Number(c[1]) : Number(c.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          L.circle([lat, lng], { ...style, radius: Number(rawGeom.radius) }).addTo(group);
        }
      } else if (shapeType === 'polygon' && Array.isArray(rawGeom.latlngs || rawGeom.points)) {
        const pts = (rawGeom.latlngs || rawGeom.points)
          .map((p: any) =>
            Array.isArray(p)
              ? ([Number(p[0]), Number(p[1])] as [number, number])
              : ([Number(p.lat), Number(p.lng)] as [number, number])
          )
          .filter(([a, b]: [number, number]) => Number.isFinite(a) && Number.isFinite(b));
        if (pts.length >= 3) {
          L.polygon(pts, style).addTo(group);
        }
      } else if (
        (shapeType === 'polyline' || shapeType === 'line' || shapeType === 'arrow') &&
        Array.isArray(rawGeom.latlngs || rawGeom.points)
      ) {
        const pts = (rawGeom.latlngs || rawGeom.points)
          .map((p: any) =>
            Array.isArray(p)
              ? ([Number(p[0]), Number(p[1])] as [number, number])
              : ([Number(p.lat), Number(p.lng)] as [number, number])
          )
          .filter(([a, b]: [number, number]) => Number.isFinite(a) && Number.isFinite(b));
        if (pts.length >= 2) {
          L.polyline(pts, { ...style, fill: false }).addTo(group);
        }
      } else if (shapeType === 'rectangle' && Array.isArray(rawGeom.bounds) && rawGeom.bounds.length === 2) {
        L.rectangle(rawGeom.bounds as L.LatLngBoundsExpression, style).addTo(group);
      } else if (shapeType === 'text' && (rawGeom.latlng || rawGeom.position)) {
        const pos = rawGeom.latlng || rawGeom.position;
        const lat = Array.isArray(pos) ? Number(pos[0]) : Number(pos.lat);
        const lng = Array.isArray(pos) ? Number(pos[1]) : Number(pos.lng);
        const text = String(props.text || props.label || '').trim();
        if (text && Number.isFinite(lat) && Number.isFinite(lng)) {
          L.marker([lat, lng], {
            interactive: false,
            icon: L.divIcon({
              className: 'tactical-text-static-wrapper',
              html: `<div class="tactical-text-static" style="color:${color};font-size:${Math.min(Number(props.fontSize || 13), 18)}px">${text.replace(/</g, '&lt;')}</div>`,
            }),
          }).addTo(group);
        }
      }
    } catch {
      // skip malformed marking geometry
    }
  });
}

function renderStaticAirbases(
  group: L.LayerGroup,
  airbases: NonNullable<CampaignMapPayload['airbases']>,
  plan: FlightPlanDetail
): void {
  airbases.forEach((raw) => {
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const ab = { ...raw, lat, lng };
    const { isDeparture, isDestination, isDivert } = matchAirbaseRole(ab, plan);
    const coalitionStr = String(ab.coalition ?? '').toLowerCase();

    let iconColor = '#a8a29e';
    let borderColor = '#57534e';
    let labelColor = '#f5f5f4';
    let roleTag = '';

    if (isDeparture && isDestination) {
      iconColor = '#38bdf8';
      borderColor = '#38bdf8';
      labelColor = '#e0f2fe';
      roleTag = 'DEP/DEST';
    } else if (isDeparture) {
      iconColor = '#38bdf8';
      borderColor = '#38bdf8';
      labelColor = '#e0f2fe';
      roleTag = 'DEP';
    } else if (isDestination) {
      iconColor = '#818cf8';
      borderColor = '#818cf8';
      labelColor = '#e0e7ff';
      roleTag = 'DEST';
    } else if (isDivert) {
      iconColor = '#fbbf24';
      borderColor = '#f59e0b';
      labelColor = '#fef3c7';
      roleTag = 'DIVERT';
    } else if (coalitionStr === '2' || coalitionStr === 'blue') {
      iconColor = '#60a5fa';
      borderColor = '#3b82f6';
    } else if (coalitionStr === '1' || coalitionStr === 'red') {
      iconColor = '#f87171';
      borderColor = '#ef4444';
    } else {
      // Do not render neutral airbases unless designated as DEP/DEST/DIVERT
      return;
    }

    const safeIcao = ab.icao ? String(ab.icao).replace(/</g, '&lt;') : '';
    const safeName = ab.name ? String(ab.name).replace(/</g, '&lt;') : '';
    const coloredSvg = SVG_ATC_TOWER.replace(
      '<svg class="w-6 h-6 fill-current"',
      `<svg width="18" height="18" fill="${iconColor}" style="display:block;"`
    );

    L.marker([lat, lng], {
      interactive: false,
      zIndexOffset: roleTag ? 900 : 750,
      icon: L.divIcon({
        className: 'bg-transparent border-0',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `
          <div style="position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;width:28px;height:28px;">
            ${
              roleTag
                ? `<div style="position:absolute;top:-15px;left:50%;transform:translateX(-50%);background:${iconColor};color:#09090b;font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:900;padding:1px 4px;border-radius:3px;white-space:nowrap;box-shadow:0 2px 4px rgba(0,0,0,0.8);">${roleTag}</div>`
                : ''
            }
            <div style="width:26px;height:26px;border-radius:9999px;background:rgba(12,10,9,0.92);border:2px solid ${borderColor};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.85);">
              ${coloredSvg}
            </div>
            <div style="position:absolute;top:28px;left:50%;transform:translateX(-50%);background:rgba(12,10,9,0.9);color:${labelColor};border:1px solid rgba(255,255,255,0.22);border-radius:3px;padding:1px 5px;font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:700;white-space:nowrap;box-shadow:0 2px 4px rgba(0,0,0,0.8);">
              ${safeIcao ? `${safeIcao} ` : ''}${safeName}
            </div>
          </div>`,
      }),
    }).addTo(group);
  });
}

function renderStaticFlightPlanRoute(
  group: L.LayerGroup,
  points: RouteScreenshotPoint[]
): void {
  const latLngs = points.map((p) => [p.lat, p.lng] as [number, number]);

  // Subtle dark casing for contrast over any terrain tile
  L.polyline(latLngs, {
    color: '#09090b',
    weight: 7,
    opacity: 0.78,
    lineJoin: 'round',
    lineCap: 'round',
    interactive: false,
  }).addTo(group);

  // Main route line
  L.polyline(latLngs, {
    color: '#f59e0b',
    weight: 3.5,
    opacity: 0.96,
    lineJoin: 'round',
    lineCap: 'round',
    interactive: false,
  }).addTo(group);

  // Numbered waypoint markers
  points.forEach((pt, idx) => {
    const label = (pt.name || '').trim();
    const wpNum = idx + 1;
    const isEnd = idx === 0 || idx === points.length - 1;
    const bg = idx === 0 ? '#10b981' : idx === points.length - 1 ? '#ef4444' : '#f59e0b';
    const textCol = idx === 0 || idx === points.length - 1 ? '#ffffff' : '#09090b';
    const safeLabel = label ? label.replace(/</g, '&lt;').slice(0, 18) : '';

    L.marker([pt.lat, pt.lng], {
      interactive: false,
      zIndexOffset: isEnd ? 800 : 600,
      icon: L.divIcon({
        className: 'bg-transparent border-0',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;">
            <div style="width:24px;height:24px;border-radius:9999px;background:${bg};color:${textCol};border:2px solid #09090b;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:800;box-shadow:0 2px 6px rgba(0,0,0,0.75);">
              ${wpNum}
            </div>
            ${
              safeLabel
                ? `<span style="position:absolute;left:30px;top:50%;transform:translateY(-50%);background:rgba(12,10,9,0.88);color:#f5f5f4;border:1px solid rgba(255,255,255,0.22);border-radius:4px;padding:1px 5px;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.65);">${safeLabel}</span>`
                : ''
            }
          </div>`,
      }),
    }).addTo(group);
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function formatBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): string {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  let brng = (Math.atan2(y, x) * 180) / Math.PI;
  brng = (brng + 360) % 360;
  return `${Math.round(brng).toString().padStart(3, '0')}°`;
}

interface PlannedChunk {
  id: string;
  label: string;
  shortTitle: string;
  fileNameSuffix: string;
  startIndex: number;
  endIndex: number;
  points: RouteScreenshotPoint[];
  padding: [number, number];
  maxZoom: number;
}

function loadImageElement(src?: string | null): Promise<HTMLImageElement | null> {
  if (!src || !src.trim()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function composeKneeboardPageCanvas(params: {
  mapCanvas: HTMLCanvasElement;
  plan: FlightPlanDetail;
  theatreName: string;
  chunk: PlannedChunk;
  chunkNumber: number;
  totalChunks: number;
  totalRouteDistNm: number;
  unit: 'nm' | 'km';
  theme: 'light' | 'dark';
  logoImg?: HTMLImageElement | null;
  squadronLogoImg?: HTMLImageElement | null;
}): HTMLCanvasElement {
  const {
    mapCanvas,
    plan,
    theatreName,
    chunk,
    chunkNumber,
    totalChunks,
    totalRouteDistNm,
    unit,
    theme,
    logoImg = null,
    squadronLogoImg = null,
  } = params;

  const isDark = theme === 'dark';
  const bg = isDark ? '#0c0a09' : '#f8fafc';
  const panelBg = isDark ? '#181614' : '#ffffff';
  const border = isDark ? '#3a3530' : '#cbd5e1';
  const textPrimary = isDark ? '#f5f5f4' : '#0f172a';
  const textMuted = isDark ? '#a8a29e' : '#475569';
  const accent = '#f59e0b';
  const accentText = isDark ? '#fbbf24' : '#b45309';

  const page = document.createElement('canvas');
  page.width = KNEEBOARD_WIDTH * KNEEBOARD_PIXEL_RATIO;
  page.height = KNEEBOARD_HEIGHT * KNEEBOARD_PIXEL_RATIO;
  const ctx = page.getContext('2d')!;
  ctx.scale(KNEEBOARD_PIXEL_RATIO, KNEEBOARD_PIXEL_RATIO);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, KNEEBOARD_WIDTH, KNEEBOARD_HEIGHT);

  // Header panel (matching KneeboardHeader in KneeboardChrome.tsx)
  ctx.fillStyle = panelBg;
  ctx.fillRect(0, 0, KNEEBOARD_WIDTH, KNEEBOARD_HEADER_HEIGHT);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, KNEEBOARD_WIDTH, 5);
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, KNEEBOARD_HEADER_HEIGHT);
  ctx.lineTo(KNEEBOARD_WIDTH, KNEEBOARD_HEADER_HEIGHT);
  ctx.stroke();

  const headerBodyH = KNEEBOARD_HEADER_HEIGHT - 5;
  const planCode = (plan.identifier || 'FLIGHT PLAN').toUpperCase();
  const callsign = (plan.callsign || plan.name || '').trim();

  // Left: GTFO logo
  let textLeftX = 22;
  if (logoImg && logoImg.naturalHeight > 0) {
    const logoH = 46;
    const logoW = Math.round(logoH * (logoImg.naturalWidth / logoImg.naturalHeight));
    const logoY = 5 + Math.round((headerBodyH - logoH) / 2);
    ctx.drawImage(logoImg, 22, logoY, logoW, logoH);
    textLeftX = 22 + logoW + 14;
  }

  // Right: Outlined pill badge + PLAN ID meta (matches KneeboardHeader)
  const rightEdge = KNEEBOARD_WIDTH - 22;
  const badgeText = `MAP ${chunkNumber} / ${totalChunks}`;
  ctx.font = '700 11px "IBM Plex Mono", Consolas, monospace';
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 22;
  const badgeH = 24;
  const badgeX = rightEdge - badgeW;
  const badgeY = 20;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 6);
  ctx.fillStyle = isDark ? 'rgba(245,158,11,0.18)' : 'rgba(245,158,11,0.13)';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = accentText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2);

  // Meta line directly under pill: "PLAN ID: <planCode>"
  const metaPrefix = 'PLAN ID: ';
  ctx.font = '600 10px "IBM Plex Mono", Consolas, monospace';
  const prefixW = ctx.measureText(metaPrefix).width;
  ctx.font = '700 10px "IBM Plex Mono", Consolas, monospace';
  const codeW = ctx.measureText(planCode).width;
  const metaW = prefixW + codeW;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '600 10px "IBM Plex Mono", Consolas, monospace';
  ctx.fillStyle = textMuted;
  ctx.fillText(metaPrefix, rightEdge - metaW, 51);
  ctx.font = '700 10px "IBM Plex Mono", Consolas, monospace';
  ctx.fillStyle = textPrimary;
  ctx.fillText(planCode, rightEdge - codeW, 51);

  let textMaxRightX = rightEdge - Math.max(badgeW, metaW);

  // Squadron patch placed left of right badge block (matches KneeboardHeader)
  if (squadronLogoImg && squadronLogoImg.naturalWidth > 0 && squadronLogoImg.naturalHeight > 0) {
    const scale = Math.min(54 / squadronLogoImg.naturalWidth, 46 / squadronLogoImg.naturalHeight);
    const sqW = Math.round(squadronLogoImg.naturalWidth * scale);
    const sqH = Math.round(squadronLogoImg.naturalHeight * scale);
    const sqX = textMaxRightX - 14 - sqW;
    const sqY = 5 + Math.round((headerBodyH - sqH) / 2);
    ctx.save();
    drawRoundedRect(ctx, sqX, sqY, sqW, sqH, 4);
    ctx.clip();
    ctx.drawImage(squadronLogoImg, sqX, sqY, sqW, sqH);
    ctx.restore();
    textMaxRightX = sqX;
  }

  // Center: clipped title & pipe-separated mono subtitle
  const clipW = Math.max(40, textMaxRightX - 12 - textLeftX);
  ctx.save();
  ctx.beginPath();
  ctx.rect(textLeftX, 5, clipW, headerBodyH);
  ctx.clip();

  const titleText = `${chunk.shortTitle} · ${callsign || planCode}`.toUpperCase();
  ctx.fillStyle = textPrimary;
  ctx.font = '700 20px "IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(titleText, textLeftX, 22);

  const subParts = [
    theatreName ? `THEATRE: ${theatreName.toUpperCase()}` : '',
    plan.airframe?.name ? `AIRFRAME: ${plan.airframe.name.toUpperCase()}` : '',
    `PLAN ID: ${planCode}`,
  ].filter(Boolean);
  ctx.fillStyle = textMuted;
  ctx.font = '600 11px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText(subParts.join('  |  '), textLeftX, 50);
  ctx.restore();

  // Map image area (cover/fit cleanly inside the map frame)
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, KNEEBOARD_HEADER_HEIGHT, KNEEBOARD_WIDTH, KNEEBOARD_MAP_HEIGHT);
  ctx.drawImage(
    mapCanvas,
    0,
    KNEEBOARD_HEADER_HEIGHT,
    KNEEBOARD_WIDTH,
    KNEEBOARD_MAP_HEIGHT
  );

  // Divider line below map
  const footerY = KNEEBOARD_HEADER_HEIGHT + KNEEBOARD_MAP_HEIGHT;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, footerY);
  ctx.lineTo(KNEEBOARD_WIDTH, footerY);
  ctx.stroke();

  // Footer summary panel
  ctx.fillStyle = panelBg;
  ctx.fillRect(0, footerY, KNEEBOARD_WIDTH, KNEEBOARD_FOOTER_HEIGHT);

  const isKm = unit === 'km';
  const fmtDist = (nm: number) =>
    isKm ? `${(nm * 1.852).toFixed(1)} km` : `${nm.toFixed(1)} nm`;

  let chunkDistNm = 0;
  for (let i = 0; i < chunk.points.length - 1; i++) {
    chunkDistNm += calculateDistanceNm(
      chunk.points[i].lat,
      chunk.points[i].lng,
      chunk.points[i + 1].lat,
      chunk.points[i + 1].lng
    );
  }

  ctx.textBaseline = 'top';
  ctx.fillStyle = accentText;
  ctx.font = '700 13px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText('ROUTE SUMMARY', 24, footerY + 14);

  ctx.textAlign = 'right';
  ctx.fillStyle = textMuted;
  ctx.font = '600 12px "IBM Plex Mono", Consolas, monospace';
  const summaryRight =
    chunk.id === 'overview'
      ? `${chunk.points.length} WAYPOINTS  •  TOTAL ${fmtDist(totalRouteDistNm)}`
      : `SECTION ${fmtDist(chunkDistNm)}  •  FULL ROUTE ${fmtDist(totalRouteDistNm)}`;
  ctx.fillText(summaryRight, KNEEBOARD_WIDTH - 24, footerY + 14);
  ctx.textAlign = 'left';

  // Route leg grid (up to 8 visible waypoints/legs cleanly formatted in 2 columns)
  const displayPts = chunk.points;
  const maxRows = 5;
  const colCount = displayPts.length > maxRows ? 2 : 1;
  const colWidth = colCount === 2 ? (KNEEBOARD_WIDTH - 64) / 2 : KNEEBOARD_WIDTH - 48;
  const rowStartY = footerY + 42;
  const rowHeight = 31;
  const maxItems = Math.min(displayPts.length, maxRows * 2);

  for (let i = 0; i < maxItems; i++) {
    const pt = displayPts[i];
    const col = colCount === 2 && i >= maxRows ? 1 : 0;
    const row = colCount === 2 && i >= maxRows ? i - maxRows : i;
    const x = 24 + col * (colWidth + 16);
    const y = rowStartY + row * rowHeight;

    // Subtle zebra bar
    drawRoundedRect(ctx, x, y, colWidth, 26, 4);
    ctx.fillStyle =
      i % 2 === 0
        ? isDark
          ? 'rgba(255,255,255,0.04)'
          : 'rgba(15,23,42,0.04)'
        : 'transparent';
    ctx.fill();

    // WP number chip
    const wpNum = chunk.startIndex + i + 1;
    const isStart = chunk.startIndex + i === 0;
    const isEnd = chunk.startIndex + i === plan.route_points.length - 1;
    const chipBg = isStart ? '#10b981' : isEnd ? '#ef4444' : '#f59e0b';
    const chipText = isStart || isEnd ? '#ffffff' : '#09090b';

    drawRoundedRect(ctx, x + 4, y + 3, 28, 20, 4);
    ctx.fillStyle = chipBg;
    ctx.fill();
    ctx.fillStyle = chipText;
    ctx.font = '700 11px "IBM Plex Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(wpNum), x + 18, y + 13);
    ctx.textAlign = 'left';

    // Waypoint name
    const wpName = (pt.name || `WP${wpNum}`).trim().slice(0, colCount === 2 ? 20 : 38);
    ctx.fillStyle = textPrimary;
    ctx.font = '600 12px "IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillText(wpName, x + 40, y + 13);

    // Right-side leg info (bearing + distance to next, + alt if available)
    const rightParts: string[] = [];
    if (pt.alt !== undefined && pt.alt !== null && String(pt.alt).trim() !== '' && Number(pt.alt) > 0) {
      rightParts.push(`${Math.round(Number(pt.alt)).toLocaleString()}ft`);
    }
    if (i < displayPts.length - 1) {
      const next = displayPts[i + 1];
      const legNm = calculateDistanceNm(pt.lat, pt.lng, next.lat, next.lng);
      const brg = formatBearingDeg(pt.lat, pt.lng, next.lat, next.lng);
      rightParts.push(`→ ${brg} / ${fmtDist(legNm)}`);
    } else if (chunk.id === 'overview' || isEnd) {
      rightParts.push('TERMINUS');
    }

    if (rightParts.length > 0) {
      ctx.fillStyle = textMuted;
      ctx.font = '600 11px "IBM Plex Mono", Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(rightParts.join('  '), x + colWidth - 8, y + 13);
      ctx.textAlign = 'left';
    }
  }

  if (displayPts.length > maxItems) {
    ctx.fillStyle = textMuted;
    ctx.font = 'italic 11px "IBM Plex Sans", system-ui, sans-serif';
    ctx.fillText(
      `+${displayPts.length - maxItems} more waypoint(s) shown on detail map pages`,
      24,
      KNEEBOARD_HEIGHT - 22
    );
  }

  return page;
}

/**
 * Capture portrait A4 kneeboard route map pages using a hidden offscreen Leaflet map
 * so the user's live map never pans or flickers. Each page includes a route header,
 * map viewport (with tactical markings, threats, bullseyes, airbases), and a route summary.
 */
export async function captureKneeboardRoutePages(
  options: KneeboardRouteCaptureOptions
): Promise<RouteScreenshotChunk[]> {
  const {
    plan,
    mapData,
    activeTileName,
    selectedMissionId = null,
    selectedSortieId = null,
    polygonGroupStates = {},
    unit = 'nm',
    theme = 'light',
    pointsPerChunk = 3,
    showAirbasesBlue = true,
    showAirbasesRed = true,
    showAirbasesNeutral = false,
    showThreats = true,
    showSupportAssets = true,
    showFrontLine = true,
    showMissions = true,
    showBullseye = true,
    showMarkings = true,
    showContourShading = true,
    logoBase64 = null,
    squadronLogoBase64 = null,
    onProgress,
  } = options;

  const [logoImg, squadronLogoImg] = await Promise.all([
    loadImageElement(logoBase64),
    loadImageElement(squadronLogoBase64),
  ]);

  const validPoints: RouteScreenshotPoint[] = (plan.route_points || [])
    .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
    .map((p) => ({
      lat: Number(p.lat),
      lng: Number(p.lng),
      name: p.name ?? null,
      alt: (p as any).alt ?? (p as any).altitude ?? null,
      speed: (p as any).speed ?? null,
    }));

  if (validPoints.length < 2) {
    throw new Error('At least 2 valid route waypoints are required to capture route screenshots.');
  }

  let totalRouteDistNm = 0;
  for (let i = 0; i < validPoints.length - 1; i++) {
    totalRouteDistNm += calculateDistanceNm(
      validPoints[i].lat,
      validPoints[i].lng,
      validPoints[i + 1].lat,
      validPoints[i + 1].lng
    );
  }

  const chunkSize = Math.max(2, Math.min(pointsPerChunk, 5));
  const step = Math.max(1, chunkSize - 1);

  const chunks: PlannedChunk[] = [
    {
      id: 'overview',
      label: 'Full Route Overview',
      shortTitle: 'FULL ROUTE OVERVIEW',
      fileNameSuffix: 'MAP-00-OVERVIEW',
      startIndex: 0,
      endIndex: validPoints.length - 1,
      points: validPoints,
      padding: [80, 80],
      maxZoom: 10,
    },
  ];

  // Add tighter overlapping leg-group detail pages only when segments actually split the route
  if (validPoints.length > chunkSize) {
    let idx = 1;
    for (let start = 0; start < validPoints.length - 1; start += step) {
      const end = Math.min(validPoints.length - 1, start + chunkSize - 1);
      const slice = validPoints.slice(start, end + 1);
      if (slice.length < 2) break;

      const startLabel = `WP${start + 1}`;
      const endLabel = `WP${end + 1}`;
      const startSeg = sanitizeFileSegment(slice[0].name || startLabel);
      const endSeg = sanitizeFileSegment(slice[slice.length - 1].name || endLabel);

      chunks.push({
        id: `chunk-${idx}`,
        label: `${startLabel} → ${endLabel}`,
        shortTitle: `ROUTE SEGMENT: ${startLabel} → ${endLabel}`,
        fileNameSuffix: `MAP-${String(idx).padStart(2, '0')}-${startSeg || startLabel}-TO-${endSeg || endLabel}`,
        startIndex: start,
        endIndex: end,
        points: slice,
        padding: [50, 50],
        maxZoom: 13,
      });

      idx += 1;
      if (end >= validPoints.length - 1) break;
    }
  }

  // Mount hidden offscreen Leaflet map at exact map viewport dimensions
  const container = document.createElement('div');
  container.className = 'campaign-map-canvas';
  container.style.cssText = `
    position: fixed;
    left: -99999px;
    top: 0;
    width: ${KNEEBOARD_WIDTH}px;
    height: ${KNEEBOARD_MAP_HEIGHT}px;
    background: #09090b;
    overflow: hidden;
    pointer-events: none;
    z-index: -1;
  `;
  document.body.appendChild(container);

  const offscreenMap = L.map(container, {
    zoomControl: false,
    attributionControl: false,
    fadeAnimation: false,
    zoomAnimation: false,
    markerZoomAnimation: false,
    inertia: false,
  });

  const results: RouteScreenshotChunk[] = [];
  const total = chunks.length;

  try {
    const header = mapData.campaign;
    const builtTiles = createDcsTileLayers(
      header.theatre,
      header.theatreDcsName,
      header.bounds
    );
    const chosenTile =
      activeTileName && builtTiles.layers[activeTileName]
        ? activeTileName
        : builtTiles.defaultName;
    if (builtTiles.layers[chosenTile]) {
      builtTiles.layers[chosenTile].addTo(offscreenMap);
    }

    if (showContourShading) {
      const hillshade = createGtfoHillshadeLayer(
        offscreenMap,
        header.theatre,
        header.theatreDcsName,
        header.bounds
      );
      if (hillshade) {
        hillshade.addTo(offscreenMap);
      }
    }

    // 1. Airspace polygons, corridors, enemy territory
    if (mapData.polygonGroups?.length) {
      const polyGroup = L.layerGroup().addTo(offscreenMap);
      renderPolygonGroupsLayer(polyGroup, mapData.polygonGroups, polygonGroupStates);
    }

    // 2. FLOT (Forward Line of Own Troops)
    if (showFrontLine && mapData.frontLine?.length) {
      const flotGroup = L.layerGroup().addTo(offscreenMap);
      renderFrontLineLayer(flotGroup, mapData.frontLine);
    }

    // 3. Mission AORs & Objectives
    if (showMissions && mapData.missions?.length) {
      const missionGroup = L.layerGroup().addTo(offscreenMap);
      renderMissionsLayer(offscreenMap, missionGroup, mapData.missions, unit, () => {});
    }

    // 4. Threats (friendly & enemy SAMs, AAA, radars)
    if (showThreats && mapData.threats?.length) {
      const threatGroup = L.layerGroup().addTo(offscreenMap);
      renderThreatsLayer(
        threatGroup,
        mapData.threats,
        mapData.threatTypes || [],
        mapData.samSystems || [],
        false
      );
    }

    // 5. Support Assets (CAP tracks, AWACS, tankers, friendly orbits)
    if (showSupportAssets && mapData.supportAssets?.length) {
      const supportGroup = L.layerGroup().addTo(offscreenMap);
      renderSupportAssetsLayer(
        supportGroup,
        mapData.supportAssets,
        mapData.supportAssetTypes || [],
        mapData.samSystems || [],
        unit,
        false
      );
    }

    // 6. Airbases (explicit static SVG + solid colors + high z-index so html2canvas always renders them)
    if (mapData.airbases?.length) {
      const abGroup = L.layerGroup().addTo(offscreenMap);
      renderStaticAirbases(abGroup, mapData.airbases, plan);
    }

    // 7. Bullseyes
    if (showBullseye && mapData.bullseyes?.length) {
      const beGroup = L.layerGroup().addTo(offscreenMap);
      renderBullseyesLayer(beGroup, mapData.bullseyes);
    }

    // 8. Tactical markings (shapes, icons, labels) filtered to active sortie/mission
    if (showMarkings && mapData.tacticalMarkings?.length) {
      const visibleMarkings = mapData.tacticalMarkings.filter((m) =>
        isMarkingVisibleForSortie(m, selectedMissionId, selectedSortieId)
      );
      if (visibleMarkings.length > 0) {
        const markingGroup = L.layerGroup().addTo(offscreenMap);
        renderTacticalMarkingsLayer(markingGroup, visibleMarkings, selectedSortieId);
        renderStaticTacticalMarkings(
          markingGroup,
          visibleMarkings,
          selectedMissionId,
          selectedSortieId
        );
      }
    }

    const routeGroup = L.layerGroup().addTo(offscreenMap);
    renderStaticFlightPlanRoute(routeGroup, validPoints);

    offscreenMap.invalidateSize(false);

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      onProgress?.(i + 1, total, chunk.label);

      const bounds = L.latLngBounds(
        chunk.points.map((p) => [p.lat, p.lng] as [number, number])
      );

      offscreenMap.fitBounds(bounds, {
        padding: chunk.padding,
        maxZoom: chunk.maxZoom,
        animate: false,
      });

      await waitForMapTiles(offscreenMap, 2200);
      await nextFrames(2);
      await new Promise((r) => setTimeout(r, 150));

      const mapCanvas = await captureMapElement(container, { scale: KNEEBOARD_PIXEL_RATIO });
      const kneeboardCanvas = composeKneeboardPageCanvas({
        mapCanvas,
        plan,
        theatreName: header.theatre || '',
        chunk,
        chunkNumber: i + 1,
        totalChunks: total,
        totalRouteDistNm,
        unit,
        theme,
        logoImg,
        squadronLogoImg,
      });

      const bytes = await canvasToPngBytes(kneeboardCanvas);

      // Build lightweight thumbnail preview for the export modal
      const thumbCanvas = document.createElement('canvas');
      const targetW = 240;
      const ratio = kneeboardCanvas.width > 0 ? targetW / kneeboardCanvas.width : 1;
      thumbCanvas.width = targetW;
      thumbCanvas.height = Math.max(1, Math.round(kneeboardCanvas.height * ratio));
      const tCtx = thumbCanvas.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(kneeboardCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      }

      results.push({
        id: chunk.id,
        label: chunk.label,
        fileNameSuffix: chunk.fileNameSuffix,
        bytes,
        dataUrl: thumbCanvas.toDataURL('image/jpeg', 0.82),
        width: kneeboardCanvas.width,
        height: kneeboardCanvas.height,
      });
    }
  } finally {
    offscreenMap.remove();
    container.remove();
  }

  return results;
}
