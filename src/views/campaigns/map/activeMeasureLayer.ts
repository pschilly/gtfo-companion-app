import L from 'leaflet';
import { MeasurePoint } from './MeasureToolDrawer';
import {
  calculateBearingDegrees,
  calculateDistanceNm,
  formatDurationSeconds,
  getMagneticDeclination,
  trueToMagnetic,
} from './geodesy';

export interface ActiveMeasureSyncParams {
  points: MeasurePoint[];
  isOpen: boolean;
  unit: 'nm' | 'km';
  speedInput: string;
  campaignDate?: string | null;
  theatreDeclination?: number | null;
}

export interface ActiveMeasureCallbacks {
  onChangePoints: (points: MeasurePoint[]) => void;
  onDeletePoint: (index: number) => void;
  onInsertPoint: (index: number, lat: number, lng: number) => void;
}

/**
 * Imperative Leaflet layer controller for the campaign/training map Ruler & Bearing tool.
 * Manages 60fps draggable vertex markers, clickable leg spines for midpoint insertion,
 * and dynamic distance/bearing/ETE midpoint badges without tearing down markers during drag.
 */
export class ActiveMeasureLayerController {
  private map: L.Map;
  private linesGroup: L.LayerGroup;
  private markersGroup: L.LayerGroup;
  private callbacks: ActiveMeasureCallbacks;
  private workingPoints: MeasurePoint[] = [];
  private lastSyncParams: ActiveMeasureSyncParams | null = null;
  private isDragging = false;
  private dragRafId: number | null = null;
  private lastInteractionTime = 0;

  constructor(map: L.Map, rootGroup: L.LayerGroup, callbacks: ActiveMeasureCallbacks) {
    this.map = map;
    this.callbacks = callbacks;
    this.linesGroup = L.layerGroup().addTo(rootGroup);
    this.markersGroup = L.layerGroup().addTo(rootGroup);
  }

  public sync(params: ActiveMeasureSyncParams): void {
    this.lastSyncParams = params;
    if (this.isDragging) {
      return;
    }
    this.workingPoints = params.points.map((p) => ({ ...p }));
    this.drawLinesOnly();
    this.rebuildMarkers();
  }

  public wasInteractedRecently(): boolean {
    return this.isDragging || Date.now() - this.lastInteractionTime < 350;
  }

  public clear(): void {
    if (this.dragRafId !== null) {
      window.cancelAnimationFrame(this.dragRafId);
      this.dragRafId = null;
    }
    this.isDragging = false;
    this.workingPoints = [];
    this.linesGroup.clearLayers();
    this.markersGroup.clearLayers();
  }

