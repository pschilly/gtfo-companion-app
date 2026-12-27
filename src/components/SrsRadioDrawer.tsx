import React, { useMemo, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Clock,
  Key,
  Plus,
  Power,
  Radio,
  ShieldCheck,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { formatFreqHzToMhz, useSrsRadio } from '../context/SrsRadioContext';
import { SrsCoalition, SrsModulation } from '../types';

function statusDotClass(state?: string): string {
  switch (state) {
    case 'connected':
      return 'bg-emerald-400 shadow-[0_0_8px_#34d399]';
    case 'connecting':
      return 'bg-amber-400 shadow-[0_0_6px_#fbbf24] animate-pulse';
    case 'error':
      return 'bg-red-500 shadow-[0_0_6px_#ef4444]';
    default:
      return 'bg-stone-700';
  }
}

export const SrsRadioDrawer: React.FC = () => {
  const {
    isAvailable,
    isDrawerOpen,
    setDrawerOpen,
    isMonitoring,
    isBusy,
    errorMsg,
    servers,
    presets,
    audioConfig,
    outputDevices,
    serverStatuses,
    activeRxMap,
    txLog,
    toggleMonitoring,
    refreshDevices,
    refreshPortalData,
    toggleServerEnabled,
    updateServerAuth,
    setCustomEamPassword,
    addCustomServer,
    removeCustomServer,
    togglePresetEnabled,
    updatePreset,
    addCustomPreset,
    removePreset,
    updateAudioConfig,
    clearTxLog,
  } = useSrsRadio();

  const [newServerLabel, setNewServerLabel] = useState('');
  const [newServerAddr, setNewServerAddr] = useState('');
  const [showAddServer, setShowAddServer] = useState(false);

  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [newPresetFreq, setNewPresetFreq] = useState('');
  const [newPresetMod, setNewPresetMod] = useState<SrsModulation>('AM');
  const [showAddPreset, setShowAddPreset] = useState(false);
  const [presetError, setPresetError] = useState<string | null>(null);

  const [editingPwServerKey, setEditingPwServerKey] = useState<string | null>(null);
  const [pwDraft, setPwDraft] = useState('');

  const activeList = useMemo(() => Object.values(activeRxMap), [activeRxMap]);
  const firstRx = activeList[0] ?? null;

  const activeByPreset = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const rx of activeList) {
      if (!rx.presetId) continue;
      if (!map[rx.presetId]) map[rx.presetId] = [];
      map[rx.presetId].push(`${rx.senderName} (${rx.serverLabel})`);
    }
    return map;
  }, [activeList]);

  const enabledServersCount = useMemo(
    () => servers.filter((s) => s.enabled).length,
    [servers]
  );
  const enabledPresetsCount = useMemo(
    () => presets.filter((p) => p.enabled).length,
    [presets]
  );
  const connectedServersCount = useMemo(
    () =>
      servers.filter((s) => serverStatuses[s.serverKey]?.state === 'connected')
        .length,
    [servers, serverStatuses]
  );

  if (!isAvailable || !isDrawerOpen) {
    return null;
  }

  const handleAddServer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServerLabel.trim() || !newServerAddr.trim()) return;
    addCustomServer(newServerLabel, newServerAddr, 'blue');
    setNewServerLabel('');
    setNewServerAddr('');
    setShowAddServer(false);
  };

  const handleAddPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = addCustomPreset(newPresetLabel, newPresetFreq, newPresetMod);
    if (!ok) {
      setPresetError('Enter a valid MHz frequency (e.g. 251.000).');
      return;
    }
    setPresetError(null);
    setNewPresetLabel('');
    setNewPresetFreq('');
    setShowAddPreset(false);
  };

  const handleSavePassword = async (serverKey: string) => {
    await setCustomEamPassword(serverKey, pwDraft);
    setPwDraft('');
    setEditingPwServerKey(null);
  };

  return (
    <div className="fixed right-4 top-16 bottom-4 z-50 w-[430px] max-w-[calc(100vw-2rem)] rounded-2xl border border-stone-700/80 ring-1 ring-inset ring-white/5 bg-gradient-to-b from-stone-900 via-stone-950 to-stone-950 backdrop-blur-xl shadow-2xl shadow-black/80 flex flex-col overflow-hidden">
      {/* Subtle chassis corner fasteners */}
      <span className="pointer-events-none absolute top-2 left-2 w-1.5 h-1.5 rounded-full bg-stone-800 border border-stone-600/60" />
      <span className="pointer-events-none absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-stone-800 border border-stone-600/60" />
      <span className="pointer-events-none absolute bottom-2 left-2 w-1.5 h-1.5 rounded-full bg-stone-800 border border-stone-600/60" />
      <span className="pointer-events-none absolute bottom-2 right-2 w-1.5 h-1.5 rounded-full bg-stone-800 border border-stone-600/60" />

      {/* Faceplate Header */}
      <div className="px-4 pt-3.5 pb-2.5 border-b border-stone-800/90 flex items-center justify-between gap-2 bg-stone-900/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center border shadow-inner transition-colors ${
              firstRx
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300 shadow-emerald-950/80'
                : isMonitoring
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-stone-950 border-stone-800 text-stone-500'
            }`}
          >
            <Radio className="w-4 h-4" weight={isMonitoring ? 'fill' : 'regular'} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-black tracking-[0.14em] uppercase text-stone-100 leading-none">
                AN/GTFO-RX
              </h2>
              <span
                className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
                  firstRx
                    ? 'bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse'
                    : isMonitoring
                    ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                    : 'bg-stone-700'
                }`}
              />
            </div>
            <p className="mt-0.5 text-[9px] font-mono uppercase tracking-[0.18em] text-stone-500">
              UHF / VHF · Listen-Only · EAM
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refreshPortalData()}
            className="p-1.5 rounded-lg border border-stone-700/80 bg-stone-950/80 text-stone-400 hover:text-amber-300 hover:border-stone-600 shadow-inner cursor-pointer transition-colors"
            title="Refresh servers & frequencies"
          >
            <ArrowsClockwise className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="p-1.5 rounded-lg border border-stone-700/80 bg-stone-950/80 text-stone-400 hover:text-stone-100 hover:border-stone-600 shadow-inner cursor-pointer transition-colors"
            title="Minimize to mini bar"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Backlit LCD Frequency Readout */}
      <div className="px-4 pt-3 pb-2.5 bg-stone-950/90 border-b border-stone-800/80">
        <div className="rounded-xl border border-emerald-950/90 bg-gradient-to-b from-[#06100b] to-[#0a1811] p-3 shadow-[inset_0_2px_14px_rgba(0,0,0,0.9)]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {firstRx ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold tracking-wider text-emerald-300 drop-shadow-[0_0_10px_rgba(52,211,153,0.45)] leading-none">
                      {formatFreqHzToMhz(firstRx.freqHz)}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[10px] font-bold text-emerald-300">
                      {firstRx.modulation}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-mono text-emerald-200/90 truncate">
                    <span className="text-emerald-400/70">RX</span>
                    <span className="truncate font-semibold">{firstRx.senderName}</span>
                    <span className="text-emerald-500/50">·</span>
                    <span className="text-emerald-300/60 truncate">{firstRx.serverLabel}</span>
                    {activeList.length > 1 && (
                      <span className="text-amber-300 shrink-0">+{activeList.length - 1}</span>
                    )}
                  </div>
                </>
              ) : isMonitoring ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-xl font-bold tracking-[0.18em] text-amber-300/95 drop-shadow-[0_0_8px_rgba(251,191,36,0.3)] leading-none">
                      SCANNING
                    </span>
                    <span className="font-mono text-[10px] text-emerald-400/60">
                      {enabledPresetsCount} CH
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-300/50">
                    Monitoring {connectedServersCount}/{enabledServersCount} active net
                    {enabledServersCount === 1 ? '' : 's'}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-mono text-xl font-bold tracking-[0.2em] text-emerald-500/40 leading-none">
                    STANDBY
                  </div>
                  <div className="mt-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-500/35">
                    Press PWR to open receiver
                  </div>
                </>
              )}
            </div>

            {/* Signal Strength Bars */}
            <div className="flex items-end gap-0.5 h-7 pt-1 shrink-0" aria-hidden="true">
              {[0.35, 0.55, 0.72, 0.88, 1].map((h, i) => (
                <span
                  key={i}
                  style={{ height: `${Math.round(h * 100)}%` }}
                  className={`w-1.5 rounded-t-[2px] transition-all ${
                    firstRx
                      ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)] animate-pulse'
                      : isMonitoring && i < 2
                      ? 'bg-amber-400/55'
                      : 'bg-emerald-950'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* LCD Bottom Status Strip */}
          <div className="mt-2.5 pt-2 border-t border-emerald-900/50 flex items-center justify-between gap-2 font-mono text-[9px] tracking-[0.14em] uppercase text-emerald-400/60">
            <span>
              NET {connectedServersCount}/{enabledServersCount}
            </span>
            <span>VOL {Math.round(audioConfig.masterVolume * 100)}%</span>
          </div>
        </div>

        {/* Tactile Hardware Control Deck */}
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void toggleMonitoring()}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer shrink-0 shadow-sm ${
              isMonitoring
                ? 'bg-red-950/60 hover:bg-red-900/60 border-red-500/50 text-red-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-stone-950 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
            }`}
          >
            <Power className="w-3.5 h-3.5" weight="bold" />
            {isMonitoring ? 'OFF' : 'PWR'}
          </button>

          <button
            type="button"
            onClick={() => updateAudioConfig({ masterMuted: !audioConfig.masterMuted })}
            className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer shrink-0 transition-colors ${
              audioConfig.masterMuted
                ? 'bg-red-500/20 border-red-500/50 text-red-300'
                : 'bg-stone-900 border-stone-700/80 text-stone-300 hover:text-amber-300 hover:border-stone-600'
            }`}
            title={audioConfig.masterMuted ? 'Unmute master' : 'Mute master'}
          >
            {audioConfig.masterMuted ? (
              <SpeakerSlash className="w-3.5 h-3.5" />
            ) : (
              <SpeakerHigh className="w-3.5 h-3.5" />
            )}
            <span>{audioConfig.masterMuted ? 'MUTED' : 'MUTE'}</span>
          </button>

          <div className="flex items-center gap-2 flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-stone-800 bg-stone-900/60">
            <span className="text-[9px] font-mono uppercase tracking-wider text-stone-500 shrink-0">
              VOL
            </span>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={audioConfig.masterVolume}
              onChange={(e) =>
                updateAudioConfig({ masterVolume: Number(e.target.value) })
              }
              className="w-full accent-amber-500 h-1.5 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="mx-4 mt-2.5 px-3 py-2 rounded-lg border border-red-500/40 bg-red-950/40 text-red-300 text-[11px] font-mono flex items-start gap-2">
          <WarningCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Scrollable Module Bay */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {/* Channel Preset Bank (Tactile Radio Buttons) */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-400">
              CH Bank ({enabledPresetsCount}/{presets.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowAddPreset((v) => !v)}
              className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add CH
            </button>
          </div>

          {showAddPreset && (
            <form
              onSubmit={handleAddPreset}
              className="mb-2.5 p-2.5 rounded-xl border border-stone-700/80 bg-stone-900/80 space-y-2"
            >
              <input
                value={newPresetLabel}
                onChange={(e) => setNewPresetLabel(e.target.value)}
                placeholder="Label (e.g. Strike Net)"
                className="w-full h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
              />
              <div className="flex gap-1.5">
                <input
                  value={newPresetFreq}
                  onChange={(e) => setNewPresetFreq(e.target.value)}
                  placeholder="251.000"
                  className="flex-1 h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                />
                <select
                  value={newPresetMod}
                  onChange={(e) => setNewPresetMod(e.target.value as SrsModulation)}
                  className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                >
                  <option value="AM">AM</option>
                  <option value="FM">FM</option>
                </select>
              </div>
              {presetError && <p className="text-[11px] text-red-400">{presetError}</p>}
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddPreset(false)}
                  className="px-2.5 py-1 rounded-lg text-[11px] text-stone-400 hover:text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-stone-950 text-[11px] font-bold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-2 gap-2">
            {presets.map((preset) => {
              const senders = activeByPreset[preset.id] ?? [];
              const isRx = senders.length > 0;
              return (
                <div
                  key={preset.id}
                  className={`relative rounded-xl border p-2 transition-all flex flex-col gap-1.5 ${
                    isRx
                      ? 'border-emerald-400/70 bg-gradient-to-b from-emerald-950/70 to-stone-950 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                      : preset.enabled
                      ? 'border-stone-700/90 bg-gradient-to-b from-stone-800/45 to-stone-900/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
                      : 'border-stone-800/70 bg-stone-950/60 opacity-65 hover:opacity-90'
                  }`}
                >
                  {/* Top row: LED + toggle + M/S */}
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => togglePresetEnabled(preset.id)}
                      aria-pressed={preset.enabled}
                      className="flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
                      title={preset.enabled ? 'Disable channel' : 'Enable channel'}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
                          isRx
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse'
                            : preset.enabled
                            ? preset.muted
                              ? 'bg-red-400/80'
                              : 'bg-amber-400 shadow-[0_0_5px_rgba(251,191,36,0.55)]'
                            : 'bg-stone-700'
                        }`}
                      />
                      <span className="px-1 py-0.5 rounded bg-stone-950/80 border border-stone-800 font-mono text-[9px] font-bold text-stone-300 leading-none">
                        {preset.modulation}
                      </span>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updatePreset(preset.id, { muted: !preset.muted })
                        }
                        className={`w-4.5 h-4.5 px-1 rounded text-[9px] font-mono font-bold cursor-pointer transition-colors ${
                          preset.muted
                            ? 'bg-red-500/30 border border-red-400/50 text-red-200'
                            : 'bg-stone-950/70 border border-stone-800 text-stone-500 hover:text-stone-200'
                        }`}
                        title="Mute channel"
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePreset(preset.id, { solo: !preset.solo })
                        }
                        className={`w-4.5 h-4.5 px-1 rounded text-[9px] font-mono font-bold cursor-pointer transition-colors ${
                          preset.solo
                            ? 'bg-amber-500 border border-amber-300 text-stone-950'
                            : 'bg-stone-950/70 border border-stone-800 text-stone-500 hover:text-stone-200'
                        }`}
                        title="Solo channel"
                      >
                        S
                      </button>
                      {preset.source === 'custom' && (
                        <button
                          type="button"
                          onClick={() => removePreset(preset.id)}
                          className="p-0.5 text-stone-500 hover:text-red-400 cursor-pointer"
                          title="Delete custom channel"
                        >
                          <Trash className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Frequency readout button */}
                  <button
                    type="button"
                    onClick={() => togglePresetEnabled(preset.id)}
                    aria-pressed={preset.enabled}
                    className="text-left min-w-0 cursor-pointer"
                  >
                    <div
                      className={`font-mono text-sm font-bold tracking-wider leading-tight ${
                        isRx
                          ? 'text-emerald-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.4)]'
                          : preset.enabled
                          ? 'text-amber-200'
                          : 'text-stone-400'
                      }`}
                    >
                      {preset.frequencyMhz}
                    </div>
                    <div className="text-[10px] text-stone-400 truncate mt-0.5">
                      {preset.label}
                    </div>
                  </button>

                  {isRx ? (
                    <div className="text-[9px] font-mono font-semibold text-emerald-300 truncate bg-emerald-500/10 border border-emerald-500/25 rounded px-1.5 py-0.5">
                      RX {senders.join(', ')}
                    </div>
                  ) : preset.enabled ? (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={preset.volume}
                        onChange={(e) =>
                          updatePreset(preset.id, { volume: Number(e.target.value) })
                        }
                        className="flex-1 accent-amber-500 h-1 cursor-pointer min-w-0"
                        title={`Channel volume: ${Math.round(preset.volume * 100)}%`}
                      />
                      <span className="text-[9px] font-mono text-stone-500 w-7 text-right shrink-0">
                        {Math.round(preset.volume * 100)}%
                      </span>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Transceiver Net Links (SRS Servers) */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-400">
              Net Links ({enabledServersCount}/{servers.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowAddServer((v) => !v)}
              className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Net
            </button>
          </div>

          {showAddServer && (
            <form
              onSubmit={handleAddServer}
              className="mb-2.5 p-2.5 rounded-xl border border-stone-700/80 bg-stone-900/80 space-y-2"
            >
              <input
                value={newServerLabel}
                onChange={(e) => setNewServerLabel(e.target.value)}
                placeholder="Label (e.g. Event Server)"
                className="w-full h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
              />
              <input
                value={newServerAddr}
                onChange={(e) => setNewServerAddr(e.target.value)}
                placeholder="host:5002"
                className="w-full h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddServer(false)}
                  className="px-2.5 py-1 rounded-lg text-[11px] text-stone-400 hover:text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-stone-950 text-[11px] font-bold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          {servers.length === 0 ? (
            <p className="text-xs text-stone-500 py-2 font-mono">
              No SRS nets configured. Add one manually or set SRS Address in Admin.
            </p>
          ) : (
            <div className="space-y-1.5">
              {servers.map((srv) => {
                const st = serverStatuses[srv.serverKey];
                const hasPw = srv.hasApiEamPassword || srv.hasKeyringEamPassword;
                return (
                  <div
                    key={srv.serverKey}
                    className={`p-2 rounded-xl border transition-all ${
                      srv.enabled
                        ? 'border-stone-700/90 bg-gradient-to-b from-stone-800/40 to-stone-900/90'
                        : 'border-stone-800/70 bg-stone-950/60 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleServerEnabled(srv.serverKey)}
                        aria-pressed={srv.enabled}
                        className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
                        title={srv.enabled ? 'Disable net link' : 'Enable net link'}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass(st?.state)}`}
                          title={st?.error || st?.state || 'stopped'}
                        />
                        <span className="text-xs font-semibold text-stone-100 truncate">
                          {srv.label}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          value={srv.coalition}
                          onChange={(e) =>
                            updateServerAuth(srv.serverKey, {
                              coalition: e.target.value as SrsCoalition,
                            })
                          }
                          className="h-6 px-1.5 rounded-md bg-stone-950 border border-stone-800 text-[9px] font-mono font-bold uppercase text-stone-300"
                        >
                          <option value="blue">BLU</option>
                          <option value="red">RED</option>
                          <option value="spectator">SPC</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPwServerKey(
                              editingPwServerKey === srv.serverKey ? null : srv.serverKey
                            );
                            setPwDraft('');
                          }}
                          className={`p-1 rounded-md border cursor-pointer transition-colors ${
                            hasPw
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                              : 'border-stone-800 bg-stone-950 text-stone-500 hover:text-amber-300'
                          }`}
                          title={
                            srv.hasApiEamPassword
                              ? 'EAM password synced from server record (click to override locally)'
                              : srv.hasKeyringEamPassword
                              ? 'Local EAM password saved in Windows Credential Manager'
                              : 'Set local EAM password'
                          }
                        >
                          <Key className="w-3 h-3" />
                        </button>
                        {srv.isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomServer(srv.serverKey)}
                            className="p-1 rounded-md text-stone-500 hover:text-red-400 cursor-pointer"
                            title="Remove custom server"
                          >
                            <Trash className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-1 pl-4 flex items-center justify-between gap-2 text-[10px] font-mono text-stone-500">
                      <span className="truncate">{srv.address}</span>
                      {st?.error ? (
                        <span
                          className="text-red-400 shrink-0 inline-flex items-center"
                          title={`Error: ${st.error}`}
                          aria-label={`Error: ${st.error}`}
                        >
                          <WarningCircle className="w-3.5 h-3.5" weight="fill" />
                        </span>
                      ) : st?.state === 'connecting' ? (
                        <span
                          className="text-amber-400 shrink-0 inline-flex items-center"
                          title="Connecting..."
                          aria-label="Connecting"
                        >
                          <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                        </span>
                      ) : st?.state === 'connected' ? (
                        st.eamAuthenticated === true ? (
                          <span
                            className="text-emerald-400 shrink-0 inline-flex items-center"
                            title="Connected · EAM Authenticated"
                            aria-label="Connected, EAM Authenticated"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" weight="fill" />
                          </span>
                        ) : st.eamAuthenticated === false ? (
                          <span
                            className="text-amber-400 shrink-0 inline-flex items-center"
                            title="Connected · Waiting for EAM Auth"
                            aria-label="Connected, waiting for EAM authentication"
                          >
                            <Clock className="w-3.5 h-3.5" weight="fill" />
                          </span>
                        ) : (
                          <span
                            className="text-emerald-400 shrink-0 inline-flex items-center"
                            title="Connected"
                            aria-label="Connected"
                          >
                            <CheckCircle className="w-3.5 h-3.5" weight="fill" />
                          </span>
                        )
                      ) : null}
                    </div>

                    {editingPwServerKey === srv.serverKey && (
                      <div className="mt-2 pl-4 flex items-center gap-1.5">
                        <input
                          type="password"
                          value={pwDraft}
                          onChange={(e) => setPwDraft(e.target.value)}
                          placeholder="Local EAM password override"
                          className="flex-1 h-7 px-2 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-100 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSavePassword(srv.serverKey)}
                          className="px-2 h-7 rounded-lg bg-amber-500 text-stone-950 text-[10px] font-bold cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Audio Patch & RF Effects */}
        <section className="rounded-xl border border-stone-800/90 bg-stone-900/50 p-2.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-400">
              Audio Patch
            </h3>
            <button
              type="button"
              onClick={() => void refreshDevices()}
              className="text-[9px] font-mono uppercase tracking-wider text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              Rescan
            </button>
          </div>
          <select
            value={audioConfig.outputDeviceId ?? ''}
            onChange={(e) =>
              updateAudioConfig({
                outputDeviceId: e.target.value || null,
              })
            }
            className="w-full h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-200 font-mono"
          >
            <option value="">System Default Output</option>
            {outputDevices.map((dev) => (
              <option key={dev.id} value={dev.id}>
                {dev.name} {dev.isDefault ? '(Default)' : ''}
              </option>
            ))}
          </select>

          <div className="pt-2 border-t border-stone-800/80 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                updateAudioConfig({ radioFxEnabled: !audioConfig.radioFxEnabled })
              }
              aria-pressed={audioConfig.radioFxEnabled}
              className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider font-bold text-stone-200 cursor-pointer"
            >
              <span
                className={`w-2 h-2 rounded-full transition-colors ${
                  audioConfig.radioFxEnabled
                    ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.6)]'
                    : 'bg-stone-700'
                }`}
              />
              <span>Radio FX</span>
            </button>
            <span className="text-[10px] font-mono text-stone-400">
              {audioConfig.radioFxEnabled ? 'ON' : 'BYPASS'}
            </span>
          </div>
        </section>

        {/* Comms Log */}
        <section>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-400">
              Comms Log ({txLog.length})
            </h3>
            {txLog.length > 0 && (
              <button
                type="button"
                onClick={clearTxLog}
                className="text-[9px] font-mono uppercase tracking-wider text-stone-400 hover:text-stone-200 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <div className="max-h-32 overflow-y-auto rounded-xl border border-emerald-950/70 bg-[#060d09] shadow-[inset_0_2px_10px_rgba(0,0,0,0.8)] divide-y divide-emerald-950/60">
            {txLog.length === 0 ? (
              <p className="p-2.5 text-[10px] font-mono text-emerald-500/40">
                — AWAITING TRANSMISSIONS —
              </p>
            ) : (
              txLog.map((item) => (
                <div
                  key={item.id}
                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono"
                >
                  <div className="min-w-0 truncate">
                    <span className="text-amber-300 font-bold">
                      {item.freqMhz}
                    </span>
                    <span className="text-emerald-500/60 ml-1">{item.modulation}</span>
                    <span className="text-stone-600 mx-1.5">│</span>
                    <span className="text-emerald-200/90">{item.senderName}</span>
                  </div>
                  <span className="text-[9px] text-emerald-500/50 shrink-0">
                    {item.serverLabel}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
