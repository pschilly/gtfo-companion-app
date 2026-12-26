import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  Compass,
  Gauge,
  Image as ImageIcon,
  Prohibit,
  Speedometer,
  X,
} from '@phosphor-icons/react';
import { ShareLinkButton } from '../../components/ShareLinkButton';
import {
  GradingBoardType,
  GradingPassDetail,
  LsoReplayConfig,
  RsoReplayConfig,
} from '../../types';
import { LsoFlightReplay } from './LsoFlightReplay';
import { RsoFlightReplay } from './RsoFlightReplay';
import { formatRelativeTime, getPassBadgeClass } from './passFormatting';

interface PassDetailModalProps {
  isOpen: boolean;
  board: GradingBoardType;
  pass: GradingPassDetail | null;
  timezone?: string;
  canManage: boolean;
  isLoading: boolean;
  isMutating: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onInvalidatePass: (passId: number, reason?: string) => void;
  onRevalidatePass: (passId: number) => void;
  onInvalidateCircuit: (passId: number, circuitNum: number) => void;
  onRevalidateCircuit: (passId: number, circuitNum: number) => void;
}

export const PassDetailModal: React.FC<PassDetailModalProps> = React.memo(({
  isOpen,
  board,
  pass,
  canManage,
  isLoading,
  isMutating,
  errorMessage,
  onClose,
  onInvalidatePass,
  onRevalidatePass,
  onInvalidateCircuit,
  onRevalidateCircuit,
}) => {
  const [modalView, setModalView] = useState<'replay' | 'printout'>('replay');
  const [showInvalidatePrompt, setShowInvalidatePrompt] = useState(false);
  const [invalidationReason, setInvalidationReason] = useState('');

  useEffect(() => {
    setModalView('replay');
    setShowInvalidatePrompt(false);
    setInvalidationReason('');
  }, [pass?.id, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isLso = board === 'lso';
  const metrics = pass?.metrics || {};
  const score = Number(pass?.score ?? 0);
  const grade = pass?.grade || 'N/A';
  const gradeBadgeClass = getPassBadgeClass(grade, score);

  const sinkRate = metrics.touchdown_sink_rate_fpm ?? null;
  const centerlineDev = metrics.touchdown_centerline_dev_m ?? null;
  const touchdownDist = metrics.touchdown_dist_m ?? null;
  const touchdownEval = metrics.touchdown_eval ?? null;
  const wire = pass?.wire ?? metrics.wire ?? null;
  const grooveTime = metrics.groove_time_s ?? null;
  const computedGrooveTime = (() => {
    if (!isLso || grooveTime !== null || metrics.groove_time_str) {
      return null;
    }
    const raw = (pass?.replay_config?.telemetry ?? []) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw) || raw.length < 2) {
      return null;
    }

    const groovePhases = new Set(['FINAL', 'GROOVE']);
    const landingPhases = new Set(['LANDING', 'TOUCH_AND_GO', 'BOLTER']);

    // Find the last landing/final point
    let endIdx = -1;
    for (let i = raw.length - 1; i >= 0; i--) {
      const ph = String(raw[i].section ?? raw[i].leg ?? '').toUpperCase();
      if (landingPhases.has(ph) || groovePhases.has(ph)) {
        endIdx = i;
        break;
      }
    }
    if (endIdx < 1) return null;

    // Step back from touchdown to the first point of the final FINAL/GROOVE run
    let tdIdx = endIdx;
    for (let i = endIdx; i >= 0; i--) {
      const ph = String(raw[i].section ?? raw[i].leg ?? '').toUpperCase();
      if (groovePhases.has(ph)) {
        tdIdx = i;
        break;
      }
    }
    let startIdx = tdIdx;
    while (startIdx > 0) {
      const ph = String(raw[startIdx - 1].section ?? raw[startIdx - 1].leg ?? '').toUpperCase();
      if (!groovePhases.has(ph)) {
        break;
      }
      startIdx -= 1;
    }
    if (tdIdx <= startIdx) return null;

    // Prefer recorded timestamps if available
    const readTime = (pt: Record<string, unknown>): number | null => {
      const val = pt.t ?? pt.time_s ?? pt.t_sec ?? pt.time ?? pt.elapsed_s;
      const num = Number(val);
      return Number.isFinite(num) ? num : null;
    };
    const t0 = readTime(raw[startIdx]);
    const t1 = readTime(raw[tdIdx]);
    if (t0 !== null && t1 !== null && t1 > t0 && t1 - t0 < 120) {
      return t1 - t0;
    }

    // Fallback: integrate segment distance / speed along the final groove approach
    let totalSec = 0;
    for (let i = startIdx + 1; i <= tdIdx; i++) {
      const p0 = raw[i - 1];
      const p1 = raw[i];
      const x0 = Number(p0.rx ?? p0.local_x_m ?? 0);
      const y0 = Number(p0.ry ?? p0.local_y_m ?? 0);
      const x1 = Number(p1.rx ?? p1.local_x_m ?? 0);
      const y1 = Number(p1.ry ?? p1.local_y_m ?? 0);
      const distM = Math.hypot(x1 - x0, y1 - y0);
      const spdKts =
        (Number(p0.speed_knots ?? p0.speed_kts ?? 0) +
          Number(p1.speed_knots ?? p1.speed_kts ?? 0)) /
        2;
      const spdMps = spdKts * 0.514444;
      if (distM > 0 && spdMps > 20) {
        totalSec += distM / spdMps;
      }
    }
    return totalSec > 1 && totalSec < 120 ? totalSec : null;
  })();

  const grooveTimeDisplay =
    metrics.groove_time_str ||
    (grooveTime !== null
      ? `${Number(grooveTime).toFixed(1)}s`
      : computedGrooveTime !== null
        ? `${computedGrooveTime.toFixed(1)}s`
        : null);
  const pitch = metrics.touchdown_pitch_deg ?? null;
  const lineupRms = metrics.final_lineup_rms_m ?? null;
  const glidepathRms = metrics.final_glidepath_rms_ft ?? null;
  const maxG = metrics.max_turn_g ?? null;
  const maxBank = metrics.max_turn_bank_deg ?? null;

  const patternTime =
    metrics.pattern_time_str ||
    (pass?.duration_seconds ? `${Math.round(pass.duration_seconds)}s` : null);
  const initSpeed = metrics.initial_speed_kts ?? null;
  const dwSpeed = metrics.downwind_speed_kts ?? null;
  const baseSpeed = metrics.base_speed_kts ?? null;
  const finalSpeed = metrics.final_speed_kts ?? null;
  const tdSpeed = metrics.touchdown_speed_kts ?? null;

  const recordedFormatted = (() => {
    if (!pass?.pass_timestamp) return null;
    const d = new Date(pass.pass_timestamp);
    if (Number.isNaN(d.getTime())) return null;
    try {
      return new Intl.DateTimeFormat(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
      }).format(d);
    } catch {
      return d.toISOString();
    }
  })();

  const individualPasses = pass?.individual_passes || [];

  return createPortal(
    <div
      className="fixed inset-0 !m-0 w-screen h-screen z-[1450] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-7xl max-h-[92vh] flex flex-col rounded-2xl bg-stone-950 border border-stone-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-stone-800 bg-stone-900/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap min-w-0">
            <span className="font-bold text-lg font-mono text-white">
              {pass?.pilot_name || (isLso ? 'LSO Carrier Recovery Details' : 'RSO Landing Details')}
            </span>
            {pass && (
              <>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-stone-800 text-stone-200 border border-stone-700">
                  {pass.aircraft_type || 'Unknown Airframe'}
                </span>
                {pass.facility_name && (
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    {pass.facility_name}
                    {isLso
                      ? pass.wire
                        ? ` — Wire #${pass.wire}`
                        : ''
                      : pass.runway
                        ? ` — Rwy ${pass.runway}`
                        : ''}
                  </span>
                )}
                {!pass.is_valid && (
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-red-950/70 text-red-300 border border-red-800 flex items-center gap-1">
                    <Prohibit className="w-3.5 h-3.5 text-red-400" weight="duotone" />
                    INVALIDATED
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pass && (
              <ShareLinkButton
                target={{
                  type: 'statistics',
                  subTab: isLso ? 'lso_board' : 'rso_board',
                  passId: pass.id,
                }}
                label="Share Link"
                size="sm"
              />
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors"
              aria-label="Close pass modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {isLoading ? (
            <div className="py-16 text-center text-sm text-stone-400">
              Loading pass telemetry &amp; analytics...
            </div>
          ) : errorMessage ? (
            <div className="py-12 text-center text-sm text-red-400">{errorMessage}</div>
          ) : !pass ? (
            <div className="py-12 text-center text-sm text-stone-400">No pass details found.</div>
          ) : (
            <>
              {/* Invalidated Alert Banner */}
              {!pass.is_valid && (
                <div className="bg-red-950/30 border border-red-900/60 rounded-xl p-3.5 flex items-start gap-3">
                  <Prohibit className="w-6 h-6 text-red-400 shrink-0 mt-0.5" weight="duotone" />
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-red-400">
                        {isLso ? 'Carrier Pass Invalidated' : 'Pass Invalidated'}
                      </span>
                      {pass.invalidated_at && (
                        <span className="text-xs text-stone-400">
                          • {formatRelativeTime(pass.invalidated_at)}
                        </span>
                      )}
                      {pass.invalidated_by_name && (
                        <span className="text-xs text-stone-400">
                          by <span className="font-semibold text-stone-200">{pass.invalidated_by_name}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-300">
                      This {isLso ? 'carrier landing pass' : 'landing pass'} is marked as invalid and
                      is excluded from all pilot averages, leaderboard rankings, and Taskforce
                      statistics.
                    </p>
                    {pass.invalidation_reason && (
                      <div className="text-xs font-mono bg-stone-900/70 p-2 rounded-lg border border-red-900/40 text-red-300 mt-1.5">
                        <span className="font-semibold text-stone-400">Reason:</span>{' '}
                        {pass.invalidation_reason}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Top 6-Card Overview Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                <div className="col-span-2 bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                      Grade / Score
                    </span>
                    <span className="text-xl font-black font-mono tracking-tight text-white">
                      {grade}
                    </span>
                  </div>
                  <div className={`px-3 py-1 rounded-lg border font-mono font-bold text-lg ${gradeBadgeClass}`}>
                    {score.toFixed(2)} <span className="text-xs font-normal opacity-70">/ 5.0</span>
                  </div>
                </div>

                {isLso ? (
                  <>
                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        Arresting Wire
                      </span>
                      <div
                        className={`text-lg font-mono font-bold ${
                          wire ? 'text-indigo-400' : 'text-stone-500'
                        }`}
                      >
                        {wire ? `#${wire} WIRE` : 'N/A'}
                      </div>
                    </div>

                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        Groove Time
                      </span>
                      <div className="text-lg font-mono font-bold text-white">
                        {grooveTimeDisplay || 'N/A'}
                      </div>
                    </div>

                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        Sink Rate
                      </span>
                      <div
                        className={`text-lg font-mono font-bold ${
                          sinkRate !== null && Math.abs(Number(sinkRate)) > 800
                            ? 'text-amber-400'
                            : 'text-white'
                        }`}
                      >
                        {sinkRate !== null ? `${Math.round(Number(sinkRate))} fpm` : 'N/A'}
                      </div>
                    </div>

                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        Recovery Mode
                      </span>
                      <div className="text-sm font-semibold text-white truncate">
                        {pass.flight_rules || 'CASE I'}
                        {pass.theatre ? ` · ${pass.theatre}` : ''}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        Sink Rate
                      </span>
                      <div
                        className={`text-lg font-mono font-bold ${
                          sinkRate !== null && Math.abs(Number(sinkRate)) > 400
                            ? 'text-amber-400'
                            : 'text-white'
                        }`}
                      >
                        {sinkRate !== null ? `${Math.round(Number(sinkRate))} fpm` : 'N/A'}
                      </div>
                    </div>

                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        Centerline
                      </span>
                      <div
                        className={`text-lg font-mono font-bold ${
                          centerlineDev !== null && Math.abs(Number(centerlineDev)) > 10
                            ? 'text-amber-400'
                            : 'text-white'
                        }`}
                      >
                        {centerlineDev !== null
                          ? `${Number(centerlineDev) > 0 ? '+' : ''}${Number(centerlineDev).toFixed(1)} m`
                          : 'N/A'}
                      </div>
                    </div>

                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        TDZ Distance
                      </span>
                      <div className="text-lg font-mono font-bold text-white">
                        {touchdownDist !== null ? `${Math.round(Number(touchdownDist))} m` : 'N/A'}
                      </div>
                    </div>

                    <div className="bg-stone-900/80 border border-stone-800 rounded-xl p-3 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                        Rules / Env
                      </span>
                      <div className="text-sm font-semibold text-white truncate">
                        {pass.flight_rules || 'VFR'}
                        {pass.theatre ? ` · ${pass.theatre}` : ''}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Replay vs Printout Scorecard Switcher */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                  <div className="inline-flex p-1 bg-stone-900 rounded-xl border border-stone-800 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setModalView('replay')}
                      className={`px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                        modalView === 'replay'
                          ? 'bg-stone-800 text-emerald-400 shadow-sm border border-stone-700'
                          : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      <Compass className="w-4 h-4" weight="duotone" />
                      <span>Interactive Radar Replay</span>
                    </button>
                    {pass.image_url && (
                      <button
                        type="button"
                        onClick={() => setModalView('printout')}
                        className={`px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                          modalView === 'printout'
                            ? 'bg-stone-800 text-amber-400 shadow-sm border border-stone-700'
                            : 'text-stone-400 hover:text-white'
                        }`}
                      >
                        <ImageIcon className="w-4 h-4" weight="duotone" />
                        <span>Printout Scorecard</span>
                      </button>
                    )}
                  </div>
                  <span className="text-xs text-stone-400 font-mono hidden sm:inline">
                    {isLso
                      ? 'Live Approach Telemetry & Carrier Deck Alignment'
                      : 'Live Approach Telemetry & Runway Alignment'}
                  </span>
                </div>

                {modalView === 'replay' ? (
                  isLso ? (
                    <LsoFlightReplay
                      passId={pass.id}
                      config={pass.replay_config as LsoReplayConfig}
                    />
                  ) : (
                    <RsoFlightReplay
                      passId={pass.id}
                      config={pass.replay_config as RsoReplayConfig}
                    />
                  )
                ) : (
                  pass.image_url && (
                    <div className="flex flex-col items-center justify-center pt-2">
                      <img
                        src={pass.image_url}
                        alt={`${board.toUpperCase()} Landing Scorecard`}
                        className="max-w-full h-auto rounded-xl shadow-lg border border-stone-800"
                      />
                    </div>
                  )
                )}
              </div>

              {/* Extended Metrics & Pattern Speeds */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-stone-800 bg-stone-900/60">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-3 flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-amber-400" weight="duotone" />
                    <span>
                      {isLso ? 'Carrier Approach Analytics' : 'Approach & Touchdown Analytics'}
                    </span>
                  </h4>
                  <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-sm font-mono">
                    {isLso ? (
                      <div className="flex justify-between border-b border-stone-800/80 pb-1">
                        <span className="text-xs font-sans text-stone-400">Centerline Dev:</span>
                        <span className="font-bold text-stone-200">
                          {centerlineDev !== null
                            ? `${Number(centerlineDev) > 0 ? '+' : ''}${Number(centerlineDev).toFixed(1)} m`
                            : 'N/A'}
                        </span>
                      </div>
                    ) : (
                      <div className="flex justify-between border-b border-stone-800/80 pb-1">
                        <span className="text-xs font-sans text-stone-400">TDZ Evaluation:</span>
                        <span className="font-bold text-stone-200">{touchdownEval || 'N/A'}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-b border-stone-800/80 pb-1">
                      <span className="text-xs font-sans text-stone-400">Touchdown Pitch:</span>
                      <span className="font-bold text-stone-200">
                        {pitch !== null ? `${Number(pitch).toFixed(1)}°` : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-stone-800/80 pb-1">
                      <span className="text-xs font-sans text-stone-400">Final Lineup RMS:</span>
                      <span className="font-bold text-stone-200">
                        {lineupRms !== null ? `${Number(lineupRms).toFixed(1)} m` : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-stone-800/80 pb-1">
                      <span className="text-xs font-sans text-stone-400">Final Glidepath RMS:</span>
                      <span className="font-bold text-stone-200">
                        {glidepathRms !== null ? `${Number(glidepathRms).toFixed(1)} ft` : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-stone-800/80 pb-1">
                      <span className="text-xs font-sans text-stone-400">Max Turn G:</span>
                      <span className="font-bold text-stone-200">
                        {maxG !== null ? `${Number(maxG).toFixed(2)} G` : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-stone-800/80 pb-1">
                      <span className="text-xs font-sans text-stone-400">Max Bank Angle:</span>
                      <span className="font-bold text-stone-200">
                        {maxBank !== null ? `${Number(maxBank).toFixed(1)}°` : 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-stone-800 bg-stone-900/60">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-3 flex items-center gap-2">
                    <Speedometer className="w-4 h-4 text-amber-400" weight="duotone" />
                    <span>{isLso ? 'Speeds & Timing' : 'Pattern Speeds & Timing'}</span>
                  </h4>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 text-center">
                      <span className="text-[10px] text-stone-400 uppercase font-sans block">
                        {isLso ? 'Groove Time' : 'Pattern Time'}
                      </span>
                      <span className="text-sm font-mono font-bold text-white">
                        {isLso ? grooveTimeDisplay || 'N/A' : patternTime || 'N/A'}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 text-center">
                      <span className="text-[10px] text-stone-400 uppercase font-sans block">
                        Initial
                      </span>
                      <span className="text-sm font-mono font-bold text-white">
                        {initSpeed ? `${Math.round(Number(initSpeed))} kt` : '—'}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 text-center">
                      <span className="text-[10px] text-stone-400 uppercase font-sans block">
                        Downwind
                      </span>
                      <span className="text-sm font-mono font-bold text-white">
                        {dwSpeed ? `${Math.round(Number(dwSpeed))} kt` : '—'}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 text-center">
                      <span className="text-[10px] text-stone-400 uppercase font-sans block">
                        Base
                      </span>
                      <span className="text-sm font-mono font-bold text-white">
                        {baseSpeed ? `${Math.round(Number(baseSpeed))} kt` : '—'}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 text-center">
                      <span className="text-[10px] text-stone-400 uppercase font-sans block">
                        Final
                      </span>
                      <span className="text-sm font-mono font-bold text-white">
                        {finalSpeed ? `${Math.round(Number(finalSpeed))} kt` : '—'}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 text-center">
                      <span className="text-[10px] text-stone-400 uppercase font-sans block">
                        Touchdown
                      </span>
                      <span className="text-sm font-mono font-bold text-white">
                        {tdSpeed ? `${Math.round(Number(tdSpeed))} kt` : '—'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Multi-Circuit Breakdown */}
              {individualPasses.length > 1 && (
                <div className="p-4 rounded-xl border border-stone-800 bg-stone-900/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 flex items-center gap-2">
                      <ArrowsClockwise className="w-4 h-4 text-amber-400" weight="duotone" />
                      <span>
                        {isLso
                          ? `Multi-Pass Breakdown (${individualPasses.length} Passes)`
                          : `Multi-Circuit Pattern Breakdown (${individualPasses.length} Circuits)`}
                      </span>
                    </h4>
                    <span className="text-xs font-mono text-stone-400">
                      {pass.pass_type_label || (isLso ? 'Carrier Recovery Series' : 'Touch-and-Go Series')}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead>
                        <tr className="border-b border-stone-800 text-stone-400 uppercase">
                          <th className="py-2 px-2.5">#</th>
                          <th className="py-2 px-2.5">Type</th>
                          <th className="py-2 px-2.5">Grade</th>
                          <th className="py-2 px-2.5">Score</th>
                          {isLso ? (
                            <th className="py-2 px-2.5 text-center">Wire</th>
                          ) : (
                            <th className="py-2 px-2.5 text-right">TD Dist</th>
                          )}
                          <th className="py-2 px-2.5 text-right">Centerline</th>
                          <th className="py-2 px-2.5 text-right">Sink Rate</th>
                          <th className="py-2 px-2.5 text-center">Status</th>
                          {canManage && <th className="py-2 px-2.5 text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-800/70">
                        {individualPasses.map((ip) => {
                          const cNum = Number(ip.circuit_num || 1);
                          const cScore = Number(ip.score ?? 0);
                          const cGrade = ip.grade || 'OK';
                          const cTypeStr = ip.pass_type || (isLso ? 'TRAP' : 'T&G');
                          const cIsFinalStop =
                            cTypeStr.toUpperCase().includes('TRAP') ||
                            cTypeStr.toUpperCase().includes('FULL');
                          const cMetrics = ip.metrics || {};
                          const cWire = ip.wire ?? cMetrics.wire ?? null;
                          const cDist = cMetrics.touchdown_dist_m ?? null;
                          const cDev = cMetrics.touchdown_centerline_dev_m ?? null;
                          const cSink = cMetrics.touchdown_sink_rate_fpm ?? null;
                          const cIsValid = ip.is_valid ?? true;

                          return (
                            <tr
                              key={cNum}
                              className={`hover:bg-stone-800/40 transition ${
                                cIsValid ? '' : 'opacity-60 bg-red-950/20'
                              }`}
                            >
                              <td className="py-2.5 px-2.5 font-bold text-white">{cNum}</td>
                              <td className="py-2.5 px-2.5">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
                                    cIsFinalStop
                                      ? isLso
                                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                        : 'bg-red-500/15 text-red-400 border-red-500/30'
                                      : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                  }`}
                                >
                                  {cTypeStr}
                                </span>
                              </td>
                              <td
                                className={`py-2.5 px-2.5 font-bold ${
                                  cIsValid ? 'text-emerald-400' : 'line-through text-stone-500'
                                }`}
                              >
                                {cGrade}
                              </td>
                              <td
                                className={`py-2.5 px-2.5 font-bold ${
                                  cIsValid ? 'text-white' : 'line-through text-stone-500'
                                }`}
                              >
                                {cScore.toFixed(1)}
                              </td>
                              {isLso ? (
                                <td className="py-2.5 px-2.5 text-center text-indigo-400 font-bold">
                                  {cWire ? `#${cWire}` : '—'}
                                </td>
                              ) : (
                                <td className="py-2.5 px-2.5 text-right text-stone-300">
                                  {cDist !== null ? `${Math.round(Number(cDist))} m` : '—'}
                                </td>
                              )}
                              <td
                                className={`py-2.5 px-2.5 text-right ${
                                  cDev !== null &&
                                  Math.abs(Number(cDev)) > (isLso ? 5 : 10)
                                    ? 'text-amber-400'
                                    : 'text-stone-300'
                                }`}
                              >
                                {cDev !== null
                                  ? `${Number(cDev) > 0 ? '+' : ''}${Number(cDev).toFixed(1)} m`
                                  : '—'}
                              </td>
                              <td
                                className={`py-2.5 px-2.5 text-right ${
                                  cSink !== null &&
                                  Math.abs(Number(cSink)) > (isLso ? 800 : 400)
                                    ? 'text-amber-400'
                                    : 'text-stone-300'
                                }`}
                              >
                                {cSink !== null ? `${Math.round(Number(cSink))} fpm` : '—'}
                              </td>
                              <td className="py-2.5 px-2.5 text-center">
                                {cIsValid ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-950/50 text-emerald-400 border border-emerald-800">
                                    Valid
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-950/60 text-red-400 border border-red-800">
                                    Invalidated
                                  </span>
                                )}
                              </td>
                              {canManage && (
                                <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                                  {cIsValid ? (
                                    <button
                                      type="button"
                                      disabled={isMutating}
                                      onClick={() => onInvalidateCircuit(pass.id, cNum)}
                                      className="px-2 py-0.5 text-[11px] font-semibold rounded bg-red-950/50 hover:bg-red-900/60 text-red-300 border border-red-800 transition disabled:opacity-50"
                                    >
                                      Invalidate
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isMutating}
                                      onClick={() => onRevalidateCircuit(pass.id, cNum)}
                                      className="px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800 transition disabled:opacity-50"
                                    >
                                      Restore
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Remarks & Callouts */}
              {(pass.details ||
                pass.callouts.length > 0 ||
                pass.waveoff_reasons.length > 0) && (
                <div className="p-4 rounded-xl border border-stone-800 bg-stone-900/60">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
                    {isLso ? 'LSO Remarks & Callouts' : 'RSO Remarks & Callouts'}
                  </h4>
                  {pass.details && (
                    <p className="text-sm font-mono text-stone-200 mb-3 bg-stone-950 p-2.5 rounded-lg border border-stone-800">
                      {pass.details}
                    </p>
                  )}
                  {pass.waveoff_reasons.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      <span className="text-xs font-bold text-red-400">
                        {isLso ? 'Waveoff / Cut:' : 'Waveoff:'}
                      </span>
                      {pass.waveoff_reasons.map((reason, idx) => (
                        <span
                          key={`${reason}-${idx}`}
                          className="text-xs px-2 py-0.5 rounded-md bg-red-950/60 text-red-300 font-semibold border border-red-900"
                        >
                          {reason}
                        </span>
                      ))}
                    </div>
                  )}
                  {pass.callouts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {pass.callouts.map((callout, idx) => (
                        <span
                          key={`${callout}-${idx}`}
                          className="text-xs px-2 py-0.5 rounded-md bg-stone-800 text-stone-200 font-mono"
                        >
                          {callout}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Timestamp Footer */}
              {recordedFormatted && (
                <div className="text-xs font-mono font-medium text-stone-400 text-center tracking-wide uppercase pt-1">
                  Recorded on <span className="text-stone-200 font-bold">{recordedFormatted}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-stone-800 bg-stone-900/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            {canManage && pass && (
              pass.is_valid ? (
                showInvalidatePrompt ? (
                  <div className="flex flex-wrap items-center gap-2 bg-red-950/40 p-1.5 rounded-xl border border-red-800">
                    <input
                      type="text"
                      value={invalidationReason}
                      onChange={(e) => setInvalidationReason(e.target.value)}
                      placeholder="Reason for invalidation (optional)..."
                      className="text-xs px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-900 text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-red-500 min-w-[240px]"
                    />
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => onInvalidatePass(pass.id, invalidationReason)}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      <Prohibit className="w-3.5 h-3.5" weight="duotone" />
                      <span>Confirm Invalidate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowInvalidatePrompt(false)}
                      className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold transition"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowInvalidatePrompt(true)}
                    className="px-3 py-1.5 rounded-lg border border-red-700/60 bg-red-950/30 hover:bg-red-950/60 text-red-300 text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <Prohibit className="w-3.5 h-3.5" weight="duotone" />
                    <span>Invalidate Pass</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => onRevalidatePass(pass.id)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                >
                  <ArrowCounterClockwise className="w-3.5 h-3.5" weight="duotone" />
                  <span>Restore / Revalidate Pass</span>
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {pass && (
              <ShareLinkButton
                target={{
                  type: 'statistics',
                  subTab: isLso ? 'lso_board' : 'rso_board',
                  passId: pass.id,
                }}
                label="Share Link"
                size="sm"
              />
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold border border-stone-700 transition"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
});

PassDetailModal.displayName = 'PassDetailModal';
