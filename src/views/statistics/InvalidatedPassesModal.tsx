import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle, Prohibit, X } from '@phosphor-icons/react';
import { GradingBoardType, InvalidatedPassRecord } from '../../types';
import { formatCompactTimestamp, formatRelativeTime } from './passFormatting';

interface InvalidatedPassesModalProps {
  isOpen: boolean;
  board: GradingBoardType;
  passes: InvalidatedPassRecord[];
  isLoading: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onInspect: (passId: number) => void;
  onRestorePass: (passId: number) => void;
  onRestoreCircuit: (passId: number, circuitNum: number) => void;
}

export const InvalidatedPassesModal: React.FC<InvalidatedPassesModalProps> = ({
  isOpen,
  board,
  passes,
  isLoading,
  isSubmitting,
  onClose,
  onInspect,
  onRestorePass,
  onRestoreCircuit,
}) => {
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

  return createPortal(
    <div
      className="fixed inset-0 !m-0 w-screen h-screen z-[1400] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-stone-950 border border-stone-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-stone-800 flex items-start justify-between gap-4 bg-stone-900/70">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
              <Prohibit className="w-5 h-5 text-red-400" weight="duotone" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-stone-100">
                Invalidated {isLso ? 'LSO Passes & Circuits' : 'RSO Passes & Circuits'}
              </h3>
              <p className="text-xs text-stone-400 mt-0.5">
                Review and restore {isLso ? 'carrier passes' : 'passes'} or individual circuits that
                were excluded from the active {board.toUpperCase()} board and statistics.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {isLoading ? (
            <div className="py-12 text-center text-sm text-stone-400">
              Loading invalidated passes...
            </div>
          ) : passes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="p-3 bg-stone-900 rounded-full mb-3 border border-stone-800">
                <CheckCircle className="w-8 h-8 text-emerald-400" weight="duotone" />
              </div>
              <h4 className="text-sm font-bold text-stone-100">No Invalidated Passes</h4>
              <p className="text-xs text-stone-400 max-w-sm mt-1">
                All logged {board.toUpperCase()} passes are currently valid and active on the board.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-stone-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-900/90 border-b border-stone-800 text-stone-400 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3 px-4">Pilot &amp; Airframe</th>
                    <th className="py-3 px-4">Scope</th>
                    <th className="py-3 px-4">{isLso ? 'Carrier / Mode' : 'Location'}</th>
                    <th className="py-3 px-4 text-center">Grade / Score</th>
                    <th className="py-3 px-4">{isLso ? 'Recovery Time' : 'Landing Time'}</th>
                    <th className="py-3 px-4">Invalidated By</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800 bg-stone-950">
                  {passes.map((pass) => {
                    const isFullInvalid = !pass.is_valid;
                    const invalidCircuits = pass.invalidated_circuits || [];
                    const timeStr = pass.pass_timestamp || pass.created_at;

                    return (
                      <tr key={pass.id} className="hover:bg-stone-900/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-stone-100">{pass.pilot_name}</div>
                          <div className="text-[11px] text-stone-400">
                            {pass.aircraft_type || 'Unknown Aircraft'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {isFullInvalid ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-red-950/60 text-red-300 border border-red-800">
                              Entire Flight
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {invalidCircuits.map((cNum) => (
                                <span
                                  key={cNum}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950/60 text-amber-300 border border-amber-800"
                                >
                                  Pass #{cNum}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-stone-200">
                            {pass.facility_name || (isLso ? 'Carrier / Airfield' : 'Unknown Facility')}
                          </div>
                          <div className="text-[11px] text-stone-400">
                            {isLso
                              ? `${pass.wire ? `Wire #${pass.wire} • ` : ''}${pass.flight_rules || 'CASE I'}`
                              : `${pass.runway ? `Rwy ${pass.runway} • ` : ''}${pass.flight_rules || 'VFR'}`}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="inline-flex flex-col items-center">
                            <span className="font-bold text-xs px-2 py-0.5 rounded bg-stone-900 text-stone-200 border border-stone-700 font-mono">
                              {pass.grade || 'N/A'}
                            </span>
                            {pass.score !== null && pass.score !== undefined && (
                              <span className="text-[10px] text-stone-400 mt-0.5 font-semibold font-mono">
                                {Number(pass.score).toFixed(2)} pts
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-stone-300 whitespace-nowrap font-mono text-[11px]">
                          {timeStr ? formatCompactTimestamp(timeStr) : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-stone-200">
                            {pass.invalidated_by_name || 'Admin'}
                          </div>
                          <div className="text-[10px] text-stone-400 whitespace-nowrap">
                            {formatRelativeTime(pass.invalidated_at)}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          {pass.invalidation_reason ? (
                            <p
                              className="text-xs text-stone-300 italic line-clamp-2"
                              title={pass.invalidation_reason}
                            >
                              &ldquo;{pass.invalidation_reason}&rdquo;
                            </p>
                          ) : (
                            <span className="text-stone-500 italic text-[11px]">No reason given</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onInspect(pass.id)}
                              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 transition"
                            >
                              Inspect
                            </button>
                            {isFullInvalid ? (
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => onRestorePass(pass.id)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800 transition disabled:opacity-50"
                              >
                                Restore All
                              </button>
                            ) : (
                              invalidCircuits.map((cNum) => (
                                <button
                                  key={cNum}
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => onRestoreCircuit(pass.id, cNum)}
                                  className="px-2 py-1 text-xs font-semibold rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800 transition disabled:opacity-50"
                                >
                                  Restore #{cNum}
                                </button>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-stone-800 bg-stone-900/60 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold border border-stone-700 transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