  private drawLinesOnly(): void {
    this.linesGroup.clearLayers();
    const params = this.lastSyncParams;
    if (!params || this.workingPoints.length < 2) {
      return;
    }

    const coords: [number, number][] = this.workingPoints.map((p) => [p.lat, p.lng]);

    const casing = L.polyline(coords, {
      color: '#0c0a09',
      weight: 6,
      opacity: 0.72,
      interactive: false,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(this.linesGroup);
    (casing as any)._isMeasureLine = true;

    const polyline = L.polyline(coords, {
      color: '#fbbf24',
      weight: 3,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
      className: 'measure-route-line cursor-pointer',
    }).addTo(this.linesGroup);
    (polyline as any)._isMeasureLine = true;

    const spine = L.polyline(coords, {
      color: '#fbbf24',
      weight: 18,
      opacity: 0,
      className: 'measure-route-line cursor-pointer',
    }).addTo(this.linesGroup);
    (spine as any)._isMeasureLine = true;
    (spine as any)._isSpine = true;

    const handleLineClick = (e: L.LeafletMouseEvent) => {
      this.lastInteractionTime = Date.now();
      L.DomEvent.stopPropagation(e);
      if (e.originalEvent) {
        e.originalEvent.stopPropagation();
      }
      if (!this.lastSyncParams?.isOpen || this.workingPoints.length < 2) {
        return;
      }

      const clickPt = this.map.latLngToLayerPoint(e.latlng);
      let minDist = Infinity;
      let insertIdx = 1;
      for (let i = 0; i < this.workingPoints.length - 1; i++) {
        const p1 = this.workingPoints[i];
        const p2 = this.workingPoints[i + 1];
        const dist = L.LineUtil.pointToSegmentDistance(
          clickPt,
          this.map.latLngToLayerPoint(L.latLng(p1.lat, p1.lng)),
          this.map.latLngToLayerPoint(L.latLng(p2.lat, p2.lng))
        );
        if (dist < minDist) {
          minDist = dist;
          insertIdx = i + 1;
        }
      }

      this.callbacks.onInsertPoint(
        insertIdx,
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6))
      );
    };

    polyline.on('click', handleLineClick);
    spine.on('click', handleLineClick);

    const parsedSpeed = Number(params.speedInput);
    const validSpeed = Number.isFinite(parsedSpeed) && parsedSpeed > 0 ? parsedSpeed : 0;

    for (let i = 0; i < this.workingPoints.length - 1; i++) {
      const p1 = this.workingPoints[i];
      const p2 = this.workingPoints[i + 1];
      const distNm = calculateDistanceNm(p1.lat, p1.lng, p2.lat, p2.lng);
      const legDist = params.unit === 'km' ? distNm * 1.852 : distNm;
      const distLabel =
        params.unit === 'km' ? `${legDist.toFixed(1)} KM` : `${legDist.toFixed(1)} NM`;

      const midLat = (p1.lat + p2.lat) / 2;
      const midLng = (p1.lng + p2.lng) / 2;

      const bearing = calculateBearingDegrees(p1.lat, p1.lng, p2.lat, p2.lng);
      const rawTrue = ((Math.round(bearing) % 360) + 360) % 360;
      const trueStr = String(rawTrue === 0 ? 360 : rawTrue).padStart(3, '0');
      const decl = getMagneticDeclination(
        midLat,
        midLng,
        params.campaignDate,
        params.theatreDeclination
      );
      const rawMag = trueToMagnetic(rawTrue, decl);
      const magStr = String(rawMag === 0 ? 360 : rawMag).padStart(3, '0');

      const legEteHtml =
        validSpeed > 0
          ? `<span class="text-[11px] font-mono font-semibold text-emerald-400 ml-2 pl-2 border-l border-stone-700">${formatDurationSeconds((legDist / validSpeed) * 3600)}</span>`
          : '';

      let rotAngle = (bearing - 90) % 360;
      let isFlipped = false;
      if (rotAngle > 90) {
        rotAngle -= 180;
        isFlipped = true;
      }
      if (rotAngle < -90) {
        rotAngle += 180;
        isFlipped = true;
      }

      const cardClasses = isFlipped
        ? 'relative flex flex-col items-center justify-center bg-[#1c1917]/95 border-y border-r border-amber-400/55 rounded-r-md pr-3.5 pl-3 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.85)] whitespace-nowrap min-w-[126px] -translate-y-8 pointer-events-none'
        : 'relative flex flex-col items-center justify-center bg-[#1c1917]/95 border-y border-l border-amber-400/55 rounded-l-md pl-3.5 pr-3 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.85)] whitespace-nowrap min-w-[126px] -translate-y-8 pointer-events-none';

      const tipHtml = isFlipped
        ? `<div class="absolute right-full top-0 bottom-0 -mr-[1px] w-3.5 h-full pointer-events-none">
             <svg viewBox="0 0 14 40" preserveAspectRatio="none" class="w-3.5 h-full overflow-visible">
               <polygon points="14,0 0,20 14,40" fill="#1c1917" fill-opacity="0.95" />
               <polyline points="14,0 0,20 14,40" fill="none" stroke="#fbbf24" stroke-opacity="0.55" stroke-width="1.2" />
             </svg>
           </div>`
        : `<div class="absolute left-full top-0 bottom-0 -ml-[1px] w-3.5 h-full pointer-events-none">
             <svg viewBox="0 0 14 40" preserveAspectRatio="none" class="w-3.5 h-full overflow-visible">
               <polygon points="0,0 14,20 0,40" fill="#1c1917" fill-opacity="0.95" />
               <polyline points="0,0 14,20 0,40" fill="none" stroke="#fbbf24" stroke-opacity="0.55" stroke-width="1.2" />
             </svg>
           </div>`;

      L.marker([midLat, midLng], {
        interactive: false,
        zIndexOffset: 2500,
        icon: L.divIcon({
          className: 'segment-measure-label',
          iconSize: [220, 100],
          iconAnchor: [110, 50],
          html: `<div style="transform: rotate(${rotAngle.toFixed(1)}deg);" class="relative flex items-center justify-center pointer-events-none">
            <div class="${cardClasses}">
              <div class="flex items-center">
                <span class="text-xs font-bold text-amber-400">${distLabel}</span>
                ${legEteHtml}
              </div>
              <span class="text-[11px] font-mono font-semibold text-stone-200 mt-0.5">
                ${magStr}°M <span class="text-stone-500">/</span> ${trueStr}°T
              </span>
              ${tipHtml}
            </div>
          </div>`,
        }),
      }).addTo(this.linesGroup);
    }
  }

