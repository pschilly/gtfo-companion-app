import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowCircleUp,
  ArrowSquareOut,
  ArrowsClockwise,
  Check,
  CheckCircle,
  DownloadSimple,
  SignOut,
  Sparkle,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { openExternalUrl } from '../services/tauriBridge';
import { downloadAndInstallUpdate, quitApp, relaunchApp } from '../services/updaterService';
import { formatBytes, formatShortDate } from '../utils/formatters';
import { MarkdownViewer } from './MarkdownViewer';

export interface AppUpdateModalProps {
  blocking?: boolean;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({ blocking = false }) => {
  const {
    appUpdate,
    devUpdatePreview,
    setDevUpdatePreview,
    isCheckingAppUpdate,
    checkForAppUpdateAction,
    isUpdateModalOpen,
    setIsUpdateModalOpen,
    openSettingsSubTab,
    addLog,
    currentAppVersion,
    releaseChannel,
    setReleaseChannel,
    commitChannelSwitchForInstall,
  } = useApp();

  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [isReadyToRelaunch, setIsReadyToRelaunch] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isDevPreview = Boolean(import.meta.env.DEV && devUpdatePreview);
  const isRequiredUpdate = Boolean(blocking || (appUpdate?.available && appUpdate.required));

  if ((!isUpdateModalOpen && !isRequiredUpdate) || typeof document === 'undefined') {
    return null;
  }

  const isReadyUpdate = Boolean(appUpdate?.available && appUpdate.rawUpdate);
  const isBetaFallbackToLive = Boolean(appUpdate?.switchedFromChannel === 'beta');
  const shouldSwitchToLiveOnInstall = Boolean(
    isBetaFallbackToLive || (appUpdate?.channel === 'live' && releaseChannel === 'beta')
  );
  const targetVersionLabel = appUpdate?.version || appUpdate?.minRequiredVersion || 'Latest';
  const defaultReleaseUrl = 'https://github.com/pschilly/gtfo-companion-app/releases/latest';
  const manualReleaseUrl = (() => {
    const candidate = appUpdate?.manualDownloadUrl;
    if (!candidate) return defaultReleaseUrl;
    try {
      const parsed = new URL(candidate);
      const host = parsed.hostname.toLowerCase();
      const trustedHost =
        host === 'github.com' ||
        host === 'globaltaskforceoverlord.org' ||
        host.endsWith('.globaltaskforceoverlord.org');
      if (parsed.protocol === 'https:' && trustedHost) {
        return parsed.toString();
      }
    } catch {
      // Fall back to default release URL on invalid input.
    }
    return defaultReleaseUrl;
  })();

  const handleStartUpdate = async () => {
    if (isDevPreview) {
      setIsDownloading(true);
      setErrorMsg(null);
      setDownloadPercent(0);
      const fakeTotal = 42_600_000;
      setTotalBytes(fakeTotal);
      for (const pct of [15, 38, 62, 85, 100]) {
        await new Promise((resolve) => window.setTimeout(resolve, 260));
        setDownloadPercent(pct);
        setDownloadedBytes(Math.round((fakeTotal * pct) / 100));
      }
      setIsDownloading(false);
      setIsReadyToRelaunch(true);
      return;
    }

    if (!appUpdate?.rawUpdate) return;
    setIsDownloading(true);
    setErrorMsg(null);
    setDownloadPercent(0);

    try {
      if (shouldSwitchToLiveOnInstall) {
        await commitChannelSwitchForInstall('live');
      }
      addLog('info', 'SYSTEM', `Starting download for Companion App v${appUpdate.version}...`);
      await downloadAndInstallUpdate(appUpdate.rawUpdate, (percent, downloaded, total) => {
        setDownloadPercent(percent);
        setDownloadedBytes(downloaded);
        setTotalBytes(total);
      });

      setIsReadyToRelaunch(true);
      addLog('success', 'SYSTEM', `Companion App v${appUpdate.version} installed successfully. Ready to relaunch.`);
    } catch (err: any) {
      console.error('Update error:', err);
      const msg = err?.message || String(err);
      setErrorMsg(msg);
      addLog('error', 'SYSTEM', `Update installation failed: ${msg}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleExitPreview = () => {
    setIsDownloading(false);
    setDownloadPercent(0);
    setDownloadedBytes(0);
    setTotalBytes(0);
    setIsReadyToRelaunch(false);
    setErrorMsg(null);
    setDevUpdatePreview(null);
    setIsUpdateModalOpen(false);
  };

  const handleRelaunch = async () => {
    if (isDevPreview) {
      handleExitPreview();
      return;
    }
    try {
      await relaunchApp();
    } catch (err) {
      console.error('Failed to relaunch:', err);
    }
  };

  const handleOpenUpdatesSettings = () => {
    if (isRequiredUpdate) return;
    setIsUpdateModalOpen(false);
    openSettingsSubTab('updates');
  };

  if (isRequiredUpdate) {
    return createPortal(
      <div className="fixed inset-0 !m-0 w-screen h-screen z-[2000] bg-stone-950 bg-topo flex items-center justify-center p-4 sm:p-6 overflow-y-auto select-none">
        <div className="fixed -top-40 left-1/2 -translate-x-1/2 w-[640px] h-[320px] bg-red-500/10 blur-[120px] pointer-events-none rounded-full" />

        <div className="relative z-10 w-full max-w-xl rounded-2xl bg-stone-900/95 backdrop-blur-md border border-red-500/40 shadow-2xl overflow-hidden text-stone-200">
          <div className="h-1 w-full bg-gradient-to-r from-red-600 via-amber-500 to-red-600" />

          {/* Branding + Required Update Header */}
          <div className="p-6 pb-4 border-b border-stone-800/90 bg-gradient-to-b from-stone-950/60 to-transparent flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-stone-950 border border-stone-800 p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={STATIC_CONFIG.logoUrl}
                  alt={STATIC_CONFIG.fullName}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display font-bold text-lg sm:text-xl text-stone-100">
                    Required Update
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 font-mono text-[11px] font-bold border border-red-500/40">
                    v{targetVersionLabel}
                  </span>
                </div>
                <p className="text-xs text-stone-400 mt-0.5">
                  Installed: <span className="font-mono text-stone-300">v{appUpdate?.currentVersion || currentAppVersion}</span>
                  {' '}•{' '}
                  Required:{' '}
                  <span className="font-mono text-amber-300">
                    v{appUpdate?.minRequiredVersion || targetVersionLabel}
                  </span>
                  {appUpdate?.date ? ` • ${formatShortDate(appUpdate.date) || appUpdate.date}` : ''}
                </p>
              </div>
            </div>

            <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/40 flex items-center justify-center shrink-0">
              <WarningCircle className="w-5 h-5 text-red-400" weight="duotone" />
            </div>
          </div>

          <div className="p-6 space-y-4">
            {/* Policy Notice */}
            <div className="p-4 rounded-xl bg-red-950/30 border border-red-500/35 space-y-1.5">
              <div className="text-xs font-display font-bold uppercase tracking-wider text-red-300">
                Update Required to Continue
              </div>
              <p className="text-xs text-stone-200 leading-relaxed">
                {appUpdate?.requiredReason ||
                  'A mandatory GTFO Companion App update is required before continuing. Please install the update below to proceed.'}
              </p>
            </div>

            {isBetaFallbackToLive && isReadyUpdate && (
              <div className="p-3.5 rounded-xl bg-fuchsia-950/30 border border-fuchsia-500/35 space-y-1">
                <div className="text-[11px] font-display font-bold uppercase tracking-wider text-fuchsia-300">
                  Switching from Beta to Live
                </div>
                <p className="text-xs text-stone-200 leading-relaxed">
                  The Beta channel does not currently have a build meeting{' '}
                  <span className="font-mono text-fuchsia-200">
                    v{appUpdate?.minRequiredVersion || targetVersionLabel}
                  </span>
                  . Installing <span className="font-mono text-fuchsia-200">v{targetVersionLabel}</span>{' '}
                  will switch your client to the <strong>Live</strong> channel so you can update.
                </p>
              </div>
            )}

            {!isReadyUpdate && releaseChannel === 'beta' && (
              <div className="p-3.5 rounded-xl bg-fuchsia-950/30 border border-fuchsia-500/35 space-y-1">
                <div className="text-[11px] font-display font-bold uppercase tracking-wider text-fuchsia-300">
                  Beta Channel Behind Required Version
                </div>
                <p className="text-xs text-stone-200 leading-relaxed">
                  No eligible Beta build was found meeting{' '}
                  <span className="font-mono text-fuchsia-200">
                    v{appUpdate?.minRequiredVersion || targetVersionLabel}
                  </span>
                  . Switch to the <strong>Live</strong> channel to check for a compatible update.
                </p>
              </div>
            )}

            {/* Release Notes */}
            {appUpdate?.body && (
              <div className="p-3.5 rounded-xl bg-stone-950/75 border border-stone-800/80 max-h-56 overflow-y-auto space-y-2 text-xs text-stone-300">
                <div className="text-[11px] uppercase font-bold text-stone-500 pb-1.5 border-b border-stone-800">
                  Release Notes
                </div>
                <MarkdownViewer content={appUpdate.body} compact />
              </div>
            )}

            {/* Progress Bar */}
            {isDownloading && (
              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-300 font-semibold flex items-center gap-2">
                    <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                    Downloading required update...
                  </span>
                  <span className="text-amber-400 font-mono font-bold">{downloadPercent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-300 rounded-full"
                    style={{ width: `${downloadPercent}%` }}
                  />
                </div>
                {totalBytes > 0 && (
                  <div className="text-xs font-mono text-stone-500 text-right">
                    {formatBytes(downloadedBytes)} / {formatBytes(totalBytes)}
                  </div>
                )}
              </div>
            )}

            {/* Error Banner */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 flex items-start gap-2 text-xs text-red-200">
                <WarningCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Ready to Relaunch */}
            {isReadyToRelaunch && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex items-center gap-2 text-xs text-emerald-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Update installed successfully! Click below to relaunch <strong>v{targetVersionLabel}</strong>.
                </span>
              </div>
            )}

            {/* Primary & Fallback Actions */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {!isDownloading && !isReadyToRelaunch && (
                  <>
                    <button
                      type="button"
                      onClick={() => openExternalUrl(manualReleaseUrl)}
                      className="px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Download Installer</span>
                      <ArrowSquareOut className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        void quitApp();
                      }}
                      className="px-3 py-2 rounded-xl bg-stone-950 hover:bg-red-950/50 border border-stone-800 hover:border-red-500/40 text-stone-400 hover:text-red-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <SignOut className="w-3.5 h-3.5" />
                      <span>Quit App</span>
                    </button>

                    {isDevPreview && (
                      <button
                        type="button"
                        onClick={handleExitPreview}
                        className="px-3 py-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/50 text-violet-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        DEV: Exit Preview
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                {isReadyToRelaunch ? (
                  <button
                    type="button"
                    onClick={handleRelaunch}
                    className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-emerald-500/20 animate-pulse cursor-pointer"
                  >
                    <ArrowCircleUp className="w-4 h-4" />
                    <span>Relaunch Now</span>
                  </button>
                ) : isReadyUpdate ? (
                  <button
                    type="button"
                    onClick={handleStartUpdate}
                    disabled={isDownloading}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-400 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
                  >
                    {isDownloading ? (
                      <>
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                        <span>Installing...</span>
                      </>
                    ) : (
                      <>
                        <DownloadSimple className="w-3.5 h-3.5" />
                        <span>
                          {shouldSwitchToLiveOnInstall
                            ? 'Switch to Live & Update'
                            : 'Install & Update Now'}
                        </span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {releaseChannel === 'beta' && (
                      <button
                        type="button"
                        onClick={() => setReleaseChannel('live')}
                        disabled={isCheckingAppUpdate}
                        className="px-4 py-2.5 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 disabled:bg-stone-800 disabled:text-stone-400 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-fuchsia-500/20 cursor-pointer"
                      >
                        <ArrowCircleUp className="w-3.5 h-3.5" />
                        <span>Switch to Live Channel</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void checkForAppUpdateAction({ force: true });
                      }}
                      disabled={isCheckingAppUpdate}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
                    >
                      <ArrowsClockwise
                        className={`w-3.5 h-3.5 ${isCheckingAppUpdate ? 'animate-spin' : ''}`}
                      />
                      <span>{isCheckingAppUpdate ? 'Checking...' : 'Retry Update Check'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="px-6 py-3 bg-stone-950 border-t border-stone-800/80 flex items-center justify-between text-[11px] font-mono text-stone-500">
            <span>GTFO COMPANION APP</span>
            <span>SIGNED VIA MINISIGN</span>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 !m-0 w-screen h-screen z-[1500] flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-md animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl rounded-2xl bg-stone-900 border border-stone-700 shadow-2xl p-6 space-y-5 text-stone-200"
      >
        {isReadyUpdate && appUpdate ? (
          <>
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-stone-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <Sparkle className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display font-bold text-lg text-stone-100">
                      Application Update Available
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[11px] font-bold border border-amber-500/30">
                      v{appUpdate.version}
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Current: v{appUpdate.currentVersion || currentAppVersion} &bull; Published:{' '}
                    {appUpdate.date ? formatShortDate(appUpdate.date) || appUpdate.date : 'Recent'}
                  </p>
                </div>
              </div>

              {!isDownloading && (
                <button
                  onClick={() => setIsUpdateModalOpen(false)}
                  className="p-1 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-stone-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Release Notes / Description */}
            <div className="space-y-3">
              <p className="text-xs text-stone-300">
                A new version of the GTFO Companion App is ready to install.
              </p>

              {appUpdate.body && (
                <div className="p-3.5 rounded-xl bg-stone-950/70 border border-stone-800/80 max-h-64 overflow-y-auto space-y-2 text-xs text-stone-300">
                  <div className="text-[11px] uppercase font-bold text-stone-500 pb-1.5 border-b border-stone-800">
                    Release Notes
                  </div>
                  <MarkdownViewer content={appUpdate.body} compact />
                </div>
              )}

              {/* Progress Bar when Downloading */}
              {isDownloading && (
                <div className="p-4 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-300 font-semibold flex items-center gap-2">
                      <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                      Downloading update package...
                    </span>
                    <span className="text-amber-400 font-mono font-bold">{downloadPercent}%</span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-stone-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-300 rounded-full"
                      style={{ width: `${downloadPercent}%` }}
                    />
                  </div>

                  {totalBytes > 0 && (
                    <div className="text-xs font-mono text-stone-500 text-right">
                      {formatBytes(downloadedBytes)} / {formatBytes(totalBytes)}
                    </div>
                  )}
                </div>
              )}

              {/* Error Message */}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 flex items-center gap-2 text-xs text-red-300">
                  <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Ready to Relaunch State */}
              {isReadyToRelaunch && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-300">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Update installed successfully! Click below to relaunch and start using <strong>v{appUpdate.version}</strong>.
                  </span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-800">
              <div className="flex items-center gap-2">
                <span className="text-xs text-stone-500">
                  Cryptographically signed with Minisign
                </span>
                {isDevPreview && (
                  <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-500/50 text-[11px] font-mono text-violet-200">
                    DEV PREVIEW
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!isReadyToRelaunch ? (
                  <>
                    <button
                      onClick={() => {
                        if (isDevPreview) {
                          handleExitPreview();
                        } else {
                          setIsUpdateModalOpen(false);
                        }
                      }}
                      disabled={isDownloading}
                      className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-50 text-stone-300 text-xs font-medium transition-colors"
                    >
                      {isDevPreview ? 'Exit Preview' : 'Later'}
                    </button>

                    <button
                      onClick={handleStartUpdate}
                      disabled={isDownloading}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-500/20"
                    >
                      {isDownloading ? (
                        <>
                          <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                          <span>Installing...</span>
                        </>
                      ) : (
                        <>
                          <DownloadSimple className="w-3.5 h-3.5" />
                          <span>Install &amp; Update</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleRelaunch}
                    className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-emerald-500/20 animate-pulse"
                  >
                    <ArrowCircleUp className="w-4 h-4" />
                    <span>Relaunch Now</span>
                  </button>
                )}
              </div>
            </div>
          </>
        ) : isCheckingAppUpdate ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-stone-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <ArrowsClockwise className="w-5 h-5 text-amber-400 animate-spin" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-lg text-stone-100">
                    Checking for Updates
                  </h3>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Current: v{appUpdate?.currentVersion || currentAppVersion}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsUpdateModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-stone-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-stone-950/70 border border-stone-800/80 flex items-center gap-3 text-xs text-stone-300">
              <ArrowsClockwise className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
              <span>Checking GitHub Releases for an available update...</span>
            </div>

            <div className="flex justify-end pt-3 border-t border-stone-800">
              <button
                onClick={() => setIsUpdateModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-stone-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <CheckCircle className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-lg text-stone-100">
                    {appUpdate?.available && !appUpdate.rawUpdate
                      ? 'Update Not Available'
                      : "You're Up to Date"}
                  </h3>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Installed version: v{appUpdate?.currentVersion || currentAppVersion}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsUpdateModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-stone-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-stone-950/70 border border-stone-800/80 text-xs text-stone-300 leading-relaxed">
              {appUpdate?.skippedIneligibleVersion
                ? `The latest Beta build (v${appUpdate.skippedIneligibleVersion}) is older than the minimum required version (v${appUpdate.minRequiredVersion}). Staying on v${appUpdate.currentVersion || currentAppVersion} until a newer Beta build is published.`
                : appUpdate?.available && !appUpdate.rawUpdate
                ? `Update v${appUpdate.version} was reported, but no installable desktop package is currently attached for this runtime.`
                : `You are running the latest version of GTFO Companion App (v${appUpdate?.currentVersion || currentAppVersion}).`}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-800">
              <button
                onClick={handleOpenUpdatesSettings}
                className="px-3.5 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <span>Open Updates Settings</span>
                <ArrowSquareOut className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    checkForAppUpdateAction({ force: true }).catch(() => {});
                  }}
                  className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400" />
                  <span>Check Again</span>
                </button>
                <button
                  onClick={() => setIsUpdateModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
