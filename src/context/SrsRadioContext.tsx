import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from './AppContext';
import { fetchTaskForceServers } from '../services/serverBrowserService';
import { fetchTaskforceFrequencies } from '../services/srsFrequencyService';
import {
  isTauriRuntime,
  onSrsRxActivity,
  onSrsServerStatus,
  srsGetStateCommand,
  srsHasEamPasswordCommand,
  srsListOutputDevicesCommand,
  srsSetAudioConfigCommand,
  srsSetEamPasswordCommand,
  srsStartMonitoringCommand,
  srsStopMonitoringCommand,
  srsUpdatePresetsCommand,
  srsUpdateServersCommand,
} from '../services/tauriBridge';
import {
  DcsServerEntry,
  SrsAudioConfig,
  SrsAudioDevice,
  SrsCoalition,
  SrsFreqPreset,
  SrsLogEntry,
  SrsModulation,
  SrsRxActivityEvent,
  SrsServerStatusEvent,
  SrsServerTarget,
} from '../types';

const STORAGE_KEY = 'gtfo_srs_scanner_v1';
const MAX_LOG_ENTRIES = 50;

export function parseFreqMhzToHz(raw: string): number | null {
  const cleaned = raw.trim().replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0 || num > 1000) return null;
  return Math.round(num * 1_000_000);
}

export function formatFreqHzToMhz(freqHz: number): string {
  return (freqHz / 1_000_000).toFixed(3);
}

const DEFAULT_PRESETS: SrsFreqPreset[] = [
  {
    id: 'default-145-000-am',
    label: 'CTAF / Common',
    frequencyMhz: '145.000',
    freqHz: 145_000_000,
    modulation: 'AM',
    enabled: true,
    volume: 1,
    muted: false,
    solo: false,
    source: 'default',
  },
  {
    id: 'default-351-500-am',
    label: 'Preset 351.500',
    frequencyMhz: '351.500',
    freqHz: 351_500_000,
    modulation: 'AM',
    enabled: true,
    volume: 1,
    muted: false,
    solo: false,
    source: 'default',
  },
  {
    id: 'default-327-500-am',
    label: 'Preset 327.500',
    frequencyMhz: '327.500',
    freqHz: 327_500_000,
    modulation: 'AM',
    enabled: true,
    volume: 1,
    muted: false,
    solo: false,
    source: 'default',
  },
  {
    id: 'default-250-800-am',
    label: 'Preset 250.800',
    frequencyMhz: '250.800',
    freqHz: 250_800_000,
    modulation: 'AM',
    enabled: true,
    volume: 1,
    muted: false,
    solo: false,
    source: 'default',
  },
  {
    id: 'default-250-900-am',
    label: 'Preset 250.900',
    frequencyMhz: '250.900',
    freqHz: 250_900_000,
    modulation: 'AM',
    enabled: true,
    volume: 1,
    muted: false,
    solo: false,
    source: 'default',
  },
];

interface PersistedSrsState {
  servers: Record<
    string,
    {
      enabled: boolean;
      coalition: SrsCoalition;
      useEam: boolean;
      isCustom?: boolean;
      label?: string;
      address?: string;
    }
  >;
  presets: SrsFreqPreset[];
  audio: SrsAudioConfig;
}

