import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ChartLineUp,
  Compass,
  Gauge,
  Pause,
  Play,
  SquaresFour,
} from '@phosphor-icons/react';
import { RsoReplayConfig } from '../../types';
import { getAircraftSvg } from './passFormatting';

interface RsoFlightReplayProps {
  passId: number;
  config: RsoReplayConfig;
}

type RsoViewMode = 'dual' | 'overhead' | 'profile';

interface RsoPoint {
  x: number;
  y: number;
  alt: number;
  speed: number;
  bank: number;
  phase?: string;
  headingRad?: number;
  circuitNum?: number;
}

interface RsoSegment {
  type: 'line' | 'bezier' | 'arc';
  phase: string;
  circuitNum: number;
  color: string;
  p0: RsoPoint;
  p1: RsoPoint;
  cp1?: { x: number; y: number };
  cp2?: { x: number; y: number };
  centerX?: number;
  centerY?: number;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  anticlockwise?: boolean;
  maxBank?: number;
  touchdownSink?: number;
  length: number;
  startDist: number;
  endDist: number;
}

interface TouchdownMark {
  circuitNum: number;
  passType: string;
  grade?: string;
  score?: number;
  x: number;
  y: number;
  dist: number;
  dev: number;
  sink: number;
  speed: number;
  pathDist: number;
}

interface PhaseZone {
  phase: string;
  circuitNum: number;
  color: string;
  startDist: number;
  endDist: number;
  startAlt: number;
  endAlt: number;
}

interface RsoSampledPoint {
  x: number;
  y: number;
  alt: number;
  speed: number;
  bank: number;
  headingRad: number;
  headingDeg: number;
  phase: string;
  circuitNum: number;
  color: string;
  sink: number;
}