  private rebuildMarkers(): void {
    this.markersGroup.clearLayers();
    const params = this.lastSyncParams;
    if (!params) {
      return;
    }

    const draggable = Boolean(params.isOpen);

    this.workingPoints.forEach((pt, idx) => {
      const icon = L.divIcon({
        className: 'measure-point-marker',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `<div class="w-6 h-6 flex items-center justify-center"><div class="w-5 h-5 rounded-full bg-amber-400 border-2 border-stone-950 text-stone-950 text-[11px] font-mono font-extrabold flex items-center justify-center shadow-[0_0_0_2px_rgba(251,191,36,0.4),0_2px_8px_rgba(0,0,0,0.85)] transition-transform hover:scale-110">${idx + 1}</div></div>`,
      });

      const marker = L.marker([pt.lat, pt.lng], {
        icon,
        draggable,
        zIndexOffset: 2600,
      }).addTo(this.markersGroup);

      (marker as any)._isMeasurePoint = true;

      marker.bindTooltip(
        `PT ${idx + 1}${draggable ? ' • Drag to move • Alt/Right-click to remove' : ''}`,
        {
          direction: 'top',
          offset: [0, -12],
          className: 'gtfo-map-tooltip',
        }
      );

      marker.on('click', (ev: L.LeafletMouseEvent) => {
        this.lastInteractionTime = Date.now();
        L.DomEvent.stopPropagation(ev);
        if (ev.originalEvent) {
          ev.originalEvent.stopPropagation();
        }
        if (draggable && ev.originalEvent?.altKey) {
          ev.originalEvent.preventDefault();
          this.callbacks.onDeletePoint(idx);
        }
      });

      marker.on('contextmenu', (ev: L.LeafletMouseEvent) => {
        if (!draggable) {
          return;
        }
        this.lastInteractionTime = Date.now();
        L.DomEvent.stopPropagation(ev);
        if (ev.originalEvent) {
          ev.originalEvent.preventDefault();
          ev.originalEvent.stopPropagation();
        }
        this.callbacks.onDeletePoint(idx);
      });

      marker.on('dragstart', () => {
        this.isDragging = true;
        this.lastInteractionTime = Date.now();
        marker.closeTooltip();
      });

      marker.on('drag', (ev: L.LeafletEvent) => {
        const pos = (ev.target as L.Marker).getLatLng();
        if (!this.workingPoints[idx]) {
          return;
        }
        this.workingPoints[idx] = {
          ...this.workingPoints[idx],
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        };
        this.drawLinesOnly();

        if (this.dragRafId === null) {
          this.dragRafId = window.requestAnimationFrame(() => {
            this.dragRafId = null;
            this.callbacks.onChangePoints(this.workingPoints.map((p) => ({ ...p })));
          });
        }
      });

      marker.on('dragend', (ev: L.LeafletEvent) => {
        if (this.dragRafId !== null) {
          window.cancelAnimationFrame(this.dragRafId);
          this.dragRafId = null;
        }
        this.isDragging = false;
        this.lastInteractionTime = Date.now();
        const pos = (ev.target as L.Marker).getLatLng();
        if (this.workingPoints[idx]) {
          this.workingPoints[idx] = {
            ...this.workingPoints[idx],
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6)),
          };
        }
        this.drawLinesOnly();
        this.callbacks.onChangePoints(this.workingPoints.map((p) => ({ ...p })));
      });
    });
  }
}