function loadPersistedState(): PersistedSrsState {
  const fallback: PersistedSrsState = {
    servers: {},
    presets: DEFAULT_PRESETS,
    audio: {
      outputDeviceId: null,
      masterVolume: 1,
      masterMuted: false,
      radioFxEnabled: true,
      radioFxIntensity: 0.35,
    },
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedSrsState>;
    return {
      servers: parsed.servers && typeof parsed.servers === 'object' ? parsed.servers : {},
      presets:
        Array.isArray(parsed.presets) && parsed.presets.length > 0
          ? parsed.presets
          : DEFAULT_PRESETS,
      audio: {
        outputDeviceId: parsed.audio?.outputDeviceId ?? null,
        masterVolume:
          typeof parsed.audio?.masterVolume === 'number'
            ? Math.max(0, Math.min(2, parsed.audio.masterVolume))
            : 1,
        masterMuted: Boolean(parsed.audio?.masterMuted),
        radioFxEnabled:
          typeof parsed.audio?.radioFxEnabled === 'boolean'
            ? parsed.audio.radioFxEnabled
            : true,
        radioFxIntensity:
          typeof parsed.audio?.radioFxIntensity === 'number'
            ? Math.max(0, Math.min(1, parsed.audio.radioFxIntensity))
            : 0.35,
      },
    };
  } catch {
    return fallback;
  }
}

export interface SrsRadioContextValue {
  isAvailable: boolean;
  isDrawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  toggleDrawer: () => void;
  isMonitoring: boolean;
  isBusy: boolean;
  errorMsg: string | null;
  servers: SrsServerTarget[];
  presets: SrsFreqPreset[];
  audioConfig: SrsAudioConfig;
  outputDevices: SrsAudioDevice[];
  serverStatuses: Record<string, SrsServerStatusEvent>;
  activeRxMap: Record<string, SrsRxActivityEvent>;
  txLog: SrsLogEntry[];
  activeRxCount: number;
  enabledServerCount: number;
  enabledPresetCount: number;
  startMonitoring: () => Promise<void>;
  stopMonitoring: () => Promise<void>;
  toggleMonitoring: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  refreshPortalData: () => Promise<void>;
  syncPortalServers: (list: DcsServerEntry[]) => void;
  toggleServerEnabled: (serverKey: string, fallback?: { label: string; address: string }) => void;
  updateServerAuth: (
    serverKey: string,
    patch: { coalition?: SrsCoalition; useEam?: boolean }
  ) => void;
  setCustomEamPassword: (serverKey: string, password: string) => Promise<void>;
  addCustomServer: (label: string, address: string, coalition?: SrsCoalition) => void;
  removeCustomServer: (serverKey: string) => void;
  togglePresetEnabled: (presetId: string) => void;
  updatePreset: (
    presetId: string,
    patch: Partial<Pick<SrsFreqPreset, 'label' | 'volume' | 'muted' | 'solo'>>
  ) => void;
  addCustomPreset: (label: string, frequencyMhz: string, modulation: SrsModulation) => boolean;
  removePreset: (presetId: string) => void;
  updateAudioConfig: (patch: Partial<SrsAudioConfig>) => void;
  clearTxLog: () => void;
}

const SrsRadioContext = createContext<SrsRadioContextValue | null>(null);

function normalizeServerKey(name: string): string {
  return name.trim().toLowerCase();
}

function buildServerTargetPayload(s: SrsServerTarget) {
  return {
    serverKey: s.serverKey,
    label: s.label,
    address: s.address,
    enabled: s.enabled,
    coalition: s.coalition,
    useEam: s.useEam,
    eamPassword: s.eamPassword ?? null,
  };
}

function buildPresetPayload(p: SrsFreqPreset) {
  return {
    id: p.id,
    label: p.label,
    freqHz: p.freqHz,
    modulation: p.modulation,
    enabled: p.enabled,
    volume: p.volume,
    muted: p.muted,
    solo: p.solo,
  };
}

