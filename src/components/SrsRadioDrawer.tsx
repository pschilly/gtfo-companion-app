import React, { useMemo, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Clock,
  Key,
  Play,
  Plus,
  Radio,
  ShieldCheck,
  SpeakerHigh,
  SpeakerSlash,
  Stop,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useSrsRadio } from '../context/SrsRadioContext';
import { formatFreqHzToMhz } from '../context/SrsRadioContext';
import { SrsCoalition, SrsModulation } from '../types';

function statusDotClass(state?: string): string {
  switch (state) {
    case 'connected':
      return 'bg-emerald-400 shadow-[0_0_8px_#34d399]';
    case 'connecting':
      return 'bg-amber-400 animate-pulse';
    case 'error':
      return 'bg-red-500';
    default:
      return 'bg-stone-600';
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

  const activeByPreset = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const rx of Object.values(activeRxMap)) {
      if (!rx.presetId) continue;
      if (!map[rx.presetId]) map[rx.presetId] = [];
      map[rx.presetId].push(`${rx.senderName} (${rx.serverLabel})`);
    }
    return map;
  }, [activeRxMap]);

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
    <div className="fixed right-4 top-16 bottom-4 z-50 w-[420px] max-w-[calc(100vw-2rem)] rounded-2xl border border-stone-800 bg-stone-950/95 backdrop-blur-xl shadow-2xl shadow-black/70 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-800 flex items-center justify-between gap-2 bg-stone-900/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center border ${
              isMonitoring
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
            }`}
          >
            <Radio className="w-4 h-4" weight={isMonitoring ? 'fill' : 'regular'} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-stone-100 leading-tight">
              SRS Radio Scanner
            </h2>
            <p className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
              Listen-Only · EAM · Desktop
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refreshPortalData()}
            className="p-1.5 rounded-lg border border-stone-800 bg-stone-900 text-stone-400 hover:text-amber-300 cursor-pointer"
            title="Refresh servers & frequencies"
          >
            <ArrowsClockwise className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="p-1.5 rounded-lg border border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-100 cursor-pointer"
            title="Minimize to mini bar"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Master Control Bar */}
      <div className="px-4 py-3 border-b border-stone-800/80 bg-stone-950 flex items-center gap-3">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void toggleMonitoring()}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
            isMonitoring
              ? 'bg-red-500/20 hover:bg-red-500/30 border border-red-500/50 text-red-300'
              : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
          }`}
        >
          {isMonitoring ? (
            <>
              <Stop className="w-3.5 h-3.5" weight="fill" />
              Stop
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" weight="fill" />
              Listen
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => updateAudioConfig({ masterMuted: !audioConfig.masterMuted })}
          className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${
            audioConfig.masterMuted
              ? 'bg-red-500/15 border-red-500/40 text-red-300'
              : 'bg-stone-900 border-stone-800 text-stone-300 hover:text-amber-300'
          }`}
          title={audioConfig.masterMuted ? 'Unmute master' : 'Mute master'}
        >
          {audioConfig.masterMuted ? (
            <SpeakerSlash className="w-4 h-4" />
          ) : (
            <SpeakerHigh className="w-4 h-4" />
          )}
        </button>

        <div className="flex items-center gap-2 flex-1 min-w-0">
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={audioConfig.masterVolume}
            onChange={(e) =>
              updateAudioConfig({ masterVolume: Number(e.target.value) })
            }
            className="w-full accent-amber-500 cursor-pointer"
          />
          <span className="text-[11px] font-mono text-stone-400 w-9 text-right">
            {Math.round(audioConfig.masterVolume * 100)}%
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs flex items-start gap-2">
          <WarningCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {/* Servers Section */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              SRS Servers ({servers.filter((s) => s.enabled).length}/{servers.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowAddServer((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Custom
            </button>
          </div>

          {showAddServer && (
            <form
              onSubmit={handleAddServer}
              className="mb-2.5 p-2.5 rounded-xl border border-stone-800 bg-stone-900/70 space-y-2"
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
            <p className="text-xs text-stone-500 py-2">
              No servers with an SRS address found. Add one manually or configure SRS Address in Admin.
            </p>
          ) : (
            <div className="space-y-1.5">
              {servers.map((srv) => {
                const st = serverStatuses[srv.serverKey];
                const hasPw = srv.hasApiEamPassword || srv.hasKeyringEamPassword;
                return (
                  <div
                    key={srv.serverKey}
                    className={`p-2.5 rounded-xl border transition-colors ${
                      srv.enabled
                        ? 'border-stone-700 bg-stone-900/70'
                        : 'border-stone-800/70 bg-stone-950/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={srv.enabled}
                          onChange={() => toggleServerEnabled(srv.serverKey)}
                          className="rounded accent-amber-500"
                        />
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass(st?.state)}`}
                          title={st?.error || st?.state || 'stopped'}
                        />
                        <span className="text-xs font-semibold text-stone-100 truncate">
                          {srv.label}
                        </span>
                      </label>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={srv.coalition}
                          onChange={(e) =>
                            updateServerAuth(srv.serverKey, {
                              coalition: e.target.value as SrsCoalition,
                            })
                          }
                          className="h-6 px-1.5 rounded-md bg-stone-950 border border-stone-800 text-[10px] font-semibold uppercase text-stone-300"
                        >
                          <option value="blue">Blue</option>
                          <option value="red">Red</option>
                          <option value="spectator">Spec</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPwServerKey(
                              editingPwServerKey === srv.serverKey ? null : srv.serverKey
                            );
                            setPwDraft('');
                          }}
                          className={`p-1 rounded-md border cursor-pointer ${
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

                    <div className="mt-1 pl-5 flex items-center justify-between gap-2 text-[10px] font-mono text-stone-500">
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
                      <div className="mt-2 pl-5 flex items-center gap-1.5">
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

        {/* Frequencies Section */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Frequencies ({presets.filter((p) => p.enabled).length}/{presets.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowAddPreset((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Preset
            </button>
          </div>

          {showAddPreset && (
            <form
              onSubmit={handleAddPreset}
              className="mb-2.5 p-2.5 rounded-xl border border-stone-800 bg-stone-900/70 space-y-2"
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
                  className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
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

          <div className="space-y-1.5">
            {presets.map((preset) => {
              const senders = activeByPreset[preset.id] ?? [];
              const isRx = senders.length > 0;
              return (
                <div
                  key={preset.id}
                  className={`p-2 rounded-xl border transition-colors ${
                    isRx
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : preset.enabled
                      ? 'border-stone-800 bg-stone-900/60'
                      : 'border-stone-800/50 bg-stone-950/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preset.enabled}
                        onChange={() => togglePresetEnabled(preset.id)}
                        className="rounded accent-amber-500"
                      />
                      <span
                        className={`font-mono text-xs font-bold ${
                          isRx ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {preset.frequencyMhz}
                      </span>
                      <span className="px-1 py-0.5 rounded bg-stone-800 text-[9px] font-bold text-stone-300">
                        {preset.modulation}
                      </span>
                      <span className="text-[11px] text-stone-300 truncate">
                        {preset.label}
                      </span>
                    </label>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updatePreset(preset.id, { muted: !preset.muted })
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          preset.muted
                            ? 'bg-red-500/25 text-red-300'
                            : 'bg-stone-800 text-stone-400 hover:text-stone-200'
                        }`}
                        title="Mute frequency"
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePreset(preset.id, { solo: !preset.solo })
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          preset.solo
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-stone-800 text-stone-400 hover:text-stone-200'
                        }`}
                        title="Solo frequency"
                      >
                        S
                      </button>
                      {preset.source === 'custom' && (
                        <button
                          type="button"
                          onClick={() => removePreset(preset.id)}
                          className="p-0.5 text-stone-500 hover:text-red-400 cursor-pointer"
                          title="Delete custom preset"
                        >
                          <Trash className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {preset.enabled && (
                    <div className="mt-1.5 pl-5 flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={preset.volume}
                        onChange={(e) =>
                          updatePreset(preset.id, { volume: Number(e.target.value) })
                        }
                        className="flex-1 accent-amber-500 h-1 cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-stone-500 w-8 text-right">
                        {Math.round(preset.volume * 100)}%
                      </span>
                    </div>
                  )}

                  {isRx && (
                    <div className="mt-1 pl-5 text-[10px] font-semibold text-emerald-300 truncate">
                      RX: {senders.join(', ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Audio Output Device */}
        <section className="space-y-2.5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Output Device
              </h3>
              <button
                type="button"
                onClick={() => void refreshDevices()}
                className="text-[10px] text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                Refresh
              </button>
            </div>
            <select
              value={audioConfig.outputDeviceId ?? ''}
              onChange={(e) =>
                updateAudioConfig({
                  outputDeviceId: e.target.value || null,
                })
              }
              className="w-full h-8 px-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-200"
            >
              <option value="">System Default Output</option>
              {outputDevices.map((dev) => (
                <option key={dev.id} value={dev.id}>
                  {dev.name} {dev.isDefault ? '(Default)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="p-2.5 rounded-xl border border-stone-800 bg-stone-900/50 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={audioConfig.radioFxEnabled}
                  onChange={(e) =>
                    updateAudioConfig({ radioFxEnabled: e.target.checked })
                  }
                  className="rounded accent-amber-500"
                />
                <span>Radio TX Effects</span>
              </label>
              <span className="text-[10px] font-mono text-stone-400">
                {Math.round(audioConfig.radioFxIntensity * 100)}%
              </span>
            </div>
            {audioConfig.radioFxEnabled && (
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioConfig.radioFxIntensity}
                onChange={(e) =>
                  updateAudioConfig({ radioFxIntensity: Number(e.target.value) })
                }
                className="w-full accent-amber-500 h-1 cursor-pointer"
                title="Adjust bandpass tone, subtle hiss, and squelch click intensity"
              />
            )}
          </div>
        </section>

        {/* Live TX Log */}
        <section>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Recent Activity ({txLog.length})
            </h3>
            {txLog.length > 0 && (
              <button
                type="button"
                onClick={clearTxLog}
                className="text-[10px] text-stone-400 hover:text-stone-200 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <div className="max-h-36 overflow-y-auto rounded-xl border border-stone-800/80 bg-stone-900/40 divide-y divide-stone-800/60">
            {txLog.length === 0 ? (
              <p className="p-2.5 text-[11px] text-stone-500">
                No transmissions logged yet.
              </p>
            ) : (
              txLog.map((item) => (
                <div
                  key={item.id}
                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-mono text-amber-300">
                      {item.freqMhz} {item.modulation}
                    </span>
                    <span className="text-stone-500 mx-1">·</span>
                    <span className="text-stone-200 font-medium">{item.senderName}</span>
                  </div>
                  <span className="text-[10px] font-mono text-stone-500 shrink-0">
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

// Keep formatFreqHzToMhz imported cleanly for future tooltip formatting
void formatFreqHzToMhz;
