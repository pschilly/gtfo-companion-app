import React, { useEffect, useState } from 'react';
import {
  CheckCircle,
  CircleNotch,
  DownloadSimple,
  FileZip,
  Folder,
  FolderOpen,
  HardDrive,
  Info,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import {
  isOpenableDownloadFile,
} from '../services/notificationService';
import {
  getDefaultDownloadDirCommand,
  manualDownloadAssetCommand,
  openLocalPath,
  pickFolderCommand,
} from '../services/tauriBridge';
import { DownloadProgressEvent, ManualDownloadResult } from '../types';
import { formatBytes } from '../utils/formatters';

const LAST_MANUAL_DIR_KEY = 'gtfo_last_manual_download_dir_v1';

export const ManualDownloadModal: React.FC = () => {
  const {
    manualDownloadAsset,
    setManualDownloadAsset,
    settings,
    dcsEnv,
    addLog,
    addNotification,
  } = useApp();

  const [defaultDownloadsDir, setDefaultDownloadsDir] = useState<string>('');
  const [destinationPath, setDestinationPath] = useState<string>('');
  const [extractArchive, setExtractArchive] = useState<boolean>(true);
  const [isPickingFolder, setIsPickingFolder] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null);
  const [result, setResult] = useState<ManualDownloadResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dcsSavedGamesPath =
    settings.dcsSavedGamesPath ||
    dcsEnv?.activeSavedGamesPath ||
    '';

  useEffect(() => {
    if (!manualDownloadAsset) return;

    let cancelled = false;
    setIsDownloading(false);
    setProgress(null);
    setResult(null);
    setError(null);
    setExtractArchive(true);

    const savedLastDir = (() => {
      try {
        return localStorage.getItem(LAST_MANUAL_DIR_KEY) || '';
      } catch {
        return '';
      }
    })();

    getDefaultDownloadDirCommand()
      .then((dir) => {
        if (cancelled) return;
        setDefaultDownloadsDir(dir);
        setDestinationPath((prev) => prev || savedLastDir || dir);
      })
      .catch(() => {
        if (cancelled) return;
        const fallback = 'C:\\Users\\Pilot\\Downloads';
        setDefaultDownloadsDir(fallback);
        setDestinationPath((prev) => prev || savedLastDir || fallback);
      });

    if (savedLastDir) {
      setDestinationPath(savedLastDir);
    }

    return () => {
      cancelled = true;
    };
  }, [manualDownloadAsset]);

  const handleClose = () => {
    if (isDownloading) return;
    setManualDownloadAsset(null);
  };

  useEffect(() => {
    if (!manualDownloadAsset) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDownloading) {
        setManualDownloadAsset(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [manualDownloadAsset, isDownloading, setManualDownloadAsset]);

  if (!manualDownloadAsset) return null;

  const handleBrowse = async () => {
    if (isDownloading || isPickingFolder) return;
    setIsPickingFolder(true);
    setError(null);
    try {
      const picked = await pickFolderCommand(
        destinationPath || defaultDownloadsDir,
        `Select download folder for ${manualDownloadAsset.name}`
      );
      if (picked) {
        setDestinationPath(picked);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIsPickingFolder(false);
    }
  };

  const handleStartDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetDir = destinationPath.trim();
    if (!targetDir || isDownloading) return;

    try {
      localStorage.setItem(LAST_MANUAL_DIR_KEY, targetDir);
    } catch {
      // ignore storage errors
    }

    setIsDownloading(true);
    setError(null);
    setResult(null);
    setProgress({
      assetId: manualDownloadAsset.id,
      stage: 'connecting',
      bytesDownloaded: 0,
      totalBytes: manualDownloadAsset.fileSizeBytes,
      percent: 1,
      message: 'Preparing manual download...',
    });

    addLog(
      'info',
      'INSTALLER',
      `Starting manual download of "${manualDownloadAsset.name}" (${
        extractArchive ? 'extract files' : 'save ZIP archive'
      }) -> ${targetDir}`
    );

    try {
      const res = await manualDownloadAssetCommand(
        manualDownloadAsset,
        targetDir,
        extractArchive,
        settings.verifyFileHash,
        (prog) => setProgress(prog)
      );
      setResult(res);
      addLog(
        'success',
        'INSTALLER',
        `Manual download complete for "${manualDownloadAsset.name}": ${res.outputPath}`
      );
      const canOpenFile = !res.savedAsArchive && isOpenableDownloadFile(res.outputPath);
      addNotification({
        title: 'Download Complete',
        message: `${manualDownloadAsset.name} (${res.fileCount} ${res.savedAsArchive ? 'archive' : res.fileCount === 1 ? 'file' : 'files'})`,
        category: 'download',
        fingerprint: `download:asset:${Date.now()}:${res.outputPath}`,
        metadata: {
          filePath: canOpenFile ? res.outputPath : undefined,
          folderPath: res.openFolderPath,
          fileName: manualDownloadAsset.name,
          canOpenFile,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      addLog('error', 'INSTALLER', `Manual download failed for "${manualDownloadAsset.name}": ${msg}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const categoryLabel = manualDownloadAsset.category === 'livery' ? 'Livery' : 'Mod';

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-stone-950 border-b border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
              <DownloadSimple className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-stone-100">
                Where do you want to download this to?
              </h3>
              <p className="text-xs text-stone-400 truncate">
                <span className="text-amber-300 font-semibold">{manualDownloadAsset.name}</span>
                {manualDownloadAsset.version ? ` • Rev ${manualDownloadAsset.version}` : ''}
                {manualDownloadAsset.fileSizeBytes > 0
                  ? ` • ${formatBytes(manualDownloadAsset.fileSizeBytes)}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isDownloading}
            className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 border border-stone-800 transition-colors disabled:opacity-40 cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleStartDownload} className="p-6 overflow-y-auto space-y-5">
          {/* Destination Folder Input + Browse */}
          <div className="space-y-2.5">
            <label className="text-xs uppercase tracking-wide text-stone-300 font-semibold flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5 text-amber-400" />
              Destination Folder
            </label>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={destinationPath}
                onChange={(e) => setDestinationPath(e.target.value)}
                disabled={isDownloading}
                placeholder="C:\Users\<Username>\Downloads"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500 disabled:opacity-60 shadow-inner"
              />
              <button
                type="button"
                onClick={handleBrowse}
                disabled={isDownloading || isPickingFolder}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-100 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isPickingFolder ? (
                  <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
                ) : (
                  <FolderOpen className="w-4 h-4 text-amber-400" />
                )}
                <span>Browse...</span>
              </button>
            </div>

            {/* Quick Location Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-[11px] text-stone-500 uppercase font-semibold">Quick pick:</span>
              {defaultDownloadsDir && (
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={() => setDestinationPath(defaultDownloadsDir)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    destinationPath.trim().toLowerCase() === defaultDownloadsDir.toLowerCase()
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                  }`}
                >
                  <DownloadSimple className="w-3 h-3" />
                  Downloads
                </button>
              )}
              {dcsSavedGamesPath && (
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={() => setDestinationPath(dcsSavedGamesPath)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    destinationPath.trim().toLowerCase() === dcsSavedGamesPath.toLowerCase()
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                  }`}
                >
                  <HardDrive className="w-3 h-3" />
                  DCS Saved Games
                </button>
              )}
            </div>
          </div>

          {/* Download Mode */}
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wide text-stone-300 font-semibold block">
              Download Format
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isDownloading}
                onClick={() => setExtractArchive(true)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                  extractArchive
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                    : 'bg-stone-950/80 border-stone-800 text-stone-300 hover:border-stone-700'
                }`}
              >
                <div className="flex items-center gap-2 font-display font-semibold text-xs">
                  <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Extract Files</span>
                </div>
                <p className="text-[11px] text-stone-400 mt-1 leading-relaxed">
                  Unpack all {categoryLabel.toLowerCase()} folders directly into the selected directory.
                </p>
              </button>

              <button
                type="button"
                disabled={isDownloading}
                onClick={() => setExtractArchive(false)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                  !extractArchive
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                    : 'bg-stone-950/80 border-stone-800 text-stone-300 hover:border-stone-700'
                }`}
              >
                <div className="flex items-center gap-2 font-display font-semibold text-xs">
                  <FileZip className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Save as ZIP Archive</span>
                </div>
                <p className="text-[11px] text-stone-400 mt-1 leading-relaxed">
                  Keep as a single archive file (ideal for OvGME / OpenModMan or backups).
                </p>
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          {isDownloading && progress && (
            <div className="p-3.5 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-amber-300 font-medium flex items-center gap-1.5 truncate">
                  <CircleNotch className="w-3.5 h-3.5 animate-spin shrink-0" />
                  {progress.stage.toUpperCase()}
                </span>
                <span className="text-stone-300 font-mono shrink-0">{progress.percent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-stone-900 overflow-hidden border border-stone-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <p className="text-xs text-stone-400 truncate">{progress.message}</p>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-red-300 flex items-start gap-2.5">
              <WarningCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}

          {/* Completion Banner */}
          {result && !isDownloading && (
            <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Download Complete ({result.fileCount}{' '}
                  {result.savedAsArchive ? 'file archived' : result.fileCount === 1 ? 'file' : 'files'})
                </span>
              </div>
              <p className="font-mono text-[11px] text-emerald-200/90 break-all">
                {result.outputPath}
              </p>
            </div>
          )}

          {/* Info Note */}
          {!result && !isDownloading && (
            <div className="p-3 rounded-xl bg-stone-950/60 border border-stone-800/60 flex items-start gap-2.5 text-xs text-stone-400">
              <Info className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Manual downloads save directly to your chosen folder and do not alter your tracked
                DCS Saved Games library.
              </p>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 border-t border-stone-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleClose}
              disabled={isDownloading}
              className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 transition-colors disabled:opacity-40 cursor-pointer"
            >
              {result ? 'Done' : 'Cancel'}
            </button>

            <div className="flex items-center gap-2">
              {result && !isDownloading ? (
                <button
                  type="button"
                  onClick={() => openLocalPath(result.openFolderPath)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-xs flex items-center gap-2 shadow-lg transition-all cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Open Folder</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isDownloading || !destinationPath.trim()}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/10 transition-all cursor-pointer"
                >
                  {isDownloading ? (
                    <>
                      <CircleNotch className="w-4 h-4 animate-spin" />
                      <span>Downloading...</span>
                    </>
                  ) : (
                    <>
                      <DownloadSimple className="w-4 h-4" />
                      <span>Download Here</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
