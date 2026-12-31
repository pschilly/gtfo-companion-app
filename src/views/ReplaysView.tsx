import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneLanding,
  Anchor,
  ArrowsClockwise,
  CalendarBlank,
  ChartBar,
  CheckCircle,
  Clock,
  DownloadSimple,
  FilmStrip,
  FolderOpen,
  GraduationCap,
  HardDrive,
  ListBullets,
  MagnifyingGlass,
  Play,
  HardDrives,
  SquaresFour,
  User,
  Warning,
  X,
} from '@phosphor-icons/react';
import { DossierNav } from '../components/DossierNav';
import { PageHeader } from '../components/PageHeader';
import { PaginationBar } from '../components/PaginationBar';
import { useApp } from '../context/AppContext';
import {
  buildReplayDownloadUrl,
  downloadReplayInBrowser,
  fetchReplayDetail,
  fetchReplayPilots,
  fetchReplays,
} from '../services/replayService';
import {
  detectTacviewInstallationCommand,
  downloadReplayFileCommand,
  isTauriRuntime,
  openLocalPath,
  openReplayInTacviewCommand,
} from '../services/tauriBridge';
import {
  TacviewDetectionResult,
  TacviewReplayDetailResponse,
  TacviewReplayRecord,
} from '../types';

interface ReplaysViewProps {
  mode: 'taskforce' | 'dossier';
}

const PAGE_SIZE = 25;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return '—';
  }
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatRecordingTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Unknown date';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getParentDirectory(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'));
  return idx > 0 ? filePath.slice(0, idx) : filePath;
}

