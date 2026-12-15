import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsClockwise,
  BookOpen,
  Check,
  CheckCircle,
  Eye,
  FilePdf,
  FolderOpen,
  FolderSimple,
  Moon,
  Sun,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import {
  appendPdfThemeParam,
  getFlightPlanPdfUrl,
  openPdfBytesExternalViewer,
  resolveAircraftKneeboardDirCommand,
} from '../services/flightPlanService';
import {
  exportFlightPlanKneeboardPages,
  ExportKneeboardResult,
  fetchPdfBytes,
  formatPagesToRangeSpec,
  getFlightPlanPrefix,
  getStoredPdfExportTheme,
  loadPdfPreviewPages,
  parsePageRangeSpec,
  PdfExportTheme,
  PdfPreviewPageThumbnail,
  setStoredPdfExportTheme,
  uint8ArrayToBase64,
} from '../services/pdfKneeboardService';
import {
  clearKneeboardExportsCommand,
  getKneeboardExportStatsCommand,
  isTauriRuntime,
  openLocalPath,
  pickFolderCommand,
  saveBinaryFileCommand,
  trackKneeboardExportFileCommand,
} from '../services/tauriBridge';
import { subsetPdfPages } from '../utils/pdfPageSubset';
import { FlightPlanDetail, KneeboardExportStats } from '../types';

export interface FlightPlanExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: FlightPlanDetail | null;
  initialTheme?: PdfExportTheme;
  onThemeChange?: (theme: PdfExportTheme) => void;
  onExportComplete?: (result: ExportKneeboardResult) => void;
}

