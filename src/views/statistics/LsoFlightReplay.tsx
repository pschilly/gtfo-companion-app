import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ChartLineUp,
  Compass,
  Gauge,
  MagnifyingGlassPlus,
  Pause,
  Play,
  SquaresFour,
} from '@phosphor-icons/react';
import { LsoReplayConfig } from '../../types';
import { getAircraftSvg } from './passFormatting';

interface LsoFlightReplayProps {
  passId: number;
  config: LsoReplayConfig;
}

type LsoViewMode = 'dual' | 'deck' | 'overhead' | 'profile';

interface LsoPoint {
  x: number;
  y: number;
  alt: number;
  speed: number;
  bank: number;
  phase?: string;
  headingRad?: number;
}

interface LsoSegment {
  phase: string;
  color: string;
  p0: LsoPoint;
  p1: LsoPoint;
  length: number;
  startDist: number;
  endDist: number;
}

interface LsoSampledPoint extends LsoPoint {
  headingRad: number;
  headingDeg: number;
  phase: string;
  color: string;
}

const CARRIER_EXTENT = {
  xMin: -80.46,
  xMax: 262.39,
  yMin: -94.84,
  yMax: 52.26,
  wire3X: 0.0,
  rampX: -69.4,
  wireStations: [-24.4, -12.2, 0.0, 12.2],
};

let cachedCarrierTexture: HTMLImageElement | HTMLCanvasElement | null = null;

