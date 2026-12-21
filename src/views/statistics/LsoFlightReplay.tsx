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

export const LsoFlightReplay: React.FC<LsoFlightReplayProps> = ({ passId, config }) => {
  const [viewMode, setViewMode] = useState<LsoViewMode>('dual');
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState(1);

  const [telemetryHud, setTelemetryHud] = useState({
    phase: 'INITIAL',
    speed: Math.round(config.speeds?.initial ?? 300),
    alt: Math.round(config.altitudes?.initial ?? 800),
    bank: 0,
  });

  const overheadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const deckCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profileCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const carrierImgRef = useRef<HTMLImageElement | HTMLCanvasElement | null>(cachedCarrierTexture);
  const progressRef = useRef(0);
  const scrubberInputRef = useRef<HTMLInputElement | null>(null);
  const progressLabelRef = useRef<HTMLSpanElement | null>(null);
  const lastProgressStateSyncRef = useRef(0);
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

  progressRef.current = progress;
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
      };

      let accumDist = 0;
      for (let i = 1; i < rawTelemetry.length; i++) {
        const t0 = rawTelemetry[i - 1];
        const t1 = rawTelemetry[i];

        const x0 = Number(t0.rx ?? t0.local_x_m ?? 0);
        const y0 = -Number(t0.ry ?? t0.local_y_m ?? 0);
        const x1 = Number(t1.rx ?? t1.local_x_m ?? 0);
        const y1 = -Number(t1.ry ?? t1.local_y_m ?? 0);

        const alt0 = Math.round(
          Number(
            t0.alt_agl_m
              ? t0.alt_agl_m * 3.28084
              : t0.alt_msl_m
                ? t0.alt_msl_m * 3.28084
                : t0.alt_agl_ft ?? t0.alt_msl_ft ?? 0
          )
        );
        const alt1 = Math.round(
          Number(
            t1.alt_agl_m
              ? t1.alt_agl_m * 3.28084
              : t1.alt_msl_m
                ? t1.alt_msl_m * 3.28084
                : t1.alt_agl_ft ?? t1.alt_msl_ft ?? 0
          )
        );

        const spd0 = Number(t0.speed_knots ?? t0.speed_kts ?? 250);
        const spd1 = Number(t1.speed_knots ?? t1.speed_kts ?? 250);

        const bank0 = Number(t0.bank_deg ?? 0);
        const bank1 = Number(t1.bank_deg ?? 0);

        const phase = String(t1.section ?? t1.leg ?? 'FINAL').toUpperCase();
        const segLen = Math.hypot(x1 - x0, y1 - y0);

        segs.push({
          phase,
          color: phaseColorMap[phase] || '#2ca02c',
          p0: { x: x0, y: y0, alt: alt0, speed: spd0, bank: bank0, phase },
          p1: { x: x1, y: y1, alt: alt1, speed: spd1, bank: bank1, phase },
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

    const tdX = Number(config.touchdownDist) || 0.0;
    const tdY = Number(config.centerlineDev) || 0.0;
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
        const h = Math.atan2(p1.y - p0.y, p1.x - p0.x);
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
        const h = Math.atan2(last.p1.y - last.p0.y, last.p1.x - last.p0.x);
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

      const headingRad = Math.atan2(p1.y - p0.y, p1.x - p0.x);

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

  const drawOverheadScope = useCallback(
    (canvas: HTMLCanvasElement, currentSample: LsoSampledPoint | null) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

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

      const worldW = worldMaxX - worldMinX;
      const worldH = worldMaxY - worldMinY;

      const scale = Math.min(w / worldW, h / worldH) * 0.92;
      const offsetX = (w - worldW * scale) / 2 - worldMinX * scale;
      const offsetY = (h - worldH * scale) / 2 + worldMaxY * scale;

      const toScreen = (wx: number, wy: number) => ({
        x: offsetX + wx * scale,
        y: offsetY - wy * scale,
      });

      ctx.strokeStyle = 'rgba(30, 58, 100, 0.35)';
      ctx.lineWidth = 1 * dpr;
      ctx.setLineDash([4 * dpr, 6 * dpr]);

      const gridTicksX: number[] = [];
      for (let gx = -7000; gx <= 3000; gx += 1000) {
        if (gx >= worldMinX + 150 && gx <= worldMaxX - 150) {
          gridTicksX.push(gx);
        }
      }
      ctx.font = `bold ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
      ctx.textAlign = 'center';

      gridTicksX.forEach((gx) => {
        const topP = toScreen(gx, worldMaxY);
        const botP = toScreen(gx, worldMinY);
        ctx.beginPath();
        ctx.moveTo(topP.x, topP.y);
        ctx.lineTo(botP.x, botP.y);
        ctx.stroke();
        ctx.fillText(`${gx}m`, topP.x, h - 10 * dpr);
      });

      const coneAstern = Math.max(worldMinX + 400, -2800);
      const pCone0 = toScreen(0, 0);
      const pCone1 = toScreen(coneAstern, 130);
      const pCone2 = toScreen(coneAstern, -130);
      ctx.fillStyle = 'rgba(35, 134, 54, 0.09)';
      ctx.beginPath();
      ctx.moveTo(pCone0.x, pCone0.y);
      ctx.lineTo(pCone1.x, pCone1.y);
      ctx.lineTo(pCone2.x, pCone2.y);
      ctx.closePath();
      ctx.fill();

      const pWakeStart = toScreen(CARRIER_EXTENT.rampX, 0);
      const pWakeEnd = toScreen(CARRIER_EXTENT.rampX - 1600, 0);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 2.5 * dpr;
      ctx.setLineDash([6 * dpr, 6 * dpr]);
      ctx.beginPath();
      ctx.moveTo(pWakeStart.x, pWakeStart.y);
      ctx.lineTo(pWakeEnd.x, pWakeEnd.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(240, 136, 62, 0.5)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.setLineDash([8 * dpr, 6 * dpr]);
      const pExt0 = toScreen(worldMinX + 150, 0);
      const pExt1 = toScreen(800, 0);
      ctx.beginPath();
      ctx.moveTo(pExt0.x, pExt0.y);
      ctx.lineTo(pExt1.x, pExt1.y);
      ctx.stroke();
      ctx.setLineDash([]);

      if (carrierImgRef.current) {
        const ext = CARRIER_EXTENT;
        const pTopLeft = toScreen(ext.xMin, ext.yMax);
        const imgW = (ext.xMax - ext.xMin) * scale;
        const imgH = (ext.yMax - ext.yMin) * scale;
        ctx.drawImage(carrierImgRef.current, pTopLeft.x, pTopLeft.y, imgW, imgH);
      } else {
        const pRamp = toScreen(CARRIER_EXTENT.rampX, -11);
        const pBow = toScreen(CARRIER_EXTENT.rampX + 300, 11);
        ctx.fillStyle = '#161b22';
        ctx.strokeStyle = '#484f58';
        ctx.lineWidth = 1.5 * dpr;
        ctx.fillRect(pRamp.x, pBow.y, pBow.x - pRamp.x, pRamp.y - pBow.y);
        ctx.strokeRect(pRamp.x, pBow.y, pBow.x - pRamp.x, pRamp.y - pBow.y);
      }

      const numDots = 280;
      for (let i = 0; i <= numDots; i++) {
        const sDist = (i / numDots) * totalLength;
        const pt = samplePoint(sDist);
        if (!pt) continue;
        const sp = toScreen(pt.x, pt.y);

        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 1.8 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      const tdX = Number(config.touchdownDist) || 0.0;
      const tdY = Number(config.centerlineDev) || 0.0;
      const pTd = toScreen(tdX, tdY);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * dpr;
      const sz = 6 * dpr;
      ctx.beginPath();
      ctx.moveTo(pTd.x - sz, pTd.y - sz);
      ctx.lineTo(pTd.x + sz, pTd.y + sz);
      ctx.moveTo(pTd.x + sz, pTd.y - sz);
      ctx.lineTo(pTd.x - sz, pTd.y + sz);
      ctx.stroke();

      if (currentSample) {
        const pAc = toScreen(currentSample.x, currentSample.y);
        ctx.save();
        ctx.translate(pAc.x, pAc.y);
        ctx.rotate(-currentSample.headingRad + Math.PI / 2);

        const acScale = (24 * dpr) / (aircraftMeta.h || 800);
        ctx.scale(acScale, acScale);
        ctx.translate(-(aircraftMeta.cx || 250), -(aircraftMeta.cy || 250));

        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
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
    [aircraftMeta, aircraftPath2D, config.centerlineDev, config.touchdownDist, samplePoint, segments, totalLength]
  );

  const drawDeckCloseUpScope = useCallback(
    (canvas: HTMLCanvasElement, currentSample: LsoSampledPoint | null) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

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

      ctx.strokeStyle = 'rgba(35, 134, 54, 0.25)';
      ctx.lineWidth = 1 * dpr;
      ctx.setLineDash([4 * dpr, 4 * dpr]);

      const ticksX = [-50, 0, 50, 100, 150];
      ctx.font = `bold ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.fillStyle = 'rgba(126, 231, 135, 0.6)';
      ctx.textAlign = 'center';

      ticksX.forEach((gx) => {
        const p0 = toScreen(gx, worldMaxY);
        const p1 = toScreen(gx, worldMinY);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.fillText(`${gx}m`, p0.x, h - 8 * dpr);
      });

      const ticksY = [-20, 0, 20];
      ticksY.forEach((gy) => {
        const p0 = toScreen(worldMinX, gy);
        const p1 = toScreen(worldMaxX, gy);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.fillText(`${gy > 0 ? '+' : ''}${gy}m`, 8 * dpr, p0.y - 3 * dpr);
      });
      ctx.setLineDash([]);

      if (carrierImgRef.current) {
        const ext = CARRIER_EXTENT;
        const pTopLeft = toScreen(ext.xMin, ext.yMax);
        const imgW = (ext.xMax - ext.xMin) * scale;
        const imgH = (ext.yMax - ext.yMin) * scale;
        ctx.drawImage(carrierImgRef.current, pTopLeft.x, pTopLeft.y, imgW, imgH);
      }

      ctx.strokeStyle = '#f0883e';
      ctx.lineWidth = 1.6 * dpr;
      ctx.setLineDash([6 * dpr, 6 * dpr]);
      const cl0 = toScreen(-90, 0);
      const cl1 = toScreen(175, 0);
      ctx.beginPath();
      ctx.moveTo(cl0.x, cl0.y);
      ctx.lineTo(cl1.x, cl1.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const caughtWire = Number(config.wire) || 3;
      CARRIER_EXTENT.wireStations.forEach((wx, idx) => {
        const wireNum = idx + 1;
        const isCaught = wireNum === caughtWire;
        const wireCol = isCaught ? '#f85149' : wireNum === 3 ? '#7ee787' : '#388bfd';
        const wireW = (isCaught ? 3.0 : 1.8) * dpr;

        const pwTop = toScreen(wx, 11.5);
        const pwBot = toScreen(wx, -11.5);

        ctx.strokeStyle = wireCol;
        ctx.lineWidth = wireW;
        ctx.beginPath();
        ctx.moveTo(pwTop.x, pwTop.y);
        ctx.lineTo(pwBot.x, pwBot.y);
        ctx.stroke();

        ctx.font = `bold ${Math.round(9.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.fillStyle = wireCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`W${wireNum}`, pwTop.x, pwTop.y - 4 * dpr);
      });

      const deckTrack: LsoSampledPoint[] = [];
      const numStep = 240;
      const finalPhases = ['FINAL', 'GROOVE', 'LANDING', 'TOUCH_AND_GO', 'BOLTER'];
      for (let i = 0; i <= numStep; i++) {
        const d = (i / numStep) * totalLength;
        const pt = samplePoint(d);
        if (pt && finalPhases.includes(pt.phase) && pt.x >= -120.0 && pt.x <= 160.0 && Math.abs(pt.y) <= 30.0) {
          deckTrack.push(pt);
        }
      }

      if (deckTrack.length > 1) {
        ctx.strokeStyle = '#2ca02c';
        ctx.lineWidth = 2.4 * dpr;
        ctx.beginPath();
        let isDrawing = false;
        for (let i = 0; i < deckTrack.length; i++) {
          const pt = deckTrack[i];
          const sp = toScreen(pt.x, pt.y);
          if (!isDrawing || Math.hypot(pt.x - deckTrack[i - 1].x, pt.y - deckTrack[i - 1].y) > 25.0) {
            ctx.moveTo(sp.x, sp.y);
            isDrawing = true;
          } else {
            ctx.lineTo(sp.x, sp.y);
          }
        }
        ctx.stroke();
      }

      const tdX = Number(config.touchdownDist) || 0.0;
      const tdY = Number(config.centerlineDev) || 0.0;
      const pTd = toScreen(tdX, tdY);

      const passType = (config.passType || 'TRAP').toUpperCase();
      let markerColor = '#f85149';
      let titleText = `HOOK ARREST [W#${caughtWire}]`;

      if (passType === 'BOLTER') {
        markerColor = '#dc3545';
        titleText = 'BOLTER — NO ARREST';
      } else if (passType === 'TOUCH_AND_GO') {
        markerColor = '#e377c2';
        titleText = 'HOOK UP (T&G)';
      }

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * dpr;
      const xSz = 7 * dpr;
      ctx.beginPath();
      ctx.moveTo(pTd.x - xSz, pTd.y - xSz);
      ctx.lineTo(pTd.x + xSz, pTd.y + xSz);
      ctx.moveTo(pTd.x + xSz, pTd.y - xSz);
      ctx.lineTo(pTd.x - xSz, pTd.y + xSz);
      ctx.stroke();

      ctx.strokeStyle = markerColor;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.arc(pTd.x, pTd.y, 10 * dpr, 0, Math.PI * 2);
      ctx.stroke();

      const calloutW = 145 * dpr;
      const calloutH = 34 * dpr;
      const calloutX = pTd.x - 70 * dpr;
      const calloutY = pTd.y - 48 * dpr;

      ctx.strokeStyle = markerColor;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.moveTo(calloutX + calloutW / 2, calloutY + calloutH);
      ctx.lineTo(pTd.x, pTd.y - 10 * dpr);
      ctx.stroke();

      ctx.fillStyle = 'rgba(22, 27, 34, 0.95)';
      ctx.strokeStyle = markerColor;
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.roundRect(calloutX, calloutY, calloutW, calloutH, 6 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = markerColor;
      ctx.font = `bold ${Math.round(9.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(titleText, calloutX + calloutW / 2, calloutY + 4 * dpr);

      ctx.fillStyle = '#c9d1d9';
      ctx.font = `${Math.round(8.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.fillText(
        `ΔX: ${tdX >= 0 ? '+' : ''}${tdX.toFixed(1)}m | ΔY: ${tdY >= 0 ? '+' : ''}${tdY.toFixed(1)}m`,
        calloutX + calloutW / 2,
        calloutY + 18 * dpr
      );

      if (currentSample && currentSample.x >= -110.0 && currentSample.x <= 160.0) {
        const pAc = toScreen(currentSample.x, currentSample.y);
        ctx.save();
        ctx.translate(pAc.x, pAc.y);
        ctx.rotate(-currentSample.headingRad + Math.PI / 2);

        const acScale = (36 * dpr) / (aircraftMeta.h || 800);
        ctx.scale(acScale, acScale);
        ctx.translate(-(aircraftMeta.cx || 250), -(aircraftMeta.cy || 250));

        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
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
    [aircraftMeta, aircraftPath2D, config.centerlineDev, config.passType, config.touchdownDist, config.wire, samplePoint, totalLength]
  );

  const drawVerticalProfile = useCallback(
    (canvas: HTMLCanvasElement, currentSample: LsoSampledPoint | null) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      ctx.clearRect(0, 0, w, h);

      const worldMinX = -1800;
      const worldMaxX = 50;
      const worldMinAlt = -20;
      const worldMaxAlt = 450;

      const toScreen = (distM: number, altFt: number) => ({
        x: ((distM - worldMinX) / (worldMaxX - worldMinX)) * (w - 70 * dpr) + 40 * dpr,
        y: h - 25 * dpr - ((altFt - worldMinAlt) / (worldMaxAlt - worldMinAlt)) * (h - 45 * dpr),
      });

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1 * dpr;
      ctx.font = `${Math.round(8.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'right';

      [0, 100, 200, 300, 400].forEach((alt) => {
        const p = toScreen(worldMinX, alt);
        ctx.beginPath();
        ctx.moveTo(40 * dpr, p.y);
        ctx.lineTo(w - 20 * dpr, p.y);
        ctx.stroke();
        ctx.fillText(`${alt}ft`, 34 * dpr, p.y + 3 * dpr);
      });

      [-1750, -1250, -750, -250, 0].forEach((dist) => {
        const p = toScreen(dist, 0);
        ctx.beginPath();
        ctx.moveTo(p.x, 20 * dpr);
        ctx.lineTo(p.x, h - 25 * dpr);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillText(`${dist}m`, p.x, h - 10 * dpr);
      });

      const gsDeg = Number(config.carrierInfo?.glideslope_deg) || 3.5;
      const tanGs = Math.tan((gsDeg * Math.PI) / 180);
      const mToFt = 3.28084;

      const pGsStart = toScreen(-1750, 1750 * tanGs * mToFt);
      const pGsEnd = toScreen(0, 0);

      const pCorridorTopStart = toScreen(-1750, 1750 * tanGs * mToFt + 40);
      const pCorridorTopEnd = toScreen(0, 40);
      const pCorridorBotEnd = toScreen(0, -20);
      const pCorridorBotStart = toScreen(-1750, Math.max(0, 1750 * tanGs * mToFt - 40));

      ctx.fillStyle = 'rgba(35, 134, 54, 0.18)';
      ctx.beginPath();
      ctx.moveTo(pCorridorTopStart.x, pCorridorTopStart.y);
      ctx.lineTo(pCorridorTopEnd.x, pCorridorTopEnd.y);
      ctx.lineTo(pCorridorBotEnd.x, pCorridorBotEnd.y);
      ctx.lineTo(pCorridorBotStart.x, pCorridorBotStart.y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#3fb950';
      ctx.lineWidth = 1.8 * dpr;
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.moveTo(pGsStart.x, pGsStart.y);
      ctx.lineTo(pGsEnd.x, pGsEnd.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const groovePts: LsoSampledPoint[] = [];
      const numStep = 180;
      for (let i = 0; i <= numStep; i++) {
        const d = (i / numStep) * totalLength;
        const pt = samplePoint(d);
        if (pt && pt.x >= -1800 && pt.x <= 20) {
          groovePts.push(pt);
        }
      }

      if (groovePts.length > 1) {
        ctx.strokeStyle = '#58a6ff';
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        const p0 = toScreen(groovePts[0].x, groovePts[0].alt);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < groovePts.length; i++) {
          const p = toScreen(groovePts[i].x, groovePts[i].alt);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      if (currentSample && currentSample.x >= -1800 && currentSample.x <= 20) {
        const curP = toScreen(currentSample.x, currentSample.alt);
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath();
        ctx.arc(curP.x, curP.y, 4 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    },
    [config.carrierInfo?.glideslope_deg, samplePoint, totalLength]
  );

  const drawAll = useCallback(
    (prog: number) => {
      const curDist = prog * totalLength;
      const currentSample = samplePoint(curDist);

      if (currentSample) {
        const now = performance.now();
        if (now - lastHudUpdateRef.current > 45 || !isPlayingRef.current) {
          lastHudUpdateRef.current = now;
          setTelemetryHud({
            phase: currentSample.phase,
            speed: Math.round(currentSample.speed),
            alt: Math.round(currentSample.alt),
            bank: Math.round(currentSample.bank),
          });
        }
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
    [drawDeckCloseUpScope, drawOverheadScope, drawVerticalProfile, samplePoint, totalLength]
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
    drawAll(progressRef.current);
  }, [drawAll]);

  // Reset playback cleanly when passId changes
  useEffect(() => {
    progressRef.current = 0;
    lastProgressStateSyncRef.current = 0;
    syncProgressDom(0);
    setProgress(0);
    setIsPlaying(true);
    if (segments.length > 0 && segments[0].p0) {
      setTelemetryHud({
        phase: segments[0].phase || 'INITIAL',
        speed: Math.round(segments[0].p0.speed ?? (config.speeds?.initial || 300)),
        alt: Math.round(segments[0].p0.alt ?? (config.altitudes?.initial || 800)),
        bank: 0,
      });
    }
  }, [passId, segments, config]);

  // Load carrier texture once (prefer bundled local asset to avoid CORS taint)
  useEffect(() => {
    if (cachedCarrierTexture) {
      carrierImgRef.current = cachedCarrierTexture;
      drawAll(progressRef.current);
      return;
    }

    let cancelled = false;
    const localRotated = '/images/airbases/carrier-top-rotated.png';
    const localRaw = '/images/airbases/carrier-top.png';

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
        cachedCarrierTexture = offCanvas;
        carrierImgRef.current = offCanvas;
        drawAll(progressRef.current);
      };
      if (onFail) rawImg.onerror = onFail;
      rawImg.src = srcUrl;
    };

    const testImg = new Image();
    testImg.onload = () => {
      if (cancelled) return;
      cachedCarrierTexture = testImg;
      carrierImgRef.current = testImg;
      drawAll(progressRef.current);
    };
    testImg.onerror = () => {
      if (cancelled) return;
      tryFallbackRaw(localRaw, () => {
        if (config.carrierImageUrl) {
          const remoteImg = new Image();
          remoteImg.crossOrigin = 'anonymous';
          remoteImg.onload = () => {
            if (cancelled) return;
            cachedCarrierTexture = remoteImg;
            carrierImgRef.current = remoteImg;
            drawAll(progressRef.current);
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
      setProgress(progressRef.current);
      drawAll(progressRef.current);
      return;
    }

    let rafId = 0;
    let lastTs: number | null = null;

    const loop = (ts: number) => {
      if (lastTs === null) lastTs = ts;
      const delta = (ts - lastTs) / 1000;
      lastTs = ts;

      const duration = 22 / (speedRef.current || 1);
      let nextProg = progressRef.current + delta / duration;
      if (nextProg > 1) {
        nextProg = 0;
      }
      progressRef.current = nextProg;
      syncProgressDom(nextProg);
      if (ts - lastProgressStateSyncRef.current >= 250) {
        lastProgressStateSyncRef.current = ts;
        setProgress(nextProg);
      }
      drawAll(nextProg);

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawAll, syncProgressDom]);

  const handleRestart = () => {
    progressRef.current = 0;
    lastProgressStateSyncRef.current = performance.now();
    syncProgressDom(0);
    setProgress(0);
    setIsPlaying(true);
    drawAll(0);
  };

  const handleScrub = (val: number) => {
    progressRef.current = val;
    lastProgressStateSyncRef.current = performance.now();
    syncProgressDom(val);
    setProgress(val);
    drawAll(val);
  };

  const brcRounded = Math.round(config.carrierBrc || 0);
  const fbRounded = Math.round(config.carrierFb || 0);

  return (
    <div className="w-full bg-[#080d16] border border-stone-800 rounded-2xl p-4 text-white shadow-2xl relative overflow-hidden select-none font-mono">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3 pb-3 border-b border-stone-800/80">
        <div>
          <div className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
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
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm'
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
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm'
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
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm'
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
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm'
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
          <span className="font-bold text-cyan-300 text-[11px] truncate block">
            {telemetryHud.phase}
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Airspeed</span>
          <span className="font-bold text-cyan-400 tabular-nums">{telemetryHud.speed} kt</span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Altitude AGL</span>
          <span className="font-bold text-amber-300 tabular-nums">{telemetryHud.alt} ft</span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Bank Angle</span>
          <span
            className={`font-bold tabular-nums ${
              Math.abs(telemetryHud.bank) > 35 ? 'text-rose-400' : 'text-blue-300'
            }`}
          >
            {telemetryHud.bank}°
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
            <span className="text-[9px] font-mono text-stone-500">.25x</span>
            <input
              type="range"
              min="0.25"
              max="8"
              step="0.25"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-20 sm:w-24 h-1.5 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
              title="Slide to adjust replay speed (0.25x to 8x)"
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
            {Math.round(progress * 100)}%
          </span>
          <input
            ref={scrubberInputRef}
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={progress}
            onChange={(e) => handleScrub(Number(e.target.value))}
            className="w-full h-1.5 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
          />
        </div>
      </div>
    </div>
  );
};
