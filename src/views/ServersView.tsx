import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTilt,
  ArrowsClockwise,
  Broadcast,
  Check,
  CheckCircle,
  CircleNotch,
  Clock,
  Cloud,
  Compass,
  Copy,
  Crosshair,
  Eye,
  EyeSlash,
  Gear,
  GlobeHemisphereWest,
  HardDrives,
  House,
  Info,
  Lock,
  MagnifyingGlass,
  MapTrifold,
  PauseCircle,
  Play,
  Radio,
  RocketLaunch,
  ShieldCheck,
  Tag,
  Users,
  Warning,
  Wind,
  X,
} from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { useSrsRadio } from '../context/SrsRadioContext';
import {
  fetchTaskForceServerDetails,
  fetchTaskForceServers,
} from '../services/serverBrowserService';
import {
  getDcsNicknameCommand,
  isTauriRuntime,
  launchDcsAndConnectCommand,
  onDcsLaunchStatus,
  resolveDcsExecutableCommand,
} from '../services/tauriBridge';
import {
  DcsExecutableInfo,
  DcsLaunchStatusEvent,
  DcsServerBrowserSummary,
  DcsServerDetailResponse,
  DcsServerEntry,
} from '../types';

type ServerStatusFilter = 'all' | 'active' | 'running' | 'paused' | 'offline';

const THEATRE_LABELS: Record<string, string> = {
  PersianGulf: 'Persian Gulf',
  GermanyCW: 'Germany Cold War',
  MarianaIslands: 'Mariana Islands',
  MarianaIslandsWWII: 'Mariana Islands WWII',
  Kola: 'Kola',
  SinaiMap: 'Sinai',
  Sinai: 'Sinai',
  Caucasus: 'Caucasus',
  Syria: 'Syria',
  Nevada: 'NTTR (Nevada)',
  Falklands: 'South Atlantic',
  Afghanistan: 'Afghanistan',
  Iraq: 'Iraq',
  TheChannel: 'The Channel',
  Normandy: 'Normandy',
};

