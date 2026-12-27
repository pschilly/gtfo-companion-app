import React from 'react';
import {
  CaretUp,
  Radio,
  SpeakerHigh,
  SpeakerSlash,
  Stop,
} from '@phosphor-icons/react';
import { formatFreqHzToMhz, useSrsRadio } from '../context/SrsRadioContext';

export const SrsMiniDock: React.FC = () => {
  const {
    isAvailable,
    isMonitoring,
    isDrawerOpen,
    setDrawerOpen,
    activeRxMap,
    enabledServerCount,
    enabledPresetCount,
    audioConfig,
    updateAudioConfig,
    stopMonitoring,
  } = useSrsRadio();

  if (!isAvailable || !isMonitoring || isDrawerOpen) {
    return null;
  }

  const activeList = Object.values(activeRxMap);
  const firstRx = activeList[0] ?? null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 p-1.5 rounded-xl border border-stone-700/90 ring-1 ring-inset ring-white/5 bg-gradient-to-b from-stone-900 to-stone-950 backdrop-blur-xl shadow-2xl shadow-black/80 max-w-[calc(100vw-2rem)]">
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-emerald-950/90 bg-[#07120c] shadow-[inset_0_1px_8px_rgba(0,0,0,0.85)] min-w-0 cursor-pointer hover:border-emerald-800/80 transition-colors"
        title="Open SRS Radio Scanner"
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            firstRx
              ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]'
              : 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.55)]'
          }`}
        />
        <Radio
          className={`w-3.5 h-3.5 shrink-0 ${firstRx ? 'text-emerald-300' : 'text-amber-300'}`}
          weight="fill"
        />
        <div className="text-left min-w-0 font-mono">
          {firstRx ? (
            <div className="text-[11px] font-semibold text-emerald-200 truncate">
              <span className="text-emerald-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.45)]">
                {formatFreqHzToMhz(firstRx.freqHz)}
              </span>{' '}
              <span className="text-[9px] text-emerald-400/70">{firstRx.modulation}</span>
              <span className="text-emerald-700 mx-1">·</span>
              {firstRx.senderName}
              {activeList.length > 1 && (
                <span className="ml-1 text-[10px] text-amber-300">
                  +{activeList.length - 1}
                </span>
              )}
            </div>
          ) : (
            <div className="text-[10px] uppercase tracking-wider text-amber-300/85 truncate">
              SCAN {enabledServerCount} NET · {enabledPresetCount} CH
            </div>
          )}
        </div>
        <CaretUp className="w-3 h-3 text-emerald-500/60 shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => updateAudioConfig({ masterMuted: !audioConfig.masterMuted })}
        className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
          audioConfig.masterMuted
            ? 'border-red-500/50 bg-red-500/15 text-red-300'
            : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-amber-300'
        }`}
        title={audioConfig.masterMuted ? 'Unmute' : 'Mute'}
      >
        {audioConfig.masterMuted ? (
          <SpeakerSlash className="w-3.5 h-3.5" />
        ) : (
          <SpeakerHigh className="w-3.5 h-3.5" />
        )}
      </button>

      <button
        type="button"
        onClick={() => void stopMonitoring()}
        className="p-1.5 rounded-lg border border-stone-800 bg-stone-900 text-stone-400 hover:text-red-300 hover:border-red-500/40 hover:bg-red-500/15 cursor-pointer transition-colors"
        title="Stop SRS Scanner"
      >
        <Stop className="w-3.5 h-3.5" weight="fill" />
      </button>
    </div>
  );
};