export const ReplaysView: React.FC<ReplaysViewProps> = ({ mode }) => {
  const {
    settings,
    userSession,
    memberProfile,
    setActiveTab,
    setActiveStatisticsSubTab,
    canViewSection,
    addLog,
    addNotification,
  } = useApp();

  const isDossier = mode === 'dossier';

  // Filters
  const [pilotInput, setPilotInput] = useState('');
  const [appliedPilot, setAppliedPilot] = useState('');
  const [selectedServer, setSelectedServer] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Pilot suggestions
  const [pilotSuggestions, setPilotSuggestions] = useState<string[]>([]);

  // List state
  const [replays, setReplays] = useState<TacviewReplayRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [servers, setServers] = useState<string[]>([]);
  const [resolvedPilot, setResolvedPilot] = useState<string | null>(null);
  const [pilotSource, setPilotSource] = useState<'dcs_nickname' | 'callsign' | 'custom' | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Local Tacview detection
  const [tacviewInfo, setTacviewInfo] = useState<TacviewDetectionResult | null>(null);

  // Active download / open state
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    message: string;
    savedFilePath?: string;
  } | null>(null);

  // Detail modal state
  const [detailRecording, setDetailRecording] = useState<TacviewReplayRecord | null>(null);
  const [detailData, setDetailData] = useState<TacviewReplayDetailResponse | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Detect local Tacview installation on mount
  useEffect(() => {
    if (!isTauriRuntime()) return;
    detectTacviewInstallationCommand()
      .then((info) => {
        if (info) setTacviewInfo(info);
      })
      .catch(() => {
        // Non-fatal
      });
  }, []);

  // Reset filters when switching between Taskforce and Dossier modes
  useEffect(() => {
    setPilotInput('');
    setAppliedPilot('');
    setSelectedServer('');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
    setActionBanner(null);
  }, [mode]);

  // Debounced pilot autocomplete in Taskforce mode
  useEffect(() => {
    if (isDossier) return;
    const handle = window.setTimeout(() => {
      fetchReplayPilots(settings.memberPortalApiUrl, pilotInput, 25, userSession?.accessToken)
        .then((res) => {
          if (Array.isArray(res.pilots)) {
            setPilotSuggestions(res.pilots);
          }
        })
        .catch(() => {
          // Non-fatal
        });
    }, 280);
    return () => window.clearTimeout(handle);
  }, [isDossier, pilotInput, settings.memberPortalApiUrl, userSession?.accessToken]);

  const loadReplays = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetchReplays(
          settings.memberPortalApiUrl,
          {
            scope: isDossier ? 'mine' : 'all',
            discordId: userSession?.id || memberProfile.discordId,
            pilot: appliedPilot || undefined,
            serverName: selectedServer || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            offset: (currentPage - 1) * PAGE_SIZE,
            limit: PAGE_SIZE,
          },
          userSession?.accessToken
        );

        setReplays(Array.isArray(res.replays) ? res.replays : []);
        setTotal(typeof res.total === 'number' ? res.total : 0);
        setServers(Array.isArray(res.servers) ? res.servers : []);
        setResolvedPilot(res.resolved_pilot ?? null);
        setPilotSource(res.pilot_source ?? null);
        if (!res.available && res.error) {
          setErrorMessage(res.error);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load Tacview replays from portal.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      appliedPilot,
      currentPage,
      dateFrom,
      dateTo,
      isDossier,
      memberProfile.discordId,
      selectedServer,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  useEffect(() => {
    loadReplays(false);
  }, [loadReplays]);

  const configuredTacviewPath = (settings.tacviewExecutablePath || '').trim();
  const hasTacviewInstalled = Boolean(configuredTacviewPath || tacviewInfo?.installed);
  const tacviewLabel = configuredTacviewPath
    ? configuredTacviewPath.split(/[\\/]/).pop() || 'Custom Tacview'
    : tacviewInfo?.versionLabel || 'Tacview';

  const handleApplyPilotSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    setAppliedPilot(pilotInput.trim());
  };

  const handleClearFilters = () => {
    setPilotInput('');
    setAppliedPilot('');
    setSelectedServer('');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(appliedPilot || selectedServer || dateFrom || dateTo);

  const handleInspectReplay = async (rec: TacviewReplayRecord) => {
    setDetailRecording(rec);
    setDetailData(null);
    setDetailError(null);
    setIsLoadingDetail(true);

    try {
      const data = await fetchReplayDetail(
        settings.memberPortalApiUrl,
        rec.id,
        userSession?.accessToken
      );
      setDetailData(data);
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Failed to load aircraft roster for this recording.'
      );
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleDownloadReplay = async (rec: TacviewReplayRecord, flight?: string | null) => {
    const key = `dl:${rec.id}:${flight || 'full'}`;
    setBusyActionKey(key);
    setActionBanner(null);

    try {
      const downloadUrl = buildReplayDownloadUrl(settings.memberPortalApiUrl, rec.id, {
        flight: flight || null,
        filename: rec.filename || `${rec.title}.zip.acmi`,
      });

      const suggestedName = rec.filename || `${rec.title}.zip.acmi`;

      if (isTauriRuntime()) {
        const result = await downloadReplayFileCommand({
          downloadUrl,
          fileName: flight ? undefined : suggestedName,
          destinationDir: settings.replaysDownloadPath?.trim() || null,
          accessToken: userSession?.accessToken,
        });

        addLog(
          'success',
          'PORTAL',
          `Downloaded Tacview replay ${result.fileName} (${formatBytes(result.bytesWritten)})`
        );
        addNotification({
          title: flight ? 'Trimmed Replay Downloaded' : 'Replay Downloaded',
          message: `${result.fileName} (${formatBytes(result.bytesWritten)})`,
          category: 'download',
          fingerprint: `download:replay:${Date.now()}:${result.filePath}`,
          metadata: {
            filePath: result.filePath,
            folderPath: getParentDirectory(result.filePath),
            fileName: result.fileName,
            canOpenFile: true,
          },
        });
        setActionBanner({
          type: 'success',
          message: `Saved ${result.fileName} (${formatBytes(result.bytesWritten)})`,
          savedFilePath: result.filePath,
        });
      } else {
        await downloadReplayInBrowser(downloadUrl, suggestedName, userSession?.accessToken);
        setActionBanner({
          type: 'success',
          message: `Started browser download for ${suggestedName}.`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog('error', 'PORTAL', `Replay download failed: ${msg}`);
      setActionBanner({
        type: 'error',
        message: `Download failed: ${msg}`,
      });
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleOpenInTacview = async (rec: TacviewReplayRecord, flight?: string | null) => {
    if (!isTauriRuntime()) {
      setActionBanner({
        type: 'error',
        message: 'Opening directly in Tacview requires the desktop Companion App.',
      });
      return;
    }

    const key = `open:${rec.id}:${flight || 'full'}`;
    setBusyActionKey(key);
    setActionBanner(null);

    try {
      const downloadUrl = buildReplayDownloadUrl(settings.memberPortalApiUrl, rec.id, {
        flight: flight || null,
        filename: rec.filename || `${rec.title}.zip.acmi`,
      });

      const result = await openReplayInTacviewCommand({
        downloadUrl,
        fileName: flight ? undefined : rec.filename || `${rec.title}.zip.acmi`,
        accessToken: userSession?.accessToken,
        tacviewPath: configuredTacviewPath || null,
        destinationDir: null,
      });

      addLog('success', 'PORTAL', `Opened ${result.fileName} in Tacview`);
      addNotification({
        title: flight ? 'Trimmed Replay Ready' : 'Replay Ready',
        message: `Opened ${result.fileName} in ${tacviewLabel}`,
        category: 'download',
        fingerprint: `download:tacview:${Date.now()}:${result.filePath}`,
        metadata: {
          filePath: result.filePath,
          folderPath: getParentDirectory(result.filePath),
          fileName: result.fileName,
          canOpenFile: true,
        },
      });
      setActionBanner({
        type: 'success',
        message: `Opened ${result.fileName} in ${tacviewLabel}.`,
        savedFilePath: result.filePath,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog('error', 'PORTAL', `Failed to open replay in Tacview: ${msg}`);
      setActionBanner({
        type: 'error',
        message: `Unable to open in Tacview: ${msg}`,
      });
    } finally {
      setBusyActionKey(null);
    }
  };

  const matchedPilotLower = useMemo(
    () => (resolvedPilot || '').trim().toLowerCase(),
    [resolvedPilot]
  );

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      {isDossier && <DossierNav />}

      <PageHeader
        ariaLabel={isDossier ? 'Personal Replays breadcrumb' : 'Taskforce Replays breadcrumb'}
        breadcrumbs={
          isDossier
            ? [
                {
                  label: 'Your Dossier',
                  icon: <SquaresFour className="w-3.5 h-3.5" />,
                  onClick: () => setActiveTab('dashboard'),
                },
                {
                  label: 'My Replays',
                  icon: <FilmStrip className="w-3.5 h-3.5" />,
                  badge: total > 0 ? String(total) : undefined,
                },
              ]
            : [
                {
                  label: 'S3 - Training',
                  icon: <GraduationCap className="w-3.5 h-3.5" />,
                },
                {
                  label: 'Statistical Analysis Centre',
                  icon: <ChartBar className="w-3.5 h-3.5" />,
                  onClick: () => {
                    setActiveStatisticsSubTab('overview');
                    setActiveTab('statistics');
                  },
                },
                {
                  label: 'Tacview Replays',
                  icon: <FilmStrip className="w-3.5 h-3.5" />,
                  badge: total > 0 ? String(total) : undefined,
                },
              ]
        }
        title={isDossier ? 'My Tacview Replays' : 'Tacview Replays'}
        subtitle={
          isDossier
            ? 'Server-recorded Tacview .acmi files featuring your flights. Download recordings or launch them directly in Tacview.'
            : 'Browse, filter, download, and launch server-recorded Tacview .acmi replays across GTFO DCS servers.'
        }
        actions={
          <>
            {!isDossier && (
              <div className="flex items-center gap-1 bg-stone-950/90 border border-stone-800 p-1 rounded-2xl shadow-lg">
                {canViewSection('statistics') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStatisticsSubTab('overview');
                      setActiveTab('statistics');
                    }}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer text-stone-400 hover:text-stone-200 hover:bg-stone-800/80"
                  >
                    <span className="text-amber-400"><ChartBar className="w-4 h-4" /></span>
                    <span>Overview</span>
                  </button>
                )}
                {canViewSection('statistics_lso') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStatisticsSubTab('lso_board');
                      setActiveTab('statistics');
                    }}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer text-stone-400 hover:text-stone-200 hover:bg-stone-800/80"
                  >
                    <span className="text-amber-400"><Anchor className="w-4 h-4" /></span>
                    <span>LSO Board</span>
                  </button>
                )}
                {canViewSection('statistics_rso') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStatisticsSubTab('rso_board');
                      setActiveTab('statistics');
                    }}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer text-stone-400 hover:text-stone-200 hover:bg-stone-800/80"
                  >
                    <span className="text-amber-400"><AirplaneLanding className="w-4 h-4" /></span>
                    <span>RSO Board</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('replays')}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20"
                >
                  <span className="text-stone-950"><FilmStrip className="w-4 h-4" /></span>
                  <span>Tacview Replays</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveTab(isDossier ? 'replays' : 'dossier_replays')}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-500/40 text-sky-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <FilmStrip className="w-3.5 h-3.5" />
              <span>{isDossier ? 'All Taskforce Replays' : 'My Replays'}</span>
            </button>

            <button
              type="button"
              onClick={() => loadReplays(true)}
              disabled={isRefreshing}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {/* Dossier Pilot Identity Indicator */}
      {isDossier && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5 text-stone-300">
            <User className="w-4 h-4 text-amber-400 shrink-0" weight="duotone" />
            <span>
              Filtering replays for{' '}
              <strong className="text-amber-300">{resolvedPilot || memberProfile.callsign || 'your account'}</strong>
              {pilotSource === 'dcs_nickname' && (
                <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px]">
                  Linked DCS Nickname
                </span>
              )}
              {pilotSource === 'callsign' && (
                <span className="ml-2 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px]">
                  Portal Callsign
                </span>
              )}
              {pilotSource === 'custom' && (
                <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px]">
                  Custom Override
                </span>
              )}
            </span>
          </div>
          <span className="text-stone-500">
            Flew under a different DCS nickname? Enter it in the filter below.
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <form
        onSubmit={handleApplyPilotSearch}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 p-4"
      >
        <div className="md:col-span-4">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
            {isDossier ? 'Alternate DCS Pilot Name (Optional)' : 'Pilot Name'}
          </label>
          <div className="relative flex gap-2">
            <div className="relative flex-1">
              <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                list={!isDossier ? 'replay-pilot-suggestions' : undefined}
                value={pilotInput}
                onChange={(e) => setPilotInput(e.target.value)}
                placeholder={
                  isDossier
                    ? `Default: ${resolvedPilot || memberProfile.callsign || 'Your callsign'}`
                    : 'Search pilot callsign...'
                }
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/50 focus:outline-none text-xs text-stone-200 placeholder:text-stone-500"
              />
              {!isDossier && (
                <datalist id="replay-pilot-suggestions">
                  {pilotSuggestions.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              )}
            </div>
            <button
              type="submit"
              className="h-9 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              Filter
            </button>
          </div>
        </div>

        <div className="md:col-span-3">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
            Server
          </label>
          <select
            value={selectedServer}
            onChange={(e) => {
              setSelectedServer(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/50 focus:outline-none text-xs text-stone-200"
          >
            <option value="">All Servers</option>
            {servers.map((srv) => (
              <option key={srv} value={srv}>
                {srv}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
            From Date
          </label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/50 focus:outline-none text-xs text-stone-200"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
            To Date
          </label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/50 focus:outline-none text-xs text-stone-200"
          />
        </div>

        <div className="md:col-span-1 flex items-end">
          <button
            type="button"
            onClick={handleClearFilters}
            disabled={!hasActiveFilters && !pilotInput}
            className="w-full h-9 px-2.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 text-xs font-medium disabled:opacity-40 transition-colors cursor-pointer"
          >
            Reset
          </button>
        </div>
      </form>

      {/* Action Status Banner */}
      {actionBanner && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
            actionBanner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border-red-500/30 text-red-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {actionBanner.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="duotone" />
            ) : (
              <Warning className="w-4 h-4 text-red-400 shrink-0" weight="duotone" />
            )}
            <span className="truncate">{actionBanner.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {actionBanner.savedFilePath && isTauriRuntime() && (
              <button
                type="button"
                onClick={() => openLocalPath(getParentDirectory(actionBanner.savedFilePath!))}
                className="px-2.5 py-1 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                <span>Open Folder</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="p-1 rounded-lg hover:bg-stone-800/70 text-stone-400 hover:text-stone-200 cursor-pointer"
              aria-label="Dismiss message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Error State */}
      {errorMessage && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center gap-2.5">
          <Warning className="w-4 h-4 text-amber-400 shrink-0" weight="duotone" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Replays List */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/75 overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-stone-400 text-sm flex flex-col items-center gap-3">
            <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
            <span>Loading Tacview recordings...</span>
          </div>
        ) : replays.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FilmStrip className="w-10 h-10 text-stone-600 mx-auto" weight="duotone" />
            <p className="text-sm font-semibold text-stone-200">No Tacview replays found</p>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              {isDossier
                ? `No server recordings matched pilot "${resolvedPilot || memberProfile.callsign || 'unknown'}" with the current filters.`
                : 'Try adjusting your pilot, server, or date range filters.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-800/80">
            {replays.map((rec) => {
              const dlKey = `dl:${rec.id}:full`;
              const openKey = `open:${rec.id}:full`;
              const isDownloading = busyActionKey === dlKey;
              const isOpening = busyActionKey === openKey;

              return (
                <div
                  key={rec.id}
                  className="p-4 hover:bg-stone-800/35 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-stone-100 truncate">
                        {rec.title}
                      </h3>
                      {(rec.server_name || rec.node_name) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-800 border border-stone-700 text-[11px] font-medium text-sky-300">
                          <HardDrives className="w-3 h-3" />
                          {rec.server_name || rec.node_name}
                        </span>
                      )}
                      {rec.data_source && (
                        <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-[11px] text-stone-400">
                          {rec.data_source}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                      <span className="inline-flex items-center gap-1">
                        <CalendarBlank className="w-3.5 h-3.5 text-stone-500" />
                        {formatRecordingTimestamp(rec.recording_time)}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-stone-500" />
                        {formatDuration(rec.duration)}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <HardDrive className="w-3.5 h-3.5 text-stone-500" />
                        {formatBytes(rec.size)}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <AirplaneInFlight className="w-3.5 h-3.5 text-stone-500" />
                        {rec.aircraft_count} aircraft
                      </span>
                    </div>

                    {rec.filename && (
                      <p className="text-[11px] font-mono text-stone-500 truncate">
                        {rec.filename}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleInspectReplay(rec)}
                      className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-stone-700 text-stone-300 hover:text-stone-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ListBullets className="w-3.5 h-3.5 text-sky-400" />
                      <span>Flights</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadReplay(rec)}
                      disabled={busyActionKey !== null}
                      className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isDownloading ? (
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin text-amber-400" />
                      ) : (
                        <DownloadSimple className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>{isDownloading ? 'Downloading...' : 'Download .acmi'}</span>
                    </button>

                    {isTauriRuntime() && (
                      <button
                        type="button"
                        onClick={() => handleOpenInTacview(rec)}
                        disabled={busyActionKey !== null}
                        title={
                          hasTacviewInstalled
                            ? `Download and open in ${tacviewLabel}`
                            : 'Tacview not detected — will attempt system default .acmi handler or configure in Settings'
                        }
                        className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                          hasTacviewInstalled
                            ? 'bg-amber-500 hover:bg-amber-400 text-stone-950 shadow-sm shadow-amber-500/20'
                            : 'bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300'
                        }`}
                      >
                        {isOpening ? (
                          <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" weight="fill" />
                        )}
                        <span>{isOpening ? 'Opening...' : 'Open in Tacview'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {total > PAGE_SIZE && (
          <div className="px-4 pb-4">
            <PaginationBar
              currentPage={currentPage}
              totalItems={total}
              pageSize={PAGE_SIZE}
              onPageChange={(page) => setCurrentPage(page)}
              itemLabel="replays"
            />
          </div>
        )}
      </div>

      {/* Recording Flights & Aircraft Detail Modal */}
      {detailRecording && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-stone-900 border border-stone-700 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-stone-800 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FilmStrip className="w-5 h-5 text-amber-400 shrink-0" weight="duotone" />
                  <h2 className="text-base font-bold text-stone-100 truncate">
                    {detailRecording.title}
                  </h2>
                </div>
                <p className="text-xs text-stone-400 mt-0.5">
                  {formatRecordingTimestamp(detailRecording.recording_time)} &bull;{' '}
                  {formatDuration(detailRecording.duration)} &bull;{' '}
                  {formatBytes(detailRecording.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecording(null)}
                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-stone-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Modal Status Banner (in-progress, success, or error) */}
              {busyActionKey && busyActionKey.includes(`:${detailRecording.id}:`) && (
                <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  <ArrowsClockwise className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                  <span>
                    {busyActionKey.endsWith(':full')
                      ? busyActionKey.startsWith('open:')
                        ? 'Downloading full recording to open in Tacview...'
                        : 'Downloading full recording...'
                      : busyActionKey.startsWith('open:')
                        ? 'Trimming flight on server and preparing Tacview launch. This may take a moment...'
                        : 'Trimming flight on server and downloading .acmi. This may take a moment...'}
                  </span>
                </div>
              )}

              {actionBanner && !busyActionKey && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                    actionBanner.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-red-500/10 border-red-500/30 text-red-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {actionBanner.type === 'success' ? (
                      <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="duotone" />
                    ) : (
                      <Warning className="w-4 h-4 text-red-400 shrink-0" weight="duotone" />
                    )}
                    <span className="truncate">{actionBanner.message}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {actionBanner.savedFilePath && isTauriRuntime() && (
                      <button
                        type="button"
                        onClick={() => openLocalPath(getParentDirectory(actionBanner.savedFilePath!))}
                        className="px-2.5 py-1 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                        <span>Open Folder</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActionBanner(null)}
                      className="p-1 rounded-lg hover:bg-stone-800/70 text-stone-400 hover:text-stone-200 cursor-pointer"
                      aria-label="Dismiss message"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Full Recording Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-stone-950/80 border border-stone-800 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-stone-200">Full Mission Recording</div>
                  <div className="text-[11px] font-mono text-stone-500">
                    {detailRecording.filename || `Recording #${detailRecording.id}`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadReplay(detailRecording)}
                    disabled={busyActionKey !== null}
                    className="h-8 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {busyActionKey === `dl:${detailRecording.id}:full` ? (
                      <ArrowsClockwise className="w-3.5 h-3.5 animate-spin text-amber-400" />
                    ) : (
                      <DownloadSimple className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>
                      {busyActionKey === `dl:${detailRecording.id}:full` ? 'Downloading...' : 'Download Full'}
                    </span>
                  </button>
                  {isTauriRuntime() && (
                    <button
                      type="button"
                      onClick={() => handleOpenInTacview(detailRecording)}
                      disabled={busyActionKey !== null}
                      className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {busyActionKey === `open:${detailRecording.id}:full` ? (
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" weight="fill" />
                      )}
                      <span>
                        {busyActionKey === `open:${detailRecording.id}:full` ? 'Opening...' : 'Open Full in Tacview'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {isLoadingDetail ? (
                <div className="py-10 text-center text-stone-400 text-xs flex flex-col items-center gap-2">
                  <ArrowsClockwise className="w-5 h-5 text-amber-400 animate-spin" />
                  <span>Loading flights &amp; aircraft in recording...</span>
                </div>
              ) : detailError ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200">
                  {detailError}
                </div>
              ) : detailData && detailData.aircraft.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                      Aircraft &amp; Flights ({detailData.aircraft.length})
                    </h3>
                    <span className="text-[11px] text-stone-500">
                      Download or open a single trimmed flight
                    </span>
                  </div>

                  <div className="rounded-xl border border-stone-800 overflow-hidden divide-y divide-stone-800/80">
                    {detailData.aircraft.map((ac, idx) => {
                      const flightObjectId =
                        ac.object_id !== null && ac.object_id !== undefined && String(ac.object_id).trim() !== ''
                          ? String(ac.object_id)
                          : null;
                      const flightLabel = ac.pilot || ac.group_name || ac.name || 'flight';
                      const isCurrentPilot =
                        Boolean(matchedPilotLower) &&
                        Boolean(ac.pilot?.toLowerCase().includes(matchedPilotLower));

                      return (
                        <div
                          key={`${ac.object_id ?? idx}-${idx}`}
                          className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
                            isCurrentPilot ? 'bg-amber-500/10' : 'bg-stone-950/50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-stone-100">
                                {ac.pilot || 'AI / Unassigned'}
                              </span>
                              {isCurrentPilot && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                                  YOU
                                </span>
                              )}
                              {ac.name && (
                                <span className="px-2 py-0.5 rounded bg-stone-800 text-sky-300 text-[11px] font-medium">
                                  {ac.name}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-400 mt-0.5 flex flex-wrap gap-3">
                              {ac.group_name && <span>Flight: {ac.group_name}</span>}
                              {ac.duration_seconds !== null && (
                                <span>Duration: {formatDuration(ac.duration_seconds)}</span>
                              )}
                            </div>
                          </div>

                          {flightObjectId && (() => {
                            const isTrimming = busyActionKey === `dl:${detailRecording.id}:${flightObjectId}`;
                            const isOpeningTrim = busyActionKey === `open:${detailRecording.id}:${flightObjectId}`;
                            return (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleDownloadReplay(detailRecording, flightObjectId)}
                                  disabled={busyActionKey !== null}
                                  title={`Download trimmed .acmi for ${flightLabel}`}
                                  className="h-7 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  {isTrimming ? (
                                    <ArrowsClockwise className="w-3 h-3 animate-spin text-amber-400" />
                                  ) : (
                                    <DownloadSimple className="w-3 h-3" />
                                  )}
                                  <span>{isTrimming ? 'Trimming...' : 'Trim'}</span>
                                </button>
                                {isTauriRuntime() && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenInTacview(detailRecording, flightObjectId)}
                                    disabled={busyActionKey !== null}
                                    title={`Open trimmed flight ${flightLabel} in Tacview`}
                                    className="h-7 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    {isOpeningTrim ? (
                                      <ArrowsClockwise className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Play className="w-3 h-3" weight="fill" />
                                    )}
                                    <span>{isOpeningTrim ? 'Opening...' : 'Tacview'}</span>
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-stone-400 text-center py-6">
                  No individual aircraft metadata was indexed for this recording. You can still download or open the full recording above.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