export const LsoFlightReplay: React.FC<LsoFlightReplayProps> = React.memo(({ passId, config }) => {
  const [viewMode, setViewMode] = useState<LsoViewMode>('dual');
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);

  const overheadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const deckCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profileCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const overheadCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    key: string;
    scale: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const deckCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    key: string;
    scale: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const profileCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    key: string;
    worldMinX: number;
    worldMaxX: number;
    worldMinAlt: number;
    worldMaxAlt: number;
  } | null>(null);

  const geometryRevRef = useRef(0);
  const carrierTextureRevRef = useRef(cachedCarrierTexture ? 1 : 0);

  const carrierImgRef = useRef<HTMLImageElement | HTMLCanvasElement | null>(cachedCarrierTexture);
  const progressRef = useRef(0);
  const scrubberInputRef = useRef<HTMLInputElement | null>(null);
  const progressLabelRef = useRef<HTMLSpanElement | null>(null);
  const phaseHudRef = useRef<HTMLSpanElement | null>(null);
  const speedHudRef = useRef<HTMLSpanElement | null>(null);
  const altHudRef = useRef<HTMLSpanElement | null>(null);
  const bankHudRef = useRef<HTMLSpanElement | null>(null);
  const speedRef = useRef(1);
  const isPlayingRef = useRef(true);
  const viewModeRef = useRef<LsoViewMode>('dual');
  const lastHudUpdateRef = useRef(0);

  const syncProgressDom = useCallback((value: number) => {
    if (scrubberInputRef.current) {
      scrubberInputRef.current.value = String(value);
    }
    if (progressLabelRef.current) {
      progressLabelRef.current.textContent = `${Math.round(value * 100)}%`;
    }
  }, []);

  const updateTelemetryHudDom = useCallback((sample: LsoSampledPoint, force = false) => {
    const now = performance.now();
    if (!force && isPlayingRef.current && now - lastHudUpdateRef.current < 80) {
      return;
    }
    lastHudUpdateRef.current = now;

    if (phaseHudRef.current) {
      phaseHudRef.current.textContent = sample.phase;
    }
    if (speedHudRef.current) {
      speedHudRef.current.textContent = `${Math.round(sample.speed)} kt`;
    }
    if (altHudRef.current) {
      altHudRef.current.textContent = `${Math.round(sample.alt)} ft`;
    }
    if (bankHudRef.current) {
      const bankVal = Math.round(sample.bank);
      bankHudRef.current.textContent = `${bankVal}°`;
      bankHudRef.current.className = `font-bold tabular-nums ${
        Math.abs(bankVal) > 35 ? 'text-rose-400' : 'text-blue-300'
      }`;
    }
  }, []);

  speedRef.current = speed;
  isPlayingRef.current = isPlaying;
  viewModeRef.current = viewMode;

  const aircraftMeta = useMemo(() => getAircraftSvg(config.aircraft), [config.aircraft]);
  const aircraftPath2D = useMemo(() => {
    if (typeof Path2D !== 'undefined' && aircraftMeta.path) {
      return new Path2D(aircraftMeta.path);
    }
    return null;
  }, [aircraftMeta]);

  const { segments, totalLength } = useMemo(() => {
    const smoothHeadings = (pts: LsoPoint[]) => {
      for (let i = 0; i < pts.length; i++) {
        let h = 0;
        if (i < pts.length - 1) {
          h = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
        } else if (i > 0) {
          h = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
        }
        pts[i].headingRad = h;
      }

      if (pts.length > 2) {
        for (let i = 1; i < pts.length - 1; i++) {
          const prevH = pts[i - 1].headingRad ?? 0;
          const currH = pts[i].headingRad ?? prevH;
          let diff = (currH - prevH) % (2 * Math.PI);
          if (diff > Math.PI) diff -= 2 * Math.PI;
          if (diff < -Math.PI) diff += 2 * Math.PI;
          pts[i].headingRad = prevH + diff * 0.5;
        }
      }
    };

    const segs: LsoSegment[] = [];
    const rawTelemetry = config.telemetry;

    if (rawTelemetry && Array.isArray(rawTelemetry) && rawTelemetry.length > 1) {
      const phaseColorMap: Record<string, string> = {
        INITIAL: '#1f77b4',
        UPWIND: '#58a6ff',
        BREAK: '#17becf',
        DOWNWIND: '#ff7f0e',
        ABEAM: '#ff7f0e',
        BASE: '#bc8cff',
        FINAL: '#2ca02c',
        GROOVE: '#2ca02c',
        LANDING: '#f85149',
        TOUCH_AND_GO: '#e377c2',
        BOLTER: '#dc3545',
        TRANSITION: '#64748b',
      };

      const rawPts: LsoPoint[] = [];
      for (let i = 0; i < rawTelemetry.length; i++) {
        const t = rawTelemetry[i];
        const x = Number(t.rx ?? t.local_x_m ?? 0);
        const y = -Number(t.ry ?? t.local_y_m ?? 0);
        const alt = Math.round(
          Number(
            t.alt_agl_m
              ? t.alt_agl_m * 3.28084
              : t.alt_msl_m
                ? t.alt_msl_m * 3.28084
                : t.alt_agl_ft ?? t.alt_msl_ft ?? 0
          )
        );
        const spd = Number(t.speed_knots ?? t.speed_kts ?? 250);
        const bank = Number(t.bank_deg ?? 0);
        const phase = String(t.section ?? t.leg ?? 'FINAL').toUpperCase();
        rawPts.push({ x, y, alt, speed: spd, bank, phase });
      }

      // Isolate the final Case I recovery pattern (matching the printout scorecard):
      // find the last DOWNWIND/BASE/ABEAM leg, walk back to the preceding BREAK/INITIAL run start,
      // and keep everything through the final landing (including the short gray TRANSITION connector).
      const findFinalPatternStart = (points: LsoPoint[]): number => {
        const patternLegPhases = new Set(['BREAK', 'DOWNWIND', 'ABEAM', 'BASE']);
        let lastLegIdx = -1;
        for (let i = points.length - 1; i >= 0; i--) {
          if (patternLegPhases.has(points[i].phase || '')) {
            lastLegIdx = i;
            break;
          }
        }
        if (lastLegIdx < 0) {
          let firstLead = 0;
          while (firstLead < points.length && points[firstLead].phase === 'TRANSITION') {
            firstLead += 1;
          }
          return firstLead;
        }

        // Walk back from the final pattern leg to the preceding INITIAL run start
        let lastBreakIdx = -1;
        for (let i = lastLegIdx; i >= 0; i--) {
          if (points[i].phase === 'BREAK') {
            lastBreakIdx = i;
            break;
          }
        }
        const searchBackFrom = lastBreakIdx >= 0 ? lastBreakIdx : lastLegIdx;
        let idx = searchBackFrom;
        while (idx > 0 && points[idx - 1].phase === 'BREAK') {
          idx -= 1;
        }
        // Include the immediately preceding INITIAL run (stops at TRANSITION/holding before it)
        if (idx > 0 && points[idx - 1].phase === 'INITIAL') {
          while (idx > 0 && points[idx - 1].phase === 'INITIAL') {
            idx -= 1;
          }
          return idx;
        }

        // Fallback: only trim leading TRANSITION points
        let firstLead = 0;
        while (firstLead < points.length && points[firstLead].phase === 'TRANSITION') {
          firstLead += 1;
        }
        return firstLead;
      };

      const startIdx = findFinalPatternStart(rawPts);
      const pts = rawPts.length - startIdx >= 10 ? rawPts.slice(startIdx) : rawPts;

      smoothHeadings(pts);

      let accumDist = 0;
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const phase = p1.phase || 'FINAL';
        const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);

        segs.push({
          phase,
          color: phaseColorMap[phase] || '#2ca02c',
          p0,
          p1,
          length: segLen,
          startDist: accumDist,
          endDist: accumDist + segLen,
        });
        accumDist += segLen;
      }

      return { segments: segs, totalLength: accumDist };
    }

    const initAlt = Number(config.altitudes?.initial) || 800;
    const dwAlt = Number(config.altitudes?.downwind) || 600;
    const finalAlt = Number(config.altitudes?.final) || 350;
    const initSpeed = Number(config.speeds?.initial) || 300;
    const dwSpeed = Number(config.speeds?.downwind) || 180;
    const finalSpeed = Number(config.speeds?.final) || 135;
    const tdSpeed = Number(config.speeds?.touchdown) || 128;

    const caughtWire = Number(config.wire) || 0;
    const isTrap = (config.passType || 'TRAP').toUpperCase() === 'TRAP';
    const tdX =
      isTrap && caughtWire >= 1 && caughtWire <= CARRIER_EXTENT.wireStations.length
        ? CARRIER_EXTENT.wireStations[caughtWire - 1]
        : Number(config.touchdownDist) || 0.0;
    const tdY = -(Number(config.centerlineDev) || 0.0); // Invert to match telemetry (+Port Up / -Starboard Down)
    const isBolter = (config.passType || '').toUpperCase() === 'BOLTER';

    const pts: LsoPoint[] = [
      { x: -5000, y: -200, alt: initAlt, speed: initSpeed, bank: 0, phase: 'INITIAL' },
      { x: -2000, y: -80, alt: initAlt, speed: initSpeed, bank: 0, phase: 'INITIAL' },
      { x: 0, y: -20, alt: initAlt, speed: initSpeed, bank: 0, phase: 'INITIAL' },
      { x: 1800, y: 0, alt: initAlt, speed: initSpeed * 0.95, bank: 0, phase: 'UPWIND' },
      { x: 2600, y: 700, alt: initAlt * 0.9, speed: initSpeed * 0.8, bank: 55, phase: 'BREAK' },
      { x: 2200, y: 1900, alt: dwAlt, speed: dwSpeed, bank: 45, phase: 'BREAK' },
      { x: 0, y: 2000, alt: dwAlt, speed: dwSpeed, bank: 0, phase: 'DOWNWIND' },
      { x: -2000, y: 1950, alt: dwAlt, speed: dwSpeed * 0.95, bank: 0, phase: 'ABEAM' },
      {
        x: -2600,
        y: 1200,
        alt: (dwAlt + finalAlt) / 2,
        speed: (dwSpeed + finalSpeed) / 2,
        bank: 32,
        phase: 'BASE',
      },
      { x: -2200, y: 200, alt: finalAlt, speed: finalSpeed, bank: 15, phase: 'FINAL' },
      { x: -1400, y: 30, alt: 240, speed: finalSpeed, bank: 4, phase: 'FINAL' },
      { x: -600, y: 5, alt: 120, speed: finalSpeed, bank: 0, phase: 'FINAL' },
      { x: -70, y: 0, alt: 25, speed: finalSpeed, bank: 0, phase: 'FINAL' },
      { x: tdX, y: tdY, alt: 0, speed: tdSpeed, bank: 0, phase: 'LANDING' },
      {
        x: isBolter ? 220 : Math.min(120, tdX + 60),
        y: tdY,
        alt: 0,
        speed: isBolter ? tdSpeed * 1.2 : 0,
        bank: 0,
        phase: isBolter ? 'BOLTER' : 'LANDING',
      },
    ];

    smoothHeadings(pts);

    const colors: Record<string, string> = {
      INITIAL: '#1f77b4',
      UPWIND: '#58a6ff',
      BREAK: '#17becf',
      DOWNWIND: '#ff7f0e',
      ABEAM: '#ff7f0e',
      BASE: '#bc8cff',
      FINAL: '#2ca02c',
      LANDING: '#f85149',
      BOLTER: '#dc3545',
    };

    let accum = 0;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const phase = p1.phase || 'FINAL';

      segs.push({
        phase,
        color: colors[phase] || '#2ca02c',
        p0,
        p1,
        length: segLen,
        startDist: accum,
        endDist: accum + segLen,
      });
      accum += segLen;
    }

    return { segments: segs, totalLength: accum };
  }, [config]);

  const samplePoint = useCallback(
    (dist: number): LsoSampledPoint | null => {
      if (!segments || segments.length === 0) return null;
      if (dist <= 0) {
        const p0 = segments[0].p0;
        const p1 = segments[0].p1;
        const h = p0.headingRad ?? Math.atan2(p1.y - p0.y, p1.x - p0.x);
        return {
          ...p0,
          headingRad: h,
          headingDeg: (h * 180) / Math.PI,
          phase: segments[0].phase,
          color: segments[0].color,
        };
      }
      if (dist >= totalLength) {
        const last = segments[segments.length - 1];
        const h = last.p1.headingRad ?? Math.atan2(last.p1.y - last.p0.y, last.p1.x - last.p0.x);
        return {
          ...last.p1,
          headingRad: h,
          headingDeg: (h * 180) / Math.PI,
          phase: last.phase,
          color: last.color,
        };
      }

      let low = 0;
      let high = segments.length - 1;
      let targetSeg = segments[high];

      while (low <= high) {
        const mid = (low + high) >> 1;
        const seg = segments[mid];
        if (dist < seg.startDist) {
          high = mid - 1;
        } else if (dist > seg.endDist) {
          low = mid + 1;
        } else {
          targetSeg = seg;
          break;
        }
      }

      const segLen = targetSeg.length || 1;
      const t = Math.max(0, Math.min(1, (dist - targetSeg.startDist) / segLen));
      const p0 = targetSeg.p0;
      const p1 = targetSeg.p1;

      const h0 = p0.headingRad ?? Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const h1 = p1.headingRad ?? h0;
      let diff = (h1 - h0) % (2 * Math.PI);
      if (diff > Math.PI) diff -= 2 * Math.PI;
      if (diff < -Math.PI) diff += 2 * Math.PI;
      const headingRad = h0 + diff * t;

      return {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
        alt: p0.alt + (p1.alt - p0.alt) * t,
        speed: p0.speed + (p1.speed - p0.speed) * t,
        bank: p0.bank + (p1.bank - p0.bank) * t,
        headingRad,
        headingDeg: (headingRad * 180) / Math.PI,
        phase: targetSeg.phase,
        color: targetSeg.color,
      };
    },
    [segments, totalLength]
  );

  const { overheadBounds, overheadSamples, deckTrack, groovePts } = useMemo(() => {
    let worldMinX = -5500;
    let worldMaxX = 2600;
    let worldMinY = -800;
    let worldMaxY = 2400;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      worldMinX = Math.min(worldMinX, seg.p0.x - 400, seg.p1.x - 400);
      worldMaxX = Math.max(worldMaxX, seg.p0.x + 300, seg.p1.x + 300);
      worldMinY = Math.min(worldMinY, seg.p0.y - 250, seg.p1.y - 250);
      worldMaxY = Math.max(worldMaxY, seg.p0.y + 250, seg.p1.y + 250);
    }

    worldMinX = Math.min(worldMinX, -5500);
    worldMaxX = Math.max(worldMaxX, 2600);

    const numOverheadDots = 280;
    const ohSamples: Array<{ x: number; y: number; color: string }> = [];
    for (let i = 0; i <= numOverheadDots; i++) {
      const pt = samplePoint((i / numOverheadDots) * totalLength);
      if (pt) {
        ohSamples.push({ x: pt.x, y: pt.y, color: pt.color });
      }
    }

    const finalPhases = new Set(['FINAL', 'GROOVE', 'LANDING', 'TOUCH_AND_GO', 'BOLTER']);

    // Extract every recorded point on the flight deck/groove directly from segments
    // so long pattern/transit distances never starve the close-up deck track.
    const dTrack: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!finalPhases.has(seg.phase)) continue;
      if (seg.p0.x >= -120.0 && seg.p0.x <= 160.0 && Math.abs(seg.p0.y) <= 30.0) {
        if (
          dTrack.length === 0 ||
          Math.hypot(seg.p0.x - dTrack[dTrack.length - 1].x, seg.p0.y - dTrack[dTrack.length - 1].y) > 0.25
        ) {
          dTrack.push({ x: seg.p0.x, y: seg.p0.y });
        }
      }
      if (i === segments.length - 1 && seg.p1.x >= -120.0 && seg.p1.x <= 160.0 && Math.abs(seg.p1.y) <= 30.0) {
        dTrack.push({ x: seg.p1.x, y: seg.p1.y });
      }
    }

    // Build vertical profile strictly from FINAL/GROOVE approach points to avoid overhead spikes
    const gPts: Array<{ x: number; alt: number }> = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!finalPhases.has(seg.phase)) continue;
      if (seg.p0.x >= -1800 && seg.p0.x <= 20) {
        gPts.push({ x: seg.p0.x, alt: seg.p0.alt });
      }
      if (i === segments.length - 1 && seg.p1.x >= -1800 && seg.p1.x <= 20) {
        gPts.push({ x: seg.p1.x, alt: seg.p1.alt });
      }
    }

    return {
      overheadBounds: { worldMinX, worldMaxX, worldMinY, worldMaxY },
      overheadSamples: ohSamples,
      deckTrack: dTrack,
      groovePts: gPts,
    };
  }, [samplePoint, segments, totalLength]);

  useEffect(() => {
    geometryRevRef.current += 1;
    overheadCacheRef.current = null;
    deckCacheRef.current = null;
    profileCacheRef.current = null;
  }, [overheadBounds, overheadSamples, deckTrack, groovePts]);

  const drawOverheadScope = useCallback(
    (canvas: HTMLCanvasElement, currentSample: LsoSampledPoint | null) => {
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      const caughtWire = Number(config.wire) || 0;
      const isTrap = (config.passType || 'TRAP').toUpperCase() === 'TRAP';
      const tdX =
        isTrap && caughtWire >= 1 && caughtWire <= CARRIER_EXTENT.wireStations.length
          ? CARRIER_EXTENT.wireStations[caughtWire - 1]
          : Number(config.touchdownDist) || 0.0;
      const tdY = -(Number(config.centerlineDev) || 0.0); // Invert to match telemetry (+Port Up / -Starboard Down)
      const cacheKey = `${w}x${h}@${dpr}|g${geometryRevRef.current}|c${carrierTextureRevRef.current}|${tdX}|${tdY}`;

      let cache = overheadCacheRef.current;
      if (!cache || cache.key !== cacheKey) {
        const offCanvas = cache?.canvas ?? document.createElement('canvas');
        offCanvas.width = w;
        offCanvas.height = h;
        const offCtx = offCanvas.getContext('2d');
        if (!offCtx) return;

        offCtx.clearRect(0, 0, w, h);
        offCtx.imageSmoothingEnabled = true;
        offCtx.imageSmoothingQuality = 'high';

        const { worldMinX, worldMaxX, worldMinY, worldMaxY } = overheadBounds;
        const worldW = worldMaxX - worldMinX;
        const worldH = worldMaxY - worldMinY;

        const scale = Math.min(w / worldW, h / worldH) * 0.92;
        const offsetX = (w - worldW * scale) / 2 - worldMinX * scale;
        const offsetY = (h - worldH * scale) / 2 + worldMaxY * scale;

        const toScreen = (wx: number, wy: number) => ({
          x: offsetX + wx * scale,
          y: offsetY - wy * scale,
        });

        offCtx.strokeStyle = 'rgba(30, 58, 100, 0.35)';
        offCtx.lineWidth = 1 * dpr;
        offCtx.setLineDash([4 * dpr, 6 * dpr]);

        const gridTicksX: number[] = [];
        for (let gx = -7000; gx <= 3000; gx += 1000) {
          if (gx >= worldMinX + 150 && gx <= worldMaxX - 150) {
            gridTicksX.push(gx);
          }
        }
        offCtx.font = `bold ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        offCtx.fillStyle = 'rgba(148, 163, 184, 0.7)';
        offCtx.textAlign = 'center';

        let lastTickScreenX = -Infinity;
        const minTickGap = 58 * dpr;
        gridTicksX.forEach((gx) => {
          const topP = toScreen(gx, worldMaxY);
          const botP = toScreen(gx, worldMinY);
          offCtx.beginPath();
          offCtx.moveTo(topP.x, topP.y);
          offCtx.lineTo(botP.x, botP.y);
          offCtx.stroke();
          if (topP.x - lastTickScreenX >= minTickGap) {
            offCtx.fillText(`${gx}m`, topP.x, h - 10 * dpr);
            lastTickScreenX = topP.x;
          }
        });

        const coneAstern = Math.max(worldMinX + 400, -2800);
        const pCone0 = toScreen(0, 0);
        const pCone1 = toScreen(coneAstern, 130);
        const pCone2 = toScreen(coneAstern, -130);
        offCtx.fillStyle = 'rgba(35, 134, 54, 0.09)';
        offCtx.beginPath();
        offCtx.moveTo(pCone0.x, pCone0.y);
        offCtx.lineTo(pCone1.x, pCone1.y);
        offCtx.lineTo(pCone2.x, pCone2.y);
        offCtx.closePath();
        offCtx.fill();

        const pWakeStart = toScreen(CARRIER_EXTENT.rampX, 0);
        const pWakeEnd = toScreen(CARRIER_EXTENT.rampX - 1600, 0);
        offCtx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
        offCtx.lineWidth = 2.5 * dpr;
        offCtx.setLineDash([6 * dpr, 6 * dpr]);
        offCtx.beginPath();
        offCtx.moveTo(pWakeStart.x, pWakeStart.y);
        offCtx.lineTo(pWakeEnd.x, pWakeEnd.y);
        offCtx.stroke();
        offCtx.setLineDash([]);

        offCtx.strokeStyle = 'rgba(240, 136, 62, 0.5)';
        offCtx.lineWidth = 1.2 * dpr;
        offCtx.setLineDash([8 * dpr, 6 * dpr]);
        const pExt0 = toScreen(worldMinX + 150, 0);
        const pExt1 = toScreen(800, 0);
        offCtx.beginPath();
        offCtx.moveTo(pExt0.x, pExt0.y);
        offCtx.lineTo(pExt1.x, pExt1.y);
        offCtx.stroke();
        offCtx.setLineDash([]);

        if (carrierImgRef.current) {
          const ext = CARRIER_EXTENT;
          const pTopLeft = toScreen(ext.xMin, ext.yMax);
          const imgW = (ext.xMax - ext.xMin) * scale;
          const imgH = (ext.yMax - ext.yMin) * scale;
          offCtx.drawImage(carrierImgRef.current, pTopLeft.x, pTopLeft.y, imgW, imgH);
        } else {
          const pRamp = toScreen(CARRIER_EXTENT.rampX, -11);
          const pBow = toScreen(CARRIER_EXTENT.rampX + 300, 11);
          offCtx.fillStyle = '#161b22';
          offCtx.strokeStyle = '#484f58';
          offCtx.lineWidth = 1.5 * dpr;
          offCtx.fillRect(pRamp.x, pBow.y, pBow.x - pRamp.x, pRamp.y - pBow.y);
          offCtx.strokeRect(pRamp.x, pBow.y, pBow.x - pRamp.x, pRamp.y - pBow.y);
        }

        const dotR = 1.8 * dpr;
        for (let i = 0; i < overheadSamples.length; i++) {
          const pt = overheadSamples[i];
          const sp = toScreen(pt.x, pt.y);
          offCtx.fillStyle = pt.color;
          offCtx.beginPath();
          offCtx.arc(sp.x, sp.y, dotR, 0, Math.PI * 2);
          offCtx.fill();
        }

        const pTd = toScreen(tdX, tdY);
        offCtx.strokeStyle = '#ffffff';
        offCtx.lineWidth = 2 * dpr;
        const sz = 6 * dpr;
        offCtx.beginPath();
        offCtx.moveTo(pTd.x - sz, pTd.y - sz);
        offCtx.lineTo(pTd.x + sz, pTd.y + sz);
        offCtx.moveTo(pTd.x + sz, pTd.y - sz);
        offCtx.lineTo(pTd.x - sz, pTd.y + sz);
        offCtx.stroke();

        cache = { canvas: offCanvas, key: cacheKey, scale, offsetX, offsetY };
        overheadCacheRef.current = cache;
      }

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(cache.canvas, 0, 0);

      if (currentSample) {
        const acX = cache.offsetX + currentSample.x * cache.scale;
        const acY = cache.offsetY - currentSample.y * cache.scale;
        ctx.save();
        ctx.translate(acX, acY);
        ctx.rotate(-currentSample.headingRad + Math.PI / 2);

        const acScale = (24 * dpr) / (aircraftMeta.h || 800);
        ctx.scale(acScale, acScale);
        ctx.translate(-(aircraftMeta.cx || 250), -(aircraftMeta.cy || 250));

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 4;
        if (aircraftPath2D) {
          ctx.fill(aircraftPath2D);
          ctx.stroke(aircraftPath2D);
        } else {
          ctx.beginPath();
          ctx.arc(aircraftMeta.cx || 250, aircraftMeta.cy || 250, 180, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    },
    [aircraftMeta, aircraftPath2D, config.centerlineDev, config.touchdownDist, overheadBounds, overheadSamples]
  );

  const drawDeckCloseUpScope = useCallback(
    (canvas: HTMLCanvasElement, currentSample: LsoSampledPoint | null) => {
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      const caughtWire = Number(config.wire) || 3;
      const passType = (config.passType || 'TRAP').toUpperCase();
      const tdX =
        passType === 'TRAP' && caughtWire >= 1 && caughtWire <= CARRIER_EXTENT.wireStations.length
          ? CARRIER_EXTENT.wireStations[caughtWire - 1]
          : Number(config.touchdownDist) || 0.0;
      const tdY = -(Number(config.centerlineDev) || 0.0); // Invert to match telemetry (+Port Up / -Starboard Down)
      const cacheKey = `${w}x${h}@${dpr}|g${geometryRevRef.current}|c${carrierTextureRevRef.current}|w${caughtWire}|${passType}|${tdX}|${tdY}`;

      let cache = deckCacheRef.current;
      if (!cache || cache.key !== cacheKey) {
        const offCanvas = cache?.canvas ?? document.createElement('canvas');
        offCanvas.width = w;
        offCanvas.height = h;
        const offCtx = offCanvas.getContext('2d');
        if (!offCtx) return;

        offCtx.clearRect(0, 0, w, h);
        offCtx.imageSmoothingEnabled = true;
        offCtx.imageSmoothingQuality = 'high';

        const worldMinX = -95.0;
        const worldMaxX = 180.0;
        const worldMinY = -32.0;
        const worldMaxY = 32.0;

        const worldW = worldMaxX - worldMinX;
        const worldH = worldMaxY - worldMinY;

        const scale = Math.min(w / worldW, h / worldH) * 0.94;
        const offsetX = (w - worldW * scale) / 2 - worldMinX * scale;
        const offsetY = (h - worldH * scale) / 2 + worldMaxY * scale;

        const toScreen = (wx: number, wy: number) => ({
          x: offsetX + wx * scale,
          y: offsetY - wy * scale,
        });

        offCtx.strokeStyle = 'rgba(35, 134, 54, 0.25)';
        offCtx.lineWidth = 1 * dpr;
        offCtx.setLineDash([4 * dpr, 4 * dpr]);

        const ticksX = [-50, 0, 50, 100, 150];
        offCtx.font = `bold ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        offCtx.fillStyle = 'rgba(126, 231, 135, 0.6)';
        offCtx.textAlign = 'center';

        ticksX.forEach((gx) => {
          const p0 = toScreen(gx, worldMaxY);
          const p1 = toScreen(gx, worldMinY);
          offCtx.beginPath();
          offCtx.moveTo(p0.x, p0.y);
          offCtx.lineTo(p1.x, p1.y);
          offCtx.stroke();
          offCtx.fillText(`${gx}m`, p0.x, h - 8 * dpr);
        });

        const ticksY = [-20, 0, 20];
        ticksY.forEach((gy) => {
          const p0 = toScreen(worldMinX, gy);
          const p1 = toScreen(worldMaxX, gy);
          offCtx.beginPath();
          offCtx.moveTo(p0.x, p0.y);
          offCtx.lineTo(p1.x, p1.y);
          offCtx.stroke();
          offCtx.textAlign = 'left';
          offCtx.fillText(`${gy > 0 ? '+' : ''}${gy}m`, 8 * dpr, p0.y - 3 * dpr);
        });
        offCtx.setLineDash([]);

        if (carrierImgRef.current) {
          const ext = CARRIER_EXTENT;
          const pTopLeft = toScreen(ext.xMin, ext.yMax);
          const imgW = (ext.xMax - ext.xMin) * scale;
          const imgH = (ext.yMax - ext.yMin) * scale;
          offCtx.drawImage(carrierImgRef.current, pTopLeft.x, pTopLeft.y, imgW, imgH);
        }

        offCtx.strokeStyle = '#f0883e';
        offCtx.lineWidth = 1.6 * dpr;
        offCtx.setLineDash([6 * dpr, 6 * dpr]);
        const cl0 = toScreen(-90, 0);
        const cl1 = toScreen(175, 0);
        offCtx.beginPath();
        offCtx.moveTo(cl0.x, cl0.y);
        offCtx.lineTo(cl1.x, cl1.y);
        offCtx.stroke();
        offCtx.setLineDash([]);

        CARRIER_EXTENT.wireStations.forEach((wx, idx) => {
          const wireNum = idx + 1;
          const isCaught = wireNum === caughtWire;
          const wireCol = isCaught ? '#f85149' : wireNum === 3 ? '#7ee787' : '#388bfd';
          const wireW = (isCaught ? 3.0 : 1.8) * dpr;

          const pwTop = toScreen(wx, 11.5);
          const pwBot = toScreen(wx, -11.5);

          offCtx.strokeStyle = wireCol;
          offCtx.lineWidth = wireW;
          offCtx.beginPath();
          offCtx.moveTo(pwTop.x, pwTop.y);
          offCtx.lineTo(pwBot.x, pwBot.y);
          offCtx.stroke();

          offCtx.font = `bold ${Math.round(9.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
          offCtx.fillStyle = wireCol;
          offCtx.textAlign = 'center';
          offCtx.textBaseline = 'bottom';
          offCtx.fillText(`W${wireNum}`, pwTop.x, pwTop.y - 4 * dpr);
        });

        if (deckTrack.length > 1) {
          offCtx.strokeStyle = '#2ca02c';
          offCtx.lineWidth = 2.4 * dpr;
          offCtx.beginPath();
          let isDrawing = false;
          for (let i = 0; i < deckTrack.length; i++) {
            const pt = deckTrack[i];
            const sp = toScreen(pt.x, pt.y);
            if (!isDrawing || Math.hypot(pt.x - deckTrack[i - 1].x, pt.y - deckTrack[i - 1].y) > 120.0) {
              offCtx.moveTo(sp.x, sp.y);
              isDrawing = true;
            } else {
              offCtx.lineTo(sp.x, sp.y);
            }
          }
          offCtx.stroke();
        }

        const pTd = toScreen(tdX, tdY);
        let markerColor = '#f85149';
        let titleText = `HOOK ARREST [W#${caughtWire}]`;

        if (passType === 'BOLTER') {
          markerColor = '#dc3545';
          titleText = 'BOLTER — NO ARREST';
        } else if (passType === 'TOUCH_AND_GO') {
          markerColor = '#e377c2';
          titleText = 'HOOK UP (T&G)';
        }

        offCtx.strokeStyle = '#ffffff';
        offCtx.lineWidth = 2.5 * dpr;
        const xSz = 7 * dpr;
        offCtx.beginPath();
        offCtx.moveTo(pTd.x - xSz, pTd.y - xSz);
        offCtx.lineTo(pTd.x + xSz, pTd.y + xSz);
        offCtx.moveTo(pTd.x + xSz, pTd.y - xSz);
        offCtx.lineTo(pTd.x - xSz, pTd.y + xSz);
        offCtx.stroke();

        offCtx.strokeStyle = markerColor;
        offCtx.lineWidth = 1.5 * dpr;
        offCtx.beginPath();
        offCtx.arc(pTd.x, pTd.y, 10 * dpr, 0, Math.PI * 2);
        offCtx.stroke();

        const calloutW = 145 * dpr;
        const calloutH = 34 * dpr;
        const calloutX = pTd.x - 70 * dpr;
        const calloutY = pTd.y - 48 * dpr;

        offCtx.strokeStyle = markerColor;
        offCtx.lineWidth = 1.5 * dpr;
        offCtx.beginPath();
        offCtx.moveTo(calloutX + calloutW / 2, calloutY + calloutH);
        offCtx.lineTo(pTd.x, pTd.y - 10 * dpr);
        offCtx.stroke();

        offCtx.fillStyle = 'rgba(22, 27, 34, 0.95)';
        offCtx.strokeStyle = markerColor;
        offCtx.lineWidth = 1.2 * dpr;
        offCtx.beginPath();
        offCtx.roundRect(calloutX, calloutY, calloutW, calloutH, 6 * dpr);
        offCtx.fill();
        offCtx.stroke();

        offCtx.fillStyle = markerColor;
        offCtx.font = `bold ${Math.round(9.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        offCtx.textAlign = 'center';
        offCtx.textBaseline = 'top';
        offCtx.fillText(titleText, calloutX + calloutW / 2, calloutY + 4 * dpr);

        offCtx.fillStyle = '#c9d1d9';
        offCtx.font = `${Math.round(8.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        offCtx.fillText(
          `ΔX: ${tdX >= 0 ? '+' : ''}${tdX.toFixed(1)}m | ΔY: ${tdY >= 0 ? '+' : ''}${tdY.toFixed(1)}m`,
          calloutX + calloutW / 2,
          calloutY + 18 * dpr
        );

        cache = { canvas: offCanvas, key: cacheKey, scale, offsetX, offsetY };
        deckCacheRef.current = cache;
      }

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(cache.canvas, 0, 0);

      if (currentSample && currentSample.x >= -110.0 && currentSample.x <= 160.0) {
        const acX = cache.offsetX + currentSample.x * cache.scale;
        const acY = cache.offsetY - currentSample.y * cache.scale;
        ctx.save();
        ctx.translate(acX, acY);
        ctx.rotate(-currentSample.headingRad + Math.PI / 2);

        const acScale = (36 * dpr) / (aircraftMeta.h || 800);
        ctx.scale(acScale, acScale);
        ctx.translate(-(aircraftMeta.cx || 250), -(aircraftMeta.cy || 250));

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 3;
        if (aircraftPath2D) {
          ctx.fill(aircraftPath2D);
          ctx.stroke(aircraftPath2D);
        } else {
          ctx.beginPath();
          ctx.arc(aircraftMeta.cx || 250, aircraftMeta.cy || 250, 180, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    },
    [aircraftMeta, aircraftPath2D, config.centerlineDev, config.passType, config.touchdownDist, config.wire, deckTrack]
  );

  const drawVerticalProfile = useCallback(
    (canvas: HTMLCanvasElement, currentSample: LsoSampledPoint | null) => {
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      const gsDeg = Number(config.carrierInfo?.glideslope_deg) || 3.5;
      const worldMinX = -1800;
      const worldMaxX = 50;
      const worldMinAlt = -20;
      const worldMaxAlt = 450;
      const cacheKey = `${w}x${h}@${dpr}|g${geometryRevRef.current}|gs${gsDeg}`;

      const toScreen = (distM: number, altFt: number) => ({
        x: ((distM - worldMinX) / (worldMaxX - worldMinX)) * (w - 70 * dpr) + 40 * dpr,
        y: h - 25 * dpr - ((altFt - worldMinAlt) / (worldMaxAlt - worldMinAlt)) * (h - 45 * dpr),
      });

      let cache = profileCacheRef.current;
      if (!cache || cache.key !== cacheKey) {
        const offCanvas = cache?.canvas ?? document.createElement('canvas');
        offCanvas.width = w;
        offCanvas.height = h;
        const offCtx = offCanvas.getContext('2d');
        if (!offCtx) return;

        offCtx.clearRect(0, 0, w, h);

        offCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        offCtx.lineWidth = 1 * dpr;
        offCtx.font = `${Math.round(8.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        offCtx.fillStyle = '#64748b';
        offCtx.textAlign = 'right';

        [0, 100, 200, 300, 400].forEach((alt) => {
          const p = toScreen(worldMinX, alt);
          offCtx.beginPath();
          offCtx.moveTo(40 * dpr, p.y);
          offCtx.lineTo(w - 20 * dpr, p.y);
          offCtx.stroke();
          offCtx.fillText(`${alt}ft`, 34 * dpr, p.y + 3 * dpr);
        });

        [-1750, -1250, -750, -250, 0].forEach((dist) => {
          const p = toScreen(dist, 0);
          offCtx.beginPath();
          offCtx.moveTo(p.x, 20 * dpr);
          offCtx.lineTo(p.x, h - 25 * dpr);
          offCtx.stroke();
          offCtx.textAlign = 'center';
          offCtx.fillText(`${dist}m`, p.x, h - 10 * dpr);
        });

        const tanGs = Math.tan((gsDeg * Math.PI) / 180);
        const mToFt = 3.28084;

        const pGsStart = toScreen(-1750, 1750 * tanGs * mToFt);
        const pGsEnd = toScreen(0, 0);

        const pCorridorTopStart = toScreen(-1750, 1750 * tanGs * mToFt + 40);
        const pCorridorTopEnd = toScreen(0, 40);
        const pCorridorBotEnd = toScreen(0, -20);
        const pCorridorBotStart = toScreen(-1750, Math.max(0, 1750 * tanGs * mToFt - 40));

        offCtx.fillStyle = 'rgba(35, 134, 54, 0.18)';
        offCtx.beginPath();
        offCtx.moveTo(pCorridorTopStart.x, pCorridorTopStart.y);
        offCtx.lineTo(pCorridorTopEnd.x, pCorridorTopEnd.y);
        offCtx.lineTo(pCorridorBotEnd.x, pCorridorBotEnd.y);
        offCtx.lineTo(pCorridorBotStart.x, pCorridorBotStart.y);
        offCtx.closePath();
        offCtx.fill();

        offCtx.strokeStyle = '#3fb950';
        offCtx.lineWidth = 1.8 * dpr;
        offCtx.setLineDash([5 * dpr, 4 * dpr]);
        offCtx.beginPath();
        offCtx.moveTo(pGsStart.x, pGsStart.y);
        offCtx.lineTo(pGsEnd.x, pGsEnd.y);
        offCtx.stroke();
        offCtx.setLineDash([]);

        if (groovePts.length > 1) {
          offCtx.save();
          offCtx.beginPath();
          offCtx.rect(40 * dpr, 16 * dpr, w - 60 * dpr, h - 41 * dpr);
          offCtx.clip();

          offCtx.strokeStyle = '#58a6ff';
          offCtx.lineWidth = 2 * dpr;
          offCtx.beginPath();
          const p0 = toScreen(groovePts[0].x, groovePts[0].alt);
          offCtx.moveTo(p0.x, p0.y);
          for (let i = 1; i < groovePts.length; i++) {
            const p = toScreen(groovePts[i].x, groovePts[i].alt);
            offCtx.lineTo(p.x, p.y);
          }
          offCtx.stroke();
          offCtx.restore();
        }

        cache = { canvas: offCanvas, key: cacheKey, worldMinX, worldMaxX, worldMinAlt, worldMaxAlt };
        profileCacheRef.current = cache;
      }

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(cache.canvas, 0, 0);

      if (currentSample && currentSample.x >= -1800 && currentSample.x <= 20) {
        const curP = toScreen(currentSample.x, currentSample.alt);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath();
        ctx.arc(curP.x, curP.y, 4 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    },
    [config.carrierInfo?.glideslope_deg, groovePts]
  );

  const drawAll = useCallback(
    (prog: number, forceHud = false) => {
      const curDist = prog * totalLength;
      const currentSample = samplePoint(curDist);

      if (currentSample) {
        updateTelemetryHudDom(currentSample, forceHud || !isPlayingRef.current);
      }

      const mode = viewModeRef.current;
      if ((mode === 'dual' || mode === 'overhead') && overheadCanvasRef.current) {
        drawOverheadScope(overheadCanvasRef.current, currentSample);
      }
      if ((mode === 'dual' || mode === 'deck') && deckCanvasRef.current) {
        drawDeckCloseUpScope(deckCanvasRef.current, currentSample);
      }
      if ((mode === 'dual' || mode === 'profile') && profileCanvasRef.current) {
        drawVerticalProfile(profileCanvasRef.current, currentSample);
      }
    },
    [drawDeckCloseUpScope, drawOverheadScope, drawVerticalProfile, samplePoint, totalLength, updateTelemetryHudDom]
  );

  const resizeCanvases = useCallback(() => {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const resize = (canvas: HTMLCanvasElement | null, defaultH: number) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.round((rect.width || 600) * dpr);
      const targetH = Math.round((rect.height || defaultH) * dpr);
      if (targetW > 0 && targetH > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    const isDual = viewModeRef.current === 'dual';
    resize(overheadCanvasRef.current, isDual ? 360 : 500);
    resize(deckCanvasRef.current, isDual ? 360 : 500);
    resize(profileCanvasRef.current, 175);
    drawAll(progressRef.current, true);
  }, [drawAll]);

  // Reset playback cleanly when passId changes
  useEffect(() => {
    progressRef.current = 0;
    lastHudUpdateRef.current = 0;
    syncProgressDom(0);
    setIsPlaying(true);
    overheadCacheRef.current = null;
    deckCacheRef.current = null;
    profileCacheRef.current = null;
    if (segments.length > 0 && segments[0].p0) {
      updateTelemetryHudDom(
        {
          ...segments[0].p0,
          headingRad: segments[0].p0.headingRad ?? 0,
          headingDeg: ((segments[0].p0.headingRad ?? 0) * 180) / Math.PI,
          phase: segments[0].phase || 'INITIAL',
          color: segments[0].color,
        },
        true
      );
    }
  }, [passId, segments, syncProgressDom, updateTelemetryHudDom]);

  // Load carrier texture once (prefer bundled local asset to avoid CORS taint)
  useEffect(() => {
    if (cachedCarrierTexture) {
      if (carrierImgRef.current !== cachedCarrierTexture) {
        carrierImgRef.current = cachedCarrierTexture;
        carrierTextureRevRef.current += 1;
      }
      drawAll(progressRef.current, false);
      return;
    }

    let cancelled = false;
    const localRotated = '/images/airbases/carrier-top-rotated.png';
    const localRaw = '/images/airbases/carrier-top.png';

    const setLoadedTexture = (tex: HTMLImageElement | HTMLCanvasElement) => {
      cachedCarrierTexture = tex;
      carrierImgRef.current = tex;
      carrierTextureRevRef.current += 1;
      drawAll(progressRef.current, false);
    };

    const tryFallbackRaw = (srcUrl: string, onFail?: () => void) => {
      const rawImg = new Image();
      rawImg.crossOrigin = 'anonymous';
      rawImg.onload = () => {
        if (cancelled) return;
        const offCanvas = document.createElement('canvas');
        offCanvas.width = 1240;
        offCanvas.height = 532;
        const offCtx = offCanvas.getContext('2d');
        if (offCtx) {
          offCtx.translate(620, 266);
          offCtx.rotate((-171.4 * Math.PI) / 180);
          offCtx.drawImage(rawImg, -600, -178, 1200, 356);
        }
        setLoadedTexture(offCanvas);
      };
      if (onFail) rawImg.onerror = onFail;
      rawImg.src = srcUrl;
    };

    const testImg = new Image();
    testImg.onload = () => {
      if (cancelled) return;
      setLoadedTexture(testImg);
    };
    testImg.onerror = () => {
      if (cancelled) return;
      tryFallbackRaw(localRaw, () => {
        if (config.carrierImageUrl) {
          const remoteImg = new Image();
          remoteImg.crossOrigin = 'anonymous';
          remoteImg.onload = () => {
            if (cancelled) return;
            setLoadedTexture(remoteImg);
          };
          remoteImg.onerror = () => {
            if (config.carrierRawImageUrl) {
              tryFallbackRaw(config.carrierRawImageUrl);
            }
          };
          remoteImg.src = config.carrierImageUrl;
        }
      });
    };
    testImg.src = localRotated;

    return () => {
      cancelled = true;
    };
  }, [config.carrierImageUrl, config.carrierRawImageUrl, drawAll]);

  // ResizeObserver & window resize listener
  useEffect(() => {
    const rafId = requestAnimationFrame(() => resizeCanvases());
    const observers: ResizeObserver[] = [];

    if (typeof ResizeObserver !== 'undefined') {
      [overheadCanvasRef.current, deckCanvasRef.current, profileCanvasRef.current].forEach((el) => {
        if (el) {
          const ro = new ResizeObserver(() => resizeCanvases());
          ro.observe(el);
          observers.push(ro);
        }
      });
    }

    window.addEventListener('resize', resizeCanvases);
    return () => {
      cancelAnimationFrame(rafId);
      observers.forEach((ro) => ro.disconnect());
      window.removeEventListener('resize', resizeCanvases);
    };
  }, [resizeCanvases, viewMode]);

  // Animation loop
  useEffect(() => {
    if (!isPlaying) {
      syncProgressDom(progressRef.current);
      drawAll(progressRef.current, true);
      return;
    }

    let rafId = 0;
    let lastTs: number | null = null;

    const loop = (ts: number) => {
      if (lastTs === null) lastTs = ts;
      const delta = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      const duration = 22 / (speedRef.current || 1);
      let nextProg = progressRef.current + delta / duration;
      if (nextProg > 1) {
        nextProg = 0;
      }
      progressRef.current = nextProg;
      syncProgressDom(nextProg);
      drawAll(nextProg);

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawAll, syncProgressDom]);

  const handleRestart = () => {
    progressRef.current = 0;
    lastHudUpdateRef.current = 0;
    syncProgressDom(0);
    setIsPlaying(true);
    drawAll(0, true);
  };

  const handleScrub = (val: number) => {
    progressRef.current = val;
    syncProgressDom(val);
    drawAll(val, true);
  };

  const brcRounded = Math.round(config.carrierBrc || 0);
  const fbRounded = Math.round(config.carrierFb || 0);

  return (
    <div className="w-full bg-[#080d16] border border-stone-800 rounded-2xl p-4 text-white shadow-2xl relative overflow-hidden select-none font-mono">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3 pb-3 border-b border-stone-800/80">
        <div>
          <div className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
            <span>
              LSO Carrier Recovery — {config.pilot} [{config.aircraft}]
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>
              Carrier: <strong className="text-stone-200">{config.carrierName}</strong> ({config.carrierClass})
            </span>
            <span className="text-stone-600">|</span>
            <span>
              BRC: <strong className="text-cyan-300">{String(config.carrierBrc.toFixed(1)).padStart(5, '0')}°</strong>
            </span>
            <span className="text-stone-600">|</span>
            <span>
              FB: <strong className="text-amber-300">{String(config.carrierFb.toFixed(1)).padStart(5, '0')}°</strong>
            </span>
            <span className="text-stone-600">|</span>
            <span>
              Deck: <strong className="text-stone-300">{config.deckAngle >= 0 ? '+' : ''}{config.deckAngle.toFixed(1)}°</strong>
            </span>
            <span className="text-stone-600">|</span>
            <span>
              WOD:{' '}
              <strong className="text-sky-300">
                {config.wodKts.toFixed(1)} kts ({String(Math.round(config.wodDir)).padStart(3, '0')}°)
              </strong>
            </span>
            <span className="text-stone-600">|</span>
            <span>
              Pass: <strong className="text-emerald-400">{config.passType}</strong> (
              {config.wire ? `Wire #${config.wire}` : 'No Arrest'})
            </span>
          </div>
        </div>

        {/* Scope View Mode Selector */}
        <div className="inline-flex flex-wrap p-1 bg-black/60 border border-stone-800 rounded-xl text-xs font-bold self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('dual')}
            className={`px-2.5 py-1 rounded-lg border transition flex items-center gap-1.5 text-[11px] ${
              viewMode === 'dual'
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-sm'
                : 'text-stone-400 hover:text-white border-transparent'
            }`}
          >
            <SquaresFour className="w-3.5 h-3.5" weight="duotone" />
            <span>Dual Scope</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('deck')}
            className={`px-2.5 py-1 rounded-lg border transition flex items-center gap-1.5 text-[11px] ${
              viewMode === 'deck'
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-sm'
                : 'text-stone-400 hover:text-white border-transparent'
            }`}
          >
            <MagnifyingGlassPlus className="w-3.5 h-3.5" weight="duotone" />
            <span>Flight Deck &amp; Groove</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('overhead')}
            className={`px-2.5 py-1 rounded-lg border transition flex items-center gap-1.5 text-[11px] ${
              viewMode === 'overhead'
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-sm'
                : 'text-stone-400 hover:text-white border-transparent'
            }`}
          >
            <Compass className="w-3.5 h-3.5" weight="duotone" />
            <span>Overhead</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('profile')}
            className={`px-2.5 py-1 rounded-lg border transition flex items-center gap-1.5 text-[11px] ${
              viewMode === 'profile'
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-sm'
                : 'text-stone-400 hover:text-white border-transparent'
            }`}
          >
            <ChartLineUp className="w-3.5 h-3.5" weight="duotone" />
            <span>Vertical Profile</span>
          </button>
        </div>
      </div>

      {/* Live Telemetry Ticker */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3 text-xs">
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Phase</span>
          <span
            ref={phaseHudRef}
            className="font-bold text-cyan-300 text-[11px] truncate block"
          >
            INITIAL
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Airspeed</span>
          <span ref={speedHudRef} className="font-bold text-cyan-400 tabular-nums">
            {Math.round(config.speeds?.initial ?? 300)} kt
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Altitude AGL</span>
          <span ref={altHudRef} className="font-bold text-amber-300 tabular-nums">
            {Math.round(config.altitudes?.initial ?? 800)} ft
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Bank Angle</span>
          <span ref={bankHudRef} className="font-bold tabular-nums text-blue-300">
            0°
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center col-span-2 sm:col-span-1">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Touchdown / Wire</span>
          <span className="font-bold text-emerald-400 truncate block">
            {config.wire ? `#${config.wire} WIRE` : 'BOLTER'} (
            {config.centerlineDev >= 0 ? '+' : ''}
            {Number(config.centerlineDev).toFixed(1)}m)
          </span>
        </div>
      </div>

      {/* Overhead & Flight Deck Grid */}
      {(viewMode === 'dual' || viewMode === 'overhead' || viewMode === 'deck') && (
        <div
          className={`w-full gap-3 transition-all ${
            viewMode === 'dual' ? 'grid grid-cols-1 lg:grid-cols-2' : 'block'
          }`}
        >
          {(viewMode === 'dual' || viewMode === 'overhead') && (
            <div
              className={`relative w-full bg-[#050911] rounded-xl border border-stone-800/80 overflow-hidden flex items-center justify-center shadow-inner ${
                viewMode === 'overhead' ? 'h-[500px]' : 'h-[360px]'
              }`}
            >
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.05)_0%,transparent_70%)] pointer-events-none" />
              <canvas ref={overheadCanvasRef} className="w-full h-full block cursor-crosshair" />

              <div className="absolute top-2.5 left-3 flex items-center gap-1.5 bg-black/80 backdrop-blur-md border border-stone-800 px-2.5 py-1 rounded text-[10px] text-stone-400 pointer-events-none font-bold z-10">
                <span className="text-cyan-400">OVERHEAD PATTERN</span>
                <span className="text-stone-600">|</span>
                <span>Case I Recovery (3000m Scope)</span>
              </div>

              <div className="absolute top-2.5 right-3 flex items-center gap-2 bg-black/80 backdrop-blur-md border border-stone-800 px-2.5 py-1 rounded-lg text-[10px] pointer-events-none z-10 font-mono">
                <div className="relative w-6 h-6 rounded-full border border-stone-700 flex items-center justify-center">
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{ transform: `rotate(${brcRounded}deg)` }}
                  >
                    <div className="w-[1.5px] h-5 bg-cyan-400" />
                  </div>
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{ transform: `rotate(${fbRounded}deg)` }}
                  >
                    <div className="w-[1px] h-4 bg-amber-400" />
                  </div>
                </div>
                <div className="text-[9px] leading-tight">
                  <div>
                    BRC: <span className="text-cyan-300 font-bold">{brcRounded}°</span>
                  </div>
                  <div>
                    FB: <span className="text-amber-300 font-bold">{fbRounded}°</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {(viewMode === 'dual' || viewMode === 'deck') && (
            <div
              className={`relative w-full bg-[#050911] rounded-xl border-2 border-[#238636] overflow-hidden flex items-center justify-center shadow-inner ${
                viewMode === 'deck' ? 'h-[500px]' : 'h-[360px]'
              }`}
            >
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(35,134,54,0.08)_0%,transparent_75%)] pointer-events-none" />
              <canvas ref={deckCanvasRef} className="w-full h-full block cursor-crosshair" />

              <div className="absolute top-2.5 left-3 flex items-center gap-1.5 bg-black/80 backdrop-blur-md border border-emerald-900/60 px-2.5 py-1 rounded text-[10px] pointer-events-none font-bold z-10">
                <span className="text-[#7ee787] uppercase tracking-wider">FLIGHT DECK &amp; FINAL GROOVE</span>
                <span className="text-stone-600">|</span>
                <span className="text-stone-400">Final 1000m &amp; Arrestment Zone</span>
              </div>

              <div className="absolute top-2.5 right-3 flex items-center gap-1.5 bg-black/80 backdrop-blur-md border border-stone-800 px-2.5 py-1 rounded text-[10px] pointer-events-none z-10 font-bold">
                <span className="text-stone-400">Caught:</span>
                <span className={config.wire ? 'text-emerald-400' : 'text-rose-400'}>
                  {config.wire ? `WIRE #${config.wire}` : 'BOLTER'}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Vertical Profile */}
      {(viewMode === 'dual' || viewMode === 'profile') && (
        <div
          className={`relative w-full bg-[#050911] rounded-xl border border-stone-800/80 overflow-hidden flex items-center justify-center shadow-inner ${
            viewMode === 'profile' ? 'h-[420px]' : 'h-[175px] mt-3'
          }`}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.04)_0%,transparent_70%)] pointer-events-none" />
          <canvas ref={profileCanvasRef} className="w-full h-full block cursor-crosshair" />

          <div className="absolute top-2.5 left-3 flex items-center gap-1.5 bg-black/70 border border-stone-800/80 px-2.5 py-0.5 rounded text-[10px] text-stone-400 pointer-events-none font-bold">
            <span className="text-cyan-400">VERTICAL PROFILE</span>
            <span className="text-stone-600">|</span>
            <span>3.5° Glideslope Envelope (Groove)</span>
          </div>
        </div>
      )}

      {/* Playback Controls */}
      <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((prev) => !prev)}
            className={`px-4 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 transition shadow-sm ${
              isPlaying
                ? 'bg-amber-600 hover:bg-amber-500 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4" weight="fill" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" weight="fill" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRestart}
            className="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold transition flex items-center gap-1"
          >
            <ArrowCounterClockwise className="w-4 h-4" weight="bold" />
            <span>Restart</span>
          </button>

          <div className="flex items-center gap-2 bg-stone-900 border border-stone-800 rounded-lg px-2.5 py-1 text-xs select-none">
            <span className="text-[10px] uppercase font-bold text-stone-400 flex items-center gap-1 shrink-0">
              <Gauge className="w-3.5 h-3.5 text-cyan-400" weight="duotone" />
              <span>Speed</span>
            </span>
            <span className="text-[9px] font-mono text-stone-500">.05x</span>
            <input
              type="range"
              min="0.05"
              max="8"
              step="0.05"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-20 sm:w-24 h-1.5 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
              title="Slide to adjust replay speed (0.05x to 8x)"
            />
            <span className="text-[9px] font-mono text-stone-500">8x</span>
            <button
              type="button"
              onClick={() => setSpeed(1)}
              title="Click to reset to 1x"
              className="text-[11px] font-mono font-bold text-cyan-300 hover:text-white bg-black/60 hover:bg-black px-1.5 py-0.5 rounded border border-cyan-500/30 min-w-[36px] text-center transition"
            >
              {speed % 1 === 0 ? speed.toFixed(0) : speed.toFixed(2).replace(/0$/, '')}x
            </button>
          </div>
        </div>

        <div className="flex-1 w-full flex items-center gap-3">
          <span
            ref={progressLabelRef}
            className="text-[11px] text-stone-400 min-w-[36px] tabular-nums"
          >
            0%
          </span>
          <input
            ref={scrubberInputRef}
            type="range"
            min="0"
            max="1"
            step="0.001"
            defaultValue="0"
            onChange={(e) => handleScrub(Number(e.target.value))}
            className="w-full h-1.5 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
          />
        </div>
      </div>
    </div>
  );
});

LsoFlightReplay.displayName = 'LsoFlightReplay';
