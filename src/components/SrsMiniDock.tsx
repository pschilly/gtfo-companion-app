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
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2.5 px-3 py-2 rounded-2xl border border-emerald-500/40 bg-stone-950/95 backdrop-blur-xl shadow-2xl shadow-black/60 max-w-[calc(100vw-2rem)]">
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="flex items-center gap-2 min-w-0 cursor-pointer"
        title="Open SRS Radio Scanner"
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            firstRx
              ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]'
              : 'bg-amber-400'
          }`}
        />
        <Radio
          className={`w-4 h-4 shrink-0 ${firstRx ? 'text-emerald-400' : 'text-amber-400'}`}
          weight="fill"
        />
        <div className="text-left min-w-0">
          {firstRx ? (
            <div className="text-xs font-semibold text-stone-100 truncate">
              <span className="font-mono text-emerald-300">
                {formatFreqHzToMhz(firstRx.freqHz)} {firstRx.modulation}
              </span>{' '}
              · {firstRx.senderName}
              {activeList.length > 1 && (
                <span className="ml-1 text-[10px] text-stone-400">
                  +{activeList.length - 1}
                </span>
              )}
            </div>
          ) : (
            <div className="text-xs font-medium text-stone-300 truncate">
              Scanning {enabledServerCount} srv · {enabledPresetCount} freq
            </div>
          )}
        </div>
        <CaretUp className="w-3.5 h-3.5 text-stone-500 shrink-0" />
      </button>

      <div className="h-4 w-px bg-stone-800 shrink-0" />

      <button
        type="button"
        onClick={() => updateAudioConfig({ masterMuted: !audioConfig.masterMuted })}
        className={`p-1 rounded-lg cursor-pointer ${
          audioConfig.masterMuted
            ? 'text-red-400 hover:bg-red-500/15'
            : 'text-stone-400 hover:text-amber-300'
        }`}
        title={audioConfig.masterMuted ? 'Unmute' : 'Mute'}
      >
        {audioConfig.masterMuted ? (
          <SpeakerSlash className="w-4 h-4" />
        ) : (
          <SpeakerHigh className="w-4 h-4" />
        )}
      </button>

      <button
        type="button"
        onClick={() => void stopMonitoring()}
        className="p-1 rounded-lg text-stone-400 hover:text-red-400 hover:bg-red-500/15 cursor-pointer"
        title="Stop SRS Scanner"
      >
        <Stop className="w-4 h-4" weight="fill" />
      </button>
    </div>
  );
};