export const RsoFlightReplay: React.FC<RsoFlightReplayProps> = ({ passId, config }) => {
  const circuitsList = useMemo(() => (config.circuits?.length ? config.circuits : []), [config]);
  const defaultSelected = circuitsList.length > 1 ? 'ALL' : (circuitsList[0]?.circuitNum ?? 1);

  const [viewMode, setViewMode] = useState<RsoViewMode>('dual');
  const [selectedCircuit, setSelectedCircuit] = useState<'ALL' | number>(defaultSelected);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState(1);

  const [telemetryHud, setTelemetryHud] = useState({
    phase: 'UPWIND',
    circuitNum: 1,
    speed: Math.round(config.speeds?.initial ?? 280),
    alt: Math.round(config.altitudes?.initial ?? 2500),
    bank: 0,
    sink: 0,
  });
  const [activeTouchdownToast, setActiveTouchdownToast] = useState<TouchdownMark | null>(null);

  const overheadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profileCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const progressRef = useRef(0);
  const scrubberInputRef = useRef<HTMLInputElement | null>(null);
  const progressLabelRef = useRef<HTMLSpanElement | null>(null);
  const lastProgressStateSyncRef = useRef(0);
  const speedRef = useRef(1);
  const isPlayingRef = useRef(true);
  const viewModeRef = useRef<RsoViewMode>('dual');
  const lastHudUpdateRef = useRef(0);
  const lastToastCircuitRef = useRef<number | null>(null);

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

  const { segments, totalLength, touchdownMarks, phaseZones, finalApproaches } = useMemo(() => {
    const rawSide = config.patternType ?? 'LEFT';
    const isLeft = rawSide === 'LEFT';
    const isRight = rawSide === 'RIGHT';
    const dir = isLeft ? 1 : isRight ? -1 : 0;
    const globalEntryType = config.entryType || (dir === 0 ? 'STRAIGHT_IN' : 'OVERHEAD');
    const rwLength = Number(config.runwayLength) || 3000;

    const allCircuits =
      config.circuits && config.circuits.length > 0
        ? config.circuits
        : [
            {
              circuitNum: 1,
              passType: 'FULL STOP',
              grade: config.grade,
              score: config.score,
              spacingM: Number(config.spacingM) || 2778,
              maxBank: Number(config.maxBank) || 45,
              touchdownDist: Number(config.touchdownDist) || 380,
              centerlineDev: Number(config.centerlineDev) || 0,
              touchdownSink: Number(config.touchdownSink) || -180,
              speeds: config.speeds,
              altitudes: config.altitudes,
            },
          ];

    let activeCircuits = allCircuits;
    if (selectedCircuit !== 'ALL') {
      const targetNum = Number(selectedCircuit);
      const match = allCircuits.find((c) => Number(c.circuitNum) === targetNum);
      if (match) {
        activeCircuits = [match];
      }
    }

    const finalizeGeometry = (segs: RsoSegment[], tdMarks: TouchdownMark[]) => {
      let accumDist = 0;
      for (let i = 0; i < segs.length; i++) {
        segs[i].startDist = accumDist;
        accumDist += segs[i].length;
        segs[i].endDist = accumDist;
      }

      const zones: PhaseZone[] = [];
      let curZone: PhaseZone | null = null;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!curZone || curZone.phase !== s.phase || curZone.circuitNum !== s.circuitNum) {
          if (curZone) {
            curZone.endDist = s.startDist;
            zones.push(curZone);
          }
          curZone = {
            phase: s.phase,
            circuitNum: s.circuitNum,
            color: s.color,
            startDist: s.startDist,
            endDist: s.endDist,
            startAlt: s.p0?.alt ?? 0,
            endAlt: s.p1?.alt ?? 0,
          };
        } else {
          curZone.endDist = s.endDist;
          curZone.endAlt = s.p1?.alt ?? curZone.endAlt;
        }
      }
      if (curZone) zones.push(curZone);

      tdMarks.forEach((td) => {
        const matchSeg = segs.find(
          (s) =>
            s.circuitNum === td.circuitNum &&
            (s.phase === 'TOUCH_AND_GO' || s.phase === 'LANDING')
        );
        td.pathDist = matchSeg
          ? matchSeg.startDist
          : (td.circuitNum / Math.max(1, tdMarks.length)) * accumDist;
      });

      return {
        segments: segs,
        totalLength: accumDist,
        touchdownMarks: tdMarks,
        phaseZones: zones,
        finalApproaches: zones.filter((z) => z.phase === 'FINAL'),
      };
    };

    const rawTelemetry = config.telemetry;
    if (rawTelemetry && Array.isArray(rawTelemetry) && rawTelemetry.length > 1) {
      const phaseColorMap: Record<string, string> = {
        UPWIND: '#0284c7',
        LEFT_CROSSWIND: '#06b6d4',
        RIGHT_CROSSWIND: '#06b6d4',
        CROSSWIND: '#06b6d4',
        LEFT_DOWNWIND: '#f97316',
        RIGHT_DOWNWIND: '#f97316',
        DOWNWIND: '#f97316',
        LEFT_BASE: '#a855f7',
        RIGHT_BASE: '#a855f7',
        BASE: '#a855f7',
        FINAL: '#22c55e',
        TOUCH_AND_GO: '#eab308',
        LANDING: '#ef4444',
        TRANSITION: '#0284c7',
      };

      const isLeftSide = (config.patternType ?? 'LEFT') !== 'RIGHT';
      const ySign = -1;

      const explicitCircuitNums = new Set(
        rawTelemetry.map((pt) => pt.circuit_num ?? pt.circuitNum).filter((c) => c != null)
      );
      const hasExplicitPerPointCircuits = explicitCircuitNums.size > 1;
      const totalExpectedCircuits =
        config.circuits && config.circuits.length > 0
          ? config.circuits.length
          : allCircuits.length || 1;

      let autoCircuit = 1;
      let hasTouchedDownInCircuit = false;
      const processedPts: Array<RsoPoint & { color: string; phase: string; circuitNum: number; headingRad: number }> = [];

      for (let i = 0; i < rawTelemetry.length; i++) {
        const pt = rawTelemetry[i];
        let cNum = 1;

        if (hasExplicitPerPointCircuits) {
          cNum = Number(pt.circuit_num ?? pt.circuitNum ?? 1);
        } else {
          const sec = String(
            pt.section_detail || pt.section || pt.phase || pt.leg || ''
          ).toUpperCase();
          const isTd = Boolean(pt.is_touchdown);

          if (
            isTd ||
            sec === 'TOUCH_AND_GO' ||
            (sec === 'LANDING' && autoCircuit < totalExpectedCircuits)
          ) {
            hasTouchedDownInCircuit = true;
          } else if (
            hasTouchedDownInCircuit &&
            (sec === 'UPWIND' ||
              sec === 'TRANSITION' ||
              sec.includes('CROSSWIND') ||
              sec.includes('DOWNWIND'))
          ) {
            autoCircuit = Math.min(totalExpectedCircuits, autoCircuit + 1);
            hasTouchedDownInCircuit = false;
          }
          cNum = autoCircuit;
        }

        if (selectedCircuit !== 'ALL' && cNum !== Number(selectedCircuit)) {
          continue;
        }

        const rawPhase = String(
          pt.section_detail || pt.section || pt.phase || pt.leg || 'UPWIND'
        ).toUpperCase();
        let phase = rawPhase;
        const x = Number(pt.rx ?? pt.local_x_m ?? pt.x ?? 0);
        const y = ySign * Number(pt.ry ?? pt.local_y_m ?? pt.y ?? 0);

        if (phase === 'TRANSITION') {
          phase =
            x < rwLength ? 'UPWIND' : isLeftSide ? 'LEFT_CROSSWIND' : 'RIGHT_CROSSWIND';
        }
        const color = phaseColorMap[phase] || phaseColorMap[rawPhase] || '#0284c7';
        const alt = Number(
          pt.alt_agl_ft ??
            pt.alt_msl_ft ??
            (pt.alt_agl_m ? pt.alt_agl_m * 3.28084 : undefined) ??
            pt.alt ??
            pt.z ??
            0
        );
        const speedVal = Number(pt.speed_knots ?? pt.speed_kts ?? pt.speed ?? 150);
        const bank = Number(pt.bank_deg ?? pt.bank ?? 0);

        if (processedPts.length > 0) {
          const last = processedPts[processedPts.length - 1];
          if (Math.hypot(x - last.x, y - last.y) < 0.1 && i < rawTelemetry.length - 1) {
            continue;
          }
        }

        processedPts.push({
          x,
          y,
          alt,
          speed: speedVal,
          bank,
          phase,
          color,
          circuitNum: cNum,
          headingRad: 0,
        });
      }

      for (let i = 0; i < processedPts.length; i++) {
        let h = 0;
        if (i < processedPts.length - 1) {
          h = Math.atan2(
            processedPts[i + 1].y - processedPts[i].y,
            processedPts[i + 1].x - processedPts[i].x
          );
        } else if (i > 0) {
          h = Math.atan2(
            processedPts[i].y - processedPts[i - 1].y,
            processedPts[i].x - processedPts[i - 1].x
          );
        }
        processedPts[i].headingRad = h;
      }

      if (processedPts.length > 2) {
        for (let i = 1; i < processedPts.length - 1; i++) {
          const prevH = processedPts[i - 1].headingRad;
          const currH = processedPts[i].headingRad;
          let diff = (currH - prevH) % (2 * Math.PI);
          if (diff > Math.PI) diff -= 2 * Math.PI;
          if (diff < -Math.PI) diff += 2 * Math.PI;
          processedPts[i].headingRad = prevH + diff * 0.5;
        }
      }

      const segs: RsoSegment[] = [];
      for (let i = 0; i < processedPts.length - 1; i++) {
        const p0 = processedPts[i];
        const p1 = processedPts[i + 1];
        const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        segs.push({
          type: 'line',
          phase: p0.phase,
          circuitNum: p0.circuitNum,
          color: p0.color,
          p0,
          p1,
          length: Math.max(0.5, len),
          startDist: 0,
          endDist: 0,
        });
      }

      const tdMarks: TouchdownMark[] = allCircuits.map((circ, idx) => ({
        circuitNum: Number(circ.circuitNum) || idx + 1,
        passType:
          circ.passType || (idx === allCircuits.length - 1 ? 'FULL STOP' : 'T&G'),
        grade: circ.grade,
        score: circ.score,
        x: Number(circ.touchdownDist) || 380,
        y: Number(circ.centerlineDev) || 0,
        dist: Number(circ.touchdownDist) || 380,
        dev: Number(circ.centerlineDev) || 0,
        sink: Number(circ.touchdownSink) || -180,
        speed: Number(circ.speeds?.touchdown) || 120,
        pathDist: 0,
      }));

      if (segs.length > 0) {
        return finalizeGeometry(segs, tdMarks);
      }
    }

    // Fallback synthetic pattern geometry
    const segs: RsoSegment[] = [];
    const tdMarks: TouchdownMark[] = [];

    for (let idx = 0; idx < activeCircuits.length; idx++) {
      const circ = activeCircuits[idx];
      const isFirst = idx === 0;
      const isLast = idx === activeCircuits.length - 1;
      const cNum = Number(circ.circuitNum) || idx + 1;

      const spacing = Math.max(
        1200,
        Math.min(6500, Number(circ.spacingM) || Number(config.spacingM) || 2778)
      );
      const maxBank = Math.min(
        75,
        Math.max(25, Number(circ.maxBank) || Number(config.maxBank) || 45)
      );
      const tdDist = Number(circ.touchdownDist) || 380;
      const tdDev = Number(circ.centerlineDev) || 0;
      const tdSink = Number(circ.touchdownSink) || -180;

      const sp = {
        initial: Number(circ.speeds?.initial) || Number(config.speeds?.initial) || 320,
        downwind: Number(circ.speeds?.downwind) || Number(config.speeds?.downwind) || 170,
        base: Number(circ.speeds?.base) || Number(config.speeds?.base) || 150,
        final: Number(circ.speeds?.final) || Number(config.speeds?.final) || 125,
        threshold: Number(config.speeds?.threshold) || 125,
        touchdown: Number(circ.speeds?.touchdown) || Number(config.speeds?.touchdown) || 120,
      };

      const alts = {
        initial: Number(circ.altitudes?.initial) || Number(config.altitudes?.initial) || 1500,
        downwind: Number(circ.altitudes?.downwind) || Number(config.altitudes?.downwind) || 1200,
        base:
          Number(circ.altitudes?.base) ||
          Number(config.altitudes?.base) ||
          Math.round((Number(circ.altitudes?.downwind) || 1200) * 0.65),
        final:
          Number(circ.altitudes?.final) ||
          Number(config.altitudes?.final) ||
          Math.round((Number(circ.altitudes?.downwind) || 1200) * 0.3),
      };

      const xBreak = rwLength + 300;
      const rTurn = spacing / 2;
      const xBase = -1500;
      const circuitDir = dir !== 0 ? dir : 1;

      if (isFirst && (selectedCircuit === 'ALL' || cNum === 1)) {
        if (globalEntryType === 'STRAIGHT_IN') {
          const pStart = { x: -9500, y: 0, alt: alts.initial, speed: sp.initial, bank: 0, phase: 'FINAL', circuitNum: cNum };
          const pFinal = { x: -3000, y: 0, alt: alts.final, speed: sp.final, bank: 0, phase: 'FINAL', circuitNum: cNum };
          const pThresh = { x: 0, y: 0, alt: 50, speed: sp.threshold, bank: 0, phase: 'FINAL', circuitNum: cNum };
          segs.push({ type: 'line', phase: 'FINAL', circuitNum: cNum, color: '#22c55e', p0: pStart, p1: pFinal, length: Math.hypot(pFinal.x - pStart.x, pFinal.y - pStart.y), startDist: 0, endDist: 0 });
          segs.push({ type: 'line', phase: 'FINAL', circuitNum: cNum, color: '#22c55e', p0: pFinal, p1: pThresh, length: Math.hypot(pThresh.x - pFinal.x, pThresh.y - pFinal.y), startDist: 0, endDist: 0 });
        } else if (globalEntryType === 'CROSSWIND') {
          const crosswindPhase = circuitDir > 0 ? 'LEFT_CROSSWIND' : 'RIGHT_CROSSWIND';
          const basePhase = circuitDir > 0 ? 'LEFT_BASE' : 'RIGHT_BASE';
          const xCross = 500;
          const xCenter = 500 - rTurn;
          const yCenter = circuitDir * rTurn;
          const pXwEntry = { x: xCross, y: circuitDir * -6000, alt: alts.initial, speed: sp.initial, bank: 0, phase: crosswindPhase, circuitNum: cNum };
          const pXwTurnStart = { x: xCross, y: circuitDir * rTurn, alt: alts.downwind, speed: sp.downwind, bank: 0, phase: crosswindPhase, circuitNum: cNum };
          segs.push({ type: 'line', phase: crosswindPhase, circuitNum: cNum, color: '#06b6d4', p0: pXwEntry, p1: pXwTurnStart, length: Math.hypot(pXwTurnStart.x - pXwEntry.x, pXwTurnStart.y - pXwEntry.y), startDist: 0, endDist: 0 });
          segs.push({
            type: 'arc',
            phase: basePhase,
            circuitNum: cNum,
            color: '#a855f7',
            centerX: xCenter,
            centerY: yCenter,
            radius: rTurn,
            startAngle: 0,
            endAngle: circuitDir > 0 ? (3 * Math.PI) / 2 : -(3 * Math.PI) / 2,
            anticlockwise: circuitDir <= 0,
            p0: pXwTurnStart,
            p1: { x: xCenter, y: 0, alt: alts.final, speed: sp.final, bank: 0, circuitNum: cNum },
            maxBank: circuitDir * maxBank,
            length: 1.5 * Math.PI * rTurn,
            startDist: 0,
            endDist: 0,
          });
          const pFinalStart = { x: xCenter, y: 0, alt: alts.final, speed: sp.final, bank: 0, phase: 'FINAL', circuitNum: cNum };
          const pThresh = { x: 0, y: 0, alt: 50, speed: sp.threshold, bank: 0, phase: 'FINAL', circuitNum: cNum };
          segs.push({ type: 'line', phase: 'FINAL', circuitNum: cNum, color: '#22c55e', p0: pFinalStart, p1: pThresh, length: Math.hypot(pThresh.x - pFinalStart.x, pThresh.y - pFinalStart.y), startDist: 0, endDist: 0 });
        } else if (globalEntryType === 'DOWNWIND') {
          const downwindPhase = circuitDir > 0 ? 'LEFT_DOWNWIND' : 'RIGHT_DOWNWIND';
          const pDwEntry = { x: (xBreak + xBase) / 2 + 2500, y: circuitDir * (spacing + 3500), alt: alts.initial, speed: sp.initial, bank: 0, phase: downwindPhase, circuitNum: cNum };
          const pDwMid = { x: (xBreak + xBase) / 2, y: circuitDir * spacing, alt: alts.downwind, speed: sp.downwind, bank: 0, phase: downwindPhase, circuitNum: cNum };
          segs.push({ type: 'line', phase: downwindPhase, circuitNum: cNum, color: '#f97316', p0: pDwEntry, p1: pDwMid, length: Math.hypot(pDwMid.x - pDwEntry.x, pDwMid.y - pDwEntry.y), startDist: 0, endDist: 0 });
        } else {
          const pIngressStart = { x: -9500, y: circuitDir * -1400, alt: alts.initial, speed: sp.initial, bank: 0, phase: 'UPWIND', circuitNum: cNum };
          const pIngressAlign = { x: -6500, y: 0, alt: alts.initial, speed: sp.initial, bank: 0, phase: 'UPWIND', circuitNum: cNum };
          const pBreak = { x: xBreak, y: 0, alt: alts.initial, speed: sp.initial, bank: 0, phase: 'UPWIND', circuitNum: cNum };
          segs.push({ type: 'bezier', phase: 'UPWIND', circuitNum: cNum, color: '#0284c7', p0: pIngressStart, cp1: { x: -8500, y: circuitDir * -1400 }, cp2: { x: -7500, y: 0 }, p1: pIngressAlign, length: 3100, startDist: 0, endDist: 0 });
          segs.push({ type: 'line', phase: 'UPWIND', circuitNum: cNum, color: '#0284c7', p0: pIngressAlign, p1: pBreak, length: Math.hypot(pBreak.x - pIngressAlign.x, pBreak.y - pIngressAlign.y), startDist: 0, endDist: 0 });
          const crosswindPhase = circuitDir > 0 ? 'LEFT_CROSSWIND' : 'RIGHT_CROSSWIND';
          segs.push({
            type: 'arc',
            phase: crosswindPhase,
            circuitNum: cNum,
            color: '#06b6d4',
            centerX: xBreak,
            centerY: circuitDir * rTurn,
            radius: rTurn,
            startAngle: circuitDir > 0 ? -Math.PI / 2 : Math.PI / 2,
            endAngle: circuitDir > 0 ? Math.PI / 2 : -Math.PI / 2,
            anticlockwise: circuitDir <= 0,
            p0: pBreak,
            p1: { x: xBreak, y: circuitDir * spacing, alt: alts.downwind, speed: sp.downwind, bank: 0, circuitNum: cNum },
            maxBank: circuitDir * maxBank,
            length: Math.PI * rTurn,
            startDist: 0,
            endDist: 0,
          });
        }
      } else {
        const prevX = segs.length > 0 ? segs[segs.length - 1].p1.x : 0;
        const pClimbStart = { x: prevX, y: 0, alt: 50, speed: sp.touchdown * 1.1, bank: 0, phase: 'UPWIND', circuitNum: cNum };
        const pBreak = { x: xBreak, y: 0, alt: alts.downwind, speed: sp.initial, bank: 0, phase: 'UPWIND', circuitNum: cNum };
        segs.push({ type: 'line', phase: 'UPWIND', circuitNum: cNum, color: '#0284c7', p0: pClimbStart, p1: pBreak, length: Math.hypot(pBreak.x - pClimbStart.x, pBreak.y - pClimbStart.y), startDist: 0, endDist: 0 });
        const crosswindPhase = circuitDir > 0 ? 'LEFT_CROSSWIND' : 'RIGHT_CROSSWIND';
        segs.push({
          type: 'arc',
          phase: crosswindPhase,
          circuitNum: cNum,
          color: '#06b6d4',
          centerX: xBreak,
          centerY: circuitDir * rTurn,
          radius: rTurn,
          startAngle: circuitDir > 0 ? -Math.PI / 2 : Math.PI / 2,
          endAngle: circuitDir > 0 ? Math.PI / 2 : -Math.PI / 2,
          anticlockwise: circuitDir <= 0,
          p0: { x: xBreak, y: 0, alt: alts.downwind, speed: sp.initial, bank: 0, circuitNum: cNum },
          p1: { x: xBreak, y: circuitDir * spacing, alt: alts.downwind, speed: sp.downwind, bank: 0, circuitNum: cNum },
          maxBank: circuitDir * maxBank,
          length: Math.PI * rTurn,
          startDist: 0,
          endDist: 0,
        });
      }

      if (!isFirst || (globalEntryType !== 'STRAIGHT_IN' && globalEntryType !== 'CROSSWIND')) {
        const downwindPhase = circuitDir > 0 ? 'LEFT_DOWNWIND' : 'RIGHT_DOWNWIND';
        const dwStartX = isFirst && globalEntryType === 'DOWNWIND' ? (xBreak + xBase) / 2 : xBreak;
        const pDwStart = { x: dwStartX, y: circuitDir * spacing, alt: alts.downwind, speed: sp.downwind, bank: 0, phase: downwindPhase, circuitNum: cNum };
        const pDwEnd = { x: xBase, y: circuitDir * spacing, alt: alts.downwind, speed: sp.downwind, bank: 0, phase: downwindPhase, circuitNum: cNum };
        segs.push({ type: 'line', phase: downwindPhase, circuitNum: cNum, color: '#f97316', p0: pDwStart, p1: pDwEnd, length: Math.hypot(pDwEnd.x - pDwStart.x, pDwEnd.y - pDwStart.y), startDist: 0, endDist: 0 });

        const basePhase = circuitDir > 0 ? 'LEFT_BASE' : 'RIGHT_BASE';
        segs.push({
          type: 'arc',
          phase: basePhase,
          circuitNum: cNum,
          color: '#a855f7',
          centerX: xBase,
          centerY: circuitDir * rTurn,
          radius: rTurn,
          startAngle: circuitDir > 0 ? Math.PI / 2 : -Math.PI / 2,
          endAngle: circuitDir > 0 ? (3 * Math.PI) / 2 : -(3 * Math.PI) / 2,
          anticlockwise: circuitDir <= 0,
          p0: { x: xBase, y: circuitDir * spacing, alt: alts.downwind, speed: sp.base, bank: 0, circuitNum: cNum },
          p1: { x: xBase, y: 0, alt: alts.final, speed: sp.final, bank: 0, circuitNum: cNum },
          maxBank: circuitDir * maxBank * 0.9,
          length: Math.PI * rTurn,
          startDist: 0,
          endDist: 0,
        });

        const pFinalStart = { x: xBase, y: 0, alt: alts.final, speed: sp.final, bank: 0, phase: 'FINAL', circuitNum: cNum };
        const pThresh = { x: 0, y: 0, alt: 50, speed: sp.threshold, bank: 0, phase: 'FINAL', circuitNum: cNum };
        segs.push({ type: 'line', phase: 'FINAL', circuitNum: cNum, color: '#22c55e', p0: pFinalStart, p1: pThresh, length: Math.hypot(pThresh.x - pFinalStart.x, pThresh.y - pFinalStart.y), startDist: 0, endDist: 0 });
      }

      const isTouchAndGo = !isLast;
      const pThreshRef = { x: 0, y: 0, alt: 50, speed: sp.threshold, bank: 0, phase: 'FINAL', circuitNum: cNum };
      const pTd = { x: tdDist, y: tdDev, alt: 0, speed: sp.touchdown, bank: 0, phase: isTouchAndGo ? 'TOUCH_AND_GO' : 'LANDING', circuitNum: cNum };

      tdMarks.push({
        circuitNum: cNum,
        passType: circ.passType || (isTouchAndGo ? 'T&G' : 'FULL STOP'),
        grade: circ.grade,
        score: circ.score,
        x: tdDist,
        y: tdDev,
        dist: tdDist,
        dev: tdDev,
        sink: tdSink,
        speed: sp.touchdown,
        pathDist: 0,
      });

      segs.push({
        type: 'line',
        phase: isTouchAndGo ? 'TOUCH_AND_GO' : 'LANDING',
        circuitNum: cNum,
        color: isTouchAndGo ? '#eab308' : '#ef4444',
        touchdownSink: tdSink,
        p0: pThreshRef,
        p1: pTd,
        length: Math.hypot(pTd.x - pThreshRef.x, pTd.y - pThreshRef.y),
        startDist: 0,
        endDist: 0,
      });

      if (isTouchAndGo) {
        const pRollEnd = { x: Math.min(rwLength - 200, tdDist + 750), y: tdDev * 0.2, alt: 0, speed: sp.touchdown * 1.05, bank: 0, phase: 'TOUCH_AND_GO', circuitNum: cNum };
        segs.push({
          type: 'line',
          phase: 'TOUCH_AND_GO',
          circuitNum: cNum,
          color: '#eab308',
          touchdownSink: tdSink,
          p0: pTd,
          p1: pRollEnd,
          length: Math.hypot(pRollEnd.x - pTd.x, pRollEnd.y - pTd.y),
          startDist: 0,
          endDist: 0,
        });
      } else {
        const pRollStop = { x: Math.min(rwLength - 100, tdDist + 1100), y: tdDev * 0.2, alt: 0, speed: sp.touchdown * 0.2, bank: 0, phase: 'LANDING', circuitNum: cNum };
        segs.push({
          type: 'line',
          phase: 'LANDING',
          circuitNum: cNum,
          color: '#ef4444',
          touchdownSink: tdSink,
          p0: pTd,
          p1: pRollStop,
          length: Math.hypot(pRollStop.x - pTd.x, pRollStop.y - pTd.y),
          startDist: 0,
          endDist: 0,
        });
      }
    }

    return finalizeGeometry(segs, tdMarks);
  }, [config, selectedCircuit]);

  const sampleSegment = useCallback(
    (seg: RsoSegment, rawT: number): RsoSampledPoint => {
      const t = Math.max(0, Math.min(1, rawT));
      let x = 0;
      let y = 0;
      let headingRad = 0;
      let bank = 0;
      let alt = 0;
      let speedVal = 0;

      if (seg.type === 'line') {
        x = seg.p0.x + (seg.p1.x - seg.p0.x) * t;
        y = seg.p0.y + (seg.p1.y - seg.p0.y) * t;
        alt = seg.p0.alt + (seg.p1.alt - seg.p0.alt) * t;
        speedVal = seg.p0.speed + (seg.p1.speed - seg.p0.speed) * t;
        const b0 = Number(seg.p0.bank) || 0;
        const b1 = Number(seg.p1.bank) || b0;
        bank = b0 + (b1 - b0) * t;

        const h0 = seg.p0.headingRad ?? Math.atan2(seg.p1.y - seg.p0.y, seg.p1.x - seg.p0.x);
        const h1 = seg.p1.headingRad ?? h0;
        let diff = (h1 - h0) % (2 * Math.PI);
        if (diff > Math.PI) diff -= 2 * Math.PI;
        if (diff < -Math.PI) diff += 2 * Math.PI;
        headingRad = h0 + diff * t;
      } else if (seg.type === 'bezier' && seg.cp1 && seg.cp2) {
        const mt = 1 - t;
        const mt2 = mt * mt;
        const mt3 = mt2 * mt;
        const t2 = t * t;
        const t3 = t2 * t;
        x = mt3 * seg.p0.x + 3 * mt2 * t * seg.cp1.x + 3 * mt * t2 * seg.cp2.x + t3 * seg.p1.x;
        y = mt3 * seg.p0.y + 3 * mt2 * t * seg.cp1.y + 3 * mt * t2 * seg.cp2.y + t3 * seg.p1.y;
        alt = seg.p0.alt + (seg.p1.alt - seg.p0.alt) * t;
        speedVal = seg.p0.speed + (seg.p1.speed - seg.p0.speed) * t;
        const dx = 3 * mt2 * (seg.cp1.x - seg.p0.x) + 6 * mt * t * (seg.cp2.x - seg.cp1.x) + 3 * t2 * (seg.p1.x - seg.cp2.x);
        const dy = 3 * mt2 * (seg.cp1.y - seg.p0.y) + 6 * mt * t * (seg.cp2.y - seg.cp1.y) + 3 * t2 * (seg.p1.y - seg.cp2.y);
        headingRad = Math.atan2(dy, dx);
        bank = Math.sin(t * Math.PI) * (seg.phase === 'UPWIND' ? 12 : 0);
      } else if (
        seg.type === 'arc' &&
        seg.centerX !== undefined &&
        seg.centerY !== undefined &&
        seg.radius !== undefined &&
        seg.startAngle !== undefined &&
        seg.endAngle !== undefined
      ) {
        const currentAngle = seg.startAngle + (seg.endAngle - seg.startAngle) * t;
        x = seg.centerX + seg.radius * Math.cos(currentAngle);
        y = seg.centerY + seg.radius * Math.sin(currentAngle);
        alt = seg.p0.alt + (seg.p1.alt - seg.p0.alt) * t;
        speedVal = seg.p0.speed + (seg.p1.speed - seg.p0.speed) * t;
        headingRad = seg.anticlockwise ? currentAngle - Math.PI / 2 : currentAngle + Math.PI / 2;
        bank = Math.sin(t * Math.PI) * (seg.maxBank ?? 0);
      }

      let sink = 0;
      if (seg.length > 0) {
        const dAlt = (seg.p1?.alt ?? alt) - (seg.p0?.alt ?? alt);
        const groundSpeedMps = Math.max(20, (speedVal || 150) * 0.514444);
        const segDurationSec = seg.length / groundSpeedMps;
        sink = (dAlt / segDurationSec) * 60;
      }

      if ((seg.phase === 'TOUCH_AND_GO' || seg.phase === 'LANDING') && alt <= 50) {
        sink = Number(seg.touchdownSink) || Number(config.touchdownSink) || -180;
      }

      return {
        x,
        y,
        alt,
        speed: speedVal,
        bank,
        headingRad,
        headingDeg: (headingRad * 180) / Math.PI,
        phase: seg.phase,
        circuitNum: seg.circuitNum || 1,
        color: seg.color,
        sink,
      };
    },
    [config.touchdownSink]
  );

  const samplePoint = useCallback(
    (dist: number): RsoSampledPoint | null => {
      if (!segments || segments.length === 0) return null;
      if (dist <= 0) return sampleSegment(segments[0], 0);
      if (dist >= totalLength) return sampleSegment(segments[segments.length - 1], 1);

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
      const localT = Math.max(0, Math.min(1, (dist - targetSeg.startDist) / segLen));
      return sampleSegment(targetSeg, localT);
    },
    [sampleSegment, segments, totalLength]
  );

  const drawOverheadScope = useCallback(
    (canvas: HTMLCanvasElement, prog: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const targetW = Math.round((rect.width || 800) * dpr);
      const targetH = Math.round(
        (rect.height || (viewModeRef.current === 'overhead' ? 500 : 360)) * dpr
      );
      if (rect.width > 0 && rect.height > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const side = config.patternType ?? 'STRAIGHT_IN';
      const isLeft = side === 'LEFT';
      const isRight = side === 'RIGHT';
      const spacing = Number(config.spacingM) || 2778;
      const rwLength = Number(config.runwayLength) || 3000;
      const rwWidth = Math.max(220, (Number(config.runwayWidth) || 60) * 4);

      const worldMinX = -10500;
      const worldMaxX = Math.max(5500, rwLength + 2500);
      const worldMinY = isRight ? -spacing * 1.5 : -1800;
      const worldMaxY = isLeft ? spacing * 1.5 : isRight ? 1800 : 2500;

      const worldW = worldMaxX - worldMinX;
      const worldH = worldMaxY - worldMinY;
      const scale = Math.min(w / worldW, h / worldH) * 0.9;
      const offsetX = (w - worldW * scale) / 2 - worldMinX * scale;
      const offsetY = (h - worldH * scale) / 2 + worldMaxY * scale;

      const toScreen = (wx: number, wy: number) => ({
        x: offsetX + wx * scale,
        y: offsetY - wy * scale,
      });

      // 1. Grid
      ctx.strokeStyle = 'rgba(30, 58, 100, 0.45)';
      ctx.lineWidth = 1 * dpr;
      ctx.setLineDash([4 * dpr, 6 * dpr]);
      ctx.font = `bold ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
      ctx.textAlign = 'center';

      [-10000, -5000, 0, 5000].forEach((gx) => {
        const topP = toScreen(gx, worldMaxY);
        const botP = toScreen(gx, worldMinY);
        ctx.beginPath();
        ctx.moveTo(topP.x, topP.y);
        ctx.lineTo(botP.x, botP.y);
        ctx.stroke();
        ctx.fillText(`${gx}`, topP.x, h - 10 * dpr);
      });

      // 2. NM spacing lines
      [1.0, 1.5, 2.0, 2.5, 3.0, 3.5].forEach((nm) => {
        const distM = nm * 1852;
        const sign = isRight ? -1 : 1;
        const yPos = sign * distM;
        if (yPos >= worldMinY && yPos <= worldMaxY) {
          const pStart = toScreen(worldMinX, yPos);
          const pEnd = toScreen(worldMaxX, yPos);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = 1 * dpr;
          ctx.setLineDash([6 * dpr, 6 * dpr]);
          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(pEnd.x, pEnd.y);
          ctx.stroke();

          const labelText = `${nm.toFixed(1)} NM (${isRight ? 'RIGHT' : 'LEFT'} DW)`;
          ctx.font = `bold ${Math.round(9.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
          const textW = ctx.measureText(labelText).width;
          const badgeW = Math.max(130 * dpr, textW + 16 * dpr);
          const badgeH = 18 * dpr;
          const badgeX = pStart.x + 140 * dpr;
          const badgeY = pStart.y - 12 * dpr;

          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
          ctx.lineWidth = 1 * dpr;
          ctx.setLineDash([]);
          ctx.fillRect(badgeX - badgeW / 2, badgeY - badgeH / 2, badgeW, badgeH);
          ctx.strokeRect(badgeX - badgeW / 2, badgeY - badgeH / 2, badgeW, badgeH);

          ctx.fillStyle = '#38bdf8';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(labelText, badgeX, badgeY);
        }
      });

      // 3. Extended Centerline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1.5 * dpr;
      ctx.setLineDash([10 * dpr, 8 * dpr]);
      const extP0 = toScreen(-7000, 0);
      const extP1 = toScreen(0, 0);
      ctx.beginPath();
      ctx.moveTo(extP0.x, extP0.y);
      ctx.lineTo(extP1.x, extP1.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4. Parallel runway
      if (config.parallelRunwayId && config.latOffsetM) {
        const pRwY = Number(config.latOffsetM);
        const pRwP0 = toScreen(0, pRwY - rwWidth / 2);
        const pRwP1 = toScreen(rwLength, pRwY - rwWidth / 2);
        const pRwP2 = toScreen(rwLength, pRwY + rwWidth / 2);
        const pRwP3 = toScreen(0, pRwY + rwWidth / 2);

        ctx.fillStyle = 'rgba(30, 41, 59, 0.7)';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath();
        ctx.moveTo(pRwP0.x, pRwP0.y);
        ctx.lineTo(pRwP1.x, pRwP1.y);
        ctx.lineTo(pRwP2.x, pRwP2.y);
        ctx.lineTo(pRwP3.x, pRwP3.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = `bold ${Math.round(11 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const pLabelP = toScreen(-60, pRwY);
        ctx.fillText(config.parallelRunwayId, pLabelP.x, pLabelP.y);
      }

      // Active runway
      const rwP0 = toScreen(0, -rwWidth / 2);
      const rwP1 = toScreen(rwLength, -rwWidth / 2);
      const rwP2 = toScreen(rwLength, rwWidth / 2);
      const rwP3 = toScreen(0, rwWidth / 2);
      ctx.fillStyle = '#0b1120';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.moveTo(rwP0.x, rwP0.y);
      ctx.lineTo(rwP1.x, rwP1.y);
      ctx.lineTo(rwP2.x, rwP2.y);
      ctx.lineTo(rwP3.x, rwP3.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const threshP0 = toScreen(0, -rwWidth / 2);
      const threshP1 = toScreen(0, rwWidth / 2);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3.5 * dpr;
      ctx.beginPath();
      ctx.moveTo(threshP0.x, threshP0.y);
      ctx.lineTo(threshP1.x, threshP1.y);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      const numKeys = 8;
      const keyLenM = Math.max(90, rwLength * 0.035);
      const keyStep = rwWidth / (numKeys + 1);
      for (let k = 1; k <= numKeys; k++) {
        const ky = -rwWidth / 2 + k * keyStep;
        const kp0 = toScreen(8, ky - keyStep * 0.32);
        const kp1 = toScreen(keyLenM, ky + keyStep * 0.32);
        ctx.fillRect(kp0.x, kp0.y, kp1.x - kp0.x, kp1.y - kp0.y);
      }

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.5 * dpr;
      ctx.setLineDash([16 * dpr, 12 * dpr]);
      const clStart = toScreen(keyLenM + 30, 0);
      const clEnd = toScreen(rwLength - 30, 0);
      ctx.beginPath();
      ctx.moveTo(clStart.x, clStart.y);
      ctx.lineTo(clEnd.x, clEnd.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const rwyLabelP = toScreen(-70, 0);
      ctx.font = `bold ${Math.round(12 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(config.runwayId || '06L', rwyLabelP.x, rwyLabelP.y);

      if (config.reciprocalId) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.7)';
        ctx.font = `bold ${Math.round(11 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = 'left';
        const recipLabelP = toScreen(rwLength + 50, 0);
        ctx.fillText(config.reciprocalId, recipLabelP.x, recipLabelP.y);
      }

      // 5. Flight Path Dots
      const numSampleDots = 260;
      for (let i = 0; i <= numSampleDots; i++) {
        const pt = samplePoint((i / numSampleDots) * totalLength);
        if (!pt) continue;
        const sPos = toScreen(pt.x, pt.y);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(sPos.x, sPos.y, 2.5 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Traveled Glowing Trail
      const currentDist = prog * totalLength;
      const activeDots = Math.floor(prog * numSampleDots);
      if (activeDots > 0) {
        ctx.save();
        ctx.shadowBlur = 8 * dpr;
        ctx.shadowColor = '#38bdf8';
        ctx.fillStyle = '#ffffff';
        for (let i = 0; i <= activeDots; i++) {
          const pt = samplePoint((i / numSampleDots) * totalLength);
          if (!pt) continue;
          const sPos = toScreen(pt.x, pt.y);
          ctx.beginPath();
          ctx.arc(sPos.x, sPos.y, 3.2 * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      const currentPt = samplePoint(currentDist);
      const curCircuitNum = currentPt?.circuitNum || 1;

      // 7. Speed callout badges
      const activeCircuitConfig =
        config.circuits && config.circuits.length > 0
          ? config.circuits.find((c) => Number(c.circuitNum) === curCircuitNum) ||
            config.circuits[0]
          : null;
      const curSp = activeCircuitConfig?.speeds || config.speeds;
      const activeSpacing = Number(activeCircuitConfig?.spacingM) || spacing;

      const callouts: Array<{
        text: string;
        x: number;
        y: number;
        offsetY: number;
        offsetX?: number;
        color: string;
      }> = [];

      if (config.entryType === 'CROSSWIND') {
        callouts.push({
          text: `Final: ${Math.round(curSp.final ?? 158)}kt`,
          x: -600,
          y: 0,
          offsetY: -35 * dpr,
          color: '#22c55e',
        });
      } else if (config.entryType === 'STRAIGHT_IN') {
        callouts.push({
          text: `Final: ${Math.round(curSp.final ?? 124)}kt`,
          x: -2200,
          y: 0,
          offsetY: -35 * dpr,
          color: '#22c55e',
        });
      } else {
        callouts.push(
          {
            text: `Break: ${Math.round(curSp.initial ?? 328)}kt`,
            x: rwLength,
            y: 0,
            offsetY: -38 * dpr,
            color: '#0284c7',
          },
          {
            text: `DW: ${Math.round(curSp.downwind ?? 170)}kt`,
            x: rwLength * 0.4,
            y: (isRight ? -1 : 1) * activeSpacing,
            offsetY: isRight ? -25 * dpr : 25 * dpr,
            color: '#f97316',
          },
          {
            text: `Base: ${Math.round(curSp.base ?? 154)}kt`,
            x: -1500,
            y: (isRight ? -1 : 1) * activeSpacing * 0.5,
            offsetY: 0,
            offsetX: -60 * dpr,
            color: '#a855f7',
          },
          {
            text: `Final: ${Math.round(curSp.final ?? 124)}kt`,
            x: -800,
            y: 0,
            offsetY: -35 * dpr,
            color: '#22c55e',
          }
        );
      }

      callouts.forEach((c) => {
        const p = toScreen(c.x, c.y);
        const bx = p.x + (c.offsetX || 0);
        const by = p.y - (c.offsetY || 0);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 1.5 * dpr;
        const bW = 86 * dpr;
        const bH = 22 * dpr;
        ctx.fillRect(bx - bW / 2, by - bH / 2, bW, bH);
        ctx.strokeRect(bx - bW / 2, by - bH / 2, bW, bH);
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.text, bx, by);
      });

      // 8. Touchdown markers
      touchdownMarks.forEach((td) => {
        const tdScreen = toScreen(td.x, td.y);
        const isStop = (td.passType || '').includes('STOP') || td.passType === 'FULL STOP';
        const markColor = isStop ? '#ef4444' : '#eab308';
        ctx.strokeStyle = markColor;
        ctx.lineWidth = 3.5 * dpr;
        const xSize = 9 * dpr;
        ctx.beginPath();
        ctx.moveTo(tdScreen.x - xSize, tdScreen.y - xSize);
        ctx.lineTo(tdScreen.x + xSize, tdScreen.y + xSize);
        ctx.moveTo(tdScreen.x + xSize, tdScreen.y - xSize);
        ctx.lineTo(tdScreen.x - xSize, tdScreen.y + xSize);
        ctx.stroke();

        const badgeText = `TD #${td.circuitNum} ${td.passType} (${Math.round(td.dist)}m)`;
        ctx.font = `bold ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        const tWidth = ctx.measureText(badgeText).width + 12 * dpr;
        const tHeight = 16 * dpr;
        const tX = tdScreen.x;
        const tY = tdScreen.y - (24 + (td.circuitNum - 1) * 20) * dpr;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
        ctx.strokeStyle = markColor;
        ctx.lineWidth = 1 * dpr;
        ctx.fillRect(tX - tWidth / 2, tY - tHeight / 2, tWidth, tHeight);
        ctx.strokeRect(tX - tWidth / 2, tY - tHeight / 2, tWidth, tHeight);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, tX, tY);
      });

      // 9. Aircraft silhouette
      if (currentPt) {
        const planeScreen = toScreen(currentPt.x, currentPt.y);
        ctx.save();
        ctx.translate(planeScreen.x, planeScreen.y);
        ctx.rotate(-currentPt.headingRad + Math.PI / 2);
        const bankRad = (currentPt.bank * Math.PI) / 180;
        ctx.scale(Math.max(0.35, Math.abs(Math.cos(bankRad))), 1);

        const targetLengthPx = 46 * dpr;
        const scaleFactor = targetLengthPx / (aircraftMeta.h || 769);

        if (aircraftPath2D) {
          ctx.save();
          ctx.scale(scaleFactor, scaleFactor);
          ctx.translate(-aircraftMeta.cx, -aircraftMeta.cy);
          ctx.fillStyle = '#ffffff';
          ctx.fill(aircraftPath2D);
          ctx.strokeStyle = '#020617';
          ctx.lineWidth = 18 / (scaleFactor * 100);
          ctx.stroke(aircraftPath2D);
          ctx.restore();
        } else {
          const jSize = 22 * dpr;
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#020617';
          ctx.lineWidth = 2 * dpr;
          ctx.beginPath();
          ctx.moveTo(0, -jSize);
          ctx.lineTo(jSize * 0.7, jSize * 0.5);
          ctx.lineTo(0, jSize * 0.75);
          ctx.lineTo(-jSize * 0.7, jSize * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    },
    [aircraftMeta, aircraftPath2D, config, samplePoint, totalLength, touchdownMarks]
  );

  const drawVerticalProfile = useCallback(
    (canvas: HTMLCanvasElement, prog: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const targetW = Math.round((rect.width || 800) * dpr);
      const targetH = Math.round(
        (rect.height || (viewModeRef.current === 'profile' ? 420 : 170)) * dpr
      );
      if (rect.width > 0 && rect.height > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const padLeft = 84 * dpr;
      const padRight = 24 * dpr;
      const padTop = 24 * dpr;
      const padBottom = 28 * dpr;
      const plotW = Math.max(10, w - padLeft - padRight);
      const plotH = Math.max(10, h - padTop - padBottom);

      const initialAlt = Number(config.altitudes?.initial) || 1500;
      const downwindAlt = Number(config.altitudes?.downwind) || 1200;
      const highestAlt = Math.max(
        initialAlt,
        downwindAlt,
        ...segments.map((s) => Math.max(s.p0?.alt || 0, s.p1?.alt || 0))
      );
      const maxAlt = Math.max(1500, Math.ceil((highestAlt * 1.15) / 500) * 500);
      const currentDist = prog * totalLength;
      const toProfX = (dist: number) => padLeft + (dist / Math.max(1, totalLength)) * plotW;
      const toProfY = (alt: number) => h - padBottom - (Math.max(0, alt) / maxAlt) * plotH;

      const altLevels: Array<{ alt: number; label: string; major: boolean; color: string }> = [
        { alt: 0, label: '0 FT (GND)', major: true, color: 'rgba(71, 85, 105, 0.8)' },
      ];
      const step = maxAlt <= 2500 ? 500 : 1000;
      for (let a = step; a <= maxAlt; a += step) {
        altLevels.push({ alt: a, label: `${a} FT`, major: false, color: 'rgba(30, 58, 100, 0.4)' });
      }

      const circuits = config.circuits || [];
      if (selectedCircuit === 'ALL' && circuits.length > 1) {
        circuits.forEach((c) => {
          const cDw = Number(c.altitudes?.downwind) || 0;
          if (cDw > 100 && !altLevels.some((l) => Math.abs(l.alt - cDw) < 25)) {
            altLevels.push({
              alt: cDw,
              label: `${Math.round(cDw)} FT (C${c.circuitNum} DW)`,
              major: false,
              color: 'rgba(249, 115, 22, 0.45)',
            });
          }
        });
      } else if (downwindAlt > 100 && !altLevels.some((l) => Math.abs(l.alt - downwindAlt) < 25)) {
        altLevels.push({
          alt: downwindAlt,
          label: `${Math.round(downwindAlt)} FT (DW)`,
          major: false,
          color: 'rgba(249, 115, 22, 0.45)',
        });
      }

      if (initialAlt > 100 && !altLevels.some((l) => Math.abs(l.alt - initialAlt) < 25)) {
        altLevels.push({
          alt: initialAlt,
          label: `${Math.round(initialAlt)} FT (PAT)`,
          major: true,
          color: 'rgba(56, 189, 248, 0.45)',
        });
      }

      altLevels.sort((a, b) => a.alt - b.alt);

      ctx.font = `bold ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textBaseline = 'middle';

      altLevels.forEach((lvl) => {
        const py = toProfY(lvl.alt);
        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = (lvl.major ? 1.5 : 1) * dpr;
        ctx.setLineDash(lvl.alt === 0 ? [] : [4 * dpr, 6 * dpr]);
        ctx.beginPath();
        ctx.moveTo(padLeft, py);
        ctx.lineTo(w - padRight, py);
        ctx.stroke();

        ctx.fillStyle =
          lvl.alt === initialAlt
            ? '#38bdf8'
            : lvl.alt === downwindAlt
              ? '#fb923c'
              : lvl.alt === 0
                ? '#94a3b8'
                : 'rgba(148, 163, 184, 0.7)';
        ctx.textAlign = 'right';
        ctx.fillText(lvl.label, padLeft - 8 * dpr, py);
      });
      ctx.setLineDash([]);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      phaseZones.forEach((zone, idx) => {
        const sx = toProfX(zone.startDist);
        const ex = toProfX(zone.endDist);
        if (idx > 0) {
          ctx.strokeStyle = 'rgba(51, 65, 85, 0.3)';
          ctx.lineWidth = 1 * dpr;
          ctx.setLineDash([2 * dpr, 4 * dpr]);
          ctx.beginPath();
          ctx.moveTo(sx, padTop);
          ctx.lineTo(sx, h - padBottom);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const midX = (sx + ex) / 2;
        if (ex - sx > 28 * dpr) {
          let shortName = zone.phase.replace('LEFT_', '').replace('RIGHT_', '');
          if (shortName === 'TOUCH_AND_GO') shortName = 'T&G';
          if (zone.circuitNum && selectedCircuit === 'ALL' && (config.circuits?.length || 0) > 1) {
            shortName = `C${zone.circuitNum}:${shortName}`;
          }
          ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
          ctx.font = `bold ${Math.round(8 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
          ctx.fillText(shortName, midX, h - padBottom + 6 * dpr);
        }
      });

      finalApproaches.forEach((fa) => {
        const sx = toProfX(fa.startDist);
        const ex = toProfX(fa.endDist);
        const startY = toProfY(fa.startAlt || 350);
        const endY = toProfY(fa.endAlt || 50);

        ctx.strokeStyle = 'rgba(34, 197, 94, 0.35)';
        ctx.lineWidth = 1.5 * dpr;
        ctx.setLineDash([6 * dpr, 4 * dpr]);
        ctx.beginPath();
        ctx.moveTo(sx, startY);
        ctx.lineTo(ex, endY);
        ctx.stroke();
        ctx.setLineDash([]);

        const badgeX = (sx + ex) / 2;
        const badgeY = (startY + endY) / 2 - 12 * dpr;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.5)';
        ctx.lineWidth = 1 * dpr;
        const gsW = 44 * dpr;
        const gsH = 14 * dpr;
        ctx.fillRect(badgeX - gsW / 2, badgeY - gsH / 2, gsW, gsH);
        ctx.strokeRect(badgeX - gsW / 2, badgeY - gsH / 2, gsW, gsH);
        ctx.fillStyle = '#4ade80';
        ctx.font = `bold ${Math.round(8 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('3.0° GS', badgeX, badgeY);
      });

      const numProfDots = 220;
      ctx.lineWidth = 2.5 * dpr;
      for (let i = 0; i < numProfDots; i++) {
        const d0 = (i / numProfDots) * totalLength;
        const d1 = ((i + 1) / numProfDots) * totalLength;
        const pt0 = samplePoint(d0);
        const pt1 = samplePoint(d1);
        if (!pt0 || !pt1) continue;
        ctx.strokeStyle = pt0.color;
        ctx.beginPath();
        ctx.moveTo(toProfX(d0), toProfY(pt0.alt));
        ctx.lineTo(toProfX(d1), toProfY(pt1.alt));
        ctx.stroke();
      }

      const activeProfStep = Math.floor(prog * numProfDots);
      if (activeProfStep > 0) {
        ctx.save();
        ctx.shadowBlur = 8 * dpr;
        ctx.shadowColor = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3 * dpr;
        ctx.beginPath();
        for (let i = 0; i <= activeProfStep; i++) {
          const d = (i / numProfDots) * totalLength;
          const pt = samplePoint(d);
          if (!pt) continue;
          const px = toProfX(d);
          const py = toProfY(pt.alt);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }

      touchdownMarks.forEach((td) => {
        const tdDistAlongPath =
          td.pathDist ?? (td.circuitNum / Math.max(1, touchdownMarks.length)) * totalLength;
        const tdX = toProfX(tdDistAlongPath);
        const tdY = toProfY(0);
        const isStop = (td.passType || '').includes('STOP') || td.passType === 'FULL STOP';
        const markColor = isStop ? '#ef4444' : '#eab308';

        ctx.fillStyle = markColor;
        ctx.beginPath();
        ctx.arc(tdX, tdY, 4 * dpr, 0, Math.PI * 2);
        ctx.fill();

        const tdText = `TD #${td.circuitNum || 1} ${isStop ? 'STOP' : 'T&G'}`;
        ctx.font = `bold ${Math.round(8.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        const tdW = ctx.measureText(tdText).width + 10 * dpr;
        const tdH = 15 * dpr;
        const bY = tdY - 14 * dpr;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = markColor;
        ctx.lineWidth = 1 * dpr;
        ctx.fillRect(tdX - tdW / 2, bY - tdH / 2, tdW, tdH);
        ctx.strokeRect(tdX - tdW / 2, bY - tdH / 2, tdW, tdH);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tdText, tdX, bY);
      });

      const curPt = samplePoint(currentDist);
      if (curPt) {
        const curX = toProfX(currentDist);
        const curY = toProfY(curPt.alt);
        ctx.save();
        ctx.translate(curX, curY);

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1.5 * dpr;
        const jetSize = 9 * dpr;
        ctx.beginPath();
        ctx.moveTo(jetSize * 1.2, 0);
        ctx.lineTo(-jetSize * 0.8, -jetSize * 0.6);
        ctx.lineTo(-jetSize * 0.4, 0);
        ctx.lineTo(-jetSize * 0.8, jetSize * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const altText = `${Math.round(curPt.alt)} FT`;
        ctx.font = `bold ${Math.round(9 * dpr)}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        const altW = 52 * dpr;
        const altH = 15 * dpr;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
        ctx.strokeStyle = curPt.color || '#38bdf8';
        ctx.lineWidth = 1.5 * dpr;
        ctx.fillRect(-altW / 2, -16 * dpr - altH / 2, altW, altH);
        ctx.strokeRect(-altW / 2, -16 * dpr - altH / 2, altW, altH);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(altText, 0, -16 * dpr);
        ctx.restore();
      }
    },
    [config, finalApproaches, phaseZones, samplePoint, segments, selectedCircuit, totalLength, touchdownMarks]
  );

  const drawAll = useCallback(
    (prog: number) => {
      const currentPt = samplePoint(prog * totalLength);
      if (currentPt) {
        const now = performance.now();
        if (now - lastHudUpdateRef.current > 45 || !isPlayingRef.current) {
          lastHudUpdateRef.current = now;
          setTelemetryHud({
            phase: currentPt.phase,
            circuitNum: currentPt.circuitNum,
            speed: Math.round(currentPt.speed),
            alt: Math.round(currentPt.alt),
            bank: Math.round(currentPt.bank),
            sink: Math.round(currentPt.sink),
          });
        }

        if (currentPt.phase === 'TOUCH_AND_GO' || currentPt.phase === 'LANDING') {
          if (lastToastCircuitRef.current !== currentPt.circuitNum) {
            lastToastCircuitRef.current = currentPt.circuitNum;
            const match =
              touchdownMarks.find((m) => m.circuitNum === currentPt.circuitNum) ||
              touchdownMarks[0] ||
              null;
            setActiveTouchdownToast(match);
          }
        } else if (lastToastCircuitRef.current !== null) {
          lastToastCircuitRef.current = null;
          setActiveTouchdownToast(null);
        }
      }

      const mode = viewModeRef.current;
      if ((mode === 'dual' || mode === 'overhead') && overheadCanvasRef.current) {
        drawOverheadScope(overheadCanvasRef.current, prog);
      }
      if ((mode === 'dual' || mode === 'profile') && profileCanvasRef.current) {
        drawVerticalProfile(profileCanvasRef.current, prog);
      }
    },
    [drawOverheadScope, drawVerticalProfile, samplePoint, totalLength, touchdownMarks]
  );

  // Reset when passId changes
  useEffect(() => {
    setSelectedCircuit(defaultSelected);
    progressRef.current = 0;
    lastProgressStateSyncRef.current = 0;
    syncProgressDom(0);
    setProgress(0);
    setIsPlaying(true);
    lastToastCircuitRef.current = null;
    setActiveTouchdownToast(null);
  }, [passId, defaultSelected, syncProgressDom]);

  // ResizeObserver
  useEffect(() => {
    const rafId = requestAnimationFrame(() => drawAll(progressRef.current));
    const observers: ResizeObserver[] = [];

    if (typeof ResizeObserver !== 'undefined') {
      [overheadCanvasRef.current, profileCanvasRef.current].forEach((el) => {
        if (el) {
          const ro = new ResizeObserver(() => drawAll(progressRef.current));
          ro.observe(el);
          observers.push(ro);
        }
      });
    }
    const handleResize = () => drawAll(progressRef.current);
    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(rafId);
      observers.forEach((ro) => ro.disconnect());
      window.removeEventListener('resize', handleResize);
    };
  }, [drawAll, viewMode]);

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

      const numCircuits =
        selectedCircuit === 'ALL' && (config.circuits?.length || 0) > 1
          ? config.circuits.length
          : 1;
      const baseDuration = numCircuits > 1 ? 16 * numCircuits : 22;
      const duration = baseDuration / (speedRef.current || 1);
      let nextProg = progressRef.current + delta / duration;
      if (nextProg > 1) nextProg = 0;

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
  }, [isPlaying, drawAll, selectedCircuit, config.circuits, syncProgressDom]);

  const handleSelectCircuit = (c: 'ALL' | number) => {
    setSelectedCircuit(c);
    progressRef.current = 0;
    lastProgressStateSyncRef.current = performance.now();
    syncProgressDom(0);
    setProgress(0);
    lastToastCircuitRef.current = null;
    setActiveTouchdownToast(null);
  };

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

  const isRightPattern = config.patternType === 'RIGHT';
  const runwayHdg = Math.round(config.runwayHeading || 0);

  return (
    <div className="w-full bg-[#080d16] border border-stone-800 rounded-2xl p-4 text-white shadow-2xl relative overflow-hidden select-none font-mono">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3 pb-3 border-b border-stone-800/80">
        <div>
          <div className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
            <span>
              Flight Replay Telemetry — {config.pilot} [{config.aircraft}]
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-0.5">
            Reference: <span className="text-stone-200">{config.facilityName}</span> | Pattern:{' '}
            <span className="text-cyan-300">{config.trafficType}</span> | Active Runway:{' '}
            <span className="text-amber-300 font-bold">{config.runwayId}</span> ({runwayHdg}°)
          </div>
        </div>

        {/* Scope View Mode Selector */}
        <div className="inline-flex p-1 bg-black/60 border border-stone-800 rounded-xl text-xs font-bold self-start md:self-auto">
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

      {/* Multi-Circuit Selector & Pattern Legend */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 pb-2 border-b border-stone-800/60">
        {circuitsList.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-black/60 border border-stone-800 rounded-xl text-xs">
            <span className="text-[10px] uppercase font-bold text-stone-400 px-2">
              Flight Loops:
            </span>
            <button
              type="button"
              onClick={() => handleSelectCircuit('ALL')}
              className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] transition flex items-center gap-1 ${
                selectedCircuit === 'ALL'
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-sm'
                  : 'bg-stone-800/60 text-stone-400 border-transparent hover:text-white'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
              <span>All Circuits ({circuitsList.length})</span>
            </button>
            {circuitsList.map((c) => (
              <button
                key={c.circuitNum}
                type="button"
                onClick={() => handleSelectCircuit(c.circuitNum)}
                className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] transition flex items-center gap-1 ${
                  selectedCircuit === c.circuitNum
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm'
                    : 'bg-stone-800/60 text-stone-400 border-transparent hover:text-white'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    c.passType === 'FULL STOP' ? 'bg-rose-400' : 'bg-amber-400'
                  }`}
                />
                <span>
                  #{c.circuitNum} {c.passType || 'T&G'} ({Number(c.score).toFixed(1)})
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] bg-black/40 border border-stone-800 px-3 py-1.5 rounded-lg">
          <div className="flex items-center gap-1.5 text-sky-400">
            <span className="w-2 h-2 rounded-full bg-[#0284c7]" />
            <span>UPWIND</span>
          </div>
          <div className="flex items-center gap-1.5 text-cyan-300">
            <span className="w-2 h-2 rounded-full bg-[#06b6d4]" />
            <span>{isRightPattern ? 'RIGHT' : 'LEFT'}_CROSSWIND</span>
          </div>
          <div className="flex items-center gap-1.5 text-orange-400">
            <span className="w-2 h-2 rounded-full bg-[#f97316]" />
            <span>{isRightPattern ? 'RIGHT' : 'LEFT'}_DOWNWIND</span>
          </div>
          <div className="flex items-center gap-1.5 text-purple-400">
            <span className="w-2 h-2 rounded-full bg-[#a855f7]" />
            <span>{isRightPattern ? 'RIGHT' : 'LEFT'}_BASE</span>
          </div>
          <div className="flex items-center gap-1.5 text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-[#22c55e]" />
            <span>FINAL</span>
          </div>
          <div className="flex items-center gap-1.5 text-amber-400">
            <span className="w-2 h-2 rounded-full bg-[#eab308]" />
            <span>T&amp;G</span>
          </div>
          <div className="flex items-center gap-1.5 text-rose-400">
            <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
            <span>STOP</span>
          </div>
        </div>
      </div>

      {/* Live Telemetry Ticker */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3 text-xs">
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Phase</span>
          <span className="font-bold text-cyan-300 text-[11px] truncate block">
            {selectedCircuit === 'ALL' && circuitsList.length > 1
              ? `C${telemetryHud.circuitNum}: `
              : ''}
            {telemetryHud.phase}
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Airspeed</span>
          <span className="font-bold text-cyan-400 tabular-nums">{telemetryHud.speed} kt</span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-stone-800 text-center">
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Pattern Alt</span>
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
          <span className="text-[9px] text-stone-500 uppercase block font-semibold">Vertical Speed</span>
          <span
            className={`font-bold tabular-nums ${
              telemetryHud.sink > 80
                ? 'text-emerald-400'
                : telemetryHud.sink < -400
                  ? 'text-amber-400'
                  : 'text-purple-300'
            }`}
          >
            {telemetryHud.sink > 50 ? '+' : ''}
            {telemetryHud.sink} fpm
          </span>
        </div>
      </div>

      {/* 1. Overhead Radar Scope */}
      {(viewMode === 'dual' || viewMode === 'overhead') && (
        <div
          className={`relative w-full bg-[#050911] rounded-xl border border-stone-800/80 overflow-hidden flex items-center justify-center shadow-inner ${
            viewMode === 'overhead' ? 'h-[500px]' : 'h-[360px]'
          }`}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.06)_0%,transparent_70%)] pointer-events-none" />
          <canvas ref={overheadCanvasRef} className="w-full h-full block cursor-crosshair" />

          {/* Runway & Compass Heading Badge */}
          <div className="absolute top-3 left-3 flex items-center gap-2.5 bg-black/80 backdrop-blur-md border border-stone-800/90 px-2.5 py-1.5 rounded-xl text-xs shadow-2xl pointer-events-none z-10 font-mono">
            <div className="relative w-11 h-11 rounded-full border border-cyan-500/40 bg-slate-950 flex items-center justify-center shadow-inner shrink-0 overflow-hidden">
              <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[7px] font-black text-rose-400 leading-none">
                N
              </span>
              <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 text-[6px] text-stone-500 leading-none">
                S
              </span>
              <span className="absolute top-1/2 left-0.5 -translate-y-1/2 text-[6px] text-stone-500 leading-none">
                W
              </span>
              <span className="absolute top-1/2 right-0.5 -translate-y-1/2 text-[6px] text-stone-500 leading-none">
                E
              </span>
              <div className="absolute inset-x-1.5 top-1/2 h-[1px] bg-stone-800/80" />
              <div className="absolute inset-y-1.5 left-1/2 w-[1px] bg-stone-800/80" />
              <div
                className="absolute inset-0 flex items-center justify-center"
                style={{ transform: `rotate(${runwayHdg}deg)` }}
              >
                <div className="relative w-2 h-7 bg-stone-700 border border-amber-400/90 rounded-[1px] flex flex-col justify-between items-center py-0.5 shadow-sm">
                  <div className="w-[1px] h-1 bg-white" />
                  <div className="w-[1px] h-1 bg-white" />
                  <div className="absolute -top-0.5 w-2.5 h-[1.5px] bg-emerald-400" />
                </div>
                <div className="absolute -top-1 text-emerald-400">
                  <svg className="w-2.5 h-2.5 fill-current drop-shadow" viewBox="0 0 24 24">
                    <path d="M12 2L5 14h14z" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-center leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-[8.5px] text-stone-400 uppercase font-semibold">RWY</span>
                <span className="px-1.5 py-0.5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded font-black text-[11px]">
                  {config.runwayId}
                </span>
                {config.reciprocalId && (
                  <span className="text-stone-500 text-[10px]">/ {config.reciprocalId}</span>
                )}
              </div>
              <div className="text-[11px] font-bold text-white mt-0.5">
                {String(runwayHdg).padStart(3, '0')}°{' '}
                <span className="text-[9px] text-stone-400 font-normal">MAG</span>
              </div>
              <div className="text-[9px] text-stone-400 mt-0.5">
                {config.runwayLength.toLocaleString()}m × {Math.round(config.runwayWidth)}m{' '}
                <span className="text-cyan-400 font-semibold ml-0.5">({config.patternType})</span>
              </div>
            </div>
          </div>

          {/* Touchdown Toast Overlay */}
          {activeTouchdownToast && (
            <div className="absolute top-3 right-3 p-2.5 rounded-lg bg-black/90 backdrop-blur-md border border-rose-500/60 shadow-xl text-xs space-y-1 z-10">
              <div
                className={`flex items-center gap-1.5 font-bold ${
                  activeTouchdownToast.passType === 'FULL STOP'
                    ? 'text-rose-400'
                    : 'text-amber-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeTouchdownToast.passType === 'FULL STOP'
                      ? 'bg-rose-500 animate-ping'
                      : 'bg-amber-500 animate-pulse'
                  }`}
                />
                <span>
                  TOUCHDOWN #{activeTouchdownToast.circuitNum} ({activeTouchdownToast.passType})
                </span>
              </div>
              <div className="text-[11px] text-stone-300">
                Dist:{' '}
                <span className="font-bold text-white">
                  {Math.round(activeTouchdownToast.dist)} m
                </span>
              </div>
              <div className="text-[11px] text-stone-300">
                Dev:{' '}
                <span
                  className={`font-bold ${
                    Math.abs(activeTouchdownToast.dev) > 8 ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {activeTouchdownToast.dev > 0 ? '+' : ''}
                  {activeTouchdownToast.dev.toFixed(1)} m{' '}
                  {activeTouchdownToast.dev < 0 ? 'Left' : 'Right'}
                </span>
              </div>
              {activeTouchdownToast.sink !== 0 && (
                <div className="text-[10px] text-stone-400">
                  Sink:{' '}
                  <span className="text-purple-300 font-mono">
                    {Math.round(activeTouchdownToast.sink)} fpm
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. Vertical Profile Scope */}
      {(viewMode === 'dual' || viewMode === 'profile') && (
        <div
          className={`relative w-full bg-[#050911] rounded-xl border border-stone-800/80 overflow-hidden flex items-center justify-center shadow-inner ${
            viewMode === 'profile' ? 'h-[420px]' : 'h-[175px] mt-3'
          }`}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.04)_0%,transparent_70%)] pointer-events-none" />
          <canvas ref={profileCanvasRef} className="w-full h-full block cursor-crosshair" />

          <div className="absolute top-2.5 left-3 flex items-center gap-1.5 bg-black/70 border border-stone-800/80 px-2.5 py-0.5 rounded text-[10px] text-stone-400 pointer-events-none font-bold">
            <span className="text-cyan-400">VERT PROFILE</span>
            <span className="text-stone-600">|</span>
            <span>Glideslope &amp; Altitude Sequence</span>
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
              <Gauge className="w-3.5 h-3.5 text-amber-400" weight="duotone" />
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
              className="w-20 sm:w-24 h-1.5 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
              title="Slide to adjust replay speed (0.25x to 8x)"
            />
            <span className="text-[9px] font-mono text-stone-500">8x</span>
            <button
              type="button"
              onClick={() => setSpeed(1)}
              title="Click to reset to 1x"
              className="text-[11px] font-mono font-bold text-amber-300 hover:text-white bg-black/60 hover:bg-black px-1.5 py-0.5 rounded border border-amber-500/30 min-w-[36px] text-center transition"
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