export const FlightPlanExportModal: React.FC<FlightPlanExportModalProps> = ({
  isOpen,
  onClose,
  plan,
  initialTheme,
  onThemeChange,
  onExportComplete,
}) => {
  const { settings, dcsEnv, userSession, addLog, addNotification } = useApp();

  const baseUrl = settings.memberPortalApiUrl;
  const customDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
  const token = userSession?.accessToken;

  const [theme, setTheme] = useState<PdfExportTheme>(
    () => initialTheme || getStoredPdfExportTheme()
  );

  // Destination folder state
  const [defaultAircraftDir, setDefaultAircraftDir] = useState('');
  const [generalKneeboardDir, setGeneralKneeboardDir] = useState('');
  const [targetDir, setTargetDir] = useState('');
  const [hasCustomTargetDir, setHasCustomTargetDir] = useState(false);

  // PDF preview & page selection state
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [thumbnails, setThumbnails] = useState<PdfPreviewPageThumbnail[]>([]);
  const [pageMode, setPageMode] = useState<'all' | 'range'>('all');
  const [pageRangeInput, setPageRangeInput] = useState('');

  // Action states
  const [isOpeningPdf, setIsOpeningPdf] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [savedPdfPath, setSavedPdfPath] = useState<string | null>(null);
  const [savedPdfPageCount, setSavedPdfPageCount] = useState<number | null>(null);
  const [isExportingPngs, setIsExportingPngs] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportKneeboardResult | null>(null);
  const [folderExportStats, setFolderExportStats] = useState<KneeboardExportStats | null>(null);
  const [clearOtherExportsBeforeExport, setClearOtherExportsBeforeExport] = useState(false);
  const [isClearingFolderExports, setIsClearingFolderExports] = useState(false);
  const [confirmClearFolderExports, setConfirmClearFolderExports] = useState(false);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);

  // Cache downloaded PDF bytes by theme while modal is open for the current plan
  const pdfCacheRef = useRef<{
    planKey: string;
    bytesByTheme: Partial<Record<PdfExportTheme, Uint8Array>>;
  }>({ planKey: '', bytesByTheme: {} });

  const aircraftFolder = plan?.airframe?.dcs_entity || 'ALL';
  const planKey = plan ? `${plan.id || plan.identifier}:${plan.updated_at || ''}` : '';

  useEffect(() => {
    if (!isOpen) return;
    const startingTheme = initialTheme || getStoredPdfExportTheme();
    setTheme(startingTheme);
    setPageMode('all');
    setPageRangeInput('');
    setExportError(null);
    setExportResult(null);
    setSavedPdfPath(null);
    setSavedPdfPageCount(null);
    setHasCustomTargetDir(false);
    setConfirmClearFolderExports(false);
    setCleanupNotice(null);
  }, [initialTheme, isOpen, planKey]);

  const refreshFolderExportStats = useCallback(async () => {
    if (!isOpen || !isTauriRuntime()) return;
    const dirToInspect = targetDir.trim() || defaultAircraftDir.trim();
    if (!dirToInspect) return;
    try {
      const stats = await getKneeboardExportStatsCommand(customDcsPath, dirToInspect);
      setFolderExportStats(stats);
    } catch {
      // ignore folder scan errors
    }
  }, [customDcsPath, defaultAircraftDir, isOpen, targetDir]);

  useEffect(() => {
    setConfirmClearFolderExports(false);
    setCleanupNotice(null);
    void refreshFolderExportStats();
  }, [refreshFolderExportStats]);

  useEffect(() => {
    if (!isOpen || !plan) return;
    let cancelled = false;

    Promise.all([
      resolveAircraftKneeboardDirCommand(aircraftFolder, customDcsPath),
      resolveAircraftKneeboardDirCommand('ALL', customDcsPath),
    ])
      .then(([aircraftPath, generalPath]) => {
        if (cancelled) return;
        setDefaultAircraftDir(aircraftPath);
        setGeneralKneeboardDir(generalPath);
        setTargetDir((prev) => (hasCustomTargetDir && prev ? prev : aircraftPath));
      })
      .catch(() => {
        if (cancelled) return;
        const fallbackBase = customDcsPath || 'Saved Games\\DCS';
        const fallbackAircraft =
          aircraftFolder && aircraftFolder !== 'ALL'
            ? `${fallbackBase}\\Kneeboard\\${aircraftFolder}`
            : `${fallbackBase}\\Kneeboard`;
        setDefaultAircraftDir(fallbackAircraft);
        setGeneralKneeboardDir(`${fallbackBase}\\Kneeboard`);
        setTargetDir((prev) => (hasCustomTargetDir && prev ? prev : fallbackAircraft));
      });

    return () => {
      cancelled = true;
    };
  }, [aircraftFolder, customDcsPath, hasCustomTargetDir, isOpen, plan]);

  const loadThemePreview = useCallback(
    async (activeTheme: PdfExportTheme, forceReload = false) => {
      if (!plan) return;

      if (pdfCacheRef.current.planKey !== planKey) {
        pdfCacheRef.current = { planKey, bytesByTheme: {} };
      }

      setIsLoadingPreview(true);
      setPreviewError(null);

      try {
        let bytes = !forceReload ? pdfCacheRef.current.bytesByTheme[activeTheme] : undefined;
        if (!bytes) {
          const rawUrl =
            plan.download_urls?.pdf || getFlightPlanPdfUrl(baseUrl, plan.id, activeTheme);
          const themedUrl = appendPdfThemeParam(rawUrl, activeTheme);
          bytes = await fetchPdfBytes(themedUrl, token);
          pdfCacheRef.current.bytesByTheme[activeTheme] = bytes;
        }

        const preview = await loadPdfPreviewPages(bytes, activeTheme, 0.42);
        setNumPages(preview.numPages);
        setThumbnails(preview.thumbnails);
        setPageRangeInput((prev) =>
          prev.trim() ? prev : preview.numPages > 0 ? `1-${preview.numPages}` : ''
        );
      } catch (err) {
        setPreviewError(
          err instanceof Error
            ? err.message
            : 'Unable to fetch remote PDF preview. Synthetic fallback kneeboard remains available.'
        );
        setNumPages(0);
        setThumbnails([]);
      } finally {
        setIsLoadingPreview(false);
      }
    },
    [baseUrl, plan, planKey, token]
  );

  useEffect(() => {
    if (!isOpen || !plan) return;
    void loadThemePreview(theme);
  }, [isOpen, loadThemePreview, plan, theme]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExportingPngs && !isSavingPdf) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExportingPngs, isOpen, isSavingPdf, onClose]);

  const handleThemeSelect = (nextTheme: PdfExportTheme) => {
    setTheme(nextTheme);
    setStoredPdfExportTheme(nextTheme);
    onThemeChange?.(nextTheme);
    setExportResult(null);
    setSavedPdfPath(null);
    setSavedPdfPageCount(null);
    setExportError(null);
  };

  const parsedRange = useMemo(() => {
    if (numPages <= 0) {
      return { pages: [] as number[], error: null as string | null };
    }
    if (pageMode === 'all') {
      return {
        pages: Array.from({ length: numPages }, (_, i) => i + 1),
        error: null,
      };
    }
    return parsePageRangeSpec(pageRangeInput, numPages);
  }, [numPages, pageMode, pageRangeInput]);

  const selectedPageSet = useMemo(() => new Set(parsedRange.pages), [parsedRange.pages]);

  const handleTogglePageThumbnail = (pageNum: number) => {
    const currentPages =
      pageMode === 'all'
        ? Array.from({ length: numPages }, (_, i) => i + 1)
        : parsedRange.pages;

    const exists = currentPages.includes(pageNum);
    const nextPages = exists
      ? currentPages.filter((p) => p !== pageNum)
      : [...currentPages, pageNum].sort((a, b) => a - b);

    setPageMode('range');
    setPageRangeInput(formatPagesToRangeSpec(nextPages));
  };

  const handleBrowseFolder = async () => {
    try {
      const picked = await pickFolderCommand(
        targetDir || defaultAircraftDir || undefined,
        'Select Kneeboard Export Folder'
      );
      if (picked && picked.trim()) {
        setTargetDir(picked.trim());
        setHasCustomTargetDir(true);
        setExportResult(null);
        setSavedPdfPath(null);
        setSavedPdfPageCount(null);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to open folder picker.');
    }
  };

  const buildSelectedPdfPayload = async (): Promise<{
    bytes: Uint8Array;
    selectedPages: number[] | undefined;
    isSubset: boolean;
    pageCount: number | undefined;
  } | null> => {
    if (!plan) return null;

    if (numPages > 0 && pageMode === 'range' && (parsedRange.error || parsedRange.pages.length === 0)) {
      setExportError(parsedRange.error || 'Select at least one page to include.');
      return null;
    }

    if (pdfCacheRef.current.planKey !== planKey) {
      pdfCacheRef.current = { planKey, bytesByTheme: {} };
    }

    let fullBytes = pdfCacheRef.current.bytesByTheme[theme];
    if (!fullBytes) {
      const rawUrl = plan.download_urls?.pdf || getFlightPlanPdfUrl(baseUrl, plan.id, theme);
      const pdfUrl = appendPdfThemeParam(rawUrl, theme);
      fullBytes = await fetchPdfBytes(pdfUrl, token);
      pdfCacheRef.current.bytesByTheme[theme] = fullBytes;
    }

    const selectedPages =
      numPages > 0 && pageMode === 'range' ? parsedRange.pages : undefined;
    const isSubset = Boolean(
      selectedPages && selectedPages.length > 0 && numPages > 0 && selectedPages.length < numPages
    );
    const bytes = isSubset && selectedPages ? subsetPdfPages(fullBytes, selectedPages) : fullBytes;
    const pageCount = isSubset && selectedPages ? selectedPages.length : numPages || undefined;

    return { bytes, selectedPages, isSubset, pageCount };
  };

  const handleOpenExternalPdf = async () => {
    if (!plan || isOpeningPdf) return;
    setIsOpeningPdf(true);
    setExportError(null);
    try {
      const payload = await buildSelectedPdfPayload();
      if (!payload) return;

      const suffix = theme === 'dark' ? '_Dark' : '';
      const rawRangeSpec =
        payload.isSubset && payload.selectedPages
          ? formatPagesToRangeSpec(payload.selectedPages)
          : '';
      const pageTag =
        payload.isSubset && payload.selectedPages
          ? rawRangeSpec.length <= 24
            ? `_p${rawRangeSpec.replace(/,\s*/g, '_')}`
            : `_${payload.selectedPages.length}p`
          : '';
      const fileName = `${(plan.callsign || plan.identifier || 'FlightPlan').replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      )}${suffix}${pageTag}_Kneeboard.pdf`;
      await openPdfBytesExternalViewer(payload.bytes, fileName, settings.pdfViewerPath);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to open PDF.');
    } finally {
      setIsOpeningPdf(false);
    }
  };

  const handleSavePdfToFolder = async () => {
    if (!plan || isSavingPdf) return;
    setIsSavingPdf(true);
    setExportError(null);
    setSavedPdfPath(null);
    setSavedPdfPageCount(null);

    try {
      const payload = await buildSelectedPdfPayload();
      if (!payload) return;

      const prefix = getFlightPlanPrefix(plan);
      const rawRangeSpec =
        payload.isSubset && payload.selectedPages
          ? formatPagesToRangeSpec(payload.selectedPages)
          : '';
      const pageSuffix =
        payload.isSubset && payload.selectedPages
          ? rawRangeSpec.length <= 24
            ? ` (Pages ${rawRangeSpec})`
            : ` (${payload.selectedPages.length} Pages)`
          : '';
      const fileName = `${prefix}${theme === 'dark' ? ' - Dark' : ''}${pageSuffix}.pdf`;

      if (isTauriRuntime()) {
        const destDir = (targetDir || defaultAircraftDir).trim().replace(/[\\/]+$/, '');
        const fullPath = `${destDir}\\${fileName}`;
        const saved = await saveBinaryFileCommand(fullPath, uint8ArrayToBase64(payload.bytes));
        setSavedPdfPath(saved);
        setSavedPdfPageCount(payload.pageCount ?? null);
        void trackKneeboardExportFileCommand(saved)
          .catch(() => {})
          .finally(() => {
            void refreshFolderExportStats();
          });
        addLog(
          'success',
          'ATC',
          `Saved ${payload.pageCount ? `${payload.pageCount}-page ` : ''}${theme} PDF flight plan to ${saved}`
        );
      } else {
        const blob = new Blob([payload.bytes.slice().buffer], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setSavedPdfPath(fileName);
        setSavedPdfPageCount(payload.pageCount ?? null);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to save PDF file.');
    } finally {
      setIsSavingPdf(false);
    }
  };

  const handleExportKneeboardImages = async () => {
    if (!plan || isExportingPngs) return;
    if (numPages > 0 && pageMode === 'range' && parsedRange.error) {
      setExportError(parsedRange.error);
      return;
    }

    setIsExportingPngs(true);
    setExportStatus('Preparing kneeboard pages...');
    setExportError(null);
    setExportResult(null);

    try {
      const selectedPages =
        numPages > 0 && pageMode === 'range' ? parsedRange.pages : undefined;

      const result = await exportFlightPlanKneeboardPages({
        plan,
        baseUrl,
        customDcsPath,
        customTargetDir: targetDir.trim() || undefined,
        theme,
        selectedPages,
        preloadedPdfBytes: pdfCacheRef.current.bytesByTheme[theme] || null,
        clearExistingFolderExports: clearOtherExportsBeforeExport,
        token,
        onProgress: (status) => setExportStatus(status),
      });

      setExportResult(result);
      onExportComplete?.(result);
      void refreshFolderExportStats();

      addLog(
        'success',
        'ATC',
        `Exported ${result.pageCount} ${theme} kneeboard page(s) to ${result.targetDirectory} (${result.fileNames.join(', ')})`
      );

      addNotification({
        title: 'Kneeboard Export Complete',
        message: `Saved ${result.pageCount} ${theme}-mode page(s) (${result.prefix}) to ${result.targetDirectory}`,
        category: 'flight_plan',
        actionTab: 'atc',
        actionFlightPlanId: plan.id || plan.identifier,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export kneeboard pages.';
      setExportError(msg);
      addLog('error', 'ATC', `Kneeboard export failed: ${msg}`);
    } finally {
      setIsExportingPngs(false);
      setExportStatus(null);
    }
  };

  if (!isOpen || !plan || typeof document === 'undefined') {
    return null;
  }

  const prefix = getFlightPlanPrefix(plan);
  const hasValidPageSelection =
    numPages === 0 || pageMode === 'all' || (!parsedRange.error && parsedRange.pages.length > 0);
  const isSubsetSelection =
    numPages > 0 &&
    pageMode === 'range' &&
    !parsedRange.error &&
    parsedRange.pages.length > 0 &&
    parsedRange.pages.length < numPages;
  const canExportPages = !isExportingPngs && !isLoadingPreview && hasValidPageSelection;
  const exportPageCountLabel =
    numPages === 0
      ? 'Kneeboard Page'
      : pageMode === 'all'
        ? `All ${numPages} Page${numPages === 1 ? '' : 's'}`
        : `${parsedRange.pages.length} Selected Page${parsedRange.pages.length === 1 ? '' : 's'}`;

  return createPortal(
    <div
      onClick={() => {
        if (!isExportingPngs && !isSavingPdf) onClose();
      }}
      className="fixed inset-0 !m-0 w-screen h-screen z-[1470] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Flight Plan PDF & Kneeboard Exporter"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-3xl border border-stone-800 bg-stone-900/95 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" weight="duotone" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-lg text-stone-100 leading-tight truncate">
                Flight Plan PDF &amp; Kneeboard Exporter
              </h2>
              <p className="text-xs text-stone-400 truncate">
                {plan.callsign || plan.name} &bull; {prefix} &bull;{' '}
                {plan.airframe?.name || 'Standard Aircraft'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isExportingPngs && !isSavingPdf) onClose();
            }}
            className="w-8 h-8 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close exporter"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* 1. Appearance Mode & Destination Folder */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Theme Selector */}
            <div className="lg:col-span-5 rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 block">
                1. PDF &amp; Kneeboard Theme
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleThemeSelect('light')}
                  disabled={isLoadingPreview || isExportingPngs}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                    theme === 'light'
                      ? 'bg-amber-500 text-stone-950 border-amber-400 shadow-md shadow-amber-500/20'
                      : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  <Sun className="w-4 h-4" weight="duotone" />
                  <span>Light Mode</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleThemeSelect('dark')}
                  disabled={isLoadingPreview || isExportingPngs}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                    theme === 'dark'
                      ? 'bg-sky-500 text-stone-950 border-sky-400 shadow-md shadow-sky-500/20'
                      : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  <Moon className="w-4 h-4" weight="duotone" />
                  <span>Dark Mode</span>
                </button>
              </div>
              <p className="text-[11px] text-stone-500">
                Dark Mode uses a low-glare cockpit slate palette ideal for night sorties and NVGs.
              </p>
            </div>

            {/* Destination Folder (Desktop Only) */}
            {isTauriRuntime() && (
              <div className="lg:col-span-7 rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  2. Destination Folder
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {defaultAircraftDir && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetDir(defaultAircraftDir);
                        setHasCustomTargetDir(false);
                        setExportResult(null);
                      }}
                      className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                        targetDir === defaultAircraftDir
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {aircraftFolder !== 'ALL' ? `${aircraftFolder} Kneeboard` : 'Aircraft Default'}
                    </button>
                  )}
                  {generalKneeboardDir && generalKneeboardDir !== defaultAircraftDir && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetDir(generalKneeboardDir);
                        setHasCustomTargetDir(true);
                        setExportResult(null);
                      }}
                      className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                        targetDir === generalKneeboardDir
                          ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      General Kneeboard
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={targetDir}
                  onChange={(e) => {
                    setTargetDir(e.target.value);
                    setHasCustomTargetDir(true);
                    setExportResult(null);
                  }}
                  placeholder="Saved Games\DCS\Kneeboard\..."
                  className="flex-1 h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 text-xs font-mono text-stone-200 focus:outline-none focus:border-amber-500/60"
                />
                {isTauriRuntime() && (
                  <button
                    type="button"
                    onClick={() => void handleBrowseFolder()}
                    className="h-9 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4 text-amber-400" />
                    <span>Browse...</span>
                  </button>
                )}
              </div>

              <p className="text-[11px] text-stone-500 truncate">
                Files will be saved as{' '}
                <code className="text-stone-300">{prefix} - Page &lt;N&gt;.png</code>
              </p>

              {isTauriRuntime() && (
                <div className="pt-2 border-t border-stone-800/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-stone-400">
                      {folderExportStats && folderExportStats.exportFileCount > 0 ? (
                        <>
                          <strong className="text-stone-200 font-semibold">
                            {folderExportStats.exportFileCount}
                          </strong>{' '}
                          existing <code className="text-stone-300">FP-*</code> file(s) (
                          {folderExportStats.exportPlanCount} plan(s) &bull;{' '}
                          {folderExportStats.exportTotalBytes >= 1024 * 1024
                            ? `${(folderExportStats.exportTotalBytes / (1024 * 1024)).toFixed(1)} MB`
                            : folderExportStats.exportTotalBytes >= 1024
                              ? `${(folderExportStats.exportTotalBytes / 1024).toFixed(0)} KB`
                              : `${folderExportStats.exportTotalBytes} B`}
                          )
                        </>
                      ) : (
                        <>
                          No prior <code className="text-stone-400">FP-*</code> exports in this
                          folder
                        </>
                      )}
                    </span>

                    {folderExportStats && folderExportStats.exportFileCount > 0 && (
                      <button
                        type="button"
                        disabled={isClearingFolderExports || isExportingPngs || isSavingPdf}
                        onClick={async () => {
                          if (!confirmClearFolderExports) {
                            setConfirmClearFolderExports(true);
                            return;
                          }
                          const dirToClear = targetDir.trim() || defaultAircraftDir.trim();
                          if (!dirToClear) return;
                          setIsClearingFolderExports(true);
                          setCleanupNotice(null);
                          try {
                            const res = await clearKneeboardExportsCommand({
                              dcsSavedGamesPath: customDcsPath,
                              targetDir: dirToClear,
                              clearExports: true,
                              includeTempPdfs: false,
                            });
                            setConfirmClearFolderExports(false);
                            setCleanupNotice(
                              res.deletedFiles > 0
                                ? `Removed ${res.deletedFiles} old flight plan export(s). Personal kneeboards untouched.`
                                : 'No removable FP-* exports found.'
                            );
                            if (res.deletedFiles > 0) {
                              addLog(
                                'info',
                                'ATC',
                                `Cleared ${res.deletedFiles} FP-* export(s) in ${dirToClear}`
                              );
                            }
                            await refreshFolderExportStats();
                          } catch (err) {
                            setCleanupNotice(
                              err instanceof Error ? err.message : 'Unable to clear folder exports.'
                            );
                          } finally {
                            setIsClearingFolderExports(false);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                          confirmClearFolderExports
                            ? 'bg-rose-500/25 border-rose-400 text-rose-200 hover:bg-rose-500/35'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:text-rose-300 hover:border-rose-500/40'
                        }`}
                      >
                        <Trash className="w-3 h-3" />
                        <span>
                          {isClearingFolderExports
                            ? 'Clearing...'
                            : confirmClearFolderExports
                              ? 'Confirm Clear?'
                              : 'Clear Folder Exports'}
                        </span>
                      </button>
                    )}
                  </div>

                  <label
                    className="inline-flex items-center gap-2 text-[11px] text-stone-400 cursor-pointer select-none"
                    title="Removes older GTFO FP-* PNGs and PDFs in this destination folder before saving new pages. Personal kneeboards are never touched."
                  >
                    <input
                      type="checkbox"
                      checked={clearOtherExportsBeforeExport}
                      onChange={(e) => setClearOtherExportsBeforeExport(e.target.checked)}
                      className="accent-amber-500 rounded"
                    />
                    <span>
                      Clear older <code className="text-stone-300">FP-*</code> exports in this
                      folder before exporting{' '}
                      <span className="text-stone-500">(personal kneeboards untouched)</span>
                    </span>
                  </label>

                  {cleanupNotice && (
                    <p className="text-[11px] text-emerald-300">{cleanupNotice}</p>
                  )}
                </div>
              )}
            </div>
            )}
          </div>

          {/* 3. Page Selection */}
          <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 block">
                  3. Pages to Include
                </span>
                <p className="text-xs text-stone-400 mt-0.5">
                  Export all pages or enter a print-style range (e.g.{' '}
                  <code className="text-stone-300">1-3, 5, 7-8</code>) or click thumbnails below.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void loadThemePreview(theme, true)}
                disabled={isLoadingPreview}
                className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[11px] font-semibold text-stone-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowsClockwise
                  className={`w-3.5 h-3.5 text-amber-400 ${isLoadingPreview ? 'animate-spin' : ''}`}
                />
                <span>Reload Preview</span>
              </button>
            </div>

            {/* Print-style Radio + Range Input */}
            <div className="flex flex-wrap items-center gap-3">
              <label
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  pageMode === 'all'
                    ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                    : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                }`}
              >
                <input
                  type="radio"
                  name="kneeboard-page-mode"
                  checked={pageMode === 'all'}
                  onChange={() => setPageMode('all')}
                  className="accent-amber-500"
                />
                <span>All Pages {numPages > 0 ? `(1–${numPages})` : ''}</span>
              </label>

              <label
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  pageMode === 'range'
                    ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                    : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                }`}
              >
                <input
                  type="radio"
                  name="kneeboard-page-mode"
                  checked={pageMode === 'range'}
                  onChange={() => setPageMode('range')}
                  className="accent-amber-500"
                />
                <span>Pages / Range:</span>
              </label>

              <input
                type="text"
                value={pageRangeInput}
                onFocus={() => setPageMode('range')}
                onChange={(e) => {
                  setPageMode('range');
                  setPageRangeInput(e.target.value);
                }}
                placeholder={numPages > 0 ? `e.g. 1-3, ${numPages}` : 'e.g. 1-3, 5'}
                className="w-52 h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 text-xs font-mono text-stone-100 placeholder:text-stone-600 focus:outline-none focus:border-amber-500/60"
              />

              {numPages > 0 && pageMode === 'range' && (
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPageRangeInput(`1-${numPages}`)}
                    className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setPageRangeInput('')}
                    className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {pageMode === 'range' && parsedRange.error && (
              <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
                <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{parsedRange.error}</span>
              </div>
            )}

            {/* Preview Grid */}
            {isLoadingPreview ? (
              <div className="rounded-xl border border-stone-800 bg-stone-900/60 py-10 text-center space-y-2">
                <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
                <p className="text-xs text-stone-400">
                  Generating {theme === 'dark' ? 'Dark Mode' : 'Light Mode'} PDF page previews...
                </p>
              </div>
            ) : previewError ? (
              <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2">
                <WarningCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{previewError}</span>
              </div>
            ) : thumbnails.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 max-h-[290px] overflow-y-auto pr-1">
                {thumbnails.map((thumb) => {
                  const isSelected = selectedPageSet.has(thumb.pageNum);
                  return (
                    <button
                      key={`${theme}-${thumb.pageNum}`}
                      type="button"
                      onClick={() => handleTogglePageThumbnail(thumb.pageNum)}
                      className={`group relative rounded-xl border overflow-hidden text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-amber-400 ring-2 ring-amber-400/40 bg-stone-900'
                          : 'border-stone-800 bg-stone-950 opacity-55 hover:opacity-90'
                      }`}
                    >
                      <div className="aspect-[3/4] bg-stone-950 overflow-hidden">
                        <img
                          src={thumb.dataUrl}
                          alt={`Page ${thumb.pageNum}`}
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                      <div className="px-2 py-1.5 flex items-center justify-between text-[11px] font-mono bg-stone-950/90 border-t border-stone-800">
                        <span className="text-stone-200 font-semibold">Page {thumb.pageNum}</span>
                        {isSelected ? (
                          <span className="w-4 h-4 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" weight="bold" />
                          </span>
                        ) : (
                          <span className="w-4 h-4 rounded-full border border-stone-700" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {exportError && (
            <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
              <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{exportError}</span>
            </div>
          )}

          {savedPdfPath && (
            <div className="p-3 rounded-xl bg-sky-950/40 border border-sky-500/40 text-xs text-sky-200 flex items-center justify-between gap-3">
              <span className="truncate">
                Saved PDF
                {savedPdfPageCount
                  ? ` (${savedPdfPageCount} ${savedPdfPageCount === 1 ? 'page' : 'pages'})`
                  : ''}{' '}
                to <strong className="font-mono">{savedPdfPath}</strong>
              </span>
              {isTauriRuntime() && (
                <button
                  type="button"
                  onClick={() => openLocalPath(targetDir || defaultAircraftDir)}
                  className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-semibold shrink-0 cursor-pointer"
                >
                  Open Folder
                </button>
              )}
            </div>
          )}

          {exportResult && (
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-300">
                <span className="flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="bold" />
                  <span>
                    Exported {exportResult.pageCount} {exportResult.theme}-mode page(s) to{' '}
                    <span className="font-mono">{exportResult.targetDirectory}</span>
                  </span>
                </span>
                {isTauriRuntime() && (
                  <button
                    type="button"
                    onClick={() => openLocalPath(exportResult.targetDirectory)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[11px] font-semibold border border-emerald-500/35 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FolderSimple className="w-3.5 h-3.5" />
                    <span>Open Folder</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {exportResult.fileNames.map((fname) => (
                  <span
                    key={fname}
                    className="px-2 py-0.5 rounded bg-stone-950/80 border border-stone-800 text-[11px] font-mono text-stone-300"
                  >
                    {fname}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-stone-800 bg-stone-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleOpenExternalPdf()}
              disabled={isOpeningPdf || isExportingPngs || isLoadingPreview || !hasValidPageSelection}
              className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-4 h-4 text-amber-400" />
              <span>
                {isOpeningPdf
                  ? 'Opening...'
                  : isSubsetSelection
                    ? `Open PDF (${parsedRange.pages.length} ${parsedRange.pages.length === 1 ? 'Page' : 'Pages'})`
                    : 'Open PDF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleSavePdfToFolder()}
              disabled={isSavingPdf || isExportingPngs || isLoadingPreview || !hasValidPageSelection}
              className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <FilePdf className="w-4 h-4 text-rose-400" />
              <span>
                {isSavingPdf
                  ? isTauriRuntime()
                    ? 'Saving PDF...'
                    : 'Downloading PDF...'
                  : isSubsetSelection
                    ? `${isTauriRuntime() ? 'Save' : 'Download'} PDF (${parsedRange.pages.length} ${parsedRange.pages.length === 1 ? 'Page' : 'Pages'})`
                    : isTauriRuntime()
                      ? 'Save PDF to Folder'
                      : 'Download PDF'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isExportingPngs || isSavingPdf}
              className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
            >
              Close
            </button>

            {isTauriRuntime() && (
              <button
                type="button"
                onClick={() => void handleExportKneeboardImages()}
                disabled={!canExportPages}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs inline-flex items-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {isExportingPngs ? (
                  <>
                    <ArrowsClockwise className="w-4 h-4 animate-spin" />
                    <span>{exportStatus || 'Exporting...'}</span>
                  </>
                ) : (
                  <>
                    <FolderSimple className="w-4 h-4" weight="bold" />
                    <span>Export {exportPageCountLabel}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