export const SrsRadioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAvailable = isTauriRuntime();
  const { settings, userSession } = useApp();
  const portalBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const initialRef = useRef<PersistedSrsState | null>(null);
  if (!initialRef.current) {
    initialRef.current = loadPersistedState();
  }

  const [isDrawerOpen, setDrawerOpen] = useState(false);
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [persistedServers, setPersistedServers] = useState<PersistedSrsState['servers']>(
    initialRef.current.servers
  );
  const [portalServers, setPortalServers] = useState<DcsServerEntry[]>([]);
  const [keyringFlags, setKeyringFlags] = useState<Record<string, boolean>>({});
  const [presets, setPresets] = useState<SrsFreqPreset[]>(initialRef.current.presets);
  const [audioConfig, setAudioConfig] = useState<SrsAudioConfig>(initialRef.current.audio);
  const [outputDevices, setOutputDevices] = useState<SrsAudioDevice[]>([]);

  const [serverStatuses, setServerStatuses] = useState<Record<string, SrsServerStatusEvent>>({});
  const [activeRxMap, setActiveRxMap] = useState<Record<string, SrsRxActivityEvent>>({});
  const [txLog, setTxLog] = useState<SrsLogEntry[]>([]);

  // Persist user preferences locally
  useEffect(() => {
    if (!isAvailable) return;
    try {
      const payload: PersistedSrsState = {
        servers: persistedServers,
        presets,
        audio: audioConfig,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [isAvailable, persistedServers, presets, audioConfig]);

  const servers = useMemo<SrsServerTarget[]>(() => {
    const out: SrsServerTarget[] = [];
    const seen = new Set<string>();

    for (const entry of portalServers) {
      const addr = entry.srs_address?.trim();
      if (!addr) continue;
      const key = normalizeServerKey(entry.server_name);
      seen.add(key);
      const saved = persistedServers[key];
      const defaultChecked =
        /\b(tn1|tn2|cn1)\b/i.test(entry.server_name) ||
        /\b(tn1|tn2|cn1)\b/i.test(entry.display_name || '');

      out.push({
        serverKey: key,
        label: entry.display_name || entry.server_name,
        address: addr,
        enabled: saved ? saved.enabled : defaultChecked,
        coalition: saved?.coalition ?? 'blue',
        useEam: saved?.useEam ?? true,
        eamPassword: entry.srs_eam_password ?? null,
        isCustom: false,
        hasApiEamPassword: Boolean(entry.has_srs_eam_password || entry.srs_eam_password),
        hasKeyringEamPassword: Boolean(keyringFlags[key]),
        accessLocked: Boolean(entry.access_locked),
      });
    }

    for (const [key, saved] of Object.entries(persistedServers)) {
      if (seen.has(key) || !saved.isCustom || !saved.address) continue;
      out.push({
        serverKey: key,
        label: saved.label || key,
        address: saved.address,
        enabled: saved.enabled,
        coalition: saved.coalition ?? 'blue',
        useEam: saved.useEam ?? true,
        eamPassword: null,
        isCustom: true,
        hasApiEamPassword: false,
        hasKeyringEamPassword: Boolean(keyringFlags[key]),
      });
    }

    return out;
  }, [portalServers, persistedServers, keyringFlags]);

  const refreshDevices = useCallback(async () => {
    if (!isAvailable) return;
    try {
      const devices = await srsListOutputDevicesCommand();
      setOutputDevices(devices);
    } catch (err) {
      console.warn('[SRS] Failed to list output devices:', err);
    }
  }, [isAvailable]);

  const syncPortalServers = useCallback((list: DcsServerEntry[]) => {
    if (Array.isArray(list)) {
      setPortalServers(list);
    }
  }, []);

  const refreshPortalData = useCallback(async () => {
    if (!isAvailable) return;
    try {
      const serverResp = await fetchTaskForceServers(
        portalBaseUrl,
        { refresh: false },
        userSession?.accessToken
      );
      if (Array.isArray(serverResp?.servers)) {
        setPortalServers(serverResp.servers);
      }
    } catch (err) {
      console.warn('[SRS] Failed to fetch task force servers:', err);
      setErrorMsg((prev) =>
        prev ?? (err instanceof Error ? `Failed to load servers: ${err.message}` : 'Failed to load SRS servers.')
      );
    }

    try {
      const freqs = await fetchTaskforceFrequencies(portalBaseUrl, userSession?.accessToken);
      if (freqs.length > 0) {
        setPresets((prev) => {
          const existingKeys = new Set(
            prev.map((p) => `${p.freqHz}:${p.modulation}`)
          );
          const next = [...prev];
          let changed = false;
          for (const f of freqs) {
            const hz = parseFreqMhzToHz(f.frequency);
            const modRaw = (f.modulation || 'AM').toUpperCase();
            if (!hz || (modRaw !== 'AM' && modRaw !== 'FM')) continue;
            const mod = modRaw as SrsModulation;
            const dedupeKey = `${hz}:${mod}`;
            if (existingKeys.has(dedupeKey)) continue;
            existingKeys.add(dedupeKey);
            next.push({
              id: `portal-${f.id}`,
              label: f.name,
              frequencyMhz: formatFreqHzToMhz(hz),
              freqHz: hz,
              modulation: mod,
              enabled: false,
              volume: 1,
              muted: false,
              solo: false,
              source: 'portal',
            });
            changed = true;
          }
          return changed ? next : prev;
        });
      }
    } catch {
      // Optional portal presets sync; keep local defaults if endpoint is unavailable
    }
  }, [isAvailable, portalBaseUrl, userSession?.accessToken]);

  // Check keyring flags for custom servers
  useEffect(() => {
    if (!isAvailable) return;
    const customKeys = Object.entries(persistedServers)
      .filter(([, v]) => v.isCustom)
      .map(([k]) => k);
    if (customKeys.length === 0) return;

    let cancelled = false;
    Promise.all(
      customKeys.map(async (key) => [key, await srsHasEamPasswordCommand(key)] as const)
    ).then((pairs) => {
      if (cancelled) return;
      setKeyringFlags((prev) => {
        const next = { ...prev };
        for (const [k, v] of pairs) next[k] = v;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isAvailable, persistedServers]);

  // Initial load + subscribe to Rust SRS events
  useEffect(() => {
    if (!isAvailable) return;
    void refreshDevices();
    void srsGetStateCommand().then((snap) => setIsMonitoring(snap.isMonitoring));

    let unlistenStatus: (() => void) | null = null;
    let unlistenRx: (() => void) | null = null;

    void onSrsServerStatus((event) => {
      setServerStatuses((prev) => ({
        ...prev,
        [event.serverKey]: event,
      }));
    }).then((fn) => {
      unlistenStatus = fn;
    });

    void onSrsRxActivity((event) => {
      const rxKey = `${event.serverKey}::${event.senderGuid}`;
      setActiveRxMap((prev) => {
        const next = { ...prev };
        if (event.isActive) {
          next[rxKey] = event;
        } else {
          delete next[rxKey];
        }
        return next;
      });

      if (event.isActive) {
        const entry: SrsLogEntry = {
          id: `${event.timestampMs}-${rxKey}`,
          serverKey: event.serverKey,
          serverLabel: event.serverLabel,
          freqMhz: formatFreqHzToMhz(event.freqHz),
          modulation: event.modulation,
          senderName: event.senderName,
          timestampMs: event.timestampMs,
        };
        setTxLog((prev) => [entry, ...prev].slice(0, MAX_LOG_ENTRIES));
      }
    }).then((fn) => {
      unlistenRx = fn;
    });

    return () => {
      unlistenStatus?.();
      unlistenRx?.();
    };
  }, [isAvailable, refreshDevices]);

  // Load portal servers & frequencies on mount and when userSession updates
  useEffect(() => {
    if (!isAvailable) return;
    void refreshPortalData();
  }, [isAvailable, userSession?.accessToken, refreshPortalData]);

  // Refresh if drawer is opened with no portal servers loaded yet
  useEffect(() => {
    if (!isAvailable || !isDrawerOpen || portalServers.length > 0) return;
    void refreshPortalData();
  }, [isAvailable, isDrawerOpen, portalServers.length, refreshPortalData]);

  // Live-sync server/preset/audio changes to Rust while monitoring
  useEffect(() => {
    if (!isAvailable || !isMonitoring) return;
    void srsUpdateServersCommand(servers.map(buildServerTargetPayload));
  }, [isAvailable, isMonitoring, servers]);

  useEffect(() => {
    if (!isAvailable || !isMonitoring) return;
    void srsUpdatePresetsCommand(presets.map(buildPresetPayload));
  }, [isAvailable, isMonitoring, presets]);

  useEffect(() => {
    if (!isAvailable || !isMonitoring) return;
    void srsSetAudioConfigCommand(audioConfig);
  }, [isAvailable, isMonitoring, audioConfig]);

  const startMonitoring = useCallback(async () => {
    if (!isAvailable) return;
    setErrorMsg(null);
    const enabledServers = servers.filter((s) => s.enabled);
    if (enabledServers.length === 0) {
      setErrorMsg('Select at least one SRS server to monitor.');
      setDrawerOpen(true);
      return;
    }
    const enabledPresets = presets.filter((p) => p.enabled);
    if (enabledPresets.length === 0) {
      setErrorMsg('Select at least one frequency preset to monitor.');
      setDrawerOpen(true);
      return;
    }
    setIsBusy(true);
    try {
      await srsStartMonitoringCommand({
        servers: servers.map(buildServerTargetPayload),
        presets: presets.map(buildPresetPayload),
        audio: audioConfig,
      });
      setIsMonitoring(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusy(false);
    }
  }, [isAvailable, servers, presets, audioConfig]);

  const stopMonitoring = useCallback(async () => {
    if (!isAvailable) return;
    setIsBusy(true);
    try {
      await srsStopMonitoringCommand();
      setIsMonitoring(false);
      setActiveRxMap({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusy(false);
    }
  }, [isAvailable]);

  const toggleMonitoring = useCallback(async () => {
    if (isMonitoring) {
      await stopMonitoring();
    } else {
      await startMonitoring();
    }
  }, [isMonitoring, startMonitoring, stopMonitoring]);

  const toggleServerEnabled = useCallback(
    (serverKeyRaw: string, fallback?: { label: string; address: string }) => {
      const key = normalizeServerKey(serverKeyRaw);
      setPersistedServers((prev) => {
        const current = prev[key];
        const nextEnabled = current
          ? !current.enabled
          : !servers.find((s) => s.serverKey === key)?.enabled;
        const isPortal = portalServers.some(
          (ps) => normalizeServerKey(ps.server_name) === key
        );
        return {
          ...prev,
          [key]: {
            enabled: nextEnabled,
            coalition: current?.coalition ?? 'blue',
            useEam: current?.useEam ?? true,
            isCustom: current?.isCustom ?? (!isPortal && Boolean(fallback)),
            label: current?.label ?? fallback?.label,
            address: current?.address ?? fallback?.address,
          },
        };
      });
    },
    [portalServers, servers]
  );

  const updateServerAuth = useCallback(
    (serverKeyRaw: string, patch: { coalition?: SrsCoalition; useEam?: boolean }) => {
      const key = normalizeServerKey(serverKeyRaw);
      setPersistedServers((prev) => {
        const current = prev[key];
        const existingTarget = servers.find((s) => s.serverKey === key);
        return {
          ...prev,
          [key]: {
            enabled: current?.enabled ?? existingTarget?.enabled ?? false,
            coalition: patch.coalition ?? current?.coalition ?? existingTarget?.coalition ?? 'blue',
            useEam: patch.useEam ?? current?.useEam ?? existingTarget?.useEam ?? true,
            isCustom: current?.isCustom ?? existingTarget?.isCustom,
            label: current?.label ?? existingTarget?.label,
            address: current?.address ?? existingTarget?.address,
          },
        };
      });
    },
    [servers]
  );

  const setCustomEamPassword = useCallback(async (serverKeyRaw: string, password: string) => {
    const key = normalizeServerKey(serverKeyRaw);
    await srsSetEamPasswordCommand(key, password);
    setKeyringFlags((prev) => ({
      ...prev,
      [key]: password.trim().length > 0,
    }));
  }, []);

  const addCustomServer = useCallback(
    (label: string, address: string, coalition: SrsCoalition = 'blue') => {
      const trimmedLabel = label.trim();
      const trimmedAddr = address.trim();
      if (!trimmedLabel || !trimmedAddr) return;
      const key = `custom:${normalizeServerKey(trimmedLabel)}:${Date.now()}`;
      setPersistedServers((prev) => ({
        ...prev,
        [key]: {
          enabled: true,
          coalition,
          useEam: true,
          isCustom: true,
          label: trimmedLabel,
          address: trimmedAddr,
        },
      }));
    },
    []
  );

  const removeCustomServer = useCallback((serverKeyRaw: string) => {
    const key = normalizeServerKey(serverKeyRaw);
    setPersistedServers((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    void srsSetEamPasswordCommand(key, '');
  }, []);

  const togglePresetEnabled = useCallback((presetId: string) => {
    setPresets((prev) =>
      prev.map((p) => (p.id === presetId ? { ...p, enabled: !p.enabled } : p))
    );
  }, []);

  const updatePreset = useCallback(
    (
      presetId: string,
      patch: Partial<Pick<SrsFreqPreset, 'label' | 'volume' | 'muted' | 'solo'>>
    ) => {
      setPresets((prev) =>
        prev.map((p) => (p.id === presetId ? { ...p, ...patch } : p))
      );
    },
    []
  );

  const addCustomPreset = useCallback(
    (label: string, frequencyMhz: string, modulation: SrsModulation): boolean => {
      const hz = parseFreqMhzToHz(frequencyMhz);
      if (!hz) return false;
      const cleanLabel = label.trim() || `${formatFreqHzToMhz(hz)} ${modulation}`;
      setPresets((prev) => [
        ...prev,
        {
          id: `custom-${Date.now()}`,
          label: cleanLabel,
          frequencyMhz: formatFreqHzToMhz(hz),
          freqHz: hz,
          modulation,
          enabled: true,
          volume: 1,
          muted: false,
          solo: false,
          source: 'custom',
        },
      ]);
      return true;
    },
    []
  );

  const removePreset = useCallback((presetId: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== presetId));
  }, []);

  const updateAudioConfig = useCallback((patch: Partial<SrsAudioConfig>) => {
    setAudioConfig((prev) => ({
      ...prev,
      ...patch,
    }));
  }, []);

  const clearTxLog = useCallback(() => {
    setTxLog([]);
  }, []);

  const value = useMemo<SrsRadioContextValue>(() => {
    const activeRxCount = Object.keys(activeRxMap).length;
    const enabledServerCount = servers.filter((s) => s.enabled).length;
    const enabledPresetCount = presets.filter((p) => p.enabled).length;

    return {
      isAvailable,
      isDrawerOpen,
      setDrawerOpen,
      toggleDrawer: () => setDrawerOpen((v) => !v),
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
      activeRxCount,
      enabledServerCount,
      enabledPresetCount,
      startMonitoring,
      stopMonitoring,
      toggleMonitoring,
      refreshDevices,
      refreshPortalData,
      syncPortalServers,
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
    };
  }, [
    isAvailable,
    isDrawerOpen,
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
    startMonitoring,
    stopMonitoring,
    toggleMonitoring,
    refreshDevices,
    refreshPortalData,
    syncPortalServers,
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
  ]);

  return <SrsRadioContext.Provider value={value}>{children}</SrsRadioContext.Provider>;
};

export function useSrsRadio(): SrsRadioContextValue {
  const ctx = useContext(SrsRadioContext);
  if (!ctx) {
    throw new Error('useSrsRadio must be used within SrsRadioProvider');
  }
  return ctx;
}