function formatTheatreName(raw?: string | null): string {
  if (!raw || !raw.trim()) return 'Unknown Theatre';
  const trimmed = raw.trim();
  if (THEATRE_LABELS[trimmed]) return THEATRE_LABELS[trimmed];
  return trimmed.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function formatDurationSeconds(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function getRemainingRestartSeconds(server: DcsServerEntry, nowMs: number): number | null {
  if (server.restart_at) {
    const targetMs = Date.parse(server.restart_at);
    if (Number.isFinite(targetMs)) {
      return Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    }
  }
  if (
    server.restart_in !== null &&
    server.restart_in !== undefined &&
    Number.isFinite(server.restart_in)
  ) {
    return Math.max(0, Math.floor(server.restart_in));
  }
  return null;
}

function formatRestartCountdown(seconds: number, includeSeconds = false): string {
  if (seconds <= 0) {
    return 'Restarting soon';
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (includeSeconds) {
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  }
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatWind(wind?: { speed: number | null; dir: number | null } | null): string {
  if (!wind || (wind.speed === null && wind.dir === null)) return 'Calm / N/A';
  const dirStr = wind.dir !== null ? `${String(wind.dir).padStart(3, '0')}°` : 'VRB';
  const spdKts = wind.speed !== null ? `${Math.round(wind.speed * 1.94384)} kt (${wind.speed} m/s)` : '';
  return `${dirStr} @ ${spdKts}`.trim();
}

function getStatusPresentation(status: string): {
  label: string;
  pillClass: string;
  dotClass: string;
  bucket: Exclude<ServerStatusFilter, 'all' | 'active'>;
} {
  const lower = (status || '').trim().toLowerCase();
  if (lower === 'running') {
    return {
      label: 'Running',
      pillClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
      dotClass: 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]',
      bucket: 'running',
    };
  }
  if (lower === 'paused') {
    return {
      label: 'Paused',
      pillClass: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
      dotClass: 'bg-amber-400',
      bucket: 'paused',
    };
  }
  const label = lower === 'stopped' ? 'Stopped' : lower === 'shutdown' ? 'Shutdown' : 'Offline';
  return {
    label,
    pillClass: 'bg-stone-800/90 border-stone-700 text-stone-400',
    dotClass: 'bg-stone-500',
    bucket: 'offline',
  };
}

export const ServersView: React.FC = () => {
  const isDesktop = isTauriRuntime();
  const {
    servers: srsServers,
    isMonitoring: isSrsMonitoring,
    toggleServerEnabled: toggleSrsServer,
    setDrawerOpen: setSrsDrawerOpen,
    syncPortalServers,
  } = useSrsRadio();
  const {
    settings,
    userSession,
    effectiveTier,
    permissions,
    dcsEnv,
    dcsNicknameInfo,
    expectedDcsNickname,
    isNicknameMatching,
    refreshDcsNickname,
    updateDcsNickname,
    setActiveTab,
    openSettingsSubTab,
    setSelectedCampaignId,
    openTrainingMap,
    addLog,
  } = useApp();

  const hasCoreMembership = effectiveTier === 'core' && Boolean(permissions.is_core);
  const isServerCoreLocked = useCallback(
    (server: DcsServerEntry): boolean =>
      Boolean(
        server.access_locked ||
          (String(server.access_tier || '').trim().toLowerCase() === 'core' &&
            !hasCoreMembership)
      ),
    [hasCoreMembership]
  );

  const portalBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const activeSavedGamesPath =
    settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath || '';
  const activeWorldRootPath =
    settings.dcsWorldRootPath || dcsEnv?.activeWorldRootPath || '';

  const [servers, setServers] = useState<DcsServerEntry[]>([]);
  const [summary, setSummary] = useState<DcsServerBrowserSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ServerStatusFilter>('all');

  // Local DCS executable resolution
  const [dcsExeInfo, setDcsExeInfo] = useState<DcsExecutableInfo | null>(null);
  const [isCheckingExe, setIsCheckingExe] = useState(false);

  // Per-card UI state
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isSyncingCallsign, setIsSyncingCallsign] = useState(false);

  // Launch & Callsign Check state
  const [launchingServerName, setLaunchingServerName] = useState<string | null>(null);
  const [launchFeedback, setLaunchFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
    showDcsPathButton?: boolean;
  } | null>(null);
  const [callsignPromptState, setCallsignPromptState] = useState<{
    server: DcsServerEntry;
    currentNickname: string | null;
    expectedNickname: string;
  } | null>(null);
  const [isPromptLaunching, setIsPromptLaunching] = useState(false);

  // Server Details Modal state
  const [detailServer, setDetailServer] = useState<DcsServerEntry | null>(null);
  const [detailData, setDetailData] = useState<DcsServerDetailResponse | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const loadServers = useCallback(
    async (options: { forceRefresh?: boolean; silent?: boolean } = {}) => {
      if (options.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMsg(null);

      try {
        const res = await fetchTaskForceServers(
          portalBaseUrl,
          { refresh: options.forceRefresh },
          userSession?.accessToken
        );
        const loadedServers = Array.isArray(res.servers) ? res.servers : [];
        setServers(loadedServers);
        syncPortalServers(loadedServers);
        setSummary(res.summary || null);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to fetch Task Force servers.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [portalBaseUrl, userSession?.accessToken, syncPortalServers]
  );

  const checkLocalDcsExecutable = useCallback(async () => {
    setIsCheckingExe(true);
    try {
      const info = await resolveDcsExecutableCommand(activeWorldRootPath);
      setDcsExeInfo(info);
    } catch {
      setDcsExeInfo({
        found: false,
        executablePath: null,
        resolvedRoot: activeWorldRootPath,
      });
    } finally {
      setIsCheckingExe(false);
    }
  }, [activeWorldRootPath]);

  useEffect(() => {
    void loadServers({ forceRefresh: false, silent: false });
  }, [loadServers]);

  useEffect(() => {
    if (!isDesktop) return;
    void checkLocalDcsExecutable();
  }, [isDesktop, checkLocalDcsExecutable]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void loadServers({ forceRefresh: true, silent: true });
    }, 30000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadServers]);

  useEffect(() => {
    if (!isDesktop) return;
    let isMounted = true;
    let unlisten: (() => void) | undefined;

    void onDcsLaunchStatus((event: DcsLaunchStatusEvent) => {
      if (!isMounted) return;
      if (event.stage === 'connected') {
        setLaunchFeedback({ type: 'success', message: event.message });
        addLog('info', 'SYSTEM', event.message);
      } else if (event.stage === 'error') {
        setLaunchFeedback({ type: 'error', message: event.message });
        addLog('error', 'SYSTEM', event.message);
      } else {
        setLaunchFeedback({ type: 'info', message: event.message });
      }
    }).then((fn) => {
      if (isMounted) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
    };
  }, [addLog]);

  const hasActiveRestartTimer = useMemo(
    () =>
      servers.some(
        (srv) =>
          Boolean(srv.restart_at) ||
          (srv.restart_in !== null && srv.restart_in !== undefined)
      ) ||
      Boolean(detailServer?.restart_at) ||
      (detailServer?.restart_in !== null && detailServer?.restart_in !== undefined),
    [servers, detailServer]
  );

  useEffect(() => {
    if (!hasActiveRestartTimer) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveRestartTimer]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard write may fail if unfocused
    }
  };

  const handleQuickSyncCallsign = async () => {
    const target = expectedDcsNickname.trim();
    if (!target) return;
    setIsSyncingCallsign(true);
    try {
      await updateDcsNickname(target);
      await refreshDcsNickname();
      setLaunchFeedback({
        type: 'success',
        message: `DCS callsign synced to "${target}".`,
      });
    } catch (err) {
      setLaunchFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to update DCS nicknames.lua.',
      });
    } finally {
      setIsSyncingCallsign(false);
    }
  };

  const executeLaunch = async (server: DcsServerEntry) => {
    if (isServerCoreLocked(server)) {
      setLaunchFeedback({
        type: 'error',
        message: `${server.display_name} requires GTFO CORE membership clearance.`,
      });
      return;
    }

    if (!server.connect_address) {
      setLaunchFeedback({
        type: 'error',
        message: `Server "${server.display_name}" does not have a host/port configured yet.`,
      });
      return;
    }

    const result = await launchDcsAndConnectCommand({
      dcsWorldRootPath: activeWorldRootPath,
      dcsSavedGamesPath: activeSavedGamesPath,
      serverAddress: server.connect_address,
      password: server.password,
      serverName: server.display_name,
    });

    if (result.mode === 'connected_running') {
      addLog(
        'info',
        'SYSTEM',
        `Sent connect command to running DCS World for ${server.display_name} (${result.serverAddress})`
      );
      setLaunchFeedback({
        type: 'success',
        message: `Sent connect command to running DCS World for ${server.display_name} (${result.serverAddress}).`,
      });
    } else {
      addLog(
        'info',
        'SYSTEM',
        `Launched DCS World (${result.executablePath}) [PID ${result.pid ?? 'unknown'}] — waiting for main menu to connect to ${server.display_name} (${result.serverAddress})`
      );
      setLaunchFeedback({
        type: 'info',
        message: `DCS World launched${result.pid ? ` [PID ${result.pid}]` : ''} — waiting for main menu to connect to ${server.display_name} (${result.serverAddress})...`,
      });
    }
  };

  const handleLaunchClick = async (server: DcsServerEntry) => {
    if (isServerCoreLocked(server)) {
      setLaunchFeedback({
        type: 'error',
        message: `${server.display_name} requires GTFO CORE membership clearance.`,
      });
      return;
    }

    if (!server.connect_address) {
      setLaunchFeedback({
        type: 'error',
        message: `Connection host/port is not configured for "${server.display_name}".`,
      });
      return;
    }

    setLaunchingServerName(server.server_name);
    setLaunchFeedback(null);

    try {
      const exeInfo = await resolveDcsExecutableCommand(activeWorldRootPath);
      setDcsExeInfo(exeInfo);
      if (!exeInfo.found) {
        setLaunchFeedback({
          type: 'error',
          message: `DCS.exe was not found under "${exeInfo.resolvedRoot || 'your DCS World folder'}". Configure your DCS World Core Installation Directory in Settings -> DCS Paths.`,
          showDcsPathButton: true,
        });
        return;
      }

      let freshCurrentNick: string | null = dcsNicknameInfo?.currentNickname ?? null;
      if (activeSavedGamesPath) {
        try {
          const nickInfo = await getDcsNicknameCommand(activeSavedGamesPath);
          freshCurrentNick = nickInfo.currentNickname ?? null;
        } catch {
          // Fall back to cached context nickname if disk read fails
        }
      }

      const expected = expectedDcsNickname.trim();
      const matches =
        Boolean(freshCurrentNick) &&
        freshCurrentNick!.trim() === expected &&
        expected.length > 0;

      if (!matches && expected.length > 0) {
        setCallsignPromptState({
          server,
          currentNickname: freshCurrentNick,
          expectedNickname: expected,
        });
        return;
      }

      await executeLaunch(server);
    } catch (err) {
      setLaunchFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to launch DCS World.',
      });
    } finally {
      setLaunchingServerName(null);
    }
  };

  const handleSyncAndLaunchFromPrompt = async () => {
    if (!callsignPromptState) return;
    setIsPromptLaunching(true);
    try {
      await updateDcsNickname(callsignPromptState.expectedNickname);
      await refreshDcsNickname();
      const targetServer = callsignPromptState.server;
      setCallsignPromptState(null);
      await executeLaunch(targetServer);
    } catch (err) {
      setLaunchFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to sync DCS callsign and launch DCS.',
      });
    } finally {
      setIsPromptLaunching(false);
    }
  };

  const handleLaunchAnywayFromPrompt = async () => {
    if (!callsignPromptState) return;
    setIsPromptLaunching(true);
    try {
      const targetServer = callsignPromptState.server;
      setCallsignPromptState(null);
      await executeLaunch(targetServer);
    } catch (err) {
      setLaunchFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to launch DCS.',
      });
    } finally {
      setIsPromptLaunching(false);
    }
  };

  const openServerDetails = async (server: DcsServerEntry, forceRefresh = false) => {
    setDetailServer(server);
    setIsLoadingDetail(true);
    setDetailError(null);
    if (!forceRefresh) {
      setDetailData(null);
    }

    try {
      const res = await fetchTaskForceServerDetails(
        portalBaseUrl,
        server.server_name,
        { refresh: forceRefresh },
        userSession?.accessToken
      );
      setDetailData(res);
      if (res.server) {
        setDetailServer(res.server);
      }
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Unable to load server telemetry.'
      );
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const filteredServers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return servers.filter((srv) => {
      const statusInfo = getStatusPresentation(srv.status);
      if (statusFilter === 'active' && statusInfo.bucket === 'offline') return false;
      if (
        (statusFilter === 'running' ||
          statusFilter === 'paused' ||
          statusFilter === 'offline') &&
        statusInfo.bucket !== statusFilter
      ) {
        return false;
      }

      if (!q) return true;

      const haystack = [
        srv.display_name,
        srv.server_name,
        srv.mission,
        srv.map,
        formatTheatreName(srv.map),
        srv.category,
        srv.description,
        ...srv.linked_campaigns.filter((c) => c.is_active).map((c) => c.name),
        ...srv.linked_training_maps.filter((m) => m.is_active).map((m) => m.name),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [servers, searchQuery, statusFilter]);

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Task Force Servers breadcrumb"
        breadcrumbs={[
          {
            label: 'GTFO',
            icon: <House className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('home'),
          },
          {
            label: 'Task Force Servers',
            icon: <HardDrives className="w-3.5 h-3.5" />,
            badge: summary ? `${summary.online_servers}/${summary.total_servers}` : undefined,
          },
        ]}
        title="Task Force Servers"
        subtitle={
          isDesktop
            ? 'Live DCS Server Bot cluster telemetry, active missions, player counts, and one-click DCS launch & connect.'
            : 'Live DCS Server Bot cluster telemetry, active missions, player counts, and server connection details.'
        }
        badges={
          <>
            {summary && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wider ${
                  summary.bot_online
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-red-500/15 border-red-500/35 text-red-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    summary.bot_online ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'
                  }`}
                />
                {summary.bot_online ? 'Server Bot Online' : 'Server Bot Unreachable'}
              </span>
            )}

            {isDesktop && (
              <button
                type="button"
                onClick={() => {
                  if (!isNicknameMatching) {
                    void handleQuickSyncCallsign();
                  }
                }}
                disabled={isSyncingCallsign}
                title={
                  isNicknameMatching
                    ? `DCS nicknames.lua matches "${expectedDcsNickname}"`
                    : `Click to sync DCS nicknames.lua to "${expectedDcsNickname}"`
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold transition-colors ${
                  isNicknameMatching
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 cursor-default'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25 cursor-pointer'
                }`}
              >
                <Tag className="w-3 h-3" />
                <span>
                  {isSyncingCallsign
                    ? 'Syncing Callsign...'
                    : isNicknameMatching
                      ? `Callsign Ready: ${dcsNicknameInfo?.currentNickname}`
                      : `Callsign Mismatch (${dcsNicknameInfo?.currentNickname || 'Unset'} → ${expectedDcsNickname})`}
                </span>
              </button>
            )}
          </>
        }
        actions={
          <>
            <ShareLinkButton target={{ type: 'servers' }} />

            {permissions.is_super_admin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin_dcs_servers')}
                className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>Manage Servers</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              className={`h-10 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                autoRefresh
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
              title="Automatically poll live server telemetry every 30 seconds"
            >
              <Broadcast className="w-4 h-4" />
              <span>Auto 30s: {autoRefresh ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadServers({ forceRefresh: true, silent: true })}
              disabled={isRefreshing}
              className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <ArrowsClockwise
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                weight="bold"
              />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </>
        }
      />

      {/* Launch / Action Feedback Banner */}
      {launchFeedback && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            launchFeedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : launchFeedback.type === 'info'
                ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                : 'bg-red-500/10 border-red-500/35 text-red-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {launchFeedback.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" weight="fill" />
            ) : launchFeedback.type === 'info' ? (
              <CircleNotch className="w-5 h-5 text-amber-400 shrink-0 animate-spin" />
            ) : (
              <Warning className="w-5 h-5 text-red-400 shrink-0" weight="fill" />
            )}
            <span>{launchFeedback.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {launchFeedback.showDcsPathButton && (
              <button
                type="button"
                onClick={() => openSettingsSubTab('dcs')}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Gear className="w-3.5 h-3.5" />
                <span>Open DCS Paths</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setLaunchFeedback(null)}
              className="p-1 rounded-lg hover:bg-stone-800/70 text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-stone-800 bg-stone-900/85 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Cluster Servers
            </p>
            <p className="text-2xl font-display font-bold text-stone-100 tabular-nums mt-0.5">
              {summary?.total_servers ?? servers.length}
            </p>
            <p className="text-[11px] text-stone-400 mt-0.5">
              {summary?.bot_online === false ? 'Cached / DB fallback' : 'Live cluster roster'}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <HardDrives className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl border border-stone-800 bg-stone-900/85 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Online / Active
            </p>
            <p className="text-2xl font-display font-bold text-emerald-300 tabular-nums mt-0.5">
              {summary?.online_servers ?? 0}
            </p>
            <p className="text-[11px] text-stone-400 mt-0.5 tabular-nums">
              {summary?.running_servers ?? 0} running &bull; {summary?.paused_servers ?? 0} paused
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <Play className="w-5 h-5" weight="fill" />
          </div>
        </div>

        <div className="rounded-2xl border border-stone-800 bg-stone-900/85 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Pilots Online
            </p>
            <p className="text-2xl font-display font-bold text-sky-300 tabular-nums mt-0.5">
              {summary?.total_players_online ?? 0}
            </p>
            <p className="text-[11px] text-stone-400 mt-0.5">
              Across all GTFO servers
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/80 p-3.5">
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search servers, missions, theatres, or linked operations..."
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Online' },
              { id: 'running', label: 'Running' },
              { id: 'paused', label: 'Paused' },
              { id: 'offline', label: 'Offline' },
            ] as const
          ).map((f) => {
            const active = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                    : 'bg-stone-950 border border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/35 text-xs text-red-200 flex items-center gap-2.5">
          <Warning className="w-5 h-5 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {summary && !summary.bot_online && summary.bot_error && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2.5">
          <Warning className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {summary.bot_error || 'Live server telemetry is temporarily unavailable.'}{' '}
            Displaying configured server registry; connection addresses remain available.
          </span>
        </div>
      )}

      {/* Server Cards Grid */}
      {isLoading ? (
        <div className="p-16 rounded-2xl border border-stone-800 bg-stone-900/70 text-center space-y-3">
          <CircleNotch className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
          <p className="text-xs text-stone-400">Querying Task Force server cluster...</p>
        </div>
      ) : filteredServers.length === 0 ? (
        <div className="p-14 rounded-2xl border border-stone-800 bg-stone-900/70 text-center space-y-3">
          <HardDrives className="w-10 h-10 text-stone-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="font-display font-bold text-base text-stone-200">
              No Servers Match Your Filter
            </h3>
            <p className="text-xs text-stone-400">
              {servers.length === 0
                ? 'No DCS servers are currently reported by DCSServerBot or configured in S5 Administration.'
                : 'Try adjusting your search query or status filter.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredServers.map((srv) => {
            const statusInfo = getStatusPresentation(srv.status);
            const isLocked = isServerCoreLocked(srv);
            const isPwRevealed = Boolean(revealedPasswords[srv.server_name]);
            const isLaunching = launchingServerName === srv.server_name;
            const capacityPct =
              srv.max_players && srv.max_players > 0
                ? Math.min(100, Math.round((srv.players_online / srv.max_players) * 100))
                : null;
            const remainingRestartSec = getRemainingRestartSeconds(srv, nowMs);
            const activeLinkedCampaigns = srv.linked_campaigns.filter((c) => c.is_active);
            const activeLinkedTrainingMaps = srv.linked_training_maps.filter((m) => m.is_active);

            return (
              <div
                key={srv.server_name}
                className="rounded-2xl border border-stone-800 bg-stone-900/90 shadow-xl overflow-hidden flex flex-col justify-between hover:border-stone-700 transition-colors"
              >
                <div className="p-5 space-y-4">
                  {/* Top Header Row */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wide ${statusInfo.pillClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                          {statusInfo.label}
                        </span>

                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase ${
                            srv.access_tier === 'core'
                              ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                              : 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                          }`}
                        >
                          {srv.access_tier === 'core' ? 'CORE' : 'Community'}
                        </span>

                        {srv.category && (
                          <span className="px-2 py-0.5 rounded-md bg-stone-800 border border-stone-700 text-stone-300 text-[11px] capitalize">
                            {srv.category}
                          </span>
                        )}

                        {remainingRestartSec !== null && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${
                              remainingRestartSec <= 600
                                ? 'bg-red-500/15 border-red-500/35 text-red-300 animate-pulse'
                                : remainingRestartSec <= 1800
                                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                                  : 'bg-stone-950 border-stone-800 text-stone-300'
                            }`}
                            title={`Scheduled server restart in ${formatRestartCountdown(remainingRestartSec, true)}`}
                          >
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {remainingRestartSec <= 0
                                ? 'Restarting soon'
                                : `Restart in ${formatRestartCountdown(remainingRestartSec)}`}
                            </span>
                          </span>
                        )}
                      </div>

                      <h2 className="font-display font-bold text-lg text-stone-100 truncate">
                        {srv.display_name}
                      </h2>
                      {srv.display_name !== srv.server_name && (
                        <p className="text-[11px] font-mono text-stone-400 truncate">
                          {srv.server_name}
                        </p>
                      )}
                    </div>

                    {/* Player Count Pill */}
                    <div className="px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-right shrink-0 min-w-[96px]">
                      <div className="flex items-center justify-end gap-1.5 text-sm font-display font-bold tabular-nums text-stone-100">
                        <Users className="w-4 h-4 text-sky-400" />
                        <span>
                          {srv.players_online}
                          {srv.max_players ? ` / ${srv.max_players}` : ''}
                        </span>
                      </div>
                      <div className="text-[10px] uppercase tracking-wider text-stone-400">
                        Pilots Online
                      </div>
                      {capacityPct !== null && (
                        <div className="w-full h-1 rounded-full bg-stone-800 overflow-hidden mt-1.5">
                          <div
                            className="h-full bg-sky-400 rounded-full transition-all"
                            style={{ width: `${capacityPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Theatre & Active Mission */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-stone-950/75 border border-stone-800/80 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        <GlobeHemisphereWest className="w-3.5 h-3.5 text-amber-400" />
                        <span>Theatre / Map</span>
                      </div>
                      <p className="text-xs font-semibold text-stone-100 truncate">
                        {formatTheatreName(srv.map)}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-stone-950/75 border border-stone-800/80 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        <AirplaneTilt className="w-3.5 h-3.5 text-amber-400" />
                        <span>Active Mission</span>
                      </div>
                      <p
                        className="text-xs font-mono text-stone-200 truncate"
                        title={srv.mission || 'None'}
                      >
                        {srv.mission || 'No active mission'}
                      </p>
                    </div>
                  </div>

                  {srv.description && (
                    <p className="text-xs text-stone-400 leading-relaxed line-clamp-2">
                      {srv.description}
                    </p>
                  )}

                  {/* Linked Campaigns & Training Maps */}
                  {(activeLinkedCampaigns.length > 0 || activeLinkedTrainingMaps.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {activeLinkedCampaigns.map((camp) => (
                        <button
                          key={`camp-${camp.id}`}
                          type="button"
                          onClick={() => {
                            setSelectedCampaignId(camp.id);
                            setActiveTab('campaigns');
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-medium transition-colors cursor-pointer"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>Campaign: {camp.name}</span>
                        </button>
                      ))}
                      {activeLinkedTrainingMaps.map((tm) => (
                        <button
                          key={`tm-${tm.id}`}
                          type="button"
                          onClick={() => openTrainingMap(tm.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-300 text-xs font-medium transition-colors cursor-pointer"
                        >
                          <MapTrifold className="w-3.5 h-3.5" />
                          <span>Training: {tm.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Connection Details Strip */}
                  <div className="p-3 rounded-xl bg-stone-950 border border-stone-800/90 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-stone-500 uppercase text-[10px] font-bold tracking-wider">
                        Address
                      </span>
                      {srv.connect_address ? (
                        <button
                          type="button"
                          onClick={() => void handleCopy(`addr-${srv.server_name}`, srv.connect_address!)}
                          className="inline-flex items-center gap-1.5 font-mono text-stone-200 hover:text-amber-300 transition-colors cursor-pointer"
                          title="Copy server IP:Port"
                        >
                          <span>{srv.connect_address}</span>
                          {copiedKey === `addr-${srv.server_name}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-stone-500" />
                          )}
                        </button>
                      ) : (
                        <span className="text-stone-500 italic">Not configured</span>
                      )}
                    </div>

                    {srv.has_password && !isLocked && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-stone-500 uppercase text-[10px] font-bold tracking-wider">
                          Pass
                        </span>
                        <div className="inline-flex items-center gap-1">
                          <span className="font-mono text-stone-200">
                            {isPwRevealed ? srv.password : '••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedPasswords((prev) => ({
                                ...prev,
                                [srv.server_name]: !prev[srv.server_name],
                              }))
                            }
                            className="p-1 rounded hover:bg-stone-800 text-stone-400 hover:text-amber-300 cursor-pointer"
                            title={isPwRevealed ? 'Hide password' : 'Reveal password'}
                          >
                            {isPwRevealed ? (
                              <EyeSlash className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {srv.password && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(`pw-${srv.server_name}`, srv.password!)
                              }
                              className="p-1 rounded hover:bg-stone-800 text-stone-400 hover:text-amber-300 cursor-pointer"
                              title="Copy password"
                            >
                              {copiedKey === `pw-${srv.server_name}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {srv.srs_address && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-stone-500 uppercase text-[10px] font-bold tracking-wider">
                          SRS
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`srs-${srv.server_name}`, srv.srs_address!)}
                          className="inline-flex items-center gap-1 font-mono text-stone-300 hover:text-amber-300 cursor-pointer"
                          title="Copy SRS address"
                        >
                          <span>{srv.srs_address}</span>
                          {copiedKey === `srs-${srv.server_name}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-stone-500" />
                          )}
                        </button>
                        {isDesktop && (() => {
                          const srsKey = srv.server_name.trim().toLowerCase();
                          const srsTarget = srsServers.find((s) => s.serverKey === srsKey);
                          const isChecked = Boolean(srsTarget?.enabled);
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                toggleSrsServer(srv.server_name, {
                                  label: srv.display_name || srv.server_name,
                                  address: srv.srs_address!,
                                });
                                setSrsDrawerOpen(true);
                              }}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                                isChecked && isSrsMonitoring
                                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                  : isChecked
                                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                  : 'bg-stone-900 border-stone-700 text-stone-400 hover:text-amber-300 hover:border-amber-500/40'
                              }`}
                              title={isChecked ? 'Included in SRS Radio Scanner' : 'Listen to this server in SRS Radio Scanner'}
                            >
                              <Radio className="w-3 h-3" weight={isChecked ? 'fill' : 'regular'} />
                              <span>{isChecked ? 'Queued' : 'Listen'}</span>
                            </button>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="px-5 py-3.5 bg-stone-950/75 border-t border-stone-800 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void openServerDetails(srv, false)}
                    className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 hover:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Info className="w-4 h-4 text-amber-400" />
                    <span>Details</span>
                  </button>

                  {isLocked ? (
                    <div className="h-9 px-4 rounded-xl bg-stone-900 border border-amber-500/30 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5">
                      <Lock className="w-4 h-4" />
                      <span>CORE Members Only</span>
                    </div>
                  ) : !srv.connect_address ? (
                    <div className="h-9 px-4 rounded-xl bg-stone-900 border border-stone-800 text-stone-500 text-xs font-medium inline-flex items-center gap-1.5">
                      <PauseCircle className="w-4 h-4" />
                      <span>Address Not Configured</span>
                    </div>
                  ) : isDesktop ? (
                    <button
                      type="button"
                      onClick={() => void handleLaunchClick(srv)}
                      disabled={isLaunching}
                      className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-400 text-stone-950 text-xs font-bold inline-flex items-center gap-2 shadow-md shadow-amber-500/15 transition-all cursor-pointer"
                    >
                      {isLaunching ? (
                        <>
                          <CircleNotch className="w-4 h-4 animate-spin" />
                          <span>Preparing DCS...</span>
                        </>
                      ) : (
                        <>
                          <RocketLaunch className="w-4 h-4" weight="bold" />
                          <span>Launch DCS &amp; Connect</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCopy(`addr-${srv.server_name}`, srv.connect_address!)}
                      className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-2 shadow-md shadow-amber-500/15 transition-all cursor-pointer"
                    >
                      {copiedKey === `addr-${srv.server_name}` ? (
                        <>
                          <Check className="w-4 h-4" weight="bold" />
                          <span>Connect IP Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" weight="bold" />
                          <span>Copy Connect IP</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CALLSIGN MISMATCH CONFIRMATION MODAL */}
      {callsignPromptState &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="w-full max-w-lg rounded-2xl bg-stone-900 border border-amber-500/40 shadow-2xl p-6 space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-stone-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
                    <Tag className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-base text-stone-100">
                      DCS Callsign Verification
                    </h3>
                    <p className="text-xs text-stone-400 mt-0.5">
                      Your DCS World nickname does not currently match your GTFO Charter callsign.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isPromptLaunching}
                  onClick={() => setCallsignPromptState(null)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-between gap-3">
                  <span className="text-stone-400">Active in DCS (nicknames.lua):</span>
                  <span className="font-mono font-bold text-amber-400">
                    {callsignPromptState.currentNickname || '(Not configured)'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-stone-950 border border-emerald-500/30 flex items-center justify-between gap-3">
                  <span className="text-stone-400">Required GTFO Callsign:</span>
                  <span className="font-mono font-bold text-emerald-300">
                    {callsignPromptState.expectedNickname}
                  </span>
                </div>
                <p className="text-stone-400 leading-relaxed pt-1">
                  Syncing updates your primary slot in <span className="font-mono text-stone-300">nicknames.lua</span> before launching DCS and connecting to{' '}
                  <strong className="text-stone-200">
                    {callsignPromptState.server.display_name}
                  </strong>
                  .
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-stone-800">
                <button
                  type="button"
                  disabled={isPromptLaunching}
                  onClick={() => setCallsignPromptState(null)}
                  className="h-9 px-3.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isPromptLaunching}
                  onClick={() => void handleLaunchAnywayFromPrompt()}
                  className="h-9 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold cursor-pointer"
                >
                  Launch Anyway
                </button>
                <button
                  type="button"
                  disabled={isPromptLaunching}
                  onClick={() => void handleSyncAndLaunchFromPrompt()}
                  className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isPromptLaunching ? (
                    <CircleNotch className="w-4 h-4 animate-spin" />
                  ) : (
                    <RocketLaunch className="w-4 h-4" weight="bold" />
                  )}
                  <span>Sync Callsign &amp; Launch DCS</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* SERVER DETAILS MODAL */}
      {detailServer &&
        createPortal(
          <div
            className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-stone-900 border border-stone-700 shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-6 py-4 bg-stone-950/90 border-b border-stone-800 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase ${
                        getStatusPresentation(detailServer.status).pillClass
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          getStatusPresentation(detailServer.status).dotClass
                        }`}
                      />
                      {getStatusPresentation(detailServer.status).label}
                    </span>
                    <span className="font-mono text-xs text-stone-400">
                      {detailServer.server_name}
                    </span>
                  </div>
                  <h2 className="font-display font-bold text-xl text-stone-100 truncate mt-1">
                    {detailServer.display_name}
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openServerDetails(detailServer, true)}
                    disabled={isLoadingDetail}
                    className="h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowsClockwise
                      className={`w-3.5 h-3.5 text-amber-400 ${
                        isLoadingDetail ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailServer(null)}
                    className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {detailError && (
                  <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                    {detailError}
                  </div>
                )}

                {isLoadingDetail && !detailData ? (
                  <div className="py-16 text-center space-y-2">
                    <CircleNotch className="w-7 h-7 text-amber-400 animate-spin mx-auto" />
                    <p className="text-xs text-stone-400">
                      Fetching mission, weather, and fleet stats from DCSServerBot...
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Mission & Connection Overview */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-stone-950/75 border border-stone-800 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-display font-bold text-amber-300 uppercase tracking-wider">
                          <Compass className="w-4 h-4" />
                          <span>Active Mission</span>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="text-stone-400">Mission:</span>
                            <span className="font-mono text-stone-100 text-right break-all">
                              {detailData?.mission_detail?.name || detailServer.mission || '—'}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-stone-400">Theatre:</span>
                            <span className="text-stone-200 font-semibold">
                              {formatTheatreName(
                                detailData?.mission_detail?.map || detailServer.map
                              )}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-stone-400">Pilots Online:</span>
                            <span className="text-sky-300 font-bold tabular-nums">
                              {detailServer.players_online}
                              {detailServer.max_players ? ` / ${detailServer.max_players}` : ''}
                            </span>
                          </div>
                          {detailData?.mission_detail?.uptime_seconds !== null &&
                            detailData?.mission_detail?.uptime_seconds !== undefined && (
                              <div className="flex justify-between gap-2">
                                <span className="text-stone-400">Uptime:</span>
                                <span className="text-stone-200 tabular-nums inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                                  {formatDurationSeconds(detailData.mission_detail.uptime_seconds)}
                                </span>
                              </div>
                            )}
                          {(() => {
                            const detailRestartSec = getRemainingRestartSeconds(detailServer, nowMs);
                            if (detailRestartSec === null) return null;
                            return (
                              <div className="flex justify-between gap-2">
                                <span className="text-stone-400">Scheduled Restart:</span>
                                <span
                                  className={`tabular-nums inline-flex items-center gap-1 font-mono font-semibold ${
                                    detailRestartSec <= 600
                                      ? 'text-red-300'
                                      : detailRestartSec <= 1800
                                        ? 'text-amber-300'
                                        : 'text-stone-200'
                                  }`}
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  {formatRestartCountdown(detailRestartSec, true)}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      {/* Live Weather Panel */}
                      <div className="p-4 rounded-xl bg-stone-950/75 border border-stone-800 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-display font-bold text-sky-300 uppercase tracking-wider">
                          <Cloud className="w-4 h-4" />
                          <span>Live Weather</span>
                        </div>
                        {detailData?.weather ? (
                          <div className="space-y-1.5 text-xs">
                            <div className="flex justify-between gap-2">
                              <span className="text-stone-400">Temperature:</span>
                              <span className="text-stone-100 font-mono">
                                {detailData.weather.temperature_c !== null &&
                                detailData.weather.temperature_c !== undefined
                                  ? `${detailData.weather.temperature_c} °C`
                                  : '—'}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-stone-400">Altimeter (QNH):</span>
                              <span className="text-stone-100 font-mono">
                                {detailData.weather.qnh_inhg
                                  ? `${detailData.weather.qnh_inhg.toFixed(2)} inHg (${detailData.weather.qnh_hpa} hPa)`
                                  : detailData.weather.qnh_mmhg
                                    ? `${detailData.weather.qnh_mmhg} mmHg`
                                    : '—'}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-stone-400 inline-flex items-center gap-1">
                                <Wind className="w-3.5 h-3.5" />
                                Surface Wind:
                              </span>
                              <span className="text-stone-200 font-mono">
                                {formatWind(detailData.weather.wind_ground)}
                              </span>
                            </div>
                            {detailData.weather.wind_2000 && (
                              <div className="flex justify-between gap-2">
                                <span className="text-stone-400">Wind (2000m):</span>
                                <span className="text-stone-200 font-mono">
                                  {formatWind(detailData.weather.wind_2000)}
                                </span>
                              </div>
                            )}
                            {detailData.weather.wind_8000 && (
                              <div className="flex justify-between gap-2">
                                <span className="text-stone-400">Wind (8000m):</span>
                                <span className="text-stone-200 font-mono">
                                  {formatWind(detailData.weather.wind_8000)}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between gap-2">
                              <span className="text-stone-400">Clouds:</span>
                              <span className="text-stone-200 font-mono">
                                {detailData.weather.clouds_preset || 'Custom'}
                                {detailData.weather.clouds_base_m
                                  ? ` @ ${detailData.weather.clouds_base_m}m`
                                  : ''}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-stone-400">Fog / Visibility:</span>
                              <span className="text-stone-200 font-mono">
                                {detailData.weather.fog_enabled
                                  ? `Fog (${detailData.weather.fog_visibility_m ?? '?'}m)`
                                  : detailData.weather.visibility_m
                                    ? `${detailData.weather.visibility_m}m`
                                    : 'Clear'}
                              </span>
                            </div>
                            {detailData.weather.metar && (
                              <div className="pt-1.5 border-t border-stone-800/80 space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                                  METAR
                                </span>
                                <p className="font-mono text-[11px] text-sky-200 bg-stone-900/90 border border-stone-800 rounded-lg px-2.5 py-1.5 break-all">
                                  {detailData.weather.metar}
                                </p>
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-stone-500">
                            Weather telemetry unavailable while server is paused or offline.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Active Players List */}
                    {(() => {
                      const activePlayers =
                        detailData?.players ?? detailData?.mission_detail?.players ?? [];
                      return (
                        <div className="p-4 rounded-xl bg-stone-950/75 border border-stone-800 space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-xs font-display font-bold text-stone-200 uppercase tracking-wider">
                              <Users className="w-4 h-4 text-sky-400" />
                              <span>Active Pilots ({activePlayers.length})</span>
                            </div>
                          </div>
                          {activePlayers.length > 0 ? (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead>
                                  <tr className="border-b border-stone-800 text-[11px] uppercase text-stone-500">
                                    <th className="pb-2 pr-3">Pilot</th>
                                    <th className="pb-2 pr-3">Coalition</th>
                                    <th className="pb-2 pr-3">Airframe</th>
                                    <th className="pb-2 pr-3">Group / Slot</th>
                                    <th className="pb-2 text-right">Ping</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-stone-800/70">
                                  {activePlayers.map((p, idx) => (
                                    <tr key={`${p.name}-${idx}`}>
                                      <td className="py-2 pr-3 font-medium text-stone-100">
                                        {p.name}
                                      </td>
                                      <td className="py-2 pr-3">
                                        <span
                                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                            p.side === 'Blue'
                                              ? 'bg-sky-500/15 text-sky-300'
                                              : p.side === 'Red'
                                                ? 'bg-red-500/15 text-red-300'
                                                : 'bg-stone-800 text-stone-400'
                                          }`}
                                        >
                                          {p.side || 'Spectator'}
                                        </span>
                                      </td>
                                      <td className="py-2 pr-3 font-mono text-stone-300">
                                        {p.unit_type || '—'}
                                      </td>
                                      <td className="py-2 pr-3 font-mono text-stone-400">
                                        {p.group || p.slot || p.unit_name || '—'}
                                      </td>
                                      <td className="py-2 text-right font-mono text-stone-400 tabular-nums">
                                        {p.ping !== null && p.ping !== undefined
                                          ? `${p.ping} ms`
                                          : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <p className="text-xs text-stone-500">
                              No pilots currently connected.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* Server Extensions */}
                    {detailData?.extensions && detailData.extensions.length > 0 && (
                      <div className="p-4 rounded-xl bg-stone-950/75 border border-stone-800 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-display font-bold text-stone-200 uppercase tracking-wider">
                          <Broadcast className="w-4 h-4 text-emerald-400" />
                          <span>Server Extensions ({detailData.extensions.length})</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {detailData.extensions.map((ext, idx) => {
                            const isUp =
                              ext.running === true ||
                              ext.enabled === true ||
                              (ext.status || '').toLowerCase() === 'running';
                            const isDown =
                              ext.running === false ||
                              ext.enabled === false ||
                              (ext.status || '').toLowerCase() === 'stopped';
                            return (
                              <div
                                key={`${ext.name}-${idx}`}
                                className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${
                                      isUp
                                        ? 'bg-emerald-400'
                                        : isDown
                                          ? 'bg-stone-500'
                                          : 'bg-sky-400'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-stone-100 truncate">
                                      {ext.name}
                                    </div>
                                    {ext.value && (
                                      <div className="text-[11px] font-mono text-stone-400 truncate">
                                        {ext.value}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {ext.version && (
                                  <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 font-mono text-[10px] text-stone-300 shrink-0">
                                    v{ext.version.replace(/^v/i, '')}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Server Statistics & Top Airframes */}
                    <div className="p-4 rounded-xl bg-stone-950/75 border border-stone-800 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-display font-bold text-stone-200 uppercase tracking-wider">
                        <AirplaneTilt className="w-4 h-4 text-amber-400" />
                        <span>Server Statistics &amp; Top Airframes</span>
                      </div>
                      {detailData?.stats && (
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="p-2 rounded-lg bg-stone-900 border border-stone-800">
                            <div className="text-sm font-bold text-stone-100 tabular-nums">
                              {detailData.stats.total_players ?? '—'}
                            </div>
                            <div className="text-[10px] text-stone-400 uppercase">Pilots</div>
                          </div>
                          <div className="p-2 rounded-lg bg-stone-900 border border-stone-800">
                            <div className="text-sm font-bold text-stone-100 tabular-nums">
                              {detailData.stats.total_sorties ?? '—'}
                            </div>
                            <div className="text-[10px] text-stone-400 uppercase">Sorties</div>
                          </div>
                          <div className="p-2 rounded-lg bg-stone-900 border border-stone-800">
                            <div className="text-sm font-bold text-stone-100 tabular-nums">
                              {detailData.stats.total_playtime_hours !== null &&
                              detailData.stats.total_playtime_hours !== undefined
                                ? `${detailData.stats.total_playtime_hours}h`
                                : '—'}
                            </div>
                            <div className="text-[10px] text-stone-400 uppercase">Flight Hrs</div>
                          </div>
                        </div>
                      )}
                      {detailData?.top_aircraft && detailData.top_aircraft.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {detailData.top_aircraft.map((ac) => (
                            <div
                              key={ac.name}
                              className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-stone-900/70 border border-stone-800"
                            >
                              <span className="font-mono text-stone-200 truncate">
                                {ac.name}
                              </span>
                              <span className="text-stone-400 tabular-nums shrink-0">
                                {ac.playtime_hours !== null && ac.playtime_hours !== undefined
                                  ? `${ac.playtime_hours}h`
                                  : ''}
                                {ac.sorties !== null && ac.sorties !== undefined
                                  ? ` • ${ac.sorties} sorties`
                                  : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        !detailData?.stats && (
                          <p className="text-xs text-stone-500">
                            No server statistics reported yet.
                          </p>
                        )
                      )}
                    </div>

                    {detailData?.mission_detail?.description && (
                      <div className="p-4 rounded-xl bg-stone-950/75 border border-stone-800 space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                          Mission Briefing
                        </div>
                        <p className="text-xs text-stone-300 whitespace-pre-line leading-relaxed max-h-40 overflow-y-auto">
                          {detailData.mission_detail.description}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 bg-stone-950/90 border-t border-stone-800 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-stone-400 font-mono">
                  {detailServer.connect_address || 'Address not configured'}
                  {detailServer.srs_address ? ` • SRS: ${detailServer.srs_address}` : ''}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailServer(null)}
                    className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
                  >
                    Close
                  </button>
                  {isServerCoreLocked(detailServer) ? (
                    <div className="h-9 px-4 rounded-xl bg-stone-900 border border-amber-500/30 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5">
                      <Lock className="w-4 h-4" />
                      <span>CORE Members Only</span>
                    </div>
                  ) : (
                    detailServer.connect_address &&
                    (isDesktop ? (
                      <button
                        type="button"
                        onClick={() => {
                          const target = detailServer;
                          setDetailServer(null);
                          void handleLaunchClick(target);
                        }}
                        className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <RocketLaunch className="w-4 h-4" weight="bold" />
                        <span>Launch DCS &amp; Connect</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            `modal-addr-${detailServer.server_name}`,
                            detailServer.connect_address!
                          )
                        }
                        className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        {copiedKey === `modal-addr-${detailServer.server_name}` ? (
                          <>
                            <Check className="w-4 h-4" weight="bold" />
                            <span>Connect IP Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" weight="bold" />
                            <span>Copy Connect IP</span>
                          </>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
