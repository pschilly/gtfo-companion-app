import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  ArrowsClockwise,
  Bell,
  Bug,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  CheckCircle,
  Clock,
  Desktop,
  FilePdf,
  FilmStrip,
  FloppyDisk,
  FolderOpen,
  FolderSimplePlus,
  Gear,
  HardDrive,
  House,
  Info,
  ListBullets,
  MapTrifold,
  PaperPlaneTilt,
  Path,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkle,
  Trash,
} from '@phosphor-icons/react';
import { DEFAULT_SETTINGS, STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { PageHeader } from '../components/PageHeader';
import {
  clearKneeboardExportsCommand,
  clearReplayCacheCommand,
  detectInstalledPdfViewersCommand,
  detectTacviewInstallationCommand,
  getAppLogsDirCommand,
  getKneeboardExportStatsCommand,
  getReplayCacheStatsCommand,
  isTauriRuntime,
  openLocalPath,
  pickExecutableFileCommand,
  pickFolderCommand,
} from '../services/tauriBridge';
import {
  DetectedPdfViewer,
  KneeboardExportStats,
  ReplayCacheStats,
  TacviewDetectionResult,
} from '../types';
import { APP_CHANGELOG_ENTRIES } from '../utils/changelog';
import { formatShortDate } from '../utils/formatters';

type SettingsSubTab = 'app' | 'map' | 'dcs' | 'window' | 'notifications' | 'updates' | 'about';

const CHANGELOG_PAGE_SIZE = 5;

export const SettingsView: React.FC = () => {
  const isDesktop = isTauriRuntime();
  const {
    settings,
    updateSettings,
    setActiveTab,
    dcsEnv,
    refreshDcsEnv,
    hasConfirmedDcsPath,
    setPathOnboardingOpen,
    currentAppVersion,
    releaseChannel,
    hasBetaAccess,
    setReleaseChannel,
    appUpdate,
    isCheckingAppUpdate,
    checkForAppUpdateAction,
    setIsUpdateModalOpen,
    setIsBugReportModalOpen,
    sendTestNotification,
    unreadNotificationsCount,
    manifest,
    isSyncingManifest,
    lastSyncedAt,
    syncManifest,
    requestedSettingsSubTab,
    clearRequestedSettingsSubTab,
    startWalkthrough,
    walkthroughState,
  } = useApp();

  const [logsDir, setLogsDir] = useState<string>('');
  const [detectedPdfViewers, setDetectedPdfViewers] = useState<DetectedPdfViewer[]>([]);
  const [isPickingPdfViewer, setIsPickingPdfViewer] = useState(false);
  const [tacviewDetection, setTacviewDetection] = useState<TacviewDetectionResult | null>(null);
  const [isPickingTacviewExe, setIsPickingTacviewExe] = useState(false);
  const [isPickingReplaysDir, setIsPickingReplaysDir] = useState(false);
  const [replayCacheStats, setReplayCacheStats] = useState<ReplayCacheStats | null>(null);
  const [isClearingReplayCache, setIsClearingReplayCache] = useState(false);
  const [replayCacheFeedback, setReplayCacheFeedback] = useState<string | null>(null);
  const [kneeboardStats, setKneeboardStats] = useState<KneeboardExportStats | null>(null);
  const [isClearingKneeboards, setIsClearingKneeboards] = useState(false);
  const [confirmClearAllKneeboards, setConfirmClearAllKneeboards] = useState(false);
  const [kneeboardCleanupFeedback, setKneeboardCleanupFeedback] = useState<string | null>(null);

  const refreshReplayCacheStats = () => {
    getReplayCacheStatsCommand()
      .then((stats) => {
        if (stats) setReplayCacheStats(stats);
      })
      .catch(() => {});
  };

  const refreshKneeboardStats = () => {
    const activeDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
    getKneeboardExportStatsCommand(activeDcsPath)
      .then((stats) => {
        if (stats) setKneeboardStats(stats);
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshKneeboardStats();
  }, [settings.dcsSavedGamesPath, dcsEnv?.activeSavedGamesPath]);

  useEffect(() => {
    getAppLogsDirCommand()
      .then((dir) => {
        if (dir) setLogsDir(dir);
      })
      .catch(() => {});

    detectInstalledPdfViewersCommand()
      .then((viewers) => {
        if (Array.isArray(viewers)) {
          setDetectedPdfViewers(viewers);
        }
      })
      .catch(() => {});

    detectTacviewInstallationCommand()
      .then((info) => {
        if (info) setTacviewDetection(info);
      })
      .catch(() => {});

    refreshReplayCacheStats();
  }, []);

  const [activeSubTab, setActiveSubTab] = useState<SettingsSubTab>('app');
  const [pathInput, setPathInput] = useState(
    settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath || ''
  );
  const [worldPathInput, setWorldPathInput] = useState(
    settings.dcsWorldRootPath || dcsEnv?.activeWorldRootPath || ''
  );
  const [savedBanner, setSavedBanner] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const [manualCheckFeedback, setManualCheckFeedback] = useState<string | null>(null);
  const [testNotificationFeedback, setTestNotificationFeedback] = useState<string | null>(null);
  const [expandedChangelogVersions, setExpandedChangelogVersions] = useState<Record<string, boolean>>(() => {
    const initialVersion =
      APP_CHANGELOG_ENTRIES.find((e) => e.version === currentAppVersion)?.version ??
      APP_CHANGELOG_ENTRIES[0]?.version;
    return initialVersion ? { [initialVersion]: true } : {};
  });
  const [changelogPage, setChangelogPage] = useState(1);

  const changelogTotalPages = Math.max(
    1,
    Math.ceil(APP_CHANGELOG_ENTRIES.length / CHANGELOG_PAGE_SIZE)
  );
  const safeChangelogPage = Math.min(changelogPage, changelogTotalPages);
  const changelogStartIdx = (safeChangelogPage - 1) * CHANGELOG_PAGE_SIZE;
  const visibleChangelogEntries = APP_CHANGELOG_ENTRIES.slice(
    changelogStartIdx,
    changelogStartIdx + CHANGELOG_PAGE_SIZE
  );

  useEffect(() => {
    const validTabs: SettingsSubTab[] = isDesktop
      ? ['app', 'map', 'dcs', 'window', 'notifications', 'updates', 'about']
      : ['app', 'map', 'notifications', 'about'];
    if (requestedSettingsSubTab && validTabs.includes(requestedSettingsSubTab as SettingsSubTab)) {
      setActiveSubTab(requestedSettingsSubTab as SettingsSubTab);
      clearRequestedSettingsSubTab();
    } else if (!validTabs.includes(activeSubTab)) {
      setActiveSubTab('app');
    }
  }, [isDesktop, requestedSettingsSubTab, clearRequestedSettingsSubTab, activeSubTab]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const flashSavedBanner = () => {
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    setSavedBanner(true);
    savedTimerRef.current = window.setTimeout(() => {
      setSavedBanner(false);
      savedTimerRef.current = null;
    }, 2000);
  };

  const handleSavePaths = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      dcsSavedGamesPath: pathInput.trim(),
      dcsWorldRootPath: worldPathInput.trim(),
      hasConfirmedDcsPath: true,
    });
    refreshDcsEnv(pathInput.trim(), worldPathInput.trim());
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  };

  const handleSelectCandidate = (candidatePath: string) => {
    setPathInput(candidatePath);
    updateSettings({ dcsSavedGamesPath: candidatePath, autoDetectDcsPath: false });
    refreshDcsEnv(candidatePath, worldPathInput.trim());
  };

  const handleSelectWorldCandidate = (candidatePath: string) => {
    setWorldPathInput(candidatePath);
    updateSettings({ dcsWorldRootPath: candidatePath, autoDetectDcsPath: false });
    refreshDcsEnv(pathInput.trim(), candidatePath);
  };

  const configuredPdfViewerPath = (settings.pdfViewerPath || '').trim();
  const matchedDetectedViewer = configuredPdfViewerPath
    ? detectedPdfViewers.find(
        (v) => v.path.toLowerCase() === configuredPdfViewerPath.toLowerCase()
      )
    : undefined;
  const pdfViewerSelectValue = matchedDetectedViewer
    ? matchedDetectedViewer.path
    : configuredPdfViewerPath
      ? '__custom__'
      : '';

  const handleBrowsePdfViewer = async () => {
    if (!isTauriRuntime()) return;
    setIsPickingPdfViewer(true);
    try {
      const picked = await pickExecutableFileCommand(
        configuredPdfViewerPath || undefined,
        'Select Default PDF Viewer Application'
      );
      if (picked && picked.trim()) {
        updateSettings({ pdfViewerPath: picked.trim() });
        flashSavedBanner();
      }
    } catch {
      // ignore picker cancellation/errors
    } finally {
      setIsPickingPdfViewer(false);
    }
  };

  const configuredTacviewPath = (settings.tacviewExecutablePath || '').trim();
  const configuredReplaysDir = (settings.replaysDownloadPath || '').trim();

  const handleBrowseTacviewExecutable = async () => {
    if (!isTauriRuntime()) return;
    setIsPickingTacviewExe(true);
    try {
      const picked = await pickExecutableFileCommand(
        configuredTacviewPath || tacviewDetection?.executablePath || undefined,
        'Select Tacview Executable (Tacview64.exe / Tacview.exe)'
      );
      if (picked && picked.trim()) {
        updateSettings({ tacviewExecutablePath: picked.trim() });
        flashSavedBanner();
      }
    } catch {
      // ignore picker cancellation/errors
    } finally {
      setIsPickingTacviewExe(false);
    }
  };

  const handleBrowseReplaysDownloadDir = async () => {
    if (!isTauriRuntime()) return;
    setIsPickingReplaysDir(true);
    try {
      const picked = await pickFolderCommand(
        configuredReplaysDir || tacviewDetection?.defaultReplayDir || undefined,
        'Select Tacview Replays Download Folder'
      );
      if (picked && picked.trim()) {
        updateSettings({ replaysDownloadPath: picked.trim() });
        flashSavedBanner();
      }
    } catch {
      // ignore picker cancellation/errors
    } finally {
      setIsPickingReplaysDir(false);
    }
  };

  const formatCacheBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let val = bytes;
    let idx = 0;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx += 1;
    }
    return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
  };

  const handleClearOldKneeboardExports = async (olderThanDays: number) => {
    if (!isTauriRuntime()) return;
    setIsClearingKneeboards(true);
    setConfirmClearAllKneeboards(false);
    setKneeboardCleanupFeedback(null);
    try {
      const activeDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
      const result = await clearKneeboardExportsCommand({
        dcsSavedGamesPath: activeDcsPath,
        olderThanDays,
        clearExports: true,
        includeTempPdfs: false,
      });
      if (result.deletedFiles === 0) {
        setKneeboardCleanupFeedback(
          `No flight plan exports older than ${olderThanDays} days were found.`
        );
      } else {
        setKneeboardCleanupFeedback(
          `Cleared ${result.deletedFiles} old FP-* export(s) (> ${olderThanDays}d), freeing ${formatCacheBytes(result.freedBytes)}.`
        );
      }
      refreshKneeboardStats();
    } catch (err) {
      setKneeboardCleanupFeedback(
        err instanceof Error ? err.message : 'Unable to clear old flight plan exports.'
      );
    } finally {
      setIsClearingKneeboards(false);
    }
  };

  const handleClearAllKneeboardExports = async () => {
    if (!isTauriRuntime()) return;
    if (!confirmClearAllKneeboards) {
      setConfirmClearAllKneeboards(true);
      return;
    }
    setIsClearingKneeboards(true);
    setConfirmClearAllKneeboards(false);
    setKneeboardCleanupFeedback(null);
    try {
      const activeDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
      const result = await clearKneeboardExportsCommand({
        dcsSavedGamesPath: activeDcsPath,
        clearExports: true,
        includeTempPdfs: false,
      });
      if (result.deletedFiles === 0 && result.remainingFiles === 0) {
        setKneeboardCleanupFeedback('No GTFO flight plan exports (FP-*) found.');
      } else if (result.remainingFiles > 0) {
        setKneeboardCleanupFeedback(
          `Cleared ${result.deletedFiles} FP-* file(s) (${formatCacheBytes(result.freedBytes)}). ${result.remainingFiles} file(s) locked and skipped.`
        );
      } else {
        setKneeboardCleanupFeedback(
          `Cleared ${result.deletedFiles} FP-* export(s), freeing ${formatCacheBytes(result.freedBytes)}. Personal kneeboards untouched.`
        );
      }
      refreshKneeboardStats();
    } catch (err) {
      setKneeboardCleanupFeedback(
        err instanceof Error ? err.message : 'Unable to clear flight plan exports.'
      );
    } finally {
      setIsClearingKneeboards(false);
    }
  };

  const handleClearTempPdfCache = async () => {
    if (!isTauriRuntime()) return;
    setIsClearingKneeboards(true);
    setConfirmClearAllKneeboards(false);
    setKneeboardCleanupFeedback(null);
    try {
      const activeDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
      const result = await clearKneeboardExportsCommand({
        dcsSavedGamesPath: activeDcsPath,
        clearExports: false,
        includeTempPdfs: true,
      });
      if (result.deletedTempPdfs === 0 && result.remainingFiles === 0) {
        setKneeboardCleanupFeedback('Temporary Open-PDF cache is already empty.');
      } else if (result.remainingFiles > 0) {
        setKneeboardCleanupFeedback(
          `Cleared ${result.deletedTempPdfs} temp PDF(s) (${formatCacheBytes(result.freedTempBytes)}). ${result.remainingFiles} file(s) currently open in a viewer.`
        );
      } else {
        setKneeboardCleanupFeedback(
          `Cleared ${result.deletedTempPdfs} temp PDF(s), freeing ${formatCacheBytes(result.freedTempBytes)}.`
        );
      }
      refreshKneeboardStats();
    } catch (err) {
      setKneeboardCleanupFeedback(
        err instanceof Error ? err.message : 'Unable to clear temporary PDF cache.'
      );
    } finally {
      setIsClearingKneeboards(false);
    }
  };

  const handleClearReplayCache = async () => {
    if (!isTauriRuntime()) return;
    setIsClearingReplayCache(true);
    setReplayCacheFeedback(null);
    try {
      const result = await clearReplayCacheCommand();
      if (result.deletedFiles === 0 && result.remainingFiles === 0) {
        setReplayCacheFeedback('Replay cache is already empty.');
      } else if (result.remainingFiles > 0) {
        setReplayCacheFeedback(
          `Cleared ${result.deletedFiles} cached file(s) (${formatCacheBytes(result.freedBytes)}). ${result.remainingFiles} file(s) could not be removed (currently open in Tacview).`
        );
      } else {
        setReplayCacheFeedback(
          `Cleared ${result.deletedFiles} cached replay file(s), freeing ${formatCacheBytes(result.freedBytes)}.`
        );
      }
      refreshReplayCacheStats();
    } catch (err) {
      setReplayCacheFeedback(
        err instanceof Error ? err.message : 'Unable to clear replay cache.'
      );
    } finally {
      setIsClearingReplayCache(false);
    }
  };

  const handleManualCheck = async () => {
    setManualCheckFeedback(null);
    try {
      const info = await checkForAppUpdateAction({ force: true });
      if (info.available) {
        setManualCheckFeedback(`Update found: v${info.version}`);
      } else if (info.skippedIneligibleVersion) {
        setManualCheckFeedback(
          `Latest Beta build (v${info.skippedIneligibleVersion}) is below the minimum required version (v${info.minRequiredVersion}). Staying on v${info.currentVersion || currentAppVersion} until a newer Beta build is published.`
        );
      } else {
        setManualCheckFeedback(`You are on the latest version (v${info.currentVersion || currentAppVersion}).`);
      }
    } catch {
      setManualCheckFeedback('Unable to check for updates right now. Please verify your internet connection.');
    }
  };

  const handleTestNotification = async () => {
    setTestNotificationFeedback('Sending notification test...');
    try {
      await sendTestNotification();
      setTestNotificationFeedback('Notification dispatched successfully!');
      setTimeout(() => setTestNotificationFeedback(null), 3500);
    } catch {
      setTestNotificationFeedback('Failed to dispatch test notification.');
    }
  };

  const allTabs: { id: SettingsSubTab; label: string; icon: React.ReactNode; badge?: React.ReactNode; desktopOnly?: boolean }[] = [
    {
      id: 'app',
      label: 'App Settings',
      icon: <Sliders className="w-4 h-4" />,
    },
    {
      id: 'map',
      label: 'Map',
      icon: <MapTrifold className="w-4 h-4" />,
    },
    {
      id: 'dcs',
      label: 'DCS Paths',
      icon: <HardDrive className="w-4 h-4" />,
      desktopOnly: true,
    },
    {
      id: 'window',
      label: 'Window & Tray',
      icon: <Desktop className="w-4 h-4" />,
      desktopOnly: true,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badge: unreadNotificationsCount > 0 ? (
        <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[11px] font-bold tabular-nums">
          {unreadNotificationsCount}
        </span>
      ) : undefined,
    },
    {
      id: 'updates',
      label: 'Updates',
      icon: <ArrowsClockwise className="w-4 h-4" />,
      desktopOnly: true,
      badge: appUpdate?.available ? (
        <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
      ) : undefined,
    },
    {
      id: 'about',
      label: 'About',
      icon: <Info className="w-4 h-4" />,
    },
  ];
  const tabs = allTabs.filter((tab) => isDesktop || !tab.desktopOnly);

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      {/* Top Header */}
      <PageHeader
        ariaLabel="System Settings breadcrumb"
        breadcrumbs={[
          {
            label: 'GTFO',
            icon: <House className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('home'),
          },
          {
            label: 'System Settings',
            onClick: () => setActiveSubTab('app'),
          },
          {
            label: tabs.find((t) => t.id === activeSubTab)?.label || 'App Settings',
            icon: <Gear className="w-3.5 h-3.5" />,
          },
        ]}
        title="System Settings"
        subtitle={
          isDesktop
            ? 'Simulator directory paths, application updates, and runtime specifications.'
            : 'Application preferences, map display options, notifications, and changelog.'
        }
        actions={
          savedBanner ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-medium">
              <CheckCircle className="w-4 h-4" />
              Settings Saved
            </span>
          ) : undefined
        }
        footer={
          <div className="flex flex-wrap items-center gap-2 p-1 rounded-2xl bg-stone-950/90 border border-stone-800 shadow-sm w-fit">
            {tabs.map((tab) => {
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
                  }`}
                >
                  <span className={isActive ? 'text-stone-950' : 'text-amber-400'}>{tab.icon}</span>
                  <span>{tab.label}</span>
                  {tab.badge}
                </button>
              );
            })}
          </div>
        }
      />

      {/* ============================================================ */}
      {/* SUB-PAGE 1: APPLICATION SETTINGS                             */}
      {/* ============================================================ */}
      {activeSubTab === 'app' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-6 shadow-xl">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-100 flex items-center gap-2">
                <Sliders className="w-5 h-5 text-amber-400" />
                <span>Application &amp; Companion Preferences</span>
              </h2>
              <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                {isDesktop
                  ? 'Configure background data sync, flight plan PDFs, Tacview replays, and portal connectivity.'
                  : 'Configure background data sync, issue reporting, and portal connectivity.'}
              </p>
            </div>

            {/* Section 3: Synchronization & Integrity Preferences */}
            <div className="pt-2 space-y-4">
              <div className="flex items-center gap-2">
                <ArrowsClockwise className="w-4 h-4 text-amber-400" />
                <h3 className="font-display font-semibold text-stone-200 text-sm">
                  Background Synchronization &amp; Integrity
                </h3>
              </div>

              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoSyncOnStartup}
                    onChange={(e) => updateSettings({ autoSyncOnStartup: e.target.checked })}
                    className="rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500"
                  />
                  <span>
                    {isDesktop
                      ? 'Automatically sync Portal Dossier & Asset Manifest on application startup'
                      : 'Automatically sync Portal Dossier on startup'}
                  </span>
                </label>

                {isDesktop && (
                  <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.verifyFileHash}
                      onChange={(e) => updateSettings({ verifyFileHash: e.target.checked })}
                      className="rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500"
                    />
                    <span>Verify file integrity hashes (Git Blob SHA-1 / SHA-256) on mod/livery deployments</span>
                  </label>
                )}
              </div>

              {/* Polling Interval */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-950/80 border border-stone-800">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-stone-200">
                    Periodic Background Polling Interval
                  </span>
                  <p className="text-xs text-stone-400">
                    How frequently the app checks for new flight plans, manifest updates, and portal changes.
                  </p>
                </div>
                <select
                  value={settings.pollingIntervalMinutes}
                  onChange={(e) => updateSettings({ pollingIntervalMinutes: Number(e.target.value) })}
                  className="px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-700 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60 shrink-0"
                >
                  <option value={10}>Every 10 Minutes</option>
                  <option value={15}>Every 15 Minutes</option>
                  <option value={30}>Every 30 Minutes (Default)</option>
                  <option value={60}>Every 60 Minutes</option>
                  <option value={0}>Manual Only (Disabled)</option>
                </select>
              </div>

              {/* Application Logs / Issue Reporting */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-950/80 border border-stone-800">
                <div className="space-y-0.5 min-w-0">
                  <span className="text-xs font-semibold text-stone-200">
                    {isDesktop ? 'Application Logs' : 'Issue Reporting'}
                  </span>
                  {isDesktop ? (
                    <>
                      <p className="text-xs text-stone-400">
                        Telemetry is written to <code className="font-mono text-stone-300">gtfo-app.log</code> and rotated on startup (keeping the 10 most recent log files).
                      </p>
                      <p className="text-[11px] font-mono text-stone-500 truncate">
                        {logsDir || 'Desktop app only (install directory /logs)'}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-stone-400">
                      Found a problem in the Member Portal? Submit a bug report with screenshots directly to the dev team.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsBugReportModalOpen(true)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Bug className="w-3.5 h-3.5" />
                    <span>Report a Bug</span>
                  </button>
                  {isDesktop && (
                    <button
                      type="button"
                      disabled={!logsDir}
                      onClick={() => {
                        if (logsDir) {
                          void openLocalPath(logsDir);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-amber-300 disabled:opacity-40 disabled:cursor-default inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                    >
                      <span>Open Logs Folder</span>
                      <ArrowSquareOut className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {isDesktop && (
            <>
            {/* Section 4: Kneeboard & Flight Plan PDF Viewer */}
            <div className="pt-6 border-t border-stone-800/80 space-y-4">
              <div className="flex items-center gap-2">
                <FilePdf className="w-4 h-4 text-amber-400" />
                <h3 className="font-display font-semibold text-stone-200 text-sm">
                  Flight Plan &amp; Kneeboard PDFs
                </h3>
              </div>
              <p className="text-xs text-stone-400 leading-relaxed">
                Choose which application opens flight plan and kneeboard PDFs. Leave on{' '}
                <span className="text-stone-200 font-medium">System Default</span> to use your Windows association, or pick a specific browser/viewer (such as Edge, Chrome, Firefox, or SumatraPDF) to bypass Adobe Acrobat issues.
              </p>

              <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-xs font-semibold text-stone-200">
                      Default PDF Viewer Application
                    </span>
                    <p className="text-[11px] font-mono text-stone-500 truncate">
                      {configuredPdfViewerPath || 'System Default (uses Windows .pdf association)'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={pdfViewerSelectValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          void handleBrowsePdfViewer();
                          return;
                        }
                        updateSettings({ pdfViewerPath: val });
                        flashSavedBanner();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-700 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60 max-w-[260px]"
                    >
                      <option value="">System Default (Windows)</option>
                      {detectedPdfViewers.map((viewer) => (
                        <option key={viewer.id} value={viewer.path}>
                          {viewer.name}
                          {viewer.kind === 'browser' ? ' (Browser)' : ''}
                        </option>
                      ))}
                      {configuredPdfViewerPath && !matchedDetectedViewer && (
                        <option value="__custom__">
                          Custom: {configuredPdfViewerPath.split(/[\\/]/).pop()}
                        </option>
                      )}
                    </select>

                    {isTauriRuntime() && (
                      <button
                        type="button"
                        disabled={isPickingPdfViewer}
                        onClick={() => void handleBrowsePdfViewer()}
                        className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-200 hover:text-amber-300 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{isPickingPdfViewer ? 'Browsing...' : 'Browse .exe'}</span>
                      </button>
                    )}

                    {configuredPdfViewerPath && (
                      <button
                        type="button"
                        onClick={() => {
                          updateSettings({ pdfViewerPath: '' });
                          flashSavedBanner();
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-400 hover:text-stone-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title="Reset to System Default"
                      >
                        <ArrowCounterClockwise className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {configuredPdfViewerPath && (
                  <p className="text-[11px] text-stone-500 leading-relaxed">
                    If this executable is ever moved or uninstalled, the app will automatically fall back to your Windows System Default viewer.
                  </p>
                )}
              </div>

              {/* Kneeboard & PDF Export Cleanup */}
              <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-xs font-semibold text-stone-200">
                      Auto-Clean Old Flight Plan Exports
                    </span>
                    <p className="text-[11px] text-stone-500 leading-relaxed">
                      Automatically remove old exported <code className="text-stone-300">FP-*</code>{' '}
                      kneeboards &amp; PDFs on startup. Personal kneeboards and asset packs are
                      never touched.
                    </p>
                  </div>

                  <select
                    value={String(settings.kneeboardAutoCleanDays ?? 14)}
                    onChange={(e) => {
                      const days = Number(e.target.value);
                      updateSettings({ kneeboardAutoCleanDays: Number.isFinite(days) ? days : 14 });
                      flashSavedBanner();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-700 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60 shrink-0"
                  >
                    <option value="0">Off (Manual Only)</option>
                    <option value="7">Older than 7 days</option>
                    <option value="14">Older than 14 days (Recommended)</option>
                    <option value="30">Older than 30 days</option>
                  </select>
                </div>

                {isTauriRuntime() && (
                  <div className="pt-3 border-t border-stone-800/80 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs font-semibold text-stone-200">
                          Exported Flight Plan Kneeboards (<code>FP-*</code>)
                        </span>
                        <p className="text-[11px] font-mono text-stone-500 truncate">
                          {kneeboardStats
                            ? `${kneeboardStats.exportFileCount} file(s) across ${kneeboardStats.exportPlanCount} flight plan(s) • ${formatCacheBytes(kneeboardStats.exportTotalBytes)}`
                            : 'Scanning kneeboard export folders...'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {kneeboardStats?.kneeboardRoot && (
                          <button
                            type="button"
                            onClick={() => openLocalPath(kneeboardStats.kneeboardRoot)}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Open Folder</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={
                            isClearingKneeboards ||
                            !kneeboardStats ||
                            kneeboardStats.exportFileCount === 0
                          }
                          onClick={() => void handleClearOldKneeboardExports(7)}
                          className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-200 hover:text-amber-300 disabled:opacity-40 cursor-pointer transition-colors"
                        >
                          Clear &gt; 7d
                        </button>

                        <button
                          type="button"
                          disabled={
                            isClearingKneeboards ||
                            !kneeboardStats ||
                            kneeboardStats.exportFileCount === 0
                          }
                          onClick={() => void handleClearAllKneeboardExports()}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-medium disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            confirmClearAllKneeboards
                              ? 'bg-red-500/30 border-red-400 text-red-100 hover:bg-red-500/40'
                              : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/35 text-red-300'
                          }`}
                        >
                          <Trash className="w-3.5 h-3.5" />
                          <span>
                            {isClearingKneeboards
                              ? 'Clearing...'
                              : confirmClearAllKneeboards
                                ? 'Confirm Clear All?'
                                : 'Clear All FP Exports'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-stone-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs font-semibold text-stone-200">
                          Temp PDF Cache (&ldquo;Open PDF&rdquo;)
                        </span>
                        <p className="text-[11px] font-mono text-stone-500 truncate">
                          {kneeboardStats
                            ? `${kneeboardStats.tempPdfCount} file(s) • ${formatCacheBytes(kneeboardStats.tempPdfBytes)} (auto-pruned after 3 days)`
                            : 'Checking temp PDF cache...'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {kneeboardStats?.tempPdfDir && kneeboardStats.tempPdfCount > 0 && (
                          <button
                            type="button"
                            onClick={() => openLocalPath(kneeboardStats.tempPdfDir)}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Open Folder</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={
                            isClearingKneeboards ||
                            !kneeboardStats ||
                            kneeboardStats.tempPdfCount === 0
                          }
                          onClick={() => void handleClearTempPdfCache()}
                          className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-medium text-red-300 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Trash className="w-3.5 h-3.5" />
                          <span>Clear Temp PDFs</span>
                        </button>
                      </div>
                    </div>

                    {kneeboardCleanupFeedback && (
                      <p className="text-[11px] text-amber-300">{kneeboardCleanupFeedback}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Tacview & Replays Integration */}
            <div className="pt-5 border-t border-stone-800/80 space-y-3">
              <div className="flex items-center gap-2">
                <FilmStrip className="w-4 h-4 text-amber-400" />
                <h3 className="font-display font-semibold text-stone-200 text-sm">
                  Tacview &amp; Replays
                </h3>
              </div>
              <p className="text-xs text-stone-400 leading-relaxed">
                Configure your local Tacview executable and where downloaded <span className="font-mono text-stone-300">.acmi</span> replay files are saved. Leave blank to use auto-detected paths.
              </p>

              <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-xs font-semibold text-stone-200">
                      Tacview Executable
                    </span>
                    <p className="text-[11px] font-mono text-stone-500 truncate">
                      {configuredTacviewPath ||
                        (tacviewDetection?.executablePath
                          ? `Auto-detected: ${tacviewDetection.executablePath}`
                          : 'Not auto-detected (will fall back to Windows .acmi association)')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isTauriRuntime() && (
                      <button
                        type="button"
                        disabled={isPickingTacviewExe}
                        onClick={() => void handleBrowseTacviewExecutable()}
                        className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-200 hover:text-amber-300 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{isPickingTacviewExe ? 'Browsing...' : 'Browse .exe'}</span>
                      </button>
                    )}

                    {configuredTacviewPath && (
                      <button
                        type="button"
                        onClick={() => {
                          updateSettings({ tacviewExecutablePath: '' });
                          flashSavedBanner();
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-400 hover:text-stone-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <ArrowCounterClockwise className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-xs font-semibold text-stone-200">
                      Replay Download Folder
                    </span>
                    <p className="text-[11px] font-mono text-stone-500 truncate">
                      {configuredReplaysDir ||
                        (tacviewDetection?.defaultReplayDir
                          ? `Default: ${tacviewDetection.defaultReplayDir}`
                          : 'Default Documents\\Tacview or Downloads')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isTauriRuntime() && (
                      <button
                        type="button"
                        disabled={isPickingReplaysDir}
                        onClick={() => void handleBrowseReplaysDownloadDir()}
                        className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-200 hover:text-amber-300 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{isPickingReplaysDir ? 'Browsing...' : 'Choose Folder'}</span>
                      </button>
                    )}

                    {configuredReplaysDir && (
                      <button
                        type="button"
                        onClick={() => {
                          updateSettings({ replaysDownloadPath: '' });
                          flashSavedBanner();
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-400 hover:text-stone-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <ArrowCounterClockwise className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {isTauriRuntime() && (
                  <div className="pt-3 border-t border-stone-800/80 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-xs font-semibold text-stone-200">
                          Cached Replays (Opened in Tacview)
                        </span>
                        <p className="text-[11px] font-mono text-stone-500 truncate">
                          {replayCacheStats
                            ? `${replayCacheStats.fileCount} file(s) • ${formatCacheBytes(replayCacheStats.totalBytes)} in ${replayCacheStats.cacheDir}`
                            : 'Checking temporary replay cache...'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {replayCacheStats?.cacheDir && replayCacheStats.fileCount > 0 && (
                          <button
                            type="button"
                            onClick={() => openLocalPath(replayCacheStats.cacheDir)}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Open Folder</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={
                            isClearingReplayCache ||
                            !replayCacheStats ||
                            replayCacheStats.fileCount === 0
                          }
                          onClick={() => void handleClearReplayCache()}
                          className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-medium text-red-300 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Trash className="w-3.5 h-3.5" />
                          <span>{isClearingReplayCache ? 'Clearing...' : 'Clear Replay Cache'}</span>
                        </button>
                      </div>
                    </div>

                    {replayCacheFeedback && (
                      <p className="text-[11px] text-amber-300">{replayCacheFeedback}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
            </>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-PAGE 2: CAMPAIGN MAP & FLIGHT PATH PREFERENCES           */}
      {/* ============================================================ */}
      {activeSubTab === 'map' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-6 shadow-xl">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-100 flex items-center gap-2">
                <MapTrifold className="w-5 h-5 text-amber-400" />
                <span>Campaign Map &amp; Flight Path Preferences</span>
              </h2>
              <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                Configure your default map measurement units and persistent flight path overlays. These preferences persist across sessions.
              </p>
            </div>

            {/* Section 1: Default Unit of Measure */}
            <div className="pt-2 space-y-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                <h3 className="font-display font-semibold text-stone-200 text-sm">
                  Default Unit of Measure
                </h3>
              </div>
              <p className="text-xs text-stone-400 leading-relaxed">
                Choose the default distance and speed unit used when opening the Campaign Map. You can still toggle units temporarily from the map HUD footer.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label
                  className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                    settings.mapDistanceUnit === 'nm'
                      ? 'bg-amber-500/10 border-amber-500/40 text-stone-100 ring-1 ring-amber-500/30'
                      : 'bg-stone-950/60 border-stone-800 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="mapDistanceUnit"
                    checked={settings.mapDistanceUnit === 'nm'}
                    onChange={() => {
                      updateSettings({ mapDistanceUnit: 'nm' });
                      flashSavedBanner();
                    }}
                    className="mt-0.5 text-amber-500 focus:ring-amber-500"
                  />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-xs text-amber-300">
                        Nautical Miles (NM)
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[11px] font-semibold tracking-wider">
                        DEFAULT
                      </span>
                    </div>
                    <p className="text-xs text-stone-400 leading-normal">
                      Displays distances in NM, speeds in KT, elevations in feet, and range ticks in NM.
                    </p>
                  </div>
                </label>

                <label
                  className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                    settings.mapDistanceUnit === 'km'
                      ? 'bg-amber-500/10 border-amber-500/40 text-stone-100 ring-1 ring-amber-500/30'
                      : 'bg-stone-950/60 border-stone-800 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="mapDistanceUnit"
                    checked={settings.mapDistanceUnit === 'km'}
                    onChange={() => {
                      updateSettings({ mapDistanceUnit: 'km' });
                      flashSavedBanner();
                    }}
                    className="mt-0.5 text-amber-500 focus:ring-amber-500"
                  />
                  <div className="space-y-0.5">
                    <span className="font-display font-bold text-xs text-stone-100">
                      Kilometers (KM)
                    </span>
                    <p className="text-xs text-stone-400 leading-normal">
                      Displays distances in KM, speeds in KM/H, elevations in meters, and range ticks in KM. Units can still be toggled temporarily in the map HUD.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* Section 2: Flight Path Settings */}
            <div className="pt-6 border-t border-stone-800/80 space-y-5">
              <div className="flex items-center gap-2">
                <Path className="w-4 h-4 text-amber-400" />
                <h3 className="font-display font-semibold text-stone-200 text-sm">
                  Flight Path Settings
                </h3>
              </div>

              {/* Leg Doghouses */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">Leg Doghouses</div>
                    <p className="text-xs text-stone-400">
                      Show heading, distance, and ETE doghouse cards along active flight plan legs.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 max-w-md">
                  {(['on', 'off'] as const).map((mode) => {
                    const isActive = settings.mapDoghouses === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          updateSettings({ mapDoghouses: mode });
                          flashSavedBanner();
                        }}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          isActive
                            ? 'bg-amber-500/15 border-amber-500/50 text-amber-300 ring-1 ring-amber-500/30'
                            : 'bg-stone-950/60 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                        }`}
                      >
                        <div className="font-display font-bold text-xs">
                          {mode === 'on' ? 'On' : 'Off'}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">
                          {mode === 'on'
                            ? 'Render doghouse info boxes on legs'
                            : 'Hide leg doghouse info boxes'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Route Ticks */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">Route Ticks</div>
                    <p className="text-xs text-stone-400">
                      Place time or range tick marks along flight plan routes.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-800 text-xs font-mono text-amber-300">
                    {settings.mapRouteTicks.type === 'off'
                      ? 'Off'
                      : settings.mapRouteTicks.type === 'time'
                        ? `${settings.mapRouteTicks.interval}m`
                        : `${settings.mapRouteTicks.interval} ${settings.mapDistanceUnit.toUpperCase()}`}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-stone-950/70 border border-stone-800 space-y-4">
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        updateSettings({ mapRouteTicks: { type: 'off', interval: 0 } });
                        flashSavedBanner();
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                        settings.mapRouteTicks.type === 'off'
                          ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                      }`}
                    >
                      Off
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Time Intervals (Minutes)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[1, 5, 10, 15, 20, 30].map((m) => {
                        const isActive =
                          settings.mapRouteTicks.type === 'time' &&
                          settings.mapRouteTicks.interval === m;
                        return (
                          <button
                            key={`t_${m}`}
                            type="button"
                            onClick={() => {
                              updateSettings({ mapRouteTicks: { type: 'time', interval: m } });
                              flashSavedBanner();
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-all cursor-pointer ${
                              isActive
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                            }`}
                          >
                            {m}m
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Range Intervals ({settings.mapDistanceUnit.toUpperCase()})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[1, 5, 10, 15, 25, 50].map((r) => {
                        const isActive =
                          settings.mapRouteTicks.type === 'range' &&
                          settings.mapRouteTicks.interval === r;
                        const unitLabel = settings.mapDistanceUnit.toUpperCase();
                        return (
                          <button
                            key={`r_${r}`}
                            type="button"
                            onClick={() => {
                              updateSettings({ mapRouteTicks: { type: 'range', interval: r } });
                              flashSavedBanner();
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-all cursor-pointer ${
                              isActive
                                ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                            }`}
                          >
                            {r} {unitLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer: Reset Map Defaults */}
            <div className="pt-5 border-t border-stone-800/80 flex items-center justify-between gap-3">
              <p className="text-xs text-stone-500">
                Restore unit of measure, doghouses, and route ticks to default values.
              </p>
              <button
                type="button"
                onClick={() => {
                  updateSettings({
                    mapDistanceUnit: DEFAULT_SETTINGS.mapDistanceUnit,
                    mapRouteTicks: DEFAULT_SETTINGS.mapRouteTicks,
                    mapDoghouses: DEFAULT_SETTINGS.mapDoghouses,
                  });
                  flashSavedBanner();
                }}
                className="px-3.5 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 hover:text-amber-300 flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
              >
                <ArrowCounterClockwise className="w-3.5 h-3.5" />
                <span>Reset Map Defaults</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-PAGE 3: DCS PATHING & ENVIRONMENT MAPPING                */}
      {/* ============================================================ */}
      {activeSubTab === 'dcs' && (
        <form
          onSubmit={handleSavePaths}
          className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-6 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <HardDrive className="w-5 h-5 text-amber-400" />
              <div>
                <h2 className="font-display text-base font-bold text-stone-100">
                  DCS Saved Games Directory Mapping
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Target directory for liveries, aircraft mods, kneeboards, and DTC cartridges.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => refreshDcsEnv()}
              className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <FolderSimplePlus className="w-3.5 h-3.5 text-amber-400" />
              Auto-Detect Windows Paths
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
              Active Target DCS Saved Games Path
            </label>
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              placeholder="C:\Users\<Username>\Saved Games\DCS"
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500"
            />
            <p className="text-xs text-stone-400 leading-relaxed">
              Liveries are deployed into{' '}
              <code className="font-mono text-stone-300">&lt;Path&gt;\Liveries\&lt;Aircraft&gt;</code>{' '}
              and mods/tech packages into{' '}
              <code className="font-mono text-stone-300">&lt;Path&gt;\Mods\tech\...</code>.
            </p>
          </div>

          {/* Detected Windows Candidates */}
          {dcsEnv && dcsEnv.detectedCandidates.length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                Detected Local DCS Profiles:
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {dcsEnv.detectedCandidates.map((cand) => {
                  const isSelected = pathInput === cand.path;
                  return (
                    <button
                      type="button"
                      key={cand.path}
                      onClick={() => handleSelectCandidate(cand.path)}
                      className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                          : 'bg-stone-950/90 border-stone-800 text-stone-300 hover:border-stone-700'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-display font-semibold">{cand.label}</div>
                        <div className="text-[11px] font-mono text-stone-400 truncate">
                          {cand.path}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                          cand.exists
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-stone-800 text-stone-400'
                        }`}
                      >
                        {cand.exists ? 'FOUND' : 'CREATE'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 2: DCS World Root / Core Install Directory */}
          <div className="pt-6 border-t border-stone-800/80 space-y-4">
            <div className="flex items-center gap-2.5">
              <HardDrive className="w-5 h-5 text-amber-400" />
              <div>
                <h2 className="font-display text-base font-bold text-stone-100">
                  DCS World Core Installation Directory Mapping
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Root installation folder of the game client.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                Active Target DCS World Root Directory (Game Install Folder)
              </label>
              <input
                type="text"
                value={worldPathInput}
                onChange={(e) => setWorldPathInput(e.target.value)}
                placeholder="C:\Program Files\Eagle Dynamics\DCS World"
                className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500"
              />
              <p className="text-xs text-stone-400 leading-relaxed">
                Aircraft core customizations and navigation databases (such as{' '}
                <strong className="text-stone-300">JF-17 Custom Airspaces</strong>) are deployed into{' '}
                <code className="font-mono text-stone-300">&lt;DCS World&gt;\Mods\aircraft\JF-17\Customization\airspace</code>.
              </p>
            </div>

            {/* Detected DCS World Candidates */}
            {dcsEnv && dcsEnv.detectedWorldCandidates && dcsEnv.detectedWorldCandidates.length > 0 && (
              <div className="space-y-2">
                <span className="text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                  Detected DCS World Core Installations:
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {dcsEnv.detectedWorldCandidates.map((cand) => {
                    const isSelected = worldPathInput === cand.path;
                    return (
                      <button
                        type="button"
                        key={cand.path}
                        onClick={() => handleSelectWorldCandidate(cand.path)}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                            : 'bg-stone-950/90 border-stone-800 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="text-xs font-display font-semibold">{cand.label}</div>
                          <div className="text-[11px] font-mono text-stone-400 truncate">
                            {cand.path}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                            cand.exists
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-stone-800 text-stone-400'
                          }`}
                        >
                          {cand.exists ? 'FOUND' : 'CUSTOM'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setPathInput(dcsEnv?.activeSavedGamesPath || '');
                  setWorldPathInput(dcsEnv?.activeWorldRootPath || '');
                }}
                className="text-xs font-medium text-stone-400 hover:text-stone-200 flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowCounterClockwise className="w-3.5 h-3.5" />
                Reset Paths to Detected
              </button>
              <button
                type="button"
                onClick={() => setPathOnboardingOpen(true)}
                className="text-xs font-medium text-stone-400 hover:text-amber-300 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FolderSimplePlus className="w-3.5 h-3.5 text-amber-400" />
                Review Onboarding Prompt
              </button>
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center justify-center gap-2 shadow cursor-pointer"
            >
              <FloppyDisk className="w-4 h-4" />
              Save DCS Paths
            </button>
          </div>
        </form>
      )}

      {/* ============================================================ */}
      {/* SUB-PAGE: WINDOW & SYSTEM TRAY                               */}
      {/* ============================================================ */}
      {activeSubTab === 'window' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-6 shadow-xl">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-100 flex items-center gap-2">
                <Desktop className="w-5 h-5 text-amber-400" />
                <span>Window &amp; Background Behavior</span>
              </h2>
              <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                Configure how the GTFO Companion App behaves when launched, minimized, or closed during flight simulation sessions.
              </p>
            </div>

            <div className="space-y-4 divide-y divide-stone-800/80">
              {/* Start Minimized */}
              <div className="pt-2 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label htmlFor="startMinimizedToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                    Start Minimized
                  </label>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Automatically launch the companion app minimized to the background/system tray on startup, ready for mission checks without covering your desktop or DCS screens.
                  </p>
                </div>
                <input
                  id="startMinimizedToggle"
                  type="checkbox"
                  checked={settings.startMinimized}
                  onChange={(e) => updateSettings({ startMinimized: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                />
              </div>

              {/* Minimize to Tray */}
              <div className="pt-4 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label htmlFor="minimizeToTrayToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                    Minimize to System Tray
                  </label>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Clicking the minimize button hides the window into the Windows notification tray area rather than cluttering your Windows taskbar.
                  </p>
                </div>
                <input
                  id="minimizeToTrayToggle"
                  type="checkbox"
                  checked={settings.minimizeToTray}
                  onChange={(e) => updateSettings({ minimizeToTray: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                />
              </div>

              {/* Close to Tray */}
              <div className="pt-4 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label htmlFor="closeToTrayToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                    Close to System Tray
                  </label>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Clicking the window close (X) button keeps the app running quietly in the tray so background updates and flight plans continue monitoring. Use the tray menu &apos;Quit&apos; option to exit completely.
                  </p>
                </div>
                <input
                  id="closeToTrayToggle"
                  type="checkbox"
                  checked={settings.closeToTray}
                  onChange={(e) => updateSettings({ closeToTray: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                />
              </div>
            </div>

            {/* System Tray Note */}
            <div className="pt-4 border-t border-stone-800/80">
              <span className="text-xs text-stone-500">
                Left-click the GTFO icon in your Windows system tray to toggle window visibility at any time.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-PAGE: NOTIFICATIONS                                      */}
      {/* ============================================================ */}
      {activeSubTab === 'notifications' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-6 shadow-xl">
            <div className="flex items-start sm:items-center justify-between gap-4 flex-col sm:flex-row">
              <div>
                <h2 className="font-display text-lg font-bold text-stone-100 flex items-center gap-2">
                  <Bell className="w-5 h-5 text-amber-400" />
                  <span>Notification Center Settings</span>
                </h2>
                <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                  Configure alerts for new application updates, livery releases, squadron mods, and tactical flight plan packages.
                </p>
              </div>

              <button
                type="button"
                onClick={handleTestNotification}
                className="px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
              >
                <PaperPlaneTilt className="w-3.5 h-3.5 text-amber-400" />
                <span>Send Test Notification</span>
              </button>
            </div>

            {testNotificationFeedback && (
              <div className="p-3 rounded-xl bg-stone-950 border border-amber-500/30 text-xs text-amber-300 flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{testNotificationFeedback}</span>
              </div>
            )}

            <div className="space-y-4 divide-y divide-stone-800/80">
              {/* Master Desktop Toast Toggle */}
              {isDesktop && (
                <div className="pt-2 flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <label htmlFor="desktopNotifToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                      Windows Desktop Toast Notifications
                    </label>
                    <p className="text-xs text-stone-400 leading-relaxed">
                      Trigger native Windows notifications in the Windows Action Center when important updates are detected, even while the app is minimized to the system tray.
                    </p>
                  </div>
                  <input
                    id="desktopNotifToggle"
                    type="checkbox"
                    checked={settings.enableDesktopNotifications}
                    onChange={(e) => updateSettings({ enableDesktopNotifications: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                  />
                </div>
              )}

              {/* Notify on App Updates */}
              {isDesktop && (
                <div className="pt-4 flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <label htmlFor="notifyAppUpdatesToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                      Companion App Versions
                    </label>
                    <p className="text-xs text-stone-400 leading-relaxed">
                      Receive notifications whenever a new version of the GTFO Companion App is published and ready for auto-updating.
                    </p>
                  </div>
                  <input
                    id="notifyAppUpdatesToggle"
                    type="checkbox"
                    checked={settings.notifyAppUpdates}
                    onChange={(e) => updateSettings({ notifyAppUpdates: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                  />
                </div>
              )}

              {/* Notify on Livery & Mod Updates */}
              {isDesktop && (
                <div className="pt-4 flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <label htmlFor="notifyAssetUpdatesToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                      Liveries &amp; Mods Updates
                    </label>
                    <p className="text-xs text-stone-400 leading-relaxed">
                      Receive notifications when new versions of your installed aircraft liveries or DCS technical mods become available in the manifest.
                    </p>
                  </div>
                  <input
                    id="notifyAssetUpdatesToggle"
                    type="checkbox"
                    checked={settings.notifyAssetUpdates}
                    onChange={(e) => updateSettings({ notifyAssetUpdates: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                  />
                </div>
              )}

              {/* Notify on Flight Plans */}
              <div className="pt-4 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label htmlFor="notifyFlightPlansToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                    Tactical Flight Plans &amp; DTC Cartridges
                  </label>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Receive alerts when new squadron flight packages, ATC route presets, or Data Cartridge files are uploaded to the GTFO portal.
                  </p>
                </div>
                <input
                  id="notifyFlightPlansToggle"
                  type="checkbox"
                  checked={settings.notifyFlightPlans}
                  onChange={(e) => updateSettings({ notifyFlightPlans: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                />
              </div>

              {/* Notify on Task Force News & Announcements */}
              <div className="pt-4 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label htmlFor="notifyAnnouncementsToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                    Task Force News &amp; Announcements
                  </label>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Receive notifications when new Task Force News dispatches are posted or when an existing announcement&apos;s headline or content is updated.
                  </p>
                </div>
                <input
                  id="notifyAnnouncementsToggle"
                  type="checkbox"
                  checked={settings.notifyAnnouncements}
                  onChange={(e) => updateSettings({ notifyAnnouncements: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                />
              </div>

              {/* Notify on Calendar Operations & Training Sorties */}
              <div className="pt-4 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <label htmlFor="notifyCalendarEventsToggle" className="text-xs font-semibold text-stone-200 cursor-pointer">
                      Operations &amp; Training Sortie Calendar Alerts
                    </label>
                    <p className="text-xs text-stone-400 leading-relaxed">
                      Receive an alert once when a new Campaign Operation (OP) or Training Sortie (TRG) is posted on the Event Calendar, plus pre-flight reminders before launch.
                    </p>
                  </div>
                  <input
                    id="notifyCalendarEventsToggle"
                    type="checkbox"
                    checked={settings.notifyCalendarEvents}
                    onChange={(e) => updateSettings({ notifyCalendarEvents: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-stone-700 bg-stone-950 text-amber-500 focus:ring-amber-500 cursor-pointer"
                  />
                </div>

                {settings.notifyCalendarEvents && (
                  <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800/80 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold tracking-wider uppercase text-amber-300">
                          Pre-Sortie Launch Reminder Schedule
                        </span>
                        <p className="text-xs text-stone-400 mt-0.5">
                          Select which countdown intervals trigger a reminder before a sortie starts:
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {[
                        { minutes: 1440, label: '24 Hours Before' },
                        { minutes: 120, label: '2 Hours Before' },
                        { minutes: 30, label: '30 Min Before' },
                        { minutes: 15, label: '15 Min Before' },
                      ].map((opt) => {
                        const currentList = Array.isArray(settings.calendarReminderMinutes)
                          ? settings.calendarReminderMinutes
                          : [1440, 120, 30];
                        const isSelected = currentList.includes(opt.minutes);
                        return (
                          <button
                            key={opt.minutes}
                            type="button"
                            onClick={() => {
                              const nextList = isSelected
                                ? currentList.filter((m) => m !== opt.minutes)
                                : [...currentList, opt.minutes].sort((a, b) => b - a);
                              updateSettings({ calendarReminderMinutes: nextList });
                            }}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 font-bold'
                                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {isSelected ? '✓ ' : ''}
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-2 border-t border-stone-800/60 flex items-center justify-between gap-3">
                      <label htmlFor="remindOnlyAttendingToggle" className="text-xs text-stone-300 cursor-pointer">
                        Only send launch countdown reminders for sorties I have RSVP&apos;d to
                      </label>
                      <input
                        id="remindOnlyAttendingToggle"
                        type="checkbox"
                        checked={settings.calendarRemindOnlyAttending ?? true}
                        onChange={(e) => updateSettings({ calendarRemindOnlyAttending: e.target.checked })}
                        className="h-3.5 w-3.5 rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500 cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Polling Frequency */}
              <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <label htmlFor="pollingIntervalSelect" className="text-xs font-semibold text-stone-200">
                    Background Polling Frequency
                  </label>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    How frequently the background companion process polls the member portal, calendar, and manifest for new updates.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Clock className="w-4 h-4 text-stone-400" />
                  <select
                    id="pollingIntervalSelect"
                    value={settings.pollingIntervalMinutes}
                    onChange={(e) => updateSettings({ pollingIntervalMinutes: Number(e.target.value) })}
                    className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value={0}>Disabled (Manual Only)</option>
                    <option value={5}>Every 5 minutes</option>
                    <option value={10}>Every 10 minutes</option>
                    <option value={15}>Every 15 minutes</option>
                    <option value={30}>Every 30 minutes (Recommended)</option>
                    <option value={60}>Every 1 hour</option>
                    <option value={120}>Every 2 hours</option>
                    <option value={240}>Every 4 hours</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-PAGE 2: APPLICATION UPDATES                              */}
      {/* ============================================================ */}
      {activeSubTab === 'updates' && (
        <div className="space-y-6">
          {/* Update Status Card */}
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-6 shadow-xl">
            <div className="flex items-start sm:items-center justify-between gap-4 flex-col sm:flex-row">
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                    appUpdate?.available
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                      : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                  }`}
                >
                  {appUpdate?.available ? (
                    <Sparkle className="w-6 h-6 animate-pulse" />
                  ) : (
                    <CheckCircle className="w-6 h-6" />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-stone-100">
                      {appUpdate?.available
                        ? appUpdate.required
                          ? 'Required Update Pending'
                          : 'Update Available'
                        : 'Application Up to Date'}
                    </h2>
                    {appUpdate?.required && (
                      <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 font-mono text-[11px] font-bold uppercase tracking-wider border border-red-500/40">
                        Required
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-bold uppercase tracking-wider border ${
                        appUpdate?.available
                          ? appUpdate.required
                            ? 'bg-red-500/20 text-red-300 border-red-500/40'
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                      }`}
                    >
                      {appUpdate?.available
                        ? `v${appUpdate.version || appUpdate.minRequiredVersion}`
                        : `v${currentAppVersion}`}
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5">
                    {appUpdate?.available
                      ? 'A newer build is ready for download and automatic installation.'
                      : 'You are running the official release version of the GTFO Companion App.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={handleManualCheck}
                  disabled={isCheckingAppUpdate}
                  className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ArrowsClockwise
                    className={`w-3.5 h-3.5 text-amber-400 ${isCheckingAppUpdate ? 'animate-spin' : ''}`}
                  />
                  <span>{isCheckingAppUpdate ? 'Checking...' : 'Check for Updates'}</span>
                </button>

                {appUpdate?.available && (
                  <button
                    type="button"
                    onClick={() => setIsUpdateModalOpen(true)}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer"
                  >
                    <Sparkle className="w-3.5 h-3.5" />
                    <span>Install v{appUpdate.version}</span>
                  </button>
                )}
              </div>
            </div>

            {manualCheckFeedback && (
              <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-300 flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{manualCheckFeedback}</span>
              </div>
            )}

            {(hasBetaAccess || releaseChannel === 'beta') && (
              <div className="p-4 rounded-xl bg-stone-950 border border-fuchsia-500/30 space-y-3">
                <div className="flex items-start sm:items-center justify-between gap-4 flex-col sm:flex-row">
                  <div>
                    <span className="text-[11px] font-semibold uppercase text-fuchsia-300 tracking-wider">
                      Release Channel
                    </span>
                    <p className="text-xs text-stone-400 mt-0.5">
                      Beta builds contain untested features and may be unstable. Switching channels
                      checks for the matching build; the BETA flag appears in the top bar.
                    </p>
                  </div>
                  <div className="flex rounded-xl border border-stone-700 overflow-hidden shrink-0">
                    {(['live', 'beta'] as const).map((channel) => (
                      <button
                        key={channel}
                        type="button"
                        onClick={() => setReleaseChannel(channel)}
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                          releaseChannel === channel
                            ? channel === 'beta'
                              ? 'bg-fuchsia-500/25 text-fuchsia-200'
                              : 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-stone-900 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {channel}
                      </button>
                    ))}
                  </div>
                </div>
                {releaseChannel === 'beta' && appUpdate?.skippedIneligibleVersion && (
                  <p className="text-xs text-fuchsia-200/90 bg-fuchsia-500/10 border border-fuchsia-500/30 rounded-lg px-3 py-2">
                    The current Beta build (v{appUpdate.skippedIneligibleVersion}) is older than the
                    minimum required version (v{appUpdate.minRequiredVersion}). Staying on v
                    {currentAppVersion} until a newer Beta build is published.
                  </p>
                )}
              </div>
            )}

            {/* Release notes preview if available */}
            {appUpdate?.available && appUpdate.body && (
              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                <span className="text-[11px] font-semibold uppercase text-stone-400 tracking-wider">
                  Release Notes (v{appUpdate.version})
                </span>
                <div className="max-h-64 overflow-y-auto pr-1">
                  <MarkdownViewer content={appUpdate.body} compact />
                </div>
              </div>
            )}
          </div>

          {/* Release Changelog Card */}
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                  <ListBullets className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-bold text-stone-100">
                      Release Changelog
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-amber-300 font-mono text-[11px] font-semibold tabular-nums">
                      {APP_CHANGELOG_ENTRIES.length} Releases
                    </span>
                  </div>
                  <p className="text-xs text-stone-400">
                    Version history parsed directly from CHANGELOG.md
                  </p>
                </div>
              </div>

              {visibleChangelogEntries.length > 0 && (() => {
                const allExpanded = visibleChangelogEntries.every(
                  (entry) => Boolean(expandedChangelogVersions[entry.version])
                );
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedChangelogVersions((prev) => {
                        const next = { ...prev };
                        visibleChangelogEntries.forEach((entry) => {
                          next[entry.version] = !allExpanded;
                        });
                        return next;
                      });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors self-start sm:self-auto shrink-0 cursor-pointer"
                  >
                    {allExpanded ? (
                      <>
                        <CaretUp className="w-3.5 h-3.5 text-amber-400" />
                        <span>Collapse All</span>
                      </>
                    ) : (
                      <>
                        <CaretDown className="w-3.5 h-3.5 text-amber-400" />
                        <span>Expand All</span>
                      </>
                    )}
                  </button>
                );
              })()}
            </div>

            {APP_CHANGELOG_ENTRIES.length === 0 ? (
              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-500">
                No changelog entries available.
              </div>
            ) : (
              <>
                <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                  {visibleChangelogEntries.map((entry) => {
                    const isCurrent = entry.version === currentAppVersion;
                    const isLatest = entry.version === APP_CHANGELOG_ENTRIES[0]?.version;
                    const isExpanded = Boolean(expandedChangelogVersions[entry.version]);

                    return (
                      <div
                        key={entry.version}
                        className={`rounded-xl border transition-colors ${
                          isCurrent
                            ? 'bg-stone-950/75 border-amber-500/30'
                            : 'bg-stone-950/60 border-stone-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedChangelogVersions((prev) => ({
                              ...prev,
                              [entry.version]: !prev[entry.version],
                            }))
                          }
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-xs font-bold border ${
                                isCurrent
                                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                  : 'bg-stone-900 border-stone-700 text-stone-200'
                              }`}
                            >
                              v{entry.version}
                            </span>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold">
                                Installed
                              </span>
                            )}
                            {isLatest && !isCurrent && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-semibold">
                                Latest
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            {entry.date && (
                              <span className="text-xs text-stone-400">
                                {formatShortDate(entry.date) || entry.date}
                              </span>
                            )}
                            {isExpanded ? (
                              <CaretUp className="w-4 h-4 text-amber-400" />
                            ) : (
                              <CaretDown className="w-4 h-4 text-stone-400" />
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="px-4 pb-4 pt-3 border-t border-stone-800/80">
                            <MarkdownViewer content={entry.body} compact />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {changelogTotalPages > 1 && (
                  <div className="pt-3 border-t border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs text-stone-400 tabular-nums">
                      Showing <strong className="text-stone-200">{changelogStartIdx + 1}</strong>–
                      <strong className="text-stone-200">
                        {Math.min(
                          changelogStartIdx + CHANGELOG_PAGE_SIZE,
                          APP_CHANGELOG_ENTRIES.length
                        )}
                      </strong>{' '}
                      of <strong className="text-amber-300">{APP_CHANGELOG_ENTRIES.length}</strong>{' '}
                      releases
                    </span>

                    <div className="flex items-center gap-1.5 self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setChangelogPage((p) => Math.max(1, p - 1))}
                        disabled={safeChangelogPage <= 1}
                        className="px-2.5 py-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <CaretLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>

                      <span className="px-2.5 py-1 text-xs font-mono text-stone-300 tabular-nums">
                        Page {safeChangelogPage} / {changelogTotalPages}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setChangelogPage((p) => Math.min(changelogTotalPages, p + 1))
                        }
                        disabled={safeChangelogPage >= changelogTotalPages}
                        className="px-2.5 py-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <span>Next</span>
                        <CaretRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Portal Manifest Version & Refresher Card */}
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <h3 className="font-display text-base font-bold text-stone-100">
                    Portal Asset Manifest
                  </h3>
                  <span className="px-2 py-0.5 rounded-full font-mono text-[11px] font-bold uppercase tracking-wider bg-stone-950 text-amber-300 border border-stone-800">
                    MANIFEST v{manifest.manifestVersion}
                  </span>
                </div>
                <p className="text-xs text-stone-400">
                  {lastSyncedAt
                    ? `Last synced ${lastSyncedAt} • ${manifest.assets.length} liveries & technical mods indexed.`
                    : `Portal Manifest • ${manifest.assets.length} liveries & technical mods indexed.`}
                </p>
              </div>

              <button
                type="button"
                onClick={syncManifest}
                disabled={isSyncingManifest}
                title="Sync remote manifest from Member Portal / CDN"
                className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 self-end sm:self-auto shrink-0"
              >
                <ArrowsClockwise
                  className={`w-3.5 h-3.5 text-amber-400 ${
                    isSyncingManifest ? 'animate-spin' : ''
                  }`}
                />
                <span>{isSyncingManifest ? 'Syncing Manifest...' : 'Refresh Manifest'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-PAGE 3: ABOUT APPLICATION                                */}
      {/* ============================================================ */}
      {activeSubTab === 'about' && (
        <div className="space-y-6">
          {/* Branding Banner Card */}
          <div className="p-7 rounded-2xl bg-gradient-to-r from-stone-950 via-stone-900/95 to-stone-900 border border-stone-800 space-y-5 shadow-2xl relative overflow-hidden">
            <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />

            <div className="flex items-center gap-5 relative z-10">
              <img
                src={STATIC_CONFIG.logoUrl}
                alt={STATIC_CONFIG.fullName}
                className="w-16 h-16 object-contain shrink-0"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-stone-100">
                    GTFO Companion App
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[11px] font-bold border border-amber-500/40">
                    v{currentAppVersion}
                  </span>
                </div>
                {/* <p className="text-xs text-stone-300 max-w-xl leading-relaxed">
                  Official companion application for Global Task Force Overlord. The intent of this application is to ease the onboarding process for new pilots as well as streamline operations for all.
                </p> */}
              </div>
            </div>

            <p className="text-xs text-stone-400 leading-relaxed border-t border-stone-800/80 pt-4">
              Official companion application for Global Task Force Overlord. The intent of this application is to ease the onboarding process for new pilots as well as streamline operations for all.
            </p>
          </div>

          {/* Interface Walkthrough Replay Card */}
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0 text-amber-400">
                  <Path className="w-5 h-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="font-display text-sm font-bold text-stone-100 uppercase tracking-wider">
                    Interface Walkthrough
                  </h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Take a guided tour of the sidebar navigation, global omnisearch, customizable Home widgets, and Task Force modules.
                  </p>
                  {walkthroughState?.seenAt && (
                    <p className="text-[11px] text-stone-500">
                      Last viewed on {formatShortDate(walkthroughState.seenAt) || walkthroughState.seenAt}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={startWalkthrough}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all shrink-0 self-start sm:self-center cursor-pointer"
              >
                <Path className="w-4 h-4" />
                <span>Launch Walkthrough</span>
              </button>
            </div>
          </div>

          {/* Official Community Links */}
          <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 space-y-4 shadow-xl">
            <h3 className="font-display text-sm font-bold text-stone-200 uppercase tracking-wider">
              Community &amp; Knowledge Base
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href={STATIC_CONFIG.kbUrl}
                target="_blank"
                rel="noreferrer"
                className="p-3.5 rounded-xl bg-stone-950 hover:bg-stone-800/80 border border-stone-800 hover:border-amber-500/50 transition-all flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-display font-semibold text-stone-200 group-hover:text-amber-300">
                    GTFO Knowledge Base
                  </div>
                  <div className="text-[11px] font-mono text-stone-500">
                    kb.globaltaskforceoverlord.org
                  </div>
                </div>
                <ArrowSquareOut className="w-4 h-4 text-stone-500 group-hover:text-amber-400 transition-colors" />
              </a>

              <a
                href={`https://discord.com/channels/${STATIC_CONFIG.discordGuildId}`}
                target="_blank"
                rel="noreferrer"
                className="p-3.5 rounded-xl bg-stone-950 hover:bg-stone-800/80 border border-stone-800 hover:border-amber-500/50 transition-all flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-display font-semibold text-stone-200 group-hover:text-amber-300">
                    Official Discord
                  </div>
                  <div className="text-xs text-stone-500">
                    Global Task Force Overlord
                  </div>
                </div>
                <ArrowSquareOut className="w-4 h-4 text-stone-500 group-hover:text-amber-400 transition-colors" />
              </a>

              <a
                href="https://github.com/pschilly/gtfo-companion-app"
                target="_blank"
                rel="noreferrer"
                className="p-3.5 rounded-xl bg-stone-950 hover:bg-stone-800/80 border border-stone-800 hover:border-amber-500/50 transition-all flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-display font-semibold text-stone-200 group-hover:text-amber-300">
                    GitHub Repository
                  </div>
                  <div className="text-xs font-mono text-stone-500">
                    pschilly/gtfo-companion-app
                  </div>
                </div>
                <ArrowSquareOut className="w-4 h-4 text-stone-500 group-hover:text-amber-400 transition-colors" />
              </a>
            </div>

            <p className="text-xs text-stone-400 pt-2 border-t border-stone-800/80 leading-relaxed">
              DCS World is a registered trademark of Eagle Dynamics SA. This software is built for members of the Global Task Force Overlord multiplayer DCS squadron and is not affiliated with Eagle Dynamics in any way.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
